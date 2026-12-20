// Unit tests for the analysis (no VS Code). Run: npm run build && npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { codeDiagnostics, manifestDiagnostics, hoverMarkdown, rewriteFor, canRewrite, rangeOn, severityOf, isCode, isManifest, registry } from '../../dist/analyze.mjs';

const fixture = readFileSync(new URL('../fixtures/proxycurl.js', import.meta.url), 'utf8');
const TODAY = '2026-12-19';

test('a Proxycurl call is underlined on its URL as an error, with the date in the message', () => {
  const d = codeDiagnostics(fixture, { todayIso: TODAY });
  assert.equal(d.length, 1);
  assert.equal(d[0].line, 1);
  assert.equal(d[0].severity, 'error');
  const line = fixture.split('\n')[1];
  assert.ok(line.slice(d[0].start, d[0].end).startsWith('https://nubela.co/proxycurl/'), line.slice(d[0].start, d[0].end));
  assert.match(d[0].message, /^Proxycurl: Shut down on 4 July 2025\./);
});

test('clean code has nothing; huge text is skipped', () => {
  assert.deepEqual(codeDiagnostics("fetch('https://api.github.com/user')", { todayIso: TODAY }), []);
  assert.deepEqual(codeDiagnostics('x'.repeat(2 * 1024 * 1024)), []);
});

test('fail level: a scheduled shutdown far away is a warning at "scheduled" and an error never at "ended"', () => {
  const far = { status: 'scheduled', date: '2030-01-01' };
  const near = { status: 'scheduled', date: '2027-01-10' };
  assert.equal(severityOf(near, 'scheduled', 90, TODAY), 'error');
  assert.equal(severityOf(far, 'scheduled', 90, TODAY), 'warning');
  assert.equal(severityOf(near, 'ended', 90, TODAY), 'warning');
  assert.equal(severityOf({ status: 'ended', date: '2025-01-01' }, 'ended', 90, TODAY), 'error');
  assert.equal(severityOf({ status: 'moved' }, 'scheduled', 90, TODAY), 'info');
});

test('hover: status, summary, the notice link and the details link; no raw markdown from data', () => {
  const f = codeDiagnostics(fixture, { todayIso: TODAY })[0].finding;
  const md = hoverMarkdown(f, TODAY);
  assert.match(md, /\*\*Proxycurl\*\* · Shut down on 4 July 2025/);
  assert.match(md, /\[The vendor's notice\]\(https:\/\/nubela\.co\/blog\/goodbye-proxycurl\/\)/);
  assert.match(md, /\[Details and replacements\]\(https:\/\/watch\.scriptsold\.com\/service\/proxycurl\/\)/);
  assert.match(md, /Quick fix available/);
});

test('quick fix: the whole-file rewrite replaces the call and keeps the rest', () => {
  const r = rewriteFor(fixture, 'proxycurl');
  assert.ok(r, 'a rewrite exists');
  assert.ok(!r.code.includes('nubela.co/proxycurl/api'), 'the old call is gone');
  assert.match(r.code, /api\.foxapis\.com\/v1\/enrich_person/);
  assert.match(r.code, /export \{ profile \};/);
  assert.equal(rewriteFor(fixture, 'bing-search'), null, 'no rewrite for an API the file does not call');
});

test('the range falls back to the line when no host is on it', () => {
  const r = rangeOn('    import proxycurl', { hosts: ['nubela.co'] }, ['proxycurl']);
  assert.deepEqual(r, { start: 11, end: 20 });
});

test('dependency files: a deprecated package from the answer is underlined on its name', () => {
  const text = '{\n  "dependencies": {\n    "request": "2.88.2"\n  }\n}\n';
  const answers = { packages: [{ eco: 'npm', name: 'request', version: '2.88.2', deprecated: true, message: 'request has been deprecated' }], runtimes: [] };
  const d = manifestDiagnostics('package.json', text, answers, { todayIso: TODAY });
  assert.ok(d.length >= 1, JSON.stringify(d));
  const line = text.split('\n')[d[0].line];
  assert.equal(line.slice(d[0].start, d[0].end), 'request');
});

test('runtimes say end of life, not shut down', () => {
  const text = '{\n  "engines": { "node": "16" }\n}\n';
  const answers = { packages: [], runtimes: [{ product: 'nodejs', version: '16', status: 'ended', eol: '2023-09-11' }] };
  const d = manifestDiagnostics('package.json', text, answers, { todayIso: TODAY });
  assert.equal(d.length, 1, JSON.stringify(d));
  assert.equal(d[0].severity, 'error');
  assert.match(d[0].message, /End of life on 11 September 2023/);
});

test('file kinds', () => {
  assert.equal(isCode('a/b.py'), true);
  assert.equal(isCode('README.md'), false);
  assert.equal(isManifest('x/package.json'), true);
  assert.equal(isManifest('requirements.txt'), true);
  assert.ok(registry.apis.length > 20);
});

test('0.1.1: an AI model id in code is flagged with the vendor date and replacement', () => {
  const code = 'import OpenAI from "openai";\nconst r = await client.chat.completions.create({ model: "gpt-4o", messages });\n';
  const d = codeDiagnostics(code, { todayIso: '2026-12-20' });
  assert.equal(d.length, 1);
  assert.equal(d[0].line, 1);
  assert.equal(code.split('\n')[1].slice(d[0].start, d[0].end).includes('gpt-4o'), true);
  assert.match(d[0].message, /2027|14 January 2027|January 14, 2027/);
  assert.match(d[0].message, /gpt-6-luna/);
});

// sunset-watch row 6033: the quick fix also moves calls to the replacement the vendor names.
test('quick fix: vendor-successor rules (X v1.1 search -> v2, GitHub Actions artifact v3 -> v4)', () => {
  assert.equal(canRewrite('x-v11-search'), true);
  assert.equal(canRewrite('gh-actions-artifact-v3'), true);
  const js = 'async function search(q) {\n  const r = await fetch(`https://api.twitter.com/1.1/search/tweets.json?q=${encodeURIComponent(q)}&count=50`);\n  return r.json();\n}\n';
  const r = rewriteFor(js, 'x-v11-search');
  assert.ok(r, 'a rewrite exists');
  assert.match(r.code, /\/\/ SCRIPTSOLD: X API v1\.1 search -> X API v2 recent search/);
  assert.match(r.code, /api\.x\.com\/2\/tweets\/search\/recent\?query=\$\{encodeURIComponent\(q\)\}&max_results=50/);
  assert.deepEqual(r.unfilled, ['place']);
  const wf = 'jobs:\n  b:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/upload-artifact@v3\n';
  assert.match(rewriteFor(wf, 'gh-actions-artifact-v3').code, /actions\/upload-artifact@v4/);
  // One call the rule cannot carry over (result_type) leaves the whole file alone: no quick fix.
  const mixed = js + 'async function b(q) {\n  const r = await fetch(`https://api.twitter.com/1.1/search/tweets.json?q=${q}&result_type=mixed`);\n  return r.json();\n}\n';
  assert.equal(rewriteFor(mixed, 'x-v11-search'), null);
});
