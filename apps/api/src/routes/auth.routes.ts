import { Router } from "express";
import {
  register,
  googleAuth,
  googleOAuthStart,
  googleOAuthCallback,
  googleOAuthExchange,
  verifyEmail,
  resendVerification,
  login,
  logout,
  getCurrentUser,
  updateThemePreference,
  forgotPasswordCustomer,
  validatePasswordResetToken,
  resetPasswordWithToken,
} from "../controllers/auth.controller.js";
import { requireAuth } from "../middleware/auth.js";
import { loginLimiter, registerLimiter, passwordResetLimiter } from "../middleware/rateLimiter.js";

const router: Router = Router();

// Self-service registration & Google OAuth (Free plan)
router.post("/register", registerLimiter, register);
router.get("/google/start", googleOAuthStart);
router.get("/google/callback", googleOAuthCallback);
router.post("/google/exchange", registerLimiter, googleOAuthExchange);
router.post("/google", registerLimiter, googleAuth);
router.get("/verify-email", verifyEmail);
router.post("/verify-email", verifyEmail);
router.post("/resend-verification", registerLimiter, resendVerification);
router.post("/login", loginLimiter, login);
router.post("/logout", requireAuth, logout);
router.get("/me", requireAuth, getCurrentUser);
router.patch("/theme", requireAuth, updateThemePreference);

// Forgot / reset password (Customer Portal)
router.post("/forgot-password", passwordResetLimiter, forgotPasswordCustomer);
router.get("/reset-password/validate", passwordResetLimiter, validatePasswordResetToken);
router.post("/reset-password", passwordResetLimiter, resetPasswordWithToken);

export default router;
