import { Fragment } from 'react'
import type { LevelDraft } from '~/components/level_form'

export function LevelFields({ level, index }: { level: LevelDraft; index: number }) {
  return (
    <Fragment>
      {level.id !== undefined && (
        <input type="hidden" name={`levels[${index}][id]`} value={level.id} />
      )}
      <input type="hidden" name={`levels[${index}][name]`} value={level.name} />
      <input type="hidden" name={`levels[${index}][ageGroup]`} value={level.ageGroup} />
      <input type="hidden" name={`levels[${index}][description]`} value={level.description} />
      <input type="hidden" name={`levels[${index}][defaultFee]`} value={level.defaultFee} />
      <input type="hidden" name={`levels[${index}][classesCount]`} value={level.classesCount} />
      <input type="hidden" name={`levels[${index}][audience]`} value={level.audience} />
      {/* The link is only sent when it changed, so saving never re-syncs an untouched level. */}
      {`${level.curriculumId}|${level.stageCount}` !== level.savedLink && (
        <>
          <input type="hidden" name={`levels[${index}][curriculumId]`} value={level.curriculumId} />
          <input type="hidden" name={`levels[${index}][stageCount]`} value={level.stageCount} />
        </>
      )}
    </Fragment>
  )
}
