import { Router, Response } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import pool from "../db";
import {
  AuthenticatedRequest,
  requireAuth,
} from "../middleware/auth.middleware";

const router = Router();
const passwordPattern = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;

function createToken(user: { id: number | string; role: "customer" | "admin" }): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET is not configured.");
  return jwt.sign({ role: user.role }, secret, {
    subject: String(user.id),
    expiresIn: "12h",
  });
}

router.post("/register", async (request, response) => {
  const { username, password } = request.body ?? {};
  if (
    typeof username !== "string" ||
    username.trim().length < 3 ||
    username.trim().length > 50 ||
    typeof password !== "string" ||
    !passwordPattern.test(password)
  ) {
    response.status(400).json({
      message:
        "Provide a username of 3-50 characters and a password with at least 8 characters, including uppercase, lowercase, and a number.",
    });
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  try {
    const result = await pool.query(
      `INSERT INTO users (username, password_hash)
       VALUES ($1, $2)
       RETURNING id, username, role, created_at`,
      [username.trim(), passwordHash]
    );
    const user = result.rows[0] as {
      id: string;
      username: string;
      role: "customer" | "admin";
      created_at: Date;
    };
    response.status(201).json({
      message: "Account created.",
      user,
      token: createToken(user),
    });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "23505"
    ) {
      response.status(409).json({ message: "That username is already taken." });
      return;
    }
    throw error;
  }
});

export async function loginHandler(
  request: AuthenticatedRequest,
  response: Response
): Promise<void> {
  const { username, password } = request.body ?? {};
  if (
    typeof username !== "string" ||
    typeof password !== "string" ||
    !username.trim() ||
    !password
  ) {
    response.status(400).json({ message: "Username and password are required." });
    return;
  }

  const result = await pool.query(
    `SELECT id, username, password_hash, role
     FROM users WHERE username = $1`,
    [username.trim()]
  );
  const user = result.rows[0] as
    | {
        id: number;
        username: string;
        password_hash: string;
        role: "customer" | "admin";
      }
    | undefined;

  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    response.status(401).json({ message: "Invalid username or password." });
    return;
  }

  response.json({
    message: "Login successful.",
    user: { id: user.id, username: user.username, role: user.role },
    token: createToken(user),
  });
}

router.post("/login", loginHandler);
router.get("/me", requireAuth, async (request: AuthenticatedRequest, response) => {
  const result = await pool.query(
    `SELECT id, username, role, created_at, updated_at
     FROM users WHERE id = $1`,
    [request.user!.id]
  );
  if (!result.rowCount) {
    response.status(404).json({ message: "User not found." });
    return;
  }
  response.json({ user: result.rows[0] });
});

router.patch(
  "/me",
  requireAuth,
  async (request: AuthenticatedRequest, response) => {
    const { username, password } = request.body ?? {};
    if (username === undefined && password === undefined) {
      response.status(400).json({ message: "Provide username or password to update." });
      return;
    }

    if (
      username !== undefined &&
      (typeof username !== "string" ||
        username.trim().length < 3 ||
        username.trim().length > 50)
    ) {
      response.status(400).json({ message: "Username must be 3-50 characters." });
      return;
    }
    if (password !== undefined && (typeof password !== "string" || !passwordPattern.test(password))) {
      response.status(400).json({
        message:
          "Password must have at least 8 characters, including uppercase, lowercase, and a number.",
      });
      return;
    }

    try {
      const passwordHash =
        password === undefined ? undefined : await bcrypt.hash(password, 12);
      const result = await pool.query(
        `UPDATE users
         SET username = COALESCE($2, username),
             password_hash = COALESCE($3, password_hash),
             updated_at = NOW()
         WHERE id = $1
         RETURNING id, username, role, created_at, updated_at`,
        [request.user!.id, username?.trim() ?? null, passwordHash ?? null]
      );
      if (!result.rowCount) {
        response.status(404).json({ message: "User not found." });
        return;
      }
      response.json({ user: result.rows[0] });
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "23505"
      ) {
        response.status(409).json({ message: "That username is already taken." });
        return;
      }
      throw error;
    }
  }
);

router.delete(
  "/me",
  requireAuth,
  async (request: AuthenticatedRequest, response) => {
    const result = await pool.query("DELETE FROM users WHERE id = $1", [
      request.user!.id,
    ]);
    if (!result.rowCount) {
      response.status(404).json({ message: "User not found." });
      return;
    }
    response.status(204).end();
  }
);

export default router;
