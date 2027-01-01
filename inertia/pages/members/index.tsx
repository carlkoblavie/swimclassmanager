import { useState } from 'react'
import { router } from '@inertiajs/react'
import { Link } from '@adonisjs/inertia/react'
import {
  Avatar,
  Badge,
  Box,
  Button,
  Card,
  Container,
  Group,
  Modal,
  Stack,
  Switch,
  Tabs,
  Text,
  Title,
} from '@mantine/core'
import { IconPlus, IconUsers } from '@tabler/icons-react'
import type { Data } from '@generated/data'
import { urlFor } from '~/client'
import type { InertiaProps } from '~/types'

type PageProps = InertiaProps<{
  members: Data.Membership[]
  invitations: Data.Invitation[]
  removableMemberIds: number[]
  currentUserId: number
}>

function initials(name: string | null, email: string | null): string {
  const source = name?.trim() || email?.split('@')[0] || 'Member'
  return source
    .split(/[\s._-]+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
}

function roleLabel(role: string | undefined): string {
  if (role === 'Teacher') {
    return 'Instructor'
  }
  return role ?? 'Member'
}

function lessonLabel(count: number): string {
  return `${count} ${count === 1 ? 'lesson' : 'lessons'}`
}

function MemberRow({
  member,
  currentUserId,
  onToggle,
}: {
  member: Data.Membership
  currentUserId: number
  onToggle: (member: Data.Membership) => void
}) {
  const name = member.user?.fullName?.trim() || member.user?.email || member.label
  const email = member.user?.email ?? ''
  const role = roleLabel(member.roles[0])
  const lessonsCount = member.lessonsCount ?? 0

  return (
    <div className="list-row members-grid">
      <Group wrap="nowrap" gap="sm" className="members-person">
        <Avatar radius="xl" color="blue">
          {initials(member.user?.fullName ?? null, email)}
        </Avatar>
        <Box style={{ minWidth: 0 }}>
          <Group gap={6} wrap="nowrap">
            <Text fw={700} fz={15} truncate>
              {name}
            </Text>
            {member.user?.id === currentUserId && (
              <Badge variant="light" color="gray" radius="xl" size="sm">
                You
              </Badge>
            )}
          </Group>
          <Text size="xs" c="dimmed" truncate>
            {email}
          </Text>
        </Box>
      </Group>

      <div className="members-meta">
        <Text size="sm" c="gray.7" className="members-role">
          {role}
        </Text>
        <MemberStatus tone={member.disabled ? 'disabled' : 'active'} />
        <Text
          component={Link}
          route="lessons.index"
          size="sm"
          c="gray.7"
          className="members-lessons"
        >
          {lessonLabel(lessonsCount)}
        </Text>
      </div>

      <div className="members-toggle">
        {member.user?.id !== currentUserId && (
          <Switch
            checked={!member.disabled}
            onChange={() => onToggle(member)}
            aria-label={`${name} active`}
            color="blue"
          />
        )}
      </div>
    </div>
  )
}

/** A status as a coloured dot and a word, as on Finance. */
function MemberStatus({ tone }: { tone: 'active' | 'disabled' | 'invited' }) {
  const label = { active: 'Active', disabled: 'Disabled', invited: 'Invited' }[tone]
  return (
    <span className="members-status">
      <span className={`members-dot members-dot-${tone}`} aria-hidden />
      {label}
    </span>
  )
}

/** The column headings, on the same grid as the rows so every cell lines up. */
function MembersHead() {
  return (
    <div className="list-head members-grid members-head" aria-hidden>
      <span>Member</span>
      <span>Role</span>
      <span>Status</span>
      <span>Lessons</span>
      <span />
    </div>
  )
}

function InvitationRow({ invitation }: { invitation: Data.Invitation }) {
  const name = invitation.fullName || invitation.email

  return (
    <div className="list-row members-grid">
      <Group wrap="nowrap" gap="sm" className="members-person">
        <Avatar radius="xl" color="gray">
          {initials(invitation.fullName, invitation.email)}
        </Avatar>
        <Box style={{ minWidth: 0 }}>
          <Text fw={700} fz={15} truncate>
            {name}
          </Text>
          <Text size="xs" c="dimmed" truncate>
            {invitation.email}
          </Text>
        </Box>
      </Group>
      <div className="members-meta">
        <Text size="sm" c="gray.7" className="members-role">
          {roleLabel(invitation.role)}
        </Text>
        <MemberStatus tone="invited" />
        <Text size="sm" c="dimmed" className="members-lessons">
          —
        </Text>
      </div>
      <div className="members-toggle" />
    </div>
  )
}

export default function MembersIndex({
  members,
  invitations,
  removableMemberIds,
  currentUserId,
  activeSchool,
}: PageProps) {
  const activeMembers = members.filter((member) => !member.disabled)
  const disabledMembers = members.filter((member) => member.disabled)
  const disabledCount = disabledMembers.length
  const [confirming, setConfirming] = useState<Data.Membership | null>(null)
  const [processing, setProcessing] = useState(false)
  const removing = confirming !== null && removableMemberIds.includes(confirming.id)
  const confirmingName =
    confirming?.user?.fullName?.trim() || confirming?.user?.email || confirming?.label
  const toggle = (member: Data.Membership) => {
    if (!member.disabled) {
      setConfirming(member)
      return
    }
    router.post(urlFor('members.enable', { id: member.id }), {}, { preserveScroll: true })
  }
  const disable = () => {
    if (!confirming) {
      return
    }
    router.post(
      urlFor('members.disable', { id: confirming.id }),
      {},
      {
        preserveScroll: true,
        onStart: () => setProcessing(true),
        onFinish: () => {
          setProcessing(false)
          setConfirming(null)
        },
      }
    )
  }

  return (
    <Container size="lg" py="xl">
      <Stack gap="xl">
        <Group justify="space-between" align="flex-start">
          <Stack gap="xs">
            <Text c="dimmed" fw={700} tt="uppercase" size="sm" style={{ letterSpacing: 1.5 }}>
              {activeSchool?.name} · Team
            </Text>
            <Title order={1}>Members</Title>
            <Text c="dimmed" size="lg" maw={760}>
              Manage who belongs to your school, their roles, and their access to lessons.
            </Text>
          </Stack>
          <Text c="dimmed" size="lg">
            {activeMembers.length} active · {invitations.length} invited · {disabledCount} disabled
          </Text>
        </Group>

        <Tabs defaultValue="active" variant="pills">
          <Group justify="space-between" align="center">
            <Tabs.List bg="gray.1" p={4} style={{ borderRadius: 14 }}>
              <Tabs.Tab value="active">Active ({activeMembers.length})</Tabs.Tab>
              <Tabs.Tab value="invited">Invited ({invitations.length})</Tabs.Tab>
              <Tabs.Tab value="disabled">Disabled ({disabledCount})</Tabs.Tab>
            </Tabs.List>
            <Button
              component={Link}
              route="invitations.create"
              leftSection={<IconPlus size={18} />}
            >
              Invite member
            </Button>
          </Group>

          <Tabs.Panel value="active" pt="md">
            {activeMembers.length > 0 ? (
              <Card withBorder radius="md" padding={0} className="members-table">
                <MembersHead />
                {activeMembers.map((member) => (
                  <MemberRow
                    key={member.id}
                    member={member}
                    currentUserId={currentUserId}
                    onToggle={toggle}
                  />
                ))}
              </Card>
            ) : (
              <Card withBorder radius="md" padding="xl">
                <Stack align="center" gap="xs">
                  <IconUsers size={32} color="var(--mantine-color-gray-5)" />
                  <Text fw={700}>No active members yet</Text>
                  <Text c="dimmed" size="sm">
                    Invite someone to start building your team.
                  </Text>
                </Stack>
              </Card>
            )}
          </Tabs.Panel>

          <Tabs.Panel value="invited" pt="md">
            {invitations.length > 0 ? (
              <Card withBorder radius="md" padding={0} className="members-table">
                <MembersHead />
                {invitations.map((invitation) => (
                  <InvitationRow key={invitation.id} invitation={invitation} />
                ))}
              </Card>
            ) : (
              <Card withBorder radius="md" padding="xl">
                <Stack align="center" gap="xs">
                  <Text fw={700}>No pending invitations</Text>
                  <Text c="dimmed" size="sm">
                    Invitations that have not been accepted will appear here.
                  </Text>
                </Stack>
              </Card>
            )}
          </Tabs.Panel>

          <Tabs.Panel value="disabled" pt="md">
            {disabledMembers.length > 0 ? (
              <Card withBorder radius="md" padding={0} className="members-table">
                <MembersHead />
                {disabledMembers.map((member) => (
                  <MemberRow
                    key={member.id}
                    member={member}
                    currentUserId={currentUserId}
                    onToggle={toggle}
                  />
                ))}
              </Card>
            ) : (
              <Card withBorder radius="md" padding="xl">
                <Stack align="center" gap="xs">
                  <Text fw={700}>No disabled members</Text>
                  <Text c="dimmed" size="sm">
                    Disabled members will appear here while keeping their history.
                  </Text>
                </Stack>
              </Card>
            )}
          </Tabs.Panel>
        </Tabs>
      </Stack>

      <Modal
        opened={confirming !== null}
        onClose={() => setConfirming(null)}
        title={`${removing ? 'Remove' : 'Disable'} ${confirmingName ?? 'member'}?`}
        centered
      >
        <Stack gap="md">
          {removing ? (
            <Text size="sm">
              They haven&apos;t taught a lesson or written any notes yet, so they&apos;ll be removed
              from the school completely. To add them back, invite them again.
            </Text>
          ) : (
            <Text size="sm">
              They won&apos;t be able to sign in to this school, and they come off any Levels they
              instruct. Their lessons, attendance and notes stay. You can turn them back on at any
              time, but you&apos;ll need to assign their Levels again.
            </Text>
          )}
          <Group justify="flex-end" gap="sm">
            <Button variant="default" onClick={() => setConfirming(null)}>
              Cancel
            </Button>
            <Button color="red" loading={processing} onClick={disable}>
              {removing ? 'Remove member' : 'Disable member'}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Container>
  )
}
