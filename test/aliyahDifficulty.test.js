import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

const source = readFileSync(new URL('../src/utils/aliyahDifficulty.ts', import.meta.url), 'utf8')
const javascript = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText
const { parseAliyahReference, getHistoricalPercentages, getDifficulty } =
  await import(`data:text/javascript;base64,${Buffer.from(javascript).toString('base64')}`)

test('parses cross-chapter and abbreviated Sefaria ranges', () => {
  assert.deepEqual(parseAliyahReference('Genesis 1:31-2:3'), {
    book: 'Genesis', startChapter: 1, startVerse: 31, endChapter: 2, endVerse: 3,
  })
  assert.deepEqual(parseAliyahReference('Deuteronomy 33:1–7'), {
    book: 'Deuteronomy', startChapter: 33, startVerse: 1, endChapter: 33, endVerse: 7,
  })
  assert.throws(() => parseAliyahReference('Genesis 2:3-1:1'))
})

test('history includes highlighted aliyot only, using full word counts and verse boundaries', () => {
  const words = [
    { index: 0, chapter: 1, verse: 1 },
    { index: 1, chapter: 1, verse: 1 },
    { index: 2, chapter: 1, verse: 1, breakType: 'petuchah' },
    { index: 3, chapter: 1, verse: 2 },
    { index: 4, chapter: 2, verse: 1 },
    { index: 5, chapter: 2, verse: 1 },
  ]
  const books = [{ book: 'Genesis', words, wordKeys: new Map([[0, 'a'], [1, 'b'], [3, 'c'], [4, 'd'], [5, 'e']]) }]
  const refs = ['Genesis 1:1-1:2', 'Genesis 2:1-2:1'].map(parseAliyahReference)
  assert.deepEqual(getHistoricalPercentages(books, refs, new Set(['a', 'd', 'e'])), [
    { reference: refs[0], percentage: (1 / 3) * 100 },
    { reference: refs[1], percentage: 100 },
  ])
  assert.deepEqual(getHistoricalPercentages(books, refs, new Set(['a'])), [
    { reference: refs[0], percentage: (1 / 3) * 100 },
  ])
  assert.deepEqual(getHistoricalPercentages(books, refs, new Set()), [])
  assert.throws(() => getHistoricalPercentages(books, [parseAliyahReference('Genesis 1:1-1:3')], new Set()))
})

test('difficulty uses relative thirds with shared ranks for ties and a neutral single sample', () => {
  const history = (values) => values.map((percentage) => ({ percentage }))
  assert.equal(getDifficulty(10, history([10, 20, 30])), 'easy')
  assert.equal(getDifficulty(20, history([10, 20, 30])), 'medium')
  assert.equal(getDifficulty(30, history([10, 20, 30])), 'hard')
  assert.equal(getDifficulty(20, history([20, 20, 20])), 'medium')
  assert.equal(getDifficulty(20, history([20])), 'medium')
  assert.equal(getDifficulty(1, history([20])), 'easy')
  assert.equal(getDifficulty(30, history([20])), 'hard')
  assert.equal(getDifficulty(10, []), null)
})

test('30 or more reference aliyot are split into balanced groups, including ties', () => {
  for (const count of [30, 31, 32, 90]) {
    const history = Array.from({ length: count }, (_, index) => ({
      reference: { book: 'Genesis', startChapter: 1, startVerse: index + 1, endChapter: 1, endVerse: index + 1 },
      percentage: 10,
    }))
    const groups = history.map(({ percentage, reference }) => getDifficulty(percentage, history, reference))
    const sizes = ['easy', 'medium', 'hard'].map((group) => groups.filter((value) => value === group).length)
    assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1)
    if (count === 90) assert.deepEqual(sizes, [30, 30, 30])
    assert.equal(groups[0], 'easy')
    assert.equal(groups[count - 1], 'hard')
  }
})

test('small samples retain shared tie ranks and non-reference rows use percentile', () => {
  const reference = { book: 'Genesis', startChapter: 1, startVerse: 1, endChapter: 1, endVerse: 1 }
  const small = Array.from({ length: 29 }, (_, index) => ({
    reference: { ...reference, startVerse: index + 1, endVerse: index + 1 }, percentage: 10,
  }))
  assert.equal(getDifficulty(10, small, small[0].reference), 'medium')
  const large = [...small, { reference: { ...reference, startVerse: 30, endVerse: 30 }, percentage: 10 }]
  assert.equal(getDifficulty(10, large, large[0].reference), 'easy')
  assert.equal(getDifficulty(10, large, { ...reference, book: 'Exodus' }), 'medium')
  assert.equal(getDifficulty(20, large, large[0].reference), 'hard')
})

test('percentages determine ordering before reference order', () => {
  const history = Array.from({ length: 30 }, (_, index) => ({
    reference: { book: 'Genesis', startChapter: 1, startVerse: index + 1, endChapter: 1, endVerse: index + 1 },
    percentage: 30 - index,
  }))
  assert.equal(getDifficulty(history[0].percentage, history, history[0].reference), 'hard')
  assert.equal(getDifficulty(history[10].percentage, history, history[10].reference), 'medium')
  assert.equal(getDifficulty(history[29].percentage, history, history[29].reference), 'easy')
})
