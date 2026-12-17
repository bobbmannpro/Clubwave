// Entry for the static demo build (npm run build:static). Starts the in-browser server, then the normal app.
import './process.js'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../styles.css'

const el = document.getElementById('root')
el.innerHTML = '<div style="min-height:100vh;display:grid;place-items:center;font:600 16px system-ui;color:#045398">Loading…</div>'
await import('./backend.js')
const { default: Root } = await import('../Root.jsx')
createRoot(el).render(<StrictMode><Root /></StrictMode>)
