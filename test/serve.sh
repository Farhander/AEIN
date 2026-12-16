#!/bin/sh
# Build versi uji (pakai emulator) ke test/www lalu sajikan di :5173
cd "$(dirname "$0")/.." && node build.mjs >/dev/null && rm -rf test/www && cp -r docs test/www && cat > test/www/config.js <<'CFG'
window.AEIN_CONFIG = { firebase: { apiKey: 'demo-key', authDomain: 'demo-aein.firebaseapp.com', projectId: 'demo-aein', appId: 'demo' }, householdId: 'aein', allowSignup: true, useEmulator: true, version: 'test' };
CFG
