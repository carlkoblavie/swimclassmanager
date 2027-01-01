import { Form, Link } from '@adonisjs/inertia/react'
import { router } from '@inertiajs/react'
import {
  ActionIcon,
  Button,
  Card,
  Container,
  Group,
  NativeSelect,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  ThemeIcon,
  Title,
  Tooltip,
} from '@mantine/core'
import {
  IconCheck,
  IconChevronRight,
  IconDownload,
  IconMail,
  IconSearch,
} from '@tabler/icons-react'
import { useState } from 'react'
import { urlFor } from '~/client'
import type { InertiaProps } from '~/types'

type Totals = { billed: number; paid: number; balance: number }
type FamilyStatus = 'paid' | 'part_paid' | 'invoice_sent' | 'not_invoiced'
type Family = Totals & {
  signupId: number
  contactName: string
  contactEmail: string
  contactPhone: string
  whatsapp: string | null
  invoiceReference: string | null
  invoiceSentOn: string | null
  canEmailInvoice: boolean
  learners: string[]
  lines: { learnerId: number; name: string; plan: string; amount: number; balance: number }[]
  status: FamilyStatus
  overdue: boolean
}

type PageProps = InertiaProps<{
  cycles: { id: number; label: string; dates: string }[]
  cycleId: number | null
  dueOn: string | null
  totals: Totals
  families: Family[]
  withdrawn: { totals: Totals; families: Family[] }
}>

const STATUS: Record<FamilyStatus, string> = {
  paid: 'Paid',
  part_paid: 'Part paid',
  invoice_sent: 'Invoice sent',
  not_invoiced: 'Not invoiced',
}

