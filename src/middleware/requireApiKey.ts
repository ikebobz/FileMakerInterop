import { Request, Response, NextFunction } from "express";
import { timingSafeEqual } from "crypto";

/**
 * Requires the x-api-key header to match the given environment variable.
 * Fails closed: if the variable is not set, every request is refused.
 */
export function requireApiKey(envVar: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    const expected = process.env[envVar];
    if (!expected) {
      console.error(`[AUTH] ${envVar} is not set; refusing request to ${req.originalUrl}`);
      return res
        .status(503)
        .json({ ok: false, status: "NOT_CONFIGURED", error: "API key not configured on server" });
    }

    const incoming = Buffer.from(String(req.headers["x-api-key"] ?? ""));
    const target = Buffer.from(expected);
    if (incoming.length !== target.length || !timingSafeEqual(incoming, target)) {
      return res.status(401).json({ ok: false, status: "UNAUTHORIZED", error: "Invalid API key" });
    }

    return next();
  };
}
