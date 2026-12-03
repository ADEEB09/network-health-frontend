# Bringing the company network into Network Health

The dashboard shows whatever Zabbix monitors. This guide gets every site, switch, router,
firewall, access point and server into Zabbix, so it appears on the dashboard with live
status, problems, latency, traffic and CPU.

The short version:

1. Allow Zabbix to reach your devices (firewall rules, SNMP on network gear).
2. Describe your network in `deploy/network.json`.
3. Run `npm run provision`. Zabbix discovers devices and starts monitoring them.
4. Install the Zabbix agent on servers. They register themselves.

## How it fits together

```
 Browser ──HTTPS──> Network Health (nginx) ──/zbx──> Zabbix web/API ──> Zabbix server ──> PostgreSQL
                                                                           │
                       ┌───────────────── polls ───────────────────────────┤
                       │ ping (ICMP)   SNMP (UDP 161)   agent (TCP 10050)  │
                       ▼                                                    ▼
            switches, routers, firewalls, APs, servers     Zabbix proxy at each remote site
                                                            (polls locally, sends to server
                                                             over TCP 10051)
```

What the dashboard reads for each host:

| Dashboard | Comes from in Zabbix |
|---|---|
| Online / Offline | Ping result (`icmpping`), or the availability of its agent or SNMP interface |
| Location | The host group `Sites/<site name>` |
| Device type (icon, filter) | The host group `Network/Core`, `Network/Switches`, `Network/Routers`, `Network/Firewalls`, `Network/Wireless` or `Servers`, otherwise guessed from the name |
| Problems | Triggers in problem state, with their severity |
| Latency, loss | `icmppingsec`, `icmppingloss` items |
| Traffic | `net.if.in[...]`, `net.if.out[...]` (interface items from SNMP templates) |
| CPU | `system.cpu.util...` (agent and most vendor SNMP templates) |

`npm run provision` sets all of this up for you.

## Step 1. Network access (one time, with your network team)

From the Zabbix server, or from the Zabbix proxy at each remote site, to the devices:

| Protocol | Port | Needed for |
|---|---|---|
| ICMP echo | | Up/down, latency, packet loss (every device) |
| SNMP | UDP 161 | Traffic, CPU, interface status on network gear |
| Zabbix agent | TCP 10050 | Servers (passive checks) |

From servers and proxies to the Zabbix server:

| Protocol | Port | Needed for |
|---|---|---|
| Zabbix trapper | TCP 10051 | Agent auto-registration and active checks, proxies sending data |

### Enable SNMP on network devices

Use SNMPv2c with a read-only community that is not `public`, and allow it only from the
Zabbix server or proxy IP. Examples:

- Cisco IOS: `snmp-server community <community> RO <acl>`
- HPE/Aruba: `snmp-server community "<community>" operator`
- MikroTik: `/snmp set enabled=yes` and `/snmp community add name=<community> addresses=<zabbix-ip>`
- FortiGate, Ubiquiti, Juniper: enable SNMP v2c in the management settings and add the Zabbix IP as a host.

Use the same community everywhere if you can. It is stored once in Zabbix as the secret
macro `{$SNMP_COMMUNITY}`.

## Step 2. Remote sites: install a Zabbix proxy (only for sites behind a WAN or VPN)

A proxy polls devices locally and sends the results to the central server, so remote sites
need only one outbound connection (TCP 10051), not inbound access to every device.

On a small Linux machine or VM at the site:

```sh
docker run -d --name zabbix-proxy --restart unless-stopped \
  -e ZBX_HOSTNAME=proxy-warehouse \
  -e ZBX_SERVER_HOST=<central zabbix server address> \
  zabbix/zabbix-proxy-sqlite3:alpine-8.0-latest
```

Then in Zabbix: **Administration > Proxies > Create proxy**, name `proxy-warehouse`
(exactly the `ZBX_HOSTNAME`), mode **Active**. Use that name as `"proxy"` for the site in
`network.json`.

## Step 3. Describe the network

```sh
cp deploy/network.example.json deploy/network.json
```

Edit `deploy/network.json` (it is git-ignored):

