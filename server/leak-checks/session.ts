import type { LeakCheck } from '../../shared/types/leaks'
import { generateCaptainName } from '../../shared/utils/captain-names'
import { isLoopbackHost, OPERATOR_SUBDOMAIN } from '../../shared/utils/hosts'
import { readRenderMark } from './cache'
import type { LeakSite, ReadPath, Reply } from './common'
import { errorDetail, formatList, jsonBody, nonPortName, record, scopeDenied } from './common'

/** A `Set-Cookie` header, read into its name, value and attributes. */
export interface SetCookie {
  name: string
  value: string
  /** Attribute names in lower case; a flag such as `HttpOnly` has the value `true`. */
  attributes: Map<string, string | true>
}

export function parseSetCookie(header: string): SetCookie {
  const [pair = '', ...rest] = header.split(';')
  const split = pair.indexOf('=')
  const attributes = new Map<string, string | true>()
  for (const part of rest) {
    const at = part.indexOf('=')
    if (at === -1)
      attributes.set(part.trim().toLowerCase(), true)
    else
      attributes.set(part.slice(0, at).trim().toLowerCase(), part.slice(at + 1).trim())
  }
  return {
    name: (split === -1 ? pair : pair.slice(0, split)).trim(),
    value: split === -1 ? '' : pair.slice(split + 1).trim(),
    attributes,
  }
}

/**
 * What is wrong with a session cookie that a host sets, or `null` when it is
 * scoped to that host alone. Written apart from the code that sets the cookie,
 * so the check does not take that code's word for it.
 */
export function sessionCookieProblem(host: string, cookie: SetCookie): string | null {
  const { name, attributes } = cookie
  const path = '/'
  const domain = attributes.get('domain')
  if (domain !== undefined)
    return `${name} names Domain=${domain}, which hands it to every host below that domain.`
  if (attributes.get('path') !== path)
    return `${name} has ${attributes.has('path') ? `Path=${attributes.get('path')}` : 'no Path'}, not Path=${path}.`
  if (attributes.get('httponly') !== true)
    return `${name} has no HttpOnly, so the page's scripts can read it.`
  const sameSite = attributes.get('samesite')
  if (typeof sameSite !== 'string' || !['lax', 'strict'].includes(sameSite.toLowerCase()))
    return `${name} has ${typeof sameSite === 'string' ? `SameSite=${sameSite}` : 'no SameSite'}, so requests from other sites carry it.`
  // `*.localhost` is served over plain HTTP, where the prefix cannot be used.
  const loopback = isLoopbackHost(host)
  if (!loopback && !name.startsWith('__Host-'))
    return `${name} has no __Host- prefix, so another subdomain could set it for this host.`
  if (/^__(?:Host|Secure)-/.test(name) && attributes.get('secure') !== true)
    return `${name} has the ${name.startsWith('__Host-') ? '__Host-' : '__Secure-'} prefix but no Secure, so browsers refuse it.`
  return null
}

function matchesCaptain(reply: Reply, name: string, port: string) {
  const data = jsonBody(reply)
  return record(data) && record(data.captain) && data.captain.name === name && data.captain.port === port
}

interface SessionProbe {
  host: string
  port: string | null
  site: LeakSite
  fetch: ReadPath
  otherHosts: string[]
  /** A missing reply means the sampled owner retired. */
  readCaptain: (host: string, headers: Record<string, string>) => Promise<Reply | null>
  whileSignedOn: (headers: Record<string, string>) => Promise<void>
}

const fail = (detail: string): LeakCheck => ({ id: 'cookie', status: 'fail', detail })
const pass = (detail: string): LeakCheck => ({ id: 'cookie', status: 'pass', detail })