function cedis(minor: number) {
  return `GHS ${(minor / 100).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

/** Whether a family matches a search by its name, learners, contacts or invoice number. */
function matches(family: Family, query: string) {
  const text = [
    family.contactName,
    family.contactEmail,
    family.contactPhone,
    family.whatsapp ?? '',
    family.invoiceReference ?? '',
    ...family.lines.map((line) => line.name),
  ]
    .join(' ')
    .toLowerCase()
  // Phone numbers match with or without their spaces.
  return text.includes(query) || text.replaceAll(' ', '').includes(query.replaceAll(' ', ''))
}

function Stat({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <Card withBorder radius="md" padding="md">
      <Text
        fw={900}
        fz={{ base: 15, xs: 18, md: 24 }}
        lh={1.15}
        c={color}
        style={{ whiteSpace: 'nowrap' }}
      >
        {value}
      </Text>
      <Text size="xs" tt="uppercase" fw={700} c="dimmed" mt={4} style={{ letterSpacing: 0.4 }}>
        {label}
      </Text>
    </Card>
  )
}

/** A status as a coloured dot and a word, so the only strong colour per family is its balance. */
function Status({ family }: { family: Family }) {
  return (
    <span className="finance-status">
      <span className={`finance-dot finance-dot-${family.status}`} aria-hidden />
      {STATUS[family.status]}
    </span>
  )
}

/** Only part-paid families get a note per learner, in quiet text. */
function lineState(family: Family, line: Family['lines'][number]) {
  if (family.status !== 'part_paid') return ''
  if (line.balance === 0) return 'Paid'
  return line.balance < line.amount ? `${cedis(line.balance)} left` : 'Unpaid'
}

/**
 * Families as a printed statement: each family's line (status, invoice, balance, actions) with
 * its learners' plans and prices under it. Columns on wide screens, stacked on phones (app.css).
 */
function Statement({ families }: { families: Family[] }) {
  const billed = families.reduce((sum, family) => sum + family.billed, 0)
  const balance = families.reduce((sum, family) => sum + family.balance, 0)
  const learners = families.reduce((sum, family) => sum + family.lines.length, 0)

  return (
    <Card withBorder radius="md" padding={0} className="finance-statement">
      <div className="finance-head" aria-hidden>
        <span>Family · learner</span>
        <span>Level · plan</span>
        <span className="r">Price</span>
        <span className="r">Balance</span>
        <span />
      </div>
      {families.map((family) => (
        <div key={family.signupId} className="finance-group" data-testid="finance-family">
          <div className="finance-family">
            <Text fw={700} fz={15} className="finance-name">
              {family.contactName}
            </Text>
            <div className="finance-meta">
              <Status family={family} />
              {(family.invoiceReference || family.invoiceSentOn) && (
                <span>
                  {family.invoiceReference}
                  {family.invoiceSentOn ? ` · sent ${family.invoiceSentOn}` : ''}
                </span>
              )}
            </div>
            <Text
              fz={15}
              fw={700}
              c={family.balance > 0 ? 'orange.8' : 'green.8'}
              className="finance-balance r"
            >
              {family.balance > 0 ? cedis(family.balance) : 'Paid up'}
            </Text>
            <div className="finance-actions">
              {family.balance > 0 && family.canEmailInvoice && (
                <Form
                  route="signups.update"
                  routeParams={{ id: family.signupId }}
                  options={{ preserveScroll: true, preserveState: true }}
                >
                  {({ processing }) => (
                    <>
                      <input type="hidden" name="intent" value="email_invoice" />
                      <Tooltip label={family.invoiceSentOn ? 'Email again' : 'Email invoice'}>
                        <ActionIcon
                          type="submit"
                          variant="subtle"
                          color={family.invoiceSentOn ? 'gray' : 'teal'}
                          radius="xl"
                          loading={processing}
                          aria-label={`Email invoice to ${family.contactName}`}
                        >
                          <IconMail size={17} />
                        </ActionIcon>
                      </Tooltip>
                    </>
                  )}
                </Form>
              )}
              <Tooltip label="Open sign-up">
                <ActionIcon
                  component={Link}
                  href={`${urlFor('signups.index')}?signup=${family.signupId}`}
                  variant="subtle"
                  color="gray"
                  radius="xl"
                  aria-label={`Open ${family.contactName}'s sign-up`}
                >
                  <IconChevronRight size={17} />
                </ActionIcon>
              </Tooltip>
            </div>
          </div>
          {family.lines.map((line) => (
            <div key={line.learnerId} className="finance-line">
              <span className="finance-learner">{line.name}</span>
              <span className="finance-plan">{line.plan}</span>
              <span className="finance-amount r">{cedis(line.amount)}</span>
              <span className="finance-state r">{lineState(family, line)}</span>
              <span className="finance-pad" />
            </div>
          ))}
        </div>
      ))}
      <div className="finance-foot">
        <span>
          {families.length} {families.length === 1 ? 'family' : 'families'} · {learners}{' '}
          {learners === 1 ? 'learner' : 'learners'}
        </span>
        <span>
          Billed {cedis(billed)} · Balance{' '}
          <Text span size="xs" fw={700} c={balance > 0 ? 'orange.8' : 'green.8'}>
            {cedis(balance)}
          </Text>
        </span>
      </div>
    </Card>
  )
}

