import { useEffect, useRef, useState } from 'react'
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
import { closeRoom, muteAll, removeParticipant, transferHost } from '../api/client'
import type { JoinInfo } from '../api/client'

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

function TrackVideo({ track, muted = false }: { track: Track; muted?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const element = ref.current
    if (!element) {
      return
    }
    track.attach(element)
    return () => {
      track.detach(element)
    }
  }, [track])

  return <video ref={ref} autoPlay playsInline muted={muted} />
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

function VideoTile({ member }: { member: Member }) {
  const [stats, setStats] = useState('')

  useEffect(() => {
    const track = member.camera
    if (!track) {
      return
    }
    let cancelled = false
    const update = async () => {
      try {
        if (track instanceof RemoteVideoTrack) {
          const stats = await track.getReceiverStats()
          if (!cancelled && stats) {
            setStats(
              `${stats.frameWidth ?? '?'}x${stats.frameHeight ?? '?'} · lost ${stats.packetsLost ?? 0} · drop ${stats.framesDropped ?? 0}`,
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
    <div className={member.camera ? 'tile' : 'tile placeholder'}>
      {member.camera ? (
        <TrackVideo track={member.camera} muted={member.isLocal} />
      ) : (
        <div className="avatar">{member.name.slice(0, 1).toUpperCase()}</div>
      )}
      {stats && <span className="tile-stats">{stats}</span>}
      <span className="tile-name">
        {member.name}
        {member.isLocal ? '（我）' : ''}
        {member.isHost ? ' · 主持人' : ''}
        {member.handUp ? ' ✋' : ''}
      </span>
    </div>
  )
}

export default function Meeting({ join, onLeave }: { join: JoinInfo; onLeave: () => void }) {
  const roomRef = useRef<Room | null>(null)
  const videoPubsRef = useRef<Map<string, RemoteTrackPublication>>(new Map())
  const qualityRef = useRef<Quality>('high')

  const [status, setStatus] = useState('连接中…')
  const [notice, setNotice] = useState('')
  const [members, setMembers] = useState<Member[]>([])
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [chatInput, setChatInput] = useState('')
  const [panel, setPanel] = useState<'members' | 'chat' | null>(null)
  const [quality, setQuality] = useState<Quality>('high')
  const [isHost, setIsHost] = useState(join.is_host)
  const [micOn, setMicOn] = useState(true)
  const [camOn, setCamOn] = useState(true)
  const [sharing, setSharing] = useState(false)
  const [raisedHand, setRaisedHand] = useState(false)

  useEffect(() => {
    const room = new Room({
      adaptiveStream: false,
      dynacast: false,
      videoCaptureDefaults: {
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

    const applyQuality = (next: Quality) => {
      qualityRef.current = next
      for (const publication of videoPubsRef.current.values()) {
        publication.setVideoQuality(QUALITY_VALUE[next])
      }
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
        if (topic !== 'chat' || !participant) {
          return
        }
        try {
          const data = JSON.parse(new TextDecoder().decode(payload)) as {
            text?: string
            ts?: number
          }
          if (data.text) {
            setMessages((prev) => [
              ...prev,
              {
                id: `${Date.now()}-${Math.random()}`,
                from: participant.name || participant.identity,
                text: data.text as string,
                ts: data.ts ?? Date.now(),
              },
            ])
          }
        } catch {
          // 忽略非 JSON 数据
        }
      },
    )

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
        upsert(room.localParticipant.identity, {
          name: join.user_id,
          isLocal: true,
          isHost: join.is_host,
          micOn: true,
          camOn: true,
          camera: camera?.track,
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
    }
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
    setMembers((prev) =>
      prev.map((member) =>
        member.identity === room.localParticipant.identity
          ? { ...member, camOn: enabled, camera: camera?.track }
          : member,
      ),
    )
  }

  async function toggleShare() {
    const room = roomRef.current
    if (!room) return
    const enabled = !sharing
    await room.localParticipant.setScreenShareEnabled(enabled)
    const publication = room.localParticipant.getTrackPublication(Track.Source.ScreenShare)
    setSharing(enabled)
    setMembers((prev) =>
      prev.map((member) =>
        member.identity === room.localParticipant.identity
          ? { ...member, screen: enabled ? publication?.track : undefined }
          : member,
      ),
    )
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
    const payload = new TextEncoder().encode(JSON.stringify({ text, ts }))
    await room.localParticipant.publishData(payload, { reliable: true, topic: 'chat' })
    setMessages((prev) => [
      ...prev,
      { id: `${ts}-${Math.random()}`, from: '我', text, ts },
    ])
    setChatInput('')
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

  return (
    <main className="meeting">
      <header className="meeting-top">
        <div>
          会议号 {join.room_num}
          {join.room_name ? ` · ${join.room_name}` : ''}
        </div>
        <div className="meeting-top-right">
          <select value={quality} onChange={(event) => changeQuality(event.target.value as Quality)}>
            {(Object.keys(QUALITY_LABEL) as Quality[]).map((key) => (
              <option key={key} value={key}>
                {QUALITY_LABEL[key]}
              </option>
            ))}
          </select>
          <span>
            {status}
            {isHost ? ' · 主持人' : ''}
          </span>
        </div>
      </header>

      <div className="meeting-body">
        <section className="stage">
          {screenMembers.map((member) => (
            <div className="screen-area" key={`screen-${member.identity}`}>
              <div className="screen-tile">
                {member.screen && <TrackVideo track={member.screen} muted={member.isLocal} />}
                <span className="tile-name">{member.name} 的屏幕共享</span>
              </div>
            </div>
          ))}

          <div className="grid">
            {members.map((member) => (
              <VideoTile key={member.identity} member={member} />
            ))}
          </div>
        </section>

        {panel === 'members' && (
          <aside className="side">
            <h3>成员（{members.length}）</h3>
            {isHost && (
              <button className="secondary" onClick={() => void onMuteAll()} type="button">
                全体静音
              </button>
            )}
            <ul className="member-list">
              {members.map((member) => (
                <li key={member.identity}>
                  <div className="member-main">
                    <span>
                      {member.name}
                      {member.isLocal ? '（我）' : ''}
                      {member.isHost ? ' · 主持人' : ''}
                      {member.handUp ? ' ✋' : ''}
                    </span>
                    <span className="member-flags">
                      {member.micOn ? '🎤' : '🔇'} {member.camOn ? '🎥' : '🚫'}
                    </span>
                  </div>
                  {isHost && !member.isLocal && (
                    <div className="member-actions">
                      <button onClick={() => void onTransfer(member.identity)} type="button">
                        移交
                      </button>
                      <button
                        className="danger"
                        onClick={() => void onRemove(member.identity)}
                        type="button"
                      >
                        移除
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </aside>
        )}

        {panel === 'chat' && (
          <aside className="side chat">
            <h3>聊天</h3>
            <div className="messages">
              {messages.map((message) => (
                <div key={message.id} className="message">
                  <b>{message.from}</b>
                  <span>{message.text}</span>
                </div>
              ))}
            </div>
            <form
              className="chat-form"
              onSubmit={(event) => {
                event.preventDefault()
                void sendChat()
              }}
            >
              <input
                value={chatInput}
                onChange={(event) => setChatInput(event.target.value)}
                placeholder="输入消息"
              />
              <button type="submit">发送</button>
            </form>
          </aside>
        )}
      </div>

      {notice && <div className="toast">{notice}</div>}

      <div>
        {members
          .filter((member) => member.audio)
          .map((member) => (
            <AudioRenderer key={`audio-${member.identity}`} track={member.audio as Track} />
          ))}
      </div>

      <footer className="dock">
        <button onClick={() => void toggleMic()} type="button">
          {micOn ? '静音' : '取消静音'}
        </button>
        <button onClick={() => void toggleCamera()} type="button">
          {camOn ? '关摄像头' : '开摄像头'}
        </button>
        <button onClick={() => void toggleShare()} type="button">
          {sharing ? '停止共享' : '共享屏幕'}
        </button>
        <button onClick={() => void toggleHand()} type="button">
          {raisedHand ? '放下手' : '举手'}
        </button>
        <button
          onClick={() => setPanel((current) => (current === 'members' ? null : 'members'))}
          type="button"
        >
          成员
        </button>
        <button
          onClick={() => setPanel((current) => (current === 'chat' ? null : 'chat'))}
          type="button"
        >
          聊天
        </button>
        <button onClick={leave} type="button">
          离开
        </button>
        {isHost && (
          <button className="danger" onClick={() => void endMeeting()} type="button">
            结束会议
          </button>
        )}
      </footer>
    </main>
  )
}
