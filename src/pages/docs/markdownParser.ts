import type { InlineToken, MarkdownBlock } from './types'

const INLINE_PATTERN =
  /(\[([^\]]+)\]\(([^)\s]+)\)|`([^`]+)`|\*\*([^*]+)\*\*|\*([^*]+)\*)/g

export function isSafeHref(rawHref: string): boolean {
  const href = rawHref.trim()
  if (href.startsWith('/') || href.startsWith('#')) return true
  return /^https?:\/\//i.test(href)
}

export function parseInline(text: string): InlineToken[] {
  const tokens: InlineToken[] = []
  let lastIndex = 0
  INLINE_PATTERN.lastIndex = 0

  let match = INLINE_PATTERN.exec(text)
  while (match !== null) {
    if (match.index > lastIndex) {
      tokens.push({ kind: 'text', text: text.slice(lastIndex, match.index) })
    }

    if (match[2] !== undefined && match[3] !== undefined) {
      if (isSafeHref(match[3])) {
        tokens.push({ kind: 'link', label: match[2], href: match[3].trim() })
      } else {
        tokens.push({ kind: 'text', text: match[2] })
      }
    } else if (match[4] !== undefined) {
      tokens.push({ kind: 'code', text: match[4] })
    } else if (match[5] !== undefined) {
      tokens.push({ kind: 'strong', text: match[5] })
    } else if (match[6] !== undefined) {
      tokens.push({ kind: 'em', text: match[6] })
    }

    lastIndex = match.index + match[0].length
    match = INLINE_PATTERN.exec(text)
  }

  if (lastIndex < text.length) {
    tokens.push({ kind: 'text', text: text.slice(lastIndex) })
  }
  return tokens
}

function splitTableCells(line: string): InlineToken[][] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '')
  return trimmed.split('|').map((cell) => parseInline(cell.trim()))
}

function isTableSeparator(line: string): boolean {
  return /^\|?(\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?$/.test(line.trim())
}

export function parseMarkdown(source: string): MarkdownBlock[] {
  const lines = source.replace(/\r\n/g, '\n').split('\n')
  const blocks: MarkdownBlock[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()

    if (!trimmed) {
      i += 1
      continue
    }

    if (trimmed.startsWith('```')) {
      const language = trimmed.slice(3).trim()
      const codeLines: string[] = []
      i += 1
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i])
        i += 1
      }
      if (i < lines.length) i += 1
      blocks.push({ kind: 'code', language, code: codeLines.join('\n') })
      continue
    }

    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed)
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4
      blocks.push({ kind: 'heading', level, tokens: parseInline(headingMatch[2]) })
      i += 1
      continue
    }

    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      blocks.push({ kind: 'hr' })
      i += 1
      continue
    }

    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1])
    ) {
      const headers = splitTableCells(trimmed)
      i += 2
      const rows: InlineToken[][][] = []
      while (i < lines.length && lines[i].trim().includes('|')) {
        rows.push(splitTableCells(lines[i]))
        i += 1
      }
      blocks.push({ kind: 'table', headers, rows })
      continue
    }

    if (trimmed.startsWith('>')) {
      const quoteLines: InlineToken[][] = []
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(parseInline(lines[i].trim().replace(/^>\s?/, '')))
        i += 1
      }
      blocks.push({ kind: 'blockquote', lines: quoteLines })
      continue
    }

    if (/^[-*]\s+/.test(trimmed)) {
      const items: InlineToken[][] = []
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(parseInline(lines[i].trim().replace(/^[-*]\s+/, '')))
        i += 1
      }
      blocks.push({ kind: 'list', ordered: false, items })
      continue
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: InlineToken[][] = []
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(parseInline(lines[i].trim().replace(/^\d+\.\s+/, '')))
        i += 1
      }
      blocks.push({ kind: 'list', ordered: true, items })
      continue
    }

    const paraLines: string[] = []
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,4}\s+|```|>|[-*]\s+|\d+\.\s+|-{3,}$|\*{3,}$)/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim())
      i += 1
    }
    blocks.push({ kind: 'paragraph', tokens: parseInline(paraLines.join(' ')) })
  }

  return blocks
}
