import type { Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import { prisma } from "../lib/prisma.js";

/**
 * Returns all active workspaces the authenticated user belongs to.
 */
export async function getUserWorkspaces(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: "Not authenticated" });
    }

    const memberships = await prisma.businessMember.findMany({
      where: {
        userId: req.user.id,
        business: { status: "active" },
      },
      include: {
        business: {
          select: {
            id: true,
            name: true,
            slug: true,
            status: true,
            plan: true,
            isTrial: true,
            createdAt: true,
          },
        },
      },
      orderBy: { createdAt: "asc" },
    });

    const workspaces = memberships.map((m) => ({
      id: m.business.id,
      name: m.business.name,
      slug: m.business.slug,
      status: m.business.status,
      plan: m.business.plan,
      isTrial: m.business.isTrial,
      role: m.role,
    }));

    return res.json({
      success: true,
      data: {
        workspaces,
        total: workspaces.length,
      },
    });
  } catch (err: unknown) {
    console.error("[workspace.controller] getUserWorkspaces error:", err);
    return res.status(500).json({
      success: false,
      error: "Failed to load workspaces",
    });
  }
}
