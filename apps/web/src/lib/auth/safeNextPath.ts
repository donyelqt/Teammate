const PARSE_BASE = "http://teammate.invalid";

export function safeNextPath(value: string | null): string {
  if (value === null || !value.startsWith("/")) {
    return "/";
  }

  try {
    const base = new URL(PARSE_BASE);
    const resolved = new URL(value, base);

    if (resolved.origin !== base.origin) {
      return "/";
    }

    const next = `${resolved.pathname}${resolved.search}${resolved.hash}`;
    if (!next.startsWith("/") || next.startsWith("//")) {
      return "/";
    }

    return next;
  } catch {
    return "/";
  }
}
