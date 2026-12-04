import { useState } from 'react'
import { App as AntApp, ConfigProvider } from 'antd'
import { antdTheme } from './theme/tokens'
import Home from './pages/Home'
import Meeting from './pages/Meeting'
import { clearRoomToken, setRoomToken } from './api/client'
import type { JoinInfo } from './api/client'

export default function App() {
  const [session, setSession] = useState<JoinInfo | null>(null)

  function handleJoin(info: JoinInfo) {
    // 会控/成员/字幕/纪要接口统一使用入会时下发的房间会话 token。
    setRoomToken(info.session_token)
    setSession(info)
  }

  function handleLeave() {
    clearRoomToken()
    setSession(null)
  }

  return (
    <ConfigProvider theme={antdTheme}>
      <AntApp>
        <div className="container glass-app">
          {session ? (
            <Meeting join={session} onLeave={handleLeave} />
          ) : (
            <Home onJoin={handleJoin} />
          )}
        </div>
      </AntApp>
    </ConfigProvider>
  )
}
