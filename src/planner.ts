import { allowed, costOf, produceOf, recipes, defaultPrices, type Prices } from './kb';
import type { DayPlan, Item, Nutrition, Recipe, Rules, Slot } from './types';

/** The part of HiGHS we use. Passed in so the browser and the tests can load it differently. */
export interface Solver {
  solve(lp: string, opts?: Record<string, unknown>): { Status: string; Columns: Record<string, { Primal?: number }> };
}

export const SLOTS: Slot[] = ['breakfast', 'lunch', 'snack', 'dinner'];
export const LIMITS = { minKcal: 1400, maxKcal: 3500, sodium: 2300, fatShare: 0.35, fibrePer1000: 14, fibreMaxPer1000: 25, produce: 400 };
const ROLES_IN: Record<Slot, string[]> = {
  breakfast: ['breakfast', 'drink', 'fruit'],
  lunch: ['staple', 'protein', 'sabzi', 'onepot', 'side'],
  snack: ['snack', 'drink', 'fruit'],
  dinner: ['staple', 'protein', 'sabzi', 'onepot', 'side'],
};
/** Portions are counted in half servings: [fewest, most] when the dish is chosen. */
const HALVES: Record<string, [number, number]> = {
  breakfast: [2, 4], staple: [2, 5], protein: [2, 4], sabzi: [2, 3], onepot: [2, 4], side: [2, 3], snack: [2, 3], drink: [2, 2], fruit: [2, 2],
};
/** Share of the day's calories each meal should carry. */
const SHARE: Record<Slot, [number, number]> = { breakfast: [0.17, 0.33], lunch: [0.25, 0.42], snack: [0.04, 0.18], dinner: [0.22, 0.4] };
const KEYS = ['kcal', 'protein', 'fat', 'carbs', 'fibre', 'sodium'] as const;

export interface DayOptions {
  prices?: Prices;
  /** how many times each dish has already been used this week */
  used?: Map<string, number>;
  /** dishes the user swapped out of a meal today */
  banned?: Set<string>;
  /** other meals to keep exactly as they are while one is re-planned */
  keep?: Partial<Record<Slot, Item[]>>;
}

export class NoPlanError extends Error {}

