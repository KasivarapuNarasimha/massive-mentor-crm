"use client";

import { useState } from "react";
import { WhatsAppConversationCenter } from "@/components/whatsapp/WhatsAppConversationCenter";
import { WhatsAppTemplateCenter } from "@/components/whatsapp/WhatsAppTemplateCenter";

function IconMessageSquare({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.75}
        d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"
      />
    </svg>
  );
}

function IconFileText({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.75}
        d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
      />
    </svg>
  );
}

export default function WhatsAppPage() {
  const [activeTab, setActiveTab] = useState<"conversations" | "templates">("conversations");

  return (
    <div className="h-[calc(100dvh-7rem)] min-h-[520px] flex flex-col px-4 sm:px-5 md:px-6">
      <div className="mb-2 shrink-0 pt-3 sm:pt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="mm-page-title">WhatsApp</h1>
          <p className="mm-secondary mt-0.5">
            Conversation Center & Template Management — chat, assign, follow up, and manage Meta templates.
          </p>
        </div>

        {/* Tab Switcher */}
        <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setActiveTab("conversations")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition ${
              activeTab === "conversations"
                ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            <IconMessageSquare className="w-3.5 h-3.5" />
            <span>Conversations</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("templates")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition ${
              activeTab === "templates"
                ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            <IconFileText className="w-3.5 h-3.5" />
            <span>Templates & Approvals</span>
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 pb-4">
        {activeTab === "conversations" ? (
          <WhatsAppConversationCenter />
        ) : (
          <WhatsAppTemplateCenter />
        )}
      </div>
    </div>
  );
}
