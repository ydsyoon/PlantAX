import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useDescribeEvent } from '../lib/eventText'

describe('anomaly event text', () => {
  const describeEvent = () => renderHook(() => useDescribeEvent()).result.current

  it('includes RUL when the model provides it', () => {
    const text = describeEvent()({ kind: 'ANOMALY', ts: 1, payload: { equipmentId: 'P-101', score: 0.75, severity: 'WARNING', rulHours: 22.3 } })
    expect(text).toBe('P-101 이상점수 0.75 (경고), RUL 22.3h')
  })

  it('omits RUL when it is not available', () => {
    const text = describeEvent()({ kind: 'ANOMALY', ts: 1, payload: { equipmentId: 'P-101', score: 0.6, severity: 'WARNING', rulHours: null } })
    expect(text).toBe('P-101 이상점수 0.60 (경고)')
  })
})
