import { useState } from 'react'
import { App as AntApp, ConfigProvider } from 'antd'
import { antdTheme } from './theme/tokens'
import Home from './pages/Home'
import Meeting from './pages/Meeting'
import type { JoinInfo } from './api/client'

export default function App() {
  const [session, setSession] = useState<JoinInfo | null>(null)

  return (
    <ConfigProvider theme={antdTheme}>
      <AntApp>
        <div className="container glass-app">
          {session ? (
            <Meeting join={session} onLeave={() => setSession(null)} />
          ) : (
            <Home onJoin={setSession} />
          )}
        </div>
      </AntApp>
    </ConfigProvider>
  )
}
