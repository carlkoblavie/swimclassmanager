import { Form, Link } from '@adonisjs/inertia/react'
import {
  Badge,
  Box,
  Button,
  Card,
  Checkbox,
  Container,
  Divider,
  Drawer,
  Group,
  ActionIcon,
  Indicator,
  Menu,
  Modal,
  NativeSelect,
  NumberInput,
  Select,
  SegmentedControl,
  SimpleGrid,
  Stack,
  ScrollArea,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import {
  IconChevronRight,
  IconDots,
  IconSearch,
  IconUpload,
  IconArrowBackUp,
  IconPencil,
  IconUserMinus,
  IconUserPlus,
} from '@tabler/icons-react'
import { useMemo, useState } from 'react'
import type { Data } from '@generated/data'
import type { InertiaProps } from '~/types'
import { useCan } from '~/utils/permissions'

type PageProps = InertiaProps<{
  signups: Data.Signup[]
  planGroups: PlanGroup[]
  registrationOpen: boolean
  planCycle: PlanCycle | null
  openSignupId: number | null
}>

type PlanCycle = { swimYearId: number; termId: number; name: string }

type Signup = Data.Signup
type Learner = Signup['learners'][number]
type BillingStatus = Signup['billing']['status']
type Audience = 'ward' | 'adult' | 'compete'

type SignupRow = {
  signup: Signup
  learner: Learner | null
}

const ALL = 'all'

const STATUS_OPTIONS = [
  { value: ALL, label: 'All statuses' },
  { value: 'open', label: 'Awaiting review' },
  { value: 'pending_invoice', label: 'Invoice pending' },
  { value: 'invoice_sent', label: 'Invoice sent' },
  { value: 'paid', label: 'Paid' },
  { value: 'part_paid', label: 'Part paid' },
  { value: 'closed', label: 'Closed' },
]

function statusMeta(status: BillingStatus): { color: string; label: string } {
  switch (status) {
    case 'paid':
      return { color: 'green', label: 'Paid' }
    case 'part_paid':
      return { color: 'yellow', label: 'Part paid' }
    case 'invoice_sent':
      return { color: 'blue', label: 'Invoice sent' }
    case 'pending_invoice':
      return { color: 'orange', label: 'Invoice pending' }
    case 'closed':
      return { color: 'gray', label: 'Closed' }
    default:
      return { color: 'grape', label: 'Awaiting review' }
  }
}

function roleColor(audience: Audience): string {
  if (audience === 'adult') {
    return 'teal'
  }
  if (audience === 'compete') {
    return 'grape'
  }
  return 'indigo'
}

function signupReference(signup: Signup): string {
  return `SU-${String(signup.id).padStart(4, '0')}`
}

function hasMedicalFlag(learner: Learner | null): boolean {
  const info = learner?.medicalInfo?.trim().toLowerCase()
  return Boolean(info) && info !== 'none' && info !== 'n/a' && info !== '—'
}

/**
 * Public sign-ups arrive with the registrant role tucked into the contact name
 * ("Joe Turner (Guardian)") and the programme details serialised into the free-text
 * message. Split those out so the table can show a clean name, a role badge, and the
 * right programme / level / term / total columns even before an invoice exists.
 */
function splitContact(contactName: string): { name: string; role: string | null } {
  const match = contactName.match(/^\s*(.+?)\s*\(([^)]+)\)\s*$/)
  if (match) {
    return { name: match[1].trim(), role: match[2].trim() }
  }
  return { name: contactName.trim(), role: null }
}

function parseMessage(message: string | null) {
  const grab = (pattern: RegExp): string | null => {
    if (!message) {
      return null
    }
    const match = message.match(pattern)
    return match ? match[1].trim() : null
  }

  return {
    program: grab(/program\s*:\s*(.+)/i),
    level: grab(/level\s*:\s*(.+)/i),
    terms: grab(/terms?\s*:\s*(\d+)/i),
    total: grab(/estimated checkout total\s*:\s*(.+)/i) ?? grab(/fee per learner[^:]*:\s*(.+)/i),
  }
}

type ParsedMessage = ReturnType<typeof parseMessage>

function audienceFor(signup: Signup, role: string | null, parsed: ParsedMessage): Audience {
  const label = (role ?? '').toLowerCase()
  const program = (parsed.program ?? '').toLowerCase()

  if (
    program.includes('compete') ||
    program.includes('squad') ||
    label.includes('compete') ||
    label.includes('applicant') ||
    label.includes('squad')
  ) {
    return 'compete'
  }

  // Prefer the explicit registrant role captured at sign-up.
  if (signup.registrantRole === 'adult_learner') {
    return 'adult'
  }
  if (signup.registrantRole === 'guardian') {
    return 'ward'
  }

  // Fall back to the legacy "(Role)" convention, then learner age.
  if (label.includes('adult')) {
    return 'adult'
  }
  if (label.includes('guardian') || label.includes('parent') || label.includes('ward')) {
    return 'ward'
  }

  const singleLearner = signup.learners.length === 1 ? signup.learners[0] : null
  if (signup.billing.isEnquiry && !singleLearner) {
    return 'compete'
  }
  if (singleLearner && (singleLearner.age ?? 0) >= 18) {
    return 'adult'
  }
  return 'ward'
}

function audienceDefaultLabel(audience: Audience): string {
  if (audience === 'adult') {
    return 'Adult learner'
  }
  if (audience === 'compete') {
    return 'Compete'
  }
  return 'Guardian'
}

function registrantRoleLabel(role: string | null): string | null {
  if (role === 'guardian') {
    return 'Guardian'
  }
  if (role === 'adult_learner') {
    return 'Adult learner'
  }
  return null
}

/** Uploads without a real date of birth have none yet. */
function ageLabel(age: number | null) {
  return age === null ? 'Age unknown' : `Age ${age}`
}

function relationLabel(relation: string | null | undefined): string | null {
  if (!relation) {
    return null
  }
  const labels: Record<string, string> = {
    mother: 'Mother',
    father: 'Father',
    guardian: 'Guardian',
    grandparent: 'Grandparent',
    sibling: 'Sibling',
    self: 'Self',
  }
  return labels[relation] ?? null
}

// The message field is auto-serialised with the programme/level/fee/terms, which
// the drawer already shows structured above. Strip those lines and keep only any
// genuine free-text note the registrant typed.
function messageNote(message: string | null): string | null {
  if (!message) {
    return null
  }
  const note = message
    .split('\n')
    .filter(
      (line) =>
        !/^\s*(program|level|fee per learner|terms?|estimated checkout total)\s*:/i.test(line)
    )
    .join('\n')
    .trim()
  return note || null
}

type SignupDisplay = {
  contactName: string
  roleLabel: string
  audience: Audience
  parsed: ParsedMessage
}

function deriveDisplay(signup: Signup): SignupDisplay {
  const { name, role } = splitContact(signup.contactName)
  const parsed = parseMessage(signup.message)
  const audience = audienceFor(signup, role, parsed)
  return {
    contactName: name,
    roleLabel: registrantRoleLabel(signup.registrantRole) ?? role ?? audienceDefaultLabel(audience),
    audience,
    parsed,
  }
}

