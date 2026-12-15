// Starts the API server and the web app together. Ctrl+C stops both.
import { spawn } from 'node:child_process'
const node = process.execPath
const procs = [
  spawn(node, ['--no-warnings', 'server/index.js'], { stdio: 'inherit' }),
  spawn(node, ['node_modules/vite/bin/vite.js', '--host'], { stdio: 'inherit' }),
]
const stop = () => { procs.forEach((p) => p.kill()); process.exit() }
process.on('SIGINT', stop); process.on('SIGTERM', stop)
procs.forEach((p) => p.on('exit', (c) => { if (c) stop() }))
