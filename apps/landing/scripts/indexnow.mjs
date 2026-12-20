// Post-deploy step: tells IndexNow search engines (Bing, which also feeds Yahoo, plus Yandex, Naver, Seznam and Yep)
// that both landing pages may have changed, so they recrawl soon. Google doesn't take part; it reads the sitemap.
// The key isn't a secret: IndexNow checks it against public/<key>.txt on the site. Never fails the deploy.
import { pathToFileURL } from "node:url";

export const KEY = "d530c086027c1278ea293d1e233f6e4e";
export const HOST = "astro.midnightpoetry.studio";
// Every page of the landing site, in both languages (content/site.ts pageHref).
export const URLS = ["/", "/tarot/", "/oracle-cards/", "/guidance-cards/", "/zi-wei-dou-shu/"].flatMap((p) => [`https://${HOST}${p}`, `https://${HOST}/zh${p}`]);
const ENDPOINT = "https://api.indexnow.org/indexnow";

/** Returns 0 whatever happens: a search engine being slow or down must never block a release. */
export async function run({ fetchFn = fetch, log = console, env = process.env } = {}) {
  if (env.INDEXNOW === "off") {
    log.log("indexnow: INDEXNOW=off, skipped");
    return 0;
  }
  const body = { host: HOST, key: KEY, keyLocation: `https://${HOST}/${KEY}.txt`, urlList: URLS };
  try {
    const res = await fetchFn(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000)
    });
    // 200 = accepted, 202 = accepted and the key is still being checked.
    if (res.status === 200 || res.status === 202) log.log(`indexnow: told search engines about ${URLS.length} pages (${res.status})`);
    else log.warn(`indexnow: answered ${res.status}; search engines will still find the pages through the sitemap`);
  } catch (e) {
    log.warn(`indexnow: couldn't reach ${ENDPOINT}: ${e instanceof Error ? e.message : e}`);
  }
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) process.exitCode = await run();
