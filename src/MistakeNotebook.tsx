import { useState } from 'react'
import type { MistakeRecord } from './mistakes'

interface Props {
  records: MistakeRecord[]
  desktop: boolean
  loading: boolean
  error: string
  onRefresh: () => void
}

export default function MistakeNotebook({ records, desktop, loading, error, onRefresh }: Props) {
  const [group, setGroup] = useState('')
  const categories = new Map<string, Map<string, number>>()
  for (const { language, error_concept } of records) {
    const concepts = categories.get(language) ?? new Map<string, number>()
    concepts.set(error_concept, (concepts.get(error_concept) ?? 0) + 1)
    categories.set(language, concepts)
  }
  const visible = group ? records.filter(({ language, error_concept }) => JSON.stringify([language, error_concept]) === group) : records

  return (
    <section className="mistake-notebook" aria-labelledby="mistake-title">
      <header className="mistake-header">
        <h1 id="mistake-title">错题本</h1>
        {desktop && records.length > 0 && (
          <label>
            按语言与概念筛选
            <select value={group} onChange={(event) => setGroup(event.target.value)}>
              <option value="">全部错题（{records.length}）</option>
              {[...categories].map(([language, concepts]) => (
                <optgroup key={language} label={language}>
                  {[...concepts].map(([concept, count]) => (
                    <option key={concept} value={JSON.stringify([language, concept])}>{concept}（{count}）</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
        )}
      </header>
      {error && <p className="error" role="alert">{error}</p>}
      {error && <button type="button" onClick={onRefresh} disabled={loading}>重新读取</button>}
      {!desktop && <p>请在桌面应用中查看本地错题。</p>}
      {loading && <p role="status">正在读取错题…</p>}
      {desktop && !loading && !error && !records.length && <p>暂无错题。导师识别到具体错误后会自动记录。</p>}
      {!!records.length && !visible.length && <p>此分类暂无错题。</p>}
      <ul className="mistake-list">
        {visible.map((record) => (
          <li key={record.id}>
            <div className="mistake-meta">
              <span>{record.language}</span>
              <time dateTime={record.created_at}>{new Date(record.created_at).toLocaleString('zh-CN')}</time>
            </div>
            <h2>{record.error_concept}</h2>
            <p>{record.solution}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
