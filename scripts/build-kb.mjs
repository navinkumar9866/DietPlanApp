// Turns the hand-written knowledge base (kb/) into src/data/kb.json.
// Nutrition is calculated from ingredients, never typed in by hand.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { parse } from 'yaml';

const read = (f) => readFileSync(new URL(`../kb/${f}`, import.meta.url), 'utf8');
const ingredients = parse(read('ingredients.yaml'));
const recipes = parse(read('recipes.yaml'));
const usda = JSON.parse(read('usda.json'));
const KEYS = ['kcal', 'protein', 'fat', 'carbs', 'fibre', 'sodium', 'iron', 'calcium'];
const ROLES = ['breakfast', 'staple', 'protein', 'sabzi', 'onepot', 'side', 'snack', 'drink', 'fruit'];
const REGIONS = ['north', 'south', 'west', 'east', 'all'];
const TAGS = ['meat', 'fish', 'shellfish', 'egg', 'dairy', 'gluten', 'peanut', 'nuts', 'soy', 'sesame', 'mustard', 'root'];
const fail = (m) => { throw new Error(m); };
const round = (x) => Math.round(x * 10) / 10;

const outIng = {};
for (const [id, i] of Object.entries(ingredients)) {
  for (const t of i.tags ?? []) TAGS.includes(t) || fail(`${id}: unknown tag ${t}`);
  i.price > 0 || fail(`${id}: missing price`);
  i.custom || usda[i.fdc] || fail(`${id}: no USDA record ${i.fdc}`);
  outIng[id] = { name: i.name, price: i.price, tags: i.tags ?? [], source: i.custom ? 'typical label values' : `USDA ${i.fdc}`, proxy: !!i.proxy };
}

const seen = new Set();
const outRec = recipes.map((r) => {
  seen.has(r.id) && fail(`duplicate id ${r.id}`);
  seen.add(r.id);
  ROLES.includes(r.role) || fail(`${r.id}: role ${r.role}`);
  REGIONS.includes(r.region) || fail(`${r.id}: region ${r.region}`);
  const n = Object.fromEntries(KEYS.map((k) => [k, 0]));
  const tags = new Set();
  for (const [ing, grams] of Object.entries(r.ing)) {
    const def = ingredients[ing] ?? fail(`${r.id}: unknown ingredient ${ing}`);
    const per100 = def.custom ?? usda[def.fdc];
    for (const k of KEYS) n[k] += ((per100[k] ?? 0) * grams) / 100;
    for (const t of def.tags ?? []) tags.add(t);
  }
  return { id: r.id, name: r.name, region: r.region, role: r.role, serving: r.serving, min: r.min, ing: r.ing, steps: r.steps, tags: [...tags].sort(), n: Object.fromEntries(KEYS.map((k) => [k, round(n[k])])) };
});

mkdirSync(new URL('../src/data/', import.meta.url), { recursive: true });
writeFileSync(new URL('../src/data/kb.json', import.meta.url), JSON.stringify({ ingredients: outIng, recipes: outRec }));
console.log(`${outRec.length} recipes, ${Object.keys(outIng).length} ingredients`);
if (process.argv.includes('--table')) for (const r of outRec) console.log([r.role, r.id, r.n.kcal, 'P' + r.n.protein, 'F' + r.n.fat, 'Fb' + r.n.fibre, 'Na' + r.n.sodium, r.tags.join('/')].join('  '));
