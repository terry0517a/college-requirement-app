import { describe, expect, test } from 'vitest'
import { blankForm, formKey, fromProfile, parseDraft, parseYear, toProfile, validateForm, type FormState } from './form'

const tw = (o: Partial<FormState> = {}): FormState => ({ ...blankForm(), gsat: { 英文: '13' }, ...o })
const us = (o: Partial<FormState> = {}): FormState => ({ ...blankForm(), system: 'us', satRw: '700', satMath: '700', ...o })
const project = (year: string) => ({ type: 'project', name: 'a', summary: '', year, duration: '' })
const keys = (s: FormState) => validateForm(s).map((e) => `${e.id}:${e.key}`)

describe('parseYear', () => {
  test('a western year is kept', () => {
    expect(parseYear('2025')).toEqual({ year: 2025, fromRoc: null })
    expect(parseYear(' 1990 ')).toEqual({ year: 1990, fromRoc: null })
  })
  test('a ROC year is converted and says so', () => {
    expect(parseYear('114')).toEqual({ year: 2025, fromRoc: 114 })
    expect(parseYear('79')).toEqual({ year: 1990, fromRoc: 79 })
  })
  test('empty is allowed, anything else is refused', () => {
    expect(parseYear('')).toEqual({ year: null, fromRoc: null })
    for (const bad of ['78', '190', '1989', '2101', '20', '2025.5', '-114', '民國114', 'abc', '1e3']) expect(parseYear(bad)).toBeNull()
  })
})

describe('validateForm', () => {
  test('at least one GSAT level; listening alone is not enough; 0 is a level', () => {
    expect(keys(tw({ gsat: {} }))).toEqual(['pf-gsat-國文:needGsat'])
    expect(keys(tw({ gsat: { 英文: '' }, listening: 'A' }))).toEqual(['pf-gsat-國文:needGsat'])
    expect(keys(tw({ gsat: { 英文: '0' } }))).toEqual([])
  })
  test('a grading system is required', () => {
    expect(keys({ ...blankForm(), system: '' })).toEqual(['pf-system:needSystem'])
  })
  test('US: both SAT parts or an ACT; GPA alone is not enough', () => {
    expect(keys(us({ satRw: '', satMath: '', gpa: '3.9' }))).toEqual(['pf-satrw:needSatOrAct'])
    expect(keys(us({ satRw: '', satMath: '', act: '30' }))).toEqual([])
    expect(keys(us())).toEqual([])
  })
  test('one SAT part without the other is refused, even with an ACT', () => {
    expect(keys(us({ satMath: '' }))).toEqual(['pf-satmath:satBoth'])
    expect(keys(us({ satRw: '', act: '30' }))).toEqual(['pf-satrw:satBoth'])
  })
  test('values the profile would drop are refused', () => {
    expect(keys(us({ gpa: '4.5' }))).toEqual(['pf-gpa:outOfRange'])
    expect(keys(us({ satRw: '705' }))).toEqual(['pf-satrw:outOfRange'])
    expect(keys(us({ act: '37' }))).toEqual(['pf-act:outOfRange'])
    expect(keys(tw({ budgetAmount: '0' }))).toEqual(['pf-budget:outOfRange'])
    expect(keys(tw({ country: 'US', usState: 'C' }))).toEqual(['pf-state:usState'])
    expect(keys(tw({ country: 'US', usState: 'ca' }))).toEqual([])
    expect(keys(tw({ country: 'US', usState: '' }))).toEqual([])
    expect(keys(tw({ projects: [project('114'), project('19')] }))).toEqual(['projects-1-year:year'])
  })
  test('hidden fields of the other system do not block saving', () => {
    expect(keys(tw({ gpa: '9', satRw: '700' }))).toEqual([])
    expect(keys(tw({ country: 'TW', usState: 'C' }))).toEqual([])
  })
})

test('a ROC project year is stored as the western year', () => {
  expect(toProfile(tw({ projects: [project('114')] }))!.projects[0].year).toBe(2025)
})

test('profile -> form -> profile keeps everything', () => {
  const p = toProfile(us({ fields: ['cs'], budgetAmount: '30000', currency: 'USD', country: 'US', usState: 'CA', projects: [project('2024')] }))!
  expect({ ...toProfile(fromProfile(p))!, updatedAt: '' }).toEqual({ ...p, updatedAt: '' })
})

describe('formKey', () => {
  test('ignores the order of choices and cleared levels, notices real changes', () => {
    expect(formKey(tw({ gsat: { 英文: '13', 自然: '' }, fields: ['b', 'a'] }))).toBe(formKey(tw({ gsat: { 英文: '13' }, fields: ['a', 'b'] })))
    expect(formKey(tw())).not.toBe(formKey(tw({ gsat: { 英文: '14' } })))
  })
})

describe('parseDraft', () => {
  test('round-trips a form, also with values that could not be saved yet', () => {
    const s = us({ satMath: '', projects: [project('19')] })
    expect(parseDraft(JSON.stringify(s))).toEqual(s)
  })
  test('damaged drafts are ignored or repaired', () => {
    expect(parseDraft('{bad')).toBeNull()
    expect(parseDraft('[]')).toBeNull()
    expect(parseDraft('')).toBeNull()
    expect(parseDraft('{"system":"x","gsat":{"英文":3,"國文":"12"},"projects":[1,{"type":"nope"}],"fields":[1,"cs"]}')).toEqual({
      ...blankForm(), gsat: { 國文: '12' }, fields: ['cs'],
    })
  })
})
