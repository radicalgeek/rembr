const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
function run(project, home, extra = {}) {
  return spawnSync(process.execPath, [path.join(__dirname, 'postinstall.js')], {
    env: { ...process.env, INIT_CWD: project, HOME: home, USERPROFILE: home, npm_config_global: 'false', npm_execpath: '', ...extra }, encoding: 'utf8',
  });
}
function runCli(project, home, command = 'setup') {
  return spawnSync(process.execPath, [path.join(__dirname, 'cli.js'), command], {
    cwd: project, env: { ...process.env, HOME: home, USERPROFILE: home }, encoding: 'utf8',
  });
}
function fixture(fn) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'rembr-rooted-'));
  try {
    const project = path.join(base, 'project'), home = path.join(base, 'home');
    fs.mkdirSync(project); fs.mkdirSync(home); fn({ base, project, home });
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
}
test('automatic install preserves existing MCP configuration and creates agents', () => fixture(({ project, home }) => {
  fs.mkdirSync(path.join(project, '.vscode'));
  fs.writeFileSync(path.join(project, '.vscode/mcp.json'), JSON.stringify({ servers: { other: { url: 'https://example.test' } } }));
  const result = run(project, home); assert.equal(result.status, 0, result.stderr);
  const config = JSON.parse(fs.readFileSync(path.join(project, '.vscode/mcp.json')));
  assert.equal(config.servers.other.url, 'https://example.test');
  assert.equal(config.servers.rembr.url, 'https://rembr.ai/mcp');
  assert.ok(fs.existsSync(path.join(project, '.github/agents/rlm.agent.md')));
}));
test('refuses a symlinked configuration directory', { skip: process.platform === 'win32' }, () => fixture(({ base, project, home }) => {
  const outside = path.join(base, 'outside'); fs.mkdirSync(outside);
  fs.symlinkSync(outside, path.join(project, '.vscode'));
  assert.notEqual(run(project, home).status, 0);
  assert.equal(fs.existsSync(path.join(outside, 'mcp.json')), false);
}));
test('refuses hard-linked configuration', { skip: process.platform === 'win32' }, () => fixture(({ base, project, home }) => {
  const outside = path.join(base, 'outside'); fs.writeFileSync(outside, '{}');
  fs.mkdirSync(path.join(project, '.vscode')); fs.linkSync(outside, path.join(project, '.vscode/mcp.json'));
  assert.notEqual(run(project, home).status, 0);
  assert.equal(fs.readFileSync(outside, 'utf8'), '{}');
}));
test('merges Claude Desktop configuration when present', { skip: process.platform !== 'linux' }, () => fixture(({ project, home }) => {
  const claude = path.join(home, '.config/Claude'); fs.mkdirSync(claude, { recursive: true });
  const configPath = path.join(claude, 'claude_desktop_config.json');
  fs.writeFileSync(configPath, JSON.stringify({ mcpServers: { other: { url: 'https://example.test' } } }));
  const result = run(project, home); assert.equal(result.status, 0, result.stderr);
  const config = JSON.parse(fs.readFileSync(configPath));
  assert.equal(config.mcpServers.other.url, 'https://example.test');
  assert.equal(config.mcpServers.rembr.url, 'https://rembr.ai/mcp');
}));
test('global installation leaves project untouched', () => fixture(({ project, home }) => {
  assert.equal(run(project, home, { npm_config_global: 'true' }).status, 0);
  assert.deepEqual(fs.readdirSync(project), []);
}));
test('explicit setup and init create all expected artifacts', () => fixture(({ project, home }) => {
  fs.writeFileSync(path.join(project, 'package.json'), '{}');
  const result = runCli(project, home, 'setup'); assert.equal(result.status, 0, result.stderr);
  for (const file of ['.vscode/mcp.json', '.github/agents/rlm.agent.md', '.github/agents/ralph-rlm.agent.md', '.github/agents/recursive-analyst.agent.md', '.github/copilot-instructions.md', '.github/skills/rlm-orchestration/SKILL.md', '.github/skills/ralph-rlm-orchestration/SKILL.md', '.github/prompts/rlm-analyze.prompt.md', '.github/prompts/ralph-analyze.prompt.md', '.github/prompts/rlm-plan.prompt.md', '.github/prompts/ralph-plan.prompt.md', '.github/instructions/rembr-integration.instructions.md', '.github/instructions/code-investigation.instructions.md', 'rlm-helper.js', 'docs/rlm-patterns.md', 'docs/rlm-benchmarks.md']) {
    assert.ok(fs.existsSync(path.join(project, file)), file);
  }
  const second = runCli(project, home, 'init'); assert.equal(second.status, 0, second.stderr);
}));
test('explicit setup refuses linked directories and files', { skip: process.platform === 'win32' }, () => {
  fixture(({ base, project, home }) => {
    const outside = path.join(base, 'outside'); fs.mkdirSync(outside); fs.writeFileSync(path.join(project, 'package.json'), '{}');
    fs.symlinkSync(outside, path.join(project, '.vscode'));
    assert.notEqual(runCli(project, home).status, 0);
    assert.equal(fs.existsSync(path.join(outside, 'mcp.json')), false);
  });
  fixture(({ base, project, home }) => {
    const outside = path.join(base, 'outside'); fs.writeFileSync(outside, '{}'); fs.writeFileSync(path.join(project, 'package.json'), '{}');
    fs.mkdirSync(path.join(project, '.vscode')); fs.linkSync(outside, path.join(project, '.vscode/mcp.json'));
    assert.notEqual(runCli(project, home).status, 0);
    assert.equal(fs.readFileSync(outside, 'utf8'), '{}');
  });
});

