/**
 * MCS REST client。类型来自 contracts/openapi.yaml 生成物，禁止手写平行 DTO。
 */

import type { components } from './schema'

export type CreateRoomParams = components['schemas']['CreateRoomParams']
export type JoinRoomParams = components['schemas']['JoinRoomParams']
export type JoinInfo = components['schemas']['JoinInfo']
export type RoomInfo = components['schemas']['RoomInfo']
export type SummaryResult = components['schemas']['SummaryResult']
export type ScheduleRoomParams = components['schemas']['ScheduleRoomParams']
export type UpdateScheduleParams = components['schemas']['UpdateScheduleParams']
export type UpdateRoomAttributesParams = components['schemas']['UpdateRoomAttributesParams']
export type RoomAttributes = components['schemas']['RoomAttributes']

interface Envelope<T> {
  code: number
  success: boolean
  msg: string
  data?: T | null
}

export interface HealthInfo {
  status: string
  service: string
  version: string
}

const HOST_TOKEN_KEY = 'meetingPlugin.hostTokens'
let roomToken = ''

export function setRoomToken(token: string): void {
  roomToken = token
}

export function clearRoomToken(): void {
  roomToken = ''
}

export function saveHostToken(roomNum: string, token: string): void {
  if (!roomNum || !token) return
  try {
    const raw = JSON.parse(localStorage.getItem(HOST_TOKEN_KEY) || '{}') as Record<string, string>
    raw[roomNum] = token
    localStorage.setItem(HOST_TOKEN_KEY, JSON.stringify(raw))
  } catch {
    // 隐私模式下仅本次页面可用
  }
}

export function getHostToken(roomNum: string): string {
  try {
    const raw = JSON.parse(localStorage.getItem(HOST_TOKEN_KEY) || '{}') as Record<string, string>
    return raw[roomNum] || ''
  } catch {
    return ''
  }
}

