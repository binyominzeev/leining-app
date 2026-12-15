import type { Word } from '../types'

export type HighlightedVerse = {
  chapter: number
  verse: number
  words: Word[]
}

export function getHighlightedVerses(
  words: Word[],
  wordKeys: Map<number, string>,
  highlightedWords: Set<string>,
  aliyahLabels: string[],
  selectedAliyah: number,
): HighlightedVerse[] | null {
  const markerLabels = new Set(words.filter((word) => word.breakType === 'aliyah').map((word) => word.aliyahLabel))
  if (!aliyahLabels.slice(1).every((label) => markerLabels.has(label))) return null

  const verses = new Map<string, HighlightedVerse & { highlighted: boolean }>()
  let aliyah = 1
  for (const word of words) {
    if (word.breakType === 'aliyah') {
      const markerIndex = aliyahLabels.indexOf(word.aliyahLabel ?? '')
      if (markerIndex >= 1) aliyah = markerIndex + 1
      continue
    }
    if (word.breakType || aliyah !== selectedAliyah || word.chapter === undefined || word.verse === undefined) continue

    const key = `${word.chapter}:${word.verse}`
    let verse = verses.get(key)
    if (!verse) {
      verse = { chapter: word.chapter, verse: word.verse, words: [], highlighted: false }
      verses.set(key, verse)
    }
    verse.words.push(word)
    const wordKey = wordKeys.get(word.index)
    if (wordKey && highlightedWords.has(wordKey)) verse.highlighted = true
  }
  return [...verses.values()].filter((verse) => verse.highlighted)
}
