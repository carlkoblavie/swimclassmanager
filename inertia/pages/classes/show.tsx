import { Container } from '@mantine/core'
import { urlFor } from '~/client'
import type { InertiaProps } from '~/types'
import ClassPageBody, { type ClassPage } from '~/components/classes/class_page_body'

type PageProps = InertiaProps<ClassPage>

/**
 * A class on its own page: for members who can't open Programs (parents, class.view only),
 * and for cancelled classes. Everyone else sees it in the Programs tree.
 */
export default function ClassShow({
  swimmingClass,
  activityBank,
  lessonSkillBank,
  canManageLessons,
}: PageProps) {
  return (
    <Container className="lesson-print-page" size="lg" py="xl">
      <ClassPageBody
        standalone
        swimmingClass={swimmingClass}
        activityBank={activityBank}
        lessonSkillBank={lessonSkillBank}
        canManageLessons={canManageLessons}
        lessonHref={(query) =>
          urlFor('swimming_classes.show', { id: swimmingClass.id }, { qs: query })
        }
      />
    </Container>
  )
}
