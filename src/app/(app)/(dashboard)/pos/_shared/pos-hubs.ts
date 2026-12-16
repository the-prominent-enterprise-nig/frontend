import {
  Banknote,
  BarChart3,
  BookmarkCheck,
  BookOpen,
  CalendarClock,
  Calculator,
  ClipboardCheck,
  ClipboardList,
  ClipboardX,
  Clock,
  Coins,
  CreditCard,
  FileCheck2,
  FileClock,
  Gift,
  Key,
  LayoutDashboard,
  Monitor,
  PackageCheck,
  PauseCircle,
  PiggyBank,
  ReceiptText,
  Settings as SettingsIcon,
  ShieldCheck,
  ShoppingCart,
  Star,
  Tag,
  Tags,
  Target,
  Undo2,
  Users,
  Wallet,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import { CREDIT_PERMISSIONS } from '@/src/libs/guards/credit-permissions'
import { CRM_PERMISSIONS } from '@/src/libs/guards/crm-permissions'
import { INVENTORY_PERMISSIONS } from '@/src/libs/guards/inventory-permissions'
import { POS_PERMISSIONS } from '@/src/libs/guards/pos-permissions'
import { RESERVATION_ACCESS } from '@/src/libs/guards/shared-ownership'
import {
  ADMIN_ROLE_PERMISSIONS,
  POS_SETTINGS_PERMISSIONS,
  can,
  canManagePosSettings,
  canManageSalesQuotas,
  canNavigate,
  isAdmin,
  isHeadOffice,
  type SessionUser,
} from '@/src/libs/guards/permission'

/**
 * POS's sidebar hubs — six groups, named and ordered as the client's "Proposed
 * Point of Sales Tab revision" has them. Each group is one sidebar item; its
 * pages are tabs in the POS top bar.
 *
 * The tabs are the existing routes, not a page that embeds them: every link,
 * redirect and detail route that already points at one keeps working. PosNav
 * renders the strip for whichever hub owns the current path.
 *
 * Two departures from the revision. Product Catalog is not a Sales Counter tab: it
 * is its own group, a view-only page of brands, models, prices and stock. (Price
 * Lists sat beside it until 2026-11-09; the client has them under Operations &
 * Admin, Head Office only, as the revision does.) And Customers, Credit
 * Applications and Collections are one group, Credit & Collections, rather than
 * the revision's Cash & Collections: all three follow the customer's account.
 *
 * A tab can front a second row (`subTabs`): Management is Sessions | Cash Drawer
 * and Promotions is Promo Codes | Gift Cards | Loyalty — one tab in the doc, but
 * several pages in the app. The tab links to its first page the caller can open.
 *
 * A hub whose first tab depends on who is asking has an `entryHref` with no page
 * of its own — it redirects to the first tab the caller can open
 * (pos-hub-entry.ts). Sales Counter points `entryHref` at its first tab.
 */
export type PosSubTab = {
  id: string
  label: string
  href: string
  icon: LucideIcon
  /** Holding any one of these shows the page. Empty means no requirement. */
  permissions: string[]
  /** The shared POS branch switcher sits beside this page's tabs. */
  branchSwitcher?: boolean
}

export type PosHubTab = {
  id: string
  label: string
  /** For a tab with `subTabs`, its first page — what the tab owns, not always where it links. */
  href: string
  icon: LucideIcon
  /**
   * Holding any one of these shows the tab. Empty means no requirement: the
   * Sales Counter tabs were never gated individually and are left as they were —
   * the hub's own `permission` still gates the sidebar item. Ignored when the tab
   * has `subTabs`, which are gated page by page (see posTabPermissions).
   */
  permissions: string[]
  /**
   * Other paths that belong to this tab — its detail and upload pages — so the
   * strip stays put on them. A path that is neither `href` nor under one of
   * these shows no strip, which is how forms and detail pages stay uncluttered.
   */
  prefixes?: string[]
  /** The pages that sit under this tab as a second row of tabs. */
  subTabs?: ReadonlyArray<PosSubTab>
  /** The shared POS branch switcher sits beside this tab's strip. */
  branchSwitcher?: boolean
  /** Business Owner / Branch Manager only — hidden from everyone else (e.g. Cashier). */
  configOnly?: boolean
  /**
   * Business Owner only. For a capability (Sales Quotas) that a module
   * wildcard like Branch Manager's 'pos:*:*' must not reach, so the tab's
   * permission alone can't gate it.
   */
  ownerOnly?: boolean
  /**
   * Business Owner or Head Office only (isHeadOffice: no branch assigned) —
   * hidden from every branch-assigned role, Branch Manager included, whatever
   * their permission rows say. The tab's `permissions` still apply on top.
   */
  headOfficeOnly?: boolean
  /**
   * The sidebar row lights on exactly this path, not on everything under it — for
   * a tab whose route is a prefix of another group's (Collections is
   * /pos/collections, and New Receipts lives under /pos/collections/acknowledgement
   * in the cash group, which should be the only row lit there).
   */
  exactActive?: boolean
}

export type PosHub = {
  entryHref: string
  tabs: ReadonlyArray<PosHubTab>
  /**
   * The sidebar item's gate, when it must differ from "any tab's permission" —
   * i.e. the hub's tabs are ungated, or its entry route is a real page that
   * would 403 for someone who holds only a later tab.
   */
  permission?: string[]
  /**
   * How the sidebar item lights up. `prefix` (default) lights on every tab's
   * route and everything under it; `exact` only on the tabs' own routes —
   * Sales Counter, whose Overview tab lives at /pos and would otherwise match
   * the whole module.
   */
  activeMatch?: 'prefix' | 'exact'
}

export const SALES_COUNTER_HUB: PosHub = {
  entryHref: '/pos',
  activeMatch: 'exact',
  permission: [POS_PERMISSIONS.TRANSACTIONS_READ],
  tabs: [
    {
      id: 'overview',
      label: 'Overview',
      href: '/pos',
      icon: LayoutDashboard,
      permissions: [],
      branchSwitcher: true,
    },
    {
      id: 'checkout',
      label: 'Checkout',
      href: '/pos/checkout',
      icon: ShoppingCart,
      permissions: [],
      branchSwitcher: true,
    },
    {
      id: 'reservations',
      label: 'Reservations',
      href: '/pos/reservations',
      icon: BookmarkCheck,
      // The page and its routes take POS's or Inventory's reservation
      // permission; a role with neither (Accounting Clerk - Deposits, Inventory Clerk) used to
      // see the tab and land on /403.
      permissions: RESERVATION_ACCESS.READ,
      branchSwitcher: true,
    },
    {
      id: 'transactions',
      label: 'Transactions',
      href: '/pos/transactions',
      icon: ReceiptText,
      permissions: [],
      branchSwitcher: true,
    },
    // The page existed but was linked from nowhere — not here, not the
    // sidebar, not checkout — so a cashier could park a sale and then had
    // no way back to it except by typing the URL.
    {
      id: 'parked-sales',
      label: 'Parked Sales',
      href: '/pos/parked-sales',
      icon: PauseCircle,
      permissions: [],
      branchSwitcher: true,
    },
  ],
}

export const PRICING_PROMOTION_HUB: PosHub = {
  entryHref: '/pos/pricing-promotion',
  tabs: [
    {
      id: 'promotions',
      label: 'Promotions',
      href: '/pos/promo-codes',
      icon: Tag,
      permissions: [],
      // The VIP coupon campaign pages (Docket NIG #123).
      prefixes: ['/pos/promo-codes/'],
      subTabs: [
        {
          id: 'promo-codes',
          label: 'Promo Codes',
          href: '/pos/promo-codes',
          icon: Tag,
          permissions: [POS_PERMISSIONS.PROMO_CODES_READ],
          branchSwitcher: true,
        },
        {
          id: 'gift-cards',
          label: 'Gift Cards',
          href: '/pos/gift-cards',
          icon: Gift,
          permissions: [POS_PERMISSIONS.GIFT_CARDS_READ],
          branchSwitcher: true,
        },
        {
          id: 'loyalty',
          label: 'Loyalty',
          href: '/pos/loyalty',
          icon: Star,
          permissions: [POS_PERMISSIONS.LOYALTY_READ],
          branchSwitcher: true,
        },
      ],
    },
    {
      // Moved here from CRM's Installment Accounts "Price checker" (it was a
      // modal there). A quoting tool for whoever is selling, so it is gated like
      // the rest of the sales counter, and the endpoint holds the same one.
      id: 'price-maker',
      label: 'Price Maker',
      href: '/pos/price-maker',
      icon: Calculator,
      permissions: [POS_PERMISSIONS.TRANSACTIONS_READ],
    },
  ],
}

// Not a sale, so not a Sales Counter tab: brands, models, prices and stock for the
// branch's sellable items. View-only — items are edited in the Item Master, and the
// prices come from the price lists (Operations & Admin). One tab, so the group's
// strip is hidden; the entry route stays for the sidebar row.
export const PRODUCT_CATALOG_HUB: PosHub = {
  entryHref: '/pos/product-catalog',
  tabs: [
    {
      id: 'product-catalog',
      label: 'Product Catalog',
      href: '/pos/catalog',
      icon: BookOpen,
      permissions: [POS_PERMISSIONS.TRANSACTIONS_READ],
      // Stock is per branch, so the catalog keeps the shared switcher.
      branchSwitcher: true,
    },
  ],
}

// The customer's account, in the order the client wants them: Collections (the page
// used all day at the till), then Credit Applications, then the Customers record.
// Each page keeps its own permission, so a cashier, a Branch Manager and a Credit
// Investigator each see the tabs they can open, and the row shows when any one is
// held.
export const CREDIT_COLLECTIONS_HUB: PosHub = {
  entryHref: '/pos/credit-collections',
  tabs: [
    {
      id: 'collections',
      label: 'Collections',
      href: '/pos/collections',
      icon: Coins,
      permissions: [POS_PERMISSIONS.COLLECTIONS_MANAGE, POS_PERMISSIONS.CUSTOMERS_READ],
      exactActive: true,
    },
    {
      // pos:application:view — credit was folded into the pos module (Scenario
      // 22, 2026-08-08). A Credit Investigator holds only this narrow slice of
      // pos:* (no sessions/transactions/etc.) and still needs their own way into
      // this page. The strip shows on the list only; an application's own page
      // ([id], new) has none.
      id: 'credit-applications',
      label: 'Credit Applications',
      href: '/pos/credit-applications',
      icon: CreditCard,
      permissions: [CREDIT_PERMISSIONS.APPLICATION_VIEW],
    },
    {
      // POS's own customers screen, over the same Customer records CRM lists — same
      // table, same CustomerService, different permission (2026-09-19 review
      // request). It exists so a cashier can create and correct customer profiles
      // for a sale or a credit application while holding no crm:* permission at
      // all. Kept in POS (client decision, against the revision doc): checkout's
      // "New Customer" and a credit application's "+ New customer" both go through
      // its create form. The strip shows on the list only; a customer's own page
      // (view, edit, ledger, new) has none.
      id: 'customers',
      label: 'Customers',
      href: '/pos/customers',
      icon: Users,
      permissions: [POS_PERMISSIONS.CUSTOMERS_READ],
    },
    {
      // Docket #122 — one line per withholding of a completed cash sale (Docket
      // #121), with the invoice's 2307 status, Head Office's Verified tick and
      // Remarks. After Collections, Credit Applications and Customers, as the
      // ticket asks. A branch user reads their own branch's; Head Office AR and
      // the accountant read every branch's.
      id: 'withholding-log',
      label: 'Withholding Log',
      href: '/pos/withholding-log',
      icon: FileCheck2,
      permissions: [POS_PERMISSIONS.WITHHOLDING_LOG_READ],
    },
  ],
}

// Money handled at the till — not tied to a customer's account. Each page keeps its
// own permission.
export const CASH_RECEIPTS_HUB: PosHub = {
  entryHref: '/pos/cash-receipts',
  tabs: [
    {
      id: 'management',
      label: 'Management',
      href: '/pos/sessions',
      icon: Monitor,
      permissions: [],
      subTabs: [
        {
          id: 'sessions',
          label: 'Sessions',
          href: '/pos/sessions',
          icon: Clock,
          permissions: [POS_PERMISSIONS.SESSIONS_READ],
          branchSwitcher: true,
        },
        {
          id: 'cash-drawer',
          label: 'Cash Drawer',
          href: '/pos/cash-drawer',
          icon: Wallet,
          permissions: [POS_PERMISSIONS.CASH_DRAWER_READ],
          branchSwitcher: true,
        },
      ],
    },
    {
      // Scenario 57 — money received with no customer/invoice behind it (a
      // walk-in payment, a refund). Same permission as Collections, since it is
      // the same "money received at the counter" capability, but it is not
      // against a customer's account, so it stays with the cash. Its new / view /
      // import pages show no strip.
      id: 'new-receipts',
      label: 'New Receipts',
      href: '/pos/collections/acknowledgement',
      icon: ReceiptText,
      permissions: [
        POS_PERMISSIONS.COLLECTIONS_MANAGE,
        POS_PERMISSIONS.ACKNOWLEDGEMENT_RECEIPTS_CREATE,
      ],
    },
    {
      // Docket NIG #109 — every collection of the day across branches in one
      // list: POS sales, Cash Invoices, credit collections and other receipts.
      // A branch user reads their own branch's; Head Office reads every branch
      // and corrects a line. Its edit pages (under /pos/cash-receipts-journal/)
      // show no strip.
      id: 'cash-receipts-journal',
      label: 'Cash Receipts Journal',
      href: '/pos/cash-receipts-journal',
      icon: BookOpen,
      permissions: [POS_PERMISSIONS.CASH_RECEIPTS_JOURNAL_READ],
    },
    {
      // Collected Funds History (client, 2026-10-26), formerly Undeposited
      // Funds; the route, id and permissions keep their old names. Accounting
      // keeps the Cash-in-Transit name for the GL account it reconciles against.
      id: 'undeposited-funds',
      label: 'Collected Funds History',
      href: '/pos/undeposited-funds',
      icon: Banknote,
      permissions: [POS_PERMISSIONS.CASH_IN_TRANSIT_READ],
    },
  ],
}

// The manager queues, in the doc's order. Each tab's permission matches its page's
// own guard, so a Cashier (who holds transactions:read but not the override
// permission) sees Unit Release Approvals and Void Requests and nothing that
// would 403.
export const APPROVALS_REVIEWS_HUB: PosHub = {
  entryHref: '/pos/approvals',
  tabs: [
    {
      // Scenario 71 Part 4 — the log of every price override, typed term and
      // waiver (it was the Override Review; nobody approves an entry any more, so
      // there is no pending badge). The route keeps its old path. Its page has its
      // own branch filter.
      id: 'override-review',
      label: 'Price Override Log',
      href: '/pos/override-review',
      icon: ClipboardCheck,
      permissions: [POS_PERMISSIONS.TRANSACTIONS_OVERRIDE],
    },
    {
      // Was "Release Approvals". Cashiers can view (not approve) their own
      // submitted requests here.
      id: 'unit-release-approvals',
      label: 'Unit Release Approvals',
      href: '/pos/release-approvals',
      icon: PackageCheck,
      permissions: [POS_PERMISSIONS.TRANSACTIONS_READ],
    },
    {
      id: 'refund-approvals',
      label: 'Refund Approvals',
      href: '/pos/return-refund-approvals',
      icon: Undo2,
      permissions: [POS_PERMISSIONS.TRANSACTIONS_OVERRIDE],
    },
    {
      id: 'void-requests',
      label: 'Void Requests',
      href: '/pos/void-requests',
      icon: ShieldCheck,
      permissions: [POS_PERMISSIONS.TRANSACTIONS_READ],
    },
    {
      id: 'cancellations',
      label: 'Cancellations',
      href: '/pos/cancellation-requests',
      icon: ClipboardX,
      permissions: [POS_PERMISSIONS.TRANSACTIONS_OVERRIDE],
    },
    {
      // Docket #91 — requests to apply a customer's deposit to an aging
      // account. Head Office AR (apply) sees and cancels its own; the Approver
      // (approve) decides. Neither permission comes through a wildcard, so a
      // Cashier has no tab.
      id: 'deposit-applications',
      label: 'Deposit Applications',
      href: '/pos/deposit-applications',
      icon: PiggyBank,
      permissions: [
        CRM_PERMISSIONS.INSTALLMENT_ACCOUNTS_APPLY_DEPOSIT,
        CRM_PERMISSIONS.INSTALLMENT_ACCOUNTS_APPROVE_DEPOSIT,
      ],
    },
    {
      // Docket #122 — requests to take a received 2307 back to Pending. The
      // Branch cashier (receive) sees their own branch's; Head Office AR
      // (approve) decides. Neither permission comes through a wildcard.
      id: 'withholding-edit-requests',
      label: '2307 Edit Requests',
      href: '/pos/withholding-edit-requests',
      icon: FileClock,
      permissions: [
        POS_PERMISSIONS.WITHHOLDING_LOG_RECEIVE,
        POS_PERMISSIONS.WITHHOLDING_LOG_APPROVE,
      ],
    },
    {
      // Past date mode (NIG, 2026-12-01): Accounting at Head Office lets a
      // branch encode sales for one past business date. Never a wildcard.
      id: 'past-date',
      label: 'Past Date',
      href: '/pos/past-date',
      icon: CalendarClock,
      permissions: [POS_PERMISSIONS.PAST_DATE_MANAGE],
      headOfficeOnly: true,
    },
  ],
}

export const REPORTS_HUB: PosHub = {
  entryHref: '/pos/reporting',
  tabs: [
    {
      // Scenario 53 — the client's own end-of-day document. Its own permission,
      // so the cashier who closes the shift can print and sign it without the
      // Branch-Manager-tier sales reports coming with it. Its page has its own
      // branch selector. First tab, so it is where the Reports entry lands.
      id: 'daily-collection',
      label: 'Daily Collection',
      href: '/pos/daily-collection',
      icon: ClipboardList,
      permissions: [POS_PERMISSIONS.DAILY_COLLECTION_READ],
    },
    {
      // Scenario 47 — gated like the page (pos:reports:read), deliberately not
      // pos:transactions:read, so the tab follows the role's own reports access.
      // Since NIG's UAT of 2026-11-09 branch staff hold it too: they read their
      // own branch's figures with unit cost and margin dropped by the server.
      id: 'sales-reports',
      label: 'Sales Reports',
      href: '/pos/reports',
      icon: BarChart3,
      permissions: [POS_PERMISSIONS.REPORTS_READ],
      // Docket #125 — Enter past figures, reached from Category per Branch.
      prefixes: ['/pos/reports/'],
    },
    {
      // Scenario 85 — the monthly targets the Sales Reports' Branch Scorecard
      // reads. Business Owner only; ownerOnly keeps it from Branch Manager,
      // whose 'pos:*:*' would otherwise reach it.
      id: 'sales-quotas',
      label: 'Sales Quotas',
      href: '/pos/sales-quotas',
      icon: Target,
      permissions: [POS_PERMISSIONS.SALES_QUOTAS_MANAGE],
      ownerOnly: true,
    },
  ],
}

export const OPERATIONS_ADMIN_HUB: PosHub = {
  entryHref: '/pos/admin',
  tabs: [
    {
      id: 'service-jobs',
      label: 'Service Jobs',
      href: '/pos/service-jobs',
      icon: Wrench,
      permissions: [POS_PERMISSIONS.SERVICE_DRAFTS_READ],
    },
    {
      // Every role that rings up or approves a sale holds cashier-pin:verify,
      // which the page and its API require. A role with only a corner of POS
      // (Accounting Clerk - Deposits's Daily Collection, Inventory Clerk's catalog) doesn't, and
      // used to see the tab and land on /403.
      id: 'pos-pin',
      label: 'POS PIN',
      href: '/pos/pin',
      icon: Key,
      permissions: [POS_PERMISSIONS.CASHIER_PIN_VERIFY],
    },
    {
      // The price-list manager — lists, versions, approval and the uploads. Moved
      // here from beside Product Catalog (client, 2026-11-09): Business Owner and
      // Head Office only; a branch-assigned role gets no tab and a 403 on the
      // route. Its list, detail and upload pages all keep the strip. Scoped by its
      // own branch filter, not the POS branch, so no switcher here.
      id: 'price-lists',
      label: 'Price Lists',
      href: '/pos/price-lists',
      icon: Tags,
      permissions: [INVENTORY_PERMISSIONS.PRICE_LISTS_READ],
      prefixes: ['/pos/price-lists/'],
      headOfficeOnly: true,
    },
    {
      // Whoever may change POS settings (canManagePosSettings: the owner, the
      // Branch Manager, any role given one of the POS "manage" toggles). The
      // check is one of several permissions rather than a single one, which is
      // why the tab lists none and `configOnly` carries it. Every
      // /pos/settings/* page shows the strip, over its own left-rail tabs.
      id: 'settings',
      label: 'Settings',
      href: '/pos/settings',
      icon: SettingsIcon,
      permissions: [],
      prefixes: ['/pos/settings/'],
      configOnly: true,
    },
  ],
}

export const POS_HUBS: ReadonlyArray<PosHub> = [
  SALES_COUNTER_HUB,
  PRODUCT_CATALOG_HUB,
  CREDIT_COLLECTIONS_HUB,
  PRICING_PROMOTION_HUB,
  CASH_RECEIPTS_HUB,
  APPROVALS_REVIEWS_HUB,
  REPORTS_HUB,
  OPERATIONS_ADMIN_HUB,
]

/** Every route a hub's tabs link to, second-row pages included. */
export function posHubHrefs(hub: PosHub): string[] {
  return hub.tabs.flatMap((tab) => (tab.subTabs ? tab.subTabs.map((s) => s.href) : [tab.href]))
}

/**
 * The paths that light a hub's sidebar row: those it lights on exactly, and those
 * it lights on along with everything under them. A hub is all one or the other
 * (`activeMatch`), except for the tabs flagged `exactActive`.
 */
export function posHubActiveHrefs(hub: PosHub): { exact: string[]; prefix: string[] } {
  if (hub.activeMatch === 'exact') return { exact: posHubHrefs(hub), prefix: [] }
  const hrefsOf = (tab: PosHubTab) => (tab.subTabs ? tab.subTabs.map((s) => s.href) : [tab.href])
  return {
    exact: hub.tabs.filter((tab) => tab.exactActive).flatMap(hrefsOf),
    prefix: hub.tabs.filter((tab) => !tab.exactActive).flatMap(hrefsOf),
  }
}

/**
 * The permissions that show a tab: its own, or — for a tab that fronts a second
 * row — any one of its pages'. Empty means the tab has no requirement.
 */
export function posTabPermissions(tab: PosHubTab): string[] {
  if (!tab.subTabs) return tab.permissions
  if (tab.subTabs.some((s) => s.permissions.length === 0)) return []
  return tab.subTabs.flatMap((s) => s.permissions)
}

function tabOwnsPath(tab: PosHubTab, pathname: string): boolean {
  return (
    pathname === tab.href ||
    (tab.prefixes?.some((p) => pathname.startsWith(p)) ?? false) ||
    (tab.subTabs?.some((s) => s.href === pathname) ?? false)
  )
}

/** The hub whose strip belongs on `pathname`, if any. */
export function findPosHubForPath(pathname: string): PosHub | undefined {
  return POS_HUBS.find((hub) => hub.tabs.some((tab) => tabOwnsPath(tab, pathname)))
}

/** Whether `tab` is the one lit on `pathname`. */
export function isPosTabActive(tab: PosHubTab, pathname: string): boolean {
  return tabOwnsPath(tab, pathname)
}

/**
 * Where a tab links for a caller who may open `visibleHrefs`: its own route, or —
 * for a tab fronting a second row — the first page of that row they can open.
 * null when they can open none of it.
 */
export function resolvePosTabHref(tab: PosHubTab, visibleHrefs: string[]): string | null {
  if (tab.subTabs) return tab.subTabs.find((s) => visibleHrefs.includes(s.href))?.href ?? null
  return visibleHrefs.includes(tab.href) ? tab.href : null
}

/**
 * What PosNav draws on `pathname`: the hub's tabs the caller may open, the lit
 * one, and the second row under it. null on a page no hub owns.
 */
export function posNavModel(pathname: string, visibleHrefs: string[], canConfigurePos: boolean) {
  const hub = findPosHubForPath(pathname)
  if (!hub) return null
  const tabs = hub.tabs.filter(
    (tab) => (canConfigurePos || !tab.configOnly) && resolvePosTabHref(tab, visibleHrefs) !== null
  )
  const activeTab = tabs.find((tab) => tabOwnsPath(tab, pathname))
  const subTabs = activeTab?.subTabs?.filter((s) => visibleHrefs.includes(s.href)) ?? []
  return { tabs, activeTab, subTabs }
}

/**
 * Whether the shared branch switcher belongs in the top bar on `pathname`. Routes
 * without a tab flagged for it either surface the switcher inline with their own
 * page title (/pos/settings/*, Price Override Log, Daily Collection) or have
 * nothing branch-scoped on the page (/pos/pin).
 */
export function showsPosBranchSwitcher(pathname: string): boolean {
  return POS_HUBS.some((hub) =>
    hub.tabs.some((tab) =>
      tab.subTabs
        ? tab.subTabs.some((s) => s.branchSwitcher && s.href === pathname)
        : tab.branchSwitcher && pathname === tab.href
    )
  )
}

// Navigation: the roles' own rows, so a pick list a feature brings (POS
// customers for a credit application) never adds a tab (Scenario 74).
function holdsAny(session: SessionUser, permissions: string[]): boolean {
  return permissions.length === 0 || permissions.some((p) => canNavigate(session, p))
}

/** Hrefs of every hub page the caller may open — what PosNav is allowed to draw. */
export function visiblePosTabHrefs(session: SessionUser | null): string[] {
  if (!session) return []
  const configurable = canManagePosSettings(session)
  return POS_HUBS.flatMap((hub) => hub.tabs).flatMap((tab) => {
    if (tab.configOnly && !configurable) return []
    if (tab.ownerOnly && !canManageSalesQuotas(session)) return []
    if (tab.headOfficeOnly && !isHeadOffice(session)) return []
    if (tab.subTabs) {
      return tab.subTabs.filter((s) => holdsAny(session, s.permissions)).map((s) => s.href)
    }
    return holdsAny(session, tab.permissions) ? [tab.href] : []
  })
}

/**
 * What the sidebar row of a hub requires: any one permission of a tab the row
 * can open. A configOnly tab (Settings) counts through the rows
 * canManagePosSettings reads, so a role that holds only a settings toggle (say
 * Terminals) still gets the Operations & Admin row, and so does an admin. An
 * empty list means the hub is not gated by a permission.
 */
export function posHubNavPermissions(hub: PosHub): string[] {
  const tabs = hub.tabs.filter((tab) => !tab.configOnly)
  const ungated = !hub.permission && tabs.some((tab) => posTabPermissions(tab).length === 0)
  if (ungated) return []
  const settings = hub.tabs.some((tab) => tab.configOnly)
    ? [...POS_SETTINGS_PERMISSIONS, ...ADMIN_ROLE_PERMISSIONS]
    : []
  return [...(hub.permission ?? tabs.flatMap((tab) => posTabPermissions(tab))), ...settings]
}

/**
 * The permissions in `posHubNavPermissions` that hold the row open only for Head
 * Office — those of a headOfficeOnly tab that no other tab of the hub also lists.
 * A branch-assigned role holding only these would get a row whose every tab is
 * hidden from it, so the sidebar leaves them out unless the viewer is Head Office.
 */
export function posHubHeadOfficeOnlyPermissions(hub: PosHub): string[] {
  const shared = new Set(
    hub.tabs.filter((tab) => !tab.headOfficeOnly).flatMap((tab) => posTabPermissions(tab))
  )
  return hub.tabs
    .filter((tab) => tab.headOfficeOnly)
    .flatMap((tab) => posTabPermissions(tab))
    .filter((p) => !shared.has(p))
}

/**
 * The POS Settings pages, in the order of the left rail, and what each page
 * needs to open (its own guard). The Settings area itself opens for anyone
 * canManagePosSettings; each page then shows only to a role that can open it, so
 * a role with one settings toggle lands on its page, not on General.
 */
export const POS_SETTINGS_PAGES: { href: string; permissions: string[] }[] = [
  { href: '/pos/settings/general', permissions: [POS_PERMISSIONS.CONFIG_READ] },
  { href: '/pos/settings/payment-methods', permissions: [POS_PERMISSIONS.CONFIG_READ] },
  { href: '/pos/settings/terminals', permissions: [POS_PERMISSIONS.TERMINALS_READ] },
  { href: '/pos/settings/receipt-branding', permissions: [POS_PERMISSIONS.CONFIG_READ] },
  { href: '/pos/settings/financing-terms', permissions: [POS_PERMISSIONS.FINANCING_TERMS_READ] },
  { href: '/pos/settings/tpf-providers', permissions: [POS_PERMISSIONS.TPF_PROVIDERS_READ] },
  { href: '/pos/settings/override-reasons', permissions: [POS_PERMISSIONS.CONFIG_MANAGE] },
  { href: '/pos/settings/customer-display', permissions: [POS_PERMISSIONS.SESSIONS_READ] },
]

/** The Settings pages this person can open. An admin sees them all. */
export function visiblePosSettingsHrefs(session: SessionUser): string[] {
  if (isAdmin(session)) return POS_SETTINGS_PAGES.map((page) => page.href)
  return POS_SETTINGS_PAGES.filter((page) => page.permissions.some((p) => can(session, p))).map(
    (page) => page.href
  )
}
