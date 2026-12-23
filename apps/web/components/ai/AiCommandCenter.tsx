"use client";

import { useCallback, useState, useRef, useEffect } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import { toast } from "sonner";
import { friendlyError } from "@/lib/user-messages";
import { useAiQuotaModalOptional } from "@/lib/ai-quota-modal-context";

type Choice = { id: string; label: string; sublabel?: string; field?: string };
type CardAction = { label: string; href?: string; command?: string; confirmToken?: string };
type ResultCard = {
  title: string;
  subtitle?: string;
  fields?: Array<{ label: string; value: string }>;
  actions?: CardAction[];
};

type CommandData = {
  status: string;
  summary: string;
  steps?: unknown[];
  cards?: ResultCard[];
  confirmToken?: string;
  choices?: Choice[];
  missingFields?: string[];
  sessionId: string;
};

const QUICK_COMMANDS = [
  "What needs attention today?",
  "Show priority leads",
  "Show overdue invoices",
  "Show low-stock products",
  "Create a follow-up for my newest lead tomorrow at 10 AM",
];

export function AiCommandCenter() {
  const { token } = useAuth();
  const quotaModal = useAiQuotaModalOptional();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [sessionId, setSessionId] = useState<string | undefined>();
  const [result, setResult] = useState<CommandData | null>(null);

  // Multilingual & ElevenLabs Voice States
  const [selectedLanguage, setSelectedLanguage] = useState<string>("auto");
  const [voiceProvider, setVoiceProvider] = useState<string>("elevenlabs");
  const [isRecording, setIsRecording] = useState(false);
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [lastAudioUrl, setLastAudioUrl] = useState<string | null>(null);
  const [audioPlaying, setAudioPlaying] = useState(false);

  useEffect(() => {
    if (token) {
      const client = api as unknown as {
        getVoiceConfig?: (t: string) => Promise<{ success?: boolean; data?: { provider?: string } }>;
      };
      if (typeof client.getVoiceConfig === "function") {
        client.getVoiceConfig(token).then((res) => {
          if (res?.success && res.data?.provider) {
            setVoiceProvider(res.data.provider);
          }
        }).catch(() => {});
      }
    }
  }, [token]);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioElementRef = useRef<HTMLAudioElement | null>(null);

  const playVoiceResponse = useCallback(
    async (text: string, lang?: string) => {
      if (!token || !text) return;
      setIsSynthesizing(true);
      try {
        const targetLang = lang || (selectedLanguage === "auto" ? "en" : selectedLanguage);
        const client = api as unknown as {
          synthesizeVoice?: (
            payload: { text: string; language: string; format: string },
            t: string
          ) => Promise<{
            success: boolean;
            data?: { audioBase64?: string; contentType?: string; language: string };
          }>;
        };
        const res = typeof client.synthesizeVoice === "function"
          ? await client.synthesizeVoice({ text, language: targetLang, format: "json" }, token)
          : { success: false };
        if (res.success && res.data?.audioBase64) {
          const byteCharacters = atob(res.data.audioBase64);
          const byteNumbers = new Array(byteCharacters.length);
          for (let i = 0; i < byteCharacters.length; i++) {
            byteNumbers[i] = byteCharacters.charCodeAt(i);
          }
          const byteArray = new Uint8Array(byteNumbers);
          const blob = new Blob([byteArray], { type: res.data.contentType || "audio/mpeg" });
          const url = URL.createObjectURL(blob);
          setLastAudioUrl(url);

          if (audioElementRef.current) {
            audioElementRef.current.src = url;
            audioElementRef.current.play().catch((playErr) => {
              console.warn("[Voice] Playback error handled:", playErr);
              setAudioPlaying(false);
            });
            setAudioPlaying(true);
          }
          if (voiceProvider === "mock") {
            toast.message("Mock voice preview (safe local mode — silent audio fixture)");
          } else {
            toast.success(`Voice synthesized in ${res.data.language.toUpperCase()} (Monika Sogam)`);
          }
        } else {
          toast.error("Voice synthesis returned no audio data");
        }
      } catch (err: unknown) {
        toast.error((err as Error)?.message || "Voice synthesis failed");
      } finally {
        setIsSynthesizing(false);
      }
    },
    [token, selectedLanguage]
  );

  const startRecording = useCallback(async () => {
    if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      toast.error("Microphone access is not supported in this browser");
      return;
    }
    audioChunksRef.current = [];
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          audioChunksRef.current.push(e.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        const audioBlob = new Blob(audioChunksRef.current, { type: recorder.mimeType || "audio/webm" });
        if (audioBlob.size === 0) return;

        // Convert blob to base64
        const reader = new FileReader();
        reader.onloadend = async () => {
          const base64Data = (reader.result as string).split(",")[1];
          if (!base64Data || !token) return;

          setBusy(true);
          try {
            toast.message("Transcribing with ElevenLabs Scribe...");
            const client = api as unknown as {
              processVoiceInteraction?: (
                payload: {
                  audioBase64: string;
                  mimeType: string;
                  preferredLanguage?: string;
                  returnAudio: boolean;
                },
                t: string
              ) => Promise<{
                success: boolean;
                error?: string;
                data?: {
                  transcript?: string;
                  responseText: string;
                  audioBase64?: string;
                  audioContentType?: string;
                  language: string;
                };
              }>;
            };
            const res = typeof client.processVoiceInteraction === "function"
              ? await client.processVoiceInteraction(
                  {
                    audioBase64: base64Data,
                    mimeType: audioBlob.type || "audio/webm",
                    preferredLanguage: selectedLanguage === "auto" ? undefined : selectedLanguage,
                    returnAudio: true,
                  },
                  token
                )
              : { success: false };

            if (res.success && res.data) {
              const data = res.data;
              if (data.transcript) {
                setMessage(data.transcript);
              }
              setResult({
                status: "completed",
                summary: data.responseText,
                sessionId: sessionId || "",
              });

              if (data.audioBase64) {
                const byteChars = atob(data.audioBase64);
                const bytes = new Uint8Array(byteChars.length);
                for (let i = 0; i < byteChars.length; i++) {
                  bytes[i] = byteChars.charCodeAt(i);
                }
                const resBlob = new Blob([bytes], { type: data.audioContentType || "audio/mpeg" });
                const audioUrl = URL.createObjectURL(resBlob);
                setLastAudioUrl(audioUrl);
                if (audioElementRef.current) {
                  audioElementRef.current.src = audioUrl;
                  audioElementRef.current.play().catch((playErr) => {
                    console.warn("[Voice] Playback error handled:", playErr);
                    setAudioPlaying(false);
                  });
                  setAudioPlaying(true);
                }
              }
              toast.success(`Understood in ${data.language.toUpperCase()}`);
            } else {
              toast.error(res.error || "Voice interaction failed");
            }
          } catch (err: unknown) {
            toast.error((err as Error)?.message || "Voice interaction error");
          } finally {
            setBusy(false);
          }
        };
        reader.readAsDataURL(audioBlob);
      };

      recorder.start();
      setIsRecording(true);
      toast.message("Listening... Speak now");
    } catch (err: unknown) {
      toast.error("Microphone permission denied or not available");
      setIsRecording(false);
    }
  }, [token, selectedLanguage, sessionId]);

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  }, [isRecording]);

  const run = useCallback(
    async (text: string, choices?: Record<string, string>) => {
      if (!token) return;
      const trimmed = text.trim();
      if (!trimmed && !choices) return;
      setBusy(true);
      try {
        const res = await api.runAiCommand(
          { message: trimmed || "(selection)", sessionId, choices },
          token
        );
        if (!res.success || !res.data) {
          if (quotaModal?.handleAiQuotaResponse(res)) {
            setResult({
              status: "failed",
              summary: typeof res.error === "string" ? res.error : "Massive Mentor AI usage limit reached",
              sessionId: sessionId || "",
            });
            setBusy(false);
            return;
          }
          const errMsg = friendlyError(
            typeof res.error === "string" ? res.error : undefined,
            "Massive Mentor AI could not complete that command. Please try again."
          );
          toast.error(errMsg);
          setResult({
            status: "failed",
            summary: errMsg,
            sessionId: sessionId || "",
          });
          setBusy(false);
          return;
        }
        const data = res.data as CommandData;
        const summary = friendlyError(data.summary, data.summary);
        const normalized = { ...data, summary };
        setResult(normalized);
        if (data.sessionId) setSessionId(data.sessionId);
        if (data.status === "completed") toast.success(summary);
        else if (data.status === "partial") toast.message(summary);
        else if (data.status === "failed" || data.status === "unsupported") {
          toast.error(summary);
        }
      } catch (e) {
        toast.error(
          friendlyError(e instanceof Error ? e.message : undefined, "Massive Mentor AI could not complete that command.")
        );
      }
      setBusy(false);
    },
    [token, sessionId, quotaModal]
  );

  const confirm = useCallback(
    async (confirmToken: string) => {
      if (!token || !confirmToken) return;
      setBusy(true);
      try {
        const res = await api.confirmAiCommand({ confirmToken, sessionId }, token);
        if (!res.success || !res.data) {
          toast.error(friendlyError(res.error, "Confirmation failed."));
        } else {
          const data = res.data as CommandData;
          setResult(data);
          toast.success(data.summary);
        }
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Confirmation failed");
      }
      setBusy(false);
    },
    [token, sessionId]
  );

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void run(message);
    setMessage("");
  };

  return (
    <section
      aria-labelledby="mm-ai-command-heading"
      className="mm-card rounded-lg border border-border bg-card p-4 sm:p-5 shadow-sm"
    >
      <audio
        ref={audioElementRef}
        className="hidden"
        onEnded={() => setAudioPlaying(false)}
        onError={() => {
          setAudioPlaying(false);
          toast.message("Voice preview ended (mock mode).");
        }}
      />

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-3.5">
        <div className="flex items-center gap-2.5">
          <span
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] bg-blue-50 dark:bg-blue-950/40 border border-blue-200/70 dark:border-blue-800/60 text-blue-600 dark:text-blue-400 shadow-sm"
            aria-hidden
          >
            <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
          </span>
          <div className="min-w-0">
            <h2 id="mm-ai-command-heading" className="text-sm font-semibold tracking-tight text-foreground flex items-center gap-2">
              Massive Mentor AI
              <span className="text-[10px] font-medium font-mono px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200/70 dark:border-emerald-800/60 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                ElevenLabs Voice Ready
              </span>
            </h2>
            <p className="text-[12px] text-muted-foreground mt-0.5">
              Natural-language CRM &amp; ERP commands with multilingual speech synthesis
            </p>
          </div>
        </div>

        {/* Multilingual Selector */}
        <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
          <label htmlFor="mm-ai-language" className="sr-only">Language</label>
          <select
            id="mm-ai-language"
            value={selectedLanguage}
            onChange={(e) => setSelectedLanguage(e.target.value)}
            disabled={busy || isRecording}
            className="h-7 rounded-md border border-zinc-200 dark:border-zinc-700/80 bg-zinc-50 dark:bg-zinc-800/80 px-2 text-[11px] font-medium text-foreground focus-ring"
          >
            <option value="auto">🌐 Auto Detect</option>
            <option value="en">English</option>
            <option value="hi">हिन्दी (Hindi)</option>
            <option value="te">తెలుగు (Telugu)</option>
          </select>
        </div>
      </div>

      <form onSubmit={onSubmit} className="relative">
        <label className="sr-only" htmlFor="mm-ai-command-input">
          Command Massive Mentor
        </label>
        <div
          className={`flex items-center gap-2 rounded-lg border bg-zinc-50/60 dark:bg-zinc-900/40 p-1.5 transition-all ${
            isRecording
              ? "border-red-500/60 bg-red-50/20 dark:bg-red-950/20"
              : "border-zinc-200 dark:border-zinc-800 focus-within:border-primary focus-within:bg-card focus-within:ring-2 focus-within:ring-primary/10"
          }`}
        >
          <svg className="w-4 h-4 ml-2 text-muted-foreground shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            id="mm-ai-command-input"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder={isRecording ? "Listening to your voice..." : "Ask, search or command Massive Mentor… (e.g. plot availability, overdue invoices)"}
            disabled={busy || isRecording}
            className="flex-1 bg-transparent px-2 py-1 text-[13px] text-foreground placeholder:text-muted-foreground focus:outline-none"
          />

          {/* Microphone Voice Button */}
          <button
            type="button"
            onClick={isRecording ? stopRecording : startRecording}
            disabled={busy}
            title={isRecording ? "Click to stop recording" : "Speak to Massive Mentor (ElevenLabs Scribe STT)"}
            className={`h-7 px-2.5 rounded-md border text-[11px] font-medium flex items-center gap-1.5 transition touch-manipulation shrink-0 ${
              isRecording
                ? "bg-red-600 text-white border-red-700 animate-pulse font-semibold"
                : "bg-card hover:bg-muted text-foreground border-border shadow-xs"
            }`}
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
            </svg>
            {isRecording ? "Stop" : "Speak"}
          </button>

          <button
            type="submit"
            disabled={busy || isRecording || !message.trim()}
            className="h-7 px-3.5 rounded-md bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-[11px] font-semibold disabled:opacity-40 transition-all hover:bg-zinc-800 dark:hover:bg-white shadow-xs shrink-0"
          >
            {busy ? "Working…" : "Run ↵"}
          </button>
        </div>
      </form>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <span className="text-[10px] uppercase font-semibold text-zinc-400 dark:text-zinc-500 mr-1 tracking-wider">
          Suggestions:
        </span>
        {QUICK_COMMANDS.map((q) => (
          <button
            key={q}
            type="button"
            disabled={busy}
            onClick={() => void run(q)}
            className="text-[11px] font-medium px-2.5 py-1 rounded-md border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-800/40 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300 transition-colors disabled:opacity-50"
          >
            {q}
          </button>
        ))}
      </div>

      {result && (
        <div className="mt-4 space-y-3">
          <div
            className={`rounded-xl border px-4 py-3 text-sm ${
              result.status === "completed"
                ? "border-emerald-500/30 bg-emerald-500/10"
                : result.status === "partial" || result.status === "needs_confirmation"
                  ? "border-amber-500/30 bg-amber-500/10"
                  : result.status === "failed" || result.status === "unsupported"
                    ? "border-red-500/30 bg-red-500/10"
                    : "border-border bg-background/60"
            }`}
          >
            <div className="font-medium whitespace-pre-line">{result.summary}</div>
            {result.missingFields?.length ? (
              <p className="text-xs text-muted-foreground mt-1">
                Still needed: {result.missingFields.join(", ")}
              </p>
            ) : null}

            {/* ElevenLabs Monika Sogam Voice Playback */}
            <div className="mt-2.5 pt-2 border-t border-border/40 flex items-center justify-between text-xs">
              <span className="text-muted-foreground flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                {voiceProvider === "mock"
                  ? "Monika Sogam Voice (Mock Mode · Silent Preview)"
                  : "Monika Sogam Voice (ElevenLabs eleven_v4_turbo)"}
              </span>
              <button
                type="button"
                disabled={busy || isSynthesizing}
                onClick={() => {
                  if (audioPlaying && audioElementRef.current) {
                    audioElementRef.current.pause();
                    setAudioPlaying(false);
                  } else if (lastAudioUrl && audioElementRef.current) {
                    audioElementRef.current.play().catch((playErr) => {
                      console.warn("[Voice] Playback error handled:", playErr);
                      setAudioPlaying(false);
                    });
                    setAudioPlaying(true);
                  } else {
                    void playVoiceResponse(result.summary);
                  }
                }}
                className="px-2.5 py-1 rounded-md bg-accent hover:bg-accent/80 text-foreground font-medium flex items-center gap-1 transition"
              >
                {isSynthesizing ? (
                  "Synthesizing…"
                ) : audioPlaying ? (
                  <>⏸ Pause</>
                ) : (
                  <>🔊 Listen</>
                )}
              </button>
            </div>
          </div>

          {result.status === "needs_choice" && result.choices?.length ? (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">Select one:</p>
              {result.choices.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  disabled={busy}
                  onClick={() => void run("(selection)", { [c.field || "contact"]: c.id })}
                  className="w-full text-left rounded-xl border border-border bg-card px-3 py-2.5 hover:bg-white/10"
                >
                  <div className="text-sm font-medium">{c.label}</div>
                  {c.sublabel ? (
                    <div className="text-[11px] text-muted-foreground">{c.sublabel}</div>
                  ) : null}
                </button>
              ))}
            </div>
          ) : null}

          {result.status === "needs_confirmation" && result.confirmToken ? (
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setResult(null)}
                className="min-h-10 px-4 rounded-xl bg-white/10 border border-border"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void confirm(result.confirmToken!)}
                className="min-h-10 px-4 rounded-xl bg-red-600/90 text-white font-medium"
              >
                Confirm
              </button>
            </div>
          ) : null}

          {(result.cards || []).map((card, idx) => (
            <div key={idx} className="rounded-xl border border-border bg-card/80 p-4">
              <div className="font-semibold text-sm">{card.title}</div>
              {card.subtitle ? (
                <p className="text-xs text-muted-foreground mt-0.5">{card.subtitle}</p>
              ) : null}
              {card.fields?.length ? (
                <dl className="mt-2 grid gap-1 text-xs">
                  {card.fields.map((f, i) => (
                    <div key={i} className="flex gap-2">
                      <dt className="text-muted-foreground shrink-0">{f.label}:</dt>
                      <dd className="text-foreground break-words">{f.value}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
              {card.actions?.length ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {card.actions.map((a, i) =>
                    a.href ? (
                      <Link
                        key={i}
                        href={a.href}
                        className="text-xs px-3 py-1.5 rounded-lg bg-primary/15 text-primary border border-primary/25"
                      >
                        {a.label}
                      </Link>
                    ) : a.confirmToken ? (
                      <button
                        key={i}
                        type="button"
                        disabled={busy}
                        onClick={() => void confirm(a.confirmToken!)}
                        className="text-xs px-3 py-1.5 rounded-lg bg-red-500/15 text-red-300 border border-red-500/30"
                      >
                        {a.label}
                      </button>
                    ) : a.command ? (
                      <button
                        key={i}
                        type="button"
                        disabled={busy}
                        onClick={() => void run(a.command!)}
                        className="text-xs px-3 py-1.5 rounded-lg bg-white/10 border border-border"
                      >
                        {a.label}
                      </button>
                    ) : null
                  )}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
