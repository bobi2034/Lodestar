export interface CaptureRect { x: number; y: number; width: number; height: number }

export interface DisplayMetrics {
  devicePixelRatio: number
  screenCssWidth: number
  screenCssHeight: number
  screenPhysicalWidth: number
  screenPhysicalHeight: number
  screenX: number
  screenY: number
}

/** Snapshot the WebView's current display before the native picker opens. */
export function readDisplayMetrics(): DisplayMetrics {
  const dpr = Number.isFinite(window.devicePixelRatio) && window.devicePixelRatio > 0
    ? window.devicePixelRatio
    : 1
  const screenCssWidth = Math.max(1, window.screen.width || window.innerWidth)
  const screenCssHeight = Math.max(1, window.screen.height || window.innerHeight)
  return {
    devicePixelRatio: dpr,
    screenCssWidth,
    screenCssHeight,
    screenPhysicalWidth: Math.round(screenCssWidth * dpr),
    screenPhysicalHeight: Math.round(screenCssHeight * dpr),
    screenX: window.screenX,
    screenY: window.screenY,
  }
}

/**
 * CSS selection -> physical preview pixels -> native capture pixels (object-fit: contain).
 * The capture track dimensions are authoritative: on a second monitor they may differ
 * from the WebView's screen dimensions, so the CSS-to-source ratio is recalculated.
 */
export function mapCaptureRegion(
  region: CaptureRect,
  preview: { width: number; height: number },
  source: { width: number; height: number },
  devicePixelRatio: number,
): CaptureRect {
  const dpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1
  const physicalWidth = preview.width * dpr
  const physicalHeight = preview.height * dpr
  const scale = Math.min(physicalWidth / source.width, physicalHeight / source.height)
  if (!Number.isFinite(scale) || scale <= 0) throw new Error('无法计算录屏区域坐标。')
  const offsetX = (physicalWidth - source.width * scale) / 2
  const offsetY = (physicalHeight - source.height * scale) / 2
  const clamp = (value: number, max: number) => Math.max(0, Math.min(max, value))
  const x = Math.ceil(clamp((region.x * dpr - offsetX) / scale, source.width))
  const y = Math.ceil(clamp((region.y * dpr - offsetY) / scale, source.height))
  const right = Math.floor(clamp(((region.x + region.width) * dpr - offsetX) / scale, source.width))
  const bottom = Math.floor(clamp(((region.y + region.height) * dpr - offsetY) / scale, source.height))
  return { x, y, width: Math.max(0, right - x), height: Math.max(0, bottom - y) }
}
