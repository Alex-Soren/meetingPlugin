/**
 * 浏览器媒体权限前置检查。
 *
 * HTTP + 非 localhost 不属于安全上下文，`navigator.mediaDevices` 会是 undefined；
 * livekit-client 内部直接调用 getUserMedia 时只会抛出
 * "Cannot read properties of undefined (reading 'getUserMedia')"，
 * 这里提前给出可操作的提示。
 */
export function mediaAccessError(): string | null {
  if (typeof window === 'undefined') return '当前环境不支持摄像头/麦克风'
  const secure =
    window.isSecureContext ||
    location.protocol === 'https:' ||
    ['localhost', '127.0.0.1', '::1'].includes(location.hostname)
  if (!secure) {
    return '当前页面不是安全上下文，浏览器已禁用摄像头/麦克风。请在本机改用 http://localhost:8010 打开；局域网/手机访问需要 HTTPS。'
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    return '当前浏览器不支持摄像头/麦克风访问，请使用最新版 Chrome/Edge/Safari。'
  }
  return null
}

export function assertMediaAccess(): void {
  const message = mediaAccessError()
  if (message) throw new Error(message)
}
