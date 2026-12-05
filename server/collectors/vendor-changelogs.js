/**
 * RaPiSys — vendor release notes for packages that ship no Debian changelog
 * ------------------------------------------------------------------------
 * Some vendor apt repos publish packages with nothing in /usr/share/doc and no
 * `Changelogs:` field in their Release file, so apt has nothing to give us.
 * For those we read the vendor's own published release notes and convert them
 * into Debian changelog text, so the Updates changelog view (version list,
 * new-entry highlighting, release date, CVE count) works unchanged.
 *
 * Two ways a package gets a source:
 *  - VENDOR_CHANGELOGS: known vendors, tried before apt (apt has nothing).
 *  - discovery: when apt finds no changelog and the package's Homepage is a
 *    GitHub repository, that repository's releases feed. This is the public
 *    Atom feed on github.com, not the REST API, so it does not use the
 *    shared 60/h unauthenticated API budget.
 *
 * Every source is a fixed HTTPS URL (Docker's engine page varies only by
 * the candidate's major version); package names never reach a URL
 * except as a GitHub owner/repo taken from apt's own Homepage field.
 */

const githubReleases = (repo, extra = {}) => ({
  url: `https://github.com/${repo}/releases.atom`, format: 'github-atom', source: 'github.com', ...extra,
});

const DOCKER = { maintainer: 'Docker <support@docker.com>' };
const DOCKER_ENGINE = {
  // apt's candidate is "5:29.10.1-1~debian.13~trixie"; the page is per major.
  url: (candidate) => {
    const m = String(candidate || '').replace(/^\d+:/, '').match(/^(\d{1,4})\./);
    return m ? `https://docs.docker.com/engine/release-notes/${m[1]}.md` : null;
  },
  format: 'heading-version-md',
  source: 'docs.docker.com',
  ...DOCKER,
};

export const VENDOR_CHANGELOGS = {
  // Anthropic's apt repo ships only a copyright file. The official release
  // notes are Markdown: one `**vX.Y.Z**` line per release, an ISO date line,
  // then paragraphs and `**General**` / `**Code**` / ... sections.
  'claude-desktop': {
    url: 'https://claude.com/docs/cowork/changelog.md',
    format: 'bold-version-md',
    maintainer: 'Anthropic PBC <support@anthropic.com>',
    source: 'claude.com',
  },
  // Tailscale's package has no /usr/share/doc at all, and its GitHub releases
  // only point at tailscale.com/changelog. That page's RSS feed has one item
  // per client release titled "Tailscale vX.Y.Z" (other products, such as
  // the Kubernetes operator, carry their own titles and are skipped).
  tailscale: {
    url: 'https://tailscale.com/changelog/index.xml',
    format: 'rss',
    titleRe: /^Tailscale v?(\d+(?:\.\d+)+)$/,
    maintainer: 'Tailscale Inc <info@tailscale.com>',
    source: 'tailscale.com',
  },
  // GitHub CLI's Homepage is cli.github.com, so discovery can't find it.
  gh: githubReleases('cli/cli', { maintainer: 'GitHub <opensource@github.com>' }),
  // Docker's packages ship a stub changelog ("* Version: v29.10.1"), so the
  // vendor notes replace it. Engine notes live in Docker's docs, one page per
  // major version (`## 29.10.1` entries with dated Security/Bug fix sections,
  // CVEs included); the plugins and containerd publish GitHub releases.
  'docker-ce': DOCKER_ENGINE,
  'docker-ce-cli': DOCKER_ENGINE,
  'docker-ce-rootless-extras': DOCKER_ENGINE,
  'containerd.io': githubReleases('containerd/containerd', DOCKER),
  'docker-buildx-plugin': githubReleases('docker/buildx', DOCKER),
  'docker-compose-plugin': githubReleases('docker/compose', DOCKER),
  'docker-model-plugin': githubReleases('docker/model-runner', DOCKER),
};

export function hasVendorChangelog(pkg) {
  return Object.prototype.hasOwnProperty.call(VENDOR_CHANGELOGS, String(pkg || ''));
}

/**
 * A releases-feed source for a package whose apt Homepage is a GitHub repo
 * (https://github.com/<owner>/<repo>[/...]). Null for anything else.
 */
