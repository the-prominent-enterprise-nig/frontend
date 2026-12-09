'use client'

import { MANILA_TZ } from '@/src/libs/format/manila-date'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery, useQueryClient } from '@tanstack/react-query'
// ChevronDown — used by the Customer Profile toggle, commented out (Nov UAT).
import { ArrowLeft, /* ChevronDown, */ Loader2, UserPlus } from 'lucide-react'
import {
  CreateCreditApplicationFormSchema,
  type CreateCreditApplicationFormValues,
} from '@/src/schema/credit/applications'
import { posCustomersApi } from '@/src/libs/api/pos-customers'
import { useMe } from '@/src/hooks/useMe'
import { hasPermission } from '@/src/hooks/usePermission'
import { POS_PERMISSIONS } from '@/src/libs/guards/pos-permissions'
import { useCreateCreditApplication } from '../_hooks/useCreateCreditApplication'
import { ApplicantSearchCombobox } from './ApplicantSearchCombobox'
import { ApplicantContactFields } from './ApplicantContactFields'
import { CharacterReferenceFields } from './CharacterReferenceFields'
import { RelatedPeopleFields, sameCoMakerRelation } from './RelatedPeopleFields'
import { PaperRecordFields } from './PaperRecordFields'
import {
  CreditApplicationItemFields,
  type InitialCreditApplicationItem,
} from './CreditApplicationItemFields'
import { CreditApplicationFinancingFields } from './CreditApplicationFinancingFields'
import { getApplicantCustomer } from '../_actions/search-applicants'
import type { Customer } from '@/src/schema/crm/types'

type Props = {
  /** Sent as branchId when set (a branch-locked actor). Left unsent
   * otherwise — the backend defaults to the enterprise's main branch. Not
   * a usage restriction, just which branch the application is recorded
   * against for audit purposes (see CreditApplicationService.create()). */
  sessionBranchId?: string | null
  /** Pre-selects the applicant, skipping the search step — set when this
   * page is reached from a specific customer's CRM profile ("Apply for
   * Credit"), which already knows who's applying. The field stays editable:
   * this is a shortcut, not a lock. */
  initialApplicantCustomerId?: string
  /** What to show in the applicant box for a pre-selected applicant, since
   * the combobox has no search result to take a label from yet. */
  initialApplicantLabel?: string
}

const fieldClass =
  'w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none focus:border-prominent-purple-500 focus:ring-1 focus:ring-prominent-purple-500'

/**
 * The Customer Profile boxes that mirror one customer column: the column the
 * change is PATCHed to, the form field, and what that box holds for a given
 * customer. One list drives both filling the boxes and working out what the
 * user changed, so the two cannot drift apart. The address is not in it: it
 * is kept on the application and never written back to the customer.
 */
const PROFILE_BOXES = [
  { key: 'phone', field: 'applicantPhone', read: (c: Customer) => c.phone ?? '' },
  { key: 'email', field: 'applicantEmail', read: (c: Customer) => c.email ?? '' },
  { key: 'firstName', field: 'applicantFirstName', read: (c: Customer) => c.firstName ?? '' },
  { key: 'middleName', field: 'applicantMiddleName', read: (c: Customer) => c.middleName ?? '' },
  { key: 'lastName', field: 'applicantLastName', read: (c: Customer) => c.lastName ?? '' },
  { key: 'altPhone', field: 'applicantAltPhone', read: (c: Customer) => c.altPhone ?? '' },
  {
    key: 'birthday',
    field: 'applicantBirthday',
    read: (c: Customer) => (c.birthday ? c.birthday.slice(0, 10) : ''),
  },
  { key: 'civilStatus', field: 'applicantCivilStatus', read: (c: Customer) => c.civilStatus ?? '' },
  { key: 'gender', field: 'applicantGender', read: (c: Customer) => c.gender ?? '' },
  {
    key: 'facebookName',
    field: 'applicantFacebookName',
    read: (c: Customer) => c.facebookName ?? '',
  },
  { key: 'companyName', field: 'applicantEmployer', read: (c: Customer) => c.companyName ?? '' },
  {
    key: 'customerType',
    field: 'applicantCustomerType',
    read: (c: Customer) => c.customerType ?? '',
  },
] as const

