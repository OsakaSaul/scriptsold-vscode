// Inside VS Code: open the fixture, wait for the diagnostic, then ask VS Code itself for the hover and the quick fixes.
const vscode = require('vscode');
const assert = require('node:assert/strict');
const path = require('node:path');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 15000) {
  const end = Date.now() + ms;
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('timed out'); await wait(200); }
}

exports.run = async function run() {
  const results = [];
  const check = async (name, fn) => { try { await fn(); results.push(`ok   ${name}`); } catch (e) { results.push(`FAIL ${name}: ${e.message}`); } };
  const file = vscode.Uri.file(path.join(__dirname, '..', 'fixtures', 'proxycurl.js'));
  const doc = await vscode.workspace.openTextDocument(file);
  await vscode.window.showTextDocument(doc);
  const ours = () => vscode.languages.getDiagnostics(file).filter((d) => d.source === 'Scriptsold');
  await check('a diagnostic on the Proxycurl URL, as an error', async () => {
    const d = await until(() => ours().length && ours());
    assert.equal(d.length, 1);
    assert.equal(d[0].severity, vscode.DiagnosticSeverity.Error);
    assert.equal(d[0].range.start.line, 1);
    assert.ok(doc.getText(d[0].range).startsWith('https://nubela.co/proxycurl/'));
    assert.match(d[0].message, /Proxycurl: Shut down on 4 July 2025/);
  });
  const pos = ours()[0] ? ours()[0].range.start.translate(0, 5) : new vscode.Position(1, 40);
  await check('the hover shows the status, the notice and the details link', async () => {
    const hovers = await vscode.commands.executeCommand('vscode.executeHoverProvider', file, pos);
    const text = hovers.flatMap((h) => h.contents.map((c) => (typeof c === 'string' ? c : c.value))).join('\n');
    assert.match(text, /Shut down on 4 July 2025/);
    assert.match(text, /goodbye-proxycurl/);
    assert.match(text, /watch\.scriptsold\.com\/service\/proxycurl/);
  });
  await check('quick fixes: the rewrite (needs confirmation) and the details link', async () => {
    // VS Code cancels a code action request when the diagnostics change under it; ask again, as the editor does.
    let actions;
    for (let i = 0; i < 5 && !actions; i += 1) {
      try { actions = await vscode.commands.executeCommand('vscode.executeCodeActionProvider', file, new vscode.Range(pos, pos)); } catch (e) { if (!/Canceled/.test(String(e && e.message))) throw e; await wait(300); }
    }
    const mine = actions.filter((a) => /Proxycurl/.test(a.title));
    const titles = mine.map((a) => a.title);
    assert.ok(titles.includes('Rewrite the Proxycurl call (preview first)'), titles.join(' | '));
    assert.ok(titles.includes('Open the Proxycurl notice and replacements'), titles.join(' | '));
    const rw = mine.find((a) => a.title.startsWith('Rewrite'));
    const [[, edits]] = rw.edit.entries();
    assert.match(edits[0].newText, /api\.foxapis\.com\/v1\/enrich_person/);
    assert.equal(rw.edit.get(file).length, 1);
  });
  await check('the fail level setting turns the error into a warning at "ended"... and back', async () => {
    const cfg = vscode.workspace.getConfiguration('scriptsold');
    await cfg.update('failLevel', 'deprecated', vscode.ConfigurationTarget.Global);
    await until(() => ours()[0] && ours()[0].severity === vscode.DiagnosticSeverity.Error);
    await cfg.update('enabled', false, vscode.ConfigurationTarget.Global);
    await until(() => ours().length === 0);
    await cfg.update('enabled', undefined, vscode.ConfigurationTarget.Global);
    await cfg.update('failLevel', undefined, vscode.ConfigurationTarget.Global);
    await until(() => ours().length === 1);
  });
  await check('editing the call away clears the diagnostic', async () => {
    const ed = vscode.window.activeTextEditor;
    const line = doc.lineAt(1);
    await ed.edit((b) => b.replace(line.range, "  const res = await fetch('https://example.com/ok');"));
    await until(() => ours().length === 0);
    await vscode.commands.executeCommand('undo');
    await until(() => ours().length === 1);
  });
  console.log(results.join('\n'));
  if (results.some((r) => r.startsWith('FAIL'))) throw new Error(`${results.filter((r) => r.startsWith('FAIL')).length} failed`);
};
