import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { useTranslation } from 'react-i18next'
import { useApi } from '../../api/apiContext'
import type { CreatePermitRequest, Permit, WorkType } from '../../api/types'
import { Modal } from '../../components/Modal'
import { ApiErrorAlert } from '../../components/StatusViews'
import { toLocalInputValue } from '../../lib/format'

const WORK_TYPES: WorkType[] = ['HOT', 'COLD', 'CONFINED', 'ELECTRICAL']

export function CreatePermitModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  return (
    <Modal open={open} title={t('permits.create')} onClose={onClose} width={620}>
      {open && <CreatePermitForm onClose={onClose} />}
    </Modal>
  )
}

function CreatePermitForm({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const api = useApi()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const equipment = useQuery({ queryKey: ['asset', 'equipment'], queryFn: api.asset.equipment })
  const workOrders = useQuery({ queryKey: ['asset', 'work-orders', 'all'], queryFn: () => api.asset.workOrders() })
  const [created, setCreated] = useState<Permit | null>(null)
  const [form, setForm] = useState(() => {
    const start = new Date(Date.now() + 60 * 60_000)
    return {
      equipmentId: 'P-101',
      workType: 'HOT' as WorkType,
      description: t('permits.defaultDescription'),
      plannedStart: toLocalInputValue(start),
      plannedEnd: toLocalInputValue(new Date(start.getTime() + 4 * 60 * 60_000)),
      workOrderNo: '',
    }
  })

  const mutation = useMutation({
    mutationFn: (request: CreatePermitRequest) => api.she.createPermit(request),
    onSuccess: (permit) => {
      void queryClient.invalidateQueries({ queryKey: ['she', 'permits'] })
      if (permit.simopsConflicts?.length) setCreated(permit)
      else navigate(`/permits/${permit.permitNo}`)
    },
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    mutation.mutate({
      equipmentId: form.equipmentId,
      workType: form.workType,
      description: form.description,
      plannedStart: new Date(form.plannedStart).toISOString(),
      plannedEnd: new Date(form.plannedEnd).toISOString(),
      workOrderNo: form.workOrderNo || null,
    })
  }

  if (created) {
    return (
      <div className="stack">
        <div className="alert warning" role="alert" data-testid="simops-warning">
          <div>
            <div className="alert-title">{t('permits.simops.createdWithWarning', { permitNo: created.permitNo })}</div>
            <ul className="small">
              {created.simopsConflicts.map((conflict) => (
                <li key={conflict.permitNo}>
                  {conflict.permitNo} · {conflict.equipmentId} · {t(`permitStatus.${conflict.status}`, { defaultValue: conflict.status })}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={onClose}>
            {t('common.close')}
          </button>
          <button type="button" className="btn btn-primary" onClick={() => navigate(`/permits/${created.permitNo}`)}>
            {t('permits.openDetail')}
          </button>
        </div>
      </div>
    )
  }

  const openWorkOrders = (workOrders.data ?? []).filter((wo) => wo.equipmentId === form.equipmentId && !['COMPLETED', 'EVALUATED', 'CANCELLED', 'REJECTED'].includes(wo.status))

  return (
    <form className="stack" onSubmit={submit}>
      <div className="form-grid">
        <div className="field">
          <label htmlFor="ptw-equipment">{t('common.equipment')}</label>
          <select id="ptw-equipment" value={form.equipmentId} onChange={(event) => setForm({ ...form, equipmentId: event.target.value, workOrderNo: '' })}>
            {(equipment.data ?? [{ id: 'P-101', name: '' }, { id: 'H-101', name: '' }, { id: 'C-101', name: '' }]).map((item) => (
              <option key={item.id} value={item.id}>
                {item.id} {item.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="ptw-type">{t('permits.fields.workType')}</label>
          <select id="ptw-type" value={form.workType} onChange={(event) => setForm({ ...form, workType: event.target.value as WorkType })}>
            {WORK_TYPES.map((type) => (
              <option key={type} value={type}>
                {t(`workType.${type}`)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="ptw-wo">{t('permits.fields.workOrder')}</label>
          <select id="ptw-wo" value={form.workOrderNo} onChange={(event) => setForm({ ...form, workOrderNo: event.target.value })}>
            <option value="">{t('permits.noWorkOrder')}</option>
            {openWorkOrders.map((wo) => (
              <option key={wo.woNo} value={wo.woNo}>
                {wo.woNo} · {wo.title}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="field">
        <label htmlFor="ptw-description">{t('permits.fields.description')}</label>
        <textarea id="ptw-description" required value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
      </div>
      <div className="form-grid">
        <div className="field">
          <label htmlFor="ptw-start">{t('permits.fields.plannedStart')}</label>
          <input id="ptw-start" type="datetime-local" required value={form.plannedStart} onChange={(event) => setForm({ ...form, plannedStart: event.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="ptw-end">{t('permits.fields.plannedEnd')}</label>
          <input id="ptw-end" type="datetime-local" required value={form.plannedEnd} min={form.plannedStart} onChange={(event) => setForm({ ...form, plannedEnd: event.target.value })} />
        </div>
      </div>
      <div className="small muted">{t('permits.createHint')}</div>
      {mutation.isError && <ApiErrorAlert error={mutation.error} />}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn" onClick={onClose}>
          {t('common.cancel')}
        </button>
        <button type="submit" className="btn btn-primary" disabled={mutation.isPending}>
          {mutation.isPending ? t('common.saving') : t('permits.submitRequest')}
        </button>
      </div>
    </form>
  )
}
