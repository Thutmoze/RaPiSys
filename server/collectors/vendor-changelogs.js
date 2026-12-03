/**
 * RaPiSys — vendor release notes for packages that ship no Debian changelog
 * ------------------------------------------------------------------------
 * Some vendor apt repos publish packages with nothing in /usr/share/doc and no
 * `Changelogs:` field in their Release file, so apt has nothing to give us.
 * For those we read the vendor's own published release notes and convert them
 * into Debian changelog text, so the Updates changelog view (version list,
 * new-entry highlighting, release date, CVE count) works unchanged.
 *
 * Only packages listed here are fetched, each from one fixed HTTPS URL.
 */

export const VENDOR_CHANGELOGS = {
  // Anthropic's apt repo ships only a copyright file. The official release
  // notes are published as Markdown: one `**vX.Y.Z**` line per release, an ISO
  // date line, then paragraphs and `**General**` / `**Code**` / ... sections.
  'claude-desktop': {
    url: 'https://claude.com/docs/cowork/changelog.md',
    format: 'bold-version-md',
    maintainer: 'Anthropic PBC <support@anthropic.com>',
    source: 'claude.com',
  },
};

export function hasVendorChangelog(pkg) {
  return Object.prototype.hasOwnProperty.call(VENDOR_CHANGELOGS, String(pkg || ''));
}

const VERSION_RE = /^\*\*v(\d+(?:\.\d+)+)\*\*\s*$/;
const BOLD_LINE_RE = /^\*\*([^*]+)\*\*\s*$/;
const DATE_RE = /^(\d{4}-\d{2}-\d{2})\s*$/;

// Inline Markdown to plain text: links keep their text, bold markers go.
function plainInline(s) {
  return String(s)
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1');
}

/**
 * Parse the bold-version Markdown into entries, newest first:
 * [{ version, date, lines }]. A top-level block is a bold line followed by a
 * date line; blocks whose bold line isn't a version (announcements such as
 * "Coming soon: ...") end the previous entry and are skipped.
 */
export function parseBoldVersionMarkdown(md) {
  const lines = String(md || '').replace(/\r\n?/g, '\n').split('\n');
  const nextNonBlank = (i) => { for (let j = i + 1; j < lines.length; j++) if (lines[j].trim()) return j; return -1; };
  const entries = [];
  let cur = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const bold = line.match(BOLD_LINE_RE);
    if (bold) {
      const n = nextNonBlank(i);
      const dateM = n >= 0 ? lines[n].match(DATE_RE) : null;
      const ver = line.match(VERSION_RE);
      if (ver || dateM) {                       // a top-level block starts here
        cur = ver ? { version: ver[1], date: dateM ? dateM[1] : null, lines: [] } : null;
        if (cur) entries.push(cur);
        if (dateM) i = n;                       // the date line is consumed
        continue;
      }
    }
    if (cur) cur.lines.push(line);
  }
  return entries;
}

// One entry's body as indented Debian changelog lines.
function bodyToDebian(lines) {
  const out = [];
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim()) { if (out.length && out[out.length - 1] !== '') out.push(''); continue; }
    const section = line.match(BOLD_LINE_RE);
    if (section) { out.push(`  [ ${plainInline(section[1]).trim()} ]`); continue; }
    const bullet = line.match(/^(\s*)[*-]\s+(.*)$/);
    if (bullet) {
      const depth = Math.floor(bullet[1].replace(/\t/g, '  ').length / 2);
      out.push(depth ? `${'  '.repeat(depth + 1)}- ${plainInline(bullet[2])}` : `  * ${plainInline(bullet[2])}`);
      continue;
    }
    if (/^#{1,6}\s/.test(line)) { out.push(`  [ ${plainInline(line.replace(/^#+\s*/, '')).trim()} ]`); continue; }
    out.push(`  ${plainInline(line.trim())}`);
  }
  while (out.length && out[0] === '') out.shift();
  while (out.length && out[out.length - 1] === '') out.pop();
  return out;
}

// RFC 2822 date for the trailer line, from an ISO day (midnight UTC).
function trailerDate(isoDay) {
  const t = Date.parse(`${isoDay}T00:00:00Z`);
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
  return entries.map((e) => {
    const body = bodyToDebian(e.lines);
    const when = e.date ? trailerDate(e.date) : null;
    return [
      `${pkg} (${e.version}) stable; release notes from ${source}`,
      '',
      ...(body.length ? body : ['  * No details published.']),
      '',
      ...(when ? [` -- ${maintainer}  ${when}`, ''] : []),
    ].join('\n');
  }).join('\n').replace(/\n+$/, '\n');
}

/**
 * Fetch and convert a vendor changelog. `keep(version)` filters entries
 * (the collector drops versions newer than apt's candidate, which apt can't
 * install yet); `limit` caps how many entries are returned.
 * Resolves to { changelog, newestVersion } or null when nothing usable came back.
 */
export async function fetchVendorChangelog(pkg, { fetchImpl = globalThis.fetch, keep = null, limit = 30, timeoutMs = 15000 } = {}) {
  const cfg = VENDOR_CHANGELOGS[pkg];
  if (!cfg || typeof fetchImpl !== 'function') return null;
  const res = await fetchImpl(cfg.url, { signal: AbortSignal.timeout(timeoutMs), headers: { Accept: 'text/markdown, text/plain;q=0.9' } });
  if (!res || !res.ok) throw new Error(`release notes fetch failed (HTTP ${res ? res.status : '?'})`);
  const text = await res.text();
  if (text.length > 8 * 1024 * 1024) throw new Error('release notes too large');
  let entries = parseBoldVersionMarkdown(text);
  if (keep) entries = entries.filter((e) => keep(e.version));
  entries = entries.slice(0, limit);
  if (!entries.length) return null;
  return { changelog: entriesToDebianChangelog(entries, { pkg, ...cfg }), newestVersion: entries[0].version, url: cfg.url };
}
