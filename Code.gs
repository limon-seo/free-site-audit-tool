/**
 * ============================================================================
 *  WEBSITE SEO AUDIT TOOL for Google Sheets (Google Apps Script)  v2.0
 * ============================================================================
 *  Free site crawler + audit: technical SEO, on-page, content, internal and
 *  external links, images, structured data, hreflang, Core Web Vitals
 *  (PageSpeed Insights API), social tags, AI crawler access, health score,
 *  crawl history, custom rules, scheduled audits and optional JavaScript
 *  rendering for React / Next.js / Vue / Angular sites.
 *
 *  Setup: Extensions > Apps Script > paste this file > Save > reload the sheet
 *         > SEO Audit menu > "1. Set up sheets" > fill in Settings > "Start new audit".
 * ============================================================================
 */

const APP_VERSION = '2.0';
const EXEC_START = Date.now();
const EXEC_BUDGET_MS = 5 * 60 * 1000;   // stop work after ~5 min (hard limit is 6)
const STATE_KEY = 'SEO_AUDIT_STATE';

const SH = {
  settings: 'Settings', dashboard: 'Dashboard', summary: 'All Issues', issues: 'Issues',
  pages: 'Pages', links: 'Links', redirects: 'Redirects', indexability: 'Indexability',
  content: 'Content', duplicates: 'Duplicates', social: 'Social', images: 'Images',
  resources: 'Resources', schema: 'Schema', hreflang: 'Hreflang', performance: 'Performance',
  ai: 'AI Bots', site: 'Site Checks', structure: 'Structure', opportunities: 'Link Opportunities',
  log: 'Crawl Log', history: 'History', changes: 'Changes', details: 'URL Details',
  issueRules: 'Issue Rules', urlList: 'URL List', customRules: 'Custom Rules', sitemaps: 'Sitemaps',
  _queue: '_Queue', _pages: '_Pages', _links: '_Links', _img: '_Img', _res: '_Res',
  _content: '_Content', _sitemap: '_SitemapUrls', _urlStatus: '_UrlStatus', _resStatus: '_ResStatus',
  _schema: '_Schema', _prevIssues: '_PrevIssues', _prevPages: '_PrevPages', _ai: '_AI', _psi: '_PSI', _site: '_Site'
};

// [key, label, default, notes]
const SETTINGS_DEF = [
  ['#', 'CRAWL'],
  ['startUrl', 'Start URL', 'https://example.com/', 'Homepage (or section) to start crawling from. Include https://'],
  ['crawlMode', 'Crawl mode (Website / Sitemap / URL list)', 'Website', 'Website = start URL + follow every internal link. Sitemap = audit only the URLs in your sitemap(s). URL list = audit only the URLs in the "URL List" sheet.'],
  ['sitemapUrls', 'Sitemap URL(s) (one per line, optional)', '', 'Your own sitemap or sitemap index. Empty = auto-detect from robots.txt and /sitemap.xml. Used in every mode.'],
  ['followLinks', 'Sitemap / URL list mode: also follow links', 'No', 'Yes = start from those URLs and keep crawling links found on them.'],
  ['maxPages', 'Max pages to crawl', 500, 'Free Google accounts get ~90 min of script time per day. 500 pages is a good start.'],
  ['maxDepth', 'Max crawl depth', 10, 'How many clicks from the start URL to follow.'],
  ['useSitemap', 'Also crawl URLs from XML sitemap', 'Yes', 'Finds orphan pages that have no internal links.'],
  ['respectRobots', 'Respect robots.txt', 'Yes', 'If No, blocked pages are still fetched (but still reported).'],
  ['robotsAgent', 'robots.txt user-agent to test', 'Googlebot', 'Rules for this bot decide what is "blocked".'],
  ['includeSubdomains', 'Include subdomains', 'No', 'Yes = blog.example.com counts as internal.'],
  ['userAgent', 'Crawler user agent', 'Mozilla/5.0 (compatible; SheetSEOAudit/2.0; Google Apps Script)', 'Sent with every request.'],
  ['excludePatterns', 'Exclude URLs matching (regex, one per line)', '', 'e.g. /wp-admin/  or  \\?add-to-cart='],
  ['ignoreParams', 'Strip query parameters from URLs', 'No', 'Yes = /page?a=1 and /page are treated as the same URL.'],
  ['parallel', 'Parallel requests (1 = measure response time)', 1, '1 = sequential and accurate timing. 5-10 = faster crawl, no per-page timing.'],
  ['#', 'JAVASCRIPT RENDERING (React / Next.js / Vue / Angular)'],
  ['jsMode', 'JavaScript rendering (Off / Auto / Always)', 'Auto', 'Auto = render only pages that look like JS apps (SPA shell or thin raw HTML on a JS framework). Needs a provider below.'],
  ['renderProvider', 'Render provider (Cloudflare / Browserless / Custom)', 'Cloudflare', 'Cloudflare Browser Rendering free plan = 10 browser-minutes/day. Browserless free = 1,000 units/month.'],
  ['cfAccount', 'Cloudflare account ID', '', 'Cloudflare dashboard > Workers & Pages > Account ID'],
  ['cfToken', 'Cloudflare API token', '', 'Create token with "Browser Rendering - Edit" permission.'],
  ['blToken', 'Browserless API token', '', 'browserless.io > free account > API token'],
  ['blEndpoint', 'Browserless endpoint', 'https://production-sfo.browserless.io', 'or https://production-lon.browserless.io'],
  ['customRender', 'Custom render URL ({url} = page URL)', '', 'Any GET service returning rendered HTML, e.g. your own Puppeteer on Cloud Run.'],
  ['maxRender', 'Max pages to render per audit', 50, 'Protects your free rendering quota.'],
  ['#', 'EXTRA CHECKS'],
  ['checkResources', 'Check CSS, JS and image files', 'Yes', 'Status, size, image dimensions and format.'],
  ['maxResources', 'Max resource files to check', 600, ''],
  ['checkExternal', 'Check external links', 'Yes', ''],
  ['maxExternal', 'Max external links to check', 300, ''],
  ['maxExtraUrls', 'Max other URLs to status-check', 300, 'Sitemap URLs not crawled, canonical and hreflang targets.'],
  ['dashCharts', 'Dashboard charts (Image / Google)', 'Image', 'Image = chart pictures from quickchart.io (free; only scores and counts are sent). Google = built-in Google Sheets charts.'],
  ['psiKey', 'PageSpeed Insights API key', '', 'Free key: console.cloud.google.com > enable "PageSpeed Insights API" > Credentials. Leave empty to skip Core Web Vitals.'],
  ['psiPages', 'Pages to test with PageSpeed', 5, 'Homepage + most-linked pages. Each test takes 10-30 s.'],
  ['psiStrategy', 'PageSpeed strategy (mobile / desktop / both)', 'mobile', ''],
  ['aiBots', 'Test AI crawler access', 'Yes', 'robots.txt rules + live requests with AI bot user agents.'],
  ['importantUrls', 'Important URLs (one per line)', '', 'Optional. Used by the "important page with few links" check. Empty = pages 1 click from home.'],
  ['alertEmail', 'Email for scheduled audit reports', '', 'Used by SEO Audit > Schedule.'],
  ['#', 'THRESHOLDS'],
  ['titleMin', 'Title min length (chars)', 30, ''], ['titleMax', 'Title max length (chars)', 60, ''],
  ['descMin', 'Meta description min length', 70, ''], ['descMax', 'Meta description max length', 160, ''],
  ['thinWords', 'Thin content: fewer words than', 300, ''],
  ['slowMs', 'Slow response: more than (ms)', 1500, 'Measured from Google servers, includes download time.'],
  ['deepDepth', 'Deep page: click depth more than', 4, ''],
  ['htmlKB', 'Large HTML page (KB)', 2048, ''], ['cssKB', 'Large CSS file (KB)', 150, ''], ['jsKB', 'Large JS file (KB)', 500, ''],
  ['imgKB', 'Large image (KB)', 300, ''], ['pageCssKB', 'Heavy CSS per page (KB)', 400, ''], ['pageJsKB', 'Heavy JS per page (KB)', 1500, ''],
  ['altMax', 'Alt text max length', 125, ''], ['textRatio', 'Min text-to-HTML ratio (%)', 10, ''],
  ['maxExtLinks', 'Too many external links: more than', 100, ''], ['minImportantInlinks', 'Important page: min linking pages', 3, '']
];

/* ---------------------------------------------------------------- menu --- */

function onOpen() {
  const ui = SpreadsheetApp.getUi();
  ui.createMenu('SEO Audit')
    .addItem('1. Set up sheets', 'setupSheets')
    .addItem('2. Start new audit', 'startAudit')
    .addItem('Continue paused audit', 'continueAudit')
    .addItem('Stop audit', 'stopAudit')
    .addItem('Audit status', 'showStatus')
    .addItem('Remove data (start fresh for a new website)', 'removeData')
    .addSeparator()
    .addItem('Inspect URL (URL Details sheet)', 'showUrlDetails')
    .addItem('Test JavaScript renderer on Start URL', 'testRenderer')
    .addSeparator()
    .addSubMenu(ui.createMenu('Export / download')
      .addItem('Dashboard report → Google Doc + Word + PDF', 'exportDashboardReport')
      .addItem('Issues by type (one tab per issue) → Google Sheet + Excel', 'exportIssuesByType')
      .addItem('Issues', 'exportIssuesCsv')
      .addItem('Pages', 'exportPagesCsv')
      .addItem('All report sheets', 'exportAllCsv'))
    .addSubMenu(ui.createMenu('Schedule (always-on audit)')
      .addItem('Run daily', 'scheduleDaily')
      .addItem('Run weekly (Monday)', 'scheduleWeekly')
      .addItem('Turn off schedule', 'scheduleOff'))
    .addToUi();
}

function onInstall() { onOpen(); }

function setupUrlList_() {
  const sh = ensureSheet_(SH.urlList);
  if (sh.getRange('A1').getValue()) return;
  sh.getRange('A1:B1').setValues([['URL', 'How to use']]).setFontWeight('bold').setBackground('#1a73e8').setFontColor('#ffffff');
  sh.getRange('B2:B5').setValues([['Paste one full URL per cell in column A (from row 2), or File > Import a CSV into this sheet.'], ['Then set Settings > Crawl mode = URL list.'], ['URLs from several domains are allowed. Duplicates are ignored.'], ['Max pages to crawl still applies.']]);
  sh.setColumnWidth(1, 520); sh.setColumnWidth(2, 520); sh.setFrozenRows(1);
}

function readUrlList_(cfg) {
  const seen = {}, out = [];
  readRows_(SH.urlList, true).forEach(r => {
    let u = String(r[0] || '').trim();
    if (!u) return;
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    u = normalizeUrl_(u, cfg);
    if (u && !seen[u]) { seen[u] = 1; out.push(u); }
  });
  return out;
}

/* ------------------------------------------------------------ settings --- */

function setupSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let s = ss.getSheetByName(SH.settings);
  const existing = s ? readSettingsMap_() : {};
  if (!s) s = ss.insertSheet(SH.settings, 0);
  s.clear();
  const rows = [['Setting', 'Value', 'Notes']];
  SETTINGS_DEF.forEach(d => {
    if (d[0] === '#') rows.push([d[1], '', '']);
    else rows.push([d[1], existing[d[1]] !== undefined && existing[d[1]] !== '' ? existing[d[1]] : d[2], d[3] || '']);
  });
  s.getRange(1, 1, rows.length, 3).setValues(rows.map(r => r.map(safeCell_)));
  s.getRange(1, 1, 1, 3).setFontWeight('bold').setBackground('#1a73e8').setFontColor('#ffffff');
  let ri = 1;
  SETTINGS_DEF.forEach(d => { ri++; if (d[0] === '#') s.getRange(ri, 1, 1, 3).setFontWeight('bold').setBackground('#e8f0fe'); });
  s.setColumnWidth(1, 330); s.setColumnWidth(2, 320); s.setColumnWidth(3, 560);
  s.getRange(1, 2, rows.length, 1).setWrap(true);
  s.setFrozenRows(1);
  const jsRow = rows.findIndex(r => r[0] === 'JavaScript rendering (Off / Auto / Always)') + 1;
  if (jsRow > 0) s.getRange(jsRow, 2).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['Off', 'Auto', 'Always'], true).build());
  const cRow = rows.findIndex(r => r[0] === 'Dashboard charts (Image / Google)') + 1;
  if (cRow > 0) s.getRange(cRow, 2).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['Image', 'Google'], true).build());
  const pRow = rows.findIndex(r => r[0] === 'Render provider (Cloudflare / Browserless / Custom)') + 1;
  const mRow = rows.findIndex(r => r[0] === 'Crawl mode (Website / Sitemap / URL list)') + 1;
  if (mRow > 0) s.getRange(mRow, 2).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['Website', 'Sitemap', 'URL list'], true).build());
  if (pRow > 0) s.getRange(pRow, 2).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['Cloudflare', 'Browserless', 'Custom'], true).build());
  rows.forEach((r, i) => {
    const def = SETTINGS_DEF.find(d => d[1] === r[0]);
    if (def && (def[2] === 'Yes' || def[2] === 'No')) s.getRange(i + 1, 2).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['Yes', 'No'], true).build());
  });
  setupIssueRules_();
  setupCustomRules_();
  setupDetails_();
  setupUrlList_();
  ensureSheet_(SH.dashboard);
  ss.setActiveSheet(s);
  toast_('Sheets ready. Enter your Start URL in Settings, then SEO Audit > Start new audit.');
}

function readSettingsMap_() {
  const s = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH.settings);
  const map = {};
  if (!s || s.getLastRow() < 2) return map;
  s.getRange(2, 1, s.getLastRow() - 1, 2).getValues().forEach(r => { if (r[0]) map[String(r[0]).trim()] = r[1]; });
  return map;
}

function readSettings_() {
  const map = readSettingsMap_();
  const cfg = {};
  SETTINGS_DEF.forEach(d => {
    if (d[0] === '#') return;
    let v = map[d[1]];
    if (v === undefined || v === null || v === '') v = d[2];
    if (typeof d[2] === 'number') { const n = Number(v); v = isNaN(n) ? d[2] : n; }
    else if (d[2] === 'Yes' || d[2] === 'No') v = /^(y|yes|true|1|on)$/i.test(String(v).trim());
    else v = String(v).trim();
    cfg[d[0]] = v;
  });
  cfg.crawlMode = /^site/i.test(cfg.crawlMode) ? 'sitemap' : /list|url/i.test(cfg.crawlMode) ? 'list' : 'website';
  cfg.sitemapList = String(cfg.sitemapUrls || '').split(/[\n,]+/).map(x => x.trim()).filter(Boolean);
  cfg.jsMode = /^always/i.test(cfg.jsMode) ? 'always' : /^off|^no/i.test(cfg.jsMode) ? 'off' : 'auto';
  cfg.excludeRes = String(cfg.excludePatterns || '').split(/\n+/).map(x => x.trim()).filter(Boolean).map(x => { try { return new RegExp(x, 'i'); } catch (e) { return null; } }).filter(Boolean);
  cfg.important = String(cfg.importantUrls || '').split(/[\n,]+/).map(x => x.trim()).filter(Boolean);
  cfg.parallel = Math.max(1, Math.min(20, Math.round(cfg.parallel)));
  return cfg;
}

/* --------------------------------------------------------------- state --- */

function loadState_() {
  const raw = PropertiesService.getDocumentProperties().getProperty(STATE_KEY);
  return raw ? JSON.parse(raw) : null;
}
function saveState_(st) { PropertiesService.getDocumentProperties().setProperty(STATE_KEY, JSON.stringify(st)); }

function timeLeft_() { return EXEC_BUDGET_MS - (Date.now() - EXEC_START); }

/* -------------------------------------------------------------- driver --- */

const PHASES = ['INIT', 'CRAWL', 'SITECHECKS', 'RESOURCES', 'URLCHECK', 'AIBOTS', 'PSI', 'ANALYZE', 'DONE'];

function startAudit(opts) {
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(5000)) { toast_('Another audit step is running. Try again in a minute.'); return; }
  try {
    if (!SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH.settings)) setupSheets();
    const cfg = readSettings_();
    if (cfg.startUrl && !/^https?:\/\//i.test(cfg.startUrl)) cfg.startUrl = 'https://' + cfg.startUrl;
    let start = normalizeUrl_(cfg.startUrl, cfg);
    if (start && /\/\/(www\.)?example\.com/.test(start)) start = null;
    if (cfg.crawlMode === 'list') {
      const list = readUrlList_(cfg);
      if (!list.length) { alert_('Crawl mode is "URL list" but the "URL List" sheet is empty. Paste URLs in column A (from row 2).'); return; }
      if (!start) start = list[0];
    }
    if (!start && cfg.crawlMode === 'sitemap' && cfg.sitemapList.length) { const sp = parseUrl_(cfg.sitemapList[0]); if (sp) start = sp.scheme + '://' + sp.host + '/'; }
    if (!start) { alert_('Enter your website in Settings > "Start URL" first (include https://).'); return; }
    deleteContinueTriggers_();
    const st = {
      runId: Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm'),
      startedAt: Date.now(), phase: 'INIT', startUrl: start, host: parseUrl_(start).host,
      qPos: 0, pagesCrawled: 0, rendered: 0, renderErrors: 0, sitemapSeeded: false,
      scheduled: !!(opts && opts.scheduled), cursor: 0, notes: [],
      mode: cfg.crawlMode, follow: cfg.crawlMode === 'website' || cfg.followLinks
    };
    saveState_(st);
    resetDataSheets_();
    // previous-crawl data belongs to another website: start a fresh comparison
    const prev = readRows_(SH._prevPages, false);
    if (prev.length && bareHost_(hostOf_(String(prev[0][0]))) !== bareHost_(st.host)) { ensureSheet_(SH._prevPages).clear(); ensureSheet_(SH._prevIssues).clear(); }
    setStatus_('Audit started for ' + start);
  } finally { lock.releaseLock(); }
  continueAudit();
}

function continueAudit() {
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(10000)) return;
  try {
    deleteContinueTriggers_();
    let st = loadState_();
    if (!st || st.phase === 'DONE' || st.phase === 'STOPPED') { toast_('No audit in progress. Use "Start new audit".'); return; }
    const cfg = readSettings_();
    while (timeLeft_() > 30000) {
      const phase = st.phase;
      setStatus_('Running: ' + phase + ' | pages crawled: ' + st.pagesCrawled);
      let complete;
      try {
        complete = runPhase_(phase, st, cfg);
      } catch (e) {
        st.notes.push(phase + ' error: ' + (e && e.message ? e.message : e));
        console.error(phase + ' failed: ' + (e && e.stack ? e.stack : e));
        if (phase === 'ANALYZE') { saveState_(st); throw e; }
        complete = true; // skip a failing optional phase instead of looping forever
      }
      if (complete) { st.phase = PHASES[PHASES.indexOf(phase) + 1]; st.cursor = 0; }
      saveState_(st);
      if (st.phase === 'DONE') break;
      if (!complete) break;
    }
    if (st.phase === 'DONE') {
      setStatus_('Finished ' + st.runId + ' | ' + st.pagesCrawled + ' pages | Health ' + (st.health != null ? st.health : '-') + '/100');
      toast_('Audit finished. See the Dashboard sheet.');
      if (st.scheduled) sendScheduledEmail_(st, cfg);
    } else {
      ScriptApp.newTrigger('continueAudit').timeBased().after(60 * 1000).create();
      setStatus_('Paused at ' + st.phase + ' (' + st.pagesCrawled + ' pages). Continues automatically in ~1 minute.');
      toast_('Still working (' + st.phase + ', ' + st.pagesCrawled + ' pages). It will continue automatically.');
    }
  } finally { lock.releaseLock(); }
}

function runPhase_(phase, st, cfg) {
  switch (phase) {
    case 'INIT': return phaseInit_(st, cfg);
    case 'CRAWL': return phaseCrawl_(st, cfg);
    case 'SITECHECKS': return phaseSiteChecks_(st, cfg);
    case 'RESOURCES': return phaseResources_(st, cfg);
    case 'URLCHECK': return phaseUrlCheck_(st, cfg);
    case 'AIBOTS': return phaseAiBots_(st, cfg);
    case 'PSI': return phasePsi_(st, cfg);
    case 'ANALYZE': return phaseAnalyze_(st, cfg);
  }
  return true;
}

/** Clears all audit results and the Start URL. Keeps every other setting, Issue Rules, Custom Rules and URL List. */
function removeData() {
  const ui = SpreadsheetApp.getUi();
  const ok = ui.alert('Remove audit data?',
    'This deletes the audit result tabs (All Issues, Issues, Pages, Links, History, Changes and the rest, plus hidden data tabs), empties the Dashboard and Crawl Log, and clears the Start URL in Settings.\n\n' +
    'All other settings, Issue Rules, Custom Rules and the URL List are kept. This cannot be undone.', ui.ButtonSet.YES_NO);
  if (ok !== ui.Button.YES) return;
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(10000)) { alert_('An audit step is running right now. Try again in a minute.'); return; }
  try {
    deleteContinueTriggers_();
    PropertiesService.getDocumentProperties().deleteProperty(STATE_KEY);
    const ss = ss_();
    const set0 = ss.getSheetByName(SH.settings);
    if (set0) ss.setActiveSheet(set0);
    // result tabs (and all hidden data tabs) are deleted; they are recreated by the next audit
    const del = [SH.summary, SH.issues, SH.pages, SH.links, SH.redirects, SH.indexability, SH.content, SH.duplicates,
      SH.social, SH.images, SH.resources, SH.schema, SH.hreflang, SH.performance, SH.ai, SH.site, SH.sitemaps,
      SH.structure, SH.opportunities, SH.history, SH.changes].concat(Object.keys(SH).map(k => SH[k]).filter(n => n.charAt(0) === '_'));
    del.forEach(name => { const sh = ss.getSheetByName(name); if (sh) ss.deleteSheet(sh); });
    // Dashboard and Crawl Log stay as tabs but are emptied
    const dsh = ss.getSheetByName(SH.dashboard);
    if (dsh) resetDashboard_(dsh);
    const lsh = ss.getSheetByName(SH.log);
    if (lsh) { if (lsh.getFilter()) lsh.getFilter().remove(); lsh.clear(); }
    const det = ss.getSheetByName(SH.details);
    if (det) det.clear();
    setupDetails_();
    const dash = ensureSheet_(SH.dashboard);
    dash.getRange('A1').setValue('No audit data. Enter a Start URL in Settings, then SEO Audit > 2. Start new audit.');
    // empty only the Start URL in Settings
    const set = ss.getSheetByName(SH.settings);
    if (set && set.getLastRow() > 1) {
      const labels = set.getRange(1, 1, set.getLastRow(), 1).getValues();
      for (let i = 0; i < labels.length; i++) {
        if (String(labels[i][0]).trim() === 'Start URL') { set.getRange(i + 1, 2).setValue(''); ss.setActiveSheet(set); set.setActiveRange(set.getRange(i + 1, 2)); break; }
      }
    }
  } finally { lock.releaseLock(); }
  toast_('Audit data removed. Enter the new Start URL in Settings, then Start new audit.');
}

function stopAudit() {
  deleteContinueTriggers_();
  const st = loadState_();
  if (st) { st.phase = 'STOPPED'; saveState_(st); }
  setStatus_('Stopped by user.');
  toast_('Audit stopped.');
}

function showStatus() {
  const st = loadState_();
  if (!st) { alert_('No audit has been run yet.'); return; }
  alert_('Run: ' + st.runId + '\nStart URL: ' + st.startUrl + '\nPhase: ' + st.phase + '\nPages crawled: ' + st.pagesCrawled +
    '\nPages rendered with JavaScript: ' + st.rendered + (st.notes.length ? '\n\nNotes:\n' + st.notes.slice(-8).join('\n') : ''));
}

function deleteContinueTriggers_() {
  ScriptApp.getProjectTriggers().forEach(t => { if (t.getHandlerFunction() === 'continueAudit') ScriptApp.deleteTrigger(t); });
}

/* ------------------------------------------------------- sheet helpers --- */

function ss_() { return SpreadsheetApp.getActiveSpreadsheet(); }

function ensureSheet_(name) {
  const ss = ss_();
  let s = ss.getSheetByName(name);
  if (!s) { s = ss.insertSheet(name); if (name.charAt(0) === '_') s.hideSheet(); }
  return s;
}

function safeCell_(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'number') return isFinite(v) ? v : '';
  if (v instanceof Date) return v;
  if (typeof v === 'object') v = JSON.stringify(v);
  v = String(v);
  if (v.length > 49000) v = v.slice(0, 49000) + '…';
  if (/^[=+\-@]/.test(v)) v = "'" + v;
  return v;
}

/** Overwrites a sheet with a header row + rows and applies light formatting. */
function writeTable_(name, headers, rows, opts) {
  opts = opts || {};
  const s = ensureSheet_(name);
  s.clear();
  const all = [headers].concat(rows);
  const width = headers.length;
  const data = all.map(r => { const o = []; for (let i = 0; i < width; i++) o.push(safeCell_(r[i])); return o; });
  // write in chunks to stay under request size limits
  const CH = 5000;
  for (let i = 0; i < data.length; i += CH) {
    const part = data.slice(i, i + CH);
    s.getRange(i + 1, 1, part.length, width).setValues(part);
  }
  if (name.charAt(0) !== '_') {
    s.getRange(1, 1, 1, width).setFontWeight('bold').setBackground('#1a73e8').setFontColor('#ffffff').setWrap(true);
    s.setFrozenRows(1);
    if (rows.length && !opts.noFilter) { if (s.getFilter()) s.getFilter().remove(); s.getRange(1, 1, all.length, width).createFilter(); }
    if (opts.widths) opts.widths.forEach((w, i) => { if (w) s.setColumnWidth(i + 1, w); });
  }
  return s;
}

function appendRows_(name, rows) {
  if (!rows || !rows.length) return;
  const s = ensureSheet_(name);
  const width = rows.reduce((m, r) => Math.max(m, r.length), 1);
  const data = rows.map(r => { const o = []; for (let i = 0; i < width; i++) o.push(safeCell_(r[i])); return o; });
  s.getRange(s.getLastRow() + 1, 1, data.length, width).setValues(data);
}

/** Returns all data rows (no header) of a sheet. */
function readRows_(name, hasHeader) {
  const s = ss_().getSheetByName(name);
  if (!s) return [];
  const lr = s.getLastRow(), lc = s.getLastColumn();
  const first = hasHeader ? 2 : 1;
  if (lr < first || lc < 1) return [];
  return s.getRange(first, 1, lr - first + 1, lc).getValues();
}

function resetDataSheets_() {
  [SH._queue, SH._pages, SH._links, SH._img, SH._res, SH._content, SH._sitemap, SH._urlStatus,
    SH._resStatus, SH._schema, SH._ai, SH._psi, SH._site].forEach(n => { const s = ensureSheet_(n); s.clear(); });
  writeTable_(SH.log, ['#', 'Time', 'URL', 'Status', 'Response ms', 'Found on', 'Note'], [], { widths: [50, 140, 420, 70, 90, 300, 320] });
}

function setStatus_(msg) {
  const s = ensureSheet_(SH.dashboard);
  s.getRange('A1').setValue('SEO Audit status: ' + msg + '  (' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'HH:mm:ss') + ')');
}

function safeDecode_(s) { try { return decodeURIComponent(s); } catch (e) { return s; } }

function toast_(msg) { try { ss_().toast(msg, 'SEO Audit', 8); } catch (e) { console.log(msg); } }
function alert_(msg) { try { SpreadsheetApp.getUi().alert(msg); } catch (e) { console.log(msg); } }


/* ================================================================ URLs === */

function parseUrl_(u) {
  if (!u) return null;
  const m = /^([a-z][a-z0-9+.\-]*):\/\/([^\/?#]*)([^?#]*)(\?[^#]*)?(#.*)?$/i.exec(String(u).trim());
  if (!m) return null;
  let auth = m[2];
  const at = auth.lastIndexOf('@');
  if (at >= 0) auth = auth.slice(at + 1);
  let host = auth.toLowerCase(), port = '';
  const pm = /^(.*):(\d*)$/.exec(host);
  if (pm && host.indexOf(']') < pm[1].length + 1) { host = pm[1]; port = pm[2]; }
  const scheme = m[1].toLowerCase();
  if ((scheme === 'http' && port === '80') || (scheme === 'https' && port === '443')) port = '';
  return { scheme: scheme, host: host.replace(/\.$/, ''), port: port, path: m[3] || '/', query: m[4] || '', hash: m[5] || '' };
}

function buildUrl_(p) { return p.scheme + '://' + p.host + (p.port ? ':' + p.port : '') + p.path + (p.query === '?' ? '' : p.query); }

function removeDotSegments_(path) {
  if (path.indexOf('.') < 0) return path.charAt(0) === '/' ? path : '/' + path;
  const segs = path.split('/'), out = [];
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i], last = i === segs.length - 1;
    if (s === '.') { if (last) out.push(''); continue; }
    if (s === '..') { if (out.length > 1) out.pop(); if (last) out.push(''); continue; }
    out.push(s);
  }
  let r = out.join('/');
  if (r.charAt(0) !== '/') r = '/' + r;
  return r;
}

function decodeEntities_(s) {
  if (!s || s.indexOf('&') < 0) return s || '';
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', copy: '©', reg: '®', trade: '™', laquo: '«', raquo: '»', bull: '•', middot: '·', euro: '€', pound: '£', yen: '¥', times: '×', deg: '°' };
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e.charAt(0) === '#') {
      const code = e.charAt(1).toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      try { return String.fromCodePoint(code); } catch (x) { return m; }
    }
    const v = named[e.toLowerCase()];
    return v !== undefined ? v : m;
  });
}

const NON_HTTP_SCHEME_RE_ = /^(javascript|mailto|tel|data|sms|ftp|file|about|blob|whatsapp|skype|viber|intent|fb-messenger|callto|geo|market|itms-apps|maps):/i;

