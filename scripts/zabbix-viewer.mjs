#!/usr/bin/env node
// Network Health: read-only Zabbix account for the no-login dashboard.
//
// Creates (or brings up to date) everything the dashboard needs to show data to everyone
// without a sign-in, and nothing more:
//   - Role "Network Health viewer": User type, no Zabbix UI, API limited to the read
//     methods the dashboard calls.
//   - User group "Network Health viewers": no frontend login, READ on every host group.
//   - User "nh-dashboard" in that group, with a long random password nobody needs.
//   - API token "Network Health dashboard" for that user. Printed once, when created.
//
// Safe to run again: it updates the role and group rights (run it after provisioning adds
// new host groups; the provisioning script also does this itself), and keeps the token.
//
//   ZABBIX_URL=http://127.0.0.1:8081 ZABBIX_USER=Admin ZABBIX_PASSWORD=... \
//     node scripts/zabbix-viewer.mjs [--rotate-token] [--dry-run]
//
// --rotate-token  replace the token (the old one stops working; update ZABBIX_API_TOKEN).

import { randomBytes } from 'node:crypto'

const args = process.argv.slice(2)
const DRY = args.includes('--dry-run')
const ROTATE = args.includes('--rotate-token')

const ROLE = 'Network Health viewer'
const GROUP = 'Network Health viewers'
const USER = 'nh-dashboard'
const TOKEN = 'Network Health dashboard'

// Keep in step with deploy/nginx/zbx.js (the proxy enforces the same list).
const READ_METHODS = [
  'host.get',
  'hostgroup.get',
  'item.get',
  'history.get',
  'trend.get',
  'trigger.get',
  'problem.get',
  'event.get',
]

const USER_TYPE_USER = 1
const GUI_ACCESS_DISABLED = 3
const PERMISSION_READ = 2

function fail(msg) {
  console.error(`Error: ${msg}`)
  process.exit(1)
}

const base = (process.env.ZABBIX_URL || '').replace(/\/+$/, '')
if (!base) fail('Set ZABBIX_URL, e.g. http://127.0.0.1:8081')
const API = base.endsWith('api_jsonrpc.php') ? base : `${base}/api_jsonrpc.php`
let session = process.env.ZABBIX_TOKEN || null

async function call(method, params, auth = session) {
  const res = await fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json-rpc', ...(auth ? { Authorization: `Bearer ${auth}` } : {}) },
    body: JSON.stringify({ jsonrpc: '2.0', method, params, id: 1 }),
  })
  if (!res.ok) throw new Error(`${method}: HTTP ${res.status}`)
  const body = await res.json()
  if (body.error) throw new Error(`${method}: ${body.error.data || body.error.message}`)
  return body.result
}

async function change(method, params, label) {
  console.log(`${DRY ? '  [dry-run] ' : '  '}${label}`)
  if (DRY) return null
  return call(method, params)
}

/** Read on every host group, so new sites and device types are visible too. */
async function allGroupRights() {
  const groups = await call('hostgroup.get', { output: ['groupid'] })
  return groups.map((g) => ({ id: g.groupid, permission: PERMISSION_READ }))
}

async function ensureRole() {
  const rules = {
    'ui.default_access': 0,
    'modules.default_access': 0,
    'actions.default_access': 0,
    'api.access': 1,
    'api.mode': 1, // allow list
    api: READ_METHODS,
  }
  const [role] = await call('role.get', { output: ['roleid'], filter: { name: ROLE } })
  if (role) {
    await change('role.update', { roleid: role.roleid, rules }, `update role "${ROLE}" (API: read methods only)`)
    return role.roleid
  }
  const r = await change('role.create', { name: ROLE, type: USER_TYPE_USER, rules }, `create role "${ROLE}" (no UI, API: read methods only)`)
  return r?.roleids[0] ?? null
}

