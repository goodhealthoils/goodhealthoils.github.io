// Quick offline check of the Worker with a pretend AI:  node worker/test.mjs
import worker, { tidy } from './src/index.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const env = {
  MODEL: 'test', KNOWLEDGE_URL: 'https://www.goodhealthoils.com/chat-knowledge.txt',
  ALLOWED_ORIGINS: 'https://www.goodhealthoils.com', OWNER_NAME: 'Stephne', OWNER_ID: '88739',
  CONSULT_URL: 'https://calendly.com/x', JOIN_URL: 'https://www.goodhealthoils.com/join/', CATALOG_URL: 'https://www.doterra.com/US/en/shop?OwnerID=88739',
  AI: { run: async (model, input) => { env.lastInput = input; return { response: env.nextReply }; } },
};
globalThis.fetch = async () => new Response(readFileSync(new URL('../_site/chat-knowledge.txt', import.meta.url), 'utf8'));
const ask = (messages, origin = 'https://www.goodhealthoils.com') => worker.fetch(new Request('https://w/', {
  method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ messages }),
}), env);

// tidy: brand spelling + referral ID, without breaking links
assert.equal(tidy('Try doTERRA Lavender https://www.doterra.com/US/en/p/lavender-oil', '88739'),
  'Try dōTERRA Lavender https://www.doterra.com/US/en/p/lavender-oil?OwnerID=88739');
assert.equal(tidy('[Shop](https://www.doterra.com/US/en/shop-home?OwnerID=88739) and https://link.doterra.com/abc', '88739'),
  '[Shop](https://www.doterra.com/US/en/shop-home?OwnerID=88739) and https://link.doterra.com/abc');
assert.equal(tidy('See https://www.doterra.com/US/en/pl/x?foo=1', '1'), 'See https://www.doterra.com/US/en/pl/x?foo=1&OwnerID=1');
assert.equal(tidy('DOTERRA and Doterra.', '1'), 'dōTERRA and dōTERRA.');

assert.equal(tidy('See the [Holiday page](/promos/holiday-2026/)', '1'), 'See the [Holiday page](https://www.goodhealthoils.com/promos/holiday-2026/)');

// normal answer, knowledge is in the system prompt
env.nextReply = 'Holiday Joy is **Wholesale $28.50** at https://www.doterra.com/US/en/p/holiday-joy-oil';
let r = await ask([{ role: 'user', content: 'How much is Holiday Joy?' }]);
assert.equal(r.status, 200);
let data = await r.json();
assert.match(data.reply, /OwnerID=88739/);
assert.match(env.lastInput.messages[0].content, /Holiday Joy 15 mL/);
assert.equal(r.headers.get('Access-Control-Allow-Origin'), 'https://www.goodhealthoils.com');

// other websites are refused
r = await ask([{ role: 'user', content: 'hi' }], 'https://evil.example');
assert.equal(r.status, 403);

// AI allowance used up -> friendly fallback
env.AI.run = async () => { throw new Error('4006: you have used up your daily free allocation'); };
r = await ask([{ role: 'user', content: 'hi' }]);
data = await r.json();
assert.equal(r.status, 503); assert.equal(data.fallback, true);

console.log('All Worker checks passed.');
