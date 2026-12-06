import { fallbackMessages, type FallbackLanguage, type FallbackTone } from "@amma/engine";
import { useAmmaStore } from "../state/store";
import { auth } from "./firebase";
import { apiPost } from "./api";

const cache = new Map<string, string>();

const toneMap: Record<string, FallbackTone> = {
  Sweet: "gentle",
  Firm: "firm",
  "Angry-but-loving": "alarm",
  Worried: "worried",
};

export async function generateAmmaText(
  event: string,
  tone: "Sweet" | "Firm" | "Angry-but-loving" | "Worried" = "Sweet"
) {
  const { profile } = useAmmaStore.getState();

  const language = (
    ["en", "te", "hi", "tenglish"].includes(profile.language)
      ? profile.language
      : "en"
  ) as FallbackLanguage;

  const key = `${language}:${tone}:${event}:${new Date().toLocaleDateString()}`;

  if (cache.has(key)) return cache.get(key)!;

  const options = fallbackMessages(language, toneMap[tone]);
  const fallback = options[(new Date().getDay() + event.length) % options.length];

  if (auth?.currentUser) {
    try {
      const result = await apiPost<{ text: string }>("messages", {
        name: profile.name || "kanna",
        event: event.slice(0, 100),
        time: new Date().toLocaleTimeString(),
        language,
        tone,
      });

      const text = result.text?.trim();

      if (text && text.split(/\s+/).length <= 34) {
        cache.set(key, text);
        return text;
      }
    } catch {
      // A reviewed offline fallback is always available.
    }
  }

  cache.set(key, fallback);
  return fallback;
}
