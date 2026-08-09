/** Recursively trim leading/trailing whitespace from all string values. */
export function trimDeep<T>(value: T): T {
  if (typeof value === "string") {
    return value.trim() as T;
  }

  if (Array.isArray(value)) {
    return value.map((item) => trimDeep(item)) as T;
  }

  if (value !== null && typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      result[key] = trimDeep(entry);
    }
    return result as T;
  }

  return value;
}
