import Groq from 'groq-sdk';
import { AIProvider, AIResponse, GenerateOptions, AIUsage, AIToolCall, AIMessage } from '../types.js';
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

/**
 * Normalizes tool definitions and tool_choice for Groq.
 * CRITICAL GROQ RULE: Never supply tools when toolChoice is 'none' — Groq models will
 * generate tool calls anyway and Groq API will reject with 400 'Tool choice is none, but model called a tool'.
 */
function buildGroqToolsPayload(options: GenerateOptions) {
  if (!options.tools || options.tools.length === 0) {
    return { tools: undefined, tool_choice: undefined };
  }

  if (options.toolChoice === 'none') {
    // Omit tools completely when forbidden to prevent model from calling them
    return { tools: undefined, tool_choice: undefined };
  }

  return {
    tools: options.tools as any,
    tool_choice: options.toolChoice || ('auto' as const),
  };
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
    const { tools, tool_choice } = buildGroqToolsPayload(options);

    try {
      const messages: Groq.Chat.Completions.ChatCompletionMessageParam[] = [
        ...(options.systemPrompt ? [{ role: 'system' as const, content: options.systemPrompt }] : []),
        { role: 'user' as const, content: prompt },
      ];

      const requestPayload: Parameters<Groq['chat']['completions']['create']>[0] = {
        model,
        messages,
        temperature: options.temperature ?? 0.7,
        max_tokens: options.maxTokens ?? 1000,
      };

      if (tools) {
        requestPayload.tools = tools;
        requestPayload.tool_choice = tool_choice;
      }

      const completion = (await this.client.chat.completions.create(
        requestPayload
      )) as Groq.Chat.Completions.ChatCompletion;
      const choice = completion.choices[0];
      const message = choice?.message;
      const toolCalls = (message?.tool_calls as AIToolCall[] | undefined) || undefined;
      const content = message?.content || (toolCalls?.length ? `[Called tool: ${toolCalls[0].function.name}]` : '');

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
        toolCalls,
        finishReason: choice?.finish_reason,
      };
    } catch (error: unknown) {
      // Auto-recovery for "Tool choice is none, but model called a tool"
      const errMsg = (error as Error)?.message || String(error);
      if (errMsg.includes('Tool choice is none, but model called a tool')) {
        console.warn('[GroqProvider] Caught Tool choice none conflict from model. Auto-recovering in plain text mode...');
        try {
          const fallbackMessages: Groq.Chat.Completions.ChatCompletionMessageParam[] = [
            ...(options.systemPrompt
              ? [{ role: 'system' as const, content: `${options.systemPrompt}\n(Respond directly in plain text. Do not output function calls or tool calls.)` }]
              : [{ role: 'system' as const, content: 'Respond directly in natural text. Do not call functions.' }]),
            { role: 'user' as const, content: prompt },
          ];

          const retryCompletion = (await this.client.chat.completions.create({
            model,
            messages: fallbackMessages,
            temperature: options.temperature ?? 0.7,
            max_tokens: options.maxTokens ?? 1000,
          })) as Groq.Chat.Completions.ChatCompletion;

          const retryContent = retryCompletion.choices[0]?.message?.content || 'I can help answer your question directly.';
          const usage: AIUsage = {
            promptTokens: retryCompletion.usage?.prompt_tokens ?? 0,
            completionTokens: retryCompletion.usage?.completion_tokens ?? 0,
            totalTokens: retryCompletion.usage?.total_tokens ?? 0,
            model,
            provider: 'groq',
          };

          return {
            data: retryContent,
            usage,
            raw: retryCompletion,
          };
        } catch (retryErr) {
          console.error('[GroqProvider] Fallback recovery failed:', retryErr);
        }
      }

      logAIError(error, 'groq', 'generateText');
      rethrowProviderError('groq', error, 'Unknown Groq error');
    }
  }

  /**
   * Generates response with full tool execution & multi-turn continuation loop.
   */
  async generateWithTools(
    messages: AIMessage[],
    options: GenerateOptions & {
      toolExecutor?: (toolCall: AIToolCall) => Promise<string | Record<string, unknown>>;
      maxToolRounds?: number;
    } = {}
  ): Promise<AIResponse<string>> {
    const model = options.model || this.defaultModel;
    const maxRounds = options.maxToolRounds ?? 5;
    const { tools, tool_choice } = buildGroqToolsPayload(options);

    let currentMessages: Groq.Chat.Completions.ChatCompletionMessageParam[] = messages.map((m) => {
      if (m.role === 'tool') {
        return {
          role: 'tool' as const,
          tool_call_id: m.tool_call_id || '',
          content: m.content || '',
        };
      }
      if (m.role === 'assistant' && m.tool_calls) {
        return {
          role: 'assistant' as const,
          content: m.content || null,
          tool_calls: m.tool_calls as any,
        };
      }
      return {
        role: m.role as 'system' | 'user' | 'assistant',
        content: m.content || '',
      };
    });

    let round = 0;
    let lastCompletion: Groq.Chat.Completions.ChatCompletion | null = null;
    let accumulatedToolCalls: AIToolCall[] = [];

    while (round < maxRounds) {
      round++;
      const requestPayload: Parameters<Groq['chat']['completions']['create']>[0] = {
        model,
        messages: currentMessages as any,
        temperature: options.temperature ?? 0.7,
        max_tokens: options.maxTokens ?? 1200,
      };

      if (tools && tools.length > 0) {
        requestPayload.tools = tools;
        requestPayload.tool_choice = tool_choice || 'auto';
      }

      const completion = (await this.client.chat.completions.create(
        requestPayload
      )) as Groq.Chat.Completions.ChatCompletion;
      lastCompletion = completion;

      const choice = completion.choices[0];
      const message = choice?.message;
      const rawToolCalls = (message?.tool_calls as AIToolCall[] | undefined) || [];

      if (rawToolCalls.length > 0) {
        accumulatedToolCalls.push(...rawToolCalls);

        // If no toolExecutor provided, return the requested tool calls directly to caller
        if (!options.toolExecutor) {
          const usage: AIUsage = {
            promptTokens: completion.usage?.prompt_tokens ?? 0,
            completionTokens: completion.usage?.completion_tokens ?? 0,
            totalTokens: completion.usage?.total_tokens ?? 0,
            model,
            provider: 'groq',
          };
          return {
            data: message?.content || '',
            usage,
            raw: completion,
            toolCalls: rawToolCalls,
            finishReason: choice?.finish_reason,
          };
        }

        // Execute tool calls and continue conversation
        currentMessages.push({
          role: 'assistant' as const,
          content: message?.content || null,
          tool_calls: message?.tool_calls as any,
        });

        for (const tc of rawToolCalls) {
          try {
            const result = await options.toolExecutor(tc);
            const content = typeof result === 'string' ? result : JSON.stringify(result);
            currentMessages.push({
              role: 'tool' as const,
              tool_call_id: tc.id,
              content,
            });
          } catch (execErr: any) {
            currentMessages.push({
              role: 'tool' as const,
              tool_call_id: tc.id,
              content: JSON.stringify({ error: execErr.message || 'Tool execution failed' }),
            });
          }
        }
        // Loop again with tool results
        continue;
      }

      // No more tool calls; return final text response
      const usage: AIUsage = {
        promptTokens: completion.usage?.prompt_tokens ?? 0,
        completionTokens: completion.usage?.completion_tokens ?? 0,
        totalTokens: completion.usage?.total_tokens ?? 0,
        model,
        provider: 'groq',
      };

      return {
        data: message?.content || '',
        usage,
        raw: completion,
        toolCalls: accumulatedToolCalls.length ? accumulatedToolCalls : undefined,
        finishReason: choice?.finish_reason,
      };
    }

    // Exceeded max rounds
    return {
      data: lastCompletion?.choices[0]?.message?.content || 'Completed tool operations.',
      raw: lastCompletion,
      toolCalls: accumulatedToolCalls,
      finishReason: 'length',
    };
  }
}
