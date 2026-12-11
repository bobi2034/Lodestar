export function dynamicFrameCount(duration: number): number {
  if (duration <= 2) return 3
  if (duration <= 10) return 5
  return Math.min(8, 6 + Math.floor((duration - 10) / 7))
}

/** Extract chronologically ordered JPEG frames using the browser's native video decoder. */
export async function extractFramesFromVideo(file: File, frameCount?: number): Promise<string[]> {
  const url = URL.createObjectURL(file)
  const video = document.createElement('video')
  video.preload = 'auto'
  video.muted = true
  video.playsInline = true

  function waitFor(event: 'loadeddata' | 'seeked', action: () => void): Promise<void> {
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timer)
        video.removeEventListener(event, onReady)
        video.removeEventListener('error', onError)
      }
      const onReady = () => { cleanup(); resolve() }
      const onError = () => { cleanup(); reject(new Error('无法解码视频，请使用浏览器支持的 MP4 或 WebM 编码。')) }
      const timer = setTimeout(() => {
        cleanup()
        reject(new Error('读取视频画面超时，请换一个视频或压缩后重试。'))
      }, 15000)
      video.addEventListener(event, onReady, { once: true })
      video.addEventListener('error', onError, { once: true })
      try { action() } catch (error) { cleanup(); reject(error) }
    })
  }

  try {
    await waitFor('loadeddata', () => { video.src = url; video.load() })
    // Browser-recorded WebM files may omit duration metadata until seeking to the end.
    if (video.duration === Infinity) {
      await waitFor('seeked', () => { video.currentTime = 1e10 })
    }
    const duration = video.duration
    if (Number.isFinite(duration) && video.currentTime > 0) {
      await waitFor('seeked', () => { video.currentTime = 0 })
    }
    if (!Number.isFinite(duration) || duration <= 0 || !video.videoWidth || !video.videoHeight) {
      throw new Error('无法读取视频时长或画面尺寸，请换一个视频。')
    }
    const count = frameCount === undefined ? dynamicFrameCount(duration) : Math.max(1, Math.min(8, Math.floor(frameCount) || 1))
    const canvas = document.createElement('canvas')
    // Keep payloads manageable while preserving readable screen recordings.
    const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight))
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale))
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('当前环境不支持画面提取。')
    const frames: string[] = []
    // Exact duration can point past the last decodable frame. Sample just before the end.
    const lastTime = Math.max(0, duration - Math.min(0.1, duration / 10))
    for (let index = 0; index < count; index++) {
      const time = count === 1 ? 0 : lastTime * index / (count - 1)
      if (Math.abs(video.currentTime - time) > 0.001) {
        await waitFor('seeked', () => { video.currentTime = time })
      }
      context.drawImage(video, 0, 0, canvas.width, canvas.height)
      frames.push(canvas.toDataURL('image/jpeg', 0.7))
    }
    return frames
  } finally {
    video.pause()
    video.removeAttribute('src')
    video.load()
    URL.revokeObjectURL(url)
  }
}
