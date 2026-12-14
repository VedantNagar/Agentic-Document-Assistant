import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import Markdown from 'react-markdown'
import { useSearchParams } from 'react-router'
import remarkGfm from 'remark-gfm'
import { api } from '../api/client'
import type { Chat, Message, Source } from '../api/types'

const MAX_QUESTION = 4000 // Same limit as the backend's MessageRequest.

// Starting points for people who don't know what to ask a document tool.
const SUGGESTIONS = ['Summarise the documents in simple words.', 'Who are the parties in this case?', 'What are the important dates?']

const NO_MESSAGES: Message[] = []

// The messages we hold, tagged with the chat they belong to. Comparing that
// tag with the chat in the URL tells us, without extra state, whether the
// open chat is loaded or still loading.
interface Conversation {
  chatId: number | null
  messages: Message[]
}

export function ChatPanel({ workspaceId }: { workspaceId: number }) {
  const [chats, setChats] = useState<Chat[]>([])
  const [conversation, setConversation] = useState<Conversation>({ chatId: null, messages: [] })
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const bottom = useRef<HTMLDivElement>(null)

  // The open chat lives in the URL (?chat=12), so a refresh or a shared link
  // reopens the same conversation.
  const [searchParams, setSearchParams] = useSearchParams()
  const chatId = searchParams.get('chat') ? Number(searchParams.get('chat')) : null

  const loaded = conversation.chatId === chatId
  const messages = loaded ? conversation.messages : NO_MESSAGES
  const loadingMessages = chatId !== null && !loaded

  const selectChat = useCallback(
    (id: number | null) => {
      setError(null)
      setSearchParams((params) => {
        if (id === null) params.delete('chat')
        else params.set('chat', String(id))
        return params
      })
    },
    [setSearchParams],
  )

  // Append to / filter the open chat's messages, ignoring the update if the
  // user has meanwhile switched to another chat.
  const updateMessages = (forChat: number | null, update: (m: Message[]) => Message[]) =>
    setConversation((c) => (c.chatId === forChat ? { ...c, messages: update(c.messages) } : c))

  const loadChats = useCallback(
    () => api<Chat[]>(`/workspaces/${workspaceId}/chats`).then(setChats).catch((err) => setError(err.message)),
    [workspaceId],
  )

  useEffect(() => {
    loadChats()
  }, [loadChats])

  // Fetch the open chat's messages unless we already hold them. A chat we
  // just created is tagged before its id reaches the URL, so it is not
  // fetched: that would wipe the question shown while the answer is coming.
  const heldChatId = conversation.chatId
  useEffect(() => {
    if (chatId === null || chatId === heldChatId) return
    let stale = false // set if the user opens another chat before this answers
    api<Message[]>(`/workspaces/${workspaceId}/chats/${chatId}/messages`)
      .then((msgs) => !stale && setConversation({ chatId, messages: msgs }))
      .catch((err) => !stale && setError(err.message))
    return () => {
      stale = true
    }
  }, [chatId, heldChatId, workspaceId])

  // Keep the newest message in view.
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' })
  }, [messages, sending])

  const send = async (text: string) => {
    const question = text.trim()
    if (!question || sending) return
    setError(null)
    setSending(true)
    setInput('')

    // Show the question immediately; a negative id marks it as not yet saved.
    const pending: Message = {
      id: -Date.now(),
      chat_id: chatId ?? 0,
      role: 'user',
      content: question,
      sources: null,
      created_at: new Date().toISOString(),
    }
    // Start from what is on screen (not a previously held chat's messages).
    setConversation({ chatId, messages: [...messages, pending] })

    let id = chatId
    try {
      // No chat open yet: create one on the first question, so clicking
      // "New chat" and leaving doesn't pile up empty chats.
      if (id === null) {
        const chat = await api<Chat>(`/workspaces/${workspaceId}/chats`, { method: 'POST', body: JSON.stringify({}) })
        id = chat.id
        const newId = id
        setConversation((c) => (c.chatId === null ? { ...c, chatId: newId } : c))
        selectChat(newId)
      }

      const answer = await api<Message>(`/workspaces/${workspaceId}/chats/${id}/messages`, {
        method: 'POST',
        body: JSON.stringify({ content: question }),
      })
      updateMessages(id, (m) => [...m, answer])
      loadChats() // the backend titles a chat after its first question
    } catch (err) {
      // The backend discards an unanswered question, so we do too, and give
      // the text back so the user can simply press Send again.
      updateMessages(id, (m) => m.filter((x) => x.id !== pending.id))
      setInput(question)
      setError(err instanceof Error ? err.message : 'Could not get an answer.')
    } finally {
      setSending(false)
    }
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    send(input)
  }

  // Enter sends, Shift+Enter starts a new line: the convention of most chat apps.
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      send(input)
    }
  }

  const deleted = (id: number) => {
    setChats((list) => list.filter((c) => c.id !== id))
    if (id === chatId) selectChat(null)
  }

  return (
    <div className="mt-4 grid gap-4 md:grid-cols-[14rem_1fr]">
      <aside className="space-y-2">
        <button
          onClick={() => selectChat(null)}
          className="w-full rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-700"
        >
          + New chat
        </button>
        <ul className="space-y-1" aria-label="Chats">
          {chats.map((c) => (
            <ChatListItem key={c.id} workspaceId={workspaceId} chat={c} active={c.id === chatId} onOpen={selectChat} onDeleted={deleted} />
          ))}
        </ul>
      </aside>

      <section className="flex h-[70vh] flex-col rounded-xl border border-slate-200 bg-white">
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {loadingMessages && <p className="text-slate-500">Loading…</p>}

          {!loadingMessages && messages.length === 0 && !sending && (
            <div className="mt-10 text-center">
              <p className="text-slate-600">Ask a question about the documents in this workspace.</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {SUGGESTIONS.map((s) => (
                  <button key={s} onClick={() => send(s)} className="rounded-full border border-slate-300 px-3 py-1 text-sm text-slate-700 hover:bg-slate-100">
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m) => (m.role === 'user' ? <UserBubble key={m.id} text={m.content} /> : <AnswerBubble key={m.id} message={m} />))}

          {sending && <p className="text-sm text-slate-500">Searching your documents and writing an answer…</p>}
          <div ref={bottom} />
        </div>

        {error && (
          <p role="alert" className="mx-4 mb-2 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}

        <form onSubmit={onSubmit} className="flex gap-2 border-t border-slate-200 p-3">
          <textarea
            aria-label="Your question"
            rows={2}
            maxLength={MAX_QUESTION}
            placeholder="Ask about your documents…  (Enter to send, Shift+Enter for a new line)"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            disabled={sending}
            className="flex-1 resize-none rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none disabled:bg-slate-50"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="self-end rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50"
          >
            Send
          </button>
        </form>
      </section>
    </div>
  )
}

function ChatListItem({
  workspaceId,
  chat,
  active,
  onOpen,
  onDeleted,
}: {
  workspaceId: number
  chat: Chat
  active: boolean
  onOpen: (id: number) => void
  onDeleted: (id: number) => void
}) {
  const [confirming, setConfirming] = useState(false)

  const remove = async () => {
    try {
      await api<void>(`/workspaces/${workspaceId}/chats/${chat.id}`, { method: 'DELETE' })
      onDeleted(chat.id)
    } catch {
      setConfirming(false) // leave it in the list; the user can try again
    }
  }

  if (confirming) {
    return (
      <li className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-800">
        Delete this chat?
        <span className="ml-2 inline-flex gap-2">
          <button onClick={remove} className="font-medium underline">
            Delete
          </button>
          <button onClick={() => setConfirming(false)} className="underline">
            Cancel
          </button>
        </span>
      </li>
    )
  }

  return (
    <li className={`group flex items-center rounded-md ${active ? 'bg-slate-200' : 'hover:bg-slate-100'}`}>
      <button onClick={() => onOpen(chat.id)} className="flex-1 truncate px-3 py-2 text-left text-sm text-slate-800" title={chat.title}>
        {chat.title}
      </button>
      <button
        onClick={() => setConfirming(true)}
        aria-label={`Delete chat ${chat.title}`}
        className="px-2 text-slate-400 opacity-0 hover:text-red-600 group-hover:opacity-100 focus:opacity-100"
      >
        ×
      </button>
    </li>
  )
}

function UserBubble({ text }: { text: string }) {
  return (
    <div className="flex justify-end">
      <p className="max-w-[80%] whitespace-pre-wrap rounded-2xl bg-slate-900 px-4 py-2 text-sm text-white">{text}</p>
    </div>
  )
}

function AnswerBubble({ message }: { message: Message }) {
  return (
    <div className="max-w-[90%]">
      {/* react-markdown never renders raw HTML from the answer, so a model
          reply can't inject scripts into the page. */}
      <div className="prose prose-sm prose-slate max-w-none rounded-2xl bg-slate-100 px-4 py-3">
        <Markdown remarkPlugins={[remarkGfm]}>{message.content}</Markdown>
      </div>
      {message.sources && message.sources.length > 0 && <Sources sources={message.sources} />}
    </div>
  )
}

// Each source is a chip; clicking one shows the passage the answer used, so
// the user can check the answer against the document instead of trusting it.
function Sources({ sources }: { sources: Source[] }) {
  const [open, setOpen] = useState<number | null>(null)

  return (
    <div className="mt-2">
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className="text-slate-500">Sources:</span>
        {sources.map((s, i) => (
          <button
            key={`${s.document_id}-${s.page_number}`}
            onClick={() => setOpen(open === i ? null : i)}
            aria-expanded={open === i}
            className={`rounded-full border px-2 py-0.5 ${open === i ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 text-slate-700 hover:bg-slate-100'}`}
          >
            {s.filename ?? `Document ${s.document_id}`} · p. {s.page_number}
          </button>
        ))}
      </div>
      {open !== null && (
        <blockquote className="mt-2 whitespace-pre-wrap rounded-md border-l-4 border-slate-300 bg-white px-3 py-2 text-xs text-slate-700">
          {sources[open].excerpt ?? 'The passage text is not available for answers saved before sources showed excerpts.'}
        </blockquote>
      )}
    </div>
  )
}
