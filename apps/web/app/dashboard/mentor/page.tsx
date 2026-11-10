"use client";

import { useState, useEffect, useRef } from "react";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import Link from "next/link";
import { Skeleton } from "@/components/ui/Skeleton";
import { toast } from "sonner";
import { MarkdownContent } from "@/components/ai/MarkdownContent";
import { useAiQuotaModalOptional } from "@/lib/ai-quota-modal-context";
import { friendlyError } from "@/lib/user-messages";
import {
  MentorEnvelope,
  MentorEnvelopeSchema,
  ResultCard,
  CardField,
  CardAction,
  ChoiceOption,
} from "@/lib/mentor-envelope";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
}

const SUGGESTED_PROMPTS = [
  "What needs attention today?",
  "Show overdue invoices",
  "Show recent marketing campaigns",
  "How can I increase sales?",
  "Create a marketing plan for my business.",
  "Analyze my business growth opportunities.",
];

export default function AIMentorPage() {
  const { token } = useAuth();
  const quotaModal = useAiQuotaModalOptional();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);
  const [sessionId, setSessionId] = useState<string | undefined>();
  const [activeConfirmTokens, setActiveConfirmTokens] = useState<Record<string, string>>({});

  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  // Load chat history once the session token exists. A missing token must
  // leave the composer mounted; otherwise the page stays on the skeleton.
  useEffect(() => {
    if (!token) {
      setIsLoadingHistory(false);
      return;
    }
    let cancelled = false;
    setIsLoadingHistory(true);
    api.getMentorHistory(token).then((response) => {
      if (cancelled) return;
      if (response.success && response.data?.messages) {
        setMessages(response.data.messages as Message[]);
      }
      setIsLoadingHistory(false);
    }).catch(() => {
      if (!cancelled) setIsLoadingHistory(false);
    });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const parseEnvelope = (content: string): MentorEnvelope | null => {
    try {
      const json = JSON.parse(content);
      const res = MentorEnvelopeSchema.safeParse(json);
      return res.success ? res.data : null;
    } catch {
      return null;
    }
  };

  const sendMessage = async (
    messageText: string,
    options?: {
      choices?: Record<string, string>;
      confirmToken?: string;
    }
  ) => {
    if (!token) return;
    const text = messageText.trim();
    if (!text && !options?.choices && !options?.confirmToken) return;

    if (text) {
      const userMessage: Message = {
        id: Date.now().toString(),
        role: "user",
        content: text,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, userMessage]);
      setInput("");
    }

    setIsLoading(true);

    try {
      const response = await api.sendMentorMessage(text, token, {
        sessionId,
        choices: options?.choices,
        confirmToken: options?.confirmToken,
      });

      if (response.success && response.data && response.data.message) {
        const assistantMessage = response.data.message as Message;
        const cmdData = response.data.commandData as
          | { sessionId?: string; confirmToken?: string; summary?: string }
          | undefined;

        if (cmdData?.sessionId) {
          setSessionId(cmdData.sessionId);
        }

        if (cmdData?.confirmToken) {
          setActiveConfirmTokens((prev) => ({
            ...prev,
            [assistantMessage.id]: cmdData.confirmToken!,
          }));
        }

        setMessages((prev) => [...prev, assistantMessage]);
      } else {
        if (!quotaModal?.handleAiQuotaResponse(response)) {
          toast.error(
            friendlyError(response.error, "Failed to get response from Massive Mentor AI.")
          );
        }
        if (text) {
          // Remove optimistic message if call failed
          setMessages((prev) => prev.slice(0, -1));
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to connect to Massive Mentor AI";
      toast.error(msg);
      if (text) {
        setMessages((prev) => prev.slice(0, -1));
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (input.trim() && !isLoading) {
      sendMessage(input);
    }
  };

  const handleSuggestedPrompt = (prompt: string) => {
    if (!isLoading) {
      sendMessage(prompt);
    }
  };

  const handleChoice = (field: string | undefined, choiceId: string, choiceLabel: string) => {
    if (isLoading) return;
    const key = field || "choice";
    sendMessage(choiceLabel, { choices: { [key]: choiceId } });
  };

  const handleConfirm = (tokenVal: string) => {
    if (isLoading || !tokenVal) return;
    sendMessage("", { confirmToken: tokenVal });
  };

  const formatTime = (dateString: string) => {
    try {
      return new Date(dateString).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return "";
    }
  };

  if (isLoadingHistory) {
    return (
      <div className="flex h-[calc(100dvh-8rem)] md:h-[calc(100dvh-4rem)] flex-col max-w-4xl mx-auto px-3 sm:px-6 py-3 sm:py-4 overflow-x-hidden pb-20 md:pb-4">
        <div className="border-b border-border py-3">
          <div className="flex items-center justify-between">
            <div>
              <Skeleton className="h-5 w-28 mb-1" />
              <Skeleton className="h-3 w-64" />
            </div>
            <Skeleton className="h-4 w-28" />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto py-4 space-y-3 bg-background">
          {[1, 2, 3].map((i) => (
            <div key={i} className={`flex ${i % 2 === 0 ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[70%] rounded-lg px-3.5 py-2.5 ${i % 2 === 0 ? "bg-muted" : "mm-card"}`}>
                <Skeleton className="h-3 w-48 mb-1.5" />
                <Skeleton className="h-3 w-32" />
              </div>
            </div>
          ))}
        </div>

        <div className="border-t border-border p-3 bg-background">
          <div className="flex gap-2">
            <Skeleton className="flex-1 h-9 rounded-lg" />
            <Skeleton className="h-9 w-16 rounded-lg" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-[calc(100dvh-8rem)] md:h-[calc(100dvh-4rem)] flex-col max-w-4xl mx-auto px-3 sm:px-6 py-3 sm:py-4 overflow-x-hidden pb-20 md:pb-4">
      {/* Header */}
      <div className="border-b border-border py-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="mm-page-title flex items-center gap-2">
              <span>AI Mentor</span>
              <span className="text-[10px] font-semibold tracking-wide uppercase px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
                Unified AI
              </span>
            </h1>
            <p className="mm-secondary mt-0.5">
              Conversational advisor and operational command center for Massive Mentor
            </p>
          </div>
          <Link
            href="/dashboard"
            className="mm-secondary hover:text-foreground focus-ring shrink-0 text-xs"
            aria-label="Back to dashboard overview"
          >
            ← Back to Dashboard
          </Link>
        </div>
      </div>

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto py-4 space-y-3 bg-background">
        {messages.length === 0 && !isLoading && (
          <div className="text-center py-8">
            <div className="mx-auto w-10 h-10 bg-primary/10 rounded-lg flex items-center justify-center mb-3">
              <span className="text-lg">🤖</span>
            </div>
            <h3 className="text-base font-semibold mb-1">Welcome to Massive Mentor AI</h3>
            <p className="mm-secondary max-w-md mx-auto mb-5 text-[13px]">
              Ask strategic business questions or execute CRM, ERP, Finance, and Marketing actions directly from this chat.
            </p>

            {/* Suggested Prompts */}
            <div className="max-w-lg mx-auto">
              <p className="mm-secondary mb-2 text-left text-xs font-medium">Try asking or commanding:</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {SUGGESTED_PROMPTS.map((prompt, index) => (
                  <button
                    key={index}
                    onClick={() => handleSuggestedPrompt(prompt)}
                    className="text-left px-3 py-2.5 mm-card hover:bg-muted text-[12px] transition-colors focus-ring"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {messages.map((message, index) => {
          const envelope = message.role === "assistant" ? parseEnvelope(message.content) : null;

          return (
            <div
              key={message.id || index}
              className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[85%] rounded-lg px-3.5 py-2.5 text-[13px] leading-relaxed ${
                  message.role === "user"
                    ? "bg-primary text-primary-foreground font-normal"
                    : "mm-card text-foreground"
                }`}
              >
                {/* User Message */}
                {message.role === "user" && (
                  <div className="whitespace-pre-wrap">{message.content}</div>
                )}

                {/* Assistant Message */}
                {message.role === "assistant" && (
                  <div>
                    {envelope ? (
                      <div className="space-y-2">
                        {/* Summary / Text */}
                        <MarkdownContent content={envelope.summary} />

                        {/* Missing Fields Prompt */}
                        {envelope.missingFields && envelope.missingFields.length > 0 && (
                          <div className="p-2.5 rounded-md border border-amber-500/20 bg-amber-500/5 text-xs text-amber-700 dark:text-amber-400">
                            <span className="font-semibold">Missing information: </span>
                            {envelope.missingFields.join(", ")}
                          </div>
                        )}

                        {/* Interactive Result Cards */}
                        {envelope.cards && envelope.cards.length > 0 && (
                          <div className="space-y-2 pt-1">
                            {envelope.cards.map((card: ResultCard, cIdx: number) => (
                              <div
                                key={cIdx}
                                className="p-3 rounded-lg border border-border bg-muted/30 dark:bg-muted/15 space-y-2 text-xs"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-foreground text-[13px]">
                                    {card.title}
                                  </span>
                                  {card.subtitle && (
                                    <span className="text-[11px] text-muted-foreground">
                                      {card.subtitle}
                                    </span>
                                  )}
                                </div>

                                {card.fields && card.fields.length > 0 && (
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1.5 border-t border-border/40 text-[11px]">
                                    {card.fields.map((field: CardField, fIdx: number) => (
                                      <div key={fIdx} className="flex justify-between gap-2 py-0.5">
                                        <span className="text-muted-foreground">{field.label}:</span>
                                        <span className="font-medium text-foreground text-right truncate">
                                          {field.value}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                )}

                                {card.actions && card.actions.length > 0 && (
                                  <div className="flex flex-wrap gap-1.5 pt-1.5 border-t border-border/40">
                                    {card.actions.map((act: CardAction, aIdx: number) =>
                                      act.href ? (
                                        <Link
                                          key={aIdx}
                                          href={act.href}
                                          className="text-[11px] px-2.5 py-1 rounded border border-border bg-card hover:bg-muted font-medium text-foreground transition-colors"
                                        >
                                          {act.label} →
                                        </Link>
                                      ) : act.command ? (
                                        <button
                                          key={aIdx}
                                          onClick={() => sendMessage(act.command!)}
                                          className="text-[11px] px-2.5 py-1 rounded border border-border bg-card hover:bg-muted font-medium text-foreground transition-colors"
                                        >
                                          {act.label}
                                        </button>
                                      ) : null
                                    )}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Choice Chips */}
                        {envelope.choices && envelope.choices.length > 0 && (
                          <div className="pt-2 space-y-1.5">
                            <p className="text-[11px] font-medium text-muted-foreground">
                              Select an option to proceed:
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {envelope.choices.map((choice: ChoiceOption) => (
                                <button
                                  key={choice.id}
                                  onClick={() =>
                                    handleChoice(choice.field, choice.id, choice.label)
                                  }
                                  disabled={isLoading}
                                  className="px-3 py-1.5 text-xs font-medium rounded-md border border-primary/30 bg-primary/5 hover:bg-primary/10 text-primary transition-colors focus-ring"
                                >
                                  {choice.label}
                                  {choice.sublabel && (
                                    <span className="ml-1 text-[10px] text-muted-foreground">
                                      ({choice.sublabel})
                                    </span>
                                  )}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Confirmation State & Reload Safety */}
                        {envelope.confirmState && (() => {
                          const isExpired = Date.now() > envelope.confirmState.expiresAt;
                          const tokenForMsg = activeConfirmTokens[message.id];

                          if (isExpired) {
                            return (
                              <div className="mt-2 p-2.5 rounded-md border border-destructive/20 bg-destructive/5 text-xs space-y-1">
                                <div className="font-semibold text-destructive flex items-center gap-1.5">
                                  <span>⚠️</span> Confirmation Expired
                                </div>
                                <p className="text-[11px] text-muted-foreground">
                                  For security, confirmations expire after 10 minutes. Please request this action again in chat if you still wish to execute it.
                                </p>
                                <button
                                  disabled
                                  className="mt-1 px-3 py-1 rounded bg-muted text-muted-foreground text-[11px] cursor-not-allowed opacity-60 font-medium"
                                >
                                  Confirmation Expired
                                </button>
                              </div>
                            );
                          }

                          if (tokenForMsg) {
                            return (
                              <div className="mt-2 p-2.5 rounded-md border border-amber-500/20 bg-amber-500/5 text-xs space-y-2">
                                <div className="font-semibold text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                                  <span>⚠️</span> Security Confirmation Required
                                </div>
                                <p className="text-[11px] text-muted-foreground">
                                  This action may modify or delete records. Confirm within 10 minutes to proceed.
                                </p>
                                <div className="flex gap-2">
                                  <button
                                    onClick={() => handleConfirm(tokenForMsg)}
                                    disabled={isLoading}
                                    className="px-3 py-1 rounded bg-red-600 hover:bg-red-700 text-white text-[11px] font-medium transition-colors"
                                  >
                                    Confirm Execution
                                  </button>
                                </div>
                              </div>
                            );
                          }

                          return (
                            <div className="mt-2 p-2 rounded border border-border bg-muted/30 text-[11px] text-muted-foreground">
                              Pending confirmation — type your command again in chat to re-issue confirmation.
                            </div>
                          );
                        })()}
                      </div>
                    ) : (
                      /* Plain text / legacy message fallback */
                      <MarkdownContent content={message.content} />
                    )}
                  </div>
                )}

                <div className="text-[10px] mt-1.5 mm-secondary opacity-70">
                  {formatTime(message.createdAt)}
                </div>
              </div>
            </div>
          );
        })}

        {isLoading && (
          <div className="flex justify-start">
            <div className="mm-card rounded-lg px-3.5 py-2.5">
              <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
                <div className="flex gap-1">
                  <div
                    className="w-1.5 h-1.5 bg-muted-foreground rounded-full animate-bounce"
                    style={{ animationDelay: "0ms" }}
                  />
                  <div
                    className="w-1.5 h-1.5 bg-muted-foreground rounded-full animate-bounce"
                    style={{ animationDelay: "150ms" }}
                  />
                  <div
                    className="w-1.5 h-1.5 bg-muted-foreground rounded-full animate-bounce"
                    style={{ animationDelay: "300ms" }}
                  />
                </div>
                <span>Massive Mentor AI is thinking...</span>
              </div>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input Area */}
      <div className="border-t border-border p-3 bg-background">
        <form onSubmit={handleSubmit} className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask a question or enter a command (e.g., 'Show overdue invoices', 'What needs attention today?')..."
            disabled={isLoading}
            className="mm-input flex-1"
          />
          <button
            type="submit"
            disabled={!input.trim() || isLoading}
            className="mm-btn mm-btn-primary focus-ring"
          >
            Send
          </button>
        </form>
        <p className="text-[10px] text-muted-foreground mt-2 text-center">
          Massive Mentor AI can provide strategic business advice and execute operational commands across CRM, ERP, Finance, and Marketing.
        </p>
      </div>
    </div>
  );
}
