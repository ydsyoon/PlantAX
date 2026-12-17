export interface TextSegment {
  text: string
  highlighted: boolean
}

const STOP_WORDS = new Set(['the', 'and', 'for', 'with', 'what', 'how', 'when', 'are', 'is', '무엇', '어떻게', '있나요', '알려줘', '대한', '하는', '해야', '하나요', '경우'])

export function extractKeywords(question: string): string[] {
  const tokens = question
    .toLowerCase()
    .split(/[\s,.?!()[\]{}"'“”‘’:;/]+/)
    .map((token) => token.replace(/(은|는|이|가|을|를|에|의|와|과|로|으로|에서|시)$/u, ''))
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token))
  return Array.from(new Set(tokens)).sort((left, right) => right.length - left.length)
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function highlightSegments(text: string, keywords: string[]): TextSegment[] {
  if (!text) return []
  if (keywords.length === 0) return [{ text, highlighted: false }]
  const pattern = new RegExp(`(${keywords.map(escapeRegExp).join('|')})`, 'giu')
  const segments: TextSegment[] = []
  let lastIndex = 0
  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0
    if (index > lastIndex) segments.push({ text: text.slice(lastIndex, index), highlighted: false })
    segments.push({ text: match[0], highlighted: true })
    lastIndex = index + match[0].length
  }
  if (lastIndex < text.length) segments.push({ text: text.slice(lastIndex), highlighted: false })
  return segments
}

export interface AnswerPart {
  text: string
  citation: number | null
}

export function splitCitations(answer: string): AnswerPart[] {
  const parts: AnswerPart[] = []
  let lastIndex = 0
  for (const match of answer.matchAll(/\[(\d{1,2})\]/g)) {
    const index = match.index ?? 0
    if (index > lastIndex) parts.push({ text: answer.slice(lastIndex, index), citation: null })
    parts.push({ text: match[0], citation: Number(match[1]) })
    lastIndex = index + match[0].length
  }
  if (lastIndex < answer.length) parts.push({ text: answer.slice(lastIndex), citation: null })
  return parts
}
