/** 设备选择与权限（入会前检测与会中共用）。 */

export interface DeviceSettings {
  micId: string
  cameraId: string
  speakerId: string
}

const STORAGE_KEY = 'meetingPlugin.devices'

export const DEFAULT_DEVICE_SETTINGS: DeviceSettings = {
  micId: '',
  cameraId: '',
  speakerId: '',
}

export function loadDeviceSettings(): DeviceSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...DEFAULT_DEVICE_SETTINGS }
    const parsed = JSON.parse(raw) as Partial<DeviceSettings>
    return { ...DEFAULT_DEVICE_SETTINGS, ...parsed }
  } catch {
    return { ...DEFAULT_DEVICE_SETTINGS }
  }
}

export function saveDeviceSettings(patch: Partial<DeviceSettings>): DeviceSettings {
  const next = { ...loadDeviceSettings(), ...patch }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // 忽略隐私模式下的存储失败
  }
  return next
}

/** 具体设备用 exact，虚拟项（默认/通讯）交给浏览器决定。 */
export function deviceConstraint(deviceId: string): MediaTrackConstraints {
  if (!deviceId || deviceId === 'default' || deviceId === 'communications') {
    return {}
  }
  return { deviceId: { exact: deviceId } }
}

export async function enumerateDevices(): Promise<MediaDeviceInfo[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return []
  return navigator.mediaDevices.enumerateDevices()
}

export async function requestDevicePermission(): Promise<void> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('当前浏览器不支持媒体设备访问')
  }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true })
  stream.getTracks().forEach((track) => track.stop())
}

export function summarizeVideo(stream: MediaStream): string {
  const track = stream.getVideoTracks()[0]
  if (!track) return '未获取到视频轨道'
  const settings = track.getSettings()
  const size =
    settings.width && settings.height ? ` · ${settings.width}×${settings.height}` : ''
  const fps = settings.frameRate ? ` · ${Math.round(settings.frameRate)}fps` : ''
  return `${track.label || '摄像头'}${size}${fps}`
}

export function summarizeAudio(stream: MediaStream): string {
  const track = stream.getAudioTracks()[0]
  if (!track) return '未获取到音频轨道'
  const settings = track.getSettings()
  const rate = settings.sampleRate ? ` · ${settings.sampleRate}Hz` : ''
  return `${track.label || '麦克风'}${rate}`
}
