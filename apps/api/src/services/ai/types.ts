export type AIProviderType = 'openai' | 'groq' | 'gemini' | 'claude';

export interface AIUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  model: string;
  provider: AIProviderType;
}

export interface AITool {
  type: 'function';
  function: {
    name: string;
    description?: string;
    parameters?: Record<string, unknown>;
  };
}

export interface AIToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string; // JSON string
  };
}

export interface AIMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content?: string | null;
  tool_calls?: AIToolCall[];
  tool_call_id?: string;
  name?: string;
}

export interface AIResponse<T = unknown> {
  data: T;
  usage?: AIUsage;
  raw?: unknown; // provider payload for debugging
  toolCalls?: AIToolCall[];
  finishReason?: string;
}

export interface GenerateOptions {
  model?: string;
  temperature?: number;
  maxTokens?: number;
  systemPrompt?: string;
  tools?: AITool[];
  toolChoice?: 'auto' | 'none' | 'required' | { type: 'function'; function: { name: string } };
  messages?: AIMessage[];
}

export interface AIProvider {
  generateJSON<T = unknown>(
    prompt: string,
    options?: GenerateOptions
  ): Promise<AIResponse<T>>;

  generateText(
    prompt: string,
    options?: GenerateOptions
  ): Promise<AIResponse<string>>;

  generateWithTools?(
    messages: AIMessage[],
    options?: GenerateOptions & {
      toolExecutor?: (toolCall: AIToolCall) => Promise<string | Record<string, unknown>>;
      maxToolRounds?: number;
    }
  ): Promise<AIResponse<string>>;
}
