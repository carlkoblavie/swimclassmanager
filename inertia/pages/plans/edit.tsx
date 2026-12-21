import { Container } from '@mantine/core'
import type { Data } from '@generated/data'
import PlanForm, { type PlanLevelOption } from '~/components/plan_form'
import type { InertiaProps } from '~/types'

type PageProps = InertiaProps<{
  plan: Data.Plan.Variants['forEdit']
  levelOptions: PlanLevelOption[]
  levelLocked: boolean
}>

export default function EditPlan({ plan, levelOptions, levelLocked }: PageProps) {
  return (
    <Container size="md" py="xl">
      <PlanForm
        title="Edit plan"
        intro="Changes apply to new purchases; existing enrolments keep the price they paid."
        planId={plan.id}
        levelOptions={levelOptions}
        levelLocked={levelLocked}
        initial={{
          levelId: plan.levelId,
          name: plan.name,
          description: plan.description,
          lessonsPerCycle: plan.lessonsPerCycle,
          price: plan.price,
          position: plan.position,
          schoolPrice: plan.schoolPrice,
          availableAtSchool: plan.availableAtSchool,
          isActive: plan.isActive,
        }}
      />
    </Container>
  )
}
