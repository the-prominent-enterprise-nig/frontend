'use client'

import { formatManilaDate } from '@/src/libs/format/manila-date'
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Plus, RefreshCw, Search, Pencil, Trash2, CheckCircle, Undo2 } from 'lucide-react'
import { hasPermission } from '@/src/hooks/usePermission'
import { ACCOUNTING_PERMISSIONS } from '@/src/libs/guards/accounting-permissions'
import { type SessionUser } from '@/src/libs/guards/permission'
import {
  getJournalEntries,
  postJournalEntry,
  deleteJournalEntry,
  reverseJournalEntry,
  type JournalEntry,
} from '@/src/libs/data/AccountingData'
import { entryJournalLabel } from '@/src/libs/format/journalType'
import JournalEntryFormDialog from './JournalEntryFormDialog'

function statusBadge(s: string) {
  if (s === 'POSTED') return 'bg-emerald-50 text-emerald-700 border border-emerald-200'
  return 'bg-amber-50 text-amber-700 border border-amber-200'
}

function formatMoney(v: number | undefined | null) {
  if (!v) return '—'
  return new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(v)
}

export default function JournalEntriesList({ session }: { session: SessionUser | null }) {
  const router = useRouter()
  const [items, setItems] = useState<JournalEntry[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<JournalEntry | null>(null)
  // What a Reverse just did. Reverse leaves the original row as it was and books
  // a separate REV- entry dated today, which lands on page 1 whatever page (or
  // search) the user was on — so without this it reads as if nothing happened.
  const [reversedNotice, setReversedNotice] = useState<{
    original: string
    reversal: JournalEntry
  } | null>(null)

  const canCreate = hasPermission(session, ACCOUNTING_PERMISSIONS.JOURNAL_ENTRY_CREATE)
  const canUpdate = hasPermission(session, ACCOUNTING_PERMISSIONS.JOURNAL_ENTRY_UPDATE)
  const canDelete = hasPermission(session, ACCOUNTING_PERMISSIONS.JOURNAL_ENTRY_DELETE)
  const canPost = hasPermission(session, ACCOUNTING_PERMISSIONS.JOURNAL_ENTRY_POST)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    const res = await getJournalEntries({ page, limit: 20, search: search || undefined })
    if (!res.success) {
      setError(res.error || 'Failed to load journal entries')
      setLoading(false)
      return
    }
    const d = res.data as any
    setItems(d?.items ?? [])
    setTotal(d?.total ?? 0)
    setLoading(false)
  }, [page, search])

  useEffect(() => {
    load()
  }, [load])

  const handlePost = async (id: string) => {
    if (!confirm('Post this journal entry? This cannot be undone.')) return
    const res = await postJournalEntry(id)
    if (!res.success) {
      alert(res.message || res.error || 'Post failed')
      return
    }
    load()
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this journal entry? (only DRAFT entries can be deleted)')) return
    const res = await deleteJournalEntry(id)
    if (!res.success) {
      alert(res.message || res.error || 'Delete failed')
      return
    }
    load()
  }

  const handleReverse = async (entry: JournalEntry) => {
    if (!confirm('Reverse this posted journal entry? This creates an opposite entry.')) return
    const res = await reverseJournalEntry(entry.id)
    if (!res.success || !res.data) {
      alert(res.message || res.error || 'Reverse failed')
      return
    }
    setReversedNotice({
      original: entry.reference || entry.id.slice(0, 8),
      reversal: res.data,
    })
    // The reversal is the newest entry, so show the first page with no search
    // (one that doesn't match it would hide it). Changing the page or the search
    // reloads the list by itself; reload by hand only when neither changes.
    setSearch('')
    if (page === 1 && !search) load()
    else setPage(1)
  }

  return (
    <div className="px-6 py-5 lg:px-10">
      <div>
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl md:text-3xl font-bold text-gray-900">Journal Entries</h2>
            <p className="text-sm text-gray-500 mt-1">
              Create and manage accounting journal entries.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={load}
              disabled={loading}
              className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-purple-600 hover:bg-purple-50 rounded-lg disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            {canCreate && (
              <button
                onClick={() => setCreating(true)}
                className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-purple-700 hover:bg-purple-800 rounded-lg"
              >
                <Plus className="w-4 h-4" /> New Entry
              </button>
            )}
          </div>
        </div>

        <div className="mb-4 relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
            placeholder="Search reference, description, payee..."
            className="w-full pl-10 pr-4 py-2 text-sm border border-gray-200 rounded-lg bg-white focus:ring-2 focus:ring-purple-500 outline-none"
          />
        </div>

        {reversedNotice && (
          <div className="mb-4 flex items-start justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            <p>
              Reversed <span className="font-mono">{reversedNotice.original}</span>. The opposite
              entry{' '}
              <Link
                href={`/accounting/journal-entries/${reversedNotice.reversal.id}`}
                className="font-mono font-semibold underline"
              >
                {reversedNotice.reversal.reference}
              </Link>{' '}
              was posted, dated{' '}
              {formatManilaDate(reversedNotice.reversal.date, {
                year: 'numeric',
                month: 'short',
                day: 'numeric',
              })}
              . Reverse changes the books only; a receipt, sale or bill behind an entry is not
              undone by it.
            </p>
            <button
              onClick={() => setReversedNotice(null)}
              className="shrink-0 text-xs font-medium text-emerald-700 hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {error && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
            {error}
          </div>
        )}

        <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-gray-600 uppercase text-xs">
                <tr>
                  <th className="px-3 py-2.5 text-left">Date</th>
                  <th className="px-3 py-2.5 text-left">Reference</th>
                  <th className="px-3 py-2.5 text-left">Source</th>
                  <th className="px-3 py-2.5 text-left">Branch</th>
                  <th className="px-3 py-2.5 text-left">Description</th>
                  <th className="px-3 py-2.5 text-left">Type</th>
                  <th className="px-3 py-2.5 text-left">Status</th>
                  <th className="px-3 py-2.5 text-right">Amount</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {loading ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-12 text-center text-gray-400">
                      Loading...
                    </td>
                  </tr>
                ) : items.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-12 text-center text-gray-400">
                      No journal entries found.
                    </td>
                  </tr>
                ) : (
                  items.map((entry) => {
                    const isDraft = entry.status === 'DRAFT'
                    const isPosted = entry.status === 'POSTED'
                    return (
                      <tr
                        key={entry.id}
                        onClick={() => router.push(`/accounting/journal-entries/${entry.id}`)}
                        className="cursor-pointer hover:bg-gray-50"
                      >
                        <td className="px-3 py-2.5 text-gray-700 whitespace-nowrap">
                          {formatManilaDate(entry.date, {
                            year: 'numeric',
                            month: 'short',
                            day: 'numeric',
                          })}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-xs text-gray-600">
                          {(entry as any).reference || entry.id.slice(0, 8)}
                        </td>
                        <td className="px-3 py-2.5 text-xs">
                          {entry.sourceModule ? (
                            <div>
                              <span className="px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 font-medium">
                                {entry.sourceModule}
                              </span>
                              {entry.sourceDocumentNo &&
                                entry.sourceDocumentNo !==
                                  ((entry as any).reference || entry.id.slice(0, 8)) && (
                                  <div className="text-gray-500 font-mono mt-0.5">
                                    {entry.sourceDocumentNo}
                                  </div>
                                )}
                            </div>
                          ) : (
                            <span className="text-gray-400">MANUAL</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-xs text-gray-600">
                          {entry.branchName ?? <span className="text-gray-400">Tenant-wide</span>}
                        </td>
                        <td className="px-3 py-2.5 text-gray-800 max-w-55 truncate">
                          {entry.description || '—'}
                        </td>
                        <td className="px-3 py-2.5 text-gray-600 text-xs whitespace-nowrap">
                          {entryJournalLabel(entry)}
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusBadge(entry.status)}`}
                          >
                            {entry.status}
                          </span>
                          {entry.reversedBy && (
                            <div className="mt-1 text-xs text-amber-700">
                              Reversed by{' '}
                              <Link
                                href={`/accounting/journal-entries/${entry.reversedBy.id}`}
                                onClick={(e) => e.stopPropagation()}
                                className="font-mono underline"
                              >
                                {entry.reversedBy.reference}
                              </Link>
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right font-medium tabular-nums text-gray-900">
                          {formatMoney(entry.totalDebit || entry.totalCredit)}
                        </td>
                        <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-end gap-1">
                            {canPost && isDraft && (
                              <button
                                onClick={() => handlePost(entry.id)}
                                title="Post entry"
                                className="p-1.5 rounded hover:bg-emerald-50 text-emerald-600"
                              >
                                <CheckCircle className="w-4 h-4" />
                              </button>
                            )}
                            {canUpdate && isDraft && (
                              <button
                                onClick={() => setEditing(entry)}
                                title="Edit"
                                className="p-1.5 rounded hover:bg-purple-50 text-purple-600"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                            )}
                            {canDelete && isDraft && (
                              <button
                                onClick={() => handleDelete(entry.id)}
                                title="Delete"
                                className="p-1.5 rounded hover:bg-red-50 text-red-600"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                            {isPosted && !entry.reversedBy && (
                              <button
                                onClick={() => handleReverse(entry)}
                                title="Reverse posted entry"
                                className="p-1.5 rounded hover:bg-amber-50 text-amber-600"
                              >
                                <Undo2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>

          {total > 20 && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-gray-200">
              <span className="text-sm text-gray-500">
                Showing {Math.min(page * 20, total)} of {total}
              </span>
              <div className="flex gap-2">
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page === 1}
                  className="px-3 py-1 text-sm border rounded disabled:opacity-40"
                >
                  Prev
                </button>
                <button
                  onClick={() => setPage((p) => p + 1)}
                  disabled={page * 20 >= total}
                  className="px-3 py-1 text-sm border rounded disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {(creating || editing) && (
        <JournalEntryFormDialog
          initial={editing}
          onClose={() => {
            setCreating(false)
            setEditing(null)
          }}
          onSaved={() => {
            setCreating(false)
            setEditing(null)
            load()
          }}
        />
      )}
    </div>
  )
}
