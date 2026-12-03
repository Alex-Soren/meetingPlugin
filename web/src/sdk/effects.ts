/** 虚拟背景：官方 @livekit/track-processors 的薄封装。 */

import type { LocalVideoTrack } from 'livekit-client'
import {
  DEFAULT_TRACK_PROCESSORS_MODEL_PATH,
  DEFAULT_TRACK_PROCESSORS_WASM_DIR,
} from '../generated/trackProcessorAssets'

export type BackgroundMode = 'none' | 'blur' | 'image'

type ProcessorsModule = typeof import('@livekit/track-processors')

let modulePromise: Promise<ProcessorsModule> | null = null

async function loadModule(): Promise<ProcessorsModule> {
  modulePromise ??= import('@livekit/track-processors')
  return modulePromise
}

export async function supportsBackground(): Promise<boolean> {
  try {
    const module = await loadModule()
    return module.supportsBackgroundProcessors()
  } catch {
    return false
  }
}

/** 应用/清除虚拟背景；track 为空时只保留用户选择，等相机打开后再应用。 */
export async function applyBackground(
  track: LocalVideoTrack | null,
  mode: BackgroundMode,
  imageUrl: string,
): Promise<void> {
  if (!track) return
  if (mode === 'none' || (mode === 'image' && !imageUrl)) {
    await track.stopProcessor()
    return
  }

  const module = await loadModule()
  if (!module.supportsBackgroundProcessors()) {
    throw new Error('当前浏览器不支持虚拟背景（需要较新的 Chrome / Edge）')
  }

  await track.stopProcessor()
  const processor =
    mode === 'blur'
      ? module.BackgroundProcessor({
          mode: 'background-blur',
          blurRadius: 12,
          maxFps: 24,
          assetPaths: {
            tasksVisionFileSet: DEFAULT_TRACK_PROCESSORS_WASM_DIR,
            modelAssetPath: DEFAULT_TRACK_PROCESSORS_MODEL_PATH,
          },
        })
      : module.BackgroundProcessor({
          mode: 'virtual-background',
          imagePath: imageUrl,
          maxFps: 24,
          assetPaths: {
            tasksVisionFileSet: DEFAULT_TRACK_PROCESSORS_WASM_DIR,
            modelAssetPath: DEFAULT_TRACK_PROCESSORS_MODEL_PATH,
          },
        })
  await track.setProcessor(processor)
}
