/** 会中视图模型（与 LiveKit 事件解耦，供页面/组件共享）。 */

import type { Track } from 'livekit-client'

export interface MeetingMember {
  identity: string
  name: string
  userId: string
  isLocal: boolean
  isHost: boolean
  micOn: boolean
  camOn: boolean
  handUp: boolean
  speaking: boolean
  camera?: Track
  audio?: Track
  screen?: Track
  screenAudio?: Track
}

export interface ChatAttachment {
  name: string
  size: number
  url?: string
  progress?: number
}

export interface ChatMessage {
  id: string
  roomNum: string
  conversation: string
  senderId: string
  from: string
  text: string
  ts: number
  isLocal: boolean
  attachment?: ChatAttachment
}

export const CHAT_GROUP = 'group'
export const CHAT_DM_PREFIX = 'dm:'

export function dmConversation(peerId: string): string {
  return CHAT_DM_PREFIX + peerId
}

export function isDmConversation(conversation: string): boolean {
  return conversation.startsWith(CHAT_DM_PREFIX)
}

export function dmPeerId(conversation: string): string {
  return conversation.slice(CHAT_DM_PREFIX.length)
}
