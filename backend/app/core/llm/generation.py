"""
Answers that are being written right now, and how to stop them.

"Stop" arrives as a separate request, so it needs a way to find the answer
another request is busy writing: the _running table below. It lives in memory,
which is enough because the backend runs as a single process.
"""

import threading
from collections.abc import Generator, Iterator
from queue import SimpleQueue


class AnswerStopped(Exception):
    """The user pressed Stop."""


_FINISHED = object()


class Generation:
    """
    One answer. Iterate over it to get the pieces; stop() ends it at once.

    A model can stay silent for many seconds before its first word, and code
    waiting for that word can't notice anything else. So a separate thread
    waits for the model and puts each piece in a queue. The reader only waits
    for the queue, and stop() can put something in there at any moment.
    """

    def __init__(self) -> None:
        self._items: SimpleQueue = SimpleQueue()
        self._stopped = threading.Event()

    def start(self, pieces: Generator[str | None, None, None]) -> None:
        threading.Thread(target=self._read_model, args=(pieces,), daemon=True).start()

    def _read_model(self, pieces: Generator[str | None, None, None]) -> None:
        try:
            if self._stopped.is_set():  # stopped while the documents were being searched
                return
            for piece in pieces:
                if self._stopped.is_set():
                    return
                self._items.put(piece)
            self._items.put(_FINISHED)
        except Exception as exc:
            self._items.put(exc)  # raised again for the reader, in its own thread
        finally:
            # Closes the connection to the model, so it doesn't keep writing
            # (and using up the free quota or the CPU) for nobody.
            pieces.close()

    def stop(self) -> None:
        self._stopped.set()
        self._items.put(AnswerStopped())

    def __iter__(self) -> Iterator[str | None]:
        while (item := self._items.get()) is not _FINISHED:
            if isinstance(item, Exception):
                raise item
            yield item


# chat id -> answers being written in it. Usually one, but the same chat can be
# open in two browser tabs.
_running: dict[int, set[Generation]] = {}
_lock = threading.Lock()


def register(chat_id: int) -> Generation:
    generation = Generation()
    with _lock:
        _running.setdefault(chat_id, set()).add(generation)
    return generation


def unregister(chat_id: int, generation: Generation) -> None:
    with _lock:
        generations = _running.get(chat_id, set())
        generations.discard(generation)
        if not generations:
            _running.pop(chat_id, None)


def stop_chat(chat_id: int) -> bool:
    """Stop whatever is being written in this chat. False if nothing is."""
    with _lock:
        generations = list(_running.get(chat_id, ()))
    for generation in generations:
        generation.stop()
    return bool(generations)
