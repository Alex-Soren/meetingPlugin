/** 本机会议偏好（入会默认媒体、显示选项与采集档位）。 */

export type ResolutionKey = '1080p' | '720p' | '360p'

export interface ClientSettings {
  autoOpenMic: boolean
  autoOpenCamera: boolean
  showNameTag: boolean
  maxResolution: ResolutionKey
  videoSimulcast: boolean
  adaptiveStream: boolean
}

const STORAGE_KEY = 'meetingPlugin.settings'

const DEFAULTS: ClientSettings = {
  autoOpenMic: true,
  autoOpenCamera: true,
  showNameTag: true,
  maxResolution: '1080p',
  videoSimulcast: true,
  adaptiveStream: false,
}

export function loadClientSettings(): ClientSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') as Partial<ClientSettings>
    return {
      ...DEFAULTS,
      ...(raw && typeof raw === 'object' ? raw : {}),
    }
  } catch {
    return { ...DEFAULTS }
  }
}

export function saveClientSettings(patch: Partial<ClientSettings>): ClientSettings {
  const next = { ...loadClientSettings(), ...patch }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // 隐私模式下仅本次会话生效
  }
  return next
}
