/** 本机身份：固定用户 ID + 入会昵称，仅存 localStorage。 */

export interface LocalProfile {
  id: string
  name: string
}

const STORAGE_KEY = 'meetingPlugin.profile'
const ID_RE = /^[A-Za-z0-9_-]{8,64}$/
const AVATAR_COLORS = [
  '#3b6ea5',
  '#8a5aa8',
  '#4a8a6d',
  '#a5793b',
  '#5560a5',
  '#a54a6d',
  '#4a7a8a',
  '#8a6d4a',
]

function generateId(): string {
  const alphabet = '0123456789abcdefghijklmnopqrstuvwxyz'
  const bytes = new Uint8Array(12)
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256)
  }
  return 'u' + Array.from(bytes, (value) => alphabet[value % alphabet.length]).join('')
}

export function isValidProfileId(value: string): boolean {
  return ID_RE.test(value.trim())
}

export function loadProfile(): LocalProfile {
  let name = ''
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') as Partial<LocalProfile>
    if (raw && typeof raw === 'object') {
      if (typeof raw.name === 'string') name = raw.name.slice(0, 20)
      if (typeof raw.id === 'string' && isValidProfileId(raw.id)) {
        return { id: raw.id.trim(), name }
      }
    }
  } catch {
    // 存储损坏时生成新身份
  }
  // 首次运行必须落盘，否则每次刷新都会换一个 ID，主持凭证也会失效。
  const fresh: LocalProfile = { id: generateId(), name }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh))
  } catch {
    // 隐私模式下仅本次页面生效
  }
  return fresh
}

export function saveProfile(profile: LocalProfile): LocalProfile {
  const next: LocalProfile = {
    id: isValidProfileId(profile.id) ? profile.id.trim() : generateId(),
    name: profile.name.trim().slice(0, 20),
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // 隐私模式下仅本次会话生效
  }
  return next
}

export function resetProfileId(): LocalProfile {
  const current = loadProfile()
  return saveProfile({ ...current, id: generateId() })
}

/** 同一 identity/频道使用稳定颜色。 */
export function avatarColor(seed: string): string {
  if (!seed) return AVATAR_COLORS[0]
  let hash = 0
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0
  return AVATAR_COLORS[hash % AVATAR_COLORS.length]
}

export function avatarInitial(name: string, fallback = '?'): string {
  const source = name.trim() || fallback.trim()
  return source ? source[0].toUpperCase() : '?'
}

export function displayName(name: string | undefined, id: string): string {
  return (name || '').trim() || id
}
