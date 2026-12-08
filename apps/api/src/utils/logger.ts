export function logInfo(event: string, data: Record<string, unknown> = {}): void {
  console.log(
    JSON.stringify({
      level: "info",
      service: "showwatch-api",
      ts: new Date().toISOString(),
      event,
      ...data,
    })
  );
}

export function logError(event: string, err: unknown, data: Record<string, unknown> = {}): void {
  const message = err instanceof Error ? err.message : String(err);
  console.error(
    JSON.stringify({
      level: "error",
      service: "showwatch-api",
      ts: new Date().toISOString(),
      event,
      error: message,
      ...data,
    })
  );
}
