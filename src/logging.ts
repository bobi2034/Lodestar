import { isTauri } from '@tauri-apps/api/core'
import { error, warn } from '@tauri-apps/plugin-log'

let initialized = false

function describe(value: unknown): string {
  if (value instanceof Error) return value.stack ?? `${value.name}: ${value.message}`
  if (typeof value === 'string') return value
  try { return JSON.stringify(value) ?? String(value) } catch { return '[无法序列化的错误]' }
}

/** Never persist image payloads or common credential formats in diagnostic logs. */
function redact(text: string): string {
  return text
    .replace(/data:[^\s,]*;base64,[a-z\d+/=]+/gi, '[图片数据已隐藏]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [已隐藏]')
    .replace(/\bsk-[a-z\d_-]+/gi, '[密钥已隐藏]')
    .replace(/((?:api[_-]?key|authorization|access[_-]?token)["']?\s*[:=]\s*["']?)[^\s"',}]+/gi, '$1[已隐藏]')
    .slice(0, 12000)
}

export function initializeLogging() {
  if (initialized || !isTauri()) return
  initialized = true
  const originalError = console.error.bind(console)
  const originalWarn = console.warn.bind(console)
  function write(level: 'error' | 'warn', values: unknown[]) {
    const message = redact(values.map(describe).join(' '))
    void (level === 'error' ? error(message) : warn(message)).catch(() => {
      // Do not call the wrapped console method here: a failed IPC must not recurse.
      originalWarn('[logging] 本地日志写入失败。')
    })
  }
  console.error = (...values: unknown[]) => { originalError(...values); write('error', values) }
  console.warn = (...values: unknown[]) => { originalWarn(...values); write('warn', values) }
  window.addEventListener('error', (event) => {
    write('error', [event.error ?? `${event.message} (${event.filename}:${event.lineno}:${event.colno})`])
  })
  window.addEventListener('unhandledrejection', (event) => {
    write('error', ['未处理的 Promise 错误', event.reason])
  })
}
