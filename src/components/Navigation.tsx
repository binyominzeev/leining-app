import { useState, useEffect, useRef } from 'react'
import { TANACH_BOOKS, STATIC_PARASHOT, fetchParashot, type Parasha } from '../utils/sefaria'
import styles from './Navigation.module.css'
import { MAX_SCROLL_FONT_SCALE, MIN_SCROLL_FONT_SCALE, SCROLL_FONT_SCALE_STEP } from '../config/scrollConfig'
import type { Word } from '../types'
import HighlightedVersesDialog from './HighlightedVersesDialog'

const TORAH_BOOKS = ['Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy'] as const

type Props = {
  onLoad: (ref: string, book: string, chapter: number, startVerse: number, parashaName?: string, aliyotRefs?: string[]) => void
  useRashiFont: boolean
  onRashiFontChange: (value: boolean) => void
  rashiFontSize: number
  onRashiFontSizeChange: (size: number) => void
  currentBook?: string
  currentChapter?: number
  currentVerse?: number
  parashaLoaded?: boolean
  currentParashaName?: string | null
  seferTorahMode?: boolean
  scrollFontScale: number
  onScrollFontScaleChange: (value: number) => void
  onSeferTorahModeToggle?: () => void
  hideScrollMarks: boolean
  onHideScrollMarksChange: (value: boolean) => void
  delayedScrollMarks: boolean
  onDelayedScrollMarksChange: (value: boolean) => void
  scrollMarkDelay: string
  onScrollMarkDelayChange: (value: string) => void
  revealAllTaamim?: boolean
  onRevealAllTaamimToggle?: () => void
  showShvaNa?: boolean
  onShowShvaNaChange?: (value: boolean) => void
  showTaamVideo?: boolean
  onShowTaamVideoChange?: (value: boolean) => void
  words: Word[]
  highlightedWords: Set<string>
}

type Mode = 'manual' | 'parasha'

/** Build a Sefaria URL for a given book, chapter and verse.
 *  Sefaria URLs use underscores for spaces in book names, e.g.
 *  https://www.sefaria.org/I_Samuel.1.1
 */
function sefariaUrl(book: string, chapter: number, verse: number): string {
  // Sefaria uses underscores in book-name slugs (not %20 or +)
  const bookSlug = book.replace(/ /g, '_')
  return `https://www.sefaria.org/${bookSlug}.${chapter}.${verse}`
}

