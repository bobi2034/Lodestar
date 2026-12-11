const API_KEY_STORAGE = 'lodestar:api-key'

export function readApiKey(): string {
  try { return localStorage.getItem(API_KEY_STORAGE)?.trim() ?? '' }
  catch { return '' }
}

export function saveApiKey(value: string): void {
  try { localStorage.setItem(API_KEY_STORAGE, value.trim()) }
  catch { throw new Error('无法在本机保存 API Key，请检查应用存储权限。') }
}