export async function checkCookie(probe: SessionProbe): Promise<LeakCheck> {
  const { host, port, site, fetch } = probe
  const name = generateCaptainName()
  const signOn = await fetch('/api/captain', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name }),
  })
  const cookies = signOn.headers.getSetCookie().map(parseSetCookie)
  if (port === null) {
    const where = nonPortName(site)
    if (!scopeDenied(signOn))
      return fail(`Signing on at ${where} answered ${signOn.status}, expected a scope denial (404).`)
    if (cookies.length)
      return fail(`Signing on at ${where} set a cookie.`)
    return pass(`Signing on at ${where} returned 404 without setting a cookie.`)
  }
  if (signOn.status !== 201)
    return fail(`Signing on answered ${signOn.status}.`)
  const cookie = cookies.find(item => item.name === (isLoopbackHost(host) ? 'captain' : '__Host-captain')) ?? cookies[0]
  if (!cookie)
    return fail('Signing on set 0 cookies, where one was expected.')
  const jar = { cookie: `${cookie.name}=${cookie.value}` }
  let result: LeakCheck
  try {
    if (cookies.length !== 1)
      result = fail(`Signing on set ${cookies.length} cookies, where one was expected.`)
    else if (!matchesCaptain(signOn, name, port))
      result = fail('Signing on did not return the test captain docked here.')
    else
      result = await probeSession(probe, cookie, jar, name, port)
    await probe.whileSignedOn(jar)
  }
  finally {
    const signOff = await fetch('/api/captain', { method: 'DELETE', headers: jar })
    if (signOff.status !== 204 || signOff.body)
      result = fail(`The captain signed on for the check could not be removed: signing off answered ${signOff.status}.`)
  }
  return result
}

async function probeSession(probe: SessionProbe, cookie: SetCookie, jar: Record<string, string>, name: string, port: string) {
  const { host, fetch, site: { rootDomain } } = probe
  const problem = sessionCookieProblem(host, cookie)
  if (problem)
    return fail(problem)
  const own = await fetch('/api/captain', { headers: jar })
  if (own.status !== 200 || !matchesCaptain(own, name, port))
    return fail(`This host does not know the captain by the cookie it set (${own.status}).`)

  const quay = await fetch('/', { headers: jar })
  if (quay.status !== 200 || readRenderMark(quay.body)?.host !== host)
    return fail(`The signed-in homepage did not render for ${host} (${quay.status}).`)
  if (quay.body.includes(name))
    return fail('The page holds the captain who requested it.')

  const ports: string[] = []
  const denied: string[] = []
  const problems: string[] = []
  const nonPorts = new Set([rootDomain, `www.${rootDomain}`, `${OPERATOR_SUBDOMAIN}.${rootDomain}`])
  for (const other of probe.otherHosts) {
    let reply: Reply | null
    try {
      reply = await probe.readCaptain(other, jar)
    }
    catch (error) {
      problems.push(`${other} /api/captain failed. ${errorDetail(error)}`)
      continue
    }
    if (!reply)
      continue
    // A port can expire the copied cookie. It must not issue a session.
    const cookies = reply.headers.getSetCookie().map(parseSetCookie)
    if (cookies.some(item => nonPorts.has(other) || item.name !== cookie.name || item.value
      || item.attributes.get('max-age') !== '0' || sessionCookieProblem(other, item))) {
      problems.push(`${other} /api/captain set an unexpected cookie.`)
      continue
    }
    if (nonPorts.has(other)) {
      if (scopeDenied(reply))
        denied.push(other)
      else
        problems.push(`${other} /api/captain answered ${reply.status}, expected a scope denial (404).`)
      continue
    }
    const data = jsonBody(reply)
    if (reply.status !== 200 || !record(data) || data.captain !== null) {
      if (reply.status === 200 && record(data) && record(data.captain))
        problems.push(`${other} took the cookie of this host for the captain.`)
      else
        problems.push(`${other} /api/captain answered ${reply.status}, expected 200 with a null captain.`)
      continue
    }
    ports.push(other)
  }
  if (problems.length)
    return fail(problems.join(' '))

  const flags = ['host-only', 'HttpOnly', `SameSite=${cookie.attributes.get('samesite')}`]
  if (cookie.attributes.get('secure') === true)
    flags.push('Secure')
  const observations = [
    `${cookie.name} is ${formatList(flags, 'and')}.`,
    'The local API returned the test captain. The homepage omitted the name.',
  ]
  if (ports.length)
    observations.push(`Sampled port hosts returned no captain (200) on ${formatList(ports, 'and')}.`)
  if (denied.length)
    observations.push(`Scope checks returned 404 on ${formatList(denied, 'and')}.`)
  return pass(observations.join(' '))
}
