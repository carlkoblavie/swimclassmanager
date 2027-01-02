import type { ReactElement } from 'react'
import { useState } from 'react'
import { router } from '@inertiajs/react'
import { Alert, Button, Group, List, Stack, Text, Title } from '@mantine/core'
import { IconAlertCircle } from '@tabler/icons-react'
import type { Data } from '@generated/data'
import type { InertiaProps } from '~/types'
import AuthLayout from '~/layouts/auth'
import { urlFor } from '~/client'

type PageProps = InertiaProps<{
  problem: string | null
  request: {
    clientId: string
    redirectUri: string
    codeChallenge: string
    state: string | null
    clientName: string
    schoolName: string
    memberName: string
  } | null
}>

/** Where a member approves connecting an AI assistant, such as Claude, to Swim Class Manager. */
function AgentAuthorize({ problem, request }: PageProps) {
  const [sending, setSending] = useState<'allow' | 'deny' | null>(null)

  if (!request) {
    return (
      <Stack gap="lg">
        <Title order={1} className="auth-page-title">
          Can’t connect
        </Title>
        <Alert color="orange" icon={<IconAlertCircle size={18} />}>
          {problem}
        </Alert>
      </Stack>
    )
  }

  const decide = (decision: 'allow' | 'deny') =>
    router.post(
      urlFor('agent_oauth.decide'),
      { ...request, decision },
      { onStart: () => setSending(decision), onFinish: () => setSending(null) }
    )

  return (
    <Stack gap={24}>
      <Stack gap={8}>
        <Title order={1} className="auth-page-title">
          Connect {request.clientName}?
        </Title>
        <Text c="dimmed" fz="md">
          {request.clientName} will act as {request.memberName} at {request.schoolName}.
        </Text>
      </Stack>
      <List spacing="xs" size="sm">
        <List.Item>It can do what you can do in Swim Class Manager, and nothing more.</List.Item>
        <List.Item>It asks you in the chat before it changes anything.</List.Item>
        <List.Item>Every change is recorded under Settings → Agent access.</List.Item>
        <List.Item>You can disconnect it there at any time.</List.Item>
      </List>
      <Group grow>
        <Button variant="default" loading={sending === 'deny'} onClick={() => decide('deny')}>
          Cancel
        </Button>
        <Button loading={sending === 'allow'} onClick={() => decide('allow')}>
          Connect
        </Button>
      </Group>
    </Stack>
  )
}

;(AgentAuthorize as { layout?: (page: ReactElement<Data.SharedProps>) => ReactElement }).layout = (
  page
) => <AuthLayout>{page}</AuthLayout>

export default AgentAuthorize
