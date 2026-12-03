import { useEffect, useRef, useState } from 'react'
import { App, Avatar, Button, Drawer, Input, Modal, Select, Tag } from 'antd'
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
  UserOutlined,
  VideoCameraAddOutlined,
  VideoCameraFilled,
} from '@ant-design/icons'
import {
  LocalVideoTrack,
  RemoteVideoTrack,
  Room,
  RoomEvent,
  Track,
  VideoPresets,
  VideoQuality,
} from 'livekit-client'
import type {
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
  removeParticipant,
  renameParticipant,
  setSubtitle,
  transferHost,
} from '../api/client'
import type { JoinInfo } from '../api/client'
import MediaEffectsPanel from '../components/MediaEffectsPanel'
import SubtitleBar from '../components/SubtitleBar'
import SummaryPanel from '../components/SummaryPanel'
import { applyBackground, type BackgroundMode } from '../sdk/effects'
import { loadDeviceSettings, saveDeviceSettings } from '../sdk/devices'
import { SubtitleStore, type SubtitleLine } from '../sdk/subtitles'
import { toOptions, useMediaDevices } from '../sdk/useDevices'
import '../styles/EmceePage.css'
import '../styles/VideoTile.css'

type Quality = 'high' | 'medium' | 'low'

const QUALITY_VALUE: Record<Quality, VideoQuality> = {
  high: VideoQuality.HIGH,
  medium: VideoQuality.MEDIUM,
  low: VideoQuality.LOW,
}

const QUALITY_LABEL: Record<Quality, string> = {
  high: '1080p',
  medium: '720p',
  low: '360p',
}

interface Member {
  identity: string
  name: string
  isLocal: boolean
  isHost: boolean
  micOn: boolean
  camOn: boolean
  handUp: boolean
  camera?: Track
  audio?: Track
  screen?: Track
}

