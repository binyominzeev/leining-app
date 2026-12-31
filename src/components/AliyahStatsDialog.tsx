import { useEffect, useMemo, useRef, useState } from 'react'
import type { Word } from '../types'
import { getDifficulty, getHistoricalPercentages, parseAliyahReference } from '../utils/aliyahDifficulty'
import type { AliyahReference } from '../utils/aliyahDifficulty'
import { parseSefariaResponse } from '../utils/hebrew'
import { fetchSefariaText, fetchTorahAliyahRefs } from '../utils/sefaria'
import { getWordKeys } from '../utils/wordKeys'
import styles from './AliyahStatsDialog.module.css'

type Props = {
  parashaName: string
  words: Word[]
  bookName: string
  highlightedWords: Set<string>
}

type AliyahStats = {
  label: string
  highlightedCount: number
  totalCount: number
  reference?: AliyahReference
}

const torahBooks = ['Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy']

async function loadDifficultySource() {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 20_000)
  try {
    const [refs, ...texts] = await Promise.all([
      fetchTorahAliyahRefs(controller.signal),
      ...torahBooks.map((book) => fetchSefariaText(book, controller.signal)),
    ])
    const books = texts.map((text, index) => {
      if (!Array.isArray(text.he) || !Array.isArray(text.he[0])) {
        throw new Error(`Unexpected text format for ${torahBooks[index]}`)
      }
      const words = parseSefariaResponse(text.he, 1, 1)
      if (!words.length) throw new Error(`Missing text for ${torahBooks[index]}`)
      return { book: torahBooks[index], words, wordKeys: getWordKeys(words, torahBooks[index]) }
    })
    const references = refs.map(parseAliyahReference)
    getHistoricalPercentages(books, references, new Set())
    return { books, references }
  } catch (error) {
    if (controller.signal.aborted) throw new Error('Loading timed out.')
    throw error
  } finally {
    clearTimeout(timeout)
    controller.abort()
  }
}

type DifficultySource = Awaited<ReturnType<typeof loadDifficultySource>>
let sourcePromise: Promise<DifficultySource> | null = null

function getDifficultySource() {
  if (!sourcePromise) {
    sourcePromise = loadDifficultySource().catch((error: unknown) => {
      sourcePromise = null
      throw error
    })
  }
  return sourcePromise
}

export default function AliyahStatsDialog({ parashaName, words, bookName, highlightedWords }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [isOpen, setIsOpen] = useState(false)
  const [source, setSource] = useState<DifficultySource | null>(null)
  const [sourceError, setSourceError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const stats = useMemo(() => {
    const wordKeys = getWordKeys(words, bookName)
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
  }, [words, bookName, highlightedWords])
  const hasAliyahBoundaries = stats.length > 1
  useEffect(() => {
    if (!isOpen || !hasAliyahBoundaries || !highlightedWords.size || source) return
    let active = true
    getDifficultySource().then((data) => {
      if (active) setSource(data)
    }).catch((error: unknown) => {
      if (active) setSourceError(error instanceof Error ? error.message : 'Unable to load difficulty data.')
    })
    return () => { active = false }
  }, [isOpen, hasAliyahBoundaries, highlightedWords.size, source, attempt])
  const history = useMemo(
    () => source ? getHistoricalPercentages(source.books, source.references, highlightedWords) : [],
    [source, highlightedWords],
  )

  return (
    <>
      <button
        type="button"
        className={styles.statsButton}
        onClick={() => {
          dialogRef.current?.showModal()
          setSourceError(null)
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
          {highlightedWords.size > 0 && !source && !sourceError && <p role="status">Loading difficulty comparison…</p>}
          {sourceError && (
            <p role="alert">
              Difficulty comparison unavailable: {sourceError}{' '}
              <button type="button" onClick={() => { setSourceError(null); setAttempt((value) => value + 1) }}>Retry</button>
            </p>
          )}
          {source && history.length === 0 && <p>No highlighted aliyot are available for comparison.</p>}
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
