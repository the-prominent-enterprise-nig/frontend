import {
  FileCheck,
  RotateCcw,
  PackageX,
  Receipt,
  CreditCard,
  Package,
  ClipboardList,
  Clock,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Ban,
  Tags,
  ShieldAlert,
  FileText,
  Truck,
} from 'lucide-react'
import type { ComponentType } from 'react'
import type { NotificationItem, NotificationType } from '@/src/schema/notifications/notification'
import { manilaDateOf, manilaToday } from '@/src/libs/format/manila-date'

type NotificationStatus = 'needs-action' | 'resolved' | 'rejected' | 'alert'

interface NotificationTypeMeta {
  icon: ComponentType<{ className?: string }>
  // The status a *_resolved eventType defaults to — 'resolved' reads as
  // "approved". resolveNotificationStatus() downgrades it to 'rejected' when
  // metadata says the actual outcome wasn't approval (see notify calls in
  // release-form-requests.service.ts / return-refund-requests.service.ts).
  status: NotificationStatus
  getHref: (entityId: string) => string
}

const posReleaseHref = (): string => '/pos/release-approvals'
const posReturnRefundHref = (): string => '/pos/return-refund-approvals'
const reorderHref = (): string => '/inventory/reorder'
const arInvoiceHref = (entityId: string): string => `/accounting/ar-invoices/${entityId}`
const creditApplicationHref = (entityId: string): string => `/pos/credit-applications/${entityId}`
const itemMasterHref = (): string => '/inventory/items'
// The Stock Adjustments list is retired (Scenario 87): a count's variance
// posts on submit, so these notifications open the Physical Inventory list
// the adjustment came from.
const stockAdjustmentHref = (): string => '/inventory/reports?tab=physical-inventory'
// Scenario 26 same-day follow-up — SKU Reservation cancellation lives under
// /pos/reservations (not /inventory/reservations, a different list).
const skuReservationHref = (): string => '/pos/reservations'
const priceListHref = (): string => '/pos/price-lists'
// An upload sends one notice for all its lists, with `pending` for an id.
const priceListApprovalHref = (entityId: string): string =>
  entityId === 'pending' ? '/pos/price-lists/approve' : '/pos/price-lists'
const batchHoldHref = (): string => '/inventory/batches'
const purchaseRequestHref = (): string => '/inventory/purchase-requests'
const purchaseOrderHref = (): string => '/inventory/stock-transaction?tab=purchase-orders'

// Status drives both the avatar tint and a small corner badge icon (see
// STATUS_STYLE below / NotificationListItem.tsx) — the entity icon alone
// (e.g. FileCheck for a release form) doesn't change between "needs your
// action" and "your request was resolved", so without this the two looked
// almost identical at a glance beyond a subtle color tint. Title text stays
// plain black/zinc regardless of status — color lives on the icons only.
export const STATUS_STYLE: Record<
  NotificationStatus,
  { accentClass: string; badgeIcon: ComponentType<{ className?: string }>; badgeClass: string }
> = {
  'needs-action': {
    accentClass: 'text-prominent-orange-600 bg-prominent-orange-50',
    badgeIcon: Clock,
    badgeClass: 'bg-prominent-orange-500 text-white',
  },
  resolved: {
    accentClass: 'text-emerald-600 bg-emerald-50',
    badgeIcon: CheckCircle2,
    badgeClass: 'bg-emerald-500 text-white',
  },
  rejected: {
    accentClass: 'text-red-600 bg-red-50',
    badgeIcon: XCircle,
    badgeClass: 'bg-red-500 text-white',
  },
  alert: {
    accentClass: 'text-red-600 bg-red-50',
    badgeIcon: AlertTriangle,
    badgeClass: 'bg-red-500 text-white',
  },
}

