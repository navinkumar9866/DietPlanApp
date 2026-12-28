import data from './data/kb.json';
import type { Ingredient, Recipe, Rules } from './types';

export const ingredients = data.ingredients as unknown as Record<string, Ingredient>;
export const recipes = data.recipes as unknown as Recipe[];

/** Allergy groups the app understands, matched against ingredient tags. */
export const GROUPS: Record<string, string> = {
  peanut: 'Peanuts', nuts: 'Tree nuts', dairy: 'Milk and dairy', gluten: 'Wheat / gluten', egg: 'Egg', soy: 'Soya',
  fish: 'Fish', shellfish: 'Prawns / shellfish', sesame: 'Sesame', mustard: 'Mustard',
};
const FLESH = ['meat', 'fish', 'shellfish'];
const BANNED: Record<Rules['diet'], string[]> = {
  any: [], eggetarian: FLESH, vegetarian: [...FLESH, 'egg'], vegan: [...FLESH, 'egg', 'dairy'], jain: [...FLESH, 'egg', 'root'],
};

export const label = (id: string) => GROUPS[id] ?? ingredients[id]?.name ?? id;

/** Hard filter: a dish either obeys diet, allergies and time, or it never reaches the solver. */
export function allowed(r: Recipe, rules: Pick<Rules, 'diet' | 'avoid' | 'maxMinutes'>): boolean {
  if (BANNED[rules.diet].some((t) => r.tags.includes(t))) return false;
  if (rules.avoid.some((a) => r.tags.includes(a) || a in r.ing)) return false;
  return rules.maxMinutes === null || r.min <= rules.maxMinutes;
}

export type Prices = Record<string, number>;
export const defaultPrices: Prices = Object.fromEntries(Object.entries(ingredients).map(([k, v]) => [k, v.price]));
/** Rupees for one serving. */
export const costOf = (r: Recipe, prices: Prices = defaultPrices) =>
  Object.entries(r.ing).reduce((s, [k, g]) => s + (g * (prices[k] ?? ingredients[k].price)) / 1000, 0);

/** Counted towards the daily 400 g fruit and vegetable goal. Potato and other starchy roots do not count. */
const PRODUCE = new Set(['onion', 'carrot', 'beetroot', 'tomato', 'spinach', 'mustard_greens', 'cauliflower', 'cabbage', 'okra', 'brinjal', 'beans', 'peas',
  'capsicum', 'bitter_gourd', 'bottle_gourd', 'ridge_gourd', 'pumpkin', 'drumstick', 'cucumber', 'banana', 'apple', 'papaya', 'guava', 'orange']);
export const produceOf = (r: Recipe) => Object.entries(r.ing).reduce((s, [k, g]) => s + (PRODUCE.has(k) ? g : 0), 0);
