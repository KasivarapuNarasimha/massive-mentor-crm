import { z } from "zod";

export const MentorEnvelopeSchema = z.object({
  version: z.literal(1),
  kind: z.enum(["command_result", "coaching_response", "pending_confirmation", "error"]),
  summary: z.string(),
  status: z.enum([
    "completed",
    "partial",
    "needs_confirmation",
    "needs_choice",
    "needs_input",
    "failed",
    "unsupported",
  ]),
  toolCalls: z
    .array(
      z.object({
        action: z.string(),
        args: z.record(z.unknown()),
      })
    )
    .optional(),
  cards: z
    .array(
      z.object({
        title: z.string(),
        subtitle: z.string().optional(),
        fields: z.array(z.object({ label: z.string(), value: z.string() })).optional(),
        actions: z
          .array(
            z.object({
              label: z.string(),
              href: z.string().optional(),
              command: z.string().optional(),
              confirmToken: z.string().optional(),
            })
          )
          .optional(),
      })
    )
    .optional(),
  confirmState: z
    .object({
      action: z.string(),
      args: z.record(z.unknown()),
      expiresAt: z.number(),
    })
    .optional(),
  choices: z
    .array(
      z.object({
        id: z.string(),
        label: z.string(),
        sublabel: z.string().optional(),
        field: z.string().optional(),
      })
    )
    .optional(),
  missingFields: z.array(z.string()).optional(),
  sessionId: z.string().optional(),
});

export type MentorEnvelope = z.infer<typeof MentorEnvelopeSchema>;
