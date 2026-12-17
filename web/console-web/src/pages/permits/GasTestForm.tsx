import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useApi } from '../../api/apiContext'
import type { GasTestRequest, GasTestResponse } from '../../api/types'
import { ApiErrorAlert } from '../../components/StatusViews'
import { gasLimitsFor } from '../../lib/workflow'

interface GasTestFormProps {
  permitNo: string
  workType: string
  defaultMeasuredBy: string
  onRecorded?: (result: GasTestResponse) => void
}

export function GasTestForm({ permitNo, workType, defaultMeasuredBy, onRecorded }: GasTestFormProps) {
  const { t } = useTranslation()
  const api = useApi()
  const queryClient = useQueryClient()
  const limits = gasLimitsFor(workType)
  const [values, setValues] = useState({ h2sPpm: '0', lelPct: '0', o2Pct: '20.9', measuredBy: defaultMeasuredBy, detectorId: 'GD-101' })

  const mutation = useMutation({
    mutationFn: (request: GasTestRequest) => api.she.gasTest(permitNo, request),
    onSuccess: (result) => {
      onRecorded?.(result)
      void queryClient.invalidateQueries({ queryKey: ['she', 'permit', permitNo] })
      void queryClient.invalidateQueries({ queryKey: ['she', 'permits'] })
    },
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    mutation.mutate({
      h2sPpm: Number(values.h2sPpm),
      lelPct: Number(values.lelPct),
      o2Pct: Number(values.o2Pct),
      measuredBy: values.measuredBy,
      detectorId: values.detectorId,
    })
  }

  const result = mutation.data

  return (
    <form onSubmit={submit} className="stack" style={{ gap: 12 }} aria-label={t('permits.gasTest.title')}>
      <div className="small secondary">
        {t('permits.gasTest.criteria', { h2s: limits.h2sMaxPpm, lel: limits.lelMaxPct, o2min: limits.o2MinPct, o2max: limits.o2MaxPct })}
      </div>
      <div className="form-grid">
        <div className="field">
          <label htmlFor="gas-h2s">{t('permits.gasTest.h2s')}</label>
          <input id="gas-h2s" type="number" step="0.1" min="0" required value={values.h2sPpm} onChange={(event) => setValues({ ...values, h2sPpm: event.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="gas-lel">{t('permits.gasTest.lel')}</label>
          <input id="gas-lel" type="number" step="0.1" min="0" required value={values.lelPct} onChange={(event) => setValues({ ...values, lelPct: event.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="gas-o2">{t('permits.gasTest.o2')}</label>
          <input id="gas-o2" type="number" step="0.1" min="0" max="100" required value={values.o2Pct} onChange={(event) => setValues({ ...values, o2Pct: event.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="gas-detector">{t('permits.gasTest.detector')}</label>
          <select id="gas-detector" value={values.detectorId} onChange={(event) => setValues({ ...values, detectorId: event.target.value })}>
            <option value="GD-101">GD-101</option>
            <option value="GD-102">GD-102</option>
            <option value="PORTABLE">{t('permits.gasTest.portable')}</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="gas-by">{t('permits.gasTest.measuredBy')}</label>
          <input id="gas-by" required value={values.measuredBy} onChange={(event) => setValues({ ...values, measuredBy: event.target.value })} />
        </div>
      </div>
      <div className="row">
        <button type="submit" className="btn btn-primary" disabled={mutation.isPending}>
          {mutation.isPending ? t('common.saving') : t('permits.gasTest.submit')}
        </button>
      </div>
      {mutation.isError && <ApiErrorAlert error={mutation.error} />}
      {result && result.result === 'FAIL' && (
        <div className="alert critical" role="alert" data-testid="gas-test-fail">
          <div>
            <div className="alert-title">{t('permits.gasTest.failed')}</div>
            <ul>
              {result.violations.map((violation) => (
                <li key={violation}>{violation}</li>
              ))}
            </ul>
            <div className="small">{t('permits.gasTest.failedHint')}</div>
          </div>
        </div>
      )}
      {result && result.result === 'PASS' && (
        <div className="alert good" role="status" data-testid="gas-test-pass">
          <div className="alert-title">{t('permits.gasTest.passed')}</div>
        </div>
      )}
    </form>
  )
}
