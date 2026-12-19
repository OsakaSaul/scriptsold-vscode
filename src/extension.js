// Scriptsold for VS Code (row 5971): underline calls to dead and dying APIs, ended runtimes and deprecated packages.
// Hover: status, date, the vendor's notice and what replaces it. Quick fix: rewrite the call (always shown as a preview
// first). Status bar: how many in this file. Code never leaves the machine; see dependencies below.
import * as vscode from 'vscode';
import { codeDiagnostics, manifestDiagnostics, manifestJobs, hoverMarkdown, rewriteFor, isCode, isManifest, canRewrite } from './analyze.js';

const VERSION = '0.1.0';
const SITE = 'https://scriptsold.com';
const SEVERITY = { error: vscode.DiagnosticSeverity.Error, warning: vscode.DiagnosticSeverity.Warning, info: vscode.DiagnosticSeverity.Information };
const SOURCE = 'Scriptsold';
const UNTITLED_LANGS = ['javascript', 'javascriptreact', 'typescript', 'typescriptreact', 'python'];

/** @type {vscode.DiagnosticCollection} */
let collection;
/** uri -> [{ range, item }] */
const items = new Map();
const timers = new Map();
const depCache = new Map(); // uri -> { version, answers }
let statusItem;

const settings = () => {
  const c = vscode.workspace.getConfiguration('scriptsold');
  return { failOn: c.get('failLevel', 'scheduled'), days: Number(c.get('days', 90)), deps: c.get('checkDependencies', true), enabled: c.get('enabled', true) };
};
const today = () => new Date().toISOString().slice(0, 10);

