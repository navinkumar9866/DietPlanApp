import { allowed, costOf, defaultPrices, GROUPS, ingredients, label, recipes, type Prices } from './kb';
import { findAvoid, readWithKeywords } from './keywords';
import { LIMITS, SLOTS, summarise } from './planner';
import type { LlmReply } from './llm.worker';
import type { Job, Reply } from './planner.worker';
import { DEFAULTS, parseRules, toRules, type Parsed } from './rules';
import type { DayPlan, Item, Recipe, Rules, Slot } from './types';

const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel)!;
const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const r0 = (n: number) => Math.round(n).toLocaleString('en-IN');
const app = $('#app');
const dialog = $<HTMLDialogElement>('#dialog');

const EXAMPLES = [
  'Vegetarian, 1,800 calories, high protein, no peanuts, under ₹250 a day',
  'South Indian food, I eat eggs but not meat, nothing over 30 minutes',
  'Jain meals for weight loss, no paneer',
  'Non-veg, 2,600 kcal, 120 g protein, allergic to prawns',
];
const DIET_NAMES: Record<Rules['diet'], string> = { vegetarian: 'Vegetarian', eggetarian: 'Vegetarian + eggs', vegan: 'Vegan', jain: 'Jain (no onion, garlic or root vegetables)', any: 'Non-vegetarian / everything' };
const REGION_NAMES = { any: 'All of India', north: 'North', south: 'South', west: 'West', east: 'East' };
const SLOT_NAMES: Record<Slot, string> = { breakfast: 'Breakfast', lunch: 'Lunch', snack: 'Snack', dinner: 'Dinner' };

const stored = <T,>(key: string, fallback: T): T => { try { return JSON.parse(localStorage.getItem(key) ?? '') as T; } catch { return fallback; } };
const save = (key: string, v: unknown) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* private browsing: carry on without saving */ } };

const state = {
  text: '', rules: null as Rules | null, notes: [] as string[], days: [] as DayPlan[], day: 0, wanted: 7, busy: false, error: '',
  banned: {} as Record<number, string[]>, prices: { ...defaultPrices, ...stored<Prices>('prices', {}) } as Prices, planned: null as Rules | null,
  ai: { available: false, on: stored('ai', false), status: '' },
};

// --- solver ------------------------------------------------------------------
const worker = new Worker(new URL('./planner.worker.ts', import.meta.url), { type: 'module' });
let jobId = 0;
let onReply: (r: Reply) => void = () => {};
worker.onmessage = (e: MessageEvent<Reply>) => { if (e.data.id === jobId) onReply(e.data); };
worker.onerror = () => { state.busy = false; state.error = 'The planner could not start. Reload the page and try again.'; draw(); };
function run(job: Omit<Job, 'id'>, cb: (r: Reply) => void) { onReply = cb; worker.postMessage({ id: ++jobId, ...job } satisfies Job); }

// --- reading the request -------------------------------------------------------
function applyParsed(p: Parsed) {
  state.rules = toRules(p);
  state.notes = [];
  if (p.kcal && p.kcal < LIMITS.minKcal) state.notes.push(`This app doesn't plan below ${r0(LIMITS.minKcal)} kcal a day, so that is the target used. Please see a doctor or dietitian for anything lower.`);
  if (p.kcal && p.kcal > LIMITS.maxKcal) state.notes.push(`Calories are capped at ${r0(LIMITS.maxKcal)} a day.`);
  if (!p.diet) state.notes.push('You didn\'t mention a diet, so this is set to vegetarian. Change it below if that\'s wrong.');
  const unlisted = findAvoid(state.text).filter((a) => !state.rules!.avoid.includes(a) && recipes.some((r) => allowed(r, state.rules!) && (r.tags.includes(a) || a in r.ing)));
  if (unlisted.length) state.notes.push(`You mentioned ${unlisted.map(label).join(' and ')}. Add it under "Never include" if you need to avoid it.`);
}

