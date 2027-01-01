'use strict';

/**
 * Who may use the daemon: pages this server gave to a browser on this
 * computer, and no one else.
 *
 * The same tools/serve.js also runs the public copy behind a tunnel, whose
 * requests come from this computer too. So a request counts as local only
 * with a loopback address, a loopback Host with this port (another name
 * pointed at 127.0.0.1 fails), and none of the headers a proxy or tunnel adds.
 *
 * `GET /api/daemon/info` hands the page a secret made at this start: as a
 * cookie (images and the event stream can't send headers) and in the answer.
 * Whatever changes something needs it as a header, which no other site can send.
 *
 * A session has a role (owner, editor, viewer) and a name (`actor`), and each
 * call says which role it takes. This computer's own pages are the owner's;
 * nothing gives out others yet.
 */
const crypto = require('node:crypto');

const LOOPBACK = /^(::1|127(?:\.\d{1,3}){3}|::ffff:127(?:\.\d{1,3}){3})$/;
const PROXIED = ['forwarded', 'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'x-real-ip', 'via', 'cf-ray', 'cf-connecting-ip', 'cf-visitor', 'cdn-loop', 'true-client-ip'];
const HEADER = 'x-mahmail-session';
/** Each may what the ones before it may. */
const ROLES = ['viewer', 'editor', 'owner'];

const same = (a, b) => {
  const [x, y] = [Buffer.from(String(a || '')), Buffer.from(b)];
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

function createAuth() {
  const sessions = [];
  /** @param workspaces the ids it is for; without them, every folder */
  const grant = ({ role, actor, workspaces = null }) => {
    if (!ROLES.includes(role)) throw new Error(`No such role: ${role}`);
    const session = { secret: crypto.randomBytes(32).toString('base64url'), role, actor, workspaces };
    sessions.push(session);
    return session;
  };
  const { secret } = grant({ role: 'owner', actor: 'owner' });
  // Cookies don't know ports: two copies of the app on this computer have one each.
  const cookieName = (req) => `mahmail_session_${req.socket.localPort}`;

  function isLocal(req) {
    if (!LOOPBACK.test(String(req.socket.remoteAddress || ''))) return false;
    if (PROXIED.some((name) => req.headers[name] !== undefined)) return false;
    const host = String(req.headers.host || '').toLowerCase();
    const port = req.socket.localPort;
    if (!['localhost', '127.0.0.1', '[::1]'].some((name) => host === `${name}:${port}` || (port === 80 && host === name))) return false;
    const { origin } = req.headers;
    if (origin !== undefined && String(origin).toLowerCase() !== `http://${host}`) return false;
    // Another port of localhost is the same site, not the same origin.
    const from = req.headers['sec-fetch-site'];
    return from === undefined || from === 'same-origin' || (from === 'none' && req.method === 'GET');
  }

  /** Whose request this is, or null. */
  function sessionOf(req) {
    const find = (value) => sessions.find((s) => same(value, s.secret)) ?? null;
    if (req.headers[HEADER] !== undefined) return find(req.headers[HEADER]);
    if (req.method !== 'GET' && req.method !== 'HEAD') return null;
    const name = `${cookieName(req)}=`;
    const sent = String(req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(name));
    return sent ? find(sent.slice(name.length)) : null;
  }

  /** The one check of what a session may: its role is enough, and the folder (if any) is one of its own. */
  const may = (session, role, ws) => ROLES.indexOf(session.role) >= ROLES.indexOf(role) && (!ws || !session.workspaces || session.workspaces.includes(ws));

  return { secret, isLocal, sessionOf, grant, may, cookie: (req) => `${cookieName(req)}=${secret}; Path=/api/; HttpOnly; SameSite=Strict` };
}

module.exports = { createAuth };