function programAndLevel(learner: Learner | null, parsed: ParsedMessage) {
  const levelName = learner?.purchaseItem?.levelName ?? null
  if (parsed.program) {
    return { program: parsed.program, level: parsed.level }
  }
  if (levelName) {
    return { program: levelName, level: null }
  }
  return { program: learner ? 'Not selected' : 'General enquiry', level: null }
}

function totalLine(signup: Signup, parsed: ParsedMessage) {
  const total = signup.billing.totalAmount?.formatted ?? parsed.total ?? '—'
  const terms = parsed.terms ? `${parsed.terms} term${parsed.terms === '1' ? '' : 's'}` : null
  return { total, sub: terms ?? signup.billing.invoiceReference ?? 'No invoice yet' }
}

function StatusPill({ status }: { status: BillingStatus }) {
  const meta = statusMeta(status)
  return (
    <Badge
      variant="light"
      color={meta.color}
      radius="sm"
      leftSection={
        <Box
          w={7}
          h={7}
          style={{ borderRadius: '50%', background: `var(--mantine-color-${meta.color}-6)` }}
        />
      }
    >
      {meta.label}
    </Badge>
  )
}

function StatCard({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <Card withBorder radius="md" padding="md">
      <Text fw={900} fz={32} lh={1.1} c={color}>
        {value}
      </Text>
      <Text size="xs" tt="uppercase" fw={700} c="dimmed" mt={4} style={{ letterSpacing: 0.4 }}>
        {label}
      </Text>
    </Card>
  )
}

function SegLabel({ text, count }: { text: string; count: number }) {
  return (
    <Group gap={7} wrap="nowrap" justify="center">
      <span>{text}</span>
      <Badge size="sm" variant="light" color="gray" radius="sm">
        {count}
      </Badge>
    </Group>
  )
}

function SignupAction({
  signup,
  intent,
  children,
  variant = 'filled',
  sendReceipt = false,
}: {
  signup: Signup
  intent: 'invoice_sent' | 'email_invoice' | 'mark_paid' | 'close_enquiry' | 'reopen_enquiry'
  children: string
  variant?: 'filled' | 'default'
  sendReceipt?: boolean
}) {
  return (
    <Form route="signups.update" routeParams={{ id: signup.id }} options={{ preserveScroll: true }}>
      {({ processing }) => (
        <>
          <input type="hidden" name="intent" value={intent} />
          {sendReceipt && <input type="hidden" name="sendReceipt" value="1" />}
          <Button type="submit" loading={processing} variant={variant} fullWidth>
            {children}
          </Button>
        </>
      )}
    </Form>
  )
}

function paymentOptions(signup: Signup) {
  return signup.learners
    .filter((learner) => learner.termPayments.some((payment) => payment.balance.raw > 0))
    .map((learner) => ({
      value: String(learner.id),
      label: `${learner.firstName} ${learner.lastName}`,
    }))
}

function DetailField({ label, value }: { label: string; value: string | null }) {
  return (
    <Box
      p="sm"
      style={{
        border: '1px solid var(--mantine-color-gray-3)',
        borderRadius: 8,
      }}
    >
      <Text size="xs" tt="uppercase" fw={800} c="dimmed">
        {label}
      </Text>
      <Text size="sm" fw={600} mt={2}>
        {value?.trim() || '—'}
      </Text>
    </Box>
  )
}

const RELATION_OPTIONS = [
  { value: '', label: 'Not set' },
  { value: 'mother', label: 'Mother' },
  { value: 'father', label: 'Father' },
  { value: 'guardian', label: 'Guardian' },
  { value: 'grandparent', label: 'Grandparent' },
  { value: 'sibling', label: 'Sibling' },
  { value: 'self', label: 'Self' },
]

/** A save that the server refused comes back with an error flash: keep the form open. */
function closeUnlessRefused(onDone: () => void) {
  return (page: { props: Record<string, unknown> }) => {
    const flash = page.props.flash as { error?: string } | undefined
    if (!flash?.error) {
      onDone()
    }
  }
}

function EditFormActions({ processing, onCancel }: { processing: boolean; onCancel: () => void }) {
  return (
    <Group justify="flex-end" gap="sm">
      <Button type="button" variant="default" size="xs" onClick={onCancel}>
        Cancel
      </Button>
      <Button type="submit" size="xs" loading={processing}>
        Save
      </Button>
    </Group>
  )
}

/** Corrects one learner's details in place of their card. */
function LearnerEditForm({ learner, onDone }: { learner: Learner; onDone: () => void }) {
  const unknownBirthDate = learner.age === null
  return (
    <Form
      route="learners.update"
      routeParams={{ id: learner.id }}
      options={{ preserveScroll: true, preserveState: true }}
      onSuccess={closeUnlessRefused(onDone)}
    >
      {({ errors, processing }) => (
        <Stack gap="sm">
          <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
            <TextInput
              name="firstName"
              label="First name"
              defaultValue={learner.firstName}
              error={errors.firstName}
              required
            />
            <TextInput
              name="lastName"
              label="Last name"
              defaultValue={learner.lastName}
              error={errors.lastName}
              required
            />
            <TextInput
              type="date"
              name="dateOfBirth"
              label="Date of birth"
              // A placeholder date shows as blank; leaving it blank keeps it unknown.
              defaultValue={unknownBirthDate ? '' : (learner.dateOfBirth.raw ?? '')}
              description={unknownBirthDate ? 'Not known yet. Leave blank to keep it.' : undefined}
              inputWrapperOrder={['label', 'input', 'description', 'error']}
              error={errors.dateOfBirth}
            />
            <NativeSelect
              name="gender"
              label="Gender"
              defaultValue={learner.gender}
              data={['Male', 'Female']}
              error={errors.gender}
            />
            <NativeSelect
              name="relation"
              label="Relationship"
              defaultValue={learner.relation ?? ''}
              data={RELATION_OPTIONS}
              error={errors.relation}
            />
            <TextInput
              name="nationality"
              label="Nationality"
              defaultValue={learner.nationality}
              error={errors.nationality}
              required
            />
            <TextInput
              name="residentialLocation"
              label="Residential location"
              defaultValue={learner.residentialLocation}
              error={errors.residentialLocation}
              required
            />
            <TextInput
              name="medicalInfo"
              label="Medical information"
              description="Write None if there is nothing to note."
              inputWrapperOrder={['label', 'input', 'description', 'error']}
              defaultValue={learner.medicalInfo}
              error={errors.medicalInfo}
              required
            />
          </SimpleGrid>
          <TextInput
            name="swimmingExperience"
            label="Swimming experience"
            defaultValue={learner.swimmingExperience ?? ''}
            error={errors.swimmingExperience}
          />
          <EditFormActions processing={processing} onCancel={onDone} />
        </Stack>
      )}
    </Form>
  )
}

