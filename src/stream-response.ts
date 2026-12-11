/** Decode OpenAI-compatible SSE, including events and UTF-8 split across network chunks. */
export async function readCompletionStream(response: Response, onText?: (text: string) => void): Promise<string> {
  if (!response.body) throw new Error('服务没有返回可读取的响应流。')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = '', text = '', finished = false, completed = false
  function event(block: string) {
    const data = block.split('\n').filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trimStart()).join('\n').trim()
    if (!data) return
    if (data === '[DONE]') { completed = true; return }
    let value
    try { value = JSON.parse(data) } catch { throw new Error('流式响应格式无效，请重试。') }
    if (value.error) throw new Error('模型流式响应出错，请稍后重试。')
    const choice = value.choices?.[0]
    if (choice?.finish_reason === 'length') throw new Error('回复达到长度限制，请缩短问题后重试。')
    if (choice?.finish_reason === 'content_filter' || choice?.delta?.refusal) throw new Error('模型未能完成本轮回复，请调整问题。')
    if (choice?.finish_reason === 'stop') finished = true
    const delta = choice?.delta?.content
    if (typeof delta === 'string') { text += delta; onText?.(text) }
  }
  try {
    while (!completed) {
      const { value, done } = await reader.read()
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true })
      // Normalize only complete line endings, retaining a trailing CR for the next chunk.
      buffer = buffer.replace(/\r\n|\r(?!$)/g, '\n')
      if (done && buffer.endsWith('\r')) buffer = buffer.slice(0, -1) + '\n'
      let boundary
      while ((boundary = buffer.indexOf('\n\n')) >= 0) {
        event(buffer.slice(0, boundary)); buffer = buffer.slice(boundary + 2)
        if (completed) break
      }
      if (done) { if (buffer.trim() && !completed) event(buffer); break }
    }
    if (!completed && !finished) throw new Error('连接提前结束，回复不完整，请重试。')
    if (!text.trim()) throw new Error('模型未返回正文，请重试。')
    return text
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

/** Hide metadata without parsing JSON, including a marker that has only partially arrived. */
export function visibleStreamText(raw: string): string {
  const marker = /\[\s*MISTAKE_TAG\s*\]/i.exec(raw)
  let visible = marker ? raw.slice(0, marker.index) : raw
  if (!marker) {
    const bracket = visible.lastIndexOf('[')
    if (bracket >= 0) {
      const tail = visible.slice(bracket).replace(/\s/g, '').toUpperCase()
      if ('[MISTAKE_TAG]'.startsWith(tail)) visible = visible.slice(0, bracket)
    }
  }
  // Also hold an opening metadata wrapper until the next chunk determines its purpose.
  return visible.replace(/(?:`{1,3}(?:j(?:s(?:o(?:n)?)?)?)?\s*|<!--\s*)$/i, '').trimEnd()
}
