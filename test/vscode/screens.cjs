// Not a test: drives the real editor (diagnostic, hover, quick fix menu) and saves a picture of each, for the listing
// and the report. Run: node test/run-vscode.mjs screens   (pictures go to SCREENS_DIR, default ./screens)
const vscode = require('vscode');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const dir = process.env.SCREENS_DIR || path.join(__dirname, '..', '..', 'screens');
const shot = (name) => console.log(execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, '..', 'capture-window.ps1'), '-Title', 'proxycurl.js', '-Out', path.join(dir, name)], { encoding: 'utf8' }).trim());

exports.run = async function run() {
  require('node:fs').mkdirSync(dir, { recursive: true });
  const file = vscode.Uri.file(path.join(__dirname, '..', 'fixtures', 'proxycurl.js'));
  const doc = await vscode.workspace.openTextDocument(file);
  const ed = await vscode.window.showTextDocument(doc);
  await vscode.commands.executeCommand('workbench.action.closeSidebar');
  await vscode.commands.executeCommand('workbench.action.closeAuxiliaryBar').then(undefined, () => {});
  await vscode.commands.executeCommand('notifications.clearAll').then(undefined, () => {});
  for (let i = 0; i < 50 && !vscode.languages.getDiagnostics(file).length; i += 1) await wait(200);
  const d = vscode.languages.getDiagnostics(file)[0];
  await vscode.commands.executeCommand('workbench.actions.view.problems');
  await vscode.window.showTextDocument(doc);
  const at = d.range.start.translate(0, 12);
  ed.selection = new vscode.Selection(at, at);
  await wait(1500);
  shot('1-diagnostic.png');
  await vscode.commands.executeCommand('editor.action.showHover');
  await wait(1500);
  shot('2-hover.png');
  await vscode.commands.executeCommand('editor.action.hideHover');
  await vscode.commands.executeCommand('editor.action.quickFix');
  await wait(1500);
  shot('3-quick-fix.png');
  await vscode.commands.executeCommand('hideCodeActionWidget');
};
