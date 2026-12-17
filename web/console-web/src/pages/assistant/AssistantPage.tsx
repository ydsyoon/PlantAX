import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router'
import { useTranslation } from 'react-i18next'
import { useApi } from '../../api/apiContext'
import type { RagSource } from '../../api/types'
import { PageHeader, Panel } from '../../components/Panel'
import { ApiErrorAlert, EmptyState } from '../../components/StatusViews'
import { extractKeywords, highlightSegments, splitCitations } from '../../lib/highlight'
import { formatNumber } from '../../lib/format'

interface ChatMessage {
  id: number
  role: 'user' | 'assistant'
  content: string
  question?: string
  sources: RagSource[]
  status: 'streaming' | 'done' | 'error' | 'aborted'
  error?: unknown
}

const SUGGESTIONS = ['assistant.suggest.h2s', 'assistant.suggest.hotWork', 'assistant.suggest.loto', 'assistant.suggest.pump']

function SourceCard({ source, index, keywords, active }: { source: RagSource; index: number; keywords: string[]; active: boolean }) {
  const { t } = useTranslation()
  return (
    <article className="source-card" id={`source-${index}`} style={active ? { borderColor: 'var(--accent)', boxShadow: '0 0 0 1px var(--accent)' } : undefined} aria-current={active}>
      <header className="row-between">
        <strong>
          [{index}] {source.title}
        </strong>
        <span className="small muted mono">{formatNumber(source.score, 2)}</span>
      </header>
      <div className="small muted mono" style={{ margin: '2px 0 6px' }}>
        {source.docId} · {t('assistant.chunk')} {source.chunkId}
      </div>
      <p className="small" style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
        {highlightSegments(source.text, keywords).map((segment, position) => (segment.highlighted ? <mark key={position}>{segment.text}</mark> : <span key={position}>{segment.text}</span>))}
      </p>
    </article>
  )
}

