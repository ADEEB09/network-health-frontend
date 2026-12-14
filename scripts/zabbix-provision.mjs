#!/usr/bin/env node
// Network Health: Zabbix provisioning.
//
// Reads a network config (sites, IP ranges, key devices) and makes Zabbix monitor it the
// way the dashboard expects. Safe to run again after editing the config: it creates what
// is missing and updates what it manages, and never deletes anything.
//
//   ZABBIX_URL=http://zabbix.internal:8080  ZABBIX_TOKEN=...  SNMP_COMMUNITY=...  \
//     node scripts/zabbix-provision.mjs deploy/network.json [--dry-run]
//
// Auth: ZABBIX_TOKEN (an API token, recommended) or ZABBIX_USER + ZABBIX_PASSWORD.
//
// What it sets up (everything it owns is named "Network Health: ..."):
//   - Host groups: "Sites/<site>" for location, "Network/<type>" for device type.
//   - Template "Network Health ICMP": ping reachability, loss and latency, with an
//     "Unreachable" trigger. Used for devices without SNMP. (SNMP templates already ping.)
//   - Per site: a discovery rule over its IP ranges (ICMP + SNMPv2 sysName) and two
//     discovery actions: anything that answers ping is added with the ICMP template;
//     anything that answers SNMP gets the site's SNMP template instead.
//   - Key devices listed in the config, created with the right interface and template.
//   - Optional: agent auto-registration for Linux and Windows servers.
//   - Global macro {$SNMP_COMMUNITY}, stored as a secret.
//   - Optional ("alerts" in the config): email alerts. An SMTP media type, the recipients
//     added as email media on a Zabbix user, and a trigger action that mails them when a
//     problem at or above a severity starts, and again when it is resolved.
//   - Monitor self-check: host "Network Health monitor" pings a few key devices every 30s.
//     If none answer, the monitor itself has lost the network: it raises one problem, and
//     every "unreachable" trigger of the templates in use depends on it, so you get one
//     alert instead of a false "Unreachable" for every device.
//   - Optional ("services" in the config): software discovery. Each site's discovery rule
//     also tries a list of TCP ports. Every open port found gets a service template
//     ("Network Health service <port>") on that machine: checked every minute, with a
//     response time and a "<name> is down" problem after three failed checks in a row.

import { readFileSync } from 'node:fs'

const args = process.argv.slice(2)
const DRY = args.includes('--dry-run')
const configPath = args.find((a) => !a.startsWith('--'))
if (!configPath) fail('Usage: node scripts/zabbix-provision.mjs <network.json> [--dry-run]')

const PREFIX = 'Network Health: '
const ICMP_TEMPLATE = 'Network Health ICMP'
const TEMPLATE_GROUP = 'Templates/Network Health'

// Device type -> host group (the dashboard reads the type from the group name).
const TYPE_GROUP = {
  core: 'Network/Core',
  switch: 'Network/Switches',
  router: 'Network/Routers',
  firewall: 'Network/Firewalls',
  ap: 'Network/Wireless',
  server: 'Servers',
  other: 'Network/Other',
}

// Discovery check / service types (Zabbix API).
const CHECK_TCP = 8
const CHECK_SNMPV2 = 11
const CHECK_ICMP = 12
// Action condition types and operation types.
const COND_SERVICE_TYPE = 8
const COND_SERVICE_PORT = 9
const COND_STATUS = 10
const COND_DRULE = 18
const COND_HOST_METADATA = 24
const OP_ADD_HOST = 2
const OP_ADD_GROUP = 4
const OP_LINK_TEMPLATE = 6
const OP_UNLINK_TEMPLATE = 7
const COND_TRIGGER_SEVERITY = 4
const OP_SEND_MESSAGE = 0
const OP_NOTIFY_ALL_INVOLVED = 11

// Software looked for on every machine when "services" is in the config. The check is how
// Zabbix tests the port every minute:
//   ssh   reads the SSH banner          http  sends an HTTP request, any HTTP answer is up
//   tcp   the port accepts a connection (used for HTTPS too: a TLS check by IP has no host
//         name, and many web servers refuse a handshake without one)
// Ports in the config's "services.ports" are added to this list, or rename/override it.
// Desktop ports (445 file sharing, 3389 Remote Desktop) are left out on purpose: every PC
// has them, and each PC switched off at night would raise a "down" problem. Add them in
// the config for servers that need them.
const DEFAULT_SERVICES = {
  21: { name: 'FTP', check: 'tcp' },
  22: { name: 'SSH', check: 'ssh' },
  25: { name: 'Mail (SMTP)', check: 'tcp' },
  53: { name: 'DNS', check: 'tcp' },
  80: { name: 'Web', check: 'http' },
  389: { name: 'LDAP', check: 'tcp' },
  443: { name: 'Web (HTTPS)', check: 'tcp' },
  587: { name: 'Mail submission', check: 'tcp' },
  631: { name: 'Printer (IPP)', check: 'tcp' },
  1433: { name: 'SQL Server', check: 'tcp' },
  3306: { name: 'MySQL', check: 'tcp' },
  5432: { name: 'PostgreSQL', check: 'tcp' },
  6379: { name: 'Redis', check: 'tcp' },
  8080: { name: 'Web', check: 'http' },
  8443: { name: 'Web (HTTPS)', check: 'tcp' },
  9100: { name: 'Printer', check: 'tcp' },
  27017: { name: 'MongoDB', check: 'tcp' },
}
const SERVICE_CHECKS = ['tcp', 'http', 'ssh']
const SERVICE_TEMPLATE = (port) => `Network Health service ${port}`

