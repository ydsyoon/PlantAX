import type { PermitAction, PermitStatus, WorkOrderAction, WorkOrderStatus } from '../api/types'

export const WORK_ORDER_BOARD: WorkOrderStatus[] = ['DRAFT', 'REQUESTED', 'PLANNED', 'APPROVED', 'IN_PROGRESS', 'COMPLETED', 'EVALUATED']
export const WORK_ORDER_TERMINAL: WorkOrderStatus[] = ['REJECTED', 'CANCELLED']

export const WORK_ORDER_TRANSITIONS: Record<WorkOrderStatus, Partial<Record<WorkOrderAction, WorkOrderStatus>>> = {
  DRAFT: { SUBMIT: 'REQUESTED', CANCEL: 'CANCELLED' },
  REQUESTED: { PLAN: 'PLANNED', REJECT: 'REJECTED', CANCEL: 'CANCELLED' },
  PLANNED: { APPROVE: 'APPROVED', REJECT: 'REJECTED', CANCEL: 'CANCELLED' },
  APPROVED: { START: 'IN_PROGRESS', CANCEL: 'CANCELLED' },
  IN_PROGRESS: { COMPLETE: 'COMPLETED' },
  COMPLETED: { EVALUATE: 'EVALUATED' },
  EVALUATED: {},
  REJECTED: {},
  CANCELLED: {},
}

export function workOrderActions(status: WorkOrderStatus, allowed?: WorkOrderAction[]): WorkOrderAction[] {
  if (allowed && allowed.length > 0) return allowed
  return Object.keys(WORK_ORDER_TRANSITIONS[status] ?? {}) as WorkOrderAction[]
}

export const PERMIT_FLOW: PermitStatus[] = [
  'REQUESTED',
  'RISK_ASSESSED',
  'GAS_TEST_PENDING',
  'LOTO_PENDING',
  'APPROVAL_PENDING',
  'APPROVED',
  'IN_PROGRESS',
  'CLOSED',
]

export const PERMIT_ACTIONS_BY_STATUS: Record<PermitStatus, PermitAction[]> = {
  REQUESTED: ['CONFIRM_RISK', 'CANCEL'],
  RISK_ASSESSED: ['CONFIRM_RISK', 'CANCEL'],
  GAS_TEST_PENDING: ['GAS_TEST', 'CANCEL'],
  LOTO_PENDING: ['GAS_TEST', 'LOTO', 'CANCEL'],
  APPROVAL_PENDING: ['APPROVE', 'REJECT', 'GAS_TEST', 'CANCEL'],
  APPROVED: ['START', 'CANCEL'],
  IN_PROGRESS: ['CLOSE'],
  CLOSED: [],
  REJECTED: [],
  CANCELLED: [],
}

export function permitActions(status: PermitStatus, allowed?: PermitAction[]): PermitAction[] {
  if (allowed && allowed.length > 0) return allowed
  return PERMIT_ACTIONS_BY_STATUS[status] ?? []
}

export function permitStepIndex(status: PermitStatus): number {
  return PERMIT_FLOW.indexOf(status)
}

export interface GasLimits {
  h2sMaxPpm: number
  lelMaxPct: number
  o2MinPct: number
  o2MaxPct: number
}

export function gasLimitsFor(workType: string): GasLimits {
  return { h2sMaxPpm: 10, lelMaxPct: workType === 'HOT' ? 1 : 10, o2MinPct: 19.5, o2MaxPct: 23.5 }
}

export function evaluateGasTest(workType: string, reading: { h2sPpm: number; lelPct: number; o2Pct: number }): string[] {
  const limits = gasLimitsFor(workType)
  const violations: string[] = []
  if (reading.h2sPpm >= limits.h2sMaxPpm) violations.push(`H2S ${reading.h2sPpm.toFixed(1)}ppm ≥ ${limits.h2sMaxPpm}ppm`)
  if (reading.lelPct >= limits.lelMaxPct) violations.push(`LEL ${reading.lelPct.toFixed(1)}% ≥ ${limits.lelMaxPct}%`)
  if (reading.o2Pct < limits.o2MinPct) violations.push(`O2 ${reading.o2Pct.toFixed(1)}% < ${limits.o2MinPct}%`)
  if (reading.o2Pct > limits.o2MaxPct) violations.push(`O2 ${reading.o2Pct.toFixed(1)}% > ${limits.o2MaxPct}%`)
  return violations
}
