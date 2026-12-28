import loadHighs from 'highs';
import wasmUrl from '../node_modules/highs/build/highs.wasm?url';
import { countUsed, NoPlanError, planDay, type DayOptions, type Solver } from './planner';
import type { DayPlan, Rules } from './types';

export type Job = { id: number; rules: Rules; days: number; options?: DayOptions; before?: DayPlan[] };
export type Reply = { id: number; day?: DayPlan; done?: boolean; error?: string };
const ready = loadHighs({ locateFile: () => wasmUrl }) as unknown as Promise<Solver>;

self.onmessage = async (e: MessageEvent<Job>) => {
  const { id, rules, days, options, before = [] } = e.data;
  const reply = (r: Omit<Reply, 'id'>) => self.postMessage({ id, ...r });
  try {
    const solver = await ready;
    const all = [...before];
    for (let i = 0; i < days; i++) {
      const day = planDay(solver, rules, { ...options, used: countUsed(all) });
      all.push(day);
      reply({ day });
    }
    reply({ done: true });
  } catch (err) {
    console.error(err);
    reply({ error: err instanceof NoPlanError ? err.message : 'The planner stopped unexpectedly. Reload the page and try again.' });
  }
};
