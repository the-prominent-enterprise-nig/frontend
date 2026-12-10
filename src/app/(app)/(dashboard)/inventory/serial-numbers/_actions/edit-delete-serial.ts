'use server'

import { revalidatePath } from 'next/cache'
import { api, type ApiResponse } from '@/src/libs/api/client'
import { EditSerialFormSchema } from '@/src/schema/inventory/serial-numbers'

const BACKEND_MESSAGES: Record<string, string> = {
  serial_number_already_exists: 'Another unit of this model already has this serial number.',
  serial_number_not_found: 'This unit no longer exists.',
}

const ALREADY_EXISTS = 'serial_number_already_exists:'

/** The backend's own wording (not allowed, still on documents) reads fine as-is.
 * A serial is unique per model, so a clash names the unit of that model. */
function failureMessage(result: ApiResponse<unknown>, fallback: string): string {
  const text = result.message || result.error || ''
  if (text.startsWith(ALREADY_EXISTS)) {
    return `Another unit of this model already has this serial: ${text.slice(ALREADY_EXISTS.length).trim()}`
  }
  return BACKEND_MESSAGES[text] ?? (text || fallback)
}

/** Business Owner / Inventory-EDP Head at Mabini only — the backend refuses anyone else. */
export async function editSerialNumber(
  serialId: string,
  input: unknown
): Promise<ApiResponse<unknown>> {
  const parsed = EditSerialFormSchema.safeParse(input)
  if (!parsed.success) {
    const message = parsed.error.issues.map((i) => i.message).join(', ')
    return { success: false, error: message, message }
  }
  const result = await api.patch(`/inventory/serial-numbers/${serialId}`, parsed.data)
  if (!result.success) {
    const message = failureMessage(result, 'Failed to update the serial number')
    return { success: false, error: message, message }
  }
  revalidatePath('/inventory/serial-numbers')
  return { success: true, data: result.data, message: 'Serial number updated' }
}

/** Business Owner / Inventory-EDP Head at Mabini only; refused once the unit appears on any document. */
export async function deleteSerialNumber(serialId: string): Promise<ApiResponse<unknown>> {
  const result = await api.delete(`/inventory/serial-numbers/${serialId}`)
  if (!result.success) {
    const message = failureMessage(result, 'Failed to delete the serial number')
    return { success: false, error: message, message }
  }
  revalidatePath('/inventory/serial-numbers')
  return { success: true, data: result.data, message: 'Serial number deleted' }
}

export type SerialDeleteCheck = { deletable: boolean; blockers: string[] }

/** What the delete dialog shows before asking: can the unit go, and if not, why. */
export async function checkSerialDeletable(serialId: string): Promise<SerialDeleteCheck> {
  const result = await api.get<SerialDeleteCheck>(
    `/inventory/serial-numbers/${serialId}/delete-check`
  )
  if (!result.success || !result.data) {
    throw new Error(failureMessage(result, 'Could not check this unit'))
  }
  return result.data
}