interface ChatMessage {
  id: string
  from: string
  text: string
  ts: number
  conversation: string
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

function MemberTile({ member }: { member: Member }) {
  const [stats, setStats] = useState('')

  useEffect(() => {
    const track = member.camera
    if (!track) {
      setStats('')
      return
    }
    let cancelled = false
    const update = async () => {
      try {
        if (track instanceof RemoteVideoTrack) {
          const value = await track.getReceiverStats()
          if (!cancelled && value) {
            setStats(
              `${value.frameWidth ?? '?'}x${value.frameHeight ?? '?'} · lost ${value.packetsLost ?? 0} · drop ${value.framesDropped ?? 0}`,
            )
          }
        } else if (track instanceof LocalVideoTrack) {
          const layers = await track.getSenderStats()
          const layer = layers.at(-1)
          if (!cancelled && layer) {
            setStats(
              `${layer.frameWidth}x${layer.frameHeight}@${layer.framesPerSecond} · ${layer.qualityLimitationReason ?? 'ok'}`,
            )
          }
        }
      } catch {
        // 统计失败不影响播放
      }
    }
    void update()
    const timer = window.setInterval(() => void update(), 2000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [member.camera])

  return (
    <div className="vtile">
      {member.camera ? (
        <TrackVideo track={member.camera} muted={member.isLocal} className="vtile-video" />
      ) : (
        <div className="vtile-idle">
          <Avatar className="vtile-avatar" icon={<UserOutlined />} />
          <div className="vtile-idle-name">
            {member.name}
            {member.isLocal ? '（我）' : ''}
            {member.isHost ? ' · 主持人' : ''}
          </div>
        </div>
      )}
      {stats && <span className="mp-tile-stats">{stats}</span>}
      <div className="vtile-namebar">
        {member.micOn ? (
          <AudioFilled className="vtile-mic" />
        ) : (
          <AudioMutedOutlined className="vtile-mic muted" />
        )}
        <span className="vtile-nm">
          {member.name}
          {member.isLocal ? '（我）' : ''}
        </span>
        {member.isHost && (
          <Tag className="vtile-tag" color="gold">
            主持人
          </Tag>
        )}
        {member.handUp && <span title="举手">✋</span>}
      </div>
    </div>
  )
}

function gridCount(count: number): number {
  if (count <= 1) return 1
  if (count <= 2) return 2
  if (count <= 4) return 4
  if (count <= 6) return 6
  if (count <= 9) return 9
  if (count <= 12) return 12
  return 16
}

export default function Meeting({ join, onLeave }: { join: JoinInfo; onLeave: () => void }) {
  const { message } = App.useApp()
  const roomRef = useRef<Room | null>(null)
  const videoPubsRef = useRef<Map<string, RemoteTrackPublication>>(new Map())
  const qualityRef = useRef<Quality>('high')
  const cameraTrackRef = useRef<LocalVideoTrack | null>(null)
  const effectModeRef = useRef<BackgroundMode>('none')
  const effectImageRef = useRef('')
  const subtitleStoreRef = useRef<SubtitleStore | null>(null)
  if (!subtitleStoreRef.current) {
    subtitleStoreRef.current = new SubtitleStore()
  }

  const { devices } = useMediaDevices()
  const [deviceSettings, setDeviceSettings] = useState(loadDeviceSettings())
  const [status, setStatus] = useState('连接中…')
  const [notice, setNotice] = useState('')
  const [members, setMembers] = useState<Member[]>([])
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [chatInput, setChatInput] = useState('')
  const [panel, setPanel] = useState<'member' | 'chat' | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [quality, setQuality] = useState<Quality>('high')
  const [isHost, setIsHost] = useState(join.is_host)
  const [micOn, setMicOn] = useState(true)
  const [camOn, setCamOn] = useState(true)
  const [sharing, setSharing] = useState(false)
  const [raisedHand, setRaisedHand] = useState(false)
  const [effectMode, setEffectMode] = useState<BackgroundMode>('none')
  const [effectImage, setEffectImage] = useState('')
  const [effectError, setEffectError] = useState('')
  const [subtitleOn, setSubtitleOn] = useState(join.attributes.subtitle)
  const [subtitleLines, setSubtitleLines] = useState<SubtitleLine[]>([])
  const [summaryOpen, setSummaryOpen] = useState(false)
  const [chatPeer, setChatPeer] = useState<string | null>(null)
  const [renameTarget, setRenameTarget] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')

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
    const room = new Room({
      adaptiveStream: false,
      dynacast: false,
      audioCaptureDefaults: device.micId ? { deviceId: { exact: device.micId } } : undefined,
      videoCaptureDefaults: {
        ...(device.cameraId ? { deviceId: { exact: device.cameraId } } : {}),
        resolution: VideoPresets.h1080.resolution,
      },
      publishDefaults: {
        simulcast: true,
        videoSimulcastLayers: [VideoPresets.h360, VideoPresets.h720],
        videoEncoding: { maxBitrate: 5_000_000, maxFramerate: 30 },
        degradationPreference: 'maintain-resolution',
      },
    })
    roomRef.current = room

    const upsert = (identity: string, patch: Partial<Member>) => {
      setMembers((prev) => {
        const index = prev.findIndex((member) => member.identity === identity)
        if (index === -1) {
          return [
            ...prev,
            {
              identity,
              name: identity,
              isLocal: false,
              isHost: false,
              micOn: false,
              camOn: false,
              handUp: false,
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
            screen: track,
          })
          return
        }
        if (track.kind === Track.Kind.Video) {
          videoPubsRef.current.set(participant.identity, publication)
          publication.setVideoQuality(QUALITY_VALUE[qualityRef.current])
          upsert(participant.identity, {
            name: participant.name || participant.identity,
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
        } else if (track.kind === Track.Kind.Video) {
          videoPubsRef.current.delete(participant.identity)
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
        isHost: participantIsHost(participant),
        handUp: participantHandUp(participant),
        micOn: participantMicOn(participant),
        camOn: participantCamOn(participant),
      })
    })

    room.on(RoomEvent.ParticipantDisconnected, (participant: RemoteParticipant) => {
      videoPubsRef.current.delete(participant.identity)
      setMembers((prev) => prev.filter((member) => member.identity !== participant.identity))
    })

    room.on(
      RoomEvent.ParticipantAttributesChanged,
      (_changed: Record<string, string>, participant: Participant) => {
        const host = participantIsHost(participant)
        upsert(participant.identity, { isHost: host, handUp: participantHandUp(participant) })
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
            setMessages((prev) => [
              ...prev,
              {
                id: `${Date.now()}-${Math.random()}`,
                from: participant.name || participant.identity,
                text: data.text as string,
                ts: data.ts ?? Date.now(),
                conversation: data.to ? participant.identity : 'group',
              },
            ])
          }
        } catch {
          // 忽略非 JSON 数据
        }
      },
    )

    room.on(
      RoomEvent.TranscriptionReceived,
      (segments, participant) => {
        const store = subtitleStoreRef.current
        if (!store) return
        store.apply(
          segments.map((segment) => ({
            id: segment.id,
            text: segment.text,
            final: segment.final,
          })),
          participant?.identity,
        )
        setSubtitleLines(store.visibleLines)
      },
    )

    room.on(RoomEvent.RoomMetadataChanged, (metadata: string) => {
      try {
        const parsed = JSON.parse(metadata) as { subtitle?: boolean }
        if (typeof parsed.subtitle === 'boolean') {
          setSubtitleOn(parsed.subtitle)
        }
      } catch {
        // 非本系统写入的 metadata，忽略
      }
    })

    room.on(RoomEvent.ParticipantNameChanged, (name: string, participant: Participant) => {
      upsert(participant.identity, { name })
    })

    room.on(RoomEvent.Disconnected, () => setStatus('已断开'))

    void (async () => {
      try {
        await room.connect(join.sfu_ws_url, join.token)
        setStatus('已连接')
        if (join.is_host) {
          await room.localParticipant.setAttributes({ isHost: 'true' })
        }
        await room.localParticipant.setMicrophoneEnabled(true)
        await room.localParticipant.setCameraEnabled(true)
        const camera = room.localParticipant.getTrackPublication(Track.Source.Camera)
        const track = (camera?.track as LocalVideoTrack | undefined) ?? null
        cameraTrackRef.current = track
        if (track) void applyEffect(track)
        upsert(room.localParticipant.identity, {
          name: join.user_id,
          isLocal: true,
          isHost: join.is_host,
          micOn: true,
          camOn: true,
          camera: track ?? undefined,
        })
        room.remoteParticipants.forEach((participant) => {
          upsert(participant.identity, {
            name: participant.name || participant.identity,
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
      room.disconnect()
      roomRef.current = null
      videoPubsRef.current.clear()
      subtitleStoreRef.current?.clear()
      if (effectImageRef.current) {
        URL.revokeObjectURL(effectImageRef.current)
        effectImageRef.current = ''
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [join])

  function changeQuality(next: Quality) {
    setQuality(next)
    qualityRef.current = next
    for (const publication of videoPubsRef.current.values()) {
      publication.setVideoQuality(QUALITY_VALUE[next])
    }
  }

  async function toggleMic() {
    const room = roomRef.current
    if (!room) return
    const enabled = !micOn
    await room.localParticipant.setMicrophoneEnabled(enabled)
    setMicOn(enabled)
    setMembers((prev) =>
      prev.map((member) =>
        member.identity === room.localParticipant.identity
          ? { ...member, micOn: enabled }
          : member,
      ),
    )
  }

  async function toggleCamera() {
    const room = roomRef.current
    if (!room) return
    const enabled = !camOn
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
  }

  async function toggleShare() {
    const room = roomRef.current
    if (!room) return
    const enabled = !sharing
    await room.localParticipant.setScreenShareEnabled(enabled)
    setSharing(enabled)
  }

  async function toggleHand() {
    const room = roomRef.current
    if (!room) return
    const next = !raisedHand
    await room.localParticipant.setAttributes({ isHandsUp: next ? 'true' : 'false' })
    setRaisedHand(next)
    setMembers((prev) =>
      prev.map((member) =>
        member.identity === room.localParticipant.identity
          ? { ...member, handUp: next }
          : member,
      ),
    )
  }

  async function sendChat() {
    const text = chatInput.trim()
    const room = roomRef.current
    if (!text || !room) return
    const ts = Date.now()
    const to = chatPeer ?? undefined
    const payload = new TextEncoder().encode(JSON.stringify({ text, ts, to }))
    await room.localParticipant.publishData(payload, {
      reliable: true,
      topic: 'chat',
      destinationIdentities: to ? [to] : undefined,
    })
    setMessages((prev) => [
      ...prev,
      {
        id: `${ts}-${Math.random()}`,
        from: '我',
        text,
        ts,
        conversation: to ?? 'group',
      },
    ])
    setChatInput('')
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
    return members.find((member) => member.identity === identity)?.name || identity
  }

  function leave() {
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

  const screenMembers = members.filter((member) => member.screen)
  const count = members.length
  const visibleMessages = messages.filter(
    (message) => message.conversation === (chatPeer ?? 'group'),
  )

  return (
    <div className="emcee-page">
      <div className="topbar glass-regular">
        <span className="live" />
        <span className="num">{join.room_num}</span>
        <span className="topic">· {join.room_name || '会议'}</span>
        <span className="spacer" />
        <select
          value={quality}
          onChange={(event) => changeQuality(event.target.value as Quality)}
          style={{
            background: 'rgb(255 255 255 / 0.08)',
            color: 'var(--glass-ink)',
            border: '1px solid var(--glass-line)',
            borderRadius: 8,
            padding: '4px 8px',
          }}
        >
          {(Object.keys(QUALITY_LABEL) as Quality[]).map((key) => (
            <option key={key} value={key}>
              {QUALITY_LABEL[key]}
            </option>
          ))}
        </select>
        <span className="net">
          {status}
          {isHost ? ' · 主持人' : ''}
        </span>
      </div>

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

        <div className="tile-grid" data-count={gridCount(count)}>
          {members.map((member) => (
            <MemberTile key={member.identity} member={member} />
          ))}
        </div>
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
                成员
              </button>
              <button
                type="button"
                className={'drawer-tab' + (panel === 'chat' ? ' active' : '')}
                onClick={() => setPanel('chat')}
              >
                聊天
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
                </div>
              )}
              <div className="drawer-list">
                {members.map((member) => (
                  <div key={member.identity} className="memberStyle">
                    <div className="mp-member-main">
                      <div className="mp-member-name">
                        {member.name}
                        {member.isLocal ? '（我）' : ''}
                        {member.isHost ? ' · 主持人' : ''}
                        {member.handUp ? ' ✋' : ''}
                      </div>
                      <div className="mp-member-meta">
                        {member.micOn ? '🎤' : '🔇'} {member.camOn ? '🎥' : '🚫'}
                      </div>
                    </div>
                    <div className="mp-member-actions">
                      {!member.isLocal && (
                        <Button
                          size="small"
                          onClick={() => {
                            setChatPeer(member.identity)
                            setPanel('chat')
                          }}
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
            </>
          ) : (
            <>
              <div className="mp-chat-head">
                <span>{chatPeer ? `与 ${nameOf(chatPeer)} 的私聊` : '群聊'}</span>
                {chatPeer && (
                  <Button size="small" onClick={() => setChatPeer(null)}>
                    返回群聊
                  </Button>
                )}
              </div>
              <div className="drawer-list mp-chat-list">
                {visibleMessages.map((item) => (
                  <div key={item.id} className="mp-chat-item">
                    <b>{item.from}</b>
                    <span>{item.text}</span>
                  </div>
                ))}
              </div>
              <form
                className="mp-chat-form"
                onSubmit={(event) => {
                  event.preventDefault()
                  void sendChat()
                }}
              >
                <Input
                  value={chatInput}
                  onChange={(event) => setChatInput(event.target.value)}
                  placeholder={chatPeer ? `发消息给 ${nameOf(chatPeer)}` : '发消息到群聊'}
                />
                <Button htmlType="submit" type="primary">
                  发送
                </Button>
              </form>
            </>
          )}
        </aside>
      )}

      <SubtitleBar visible={subtitleOn} lines={subtitleLines} nameOf={nameOf} />

      <div className="dock glass-clear">
        <button
          type="button"
          className={'dock-btn' + (!micOn ? ' off' : '')}
          onClick={() => void toggleMic()}
        >
          {micOn ? <AudioFilled /> : <AudioMutedOutlined />}
          <span>{micOn ? '静音' : '解除静音'}</span>
        </button>
        <button
          type="button"
          className={'dock-btn' + (!camOn ? ' off' : '')}
          onClick={() => void toggleCamera()}
        >
          {camOn ? <VideoCameraFilled /> : <VideoCameraAddOutlined />}
          <span>{camOn ? '关闭视频' : '开启视频'}</span>
        </button>
        <button type="button" className="dock-btn" onClick={() => void toggleShare()}>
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
          onClick={() => setPanel((current) => (current === 'chat' ? null : 'chat'))}
        >
          <MessageOutlined />
          <span>聊天</span>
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
          <button type="button" className="dock-btn end" onClick={() => void endMeeting()}>
            <PoweroffOutlined />
            <span>结束</span>
          </button>
        )}
        <button type="button" className="dock-btn leave" onClick={leave}>
          <LogoutOutlined />
          <span>离开</span>
        </button>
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
      </div>
    </div>
  )
}