// Zabbix trigger severities, and SMTP connection security modes.
const SEVERITY = { information: 1, warning: 2, average: 3, high: 4, disaster: 5 }
const SMTP_SECURITY = { none: 0, starttls: 1, ssl: 2 }

// ---------------------------------------------------------------------------------------
// Config

const config = JSON.parse(readFileSync(configPath, 'utf8'))
const sites = config.sites ?? []
const devices = config.devices ?? []
const community = resolveSecret(config.snmpCommunity)

for (const s of sites) {
  if (!s.name) fail('Every site needs a "name".')
  if (!Array.isArray(s.ranges) || !s.ranges.length) fail(`Site "${s.name}" needs "ranges", e.g. ["10.0.0.0/24"].`)
}
for (const d of devices) {
  if (!d.name || !d.ip) fail('Every device needs "name" and "ip".')
  if (d.site && !sites.some((s) => s.name === d.site)) fail(`Device "${d.name}" uses unknown site "${d.site}".`)
  if (d.type && !TYPE_GROUP[d.type]) fail(`Device "${d.name}": type must be one of ${Object.keys(TYPE_GROUP).join(', ')}.`)
}

// Monitor self-check targets: "monitor": { "checkIps": [...] }, else the key network
// devices (core, router, firewall, switch). Two or more on different devices is best.
const MONITOR_HOST = 'Network Health monitor'
const MONITOR_TYPES = ['core', 'router', 'firewall', 'switch']
const monitorIps = [
  ...new Set(
    config.monitor?.checkIps ??
      MONITOR_TYPES.flatMap((t) => devices.filter((d) => d.type === t).map((d) => d.ip)).slice(0, 3),
  ),
]
if (config.monitor?.checkIps && !Array.isArray(config.monitor.checkIps)) fail('monitor.checkIps must be a list of IPs.')

// "services": { "ports": { "4000": "OMS backend", "8443": { "name": "OMS", "check": "tcp" } },
//               "defaults": true, "interval": "1m" }
// A port maps to a name, or to { name, check }. "defaults": false scans only the listed ports.
const servicesConfig = config.services ?? null
const services = new Map()
if (servicesConfig) {
  if (typeof servicesConfig !== 'object' || Array.isArray(servicesConfig)) fail('"services" must be an object, e.g. { "ports": { "443": "HRMS" } }.')
  if (servicesConfig.defaults !== false) for (const [p, s] of Object.entries(DEFAULT_SERVICES)) services.set(Number(p), { ...s })
  for (const [p, v] of Object.entries(servicesConfig.ports ?? {})) {
    if (p.startsWith('$')) continue
    const port = Number(p)
    if (!Number.isInteger(port) || port < 1 || port > 65535) fail(`services.ports: "${p}" is not a port number (1-65535).`)
    const given = typeof v === 'string' ? { name: v } : v
    if (!given || typeof given !== 'object' || (given.name !== undefined && typeof given.name !== 'string')) {
      fail(`services.ports "${p}": use a name ("HRMS") or { "name": "HRMS", "check": "tcp" }.`)
    }
    const known = services.get(port) ?? { name: `Port ${port}`, check: 'tcp' }
    const svc = { name: (given.name ?? known.name).trim(), check: given.check ?? known.check }
    if (!svc.name) fail(`services.ports "${p}": the name is empty.`)
    if (!SERVICE_CHECKS.includes(svc.check)) fail(`services.ports "${p}": check must be one of ${SERVICE_CHECKS.join(', ')}.`)
    services.set(port, svc)
  }
  if (!services.size) fail('"services" lists no ports (and "defaults" is false).')
}
const serviceInterval = servicesConfig?.interval || '1m'
const servicePortList = [...services.keys()].sort((a, b) => a - b).join(',')
if (servicePortList.length > 255) fail(`services: too many ports for one discovery check (${servicePortList.length} of 255 characters). Remove some.`)
// Port -> service template id, filled in before the sites need it.
const serviceTemplates = new Map()

