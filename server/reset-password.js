// Set a new password from the server's command line (for an owner who is locked out).
//   npm run reset-password -- <business-link-name> <email> <new-password>
import { openBusiness, businessExists } from './db.js'
import { hashPassword, passwordProblem } from './auth.js'
const [slug, email, pw] = process.argv.slice(2)
if (!slug || !email || !pw) { console.log('Usage: npm run reset-password -- <business-link-name> <email> <new-password>'); process.exit(1) }
if (!businessExists(slug)) { console.log(`No business called "${slug}". The link name is the part after /b/ in its web address.`); process.exit(1) }
const prob = passwordProblem(pw); if (prob) { console.log(prob); process.exit(1) }
const db = openBusiness(slug), acc = db.prepare('SELECT id FROM accounts WHERE email=?').get(email)
if (!acc) { console.log(`No sign-in with the email ${email} at ${slug}.`); process.exit(1) }
db.prepare('UPDATE accounts SET pass_hash=? WHERE id=?').run(hashPassword(pw), acc.id)
db.prepare('DELETE FROM sessions_auth WHERE account_id=?').run(acc.id)
console.log('Password changed. Everyone signed in on that account has been signed out.')
