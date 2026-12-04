/** 首页月历：会议圆点、今天描边、选中日填充。 */

import { useEffect, useState } from 'react'
import { Button } from 'antd'
import { LeftOutlined, RightOutlined } from '@ant-design/icons'
import '../styles/MiniMonth.css'

const WEEK_CHARS = ['日', '一', '二', '三', '四', '五', '六']

export type DayMark = 'live' | 'past' | null

interface Props {
  selected: Date
  markOf: (date: Date) => DayMark
  onPick: (date: Date) => void
}

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate())
const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

export default function MiniMonth({ selected, markOf, onPick }: Props) {
  const [view, setView] = useState(() => new Date(selected.getFullYear(), selected.getMonth(), 1))
  const today = startOfDay(new Date())

  useEffect(() => {
    const month = new Date(selected.getFullYear(), selected.getMonth(), 1)
    setView((current) =>
      current.getFullYear() === month.getFullYear() && current.getMonth() === month.getMonth()
        ? current
        : month,
    )
  }, [selected])

  const first = new Date(view.getFullYear(), view.getMonth(), 1)
  const daysInMonth = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate()
  const rows = Math.ceil((first.getDay() + daysInMonth) / 7)
  const gridStart = new Date(first)
  gridStart.setDate(first.getDate() - first.getDay())
  const days = Array.from({ length: rows * 7 }, (_, index) => {
    const date = new Date(gridStart)
    date.setDate(gridStart.getDate() + index)
    return date
  })

  const shiftMonth = (offset: number) => setView(new Date(view.getFullYear(), view.getMonth() + offset, 1))

  return (
    <div className="mini-month">
      <div className="mini-month-head">
        <Button type="text" size="small" icon={<LeftOutlined />} onClick={() => shiftMonth(-1)} aria-label="上个月" />
        <b>
          {view.getFullYear()}年{view.getMonth() + 1}月
        </b>
        <Button type="text" size="small" icon={<RightOutlined />} onClick={() => shiftMonth(1)} aria-label="下个月" />
      </div>
      <div className="mini-month-grid">
        {WEEK_CHARS.map((week) => (
          <span key={week} className="mini-month-wd">
            {week}
          </span>
        ))}
        {days.map((date) => {
          const mark = markOf(date)
          const className = [
            'mini-month-day',
            date.getMonth() !== view.getMonth() && 'is-out',
            sameDay(date, today) && 'is-today',
            sameDay(date, selected) && 'is-sel',
          ]
            .filter(Boolean)
            .join(' ')
          return (
            <button type="button" key={date.getTime()} className={className} onClick={() => onPick(date)}>
              {date.getDate()}
              {mark && <i className={mark === 'past' ? 'mini-month-dot is-past' : 'mini-month-dot'} />}
            </button>
          )
        })}
      </div>
      <div className="mini-month-legend">
        <span>
          <i />
          有未结束的会议
        </span>
        <span>
          <i className="is-past" />
          只有已结束的
        </span>
      </div>
    </div>
  )
}
