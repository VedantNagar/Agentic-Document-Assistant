"""
LLM client with an automatic fallback chain across free providers.

Every provider here (Groq, OpenRouter, Ollama) speaks the OpenAI chat
completions format, so one request function serves all of them; only the
base URL, API key and model name differ.

Free tiers have small per-model limits, so a single model will run out on
a busy day. Instead of failing, we walk an ordered list of (provider, model)
pairs and return the first answer we get. Ollama sits last because it is
slow on CPU but private and unlimited.
"""

import json
import logging
import time
from collections.abc import Generator, Iterator
from dataclasses import dataclass

import httpx

from app.config import settings

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class ToolCall:
    """The model asks us to run one of the tools it was offered."""

    name: str
    arguments: str  # JSON, written by the model, so it can be broken

    def get(self, key: str) -> object:
        try:
            return json.loads(self.arguments or "{}").get(key)
        except (ValueError, AttributeError):
            return None


class LLMUnavailableError(Exception):
    """Raised when every model in the fallback chain failed."""


class AnswerTooLong(ValueError):
    """The model reached its limit on the length of an answer and was cut off."""


# Added to a chat answer that was cut off, so that it can't pass for complete.
TOO_LONG_NOTE = "\n\n*(The answer was cut off at the model's length limit. Ask about a smaller part to see the rest.)*"


@dataclass(frozen=True)
class Target:
    provider: str
    base_url: str
    api_key: str | None
    model: str
    timeout: float
    # Which of several keys for the same provider, counted from 1. Limits are
    # per account, so each key needs its own cool-down, and logs must tell them
    # apart without showing the key itself.
    account: int = 1

    @property
    def name(self) -> str:
        account = f"#{self.account}" if self.account > 1 else ""
        return f"{self.provider}{account}:{self.model}"


def _split(value: str) -> list[str]:
    return [item.strip() for item in value.split(",") if item.strip()]


def _provider_targets(provider: str) -> list[Target]:
    """Expand one provider name into its models. A provider without a key is skipped."""
    if provider == "groq":
        # Several keys, one per person's account, separated by commas. Each model
        # is tried with every key before the next, weaker model: the best model
        # stays in use for as long as any account still has some of its limit.
        keys = _split(settings.GROQ_API_KEY or "")
        return [
            Target("groq", "https://api.groq.com/openai/v1", key, m, settings.CLOUD_LLM_TIMEOUT, account)
            for m in _split(settings.GROQ_MODELS)
            for account, key in enumerate(keys, 1)
        ]
    if provider == "openrouter":
        if not settings.OPENROUTER_API_KEY:
            return []
        return [
            Target("openrouter", "https://openrouter.ai/api/v1", settings.OPENROUTER_API_KEY, m, settings.CLOUD_LLM_TIMEOUT)
            for m in _split(settings.OPENROUTER_MODELS)
        ]
    if provider == "ollama":
        # Ollama exposes the same OpenAI-style endpoint under /v1 and needs no key.
        return [
            Target("ollama", f"{settings.OLLAMA_BASE_URL}/v1", None, settings.OLLAMA_MODEL, settings.OLLAMA_TIMEOUT)
        ]
    logger.warning(f"Unknown LLM provider '{provider}' in LLM_PROVIDERS, ignoring it")
    return []


def _targets() -> list[Target]:
    targets: list[Target] = []
    for provider in _split(settings.LLM_PROVIDERS):
        targets.extend(_provider_targets(provider.lower()))
    return targets


# model name -> time.monotonic() until which we skip it.
# After a 429 there is no point retrying the same model for a while; skipping it
# saves a wasted round trip on every question. In-memory is enough for one worker.
_cooldown_until: dict[str, float] = {}


def _cooldown_seconds(response: httpx.Response) -> float:
    retry_after = response.headers.get("retry-after")
    try:
        return max(float(retry_after), 1.0) if retry_after else settings.LLM_COOLDOWN_SECONDS
    except ValueError:
        return settings.LLM_COOLDOWN_SECONDS


def _is_too_large(response: httpx.Response) -> bool:
    return "too large" in response.text.lower()


