import { type Permission } from '@/src/schema/settings/list'

/**
 * Finds permissions by what an admin would type ("delete user", "add vendor",
 * "approve PO"), not only by the words the catalog happens to use. A search
 * matches when every typed word is found, in any order.
 */

type PermissionHint = {
  /** Words that find this permission although its own name and label don't have them. */
  words: string
  /** Shown under the permission, so nobody ticks it without knowing what it covers. */
  note: string
}

/**
 * Deleting a user has no permission of its own: DELETE /users/:id takes
 * admin:users:update (users.controller.ts), the screen it is on takes
 * admin:users:read, and admin:users:manage stands for both.
 *
 * These words are matched on their own, never mixed with the label: update's
 * label names "roles" and "branch access", and mixing them made "delete branch"
 * offer it.
 */
const PERMISSION_HINTS: Record<string, PermissionHint> = {
  'admin:users:read': {
    words: 'delete remove deactivate user account admin',
    note: 'Needed to open the Users page, where users are edited and deleted.',
  },
  'admin:users:update': {
    words: 'edit delete remove deactivate user account admin',
    note: 'Lets them edit, deactivate and delete users.',
  },
  'admin:users:manage': {
    words: 'edit delete remove deactivate user account admin',
    note: 'View, create, edit, deactivate and delete users, all in one tick.',
  },
}

/** Other names a resource goes by: short forms and what its screen is called. */
const RESOURCE_NAMES: Record<string, string> = {
  'accounting:account': 'chart of accounts coa',
  'accounting:ap-bills': 'accounts payable',
  'accounting:ar-invoices': 'accounts receivable',
  'accounting:generalLedger': 'gl',
  'accounting:journalEntry': 'je',
  'accounting:manual-rr': 'receiving report',
  'accounting:receiving-reports': 'rr',
  'inventory:delivery-receipts': 'dr',
  'inventory:manual-rr': 'receiving report',
  'inventory:purchase-orders': 'po',
  'inventory:purchase-requests': 'pr',
  'inventory:receive': 'goods receipt receiving report rr',
  'inventory:uds': 'unit document sheet',
  'inventory:uom': 'unit of measure',
}

/** What people type, and the other words permissions use for the same thing. */
const ALSO_MEANS: Record<string, string[]> = {
  add: ['create'],
  new: ['create'],
  create: ['add'],
  edit: ['update'],
  update: ['edit'],
  change: ['update', 'edit'],
  modify: ['update', 'edit'],
  // Much of what can't be deleted here is voided or deactivated instead.
  delete: ['remove', 'deactivate', 'void'],
  remove: ['delete', 'deactivate', 'void'],
  deactivate: ['delete'],
  disable: ['deactivate', 'delete'],
  view: ['read'],
  read: ['view'],
  see: ['view', 'read'],
  cancel: ['void'],
  void: ['cancel'],
  sale: ['transaction'],
  product: ['item'],
  client: ['customer'],
  vendor: ['supplier'],
  supplier: ['vendor'],
  staff: ['employee', 'user'],
}

/** Matched as whole words: as the start of a word, "po" would find "post". */
const SHORT_FORMS = new Set(['po', 'pr', 'rr', 'dr', 'je', 'gl', 'ap', 'ar', 'coa'])

/** What is being done, as opposed to what it is done to, when ranking matches. */
const VERBS = new Set([
  'add',
  'new',
  'create',
  'edit',
  'update',
  'change',
  'modify',
  'delete',
  'remove',
  'deactivate',
  'disable',
  'view',
  'read',
  'see',
  'cancel',
  'void',
  'approve',
  'reject',
])

/** Words with nothing to search for, as in "who can delete a user". */
const FILLER = new Set([
  'a',
  'an',
  'the',
  'of',
  'to',
  'can',
  'who',
  'be',
  'able',
  'in',
  'on',
  'for',
])

type Words = { all: string[]; stems: Set<string> }

function splitWords(text: string): string[] {
  return text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
}

/** "branches" and "branch", "entries" and "entry" are the same word. */
function singular(word: string): string {
  // "RRs" is "RR"; "POS" is Point of Sale, not several POs.
  if (word !== 'pos' && word.endsWith('s') && SHORT_FORMS.has(word.slice(0, -1))) {
    return word.slice(0, -1)
  }
  if (word.length <= 3) return word
  if (word.endsWith('ies')) return `${word.slice(0, -3)}y`
  if (/(ch|sh|ss|x)es$/.test(word)) return word.slice(0, -2)
  if (word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1)
  return word
}

function toWords(...texts: string[]): Words {
  const all = texts.flatMap(splitWords)
  return { all, stems: new Set(all.map(singular)) }
}

