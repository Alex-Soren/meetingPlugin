import { useState } from 'react'
import Home from './pages/Home'
import Meeting from './pages/Meeting'
import type { JoinInfo } from './api/client'

export default function App() {
  const [session, setSession] = useState<JoinInfo | null>(null)

  if (session) {
    return <Meeting join={session} onLeave={() => setSession(null)} />
  }
  return <Home onJoin={setSession} />
}
