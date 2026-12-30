type Bounds = { left: number; right: number; top: number; bottom: number }

type PositionedWord = { index: number; bounds: Bounds }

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
