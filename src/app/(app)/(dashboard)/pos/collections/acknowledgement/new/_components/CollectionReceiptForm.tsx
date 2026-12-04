'use client'

import { manilaToday } from '@/src/libs/format/manila-date'
import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import {
  AcknowledgementReceipts,
  BankAccounts,
  fmtDate,
  fmtMoney,
  type AgingAccountOption,
  type BankAccountOption,
  type CreateAcknowledgementReceiptInput,
  type PaymentMethod,
  type UpdateAcknowledgementReceiptInput,
} from '@/src/libs/data/AccountingV2Data'
import { getAccountOptions, type Account } from '@/src/libs/data/AccountingData'
import { EDIT_REASON_REQUIRED, useOwnerEdit } from '@/src/components/accounting/EditReasonSection'
import { NEW_RECEIPTS_EDIT } from '@/src/libs/guards/explicit-only-permissions'
import SearchableSelect, { type SearchableSelectOption } from '@/src/components/ui/SearchableSelect'
import SegmentedControl from '@/src/components/ui/SegmentedControl'
import CustomerField, { type PickedCustomer } from './CustomerField'
import EditReceiptFields, { PaymentMethodField, type ReceiptEdit } from './EditReceiptFields'
import { accountOptionLabel, buildCreditAccounts, parentOf } from '../_lib/credit-accounts'

/** The Chart of Accounts parents Received in lists under, by number: every
 * bank, cash and e-wallet account is an account under 1-01-010 (Cash and Cash
 * Equivalents — held as a bank/fund record tagged on that one account), and the
 * clearing accounts are real accounts under 1-01-040. */
const CLEARING_PARENT_NUMBER = '1-01-040'
const CASH_GROUP = 'Cash and Cash Equivalents'
const CLEARING_GROUP = 'Payment Gateway and Collection Clearing Funds'
/** The seeded Cash on Hand fund — counter cash, not money that reached a bank. */
const CASH_ON_HAND_TYPE = 'Cash'
/** How money in each clearing account was paid, by account number — the same
 * table the server reads a receipt's method from. */
const CLEARING_METHOD: Record<string, PaymentMethod> = {
  '1-01-041': 'QR',
  '1-01-042': 'QR',
  '1-01-043': 'CARD',
  '1-01-044': 'QR',
  '1-01-045': 'QR',
  '1-01-046': 'QR',
  '1-01-048': 'BANK_TRANSFER',
}
const isCounterMethod = (method: PaymentMethod): boolean => method === 'CASH' || method === 'CHECK'

const RECEIPT_TYPE_OPTIONS = [
  { value: 'ACKNOWLEDGEMENT', label: 'Acknowledgement' },
  { value: 'COLLECTION', label: 'Collection' },
]

type FieldKey =
  | 'branch'
  | 'date'
  | 'reference'
  | 'payer'
  | 'receivedIn'
  | 'creditEntry'
  | 'subAccount'
  | 'agingAccount'
  | 'amount'

function Field({
  label,
  required,
  optional,
  error,
  children,
}: {
  label: string
  required?: boolean
  optional?: boolean
  error?: string
  children: React.ReactNode
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-gray-800">
        {label} {required && <span className="text-red-600">*</span>}
        {optional && <span className="font-normal text-gray-500"> (optional)</span>}
      </span>
      {children}
      {error && <span className="mt-1 block text-xs text-red-600">{error}</span>}
    </label>
  )
}

const inputClass =
  'w-full rounded-lg border border-gray-200 px-3 py-2 text-sm read-only:bg-gray-50 read-only:text-gray-700'
const lockedClass = 'rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-700'

const bankLabel = (acc: BankAccountOption) =>
  acc.bankName && acc.bankName !== 'N/A'
    ? `${acc.name} — ${acc.bankName} (${acc.accountNumber})`
    : acc.name

/** Docket NIG #90 — the simplified New Receipt form for a Collection: only the
 * fields a cashier needs, in the order the client asked for. Receipt Type and
 * Branch come first, then Date and Reference, the payer (a customer search or a
 * typed name), Description, Received in, Credit entry and Amount.
 *
 * Credit entry is the Chart of Accounts account the money is for, then its
 * Sub-account when it has any. A customer's receivable goes one step further, to
 * the aging account being paid, so the payment comes off that balance; Customer
 * Deposits / Advances records a deposit on their profile. With `edit` the same
 * form changes a recorded receipt. */