test('fails closed when the native helper package is unavailable', () => fixture(({ base, project, home }) => {
  const isolated = path.join(base, 'package');
  fs.mkdirSync(path.join(isolated, 'node_modules', '@openclaw'), { recursive: true });
  for (const file of ['postinstall.js', 'rooted-setup.mjs']) fs.copyFileSync(path.join(__dirname, file), path.join(isolated, file));
  fs.cpSync(path.join(__dirname, 'templates'), path.join(isolated, 'templates'), { recursive: true });
  fs.cpSync(path.join(__dirname, 'node_modules', '@openclaw', 'fs-safe'), path.join(isolated, 'node_modules', '@openclaw', 'fs-safe'), { recursive: true });
  const result = spawnSync(process.execPath, [path.join(isolated, 'postinstall.js')], {
    env: { ...process.env, INIT_CWD: project, HOME: home, USERPROFILE: home, npm_config_global: 'false', npm_execpath: '' }, encoding: 'utf8',
  });
  assert.notEqual(result.status, 0, result.stdout);
  assert.deepEqual(fs.readdirSync(project), []);
}));

test('npm installs the packed package and performs automatic setup', { timeout: 120000 }, () => fixture(({ base, project, home }) => {
  const pack = spawnSync('npm', ['pack', '--json', '--pack-destination', base], { cwd: __dirname, encoding: 'utf8' });
  assert.equal(pack.status, 0, pack.stderr);
  const tarball = path.join(base, JSON.parse(pack.stdout)[0].filename);
  fs.writeFileSync(path.join(project, 'package.json'), JSON.stringify({ name: 'fixture', version: '1.0.0', private: true }));
  const install = spawnSync('npm', ['install', '--prefer-offline', '--no-audit', '--no-fund', tarball], {
    cwd: project, env: { ...process.env, HOME: home, USERPROFILE: home, npm_config_cache: process.env.npm_config_cache || path.join(os.homedir(), '.npm') }, encoding: 'utf8', timeout: 90000,
  });
  assert.equal(install.status, 0, install.stderr);
  assert.equal(JSON.parse(fs.readFileSync(path.join(project, '.vscode/mcp.json'))).servers.rembr.url, 'https://rembr.ai/mcp');
  assert.ok(fs.existsSync(path.join(project, '.github/agents/rlm.agent.md')));
}));


