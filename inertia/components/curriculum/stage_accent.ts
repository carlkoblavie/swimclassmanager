/**
 * Stage accents for the curriculum views. Stages cycle teal, blue, purple.
 * `color` fills shapes (bars, rings, borders); `text` is a darker shade of the
 * same hue for text and for white text on a filled circle (at least 4.5:1);
 * `tint` is the pale background behind accent text.
 */
export type StageAccent = { color: string; text: string; tint: string }

const ACCENTS: StageAccent[] = [
  { color: '#2f8f7f', text: '#256f62', tint: '#e3f4f1' },
  { color: '#3b74d8', text: '#2f64bd', tint: '#e5effb' },
  { color: '#6c5bd0', text: '#5f4fc4', tint: '#eeebfa' },
]

/** The accent of the stage at this 1-based position. */
export function stageAccent(num: number): StageAccent {
  return ACCENTS[(Math.max(num, 1) - 1) % ACCENTS.length]
}
