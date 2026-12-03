import { useState } from 'react'
import StatusCard from '../components/StatusCard'
import { getHealth } from '../api/client'
import type { HealthInfo } from '../api/client'

export default function Home() {
  const [health, setHealth] = useState<HealthInfo | null>(null)
  const [error, setError] = useState<string>('')

  async function check() {
    setError('')
    try {
      setHealth(await getHealth())
    } catch (err) {
      setHealth(null)
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <main className="page">
      <h1>meetingPlugin</h1>
      <p className="subtitle">纯会议系统 · 官方 LiveKit · 字幕与纪要</p>
      <StatusCard health={health} error={error} />
      <button className="primary" onClick={check}>
        检查 MCS 健康
      </button>
    </main>
  )
}
