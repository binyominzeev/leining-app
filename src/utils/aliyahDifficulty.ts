import type { Word } from '../types'

export type AliyahReference = {
  book: string
  startChapter: number
  startVerse: number
  endChapter: number
  endVerse: number
}

export type HistoricalAliyah = {
  reference: AliyahReference
  percentage: number
}

const MIN_CURVE_SAMPLE = 30

export function parseAliyahReference(ref: string): AliyahReference {
  const match = ref.match(/^(.+?) (\d+):(\d+)[-–](?:(\d+):)?(\d+)$/)
  if (!match) throw new Error(`Invalid aliyah reference: ${ref}`)
  const [, book, startChapter, startVerse, endChapter, endVerse] = match
  const result = {
    book,
    startChapter: Number(startChapter),
    startVerse: Number(startVerse),
    endChapter: Number(endChapter ?? startChapter),
    endVerse: Number(endVerse),
  }
  if (!result.startChapter || !result.startVerse || !result.endChapter || !result.endVerse ||
      result.endChapter < result.startChapter || (result.endChapter === result.startChapter && result.endVerse < result.startVerse)) {
    throw new Error(`Invalid aliyah reference: ${ref}`)
  }
  return result
}

export type AliyahStats = {
  label: string
  highlightedCount: number
  totalCount: number
  reference?: AliyahReference
}

export function getAliyahStats(
  words: Word[],
  wordKeys: Map<number, string>,
  bookName: string,
  highlightedWords: Set<string>,
): AliyahStats[] {
  const sections: AliyahStats[] = [{ label: 'First', highlightedCount: 0, totalCount: 0 }]

  for (const word of words) {
    if (word.breakType === 'aliyah') {
      sections.push({
        label: word.aliyahLabel ?? `Aliyah ${sections.length + 1}`,
        highlightedCount: 0,
        totalCount: 0,
      })
      continue
    }
    if (word.breakType) continue

    const section = sections[sections.length - 1]
    section.totalCount += 1
    if (word.chapter !== undefined && word.verse !== undefined) {
      if (!section.reference) {
        section.reference = {
          book: bookName,
          startChapter: word.chapter,
          startVerse: word.verse,
          endChapter: word.chapter,
          endVerse: word.verse,
        }
      } else {
        section.reference.endChapter = word.chapter
        section.reference.endVerse = word.verse
      }
    }
    const wordKey = wordKeys.get(word.index)
    if (wordKey && highlightedWords.has(wordKey)) section.highlightedCount += 1
  }

  return sections
}

export function getHistoricalPercentages(
  books: { book: string; words: Word[]; wordKeys: Map<number, string> }[],
  references: AliyahReference[],
  highlightedWords: Set<string>,
): HistoricalAliyah[] {
  const verses = new Map<string, { chapter: number; verse: number; total: number; highlighted: number }[]>()
  for (const { book, words, wordKeys } of books) {
    const bookVerses = new Map<string, { chapter: number; verse: number; total: number; highlighted: number }>()
    for (const word of words) {
      if (word.breakType || word.chapter === undefined || word.verse === undefined) continue
      const verseKey = `${word.chapter}:${word.verse}`
      let verse = bookVerses.get(verseKey)
      if (!verse) {
        verse = { chapter: word.chapter, verse: word.verse, total: 0, highlighted: 0 }
        bookVerses.set(verseKey, verse)
      }
      verse.total++
      const key = wordKeys.get(word.index)
      if (key && highlightedWords.has(key)) verse.highlighted++
    }
    verses.set(book, [...bookVerses.values()])
  }

  return references.flatMap((ref) => {
    const bookVerses = verses.get(ref.book)
    if (!bookVerses) throw new Error(`Missing text for ${ref.book}`)
    let total = 0
    let highlighted = 0
    let hasStart = false
    let hasEnd = false
    for (const verse of bookVerses) {
      if (verse.chapter < ref.startChapter || verse.chapter > ref.endChapter ||
          (verse.chapter === ref.startChapter && verse.verse < ref.startVerse) ||
          (verse.chapter === ref.endChapter && verse.verse > ref.endVerse)) continue
      if (verse.chapter === ref.startChapter && verse.verse === ref.startVerse) hasStart = true
      if (verse.chapter === ref.endChapter && verse.verse === ref.endVerse) hasEnd = true
      total += verse.total
      highlighted += verse.highlighted
    }
    if (!hasStart || !hasEnd) throw new Error(`Missing text for ${ref.book} ${ref.startChapter}:${ref.startVerse}`)
    return highlighted ? [{ reference: ref, percentage: (highlighted / total) * 100 }] : []
  })
}

export function getDifficulty(
  percentage: number,
  history: HistoricalAliyah[],
  reference?: AliyahReference,
): 'easy' | 'medium' | 'hard' | null {
  if (!history.length) return null
  const less = history.filter((item) => item.percentage < percentage).length
  const equal = history.filter((item) => item.percentage === percentage).length
  if (history.length >= MIN_CURVE_SAMPLE && reference) {
    const sorted = history.map((item, index) => ({ ...item, index }))
      .sort((a, b) => a.percentage - b.percentage || a.index - b.index)
    const index = sorted.findIndex((item) =>
      item.percentage === percentage &&
      item.reference.book === reference.book &&
      item.reference.startChapter === reference.startChapter &&
      item.reference.startVerse === reference.startVerse &&
      item.reference.endChapter === reference.endChapter &&
      item.reference.endVerse === reference.endVerse
    )
    if (index >= 0) {
      const easyCount = Math.ceil(history.length / 3)
      const mediumCount = Math.ceil((history.length - easyCount) / 2)
      return index < easyCount ? 'easy' : index < easyCount + mediumCount ? 'medium' : 'hard'
    }
  }
  const rank = (less + equal / 2) / history.length
  return rank <= 1 / 3 ? 'easy' : rank >= 2 / 3 ? 'hard' : 'medium'
}
