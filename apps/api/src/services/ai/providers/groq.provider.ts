import Groq from 'groq-sdk';
import { AIProvider, AIResponse, GenerateOptions, AIUsage } from '../types.js';
import { AIInvalidResponseError } from '../errors.js';
import { logAIUsage, logAIError } from '../logger.js';
import { rethrowProviderError } from '../../../utils/ai-error.js';

function extractJsonObject<T>(str: string): T | null {
  // Pre-clean common LLM quirks such as accidental duplicate quotes before delimiters (e.g. '""}' or '""],')
  let cleaned = str.trim();
  cleaned = cleaned.replace(/""([,}\]\s])/g, '"$1');

  // Try direct parse first
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    // If trailing commentary or braces exist, attempt balanced extraction
  }

  const start = cleaned.indexOf('{');
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = start; i < cleaned.length; i++) {
    const c = cleaned[i];
    if (escape) {
      escape = false;
      continue;
    }
    if (c === '\\') {
      escape = true;
      continue;
    }
    if (c === '"') {
      inString = !inString;
      continue;
    }
    if (!inString) {
      if (c === '{') depth++;
      else if (c === '}') {
        depth--;
        if (depth === 0) {
          const candidate = cleaned.slice(start, i + 1);
          try {
            return JSON.parse(candidate) as T;
          } catch {
            // keep searching in case nested structure is malformed
          }
        }
      }
    }
  }
  return null;
}

export class GroqProvider implements AIProvider {
  private client: Groq;
  private defaultModel: string;

  constructor(apiKey: string, defaultModel: string = 'openai/gpt-oss-120b') {
    if (!apiKey) {
      throw new Error('Groq API key is required');
    }
    this.client = new Groq({ apiKey });
    this.defaultModel = defaultModel;
  }

  async generateJSON<T = unknown>(
    prompt: string,
    options: GenerateOptions = {}
  ): Promise<AIResponse<T>> {
    const model = options.model || this.defaultModel;

    try {
      // Groq requires the word "json" somewhere in messages when using response_format: json_object
      const systemParts = [
        options.systemPrompt?.trim(),
        'You must respond with valid JSON only (a single JSON object). No markdown fences or commentary.',
      ].filter(Boolean);
      const userContent = /\bjson\b/i.test(prompt)
        ? prompt
        : `${prompt}\n\nRespond with a single valid JSON object only.`;

      const completion = await this.client.chat.completions.create({
        model,
        messages: [
          { role: 'system' as const, content: systemParts.join('\n') },
          { role: 'user' as const, content: userContent },
        ],
        temperature: options.temperature ?? 0.7,
        max_tokens: options.maxTokens ?? 1500,
        response_format: { type: 'json_object' },
      });

      const content = completion.choices[0]?.message?.content;
      if (!content) {
        throw new AIInvalidResponseError('Empty response from Groq', 'groq');
      }

      let parsed: T;
      try {
        parsed = JSON.parse(content);
      } catch (parseError) {
        throw new AIInvalidResponseError('Failed to parse JSON response from Groq', 'groq', parseError as Error);
      }

      const usage: AIUsage = {
        promptTokens: completion.usage?.prompt_tokens ?? 0,
        completionTokens: completion.usage?.completion_tokens ?? 0,
        totalTokens: completion.usage?.total_tokens ?? 0,
        model,
        provider: 'groq',
      };

      logAIUsage(usage, 'generateJSON');

      return {
        data: parsed,
        usage,
        raw: completion,
      };
    } catch (error: unknown) {
      // If Groq's server-side JSON validator failed, attempt to recover valid JSON from failed_generation
      const errObj = error as Record<string, any> | null;
      const nestedErr = (errObj?.error?.error || errObj?.error) as Record<string, any> | undefined;
      const failedGen = typeof nestedErr?.failed_generation === "string" ? nestedErr.failed_generation : undefined;

      if (failedGen) {
        const recovered = extractJsonObject<T>(failedGen);
        if (recovered) {
          const usage: AIUsage = {
            promptTokens: 0,
            completionTokens: 0,
            totalTokens: 0,
            model,
            provider: 'groq',
          };
          logAIUsage(usage, 'generateJSON (recovered from failed_generation)');
          return {
            data: recovered,
            usage,
            raw: error,
          };
        }
      }

      logAIError(error, 'groq', 'generateJSON');
      rethrowProviderError('groq', error, 'Unknown Groq error');
    }
  }

  async generateText(
    prompt: string,
    options: GenerateOptions = {}
  ): Promise<AIResponse<string>> {
    const model = options.model || this.defaultModel;

    try {
      const completion = await this.client.chat.completions.create({
        model,
        messages: [
          ...(options.systemPrompt ? [{ role: 'system' as const, content: options.systemPrompt }] : []),
          { role: 'user' as const, content: prompt },
        ],
        temperature: options.temperature ?? 0.7,
        max_tokens: options.maxTokens ?? 1000,
      });

      const content = completion.choices[0]?.message?.content || '';

      const usage: AIUsage = {
        promptTokens: completion.usage?.prompt_tokens ?? 0,
        completionTokens: completion.usage?.completion_tokens ?? 0,
        totalTokens: completion.usage?.total_tokens ?? 0,
        model,
        provider: 'groq',
      };

      logAIUsage(usage, 'generateText');

      return {
        data: content,
        usage,
        raw: completion,
      };
    } catch (error: unknown) {
      logAIError(error, 'groq', 'generateText');
      rethrowProviderError('groq', error, 'Unknown Groq error');
    }
  }
}
