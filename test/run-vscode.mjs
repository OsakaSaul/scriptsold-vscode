// Runs test/vscode/suite.cjs inside VS Code with this extension loaded. Uses the VS Code installed on this machine
// when VSCODE_PATH is set (nothing is downloaded), else @vscode/test-electron downloads the stable build.
import { runTests } from '@vscode/test-electron';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve('.');
const userData = mkdtempSync(join(tmpdir(), 'scriptsold-vscode-test-'));
// A fresh profile: no other extension loads (empty extensions folder), no prompts, no chat pane.
const extDir = join(userData, 'extensions');
mkdirSync(join(userData, 'User'), { recursive: true });
mkdirSync(extDir, { recursive: true });
writeFileSync(join(userData, 'User', 'settings.json'), JSON.stringify({ 'git.openRepositoryInParentFolders': 'never', 'git.enabled': false, 'workbench.startupEditor': 'none', 'chat.disableAIFeatures': true, 'workbench.secondarySideBar.defaultVisibility': 'hidden', 'window.commandCenter': false, 'telemetry.telemetryLevel': 'off', 'update.mode': 'none' }));
try {
  await runTests({
    vscodeExecutablePath: process.env.VSCODE_PATH || undefined,
    extensionDevelopmentPath: root,
    extensionTestsPath: join(root, 'test', 'vscode', process.argv[2] === 'screens' ? 'screens.cjs' : 'suite.cjs'),
    launchArgs: [join(root, 'test', 'fixtures'), `--extensions-dir=${extDir}`, '--disable-workspace-trust', `--user-data-dir=${userData}`, '--skip-welcome', '--skip-release-notes'],
  });
  console.log('vscode tests passed');
} catch (e) {
  console.error('vscode tests failed', e?.message || e);
  process.exit(1);
}
