import type { TagMeta } from '../api/types'

export const TAG_CATALOG: TagMeta[] = [
  { name: 'C-101.FEED_FLOW', unit: 't/h', equipment: 'C-101', description: '원유 투입량', lo: 440, hi: 460 },
  { name: 'C-101.TOP_TEMP', unit: '°C', equipment: 'C-101', description: '상압탑 탑정 온도', lo: 118, hi: 124 },
  { name: 'C-101.TOP_PRESS', unit: 'kg/cm²g', equipment: 'C-101', description: '탑정 압력', lo: 1.1, hi: 1.3 },
  { name: 'C-101.REFLUX_FLOW', unit: 't/h', equipment: 'C-101', description: '환류량', lo: 95, hi: 110 },
  { name: 'C-101.REFLUX_RATIO', unit: '-', equipment: 'C-101', description: '환류비', lo: 1.3, hi: 1.7 },
  { name: 'C-101.TRAY10_TEMP', unit: '°C', equipment: 'C-101', description: '10단 온도', lo: 175, hi: 185 },
  { name: 'C-101.TRAY20_TEMP', unit: '°C', equipment: 'C-101', description: '20단 온도', lo: 245, hi: 255 },
  { name: 'C-101.BOTTOM_TEMP', unit: '°C', equipment: 'C-101', description: '탑저 온도', lo: 340, hi: 350 },
  { name: 'C-101.NAPHTHA_DRAW_TEMP', unit: '°C', equipment: 'C-101', description: '나프타 인출 온도', lo: 145, hi: 155 },
  { name: 'C-101.LPG_FLOW', unit: 't/h', equipment: 'C-101', description: 'LPG 생산량', lo: null, hi: null },
  { name: 'C-101.NAPHTHA_FLOW', unit: 't/h', equipment: 'C-101', description: '나프타', lo: null, hi: null },
  { name: 'C-101.KERO_FLOW', unit: 't/h', equipment: 'C-101', description: '등유', lo: null, hi: null },
  { name: 'C-101.DIESEL_FLOW', unit: 't/h', equipment: 'C-101', description: '경유', lo: null, hi: null },
  { name: 'C-101.RESID_FLOW', unit: 't/h', equipment: 'C-101', description: '잔사유', lo: null, hi: null },
  { name: 'H-101.OUTLET_TEMP', unit: '°C', equipment: 'H-101', description: '가열로 출구 온도', lo: 355, hi: 365 },
  { name: 'H-101.FUEL_FLOW', unit: 't/h', equipment: 'H-101', description: '연료 사용량', lo: 9, hi: 10.5 },
  { name: 'H-101.O2', unit: '%', equipment: 'H-101', description: '배가스 O2', lo: 1.5, hi: 5 },
  { name: 'H-101.FLUE_TEMP', unit: '°C', equipment: 'H-101', description: '배가스 온도', lo: 170, hi: 200 },
  { name: 'H-101.CO', unit: 'ppm', equipment: 'H-101', description: '배가스 CO', lo: 0, hi: 100 },
  { name: 'H-101.EFFICIENCY', unit: '%', equipment: 'H-101', description: '열효율', lo: 85, hi: 92 },
  { name: 'P-101.FLOW', unit: 't/h', equipment: 'P-101', description: '원유 이송량', lo: 440, hi: 460 },
  { name: 'P-101.DISCH_PRESS', unit: 'kg/cm²g', equipment: 'P-101', description: '토출 압력', lo: 14, hi: 16 },
  { name: 'P-101.VIB', unit: 'mm/s', equipment: 'P-101', description: '베어링 진동 RMS', lo: 1.8, hi: 2.3 },
  { name: 'P-101.BRG_TEMP', unit: '°C', equipment: 'P-101', description: '베어링 온도', lo: 63, hi: 68 },
  { name: 'P-101.CURRENT', unit: 'A', equipment: 'P-101', description: '모터 전류', lo: 118, hi: 123 },
  { name: 'GD-101.H2S', unit: 'ppm', equipment: 'GD-101', description: '가스감지기 H2S', lo: 0, hi: 1 },
  { name: 'GD-101.LEL', unit: '%LEL', equipment: 'GD-101', description: '가연성가스', lo: 0, hi: 1 },
  { name: 'GD-101.O2', unit: '%', equipment: 'GD-101', description: '산소', lo: 20.7, hi: 21 },
  { name: 'GD-102.H2S', unit: 'ppm', equipment: 'GD-102', description: '가스감지기 H2S', lo: 0, hi: 1 },
  { name: 'GD-102.LEL', unit: '%LEL', equipment: 'GD-102', description: '가연성가스', lo: 0, hi: 1 },
  { name: 'GD-102.O2', unit: '%', equipment: 'GD-102', description: '산소', lo: 20.7, hi: 21 },
]

const catalogByName = new Map(TAG_CATALOG.map((meta) => [meta.name, meta]))

export function findTagMeta(tag: string, metas?: TagMeta[]): TagMeta | undefined {
  return metas?.find((meta) => meta.name === tag) ?? catalogByName.get(tag)
}

export function unitOf(tag: string, metas?: TagMeta[]): string {
  return findTagMeta(tag, metas)?.unit ?? ''
}

export function isOutOfRange(value: number | undefined, meta: TagMeta | undefined): boolean {
  if (value === undefined || !meta) return false
  if (meta.lo !== null && meta.lo !== undefined && value < meta.lo - Math.abs(meta.lo) * 0.02) return true
  if (meta.hi !== null && meta.hi !== undefined && value > meta.hi + Math.abs(meta.hi) * 0.02) return true
  return false
}

export const PRODUCT_TAGS = {
  LPG: 'C-101.LPG_FLOW',
  NAPHTHA: 'C-101.NAPHTHA_FLOW',
  KEROSENE: 'C-101.KERO_FLOW',
  DIESEL: 'C-101.DIESEL_FLOW',
  RESIDUE: 'C-101.RESID_FLOW',
} as const
