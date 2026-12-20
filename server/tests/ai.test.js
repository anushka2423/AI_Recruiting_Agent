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
const streamOf = (pieces, stop = 'tool_use') => (async function* () {
  yield { type: 'content_block_start', index: 0, content_block: { type: 'thinking' } };
  yield { type: 'content_block_start', index: 1, content_block: { type: 'tool_use', name: 'submit' } };
  for (const p of pieces) yield { type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: p } };
  yield { type: 'message_delta', delta: { stop_reason: stop } };
}());
const fakeClient = (make) => ({ messages: { stream: (req) => { fakeClient.last = req; return make(req); }, create: async (req) => { fakeClient.last = req; return make(req); } } });

test('structured output is assembled from streamed function arguments, with progress snapshots', async () => {
  const client = fakeClient(() => streamOf(['{"x":"hel', 'lo wor', 'ld"}']));
  const seen = [];
  const out = await structured({ system: 's', prompt: 'p', tool: TOOL, client, onPartial: (s) => seen.push(s) });
  assert.deepEqual(out, { x: 'hello world' });
  assert.deepEqual(seen.map((s) => s.x), ['hel', 'hello wor', 'hello world']);
  const req = fakeClient.last;
  assert.deepEqual(req.tool_choice, { type: 'auto' }); // forced tool_choice is rejected by Sonnet 5.5
  assert.deepEqual(req.tools[0].input_schema, TOOL.input_schema);
  assert.match(req.messages[0].content, /submit tool/);
  assert.equal(req.system, 's');
  assert.equal(req.model, 'claude-sonnet-5-5');
  assert.ok(!('temperature' in req) && !('thinking' in req));
});

test('structured output fails clearly when nothing, bad JSON or a cut-off answer comes back', async () => {
  await assert.rejects(() => structured({ system: 's', prompt: 'p', tool: TOOL, client: fakeClient(() => streamOf([])) }), /did not return structured output/);
  await assert.rejects(() => structured({ system: 's', prompt: 'p', tool: TOOL, client: fakeClient(() => streamOf(['{"x":'])) }), /could not be read/);
  await assert.rejects(() => structured({ system: 's', prompt: 'p', tool: TOOL, client: fakeClient(() => streamOf(['{"x":"abc'], 'max_tokens')) }), /ran out of room/);
});

test('complete returns the reply text', async () => {
  const client = fakeClient(() => ({ content: [{ type: 'thinking' }, { type: 'text', text: 'Hel' }, { type: 'text', text: 'lo' }] }));
  assert.equal(await complete({ system: 's', prompt: 'p', client }), 'Hello');
  assert.equal(await complete({ system: 's', prompt: 'p', client: fakeClient(() => ({ content: [] })) }), '');
});

test('without FOUNDRY_API_KEY the AI reports it is not configured (agents then fall back to templates)', async () => {
  if (process.env.FOUNDRY_API_KEY) return;
  await assert.rejects(() => structured({ system: 's', prompt: 'p', tool: TOOL }), (e) => e.code === 'ai_not_configured');
});
