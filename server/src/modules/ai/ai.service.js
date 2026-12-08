import { env, claudeConfigured } from '../../config/env.js';
import { claude } from '../../lib/claude.js';

export const claudeStatus = () => ({ configured: claudeConfigured, model: env.CLAUDE_MODEL });

/**
 * Thin wrapper over one Claude request. Agents build on this seam.
 */
export async function complete({ system, prompt, maxTokens = 1024 }) {
  const msg = await claude().messages.create({
    model: env.CLAUDE_MODEL,
    max_tokens: maxTokens,
    system,
    messages: [{ role: 'user', content: prompt }],
  });
  return msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
}

/**
 * One Claude request that must answer by calling a single tool, so the reply is structured data
 * (the tool input) instead of free text. Returns the tool input object.
 * `onPartial(snapshot)` is called as the answer is written, with the JSON built so far (may be incomplete).
 */
export async function structured({ system, prompt, tool, maxTokens = 2048, onPartial }) {
  const stream = claude().messages.stream({
    model: env.CLAUDE_MODEL,
    max_tokens: maxTokens,
    system,
    tools: [tool],
    // Some models reject a forced tool choice, so ask for the tool in the prompt and check the reply.
    tool_choice: { type: 'auto' },
    messages: [{ role: 'user', content: `${prompt}\n\nAnswer only by calling the ${tool.name} tool.` }],
  });
  if (onPartial) stream.on('inputJson', (_delta, snapshot) => { if (snapshot && typeof snapshot === 'object') onPartial(snapshot); });
  const msg = await stream.finalMessage();
  const block = msg.content.find((b) => b.type === 'tool_use' && b.name === tool.name);
  if (!block) throw new Error('The model did not return structured output');
  return block.input;
}
