---
name: monthly-website-update
description: Update goodhealthoils.com for a new month - December, January, etc. Puts the month's dōTERRA promotions on the home page (banner with 3 style options, Product of the Month and offer cards, Ongoing LTOs, New Member Promos), replaces the newsletter page with the month's printable newsletter plus its text version, and checks every Shop page product's price, stock and referral link against doterra.com. Shows Stephne a mockup and waits for her OK before publishing. Use when she says "monthly website update", "it's a new month", or "update the site with <month>'s promotions".
---

# Monthly website update

Stephne runs this on or after the 1st of each month, often from her phone. Keep replies warm, short and plain.
Read `CLAUDE.md` first: golden rules (`?OwnerID=88739` on every doterra.com link, write dōTERRA, never invent prices, PV,
dates or terms) and the **Accessibility rules** (pill tags, real alt text with prices, newsletter text version, headings).

**Never publish without her OK.** Build everything, show her a mockup (step 6), then commit and push to `main` only after
she approves.

Her time zone is US Eastern; the cloud computer is on UTC, so check `TZ=America/New_York date` before saying "today".

## Sources (in this order)
1. **Offers - doterra.com/US/en/promotions?OwnerID=88739.** It has bot protection: read it with Playwright (headless
   Chromium, desktop Chrome user agent), not curl. Note each offer's exact wording, dates, PV levels and "while supplies
   last" terms.
2. **Graphics and newsletter - doTERRA Digital Marketing Kit (DMK)**, public Canto site. Use the helper:
   ```
   python3 .claude/tools/dmk.py children SG4IU         # "-Monthly Promotions-" folder: this month's galleries
   python3 .claude/tools/dmk.py list SG4IU Banner      # wide banners: "<Month> <Year>-Promo-Social Media-US-English-Banner-0N"
   python3 .claude/tools/dmk.py list SG4IU "<Month> POM"   # Product of the Month graphics
   python3 .claude/tools/dmk.py list SG4IU Post        # square social posts for the offer cards
   python3 .claude/tools/dmk.py get <ASSET_ID> assets/img/promos/YYYY-MM/<name>.webp 1000
   ```
   Gallery names change every month (e.g. "- Product of the Month - Breathe 5 mL", "200 PV - Frankincense 15 mL"), so
   hunt them down with `children SG4IU`. The top-level `folders` listing also shows them.
   - **Newsletter:** inside "-Monthly Promotions-" find the album named like **"Monthly Materials"** (the name can change).
     `python3 .claude/tools/dmk.py docs <ALBUM_ID>` lists "<Month> <Year>-Printable Newsletter-US-English" PDF; download it
     with `getdoc`. (In Dec 2026 the top-level "Monthly Printable Newsletter" album was locked; Monthly Materials worked.)
3. **OneDrop** (onedropdesigns.com, paid, sign-in, being phased out): Claude can't sign in. Use only if the DMK has nothing
   usable, and ask Stephne to download and send the images.

Network: the cloud environment allows www.doterra.com, media.doterra.com, doterra.canto.com, d2hqlhbe1d8j2s.cloudfront.net,
d3opzdukpbxlns.cloudfront.net, issuu.com and www.goodhealthoils.com. If something new is blocked, tell her which site and
ask before adding it.

