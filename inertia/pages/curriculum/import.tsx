import { useState } from 'react'
import { Form } from '@adonisjs/inertia/react'
import { Button } from '@mantine/core'
import type { InertiaProps } from '~/types'
import CurriculumShell, { type CurriculumTreeNode } from '~/components/curriculum/curriculum_shell'
import {
  classes,
  IconTile,
  Panel,
  PathIcon,
  paths,
  plural,
  SmallLabel,
  ui,
} from '~/components/curriculum/curriculum_ui'

type PageProps = InertiaProps<{
  tree: CurriculumTreeNode[]
  levels: { id: number; label: string; stageCount: number }[]
}>

export default function CurriculumImportPage({ tree, levels }: PageProps) {
  const [levelId, setLevelId] = useState<number | null>(null)

  return (
    <CurriculumShell tree={tree} selected={{}} breadcrumbs={[{ label: 'Import from a Program' }]}>
      <Panel>
        <div
          style={{
            padding: '18px 20px',
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            borderBottom: `1px solid ${ui.divider}`,
          }}
        >
          <IconTile size={44} radius={12} bg={ui.tile} fg="#5c6b82">
            <PathIcon d={paths.import} size={20} />
          </IconTile>
          <div style={{ flex: 1, minWidth: 0 }}>
            <SmallLabel>New draft curriculum</SmallLabel>
            <h2
              style={{
                margin: '2px 0 0',
                fontSize: 21,
                fontWeight: 800,
                letterSpacing: '-0.02em',
                lineHeight: 1.3,
              }}
            >
              Import from a Program
            </h2>
          </div>
        </div>

        <Form route="curriculum_imports.store">
          {({ processing, errors }) => (
            <div style={{ padding: '16px 20px 20px' }}>
              <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.5, color: ui.muted }}>
                Each stage of the Level becomes a stage with the Level stage&apos;s skills to cover,
                and as many empty classes as the stage has. You then add skills to each class. The
                Program itself is not changed.
              </p>

              <fieldset style={{ margin: '16px 0 0', padding: 0, border: 0 }}>
                <legend style={{ padding: 0, marginBottom: 8 }}>
                  <SmallLabel size={10} color={ui.label}>
                    Program level
                  </SmallLabel>
                </legend>
                {levels.length === 0 && (
                  <span style={{ fontSize: 13, color: ui.faint }}>No Program Levels yet</span>
                )}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {levels.map((level) => {
                    const chosen = level.id === levelId
                    return (
                      <label
                        key={level.id}
                        className={classes.card}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 12,
                          padding: '12px 14px',
                          borderRadius: 12,
                          border: `1px solid ${chosen ? '#b9d4f1' : ui.border}`,
                          background: chosen ? '#f5f9fe' : '#fff',
                          cursor: 'pointer',
                        }}
                      >
                        <input
                          type="radio"
                          name="levelId"
                          value={level.id}
                          checked={chosen}
                          onChange={() => setLevelId(level.id)}
                          style={{ accentColor: ui.link, margin: 0 }}
                        />
                        <span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 700 }}>
                          {level.label}
                        </span>
                        <span style={{ flex: 'none', fontSize: 12, color: ui.faint }}>
                          {plural(level.stageCount, 'stage', 'stages')}
                        </span>
                      </label>
                    )
                  })}
                </div>
                {errors.levelId && (
                  <span style={{ display: 'block', marginTop: 6, fontSize: 12, color: '#c92a2a' }}>
                    {errors.levelId}
                  </span>
                )}
              </fieldset>

              <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end' }}>
                <Button type="submit" radius="md" loading={processing} disabled={!levelId}>
                  Import
                </Button>
              </div>
            </div>
          )}
        </Form>
      </Panel>
    </CurriculumShell>
  )
}
