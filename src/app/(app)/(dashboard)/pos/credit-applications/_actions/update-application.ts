'use server'

import { revalidatePath } from 'next/cache'
import { api, type ApiResponse } from '@/src/libs/api/client'
import { UpdateCreditApplicationFormSchema } from '@/src/schema/credit/applications'
import type { CreditApplication } from '@/src/schema/credit/applications'
import { getSessionIfAvailable } from '@/src/libs/auth/actions'
import { can } from '@/src/libs/guards/permission'
import { CREDIT_PERMISSIONS } from '@/src/libs/guards/credit-permissions'

export async function updateCreditApplication(
  id: string,
  input: unknown
): Promise<ApiResponse<CreditApplication>> {
  const session = await getSessionIfAvailable()
  if (!session) {
    return { success: false, error: 'Unauthorized', message: 'Authentication required' }
  }
  if (!can(session, CREDIT_PERMISSIONS.APPLICATION_UPDATE)) {
    return {
      success: false,
      error: 'Forbidden',
      message: 'You do not have permission to edit this credit application',
    }
  }

  const parsed = UpdateCreditApplicationFormSchema.safeParse(input)
  if (!parsed.success) {
    return {
      success: false,
      error: 'Validation failed',
      message: parsed.error.issues.map((i) => i.message).join(', '),
    }
  }

  const payload = {
    ...parsed.data,
    // Backend trusts this client-supplied price over its own Price List
    // resolution — see credit/applications schema's items.estimatedPrice comment.
    // Scenario 64 item 21 (client, 2026-09-28): the price must come from the
    // Inventory price list for the chosen Price Use, "and only that".
    // unitPrice is deliberately NOT sent. It used to carry the form's
    // estimatedPrice, which is seeded from the flat Item.sellingPrice — and
    // a client-supplied unitPrice makes the server skip price-list
    // resolution entirely, so the application was priced off the wrong
    // number AND lost its priceListItemId, which is what the curated down
    // payment and the rate-card instalment figures hang off. estimatedPrice
    // stays in the form for the on-screen financing preview only.
    // Scenario 64 item 29 — the unit goes back every time, null when there is
    // none: the items are replaced on save, and an explicit null is what tells
    // the server "no unit" rather than "keep whatever was there".
    items: parsed.data.items?.map(
      ({ itemId, serialNumberId, priceOverridden, overridePrice, customPrice }) => ({
        itemId,
        serialNumberId: serialNumberId ?? null,
        // Nov UAT — sent every time too, true or false: the rows are replaced on
        // save, and the server keeps a flag only for an item that arrives
        // without one. An explicit false is what takes the override away.
        priceOverridden: priceOverridden === true,
        // Docket NIG #105 — null takes a recorded override price off.
        customPrice: overridePrice && customPrice ? Number(customPrice) : null,
      })
    ),
    // Sent with the items: blank or no override left means "calculate it".
    manualMonthlyInstallment: !parsed.data.items
      ? undefined
      : parsed.data.manualMonthlyInstallment && parsed.data.items.some((i) => i.overridePrice)
        ? Number(parsed.data.manualMonthlyInstallment)
        : null,
    typedMonthlyOffered: undefined,
    termMonths: undefined,
    // Docket NIG #116 — the reason and note for a typed price.
    overrideReasonId: parsed.data.overrideReasonId || undefined,
    overrideNote: parsed.data.overrideNote?.trim() || undefined,
    // The edit form's two paper-record boxes arrive as text. A blank PPD
    // rebate means none (null clears it, since the box is optional); a blank
    // FMI date leaves the recorded one alone — an application always has one.
    ppdRebate:
      parsed.data.ppdRebate === undefined
        ? undefined
        : parsed.data.ppdRebate === ''
          ? null
          : Number(parsed.data.ppdRebate),
    firstDueDate: parsed.data.firstDueDate || undefined,
    // Form-only figures behind the down-payment check — not API fields.
    resolvedItemTotal: undefined,
    downPaymentFixed: undefined,
    // Docket #48 — lets a business applicant's ₱0 down pass the check above;
    // the server reads the applicant's real type itself.
    applicantCustomerType: undefined,
  }

  const result = await api.patch<CreditApplication>(`/credit/applications/${id}`, payload)
  if (!result.success) {
    const msg =
      typeof result.message === 'string' ? result.message : 'Failed to update credit application'
    return { success: false, error: msg, message: msg }
  }

  revalidatePath('/pos/credit-applications')
  revalidatePath(`/pos/credit-applications/${id}`)

  return { success: true, data: result.data, message: 'Credit application updated' }
}