/** Corrects the parent's contact details, shared by every learner on the sign-up. */
function ContactEditForm({ signup, onDone }: { signup: Signup; onDone: () => void }) {
  return (
    <Form
      route="signups.update_contact"
      routeParams={{ id: signup.id }}
      options={{ preserveScroll: true, preserveState: true }}
      onSuccess={closeUnlessRefused(onDone)}
    >
      {({ errors, processing }) => (
        <Stack gap="sm">
          <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
            <TextInput
              name="contactName"
              label="Name"
              defaultValue={signup.contactName}
              error={errors.contactName}
              required
            />
            <TextInput
              type="email"
              name="contactEmail"
              label="Email"
              defaultValue={signup.contactEmail}
              error={errors.contactEmail}
              required
            />
            <TextInput
              type="tel"
              name="contactPhone"
              label="Phone"
              defaultValue={signup.contactPhone}
              error={errors.contactPhone}
              required
            />
            <TextInput
              type="tel"
              name="whatsapp"
              label="WhatsApp"
              defaultValue={signup.whatsapp ?? ''}
              error={errors.whatsapp}
              required
            />
          </SimpleGrid>
          {signup.learners.length > 1 && (
            <Text size="xs" c="dimmed">
              These details apply to all {signup.learners.length} learners on this sign-up.
            </Text>
          )}
          <EditFormActions processing={processing} onCancel={onDone} />
        </Stack>
      )}
    </Form>
  )
}

type PlanGroup = {
  group: string
  items: { value: string; label: string; levelPublicId: string | null }[]
}

/** The plans as select options, only those on `levelPublicId` when given. */
function planOptions(planGroups: PlanGroup[], levelPublicId?: string | null) {
  return planGroups
    .map((group) => ({
      group: group.group,
      items: group.items
        .filter((item) => !levelPublicId || item.levelPublicId === levelPublicId)
        .map(({ value, label }) => ({ value, label })),
    }))
    .filter((group) => group.items.length > 0)
}

/** One learner's fields in the sign-up form; `n` names them learners[n][field]. */
function NewLearnerFields({
  n,
  position,
  planGroups,
  errors,
  onRemove,
}: {
  n: number
  position: number
  planGroups: PlanGroup[]
  errors: Record<string, string>
  onRemove?: () => void
}) {
  const name = (field: string) => `learners[${n}][${field}]`
  const error = (field: string) => errors[`learners.${n}.${field}`]
  return (
    <Card withBorder radius="md" p="md">
      <Stack gap="sm">
        <Group justify="space-between">
          <Text fw={700}>Learner {position}</Text>
          {onRemove && (
            <Button type="button" variant="subtle" color="red" size="xs" onClick={onRemove}>
              Remove
            </Button>
          )}
        </Group>
        <NativeSelect
          name={name('planPublicId')}
          label="Plan"
          data={[{ value: '', label: 'Choose a plan' }, ...planOptions(planGroups)]}
          error={error('planPublicId') ?? error('levelPublicId')}
          required
        />
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
          <TextInput
            name={name('firstName')}
            label="First name"
            error={error('firstName')}
            required
          />
          <TextInput name={name('lastName')} label="Last name" error={error('lastName')} required />
          <TextInput
            type="date"
            name={name('dateOfBirth')}
            label="Date of birth"
            error={error('dateOfBirth')}
            required
          />
          <NativeSelect
            name={name('gender')}
            label="Gender"
            data={['Male', 'Female']}
            error={error('gender')}
          />
          <NativeSelect
            name={name('relation')}
            label="Relationship"
            data={RELATION_OPTIONS}
            error={error('relation')}
          />
          <TextInput
            name={name('nationality')}
            label="Nationality"
            defaultValue="Ghanaian"
            error={error('nationality')}
            required
          />
          <TextInput
            name={name('residentialLocation')}
            label="Residential location"
            error={error('residentialLocation')}
            required
          />
          <TextInput
            name={name('medicalInfo')}
            label="Medical information"
            description="Write None if there is nothing to note."
            inputWrapperOrder={['label', 'input', 'description', 'error']}
            error={error('medicalInfo')}
            required
          />
        </SimpleGrid>
        <TextInput
          name={name('swimmingExperience')}
          label="Swimming experience"
          error={error('swimmingExperience')}
        />
      </Stack>
    </Card>
  )
}

/** Staff sign a parent and their learners up, as the public website would. */
function RegisterDrawer({
  opened,
  onClose,
  planGroups,
  registrationOpen,
}: {
  opened: boolean
  onClose: () => void
  planGroups: PlanGroup[]
  registrationOpen: boolean
}) {
  // Stable keys for the learner cards, so removing one keeps the others' typing.
  const [learnerKeys, setLearnerKeys] = useState([0])
  const [formKey, setFormKey] = useState(0)

  function close() {
    onClose()
    setLearnerKeys([0])
    setFormKey((key) => key + 1)
  }

  return (
    <Drawer
      opened={opened}
      onClose={close}
      position="right"
      size={560}
      padding="lg"
      title={
        <Title order={2} fz="h3">
          Sign up a learner
        </Title>
      }
      scrollAreaComponent={ScrollArea.Autosize}
    >
      {!registrationOpen || planGroups.length === 0 ? (
        <Text c="dimmed">
          {registrationOpen
            ? 'No plans are available for this school yet. Make plans available in Settings first.'
            : 'No current or upcoming cycle is set up, so there is nothing to sign up for yet.'}
        </Text>
      ) : (
        <Form
          key={formKey}
          route="signups.register"
          options={{ preserveScroll: true, preserveState: true }}
          onSuccess={closeUnlessRefused(close)}
        >
          {({ errors, processing }) => (
            <Stack gap="lg">
              <Text size="sm" c="dimmed">
                This works like the website form: each learner gets a pending enrolment and is added
                to the invoice for their plan.
              </Text>
              <Stack gap="sm">
                <Text fw={700}>Parent or adult learner</Text>
                <NativeSelect
                  name="registrantRole"
                  label="Who is signing up"
                  data={[
                    { value: 'guardian', label: 'A parent or guardian, for their child' },
                    { value: 'adult_learner', label: 'An adult, for themselves' },
                  ]}
                  error={errors.registrantRole}
                />
                <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                  <TextInput name="contactName" label="Name" error={errors.contactName} required />
                  <TextInput
                    type="email"
                    name="contactEmail"
                    label="Email"
                    error={errors.contactEmail}
                    required
                  />
                  <TextInput
                    type="tel"
                    name="contactPhone"
                    label="Phone"
                    error={errors.contactPhone}
                    required
                  />
                  <TextInput
                    type="tel"
                    name="whatsapp"
                    label="WhatsApp"
                    error={errors.whatsapp}
                    required
                  />
                </SimpleGrid>
              </Stack>

              {learnerKeys.map((key, index) => (
                <NewLearnerFields
                  key={key}
                  n={index}
                  position={index + 1}
                  planGroups={planGroups}
                  errors={errors}
                  onRemove={
                    learnerKeys.length > 1
                      ? () => setLearnerKeys((keys) => keys.filter((other) => other !== key))
                      : undefined
                  }
                />
              ))}
              {learnerKeys.length < 10 && (
                <Button
                  type="button"
                  variant="default"
                  onClick={() => setLearnerKeys((keys) => [...keys, Math.max(...keys) + 1])}
                >
                  Add another learner
                </Button>
              )}

              <TextInput name="message" label="Note (optional)" error={errors.message} />

              <Group justify="flex-end" gap="sm">
                <Button type="button" variant="default" onClick={close}>
                  Cancel
                </Button>
                <Button type="submit" loading={processing}>
                  Sign up
                </Button>
              </Group>
            </Stack>
          )}
        </Form>
      )}
    </Drawer>
  )
}

