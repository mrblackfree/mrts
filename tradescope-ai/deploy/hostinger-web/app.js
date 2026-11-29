// Entry point for Hostinger web hosting (trade.한국). LiteSpeed (lsnode) require()s this file from the app
// root ~/domains/trade.xn--3e0b707e/tradescope and takes over listen(), so the port does not matter.
// It loads the settings file next to the app root (../tradescope.env: KEY=VALUE lines, mode 600, not in git;
// a variable already in the environment wins), then starts the Next.js standalone server.
// Copied into the release by scripts/deploy-hostinger-web.sh.
'use strict';
const fs = require('fs');
const path = require('path');

process.chdir(__dirname);
const envFile = process.env.TRADESCOPE_ENV_FILE || path.join(__dirname, '..', 'tradescope.env');
try {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m || process.env[m[1]] !== undefined) continue;
    let value = m[2];
    if (value.length >= 2 && (value[0] === '"' || value[0] === "'") && value.endsWith(value[0])) value = value.slice(1, -1);
    process.env[m[1]] = value;
  }
} catch (err) {
  if (err.code !== 'ENOENT') console.error(`[tradescope] cannot read ${envFile}: ${err.message}`);
}
process.env.NODE_ENV = 'production';
process.env.NEXT_TELEMETRY_DISABLED = '1';

require('./server.js');
