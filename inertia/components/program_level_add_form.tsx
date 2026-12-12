import { Fragment, useEffect, useRef, useState } from 'react'
import { Form } from '@adonisjs/inertia/react'
import type { Data } from '@generated/data'
import LevelForm, { type CurriculumChoice, type LevelDraft } from '~/components/level_form'

export function levelDraftFromLevel(level: Data.Level): LevelDraft {
  return {
    id: level.id,
    code: level.code,
    name: level.name,
    ageGroup: level.ageGroup,
    description: level.description,
    defaultFee: String(level.defaultFee.raw / 100),
    classesCount: String(level.classesCount ?? ''),
    audience: level.audience,
    curriculumId: level.curriculum ? String(level.curriculum.id) : '',
    stageCount: level.curriculum && level.stageCount ? String(level.stageCount) : '',
    savedLink: `${level.curriculum?.id ?? ''}|${level.curriculum ? (level.stageCount ?? '') : ''}`,
    stages: level.stages.map((stage) => ({ name: stage.name, position: stage.position })),
  }
}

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

export default function ProgramLevelAddForm({
  program,
  curriculumOptions,
  onCancel,
  onSuccess,
}: {
  program: Data.Program
  curriculumOptions: CurriculumChoice[]
  onCancel: () => void
  onSuccess: () => void
}) {
  const [newLevel, setNewLevel] = useState<LevelDraft | null>(null)
  const submitRef = useRef<HTMLButtonElement>(null)
  const levels = [...program.levels.map(levelDraftFromLevel), ...(newLevel ? [newLevel] : [])]

  useEffect(() => {
    if (newLevel) {
      submitRef.current?.click()
    }
  }, [newLevel])

  return (
    <Form route="programs.update" routeParams={{ id: program.id }} onSuccess={onSuccess}>
      {() => (
        <>
          <input type="hidden" name="name" value={program.name} />
          <input type="hidden" name="description" value={program.description} />
          <input type="hidden" name="redirectTo" value="back" />
          {levels.map((level, index) => (
            <LevelFields key={`${level.id ?? 'new'}-${index}`} level={level} index={index} />
          ))}
          <LevelForm
            curriculumOptions={curriculumOptions}
            onCancel={onCancel}
            onSave={setNewLevel}
          />
          <button ref={submitRef} type="submit" hidden>
            Save
          </button>
        </>
      )}
    </Form>
  )
}
