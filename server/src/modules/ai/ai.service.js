import { env, aiConfigured } from '../../config/env.js';
import { openai } from '../../lib/openai.js';
import { parsePartialJson } from '../../utils/partialJson.js';

export const aiStatus = () => ({ configured: aiConfigured, provider: 'openai', model: env.OPENAI_MODEL });

/**
 * Thin wrapper over one OpenAI chat request. Agents build on this seam.
 * `client` is only passed by tests.
 */
export async function complete({ system, prompt, maxTokens = 1024, client = openai() }) {
  const res = await client.chat.completions.create({
    model: env.OPENAI_MODEL,
    max_completion_tokens: maxTokens,
    messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }],
  });
  return res.choices[0]?.message?.content ?? '';
}

/**
 * One request that must answer by calling a single function, so the reply is structured data (the function's
 * arguments) instead of free text. `tool` is { name, description, input_schema } with a JSON schema.
 * Returns the arguments object. `onPartial(snapshot)` is called as the answer is written, with the JSON built so far
 * (it may be incomplete). `client` is only passed by tests.
 */
export async function structured({ system, prompt, tool, maxTokens = 2048, onPartial, client }) {
  const ai = client ?? openai();
  const stream = await ai.chat.completions.create({
    model: env.OPENAI_MODEL,
    max_completion_tokens: maxTokens,
    stream: true,
    messages: [{ role: 'system', content: system }, { role: 'user', content: `${prompt}\n\nAnswer only by calling the ${tool.name} function.` }],
    tools: [{ type: 'function', function: { name: tool.name, description: tool.description, parameters: tool.input_schema } }],
    tool_choice: { type: 'function', function: { name: tool.name } },
  });

  let args = '';
  let truncated = false;
  for await (const chunk of stream) {
    const choice = chunk.choices?.[0];
    const piece = choice?.delta?.tool_calls?.[0]?.function?.arguments;
    if (piece) {
      args += piece;
      if (onPartial) {
        const snapshot = parsePartialJson(args);
        if (snapshot && typeof snapshot === 'object') onPartial(snapshot);
      }
    }
    if (choice?.finish_reason === 'length') truncated = true;
  }
  if (!args) throw new Error('The model did not return structured output');
  try {
    return JSON.parse(args);
  } catch {
    throw new Error(truncated ? 'The model ran out of room before it finished the answer' : 'The model returned structured output that could not be read');
  }
}
