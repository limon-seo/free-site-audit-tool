# Free Website SEO Audit Tool for Google Sheets

A free website crawler and SEO auditor that runs entirely inside **Google Sheets** with **Google Apps Script**. You don't need a server or software install, or a paid SEO tool.

It crawls a whole website (or a sitemap, or a list of URLs), checks **168 SEO features**, and writes the results to report tabs in your spreadsheet. The tabs include a dashboard with an **SEO score**, a **Health score** and an **AI discoverability score**.

It can also render **JavaScript websites** (React, Next.js, Vue, Angular) through free rendering services, and measure **Core Web Vitals** with Google's free PageSpeed Insights API.

---

## Table of contents

1. [What it checks](#what-it-checks)
2. [Installation (5 minutes)](#installation-5-minutes)
3. [Run your first audit](#run-your-first-audit)
4. [Crawl modes: whole website, sitemap or URL list](#crawl-modes)
5. [Optional: JavaScript rendering (React / Next.js / Vue)](#optional-javascript-rendering)
6. [Optional: Core Web Vitals (PageSpeed Insights API key)](#optional-core-web-vitals)
7. [Reading the reports](#reading-the-reports)
8. [Scores explained](#scores-explained)
9. [Menu reference](#menu-reference)
10. [Settings reference](#settings-reference)
11. [Customising issues and adding your own rules](#customising-issues-and-adding-your-own-rules)
12. [Exporting results](#exporting-results)
13. [Scheduled audits with email reports](#scheduled-audits-with-email-reports)
14. [Auditing another website](#auditing-another-website)
15. [Limits and quotas](#limits-and-quotas)
16. [Troubleshooting](#troubleshooting)
17. [FAQ](#faq)

---

## What it checks

| Area | Examples |
|---|---|
| **Technical SEO** | HTTP status codes, 4XX/5XX pages, redirect chains and loops, HTTPS and mixed content, canonical tags, robots.txt, XML sitemaps, noindex/nofollow, X-Robots-Tag, meta refresh, URL structure, trailing-slash and parameter duplicates, click depth, orphan pages, server response time, broken or large CSS/JS |
| **On-page** | Title and meta description (missing, empty, duplicate, length), H1 (missing, multiple, empty, duplicate), heading hierarchy, `lang` attribute, viewport, text-to-HTML ratio |
| **Content** | Thin content, empty pages, missing main content, exact and near-duplicate content, placeholder text (lorem ipsum), JavaScript-dependent content, content changes between audits |
| **Internal links** | Broken links, links to redirects, nofollow internal links, empty anchors, inlink/outlink counts, link distribution, important pages with few links, link opportunities |
| **External links** | Broken and redirected external links, nofollow / sponsored / ugc links |
| **Images** | Broken images, missing/empty/long alt text, file size, real vs displayed dimensions, format (WebP/AVIF), lazy loading, missing width/height |
| **Structured data** | JSON-LD / Microdata / RDFa detection, invalid JSON, missing `@context`/`@type`, invalid types and properties, required and recommended properties (Product, Article, Breadcrumb, Organization, LocalBusiness, FAQ, Event, Recipe, JobPosting…), value formats, duplicates, schema suggestions |
| **International** | hreflang codes, return links, self-reference, x-default, broken targets, hreflang/canonical conflicts, `lang` mismatch |
| **Performance** | LCP, INP, CLS, FCP, TTFB, Speed Index, Lighthouse score, heavy CSS/JS per page |
| **Social** | Open Graph and Twitter/X card tags, og:url vs canonical, broken og:image, duplicates |
| **AI discoverability** | robots.txt rules for 19 AI and search bots (GPTBot, ClaudeBot, PerplexityBot, Google-Extended…), live requests with bot user agents, firewall/challenge detection, content visible without JavaScript, llms.txt |

---

## Installation (5 minutes)

1. Create a new **Google Sheet** at [sheets.new](https://sheets.new).
2. Go to **Extensions → Apps Script**.
3. Delete the default code in `Code.gs`, then paste in the full contents of [`Code.gs`](Code.gs) from this repository.
4. Click **Save** (💾) and close the Apps Script tab.
5. **Reload** the Google Sheet. A new menu called **SEO Audit** appears after a few seconds.
6. Choose **SEO Audit → 1. Set up sheets**.
7. The first time you run it, Google asks for permission:
   - Click **Continue** and choose your Google account.
   - You'll see *"Google hasn't verified this app"*. This is normal for your own scripts. Click **Advanced → Go to (your project name) (unsafe)**.
   - Click **Allow**.

The script asks for these permissions:

| Permission | Why |
|---|---|
| Spreadsheets | write the reports |
| External requests | download the pages it audits |
| Drive | save exports |
| Email | send scheduled reports |
| Triggers | continue long audits automatically |

When setup is finished you'll have a **Settings** tab, plus **Issue Rules**, **Custom Rules**, **URL List**, **URL Details** and **Dashboard**.

---

## Run your first audit

1. Open the **Settings** tab.
2. Enter your website in **Start URL**, e.g. `https://www.example.com/`.
3. Optionally adjust **Max pages to crawl**. The default is 500.
4. Choose **SEO Audit → 2. Start new audit**.

**What happens next:**

- Google Apps Script stops any script after 6 minutes, so the audit runs in **~5-minute chunks**. It **continues automatically** about one minute later. You can close the spreadsheet while it runs.
- Cell **A1 of the Dashboard** shows live progress, e.g. `Paused at CRAWL (480 pages). Continues automatically in ~1 minute`.
- **SEO Audit → Audit status** shows the current stage, pages crawled and any notes.
- The **Crawl Log** tab fills up as pages are crawled.

**Audit stages:**

1. robots.txt and sitemap
2. crawling pages
3. site checks
4. CSS/JS/image checks
5. external and other link checks
6. AI bot tests
7. PageSpeed tests (only if you added an API key)
8. analysis and reports

When the Dashboard says **Finished**, start with **Dashboard → All Issues → Issues**.

**Typical duration** (sequential crawl):

| Site size | Approx. time |
|---|---|
| 100 pages | 2–5 minutes |
| 500 pages | 10–20 minutes |
| 2,000 pages | 35–60 minutes |

---

## Crawl modes

Choose the crawl mode in **Settings → Crawl mode**.

| Mode | What it audits | When to use |
|---|---|---|
| **Website** (default) | Starts at the Start URL, follows every internal link, then adds pages found in the sitemap | Full-domain or full-subdomain audit |
| **Sitemap** | Only the URLs listed in your XML sitemap(s) | Quick audit of the pages you want indexed |
| **URL list** | Only the URLs you paste into the **URL List** tab | Audit specific pages, a section, or pages from several domains |

**Related settings:**

- **Sitemap URL(s):** enter your own sitemap or sitemap index (one per line). Leave it empty to auto-detect it from robots.txt and `/sitemap.xml`.
- **Sitemap / URL list mode: also follow links:**
  - `Yes`: uses those URLs as starting points and keeps crawling the links found on them.
  - `No`: audits only those URLs.
- **URL List tab:**
  - Paste one URL per row in column A, starting at row 2, or use **File → Import** to load a CSV.
  - `https://` is added automatically if missing, and duplicates are ignored.

### Auditing a whole domain

| Setting | Value |
|---|---|
| Crawl mode | Website |
| Start URL | `https://www.yourdomain.com/` |
| Max pages to crawl | more than the number of pages on the site |
| Also crawl URLs from XML sitemap | Yes |
| Include subdomains | Yes only if `blog.yourdomain.com` etc. should be included |
| Exclude URLs matching | optional patterns to skip, e.g. `/wp-admin/`, `\?add-to-cart=`, `/tag/` |

### Auditing a single subdomain

Set **Start URL** to `https://blog.yourdomain.com/` and **Include subdomains** to `No`.

Only that subdomain is crawled. Links to the main domain are treated as external links: their status is checked, but they are not crawled.

---

## Optional: JavaScript rendering

Google Apps Script cannot run JavaScript itself. For sites built with **React, Vue, Angular or client-side Next.js**, the raw HTML can be an almost empty "app shell". The tool can send those pages to a free browser service that runs the JavaScript and returns the finished HTML.

**JavaScript rendering setting:**

| Value | Behaviour |
|---|---|
| **Off** | Never render |
| **Auto** (recommended) | Render only pages that look like JavaScript apps: an empty app shell, or very little text on a JS framework |
| **Always** | Render every page, up to "Max pages to render per audit" |

The tool still detects empty JavaScript app shells and reports them **even without a renderer**.

### Option A: Cloudflare Browser Rendering (free)

The free Workers plan includes **10 minutes of browser time per day** (roughly 100–150 pages), with no card required. When the daily limit is used up, Cloudflare returns HTTP 429 until the next UTC day. You are never charged.

1. Create a free account at [dash.cloudflare.com](https://dash.cloudflare.com). You don't need to add a website.
2. Copy your **Account ID**. It's in the account menu (**⋯ → Copy account ID**) or on the Workers & Pages overview page.
3. Create an API token:
   1. Go to **Profile → API Tokens → Create Token**.
   2. Choose **Start from scratch / Custom**, then **Start with an Account policy**.
   3. Add the permission **Account → Browser Rendering → Edit**. It may be listed as **Browser Run**.
   4. Select your account.
   5. Leave IP filtering empty, because Google's servers use changing IPs.
   6. Click **Create token**, then **copy it immediately**. It is shown only once.
4. Fill in Settings:

| Setting | Value |
|---|---|
| JavaScript rendering | Auto |
| Render provider | Cloudflare |
| Cloudflare account ID | your Account ID |
| Cloudflare API token | your token |
| Max pages to render per audit | 100 |

### Option B: Browserless (free)

The free plan includes **1,000 units per month** (about 1,000 page renders), with no card required. One unit is up to 30 seconds of browser time.

1. Sign up for the free plan at [browserless.io](https://www.browserless.io).
2. Copy the **API Key** from your account home page.
3. Note the endpoint shown in the example request, e.g. `production-sfo.browserless.io`.
4. Fill in Settings:

| Setting | Value |
|---|---|
| JavaScript rendering | Auto |
| Render provider | Browserless |
| Browserless API token | your API key |
| Browserless endpoint | `https://production-sfo.browserless.io` (or the one shown in your account) |
| Max pages to render per audit | 900 |

### Option C: Your own renderer

Set **Render provider** to `Custom`, and enter any URL that returns rendered HTML in **Custom render URL**, using `{url}` as the page URL placeholder. For example, use your own Puppeteer service on Google Cloud Run.

### Test the renderer

Choose **SEO Audit → Test JavaScript renderer on Start URL**. The popup shows:

- the raw HTML word and link count, and the detected framework
- whether Auto mode would render the page
- the rendered word count, title and H1

If the rendered word count is much higher than the raw one, the site depends on JavaScript and rendering is working.

### Where to see the results

- **Content tab:** the `JS rendered`, `Raw HTML words`, `Rendered words` and `Visible without JS` columns.
- **Issues:**
  - *Content depends on JavaScript*
  - *Rendered HTML differs from raw HTML*
  - *Inconsistent canonical*
  - *Content not visible without JavaScript*, which matters because most AI crawlers do not run JavaScript.

> **Keep your API keys private.** Don't commit a filled-in Settings tab or screenshots of your keys to GitHub. If a key is exposed, delete it and create a new one.

---

## Optional: Core Web Vitals

Core Web Vitals use Google's free **PageSpeed Insights API**. No billing is required.

1. Go to [console.cloud.google.com](https://console.cloud.google.com) and create a project, e.g. "SEO Audit".
2. Go to **APIs & Services → Library**, search for **PageSpeed Insights API** and click **Enable**.
3. Go to **APIs & Services → Credentials**, click **+ Create credentials** and choose **API key**.
   > Don't use "Help me choose". That wizard creates OAuth clients or service accounts, which this tool doesn't use.
4. Optional but recommended:
   - Under **API restrictions**, choose **Restrict key** and tick only **PageSpeed Insights API**.
   - Leave **Application restrictions** as **None**.
5. Copy the key (it starts with `AIza…`). Then, in **Settings**:

| Setting | Value |
|---|---|
| PageSpeed Insights API key | your key |
| Pages to test with PageSpeed | 5–20 (homepage + most important pages) |
| PageSpeed strategy | `mobile`, `desktop` or `both` |

**Results:**

- The **Performance** tab shows the Lighthouse score, LCP, INP, CLS, FCP, TTFB, Speed Index, Total Blocking Time, page weight and top optimisation opportunities.
- The Dashboard shows a summary.

**Good to know:**

- **Field data** (real Chrome users, the CrUX columns) appears only if the site has enough traffic. Otherwise lab data is used.
- **INP** exists only as field data.
- Each test takes 10–30 seconds.

---

## Reading the reports

| Tab | What it shows |
|---|---|
| **Dashboard** | Visual report: audit summary, score gauges (SEO, Health, AI), crawled-pages breakdown, error distribution donut, Core Web Vitals bars, score by category, on-page SEO analysis cards, What's new, Top issues, status codes, indexability and score history chart |
| **All Issues** | One row per issue type: severity, URLs affected, change since the last audit, how to fix |
| **Issues** | One row per issue per URL, with details (filterable) |
| **Pages** | Page explorer: 45+ SEO columns for every crawled URL |
| **Links** | Every internal and external link, with anchor text, rel and target status |
| **Redirects** | Internal and external redirects, chains, loops and final status |
| **Indexability** | Indexable / non-indexable, with the reason |
| **Content** | Word counts, text ratio, near-duplicates, JavaScript dependency |
| **Duplicates** | Duplicate titles, descriptions, H1s, content and social tags |
| **Social** | Open Graph and Twitter/X tags per page |
| **Images** | Every image, with alt text, status, size, format and dimensions |
| **Resources** | CSS, JS and image files, with status, size and pages using them |
| **Schema** | Structured data per page: status, errors and suggestions |
| **Hreflang** | hreflang annotations, targets and return links |
| **Performance** | PageSpeed / Core Web Vitals results |
| **AI Bots** | robots.txt access and live response per AI/search bot, plus the AI discoverability score breakdown |
| **Site Checks** | robots.txt, sitemap, HTTP→HTTPS, www/non-www, 404 handling, trailing slash, llms.txt |
| **Sitemaps** | Every sitemap found, its type, URL count and validity |
| **Structure** | Pages by folder, click-depth distribution, internal link distribution |
| **Link Opportunities** | Pages that mention another page's topic but don't link to it |
| **Crawl Log** | Every crawled URL, with time, status, response time and notes |
| **History** | One row per audit (scores and counts) |
| **Changes** | New and resolved issues, changed content, titles and status codes since the previous audit |

### The visual Dashboard

After each audit the **Dashboard** tab is rebuilt as a visual report:

- **Audit summary:** website, page limit, pages audited, status and audit date.
- **Score cards:** ring gauges for the SEO score (with grade), Health score and AI discoverability score. Each is coloured green, orange or red.
- **Crawled pages:** a stacked colour bar and counts of healthy, critical (errors), warning-only and notice-only pages.
- **Error distribution:** a donut chart of URLs with and without errors.
- **Core Web Vitals:** LCP, INP, CLS, FCP, TTFB, Speed Index and Total Blocking Time. Each is shown on a green/yellow/red scale with a marker at your value.
- **Score by category:** a bar and score for Technical, On-page, Content, Links, Images, Schema, Performance, Social and AI.
- **On-page SEO analysis:** nine cards (Title tags, Meta description, Heading structure, Images, Links, Content, Crawl & indexing, Social tags, Structured data). Each card shows coloured counts: green = none, red = error, yellow = warning, blue = notice.
- **What's new:** issues that changed since the previous audit, with URLs now, change, new and fixed URLs.
- **Top issues:** the 15 most important issues, with how to fix each.
- **Status codes**, **Indexability** and a **Score history** line chart.

**Severity levels:**

- **Error:** fix first.
- **Warning:** should fix.
- **Notice:** worth reviewing or informational.

### Inspect a single URL

1. Type any URL in cell **B1** of the **URL Details** tab.
2. Choose **SEO Audit → Inspect URL**.
3. For a crawled URL, it shows all stored data, issues, incoming and outgoing links, images, schema and hreflang. For any other URL, it fetches the page live and runs the single-page checks.

---

## Scores explained

| Score | How it is calculated |
|---|---|
| **SEO score** (0–100, grade A–F) | Every crawled URL starts at 100 and loses **15 points per Error type**, **4 per Warning type** and **0.5 per Notice type**. The site score is the average page score, minus a few points (max 30) for site-wide problems such as robots.txt, sitemap or HTTPS. Grades: A ≥ 90, B ≥ 80, C ≥ 70, D ≥ 50, F < 50. |
| **Health score** (0–100) | Percentage of crawled URLs with **no errors**. |
| **AI discoverability score** (0–100) | AI search bots allowed in robots.txt (25), server responds to AI bots (15), content visible without JavaScript (20), structured data coverage (15), titles + meta descriptions (10), XML sitemap (5), llms.txt (5). |
| **Score by category** | For each area (Technical, On-page, Content…): % of URLs with no Error or Warning in that area. |

To make the SEO score stricter or more lenient, edit `SEO_WEIGHTS_` near the end of `Code.gs`.

---

## Menu reference

| Menu item | What it does |
|---|---|
| **1. Set up sheets** | Creates or updates the Settings, Issue Rules, Custom Rules, URL List, URL Details and Dashboard tabs. Existing settings are kept. Run it again after updating the code. |
| **2. Start new audit** | Starts a fresh audit of the Start URL |
| **Continue paused audit** | Resumes a paused audit immediately (it also resumes automatically) |
| **Stop audit** | Stops the current audit |
| **Audit status** | Shows stage, pages crawled and notes |
| **Remove data (start fresh for a new website)** | Deletes all audit result tabs and hidden data tabs, empties the Dashboard and Crawl Log, and clears **only the Start URL** in Settings. Other settings, Issue Rules, Custom Rules and the URL List are kept. |
| **Inspect URL** | Fills the URL Details tab for the URL in B1 |
| **Test JavaScript renderer on Start URL** | Checks your rendering setup |
| **Export / download → Dashboard report** | Creates a styled report as a **Google Doc**, plus **Microsoft Word (.docx)** and **PDF** copies, in Google Drive → *SEO Audit Exports* |
| **Export / download → Issues by type** | Creates a new Google Sheet with an All Issues tab plus **one tab per issue**, and an **Excel (.xlsx)** copy, in Google Drive → *SEO Audit Exports* |
| **Export / download → Issues / Pages / All report sheets** | CSV files in Google Drive → *SEO Audit Exports* |
| **Schedule → Run daily / weekly / Turn off** | Always-on audits (see below) |

---

## Settings reference

| Setting | Default | Description |
|---|---|---|
| Start URL | — | Homepage or section to start from |
| Crawl mode | Website | Website / Sitemap / URL list |
| Sitemap URL(s) | empty | Your own sitemap(s). Empty = auto-detect |
| Sitemap / URL list mode: also follow links | No | Keep crawling links found on listed URLs |
| Max pages to crawl | 500 | Upper limit of URLs crawled |
| Max crawl depth | 10 | Clicks from the start URL |
| Also crawl URLs from XML sitemap | Yes | Finds orphan pages |
| Respect robots.txt | Yes | No = blocked pages are still fetched (and still reported) |
| robots.txt user-agent to test | Googlebot | Rules for this bot decide what is "blocked" |
| Include subdomains | No | Treat subdomains as internal |
| Crawler user agent | SheetSEOAudit | Sent with every request |
| Exclude URLs matching | empty | Regex patterns, one per line |
| Strip query parameters from URLs | No | Treat `/page?a=1` as `/page` |
| Parallel requests | 1 | 1 = accurate response times; 5–10 = faster crawl, no per-page timing |
| JavaScript rendering | Auto | Off / Auto / Always |
| Render provider | Cloudflare | Cloudflare / Browserless / Custom |
| Cloudflare account ID / API token | empty | See [JavaScript rendering](#optional-javascript-rendering) |
| Browserless API token / endpoint | empty / sfo | See [JavaScript rendering](#optional-javascript-rendering) |
| Custom render URL | empty | Must contain `{url}` |
| Max pages to render per audit | 50 | Protects your free rendering quota |
| Check CSS, JS and image files | Yes | Status, size, image dimensions and format |
| Max resource files to check | 600 | |
| Check external links | Yes | |
| Max external links to check | 300 | |
| Max other URLs to status-check | 300 | Sitemap URLs not crawled, canonical/hreflang targets, internal links not crawled |
| PageSpeed Insights API key | empty | Empty = Core Web Vitals skipped |
| Pages to test with PageSpeed | 5 | |
| PageSpeed strategy | mobile | mobile / desktop / both |
| Test AI crawler access | Yes | |
| Important URLs | empty | For the "important page with few links" check. Empty = pages one click from home |
| Email for scheduled audit reports | empty | |
| Thresholds | various | Title/description length, thin content words, slow response, deep page depth, file-size limits, alt length, text ratio and more |

---

## Customising issues and adding your own rules

### Issue Rules tab

Lists every built-in check (184 issue types). For each one you can:

- change its **Severity** (Error / Warning / Notice)
- turn it off with **Enabled = No**

Changes apply from the next audit.

### Custom Rules tab

Create your own checks on any column of the **Pages** tab.

| Rule name | Severity | Field | Operator | Value | Only URLs matching | Enabled |
|---|---|---|---|---|---|---|
| Blog posts under 800 words | Notice | Words | less than | 800 | /blog/ | Yes |
| Title missing brand | Notice | Title | not contains | YourBrand | | Yes |

**Operators:** equals, not equals, contains, not contains, starts with, ends with, greater than, less than, matches regex, not matches regex, is empty, is not empty.

Custom rule results appear in **All Issues** and **Issues** under the category **Custom**.

---

## Exporting results

- **Dashboard report (Google Doc, Word, PDF):** choose **SEO Audit → Export / download → Dashboard report → Google Doc + Word + PDF**. It takes up to a minute, then a popup gives three links. The report contains:
  - a cover with the audit summary
  - score cards with gauge charts
  - a written summary
  - crawled pages and error distribution
  - Core Web Vitals with ratings
  - score by category
  - on-page SEO analysis tables
  - What's new
  - top issues with how to fix them
  - a numbered action plan
  - status codes and indexability
  - an AI discoverability breakdown
  - score history
  - how the scores are calculated
- **Issues by type:** choose **SEO Audit → Export / download → Issues by type (one tab per issue) → Google Sheet + Excel**. A popup gives links to the new Google Sheet and the `.xlsx` file.
  - The tab links work in Google Sheets. In Excel, use the tab bar.
- **CSV:** choose **Export / download → Issues**, **Pages** or **All report sheets**.
- All exports are saved in **Google Drive → SEO Audit Exports**.
- You can also download any tab with **File → Download**.

---

## Scheduled audits with email reports

1. Enter your email in **Settings → Email for scheduled audit reports**.
2. Choose **SEO Audit → Schedule → Run daily** (around 2–3 AM) or **Run weekly (Monday)**.
3. After each scheduled audit you receive an email with the SEO score, Health score, AI score, new and resolved issues, and the top issues.

To stop, choose **Schedule → Turn off schedule**.

---

## Auditing another website

**Option 1: same spreadsheet**

1. Choose **SEO Audit → Remove data**.
2. Enter the new Start URL.
3. Choose **Start new audit**.

**Option 2: one spreadsheet per website (recommended)**

1. Choose **File → Make a copy**. The script is copied too.
2. Open the copy, change the Start URL, and choose **Start new audit**.

This keeps each site's **History** and **Changes** comparison separate. If you audit a different domain in the same spreadsheet, the Changes comparison starts fresh automatically.

---

## Limits and quotas

| Limit | Value (free Google account) | Effect |
|---|---|---|
| Script run time | 6 minutes per run | Audits run in ~5-minute chunks and continue automatically |
| Background (trigger) run time | ~90 minutes per day | Roughly 2,000–4,000 pages per day. Larger audits continue the next day. |
| Web requests (UrlFetch) | ~20,000 per day | Pages + resource checks + link checks |
| Practical crawl size | ~5,000 pages per audit | Above this, the final analysis may exceed 6 minutes. Audit large sites by section (Exclude patterns or URL list). |
| Spreadsheet size | 10 million cells | Large Links/Images tables are capped automatically |

Google Workspace accounts have higher daily quotas. Check Google's current [Apps Script quotas](https://developers.google.com/apps-script/guides/services/quotas) for exact numbers.

**Measurement notes:**

- Response times are measured from Google's servers and include download time. Use PageSpeed TTFB for real-user timing.
- AI bot live tests send the bot's user agent from Google's servers. Firewalls that verify bots by IP may treat the real bots differently.

---

## Troubleshooting

| Problem | Solution |
|---|---|
| No **SEO Audit** menu | Reload the sheet, and wait a few seconds after it loads |
| "Google hasn't verified this app" | Normal for your own script: **Advanced → Go to (project) (unsafe) → Allow** |
| Audit seems stuck | Check Dashboard cell A1 or **Audit status**. Paused audits continue every minute. Use **Continue paused audit** to resume immediately. |
| Audit stopped overnight | The daily trigger quota is used up. It continues the next day, or you can choose **Continue paused audit**. |
| "Enter your website in Settings" | Start URL is empty or still `example.com` |
| Renderer: 401 / 403 | Wrong token, or the Cloudflare token lacks the **Browser Rendering – Edit** permission |
| Renderer: 404 | Wrong Cloudflare Account ID or Browserless endpoint |
| Renderer: 429 | Free rendering quota used up. Cloudflare resets daily (UTC), Browserless monthly. |
| Performance tab: "API key not valid" | Enable the PageSpeed Insights API in the same Google Cloud project as the key |
| Many "Blocked bots" external links | Some sites (e.g. LinkedIn) block automated requests. Check them manually. |
| Site blocks the crawler | Allow the crawler in your firewall/CDN, or change **Crawler user agent** |

---

## FAQ

**Is it really free?**
Yes. It uses your Google account's free Apps Script quota. JavaScript rendering and PageSpeed use the free tiers of Cloudflare, Browserless and Google.

**Can it crawl 2,000+ pages?**
Yes. Set **Max pages to crawl** accordingly. Setting **Parallel requests** to 5 makes the crawl faster.

**Does it change anything on my website?**
No. It only reads pages, like a search engine crawler.

**Where is my data stored?**
Only in your own Google Sheet and Google Drive. API keys are stored in your Settings tab, so don't share the sheet publicly.

**How do I update to a new version?**
Paste the new `Code.gs` over the old code in Extensions → Apps Script, save, reload the sheet, and run **SEO Audit → 1. Set up sheets** to add any new settings. Your existing settings are kept.

---

## Repository contents

| File | Description |
|---|---|
| `Code.gs` | The complete tool: paste it into Extensions → Apps Script |
| `README.md` | This guide |

## Contributing

Issues and pull requests are welcome. Please describe the website type and include the relevant **Crawl Log** or **Audit status** notes when reporting a problem. Remove any API keys first.
