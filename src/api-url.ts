/** 支持服务根地址、版本基础地址，以及完整 Chat Completions 地址。 */
export function resolveChatCompletionsUrl(value: string): string {
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    throw new Error('VITE_OPENAI_API_URL 必须是有效的 HTTP(S) 地址。')
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('VITE_OPENAI_API_URL 必须是无内嵌凭据的 HTTP(S) 地址。')
  }
  const path = url.pathname.replace(/\/+$/, '')
  if (path.endsWith('/chat/completions')) {
    url.pathname = path
  } else if (/\/v\d+(?:beta\d*)?$/.test(path)) {
    url.pathname = `${path}/chat/completions`
  } else {
    url.pathname = `${path}/v1/chat/completions`
  }
  url.hash = ''
  return url.toString()
}
