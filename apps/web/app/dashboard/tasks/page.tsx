"use client";

import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import { toast } from "sonner";
import { ExportFiltersBar } from "@/components/ui/ExportFiltersBar";
import { toIsoDateTime, toDateInputValue } from "@/lib/date-input";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageLoading } from "@/components/ui/PageLoading";
import { PaginationBar } from "@/components/ui/PaginationBar";
import { friendlyError, SuccessMsg } from "@/lib/user-messages";
import { useDataVersion } from "@/lib/data-events";
import {
  CustomFieldsFormSection,
  customFieldsFromRecord,
} from "@/components/custom-fields/CustomFieldsFormSection";

interface Task {
  id: string;
  title: string;
  description?: string;
  dueDate?: string;
  status: string;
  priority?: string;
  contactId?: string | null;
  dealId?: string | null;
  customFields?: Record<string, unknown> | null;
  createdAt: string;
  updatedAt?: string;
}

export default function TasksPage() {
  const { token } = useAuth();
  const dataVersion = useDataVersion("task");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [showModal, setShowModal] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [formData, setFormData] = useState({
    title: "",
    description: "",
    status: "todo",
    priority: "medium",
    dueDate: "",
  });
  const [customFields, setCustomFields] = useState<Record<string, unknown>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  const load = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!token) return;
      if (!opts?.silent) setIsLoading(true);
      try {
        const params = new URLSearchParams();
        params.set("page", String(page));
        params.set("pageSize", String(pageSize));
        params.set("sortBy", "createdAt");
        params.set("sortDir", "desc");
        if (search.trim()) params.set("search", search.trim());
        const res = await api.getCrmTasks(`?${params.toString()}`, token);
        const data = res.data as
          | {
              tasks?: Task[];
              total?: number;
              page?: number;
              pageSize?: number;
              totalPages?: number;
            }
          | undefined;
        if (res.success && data) {
          setTasks(Array.isArray(data.tasks) ? data.tasks : []);
          setTotal(typeof data.total === "number" ? data.total : data.tasks?.length || 0);
          setTotalPages(
            typeof data.totalPages === "number"
              ? Math.max(1, data.totalPages)
              : 1
          );
        } else {
          setTasks([]);
          setTotal(0);
          setTotalPages(1);
          if (!opts?.silent) {
            toast.error(friendlyError(res.error, "Could not load tasks. Please try again."));
          }
        }
      } catch {
        setTasks([]);
        setTotal(0);
        if (!opts?.silent) toast.error("Could not load tasks. Please try again.");
      }
      if (!opts?.silent) setIsLoading(false);
    },
    [token, page, pageSize, search]
  );

  useEffect(() => {
    void load();
  }, [load, dataVersion]);

  // Reset to page 1 when search changes
  useEffect(() => {
    setPage(1);
  }, [search]);

  const openCreate = () => {
    setEditingTask(null);
    setFormData({ title: "", description: "", status: "todo", priority: "medium", dueDate: "" });
    setCustomFields({});
    setShowModal(true);
  };

  const openEdit = (task: Task) => {
    setEditingTask(task);
    setFormData({
      title: task.title,
      description: task.description || "",
      status: task.status,
      priority: task.priority || "medium",
      dueDate: toDateInputValue(task.dueDate),
    });
    setCustomFields(customFieldsFromRecord(task));
    setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false);
    setEditingTask(null);
    setCustomFields({});
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !formData.title.trim()) {
      toast.error("Title is required");
      return;
    }

    let dueDateIso: string | null = null;
    if (formData.dueDate?.trim()) {
      dueDateIso = toIsoDateTime(formData.dueDate.trim());
      if (!dueDateIso) {
        toast.error("Invalid due date — use a valid date");
        return;
      }
    }

    setIsSubmitting(true);
    const payload: Record<string, unknown> = {
      title: formData.title.trim(),
      description: formData.description.trim() || null,
      status: formData.status,
      priority: formData.priority || null,
      dueDate: dueDateIso,
      customFields,
    };
    let res;
    if (editingTask) {
      res = await api.updateCrmTask(editingTask.id, payload, token);
    } else {
      res = await api.createCrmTask(payload, token);
    }
    if (res.success) {
      toast.success(editingTask ? SuccessMsg.taskUpdated : SuccessMsg.taskCreated);
      closeModal();
      const { emitDataChanged } = await import("@/lib/data-events");
      emitDataChanged({ module: "task", action: editingTask ? "update" : "create" });
      emitDataChanged({ module: "notification", action: "create" });
      await load({ silent: true });
    } else toast.error(friendlyError(res.error, "Could not save task. Please try again."));
    setIsSubmitting(false);
  };

  const handleDelete = async (id: string, title: string) => {
    if (!token) return;
    if (!confirm(`Delete task "${title}"?`)) return;
    const res = await api.deleteCrmTask(id, token);
    if (res.success) {
      toast.success(SuccessMsg.taskDeleted);
      const { emitDataChanged } = await import("@/lib/data-events");
      emitDataChanged({ module: "task", action: "delete" });
      await load({ silent: true });
    } else toast.error(friendlyError(res.error, "Could not delete task. Please try again."));
  };

  const statusBadgeClass = (status: string) => {
    if (status === "done") return "mm-badge mm-badge-success capitalize";
    if (status === "in_progress") return "mm-badge mm-badge-warning capitalize";
    return "mm-badge capitalize";
  };

  const toggleTaskStatus = async (task: Task) => {
    if (!token) return;
    const nextStatus = task.status === "done" ? "todo" : "done";
    const res = await api.updateCrmTask(task.id, { status: nextStatus }, token);
    if (res.success) {
      toast.success(nextStatus === "done" ? "Task marked complete" : "Task reopened");
      const { emitDataChanged } = await import("@/lib/data-events");
      emitDataChanged({ module: "task", action: "update" });
      await load({ silent: true });
    }
  };

  const isOverdue = (task: Task) => {
    if (task.status === "done" || !task.dueDate) return false;
    return new Date(task.dueDate).getTime() < Date.now();
  };

  const priorityBadge = (p?: string) => {
    const raw = (p || "medium").toLowerCase();
    if (raw === "high" || raw === "urgent") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20">
          <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
          High
        </span>
      );
    }
    if (raw === "medium") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
          Medium
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-muted text-muted-foreground border border-border/70">
        <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
        Low
      </span>
    );
  };

  return (
    <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 py-4 sm:py-5 lg:py-6 overflow-x-hidden pb-20 md:pb-6">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between mb-4 sm:mb-5">
        <div className="min-w-0">
          <h1 className="mm-page-title">Tasks</h1>
          <p className="mm-secondary mt-1">
            Track follow-ups and action items. Newest first.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="mm-btn mm-btn-primary w-full sm:w-auto focus-ring"
        >
          + New Task
        </button>
      </div>

      {/* Tasks KPI Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-4">
        <div className="rounded-lg border border-border/70 bg-card p-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
          <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">Total Tasks</div>
          <div className="text-2xl font-bold tabular-nums mt-1 text-foreground">
            {isLoading ? "—" : total.toLocaleString()}
          </div>
          <div className="text-[11px] text-muted-foreground mt-1">
            Action items & follow-ups
          </div>
        </div>

        <div className="rounded-lg border border-border/70 bg-card p-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
          <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-amber-600 dark:text-amber-400">Pending / To Do</div>
          <div className="text-2xl font-bold tabular-nums mt-1 text-foreground">
            {isLoading ? "—" : tasks.filter((t) => t.status !== "done").length.toLocaleString()}
          </div>
          <div className="text-[11px] text-muted-foreground mt-1">
            Awaiting action
          </div>
        </div>

        <div className="rounded-lg border border-border/70 bg-card p-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
          <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-red-600 dark:text-red-400">Overdue Follow-ups</div>
          <div className="text-2xl font-bold tabular-nums mt-1 text-red-600 dark:text-red-400">
            {isLoading ? "—" : tasks.filter((t) => isOverdue(t)).length.toLocaleString()}
          </div>
          <div className="text-[11px] text-muted-foreground mt-1">
            Past due deadline
          </div>
        </div>

        <div className="rounded-lg border border-border/70 bg-card p-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
          <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-emerald-600 dark:text-emerald-400">Completed</div>
          <div className="text-2xl font-bold tabular-nums mt-1 text-emerald-700 dark:text-emerald-400">
            {isLoading ? "—" : tasks.filter((t) => t.status === "done").length.toLocaleString()}
          </div>
          <div className="text-[11px] text-muted-foreground mt-1">
            Resolved action items
          </div>
        </div>
      </div>

      <ExportFiltersBar module="tasks" token={token} search={search} onSearchChange={setSearch} className="mb-3" />
      <label className="sr-only" htmlFor="task-search">
        Search tasks
      </label>
      <input
        id="task-search"
        type="search"
        placeholder="Search tasks..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="mm-input mb-3 focus-ring"
      />

      {isLoading ? (
        <PageLoading variant="cards" rows={5} label="Loading tasks" />
      ) : tasks.length === 0 ? (
        <EmptyState
          title={search.trim() ? "No matching tasks" : "No tasks yet"}
          description={
            search.trim()
              ? "Try adjusting your search."
              : "Create a task or schedule a follow-up from Leads — they will appear here."
          }
          action={
            !search.trim() ? (
              <button
                type="button"
                onClick={openCreate}
                className="mm-btn mm-btn-primary focus-ring"
              >
                Create Task
              </button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="space-y-2">
            {tasks.map((task) => (
              <div
                key={task.id}
                className={`mm-card p-3.5 sm:p-4 flex flex-col gap-3 sm:flex-row sm:justify-between sm:items-center hover:border-border transition-colors ${
                  task.status === "done" ? "opacity-75 bg-muted/10" : ""
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <input
                    type="checkbox"
                    checked={task.status === "done"}
                    onChange={() => void toggleTaskStatus(task)}
                    className="mt-0.5 h-4 w-4 rounded border-border text-primary cursor-pointer focus-ring"
                    aria-label={`Mark "${task.title}" as complete`}
                  />
                  <div className="min-w-0">
                    <div className={`text-sm font-medium ${task.status === "done" ? "line-through text-muted-foreground" : "text-foreground"}`}>
                      {task.title}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                      {priorityBadge(task.priority)}
                      {task.dueDate && (
                        <span className={`inline-flex items-center gap-1 text-[11px] tabular-nums font-medium ${isOverdue(task) ? "text-red-600 dark:text-red-400 font-semibold" : "text-muted-foreground"}`}>
                          {isOverdue(task) && <span className="h-1.5 w-1.5 rounded-full bg-red-500 animate-pulse" />}
                          Due {String(task.dueDate).split("T")[0]}
                        </span>
                      )}
                      {task.contactId && (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-muted text-muted-foreground border border-border/60">
                          Lead Linked
                        </span>
                      )}
                      {task.dealId && (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-muted text-muted-foreground border border-border/60">
                          Deal Linked
                        </span>
                      )}
                    </div>
                    {task.description ? (
                      <p className="text-xs text-muted-foreground mt-1 line-clamp-2">
                        {task.description}
                      </p>
                    ) : null}
                  </div>
                </div>
                <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                  <button
                    type="button"
                    onClick={() => openEdit(task)}
                    className="px-2.5 py-1 text-xs font-medium text-foreground bg-muted/60 hover:bg-muted rounded-md border border-border/70 transition-colors"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(task.id, task.title)}
                    className="px-2.5 py-1 text-xs font-medium text-destructive hover:bg-destructive/10 rounded-md border border-destructive/20 transition-colors"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
          <PaginationBar
            page={page}
            pageSize={pageSize}
            total={total}
            totalPages={totalPages}
            onPageChange={setPage}
            onPageSizeChange={(s) => {
              setPageSize(s);
              setPage(1);
            }}
          />
        </>
      )}

      {showModal && (
        <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center sm:p-4 bg-black/50 dark:bg-black/60">
          <div className="relative w-full bg-card border border-border shadow-lg rounded-t-xl sm:rounded-lg max-h-[min(92dvh,100dvh)] sm:max-h-[85vh] flex flex-col overflow-hidden sm:max-w-3xl">
            <div className="shrink-0 px-4 sm:px-5 py-3 border-b border-border">
              <h3 className="font-semibold text-base tracking-tight">
                {editingTask ? "Edit Task" : "New Task"}
              </h3>
              {editingTask && (editingTask.contactId || editingTask.dealId) ? (
                <p className="mm-secondary mt-1">
                  {editingTask.contactId ? "Linked to a lead/contact. " : ""}
                  {editingTask.dealId ? "Linked to a deal." : ""}
                </p>
              ) : null}
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-5 py-4">
              <form id="task-form" onSubmit={handleSubmit} className="adaptive-form space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
                  <label className="mm-label md:col-span-2">
                    <span className="mm-required">Title</span>
                    <input
                      value={formData.title}
                      onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                      placeholder="e.g. Call client about proposal"
                      className="mt-1 mm-input focus-ring"
                      required
                      autoFocus
                    />
                  </label>
                  <label className="mm-label md:col-span-2">
                    Description
                    <textarea
                      value={formData.description}
                      onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                      placeholder="Optional notes"
                      className="mt-1 mm-input focus-ring min-h-24"
                    />
                  </label>
                  <label className="mm-label">
                    Due date
                    <input
                      type="date"
                      value={formData.dueDate}
                      onChange={(e) => setFormData({ ...formData, dueDate: e.target.value })}
                      className="mt-1 mm-input focus-ring"
                    />
                  </label>
                  <label className="mm-label">
                    Status
                    <select
                      value={formData.status}
                      onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                      aria-label="Task status"
                      className="mt-1 mm-input"
                    >
                      <option value="todo">todo</option>
                      <option value="in_progress">in_progress</option>
                      <option value="done">done</option>
                    </select>
                  </label>
                  <label className="mm-label">
                    Priority
                    <select
                      value={formData.priority}
                      onChange={(e) => setFormData({ ...formData, priority: e.target.value })}
                      className="mt-1 mm-input"
                      aria-label="Priority"
                    >
                      <option value="low">low</option>
                      <option value="medium">medium</option>
                      <option value="high">high</option>
                    </select>
                  </label>
                </div>
                <CustomFieldsFormSection
                  entity="task"
                  values={customFields}
                  onChange={setCustomFields}
                  disabled={isSubmitting}
                />
              </form>
            </div>
            <div className="shrink-0 border-t border-border px-4 sm:px-5 pt-3 modal-footer-safe bg-background-secondary/60 flex gap-2 relative z-10">
              <button
                type="button"
                onClick={closeModal}
                className="mm-btn mm-btn-secondary flex-1 touch-manipulation min-h-11"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="task-form"
                disabled={isSubmitting}
                className={`mm-btn mm-btn-primary flex-1 focus-ring touch-manipulation min-h-11 ${isSubmitting ? "mm-btn-loading" : ""}`}
                aria-busy={isSubmitting}
              >
                {isSubmitting ? "Saving…" : editingTask ? "Update" : "Create"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
