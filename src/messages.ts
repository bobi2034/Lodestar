export type MessagePart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } }

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system'
  content: string | MessagePart[]
}

export function isChatMessages(value: unknown): value is ChatMessage[] {
  return Array.isArray(value) && value.every((message) => {
    if (!message || !['user', 'assistant', 'system'].includes(message.role)) return false
    return typeof message.content === 'string' || (Array.isArray(message.content) && message.content.every(
      (part: MessagePart) => part && (part.type === 'text' ? typeof part.text === 'string'
        : part.type === 'image_url' && typeof part.image_url?.url === 'string'),
    ))
  })
}