- **sites**: one per location. `ranges` are scanned for anything that answers ping or SNMP.
  Use CIDR (`10.10.0.0/24`), single IPs, or ranges inside one /24 (`10.20.0.1-10.20.0.254`).
  `interval` is how often the scan runs (`1h` is a good default). `proxy` is optional.
  `snmpTemplate` is what SNMP devices at that site get (default: `Network Generic Device by SNMP`).
- **devices**: key equipment you want named and typed precisely (core switches, firewalls,
  WAN routers, important servers). `type` is one of `core`, `switch`, `router`, `firewall`,
  `ap`, `server`, `other`. `template` picks a vendor template, for example
  `Cisco IOS by SNMP`, `HP Enterprise Switch by SNMP`, `Mikrotik by SNMP`, `Juniper by SNMP`,
  `Ubiquiti AirOS by SNMP`. Set `"snmp": false` for devices that only answer ping.
- **snmpCommunity**: leave as `env:SNMP_COMMUNITY` and pass it as an environment variable,
  so it never sits in a file.
- **serverAutoregistration**: `true` adds Linux and Windows servers automatically when their
  agent connects (step 5).

## Step 4. Provision

Create an API token in Zabbix (**Users > API tokens**) for a Super admin, then from the
project folder:

```sh
export ZABBIX_URL=http://<zabbix-web-address>:<port>
export ZABBIX_TOKEN=<token>
export SNMP_COMMUNITY=<your read-only community>

npm run provision -- deploy/network.json --dry-run   # shows what would change
npm run provision -- deploy/network.json             # applies it
```

(Windows PowerShell: `$env:ZABBIX_URL = "..."` and so on.)

It is safe to run again whenever you add a site, a range or a device. It creates what is
missing, updates what it manages, and never deletes anything. Everything it owns in Zabbix
is named `Network Health: ...`.

Discovery runs on each site's schedule. As devices are found they are added to
`Sites/<site>`, get ping monitoring, and, if they answer SNMP, the site's SNMP template
(traffic, CPU, interfaces). They appear on the dashboard within a few minutes of being found.

## Step 5. Servers: install the Zabbix agent

On each server, install Zabbix Agent 2 (packages at zabbix.com/download) and set in its
config file:

```ini
Server=<zabbix server or site proxy address>
ServerActive=<zabbix server or site proxy address>
Hostname=<server name>
HostMetadata=Linux        # or Windows
```

Restart the agent. It registers itself, joins the `Servers` group, and gets the Linux or
Windows template plus ping monitoring. Move it into its `Sites/<site>` group in Zabbix so
the dashboard shows its location (or list it under `devices` in `network.json`).

## Step 6. Check

- **Zabbix > Data collection > Discovery**: each `Network Health: <site>` rule shows no error.
- **Monitoring > Discovery**: the devices found per site.
- **Data collection > Hosts**: new hosts with green availability icons. A red SNMP icon
  usually means a wrong community or a firewall blocking UDP 161.
- **Dashboard**: Hosts shows every device with its location and type; Overview shows the
  health score across the whole company.

## Day-to-day

- **New device at a known site:** nothing to do. The next scan finds it.
- **New site or subnet:** add it to `network.json` and run `npm run provision` again.
- **Rename or retype a discovered device:** edit the host in Zabbix: its visible name, and
  add it to the right `Network/<type>` group.
- **Device being replaced or under maintenance:** create a maintenance period in Zabbix so
  it doesn't raise problems.
- **Alerts by email or Teams:** set up Zabbix media types and actions. The dashboard shows
  problems, while Zabbix sends notifications.

## Limits worth knowing

- The network-wide charts on the Overview average up to 30 hosts, to stay fast on large
  installations. Each host's own charts are complete.
- Discovery uses SNMPv2c. For SNMPv3 devices, add them under `devices` with a vendor
  template, then set the SNMPv3 credentials on the host's interface in Zabbix.
- A device that answers both ping and SNMP may briefly keep both ping templates after
  discovery. That is harmless; remove `Network Health ICMP` from the host if you like.