export const NOTIFICATION_TYPE_META: Record<NotificationType, NotificationTypeMeta> = {
  pos_release_form_created: {
    icon: FileCheck,
    status: 'needs-action',
    getHref: posReleaseHref,
  },
  pos_release_form_resolved: { icon: FileCheck, status: 'resolved', getHref: posReleaseHref },
  pos_return_refund_created: {
    icon: RotateCcw,
    status: 'needs-action',
    getHref: posReturnRefundHref,
  },
  pos_return_refund_resolved: {
    icon: RotateCcw,
    status: 'resolved',
    getHref: posReturnRefundHref,
  },
  inventory_low_stock: { icon: PackageX, status: 'alert', getHref: reorderHref },
  ar_invoice_overdue: { icon: Receipt, status: 'alert', getHref: arInvoiceHref },
  credit_application_investigation_needed: {
    icon: CreditCard,
    status: 'needs-action',
    getHref: creditApplicationHref,
  },
  credit_application_approval_needed: {
    icon: CreditCard,
    status: 'needs-action',
    getHref: creditApplicationHref,
  },
  credit_application_resolved: {
    icon: CreditCard,
    status: 'resolved',
    getHref: creditApplicationHref,
  },
  item_master_confirm_accounting_needed: {
    icon: Package,
    status: 'needs-action',
    getHref: itemMasterHref,
  },
  item_master_approval_needed: {
    icon: Package,
    status: 'needs-action',
    getHref: itemMasterHref,
  },
  item_master_resolved: { icon: Package, status: 'resolved', getHref: itemMasterHref },
  stock_adjustment_confirm_needed: {
    icon: ClipboardList,
    status: 'needs-action',
    getHref: stockAdjustmentHref,
  },
  stock_adjustment_investigate_needed: {
    icon: ClipboardList,
    status: 'needs-action',
    getHref: stockAdjustmentHref,
  },
  stock_adjustment_approval_needed: {
    icon: ClipboardList,
    status: 'needs-action',
    getHref: stockAdjustmentHref,
  },
  stock_adjustment_resolved: {
    icon: ClipboardList,
    status: 'resolved',
    getHref: stockAdjustmentHref,
  },
  sku_reservation_cancel_approval_needed: {
    icon: Ban,
    status: 'needs-action',
    getHref: skuReservationHref,
  },
  sku_reservation_cancel_resolved: {
    icon: Ban,
    status: 'resolved',
    getHref: skuReservationHref,
  },
  price_list_approval_needed: {
    icon: Tags,
    status: 'needs-action',
    getHref: priceListApprovalHref,
  },
  price_list_resolved: {
    icon: Tags,
    status: 'resolved',
    getHref: priceListHref,
  },
  batch_hold_placed: {
    icon: ShieldAlert,
    status: 'alert',
    getHref: batchHoldHref,
  },
  batch_hold_resolved: {
    icon: ShieldAlert,
    status: 'resolved',
    getHref: batchHoldHref,
  },
  purchase_request_needs_conversion: {
    icon: FileText,
    status: 'needs-action',
    getHref: purchaseRequestHref,
  },
  // The PR is already converted at this point — findAll() filters converted
  // PRs off the default Purchase Requests view, so routing there would be a
  // dead end. The resulting PO now lives on the Purchase Orders tab instead.
  purchase_request_auto_converted: {
    icon: FileText,
    status: 'resolved',
    getHref: purchaseOrderHref,
  },
  purchase_order_approval_needed: {
    icon: Truck,
    status: 'needs-action',
    getHref: purchaseOrderHref,
  },
  purchase_order_resolved: {
    icon: Truck,
    status: 'resolved',
    getHref: purchaseOrderHref,
  },
}

/**
 * A resolved notification's item won't be on the destination page's default
 * (Pending) view — it's already been actioned — so route straight to
 * History instead of dropping the user somewhere the item can't be found.
 * Destination pages that don't have a History tab (most of the catalog
 * today) simply ignore the extra query param.
 */
export function getNotificationHref(notification: {
  eventType: NotificationType
  entityId: string
}): string {
  const meta = NOTIFICATION_TYPE_META[notification.eventType]
  const base = meta.getHref(notification.entityId)
  if (meta.status !== 'resolved') return base
  // stockAdjustmentHref already carries its own `?tab=` — a bare
  // `?tab=history` suffix would produce a second, malformed `?` in the URL.
  // `&` is always correct once a query string already exists; a repeated
  // `tab` key is harmless (URLSearchParams.get() returns the first match,
  // so the real tab value still wins over the appended one).
  return base.includes('?') ? `${base}&tab=history` : `${base}?tab=history`
}

/**
 * A *_resolved eventType covers both approve and reject outcomes — the
 * eventType alone can't distinguish them, so approve()/reject() stamp
 * `metadata: { approved: boolean }` on the notification (see
 * release-form-requests.service.ts / return-refund-requests.service.ts).
 * Anything else (an unresolved/no-metadata notification, or a future
 * *_resolved type that hasn't been wired to set it yet) falls back to the
 * type's default status rather than guessing.
 */
/** "Today" / "Earlier" — matches the Facebook-style notification panel this UI mirrors. */
export function dateBucket(iso: string): 'Today' | 'Earlier' {
  if (Number.isNaN(new Date(iso).getTime())) return 'Earlier'
  return manilaDateOf(iso) >= manilaToday() ? 'Today' : 'Earlier'
}

/** Buckets are computed per-page (not globally) — good enough for a page-sized slice. */
export function groupByDateBucket(
  notifications: NotificationItem[]
): [string, NotificationItem[]][] {
  const groups = new Map<string, NotificationItem[]>()
  for (const notification of notifications) {
    const bucket = dateBucket(notification.createdAt)
    groups.set(bucket, [...(groups.get(bucket) ?? []), notification])
  }
  return Array.from(groups.entries())
}

export function resolveNotificationStatus(notification: NotificationItem): NotificationStatus {
  const meta = NOTIFICATION_TYPE_META[notification.eventType]
  if (meta.status !== 'resolved') return meta.status
  const metadata = notification.metadata
  const approved =
    metadata && typeof metadata === 'object' && 'approved' in metadata
      ? (metadata as { approved: unknown }).approved
      : undefined
  return approved === false ? 'rejected' : 'resolved'
}
