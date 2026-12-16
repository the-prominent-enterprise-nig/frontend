'use client'

import { useState } from 'react'
import Link from 'next/link'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import type { AgentCategorySales, SalesReportsParams } from '@/src/schema/pos/sales-reports'
import { getAgentCategorySales } from '../_actions/get-sales-reports'
import { money } from './SalesStatCards'

/**
 * Docket NIG #130 — the Agent Sales card broken down by agent category, under
 * the stat cards of every Sales Reports tab that has them. Picking a category lists the
 * agents who sold under it, each with their own sales. The category is the one
 * each sale kept, so an agent who changed category in the period is under both.
 */
export default function AgentCategoryPanel({
  params,
  canOpenAgents,
}: {
  params: SalesReportsParams
  /** Links an agent to their invoices, for whoever may open CRM agents. */
  canOpenAgents: boolean
}): React.JSX.Element {
  const [open, setOpen] = useState<string | null>(null)
  const query = useQuery({
    queryKey: ['pos-sales-report-agents', params],
    queryFn: async () => {
      const res = await getAgentCategorySales(params)
      if (!res.success || !res.data) throw new Error(res.error ?? 'Could not load agent sales')
      return res.data
    },
    placeholderData: keepPreviousData,
  })
  const groups = query.data
  const shown = groups?.find((g) => g.category === open)

  return (
    <section
      data-testid="agent-category-panel"
      className="rounded-xl border border-zinc-200 bg-white px-4 py-3"
    >
      <h2 className="text-sm font-semibold text-zinc-900">Agent Sales by category</h2>
      <p className="text-xs text-zinc-500">Pick a category to see its agents and their sales.</p>

      {query.isError ? (
        <p className="mt-2 text-sm text-red-700">Could not load agent sales for these filters.</p>
      ) : !groups ? (
        <p className="mt-2 text-sm text-zinc-500">Loading…</p>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {groups.map((g) => (
            <button
              key={g.category}
              type="button"
              aria-expanded={open === g.category}
              data-testid={`agent-category-${g.category}`}
              onClick={() => setOpen(open === g.category ? null : g.category)}
              className={`min-w-40 flex-1 rounded-lg border px-3 py-2 text-left transition-colors ${
                open === g.category
                  ? 'border-prominent-purple-700 bg-prominent-purple-50'
                  : 'border-zinc-200 hover:bg-zinc-50'
              }`}
            >
              <span className="block text-xs text-zinc-500">{g.label}</span>
              <span className="block text-base font-semibold text-zinc-900 tabular-nums">
                {money(g.gross)}
              </span>
              <span className="block text-xs text-zinc-500">
                {g.agents.length} {g.agents.length === 1 ? 'agent' : 'agents'}
              </span>
            </button>
          ))}
        </div>
      )}

      {shown && <AgentTable group={shown} canOpenAgents={canOpenAgents} />}
    </section>
  )
}

function AgentTable({
  group,
  canOpenAgents,
}: {
  group: AgentCategorySales
  canOpenAgents: boolean
}): React.JSX.Element {
  if (group.agents.length === 0) {
    return <p className="mt-3 text-sm text-zinc-500">No {group.label} sales for these filters.</p>
  }
  return (
    <div className="mt-3 max-h-80 overflow-auto rounded-lg border border-zinc-200">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-zinc-50 text-xs text-zinc-600">
          <tr>
            <th scope="col" className="px-3 py-2 text-left font-semibold">
              {group.label}
            </th>
            <th scope="col" className="px-3 py-2 text-right font-semibold">
              Sales
            </th>
            <th scope="col" className="px-3 py-2 text-right font-semibold">
              Units
            </th>
            <th scope="col" className="px-3 py-2 text-right font-semibold">
              Gross sales
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100">
          {group.agents.map((a) => (
            <tr key={a.agentId ?? a.agentName}>
              <td className="px-3 py-1.5 text-zinc-900">
                {canOpenAgents && a.agentId ? (
                  <Link
                    href={`/crm/agents/${a.agentId}`}
                    className="text-prominent-purple-700 hover:underline"
                  >
                    {a.agentName}
                  </Link>
                ) : (
                  a.agentName
                )}
              </td>
              <td className="px-3 py-1.5 text-right tabular-nums">
                {a.sales.toLocaleString('en-PH')}
              </td>
              <td className="px-3 py-1.5 text-right tabular-nums">
                {a.units.toLocaleString('en-PH')}
              </td>
              <td className="px-3 py-1.5 text-right tabular-nums">{money(a.gross)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