type ProfileField =
  | (typeof PROFILE_BOXES)[number]['field']
  | 'applicantAddress'
  | 'applicantBarangayCode'

/** Everything the Customer Profile block shows for a customer, by form field. */
function readProfile(c: Customer): Record<ProfileField, string> {
  const values = {
    applicantAddress: c.address ?? '',
    applicantBarangayCode: c.barangayCode ?? '',
  } as Record<ProfileField, string>
  for (const box of PROFILE_BOXES) values[box.field] = box.read(c)
  return values
}

export default function NewCreditApplicationForm({
  sessionBranchId,
  initialApplicantCustomerId,
  initialApplicantLabel,
}: Props) {
  // 2026-09-18 — was a modal rendered inside the queue page; now its own
  // route, so the form owns the submit + navigation rather than being handed
  // an onSubmit/onClose pair by the list.
  const { createApplication, isCreating } = useCreateCreditApplication()
  const router = useRouter()
  const {
    control,
    handleSubmit,
    watch,
    setValue,
    trigger,
    getValues,
    reset,
    formState: { errors },
  } = useForm<CreateCreditApplicationFormValues>({
    resolver: zodResolver(CreateCreditApplicationFormSchema),
    defaultValues: {
      branchId: sessionBranchId ?? undefined,
      applicantCustomerId: initialApplicantCustomerId ?? undefined,
      items: [{ itemId: '' }],
      // One row to start; more are added as needed, up to three. Three empty
      // boxes up front read as three things left undone, and most
      // applications will not carry three. An untouched row is stripped on
      // submit, so the default costs nothing.
      references: [{ name: '', relationship: '', mobileNumber: '' }],
      // Same reasoning as the references above — one row, added as needed,
      // up to one of each role.
      relatedPeople: [
        {
          // The row that is there from the start is the co-maker — the one this
          // section exists for. The others are added as needed.
          role: 'co_maker',
          firstName: '',
          lastName: '',
          mobileNumber: '',
          relationship: '',
          coMakerId: '',
        },
      ],
    },
  })

  const applicantCustomerId = watch('applicantCustomerId')

  // "+ New customer" leaves this page for the canonical CRM create form
  // and comes back via returnTo. This form's state is plain React state, so
  // — exactly like checkout's cart — it has to be stashed first or a
  // half-filled application is silently lost on the detour. Read-and-delete
  // on the way back, the same shape as the pos_resumed_cart handoff.
  const DRAFT_KEY = 'credit_application_draft'

  // The item combobox shows a label, not an id, and reads its initialLabel
  // only once at mount — so restoring a draft into an already-mounted row
  // left the picker blank even though the itemId was back in form state.
  // Handing the restored rows to CreditApplicationItemFields and changing
  // its key remounts it with the labels in place.
  const [restoredItems, setRestoredItems] = useState<InitialCreditApplicationItem[] | null>(null)

  useEffect(() => {
    const raw = localStorage.getItem(DRAFT_KEY)
    if (!raw) return
    localStorage.removeItem(DRAFT_KEY)
    try {
      const draft = JSON.parse(raw) as Partial<CreateCreditApplicationFormValues>
      reset({
        // Defaults first: reset() replaces every value, and checkout seeds
        // only the customer and the installment lines — without this a
        // partial seed would blank branchId, which a full round-trip draft
        // happens to carry but a seed does not.
        branchId: sessionBranchId ?? undefined,
        items: [{ itemId: '' }],
        references: [{ name: '', relationship: '', mobileNumber: '' }],
        relatedPeople: [
          // The row that is there from the start is the co-maker — the one
          // this section exists for. The others are added as needed.
          {
            role: 'co_maker',
            firstName: '',
            lastName: '',
            mobileNumber: '',
            relationship: '',
            coMakerId: '',
          },
        ],
        ...draft,
        // The customer just created wins over whatever the draft had —
        // that's the whole point of the trip.
        applicantCustomerId: initialApplicantCustomerId ?? draft.applicantCustomerId ?? '',
      } as CreateCreditApplicationFormValues)
      const rows = (draft.items ?? [])
        .filter((i) => i.itemId)
        .map((i) => ({
          itemId: i.itemId,
          itemLabel: i.itemLabel ?? '',
          itemMeta: {
            sellingPrice: i.estimatedPrice ?? null,
            modelNumber: null,
          },
        }))
      if (rows.length) setRestoredItems(rows)
    } catch {
      // A corrupt draft shouldn't block the form; fall through to a blank one.
    }
    // Once, on mount, before anything else can touch the fields.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function goToCreateCustomer() {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(getValues()))
    router.push('/pos/customers/new?returnTo=/pos/credit-applications/new')
  }

  const queryClient = useQueryClient()
  const applicantQuery = useQuery({
    queryKey: ['credit-application-applicant-detail', applicantCustomerId],
    queryFn: () => getApplicantCustomer(applicantCustomerId),
    enabled: !!applicantCustomerId,
    // Always the customer's record as it is NOW, never a remembered copy. The
    // app-wide default keeps a query fresh for 1 minute and for 5 minutes
    // after the page is left, and a customer edited in CRM in between was
    // filled in from that old copy (the refetch that followed never reached
    // the boxes). So: no remembered copy once this form closes (gcTime 0),
    // a read on every open (refetchOnMount), and a read whenever the tab is
    // returned to (refetchOnWindowFocus) — the usual way a CRM edit happens
    // while this form sits open in another tab.
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  })
  const coMakers = applicantQuery.data?.data?.coMakers ?? []
  // Editing a customer's record is the Business Owner's alone
  // (CRM_OWNER_ONLY_EDITS). Everyone else sees the saved profile and saved
  // co-makers read-only here, and can still add a new co-maker.
  const { data: me } = useMe()
  const canEditCustomer = !!me && hasPermission(me, POS_PERMISSIONS.CUSTOMERS_UPDATE)
  const applicant = applicantQuery.data?.data

  // Skips the first run so restoring a stashed draft (or arriving with a
  // pre-selected applicant) isn't immediately undone by the clear below —
  // that effect is about *changing* applicant, not about initial load.
  const applicantSettled = useRef(false)

  useEffect(() => {
    if (!applicantSettled.current) {
      applicantSettled.current = true
      return
    }
    // A co-maker belongs to the customer it was saved under, so a new
    // applicant invalidates whichever row referenced one. The row's typed
    // values go too: they described the previous applicant's guarantor.
    setValue('coMakerId', '')
    const people = getValues('relatedPeople') ?? []
    people.forEach((person, index) => {
      if (person?.role !== 'co_maker') return
      setValue(`relatedPeople.${index}.firstName`, '')
      setValue(`relatedPeople.${index}.lastName`, '')
      setValue(`relatedPeople.${index}.mobileNumber`, '')
      setValue(`relatedPeople.${index}.relationship`, '')
    })
  }, [applicantCustomerId, setValue, getValues])

  // What the Customer Profile boxes were last filled with, and for whom. Two
  // jobs: telling a box the user typed in from one that still holds what we
  // put there (so newer data can replace the second kind only), and telling
  // submit which boxes the user actually changed.
  const seeded = useRef<{ id: string; values: Record<ProfileField, string> } | null>(null)

  useEffect(() => {
    if (!applicant) return
    // Scenario 64 item 27 — "prefill for returning customers, then confirm
    // or edit". These all came back on this same query long before they were
    // rendered; seeding them is what makes the block a confirmation step
    // rather than a second data-entry form.
    const next = readProfile(applicant)
    const prev = seeded.current
    const fields = Object.keys(next) as ProfileField[]
    if (!prev || prev.id !== applicant.id) {
      // A different customer (or the first load): fill every box.
      for (const field of fields) setValue(field, next[field])
    } else {
      // The same customer, newer data — the record was edited elsewhere (CRM)
      // while this form was open, or the first copy came from the browser's
      // memory. Move only what changed on the server, and only boxes the user
      // has not typed in, so a refetch never stomps what they are entering.
      for (const field of fields) {
        if (next[field] === prev.values[field]) continue
        // The address picker rewrites its own value as it loads (it splits and
        // recomposes the string), so a box holding it can never be compared
        // with what we seeded. The address is taken from the record whenever
        // the record's own address changed.
        const isAddress = field === 'applicantAddress' || field === 'applicantBarangayCode'
        if (isAddress || (getValues(field) ?? '') === prev.values[field]) {
          setValue(field, next[field])
        }
      }
    }
    seeded.current = { id: applicant.id, values: next }
    // `applicant` keeps its identity while the data is unchanged, so this
    // runs on a different customer or on genuinely different data — not on
    // every background refetch.
  }, [applicant, setValue, getValues])

  // Nov UAT — the Customer Profile is no longer collapsible: it is always
  // shown, since the profile is confirmed with the applicant at the counter.
  // The collapse behaviour is kept below, commented out, in case it returns.
  //
  // Collapsed by default. The profile is prefilled from the customer, so
  // what it needs is a glance and a nod — twelve boxes open by default made
  // the page look like twelve questions before the application itself began.
  // It opens on its own when something in it is actually missing (below).
  // const [profileOpen, setProfileOpen] = useState(false)
  const [serverError, setServerError] = useState<string | undefined>(undefined)
  const [isOrchestrating, setIsOrchestrating] = useState(false)

  // What the collapsed row says, so it can be checked without opening it.
  const profileSummary = applicant
    ? [
        applicant.phone,
        applicant.civilStatus,
        applicant.gender,
        applicant.birthday
          ? new Date(applicant.birthday).toLocaleDateString('en-PH', { timeZone: MANILA_TZ })
          : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : ''

  // The fields the credit decision leans on. A returning customer captured
  // before they existed has none of them, and nothing would ever prompt for
  // them — so the header names what's missing.
  const profileGaps = applicant
    ? [
        !applicant.phone && 'mobile',
        !applicant.civilStatus && 'civil status',
        !applicant.gender && 'gender',
        !applicant.birthday && 'birthdate',
        !applicant.address && 'address',
      ].filter(Boolean as unknown as (v: unknown) => v is string)
    : []

  // Nov UAT — not collapsible any more (see profileOpen above).
  // useEffect(() => {
  //   if (profileGaps.length > 0) setProfileOpen(true)
  //   // Only when a different customer resolves — not on every refetch, which
  //   // would re-open a block the user had just closed.
  //   // eslint-disable-next-line react-hooks/exhaustive-deps
  // }, [applicant?.id])

  async function handleFormSubmit(data: CreateCreditApplicationFormValues) {
    setServerError(undefined)
    setIsOrchestrating(true)
    try {
      // Applicant contact: only persisted if actually changed, straight to
      // the customer's real record — independent of whether the credit
      // application below ends up saving successfully.
      if (applicant && canEditCustomer) {
        // Scenario 64 item 27 — the whole CUSTOMER PROFILE block is diffed,
        // not just phone and email. Each entry is [what the form holds, what
        // the customer record holds]; only a genuine change is sent, so an
        // application raised without touching the block issues no PATCH at
        // all.
        //
        // The ADDRESS is deliberately not in this list (client, 2026-10-15):
        // an address changed on an application is recorded on the
        // application alone and never reaches the customer's record. It goes
        // up with the application itself (create-application.ts).
        const profilePatch: Record<string, unknown> = {}
        // A box counts as changed only if it differs from the record AND from
        // what it was filled with: a box still holding an older copy of the
        // record (the customer was edited elsewhere since) is not something
        // the user entered, and sending it would put the old value back over
        // the newer edit.
        const filledWith = seeded.current?.id === applicant.id ? seeded.current.values : null
        for (const box of PROFILE_BOXES) {
          const next = data[box.field] || ''
          if (next === box.read(applicant)) continue
          if (filledWith && next === filledWith[box.field]) continue
          profilePatch[box.key] = next || undefined
        }

        if (Object.keys(profilePatch).length > 0) {
          // `name` is the single display column every other screen reads, so
          // it has to be rebuilt whenever a name part changes — leaving it
          // stale would have the customer listed under their old name while
          // the application showed the new one. Not for an institution: it is
          // named by its company, and these boxes hold a contact person.
          if (
            (data.applicantCustomerType || applicant.customerType) !== 'business' &&
            ('firstName' in profilePatch ||
              'middleName' in profilePatch ||
              'lastName' in profilePatch)
          ) {
            profilePatch.name =
              [data.applicantFirstName, data.applicantLastName]
                .map((v) => (v ?? '').trim())
                .filter(Boolean)
                .join(' ') || applicant.name
          }
          // Birthday is a Date on the API, a 'YYYY-MM-DD' string in the form.
          if (typeof profilePatch.birthday === 'string') {
            profilePatch.birthday = new Date(profilePatch.birthday)
          }

          const contactRes = await posCustomersApi.update(
            data.applicantCustomerId,
            profilePatch as Parameters<typeof posCustomersApi.update>[1]
          )
          if (!contactRes.success) {
            setServerError(contactRes.error ?? "Failed to update the applicant's profile")
            return
          }
          // The diff above reads this query's cache, so without refreshing it
          // a retry would re-send an identical patch — same reason the
          // co-maker paths below invalidate.
          await queryClient.invalidateQueries({
            queryKey: ['credit-application-applicant-detail', data.applicantCustomerId],
          })
        }
      }

      // Scenario 64 item 27 — the co-maker is a Related People row now, not
      // its own section, and the row works exactly like the others: pick
      // "Co-maker" under Relationship and type the person in. There is no
      // picker of saved co-makers, so this resolves the row by matching what
      // was typed against what the customer already has.
      //
      // The row is NOT sent in relatedPeople[] — the backend enum holds
      // spouse/father/mother only, and a co-maker has to stay a CoMaker
      // record because promissory notes and the checkout gate reference it.
      const coMakerRow = (data.relatedPeople ?? []).find((p) => p?.role === 'co_maker')
      // The picker records which record the row came from, so a co-maker
      // chosen from the list is reused exactly — no name matching, and no
      // chance of a near-duplicate from a corrected spelling.
      let resolvedCoMakerId: string | undefined = coMakerRow?.coMakerId || undefined

      if (coMakerRow && !resolvedCoMakerId) {
        // CoMaker stores one name column — join the captured first/last.
        const newName = [coMakerRow.firstName, coMakerRow.lastName]
          .map((v) => (v ?? '').trim())
          .filter(Boolean)
          .join(' ')
        const newRelationship = (coMakerRow.relationship ?? '').trim()
        const newContact = (coMakerRow.mobileNumber ?? '').trim()

        // Reuse an identical co-maker instead of adding a second one. This
        // is what replaces the old picker: name + relationship is how the
        // same person is recognised. addCoMaker commits before the
        // application is created, so if the application then fails
        // validation the co-maker is already on the customer's profile —
        // and every retry used to append another copy, walking towards the
        // hard cap of 5. There is deliberately no rollback: CoMaker has no
        // delete endpoint, and CreditApplication.coMakerId is SET NULL, so
        // deleting one would silently detach it from other applications.
        // Relations compared as parsed, not raw: a co-maker saved under the
        // old "Co-maker — Parent" convention is the same person as one typed
        // as "Parent" now, and comparing the raw strings added a duplicate.
        const existing = coMakers.find(
          (cm) =>
            cm.name.trim().toLowerCase() === newName.toLowerCase() &&
            sameCoMakerRelation(cm.relationship, newRelationship)
        )

        if (existing) {
          resolvedCoMakerId = existing.id
          // Same person, new number. Without this the match above would
          // silently discard a correction — the whole point of retyping a
          // co-maker whose number has changed.
          if (newContact && newContact !== existing.contactNumber && !canEditCustomer) {
            setServerError(
              `${existing.name} is already on file with a different mobile number. Pick them from the list, or ask the Business Owner to change the number.`
            )
            return
          }
          if (newContact && newContact !== existing.contactNumber) {
            const updateRes = await posCustomersApi.updateCoMaker(
              data.applicantCustomerId,
              existing.id,
              { contactNumber: newContact }
            )
            if (!updateRes.success) {
              setServerError(updateRes.error ?? 'Failed to update the co-maker')
              return
            }
            await queryClient.invalidateQueries({
              queryKey: ['credit-application-applicant-detail', data.applicantCustomerId],
            })
          }
        } else if (newName) {
          const addRes = await posCustomersApi.addCoMaker(data.applicantCustomerId, {
            name: newName,
            relationship: newRelationship,
            contactNumber: newContact,
          })
          if (!addRes.success || !addRes.data) {
            setServerError(addRes.error ?? 'Failed to add the co-maker')
            return
          }
          resolvedCoMakerId = addRes.data.id
          // The dedupe above reads `coMakers` out of this query's cache, so
          // without refreshing it a retry cannot see what this call just
          // created and adds another copy — which is how a customer reached
          // the hard cap of 5 identical co-makers in testing (2026-09-28).
          // The cap then withholds adding one entirely, so the form becomes
          // unusable for that applicant.
          await queryClient.invalidateQueries({
            queryKey: ['credit-application-applicant-detail', data.applicantCustomerId],
          })
        }
      } else if (coMakerRow && resolvedCoMakerId) {
        // Picked from the list, then edited in the row. Name, relationship
        // and number are all diffed, so a misspelling captured on an earlier
        // application can be corrected here rather than being stuck on the
        // record forever.
        const selected = coMakers.find((cm) => cm.id === resolvedCoMakerId)
        const joinedName = [coMakerRow.firstName, coMakerRow.lastName]
          .map((v) => (v ?? '').trim())
          .filter(Boolean)
          .join(' ')
        // The relationship counts as a change too — leaving it out meant a
        // corrected relationship on its own was silently never saved.
        const changed =
          !!selected &&
          (joinedName !== selected.name ||
            (coMakerRow.mobileNumber || '') !== selected.contactNumber ||
            !sameCoMakerRelation(selected.relationship, coMakerRow.relationship ?? ''))
        if (changed && canEditCustomer) {
          const updateRes = await posCustomersApi.updateCoMaker(
            data.applicantCustomerId,
            resolvedCoMakerId,
            {
              name: joinedName || undefined,
              relationship: coMakerRow.relationship || undefined,
              contactNumber: coMakerRow.mobileNumber || undefined,
            }
          )
          if (!updateRes.success) {
            setServerError(updateRes.error ?? 'Failed to update the co-maker')
            return
          }
          await queryClient.invalidateQueries({
            queryKey: ['credit-application-applicant-detail', data.applicantCustomerId],
          })
        }
      }

      // createApplication navigates to the new application's detail page on
      // success (see useCreateCreditApplication) — nothing to close now that
      // this is a route rather than an overlay.
      const result = await createApplication({
        ...data,
        coMakerId: resolvedCoMakerId,
        // The co-maker row has done its job by here — it resolved to
        // coMakerId above. Sending it on would fail the DTO, whose
        // RelatedPersonRole enum has no co_maker member, and would store the
        // guarantor twice under two different shapes.
        relatedPeople: (data.relatedPeople ?? []).filter((p) => p?.role !== 'co_maker'),
        // Same empty-string-select → undefined normalization as coMakerId
        // above — the backend's @IsUUID() rejects '' outright, and
        // @IsOptional() only skips undefined/null, not an empty string.
        priceUseTypeId: data.priceUseTypeId || undefined,
        financingTermId: data.financingTermId || undefined,
        // '' would otherwise coerce to 0 via the DTO's @Type(() => Number),
        // not "no down payment given".
        downPayment: data.downPayment || undefined,
        // Docket NIG #105 — only while the box is offered: a monthly typed
        // before the Price Use or the override changed must not ride along.
        manualMonthlyInstallment: data.typedMonthlyOffered
          ? data.manualMonthlyInstallment
          : undefined,
        // Form-only: it exists so the schema can check the down payment
        // against the resolved total. The DTO whitelist would drop it
        // anyway, but sending a field the API never declares is noise.
        resolvedItemTotal: undefined,
        downPaymentFixed: undefined,
        typedMonthlyOffered: undefined,
        termMonths: undefined,
      })
      if (!result.success) {
        setServerError(result.message)
      }
    } finally {
      setIsOrchestrating(false)
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 md:px-6 lg:px-8">
      <Link
        href="/pos/credit-applications"
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-zinc-500 hover:text-zinc-800"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to credit applications
      </Link>

      <div className="rounded-2xl border border-zinc-200 bg-white shadow-sm">
        <div className="border-b border-zinc-200 px-6 py-4">
          <h1 className="text-lg font-semibold text-zinc-900">New Credit Application</h1>
          <p className="mt-0.5 text-sm text-zinc-500">
            Saved as a draft — attach documents, then submit to approve it.
          </p>
        </div>

        <form onSubmit={handleSubmit(handleFormSubmit)} noValidate>
          {/* Separated rather than evenly spaced: the blocks are distinct
              steps — who is applying, who vouches for them, what they are
              buying, what the paper says — and at one flat gap they read as
              one long column of boxes. */}
          <div className="divide-y divide-zinc-100 px-6 [&>*]:py-5">
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="block text-sm font-medium text-zinc-700">
                  Applicant <span className="text-red-500">*</span>
                </label>
                {/* A walk-in with no profile can't be searched for. Sends
                    the cashier to the CRM create form and back, rather than
                    adding a second place customers get created. */}
                <button
                  type="button"
                  onClick={goToCreateCustomer}
                  className="flex items-center gap-1 text-xs font-medium text-prominent-purple-700 hover:underline"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  New customer
                </button>
              </div>
              <Controller
                name="applicantCustomerId"
                control={control}
                render={({ field }) => (
                  <ApplicantSearchCombobox
                    value={field.value ?? ''}
                    onChange={field.onChange}
                    error={errors.applicantCustomerId?.message}
                    initialLabel={initialApplicantLabel}
                  />
                )}
              />
            </div>

            {applicantCustomerId && (
              <div className="rounded-lg border border-zinc-200">
                {/* Nov UAT — a plain header, not a toggle. The collapsible
                    version was:
                <button
                  type="button"
                  onClick={() => setProfileOpen((open) => !open)}
                  aria-expanded={profileOpen}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
                > */}
                <div
                  data-testid="customer-profile-header"
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
                >
                  <div className="min-w-0">
                    <span className="text-sm font-medium text-zinc-700">Customer Profile</span>
                    <p className="mt-0.5 truncate text-xs text-zinc-500">
                      {profileGaps.length > 0
                        ? `Missing ${profileGaps.join(', ')} — confirm or add`
                        : profileSummary || 'Confirm or correct while the applicant is here'}
                    </p>
                  </div>
                  {/* <ChevronDown
                    className={`h-4 w-4 shrink-0 text-zinc-400 transition-transform ${
                      profileOpen ? 'rotate-180' : ''
                    }`}
                  /> */}
                </div>
                {/* </button> */}
                {/* {profileOpen && ( */}
                <div className="border-t border-zinc-200 p-4">
                  <p className="mb-3 text-xs text-ink-muted">
                    {canEditCustomer
                      ? 'Changes save back to the customer\u2019s record, not to this application.'
                      : 'From the customer\u2019s record. Only the Business Owner can change it; the address is kept on this application.'}
                  </p>
                  <ApplicantContactFields
                    control={control}
                    setValue={setValue}
                    errors={errors}
                    customerType={watch('applicantCustomerType')}
                    homeAddress={applicant?.homeAddress}
                    homeBarangayCode={applicant?.homeBarangayCode}
                    readOnly={!canEditCustomer}
                  />
                </div>
                {/* )} */}
              </div>
            )}

            <RelatedPeopleFields
              control={control}
              setValue={setValue}
              errors={errors}
              coMakers={coMakers}
              lockPickedCoMaker={!canEditCustomer}
            />

            <CharacterReferenceFields control={control} errors={errors} />

            <CreditApplicationItemFields
              key={restoredItems ? 'restored' : 'fresh'}
              control={control}
              setValue={setValue}
              errors={errors}
              initialItems={restoredItems ?? undefined}
              // The till that sells it is this branch's, so these are the
              // units worth offering.
              unitBranchId={sessionBranchId}
            />

            <CreditApplicationFinancingFields
              control={control}
              setValue={setValue}
              trigger={trigger}
              errors={errors}
              branchId={sessionBranchId}
              required
            />

            <PaperRecordFields control={control} errors={errors} />

            <div>
              <label className="mb-1 block text-sm font-medium text-zinc-700">
                Notes (optional)
              </label>
              <Controller
                name="itemDescription"
                control={control}
                render={({ field }) => (
                  <textarea
                    {...field}
                    value={field.value ?? ''}
                    rows={2}
                    placeholder="e.g. with installation, specific color preference"
                    className={fieldClass}
                  />
                )}
              />
            </div>

            {serverError && <p className="text-sm text-red-600">{serverError}</p>}
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-zinc-200 px-6 py-4">
            <Link
              href="/pos/credit-applications"
              className="rounded-lg px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={isCreating || isOrchestrating}
              className="flex items-center gap-2 rounded-lg bg-prominent-purple-700 px-4 py-2 text-sm font-medium text-white hover:bg-prominent-purple-800 disabled:opacity-60"
            >
              {(isCreating || isOrchestrating) && <Loader2 className="h-4 w-4 animate-spin" />}
              {isCreating || isOrchestrating ? 'Submitting…' : 'Submit Application'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