async function ensureGroup() {
  const hostgroup_rights = await allGroupRights()
  const [group] = await call('usergroup.get', { output: ['usrgrpid'], filter: { name: GROUP } })
  if (group) {
    await change(
      'usergroup.update',
      { usrgrpid: group.usrgrpid, gui_access: GUI_ACCESS_DISABLED, hostgroup_rights },
      `update user group "${GROUP}" (read on ${hostgroup_rights.length} host groups)`,
    )
    return group.usrgrpid
  }
  const r = await change(
    'usergroup.create',
    { name: GROUP, gui_access: GUI_ACCESS_DISABLED, hostgroup_rights },
    `create user group "${GROUP}" (no frontend login, read on ${hostgroup_rights.length} host groups)`,
  )
  return r?.usrgrpids[0] ?? null
}

async function ensureUser(roleid, usrgrpid) {
  const [user] = await call('user.get', { output: ['userid'], filter: { username: USER } })
  if (user) {
    await change(
      'user.update',
      { userid: user.userid, roleid, usrgrps: [{ usrgrpid }] },
      `update user "${USER}" (role and group)`,
    )
    return user.userid
  }
  // Nobody signs in as this user (its group has no frontend access); the password only
  // has to satisfy the password policy and be unguessable.
  const passwd = `${randomBytes(24).toString('base64url')}aA1!`
  const r = await change(
    'user.create',
    { username: USER, name: 'Network Health', surname: 'dashboard', passwd, roleid, usrgrps: [{ usrgrpid }] },
    `create user "${USER}"`,
  )
  return r?.userids[0] ?? null
}

async function ensureToken(userid) {
  const existing = userid
    ? await call('token.get', { output: ['tokenid', 'status', 'expires_at'], userids: [userid], filter: { name: TOKEN } })
    : []
  if (existing.length && !ROTATE) {
    const t = existing[0]
    if (t.status !== '0') console.log(`  Warning: token "${TOKEN}" exists but is disabled. Run with --rotate-token.`)
    else console.log(`  token "${TOKEN}" already exists (kept; --rotate-token to replace it)`)
    return null
  }
  if (existing.length) {
    await change('token.delete', existing.map((t) => t.tokenid), `delete old token "${TOKEN}"`)
  }
  const r = await change('token.create', { name: TOKEN, userid, description: 'Used by the dashboard proxy. Read-only.' }, `create token "${TOKEN}"`)
  if (!r) return null
  const [generated] = await call('token.generate', r.tokenids)
  return generated.token
}

async function warnIfDefaultAdmin() {
  try {
    const s = await call('user.login', { username: 'Admin', password: 'zabbix' }, null)
    await call('user.logout', [], s).catch(() => {})
    console.log('\n  WARNING: the default Admin / zabbix login still works. Change that password now')
    console.log('  (Zabbix UI > User settings > Profile > Change password).\n')
  } catch {
    // Good: the default password is gone (or Admin was renamed).
  }
}

async function main() {
  if (!session) {
    const { ZABBIX_USER: username, ZABBIX_PASSWORD: password } = process.env
    if (!username || !password) fail('Set ZABBIX_TOKEN, or ZABBIX_USER and ZABBIX_PASSWORD (a Super admin).')
    session = await call('user.login', { username, password }, null)
  }
  const version = await call('apiinfo.version', {}, null).catch(() => '?')
  console.log(`Zabbix ${version} at ${API}${DRY ? '  (dry run: nothing will change)' : ''}\n`)

  const roleid = await ensureRole()
  const usrgrpid = await ensureGroup()
  const userid = await ensureUser(roleid, usrgrpid)
  const token = await ensureToken(userid)

  await warnIfDefaultAdmin()

  if (token) {
    console.log('\nRead-only API token (shown only now; store it in deploy/office/.env):\n')
    console.log(`  ZABBIX_API_TOKEN=${token}\n`)
    console.log('Then: docker compose up -d   (from deploy/office)')
  } else {
    console.log(`\nDone.${DRY ? ' Run again without --dry-run to apply.' : ''}`)
  }
  if (!process.env.ZABBIX_TOKEN) await call('user.logout', []).catch(() => {})
}

main().catch((err) => fail(err.message))