const alerts = config.alerts ?? null
if (alerts) {
  // Any SMTP field may be "env:NAME", so the address and password can stay out of the file.
  const smtp = (alerts.smtp = Object.fromEntries(Object.entries(alerts.smtp ?? {}).map(([k, v]) => [k, resolveEnv(v)])))
  if (!smtp.server || !smtp.from) fail('alerts.smtp needs "server" and "from" (set, or the env variable they name is set).')
  if (smtp.security && !(smtp.security in SMTP_SECURITY)) fail(`alerts.smtp.security must be one of ${Object.keys(SMTP_SECURITY).join(', ')}.`)
  if (!Array.isArray(alerts.recipients) || !alerts.recipients.length) fail('alerts needs "recipients", e.g. ["ops@company.com"].')
  if (alerts.minSeverity && !(alerts.minSeverity in SEVERITY)) fail(`alerts.minSeverity must be one of ${Object.keys(SEVERITY).join(', ')}.`)
  if (smtp.username && !smtp.password) fail('alerts.smtp.password is not set. Use "env:SMTP_PASSWORD" and set that variable.')
}

/**
 * Zabbix accepts single IPs, CIDR (10.0.0.0/24) and last-octet ranges (10.0.0.1-254).
 * Also accept the friendlier "10.0.0.1-10.0.0.254" and convert it.
 */
function normalizeRange(r) {
  const s = String(r).trim()
  const full = s.match(/^(\d+\.\d+\.\d+)\.(\d+)\s*-\s*(\d+\.\d+\.\d+)\.(\d+)$/)
  if (!full) return s
  if (full[1] !== full[3]) fail(`Range "${s}" spans more than one /24. Split it, or use CIDR like 10.0.0.0/16.`)
  return `${full[1]}.${full[2]}-${full[4]}`
}

function resolveSecret(v) {
  if (typeof v === 'string' && v.startsWith('env:')) return process.env[v.slice(4)] || null
  return v || process.env.SNMP_COMMUNITY || null
}

/** A value, or "env:NAME" to read it from the environment (keeps secrets out of the file). */
function resolveEnv(v) {
  if (typeof v === 'string' && v.startsWith('env:')) return process.env[v.slice(4)] || null
  return v || null
}

// ---------------------------------------------------------------------------------------
// API

const base = (process.env.ZABBIX_URL || '').replace(/\/+$/, '')
if (!base) fail('Set ZABBIX_URL, e.g. http://zabbix.internal:8080')
const API = base.endsWith('api_jsonrpc.php') ? base : `${base}/api_jsonrpc.php`
let token = process.env.ZABBIX_TOKEN || null

async function call(method, params) {
  const res = await fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json-rpc', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ jsonrpc: '2.0', method, params, id: 1 }),
  })
  if (!res.ok) throw new Error(`${method}: HTTP ${res.status}`)
  const body = await res.json()
  if (body.error) throw new Error(`${method}: ${body.error.data || body.error.message}`)
  return body.result
}

/** Calls that change something: skipped (and printed) in --dry-run. */
async function change(method, params, label) {
  console.log(`${DRY ? '  [dry-run] ' : '  '}${label}`)
  if (DRY) return { dry: true }
  return call(method, params)
}

// ---------------------------------------------------------------------------------------
// Helpers (find or create)

async function hostGroup(name) {
  const [g] = await call('hostgroup.get', { output: ['groupid'], filter: { name: [name] } })
  if (g) return g.groupid
  const r = await change('hostgroup.create', { name }, `create host group "${name}"`)
  return r.groupids?.[0] ?? `new:${name}`
}

async function templateGroup(name) {
  const [g] = await call('templategroup.get', { output: ['groupid'], filter: { name: [name] } })
  if (g) return g.groupid
  const r = await change('templategroup.create', { name }, `create template group "${name}"`)
  return r.groupids?.[0] ?? `new:${name}`
}

const templateCache = new Map()
async function templateId(name) {
  if (templateCache.has(name)) return templateCache.get(name)
  const [t] = await call('template.get', { output: ['templateid'], filter: { host: [name] } })
  if (!t && !(DRY && name === ICMP_TEMPLATE)) fail(`Template "${name}" not found in Zabbix. Check the name (Data collection > Templates).`)
  const id = t?.templateid ?? `new:${name}`
  templateCache.set(name, id)
  return id
}

async function proxyId(name) {
  if (!name) return '0'
  const [p] = await call('proxy.get', { output: ['proxyid'], filter: { name: [name] } })
  if (!p) fail(`Proxy "${name}" not found. Install and register the Zabbix proxy first (see docs).`)
  return p.proxyid
}

// ---------------------------------------------------------------------------------------
// Steps

async function ensureCommunityMacro() {
  if (!community) {
    console.log('  SNMP community not set (snmpCommunity / SNMP_COMMUNITY): SNMP devices will not be polled.')
    return
  }
  const [m] = await call('usermacro.get', { globalmacro: true, output: ['globalmacroid'], filter: { macro: '{$SNMP_COMMUNITY}' } })
  if (m) {
    await change('usermacro.updateglobal', { globalmacroid: m.globalmacroid, value: community, type: 1 }, 'update global macro {$SNMP_COMMUNITY} (secret)')
  } else {
    await change('usermacro.createglobal', { macro: '{$SNMP_COMMUNITY}', value: community, type: 1 }, 'create global macro {$SNMP_COMMUNITY} (secret)')
  }
}

