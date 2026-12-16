import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePartialJson } from '../src/utils/partialJson.js';
import { complete, structured } from '../src/modules/ai/ai.service.js';

test('partial JSON is read while it is still being written', () => {
  assert.equal(parsePartialJson(''), null);
  assert.deepEqual(parsePartialJson('{"a":1}'), { a: 1 });
  assert.deepEqual(parsePartialJson('{"headline":"Eng | Gur'), { headline: 'Eng | Gur' });
  assert.deepEqual(parsePartialJson('{"intro":["One","Tw'), { intro: ['One', 'Tw'] });
  assert.deepEqual(parsePartialJson('{"a":1,"b":'), { a: 1 });
  assert.deepEqual(parsePartialJson('{"a":1,"ke'), { a: 1 });
  assert.deepEqual(parsePartialJson('{"a":1,'), { a: 1 });
  assert.deepEqual(parsePartialJson('{"m":{"points":["x"],"intro":"hi'), { m: { points: ['x'], intro: 'hi' } });
  assert.deepEqual(parsePartialJson('{"n":12'), { n: 12 });
  assert.deepEqual(parsePartialJson('{"q":"say \\"hi'), { q: 'say "hi' });
  assert.deepEqual(parsePartialJson('{"ok":tr'), {});
});

const TOOL = { name: 'submit', description: 'Submit', input_schema: { type: 'object', properties: { x: { type: 'string' } } } };
const streamOf = (pieces, finish = 'stop') => (async function* () {
  for (const p of pieces) yield { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: p } }] }, finish_reason: null }] };
  yield { choices: [{ delta: {}, finish_reason: finish }] };
}());
const fakeClient = (make) => ({ chat: { completions: { create: async (req) => { fakeClient.last = req; return make(req); } } } });

test('structured output is assembled from streamed function arguments, with progress snapshots', async () => {
  const client = fakeClient(() => streamOf(['{"x":"hel', 'lo wor', 'ld"}']));
  const seen = [];
  const out = await structured({ system: 's', prompt: 'p', tool: TOOL, client, onPartial: (s) => seen.push(s) });
  assert.deepEqual(out, { x: 'hello world' });
  assert.deepEqual(seen.map((s) => s.x), ['hel', 'hello wor', 'hello world']);
  const req = fakeClient.last;
  assert.equal(req.stream, true);
  assert.deepEqual(req.tool_choice, { type: 'function', function: { name: 'submit' } });
  assert.deepEqual(req.tools[0].function.parameters, TOOL.input_schema);
  assert.match(req.messages[1].content, /submit function/);
  assert.equal(req.messages[0].role, 'system');
});

test('structured output fails clearly when nothing, bad JSON or a cut-off answer comes back', async () => {
  await assert.rejects(() => structured({ system: 's', prompt: 'p', tool: TOOL, client: fakeClient(() => streamOf([])) }), /did not return structured output/);
  await assert.rejects(() => structured({ system: 's', prompt: 'p', tool: TOOL, client: fakeClient(() => streamOf(['{"x":'])) }), /could not be read/);
  await assert.rejects(() => structured({ system: 's', prompt: 'p', tool: TOOL, client: fakeClient(() => streamOf(['{"x":"abc'], 'length')) }), /ran out of room/);
});

test('complete returns the reply text', async () => {
  const client = fakeClient(() => ({ choices: [{ message: { content: 'Hello' } }] }));
  assert.equal(await complete({ system: 's', prompt: 'p', client }), 'Hello');
  assert.equal(await complete({ system: 's', prompt: 'p', client: fakeClient(() => ({ choices: [] })) }), '');
});

test('without OPENAI_API_KEY the AI reports it is not configured (agents then fall back to templates)', async () => {
  if (process.env.OPENAI_API_KEY) return;
  await assert.rejects(() => structured({ system: 's', prompt: 'p', tool: TOOL }), (e) => e.code === 'ai_not_configured');
});
