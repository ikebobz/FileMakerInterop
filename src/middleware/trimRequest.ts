import { Request, Response, NextFunction } from "express";
import { trimDeep } from "../utils/trimValues";

function trimStringRecord(record: Record<string, unknown>): void {
  for (const key of Object.keys(record)) {
    const value = record[key];
    if (typeof value === "string") {
      record[key] = value.trim();
    }
  }
}

/** Trim whitespace from body, route params, and query strings before handlers run. */
export function trimRequest(req: Request, _res: Response, next: NextFunction): void {
  if (req.body && typeof req.body === "object") {
    req.body = trimDeep(req.body);
  }

  trimStringRecord(req.params as Record<string, unknown>);
  trimStringRecord(req.query as Record<string, unknown>);

  next();
}
