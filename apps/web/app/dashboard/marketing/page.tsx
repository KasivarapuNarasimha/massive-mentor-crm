"use client";

import { useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import { toast } from "sonner";
import { useAiQuotaModalOptional } from "@/lib/ai-quota-modal-context";
import { friendlyError } from "@/lib/user-messages";

interface ReelIdea {
  title: string;
  description: string;
  hook: string;
}

interface AdCopies {
  facebook: string[];
  instagram: string[];
  google: string[];
}

interface MarketingPlanWeek {
  week: number;
  focus: string;
  channels: string[];
  tasks: string[];
  kpis: string[];
}

interface MarketingPlan {
  overview: string;
  weeks: MarketingPlanWeek[];
}

interface MarketingResult {
  reelIdeas: ReelIdea[];
  adCopies: AdCopies;
  hashtags: string[];
  marketingPlan: MarketingPlan;
}

interface HistoryItem {
  id: string;
  businessName: string | null;
  industry: string | null;
  location: string | null;
  targetAudience: string | null;
  goal: string | null;
  reelIdeas: ReelIdea[];
  adCopies: AdCopies;
  hashtags: string[];
  marketingPlan: MarketingPlan;
  createdAt: string;
}

export default function MarketingAIPage() {
  const { token } = useAuth();
  const quotaModal = useAiQuotaModalOptional();

  const [formData, setFormData] = useState({
    businessName: "",
    industry: "",
    location: "",
    targetAudience: "",
    goal: "",
  });

  const [isGenerating, setIsGenerating] = useState(false);
  const [result, setResult] = useState<MarketingResult | null>(null);
  const [usedInputs, setUsedInputs] = useState<{
    businessName?: string;
    industry?: string;
  } | null>(null);

  // History Drawer State
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [historyItems, setHistoryItems] = useState<HistoryItem[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  const handleChange = (field: string, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const loadHistory = async () => {
    if (!token) return;
    setIsLoadingHistory(true);
    setIsHistoryOpen(true);
    try {
      const response = await api.getMarketingHistory(token, 25);
      const payload = response.data;
      const items = payload?.history || payload?.items;
      if (response.success && items) {
        setHistoryItems(items as HistoryItem[]);
      } else {
        toast.error("Failed to load campaign history");
      }
    } catch {
      toast.error("Network error loading campaign history");
    } finally {
      setIsLoadingHistory(false);
    }
  };

  const handleSelectHistoryItem = (item: HistoryItem) => {
    setFormData({
      businessName: item.businessName || "",
      industry: item.industry || "",
      location: item.location || "",
      targetAudience: item.targetAudience || "",
      goal: item.goal || "",
    });
    setUsedInputs({
      businessName: item.businessName || undefined,
      industry: item.industry || undefined,
    });
    setResult({
      reelIdeas: item.reelIdeas || [],
      adCopies: item.adCopies || { facebook: [], instagram: [], google: [] },
      hashtags: item.hashtags || [],
      marketingPlan: item.marketingPlan || { overview: "", weeks: [] },
    });
    setIsHistoryOpen(false);
    toast.success(`Loaded campaign: ${item.businessName || "Marketing Package"}`);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!token) return;

    const { businessName, industry, targetAudience, goal } = formData;

    if (!businessName || !industry || !targetAudience || !goal) {
      toast.error("Please fill in Business Name, Industry, Target Audience, and Business Goal.");
      return;
    }

    setIsGenerating(true);

    const response = await api.generateMarketing(formData, token);

    if (response.success && response.data?.result) {
      setResult(response.data.result as MarketingResult);
      setUsedInputs(response.data.inputs);
      toast.success("Marketing content generated and saved successfully!");
    } else if (!quotaModal?.handleAiQuotaResponse(response)) {
      toast.error(
        friendlyError(response.error, "Failed to generate marketing content. Please try again.")
      );
    }

    setIsGenerating(false);
  };

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast.success(`${label} copied to clipboard`);
  };

  const copyAllHashtags = () => {
    if (!result) return;
    const text = result.hashtags.join(" ");
    copyToClipboard(text, "All hashtags");
  };

  return (
    <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 py-4 sm:py-5 lg:py-6 overflow-x-hidden pb-20 md:pb-6 relative">
      {/* Header */}
      <div className="flex items-center justify-between mb-4 gap-3">
        <div>
          <h1 className="mm-page-title flex items-center gap-2">
            <span>Marketing AI</span>
            <span className="text-[10px] font-semibold tracking-wide uppercase px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
              Growth Engine
            </span>
          </h1>
          <p className="mm-secondary mt-1">
            Generate and persist targeted marketing campaigns, reel ideas, and ad copies powered by AI
          </p>
        </div>
        <button
          onClick={loadHistory}
          className="mm-btn mm-btn-secondary text-xs flex items-center gap-1.5 shrink-0"
        >
          <span>📜</span>
          <span>Campaign History</span>
        </button>
      </div>

      {/* History Slide-over Drawer */}
      {isHistoryOpen && (
        <div className="fixed inset-0 z-50 overflow-hidden bg-background/80 backdrop-blur-sm animate-in fade-in">
          <div className="absolute inset-0 bg-black/40" onClick={() => setIsHistoryOpen(false)} />
          <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
            <div className="w-screen max-w-md bg-background border-l border-border p-6 shadow-xl flex flex-col space-y-4">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
                  <span>📜</span> Workspace Campaign History
                </h3>
                <button
                  onClick={() => setIsHistoryOpen(false)}
                  className="text-muted-foreground hover:text-foreground text-sm p-1"
                >
                  ✕
                </button>
              </div>

              <div className="flex-1 overflow-y-auto space-y-3">
                {isLoadingHistory ? (
                  <div className="text-center py-10 text-muted-foreground text-xs animate-pulse">
                    Loading workspace campaign history...
                  </div>
                ) : historyItems.length === 0 ? (
                  <div className="text-center py-10 text-muted-foreground text-xs space-y-2">
                    <p className="text-lg">📂</p>
                    <p>No saved marketing campaigns found in this workspace yet.</p>
                  </div>
                ) : (
                  historyItems.map((item) => (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-lg border border-border bg-card hover:bg-muted/40 transition-colors space-y-2 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-semibold text-foreground text-[13px]">
                            {item.businessName || "Unnamed Business"}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {item.industry || "General"} • {new Date(item.createdAt).toLocaleDateString()}
                          </div>
                        </div>
                        <button
                          onClick={() => handleSelectHistoryItem(item)}
                          className="px-2.5 py-1 rounded bg-primary text-primary-foreground font-medium text-[11px] shrink-0 hover:opacity-90 transition-opacity"
                        >
                          Load Plan
                        </button>
                      </div>

                      {item.goal && (
                        <p className="text-[11px] text-muted-foreground line-clamp-2">
                          <span className="font-medium text-foreground">Goal: </span>
                          {item.goal}
                        </p>
                      )}

                      <div className="flex items-center gap-2 text-[10px] text-muted-foreground pt-1 border-t border-border/40">
                        <span>{item.reelIdeas?.length || 0} Reel Ideas</span>
                        <span>•</span>
                        <span>{item.hashtags?.length || 0} Hashtags</span>
                        <span>•</span>
                        <span>4-Week Plan</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Brief Form */}
      <div className="mm-card p-4 sm:p-5 mb-4">
        <h2 className="text-sm font-semibold mb-3">Marketing Brief</h2>

        <form onSubmit={handleGenerate} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="mm-label">Business Name *</label>
              <input
                type="text"
                value={formData.businessName}
                onChange={(e) => handleChange("businessName", e.target.value)}
                placeholder="Acme Coffee Co."
                className="mm-input"
                required
              />
            </div>

            <div>
              <label className="mm-label">Industry *</label>
              <input
                type="text"
                value={formData.industry}
                onChange={(e) => handleChange("industry", e.target.value)}
                placeholder="Coffee / Food & Beverage"
                className="mm-input"
                required
              />
            </div>

            <div>
              <label className="mm-label">Location</label>
              <input
                type="text"
                value={formData.location}
                onChange={(e) => handleChange("location", e.target.value)}
                placeholder="San Francisco, CA"
                className="mm-input"
              />
            </div>

            <div>
              <label className="mm-label">Target Audience *</label>
              <input
                type="text"
                value={formData.targetAudience}
                onChange={(e) => handleChange("targetAudience", e.target.value)}
                placeholder="Young professionals aged 25-35 who value quality coffee"
                className="mm-input"
                required
              />
            </div>
          </div>

          <div>
            <label className="mm-label">Business Goal *</label>
            <textarea
              value={formData.goal}
              onChange={(e) => handleChange("goal", e.target.value)}
              placeholder="Increase brand awareness and drive more foot traffic to our new location"
              rows={3}
              className="mm-input resize-y"
              required
            />
          </div>

          <div className="pt-1">
            <button
              type="submit"
              disabled={isGenerating}
              className={`mm-btn mm-btn-primary w-full sm:w-auto focus-ring ${isGenerating ? "mm-btn-loading" : ""}`}
            >
              {isGenerating ? "Generating Marketing Content..." : "Generate Marketing Content"}
            </button>
            <p className="mm-secondary mt-2">
              All generated marketing packages are automatically persisted to your workspace history and can also be referenced directly by AI Mentor.
            </p>
          </div>
        </form>
      </div>

      {isGenerating && (
        <div className="space-y-3 animate-pulse">
          <div className="h-6 bg-muted rounded w-40" />
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="mm-card p-4 h-36" />
          ))}
        </div>
      )}

      {result && !isGenerating && (
        <div className="space-y-5">
          {usedInputs && (
            <div className="mm-secondary">
              Generated for: <span className="text-foreground font-medium">{usedInputs.businessName}</span> • {usedInputs.industry}
            </div>
          )}

          <section>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold tracking-tight">Reel Ideas</h2>
              <span className="mm-badge">{result.reelIdeas.length} ideas</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {result.reelIdeas.map((idea, index) => (
                <div key={index} className="mm-card p-3.5">
                  <div className="text-[13px] font-semibold text-foreground mb-1.5">{idea.title}</div>
                  <p className="mm-secondary mb-2">{idea.description}</p>
                  <div className="text-xs font-mono bg-muted px-2.5 py-1.5 rounded border border-border text-foreground">
                    Hook: {idea.hook}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section>
            <h2 className="text-sm font-semibold tracking-tight mb-3">Ad Copies</h2>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-2.5">
              {(["facebook", "instagram", "google"] as const).map((platform) => (
                <div key={platform} className="mm-card p-3.5">
                  <div className="flex items-center justify-between mb-3">
                    <div className="text-[13px] font-semibold capitalize">{platform} Ads</div>
                    <button
                      onClick={() => copyToClipboard(result.adCopies[platform].join("\n\n"), `${platform} ad copies`)}
                      className="mm-btn mm-btn-ghost h-8 min-h-8 px-2 text-xs"
                    >
                      Copy All
                    </button>
                  </div>
                  <div className="space-y-2 text-[13px]">
                    {result.adCopies[platform].map((copy, idx) => (
                      <div key={idx} className="bg-muted border border-border p-2.5 rounded-md text-muted-foreground leading-relaxed">
                        {copy}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold tracking-tight">Hashtags</h2>
              <button
                onClick={copyAllHashtags}
                className="mm-btn mm-btn-ghost h-8 min-h-8 px-2.5 text-xs"
              >
                Copy All
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {result.hashtags.map((tag, index) => (
                <button
                  key={index}
                  onClick={() => copyToClipboard(tag, "Hashtag")}
                  className="mm-badge hover:border-border"
                >
                  {tag}
                </button>
              ))}
            </div>
          </section>

          <section>
            <h2 className="text-sm font-semibold tracking-tight mb-3">30-Day Marketing Plan</h2>

            <div className="mm-card p-4 mb-3">
              <div className="mm-secondary mb-1.5 uppercase tracking-wide">Strategy overview</div>
              <p className="text-[13px] text-foreground leading-relaxed">{result.marketingPlan.overview}</p>
            </div>

            <div className="space-y-2.5">
              {result.marketingPlan.weeks.map((week) => (
                <div key={week.week} className="mm-card p-4">
                  <div className="flex items-center gap-2.5 mb-3">
                    <span className="mm-badge mm-badge-primary font-mono">WEEK {week.week}</span>
                    <div className="text-[13px] font-semibold">{week.focus}</div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-[13px]">
                    <div>
                      <div className="mm-secondary uppercase tracking-wide mb-1.5">Channels</div>
                      <div className="flex flex-wrap gap-1">
                        {week.channels.map((ch, i) => (
                          <span key={i} className="mm-badge">{ch}</span>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="mm-secondary uppercase tracking-wide mb-1.5">Key tasks</div>
                      <ul className="space-y-1 text-muted-foreground">
                        {week.tasks.map((task, i) => (
                          <li key={i} className="flex gap-2">• {task}</li>
                        ))}
                      </ul>
                    </div>

                    <div>
                      <div className="mm-secondary uppercase tracking-wide mb-1.5">KPIs</div>
                      <ul className="space-y-1 text-muted-foreground">
                        {week.kpis.map((kpi, i) => (
                          <li key={i}>→ {kpi}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <div className="text-center pt-2">
            <button
              onClick={() => {
                setResult(null);
                setUsedInputs(null);
              }}
              className="mm-btn mm-btn-ghost text-xs underline"
            >
              Generate new content
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
