import { useEffect, useState } from "react";
import { postJson, type ApiResult } from "@/lib/client";
import { launchData } from "./telegram";

export type TgFeature = "ziwei" | "numbers";
export type TgState = { status: "loading" } | { status: "ok"; token: string } | { status: "outside" | "off" | "failed" };

/**
 * Who is asking, for a /tg page: Telegram's launch data goes to the data Worker, which asks the bot's side (Metadosi)
 * and answers with a 30-minute token. The token lives in this page's memory only.
 */
export function useTgSession(feature: TgFeature): TgState {
  const [state, setState] = useState<TgState>({ status: "loading" });
  useEffect(() => {
    const launch = launchData();
    const bot = Number(new URLSearchParams(window.location.search).get("b"));
    if (!launch || !Number.isSafeInteger(bot) || bot <= 0) return void setState({ status: "outside" });
    let live = true;
    void postJson<{ token?: string }>("/api/tg/session", { bot, feature, initData: launch.initData }).then((r) => {
      if (!live) return;
      if (r.ok && typeof r.data.token === "string") setState({ status: "ok", token: r.data.token });
      else setState({ status: r.status === 404 ? "off" : r.status === 401 ? "outside" : "failed" });
    });
    return () => {
      live = false;
    };
  }, [feature]);
  return state;
}

/** A request with the page's token. */
export const tgPost = <T,>(path: string, token: string, body: unknown): Promise<ApiResult<T>> => postJson<T>(path, body, { authorization: `Bearer ${token}` });
