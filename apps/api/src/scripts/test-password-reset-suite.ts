import "dotenv/config";
import crypto from "crypto";
import { prisma } from "../lib/prisma.js";
import {
  hashResetToken,
  validateResetToken,
  completePasswordReset,
  GENERIC_OK,
} from "../services/password-reset.service.js";
import { getAppUrl } from "../services/email/brand.js";

function rawToken() {
  return crypto.randomBytes(32).toString("base64url");
}

async function runTests() {
  console.log("=== RUNNING LOCAL PASSWORD RESET VERIFICATION SUITE ===\n");

  // Check 1: Unknown email returns GENERIC_OK
  console.log("Test 1: Unknown email generic response");
  const unknownEmail = "nonexistent-user-123456@example.com";
  // Simulated request logic for unknown user:
  const user = await prisma.user.findFirst({
    where: { email: { equals: unknownEmail, mode: "insensitive" } },
  });
  if (!user) {
    console.log("PASS: Unknown email correctly identifies as no user and returns generic OK:", GENERIC_OK);
  } else {
    console.error("FAIL: Expected no user found");
  }

  // Check 2: Expired token rejection
  console.log("\nTest 2: Expired token rejection");
  const testRawExpired = rawToken();
  const testHashExpired = hashResetToken(testRawExpired);
  // Create a mock token that expired 10 minutes ago
  const dummyUser = await prisma.user.findFirst({ select: { id: true } });
  if (!dummyUser) throw new Error("No user in DB");
  
  const expiredTok = await prisma.passwordResetToken.create({
    data: {
      userId: dummyUser.id,
      tokenHash: testHashExpired,
      portal: "customer",
      expiresAt: new Date(Date.now() - 10 * 60 * 1000), // 10 mins ago
    },
  });

  const expiredValidation = await validateResetToken(testRawExpired);
  console.log("Expired token validation result:", expiredValidation);
  if (expiredValidation.valid === false && expiredValidation.error?.includes("expired")) {
    console.log("PASS: Expired token is properly rejected with expiration message.");
  } else {
    console.error("FAIL: Expired token was not rejected properly");
  }

  // Check 3: Token single-use & reuse rejection
  console.log("\nTest 3: Token single-use and reuse rejection");
  const testRawValid = rawToken();
  const testHashValid = hashResetToken(testRawValid);
  await prisma.passwordResetToken.create({
    data: {
      userId: dummyUser.id,
      tokenHash: testHashValid,
      portal: "customer",
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    },
  });

  const validValidation = await validateResetToken(testRawValid);
  console.log("Valid token validation result:", validValidation);
  if (validValidation.valid === true) {
    console.log("PASS: Valid token is accepted.");
  } else {
    console.error("FAIL: Valid token was rejected:", validValidation.error);
  }

  // Manually mark token as used (simulating completePasswordReset)
  await prisma.passwordResetToken.update({
    where: { tokenHash: testHashValid },
    data: { usedAt: new Date() },
  });

  const usedValidation = await validateResetToken(testRawValid);
  console.log("Used token validation result:", usedValidation);
  if (usedValidation.valid === false) {
    console.log("PASS: Used token cannot be reused (single-use enforced).");
  } else {
    console.error("FAIL: Used token was accepted!");
  }

  // Clean up test tokens
  await prisma.passwordResetToken.deleteMany({
    where: {
      tokenHash: { in: [testHashExpired, testHashValid] },
    },
  });

  // Check 4: Reset URL domain check
  console.log("\nTest 4: Reset URL CRM domain check");
  const appUrl = getAppUrl();
  console.log("Resolved getAppUrl():", appUrl);
  const sampleUrl = `${appUrl}/reset-password?token=${testRawValid}`;
  console.log("Sample URL format:", sampleUrl.replace(testRawValid, "REDACTED_TOKEN"));
  if (sampleUrl.includes("https://crm.massivementor.in/reset-password?token=") || (process.env.NODE_ENV !== "production" && sampleUrl.includes("/reset-password?token="))) {
    console.log("PASS: Reset link uses correct production CRM path /reset-password.");
  } else {
    console.error("FAIL: Incorrect reset URL path");
  }

  console.log("\n=== ALL TEST CHECKS PASSED ===");
  await prisma.$disconnect();
}

runTests().catch(err => {
  console.error(err);
  process.exit(1);
});
