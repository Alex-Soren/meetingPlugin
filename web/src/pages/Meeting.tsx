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
  Participant,
  RemoteParticipant,
  RemoteTrack,
  RemoteTrackPublication,
} from 'livekit-client'
import { closeRoom } from '../api/client'
import type { JoinInfo } from '../api/client'

interface Tile {
  identity: string
  name: string
  isLocal: boolean
  isHost: boolean
  video?: Track
  audio?: Track
}

function VideoTile({ tile }: { tile: Tile }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [stats, setStats] = useState('')

  useEffect(() => {
    const element = videoRef.current
    if (!element || !tile.video) {
      return
    }
    tile.video.attach(element)
    return () => {
      tile.video?.detach(element)
    }
  }, [tile.video])

  useEffect(() => {
    const track = tile.video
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
  }, [tile.video])

  return (
    <div className="tile">
      <video ref={videoRef} autoPlay playsInline muted={tile.isLocal} />
      {stats && <span className="tile-stats">{stats}</span>}
      <span className="tile-name">
        {tile.name}
        {tile.isHost ? ' · 主持人' : ''}
      </span>
    </div>
  )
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
  const roomRef = useRef<Room | null>(null)
  const [status, setStatus] = useState('连接中…')
  const [tiles, setTiles] = useState<Tile[]>([])
  const [isHost, setIsHost] = useState(join.is_host)
  const [micOn, setMicOn] = useState(true)
  const [camOn, setCamOn] = useState(true)
  const [sharing, setSharing] = useState(false)

  useEffect(() => {
    const room = new Room({
      // 本地/小会优先清晰度：不做自适应降档，订阅端强制 HIGH 层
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

    const upsert = (identity: string, patch: Partial<Tile>) => {
      setTiles((prev) => {
        const index = prev.findIndex((tile) => tile.identity === identity)
        if (index === -1) {
          return [...prev, { identity, name: identity, isLocal: false, isHost: false, ...patch }]
        }
        const next = [...prev]
        next[index] = { ...next[index], ...patch }
        return next
      })
    }

    room.on(
      RoomEvent.TrackSubscribed,
      (track: RemoteTrack, publication: RemoteTrackPublication, participant: RemoteParticipant) => {
        if (track.kind === Track.Kind.Video) {
          publication.setVideoQuality(VideoQuality.HIGH)
        }
        upsert(participant.identity, {
          name: participant.name || participant.identity,
          isHost: participant.attributes?.isHost === 'true',
          ...(track.kind === Track.Kind.Video ? { video: track } : { audio: track }),
        })
      },
    )

    room.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
      setTiles((prev) =>
        prev.map((tile) => {
          if (tile.video === track) {
            return { ...tile, video: undefined }
          }
          if (tile.audio === track) {
            return { ...tile, audio: undefined }
          }
          return tile
        }),
      )
      track.detach()
    })

    room.on(RoomEvent.ParticipantDisconnected, (participant: RemoteParticipant) => {
      setTiles((prev) => prev.filter((tile) => tile.identity !== participant.identity))
    })

    room.on(
      RoomEvent.ParticipantAttributesChanged,
      (_changed: Record<string, string>, participant: Participant) => {
        const host = participant.attributes?.isHost === 'true'
        upsert(participant.identity, { isHost: host })
        if (participant.identity === room.localParticipant.identity) {
          setIsHost(host)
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
          video: camera?.track,
        })
      } catch (err) {
        setStatus(`连接失败：${err instanceof Error ? err.message : String(err)}`)
      }
    })()

    return () => {
      room.disconnect()
      roomRef.current = null
    }
  }, [join])

  async function toggleMic() {
    const room = roomRef.current
    if (!room) return
    await room.localParticipant.setMicrophoneEnabled(!micOn)
    setMicOn(!micOn)
  }

  async function toggleCamera() {
    const room = roomRef.current
    if (!room) return
    await room.localParticipant.setCameraEnabled(!camOn)
    setCamOn(!camOn)
  }

  async function toggleShare() {
    const room = roomRef.current
    if (!room) return
    await room.localParticipant.setScreenShareEnabled(!sharing)
    setSharing(!sharing)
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

  return (
    <main className="meeting">
      <header className="meeting-top">
        <div>
          会议号 {join.room_num}
          {join.room_name ? ` · ${join.room_name}` : ''}
        </div>
        <div>
          {status}
          {isHost ? ' · 主持人' : ''}
        </div>
      </header>

      <section className="grid">
        {tiles.map((tile) => (
          <VideoTile key={tile.identity} tile={tile} />
        ))}
      </section>

      <div>
        {tiles
          .filter((tile) => tile.audio)
          .map((tile) => (
            <AudioRenderer key={tile.identity} track={tile.audio as Track} />
          ))}
      </div>

      <footer className="dock">
        <button onClick={toggleMic} type="button">
          {micOn ? '静音' : '取消静音'}
        </button>
        <button onClick={toggleCamera} type="button">
          {camOn ? '关摄像头' : '开摄像头'}
        </button>
        <button onClick={toggleShare} type="button">
          {sharing ? '停止共享' : '共享屏幕'}
        </button>
        <button onClick={leave} type="button">
          离开
        </button>
        {isHost && (
          <button className="danger" onClick={endMeeting} type="button">
            结束会议
          </button>
        )}
      </footer>
    </main>
  )
}