function hasWord(typed: string, words: Words): boolean {
  const stem = singular(typed)
  if ([stem, ...(ALSO_MEANS[stem] ?? [])].some((word) => words.stems.has(word))) return true
  // A half-typed word ("cust") counts too. Not a whole verb or a short form:
  // "add" would find "address".
  if (stem in ALSO_MEANS || SHORT_FORMS.has(stem)) return false
  return words.all.some((word) => word.startsWith(typed))
}

function searchTerms(query: string): string[] {
  const typed = splitWords(query.replace(/point[\s-]+of[\s-]+sales?/gi, 'pos'))
  const meaningful = typed.filter((word) => !FILLER.has(word))
  return meaningful.length > 0 ? meaningful : typed
}

/** "manage" permissions that are one step, not the adding and editing of something. */
const SINGLE_STEP_MANAGE = new Set([
  'accounting:cash-in-transit:manage',
  'pos:cash-in-transit:manage',
  'pos:collections:manage',
])

/**
 * What a "manage" permission also covers. In admin it is create, read, update
 * and delete (the backend's MANAGE_COVERS). Elsewhere it is adding and editing,
 * only where the resource has no permission of its own for those.
 */
function alsoCovers(permission: Permission, resourceActions: Set<string>): string {
  if (permission.action !== 'manage') return ''
  if (SINGLE_STEP_MANAGE.has(permissionCode(permission))) return ''
  if (permission.module === 'admin') return 'create read update delete'
  const hasOwn = ['create', 'update', 'edit'].some((action) => resourceActions.has(action))
  return hasOwn ? '' : 'create update'
}

/** 0 for no match; higher the closer the match is to what the permission is. */
function scorePermission(
  terms: string[],
  permission: Permission,
  resourceActions: Set<string>
): number {
  const { module, resource, action, description } = permission
  const hint = PERMISSION_HINTS[permissionCode(permission)]
  if (hint) {
    const hinted = toWords(hint.words)
    if (terms.every((term) => hasWord(term, hinted))) return terms.length * 4
  }

  const isWildcard = action === '*'
  const fields: [Words, number][] = [
    // What it acts on and what it does.
    [
      toWords(
        resource,
        resource.replace(/[-_]/g, '').toLowerCase(),
        action,
        RESOURCE_NAMES[`${module}:${resource}`] ?? ''
      ),
      3,
    ],
    [
      toWords(
        description ?? '',
        alsoCovers(permission, resourceActions),
        isWildcard ? 'all capabilities' : ''
      ),
      2,
    ],
    [toWords(module), 1],
  ]

  let score = 0
  for (const term of terms) {
    const field = fields.find(([words]) => hasWord(term, words))
    if (!field) return 0
    // What it is done to counts double: for "add terminal", the terminals
    // permission beats "create a customer from the terminal".
    score += field[1] * (VERBS.has(term) ? 1 : 2)
  }
  return score
}

export function permissionCode(permission: Permission): string {
  return `${permission.module}:${permission.resource}:${permission.action}`
}

export function permissionNote(permission: Permission): string | undefined {
  return PERMISSION_HINTS[permissionCode(permission)]?.note
}

/**
 * Whether holding `held` already grants `permission` the way an admin "manage"
 * does: create, read, update and delete of the same resource.
 */
export function manageCovers(held: Permission, permission: Permission): boolean {
  return (
    held.module === 'admin' &&
    held.action === 'manage' &&
    permission.module === 'admin' &&
    permission.resource === held.resource &&
    ['create', 'read', 'update', 'delete'].includes(permission.action)
  )
}

/** The permissions a search finds, the closest matches first. */
export function searchPermissions(permissions: Permission[], query: string): Permission[] {
  const terms = searchTerms(query)
  if (terms.length === 0) return []

  const actionsByResource = new Map<string, Set<string>>()
  for (const { module, resource, action } of permissions) {
    const key = `${module}:${resource}`
    actionsByResource.set(key, (actionsByResource.get(key) ?? new Set()).add(action))
  }

  return (
    permissions
      .map((permission) => ({
        permission,
        score: scorePermission(
          terms,
          permission,
          actionsByResource.get(`${permission.module}:${permission.resource}`) ?? new Set()
        ),
      }))
      .filter((match) => match.score > 0)
      // On a tie, a single step comes before "everything", and the shorter name is
      // the plainer one: "customers" before "customer-advances".
      .sort(
        (a, b) =>
          b.score - a.score ||
          Number(a.permission.action === '*') - Number(b.permission.action === '*') ||
          a.permission.resource.length - b.permission.resource.length
      )
      .map((match) => match.permission)
  )
}

/** Something admins search for that no role can be given, said outright. */
export function permissionSearchAdvice(query: string): string | null {
  if (!/passw/i.test(query)) return null
  // auth.service.ts adminRequestPasswordReset checks for the Business Owner.
  return "Only the Business Owner can reset a user's password. It can't be given to a role."
}
