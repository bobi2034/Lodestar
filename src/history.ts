import { isTauri } from '@tauri-apps/api/core'
import Database from '@tauri-apps/plugin-sql'
import { createScreenshotMessages } from './api'
import { isChatMessages } from './messages'
import type { ChatMessage } from './messages'

export function restoreMessages(record: HistoryRecord): ChatMessage[] {
  const parsed: unknown = JSON.parse(record.messages_json)
  if (!isChatMessages(parsed)) throw new Error('历史对话格式无效')
  if (parsed.length) return parsed
  // 升级前的历史记录没有消息数据，用原图和分析补齐上下文。
  return [...createScreenshotMessages(record.image_base64), { role: 'assistant', content: record.analysis_result }]
}

export interface HistorySummary {
  id: number
  preview: string
  created_at: string
}

export interface HistoryRecord {
  id: number
  image_base64: string
  analysis_result: string
  messages_json: string
  created_at: string
}

let database: Promise<Database> | undefined

export function getDatabase(): Promise<Database> {
  if (!isTauri()) {
    return Promise.reject(new Error('历史记录仅在 Tauri 桌面应用中可用。'))
  }
  if (!database) {
    database = Database.load('sqlite:history.db').catch((error: unknown) => {
      database = undefined
      throw error
    })
  }
  return database
}

export async function listHistory(): Promise<HistorySummary[]> {
  const db = await getDatabase()
  return db.select<HistorySummary[]>(
    'SELECT id, substr(analysis_result, 1, 160) AS preview, created_at FROM history_records ORDER BY id DESC',
  )
}

export async function getHistory(id: number): Promise<HistoryRecord | undefined> {
  const db = await getDatabase()
  const rows = await db.select<HistoryRecord[]>(
    'SELECT id, image_base64, analysis_result, messages_json, created_at FROM history_records WHERE id = $1',
    [id],
  )
  return rows[0]
}

export async function saveHistory(imageBase64: string, analysisResult: string, messages: ChatMessage[]): Promise<number> {
  const db = await getDatabase()
  const result = await db.execute(
    'INSERT INTO history_records (image_base64, analysis_result, messages_json) VALUES ($1, $2, $3)',
    [imageBase64, analysisResult, JSON.stringify(messages)],
  )
  if (result.lastInsertId == null) throw new Error('保存历史记录未返回 ID')
  return result.lastInsertId
}

export async function updateHistoryMessages(id: number, messages: ChatMessage[]): Promise<void> {
  const db = await getDatabase()
  const result = await db.execute(
    'UPDATE history_records SET messages_json = $1 WHERE id = $2',
    [JSON.stringify(messages), id],
  )
  if (result.rowsAffected !== 1) throw new Error('未找到要更新的历史记录')
}
