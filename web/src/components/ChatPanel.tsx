/** 会中聊天：群聊/私聊、彩色头像、时间、未读、文件收发。 */

import { useEffect, useRef, useState } from 'react'
import { Button, Input, Select, Tooltip } from 'antd'
import { PaperClipOutlined, SendOutlined } from '@ant-design/icons'
import { avatarColor, avatarInitial } from '../sdk/profile'
import {
  CHAT_GROUP,
  dmConversation,
  dmPeerId,
  isDmConversation,
  type ChatMessage,
  type MeetingMember,
} from '../sdk/meeting'
import '../styles/ChatPanel.css'

const MAX_FILE_SIZE = 50 * 1024 * 1024
// LiveKit data packet 约 15KB；按 UTF-8 计算，中文消息约 4000 字以内。
const MAX_CHAT_CHARS = 4000

function formatClock(ts: number): string {
  const date = new Date(ts)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)}MB`
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)}KB`
  return `${bytes}B`
}

interface Props {
  members: MeetingMember[]
  messages: ChatMessage[]
  conversation: string
  onConversation: (value: string) => void
  onSendText: (text: string, conversation: string) => Promise<void>
  onSendFile: (file: File, conversation: string) => Promise<void>
}

export default function ChatPanel({ members, messages, conversation, onConversation, onSendText, onSendFile }: Props) {
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [sendingFile, setSendingFile] = useState(false)
  const [error, setError] = useState('')
  const listRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const textRef = useRef(text)
  textRef.current = text

  const peers = members.filter((member) => !member.isLocal)
  const isDm = isDmConversation(conversation)
  const peerId = isDm ? dmPeerId(conversation) : ''
  const peer = peers.find((member) => member.identity === peerId)

  useEffect(() => {
    const element = listRef.current
    if (element) element.scrollTop = element.scrollHeight
  }, [messages.length, conversation])

  async function send() {
    const content = text.trim()
    if (!content || sending) return
    const sentText = text
    const sentConversation = conversation
    setSending(true)
    setError('')
    try {
      await onSendText(content, sentConversation)
      if (textRef.current === sentText && conversation === sentConversation) setText('')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSending(false)
    }
  }

  async function pickFile(file: File | undefined) {
    if (!file || sendingFile) return
    if (file.size > MAX_FILE_SIZE) {
      setError(`文件过大（${formatSize(file.size)}），上限 ${formatSize(MAX_FILE_SIZE)}`)
      return
    }
    setSendingFile(true)
    setError('')
    try {
      await onSendFile(file, conversation)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSendingFile(false)
    }
  }

  const options = [
    { value: CHAT_GROUP, label: '群聊（所有成员）' },
    ...peers.map((member) => ({
      value: dmConversation(member.identity),
      label: `${member.name}${member.isHost ? '（主持人）' : ''}`,
    })),
  ]

  return (
    <div className="chat-panel">
      <div className="chat-toolbar">
        <Select
          size="small"
          value={conversation}
          options={options}
          onChange={onConversation}
          popupMatchSelectWidth={false}
        />
        {isDm && <span className="chat-dm-tip">私聊{peer ? ` · ${peer.name}` : ''}</span>}
      </div>

      <div className="chat-list" ref={listRef}>
        {messages.length === 0 ? (
          <div className="chat-empty">暂无消息{isDm ? '，发送第一条私聊吧' : ''}</div>
        ) : (
          messages.map((message) => (
            <div key={message.id} className={'chat-msg' + (message.isLocal ? ' mine' : '')}>
              {!message.isLocal && (
                <div className="chat-avatar" style={{ background: avatarColor(message.senderId) }}>
                  {avatarInitial(message.from, message.senderId)}
                </div>
              )}
              <div className="chat-bubble-wrap">
                <div className="chat-meta">
                  <span>{message.isLocal ? '我' : message.from}</span>
                  <span className="chat-time">{formatClock(message.ts)}</span>
                </div>
                {message.attachment ? (
                  <div className="chat-bubble chat-file">
                    <PaperClipOutlined className="chat-file-icon" />
                    <div className="chat-file-info">
                      <div className="chat-file-name" title={message.attachment.name}>
                        {message.attachment.name}
                      </div>
                      <div className="chat-file-meta">
                        {message.attachment.progress !== undefined
                          ? `发送中 ${Math.round(message.attachment.progress * 100)}%`
                          : `${formatSize(message.attachment.size)}${message.isLocal ? '' : ' · 接收完成'}`}
                      </div>
                    </div>
                    {message.attachment.url && (
                      <a className="chat-file-dl" href={message.attachment.url} download={message.attachment.name}>
                        下载
                      </a>
                    )}
                  </div>
                ) : (
                  <div className="chat-bubble">{message.text}</div>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {error && <div className="chat-error">{error}</div>}

      <div className="chat-input">
        <input
          ref={fileRef}
          type="file"
          style={{ display: 'none' }}
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            void pickFile(file)
          }}
        />
        <Input.TextArea
          value={text}
          onChange={(event) => setText(event.target.value)}
          onPressEnter={(event) => {
            // 中文输入法选词/上屏时的回车不能触发发送。
            if ((event.nativeEvent as KeyboardEvent).isComposing) return
            if (!event.shiftKey) {
              event.preventDefault()
              void send()
            }
          }}
          placeholder={isDm ? '私聊消息，Enter 发送' : '群聊消息，Enter 发送，Shift+Enter 换行'}
          autoSize={{ minRows: 1, maxRows: 3 }}
          maxLength={MAX_CHAT_CHARS}
          showCount={text.length > MAX_CHAT_CHARS * 0.8}
        />
        <div className="chat-actions">
          <Tooltip title="发送文件（≤50MB）">
            <Button
              size="small"
              type="text"
              icon={<PaperClipOutlined />}
              onClick={() => fileRef.current?.click()}
              disabled={sendingFile}
            />
          </Tooltip>
          <Button
            size="small"
            type="primary"
            icon={<SendOutlined />}
            loading={sending}
            onClick={() => void send()}
          />
        </div>
      </div>
    </div>
  )
}