def _stream(target: Target, messages: list[dict], **options) -> Iterator[str | list[ToolCall]]:
    """
    Yield one model's answer piece by piece, as the model writes it.

    The provider keeps the response open and sends lines such as
        data: {"choices": [{"delta": {"content": "The lease"}}]}
    ending with "data: [DONE]". Reasoning models send their hidden thinking in
    a separate "reasoning" field, which we ignore.

    If tools were offered and the model wants some, they come last, as one list.
    """
    headers = {"Authorization": f"Bearer {target.api_key}"} if target.api_key else {}
    payload = {"model": target.model, "messages": messages, "stream": True, **options}

    with httpx.stream(
        "POST",
        f"{target.base_url}/chat/completions",
        json=payload,
        headers=headers,
        timeout=target.timeout,
    ) as response:
        if response.is_error:
            response.read()  # a streamed body is not loaded by itself
        # A request that is too large for the limit fails however long we wait,
        # and says nothing about the next, smaller one.
        if response.status_code == 429 and not _is_too_large(response):
            _cooldown_until[target.name] = time.monotonic() + _cooldown_seconds(response)
        response.raise_for_status()

        started = cut_off = False
        calls: dict[int, list[str]] = {}  # position -> [name, arguments]
        for line in response.iter_lines():
            if not line.startswith("data:"):
                continue
            data = line[len("data:"):].strip()
            if data == "[DONE]":
                if cut_off:
                    # The hidden thinking counts too, so there may be no text at all.
                    raise AnswerTooLong("answer reached the length limit")
                if calls:
                    yield [ToolCall(name, arguments) for name, arguments in calls.values()]
                    return
                if not started:
                    # Reasoning models occasionally return only their hidden reasoning.
                    raise ValueError("empty answer")
                return

            event = json.loads(data)
            if event.get("error"):
                # The status was already sent as 200, so a late failure arrives as an event.
                raise ValueError(f"error while answering: {str(event['error'])[:200]}")
            choices = event.get("choices")
            if choices and choices[0].get("finish_reason") == "length":
                cut_off = True
            delta = choices[0].get("delta", {}) if choices else {}
            # A call can arrive in pieces too: first its name, then its arguments.
            for part in delta.get("tool_calls") or []:
                call = calls.setdefault(part.get("index", 0), ["", ""])
                call[0] += part["function"].get("name") or ""
                call[1] += part["function"].get("arguments") or ""
            text = delta.get("content")
            if not text:
                continue
            if not started:
                # Blank lines before the first word don't count as an answer.
                text = text.lstrip()
                if not text:
                    continue
                started = True
            yield text

        # No [DONE]: the connection was cut. Half a legal answer can read like
        # a complete one, so it must not be accepted.
        raise ValueError("answer was cut off")


def _with_rule(messages: list[dict], rule: str) -> list[dict]:
    system, *rest = messages
    return [{**system, "content": f"{system['content']}\n\n{rule}"}, *rest]