// Only package names, versions and runtime versions are sent, as the Scan page and the CLI do.
async function checkDependencies(jobs) {
  const res = { packages: [], runtimes: [], failed: 0 };
  for (const job of jobs) {
    try {
      const r = await fetch(`${SITE}/scan/api/check`, { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': `scriptsold-vscode/${VERSION} (+${SITE}/ci/)` }, body: JSON.stringify(job), signal: AbortSignal.timeout(20000) });
      if (!r.ok) { res.failed += 1; continue; }
      const d = await r.json();
      res.packages.push(...(d.packages || []));
      res.runtimes.push(...(d.runtimes || []));
    } catch { res.failed += 1; }
  }
  return res;
}

async function analyze(doc) {
  if (!['file', 'untitled'].includes(doc.uri.scheme)) return;
  const s = settings();
  const key = doc.uri.toString();
  if (!s.enabled) { collection.delete(doc.uri); items.delete(key); updateStatus(); return; }
  const name = doc.fileName;
  const text = doc.getText();
  const opts = { failOn: s.failOn, days: s.days, todayIso: today() };
  let found = [];
  if (isManifest(name)) {
    if (s.deps) {
      let cached = depCache.get(key);
      if (!cached || cached.version !== doc.version) {
        const jobs = manifestJobs(name, text);
        cached = { version: doc.version, answers: jobs.length ? await checkDependencies(jobs) : { packages: [], runtimes: [] } };
        depCache.set(key, cached);
      }
      if (doc.version !== cached.version) return; // edited while we waited; the next run covers it
      found = manifestDiagnostics(name, text, cached.answers, opts);
    }
  } else if (isCode(name) || (doc.isUntitled && UNTITLED_LANGS.includes(doc.languageId))) {
    found = codeDiagnostics(text, opts);
  }
  const list = found.map((f) => {
    const range = new vscode.Range(f.line, f.start, f.line, f.end);
    const d = new vscode.Diagnostic(range, f.message, SEVERITY[f.severity]);
    d.source = SOURCE;
    d.code = f.finding.kind === 'api' ? { value: f.finding.id, target: vscode.Uri.parse(`https://watch.scriptsold.com/service/${encodeURIComponent(f.finding.id)}/`) } : (f.finding.name || undefined);
    return { d, range, item: f };
  });
  collection.set(doc.uri, list.map((x) => x.d));
  items.set(key, list);
  updateStatus();
}

function schedule(doc, ms = 400) {
  const key = doc.uri.toString();
  clearTimeout(timers.get(key));
  timers.set(key, setTimeout(() => { timers.delete(key); analyze(doc).catch(() => {}); }, ms));
}

function updateStatus() {
  const ed = vscode.window.activeTextEditor;
  const list = ed ? items.get(ed.document.uri.toString()) || [] : [];
  const n = list.filter((x) => x.item.severity !== 'info').length;
  if (!ed || !settings().enabled) { statusItem.hide(); return; }
  statusItem.text = n ? `$(warning) Scriptsold: ${n}` : '$(check) Scriptsold';
  statusItem.tooltip = n ? `${n} call${n === 1 ? '' : 's'} to dead or dying APIs or packages in this file. Click to see them.` : 'No dead or dying APIs, ended runtimes or deprecated packages found in this file.';
  statusItem.show();
}

const hoverProvider = {
  provideHover(doc, pos) {
    const list = items.get(doc.uri.toString()) || [];
    const hit = list.find((x) => x.range.contains(pos));
    if (!hit) return null;
    const md = new vscode.MarkdownString(hoverMarkdown(hit.item.finding, today()));
    md.isTrusted = false;
    return new vscode.Hover(md, hit.range);
  },
};

const codeActions = {
  provideCodeActions(doc, range) {
    const list = (items.get(doc.uri.toString()) || []).filter((x) => x.range.intersection(range));
    const out = [];
    const done = new Set();
    for (const x of list) {
      const f = x.item.finding;
      if (f.kind !== 'api' || done.has(f.id)) continue;
      done.add(f.id);
      if (canRewrite(f.id)) {
        const r = rewriteFor(doc.getText(), f.id);
        if (r) {
          const a = new vscode.CodeAction(`Rewrite the ${f.name} call (preview first)`, vscode.CodeActionKind.QuickFix);
          const edit = new vscode.WorkspaceEdit();
          const whole = new vscode.Range(doc.positionAt(0), doc.positionAt(doc.getText().length));
          edit.replace(doc.uri, whole, r.code, { needsConfirmation: true, label: `Rewrite the ${f.name} call`, description: r.unfilled.length ? `Fields the new call cannot fill come back empty: ${r.unfilled.join(', ')}` : 'Check the TODO lines before you run it.' });
          a.edit = edit;
          a.diagnostics = [x.d];
          a.isPreferred = true;
          out.push(a);
        }
      }
      const open = new vscode.CodeAction(`Open the ${f.name} notice and replacements`, vscode.CodeActionKind.QuickFix);
      open.command = { command: 'vscode.open', title: 'Open', arguments: [vscode.Uri.parse(`https://watch.scriptsold.com/service/${encodeURIComponent(f.id)}/`)] };
      open.diagnostics = [x.d];
      out.push(open);
    }
    return out;
  },
};

export function activate(context) {
  collection = vscode.languages.createDiagnosticCollection('scriptsold');
  statusItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 50);
  statusItem.name = 'Scriptsold';
  statusItem.command = 'workbench.actions.view.problems';
  const selector = [{ scheme: 'file' }, { scheme: 'untitled' }];
  context.subscriptions.push(
    collection, statusItem,
    vscode.languages.registerHoverProvider(selector, hoverProvider),
    vscode.languages.registerCodeActionsProvider(selector, codeActions, { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix] }),
    vscode.workspace.onDidOpenTextDocument((d) => schedule(d, 0)),
    vscode.workspace.onDidChangeTextDocument((e) => schedule(e.document)),
    vscode.workspace.onDidCloseTextDocument((d) => { collection.delete(d.uri); items.delete(d.uri.toString()); depCache.delete(d.uri.toString()); }),
    vscode.window.onDidChangeActiveTextEditor(() => updateStatus()),
    vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration('scriptsold')) { depCache.clear(); for (const d of vscode.workspace.textDocuments) schedule(d, 0); } }),
    vscode.commands.registerCommand('scriptsold.checkFile', () => { const ed = vscode.window.activeTextEditor; if (ed) return analyze(ed.document); return undefined; }),
  );
  for (const d of vscode.workspace.textDocuments) schedule(d, 0);
  updateStatus();
  return { analyze, items };
}

export function deactivate() {
  for (const t of timers.values()) clearTimeout(t);
}
