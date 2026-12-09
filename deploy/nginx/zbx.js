// njs filter in front of the Zabbix API. Only single JSON-RPC calls to methods the
// dashboard uses get through; everything else is answered here and never reaches Zabbix.
//
// Server-auth mode (no login, ZABBIX_API_TOKEN set): read methods only, and nginx adds the
// read-only token itself, so a browser can't sign in as anyone or change anything.
// Login mode: the read methods plus user.login / user.logout.
//
// Keep READ in step with scripts/zabbix-viewer.mjs (the Zabbix role enforces the same list).

const READ = [
  'apiinfo.version',
  'host.get',
  'hostgroup.get',
  'item.get',
  'history.get',
  'trend.get',
  'trigger.get',
  'problem.get',
  'event.get',
]
const LOGIN = ['user.login', 'user.logout']

function deny(r, id, reason) {
  r.headersOut['Content-Type'] = 'application/json'
  r.headersOut['Cache-Control'] = 'no-store'
  r.return(
    200,
    JSON.stringify({ jsonrpc: '2.0', error: { code: -32600, message: 'Invalid request.', data: reason }, id: id }),
  )
}

function filter(r) {
  let call
  try {
    call = JSON.parse(r.requestText || '')
  } catch (e) {
    return deny(r, null, 'Invalid JSON.')
  }
  if (call === null || typeof call !== 'object' || Array.isArray(call)) {
    return deny(r, null, 'Only single JSON-RPC calls are accepted.')
  }
  const id = call.id === undefined ? null : call.id
  const serverAuth = r.variables.nh_server_auth === '1'
  const allowed = serverAuth ? READ : READ.concat(LOGIN)
  if (typeof call.method !== 'string' || allowed.indexOf(call.method) === -1) {
    return deny(r, id, 'This call is not available through the dashboard.')
  }
  // Credentials only travel in the Authorization header (which nginx controls in
  // server-auth mode), never in the body.
  if ('auth' in call) return deny(r, id, 'Credentials in the request body are not accepted.')

  // Pass the original, already-read body on to the proxy location; the response streams back.
  r.internalRedirect('/_zbx_upstream')
}

export default { filter }
