#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');

function findProject(start) {
  let current = path.resolve(start);
  while (true) {
    if (fs.existsSync(path.join(current, 'package.json')) || fs.existsSync(path.join(current, '.git'))) return current;
    const parent = path.dirname(current);
    if (parent === current) return path.resolve(start);
    current = parent;
  }
}

async function setup(_interactive = false, rootOverride) {
  const { setup: rootedSetup } = await import('./rooted-setup.mjs');
  await rootedSetup(rootOverride ? path.resolve(rootOverride) : findProject(process.cwd()));
}

module.exports = { setup };
if (require.main === module) setup(true).catch(error => {
  console.error(`REMBR setup failed safely: ${error.message}`);
  process.exitCode = 1;
});
