import type { RagDocument, RagSource } from '../api/types'

interface CorpusChunk {
  docId: string
  title: string
  chunkId: string
  text: string
  keywords: string[]
}

export const RAG_CHUNKS: CorpusChunk[] = [
  {
    docId: 'SOP-GAS-002',
    title: '가스측정 및 경보 기준 SOP',
    chunkId: '3',
    text: '작업 전 가스측정은 H2S 10ppm 미만, LEL 10% 미만(화기작업은 1% 미만), 산소 19.5~23.5% 범위를 모두 만족해야 한다. 측정값이 기준을 벗어나면 작업허가를 발행하지 않고 환기·퍼지 후 재측정한다.',
    keywords: ['h2s', 'lel', '가스측정', '산소', 'o2', 'gas', '기준', 'criteria'],
  },
  {
    docId: 'SOP-GAS-002',
    title: '가스측정 및 경보 기준 SOP',
    chunkId: '5',
    text: '고정식 감지기 경보는 H2S 1차 10ppm, 2차 15ppm, LEL 1차 10%, 2차 25%로 설정한다. 2차 경보 시 해당 구역 작업을 즉시 중지하고 대피하며, 공기호흡기 착용 대응조만 진입한다.',
    keywords: ['h2s', '경보', 'alarm', 'lel', '대피', '감지기', 'detector'],
  },
  {
    docId: 'SOP-HOT-004',
    title: '화기작업 안전 절차',
    chunkId: '2',
    text: '펌프 등 회전기기 화기작업 전에는 배관 내 유체 배출 및 질소 퍼지, 주변 11m 이내 가연물 제거, 소화기 2대와 화재감시자 배치, 가스측정(LEL 1% 미만) 확인이 필수다.',
    keywords: ['화기', 'hot', '용접', '펌프', 'pump', '소화기', '퍼지', 'welding'],
  },
  {
    docId: 'SOP-LOTO-003',
    title: 'LOTO(잠금·표지) 절차',
    chunkId: '4',
    text: '격리 지점마다 개인 잠금장치와 표지를 부착하고, 전기 차단은 MCC 차단 후 현장 기동 스위치로 무전압을 확인한다. 밸브 격리는 이중 차단·배출(DBB)을 원칙으로 하며 확인자는 허가서에 서명한다.',
    keywords: ['loto', '잠금', '격리', 'isolation', '차단', 'mcc', 'lock'],
  },
  {
    docId: 'SOP-PTW-001',
    title: '작업허가(PTW) 운영 절차',
    chunkId: '1',
    text: '작업허가는 신청 → 위험성평가 → 가스측정 → LOTO → 허가권자 승인 순으로 진행한다. 같은 설비에서 시간이 겹치는 허가(SIMOPS)가 있으면 승인할 수 없으며 작업 조정 후 재신청한다.',
    keywords: ['ptw', '작업허가', 'simops', '승인', 'permit', 'approval'],
  },
  {
    docId: 'INC-2024-017',
    title: '원유 이송펌프 베어링 손상 사고사례',
    chunkId: '2',
    text: '진동 RMS가 2.8mm/s를 넘으며 서서히 증가했으나 조치가 지연되어 베어링이 소손되고 펌프가 트립되었다. 이후 예비펌프 전환 기준을 진동 4.5mm/s로 강화하고, 이상감지 경보 시 24시간 내 점검 작업오더를 발행하도록 개선했다.',
    keywords: ['펌프', 'pump', '진동', 'vibration', '베어링', 'bearing', '사고', '사례'],
  },
  {
    docId: 'MSDS-H2S',
    title: '황화수소(H2S) 물질안전보건자료',
    chunkId: '1',
    text: '황화수소는 10ppm에서 눈·호흡기 자극, 100ppm 이상에서 후각 마비가 일어나 냄새로 농도를 판단하면 안 된다. 노출 시 즉시 신선한 공기가 있는 곳으로 이동하고 의료 조치를 받는다.',
    keywords: ['h2s', '황화수소', '노출', 'msds', '후각'],
  },
]

export const RAG_DOCUMENTS: RagDocument[] = Array.from(new Map(RAG_CHUNKS.map((chunk) => [chunk.docId, chunk])).values()).map((chunk) => ({
  docId: chunk.docId,
  title: chunk.title,
  chunks: RAG_CHUNKS.filter((candidate) => candidate.docId === chunk.docId).length,
}))

export function retrieve(question: string, k = 4): RagSource[] {
  const lower = question.toLowerCase()
  const scored = RAG_CHUNKS.map((chunk) => {
    const hits = chunk.keywords.filter((keyword) => lower.includes(keyword)).length
    return { chunk, score: hits === 0 ? 0.2 : Math.min(0.95, 0.55 + hits * 0.12) }
  })
    .sort((left, right) => right.score - left.score)
    .slice(0, k)
  return scored.map(({ chunk, score }) => ({ docId: chunk.docId, title: chunk.title, chunkId: chunk.chunkId, text: chunk.text, score: Number(score.toFixed(2)) }))
}

export function composeAnswer(question: string, sources: RagSource[]): string {
  const top = sources.slice(0, 3)
  const lines = top.map((source, index) => `${source.text.split('. ')[0].replace(/\.$/, '')}.[${index + 1}]`)
  return `질문 "${question}"에 대한 사내 SOP·사고사례 기반 답변입니다.\n\n${lines.map((line) => `• ${line}`).join('\n')}\n\n작업 전 허가권자와 안전관리자에게 최종 확인을 받으세요.`
}
