import type { Severity } from '../data/types'

export const SEVERITY_NAMES: Record<Severity, string> = {
  0: 'Not classified',
  1: 'Information',
  2: 'Warning',
  3: 'Average',
  4: 'High',
  5: 'Disaster',
}

/** Most severe first, for lists and breakdowns. */
export const SEVERITY_ORDER: Severity[] = [5, 4, 3, 2, 1, 0]
