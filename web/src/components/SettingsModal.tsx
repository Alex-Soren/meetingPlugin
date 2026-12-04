/** 设置弹层：个人信息 + 入会偏好 + 设备选择 + 设备检测入口。 */

import { useEffect, useState } from 'react'
import { App, Button, Input, Modal, Select, Switch } from 'antd'
import { loadDeviceSettings, saveDeviceSettings } from '../sdk/devices'
import {
  loadProfile,
  resetProfileId,
  saveProfile,
  type LocalProfile,
} from '../sdk/profile'
import { loadClientSettings, saveClientSettings, type ClientSettings, type ResolutionKey } from '../sdk/settings'
import { toOptions, useMediaDevices } from '../sdk/useDevices'
import '../styles/SettingsModal.css'

interface Props {
  open: boolean
  onClose: () => void
  onOpenDeviceCheck: () => void
  onProfileChange?: (profile: LocalProfile) => void
}

export default function SettingsModal({ open, onClose, onOpenDeviceCheck, onProfileChange }: Props) {
  const { message } = App.useApp()
  const { devices, needPermission, requestPermission } = useMediaDevices()
  const [current, setCurrent] = useState(loadDeviceSettings())
  const [profile, setProfile] = useState<LocalProfile>(() => loadProfile())
  const [idDraft, setIdDraft] = useState(profile.id)
  const [prefs, setPrefs] = useState<ClientSettings>(() => loadClientSettings())

  useEffect(() => {
    if (!open) return
    const nextProfile = loadProfile()
    setProfile(nextProfile)
    setIdDraft(nextProfile.id)
    setCurrent(loadDeviceSettings())
    setPrefs(loadClientSettings())
  }, [open])

  function update(patch: Parameters<typeof saveDeviceSettings>[0]) {
    setCurrent(saveDeviceSettings(patch))
  }

  function updateProfile(patch: Partial<LocalProfile>) {
    const next = saveProfile({ ...profile, ...patch })
    setProfile(next)
    onProfileChange?.(next)
  }

  function saveId() {
    const value = idDraft.trim()
    if (value === profile.id) return
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(value)) {
      message.warning('身份 ID 需为 8~64 位字母、数字、下划线或短横线')
      setIdDraft(profile.id)
      return
    }
    updateProfile({ id: value })
    message.success('身份 ID 已更新')
  }

  function regenerateId() {
    const next = resetProfileId()
    setProfile(next)
    setIdDraft(next.id)
    onProfileChange?.(next)
    message.success('已生成新的本机身份')
  }

  function copyId() {
    const write = navigator.clipboard?.writeText(profile.id)
    if (write) {
      write.then(() => message.success('身份 ID 已复制')).catch(() => message.info(profile.id))
    } else {
      message.info(profile.id)
    }
  }

  function updatePrefs(patch: Partial<ClientSettings>) {
    setPrefs(saveClientSettings(patch))
  }

  return (
    <Modal
      title="设置"
      open={open}
      onCancel={() => {
        saveId()
        onClose()
      }}
      footer={null}
      width={720}
      className="lg-modal glass-modal settings-modal"
      centered
      destroyOnClose
    >
      <div className="settings-section">
        <h4>个人信息</h4>
        <div className="settings-row">
          <div className="settings-row-label">入会昵称</div>
          <Input
            value={profile.name}
            maxLength={20}
            placeholder="入会后显示的名字"
            onChange={(event) => updateProfile({ name: event.target.value })}
          />
        </div>
        <div className="settings-row">
          <div className="settings-row-label">本机身份 ID</div>
          <Input
            className="identity-input"
            value={idDraft}
            maxLength={64}
            onChange={(event) => setIdDraft(event.target.value)}
            onBlur={saveId}
            onPressEnter={saveId}
            addonAfter={
              <Button type="text" size="small" onClick={copyId}>
                复制
              </Button>
            }
          />
          <div className="settings-tip settings-tip-wrap">
            本设备的固定身份，用于识别“我预约的会议”。换设备时可在入会高级选项里填写此 ID。
            <a onClick={regenerateId}>重新生成</a>
          </div>
        </div>
      </div>

      <div className="settings-section">
        <h4>入会偏好</h4>
        <div className="settings-row settings-row-inline">
          <span>入会时开启麦克风</span>
          <Switch checked={prefs.autoOpenMic} onChange={(value) => updatePrefs({ autoOpenMic: value })} />
        </div>
        <div className="settings-row settings-row-inline">
          <span>入会时开启摄像头</span>
          <Switch checked={prefs.autoOpenCamera} onChange={(value) => updatePrefs({ autoOpenCamera: value })} />
        </div>
        <div className="settings-row settings-row-inline">
          <span>显示成员名称标签</span>
          <Switch checked={prefs.showNameTag} onChange={(value) => updatePrefs({ showNameTag: value })} />
        </div>
        <div className="settings-row">
          <div className="settings-row-label">采集分辨率</div>
          <Select
            value={prefs.maxResolution}
            onChange={(value: ResolutionKey) => updatePrefs({ maxResolution: value })}
            options={[
              { value: '1080p', label: '1080p' },
              { value: '720p', label: '720p' },
              { value: '360p', label: '360p' },
            ]}
          />
        </div>
      </div>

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
        <Button
          type="primary"
          onClick={() => {
            saveId()
            onClose()
          }}
        >
          完成
        </Button>
      </div>
    </Modal>
  )
}
