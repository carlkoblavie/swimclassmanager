import { Form, Link } from '@adonisjs/inertia/react'
import { router } from '@inertiajs/react'
import {
  Badge,
  Button,
  Card,
  Drawer,
  Container,
  Group,
  NativeSelect,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  Title,
  UnstyledButton,
} from '@mantine/core'
import { IconChevronRight, IconDownload, IconMail } from '@tabler/icons-react'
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
  paymentInstructions: string
}>

const STATUS: Record<FamilyStatus, { label: string; color: string }> = {
  paid: { label: 'Paid', color: 'green' },
  part_paid: { label: 'Part paid', color: 'yellow' },
  invoice_sent: { label: 'Invoice sent', color: 'blue' },
  not_invoiced: { label: 'Not invoiced', color: 'gray' },
}

function cedis(minor: number) {
  return `GHS ${(minor / 100).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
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

function StatusBadges({ family }: { family: Family }) {
  const status = STATUS[family.status]
  return (
    <Group gap={4} wrap="nowrap">
      {family.overdue && (
        <Badge color="red" variant="light" radius="sm" size="sm">
          Overdue
        </Badge>
      )}
      <Badge color={status.color} variant="light" radius="sm" size="sm">
        {status.label}
      </Badge>
    </Group>
  )
}

/**
 * One family on a single row (name, learners, what they owe, status), so a long list stays
 * scannable. Tapping it opens the details in a side panel.
 */
function FamilyRow({ family, onOpen }: { family: Family; onOpen: () => void }) {
  return (
    <Card withBorder radius="md" padding={0}>
      <UnstyledButton
        onClick={onOpen}
        aria-haspopup="dialog"
        px="md"
        py="sm"
        style={{ display: 'block', width: '100%' }}
      >
        <Group justify="space-between" align="center" gap="xs" wrap="nowrap">
          <div style={{ minWidth: 0, flex: 1 }}>
            <Text fw={700} truncate>
              {family.contactName}
            </Text>
            <Text size="xs" c="dimmed" truncate>
              {family.lines.length} {family.lines.length === 1 ? 'learner' : 'learners'} ·{' '}
              {family.lines.map((line) => line.name.split(' ')[0]).join(', ')}
            </Text>
          </div>
          <Stack gap={4} align="flex-end" style={{ flexShrink: 0 }}>
            <Text size="sm" fw={700} c={family.balance > 0 ? 'orange.8' : 'green.8'}>
              {family.balance > 0 ? `Owes ${cedis(family.balance)}` : 'Paid up'}
            </Text>
            <StatusBadges family={family} />
          </Stack>
          <IconChevronRight
            size={18}
            aria-hidden
            style={{ flexShrink: 0, color: 'var(--mantine-color-dimmed)' }}
          />
        </Group>
      </UnstyledButton>
    </Card>
  )
}

/** A family's learner lines, totals, invoice and actions, in a panel from the right. */
function FamilyDrawer({ family, onClose }: { family: Family | null; onClose: () => void }) {
  return (
    <Drawer
      opened={family !== null}
      onClose={onClose}
      position="right"
      size={480}
      padding="lg"
      title={family && <Text fw={800}>{family.contactName}</Text>}
    >
      {family && (
        <Stack gap="md">
          <Group justify="space-between" align="center" gap="xs">
            <Text size="sm" fw={700} c={family.balance > 0 ? 'orange.8' : 'green.8'}>
              {family.balance > 0 ? `Owes ${cedis(family.balance)}` : 'Paid up'}
            </Text>
            <StatusBadges family={family} />
          </Group>
          <Stack gap={8} data-testid="family-learner-lines">
            {family.lines.map((line) => (
              <Group
                key={line.learnerId}
                justify="space-between"
                align="flex-start"
                gap="xs"
                wrap="nowrap"
              >
                <div style={{ minWidth: 0 }}>
                  <Text size="sm" fw={600}>
                    {line.name}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {line.plan}
                  </Text>
                </div>
                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  <Text size="sm" fw={600}>
                    {cedis(line.amount)}
                  </Text>
                  {/* With one learner, the family's Owes above says the same. */}
                  {family.lines.length > 1 && line.balance > 0 && line.balance < line.amount && (
                    <Text size="xs" c="orange.8">
                      Owes {cedis(line.balance)}
                    </Text>
                  )}
                  {line.balance === 0 && (
                    <Text size="xs" c="green.8">
                      Paid
                    </Text>
                  )}
                </div>
              </Group>
            ))}
          </Stack>
          <div style={{ borderTop: '1px solid var(--mantine-color-gray-2)', paddingTop: 12 }}>
            <Text size="xs" c="dimmed">
              Billed {cedis(family.billed)} · Paid {cedis(family.paid)}
            </Text>
            {(family.invoiceReference || family.invoiceSentOn) && (
              <Text size="xs" c="dimmed">
                {family.invoiceReference}
                {family.invoiceSentOn ? ` · Invoice sent ${family.invoiceSentOn}` : ''}
              </Text>
            )}
          </div>
          <Group gap="xs">
            {family.balance > 0 && family.canEmailInvoice && (
              <Form
                route="signups.update"
                routeParams={{ id: family.signupId }}
                // Keeps the panel open after the invoice goes out.
                options={{ preserveScroll: true, preserveState: true }}
              >
                {({ processing }) => (
                  <>
                    <input type="hidden" name="intent" value="email_invoice" />
                    <Button
                      type="submit"
                      size="xs"
                      variant={family.invoiceSentOn ? 'default' : 'filled'}
                      leftSection={<IconMail size={14} />}
                      loading={processing}
                      aria-label={`Email invoice to ${family.contactName}`}
                    >
                      {family.invoiceSentOn ? 'Email again' : 'Email invoice'}
                    </Button>
                  </>
                )}
              </Form>
            )}
            <Button
              component={Link}
              href={`${urlFor('signups.index')}?signup=${family.signupId}`}
              size="xs"
              variant="subtle"
              rightSection={<IconChevronRight size={14} />}
              aria-label={`Open ${family.contactName}'s sign-up`}
            >
              Sign-up
            </Button>
          </Group>
        </Stack>
      )}
    </Drawer>
  )
}

