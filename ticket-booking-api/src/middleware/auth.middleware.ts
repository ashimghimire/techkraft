import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";

export interface AuthenticatedRequest extends Request {
  user?: {
    id: number;
    role: "customer" | "admin";
  };
}

export function requireAuth(
  request: AuthenticatedRequest,
  response: Response,
  next: NextFunction
): void {
  const authorization = request.header("authorization");
  const token = authorization?.startsWith("Bearer ")
    ? authorization.slice(7)
    : undefined;
  const secret = process.env.JWT_SECRET;

  if (!token) {
    response.status(401).json({ message: "Authentication required." });
    return;
  }
  if (!secret) {
    next(new Error("JWT_SECRET is not configured."));
    return;
  }

  try {
    const payload = jwt.verify(token, secret);
    if (
      typeof payload === "string" ||
      typeof payload.sub !== "string" ||
      (payload.role !== "customer" && payload.role !== "admin")
    ) {
      response.status(401).json({ message: "Invalid authentication token." });
      return;
    }

    const userId = Number(payload.sub);
    if (!Number.isSafeInteger(userId) || userId < 1) {
      response.status(401).json({ message: "Invalid authentication token." });
      return;
    }

    request.user = { id: userId, role: payload.role };
    next();
  } catch {
    response.status(401).json({ message: "Invalid or expired token." });
  }
}

export function requireAdmin(
  request: AuthenticatedRequest,
  response: Response,
  next: NextFunction
): void {
  if (!request.user) {
    response.status(401).json({ message: "Authentication required." });
    return;
  }
  if (request.user.role !== "admin") {
    response.status(403).json({ message: "Administrator access required." });
    return;
  }
  next();
}
