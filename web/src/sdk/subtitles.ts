/** 会中字幕状态：interim 覆盖、final 去重、同说话人前缀清理（移植旧 demo）。 */

export interface SubtitleSegment {
  id: string
  text: string
  final: boolean
}

export interface SubtitleLine {
  key: string
  segmentId: string
  identity: string
  /** 生成字幕时的昵称快照，成员离开后仍可显示。 */
  speaker: string
  text: string
  final: boolean
  updatedAt: number
}

const normalizeSubtitle = (text: string) => text.replace(/[。！？，、；：,.!?;:]+$/g, '')

export class SubtitleStore {
  private finals: SubtitleLine[] = []
  private interims = new Map<string, SubtitleLine>()
  private finalIds = new Set<string>()

  apply(segments: SubtitleSegment[], identity?: string, speakerName?: string): void {
    const who = identity || '未知成员'
    const speaker = speakerName || who
    for (const segment of segments) {
      if (!segment || !segment.id || !segment.text) continue
      const updatedAt = Date.now()
      if (segment.final) {
        if (this.finalIds.has(segment.id)) continue
        this.finalIds.add(segment.id)
        const normalizedFinal = normalizeSubtitle(segment.text)
        for (const [id, line] of this.interims) {
          if (line.identity !== who) continue
          const normalizedLine = normalizeSubtitle(line.text)
          if (normalizedLine === normalizedFinal || normalizedFinal.startsWith(normalizedLine)) {
            this.interims.delete(id)
          }
        }
        this.interims.delete(segment.id)
        this.finals.push({
          key: 'f:' + segment.id,
          segmentId: segment.id,
          identity: who,
          speaker,
          text: segment.text,
          final: true,
          updatedAt,
        })
        if (this.finals.length > 20) this.finals.shift()
      } else {
        const normalizedNew = normalizeSubtitle(segment.text)
        for (const [id, line] of this.interims) {
          if (id === segment.id || line.identity !== who) continue
          const normalizedOld = normalizeSubtitle(line.text)
          if (
            normalizedOld === normalizedNew ||
            normalizedNew.startsWith(normalizedOld) ||
            normalizedOld.startsWith(normalizedNew)
          ) {
            this.interims.delete(id)
          }
        }
        this.interims.set(segment.id, {
          key: 'i:' + segment.id,
          segmentId: segment.id,
          identity: who,
          speaker,
          text: segment.text,
          final: false,
          updatedAt,
        })
      }
    }
  }

  clear(): void {
    this.finals = []
    this.interims.clear()
    this.finalIds.clear()
  }

  get visibleLines(): SubtitleLine[] {
    const interim = Array.from(this.interims.values())
      .sort((a, b) => a.updatedAt - b.updatedAt)
      .slice(-2)
    return [...this.finals.slice(-3), ...interim]
  }
}
