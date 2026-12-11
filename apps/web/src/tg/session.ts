import { useCallback, useEffect, useState } from "react";
import type { ZiweiChart } from "@astro/ziwei";
import type { Timing } from "@astro/ziwei/engine";
import { localTimeZone, postJson, type ApiResult } from "@/lib/client";
import { launchData, openInvoice } from "./telegram";

export type TgFeature = "ziwei" | "numbers";
/** The Daily pass as the bot's side (Metadosi) sees it at launch, and its prices in Stars (null: not for sale to them). */
export interface TgPass {
  active: { endsOn: string; daysLeft: number } | null;
  prices: { 14: number | null; 30: number | null };
}
/** Zi Wei AI reading prices in Stars for this person (null: not for sale to them). */
export type TgReadings = { decade: number | null; year: number | null; question: number | null };
const NO_READINGS: TgReadings = { decade: null, year: null, question: null };
export type TgState = { status: "loading" } | { status: "ok"; token: string; pass: TgPass; readings: TgReadings } | { status: "outside" | "off" | "failed" };

interface SessionAnswer { token?: string; pass?: TgPass["active"]; prices?: TgPass["prices"]; readings?: TgReadings }

const botOf = () => Number(new URLSearchParams(window.location.search).get("b"));

function ask(feature: TgFeature): Promise<TgState> {
  const launch = launchData();
  const bot = botOf();
  if (!launch || !Number.isSafeInteger(bot) || bot <= 0) return Promise.resolve({ status: "outside" });
  return postJson<SessionAnswer>("/api/tg/session", { bot, feature, initData: launch.initData }).then((r) => {
    if (r.ok && typeof r.data.token === "string") {
      return { status: "ok", token: r.data.token, pass: { active: r.data.pass ?? null, prices: r.data.prices ?? { 14: null, 30: null } }, readings: r.data.readings ?? NO_READINGS };
    }
    return { status: r.status === 404 ? "off" : r.status === 401 ? "outside" : "failed" };
  });
}

/**
 * Who is asking, for a /tg page: Telegram's launch data goes to the data Worker, which asks the bot's side (Metadosi)
 * and answers with a 30-minute token and the person's Daily pass. The token lives in this page's memory only.
 * `refresh` asks again (after a payment).
 */
export function useTgSession(feature: TgFeature): { state: TgState; refresh: () => Promise<TgState> } {
  const [state, setState] = useState<TgState>({ status: "loading" });
  useEffect(() => {
    let live = true;
    void ask(feature).then((s) => live && setState(s));
    return () => {
      live = false;
    };
  }, [feature]);
  const refresh = useCallback(async () => {
    const s = await ask(feature);
    if (s.status === "ok") setState(s);
    return s;
  }, [feature]);
  return { state, refresh };
}

/** A request with the page's token. */
export const tgPost = <T,>(path: string, token: string, body: unknown): Promise<ApiResult<T>> => postJson<T>(path, body, { authorization: `Bearer ${token}` });

export type BuyOutcome = "paid" | "waiting" | "cancelled" | "paused" | "expired" | "failed";

/**
 * Buys a Daily pass: an invoice link from the bot's side, Telegram's payment sheet, then the session again until the
 * pass shows (the bot hears of the payment a moment after the sheet closes).
 */
export async function buyPass(feature: TgFeature, token: string, days: 14 | 30, refresh: () => Promise<TgState>): Promise<BuyOutcome> {
  const launch = launchData();
  if (!launch) return "expired";
  const r = await tgPost<{ link?: string }>("/api/tg/pass/invoice", token, { bot: botOf(), feature, initData: launch.initData, days });
  if (!r.ok || typeof r.data.link !== "string") return r.status === 401 ? "expired" : r.status === 409 ? "paused" : "failed";
  const closed = await openInvoice(r.data.link);
  if (closed === "cancelled") return "cancelled";
  if (closed === "failed") return "failed";
  for (let i = 0; i < 5; i++) {
    await new Promise((ok) => setTimeout(ok, 1500 * (i + 1)));
    const s = await refresh();
    if (s.status === "ok" && s.pass.active) return "paid";
  }
  return "waiting";
}

export type ZiweiScope = keyof TgReadings;
export type OrderOutcome = "sent" | "cancelled" | "support" | "limit" | "paused" | "expired" | "failed";

/**
 * Buys a Zi Wei AI reading: the finished chart and today's timing go to the data Worker (never the birth details),
 * which checks them and gets a Stars invoice from the bot's side; then Telegram's payment sheet. The reading itself
 * arrives later in the chat, so "sent" means paid (or the payment is still being confirmed).
 */
export async function orderZiwei(token: string, order: { scope: ZiweiScope; question: string; chart: ZiweiChart; timing: Pick<Timing, "decade" | "year">; locale: "en" | "zh" }): Promise<OrderOutcome> {
  const launch = launchData();
  if (!launch) return "expired";
  const r = await tgPost<{ link?: string }>("/api/tg/ziwei/order", token, {
    bot: botOf(), initData: launch.initData, scope: order.scope, question: order.scope === "question" ? order.question : "",
    chart: order.chart, timing: order.timing, timeZone: localTimeZone(), locale: order.locale
  });
  if (!r.ok || typeof r.data.link !== "string") {
    if (r.status === 401) return "expired";
    if (r.status === 422) return "support";
    return r.status === 409 ? (r.data.error === "limit" ? "limit" : "paused") : "failed";
  }
  const closed = await openInvoice(r.data.link);
  return closed === "paid" || closed === "pending" ? "sent" : closed === "cancelled" ? "cancelled" : "failed";
}
