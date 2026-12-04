import type { SubtitleLine } from '../sdk/subtitles'
import '../styles/SubtitleBar.css'

interface Props {
  visible: boolean
  lines: SubtitleLine[]
  nameOf: (identity: string) => string
}

export default function SubtitleBar({ visible, lines, nameOf }: Props) {
  if (!visible || lines.length === 0) return null

  return (
    <div className="subtitle-bar glass-regular" aria-live="polite">
      {lines.map((line) => (
        <div className={'subtitle-line' + (line.final ? '' : ' interim')} key={line.key}>
          <span className="subtitle-name">{line.speaker || nameOf(line.identity)}</span>
          <span className="subtitle-text">{line.text}</span>
        </div>
      ))}
    </div>
  )
}