async function ensureIcmpTemplate() {
  const [t] = await call('template.get', { output: ['templateid'], filter: { host: [ICMP_TEMPLATE] } })
  if (t) {
    templateCache.set(ICMP_TEMPLATE, t.templateid)
    console.log(`  template "${ICMP_TEMPLATE}" exists`)
    return
  }
  const groupid = await templateGroup(TEMPLATE_GROUP)
  const r = await change(
    'template.create',
    {
      host: ICMP_TEMPLATE,
      description: 'Created by Network Health. Ping reachability, loss and latency for devices without SNMP.',
      groups: [{ groupid }],
    },
    `create template "${ICMP_TEMPLATE}"`,
  )
  const templateid = r.templateids?.[0] ?? `new:${ICMP_TEMPLATE}`
  templateCache.set(ICMP_TEMPLATE, templateid)
  // Keys carry a parameter ([,3] = 3 packets), so they never clash with the plain icmpping
  // items in vendor SNMP templates if both end up on one host.
  const item = (name, key_, value_type, units) => ({ hostid: templateid, name, key_, type: 3, value_type, units, delay: '1m', history: '31d' })
  await change(
    'item.create',
    [
      item('ICMP: reachable', 'icmpping[,3]', 3, ''),
      item('ICMP: packet loss', 'icmppingloss[,3]', 0, '%'),
      item('ICMP: response time', 'icmppingsec[,3]', 0, 's'),
    ],
    `  add ping items to "${ICMP_TEMPLATE}"`,
  )
  await change(
    'trigger.create',
    [
      {
        description: 'Unreachable by ICMP ping',
        expression: `max(/${ICMP_TEMPLATE}/icmpping[,3],#3)=0`,
        priority: 4,
      },
      {
        description: 'High ICMP packet loss (over 20% for 5 minutes)',
        expression: `min(/${ICMP_TEMPLATE}/icmppingloss[,3],5m)>20 and min(/${ICMP_TEMPLATE}/icmppingloss[,3],5m)<100`,
        priority: 2,
      },
    ],
    `  add triggers to "${ICMP_TEMPLATE}"`,
  )
}

const SERVICE_TAG = 'nh-service'

/**
 * One template per service port: availability and response time every minute, and a
 * "<name> is down" trigger after three failed checks in a row. Linked by discovery to every
 * machine where the port was found open. Safe to run again: renames items and triggers when
 * the name in the config changes, and adds what is missing.
 */
async function ensureServiceTemplate(port, svc) {
  const host = SERVICE_TEMPLATE(port)
  const availKey = `net.tcp.service[${svc.check},,${port}]`
  const perfKey = `net.tcp.service.perf[${svc.check},,${port}]`
  const items = [
    { name: `Service: ${svc.name}`, key_: availKey, value_type: 3, units: '' },
    { name: `Service: ${svc.name} response time`, key_: perfKey, value_type: 0, units: 's' },
  ]
  const trigger = {
    description: `${svc.name} is down (port ${port})`,
    expression: `max(/${host}/${availKey},#3)=0`,
    priority: 4,
    comments: `Port ${port} did not answer three checks in a row (${svc.check} check). Created by Network Health.`,
    tags: [{ tag: SERVICE_TAG, value: availKey }],
  }

  const [t] = await call('template.get', { output: ['templateid'], filter: { host: [host] } })
  let templateid = t?.templateid
  if (!templateid) {
    const groupid = await templateGroup(TEMPLATE_GROUP)
    const r = await change(
      'template.create',
      { host, description: `Created by Network Health. Checks "${svc.name}" on port ${port}.`, groups: [{ groupid }] },
      `create template "${host}" (${svc.name}, ${svc.check} check)`,
    )
    templateid = r.templateids?.[0] ?? `new:${host}`
  }
  const isNew = templateid.startsWith('new:')

  const have = isNew ? [] : await call('item.get', { templateids: [templateid], output: ['itemid', 'key_', 'name'] })
  const toCreate = []
  for (const it of items) {
    const found = have.find((h) => h.key_ === it.key_)
    if (!found) toCreate.push({ hostid: templateid, type: 3, delay: serviceInterval, history: '31d', ...it })
    else if (found.name !== it.name) await change('item.update', { itemid: found.itemid, name: it.name }, `  rename item to "${it.name}"`)
  }
  if (toCreate.length) await change('item.create', toCreate, `  add ${svc.check} check and response time for port ${port}`)
  const oldChecks = have.filter((h) => h.key_.startsWith('net.tcp.service[') && h.key_ !== availKey)
  if (oldChecks.length) console.log(`  note: "${host}" still has ${oldChecks.map((h) => h.key_).join(', ')} from an earlier check type. Remove it in Zabbix if unwanted.`)

  const [tr] = isNew
    ? []
    : await call('trigger.get', { templateids: [templateid], output: ['triggerid', 'description'], tags: [{ tag: SERVICE_TAG, value: availKey, operator: 1 }] })
  if (!tr) await change('trigger.create', trigger, `  add trigger "${trigger.description}"`)
  else if (tr.description !== trigger.description) {
    await change('trigger.update', { triggerid: tr.triggerid, description: trigger.description, comments: trigger.comments }, `  rename trigger to "${trigger.description}"`)
  }
  return templateid
}

