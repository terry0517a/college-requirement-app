// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { emptyProfile } from './schema'
import { blankForm } from './form'
import { clearDraft, clearProfile, readDraft, readProfile, snapshotDraft, snapshotProfile, subscribeProfile, writeDraft, writeProfile } from './store'

beforeEach(() => window.localStorage.clear())

describe('profile store', () => {
  test('write then read returns same content with updated updatedAt', () => {
    const p = { ...emptyProfile(), fields: ['cs'], updatedAt: '2000-01-01T00:00:00.000Z' }
    writeProfile(p)
    const r = readProfile()!
    expect(r.fields).toEqual(['cs'])
    expect(r.updatedAt).not.toBe(p.updatedAt)
    expect(r).toEqual(parseJson(snapshotProfile()))
  })
  test('corrupt JSON reads as null', () => {
    window.localStorage.setItem('profile:v1', '{bad')
    expect(readProfile()).toBeNull()
  })
  test('nothing stored reads as null', () => {
    expect(readProfile()).toBeNull()
  })
  test('writeProfile notifies subscribers; unsubscribe stops it', () => {
    const cb = vi.fn()
    const off = subscribeProfile(cb)
    writeProfile(emptyProfile())
    expect(cb).toHaveBeenCalledTimes(1)
    off()
    writeProfile(emptyProfile())
    expect(cb).toHaveBeenCalledTimes(1)
  })
  test('writeProfile reports whether the browser kept it', () => {
    expect(writeProfile(emptyProfile())).toBe(true)
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full')
    })
    expect(writeProfile(emptyProfile())).toBe(false)
    spy.mockRestore()
  })
  test('a draft is kept beside the profile, notifies, and goes away with it', () => {
    const cb = vi.fn()
    const off = subscribeProfile(cb)
    const draft = { ...blankForm(), gpa: '3.5' }
    writeDraft(draft)
    expect(readDraft()).toEqual(draft)
    expect(snapshotDraft()).not.toBe('')
    expect(readProfile()).toBeNull()
    clearDraft()
    expect(readDraft()).toBeNull()
    expect(cb).toHaveBeenCalledTimes(2)
    writeDraft(draft)
    clearProfile()
    expect(readDraft()).toBeNull()
    off()
  })
  test('clearProfile empties the snapshot and notifies', () => {
    const cb = vi.fn()
    subscribeProfile(cb)
    writeProfile(emptyProfile())
    clearProfile()
    expect(snapshotProfile()).toBe('')
    expect(readProfile()).toBeNull()
    expect(cb).toHaveBeenCalledTimes(2)
  })
})

function parseJson(s: string): unknown {
  return JSON.parse(s)
}
