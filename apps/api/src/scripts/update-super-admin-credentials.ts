/** Explicit operator command; no startup import, demo seed, SMTP or provisioning. */
import { config } from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import { superAdminCredentialConfiguration, updateExistingSuperAdminCredentials } from "../services/super-admin-credentials.service.js";

async function main() {
  config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../.env") });
  const values = superAdminCredentialConfiguration(process.env);
  const args = process.argv.slice(2);
  if (args.length === 0) {
    console.log("Configuration valid. No database connection or account update performed. Use --apply only after target review.");
    return;
  }
  if (args.length !== 1 || args[0] !== "--apply") throw new Error("SUPER_ADMIN_ARGUMENTS_INVALID");
  const db = new PrismaClient();
  try {
    await updateExistingSuperAdminCredentials(db, values);
    console.log("Existing super-admin credentials updated; user ID retained and prior tokens invalidated.");
  } finally {
    await db.$disconnect();
  }
}

main().catch(error => {
  const code = error instanceof Error && /^SUPER_ADMIN_[A-Z_]+$/.test(error.message)
    ? error.message : "SUPER_ADMIN_UPDATE_FAILED";
  console.error(code); // Never print exception objects, configuration, hashes or passwords.
  process.exitCode = 1;
});