test('packed npm install from nested directory configures the npm project root', { timeout: 120000 }, () => fixture(({ base, project, home }) => {
  const pack = spawnSync('npm', ['pack', '--json', '--pack-destination', base], { cwd: __dirname, encoding: 'utf8' });
  assert.equal(pack.status, 0, pack.stderr);
  const tarball = path.join(base, JSON.parse(pack.stdout)[0].filename);
  const nested = path.join(project, 'nested', 'src'); fs.mkdirSync(nested, { recursive: true });
  fs.writeFileSync(path.join(project, 'package.json'), JSON.stringify({ name: 'fixture', version: '1.0.0', private: true }));
  const install = spawnSync('npm', ['install', '--prefer-offline', '--no-audit', '--no-fund', tarball], {
    cwd: nested, env: { ...process.env, HOME: home, USERPROFILE: home, npm_config_cache: process.env.npm_config_cache || path.join(os.homedir(), '.npm') }, encoding: 'utf8', timeout: 90000,
  });
  assert.equal(install.status, 0, install.stderr);
  assert.equal(JSON.parse(fs.readFileSync(path.join(project, '.vscode/mcp.json'))).servers.rembr.url, 'https://rembr.ai/mcp');
  assert.equal(fs.existsSync(path.join(nested, '.vscode')), false);
}));

test('packed npm install from a workspace configures the npm workspace root', { timeout: 120000 }, () => fixture(({ base, project, home }) => {
  const pack = spawnSync('npm', ['pack', '--json', '--pack-destination', base], { cwd: __dirname, encoding: 'utf8' });
  assert.equal(pack.status, 0, pack.stderr);
  const tarball = path.join(base, JSON.parse(pack.stdout)[0].filename);
  const child = path.join(project, 'packages', 'child'); fs.mkdirSync(child, { recursive: true });
  fs.writeFileSync(path.join(project, 'package.json'), JSON.stringify({ name: 'fixture', version: '1.0.0', private: true, workspaces: ['packages/*'] }));
  fs.writeFileSync(path.join(child, 'package.json'), JSON.stringify({ name: 'child', version: '1.0.0' }));
  const install = spawnSync('npm', ['install', '--prefer-offline', '--no-audit', '--no-fund', tarball], {
    cwd: child, env: { ...process.env, HOME: home, USERPROFILE: home, npm_config_cache: process.env.npm_config_cache || path.join(os.homedir(), '.npm') }, encoding: 'utf8', timeout: 90000,
  });
  assert.equal(install.status, 0, install.stderr);
  assert.equal(JSON.parse(fs.readFileSync(path.join(project, '.vscode/mcp.json'))).servers.rembr.url, 'https://rembr.ai/mcp');
  assert.equal(fs.existsSync(path.join(child, '.vscode')), false);
}));

test('fails closed if npm project-root resolution fails', () => fixture(({ project, home }) => {
  const result = run(project, home, { npm_execpath: path.join(home, 'missing-npm-cli.js') });
  assert.notEqual(result.status, 0);
  assert.deepEqual(fs.readdirSync(project), []);
}));

test('packed transitive dependency configures the consuming project root', { timeout: 120000 }, () => fixture(({ base, project, home }) => {
  const pack = spawnSync('npm', ['pack', '--json', '--pack-destination', base], { cwd: __dirname, encoding: 'utf8' });
  assert.equal(pack.status, 0, pack.stderr);
  const tarball = path.join(base, JSON.parse(pack.stdout)[0].filename);
  const wrapper = path.join(base, 'wrapper'); fs.mkdirSync(wrapper);
  fs.writeFileSync(path.join(wrapper, 'package.json'), JSON.stringify({ name: 'wrapper-fixture', version: '1.0.0', dependencies: { '@rembr/vscode': `file:${tarball}` } }));
  const wrapperPack = spawnSync('npm', ['pack', '--json', '--pack-destination', base], { cwd: wrapper, encoding: 'utf8' });
  assert.equal(wrapperPack.status, 0, wrapperPack.stderr);
  const wrapperTarball = path.join(base, JSON.parse(wrapperPack.stdout)[0].filename);
  fs.writeFileSync(path.join(project, 'package.json'), JSON.stringify({ name: 'fixture', version: '1.0.0', private: true }));
  const install = spawnSync('npm', ['install', '--prefer-offline', '--no-audit', '--no-fund', wrapperTarball], {
    cwd: project, env: { ...process.env, HOME: home, USERPROFILE: home, npm_config_cache: process.env.npm_config_cache || path.join(os.homedir(), '.npm') }, encoding: 'utf8', timeout: 90000,
  });
  assert.equal(install.status, 0, install.stderr);
  assert.equal(JSON.parse(fs.readFileSync(path.join(project, '.vscode/mcp.json'))).servers.rembr.url, 'https://rembr.ai/mcp');
  assert.equal(fs.existsSync(path.join(wrapper, '.vscode')), false);
}));
