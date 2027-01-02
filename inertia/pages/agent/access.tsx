import { useState } from 'react'
import { Form } from '@adonisjs/inertia/react'
import { Button, Card, Container, Group, Modal, Stack, Text, Title } from '@mantine/core'
import type { InertiaProps } from '~/types'

type Connection = {
  id: number
  name: string
  connectedOn: string
  lastUsed: string | null
  expired: boolean
}

type PageProps = InertiaProps<{
  connections: Connection[]
  actions: Array<{ id: number; at: string; summary: string; connection: string }>
}>

/** Settings → Agent access: connected AI assistants, disconnecting them, and what they changed. */
export default function AgentAccess({ connections, actions }: PageProps) {
  const [disconnecting, setDisconnecting] = useState<Connection | null>(null)

  return (
    <Container size="md" py="lg">
      <Stack gap="lg">
        <div>
          <Title order={2}>Agent access</Title>
          <Text c="dimmed" size="sm">
            AI assistants you’ve connected act as you, with your permissions, and ask you in the
            chat before changing anything. To connect Claude, add Swim Class Manager as a custom
            connector in Claude’s settings and sign in.
          </Text>
        </div>

        <Card withBorder radius="lg" padding={0}>
          <Text fw={700} px="md" py="sm">
            Connections
          </Text>
          {connections.length === 0 ? (
            <Text size="sm" c="dimmed" px="md" pb="md">
              No assistants are connected.
            </Text>
          ) : (
            connections.map((connection) => (
              <Group
                key={connection.id}
                className="list-row"
                justify="space-between"
                wrap="wrap"
                gap="sm"
              >
                <div style={{ minWidth: 0, flex: '1 1 240px' }}>
                  <Text fw={600} size="sm">
                    {connection.name}
                  </Text>
                  <Text size="xs" c={connection.expired ? 'orange.8' : 'dimmed'}>
                    Connected {connection.connectedOn}
                    {connection.lastUsed
                      ? ` · last used ${connection.lastUsed}`
                      : ' · not used yet'}
                    {connection.expired ? ' · expired, connect again' : ''}
                  </Text>
                </div>
                <Button
                  variant="subtle"
                  color="red"
                  size="compact-sm"
                  onClick={() => setDisconnecting(connection)}
                >
                  Disconnect
                </Button>
              </Group>
            ))
          )}
        </Card>

        <Card withBorder radius="lg" padding={0}>
          <Text fw={700} px="md" py="sm">
            Action log
          </Text>
          {actions.length === 0 ? (
            <Text size="sm" c="dimmed" px="md" pb="md">
              Changes an assistant makes for you will appear here.
            </Text>
          ) : (
            actions.map((action) => (
              <div key={action.id} className="list-row">
                <Text size="sm">{action.summary}</Text>
                <Text size="xs" c="dimmed">
                  {action.at} · {action.connection}
                </Text>
              </div>
            ))
          )}
        </Card>
      </Stack>

      <Modal
        opened={disconnecting !== null}
        onClose={() => setDisconnecting(null)}
        title={disconnecting ? `Disconnect ${disconnecting.name}?` : ''}
        centered
      >
        {disconnecting && (
          <Form
            route="agent_access.revoke"
            routeParams={{ id: disconnecting.id }}
            options={{ preserveScroll: true }}
            onSuccess={() => setDisconnecting(null)}
          >
            {({ processing }) => (
              <Stack gap="md">
                <Text size="sm">
                  It stops working straight away. You can connect it again by signing in from the
                  assistant.
                </Text>
                <Group justify="flex-end" gap="sm">
                  <Button type="button" variant="default" onClick={() => setDisconnecting(null)}>
                    Cancel
                  </Button>
                  <Button type="submit" color="red" loading={processing}>
                    Disconnect
                  </Button>
                </Group>
              </Stack>
            )}
          </Form>
        )}
      </Modal>
    </Container>
  )
}