/** Builds one day as a mixed-integer programme and solves it. */
export function planDay(solver: Solver, rules: Rules, o: DayOptions = {}): DayPlan {
  const prices = o.prices ?? defaultPrices;
  const pool = recipes.filter((r) => allowed(r, rules));
  const cells: { y: string; x: string; r: Recipe; slot: Slot }[] = [];
  const fixed: { r: Recipe; halves: number; slot: Slot }[] = [];
  SLOTS.forEach((slot, si) => {
    const kept = o.keep?.[slot];
    if (kept) { kept.forEach((i) => fixed.push({ r: i.recipe, halves: i.servings * 2, slot })); return; }
    pool.forEach((r, ri) => {
      if (ROLES_IN[slot].includes(r.role) && !o.banned?.has(`${slot}:${r.id}`)) cells.push({ y: `y${si}_${ri}`, x: `x${si}_${ri}`, r, slot });
    });
  });

  const rows: string[] = [];
  const bounds: string[] = [];
  const obj: string[] = [];
  const term = (c: number, v: string) => `${c < 0 ? '-' : '+'} ${Math.abs(c).toFixed(5)} ${v}`;
  const add = (terms: string[], op: string, rhs: number) => { if (terms.length) rows.push(` c${rows.length}: ${terms.join(' ')} ${op} ${rhs.toFixed(4)}`); };
  const fixedSum = (f: (r: Recipe) => number, slot?: Slot) => fixed.filter((c) => !slot || c.slot === slot).reduce((s, c) => s + (f(c.r) * c.halves) / 2, 0);
  const amount = (f: (r: Recipe) => number, slot?: Slot) => cells.filter((c) => !slot || c.slot === slot).map((c) => term(f(c.r) / 2, c.x));

  for (const c of cells) {
    const [lo, hi] = HALVES[c.r.role];
    add([term(1, c.x), term(-lo, c.y)], '>=', 0);
    add([term(1, c.x), term(-hi, c.y)], '<=', 0);
    // Prefer dishes not eaten recently and from the chosen region; cost only breaks ties.
    const repeats = o.used?.get(c.r.id) ?? 0;
    const everyday = c.r.role === 'staple' || c.r.role === 'drink' || c.r.role === 'side';
    const away = rules.region !== 'any' && c.r.region !== 'all' && c.r.region !== rules.region ? 6 : 0;
    obj.push(term(repeats * (everyday ? 0.7 : 5) + away + 0.05, c.y), term(costOf(c.r, prices) * 0.01, c.x));
  }

  const pick = (slot: Slot, ...roles: string[]) => cells.filter((c) => c.slot === slot && roles.includes(c.r.role)).map((c) => term(1, c.y));
  if (!o.keep?.breakfast) { add(pick('breakfast', 'breakfast'), '=', 1); add(pick('breakfast', 'drink'), '<=', 1); add(pick('breakfast', 'fruit'), '<=', 1); }
  if (!o.keep?.snack) { add(pick('snack', 'snack'), '<=', 1); add(pick('snack', 'fruit'), '<=', 1); add(pick('snack', 'drink'), '<=', 1); add(pick('snack', 'snack', 'fruit'), '>=', 1); }
  for (const slot of ['lunch', 'dinner'] as const) {
    if (o.keep?.[slot]) continue;
    // Either a one-pot meal, or a staple + protein dish + sabzi.
    for (const role of ['staple', 'protein', 'sabzi']) add([...pick(slot, role), ...pick(slot, 'onepot')], '=', 1);
    add(pick(slot, 'side'), '<=', 1);
  }
  // A dish appears at most once a day; staples may repeat.
  for (const r of pool) {
    if (r.role === 'staple') continue;
    const same = cells.filter((c) => c.r === r);
    const already = fixed.some((f) => f.r.id === r.id) ? 1 : 0;
    if (same.length + already > 1) add(same.map((c) => term(1, c.y)), '<=', 1 - already);
  }

  // Targets bend, at a price, so there is always an answer and we can say what was missed.
  const soft = (name: string, terms: string[], op: '>=' | '<=', rhs: number, weight: number) => {
    if (!terms.length) return;
    add([...terms, term(op === '>=' ? 1 : -1, `s_${name}`)], op, rhs);
    obj.push(term(weight, `s_${name}`));
    bounds.push(` s_${name} >= 0`);
  };
  const K = rules.kcal;
  const k = (r: Recipe) => r.n.kcal;
  soft('kcalLow', amount(k), '>=', K * 0.97 - fixedSum(k), 0.5);
  soft('kcalHigh', amount(k), '<=', K * 1.03 - fixedSum(k), 0.5);
  soft('protein', amount((r) => r.n.protein), '>=', rules.protein - fixedSum((r) => r.n.protein), 4);
  soft('fibre', amount((r) => r.n.fibre), '>=', (LIMITS.fibrePer1000 * K) / 1000 - fixedSum((r) => r.n.fibre), 1.5);
  soft('fibreHigh', amount((r) => r.n.fibre), '<=', (LIMITS.fibreMaxPer1000 * K) / 1000 - fixedSum((r) => r.n.fibre), 0.4);
  // People who eat meat, fish or eggs expect to see them: about one such dish a day.
  const wants = rules.diet === 'any' ? ['meat', 'fish', 'shellfish', 'egg'] : rules.diet === 'eggetarian' ? ['egg'] : [];
  const animal = (r: Recipe) => (wants.some((t) => r.tags.includes(t)) ? 1 : 0);
  if (wants.length) soft('animal', cells.filter((c) => animal(c.r)).map((c) => term(1, c.y)), '>=', 1 - fixed.filter((f) => animal(f.r)).length, 7);
  soft('fat', amount((r) => r.n.fat), '<=', (LIMITS.fatShare * K) / 9 - fixedSum((r) => r.n.fat), 1);
  soft('sodium', amount((r) => r.n.sodium), '<=', LIMITS.sodium - fixedSum((r) => r.n.sodium), 0.01);
  soft('produce', amount(produceOf), '>=', LIMITS.produce - fixedSum(produceOf), 0.03);
  if (rules.budget !== null) soft('budget', amount((r) => costOf(r, prices)), '<=', rules.budget - fixedSum((r) => costOf(r, prices)), 3);
  for (const slot of SLOTS) {
    if (o.keep?.[slot]) continue;
    soft(`lo_${slot}`, amount(k, slot), '>=', SHARE[slot][0] * K, 0.05);
    soft(`hi_${slot}`, amount(k, slot), '<=', SHARE[slot][1] * K, 0.05);
  }

  const lp = ['Minimize', ` obj: ${obj.join(' ')}`, 'Subject To', ...rows, 'Bounds', ...bounds,
    ...cells.map((c) => ` 0 <= ${c.x} <= ${HALVES[c.r.role][1]}`),
    'General', ` ${cells.map((c) => c.x).join(' ')}`, 'Binary', ` ${cells.map((c) => c.y).join(' ')}`, 'End'].join('\n');
  const res = solver.solve(lp, { time_limit: 4, mip_rel_gap: 0.02, mip_abs_gap: 0.4, output_flag: false });
  const value = (v: string) => Math.round(res.Columns[v]?.Primal ?? 0);
  const meals: DayPlan['meals'] = { breakfast: [], lunch: [], snack: [], dinner: [] };
  for (const f of fixed) meals[f.slot].push({ recipe: f.r, servings: f.halves / 2 });
  for (const c of cells) if (value(c.y) === 1) meals[c.slot].push({ recipe: c.r, servings: value(c.x) / 2 });
  if (!meals.breakfast.length || !meals.lunch.length || !meals.dinner.length)
    throw new NoPlanError('Too few dishes fit these rules. Remove an ingredient from the avoid list or allow more cooking time.');
  const order = ['onepot', 'staple', 'breakfast', 'snack', 'protein', 'sabzi', 'side', 'fruit', 'drink'];
  for (const s of SLOTS) meals[s].sort((a, b) => order.indexOf(a.recipe.role) - order.indexOf(b.recipe.role));
  return summarise(meals, rules, prices);
}

