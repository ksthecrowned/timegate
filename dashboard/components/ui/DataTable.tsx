'use client'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { SkeletonBlock, SkeletonDataTableBody } from '@/components/ui/Skeleton'
import { useAnchoredPosition } from '@/lib/hooks/use-anchored-position'
import { http, HttpError } from '@/lib/http'
import { ApiErrorBanner } from '../timegate/ui'
import { downloadBase64File } from '@/lib/timegate/attendance'
import { formatApiDate } from '@/lib/date-utils'
import { compareCells, nodeText, toCsv, valueText } from '@/lib/table-text'

export interface Column<T> {
  id?: string
  key: keyof T | string
  label: string
  sortable?: boolean
  filterable?: boolean
  filterPlaceholder?: string
  render?: (value: unknown, row: T) => React.ReactNode
  className?: string
}

/** Pagination pilotée par l’API (`meta`) — pas de slice client sur `data`. */
export type ServerPaginationProps = {
  page: number
  limit: number
  total: number
  totalPages: number
  onPageChange: (page: number) => void
  onPageSizeChange?: (limit: number) => void
  /** Recherche et tri faits par l'API, sur toute la liste et pas seulement la page affichée. */
  search: string
  onSearchChange: (search: string) => void
  sort: { key: string; dir: 'asc' | 'desc' } | null
  onSortChange: (sort: { key: string; dir: 'asc' | 'desc' }) => void
  /** Toutes les lignes filtrées, pour l'export CSV. */
  loadAll?: () => Promise<{ data: unknown[]; total: number }>
}

interface DataTableProps<T> {
  data: T[]
  columns: Column<T>[]
  searchPlaceholder?: string
  pageSize?: number
  emptyMessage?: string
  actions?: (row: T) => React.ReactNode
  entityLabel?: string
  tableId?: string
  /** Export produit par l’API (CSV et PDF). Sans lui, le CSV reprend le tableau affiché. */
  apiBaseUrl?: string
  exportParams?: Record<string, string | undefined>
  loading?: boolean
  onRowClick?: (row: T) => void
  selectedRowId?: string
  rowIdKey?: keyof T
  /** Id de la ligne développée (détail sous la ligne). */
  expandedRowId?: string | null
  renderExpandedRow?: (row: T) => React.ReactNode
  /** Si défini : page courante = `data` déjà paginée côté API. */
  serverPagination?: ServerPaginationProps
  /** Nombre réel de lignes côté API : prévient si `data` n'en contient qu'une partie. */
  availableTotal?: number
  /** Sans carte autour, quand le tableau est déjà dans une carte. */
  embedded?: boolean
}

const toolbarBtnClass =
  'py-2 px-3 inline-flex items-center gap-x-2 text-sm rounded-lg border border-slate-200/80 bg-surface-card text-slate-700 shadow-xs hover:bg-slate-50 focus:outline-none dark:bg-surface-elevated-dark dark:border-border-dark dark:text-slate-200 dark:hover:bg-surface-card-dark whitespace-nowrap'

const toolbarInputClass =
  'py-2 px-3 block w-full border border-slate-200/80 shadow-xs rounded-lg text-sm text-slate-800 bg-surface focus:border-primary focus:ring-primary disabled:opacity-50 dark:bg-surface-dark dark:border-border-dark dark:text-slate-200 dark:placeholder-slate-500'

const sortHeaderClass =
  'py-1 px-2.5 inline-flex items-center border border-transparent text-sm text-slate-500 rounded-md hover:border-slate-200 dark:text-slate-400 dark:hover:border-border-dark'

const pageBtnClass =
  'p-2.5 min-w-[40px] inline-flex justify-center items-center text-sm rounded-full text-slate-700 hover:bg-slate-100 disabled:opacity-50 disabled:pointer-events-none dark:text-slate-200 dark:hover:bg-surface-elevated-dark'

