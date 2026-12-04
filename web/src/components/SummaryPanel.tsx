import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Empty, List, Modal, Spin, Tag, Typography } from 'antd'
import {
  generateHostSummary,
  generateSummary,
  getHostSummary,
  getPublicSummary,
  getSummary,
} from '../api/client'
import type { SummaryResult } from '../api/client'
import '../styles/SummaryPanel.css'

interface SummaryData {
  title?: string
  summary?: string
  topics?: Array<{ topic?: string; points?: string[] }>
  decisions?: string[]
  action_items?: Array<{ owner?: string; task?: string; due?: string }>
}

type SummaryMode = 'session' | 'host' | 'public'

interface Props {
  open: boolean
  roomNum: string
  userId: string
  /** session：会中会话 token；host：首页 host token；public：已结束会议公开只读。 */
  mode?: SummaryMode
  onClose: () => void
}

export default function SummaryPanel({ open, roomNum, userId, mode = 'session', onClose }: Props) {
  const [loading, setLoading] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState('')
  const [empty, setEmpty] = useState(false)
  const [summary, setSummary] = useState<SummaryData | null>(null)
  const openRef = useRef(open)
  openRef.current = open

  useEffect(() => {
    if (!open || !roomNum) return
    let alive = true
    setLoading(true)
    setGenerating(false)
    setError('')
    setEmpty(false)
    setSummary(null)

    const load =
      mode === 'public'
        ? () => getPublicSummary(roomNum)
        : mode === 'host'
          ? () => getHostSummary(roomNum)
          : () => getSummary(roomNum, userId)
    load()
      .then((result: SummaryResult) => {
        if (!alive) return
        const content = (result.content || {}) as SummaryData
        setSummary(content)
        setEmpty(Object.keys(content).length === 0)
      })
      .catch(() => {
        if (alive) setEmpty(true)
      })
      .finally(() => {
        if (alive) setLoading(false)
      })

    return () => {
      alive = false
    }
  }, [open, roomNum, userId, mode])

  function generate() {
    if (mode === 'public') return
    setGenerating(true)
    setLoading(true)
    setError('')
    const run =
      mode === 'host' ? () => generateHostSummary(roomNum) : () => generateSummary(roomNum, userId)
    run()
      .then((result: SummaryResult) => {
        if (!openRef.current) return
        const content = (result.content || {}) as SummaryData
        setSummary(content)
        setEmpty(Object.keys(content).length === 0)
      })
      .catch((err) => {
        if (!openRef.current) return
        setError(err instanceof Error ? err.message : String(err))
      })
      .finally(() => {
        if (!openRef.current) return
        setGenerating(false)
        setLoading(false)
      })
  }

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      width={720}
      title="会议纪要"
      className="lg-modal glass-modal"
      centered
    >
      {loading && (
        <div className="summary-loading">
          <Spin />
          <span>{generating ? '正在根据转写生成纪要…' : '正在读取纪要…'}</span>
        </div>
      )}
      {!loading && error && <Alert type="warning" showIcon message={error} />}
      {!loading && !error && empty && !summary && mode !== 'public' && (
        <Empty description="暂无纪要">
          <Button type="primary" onClick={generate}>
            生成纪要
          </Button>
        </Empty>
      )}
      {!loading && !error && empty && !summary && mode === 'public' && (
        <Empty description="暂无纪要" />
      )}
      {!loading && !error && !empty && !summary && <Empty description="暂无纪要" />}
      {!loading && summary && (
        <div className="summary-body">
          <Typography.Title level={5}>{summary.title || '会议纪要'}</Typography.Title>
          {summary.summary && <Typography.Paragraph>{summary.summary}</Typography.Paragraph>}

          {summary.topics && summary.topics.length > 0 && (
            <List
              size="small"
              header="议题"
              dataSource={summary.topics}
              renderItem={(topic) => (
                <List.Item>
                  <div>
                    <Typography.Text strong>{topic.topic}</Typography.Text>
                    <ul className="summary-points">
                      {(topic.points || []).map((point, index) => (
                        <li key={index}>{point}</li>
                      ))}
                    </ul>
                  </div>
                </List.Item>
              )}
            />
          )}

          {summary.decisions && summary.decisions.length > 0 && (
            <>
              <Typography.Text strong>决定</Typography.Text>
              <ul className="summary-points">
                {summary.decisions.map((decision, index) => (
                  <li key={index}>{decision}</li>
                ))}
              </ul>
            </>
          )}

          {summary.action_items && summary.action_items.length > 0 && (
            <List
              size="small"
              header="行动项"
              dataSource={summary.action_items}
              renderItem={(item) => (
                <List.Item>
                  <span>
                    {item.owner && <Tag color="blue">{item.owner}</Tag>}
                    {item.task}
                    {item.due && <Typography.Text type="secondary">（{item.due}）</Typography.Text>}
                  </span>
                </List.Item>
              )}
            />
          )}
        </div>
      )}
    </Modal>
  )
}
