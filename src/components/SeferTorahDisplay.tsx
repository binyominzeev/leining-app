import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import type { Word } from '../types'
import { getWordKeys } from '../utils/wordKeys'
import { firstVisibleColumnWord, trackTouchScroll } from '../utils/scrollPosition'
import styles from './SeferTorahDisplay.module.css'

type Props = {
  words: Word[]
  currentWordIndex: number
  onWordClick: (index: number) => void
  onScrollPositionChange: (index: number) => void
  bookName: string
  highlightedWords: Set<string>
  onToggleHighlight: (key: string) => void
  tapToReveal: boolean
  isPlaying: boolean
  revealAllTaamim: boolean
  hideMarks: boolean
  markDelay: number | null
  fontScale: number
}

export default function SeferTorahDisplay({ words, currentWordIndex, onWordClick, onScrollPositionChange, bookName, highlightedWords, onToggleHighlight, tapToReveal, isPlaying, revealAllTaamim, hideMarks, markDelay, fontScale }: Props) {
  const scrollWrapperRef = useRef<HTMLDivElement | null>(null)
  const columnsContentRef = useRef<HTMLDivElement | null>(null)
  const activeRef = useRef<HTMLSpanElement | null>(null)
  const tooltipRef = useRef<HTMLDivElement | null>(null)
  const [hoveredWord, setHoveredWord] = useState<{ element: HTMLSpanElement; text: string; source: 'mouse' | 'touch' } | null>(null)
  const touchRef = useRef<{ pointerId: number; x: number; y: number; timer: number | null; longPressed: boolean; moved: boolean } | null>(null)
  const scrollPositionRef = useRef(currentWordIndex)
  const scrollCallbackRef = useRef(onScrollPositionChange)
  const scrollTargetRef = useRef<number | null>(null)
  const userScrollingRef = useRef(false)
  const restoreLayoutRef = useRef<(() => void) | null>(null)
  scrollPositionRef.current = currentWordIndex
  scrollCallbackRef.current = onScrollPositionChange
  const [columnNumbers, setColumnNumbers] = useState<{ number: number; left: number; top: number }[]>([])
  const wordKeys = useMemo(() => getWordKeys(words, bookName), [words, bookName])
  const wordOrder = useMemo(() => {
    const order = new Map<number, number>()
    for (const word of words) {
      if (!word.breakType) order.set(word.index, order.size)
    }
    return order
  }, [words])
  const currentOrder = wordOrder.get(currentWordIndex) ??
    words.filter((word) => !word.breakType && word.index < currentWordIndex).length - 1
  useEffect(() => () => {
    if (touchRef.current?.timer !== null && touchRef.current?.timer !== undefined) clearTimeout(touchRef.current.timer)
  }, [])
  useEffect(() => {
    if (isPlaying || !tapToReveal) setHoveredWord((current) => current?.source === 'touch' ? null : current)
  }, [isPlaying, tapToReveal])
  useEffect(() => {
    if (hoveredWord?.source !== 'touch') return
    const dismiss = (event: PointerEvent) => {
      if (event.target !== hoveredWord.element && !hoveredWord.element.contains(event.target as Node)) setHoveredWord(null)
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [hoveredWord])
  useLayoutEffect(() => {
    if (scrollTargetRef.current === currentWordIndex) {
      scrollTargetRef.current = null
      return
    }
    scrollTargetRef.current = null
    if (!userScrollingRef.current) activeRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' })
  }, [currentWordIndex])
  useLayoutEffect(() => {
    const wrapper = scrollWrapperRef.current
    const content = columnsContentRef.current
    if (!wrapper || !content) return

    let positionTimer: ReturnType<typeof setTimeout> | null = null
    let restoreFrame = 0
    let finishTimer: ReturnType<typeof setTimeout> | null = null
    let pointerDown = false
    let pointerStart: { id: number; x: number; y: number } | null = null
    const touchScroll = trackTouchScroll(wrapper)
    let restoring = false
    let lastWidth = wrapper.clientWidth
    let lastHeight = wrapper.clientHeight
    const finishScrolling = () => {
      if (finishTimer) clearTimeout(finishTimer)
      finishTimer = setTimeout(() => {
        if (!pointerDown) userScrollingRef.current = false
      }, 350)
    }
    const startScrolling = () => {
      userScrollingRef.current = true
      finishScrolling()
    }
    const onPointerDown = (event: PointerEvent) => {
      pointerDown = true
      pointerStart = { id: event.pointerId, x: event.clientX, y: event.clientY }
      if (event.target === wrapper) startScrolling()
    }
    const onPointerMove = (event: PointerEvent) => {
      if (pointerStart?.id === event.pointerId && Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) > 3) {
        startScrolling()
        pointerStart = null
      }
    }
    const onPointerEnd = () => {
      pointerDown = false
      pointerStart = null
      finishScrolling()
    }
    const updatePosition = () => {
      positionTimer = null
      const style = getComputedStyle(content)
      const columnWidth = parseFloat(style.columnWidth)
      const columnGap = parseFloat(style.columnGap)
      const firstRight = content.getBoundingClientRect().right - parseFloat(style.paddingRight)
      if (![columnWidth, columnGap, firstRight].every(Number.isFinite)) return
      const positioned = Array.from(content.querySelectorAll<HTMLElement>('[data-word-index]'), (element) => ({
        index: Number(element.dataset.wordIndex),
        bounds: element.getBoundingClientRect(),
      }))
      const index = firstVisibleColumnWord(positioned, wrapper.getBoundingClientRect(), firstRight, columnWidth, columnGap)
      if (index !== null && index !== scrollPositionRef.current) {
        scrollPositionRef.current = index
        scrollTargetRef.current = index
        scrollCallbackRef.current(index)
      }
    }
    const onScroll = () => {
      if (touchScroll.canScroll() && !restoring) startScrolling()
      if (!userScrollingRef.current || restoring) return
      finishScrolling()
      if (positionTimer) clearTimeout(positionTimer)
      // Avoid reflowing the text on every frame of a touch momentum scroll.
      positionTimer = setTimeout(updatePosition, 120)
    }
    const flushPosition = () => {
      if (!positionTimer) return
      clearTimeout(positionTimer)
      updatePosition()
    }
    const restoreLayout = () => {
      if (positionTimer) clearTimeout(positionTimer)
      positionTimer = null
      if (finishTimer) clearTimeout(finishTimer)
      finishTimer = null
      pointerDown = false
      pointerStart = null
      userScrollingRef.current = false
      const word = content.querySelector<HTMLElement>(`[data-word-index="${scrollPositionRef.current}"]`)
      if (!word) return
      const style = getComputedStyle(content)
      const columnWidth = parseFloat(style.columnWidth)
      const columnGap = parseFloat(style.columnGap)
      const paddingRight = parseFloat(style.paddingRight)
      const firstRight = content.getBoundingClientRect().right - paddingRight
      const rect = word.getBoundingClientRect()
      const step = columnWidth + columnGap
      if (![columnWidth, columnGap, paddingRight, firstRight, step].every(Number.isFinite) || step <= 0) return
      const column = Math.max(0, Math.floor((firstRight - (rect.left + rect.right) / 2) / step))
      const delta = firstRight - column * step - (wrapper.getBoundingClientRect().right - paddingRight)
      // Restore the word's column rather than an obsolete pixel scroll offset.
      restoring = true
      wrapper.scrollTo({ left: wrapper.scrollLeft + delta, behavior: 'auto' })
      cancelAnimationFrame(restoreFrame)
      restoreFrame = requestAnimationFrame(() => { restoring = false })
    }
    restoreLayoutRef.current = restoreLayout
    const observer = new ResizeObserver(() => {
      if (lastWidth === wrapper.clientWidth && lastHeight === wrapper.clientHeight) return
      lastWidth = wrapper.clientWidth
      lastHeight = wrapper.clientHeight
      restoreLayout()
    })
    observer.observe(wrapper)
    wrapper.addEventListener('wheel', startScrolling, { passive: true })
    wrapper.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerEnd)
    window.addEventListener('pointercancel', onPointerEnd)
    wrapper.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('pagehide', flushPosition)
    document.fonts.addEventListener('loadingdone', restoreLayout)
    return () => {
      restoreLayoutRef.current = null
      observer.disconnect()
      wrapper.removeEventListener('wheel', startScrolling)
      wrapper.removeEventListener('pointerdown', onPointerDown)
      touchScroll.dispose()
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerEnd)
      window.removeEventListener('pointercancel', onPointerEnd)
      wrapper.removeEventListener('scroll', onScroll)
      window.removeEventListener('pagehide', flushPosition)
      document.fonts.removeEventListener('loadingdone', restoreLayout)
      if (finishTimer) clearTimeout(finishTimer)
      if (positionTimer) clearTimeout(positionTimer)
      cancelAnimationFrame(restoreFrame)
      userScrollingRef.current = false
    }
  }, [])
  useLayoutEffect(() => {
    restoreLayoutRef.current?.()
  }, [fontScale, hideMarks, markDelay, revealAllTaamim])
  useLayoutEffect(() => {
    const wrapper = scrollWrapperRef.current
    const content = columnsContentRef.current
    if (!wrapper || !content) return

    let frame = 0
    let columnIndexes = new Set<number>()
    const updateColumnNumbers = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const wrapperRect = wrapper.getBoundingClientRect()
        const contentRect = content.getBoundingClientRect()
        const contentStyle = getComputedStyle(content)
        const columnWidth = parseFloat(contentStyle.columnWidth)
        const columnGap = parseFloat(contentStyle.columnGap)
        if (!Number.isFinite(columnWidth) || !Number.isFinite(columnGap)) return

        const firstColumnRight = contentRect.right - parseFloat(contentStyle.paddingRight)
        const step = columnWidth + columnGap
        setColumnNumbers([...columnIndexes]
          .filter((index) => {
            const center = firstColumnRight - columnWidth / 2 - index * step
            return center >= wrapperRect.left && center <= wrapperRect.right
          })
          .sort((a, b) => a - b)
          .map((index) => ({
            number: index + 1,
            left: firstColumnRight - columnWidth / 2 - index * step,
            top: wrapperRect.bottom - 18,
          })))
      })
    }
    const measureColumns = () => {
      const contentRect = content.getBoundingClientRect()
      const contentStyle = getComputedStyle(content)
      const columnWidth = parseFloat(contentStyle.columnWidth)
      const columnGap = parseFloat(contentStyle.columnGap)
      if (!Number.isFinite(columnWidth) || !Number.isFinite(columnGap)) return

      const firstColumnRight = contentRect.right - parseFloat(contentStyle.paddingRight)
      const step = columnWidth + columnGap
      columnIndexes = new Set()
      content.querySelectorAll<HTMLElement>(`.${styles.word}`).forEach((word) => {
        const rect = word.getBoundingClientRect()
        const index = Math.floor((firstColumnRight - (rect.left + rect.right) / 2) / step)
        if (index >= 0) columnIndexes.add(index)
      })
      updateColumnNumbers()
    }

    const resizeObserver = new ResizeObserver(measureColumns)
    resizeObserver.observe(wrapper)
    resizeObserver.observe(content)
    wrapper.addEventListener('scroll', updateColumnNumbers)
    window.addEventListener('resize', updateColumnNumbers)
    measureColumns()
    return () => {
      cancelAnimationFrame(frame)
      resizeObserver.disconnect()
      wrapper.removeEventListener('scroll', updateColumnNumbers)
      window.removeEventListener('resize', updateColumnNumbers)
    }
  }, [words, fontScale])
  useLayoutEffect(() => {
    if (!hoveredWord || !tooltipRef.current) return
    const tooltip = tooltipRef.current
    const updatePosition = () => {
      const { element } = hoveredWord
      if (!element.isConnected || !words.some((word) => String(word.index) === element.dataset.wordIndex && word.full === hoveredWord.text) || (hoveredWord.source === 'mouse' && !element.matches(':hover'))) {
        setHoveredWord(null)
        return
      }
      tooltip.style.fontSize = `${parseFloat(getComputedStyle(element).fontSize) * 1.5}px`
      const wordRect = element.getBoundingClientRect()
      const tooltipRect = tooltip.getBoundingClientRect()
      const margin = 8
      const left = Math.max(margin, Math.min(
        wordRect.left + wordRect.width / 2 - tooltipRect.width / 2,
        document.documentElement.clientWidth - tooltipRect.width - margin,
      ))
      const above = wordRect.top - tooltipRect.height - margin
      const top = above >= margin ? above : wordRect.bottom + margin
      tooltip.style.left = `${left}px`
      tooltip.style.top = `${Math.max(margin, Math.min(top, document.documentElement.clientHeight - tooltipRect.height - margin))}px`
      tooltip.style.visibility = 'visible'
    }
    updatePosition()
    const handleScroll = () => {
      if (hoveredWord.source === 'touch') setHoveredWord(null)
      else updatePosition()
    }
    window.addEventListener('scroll', handleScroll, true)
    window.addEventListener('resize', updatePosition)
    return () => {
      window.removeEventListener('scroll', handleScroll, true)
      window.removeEventListener('resize', updatePosition)
    }
  }, [hoveredWord, fontScale, words, currentWordIndex, hideMarks, markDelay, revealAllTaamim])
  const fontStyle: CSSProperties & { '--sefer-font-scale': number } = { '--sefer-font-scale': fontScale / 100 }

  if (words.length === 0) {
    return <div className={styles.empty}>Select a passage to read</div>
  }

  return (
    <div ref={scrollWrapperRef} className={styles.scrollWrapper}>
      <div
        ref={columnsContentRef}
        className={styles.columnsContent}
        style={fontStyle}
      >
        {words.map((word) => {
          if (word.breakType === 'petuchah') {
            return <span key={word.index} className={styles.petuchahBreak} />
          }
          if (word.breakType === 'setumah') {
            return <span key={word.index} className={styles.setumahBreak} />
          }
          if (word.breakType === 'aliyah') {
            return (
              <span key={word.index} className={styles.aliyahMarker} dir="ltr">
                {word.aliyahLabel}
              </span>
            )
          }
          const isActive = word.index === currentWordIndex
          const isPast = word.index < currentWordIndex
          const wordKey = wordKeys.get(word.index) ?? ''
          const order = wordOrder.get(word.index) ?? 0
          const showMarks = hideMarks
            ? markDelay !== null && isPast && order <= currentOrder - markDelay
            : revealAllTaamim || isPast || isActive
          return (
            <Fragment key={word.index}>
              <span
                lang="he"
                ref={isActive ? activeRef : undefined}
                className={[styles.word, isActive ? styles.active : '', isPast ? styles.past : '', highlightedWords.has(wordKey) ? styles.highlighted : '', hoveredWord?.source === 'touch' && hoveredWord.element.dataset.wordIndex === String(word.index) ? styles.touchPreview : ''].filter(Boolean).join(' ')}
                data-word-index={word.index}
                onMouseEnter={(event) => {
                  if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
                    setHoveredWord({ element: event.currentTarget, text: word.full, source: 'mouse' })
                  }
                }}
                onMouseLeave={() => setHoveredWord((current) => current?.source === 'mouse' ? null : current)}
                onPointerDown={(event) => {
                  if (touchRef.current?.timer != null) clearTimeout(touchRef.current.timer)
                  touchRef.current = null
                  if (event.pointerType !== 'touch' || !event.isPrimary) return
                  const touch = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, timer: null as number | null, longPressed: false, moved: false }
                  touch.timer = window.setTimeout(() => {
                    touch.timer = null
                    touch.longPressed = true
                    setHoveredWord(null)
                    onToggleHighlight(wordKey)
                  }, 500)
                  touchRef.current = touch
                }}
                onPointerMove={(event) => {
                  const touch = touchRef.current
                  if (touch && touch.pointerId === event.pointerId && Math.hypot(event.clientX - touch.x, event.clientY - touch.y) > 10) {
                    if (touch.timer !== null) clearTimeout(touch.timer)
                    touch.timer = null
                    touch.moved = true
                  }
                }}
                onPointerUp={(event) => {
                  const touch = touchRef.current
                  if (touch && touch.pointerId === event.pointerId && touch.timer !== null) {
                    clearTimeout(touch.timer)
                    touch.timer = null
                  }
                }}
                onPointerCancel={() => {
                  const touch = touchRef.current
                  if (touch) {
                    if (touch.timer !== null) clearTimeout(touch.timer)
                    touch.timer = null
                    touch.moved = true
                  }
                }}
                onClick={(event) => {
                  const touch = touchRef.current
                  if (event.detail !== 0 && (touch?.longPressed || touch?.moved)) return
                  if (event.detail !== 0 && touch && tapToReveal && !isPlaying) {
                    const element = event.currentTarget
                    setHoveredWord((current) => current?.source === 'touch' && current.element === element ? null : { element, text: word.full, source: 'touch' })
                  } else {
                    onWordClick(word.index)
                  }
                }}
                onContextMenu={(event) => {
                  event.preventDefault()
                  const touch = touchRef.current
                  if (!touch) {
                    onToggleHighlight(wordKey)
                  } else if (!touch.longPressed && !touch.moved) {
                    if (touch.timer !== null) clearTimeout(touch.timer)
                    touch.timer = null
                    touch.longPressed = true
                    setHoveredWord(null)
                    onToggleHighlight(wordKey)
                  }
                }}
                role="button"
                aria-label={showMarks ? word.full : word.plain}
                tabIndex={0}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') onWordClick(word.index)
                  if (event.key === ' ') event.preventDefault()
                }}
              >
                {showMarks ? word.full : (
                  <span className={styles.preview}>
                    <span className={styles.plain}>{word.plain}</span>
                    <span className={styles.full} aria-hidden="true">{word.full}</span>
                  </span>
                )}
              </span>
              {' '}
            </Fragment>
          )
        })}
      </div>
      {hoveredWord && createPortal(
        <div ref={tooltipRef} className={styles.wordTooltip} dir="rtl" aria-hidden="true">
          {hoveredWord.text}
        </div>,
        document.body,
      )}
      {columnNumbers.length > 0 && createPortal(
        columnNumbers.map(({ number, left, top }) => (
          <span key={number} className={styles.columnNumber} style={{ left, top }} aria-hidden="true">
            {number}
          </span>
        )),
        document.body,
      )}
    </div>
  )
}
