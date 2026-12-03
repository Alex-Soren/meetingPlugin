import ReactDOM from 'react-dom/client'
import App from './App'
import './styles/index.css'
import './styles/glass.css'
import './styles/JoinMeetingPage.css'
import './styles/EmceePage.css'
import './styles/DeviceCheck.css'
import './styles/MediaEffectsPanel.css'
import './styles/VideoTile.css'
import './styles/SettingsModal.css'
import './styles/ChatPanel.css'
import './styles/MeetingSettingsDrawer.css'
import './styles/app.css'

// 不启用 StrictMode：开发期双调用 effect 会重复建立/断开 LiveKit 连接。
const root = ReactDOM.createRoot(document.getElementById('root') as HTMLElement)
root.render(<App />)
