import { hasIngestKey } from "./auth";
import type { Checked } from "./ingest";
import { ingest, keepUnread } from "./ledger";

const MAX_BODY = 10_000;

export async function handlePost(request: Request, check: (body: Record<string, unknown>) => Checked): Promise<Response> {
  if (!hasIngestKey(request)) return Response.json({ error: "Wrong or missing key." }, { status: 401 });

  const raw = await request.text();
  if (raw.length > MAX_BODY) return Response.json({ error: "The body is too large." }, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ error: "The body is not valid JSON." }, { status: 400 });
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return Response.json({ error: "Send one JSON object." }, { status: 400 });
  }

  const checked = check(body as Record<string, unknown>);
  if (checked.ok === "ignored") return Response.json({ status: "ignored", reason: checked.reason });
  if (checked.ok === "unread") {
    await keepUnread(checked.message);
    return Response.json({ status: "kept", reason: checked.reason }, { status: 202 });
  }
  if (!checked.ok) return Response.json({ error: checked.error }, { status: 422 });
  const result = await ingest(checked.value);
  return Response.json(result, { status: result.status === "added" ? 201 : 200 });
}
