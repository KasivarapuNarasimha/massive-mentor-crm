import type { Response, NextFunction } from "express";
import type { AuthenticatedRequest } from "./auth.js";
import { prisma } from "../lib/prisma.js";

/**
 * Validates and binds active workspace context on tenant-scoped requests.
 * - Extracts `X-Workspace-Id` header.
 * - Enforces server-side validation against `BusinessMember` with active business status.
 * - Multi-business users MUST supply an explicit `X-Workspace-Id`; failing closed with 400 if omitted.
 * - Single-business users are deterministically resolved to their sole workspace for backward compatibility.
 * - Never trusts client-supplied workspace IDs without server-side validation.
 */
export async function resolveWorkspaceContext(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: "Not authenticated" });
    }

    const rawHeader = req.headers["x-workspace-id"] || req.headers["x-business-id"];
    const claimedId = typeof rawHeader === "string" ? rawHeader.trim() : Array.isArray(rawHeader) ? rawHeader[0]?.trim() : undefined;

    if (claimedId) {
      // Validate that user is an active member of this business (by businessId or business slug/name)
      const membership = await prisma.businessMember.findFirst({
        where: {
          userId: req.user.id,
          OR: [
            { businessId: claimedId },
            { business: { slug: claimedId } },
            { business: { name: claimedId } },
          ],
          business: { status: "active" },
        },
        select: { businessId: true, role: true },
      });

      if (!membership) {
        return res.status(403).json({
          success: false,
          error: "Access denied to workspace",
        });
      }

      req.businessId = membership.businessId;
      req.workspaceRole = membership.role;
      return next();
    }

    // Header omitted: inspect user's total active memberships
    const memberships = await prisma.businessMember.findMany({
      where: {
        userId: req.user.id,
        business: { status: "active" },
      },
      select: { businessId: true, role: true },
    });

    if (memberships.length === 1) {
      // Deterministic single-business backward compatibility
      req.businessId = memberships[0].businessId;
      req.workspaceRole = memberships[0].role;
      res.setHeader("X-Workspace-Id", memberships[0].businessId);
      return next();
    }

    if (memberships.length > 1) {
      // Multi-business user: fail closed — require explicit workspace selection
      return res.status(400).json({
        success: false,
        error: "Multiple workspaces found. Header X-Workspace-Id is required",
      });
    }

    // Zero active memberships found
    return res.status(403).json({
      success: false,
      error: "No active workspace membership found",
    });
  } catch (err: unknown) {
    console.error("[workspace-context] Error resolving workspace:", err);
    return res.status(500).json({
      success: false,
      error: "Failed to resolve workspace context",
    });
  }
}