export default function FinanceIndex({
  cycles,
  cycleId,
  dueOn,
  totals,
  families,
  withdrawn,
  paymentInstructions,
}: PageProps) {
  const [view, setView] = useState<'owing' | 'all' | 'paid' | 'withdrawn'>('owing')
  // The family open in the side panel, looked up each render so it shows fresh data.
  const [openId, setOpenId] = useState<number | null>(null)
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
  // A family can be in both lists (one learner stays, one withdrew), so use the shown one.
  const openFamily = shown.find((family) => family.signupId === openId) ?? null
  // The Withdrawn filter counts only what learners who left still owe.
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
                style={{ flex: 1 }}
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
            {shown.length === 0 ? (
              <Text c="dimmed" size="sm">
                {view === 'owing'
                  ? 'Every family has paid for this cycle.'
                  : view === 'withdrawn'
                    ? 'Nobody who withdrew still owes for this cycle.'
                    : 'Nobody has paid yet.'}
              </Text>
            ) : (
              shown.map((family) => (
                <FamilyRow
                  key={family.signupId}
                  family={family}
                  onOpen={() => setOpenId(family.signupId)}
                />
              ))
            )}
          </Stack>
        )}

        <Card withBorder radius="md" padding="md">
          <Form route="finance.payment_instructions" options={{ preserveScroll: true }}>
            {({ errors, processing }) => (
              <Stack gap="sm">
                <div>
                  <Text fw={700}>How parents pay</Text>
                  <Text size="sm" c="dimmed">
                    Printed on every invoice. For example, your MoMo number and name, or bank
                    details.
                  </Text>
                </div>
                <Textarea
                  name="paymentInstructions"
                  aria-label="How parents pay"
                  defaultValue={paymentInstructions}
                  autosize
                  minRows={3}
                  maxLength={1000}
                  error={errors.paymentInstructions}
                  placeholder={
                    'MTN MoMo: 024 000 0000 (Swim Africa Ghana)\nUse the invoice number as the reference.'
                  }
                />
                <Group justify="flex-end">
                  <Button type="submit" size="xs" loading={processing}>
                    Save
                  </Button>
                </Group>
              </Stack>
            )}
          </Form>
        </Card>
      </Stack>
      <FamilyDrawer family={openFamily} onClose={() => setOpenId(null)} />
    </Container>
  )
}
