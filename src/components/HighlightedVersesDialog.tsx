import { Fragment, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Word } from '../types'
import { useDifficultyHistory } from '../hooks/useDifficultyHistory'
import { getAliyahStats, getDifficulty } from '../utils/aliyahDifficulty'
import { ALIYAH_LABELS } from '../utils/sefaria'
import { getHighlightedVerses } from '../utils/highlightedVerses'
import type { HighlightedVerse } from '../utils/highlightedVerses'
import { getWordKeys } from '../utils/wordKeys'
import styles from './HighlightedVersesDialog.module.css'

const difficultyMarks = {
  easy: { dots: '●○○', label: 'Easy' },
  medium: { dots: '●●○', label: 'Medium' },
  hard: { dots: '●●●', label: 'Hard' },
}

type Props = {
  parashaName: string
  words: Word[]
  bookName: string
  highlightedWords: Set<string>
}

const aliyahLabels = ['First', ...Array.from({ length: 6 }, (_, index) => ALIYAH_LABELS[index + 2])]

function VerseList({ verses, wordKeys, highlightedWords }: {
  verses: HighlightedVerse[]
  wordKeys: Map<number, string>
  highlightedWords: Set<string>
}) {
  if (verses.length === 0) return <p>No highlighted verses in this aliyah.</p>

  return (
    <div className={styles.verses} dir="rtl" lang="he">
      {verses.map((verse) => (
        <div key={`${verse.chapter}:${verse.verse}`} className={styles.verse}>
          <span className={styles.reference} dir="ltr">{verse.chapter}:{verse.verse}</span>
          {' '}
          {verse.words.map((word) => (
            <Fragment key={word.index}>
              <span className={highlightedWords.has(wordKeys.get(word.index) ?? '') ? styles.highlighted : undefined}>{word.full}</span>{' '}
            </Fragment>
          ))}
        </div>
      ))}
    </div>
  )
}

export default function HighlightedVersesDialog({ parashaName, words, bookName, highlightedWords }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [isOpen, setIsOpen] = useState(false)
  const [aliyah, setAliyah] = useState(1)
  const wordKeys = useMemo(() => getWordKeys(words, bookName), [words, bookName])
  const versesByAliyah = useMemo(
    () => aliyahLabels.map((_, index) => getHighlightedVerses(words, wordKeys, highlightedWords, aliyahLabels, index + 1)),
    [words, wordKeys, highlightedWords],
  )
  const verses = versesByAliyah[aliyah - 1]
  const { history, error, loading, retry } = useDifficultyHistory(isOpen && verses !== null, highlightedWords)
  const stats = useMemo(
    () => getAliyahStats(words, wordKeys, bookName, highlightedWords),
    [words, wordKeys, bookName, highlightedWords],
  )
  const ratings = aliyahLabels.map((label) => {
    const section = stats.find((item) => item.label === label)
    if (!section?.highlightedCount) return null
    const percentage = (section.highlightedCount / section.totalCount) * 100
    const difficulty = getDifficulty(percentage, history, section.reference)
    return difficulty && { ...difficultyMarks[difficulty], percentage }
  })

  return (
    <>
      <button type="button" className={styles.button} onClick={() => { dialogRef.current?.showModal(); retry(); setIsOpen(true) }} aria-haspopup="dialog">
        Highlighted verses
      </button>
      <dialog ref={dialogRef} className={styles.dialog} aria-labelledby="highlighted-verses-title" onClose={() => setIsOpen(false)}>
        <div className={styles.header}>
          <h2 id="highlighted-verses-title">Highlighted verses — {parashaName}</h2>
          <button type="button" className={styles.close} onClick={() => dialogRef.current?.close()} aria-label="Close">×</button>
        </div>
        {verses === null ? (
          <p>Aliyah divisions are unavailable for this reading.</p>
        ) : (
          <>
            <div className={styles.actions}>
              <label className={styles.selector}>
                Aliyah
                <select value={aliyah} onChange={(event) => setAliyah(Number(event.target.value))}>
                  {aliyahLabels.map((label, index) => <option key={label} value={index + 1}>{label}</option>)}
                </select>
              </label>
              <button type="button" className={styles.button} onClick={() => window.print()} disabled={loading}>Print all aliyot</button>
            </div>
            {loading && <p role="status">Loading difficulty levels…</p>}
            {error && (
              <p role="alert">
                Difficulty levels unavailable: {error} You can still print without them.{' '}
                <button type="button" className={styles.button} onClick={retry}>Retry</button>
              </p>
            )}
            <VerseList verses={verses} wordKeys={wordKeys} highlightedWords={highlightedWords} />
          </>
        )}
      </dialog>
      {isOpen && verses !== null && createPortal(
        <>
          <style media="print">{'@page { margin: 15mm; } html, body { height: auto; background: white; color: black; } #root { display: none; }'}</style>
          <div className={styles.printView}>
            <h1>Highlighted verses — {parashaName}</h1>
            {ratings.some(Boolean) && (
              <ul className={styles.summary} aria-label="Difficulty summary">
                {ratings.map((rating, index) => (
                  <li key={aliyahLabels[index]}>
                    <bdi>{aliyahLabels[index]}</bdi> {rating ? <span aria-label={rating.label}>{rating.dots}</span> : '—'}
                  </li>
                ))}
              </ul>
            )}
            {versesByAliyah.map((aliyahVerses, index) => aliyahVerses !== null && (
              <section key={aliyahLabels[index]} className={styles.printSection}>
                <h2>
                  <bdi>{aliyahLabels[index]}</bdi> aliyah
                  {ratings[index] && (
                    <span className={styles.rating}>
                      <span aria-hidden="true">{ratings[index].dots}</span> {ratings[index].label} · {ratings[index].percentage.toFixed(1)}%
                    </span>
                  )}
                </h2>
                <VerseList verses={aliyahVerses} wordKeys={wordKeys} highlightedWords={highlightedWords} />
              </section>
            ))}
          </div>
        </>,
        document.body,
      )}
    </>
  )
}