/**
 * Triggers that fire when a device stops answering. They are what a monitor outage turns
 * into a flood of false alerts, so they get the dependency on the self-check.
 */
const OUTAGE_TRIGGER = /unavailable by icmp ping|unreachable by icmp ping|zabbix agent is not available|no snmp data collection|is down \(port \d+\)/i

async function ensureMonitorSelfCheck() {
  console.log('\nMonitor self-check')
  if (!monitorIps.length) {
    console.log('  skipped: no "monitor.checkIps" and no core/router/firewall/switch devices in the config.')
    console.log('  Without it, if this server loses its network every device is reported unreachable.')
    return
  }
  if (monitorIps.length === 1) console.log(`  note: only one check IP (${monitorIps[0]}). If that device fails, its alert is the monitor alert. Add a second in "monitor.checkIps".`)

  const groupid = await hostGroup(TYPE_GROUP.server)
  let [h] = await call('host.get', { output: ['hostid'], filter: { host: [MONITOR_HOST] } })
  if (!h) {
    const r = await change(
      'host.create',
      { host: MONITOR_HOST, description: 'Created by Network Health. Checks that the monitoring server itself can reach the network.', groups: [{ groupid }] },
      `create host "${MONITOR_HOST}"`,
    )
    h = { hostid: r.hostids?.[0] ?? `new:${MONITOR_HOST}` }
  } else {
    console.log(`  host "${MONITOR_HOST}" exists`)
  }

  // Every 30s, so the monitor problem is up before the devices' 1-minute pings fire theirs.
  const keys = monitorIps.map((ip) => `icmpping[${ip},3]`)
  const have = h.hostid.startsWith('new:')
    ? []
    : (await call('item.get', { hostids: [h.hostid], output: ['key_'] })).map((i) => i.key_)
  const missing = monitorIps.filter((_, n) => !have.includes(keys[n]))
  if (missing.length) {
    await change(
      'item.create',
      missing.map((ip) => ({ hostid: h.hostid, name: `Monitor can reach ${ip}`, key_: `icmpping[${ip},3]`, type: 3, value_type: 3, delay: '30s', history: '31d' })),
      `  ping ${missing.join(', ')} from the monitor`,
    )
  }

  const description = 'Monitor server cannot reach the network'
  const expression = keys.map((k) => `max(/${MONITOR_HOST}/${k},#3)=0`).join(' and ')
  const comments = `None of ${monitorIps.join(', ')} answer ping from the monitoring server. Either this server lost its network, or all of those devices are down. While this problem is open, device "unreachable" alerts are held back.`
  const [tr] = h.hostid.startsWith('new:')
    ? []
    : await call('trigger.get', { hostids: [h.hostid], output: ['triggerid'], filter: { description: [description] } })
  let masterId = tr?.triggerid
  if (tr) {
    await change('trigger.update', { triggerid: tr.triggerid, expression, comments, priority: 4 }, `  update trigger "${description}" (${monitorIps.join(', ')})`)
  } else {
    const r = await change('trigger.create', { description, expression, comments, priority: 4 }, `  add trigger "${description}" (${monitorIps.join(', ')})`)
    masterId = r.triggerids?.[0]
  }

  // The templates this config uses, and their outage triggers. A trigger inherited from a
  // parent template (e.g. "ICMP Ping") is changed on the parent, where it is defined.
  const names = new Set([ICMP_TEMPLATE, ...sites.map((s) => s.snmpTemplate || 'Network Generic Device by SNMP')])
  for (const d of devices) if (d.template) names.add(d.template)
  for (const port of services.keys()) names.add(SERVICE_TEMPLATE(port))
  if (config.serverAutoregistration || devices.some((d) => d.type === 'server')) {
    names.add('Linux by Zabbix agent').add('Windows by Zabbix agent')
  }
  const templateids = (await call('template.get', { output: ['templateid'], filter: { host: [...names] } })).map((t) => t.templateid)
  if (!templateids.length) return
  const found = (
    await call('trigger.get', { templateids, output: ['triggerid', 'description', 'templateid'], search: { description: ['ICMP ping', 'not available', 'SNMP data', 'is down (port'] }, searchByAny: true })
  ).filter((t) => OUTAGE_TRIGGER.test(t.description))
  const ids = [...new Set(found.map((t) => (t.templateid !== '0' ? t.templateid : t.triggerid)))]
  if (!ids.length) return
  const triggers = await call('trigger.get', { triggerids: ids, output: ['triggerid', 'description'], selectDependencies: ['triggerid'], selectHosts: ['host'] })
  for (const t of triggers) {
    const deps = t.dependencies.map((d) => d.triggerid)
    if (masterId && deps.includes(masterId)) continue
    await change(
      'trigger.update',
      { triggerid: t.triggerid, dependencies: [...deps, masterId ?? 'new'].map((triggerid) => ({ triggerid })) },
      `  "${t.hosts[0]?.host}: ${t.description}" waits for the monitor check`,
    )
  }
}

