// Deletes the demo database so fresh made-up data is created on the next start. Real businesses are never touched.
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { DATA } from './db.js'
const p = join(DATA, 'b', 'demo.db')
for (const f of [p, p + '-wal', p + '-shm']) rmSync(f, { force: true })
console.log('Demo data reset. Start the app again to get fresh demo data.')
