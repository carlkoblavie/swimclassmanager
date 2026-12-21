import { useState } from 'react'
import {
  Button,
  Card,
  Checkbox,
  Switch,
  Group,
  NativeSelect,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core'
import { Form, Link } from '@adonisjs/inertia/react'
import { urlFor } from '~/client'

export type PlanLevelOption = { value: string; label: string }

export type PlanFormValues = {
  levelId: number | null
  name: string
  description: string | null
  lessonsPerCycle: number | null
  price: number | null
  position: number | null
  schoolPrice: number | null
  availableAtSchool: boolean
  isActive: boolean
}

function asText(value: number | string | null): string {
  return value === null ? '' : String(value)
}

/** The fields of a plan; shared by the new and edit pages. */
function PlanFields({
  initial,
  levelOptions,
  levelLocked,
  errors,
}: {
  initial: PlanFormValues
  levelOptions: PlanLevelOption[]
  levelLocked: boolean
  errors: Record<string, string>
}) {
  const [available, setAvailable] = useState(initial.availableAtSchool)
  const [onSale, setOnSale] = useState(initial.isActive)
  const lockedLevel = levelOptions.find((option) => option.value === asText(initial.levelId))

  return (
    <Stack gap="lg">
      <Card>
        <Stack gap="md">
          <Title order={2} fz="lg">
            What the website sells
          </Title>
          <TextInput
            label="Plan name"
            name="name"
            defaultValue={initial.name}
            placeholder="Watersmart · Half"
            error={errors.name}
            maxLength={80}
          />
          {levelLocked ? (
            <div>
              <input type="hidden" name="levelId" value={asText(initial.levelId)} />
              <Text size="sm" fw={500}>
                Cohort level
              </Text>
              <Text size="sm">{lockedLevel?.label ?? ''}</Text>
              <Text size="xs" c="dimmed">
                This plan has been bought, so its cohort level can&apos;t change.
              </Text>
            </div>
          ) : (
            <NativeSelect
              label="Cohort level"
              description="Buying this plan enrols the learner into this Level's cohort."
              name="levelId"
              defaultValue={asText(initial.levelId)}
              error={errors.levelId}
              data={[{ value: '', label: 'Choose a level' }, ...levelOptions]}
            />
          )}
          <Group gap="md" align="flex-start" grow>
            <TextInput
              label="Lessons per cycle"
              name="lessonsPerCycle"
              type="number"
              min={1}
              max={200}
              defaultValue={asText(initial.lessonsPerCycle)}
              error={errors.lessonsPerCycle}
            />
            <TextInput
              label="Price (GHS)"
              name="price"
              type="number"
              min={0}
              step="0.01"
              defaultValue={asText(initial.price)}
              error={errors.price}
            />
            <TextInput
              label="Order"
              description="Lower numbers are listed first."
              name="position"
              type="number"
              min={0}
              defaultValue={asText(initial.position)}
              error={errors.position}
            />
          </Group>
          <Switch
            label="On sale"
            description="Off takes the plan off the website at every school."
            name="isActive"
            value="true"
            checked={onSale}
            onChange={(event) => setOnSale(event.currentTarget.checked)}
          />
          <Textarea
            label="Description"
            name="description"
            defaultValue={initial.description ?? ''}
            error={errors.description}
            autosize
            minRows={2}
          />
        </Stack>
      </Card>

      <Card>
        <Stack gap="md">
          <div>
            <Title order={2} fz="lg">
              At this school
            </Title>
            <Text c="dimmed" size="sm">
              Your school&apos;s own price and whether the website sells this plan here.
            </Text>
          </div>
          <TextInput
            label="Price at this school (GHS)"
            description="Leave empty to charge the plan's price."
            name="schoolPrice"
            type="number"
            min={0}
            step="0.01"
            defaultValue={asText(initial.schoolPrice)}
            error={errors.schoolPrice}
            w={280}
          />
          <Checkbox
            label="On the website at this school"
            name="availableAtSchool"
            value="true"
            checked={available}
            onChange={(event) => setAvailable(event.currentTarget.checked)}
          />
        </Stack>
      </Card>
    </Stack>
  )
}

/** The new/edit plan page: a header with Save, then the plan's fields. */
export default function PlanForm({
  title,
  intro,
  initial,
  levelOptions,
  planId,
  levelLocked = false,
}: {
  title: string
  intro: string
  initial: PlanFormValues
  levelOptions: PlanLevelOption[]
  planId?: number
  levelLocked?: boolean
}) {
  const body = (errors: Record<string, string>, processing: boolean) => (
    <Stack gap="lg">
      <Group justify="space-between" align="flex-start">
        <div>
          <Title order={1}>{title}</Title>
          <Text c="dimmed" size="sm">
            {intro}
          </Text>
        </div>
        <Group gap="sm">
          <Button component={Link} href={urlFor('plans.index')} variant="default">
            Cancel
          </Button>
          <Button type="submit" loading={processing}>
            Save plan
          </Button>
        </Group>
      </Group>
      <PlanFields
        initial={initial}
        levelOptions={levelOptions}
        levelLocked={levelLocked}
        errors={errors}
      />
    </Stack>
  )

  return planId === undefined ? (
    <Form route="plans.store">{({ errors, processing }) => body(errors, processing)}</Form>
  ) : (
    <Form route="plans.update" routeParams={{ id: planId }}>
      {({ errors, processing }) => body(errors, processing)}
    </Form>
  )
}
