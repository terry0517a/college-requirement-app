import { expect, test } from 'vitest'
import { initialView, parseView } from './view-state'

test('round-trips what the student chose', () => {
  const v = { ...initialView(), tier: 'safety' as const, q: '台大', field: 'cs', sort: 'review' as const, experience: true, qualifies: ['female' as const], shown: { safety: 60, old: 40 }, open: ['old' as const], y: 1234 }
  expect(parseView(JSON.stringify(v))).toEqual(v)
})

test('nothing stored, or something damaged, starts fresh', () => {
  for (const raw of [null, '', '{bad', '3', 'null', '{"tier":"insufficient","sort":"x","shown":{"safety":"60","match":5},"y":-3,"open":"old"}']) {
    expect(parseView(raw)).toEqual(initialView())
  }
})
