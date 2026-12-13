/**
 * Claude calls for the Reddit Engine: one JSON answer per call, shaped by a
 * JSON schema (structured outputs). Uses ANTHROPIC_API_KEY, the same key the
 * SEO article writer uses. Model: REDDIT_MODEL, else claude-opus-5-5.
 *
 * Refusal fallback is on: if Claude declines a thread on policy grounds the
 * API retries the same request on a fallback model in the same call. A final
 * refusal raises ClaudeRefused and the caller skips that thread.
 */
import Anthropic from '@anthropic-ai/sdk';

export const REDDIT_MODEL = process.env.REDDIT_MODEL || 'claude-opus-5-5';
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

export class ClaudeRefused extends Error {}

let _client: Anthropic | null = null;
function client(): Anthropic {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set on the suite');
  if (!_client) _client = new Anthropic({ maxRetries: 2 });
  return _client;
}

export function isClaudeConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

export interface JsonCall {
  system: string;
  user: string;
  schema: Record<string, unknown>;
  effort?: 'low' | 'medium' | 'high';
  maxTokens?: number;
}

function readJson(msg: Anthropic.Beta.BetaMessage): any {
  if (msg.stop_reason === 'refusal') throw new ClaudeRefused('Claude declined this one');
  if (msg.stop_reason === 'max_tokens') throw new Error('Claude ran out of room before finishing');
  const text = msg.content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text').map(b => b.text).join('');
  return JSON.parse(text);
}

function params(c: JsonCall) {
  return {
    model: REDDIT_MODEL,
    max_tokens: c.maxTokens ?? 16000,
    betas: [FALLBACK_BETA],
    fallbacks: 'default' as const,
    // The system prompt (voice + facts) is the same for every thread in a run: cache it.
    system: [{ type: 'text' as const, text: c.system, cache_control: { type: 'ephemeral' as const } }],
    messages: [{ role: 'user' as const, content: c.user }],
    output_config: { effort: c.effort ?? 'medium', format: { type: 'json_schema' as const, schema: c.schema } },
  };
}

/** Short answers (one comment). */
export async function claudeJson<T = any>(c: JsonCall): Promise<T> {
  const msg = await client().beta.messages.create(params(c) as any);
  return readJson(msg as Anthropic.Beta.BetaMessage);
}

/** Long answers (a month of posts): streamed so the request never times out. */
export async function claudeJsonLong<T = any>(c: JsonCall): Promise<T> {
  const stream = client().beta.messages.stream(params({ maxTokens: 48000, ...c }) as any);
  const msg = await stream.finalMessage();
  return readJson(msg as Anthropic.Beta.BetaMessage);
}
