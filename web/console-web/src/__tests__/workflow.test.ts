import { describe, expect, it } from 'vitest'
import { evaluateGasTest, gasLimitsFor, permitActions, workOrderActions } from '../lib/workflow'

describe('workflow rules', () => {
  it('uses a stricter LEL limit for hot work', () => {
    expect(gasLimitsFor('HOT').lelMaxPct).toBe(1)
    expect(gasLimitsFor('COLD').lelMaxPct).toBe(10)
  })

  it('lists every gas test violation', () => {
    expect(evaluateGasTest('HOT', { h2sPpm: 12, lelPct: 2, o2Pct: 18 })).toHaveLength(3)
    expect(evaluateGasTest('COLD', { h2sPpm: 0, lelPct: 2, o2Pct: 20.9 })).toEqual([])
  })

  it('prefers server provided allowed actions', () => {
    expect(permitActions('APPROVAL_PENDING', ['REJECT'])).toEqual(['REJECT'])
    expect(permitActions('APPROVAL_PENDING')).toContain('APPROVE')
    expect(workOrderActions('REQUESTED')).toContain('PLAN')
  })
})
