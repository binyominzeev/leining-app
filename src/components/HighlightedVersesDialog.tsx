import { Fragment, useMemo, useRef, useState } from 'react'
import type { Word } from '../types'
import { ALIYAH_LABELS } from '../utils/sefaria'
import { getHighlightedVerses } from '../utils/highlightedVerses'
import { getWordKeys } from '../utils/wordKeys'
import styles from './HighlightedVersesDialog.module.css'

type Props = {
  parashaName: string
  words: Word[]
  bookName: string
  highlightedWords: Set<string>
}

const aliyahLabels = ['First', ...Array.from({ length: 6 }, (_, index) => ALIYAH_LABELS[index + 2])]

export default function HighlightedVersesDialog({ parashaName, words, bookName, highlightedWords }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [aliyah, setAliyah] = useState(1)
  const wordKeys = useMemo(() => getWordKeys(words, bookName), [words, bookName])
  const verses = useMemo(
    () => getHighlightedVerses(words, wordKeys, highlightedWords, aliyahLabels, aliyah),
    [words, wordKeys, highlightedWords, aliyah],
  )

  return (
    <>
      <button type="button" className={styles.button} onClick={() => dialogRef.current?.showModal()} aria-haspopup="dialog">
        Highlighted verses
      </button>
      <dialog ref={dialogRef} className={styles.dialog} aria-labelledby="highlighted-verses-title">
        <div className={styles.header}>
          <h2 id="highlighted-verses-title">Highlighted verses — {parashaName}</h2>
          <button type="button" className={styles.close} onClick={() => dialogRef.current?.close()} aria-label="Close">×</button>
        </div>
        {verses === null ? (
          <p>Aliyah divisions are unavailable for this reading.</p>
        ) : (
          <>
            <label className={styles.selector}>
              Aliyah
              <select value={aliyah} onChange={(event) => setAliyah(Number(event.target.value))}>
                {aliyahLabels.map((label, index) => <option key={label} value={index + 1}>{label}</option>)}
              </select>
            </label>
            {verses.length === 0 ? <p>No highlighted verses in this aliyah.</p> : (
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
            )}
          </>
        )}
      </dialog>
    </>
  )
}
