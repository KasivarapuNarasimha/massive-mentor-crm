import Groq from 'groq-sdk';
import { AIProvider, AIResponse, GenerateOptions, AIUsage } from '../types.js';
import { AIInvalidResponseError } from '../errors.js';
import { logAIUsage, logAIError } from '../logger.js';
import { rethrowProviderError } from '../../../utils/ai-error.js';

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
        max_tokens: options.maxTokens ?? 2500,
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
      // Resilient recovery: If Groq API rejected with json_validate_failed, attempt salvaging valid failed_generation
      const errObj: any = error;
      const failedGen = errObj?.error?.failed_generation || errObj?.failed_generation;
      if (typeof failedGen === "string") {
        try {
          let sanitized = failedGen.trim();
          if (sanitized.endsWith("}}") && !sanitized.endsWith("}}}")) {
            sanitized = sanitized.slice(0, -1);
          }
          const parsed = JSON.parse(sanitized) as T;
          const usage: AIUsage = {
            promptTokens: 300,
            completionTokens: 300,
            totalTokens: 600,
            model,
            provider: "groq",
          };
          return {
            data: parsed,
            usage,
            raw: errObj,
          };
        } catch {
          // fall through to normal error handling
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