export default function CollectionReceiptForm({
  restrictedBranchId,
  restrictedBranchName,
  branches,
  branchesLoading,
  acknowledgementOnly,
  onReceiptTypeChange,
  edit,
}: {
  restrictedBranchId: string | null
  restrictedBranchName: string | null
  branches: Array<{ id: string; name: string }>
  branchesLoading: boolean
  acknowledgementOnly: boolean
  onReceiptTypeChange: (type: 'COLLECTION' | 'ACKNOWLEDGEMENT') => void
  edit?: ReceiptEdit
}) {
  const router = useRouter()
  const receipt = edit?.receipt
  const ownerEdit = useOwnerEdit(NEW_RECEIPTS_EDIT, !!receipt)
  const [receiptType, setReceiptType] = useState(
    receipt ? (receipt.receiptType ?? 'ACKNOWLEDGEMENT') : 'COLLECTION'
  )
  const [method, setMethod] = useState<PaymentMethod>(receipt?.method ?? 'CASH')
  const [editReason, setEditReason] = useState('')
  const [branchId, setBranchId] = useState(receipt?.branchId ?? restrictedBranchId ?? '')
  const [paymentDate, setPaymentDate] = useState(receipt?.paymentDate.slice(0, 10) ?? manilaToday())
  const [reference, setReference] = useState(receipt?.reference ?? '')
  const [payerKind, setPayerKind] = useState<'CUSTOMER' | 'NON_CUSTOMER'>(
    receipt && !receipt.customerId ? 'NON_CUSTOMER' : 'CUSTOMER'
  )
  const [customer, setCustomer] = useState<PickedCustomer | null>(
    receipt?.customerId
      ? { id: receipt.customerId, name: receipt.customer?.name ?? receipt.payerName }
      : null
  )
  const [payerName, setPayerName] = useState(receipt?.payerName ?? '')
  const [description, setDescription] = useState(receipt?.reason ?? '')
  const [receivedIn, setReceivedIn] = useState(() => {
    if (receipt?.receivedInAccountId) return `gl:${receipt.receivedInAccountId}`
    return receipt?.directToBank && receipt.bankAccountId ? `bank:${receipt.bankAccountId}` : ''
  })
  // Null until picked: an edit then shows what the receipt credits now.
  const [credit, setCredit] = useState<{ account: string; sub: string } | null>(null)
  const [agingAccountId, setAgingAccountId] = useState(receipt?.installmentAccountId ?? '')
  const [amount, setAmount] = useState(receipt ? String(receipt.amount) : '')
  const [errors, setErrors] = useState<Partial<Record<FieldKey, string>>>({})
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const [bankAccounts, setBankAccounts] = useState<BankAccountOption[]>([])
  const [accounts, setAccounts] = useState<Account[]>([])
  useEffect(() => {
    BankAccounts.options().then((res) => setBankAccounts(res.data ?? []))
    getAccountOptions().then((res) => {
      setAccounts(((res.data as any)?.items ?? res.data ?? []) as Account[])
    })
  }, [])

  const receivedInOptions = useMemo<SearchableSelectOption[]>(() => {
    const clearingParent = accounts.find((a) => a.number === CLEARING_PARENT_NUMBER)
    const cash = bankAccounts
      .filter((b) => b.isActive !== false)
      .map((b) => ({ value: `bank:${b.id}`, label: bankLabel(b), group: CASH_GROUP }))
    const clearing = clearingParent
      ? accounts
          .filter((a) => parentOf(a) === clearingParent.id)
          .map((a) => ({
            value: `gl:${a.id}`,
            label: accountOptionLabel(a),
            group: CLEARING_GROUP,
          }))
      : []
    const options = [...cash, ...clearing]
    // A recorded receipt can sit in an account the list no longer offers.
    const held = accounts.find((a) => `gl:${a.id}` === receivedIn)
    if (held && !options.some((o) => o.value === receivedIn))
      options.push({ value: receivedIn, label: accountOptionLabel(held), group: 'Other' })
    return options
  }, [bankAccounts, accounts, receivedIn])

  // Cash on Hand is where counter cash goes, so it is what the form starts on.
  useEffect(() => {
    // A recorded head-office receipt with no bank named is not counter cash.
    if (receivedIn || bankAccounts.length === 0 || (receipt && !receipt.branchId)) return
    if (!receipt && !isCounterMethod(method)) return
    const cashOnHand = bankAccounts.find(
      (b) => b.isActive !== false && b.accountType === CASH_ON_HAND_TYPE
    )
    if (cashOnHand) setReceivedIn(`bank:${cashOnHand.id}`)
  }, [bankAccounts, receivedIn, receipt, method])

  // On a new receipt Payment method and Received in follow each other, so GCash
  // is never left in Cash on Hand, where the drawer would count it as cash.
  const changeMethod = (next: PaymentMethod): void => {
    setMethod(next)
    if (receipt) return
    clearError('receivedIn')
    if (isCounterMethod(next)) {
      // Emptied, it goes back to Cash on Hand.
      if (!isCounterMethod(method)) setReceivedIn('')
      return
    }
    const clearing = accounts.filter((a) => CLEARING_METHOD[a.number ?? ''] === next)
    if (clearing.some((a) => `gl:${a.id}` === receivedIn)) return
    // Several accounts take QR (GCash, Maya…), so that one is left to pick.
    setReceivedIn(clearing.length === 1 ? `gl:${clearing[0].id}` : '')
  }

  const changeReceivedIn = (next: string): void => {
    setReceivedIn(next)
    clearError('receivedIn')
    if (receipt) return
    const clearing = accounts.find((a) => `gl:${a.id}` === next)
    const cashOnHand = bankAccounts.some(
      (b) => `bank:${b.id}` === next && b.accountType === CASH_ON_HAND_TYPE
    )
    if (clearing) setMethod(CLEARING_METHOD[clearing.number ?? ''] ?? method)
    else if (cashOnHand && !isCounterMethod(method)) setMethod('CASH')
  }

  // Never the account the money was received in: crediting it too posts
  // Dr 1-01-041 / Cr 1-01-041, which records nothing (pilot, Pandan Nov 23 —
  // two GCash receipts that never paid down the customers' MI).
  const chart = useMemo(
    () =>
      buildCreditAccounts(accounts, receivedIn.startsWith('gl:') ? receivedIn.slice(3) : undefined),
    [accounts, receivedIn]
  )
  const recordedCreditId = receipt?.creditAccountId ?? ''
  const { account: creditAccount, sub: subAccount } = credit ?? {
    account: chart.accountOf.get(recordedCreditId) ?? '',
    sub: recordedCreditId,
  }
  const subAccountOptions = chart.subAccounts.get(creditAccount) ?? []
  /** The account the receipt posts to, once it is fully picked. */
  const postedAccountId = subAccountOptions.length
    ? subAccountOptions.some((o) => o.value === subAccount)
      ? subAccount
      : ''
    : creditAccount

  // The customer's open aging accounts. Loaded with the customer, not with the
  // credit entry, because they decide whether that entry needs one.
  const [agingAccounts, setAgingAccounts] = useState<AgingAccountOption[]>([])
  const [agingStatus, setAgingStatus] = useState<'ready' | 'loading' | 'failed'>('ready')
  useEffect(() => {
    setAgingAccounts([])
    if (!customer) {
      setAgingStatus('ready')
      return
    }
    let cancelled = false
    setAgingStatus('loading')
    AcknowledgementReceipts.agingAccounts(customer.id).then((res) => {
      if (cancelled) return
      setAgingAccounts(res.data ?? [])
      setAgingStatus(res.success ? 'ready' : 'failed')
    })
    return () => {
      cancelled = true
    }
  }, [customer])

  const recordedAgingId = receipt?.installmentAccountId ?? ''
  const creditChanged = postedAccountId !== recordedCreditId
  const agingOptions = useMemo<SearchableSelectOption[]>(() => {
    const options = agingAccounts
      .filter((a) => a.receivableAccountId === postedAccountId)
      .map((a) => ({
        value: a.id,
        label: `${a.siNo}${a.branchName ? ` · ${a.branchName}` : ''} — ${fmtMoney(a.outstanding)} outstanding, next due ${fmtDate(a.nextDueDate)}`,
      }))
    // The account a recorded receipt paid off is no longer open, so not listed.
    if (
      recordedAgingId &&
      postedAccountId === recordedCreditId &&
      !options.some((o) => o.value === recordedAgingId)
    )
      options.unshift({ value: recordedAgingId, label: receipt?.invoiceNo ?? 'Current account' })
    return options
  }, [agingAccounts, postedAccountId, recordedAgingId, recordedCreditId, receipt?.invoiceNo])
  const showAgingAccount = payerKind === 'CUSTOMER' && !!customer && agingOptions.length > 0
  const pickedAgingId =
    showAgingAccount && agingOptions.some((o) => o.value === agingAccountId) ? agingAccountId : ''

  // The server fixes the money of a receipt that acknowledges a cash turnover,
  // and the customer of one that pays an aging account or holds a deposit.
  const moneyLocked = !!receipt?.turnoverLine
  const customerLocked = !!receipt?.installmentAccountId || !!receipt?.customerDeposit
  // Only a head-office receipt that landed in a bank can move to another bank.
  const receivedInLocked = !!receipt && !(receipt.directToBank && receivedIn.startsWith('bank:'))
  const agingChanged = !!pickedAgingId && pickedAgingId !== recordedAgingId
  const financialChange =
    !!receipt &&
    !moneyLocked &&
    (Number(amount) !== receipt.amount || (!!postedAccountId && creditChanged) || agingChanged)

  const clearError = (key: FieldKey) => setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e))

  const changeCustomer = (next: PickedCustomer | null) => {
    setCustomer(next)
    setAgingAccountId('')
    clearError('payer')
  }

  const changePayerKind = (next: 'CUSTOMER' | 'NON_CUSTOMER') => {
    if (next === payerKind) return
    // Each kind keeps nothing of the other: a typed name is not a customer.
    setCustomer(null)
    setPayerName('')
    setAgingAccountId('')
    setPayerKind(next)
    clearError('payer')
  }

  const validate = () => {
    const next: Partial<Record<FieldKey, string>> = {}
    if (!branchId && !receipt) next.branch = 'Branch is required.'
    if (!paymentDate) next.date = 'Date is required.'
    if (!reference.trim() && !receipt) next.reference = 'Reference is required.'
    if (payerKind === 'CUSTOMER' ? !customer : !payerName.trim())
      next.payer = 'Payer name is required.'
    if (!receivedIn && !receipt) next.receivedIn = 'Received in is required.'
    if (!creditAccount && (!receipt || credit)) next.creditEntry = 'Credit entry is required.'
    else if (customer && agingStatus === 'loading')
      next.creditEntry = "Still loading the customer's aging accounts. Try again in a moment."
    else if (customer && agingStatus === 'failed')
      next.creditEntry =
        "Could not load the customer's aging accounts. Pick the customer again to retry."
    if (creditAccount && !postedAccountId) next.subAccount = 'Sub-account is required.'
    // An older receipt that names no aging account can still be edited as it is.
    if (showAgingAccount && !pickedAgingId && (!receipt || creditChanged))
      next.agingAccount = 'Aging account is required.'
    if (!(Number(amount) > 0)) next.amount = 'Amount is required.'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const saveEdit = async ({ receipt: recorded, onSaved }: ReceiptEdit) => {
    if (ownerEdit && !editReason.trim()) {
      setSaveError(EDIT_REASON_REQUIRED)
      return
    }
    if (financialChange && !editReason.trim()) {
      setSaveError('A correction reason is required when the amount or credit entry changes.')
      return
    }
    // Only what changed is sent for the fields that move money, so a save never
    // carries a "change" the server would refuse.
    const input: UpdateAcknowledgementReceiptInput = {
      receiptType,
      branchId: restrictedBranchId ?? (branchId || undefined),
      paymentDate,
      reference: reference.trim() || undefined,
      payerName: customer ? undefined : payerName.trim(),
      reason: description.trim(),
      ...(ownerEdit ? { editReason: editReason.trim() } : {}),
    }
    if (customer && customer.id !== recorded.customerId) {
      input.customerId = customer.id
      input.payerName = customer.name
    }
    if (method !== (recorded.method ?? 'CASH')) input.method = method
    if (!receivedInLocked) input.bankAccountId = receivedIn.slice('bank:'.length)
    if (financialChange) {
      if (!ownerEdit) input.correctionReason = editReason.trim()
      if (Number(amount) !== recorded.amount) input.amount = Number(amount)
      if (agingChanged) input.installmentAccountId = pickedAgingId
      else if (postedAccountId && creditChanged) input.accountId = postedAccountId
    }
    setSaving(true)
    const res = await AcknowledgementReceipts.update(recorded.id, input)
    setSaving(false)
    if (!res.success) {
      setSaveError(res.message || res.error || 'Save failed')
      return
    }
    onSaved()
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaveError(null)
    if (!validate()) return
    if (edit) {
      await saveEdit(edit)
      return
    }

    const input: CreateAcknowledgementReceiptInput = {
      receiptType: 'COLLECTION',
      branchId: restrictedBranchId ?? branchId,
      paymentDate,
      method,
      reference: reference.trim(),
      payerName: payerKind === 'CUSTOMER' ? customer!.name : payerName.trim(),
      customerId: payerKind === 'CUSTOMER' ? customer!.id : undefined,
      reason: description.trim() || undefined,
      amount: Number(amount),
    }

    // Received in: a bank/e-wallet/fund account is a tag on the one cash
    // account, a clearing account is an account of its own. Cash on Hand is the
    // counter cash a branch still has to bank, so it names no bank: left empty,
    // the receipt waits in the branch's cash for a deposit.
    if (receivedIn.startsWith('gl:')) {
      input.receivedInAccountId = receivedIn.slice(3)
    } else {
      const bankId = receivedIn.slice('bank:'.length)
      const bank = bankAccounts.find((b) => b.id === bankId)
      if (bank?.accountType !== CASH_ON_HAND_TYPE) input.bankAccountId = bankId
    }

    if (pickedAgingId) {
      input.creditEntry = 'MONTHLY_INSTALMENT'
      input.installmentAccountId = pickedAgingId
    } else {
      input.accountId = postedAccountId
    }

    setSaving(true)
    const res = await AcknowledgementReceipts.create(input)
    setSaving(false)
    if (!res.success || !res.data) {
      setSaveError(res.message || res.error || 'Save failed')
      return
    }
    router.push(`/pos/collections/acknowledgement/view?id=${res.data.id}`)
  }

  return (
    <div className="px-6 py-8 lg:px-10">
      {edit ? (
        <button
          type="button"
          onClick={edit.onCancel}
          className="mb-4 inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to receipt
        </button>
      ) : (
        <Link
          href="/pos/collections/acknowledgement"
          className="mb-4 inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to New Receipts
        </Link>
      )}

      <h1 className="text-2xl font-semibold text-prominent-purple-900">
        {receipt
          ? `Edit ${receiptType === 'COLLECTION' ? 'Collection' : 'Acknowledgement'} Receipt`
          : 'New Collection Receipt'}
      </h1>
      <p className="mt-1 text-sm text-gray-500">
        {receipt
          ? `Receipt ${receipt.number ?? '—'}`
          : 'Record money received from a customer or from someone who is not a customer.'}
      </p>

      <form
        onSubmit={submit}
        noValidate
        className="mt-6 space-y-4 rounded-xl border border-gray-200 bg-white p-5"
      >
        <Field label="Receipt Type" required>
          <SearchableSelect
            value={receiptType}
            onChange={(value) => {
              const type = value as 'COLLECTION' | 'ACKNOWLEDGEMENT'
              if (receipt) setReceiptType(type)
              else onReceiptTypeChange(type)
            }}
            options={
              acknowledgementOnly
                ? RECEIPT_TYPE_OPTIONS.filter((o) => o.value === 'ACKNOWLEDGEMENT')
                : RECEIPT_TYPE_OPTIONS
            }
            placeholder="Select receipt type…"
          />
        </Field>

        <Field label="Branch" required error={errors.branch}>
          {restrictedBranchId ? (
            <p className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-700">
              {restrictedBranchName}
            </p>
          ) : (
            <SearchableSelect
              value={branchId}
              onChange={(value) => {
                setBranchId(value)
                clearError('branch')
              }}
              options={branches.map((b) => ({ value: b.id, label: b.name }))}
              placeholder={branchesLoading ? 'Loading branches…' : 'Select branch…'}
              disabled={branchesLoading}
              ariaLabel="Branch"
            />
          )}
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Date" required error={errors.date}>
            <input
              type="date"
              value={paymentDate}
              onChange={(e) => {
                setPaymentDate(e.target.value)
                clearError('date')
              }}
              className={inputClass}
            />
          </Field>
          <Field label="Reference" required error={errors.reference}>
            <input
              value={reference}
              maxLength={100}
              onChange={(e) => {
                setReference(e.target.value)
                clearError('reference')
              }}
              placeholder="e.g. CRPMIB004512"
              className={inputClass}
            />
          </Field>
        </div>

        {/* Not a <label>: wrapped in one, the first radio would take the whole
            label as its name and a click on the word "Payer" would pick it. */}
        {!receipt?.customerId && (
          <div>
            <span className="mb-1 block text-xs font-medium text-gray-800">Payer</span>
            <SegmentedControl
              name="Payer"
              value={payerKind}
              onChange={changePayerKind}
              options={[
                { value: 'CUSTOMER', label: 'Customer' },
                { value: 'NON_CUSTOMER', label: 'Non-customer' },
              ]}
            />
          </div>
        )}

        {payerKind === 'CUSTOMER' ? (
          <div>
            <span className="mb-1 block text-xs font-medium text-gray-800">
              Payer name <span className="text-red-600">*</span>
            </span>
            {customerLocked ? (
              <>
                <p className={lockedClass}>{customer?.name}</p>
                <span className="mt-1 block text-xs text-gray-500">
                  Fixed: this receipt pays the customer&apos;s aging account or is their deposit.
                </span>
              </>
            ) : (
              <CustomerField value={customer} onChange={changeCustomer} />
            )}
            {errors.payer && (
              <span className="mt-1 block text-xs text-red-600">{errors.payer}</span>
            )}
          </div>
        ) : (
          <Field label="Payer name" required error={errors.payer}>
            <input
              value={payerName}
              maxLength={255}
              onChange={(e) => {
                setPayerName(e.target.value)
                clearError('payer')
              }}
              placeholder="Who paid"
              className={inputClass}
            />
          </Field>
        )}

        <Field label="Description" optional>
          <input
            value={description}
            maxLength={500}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="e.g. Advance payment"
            className={inputClass}
          />
        </Field>

        <PaymentMethodField value={method} onChange={changeMethod} />

        <Field label="Received in" required error={errors.receivedIn}>
          <SearchableSelect
            value={receivedIn}
            onChange={changeReceivedIn}
            options={
              receipt && !receivedInLocked
                ? receivedInOptions.filter((o) => o.group === CASH_GROUP)
                : receivedInOptions
            }
            placeholder={receipt ? 'Cash in Bank' : 'Select where the money was received…'}
            disabled={receivedInLocked}
            ariaLabel="Received in"
          />
          {receivedInLocked && (
            <span className="mt-1 block text-xs text-gray-500">
              Fixed once the receipt is recorded.
            </span>
          )}
        </Field>

        <Field label="Credit entry" required error={errors.creditEntry}>
          <SearchableSelect
            value={creditAccount}
            onChange={(value) => {
              setCredit({ account: value, sub: '' })
              setAgingAccountId('')
              setErrors((e) => ({
                ...e,
                creditEntry: undefined,
                subAccount: undefined,
                agingAccount: undefined,
              }))
            }}
            options={chart.accounts}
            placeholder="Select account…"
            disabled={moneyLocked}
            ariaLabel="Credit entry"
          />
        </Field>

        {subAccountOptions.length > 0 && (
          <Field label="Sub-account" required error={errors.subAccount}>
            <SearchableSelect
              value={postedAccountId}
              onChange={(value) => {
                setCredit({ account: creditAccount, sub: value })
                setAgingAccountId('')
                clearError('subAccount')
                clearError('agingAccount')
              }}
              options={subAccountOptions}
              placeholder="Select sub-account…"
              disabled={moneyLocked}
              ariaLabel="Sub-account"
            />
          </Field>
        )}

        {showAgingAccount && (
          <Field label="Aging account" required error={errors.agingAccount}>
            <SearchableSelect
              value={pickedAgingId}
              onChange={(value) => {
                setAgingAccountId(value)
                clearError('agingAccount')
              }}
              options={agingOptions}
              placeholder="Select aging account…"
              ariaLabel="Aging account"
            />
          </Field>
        )}

        <Field label="Amount" required error={errors.amount}>
          <input
            type="number"
            step="0.01"
            min="0"
            readOnly={moneyLocked}
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value)
              clearError('amount')
            }}
            placeholder="0.00"
            className={inputClass}
          />
        </Field>

        {moneyLocked && (
          <p className="text-xs text-gray-500">
            This receipt acknowledges another branch&apos;s cash turnover, so its credit entry and
            amount are fixed.
          </p>
        )}

        {receipt && (
          <EditReceiptFields
            reason={editReason}
            onReasonChange={setEditReason}
            ownerEdit={ownerEdit}
            financialChange={financialChange}
          />
        )}

        {saveError && (
          <div className="rounded border border-red-200 bg-red-50 p-2 text-xs text-red-700">
            {saveError}
          </div>
        )}
        <div className="flex justify-end gap-2 border-t border-gray-100 pt-3">
          {edit && (
            <button
              type="button"
              onClick={edit.onCancel}
              disabled={saving}
              className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-purple-700 px-4 py-2 text-sm font-semibold text-white hover:bg-purple-800 disabled:opacity-50"
          >
            {saving ? 'Saving…' : edit ? 'Save' : 'Save receipt'}
          </button>
        </div>
      </form>
    </div>
  )
}
