"use client";

import React, { useState } from "react";
import { usePathname } from "next/navigation";
import { useTelephony } from "./TelephonyContext";

function formatSeconds(totalSec: number): string {
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
}

export function DialerFloatingWidget() {
  const {
    config,
    agent,
    activeCall,
    isDialerOpen,
    dialNumber,
    callTimerSec,
    isMuted,
    isOnHold,
    isConnecting,
    openDialer,
    closeDialer,
    setDialNumber,
    appendDigit,
    backspaceDigit,
    startCall,
    terminateCall,
    toggleMute,
    toggleHold,
    toggleAgentAvailability,
    submitCallNote,
  } = useTelephony();

  const pathname = usePathname();

  const [noteText, setNoteText] = useState("");
  const [disposition, setDisposition] = useState("interested");
  const [showFollowUp, setShowFollowUp] = useState(false);
  const [followUpTitle, setFollowUpTitle] = useState("");
  const [followUpDate, setFollowUpDate] = useState("");
  const [noteSaved, setNoteSaved] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (pathname === "/dashboard/dialer") {
    return null;
  }

  const keypad = [
    { digit: "1", sub: "" },
    { digit: "2", sub: "ABC" },
    { digit: "3", sub: "DEF" },
    { digit: "4", sub: "GHI" },
    { digit: "5", sub: "JKL" },
    { digit: "6", sub: "MNO" },
    { digit: "7", sub: "PQRS" },
    { digit: "8", sub: "TUV" },
    { digit: "9", sub: "WXYZ" },
    { digit: "*", sub: "" },
    { digit: "0", sub: "+" },
    { digit: "#", sub: "" },
  ];

  const handleCallClick = async () => {
    setErrorMsg(null);
    try {
      await startCall();
    } catch (err: unknown) {
      setErrorMsg((err instanceof Error ? err.message : "Error") || "Failed to start call");
    }
  };

  const handleSaveNote = async () => {
    if (!noteText.trim()) return;
    try {
      await submitCallNote(
        noteText,
        disposition,
        showFollowUp && followUpTitle
          ? {
              title: followUpTitle,
              dueDate: followUpDate || undefined,
            }
          : undefined
      );
      setNoteSaved(true);
      setTimeout(() => setNoteSaved(false), 3000);
      setNoteText("");
      setFollowUpTitle("");
    } catch (err: unknown) {
      setErrorMsg((err instanceof Error ? err.message : "Error") || "Failed to save call note");
    }
  };

  // Minimized Trigger Pill / Floating FAB
  if (!isDialerOpen) {
    return (
      <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2">
        {activeCall && (
          <button
            onClick={() => openDialer()}
            className="flex items-center gap-3 px-4 py-2.5 bg-emerald-600 text-white rounded-full shadow-xl hover:bg-emerald-700 transition animate-pulse"
          >
            <span className="relative flex h-3 w-3">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-3 w-3 bg-white"></span>
            </span>
            <div className="text-left text-xs">
              <div className="font-semibold truncate max-w-[120px]">
                {activeCall.contact?.name || activeCall.destinationNumber}
              </div>
              <div className="font-mono text-emerald-100">{formatSeconds(callTimerSec)}</div>
            </div>
          </button>
        )}

        <button
          onClick={() => openDialer()}
          className="relative group flex items-center justify-center w-14 h-14 rounded-full bg-gradient-to-tr from-sky-600 to-indigo-600 text-white shadow-2xl hover:scale-105 transition active:scale-95"
          title={`Open ${config?.provider === "SMARTFLO" ? "Smartflo" : "Ainvox"} Cloud Dialer`}
        >
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"
            />
          </svg>
          {agent && (
            <span
              className={`absolute top-0 right-0 w-4 h-4 rounded-full border-2 border-white ${
                agent.isAvailable ? "bg-emerald-500" : "bg-amber-500"
              }`}
              title={agent.isAvailable ? "Agent Online (Available)" : "Agent Busy / Break"}
            />
          )}
        </button>
      </div>
    );
  }

  // Expanded Window
  return (
    <div className="fixed bottom-6 right-6 z-50 w-96 max-h-[90vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-200">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 bg-slate-900 text-white select-none">
        <div className="flex items-center gap-2">
          <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
          <span className="font-semibold text-sm tracking-wide">{config?.provider === "SMARTFLO" ? "Smartflo" : "Ainvox"} Cloud Dialer</span>
          {agent?.agentExtension && (
            <span className="text-[10px] bg-slate-800 text-slate-300 px-2 py-0.5 rounded-md font-mono">
              Ext: {agent.agentExtension}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {agent && (
            <button
              onClick={toggleAgentAvailability}
              className={`text-[11px] px-2 py-0.5 rounded transition ${
                agent.isAvailable
                  ? "bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30"
                  : "bg-amber-500/20 text-amber-300 hover:bg-amber-500/30"
              }`}
            >
              {agent.isAvailable ? "Online" : "Away"}
            </button>
          )}
          <button
            onClick={closeDialer}
            className="p-1 text-slate-400 hover:text-white rounded-md transition"
            title="Minimize"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
            </svg>
          </button>
        </div>
      </div>

      {/* Content Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {errorMsg && (
          <div className="p-2.5 text-xs bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 border border-rose-200 dark:border-rose-900 rounded-lg flex items-center justify-between">
            <span>{errorMsg}</span>
            <button onClick={() => setErrorMsg(null)} className="text-rose-500 font-bold ml-2">
              ×
            </button>
          </div>
        )}

        {/* ACTIVE CALL HUD */}
        {activeCall ? (
          <div className="space-y-4">
            <div className="text-center p-4 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-100 dark:border-slate-800">
              <div className="text-xs uppercase tracking-wider text-slate-400 font-medium mb-1">
                {activeCall.status === "COMPLETED" ? "Call Concluded" : "Call In Progress"}
              </div>
              <div className="text-lg font-bold text-slate-900 dark:text-white truncate">
                {activeCall.contact?.name || activeCall.destinationNumber}
              </div>
              {activeCall.contact?.company && (
                <div className="text-xs text-slate-500 truncate">{activeCall.contact.company}</div>
              )}
              <div className="text-sm font-mono text-slate-600 dark:text-slate-300 mt-1">
                {activeCall.destinationNumber}
              </div>
              <div className="text-2xl font-mono font-semibold text-emerald-600 dark:text-emerald-400 mt-2">
                {formatSeconds(callTimerSec)}
              </div>
            </div>

            {/* In-Call Controls */}
            {activeCall.status !== "COMPLETED" && (
              <div className="grid grid-cols-3 gap-2">
                <button
                  onClick={toggleMute}
                  className={`flex flex-col items-center justify-center p-2.5 rounded-xl border transition ${
                    isMuted
                      ? "bg-amber-500 text-white border-amber-600"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-200"
                  }`}
                >
                  <svg className="w-5 h-5 mb-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d={
                        isMuted
                          ? "M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2"
                          : "M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"
                      }
                    />
                  </svg>
                  <span className="text-[11px] font-medium">{isMuted ? "Unmute" : "Mute"}</span>
                </button>

                <button
                  onClick={toggleHold}
                  className={`flex flex-col items-center justify-center p-2.5 rounded-xl border transition ${
                    isOnHold
                      ? "bg-amber-500 text-white border-amber-600"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-200"
                  }`}
                >
                  <svg className="w-5 h-5 mb-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d="M10 9v6m4-6v6m7-3a9 9 0 11-18 0 9 9 0 0118 0z"
                    />
                  </svg>
                  <span className="text-[11px] font-medium">{isOnHold ? "Resume" : "Hold"}</span>
                </button>

                <button
                  onClick={terminateCall}
                  className="flex flex-col items-center justify-center p-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white transition active:scale-95 shadow-md shadow-rose-600/30"
                >
                  <svg className="w-5 h-5 mb-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d="M16 8l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2M5 3a2 2 0 00-2 2v1c0 8.284 6.716 15 15 15h1a2 2 0 002-2v-3.28a1 1 0 00-.684-.948l-4.493-1.498a1 1 0 00-1.21.502l-1.13 2.257a11.042 11.042 0 01-5.516-5.517l2.257-1.128a1 1 0 00.502-1.21L9.228 3.683A1 1 0 008.279 3H5z"
                    />
                  </svg>
                  <span className="text-[11px] font-medium">End Call</span>
                </button>
              </div>
            )}

            {/* Post-Call Notes & Disposition */}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Call Disposition & Notes
                </span>
                {noteSaved && <span className="text-xs text-emerald-600 font-medium">Saved ✓</span>}
              </div>

              <select
                value={disposition}
                onChange={(e) => setDisposition(e.target.value)}
                className="w-full text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200"
              >
                <option value="interested">Interested / Qualified</option>
                <option value="callback_requested">Callback Requested</option>
                <option value="followup_needed">Follow-up Needed</option>
                <option value="sale_closed">Sale Closed / Won</option>
                <option value="not_interested">Not Interested</option>
                <option value="wrong_number">Wrong Number / Invalid</option>
              </select>

              <textarea
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder="Enter call notes, key takeaways, next steps..."
                rows={2}
                className="w-full text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 resize-none"
              />

              <div className="flex items-center justify-between text-xs pt-1">
                <label className="flex items-center gap-1.5 cursor-pointer text-slate-600 dark:text-slate-400">
                  <input
                    type="checkbox"
                    checked={showFollowUp}
                    onChange={(e) => setShowFollowUp(e.target.checked)}
                    className="rounded text-indigo-600 focus:ring-0"
                  />
                  <span>Create Follow-up Task</span>
                </label>
              </div>

              {showFollowUp && (
                <div className="p-2 bg-slate-50 dark:bg-slate-800/80 rounded-lg space-y-1.5 border border-slate-200/60 dark:border-slate-700">
                  <input
                    type="text"
                    value={followUpTitle}
                    onChange={(e) => setFollowUpTitle(e.target.value)}
                    placeholder="Task title (e.g. Call back on pricing)"
                    className="w-full text-xs p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                  <input
                    type="date"
                    value={followUpDate}
                    onChange={(e) => setFollowUpDate(e.target.value)}
                    className="w-full text-xs p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
              )}

              <button
                onClick={handleSaveNote}
                className="w-full py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white transition shadow-sm"
              >
                Save Call Summary & Task
              </button>
            </div>
          </div>
        ) : (
          /* DIAL PAD / KEYPAD INTERFACE */
          <div className="space-y-4">
            {/* Input display */}
            <div className="relative">
              <input
                type="text"
                value={dialNumber}
                onChange={(e) => setDialNumber(e.target.value)}
                placeholder="Enter phone number..."
                className="w-full text-center text-xl font-mono tracking-widest font-bold py-3 px-8 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              {dialNumber && (
                <button
                  onClick={backspaceDigit}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d="M12 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2M3 12l6.414 6.414a2 2 0 001.414.586H19a2 2 0 002-2V7a2 2 0 00-2-2h-8.172a2 2 0 00-1.414.586L3 12z"
                    />
                  </svg>
                </button>
              )}
            </div>

            {/* Keypad Grid */}
            <div className="grid grid-cols-3 gap-2">
              {keypad.map((k) => (
                <button
                  key={k.digit}
                  onClick={() => appendDigit(k.digit)}
                  className="h-12 flex flex-col items-center justify-center rounded-xl bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200/60 dark:border-slate-700/60 transition active:scale-95 active:bg-slate-200"
                >
                  <span className="text-base font-bold text-slate-900 dark:text-white leading-tight">
                    {k.digit}
                  </span>
                  {k.sub && (
                    <span className="text-[9px] tracking-wider text-slate-400 font-medium">
                      {k.sub}
                    </span>
                  )}
                </button>
              ))}
            </div>

            {/* Call Action Button */}
            <button
              onClick={handleCallClick}
              disabled={isConnecting || !dialNumber.trim()}
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/30 transition active:scale-95"
            >
              {isConnecting ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Connecting {config?.provider === "SMARTFLO" ? "Smartflo" : "Ainvox"}...</span>
                </>
              ) : (
                <>
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"
                    />
                  </svg>
                  <span>Start Call</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Footer Info */}
      <div className="px-4 py-2 bg-slate-50 dark:bg-slate-800/40 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-400 flex items-center justify-between">
        <span>{config?.callerId ? `DID: ${config.callerId}` : "DID Not Configured"}</span>
        <span>{config?.maxChannels ? `${config.maxChannels} Channels` : ""}</span>
      </div>
    </div>
  );
}
