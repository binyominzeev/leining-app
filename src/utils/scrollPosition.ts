import type { ReadingPosition, Word } from '../types'

type Bounds = { left: number; right: number; top: number; bottom: number }

type PositionedWord = { index: number; bounds: Bounds }

export function trackTouchScroll(target: EventTarget): { canScroll: () => boolean; dispose: () => void } {
  // Browsers can cancel pointer events before reporting movement when native scrolling starts.
  let active = false
  let timer: ReturnType<typeof setTimeout> | null = null
  const start = () => {
    if (timer) clearTimeout(timer)
    active = true
  }
  const end = () => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => { active = false }, 350)
  }
  const click = () => { active = false }
  target.addEventListener('touchstart', start, { passive: true })
  target.addEventListener('touchend', end, { passive: true })
  target.addEventListener('touchcancel', end, { passive: true })
  target.addEventListener('click', click)
  return {
    canScroll: () => active,
    dispose: () => {
      if (timer) clearTimeout(timer)
      target.removeEventListener('touchstart', start)
      target.removeEventListener('touchend', end)
      target.removeEventListener('touchcancel', end)
      target.removeEventListener('click', click)
    },
  }
}

export function firstVisibleColumnWord(
  words: PositionedWord[],
  viewport: Bounds,
  firstColumnRight: number,
  columnWidth: number,
  columnGap: number,
): number | null {
  const step = columnWidth + columnGap
  if (columnWidth <= 0 || step <= 0) return null

  let firstColumn = Infinity
  let firstWord: number | null = null
  for (const { index, bounds } of words) {
    if (bounds.bottom <= viewport.top || bounds.top >= viewport.bottom) continue
    const column = Math.floor((firstColumnRight - (bounds.left + bounds.right) / 2) / step)
    if (column < 0) continue
    const center = firstColumnRight - column * step - columnWidth / 2
    if (center < viewport.left || center > viewport.right) continue
    if (column < firstColumn || (column === firstColumn && (firstWord === null || index < firstWord))) {
      firstColumn = column
      firstWord = index
    }
  }
  return firstWord
}

export function scrollRestoreIndex(
  words: Word[],
  chapter: number,
  verse: number,
  parashaName: string,
  saved: ReadingPosition | null,
): number {
  const word = saved?.parashaName === parashaName ? words[saved.wordIndex] : undefined
  if (word && !word.breakType && word.chapter === chapter && word.verse === verse) return word.index
  return words.findIndex((item) => !item.breakType && item.chapter === chapter && item.verse === verse)
}
