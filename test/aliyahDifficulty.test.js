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
  assert.deepEqual(getHistoricalPercentages(books, refs, new Set(['a', 'd', 'e'])), [(1 / 3) * 100, 100])
  assert.deepEqual(getHistoricalPercentages(books, refs, new Set(['a'])), [(1 / 3) * 100])
  assert.deepEqual(getHistoricalPercentages(books, refs, new Set()), [])
  assert.throws(() => getHistoricalPercentages(books, [parseAliyahReference('Genesis 1:1-1:3')], new Set()))
})

test('difficulty uses relative thirds with shared ranks for ties and a neutral single sample', () => {
  assert.equal(getDifficulty(10, [10, 20, 30]), 'easy')
  assert.equal(getDifficulty(20, [10, 20, 30]), 'medium')
  assert.equal(getDifficulty(30, [10, 20, 30]), 'hard')
  assert.equal(getDifficulty(20, [20, 20, 20]), 'medium')
  assert.equal(getDifficulty(20, [20]), 'medium')
  assert.equal(getDifficulty(1, [20]), 'easy')
  assert.equal(getDifficulty(30, [20]), 'hard')
  assert.equal(getDifficulty(10, []), null)
})
