import { beforeAll, describe, expect, it } from 'vitest';
import loadHighs from 'highs';
import { allowed, GROUPS, ingredients, recipes } from '../src/kb';
import { countUsed, planDay, type Solver } from '../src/planner';
import type { DayPlan, Diet, Rules } from '../src/types';

let solver: Solver;
beforeAll(async () => { solver = (await loadHighs()) as unknown as Solver; });
const base: Rules = { diet: 'any', kcal: 2000, protein: 60, budget: null, avoid: [], region: 'any', maxMinutes: null };
const items = (d: DayPlan) => Object.values(d.meals).flat();
const rawTags = (d: DayPlan) => new Set(items(d).flatMap((i) => Object.keys(i.recipe.ing).flatMap((k) => ingredients[k].tags)));

describe('knowledge base', () => {
  it('has calories close to 4/4/9 from its own macros', () => {
    for (const r of recipes) {
      const est = r.n.protein * 4 + r.n.carbs * 4 + r.n.fat * 9;
      expect(Math.abs(est - r.n.kcal), r.id).toBeLessThan(Math.max(25, r.n.kcal * 0.15));
    }
  });
});

describe('planner', () => {
  const forbidden: Record<Diet, string[]> = {
    any: [], eggetarian: ['meat', 'fish', 'shellfish'], vegetarian: ['meat', 'fish', 'shellfish', 'egg'],
    vegan: ['meat', 'fish', 'shellfish', 'egg', 'dairy'], jain: ['meat', 'fish', 'shellfish', 'egg', 'root'],
  };
  for (const diet of Object.keys(forbidden) as Diet[]) {
    it(`${diet}: obeys the diet with every single allergy, and hits calories`, () => {
      for (const a of ['', ...Object.keys(GROUPS)]) {
        const d = planDay(solver, { ...base, diet, avoid: a ? [a] : [] });
        const tags = rawTags(d);
        for (const f of [...forbidden[diet], a]) expect(tags.has(f), `${diet} avoiding ${a}: ${f}`).toBe(false);
        expect(Math.abs(d.total.kcal - 2000), `${diet}/${a}`).toBeLessThanOrEqual(100);
      }
    });
  }
  it('avoids a single ingredient', () => {
    expect(items(planDay(solver, { ...base, avoid: ['potato', 'paneer'] })).some((i) => 'potato' in i.recipe.ing || 'paneer' in i.recipe.ing)).toBe(false);
  });
  it('meets a normal vegetarian request in full', () => {
    const d = planDay(solver, { ...base, diet: 'vegetarian', kcal: 1800, protein: 65, budget: 250, avoid: ['peanut'] });
    expect(d.misses).toEqual([]);
    expect(d.cost).toBeLessThanOrEqual(250.5);
  });
  it('says what it missed when a request is impossible', () => {
    const d = planDay(solver, { ...base, diet: 'vegan', kcal: 1500, protein: 150, budget: 60 });
    expect(d.misses.join(' ')).toMatch(/protein/);
  });
  it('keeps the other meals when one is swapped', () => {
    const d = planDay(solver, base);
    // The app sends plans through a web worker, which copies them.
    const { lunch, ...keep } = structuredClone(d.meals);
    const next = planDay(solver, base, { keep, banned: new Set(lunch.map((i) => `lunch:${i.recipe.id}`)) });
    expect(next.meals.dinner.map((i) => i.recipe.id)).toEqual(d.meals.dinner.map((i) => i.recipe.id));
    expect(next.meals.lunch.some((i) => lunch.some((l) => l.recipe.id === i.recipe.id))).toBe(false);
  });
  it('never repeats a dish in a day after swapping every meal', () => {
    let d = planDay(solver, { ...base, diet: 'vegetarian', kcal: 1800, avoid: ['peanut'] });
    const banned = new Set<string>();
    for (const slot of ['dinner', 'lunch', 'dinner', 'snack', 'breakfast', 'lunch'] as const) {
      const { [slot]: old, ...keep } = structuredClone(d.meals);
      old.filter((i) => i.recipe.role !== 'staple').forEach((i) => banned.add(`${slot}:${i.recipe.id}`));
      d = planDay(solver, { ...base, diet: 'vegetarian', kcal: 1800, avoid: ['peanut'] }, { keep, banned });
      const ids = items(d).filter((i) => i.recipe.role !== 'staple').map((i) => i.recipe.id);
      expect(new Set(ids).size, ids.join()).toBe(ids.length);
    }
  });
  it('varies main dishes across a week and stays quick', () => {
    const days: DayPlan[] = [];
    const t = performance.now();
    for (let i = 0; i < 7; i++) days.push(planDay(solver, { ...base, diet: 'vegetarian' }, { used: countUsed(days) }));
    const mains = days.flatMap(items).filter((i) => ['protein', 'onepot', 'breakfast'].includes(i.recipe.role)).map((i) => i.recipe.id);
    const most = Math.max(...mains.map((m) => mains.filter((x) => x === m).length));
    console.log(`week ${Math.round(performance.now() - t)} ms, ${new Set(mains).size}/${mains.length} different mains`);
    for (const d of days) console.log(Math.round(d.total.kcal), Math.round(d.total.protein) + 'g', '₹' + Math.round(d.cost), items(d).map((i) => `${i.recipe.name} x${i.servings}`).join(', '), d.misses);
    expect(most).toBeLessThanOrEqual(2);
  });
  it('solves demanding requests fast enough to feel instant', () => {
    const asks: Partial<Rules>[] = [{ diet: 'vegetarian', kcal: 1800, protein: 77, budget: 250, avoid: ['peanut'] }, { diet: 'jain', kcal: 1700, avoid: ['paneer'] },
      { diet: 'any', kcal: 2600, protein: 120, avoid: ['shellfish'] }, { diet: 'eggetarian', region: 'south', maxMinutes: 30 }, { diet: 'vegan', kcal: 1600, protein: 80, budget: 100 }];
    for (const a of asks) {
      const days: DayPlan[] = []; const t = performance.now();
      for (let i = 0; i < 7; i++) days.push(planDay(solver, { ...base, ...a }, { used: countUsed(days) }));
      const ms = (performance.now() - t) / 7;
      console.log(`ask ${JSON.stringify(a)} ${Math.round(ms)} ms/day, days with a miss: ${days.filter((d) => d.misses.length).length}`, days.flatMap((d) => d.misses));
      expect(ms).toBeLessThan(2500);
    }
  });
  it('includes meat, fish or egg for people who eat them', () => {
    const days: DayPlan[] = [];
    for (let i = 0; i < 5; i++) days.push(planDay(solver, { ...base, kcal: 2600, protein: 120, avoid: ['shellfish'] }, { used: countUsed(days) }));
    for (const d of days) {
      expect(['meat', 'fish', 'egg'].some((t) => rawTags(d).has(t)), items(d).map((i) => i.recipe.name).join()).toBe(true);
      expect(d.total.fibre).toBeLessThan(75);
    }
  });
  it('has enough dishes left for every diet', () => {
    for (const diet of Object.keys(forbidden) as Diet[]) for (const role of ['breakfast', 'staple', 'protein', 'sabzi', 'snack'])
      expect(recipes.filter((r) => r.role === role && allowed(r, { diet, avoid: [], maxMinutes: null })).length, `${diet} ${role}`).toBeGreaterThanOrEqual(2);
  });
});
