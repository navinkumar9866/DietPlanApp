// Scores predictions against training/test.jsonl.
// Usage: node scripts/score.mjs keywords | node scripts/score.mjs predictions.jsonl [--show]
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';
const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const { parseRules } = await vite.ssrLoadModule('/src/rules.ts');
const { readWithKeywords } = await vite.ssrLoadModule('/src/keywords.ts');
const jsonl = (f) => readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const src = process.argv[2];
const test = jsonl(process.argv.find((a) => a.startsWith('--test='))?.slice(7) ?? new URL('../training/test.jsonl', import.meta.url));
const preds = src === 'keywords' ? test.map((r) => readWithKeywords(r.t)) : jsonl(src).map((r) => parseRules(r.p));
const KEYS = ['diet', 'kcal', 'protein', 'budget', 'region', 'goal', 'avoid', 'time'];
const norm = (v) => (Array.isArray(v) ? [...v].sort().join(',') : v === undefined ? '' : String(v));
let whole = 0; const f = Object.fromEntries(KEYS.map((k) => [k, { right: 0, said: 0, gold: 0 }])); let missedAvoid = 0, goldAvoid = 0;
test.forEach((r, i) => {
  const gold = parseRules(r.y); let ok = true;
  for (const k of KEYS) {
    const g = norm(gold[k]), p = norm(preds[i][k]);
    if (g) f[k].gold++; if (p) f[k].said++; if (g && g === p) f[k].right++;
    if (g !== p) ok = false;
  }
  for (const a of gold.avoid ?? []) { goldAvoid++; if (!(preds[i].avoid ?? []).includes(a)) missedAvoid++; }
  if (ok) whole++; else if (process.argv.includes('--show')) console.log('✗', r.t, '\n   want', r.y, '\n   got ', JSON.stringify(preds[i]));
});
console.log(`${src}: whole request right ${whole}/${test.length} (${Math.round((100 * whole) / test.length)}%), items to avoid missed ${missedAvoid}/${goldAvoid}`);
console.log(KEYS.map((k) => `${k} ${f[k].right}/${f[k].gold}` + (f[k].said > f[k].right ? ` (+${f[k].said - f[k].right} wrong)` : '')).join('  '));
await vite.close();
