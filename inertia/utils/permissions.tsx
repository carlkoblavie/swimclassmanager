import { usePage } from '@inertiajs/react'
import { type ReactNode } from 'react'

/**
 * Whether the current user holds the permission key — or any of the keys, when given a list.
 * Reads the `userPermissions` shared prop.
 */
export function useCan(action: string | string[]): boolean {
  const { userPermissions } = usePage<{ userPermissions?: string[] }>().props
  const held = userPermissions ?? []
  return (Array.isArray(action) ? action : [action]).some((key) => held.includes(key))
}

/**
 * Renders its children only when the current user holds the given permission
 * key (or any of the keys, when given a list).
 */
export function Guard({ for: action, children }: { for: string | string[]; children: ReactNode }) {
  if (!useCan(action)) {
    return null
  }

  return <>{children}</>
}
