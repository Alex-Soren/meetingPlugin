/** 会中聊天本地历史（objectURL 不持久化，刷新后仅保留文件元信息）。 */

import type { ChatMessage } from './meeting'

const PREFIX = 'meetingPlugin.chat.'
const MAX_MESSAGES = 200

export function loadChatHistory(roomNum: string): ChatMessage[] {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFIX + roomNum) || '[]') as ChatMessage[]
    if (!Array.isArray(raw)) return []
    return raw
      .filter((item) => item && (typeof item.text === 'string' || item.attachment))
      .map((item) => ({
        ...item,
        attachment: item.attachment ? { ...item.attachment, url: undefined, progress: undefined } : undefined,
      }))
  } catch {
    return []
  }
}

export function saveChatHistory(roomNum: string, messages: ChatMessage[]): void {
  try {
    const trimmed = messages.slice(-MAX_MESSAGES).map((item) => ({
      ...item,
      attachment: item.attachment
        ? { ...item.attachment, url: undefined, progress: undefined }
        : undefined,
    }))
    localStorage.setItem(PREFIX + roomNum, JSON.stringify(trimmed))
  } catch {
    // 存储不可用或超限时忽略
  }
}
