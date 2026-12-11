import { getDatabase } from './history'
import type { MistakeSummary } from './mistake-response'

export interface MistakeRecord {
  id: number
  language: string
  error_concept: string
  solution: string
  created_at: string
}

let initialization: Promise<void> | undefined

/** Share the history connection and create the notebook table on first use. */
export async function initializeMistakes(): Promise<void> {
  if (!initialization) {
    initialization = (async () => {
      const db = await getDatabase()
      await db.execute(`CREATE TABLE IF NOT EXISTS mistake_records (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        language TEXT NOT NULL,
        error_concept TEXT NOT NULL,
        solution TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`)
    })().catch((error: unknown) => {
      initialization = undefined
      throw error
    })
  }
  await initialization
}

export async function saveMistake(mistake: MistakeSummary): Promise<void> {
  if (mistake.is_mistake !== true) return
  const fields = [mistake.language, mistake.error_concept, mistake.solution]
  if (!fields.every((field) => typeof field === 'string' && field.trim())) {
    throw new Error('错题字段不完整，无法保存。')
  }
  await initializeMistakes()
  const db = await getDatabase()
  const result = await db.execute(
    'INSERT INTO mistake_records (language, error_concept, solution, created_at) VALUES ($1, $2, $3, $4)',
    [...fields.map((field) => field.trim()), new Date().toISOString()],
  )
  if (result.rowsAffected !== 1) throw new Error('错题未成功保存。')
}

export async function getMistakes(): Promise<MistakeRecord[]> {
  await initializeMistakes()
  const db = await getDatabase()
  return db.select<MistakeRecord[]>(
    'SELECT id, language, error_concept, solution, created_at FROM mistake_records ORDER BY created_at DESC, id DESC',
  )
}
