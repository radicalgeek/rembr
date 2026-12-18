import { readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { root } from '@openclaw/fs-safe';
import { configureFsSafeNative, getFsSafeNativeStatus } from '@openclaw/fs-safe/config';

const templates = path.join(path.dirname(fileURLToPath(import.meta.url)), 'templates');
const defaults = { symlinks: 'reject', mutationSymlinks: 'reject', hardlinks: 'reject' };
const server = { url: 'https://rembr.ai/mcp', type: 'http' };

async function template(name) { return readFile(path.join(templates, name)); }
async function createIfMissing(workspace, destination, source, mode) {
  if (await workspace.exists(destination)) return;
  // create is exclusive; a concurrent creator cannot be overwritten.
  await workspace.create(destination, await template(source), { mode });
}
async function mergeConfig(workspace, destination, key) {
  let config = {};
  if (await workspace.exists(destination)) {
    config = JSON.parse(await workspace.readText(destination));
    if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error('Invalid MCP configuration');
  }
  const existing = config[key];
  if (existing !== undefined && (!existing || typeof existing !== 'object' || Array.isArray(existing))) {
    throw new Error('Invalid MCP server configuration');
  }
  config[key] = { ...existing, rembr: server };
  if (key === 'servers' && !config.inputs) config.inputs = [];
  await workspace.write(destination, JSON.stringify(config, null, 2));
}

export async function setup(project) {
  configureFsSafeNative({ mode: 'require' });
  const native = await getFsSafeNativeStatus({ probe: true });
  if (!native.loaded) throw new Error(`Native filesystem safety helper unavailable: ${native.reason}`);
  const workspace = await root(project, defaults);
  await mergeConfig(workspace, '.vscode/mcp.json', 'servers');

  const home = await root(os.homedir(), defaults);
  const claude = process.platform === 'darwin' ? 'Library/Application Support/Claude'
    : process.platform === 'win32' ? 'AppData/Roaming/Claude' : '.config/Claude';
  if (await home.exists(claude)) await mergeConfig(home, `${claude}/claude_desktop_config.json`, 'mcpServers');

  const files = [
    ['.github/agents/rlm.agent.md', 'agents/rlm.agent.md'],
    ['.github/agents/ralph-rlm.agent.md', 'agents/ralph-rlm.agent.md'],
    ['.github/agents/recursive-analyst.agent.md', 'recursive-agent.agent.md'],
    ['.github/copilot-instructions.md', 'copilot-instructions.md'],
    ...['rlm-orchestration', 'ralph-rlm-orchestration'].map(n => [`.github/skills/${n}/SKILL.md`, `skills/${n}/SKILL.md`]),
    ...['rlm-analyze', 'ralph-analyze', 'rlm-plan', 'ralph-plan'].map(n => [`.github/prompts/${n}.prompt.md`, `prompts/${n}.prompt.md`]),
    ...['rembr-integration', 'code-investigation'].map(n => [`.github/instructions/${n}.instructions.md`, `instructions/${n}.instructions.md`]),
    ['rlm-helper.js', 'rlm-helper.js', 0o755],
    ['docs/rlm-patterns.md', 'rlm-getting-started.md'],
    ['docs/rlm-benchmarks.md', 'rlm-benchmarks.md'],
  ];
  for (const [destination, source, mode] of files) await createIfMissing(workspace, destination, source, mode);
  console.log('REMBR project configuration installed.');
}
