import { urlFor } from '~/client'

/** The tree node a Programs page link opens; `classId` is a curriculum class within `levelId`. */
export type ProgramsNode = {
  programId?: number
  levelId?: number
  stageId?: number
  classId?: number
  // On a class: the lesson to focus, or to open for editing.
  lessonId?: number
  editLessonId?: number
}

/** The Programs page with `node` selected, keeping the selected term. */
export function programsHref(node: ProgramsNode, termId: number | null): string {
  const qs: Record<string, number> = {}
  if (termId !== null) {
    qs.termId = termId
  }
  for (const [key, value] of Object.entries(node)) {
    if (value !== undefined) {
      qs[key] = value
    }
  }
  return urlFor('programs.index', {}, { qs })
}
