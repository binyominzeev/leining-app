import { useState, useEffect, useRef, type ReactNode } from 'react'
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
  tapToRevealScroll: boolean
  onTapToRevealScrollChange: (value: boolean) => void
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
  bookmarkAction?: ReactNode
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

export default function Navigation({ onLoad, useRashiFont, onRashiFontChange, rashiFontSize, onRashiFontSizeChange, currentBook, currentChapter, currentVerse, parashaLoaded, currentParashaName, seferTorahMode, scrollFontScale, onScrollFontScaleChange, onSeferTorahModeToggle, hideScrollMarks, onHideScrollMarksChange, tapToRevealScroll, onTapToRevealScrollChange, delayedScrollMarks, onDelayedScrollMarksChange, scrollMarkDelay, onScrollMarkDelayChange, revealAllTaamim, onRevealAllTaamimToggle, showShvaNa, onShowShvaNaChange, showTaamVideo, onShowTaamVideoChange, words, highlightedWords, bookmarkAction }: Props) {
  const [mode, setMode] = useState<Mode>('manual')
  const [book, setBook] = useState('Genesis')
  const [chapter, setChapter] = useState(1)
  const [startVerse, setStartVerse] = useState(1)
  const [parashot, setParashot] = useState<Parasha[]>(STATIC_PARASHOT)
  const [selectedParasha, setSelectedParasha] = useState(STATIC_PARASHOT[0].ref)
  const [megaMenuOpen, setMegaMenuOpen] = useState(false)
  const megaMenuRef = useRef<HTMLDivElement>(null)
  const optionsRef = useRef<HTMLDetailsElement>(null)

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

  useEffect(() => {
    setMode(currentParashaName ? 'parasha' : 'manual')
  }, [currentParashaName])

  useEffect(() => {
    const closeOutside = (event: MouseEvent) => {
      if (optionsRef.current?.open && !optionsRef.current.contains(event.target as Node)) {
        optionsRef.current.open = false
      }
    }
    document.addEventListener('mousedown', closeOutside)
    return () => document.removeEventListener('mousedown', closeOutside)
  }, [])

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
    <nav className={styles.nav} aria-label="Reading navigation">
      <div className={styles.readingHeading}>
        <div>
          <div className={styles.eyebrow}>{currentParashaName ? 'Weekly parasha' : 'Reading'}</div>
          <h2 className={styles.readingTitle}>{currentParashaName || currentBook || 'Choose a reading'}</h2>
          {currentBook && (
            <div className={styles.reference}>
              {currentParashaName && parashot.find((p) => p.en === currentParashaName)?.ref}
              {currentParashaName && ' · '}
              {currentBook} {currentChapter}{currentVerse != null && `:${currentVerse}`}
            </div>
          )}
        </div>
        <div className={styles.readingActions}>
          {bookmarkAction}
          {currentBook && currentChapter != null && currentVerse != null && (
            <a className={styles.sefariaLinkBtn} href={sefariaUrl(currentBook, currentChapter, currentVerse)}
              target="_blank" rel="noopener noreferrer"
              title={`Open in Sefaria: ${currentBook} ${currentChapter}:${currentVerse}`}>
              Sefaria ↗
            </a>
          )}
        </div>
      </div>
      <div className={styles.toolbar}>
      <div className={styles.toolbarMain}>
      <div className={styles.modeToggle}>
        <button
          className={mode === 'manual' ? styles.active : ''}
          aria-pressed={mode === 'manual'}
          onClick={() => setMode('manual')}
        >
          Book / Chapter
        </button>
        <button
          className={mode === 'parasha' ? styles.active : ''}
          aria-pressed={mode === 'parasha'}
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
          {currentParashaIndex >= 0 && (
            <button
              type="button"
              className={styles.parashaNavBtn}
              onClick={() => loadParasha(parashot[currentParashaIndex - 1])}
              disabled={currentParashaIndex === 0}
              title={currentParashaIndex > 0 ? `Previous: ${parashot[currentParashaIndex - 1].en}` : 'This is the first parasha'}
              aria-label={currentParashaIndex > 0 ? `Previous parasha: ${parashot[currentParashaIndex - 1].en}` : 'No previous parasha'}
            >
              ‹ <span>Previous</span>
            </button>
          )}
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
          {currentParashaIndex >= 0 && (
            <button
              type="button"
              className={styles.parashaNavBtn}
              onClick={() => loadParasha(parashot[currentParashaIndex + 1])}
              disabled={currentParashaIndex === parashot.length - 1}
              title={currentParashaIndex < parashot.length - 1 ? `Next: ${parashot[currentParashaIndex + 1].en}` : 'This is the last parasha'}
              aria-label={currentParashaIndex < parashot.length - 1 ? `Next parasha: ${parashot[currentParashaIndex + 1].en}` : 'No next parasha'}
            >
              <span>Next</span> ›
            </button>
          )}
        </div>
      )}

      <details className={styles.options} ref={optionsRef} onKeyDown={(event) => {
        if (event.key === 'Escape' && optionsRef.current?.open) {
          optionsRef.current.open = false
          optionsRef.current.querySelector('summary')?.focus()
          event.stopPropagation()
        }
      }}>
      <summary><span aria-hidden="true">☷</span> Reading options <span className={styles.optionsArrow} aria-hidden="true">⌄</span></summary>
      <div className={styles.optionsContent}>
      <div className={styles.panelHeading}>
        <strong>Reading options</strong>
        <span>Personalize your study view</span>
      </div>
      <div className={styles.optionsGroup}>
      <div className={styles.groupTitle}>Display</div>
      <label className={styles.rashiCheckbox}>
        <span>Rashi script <small>Use the Rashi typeface</small></span>
        <input
          type="checkbox"
          checked={useRashiFont}
          onChange={(e) => onRashiFontChange(e.target.checked)}
        />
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
        <label className={styles.rashiCheckbox}>
          <span>Sefer Torah view <small>Read in scroll layout</small></span>
          <input type="checkbox" checked={!!seferTorahMode} onChange={onSeferTorahModeToggle} />
        </label>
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
            <span>Tap to reveal while paused <small>Long press a word to highlight</small></span>
            <input type="checkbox" checked={tapToRevealScroll} onChange={(e) => onTapToRevealScrollChange(e.target.checked)} />
          </label>
          <label className={styles.rashiCheckbox}>
            <span>Hide vowels and cantillation</span>
            <input type="checkbox" checked={hideScrollMarks} onChange={(e) => onHideScrollMarksChange(e.target.checked)} />
          </label>
          {hideScrollMarks && (
            <>
              <label className={styles.rashiCheckbox}>
                <span>Reveal after a delay</span>
                <input type="checkbox" checked={delayedScrollMarks} onChange={(e) => onDelayedScrollMarksChange(e.target.checked)} />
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
      </div>
      <div className={styles.optionsGroup}>
      <div className={styles.groupTitle}>Study aids</div>
      {onRevealAllTaamimToggle && (
        <label className={styles.rashiCheckbox}
          title={seferTorahMode && hideScrollMarks ? 'Turn off hidden marks to reveal all' : revealAllTaamim ? 'Return to normal view' : 'Show all cantillation marks'}
        >
          <span>Show all cantillation <small>{seferTorahMode && hideScrollMarks ? 'Turn off hidden marks to reveal all' : 'Reveal all marks'}</small></span>
          <input type="checkbox" checked={!!revealAllTaamim} onChange={onRevealAllTaamimToggle} disabled={!!seferTorahMode && hideScrollMarks} />
        </label>
      )}

      {onShowShvaNaChange && (
        <label className={styles.rashiCheckbox} title="Mark vocal shva in study view">
          <span>Vocal shva</span>
          <input
            type="checkbox"
            checked={!!showShvaNa}
            onChange={(e) => onShowShvaNaChange(e.target.checked)}
          />
        </label>
      )}

      {onShowTaamVideoChange && (
        <label className={styles.rashiCheckbox} title="Show cantillation hand-sign videos">
          <span>Hand-sign video</span>
          <input
            type="checkbox"
            checked={!!showTaamVideo}
            onChange={(e) => onShowTaamVideoChange(e.target.checked)}
          />
        </label>
      )}
      </div>
      </div>
      </details>
      </div>
      {parashaLoaded && (
        <div className={styles.toolbarBottom}>
          {currentParashaName && currentBook && (
            <HighlightedVersesDialog parashaName={currentParashaName} words={words} bookName={currentBook} highlightedWords={highlightedWords} />
          )}
        </div>
      )}
      </div>
    </nav>
  )
}
