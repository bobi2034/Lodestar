import { useEffect, useRef, useState } from 'react'
import { isTauri } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { Pin } from 'lucide-react'

export default function AlwaysOnTopButton() {
  const desktop = isTauri()
  const [isAlwaysOnTop, setIsAlwaysOnTop] = useState(false)
  const [pending, setPending] = useState(desktop)
  const [error, setError] = useState('')
  const lock = useRef(false)

  useEffect(() => {
    if (!desktop) return
    let active = true
    void getCurrentWindow().isAlwaysOnTop()
      .then(value => { if (active) setIsAlwaysOnTop(value) })
      .catch(reason => {
        console.warn('[window] 读取置顶状态失败', reason)
        if (active) setError('读取置顶状态失败，请点击重试。')
      })
      .finally(() => { if (active) setPending(false) })
    return () => { active = false }
  }, [desktop])

  async function toggle() {
    if (!desktop || lock.current) return
    lock.current = true
    setPending(true)
    setError('')
    try {
      const appWindow = getCurrentWindow()
      const current = await appWindow.isAlwaysOnTop()
      await appWindow.setAlwaysOnTop(!current)
      setIsAlwaysOnTop(!current)
    } catch (reason) {
      console.error('[window] 切换置顶失败', reason)
      setError('窗口置顶设置失败，请重试。')
    } finally {
      lock.current = false
      setPending(false)
    }
  }

  const label = !desktop ? '窗口置顶仅在桌面应用中可用' : isAlwaysOnTop ? '关闭窗口置顶' : '开启窗口置顶'
  return <div className="pin-control">
    <button type="button" className={`settings-trigger pin-trigger${isAlwaysOnTop ? ' is-active' : ''}`}
      disabled={!desktop || pending} aria-pressed={isAlwaysOnTop} aria-label={label} title={label}
      onClick={() => void toggle()}>
      <Pin size={18} fill={isAlwaysOnTop ? 'currentColor' : 'none'} aria-hidden="true" />
    </button>
    {error && <span className="pin-error" role="alert">{error}</span>}
  </div>
}
