// What the extension shows, worked out without VS Code so it can be tested in Node.
// Code is read here and never sent anywhere. Only package names, versions and runtime versions are sent to scriptsold.com
// for the end-of-life check (dependencies.js), and only when the setting allows it.
import { detect } from '../engine/public/scan/engine/detect.js';
import { kindOf } from '../engine/public/scan/manifests.js';
import { CODE_EXT, SITE, failsBuild, moreLink, readManifests, checkJobs, dependencyFindings } from '../engine/cli/core.js';
import { resurrect } from '../engine/src/lib/fixit-engine/resurrect.js';
import registry from '../engine/data/registry.json';
import fixRegistry from '../engine/data/resurrect-registry.json';
import replacements from '../engine/data/replacements.json';

export { registry, fixRegistry, replacements, checkJobs, dependencyFindings };
export const MAX_TEXT = 100 * 1024; // the rewrite engine's own limit; detection reads up to 1 MB
export const MAX_DETECT = 1024 * 1024;
const URL_RE = /(?:https?:\/\/)?((?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,})((?:\/[^\s'"`)<>\\]*)?)/g;

export const isManifest = (fileName) => Boolean(kindOf(String(fileName).replace(/\\/g, '/'), ''));
export const isCode = (fileName) => CODE_EXT.test(String(fileName));

const hostMatches = (host, h) => { const x = host.toLowerCase(); return x === h || x.endsWith(`.${h}`); };

// Columns of what to underline on a line: the URL with the API's host, else an SDK name from the evidence, else the line.
export function rangeOn(lineText, api, evidence = []) {
  URL_RE.lastIndex = 0;
  let m;
  while ((m = URL_RE.exec(lineText))) {
    if ((api.hosts || []).some((h) => hostMatches(m[1], h))) return { start: m.index, end: m.index + m[0].length };
  }
  for (const e of evidence) {
    const needle = String(e || '').trim();
    if (needle.length < 3) continue;
    const i = lineText.indexOf(needle);
    if (i >= 0) return { start: i, end: i + needle.length };
  }
  const start = lineText.length - lineText.trimStart().length;
  return { start, end: Math.max(start + 1, lineText.trimEnd().length) };
}

// 'error' when it fails at the chosen level, 'warning' when it is listed but does not fail there, 'info' for a move.
export function severityOf(f, failOn, days, todayIso) {
  if (failsBuild(f, failOn, days, todayIso)) return 'error';
  return f.status === 'moved' ? 'info' : 'warning';
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const longDate = (iso) => { if (!iso) return ''; const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };
export function statusText(f, todayIso) {
  const gone = f.kind === 'runtime' ? 'End of life' : 'Shut down';
  if (f.status === 'ended') return f.date ? `${gone} on ${longDate(f.date)}` : gone;
  if (f.status === 'scheduled') {
    if (!f.date) return f.kind === 'runtime' ? 'End of life announced' : 'Shutdown announced';
    const days = Math.round((Date.parse(f.date) - Date.parse(todayIso)) / 86400000);
    return `${f.kind === 'runtime' ? 'End of life on' : 'Shuts down on'} ${longDate(f.date)}${days >= 0 ? ` (in ${days} days)` : ''}`;
  }
  if (f.status === 'moved') return 'Moved: the vendor announced a change';
  return 'Deprecated';
}

// Diagnostics for a code file: [{ line, start, end, severity, message, finding }].
export function codeDiagnostics(text, { failOn = 'scheduled', days = 90, todayIso = new Date().toISOString().slice(0, 10) } = {}) {
  if (!text || text.length > MAX_DETECT) return [];
  let hits = [];
  try { hits = detect(text, registry); } catch { hits = []; }
  const lines = text.split('\n');
  const out = [];
  const seen = new Set();
  for (const h of hits) {
    const api = registry.apis.find((a) => a.id === h.apiId);
    if (!api) continue;
    const line = h.line === null || h.line === undefined ? 0 : Number(h.line);
    const key = `${api.id}:${line}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const f = { kind: 'api', id: api.id, name: api.name, status: api.status, date: api.date || null, notice: api.source?.url || null, summary: api.summary || '', line: line + 1 };
    const r = rangeOn((lines[line] || '').replace(/\r$/, ''), api, h.evidence || []);
    const severity = severityOf(f, failOn, days, todayIso);
    out.push({ line, start: r.start, end: r.end, severity, message: `${api.name}: ${statusText(f, todayIso)}. ${api.summary || ''}`.trim(), finding: f });
  }
  return out;
}

// Diagnostics for a dependency file, after the end-of-life answers came back (or with none, offline).
export function manifestDiagnostics(fileName, text, answers, { failOn = 'scheduled', days = 90, todayIso = new Date().toISOString().slice(0, 10) } = {}) {
  const manifests = readManifests([{ path: fileName, text }]);
  const lines = text.split('\n');
  return dependencyFindings(manifests, answers, {}).map((f) => {
    const line = Math.max(0, Number(f.line || 1) - 1);
    const lt = (lines[line] || '').replace(/\r$/, '');
    const name = f.name || f.what || '';
    const i = name ? lt.indexOf(name) : -1;
    const start = i >= 0 ? i : lt.length - lt.trimStart().length;
    const end = i >= 0 ? i + name.length : Math.max(start + 1, lt.trimEnd().length);
    return { line, start, end, severity: severityOf(f, failOn, days, todayIso), message: `${f.what}: ${statusText(f, todayIso)}.`, finding: f };
  });
}
export const manifestJobs = (fileName, text) => checkJobs(readManifests([{ path: fileName, text }]));

// The hover card, as Markdown (VS Code renders it; links open in the browser).
export function hoverMarkdown(f, todayIso = new Date().toISOString().slice(0, 10)) {
  const parts = [`**${esc(f.name || f.what)}** · ${statusText(f, todayIso)}`];
  if (f.summary) parts.push(esc(f.summary));
  const links = [];
  if (f.notice) links.push(`[The vendor's notice](${f.notice})`);
  if (f.kind === 'api') {
    links.push(`[Details and replacements](https://watch.scriptsold.com/service/${encodeURIComponent(f.id)}/)`);
    const opts = (replacements.apis || {})[f.id] || [];
    if (opts.length) parts.push(`Replacements: ${opts.slice(0, 3).map((o) => (o.url ? `[${esc(o.name)}](${o.url})` : esc(o.name))).join(', ')}`);
  } else links.push(`[Check your project](${moreLink(null)})`);
  parts.push(links.join(' · '));
  if (f.kind === 'api' && canRewrite(f.id)) parts.push('Quick fix available: rewrite this call (preview before it is applied).');
  return parts.join('\n\n');
}
const esc = (s) => String(s).replace(/[\\`*_{}[\]<>]/g, (c) => `\\${c}`);

export const canRewrite = (apiId) => (fixRegistry.apis || []).some((a) => a.id === apiId && (a.endpoints || []).some((e) => e.mapping));

// The whole-file rewrite for one API, or null when it would not replace every call to it in full.
export function rewriteFor(text, apiId) {
  if (!canRewrite(apiId) || !text || new TextEncoder().encode(text).length > MAX_TEXT) return null;
  const reg = { ...fixRegistry, apis: fixRegistry.apis.filter((a) => a.id === apiId) };
  let r;
  try { r = resurrect(text, { registry: reg, catalog: { endpoints: [] }, redact: false }); } catch { return null; }
  if (!r.matches.length || r.matches.some((m) => !m.replaced) || r.unmapped.length) return null;
  const after = r.code.endsWith('\n') || !text.endsWith('\n') ? r.code : `${r.code}\n`;
  if (after === text) return null;
  return { code: after, notes: r.notes || [], unfilled: (r.unfilled || []).map((u) => u.field) };
}
