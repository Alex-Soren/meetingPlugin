/** 会中顶栏：会议号/名称 + 布局切换 + 画质 + 连接质量 + 计时 + 本机身份。 */

import { Avatar, Tag } from 'antd'
import type { JoinInfo } from '../api/client'
import { avatarColor, avatarInitial } from '../sdk/profile'
import '../styles/EmceePage.css'

export type MeetingViewMode = 'grid' | 'speaker'
export type Quality = 'high' | 'medium' | 'low'

const QUALITY_LABEL: Record<Quality, string> = {
  high: '1080p',
  medium: '720p',
  low: '360p',
}

const NET_LABEL: Record<string, string> = {
  excellent: '优良',
  good: '良好',
  poor: '较差',
  unknown: '连接中',
}

function formatElapsed(seconds: number): string {
  const value = Math.max(0, Math.floor(seconds))
  const hours = Math.floor(value / 3600)
  const minutes = Math.floor((value % 3600) / 60)
  const rest = value % 60
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`
}

interface Props {
  join: JoinInfo
  isHost: boolean
  status: string
  elapsed: number
  memberCount: number
  maxParticipants: number
  quality: Quality
  onQuality: (value: Quality) => void
  viewMode: MeetingViewMode
  onViewMode: (value: MeetingViewMode) => void
  connectionQuality: string
}

export default function MeetingTopBar({
  join,
  isHost,
  status,
  elapsed,
  memberCount,
  maxParticipants,
  quality,
  onQuality,
  viewMode,
  onViewMode,
  connectionQuality,
}: Props) {
  const displayName = join.user_name || join.user_id

  return (
    <div className="topbar glass-regular">
      <span className="live" />
      <span className="num">{join.room_num || '—'}</span>
      <span className="topic">· {join.room_name || '会议'}</span>
      <span className="mp-topbar-meta">
        {formatElapsed(elapsed)} · 成员 {memberCount}
        {maxParticipants > 0 ? ` / ${maxParticipants}` : ''}
      </span>
      <span className="spacer" />
      <div className="layout-switch">
        <button
          type="button"
          className={'ls-btn' + (viewMode === 'grid' ? ' active' : '')}
          onClick={() => onViewMode('grid')}
          aria-label="宫格布局"
        >
          宫格
        </button>
        <button
          type="button"
          className={'ls-btn' + (viewMode === 'speaker' ? ' active' : '')}
          onClick={() => onViewMode('speaker')}
          aria-label="演讲者布局"
        >
          演讲者
        </button>
      </div>
      <select
        className="mp-quality"
        value={quality}
        onChange={(event) => onQuality(event.target.value as Quality)}
        aria-label="订阅画质"
      >
        {(Object.keys(QUALITY_LABEL) as Quality[]).map((key) => (
          <option key={key} value={key}>
            {QUALITY_LABEL[key]}
          </option>
        ))}
      </select>
      <span className="net">{NET_LABEL[connectionQuality] || status}</span>
      <span className="mp-profile-chip" title={`${displayName} · ${join.user_id}`}>
        <Avatar size={24} style={{ background: avatarColor(join.identity) }}>
          {avatarInitial(displayName, join.user_id)}
        </Avatar>
        <span className="mp-profile-name">{displayName}</span>
        <span className="mp-profile-id">@{join.user_id}</span>
        {isHost && <Tag color="orange">主持人</Tag>}
      </span>
    </div>
  )
}
