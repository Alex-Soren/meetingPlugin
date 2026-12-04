import { useEffect, useState } from 'react'
import { Alert, App, Avatar, Button, Input, InputNumber, Modal, Popconfirm, Switch, Tooltip } from 'antd'
import {
  CalendarOutlined,
  CloseOutlined,
  CustomerServiceOutlined,
  EditOutlined,
  LeftOutlined,
  ReloadOutlined,
  RightOutlined,
  SettingOutlined,
  ThunderboltOutlined,
  VideoCameraAddOutlined,
  VideoCameraOutlined,
} from '@ant-design/icons'
import {
  cancelScheduledRoom,
  createRoom,
  getHostToken,
  joinRoom,
  listRooms,
  saveHostToken,
  scheduleRoom,
  updateScheduledRoom,
} from '../api/client'
import type { JoinInfo, RoomInfo } from '../api/client'
import DeviceCheck from '../components/DeviceCheck'
import MiniMonth, { type DayMark } from '../components/MiniMonth'
import SettingsModal from '../components/SettingsModal'
import SummaryPanel from '../components/SummaryPanel'
import {
  avatarColor,
  avatarInitial,
  isValidProfileId,
  loadProfile,
  saveProfile,
  type LocalProfile,
} from '../sdk/profile'
import '../styles/JoinMeetingPage.css'

type ModalKey = 'join' | 'create' | 'schedule' | 'edit' | 'detect' | 'settings' | null

const WEEKDAYS = '日一二三四五六'

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function dateText(date: Date): string {
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`
}

function localInputValue(offsetMinutes = 60): string {
  const date = new Date(Date.now() + offsetMinutes * 60_000)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function toLocalInput(value?: string | null): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function formatTime(value?: string | null): string {
  if (!value) return '--:--'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '--:--'
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function formatDuration(seconds: number): string {
  if (seconds <= 0) return ''
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes} 分钟`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest > 0 ? `${hours} 小时 ${rest} 分钟` : `${hours} 小时`
}

function roomStart(room: RoomInfo): Date | null {
  const value = room.scheduled_start || room.actual_start || room.created_at
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

function durationSeconds(room: RoomInfo): number {
  const start = room.actual_start || room.scheduled_start
  const end = room.actual_end || room.scheduled_end
  if (!start || !end) return 0
  const startMs = new Date(start).getTime()
  const endMs = new Date(end).getTime()
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) return 0
  return Math.round((endMs - startMs) / 1000)
}

function statusLabel(status: number): string {
  if (status === 0) return '未开始'
  if (status === 1) return '进行中'
  return '已结束'
}

