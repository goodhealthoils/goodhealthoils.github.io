# Good Health Oils website - instructions for Claude

This repo is the website for Good Health Oils, LLC (Stephne Hilgendorf, dōTERRA Diamond Wellness Advocate).
Stephne updates it by sending Claude short prompts, often from her phone. She is on US Eastern time (the cloud
computer's clock is UTC - check `TZ=America/New_York date` before saying "today"). Make the change, run `python3 build.py`
to check it builds with no WARNING lines, then commit to `main` and push. GitHub Actions publishes in about a minute.

## Golden rules
- In visible text always write the brand as **dōTERRA** (with the ō), never "doTERRA". Links and file names stay lowercase `doterra`.
- Every doterra.com link ends with `?OwnerID=88739` (her referral ID). link.doterra.com short links are already hers.
  doTERRA sometimes moves pages, and its redirects DROP the OwnerID (e.g. `/US/en/shop-home` -> `/US/en/shop`). Open new
  links in a browser and use the final address so `?OwnerID=88739` survives.
- Promotions are content only - edit YAML in `content/`, not the templates, unless she asks for a design change.
- Never invent prices, PV, dates or terms. Use doterra.com/US/en/promotions, the doTERRA Digital Marketing Kit, or OneDrop.
  If something is unknown, leave it out and tell her.
- Images go in `assets/img/...` as .webp (max ~1400px wide, quality ~86). Keep file names lowercase-with-dashes.
- Pictures open their link in a new tab (the templates handle this when an item has a `url`).
- Keep her voice: warm, upbeat, simple sentences.

## Where things live
| What | File |
|---|---|
| Name, contact links, nav menu | `content/site.yml` |
| Home always-on cards (Yearly Renewal, Refer a Friend) | `content/home.yml` |
| Promotions (one file each) | `content/promos/*.yml` |
| Newsletter page | `content/newsletter.yml` |
| Shop products | `content/shop.yml` |
| Learn videos | `content/learn.yml` |
| About / How To Use / 90 Day Reset | `content/about.yml`, `content/how-to-use.yml`, `content/90-day-reset.yml` |
| Shop by Concern (home buttons + collapsible Shop page sections) | `content/concerns.yml` (`home_buttons` sets the home order; `bundle` = name shown) |
| Join page (/join/) | `content/join.yml` (New Member Promos come from the current monthly file) |
| Free Guides (Learn page) | `guides:` in `content/learn.yml` (covers in `assets/img/guides/`) |
| "Why dōTERRA" (About page, above the bio) | `why:` in `content/about.yml` |
| Overstock page, at /overstock/ but not in the menu or search yet (`python3 build.py --drafts` shows sample items) | `content/overstock.yml`, `templates/overstock.html` |
| Colors and fonts | `assets/css/site.css` (tokens at the top) |
| Chat bubble (AI helper + "Message Stephne") | `content/site.yml` -> `chat:` (on/off, welcome, suggestions); bot rules in `worker/src/index.js`; setup in `worker/README.md`. It learns from `content/` automatically on every build. |

## The three kinds of promotion
Each file in `content/promos/` has `type:` and `show_on_home:`.
1. `monthly` - Product of the Month and regular offers. Fields: `month`, `banner`, `intro`, `items`, `footnote`, optional `banner_options`,
   `ltos` (Ongoing Limited-Time Offers section) and `new_member` (New Member Promos section), each with `title`, `intro`, `items`.
   Only ONE monthly file should have `show_on_home: true`. Each month: copy last month's file to `YYYY-MM-monthly.yml`,
   update it, and set the old one to `show_on_home: false` (keep it as an archive).
2. `seasonal` - holiday or seasonal collections. Shows on the home page as one big picture that opens its own detail
   page (`/promos/<slug>/`) in a new tab. Fields: `home_card`, `detail` (title, subtitle, hero_image, intro, links, items).
3. `bogo` - BOGO week. Same shape as seasonal, plus `detail.ebook`. The one with `show_on_home: true` lives at **/bogo/**.
   Dates: `show_from` (page + home picture appear, says "BOGO's coming <day>!"), `start`/`end` (sale days, deals show),
   then "BOGO's have Ended" with the eBook still on top; `show_until` = last day on the home page. After the sale the
   home page BOGO section turns into an eBook card ("Your BOGO products are on the way!") until `show_until`.
   Home page placement: during the sale week (`start`-`end`) the BOGO section is at the very TOP, above the month's
   promotions; before the sale ("coming") and afterward (eBook) it sits at the BOTTOM of the page.
   Build a new one with the `bogo` skill (`/bogo`, in `.claude/skills/bogo/`).
Turn a section on or off with `show_on_home: true|false`. Optional `start`/`end` also auto-hide by date.
Item fields: `title`, `subtitle`, `image`, `url`, `text` (longer description), `caption`, `price`, `sold` (burgundy line under the price, e.g. "40% sold as of Nov 10"), `status` (red ribbon, e.g. "SOLD OUT"), `availability`.

## Search (Learn and Shop pages)
Both pages filter as you type, matching each card's visible text plus hidden `keywords:`. When you add a shop product,
concern, guide or video, give it a few plain-word `keywords:` people might search for (e.g. Lavender: "calm sleep relax
skin stress"). Avoid disease claims in keywords too.

## Quick prompts and what to do
- "Mark Winterberry sold out" -> add `status: SOLD OUT` to that item in the active holiday file.
- "Turn on BOGO" / "Hide the holiday section" -> flip `show_on_home`.
- "/bogo" or "a new BOGO is coming" -> follow the `bogo` skill.
- "Change the Product of the Month to X" -> edit the first item in the active monthly file.
- "Use banner option B" -> copy that option's image to the monthly `banner.image`.
- "Add a product to the shop" -> add to the right section in `content/shop.yml`; ask for the price/link if not given.

## Monthly update (first of the month)
A scheduled task ("Monthly website update") starts it at 3:38 am Eastern on the 1st; it drafts on a `monthly-update-YYYY-MM`
branch and waits for her "approved" before publishing.
Follow the `monthly-website-update` skill (`.claude/skills/monthly-website-update/`): December-style update of the home page
promotions (3 banner options from the doTERRA Digital Marketing Kit), the newsletter page (printable newsletter from the DMK
"Monthly Materials" album, plus its text version) and a price/stock/OwnerID check of the Shop page. Always show her a
mockup and wait for her OK before publishing. OneDrop (sign-in, being phased out) is only a fallback she supplies images from.
Helpers: `.claude/tools/dmk.py` (DMK browse/download), `.claude/tools/shop_check.py` (Shop page check) and
`.claude/tools/a11y_check.py` (accessibility check).

## Accessibility rules (WCAG 2.1 AA - keep every update compliant)
- **Check every time.** With either skill (and after any design change), run `python3 .claude/tools/a11y_check.py`
  after `build.py` and before publishing; it must say "All pages pass." Fix anything it flags. Tell Stephne the result.
- **Small labels are pill tags.** `.kicker` = gold pill (#b8975a background, #2f2a36 text). Holiday/seasonal promos set
  `kicker_style: holiday` in their YAML for the red pill (#8e1b2c background, white text) on their page and home feature.
  Never put gold (#b8975a) text on the light background - gold is only for pill backgrounds and decorative lines.
- **Promo pictures need real alt text.** Give every promo item (and `featured`, `home_card`) an `alt:` with the product
  name, size, a few words about the photo, and any price/PV/dates shown in the image or on the card, e.g.
  `alt: "Winterberry Festive Blend 15 mL, holiday photo with plaid ribbon. Wholesale $32.00."` Hero images use `hero_alt:`.
  Never invent prices - use the ones in the picture or already on the card.
- **Newsletter text version.** Each month, fill in `text:` in `content/newsletter.yml` (headings, paragraphs, bullets) with
  everything the newsletter images say. It shows under the images as "Read this newsletter as text".
- **Heading levels.** One `<h1>` per page; don't skip levels. Cards directly under a page's `<h1>` use `card(..., h=2)`;
  the `.card-title` class keeps the look the same whatever the tag. Style headings by class, never by tag.
- **New-tab links** get hidden " (opens in new tab)" text automatically (`mark_new_tab_links` in build.py) - keep using
  `target="_blank"` and the `ext()` macro; no visible arrows needed.
- Other built-ins to keep: the "Skip to main content" link, `<main id="main">`, the BOGO bar inside `<header>`,
  `aria-label` on navs ("Main menu", "Topics") and on Learn video links ("Play video: <title>"), and the
  `.visually-hidden` class for text meant only for screen readers.

## Known gaps
- 90 Day Reset: Month 3 Checklist and About use the same document.