export default function AssistantPage() {
  const { t } = useTranslation()
  const api = useApi()
  const [searchParams] = useSearchParams()
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState(() => searchParams.get('q') ?? '')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [activeSource, setActiveSource] = useState<number | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const logRef = useRef<HTMLDivElement | null>(null)
  const nextId = useRef(1)
  const status = useQuery({ queryKey: ['ai', 'rag', 'status'], queryFn: api.ai.ragStatus, retry: 0 })

  const streaming = messages.some((message) => message.status === 'streaming')
  const selected = messages.find((message) => message.id === selectedId) ?? [...messages].reverse().find((message) => message.role === 'assistant')

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight })
  }, [messages])

  useEffect(() => () => abortRef.current?.abort(), [])

  const updateMessage = (id: number, patch: (message: ChatMessage) => Partial<ChatMessage>) =>
    setMessages((current) => current.map((message) => (message.id === id ? { ...message, ...patch(message) } : message)))

  const ask = async (question: string) => {
    const trimmed = question.trim()
    if (!trimmed || streaming) return
    const userId = nextId.current++
    const assistantId = nextId.current++
    setMessages((current) => [
      ...current,
      { id: userId, role: 'user', content: trimmed, sources: [], status: 'done' },
      { id: assistantId, role: 'assistant', content: '', question: trimmed, sources: [], status: 'streaming' },
    ])
    setSelectedId(assistantId)
    setActiveSource(null)
    setInput('')
    const controller = new AbortController()
    abortRef.current = controller
    try {
      await api.ai.askStream(
        trimmed,
        {
          onToken: (token) => updateMessage(assistantId, (message) => ({ content: message.content + token })),
          onSources: (sources) => updateMessage(assistantId, () => ({ sources })),
        },
        controller.signal,
      )
      updateMessage(assistantId, () => ({ status: 'done' }))
    } catch (error) {
      if (controller.signal.aborted) updateMessage(assistantId, () => ({ status: 'aborted' }))
      else updateMessage(assistantId, () => ({ status: 'error', error }))
    } finally {
      abortRef.current = null
    }
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    void ask(input)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      void ask(input)
    }
  }

  const keywords = selected?.question ? extractKeywords(selected.question) : []

  return (
    <div className="stack">
      <PageHeader
        title={t('assistant.title')}
        description={t('assistant.description')}
        code="UI-09"
        actions={
          status.data ? (
            <span className="chip small">
              {status.data.llmProvider} · {status.data.llmModel} · {t('assistant.chunks', { count: status.data.chunks })}
            </span>
          ) : status.isError ? (
            <span className="chip small">{t('assistant.statusUnknown')}</span>
          ) : undefined
        }
      />
      <div className="grid grid-main-side">
        <Panel flush title={t('assistant.chat')}>
          <div className="chat">
            <div className="chat-log" ref={logRef} role="log" aria-live="polite" aria-label={t('assistant.chat')}>
              {messages.length === 0 && (
                <div className="state-box">
                  <span>{t('assistant.empty')}</span>
                  <div className="row" style={{ justifyContent: 'center' }}>
                    {SUGGESTIONS.map((key) => (
                      <button key={key} type="button" className="btn btn-sm" onClick={() => void ask(t(key))}>
                        {t(key)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {messages.map((message) =>
                message.role === 'user' ? (
                  <div key={message.id} className="bubble user">
                    {message.content}
                  </div>
                ) : (
                  <div
                    key={message.id}
                    className="bubble assistant"
                    style={selected?.id === message.id ? { borderColor: 'var(--accent)' } : undefined}
                    onClick={() => setSelectedId(message.id)}
                    data-testid="assistant-message"
                  >
                    {message.content === '' && message.status === 'streaming' ? (
                      <span className="muted">{t('assistant.thinking')}</span>
                    ) : (
                      splitCitations(message.content).map((part, index) =>
                        part.citation !== null ? (
                          <button
                            key={index}
                            type="button"
                            className="btn btn-ghost cite"
                            style={{ padding: 0, minHeight: 0 }}
                            aria-label={t('assistant.showSource', { index: part.citation })}
                            onClick={(event) => {
                              event.stopPropagation()
                              setSelectedId(message.id)
                              setActiveSource(part.citation)
                              document.getElementById(`source-${part.citation}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
                            }}
                          >
                            {part.text}
                          </button>
                        ) : (
                          <span key={index}>{part.text}</span>
                        ),
                      )
                    )}
                    {message.status === 'streaming' && message.content && <span className="blink">▍</span>}
                    {message.status === 'aborted' && <div className="small muted">{t('assistant.aborted')}</div>}
                    {message.status === 'error' && (
                      <div style={{ marginTop: 6 }}>
                        <ApiErrorAlert error={message.error} title={t('assistant.failed')} />
                      </div>
                    )}
                  </div>
                ),
              )}
            </div>
            <form className="chat-input" onSubmit={submit}>
              <label htmlFor="assistant-input" className="visually-hidden">
                {t('assistant.inputLabel')}
              </label>
              <textarea id="assistant-input" value={input} placeholder={t('assistant.placeholder')} onChange={(event) => setInput(event.target.value)} onKeyDown={onKeyDown} rows={2} />
              {streaming ? (
                <button type="button" className="btn btn-danger" onClick={() => abortRef.current?.abort()}>
                  {t('assistant.stop')}
                </button>
              ) : (
                <button type="submit" className="btn btn-primary" disabled={!input.trim()}>
                  {t('assistant.send')}
                </button>
              )}
            </form>
          </div>
        </Panel>
        <Panel title={t('assistant.sources')} subtitle={selected?.question ? t('assistant.sourcesFor', { question: selected.question }) : undefined}>
          {!selected || selected.sources.length === 0 ? (
            <EmptyState message={selected?.status === 'streaming' ? t('assistant.waitingSources') : t('assistant.noSources')} />
          ) : (
            <div className="stack" style={{ gap: 10, maxHeight: '64vh', overflowY: 'auto' }}>
              {selected.sources.map((source, index) => (
                <SourceCard key={`${source.docId}-${source.chunkId}`} source={source} index={index + 1} keywords={keywords} active={activeSource === index + 1} />
              ))}
            </div>
          )}
        </Panel>
      </div>
    </div>
  )
}
