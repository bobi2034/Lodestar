import { Check, Clipboard } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ComponentProps } from 'react'
import type { ExtraProps } from 'react-markdown'

export default function CodeBlock({ children, node, ...props }: ComponentProps<'pre'> & ExtraProps) {
  const pre = useRef<HTMLPreElement>(null)
  const [status, setStatus] = useState<'idle' | 'copied' | 'error'>('idle')
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const code = node?.children.find((child) => child.type === 'element' && child.tagName === 'code')
  const language = code?.type === 'element' && Array.isArray(code.properties.className)
    ? code.properties.className.find((name) => typeof name === 'string' && name.startsWith('language-'))
    : undefined

  useEffect(() => () => clearTimeout(timer.current), [])

  async function copy() {
    const text = (pre.current?.textContent ?? '').replace(/\n$/, '')
    try {
      await navigator.clipboard.writeText(text)
      setStatus('copied')
    } catch {
      setStatus('error')
    }
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setStatus('idle'), 2000)
  }

  return (
    <div className="code-frame">
      <div className="code-toolbar">
        <span>{typeof language === 'string' ? language.slice(9) : '代码'}</span>
        <button type="button" onClick={() => void copy()}>
          {status === 'copied' ? <Check size={14} aria-hidden="true" /> : <Clipboard size={14} aria-hidden="true" />}
          <span aria-live="polite">{status === 'copied' ? '已复制' : status === 'error' ? '复制失败，重试' : '复制'}</span>
        </button>
      </div>
      <pre {...props} ref={pre}>{children}</pre>
    </div>
  )
}
