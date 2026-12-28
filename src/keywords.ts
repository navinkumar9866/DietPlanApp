import type { Parsed } from './rules';

/** Words for each thing to avoid, in English and common Hindi. */
export const WORDS: Record<string, string> = {
  peanut: 'peanuts?|groundnuts?|moongfali|mungfali', nuts: '(?<!pea)(?<!ground)nuts?|cashews?|almonds?|walnuts?|kaju|badam', dairy: 'dairy|milk|lactose|curd|doodh|dahi',
  gluten: 'gluten|wheat|atta|maida|gehu|celiac|coeliac', egg: 'eggs?|anda|ande', soy: 'soy|soya|soybeans?|tofu', fish: 'fish|machli|machhi', shellfish: 'prawns?|shrimps?|shellfish|crabs?|jhinga',
  sesame: 'sesame|til', mustard: 'mustard|sarson|rai', onion: 'onions?|pyaz', garlic: 'garlic|lahsun', potato: 'potato(?:es)?|aloo', paneer: 'paneer', brinjal: 'brinjals?|baingan|eggplant',
  okra: 'bhindi|okra|lad(?:y|ies) fingers?', bitter_gourd: 'karela|bitter gourd', bottle_gourd: 'lauki|bottle gourd|dudhi|ghiya', ridge_gourd: 'turai|ridge gourd|tori', rice: 'rice|chawal',
  tomato: 'tomato(?:es)?|tamatar', coconut: 'coconut|nariyal', cauliflower: 'cauliflower|gobi', cabbage: 'cabbage|patta gobi', spinach: 'spinach|palak', capsicum: 'capsicum|shimla mirch|bell pepper',
  rajma: 'rajma|kidney beans', besan: 'besan|gram flour', pumpkin: 'pumpkin|kaddu', beetroot: 'beet(?:root|s)', ghee: 'ghee', sugar: 'sugar|cheeni', peas: '(?<!chick)peas|matar', carrot: 'carrots?|gajar',
  mutton: 'mutton|goat', chicken: 'chicken', banana: 'bananas?',
};
const NEG_BEFORE = /\b(no|not|without|avoid|allergic to|allergy to|hate|skip|remove|except|don'?t|can'?t|cannot|never|nothing with|intolerant|keep)\b[^.;!?]*$/i;
const NEG_AFTER = /^[^.;,!?]*\b(allergy|allergic|intoleran\w+|nahi|mat|out|doesn'?t suit|makes? me sick|free)\b/i;

/** Which items a sentence seems to rule out. Also used to double-check the model on allergies. */
export function findAvoid(text: string): string[] {
  const found: string[] = [];
  for (const [id, words] of Object.entries(WORDS)) {
    for (const m of text.matchAll(new RegExp(`\\b(?:${words})\\b`, 'gi'))) {
      const before = text.slice(0, m.index).split(/\b(?:but|fine|ok|okay|love|like)\b/i).pop() ?? '';
      if (NEG_BEFORE.test(before) || NEG_AFTER.test(text.slice(m.index + m[0].length))) { found.push(id); break; }
    }
  }
  return found;
}

const REGION: [Parsed['region'], RegExp][] = [
  ['north', /north|punjab|delhi|kashmir|haryana|lucknow|himachal/i], ['south', /south|tamil|kerala|andhra|telugu|telangana|karnataka|udupi|chennai|hyderabad/i],
  ['west', /west|gujarat|maharasht|marathi|rajasth|goa(n)?\b|mumbai|pune/i], ['east', /\beast|bengal|odi[as]|orissa|bihar|kolkata|assam/i],
];

/** Plain pattern matching. Instant, needs no download, and is the baseline the model has to beat. */
export function readWithKeywords(text: string): Parsed {
  const out: Parsed = {};
  const s = text.toLowerCase().replace(/(\d),(\d{3})/g, '$1$2');
  const num = (re: RegExp) => { const m = s.match(re); return m ? Number(m[1]) : undefined; };
  let avoid = findAvoid(s);

  const eggsOk = /(egg|ande?)s?\b[^.;]*\b(ok|okay|yes|fine|allowed|chalega)|eat eggs|eggetarian|plus eggs/.test(s) && !/non[ -]?veg/.test(s);
  if (/\bjain\b/.test(s)) out.diet = 'jain';
  else if (/vegan|plant[ -]based/.test(s)) out.diet = 'vegan';
  else if (/non[ -]?veg|not (a )?veg|eats? (everything|meat|chicken)|chicken is fine/.test(s)) out.diet = 'any';
  else if (eggsOk) out.diet = 'eggetarian';
  else if (/\bveg\b|vegetarian|shaa?kaa?hari|no meat/.test(s)) out.diet = 'vegetarian';
  if (out.diet && out.diet !== 'any') avoid = avoid.filter((a) => !['chicken', 'mutton', 'fish', 'shellfish'].includes(a) && !(a === 'egg'));
  if (out.diet === 'vegan') avoid = avoid.filter((a) => a !== 'dairy');

  const kcal = num(/(\d{4})\s*(?:k?cal|calorie)/) ?? num(/(?:calories?|kcal)\D{0,12}(\d{4})/);
  if (kcal) out.kcal = kcal;
  const protein = num(/(\d{2,3})\s*(?:g|gm|gms|grams?)\b/) ?? num(/protein\D{0,6}(\d{2,3})/);
  if (protein) out.protein = protein;
  else if (/(high|more|lots of|rich)[^.;,]{0,8}protein|protein[ -]rich/.test(s)) out.protein = 'high';
  const money = num(/(?:₹|rs\.?|inr|budget(?: is| of)?)\s*(\d{2,5})/) ?? num(/(\d{2,5})\s*(?:₹|rs|rupees?|inr|rupaye)/);
  if (money) out.budget = /week|hafte/.test(s) ? Math.round(money / 7) : money;
  const time = num(/(\d{1,3})\s*min/) ?? (/half (an )?hour/.test(s) ? 30 : undefined);
  if (time) out.time = time;
  const region = REGION.find(([, re]) => re.test(s));
  if (region) out.region = region[0];
  if (/(lose|reduc\w+|loss)[^.;]{0,12}(weight|fat)|weight loss|fat loss|cutting|slim/.test(s)) out.goal = 'lose';
  else if (/(gain|put on)[^.;]{0,8}(weight|muscle)|weight gain|muscle gain|bulk/.test(s)) out.goal = 'gain';
  if (avoid.length) out.avoid = avoid;
  return out;
}
