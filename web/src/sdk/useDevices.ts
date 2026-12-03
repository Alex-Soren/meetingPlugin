/** 媒体设备枚举（带权限状态与刷新）。 */

import { useEffect, useState } from 'react'
import { enumerateDevices, requestDevicePermission } from './devices'

export interface DeviceGroups {
  cameras: MediaDeviceInfo[]
  mics: MediaDeviceInfo[]
  speakers: MediaDeviceInfo[]
}

const EMPTY: DeviceGroups = { cameras: [], mics: [], speakers: [] }

export function useMediaDevices() {
  const [devices, setDevices] = useState<DeviceGroups>(EMPTY)
  const [needPermission, setNeedPermission] = useState(false)
  const [error, setError] = useState('')

  async function refresh() {
    try {
      const list = await enumerateDevices()
      setDevices({
        cameras: list.filter((device) => device.kind === 'videoinput'),
        mics: list.filter((device) => device.kind === 'audioinput'),
        speakers: list.filter((device) => device.kind === 'audiooutput'),
      })
      setNeedPermission(list.length > 0 && list.every((device) => !device.label))
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  async function requestPermission() {
    try {
      await requestDevicePermission()
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  useEffect(() => {
    void refresh()
    const handler = () => void refresh()
    navigator.mediaDevices?.addEventListener('devicechange', handler)
    return () => navigator.mediaDevices?.removeEventListener('devicechange', handler)
  }, [])

  return { devices, needPermission, error, refresh, requestPermission }
}

export function toOptions(devices: MediaDeviceInfo[]) {
  return devices.map((device, index) => ({
    value: device.deviceId,
    label: device.label || `设备 ${index + 1}`,
  }))
}