/** Reads with keywords at once. If the AI model is on, its reading replaces that when it arrives. */
let llm: Worker | undefined;
/** Browsers keep the model file, so give a new model a new name. */
const MODEL = 'reader-1';
async function read() {
  const text = state.text;
  const quick = readWithKeywords(text);
  applyParsed(quick);
  if (!(state.ai.available && state.ai.on)) { draw(); return; }
  state.ai.status = 'Starting the AI model…';
  draw();
  llm ??= new Worker(new URL('./llm.worker.ts', import.meta.url), { type: 'module' });
  const answer = await new Promise<LlmReply>((done) => {
    llm!.onerror = () => { llm = undefined; done({ error: 'The AI model could not start in this browser. The rules below were read by simple keyword matching instead.' }); };
    llm!.onmessage = (e: MessageEvent<LlmReply>) => {
      if (e.data.progress === undefined) return done(e.data);
      const line = document.querySelector('#ai-status');
      if (line) line.textContent = e.data.progress < 100 ? `Loading the AI model: ${Math.round(e.data.progress)}%` : 'Reading your request…';
    };
    llm!.postMessage({ text, base: new URL('./model/', location.href).pathname, model: MODEL });
  });
  state.ai.status = '';
  if (answer.error) state.notes.unshift(answer.error);
  else {
    const p = parseRules(answer.text!);
    // For safety, anything either reader wants to avoid stays avoided.
    p.avoid = [...new Set([...(p.avoid ?? []), ...(quick.avoid ?? [])])];
    applyParsed(p);
  }
  draw();
}

