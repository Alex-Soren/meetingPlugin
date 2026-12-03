import type { HealthInfo } from '../api/client'

interface Props {
  health: HealthInfo | null
  error: string
}

export default function StatusCard({ health, error }: Props) {
  if (error) {
    return <div className="card error">MCS 不可达：{error}</div>
  }
  if (!health) {
    return <div className="card muted">尚未检查</div>
  }
  return (
    <div className="card ok">
      {health.service} · {health.version} · {health.status}
    </div>
  )
}
