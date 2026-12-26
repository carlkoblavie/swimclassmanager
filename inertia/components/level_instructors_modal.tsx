import { useEffect, useMemo, useState } from 'react'
import { Form } from '@adonisjs/inertia/react'
import { Avatar, Box, Button, Checkbox, Group, Modal, Select, Stack, Text } from '@mantine/core'
import type { Data } from '@generated/data'

type Membership = Data.Membership
type Invitation = Data.Invitation

// One lead + assistants, matching ClassInstructorRole (LEAD = 1).
type StageInstructor = { type: 'membership' | 'invitation'; id: number; role: number }

const MEMBERSHIP_PREFIX = 'm-'
const INVITATION_PREFIX = 'i-'
const LEAD_ROLE = 1

function membershipKey(id: number) {
  return `${MEMBERSHIP_PREFIX}${id}`
}
function invitationKey(id: number) {
  return `${INVITATION_PREFIX}${id}`
}

function initials(label: string) {
  const parts = label.split(/\s+/).filter(Boolean).slice(0, 2)
  return (
    parts
      .map((part) => part[0])
      .join('')
      .toUpperCase() || '?'
  )
}

function memberLabel(member: Membership) {
  return member.user?.fullName?.trim() || member.user?.email || member.label
}
function inviteeLabel(invitation: Invitation) {
  return invitation.fullName || invitation.email || invitation.label
}

/** "Lead: Ama · Assistants: Kofi, Esi", or "No instructors assigned". */
export function stageInstructorSummary(
  instructors: { role: number; label: string }[] | undefined
): string {
  if (!instructors || instructors.length === 0) {
    return 'No instructors assigned'
  }
  const lead = instructors.find((instructor) => instructor.role === LEAD_ROLE)
  const assistants = instructors.filter((instructor) => instructor.role !== LEAD_ROLE)
  return [
    lead ? `Lead: ${lead.label}` : 'No lead',
    assistants.length > 0
      ? `Assistants: ${assistants.map((assistant) => assistant.label).join(', ')}`
      : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

/**
 * Assign a school's instructors to a Level: one lead and any number of assistants, who take
 * its learners through every stage. All its stages, classes and lessons follow this staffing.
 */
export default function LevelInstructorsModal({
  opened,
  levelId,
  levelName,
  termId,
  current,
  instructorOptions,
  pendingInstructorOptions,
  onClose,
  onSaved,
}: {
  opened: boolean
  levelId: number
  levelName: string
  // The Programs page term to return to.
  termId: number | null
  current: StageInstructor[]
  instructorOptions: Membership[]
  pendingInstructorOptions: Invitation[]
  onClose: () => void
  onSaved: () => void
}) {
  const keyFor = (instructor: StageInstructor) =>
    instructor.type === 'membership' ? membershipKey(instructor.id) : invitationKey(instructor.id)

  const [lead, setLead] = useState<string | null>(null)
  const [assistants, setAssistants] = useState<string[]>([])

  useEffect(() => {
    const leadInstructor = current.find((instructor) => instructor.role === LEAD_ROLE)
    setLead(leadInstructor ? keyFor(leadInstructor) : null)
    setAssistants(current.filter((instructor) => instructor.role !== LEAD_ROLE).map(keyFor))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [levelId, opened])

  const leadOptions = useMemo(
    () => [
      ...instructorOptions.map((member) => ({
        value: membershipKey(member.id),
        label: memberLabel(member),
      })),
      ...pendingInstructorOptions.map((invitation) => ({
        value: invitationKey(invitation.id),
        label: `${inviteeLabel(invitation)} · invited`,
      })),
    ],
    [instructorOptions, pendingInstructorOptions]
  )

  const assistantOptions = [
    ...instructorOptions.map((member) => ({
      key: membershipKey(member.id),
      label: memberLabel(member),
    })),
    ...pendingInstructorOptions.map((invitation) => ({
      key: invitationKey(invitation.id),
      label: `${inviteeLabel(invitation)} · invited`,
    })),
  ].filter((option) => option.key !== lead)

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={`Instructors · ${levelName}`}
      size="lg"
      centered
    >
      <Form
        route="level_instructors.update"
        routeParams={{ id: levelId }}
        options={{ preserveScroll: true }}
        onSuccess={onSaved}
      >
        {({ processing }) => (
          <Stack gap="lg">
            <Text size="sm" c="dimmed">
              Set this school&apos;s lead instructor and any supporting instructors for this Level.
              They take its learners through every stage, with all its classes and lessons.
            </Text>

            <Box>
              <Text size="xs" tt="uppercase" c="dimmed" fw={800} lts="0.14em" mb="xs">
                Lead instructor
              </Text>
              <Select
                searchable
                clearable
                placeholder="No lead instructor"
                value={lead}
                onChange={(value) => {
                  setLead(value)
                  if (value) {
                    setAssistants((current) => current.filter((key) => key !== value))
                  }
                }}
                data={leadOptions}
              />
            </Box>

            <Box>
              <Group justify="space-between" align="baseline">
                <Text size="xs" tt="uppercase" c="dimmed" fw={800} lts="0.14em">
                  Assistants
                </Text>
                <Text size="sm" c="dimmed">
                  {assistants.length || 'none'}
                </Text>
              </Group>
              <Stack gap="xs" mt="xs">
                {assistantOptions.length === 0 ? (
                  <Text size="sm" c="dimmed">
                    No other instructors available.
                  </Text>
                ) : (
                  assistantOptions.map((option) => {
                    const checked = assistants.includes(option.key)
                    return (
                      <Box
                        key={option.key}
                        p="sm"
                        style={{
                          border: '1px solid var(--mantine-color-gray-3)',
                          borderRadius: 10,
                        }}
                      >
                        <Checkbox
                          checked={checked}
                          onChange={() =>
                            setAssistants((current) =>
                              checked
                                ? current.filter((key) => key !== option.key)
                                : [...current, option.key]
                            )
                          }
                          label={
                            <Group gap="sm" wrap="nowrap">
                              <Avatar size="sm" radius="xl" color="aqua">
                                {initials(option.label)}
                              </Avatar>
                              <Text>{option.label}</Text>
                            </Group>
                          }
                        />
                      </Box>
                    )
                  })
                )}
              </Stack>
            </Box>

            {termId !== null && <input type="hidden" name="termId" value={termId} />}
            {lead?.startsWith(MEMBERSHIP_PREFIX) && (
              <input
                type="hidden"
                name="leadInstructorMembershipId"
                value={lead.slice(MEMBERSHIP_PREFIX.length)}
              />
            )}
            {lead?.startsWith(INVITATION_PREFIX) && (
              <input
                type="hidden"
                name="leadInstructorInvitationId"
                value={lead.slice(INVITATION_PREFIX.length)}
              />
            )}
            {assistants
              .filter((key) => key.startsWith(MEMBERSHIP_PREFIX))
              .map((key, index) => (
                <input
                  key={key}
                  type="hidden"
                  name={`supportingInstructorMembershipIds[${index}]`}
                  value={key.slice(MEMBERSHIP_PREFIX.length)}
                />
              ))}
            {assistants
              .filter((key) => key.startsWith(INVITATION_PREFIX))
              .map((key, index) => (
                <input
                  key={key}
                  type="hidden"
                  name={`supportingInstructorInvitationIds[${index}]`}
                  value={key.slice(INVITATION_PREFIX.length)}
                />
              ))}

            <Group justify="flex-end">
              <Button type="button" variant="default" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" loading={processing}>
                Save instructors
              </Button>
            </Group>
          </Stack>
        )}
      </Form>
    </Modal>
  )
}