def stream_chat(
    messages: list[dict], tools: list[dict] | None = None, tools_rule: str = ""
) -> Generator[str | None | list[ToolCall], None, None]:
    """
    Yield the answer in pieces from the first model in the chain that works.

    messages format (OpenAI style):
        [{"role": "system" | "user" | "assistant", "content": "..."}, ...]

    Yields None when a model breaks down after it already produced text: the
    caller must throw away what it has, because the next model starts over.
    Raises LLMUnavailableError when no model gave a complete answer.

    With tools, the last thing yielded can be a list of ToolCall instead of text.
    tools_rule tells the model when to use them. Both are left out for Ollama's
    small model, which is too weak to choose.
    """
    targets = _targets()
    if not targets:
        raise LLMUnavailableError("No LLM configured. Set LLM_PROVIDERS and the matching API keys.")

    attempts = [(target, bool(tools) and target.provider != "ollama") for target in targets]
    while attempts:
        target, offer_tools = attempts.pop(0)
        if _cooldown_until.get(target.name, 0) > time.monotonic():
            logger.info(f"Skipping {target.name}: rate-limited, cooling down")
            continue

        logger.info(f"Calling {target.name} messages={len(messages)}")
        start = time.monotonic()
        first_word_at: float | None = None
        length = 0
        try:
            pieces = (
                _stream(target, _with_rule(messages, tools_rule), tools=tools)
                if offer_tools
                else _stream(target, messages)
            )
            for piece in pieces:
                if first_word_at is None:
                    first_word_at = time.monotonic()
                if isinstance(piece, str):
                    length += len(piece)
                yield piece
        except AnswerTooLong as exc:
            logger.warning(f"{target.name}: {exc} after {length} chars")
            if length:
                # Another model would have to start over and may stop there too.
                yield TOO_LONG_NOTE
                return
        except httpx.HTTPStatusError as exc:
            # Log only the status and a short body: the body never contains our key.
            logger.warning(f"{target.name} failed: HTTP {exc.response.status_code} {exc.response.text[:200]}")
            # Groq refuses a tool call that the model wrote wrongly, and some
            # models know no tools at all. They can still answer without.
            if offer_tools and exc.response.status_code in (400, 404):
                attempts.insert(0, (target, False))
        except (httpx.HTTPError, KeyError, IndexError, ValueError) as exc:
            logger.warning(f"{target.name} failed after {length} chars: {type(exc).__name__}: {exc}")
        else:
            logger.info(
                f"{target.name} replied ({length} chars) in {time.monotonic() - start:.1f}s, "
                f"first words after {first_word_at - start:.1f}s"
            )
            return

        if length:
            yield None

    raise LLMUnavailableError("All configured language models failed or are rate-limited.")


def _background_options(target: Target) -> dict:
    options: dict = {"max_tokens": MAX_ANSWER_TOKENS}
    if "gpt-oss" in target.model:
        # Copying facts out of a text needs little thought. By default the smaller
        # model thinks until nothing is left for the answer.
        options["reasoning_effort"] = "low"
    return options


def _without_fallback_to_ollama() -> list[Target]:
    """Ollama only if it is the only choice: a long text would take it hours on a CPU."""
    targets = _targets()
    return [t for t in targets if t.provider != "ollama"] or targets


def uses_cloud() -> bool:
    """Whether long background work sends its text to an outside service."""
    return any(t.provider != "ollama" for t in _without_fallback_to_ollama())


# Per-minute limits are over within a minute; a longer wait means the daily one.
MAX_WAIT_SECONDS = 90

# Without this Groq stops at 2,048 tokens, and the model's hidden thinking alone
# can use that up. Together with the question it must stay below 8,000, the free
# limit per minute.
MAX_ANSWER_TOKENS = 4000


def complete_patiently(messages: list[dict]) -> str:
    """
    One complete answer, for background work where nobody is watching.

    Unlike stream_chat it waits for a model whose limit per minute is used up
    instead of moving on to a weaker one: here quality matters more than speed.
    Raises AnswerTooLong when the answer doesn't fit, so the caller can ask for
    less at once, and LLMUnavailableError when no model gave an answer.
    """
    for target in _without_fallback_to_ollama():
        for _ in range(5):
            wait = _cooldown_until.get(target.name, 0) - time.monotonic()
            if wait > MAX_WAIT_SECONDS:
                break
            if wait > 0:
                time.sleep(wait)
            try:
                return "".join(_stream(target, messages, **_background_options(target)))
            except AnswerTooLong:
                raise
            except httpx.HTTPStatusError as exc:
                body = exc.response.text
                logger.warning(f"{target.name} failed: HTTP {exc.response.status_code} {body[:300]}")
                # Only the limit per minute is worth waiting for. A used-up daily
                # limit frees a little every minute, never enough for a long text.
                if exc.response.status_code != 429 or _is_too_large(exc.response) or "per day" in body:
                    break
            except (httpx.HTTPError, KeyError, IndexError, ValueError) as exc:
                logger.warning(f"{target.name} failed: {type(exc).__name__}: {exc}")
                break
    raise LLMUnavailableError("All configured language models failed or are rate-limited.")
