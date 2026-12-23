import { Response } from "express";
import { AuthenticatedRequest } from "../middleware/auth.js";
import {
  ensureDefaultBusiness,
  getCurrentBusinessForUser,
  resolveTenantContext,
} from "../services/business.service.js";
import { provisionTemplateToBusiness } from "../services/template.service.js";
import { prisma } from "../lib/prisma.js";
import { resolveIndustryTemplate } from "../services/industry-template-resolve.service.js";
import { recordAudit } from "../services/audit.service.js";
import { resolveUserPortal } from "../services/portal.service.js";

export async function getCurrentBusiness(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: "Not authenticated" });
    }

    // Ensure tenant exists (idempotent) then return full business details
    const business = await ensureDefaultBusiness(req.user.id);
    const fullBiz = await prisma.business.findUnique({
      where: { id: business.id },
      select: {
        id: true,
        name: true,
        slug: true,
        status: true,
        plan: true,
        planStatus: true,
        maxUsers: true,
        isTrial: true,
        templateSlug: true,
        settings: true,
        createdAt: true,
      },
    });
    const tenant = await resolveTenantContext(req.user.id);

    res.json({
      success: true,
      data: {
        business: {
          ...business,
          ...fullBiz,
        },
        tenant: {
          businessId: tenant.businessId,
          businessRole: tenant.businessRole,
          permissions: tenant.permissions,
          platformRole: tenant.platformRole,
          businessName: tenant.businessName,
        },
      },
    });
  } catch (error: unknown) {
    console.error("[business] getCurrentBusiness error:", error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : "Failed to load business",
    });
  }
}

export async function getCurrentBusinessOptional(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: "Not authenticated" });
    }
    const business = await getCurrentBusinessForUser(req.user.id);
    res.json({ success: true, data: { business } });
  } catch (error: unknown) {
    res.status(500).json({ success: false, error: "Failed to load business" });
  }
}

/** Complete business onboarding wizard */
export async function completeOnboarding(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: "Not authenticated" });
    }

    const { resolveActorRole } = await import("../services/tenant-scope.service.js");
    const actorRole = await resolveActorRole(req.user.id).catch(() => req.user?.role);
    const ADMIN_ROLES = ["owner", "admin", "business_admin", "ceo", "super_admin"];
    if (!ADMIN_ROLES.includes(String(actorRole || "").toLowerCase())) {
      return res.status(403).json({
        success: false,
        error: "Only business administrators can complete onboarding or configure templates",
      });
    }

    const {
      businessName,
      businessType,
      ownerName,
      ownerPhone,
      country,
      website,
      businessSize,
      teamSize,
    } = req.body || {};

    const business = await ensureDefaultBusiness(req.user.id);
    const fullBiz = await prisma.business.findUniqueOrThrow({ where: { id: business.id } });

    // Resolve template from businessType
    const resolved = await resolveIndustryTemplate({
      templateSlug: businessType,
    });
    const templateSlug = resolved.templateSlug;

    const trimmedBizName = (businessName || fullBiz.name || "My Business").trim();

    // Provision template to business (applies fields, pipeline, dashboards, portals)
    await provisionTemplateToBusiness({
      businessId: business.id,
      templateIdOrSlug: templateSlug,
      installedByUserId: req.user.id,
      source: "onboarding",
      replaceExisting: true,
    });

    // Update User info if supplied
    if (ownerName || ownerPhone) {
      await prisma.user.update({
        where: { id: req.user.id },
        data: {
          name: ownerName?.trim() || undefined,
          phone: ownerPhone?.trim() || undefined,
        },
      });
    }

    // Update Business row & settings
    const existingSettings = (fullBiz.settings as Record<string, unknown>) || {};
    const updatedSettings = {
      ...existingSettings,
      onboardingCompleted: true,
      onboardingCompletedAt: new Date().toISOString(),
      businessCategory: templateSlug,
      businessSize: businessSize || undefined,
      teamSize: teamSize || undefined,
      website: website || undefined,
    };

    const updatedBusiness = await prisma.business.update({
      where: { id: business.id },
      data: {
        name: trimmedBizName,
        templateSlug,
        ownerPhone: ownerPhone?.trim() || fullBiz.ownerPhone,
        country: country?.trim() || fullBiz.country || "IN",
        settings: updatedSettings as object,
      },
    });

    // Upsert BusinessProfile
    await prisma.businessProfile.upsert({
      where: { userId: req.user.id },
      create: {
        userId: req.user.id,
        businessName: trimmedBizName,
        industry: resolved.industryLabel || "Other",
        description: `Customized workspace for ${resolved.industryLabel}`,
        employeeCount: teamSize ? parseInt(String(teamSize), 10) || 1 : 1,
        annualRevenue: businessSize ? String(businessSize) : null,
      },
      update: {
        businessName: trimmedBizName,
        industry: resolved.industryLabel || "Other",
        employeeCount: teamSize ? parseInt(String(teamSize), 10) || undefined : undefined,
        annualRevenue: businessSize ? String(businessSize) : undefined,
      },
    });

    await recordAudit({
      businessId: business.id,
      actorUserId: req.user.id,
      action: "complete_onboarding",
      entityType: "business",
      entityId: business.id,
      metadata: {
        templateSlug,
        businessName: trimmedBizName,
      },
    });

    const portal = await resolveUserPortal(req.user.id);

    return res.json({
      success: true,
      data: {
        business: updatedBusiness,
        portal,
      },
    });
  } catch (error: unknown) {
    console.error("[business] completeOnboarding error:", error);
    return res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : "Failed to complete onboarding",
    });
  }
}

