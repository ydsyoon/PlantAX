import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import { useApi } from '../../api/apiContext'
import type { CreateWorkOrderRequest, Equipment, Severity, WorkOrderPriority, WorkOrderType } from '../../api/types'
import { Modal } from '../../components/Modal'
import { ApiErrorAlert } from '../../components/StatusViews'

interface CreateWorkOrderModalProps {
  equipment: Equipment | null
  severity?: Severity
  topContributor?: string
  onClose: () => void
}

export function CreateWorkOrderModal({ equipment, severity, topContributor, onClose }: CreateWorkOrderModalProps) {
  const { t } = useTranslation()
  return (
    <Modal open={equipment !== null} title={t('assets.createWo')} onClose={onClose} width={560}>
      {equipment && <CreateWorkOrderForm key={equipment.id} equipment={equipment} severity={severity} topContributor={topContributor} onClose={onClose} />}
    </Modal>
  )
}

function CreateWorkOrderForm({ equipment, severity, topContributor, onClose }: Omit<CreateWorkOrderModalProps, 'equipment'> & { equipment: Equipment }) {
  const { t } = useTranslation()
  const api = useApi()
  const queryClient = useQueryClient()
  const [form, setForm] = useState<CreateWorkOrderRequest>(() => ({
    equipmentId: equipment.id,
    title: t('assets.woDefaultTitle', { id: equipment.id, tag: topContributor ?? '' }),
    description: t('assets.woDefaultDescription', { id: equipment.id, severity: t(`severity.${severity ?? 'WARNING'}`) }),
    priority: severity === 'CRITICAL' ? 'P1' : 'P2',
    type: 'PDM',
  }))

  const mutation = useMutation({
    mutationFn: (request: CreateWorkOrderRequest) => api.asset.createWorkOrder(request),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['asset'] })
    },
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    mutation.mutate(form)
  }

  if (mutation.isSuccess) {
    return (
      <div className="stack">
        <div className="alert good" role="status">
          <div>
            <div className="alert-title">{t('assets.woCreated', { woNo: mutation.data?.woNo ?? '' })}</div>
            <Link to="/work-orders">{t('assets.goWorkOrders')}</Link>
          </div>
        </div>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={onClose}>
            {t('common.close')}
          </button>
        </div>
      </div>
    )
  }

  return (
    <form className="stack" onSubmit={submit}>
      <div className="field">
        <label htmlFor="wo-title">{t('workOrders.fields.title')}</label>
        <input id="wo-title" required value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
      </div>
      <div className="field">
        <label htmlFor="wo-description">{t('workOrders.fields.description')}</label>
        <textarea id="wo-description" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
      </div>
      <div className="form-grid">
        <div className="field">
          <label htmlFor="wo-equipment">{t('common.equipment')}</label>
          <input id="wo-equipment" value={form.equipmentId} readOnly />
        </div>
        <div className="field">
          <label htmlFor="wo-priority">{t('workOrders.fields.priority')}</label>
          <select id="wo-priority" value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value as WorkOrderPriority })}>
            {(['P1', 'P2', 'P3'] as const).map((priority) => (
              <option key={priority} value={priority}>
                {t(`priority.${priority}`)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="wo-type">{t('workOrders.fields.type')}</label>
          <select id="wo-type" value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value as WorkOrderType })}>
            {(['PDM', 'CM', 'PM'] as const).map((type) => (
              <option key={type} value={type}>
                {t(`woType.${type}`)}
              </option>
            ))}
          </select>
        </div>
      </div>
      {mutation.isError && <ApiErrorAlert error={mutation.error} />}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn" onClick={onClose}>
          {t('common.cancel')}
        </button>
        <button type="submit" className="btn btn-primary" disabled={mutation.isPending}>
          {mutation.isPending ? t('common.saving') : t('common.create')}
        </button>
      </div>
    </form>
  )
}