function withAuth(init: RequestInit, token = roomToken): RequestInit {
  const headers = { ...(init.headers as Record<string, string> | undefined) }
  // 已显式设置的 Authorization（如 host token）优先，避免被默认会话 token 覆盖。
  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`
  }
  return { ...init, headers }
}

function jsonPost(body: unknown, token = roomToken): RequestInit {
  return withAuth(
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    token,
  )
}

async function request<T>(path: string, init?: RequestInit, token = roomToken): Promise<T> {
  const resp = await fetch(path, withAuth(init || {}, token))
  const text = await resp.text()
  let body: Envelope<T>
  try {
    body = JSON.parse(text) as Envelope<T>
  } catch {
    throw new Error(`服务返回非 JSON 响应（HTTP ${resp.status}）`)
  }
  if (!resp.ok || !body.success || body.data == null) {
    throw new Error(body.msg || `request failed: ${resp.status}`)
  }
  return body.data
}

export async function getHealth(): Promise<HealthInfo> {
  const resp = await fetch('/health')
  if (!resp.ok) {
    throw new Error(`health failed: ${resp.status}`)
  }
  return (await resp.json()) as HealthInfo
}

export async function createRoom(params: Partial<CreateRoomParams>): Promise<JoinInfo> {
  const payload: CreateRoomParams = {
    name: '',
    password: '',
    max_participants: 0,
    creator_id: '',
    creator_name: '',
    allow_join_before_host: true,
    ...params,
  }
  return request<JoinInfo>('/mcs-api/room/fastRoom', jsonPost(payload, ''), '')
}

export async function joinRoom(params: JoinRoomParams): Promise<JoinInfo> {
  // 创建者/预约人把 host token 放在请求体里换主持人身份；普通成员留空即可。
  const payload: JoinRoomParams = {
    ...params,
    host_token: params.host_token || getHostToken(params.room_num),
  }
  return request<JoinInfo>('/mcs-api/room/joinRoom', jsonPost(payload, ''), '')
}

export async function closeRoom(roomNum: string, userId: string): Promise<void> {
  await request<Record<string, boolean>>(
    '/mcs-api/room/closeRoom',
    jsonPost({ room_num: roomNum, user_id: userId }),
  )
}

export async function getRoomInfo(roomNum: string): Promise<RoomInfo> {
  return request<RoomInfo>(`/mcs-api/room/roomInfo?room_num=${encodeURIComponent(roomNum)}`)
}

export async function transferHost(
  roomNum: string,
  userId: string,
  targetId: string,
): Promise<void> {
  await request<Record<string, boolean>>(
    '/mcs-api/room/transferHost',
    jsonPost({ room_num: roomNum, user_id: userId, target_id: targetId }),
  )
}

export async function refreshHostToken(roomNum: string): Promise<string> {
  const data = await request<{ host_token: string }>(
    `/mcs-api/room/refreshHostToken?room_num=${encodeURIComponent(roomNum)}`,
    { method: 'POST' },
  )
  return data.host_token
}

export async function muteAll(roomNum: string, userId: string): Promise<void> {
  await request<Record<string, boolean>>(
    '/mcs-api/room/muteAll',
    jsonPost({ room_num: roomNum, user_id: userId }),
  )
}

export async function removeParticipant(
  roomNum: string,
  userId: string,
  targetId: string,
): Promise<void> {
  await request<Record<string, boolean>>(
    '/mcs-api/room/removeParticipant',
    jsonPost({ room_num: roomNum, user_id: userId, target_id: targetId }),
  )
}

export async function muteParticipant(
  roomNum: string,
  userId: string,
  targetId: string,
): Promise<void> {
  await request<Record<string, boolean>>(
    '/mcs-api/room/muteParticipant',
    jsonPost({ room_num: roomNum, user_id: userId, target_id: targetId }),
  )
}

export async function renameParticipant(
  roomNum: string,
  userId: string,
  targetId: string,
  name: string,
): Promise<void> {
  await request<Record<string, boolean>>(
    '/mcs-api/room/renameParticipant',
    jsonPost({ room_num: roomNum, user_id: userId, target_id: targetId, name }),
  )
}

export async function setSubtitle(
  roomNum: string,
  userId: string,
  enabled: boolean,
): Promise<boolean> {
  const data = await request<Record<string, boolean>>(
    '/mcs-api/room/setSubtitle',
    jsonPost({ room_num: roomNum, user_id: userId, enabled }),
  )
  return data.enabled ?? enabled
}

export async function getSummary(roomNum: string, userId: string): Promise<SummaryResult> {
  return request<SummaryResult>(
    `/mcs-api/room/summary?room_num=${encodeURIComponent(roomNum)}&user_id=${encodeURIComponent(userId)}`,
  )
}

export async function generateSummary(roomNum: string, userId: string): Promise<SummaryResult> {
  return request<SummaryResult>(
    `/mcs-api/room/summary?room_num=${encodeURIComponent(roomNum)}`,
    jsonPost({ user_id: userId, generate: true }),
  )
}

/** 首页历史列表：用 host token 读取已结束会议纪要。 */
export async function getHostSummary(roomNum: string): Promise<SummaryResult> {
  const token = getHostToken(roomNum)
  return request<SummaryResult>(
    `/mcs-api/room/summaryByHost?room_num=${encodeURIComponent(roomNum)}`,
    undefined,
    token,
  )
}

export async function generateHostSummary(roomNum: string): Promise<SummaryResult> {
  const token = getHostToken(roomNum)
  return request<SummaryResult>(
    `/mcs-api/room/summaryByHost?room_num=${encodeURIComponent(roomNum)}`,
    jsonPost({ generate: true }, token),
    token,
  )
}

/** demo：首页公开只读已结束会议纪要，无需 token。 */
export async function getPublicSummary(roomNum: string): Promise<SummaryResult> {
  return request<SummaryResult>(
    `/mcs-api/room/summaryPublic?room_num=${encodeURIComponent(roomNum)}`,
    undefined,
    '',
  )
}

export async function scheduleRoom(
  params: Partial<ScheduleRoomParams> & { scheduled_start: string },
): Promise<RoomInfo> {
  const { scheduled_start, ...rest } = params
  const payload: ScheduleRoomParams = {
    name: '',
    password: '',
    creator_id: '',
    creator_name: '',
    scheduled_end: null,
    max_participants: 0,
    allow_join_before_host: true,
    ...rest,
    scheduled_start,
  }
  return request<RoomInfo>('/mcs-api/room/scheduleRoom', jsonPost(payload, ''), '')
}

export async function updateScheduledRoom(
  params: Partial<UpdateScheduleParams> & { room_num: string; user_id: string },
): Promise<RoomInfo> {
  // 预约修改只用 host token，不接受普通房间会话 token 冒充创建者。
  return request<RoomInfo>(
    '/mcs-api/room/updateScheduledRoom',
    jsonPost(params, getHostToken(params.room_num)),
  )
}

export async function listRooms(userId = '', includeEnded = false): Promise<RoomInfo[]> {
  const query = new URLSearchParams({ user_id: userId, include_ended: String(includeEnded) })
  // 首页列表是公开发现接口，不携带会议内会话 token。
  return request<RoomInfo[]>(`/mcs-api/room/rooms?${query.toString()}`, undefined, '')
}

export async function updateRoomAttributes(
  params: UpdateRoomAttributesParams,
): Promise<RoomAttributes> {
  return request<RoomAttributes>('/mcs-api/room/updateRoomAttributes', jsonPost(params))
}

export async function cancelScheduledRoom(roomNum: string, userId: string): Promise<void> {
  await request<Record<string, boolean>>(
    '/mcs-api/room/cancelScheduledRoom',
    jsonPost({ room_num: roomNum, user_id: userId }, getHostToken(roomNum)),
  )
}
