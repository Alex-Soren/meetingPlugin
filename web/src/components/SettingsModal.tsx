/** 设置弹层：设备选择 + 设备检测入口。 */

import { useEffect, useState } from 'react'
import { Button, Modal, Select } from 'antd'
import { loadDeviceSettings, saveDeviceSettings } from '../sdk/devices'
import { toOptions, useMediaDevices } from '../sdk/useDevices'
import '../styles/SettingsModal.css'

interface Props {
  open: boolean
  onClose: () => void
  onOpenDeviceCheck: () => void
}

export default function SettingsModal({ open, onClose, onOpenDeviceCheck }: Props) {
  const { devices, needPermission, requestPermission } = useMediaDevices()
  const [current, setCurrent] = useState(loadDeviceSettings())

  useEffect(() => {
    if (open) setCurrent(loadDeviceSettings())
  }, [open])

  function update(patch: Parameters<typeof saveDeviceSettings>[0]) {
    setCurrent(saveDeviceSettings(patch))
  }

  return (
    <Modal
      title="设置"
      open={open}
      onCancel={onClose}
      footer={null}
      width={720}
      className="lg-modal glass-modal settings-modal"
      centered
      destroyOnClose
    >
      <div className="settings-section">
        <h4>音视频设备</h4>
        {needPermission && (
          <div className="settings-tip">
            尚未授予设备权限，暂时看不到设备名称。
            <Button size="small" type="link" onClick={() => void requestPermission()}>
              授权
            </Button>
          </div>
        )}
        <div className="settings-row">
          <div className="settings-row-label">摄像头</div>
          <Select
            allowClear
            value={current.cameraId || undefined}
            onChange={(value) => update({ cameraId: value || '' })}
            placeholder="系统默认"
            options={toOptions(devices.cameras)}
            notFoundContent="未检测到摄像头"
          />
        </div>
        <div className="settings-row">
          <div className="settings-row-label">麦克风</div>
          <Select
            allowClear
            value={current.micId || undefined}
            onChange={(value) => update({ micId: value || '' })}
            placeholder="系统默认"
            options={toOptions(devices.mics)}
            notFoundContent="未检测到麦克风"
          />
        </div>
        <div className="settings-row">
          <div className="settings-row-label">扬声器</div>
          <Select
            allowClear
            value={current.speakerId || undefined}
            onChange={(value) => update({ speakerId: value || '' })}
            placeholder="系统默认"
            options={toOptions(devices.speakers)}
            notFoundContent="未检测到扬声器"
          />
        </div>
        <div className="settings-tip">
          想确认设备是否正常工作？
          <a onClick={onOpenDeviceCheck}>开始设备检测</a>
        </div>
      </div>
      <div className="settings-footer">
        <span className="text-3">设置会自动保存</span>
        <Button type="primary" onClick={onClose}>
          完成
        </Button>
      </div>
    </Modal>
  )
}
