const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

/** Compares names so "Class 2" comes before "Class 10". */
export function byName(a: string, b: string) {
  return collator.compare(a, b)
}
