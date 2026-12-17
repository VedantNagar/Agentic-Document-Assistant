# Legal Research Assistant

Ask questions about your PDFs in plain language, and check every answer against the page it came from.

Upload a set of documents, and this app answers questions about them, names the document and page, and opens the PDF at that page. It can also read a whole document and list what happened when.

**General by design, legal first.** Reading, searching, citing and checking work the same for any PDF. Legal files are the first use case because they are demanding: long, often scanned, full of names and dates, and every answer has to be checkable. See [Using it for other documents](#using-it-for-other-documents).

It runs on free AI models and starts with one Docker command.

![A question about a court order, with the answer, its source and the passage it is based on](assets/chat.png)

*All names and documents in the screenshots are made up.*

## Features

**Chat with your documents**
- Answers cite the document and page. A click shows the passage, another opens the PDF there.
- Answers appear while they are written and can be stopped at any time.
- If a name in an answer rests on a sentence such as "It agreed to vacate", a warning asks you to check who is meant.

**Timeline**
- Reads a document from start to end and lists events, payments and people, sorted by date.
- Each fact has an exact quote, which the code looks for in the document. If it isn't there, the fact is dropped.
- You can correct or delete any fact, and the chat uses your corrections.

**Documents and accounts**
- Scanned pages are read with OCR.
- Each case or subject has its own workspace, visible only to its owner.
- Light and dark mode, and a layout that works on phones.

![The Timeline: facts sorted by date, each with its page and a quote from the document](assets/timeline.png)

## How it works

The app uses retrieval-augmented generation (RAG): it finds the passages that fit a question and lets a language model answer from those only.

```mermaid
flowchart TD
    subgraph upload["1. Upload"]
        pdf["PDF"] --> text["Read the text<br/>(OCR for scans)"] --> chunks["Cut into passages<br/>of 400 characters"]
    end

    subgraph timeline["2. Timeline, on request"]
        parts["Whole document,<br/>in parts"] --> extract["AI lists facts"] --> check["Code checks quotes<br/>and dates"]
    end

    subgraph ask["3. Question"]
        search["Search by meaning<br/>and by words"] --> prompt["Build the prompt"] --> answer["AI writes the answer"]
    end

    chroma[("ChromaDB<br/>passages")]
    postgres[("PostgreSQL<br/>facts, corrections, chats")]

    chunks --> chroma
    chroma --> timeline
    chroma --> ask
    check --> postgres
    postgres -. "who is meant,<br/>your corrections" .-> prompt
    answer --> postgres
```

### Design choices worth a look

| Choice | Why | Code |
|---|---|---|
| **Two searches in one** | Searching by meaning misses names and section numbers, and searching by words misses synonyms. Both rankings are combined with Reciprocal Rank Fusion. | [`retriever.py`](backend/app/core/rag/retriever.py), [`keywords.py`](backend/app/core/rag/keywords.py) |
| **A chain of free models** | Each free model has a small daily limit. If one is busy or fails, even in the middle of an answer, the next one takes over. | [`client.py`](backend/app/core/llm/client.py) |
| **Code checks the model** | An invented event in a list of dates looks as real as the others, so a fact without a matching quote is not saved. | [`extract.py`](backend/app/core/timeline/extract.py) |
| **No half answers** | If the connection to a model breaks, its text is thrown away, because half a legal answer can look complete. | [`client.py`](backend/app/core/llm/client.py) |
| **Answers survive a refresh** | The answer is written in the background and saved, even if the page is closed. | [`chat.py`](backend/app/api/routes/chat.py), [`generation.py`](backend/app/core/llm/generation.py) |
| **A small agent, in plain Python** | The model may search again or look in the Timeline before it answers, with at most 3 requests per question. It is new and [switched off by default](#settings). | [`agent.py`](backend/app/core/agent/agent.py) |

### Using it for other documents

Only the wording is specific to legal files. To adapt the app to another field, change these places:

| What | Where |
|---|---|
| Instructions for answering questions | `SYSTEM_PROMPT` in [`prompt.py`](backend/app/core/rag/prompt.py) |
| Which facts the Timeline looks for, and what it skips | `PROMPT` and `GENERIC_WORDS` in [`extract.py`](backend/app/core/timeline/extract.py) |
| Name, logo and example questions | [`components/`](frontend/src/components) and [`pages/`](frontend/src/pages) |

So far, the answers have been tested on legal-style documents only.

## Built with

| Part | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS |
| Backend | Python 3.11, FastAPI, SQLAlchemy |
| Data | PostgreSQL for records, ChromaDB for passages, PDFs on disk |
| Language models | Groq, OpenRouter (optional), Ollama (local) |
| Search model | `bge-small-en-v1.5`, runs on the server's CPU |
| Reading PDFs | pdfplumber, Tesseract OCR |
| Running it | Docker Compose, nginx, Caddy for HTTPS |

## Getting started

You need [Docker](https://docs.docker.com/get-docker/) with Docker Compose, about 10 GB of free disk space, and preferably a free [Groq API key](https://console.groq.com/keys).

1. Get the code and create your settings file:

   ```bash
   git clone https://github.com/VedantNagar/Project.git
   cd Project
   cp .env.example .env
   ```

2. Open `.env` and add your key after `GROQ_API_KEY=`.

3. Start the app. The first build downloads several gigabytes, so it takes a while.

   ```bash
   docker compose up -d --build
   ```

4. Download the local model, once. It answers when no cloud model is available, and it is required if you don't have a key.

   ```bash
   docker compose exec ollama ollama pull qwen2.5:1.5b
   ```

5. Open <http://localhost:3000> and create an account.

The API documentation is at <http://localhost:8000/docs>.

`docker compose down` stops the app and keeps your data. **Adding `-v` deletes all of it.**

> [!WARNING]
> These settings are for your own computer. They use a default database password and signing key. For a server, use the [production setup](#running-it-on-a-server).

### Settings

Set these in `.env`, then run `docker compose up -d` again.

| Setting | Default | Meaning |
|---|---|---|
| `GROQ_API_KEY` | empty | Without it, Groq is skipped |
| `OPENROUTER_API_KEY`, `OPENROUTER_MODELS` | empty | Both are needed to use OpenRouter |
| `LLM_PROVIDERS` | `groq,openrouter,ollama` | The order in which providers are tried |
| `AGENT_ENABLED` | `false` | Lets the chat search again or use the Timeline before it answers |

All other settings and their defaults are in [`config.py`](backend/app/config.py). In Docker, they take effect only if you add them to the backend's `environment` in [`docker-compose.yml`](docker-compose.yml).

## Privacy

Where your text goes depends on the model that answers:

| | Cloud model (Groq, OpenRouter) | Ollama only (`LLM_PROVIDERS=ollama`) |
|---|---|---|
| Asking a question | The question, recent messages, the passages found and facts from the Timeline are sent to the provider | Nothing leaves the server |
| Reading a document for the Timeline | The **whole text** is sent, and only after you press "Read document" | Nothing leaves the server |

Reading PDFs, OCR and search always run on your own server. Check your provider's data terms before you upload confidential files. Using only Ollama is the private option, but its small model is much slower and weaker.

## Running it on a server

The production file adds HTTPS and leaves only ports 80 and 443 open. The app has been prepared for this but hasn't run on a public server yet.

1. Point a domain at the server.
2. Fill in `DOMAIN`, `SECRET_KEY`, `POSTGRES_PASSWORD` and `REGISTRATION_CODE` in `.env`. [`.env.example`](.env.example) explains each one and how to generate it.
3. Start it:

   ```bash
   docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
   ```

**Security:**
- Passwords are hashed with bcrypt.
- Every request checks who owns the data. Other people's data returns "not found".
- Login attempts are limited per IP address.
- New accounts need the invite code in `REGISTRATION_CODE`. If it is empty, anyone can register.
- In production, the backend refuses to start with a weak signing key.

## Backup and restore

A backup is one file with the accounts, chats, facts, PDFs and search data. Run these in the project folder:

| | Windows | Linux, macOS |
|---|---|---|
| Make a backup | `scripts\backup` | `sh scripts/backup.sh` |
| List the backups | `scripts\restore` | `sh scripts/restore.sh` |
| Restore one | `scripts\restore <file name>` | `sh scripts/restore.sh <file name>` |

- The app is unavailable for a short time, because its backend is stopped while files are copied.
- Restoring **replaces everything** in the app. It asks first, checks the file, and saves a copy of the current data.
- Files go to `backups/`, and the newest 7 are kept. Change this with `BACKUP_DIR` and `BACKUP_KEEP` in `.env`.
- Backups are not encrypted and contain all documents, so keep them private. `.env` is not included; store your keys separately.
- Keep a copy on another disk. A backup doesn't help if it is lost together with the original.

## Development

Run the backend in Docker and the frontend with live reload. This needs Node.js 22.

```bash
docker compose up -d backend
cd frontend
npm ci
npm run dev
```

Open <http://localhost:5173>. Requests to `/api` are passed on to the backend.

| Task | Command |
|---|---|
| Check and build the frontend | `npm run lint` and `npm run build`, in `frontend/` |
| Apply backend changes | `docker compose up -d --build backend` |
| See which model answered, and why others were skipped | `docker compose logs backend` |

After changing `CHUNK_SIZE` or the search model, process all documents again:

```bash
docker compose stop backend
docker compose run --rm backend python -m app.reindex
docker compose start backend
```

### Project structure

```
backend/app/
├── api/routes/       HTTP endpoints: accounts, workspaces, documents, chat, timeline
├── auth/             password hashing and login tokens
├── core/
│   ├── documents/    check, read (with OCR) and split PDFs
│   ├── embeddings/   turn text into vectors
│   ├── vectorstore/  store and search passages (ChromaDB)
│   ├── rag/          both searches, and the prompt
│   ├── timeline/     read whole documents for facts
│   ├── agent/        search again or use the Timeline before answering
│   ├── llm/          the chain of models, streaming, stopping
│   └── storage/      save the PDF files
└── database/         tables and request formats
frontend/src/
├── api/              all calls to the backend
├── pages/            login, workspaces, one workspace, account
├── components/       chat, documents, timeline, shared parts
└── lib/              small helpers, such as matching citations
```

## What was measured

The main decisions were tested on made-up case files. These are small tests, mostly run once, so treat them as a direction and not as proof.

| Question | Result |
|---|---|
| Does adding word search help? | With exact names or numbers, the right passage was found for 8 of 8 questions instead of 5 of 8 |
| Are shorter passages better? | The right passage was found in 38 of 60 searches instead of 28, with about the same amount of text |
| Can search collect every fact of a case? | No: at best 10 of 23. Reading each file once found 22 of 23, which is why the Timeline exists |

## Known limitations

- **Broad questions are weak in the chat**, for example "What is the full history of this case?" It sees 12 short passages per question. The Timeline covers this better.
- **Wording matters.** Questions in other words than the document uses still miss the right passage about half the time.
- **The AI can be wrong**, for example about who "it" or "he" is. The warning catches many of these cases, but not all.
- **English only.** The search model and OCR are set up for English.
- **One server process.** A restart during an upload leaves that document unfinished; delete it and upload it again.
- **Backups don't run by themselves.** Run the command regularly, or let your system's scheduler do it.
- **No automated tests in this repository yet.**
- **S3 storage is incomplete.** Only local storage works from start to end.

## Roadmap

- [x] Search by meaning and by words
- [x] Timeline with checked quotes and user corrections
- [ ] Compare answers with and without the agent, then decide whether to switch it on
- [x] Backup and restore
- [ ] Automated tests in the repository
- [ ] First deployment to a server
- [ ] Case report, written by a planner, a researcher and an analyst agent
- [ ] A general version, with the legal wording as one option

## Disclaimer

This is a personal project. It helps you find things in your documents and does not give legal advice. Check every answer against the original before you rely on it.
