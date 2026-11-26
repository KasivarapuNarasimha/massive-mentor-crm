"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import React, { useState, useEffect, useCallback } from "react";
import { PageHeader, PageShell } from "@/components/ui/PageShell";
import { api } from "@/lib/api";

type TabKey = "overview" | "keys" | "webhooks" | "usage";

interface ApiKeyItem {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  status: string;
  ipRestrictions: string[];
  expiresAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
}

interface WebhookItem {
  id: string;
  url: string;
  secret: string;
  events: string[];
  isActive: boolean;
  failureCount: number;
  description: string | null;
  createdAt: string;
}

interface DeliveryItem {
  id: string;
  endpointId: string;
  event: string;
  statusCode: number | null;
  durationMs: number;
  status: string;
  error: string | null;
  createdAt: string;
}

interface UsageSummary {
  totalRequests: number;
  successRequests: number;
  errorRequests: number;
  successRate: number;
  totalTokens: number;
  avgDurationMs: number;
  automationExecutions: number;
}

const AVAILABLE_SCOPES = [
  { key: "ai.lead.score", label: "AI Lead Scoring", desc: "Predictive lead score, purchase intent, and tactical next steps" },
  { key: "ai.generate", label: "AI Sales Content", desc: "Generate emails, WhatsApp pitches, proposals, and call scripts" },
  { key: "ai.lead.qualify", label: "AI Lead Qualification", desc: "BANT/MEDDIC deal qualification and objection analysis" },
  { key: "automation.trigger", label: "Trigger Automations", desc: "External triggers for internal workflows and CRM actions" },
  { key: "automation.read", label: "Read Automations", desc: "Query execution status and step results" },
  { key: "webhook.manage", label: "Manage Webhooks", desc: "Configure event destinations and subscribe to events" },
  { key: "usage.read", label: "Read Usage", desc: "Query API metrics and token consumption" },
];

const AVAILABLE_WEBHOOK_EVENTS = [
  { key: "lead.created", label: "lead.created", desc: "Triggered whenever a new lead is ingested or created" },
  { key: "lead.updated", label: "lead.updated", desc: "Triggered when lead status, value, or owner changes" },
  { key: "ai.lead.scored", label: "ai.lead.scored", desc: "Emitted when AI completes predictive lead evaluation" },
  { key: "ai.lead.qualified", label: "ai.lead.qualified", desc: "Emitted when AI completes BANT qualification" },
  { key: "automation.started", label: "automation.started", desc: "Workflow execution initiated" },
  { key: "automation.completed", label: "automation.completed", desc: "Workflow execution completed successfully" },
  { key: "automation.failed", label: "automation.failed", desc: "Workflow execution encountered an error" },
];

