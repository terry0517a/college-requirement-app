import { expect, test } from 'vitest'
import { emptyProfile, type Grades } from './schema'
import { gradeGap } from './usable'

const p = (grades: Grades | null) => ({ ...emptyProfile(), grades })
const gsat = (g: object): Grades => ({ system: 'tw_gsat', gsat: g, listening: 'A' })
const us = (sat: boolean, act: number | null, gpa: number | null = 3.9): Grades => ({ system: 'us', gpa, sat: sat ? { rw: 700, math: 700 } : null, act })

test('Taiwan programmes need at least one GSAT level', () => {
  expect(gradeGap(p(null), 'TW')).toBe('needGsat')
  expect(gradeGap(p(gsat({})), 'TW')).toBe('needGsat')
  expect(gradeGap(p(gsat({ 英文: 0 })), 'TW')).toBeNull()
  expect(gradeGap(p(us(true, null)), 'TW')).toBe('needGsat')
})

test('US schools need SAT, ACT or three GSAT subjects', () => {
  expect(gradeGap(p(null), 'US')).toBe('needTest')
  expect(gradeGap(p(us(false, null)), 'US')).toBe('needTest')
  expect(gradeGap(p(us(false, 30)), 'US')).toBeNull()
  expect(gradeGap(p(us(true, null)), 'US')).toBeNull()
  expect(gradeGap(p(gsat({ 英文: 13, 自然: 12 })), 'US')).toBe('needThreeGsat')
  expect(gradeGap(p(gsat({ 英文: 13, 自然: 12, 國文: 11 })), 'US')).toBeNull()
})
