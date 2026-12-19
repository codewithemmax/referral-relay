// The six agentic websites in this repo. Every script reads this list.
//
// Each site is its own origin (its own Cloudflare Pages project in production, its own
// host name and port locally), because the runtime shows a consent card only when a
// partner's origin differs from the page's (runtime/runner.js, requiresThirdPartyApproval).
//
// Locally, the runtime mirrors a saved key into a cookie per host name (runtime/byok.js).
// So the clinic, where the visitor enters a key, gets 127.0.0.1 to itself, and the five
// partners share localhost (a key saved on one partner page reaches only the other
// partners, all ours, and only on this machine). No site needs IPv6.

export type FontFamily = {
  /** The @fontsource package name, without the scope. */
  pkg: string;
  /** The CSS font-family name. */
  family: string;
  weights: number[];
  /**
   * Optional ascent-override and descent-override, in % of the em. Give them when the
   * font's own metrics put its capitals off the middle of a line box.
   */
  metrics?: { ascent: number; descent: number };
};

export type Site = {
  id: string;
  name: string;
  /** The network name: the .hocon file name and the last part of the network URL. */
  network: string;
  role: "clinic" | "hospital" | "blood-bank" | "insurer";
  fonts: string[];
  dev: { host: "127.0.0.1" | "localhost"; port: number };
  /** The Cloudflare Pages project. Its https://<project>.pages.dev URL is confirmed in Phase 7. */
  pagesProject: string;
};

export const FONTS: Record<string, FontFamily> = {
  // Overpass's own metrics (ascent 88.3%, descent 38.3%, cap height 70.4%) leave more
  // room below the baseline than above the capitals, so text in buttons, tabs, pills and
  // badges sat 1 to 2.5 px high. These keep the same total (126.6%), so line heights do
  // not change, and move the capitals to the middle. 100% was measured from screenshots
  // of every control at 100%, 125% and 150% zoom: all within 0.5 px of centre.
  "overpass": { pkg: "overpass", family: "Overpass", weights: [400, 500, 600, 700], metrics: { ascent: 100, descent: 26.6 } },
  "overpass-mono": { pkg: "overpass-mono", family: "Overpass Mono", weights: [400, 500, 600], metrics: { ascent: 100, descent: 26.6 } },
  "source-serif-4": { pkg: "source-serif-4", family: "Source Serif 4", weights: [400, 600, 700] },
  "source-sans-3": { pkg: "source-sans-3", family: "Source Sans 3", weights: [400, 600, 700] },
  "public-sans": { pkg: "public-sans", family: "Public Sans", weights: [400, 600, 700] },
  "libre-franklin": { pkg: "libre-franklin", family: "Libre Franklin", weights: [400, 600, 700] },
  "barlow-condensed": { pkg: "barlow-condensed", family: "Barlow Condensed", weights: [600, 700] },
  "barlow": { pkg: "barlow", family: "Barlow", weights: [400, 500, 600] },
  "red-hat-display": { pkg: "red-hat-display", family: "Red Hat Display", weights: [600, 700] },
  "red-hat-text": { pkg: "red-hat-text", family: "Red Hat Text", weights: [400, 500] },
};

/** Latin and Latin Extended (Yoruba and Igbo names use letters such as ẹ, ọ and ṣ). */
export const FONT_SUBSETS = ["latin", "latin-ext"] as const;

export const SITES: Site[] = [
  {
    id: "referral-relay", name: "Referral Relay", network: "referral_relay", role: "clinic",
    fonts: ["overpass", "overpass-mono"],
    dev: { host: "127.0.0.1", port: 8080 }, pagesProject: "referral-relay",
  },
  {
    id: "ikoyi-teaching", name: "Ikoyi Teaching Hospital", network: "ikoyi_teaching", role: "hospital",
    fonts: ["source-serif-4", "source-sans-3"],
    dev: { host: "localhost", port: 8081 }, pagesProject: "rr-ikoyi-teaching",
  },
  {
    id: "mainland-general", name: "Mainland General Hospital", network: "mainland_general", role: "hospital",
    fonts: ["public-sans"],
    dev: { host: "localhost", port: 8082 }, pagesProject: "rr-mainland-general",
  },
  {
    id: "lekki-specialist", name: "Lekki Specialist Clinic", network: "lekki_specialist", role: "hospital",
    fonts: ["libre-franklin"],
    dev: { host: "localhost", port: 8083 }, pagesProject: "rr-lekki-specialist",
  },
  {
    id: "lagos-blood", name: "Lagos Blood Service", network: "lagos_blood", role: "blood-bank",
    fonts: ["barlow-condensed", "barlow"],
    dev: { host: "localhost", port: 8084 }, pagesProject: "rr-lagos-blood",
  },
  {
    id: "harbour-health", name: "Harbour Health Cover", network: "harbour_health", role: "insurer",
    fonts: ["red-hat-display", "red-hat-text"],
    dev: { host: "localhost", port: 8085 }, pagesProject: "rr-harbour-health",
  },
];

/** The URL a browser on this machine opens for a site in local development. */
export function devOrigin(site: Site): string {
  return `http://${site.dev.host}:${site.dev.port}`;
}

/** A site's address once deployed on Cloudflare Pages. */
export function liveOrigin(site: Site): string {
  return `https://${site.pagesProject}.pages.dev`;
}

/**
 * Demo mode's scripted model: a local bun server in `bun run dev`, and the clinic's own
 * Pages Function once deployed. The clinic's manifest names it with mock: true.
 */
export const DEMO_ROUTER = { dev: "http://127.0.0.1:8090/v1", live: "https://referral-relay.pages.dev/api/demo/v1" };

/** The demo notice every page shows, word for word. */
export const DEMO_NOTICE = "Demo with invented hospitals and data. Not for real emergencies.";
