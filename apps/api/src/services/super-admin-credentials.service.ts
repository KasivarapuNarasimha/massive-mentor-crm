import bcrypt from "bcryptjs";
import { z } from "zod";
import type { PrismaClient } from "@prisma/client";
import { normalizeLoginPassword } from "../lib/password-policy.js";

const email = z.string().trim().toLowerCase().email();
const configuration = z.object({
  userId: z.string().trim().min(1),
  previousEmail: email,
  email,
  password: z.string().min(12).refine(value =>
    Buffer.byteLength(value, "utf8") <= 72 && normalizeLoginPassword(value) === value),
});

/** Explicit maintenance only. Never called by login, startup or seed. */
export function superAdminCredentialConfiguration(values: NodeJS.ProcessEnv) {
  const parsed = configuration.safeParse({
    userId: values.SUPER_ADMIN_USER_ID,
    previousEmail: values.SUPER_ADMIN_PREVIOUS_EMAIL,
    email: values.SUPER_ADMIN_EMAIL,
    password: values.SUPER_ADMIN_PASSWORD,
  });
  if (!parsed.success) throw new Error("SUPER_ADMIN_CONFIGURATION_INVALID");
  return parsed.data;
}

export async function updateExistingSuperAdminCredentials(
  db: PrismaClient,
  values: ReturnType<typeof superAdminCredentialConfiguration>,
) {
  const input = configuration.safeParse(values);
  if (!input.success) throw new Error("SUPER_ADMIN_CONFIGURATION_INVALID");
  const next = input.data;
  const passwordHash = await bcrypt.hash(next.password, 12);
  return db.$transaction(async tx => {
    const user = await tx.user.findUnique({ where: { id: next.userId } });
    if (!user || user.email !== next.previousEmail || user.platformRole !== "super_admin" || user.isDisabled) {
      throw new Error("SUPER_ADMIN_IDENTITY_MISMATCH");
    }
    const collision = await tx.user.findFirst({
      where: { email: { equals: next.email, mode: "insensitive" }, NOT: { id: user.id } },
      select: { id: true },
    });
    if (collision) throw new Error("SUPER_ADMIN_EMAIL_IN_USE");
    const result = await tx.user.updateMany({
      where: { id: user.id, email: user.email, platformRole: "super_admin", isDisabled: false, tokenVersion: user.tokenVersion },
      data: { email: next.email, passwordHash, passwordChangedAt: new Date(), tokenVersion: { increment: 1 } },
    });
    if (result.count !== 1) throw new Error("SUPER_ADMIN_CONCURRENT_CHANGE");
    await tx.auditLog.create({
      data: {
        actorUserId: user.id, action: "super_admin_credentials_updated", entityType: "user", entityId: user.id,
        metadata: { previousEmail: user.email, email: next.email, passwordChanged: true, source: "explicit_maintenance" },
      },
    });
    return { userId: user.id };
  }, { isolationLevel: "Serializable" });
}