/**
 * Puts learners who have no plan this swim year (such as imported ones) on a plan for the
 * cycle, which bills them on the family's invoice like a website sign-up.
 */
function AddPlanCard({
  signup,
  learners,
  planGroups,
  planCycle,
}: {
  signup: Signup
  learners: Learner[]
  planGroups: PlanGroup[]
  planCycle: PlanCycle
}) {
  return (
    <Card withBorder radius="md" padding="md" data-testid="add-plan-card">
      <Form
        route="signups.add_plans"
        routeParams={{ id: signup.id }}
        options={{ preserveScroll: true, preserveState: true }}
      >
        {({ processing }) => (
          <Stack gap="sm">
            <div>
              <Text fw={800}>Plans for {planCycle.name}</Text>
              <Text size="sm" c="dimmed">
                {learners.length === 1 ? 'This learner has' : 'These learners have'} no plan for{' '}
                {planCycle.name} yet, so nothing is billed for it. Choose a plan to bill{' '}
                {planCycle.name} on its own invoice. Returning learners renew on their level.
              </Text>
            </div>
            {learners.map((learner, index) => {
              // A learner enrolled this swim year is returning: they renew on their level.
              const returning = learner.enrollments.find(
                (enrollment) => enrollment.swimYearId === planCycle.swimYearId
              )
              return (
                <div key={learner.id}>
                  <input type="hidden" name={`learners[${index}][learnerId]`} value={learner.id} />
                  <NativeSelect
                    name={`learners[${index}][planPublicId]`}
                    label={`${learner.firstName} ${learner.lastName}`}
                    description={returning ? `Returning · renews on ${returning.levelName}` : 'New'}
                    data={[
                      { value: '', label: learners.length === 1 ? 'Choose a plan' : 'No plan' },
                      ...planOptions(planGroups, returning?.levelPublicId),
                    ]}
                  />
                </div>
              )
            })}
            <Button type="submit" loading={processing} fullWidth>
              Add to invoice
            </Button>
          </Stack>
        )}
      </Form>
    </Card>
  )
}

/**
 * Confirms offboarding one learner, or withdrawing the whole sign-up (every learner still on
 * it). They come off classes and lessons from today and keep their history. What they still
 * owe stays owed, so it says so.
 */
function OffboardModal({
  target,
  onClose,
}: {
  target: { learner: Learner } | { signup: Signup; learners: Learner[] } | null
  onClose: () => void
}) {
  const learners = target ? ('learner' in target ? [target.learner] : target.learners) : []
  const owed = learners.flatMap((learner) =>
    learner.termPayments
      .filter((payment) => payment.balance.raw > 0)
      .map(
        (payment) => `${payment.balance.formatted} for ${learner.firstName}, ${payment.termName}`
      )
  )
  const single = target && 'learner' in target ? target.learner : null
  return (
    <Modal
      opened={target !== null}
      onClose={onClose}
      title={
        single
          ? `Offboard ${single.firstName} ${single.lastName}?`
          : target
            ? 'Withdraw this sign-up?'
            : ''
      }
      centered
      withinPortal
      zIndex={2000}
    >
      {target && (
        <Form
          route={single ? 'learners.offboard' : 'signups.withdraw'}
          routeParams={{ id: single ? single.id : 'signup' in target ? target.signup.id : 0 }}
          options={{ preserveScroll: true }}
          onSuccess={closeUnlessRefused(onClose)}
        >
          {({ processing, errors }) => (
            <Stack gap="md">
              <Text size="sm">
                {single
                  ? `${single.firstName} comes off their class and every lesson from today.`
                  : `${learners.map((learner) => learner.firstName).join(', ')} come off their classes and every lesson from today, and the sign-up closes.`}{' '}
                Past lessons, attendance, reflections and details are kept, and you can undo it.
              </Text>
              {owed.length > 0 && (
                <Text size="sm" c="red.8" fw={600}>
                  Still owed: {owed.join('; ')}. This stays owed and shows under Finance’s Withdrawn
                  filter.
                </Text>
              )}
              <Textarea
                name="reason"
                label="Reason (optional)"
                placeholder="For example, moved to another school"
                autosize
                minRows={2}
                error={errors.reason}
              />
              <Group justify="flex-end" gap="sm">
                <Button type="button" variant="default" onClick={onClose}>
                  Cancel
                </Button>
                <Button type="submit" color="red" loading={processing}>
                  {single ? 'Offboard' : 'Withdraw sign-up'}
                </Button>
              </Group>
            </Stack>
          )}
        </Form>
      )}
    </Modal>
  )
}

