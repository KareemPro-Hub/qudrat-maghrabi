import { createContext, useContext } from 'react'
import type { CourseSubject } from '../../types'

export type AdminViewScope = 'all' | CourseSubject

export interface AdminScopeValue {
  /** Selected scope for platform owner ('all' | 'quantitative' | 'verbal'); fixed to staff_subject for other staff. */
  scope: AdminViewScope
  setScope: (next: AdminViewScope) => void
  /** True only for the platform owner (role === 'admin' && !staff_subject). */
  isPlatformOwner: boolean
  /** True only for the verbal teacher account (staff_subject === 'verbal'). */
  isVerbalStaff: boolean
  /** Always false now that the platform owner has full edit access across both subjects. */
  isOwnerVerbalReadOnly: boolean
  /** The staff account's own writable subject. */
  ownSubject: CourseSubject
  /** Helper to check if a given subject row is editable by the current user in the active view. */
  canMutateSubject: (subject?: CourseSubject | null) => boolean
  /** Helper to check if a given subject matches the currently active view filter. */
  matchesScope: (subject?: CourseSubject | null) => boolean
}

const defaultValue: AdminScopeValue = {
  scope: 'quantitative',
  setScope: () => {},
  isPlatformOwner: false,
  isVerbalStaff: false,
  isOwnerVerbalReadOnly: false,
  ownSubject: 'quantitative',
  canMutateSubject: () => true,
  matchesScope: () => true,
}

export const AdminScopeContext = createContext<AdminScopeValue>(defaultValue)

export function useAdminScope() {
  return useContext(AdminScopeContext)
}

export function subjectLabel(subject?: CourseSubject | null): string {
  return subject === 'verbal' ? 'اللفظي' : 'الكمي'
}

export function scopeDisplayLabel(scope: AdminViewScope): string {
  if (scope === 'all') return 'المنصة كاملة (الكمي واللفظي)'
  if (scope === 'verbal') return 'قسم اللفظي'
  return 'قسم الكمي'
}