export function discoverSource(homepage, maintainer) {
  const m = String(homepage || '').match(/^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100})(?:[/#?]|$)/);
  if (!m) return null;
  const repo = m[2].replace(/\.git$/, '');
  if (!repo || repo === '.' || repo === '..') return null;
  return githubReleases(`${m[1]}/${repo}`, maintainer ? { maintainer } : {});
}

// --- text helpers -----------------------------------------------------------

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…', mdash: '-', ndash: '-' };
function decodeEntities(s) {
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : all;
    }
    return ENTITIES[e.toLowerCase()] ?? all;
  });
}
const unCdata = (s) => String(s || '').replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1');
const xmlText = (s) => decodeEntities(unCdata(s)).trim();
const tagOf = (block, name) => { const m = block.match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, 'i')); return m ? m[1] : ''; };
const isoDay = (s) => { const t = Date.parse(String(s || '').trim()); return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : null; };

// Inline Markdown to plain text: links keep their text, bold markers go.
function plainInline(s) {
  return String(s)
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1');
}

function tidy(out) {
  const r = [];
  for (const l of out) { if (l === '' && (r.length === 0 || r[r.length - 1] === '')) continue; r.push(l); }
  while (r.length && r[r.length - 1] === '') r.pop();
  return r;
}

// Markdown body lines -> indented Debian changelog lines.
export function markdownToDebianLines(lines) {
  const out = [];
  for (const raw of lines) {
    let line = String(raw).replace(/\s+$/, '')
      .replace(/<[^>]+>/g, '')                       // inline HTML such as <em>
      .replace(/^>\s?/, '')                          // blockquote marker
      .replace(/^\[!([A-Z]+)\]$/, '$1:');            // GitHub-style alert label
    if (!line.trim()) { out.push(''); continue; }
    // an indented line right after a bullet continues that bullet
    if (/^\s{2,}\S/.test(line) && !/^\s*[*-]\s/.test(line) && out.length && /^\s+[*-] /.test(out[out.length - 1])) {
      out.push(`${out[out.length - 1].match(/^\s+/)[0]}  ${plainInline(line.trim())}`);
      continue;
    }
    const section = line.match(/^\*\*([^*]+)\*\*\s*$/) || line.match(/^#{1,6}\s+(.*)$/);
    if (section) { out.push(`  [ ${plainInline(section[1]).trim()} ]`); continue; }
    const bullet = line.match(/^(\s*)[*-]\s+(.*)$/);
    if (bullet) {
      const depth = Math.floor(bullet[1].replace(/\t/g, '  ').length / 2);
      out.push(depth ? `${'  '.repeat(depth + 1)}- ${plainInline(bullet[2])}` : `  * ${plainInline(bullet[2])}`);
      continue;
    }
    out.push(`  ${plainInline(line.trim())}`);
  }
  return tidy(out);
}

// Release-note HTML (feeds) -> indented Debian changelog lines. Headings
// become "[ Title ]", list items bullets (nested ones dashes), paragraphs
// plain lines; every other tag is dropped and its text kept.
export function htmlToDebianLines(html) {
  const out = [];
  let depth = 0, buf = '', bullet = false;
  const flush = () => {
    const t = decodeEntities(buf).replace(/\s+/g, ' ').trim();
    buf = '';
    if (!t) { bullet = false; return; }
    out.push(bullet ? (depth > 1 ? `${'  '.repeat(depth)}- ${t}` : `  * ${t}`) : `  ${t}`);
    bullet = false;
  };
  const re = /<(\/?)([a-z][a-z0-9]*)\b[^>]*?>|([^<]+)/gi;
  let m;
  while ((m = re.exec(String(html || '')))) {
    if (m[3] != null) { buf += m[3]; continue; }
    const close = m[1] === '/'; const tag = m[2].toLowerCase();
    if (/^h[1-6]$/.test(tag)) {
      if (!close) { flush(); } else {
        const t = decodeEntities(buf).replace(/\s+/g, ' ').trim(); buf = '';
        if (t) { if (out.length) out.push(''); out.push(`  [ ${t} ]`); }
      }
    } else if (tag === 'ul' || tag === 'ol') { flush(); depth = Math.max(0, depth + (close ? -1 : 1)); if (close && depth === 0) out.push(''); }
    else if (tag === 'li') { flush(); if (!close) bullet = true; }
    else if (tag === 'p' || tag === 'div' || tag === 'pre' || tag === 'blockquote') { flush(); if (close && depth === 0) out.push(''); }
    else if (tag === 'br') { flush(); }
  }
  flush();
  return tidy(out);
}

// --- format readers: text -> [{ version, date, body: debianLines[] }] -------

const BOLD_LINE_RE = /^\*\*([^*]+)\*\*\s*$/;
const VERSION_RE = /^\*\*v(\d+(?:\.\d+)+)\*\*\s*$/;
const DATE_RE = /^(\d{4}-\d{2}-\d{2})\s*$/;

/**
 * Bold-version Markdown (Claude Desktop): a top-level block is a bold line
 * followed by a date line; blocks whose bold line isn't a version
 * (announcements such as "Coming soon: ...") end the previous entry and are
 * skipped. Returns raw Markdown lines per entry.
 */
export function parseBoldVersionMarkdown(md) {
  const lines = String(md || '').replace(/\r\n?/g, '\n').split('\n');
  const nextNonBlank = (i) => { for (let j = i + 1; j < lines.length; j++) if (lines[j].trim()) return j; return -1; };
  const entries = [];
  let cur = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (BOLD_LINE_RE.test(line)) {
      const n = nextNonBlank(i);
      const dateM = n >= 0 ? lines[n].match(DATE_RE) : null;
      const ver = line.match(VERSION_RE);
      if (ver || dateM) {
        cur = ver ? { version: ver[1], date: dateM ? dateM[1] : null, lines: [] } : null;
        if (cur) entries.push(cur);
        if (dateM) i = n;
        continue;
      }
    }
    if (cur) cur.lines.push(line);
  }
  return entries;
}

