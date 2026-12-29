import OpenAI from "openai";
import { getStore } from "@netlify/blobs";
import policies from "./policies.json" with { type: "json" };
import {
  validateInput,
  prompt,
  verifiedAnswer,
  reserve,
} from "../../assistant.mjs";
const json = (data, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const failure = (code, status = 503) => json({ local: code }, status);

export default async (request) => {
  if (
    request.method !== "POST" ||
    request.headers.get("origin") !== new URL(request.url).origin ||
    request.headers.get("content-type")?.split(";")[0] !== "application/json" ||
    Number(request.headers.get("content-length")) > 6000
  )
    return failure("request", 400);
  let stage = "payload";
  try {
    const raw = await request.text();
    if (raw.length > 5000) return failure("size", 413);
    const questions = validateInput(JSON.parse(raw));
    if (!questions) return failure("private", 400);
    if (
      !process.env.OPENAI_BASE_URL ||
      !process.env.NETLIFY_AI_GATEWAY_KEY ||
      !process.env.OPENAI_API_KEY
    )
      return failure("offline");
    stage = "storage";
    if (
      !(await reserve(
        getStore({ name: "flowdesk-inference-slots", consistency: "strong" }),
      ))
    )
      return failure("limit", 429);
    stage = "provider";
    const client = new OpenAI({ maxRetries: 0, timeout: 9500 });
    const response = await client.responses.create(prompt(policies, questions));
    const result = verifiedAnswer(response.output_text, policies, questions);
    return result ? json(result) : failure("unchecked", 422);
  } catch (e) {
    // Do not log customer messages, completion payloads, auth or request URLs.
    if (stage === "payload") return failure("request", 400);
    if (stage === "storage") return failure("storage");
    return failure(
      [401, 403].includes(e?.status)
        ? "configuration"
        : e?.status === 429
          ? "limit"
          : e?.status === 400
            ? "parameters"
            : e?.status === 404
              ? "model"
              : "unavailable",
    );
  }
};
export const config = {
  path: "/api/support",
  method: "POST",
  rateLimit: {
    action: "rate_limit",
    aggregateBy: "ip",
    windowSize: 60,
    windowLimit: 6,
  },
};
