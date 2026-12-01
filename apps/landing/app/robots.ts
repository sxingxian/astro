import type { MetadataRoute } from "next";
import { SITE } from "@/content/structured";

export const dynamic = "force-static";

/**
 * /robots.txt: every search engine (Googlebot, Bingbot, Yahoo's Slurp) may crawl the landing page. /admin isn't
 * listed: naming it here would point people at it, and it already answers "noindex" behind Cloudflare Access.
 */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/" }, sitemap: `${SITE}/sitemap.xml` };
}
