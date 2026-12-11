import { useEffect, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import { isTauri } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { register, unregister } from '@tauri-apps/plugin-global-shortcut'
import { Scan } from 'lucide-react'
import { mapCaptureRegion, readDisplayMetrics } from './recordingGeometry'
import type { CaptureRect } from './recordingGeometry'

type Phase = 'idle' | 'select' | 'prepare' | 'record'
interface Props {
  disabled: boolean
  onBusy: (busy: boolean) => void
  onFile: (file: File) => void
  onError: (message: string) => void
}

export default function RegionRecorder({ disabled, onBusy, onFile, onError }: Props) {
  const [phase, setPhase] = useState<Phase>('idle')
  const [selection, setSelection] = useState<CaptureRect | null>(null)
  const [remaining, setRemaining] = useState(30)
  const [toast, setToast] = useState('')
  const phaseRef = useRef<Phase>('idle')
  const videoRef = useRef<HTMLVideoElement>(null)
  const source = useRef<MediaStream | null>(null)
  const cropped = useRef<MediaStream | null>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  const mounted = useRef(true)
  const pending = useRef(false)
  const shortcutOwned = useRef(false)
  const hidden = useRef(false)
  const restoring = useRef<Promise<void> | null>(null)
  const session = useRef(0)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  const tick = useRef<ReturnType<typeof setInterval> | undefined>(undefined)
  const animation = useRef(0)
  const startPoint = useRef<{ x: number; y: number } | null>(null)
  const dragBox = useRef<{ width: number; height: number; dpr: number } | null>(null)
  const callbacks = useRef({ onBusy, onFile, onError })
  callbacks.current = { onBusy, onFile, onError }

  function changePhase(next: Phase) { phaseRef.current = next; if (mounted.current) setPhase(next) }
  async function restoreWindow() {
    if (restoring.current) return restoring.current
    if (!isTauri() || !hidden.current) return
    restoring.current = (async () => {
      try {
        const win = getCurrentWindow()
        await win.show()
        await win.unminimize()
        await win.setFocus()
        hidden.current = false
      } catch (error) {
        console.error('[recording] 恢复窗口失败', error)
        if (mounted.current) callbacks.current.onError('自动恢复窗口失败，请从任务栏重新打开 Lodestar。')
      }
    })()
    try { await restoring.current } finally { restoring.current = null }
  }
  function release() {
    cancelAnimationFrame(animation.current)
    clearInterval(tick.current)
    timers.current.forEach(clearTimeout); timers.current = []
    const capture = recorder.current
    recorder.current = null
    if (capture) {
      capture.onstop = null; capture.ondataavailable = null; capture.onerror = null
      if (capture.state !== 'inactive') {
        try { capture.stop() } catch (error) { console.warn('[recording] 停止录制失败', error) }
      }
    }
    source.current?.getTracks().forEach(track => track.stop())
    cropped.current?.getTracks().forEach(track => track.stop())
    source.current = null; cropped.current = null
    if (videoRef.current) { videoRef.current.pause(); videoRef.current.srcObject = null }
    if (shortcutOwned.current) {
      shortcutOwned.current = false
      void unregister('Alt+S').catch(error => console.warn('[recording] 快捷键释放失败', error))
    }
    startPoint.current = null; pending.current = false
  }
  async function cancel(message?: string) {
    session.current++
    if (mounted.current) setToast('')
    release()
    await restoreWindow()
    changePhase('idle')
    if (mounted.current) {
      callbacks.current.onBusy(false)
      if (message) callbacks.current.onError(message)
    }
  }
  function stop() {
    if (phaseRef.current === 'prepare') { void cancel(); return }
    const capture = recorder.current
    if (capture?.state === 'recording') {
      capture.stop()
      // Stop capture immediately, before the asynchronous final data event.
      cancelAnimationFrame(animation.current); clearInterval(tick.current)
      source.current?.getTracks().forEach(track => track.stop())
      cropped.current?.getTracks().forEach(track => track.stop())
      void restoreWindow()
    }
  }
  useEffect(() => {
    mounted.current = true
    const leaving = () => { void cancel() }
    const key = (event: KeyboardEvent) => { if (event.altKey && event.code === 'KeyS') { event.preventDefault(); stop() } }
    window.addEventListener('keydown', key)
    window.addEventListener('pagehide', leaving)
    window.addEventListener('beforeunload', leaving)
    return () => {
      mounted.current = false; session.current++
      window.removeEventListener('keydown', key)
      window.removeEventListener('pagehide', leaving)
      window.removeEventListener('beforeunload', leaving)
      release(); void restoreWindow()
    }
  }, [])
  useEffect(() => {
    if (phase !== 'select' || !source.current || !videoRef.current) return
    videoRef.current.srcObject = source.current
    void videoRef.current.play().catch(() => void cancel('无法预览共享画面，请重新选择。'))
  }, [phase])

  async function begin() {
    if (disabled || pending.current || phaseRef.current !== 'idle') return
    pending.current = true
    callbacks.current.onBusy(true)
    window.alert('建议只框选特定的代码编辑区域，注意保护个人隐私。录屏中按 Alt+S 停止并分析。')
    const token = ++session.current
    const display = readDisplayMetrics()
    console.info('[recording] 当前预览屏幕', display.screenPhysicalWidth, display.screenPhysicalHeight, display.devicePixelRatio)
    try {
      if (!navigator.mediaDevices?.getDisplayMedia || typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) throw new Error('unsupported')
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false })
      if (!mounted.current || token !== session.current) { stream.getTracks().forEach(track => track.stop()); return }
      source.current = stream
      const track = stream.getVideoTracks()[0]
      if (!track || track.readyState === 'ended') throw new Error('no source')
      track.addEventListener('ended', () => {
        if (token !== session.current) return
        if (recorder.current?.state === 'recording') stop()
        else if (!recorder.current) void cancel()
      }, { once: true })
      setSelection(null); changePhase('select')
    } catch (error) {
      console.warn('[recording] 共享失败', error)
      await cancel('未获取到录屏权限，请检查系统设置。')
    }
  }

  async function record(region: CaptureRect, box: DOMRect) {
    const video = videoRef.current
    if (phaseRef.current !== 'select' || !video?.videoWidth || region.width < 16 || region.height < 16) return
    const { x, y, width, height } = mapCaptureRegion(region, box,
      { width: video.videoWidth, height: video.videoHeight }, window.devicePixelRatio)
    if (width < 16 || height < 16) { setSelection(null); return }
    const captureVideo = video
    const token = session.current
    const sourceWidth = video.videoWidth, sourceHeight = video.videoHeight
    changePhase('prepare')
    setToast('正在录制，按 Alt+S 停止')
    try {
      if (isTauri()) {
        await register('Alt+S', event => { if (event.state === 'Pressed') stop() })
        shortcutOwned.current = true
        if (!mounted.current || token !== session.current) { release(); return }
        hidden.current = true
        await getCurrentWindow().hide()
      }
      if (!mounted.current || token !== session.current) { await restoreWindow(); return }
      timers.current.push(setTimeout(() => {
        if (token === session.current && mounted.current) startCapture()
      }, 1000))
    } catch (error) {
      console.error('[recording] 隐藏窗口或注册快捷键失败', error)
      await cancel('无法启用 Alt+S 或隐藏窗口，请检查快捷键占用并重试。')
    }

    function startCapture() {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = width; canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) throw new Error('canvas')
        cropped.current = canvas.captureStream(30)
        const mimeType = ['video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find(type => MediaRecorder.isTypeSupported(type))
        const capture = new MediaRecorder(cropped.current, { ...(mimeType ? { mimeType } : {}), videoBitsPerSecond: 1_500_000 })
        recorder.current = capture
        const chunks: Blob[] = []
        capture.ondataavailable = event => { if (event.data.size) chunks.push(event.data) }
        capture.onerror = () => void cancel('录制失败，请重试。')
        capture.onstop = async () => {
          if (token !== session.current || !mounted.current) return
          const blob = new Blob(chunks, { type: capture.mimeType })
          release()
          await restoreWindow()
          if (!mounted.current || token !== session.current) return
          changePhase('idle'); callbacks.current.onBusy(false)
          if (!blob.size) { callbacks.current.onError('未录到有效画面，请重试。'); return }
          setToast('已停止录制，正在提取画面并分析...')
          timers.current.push(setTimeout(() => { if (mounted.current) setToast('') }, 5000))
          callbacks.current.onFile(new File([blob], `region-${Date.now()}.${blob.type.includes('mp4') ? 'mp4' : 'webm'}`, { type: blob.type }))
        }
        capture.start(250)
        changePhase('record'); setRemaining(30)
        const started = performance.now()
        let lastDraw = -Infinity, draws = 0, sampleStarted = started
        function draw() {
          if (capture.state !== 'recording' || token !== session.current) return
          const now = performance.now()
          if (now - started >= 30000) { stop(); return }
          if (now - lastDraw < 30) return
          if (captureVideo.videoWidth !== sourceWidth || captureVideo.videoHeight !== sourceHeight) {
            void cancel('共享窗口尺寸已变化，请重新框选。'); return
          }
          try { ctx!.drawImage(captureVideo, x, y, width, height, 0, 0, width, height) }
          catch { void cancel('无法读取共享画面，请重试。'); return }
          lastDraw = now; draws++
          // Measure actual drawing throughput, not static-screen change frequency.
          if (now - sampleStarted >= 5000) {
            if (draws / ((now - sampleStarted) / 1000) < 2) { void cancel('录制帧率过低，已停止以保护设备性能。'); return }
            draws = 0; sampleStarted = now
          }
          setRemaining(current => { const next = Math.max(0, 30 - Math.floor((now - started) / 1000)); return current === next ? current : next })
        }
        const render = () => { draw(); if (capture.state === 'recording') animation.current = requestAnimationFrame(render) }
        render()
        tick.current = setInterval(draw, 1000 / 30)
        timers.current.push(setTimeout(stop, 30000))
      } catch (error) {
        console.error('[recording] 录制失败', error)
        void cancel('当前环境无法录制裁剪画面，请重试。')
      }
    }
  }

  function point(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    return { x: Math.max(0, Math.min(box.width, event.clientX - box.left)), y: Math.max(0, Math.min(box.height, event.clientY - box.top)) }
  }
  function rectangle(end: { x: number; y: number }): CaptureRect {
    const start = startPoint.current!
    return { x: Math.min(start.x, end.x), y: Math.min(start.y, end.y), width: Math.abs(start.x - end.x), height: Math.abs(start.y - end.y) }
  }
  return <>
    <button type="button" disabled={disabled || phase !== 'idle'} onClick={() => void begin()}><Scan size={16} aria-hidden="true" />区域录屏</button>
    <span className="recording-hint">提示：录屏中按 Alt+S 停止并分析</span>
    {phase !== 'idle' && <video ref={videoRef} muted playsInline className={phase === 'select' ? 'region-source' : 'recording-source'} />}
    {phase === 'select' && <div className="region-overlay" role="dialog" aria-modal="true" aria-label="框选录屏区域">
      <div className="region-selection-layer"
        onPointerDown={event => {
          if (event.button !== 0) return
          event.currentTarget.setPointerCapture(event.pointerId)
          const box = event.currentTarget.getBoundingClientRect()
          dragBox.current = { width: box.width, height: box.height, dpr: window.devicePixelRatio }
          startPoint.current = point(event); setSelection(null)
        }}
        onPointerMove={event => { if (startPoint.current) setSelection(rectangle(point(event))) }}
        onPointerCancel={() => { startPoint.current = null; setSelection(null) }}
        onPointerUp={event => {
          if (!startPoint.current) return
          const box = event.currentTarget.getBoundingClientRect(), before = dragBox.current
          const rect = rectangle(point(event)); startPoint.current = null
          if (!before || before.width !== box.width || before.height !== box.height || before.dpr !== window.devicePixelRatio) { setSelection(null); return }
          setSelection(rect); void record(rect, box)
        }}>
        {selection && <div className="region-selection" style={{ left: selection.x, top: selection.y, width: selection.width, height: selection.height }} />}
      </div>
      <div className="region-instructions">拖拽框选共享屏幕或窗口；松开后隐藏主窗口，1 秒后录制。按 Alt+S 停止。<button type="button" onClick={() => void cancel()}>取消</button></div>
    </div>}
    {(phase === 'prepare' || phase === 'record') && <div className="recording-controls" role="status">
      正在录制，按 Alt+S 停止 · {phase === 'prepare' ? '1 秒后开始' : `剩余 ${remaining} 秒`}
      <button type="button" onClick={stop}>停止并分析</button><button type="button" onClick={() => void cancel()}>取消录制</button>
    </div>}
    {toast && <div className="recording-toast" role="status">{toast}</div>}
  </>
}
