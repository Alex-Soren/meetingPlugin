import { useEffect, useState } from 'react'
import { App, Avatar, Button, Input, Modal } from 'antd'
import {
  CalendarOutlined,
  CustomerServiceOutlined,
  RightOutlined,
  SettingOutlined,
  ThunderboltOutlined,
  UserOutlined,
  VideoCameraAddOutlined,
  VideoCameraOutlined,
} from '@ant-design/icons'
import { createRoom, joinRoom } from '../api/client'
import type { JoinInfo } from '../api/client'
import DeviceCheck from '../components/DeviceCheck'
import SettingsModal from '../components/SettingsModal'
import '../styles/JoinMeetingPage.css'

type ModalKey = 'join' | 'create' | 'detect' | 'settings' | null

const WEEKDAYS = '日一二三四五六'

function dateText(now: Date): string {
  return `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日`
}

export default function Home({ onJoin }: { onJoin: (info: JoinInfo) => void }) {
  const { message } = App.useApp()
  const [modal, setModal] = useState<ModalKey>(null)
  const [now, setNow] = useState(() => new Date())

  const [name, setName] = useState('')
  const [creator, setCreator] = useState('alice')
  const [roomNum, setRoomNum] = useState('')
  const [userId, setUserId] = useState('bob')
  const [password, setPassword] = useState('')
  const [quickRoom, setQuickRoom] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  const close = () => setModal(null)

  async function doCreate() {
    setBusy(true)
    try {
      onJoin(await createRoom({ name, creator_id: creator }))
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  async function doJoin() {
    if (!roomNum.trim() || !userId.trim()) {
      message.warning('请填写会议号和用户 ID')
      return
    }
    setBusy(true)
    try {
      onJoin(await joinRoom({ room_num: roomNum.trim(), user_id: userId.trim(), password }))
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  function quickJoin() {
    const value = quickRoom.trim()
    if (!value) {
      message.warning('请输入会议号')
      return
    }
    setRoomNum(value)
    setQuickRoom('')
    setModal('join')
  }

  const actions = [
    {
      key: 'join',
      icon: <VideoCameraAddOutlined />,
      label: '加入会议',
      caption: '凭会议号加入',
      onClick: () => setModal('join'),
    },
    {
      key: 'quick',
      icon: <ThunderboltOutlined />,
      label: '快速会议',
      caption: '立即发起一场会议',
      onClick: () => setModal('create'),
    },
    {
      key: 'detect',
      icon: <CustomerServiceOutlined />,
      label: '设备检测',
      caption: '摄像头 · 麦克风 · 扬声器',
      onClick: () => setModal('detect'),
    },
    {
      key: 'settings',
      icon: <SettingOutlined />,
      label: '设置',
      caption: '设备与音视频效果',
      onClick: () => setModal('settings'),
    },
  ]

  return (
    <div className="home-app">
      <aside className="home-rail lg">
        <Avatar className="rail-avatar" size={40} icon={<UserOutlined />} />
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
          </section>

          <section className="home-right">
            <div className="cal-head">
              <h2 className="home-date">{dateText(now)}</h2>
              <div className="cal-nav home-sub">
                星期{WEEKDAYS[now.getDay()]} ·{' '}
                {String(now.getHours()).padStart(2, '0')}:{String(now.getMinutes()).padStart(2, '0')}
              </div>
            </div>

            <div className="home-list-title">meetingPlugin</div>
            <div className="home-list">
              <div className="home-empty">
                <span className="home-empty-icon">
                  <CalendarOutlined />
                </span>
                <h4 className="home-empty-title">开始一场会议</h4>
                <p className="home-empty-desc">
                  快速发起一场会议，或输入会议号加入。入会前可以先做设备检测。
                </p>
                <div className="home-empty-actions">
                  <Button type="primary" icon={<ThunderboltOutlined />} onClick={() => setModal('create')}>
                    快速会议
                  </Button>
                  <Button icon={<CustomerServiceOutlined />} onClick={() => setModal('detect')}>
                    设备检测
                  </Button>
                </div>
              </div>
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
            <Input value={roomNum} onChange={(event) => setRoomNum(event.target.value)} placeholder="6 位会议号" />
          </label>
          <label>
            我的 ID
            <Input value={userId} onChange={(event) => setUserId(event.target.value)} />
          </label>
          <label>
            会议密码（可选）
            <Input.Password value={password} onChange={(event) => setPassword(event.target.value)} />
          </label>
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
            <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="周会" />
          </label>
          <label>
            主持人 ID
            <Input value={creator} onChange={(event) => setCreator(event.target.value)} />
          </label>
          <Button type="primary" block loading={busy} onClick={() => void doCreate()}>
            创建并入会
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

      <SettingsModal
        open={modal === 'settings'}
        onClose={close}
        onOpenDeviceCheck={() => setModal('detect')}
      />
    </div>
  )
}
