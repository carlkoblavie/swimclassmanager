import { usePage } from '@inertiajs/react'
import { IconTile, PathIcon, paths, SmallLabel, ui } from '~/components/curriculum/curriculum_ui'

/** The heading of a tree-layout area (Curriculum, Programs): owner name above the title. */
export default function ShellHeader({ title }: { title: string }) {
  const { activeOrganisation, activeSchool } = usePage().props as {
    activeOrganisation?: { name: string }
    activeSchool?: { name: string }
  }
  const owner = activeOrganisation?.name ?? activeSchool?.name

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
      <IconTile size={44} radius={13} bg="#eef3f9" fg="#3d6ea5">
        <PathIcon d={paths.waves} size={21} />
      </IconTile>
      <div style={{ minWidth: 0 }}>
        {owner && (
          <SmallLabel size={11} style={{ letterSpacing: '0.16em', display: 'block' }}>
            {owner}
          </SmallLabel>
        )}
        <h1
          style={{
            margin: '1px 0 0',
            fontSize: 26,
            fontWeight: 800,
            letterSpacing: '-0.025em',
            lineHeight: 1.2,
            color: ui.ink,
          }}
        >
          {title}
        </h1>
      </div>
    </div>
  )
}