function SignupDrawer({
  signup,
  opened,
  onClose,
  planGroups,
  planCycle,
}: {
  signup: Signup | null
  opened: boolean
  onClose: () => void
  planGroups: PlanGroup[]
  planCycle: PlanCycle | null
}) {
  const primaryLearner = signup?.learners[0]
  const isEnquiry = signup?.billing.isEnquiry ?? false
  const display = signup ? deriveDisplay(signup) : null
  const programme = signup ? programAndLevel(primaryLearner ?? null, display!.parsed) : null
  const totals = signup ? totalLine(signup, display!.parsed) : null
  const [partPaymentOpened, setPartPaymentOpened] = useState(false)
  // Whether recording a payment also emails the parent a receipt.
  const [sendReceipt, setSendReceipt] = useState(true)
  const [paymentLearnerId, setPaymentLearnerId] = useState<string | null>(null)
  const [paymentTermId, setPaymentTermId] = useState<string | null>(null)
  const [paymentAmount, setPaymentAmount] = useState<number | ''>('')
  // Which card is being edited: the contact, or a learner by id.
  const [editing, setEditing] = useState<'contact' | number | null>(null)
  const stopEditing = () => setEditing(null)
  // Whom the offboard dialog is for: a learner by id, or the whole sign-up.
  const [offboardingId, setOffboardingId] = useState<number | 'signup' | null>(null)
  const stayingLearners = signup?.learners.filter((learner) => !learner.offboarded) ?? []
  const [undoingId, setUndoingId] = useState<number | null>(null)
  const undoing = signup?.learners.find((learner) => learner.id === undoingId) ?? null
  // Offboarding takes a learner out of the school, so only administrators can do or undo it.
  const canOffboard = useCan('learner.offboard')
  const planlessLearners =
    planCycle && planGroups.length > 0
      ? (signup?.learners.filter(
          (learner) => !learner.offboarded && !learner.billedTermIds.includes(planCycle.termId)
        ) ?? [])
      : []

  const paymentLearner = signup?.learners.find((learner) => String(learner.id) === paymentLearnerId)
  const paymentEligibleLearners =
    signup?.learners.filter((learner) =>
      learner.termPayments.some((payment) => payment.balance.raw > 0)
    ) ?? []
  const paymentTerms =
    paymentLearner?.termPayments.filter((payment) => payment.balance.raw > 0) ?? []
  const selectedTermPayment = paymentTerms.find(
    (payment) => String(payment.termId) === paymentTermId
  )

  function openPartPayment() {
    if (!signup) {
      return
    }

    const learner =
      paymentEligibleLearners[0] ??
      signup.learners.find((candidate) => candidate.termPayments.length > 0) ??
      signup.learners[0]
    if (!learner) {
      setPartPaymentOpened(true)
      return
    }
    const termPayment =
      learner.termPayments.find((payment) => payment.balance.raw > 0) ?? learner.termPayments[0]
    setPaymentLearnerId(String(learner.id))
    setPaymentTermId(termPayment ? String(termPayment.termId) : null)
    setPaymentAmount('')
    setPartPaymentOpened(true)
  }

  return (
    <>
      <Drawer
        opened={opened}
        onClose={() => {
          setEditing(null)
          onClose()
        }}
        position="right"
        size={520}
        padding="lg"
        title={null}
        scrollAreaComponent={ScrollArea.Autosize}
      >
        {signup && display && (
          <Stack gap="lg">
            <Stack gap={4}>
              <Group gap="xs">
                <StatusPill status={signup.billing.status} />
                {signup.billing.invoiceReference && (
                  <Text size="xs" c="dimmed">
                    {signup.billing.invoiceReference}
                  </Text>
                )}
                <Text size="xs" c="dimmed">
                  {signupReference(signup)}
                </Text>
                {/* Withdrawing a family is destructive, so it waits behind the "More" menu. */}
                {canOffboard && stayingLearners.length > 0 && (
                  <Menu position="bottom-end" withinPortal zIndex={1000}>
                    <Menu.Target>
                      <ActionIcon variant="subtle" color="gray" ml="auto" aria-label="More actions">
                        <IconDots size={18} />
                      </ActionIcon>
                    </Menu.Target>
                    <Menu.Dropdown>
                      <Menu.Item
                        color="red"
                        leftSection={<IconUserMinus size={16} />}
                        onClick={() => setOffboardingId('signup')}
                      >
                        Withdraw sign-up
                      </Menu.Item>
                    </Menu.Dropdown>
                  </Menu>
                )}
              </Group>
              <Title order={2} fz="h3">
                {primaryLearner
                  ? `${primaryLearner.firstName} ${primaryLearner.lastName}`
                  : display.contactName}
              </Title>
              <Text size="sm" c="dimmed">
                Submitted {signup.createdAt.formatted}
                {signup.billing.invoiceSentAt
                  ? ` · invoice sent ${signup.billing.invoiceSentAt.formatted}`
                  : ''}
                {signup.billing.paidAt ? ` · paid ${signup.billing.paidAt.formatted}` : ''}
                {signup.billing.closedAt ? ` · closed ${signup.billing.closedAt.formatted}` : ''}
              </Text>
            </Stack>

            <Card withBorder radius="md" padding="md" bg="aqua.0">
              <Stack gap="sm">
                <Group justify="space-between" align="flex-start">
                  <div>
                    <Text fw={800}>{programme?.program}</Text>
                    <Group gap="xs" mt={4}>
                      {programme?.level && (
                        <Badge variant="light" color="aqua" radius="sm">
                          {programme.level}
                        </Badge>
                      )}
                      <Text size="sm" c="dimmed">
                        {stayingLearners.length}{' '}
                        {stayingLearners.length === 1 ? 'learner' : 'learners'}
                        {display.parsed.terms
                          ? ` · ${display.parsed.terms} term${display.parsed.terms === '1' ? '' : 's'}`
                          : ''}
                      </Text>
                    </Group>
                  </div>
                  <Text fw={800}>{totals?.total}</Text>
                </Group>

                {/* One line per learner billed, with their plan. A learner who withdrew keeps
                    their line: what they owe is still owed. */}
                {signup.billing.items.flatMap((item) => {
                  const learner = signup.learners.find((other) => other.id === item.learnerId)
                  const plan = learner?.purchaseItem?.plan?.name
                  return [
                    <Group key={item.id} justify="space-between" align="flex-start" wrap="nowrap">
                      <div style={{ minWidth: 0 }}>
                        <Text size="sm" fw={600}>
                          {learner ? `${learner.firstName} ${learner.lastName}` : item.levelName}
                        </Text>
                        <Text size="xs" c="dimmed">
                          {[item.levelName, plan, learner?.offboarded ? 'Withdrawn' : null]
                            .filter(Boolean)
                            .join(' · ')}
                        </Text>
                      </div>
                      <Text size="sm" fw={700} style={{ flexShrink: 0 }}>
                        {item.amount.formatted}
                      </Text>
                    </Group>,
                  ]
                })}

                <Divider />
                <Group justify="space-between">
                  <Text fw={800}>{isEnquiry ? 'Estimated total' : 'Invoice total'}</Text>
                  <Text fw={900} size="lg">
                    {totals?.total}
                  </Text>
                </Group>
              </Stack>
            </Card>

            {planCycle && planlessLearners.length > 0 && (
              <AddPlanCard
                key={signup.id}
                signup={signup}
                learners={planlessLearners}
                planGroups={planGroups}
                planCycle={planCycle}
              />
            )}

            {(signup.billing.canMarkInvoiceSent ||
              signup.billing.canMarkPaid ||
              signup.billing.canCloseEnquiry ||
              signup.billing.canReopenEnquiry) && (
              <Card withBorder radius="md" padding="md">
                {signup.billing.canEmailInvoice && (
                  <Stack gap={6} mb="sm">
                    <SignupAction
                      signup={signup}
                      intent="email_invoice"
                      variant={signup.billing.invoiceSentAt ? 'default' : 'filled'}
                    >
                      {signup.billing.invoiceSentAt ? 'Email invoice again' : 'Email invoice'}
                    </SignupAction>
                    <Text size="xs" c="dimmed" ta="center">
                      To {signup.contactEmail}
                      {signup.billing.invoiceSentAt
                        ? ` · Last sent ${signup.billing.invoiceSentAt.formatted}`
                        : ''}
                    </Text>
                  </Stack>
                )}
                <Stack gap="xs">
                  {signup.billing.canMarkInvoiceSent && (
                    <SignupAction signup={signup} intent="invoice_sent" variant="default">
                      Mark invoice sent
                    </SignupAction>
                  )}
                  {signup.billing.canMarkPaid && (
                    <SignupAction signup={signup} intent="mark_paid" sendReceipt={sendReceipt}>
                      Mark as paid
                    </SignupAction>
                  )}
                  {signup.billing.canRecordPartPayment && (
                    <Button type="button" variant="default" onClick={openPartPayment} fullWidth>
                      Record part payment
                    </Button>
                  )}
                  {signup.billing.canCloseEnquiry && (
                    <SignupAction signup={signup} intent="close_enquiry" variant="default">
                      Close enquiry
                    </SignupAction>
                  )}
                  {signup.billing.canReopenEnquiry && (
                    <SignupAction signup={signup} intent="reopen_enquiry">
                      Reopen enquiry
                    </SignupAction>
                  )}
                </Stack>
                {(signup.billing.canMarkPaid || signup.billing.canRecordPartPayment) && (
                  <Checkbox
                    mt="sm"
                    size="xs"
                    label={`Email a receipt to ${signup.contactEmail} when I record a payment`}
                    checked={sendReceipt}
                    onChange={(event) => setSendReceipt(event.currentTarget.checked)}
                  />
                )}
              </Card>
            )}

            {signup.learners.length > 0 && (
              <Stack gap="sm">
                <Group justify="space-between">
                  <Text size="xs" tt="uppercase" fw={800} c="dimmed">
                    Learner details
                  </Text>
                  <Text size="xs" c="dimmed">
                    {signup.learners.length} total
                  </Text>
                </Group>
                {signup.learners.map((learner) => (
                  <Card
                    key={learner.id}
                    withBorder
                    radius="md"
                    padding="md"
                    data-testid="signup-learner-card"
                  >
                    {editing === learner.id ? (
                      <LearnerEditForm learner={learner} onDone={stopEditing} />
                    ) : (
                      <Stack gap="sm">
                        <Group justify="space-between" align="flex-start">
                          <div>
                            <Text fw={800}>
                              {learner.firstName} {learner.lastName}
                            </Text>
                            <Text size="sm" c="dimmed">
                              {ageLabel(learner.age)} · {learner.gender}
                            </Text>
                            {learner.offboarded && (
                              <Badge variant="light" color="gray" radius="sm" mt={6}>
                                Left {learner.offboarded.on}
                              </Badge>
                            )}
                          </div>
                          <Stack gap={4} align="flex-end">
                            <Group gap={4} wrap="nowrap">
                              {/* Edit first, then destructive Offboard below a divider. */}
                              <Menu position="bottom-end" withinPortal zIndex={1000}>
                                <Menu.Target>
                                  <ActionIcon
                                    variant="subtle"
                                    color="gray"
                                    aria-label={`More actions for ${learner.firstName} ${learner.lastName}`}
                                  >
                                    <IconDots size={18} />
                                  </ActionIcon>
                                </Menu.Target>
                                <Menu.Dropdown>
                                  <Menu.Item
                                    leftSection={<IconPencil size={16} />}
                                    onClick={() => setEditing(learner.id)}
                                  >
                                    Edit {learner.firstName}
                                  </Menu.Item>
                                  {canOffboard && learner.offboarded && (
                                    <Menu.Item
                                      leftSection={<IconArrowBackUp size={16} />}
                                      onClick={() => setUndoingId(learner.id)}
                                    >
                                      Undo offboarding
                                    </Menu.Item>
                                  )}
                                  {canOffboard && !learner.offboarded && (
                                    <>
                                      <Menu.Divider />
                                      <Menu.Item
                                        color="red"
                                        leftSection={<IconUserMinus size={16} />}
                                        onClick={() => setOffboardingId(learner.id)}
                                      >
                                        Offboard {learner.firstName}
                                      </Menu.Item>
                                    </>
                                  )}
                                </Menu.Dropdown>
                              </Menu>
                            </Group>
                            {learner.purchaseItem && !learner.offboarded && (
                              <Stack gap={4} align="flex-end">
                                <Badge variant="light" color="aqua">
                                  {learner.purchaseItem.levelName}
                                </Badge>
                                {learner.purchaseItem.plan && (
                                  <Text size="xs" c="dimmed">
                                    {learner.purchaseItem.plan.name} ·{' '}
                                    {learner.purchaseItem.plan.price.formatted}
                                  </Text>
                                )}
                              </Stack>
                            )}
                          </Stack>
                        </Group>
                        <SimpleGrid cols={{ base: 1, sm: 2 }}>
                          <DetailField
                            label="Date of birth"
                            value={
                              learner.age === null ? 'Not known yet' : learner.dateOfBirth.formatted
                            }
                          />
                          <DetailField
                            label="Relationship"
                            value={relationLabel(learner.relation)}
                          />
                          <DetailField label="Nationality" value={learner.nationality} />
                          <DetailField
                            label="Residential location"
                            value={learner.residentialLocation}
                          />
                          <DetailField label="Medical information" value={learner.medicalInfo} />
                          {learner.offboarded?.reason && (
                            <DetailField
                              label="Reason for leaving"
                              value={learner.offboarded.reason}
                            />
                          )}
                        </SimpleGrid>
                        <DetailField
                          label="Swimming experience"
                          value={learner.swimmingExperience}
                        />
                      </Stack>
                    )}
                  </Card>
                ))}
              </Stack>
            )}

            <Stack gap="sm">
              <Group justify="space-between">
                <Text size="xs" tt="uppercase" fw={800} c="dimmed">
                  {isEnquiry ? 'Contact details' : 'Registered by'}
                </Text>
                <Badge variant="light" color={roleColor(display.audience)} radius="sm">
                  {display.roleLabel}
                </Badge>
              </Group>
              <Card withBorder radius="md" padding="md">
                {editing === 'contact' ? (
                  <ContactEditForm signup={signup} onDone={stopEditing} />
                ) : (
                  <Stack gap="sm">
                    <Group justify="space-between" align="flex-start">
                      <div>
                        <Text fw={800}>{display.contactName}</Text>
                        <Text size="sm" c="dimmed">
                          {display.roleLabel}
                        </Text>
                      </div>
                      <Menu position="bottom-end" withinPortal zIndex={1000}>
                        <Menu.Target>
                          <ActionIcon
                            variant="subtle"
                            color="gray"
                            aria-label={`More actions for ${display.contactName}'s contact`}
                          >
                            <IconDots size={18} />
                          </ActionIcon>
                        </Menu.Target>
                        <Menu.Dropdown>
                          <Menu.Item
                            leftSection={<IconPencil size={16} />}
                            onClick={() => setEditing('contact')}
                          >
                            Edit contact details
                          </Menu.Item>
                        </Menu.Dropdown>
                      </Menu>
                    </Group>
                    <SimpleGrid cols={{ base: 1, sm: 2 }}>
                      <DetailField label="Email" value={signup.contactEmail} />
                      <DetailField label="Phone" value={signup.contactPhone} />
                      <DetailField label="WhatsApp" value={signup.whatsapp} />
                      {messageNote(signup.message) && (
                        <DetailField label="Note" value={messageNote(signup.message)} />
                      )}
                    </SimpleGrid>
                  </Stack>
                )}
              </Card>
            </Stack>
          </Stack>
        )}
      </Drawer>
      <Modal
        opened={undoing !== null}
        onClose={() => setUndoingId(null)}
        title={undoing ? `Bring back ${undoing.firstName} ${undoing.lastName}?` : ''}
        centered
        withinPortal
        zIndex={2000}
      >
        {undoing && (
          <Form
            route="learners.undo_offboard"
            routeParams={{ id: undoing.id }}
            options={{ preserveScroll: true }}
            onSuccess={closeUnlessRefused(() => setUndoingId(null))}
          >
            {({ processing }) => (
              <Stack gap="md">
                <Text size="sm">
                  {`This undoes offboarding${undoing.offboarded ? ` on ${undoing.offboarded.on}` : ''}: ${undoing.firstName}'s enrolment and the lessons they were taken off come back, and the sign-up reopens.`}
                </Text>
                <Group justify="flex-end" gap="sm">
                  <Button type="button" variant="default" onClick={() => setUndoingId(null)}>
                    Cancel
                  </Button>
                  <Button type="submit" loading={processing}>
                    Bring back
                  </Button>
                </Group>
              </Stack>
            )}
          </Form>
        )}
      </Modal>
      <OffboardModal
        target={(() => {
          if (!signup || offboardingId === null) {
            return null
          }
          if (offboardingId === 'signup') {
            return { signup, learners: stayingLearners }
          }
          const learner = signup.learners.find((candidate) => candidate.id === offboardingId)
          return learner ? { learner } : null
        })()}
        onClose={() => setOffboardingId(null)}
      />
      {signup && (
        <Modal
          opened={partPaymentOpened}
          onClose={() => setPartPaymentOpened(false)}
          title="Record part payment"
          centered
          withinPortal
          zIndex={2000}
        >
          <Form
            route="signups.update"
            routeParams={{ id: signup.id }}
            onSuccess={() => setPartPaymentOpened(false)}
          >
            {({ processing }) => (
              <Stack gap="md">
                <input type="hidden" name="intent" value="record_part_payment" />
                <input type="hidden" name="learnerId" value={paymentLearnerId ?? ''} />
                <input type="hidden" name="termId" value={paymentTermId ?? ''} />
                <input type="hidden" name="amount" value={paymentAmount} />
                {sendReceipt && <input type="hidden" name="sendReceipt" value="1" />}
                <Select
                  label="Learner"
                  value={paymentLearnerId}
                  onChange={(value) => {
                    setPaymentLearnerId(value)
                    const learner = signup.learners.find(
                      (candidate) => String(candidate.id) === value
                    )
                    const firstOutstanding = learner?.termPayments.find(
                      (payment) => payment.balance.raw > 0
                    )
                    setPaymentTermId(firstOutstanding ? String(firstOutstanding.termId) : null)
                    setPaymentAmount('')
                  }}
                  data={paymentOptions(signup)}
                  searchable={signup.learners.length > 6}
                  required
                />
                <Select
                  label="Term"
                  value={paymentTermId}
                  onChange={(value) => {
                    setPaymentTermId(value)
                    setPaymentAmount('')
                  }}
                  data={paymentTerms.map((payment) => ({
                    value: String(payment.termId),
                    label: `${payment.termName} · ${payment.balance.formatted} remaining`,
                  }))}
                  placeholder="Select a term"
                  required
                />
                <Checkbox
                  size="xs"
                  label={`Email a receipt to ${signup.contactEmail}`}
                  checked={sendReceipt}
                  onChange={(event) => setSendReceipt(event.currentTarget.checked)}
                />
                {selectedTermPayment && (
                  <Text size="sm" c="dimmed">
                    Paid {selectedTermPayment.amountPaid.formatted} of{' '}
                    {selectedTermPayment.amount.formatted}. Maximum payment:{' '}
                    {selectedTermPayment.balance.formatted}.
                  </Text>
                )}
                <NumberInput
                  label="Amount received"
                  placeholder="0.00"
                  prefix="GHS "
                  min={0.01}
                  max={
                    selectedTermPayment?.balance.raw
                      ? selectedTermPayment.balance.raw / 100
                      : undefined
                  }
                  decimalScale={2}
                  fixedDecimalScale
                  value={paymentAmount}
                  onChange={(value) => {
                    if (value === '') {
                      setPaymentAmount('')
                      return
                    }

                    const numericValue = typeof value === 'number' ? value : Number(value)
                    setPaymentAmount(Number.isFinite(numericValue) ? numericValue : '')
                  }}
                  required
                />
                <Group justify="flex-end">
                  <Button variant="default" onClick={() => setPartPaymentOpened(false)}>
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    loading={processing}
                    disabled={!paymentLearnerId || !paymentTermId || paymentAmount === ''}
                  >
                    Record payment
                  </Button>
                </Group>
              </Stack>
            )}
          </Form>
        </Modal>
      )}
    </>
  )
}

