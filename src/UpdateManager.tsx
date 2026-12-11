import { useEffect, useRef, useState } from 'react'
import { getVersion } from '@tauri-apps/api/app'
import { isTauri } from '@tauri-apps/api/core'
import { relaunch } from '@tauri-apps/plugin-process'
import { check } from '@tauri-apps/plugin-updater'
import type { Update } from '@tauri-apps/plugin-updater'

type Phase = 'idle' | 'checking' | 'downloading' | 'installing' | 'restarting' | 'restart-needed'

function releaseUpdate(update: Update) {
  void update.close().catch(error => console.warn('[updater] 释放更新资源失败', error))
}

export default function UpdateManager() {
  const desktop = isTauri()
  const [version, setVersion] = useState('读取中…')
  const [toast, setToast] = useState<{ text: string } | null>(null)
  const [update, setUpdate] = useState<Update | null>(null)
  const [phase, setPhase] = useState<Phase>('idle')
  const [length, setLength] = useState(0)
  const [downloaded, setDownloaded] = useState(0)
  const modal = useRef<HTMLDialogElement>(null)
  const locked = useRef(false)
  const installing = phase === 'downloading' || phase === 'installing' || phase === 'restarting'
  const percent = phase !== 'downloading' ? 100 : length > 0 ? Math.min(100, Math.floor(downloaded / length * 100)) : undefined

  useEffect(() => {
    if (desktop) void getVersion().then(setVersion).catch(() => setVersion('未知'))
    else setVersion('浏览器预览')
  }, [desktop])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 4200)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    const dialog = modal.current
    if (update && dialog && !dialog.open) dialog.showModal()
    else if (!update && dialog?.open) dialog.close()
  }, [update])

  async function checkForUpdate() {
    if (!desktop || locked.current || update) return
    locked.current = true
    setPhase('checking')
    setToast(null)
    try {
      const found = await check({ timeout: 15000 })
      if (found) setUpdate(found)
      else setToast({ text: '当前已是最新版本' })
    } catch (error) {
      console.error('[updater] 检查更新失败', error)
      setToast({ text: '检查更新失败，请检查网络' })
    } finally {
      locked.current = false
      setPhase('idle')
    }
  }

  function dismiss() {
    if (!update || locked.current) return
    releaseUpdate(update)
    setUpdate(null)
    setPhase('idle')
  }

  async function restart() {
    setPhase('restarting')
    try { await relaunch() }
    catch (error) {
      console.error('[updater] 重启失败', error)
      setPhase('restart-needed')
    }
  }

  async function install() {
    if (!update || locked.current) return
    locked.current = true
    try {
      if (phase !== 'restart-needed') {
        setLength(0)
        setDownloaded(0)
        setPhase('downloading')
        try {
          await update.downloadAndInstall(event => {
            switch (event.event) {
              case 'Started': setLength(event.data.contentLength ?? 0); break
              case 'Progress': setDownloaded(bytes => bytes + event.data.chunkLength); break
              case 'Finished': setPhase('installing'); break
            }
          })
        } catch (error) {
          console.error('[updater] 下载或安装更新失败', error)
          releaseUpdate(update)
          setUpdate(null)
          setPhase('idle')
          setToast({ text: '更新安装失败，请重新检查更新后重试。' })
          return
        }
      }
      // On Windows, the installer normally exits and restarts the app itself.
      await restart()
    } finally {
      locked.current = false
    }
  }

  return <section className="update-manager" aria-labelledby="update-manager-title">
    <h3 id="update-manager-title">软件更新</h3>
    <div className="update-version-row">
      <span>当前版本 <strong>{version}</strong></span>
      <button type="button" className="profile-save-button" disabled={!desktop || phase !== 'idle' || Boolean(update)} onClick={() => void checkForUpdate()}>
        {phase === 'checking' ? '检查中…' : '检查更新'}
      </button>
    </div>
    {!desktop && <p className="profile-help">自动更新仅在桌面应用中可用。</p>}
    <div role="status" className={toast ? 'update-toast' : 'sr-only'}>{toast?.text}</div>
    <dialog ref={modal} className="update-modal" aria-labelledby="update-modal-title" onCancel={event => { event.preventDefault(); dismiss() }}>
      {update && <>
        <h2 id="update-modal-title">发现新版本 {update.version}</h2>
        <div className="update-release-notes">{update.body?.trim() || '此版本没有提供更新说明。'}</div>
        {installing && <div className="update-progress">
          <progress aria-label="下载更新进度" max={100} value={percent} />
          <small>{percent === undefined ? `${(downloaded / 1048576).toFixed(1)} MB` : `${percent}%`}</small>
        </div>}
        {phase === 'installing' && <p role="status">下载完成，正在校验并安装…</p>}
        {phase === 'restarting' && <p role="status">更新已安装，正在重启…</p>}
        {phase === 'restart-needed' && <p role="alert">更新已安装，但无法自动重启。请重试或手动重启 Lodestar。</p>}
        <footer>
          <button type="button" disabled={installing} onClick={dismiss}>{phase === 'restart-needed' ? '稍后重启' : '暂不更新'}</button>
          <button type="button" className="profile-save-button" disabled={installing} onClick={() => void install()}>{installing ? '正在更新…' : phase === 'restart-needed' ? '重新启动' : '立即更新'}</button>
        </footer>
      </>}
    </dialog>
  </section>
}