export default function Navigation({ onLoad, useRashiFont, onRashiFontChange, rashiFontSize, onRashiFontSizeChange, currentBook, currentChapter, currentVerse, parashaLoaded, currentParashaName, seferTorahMode, scrollFontScale, onScrollFontScaleChange, onSeferTorahModeToggle, hideScrollMarks, onHideScrollMarksChange, delayedScrollMarks, onDelayedScrollMarksChange, scrollMarkDelay, onScrollMarkDelayChange, revealAllTaamim, onRevealAllTaamimToggle, showShvaNa, onShowShvaNaChange, showTaamVideo, onShowTaamVideoChange, words, highlightedWords }: Props) {
  const [mode, setMode] = useState<Mode>('manual')
  const [book, setBook] = useState('Genesis')
  const [chapter, setChapter] = useState(1)
  const [startVerse, setStartVerse] = useState(1)
  const [parashot, setParashot] = useState<Parasha[]>(STATIC_PARASHOT)
  const [selectedParasha, setSelectedParasha] = useState(STATIC_PARASHOT[0].ref)
  const [megaMenuOpen, setMegaMenuOpen] = useState(false)
  const megaMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    fetchParashot()
      .then(setParashot)
      .catch(() => setParashot(STATIC_PARASHOT))
  }, [])

  // Sync dropdowns when the loaded book/chapter changes (e.g. from URL)
  useEffect(() => {
    if (currentBook && TANACH_BOOKS.some((b) => b.name === currentBook)) {
      setBook(currentBook)
    }
  }, [currentBook])

  useEffect(() => {
    if (currentChapter && currentChapter >= 1) {
      setChapter(currentChapter)
    }
  }, [currentChapter])

  // Close mega menu when clicking outside (only while open)
  useEffect(() => {
    if (!megaMenuOpen) return
    const handleClickOutside = (e: MouseEvent) => {
      if (megaMenuRef.current && !megaMenuRef.current.contains(e.target as Node)) {
        setMegaMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [megaMenuOpen])

  // Group parashot by Torah book in canonical order
  const parashotByBook = TORAH_BOOKS.map((bookName) => ({
    book: bookName,
    parashot: parashot.filter((p) => p.book === bookName),
  }))

  const selectedParashaObj = parashot.find((p) => p.ref === selectedParasha)
  const currentParashaIndex = parashot.findIndex((p) => p.en === currentParashaName)

  const selectedBook = TANACH_BOOKS.find((b) => b.name === book)
  const maxChapters = selectedBook?.chapters ?? 1

  const handleManualLoad = () => {
    const ref = `${book} ${chapter}`
    onLoad(ref, book, chapter, startVerse)
  }

  useEffect(() => {
    const currentParasha = parashot.find((p) => p.en === currentParashaName)
    if (currentParasha) setSelectedParasha(currentParasha.ref)
  }, [currentParashaName, parashot])

  const loadParasha = (p: Parasha) => {
    // Parse the first chapter/verse from the parasha ref
    // e.g. "Genesis 1:1-6:8" -> book=Genesis, chapter=1, verse=1
    const match = p.ref.match(/^(.+?)\s+(\d+):(\d+)/)
    const pBook = match ? match[1] : p.book
    const pChapter = match ? parseInt(match[2]) : 1
    const pVerse = match ? parseInt(match[3]) : 1
    setSelectedParasha(p.ref)
    onLoad(p.ref, pBook, pChapter, pVerse, p.en, p.aliyotRefs)
  }

  const handleParashaLoad = () => {
    const p = parashot.find((p) => p.ref === selectedParasha)
    if (p) loadParasha(p)
  }

  return (
    <div className={styles.nav}>
      <div className={styles.modeToggle}>
        <button
          className={mode === 'manual' ? styles.active : ''}
          onClick={() => setMode('manual')}
        >
          Book / Chapter
        </button>
        <button
          className={mode === 'parasha' ? styles.active : ''}
          onClick={() => setMode('parasha')}
        >
          Weekly Parasha
        </button>
      </div>

      {mode === 'manual' ? (
        <div className={styles.manualForm}>
          <select
            aria-label="Book"
            value={book}
            onChange={(e) => { setBook(e.target.value); setChapter(1); setStartVerse(1) }}
            className={styles.select}
          >
            {TANACH_BOOKS.map((b) => (
              <option key={b.name} value={b.name}>
                {b.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Chapter"
            value={chapter}
            onChange={(e) => { setChapter(Number(e.target.value)); setStartVerse(1) }}
            className={styles.select}
          >
            {Array.from({ length: maxChapters }, (_, i) => i + 1).map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <input
            type="number"
            min={1}
            max={999}
            value={startVerse}
            onChange={(e) => setStartVerse(Number(e.target.value))}
            className={styles.verseInput}
            aria-label="Starting verse"
            placeholder="Verse"
          />
          <button className={styles.loadBtn} onClick={handleManualLoad}>
            Load
          </button>
        </div>
      ) : (
        <div className={styles.parashaForm}>
          <div className={styles.megaMenuWrapper} ref={megaMenuRef}>
            <button
              className={styles.megaMenuBtn}
              onClick={() => setMegaMenuOpen((o) => !o)}
              aria-haspopup="true"
              aria-expanded={megaMenuOpen}
            >
              {selectedParashaObj
                ? selectedParashaObj.en
                : 'Select a parasha'}
              <span className={styles.megaMenuArrow}>{megaMenuOpen ? '▲' : '▼'}</span>
            </button>

            {megaMenuOpen && (
              <div className={styles.megaMenu} role="listbox">
                <div className={styles.megaMenuGrid}>
                  {parashotByBook.map(({ book: bookName, parashot: bookParashot }) => (
                    <div key={bookName} className={styles.megaMenuColumn}>
                      <div className={styles.megaMenuBookHeader}>
                        <span className={styles.megaMenuBookHe}>{bookName}</span>
                      </div>
                      {bookParashot.map((p) => (
                        <button
                          key={p.ref}
                          role="option"
                          aria-selected={p.ref === selectedParasha}
                          className={
                            p.ref === selectedParasha
                              ? `${styles.megaMenuParasha} ${styles.megaMenuParashaSelected}`
                              : styles.megaMenuParasha
                          }
                          onClick={() => {
                            setSelectedParasha(p.ref)
                            setMegaMenuOpen(false)
                          }}
                        >
                          <span className={styles.megaMenuParashaHe}>{p.en}</span>
                        </button>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <button className={styles.loadBtn} onClick={handleParashaLoad}>
            Load
          </button>
        </div>
      )}

      {parashaLoaded && currentParashaIndex >= 0 && (
        <div className={styles.parashaNavigation} role="group" aria-label="Parasha navigation">
          <button
            type="button"
            className={styles.parashaNavBtn}
            onClick={() => loadParasha(parashot[currentParashaIndex - 1])}
            disabled={currentParashaIndex === 0}
          >
            ◀ Previous parasha
          </button>
          <button
            type="button"
            className={styles.parashaNavBtn}
            onClick={() => loadParasha(parashot[currentParashaIndex + 1])}
            disabled={currentParashaIndex === parashot.length - 1}
          >
            Next parasha ▶
          </button>
        </div>
      )}

      <details className={styles.options}>
      <summary>Reading options</summary>
      <div className={styles.optionsContent}>
      <label className={styles.rashiCheckbox}>
        <input
          type="checkbox"
          checked={useRashiFont}
          onChange={(e) => onRashiFontChange(e.target.checked)}
        />
        Rashi script
      </label>
      {useRashiFont && (
        <label className={styles.rashiSizeLabel}>
          Size:
          <input
            type="number"
            min={1.5}
            max={6}
            step={0.1}
            value={rashiFontSize}
            onChange={(e) => onRashiFontSizeChange(Number(e.target.value))}
            className={styles.rashiSizeInput}
          />
          rem
        </label>
      )}

      {parashaLoaded && onSeferTorahModeToggle && (
        <button
          className={[styles.seferTorahBtn, seferTorahMode ? styles.seferTorahBtnActive : ''].filter(Boolean).join(' ')}
          onClick={onSeferTorahModeToggle}
          title={seferTorahMode ? 'Return to normal view' : 'Sefer Torah view'}
          aria-label={seferTorahMode ? 'Return to normal view' : 'Sefer Torah view'}
          aria-pressed={seferTorahMode}
        >
          📜
        </button>
      )}

      {seferTorahMode && (
        <>
          <div className={styles.scrollFontSize} role="group" aria-label="Sefer Torah font size">
            <span>Font size:</span>
            <button type="button" className={styles.seferTorahBtn} aria-label="Decrease font size" disabled={scrollFontScale <= MIN_SCROLL_FONT_SCALE} onClick={() => onScrollFontScaleChange(Math.max(MIN_SCROLL_FONT_SCALE, scrollFontScale - SCROLL_FONT_SCALE_STEP))}>−</button>
            <span dir="ltr">{scrollFontScale}%</span>
            <button type="button" className={styles.seferTorahBtn} aria-label="Increase font size" disabled={scrollFontScale >= MAX_SCROLL_FONT_SCALE} onClick={() => onScrollFontScaleChange(Math.min(MAX_SCROLL_FONT_SCALE, scrollFontScale + SCROLL_FONT_SCALE_STEP))}>+</button>
          </div>
          <label className={styles.rashiCheckbox}>
            <input type="checkbox" checked={hideScrollMarks} onChange={(e) => onHideScrollMarksChange(e.target.checked)} />
            Hide vowels and cantillation
          </label>
          {hideScrollMarks && (
            <>
              <label className={styles.rashiCheckbox}>
                <input type="checkbox" checked={delayedScrollMarks} onChange={(e) => onDelayedScrollMarksChange(e.target.checked)} />
                Reveal after a delay
              </label>
              {delayedScrollMarks && (
                <label className={styles.rashiSizeLabel}>
                  Delay in words:
                  <input
                    className={styles.rashiSizeInput}
                    type="number"
                    min={1}
                    step={1}
                    value={scrollMarkDelay}
                    required
                    aria-invalid={scrollMarkDelay.trim() === '' || !Number.isSafeInteger(Number(scrollMarkDelay)) || Number(scrollMarkDelay) < 1}
                    onChange={(e) => onScrollMarkDelayChange(e.currentTarget.value)}
                  />
                  {(scrollMarkDelay.trim() === '' || !Number.isSafeInteger(Number(scrollMarkDelay)) || Number(scrollMarkDelay) < 1) && (
                    <span role="alert">Enter a positive whole number</span>
                  )}
                </label>
              )}
            </>
          )}
        </>
      )}

      {onRevealAllTaamimToggle && (
        <button
          className={[styles.seferTorahBtn, revealAllTaamim ? styles.seferTorahBtnActive : ''].filter(Boolean).join(' ')}
          onClick={onRevealAllTaamimToggle}
          disabled={!!seferTorahMode && hideScrollMarks}
          title={seferTorahMode && hideScrollMarks ? 'Turn off hidden marks to reveal all' : revealAllTaamim ? 'Return to normal view' : 'Show all cantillation marks'}
          aria-pressed={revealAllTaamim}
        >
          {revealAllTaamim ? 'Hide' : 'Show all'}
        </button>
      )}

      {onShowShvaNaChange && (
        <label className={styles.rashiCheckbox} title="Mark vocal shva in study view">
          <input
            type="checkbox"
            checked={!!showShvaNa}
            onChange={(e) => onShowShvaNaChange(e.target.checked)}
          />
          Vocal shva
        </label>
      )}

      {onShowTaamVideoChange && (
        <label className={styles.rashiCheckbox} title="Show cantillation hand-sign videos">
          <input
            type="checkbox"
            checked={!!showTaamVideo}
            onChange={(e) => onShowTaamVideoChange(e.target.checked)}
          />
          Hand-sign video
        </label>
      )}
      {parashaLoaded && currentParashaName && currentBook && (
        <HighlightedVersesDialog parashaName={currentParashaName} words={words} bookName={currentBook} highlightedWords={highlightedWords} />
      )}
      </div>
      </details>

      {currentBook && currentChapter != null && currentVerse != null && (
        <a
          className={styles.sefariaLinkBtn}
          href={sefariaUrl(currentBook, currentChapter, currentVerse)}
          target="_blank"
          rel="noopener noreferrer"
          title={`Open in Sefaria: ${currentBook} ${currentChapter}:${currentVerse}`}
        >
          🔗 Sefaria
        </a>
      )}
    </div>
  )
}