/** Update product tour progress / completion */
export async function updateTourProgress(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: "Not authenticated" });
    }

    const { tourCompleted, currentStep } = req.body || {};
    const business = await ensureDefaultBusiness(req.user.id);
    const fullBiz = await prisma.business.findUniqueOrThrow({ where: { id: business.id } });
    const existingSettings = (fullBiz.settings as Record<string, unknown>) || {};

    const updatedSettings = {
      ...existingSettings,
      tourCompleted: Boolean(tourCompleted),
      tourCompletedAt: tourCompleted ? new Date().toISOString() : existingSettings.tourCompletedAt,
      tourCurrentStep: typeof currentStep === "number" ? currentStep : undefined,
    };

    await prisma.business.update({
      where: { id: business.id },
      data: { settings: updatedSettings as object },
    });

    return res.json({
      success: true,
      data: { tourCompleted: Boolean(tourCompleted), currentStep },
    });
  } catch (error: unknown) {
    return res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : "Failed to update tour",
    });
  }
}

/** Get getting started checklist items & progress */
export async function getOnboardingChecklist(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: "Not authenticated" });
    }

    const business = await ensureDefaultBusiness(req.user.id);
    const fullBiz = await prisma.business.findUniqueOrThrow({ where: { id: business.id } });
    const settings = (fullBiz.settings as Record<string, unknown>) || {};

    const [leadCount, clientCount, taskCount, memberCount, aiCount, profile] = await Promise.all([
      prisma.contact.count({ where: { businessId: business.id, type: "lead" } }),
      prisma.contact.count({ where: { businessId: business.id, type: "client" } }),
      prisma.task.count({ where: { businessId: business.id } }),
      prisma.businessMember.count({ where: { businessId: business.id } }),
      prisma.aiGeneration.count({ where: { userId: req.user.id } }),
      prisma.businessProfile.findUnique({ where: { userId: req.user.id } }),
    ]);

    const isProfileComplete = Boolean(
      (fullBiz.name && fullBiz.name !== "My Business") || profile?.businessName
    );
    const isFirstLeadAdded = leadCount > 0;
    const isFirstContactAdded = clientCount > 0;
    const isFirstTaskCreated = taskCount > 0;
    const isAiExplored = aiCount > 0 || Boolean(settings.aiExplored);
    const isTeamMemberInvited = memberCount > 1;
    const isTourCompleted = Boolean(settings.tourCompleted);

    const items = [
      {
        id: "profile",
        label: "Complete business profile",
        description: "Set your business name, industry category, and company details",
        completed: isProfileComplete,
        href: "/dashboard/profile",
      },
      {
        id: "first_lead",
        label: "Add your first lead",
        description: "Capture customer inquiries and track deal potential",
        completed: isFirstLeadAdded,
        href: "/dashboard/leads",
      },
      {
        id: "first_contact",
        label: "Add your first contact",
        description: "Build your 360-degree customer directory",
        completed: isFirstContactAdded,
        href: "/dashboard/clients",
      },
      {
        id: "first_task",
        label: "Create your first task",
        description: "Organize client follow-ups, calls, and deadlines",
        completed: isFirstTaskCreated,
        href: "/dashboard/tasks",
      },
      {
        id: "explore_ai",
        label: "Explore AI sales intelligence",
        description: "Generate sales proposals and competitive insights",
        completed: isAiExplored,
        href: "/dashboard/ai-sales",
      },
      {
        id: "invite_team",
        label: "Invite team members",
        description: "Collaborate with sales reps (Free plan allows up to 2 users)",
        completed: isTeamMemberInvited,
        href: "/dashboard/team",
      },
      {
        id: "product_tour",
        label: "Complete the interactive product tour",
        description: "Learn how to use key features across every CRM module",
        completed: isTourCompleted,
        action: "restart_tour",
      },
    ];

    const completedCount = items.filter((i) => i.completed).length;
    const progressPercent = Math.round((completedCount / items.length) * 100);

    return res.json({
      success: true,
      data: {
        items,
        completedCount,
        totalCount: items.length,
        progressPercent,
        dismissed: Boolean(settings.checklistDismissed),
        stats: {
          leadCount,
          maxLeads: 500,
          memberCount,
          maxUsers: fullBiz.maxUsers || 2,
          plan: fullBiz.plan || "free",
        },
      },
    });
  } catch (error: unknown) {
    return res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : "Failed to load checklist",
    });
  }
}

