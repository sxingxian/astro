"use client";

import { nextFrom } from "./sign-in-next";

const KEY = "astro-invite";
const TTL = 72 * 3600_000;

/** Keeps an invite token across sign-in, sign-up and email confirmation in this browser, for up to 72 hours. */
export function savePendingInvite(token: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ token, at: Date.now() }));
  } catch {
    /* storage can be unavailable (private mode); the link still works when opened again */
  }
}

export function pendingInvite(): string | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const { token, at } = JSON.parse(raw) as { token?: unknown; at?: unknown };
    if (typeof token !== "string" || typeof at !== "number" || Date.now() - at > TTL) return null;
    return token;
  } catch {
    return null;
  }
}

export function clearPendingInvite(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
}

const OFFER_KEY = "astro-offer";

/** Remembers, across signing in, that the person opened a role offer link (the offer itself is tied to their account). */
export function savePendingOffer(): void {
  try {
    localStorage.setItem(OFFER_KEY, String(Date.now()));
  } catch {
    /* storage can be unavailable; the email link still works when opened again */
  }
}

export function clearPendingOffer(): void {
  try {
    localStorage.removeItem(OFFER_KEY);
  } catch {
    /* nothing to clear */
  }
}

function hasPendingOffer(): boolean {
  try {
    const at = Number(localStorage.getItem(OFFER_KEY));
    return at > 0 && Date.now() - at < TTL;
  } catch {
    return false;
  }
}

/** Where to go after signing in: back to a pending invite or role offer, or Today. */
export const afterSignIn = () => (pendingInvite() ? "/invite" : hasPendingOffer() ? "/offer" : (nextFrom(window.location.search) ?? "/today"));