async function ensureSite(site) {
  console.log(`\nSite "${site.name}"`)
  const groupid = await hostGroup(`Sites/${site.name}`)
  const proxyid = await proxyId(site.proxy)
  const snmpTemplate = await templateId(site.snmpTemplate || 'Network Generic Device by SNMP')
  const icmpTemplate = await templateId(ICMP_TEMPLATE)

  const ruleName = `${PREFIX}${site.name}`
  const rule = {
    name: ruleName,
    iprange: site.ranges.map(normalizeRange).join(','),
    delay: site.interval || '1h',
    proxyid,
    status: 0,
    dchecks: [
      { type: CHECK_ICMP, uniq: 0 },
      // sysName becomes the visible host name when the device answers SNMP.
      { type: CHECK_SNMPV2, key_: '1.3.6.1.2.1.1.5.0', snmp_community: '{$SNMP_COMMUNITY}', ports: '161', uniq: 0, name_source: 3 },
      // Software discovery: which of the service ports are open on each machine.
      ...(services.size ? [{ type: CHECK_TCP, ports: servicePortList, uniq: 0 }] : []),
    ],
  }
  const [existing] = await call('drule.get', { output: ['druleid'], filter: { name: [ruleName] } })
  let druleid
  if (existing) {
    druleid = existing.druleid
    await change('drule.update', { druleid, ...rule }, `update discovery rule "${ruleName}" (${rule.iprange}, every ${rule.delay})`)
  } else {
    const r = await change('drule.create', rule, `create discovery rule "${ruleName}" (${rule.iprange}, every ${rule.delay})`)
    druleid = r.druleids?.[0] ?? 'new'
  }

  const base = (serviceType) => ({
    evaltype: 0,
    conditions: [
      { conditiontype: COND_DRULE, operator: 0, value: druleid },
      { conditiontype: COND_STATUS, operator: 0, value: '0' },
      { conditiontype: COND_SERVICE_TYPE, operator: 0, value: String(serviceType) },
    ],
  })

  await upsertAction({
    name: `${PREFIX}${site.name}: reachable devices`,
    eventsource: 1,
    status: 0,
    filter: base(CHECK_ICMP),
    operations: [
      { operationtype: OP_ADD_HOST },
      { operationtype: OP_ADD_GROUP, opgroup: [{ groupid }] },
      { operationtype: OP_LINK_TEMPLATE, optemplate: [{ templateid: icmpTemplate }] },
    ],
  })
  await upsertAction({
    name: `${PREFIX}${site.name}: SNMP devices`,
    eventsource: 1,
    status: 0,
    filter: base(CHECK_SNMPV2),
    operations: [
      { operationtype: OP_ADD_HOST },
      { operationtype: OP_ADD_GROUP, opgroup: [{ groupid }] },
      // The SNMP template pings by itself, so the plain ICMP template is not needed.
      { operationtype: OP_UNLINK_TEMPLATE, optemplate: [{ templateid: icmpTemplate }] },
      { operationtype: OP_LINK_TEMPLATE, optemplate: [{ templateid: snmpTemplate }] },
    ],
  })

  // One action per service port: an open port links that port's service template. The
  // action name keeps the port, not the service name, so renaming a service updates it.
  for (const [port, svc] of services) {
    await upsertAction({
      name: `${PREFIX}${site.name}: service port ${port}`,
      eventsource: 1,
      status: 0,
      filter: {
        evaltype: 0,
        conditions: [
          ...base(CHECK_TCP).conditions,
          { conditiontype: COND_SERVICE_PORT, operator: 0, value: String(port) },
        ],
      },
      operations: [
        { operationtype: OP_ADD_HOST },
        { operationtype: OP_ADD_GROUP, opgroup: [{ groupid }] },
        { operationtype: OP_LINK_TEMPLATE, optemplate: [{ templateid: serviceTemplates.get(port) }] },
      ],
    }, `${svc.name}, port ${port}`)
  }
}

async function upsertAction(action, note) {
  const [a] = await call('action.get', { output: ['actionid'], filter: { name: [action.name] } })
  const about = note ? ` (${note})` : ''
  if (a) {
    const { eventsource: _ignored, ...rest } = action
    await change('action.update', { actionid: a.actionid, ...rest }, `update action "${action.name}"${about}`)
  } else {
    await change('action.create', action, `create action "${action.name}"${about}`)
  }
}

async function ensureAutoregistration() {
  console.log('\nServer auto-registration')
  const groupid = await hostGroup('Servers')
  const icmp = await templateId(ICMP_TEMPLATE)
  for (const [os, template] of [
    ['Linux', 'Linux by Zabbix agent'],
    ['Windows', 'Windows by Zabbix agent'],
  ]) {
    await upsertAction({
      name: `${PREFIX}${os} servers (agent auto-registration)`,
      eventsource: 2,
      status: 0,
      filter: { evaltype: 0, conditions: [{ conditiontype: COND_HOST_METADATA, operator: 2, value: os }] },
      operations: [
        { operationtype: OP_ADD_HOST },
        { operationtype: OP_ADD_GROUP, opgroup: [{ groupid }] },
        { operationtype: OP_LINK_TEMPLATE, optemplate: [{ templateid: await templateId(template) }, { templateid: icmp }] },
      ],
    })
  }
}

