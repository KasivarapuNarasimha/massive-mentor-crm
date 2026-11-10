export interface CardAction {
  label: string;
  href?: string;
  command?: string;
  confirmToken?: string;
}

export interface CardField {
  label: string;
  value: string;
}

export interface ResultCard {
  title: string;
  subtitle?: string;
  fields?: CardField[];
  actions?: CardAction[];
}

export interface ConfirmState {
  action: string;
  args: Record<string, unknown>;
  expiresAt: number;
}

export interface ChoiceOption {
  id: string;
  label: string;
  sublabel?: string;
  field?: string;
}

export interface MentorEnvelope {
  version: 1;
  kind: "command_result" | "coaching_response" | "pending_confirmation" | "error";
  summary: string;
  status:
    | "completed"
    | "partial"
    | "needs_confirmation"
    | "needs_choice"
    | "needs_input"
    | "failed"
    | "unsupported";
  toolCalls?: Array<{ action: string; args: Record<string, unknown> }>;
  cards?: ResultCard[];
  confirmState?: ConfirmState;
  choices?: ChoiceOption[];
  missingFields?: string[];
  sessionId?: string;
}

export const MentorEnvelopeSchema = {
  safeParse(data: unknown): { success: true; data: MentorEnvelope } | { success: false; error: string } {
    if (!data || typeof data !== "object") {
      return { success: false, error: "Envelope must be a non-null object" };
    }
    const obj = data as Record<string, unknown>;

    if (obj.version !== 1) {
      return { success: false, error: "Unsupported envelope version" };
    }

    const validKinds = ["command_result", "coaching_response", "pending_confirmation", "error"];
    if (typeof obj.kind !== "string" || !validKinds.includes(obj.kind)) {
      return { success: false, error: "Invalid envelope kind" };
    }

    if (typeof obj.summary !== "string") {
      return { success: false, error: "Summary must be a string" };
    }

    const validStatuses = [
      "completed",
      "partial",
      "needs_confirmation",
      "needs_choice",
      "needs_input",
      "failed",
      "unsupported",
    ];
    if (typeof obj.status !== "string" || !validStatuses.includes(obj.status)) {
      return { success: false, error: "Invalid envelope status" };
    }

    const cards: ResultCard[] | undefined = Array.isArray(obj.cards)
      ? obj.cards.map((c: unknown) => {
          const cardObj = (c && typeof c === "object" ? c : {}) as Record<string, unknown>;
          return {
            title: String(cardObj.title || ""),
            subtitle: cardObj.subtitle ? String(cardObj.subtitle) : undefined,
            fields: Array.isArray(cardObj.fields)
              ? cardObj.fields.map((f: unknown) => {
                  const fieldObj = (f && typeof f === "object" ? f : {}) as Record<string, unknown>;
                  return {
                    label: String(fieldObj.label || ""),
                    value: String(fieldObj.value || ""),
                  };
                })
              : undefined,
            actions: Array.isArray(cardObj.actions)
              ? cardObj.actions.map((a: unknown) => {
                  const actObj = (a && typeof a === "object" ? a : {}) as Record<string, unknown>;
                  return {
                    label: String(actObj.label || ""),
                    href: actObj.href ? String(actObj.href) : undefined,
                    command: actObj.command ? String(actObj.command) : undefined,
                    confirmToken: actObj.confirmToken ? String(actObj.confirmToken) : undefined,
                  };
                })
              : undefined,
          };
        })
      : undefined;

    let confirmState: ConfirmState | undefined;
    if (obj.confirmState && typeof obj.confirmState === "object") {
      const cs = obj.confirmState as Record<string, unknown>;
      if (typeof cs.action === "string" && typeof cs.expiresAt === "number") {
        confirmState = {
          action: cs.action,
          args: (cs.args && typeof cs.args === "object" ? cs.args : {}) as Record<string, unknown>,
          expiresAt: cs.expiresAt,
        };
      }
    }

    const choices: ChoiceOption[] | undefined = Array.isArray(obj.choices)
      ? obj.choices.map((ch: unknown) => {
          const choiceObj = (ch && typeof ch === "object" ? ch : {}) as Record<string, unknown>;
          return {
            id: String(choiceObj.id || ""),
            label: String(choiceObj.label || ""),
            sublabel: choiceObj.sublabel ? String(choiceObj.sublabel) : undefined,
            field: choiceObj.field ? String(choiceObj.field) : undefined,
          };
        })
      : undefined;

    const missingFields: string[] | undefined = Array.isArray(obj.missingFields)
      ? obj.missingFields.map((f: unknown) => String(f))
      : undefined;

    const envelope: MentorEnvelope = {
      version: 1,
      kind: obj.kind as MentorEnvelope["kind"],
      summary: obj.summary,
      status: obj.status as MentorEnvelope["status"],
      cards,
      confirmState,
      choices,
      missingFields,
      sessionId: obj.sessionId ? String(obj.sessionId) : undefined,
    };

    return { success: true, data: envelope };
  },
};
