import { z } from 'zod'

/** Accounting's edit of a closed invoice (NIG, 2026-12-01): only the invoice
 * number, date and payment methods. The server re-checks every rule. */
export const closedInvoiceEditSchema = z.object({
  salesInvoiceNumber: z.string().trim().min(1, 'Enter the invoice number').max(100),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose the date'),
  payments: z.array(
    z.object({
      paymentId: z.string(),
      paymentMethodConfigId: z.string(),
      paymentMethodOptionId: z.string().nullable(),
    })
  ),
  editReason: z.string().trim().min(3, 'Say why this invoice is being changed'),
})

export type ClosedInvoiceEditForm = z.infer<typeof closedInvoiceEditSchema>
