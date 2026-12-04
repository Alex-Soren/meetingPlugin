import { useEffect, useMemo, useRef, useState } from 'react'
import { App, Avatar, Button, Drawer, Input, Modal, Popconfirm, Popover, Select, Switch, Tag } from 'antd'
import {
  AudioFilled,
  AudioMutedOutlined,
  CloseOutlined,
  DesktopOutlined,
  FileTextOutlined,
  FontSizeOutlined,
  LogoutOutlined,
  MessageOutlined,
  PoweroffOutlined,
  SettingOutlined,
  SmileOutlined,
  TeamOutlined,
  VideoCameraAddOutlined,
  VideoCameraFilled,
} from '@ant-design/icons'
import {
  LocalVideoTrack,
  Room,
  RoomEvent,
  Track,
  VideoPresets,
} from 'livekit-client'
import type {
  ByteStreamReader,
  LocalTrackPublication,
  Participant,
  RemoteParticipant,
  RemoteTrack,
  RemoteTrackPublication,
} from 'livekit-client'
import {
  closeRoom,
  muteAll,
  muteParticipant,
  refreshHostToken,
  removeParticipant,
  renameParticipant,
  saveHostToken,
  setSubtitle,
  transferHost,
  updateRoomAttributes,
} from '../api/client'
import type { JoinInfo, RoomAttributes } from '../api/client'
import ChatPanel from '../components/ChatPanel'
import MediaEffectsPanel from '../components/MediaEffectsPanel'
import MeetingTopBar, { type MeetingViewMode } from '../components/MeetingTopBar'
import SubtitleBar from '../components/SubtitleBar'
import SummaryPanel from '../components/SummaryPanel'
import VideoTile from '../components/VideoTile'
import { loadChatHistory, saveChatHistory } from '../sdk/chat'
import { applyBackground, type BackgroundMode } from '../sdk/effects'
import { loadDeviceSettings, saveDeviceSettings } from '../sdk/devices'
import { assertMediaAccess, mediaAccessError } from '../sdk/mediaSupport'
import {
  CHAT_GROUP,
  dmConversation,
  isDmConversation,
  dmPeerId,
  type ChatAttachment,
  type ChatMessage,
  type MeetingMember,
} from '../sdk/meeting'
import { avatarColor, avatarInitial } from '../sdk/profile'
import { loadClientSettings, saveClientSettings, type ResolutionKey } from '../sdk/settings'
import { SubtitleStore, type SubtitleLine } from '../sdk/subtitles'
import { toOptions, useMediaDevices } from '../sdk/useDevices'
import '../styles/EmceePage.css'
import '../styles/VideoTile.css'

const RESOLUTION_PRESET: Record<ResolutionKey, (typeof VideoPresets)['h1080']> = {
  '1080p': VideoPresets.h1080,
  '720p': VideoPresets.h720,
  '360p': VideoPresets.h360,
}

const GRID_PAGE_SIZE = 12

type Member = MeetingMember

function gridCount(count: number): number {
  if (count <= 1) return 1
  if (count <= 2) return 2
  if (count <= 4) return 4
  if (count <= 6) return 6
  if (count <= 9) return 9
  if (count <= 12) return 12
  return 16
}

function participantMicOn(participant: Participant): boolean {
  const publication = participant.getTrackPublication(Track.Source.Microphone)
  return Boolean(publication && !publication.isMuted)
}

function participantCamOn(participant: Participant): boolean {
  const publication = participant.getTrackPublication(Track.Source.Camera)
  return Boolean(publication && !publication.isMuted)
}

function participantIsHost(participant: Participant): boolean {
  return participant.attributes?.isHost === 'true'
}

function participantHandUp(participant: Participant): boolean {
  return participant.attributes?.isHandsUp === 'true'
}

function participantUserId(participant: Participant): string {
  return participant.attributes?.userId || participant.identity
}

function TrackVideo({
  track,
  muted = false,
  className,
  id,
}: {
  track: Track
  muted?: boolean
  className?: string
  id?: string
}) {
  const ref = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const element = ref.current
    if (!element) return
    track.attach(element)
    return () => {
      track.detach(element)
    }
  }, [track])

  return <video id={id} ref={ref} className={className} autoPlay playsInline muted={muted} />
}

function AudioRenderer({ track }: { track: Track }) {
  useEffect(() => {
    const element = track.attach()
    element.style.display = 'none'
    document.body.appendChild(element)
    return () => {
      track.detach(element)
      element.remove()
    }
  }, [track])
  return null
}

