import { assertMediaAccess } from './mediaSupport'

/**
 * 本地设备测试状态机（沿用旧 LAVDD 的核心思想，不依赖旧 SDK）。
 *
 * 约束：同一时刻只允许一路 getUserMedia 测试；开始前同步占用，停止/卸载后
 * 迟到的 getUserMedia 结果必须被识别为过期并立即释放轨道。
 */

export type DeviceTesterState = 'Idle' | 'Starting' | 'Testing'
export type DeviceTestKind = 'camera' | 'mic' | 'speaker'

export class DeviceTestBusyError extends Error {
  constructor() {
    super('正在检测其他设备，请先停止当前检测')
    this.name = 'DeviceTestBusyError'
  }
}

export class DeviceTestCancelledError extends Error {
  constructor() {
    super('设备检测已取消')
    this.name = 'DeviceTestCancelledError'
  }
}

function stopStream(stream: MediaStream | null): void {
  if (!stream) return
  for (const track of stream.getTracks()) {
    try {
      track.stop()
    } catch {
      // 单条轨道停止失败不影响其余轨道
    }
  }
}

class LocalDeviceTester {
  private state: DeviceTesterState = 'Idle'
  private kind: DeviceTestKind | null = null
  private seq = 0
  private stream: MediaStream | null = null
  private speakerCtx: AudioContext | null = null

  getState(): DeviceTesterState {
    return this.state
  }

  isActive(kind: DeviceTestKind): boolean {
    return this.state === 'Testing' && this.kind === kind
  }

  private begin(kind: DeviceTestKind): number {
    if (this.state !== 'Idle') throw new DeviceTestBusyError()
    this.state = 'Starting'
    this.kind = kind
    this.seq += 1
    return this.seq
  }

  private adopt(kind: DeviceTestKind, token: number, stream: MediaStream): MediaStream {
    if (token !== this.seq || this.kind !== kind || this.state !== 'Starting') {
      stopStream(stream)
      throw new DeviceTestCancelledError()
    }
    this.stream = stream
    this.state = 'Testing'
    return stream
  }

  private fail(kind: DeviceTestKind, token: number): void {
    if (token !== this.seq || this.kind !== kind) return
    this.state = 'Idle'
    this.kind = null
    this.stream = null
  }

  private release(kind: DeviceTestKind): void {
    if (this.kind !== kind) return
    this.seq += 1
    stopStream(this.stream)
    this.stream = null
    if (this.speakerCtx) {
      void this.speakerCtx.close().catch(() => undefined)
      this.speakerCtx = null
    }
    this.kind = null
    this.state = 'Idle'
  }

  async startCamera(constraints: MediaTrackConstraints): Promise<MediaStream> {
    assertMediaAccess()
    const token = this.begin('camera')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: constraints,
        audio: false,
      })
      return this.adopt('camera', token, stream)
    } catch (error) {
      if (!(error instanceof DeviceTestCancelledError)) this.fail('camera', token)
      throw error
    }
  }

  stopCamera(): void {
    this.release('camera')
  }

  async startMic(deviceId: string): Promise<MediaStream> {
    assertMediaAccess()
    const token = this.begin('mic')
    const isDefault = !deviceId || deviceId === 'default' || deviceId === 'communications'
    const audio: MediaTrackConstraints | true = isDefault
      ? true
      : { deviceId: { exact: deviceId } }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: false, audio })
      return this.adopt('mic', token, stream)
    } catch (error) {
      if (!(error instanceof DeviceTestCancelledError)) this.fail('mic', token)
      throw error
    }
  }

  stopMic(): void {
    this.release('mic')
  }

  /** 扬声器测试无 getUserMedia，但同样纳入单测试器互斥与统一回收。 */
  startSpeaker(): AudioContext {
    const token = this.begin('speaker')
    try {
      const ctx = new AudioContext()
      this.speakerCtx = ctx
      this.state = 'Testing'
      return ctx
    } catch (error) {
      this.fail('speaker', token)
      throw error
    }
  }

  stopSpeaker(): void {
    this.release('speaker')
  }

  dispose(): void {
    this.seq += 1
    stopStream(this.stream)
    this.stream = null
    if (this.speakerCtx) {
      void this.speakerCtx.close().catch(() => undefined)
      this.speakerCtx = null
    }
    this.kind = null
    this.state = 'Idle'
  }
}

/** 设备检测弹层内共享；`destroyInactiveTabPane` 保证切页时对应组件会 stop。 */
export const deviceTester = new LocalDeviceTester()