/** Resolves href against base. Returns absolute http(s) URL without #fragment, or null. */
function resolveUrl_(base, href) {
  if (href === null || href === undefined) return null;
  href = decodeEntities_(String(href)).replace(/[\n\r\t]/g, '').trim();
  if (!href || href.charAt(0) === '#' || NON_HTTP_SCHEME_RE_.test(href)) return null;
  const b = parseUrl_(base);
  if (!b) return null;
  const origin = b.scheme + '://' + b.host + (b.port ? ':' + b.port : '');
  let abs;
  if (/^[a-z][a-z0-9+.\-]*:\/\//i.test(href)) abs = href;
  else if (/^[a-z][a-z0-9+.\-]*:/i.test(href) && !/^[a-z]:\\/i.test(href)) return null;
  else if (href.slice(0, 2) === '//') abs = b.scheme + ':' + href;
  else if (href.charAt(0) === '/') abs = origin + href;
  else if (href.charAt(0) === '?') abs = origin + b.path + href;
  else abs = origin + b.path.slice(0, b.path.lastIndexOf('/') + 1) + href;
  const p = parseUrl_(abs);
  if (!p || (p.scheme !== 'http' && p.scheme !== 'https') || !p.host) return null;
  p.path = encodeUnsafe_(removeDotSegments_(p.path));
  p.query = encodeUnsafe_(p.query);
  return buildUrl_(p);
}

/** Percent-encodes spaces, non-ASCII and characters Apps Script refuses in URLs (keeps existing %XX). */
function encodeUnsafe_(s) {
  return String(s || '').replace(/[^\x21-\x7E]|[|{}^`"<>\\]/gu, c => { try { return encodeURIComponent(c); } catch (e) { return ''; } });
}

function normalizeUrl_(u, cfg) {
  const r = resolveUrl_(u, u);
  if (!r) return null;
  if (cfg && cfg.ignoreParams) { const p = parseUrl_(r); p.query = ''; return buildUrl_(p); }
  return r;
}

function hostOf_(u) { const p = parseUrl_(u); return p ? p.host : ''; }
function bareHost_(h) { return String(h || '').replace(/^www\./, ''); }

function isInternal_(u, st, cfg) {
  const h = hostOf_(u);
  if (!h) return false;
  const root = bareHost_(st.host);
  if (bareHost_(h) === root) return true;
  return !!(cfg && cfg.includeSubdomains) && (h === root || h.slice(-(root.length + 1)) === '.' + root);
}

function isExcluded_(u, cfg) { return cfg.excludeRes.some(re => re.test(u)); }

function pathOf_(u) { const p = parseUrl_(u); return p ? p.path + p.query : '/'; }

function folderOf_(u) {
  const p = parseUrl_(u);
  if (!p) return '/';
  const segs = p.path.split('/').filter(Boolean);
  return segs.length > 1 || (segs.length === 1 && p.path.slice(-1) === '/') ? '/' + segs[0] + '/' : '/';
}

/* ============================================================= fetching == */

function lowerHeaders_(h) {
  const o = {};
  Object.keys(h || {}).forEach(k => { const v = h[k]; o[k.toLowerCase()] = Array.isArray(v) ? v.join(', ') : String(v); });
  return o;
}

function fetchOpts_(cfg, ua) {
  return {
    followRedirects: false, muteHttpExceptions: true, validateHttpsCertificates: true,
    headers: { 'User-Agent': ua || cfg.userAgent, 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'en-US,en;q=0.8' }
  };
}

/** One request, never throws. */
function fetchOnce_(url, cfg, ua) {
  const t0 = Date.now();
  try {
    const r = UrlFetchApp.fetch(url, fetchOpts_(cfg, ua));
    return { resp: r, code: r.getResponseCode(), headers: lowerHeaders_(r.getAllHeaders()), ms: Date.now() - t0 };
  } catch (e) {
    return { resp: null, code: 0, headers: {}, ms: Date.now() - t0, error: String(e && e.message ? e.message : e).slice(0, 300) };
  }
}

/** Many first-hop requests in parallel (no timing). Never throws. */
function fetchMany_(urls, cfg, ua, follow) {
  if (!urls.length) return [];
  const reqs = urls.map(u => { const o = fetchOpts_(cfg, ua); o.url = u; if (follow) o.followRedirects = true; return o; });
  let resps;
  try { resps = UrlFetchApp.fetchAll(reqs); }
  catch (e) { // one bad URL (DNS/SSL) fails the whole batch: fall back to one by one
    return urls.map(u => {
      if (!follow) return fetchOnce_(u, cfg, ua);
      const t0 = Date.now();
      try { const o = fetchOpts_(cfg, ua); o.followRedirects = true; const r = UrlFetchApp.fetch(u, o); return { resp: r, code: r.getResponseCode(), headers: lowerHeaders_(r.getAllHeaders()), ms: Date.now() - t0 }; }
      catch (x) { return { resp: null, code: 0, headers: {}, ms: Date.now() - t0, error: String(x.message || x).slice(0, 300) }; }
    });
  }
  return resps.map(r => ({ resp: r, code: r.getResponseCode(), headers: lowerHeaders_(r.getAllHeaders()), ms: '' }));
}

/** Follows redirects manually so chains and loops can be reported. */
function fetchFollow_(url, cfg, ua, first) {
  const hops = [];
  const seen = {};
  let cur = url, res = first || fetchOnce_(url, cfg, ua);
  for (let i = 0; i < 11; i++) {
    seen[cur] = true;
    hops.push({ url: cur, code: res.code, ms: res.ms, error: res.error || '', location: res.headers.location || '' });
    if (res.code >= 300 && res.code < 400 && res.headers.location) {
      const next = resolveUrl_(cur, res.headers.location);
      if (!next) break;
      if (seen[next]) return { hops: hops, loop: true, finalUrl: next, final: res };
      if (i === 10) break;
      cur = next;
      res = fetchOnce_(cur, cfg, ua);
      continue;
    }
    break;
  }
  return { hops: hops, loop: false, finalUrl: cur, final: res };
}

/* ============================================================ robots.txt = */

function parseRobots_(txt) {
  const groups = [], sitemaps = [];
  let cur = null, lastAgent = false;
  String(txt || '').split(/\r?\n/).forEach(line => {
    line = line.replace(/#.*$/, '').trim();
    const i = line.indexOf(':');
    if (!line || i < 0) return;
    const k = line.slice(0, i).trim().toLowerCase(), v = line.slice(i + 1).trim();
    if (k === 'user-agent') {
      if (!cur || !lastAgent) { cur = { agents: [], rules: [] }; groups.push(cur); }
      cur.agents.push(v.toLowerCase()); lastAgent = true; return;
    }
    if (k === 'sitemap') { if (v) sitemaps.push(v); return; }
    lastAgent = false;
    if (!cur) return;
    if (k === 'allow' || k === 'disallow') cur.rules.push({ allow: k === 'allow', path: v });
  });
  return { groups: groups, sitemaps: sitemaps };
}

function robotsRulesFor_(robots, token) {
  token = String(token || '*').toLowerCase();
  let best = -1, rules = [], found = false;
  robots.groups.forEach(g => g.agents.forEach(a => {
    if (a === '*') return;
    if (token === a || token.indexOf(a) === 0) {
      if (a.length > best) { best = a.length; rules = []; }
      if (a.length === best) { rules = rules.concat(g.rules); found = true; }
    }
  }));
  if (!found) robots.groups.forEach(g => { if (g.agents.indexOf('*') >= 0) { rules = rules.concat(g.rules); found = true; } });
  return { rules: rules, matchedGroup: found };
}

function robotsPatternRe_(p) {
  let anchored = false;
  if (p.slice(-1) === '$') { anchored = true; p = p.slice(0, -1); }
  const re = p.split('*').map(x => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*');
  return new RegExp('^' + re + (anchored ? '$' : ''));
}

/** true = allowed. robots may be null (no robots.txt = everything allowed). */
function robotsAllowed_(robots, token, url) {
  if (!robots) return true;
  const path = pathOf_(url);
  if (path === '/robots.txt') return true;
  const rs = robotsRulesFor_(robots, token).rules;
  let bestLen = -1, allow = true;
  rs.forEach(r => {
    if (!r.path) return;               // "Disallow:" (empty) = allow all
    let ok = false;
    try { ok = robotsPatternRe_(r.path).test(path); } catch (e) { ok = false; }
    if (!ok) {                          // also match percent-decoded path
      try { ok = robotsPatternRe_(r.path).test(decodeURIComponent(path)); } catch (e) { ok = false; }
    }
    if (!ok) return;
    const len = r.path.length;
    if (len > bestLen || (len === bestLen && r.allow)) { bestLen = len; allow = r.allow; }
  });
  return allow;
}

/* ============================================================= sitemaps == */

function extractLocs_(xml) {
  const out = [];
  const re = /<loc>\s*(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?\s*<\/loc>/gi;
  let m;
  while ((m = re.exec(xml))) out.push(decodeEntities_(m[1].trim()));
  return out;
}

/**
 * Reads sitemap(s). listed = from robots.txt; guessed = /sitemap.xml etc. (only reported when found).
 * Returns {sitemaps:[rows], urls:[[url, sitemap]]}.
 */
function readSitemaps_(listed, guessed, cfg, limitUrls) {
  const rows = [], urls = [], seenSm = {}, seenUrl = {};
  const queue = listed.slice();
  const guess = guessed.slice();
  let fetched = 0;
  while ((queue.length || guess.length) && fetched < 60 && timeLeft_() > 20000) {
    let isGuess = false;
    let sm;
    if (queue.length) sm = queue.shift();
    else { if (rows.some(r => r.status === 200 && r.type !== 'Unknown')) break; sm = guess.shift(); isGuess = true; }
    if (seenSm[sm]) continue;
    seenSm[sm] = true; fetched++;
    const f = fetchFollow_(sm, cfg);
    const code = f.final.code;
    if (isGuess && code !== 200) continue;
    const row = { url: sm, status: code, finalUrl: f.finalUrl, type: '', count: 0, valid: '', error: f.final.error || '', bytes: 0, source: isGuess ? 'Default location' : (listed.indexOf(sm) >= 0 ? 'robots.txt' : 'Sitemap index') };
    if (code === 200 && f.final.resp) {
      let text = '';
      try {
        const blob = f.final.resp.getBlob();
        row.bytes = f.final.resp.getContent().length;
        const ct = (f.final.headers['content-type'] || '').toLowerCase();
        if (/\.gz($|\?)/i.test(sm) || /gzip/.test(ct)) {
          try { text = Utilities.ungzip(blob.setContentType('application/x-gzip')).getDataAsString(); } catch (e) { text = f.final.resp.getContentText(); }
        } else text = f.final.resp.getContentText();
      } catch (e) { row.error = 'Could not read: ' + e.message; }
      if (text) {
        try { XmlService.parse(text.replace(/^﻿/, '')); row.valid = 'Yes'; }
        catch (e) { row.valid = 'No'; row.error = ('Invalid XML: ' + e.message).slice(0, 200); }
        const locs = extractLocs_(text);
        if (/<sitemapindex[\s>]/i.test(text)) {
          row.type = 'Index';
          locs.forEach(l => { const r = resolveUrl_(sm, l); if (r && !seenSm[r]) queue.push(r); });
        } else if (/<urlset[\s>]/i.test(text)) {
          row.type = 'URL set';
          locs.forEach(l => {
            const r = normalizeUrl_(resolveUrl_(sm, l), cfg);
            if (r && !seenUrl[r] && urls.length < limitUrls) { seenUrl[r] = true; urls.push([r, sm]); }
          });
        } else { row.type = 'Unknown'; if (!row.error) row.error = 'Not a sitemap (no <urlset> or <sitemapindex>)'; row.valid = 'No'; }
        row.count = locs.length;
        if (locs.length > 50000) row.error = (row.error ? row.error + '; ' : '') + 'More than 50,000 URLs';
        if (row.bytes > 50 * 1024 * 1024) row.error = (row.error ? row.error + '; ' : '') + 'Larger than 50 MB';
      }
    }
    if (isGuess && row.type !== 'Index' && row.type !== 'URL set') continue;
    rows.push(row);
  }
  return { sitemaps: rows, urls: urls };
}

/* ======================================================== JS rendering === */

const JS_FRAMEWORKS_ = ['Next.js', 'Nuxt', 'Angular', 'React', 'Vue', 'Gatsby', 'Remix', 'Svelte', 'Ember', 'Preact', 'Astro'];

/** Returns rendered HTML from the configured provider. Throws on failure. */
function renderPage_(url, cfg) {
  const p = String(cfg.renderProvider || '').toLowerCase();
  const t0 = Date.now();
  let r;
  if (p.indexOf('cloud') === 0) {
    if (!cfg.cfAccount || !cfg.cfToken) throw new Error('Cloudflare account ID and API token are required in Settings');
    const body = JSON.stringify({ url: url, gotoOptions: { waitUntil: 'networkidle2', timeout: 30000 }, rejectResourceTypes: ['image', 'media', 'font'] });
    const opt = { method: 'post', contentType: 'application/json', payload: body, muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + cfg.cfToken } };
    const base = 'https://api.cloudflare.com/client/v4/accounts/' + encodeURIComponent(cfg.cfAccount);
    r = UrlFetchApp.fetch(base + '/browser-rendering/content', opt);
    if (r.getResponseCode() === 404) r = UrlFetchApp.fetch(base + '/browser-run/content', opt);
  } else if (p.indexOf('browserless') === 0) {
    if (!cfg.blToken) throw new Error('Browserless API token is required in Settings');
    r = UrlFetchApp.fetch(String(cfg.blEndpoint || 'https://production-sfo.browserless.io').replace(/\/+$/, '') + '/content?token=' + encodeURIComponent(cfg.blToken), {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: { 'Cache-Control': 'no-cache' },
      payload: JSON.stringify({ url: url, gotoOptions: { waitUntil: 'networkidle2', timeout: 30000 }, rejectResourceTypes: ['image', 'media', 'font'] })
    });
  } else if (p.indexOf('custom') === 0) {
    if (!cfg.customRender || cfg.customRender.indexOf('{url}') < 0) throw new Error('Custom render URL must contain {url}');
    r = UrlFetchApp.fetch(cfg.customRender.replace('{url}', encodeURIComponent(url)), { muteHttpExceptions: true });
  } else throw new Error('Unknown render provider: ' + cfg.renderProvider);
  const code = r.getResponseCode();
  let body = r.getContentText();
  if (code === 429) throw new Error('Renderer quota reached (HTTP 429). Free quota resets daily/monthly.');
  if (code >= 400) throw new Error('Renderer HTTP ' + code + ': ' + body.slice(0, 160));
  if (/^\s*[\[{]/.test(body)) {
    let j = null;
    try { j = JSON.parse(body); } catch (e) { j = null; }
    if (j) {
      if (j.success === false) throw new Error('Renderer error: ' + JSON.stringify(j.errors || j).slice(0, 200));
      body = typeof j.result === 'string' ? j.result : (j.html || j.content || (j.result && j.result.html) || '');
    }
  }
  if (!body || body.length < 50) throw new Error('Renderer returned empty HTML');
  return { html: body, ms: Date.now() - t0 };
}

/** Decide whether a page should be rendered (Auto mode). */
function needsRender_(a, cfg) {
  if (cfg.jsMode === 'off') return false;
  if (cfg.jsMode === 'always') return true;
  const isJs = a.framework.some(f => JS_FRAMEWORKS_.indexOf(f) >= 0);
  return a.spaShell || (isJs && a.words < 200);
}


/* ========================================================= HTML parsing == */

function findTags_(html, name) {
  const re = new RegExp('<' + name + '(?=[\\s/>])(?:[^>"\']|"[^"]*"|\'[^\']*\')*>', 'gi');
  return html.match(re) || [];
}

function getElements_(html, name) {
  const re = new RegExp('<' + name + '(?=[\\s/>])((?:[^>"\']|"[^"]*"|\'[^\']*\')*)>([\\s\\S]*?)<\\/' + name + '\\s*>', 'gi');
  const out = [];
  let m;
  while ((m = re.exec(html))) out.push({ attrs: parseAttrs_('<x' + m[1] + '>'), inner: m[2], index: m.index });
  return out;
}

function parseAttrs_(tag) {
  const attrs = {};
  const inner = String(tag).replace(/^<\s*[^\s>\/]+/, '').replace(/\/?>$/, '');
  const re = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  while ((m = re.exec(inner))) {
    const k = m[1].toLowerCase();
    if (!(k in attrs)) attrs[k] = m[2] !== undefined ? m[2] : m[3] !== undefined ? m[3] : m[4] !== undefined ? m[4] : '';
  }
  return attrs;
}

function stripTags_(s) { return decodeEntities_(String(s || '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim(); }

function removeBlocks_(html, names) {
  return html.replace(new RegExp('<(' + names.join('|') + ')\\b[\\s\\S]*?<\\/\\1\\s*>', 'gi'), ' ');
}

function visibleText_(html) { return stripTags_(removeBlocks_(html, ['script', 'style', 'noscript', 'template', 'svg', 'iframe', 'object', 'canvas', 'head', 'select'])); }

const CJK_RE_ = /[฀-๿぀-ヿ㐀-鿿가-힯豈-﫿]/g;
function countWords_(t) {
  if (!t) return 0;
  const cjk = (t.match(CJK_RE_) || []).length;
  const words = t.replace(CJK_RE_, ' ').split(/\s+/).filter(x => /[\p{L}\p{N}]/u.test(x)).length;
  return words + Math.round(cjk / 2);
}

function md5_(s) {
  const b = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, s, Utilities.Charset.UTF_8);
  return b.map(x => ('0' + (x & 0xff).toString(16)).slice(-2)).join('');
}

function fnv1a_(s, seed) {
  let h = (0x811c9dc5 ^ seed) >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}

/** 64-bit SimHash of 3-word shingles, as 16 hex chars. */
function simhash_(text) {
  const w = String(text || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (w.length < 8) return '';
  const v = new Array(64).fill(0);
  const n = Math.min(w.length - 2, 6000);
  for (let i = 0; i < n; i++) {
    const sh = w[i] + ' ' + w[i + 1] + ' ' + w[i + 2];
    const a = fnv1a_(sh, 0), b = fnv1a_(sh, 0x9e3779b9);
    for (let k = 0; k < 32; k++) { v[k] += ((a >>> k) & 1) ? 1 : -1; v[32 + k] += ((b >>> k) & 1) ? 1 : -1; }
  }
  let lo = 0, hi = 0;
  for (let k = 0; k < 32; k++) { if (v[k] > 0) lo |= (1 << k); if (v[32 + k] > 0) hi |= (1 << k); }
  return ('00000000' + (hi >>> 0).toString(16)).slice(-8) + ('00000000' + (lo >>> 0).toString(16)).slice(-8);
}

function hamming_(a, b) {
  if (!a || !b) return 64;
  let d = 0;
  for (let i = 0; i < 16; i += 8) {
    let x = (parseInt(a.substr(i, 8), 16) ^ parseInt(b.substr(i, 8), 16)) >>> 0;
    while (x) { x &= x - 1; d++; }
  }
  return d;
}

function relHas_(rel, token) { return (' ' + String(rel || '').toLowerCase().replace(/\s+/g, ' ') + ' ').indexOf(' ' + token + ' ') >= 0; }

function detectFramework_(html) {
  const f = [];
  const t = (re, name) => { if (re.test(html) && f.indexOf(name) < 0) f.push(name); };
  t(/id=["']__next["']|__NEXT_DATA__|\/_next\/static\//, 'Next.js');
  t(/__NUXT__|\/_nuxt\//, 'Nuxt');
  t(/ng-version=|<app-root[\s>]|ng-app=/, 'Angular');
  t(/data-reactroot|react-dom|__REACT_DEVTOOLS|\/static\/js\/main\.[a-f0-9]{6,}\.js|<div id=["']root["']/, 'React');
  t(/data-v-[a-f0-9]{6,}|data-server-rendered|<div id=["']app["']|vue(\.runtime)?(\.global)?(\.prod)?(\.min)?\.js/, 'Vue');
  t(/___gatsby/, 'Gatsby');
  t(/__remixContext|__remixManifest/, 'Remix');
  t(/__sveltekit|svelte-[a-z0-9]{5,}/, 'Svelte');
  t(/<astro-island/, 'Astro');
  t(/ember-application|ember-view/, 'Ember');
  t(/\/wp-content\/|\/wp-includes\//, 'WordPress');
  t(/cdn\.shopify\.com|Shopify\.theme/, 'Shopify');
  t(/static\.wixstatic\.com|wix-code/, 'Wix');
  t(/squarespace\.com\/universal|static1\.squarespace/, 'Squarespace');
  t(/data-wf-site|webflow\.js/, 'Webflow');
  return f;
}

const PLACEHOLDER_RE_ = /lorem ipsum|dolor sit amet|consectetur adipiscing|just another wordpress site|hello world!|this is an example page|this is your first post|sample page|your (content|text|title|description) (goes )?here|insert (your )?(text|content) here|add your (own )?(text|content|description) here|replace (this|with your) (text|content)|edit this text|placeholder text|under construction|\[(insert|add) [^\]]{2,30}\]/i;
const SOFT404_RE_ = /\b(page|file|content|post|product)\s+(was\s+)?(not found|cannot be found|could not be found|doesn'?t exist|does not exist|no longer exists)|\berror\s*404\b|\b404\b[^a-z]{0,10}(error|not found|page)/i;

/**
 * Parses one HTML document. Returns a plain object with everything the audit needs.
 */
function analyzeHtml_(html, pageUrl) {
  const a = { issues: [] };
  const h = String(html || '').replace(/<!--[\s\S]*?-->/g, ' ');
  const noSvg = h.replace(/<svg\b[\s\S]*?<\/svg\s*>/gi, ' ');
  const headM = /<head\b[^>]*>([\s\S]*?)<\/head\s*>/i.exec(h);
  const head = headM ? headM[1] : h.slice(0, 60000);

  let base = pageUrl;
  const baseTag = findTags_(head, 'base')[0];
  if (baseTag) { const bh = parseAttrs_(baseTag).href; const r = bh && resolveUrl_(pageUrl, bh); if (r) base = r; }

  const htmlTag = findTags_(h, 'html')[0];
  const ha = htmlTag ? parseAttrs_(htmlTag) : {};
  a.lang = String(ha.lang || ha['xml:lang'] || '').trim();

  // <title>
  const titles = getElements_(noSvg, 'title').map(e => stripTags_(e.inner));
  a.titleCount = titles.length;
  a.title = titles[0] || '';

  // <meta>
  const metas = findTags_(h, 'meta').map(parseAttrs_);
  const metaName = n => metas.filter(m => String(m.name || '').toLowerCase() === n);
  const descs = metaName('description');
  a.descCount = descs.length;
  a.desc = descs.length ? decodeEntities_(String(descs[0].content || '')).replace(/\s+/g, ' ').trim() : '';
  a.robotsMeta = metaName('robots').concat(metaName('googlebot')).map(m => String(m.content || '').toLowerCase().trim()).filter(Boolean).join(', ');
  a.viewport = metaName('viewport').length ? String(metaName('viewport')[0].content || '') : '';
  a.charset = metas.some(m => 'charset' in m || /content-type/i.test(m['http-equiv'] || '')) ? 'Yes' : '';
  const refresh = metas.find(m => String(m['http-equiv'] || '').toLowerCase() === 'refresh');
  a.refresh = refresh ? String(refresh.content || '') : '';
  a.og = {}; a.tw = {};
  metas.forEach(m => {
    const key = String(m.property || m.name || '').toLowerCase();
    const val = decodeEntities_(String(m.content || '')).trim();
    if (key.indexOf('og:') === 0 && !(key in a.og)) a.og[key.slice(3)] = val;
    if (key.indexOf('twitter:') === 0 && !(key in a.tw)) a.tw[key.slice(8)] = val;
  });

  // <link>
  const links = findTags_(h, 'link').map(parseAttrs_);
  const canon = links.filter(l => relHas_(l.rel, 'canonical'));
  a.canonicalRaw = canon.map(l => String(l.href || '').trim());
  a.canonicals = a.canonicalRaw.map(x => resolveUrl_(base, x) || x);
  a.hreflang = links.filter(l => relHas_(l.rel, 'alternate') && l.hreflang).map(l => [String(l.hreflang).trim(), resolveUrl_(base, l.href) || String(l.href || '')]);
  a.css = links.filter(l => relHas_(l.rel, 'stylesheet') && l.href).map(l => resolveUrl_(base, l.href)).filter(Boolean);
  const amp = links.find(l => relHas_(l.rel, 'amphtml'));
  a.ampUrl = amp ? resolveUrl_(base, amp.href) || '' : '';

  // <script>
  const scripts = getElements_(h, 'script');
  a.js = scripts.filter(s => s.attrs.src).map(s => resolveUrl_(base, s.attrs.src)).filter(Boolean);
  a.inlineScripts = scripts.filter(s => !s.attrs.src && !/json/i.test(s.attrs.type || '')).length;
  a.jsonLd = scripts.filter(s => /ld\+json/i.test(s.attrs.type || '')).map(s => s.inner);

  // body / text
  const bodyM = /<body\b[^>]*>([\s\S]*)<\/body\s*>/i.exec(h) || /<body\b[^>]*>([\s\S]*)$/i.exec(h);
  const body = bodyM ? bodyM[1] : h.replace(/<head\b[\s\S]*?<\/head\s*>/i, ' ');
  const text = visibleText_(body);
  a.words = countWords_(text);
  let main = '';
  const mains = getElements_(body, 'main').concat(getElements_(body, 'article'));
  if (mains.length) main = mains.map(e => e.inner).join(' ');
  else main = removeBlocks_(body, ['header', 'nav', 'footer', 'aside', 'form']);
  a.mainWords = countWords_(visibleText_(main));
  a.htmlBytes = Utilities.newBlob(String(html || '')).getBytes().length;
  a.textBytes = Utilities.newBlob(text).getBytes().length;
  a.ratio = a.htmlBytes ? Math.round(a.textBytes / a.htmlBytes * 1000) / 10 : 0;
  const norm = text.toLowerCase().replace(/\s+/g, ' ').trim();
  a.hash = norm ? 'm' + md5_(norm) : '';  // prefix stops Sheets turning a hash into a number
  a.sim = simhash_(norm);
  a.text = norm.slice(0, 12000);
  a.placeholder = (PLACEHOLDER_RE_.exec(text) || [''])[0];
  a.soft404 = SOFT404_RE_.test(a.title) || (a.words < 400 && SOFT404_RE_.test(text.slice(0, 2000)));
  a.framework = detectFramework_(h);
  a.spaShell = a.words < 50 && a.js.length + a.inlineScripts > 0 &&
    (/<div[^>]+id=["'](root|app|__next|___gatsby|svelte|main-app)["'][^>]*>\s*<\/div>/i.test(body) || /<noscript[^>]*>[^<]*(enable|need|requires?)[^<]{0,20}javascript/i.test(html) || a.words < 5);

  // headings
  const hs = [];
  const hre = /<h([1-6])\b(?:[^>"']|"[^"]*"|'[^']*')*>([\s\S]*?)<\/h\1\s*>/gi;
  let m;
  while ((m = hre.exec(noSvg))) {
    let t = stripTags_(m[2]);
    if (!t) { const img = findTags_(m[2], 'img')[0]; if (img) t = String(parseAttrs_(img).alt || '').trim(); }
    hs.push([Number(m[1]), t]);
  }
  a.headings = hs;
  a.h1s = hs.filter(x => x[0] === 1).map(x => x[1]);
  a.hCounts = [1, 2, 3, 4, 5, 6].map(l => hs.filter(x => x[0] === l).length);
  a.headingSkips = [];
  let prev = 0;
  hs.forEach(x => { if (prev && x[0] > prev + 1) a.headingSkips.push('H' + prev + '→H' + x[0]); prev = x[0]; });
  a.firstHeading = hs.length ? hs[0][0] : 0;

  // images
  a.imgs = findTags_(body, 'img').map((tag, i) => {
    const at = parseAttrs_(tag);
    let raw = at.src || '';
    if (!raw || /^data:/i.test(raw)) raw = at['data-src'] || at['data-lazy-src'] || at['data-original'] || at['data-srcset'] || raw;
    if ((!raw || /^data:/i.test(raw)) && at.srcset) raw = String(at.srcset).trim().split(/\s+/)[0];
    raw = String(raw || '').trim();
    const isData = /^data:/i.test(raw);
    return {
      src: isData ? 'data:' : (resolveUrl_(base, raw) || ''), raw: raw.slice(0, 300), hasAlt: 'alt' in at, alt: String(at.alt || '').trim(),
      w: at.width || '', h: at.height || '', loading: String(at.loading || '').toLowerCase(),
      lazyAttr: !!(at['data-src'] || at['data-lazy-src'] || /\blazy/i.test(at.class || '')), idx: i
    };
  });

  // anchors
  const are = /<a\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)<\/a\s*>/gi;
  a.links = [];
  const seenLink = {};
  while ((m = are.exec(noSvg))) {
    const at = parseAttrs_('<a' + m[1] + '>');
    if (!('href' in at)) continue;
    const url = resolveUrl_(base, at.href);
    if (!url) continue;
    let txt = stripTags_(m[2]);
    if (!txt) { const im = findTags_(m[2], 'img').map(parseAttrs_).map(x => String(x.alt || '').trim()).filter(Boolean); txt = im.join(' '); }
    if (!txt) txt = String(at['aria-label'] || at.title || '').trim();
    const rel = String(at.rel || '').toLowerCase().trim();
    const key = url + '|' + txt + '|' + rel;
    if (seenLink[key]) continue;
    seenLink[key] = true;
    a.links.push({ url: url, text: txt.slice(0, 200), rel: rel });
  }

  // mixed content
  a.mixed = [];
  if (/^https:/i.test(pageUrl)) {
    const push = u => { if (/^http:\/\//i.test(String(u || '').trim()) && a.mixed.length < 30) a.mixed.push(String(u).trim()); };
    ['img', 'script', 'iframe', 'audio', 'video', 'source', 'embed', 'track', 'input'].forEach(tn => findTags_(h, tn).forEach(t => {
      const at = parseAttrs_(t); push(at.src);
      if (at.srcset) String(at.srcset).split(',').forEach(p => push(p.trim().split(/\s+/)[0]));
    }));
    links.filter(l => /stylesheet|icon|preload|manifest|modulepreload/i.test(l.rel || '')).forEach(l => push(l.href));
    findTags_(h, 'object').forEach(t => push(parseAttrs_(t).data));
  }

  // structured data
  const sd = validateSchema_(a.jsonLd, h);
  a.schemaItems = sd.items; a.schemaTypes = sd.types; a.schemaIssues = sd.issues;
  return a;
}

/* ===================================================== image headers ==== */

function imageInfo_(bytes, contentType) {
  const n = bytes ? bytes.length : 0;
  const b = i => bytes[i] & 0xff;
  const ct = String(contentType || '').toLowerCase();
  const res = { fmt: '', w: '', h: '' };
  if (n > 24 && b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4E && b(3) === 0x47) {
    res.fmt = 'png'; res.w = ((b(16) << 24) | (b(17) << 16) | (b(18) << 8) | b(19)) >>> 0; res.h = ((b(20) << 24) | (b(21) << 16) | (b(22) << 8) | b(23)) >>> 0;
  } else if (n >= 10 && b(0) === 0x47 && b(1) === 0x49 && b(2) === 0x46) {
    res.fmt = 'gif'; res.w = b(6) | (b(7) << 8); res.h = b(8) | (b(9) << 8);
  } else if (n > 4 && b(0) === 0xFF && b(1) === 0xD8) {
    res.fmt = 'jpg';
    let i = 2;
    while (i < n - 9) {
      if (b(i) !== 0xFF) { i++; continue; }
      const mk = b(i + 1);
      if (mk === 0xD8 || mk === 0x01 || mk === 0xFF || (mk >= 0xD0 && mk <= 0xD7)) { i += (mk === 0xFF ? 1 : 2); continue; }
      const len = (b(i + 2) << 8) | b(i + 3);
      if (mk >= 0xC0 && mk <= 0xCF && mk !== 0xC4 && mk !== 0xC8 && mk !== 0xCC) { res.h = (b(i + 5) << 8) | b(i + 6); res.w = (b(i + 7) << 8) | b(i + 8); break; }
      i += 2 + len;
    }
  } else if (n >= 30 && b(0) === 0x52 && b(1) === 0x49 && b(2) === 0x46 && b(3) === 0x46 && b(8) === 0x57 && b(9) === 0x45 && b(10) === 0x42 && b(11) === 0x50) {
    res.fmt = 'webp';
    const chunk = String.fromCharCode(b(12), b(13), b(14), b(15));
    if (chunk === 'VP8 ') { res.w = (b(26) | (b(27) << 8)) & 0x3fff; res.h = (b(28) | (b(29) << 8)) & 0x3fff; }
    else if (chunk === 'VP8L') { const bits = (b(21) | (b(22) << 8) | (b(23) << 16) | (b(24) << 24)) >>> 0; res.w = (bits & 0x3FFF) + 1; res.h = ((bits >>> 14) & 0x3FFF) + 1; }
    else if (chunk === 'VP8X') { res.w = 1 + (b(24) | (b(25) << 8) | (b(26) << 16)); res.h = 1 + (b(27) | (b(28) << 8) | (b(29) << 16)); }
  } else if (n > 16 && String.fromCharCode(b(4), b(5), b(6), b(7)) === 'ftyp' && /avi[fs]/.test(String.fromCharCode(b(8), b(9), b(10), b(11)))) {
    res.fmt = 'avif';
    for (let i = 12; i < Math.min(n - 16, 4000); i++) {
      if (b(i) === 0x69 && b(i + 1) === 0x73 && b(i + 2) === 0x70 && b(i + 3) === 0x65) { // 'ispe'
        res.w = ((b(i + 8) << 24) | (b(i + 9) << 16) | (b(i + 10) << 8) | b(i + 11)) >>> 0;
        res.h = ((b(i + 12) << 24) | (b(i + 13) << 16) | (b(i + 14) << 8) | b(i + 15)) >>> 0; break;
      }
    }
  } else if (/svg/.test(ct) || (n > 4 && /^\s*(<\?xml|<svg)/i.test(String.fromCharCode.apply(null, bytes.slice(0, 100).map(x => x & 0xff))))) res.fmt = 'svg';
  else if (/ico|icon/.test(ct)) res.fmt = 'ico';
  else if (/bmp/.test(ct)) res.fmt = 'bmp';
  else if (/image\/(\w+)/.test(ct)) res.fmt = /image\/(\w+)/.exec(ct)[1];
  return res;
}

/* ================================================== structured data ===== */

const SCHEMA_TYPES_ = ('Thing,Action,SearchAction,ReadAction,BuyAction,OrderAction,ViewAction,WatchAction,ListenAction,EntryPoint,CreativeWork,Article,NewsArticle,BlogPosting,TechArticle,ScholarlyArticle,Report,AnalysisNewsArticle,OpinionNewsArticle,ReviewNewsArticle,LiveBlogPosting,SocialMediaPosting,DiscussionForumPosting,Blog,Book,Chapter,Clip,Comment,Conversation,Course,CourseInstance,Dataset,DataDownload,DataCatalog,DigitalDocument,EducationalOccupationalCredential,Episode,Game,VideoGame,HowTo,HowToStep,HowToSection,HowToDirection,HowToTip,HowToSupply,HowToTool,MediaObject,ImageObject,VideoObject,AudioObject,MusicRecording,MusicAlbum,MusicPlaylist,Movie,TVSeries,TVEpisode,Podcast,PodcastEpisode,PodcastSeries,Photograph,Recipe,Review,EmployerReview,CriticReview,ClaimReview,Question,Answer,Quiz,SoftwareApplication,MobileApplication,WebApplication,SoftwareSourceCode,WebPage,AboutPage,CheckoutPage,CollectionPage,ContactPage,FAQPage,ItemPage,MedicalWebPage,ProfilePage,QAPage,RealEstateListing,SearchResultsPage,WebPageElement,SiteNavigationElement,WPHeader,WPFooter,WPSideBar,WPAdBlock,Table,WebSite,WebContent,SpecialAnnouncement,Guide,Menu,MenuSection,Map,Message,EmailMessage,Thesis,Legislation,LearningResource,Syllabus,Certification,Event,BusinessEvent,ChildrensEvent,ComedyEvent,CourseInstance,DanceEvent,DeliveryEvent,EducationEvent,ExhibitionEvent,Festival,FoodEvent,Hackathon,LiteraryEvent,MusicEvent,PublicationEvent,SaleEvent,ScreeningEvent,SocialEvent,SportsEvent,TheaterEvent,VisualArtsEvent,EventSeries,VirtualLocation,Intangible,AggregateRating,Rating,EndorsementRating,Brand,BreadcrumbList,ItemList,ListItem,OfferCatalog,HowToItem,Offer,AggregateOffer,OfferShippingDetails,ShippingDeliveryTime,ShippingRateSettings,DefinedRegion,MerchantReturnPolicy,MerchantReturnPolicySeasonalOverride,MemberProgram,MemberProgramTier,PriceSpecification,UnitPriceSpecification,CompoundPriceSpecification,DeliveryChargeSpecification,PaymentChargeSpecification,MonetaryAmount,MonetaryAmountDistribution,QuantitativeValue,QuantitativeValueDistribution,PropertyValue,PropertyValueSpecification,StructuredValue,ContactPoint,PostalAddress,GeoCoordinates,GeoShape,GeoCircle,OpeningHoursSpecification,NutritionInformation,InteractionCounter,Duration,Language,Occupation,JobPosting,Service,BroadcastService,CableOrSatelliteService,FinancialProduct,LoanOrCredit,BankAccount,PaymentCard,InvestmentOrDeposit,CurrencyConversionService,FoodService,GovernmentService,Taxi,TaxiService,WebAPI,Trip,BusTrip,Flight,TrainTrip,BoatTrip,TouristTrip,Reservation,FlightReservation,LodgingReservation,EventReservation,FoodEstablishmentReservation,RentalCarReservation,BusReservation,TrainReservation,Ticket,Seat,Invoice,Order,OrderItem,ParcelDelivery,ProgramMembership,Audience,PeopleAudience,BusinessAudience,EducationalAudience,Demand,Grant,Role,OrganizationRole,EmployeeRole,PerformanceRole,LinkRole,SpeakableSpecification,DefinedTerm,DefinedTermSet,CategoryCode,Enumeration,ItemAvailability,OfferItemCondition,Product,ProductGroup,ProductModel,IndividualProduct,SomeProducts,Vehicle,Car,Motorcycle,BusOrCoach,Person,Patient,Organization,Corporation,Airline,Consortium,EducationalOrganization,CollegeOrUniversity,ElementarySchool,HighSchool,MiddleSchool,Preschool,School,FundingScheme,GovernmentOrganization,LibrarySystem,MedicalOrganization,NGO,NewsMediaOrganization,OnlineBusiness,OnlineStore,PerformingGroup,MusicGroup,DanceGroup,TheaterGroup,PoliticalParty,Project,ResearchProject,FundingAgency,ResearchOrganization,SearchRescueOrganization,SportsOrganization,SportsTeam,WorkersUnion,Place,Accommodation,Apartment,House,SingleFamilyResidence,Room,HotelRoom,MeetingRoom,Suite,CampingPitch,AdministrativeArea,City,Country,State,SchoolDistrict,CivicStructure,Airport,Aquarium,Beach,BoatTerminal,Bridge,BusStation,BusStop,Campground,Cemetery,Crematorium,EventVenue,FireStation,GovernmentBuilding,CityHall,Courthouse,DefenceEstablishment,Embassy,LegislativeBuilding,Hospital,MovieTheater,Museum,MusicVenue,Park,ParkingFacility,PerformingArtsTheater,PlaceOfWorship,Church,Mosque,Synagogue,HinduTemple,BuddhistTemple,Playground,PoliceStation,PublicToilet,RVPark,StadiumOrArena,SubwayStation,TaxiStand,TrainStation,Zoo,Landform,BodyOfWater,Continent,Mountain,Volcano,LandmarksOrHistoricalBuildings,Residence,ApartmentComplex,GatedResidenceCommunity,TouristAttraction,TouristDestination,MedicalEntity,MedicalCondition,Drug,MedicalProcedure,MedicalTest,AnatomicalStructure,Substance,DietarySupplement,ExercisePlan,Diet,Physician,MedicalClinic,Pharmacy,DiagnosticLab,VeterinaryCare,Dentist,Optician,MedicalBusiness,BioChemEntity,ChemicalSubstance,Gene,MolecularEntity,Protein,Taxon,Claim,Statement,MathSolver').split(',');

const LOCAL_BUSINESS_TYPES_ = ('LocalBusiness,AnimalShelter,ArchiveOrganization,AutomotiveBusiness,AutoBodyShop,AutoDealer,AutoPartsStore,AutoRental,AutoRepair,AutoWash,GasStation,MotorcycleDealer,MotorcycleRepair,ChildCare,DryCleaningOrLaundry,EmergencyService,EmploymentAgency,EntertainmentBusiness,AdultEntertainment,AmusementPark,ArtGallery,Casino,ComedyClub,NightClub,FinancialService,AccountingService,AutomatedTeller,BankOrCreditUnion,InsuranceAgency,FoodEstablishment,Bakery,BarOrPub,Brewery,CafeOrCoffeeShop,Distillery,FastFoodRestaurant,IceCreamShop,Restaurant,Winery,GovernmentOffice,PostOffice,HealthAndBeautyBusiness,BeautySalon,DaySpa,HairSalon,HealthClub,NailSalon,TattooParlor,HomeAndConstructionBusiness,Electrician,GeneralContractor,HVACBusiness,HousePainter,Locksmith,MovingCompany,Plumber,RoofingContractor,InternetCafe,LegalService,Attorney,Notary,Library,LodgingBusiness,BedAndBreakfast,Hostel,Hotel,Motel,Resort,SkiResort,VacationRental,ProfessionalService,RadioStation,RealEstateAgent,RecyclingCenter,SelfStorage,ShoppingCenter,SportsActivityLocation,BowlingAlley,ExerciseGym,GolfCourse,PublicSwimmingPool,SkiResort,SportsClub,StadiumOrArena,TennisComplex,Store,BikeStore,BookStore,ClothingStore,ComputerStore,ConvenienceStore,DepartmentStore,ElectronicsStore,Florist,FurnitureStore,GardenStore,GroceryStore,HardwareStore,HobbyShop,HomeGoodsStore,JewelryStore,LiquorStore,MensClothingStore,MobilePhoneStore,MovieRentalStore,MusicStore,OfficeEquipmentStore,OutletStore,PawnShop,PetStore,ShoeStore,SportingGoodsStore,TireShop,ToyStore,WholesaleStore,TelevisionStation,TouristInformationCenter,TravelAgency,MedicalBusiness,Dentist,Optician,Pharmacy,Physician,MedicalClinic,DiagnosticLab,VeterinaryCare').split(',');

const SCHEMA_TYPE_SET_ = (function () { const o = {}; SCHEMA_TYPES_.concat(LOCAL_BUSINESS_TYPES_).forEach(t => o[t.toLowerCase()] = t); return o; })();

const THING_PROPS_ = 'name,description,url,image,sameAs,identifier,alternateName,mainEntityOfPage,potentialAction,additionalType,disambiguatingDescription,subjectOf,owner';
const SCHEMA_PROPS_ = {
  Product: THING_PROPS_ + ',additionalProperty,aggregateRating,asin,audience,award,awards,brand,category,color,countryOfAssembly,countryOfLastProcessing,countryOfOrigin,depth,funding,gtin,gtin8,gtin12,gtin13,gtin14,hasAdultConsideration,hasCertification,hasEnergyConsumptionDetails,hasMeasurement,hasMerchantReturnPolicy,height,inProductGroupWithID,isAccessoryOrSparePartFor,isConsumableFor,isFamilyFriendly,isRelatedTo,isSimilarTo,isVariantOf,itemCondition,keywords,logo,manufacturer,material,mobileUrl,model,mpn,negativeNotes,nsn,offers,pattern,positiveNotes,productID,productionDate,purchaseDate,releaseDate,review,reviews,size,sku,slogan,weight,width,hasVariant,variesBy,productGroupID',
  Offer: THING_PROPS_ + ',acceptedPaymentMethod,addOn,advanceBookingRequirement,aggregateRating,areaServed,asin,availability,availabilityEnds,availabilityStarts,availableAtOrFrom,availableDeliveryMethod,businessFunction,category,checkoutPageURLTemplate,deliveryLeadTime,eligibleCustomerType,eligibleDuration,eligibleQuantity,eligibleRegion,eligibleTransactionVolume,gtin,gtin8,gtin12,gtin13,gtin14,hasAdultConsideration,hasMeasurement,hasMerchantReturnPolicy,includesObject,ineligibleRegion,inventoryLevel,isFamilyFriendly,itemCondition,itemOffered,leaseLength,mobileUrl,mpn,offeredBy,price,priceCurrency,priceSpecification,priceValidUntil,review,reviews,seller,serialNumber,shippingDetails,sku,validFrom,validThrough,warranty,validForMemberTier',
  BreadcrumbList: THING_PROPS_ + ',itemListElement,itemListOrder,numberOfItems',
  ListItem: THING_PROPS_ + ',item,nextItem,position,previousItem',
  AggregateRating: THING_PROPS_ + ',itemReviewed,ratingCount,reviewCount,bestRating,ratingExplanation,ratingValue,reviewAspect,worstRating,author',
  Rating: THING_PROPS_ + ',bestRating,ratingExplanation,ratingValue,reviewAspect,worstRating,author',
  PostalAddress: THING_PROPS_ + ',addressCountry,addressLocality,addressRegion,postOfficeBoxNumber,postalCode,streetAddress,extendedAddress,areaServed,availableLanguage,contactOption,contactType,email,faxNumber,hoursAvailable,productSupported,telephone',
  GeoCoordinates: THING_PROPS_ + ',address,addressCountry,elevation,latitude,longitude,postalCode'
};
SCHEMA_PROPS_.AggregateOffer = SCHEMA_PROPS_.Offer + ',highPrice,lowPrice,offerCount,offers';
Object.keys(SCHEMA_PROPS_).forEach(k => { const o = {}; SCHEMA_PROPS_[k].split(',').forEach(p => o[p] = 1); SCHEMA_PROPS_[k] = o; });

// required (Error) / recommended (Notice) properties, based on Google rich result docs
const SCHEMA_RULES_ = {
  Product: { req: ['name'], oneOf: [['offers', 'review', 'aggregateRating']], rec: ['image', 'description', 'brand', 'sku'] },
  Offer: { oneOf: [['price', 'priceSpecification']], rec: ['priceCurrency', 'availability', 'url'] },
  AggregateOffer: { req: ['lowPrice', 'priceCurrency'], rec: ['highPrice', 'offerCount'] },
  Article: { rec: ['headline', 'image', 'datePublished', 'dateModified', 'author'] },
  BreadcrumbList: { req: ['itemListElement'] },
  ListItem: { req: ['position'] },
  Organization: { rec: ['name', 'url', 'logo'] },
  LocalBusiness: { req: ['name', 'address'], rec: ['telephone', 'url', 'image', 'geo', 'openingHoursSpecification', 'priceRange'] },
  FAQPage: { req: ['mainEntity'] },
  Question: { req: ['name', 'acceptedAnswer'] },
  Answer: { req: ['text'] },
  Review: { req: ['author', 'reviewRating'] },
  AggregateRating: { req: ['ratingValue'], oneOf: [['ratingCount', 'reviewCount']] },
  Rating: { req: ['ratingValue'] },
  Event: { req: ['name', 'startDate', 'location'], rec: ['endDate', 'eventStatus', 'image', 'description', 'offers', 'organizer'] },
  Recipe: { req: ['name', 'image'], rec: ['recipeIngredient', 'recipeInstructions', 'author', 'datePublished', 'totalTime'] },
  JobPosting: { req: ['title', 'description', 'datePosted', 'hiringOrganization'], oneOf: [['jobLocation', 'jobLocationType']], rec: ['validThrough', 'employmentType', 'baseSalary'] },
  VideoObject: { req: ['name', 'thumbnailUrl', 'uploadDate'], rec: ['description', 'contentUrl', 'duration'] },
  WebSite: { rec: ['name', 'url'] },
  Person: { rec: ['name'] },
  HowTo: { req: ['name', 'step'] },
  Course: { req: ['name', 'description'], rec: ['provider'] },
  SoftwareApplication: { req: ['name'], oneOf: [['offers']], rec: ['aggregateRating', 'applicationCategory', 'operatingSystem'] },
  PostalAddress: { rec: ['streetAddress', 'addressLocality', 'addressCountry'] }
};
const ARTICLE_TYPES_ = ['Article', 'NewsArticle', 'BlogPosting', 'TechArticle', 'ScholarlyArticle', 'Report', 'LiveBlogPosting', 'AnalysisNewsArticle', 'OpinionNewsArticle', 'ReviewNewsArticle'];
const ORG_TYPES_ = ['Organization', 'Corporation', 'NGO', 'EducationalOrganization', 'OnlineStore', 'OnlineBusiness', 'Airline', 'NewsMediaOrganization', 'GovernmentOrganization', 'SportsOrganization', 'MedicalOrganization'];

function typeList_(t) { return (Array.isArray(t) ? t : (t ? [t] : [])).map(x => String(x).replace(/^https?:\/\/schema\.org\//i, '').replace(/^schema:/i, '')); }

function ruleKey_(t) {
  if (SCHEMA_RULES_[t]) return t;
  if (ARTICLE_TYPES_.indexOf(t) >= 0) return 'Article';
  if (ORG_TYPES_.indexOf(t) >= 0) return 'Organization';
  if (LOCAL_BUSINESS_TYPES_.indexOf(t) >= 0) return 'LocalBusiness';
  if (['MobileApplication', 'WebApplication', 'VideoGame'].indexOf(t) >= 0) return 'SoftwareApplication';
  if (['ProductGroup', 'ProductModel', 'IndividualProduct', 'Vehicle', 'Car'].indexOf(t) >= 0) return 'Product';
  if (/Event$/.test(t) || t === 'Festival') return 'Event';
  if (['EmployerReview', 'CriticReview'].indexOf(t) >= 0) return 'Review';
  return '';
}

const ISO_DATE_RE_ = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+\-]\d{2}:?\d{2})?)?$/;
const DATE_PROPS_ = ['datePublished', 'dateModified', 'dateCreated', 'startDate', 'endDate', 'uploadDate', 'datePosted', 'validThrough', 'priceValidUntil', 'validFrom', 'availabilityStarts', 'availabilityEnds', 'releaseDate', 'foundingDate', 'birthDate', 'expires'];
const DURATION_PROPS_ = ['totalTime', 'cookTime', 'prepTime', 'duration', 'performTime'];
const URL_PROPS_ = ['url', 'sameAs', 'logo', 'thumbnailUrl', 'contentUrl', 'embedUrl', 'item', 'image', 'hasMap', 'downloadUrl', 'installUrl'];
const NUM_PROPS_ = ['price', 'lowPrice', 'highPrice', 'ratingValue', 'bestRating', 'worstRating', 'ratingCount', 'reviewCount', 'offerCount', 'latitude', 'longitude'];

function checkValues_(node, path, msgs, types) {
  Object.keys(node).forEach(k => {
    const vals = Array.isArray(node[k]) ? node[k] : [node[k]];
    vals.forEach(v => {
      if (v === null || v === undefined) return;
      if (typeof v === 'object') return;
      const s = String(v).trim();
      const p = path + k;
      if (s === '' && k.charAt(0) !== '@') { msgs.push(['schema_bad_value', p + ' is empty']); return; }
      if (DATE_PROPS_.indexOf(k) >= 0 && !ISO_DATE_RE_.test(s)) msgs.push(['schema_bad_value', p + ' "' + s.slice(0, 40) + '" is not an ISO 8601 date']);
      if (DURATION_PROPS_.indexOf(k) >= 0 && !/^P(?!$)(\d+Y)?(\d+M)?(\d+W)?(\d+D)?(T(?=\d)(\d+H)?(\d+M)?(\d+(\.\d+)?S)?)?$/.test(s)) msgs.push(['schema_bad_value', p + ' "' + s.slice(0, 30) + '" is not an ISO 8601 duration (e.g. PT30M)']);
      if (URL_PROPS_.indexOf(k) >= 0 && !/^(https?:)?\/\//i.test(s) && s.charAt(0) !== '/' && !/^#/.test(s)) msgs.push(['schema_bad_value', p + ' "' + s.slice(0, 40) + '" is not a valid URL']);
      if (NUM_PROPS_.indexOf(k) >= 0 && typeof v !== 'number' && !/^-?\d+(\.\d+)?$/.test(s)) msgs.push(['schema_bad_value', p + ' "' + s.slice(0, 30) + '" should be a plain number (no currency symbols or commas)']);
      if (k === 'priceCurrency' && !/^[A-Z]{3}$/.test(s)) msgs.push(['schema_bad_value', p + ' "' + s + '" should be a 3-letter ISO 4217 code (e.g. USD, BDT)']);
      if (k === 'availability' && !/^(https?:\/\/schema\.org\/)?(InStock|OutOfStock|PreOrder|BackOrder|Discontinued|InStoreOnly|LimitedAvailability|OnlineOnly|PreSale|SoldOut|Reserved|MadeToOrder)$/.test(s)) msgs.push(['schema_bad_value', p + ' "' + s.slice(0, 40) + '" is not a schema.org ItemAvailability value']);
      if (k === 'itemCondition' && !/^(https?:\/\/schema\.org\/)?(NewCondition|UsedCondition|RefurbishedCondition|DamagedCondition)$/.test(s)) msgs.push(['schema_bad_value', p + ' "' + s.slice(0, 40) + '" is not a schema.org OfferItemCondition value']);
      if (k === 'position' && !/^\d+$/.test(s)) msgs.push(['schema_bad_value', p + ' should be an integer']);
      if (k === 'telephone' && (s.match(/\d/g) || []).length < 5) msgs.push(['schema_bad_value', p + ' "' + s + '" does not look like a phone number']);
      if (k === 'email' && !/@/.test(s)) msgs.push(['schema_bad_value', p + ' "' + s + '" is not an email address']);
    });
  });
}

function validateNode_(node, path, msgs, depth, parentType) {
  if (depth > 8 || !node || typeof node !== 'object') return;
  const types = typeList_(node['@type']);
  types.forEach(t => {
    const known = SCHEMA_TYPE_SET_[t.toLowerCase()];
    if (known && known !== t) msgs.push(['schema_bad_type', path + '@type "' + t + '" has wrong capitalisation (use "' + known + '")']);
    else if (!known && !/^[A-Z][A-Za-z0-9]+$/.test(t)) msgs.push(['schema_bad_type', path + '@type "' + t + '" is not a valid schema.org type']);
    else if (!known) msgs.push(['schema_unknown_type', path + '@type "' + t + '" is not a common schema.org type (check spelling)']);
  });
  const t0 = types.map(t => SCHEMA_TYPE_SET_[t.toLowerCase()] || t);
  const rk = t0.map(ruleKey_).find(Boolean) || '';
  const propKey = t0.find(t => SCHEMA_PROPS_[t]) || (rk && SCHEMA_PROPS_[rk] ? rk : '');
  Object.keys(node).forEach(k => {
    if (k.charAt(0) === '@') return;
    if (/^[A-Z]/.test(k) || /[\s\-]/.test(k)) msgs.push(['schema_bad_property', path + '"' + k + '" is not a valid property name (properties are camelCase)']);
    else if (propKey && !SCHEMA_PROPS_[propKey][k] && k.indexOf(':') < 0) msgs.push(['schema_bad_property', path + '"' + k + '" is not a ' + propKey + ' property']);
  });
  if (rk) {
    const R = SCHEMA_RULES_[rk];
    const has = p => node[p] !== undefined && node[p] !== null && node[p] !== '' && !(Array.isArray(node[p]) && !node[p].length);
    (R.req || []).forEach(p => { if (!has(p)) msgs.push(['schema_missing_required', path + t0[0] + ' is missing required "' + p + '"']); });
    (R.oneOf || []).forEach(g => { if (!g.some(has)) msgs.push(['schema_missing_required', path + t0[0] + ' needs one of: ' + g.join(', ')]); });
    (R.rec || []).forEach(p => { if (!has(p)) msgs.push(['schema_missing_recommended', path + t0[0] + ' is missing recommended "' + p + '"']); });
    if (rk === 'ListItem' && parentType === 'BreadcrumbList' && !has('name') && !(node.item && typeof node.item === 'object' && node.item.name)) msgs.push(['schema_missing_required', path + 'ListItem is missing "name"']);
  }
  checkValues_(node, path, msgs, t0);
  Object.keys(node).forEach(k => {
    if (k === '@context') return;
    const v = node[k];
    const arr = Array.isArray(v) ? v : [v];
    arr.forEach((x, i) => { if (x && typeof x === 'object') validateNode_(x, path + k + (Array.isArray(v) ? '[' + i + ']' : '') + '.', msgs, depth + 1, t0[0] || parentType); });
  });
}

const DUP_SCHEMA_TYPES_ = ['Organization', 'WebSite', 'Product', 'BreadcrumbList', 'FAQPage', 'Article', 'BlogPosting', 'NewsArticle', 'LocalBusiness', 'WebPage', 'Recipe', 'Event'];

function validateSchema_(blocks, html) {
  const items = [], types = [], issues = [];
  const topTypes = {};
  (blocks || []).forEach((raw, bi) => {
    const txt = String(raw || '').trim().replace(/^\s*(\/\/\s*)?<!\[CDATA\[/, '').replace(/(\/\/\s*)?\]\]>\s*$/, '').trim();
    if (!txt) { issues.push(['schema_json_invalid', 'JSON-LD block #' + (bi + 1) + ' is empty']); return; }
    let data;
    try { data = JSON.parse(txt); }
    catch (e) {
      const msg = 'Block #' + (bi + 1) + ': ' + String(e.message).slice(0, 120);
      issues.push(['schema_json_invalid', msg]);
      items.push({ format: 'JSON-LD', type: '(invalid JSON)', status: 'Error', msgs: msg });
      return;
    }
    (Array.isArray(data) ? data : [data]).forEach(root => {
      if (!root || typeof root !== 'object') return;
      const nodes = Array.isArray(root['@graph']) ? root['@graph'] : [root];
      nodes.forEach(node => {
        if (!node || typeof node !== 'object') return;
        const msgs = [];
        const ctx = node['@context'] || root['@context'];
        if (!ctx) msgs.push(['schema_no_context', 'Missing @context']);
        else if (!/schema\.org/i.test(JSON.stringify(ctx))) msgs.push(['schema_bad_value', '@context does not reference schema.org']);
        if (!node['@type'] && Object.keys(node).some(k => k.charAt(0) !== '@')) msgs.push(['schema_no_type', 'Missing @type']);
        validateNode_(node, '', msgs, 0, '');
        const tl = typeList_(node['@type']);
        tl.forEach(t => { types.push(t); topTypes[t] = (topTypes[t] || 0) + 1; });
        const tname = tl.join(', ') || '(no @type)';
        msgs.forEach(m => issues.push([m[0], tname + ': ' + m[1]]));
        const sev = msgs.map(m => (ISSUE_BY_ID_[m[0]] || {}).sev);
        items.push({ format: 'JSON-LD', type: tname, status: sev.indexOf('Error') >= 0 ? 'Error' : sev.indexOf('Warning') >= 0 ? 'Warning' : msgs.length ? 'Valid (suggestions)' : 'Valid', msgs: msgs.map(m => m[1]).join('; ') });
      });
    });
  });
  Object.keys(topTypes).forEach(t => { if (topTypes[t] > 1 && DUP_SCHEMA_TYPES_.indexOf(t) >= 0) issues.push(['schema_duplicate', t + ' appears ' + topTypes[t] + ' times']); });
  // Microdata and RDFa: detected, listed, not deeply validated
  let m;
  const mre = /\bitemtype\s*=\s*["']([^"']+)["']/gi;
  while ((m = mre.exec(html))) { const t = String(m[1]).split(/\s+/)[0].replace(/^https?:\/\/schema\.org\//i, ''); types.push(t); items.push({ format: 'Microdata', type: t, status: 'Detected', msgs: '' }); }
  if (/\bvocab\s*=\s*["']https?:\/\/schema\.org/i.test(html)) {
    const rre = /\btypeof\s*=\s*["']([^"']+)["']/gi;
    while ((m = rre.exec(html))) { types.push(m[1]); items.push({ format: 'RDFa', type: m[1], status: 'Detected', msgs: '' }); }
  }
  return { items: items, types: types, issues: issues };
}

/* ======================================================= hreflang codes == */

const ISO639_ = 'aa,ab,ae,af,ak,am,an,ar,as,av,ay,az,ba,be,bg,bh,bi,bm,bn,bo,br,bs,ca,ce,ch,co,cr,cs,cu,cv,cy,da,de,dv,dz,ee,el,en,eo,es,et,eu,fa,ff,fi,fj,fo,fr,fy,ga,gd,gl,gn,gu,gv,ha,he,hi,ho,hr,ht,hu,hy,hz,ia,id,ie,ig,ii,ik,io,is,it,iu,ja,jv,ka,kg,ki,kj,kk,kl,km,kn,ko,kr,ks,ku,kv,kw,ky,la,lb,lg,li,ln,lo,lt,lu,lv,mg,mh,mi,mk,ml,mn,mr,ms,mt,my,na,nb,nd,ne,ng,nl,nn,no,nr,nv,ny,oc,oj,om,or,os,pa,pi,pl,ps,pt,qu,rm,rn,ro,ru,rw,sa,sc,sd,se,sg,si,sk,sl,sm,sn,so,sq,sr,ss,st,su,sv,sw,ta,te,tg,th,ti,tk,tl,tn,to,tr,ts,tt,tw,ty,ug,uk,ur,uz,ve,vi,vo,wa,wo,xh,yi,yo,za,zh,zu,fil,yue,haw,ceb,hmn,ckb'.split(',');
const ISO3166_ = 'ad,ae,af,ag,ai,al,am,ao,aq,ar,as,at,au,aw,ax,az,ba,bb,bd,be,bf,bg,bh,bi,bj,bl,bm,bn,bo,bq,br,bs,bt,bv,bw,by,bz,ca,cc,cd,cf,cg,ch,ci,ck,cl,cm,cn,co,cr,cu,cv,cw,cx,cy,cz,de,dj,dk,dm,do,dz,ec,ee,eg,eh,er,es,et,fi,fj,fk,fm,fo,fr,ga,gb,gd,ge,gf,gg,gh,gi,gl,gm,gn,gp,gq,gr,gs,gt,gu,gw,gy,hk,hm,hn,hr,ht,hu,id,ie,il,im,in,io,iq,ir,is,it,je,jm,jo,jp,ke,kg,kh,ki,km,kn,kp,kr,kw,ky,kz,la,lb,lc,li,lk,lr,ls,lt,lu,lv,ly,ma,mc,md,me,mf,mg,mh,mk,ml,mm,mn,mo,mp,mq,mr,ms,mt,mu,mv,mw,mx,my,mz,na,nc,ne,nf,ng,ni,nl,no,np,nr,nu,nz,om,pa,pe,pf,pg,ph,pk,pl,pm,pn,pr,ps,pt,pw,py,qa,re,ro,rs,ru,rw,sa,sb,sc,sd,se,sg,sh,si,sj,sk,sl,sm,sn,so,sr,ss,st,sv,sx,sy,sz,tc,td,tf,tg,th,tj,tk,tl,tm,tn,to,tr,tt,tv,tw,tz,ua,ug,um,us,uy,uz,va,vc,ve,vg,vi,vn,vu,wf,ws,xk,ye,yt,za,zm,zw,419'.split(',');

/** '' if valid, otherwise a reason. */
function hreflangProblem_(code) {
  const c = String(code || '').trim();
  if (c.toLowerCase() === 'x-default') return '';
  if (c.indexOf('_') >= 0) return 'uses "_" instead of "-"';
  const p = c.split('-');
  if (ISO639_.indexOf(p[0].toLowerCase()) < 0) return '"' + p[0] + '" is not an ISO 639-1 language code';
  let i = 1;
  if (p[i] && /^[a-z]{4}$/i.test(p[i])) i++;  // script, e.g. zh-Hant
  if (p[i] && ISO3166_.indexOf(p[i].toLowerCase()) < 0) return '"' + p[i] + '" is not an ISO 3166-1 region code' + (p[i].toLowerCase() === 'uk' ? ' (use GB)' : '');
  if (p.length > i + 1) return 'has too many parts';
  return '';
}


/* ======================================================= issue catalog === */
// [id, category, default severity, issue name, why it matters / how to fix]
const ISSUE_DEFS_ = [
  // ---- Technical
  ['broken_4xx', 'Technical', 'Error', '4XX page (broken page)', 'Fix or 301-redirect the URL, and update links pointing to it.'],
  ['broken_5xx', 'Technical', 'Error', '5XX server error', 'Server failed to respond. Check server logs, hosting resources and plugins.'],
  ['fetch_error', 'Technical', 'Error', 'Page failed to load (timeout / DNS / connection)', 'The URL could not be fetched at all. Check DNS, firewall and server uptime.'],
  ['ssl_error', 'Technical', 'Error', 'SSL/TLS certificate error', 'Install a valid certificate covering this hostname.'],
  ['redirect_3xx', 'Technical', 'Notice', '3XX redirect', 'Redirecting URL. Fine if intentional; link directly to the final URL.'],
  ['redirect_temp', 'Technical', 'Warning', 'Temporary redirect (302/303/307)', 'Use a 301/308 if the move is permanent so signals pass to the new URL.'],
  ['redirect_chain', 'Technical', 'Warning', 'Redirect chain (more than one hop)', 'Redirect straight to the final URL in a single hop.'],
  ['redirect_loop', 'Technical', 'Error', 'Redirect loop', 'The URL redirects back to itself. Fix the redirect rules.'],
  ['redirect_broken', 'Technical', 'Error', 'Redirect to broken page', 'The redirect destination returns an error. Point it to a working page.'],
  ['http_page', 'Technical', 'Warning', 'Page served over HTTP', 'Serve every page over HTTPS and redirect HTTP to HTTPS.'],
  ['no_https_redirect', 'Technical', 'Error', 'HTTP version does not redirect to HTTPS', 'Add a site-wide 301 redirect from http:// to https://.'],
  ['www_duplicate', 'Technical', 'Warning', 'www and non-www both load', 'Pick one hostname and 301-redirect the other to it.'],
  ['mixed_content', 'Technical', 'Error', 'Mixed content (HTTP files on HTTPS page)', 'Load images, scripts and CSS over https://.'],
  ['canonical_missing', 'Technical', 'Warning', 'Missing canonical tag', 'Add <link rel="canonical"> pointing to the preferred URL (usually itself).'],
  ['canonical_multiple', 'Technical', 'Error', 'Multiple canonical tags', 'Keep exactly one canonical tag; Google may ignore conflicting ones.'],
  ['canonical_broken', 'Technical', 'Error', 'Canonical points to 4XX/5XX page', 'Point the canonical to a live, indexable URL.'],
  ['canonical_redirect', 'Technical', 'Warning', 'Canonical points to redirect', 'Use the final destination URL as the canonical.'],
  ['canonical_noindex', 'Technical', 'Error', 'Canonical points to noindex page', 'Conflicting signals: canonical target must be indexable.'],
  ['canonical_blocked', 'Technical', 'Warning', 'Canonical points to URL blocked by robots.txt', 'Canonical target must be crawlable.'],
  ['canonical_chain', 'Technical', 'Warning', 'Canonical chain', 'The canonical target canonicalises to yet another URL. Point to the final one.'],
  ['canonical_relative', 'Technical', 'Notice', 'Relative canonical URL', 'Use an absolute URL (https://…) in the canonical tag.'],
  ['canonical_http', 'Technical', 'Warning', 'HTTPS page canonicalised to HTTP', 'Canonical should use https://.'],
  ['canonical_external', 'Technical', 'Notice', 'Canonical points to another domain', 'Check this is intentional (syndicated content).'],
  ['canonicalised', 'Technical', 'Notice', 'Canonicalised page (canonical points elsewhere)', 'This page will not be indexed; links should go to the canonical URL.'],
  ['canonical_inconsistent', 'Technical', 'Warning', 'Inconsistent canonical (raw vs rendered HTML or og:url)', 'Make sure canonical is identical before and after JavaScript, and matches og:url.'],
  ['url_uppercase', 'Technical', 'Notice', 'URL contains uppercase letters', 'Use lowercase URLs to avoid duplicates.'],
  ['url_underscore', 'Technical', 'Notice', 'URL contains underscores', 'Hyphens are preferred word separators in URLs.'],
  ['url_long', 'Technical', 'Notice', 'URL longer than 115 characters', 'Shorter, descriptive URLs are easier to share and read.'],
  ['url_double_slash', 'Technical', 'Notice', 'URL contains double slash', 'Remove "//" from the path; often a template bug.'],
  ['url_special_chars', 'Technical', 'Notice', 'URL contains spaces or non-ASCII characters', 'Use ASCII letters, numbers and hyphens.'],
  ['url_case_duplicate', 'Technical', 'Warning', 'Duplicate URLs that differ only by case', 'Redirect to one lowercase version.'],
  ['trailing_slash_dup', 'Technical', 'Warning', 'Trailing-slash duplicate (/page and /page/ both 200)', 'Redirect one version to the other or canonicalise.'],
  ['param_duplicate', 'Technical', 'Warning', 'Parameter URL duplicates another page', 'Canonicalise parameter URLs to the clean URL.'],
  ['url_params', 'Technical', 'Notice', 'URL with query parameters', 'Make sure parameter URLs are canonicalised or not linked unnecessarily.'],
  ['deep_page', 'Technical', 'Notice', 'Deep page (high click depth)', 'Link important pages from higher-level pages so they are fewer clicks from home.'],
  ['orphan_page', 'Technical', 'Warning', 'Orphan page (no incoming internal links)', 'Found only in the sitemap. Add internal links to it, or remove it from the sitemap.'],
  ['blocked_robots', 'Technical', 'Warning', 'Page blocked by robots.txt', 'Search engines cannot crawl it. Unblock if it should rank.'],
  ['robots_missing', 'Technical', 'Warning', 'robots.txt not found', 'Add /robots.txt (even an empty allow-all file) with a Sitemap: line.'],
  ['robots_error', 'Technical', 'Error', 'robots.txt returns server error', 'A 5XX robots.txt can stop Google crawling the whole site.'],
  ['robots_block_all', 'Technical', 'Error', 'robots.txt blocks the whole site', '"Disallow: /" for all crawlers. Remove it unless the site is private.'],
  ['robots_no_sitemap', 'Technical', 'Notice', 'robots.txt does not reference the sitemap', 'Add "Sitemap: https://…/sitemap.xml" to robots.txt.'],
  ['sitemap_missing', 'Technical', 'Warning', 'XML sitemap not found', 'Create a sitemap and submit it in Search Console.'],
  ['sitemap_invalid', 'Technical', 'Error', 'Sitemap is not valid XML / format', 'Fix the XML so search engines can read it.'],
  ['sitemap_error', 'Technical', 'Error', 'Sitemap URL returns an error', 'Sitemap listed in robots.txt or index cannot be fetched.'],
  ['sitemap_too_big', 'Technical', 'Warning', 'Sitemap exceeds 50,000 URLs or 50 MB', 'Split into several sitemaps with a sitemap index.'],
  ['sitemap_url_broken', 'Technical', 'Error', '4XX/5XX URL in sitemap', 'Remove broken URLs from the sitemap.'],
  ['sitemap_url_redirect', 'Technical', 'Warning', 'Redirecting URL in sitemap', 'List only final 200 URLs in the sitemap.'],
  ['sitemap_url_noindex', 'Technical', 'Error', 'Noindex URL in sitemap', 'Sitemaps should only contain indexable URLs.'],
  ['sitemap_url_noncanonical', 'Technical', 'Warning', 'Non-canonical URL in sitemap', 'List the canonical version only.'],
  ['sitemap_url_blocked', 'Technical', 'Error', 'Sitemap URL blocked by robots.txt', 'Unblock it or remove it from the sitemap.'],
  ['not_in_sitemap', 'Technical', 'Notice', 'Indexable page not in sitemap', 'Add indexable pages to the XML sitemap.'],
  ['noindex', 'Technical', 'Warning', 'Noindex page', 'Page asks not to be indexed. Remove noindex if it should rank.'],
  ['nofollow_page', 'Technical', 'Warning', 'Nofollow page (meta robots)', 'Links on this page pass no signals. Remove nofollow unless intended.'],
  ['x_robots', 'Technical', 'Warning', 'Restrictive X-Robots-Tag header (nofollow / nosnippet / none…)', 'An HTTP header limits following links or showing snippets. Check it is intended. (noindex is reported separately.)'],
  ['meta_refresh', 'Technical', 'Warning', 'Meta refresh redirect', 'Use a server-side 301 redirect instead.'],
  ['slow_response', 'Technical', 'Warning', 'Slow server response', 'Improve hosting, caching or CDN. Measured from Google servers.'],
  ['css_broken', 'Technical', 'Error', 'Broken CSS file', 'Stylesheet returns an error; page may render without styles.'],
  ['js_broken', 'Technical', 'Error', 'Broken JavaScript file', 'Script returns an error; features or content may not work.'],
  ['html_large', 'Technical', 'Warning', 'Large HTML page', 'Reduce inline code/data; very large HTML slows crawling and rendering.'],
  ['css_large', 'Technical', 'Warning', 'Large CSS file', 'Minify, remove unused CSS, split critical CSS.'],
  ['js_large', 'Technical', 'Warning', 'Large JavaScript file', 'Minify, code-split and lazy-load scripts.'],
  ['js_dependent', 'Technical', 'Warning', 'Content depends on JavaScript', 'Most content appears only after JS runs. Use SSR/SSG (e.g. Next.js getStaticProps) for SEO-critical content.'],
  ['render_diff', 'Technical', 'Notice', 'Rendered HTML differs from raw HTML', 'Title, H1, canonical or links change after JavaScript. Keep SEO tags in the server HTML.'],
  ['render_failed', 'Technical', 'Notice', 'JavaScript rendering failed', 'Renderer could not load the page (quota, timeout or blocked).'],
  ['soft_404', 'Technical', 'Warning', 'Soft 404 (error page returns 200)', 'Return a real 404/410 status for missing pages.'],
  ['non_html', 'Technical', 'Notice', 'Non-HTML internal URL', 'PDF/file linked internally. Make sure it is meant to be indexed.'],
  // ---- On-page
  ['title_missing', 'On-page', 'Error', 'Missing title tag', 'Add a unique, descriptive <title>.'],
  ['title_empty', 'On-page', 'Error', 'Empty title tag', 'Write a descriptive title.'],
  ['title_multiple', 'On-page', 'Warning', 'Multiple title tags', 'Keep one <title> in <head>.'],
  ['title_duplicate', 'On-page', 'Warning', 'Duplicate title', 'Write a unique title for each indexable page.'],
  ['title_short', 'On-page', 'Notice', 'Title too short', 'Use the space to describe the page and target keyword.'],
  ['title_long', 'On-page', 'Notice', 'Title too long', 'Long titles get truncated in results.'],
  ['desc_missing', 'On-page', 'Warning', 'Missing meta description', 'Add a compelling summary to improve click-through.'],
  ['desc_empty', 'On-page', 'Warning', 'Empty meta description', 'Fill in the content attribute.'],
  ['desc_multiple', 'On-page', 'Warning', 'Multiple meta descriptions', 'Keep one meta description.'],
  ['desc_duplicate', 'On-page', 'Warning', 'Duplicate meta description', 'Write unique descriptions.'],
  ['desc_short', 'On-page', 'Notice', 'Meta description too short', 'Expand to summarise the page.'],
  ['desc_long', 'On-page', 'Notice', 'Meta description too long', 'Will be truncated in results.'],
  ['h1_missing', 'On-page', 'Warning', 'Missing H1', 'Add one H1 that describes the page topic.'],
  ['h1_multiple', 'On-page', 'Notice', 'Multiple H1 tags', 'Use one main H1; use H2/H3 for sections.'],
  ['h1_empty', 'On-page', 'Warning', 'Empty H1', 'Add text to the H1 (or alt text if it wraps an image).'],
  ['h1_duplicate', 'On-page', 'Notice', 'Duplicate H1 across pages', 'Make H1s unique per page.'],
  ['heading_skip', 'On-page', 'Notice', 'Skipped heading level (e.g. H2 → H4)', 'Keep a logical H1 > H2 > H3 hierarchy.'],
  ['heading_order', 'On-page', 'Notice', 'First heading is not H1', 'Start the content outline with the H1.'],
  ['lang_missing', 'On-page', 'Warning', 'Missing HTML lang attribute', 'Add <html lang="en"> (or your language).'],
  ['lang_invalid', 'On-page', 'Warning', 'Invalid HTML lang value', 'Use a valid language code like en, en-GB, bn.'],
  ['viewport_missing', 'On-page', 'Warning', 'Missing viewport meta tag', 'Add <meta name="viewport" content="width=device-width, initial-scale=1">.'],
  ['charset_missing', 'On-page', 'Notice', 'Missing charset declaration', 'Add <meta charset="utf-8">.'],
  ['low_text_ratio', 'On-page', 'Notice', 'Low text-to-HTML ratio', 'Lots of code, little visible text. Reduce inline code or add content.'],
  // ---- Content
  ['thin_content', 'Content', 'Warning', 'Thin content (low word count)', 'Expand the page with useful, original content.'],
  ['empty_page', 'Content', 'Warning', 'Empty page (almost no text)', 'Add content or noindex/remove the page.'],
  ['missing_main_content', 'Content', 'Warning', 'Little or no main content', 'Text is mostly navigation/footer. Add body content.'],
  ['duplicate_content', 'Content', 'Error', 'Duplicate content (identical text)', 'Consolidate, rewrite, or canonicalise duplicates.'],
  ['near_duplicate', 'Content', 'Warning', 'Near-duplicate content (≈90%+ similar)', 'Differentiate the pages or canonicalise.'],
  ['placeholder_content', 'Content', 'Warning', 'Placeholder / template text', 'Replace "lorem ipsum" and template text with real content.'],
  ['content_inconsistent', 'Content', 'Notice', 'Much less content than similar pages', 'Page has far fewer words than other pages in the same section.'],
  ['broken_content', 'Content', 'Error', 'Page has broken resources (images/CSS/JS)', 'Fix the missing files so the page displays fully.'],
  ['content_changed', 'Content', 'Notice', 'Content changed since previous crawl', 'Informational. Review unexpected changes.'],
  // ---- Internal links
  ['link_broken', 'Internal links', 'Error', 'Links to broken internal page', 'Update or remove links to 4XX/5XX pages.'],
  ['link_redirect', 'Internal links', 'Warning', 'Links to redirected internal page', 'Link directly to the final URL.'],
  ['link_nofollow_internal', 'Internal links', 'Warning', 'Nofollow internal links', 'Remove rel="nofollow" from internal links.'],
  ['anchor_empty', 'Internal links', 'Warning', 'Internal link with empty anchor text', 'Add descriptive text or image alt to the link.'],
  ['no_outlinks', 'Internal links', 'Notice', 'No outgoing internal links (dead end)', 'Link to related pages.'],
  ['many_links', 'Internal links', 'Notice', 'More than 300 links on page', 'Too many links dilute value and usability.'],
  ['single_inlink', 'Internal links', 'Notice', 'Only one incoming dofollow internal link', 'Add more internal links from relevant pages.'],
  ['nofollow_inlinks_only', 'Internal links', 'Warning', 'Only nofollow incoming internal links', 'Add followed internal links.'],
  ['important_few_links', 'Internal links', 'Warning', 'Important page with few internal links', 'Link to it from navigation and related content.'],
  ['uneven_links', 'Internal links', 'Notice', 'Uneven internal link distribution', 'Many pages get almost no internal links. Add contextual links / hubs.'],
  // ---- External links
  ['ext_broken', 'External links', 'Warning', 'Broken external link', 'Update or remove links to pages that return errors.'],
  ['ext_redirect', 'External links', 'Notice', 'External link redirects', 'Update the link to the final URL.'],
  ['ext_nofollow', 'External links', 'Notice', 'Nofollow external links', 'Informational: links with rel="nofollow".'],
  ['ext_sponsored', 'External links', 'Notice', 'Sponsored external links', 'Informational: links with rel="sponsored".'],
  ['ext_ugc', 'External links', 'Notice', 'UGC external links', 'Informational: links with rel="ugc".'],
  ['ext_anchor_empty', 'External links', 'Notice', 'External link with empty anchor text', 'Add descriptive anchor text.'],
  ['ext_many', 'External links', 'Notice', 'Too many external links', 'Review whether all outgoing links are needed.'],
  // ---- Images
  ['img_broken', 'Images', 'Error', 'Broken image', 'Image returns an error or failed to load. Fix the URL or file.'],
  ['img_alt_missing', 'Images', 'Warning', 'Image missing alt attribute', 'Add alt text describing the image (alt="" for decorative images).'],
  ['img_alt_empty', 'Images', 'Notice', 'Image with empty alt', 'OK for decorative images; describe meaningful ones.'],
  ['img_alt_long', 'Images', 'Notice', 'Alt text too long', 'Keep alt text concise.'],
  ['img_alt_duplicate', 'Images', 'Notice', 'Same alt text on different images', 'Describe each image individually.'],
  ['img_large', 'Images', 'Warning', 'Large image file', 'Compress or resize the image.'],
  ['img_oversized', 'Images', 'Notice', 'Image dimensions much larger than displayed', 'Serve an image close to its display size (use srcset).'],
  ['img_legacy_format', 'Images', 'Notice', 'Image not in next-gen format (WebP/AVIF)', 'Convert large JPG/PNG/GIF to WebP or AVIF.'],
  ['img_not_lazy', 'Images', 'Notice', 'Below-the-fold images not lazy-loaded', 'Add loading="lazy" to images further down the page.'],
  ['img_lcp_lazy', 'Images', 'Notice', 'First image is lazy-loaded', 'Do not lazy-load the main/hero image (hurts LCP).'],
  ['img_compress', 'Images', 'Notice', 'Image could be compressed', 'High bytes-per-pixel. Re-encode with better compression.'],
  ['img_url_invalid', 'Images', 'Warning', 'Invalid image URL', 'Image src is empty or malformed.'],
  ['img_no_dims', 'Images', 'Notice', 'Image missing width/height attributes', 'Set width and height to prevent layout shift (CLS).'],
  // ---- Structured data
  ['schema_missing', 'Schema', 'Notice', 'No structured data', 'Add relevant JSON-LD (Organization, Article, Product, BreadcrumbList…).'],
  ['schema_json_invalid', 'Schema', 'Error', 'Invalid JSON-LD', 'JSON syntax error; the whole block is ignored by search engines.'],
  ['schema_no_context', 'Schema', 'Error', 'Schema missing @context', 'Add "@context": "https://schema.org".'],
  ['schema_no_type', 'Schema', 'Error', 'Schema missing @type', 'Every top-level item needs an @type.'],
  ['schema_bad_type', 'Schema', 'Warning', 'Invalid schema type', 'Use the exact schema.org type name (case-sensitive).'],
  ['schema_unknown_type', 'Schema', 'Notice', 'Uncommon / unrecognised schema type', 'Check the type exists on schema.org.'],
  ['schema_bad_property', 'Schema', 'Warning', 'Invalid schema property', 'Property is not defined for this type or is misspelled.'],
  ['schema_missing_required', 'Schema', 'Error', 'Schema missing required property', 'Rich results need these properties.'],
  ['schema_missing_recommended', 'Schema', 'Notice', 'Schema missing recommended property', 'Adding these improves rich result eligibility.'],
  ['schema_bad_value', 'Schema', 'Warning', 'Invalid schema property value', 'Use the expected format (ISO dates, numbers, URLs, enumerations).'],
  ['schema_duplicate', 'Schema', 'Warning', 'Duplicate structured data', 'The same entity type is declared several times on the page.'],
  ['schema_coverage', 'Schema', 'Notice', 'Page missing relevant schema type', 'This kind of page usually benefits from the suggested schema.'],
  // ---- International
  ['hreflang_missing', 'International', 'Notice', 'Missing hreflang (site uses hreflang elsewhere)', 'Add hreflang to every language version.'],
  ['hreflang_invalid', 'International', 'Error', 'Invalid hreflang code', 'Use ISO 639-1 language + optional ISO 3166-1 region (e.g. en-GB).'],
  ['hreflang_no_return', 'International', 'Error', 'Missing hreflang return link', 'Alternate pages must link back to this page.'],
  ['hreflang_no_self', 'International', 'Warning', 'Missing self-referencing hreflang', 'Include the page itself in its hreflang set.'],
  ['hreflang_broken', 'International', 'Error', 'Hreflang points to 4XX/5XX or failed URL', 'Point hreflang to live pages.'],
  ['hreflang_to_redirect', 'International', 'Warning', 'Hreflang points to redirect', 'Use the final URL.'],
  ['hreflang_canonical', 'International', 'Error', 'Hreflang and canonical conflict', 'Hreflang must point to canonical, indexable URLs.'],
  ['hreflang_lang_mismatch', 'International', 'Warning', 'HTML lang differs from hreflang', 'Make <html lang> match the page\'s own hreflang language.'],
  ['hreflang_no_xdefault', 'International', 'Notice', 'Missing x-default hreflang', 'Add hreflang="x-default" for unmatched languages.'],
  ['hreflang_dup_code', 'International', 'Error', 'Same hreflang code points to different URLs', 'Each language/region code must map to one URL.'],
  // ---- Performance / Core Web Vitals
  ['lcp_poor', 'Performance', 'Error', 'Poor LCP (> 4 s)', 'Optimise hero image, server response and render-blocking resources.'],
  ['lcp_ni', 'Performance', 'Warning', 'LCP needs improvement (2.5–4 s)', 'Optimise the largest element and its loading.'],
  ['inp_poor', 'Performance', 'Error', 'Poor INP (> 500 ms, field data)', 'Reduce long JavaScript tasks and heavy event handlers.'],
  ['inp_ni', 'Performance', 'Warning', 'INP needs improvement (200–500 ms)', 'Break up long tasks, defer non-critical JS.'],
  ['cls_poor', 'Performance', 'Error', 'Poor CLS (> 0.25)', 'Reserve space for images, ads and embeds.'],
  ['cls_ni', 'Performance', 'Warning', 'CLS needs improvement (0.1–0.25)', 'Set image dimensions; avoid inserting content above existing content.'],
  ['ttfb_poor', 'Performance', 'Error', 'Poor TTFB (> 1.8 s)', 'Use caching/CDN, faster hosting, fewer server-side redirects.'],
  ['ttfb_ni', 'Performance', 'Warning', 'TTFB needs improvement (0.8–1.8 s)', 'Improve server response time.'],
  ['fcp_poor', 'Performance', 'Warning', 'Poor FCP (> 3 s)', 'Remove render-blocking CSS/JS, inline critical CSS.'],
  ['fcp_ni', 'Performance', 'Notice', 'FCP needs improvement (1.8–3 s)', 'Speed up first paint.'],
  ['si_poor', 'Performance', 'Warning', 'Poor Speed Index (> 5.8 s)', 'Improve visual loading of above-the-fold content.'],
  ['si_ni', 'Performance', 'Notice', 'Speed Index needs improvement (3.4–5.8 s)', 'Prioritise above-the-fold content.'],
  ['perf_poor', 'Performance', 'Error', 'Slow page (Lighthouse performance < 50)', 'See PageSpeed opportunities in the Performance sheet.'],
  ['perf_ni', 'Performance', 'Warning', 'Lighthouse performance below 90', 'See PageSpeed opportunities in the Performance sheet.'],
  ['heavy_css', 'Performance', 'Warning', 'Heavy CSS on page', 'Total CSS is large. Remove unused CSS and minify.'],
  ['heavy_js', 'Performance', 'Warning', 'Heavy JavaScript on page', 'Total JS is large. Code-split, defer and remove unused JS.'],
  // ---- Social
  ['og_missing', 'Social', 'Warning', 'Open Graph tags missing', 'Add og:title, og:description, og:image and og:url for nice link previews.'],
  ['og_title_missing', 'Social', 'Notice', 'Missing og:title', 'Add og:title.'],
  ['og_desc_missing', 'Social', 'Notice', 'Missing og:description', 'Add og:description.'],
  ['og_image_missing', 'Social', 'Warning', 'Missing og:image', 'Add a 1200×630 og:image.'],
  ['og_image_broken', 'Social', 'Warning', 'og:image is broken', 'Make the og:image URL load (absolute https URL).'],
  ['og_url_missing', 'Social', 'Notice', 'Missing og:url', 'Add og:url equal to the canonical URL.'],
  ['og_url_mismatch', 'Social', 'Warning', 'og:url differs from canonical', 'Make og:url match the canonical URL.'],
  ['twitter_missing', 'Social', 'Notice', 'Twitter/X card tags missing', 'Add twitter:card (summary_large_image).'],
  ['twitter_card_invalid', 'Social', 'Warning', 'Invalid twitter:card type', 'Use summary, summary_large_image, app or player.'],
  ['twitter_image_missing', 'Social', 'Notice', 'No image for Twitter/X card', 'Add twitter:image or og:image.'],
  ['social_duplicate', 'Social', 'Notice', 'Duplicate social title/description', 'Write unique og:title / og:description per page.'],
  // ---- AI discoverability
  ['ai_bot_blocked', 'AI discoverability', 'Warning', 'AI crawler blocked by robots.txt', 'If you want visibility in AI search/answers, allow this bot. Ignore if intentional.'],
  ['ai_bot_denied', 'AI discoverability', 'Warning', 'AI crawler refused by server/firewall', 'Server/CDN returns an error to this bot user agent. Check WAF / bot-protection rules.'],
  ['ai_bot_slow', 'AI discoverability', 'Warning', 'Slow response to AI crawler', 'Response to this bot is much slower than normal.'],
  ['ai_policy_inconsistent', 'AI discoverability', 'Notice', 'Inconsistent AI crawler policy', 'Some AI bots are allowed and others blocked, or robots.txt and server disagree.'],
  ['ai_js_content', 'AI discoverability', 'Warning', 'Content not visible without JavaScript', 'Most AI crawlers do not run JavaScript. Server-render the main content.'],
  ['ai_schema', 'AI discoverability', 'Notice', 'Homepage missing Organization / WebSite schema', 'Helps AI systems understand who you are.'],
  ['llms_missing', 'AI discoverability', 'Notice', 'No llms.txt file', 'Optional: /llms.txt summarises your site for AI tools.']
];

const ISSUE_BY_ID_ = (function () {
  const o = {};
  ISSUE_DEFS_.forEach(d => o[d[0]] = { id: d[0], cat: d[1], sev: d[2], name: d[3], fix: d[4] });
  return o;
})();

const SEV_RANK_ = { Error: 0, Warning: 1, Notice: 2 };

function setupIssueRules_() {
  const ss = ss_();
  const s = ss.getSheetByName(SH.issueRules);
  const prev = {};
  if (s && s.getLastRow() > 1) s.getRange(2, 1, s.getLastRow() - 1, 6).getValues().forEach(r => prev[r[0]] = r);
  const rows = ISSUE_DEFS_.map(d => {
    const p = prev[d[0]];
    return [d[0], d[1], d[3], p ? p[3] : d[2], p ? p[4] : 'Yes', d[4]];
  });
  const sh = writeTable_(SH.issueRules, ['Issue ID', 'Category', 'Issue', 'Severity (Error/Warning/Notice)', 'Enabled (Yes/No)', 'How to fix'], rows, { widths: [170, 130, 330, 120, 90, 520] });
  sh.getRange(2, 4, rows.length, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['Error', 'Warning', 'Notice'], true).build());
  sh.getRange(2, 5, rows.length, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['Yes', 'No'], true).build());
}

function readIssueRules_() {
  const rules = {};
  Object.keys(ISSUE_BY_ID_).forEach(id => rules[id] = { sev: ISSUE_BY_ID_[id].sev, on: true });
  readRows_(SH.issueRules, true).forEach(r => {
    if (!rules[r[0]]) return;
    if (/^(Error|Warning|Notice)$/i.test(r[3])) rules[r[0]].sev = String(r[3]).charAt(0).toUpperCase() + String(r[3]).slice(1).toLowerCase();
    rules[r[0]].on = !/^(no|false|0|off)$/i.test(String(r[4]));
  });
  return rules;
}

function setupCustomRules_() {
  if (ss_().getSheetByName(SH.customRules)) return;
  const sh = writeTable_(SH.customRules, ['Rule name', 'Severity', 'Field (any Pages column)', 'Operator', 'Value', 'Only URLs matching (regex, optional)', 'Enabled'], [
    ['Product pages without price schema', 'Warning', 'Schema types', 'not contains', 'Product', '/product/', 'No'],
    ['Title missing brand name', 'Notice', 'Title', 'not contains', 'YourBrand', '', 'No'],
    ['Blog posts under 800 words', 'Notice', 'Words', 'less than', 800, '/blog/', 'No']
  ], { widths: [260, 90, 200, 130, 160, 240, 80] });
  sh.getRange(2, 4, 200, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['equals', 'not equals', 'contains', 'not contains', 'starts with', 'ends with', 'greater than', 'less than', 'matches regex', 'not matches regex', 'is empty', 'is not empty'], true).build());
  sh.getRange(2, 2, 200, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['Error', 'Warning', 'Notice'], true).build());
  sh.getRange(2, 7, 200, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['Yes', 'No'], true).build());
}

/* ================================================= per-page checks ====== */

/** Issues that can be decided from one page alone. Returns [[id, detail], ...] */
function pageLocalIssues_(rec, a, cfg) {
  const I = [];
  const add = (id, d) => I.push([id, d === undefined ? '' : String(d)]);
  const isHtmlOk = rec.st === 200 && rec.html;
  const p = parseUrl_(rec.u) || { path: '/', query: '' };

  // URL structure
  if (/[A-Z]/.test(p.path)) add('url_uppercase', p.path.slice(0, 120));
  if (/_/.test(p.path)) add('url_underscore');
  if (rec.u.length > 115) add('url_long', rec.u.length + ' chars');
  if (/\/\//.test(p.path)) add('url_double_slash');
  if (/%20|%[89a-f][0-9a-f]|[^\x00-\x7F]|\s/i.test(p.path)) add('url_special_chars', safeDecode_(p.path).slice(0, 120));
  if (p.query && p.query.length > 1) add('url_params', p.query.slice(0, 120));
  if (/^http:/i.test(rec.u)) add('http_page');
  if (rec.ms !== '' && rec.ms > cfg.slowMs) add('slow_response', rec.ms + ' ms');
  if (/nofollow|none|noimageindex|nosnippet|unavailable_after|max-snippet\s*:\s*0/i.test(rec.xr || '')) add('x_robots', rec.xr);
  if (/noindex|none/.test(rec.xr || '')) add('noindex', 'X-Robots-Tag: ' + rec.xr);
  if (!isHtmlOk || !a) return I;

  // Title / description / headings
  if (a.titleCount === 0) add('title_missing');
  else if (!a.title) add('title_empty');
  else {
    if (a.title.length < cfg.titleMin) add('title_short', a.title.length + ' chars');
    if (a.title.length > cfg.titleMax) add('title_long', a.title.length + ' chars');
  }
  if (a.titleCount > 1) add('title_multiple', a.titleCount + ' titles');
  if (a.descCount === 0) add('desc_missing');
  else if (!a.desc) add('desc_empty');
  else {
    if (a.desc.length < cfg.descMin) add('desc_short', a.desc.length + ' chars');
    if (a.desc.length > cfg.descMax) add('desc_long', a.desc.length + ' chars');
  }
  if (a.descCount > 1) add('desc_multiple', a.descCount + ' descriptions');
  if (!a.h1s.length) add('h1_missing');
  if (a.h1s.length > 1) add('h1_multiple', a.h1s.length + ' H1s');
  if (a.h1s.some(x => !x)) add('h1_empty');
  if (a.headingSkips.length) add('heading_skip', a.headingSkips.slice(0, 5).join(', '));
  if (a.firstHeading > 1 && a.h1s.length) add('heading_order', 'First heading is H' + a.firstHeading);
  if (!a.lang) add('lang_missing');
  else if (hreflangProblem_(a.lang)) add('lang_invalid', a.lang + ': ' + hreflangProblem_(a.lang));
  if (!a.viewport) add('viewport_missing');
  if (!a.charset && !/charset/i.test(rec.ct || '')) add('charset_missing');

  // Content
  if (a.words < 20) add('empty_page', a.words + ' words');
  else {
    if (a.words < cfg.thinWords) add('thin_content', a.words + ' words');
    if (a.mainWords < 50) add('missing_main_content', a.mainWords + ' words in main content');
  }
  if (a.ratio < cfg.textRatio && a.htmlBytes > 5000) add('low_text_ratio', a.ratio + '%');
  if (a.placeholder) add('placeholder_content', '"' + a.placeholder + '"');
  if (a.soft404) add('soft_404', 'Title/text looks like an error page');
  if (a.htmlBytes > cfg.htmlKB * 1024) add('html_large', Math.round(a.htmlBytes / 1024) + ' KB');

  // Directives
  if (a.refresh) add('meta_refresh', a.refresh);
  if (/noindex|none/.test(a.robotsMeta)) add('noindex', 'meta robots: ' + a.robotsMeta);
  if (/nofollow|none/.test(a.robotsMeta)) add('nofollow_page', a.robotsMeta);
  if (a.mixed.length) add('mixed_content', a.mixed.length + ' file(s): ' + a.mixed.slice(0, 3).join(' '));

  // Canonical
  const canon = rec.canon;
  if (!canon.length) add('canonical_missing');
  else {
    const uniq = canon.filter((c, i) => canon.indexOf(c) === i);
    if (canon.length > 1) add('canonical_multiple', uniq.length > 1 ? 'Different values: ' + uniq.slice(0, 3).join(' | ') : canon.length + ' identical tags');
    if (a.canonicalRaw.some(x => x && !/^https?:\/\//i.test(x))) add('canonical_relative', a.canonicalRaw[0]);
    if (/^https:/i.test(rec.u) && /^http:/i.test(canon[0])) add('canonical_http', canon[0]);
    if (canon[0] && bareHost_(hostOf_(canon[0])) !== bareHost_(hostOf_(rec.u))) add('canonical_external', canon[0]);
  }
  if (rec.rawCanon !== undefined && rec.rendered && rec.rawCanon !== (canon[0] || '')) add('canonical_inconsistent', 'raw: ' + (rec.rawCanon || '(none)') + ' | rendered: ' + (canon[0] || '(none)'));

  // Social
  const og = a.og, tw = a.tw;
  if (!Object.keys(og).length) add('og_missing');
  else {
    if (!og.title) add('og_title_missing');
    if (!og.description) add('og_desc_missing');
    if (!og.image) add('og_image_missing');
    if (!og.url) add('og_url_missing');
    else {
      const ou = normalizeUrl_(resolveUrl_(rec.u, og.url) || og.url);
      const target = canon[0] || rec.u;
      if (ou && ou.replace(/\/$/, '') !== target.replace(/\/$/, '')) add('og_url_mismatch', 'og:url ' + og.url + ' vs ' + target);
    }
  }
  if (!Object.keys(tw).length) add('twitter_missing');
  else if (tw.card && ['summary', 'summary_large_image', 'app', 'player'].indexOf(tw.card.toLowerCase()) < 0) add('twitter_card_invalid', tw.card);
  if (!tw.image && !tw['image:src'] && !og.image) add('twitter_image_missing');

  // Schema
  a.schemaIssues.forEach(x => add(x[0], x[1]));
  if (!a.schemaItems.length) add('schema_missing');

  // Hreflang (syntax-level)
  if (a.hreflang.length) {
    const codes = {};
    let self = false, xdef = false;
    a.hreflang.forEach(hl => {
      const prob = hreflangProblem_(hl[0]);
      if (prob) add('hreflang_invalid', hl[0] + ' ' + prob);
      const k = hl[0].toLowerCase();
      if (codes[k] && codes[k] !== hl[1]) add('hreflang_dup_code', hl[0] + ': ' + codes[k] + ' and ' + hl[1]);
      codes[k] = hl[1];
      if (k === 'x-default') xdef = true;
      if (hl[1] === rec.u || (canon[0] && hl[1] === canon[0])) self = true;
    });
    if (!self) add('hreflang_no_self');
    if (!xdef) add('hreflang_no_xdefault');
    const selfCode = a.hreflang.find(hl => hl[1] === rec.u);
    if (selfCode && a.lang && selfCode[0].toLowerCase() !== 'x-default' && selfCode[0].split('-')[0].toLowerCase() !== a.lang.split(/[-_]/)[0].toLowerCase()) add('hreflang_lang_mismatch', 'html lang="' + a.lang + '", hreflang="' + selfCode[0] + '"');
  }

  // Images (attribute-level)
  const alts = {};
  let noLazy = 0, noDims = 0;
  a.imgs.forEach(im => {
    if (!im.raw || /^(undefined|null|#)$/i.test(im.raw) || /\s/.test(im.raw.replace(/\s+\d+[wx]$/, '')) && !/^data:/i.test(im.raw)) add('img_url_invalid', im.raw || '(empty src)');
    if (!im.hasAlt) add('img_alt_missing', im.src || im.raw);
    else if (!im.alt) add('img_alt_empty', im.src || im.raw);
    else if (im.alt.length > cfg.altMax) add('img_alt_long', im.alt.length + ' chars: ' + im.src);
    if (im.alt) { alts[im.alt] = alts[im.alt] || {}; alts[im.alt][im.src] = 1; }
    if (!im.w || !im.h) noDims++;
    if (im.idx >= 3 && im.loading !== 'lazy' && !im.lazyAttr) noLazy++;
    if (im.idx === 0 && im.loading === 'lazy') add('img_lcp_lazy', im.src);
  });
  Object.keys(alts).forEach(t => { const n = Object.keys(alts[t]).length; if (n > 1) add('img_alt_duplicate', '"' + t.slice(0, 60) + '" used on ' + n + ' images'); });
  if (noLazy) add('img_not_lazy', noLazy + ' image(s)');
  if (noDims) add('img_no_dims', noDims + ' image(s)');

  // Links (page-level)
  if (rec.intOut === 0) add('no_outlinks');
  if (rec.linksTotal > 300) add('many_links', rec.linksTotal + ' links');
  if (rec.extOut > cfg.maxExtLinks) add('ext_many', rec.extOut + ' external links');
  if (rec.intNofollow) add('link_nofollow_internal', rec.intNofollow + ' link(s)');
  if (rec.intEmptyAnchor) add('anchor_empty', rec.intEmptyAnchor + ' link(s)');
  if (rec.extEmptyAnchor) add('ext_anchor_empty', rec.extEmptyAnchor + ' link(s)');
  if (rec.extNofollow) add('ext_nofollow', rec.extNofollow + ' link(s)');
  if (rec.extSponsored) add('ext_sponsored', rec.extSponsored + ' link(s)');
  if (rec.extUgc) add('ext_ugc', rec.extUgc + ' link(s)');

  // JavaScript
  if (rec.renderError) add('render_failed', rec.renderError);
  if (rec.rendered) {
    if (rec.rendWords > 100 && rec.rawWords < rec.rendWords * 0.5) add('js_dependent', 'Raw HTML ' + rec.rawWords + ' words, rendered ' + rec.rendWords + ' words');
    const diffs = [];
    if (rec.rawTitle !== a.title) diffs.push('title');
    if (rec.rawH1 !== (a.h1s[0] || '')) diffs.push('H1');
    if (rec.rawLinks < rec.intOut * 0.5 && rec.intOut - rec.rawLinks > 5) diffs.push('internal links (' + rec.rawLinks + ' raw vs ' + rec.intOut + ' rendered)');
    if (diffs.length) add('render_diff', diffs.join(', ') + ' change after JavaScript');
  } else if (rec.spaShell) add('js_dependent', 'Raw HTML is an empty JavaScript app shell (' + rec.rawWords + ' words). Enable JavaScript rendering for a full audit.');
  if (rec.rawWords < 100 && (rec.spaShell || (rec.rendered && rec.rendWords > rec.rawWords * 2 && rec.rendWords > 150))) add('ai_js_content', 'Only ' + rec.rawWords + ' words in raw HTML');
  return I;
}


/* ============================================== small key/value store === */

function siteSet_(key, value) {
  const s = ensureSheet_(SH._site);
  const rows = s.getLastRow() ? s.getRange(1, 1, s.getLastRow(), 1).getValues() : [];
  const json = JSON.stringify(value);
  const parts = [];
  for (let i = 0; i < json.length; i += 45000) parts.push(json.slice(i, i + 45000));
  if (!parts.length) parts.push('');
  for (let i = 0; i < rows.length; i++) if (rows[i][0] === key) { s.deleteRow(i + 1); break; }
  s.appendRow([key].concat(parts));
}

function siteGet_(key, dflt) {
  const s = ss_().getSheetByName(SH._site);
  if (!s || !s.getLastRow()) return dflt;
  const vals = s.getRange(1, 1, s.getLastRow(), s.getLastColumn()).getValues();
  for (let i = 0; i < vals.length; i++) if (vals[i][0] === key) {
    try { return JSON.parse(vals[i].slice(1).join('')); } catch (e) { return dflt; }
  }
  return dflt;
}

let ROBOTS_CACHE_ = null;
function getRobots_() {
  if (ROBOTS_CACHE_ !== null) return ROBOTS_CACHE_ || null;
  const r = siteGet_('robots', null);
  ROBOTS_CACHE_ = r && r.status === 200 ? parseRobots_(r.text) : false;
  return ROBOTS_CACHE_ || null;
}

const FILE_EXT_RE_ = /\.(pdf|zip|rar|7z|gz|tgz|tar|jpe?g|png|gif|webp|avif|svg|bmp|ico|tiff?|heic|mp4|webm|mov|avi|wmv|mkv|mp3|wav|ogg|m4a|flac|docx?|xlsx?|pptx?|odt|ods|csv|exe|msi|dmg|apk|ipa|woff2?|ttf|otf|eot|css|js|mjs|map|json|rss|atom)(\?|$)/i;

/* ================================================================ INIT === */

function phaseInit_(st, cfg) {
  const p = parseUrl_(st.startUrl);
  st.origin = p.scheme + '://' + p.host + (p.port ? ':' + p.port : '');
  // robots.txt
  const rf = fetchFollow_(st.origin + '/robots.txt', cfg);
  const robots = { status: rf.final.code, finalUrl: rf.finalUrl, error: rf.final.error || '', text: '' };
  if (rf.final.code === 200 && rf.final.resp) robots.text = rf.final.resp.getContentText().slice(0, 200000);
  siteSet_('robots', robots);
  ROBOTS_CACHE_ = null;
  const parsed = robots.status === 200 ? parseRobots_(robots.text) : { groups: [], sitemaps: [] };
  // sitemaps
  const listed = cfg.sitemapList.concat(parsed.sitemaps).map(s => resolveUrl_(st.origin + '/', s)).filter((s, i, a) => s && a.indexOf(s) === i);
  const guessed = [st.origin + '/sitemap.xml', st.origin + '/sitemap_index.xml', st.origin + '/wp-sitemap.xml', st.origin + '/sitemap/sitemap.xml'];
  const sm = readSitemaps_(listed, guessed, cfg, 50000);
  siteSet_('sitemaps', sm.sitemaps);
  appendRows_(SH._sitemap, sm.urls);
  st.sitemapCount = sm.urls.length;
  // seed queue
  if (st.mode === 'list') {
    appendRows_(SH._queue, readUrlList_(cfg).filter(u => !isExcluded_(u, cfg)).map(u => [u, 0, '(URL list)']));
  } else if (st.mode === 'sitemap') {
    const seeds = sm.urls.filter(x => !isExcluded_(x[0], cfg) && !FILE_EXT_RE_.test(pathOf_(x[0]))).map(x => [x[0], 0, '(sitemap)']);
    if (!seeds.length) { st.notes.push('Sitemap mode: no URLs found in the sitemap(s), crawling the Start URL instead.'); seeds.push([st.startUrl, 0, '(start)']); }
    appendRows_(SH._queue, seeds);
    st.sitemapSeeded = true;
  } else appendRows_(SH._queue, [[st.startUrl, 0, '(start)']]);
  return true;
}

/* =============================================================== CRAWL === */

function phaseCrawl_(st, cfg) {
  const robots = getRobots_();
  const q = readRows_(SH._queue, false).map(r => [String(r[0]), Number(r[1]) || 0, String(r[2] || '')]);
  const seen = {};
  q.forEach(r => seen[r[0]] = true);
  const buf = { pages: [], links: [], imgs: [], res: [], content: [], log: [], schema: [], queue: [] };
  const enqueue = (u, d, from) => {
    if (!u || seen[u] || st.follow === false) return;
    if (!isInternal_(u, st, cfg) || isExcluded_(u, cfg) || FILE_EXT_RE_.test(pathOf_(u))) return;
    if (d !== 99 && d > cfg.maxDepth) return;
    seen[u] = true;
    const item = [u, d, from];
    q.push(item); buf.queue.push(item);
  };
  const flush = () => {
    appendRows_(SH._queue, buf.queue);
    appendRows_(SH._pages, buf.pages.map(r => [r.u, packRecord_(r)]));
    appendRows_(SH._links, buf.links);
    appendRows_(SH._img, buf.imgs);
    appendRows_(SH._res, buf.res);
    appendRows_(SH._content, buf.content);
    appendRows_(SH._schema, buf.schema);
    appendRows_(SH.log, buf.log);
    Object.keys(buf).forEach(k => buf[k] = []);
    saveState_(st);
  };

  while (true) {
    if (timeLeft_() < 45000) { flush(); return false; }
    if (st.pagesCrawled >= cfg.maxPages) { flush(); st.notes.push('Stopped at max pages (' + cfg.maxPages + ').'); return true; }
    if (st.qPos >= q.length) {
      if (cfg.useSitemap && !st.sitemapSeeded && st.mode !== 'list') {
        st.sitemapSeeded = true;
        readRows_(SH._sitemap, false).forEach(r => {
          const u = String(r[0]);
          if (!seen[u] && isInternal_(u, st, cfg) && !isExcluded_(u, cfg) && !FILE_EXT_RE_.test(pathOf_(u))) { seen[u] = true; const it = [u, 99, '(sitemap)']; q.push(it); buf.queue.push(it); }
        });
        continue;
      }
      flush();
      return true;
    }
    const n = Math.min(cfg.parallel, q.length - st.qPos, cfg.maxPages - st.pagesCrawled);
    const batch = q.slice(st.qPos, st.qPos + n);
    st.qPos += n;
    let firsts = [];
    if (n > 1) {
      const toFetch = batch.filter(it => !(cfg.respectRobots && !robotsAllowed_(robots, cfg.robotsAgent, it[0])));
      const res = fetchMany_(toFetch.map(it => it[0]), cfg);
      const map = {};
      toFetch.forEach((it, i) => map[it[0]] = res[i]);
      firsts = batch.map(it => map[it[0]] || null);
    }
    batch.forEach((it, i) => {
      crawlUrl_(it, firsts[i] || null, st, cfg, robots, buf, enqueue);
      st.pagesCrawled++;
    });
    if (buf.pages.length >= 20) flush();
  }
}

/** JSON for one page record, shrunk if needed to fit a 50,000-char cell. */
function packRecord_(r) {
  let j = JSON.stringify(r);
  if (j.length > 45000) { r.issues = (r.issues || []).slice(0, 80).map(x => [x[0], String(x[1]).slice(0, 100)]); r.hreflang = (r.hreflang || []).slice(0, 25); r.hops = (r.hops || []).slice(0, 6); j = JSON.stringify(r); }
  if (j.length > 45000) { r.issues = r.issues.slice(0, 25); r.og = {}; r.tw = {}; r.desc = String(r.desc || '').slice(0, 160); r.title = String(r.title || '').slice(0, 120); j = JSON.stringify(r); }
  return j;
}

function crawlUrl_(item, first, st, cfg, robots, buf, enqueue) {
  const url = item[0], depth = item[1], foundOn = item[2];
  const rec = { u: url, d: depth, f: foundOn, st: '', ct: '', ms: '', html: false, canon: [], issues: [], t: Date.now() };
  rec.blocked = !robotsAllowed_(robots, cfg.robotsAgent, url);
  const log = note => buf.log.push([st.pagesCrawled + 1, Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss'), url, rec.st, rec.ms, foundOn, note || '']);
  if (rec.blocked && cfg.respectRobots) {
    rec.note = 'Blocked by robots.txt (not fetched)';
    buf.pages.push(rec); log(rec.note); return;
  }
  const fr = fetchFollow_(url, cfg, null, first);
  const h0 = fr.hops[0];
  rec.st = h0.code; rec.ms = h0.ms; rec.err = h0.error || '';
  if (h0.code === 0) {
    rec.issues.push([/ssl|certificate|handshake/i.test(rec.err) ? 'ssl_error' : 'fetch_error', rec.err]);
    buf.pages.push(rec); log('Error: ' + rec.err); return;
  }
  if (h0.code >= 300 && h0.code < 400) {
    rec.loc = h0.location ? (resolveUrl_(url, h0.location) || h0.location) : '';
    rec.hops = fr.hops.map(h => h.code + ' ' + h.url);
    rec.hopCount = fr.hops.length - (fr.loop ? 0 : 1);
    rec.loop = fr.loop;
    rec.finalUrl = fr.finalUrl;
    rec.finalSt = fr.loop ? 'loop' : fr.final.code;
    rec.xr = h0.code ? (fr.final.headers['x-robots-tag'] || '') : '';
    const target = normalizeUrl_(rec.loc, cfg);
    if (target) {
      buf.links.push([url, target, isInternal_(target, st, cfg) ? 1 : 0, '(redirect)', 'redirect', 0]);
      enqueue(target, depth + 1, url);
    }
    buf.pages.push(rec); log('Redirect → ' + rec.finalUrl + (rec.loop ? ' (LOOP)' : '')); return;
  }
  processResponse_(rec, fr.final, st, cfg, buf, enqueue);
  buf.pages.push(rec);
  log((rec.rendered ? 'Rendered with JS (' + rec.rendMs + ' ms)' : '') + (rec.renderError ? 'Render failed: ' + rec.renderError : '') + (rec.html ? '' : ' ' + (rec.ct || '')));
}

function processResponse_(rec, res, st, cfg, buf, enqueue) {
  const hd = res.headers;
  rec.ct = hd['content-type'] || '';
  rec.xr = hd['x-robots-tag'] || '';
  rec.server = hd['server'] || '';
  const linkHdr = hd['link'] || '';
  const hc = /<([^>]+)>\s*;[^,]*rel\s*=\s*"?canonical"?/i.exec(linkHdr);
  let body = '';
  if (res.code === 200 && res.resp) {
    if (/html|xhtml/i.test(rec.ct)) rec.html = true;
    else if (!rec.ct) { body = res.resp.getContentText(); rec.html = /^\s*(<!doctype html|<html)/i.test(body); }
  }
  if (!rec.html) {
    if (res.code === 200) { rec.issues.push(['non_html', rec.ct || 'unknown type']); rec.bytes = res.resp ? res.resp.getContent().length : ''; }
    return;
  }
  body = body || res.resp.getContentText();
  let a = analyzeHtml_(body, rec.u);
  rec.rawWords = a.words; rec.rawTitle = a.title; rec.rawH1 = a.h1s[0] || ''; rec.rawCanon = a.canonicals[0] || '';
  rec.spaShell = a.spaShell; rec.fw = a.framework.join(', ');
  const rawLinkSet = {};
  a.links.forEach(l => { if (isInternal_(l.url, st, cfg)) rawLinkSet[normalizeUrl_(l.url, cfg)] = 1; });
  rec.rawLinks = Object.keys(rawLinkSet).length;
  if (needsRender_(a, cfg) && st.rendered < cfg.maxRender && (st.renderBroken || 0) < 3) {
    try {
      const r = renderPage_(rec.u, cfg);
      const ra = analyzeHtml_(r.html, rec.u);
      const keys = {};
      ra.links.forEach(l => keys[l.url] = 1);
      a.links.forEach(l => { if (!keys[l.url]) ra.links.push(l); });
      a.css.forEach(u => { if (ra.css.indexOf(u) < 0) ra.css.push(u); });
      a.js.forEach(u => { if (ra.js.indexOf(u) < 0) ra.js.push(u); });
      st.rendered++;
      rec.rendered = true; rec.rendMs = r.ms; rec.rendWords = ra.words;
      ra.htmlBytes = a.htmlBytes; ra.ratio = a.ratio;
      a = ra;
    } catch (e) {
      rec.renderError = String(e.message || e).slice(0, 200);
      st.renderErrors = (st.renderErrors || 0) + 1;
      if (/quota|429|required|Unknown render|must contain/i.test(rec.renderError)) st.renderBroken = 3;
      else st.renderBroken = (st.renderBroken || 0) + 1;
      if (st.notes.indexOf('JS rendering: ' + rec.renderError) < 0) st.notes.push('JS rendering: ' + rec.renderError);
    }
  }
  if (!rec.rendered) rec.rawLinks = rec.rawLinks; // same as rendered
  const trunc = (s, n) => String(s || '').slice(0, n);
  rec.title = trunc(a.title, 300); rec.titleCount = a.titleCount;
  rec.desc = trunc(a.desc, 400); rec.descCount = a.descCount;
  rec.h1 = a.h1s.slice(0, 3).map(x => trunc(x, 150)); rec.h1Count = a.h1s.length;
  rec.hCounts = a.hCounts;
  rec.lang = a.lang; rec.robots = a.robotsMeta; rec.refresh = a.refresh;
  rec.canon = a.canonicals.slice(0, 5);
  if (hc) { const hcu = resolveUrl_(rec.u, hc[1]); if (hcu && rec.canon.indexOf(hcu) < 0) rec.canon.push(hcu); }
  rec.hreflang = a.hreflang.slice(0, 60).map(x => [x[0], normalizeUrl_(x[1], cfg) || x[1]]);
  rec.og = {}; Object.keys(a.og).slice(0, 15).forEach(k => rec.og[k] = trunc(a.og[k], 300));
  rec.tw = {}; Object.keys(a.tw).slice(0, 10).forEach(k => rec.tw[k] = trunc(a.tw[k], 300));
  rec.words = a.words; rec.mainWords = a.mainWords; rec.ratio = a.ratio; rec.bytes = a.htmlBytes;
  rec.hash = a.hash; rec.sim = a.sim; rec.placeholder = a.placeholder;
  rec.schemaTypes = a.schemaTypes.filter((t, i) => a.schemaTypes.indexOf(t) === i).slice(0, 20);
  rec.qHeads = a.headings.filter(x => /\?\s*$/.test(x[1])).length;
  rec.imgCount = a.imgs.length; rec.viewport = a.viewport ? 'Yes' : 'No';
  rec.cssCount = a.css.length; rec.jsCount = a.js.length; rec.amp = a.ampUrl;
  rec.mixedCount = a.mixed.length;

  // links
  let intOut = 0, extOut = 0, intNf = 0, intEmpty = 0, extEmpty = 0, extNf = 0, extSp = 0, extUgc = 0;
  const intTargets = {};
  a.links.forEach(l => {
    const u = normalizeUrl_(l.url, cfg);
    if (!u) return;
    const internal = isInternal_(u, st, cfg);
    const nf = relHas_(l.rel, 'nofollow') ? 1 : 0;
    if (internal) {
      if (u !== rec.u) intTargets[u] = 1;
      if (nf) intNf++;
      if (!l.text) intEmpty++;
      enqueue(u, rec.d === 99 ? 99 : rec.d + 1, rec.u);
    } else {
      extOut++;
      if (nf) extNf++;
      if (relHas_(l.rel, 'sponsored')) extSp++;
      if (relHas_(l.rel, 'ugc')) extUgc++;
      if (!l.text) extEmpty++;
    }
    if (buf.links.length < 100000) buf.links.push([rec.u, u, internal ? 1 : 0, l.text, l.rel, nf]);
  });
  intOut = Object.keys(intTargets).length;
  Object.assign(rec, { intOut: intOut, extOut: extOut, linksTotal: a.links.length, intNofollow: intNf, intEmptyAnchor: intEmpty, extEmptyAnchor: extEmpty, extNofollow: extNf, extSponsored: extSp, extUgc: extUgc });
  // canonical & hreflang targets are crawled too (needed for return-link and conflict checks)
  rec.canon.forEach(c => { const u = normalizeUrl_(c, cfg); if (u && u !== rec.u) enqueue(u, rec.d === 99 ? 99 : rec.d + 1, rec.u + ' (canonical)'); });
  rec.hreflang.forEach(h => { if (h[1] && h[1] !== rec.u) enqueue(h[1], rec.d === 99 ? 99 : rec.d + 1, rec.u + ' (hreflang)'); });

  // images and resources
  a.imgs.slice(0, 300).forEach(im => buf.imgs.push([rec.u, im.src, im.hasAlt ? 1 : 0, im.alt.slice(0, 300), im.w, im.h, im.loading || (im.lazyAttr ? 'lazy (JS)' : ''), im.idx, im.raw]));
  a.css.forEach(u => buf.res.push([rec.u, u, 'CSS']));
  a.js.forEach(u => buf.res.push([rec.u, u, 'JS']));
  if (a.og.image) { const ou = resolveUrl_(rec.u, a.og.image); buf.res.push([rec.u, ou || a.og.image, 'og:image']); }
  buf.content.push([rec.u, a.hash, a.sim, a.text, a.words, a.mainWords]);
  a.schemaItems.slice(0, 50).forEach(si => buf.schema.push([rec.u, si.format, si.type, si.status, si.msgs]));
  rec.issues = rec.issues.concat(pageLocalIssues_(rec, a, cfg)).slice(0, 200).map(x => [x[0], String(x[1]).slice(0, 250)]);
}

/* ========================================================== SITECHECKS == */

function phaseSiteChecks_(st, cfg) {
  const checks = [];
  const add = (check, result, status, details, issue) => checks.push({ check: check, result: result, status: status, details: details || '', issue: issue || '' });
  const p = parseUrl_(st.startUrl);
  const robots = siteGet_('robots', {});
  // robots.txt
  if (robots.status === 200) {
    add('robots.txt', 'Found', 'OK', st.origin + '/robots.txt');
    const parsed = parseRobots_(robots.text);
    if (!robotsAllowed_(parsed, cfg.robotsAgent, st.origin + '/')) add('robots.txt blocks homepage', 'Disallow matches "/" for ' + cfg.robotsAgent, 'Issue', '', 'robots_block_all');
    if (!parsed.sitemaps.length) add('Sitemap in robots.txt', 'Not declared', 'Issue', 'Add a Sitemap: line', 'robots_no_sitemap');
    else add('Sitemap in robots.txt', parsed.sitemaps.length + ' declared', 'OK', parsed.sitemaps.slice(0, 3).join(' '));
  } else if (robots.status >= 500 || robots.status === 0) add('robots.txt', 'Error ' + robots.status + ' ' + (robots.error || ''), 'Issue', '', 'robots_error');
  else add('robots.txt', 'Not found (HTTP ' + robots.status + ')', 'Issue', '', 'robots_missing');
  // sitemaps
  const sms = siteGet_('sitemaps', []);
  if (!sms.length) add('XML sitemap', 'Not found', 'Issue', 'Checked robots.txt and /sitemap.xml, /sitemap_index.xml, /wp-sitemap.xml', 'sitemap_missing');
  sms.forEach(s => {
    if (s.status !== 200) add('Sitemap: ' + s.url, 'HTTP ' + s.status + ' ' + (s.error || ''), 'Issue', s.source, 'sitemap_error');
    else if (s.valid === 'No') add('Sitemap: ' + s.url, 'Invalid', 'Issue', s.error, 'sitemap_invalid');
    else if (/50,000|50 MB/.test(s.error)) add('Sitemap: ' + s.url, s.error, 'Issue', '', 'sitemap_too_big');
    else add('Sitemap: ' + s.url, s.type + ', ' + s.count + ' URLs', 'OK', s.source);
  });
  // HTTPS
  if (p.scheme === 'https') {
    const hf = fetchFollow_('http://' + p.host + '/', cfg);
    const first = hf.hops[0];
    if (first.code === 0) add('HTTP → HTTPS redirect', 'HTTP not reachable', 'Info', first.error);
    else if (first.code >= 300 && first.code < 400 && /^https:/i.test(hf.hops[1] ? hf.hops[1].url : first.location)) add('HTTP → HTTPS redirect', first.code + ' to ' + (first.location || ''), first.code === 301 || first.code === 308 ? 'OK' : 'Issue', first.code === 301 || first.code === 308 ? '' : 'Use a permanent (301) redirect', first.code === 301 || first.code === 308 ? '' : 'redirect_temp');
    else add('HTTP → HTTPS redirect', 'http:// returns ' + first.code + ' without redirecting to https', 'Issue', '', 'no_https_redirect');
  } else add('HTTPS', 'Start URL uses http://', 'Issue', 'Move the site to HTTPS', 'http_page');
  // www / non-www
  const altHost = /^www\./.test(p.host) ? p.host.slice(4) : 'www.' + p.host;
  const wf = fetchOnce_(p.scheme + '://' + altHost + '/', cfg);
  if (wf.code === 200) add('www / non-www', altHost + ' returns 200 (no redirect)', 'Issue', 'Redirect ' + altHost + ' to ' + p.host, 'www_duplicate');
  else if (wf.code >= 300 && wf.code < 400) add('www / non-www', altHost + ' redirects (' + wf.code + ')', 'OK', wf.headers.location || '');
  else add('www / non-www', altHost + ' not reachable (' + (wf.code || wf.error || 'n/a') + ')', 'Info', '');
  // soft 404 (random URL)
  const rnd = st.origin + '/seo-audit-check-' + Math.random().toString(36).slice(2, 10) + '/';
  const nf = fetchFollow_(rnd, cfg);
  if (nf.final.code === 200) add('404 handling', 'Non-existent URL returns 200', 'Issue', rnd, 'soft_404');
  else add('404 handling', 'Non-existent URL returns ' + nf.final.code, nf.final.code === 404 || nf.final.code === 410 ? 'OK' : 'Info', rnd);
  // trailing slash consistency (sample)
  const pages = readRows_(SH._pages, false).slice(0, 80).map(r => JSON.parse(r[1])).filter(r => r.st === 200 && r.html && pathOf_(r.u) !== '/' && !parseUrl_(r.u).query);
  let tested = 0;
  for (let i = 0; i < pages.length && tested < 3; i++) {
    const r = pages[i];
    const u = parseUrl_(r.u);
    if (/\.[a-z0-9]{2,5}$/i.test(u.path)) continue;
    u.path = u.path.slice(-1) === '/' ? u.path.slice(0, -1) : u.path + '/';
    const alt = buildUrl_(u);
    const af = fetchOnce_(alt, cfg);
    tested++;
    if (af.code === 200) {
      const html = af.resp ? af.resp.getContentText() : '';
      const c = (findTags_(html, 'link').map(parseAttrs_).find(l => relHas_(l.rel, 'canonical')) || {}).href;
      const cu = c ? resolveUrl_(alt, c) : '';
      if (cu !== r.u) { add('Trailing slash', alt + ' and ' + r.u + ' both return 200', 'Issue', 'No canonical/redirect between them', 'trailing_slash_dup'); siteSet_('slashdup', [r.u, alt]); break; }
      else add('Trailing slash', alt + ' returns 200 but canonicalises to ' + r.u, 'OK', '');
    } else if (af.code >= 300 && af.code < 400) add('Trailing slash', alt + ' redirects (' + af.code + ')', 'OK', '');
    else add('Trailing slash', alt + ' returns ' + (af.code || af.error), 'OK', '');
  }
  // llms.txt
  const lf = fetchOnce_(st.origin + '/llms.txt', cfg);
  const lt = lf.resp ? lf.resp.getContentText().slice(0, 300) : '';
  if (lf.code === 200 && !/<html/i.test(lt)) add('llms.txt', 'Found', 'OK', lt.slice(0, 120));
  else add('llms.txt', 'Not found', 'Info', 'Optional file for AI tools', 'llms_missing');
  siteSet_('checks', checks);
  return true;
}

/* =========================================================== RESOURCES === */

function phaseResources_(st, cfg) {
  if (!cfg.checkResources) return true;
  const done = {};
  readRows_(SH._resStatus, false).forEach(r => done[r[0]] = 1);
  const list = [], inList = {};
  readRows_(SH._res, false).forEach(r => { const u = String(r[1]); if (/^https?:/.test(u) && !inList[u]) { inList[u] = 1; list.push([u, r[2]]); } });
  readRows_(SH._img, false).forEach(r => { const u = String(r[1]); if (/^https?:/.test(u) && !inList[u]) { inList[u] = 1; list.push([u, 'Image']); } });
  const todo = list.slice(0, cfg.maxResources).filter(x => !done[x[0]]);
  if (list.length > cfg.maxResources && !st.resCapNoted) { st.resCapNoted = 1; st.notes.push('Resource check limited to ' + cfg.maxResources + ' of ' + list.length + ' files.'); }
  const B = 12;
  for (let i = 0; i < todo.length; i += B) {
    if (timeLeft_() < 40000) return false;
    const batch = todo.slice(i, i + B);
    const reqs = batch.map(x => ({
      url: x[0], muteHttpExceptions: true, followRedirects: true, validateHttpsCertificates: false,
      headers: { 'User-Agent': cfg.userAgent, 'Range': x[1] === 'Image' || x[1] === 'og:image' ? 'bytes=0-65535' : 'bytes=0-0' }
    }));
    let resps;
    try { resps = UrlFetchApp.fetchAll(reqs); }
    catch (e) { resps = reqs.map(r => { try { return UrlFetchApp.fetch(r.url, r); } catch (x) { return { error: String(x.message || x) }; } }); }
    const rows = resps.map((r, k) => {
      const x = batch[k];
      if (!r || r.error) return [x[0], x[1], 0, '', '', '', '', '', (r && r.error || 'failed').slice(0, 200)];
      let code = r.getResponseCode();
      const hd = lowerHeaders_(r.getAllHeaders());
      const bytes = r.getContent();
      let size = bytes.length;
      const cr = /\/(\d+)\s*$/.exec(hd['content-range'] || '');
      if (code === 206) { code = 200; size = cr ? Number(cr[1]) : (Number(hd['content-length']) || size); }
      else if (hd['content-length'] && Number(hd['content-length']) > size) size = Number(hd['content-length']);
      if (code === 416) code = 200;
      const ct = hd['content-type'] || '';
      let info = { fmt: '', w: '', h: '' };
      if (x[1] === 'Image' || x[1] === 'og:image') info = imageInfo_(bytes, ct);
      return [x[0], x[1], code, size, ct.slice(0, 60), info.fmt, info.w, info.h, ''];
    });
    appendRows_(SH._resStatus, rows);
  }
  return true;
}

/* ============================================================ URLCHECK === */

function phaseUrlCheck_(st, cfg) {
  const crawled = {};
  readRows_(SH._pages, false).forEach(r => crawled[r[0]] = 1);
  const done = {};
  readRows_(SH._urlStatus, false).forEach(r => done[r[0]] = 1);
  const list = [], inList = {};
  const push = (u, kind, cap) => { if (!u || crawled[u] || inList[u]) return false; if (cap.n >= cap.max) return false; inList[u] = 1; cap.n++; list.push([u, kind]); return true; };
  const capExt = { n: 0, max: cfg.checkExternal ? cfg.maxExternal : 0 }, capOther = { n: 0, max: cfg.maxExtraUrls };
  readRows_(SH._links, false).forEach(r => {
    const u = String(r[1]);
    if (Number(r[2]) === 1) push(u, FILE_EXT_RE_.test(pathOf_(u)) ? 'Internal file' : isExcluded_(u, cfg) ? 'Internal (excluded)' : 'Internal link (not crawled)', capOther);
    else push(u, 'External link', capExt);
  });
  readRows_(SH._pages, false).forEach(r => {
    const p = JSON.parse(r[1]);
    (p.canon || []).forEach(c => push(c, 'Canonical target', capOther));
    (p.hreflang || []).forEach(h => push(h[1], 'Hreflang target', capOther));
  });
  readRows_(SH._sitemap, false).forEach(r => push(String(r[0]), 'Sitemap URL', capOther));
  const todo = list.filter(x => !done[x[0]]);
  const B = 10;
  for (let i = 0; i < todo.length; i += B) {
    if (timeLeft_() < 45000) return false;
    const batch = todo.slice(i, i + B);
    const firsts = fetchMany_(batch.map(x => x[0]), cfg);
    const rows = batch.map((x, k) => {
      const f = firsts[k];
      if (f.code >= 300 && f.code < 400 && f.headers.location && timeLeft_() > 30000) {
        const ff = fetchFollow_(x[0], cfg, null, f);
        return [x[0], x[1], f.code, ff.finalUrl, ff.loop ? 'loop' : ff.final.code, ff.hops.length - 1, f.headers.location || '', (ff.final.error || '').slice(0, 150)];
      }
      return [x[0], x[1], f.code, x[0], f.code, 0, f.headers.location || '', (f.error || '').slice(0, 150)];
    });
    appendRows_(SH._urlStatus, rows);
  }
  return true;
}

/* ============================================================== AIBOTS === */

const AI_BOTS_ = [
  ['GPTBot', 'OpenAI', 'Model training', 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.2; +https://openai.com/gptbot'],
  ['OAI-SearchBot', 'OpenAI', 'ChatGPT search results', 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot'],
  ['ChatGPT-User', 'OpenAI', 'User-requested fetch', 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot'],
  ['ClaudeBot', 'Anthropic', 'Model training', 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)'],
  ['Claude-SearchBot', 'Anthropic', 'Claude search results', 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-SearchBot/1.0; +https://www.anthropic.com)'],
  ['Claude-User', 'Anthropic', 'User-requested fetch', 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-User/1.0; +https://www.anthropic.com)'],
  ['PerplexityBot', 'Perplexity', 'Perplexity search index', 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)'],
  ['Perplexity-User', 'Perplexity', 'User-requested fetch', 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Perplexity-User/1.0; +https://perplexity.ai/perplexity-user)'],
  ['Googlebot', 'Google', 'Search + AI Overviews / AI Mode', 'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'],
  ['Google-Extended', 'Google', 'Gemini training (robots.txt token only)', ''],
  ['Bingbot', 'Microsoft', 'Bing search + Copilot', 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm) Chrome/116.0.1938.76 Safari/537.36'],
  ['Applebot', 'Apple', 'Siri / Spotlight search', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/13.1.1 Safari/605.1.15 (Applebot/0.1; +http://www.apple.com/go/applebot)'],
  ['Applebot-Extended', 'Apple', 'Apple AI training (robots.txt token only)', ''],
  ['Meta-ExternalAgent', 'Meta', 'Model training', 'meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)'],
  ['CCBot', 'Common Crawl', 'Open dataset used for AI training', 'CCBot/2.0 (https://commoncrawl.org/faq/)'],
  ['Bytespider', 'ByteDance', 'Model training', 'Mozilla/5.0 (Linux; Android 5.0) AppleWebKit/537.36 (KHTML, like Gecko) Mobile Safari/537.36 (compatible; Bytespider; spider-feedback@bytedance.com)'],
  ['Amazonbot', 'Amazon', 'Alexa / Amazon AI', 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Amazonbot/0.1; +https://developer.amazon.com/support/amazonbot) Chrome/119.0.6045.214 Safari/537.36'],
  ['DuckAssistBot', 'DuckDuckGo', 'AI answers', 'DuckAssistBot/1.2; (+http://duckduckgo.com/duckassistbot.html)'],
  ['MistralAI-User', 'Mistral', 'User-requested fetch', 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; MistralAI-User/1.0; +https://docs.mistral.ai/robots)']
];

const CHALLENGE_RE_ = /just a moment|cf-chl|challenge-platform|captcha|attention required|access denied|are you a robot|ddos-guard|perimeterx|incapsula/i;

function phaseAiBots_(st, cfg) {
  if (!cfg.aiBots) return true;
  const robots = getRobots_();
  const home = st.startUrl;
  const base = fetchOnce_(home, cfg);
  const baseBytes = base.resp ? base.resp.getContent().length : 0;
  const rows = [];
  AI_BOTS_.forEach(b => {
    const allowedHome = robotsAllowed_(robots, b[0], home);
    const row = [b[0], b[1], b[2], allowedHome ? 'Allowed' : 'Blocked', '', '', '', base.ms];
    if (b[3] && timeLeft_() > 30000) {
      const r = fetchOnce_(home, cfg, b[3]);
      const body = r.resp ? r.resp.getContentText().slice(0, 5000) : '';
      const size = r.resp ? r.resp.getContent().length : 0;
      let verdict = r.code === 200 ? 'OK' : r.code >= 300 && r.code < 400 ? 'Redirect' : r.code === 0 ? 'Failed' : 'Refused';
      if ((r.code === 403 || r.code === 503 || r.code === 429 || r.code === 200) && CHALLENGE_RE_.test(body) && (r.code !== 200 || size < baseBytes * 0.3)) verdict = 'Challenge / bot protection';
      row[4] = r.code || r.error; row[5] = verdict; row[6] = r.ms;
    } else { row[4] = 'n/a'; row[5] = 'robots.txt token only'; }
    rows.push(row);
  });
  appendRows_(SH._ai, rows);
  return true;
}

/* ================================================================= PSI === */

function phasePsi_(st, cfg) {
  if (!cfg.psiKey || cfg.psiPages < 1) { if (!cfg.psiKey && st.notes.indexOf('No PageSpeed API key: Core Web Vitals skipped.') < 0) st.notes.push('No PageSpeed API key: Core Web Vitals skipped.'); return true; }
  let list = siteGet_('psiList', null);
  if (!list) {
    const pages = readRows_(SH._pages, false).map(r => JSON.parse(r[1])).filter(p => p.st === 200 && p.html && !/noindex/.test(p.robots || ''));
    pages.sort((a, b) => (a.d - b.d) || (a.t - b.t));
    const urls = pages.slice(0, cfg.psiPages).map(p => p.u);
    const strategies = /both/i.test(cfg.psiStrategy) ? ['mobile', 'desktop'] : [/desktop/i.test(cfg.psiStrategy) ? 'desktop' : 'mobile'];
    list = [];
    urls.forEach(u => strategies.forEach(s => list.push([u, s])));
    siteSet_('psiList', list);
  }
  const done = {};
  readRows_(SH._psi, false).forEach(r => done[r[0] + '|' + r[1]] = 1);
  const todo = list.filter(x => !done[x[0] + '|' + x[1]]);
  for (let i = 0; i < todo.length; i += 2) {
    if (timeLeft_() < 100000 && Date.now() - EXEC_START > 3000) return false;
    const batch = todo.slice(i, i + 2);
    const reqs = batch.map(x => ({ url: 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=' + encodeURIComponent(x[0]) + '&strategy=' + x[1] + '&category=performance&key=' + encodeURIComponent(cfg.psiKey), muteHttpExceptions: true }));
    let resps;
    try { resps = UrlFetchApp.fetchAll(reqs); } catch (e) { resps = reqs.map(() => null); st.notes.push('PageSpeed: ' + e.message); }
    appendRows_(SH._psi, batch.map((x, k) => [x[0], x[1], JSON.stringify(parsePsi_(resps[k]))]));
  }
  return true;
}

function parsePsi_(r) {
  if (!r) return { error: 'Request failed or timed out' };
  const code = r.getResponseCode();
  let j;
  try { j = JSON.parse(r.getContentText()); } catch (e) { return { error: 'HTTP ' + code }; }
  if (code !== 200 || !j.lighthouseResult) return { error: ((j.error && j.error.message) || ('HTTP ' + code)).slice(0, 200) };
  const lr = j.lighthouseResult, au = lr.audits || {};
  const num = k => au[k] && au[k].numericValue != null ? au[k].numericValue : '';
  const out = {
    score: lr.categories && lr.categories.performance ? Math.round(lr.categories.performance.score * 100) : '',
    lcp: num('largest-contentful-paint'), cls: num('cumulative-layout-shift'), fcp: num('first-contentful-paint'),
    si: num('speed-index'), tbt: num('total-blocking-time'), ttfb: num('server-response-time'), weight: num('total-byte-weight')
  };
  const fm = (j.loadingExperience && j.loadingExperience.metrics) || {};
  const pct = k => fm[k] && fm[k].percentile != null ? fm[k].percentile : '';
  out.f_lcp = pct('LARGEST_CONTENTFUL_PAINT_MS'); out.f_inp = pct('INTERACTION_TO_NEXT_PAINT');
  out.f_cls = pct('CUMULATIVE_LAYOUT_SHIFT_SCORE') === '' ? '' : pct('CUMULATIVE_LAYOUT_SHIFT_SCORE') / 100;
  out.f_fcp = pct('FIRST_CONTENTFUL_PAINT_MS'); out.f_ttfb = pct('EXPERIMENTAL_TIME_TO_FIRST_BYTE');
  out.f_cat = j.loadingExperience ? (j.loadingExperience.overall_category || '') : '';
  out.f_origin = j.loadingExperience && j.loadingExperience.origin_fallback ? 'origin' : (out.f_cat ? 'page' : '');
  const rs = au['resource-summary'] && au['resource-summary'].details && au['resource-summary'].details.items || [];
  rs.forEach(it => { if (it.resourceType === 'script') out.jsBytes = it.transferSize; if (it.resourceType === 'stylesheet') out.cssBytes = it.transferSize; if (it.resourceType === 'image') out.imgBytes = it.transferSize; });
  out.opps = Object.keys(au).map(k => au[k]).filter(x => x.details && x.details.type === 'opportunity' && (x.details.overallSavingsMs || 0) > 100)
    .sort((x, y) => y.details.overallSavingsMs - x.details.overallSavingsMs).slice(0, 4)
    .map(x => x.title + ' (' + Math.round(x.details.overallSavingsMs) + ' ms)').join('; ');
  return out;
}


/* ============================================================= ANALYZE === */

function isErr_(c) { return c === 0 || c === 'loop' || (typeof c === 'number' && c >= 400); }
function is3xx_(c) { return typeof c === 'number' && c >= 300 && c < 400; }
function median_(a) { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
function kb_(b) { return b === '' || b == null ? '' : Math.round(Number(b) / 102.4) / 10; }

function phaseAnalyze_(st, cfg) {
  const rules = readIssueRules_();
  const robots = getRobots_();
  const start = st.startUrl;

  /* ---------- load everything ---------- */
  const pages = readRows_(SH._pages, false).map(r => JSON.parse(r[1]));
  const byUrl = {};
  pages.forEach(p => byUrl[p.u] = p);
  const urlStatus = {};
  readRows_(SH._urlStatus, false).forEach(r => urlStatus[r[0]] = { kind: r[1], code: r[2] === '' ? '' : Number(r[2]), finalUrl: r[3], finalCode: r[4] === 'loop' ? 'loop' : (r[4] === '' ? '' : Number(r[4])), hops: r[5], location: r[6], error: r[7] });
  const resStatus = {};
  readRows_(SH._resStatus, false).forEach(r => resStatus[r[0]] = { type: r[1], code: r[2] === '' ? '' : Number(r[2]), size: r[3], ct: r[4], fmt: r[5], w: r[6], h: r[7], error: r[8] });
  const links = readRows_(SH._links, false);
  const imgs = readRows_(SH._img, false);
  const resRows = readRows_(SH._res, false);
  const content = {};
  readRows_(SH._content, false).forEach(r => content[r[0]] = { hash: r[1], sim: r[2], text: String(r[3] || ''), words: r[4], main: r[5] });
  const inSitemap = {};
  readRows_(SH._sitemap, false).forEach(r => inSitemap[r[0]] = r[1]);
  const sitemapCount = Object.keys(inSitemap).length;
  const sitemapsInfo = siteGet_('sitemaps', []);
  const checks = siteGet_('checks', []);

  /** final status for any URL we know about */
  const fin = u => {
    const p = byUrl[u];
    if (p) {
      if (p.st === '' && p.blocked) return { code: 'blocked', final: 'blocked', redirect: false, page: p };
      if (is3xx_(p.st)) return { code: p.st, final: p.finalSt, redirect: true, finalUrl: p.finalUrl, page: p };
      return { code: p.st, final: p.st, redirect: false, page: p };
    }
    const s = urlStatus[u];
    if (s) return { code: s.code, final: s.finalCode, redirect: is3xx_(s.code), finalUrl: s.finalUrl };
    return null;
  };

  /* ---------- indexability ---------- */
  pages.forEach(p => {
    p.issues = p.issues || [];
    p.noindex = /noindex|none/.test((p.robots || '') + ' ' + (p.xr || ''));
    let reason = '';
    if (p.st === '' && p.blocked) reason = 'Blocked by robots.txt';
    else if (p.st === 0) reason = 'Failed to load';
    else if (p.st !== 200) reason = 'HTTP ' + p.st;
    else if (!p.html) reason = 'Not HTML';
    else if (p.noindex) reason = 'Noindex';
    else if (p.blocked) reason = 'Blocked by robots.txt';
    else if (p.canon && p.canon[0] && p.canon[0] !== p.u) reason = 'Canonicalised';
    p.indexable = !reason;
    p.reason = reason || 'Indexable';
  });
  const htmlOk = pages.filter(p => p.st === 200 && p.html);
  const indexable = htmlOk.filter(p => p.indexable);

  /* ---------- link graph: inlinks + click depth ---------- */
  const inPages = {}, inDofollow = {}, adj = {};
  const srcNofollow = {};
  pages.forEach(p => srcNofollow[p.u] = /nofollow|none/.test(p.robots || ''));
  links.forEach(r => {
    const s = r[0], t = r[1];
    if (Number(r[2]) !== 1 || s === t) return;
    (adj[s] = adj[s] || []).push(t);
    if (r[4] === 'redirect') return;
    (inPages[t] = inPages[t] || {})[s] = 1;
    if (!Number(r[5]) && !srcNofollow[s]) (inDofollow[t] = inDofollow[t] || {})[s] = 1;
  });
  const depth = {};
  depth[start] = 0;
  const bfs = [start];
  for (let i = 0; i < bfs.length; i++) {
    const u = bfs[i];
    (adj[u] || []).forEach(t => { if (depth[t] === undefined) { depth[t] = depth[u] + 1; bfs.push(t); } });
  }
  pages.forEach(p => {
    p.inlinks = Object.keys(inPages[p.u] || {}).length;
    p.inDofollow = Object.keys(inDofollow[p.u] || {}).length;
    p.depth = depth[p.u] === undefined ? '' : depth[p.u];
    p.inSitemap = !!inSitemap[p.u];
  });

  /* ---------- issue collector ---------- */
  const issues = [];
  const add = (id, url, detail) => issues.push([id, url, detail === undefined ? '' : String(detail).slice(0, 300)]);
  pages.forEach(p => (p.issues || []).forEach(x => add(x[0], p.u, x[1])));
  const siteUrl = st.origin + '/';
  checks.forEach(c => { if (c.issue) add(c.issue, c.issue.indexOf('robots') === 0 ? st.origin + '/robots.txt' : siteUrl, c.result + (c.details ? ' — ' + c.details : '')); });

  /* ---------- status / redirects ---------- */
  pages.forEach(p => {
    if (p.blocked && p.st !== '') add('blocked_robots', p.u, 'Fetched because "Respect robots.txt" is off');
    if (typeof p.st !== 'number') return;
    if (p.st >= 400 && p.st < 500) add('broken_4xx', p.u, 'HTTP ' + p.st + (p.f ? ' (found on ' + p.f + ')' : ''));
    if (p.st >= 500) add('broken_5xx', p.u, 'HTTP ' + p.st);
    if (is3xx_(p.st)) {
      add('redirect_3xx', p.u, p.st + ' → ' + (p.loc || ''));
      if ([302, 303, 307].indexOf(p.st) >= 0) add('redirect_temp', p.u, p.st + ' → ' + (p.loc || ''));
      if (p.loop) add('redirect_loop', p.u, (p.hops || []).join(' → '));
      else if (p.hopCount > 1) add('redirect_chain', p.u, p.hopCount + ' hops: ' + (p.hops || []).join(' → '));
      if (!p.loop && isErr_(p.finalSt)) add('redirect_broken', p.u, 'Final URL ' + p.finalUrl + ' returns ' + p.finalSt);
    }
  });

  /* ---------- link checks ---------- */
  const brokenBy = {}, redirBy = {}, extBrokenBy = {}, extRedirBy = {};
  const BLOCKY = [401, 403, 405, 429, 999];
  const linkRows = [];
  links.forEach(r => {
    const s = r[0], t = r[1], internal = Number(r[2]) === 1, rel = r[4];
    const f = fin(t);
    let status = '', note = '';
    if (f) {
      status = f.code;
      if (internal && rel !== 'redirect') {
        if (isErr_(f.code) || (f.redirect && isErr_(f.final))) { (brokenBy[s] = brokenBy[s] || []).push(t); note = 'Broken'; }
        else if (f.redirect) { (redirBy[s] = redirBy[s] || []).push(t); note = 'Redirect'; }
      } else if (!internal) {
        if (BLOCKY.indexOf(f.code) >= 0) note = 'Blocked bots (check manually)';
        else if (isErr_(f.code) || (f.redirect && isErr_(f.final) && BLOCKY.indexOf(f.final) < 0)) { (extBrokenBy[s] = extBrokenBy[s] || []).push(t); note = 'Broken'; }
        else if (f.redirect) { (extRedirBy[s] = extRedirBy[s] || []).push(t); note = 'Redirect'; }
      }
    }
    if (linkRows.length < 60000) linkRows.push([s, t, internal ? 'Internal' : 'External', r[3], rel, status, f && f.redirect ? (f.finalUrl || '') + ' (' + f.final + ')' : '', note]);
  });
  const listDetail = arr => { const u = arr.filter((x, i) => arr.indexOf(x) === i); return u.length + ': ' + u.slice(0, 5).join(' , '); };
  Object.keys(brokenBy).forEach(s => add('link_broken', s, listDetail(brokenBy[s])));
  Object.keys(redirBy).forEach(s => add('link_redirect', s, listDetail(redirBy[s])));
  Object.keys(extBrokenBy).forEach(s => add('ext_broken', s, listDetail(extBrokenBy[s])));
  Object.keys(extRedirBy).forEach(s => add('ext_redirect', s, listDetail(extRedirBy[s])));

  /* ---------- canonical targets ---------- */
  htmlOk.forEach(p => {
    const c = p.canon && p.canon[0];
    if (!c || c === p.u) return;
    add('canonicalised', p.u, '→ ' + c);
    const f = fin(c);
    if (f) {
      if (f.code === 'blocked') add('canonical_blocked', p.u, c);
      else if (isErr_(f.code)) add('canonical_broken', p.u, c + ' returns ' + f.code);
      else if (f.redirect) add('canonical_redirect', p.u, c + ' redirects to ' + (f.finalUrl || ''));
      const tp = f.page;
      if (tp && tp.html && tp.st === 200) {
        if (tp.noindex) add('canonical_noindex', p.u, c);
        if (tp.canon && tp.canon[0] && tp.canon[0] !== c) add('canonical_chain', p.u, c + ' → ' + tp.canon[0]);
      }
    } else if (robots && !robotsAllowed_(robots, cfg.robotsAgent, c)) add('canonical_blocked', p.u, c);
  });

  /* ---------- URL duplicates (case, slash, params) ---------- */
  const lower = {};
  htmlOk.forEach(p => { const k = p.u.toLowerCase(); (lower[k] = lower[k] || []).push(p.u); });
  Object.keys(lower).forEach(k => { if (lower[k].length > 1) lower[k].forEach(u => add('url_case_duplicate', u, lower[k].join(' | '))); });
  htmlOk.forEach(p => {
    const pu = parseUrl_(p.u);
    if (pu.path !== '/' && !pu.query) {
      const alt = buildUrl_(Object.assign({}, pu, { path: pu.path.slice(-1) === '/' ? pu.path.slice(0, -1) : pu.path + '/' }));
      const ap = byUrl[alt];
      if (ap && ap.st === 200 && ap.html && p.indexable && ap.indexable) add('trailing_slash_dup', p.u, 'Also 200: ' + alt);
    }
    if (pu.query && pu.query.length > 1 && p.indexable) {
      const baseU = buildUrl_(Object.assign({}, pu, { query: '' }));
      const bp = byUrl[baseU];
      if (bp && bp.st === 200 && bp.html) add('param_duplicate', p.u, 'Duplicate of ' + baseU + ' (no canonical to it)');
    }
  });

  /* ---------- sitemap checks ---------- */
  Object.keys(inSitemap).forEach(u => {
    const f = fin(u);
    const p = byUrl[u];
    if (f) {
      if (isErr_(f.code)) add('sitemap_url_broken', u, 'HTTP ' + f.code + ' in ' + inSitemap[u]);
      else if (f.redirect) add('sitemap_url_redirect', u, f.code + ' → ' + (f.finalUrl || ''));
    }
    if (p && p.st === 200 && p.html) {
      if (p.noindex) add('sitemap_url_noindex', u, inSitemap[u]);
      else if (p.canon && p.canon[0] && p.canon[0] !== u) add('sitemap_url_noncanonical', u, 'Canonical: ' + p.canon[0]);
    }
    if (robots && !robotsAllowed_(robots, cfg.robotsAgent, u)) add('sitemap_url_blocked', u, inSitemap[u]);
  });
  if (sitemapCount) indexable.forEach(p => { if (!inSitemap[p.u]) add('not_in_sitemap', p.u); });

  /* ---------- orphans, depth, inlink quality ---------- */
  const graphOk = st.follow !== false;
  if (!graphOk) st.notes.push('Orphan, click-depth and inlink checks skipped: links were not followed in ' + st.mode + ' mode.');
  if (graphOk) pages.forEach(p => {
    if (p.u === start) return;
    if ((p.inSitemap || p.f === '(sitemap)') && p.inlinks === 0 && p.st === 200) add('orphan_page', p.u, 'Only found in sitemap');
    if (p.depth !== '' && p.depth > cfg.deepDepth && p.indexable) add('deep_page', p.u, p.depth + ' clicks from start');
    if (p.indexable) {
      if (p.inDofollow === 1) add('single_inlink', p.u, 'Linked from ' + Object.keys(inDofollow[p.u])[0]);
      if (p.inlinks > 0 && p.inDofollow === 0) add('nofollow_inlinks_only', p.u, p.inlinks + ' nofollow link(s)');
    }
  });
  const important = cfg.important.length ? cfg.important.map(u => normalizeUrl_(u, cfg)).filter(Boolean) : indexable.filter(p => p.depth === 1).map(p => p.u);
  if (graphOk) important.forEach(u => { const p = byUrl[u]; if (p && p.inDofollow < cfg.minImportantInlinks) add('important_few_links', u, p.inDofollow + ' linking page(s), target ' + cfg.minImportantInlinks + '+'); });
  if (graphOk && indexable.length >= 20) {
    const low = indexable.filter(p => p.inDofollow <= 1 && p.u !== start).length;
    if (low / indexable.length > 0.3) add('uneven_links', siteUrl, Math.round(low / indexable.length * 100) + '% of indexable pages have 0–1 followed internal links');
  }

  /* ---------- duplicates ---------- */
  const dupRows = [];
  const groupDup = (label, id, keyFn) => {
    const g = {};
    indexable.forEach(p => { const k = keyFn(p); if (k) (g[k] = g[k] || []).push(p.u); });
    Object.keys(g).forEach(k => {
      if (g[k].length < 2) return;
      g[k].forEach(u => add(id, u, g[k].length + ' pages share: "' + k.slice(0, 80) + '"'));
      dupRows.push([label, k.slice(0, 300), g[k].length, g[k].slice(0, 25).join('\n')]);
    });
  };
  groupDup('Title', 'title_duplicate', p => (p.title || '').trim().toLowerCase());
  groupDup('Meta description', 'desc_duplicate', p => (p.desc || '').trim().toLowerCase());
  groupDup('H1', 'h1_duplicate', p => ((p.h1 || [])[0] || '').trim().toLowerCase());
  groupDup('Content (identical text)', 'duplicate_content', p => p.words >= 30 ? p.hash : '');
  groupDup('og:title', 'social_duplicate', p => (p.og && p.og.title || '').trim().toLowerCase());
  groupDup('og:description', 'social_duplicate', p => (p.og && p.og.description || '').trim().toLowerCase());
  // near duplicates
  const nearOf = {};
  const cand = indexable.filter(p => p.sim && p.words >= 50).slice(0, 5000);
  const hiA = cand.map(p => parseInt(p.sim.slice(0, 8), 16) | 0), loA = cand.map(p => parseInt(p.sim.slice(8), 16) | 0);
  const pop = x => { x = x - ((x >>> 1) & 0x55555555); x = (x & 0x33333333) + ((x >>> 2) & 0x33333333); return (((x + (x >>> 4)) & 0x0F0F0F0F) * 0x01010101) >>> 24; };
  for (let i = 0; i < cand.length; i++) {
    if (i % 200 === 0 && timeLeft_() < 120000) { st.notes.push('Near-duplicate check stopped early (time) after ' + i + ' pages.'); break; }
    for (let j = i + 1; j < cand.length; j++) {
      const d = pop(hiA[i] ^ hiA[j]) + pop(loA[i] ^ loA[j]);
      if (d > 3 || cand[i].hash === cand[j].hash) continue;
      if (d <= 3) {
        const sim = Math.round((1 - d / 64) * 100);
        if (!nearOf[cand[i].u]) nearOf[cand[i].u] = cand[j].u + ' (' + sim + '%)';
        if (!nearOf[cand[j].u]) nearOf[cand[j].u] = cand[i].u + ' (' + sim + '%)';
        add('near_duplicate', cand[i].u, '≈' + sim + '% similar to ' + cand[j].u);
        add('near_duplicate', cand[j].u, '≈' + sim + '% similar to ' + cand[i].u);
        dupRows.push(['Near-duplicate content', '≈' + sim + '% similar', 2, cand[i].u + '\n' + cand[j].u]);
      }
    }
  }

  /* ---------- content consistency ---------- */
  const byFolder = {};
  indexable.forEach(p => { const f = folderOf_(p.u); (byFolder[f] = byFolder[f] || []).push(p); });
  Object.keys(byFolder).forEach(f => {
    const g = byFolder[f];
    if (g.length < 5) return;
    const med = median_(g.map(p => p.words || 0));
    if (med < 300) return;
    g.forEach(p => { if ((p.words || 0) < med * 0.3) add('content_inconsistent', p.u, p.words + ' words vs ' + Math.round(med) + ' median in ' + f); });
  });

  /* ---------- hreflang cross-checks ---------- */
  const hreflangRows = [];
  const usesHreflang = htmlOk.some(p => p.hreflang && p.hreflang.length);
  htmlOk.forEach(p => {
    const hl = p.hreflang || [];
    if (!hl.length) { if (usesHreflang && p.indexable) add('hreflang_missing', p.u); return; }
    if (!p.indexable && p.canon && p.canon[0] && p.canon[0] !== p.u) add('hreflang_canonical', p.u, 'Page has hreflang but is canonicalised to ' + p.canon[0]);
    hl.forEach(h => {
      const t = h[1];
      let tStatus = '', ret = '', note = [];
      if (t === p.u) { hreflangRows.push([p.u, h[0], t, 200, 'Self', '']); return; }
      const f = fin(t);
      if (f) {
        tStatus = f.code;
        if (isErr_(f.code)) { add('hreflang_broken', p.u, h[0] + ' → ' + t + ' (' + f.code + ')'); note.push('Broken target'); }
        else if (f.redirect) { add('hreflang_to_redirect', p.u, h[0] + ' → ' + t); note.push('Redirect'); }
        const tp = f.page;
        if (tp && tp.st === 200 && tp.html) {
          if (!tp.indexable) { add('hreflang_canonical', p.u, h[0] + ' → ' + t + ' is ' + tp.reason); note.push('Target ' + tp.reason); }
          const back = (tp.hreflang || []).some(x => x[1] === p.u || (p.canon && x[1] === p.canon[0]));
          ret = back ? 'Yes' : 'No';
          if (!back) { add('hreflang_no_return', p.u, t + ' does not link back'); note.push('No return link'); }
        }
      } else tStatus = 'not checked';
      hreflangRows.push([p.u, h[0], t, tStatus, ret, note.join('; ')]);
    });
  });

  /* ---------- resources: CSS / JS / images / og:image ---------- */
  const resUse = {};
  const pageCss = {}, pageJs = {};
  resRows.forEach(r => {
    const page = r[0], u = r[1], type = r[2];
    (resUse[u] = resUse[u] || { type: type, pages: {} }).pages[page] = 1;
    const rs = resStatus[u];
    if (!rs) return;
    const broken = isErr_(rs.code);
    if (type === 'CSS') {
      pageCss[page] = (pageCss[page] || 0) + (Number(rs.size) || 0);
      if (broken) add('css_broken', page, u + ' (' + (rs.code || rs.error) + ')');
      else if (rs.size > cfg.cssKB * 1024) add('css_large', page, u + ' ' + kb_(rs.size) + ' KB');
    } else if (type === 'JS') {
      pageJs[page] = (pageJs[page] || 0) + (Number(rs.size) || 0);
      if (broken) add('js_broken', page, u + ' (' + (rs.code || rs.error) + ')');
      else if (rs.size > cfg.jsKB * 1024) add('js_large', page, u + ' ' + kb_(rs.size) + ' KB');
    } else if (type === 'og:image' && broken) add('og_image_broken', page, u + ' (' + (rs.code || rs.error) + ')');
    if (broken && type !== 'og:image') add('broken_content', page, type + ' ' + u);
  });
  Object.keys(pageCss).forEach(p => { if (pageCss[p] > cfg.pageCssKB * 1024) add('heavy_css', p, kb_(pageCss[p]) + ' KB of CSS'); });
  Object.keys(pageJs).forEach(p => { if (pageJs[p] > cfg.pageJsKB * 1024) add('heavy_js', p, kb_(pageJs[p]) + ' KB of JavaScript'); });
  const imgRows = [];
  imgs.forEach(r => {
    const page = r[0], u = String(r[1]), hasAlt = Number(r[2]) === 1, alt = String(r[3]), w = r[4], h = r[5], loading = r[6];
    if (u && u !== 'data:') (resUse[u] = resUse[u] || { type: 'Image', pages: {} }).pages[page] = 1;
    const rs = resStatus[u];
    const iss = [];
    if (!hasAlt) iss.push('Missing alt'); else if (!alt) iss.push('Empty alt');
    if (!w || !h) iss.push('No width/height');
    if (rs) {
      if (isErr_(rs.code)) { add('img_broken', page, u + ' (' + (rs.code || rs.error) + ')'); add('broken_content', page, 'Image ' + u); iss.push('Broken'); }
      else {
        const size = Number(rs.size) || 0;
        if (size > cfg.imgKB * 1024) { add('img_large', page, u + ' ' + kb_(size) + ' KB'); iss.push('Large file'); }
        const nw = Number(rs.w) || 0, nh = Number(rs.h) || 0, dw = parseInt(w, 10) || 0;
        if (nw && ((dw && nw > dw * 2 && nw - dw > 300) || (!dw && nw > 3000))) { add('img_oversized', page, u + ' is ' + nw + 'px wide' + (dw ? ', shown at ' + dw + 'px' : '')); iss.push('Oversized'); }
        if (/^(jpg|jpeg|png|gif|bmp)$/.test(rs.fmt) && size > 100 * 1024) { add('img_legacy_format', page, u + ' (' + rs.fmt + ', ' + kb_(size) + ' KB)'); iss.push('Use WebP/AVIF'); }
        if (nw && nh && size > 100 * 1024) {
          const bpp = size / (nw * nh);
          if ((/jpg|jpeg|webp|avif/.test(rs.fmt) && bpp > 0.5) || (rs.fmt === 'png' && bpp > 1.5)) { add('img_compress', page, u + ' ' + Math.round(bpp * 100) / 100 + ' bytes/pixel'); iss.push('Compress'); }
        }
      }
    }
    if (imgRows.length < 40000) imgRows.push([page, u === 'data:' ? '(inline data URI)' : u, alt, hasAlt ? (alt ? 'OK' : 'Empty') : 'Missing', rs ? rs.code : '', rs ? kb_(rs.size) : '', rs ? rs.fmt : '', rs && rs.w ? rs.w + '×' + rs.h : '', w || h ? (w || '?') + '×' + (h || '?') : '', loading, iss.join(', ')]);
  });

  /* ---------- schema coverage ---------- */
  const schemaRows = readRows_(SH._schema, false).map(r => r.slice(0, 5));
  const hasType = (p, list) => (p.schemaTypes || []).some(t => list.indexOf(t) >= 0);
  indexable.forEach(p => {
    const sug = [];
    const path = pathOf_(p.u).toLowerCase();
    const ogType = (p.og && p.og.type || '').toLowerCase();
    if (p.u === start) {
      if (!hasType(p, ORG_TYPES_.concat(LOCAL_BUSINESS_TYPES_))) { sug.push('Organization or LocalBusiness'); add('ai_schema', p.u, 'No Organization/LocalBusiness schema'); }
      if (!hasType(p, ['WebSite'])) sug.push('WebSite');
    }
    if ((/\/(blog|news|article|articles|post|posts|insights|guides?)\/[^/?#]+/.test(path) || ogType === 'article') && p.u !== start && !hasType(p, ARTICLE_TYPES_)) sug.push('Article / BlogPosting');
    if ((/\/(product|products|shop|item|p)\/[^/?#]+/.test(path) || ogType === 'product') && !hasType(p, ['Product', 'ProductGroup'])) sug.push('Product');
    if ((p.qHeads || 0) >= 3 && !hasType(p, ['FAQPage', 'QAPage'])) sug.push('FAQPage (' + p.qHeads + ' question headings)');
    if (p.depth !== '' && p.depth >= 2 && !hasType(p, ['BreadcrumbList'])) sug.push('BreadcrumbList');
    if (sug.length) { add('schema_coverage', p.u, 'Suggested: ' + sug.join(', ')); schemaRows.push([p.u, 'Suggestion', sug.join(', '), 'Missing', 'Consider adding this structured data']); }
  });

  /* ---------- Core Web Vitals (PageSpeed) ---------- */
  const psiRows = [], psiRaw = [];
  readRows_(SH._psi, false).forEach(r => {
    let m = {};
    try { m = JSON.parse(r[2]); } catch (e) { m = { error: 'parse error' }; }
    const u = r[0], s = r[1];
    if (m.error) { psiRows.push([u, s, 'Error: ' + m.error]); return; }
    psiRaw.push({ u: u, s: s, m: m });
    const tag = s + (m.f_cat ? ', field data' : ', lab data');
    const lcp = m.f_lcp !== '' && m.f_lcp != null ? m.f_lcp : m.lcp;
    const cls = m.f_cls !== '' && m.f_cls != null ? m.f_cls : m.cls;
    const fcp = m.f_fcp !== '' && m.f_fcp != null ? m.f_fcp : m.fcp;
    const ttfb = m.f_ttfb !== '' && m.f_ttfb != null ? m.f_ttfb : m.ttfb;
    const chk = (v, poor, ni, idPoor, idNi, fmt) => { if (v === '' || v == null) return; if (v > poor) add(idPoor, u, fmt(v) + ' (' + tag + ')'); else if (v > ni) add(idNi, u, fmt(v) + ' (' + tag + ')'); };
    const sec = v => Math.round(v / 100) / 10 + ' s', ms = v => Math.round(v) + ' ms', raw = v => Math.round(v * 1000) / 1000;
    chk(lcp, 4000, 2500, 'lcp_poor', 'lcp_ni', sec);
    chk(m.f_inp, 500, 200, 'inp_poor', 'inp_ni', ms);
    chk(cls, 0.25, 0.1, 'cls_poor', 'cls_ni', raw);
    chk(ttfb, 1800, 800, 'ttfb_poor', 'ttfb_ni', ms);
    chk(fcp, 3000, 1800, 'fcp_poor', 'fcp_ni', sec);
    chk(m.si, 5800, 3400, 'si_poor', 'si_ni', sec);
    if (m.score !== '') { if (m.score < 50) add('perf_poor', u, 'Score ' + m.score + ' (' + s + ')'); else if (m.score < 90) add('perf_ni', u, 'Score ' + m.score + ' (' + s + ')'); }
    if (!cfg.checkResources) {
      if (m.cssBytes > cfg.pageCssKB * 1024) add('heavy_css', u, kb_(m.cssBytes) + ' KB CSS (PageSpeed)');
      if (m.jsBytes > cfg.pageJsKB * 1024) add('heavy_js', u, kb_(m.jsBytes) + ' KB JS (PageSpeed)');
    }
    const f = (v, fn) => v === '' || v == null ? '' : fn(v);
    psiRows.push([u, s, m.score, f(m.lcp, sec), f(m.f_lcp, sec), f(m.f_inp, ms), f(m.cls, raw), f(m.f_cls, raw), f(m.fcp, sec), f(ttfb, ms), f(m.si, sec), f(m.tbt, ms), m.f_cat ? m.f_cat + ' (' + m.f_origin + ')' : 'No field data', kb_(m.weight), kb_(m.jsBytes), kb_(m.cssBytes), m.opps || '']);
  });

  /* ---------- AI crawlers + AI discoverability score ---------- */
  const aiRows = readRows_(SH._ai, false);
  const aiOnly = aiRows.filter(r => ['Googlebot', 'Bingbot', 'Applebot'].indexOf(r[0]) < 0);
  const robotsUrl = st.origin + '/robots.txt';
  aiRows.forEach(r => {
    if (r[3] === 'Blocked') add('ai_bot_blocked', robotsUrl, r[0] + ' (' + r[1] + ', ' + r[2] + ')');
    else if (r[5] === 'Refused' || r[5] === 'Challenge / bot protection' || r[5] === 'Failed') add('ai_bot_denied', start, r[0] + ': HTTP ' + r[4] + ' ' + r[5]);
    if (r[6] !== '' && Number(r[6]) > Math.max(3000, Number(r[7]) * 3)) add('ai_bot_slow', start, r[0] + ': ' + r[6] + ' ms vs ' + r[7] + ' ms normally');
  });
  const aiAllowed = aiOnly.filter(r => r[3] === 'Allowed').length, aiBlocked = aiOnly.filter(r => r[3] === 'Blocked').length;
  const contradict = aiOnly.filter(r => r[3] === 'Allowed' && (r[5] === 'Refused' || r[5] === 'Challenge / bot protection')).map(r => r[0]);
  if ((aiAllowed && aiBlocked) || contradict.length) add('ai_policy_inconsistent', robotsUrl, (aiBlocked ? aiBlocked + ' AI bots blocked, ' + aiAllowed + ' allowed in robots.txt. ' : '') + (contradict.length ? 'Allowed in robots.txt but refused by server: ' + contradict.join(', ') : ''));
  const ai = { parts: [] };
  const part = (name, got, max, note) => { ai.parts.push([name, Math.round(got * 10) / 10, max, note]); };
  if (aiRows.length) {
    const searchBots = aiOnly.filter(r => /search|user|answers/i.test(r[2]));
    part('AI search bots allowed in robots.txt', searchBots.length ? 25 * searchBots.filter(r => r[3] === 'Allowed').length / searchBots.length : 25, 25, searchBots.filter(r => r[3] === 'Blocked').map(r => r[0]).join(', ') || 'All allowed');
    const tested = aiOnly.filter(r => r[5] && r[5] !== 'robots.txt token only' && r[3] === 'Allowed');
    part('Server responds to AI bots', tested.length ? 15 * tested.filter(r => r[5] === 'OK').length / tested.length : 15, 15, tested.filter(r => r[5] !== 'OK').map(r => r[0] + ' ' + r[5]).join(', ') || 'OK');
  } else { part('AI bot access (not tested)', 0, 40, 'Turn on "Test AI crawler access"'); }
  const visible = indexable.filter(p => !p.spaShell && !(p.rendered && p.rendWords > 100 && p.rawWords < p.rendWords * 0.5) && (p.rawWords || p.words) >= 100).length;
  part('Content visible without JavaScript', indexable.length ? 20 * visible / indexable.length : 0, 20, visible + ' of ' + indexable.length + ' indexable pages');
  const withSchema = indexable.filter(p => (p.schemaTypes || []).length).length;
  const homeP = byUrl[start];
  part('Structured data coverage', (indexable.length ? 10 * withSchema / indexable.length : 0) + (homeP && hasType(homeP, ORG_TYPES_.concat(LOCAL_BUSINESS_TYPES_)) ? 5 : 0), 15, withSchema + ' pages with schema; homepage Organization: ' + (homeP && hasType(homeP, ORG_TYPES_.concat(LOCAL_BUSINESS_TYPES_)) ? 'yes' : 'no'));
  const goodMeta = indexable.filter(p => p.title && p.desc).length;
  part('Titles + meta descriptions', indexable.length ? 10 * goodMeta / indexable.length : 0, 10, goodMeta + ' of ' + indexable.length);
  part('XML sitemap', sitemapsInfo.some(s => s.status === 200) ? 5 : 0, 5, sitemapsInfo.length ? sitemapsInfo.length + ' sitemap(s)' : 'Not found');
  const llms = checks.find(c => c.check === 'llms.txt');
  part('llms.txt', llms && llms.status === 'OK' ? 5 : 0, 5, llms ? llms.result : 'Not checked');
  const aiMax = ai.parts.reduce((s, x) => s + x[2], 0);
  ai.score = Math.round(ai.parts.reduce((s, x) => s + x[1], 0) / aiMax * 100);

  /* ---------- custom rules ---------- */
  const pageRows = buildPageRows_(pages, content);
  const header = PAGE_COLS_;
  const customRules = readRows_(SH.customRules, true).filter(r => r[0] && /^(y|yes|true)$/i.test(String(r[6])));
  const customDefs = {};
  customRules.forEach(r => {
    const id = 'custom:' + String(r[0]).slice(0, 60);
    const sev = /^(Error|Warning|Notice)$/i.test(r[1]) ? String(r[1]).charAt(0).toUpperCase() + String(r[1]).slice(1).toLowerCase() : 'Warning';
    customDefs[id] = { id: id, cat: 'Custom', sev: sev, name: String(r[0]), fix: 'Custom rule: ' + r[2] + ' ' + r[3] + ' ' + r[4] };
    const col = header.indexOf(String(r[2]).trim());
    if (col < 0) { st.notes.push('Custom rule "' + r[0] + '": unknown field "' + r[2] + '"'); return; }
    let urlRe = null;
    try { urlRe = r[5] ? new RegExp(r[5], 'i') : null; } catch (e) { urlRe = null; }
    pageRows.forEach(row => {
      if (row[1] !== 200) return;
      if (urlRe && !urlRe.test(row[0])) return;
      if (evalRule_(row[col], String(r[3]).toLowerCase(), r[4])) add(id, row[0], r[2] + ' = ' + String(row[col]).slice(0, 100));
    });
  });

  /* ---------- finalize issues: rules, severity, dedupe ---------- */
  const defs = Object.assign({}, ISSUE_BY_ID_, customDefs);
  const final = [];
  const seenIss = {};
  issues.forEach(x => {
    const d = defs[x[0]];
    if (!d) return;
    const rule = rules[x[0]] || { sev: d.sev, on: true };
    if (!rule.on) return;
    const k = x[0] + '|' + x[1] + '|' + x[2];
    if (seenIss[k]) return;
    seenIss[k] = 1;
    final.push({ id: x[0], url: x[1], detail: x[2], sev: rule.sev, cat: d.cat, name: d.name, fix: d.fix });
  });
  final.sort((a, b) => (SEV_RANK_[a.sev] - SEV_RANK_[b.sev]) || a.cat.localeCompare(b.cat) || a.name.localeCompare(b.name) || a.url.localeCompare(b.url));

  /* ---------- history + changes ---------- */
  const prevIssues = {};
  readRows_(SH._prevIssues, false).forEach(r => prevIssues[r[0] + '|' + r[1]] = r);
  const prevPages = {};
  readRows_(SH._prevPages, false).forEach(r => prevPages[r[0]] = r);
  const hasPrev = Object.keys(prevPages).length > 0;
  const changes = [];
  const curKeys = {};
  final.forEach(f => curKeys[f.id + '|' + f.url] = f);
  if (hasPrev) {
    htmlOk.forEach(p => {
      const pp = prevPages[p.u];
      if (!pp) { changes.push(['New page', '', p.u, '', p.st]); return; }
      if (pp[1] && p.hash && pp[1] !== p.hash) { changes.push(['Content changed', '', p.u, pp[5] + ' words', p.words + ' words']); if (rules.content_changed.on) final.push({ id: 'content_changed', url: p.u, detail: (p.words - pp[5]) + ' words difference', sev: rules.content_changed.sev, cat: 'Content', name: ISSUE_BY_ID_.content_changed.name, fix: ISSUE_BY_ID_.content_changed.fix }); }
      if (String(pp[2]) !== (p.title || '')) changes.push(['Title changed', '', p.u, pp[2], p.title]);
      if (String(pp[4]) !== (p.desc || '')) changes.push(['Description changed', '', p.u, pp[4], p.desc]);
    });
    pages.forEach(p => { const pp = prevPages[p.u]; if (pp && String(pp[3]) !== String(p.st)) changes.push(['Status changed', '', p.u, pp[3], p.st]); });
    Object.keys(prevPages).forEach(u => { if (!byUrl[u]) changes.push(['Page not found in this crawl', '', u, prevPages[u][3], '']); });
    Object.keys(curKeys).forEach(k => { if (!prevIssues[k]) { const f = curKeys[k]; changes.push(['New issue', f.name + ' (' + f.sev + ')', f.url, '', f.detail]); } });
    Object.keys(prevIssues).forEach(k => { if (!curKeys[k]) { const r = prevIssues[k]; changes.push(['Resolved issue', (ISSUE_BY_ID_[r[0]] || { name: r[0] }).name, r[1], r[2], '']); } });
  }

  /* ---------- health score ---------- */
  const crawledUrls = pages.length;
  const errUrls = {}, warnUrls = {};
  final.forEach(f => { if (byUrl[f.url]) { if (f.sev === 'Error') errUrls[f.url] = 1; else if (f.sev === 'Warning') warnUrls[f.url] = 1; } });
  const nErrPages = Object.keys(errUrls).length;
  st.health = crawledUrls ? Math.round((crawledUrls - nErrPages) / crawledUrls * 100) : 0;
  st.aiScore = ai.score;
  const sevCount = { Error: 0, Warning: 0, Notice: 0 };
  final.forEach(f => sevCount[f.sev]++);
  const seo = computeSeoScore_(pages, final, byUrl);
  st.seoScore = seo.score;

  /* ---------- per-page issue counts for Pages sheet ---------- */
  const perPage = {};
  final.forEach(f => { const o = perPage[f.url] = perPage[f.url] || { Error: 0, Warning: 0, Notice: 0, names: [] }; o[f.sev]++; if (o.names.indexOf(f.name) < 0) o.names.push(f.name); });
  pageRows.forEach(row => { const o = perPage[row[0]] || { Error: 0, Warning: 0, Notice: 0, names: [] }; row.push(o.Error, o.Warning, o.Notice, o.names.join('; ')); });

  /* ======================= WRITE REPORTS ======================= */
  const prevCounts = {};
  readRows_(SH._prevIssues, false).forEach(r => prevCounts[r[0]] = (prevCounts[r[0]] || 0) + 1);
  writeIssueSheets_(final, defs, rules, hasPrev ? prevCounts : null);
  writeTable_(SH.pages, PAGE_COLS_.concat(['Errors', 'Warnings', 'Notices', 'Issues']), pageRows, { widths: [380] });
  writeTable_(SH.links, ['Source page', 'Link target', 'Type', 'Anchor text', 'Rel', 'Target status', 'Redirects to (final status)', 'Problem'], linkRows, { widths: [320, 360, 70, 220, 90, 80, 300, 160] });
  writeRedirects_(pages, urlStatus);
  writeTable_(SH.indexability, ['URL', 'Status', 'Indexable', 'Reason', 'Canonical', 'Meta robots', 'X-Robots-Tag', 'robots.txt', 'In sitemap', 'Click depth', 'Inlinks'],
    pages.map(p => [p.u, p.st, p.indexable ? 'Yes' : 'No', p.reason, (p.canon || [])[0] || '', p.robots || '', p.xr || '', p.blocked ? 'Blocked' : 'Allowed', p.inSitemap ? 'Yes' : 'No', p.depth, p.inlinks]), { widths: [380, 60, 80, 160, 340] });
  writeTable_(SH.content, ['URL', 'Words', 'Main content words', 'Text/HTML %', 'Placeholder text', 'Near-duplicate of', 'Framework', 'JS rendered', 'Raw HTML words', 'Rendered words', 'Visible without JS', 'Changed since last crawl'],
    htmlOk.map(p => [p.u, p.words, p.mainWords, p.ratio, p.placeholder || '', nearOf[p.u] || '', p.fw || '', p.rendered ? 'Yes' : (p.renderError ? 'Failed' : 'No'), p.rawWords, p.rendered ? p.rendWords : '', p.spaShell || (p.rendered && p.rendWords > 100 && p.rawWords < p.rendWords * 0.5) ? 'No' : 'Yes', hasPrev && prevPages[p.u] && prevPages[p.u][1] !== p.hash ? 'Yes' : '']), { widths: [380] });
  writeTable_(SH.duplicates, ['Duplicate type', 'Shared value', 'Pages', 'URLs'], dupRows, { widths: [180, 380, 60, 520] });
  writeTable_(SH.social, ['URL', 'og:title', 'og:description', 'og:image', 'og:image status', 'og:url', 'og:type', 'twitter:card', 'twitter:title', 'twitter:image'],
    htmlOk.map(p => { const o = p.og || {}, t = p.tw || {}; const oi = o.image ? resolveUrl_(p.u, o.image) : ''; const rs = oi ? resStatus[oi] : null; return [p.u, o.title || '', o.description || '', o.image || '', rs ? rs.code : '', o.url || '', o.type || '', t.card || '', t.title || '', t.image || t['image:src'] || '']; }), { widths: [340, 220, 260, 260] });
  writeTable_(SH.images, ['Page', 'Image URL', 'Alt text', 'Alt status', 'HTTP status', 'Size KB', 'Format', 'Real size (px)', 'Declared size', 'loading', 'Problems'], imgRows, { widths: [300, 360, 200] });
  writeTable_(SH.resources, ['File URL', 'Type', 'HTTP status', 'Size KB', 'Content type', 'Used on pages', 'Problem'],
    Object.keys(resUse).map(u => { const rs = resStatus[u] || {}; const n = Object.keys(resUse[u].pages).length; const big = rs.size && ((resUse[u].type === 'CSS' && rs.size > cfg.cssKB * 1024) || (resUse[u].type === 'JS' && rs.size > cfg.jsKB * 1024) || (/Image|og/.test(resUse[u].type) && rs.size > cfg.imgKB * 1024)); return [u, resUse[u].type, rs.code === undefined ? 'not checked' : rs.code, kb_(rs.size), rs.ct || '', n, isErr_(rs.code) ? 'Broken' : big ? 'Large' : '']; })
      .sort((a, b) => (b[6] ? 1 : 0) - (a[6] ? 1 : 0) || b[5] - a[5]), { widths: [420, 70, 80, 70, 140, 90, 80] });
  writeTable_(SH.schema, ['Page', 'Format', 'Type', 'Status', 'Messages'], schemaRows, { widths: [340, 90, 200, 120, 600] });
  writeTable_(SH.hreflang, ['Page', 'hreflang', 'Alternate URL', 'Alternate status', 'Return link', 'Problems'], hreflangRows, { widths: [340, 80, 340, 90, 80, 300] });
  writeTable_(SH.performance, ['URL', 'Strategy', 'Performance score', 'LCP (lab)', 'LCP (field p75)', 'INP (field p75)', 'CLS (lab)', 'CLS (field p75)', 'FCP', 'TTFB', 'Speed Index', 'Total Blocking Time', 'Field data (CrUX)', 'Page weight KB', 'JS KB', 'CSS KB', 'Top opportunities'],
    psiRows.length ? psiRows : [[cfg.psiKey ? 'No PageSpeed results' : 'Add a free PageSpeed Insights API key in Settings to measure Core Web Vitals', '', '']], { widths: [340] });
  writeAiSheet_(aiRows, ai);
  writeTable_(SH.site, ['Check', 'Result', 'Status', 'Details'], checks.map(c => [c.check, c.result, c.status, c.details]), { widths: [260, 420, 70, 420] });
  writeTable_(SH.sitemaps, ['Sitemap', 'Found via', 'HTTP status', 'Type', 'URLs listed', 'Valid XML', 'Problem'], sitemapsInfo.map(s => [s.url, s.source, s.status, s.type, s.count, s.valid, s.error]), { widths: [380, 120, 80, 80, 80, 70, 300] });
  writeStructure_(pages, indexable, perPage);
  writeOpportunities_(indexable, content, links);
  writeTable_(SH.changes, ['Change', 'Issue', 'URL', 'Before', 'Now'], hasPrev ? changes : [['First crawl — changes will be shown after the next audit', '', '', '', '']], { widths: [170, 300, 380, 220, 220] });

  // history
  const hs = ensureSheet_(SH.history);
  if (hs.getLastRow() === 0) {
    hs.getRange(1, 1, 1, 10).setValues([['Date', 'Start URL', 'URLs crawled', 'Indexable', 'Health score', 'AI score', 'Errors', 'Warnings', 'Notices', 'Pages with errors']]).setFontWeight('bold').setBackground('#1a73e8').setFontColor('#ffffff');
    hs.setFrozenRows(1);
  }
  if (!hs.getRange(1, 11).getValue()) hs.getRange(1, 11).setValue('SEO score').setFontWeight('bold').setBackground('#1a73e8').setFontColor('#ffffff');
  hs.appendRow([st.runId, start, crawledUrls, indexable.length, st.health, ai.score, sevCount.Error, sevCount.Warning, sevCount.Notice, nErrPages, seo.score]);

  const dash = buildDashData_(st, cfg, { pages: pages, indexable: indexable, htmlOk: htmlOk, final: final, sevCount: sevCount, nErrPages: nErrPages, ai: ai, seo: seo, psiRaw: psiRaw, hasPrev: hasPrev, prevIssues: prevIssues, curKeys: curKeys, byUrl: byUrl, sitemapsInfo: sitemapsInfo });
  siteSet_('dash', dash);
  writeDashboard_(dash);

  // save this crawl for the next comparison
  writeTable_(SH._prevIssues, ['id', 'url', 'detail'], final.filter(f => f.id !== 'content_changed').map(f => [f.id, f.url, f.detail]));
  ensureSheet_(SH._prevIssues).deleteRow(1);
  writeTable_(SH._prevPages, ['url', 'hash', 'title', 'status', 'description', 'words'], htmlOk.map(p => [p.u, p.hash, p.title || '', p.st, p.desc || '', p.words]).concat(pages.filter(p => !(p.st === 200 && p.html)).map(p => [p.u, '', '', p.st, '', ''])));
  ensureSheet_(SH._prevPages).deleteRow(1);
  siteSet_('lastRun', { runId: st.runId, health: st.health, ai: ai.score, errors: sevCount.Error });
  return true;
}

/* ---------------------------------------------------- Pages columns --- */

const PAGE_COLS_ = ['URL', 'Status', 'Indexable', 'Indexability', 'Content type', 'Response ms', 'Click depth', 'Found on', 'Inlinks', 'Followed inlinks', 'Internal outlinks', 'External outlinks',
  'Title', 'Title length', 'Meta description', 'Description length', 'H1', 'H1 count', 'H2 count', 'H3 count', 'Words', 'Main content words', 'Text/HTML %', 'HTML KB',
  'Canonical', 'Meta robots', 'X-Robots-Tag', 'Lang', 'Hreflang count', 'In sitemap', 'Schema types', 'og:title', 'og:image', 'twitter:card',
  'Images', 'Mixed content files', 'Framework', 'JS rendered', 'Raw HTML words', 'Rendered words', 'Redirect to', 'Redirect hops', 'Final URL', 'Final status', 'Crawled at'];

function buildPageRows_(pages) {
  return pages.map(p => [
    p.u, p.st === '' ? 'Blocked' : p.st, p.indexable ? 'Yes' : 'No', p.reason, String(p.ct || '').split(';')[0], p.ms, p.depth, p.f, p.inlinks, p.inDofollow, p.intOut || '', p.extOut || '',
    p.title || '', p.title ? p.title.length : '', p.desc || '', p.desc ? p.desc.length : '', (p.h1 || [])[0] || '', p.h1Count || (p.html ? 0 : ''), p.hCounts ? p.hCounts[1] : '', p.hCounts ? p.hCounts[2] : '',
    p.words != null ? p.words : '', p.mainWords != null ? p.mainWords : '', p.ratio != null ? p.ratio : '', p.bytes ? kb_(p.bytes) : '',
    (p.canon || []).join(' | '), p.robots || '', p.xr || '', p.lang || '', (p.hreflang || []).length || '', p.inSitemap ? 'Yes' : 'No', (p.schemaTypes || []).join(', '),
    p.og ? p.og.title || '' : '', p.og ? p.og.image || '' : '', p.tw ? p.tw.card || '' : '',
    p.imgCount != null ? p.imgCount : '', p.mixedCount || '', p.fw || '', p.rendered ? 'Yes' : (p.renderError ? 'Failed' : 'No'), p.rawWords != null ? p.rawWords : '', p.rendered ? p.rendWords : '',
    p.loc || '', p.hopCount || '', p.finalUrl || '', p.finalSt || '', p.t ? new Date(p.t) : ''
  ]);
}

function evalRule_(v, op, target) {
  const s = String(v === null || v === undefined ? '' : v), t = String(target === null || target === undefined ? '' : target);
  const n = Number(v), tn = Number(target);
  switch (op) {
    case 'equals': return s.toLowerCase() === t.toLowerCase();
    case 'not equals': return s.toLowerCase() !== t.toLowerCase();
    case 'contains': return s.toLowerCase().indexOf(t.toLowerCase()) >= 0;
    case 'not contains': return s.toLowerCase().indexOf(t.toLowerCase()) < 0;
    case 'starts with': return s.toLowerCase().indexOf(t.toLowerCase()) === 0;
    case 'ends with': return s.toLowerCase().slice(-t.length) === t.toLowerCase();
    case 'greater than': return s !== '' && !isNaN(n) && n > tn;
    case 'less than': return s !== '' && !isNaN(n) && n < tn;
    case 'matches regex': try { return new RegExp(t, 'i').test(s); } catch (e) { return false; }
    case 'not matches regex': try { return !new RegExp(t, 'i').test(s); } catch (e) { return false; }
    case 'is empty': return s === '';
    case 'is not empty': return s !== '';
  }
  return false;
}

/* ------------------------------------------------------ report writers --- */

function writeIssueSheets_(final, defs, rules, prevCounts) {
  const summary = {};
  final.forEach(f => { const s = summary[f.id] = summary[f.id] || { f: f, urls: {} }; s.urls[f.url] = 1; });
  const rows = Object.keys(summary).map(id => {
    const s = summary[id], n = Object.keys(s.urls).length;
    const ch = prevCounts ? n - (prevCounts[id] || 0) : '';
    return [s.f.name, s.f.cat, s.f.sev, n, prevCounts ? (ch > 0 ? '+' + ch : ch) : '', s.f.fix, id];
  }).sort((a, b) => (SEV_RANK_[a[2]] - SEV_RANK_[b[2]]) || b[3] - a[3]);
  const sh = writeTable_(SH.summary, ['Issue', 'Category', 'Severity', 'URLs affected', 'Change vs last crawl', 'How to fix', 'Issue ID'], rows, { widths: [340, 140, 80, 90, 100, 520, 160] });
  colorSeverity_(sh, 3, rows.length);
  const det = final.slice(0, 60000).map(f => [f.sev, f.cat, f.name, f.url, f.detail, f.id]);
  const sh2 = writeTable_(SH.issues, ['Severity', 'Category', 'Issue', 'URL', 'Details', 'Issue ID'], det, { widths: [80, 130, 300, 380, 420, 150] });
  colorSeverity_(sh2, 1, det.length);
}

function colorSeverity_(sh, col, n) {
  if (!n) return;
  const rng = sh.getRange(2, col, n, 1);
  const rules = [['Error', '#f4c7c3'], ['Warning', '#fce8b2'], ['Notice', '#d2e3fc']].map(x =>
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(x[0]).setBackground(x[1]).setRanges([rng]).build());
  sh.setConditionalFormatRules(rules);
}

function writeRedirects_(pages, urlStatus) {
  const rows = pages.filter(p => is3xx_(p.st)).map(p => ['Internal page', p.u, p.st, p.loc || '', p.hopCount, (p.hops || []).join('  →  '), p.finalUrl || '', p.finalSt, p.loop ? 'Yes' : '', p.inlinks]);
  Object.keys(urlStatus).forEach(u => { const s = urlStatus[u]; if (is3xx_(s.code)) rows.push([s.kind, u, s.code, s.location, s.hops, '', s.finalUrl, s.finalCode, s.finalCode === 'loop' ? 'Yes' : '', '']); });
  writeTable_(SH.redirects, ['Kind', 'URL', 'Status', 'Redirects to', 'Hops', 'Chain', 'Final URL', 'Final status', 'Loop', 'Internal inlinks'], rows, { widths: [130, 360, 60, 360, 50, 400, 360, 80, 50, 80] });
}

function writeAiSheet_(aiRows, ai) {
  const sh = writeTable_(SH.ai, ['Bot', 'Company', 'Purpose', 'robots.txt (homepage)', 'HTTP status with bot user agent', 'Verdict', 'Response ms', 'Normal response ms'], aiRows.length ? aiRows : [['AI bot test turned off in Settings']], { widths: [150, 110, 260, 150, 170, 190, 100, 130] });
  const r0 = sh.getLastRow() + 2;
  const block = [['AI discoverability score', ai.score + ' / 100', '', '']].concat([['Component', 'Points', 'Max', 'Notes']]).concat(ai.parts);
  sh.getRange(r0, 1, block.length, 4).setValues(block.map(r => r.map(safeCell_)));
  sh.getRange(r0, 1, 2, 4).setFontWeight('bold');
  sh.getRange(r0 + block.length + 1, 1).setValue('Note: live tests send the bot user agent from Google servers. Sites that verify bots by IP may block these requests even if the real bot is allowed, so treat "Refused/Challenge" as "check your firewall/CDN rules".');
}

function writeStructure_(pages, indexable, perPage) {
  const g = {};
  pages.forEach(p => {
    const f = folderOf_(p.u);
    const o = g[f] = g[f] || { n: 0, idx: 0, depth: [], inl: [], words: [], err: 0 };
    o.n++; if (p.indexable) o.idx++;
    if (p.depth !== '') o.depth.push(p.depth);
    o.inl.push(p.inlinks || 0);
    if (p.words != null) o.words.push(p.words);
    if (perPage[p.u] && perPage[p.u].Error) o.err++;
  });
  const avg = a => a.length ? Math.round(a.reduce((s, x) => s + x, 0) / a.length * 10) / 10 : '';
  const rows = Object.keys(g).sort((a, b) => g[b].n - g[a].n).map(f => [f, g[f].n, g[f].idx, avg(g[f].depth), avg(g[f].inl), avg(g[f].words), g[f].err]);
  const sh = writeTable_(SH.structure, ['Folder', 'URLs', 'Indexable', 'Avg click depth', 'Avg inlinks', 'Avg words', 'URLs with errors'], rows, { widths: [300, 70, 80, 110, 90, 90, 110] });
  const dd = {};
  pages.forEach(p => { const k = p.depth === '' ? 'Not linked from start' : p.depth; dd[k] = (dd[k] || 0) + 1; });
  const depthRows = Object.keys(dd).sort((a, b) => (isNaN(a) ? 999 : a) - (isNaN(b) ? 999 : b)).map(k => ['Click depth ' + k, dd[k]]);
  const inl = indexable.map(p => p.inDofollow);
  const top = indexable.slice().sort((a, b) => b.inlinks - a.inlinks).slice(0, 10).map(p => [p.u, p.inlinks]);
  const block = [['Depth distribution', 'URLs']].concat(depthRows).concat([['', ''], ['Internal link distribution (indexable pages)', ''], ['Median followed inlinks', median_(inl)], ['Pages with 0 followed inlinks', inl.filter(x => x === 0).length], ['Pages with 1 followed inlink', inl.filter(x => x === 1).length], ['Pages with 10+ followed inlinks', inl.filter(x => x >= 10).length], ['', ''], ['Most linked pages', 'Inlinks']]).concat(top);
  const r0 = sh.getLastRow() + 3;
  sh.getRange(r0, 1, block.length, 2).setValues(block.map(r => r.map(safeCell_)));
  sh.getRange(r0, 1, 1, 2).setFontWeight('bold');
}

function writeOpportunities_(indexable, content, links) {
  const linked = {};
  links.forEach(r => { linked[r[0] + '|' + r[1]] = 1; });
  const targets = indexable.map(p => {
    let kw = ((p.h1 || [])[0] || p.title || '').split(/\s[|–—:-]\s|\s\|\s/)[0].toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
    const n = kw.split(' ').length;
    return { u: p.u, kw: n >= 2 && n <= 6 && kw.length >= 8 ? kw : '' };
  }).filter(t => t.kw);
  const sources = indexable.slice(0, 500).map(p => ({ u: p.u, text: (content[p.u] || {}).text || '' })).filter(s => s.text);
  const rows = [];
  for (let i = 0; i < targets.length && rows.length < 1000; i++) {
    if (timeLeft_() < 60000) break;
    const t = targets[i];
    for (let j = 0; j < sources.length && rows.length < 1000; j++) {
      const s = sources[j];
      if (s.u === t.u || linked[s.u + '|' + t.u]) continue;
      const k = s.text.indexOf(t.kw);
      if (k < 0) continue;
      rows.push([t.u, t.kw, s.u, '…' + s.text.slice(Math.max(0, k - 60), k + t.kw.length + 60) + '…']);
    }
  }
  writeTable_(SH.opportunities, ['Page to link to', 'Keyword (from its H1/title)', 'Page that mentions it but does not link', 'Context'], rows, { widths: [340, 220, 340, 520] });
}

/**
 * SEO score (0-100): every crawled URL starts at 100 and loses points per distinct issue type
 * (Error 15, Warning 4, Notice 0.5). Site score = average page score minus site-wide problems
 * (robots.txt, sitemap, HTTPS…: Error 5, Warning 2). Category score = % of URLs with no Error or
 * Warning in that category (Notices excluded).
 */
const SEO_WEIGHTS_ = { Error: 15, Warning: 4, Notice: 0.5 };
function computeSeoScore_(pages, final, byUrl) {
  const perPage = {}, site = {}, catErr = {}, catWarn = {};
  final.forEach(f => {
    if (byUrl[f.url]) {
      (perPage[f.url] = perPage[f.url] || {})[f.id] = f.sev;
      if (f.sev === 'Error') (catErr[f.cat] = catErr[f.cat] || {})[f.url] = 1;
      else if (f.sev === 'Warning') (catWarn[f.cat] = catWarn[f.cat] || {})[f.url] = 1;
    } else site[f.id] = f.sev;
  });
  const n = pages.length || 1;
  let total = 0;
  pages.forEach(p => {
    const ids = perPage[p.u] || {};
    let s = 100;
    Object.keys(ids).forEach(id => s -= SEO_WEIGHTS_[ids[id]] || 0);
    total += Math.max(0, s);
  });
  let sitePenalty = 0;
  Object.keys(site).forEach(id => sitePenalty += site[id] === 'Error' ? 5 : site[id] === 'Warning' ? 2 : 0);
  const score = Math.max(0, Math.min(100, Math.round(total / n - Math.min(sitePenalty, 30))));
  const grade = score >= 90 ? 'A' : score >= 80 ? 'B' : score >= 70 ? 'C' : score >= 50 ? 'D' : 'F';
  const catsSeen = {};
  final.forEach(f => catsSeen[f.cat] = 1);
  ['Technical', 'On-page', 'Content', 'Internal links', 'External links', 'Images', 'Schema', 'International', 'Performance', 'Social', 'AI discoverability'].forEach(c => catsSeen[c] = 1);
  const cats = Object.keys(catsSeen).map(c => {
    const bad = {};
    Object.keys(catErr[c] || {}).forEach(u => bad[u] = 1);
    Object.keys(catWarn[c] || {}).forEach(u => bad[u] = 1);
    return [c, Math.round((n - Object.keys(bad).length) / n * 100), Object.keys(catErr[c] || {}).length, Object.keys(catWarn[c] || {}).length];
  }).sort((a, b) => a[1] - b[1]);
  return { score: score, grade: grade, cats: cats };
}


/* ========================================================= URL details === */

function setupDetails_() {
  const sh = ensureSheet_(SH.details);
  if (sh.getRange('A1').getValue()) return;
  sh.getRange('A1:B1').setValues([['URL to inspect →', 'https://example.com/']]).setFontWeight('bold');
  sh.getRange('B1').setBackground('#fff8e1');
  sh.getRange('A2').setValue('Type a URL in B1, then SEO Audit > Inspect URL. Crawled URLs show stored data; other URLs are fetched live.').setFontColor('#5f6368');
  sh.setColumnWidth(1, 260); sh.setColumnWidth(2, 520); sh.setColumnWidth(3, 300);
}

function showUrlDetails() {
  setupDetails_();
  const sh = ss_().getSheetByName(SH.details);
  const cfg = readSettings_();
  const url = normalizeUrl_(String(sh.getRange('B1').getValue()).trim(), cfg);
  if (!url) { alert_('Enter a full URL (https://…) in cell B1 of the "URL Details" sheet.'); return; }
  if (sh.getLastRow() > 2) sh.getRange(3, 1, sh.getLastRow() - 2, Math.max(4, sh.getLastColumn())).clear();
  const out = [];
  const sec = t => { out.push(['', '', '', '']); out.push([t, '', '', '']); };
  const kv = (k, v, c, d) => out.push([k, v === undefined ? '' : v, c === undefined ? '' : c, d === undefined ? '' : d]);

  const pagesSheet = ss_().getSheetByName(SH.pages);
  let row = null, headers = null;
  if (pagesSheet && pagesSheet.getLastRow() > 1) {
    const vals = pagesSheet.getDataRange().getValues();
    headers = vals[0];
    row = vals.slice(1).find(r => r[0] === url) || null;
  }
  if (row) {
    sec('PAGE PROPERTIES (from last audit)');
    headers.forEach((h, i) => kv(h, row[i]));
    sec('ISSUES');
    readRows_(SH.issues, true).filter(r => r[3] === url).forEach(r => kv(r[2], r[4], r[0], r[1]));
    const links = readRows_(SH._links, false);
    const inl = links.filter(r => r[1] === url && r[0] !== url);
    sec('INCOMING INTERNAL LINKS (' + inl.length + ')');
    kv('Source page', 'Anchor text', 'Rel');
    inl.slice(0, 300).forEach(r => kv(r[0], r[3], r[4]));
    const outl = links.filter(r => r[0] === url);
    sec('OUTGOING LINKS (' + outl.length + ')');
    kv('Target', 'Anchor text', 'Internal/External', 'Rel');
    outl.slice(0, 400).forEach(r => kv(r[1], r[3], Number(r[2]) ? 'Internal' : 'External', r[4]));
    sec('IMAGES');
    readRows_(SH.images, true).filter(r => r[0] === url).slice(0, 200).forEach(r => kv(r[1], r[2] || '(no alt)', r[4] + ' ' + (r[5] ? r[5] + ' KB' : ''), r[10]));
    sec('STRUCTURED DATA');
    readRows_(SH.schema, true).filter(r => r[0] === url).forEach(r => kv(r[2], r[3], r[1], r[4]));
    sec('HREFLANG');
    readRows_(SH.hreflang, true).filter(r => r[0] === url).forEach(r => kv(r[1], r[2], r[3], r[5]));
  } else {
    const st = { host: hostOf_(url), startUrl: url };
    const fr = fetchFollow_(url, cfg);
    sec('LIVE CHECK (URL was not in the last crawl)');
    kv('Status', fr.hops[0].code || fr.hops[0].error);
    kv('Redirect chain', fr.hops.map(h => h.code + ' ' + h.url).join('  →  '));
    kv('Response ms', fr.hops[0].ms);
    if (fr.final.code === 200 && fr.final.resp && /html/i.test(fr.final.headers['content-type'] || '')) {
      let a = analyzeHtml_(fr.final.resp.getContentText(), fr.finalUrl);
      const raw = a;
      let rendered = false;
      if (needsRender_(a, cfg)) { try { a = analyzeHtml_(renderPage_(fr.finalUrl, cfg).html, fr.finalUrl); rendered = true; } catch (e) { kv('JS rendering', 'Failed: ' + e.message); } }
      kv('JS rendered', rendered ? 'Yes' : 'No'); kv('Framework', raw.framework.join(', '));
      kv('Title', a.title, a.title.length + ' chars'); kv('Meta description', a.desc, a.desc.length + ' chars');
      kv('H1', a.h1s.join(' | '), a.h1s.length + ' H1'); kv('Canonical', a.canonicals.join(' | '));
      kv('Meta robots', a.robotsMeta); kv('X-Robots-Tag', fr.final.headers['x-robots-tag'] || ''); kv('Lang', a.lang);
      kv('Words (raw HTML)', raw.words); kv('Words (analysed)', a.words); kv('Main content words', a.mainWords);
      kv('Text/HTML %', a.ratio); kv('Images', a.imgs.length, a.imgs.filter(i => !i.hasAlt).length + ' missing alt');
      kv('Links', a.links.length); kv('Schema types', a.schemaTypes.join(', ')); kv('Hreflang', a.hreflang.map(h => h[0]).join(', '));
      kv('og:title', a.og.title || ''); kv('og:image', a.og.image || ''); kv('twitter:card', a.tw.card || '');
      const rec = { u: fr.finalUrl, st: 200, html: true, ct: fr.final.headers['content-type'], ms: fr.hops[0].ms, xr: fr.final.headers['x-robots-tag'] || '', canon: a.canonicals, rendered: rendered,
        rawWords: raw.words, rendWords: a.words, rawTitle: raw.title, rawH1: raw.h1s[0] || '', rawCanon: raw.canonicals[0] || '', spaShell: raw.spaShell, rawLinks: raw.links.length,
        intOut: a.links.filter(l => isInternal_(l.url, st, cfg)).length, extOut: a.links.filter(l => !isInternal_(l.url, st, cfg)).length, linksTotal: a.links.length };
      sec('ISSUES (single-page checks)');
      pageLocalIssues_(rec, a, cfg).forEach(x => { const d = ISSUE_BY_ID_[x[0]]; kv(d.name, x[1], d.sev, d.cat); });
    }
  }
  if (out.length) sh.getRange(3, 1, out.length, 4).setValues(out.map(r => r.map(safeCell_)));
  out.forEach((r, i) => { if (/^[A-Z][A-Z ()0-9/-]+$/.test(r[0]) && !r[1]) sh.getRange(i + 3, 1, 1, 4).setFontWeight('bold').setBackground('#e8f0fe'); });
  ss_().setActiveSheet(sh);
}

/* ===================================================== renderer test === */

function testRenderer() {
  const cfg = readSettings_();
  const url = normalizeUrl_(cfg.startUrl, cfg);
  if (!url) { alert_('Enter a Start URL in Settings first.'); return; }
  const raw = fetchFollow_(url, cfg);
  const rawA = raw.final.resp ? analyzeHtml_(raw.final.resp.getContentText(), raw.finalUrl) : null;
  let msg = 'Raw HTML: ' + (rawA ? rawA.words + ' words, ' + rawA.links.length + ' links, framework: ' + (rawA.framework.join(', ') || 'none detected') + (rawA.spaShell ? ' (empty app shell)' : '') : 'could not fetch') + '\n';
  msg += 'Auto mode would render this page: ' + (rawA && needsRender_(rawA, Object.assign({}, cfg, { jsMode: 'auto' })) ? 'YES' : 'no') + '\n\n';
  try {
    const r = renderPage_(raw.finalUrl, cfg);
    const a = analyzeHtml_(r.html, raw.finalUrl);
    msg += 'Rendered with ' + cfg.renderProvider + ' in ' + r.ms + ' ms:\n' + a.words + ' words, ' + a.links.length + ' links\nTitle: ' + a.title + '\nH1: ' + (a.h1s[0] || '(none)');
  } catch (e) { msg += 'Renderer error: ' + e.message + '\n\nCheck the provider settings (account ID / token).'; }
  alert_(msg);
}

/* ============================================================ exports === */

function toCsv_(values) {
  return values.map(r => r.map(v => { const s = v instanceof Date ? v.toISOString() : String(v === null || v === undefined ? '' : v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\r\n');
}

function exportSheets_(names) {
  const it = DriveApp.getFoldersByName('SEO Audit Exports');
  const root = it.hasNext() ? it.next() : DriveApp.createFolder('SEO Audit Exports');
  const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HHmm');
  const folder = root.createFolder(hostOf_(readSettings_().startUrl) + ' ' + stamp);
  const made = [];
  names.forEach(n => {
    const s = ss_().getSheetByName(n);
    if (!s || s.getLastRow() < 1) return;
    folder.createFile(n + '.csv', toCsv_(s.getDataRange().getValues()), MimeType.CSV);
    made.push(n);
  });
  const html = HtmlService.createHtmlOutput('<p style="font-family:Arial">Exported ' + made.length + ' CSV file(s): ' + made.join(', ') + '</p><p style="font-family:Arial"><a target="_blank" href="' + folder.getUrl() + '">Open the folder in Google Drive</a></p>').setWidth(420).setHeight(160);
  SpreadsheetApp.getUi().showModalDialog(html, 'Export complete');
}
/** New spreadsheet: "All Issues" + one tab per issue type with its URLs, plus an .xlsx copy, in Drive. */
function exportIssuesByType() {
  const summ = readRows_(SH.summary, true).filter(r => r[0]);
  if (!summ.length) { alert_('Run an audit first: the "All Issues" sheet is empty.'); return; }
  const issues = readRows_(SH.issues, true);
  const byId = {};
  issues.forEach(r => (byId[r[5]] = byId[r[5]] || []).push(r.slice(0, 6)));
  const st = loadState_() || {};
  const host = hostOf_(st.startUrl || readSettings_().startUrl) || 'site';
  const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HHmm');
  const title = 'SEO issues by type - ' + host + ' - ' + stamp;
  const out = SpreadsheetApp.create(title);
  const main = out.getSheets()[0];
  main.setName('All Issues');
  const used = { 'all issues': 1 };
  const tabName = n => {
    let t = String(n).replace(/[\[\]:*?\/\\']/g, '-').slice(0, 31).trim(), base = t, i = 2;
    while (used[t.toLowerCase()]) t = base.slice(0, 27) + ' (' + (i++) + ')';
    used[t.toLowerCase()] = 1;
    return t;
  };
  const sevColor = { Error: '#ea4335', Warning: '#fbbc04', Notice: '#4285f4' };
  const sevFill = { Error: '#f4c7c3', Warning: '#fce8b2', Notice: '#d2e3fc' };
  const back = '=HYPERLINK("#gid=' + main.getSheetId() + '","← Back to All Issues")';
  const sumRows = [];
  summ.forEach(r => {
    const rows = byId[r[6]] || [];
    const sh = out.insertSheet(tabName(r[0]));
    sh.getRange(1, 1, 1, 5).setValues([['', '', r[0] + '  |  ' + r[2] + '  |  ' + r[3] + ' URLs', '', 'How to fix: ' + r[5]]]);
    sh.getRange(1, 1).setFormula(back);
    sh.getRange(1, 3).setFontWeight('bold');
    sh.getRange(1, 5).setFontStyle('italic').setFontColor('#5f6368');
    sh.getRange(2, 1, 1, 6).setValues([['Severity', 'Category', 'Issue', 'URL', 'Details', 'Issue ID']]).setFontWeight('bold').setBackground('#1a73e8').setFontColor('#ffffff');
    for (let i = 0; i < rows.length; i += 5000) { const part = rows.slice(i, i + 5000).map(x => x.map(safeCell_)); sh.getRange(3 + i, 1, part.length, 6).setValues(part); }
    sh.setFrozenRows(2);
    sh.getRange(2, 1, Math.max(2, rows.length + 1), 6).createFilter();
    [90, 130, 300, 420, 480, 170].forEach((w, i) => sh.setColumnWidth(i + 1, w));
    if (sh.getMaxColumns() > 6) sh.deleteColumns(7, sh.getMaxColumns() - 6);
    if (sh.getMaxRows() > rows.length + 3) sh.deleteRows(rows.length + 4, sh.getMaxRows() - rows.length - 3);
    if (sevColor[r[2]]) sh.setTabColor(sevColor[r[2]]);
    sumRows.push(r.slice(0, 7).concat([rows.length, '=HYPERLINK("#gid=' + sh.getSheetId() + '","Open →")']));
  });
  main.getRange(1, 1, 1, 9).setValues([['Issue', 'Category', 'Severity', 'URLs affected', 'Change vs last crawl', 'How to fix', 'Issue ID', 'Rows in tab', 'Open tab']]).setFontWeight('bold').setBackground('#1a73e8').setFontColor('#ffffff');
  main.getRange(2, 1, sumRows.length, 9).setValues(sumRows.map(x => x.map((v, i) => i === 8 ? v : safeCell_(v))));
  sumRows.forEach((x, i) => { if (sevFill[x[2]]) main.getRange(i + 2, 3).setBackground(sevFill[x[2]]); });
  main.setFrozenRows(1);
  main.getRange(1, 1, sumRows.length + 1, 9).createFilter();
  [340, 140, 80, 90, 110, 480, 160, 90, 80].forEach((w, i) => main.setColumnWidth(i + 1, w));
  SpreadsheetApp.flush();
  // folder + Excel copy
  const it = DriveApp.getFoldersByName('SEO Audit Exports');
  const folder = it.hasNext() ? it.next() : DriveApp.createFolder('SEO Audit Exports');
  const file = DriveApp.getFileById(out.getId());
  file.moveTo(folder);
  let xlsxUrl = '';
  try {
    const blob = UrlFetchApp.fetch('https://docs.google.com/spreadsheets/d/' + out.getId() + '/export?format=xlsx', { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } }).getBlob().setName(title + '.xlsx');
    xlsxUrl = folder.createFile(blob).getUrl();
  } catch (e) { xlsxUrl = ''; }
  const html = HtmlService.createHtmlOutput('<div style="font-family:Arial;font-size:14px"><p>Created ' + summ.length + ' issue tabs with ' + issues.length + ' rows.</p>' +
    '<p><a target="_blank" href="' + out.getUrl() + '">Open the Google Sheet</a></p>' +
    (xlsxUrl ? '<p><a target="_blank" href="' + xlsxUrl + '">Download the Excel (.xlsx) file</a></p>' : '<p>Excel copy could not be created; in the Google Sheet use File &gt; Download &gt; Microsoft Excel.</p>') +
    '<p style="color:#5f6368">Saved in Google Drive &gt; SEO Audit Exports.</p></div>').setWidth(440).setHeight(220);
  SpreadsheetApp.getUi().showModalDialog(html, 'Issues by type exported');
}

function exportIssuesCsv() { exportSheets_([SH.summary, SH.issues]); }
function exportPagesCsv() { exportSheets_([SH.pages]); }
function exportAllCsv() { exportSheets_([SH.summary, SH.issues, SH.pages, SH.links, SH.redirects, SH.indexability, SH.content, SH.duplicates, SH.social, SH.images, SH.resources, SH.schema, SH.hreflang, SH.performance, SH.ai, SH.site, SH.sitemaps, SH.structure, SH.opportunities, SH.log, SH.history, SH.changes]); }

/* =========================================================== schedule === */

function clearSchedule_() { ScriptApp.getProjectTriggers().forEach(t => { if (t.getHandlerFunction() === 'scheduledAudit') ScriptApp.deleteTrigger(t); }); }
function scheduleDaily() { clearSchedule_(); ScriptApp.newTrigger('scheduledAudit').timeBased().everyDays(1).atHour(2).create(); toast_('Audit scheduled every day around 2-3 AM. Results are emailed if an email is set in Settings.'); }
function scheduleWeekly() { clearSchedule_(); ScriptApp.newTrigger('scheduledAudit').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(2).create(); toast_('Audit scheduled every Monday around 2-3 AM.'); }
function scheduleOff() { clearSchedule_(); toast_('Scheduled audits turned off.'); }
function scheduledAudit() { startAudit({ scheduled: true }); }

function sendScheduledEmail_(st, cfg) {
  if (!cfg.alertEmail) return;
  const summary = readRows_(SH.summary, true).slice(0, 12);
  const changes = readRows_(SH.changes, true);
  const newIssues = changes.filter(r => r[0] === 'New issue').length, resolved = changes.filter(r => r[0] === 'Resolved issue').length;
  const rows = summary.map(r => '<tr><td>' + r[0] + '</td><td>' + r[2] + '</td><td align="right">' + r[3] + '</td><td align="right">' + r[4] + '</td></tr>').join('');
  const html = '<div style="font-family:Arial,sans-serif"><h2>SEO audit: ' + st.startUrl + '</h2>' +
    '<p><b>SEO score:</b> ' + st.seoScore + '/100 &nbsp; <b>Health score:</b> ' + st.health + '/100 &nbsp; <b>AI discoverability:</b> ' + st.aiScore + '/100 &nbsp; <b>Pages crawled:</b> ' + st.pagesCrawled + '</p>' +
    '<p><b>New issues:</b> ' + newIssues + ' &nbsp; <b>Resolved:</b> ' + resolved + '</p>' +
    '<table border="1" cellpadding="5" style="border-collapse:collapse"><tr><th>Issue</th><th>Severity</th><th>URLs</th><th>Change</th></tr>' + rows + '</table>' +
    '<p><a href="' + ss_().getUrl() + '">Open the full report</a></p></div>';
  MailApp.sendEmail({ to: cfg.alertEmail, subject: 'SEO audit ' + hostOf_(st.startUrl) + ': SEO score ' + st.seoScore + '/100, ' + newIssues + ' new issues', htmlBody: html });
}


/* ===================================================== VISUAL DASHBOARD === */

const DB_ = {
  bg: '#f1f3f4', card: '#ffffff', border: '#dadce0', text: '#202124', sub: '#5f6368', blue: '#1a73e8',
  green: '#34a853', lgreen: '#7cb342', yellow: '#f9ab00', orange: '#fa7b17', red: '#ea4335', grey: '#e8eaed', purple: '#a142f4',
  sev: { Error: '#ea4335', Warning: '#f9ab00', Notice: '#4285f4' },
  sevBg: { Error: '#fce8e6', Warning: '#fef7e0', Notice: '#e8f0fe' }
};
const DB_CARDS_ = [2, 7, 12];          // first column of the three card columns (4 columns wide each)
SH._dash = '_Dash';

function scoreColor_(v) { return v >= 90 ? '#1e8e3e' : v >= 80 ? '#34a853' : v >= 70 ? '#9aa000' : v >= 50 ? '#fa7b17' : '#ea4335'; }
function scoreLabel_(v) { return v >= 90 ? 'Excellent' : v >= 80 ? 'Good' : v >= 70 ? 'Fair' : v >= 50 ? 'Needs work' : 'Poor'; }

// Core Web Vitals: [key, label, good, poor, formatter]
const CWV_DEFS_ = [
  ['lcp', 'Largest Contentful Paint (LCP)', 2500, 4000, v => (Math.round(v / 100) / 10) + ' s'],
  ['inp', 'Interaction to Next Paint (INP)', 200, 500, v => Math.round(v) + ' ms'],
  ['cls', 'Cumulative Layout Shift (CLS)', 0.1, 0.25, v => Math.round(v * 1000) / 1000],
  ['fcp', 'First Contentful Paint (FCP)', 1800, 3000, v => (Math.round(v / 100) / 10) + ' s'],
  ['ttfb', 'Time to First Byte (TTFB)', 800, 1800, v => Math.round(v) + ' ms'],
  ['si', 'Speed Index', 3400, 5800, v => (Math.round(v / 100) / 10) + ' s'],
  ['tbt', 'Total Blocking Time', 200, 600, v => Math.round(v) + ' ms']
];
function cwvRating_(v, good, poor) { return v === '' || v == null ? '' : v <= good ? 'Great' : v <= poor ? 'Needs improvement' : 'Poor'; }
function ratingColor_(r) { return r === 'Great' ? DB_.green : r === 'Needs improvement' ? DB_.yellow : r === 'Poor' ? DB_.red : DB_.sub; }

// On-page analysis cards: [title, [[label, issueId], ...]]
const ONPAGE_CARDS_ = [
  ['Title tags', [['Missing', 'title_missing'], ['Empty', 'title_empty'], ['Too short', 'title_short'], ['Too long', 'title_long'], ['Multiple', 'title_multiple'], ['Duplicate', 'title_duplicate'], ['Same as H1', '#sameAsH1']]],
  ['Meta description', [['Missing', 'desc_missing'], ['Empty', 'desc_empty'], ['Too short', 'desc_short'], ['Too long', 'desc_long'], ['Multiple', 'desc_multiple'], ['Duplicate', 'desc_duplicate']]],
  ['Heading structure', [['Missing H1', 'h1_missing'], ['Multiple H1', 'h1_multiple'], ['Empty H1', 'h1_empty'], ['Duplicate H1', 'h1_duplicate'], ['Skipped levels', 'heading_skip'], ['First heading not H1', 'heading_order']]],
  ['Images', [['Broken', 'img_broken'], ['Missing alt', 'img_alt_missing'], ['Empty alt', 'img_alt_empty'], ['Large file', 'img_large'], ['No width/height', 'img_no_dims'], ['Not WebP/AVIF', 'img_legacy_format']]],
  ['Links', [['Broken internal links', 'link_broken'], ['Links to redirects', 'link_redirect'], ['Nofollow internal', 'link_nofollow_internal'], ['Empty anchor text', 'anchor_empty'], ['Orphan pages', 'orphan_page'], ['Broken external links', 'ext_broken']]],
  ['Content', [['Thin content', 'thin_content'], ['Empty pages', 'empty_page'], ['Duplicate content', 'duplicate_content'], ['Near-duplicates', 'near_duplicate'], ['Placeholder text', 'placeholder_content'], ['Depends on JavaScript', 'js_dependent']]],
  ['Crawl & indexing', [['4XX pages', 'broken_4xx'], ['5XX pages', 'broken_5xx'], ['Redirect chains', 'redirect_chain'], ['Noindex pages', 'noindex'], ['Missing canonical', 'canonical_missing'], ['Blocked by robots.txt', 'blocked_robots']]],
  ['Social tags', [['Open Graph missing', 'og_missing'], ['og:image missing', 'og_image_missing'], ['og:image broken', 'og_image_broken'], ['og:url ≠ canonical', 'og_url_mismatch'], ['Twitter card missing', 'twitter_missing'], ['Duplicate social text', 'social_duplicate']]],
  ['Structured data', [['No schema', 'schema_missing'], ['Invalid JSON-LD', 'schema_json_invalid'], ['Missing required', 'schema_missing_required'], ['Invalid values', 'schema_bad_value'], ['Duplicate schema', 'schema_duplicate'], ['Suggested schema', 'schema_coverage']]]
];

/* ---------------------------------------------------------- data ---- */

function buildDashData_(st, cfg, d) {
  const urlsBy = {}, sevOf = {}, nameOf = {}, catOf = {}, fixOf = {};
  d.final.forEach(f => { (urlsBy[f.id] = urlsBy[f.id] || {})[f.url] = 1; sevOf[f.id] = f.sev; nameOf[f.id] = f.name; catOf[f.id] = f.cat; fixOf[f.id] = f.fix; });
  const cnt = id => Object.keys(urlsBy[id] || {}).length;
  const counts = {};
  Object.keys(urlsBy).forEach(id => counts[id] = cnt(id));
  const errU = {}, warnU = {}, noteU = {};
  d.final.forEach(f => { if (d.byUrl[f.url]) (f.sev === 'Error' ? errU : f.sev === 'Warning' ? warnU : noteU)[f.url] = 1; });
  const split = { healthy: 0, critical: 0, warnings: 0, notices: 0 };
  d.pages.forEach(p => { if (errU[p.u]) split.critical++; else if (warnU[p.u]) split.warnings++; else if (noteU[p.u]) split.notices++; else split.healthy++; });
  const sameAsH1 = d.htmlOk.filter(p => p.indexable && p.title && p.h1 && p.h1[0] && p.title.trim().toLowerCase() === String(p.h1[0]).trim().toLowerCase()).length;
  const status = {};
  d.pages.forEach(p => { const k = p.st === '' ? 'Blocked' : p.st === 0 ? 'Failed' : String(p.st).charAt(0) + 'XX'; status[k] = (status[k] || 0) + 1; });
  const index = {};
  d.pages.forEach(p => { const k = /^HTTP 3/.test(p.reason) ? 'Redirect (3XX)' : /^HTTP [45]/.test(p.reason) ? 'Error (4XX/5XX)' : p.reason; index[k] = (index[k] || 0) + 1; });
  // Core Web Vitals: homepage + mobile preferred
  let cw = null;
  const ok = d.psiRaw.filter(x => x.m && !x.m.error).sort((a, b) => ((a.u === st.startUrl ? 0 : 1) - (b.u === st.startUrl ? 0 : 1)) || ((a.s === 'mobile' ? 0 : 1) - (b.s === 'mobile' ? 0 : 1)));
  if (ok.length) {
    const m = ok[0].m;
    const fv = (f, l) => (f !== '' && f != null) ? f : l;
    cw = { url: ok[0].u, strategy: ok[0].s, score: m.score, field: !!m.f_cat, lcp: fv(m.f_lcp, m.lcp), inp: m.f_inp, cls: fv(m.f_cls, m.cls), fcp: fv(m.f_fcp, m.fcp), ttfb: fv(m.f_ttfb, m.ttfb), si: m.si, tbt: m.tbt, opps: m.opps || '', tested: ok.length };
  }
  // what's new since the previous audit
  const whatsNew = [];
  if (d.hasPrev) {
    const prevBy = {};
    Object.keys(d.prevIssues).forEach(k => { const i = k.indexOf('|'); (prevBy[k.slice(0, i)] = prevBy[k.slice(0, i)] || {})[k.slice(i + 1)] = 1; });
    const ids = {};
    Object.keys(urlsBy).concat(Object.keys(prevBy)).forEach(id => ids[id] = 1);
    Object.keys(ids).forEach(id => {
      if (id === 'content_changed') return;
      const cur = urlsBy[id] || {}, prev = prevBy[id] || {};
      let added = 0, removed = 0;
      Object.keys(cur).forEach(u => { if (!prev[u]) added++; });
      Object.keys(prev).forEach(u => { if (!cur[u]) removed++; });
      if (!added && !removed) return;
      const def = ISSUE_BY_ID_[id] || { name: id, sev: 'Notice', cat: 'Custom' };
      whatsNew.push({ id: id, name: nameOf[id] || def.name, sev: sevOf[id] || def.sev, cat: catOf[id] || def.cat, now: Object.keys(cur).length, change: Object.keys(cur).length - Object.keys(prev).length, added: added, removed: removed });
    });
    whatsNew.sort((a, b) => (SEV_RANK_[a.sev] - SEV_RANK_[b.sev]) || (Math.abs(b.change) - Math.abs(a.change)) || (b.added - a.added));
  }
  const top = Object.keys(urlsBy).map(id => ({ id: id, name: nameOf[id], sev: sevOf[id], cat: catOf[id], urls: cnt(id), fix: fixOf[id] }))
    .sort((a, b) => (SEV_RANK_[a.sev] - SEV_RANK_[b.sev]) || b.urls - a.urls).slice(0, 15);
  const history = readRows_(SH.history, true).slice(-12).map(r => [String(r[0]), r[10] === '' || r[10] == null ? '' : r[10], r[4], r[5]]);
  return {
    site: st.startUrl, runId: st.runId, mode: st.mode || 'website', jsMode: cfg.jsMode, maxPages: cfg.maxPages,
    crawled: d.pages.length, discovered: Math.max(d.pages.length, readRows_(SH._queue, false).length),
    htmlOk: d.htmlOk.length, indexable: d.indexable.length, rendered: st.rendered || 0,
    seo: d.seo, health: st.health, ai: { score: d.ai.score, parts: d.ai.parts },
    urlsErr: d.nErrPages, urlsOk: d.pages.length - d.nErrPages, sev: d.sevCount, split: split,
    counts: counts, sevOf: sevOf, sameAsH1: sameAsH1, status: status, index: index, cw: cw, psiKey: !!cfg.psiKey,
    whatsNew: whatsNew.slice(0, 20), hasPrev: d.hasPrev, top: top, history: history,
    sitemapUrls: (d.sitemapsInfo || []).reduce((s, x) => s + (x.type === 'URL set' ? x.count : 0), 0),
    notes: (st.notes || []).slice(-8)
  };
}

/* --------------------------------------------------------- helpers ---- */

function rich_(parts) {
  parts = parts.filter(p => p[0] !== '' && p[0] != null).map(p => [String(p[0])].concat(p.slice(1)));
  if (!parts.length) parts = [[' ']];
  const text = parts.map(p => p[0]).join('');
  let b = SpreadsheetApp.newRichTextValue().setText(text);
  let i = 0;
  parts.forEach(p => {
    const n = p[0].length;
    let ts = SpreadsheetApp.newTextStyle();
    if (p[1]) ts = ts.setForegroundColor(p[1]);
    if (p[2]) ts = ts.setBold(true);
    if (p[3]) ts = ts.setFontSize(p[3]);
    b = b.setTextStyle(i, i + n, ts.build());
    i += n;
  });
  return b.build();
}

/** Stacked bar made of coloured block characters. segs = [[value, color], ...] */
function barParts_(segs, width) {
  const tot = segs.reduce((s, x) => s + (Number(x[0]) || 0), 0);
  if (!tot) return [['░'.repeat(width), DB_.grey]];
  const ns = segs.map(x => x[0] ? Math.max(1, Math.floor(x[0] / tot * width)) : 0);
  let diff = width - ns.reduce((a, b) => a + b, 0);
  let guard = 100;
  while (diff !== 0 && guard--) { const k = ns.indexOf(Math.max.apply(null, ns)); ns[k] += diff > 0 ? 1 : -1; diff += diff > 0 ? -1 : 1; }
  return segs.map((x, i) => ['█'.repeat(Math.max(0, ns[i])), x[1]]);
}

/** Single value bar on a grey track. */
function valueBarParts_(value, max, width, color) {
  const n = max ? Math.max(value > 0 ? 1 : 0, Math.round(value / max * width)) : 0;
  return [['█'.repeat(n), color], ['█'.repeat(Math.max(0, width - n)), DB_.grey]];
}

/** Core Web Vitals track: green / yellow / red zones with a marker at the value. */
function trackParts_(v, good, poor, width) {
  const max = poor * 1.5;
  const pos = Math.max(0, Math.min(width - 1, Math.round(Math.min(v, max) / max * (width - 1))));
  const parts = [];
  for (let i = 0; i < width; i++) {
    const x = i / (width - 1) * max;
    const isPos = i === pos;
    const col = isPos ? DB_.blue : x <= good ? DB_.green : x <= poor ? DB_.yellow : DB_.red;
    const ch = isPos ? '●' : '━';
    const last = parts[parts.length - 1];
    if (last && last[1] === col && !isPos && last[0].slice(-1) !== '●') last[0] += ch; else parts.push([ch, col]);
  }
  return parts;
}

function styleRange_(rg, s) {
  if (s.bold) rg.setFontWeight('bold');
  if (s.size) rg.setFontSize(s.size);
  if (s.color) rg.setFontColor(s.color);
  if (s.bg) rg.setBackground(s.bg);
  if (s.align) rg.setHorizontalAlignment(s.align);
  rg.setVerticalAlignment(s.valign || 'middle');
  if (s.wrap) rg.setWrap(true);
  if (s.italic) rg.setFontStyle('italic');
}

function resetDashboard_(sh) {
  sh.getCharts().forEach(ch => sh.removeChart(ch));
  sh.showRows(1, sh.getMaxRows());
  sh.showColumns(1, sh.getMaxColumns());
  sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).breakApart();
  if (sh.getFilter()) sh.getFilter().remove();
  sh.setConditionalFormatRules([]);
  sh.clear();
}

/* ---------------------------------------------------------- writer ---- */

function writeDashboard_(D) {
  const sh = ensureSheet_(SH.dashboard);
  resetDashboard_(sh);
  if (sh.getMaxColumns() < 40) sh.insertColumnsAfter(sh.getMaxColumns(), 40 - sh.getMaxColumns());
  if (sh.getMaxRows() < 260) sh.insertRowsAfter(sh.getMaxRows(), 260 - sh.getMaxRows());
  sh.setHiddenGridlines(true);
  [16, 95, 95, 95, 95, 16, 95, 95, 95, 95, 16, 95, 95, 95, 95, 16].forEach((w, i) => sh.setColumnWidth(i + 1, w));
  sh.getRange(1, 1, 260, 16).setBackground(DB_.bg).setFontFamily('Arial').setFontColor(DB_.text).setFontSize(10).setVerticalAlignment('middle');
  const put = (r, c, nc, v, s) => {
    const rg = sh.getRange(r, c, 1, nc || 1);
    if ((nc || 1) > 1) rg.merge();
    const tl = sh.getRange(r, c);
    if (Array.isArray(v)) tl.setRichTextValue(rich_(v));
    else if (typeof v === 'string' && v.charAt(0) === '=') tl.setFormula(v);
    else tl.setValue(safeCell_(v));
    styleRange_(rg, s || {});
    return rg;
  };
  const box = (r, c, nr, nc) => sh.getRange(r, c, nr, nc).setBackground(DB_.card).setBorder(true, true, true, true, null, null, DB_.border, SpreadsheetApp.BorderStyle.SOLID);
  const H = (r, h) => sh.setRowHeight(r, h);
  const charts = [];

  // chart data lives in hidden columns (T onwards) of the Dashboard itself; charts are told to read hidden data
  const ds = sh;
  const dput = (a1, rows) => ds.getRange(a1).offset(0, 0, rows.length, rows[0].length).setValues(rows);

  /* ---- row 1: status line, rows 2-4: header card ---- */
  sh.getRange('A1').setValue('SEO Audit status: Finished ' + D.runId).setFontColor(DB_.sub).setFontStyle('italic').setFontSize(9);
  box(2, 2, 3, 14);
  H(2, 30); H(3, 32); H(4, 24); H(5, 14);
  put(2, 2, 5, 'Website SEO Audit', { bold: true, size: 18 });
  put(3, 2, 5, '=HYPERLINK("' + D.site.replace(/"/g, '%22') + '","' + D.site.replace(/"/g, '') + '")', { color: DB_.blue, size: 11 });
  put(4, 2, 5, 'Crawl mode: ' + D.mode + '   ·   JavaScript rendering: ' + D.jsMode + '   ·   Sitemap URLs: ' + D.sitemapUrls, { color: DB_.sub, size: 9 });
  const stat = (c, nc, label, value, color) => { put(2, c, nc, label, { color: DB_.sub, size: 9, align: 'center' }); put(3, c, nc, value, { bold: true, size: 18, color: color || DB_.blue, align: 'center' }); };
  stat(7, 2, 'Page limit', D.maxPages);
  stat(9, 3, 'Audited', D.crawled + ' / ' + D.discovered);
  put(2, 12, 2, 'Status', { color: DB_.sub, size: 9, align: 'center' });
  put(3, 12, 2, 'Completed', { bold: true, color: '#ffffff', bg: DB_.green, align: 'center' });
  put(2, 14, 2, 'Audit date', { color: DB_.sub, size: 9, align: 'center' });
  put(3, 14, 2, D.runId, { bold: true, size: 10, color: DB_.blue, align: 'center' });

  /* ---- rows 6-16: three score cards with ring gauges ---- */
  const scoreCards = [
    ['SEO Score', D.seo.score, 'Grade ' + D.seo.grade, 'Average page score, weighted by issue severity (Error −15, Warning −4, Notice −0.5).', 'T1'],
    ['Health Score', D.health, '', '% of crawled URLs on your site that don\'t have errors.', 'W1'],
    ['AI Discoverability', D.ai.score, '', 'How well your pages can be accessed, understood and cited by AI search tools.', 'Z1']
  ];
  H(6, 30); for (let r = 7; r <= 12; r++) H(r, 28); H(13, 46); H(14, 26); H(15, 42); H(16, 10); H(17, 14);
  scoreCards.forEach((sc, i) => {
    const c = DB_CARDS_[i];
    box(6, c, 11, 4);
    put(6, c, 4, sc[0], { bold: true, size: 12 });
    dput(sc[4], [['Score', sc[1]], ['Remaining', Math.max(0, 100 - sc[1])]]);
    charts.push(['ring', ds.getRange(sc[4]).offset(0, 0, 2, 2), 7, c + 1, 22, scoreColor_(sc[1]), { r: 7, c: c, nr: 6, nc: 4, key: ['seo', 'health', 'ai'][i] }]);
    put(13, c, 4, sc[1], { bold: true, size: 30, color: scoreColor_(sc[1]), align: 'center' });
    put(14, c + 1, 2, scoreLabel_(sc[1]) + (sc[2] ? '  ·  ' + sc[2] : ''), { bold: true, color: '#ffffff', bg: scoreColor_(sc[1]), align: 'center' });
    put(15, c, 4, sc[3], { color: DB_.sub, size: 9, align: 'center', wrap: true });
  });

  /* ---- rows 18-35: crawled pages, error distribution, Core Web Vitals ---- */
  const R2 = 18, R2END = 35;
  for (let r = R2; r <= R2END; r++) H(r, 24);
  H(R2, 30); H(R2END + 1, 14);
  DB_CARDS_.forEach(c => box(R2, c, R2END - R2 + 1, 4));
  // crawled pages
  let c = DB_CARDS_[0];
  put(R2, c, 4, 'Crawled pages', { bold: true, size: 12 });
  put(R2 + 1, c, 4, [[String(D.crawled), DB_.blue, true, 22], ['  pages analysed', DB_.sub, false, 10]], { align: 'center' });
  H(R2 + 1, 40);
  put(R2 + 2, c, 4, barParts_([[D.split.healthy, DB_.green], [D.split.critical, DB_.red], [D.split.warnings, DB_.yellow], [D.split.notices, '#4285f4']], 34), { size: 11, align: 'center' });
  const line = (r, col, dot, label, value, color) => { put(r, col, 3, [['●  ', dot, false, 12], [label, DB_.text]]); put(r, col + 3, 1, value, { bold: true, color: color || dot, align: 'right' }); };
  line(R2 + 4, c, DB_.green, 'Healthy (no errors or warnings)', D.split.healthy);
  line(R2 + 5, c, DB_.red, 'Critical (with errors)', D.split.critical);
  line(R2 + 6, c, DB_.yellow, 'Warnings only', D.split.warnings);
  line(R2 + 7, c, '#4285f4', 'Notices only', D.split.notices);
  put(R2 + 9, c, 4, 'Totals', { bold: true, color: DB_.sub, size: 9 });
  line(R2 + 10, c, DB_.red, 'Errors found', D.sev.Error);
  line(R2 + 11, c, DB_.yellow, 'Warnings found', D.sev.Warning);
  line(R2 + 12, c, '#4285f4', 'Notices found', D.sev.Notice);
  line(R2 + 13, c, DB_.green, 'Indexable pages', D.indexable);
  line(R2 + 14, c, DB_.purple, 'Rendered with JavaScript', D.rendered);
  line(R2 + 15, c, DB_.sub, 'HTML pages (200)', D.htmlOk);
  // error distribution donut
  c = DB_CARDS_[1];
  put(R2, c, 4, [['Error distribution', DB_.text, true, 12], ['   ' + D.crawled + ' URLs', DB_.sub, false, 10]]);
  dput('AC1', [['URLs without errors', D.urlsOk], ['URLs with errors', D.urlsErr]]);
  charts.push(['donut', ds.getRange('AC1:AD2'), R2 + 1, c, 10, [DB_.green, DB_.red], { r: R2 + 1, c: c, nr: 12, nc: 4, key: 'errors' }]);
  line(R2 + 14, c, DB_.green, 'URLs without errors', D.urlsOk);
  line(R2 + 15, c, DB_.red, 'URLs with errors', D.urlsErr);
  const pct = D.crawled ? Math.round(D.urlsOk / D.crawled * 100) : 0;
  put(R2 + 16, c, 4, pct + '% of URLs are error-free', { color: DB_.sub, size: 9, align: 'center' });
  // Core Web Vitals
  c = DB_CARDS_[2];
  put(R2, c, 4, [['Core Web Vitals', DB_.text, true, 12], [D.cw ? '   ' + D.cw.strategy + (D.cw.field ? ' · field data' : ' · lab data') : '', DB_.sub, false, 9]]);
  put(R2 + 1, c, 4, [['● ', DB_.green], ['Great   ', DB_.sub], ['● ', DB_.yellow], ['Needs improvement   ', DB_.sub], ['● ', DB_.red], ['Poor', DB_.sub]], { size: 9 });
  if (D.cw) {
    put(R2 + 2, c, 3, 'Lighthouse performance score', { color: DB_.sub, size: 9 });
    put(R2 + 2, c + 3, 1, D.cw.score, { bold: true, color: scoreColor_(D.cw.score), align: 'right', size: 12 });
    let r = R2 + 3;
    CWV_DEFS_.forEach(m => {
      const v = D.cw[m[0]];
      const rt = cwvRating_(v, m[2], m[3]);
      put(r, c, 3, m[1], { size: 9 });
      put(r, c + 3, 1, v === '' || v == null ? 'no data' : m[4](v), { bold: true, align: 'right', color: ratingColor_(rt), size: 9 });
      put(r + 1, c, 4, v === '' || v == null ? [['━'.repeat(34), DB_.grey]] : trackParts_(v, m[2], m[3], 34), { size: 8 });
      sh.setRowHeight(r + 1, 14);
      r += 2;
    });
    put(R2END, c, 4, 'Tested: ' + D.cw.url, { color: DB_.sub, size: 8 });
  } else {
    put(R2 + 3, c, 4, D.psiKey ? 'PageSpeed tests returned no results. See the Performance sheet.' : 'Add a free PageSpeed Insights API key in Settings to measure LCP, INP, CLS, FCP and TTFB.', { color: DB_.sub, wrap: true, align: 'center' });
    H(R2 + 3, 60);
  }

  /* ---- score by category ---- */
  let r = R2END + 2;
  const cats = D.seo.cats;
  box(r, 2, cats.length + 3, 14);
  H(r, 30);
  put(r, 2, 14, [['Score by category', DB_.text, true, 12], ['   % of URLs without errors or warnings in each area', DB_.sub, false, 9]]);
  r++;
  put(r, 2, 3, 'Category', { bold: true, color: DB_.sub, size: 9 });
  put(r, 5, 7, 'Score', { bold: true, color: DB_.sub, size: 9 });
  put(r, 12, 1, 'Score', { bold: true, color: DB_.sub, size: 9, align: 'center' });
  put(r, 13, 1, 'Rating', { bold: true, color: DB_.sub, size: 9, align: 'center' });
  put(r, 14, 1, 'URLs with errors', { bold: true, color: DB_.sub, size: 8, align: 'center', wrap: true });
  put(r, 15, 1, 'URLs with warnings', { bold: true, color: DB_.sub, size: 8, align: 'center', wrap: true });
  H(r, 30);
  r++;
  cats.forEach(ct => {
    put(r, 2, 3, ct[0], { bold: true });
    put(r, 5, 7, valueBarParts_(ct[1], 100, 60, scoreColor_(ct[1])), { size: 9 });
    put(r, 12, 1, ct[1], { bold: true, color: scoreColor_(ct[1]), align: 'center' });
    put(r, 13, 1, scoreLabel_(ct[1]), { color: scoreColor_(ct[1]), align: 'center', size: 9 });
    put(r, 14, 1, ct[2], { align: 'center', color: ct[2] ? DB_.red : DB_.sub });
    put(r, 15, 1, ct[3], { align: 'center', color: ct[3] ? DB_.yellow : DB_.sub });
    H(r, 24);
    r++;
  });
  H(r, 10);
  r += 2;

  /* ---- on-page SEO analysis cards ---- */
  put(r, 2, 14, 'On-page SEO analysis', { bold: true, size: 15 }); H(r, 32); r++;
  put(r, 2, 14, 'Number of URLs affected by each problem. Green = no problem, red = error, yellow = warning, blue = notice.', { color: DB_.sub, size: 9 }); r++;
  H(r, 8); r++;
  for (let g = 0; g < ONPAGE_CARDS_.length; g += 3) {
    const rowsInCard = 1 + Math.max.apply(null, ONPAGE_CARDS_.slice(g, g + 3).map(x => x[1].length)) + 1;
    for (let k = 0; k < rowsInCard; k++) H(r + k, 26);
    H(r, 30);
    ONPAGE_CARDS_.slice(g, g + 3).forEach((card, i) => {
      const col = DB_CARDS_[i];
      box(r, col, rowsInCard, 4);
      let total = 0, worst = '';
      card[1].forEach(it => { const n = it[1] === '#sameAsH1' ? D.sameAsH1 : (D.counts[it[1]] || 0); total += n; const sv = D.sevOf[it[1]]; if (n && sv && (!worst || SEV_RANK_[sv] < SEV_RANK_[worst])) worst = sv; });
      put(r, col, 3, card[0], { bold: true, size: 11 });
      put(r, col + 3, 1, [['● ', total ? DB_.sev[worst || 'Notice'] : DB_.green], [String(total), total ? DB_.sev[worst || 'Notice'] : DB_.green, true]], { align: 'right', size: 9 });
      card[1].forEach((it, k) => {
        const n = it[1] === '#sameAsH1' ? D.sameAsH1 : (D.counts[it[1]] || 0);
        const sv = it[1] === '#sameAsH1' ? 'Notice' : (D.sevOf[it[1]] || (ISSUE_BY_ID_[it[1]] || {}).sev || 'Notice');
        put(r + 1 + k, col, 3, '   ' + it[0], { color: DB_.text });
        put(r + 1 + k, col + 3, 1, n, n ? { bold: true, color: '#ffffff', bg: DB_.sev[sv], align: 'center' } : { bold: true, color: '#ffffff', bg: DB_.green, align: 'center' });
      });
    });
    r += rowsInCard;
    H(r, 14); r++;
  }

  /* ---- what's new ---- */
  r++;
  const wn = D.whatsNew.slice(0, 15);
  box(r, 2, Math.max(1, wn.length) + 2, 14);
  H(r, 30);
  put(r, 2, 14, [["What's new", DB_.text, true, 12], ['   changes since the previous audit', DB_.sub, false, 9]]);
  r++;
  [[2, 6, 'Issue'], [8, 1, 'Severity'], [9, 1, 'URLs now'], [10, 1, 'Change'], [12, 1, 'New URLs'], [13, 1, 'Fixed URLs'], [14, 2, 'Category']].forEach(h => put(r, h[0], h[1], h[2], { bold: true, color: DB_.sub, size: 9, align: h[0] === 2 ? 'left' : 'center' }));
  r++;
  if (!D.hasPrev) { put(r, 2, 14, 'This is the first audit of this website. Run it again later to see new and fixed issues here.', { color: DB_.sub, italic: true }); H(r, 28); r++; }
  else if (!wn.length) { put(r, 2, 14, 'No changes since the previous audit.', { color: DB_.sub, italic: true }); r++; }
  wn.forEach(w => {
    put(r, 2, 6, [['▲ ', DB_.sev[w.sev]], [w.name, DB_.text]]);
    put(r, 8, 1, w.sev, { color: DB_.sev[w.sev], bold: true, align: 'center', size: 9 });
    put(r, 9, 1, w.now, { align: 'center' });
    put(r, 10, 1, [[(w.change > 0 ? '▲ ' : w.change < 0 ? '▼ ' : '') + Math.abs(w.change), w.change > 0 ? DB_.red : w.change < 0 ? DB_.green : DB_.sub, true]], { align: 'center' });
    put(r, 12, 1, w.added, { align: 'center', color: w.added ? DB_.red : DB_.sub });
    put(r, 13, 1, w.removed, { align: 'center', color: w.removed ? DB_.green : DB_.sub });
    put(r, 14, 2, w.cat, { color: DB_.sub, size: 9, align: 'center' });
    H(r, 26);
    r++;
  });
  r += 2;

  /* ---- top issues ---- */
  box(r, 2, D.top.length + 2, 14);
  H(r, 30);
  put(r, 2, 14, [['Top issues', DB_.text, true, 12], ['   fix these first: errors, then the warnings affecting most URLs', DB_.sub, false, 9]]);
  r++;
  [[2, 5, 'Issue'], [7, 1, 'Severity'], [8, 1, 'URLs'], [9, 2, 'Category'], [12, 4, 'How to fix']].forEach(h => put(r, h[0], h[1], h[2], { bold: true, color: DB_.sub, size: 9, align: h[0] === 2 || h[0] === 12 ? 'left' : 'center' }));
  r++;
  D.top.forEach(t => {
    put(r, 2, 5, [['● ', DB_.sev[t.sev], false, 12], [t.name, DB_.text]], { wrap: true });
    put(r, 7, 1, t.sev, { bold: true, color: '#ffffff', bg: DB_.sev[t.sev], align: 'center', size: 9 });
    put(r, 8, 1, t.urls, { bold: true, align: 'center' });
    put(r, 9, 2, t.cat, { color: DB_.sub, size: 9, align: 'center' });
    put(r, 12, 4, t.fix, { color: DB_.sub, size: 9, wrap: true });
    H(r, 36);
    r++;
  });
  r += 2;

  /* ---- status codes, indexability, score history ---- */
  const R5 = r, R5H = 14;
  for (let k = 0; k < R5H; k++) H(R5 + k, 24);
  H(R5, 30);
  DB_CARDS_.forEach(cc => box(R5, cc, R5H, 4));
  c = DB_CARDS_[0];
  put(R5, c, 4, 'Status codes', { bold: true, size: 12 });
  const scColors = { '2XX': DB_.green, '3XX': '#4285f4', '4XX': DB_.orange, '5XX': DB_.red, 'Blocked': DB_.sub, 'Failed': '#3c4043' };
  const scKeys = Object.keys(D.status).sort();
  const scMax = Math.max.apply(null, scKeys.map(k => D.status[k]).concat([1]));
  scKeys.slice(0, 8).forEach((k, i) => {
    put(R5 + 2 + i, c, 1, [['● ', scColors[k] || DB_.sub, false, 12], [k, DB_.text, true]]);
    put(R5 + 2 + i, c + 1, 2, valueBarParts_(D.status[k], scMax, 18, scColors[k] || DB_.sub), { size: 9 });
    put(R5 + 2 + i, c + 3, 1, D.status[k], { bold: true, align: 'right' });
  });
  c = DB_CARDS_[1];
  put(R5, c, 4, 'Indexability', { bold: true, size: 12 });
  const ixKeys = Object.keys(D.index).sort((a, b) => D.index[b] - D.index[a]);
  const ixMax = Math.max.apply(null, ixKeys.map(k => D.index[k]).concat([1]));
  ixKeys.slice(0, 10).forEach((k, i) => {
    const col = k === 'Indexable' ? DB_.green : /Error/.test(k) ? DB_.red : /Redirect/.test(k) ? '#4285f4' : DB_.yellow;
    put(R5 + 2 + i, c, 2, k, { size: 9 });
    put(R5 + 2 + i, c + 2, 1, valueBarParts_(D.index[k], ixMax, 9, col), { size: 8 });
    put(R5 + 2 + i, c + 3, 1, D.index[k], { bold: true, align: 'right' });
  });
  c = DB_CARDS_[2];
  put(R5, c, 4, 'Score history', { bold: true, size: 12 });
  if (D.history.length) {
    dput('AF1', [['Audit', 'SEO score', 'Health score', 'AI score']].concat(D.history.map(h => [h[0].slice(0, 10), h[1] === '' ? null : h[1], h[2], h[3]]).map(x => x.map(v => v === null ? '' : v))));
    charts.push(['line', ds.getRange(1, 32, D.history.length + 1, 4), R5 + 1, c, 6, null, { r: R5 + 1, c: c, nr: R5H - 2, nc: 4, key: 'history' }]);
  }
  r = R5 + R5H + 2;

  /* ---- notes ---- */
  if (D.notes.length) {
    box(r, 2, D.notes.length + 1, 14);
    put(r, 2, 14, 'Notes from this audit', { bold: true, size: 11 }); H(r, 28);
    D.notes.forEach((n, i) => put(r + 1 + i, 2, 14, '•  ' + n, { color: DB_.sub, size: 9, wrap: true }));
    r += D.notes.length + 2;
  }
  put(r, 2, 14, 'Generated by Website SEO Audit for Google Sheets · Download a full report: SEO Audit > Export / download > Dashboard report', { color: DB_.sub, size: 8, italic: true });
  if (sh.getMaxRows() > r + 5) sh.hideRows(r + 5, sh.getMaxRows() - r - 4);
  if (sh.getMaxColumns() > 16) sh.hideColumns(17, sh.getMaxColumns() - 16);

  /* ---- charts: pictures from quickchart.io (default) or native Google charts ---- */
  const mode = /^goo/i.test(String(readSettingsMap_()['Dashboard charts (Image / Google)'] || 'Image')) ? 'google' : 'image';
  if (mode === 'image') {
    const urls = dashChartUrls_(D);
    charts.forEach(ch => {
      const p = ch[6];
      if (!p || !urls[p.key]) return;
      const rg = sh.getRange(p.r, p.c, p.nr, p.nc);
      rg.merge();
      sh.getRange(p.r, p.c).setFormula('=IMAGE("' + urls[p.key] + '", 1)');
      rg.setHorizontalAlignment('center').setVerticalAlignment('middle');
    });
    ss_().setActiveSheet(sh);
    return;
  }
  charts.forEach(ch => {
    try {
      let b = null;
      if (ch[0] === 'ring') {
        b = sh.newChart().asPieChart().addRange(ch[1]).setNumHeaders(0)
          .setOption('pieHole', 0.74).setOption('legend', { position: 'none' }).setOption('pieSliceText', 'none')
          .setOption('colors', [ch[5], DB_.grey]).setOption('chartArea', { left: 4, top: 4, width: '96%', height: '96%' })
          .setOption('backgroundColor', '#ffffff').setOption('enableInteractivity', false).setOption('pieSliceBorderColor', '#ffffff')
          .setOption('width', 160).setOption('height', 160).setPosition(ch[2], ch[3], ch[4], 2);
      } else if (ch[0] === 'donut') {
        b = sh.newChart().asPieChart().addRange(ch[1]).setNumHeaders(0)
          .setOption('pieHole', 0.6).setOption('legend', { position: 'none' }).setOption('pieSliceText', 'percentage')
          .setOption('colors', ch[5]).setOption('chartArea', { left: 10, top: 6, width: '94%', height: '94%' })
          .setOption('backgroundColor', '#ffffff').setOption('pieSliceBorderColor', '#ffffff')
          .setOption('width', 360).setOption('height', 300).setPosition(ch[2], ch[3], ch[4], 4);
      } else if (ch[0] === 'line') {
        b = sh.newChart().asLineChart().addRange(ch[1]).setNumHeaders(1)
          .setOption('colors', [DB_.blue, DB_.green, DB_.purple]).setOption('legend', { position: 'bottom' })
          .setOption('vAxis', { viewWindow: { min: 0, max: 100 }, gridlines: { color: '#eeeeee' } }).setOption('pointSize', 6)
          .setOption('backgroundColor', '#ffffff').setOption('chartArea', { left: 34, top: 10, width: '84%', height: '68%' })
          .setOption('width', 365).setOption('height', 290).setPosition(ch[2], ch[3], ch[4], 4);
      }
      if (!b) return;
      try { b = b.setHiddenDimensionStrategy(Charts.ChartHiddenDimensionStrategy.SHOW_BOTH); } catch (e) { /* older API */ }
      if (b.setColors && ch[0] !== 'line') b = b.setColors(ch[0] === 'ring' ? [ch[5], DB_.grey] : ch[5]);
      sh.insertChart(b.build());
    } catch (e) { console.log('Chart failed: ' + e.message); }
  });
  ss_().setActiveSheet(sh);
}

/** quickchart.io picture URLs for the dashboard charts. Only scores and counts are sent. */
function quickChartUrl_(config, w, h) {
  return 'https://quickchart.io/chart?width=' + w + '&height=' + h + '&backgroundColor=white&devicePixelRatio=2&c=' + encodeURIComponent(JSON.stringify(config));
}

function dashChartUrls_(D) {
  const ring = v => quickChartUrl_({
    type: 'doughnut',
    data: { datasets: [{ data: [v, Math.max(0, 100 - v)], backgroundColor: [scoreColor_(v), '#e8eaed'], borderWidth: 0 }] },
    options: { rotation: -3.1416, circumference: 3.1416, cutoutPercentage: 70, legend: { display: false }, tooltips: { enabled: false }, plugins: { datalabels: { display: false } } }
  }, 320, 170);
  const out = { seo: ring(D.seo.score), health: ring(D.health), ai: ring(D.ai.score) };
  out.errors = quickChartUrl_({
    type: 'doughnut',
    data: { labels: ['URLs without errors', 'URLs with errors'], datasets: [{ data: [D.urlsOk, D.urlsErr], backgroundColor: [DB_.green, DB_.red], borderWidth: 0 }] },
    options: { cutoutPercentage: 58, legend: { position: 'bottom', labels: { fontSize: 13 } }, plugins: { datalabels: { color: '#ffffff', font: { weight: 'bold', size: 14 } } } }
  }, 360, 320);
  if (D.history && D.history.length) {
    const ds = (label, idx, color) => ({ label: label, data: D.history.map(h => h[idx] === '' ? null : h[idx]), borderColor: color, backgroundColor: color, fill: false, pointRadius: 4, lineTension: 0.2 });
    out.history = quickChartUrl_({
      type: 'line',
      data: { labels: D.history.map(h => String(h[0]).slice(5, 10)), datasets: [ds('SEO', 1, DB_.blue), ds('Health', 2, DB_.green), ds('AI', 3, DB_.purple)] },
      options: { legend: { position: 'bottom' }, scales: { yAxes: [{ ticks: { min: 0, max: 100, stepSize: 20 } }] }, plugins: { datalabels: { display: false } } }
    }, 380, 300);
  }
  return out;
}

/** PNG blobs of the dashboard charts, keyed seo / health / ai / errors / history. */
function dashChartBlobs_() {
  const out = {};
  if (!/^goo/i.test(String(readSettingsMap_()['Dashboard charts (Image / Google)'] || 'Image'))) {
    const D = siteGet_('dash', null);
    if (!D) return out;
    const urls = dashChartUrls_(D);
    Object.keys(urls).forEach(k => { try { const r = UrlFetchApp.fetch(urls[k], { muteHttpExceptions: true }); if (r.getResponseCode() === 200) out[k] = r.getBlob().setName(k + '.png'); } catch (e) { /* skip */ } });
    return out;
  }
  const sh = ss_().getSheetByName(SH.dashboard);
  if (!sh) return out;
  const key = { T1: 'seo', W1: 'health', Z1: 'ai', AC1: 'errors', AF1: 'history' };
  sh.getCharts().forEach(ch => {
    try {
      const a1 = ch.getRanges()[0].getA1Notation().split(':')[0];
      if (key[a1]) out[key[a1]] = ch.getAs('image/png');
    } catch (e) { /* skip */ }
  });
  return out;
}



/* =========================================== DASHBOARD REPORT (DOC) === */

/** Builds a styled Google Doc report from the last audit, plus Word (.docx) and PDF copies in Drive. */
function exportDashboardReport() {
  const D = siteGet_('dash', null);
  if (!D) { alert_('No audit results found. Run an audit first (SEO Audit > 2. Start new audit).'); return; }
  toast_('Building the report document… this takes up to a minute.');
  const host = hostOf_(D.site) || 'site';
  const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HHmm');
  const title = 'SEO Audit Report - ' + host + ' - ' + stamp;
  const doc = DocumentApp.create(title);
  const body = doc.getBody();
  body.setMarginTop(40).setMarginBottom(40).setMarginLeft(46).setMarginRight(46);
  const blobs = dashChartBlobs_();
  const A = DocumentApp.HorizontalAlignment;
  const FONT = 'Arial';

  const para = (text, o) => {
    o = o || {};
    const p = body.appendParagraph(String(text === '' || text == null ? ' ' : text));
    if (o.heading) p.setHeading(o.heading);
    const t = p.editAsText();
    t.setFontFamily(FONT).setFontSize(o.size || 10.5).setForegroundColor(o.color || DB_.text).setBold(!!o.bold).setItalic(!!o.italic);
    if (o.align) p.setAlignment(o.align);
    p.setSpacingBefore(o.before != null ? o.before : 0).setSpacingAfter(o.after != null ? o.after : 6);
    return p;
  };
  const heading = (text, sub) => {
    para(text, { heading: DocumentApp.ParagraphHeading.HEADING1, size: 17, bold: true, color: DB_.blue, before: 14, after: 2 });
    if (sub) para(sub, { size: 9.5, color: DB_.sub, after: 8 });
  };
  /** colored text runs inside a paragraph or cell: parts = [[text, color, bold, size]] */
  const runs = (textEl, parts, base) => {
    const full = parts.map(p => String(p[0])).join('') || ' ';
    textEl.setText(full);
    textEl.setFontFamily(FONT).setFontSize(base || 10).setForegroundColor(DB_.text).setBold(false);
    let i = 0;
    parts.forEach(p => {
      const s = String(p[0]), n = s.length;
      if (n) {
        if (p[1]) textEl.setForegroundColor(i, i + n - 1, p[1]);
        if (p[2]) textEl.setBold(i, i + n - 1, true);
        if (p[3]) textEl.setFontSize(i, i + n - 1, p[3]);
      }
      i += n;
    });
  };
  const barText = parts => parts.map(p => [p[0], p[1]]);
  const table = (rows, o) => {
    o = o || {};
    const t = body.appendTable(rows.map(r => r.map(v => (v === null || v === undefined) ? '' : (Array.isArray(v) ? ' ' : String(v)))));
    t.setBorderColor(o.border || '#dadce0').setBorderWidth(o.borderWidth != null ? o.borderWidth : 1);
    rows.forEach((r, i) => r.forEach((v, j) => {
      const cell = t.getRow(i).getCell(j);
      cell.setPaddingTop(4).setPaddingBottom(4).setPaddingLeft(6).setPaddingRight(6).setVerticalAlignment(DocumentApp.VerticalAlignment.CENTER);
      const tx = cell.editAsText();
      if (Array.isArray(v)) runs(tx, v, o.size || 9.5);
      else tx.setFontFamily(FONT).setFontSize(o.size || 9.5).setForegroundColor(DB_.text);
      if (o.header && i === 0) { cell.setBackgroundColor(o.headerBg || DB_.blue); tx.setForegroundColor(o.headerColor || '#ffffff').setBold(true); }
    }));
    if (o.widths) o.widths.forEach((w, j) => { if (w) t.setColumnWidth(j, w); });
    para('', { size: 4, after: 4 });
    return t;
  };
  const cellStyle = (t, i, j, s) => {
    const cell = t.getRow(i).getCell(j);
    const tx = cell.editAsText();
    if (s.bg) cell.setBackgroundColor(s.bg);
    if (s.color) tx.setForegroundColor(s.color);
    if (s.bold) tx.setBold(true);
    if (s.size) tx.setFontSize(s.size);
    if (s.align) cell.getChild(0).asParagraph().setAlignment(s.align);
  };

  /* ---------- cover ---------- */
  para('WEBSITE SEO AUDIT REPORT', { size: 10, bold: true, color: DB_.sub, after: 2 });
  para(host, { size: 26, bold: true, color: DB_.text, after: 2 });
  para(D.site, { size: 10, color: DB_.blue, after: 12 });
  const sum = table([
    ['Page limit', 'Audited', 'Status', 'Audit date', 'Crawl mode'],
    [String(D.maxPages), D.crawled + ' / ' + D.discovered, 'Completed', D.runId, D.mode + (D.rendered ? ' · ' + D.rendered + ' pages JS-rendered' : '')]
  ], { header: true, headerBg: '#e8f0fe', headerColor: DB_.sub, size: 10 });
  for (let j = 0; j < 5; j++) cellStyle(sum, 1, j, { bold: true, color: DB_.blue, size: 12, align: A.CENTER });
  for (let j = 0; j < 5; j++) cellStyle(sum, 0, j, { align: A.CENTER });
  cellStyle(sum, 1, 2, { bg: DB_.green, color: '#ffffff' });

  /* ---------- scores ---------- */
  heading('Scores', 'Three headline scores summarise the audit. Green ≥ 80, orange 50–79, red below 50.');
  const sc = [['SEO Score', D.seo.score, 'Grade ' + D.seo.grade, 'Average page score weighted by issue severity'],
    ['Health Score', D.health, '', '% of crawled URLs without errors'],
    ['AI Discoverability', D.ai.score, '', 'How well AI search tools can access, understand and cite your pages']];
  const st = body.appendTable([['', '', '']]);
  st.setBorderColor('#ffffff').setBorderWidth(0);
  sc.forEach((s, j) => {
    const cell = st.getRow(0).getCell(j);
    cell.setBackgroundColor('#f8f9fa').setPaddingTop(10).setPaddingBottom(10).setPaddingLeft(8).setPaddingRight(8);
    const p0 = cell.getChild(0).asParagraph();
    p0.setText(s[0]); p0.setAlignment(A.CENTER);
    p0.editAsText().setFontFamily(FONT).setFontSize(11).setBold(true).setForegroundColor(DB_.text);
    const key = ['seo', 'health', 'ai'][j];
    if (blobs[key]) {
      const img = cell.appendImage(blobs[key]);
      img.setWidth(118).setHeight(118);
      try { img.getParent().asParagraph().setAlignment(A.CENTER); } catch (e) { /* ignore */ }
    }
    const p1 = cell.appendParagraph(String(s[1]));
    p1.setAlignment(A.CENTER);
    p1.editAsText().setFontFamily(FONT).setFontSize(34).setBold(true).setForegroundColor(scoreColor_(s[1]));
    const p2 = cell.appendParagraph(' ' + scoreLabel_(s[1]) + (s[2] ? ' · ' + s[2] : '') + ' ');
    p2.setAlignment(A.CENTER);
    p2.editAsText().setFontFamily(FONT).setFontSize(10).setBold(true).setForegroundColor('#ffffff').setBackgroundColor(scoreColor_(s[1]));
    const p3 = cell.appendParagraph(s[3]);
    p3.setAlignment(A.CENTER);
    p3.editAsText().setFontFamily(FONT).setFontSize(8.5).setBold(false).setForegroundColor(DB_.sub);
  });
  para('', { size: 4 });

  /* ---------- executive summary ---------- */
  heading('Summary');
  const errTop = D.top.filter(t => t.sev === 'Error').slice(0, 3).map(t => t.name.toLowerCase() + ' (' + t.urls + ' URLs)');
  const weakest = D.seo.cats.filter(c => c[1] < 80).slice(0, 3).map(c => c[0] + ' ' + c[1] + '/100');
  const lines = [
    'We crawled ' + D.crawled + ' URLs; ' + D.indexable + ' are indexable and ' + D.urlsErr + ' have at least one error.',
    'The site scores ' + D.seo.score + '/100 for SEO (grade ' + D.seo.grade + ', ' + scoreLabel_(D.seo.score).toLowerCase() + '), ' + D.health + '/100 for health and ' + D.ai.score + '/100 for AI discoverability.',
    errTop.length ? 'Most important errors: ' + errTop.join(', ') + '.' : 'No errors were found.',
    weakest.length ? 'Weakest areas: ' + weakest.join(', ') + '.' : 'All areas score 80 or higher.'
  ];
  if (D.cw) lines.push('Core Web Vitals (' + D.cw.strategy + '): Lighthouse performance ' + D.cw.score + '/100, LCP ' + (D.cw.lcp !== '' && D.cw.lcp != null ? Math.round(D.cw.lcp / 100) / 10 + ' s' : 'n/a') + ', CLS ' + (D.cw.cls !== '' && D.cw.cls != null ? Math.round(D.cw.cls * 1000) / 1000 : 'n/a') + '.');
  lines.forEach(l => { const li = body.appendListItem(l); li.setGlyphType(DocumentApp.GlyphType.BULLET); li.editAsText().setFontFamily(FONT).setFontSize(10.5).setForegroundColor(DB_.text); li.setSpacingAfter(4); });

  /* ---------- crawled pages + error distribution ---------- */
  heading('Crawled pages', 'Each crawled URL is counted once, by its most serious problem.');
  const bp = body.appendParagraph(' ');
  runs(bp.editAsText(), barText(barParts_([[D.split.healthy, DB_.green], [D.split.critical, DB_.red], [D.split.warnings, DB_.yellow], [D.split.notices, '#4285f4']], 48)), 12);
  const ct = table([
    ['', 'Pages', 'Share'],
    [[['●  ', DB_.green, false, 12], ['Healthy (no errors or warnings)']], D.split.healthy, pctS_(D.split.healthy, D.crawled)],
    [[['●  ', DB_.red, false, 12], ['Critical (with errors)']], D.split.critical, pctS_(D.split.critical, D.crawled)],
    [[['●  ', DB_.yellow, false, 12], ['Warnings only']], D.split.warnings, pctS_(D.split.warnings, D.crawled)],
    [[['●  ', '#4285f4', false, 12], ['Notices only']], D.split.notices, pctS_(D.split.notices, D.crawled)],
    [[['●  ', DB_.green, false, 12], ['Indexable pages']], D.indexable, pctS_(D.indexable, D.crawled)]
  ], { header: true, headerBg: '#f1f3f4', headerColor: DB_.sub, widths: [300, 90, 90] });
  for (let i = 1; i <= 5; i++) { cellStyle(ct, i, 1, { bold: true, align: A.CENTER }); cellStyle(ct, i, 2, { align: A.CENTER, color: DB_.sub }); }
  if (blobs.errors) {
    para('Error distribution', { size: 11, bold: true, before: 6, after: 2 });
    const ip = body.appendParagraph('');
    ip.appendInlineImage(blobs.errors).setWidth(260).setHeight(217);
    ip.setAlignment(A.CENTER);
  }
  const ed = table([['URLs without errors', 'URLs with errors', 'Errors', 'Warnings', 'Notices'],
    [D.urlsOk, D.urlsErr, D.sev.Error, D.sev.Warning, D.sev.Notice]], { header: true, headerBg: '#f1f3f4', headerColor: DB_.sub });
  [DB_.green, DB_.red, DB_.red, DB_.yellow, '#4285f4'].forEach((c, j) => { cellStyle(ed, 1, j, { bold: true, color: c, size: 14, align: A.CENTER }); cellStyle(ed, 0, j, { align: A.CENTER }); });

  /* ---------- Core Web Vitals ---------- */
  heading('Core Web Vitals', D.cw ? 'Measured with Google PageSpeed Insights (' + D.cw.strategy + ', ' + (D.cw.field ? 'real-user field data where available' : 'lab data') + ') on ' + D.cw.url : '');
  if (D.cw) {
    const rows = [['Metric', 'Value', 'Rating', 'Good if under', 'Scale (green · yellow · red)']];
    CWV_DEFS_.forEach(m => {
      const v = D.cw[m[0]];
      const has = v !== '' && v != null;
      rows.push([m[1], has ? String(m[4](v)) : 'no data', has ? cwvRating_(v, m[2], m[3]) : '—', String(m[4](m[2])), has ? barText(trackParts_(v, m[2], m[3], 24)) : '']);
    });
    const cwT = table(rows, { header: true, widths: [170, 60, 100, 70, 160] });
    CWV_DEFS_.forEach((m, k) => {
      const v = D.cw[m[0]];
      const rt = cwvRating_(v, m[2], m[3]);
      cellStyle(cwT, k + 1, 1, { bold: true, color: ratingColor_(rt), align: A.CENTER });
      if (rt) cellStyle(cwT, k + 1, 2, { bg: rt === 'Great' ? '#e6f4ea' : rt === 'Poor' ? '#fce8e6' : '#fef7e0', color: ratingColor_(rt), bold: true, align: A.CENTER });
      cellStyle(cwT, k + 1, 3, { color: DB_.sub, align: A.CENTER });
    });
    para('Lighthouse performance score: ' + D.cw.score + '/100' + (D.cw.opps ? '. Biggest opportunities: ' + D.cw.opps : ''), { size: 9.5, color: DB_.sub });
  } else para(D.psiKey ? 'PageSpeed tests returned no results for this audit.' : 'Not measured. Add a free PageSpeed Insights API key in the Settings sheet to include LCP, INP, CLS, FCP and TTFB.', { color: DB_.sub, italic: true });

  /* ---------- score by category ---------- */
  heading('Score by category', '% of crawled URLs with no errors or warnings in each area.');
  const catRows = [['Category', 'Score', '', 'Rating', 'URLs with errors', 'URLs with warnings']];
  D.seo.cats.forEach(c => catRows.push([c[0], String(c[1]), barText(valueBarParts_(c[1], 100, 20, scoreColor_(c[1]))), scoreLabel_(c[1]), String(c[2]), String(c[3])]));
  const catT = table(catRows, { header: true, widths: [130, 50, 150, 80, 60, 60] });
  D.seo.cats.forEach((c, k) => {
    cellStyle(catT, k + 1, 0, { bold: true });
    cellStyle(catT, k + 1, 1, { bold: true, color: scoreColor_(c[1]), align: A.CENTER });
    cellStyle(catT, k + 1, 3, { color: scoreColor_(c[1]), align: A.CENTER });
    cellStyle(catT, k + 1, 4, { align: A.CENTER, color: c[2] ? DB_.red : DB_.sub });
    cellStyle(catT, k + 1, 5, { align: A.CENTER, color: c[3] ? DB_.yellow : DB_.sub });
  });

  /* ---------- on-page analysis ---------- */
  body.appendPageBreak();
  heading('On-page SEO analysis', 'Number of URLs affected by each problem. Green = none, red = error, yellow = warning, blue = notice.');
  for (let g = 0; g < ONPAGE_CARDS_.length; g += 3) {
    const group = ONPAGE_CARDS_.slice(g, g + 3);
    const maxItems = Math.max.apply(null, group.map(x => x[1].length));
    const rows = [];
    rows.push(group.map(cd => cd[0]).reduce((a, n) => a.concat([n, '']), []));
    for (let k = 0; k < maxItems; k++) rows.push(group.reduce((a, cd) => { const it = cd[1][k]; return a.concat(it ? [it[0], String(it[1] === '#sameAsH1' ? D.sameAsH1 : (D.counts[it[1]] || 0))] : ['', '']); }, []));
    const t = table(rows, { border: '#ffffff', borderWidth: 2, size: 9.5, widths: [125, 38, 125, 38, 125, 38] });
    group.forEach((cd, gi) => {
      cellStyle(t, 0, gi * 2, { bold: true, bg: '#e8f0fe', size: 10.5 });
      cellStyle(t, 0, gi * 2 + 1, { bg: '#e8f0fe' });
      cd[1].forEach((it, k) => {
        const n = it[1] === '#sameAsH1' ? D.sameAsH1 : (D.counts[it[1]] || 0);
        const sv = it[1] === '#sameAsH1' ? 'Notice' : (D.sevOf[it[1]] || (ISSUE_BY_ID_[it[1]] || {}).sev || 'Notice');
        cellStyle(t, k + 1, gi * 2, { bg: '#f8f9fa' });
        cellStyle(t, k + 1, gi * 2 + 1, { bg: n ? DB_.sev[sv] : DB_.green, color: '#ffffff', bold: true, align: A.CENTER });
      });
    });
  }

  /* ---------- what's new ---------- */
  heading("What's new", 'Changes since the previous audit of this website.');
  if (!D.hasPrev) para('This is the first audit of this website. Run the audit again later to see new and fixed issues.', { color: DB_.sub, italic: true });
  else if (!D.whatsNew.length) para('No changes since the previous audit.', { color: DB_.sub, italic: true });
  else {
    const wn = D.whatsNew.slice(0, 20);
    const t = table([['Issue', 'Severity', 'URLs now', 'Change', 'New URLs', 'Fixed URLs']].concat(wn.map(w => [w.name, w.sev, String(w.now), (w.change > 0 ? '▲ ' : w.change < 0 ? '▼ ' : '') + Math.abs(w.change), String(w.added), String(w.removed)])), { header: true, widths: [210, 60, 55, 55, 55, 55] });
    wn.forEach((w, k) => {
      cellStyle(t, k + 1, 1, { color: DB_.sev[w.sev], bold: true, align: A.CENTER });
      cellStyle(t, k + 1, 2, { align: A.CENTER });
      cellStyle(t, k + 1, 3, { color: w.change > 0 ? DB_.red : w.change < 0 ? DB_.green : DB_.sub, bold: true, align: A.CENTER });
      cellStyle(t, k + 1, 4, { color: w.added ? DB_.red : DB_.sub, align: A.CENTER });
      cellStyle(t, k + 1, 5, { color: w.removed ? DB_.green : DB_.sub, align: A.CENTER });
    });
  }

  /* ---------- top issues + action plan ---------- */
  body.appendPageBreak();
  heading('Top issues', 'The most important problems: errors first, then the warnings affecting the most URLs.');
  const ti = table([['Issue', 'Severity', 'URLs', 'Category', 'How to fix']].concat(D.top.map(t => [t.name, t.sev, String(t.urls), t.cat, t.fix])), { header: true, size: 9, widths: [150, 58, 40, 80, 190] });
  D.top.forEach((t, k) => {
    cellStyle(ti, k + 1, 0, { bold: true });
    cellStyle(ti, k + 1, 1, { bg: DB_.sev[t.sev], color: '#ffffff', bold: true, align: A.CENTER });
    cellStyle(ti, k + 1, 2, { bold: true, align: A.CENTER });
    cellStyle(ti, k + 1, 3, { color: DB_.sub });
    cellStyle(ti, k + 1, 4, { color: DB_.sub });
  });
  heading('Action plan', 'Suggested order of work.');
  D.top.slice(0, 10).forEach((t, k) => {
    const li = body.appendListItem(' ');
    li.setGlyphType(DocumentApp.GlyphType.NUMBER);
    runs(li.editAsText(), [[t.name, DB_.text, true], ['  (' + t.urls + ' URLs, ' + t.sev.toLowerCase() + ')  ', DB_.sev[t.sev]], [t.fix, DB_.sub]], 10);
    li.setSpacingAfter(4);
  });

  /* ---------- status codes, indexability, AI, history ---------- */
  heading('Status codes and indexability');
  const keys = Object.keys(D.status).sort();
  const smax = Math.max.apply(null, keys.map(k => D.status[k]).concat([1]));
  const scCol = { '2XX': DB_.green, '3XX': '#4285f4', '4XX': DB_.orange, '5XX': DB_.red };
  table([['Status', 'URLs', '']].concat(keys.map(k => [k, String(D.status[k]), barText(valueBarParts_(D.status[k], smax, 24, scCol[k] || DB_.sub))])), { header: true, headerBg: '#f1f3f4', headerColor: DB_.sub, widths: [120, 60, 240] });
  const ik = Object.keys(D.index).sort((a, b) => D.index[b] - D.index[a]);
  const imax = Math.max.apply(null, ik.map(k => D.index[k]).concat([1]));
  table([['Indexability', 'URLs', '']].concat(ik.map(k => [k, String(D.index[k]), barText(valueBarParts_(D.index[k], imax, 24, k === 'Indexable' ? DB_.green : DB_.yellow))])), { header: true, headerBg: '#f1f3f4', headerColor: DB_.sub, widths: [180, 60, 180] });

  heading('AI discoverability', 'Score ' + D.ai.score + '/100. Breakdown:');
  const aiT = table([['Component', 'Points', 'Max', 'Notes']].concat((D.ai.parts || []).map(p => [p[0], String(p[1]), String(p[2]), String(p[3] || '')])), { header: true, size: 9, widths: [160, 50, 40, 230] });
  (D.ai.parts || []).forEach((p, k) => cellStyle(aiT, k + 1, 1, { bold: true, align: A.CENTER, color: scoreColor_(p[2] ? p[1] / p[2] * 100 : 0) }));

  if (blobs.history && D.history.length > 1) {
    heading('Score history');
    const hp = body.appendParagraph('');
    hp.appendInlineImage(blobs.history).setWidth(420).setHeight(334);
    hp.setAlignment(A.CENTER);
  }

  /* ---------- appendix ---------- */
  heading('How the scores are calculated');
  [['SEO Score', 'Every crawled URL starts at 100 and loses 15 points per error type, 4 per warning type and 0.5 per notice type. The site score is the average page score minus up to 30 points for site-wide problems (robots.txt, sitemap, HTTPS). Grades: A ≥ 90, B ≥ 80, C ≥ 70, D ≥ 50, F < 50.'],
    ['Health Score', 'Percentage of crawled URLs with no errors.'],
    ['AI Discoverability', 'AI search bots allowed in robots.txt (25), server responds to AI bots (15), content visible without JavaScript (20), structured data (15), titles and meta descriptions (10), XML sitemap (5), llms.txt (5).']]
    .forEach(x => { const p = body.appendParagraph(' '); runs(p.editAsText(), [[x[0] + ': ', DB_.text, true], [x[1], DB_.sub]], 9.5); p.setSpacingAfter(5); });
  if (D.notes.length) { para('Notes from this audit', { bold: true, size: 10, before: 8 }); D.notes.forEach(n => para('• ' + n, { size: 9, color: DB_.sub, after: 2 })); }
  para('Generated by Website SEO Audit for Google Sheets · ' + stamp, { size: 8, italic: true, color: DB_.sub, before: 14, align: A.CENTER });

  // remove the empty first paragraph Google adds to new documents
  try { const first = body.getChild(0); if (first.getType() === DocumentApp.ElementType.PARAGRAPH && !first.asParagraph().getText()) first.removeFromParent(); } catch (e) { /* keep */ }
  doc.saveAndClose();

  // move into the exports folder and create Word + PDF copies
  const it = DriveApp.getFoldersByName('SEO Audit Exports');
  const folder = it.hasNext() ? it.next() : DriveApp.createFolder('SEO Audit Exports');
  DriveApp.getFileById(doc.getId()).moveTo(folder);
  const links = { doc: doc.getUrl() };
  ['docx', 'pdf'].forEach(fmt => {
    try {
      const r = UrlFetchApp.fetch('https://docs.google.com/document/d/' + doc.getId() + '/export?format=' + fmt, { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
      if (r.getResponseCode() === 200) links[fmt] = folder.createFile(r.getBlob().setName(title + '.' + fmt)).getUrl();
    } catch (e) { /* skip */ }
  });
  const html = HtmlService.createHtmlOutput('<div style="font-family:Arial;font-size:14px;line-height:1.7">' +
    '<p><b>Report ready</b> for ' + host + '</p>' +
    '<p>📄 <a target="_blank" href="' + links.doc + '">Open the Google Doc</a></p>' +
    (links.docx ? '<p>📝 <a target="_blank" href="' + links.docx + '">Download Microsoft Word (.docx)</a></p>' : '<p>Word copy unavailable: in the Google Doc use File &gt; Download &gt; Microsoft Word.</p>') +
    (links.pdf ? '<p>📕 <a target="_blank" href="' + links.pdf + '">Download PDF</a></p>' : '') +
    '<p style="color:#5f6368;font-size:12px">Saved in Google Drive &gt; SEO Audit Exports.</p></div>').setWidth(430).setHeight(250);
  SpreadsheetApp.getUi().showModalDialog(html, 'Dashboard report');
}

function pctS_(n, tot) { return tot ? Math.round(n / tot * 100) + '%' : '0%'; }