// --- views -----------------------------------------------------------------------
let view = 'plan';
function draw() {
  document.querySelectorAll<HTMLButtonElement>('nav button').forEach((b) => (b.dataset.view === view ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  app.innerHTML = view === 'plan' ? planView() : view === 'recipes' ? recipesView() : aboutView();
  if (view === 'recipes') drawRecipes();
}

function planView() {
  return `<h1>Everyday Indian meals that fit your rules</h1>
  <p class="soft">Say how you eat, check the rules, and get a plan with recipes and a shopping list.</p>
  <section class="card ask"><label for="text">How do you eat?</label>
    <textarea id="text" placeholder="${esc(EXAMPLES[0])}">${esc(state.text)}</textarea>
    <div class="row" style="margin:10px 0 14px">${EXAMPLES.map((e, i) => `<button class="chip" data-example="${i}">${esc(e)}</button>`).join('')}</div>
    <div class="row"><button class="btn main" data-do="read" ${state.ai.status ? 'disabled' : ''}>Read my request</button><button class="btn" data-do="blank">Fill in the form instead</button></div>
    ${state.ai.available ? `<label class="ai"><input type="checkbox" id="ai" ${state.ai.on ? 'checked' : ''}> Use the custom AI model. It understands natural wording better (about 120 MB, downloaded once).</label>` : ''}
    <p id="ai-status" class="small soft" role="status">${esc(state.ai.status)}</p>
  </section>
  ${state.rules && !state.ai.status ? rulesView(state.rules) : ''}<div id="result">${resultView()}</div>`;
}

function rulesView(r: Rules) {
  const opt = (o: Record<string, string>, v: string) => Object.entries(o).map(([k, t]) => `<option value="${k}"${k === v ? ' selected' : ''}>${t}</option>`).join('');
  const single = Object.keys(ingredients).filter((k) => !r.avoid.includes(k) && !(k in GROUPS)).sort((a, b) => ingredients[a].name.localeCompare(ingredients[b].name));
  return `<section class="card rules" id="rules"><h2>Check your rules</h2>
  <p class="soft small">The plan follows exactly what is set here, so check allergies carefully.</p>
  ${state.notes.map((n) => `<div class="note">${esc(n)}</div>`).join('')}
  <div class="form">
    <div><label for="diet">Diet</label><select id="diet">${opt(DIET_NAMES, r.diet)}</select></div>
    <div><label for="kcal">Calories a day</label><input id="kcal" type="number" min="${LIMITS.minKcal}" max="${LIMITS.maxKcal}" step="50" value="${r.kcal}"></div>
    <div><label for="protein">Protein, at least (g)</label><input id="protein" type="number" min="20" max="250" value="${r.protein}"></div>
    <div><label for="budget">Budget a day (₹)</label><input id="budget" type="number" min="20" placeholder="No limit" value="${r.budget ?? ''}"></div>
    <div><label for="region">Food from</label><select id="region">${opt(REGION_NAMES, r.region)}</select></div>
    <div><label for="time">Longest cooking time (min)</label><input id="time" type="number" min="5" placeholder="Any" value="${r.maxMinutes ?? ''}"></div>
  </div>
  <fieldset><legend>Never include</legend><div class="row">
    ${Object.entries(GROUPS).map(([k, t]) => `<button class="chip" data-avoid="${k}" aria-pressed="${r.avoid.includes(k)}">${t}</button>`).join('')}
    ${r.avoid.filter((a) => !(a in GROUPS)).map((a) => `<button class="chip" data-avoid="${a}" aria-pressed="true">${esc(label(a))} ✕</button>`).join('')}
    <select id="avoid-more" class="chip" aria-label="Avoid another ingredient"><option value="">+ Another ingredient</option>${single.map((k) => `<option value="${k}">${esc(ingredients[k].name)}</option>`).join('')}</select>
  </div></fieldset>
  <div class="row"><button class="btn main" data-do="plan" ${state.busy ? 'disabled' : ''}>${state.busy ? `Planning day ${Math.min(state.days.length + 1, state.wanted)} of ${state.wanted}…` : 'Make my plan'}</button>
  <select id="wanted" class="btn" aria-label="Number of days"><option value="1"${state.wanted === 1 ? ' selected' : ''}>1 day</option><option value="3"${state.wanted === 3 ? ' selected' : ''}>3 days</option><option value="7"${state.wanted === 7 ? ' selected' : ''}>7 days</option></select></div></section>`;
}

function resultView() {
  if (state.error) return `<div class="note" role="alert">${esc(state.error)}</div>`;
  const d = state.days[state.day];
  if (!d) return '';
  const rules = state.planned!;
  const meter = (name: string, value: string, share: number, sub: string) => `<div><span class="small soft">${name}</span><b>${value}</b><div class="meter"><i style="width:${Math.min(100, share * 100)}%"></i></div><span class="small soft">${sub}</span></div>`;
  return `<div class="days" role="group" aria-label="Days">${state.days.map((_, i) => `<button class="chip" data-day="${i}" aria-pressed="${i === state.day}">Day ${i + 1}</button>`).join('')}</div>
  <section class="card"><div class="totals">
    ${meter('Calories', r0(d.total.kcal), d.total.kcal / rules.kcal, `target ${r0(rules.kcal)}`)}
    ${meter('Protein', `${r0(d.total.protein)} g`, d.total.protein / rules.protein, `at least ${r0(rules.protein)} g`)}
    ${meter('Fibre', `${r0(d.total.fibre)} g`, d.total.fibre / ((LIMITS.fibrePer1000 * rules.kcal) / 1000), `guide ${r0((LIMITS.fibrePer1000 * rules.kcal) / 1000)} g`)}
    ${meter('Fruit and veg', `${r0(d.produce)} g`, d.produce / LIMITS.produce, `guide ${LIMITS.produce} g`)}
    ${meter('Ingredients cost', `₹${r0(d.cost)}`, rules.budget ? d.cost / rules.budget : 0, rules.budget ? `limit ₹${r0(rules.budget)}` : 'estimate')}
  </div>${d.misses.length ? `<div class="note">No combination of dishes met every rule. This day is:<ul>${d.misses.map((m) => `<li>${esc(m)}</li>`).join('')}</ul></div>` : ''}</section>
  <div class="meals">${SLOTS.map((s) => mealView(s, d)).join('')}</div>
  <div class="row no-print" style="margin-top:16px"><button class="btn" data-do="shopping">Shopping list</button><button class="btn" data-do="print">Print this day</button><button class="btn" data-do="prices">Edit prices</button></div>
  <p class="small soft" style="margin-top:20px">For healthy adults. Not medical advice, and not for children, pregnancy, eating disorders or conditions such as diabetes or kidney disease. If you have a serious allergy, check every label: packaged spices, especially hing, often contain wheat.</p>`;
}

function mealView(slot: Slot, d: DayPlan) {
  const items = d.meals[slot];
  const kcal = items.reduce((s, i) => s + i.recipe.n.kcal * i.servings, 0);
  return `<section class="card"><div class="row between"><h2>${SLOT_NAMES[slot]}</h2><span class="soft num">${r0(kcal)} kcal</span></div>
  ${items.map((i) => `<button class="dish" data-recipe="${i.recipe.id}" data-servings="${i.servings}"><span class="name">${esc(i.recipe.name)}</span><span class="num">${r0(i.recipe.n.kcal * i.servings)} kcal</span><span class="small soft">${portion(i)}</span><span class="small soft num">${r0(i.recipe.n.protein * i.servings)} g protein</span><span class="small soft">${reason(i, d)}</span></button>`).join('')}
  <button class="btn link no-print" data-swap="${slot}" ${state.busy ? 'disabled' : ''}>Swap this meal</button></section>`;
}
const portion = (i: Item) => `${i.servings === 1 ? '1 portion' : `${i.servings} portions`} (1 is ${esc(i.recipe.serving)})`;
/** Says what a dish does for the day, using only numbers that can be checked. */
function reason({ recipe, servings }: Item, d: DayPlan) {
  const [k, share] = (['protein', 'fibre', 'kcal'] as const).map((x) => [x, (recipe.n[x] * servings) / d.total[x]] as const).sort((a, b) => b[1] - a[1])[0];
  return share < 0.08 ? '' : `${Math.round(share * 100)}% of the day's ${k === 'kcal' ? 'calories' : k}`;
}

function recipesView() {
  return `<h1>${recipes.length} everyday dishes</h1><p class="soft">Nutrition is calculated from raw ingredients, for one portion.</p>
  <div class="form"><div><label for="q">Search dish or ingredient</label><input id="q" type="search" placeholder="palak, rajma, dosa…"></div>
  <div><label for="fdiet">Diet</label><select id="fdiet">${Object.entries(DIET_NAMES).reverse().map(([k, t]) => `<option value="${k}">${k === 'any' ? 'All dishes' : t}</option>`).join('')}</select></div>
  <div><label for="fregion">Region</label><select id="fregion">${Object.entries(REGION_NAMES).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></div></div><div id="list"></div>`;
}
function drawRecipes() {
  const q = $<HTMLInputElement>('#q').value.trim().toLowerCase();
  const diet = $<HTMLSelectElement>('#fdiet').value as Rules['diet'];
  const region = $<HTMLSelectElement>('#fregion').value;
  const hits = recipes.filter((r) => allowed(r, { diet, avoid: [], maxMinutes: null }) && (region === 'any' || r.region === region)
    && (!q || r.name.toLowerCase().includes(q) || Object.keys(r.ing).some((k) => ingredients[k].name.toLowerCase().includes(q))));
  $('#list').innerHTML = hits.length ? `<div class="grid">${hits.map((r) => `<button class="recipe" data-recipe="${r.id}" data-servings="1"><b>${esc(r.name)}</b><br><span class="small soft">${r0(r.n.kcal)} kcal, ${r0(r.n.protein)} g protein, ${r.min} min</span></button>`).join('')}</div>` : '<p class="soft">No dish matches. Try a different word or choose All dishes.</p>';
}

function aboutView() {
  return `<h1>How it works</h1><section class="card">
  <h2>1. Your words become rules</h2><p>The app reads your request and fills in a short form. You check it before anything is planned. The quick reader matches keywords. The optional AI model is a small language model trained for this one job. Both make mistakes, so always check the form.</p>
  <h2>2. A solver builds the plan</h2><p>Choosing dishes is a maths problem: meet the calorie and protein targets, stay in budget, vary the meals. The HiGHS optimizer solves it exactly. Diet and allergy rules are applied first, so a dish that breaks one is never considered.</p>
  <h2>3. You can see why</h2><p>Each dish shows what it adds to the day. If your rules can't all be met, the app says which one was missed and by how much.</p>
  <h2>Good to know</h2><ul><li>Everything runs in your browser. Your request is not sent to a server.</li><li>Nutrition uses USDA data for raw ingredients. A few Indian foods use the closest match, and home cooking varies.</li><li>Prices are rough estimates that you can edit. They cover ingredients only.</li><li>It is for healthy adults and is not medical advice.</li></ul></section>`;
}

// --- dialogs --------------------------------------------------------------------------
function open(title: string, body: string) {
  dialog.innerHTML = `<div class="row between"><h2 id="dialog-title">${esc(title)}</h2><button class="btn" data-do="close">Close</button></div>${body}`;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
const grams = (g: number) => (g >= 1000 ? `${(g / 1000).toFixed(1)} kg` : g < 10 ? `${Math.round(g * 10) / 10} g` : `${Math.round(g)} g`);
function showRecipe(r: Recipe, servings: number) {
  open(r.name, `<p class="soft">${servings === 1 ? 'One portion' : `${servings} portions`} (1 is ${esc(r.serving)}), about ${r.min} minutes</p>
  <p>${r0(r.n.kcal * servings)} kcal, ${r0(r.n.protein * servings)} g protein, ${r0(r.n.carbs * servings)} g carbs, ${r0(r.n.fat * servings)} g fat, ${r0(r.n.fibre * servings)} g fibre, about ₹${r0(costOf(r, state.prices) * servings)}</p>
  <h3>Ingredients (raw weight)</h3><table>${Object.entries(r.ing).map(([k, g]) => `<tr><td>${esc(ingredients[k].name)}</td><td class="num">${grams(g * servings)}</td></tr>`).join('')}</table>
  <h3 style="margin-top:16px">Method</h3><ol>${r.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
  ${r.tags.filter((t) => t in GROUPS).length ? `<p class="small soft">Contains: ${r.tags.filter((t) => t in GROUPS).map((t) => GROUPS[t]).join(', ')}</p>` : ''}`);
}
function showShopping() {
  const sum: Record<string, number> = {};
  for (const i of state.days.flatMap((d) => Object.values(d.meals).flat())) for (const [k, g] of Object.entries(i.recipe.ing)) sum[k] = (sum[k] ?? 0) + g * i.servings;
  const price = (k: string) => (sum[k] * state.prices[k]) / 1000;
  const keys = Object.keys(sum).sort((a, b) => ingredients[a].name.localeCompare(ingredients[b].name));
  open('Shopping list', `<p class="soft">For ${state.days.length} ${state.days.length === 1 ? 'day' : 'days'}, one person. Raw weights, before peeling.</p>
  <table><tr><th>Item</th><th class="num">Amount</th><th class="num">About</th></tr>${keys.map((k) => `<tr><td>${esc(ingredients[k].name)}</td><td class="num">${grams(sum[k])}</td><td class="num">₹${price(k) < 1 ? '<1' : r0(price(k))}</td></tr>`.replace('₹<1', '&lt; ₹1')).join('')}
  <tr><th>Total</th><td></td><th class="num">₹${r0(keys.reduce((s, k) => s + price(k), 0))}</th></tr></table>`);
}
function showPrices() {
  open('Ingredient prices', `<p class="soft">Rupees per kg (or litre). These are rough estimates. Change them to match your shop, then make the plan again.</p>
  <table class="prices">${Object.keys(ingredients).sort((a, b) => ingredients[a].name.localeCompare(ingredients[b].name)).map((k) => `<tr><td><label for="p-${k}">${esc(ingredients[k].name)}</label></td><td class="num"><input id="p-${k}" data-price="${k}" type="number" min="1" value="${state.prices[k]}"></td></tr>`).join('')}</table>
  <button class="btn" data-do="reset-prices">Reset to estimates</button>`);
}

// --- actions ----------------------------------------------------------------------------
function makePlan() {
  if (!state.rules) return;
  const r = state.rules;
  r.kcal = Math.min(LIMITS.maxKcal, Math.max(LIMITS.minKcal, r.kcal || DEFAULTS.kcal));
  if (state.busy) return;
  Object.assign(state, { days: [], day: 0, busy: true, error: '', banned: {}, planned: structuredClone(r) });
  draw();
  run({ rules: state.planned!, days: state.wanted, options: { prices: state.prices } }, (m) => {
    if (m.day) state.days.push(m.day);
    if (m.error) state.error = m.error;
    if (m.done || m.error) state.busy = false;
    if (view !== 'plan') return;
    // Redraw only what changed, so scrolling and focus are not disturbed.
    $('#rules').outerHTML = rulesView(state.rules!);
    $('#result').innerHTML = resultView();
    if (m.day && state.days.length === 1) $('#result').scrollIntoView();
  });
}
function swap(slot: Slot) {
  const n = state.day;
  const day = state.days[n];
  const banned = (state.banned[n] ??= []);
  // Staples and drinks may stay; the main dishes must change.
  banned.push(...day.meals[slot].filter((i) => !['staple', 'drink', 'side'].includes(i.recipe.role)).map((i) => `${slot}:${i.recipe.id}`));
  const keep = Object.fromEntries(SLOTS.filter((s) => s !== slot).map((s) => [s, day.meals[s]]));
  state.busy = true; draw();
  run({ rules: state.planned!, days: 1, before: state.days.filter((_, i) => i !== n), options: { prices: state.prices, keep, banned: new Set(banned) } }, (m) => {
    if (m.day) state.days[n] = m.day;
    if (m.error) { state.banned[n] = []; open('No other option', '<p>Every dish that fits your rules has been offered for this meal. The list starts again from the next swap.</p>'); }
    if (m.done || m.error) state.busy = false;
    draw();
  });
}

document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
  if (!b) return;
  const d = b.dataset;
  if (d.view) { view = d.view; draw(); }
  else if (d.example) { state.text = EXAMPLES[+d.example]; $<HTMLTextAreaElement>('#text').value = state.text; }
  else if (d.avoid && state.rules) { const a = state.rules.avoid; state.rules.avoid = a.includes(d.avoid) ? a.filter((x) => x !== d.avoid) : [...a, d.avoid]; draw(); $(`[data-avoid="${d.avoid}"]`)?.focus(); }
  else if (d.day) { state.day = +d.day; draw(); }
  else if (d.recipe) showRecipe(recipes.find((r) => r.id === d.recipe)!, +d.servings!);
  else if (d.swap) swap(d.swap as Slot);
  else if (d.do === 'read') { if (!state.text.trim()) { $('#text').focus(); return; } void read().then(() => document.querySelector('#rules')?.scrollIntoView()); }
  else if (d.do === 'blank') { state.rules = { ...DEFAULTS, avoid: [] }; state.notes = []; draw(); $('#diet').focus(); }
  else if (d.do === 'plan') makePlan();
  else if (d.do === 'shopping') showShopping();
  else if (d.do === 'prices') showPrices();
  else if (d.do === 'reset-prices') { state.prices = { ...defaultPrices }; save('prices', {}); refreshCosts(); showPrices(); }
  else if (d.do === 'print') print();
  else if (d.do === 'close') dialog.close();
});
function refreshCosts() { if (state.planned) { state.days = state.days.map((d) => summarise(d.meals, state.planned!, state.prices)); if (view === 'plan') draw(); } }
document.addEventListener('input', (e) => { const t = e.target as HTMLInputElement; if (t.id === 'text') state.text = t.value; if (t.id === 'q') drawRecipes(); });
document.addEventListener('change', (e) => {
  const t = e.target as HTMLInputElement;
  const r = state.rules;
  if (t.dataset.price) { if (+t.value > 0) { state.prices[t.dataset.price] = +t.value; save('prices', Object.fromEntries(Object.entries(state.prices).filter(([k, v]) => v !== defaultPrices[k]))); refreshCosts(); } return; }
  if (t.id === 'fdiet' || t.id === 'fregion') return drawRecipes();
  if (t.id === 'ai') { state.ai.on = t.checked; save('ai', t.checked); return; }
  if (t.id === 'wanted') { state.wanted = +t.value; return; }
  if (!r) return;
  if (t.id === 'diet') r.diet = t.value as Rules['diet'];
  if (t.id === 'region') r.region = t.value as Rules['region'];
  if (t.id === 'kcal') { r.kcal = Math.min(LIMITS.maxKcal, Math.max(LIMITS.minKcal, +t.value || DEFAULTS.kcal)); t.value = String(r.kcal); }
  if (t.id === 'protein') r.protein = Math.min(250, Math.max(0, +t.value || 0));
  if (t.id === 'budget') r.budget = +t.value > 0 ? +t.value : null;
  if (t.id === 'time') r.maxMinutes = +t.value > 0 ? +t.value : null;
  if (t.id === 'avoid-more' && t.value) { r.avoid.push(t.value); draw(); }
});
draw();
// The model is optional: the app works the same without it.
fetch(`./model/${MODEL}/config.json`).then((r) => (r.ok ? r.json() : null)).then((c) => { if (c?.model_type) { state.ai.available = true; if (view === 'plan') draw(); } }).catch(() => {});
