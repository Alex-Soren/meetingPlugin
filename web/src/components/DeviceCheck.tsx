/** 设备检测：摄像头 / 麦克风 / 扬声器，入会前与设置里共用。 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, App, Button, Select, Tabs, Tag } from 'antd'
import {
  AudioMutedOutlined,
  CheckCircleFilled,
  LoadingOutlined,
  PauseCircleOutlined,
  PlayCircleOutlined,
} from '@ant-design/icons'
import {
  deviceConstraint,
  loadDeviceSettings,
  saveDeviceSettings,
  summarizeAudio,
  summarizeVideo,
} from '../sdk/devices'
import { toOptions, useMediaDevices } from '../sdk/useDevices'

type Status = 'idle' | 'running' | 'ok' | 'error'

const CAMERA_PRESETS = [
  { value: '', label: '自动' },
  { value: '1280x720x30', label: '720p @30' },
  { value: '1920x1080x30', label: '1080p @30' },
  { value: '1920x1080x60', label: '1080p @60' },
  { value: '640x360x25', label: '360p @25' },
]

function parsePreset(value: string): MediaTrackConstraints {
  if (!value) return {}
  const [width, height, frameRate] = value.split('x').map(Number)
  return { width, height, frameRate }
}

function StatusBadge({ status }: { status: Status }) {
  if (status === 'ok') {
    return (
      <Tag className="check-tag" color="success">
        <CheckCircleFilled /> 正常
      </Tag>
    )
  }
  if (status === 'running') {
    return (
      <Tag className="check-tag" color="processing">
        <LoadingOutlined /> 检测中
      </Tag>
    )
  }
  if (status === 'error') {
    return (
      <Tag className="check-tag" color="error">
        <AudioMutedOutlined /> 异常
      </Tag>
    )
  }
  return null
}

function CameraCheck({ onStatus }: { onStatus: (status: Status) => void }) {
  const { message } = App.useApp()
  const { devices, needPermission, requestPermission } = useMediaDevices()
  const [status, setStatus] = useState<Status>('idle')
  const [deviceId, setDeviceId] = useState(loadDeviceSettings().cameraId)
  const [preset, setPreset] = useState('')
  const [info, setInfo] = useState('')
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const runRef = useRef(0)
  const statusRef = useRef<Status>('idle')
  statusRef.current = status

  useEffect(() => {
    onStatus(status)
  }, [status, onStatus])

  function stop() {
    runRef.current++
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    setInfo('')
    setStatus('idle')
  }

  async function start() {
    const video = videoRef.current
    if (!video) return
    const run = ++runRef.current
    streamRef.current?.getTracks().forEach((track) => track.stop())
    setStatus('running')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { ...deviceConstraint(deviceId), ...parsePreset(preset) },
      })
      if (run !== runRef.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      streamRef.current = stream
      video.srcObject = stream
      await video.play().catch(() => undefined)
      if (run !== runRef.current) return
      setInfo(summarizeVideo(stream))
      saveDeviceSettings({ cameraId: deviceId })
      setStatus('ok')
    } catch (err) {
      if (run !== runRef.current) return
      setStatus('error')
      message.error(`无法启动摄像头：${err instanceof Error ? err.message : String(err)}`)
    }
  }

  useEffect(() => {
    if (statusRef.current === 'ok' || statusRef.current === 'running') {
      stop()
      void start()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deviceId, preset])

  useEffect(() => {
    return () => {
      runRef.current++
      streamRef.current?.getTracks().forEach((track) => track.stop())
    }
  }, [])

  return (
    <div className="check-pane">
      {needPermission && (
        <Alert
          type="info"
          showIcon
          message="尚未授予设备权限，暂时看不到设备名称"
          action={
            <Button size="small" type="primary" onClick={() => void requestPermission()}>
              授权
            </Button>
          }
        />
      )}
      <div className="check-stage">
        <video ref={videoRef} autoPlay playsInline muted className="check-video" />
        <StatusBadge status={status} />
      </div>
      <div className="check-controls">
        <Select
          placeholder="选择摄像头"
          value={deviceId || undefined}
          onChange={setDeviceId}
          options={toOptions(devices.cameras)}
          notFoundContent="未检测到摄像头"
          style={{ flex: 1 }}
        />
        <Select value={preset} onChange={setPreset} options={CAMERA_PRESETS} style={{ width: 132 }} />
        {status === 'idle' ? (
          <Button type="primary" icon={<PlayCircleOutlined />} onClick={() => void start()}>
            开始检测
          </Button>
        ) : (
          <Button icon={<PauseCircleOutlined />} onClick={stop}>
            停止
          </Button>
        )}
      </div>
      <div className="check-info">
        {info ||
          (status === 'running'
            ? '正在打开摄像头，如浏览器弹出权限请求请允许…'
            : '点击「开始检测」查看画面')}
      </div>
    </div>
  )
}

function MicCheck({ onStatus }: { onStatus: (status: Status) => void }) {
  const { message } = App.useApp()
  const { devices, needPermission, requestPermission } = useMediaDevices()
  const [status, setStatus] = useState<Status>('idle')
  const [deviceId, setDeviceId] = useState(loadDeviceSettings().micId)
  const [level, setLevel] = useState(0)
  const [info, setInfo] = useState('')
  const [monitor, setMonitor] = useState(false)
  const streamRef = useRef<MediaStream | null>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)
  const ctxRef = useRef<AudioContext | null>(null)
  const rafRef = useRef(0)
  const runRef = useRef(0)
  const statusRef = useRef<Status>('idle')
  statusRef.current = status

  useEffect(() => {
    onStatus(status)
  }, [status, onStatus])

  function teardownAnalyser() {
    cancelAnimationFrame(rafRef.current)
    rafRef.current = 0
    analyserRef.current?.disconnect()
    analyserRef.current = null
    const ctx = ctxRef.current
    ctxRef.current = null
    ctx?.close().catch(() => undefined)
  }

  function stop() {
    runRef.current++
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    teardownAnalyser()
    setLevel(0)
    setInfo('')
    setMonitor(false)
    setStatus('idle')
  }

  async function start() {
    const run = ++runRef.current
    streamRef.current?.getTracks().forEach((track) => track.stop())
    setStatus('running')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: deviceConstraint(deviceId),
      })
      if (run !== runRef.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      streamRef.current = stream
      const ctx = new AudioContext()
      ctxRef.current = ctx
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 256
      analyserRef.current = analyser
      ctx.createMediaStreamSource(stream).connect(analyser)
      if (monitor) analyser.connect(ctx.destination)
      const buffer = new Uint8Array(analyser.frequencyBinCount)
      const loop = () => {
        if (!analyserRef.current) return
        analyser.getByteFrequencyData(buffer)
        let peak = 0
        for (const value of buffer) peak = Math.max(peak, value)
        setLevel(peak / 255)
        rafRef.current = requestAnimationFrame(loop)
      }
      loop()
      setInfo(summarizeAudio(stream))
      saveDeviceSettings({ micId: deviceId })
      setStatus('ok')
    } catch (err) {
      if (run !== runRef.current) return
      setStatus('error')
      message.error(`无法启动麦克风：${err instanceof Error ? err.message : String(err)}`)
    }
  }

  function toggleMonitor() {
    const analyser = analyserRef.current
    const ctx = ctxRef.current
    if (!analyser || !ctx) {
      setMonitor((value) => !value)
      message.info('开始检测后生效')
      return
    }
    if (monitor) {
      try {
        analyser.disconnect(ctx.destination)
      } catch {
        // 已断开
      }
      setMonitor(false)
    } else {
      analyser.connect(ctx.destination)
      setMonitor(true)
      message.info('已开启耳机监听，请戴耳机以避免啸叫')
    }
  }

  useEffect(() => {
    if (statusRef.current === 'ok' || statusRef.current === 'running') {
      stop()
      void start()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deviceId])

  useEffect(() => {
    return () => {
      runRef.current++
      streamRef.current?.getTracks().forEach((track) => track.stop())
      teardownAnalyser()
    }
  }, [])

  const bars = Array.from({ length: 24 }, (_, index) => index / 24)

  return (
    <div className="check-pane">
      {needPermission && (
        <Alert
          type="info"
          showIcon
          message="尚未授予设备权限，暂时看不到设备名称"
          action={
            <Button size="small" type="primary" onClick={() => void requestPermission()}>
              授权
            </Button>
          }
        />
      )}
      <div className="check-stage check-stage-level">
        <div className="level-meter">
          {bars.map((threshold) => (
            <i
              key={threshold}
              className={level > threshold ? (threshold > 0.75 ? 'hot' : 'on') : ''}
              style={{ height: `${18 + threshold * 70}%` }}
            />
          ))}
        </div>
        <StatusBadge status={status} />
      </div>
      <div className="check-controls">
        <Select
          placeholder="选择麦克风"
          value={deviceId || undefined}
          onChange={setDeviceId}
          options={toOptions(devices.mics)}
          notFoundContent="未检测到麦克风"
          style={{ flex: 1 }}
        />
        <Button onClick={toggleMonitor} type={monitor ? 'primary' : 'default'}>
          {monitor ? '关闭监听' : '耳机监听'}
        </Button>
        {status === 'idle' ? (
          <Button type="primary" icon={<PlayCircleOutlined />} onClick={() => void start()}>
            开始检测
          </Button>
        ) : (
          <Button icon={<PauseCircleOutlined />} onClick={stop}>
            停止
          </Button>
        )}
      </div>
      <div className="check-info">
        {info ||
          (status === 'running'
            ? '正在打开麦克风，如浏览器弹出权限请求请允许…'
            : '点击「开始检测」，然后对着麦克风说话，音量条应有起伏')}
      </div>
    </div>
  )
}

function SpeakerCheck({ onStatus }: { onStatus: (status: Status) => void }) {
  const { message } = App.useApp()
  const [status, setStatus] = useState<Status>('idle')
  const ctxRef = useRef<AudioContext | null>(null)
  const timerRef = useRef(0)

  useEffect(() => {
    onStatus(status)
  }, [status, onStatus])

  function stop() {
    window.clearTimeout(timerRef.current)
    void ctxRef.current?.close().catch(() => undefined)
    ctxRef.current = null
    setStatus('idle')
  }

  function start() {
    stop()
    try {
      const ctx = new AudioContext()
      ctxRef.current = ctx
      const oscillator = ctx.createOscillator()
      const gain = ctx.createGain()
      oscillator.type = 'sine'
      oscillator.frequency.setValueAtTime(523.25, ctx.currentTime)
      oscillator.frequency.setValueAtTime(659.25, ctx.currentTime + 0.35)
      oscillator.frequency.setValueAtTime(783.99, ctx.currentTime + 0.7)
      gain.gain.setValueAtTime(0.0001, ctx.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + 0.05)
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 1.1)
      oscillator.connect(gain)
      gain.connect(ctx.destination)
      oscillator.start()
      oscillator.stop(ctx.currentTime + 1.15)
      setStatus('running')
      timerRef.current = window.setTimeout(() => {
        setStatus('ok')
        void ctx.close().catch(() => undefined)
        ctxRef.current = null
      }, 1200)
    } catch (err) {
      setStatus('error')
      message.error(`无法播放测试音：${err instanceof Error ? err.message : String(err)}`)
    }
  }

  useEffect(() => {
    return () => {
      window.clearTimeout(timerRef.current)
      void ctxRef.current?.close().catch(() => undefined)
    }
  }, [])

  return (
    <div className="check-pane">
      <div className="check-stage check-stage-speaker">
        <StatusBadge status={status} />
      </div>
      <div className="check-controls">
        <span className="check-inline-hint">播放一段测试音，确认能听到声音</span>
        {status === 'idle' || status === 'ok' ? (
          <Button type="primary" icon={<PlayCircleOutlined />} onClick={start}>
            播放测试音
          </Button>
        ) : (
          <Button icon={<PauseCircleOutlined />} onClick={stop}>
            停止
          </Button>
        )}
      </div>
      <div className="check-info">
        浏览器限制，网页无法指定播放设备；如需更换请在系统设置中切换默认输出设备。
      </div>
    </div>
  )
}

export default function DeviceCheck() {
  const [summary, setSummary] = useState<Record<string, Status>>({
    camera: 'idle',
    mic: 'idle',
    speaker: 'idle',
  })
  const onCamera = useCallback(
    (status: Status) => setSummary((prev) => (prev.camera === status ? prev : { ...prev, camera: status })),
    [],
  )
  const onMic = useCallback(
    (status: Status) => setSummary((prev) => (prev.mic === status ? prev : { ...prev, mic: status })),
    [],
  )
  const onSpeaker = useCallback(
    (status: Status) =>
      setSummary((prev) => (prev.speaker === status ? prev : { ...prev, speaker: status })),
    [],
  )

  const label = (status: Status) =>
    status === 'ok' ? '正常' : status === 'error' ? '异常' : status === 'running' ? '检测中' : '未检测'

  return (
    <div className="device-check">
      <Tabs
        centered
        destroyInactiveTabPane
        items={[
          {
            key: 'camera',
            label: `摄像头 · ${label(summary.camera)}`,
            children: <CameraCheck onStatus={onCamera} />,
          },
          {
            key: 'mic',
            label: `麦克风 · ${label(summary.mic)}`,
            children: <MicCheck onStatus={onMic} />,
          },
          {
            key: 'speaker',
            label: `扬声器 · ${label(summary.speaker)}`,
            children: <SpeakerCheck onStatus={onSpeaker} />,
          },
        ]}
      />
    </div>
  )
}
