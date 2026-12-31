import { useEffect, useMemo, useState } from 'react'
import { getHistoricalPercentages, parseAliyahReference } from '../utils/aliyahDifficulty'
import { parseSefariaResponse } from '../utils/hebrew'
import { fetchSefariaText, fetchTorahAliyahRefs } from '../utils/sefaria'
import { getWordKeys } from '../utils/wordKeys'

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

export function useDifficultyHistory(enabled: boolean, highlightedWords: Set<string>) {
  const [source, setSource] = useState<DifficultySource | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const needed = enabled && highlightedWords.size > 0

  useEffect(() => {
    if (!needed || source) return
    let active = true
    getDifficultySource().then((data) => {
      if (active) setSource(data)
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Unable to load difficulty data.')
    })
    return () => { active = false }
  }, [needed, source, attempt])

  const history = useMemo(
    () => needed && source ? getHistoricalPercentages(source.books, source.references, highlightedWords) : [],
    [needed, source, highlightedWords],
  )

  return {
    history,
    error,
    loading: needed && !source && !error,
    retry: () => {
      setError(null)
      setAttempt((value) => value + 1)
    },
  }
}
