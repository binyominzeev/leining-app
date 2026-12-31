import { useMemo, useRef, useState } from 'react'
import type { Word } from '../types'
import { useDifficultyHistory } from '../hooks/useDifficultyHistory'
import { getAliyahStats, getDifficulty } from '../utils/aliyahDifficulty'
import { getWordKeys } from '../utils/wordKeys'
import styles from './AliyahStatsDialog.module.css'

type Props = {
  parashaName: string
  words: Word[]
  bookName: string
  highlightedWords: Set<string>
}

export default function AliyahStatsDialog({ parashaName, words, bookName, highlightedWords }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [isOpen, setIsOpen] = useState(false)
  const stats = useMemo(
    () => getAliyahStats(words, getWordKeys(words, bookName), bookName, highlightedWords),
    [words, bookName, highlightedWords],
  )
  const hasAliyahBoundaries = stats.length > 1
  const { history, error, loading, retry } = useDifficultyHistory(isOpen && hasAliyahBoundaries, highlightedWords)

  return (
    <>
      <button
        type="button"
        className={styles.statsButton}
        onClick={() => {
          dialogRef.current?.showModal()
          retry()
          setIsOpen(true)
        }}
        aria-haspopup="dialog"
        aria-label="Highlight statistics"
      >
        📊 <span className={styles.fullLabel}>Highlight statistics</span><span className={styles.shortLabel}>Stats</span>
      </button>
      <dialog ref={dialogRef} className={styles.dialog} aria-labelledby="aliyah-stats-title" dir="ltr" onClose={() => setIsOpen(false)}>
        <div className={styles.dialogHeader}>
          <h2 id="aliyah-stats-title">Highlight statistics — {parashaName}</h2>
          <button
            type="button"
            className={styles.closeButton}
            onClick={() => dialogRef.current?.close()}
            aria-label="Close"
          >
            ×
          </button>
        </div>
        {hasAliyahBoundaries ? (
          <>
          <div className={styles.tableWrapper}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Aliyah</th>
                  <th scope="col">Highlighted</th>
                  <th scope="col">Total words</th>
                  <th scope="col">Percent</th>
                </tr>
              </thead>
              <tbody>
                {stats.map((aliyah) => {
                  const percentage = aliyah.totalCount
                    ? (aliyah.highlightedCount / aliyah.totalCount) * 100
                    : 0
                  const difficulty = aliyah.highlightedCount ? getDifficulty(percentage, history, aliyah.reference) : null
                  return (
                    <tr key={aliyah.label} className={difficulty ? styles[difficulty] : undefined}>
                      <th scope="row">{aliyah.label}</th>
                      <td>{aliyah.highlightedCount}</td>
                      <td>{aliyah.totalCount}</td>
                      <td>{percentage.toFixed(1)}%{difficulty && <span className={styles.difficulty}> — {difficulty}</span>}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <p className={styles.explanation}>
            Difficulty compares highlighted-word percentages with your highlighted aliyot in individual parashot:
            green is easier, red is harder. Unhighlighted aliyot are not rated.
            With at least 30 highlighted aliyot, the reference groups are as equal in size as possible;
            ties are split in Torah order. Other divisions are compared by percentile.
          </p>
          {loading && <p role="status">Loading difficulty comparison…</p>}
          {error && (
            <p role="alert">
              Difficulty comparison unavailable: {error}{' '}
              <button type="button" onClick={retry}>Retry</button>
            </p>
          )}
          {isOpen && !loading && !error && history.length === 0 && <p>No highlighted aliyot are available for comparison.</p>}
          </>
        ) : (
          <p className={styles.unavailable}>
            Aliyah divisions are unavailable for this reading, so statistics by aliyah cannot be displayed.
          </p>
        )}
      </dialog>
    </>
  )
}
