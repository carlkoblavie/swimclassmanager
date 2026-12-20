import { Form, Link } from '@adonisjs/inertia/react'
import {
  Alert,
  Anchor,
  Button,
  Card,
  Code,
  Container,
  Group,
  Input,
  List,
  Stack,
  Text,
  Title,
} from '@mantine/core'
import { IconAlertTriangle, IconArrowLeft, IconDownload, IconUpload } from '@tabler/icons-react'
import type { InertiaProps } from '~/types'

type PageProps = InertiaProps<{
  columns: string[]
  importErrors: string[]
}>

export default function SignupImport({ columns, importErrors }: PageProps) {
  return (
    <Container size="md" py="xl">
      <Stack gap="lg">
        <div>
          <Anchor component={Link} route="signups.index" size="sm" c="dimmed">
            <Group gap={4}>
              <IconArrowLeft size={14} />
              Sign-ups
            </Group>
          </Anchor>
          <Title order={1} mt="xs">
            Upload sign-ups
          </Title>
          <Text c="dimmed" maw={640} mt={4}>
            Add many sign-ups at once from a spreadsheet. Fill in the template — one row per learner
            — and upload it here. Rows with the same parent email become one sign-up.
          </Text>
        </div>

        <Card withBorder radius="md" p="lg">
          <Stack gap="sm">
            <Text fw={800}>1. Get the template</Text>
            <Text size="sm" c="dimmed">
              The Excel template has dropdowns for role, gender and relation, and checks dates and
              emails as you type. It also works in Google Sheets: upload it to Drive and open it
              with Google Sheets.
            </Text>
            <Group gap="sm">
              <Button
                component="a"
                href="/templates/signup-upload-template.xlsx"
                download
                leftSection={<IconDownload size={16} />}
              >
                Excel template (.xlsx)
              </Button>
              <Button
                component="a"
                href="/templates/signup-upload-template.csv"
                download
                variant="default"
                leftSection={<IconDownload size={16} />}
              >
                CSV template
              </Button>
            </Group>
          </Stack>
        </Card>

        <Card withBorder radius="md" p="lg">
          <Form route="signup_imports.store" encType="multipart/form-data">
            {({ processing, errors, progress }) => (
              <Stack gap="sm">
                <Text fw={800}>2. Upload the filled-in file</Text>
                <Text size="sm" c="dimmed">
                  Upload an .xlsx (from Excel, or Google Sheets via File → Download → Microsoft
                  Excel) or a .csv. Every row is checked first: if any row has a problem, nothing is
                  added. Learners already signed up under the same parent email are skipped. No
                  emails are sent.
                </Text>
                <Input.Wrapper label="Spreadsheet" error={errors.file} required>
                  <input
                    type="file"
                    name="file"
                    accept=".xlsx,.csv"
                    aria-label="Spreadsheet"
                    style={{ display: 'block', marginTop: 6 }}
                  />
                </Input.Wrapper>
                <Group justify="flex-end">
                  <Button type="submit" loading={processing} leftSection={<IconUpload size={16} />}>
                    {progress ? `Uploading ${Math.round(progress.percentage ?? 0)}%` : 'Upload'}
                  </Button>
                </Group>
              </Stack>
            )}
          </Form>
        </Card>

        {importErrors.length > 0 && (
          <Alert
            color="red"
            icon={<IconAlertTriangle size={18} />}
            title="Nothing was uploaded — fix these rows and upload again"
          >
            <List size="sm" spacing={2}>
              {importErrors.map((error) => (
                <List.Item key={error}>{error}</List.Item>
              ))}
            </List>
          </Alert>
        )}

        <Card withBorder radius="md" p="lg">
          <Stack gap="xs">
            <Text fw={800}>Columns</Text>
            <Text size="sm" c="dimmed">
              Keep the template&apos;s header row. Optional columns: registrant_role, message,
              relation_to_learner and swimming_experience. Everything else is required — write{' '}
              <Code>None</Code> in medical_info when there is nothing to note. Dates are{' '}
              <Code>YYYY-MM-DD</Code>.
            </Text>
            <Group gap={6}>
              {columns.map((column) => (
                <Code key={column}>{column}</Code>
              ))}
            </Group>
          </Stack>
        </Card>
      </Stack>
    </Container>
  )
}