## Steps
1. **Read the offers** (source 1) and **find the DMK galleries** (source 2).
2. **Home page promotions.** Copy last month's `content/promos/YYYY-MM-monthly.yml` to the new month, and set the old one to
   `show_on_home: false` (keep it as an archive). Fill in:
   - `month`, `intro` (one warm sentence, her voice), `footnote` (the smaller offers: holiday/LTO items, new products,
     bundles, new-member gifts, with their terms) and a `# Sources:` comment.
   - `banner_options` A/B/C: the 3 DMK banners for the month (1400px wide), each with a short style note. Favor holiday
     or seasonal ones; she likes upscale casual elegant, but mix it up. Copy her favorite (or your pick until she
     chooses) to `banner.webp`. They show at `/promos/YYYY-MM-monthly/banner-options/`.
   - `items`: one card per main offer, usually Product of the Month first, then the PV gift, then a featured LTO or
     new product. Use square DMK posts that name the product (1000px). Each card has `title`, `subtitle` (the offer in a
     few words with dates/PV), `text` (the offer in full, from doterra.com), `url` (product page with OwnerID), and
     `alt` (product, size, what the photo shows, and any price/PV/dates in the image). Add `price` only when a source
     gives it (e.g. the newsletter's "Wholesale $44.00 | PV 44").
   - Open every new doterra.com link in Playwright and keep the final address, so OwnerID survives redirects.
   - `ltos:` **Ongoing Limited-Time Offers** (home page section). In "-Monthly Promotions-" open the **"On Going LTOs"**
     folder (`children SG4IU`, then `children <id>`): one gallery per LTO, named "LTO - <product>". Compare with last
     month: add new ones, drop ones that are gone, refresh prices. For each, use its `...-Pricing-...Post` graphic (it
     prints Retail/Wholesale/PV), set `title`, `price` ("Wholesale $X (Y PV)" as printed), `alt` (with the prices), and a
     `url` you have opened in Playwright (fall back to the promotions page with OwnerID if you can't find the product page).
     Don't repeat an LTO as a monthly card.
   - `new_member:` **New Member Promos** (home page section, with a "Create Your Account" button to
     https://referral.doterra.me/88739). In "-Monthly Promotions-" open the **"New Member"** album: it has a
     "New Member-Promos-...-Carousel-<Month>-1..5" set. Slide 1 is a title; use slides 2-5 as the cards (one per PV level),
     with `title`, `subtitle`, `text` and `alt` written from exactly what each slide says. Set `home_highlight` to the title of
     the card to feature on the home page (Stephne chose the 150 PV free-gift card in Dec 2026); all cards show on /join/. Tell her what changed from last
     month.
3. **Newsletter page** (`content/newsletter.yml`). Download the month's printable newsletter PDF to
   `assets/docs/newsletter-YYYY-MM.pdf`. Turn each page into an image:
   `pdftoppm -r 190 -png newsletter.pdf pg`, then save each as `assets/img/newsletter/YYYY-MM/page-N.webp` (1545px wide,
   quality 86). Set `title`, `pdf`, `pages` (each linking to the promotions page with OwnerID), and rewrite `text:` with
   everything the newsletter says (`pdftotext -layout` helps; check it against the page images). Keep the home page's
   "Read the <month> newsletter" link on; if no newsletter is available yet, set `newsletter_link: false` in the monthly
   file and tell her.
4. **Shop page check.**
   - **Prices:** download doTERRA's price list, which they keep up to date:
     https://media.doterra.com/us/en/forms/product-guide-quick-reference.pdf (`curl` it, then `pdftotext -layout`). Each row
     is name, item number, retail, **wholesale**, PV, size. The Shop page shows **wholesale** prices: compare every product
     in `content/shop.yml` with its wholesale price (match name AND size) and update any that changed. Note the PDF's date.
     Bundles and kits behind link.doterra.com short links are usually not on the list; leave their prices alone.
   - **Not on the price list?** For every Shop product you can't find on the list (except the link.doterra.com bundles):
     1. Search doterra.com for it by hand in Playwright (`https://www.doterra.com/US/en/search?text=<name>&OwnerID=88739`,
        or open its product link) and note whether it still exists and what wholesale price the page shows.
     2. **Tell Stephne before publishing**: list each one with what you found, and ask whether it is still available and
        whether the price still matches. Don't change or remove it until she answers.
     (Dec 2026: she confirmed On Guard Cleaner Concentrate 12 fl oz $18.00 and the Laluz Diffuser + Lavender + Lemon
     bundle $68.50 are still available at those prices, though neither is on the price list.)
   - **Stock and links:** `python3 .claude/tools/shop_check.py <scratch dir>` checks that each product page still has
     "Add to Bag" and keeps OwnerID, and that the bundle short links still forward. doterra.com's bot blocker answers 403
     after too many page visits: if most products come back 403, stop and run it once more later (an hour or more), never in
     a loop. Prices from the PDF are enough to finish the update.
   - For anything missing from the price list, out of stock, discontinued or broken, **ask her** before removing it.
5. `python3 build.py`, with no WARNING lines.
6. **Mockup for approval.** Serve `_site` locally (`python3 -m http.server` from `_site`) and take screenshots with
   Playwright at deviceScaleFactor 2: the home page promotions, Ongoing LTOs and New Member sections (desktop and phone), each banner option
   (`/promos/YYYY-MM-monthly/banner-options/`), the newsletter page, and the Shop page if prices changed. Send them with
   SendUserFile (`display: render`) and list what changed, which banner is in place, the shop check results, and anything
   you couldn't confirm. Wait for her OK and any changes.
7. **Accessibility check (every time, before publishing).** After `python3 build.py`, run
   `python3 .claude/tools/a11y_check.py` (WCAG 2.1 AA + best practices, axe-core) on every main page plus the current
   holiday page. It must say "All pages pass." Fix anything it flags, rebuild and run it again. Tell Stephne the result.
8. **Publish** once she approves: commit ("<Month> <Year> monthly update") and push to `main` (see CLAUDE.md). Wait for
   www.goodhealthoils.com to show the change, then tell her it's live.
