import type { HostKind } from '../data/types'

export const KIND_LABEL: Record<HostKind, string> = {
  core: 'Core switch',
  access: 'Access switch',
  firewall: 'Firewall',
  router: 'Router',
  server: 'Server',
  ap: 'Wi-Fi access point',
  other: 'Device',
}
