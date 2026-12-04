/** 会中视频瓦片：彩色首字头像、名称条、发言高亮、主持人标签、画中画。 */

import { memo, useEffect, useRef, useState, type RefObject } from 'react'
import { Avatar, Tag, Tooltip } from 'antd'
import { AudioFilled, AudioMutedOutlined } from '@ant-design/icons'
import type { Track } from 'livekit-client'
import { avatarColor, avatarInitial } from '../sdk/profile'
import type { MeetingMember } from '../sdk/meeting'
import '../styles/VideoTile.css'

const PipSupported =
  typeof HTMLVideoElement !== 'undefined' && 'requestPictureInPicture' in HTMLVideoElement.prototype

function TrackVideo({
  track,
  muted,
  id,
  videoRef,
}: {
  track: Track
  muted: boolean
  id: string
  videoRef: RefObject<HTMLVideoElement>
}) {
  useEffect(() => {
    const element = videoRef.current
    if (!element) return
    track.attach(element)
    return () => {
      track.detach(element)
    }
  }, [track, videoRef])

  return <video id={id} ref={videoRef} className="vtile-video" autoPlay playsInline muted={muted} />
}

interface Props {
  member: MeetingMember
  showNameTag: boolean
}

function VideoTile({ member, showNameTag }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [pipActive, setPipActive] = useState(false)
  const showVideo = Boolean(member.camera && member.camOn)
  const displayName = member.name || member.userId || member.identity
  const tag = member.isHost ? '主持人' : ''

  useEffect(() => {
    const element = videoRef.current
    if (!element || !PipSupported) return
    const onEnter = () => setPipActive(true)
    const onLeave = () => setPipActive(false)
    element.addEventListener('enterpictureinpicture', onEnter)
    element.addEventListener('leavepictureinpicture', onLeave)
    return () => {
      element.removeEventListener('enterpictureinpicture', onEnter)
      element.removeEventListener('leavepictureinpicture', onLeave)
    }
  }, [showVideo])

  async function togglePip() {
    const element = videoRef.current
    if (!element || !PipSupported) return
    try {
      if (document.pictureInPictureElement === element) {
        await document.exitPictureInPicture()
      } else {
        if (document.pictureInPictureElement) await document.exitPictureInPicture()
        await element.requestPictureInPicture()
      }
    } catch {
      // 浏览器不支持或用户取消时保持原状
    }
  }

  const nameNode = (
    <>
      {member.micOn ? (
        <AudioFilled className="vtile-mic" />
      ) : (
        <AudioMutedOutlined className="vtile-mic muted" />
      )}
      <span className="vtile-nm">
        {displayName}
        {member.isLocal && <span className="vtile-self">（我）</span>}
      </span>
      {tag && (
        <Tag className="vtile-tag" color="orange">
          {tag}
        </Tag>
      )}
      {member.handUp && <span title="举手">✋</span>}
    </>
  )

  return (
    <div className={`vtile${member.speaking ? ' vtile-speaking' : ''}`}>
      {member.camera && (
        <TrackVideo
          id={`video-${member.identity}`}
          track={member.camera}
          muted={member.isLocal}
          videoRef={videoRef}
        />
      )}

      {!showVideo && (
        <div className="vtile-idle">
          <Avatar
            className="vtile-avatar"
            style={{ background: avatarColor(member.identity) }}
          >
            {avatarInitial(displayName, member.userId)}
          </Avatar>
          {showNameTag && <div className="vtile-idle-name">{nameNode}</div>}
        </div>
      )}

      {showVideo && showNameTag && <div className="vtile-namebar">{nameNode}</div>}

      {showVideo && PipSupported && (
        <div className={'vtile-pip' + (pipActive ? ' active' : '')}>
          <Tooltip title={pipActive ? '退出画中画' : '画中画'}>
            <button
              type="button"
              className="vtile-pip-btn"
              onClick={() => void togglePip()}
              aria-label={pipActive ? '退出画中画' : '进入画中画'}
            >
              {pipActive ? '退出' : '画中画'}
            </button>
          </Tooltip>
        </div>
      )}
    </div>
  )
}

export default memo(VideoTile)
