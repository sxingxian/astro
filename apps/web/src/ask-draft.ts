/** Where the Ask form keeps its question in this tab, so it survives a cancelled checkout. */
export const ASK_DRAFT = "astro.ask.draft";

/** Once a question is paid for it's done: the next Ask starts empty. */
export function clearAskDraft() {
  try {
    sessionStorage.removeItem(ASK_DRAFT);
  } catch {
    /* private mode: nothing was kept */
  }
}
