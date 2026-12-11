import { forwardRef, memo, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { visibleStreamText } from './stream-response'

export interface StreamingReplyHandle { update: (raw: string) => void }

/** Only this small bubble re-renders during token delivery; full Markdown renders once at completion. */
const StreamingReply = memo(forwardRef<StreamingReplyHandle>(function StreamingReply(_, ref) {
  const [text, setText] = useState('')
  const pending = useRef('')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const bubble = useRef<HTMLElement>(null)
  useImperativeHandle(ref, () => ({ update(raw) {
    pending.current = raw
    if (timer.current !== null) return
    timer.current = setTimeout(() => {
      timer.current = null
      setText(visibleStreamText(pending.current))
    }, 50)
  } }), [])
  useEffect(() => () => { if (timer.current !== null) clearTimeout(timer.current) }, [])
  useEffect(() => {
    const log = bubble.current?.parentElement
    if (log && log.scrollHeight - log.scrollTop - log.clientHeight < 180) log.scrollTop = log.scrollHeight
  }, [text])
  return <article ref={bubble} className="chat-message chat-assistant streaming-reply" aria-busy="true">
    <span className="chat-author">导师</span>
    <div className="chat-bubble">{text ? <p className="streaming-text">{text}<span className="streaming-cursor" aria-hidden="true">▍</span></p>
      : <p className="chat-thinking" role="status"><span className="thinking-spinner" aria-hidden="true" />导师正在思考中...</p>}</div>
  </article>
}))

export default StreamingReply
