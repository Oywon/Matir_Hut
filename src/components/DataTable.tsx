import { EmptyState } from './States'
import { type DataTableColumn, cn } from './tokens'

type DataTableProps<T> = {
  columns: DataTableColumn<T>[]
  rows: T[]
  getRowKey: (row: T) => string
  emptyTitle?: string
  emptyMessage?: string
  className?: string
}

export function DataTable<T>({
  columns,
  rows,
  getRowKey,
  emptyTitle = 'কোনো তথ্য পাওয়া যায়নি',
  emptyMessage,
  className,
}: DataTableProps<T>) {
  if (!rows.length) {
    return <EmptyState title={emptyTitle} message={emptyMessage} className={className} />
  }

  return (
    <div className={cn('sh-table-wrap', className)}>
      <table className="sh-table">
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                className={column.align === 'right' ? 'sh-table-align-right' : undefined}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={getRowKey(row)}>
              {columns.map((column) => (
                <td
                  key={column.key}
                  className={column.align === 'right' ? 'sh-table-align-right' : undefined}
                >
                  {column.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