/** Dismiss checklist */
export async function dismissChecklist(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const business = await ensureDefaultBusiness(req.user.id);
    const fullBiz = await prisma.business.findUniqueOrThrow({ where: { id: business.id } });
    const existingSettings = (fullBiz.settings as Record<string, unknown>) || {};
    await prisma.business.update({
      where: { id: business.id },
      data: { settings: { ...existingSettings, checklistDismissed: true } as object },
    });
    return res.json({ success: true });
  } catch (error: unknown) {
    return res.status(500).json({ success: false, error: "Failed to dismiss checklist" });
  }
}

/** Reopen checklist */
export async function reopenChecklist(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const business = await ensureDefaultBusiness(req.user.id);
    const fullBiz = await prisma.business.findUniqueOrThrow({ where: { id: business.id } });
    const existingSettings = (fullBiz.settings as Record<string, unknown>) || {};
    await prisma.business.update({
      where: { id: business.id },
      data: { settings: { ...existingSettings, checklistDismissed: false } as object },
    });
    return res.json({ success: true });
  } catch (error: unknown) {
    return res.status(500).json({ success: false, error: "Failed to reopen checklist" });
  }
}

const REVENUE_TARGET_ADMIN_ROLES = new Set(["owner", "admin", "business_admin", "ceo", "super_admin"]);

/** Read workspace monthly revenue target from business.settings.revenueTargetMonthly */
export async function getRevenueTarget(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const businessId = req.businessId;
    if (!businessId) return res.status(403).json({ success: false, error: "Active workspace membership required" });

    const biz = await prisma.business.findUnique({
      where: { id: businessId },
      select: { id: true, settings: true },
    });
    if (!biz) return res.status(404).json({ success: false, error: "Workspace not found" });

    const settings = (biz.settings as Record<string, unknown>) || {};
    const raw = settings.revenueTargetMonthly;
    const parsed = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() ? Number(raw) : NaN;
    const revenueTargetMonthly = Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * 100) / 100 : null;

    return res.json({
      success: true,
      data: {
        businessId: biz.id,
        revenueTargetMonthly,
        configured: revenueTargetMonthly !== null,
      },
    });
  } catch (error: unknown) {
    return res.status(500).json({ success: false, error: "Failed to load revenue target" });
  }
}

/** Update workspace monthly revenue target in business.settings.revenueTargetMonthly (preserving other settings) */
export async function updateRevenueTarget(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ success: false, error: "Not authenticated" });
    const businessId = req.businessId;
    if (!businessId) return res.status(403).json({ success: false, error: "Active workspace membership required" });

    const effectiveRole = (req.workspaceRole || req.user.role || "").toLowerCase();
    if (!REVENUE_TARGET_ADMIN_ROLES.has(effectiveRole)) {
      return res.status(403).json({ success: false, error: "Only Business Owner or Admin can update revenue target" });
    }

    const raw = req.body?.revenueTargetMonthly;
    const parsed = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() ? Number(raw) : NaN;
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return res.status(400).json({ success: false, error: "revenueTargetMonthly must be a positive number in INR" });
    }
    const revenueTargetMonthly = Math.round(parsed * 100) / 100;

    const biz = await prisma.business.findUnique({
      where: { id: businessId },
      select: { id: true, settings: true },
    });
    if (!biz) return res.status(404).json({ success: false, error: "Workspace not found" });

    const existingSettings = (biz.settings as Record<string, unknown>) || {};
    const updatedSettings = {
      ...existingSettings,
      revenueTargetMonthly,
    };

    await prisma.business.update({
      where: { id: biz.id },
      data: { settings: updatedSettings as object },
    });

    await recordAudit({
      actorUserId: req.user.id,
      businessId: biz.id,
      action: "update",
      entityType: "business",
      entityId: biz.id,
      metadata: { field: "revenueTargetMonthly", revenueTargetMonthly },
    });

    return res.json({
      success: true,
      data: {
        businessId: biz.id,
        revenueTargetMonthly,
        configured: true,
      },
    });
  } catch (error: unknown) {
    return res.status(500).json({ success: false, error: "Failed to save revenue target" });
  }
}
