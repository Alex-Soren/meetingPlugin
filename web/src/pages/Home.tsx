import { useState } from 'react'
import type { FormEvent } from 'react'
import { createRoom, getHealth, joinRoom } from '../api/client'
import type { JoinInfo } from '../api/client'

export default function Home({ onJoin }: { onJoin: (info: JoinInfo) => void }) {
  const [name, setName] = useState('')
  const [creator, setCreator] = useState('alice')
  const [roomNum, setRoomNum] = useState('')
  const [userId, setUserId] = useState('bob')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [health, setHealth] = useState('')

  async function run(action: () => Promise<JoinInfo>) {
    setBusy(true)
    setError('')
    try {
      onJoin(await action())
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  async function onCreate(event: FormEvent) {
    event.preventDefault()
    await run(() => createRoom({ name, creator_id: creator }))
  }

  async function onJoinRoom(event: FormEvent) {
    event.preventDefault()
    await run(() => joinRoom({ room_num: roomNum, user_id: userId, password }))
  }

  async function checkHealth() {
    try {
      const info = await getHealth()
      setHealth(`${info.service} ${info.version} · ${info.status}`)
    } catch (err) {
      setHealth(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <main className="page">
      <h1>meetingPlugin</h1>
      <p className="subtitle">纯会议系统 · 实时音视频 · 官方 LiveKit</p>

      {error && <div className="card error">{error}</div>}

      <section className="card">
        <h2>创建会议</h2>
        <form onSubmit={onCreate} className="form">
          <label>
            会议名称
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="周会" />
          </label>
          <label>
            主持人 ID
            <input value={creator} onChange={(e) => setCreator(e.target.value)} required />
          </label>
          <button className="primary" disabled={busy} type="submit">
            创建并入会
          </button>
        </form>
      </section>

      <section className="card">
        <h2>加入会议</h2>
        <form onSubmit={onJoinRoom} className="form">
          <label>
            会议号
            <input
              value={roomNum}
              onChange={(e) => setRoomNum(e.target.value)}
              placeholder="6 位会议号"
              required
            />
          </label>
          <label>
            我的 ID
            <input value={userId} onChange={(e) => setUserId(e.target.value)} required />
          </label>
          <label>
            会议密码（可选）
            <input value={password} onChange={(e) => setPassword(e.target.value)} type="password" />
          </label>
          <button className="primary" disabled={busy} type="submit">
            加入
          </button>
        </form>
      </section>

      <section className="card muted">
        <button className="secondary" onClick={checkHealth} type="button">
          检查 MCS 健康
        </button>
        {health && <span className="health">{health}</span>}
      </section>
    </main>
  )
}