export default function DeveloperSettingsPage() {
  const [activeTab, setActiveTab] = useState<TabKey>("overview");

  // State for API Keys
  const [keys, setKeys] = useState<ApiKeyItem[]>([]);
  const [loadingKeys, setLoadingKeys] = useState(false);
  const [showCreateKeyModal, setShowCreateKeyModal] = useState(false);
  const [keyName, setKeyName] = useState("");
  const [selectedScopes, setSelectedScopes] = useState<string[]>([
    "ai.lead.score",
    "ai.generate",
    "ai.lead.qualify",
    "automation.trigger",
  ]);
  const [createdRawKey, setCreatedRawKey] = useState<string | null>(null);
  const [keyCopied, setKeyCopied] = useState(false);

  // State for Webhooks
  const [webhooks, setWebhooks] = useState<WebhookItem[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryItem[]>([]);
  const [loadingWebhooks, setLoadingWebhooks] = useState(false);
  const [showCreateWebhookModal, setShowCreateWebhookModal] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState("");
  const [webhookDesc, setWebhookDesc] = useState("");
  const [selectedEvents, setSelectedEvents] = useState<string[]>(["lead.created", "ai.lead.scored"]);
  const [pingResult, setPingResult] = useState<any | null>(null);
  const [pingingId, setPingingId] = useState<string | null>(null);

  // State for Usage & Metrics
  const [usageSummary, setUsageSummary] = useState<UsageSummary | null>(null);
  const [usagePlan, setUsagePlan] = useState<string>("professional");
  const [recentLogs, setRecentLogs] = useState<any[]>([]);
  const [loadingUsage, setLoadingUsage] = useState(false);

  // State for Playground
  const [selectedEndpoint, setSelectedEndpoint] = useState<string>("/v1/ai/lead-score");
  const [playgroundPayload, setPlaygroundPayload] = useState<string>(
    JSON.stringify(
      {
        name: "Vikram Malhotra",
        company: "Malhotra Enterprises",
        email: "vikram@malhotra.example",
        phone: "+919876543210",
        industry: "Manufacturing",
        value: 250000,
        source: "Website Demo Request",
        notes: "Evaluating CRM migration. Needs 40 user seats by next month.",
      },
      null,
      2
    )
  );
  const [playgroundLoading, setPlaygroundLoading] = useState(false);
  const [playgroundResponse, setPlaygroundResponse] = useState<any | null>(null);
  const [playgroundLatency, setPlaygroundLatency] = useState<number | null>(null);

  // Code snippet language
  const [snippetLang, setSnippetLang] = useState<"curl" | "node" | "python" | "php">("curl");

  // Fetch API Keys
  const loadKeys = useCallback(async () => {
    setLoadingKeys(true);
    try {
      const res = (await api.get("/developer/keys")) as any;
      if (res && res.keys) {
        setKeys(res.keys);
      }
    } catch (e) {
      console.error("Failed to load API keys", e);
    } finally {
      setLoadingKeys(false);
    }
  }, []);

  // Fetch Webhooks
  const loadWebhooks = useCallback(async () => {
    setLoadingWebhooks(true);
    try {
      const res = (await api.get("/developer/webhooks")) as any;
      if (res && res.endpoints) {
        setWebhooks(res.endpoints);
      }
      const delRes = (await api.get("/developer/webhooks/deliveries")) as any;
      if (delRes && delRes.deliveries) {
        setDeliveries(delRes.deliveries);
      }
    } catch (e) {
      console.error("Failed to load webhooks", e);
    } finally {
      setLoadingWebhooks(false);
    }
  }, []);

  // Fetch Usage
  const loadUsage = useCallback(async () => {
    setLoadingUsage(true);
    try {
      const res = (await api.get("/developer/usage")) as any;
      if (res && res.summary24h) {
        setUsageSummary(res.summary24h);
        setUsagePlan(res.plan || "professional");
        setRecentLogs(res.recentLogs || []);
      }
    } catch (e) {
      console.error("Failed to load usage metrics", e);
    } finally {
      setLoadingUsage(false);
    }
  }, []);

  useEffect(() => {
    loadKeys();
    loadWebhooks();
    loadUsage();
  }, [loadKeys, loadWebhooks, loadUsage]);

  // Create API Key action
  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyName.trim()) return;

    try {
      const res = (await api.post("/developer/keys", {
        name: keyName.trim(),
        scopes: selectedScopes,
      })) as any;

      if (res && res.rawKey) {
        setCreatedRawKey(res.rawKey);
        setKeyName("");
        loadKeys();
      }
    } catch (err: any) {
      alert(`Failed to create API key: ${err?.message || "Error"}`);
    }
  };

  // Revoke API Key
  const handleRevokeKey = async (id: string) => {
    if (!confirm("Are you sure you want to revoke this API key? External applications using it will immediately stop working.")) {
      return;
    }
    try {
      await api.delete(`/developer/keys/${id}`);
      loadKeys();
    } catch (err: any) {
      alert(`Failed to revoke key: ${err?.message || "Error"}`);
    }
  };

  // Rotate API Key
  const handleRotateKey = async (id: string) => {
    if (!confirm("Rotate this API key? A new token will be generated immediately and the old token will stop working.")) {
      return;
    }
    try {
      const res = (await api.post(`/developer/keys/${id}/rotate`, {})) as any;
      if (res && res.rawKey) {
        setCreatedRawKey(res.rawKey);
        loadKeys();
      }
    } catch (err: any) {
      alert(`Failed to rotate key: ${err?.message || "Error"}`);
    }
  };

  // Create Webhook action
  const handleCreateWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!webhookUrl.trim()) return;

    try {
      await api.post("/developer/webhooks", {
        url: webhookUrl.trim(),
        events: selectedEvents,
        description: webhookDesc.trim(),
      });
      setShowCreateWebhookModal(false);
      setWebhookUrl("");
      setWebhookDesc("");
      loadWebhooks();
    } catch (err: any) {
      alert(`Failed to register webhook: ${err?.message || "Error"}`);
    }
  };

  // Delete Webhook
  const handleDeleteWebhook = async (id: string) => {
    if (!confirm("Delete this webhook endpoint? No more events will be sent to this destination.")) {
      return;
    }
    try {
      await api.delete(`/developer/webhooks/${id}`);
      loadWebhooks();
    } catch (err: any) {
      alert(`Failed to delete webhook: ${err?.message || "Error"}`);
    }
  };

  // Ping Webhook
  const handlePingWebhook = async (id: string) => {
    setPingingId(id);
    setPingResult(null);
    try {
      const res = (await api.post(`/developer/webhooks/${id}/test`, {})) as any;
      setPingResult(res.result);
      loadWebhooks();
    } catch (err: any) {
      setPingResult({ success: false, error: err?.message || "Network test failed" });
    } finally {
      setPingingId(null);
    }
  };

  // Run Playground Request
  const handleRunPlayground = async () => {
    setPlaygroundLoading(true);
    setPlaygroundResponse(null);
    const t0 = Date.now();

    try {
      let parsedPayload = {};
      try {
        parsedPayload = JSON.parse(playgroundPayload);
      } catch {
        alert("Invalid JSON in payload editor. Please check syntax.");
        setPlaygroundLoading(false);
        return;
      }

      // If we have an active key, use it. Otherwise, request key from backend
      const activeKey = keys.find((k) => k.status === "active");
      const testKeyToken = createdRawKey || "mm_live_sandbox_token";

      // Execute against backend
      const endpointUrl = selectedEndpoint;
      const res = await fetch(`http://localhost:4000${endpointUrl}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${testKeyToken}`,
        },
        body: JSON.stringify(parsedPayload),
      });

      const latency = Date.now() - t0;
      setPlaygroundLatency(latency);

      const json = await res.json();
      setPlaygroundResponse({
        status: res.status,
        statusText: res.statusText,
        headers: {
          "x-ratelimit-remaining-minute": res.headers.get("x-ratelimit-remaining-minute"),
          "content-type": res.headers.get("content-type"),
        },
        body: json,
      });
      loadUsage();
    } catch (err: any) {
      setPlaygroundResponse({
        status: 500,
        statusText: "Client Exception",
        body: { error: err?.message || "Failed to execute request" },
      });
    } finally {
      setPlaygroundLoading(false);
    }
  };

  // Change preset payload when endpoint changes
  const handleEndpointSelect = (ep: string) => {
    setSelectedEndpoint(ep);
    if (ep === "/v1/ai/lead-score") {
      setPlaygroundPayload(
        JSON.stringify(
          {
            name: "Vikram Malhotra",
            company: "Malhotra Enterprises",
            email: "vikram@malhotra.example",
            phone: "+919876543210",
            industry: "Manufacturing",
            value: 250000,
            source: "Website Demo Request",
            notes: "Evaluating CRM migration. Needs 40 user seats by next month.",
          },
          null,
          2
        )
      );
    } else if (ep === "/v1/ai/generate") {
      setPlaygroundPayload(
        JSON.stringify(
          {
            type: "whatsapp",
            tone: "consultative",
            language: "English",
            targetAudience: "VP of Sales",
            context: "Follow-up after demo highlighting AI automation capabilities.",
            leadData: { name: "Vikram Malhotra", company: "Malhotra Enterprises" },
          },
          null,
          2
        )
      );
    } else if (ep === "/v1/ai/qualify") {
      setPlaygroundPayload(
        JSON.stringify(
          {
            lead: {
              name: "Vikram Malhotra",
              company: "Malhotra Enterprises",
              notes: "Budget 2.5 Lakh INR approved, timeline 30 days, CTO is signing authority.",
            },
            criteria: {
              budgetConfirmed: true,
              hasAuthority: true,
              urgencyLevel: "immediate",
            },
          },
          null,
          2
        )
      );
    } else if (ep === "/v1/automations/trigger") {
      setPlaygroundPayload(
        JSON.stringify(
          {
            automationKey: "lead_scoring_and_task",
            idempotencyKey: `auto_${Date.now()}`,
            payload: {
              name: "Vikram Malhotra",
              company: "Malhotra Enterprises",
              email: "vikram@malhotra.example",
              createTask: true,
            },
          },
          null,
          2
        )
      );
    }
  };

  // Render code snippets
  const getCodeSnippet = () => {
    const payloadStr = playgroundPayload.replace(/\n/g, "\n  ");
    const activeKeyStr = createdRawKey || "mm_live_your_api_key_here";

    if (snippetLang === "curl") {
      return `curl -X POST https://api.massivementor.in${selectedEndpoint} \\
  -H "Authorization: Bearer ${activeKeyStr}" \\
  -H "Content-Type: application/json" \\
  -d '${playgroundPayload.replace(/\n/g, "")}'`;
    }

    if (snippetLang === "node") {
      return `const response = await fetch("https://api.massivementor.in${selectedEndpoint}", {
  method: "POST",
  headers: {
    "Authorization": "Bearer ${activeKeyStr}",
    "Content-Type": "application/json"
  },
  body: JSON.stringify(${payloadStr})
});

const data = await response.json();
console.log(data);`;
    }

    if (snippetLang === "python") {
      return `import requests

url = "https://api.massivementor.in${selectedEndpoint}"
headers = {
    "Authorization": "Bearer ${activeKeyStr}",
    "Content-Type": "application/json"
}
payload = ${playgroundPayload}

response = requests.post(url, json=payload, headers=headers)
print(response.json())`;
    }

    if (snippetLang === "php") {
      return `<?php
$curl = curl_init();

curl_setopt_array($curl, [
  CURLOPT_URL => "https://api.massivementor.in${selectedEndpoint}",
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_CUSTOMREQUEST => "POST",
  CURLOPT_POSTFIELDS => '${playgroundPayload.replace(/\n/g, "")}',
  CURLOPT_HTTPHEADER => [
    "Authorization: Bearer ${activeKeyStr}",
    "Content-Type: application/json"
  ],
]);

$response = curl_exec($curl);
curl_close($curl);
echo $response;`;
    }

    return "";
  };

  return (
    <PageShell>
      <PageHeader
        eyebrow="Platform Settings"
        title="Developer & Public API"
        description="Connect your external CRMs, websites, and applications to Massive Mentor AI and automation workflows."
      />

      <div className="space-y-6 max-w-7xl" data-testid="developer-settings-page">
        {/* Navigation Tabs */}
        <div className="flex border-b border-border space-x-1 sm:space-x-4">
          <button
            onClick={() => setActiveTab("overview")}
            className={`pb-3 px-3 text-sm font-medium border-b-2 transition-colors ${
              activeTab === "overview"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            Overview & Docs
          </button>
          <button
            onClick={() => setActiveTab("keys")}
            className={`pb-3 px-3 text-sm font-medium border-b-2 transition-colors ${
              activeTab === "keys"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            API Keys {keys.length > 0 && <span className="ml-1.5 px-1.5 py-0.5 text-xs bg-muted rounded-full">{keys.length}</span>}
          </button>
          <button
            onClick={() => setActiveTab("webhooks")}
            className={`pb-3 px-3 text-sm font-medium border-b-2 transition-colors ${
              activeTab === "webhooks"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            Webhooks {webhooks.length > 0 && <span className="ml-1.5 px-1.5 py-0.5 text-xs bg-muted rounded-full">{webhooks.length}</span>}
          </button>
          <button
            onClick={() => setActiveTab("usage")}
            className={`pb-3 px-3 text-sm font-medium border-b-2 transition-colors ${
              activeTab === "usage"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            Usage & Analytics
          </button>
        </div>

        {/* TAB 1: OVERVIEW & DOCS */}
        {activeTab === "overview" && (
          <div className="space-y-6">
            {/* Platform Gateway Banner */}
            <div className="mm-card p-5 bg-gradient-to-r from-primary/10 via-primary/5 to-transparent border border-primary/20">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary/20 text-primary mb-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                    API Gateway v1 Active
                  </div>
                  <h3 className="text-lg font-bold text-foreground">Massive Mentor AI Automation Gateway</h3>
                  <p className="text-sm text-muted-foreground mt-1">
                    Base URL: <code className="bg-background/80 px-2 py-0.5 rounded text-xs font-mono font-semibold">https://api.massivementor.in/v1</code>
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <a
                    href="http://localhost:4000/api/developer/openapi"
                    target="_blank"
                    rel="noreferrer"
                    className="px-3.5 py-2 text-xs font-medium rounded-lg border border-border bg-card hover:bg-muted transition-colors flex items-center gap-1.5"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                    OpenAPI 3.0 Spec
                  </a>
                  <button
                    onClick={() => setActiveTab("keys")}
                    className="px-3.5 py-2 text-xs font-medium rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 transition-colors"
                  >
                    Generate API Key
                  </button>
                </div>
              </div>
            </div>

            {/* Interactive Playground & Code Snippets */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Left Column: Interactive Playground */}
              <div className="mm-card p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="font-semibold text-foreground flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-primary"></span>
                    Interactive API Playground
                  </h4>
                  <span className="text-xs text-muted-foreground">Sandboxed Live Runner</span>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">Select Public Endpoint</label>
                    <select
                      value={selectedEndpoint}
                      onChange={(e) => handleEndpointSelect(e.target.value)}
                      className="mt-1 w-full text-xs font-mono bg-background border border-border rounded-lg px-3 py-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    >
                      <option value="/v1/ai/lead-score">POST /v1/ai/lead-score (AI Predictive Scoring)</option>
                      <option value="/v1/ai/generate">POST /v1/ai/generate (Content & Copy Generator)</option>
                      <option value="/v1/ai/qualify">POST /v1/ai/qualify (BANT Deal Qualification)</option>
                      <option value="/v1/automations/trigger">POST /v1/automations/trigger (Workflow Trigger)</option>
                    </select>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-medium text-muted-foreground">JSON Request Payload</label>
                      <span className="text-[10px] text-muted-foreground">Valid JSON format</span>
                    </div>
                    <textarea
                      rows={9}
                      value={playgroundPayload}
                      onChange={(e) => setPlaygroundPayload(e.target.value)}
                      className="w-full text-xs font-mono bg-muted/40 border border-border rounded-lg p-3 text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <button
                      onClick={handleRunPlayground}
                      disabled={playgroundLoading}
                      className="px-4 py-2 text-xs font-semibold rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 transition-colors flex items-center gap-2"
                    >
                      {playgroundLoading ? (
                        <>
                          <svg className="w-3.5 h-3.5 animate-spin" viewBox="0 0 24 24" fill="none">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
                          </svg>
                          Executing AI...
                        </>
                      ) : (
                        <>
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                          </svg>
                          Run Request
                        </>
                      )}
                    </button>
                    {playgroundLatency !== null && (
                      <span className="text-xs text-muted-foreground font-mono">
                        Latency: <span className="text-emerald-500 font-semibold">{playgroundLatency}ms</span>
                      </span>
                    )}
                  </div>

                  {/* Playground Output */}
                  {playgroundResponse && (
                    <div className="mt-3 p-3 rounded-lg bg-background border border-border text-xs space-y-2">
                      <div className="flex items-center justify-between border-b border-border/50 pb-2">
                        <span className="font-semibold text-foreground">API Response</span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            playgroundResponse.status === 200
                              ? "bg-emerald-500/20 text-emerald-500"
                              : "bg-red-500/20 text-red-500"
                          }`}
                        >
                          HTTP {playgroundResponse.status} {playgroundResponse.statusText}
                        </span>
                      </div>
                      <pre className="max-h-56 overflow-auto text-[11px] font-mono text-muted-foreground p-1">
                        {JSON.stringify(playgroundResponse.body, null, 2)}
                      </pre>
                    </div>
                  )}
                </div>
              </div>

              {/* Right Column: Code Snippets & Auth Guidelines */}
              <div className="space-y-6">
                <div className="mm-card p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-semibold text-foreground">Code Integration Snippets</h4>
                    <div className="flex gap-1 bg-muted p-1 rounded-lg text-xs">
                      {(["curl", "node", "python", "php"] as const).map((lang) => (
                        <button
                          key={lang}
                          onClick={() => setSnippetLang(lang)}
                          className={`px-2.5 py-1 rounded text-xs font-mono capitalize transition-colors ${
                            snippetLang === lang ? "bg-background text-foreground font-semibold shadow-sm" : "text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {lang}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="relative">
                    <pre className="text-xs font-mono bg-muted/50 p-4 rounded-lg overflow-x-auto text-foreground border border-border max-h-72">
                      {getCodeSnippet()}
                    </pre>
                  </div>
                </div>

                <div className="mm-card p-5 space-y-3">
                  <h4 className="font-semibold text-foreground">Authentication & Header Standards</h4>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Authenticate all API requests by providing your API key in either the standard HTTP Authorization header or via the custom X-API-Key header:
                  </p>
                  <div className="space-y-2 text-xs font-mono bg-muted/30 p-3 rounded-lg border border-border">
                    <div className="text-emerald-500">Authorization: Bearer mm_live_xxxx...</div>
                    <div className="text-emerald-500">X-API-Key: mm_live_xxxx...</div>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    All keys are strictly bound to your organization workspace. Multi-tenant isolation is enforced on every single endpoint.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: API KEYS */}
        {activeTab === "keys" && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-foreground">Developer API Keys</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Manage access tokens for your external automations and custom software integrations.
                </p>
              </div>
              <button
                onClick={() => {
                  setShowCreateKeyModal(true);
                  setCreatedRawKey(null);
                }}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 transition-colors flex items-center gap-1.5 self-start sm:self-auto"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
                Create API Key
              </button>
            </div>

            {/* One-Time Key Reveal Alert */}
            {createdRawKey && (
              <div className="p-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                    <span className="text-xs font-bold text-emerald-500 uppercase tracking-wider">New API Key Generated</span>
                  </div>
                  <span className="text-[11px] text-amber-500 font-medium">⚠️ Copy now — this token will not be shown again!</span>
                </div>
                <div className="flex items-center gap-2 bg-background p-2.5 rounded border border-border">
                  <code className="text-xs font-mono font-bold text-foreground flex-1 select-all break-all">{createdRawKey}</code>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(createdRawKey);
                      setKeyCopied(true);
                      setTimeout(() => setKeyCopied(false), 2500);
                    }}
                    className="px-3 py-1.5 text-xs font-medium rounded bg-primary text-primary-foreground hover:bg-primary/90 transition-colors"
                  >
                    {keyCopied ? "Copied!" : "Copy Token"}
                  </button>
                </div>
              </div>
            )}

            {/* API Keys Table */}
            <div className="mm-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-muted/50 border-b border-border text-muted-foreground uppercase text-[10px] tracking-wider">
                    <tr>
                      <th className="p-3.5">Name</th>
                      <th className="p-3.5">Key Prefix</th>
                      <th className="p-3.5">Scopes</th>
                      <th className="p-3.5">Created</th>
                      <th className="p-3.5">Last Used</th>
                      <th className="p-3.5">Status</th>
                      <th className="p-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {loadingKeys ? (
                      <tr>
                        <td colSpan={7} className="p-6 text-center text-muted-foreground">
                          Loading API keys...
                        </td>
                      </tr>
                    ) : keys.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="p-8 text-center text-muted-foreground space-y-2">
                          <p>No API keys generated yet.</p>
                          <button
                            onClick={() => setShowCreateKeyModal(true)}
                            className="text-xs text-primary font-semibold hover:underline"
                          >
                            Create your first key
                          </button>
                        </td>
                      </tr>
                    ) : (
                      keys.map((k) => (
                        <tr key={k.id} className="hover:bg-muted/30 transition-colors">
                          <td className="p-3.5 font-semibold text-foreground">{k.name}</td>
                          <td className="p-3.5 font-mono text-muted-foreground">{k.keyPrefix}</td>
                          <td className="p-3.5">
                            <div className="flex flex-wrap gap-1">
                              {k.scopes.slice(0, 3).map((s) => (
                                <span key={s} className="px-1.5 py-0.5 rounded text-[10px] bg-muted text-foreground border border-border">
                                  {s}
                                </span>
                              ))}
                              {k.scopes.length > 3 && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] bg-muted/60 text-muted-foreground">
                                  +{k.scopes.length - 3}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="p-3.5 text-muted-foreground">{new Date(k.createdAt).toLocaleDateString()}</td>
                          <td className="p-3.5 text-muted-foreground">
                            {k.lastUsedAt ? new Date(k.lastUsedAt).toLocaleDateString() : "Never"}
                          </td>
                          <td className="p-3.5">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                k.status === "active"
                                  ? "bg-emerald-500/10 text-emerald-500"
                                  : "bg-red-500/10 text-red-500"
                              }`}
                            >
                              {k.status}
                            </span>
                          </td>
                          <td className="p-3.5 text-right space-x-2">
                            {k.status === "active" && (
                              <>
                                <button
                                  onClick={() => handleRotateKey(k.id)}
                                  className="text-[11px] text-muted-foreground hover:text-foreground font-medium"
                                >
                                  Rotate
                                </button>
                                <button
                                  onClick={() => handleRevokeKey(k.id)}
                                  className="text-[11px] text-red-500 hover:text-red-400 font-medium"
                                >
                                  Revoke
                                </button>
                              </>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: WEBHOOKS */}
        {activeTab === "webhooks" && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-foreground">Webhook Subscriptions</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Receive real-time signed HTTP POST payloads when CRM leads, AI scores, or automation events occur.
                </p>
              </div>
              <button
                onClick={() => setShowCreateWebhookModal(true)}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 transition-colors flex items-center gap-1.5 self-start sm:self-auto"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
                Register Webhook
              </button>
            </div>

            {/* Webhook Endpoints Table */}
            <div className="mm-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-muted/50 border-b border-border text-muted-foreground uppercase text-[10px] tracking-wider">
                    <tr>
                      <th className="p-3.5">Endpoint URL</th>
                      <th className="p-3.5">Subscribed Events</th>
                      <th className="p-3.5">Failures</th>
                      <th className="p-3.5">Status</th>
                      <th className="p-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {loadingWebhooks ? (
                      <tr>
                        <td colSpan={5} className="p-6 text-center text-muted-foreground">
                          Loading webhooks...
                        </td>
                      </tr>
                    ) : webhooks.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-8 text-center text-muted-foreground space-y-2">
                          <p>No webhook destinations registered.</p>
                          <button
                            onClick={() => setShowCreateWebhookModal(true)}
                            className="text-xs text-primary font-semibold hover:underline"
                          >
                            Add your first webhook
                          </button>
                        </td>
                      </tr>
                    ) : (
                      webhooks.map((ep) => (
                        <tr key={ep.id} className="hover:bg-muted/30 transition-colors">
                          <td className="p-3.5 font-mono text-foreground font-medium max-w-xs truncate">{ep.url}</td>
                          <td className="p-3.5">
                            <div className="flex flex-wrap gap-1">
                              {ep.events.map((e) => (
                                <span key={e} className="px-1.5 py-0.5 rounded text-[10px] bg-muted border border-border text-foreground">
                                  {e}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="p-3.5 text-muted-foreground">{ep.failureCount}</td>
                          <td className="p-3.5">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                ep.isActive ? "bg-emerald-500/10 text-emerald-500" : "bg-red-500/10 text-red-500"
                              }`}
                            >
                              {ep.isActive ? "Active" : "Disabled"}
                            </span>
                          </td>
                          <td className="p-3.5 text-right space-x-2">
                            <button
                              onClick={() => handlePingWebhook(ep.id)}
                              disabled={pingingId === ep.id}
                              className="text-[11px] text-primary hover:underline font-semibold"
                            >
                              {pingingId === ep.id ? "Pinging..." : "Test Ping"}
                            </button>
                            <button
                              onClick={() => handleDeleteWebhook(ep.id)}
                              className="text-[11px] text-red-500 hover:text-red-400 font-medium"
                            >
                              Delete
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Ping Result Banner */}
            {pingResult && (
              <div
                className={`p-3.5 rounded-lg border text-xs flex items-center justify-between ${
                  pingResult.success
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-500"
                    : "bg-red-500/10 border-red-500/30 text-red-500"
                }`}
              >
                <div>
                  <span className="font-bold">{pingResult.success ? "Ping Test Succeeded!" : "Ping Test Failed"}</span>
                  <span className="ml-2 opacity-90">
                    Status: {pingResult.statusCode || "N/A"}, Latency: {pingResult.durationMs || 0}ms
                  </span>
                  {pingResult.error && <span className="block mt-0.5 font-mono">{pingResult.error}</span>}
                </div>
                <button onClick={() => setPingResult(null)} className="text-xs opacity-75 hover:opacity-100">
                  Dismiss
                </button>
              </div>
            )}

            {/* Recent Deliveries */}
            <div className="mm-card p-5 space-y-4">
              <h4 className="font-semibold text-foreground text-sm">Recent Webhook Deliveries</h4>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-muted/40 border-b border-border text-muted-foreground uppercase text-[10px]">
                    <tr>
                      <th className="p-2.5">Event</th>
                      <th className="p-2.5">Status</th>
                      <th className="p-2.5">HTTP Code</th>
                      <th className="p-2.5">Duration</th>
                      <th className="p-2.5 text-right">Delivered At</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {deliveries.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-4 text-center text-muted-foreground">
                          No webhook deliveries logged yet.
                        </td>
                      </tr>
                    ) : (
                      deliveries.slice(0, 10).map((d) => (
                        <tr key={d.id} className="hover:bg-muted/20">
                          <td className="p-2.5 font-mono font-semibold">{d.event}</td>
                          <td className="p-2.5">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                                d.status === "success"
                                  ? "bg-emerald-500/10 text-emerald-500"
                                  : "bg-red-500/10 text-red-500"
                              }`}
                            >
                              {d.status}
                            </span>
                          </td>
                          <td className="p-2.5 font-mono">{d.statusCode || "—"}</td>
                          <td className="p-2.5 font-mono">{d.durationMs}ms</td>
                          <td className="p-2.5 text-right text-muted-foreground">
                            {new Date(d.createdAt).toLocaleTimeString()}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: USAGE & ANALYTICS */}
        {activeTab === "usage" && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-foreground">API Metrics & Consumption (24 Hours)</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Monitor request volume, error rates, AI token usage, and rate limit utilization.
                </p>
              </div>
              <span className="px-3 py-1 text-xs font-semibold rounded-full bg-primary/20 text-primary uppercase">
                Plan: {usagePlan}
              </span>
            </div>

            {/* KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
              <div className="mm-card p-4">
                <span className="text-xs text-muted-foreground">Total Requests</span>
                <p className="text-2xl font-bold text-foreground mt-1">{usageSummary?.totalRequests ?? 0}</p>
                <span className="text-[10px] text-muted-foreground">Last 24 hours</span>
              </div>
              <div className="mm-card p-4">
                <span className="text-xs text-muted-foreground">Success Rate</span>
                <p className="text-2xl font-bold text-emerald-500 mt-1">{usageSummary?.successRate ?? 100}%</p>
                <span className="text-[10px] text-muted-foreground">HTTP 2xx responses</span>
              </div>
              <div className="mm-card p-4">
                <span className="text-xs text-muted-foreground">AI Tokens Used</span>
                <p className="text-2xl font-bold text-primary mt-1">{usageSummary?.totalTokens?.toLocaleString() ?? 0}</p>
                <span className="text-[10px] text-muted-foreground">Groq & OpenAI</span>
              </div>
              <div className="mm-card p-4">
                <span className="text-xs text-muted-foreground">Average Latency</span>
                <p className="text-2xl font-bold text-foreground mt-1">{usageSummary?.avgDurationMs ?? 0}ms</p>
                <span className="text-[10px] text-muted-foreground">Execution time</span>
              </div>
              <div className="mm-card p-4">
                <span className="text-xs text-muted-foreground">Automations Run</span>
                <p className="text-2xl font-bold text-amber-500 mt-1">{usageSummary?.automationExecutions ?? 0}</p>
                <span className="text-[10px] text-muted-foreground">External triggers</span>
              </div>
            </div>

            {/* Rate Limit Allocation Bar */}
            <div className="mm-card p-5 space-y-4">
              <h4 className="font-semibold text-foreground text-sm">Tier Rate Limit Utilization</h4>
              <div className="space-y-3">
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-muted-foreground">Requests / Minute Allowance</span>
                    <span className="font-semibold text-foreground">
                      {usagePlan === "enterprise" ? "500" : usagePlan === "professional" ? "150" : "60"} req/min
                    </span>
                  </div>
                  <div className="w-full bg-muted rounded-full h-2">
                    <div className="bg-emerald-500 h-2 rounded-full" style={{ width: "12%" }}></div>
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-muted-foreground">Daily Request Quota</span>
                    <span className="font-semibold text-foreground">
                      {usageSummary?.totalRequests ?? 0} /{" "}
                      {usagePlan === "enterprise" ? "50,000" : usagePlan === "professional" ? "10,000" : "1,500"} requests
                    </span>
                  </div>
                  <div className="w-full bg-muted rounded-full h-2">
                    <div
                      className="bg-primary h-2 rounded-full"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round(
                            ((usageSummary?.totalRequests ?? 0) /
                              (usagePlan === "enterprise" ? 50000 : usagePlan === "professional" ? 10000 : 1500)) *
                              100
                          )
                        )}%`,
                      }}
                    ></div>
                  </div>
                </div>
              </div>
            </div>

            {/* Recent API Access Logs */}
            <div className="mm-card p-5 space-y-3">
              <h4 className="font-semibold text-foreground text-sm">Live Request Access Log</h4>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-muted/40 border-b border-border text-muted-foreground uppercase text-[10px]">
                    <tr>
                      <th className="p-2.5">Endpoint</th>
                      <th className="p-2.5">Method</th>
                      <th className="p-2.5">Status</th>
                      <th className="p-2.5">Latency</th>
                      <th className="p-2.5">Tokens</th>
                      <th className="p-2.5 text-right">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {recentLogs.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-4 text-center text-muted-foreground">
                          No recent API requests logged yet.
                        </td>
                      </tr>
                    ) : (
                      recentLogs.map((log, idx) => (
                        <tr key={idx} className="hover:bg-muted/20">
                          <td className="p-2.5 font-mono text-foreground">{log.endpoint}</td>
                          <td className="p-2.5 font-semibold uppercase">{log.method || "POST"}</td>
                          <td className="p-2.5">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                log.statusCode < 400 ? "bg-emerald-500/10 text-emerald-500" : "bg-red-500/10 text-red-500"
                              }`}
                            >
                              {log.statusCode}
                            </span>
                          </td>
                          <td className="p-2.5 font-mono">{log.durationMs}ms</td>
                          <td className="p-2.5 font-mono">{log.tokensUsed || 0}</td>
                          <td className="p-2.5 text-right text-muted-foreground">
                            {new Date(log.createdAt).toLocaleTimeString()}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* MODAL: CREATE API KEY */}
        {showCreateKeyModal && (
          <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
            <div className="bg-card border border-border rounded-xl max-w-lg w-full p-6 space-y-4 shadow-xl">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-base text-foreground">Create New API Key</h3>
                <button onClick={() => setShowCreateKeyModal(false)} className="text-muted-foreground hover:text-foreground">
                  ✕
                </button>
              </div>

              <form onSubmit={handleCreateKey} className="space-y-4 text-xs">
                <div>
                  <label className="font-medium text-foreground block mb-1">Key Name / Identifier</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Production Webhook Integration"
                    value={keyName}
                    onChange={(e) => setKeyName(e.target.value)}
                    className="w-full bg-background border border-border rounded-lg px-3 py-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div>
                  <label className="font-medium text-foreground block mb-1.5">Granted Scopes & Permissions</label>
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {AVAILABLE_SCOPES.map((s) => (
                      <label key={s.key} className="flex items-start gap-2.5 p-2 rounded border border-border/60 hover:bg-muted/30 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selectedScopes.includes(s.key)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedScopes([...selectedScopes, s.key]);
                            } else {
                              setSelectedScopes(selectedScopes.filter((k) => k !== s.key));
                            }
                          }}
                          className="mt-0.5"
                        />
                        <div>
                          <span className="font-semibold text-foreground font-mono">{s.key}</span>
                          <p className="text-[11px] text-muted-foreground">{s.desc}</p>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="pt-2 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowCreateKeyModal(false)}
                    className="px-3 py-1.5 rounded-lg border border-border text-foreground hover:bg-muted"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-lg bg-primary text-primary-foreground font-semibold hover:bg-primary/90"
                  >
                    Generate Key
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* MODAL: REGISTER WEBHOOK */}
        {showCreateWebhookModal && (
          <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
            <div className="bg-card border border-border rounded-xl max-w-lg w-full p-6 space-y-4 shadow-xl">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-base text-foreground">Register Webhook Endpoint</h3>
                <button onClick={() => setShowCreateWebhookModal(false)} className="text-muted-foreground hover:text-foreground">
                  ✕
                </button>
              </div>

              <form onSubmit={handleCreateWebhook} className="space-y-4 text-xs">
                <div>
                  <label className="font-medium text-foreground block mb-1">Destination Endpoint URL</label>
                  <input
                    type="url"
                    required
                    placeholder="https://your-domain.com/webhooks/massive-mentor"
                    value={webhookUrl}
                    onChange={(e) => setWebhookUrl(e.target.value)}
                    className="w-full bg-background border border-border rounded-lg px-3 py-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                  <span className="text-[10px] text-muted-foreground mt-1 block">Must be publicly accessible HTTP or HTTPS URL</span>
                </div>

                <div>
                  <label className="font-medium text-foreground block mb-1">Description (Optional)</label>
                  <input
                    type="text"
                    placeholder="e.g. Lead Router Zapier webhook"
                    value={webhookDesc}
                    onChange={(e) => setWebhookDesc(e.target.value)}
                    className="w-full bg-background border border-border rounded-lg px-3 py-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div>
                  <label className="font-medium text-foreground block mb-1.5">Subscribed Events</label>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                    {AVAILABLE_WEBHOOK_EVENTS.map((ev) => (
                      <label key={ev.key} className="flex items-start gap-2.5 p-2 rounded border border-border/60 hover:bg-muted/30 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selectedEvents.includes(ev.key)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedEvents([...selectedEvents, ev.key]);
                            } else {
                              setSelectedEvents(selectedEvents.filter((k) => k !== ev.key));
                            }
                          }}
                          className="mt-0.5"
                        />
                        <div>
                          <span className="font-semibold text-foreground font-mono">{ev.label}</span>
                          <p className="text-[10px] text-muted-foreground">{ev.desc}</p>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="pt-2 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowCreateWebhookModal(false)}
                    className="px-3 py-1.5 rounded-lg border border-border text-foreground hover:bg-muted"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-lg bg-primary text-primary-foreground font-semibold hover:bg-primary/90"
                  >
                    Register Endpoint
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </PageShell>
  );
}
