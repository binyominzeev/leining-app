import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

async function loadUtility(name) {
  const source = readFileSync(new URL(`../src/utils/${name}.ts`, import.meta.url), 'utf8')
  const javascript = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
  }).outputText
  return import(`data:text/javascript;base64,${Buffer.from(javascript).toString('base64')}`)
}

const { getHighlightedVerses } = await loadUtility('highlightedVerses')
const { getWordKeys } = await loadUtility('wordKeys')
const labels = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh']
const words = []
function addWord(chapter, verse, text) {
  words.push({ index: words.length, chapter, verse, full: text, plain: text, taam: null, revealed: false })
}
function addMarker(label) {
  words.push({ index: words.length, breakType: 'aliyah', aliyahLabel: label })
}
addWord(1, 1, 'one')
addWord(1, 1, 'two')
addWord(1, 2, 'unmarked')
for (let i = 1; i < labels.length; i++) {
  addMarker(labels[i])
  addWord(2, i, `aliyah-${i + 1}`)
}
addMarker('Maftir')
addWord(2, 7, 'maftir')
const keys = getWordKeys(words, 'Genesis')

test('only full verses containing highlights in the selected aliyah are returned', () => {
  const highlights = new Set([keys.get(1), keys.get(words.find((word) => word.full === 'aliyah-2').index)])
  const first = getHighlightedVerses(words, keys, highlights, labels, 1)
  assert.deepEqual(first.map(({ chapter, verse, words: verseWords }) => [chapter, verse, verseWords.map((word) => word.full)]), [
    [1, 1, ['one', 'two']],
  ])
  assert.deepEqual(getHighlightedVerses(words, keys, highlights, labels, 2).map((verse) => [verse.chapter, verse.verse]), [[2, 1]])
  assert.deepEqual(getHighlightedVerses(words, keys, highlights, labels, 3), [])
})

test('maftir remains part of the seventh aliyah', () => {
  const maftir = words.find((word) => word.full === 'maftir')
  const verses = getHighlightedVerses(words, keys, new Set([keys.get(maftir.index)]), labels, 7)
  assert.deepEqual(verses.map((verse) => [verse.chapter, verse.verse]), [[2, 7]])
})

test('missing aliyah boundaries are reported rather than guessing', () => {
  const incomplete = words.filter((word) => word.aliyahLabel !== 'Fourth')
  assert.equal(getHighlightedVerses(incomplete, keys, new Set(), labels, 1), null)
})
