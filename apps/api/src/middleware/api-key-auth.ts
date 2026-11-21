import type { Request, Response, NextFunction } from "express";
import { authenticateKey, type ApiScope } from "../services/api-key.service.js";

export interface ApiKeyRequest extends Request {
  apiKey?: {
    id: string;
    businessId: string;
    name: string;
    scopes: string[];
    status: string;
    ipRestrictions: string[];
  };
  businessId?: string;
  business?: {
    id: string;
    name: string;
    plan: string;
    status: string;
    settings: any;
  };
}

export async function requireApiKey(
  req: ApiKeyRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  let token: string | undefined;

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    token = authHeader.substring(7).trim();
  } else if (typeof req.headers["x-api-key"] === "string") {
    token = req.headers["x-api-key"].trim();
  }

  if (!token) {
    res.status(401).json({
      error: {
        code: "UNAUTHORIZED",
        message: "Missing API Key. Provide key via 'Authorization: Bearer mm_live_...' or 'X-API-Key' header.",
        status: 401,
      },
    });
    return;
  }

  try {
    const keyRecord = await authenticateKey(token);

    if (!keyRecord) {
      res.status(401).json({
        error: {
          code: "INVALID_API_KEY",
          message: "API key is invalid, revoked, or expired.",
          status: 401,
        },
      });
      return;
    }

    // IP restriction check if configured on the key
    if (keyRecord.ipRestrictions && keyRecord.ipRestrictions.length > 0) {
      const clientIp = (req.ip || req.socket.remoteAddress || "").replace(/^.*:/, "");
      const matches = keyRecord.ipRestrictions.some((allowed) => allowed === clientIp || allowed === "*");
      if (!matches) {
        res.status(403).json({
          error: {
            code: "IP_FORBIDDEN",
            message: `Client IP ${clientIp} is not authorized for this API key.`,
            status: 403,
          },
        });
        return;
      }
    }

    // Check if business has suspended API access or is locked
    if (keyRecord.business) {
      if (keyRecord.business.isLocked === true) {
        res.status(403).json({
          error: {
            code: "BUSINESS_LOCKED",
            message: "Workspace is locked. Public API access is disabled until unlocked by system administrator.",
            status: 403,
          },
        });
        return;
      }

      if (keyRecord.business.status === "suspended" || (keyRecord.business as any).planStatus === "suspended") {
        res.status(403).json({
          error: {
            code: "BUSINESS_SUSPENDED",
            message: "Workspace subscription is suspended. Public API access is disabled.",
            status: 403,
          },
        });
        return;
      }

      const settings = (keyRecord.business.settings || {}) as Record<string, unknown>;
      if (settings.apiSuspended === true) {
        res.status(403).json({
          error: {
            code: "API_ACCESS_SUSPENDED",
            message: "API access for this business workspace has been suspended by system administrator.",
            status: 403,
          },
        });
        return;
      }
    }

    req.apiKey = {
      id: keyRecord.id,
      businessId: keyRecord.businessId,
      name: keyRecord.name,
      scopes: keyRecord.scopes,
      status: keyRecord.status,
      ipRestrictions: keyRecord.ipRestrictions,
    };
    req.businessId = keyRecord.businessId;
    req.business = keyRecord.business;

    next();
  } catch (error: any) {
    res.status(500).json({
      error: {
        code: "AUTH_INTERNAL_ERROR",
        message: "An unexpected error occurred during API key verification.",
        status: 500,
      },
    });
  }
}

export function requireScope(requiredScope: ApiScope) {
  return (req: ApiKeyRequest, res: Response, next: NextFunction): void => {
    if (!req.apiKey) {
      res.status(401).json({
        error: {
          code: "UNAUTHORIZED",
          message: "Authentication required.",
          status: 401,
        },
      });
      return;
    }

    const has = req.apiKey.scopes.includes(requiredScope);
    if (!has) {
      res.status(403).json({
        error: {
          code: "FORBIDDEN_SCOPE",
          message: `API key lacks required scope '${requiredScope}'. Granted scopes: [${req.apiKey.scopes.join(", ")}].`,
          status: 403,
        },
      });
      return;
    }

    next();
  };
}
