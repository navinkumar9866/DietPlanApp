export type Role = 'breakfast' | 'staple' | 'protein' | 'sabzi' | 'onepot' | 'side' | 'snack' | 'drink' | 'fruit';
export type Diet = 'any' | 'eggetarian' | 'vegetarian' | 'vegan' | 'jain';
export type Region = 'any' | 'north' | 'south' | 'west' | 'east';
export type Slot = 'breakfast' | 'lunch' | 'snack' | 'dinner';
export interface Nutrition { kcal: number; protein: number; fat: number; carbs: number; fibre: number; sodium: number }
export interface Ingredient { name: string; price: number; tags: string[]; source: string; proxy: boolean }
export interface Recipe {
  id: string; name: string; region: string; role: Role; serving: string; min: number;
  ing: Record<string, number>; steps: string[]; tags: string[]; n: Nutrition;
}
/** Everything the user can ask for. The model fills this in; the user confirms it; the solver obeys it. */
export interface Rules {
  diet: Diet;
  kcal: number;
  /** minimum grams of protein a day */
  protein: number;
  /** maximum rupees a day, or null for no limit */
  budget: number | null;
  /** allergy groups and single ingredients that must never appear */
  avoid: string[];
  region: Region;
  /** maximum minutes for any one dish, or null */
  maxMinutes: number | null;
}
export interface Item { recipe: Recipe; servings: number }
export interface DayPlan { meals: Record<Slot, Item[]>; total: Nutrition; cost: number; produce: number; misses: string[] }