export default function SignupsIndex({
  signups,
  planGroups,
  registrationOpen,
  planCycle,
  openSignupId,
}: PageProps) {
  const [registering, setRegistering] = useState(false)
  const narrow = useMediaQuery('(max-width: 36em), (min-width: 48em) and (max-width: 54em)')
  const [audience, setAudience] = useState<Audience | typeof ALL>(ALL)
  const [statusFilter, setStatusFilter] = useState<BillingStatus | typeof ALL>(ALL)
  const [search, setSearch] = useState('')
  const [levelFilter, setLevelFilter] = useState(ALL)
  const [selectedSignupId, setSelectedSignupId] = useState<number | null>(openSignupId)

  const displayById = useMemo(
    () => new Map(signups.map((signup) => [signup.id, deriveDisplay(signup)])),
    [signups]
  )

  const rows = useMemo<SignupRow[]>(
    () =>
      signups.flatMap((signup): SignupRow[] =>
        signup.learners.length > 0
          ? signup.learners.map((learner) => ({ signup, learner }))
          : [{ signup, learner: null }]
      ),
    [signups]
  )

  const levelOptions = useMemo(() => {
    const levels = new Set<string>()
    for (const row of rows) {
      const display = displayById.get(row.signup.id)
      const { program, level } = programAndLevel(row.learner, display?.parsed ?? parseMessage(null))
      const value = level ?? program
      if (value && value !== 'Not selected' && value !== 'General enquiry') {
        levels.add(value)
      }
    }
    return [
      { value: ALL, label: 'All levels' },
      ...[...levels].sort().map((level) => ({ value: level, label: level })),
    ]
  }, [rows, displayById])

  const audienceCounts = useMemo(() => {
    const counts = { all: rows.length, ward: 0, adult: 0, compete: 0 }
    for (const row of rows) {
      const display = displayById.get(row.signup.id)
      if (display) {
        counts[display.audience] += 1
      }
    }
    return counts
  }, [rows, displayById])

  const filteredRows = rows.filter((row) => {
    const display = displayById.get(row.signup.id)
    const { program, level } = programAndLevel(row.learner, display?.parsed ?? parseMessage(null))
    const levelValue = level ?? program

    const searchable = [
      row.learner?.firstName,
      row.learner?.lastName,
      display?.contactName,
      row.signup.contactEmail,
      row.signup.contactPhone,
      program,
      level,
      signupReference(row.signup),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()

    return (
      (audience === ALL || display?.audience === audience) &&
      (statusFilter === ALL || row.signup.billing.status === statusFilter) &&
      (levelFilter === ALL || levelValue === levelFilter) &&
      searchable.includes(search.trim().toLowerCase())
    )
  })

  const selectedSignup = signups.find((signup) => signup.id === selectedSignupId) ?? null

  const stats = {
    learners: signups.reduce((total, signup) => total + signup.learners.length, 0),
    signups: signups.length,
    pending: signups.filter((signup) => signup.billing.status === 'pending_invoice').length,
    sent: signups.filter((signup) => signup.billing.status === 'invoice_sent').length,
  }

  return (
    <Container size="lg" py="xl">
      <Stack gap="lg">
        <Group justify="space-between" align="flex-start">
          <div>
            <Text size="xs" tt="uppercase" fw={800} c="dimmed" style={{ letterSpacing: 0.6 }}>
              Enrolment
            </Text>
            <Title order={1}>Sign-ups</Title>
            <Text c="dimmed" maw={720} mt={4}>
              Every learner registered through your public page — wards signed up by a parent or
              guardian, adults registering themselves, and Compete applicants. Open a sign-up to see
              who registered them and where the invoice stands.
            </Text>
          </div>
          <Group gap="sm">
            <Button
              component={Link}
              route="signup_imports.create"
              variant="default"
              leftSection={<IconUpload size={16} />}
            >
              Upload sign-ups
            </Button>
            <Button leftSection={<IconUserPlus size={16} />} onClick={() => setRegistering(true)}>
              Sign up learner
            </Button>
          </Group>
        </Group>

        <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="sm">
          <StatCard label="Learners" value={stats.learners} color="aqua.7" />
          <StatCard label="Sign-ups" value={stats.signups} color="dark.5" />
          <StatCard label="Invoice pending" value={stats.pending} color="orange.7" />
          <StatCard label="Invoice sent" value={stats.sent} color="blue.7" />
        </SimpleGrid>

        <SegmentedControl
          orientation={narrow ? 'vertical' : 'horizontal'}
          value={audience}
          onChange={(value) => setAudience(value as Audience | typeof ALL)}
          data={[
            { value: ALL, label: <SegLabel text="All learners" count={audienceCounts.all} /> },
            { value: 'ward', label: <SegLabel text="Wards" count={audienceCounts.ward} /> },
            { value: 'adult', label: <SegLabel text="Adults" count={audienceCounts.adult} /> },
            {
              value: 'compete',
              label: <SegLabel text="Compete" count={audienceCounts.compete} />,
            },
          ]}
        />

        <Group gap="sm" align="center">
          <TextInput
            flex={1}
            leftSection={<IconSearch size={18} />}
            aria-label="Search name, email, phone, or reference"
            placeholder={narrow ? 'Search sign-ups' : 'Search name, email, phone, or reference'}
            value={search}
            onChange={(event) => setSearch(event.currentTarget.value)}
          />
          <NativeSelect
            w={{ base: '100%', sm: 170 }}
            value={levelFilter}
            onChange={(event) => setLevelFilter(event.currentTarget.value)}
            data={levelOptions}
          />
          <NativeSelect
            w={{ base: '100%', sm: 180 }}
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(event.currentTarget.value as BillingStatus | typeof ALL)
            }
            data={STATUS_OPTIONS}
          />
        </Group>

        <Card withBorder padding={0} radius="md">
          {filteredRows.length === 0 ? (
            <Text c="dimmed" p="lg">
              No sign-ups match this view.
            </Text>
          ) : (
            <Stack gap={0}>
              <SimpleGrid cols={5} spacing="sm" visibleFrom="md" className="list-head">
                {['Learner', 'Registered by', 'Programme & level', 'Total', 'Status'].map(
                  (heading) => (
                    <span key={heading}>{heading}</span>
                  )
                )}
              </SimpleGrid>
              {filteredRows.map(({ signup, learner }) => {
                const display = displayById.get(signup.id)!
                const { program, level } = programAndLevel(learner, display.parsed)
                const totals = totalLine(signup, display.parsed)
                const others = Math.max(signup.learners.length - 1, 0)
                const flagged = hasMedicalFlag(learner)
                const relation = relationLabel(learner?.relation)

                return (
                  <Box
                    key={learner ? `${signup.id}-${learner.id}` : `inquiry-${signup.id}`}
                    component="button"
                    type="button"
                    className="signup-row list-row"
                    onClick={() => setSelectedSignupId(signup.id)}
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      background: 'transparent',
                      cursor: 'pointer',
                    }}
                  >
                    {/* Five columns on desktop; three compact rows on phones (app.css). */}
                    <div className="signup-grid">
                      <Group gap="sm" wrap="nowrap" className="signup-learner">
                        {flagged && (
                          <Indicator color="orange" size={10} offset={4} withBorder label="">
                            <Box w={8} h={8} />
                          </Indicator>
                        )}
                        <div>
                          <Text fw={700} fz={15}>
                            {learner
                              ? `${learner.firstName} ${learner.lastName}`
                              : display.contactName}
                          </Text>
                          <Text size="xs" c="dimmed">
                            {learner
                              ? `${ageLabel(learner.age)} · ${learner.gender}${learner.offboarded ? ' · Left' : ''}`
                              : 'General enquiry'}
                          </Text>
                        </div>
                      </Group>

                      <div className="signup-who">
                        <Text size="sm" fw={600}>
                          {display.contactName}
                        </Text>
                        <Group gap={6} mt={4}>
                          <Badge
                            variant="light"
                            color={roleColor(display.audience)}
                            radius="sm"
                            size="sm"
                          >
                            {display.roleLabel}
                          </Badge>
                          <Text size="xs" c="dimmed">
                            {relation ? `${relation} · ` : ''}
                            {signupReference(signup)}
                            {others > 0 ? ` · +${others}` : ''}
                          </Text>
                        </Group>
                      </div>

                      <div className="signup-programme">
                        <Text size="sm" fw={600}>
                          {program}
                        </Text>
                        <Group gap={6}>
                          {level && (
                            <Badge variant="light" color="aqua" radius="sm" size="sm">
                              {level}
                            </Badge>
                          )}
                          {!level && (
                            <Text size="xs" c="dimmed">
                              {signup.billing.isEnquiry ? 'Awaiting review' : 'No level yet'}
                            </Text>
                          )}
                        </Group>
                      </div>

                      <div className="signup-total">
                        <Text size="sm" fw={700}>
                          {totals.total}
                        </Text>
                        <Text size="xs" c="dimmed">
                          {totals.sub}
                        </Text>
                      </div>

                      <Group justify="space-between" wrap="nowrap" className="signup-status">
                        <div>
                          <StatusPill status={signup.billing.status} />
                          <Text size="xs" c="dimmed" mt={4} className="signup-date">
                            {signup.billing.paidAt?.formatted ??
                              signup.billing.invoiceSentAt?.formatted ??
                              signup.billing.closedAt?.formatted ??
                              signup.createdAt.formatted}
                          </Text>
                        </div>
                        <IconChevronRight
                          size={18}
                          color="var(--mantine-color-gray-5)"
                          className="signup-chevron"
                        />
                      </Group>
                    </div>
                  </Box>
                )
              })}
            </Stack>
          )}
        </Card>
      </Stack>

      <RegisterDrawer
        opened={registering}
        onClose={() => setRegistering(false)}
        planGroups={planGroups}
        registrationOpen={registrationOpen}
      />

      <SignupDrawer
        signup={selectedSignup}
        opened={selectedSignup !== null}
        onClose={() => setSelectedSignupId(null)}
        planGroups={planGroups}
        planCycle={planCycle}
      />
    </Container>
  )
}
