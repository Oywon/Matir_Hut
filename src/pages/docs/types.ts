export type InlineToken =
  | { kind: 'text'; text: string }
  | { kind: 'strong'; text: string }
  | { kind: 'em'; text: string }
  | { kind: 'code'; text: string }
  | { kind: 'link'; label: string; href: string }

export type MarkdownBlock =
  | { kind: 'heading'; level: 1 | 2 | 3 | 4; tokens: InlineToken[] }
  | { kind: 'paragraph'; tokens: InlineToken[] }
  | { kind: 'list'; ordered: boolean; items: InlineToken[][] }
  | { kind: 'blockquote'; lines: InlineToken[][] }
  | { kind: 'code'; language: string; code: string }
  | { kind: 'table'; headers: InlineToken[][]; rows: InlineToken[][][] }
  | { kind: 'hr' }

export type DocEntry = {
  slug: string
  title: string
  category: string
  path: string
  fromRepoDocs: boolean
  content: string
}

export type DocsCatalog = {
  entries: DocEntry[]
  hasRepoDocs: boolean
}
