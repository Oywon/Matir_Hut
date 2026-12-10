import type { ReactNode } from 'react'
import { parseMarkdown } from './markdownParser'
import type { InlineToken, MarkdownBlock } from './types'

function renderTokens(tokens: InlineToken[], keyPrefix: string): ReactNode[] {
  return tokens.map((token, idx) => {
    const key = `${keyPrefix}-${idx}`
    if (token.kind === 'strong') return <strong key={key}>{token.text}</strong>
    if (token.kind === 'em') return <em key={key}>{token.text}</em>
    if (token.kind === 'code') return <code key={key}>{token.text}</code>
    if (token.kind === 'link') {
      const isExternal = /^https?:\/\//i.test(token.href)
      return (
        <a
          key={key}
          href={token.href}
          target={isExternal ? '_blank' : undefined}
          rel={isExternal ? 'noopener noreferrer' : undefined}
        >
          {token.label}
        </a>
      )
    }
    return <span key={key}>{token.text}</span>
  })
}

function renderBlock(block: MarkdownBlock, index: number): ReactNode {
  const key = `blk-${index}`
  if (block.kind === 'heading') {
    const content = renderTokens(block.tokens, key)
    if (block.level === 1) return <h1 key={key}>{content}</h1>
    if (block.level === 2) return <h2 key={key}>{content}</h2>
    if (block.level === 3) return <h3 key={key}>{content}</h3>
    return <h4 key={key}>{content}</h4>
  }
  if (block.kind === 'paragraph') {
    return <p key={key}>{renderTokens(block.tokens, key)}</p>
  }
  if (block.kind === 'hr') {
    return <hr key={key} className="sh-docs-hr" />
  }
  if (block.kind === 'code') {
    return (
      <pre key={key} className="sh-docs-code">
        <code>{block.code}</code>
      </pre>
    )
  }
  if (block.kind === 'blockquote') {
    return (
      <blockquote key={key}>
        {block.lines.map((line, lineIdx) => (
          <p key={`${key}-q-${lineIdx}`}>{renderTokens(line, `${key}-q-${lineIdx}`)}</p>
        ))}
      </blockquote>
    )
  }
  if (block.kind === 'list') {
    const ListTag = block.ordered ? 'ol' : 'ul'
    return (
      <ListTag key={key}>
        {block.items.map((item, itemIdx) => (
          <li key={`${key}-li-${itemIdx}`}>
            {renderTokens(item, `${key}-li-${itemIdx}`)}
          </li>
        ))}
      </ListTag>
    )
  }
  return (
    <div key={key} className="sh-table-wrap">
      <table className="sh-table">
        <thead>
          <tr>
            {block.headers.map((cell, cIdx) => (
              <th key={`${key}-th-${cIdx}`}>{renderTokens(cell, `${key}-th-${cIdx}`)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {block.rows.map((row, rIdx) => (
            <tr key={`${key}-tr-${rIdx}`}>
              {row.map((cell, cIdx) => (
                <td key={`${key}-td-${rIdx}-${cIdx}`}>
                  {renderTokens(cell, `${key}-td-${rIdx}-${cIdx}`)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function MarkdownRenderer({ content }: { content: string }) {
  const blocks = parseMarkdown(content)
  return <article className="sh-docs-prose">{blocks.map(renderBlock)}</article>
}