/**
 * Heading-version Markdown (Docker's engine notes): `## X.Y.Z` starts an
 * entry, a date (bare or wrapped in HTML such as <em>) in its first lines is
 * the release date, `###` sub-headings are sections. Any other `##` heading
 * ends the entry.
 */
export function parseHeadingVersionMarkdown(md) {
  const entries = [];
  let cur = null;
  for (const line of String(md || '').replace(/\r\n?/g, '\n').split('\n')) {
    const h2 = line.match(/^##\s+(.*?)\s*$/);
    if (h2) {
      const v = h2[1].replace(/^v/, '').match(/^(\d+(?:\.\d+)+)$/);
      cur = v ? { version: v[1], date: null, lines: [] } : null;
      if (cur) entries.push(cur);
      continue;
    }
    if (!cur) continue;
    if (!cur.date && !cur.lines.some((l) => l.trim() && !DATE_LINE_RE.test(l))) {
      const d = line.match(DATE_LINE_RE);
      if (d) { cur.date = d[1]; continue; }
    }
    cur.lines.push(line);
  }
  return entries;
}
const DATE_LINE_RE = /^\s*(?:<[^>]+>\s*)*(\d{4}-\d{2}-\d{2})\s*(?:<\/[^>]+>\s*)*$/;

// RSS 2.0: items whose title matches cfg.titleRe (group 1 = version).
export function parseRssReleases(xml, titleRe) {
  const out = [];
  for (const [, item] of String(xml || '').matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
    const m = xmlText(tagOf(item, 'title')).match(titleRe);
    if (!m) continue;
    out.push({ version: m[1], date: isoDay(xmlText(tagOf(item, 'pubDate'))), body: htmlToDebianLines(xmlText(tagOf(item, 'description'))) });
  }
  return out;
}

// Version from a release tag: "v1.2.3", "telegraf-1.2.3", "release/1.2.3".
export function versionFromTag(tag) {
  const m = String(tag || '').match(/(\d+(?:\.\d+)+(?:[-.~+]?[0-9A-Za-z.]*)?)$/);
  return m ? m[1] : null;
}

// Pre-release tags (rc, beta, ...) are not what apt installs.
const PRERELEASE_RE = /(?:^|[-.~+_])(?:rc|beta|alpha|pre|preview|dev|nightly)\.?\d*$/i;

// GitHub releases Atom feed (newest 10 releases), pre-releases skipped.
export function parseGithubAtom(xml) {
  const out = [];
  for (const [, entry] of String(xml || '').matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)) {
    const href = (entry.match(/<link\b[^>]*href="([^"]+)"/i) || [])[1] || '';
    const tag = decodeURIComponent((href.match(/\/releases\/tag\/([^/?#]+)/) || [])[1] || '') || xmlText(tagOf(entry, 'title'));
    const version = versionFromTag(tag);
    if (!version || PRERELEASE_RE.test(version)) continue;
    const date = isoDay(xmlText(tagOf(entry, 'updated')));
    out.push({ version, date, body: htmlToDebianLines(xmlText(tagOf(entry, 'content'))) });
  }
  return out;
}

function readEntries(cfg, text) {
  if (cfg.format === 'bold-version-md') return parseBoldVersionMarkdown(text).map((e) => ({ version: e.version, date: e.date, body: markdownToDebianLines(e.lines) }));
  if (cfg.format === 'heading-version-md') return parseHeadingVersionMarkdown(text).map((e) => ({ version: e.version, date: e.date, body: markdownToDebianLines(e.lines) }));
  if (cfg.format === 'rss') return parseRssReleases(text, cfg.titleRe);
  if (cfg.format === 'github-atom') return parseGithubAtom(text);
  return [];
}

// --- Debian changelog output ------------------------------------------------

function trailerDate(day) {
  const t = Date.parse(`${day}T00:00:00Z`);
  return Number.isFinite(t) ? new Date(t).toUTCString().replace(/GMT$/, '+0000') : null;
}

/**
 * Render entries as Debian changelog text:
 *   pkg (1.2.3) stable; release notes from <source>
 *
 *     * ...
 *
 *    -- Maintainer <mail>  Tue, 01 Dec 2026 00:00:00 +0000
 */
export function entriesToDebianChangelog(entries, { pkg, maintainer, source }) {
  const who = maintainer || `${source} <noreply@${source}>`;
  return entries.map((e) => {
    const when = e.date ? trailerDate(e.date) : null;
    return [
      `${pkg} (${e.version}) stable; release notes from ${source}`,
      '',
      ...(e.body && e.body.length ? e.body : ['  * No details published.']),
      '',
      ...(when ? [` -- ${who}  ${when}`, ''] : []),
    ].join('\n');
  }).join('\n').replace(/\n+$/, '\n');
}

// Numeric compare of dotted versions ("2.4.10" > "2.4.9"); suffixes ignored.
export function compareDotted(a, b) {
  const pa = String(a).split(/[^0-9.]/)[0].split('.').map(Number);
  const pb = String(b).split(/[^0-9.]/)[0].split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}

/**
 * Fetch and convert release notes. `source` overrides the registry (used for
 * discovered GitHub repos). `keep(version)` filters entries (the collector
 * drops versions newer than apt's candidate); `limit` caps the count.
 * Resolves to { changelog, versions, url } or null when no entry is usable.
 */
export async function fetchVendorChangelog(pkg, { source = null, candidate = null, fetchImpl = globalThis.fetch, keep = null, limit = 30, timeoutMs = 15000 } = {}) {
  const cfg = source || VENDOR_CHANGELOGS[pkg];
  if (!cfg || typeof fetchImpl !== 'function') return null;
  // a URL can depend on apt's candidate (Docker: one page per major version)
  const url = typeof cfg.url === 'function' ? cfg.url(candidate) : cfg.url;
  if (!url) return null;
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs), headers: { Accept: 'text/markdown, application/rss+xml, application/atom+xml, text/xml;q=0.9, text/plain;q=0.8' } });
  if (!res || !res.ok) throw new Error(`release notes fetch failed (HTTP ${res ? res.status : '?'})`);
  const text = await res.text();
  if (text.length > 8 * 1024 * 1024) throw new Error('release notes too large');
  // newest first by version: feeds can interleave release branches
  // (containerd publishes 2.4.x and 2.3.x side by side)
  let entries = readEntries(cfg, text).sort((a, b) => compareDotted(b.version, a.version));
  if (keep) entries = entries.filter((e) => keep(e.version));
  entries = entries.slice(0, limit);
  if (!entries.length) return null;
  return { changelog: entriesToDebianChangelog(entries, { pkg, ...cfg }), versions: entries.map((e) => e.version), newestVersion: entries[0].version, url };
}
