#!/usr/bin/env node
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

async function projectRoot() {
  const start = path.resolve(process.env.INIT_CWD || path.resolve(__dirname, '../../..'));
  // npm resolves workspaces and nested directories to its actual local prefix.
  // Use the npm CLI which launched this lifecycle, not a shell or PATH lookup.
  if (!process.env.npm_execpath) return start;
  const { stdout } = await promisify(execFile)(process.execPath, [process.env.npm_execpath, 'prefix'], {
    cwd: start, encoding: 'utf8', timeout: 15000, maxBuffer: 65536,
  });
  const prefix = stdout.trim();
  if (!prefix || !path.isAbsolute(prefix) || prefix.includes('\n') || prefix.includes('\r')) throw new Error('Unable to resolve npm project root');
  return path.resolve(prefix);
}

if (process.env.npm_config_global === 'true') {
  console.log('REMBR installed globally. Run `npx rembr-vscode setup` in a project.');
} else {
  projectRoot().then(async project => {
    const { setup } = await import('./rooted-setup.mjs');
    await setup(project);
  }).catch(error => {
    console.error(`REMBR automatic setup failed safely: ${error.message}`);
    process.exitCode = 1;
  });
}
