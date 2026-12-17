// After the static build: rename the page to index.html and add the files Netlify / GitHub Pages need
// so any address (like /cooper) loads the app.
import { renameSync, writeFileSync, copyFileSync } from 'node:fs'
renameSync('dist-static/static.html', 'dist-static/index.html')
copyFileSync('dist-static/index.html', 'dist-static/404.html') // GitHub Pages: unknown paths load the app
writeFileSync('dist-static/_redirects', '/*  /index.html  200\n') // Netlify: same idea
console.log('Static demo ready in dist-static/')