async function ensureDevice(d) {
  const type = d.type || 'other'
  const groupids = [await hostGroup(TYPE_GROUP[type])]
  if (d.site) groupids.push(await hostGroup(`Sites/${d.site}`))
  const site = sites.find((s) => s.name === d.site)
  const proxyid = await proxyId(site?.proxy)

  const isServer = type === 'server'
  const snmp = !isServer && d.snmp !== false && Boolean(community)
  const templates = []
  if (d.template) templates.push(await templateId(d.template))
  else if (isServer) templates.push(await templateId(d.os === 'windows' ? 'Windows by Zabbix agent' : 'Linux by Zabbix agent'))
  else if (snmp) templates.push(await templateId(site?.snmpTemplate || 'Network Generic Device by SNMP'))
  // Devices without an SNMP template still need ping (servers get it for latency too).
  if (!snmp || isServer) templates.push(await templateId(ICMP_TEMPLATE))

  const iface = snmp
    ? { type: 2, main: 1, useip: 1, ip: d.ip, dns: '', port: '161', details: { version: 2, bulk: 1, community: '{$SNMP_COMMUNITY}' } }
    : { type: 1, main: 1, useip: 1, ip: d.ip, dns: '', port: '10050' }

  const [h] = await call('host.get', { output: ['hostid'], filter: { host: [d.name] } })
  if (h) {
    await change(
      'host.massadd',
      { hosts: [{ hostid: h.hostid }], groups: groupids.map((groupid) => ({ groupid })), templates: templates.map((templateid) => ({ templateid })) },
      `device "${d.name}" exists: make sure it has its groups and templates`,
    )
  } else {
    await change(
      'host.create',
      {
        host: d.name,
        groups: groupids.map((groupid) => ({ groupid })),
        interfaces: [iface],
        templates: templates.map((templateid) => ({ templateid })),
        monitored_by: proxyid !== '0' ? 1 : 0,
        ...(proxyid !== '0' ? { proxyid } : {}),
      },
      `create device "${d.name}" (${d.ip}, ${type}${snmp ? ', SNMP' : ', ping'})`,
    )
  }
}

