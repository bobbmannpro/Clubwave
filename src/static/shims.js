// Stand-ins for the few Node built-ins the server code imports, so the same server code can run inside the
// browser for the static demo (see backend.js). Only what the demo actually touches really works.
export const existsSync = () => false
export const mkdirSync = () => {}
export const rmSync = () => {}
export const readFileSync = () => { throw new Error('No files in the browser demo') }
export const join = (...a) => a.join('/').replace(/\/+/g, '/')
export const dirname = (p) => String(p).replace(/\/[^/]*$/, '') || '/'
export const extname = (p) => (String(p).match(/\.[^./]*$/) || [''])[0]
export const fileURLToPath = (u) => String(u)
const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
export const randomBytes = (n) => { const b = crypto.getRandomValues(new Uint8Array(n)); return { toString: (enc) => (enc === 'hex' ? hex(b) : btoa(String.fromCharCode(...b))) } }
// Passwords aren't used in the demo (no sign-in); these only need to exist.
export const scryptSync = (pw, salt) => ({ toString: () => hex(new TextEncoder().encode(String(pw) + salt)).slice(0, 128) })
export const timingSafeEqual = (a, b) => String(a) === String(b)
export const createHash = () => { let s = ''; const h = { update: (x) => { s += x; return h }, digest: () => hex(new TextEncoder().encode(s)).slice(0, 64) }; return h }
export default {}
