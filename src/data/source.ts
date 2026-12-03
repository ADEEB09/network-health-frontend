import { createDemoSource } from './demo'
import { createLiveSource } from './live'
import type { DataMode, DataSource } from './types'

// One instance per mode for the lifetime of the page, so switching back and forth is instant
// and a Live session survives a detour through Demo.
const sources: Partial<Record<DataMode, DataSource>> = {}

export function getSource(mode: DataMode): DataSource {
  sources[mode] ??= mode === 'demo' ? createDemoSource() : createLiveSource()
  return sources[mode]!
}
