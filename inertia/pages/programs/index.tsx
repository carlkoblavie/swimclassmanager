import type { Data } from '@generated/data'
import type { InertiaProps, ProgramTreeNode, ProgramTreeSelection } from '~/types'
import ProgramsLanding from '~/components/programs/programs_landing'
import ProgramsShell from '~/components/programs/programs_shell'

type PageProps = InertiaProps<{
  tree: ProgramTreeNode[]
  termOptions: Data.SwimYear[]
  selectedTermId: number | null
  selected: ProgramTreeSelection
  programs: Data.Program.Variants['forCard'][]
}>

export default function ProgramsIndex({
  tree,
  termOptions,
  selectedTermId,
  selected,
  programs,
}: PageProps) {
  return (
    <ProgramsShell
      tree={tree}
      termOptions={termOptions}
      selectedTermId={selectedTermId}
      selected={selected}
      breadcrumbs={[]}
    >
      <ProgramsLanding programs={programs} termId={selectedTermId} />
    </ProgramsShell>
  )
}
