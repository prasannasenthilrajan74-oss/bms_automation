import type { NextFunction, Request, Response } from "express";
import { logError } from "../utils/logger.js";

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  logError("unhandled_api_error", err, {
    method: req.method,
    path: req.path,
  });

  if (res.headersSent) return;

  const statusCode =
    typeof err === "object" &&
    err !== null &&
    "statusCode" in err &&
    typeof (err as { statusCode: unknown }).statusCode === "number"
      ? (err as { statusCode: number }).statusCode
      : 500;

  const message =
    statusCode < 500 && err instanceof Error
      ? err.message
      : "Internal server error";

  res.status(statusCode).json({ error: message });
}