/** Totals are recomputed from the chosen dishes, not taken from the solver. */
export function summarise(meals: DayPlan['meals'], rules: Rules, prices: Prices = defaultPrices): DayPlan {
  const total = { kcal: 0, protein: 0, fat: 0, carbs: 0, fibre: 0, sodium: 0 } as Nutrition;
  let cost = 0;
  for (const { recipe, servings } of Object.values(meals).flat()) {
    for (const key of KEYS) total[key] += recipe.n[key] * servings;
    cost += costOf(recipe, prices) * servings;
  }
  const misses: string[] = [];
  const g = Math.round;
  if (total.kcal < rules.kcal * 0.95) misses.push(`${g(rules.kcal - total.kcal)} kcal under your target`);
  if (total.kcal > rules.kcal * 1.05) misses.push(`${g(total.kcal - rules.kcal)} kcal over your target`);
  if (total.protein < rules.protein - 0.5) misses.push(`${g(rules.protein - total.protein)} g short on protein`);
  if (rules.budget !== null && cost > rules.budget + 0.5) misses.push(`₹${g(cost - rules.budget)} over budget`);
  if (total.fibre < (LIMITS.fibrePer1000 * rules.kcal) / 1000 - 0.5) misses.push(`${g((LIMITS.fibrePer1000 * rules.kcal) / 1000 - total.fibre)} g short on fibre`);
  if (total.fat * 9 > LIMITS.fatShare * rules.kcal * 1.02) misses.push('more fat than the 35% guide');
  if (total.sodium > LIMITS.sodium * 1.02) misses.push(`${g(total.sodium - LIMITS.sodium)} mg over the sodium guide`);
  const produce = Object.values(meals).flat().reduce((sum, i) => sum + produceOf(i.recipe) * i.servings, 0);
  if (produce < LIMITS.produce * 0.9) misses.push(`${g(LIMITS.produce - produce)} g short on fruit and vegetables`);
  return { meals, total, cost, produce, misses };
}

/** Counts dishes so later days avoid them. */
export function countUsed(days: DayPlan[]): Map<string, number> {
  const used = new Map<string, number>();
  for (const d of days) for (const i of Object.values(d.meals).flat()) used.set(i.recipe.id, (used.get(i.recipe.id) ?? 0) + 1);
  return used;
}