async function ensureEmailAlerts() {
  console.log('\nEmail alerts')
  const smtp = alerts.smtp
  const password = smtp.password
  const minSeverity = alerts.minSeverity || 'high'
  const recovery = alerts.recovery !== false
  const link = alerts.dashboardUrl ? `\n\nDashboard: ${alerts.dashboardUrl}` : ''

  // 1. Media type: how Zabbix sends email (SMTP server, login, message text).
  const mediaName = 'Network Health Email'
  const media = {
    name: mediaName,
    type: 0,
    status: 0,
    smtp_server: smtp.server,
    smtp_port: String(smtp.port ?? 587),
    smtp_helo: smtp.from.split('@')[1] || 'localhost',
    smtp_email: smtp.from,
    smtp_security: SMTP_SECURITY[smtp.security || 'starttls'],
    smtp_verify_peer: 0,
    smtp_verify_host: 0,
    smtp_authentication: smtp.username ? 1 : 0,
    ...(smtp.username ? { username: smtp.username, passwd: password } : {}),
    message_format: 0, // plain text
    description: 'Created by Network Health. Sends problem and recovery emails.',
    message_templates: [
      {
        eventsource: 0,
        recovery: 0,
        subject: 'DOWN: {HOST.NAME} - {EVENT.NAME}',
        message:
          'A problem started on {HOST.NAME}.\n\n' +
          'Problem:  {EVENT.NAME}\nHost:     {HOST.NAME} ({HOST.IP})\nSeverity: {EVENT.SEVERITY}\n' +
          'Started:  {EVENT.DATE} {EVENT.TIME}\nEvent ID: {EVENT.ID}' + link,
      },
      {
        eventsource: 0,
        recovery: 1,
        subject: 'RESOLVED: {HOST.NAME} - {EVENT.NAME}',
        message:
          '{HOST.NAME} has recovered.\n\n' +
          'Problem:  {EVENT.NAME}\nHost:     {HOST.NAME} ({HOST.IP})\nSeverity: {EVENT.SEVERITY}\n' +
          'Started:  {EVENT.DATE} {EVENT.TIME}\nResolved: {EVENT.RECOVERY.DATE} {EVENT.RECOVERY.TIME}\n' +
          'Downtime: {EVENT.DURATION}\nEvent ID: {EVENT.ID}' + link,
      },
    ],
  }
  const [mt] = await call('mediatype.get', { output: ['mediatypeid'], filter: { name: [mediaName] } })
  let mediatypeid
  const where = `${smtp.server}:${media.smtp_port}, from ${smtp.from}`
  if (mt) {
    mediatypeid = mt.mediatypeid
    await change('mediatype.update', { mediatypeid, ...media }, `update media type "${mediaName}" (${where})`)
  } else {
    const r = await change('mediatype.create', media, `create media type "${mediaName}" (${where})`)
    mediatypeid = r.mediatypeids?.[0] ?? 'new'
  }

  // 2. Recipients: Zabbix mails users, not addresses, so the addresses go on one user's
  //    email media. That user must be able to see the hosts (a Super admin sees all).
  const username = alerts.user || 'Admin'
  const [user] = await call('user.get', { output: ['userid'], selectMedias: 'extend', filter: { username: [username] } })
  if (!user) fail(`alerts.user "${username}" not found in Zabbix (Users > Users).`)
  // user.update replaces the whole media list, so keep the user's other media as they are.
  const others = user.medias
    .filter((m) => m.mediatypeid !== mediatypeid)
    .map(({ mediaid, mediatypeid, sendto, active, severity, period }) => ({ mediaid, mediatypeid, sendto, active, severity, period }))
  const ours = user.medias.find((m) => m.mediatypeid === mediatypeid)
  await change(
    'user.update',
    {
      userid: user.userid,
      medias: [
        ...others,
        // Every severity and all hours here: the action below decides what is sent.
        { ...(ours ? { mediaid: ours.mediaid } : {}), mediatypeid, sendto: alerts.recipients, active: 0, severity: 63, period: '1-7,00:00-24:00' },
      ],
    },
    `send to ${alerts.recipients.join(', ')} (email media on user "${username}")`,
  )

  // 3. Action: which problems send mail. Once when the problem starts, once when it ends.
  await upsertAction({
    name: `${PREFIX}email alerts`,
    eventsource: 0,
    status: 0,
    esc_period: '1h',
    filter: {
      evaltype: 0,
      conditions: [{ conditiontype: COND_TRIGGER_SEVERITY, operator: 5, value: String(SEVERITY[minSeverity]) }],
    },
    operations: [
      {
        operationtype: OP_SEND_MESSAGE,
        esc_step_from: 1,
        esc_step_to: 1,
        opmessage: { default_msg: 1, mediatypeid },
        opmessage_usr: [{ userid: user.userid }],
      },
    ],
    recovery_operations: recovery ? [{ operationtype: OP_NOTIFY_ALL_INVOLVED, opmessage: { default_msg: 1 } }] : [],
  })
  console.log(`  emails for problems of severity "${minSeverity}" and above${recovery ? ', plus a recovery email' : ''}`)
}

/**
 * The no-login dashboard's read-only group (scripts/zabbix-viewer.mjs) needs read on every
 * host group, including the ones this run just created. Skipped if that group doesn't exist.
 */
async function syncViewerRights() {
  const [group] = await call('usergroup.get', { output: ['usrgrpid'], filter: { name: 'Network Health viewers' } })
  if (!group) return
  const groups = await call('hostgroup.get', { output: ['groupid'] })
  console.log('\nDashboard access')
  await change(
    'usergroup.update',
    { usrgrpid: group.usrgrpid, hostgroup_rights: groups.map((g) => ({ id: g.groupid, permission: 2 })) },
    `give the read-only dashboard read on all ${groups.length} host groups`,
  )
}

// ---------------------------------------------------------------------------------------

function fail(msg) {
  console.error(`Error: ${msg}`)
  process.exit(1)
}

async function main() {
  if (!token) {
    const { ZABBIX_USER: username, ZABBIX_PASSWORD: password } = process.env
    if (!username || !password) fail('Set ZABBIX_TOKEN, or ZABBIX_USER and ZABBIX_PASSWORD.')
    token = await call('user.login', { username, password })
  }
  const version = await call('apiinfo.version', {}).catch(() => '?')
  console.log(`Zabbix ${version} at ${API}${DRY ? '  (dry run: nothing will change)' : ''}\n`)

  console.log('Shared settings')
  await ensureCommunityMacro()
  await ensureIcmpTemplate()

  if (services.size) {
    console.log(`\nSoftware discovery (ports ${servicePortList}, checked every ${serviceInterval})`)
    for (const [port, svc] of services) serviceTemplates.set(port, await ensureServiceTemplate(port, svc))
  }

  for (const site of sites) await ensureSite(site)

  if (config.serverAutoregistration) await ensureAutoregistration()

  if (devices.length) {
    console.log('\nKey devices')
    for (const d of devices) await ensureDevice(d)
  }

  await ensureMonitorSelfCheck()

  if (alerts) await ensureEmailAlerts()

  await syncViewerRights()

  console.log(`\nDone.${DRY ? ' Run again without --dry-run to apply.' : ' Discovery runs on each rule\'s schedule; new devices appear in the dashboard as they are found.'}`)
  if (!process.env.ZABBIX_TOKEN) await call('user.logout', []).catch(() => {})
}

main().catch((err) => fail(err.message))
