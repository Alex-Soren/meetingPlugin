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

function jsonPost(body: unknown): RequestInit {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(path, init)
  const body = (await resp.json()) as Envelope<T>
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
  return request<JoinInfo>('/mcs-api/room/fastRoom', jsonPost(payload))
}

export async function joinRoom(params: JoinRoomParams): Promise<JoinInfo> {
  return request<JoinInfo>('/mcs-api/room/joinRoom', jsonPost(params))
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
  return request<RoomInfo>('/mcs-api/room/scheduleRoom', jsonPost(payload))
}

export async function updateScheduledRoom(
  params: Partial<UpdateScheduleParams> & { room_num: string; user_id: string },
): Promise<RoomInfo> {
  return request<RoomInfo>('/mcs-api/room/updateScheduledRoom', jsonPost(params))
}

export async function listRooms(userId = '', includeEnded = false): Promise<RoomInfo[]> {
  const query = new URLSearchParams({ user_id: userId, include_ended: String(includeEnded) })
  return request<RoomInfo[]>(`/mcs-api/room/rooms?${query.toString()}`)
}

export async function updateRoomAttributes(
  params: UpdateRoomAttributesParams,
): Promise<RoomAttributes> {
  return request<RoomAttributes>('/mcs-api/room/updateRoomAttributes', jsonPost(params))
}

export async function cancelScheduledRoom(roomNum: string, userId: string): Promise<void> {
  await request<Record<string, boolean>>(
    '/mcs-api/room/cancelScheduledRoom',
    jsonPost({ room_num: roomNum, user_id: userId }),
  )
}
