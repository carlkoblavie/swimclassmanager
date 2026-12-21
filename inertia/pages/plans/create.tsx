import { Container } from '@mantine/core'
import PlanForm, { type PlanLevelOption } from '~/components/plan_form'
import type { InertiaProps } from '~/types'

type PageProps = InertiaProps<{
  levelOptions: PlanLevelOption[]
  levelId: number | null
}>

export default function CreatePlan({ levelOptions, levelId }: PageProps) {
  return (
    <Container size="md" py="xl">
      <PlanForm
        title="Add a plan"
        intro="A plan is what the website sells: a price for a number of lessons in a cohort Level."
        levelOptions={levelOptions}
        initial={{
          levelId,
          name: '',
          description: null,
          lessonsPerCycle: null,
          price: null,
          position: null,
          schoolPrice: null,
          availableAtSchool: true,
          isActive: true,
        }}
      />
    </Container>
  )
}
