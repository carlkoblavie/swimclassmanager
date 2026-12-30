import { Anchor, Badge, Box, Button, Collapse, Group, Stack, Text, Textarea } from '@mantine/core'
import { IconCheck, IconSend } from '@tabler/icons-react'
import { useState } from 'react'
import { router } from '@inertiajs/react'
import type { Data } from '@generated/data'
import { urlFor } from '~/client'
import { useCan } from '~/utils/permissions'

type Plan = Data.SwimmingClass['lessons'][number]['plan']

const KEEP = { preserveScroll: true, preserveState: true }

const LOG_LABELS = {
  submitted: 'Submitted for review',
  approved: 'Approved',
  sent_back: 'Sent back',
  reopened: 'Edited after review, back to draft',
} as const

const STATUS = {
  draft: { label: 'Draft', color: 'gray' },
  submitted: { label: 'Waiting for review', color: 'yellow' },
  approved: { label: 'Approved', color: 'green' },
} as const

/**
 * A lesson plan's review state with the next step for whoever is looking: the instructor submits
 * a draft, a head coach or administrator approves it or sends it back with a note.
 */
export default function LessonReviewBar({
  lessonId,
  plan,
  hasActivities,
  canEdit,
  taught,
  onChanged,
}: {
  lessonId: number
  plan: Plan
  hasActivities: boolean
  /** The viewer may change this lesson's plan (a manager or the stage's lead instructor). */
  canEdit: boolean
  /** Today's or a past lesson: its plan can no longer change, so only its status shows. */
  taught: boolean
  /** Called after a review step saves, for views that fetched the plan themselves. */
  onChanged?: () => void
}) {
  const canReview = useCan('lesson.review') && !taught
  // Reviewers approve their own changes directly instead of submitting them.
  const canSubmit = useCan('lesson.activities.manage') && canEdit && !canReview && !taught
  const [sendingBack, setSendingBack] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [showLog, setShowLog] = useState(false)

  if (plan.status === 'draft' && !hasActivities && !plan.reviewNote && plan.log.length === 0) {
    return null
  }

  const post = (route: string, data: Record<string, string> = {}) =>
    router.post(urlFor(route, { id: lessonId }), data, {
      ...KEEP,
      onStart: () => setBusy(true),
      onFinish: () => setBusy(false),
      onSuccess: () => {
        setSendingBack(false)
        setNote('')
        onChanged?.()
      },
    })

  const status = STATUS[plan.status]
  const detail =
    plan.status === 'submitted'
      ? plan.submittedBy && `Submitted by ${plan.submittedBy} · ${plan.submittedAt}`
      : plan.status === 'approved'
        ? plan.reviewedBy && `Approved by ${plan.reviewedBy} · ${plan.reviewedAt}`
        : plan.reviewNote
          ? `Sent back by ${plan.reviewedBy ?? 'a reviewer'} · ${plan.reviewedAt}`
          : taught
            ? null
            : 'Submit the plan when it is ready for the head coach to review.'

  return (
    <Box
      className="screen-only"
      px="lg"
      py="sm"
      bg={plan.status === 'submitted' ? 'yellow.0' : plan.reviewNote ? 'orange.0' : 'gray.0'}
      role="region"
      aria-label="Plan review"
    >
      <Stack gap="xs">
        <Group gap="sm" justify="space-between" wrap="wrap">
          <Group gap="xs" wrap="wrap" style={{ minWidth: 0, flex: '1 1 14rem' }}>
            <Badge variant="light" color={status.color} size="sm">
              {status.label}
            </Badge>
            {detail && (
              <Text size="xs" c="dimmed">
                {detail}
              </Text>
            )}
          </Group>
          <Group gap="xs">
            {plan.status === 'draft' && canSubmit && hasActivities && (
              <Button
                size="xs"
                leftSection={<IconSend size={14} />}
                loading={busy}
                onClick={() => post('class_lessons.submit_plan')}
              >
                Submit for review
              </Button>
            )}
            {plan.status !== 'approved' && canReview && hasActivities && (
              <Button
                size="xs"
                color="green"
                leftSection={<IconCheck size={14} />}
                loading={busy}
                onClick={() => post('class_lessons.approve_plan')}
              >
                Approve
              </Button>
            )}
            {plan.status === 'submitted' && canReview && !sendingBack && (
              <Button size="xs" variant="default" onClick={() => setSendingBack(true)}>
                Send back
              </Button>
            )}
          </Group>
        </Group>
        {plan.status === 'draft' && plan.reviewNote && (
          <Text size="sm">
            <Text span inherit fw={700}>
              Changes requested:{' '}
            </Text>
            {plan.reviewNote}
          </Text>
        )}
        {plan.log.length > 0 && (
          <Box>
            <Anchor
              component="button"
              size="xs"
              aria-expanded={showLog}
              onClick={() => setShowLog((current) => !current)}
            >
              {showLog ? 'Hide review log' : `Review log (${plan.log.length})`}
            </Anchor>
            <Collapse expanded={showLog}>
              <Stack gap={6} mt={6} component="ol" p={0} m={0} style={{ listStyle: 'none' }}>
                {plan.log.map((entry) => (
                  <Box component="li" key={entry.id}>
                    <Text size="xs">
                      <Text span inherit fw={700}>
                        {LOG_LABELS[entry.action]}
                      </Text>
                      <Text span inherit c="dimmed">
                        {' '}
                        · {entry.by ?? 'Former member'} · {entry.at}
                      </Text>
                    </Text>
                    {entry.note && (
                      <Text size="xs" style={{ whiteSpace: 'pre-wrap' }}>
                        {entry.note}
                      </Text>
                    )}
                  </Box>
                ))}
              </Stack>
            </Collapse>
          </Box>
        )}
        {sendingBack && (
          <Stack gap="xs">
            <Textarea
              label="What should the instructor change?"
              autosize
              minRows={2}
              value={note}
              onChange={(event) => setNote(event.currentTarget.value)}
            />
            <Group gap="xs">
              <Button
                size="xs"
                color="orange"
                loading={busy}
                onClick={() => post('class_lessons.send_back_plan', { note })}
              >
                Send back to instructor
              </Button>
              <Button size="xs" variant="subtle" onClick={() => setSendingBack(false)}>
                Cancel
              </Button>
            </Group>
          </Stack>
        )}
      </Stack>
    </Box>
  )
}