const pageBtnActiveClass =
  'bg-primary/10 text-primary font-medium dark:bg-primary/15 dark:text-teal-300'

/** Les boutons restent visibles quand le tableau est plus large que l'écran. */
const stickyActionsClass = 'sticky end-0 z-[1] bg-surface-card dark:bg-surface-card-dark'

const SortSVG = () => (
  <svg className="size-3.5 ms-1 -me-0.5 text-slate-400 dark:text-slate-500" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
    <path d="m7 15 5 5 5-5"/>
    <path d="m7 9 5-5 5 5"/>
  </svg>
)

const FilterSVG = () => (
  <svg className="shrink-0 size-3.5" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
    <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/>
  </svg>
)

/** Filtre d'une colonne, rendu hors du tableau pour ne pas être coupé quand il est court. */
function ColumnFilter({ label, placeholder, value, onChange }: {
  label: string
  placeholder: string
  value: string
  onChange: (value: string) => void
}) {
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const style = useAnchoredPosition(buttonRef, panelRef, open)
  const placed = style.visibility !== 'hidden'

  useEffect(() => {
    if (open && placed) panelRef.current?.querySelector('input')?.focus({ preventScroll: true })
  }, [open, placed])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (panelRef.current?.contains(target) || buttonRef.current?.contains(target)) return
      setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => document.removeEventListener('pointerdown', onPointerDown, true)
  }, [open])

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={`Filtrer : ${label}`}
        aria-expanded={open}
        className={`ms-2 size-[30px] inline-flex justify-center items-center rounded-lg border border-transparent hover:border-slate-200 focus:outline-none focus-visible:border-primary dark:hover:border-border-dark ${
          value ? 'bg-primary/10 text-primary dark:text-accent' : 'text-slate-500 dark:text-slate-400'
        }`}
      >
        <FilterSVG/>
      </button>
      {open
        ? createPortal(
            <div ref={panelRef} style={style} className="z-50 w-52 tg-card p-2 shadow-md">
              <input
                type="text"
                aria-label={`Filtrer : ${label}`}
                value={value}
                onChange={(e) => onChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Escape' && e.key !== 'Enter') return
                  setOpen(false)
                  buttonRef.current?.focus()
                }}
                placeholder={placeholder}
                className="py-1 px-2.5 block w-full border border-slate-200/80 rounded-md text-[13px] bg-surface focus:border-primary focus:ring-primary dark:bg-surface-dark dark:border-border-dark dark:text-slate-200 dark:placeholder-slate-500"
              />
            </div>,
            document.body,
          )
        : null}
    </>
  )
}

/** Texte d'une cellule tel qu'affiché. Pour l'export, les dates sont au format 31/12/2026. */
function cellText<T extends Record<string, unknown>>(col: Column<T>, row: T, forExport = false): string {
  const value = row[col.key as keyof T]
  if (forExport && typeof value === 'string' && /^\d{4}-\d{2}-\d{2}(T|$)/.test(value) && col.render) {
    const shown = nodeText(col.render(value, row))
    return shown === formatApiDate(value)
      ? value.slice(0, 10).split('-').reverse().join('/')
      : new Date(value).toLocaleString('fr-FR').replace(',', '')
  }
  return (col.render ? nodeText(col.render(value, row)) : '') || valueText(value)
}

