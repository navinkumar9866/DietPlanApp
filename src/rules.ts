import { GROUPS, ingredients } from './kb';
import { LIMITS } from './planner';
import type { Diet, Region, Rules } from './types';

/** What a request says, before defaults are filled in. Same fields as the model's output. */
export interface Parsed {
  diet?: Diet; kcal?: number; protein?: number | 'high'; budget?: number; region?: Region;
  goal?: 'lose' | 'gain'; avoid?: string[]; time?: number;
}
const DIETS = ['any', 'eggetarian', 'vegetarian', 'vegan', 'jain'];
const REGIONS = ['north', 'south', 'west', 'east'];

/** Reads "diet=vegan; kcal=1800; ..." and drops anything that is not a known, sensible value. */
export function parseRules(text: string): Parsed {
  const out: Parsed = {};
  for (const part of text.split(';')) {
    const [key, raw = ''] = part.split('=').map((s) => s.trim());
    const n = Number(raw);
    if (key === 'diet' && DIETS.includes(raw)) out.diet = raw as Diet;
    else if (key === 'kcal' && n >= 500 && n <= 6000) out.kcal = n;
    else if (key === 'protein' && (raw === 'high' || (n >= 20 && n <= 300))) out.protein = raw === 'high' ? 'high' : n;
    else if (key === 'budget') {
      const m = raw.match(/^(\d+)(\/week)?$/);
      if (m) out.budget = m[2] ? Math.round(+m[1] / 7) : +m[1];
    } else if (key === 'region' && REGIONS.includes(raw)) out.region = raw as Region;
    else if (key === 'goal' && (raw === 'lose' || raw === 'gain')) out.goal = raw;
    else if (key === 'time' && n >= 5 && n <= 180) out.time = n;
    else if (key === 'avoid') {
      const known = raw.split(',').map((s) => s.trim()).filter((s) => s in GROUPS || s in ingredients);
      if (known.length) out.avoid = [...new Set(known)];
    }
  }
  return out;
}

export const DEFAULTS: Rules = { diet: 'vegetarian', kcal: 2000, protein: 55, budget: null, avoid: [], region: 'any', maxMinutes: null };

/** Fills gaps with defaults and keeps calories inside the range the app is willing to plan for. */
export function toRules(p: Parsed): Rules {
  const wanted = p.kcal ?? (p.goal === 'lose' ? 1700 : p.goal === 'gain' ? 2500 : DEFAULTS.kcal);
  const kcal = Math.min(LIMITS.maxKcal, Math.max(LIMITS.minKcal, wanted));
  const protein = p.protein === 'high' ? Math.round((kcal * 0.17) / 4) : p.protein ?? Math.round((kcal * 0.11) / 4);
  return { diet: p.diet ?? DEFAULTS.diet, kcal, protein, budget: p.budget ?? null, avoid: p.avoid ?? [], region: p.region ?? 'any', maxMinutes: p.time ?? null };
}
