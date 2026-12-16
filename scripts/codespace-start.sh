#!/usr/bin/env bash
# Runs every time the Codespace starts: build the app, then start the server so it keeps running after this script ends.
cd "$(dirname "$0")/.."
npm run build > /tmp/clubwave-build.log 2>&1
pkill -f "server/index.js" 2>/dev/null
setsid nohup node --no-warnings server/index.js > /tmp/clubwave.log 2>&1 < /dev/null &
disown
sleep 2
echo "Clubwave is running on port 5174 (/demo and /cooper)."
