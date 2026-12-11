export interface MistakeSummary {
  is_mistake: boolean
  language: string
  error_concept: string
  solution: string
}

/** Remove the entire metadata suffix even if its JSON is malformed. Never evaluate model output. */
export function parseMistakeResponse(raw: string): { text: string; mistake: MistakeSummary | null } {
  const marker = /\[\s*MISTAKE_TAG\s*\]/i.exec(raw)
  if (!marker) return { text: raw.trim(), mistake: null }
  const text = raw.slice(0, marker.index).replace(/(?:```(?:json)?\s*|<!--\s*)$/i, '').trim()
  const suffix = raw.slice(marker.index + marker[0].length)
    .split(/\[\s*\/\s*MISTAKE_TAG\s*\]/i)[0].trim()
  const start = suffix.indexOf('{')
  if (start < 0) return { text, mistake: null }
  // Balance braces outside strings: handles code fences, multiline JSON and braces inside solutions.
  let depth = 0, quoted = false, escaped = false
  for (let i = start; i < suffix.length; i++) {
    const char = suffix[i]
    if (quoted) {
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === '"') quoted = false
    } else if (char === '"') quoted = true
    else if (char === '{') depth++
    else if (char === '}' && --depth === 0) {
      try {
        const value: unknown = JSON.parse(suffix.slice(start, i + 1))
        if (!value || typeof value !== 'object') break
        const data = value as Record<string, unknown>
        if (typeof data.is_mistake !== 'boolean') break
        if (!data.is_mistake) return { text, mistake: null }
        if (!['language', 'error_concept', 'solution'].every((key) => typeof data[key] === 'string' && (data[key] as string).trim())) break
        return { text, mistake: {
          is_mistake: true,
          language: (data.language as string).trim(),
          error_concept: (data.error_concept as string).trim(),
          solution: (data.solution as string).trim(),
        } }
      } catch { break }
    }
  }
  console.warn('[mistakes] 错题元数据格式无效，已隐藏并跳过入库。')
  return { text, mistake: null }
}
