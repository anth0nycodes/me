/**
 * Saves each case study's cover art (components/case-study/covers) as the 16:9 image its Work card
 * shows, at `public/case-studies/covers/<slug>.png`. The art is drawn as SVG at 1400×788 and
 * captured at 2x, so it stays sharp at any card size.
 *
 * Needs the dev server running. Usage:
 *   pnpm covers                        every cover
 *   pnpm covers tracemark              only these slugs
 *
 * Set BASE_URL to capture from somewhere other than http://localhost:3000.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const OUT_DIR = path.resolve("public/case-studies/covers");

// the covers' slugs, read from the registry so this list never drifts from it
const registry = await readFile(path.resolve("components/case-study/covers/index.ts"), "utf8");
const known = [...registry.matchAll(/^\s+"?([\w-]+)"?: \w+Cover,$/gm)].map(([, slug]) => slug);
const requested = process.argv.slice(2);
const slugs = requested.length ? requested : known;

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1400, height: 788 },
  deviceScaleFactor: 2,
});

for (const slug of slugs) {
  const page = await context.newPage();
  await page.goto(`${BASE_URL}/covers/${slug}`, { waitUntil: "networkidle" });
  // keep the dev tools badge out of the shot, and give the art the whole width: the page keeps a
  // scrollbar's space by default, which would letterbox it
  await page.addStyleTag({
    content: "nextjs-portal { display: none !important; } html { scrollbar-gutter: auto !important; overflow: hidden !important; }",
  });
  // the faces and the embedded images, before the shot
  await page.evaluate(async () => {
    await document.fonts.ready;
    const images = [...document.querySelectorAll("svg image")];
    await Promise.all(
      images.map(
        (image) =>
          new Promise((resolve) => {
            const probe = new Image();
            probe.onload = probe.onerror = resolve;
            probe.src = image.getAttribute("href");
          })
      )
    );
  });
  await page.waitForTimeout(500);
  const file = path.join(OUT_DIR, `${slug}.png`);
  await page.screenshot({ path: file });
  console.log(`saved ${path.relative(process.cwd(), file)}`);
  await page.close();
}

await browser.close();
