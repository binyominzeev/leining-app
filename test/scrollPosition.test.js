import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

const source = readFileSync(new URL('../src/utils/scrollPosition.ts', import.meta.url), 'utf8')
const javascript = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText
const { firstVisibleColumnWord, scrollRestoreIndex, trackTouchScroll } = await import(`data:text/javascript;base64,${Buffer.from(javascript).toString('base64')}`)

const viewport = { left: 0, right: 500, top: 0, bottom: 400 }
const word = (index, left, top) => ({ index, bounds: { left, right: left + 30, top, bottom: top + 20 } })

test('touch scrolling remains identifiable when the browser cancels pointer events', async () => {
  const target = new EventTarget()
  const touch = trackTouchScroll(target)
  target.dispatchEvent(new Event('touchstart'))
  target.dispatchEvent(new Event('pointercancel'))
  assert.equal(touch.canScroll(), true)
  target.dispatchEvent(new Event('touchend'))
  assert.equal(touch.canScroll(), true)
  await new Promise((resolve) => setTimeout(resolve, 400))
  assert.equal(touch.canScroll(), false)
  target.dispatchEvent(new Event('touchstart'))
  target.dispatchEvent(new Event('touchend'))
  target.dispatchEvent(new Event('click'))
  assert.equal(touch.canScroll(), false)
  touch.dispose()
})

test('chooses the first word of the rightmost visible column, not the topmost word overall', () => {
  const words = [word(0, 665, 5), word(10, 455, 30), word(11, 400, 60), word(20, 245, 5)]
  assert.equal(firstVisibleColumnWord(words, viewport, 700, 180, 30), 10)
})

test('ignores columns whose centers are outside the viewport and vertically clipped words', () => {
  const words = [word(1, 665, 10), word(2, 485, -30), word(3, 485, 10), word(4, 275, 10)]
  assert.equal(firstVisibleColumnWord(words, viewport, 720, 180, 30), 3)
  assert.equal(firstVisibleColumnWord(words, viewport, 720, 0, 30), null)
})

test('restores a saved word within the URL verse only for the same parasha', () => {
  const words = [
    { index: 0, chapter: 1, verse: 1 },
    { index: 1, chapter: 1, verse: 2 },
    { index: 2, chapter: 1, verse: 2 },
    { index: 3, chapter: 1, verse: 2, breakType: 'aliyah' },
  ]
  const saved = { parashaName: 'Bereshit', wordIndex: 2 }
  assert.equal(scrollRestoreIndex(words, 1, 2, 'Bereshit', saved), 2)
  assert.equal(scrollRestoreIndex(words, 1, 1, 'Bereshit', saved), 0)
  assert.equal(scrollRestoreIndex(words, 1, 2, 'Noach', saved), 1)
  assert.equal(scrollRestoreIndex(words, 1, 2, 'Bereshit', { ...saved, wordIndex: 3 }), 1)
  assert.equal(scrollRestoreIndex(words, 1, 3, 'Bereshit', saved), -1)
})
