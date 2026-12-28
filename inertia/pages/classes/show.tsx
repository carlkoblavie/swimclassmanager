import { Container } from '@mantine/core'
import { urlFor } from '~/client'
import type { InertiaProps } from '~/types'
import ClassPageBody, { type ClassPage } from '~/components/classes/class_page_body'

type PageProps = InertiaProps<
  ClassPage & {
    // Whether the program and Level open in the Programs tree for this member.
    linksToTree: boolean
  }
>

/**
 * A class on its own page: for members who can't open Programs (parents, class.view only),
 * and for cancelled classes. Everyone else sees it in the Programs tree.
 */
export default function ClassShow({
  swimmingClass,
  activityBank,
  lessonPhases,
  lessonSkillBank,
  canManageLessons,
  linksToTree,
}: PageProps) {
  return (
    <Container className="lesson-print-page" size="lg" py="xl">
      <ClassPageBody
        standalone
        linksToTree={linksToTree}
        swimmingClass={swimmingClass}
        activityBank={activityBank}
        lessonPhases={lessonPhases}
        lessonSkillBank={lessonSkillBank}
        canManageLessons={canManageLessons}
        lessonHref={(query) =>
          urlFor('swimming_classes.show', { id: swimmingClass.id }, { qs: query })
        }
      />
    </Container>
  )
}