export default function Home({ onJoin }: { onJoin: (info: JoinInfo) => void }) {
  const { message } = App.useApp()
  const [modal, setModal] = useState<ModalKey>(null)
  const [now, setNow] = useState(() => new Date())
  const [profile, setProfile] = useState<LocalProfile>(() => loadProfile())
  const [selected, setSelected] = useState(() => new Date())

  const [rooms, setRooms] = useState<RoomInfo[]>([])
  const [summaryRoom, setSummaryRoom] = useState<RoomInfo | null>(null)
  const [loadError, setLoadError] = useState('')

  const [joinRoomNum, setJoinRoomNum] = useState('')
  const [nickname, setNickname] = useState(profile.name)
  const [userId, setUserId] = useState(profile.id)
  const [joinPassword, setJoinPassword] = useState('')

  const [meetingName, setMeetingName] = useState('')
  const [meetingPassword, setMeetingPassword] = useState('')
  const [maxParticipants, setMaxParticipants] = useState(10)
  const [allowJoinBeforeHost, setAllowJoinBeforeHost] = useState(true)

  const [scheduleName, setScheduleName] = useState('')
  const [scheduleStart, setScheduleStart] = useState(() => localInputValue(60))
  const [scheduleEnd, setScheduleEnd] = useState('')
  const [schedulePassword, setSchedulePassword] = useState('')

  const [editTarget, setEditTarget] = useState<RoomInfo | null>(null)
  const [editName, setEditName] = useState('')
  const [editStart, setEditStart] = useState('')
  const [editEnd, setEditEnd] = useState('')

  const [quickRoom, setQuickRoom] = useState('')
  const [busy, setBusy] = useState(false)

  async function loadRooms() {
    try {
      setRooms(await listRooms('', true))
      setLoadError('')
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err))
    }
  }

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000)
    void loadRooms()
    return () => window.clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    setNickname(profile.name)
    setUserId(profile.id)
  }, [profile])

  function openJoin(roomNum = '') {
    setJoinRoomNum(roomNum)
    setNickname(profile.name)
    setUserId(profile.id)
    setJoinPassword('')
    setModal('join')
  }

  function persistProfile() {
    const next = saveProfile({ id: profile.id, name: nickname })
    setProfile(next)
    return next
  }

  const close = () => setModal(null)

  async function doCreate() {
    if (!meetingName.trim()) {
      message.warning('请输入会议名称')
      return
    }
    if (!nickname.trim()) {
      message.warning('请输入你的昵称')
      return
    }
    setBusy(true)
    try {
      const saved = persistProfile()
      const info = await createRoom({
        name: meetingName.trim(),
        creator_id: saved.id,
        creator_name: saved.name,
        password: meetingPassword,
        max_participants: maxParticipants,
        allow_join_before_host: allowJoinBeforeHost,
      })
      // 本地保存主持凭证，之后同一浏览器重新入会仍可恢复主持人身份。
      saveHostToken(info.room_num, info.host_token)
      onJoin(info)
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  async function doJoin() {
    if (!joinRoomNum.trim() || !userId.trim()) {
      message.warning('请填写会议号和用户 ID')
      return
    }
    if (!nickname.trim()) {
      message.warning('请输入你的昵称')
      return
    }
    setBusy(true)
    try {
      const saved = persistProfile()
      const identity = isValidProfileId(userId) ? userId.trim() : saved.id
      onJoin(
        await joinRoom({
          room_num: joinRoomNum.trim(),
          user_id: identity,
          user_name: saved.name,
          password: joinPassword,
          host_token: getHostToken(joinRoomNum.trim()),
        }),
      )
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  async function doSchedule() {
    if (!scheduleName.trim()) {
      message.warning('请输入会议名称')
      return
    }
    if (!nickname.trim()) {
      message.warning('请输入你的昵称')
      return
    }
    if (!scheduleStart) {
      message.warning('请选择开始时间')
      return
    }
    const start = new Date(scheduleStart)
    const end = scheduleEnd ? new Date(scheduleEnd) : null
    if (end && end.getTime() <= start.getTime()) {
      message.warning('结束时间需晚于开始时间')
      return
    }
    setBusy(true)
    try {
      const saved = persistProfile()
      const info = await scheduleRoom({
        name: scheduleName.trim(),
        creator_id: saved.id,
        creator_name: saved.name,
        scheduled_start: start.toISOString(),
        scheduled_end: end ? end.toISOString() : null,
        password: schedulePassword,
        max_participants: maxParticipants,
        allow_join_before_host: allowJoinBeforeHost,
      })
      saveHostToken(info.room_num, info.host_token)
      message.success('已预定会议')
      setScheduleName('')
      setSchedulePassword('')
      setModal(null)
      await loadRooms()
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  function openEdit(room: RoomInfo) {
    setEditTarget(room)
    setEditName(room.name)
    setEditStart(toLocalInput(room.scheduled_start || room.actual_start))
    setEditEnd(toLocalInput(room.scheduled_end))
    setModal('edit')
  }

  async function doEdit() {
    if (!editTarget) return
    if (!editName.trim() || !editStart) {
      message.warning('请填写会议名称和开始时间')
      return
    }
    setBusy(true)
    try {
      await updateScheduledRoom({
        room_num: editTarget.room_num,
        user_id: profile.id,
        name: editName.trim(),
        scheduled_start: new Date(editStart).toISOString(),
        scheduled_end: editEnd ? new Date(editEnd).toISOString() : null,
      })
      message.success('预约已更新')
      setModal(null)
      setEditTarget(null)
      await loadRooms()
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  async function cancelRoom(target: string) {
    try {
      await cancelScheduledRoom(target, profile.id)
      message.success('已取消预约')
      await loadRooms()
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err))
    }
  }

  function quickJoin() {
    const value = quickRoom.trim()
    if (!value) {
      message.warning('请输入会议号')
      return
    }
    setQuickRoom('')
    openJoin(value)
  }

  const selectedRooms = rooms
    .filter((room) => {
      const start = roomStart(room)
      return start !== null && sameDay(start, selected)
    })
    .sort((a, b) => (roomStart(b)?.getTime() ?? 0) - (roomStart(a)?.getTime() ?? 0))

  function markOf(date: Date): DayMark {
    const dayRooms = rooms.filter((room) => {
      const start = roomStart(room)
      return start !== null && sameDay(start, date)
    })
    if (dayRooms.length === 0) return null
    return dayRooms.some((room) => room.status !== 2) ? 'live' : 'past'
  }

  function shiftDay(offset: number) {
    setSelected((current) => {
      const next = new Date(current)
      next.setDate(next.getDate() + offset)
      return next
    })
  }

  const actions = [
    {
      key: 'join',
      icon: <VideoCameraAddOutlined />,
      label: '加入会议',
      caption: '凭会议号加入',
      onClick: () => openJoin(),
    },
    {
      key: 'quick',
      icon: <ThunderboltOutlined />,
      label: '快速会议',
      caption: '立即发起一场会议',
      onClick: () => {
        setMeetingName('')
        setMeetingPassword('')
        setModal('create')
      },
    },
    {
      key: 'schedule',
      icon: <CalendarOutlined />,
      label: '预定会议',
      caption: '安排一场未来的会议',
      onClick: () => {
        setScheduleName('')
        setSchedulePassword('')
        setScheduleStart(localInputValue(60))
        setScheduleEnd('')
        setModal('schedule')
      },
    },
    {
      key: 'detect',
      icon: <CustomerServiceOutlined />,
      label: '设备检测',
      caption: '摄像头 · 麦克风 · 扬声器',
      onClick: () => setModal('detect'),
    },
  ]

  return (
    <div className="home-app">
      <aside className="home-rail lg">
        <Tooltip title={`${profile.name || '未设置昵称'} · ${profile.id}`}>
          <Avatar
            className="rail-avatar"
            size={40}
            style={{ background: avatarColor(profile.id), cursor: 'pointer' }}
            onClick={() => setModal('settings')}
          >
            {avatarInitial(profile.name, profile.id)}
          </Avatar>
        </Tooltip>
        <div className="rail-item active">
          <VideoCameraOutlined />
          <span>会议</span>
        </div>
        <div className="rail-spacer" />
        <div className="rail-item" onClick={() => setModal('detect')}>
          <CustomerServiceOutlined />
          <span>检测</span>
        </div>
        <div className="rail-item" onClick={() => setModal('settings')}>
          <SettingOutlined />
          <span>设置</span>
        </div>
      </aside>

      <main className="home-window lg">
        <div className="home-main">
          <section className="home-side">
            <div className="home-actions">
              {actions.map((action) => (
                <button key={action.key} type="button" className="action-card" onClick={action.onClick}>
                  <span className="action-icon">{action.icon}</span>
                  <span className="action-text">
                    <span className="action-label">{action.label}</span>
                    <span className="action-caption">{action.caption}</span>
                  </span>
                  <RightOutlined className="action-chev" />
                </button>
              ))}
            </div>
            <div className="home-month">
              <MiniMonth selected={selected} markOf={markOf} onPick={setSelected} />
            </div>
          </section>

          <section className="home-right">
            <div className="cal-head">
              <h2 className="home-date">{dateText(selected)}</h2>
              <div className="cal-nav">
                <Tooltip title="刷新会议列表">
                  <Button type="text" size="small" icon={<ReloadOutlined />} onClick={() => void loadRooms()} aria-label="刷新" />
                </Tooltip>
                <Button type="text" size="small" icon={<LeftOutlined />} onClick={() => shiftDay(-1)} aria-label="前一天" />
                <Button
                  type="text"
                  size="small"
                  className="cal-today"
                  onClick={() => setSelected(new Date())}
                  disabled={sameDay(selected, now)}
                >
                  今天
                </Button>
                <Button type="text" size="small" icon={<RightOutlined />} onClick={() => shiftDay(1)} aria-label="后一天" />
              </div>
              <div className="cal-nav home-sub">
                星期{WEEKDAYS[selected.getDay()]} · {pad(now.getHours())}:{pad(now.getMinutes())}
              </div>
            </div>

            {loadError && (
              <Alert
                type="error"
                showIcon
                message="会议列表加载失败"
                description={loadError}
                action={
                  <Button size="small" onClick={() => void loadRooms()}>
                    重试
                  </Button>
                }
              />
            )}

            <div className="home-list-title">
              当日会议
              {selectedRooms.length > 0 && <span className="home-list-count">{selectedRooms.length}</span>}
            </div>
            <div className="home-list">
              {selectedRooms.length > 0 ? (
                selectedRooms.map((room) => {
                  const ended = room.status === 2
                  const running = room.status === 1
                  const mine = room.creator_id === profile.id
                  const duration = durationSeconds(room)
                  const extras: string[] = []
                  if (ended && duration > 0) extras.push(`时长 ${formatDuration(duration)}`)
                  if (room.status === 0) extras.push(mine ? '我预约的' : room.creator_name ? `${room.creator_name} 预约` : '预约会议')
                  if (room.status === 0 && room.has_password) extras.push('有密码')
                  return (
                    <div key={room.room_num} className={`meet-row${ended ? ' is-ended' : ''}`}>
                      <div className="meet-time">{formatTime(room.scheduled_start || room.actual_start)}</div>
                      <div className="meet-info">
                        <span className="meet-name" title={room.name}>
                          {room.name || '未命名会议'}
                        </span>
                        <span className="meet-meta">
                          {room.room_num}
                          {extras.length > 0 && ` · ${extras.join(' · ')}`}
                        </span>
                      </div>
                      <div className="meet-tail">
                        <span className={`meet-state${running ? ' is-running' : ''}${ended ? ' is-ended' : ''}`}>
                          {statusLabel(room.status)}
                        </span>
                        {!ended && (
                          <Button size="small" onClick={() => openJoin(room.room_num)}>
                            加入
                          </Button>
                        )}
                        {ended && room.has_summary && (
                          <Button size="small" onClick={() => setSummaryRoom(room)}>
                            纪要
                          </Button>
                        )}
                        {mine && room.status === 0 && (
                          <>
                            <Tooltip title="修改预约">
                              <Button
                                size="small"
                                type="text"
                                icon={<EditOutlined />}
                                onClick={() => openEdit(room)}
                                aria-label="修改预约"
                              />
                            </Tooltip>
                            <Popconfirm
                              title="取消预约"
                              description="取消后该会议将不再出现在列表中。"
                              okText="取消预约"
                              cancelText="返回"
                              okButtonProps={{ danger: true }}
                              onConfirm={() => void cancelRoom(room.room_num)}
                            >
                              <Tooltip title="取消预约">
                                <Button size="small" type="text" danger icon={<CloseOutlined />} aria-label="取消预约" />
                              </Tooltip>
                            </Popconfirm>
                          </>
                        )}
                      </div>
                    </div>
                  )
                })
              ) : (
                <div className="home-empty">
                  <span className="home-empty-icon">
                    <CalendarOutlined />
                  </span>
                  <h4 className="home-empty-title">这一天还没有会议</h4>
                  <p className="home-empty-desc">
                    快速发起一场会议，预定未来会议，或输入会议号加入。入会前可以先做设备检测。
                  </p>
                  <div className="home-empty-actions">
                    <Button type="primary" icon={<ThunderboltOutlined />} onClick={() => setModal('create')}>
                      快速会议
                    </Button>
                    <Button icon={<CalendarOutlined />} onClick={() => setModal('schedule')}>
                      预定会议
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>

        <div className="home-quickbar">
          <Input
            className="quick-input"
            size="large"
            placeholder="输入会议号，回车快速加入"
            value={quickRoom}
            onChange={(event) => setQuickRoom(event.target.value)}
            onPressEnter={quickJoin}
          />
          <Button type="primary" size="large" className="quick-go" onClick={quickJoin}>
            加入
          </Button>
        </div>
      </main>

      <Modal
        title="加入会议"
        open={modal === 'join'}
        onCancel={close}
        footer={null}
        width={520}
        className="lg-modal glass-modal"
        centered
        destroyOnClose
      >
        <div className="mp-form">
          <label>
            会议号
            <Input
              value={joinRoomNum}
              onChange={(event) => setJoinRoomNum(event.target.value)}
              placeholder="例如 850215"
              autoFocus
            />
          </label>
          <label>
            你的昵称
            <Input
              value={nickname}
              maxLength={20}
              onChange={(event) => setNickname(event.target.value)}
              placeholder="入会后显示的名字"
            />
          </label>
          <label>
            会议密码（可选）
            <Input.Password
              value={joinPassword}
              onChange={(event) => setJoinPassword(event.target.value)}
              placeholder="留空表示无密码"
            />
          </label>
          <details className="mp-advanced">
            <summary>高级选项</summary>
            <label>
              本机身份 ID
              <Input value={userId} maxLength={64} onChange={(event) => setUserId(event.target.value)} />
              <span className="mp-form-hint">用于识别主持人身份；一般保持默认。</span>
            </label>
          </details>
          <Button type="primary" block loading={busy} onClick={() => void doJoin()}>
            加入
          </Button>
        </div>
      </Modal>

      <Modal
        title="快速会议"
        open={modal === 'create'}
        onCancel={close}
        footer={null}
        width={520}
        className="lg-modal glass-modal"
        centered
        destroyOnClose
      >
        <div className="mp-form">
          <label>
            会议名称
            <Input
              value={meetingName}
              maxLength={40}
              onChange={(event) => setMeetingName(event.target.value)}
              placeholder="例如 产品周会"
              autoFocus
            />
          </label>
          <label>
            你的昵称
            <Input value={nickname} maxLength={20} onChange={(event) => setNickname(event.target.value)} placeholder="入会后显示的名字" />
          </label>
          <label>
            会议密码（可选）
            <Input.Password
              value={meetingPassword}
              onChange={(event) => setMeetingPassword(event.target.value)}
              placeholder="留空表示无需密码"
            />
          </label>
          <details className="mp-advanced">
            <summary>高级选项</summary>
            <label>
              人数上限
              <InputNumber min={2} max={200} value={maxParticipants} onChange={(value) => setMaxParticipants(value ?? 10)} />
            </label>
            <label className="mp-form-switch">
              允许在主持人之前加入
              <Switch checked={allowJoinBeforeHost} onChange={setAllowJoinBeforeHost} />
            </label>
          </details>
          <Button type="primary" block loading={busy} onClick={() => void doCreate()}>
            创建并入会
          </Button>
        </div>
      </Modal>

      <Modal
        title="预定会议"
        open={modal === 'schedule'}
        onCancel={close}
        footer={null}
        width={560}
        className="lg-modal glass-modal"
        centered
        destroyOnClose
      >
        <div className="mp-form">
          <label>
            会议名称
            <Input value={scheduleName} maxLength={40} onChange={(event) => setScheduleName(event.target.value)} placeholder="例如 项目周会" />
          </label>
          <label>
            你的昵称
            <Input value={nickname} maxLength={20} onChange={(event) => setNickname(event.target.value)} placeholder="入会后显示的名字" />
          </label>
          <label>
            开始时间
            <Input type="datetime-local" value={scheduleStart} onChange={(event) => setScheduleStart(event.target.value)} />
          </label>
          <label>
            结束时间（可选）
            <Input type="datetime-local" value={scheduleEnd} onChange={(event) => setScheduleEnd(event.target.value)} />
          </label>
          <details className="mp-advanced">
            <summary>高级选项</summary>
            <label>
              会议密码（可选）
              <Input.Password
                value={schedulePassword}
                onChange={(event) => setSchedulePassword(event.target.value)}
                placeholder="留空表示无需密码"
              />
            </label>
            <label>
              人数上限
              <InputNumber min={2} max={200} value={maxParticipants} onChange={(value) => setMaxParticipants(value ?? 10)} />
            </label>
            <label className="mp-form-switch">
              允许在主持人之前加入
              <Switch checked={allowJoinBeforeHost} onChange={setAllowJoinBeforeHost} />
            </label>
          </details>
          <Button type="primary" block loading={busy} onClick={() => void doSchedule()}>
            预定
          </Button>
        </div>
      </Modal>

      <Modal
        title={`修改预约 · ${editTarget?.room_num ?? ''}`}
        open={modal === 'edit'}
        onCancel={close}
        footer={null}
        width={520}
        className="lg-modal glass-modal"
        centered
        destroyOnClose
      >
        <div className="mp-form">
          <label>
            会议名称
            <Input value={editName} maxLength={40} onChange={(event) => setEditName(event.target.value)} />
          </label>
          <label>
            开始时间
            <Input type="datetime-local" value={editStart} onChange={(event) => setEditStart(event.target.value)} />
          </label>
          <label>
            结束时间（可选）
            <Input type="datetime-local" value={editEnd} onChange={(event) => setEditEnd(event.target.value)} />
          </label>
          <Button type="primary" block loading={busy} onClick={() => void doEdit()}>
            保存
          </Button>
        </div>
      </Modal>

      <Modal
        title="设备检测"
        open={modal === 'detect'}
        onCancel={close}
        footer={null}
        width={720}
        className="lg-modal glass-modal"
        centered
        destroyOnClose
      >
        <DeviceCheck />
      </Modal>

      <SummaryPanel
        open={summaryRoom !== null}
        roomNum={summaryRoom?.room_num ?? ''}
        userId={profile.id}
        mode="public"
        onClose={() => setSummaryRoom(null)}
      />

      <SettingsModal
        open={modal === 'settings'}
        onClose={close}
        onOpenDeviceCheck={() => setModal('detect')}
        onProfileChange={setProfile}
      />
    </div>
  )
}
