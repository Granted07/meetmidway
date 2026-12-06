export const USER_AGENT =
  process.env.GEOCODER_USER_AGENT ||
  "MeetMidway/0.1 (contact: anjishnu.04032007@gmail.com)";

export type UpstreamHttpError = Error & {
  status: number;
  upstreamMessage: string;
};

export function extractUpstreamMessage(data: unknown): string | null {
  if (typeof data === "string" && data.trim()) return data.trim();
  if (!data || typeof data !== "object") return null;

  const record = data as Record<string, unknown>;
  for (const key of ["message", "error", "reason", "description", "status_message"] as const) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (value && typeof value === "object") {
      const nested = extractUpstreamMessage(value);
      if (nested) return nested;
    }
  }

  return null;
}

export async function fetchJsonWithTimeout(
  url: string,
  options: { timeoutMs: number; init?: RequestInit }
): Promise<{ response: Response; data: unknown }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs);

  
  try {


    const headers = new Headers(options.init?.headers);
    if (!headers.has("User-Agent")) headers.set("User-Agent", USER_AGENT);

    const response = await fetch(url, {
      ...options.init,
      headers,
      signal: controller.signal,
    });

    const text = await response.text();
    let data: unknown;

    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    } else {
      data = null;
    }

    if (!response.ok) {
      const upstreamMessage = extractUpstreamMessage(data);
      const error = new Error(upstreamMessage || `Upstream request failed with status ${response.status}`) as UpstreamHttpError;
      error.status = response.status;
      error.upstreamMessage = upstreamMessage || `Upstream request failed with status ${response.status}`;
      throw error;
    }

    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error("INVALID_JSON");
      }
    }

    return { response, data };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("REQUEST_TIMEOUT");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
