import type { MetadataRoute } from "next";
import { siteConfig } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/sign/", "/partner-portal", "/dashboard/", "/refer/"] }, sitemap: `${siteConfig.url}/sitemap.xml`, host: siteConfig.url };
}
