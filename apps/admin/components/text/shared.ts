"use client";

import type { ApiResult } from "@/lib/client";

/** The business details a legal page can use, as Site settings names them. */
const DETAIL_NAMES: Record<string, string> = {
  business_name: "Business name",
  business_uen: "UEN",
  business_address: "Business address",
  dpo_name: "Data protection officer",
  dpo_email: "Data protection email",
  support_email: "Support email"
};

/** What to tell someone when a text route refuses. */
export function textError(res: ApiResult): string {
  switch (res.data.error) {
    case "too_soon":
      return "You can publish again in 2 minutes.";
    case "too_long":
      return "That's longer than this text allows.";
    case "placeholders":
      return "Keep every {placeholder} from the default, and add no new ones.";
    case "invisible_chars":
      return "Remove hidden or direction-changing characters.";
    case "links":
      return "Emails can't contain web addresses; links are added by Astro.";
    case "line_breaks":
      return "This text has to stay on one line.";
    case "not_found":
      return "Nothing has been published yet.";
    case "control_chars":
      return "Use plain text only (no tabs or hidden characters).";
    case "empty":
      return "Write something, or use the default.";
    case "invalid_override":
      return "A draft no longer fits its rules. Open it and fix it, or use the default.";
    case "missing_details": {
      const missing = Array.isArray(res.data.missing) ? (res.data.missing as string[]) : [];
      const names = missing.map((m) => DETAIL_NAMES[m] ?? m).join(", ");
      return `This page uses business details that aren't filled in yet${names ? ` (${names})` : ""}. Add them in Site settings → Business details, then publish.`;
    }
    case "forbidden":
      return "Your role can't do that.";
    case "network":
      return "Couldn't reach the portal. Check your connection and try again.";
    default:
      return "Something went wrong. Please try again.";
  }
}

const PLACEHOLDER = /\{([a-z][a-z0-9_]*)\}/g;
// Line breaks are fine; other control characters aren't (the same rule the server applies).
// eslint-disable-next-line no-control-regex -- matching control characters is the point
const CONTROL = /[\u0000-\u0009\u000B\u000C\u000E-\u001F\u007F]/;

/** The checks the editor shows as you type. The server checks again on save and publish. */
export function checkText(value: string, max: number, placeholders: readonly string[], multiline = true) {
  const used = [...new Set([...value.matchAll(PLACEHOLDER)].map((m) => m[1]!))];
  const missing = placeholders.filter((p) => !used.includes(p));
  const extra = used.filter((p) => !placeholders.includes(p));
  const length = value.length;
  const plain = !CONTROL.test(value) && (multiline || !/[\r\n]/.test(value));
  const empty = value.trim() === "";
  return { length, tooLong: length > max, plain, missing, extra, empty, ok: !empty && length <= max && plain && missing.length === 0 && extra.length === 0 };
}

export const changes = (n: number) => `${n} change${n === 1 ? "" : "s"}`;
