import { env, aiConfigured } from '../../config/env.js';
import { anthropic } from '../../lib/anthropic.js';
import { parsePartialJson } from '../../utils/partialJson.js';

export const aiStatus = () => ({ configured: aiConfigured, provider: 'claude (microsoft foundry)', model: env.AI_MODEL });

// Claude Sonnet 5.5 thinks before it answers and thinking tokens count toward max_tokens, so every request gets this much extra room.
const THINKING_ROOM = 4096;

/**
 * Thin wrapper over one Claude request. Agents build on this seam.
 * `client` is only passed by tests.
 */
export async function complete({ system, prompt, maxTokens = 1024, client = anthropic() }) {
  const res = await client.messages.create({
    model: env.AI_MODEL,
    max_tokens: maxTokens + THINKING_ROOM,
    system,
    messages: [{ role: 'user', content: prompt }],
  });
  return (res.content ?? []).filter((b) => b.type === 'text').map((b) => b.text).join('');
}

/**
 * One request that must answer by calling a single tool, so the reply is structured data (the tool's input)
 * instead of free text. `tool` is { name, description, input_schema } with a JSON schema.
 * Returns the input object. `onPartial(snapshot)` is called as the answer is written, with the JSON built so far
 * (it may be incomplete). `client` is only passed by tests.
 *
 * Claude Sonnet 5.5 rejects a forced tool_choice, so the tool is offered with `auto` and the prompt names it.
 */
export async function structured({ system, prompt, tool, maxTokens = 2048, onPartial, client }) {
  const ai = client ?? anthropic();
  const stream = ai.messages.stream({
    model: env.AI_MODEL,
    max_tokens: maxTokens + THINKING_ROOM,
    system,
    messages: [{ role: 'user', content: `${prompt}\n\nAnswer only by calling the ${tool.name} tool.` }],
    tools: [{ name: tool.name, description: tool.description, input_schema: tool.input_schema }],
    tool_choice: { type: 'auto' },
  });

  let args = '';
  let toolIndex = null;
  let truncated = false;
  for await (const event of stream) {
    if (event.type === 'content_block_start' && event.content_block?.type === 'tool_use' && event.content_block.name === tool.name && toolIndex === null) {
      toolIndex = event.index;
    } else if (event.type === 'content_block_delta' && event.index === toolIndex && event.delta?.type === 'input_json_delta') {
      args += event.delta.partial_json;
      if (onPartial) {
        const snapshot = parsePartialJson(args);
        if (snapshot && typeof snapshot === 'object') onPartial(snapshot);
      }
    } else if (event.type === 'message_delta' && event.delta?.stop_reason === 'max_tokens') {
      truncated = true;
    }
  }
  if (!args) throw new Error('The model did not return structured output');
  try {
    return JSON.parse(args);
  } catch {
    throw new Error(truncated ? 'The model ran out of room before it finished the answer' : 'The model returned structured output that could not be read');
  }
}
