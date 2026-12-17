import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useApi } from '../../api/apiContext'
import type { IsolationType, LotoPointInput } from '../../api/types'
import { ApiErrorAlert } from '../../components/StatusViews'

interface LotoFormProps {
  permitNo: string
  equipmentId: string
  defaultVerifiedBy: string
}

export function LotoForm({ permitNo, equipmentId, defaultVerifiedBy }: LotoFormProps) {
  const { t } = useTranslation()
  const api = useApi()
  const queryClient = useQueryClient()
  const [points, setPoints] = useState<LotoPointInput[]>([
    { tag: `${equipmentId}-MV-01`, isolationType: 'VALVE', lockNo: 'L-0001' },
    { tag: `${equipmentId}-MCC`, isolationType: 'ELECTRICAL', lockNo: 'L-0002' },
  ])
  const [verifiedBy, setVerifiedBy] = useState(defaultVerifiedBy)

  const mutation = useMutation({
    mutationFn: () => api.she.loto(permitNo, { points, verifiedBy }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['she', 'permit', permitNo] })
      void queryClient.invalidateQueries({ queryKey: ['she', 'permits'] })
    },
  })

  const update = (index: number, patch: Partial<LotoPointInput>) =>
    setPoints((current) => current.map((point, position) => (position === index ? { ...point, ...patch } : point)))

  const submit = (event: FormEvent) => {
    event.preventDefault()
    mutation.mutate()
  }

  return (
    <form className="stack" style={{ gap: 10 }} onSubmit={submit} aria-label={t('permits.loto.title')}>
      <table className="data">
        <thead>
          <tr>
            <th scope="col">{t('permits.loto.tag')}</th>
            <th scope="col">{t('permits.loto.type')}</th>
            <th scope="col">{t('permits.loto.lockNo')}</th>
            <th scope="col">
              <span className="visually-hidden">{t('common.actions')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {points.map((point, index) => (
            <tr key={index}>
              <td>
                <input className="input" aria-label={`${t('permits.loto.tag')} ${index + 1}`} required value={point.tag} onChange={(event) => update(index, { tag: event.target.value })} />
              </td>
              <td>
                <select className="input" aria-label={`${t('permits.loto.type')} ${index + 1}`} value={point.isolationType} onChange={(event) => update(index, { isolationType: event.target.value as IsolationType })}>
                  {(['VALVE', 'ELECTRICAL', 'BLIND'] as const).map((type) => (
                    <option key={type} value={type}>
                      {t(`isolation.${type}`)}
                    </option>
                  ))}
                </select>
              </td>
              <td>
                <input className="input" aria-label={`${t('permits.loto.lockNo')} ${index + 1}`} required value={point.lockNo} onChange={(event) => update(index, { lockNo: event.target.value })} />
              </td>
              <td>
                <button type="button" className="btn btn-ghost btn-sm" aria-label={t('permits.loto.remove', { index: index + 1 })} disabled={points.length <= 1} onClick={() => setPoints((current) => current.filter((_, position) => position !== index))}>
                  ✕
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="row-between">
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => setPoints((current) => [...current, { tag: `${equipmentId}-BL-0${current.length + 1}`, isolationType: 'BLIND', lockNo: `L-000${current.length + 1}` }])}
        >
          + {t('permits.loto.add')}
        </button>
        <div className="row">
          <div className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <label htmlFor="loto-by">{t('permits.loto.verifiedBy')}</label>
            <input id="loto-by" required value={verifiedBy} onChange={(event) => setVerifiedBy(event.target.value)} style={{ width: 140 }} />
          </div>
          <button type="submit" className="btn btn-primary" disabled={mutation.isPending}>
            {t('permits.loto.submit')}
          </button>
        </div>
      </div>
      {mutation.isError && <ApiErrorAlert error={mutation.error} />}
      {mutation.isSuccess && (
        <div className="alert good" role="status">
          {t('permits.loto.done')}
        </div>
      )}
    </form>
  )
}
