/** 音视频效果面板：虚拟背景（官方 track-processors）。 */

import { useEffect, useRef, useState } from 'react'
import { Button, Segmented } from 'antd'
import { PictureOutlined } from '@ant-design/icons'
import { supportsBackground, type BackgroundMode } from '../sdk/effects'

interface Props {
  mode: BackgroundMode
  imageUrl: string
  cameraOn: boolean
  error: string
  onMode: (mode: BackgroundMode) => void
  onPickImage: (file: File) => void
}

export default function MediaEffectsPanel({
  mode,
  imageUrl,
  cameraOn,
  error,
  onMode,
  onPickImage,
}: Props) {
  const [supported, setSupported] = useState<boolean | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let alive = true
    void supportsBackground().then((value) => {
      if (alive) setSupported(value)
    })
    return () => {
      alive = false
    }
  }, [])

  const disabled = supported === false

  return (
    <div className="fx-panel">
      <div className="fx-row">
        <div className="fx-label">
          虚拟背景
          {supported === null && <span className="fx-hint">检测中…</span>}
        </div>
        <Segmented
          block
          value={mode}
          disabled={disabled}
          onChange={(value) => onMode(value as BackgroundMode)}
          options={[
            { value: 'none', label: '无' },
            { value: 'blur', label: '背景模糊' },
            { value: 'image', label: '自定义图片' },
          ]}
        />
        {supported === false && (
          <div className="fx-hint">当前浏览器不支持虚拟背景（需要较新的 Chrome / Edge）</div>
        )}
        {mode === 'image' && !disabled && (
          <div className="fx-image">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) onPickImage(file)
              }}
            />
            <Button size="small" icon={<PictureOutlined />} onClick={() => fileRef.current?.click()}>
              {imageUrl ? '更换图片' : '选择图片'}
            </Button>
            {imageUrl && <img className="fx-thumb" src={imageUrl} alt="" />}
            <span className="fx-hint">图片只在本次使用期间有效</span>
          </div>
        )}
        {!cameraOn && mode !== 'none' && <div className="fx-hint">打开摄像头后生效</div>}
        {error && <div className="fx-error">虚拟背景未生效：{error}</div>}
      </div>
    </div>
  )
}
