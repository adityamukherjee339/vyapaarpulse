import { GoogleGenAI } from "@google/genai";

const apiKey = process.env.GEMINI_API_KEY;
const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

export const hasGemini = Boolean(apiKey);

type Part = { text: string } | { inlineData: { mimeType: string; data: string } };

let ai: GoogleGenAI | null = null;
function getClient() {
  if (!apiKey) return null;
  return (ai ??= new GoogleGenAI({ apiKey }));
}

/**
 * Ask Gemini for strict JSON. Returns null when no key is set or the call/parse fails,
 * so callers can fall back to demo logic and the prototype never breaks on stage.
 */
export async function geminiJson<T>(parts: Part[]): Promise<T | null> {
  const client = getClient();
  if (!client) return null;
  try {
    const res = await client.models.generateContent({
      model: MODEL,
      contents: [{ role: "user", parts }],
      config: { responseMimeType: "application/json", temperature: 0.2 },
    });
    const text = (res.text ?? "").replace(/```json|```/g, "").trim();
    return JSON.parse(text) as T;
  } catch (e) {
    console.warn("[gemini] call failed, using demo fallback:", (e as Error)?.message ?? e);
    return null;
  }
}