export default function DataTable<T extends Record<string, unknown>>({
  data, columns, searchPlaceholder = 'Rechercher…', pageSize: defaultPageSize = 20,
  emptyMessage = 'Aucune donnée disponible.', actions, entityLabel = 'entrées', tableId = 'table',
  apiBaseUrl, exportParams, loading = false, onRowClick, selectedRowId, rowIdKey = 'id' as keyof T,
  expandedRowId = null, renderExpandedRow, serverPagination, availableTotal, embedded = false,
}: DataTableProps<T>) {
  const safeData = data ?? []
  const serverMode = Boolean(serverPagination)
  const [localSearch, setLocalSearch] = useState('')
  const search = serverPagination ? serverPagination.search : localSearch
  const setSearch = serverPagination ? serverPagination.onSearchChange : setLocalSearch
  const [colFilters, setColFilters] = useState<Record<string, string>>({})
  const [sortKey, setSortKey] = useState<string | null>(null)
  const [sortDir, setSortDir] = useState<'asc'|'desc'>('asc')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(defaultPageSize)

  const [exportingCSV, setExportingCSV] = useState(false)
  const [exportingPDF, setExportingPDF] = useState(false)
  const [error, setError] = useState('')

  const activePage = serverMode ? serverPagination!.page : page
  const activePageSize = serverMode ? serverPagination!.limit : pageSize

  const filtered = useMemo(() => {
    let rows = safeData
    // En pagination serveur, l'API a déjà cherché dans toute la liste.
    if (serverMode) return rows
    if (search) {
      const q = search.trim().toLowerCase()
      rows = rows.filter((r) =>
        `${columns.map((c) => cellText(c, r)).join(' ')} ${valueText(r)}`.toLowerCase().includes(q),
      )
    }
    Object.entries(colFilters).forEach(([k, v]) => {
      const col = columns.find((c) => String(c.key) === k)
      if (v && col) rows = rows.filter((r) => cellText(col, r).toLowerCase().includes(v.toLowerCase()))
    })
    return rows
  }, [safeData, search, colFilters, columns, serverMode])

  const sorted = useMemo(() => {
    if(!sortKey || serverMode) return filtered
    return [...filtered].sort((a,b) => {
      const order = compareCells(a[sortKey], b[sortKey])
      return sortDir === 'asc' ? order : -order
    })
  }, [filtered, sortKey, sortDir, serverMode])

  const totalCount = serverMode ? serverPagination!.total : sorted.length
  const totalPages = serverMode
    ? Math.max(1, serverPagination!.totalPages || Math.ceil(totalCount / activePageSize) || 1)
    : Math.max(1, Math.ceil(sorted.length / activePageSize))
  const paginated = serverMode
    ? sorted
    : sorted.slice((activePage - 1) * activePageSize, activePage * activePageSize)
  const from =
    totalCount === 0 ? 0 : (activePage - 1) * activePageSize + 1
  const to = Math.min(activePage * activePageSize, totalCount)

  const goToPage = (next: number) => {
    if (serverMode) serverPagination!.onPageChange(next)
    else setPage(next)
  }

  const changePageSize = (next: number) => {
    if (serverMode) {
      serverPagination!.onPageSizeChange?.(next)
      return
    }
    setPageSize(next)
    setPage(1)
  }

  const handleSort = (key:string) => {
    if (serverPagination) {
      const current = serverPagination.sort
      serverPagination.onSortChange({ key, dir: current?.key === key && current.dir === 'desc' ? 'asc' : 'desc' })
      return
    }
    if(sortKey===key) setSortDir(d=>d==='asc'?'desc':'asc')
    else{setSortKey(key);setSortDir('asc')}
    setPage(1)
  }

  // Page numbers to show
  const pageNums: number[] = []
  if(totalPages<=7) { for(let i=1;i<=totalPages;i++) pageNums.push(i) }
  else if(activePage<=4) { for(let i=1;i<=7;i++) pageNums.push(i) }
  else if(activePage>=totalPages-3) { for(let i=totalPages-6;i<=totalPages;i++) pageNums.push(i) }
  else { for(let i=activePage-3;i<=activePage+3;i++) pageNums.push(i) }


  const exportCSV = async () => {
    setExportingCSV(true)
    setError('')
    try {
      let rows = sorted
      if (!apiBaseUrl && serverPagination?.loadAll) {
        const all = await serverPagination.loadAll()
        rows = all.data as T[]
        if (all.total > rows.length) {
          setError(
            `Export limité à ${rows.length.toLocaleString('fr-FR')} lignes sur ${all.total.toLocaleString('fr-FR')} : affinez la recherche ou les filtres.`,
          )
        }
      }
      const res = apiBaseUrl
        ? await http.get<{ filename: string; csv: string }>(apiBaseUrl + '/export', {
            params: { ...exportParams, format: 'csv' },
          })
        : {
            filename: `${entityLabel.replace(/[^\p{L}\d]+/gu, '-')}.csv`,
            csv: toCsv([
              columns.map((c) => c.label),
              ...rows.map((row) => columns.map((c) => cellText(c, row, true))),
            ]),
          }
      const blob = new Blob([res.csv], { type: 'text/csv;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = res.filename
      anchor.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Export impossible')
    } finally {
      setExportingCSV(false)
    }
  }

  const exportPDF = async () => {
    setExportingPDF(true)
    setError('')
    try {
      const res = await http.get<{ filename: string; contentBase64: string; mimeType: string }>
        (apiBaseUrl + '/export', {
          params: { ...exportParams, format: 'pdf' },
        })
      downloadBase64File(res.contentBase64, res.filename, res.mimeType)
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Export PDF impossible')
    } finally {
      setExportingPDF(false)
    }
  }
  return (
    <div className={`flex flex-col w-full mx-auto ${embedded ? '' : 'tg-card border-t-4 border-t-primary mb-4 shadow-xs'} ${loading ? 'opacity-90' : ''}`} aria-busy={loading}>
      <div className="py-4 md:py-5 px-3 rounded-xl">

        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-2 mb-4">
          <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
            <div className="relative sm:max-w-xs">
              <label className="sr-only">Recherche</label>
              <input type="text" value={search} onChange={e=>{setSearch(e.target.value);if(!serverMode) setPage(1)}}
                className={`ps-9 ${toolbarInputClass}`}
                placeholder={searchPlaceholder} />
              <div className="absolute inset-y-0 start-0 flex items-center pointer-events-none ps-3">
                <svg className="size-4 text-slate-400 dark:text-slate-500" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>
                </svg>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:justify-end">
            {search || Object.values(colFilters).some(Boolean) ? (
            <button type="button" title="Effacer la recherche et les filtres" onClick={()=>{setSearch('');setColFilters({});if(!serverMode) setPage(1)}}
              className={toolbarBtnClass}>
              Effacer
            </button>
            ) : null}
            {/* Page size */}
            <div className="w-24 shrink-0">
            <select
              aria-label="Lignes par page"
              value={activePageSize}
              onChange={e=>changePageSize(Number(e.target.value))}
              disabled={serverMode && !serverPagination?.onPageSizeChange}
              className={`pe-8 ${toolbarInputClass}`}>
              {[10,15,20,25,50].map(n=><option key={n} value={n}>{n}</option>)}
            </select>
            </div>
            {/* Export CSV */}
            <button
              type="button"
              onClick={() => exportCSV()}
              className={toolbarBtnClass}
              disabled={exportingCSV}
            >
              <svg className="shrink-0 size-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>
              </svg>
              {exportingCSV ? "Export…" : "Exporter CSV"}
            </button>
            {/* Export PDF */}
            {apiBaseUrl ? (
            <button
              type="button"
              onClick={() => exportPDF()}
              className={toolbarBtnClass}
              disabled={exportingPDF}
            >
              <svg className="shrink-0 size-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>
              </svg>
              {exportingPDF ? "Export…" : "Exporter PDF"}
            </button>
            ) : null}
          </div>
        </div>

        {/* Téléphone : une carte par ligne. Au-delà : le tableau */}
        <ul className="divide-y divide-slate-200/80 border-y border-slate-200/80 md:hidden dark:divide-border-dark dark:border-border-dark">
          {loading ? (
            Array.from({ length: 5 }).map((_, i) => (
              <li key={i} className="space-y-2 py-4">
                <SkeletonBlock className="h-3 w-1/2" />
                <SkeletonBlock className="h-3 w-3/4" />
              </li>
            ))
          ) : paginated.length === 0 ? (
            <li className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">{emptyMessage}</li>
          ) : (
            paginated.map((row, i) => {
              const rowId = String(row[rowIdKey] ?? '')
              const show = (col: Column<T>) =>
                col.render ? col.render(row[col.key as keyof T], row) : String(row[col.key as keyof T] ?? '—')
              const [title, ...rest] = columns
              const details = rest.filter((col) => !['', '—'].includes(cellText(col, row).trim()))
              return (
                <li key={rowId || i} className="py-3.5 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <div
                      className="min-w-0 flex-1 font-semibold text-slate-900 dark:text-white"
                      onClick={onRowClick ? () => onRowClick(row) : undefined}
                    >
                      {show(title)}
                    </div>
                    {actions ? <div className="inline-flex shrink-0 gap-x-2">{actions(row)}</div> : null}
                  </div>
                  {details.length > 0 ? (
                    <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2">
                      {details.map((col, c) => (
                        <div key={`${col.id ?? String(col.key)}-${c}`} className="min-w-0">
                          <dt className="text-xs text-slate-500 dark:text-slate-400">{col.label}</dt>
                          <dd className="break-words text-slate-800 dark:text-slate-200">{show(col)}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : null}
                  {renderExpandedRow && expandedRowId && rowId === expandedRowId ? (
                    <div className="mt-3 rounded-lg bg-slate-50/70 p-3 dark:bg-white/3">{renderExpandedRow(row)}</div>
                  ) : null}
                </li>
              )
            })
          )}
        </ul>
        <div className="relative hidden overflow-x-auto md:block">
          <div className="min-w-full inline-block align-middle">
            <div>
              <table className="min-w-full">
                <thead className="border-b border-slate-200/80 dark:border-border-dark bg-slate-50/80 dark:bg-surface-elevated-dark/50">
                  <tr>
                    {columns.map((col, colIndex) => (
                      <th key={`${col.id ?? String(col.key)}-${colIndex}`} scope="col" className="py-1 group text-start font-normal focus:outline-none">
                        {col.filterable && !serverMode ? (
                          <div className="flex items-center">
                            <span className="py-1 px-2.5 text-sm text-slate-500 rounded-md dark:text-slate-400">{col.label}</span>
                            <ColumnFilter
                              label={col.label}
                              placeholder={col.filterPlaceholder ?? col.label.toLowerCase()}
                              value={colFilters[String(col.key)] ?? ''}
                              onChange={(value) => {
                                setColFilters((f) => ({ ...f, [String(col.key)]: value }))
                                if (!serverMode) setPage(1)
                              }}
                            />
                          </div>
                        ) : (
                          <div className={`${sortHeaderClass} ${col.sortable ? 'cursor-pointer select-none' : ''}`}
                            onClick={()=>col.sortable&&handleSort(String(col.key))}>
                            {col.label}
                            {serverPagination?.sort?.key === String(col.key) ? (
                              <i
                                className={`fa-solid ${serverPagination.sort.dir === 'asc' ? 'fa-arrow-up' : 'fa-arrow-down'} ms-1.5 text-xs text-primary dark:text-accent`}
                                aria-label={serverPagination.sort.dir === 'asc' ? 'Tri croissant' : 'Tri décroissant'}
                              />
                            ) : (
                              col.sortable && <SortSVG/>
                            )}
                          </div>
                        )}
                      </th>
                    ))}
                    {actions && <th scope="col" className={`${stickyActionsClass} bg-slate-50! dark:bg-surface-elevated-dark! py-2 px-3 text-end font-normal text-sm text-slate-500 dark:text-slate-400`}>Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-border-dark">
                  {loading ? (
                    <SkeletonDataTableBody
                      columns={columns.length}
                      hasActions={!!actions}
                    />
                  ) : paginated.length === 0 ? (
                    <tr><td colSpan={columns.length+(actions?1:0)} className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">{emptyMessage}</td></tr>
                  ) : paginated.map((row,i) => {
                    const rowId = String(row[rowIdKey] ?? '')
                    const isSelected = !!onRowClick && !!selectedRowId && rowId === selectedRowId
                    const isExpanded = !!renderExpandedRow && !!expandedRowId && rowId === expandedRowId
                    const colSpan = columns.length + (actions ? 1 : 0)
                    return (
                    <Fragment key={rowId || i}>
                    <tr
                      onClick={onRowClick ? () => onRowClick(row) : undefined}
                      className={[
                        onRowClick ? 'cursor-pointer hover:bg-slate-50 dark:hover:bg-surface-elevated-dark/50' : '',
                        isSelected || isExpanded ? 'bg-primary/5 dark:bg-primary/10' : '',
                      ].filter(Boolean).join(' ')}
                    >
                      {columns.map((col, colIndex) => (
                        <td key={`${col.id ?? String(col.key)}-${i}-${colIndex}`} className={`p-3 whitespace-nowrap text-sm text-slate-800 dark:text-slate-200 ${col.className??''}`}>
                          {col.render?col.render(row[col.key as keyof T],row):String(row[col.key as keyof T]??'—')}
                        </td>
                      ))}
                      {actions && <td onClick={(e) => e.stopPropagation()} className={`${stickyActionsClass} p-3 whitespace-nowrap text-end text-sm font-medium`}><div className="inline-flex gap-x-2">{actions(row)}</div></td>}
                    </tr>
                    {isExpanded ? (
                      <tr className="bg-slate-50/70 dark:bg-white/3">
                        <td colSpan={colSpan} className="p-0">
                          <div className="border-t border-slate-200/80 px-4 py-3 dark:border-border-dark">
                            {renderExpandedRow(row)}
                          </div>
                        </td>
                      </tr>
                    ) : null}
                    </Fragment>
                  )})}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Pagination */}
        <div className="mt-4 flex flex-wrap items-center gap-y-2">
          {totalPages > 1 ? (
          <div className="flex items-center space-x-1">
            <button type="button" onClick={()=>goToPage(Math.max(1,activePage-1))} disabled={activePage===1}
              className={pageBtnClass}>
              <span>«</span>
            </button>
            {pageNums.map(pg=>(
              <button type="button" key={pg} onClick={()=>goToPage(pg)}
                className={`${pageBtnClass} ${pg===activePage ? pageBtnActiveClass : ''}`}>
                {pg}
              </button>
            ))}
            <button type="button" onClick={()=>goToPage(Math.min(totalPages,activePage+1))} disabled={activePage===totalPages || totalCount===0}
              className={pageBtnClass}>
              <span>»</span>
            </button>
          </div>
          ) : null}
          <div className="text-xs text-slate-500 ms-auto dark:text-slate-400">
            {loading ? (
              <SkeletonBlock className="inline-block h-3 w-48 rounded-full align-middle" />
            ) : (
              <>
                Affichage <span className="font-semibold">{from}</span>–
                <span className="font-semibold">{to}</span> sur{' '}
                <span className="font-semibold">{totalCount}</span> {entityLabel}
              </>
            )}
          </div>
        </div>

        {!loading && availableTotal && availableTotal > safeData.length ? (
          <p className="mt-3 text-sm text-amber-700 dark:text-amber-400" role="status">
            Seules les {safeData.length.toLocaleString('fr-FR')} lignes les plus récentes sur{' '}
            {availableTotal.toLocaleString('fr-FR')} sont chargées : la recherche et les filtres ne portent que sur
            elles.
          </p>
        ) : null}

        <ApiErrorBanner message={error} />
      </div>
    </div>
  )
}
