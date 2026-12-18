/* Tests the nightly trailer reactions in sync-worker.js (cron "20 0 * * *"): the model's beats become an
   arc FF Bot can follow, and a title whose answer is no use is left for another night.
     node --no-warnings tools/arcs-test.mjs
   TMDB, the AI model and KV are stand-ins. */
import assert from 'node:assert/strict';
import worker from '../sync-worker.js';

const say = console.log;
console.log = () => {}; console.error = () => {};   // the job's own log lines; the failures below are meant

const beats = [[0, 'watch'], [0.1, 'curious'], [0.3, 'tense'], [0.32, 'wow'], [0.5, 'laughing'], [0.7, 'hyped'], [0.9, 'wow']]
  .map(([at, rx]) => ({ at, rx, moment: 'a moment' }));
const ANSWERS = {                                        // the shapes the model was seen to answer in
  1: { response: 'Here it is:\n' + JSON.stringify({ beats }) },
  2: { response: { beats } },
  3: { choices: [{ message: { content: JSON.stringify({ beats }) } }] },
  4: { response: '{"beats":[]}' },                       // what JSON-schema mode gave for every title
  5: { response: 'Sorry, no.' },
};
globalThis.fetch = async input => {
  const url = new URL(input), id = url.pathname.match(/^\/3\/movie\/(\d+)$/)?.[1];
  if (id) return Response.json({ id: +id, title: 'Film ' + id, overview: 'A film.' });
  return Response.json({ results: url.pathname === '/3/trending/movie/week' ? Object.keys(ANSWERS).map(n => ({ id: +n })) : [] });
};
const kv = new Map(), asked = [], waiting = [];
const env = {
  TMDB_KEY: 'k',
  MOVIES_CACHE: { get: async k => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); } },
  AI: { run: async (model, input) => { asked.push(input); return ANSWERS[input.messages[1].content.match(/Film: Film (\d)/)[1]]; } },
};
await worker.scheduled({ cron: '20 0 * * *' }, env, { waitUntil: p => waiting.push(p) });
await Promise.all(waiting);

const arc = id => JSON.parse(kv.get(`rx:v1:movie:${id}`) || 'null')?.arc.map(b => b.slice(0, 2));
for (const id of [1, 2, 3]) assert.deepEqual(arc(id), [[0, 'watch'], [0.1, 'curious'], [0.3, 'tense'], [0.5, 'laughing'], [0.7, 'hyped'], [0.9, 'wow']]);
say('ok   text, an object or a chat answer: the same arc, with the beat that came too soon left out');
assert.deepEqual([arc(4), arc(5), JSON.parse(kv.get('last-sync')).rx], [undefined, undefined, { listed: 5, had: 0, made: 3, failed: 2, left: 0 }]);
say('ok   no beats, or no JSON: nothing is stored, and the count says so');
assert.ok(asked.every(a => !a.response_format && a.messages[0].content.includes('Reply with JSON only: {"beats":[')));
say('ok   the model is asked for JSON in words');
say('\n3 passed');