export default function Meeting({ join, onLeave }: { join: JoinInfo; onLeave: () => void }) {
  const { message } = App.useApp()
  const roomRef = useRef<Room | null>(null)
  const leavingRef = useRef(false)
  const cameraTrackRef = useRef<LocalVideoTrack | null>(null)
  const effectModeRef = useRef<BackgroundMode>('none')
  const effectImageRef = useRef('')
  const subtitleStoreRef = useRef<SubtitleStore | null>(null)
  if (!subtitleStoreRef.current) {
    subtitleStoreRef.current = new SubtitleStore()
  }
  // 成员离开后 members 会被移除；字幕仍要显示最后已知昵称。
  const nameCacheRef = useRef<Map<string, string>>(new Map())

  const { devices } = useMediaDevices()
  const [clientSettings, setClientSettings] = useState(loadClientSettings)
  const [deviceSettings, setDeviceSettings] = useState(loadDeviceSettings())
  const [status, setStatus] = useState('连接中…')
  const [notice, setNotice] = useState('')
  useEffect(() => {
    if (!notice) return
    // 会控/媒体错误提示不再永久悬停
    const timer = window.setTimeout(() => setNotice(''), 4500)
    return () => window.clearTimeout(timer)
  }, [notice])
  const [members, setMembers] = useState<Member[]>([])
  const [messages, setMessages] = useState<ChatMessage[]>(() => loadChatHistory(join.room_num))
  const [conversation, setConversation] = useState(CHAT_GROUP)
  const [unread, setUnread] = useState<Record<string, number>>({})
  const [panel, setPanel] = useState<'member' | 'chat' | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [viewMode, setViewMode] = useState<MeetingViewMode>('grid')
  const [gridPage, setGridPage] = useState(0)
  const [isHost, setIsHost] = useState(join.is_host)
  const [micOn, setMicOn] = useState(clientSettings.autoOpenMic)
  const [camOn, setCamOn] = useState(clientSettings.autoOpenCamera)
  const [sharing, setSharing] = useState(false)
  const [raisedHand, setRaisedHand] = useState(false)
  const [reconnecting, setReconnecting] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [connectionQuality, setConnectionQuality] = useState('unknown')
  const [roomAttributes, setRoomAttributes] = useState<RoomAttributes>(join.attributes)
  const [effectMode, setEffectMode] = useState<BackgroundMode>('none')
  const [effectImage, setEffectImage] = useState('')
  const [effectError, setEffectError] = useState('')
  const [subtitleOn, setSubtitleOn] = useState(join.attributes.subtitle)
  const [subtitleLines, setSubtitleLines] = useState<SubtitleLine[]>([])
  const [summaryOpen, setSummaryOpen] = useState(false)
  const [renameTarget, setRenameTarget] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')

  const messagesRef = useRef(messages)
  messagesRef.current = messages
  const panelRef = useRef(panel)
  panelRef.current = panel
  const conversationRef = useRef(conversation)
  conversationRef.current = conversation

  async function applyEffect(track: LocalVideoTrack | null) {
    try {
      await applyBackground(track, effectModeRef.current, effectImageRef.current)
      setEffectError('')
    } catch (err) {
      setEffectError(err instanceof Error ? err.message : String(err))
    }
  }

  useEffect(() => {
    const device = loadDeviceSettings()
    const client = loadClientSettings()
    const preset = RESOLUTION_PRESET[client.maxResolution]
    const room = new Room({
      // 发布端同时推 3 档（360/720/采集档）；订阅端由 LiveKit 依据窗口大小与带宽自动选层
      adaptiveStream: true,
      dynacast: true,
      audioCaptureDefaults: device.micId ? { deviceId: { exact: device.micId } } : undefined,
      videoCaptureDefaults: {
        ...(device.cameraId ? { deviceId: { exact: device.cameraId } } : {}),
        resolution: preset.resolution,
      },
      publishDefaults: {
        simulcast: client.videoSimulcast,
        videoSimulcastLayers:
          client.maxResolution === '360p'
            ? []
            : client.maxResolution === '720p'
              ? [VideoPresets.h360]
              : [VideoPresets.h360, VideoPresets.h720],
        videoEncoding: { maxBitrate: 5_000_000, maxFramerate: 30 },
        degradationPreference: 'maintain-resolution',
      },
    })
    roomRef.current = room

    const upsert = (identity: string, patch: Partial<Member>) => {
      if (patch.name) nameCacheRef.current.set(identity, patch.name)
      setMembers((prev) => {
        const index = prev.findIndex((member) => member.identity === identity)
        if (index === -1) {
          return [
            ...prev,
            {
              identity,
              name: identity,
              userId: identity,
              isLocal: false,
              isHost: false,
              micOn: false,
              camOn: false,
              handUp: false,
              speaking: false,
              ...patch,
            },
          ]
        }
        const next = [...prev]
        next[index] = { ...next[index], ...patch }
        return next
      })
    }

    room.on(
      RoomEvent.TrackSubscribed,
      (track: RemoteTrack, publication: RemoteTrackPublication, participant: RemoteParticipant) => {
        if (track.source === Track.Source.ScreenShare) {
          upsert(participant.identity, {
            name: participant.name || participant.identity,
            userId: participantUserId(participant),
            screen: track,
          })
          return
        }
        if (track.source === Track.Source.ScreenShareAudio) {
          upsert(participant.identity, { screenAudio: track })
          return
        }
        if (track.kind === Track.Kind.Video) {
          upsert(participant.identity, {
            name: participant.name || participant.identity,
            userId: participantUserId(participant),
            isHost: participantIsHost(participant),
            handUp: participantHandUp(participant),
            camera: track,
            camOn: true,
          })
        } else if (track.source === Track.Source.Microphone) {
          upsert(participant.identity, { audio: track, micOn: true })
        }
      },
    )

    room.on(
      RoomEvent.TrackUnsubscribed,
      (track: RemoteTrack, _publication: RemoteTrackPublication, participant: RemoteParticipant) => {
        if (track.source === Track.Source.ScreenShare) {
          upsert(participant.identity, { screen: undefined })
        } else if (track.source === Track.Source.ScreenShareAudio) {
          upsert(participant.identity, { screenAudio: undefined })
        } else if (track.kind === Track.Kind.Video) {
          upsert(participant.identity, { camera: undefined, camOn: false })
        } else if (track.source === Track.Source.Microphone) {
          upsert(participant.identity, { audio: undefined, micOn: false })
        }
      },
    )

    const syncMediaState = (participant: Participant) => {
      upsert(participant.identity, {
        micOn: participantMicOn(participant),
        camOn: participantCamOn(participant),
      })
      if (participant.identity === room.localParticipant.identity) {
        setMicOn(participantMicOn(participant))
        setCamOn(participantCamOn(participant))
      }
    }
    room.on(RoomEvent.TrackMuted, (_publication, participant: Participant) => {
      syncMediaState(participant)
    })
    room.on(RoomEvent.TrackUnmuted, (_publication, participant: Participant) => {
      syncMediaState(participant)
    })

    room.on(RoomEvent.ParticipantConnected, (participant: RemoteParticipant) => {
      upsert(participant.identity, {
        name: participant.name || participant.identity,
        userId: participantUserId(participant),
        isHost: participantIsHost(participant),
        handUp: participantHandUp(participant),
        micOn: participantMicOn(participant),
        camOn: participantCamOn(participant),
      })
    })

    room.on(RoomEvent.ParticipantDisconnected, (participant: RemoteParticipant) => {
      setMembers((prev) => prev.filter((member) => member.identity !== participant.identity))
    })

    room.on(
      RoomEvent.ParticipantAttributesChanged,
      (_changed: Record<string, string>, participant: Participant) => {
        const host = participantIsHost(participant)
        upsert(participant.identity, {
          isHost: host,
          handUp: participantHandUp(participant),
          userId: participantUserId(participant),
        })
        if (participant.identity === room.localParticipant.identity) {
          setIsHost(host)
          setRaisedHand(participantHandUp(participant))
        }
      },
    )

    room.on(RoomEvent.LocalTrackPublished, (publication: LocalTrackPublication) => {
      if (publication.source === Track.Source.ScreenShare) {
        upsert(room.localParticipant.identity, { screen: publication.track })
      }
    })
    room.on(RoomEvent.LocalTrackUnpublished, (publication: LocalTrackPublication) => {
      if (publication.source === Track.Source.ScreenShare) {
        upsert(room.localParticipant.identity, { screen: undefined })
      }
    })

    room.on(
      RoomEvent.DataReceived,
      (payload: Uint8Array, participant: RemoteParticipant | undefined, _kind, topic?: string) => {
        if (topic !== 'chat' || !participant) return
        try {
          const data = JSON.parse(new TextDecoder().decode(payload)) as {
            text?: string
            ts?: number
            to?: string
          }
          if (data.text) {
            const conversationKey = data.to ? dmConversation(participant.identity) : CHAT_GROUP
            setMessages((prev) => [
              ...prev,
              {
                id: `${Date.now()}-${Math.random()}`,
                roomNum: join.room_num,
                conversation: conversationKey,
                senderId: participant.identity,
                from: participant.name || participant.identity,
                text: data.text as string,
                ts: data.ts ?? Date.now(),
                isLocal: false,
              },
            ])
            if (panelRef.current !== 'chat' || conversationRef.current !== conversationKey) {
              setUnread((prev) => ({
                ...prev,
                [conversationKey]: (prev[conversationKey] ?? 0) + 1,
              }))
            }
          }
        } catch {
          // 忽略非 JSON 数据
        }
      },
    )

    async function receiveFile(
      reader: ByteStreamReader,
      identity: string,
      conversationKey: string,
    ) {
      const limit = 50 * 1024 * 1024
      try {
        if (reader.info.size && reader.info.size > limit) {
          setNotice('收到的文件超过 50MB，已拒绝保存')
          return
        }
        // 不信任发送端声明的大小：按块累计，超限立即停止，避免会话被大文件撑爆。
        const chunks: Uint8Array[] = []
        let total = 0
        for await (const chunk of reader) {
          total += chunk.byteLength
          if (total > limit) {
            setNotice('收到的文件超过 50MB，已拒绝保存')
            return
          }
          chunks.push(chunk)
        }
        const blob = new Blob(chunks as BlobPart[], { type: reader.info.mimeType || 'application/octet-stream' })
        const url = URL.createObjectURL(blob)
        const from = room.remoteParticipants.get(identity)?.name || identity
        setMessages((prev) => [
          ...prev,
          {
            id: `${Date.now()}-${Math.random()}`,
            roomNum: join.room_num,
            conversation: conversationKey,
            senderId: identity,
            from,
            text: '',
            ts: Date.now(),
            isLocal: false,
            attachment: { name: reader.info.name, size: reader.info.size ?? blob.size, url },
          },
        ])
        if (panelRef.current !== 'chat' || conversationRef.current !== conversationKey) {
          setUnread((prev) => ({ ...prev, [conversationKey]: (prev[conversationKey] ?? 0) + 1 }))
        }
      } catch {
        setNotice('文件接收失败')
      }
    }

    room.registerByteStreamHandler('chat-file', (reader, info) => {
      void receiveFile(reader, info.identity, CHAT_GROUP)
    })
    room.registerByteStreamHandler('chat-file-dm', (reader, info) => {
      void receiveFile(reader, info.identity, dmConversation(info.identity))
    })

    room.on(
      RoomEvent.TranscriptionReceived,
      (segments, participant) => {
        const store = subtitleStoreRef.current
        if (!store) return
        if (participant?.identity && participant.name) {
          nameCacheRef.current.set(participant.identity, participant.name)
        }
        const speakerName =
          participant?.name ||
          (participant?.identity ? nameCacheRef.current.get(participant.identity) : undefined) ||
          participant?.identity
        store.apply(
          segments.map((segment) => ({
            id: segment.id,
            text: segment.text,
            final: segment.final,
          })),
          participant?.identity,
          speakerName,
        )
        setSubtitleLines(store.visibleLines)
      },
    )

    room.on(RoomEvent.RoomMetadataChanged, (metadata: string) => {
      try {
        const parsed = JSON.parse(metadata) as Partial<RoomAttributes> & { subtitle?: boolean }
        if (typeof parsed.subtitle === 'boolean') {
          setSubtitleOn(parsed.subtitle)
        }
        setRoomAttributes((prev) => ({ ...prev, ...parsed }))
      } catch {
        // 非本系统写入的 metadata，忽略
      }
    })

    room.on(RoomEvent.ParticipantNameChanged, (name: string, participant: Participant) => {
      upsert(participant.identity, { name })
    })

    room.on(RoomEvent.ActiveSpeakersChanged, (speakers: Participant[]) => {
      const active = new Set(speakers.map((participant) => participant.identity))
      setMembers((prev) => prev.map((member) => ({ ...member, speaking: active.has(member.identity) })))
    })

    room.on(RoomEvent.ConnectionQualityChanged, (qualityValue, participant: Participant) => {
      if (participant.identity === room.localParticipant.identity) {
        setConnectionQuality(qualityValue)
      }
    })

    room.on(RoomEvent.Reconnecting, () => {
      setReconnecting(true)
      setStatus('重连中…')
    })
    room.on(RoomEvent.Reconnected, () => {
      setReconnecting(false)
      setStatus('已连接')
    })

    room.on(RoomEvent.Disconnected, () => {
      setStatus('已断开')
      if (!leavingRef.current) {
        // 被服务端结束/踢出或网络彻底断开：回到首页，避免停留在死界面。
        leavingRef.current = true
        message.warning('连接已断开，已退出会议')
        onLeave()
      }
    })

    void (async () => {
      try {
        await room.connect(join.sfu_ws_url, join.token)
        setStatus('已连接')
        await room.localParticipant.setAttributes({
          userId: join.user_id,
          ...(join.is_host ? { isHost: 'true' } : {}),
        })
        try {
          if (clientSettings.autoOpenMic || clientSettings.autoOpenCamera) assertMediaAccess()
          if (clientSettings.autoOpenMic) await room.localParticipant.setMicrophoneEnabled(true)
          if (clientSettings.autoOpenCamera) await room.localParticipant.setCameraEnabled(true)
        } catch (err) {
          message.warning(`媒体设备开启失败：${err instanceof Error ? err.message : String(err)}`)
        }
        const camera = room.localParticipant.getTrackPublication(Track.Source.Camera)
        const track = (camera?.track as LocalVideoTrack | undefined) ?? null
        cameraTrackRef.current = track
        if (track) void applyEffect(track)
        upsert(room.localParticipant.identity, {
          name: join.user_name || join.user_id,
          userId: join.user_id,
          isLocal: true,
          isHost: join.is_host,
          micOn: participantMicOn(room.localParticipant),
          camOn: participantCamOn(room.localParticipant),
          camera: track ?? undefined,
        })
        room.remoteParticipants.forEach((participant) => {
          upsert(participant.identity, {
            name: participant.name || participant.identity,
            userId: participantUserId(participant),
            isHost: participantIsHost(participant),
            handUp: participantHandUp(participant),
            micOn: participantMicOn(participant),
            camOn: participantCamOn(participant),
          })
        })
      } catch (err) {
        setStatus(`连接失败：${err instanceof Error ? err.message : String(err)}`)
      }
    })()

    return () => {
      leavingRef.current = true
      room.disconnect()
      roomRef.current = null
      subtitleStoreRef.current?.clear()
      if (effectImageRef.current) {
        URL.revokeObjectURL(effectImageRef.current)
        effectImageRef.current = ''
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [join])

  useEffect(() => {
    const timer = window.setInterval(() => setElapsed((value) => value + 1), 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    saveChatHistory(join.room_num, messages)
  }, [join.room_num, messages])

  useEffect(
    () => () => {
      // 会话结束时释放文件消息产生的 blob URL，避免长时间会议持续占用内存。
      for (const message of messagesRef.current) {
        const url = message.attachment?.url
        if (url?.startsWith('blob:')) URL.revokeObjectURL(url)
      }
    },
    [],
  )

  useEffect(() => {
    if (!isHost) return
    // 主持权转交后，新主持人用当前会话换发 host token，保证离开后还能以主持人重入。
    let cancelled = false
    void refreshHostToken(join.room_num)
      .then((token) => {
        if (!cancelled && token) saveHostToken(join.room_num, token)
      })
      .catch(() => {
        // 会话 token 过期或网络异常时不阻塞会议，重入会仍按普通成员处理
      })
    return () => {
      cancelled = true
    }
  }, [isHost, join.room_num])

  useEffect(() => {
    const room = roomRef.current
    if (!room || isHost || status !== '已连接') return
    // 主持人关闭权限后，非主持人端立即收起对应媒体，避免“开关关了但还在推流”。
    void (async () => {
      try {
        if (!roomAttributes.allow_mem_open_mic && room.localParticipant.isMicrophoneEnabled) {
          await room.localParticipant.setMicrophoneEnabled(false)
          setMicOn(false)
          setMembers((prev) =>
            prev.map((item) =>
              item.identity === room.localParticipant.identity ? { ...item, micOn: false } : item,
            ),
          )
          setNotice('主持人已关闭成员麦克风')
        }
        if (!roomAttributes.allow_mem_open_cam && room.localParticipant.isCameraEnabled) {
          await room.localParticipant.setCameraEnabled(false)
          setCamOn(false)
          setMembers((prev) =>
            prev.map((item) =>
              item.identity === room.localParticipant.identity
                ? { ...item, camOn: false, camera: undefined }
                : item,
            ),
          )
          setNotice('主持人已关闭成员摄像头')
        }
        if (!roomAttributes.allow_mem_share_screen && room.localParticipant.isScreenShareEnabled) {
          await room.localParticipant.setScreenShareEnabled(false)
          setSharing(false)
          setNotice('主持人已关闭成员屏幕共享')
        }
      } catch (err) {
        setNotice(`应用会控设置失败：${err instanceof Error ? err.message : String(err)}`)
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomAttributes, isHost, status])

  function changeNameTag(value: boolean) {
    setClientSettings(saveClientSettings({ showNameTag: value }))
  }

  async function toggleRoomPermission(
    field: 'allow_mem_rename' | 'allow_mem_open_cam' | 'allow_mem_open_mic' | 'allow_mem_share_screen',
    value: boolean,
  ) {
    try {
      const attributes = await updateRoomAttributes({
        room_num: join.room_num,
        user_id: join.user_id,
        [field]: value,
      })
      setRoomAttributes(attributes)
      setNotice('会控设置已更新')
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err))
    }
  }

  function copyInvite() {
    const text = `会议号 ${join.room_num}（${join.room_name || '会议'}）`
    const write = navigator.clipboard?.writeText(text)
    if (write) {
      write.then(() => setNotice('邀请信息已复制')).catch(() => setNotice(text))
    } else {
      setNotice(text)
    }
  }

  async function toggleMic() {
    const room = roomRef.current
    if (!room) return
    if (!isHost && !roomAttributes.allow_mem_open_mic && !micOn) {
      setNotice('主持人已关闭成员麦克风')
      return
    }
    const enabled = !micOn
    if (enabled) {
      const mediaError = mediaAccessError()
      if (mediaError) {
        setNotice(mediaError)
        return
      }
    }
    try {
      await room.localParticipant.setMicrophoneEnabled(enabled)
      setMicOn(enabled)
      setMembers((prev) =>
        prev.map((member) =>
          member.identity === room.localParticipant.identity
            ? { ...member, micOn: enabled }
            : member,
        ),
      )
    } catch (err) {
      setNotice(`麦克风切换失败：${err instanceof Error ? err.message : String(err)}`)
    }
  }

  async function toggleCamera() {
    const room = roomRef.current
    if (!room) return
    if (!isHost && !roomAttributes.allow_mem_open_cam && !camOn) {
      setNotice('主持人已关闭成员摄像头')
      return
    }
    const enabled = !camOn
    if (enabled) {
      const mediaError = mediaAccessError()
      if (mediaError) {
        setNotice(mediaError)
        return
      }
    }
    try {
      await room.localParticipant.setCameraEnabled(enabled)
      setCamOn(enabled)
      const camera = room.localParticipant.getTrackPublication(Track.Source.Camera)
      const track = (camera?.track as LocalVideoTrack | undefined) ?? null
      cameraTrackRef.current = track
      if (track) void applyEffect(track)
      setMembers((prev) =>
        prev.map((member) =>
          member.identity === room.localParticipant.identity
            ? { ...member, camOn: enabled, camera: track ?? undefined }
            : member,
        ),
      )
    } catch (err) {
      setNotice(`摄像头切换失败：${err instanceof Error ? err.message : String(err)}`)
    }
  }

  async function toggleShare() {
    const room = roomRef.current
    if (!room) return
    if (!isHost && !roomAttributes.allow_mem_share_screen && !sharing) {
      setNotice('主持人已关闭成员屏幕共享')
      return
    }
    const enabled = !sharing
    if (enabled) {
      const mediaError = mediaAccessError()
      if (mediaError) {
        setNotice(mediaError)
        return
      }
    }
    try {
      await room.localParticipant.setScreenShareEnabled(enabled, { audio: true })
      setSharing(enabled)
    } catch (err) {
      // 用户取消浏览器共享选择器时也可能抛错，回滚状态即可。
      setSharing(!enabled)
      if (enabled) setNotice(`屏幕共享失败：${err instanceof Error ? err.message : String(err)}`)
    }
  }

  async function toggleHand() {
    const room = roomRef.current
    if (!room) return
    const next = !raisedHand
    try {
      await room.localParticipant.setAttributes({ isHandsUp: next ? 'true' : 'false' })
      setRaisedHand(next)
      setMembers((prev) =>
        prev.map((member) =>
          member.identity === room.localParticipant.identity
            ? { ...member, handUp: next }
            : member,
        ),
      )
    } catch (err) {
      setNotice(`举手状态更新失败：${err instanceof Error ? err.message : String(err)}`)
    }
  }

  async function sendText(text: string, targetConversation: string) {
    const room = roomRef.current
    if (!room) throw new Error('会议尚未连接')
    const ts = Date.now()
    const to = isDmConversation(targetConversation) ? dmPeerId(targetConversation) : undefined
    const payload = new TextEncoder().encode(JSON.stringify({ text, ts, to }))
    // LiveKit data packet 上限约 15KB，留出 JSON 信封余量；中文按 UTF-8 字节计算。
    if (payload.byteLength > 14_000) {
      throw new Error('消息过长，请缩短后重试')
    }
    await room.localParticipant.publishData(payload, {
      reliable: true,
      topic: 'chat',
      destinationIdentities: to ? [to] : undefined,
    })
    setMessages((prev) => [
      ...prev,
      {
        id: `${ts}-${Math.random()}`,
        roomNum: join.room_num,
        conversation: targetConversation,
        senderId: room.localParticipant.identity,
        from: join.user_name || join.user_id,
        text,
        ts,
        isLocal: true,
      },
    ])
  }

  async function sendFile(file: File, targetConversation: string) {
    const room = roomRef.current
    if (!room) throw new Error('会议尚未连接')
    const ts = Date.now()
    const id = `file-${ts}-${Math.random()}`
    const to = isDmConversation(targetConversation) ? dmPeerId(targetConversation) : undefined
    const attachment: ChatAttachment = { name: file.name, size: file.size, progress: 0 }
    setMessages((prev) => [
      ...prev,
      {
        id,
        roomNum: join.room_num,
        conversation: targetConversation,
        senderId: room.localParticipant.identity,
        from: join.user_name || join.user_id,
        text: '',
        ts,
        isLocal: true,
        attachment,
      },
    ])
    try {
      await room.localParticipant.sendFile(file, {
        topic: to ? 'chat-file-dm' : 'chat-file',
        destinationIdentities: to ? [to] : undefined,
        onProgress: (progress) => {
          setMessages((prev) =>
            prev.map((message) =>
              message.id === id && message.attachment
                ? { ...message, attachment: { ...message.attachment, progress } }
                : message,
            ),
          )
        },
      })
      const url = URL.createObjectURL(file)
      setMessages((prev) =>
        prev.map((message) =>
          message.id === id && message.attachment
            ? { ...message, attachment: { ...message.attachment, progress: undefined, url } }
            : message,
        ),
      )
    } catch (err) {
      setMessages((prev) => prev.filter((message) => message.id !== id))
      throw err
    }
  }

  function openChat(targetConversation: string) {
    setConversation(targetConversation)
    setUnread((prev) => ({ ...prev, [targetConversation]: 0 }))
    setPanel('chat')
    setSettingsOpen(false)
  }

  async function onMuteMember(target: string) {
    try {
      await muteParticipant(join.room_num, join.user_id, target)
      setNotice(`已静音 ${target}`)
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err))
    }
  }

  function openRename(identity: string, name: string) {
    setRenameTarget(identity)
    setRenameValue(name)
  }

  async function submitRename() {
    const target = renameTarget
    const name = renameValue.trim()
    if (!target || !name) return
    try {
      await renameParticipant(join.room_num, join.user_id, target, name)
      setMembers((prev) =>
        prev.map((member) => (member.identity === target ? { ...member, name } : member)),
      )
      setNotice('已改名')
      setRenameTarget(null)
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err))
    }
  }

  async function onTransfer(target: string) {
    try {
      await transferHost(join.room_num, join.user_id, target)
      setNotice(`已把主持权移交给 ${target}`)
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err))
    }
  }

  async function onMuteAll() {
    try {
      await muteAll(join.room_num, join.user_id)
      setNotice('已请求全体静音')
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err))
    }
  }

  async function onRemove(target: string) {
    try {
      await removeParticipant(join.room_num, join.user_id, target)
      setNotice(`已移除 ${target}`)
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err))
    }
  }

  async function changeDevice(
    kind: 'audioinput' | 'videoinput' | 'audiooutput',
    id: string,
  ) {
    const patch =
      kind === 'audioinput'
        ? { micId: id }
        : kind === 'videoinput'
          ? { cameraId: id }
          : { speakerId: id }
    setDeviceSettings(saveDeviceSettings(patch))
    const room = roomRef.current
    if (!room || !id) return
    try {
      const ok = await room.switchActiveDevice(kind, id, true)
      if (!ok) message.warning('设备切换未生效，请确认系统允许访问该设备')
      if (kind === 'videoinput') {
        const camera = room.localParticipant.getTrackPublication(Track.Source.Camera)
        const track = (camera?.track as LocalVideoTrack | undefined) ?? null
        cameraTrackRef.current = track
        if (track) void applyEffect(track)
      }
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err))
    }
  }

  function changeEffectMode(mode: BackgroundMode) {
    effectModeRef.current = mode
    setEffectMode(mode)
    void applyEffect(cameraTrackRef.current)
  }

  function pickBackgroundImage(file: File) {
    if (!file.type.startsWith('image/')) {
      message.error('请选择图片文件')
      return
    }
    if (file.size > 8 * 1024 * 1024) {
      message.error('图片不能超过 8MB')
      return
    }
    if (effectImageRef.current) URL.revokeObjectURL(effectImageRef.current)
    const url = URL.createObjectURL(file)
    effectImageRef.current = url
    setEffectImage(url)
    effectModeRef.current = 'image'
    setEffectMode('image')
    void applyEffect(cameraTrackRef.current)
  }

  async function toggleSubtitle() {
    const next = !subtitleOn
    if (!isHost) {
      setSubtitleOn(next)
      return
    }
    try {
      await setSubtitle(join.room_num, join.user_id, next)
      setSubtitleOn(next)
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err))
    }
  }

  function nameOf(identity: string) {
    return (
      members.find((member) => member.identity === identity)?.name ||
      nameCacheRef.current.get(identity) ||
      identity
    )
  }

  function leave() {
    leavingRef.current = true
    roomRef.current?.disconnect()
    onLeave()
  }

  async function endMeeting() {
    try {
      await closeRoom(join.room_num, join.user_id)
    } catch (err) {
      setStatus(`结束失败：${err instanceof Error ? err.message : String(err)}`)
      return
    }
    leave()
  }

  async function leaveAsHost(target?: string) {
    if (target) {
      try {
        await transferHost(join.room_num, join.user_id, target)
      } catch (err) {
        setNotice(err instanceof Error ? err.message : String(err))
        return
      }
    }
    leave()
  }

  const screenMembers = members.filter((member) => member.screen)
  const count = members.length
  const totalUnread = Object.values(unread).reduce((sum, value) => sum + value, 0)
  const gridPages = Math.max(1, Math.ceil(count / GRID_PAGE_SIZE))
  const safeGridPage = Math.min(gridPage, gridPages - 1)

  useEffect(() => {
    setGridPage((current) => Math.min(current, gridPages - 1))
  }, [gridPages])

  const visibleMembers = members.slice(
    safeGridPage * GRID_PAGE_SIZE,
    (safeGridPage + 1) * GRID_PAGE_SIZE,
  )
  const stageMember =
    members.find((member) => member.speaking) ||
    members.find((member) => member.isHost) ||
    members.find((member) => member.isLocal) ||
    members[0] ||
    null
  const stripMembers = stageMember
    ? members.filter((member) => member.identity !== stageMember.identity)
    : []

  return (
    <div className="emcee-page">
      {reconnecting && <div className="lg-bar reconnect-banner">网络重连中，正在恢复会议…</div>}
      <MeetingTopBar
        join={join}
        isHost={isHost}
        status={status}
        elapsed={elapsed}
        memberCount={count}
        maxParticipants={join.max_participants}
        viewMode={viewMode}
        onViewMode={setViewMode}
        connectionQuality={connectionQuality}
      />

      <div className="emcee-main">
        {screenMembers.map((member) => (
          <div className="screenshare-on" key={`screen-${member.identity}`}>
            <div className="ss-info">
              <span>{member.name} 的屏幕共享</span>
            </div>
            {member.screen && (
              <TrackVideo
                id="screenshare-video"
                track={member.screen}
                muted={member.isLocal}
              />
            )}
          </div>
        ))}

        {viewMode === 'grid' ? (
          <>
            <div className="tile-grid" data-count={gridCount(visibleMembers.length)}>
              {visibleMembers.map((member) => (
                <div key={member.identity}>
                  <VideoTile member={member} showNameTag={clientSettings.showNameTag} />
                </div>
              ))}
            </div>
            {gridPages > 1 && (
              <div className="grid-pager">
                <button
                  type="button"
                  className="pager-btn"
                  disabled={safeGridPage === 0}
                  onClick={() => setGridPage(Math.max(0, safeGridPage - 1))}
                  aria-label="上一页"
                >
                  ‹
                </button>
                <span className="pager-label">
                  {safeGridPage + 1} / {gridPages}
                </span>
                <button
                  type="button"
                  className="pager-btn"
                  disabled={safeGridPage >= gridPages - 1}
                  onClick={() => setGridPage(Math.min(gridPages - 1, safeGridPage + 1))}
                  aria-label="下一页"
                >
                  ›
                </button>
              </div>
            )}
          </>
        ) : (
          <div className="speaker-mode">
            <div className="speaker-stage">
              {stageMember && (
                <div className="speaker-stage-wrap">
                  <VideoTile member={stageMember} showNameTag={clientSettings.showNameTag} />
                </div>
              )}
            </div>
            <div className="speaker-strip">
              {stripMembers.map((member) => (
                <div className="speaker-thumb" key={member.identity}>
                  <VideoTile member={member} showNameTag={clientSettings.showNameTag} />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {panel && (
        <aside className="drawer glass-regular">
          <div className="drawer-head">
            <div className="drawer-tabs">
              <button
                type="button"
                className={'drawer-tab' + (panel === 'member' ? ' active' : '')}
                onClick={() => setPanel('member')}
              >
                成员 · {count}
                {join.max_participants > 0 ? ` / ${join.max_participants}` : ''}
              </button>
              <button
                type="button"
                className={'drawer-tab' + (panel === 'chat' ? ' active' : '')}
                onClick={() => {
                  setPanel('chat')
                  setUnread((prev) => ({ ...prev, [conversation]: 0 }))
                }}
              >
                聊天{totalUnread > 0 ? ` · ${totalUnread}` : ''}
              </button>
            </div>
            <Button type="text" size="small" icon={<CloseOutlined />} onClick={() => setPanel(null)} />
          </div>

          {panel === 'member' ? (
            <>
              {isHost && (
                <div className="drawer-actions">
                  <Button size="small" onClick={() => void onMuteAll()}>
                    全体静音
                  </Button>
                  <Popover
                    title="会控管理"
                    trigger="click"
                    content={
                      <div className="mp-permission-list">
                        {(
                          [
                            ['allow_mem_open_cam', '允许成员开启视频', roomAttributes.allow_mem_open_cam],
                            ['allow_mem_rename', '允许成员改名', roomAttributes.allow_mem_rename],
                            ['allow_mem_open_mic', '允许成员自我解除静音', roomAttributes.allow_mem_open_mic],
                            ['allow_mem_share_screen', '允许屏幕共享', roomAttributes.allow_mem_share_screen],
                          ] as const
                        ).map(([field, label, checked]) => (
                          <div key={field} className="mp-permission-row">
                            <span>{label}</span>
                            <Switch
                              size="small"
                              checked={checked}
                              onChange={(value) => void toggleRoomPermission(field, value)}
                            />
                          </div>
                        ))}
                      </div>
                    }
                  >
                    <Button size="small">会控</Button>
                  </Popover>
                </div>
              )}
              <div className="drawer-list">
                {members.map((member) => (
                  <div key={member.identity} className="memberStyle mp-member-row">
                    <Avatar
                      size={30}
                      style={{ background: avatarColor(member.identity), flex: 'none' }}
                    >
                      {avatarInitial(member.name, member.userId)}
                    </Avatar>
                    <div className="mp-member-main">
                      <div className="mp-member-name">
                        {member.name}
                        {member.isLocal ? '（我）' : ''}
                        {member.isHost ? ' · 主持人' : ''}
                        {member.handUp ? ' ✋' : ''}
                      </div>
                      <div className="mp-member-meta">
                        @{member.userId} · {member.micOn ? '🎤' : '🔇'} {member.camOn ? '🎥' : '🚫'}
                      </div>
                    </div>
                    <div className="mp-member-actions">
                      {!member.isLocal && (
                        <Button
                          size="small"
                          onClick={() => openChat(dmConversation(member.identity))}
                        >
                          私聊
                        </Button>
                      )}
                      {isHost && !member.isLocal && (
                        <>
                          <Button size="small" onClick={() => void onMuteMember(member.identity)}>
                            静音
                          </Button>
                          <Button
                            size="small"
                            onClick={() => openRename(member.identity, member.name)}
                          >
                            改名
                          </Button>
                          <Button size="small" onClick={() => void onTransfer(member.identity)}>
                            移交
                          </Button>
                          <Button
                            size="small"
                            danger
                            onClick={() => void onRemove(member.identity)}
                          >
                            移除
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <div className="drawer-invite" onClick={copyInvite}>
                ＋ 复制邀请信息
              </div>
            </>
          ) : (
            <ChatPanel
              members={members}
              messages={messages.filter((item) => item.conversation === conversation)}
              conversation={conversation}
              onConversation={(value) => {
                setConversation(value)
                setUnread((prev) => ({ ...prev, [value]: 0 }))
              }}
              onSendText={sendText}
              onSendFile={sendFile}
            />
          )}
        </aside>
      )}

      <SubtitleBar visible={subtitleOn} lines={subtitleLines} nameOf={nameOf} />

      <div className={'dock glass-clear' + (panel ? ' with-drawer' : '')}>
        <button
          type="button"
          className={'dock-btn' + (!micOn ? ' off' : '')}
          disabled={!isHost && !roomAttributes.allow_mem_open_mic && !micOn}
          onClick={() => void toggleMic()}
        >
          {micOn ? <AudioFilled /> : <AudioMutedOutlined />}
          <span>{micOn ? '静音' : '解除静音'}</span>
        </button>
        <button
          type="button"
          className={'dock-btn' + (!camOn ? ' off' : '')}
          disabled={!isHost && !roomAttributes.allow_mem_open_cam && !camOn}
          onClick={() => void toggleCamera()}
        >
          {camOn ? <VideoCameraFilled /> : <VideoCameraAddOutlined />}
          <span>{camOn ? '关闭视频' : '开启视频'}</span>
        </button>
        <button
          type="button"
          className={'dock-btn' + (sharing ? ' active' : '')}
          disabled={!isHost && !roomAttributes.allow_mem_share_screen && !sharing}
          onClick={() => void toggleShare()}
        >
          <DesktopOutlined />
          <span>{sharing ? '停止共享' : '共享屏幕'}</span>
        </button>
        <div className="dock-sep" />
        <button
          type="button"
          className={'dock-btn' + (raisedHand ? ' active' : '')}
          onClick={() => void toggleHand()}
        >
          <SmileOutlined />
          <span>{raisedHand ? '放下手' : '举手'}</span>
        </button>
        <button
          type="button"
          className={'dock-btn' + (panel === 'member' ? ' active' : '')}
          onClick={() => setPanel((current) => (current === 'member' ? null : 'member'))}
        >
          <TeamOutlined />
          <span>成员{count > 0 ? ` ${count}` : ''}</span>
        </button>
        <button
          type="button"
          className={'dock-btn' + (panel === 'chat' ? ' active' : '')}
          onClick={() => {
            const next = panel === 'chat' ? null : 'chat'
            setPanel(next)
            if (next === 'chat') setUnread((prev) => ({ ...prev, [conversation]: 0 }))
          }}
        >
          <MessageOutlined />
          <span>聊天</span>
          {totalUnread > 0 && (
            <span className="dock-badge">{totalUnread > 99 ? '99+' : totalUnread}</span>
          )}
        </button>
        <button
          type="button"
          className={'dock-btn' + (subtitleOn ? ' active' : '')}
          onClick={() => void toggleSubtitle()}
        >
          <FontSizeOutlined />
          <span>字幕</span>
        </button>
        <button type="button" className="dock-btn" onClick={() => setSummaryOpen(true)}>
          <FileTextOutlined />
          <span>纪要</span>
        </button>
        <button
          type="button"
          className={'dock-btn' + (settingsOpen ? ' active' : '')}
          onClick={() => {
            setPanel(null)
            setSettingsOpen((open) => !open)
          }}
        >
          <SettingOutlined />
          <span>设置</span>
        </button>
        <div className="dock-sep" />
        {isHost && (
          <Popconfirm
            title="结束会议"
            description="结束后所有成员都会被移出，且无法恢复。"
            okText="结束会议"
            cancelText="取消"
            okButtonProps={{ danger: true }}
            onConfirm={() => void endMeeting()}
          >
            <button type="button" className="dock-btn end">
              <PoweroffOutlined />
              <span>结束</span>
            </button>
          </Popconfirm>
        )}
        {isHost ? (
          <Popover
            trigger="click"
            title="主持人离开"
            content={
              <div className="host-exit">
                <div className="host-exit-title">你是当前主持人，离开前可将主持人移交给：</div>
                <div className="host-exit-list">
                  {members.filter((member) => !member.isLocal).length === 0 ? (
                    <div className="host-exit-empty">会议中没有其他成员</div>
                  ) : (
                    members
                      .filter((member) => !member.isLocal)
                      .map((member) => (
                        <Button key={member.identity} block onClick={() => void leaveAsHost(member.identity)}>
                          移交给 {member.name} 并离开
                        </Button>
                      ))
                  )}
                </div>
                <Button block type="text" danger onClick={leave}>
                  直接离开
                </Button>
              </div>
            }
          >
            <button type="button" className="dock-btn leave">
              <LogoutOutlined />
              <span>离开</span>
            </button>
          </Popover>
        ) : (
          <button type="button" className="dock-btn leave" onClick={leave}>
            <LogoutOutlined />
            <span>离开</span>
          </button>
        )}
      </div>

      <Drawer
        title="设置"
        placement="right"
        width={360}
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        className="glass-drawer"
      >
        <h4>音视频设备</h4>
        <div className="mp-settings-row">
          <span>摄像头</span>
          <Select
            allowClear
            value={deviceSettings.cameraId || undefined}
            onChange={(value) => void changeDevice('videoinput', value || '')}
            options={toOptions(devices.cameras)}
            placeholder="系统默认"
            style={{ flex: 1 }}
          />
        </div>
        <div className="mp-settings-row">
          <span>麦克风</span>
          <Select
            allowClear
            value={deviceSettings.micId || undefined}
            onChange={(value) => void changeDevice('audioinput', value || '')}
            options={toOptions(devices.mics)}
            placeholder="系统默认"
            style={{ flex: 1 }}
          />
        </div>
        <div className="mp-settings-row">
          <span>扬声器</span>
          <Select
            allowClear
            value={deviceSettings.speakerId || undefined}
            onChange={(value) => void changeDevice('audiooutput', value || '')}
            options={toOptions(devices.speakers)}
            placeholder="系统默认"
            style={{ flex: 1 }}
          />
        </div>
        <div className="mp-settings-hint">切换设备会立即生效；虚拟背景在相机打开后生效。</div>

        <h4>显示</h4>
        <div className="mp-settings-row">
          <span>显示成员名称标签</span>
          <Switch checked={clientSettings.showNameTag} onChange={changeNameTag} />
        </div>

        <h4>音视频效果</h4>
        <MediaEffectsPanel
          mode={effectMode}
          imageUrl={effectImage}
          cameraOn={camOn}
          error={effectError}
          onMode={changeEffectMode}
          onPickImage={pickBackgroundImage}
        />
      </Drawer>

      <Modal
        title="改名"
        open={renameTarget !== null}
        onCancel={() => setRenameTarget(null)}
        onOk={() => void submitRename()}
        okText="保存"
        cancelText="取消"
      >
        <Input
          value={renameValue}
          maxLength={20}
          onChange={(event) => setRenameValue(event.target.value)}
          placeholder="成员名称"
        />
      </Modal>

      <SummaryPanel
        open={summaryOpen}
        roomNum={join.room_num}
        userId={join.user_id}
        onClose={() => setSummaryOpen(false)}
      />

      {notice && <div className="mp-toast">{notice}</div>}

      <div>
        {members
          .filter((member) => member.audio)
          .map((member) => (
            <AudioRenderer key={`audio-${member.identity}`} track={member.audio as Track} />
          ))}
        {members
          .filter((member) => member.screenAudio)
          .map((member) => (
            <AudioRenderer
              key={`screen-audio-${member.identity}`}
              track={member.screenAudio as Track}
            />
          ))}
      </div>
    </div>
  )
}
