// Live user counts for Tracemark, read from both store listings. The page is static, so these
// fetches revalidate it (ISR): the count refreshes at most every REVALIDATE seconds.
const REVALIDATE = 60 * 60 * 6;

const CHROME_URL =
  "https://chromewebstore.google.com/detail/mgckpdklnjeklihpmplgcfnhncifikjd?hl=en";
const FIREFOX_URL = "https://addons.mozilla.org/api/v5/addons/addon/tracemark/";

// last counts seen on each listing (2026-12-11), used when a store can't be reached so the total
// never drops to just one store's number
const FALLBACK = { chrome: 30, firefox: 2 };

// The Chrome Web Store has no public API. Its listing renders the count as
// `<span>30</span><span>users</span>` (class names are minified, so match on the text alone);
// large counts read like "1,000+"
async function getChromeUsers(): Promise<number | null> {
  try {
    const res = await fetch(CHROME_URL, {
      headers: { "User-Agent": "Mozilla/5.0", "Accept-Language": "en" },
      next: { revalidate: REVALIDATE },
    });
    if (!res.ok) return null;
    const html = await res.text();
    const match = html.match(/>([\d,]+)\+?<\/span><span[^>]*>users?</);
    return match ? Number(match[1].replace(/,/g, "")) : null;
  } catch {
    return null;
  }
}

// AMO shows average daily users as the "Users" figure on the listing
async function getFirefoxUsers(): Promise<number | null> {
  try {
    const res = await fetch(FIREFOX_URL, { next: { revalidate: REVALIDATE } });
    if (!res.ok) return null;
    const data: { average_daily_users?: unknown } = await res.json();
    return typeof data.average_daily_users === "number"
      ? data.average_daily_users
      : null;
  } catch {
    return null;
  }
}

export async function getTracemarkUsers() {
  const [chrome, firefox] = await Promise.all([
    getChromeUsers(),
    getFirefoxUsers(),
  ]);
  const counts = {
    chrome: chrome ?? FALLBACK.chrome,
    firefox: firefox ?? FALLBACK.firefox,
  };
  return { ...counts, total: counts.chrome + counts.firefox };
}