export default function FinanceIndex({
  cycles,
  cycleId,
  dueOn,
  totals,
  families,
  withdrawn,
}: PageProps) {
  const [view, setView] = useState<'owing' | 'all' | 'paid' | 'withdrawn'>('owing')
  const [search, setSearch] = useState('')
  const owing = families.filter((family) => family.balance > 0)
  const overdue = owing.filter((family) => family.overdue)
  const withdrawnOverdue = withdrawn.families.filter((family) => family.overdue)
  const shown =
    view === 'owing'
      ? owing
      : view === 'paid'
        ? families.filter((f) => f.balance === 0)
        : view === 'withdrawn'
          ? withdrawn.families
          : families
  // The Withdrawn filter counts only what learners who left still owe.
  const query = search.trim().toLowerCase()
  const found = query ? shown.filter((family) => matches(family, query)) : shown
  const shownTotals = view === 'withdrawn' ? withdrawn.totals : totals
  const views = [
    { value: 'owing', label: `Owes money (${owing.length})` },
    { value: 'all', label: `All (${families.length})` },
    { value: 'paid', label: `Paid (${families.length - owing.length})` },
    { value: 'withdrawn', label: `Withdrawn (${withdrawn.families.length})` },
  ]
  const downloadable = view === 'withdrawn' ? withdrawn.families.length > 0 : owing.length > 0

  return (
    <Container size="lg" py="xl">
      <Stack gap="lg">
        <Group justify="space-between" align="flex-end" gap="md">
          <div>
            <Text size="xs" tt="uppercase" fw={800} c="dimmed" style={{ letterSpacing: 0.6 }}>
              Money
            </Text>
            <Title order={1}>Finance</Title>
            <Text c="dimmed" maw={640} mt={4}>
              What each family was billed for a cycle, what they have paid and what they still owe.
              {dueOn ? ` Invoices for this cycle are due ${dueOn}, when it starts.` : ''}
            </Text>
          </div>
          {cycles.length > 0 && (
            <NativeSelect
              aria-label="Cycle"
              value={String(cycleId ?? '')}
              onChange={(event) =>
                router.get(urlFor('finance.index'), { cycle: event.currentTarget.value })
              }
              data={cycles.map((cycle) => ({
                value: String(cycle.id),
                label: `${cycle.label} · ${cycle.dates}`,
              }))}
              w={{ base: '100%', sm: 'auto' }}
            />
          )}
        </Group>

        <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="sm">
          <Stat label="Billed" value={cedis(shownTotals.billed)} color="dark.5" />
          <Stat label="Paid" value={cedis(shownTotals.paid)} color="green.8" />
          <Stat label="Outstanding" value={cedis(shownTotals.balance)} color="orange.8" />
          <Stat
            label={overdue.length === 1 ? 'Family overdue' : 'Families overdue'}
            value={String((view === 'withdrawn' ? withdrawnOverdue : overdue).length)}
            color="red.7"
          />
        </SimpleGrid>

        {families.length === 0 && withdrawn.families.length === 0 ? (
          <Card withBorder radius="md" padding="xl">
            <Text c="dimmed" ta="center">
              {cycles.length === 0
                ? 'No cycles are set up yet. Add a swim year and its cycles in Settings.'
                : 'Nobody has been billed for this cycle yet.'}
            </Text>
          </Card>
        ) : (
          <Stack gap="sm">
            <Group justify="space-between" gap="sm">
              <SegmentedControl
                visibleFrom="sm"
                value={view}
                onChange={(value) => setView(value as typeof view)}
                data={views}
              />
              {/* Four filters don't fit across a phone, so it gets a dropdown. */}
              <NativeSelect
                hiddenFrom="sm"
                aria-label="Show"
                value={view}
                onChange={(event) => setView(event.currentTarget.value as typeof view)}
                data={views}
                style={{ flex: 1, minWidth: 200 }}
              />
              {downloadable && (
                <Button
                  component="a"
                  href={`${urlFor('finance.defaulters')}?cycle=${cycleId}${view === 'withdrawn' ? '&withdrawn=1' : ''}`}
                  download
                  variant="default"
                  size="xs"
                  leftSection={<IconDownload size={14} />}
                >
                  Download defaulters
                </Button>
              )}
            </Group>
            {shown.length > 0 && (
              <TextInput
                aria-label="Search families"
                placeholder="Search name, phone or invoice"
                leftSection={<IconSearch size={16} />}
                value={search}
                onChange={(event) => setSearch(event.currentTarget.value)}
              />
            )}
            {shown.length === 0 && view === 'owing' ? (
              <Card withBorder radius="md" padding="xl">
                <Stack align="center" gap={6} ta="center">
                  <ThemeIcon color="green" variant="light" radius="xl" size={48}>
                    <IconCheck size={24} />
                  </ThemeIcon>
                  <Text fw={800} mt={4}>
                    Everyone has paid
                  </Text>
                  <Text size="sm" c="dimmed" maw={380}>
                    Every family billed for this cycle has paid in full.
                  </Text>
                  <Button variant="default" size="xs" mt="xs" onClick={() => setView('all')}>
                    Show all families
                  </Button>
                </Stack>
              </Card>
            ) : shown.length === 0 ? (
              <Text c="dimmed" size="sm">
                {view === 'withdrawn'
                  ? 'Nobody who withdrew still owes for this cycle.'
                  : 'Nobody has paid yet.'}
              </Text>
            ) : found.length > 0 ? (
              <Statement families={found} />
            ) : (
              <Text c="dimmed" size="sm">
                No families match “{search.trim()}”.
              </Text>
            )}
          </Stack>
        )}
      </Stack>
    </Container>
  )
}
