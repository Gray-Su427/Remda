import { useEffect, useRef, useState } from 'react'
import { useStickToBottom } from '../hooks/useStickToBottom'
import { attachImageFallback } from '../markdown/imageFallback'
import { dirname, isPathInside } from '../markdown/images'
import { renderMarkdown } from '../markdown/render'
import type { ThinkingMode } from '@shared/types'
import { useChatStore } from '../stores/chatStore'
import { useSettingsStore } from '../stores/settingsStore'
import { useWorkspaceStore } from '../stores/workspaceStore'
import '../styles/chat.css'

function Markdown({
  content,
  baseDir,
  rootDir
}: {
  content: string
  baseDir?: string
  rootDir?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [html, setHtml] = useState('')
  useEffect(() => {
    let cancelled = false
    void renderMarkdown(content, { baseDir, rootDir }).then((result) => {
      if (!cancelled) setHtml(result)
    })
    return () => {
      cancelled = true
    }
  }, [content, baseDir, rootDir])
  useEffect(() => {
    const el = ref.current
    if (!el) return
    return attachImageFallback(el)
  }, [html])
  return (
    <div
      className="markdown chat__markdown"
      ref={ref}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}

export function ChatPane() {
  const {
    messages,
    streaming,
    phase,
    quote,
    error,
    send,
    stop,
    retry,
    clear,
    setQuote,
    loadFor
  } = useChatStore()
  const docPath = useWorkspaceStore((s) => s.currentDoc?.path)
  const root = useWorkspaceStore((s) => s.root)
  const thinkingMode = useSettingsStore((s) => s.settings?.thinkingMode ?? 'off')
  const saveSettings = useSettingsStore((s) => s.save)
  const [draft, setDraft] = useState('')
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const lastMessageId = messages.at(-1)?.id ?? ''
  const lastAssistant = messages.at(-1)?.role === 'assistant' ? messages.at(-1) : null
  const { scrollRef, contentRef, atBottom, scrollToBottom } = useStickToBottom(
    `${docPath ?? ''}:${messages.length}:${lastMessageId}`
  )

  const baseDir = docPath ? dirname(docPath) : undefined
  const rootDir = docPath && root && isPathInside(root, docPath) ? root : undefined

  useEffect(() => {
    if (docPath) void loadFor(docPath)
  }, [docPath, loadFor])

  const submit = async (): Promise<void> => {
    if (streaming || !draft.trim()) return
    const question = draft
    setDraft('')
    await send(question)
  }

  return (
    <div className="chat">
      <div className="chat__header">
        <span>AI 阅读助手</span>
        <div className="chat__header-tools">
          <select
            className="chat__thinking"
            aria-label="思考模式"
            value={thinkingMode}
            onChange={(e) => {
              const next = e.target.value as ThinkingMode
              void saveSettings({ thinkingMode: next }).catch(() => {})
            }}
          >
            <option value="auto">思考：自动（实验性）</option>
            <option value="deep">思考：深入（实验性）</option>
            <option value="off">思考：关闭</option>
          </select>
          {thinkingMode !== 'off' && <span className="chat__thinking-badge">实验性</span>}
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => void clear()}
            disabled={messages.length === 0}
          >
            清空
          </button>
        </div>
      </div>

      <div className="chat__body">
        <div className="chat__scroll" ref={scrollRef}>
          <div className="chat__content" ref={contentRef}>
            {messages.length === 0 && (
              <p className="chat__hint">
                打开一篇文档，然后在这里提问。选中左侧文字可以直接追问。
                <br />
                快捷键：Enter 发送，Shift+Enter 换行。
              </p>
            )}
            {messages.map((message) => (
              <div key={message.id} className={`bubble bubble--${message.role}`}>
                {message.quote && (
                  <blockquote className="bubble__quote">{message.quote.text}</blockquote>
                )}
                {message.reasoning && (
                  <details className="bubble__reasoning">
                    <summary>思考过程</summary>
                    <div className="bubble__reasoning-body">{message.reasoning}</div>
                  </details>
                )}
                {message.role === 'assistant' ? (
                  <Markdown content={message.content} baseDir={baseDir} rootDir={rootDir} />
                ) : (
                  <p>{message.content}</p>
                )}
                {message.sources && message.sources.length > 0 && (
                  <details className="bubble__sources">
                    <summary>参考 {message.sources.length} 个文件</summary>
                    <ul>
                      {message.sources.map((source, index) => (
                        <li key={`${source.path}:${source.heading}:${index}`}>
                          {source.path}
                          {source.heading ? ` §${source.heading}` : ''}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                {message.notice && <p className="bubble__notice">{message.notice}</p>}
                {message.error && (
                  <div className="bubble__error" role="alert">
                    {message.error}
                  </div>
                )}
              </div>
            ))}
            {streaming && (
              <p className="chat__typing">
                {phase === 'planning'
                  ? '正在让 AI 选择文件…'
                  : phase === 'reading'
                    ? '正在阅读相关文件…'
                    : phase === 'retrieving'
                      ? '正在检索工作区…'
                      : !lastAssistant?.content &&
                          (thinkingMode !== 'off' || lastAssistant?.reasoning)
                        ? '正在思考…'
                        : '正在回答…'}
              </p>
            )}
          </div>
        </div>
        {!atBottom && messages.length > 0 && (
          <button type="button" className="btn chat__jump" onClick={scrollToBottom}>
            回到底部
          </button>
        )}
      </div>

      {error && (
        <div className="chat__error" role="alert">
          {error}
        </div>
      )}
      {messages.some((m) => m.error) && (
        <button type="button" className="btn chat__retry" onClick={() => void retry()}>
          重试
        </button>
      )}

      {quote && (
        <div className="quote-chip">
          <span className="quote-chip__text">{quote.text}</span>
          <button type="button" aria-label="移除引用" onClick={() => setQuote(null)}>
            ×
          </button>
        </div>
      )}

      <div className="chat__composer">
        <textarea
          ref={textareaRef}
          value={draft}
          placeholder="问点什么…（Enter 发送，Shift+Enter 换行）"
          rows={3}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.shiftKey || e.altKey) return
            if (e.nativeEvent.isComposing || e.keyCode === 229) return
            if (streaming) return
            e.preventDefault()
            void submit()
          }}
        />
        {streaming ? (
          <button type="button" className="btn" onClick={() => void stop()}>
            停止
          </button>
        ) : (
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => void submit()}
            disabled={!draft.trim()}
          >
            发送
          </button>
        )}
      </div>
    </div>
  )
}
