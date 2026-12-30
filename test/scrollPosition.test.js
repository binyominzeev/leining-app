import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

const source = readFileSync(new URL('../src/utils/scrollPosition.ts', import.meta.url), 'utf8')
const javascript = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText
const { firstVisibleColumnWord } = await import(`data:text/javascript;base64,${Buffer.from(javascript).toString('base64')}`)

const viewport = { left: 0, right: 500, top: 0, bottom: 400 }
const word = (index, left, top) => ({ index, bounds: { left, right: left + 30, top, bottom: top + 20 } })

test('chooses the first word of the rightmost visible column, not the topmost word overall', () => {
  const words = [word(0, 665, 5), word(10, 455, 30), word(11, 400, 60), word(20, 245, 5)]
  assert.equal(firstVisibleColumnWord(words, viewport, 700, 180, 30), 10)
})

test('ignores columns whose centers are outside the viewport and vertically clipped words', () => {
  const words = [word(1, 665, 10), word(2, 485, -30), word(3, 485, 10), word(4, 275, 10)]
  assert.equal(firstVisibleColumnWord(words, viewport, 720, 180, 30), 3)
  assert.equal(firstVisibleColumnWord(words, viewport, 720, 0, 30), null)
})
