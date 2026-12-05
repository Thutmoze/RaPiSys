/**
 * RaPiSys — software update collector (F8)
 * ----------------------------------------
 * Thin wrapper over the host agent's apt/eeprom ops. The agent already does
 * the privileged work (apt-get update / list --upgradable with security +
 * kernel tagging / changelog / upgrade with live streaming / rpi-eeprom).
 */

import { agentCall, agentConfigured } from '../core/agent-client.js';
import { hasVendorChangelog, discoverSource, fetchVendorChangelog } from './vendor-changelogs.js';

// Header of a changelog converted from vendor notes (vendor-changelogs.js).
const VENDOR_MARK_RE = /^\S+ \([^)]+\) stable; release notes from /m;

// --- Debian version comparison (dpkg algorithm, sufficient subset) ----------
function parseVer(v) {
  v = String(v || '').trim();
  let epoch = null; const ci = v.indexOf(':');   // null = epoch omitted in this string
  if (ci >= 0) { epoch = parseInt(v.slice(0, ci), 10) || 0; v = v.slice(ci + 1); }
  let upstream = v, revision = '';
  const di = v.lastIndexOf('-');
  if (di >= 0) { upstream = v.slice(0, di); revision = v.slice(di + 1); }
  return { epoch, upstream, revision };
}
function cmpPart(a, b) {
  a = a || ''; b = b || ''; let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    let nd = '', md = '';
    while (i < a.length && !/\d/.test(a[i])) nd += a[i++];
    while (j < b.length && !/\d/.test(b[j])) md += b[j++];
    if (nd !== md) {
      for (let k = 0; k < Math.max(nd.length, md.length); k++) {
        const ca = nd[k] || '', cb = md[k] || '';
        if (ca === cb) continue;
        if (ca === '~') return -1;
        if (cb === '~') return 1;
        const oa = ca === '' ? 0 : (/[a-zA-Z]/.test(ca) ? ca.charCodeAt(0) : ca.charCodeAt(0) + 256);
        const ob = cb === '' ? 0 : (/[a-zA-Z]/.test(cb) ? cb.charCodeAt(0) : cb.charCodeAt(0) + 256);
        return oa < ob ? -1 : 1;
      }
    }
    let na = '', ma = '';
    while (i < a.length && /\d/.test(a[i])) na += a[i++];
    while (j < b.length && /\d/.test(b[j])) ma += b[j++];
    const ia = parseInt(na || '0', 10), ib = parseInt(ma || '0', 10);
    if (ia !== ib) return ia < ib ? -1 : 1;
  }
  return 0;
}
// Pick the highest-severity urgency mentioned in a changelog window (a single
// version's notes can hold several urgency= markers; the security one wins).
const URGENCY_RANK = { emergency: 4, critical: 3, high: 2, medium: 1, low: 0 };
function highestUrgency(text) {
  const all = [...String(text || '').matchAll(/urgency=(\w+)/gi)].map((m) => m[1].toLowerCase());
  if (!all.length) return null;
  return all.sort((a, b) => (URGENCY_RANK[b] ?? -1) - (URGENCY_RANK[a] ?? -1))[0];
}

// The candidate's release date is the trailer date of the TOP (newest) entry in
// its changelog: a line like " -- Maintainer <email>  Thu, 26 Jun 2026 …". We
// take the first such line and parse it to epoch ms; null if unparseable.
function parseChangelogReleaseDate(text) {
  const m = String(text || '').match(/^ -- .+?<[^>]*>\s{2,}(.+?)\s*$/m);
  if (!m) return null;
  const t = Date.parse(m[1]);
  return Number.isFinite(t) ? t : null;
}

function vercmp(x, y, defaultEpoch = 0) {
  const a = parseVer(x), b = parseVer(y);
  // Changelog entry headers often omit the epoch; inherit the candidate's so
  // an epoch-less security sub-block isn't mistaken for an older release.
  const ea = a.epoch == null ? defaultEpoch : a.epoch;
  const eb = b.epoch == null ? defaultEpoch : b.epoch;
  if (ea !== eb) return ea < eb ? -1 : 1;
  const u = cmpPart(a.upstream, b.upstream); if (u) return u;
  return cmpPart(a.revision, b.revision);
}

// Return only the changelog entries that are NEWER than the installed version.
// This is the correct, uniform rule: a CVE/security marker only matters if it
// belongs to a version you don't yet have. Entries at or below the installed
// version describe fixes you already received (or never needed).
export function newerThanInstalledWindow(text, installedVersion, candidateVersion) {
  const body = String(text || '');
  if (!installedVersion) return body;            // unknown — fall back to full
  // Default epoch for epoch-less changelog headers: take it from whichever of
  // the candidate/installed versions actually carries an epoch (the .deb
  // filename that candidateVersion is derived from DROPS the epoch, so the
  // installed version is the reliable source).
  const candE = parseVer(candidateVersion).epoch;
  const instE = parseVer(installedVersion).epoch;
  const defaultEpoch = (candE != null ? candE : (instE != null ? instE : 0));
  const lines = body.split('\n');
  const headerRe = /^\S+\s+\(([^)]+)\)/;
  const keep = [];
  let include = true;
  for (const line of lines) {
    const m = line.match(headerRe);
    // entries that omit the epoch inherit defaultEpoch; the installed version
    // we compare against also uses it if IT is epoch-less.
    if (m) { include = vercmp(m[1], installedVersion, defaultEpoch) > 0; }
    if (include) keep.push(line);
  }
  return keep.join('\n');
}

/**
 * True when the candidate differs from the installed version ONLY by a binNMU
 * suffix — i.e. this upgrade is a binary-only rebuild, not new software.
 *
 * Debian's build daemons append +b1, +b2, … when they recompile a package
 * without any source change, typically because a library it links against
 * bumped its soname and every dependent had to be rebuilt against it. The
 * whole GnuPG set moving from 2.4.7-21+deb13u1+b3 to +b4 in one go is the
 * classic shape. These upgrades are worth installing — the old binaries link
 * against a library the archive no longer ships — but nothing about the
 * program's behaviour changes, so they carry no changelog entry, no CVEs and
 * no urgency, and users reasonably wonder why the row is there at all.
 *
 * Strip the suffix from both sides: if what remains is identical, the rebuild
 * counter is the only difference. Note this is deliberately narrow — it does
 * NOT treat Raspberry Pi's +rptN rebuilds the same way, since those DO carry
 * source patches.
 */
export function isBinNmuRebuild(installedVersion, candidateVersion) {
  const inst = String(installedVersion || '');
  const cand = String(candidateVersion || '');
  if (!inst || !cand || inst === cand) return false;
  const strip = (v) => v.replace(/\+b\d+$/, '');
  // The candidate must actually carry a binNMU suffix, or nothing was rebuilt.
  if (!/\+b\d+$/.test(cand)) return false;
  return strip(inst) === strip(cand);
}

/**
 * Packages whose new version only takes effect after a reboot: the kernel,
 * the GPU firmware and bootloader images in /boot/firmware, and the EEPROM
 * updater (it stages the new bootloader for the next boot). Shown as the
 * "reboot" tag before install; what is actually pending afterwards comes
 * from the host (see services/reboot-status.js), not from this list.
 *
 * Deliberately not libc6/systemd/dbus: their maintainer scripts re-execute
 * PID 1, so afterwards only individual programs run old code, which the
 * page reports as "restart recommended". Tagging them "reboot" promised
 * something the banner then contradicted.
 */
const REBOOT_PKG_RE = /^(linux-image-|raspberrypi-kernel$|raspberrypi-bootloader$|raspi-firmware$|rpi-eeprom$)/;
export function needsReboot(pkg) {
  return REBOOT_PKG_RE.test(String(pkg || ''));
}

/**
 * Parse `apt-get -s` output into the packages it would change:
 *   Inst name [old] (new Origin [arch])   -> upgrade (or install when no [old])
 *   Remv name [old]                       -> remove
 */
export function parseAptPlan(plan) {
  const out = [];
  for (const line of String(plan || '').split('\n')) {
    let m;
    if ((m = line.match(/^Inst\s+(\S+)(?:\s+\[([^\]]+)\])?(?:\s+\((\S+))?/))) {
      out.push({ name: m[1], action: m[2] ? 'upgrade' : 'install', from: m[2] || null, to: m[3] || null });
    } else if ((m = line.match(/^Remv\s+(\S+)(?:\s+\[([^\]]+)\])?/))) {
      out.push({ name: m[1], action: 'remove', from: m[2] || null, to: null });
    }
  }
  return out;
}

// Names from a Depends-style field: "a (>= 1), b | c:any, d [arm64]" -> [a, b, c, d]
function depNames(field) {
  return String(field || '').split(/[,|]/)
    .map((s) => s.trim().split(/[\s(\[]/)[0].replace(/:\S+$/, ''))
    .filter(Boolean);
}

/**
 * Parse `apt-cache show --no-all-versions` stanzas into
 * { name: { summary, depends: Set, recommends: Set } }.
 * Continuation lines (leading space) belong to the previous field; only the
 * first Description line (the summary) is kept.
 */
export function parseAptCacheShow(text) {
  const info = {};
  for (const stanza of String(text || '').split(/\n\s*\n/)) {
    const f = {};
    let key = null;
    for (const line of stanza.split('\n')) {
      const m = line.match(/^([A-Za-z][A-Za-z0-9-]*):\s?(.*)$/);
      if (m) { key = m[1]; f[key] = m[2]; }
      else if (key && /^\s/.test(line) && !/^Description/.test(key)) f[key] += ' ' + line.trim();
    }
    const name = f.Package;
    if (!name || info[name]) continue;   // first stanza = candidate version
    info[name] = {
      summary: (f.Description || f['Description-en'] || '').trim(),
      depends: new Set([...depNames(f.Depends), ...depNames(f['Pre-Depends'])]),
      recommends: new Set(depNames(f.Recommends)),
    };
  }
  return info;
}

/**
 * Enrich a parsed plan with summaries and, for each package the user did NOT
 * select, which other plan packages pull it in. apt's dry run doesn't say why
 * a package is included, so this is inferred from the candidate records of
 * the other packages in the same plan: a hard dependency wins over a
 * Recommends. Packages nothing in the plan points at get an empty list.
 */
export function describePlan(items, info, selected = []) {
  const sel = new Set(selected);
  const changing = items.filter((i) => i.action !== 'remove');
  return items.map((it) => {
    const own = info[it.name];
    const out = { ...it, summary: own ? own.summary : null, requiredBy: [], reboot: needsReboot(it.name) };
    if (sel.has(it.name) || it.action === 'remove') return out;
    const hard = [], soft = [];
    for (const o of changing) {
      if (o.name === it.name || !info[o.name]) continue;
      if (info[o.name].depends.has(it.name)) hard.push(o.name);
      else if (info[o.name].recommends.has(it.name)) soft.push(o.name);
    }
    out.requiredBy = [...hard.map((n) => ({ name: n, recommends: false })), ...soft.map((n) => ({ name: n, recommends: true }))];
    return out;
  });
}

/**
 * Turn a Debian long description (the continuation lines of Description, one
 * leading space already stripped) into blocks: a string is a paragraph, an
 * array is a bullet list. " ." separates paragraphs; "* ", "- ", "+ " and
 * "o " start bullets, and a deeper-indented line continues the last bullet.
 */
export function parseLongDescription(lines) {
  const blocks = [];
  let para = [], list = null;
  const flushPara = () => { if (para.length) blocks.push(para.join(' ')); para = []; };
  const flushList = () => { if (list) blocks.push(list); list = null; };
  for (const raw of lines) {
    if (raw.trim() === '.') { flushPara(); flushList(); continue; }
    const b = raw.match(/^\s*[*\-+o]\s+(.*)$/);
    if (b) { flushPara(); (list ||= []).push(b[1].trim()); continue; }
    if (list && /^\s{2,}\S/.test(raw)) { list[list.length - 1] += ' ' + raw.trim(); continue; }
    flushList();
    if (raw.trim()) para.push(raw.trim());
  }
  flushPara(); flushList();
  return blocks;
}

/** Package names from `apt-cache rdepends` output, minus `pkg` itself. */
function parseRdepends(text, pkg) {
  const out = new Set();
  let inList = false;
  for (const line of String(text || '').split('\n')) {
    if (/^Reverse Depends:/.test(line)) { inList = true; continue; }
    if (!inList) continue;
    const name = line.trim().replace(/^\|/, '').replace(/:[a-z0-9]+$/, '');
    if (name && name !== pkg) out.add(name);
  }
  return [...out];
}

/**
 * Build the Updates "About" panel payload from the agent's apt.pkgInfo output:
 * the candidate record from `apt-cache show`, `apt-cache rdepends --installed`,
 * `apt-mark showmanual`, and the candidate's archive host.
 */
export function parsePackageAbout(pkg, raw = {}) {
  const stanza = String(raw.show || '').split(/\n\s*\n/)[0] || '';
  const f = {}, descLines = [];
  let key = null;
  for (const line of stanza.split('\n')) {
    const m = line.match(/^([A-Za-z][A-Za-z0-9-]*):\s?(.*)$/);
    if (m) { key = m[1]; f[key] = m[2]; continue; }
    if (key && /^ /.test(line)) {
      if (/^Description(-[a-z_A-Z]+)?$/.test(key)) descLines.push(line.slice(1));
      else f[key] += ' ' + line.trim();
    }
  }
  if (!f.Package) return null;
  const manualSet = new Set(String(raw.manual || '').split('\n').map((l) => l.trim().replace(/:[a-z0-9]+$/, '')).filter(Boolean));
  const requiredBy = parseRdepends(raw.rdepends, pkg);
  const host = raw.origin || null;
  const origin = !host ? null
    : /(^|\.)raspberrypi\.(com|org)$/i.test(host) ? 'raspberrypi'
    : /(^|\.)debian\.org$/i.test(host) ? 'debian' : 'other';
  const kb = parseInt(f['Installed-Size'], 10);
  const homepage = /^https?:\/\/\S+$/i.test(f.Homepage || '') ? f.Homepage : null;
  return {
    package: pkg,
    version: f.Version || null,
    summary: (f.Description || f['Description-en'] || '').trim(),
    description: parseLongDescription(descLines),
    essential: /^yes$/i.test(f.Essential || ''),
    protected: /^yes$/i.test(f.Protected || ''),
    priority: f.Priority || null,
    section: f.Section || null,
    source: (f.Source || f.Package).split(/\s/)[0],
    maintainer: (f.Maintainer || '').replace(/\s*<[^>]*>/g, '').trim() || null,
    installedSize: Number.isFinite(kb) ? kb * 1024 : null,
    homepage,
    origin, originHost: host,
    manual: manualSet.has(pkg),
    requiredByCount: requiredBy.length,
    requiredBy: requiredBy.slice(0, 200),
    manualDependents: requiredBy.filter((n) => manualSet.has(n)).slice(0, 20),
  };
}

export function createUpdatesCollector({ updatesRepo, vendorFetch = fetchVendorChangelog } = {}) {
  async function refresh(onProgress) {
    // Fast refresh: apt-get update + list. Security is detected lazily when a
    // changelog is viewed (the RPi repo offers no -security pocket and no
    // standalone changelog URL — the only source is the 100MB+ package, so we
    // never bulk-download). Known security tags are re-applied from cache.
    if (!agentConfigured()) return { available: false };
    onProgress?.({ phase: 'apt-update' });
    // `apt-get update` failing (stale mirror, network blip) isn't fatal on its
    // own — `apt list --upgradable` still reflects the last-refreshed cache —
    // but it's worth surfacing rather than silently discarding, so callers
    // that care (the scheduler) can note it even on an otherwise-OK run.
    let updateWarning = null;
    await agentCall('apt.update', {}, null, 120000).catch((err) => { updateWarning = err.message; });
    onProgress?.({ phase: 'listing' });
    // Unlike apt-get update, a failure here means we have no package list at
    // all — surface it distinctly from "available:false" (no agent) and from
    // a genuine empty list, so a scheduled check can keep last known-good
    // results instead of overwriting them with a false zero.
    let updates;
    try {
      ({ updates } = await agentCall('apt.listUpgradable', {}, null, 90000));
    } catch (err) {
      return { available: true, ok: false, error: err.message, updateWarning, checkedAt: Date.now() };
    }
    // carry forward known tags (skip re-scan when candidate unchanged)
    const known = updatesRepo?.getSecurityTags?.() || {};
    const toScan = [];
    // Mark binary-only rebuilds. Derived from the two versions we already
    // have, so it needs no agent call and costs nothing.
    for (const u of updates) u.rebuild = isBinNmuRebuild(u.installed, u.candidate);
    for (const u of updates) {
      const k = known[u.package];
      if (k && k.candidate === u.candidate) { u.security = u.security || k.security; u.cves = k.cves; u.urgency = k.urgency; u.releaseDate = k.releaseDate; }
      else toScan.push(u.package);
    }
    // deep security scan via partial range-fetch (cheap now)
    if (toScan.length) {
      onProgress?.({ phase: 'scanning', total: toScan.length, done: 0 });
      const installedMap = {};
      for (const u of updates) installedMap[u.package] = u.installed;
      const res = await securityScan(toScan, installedMap, (p) => onProgress?.({ phase: 'scanning', total: p.total, done: p.done, pkg: p.pkg }));
      for (const u of updates) { const r = res[u.package]; if (r && r.scanned) { u.security = r.security; u.cves = r.cves; u.urgency = r.urgency; u.releaseDate = r.releaseDate; } }
    }
    // Backfill release dates for packages carried forward from an earlier scan
    // (unchanged candidate, so never re-parsed) by reading the already-cached
    // changelog — no re-download. Populates the "Released" column retroactively.
    for (const u of updates) {
      if (u.releaseDate) continue;
      const cc = updatesRepo?.getCachedChangelog?.(u.package);
      if (cc && cc.changelog) {
        const rd = parseChangelogReleaseDate(cc.changelog);
        if (rd) { u.releaseDate = rd; updatesRepo?.saveReleaseDate?.(u.package, u.candidate, rd); }
      }
    }
    updatesRepo?.saveCache(updates);
    // report packages whose changelog still isn't cached (large pkgs whose
    // range-fetch couldn't reach the changelog). getChangelog handles the
    // epoch-mismatch between apt's candidate and the stored one.
    const unscanned = updates
      .filter((u) => !updatesRepo?.getChangelog?.(u.package, u.candidate))
      .map((u) => u.package);
    return { available: true, ok: true, updates, checkedAt: Date.now(), unscanned, updateWarning };
  }

  // Inspect a single candidate changelog's security signals (called lazily
  // from the changelog endpoint). Returns and persists the tag.
  function tagSecurityFromChangelog(pkg, candidate, changelogText, installed) {
    const head = newerThanInstalledWindow(changelogText, installed, candidate);
    const cves = new Set((head.match(/CVE-\d{4}-\d+/g) || [])).size;
    const urgency = highestUrgency(head);
    const security = /-security;/.test(head) || cves > 0 || urgency === 'high' || urgency === 'critical' || urgency === 'emergency';
    const releaseDate = parseChangelogReleaseDate(changelogText);
    updatesRepo?.saveSecurityTag?.(pkg, { candidate, security, cves, urgency, releaseDate });
    return { security, cves, urgency, releaseDate };
  }

  function cached() {
    if (!updatesRepo) return { available: false, updates: [], checkedAt: null };
    const c = updatesRepo.getCache();
    // Always merge the latest tags from update_sectags so the table reflects
    // them even if they were computed/updated after the list was cached.
    const tags = updatesRepo.getSecurityTags?.() || {};
    const strip = (v) => String(v || '').replace(/^\d+:/, '');
    const updates = (c.updates || []).map((u) => {
      // Derived, not stored: caches written before this existed still get the
      // tag, and it can never go stale against the versions in the same row.
      const rebuild = isBinNmuRebuild(u.installed, u.candidate);
      const reboot = needsReboot(u.package);
      const t = tags[u.package];
      if (t && (!t.candidate || strip(t.candidate) === strip(u.candidate))) {
        return { ...u, rebuild, reboot, security: !!t.security, cves: t.cves || 0, urgency: t.urgency || u.urgency, releaseDate: t.releaseDate || u.releaseDate || null };
      }
      return { ...u, rebuild, reboot };
    });
    return { available: c.checkedAt != null, updates, checkedAt: c.checkedAt };
  }

  async function list() {
    if (!agentConfigured()) return { available: false, updates: [] };
    try {
      const { updates } = await agentCall('apt.listUpgradable', {}, null, 90000);
      return { available: true, updates };
    } catch (err) { return { available: false, error: err.message, updates: [] }; }
  }

  function candidateOf(pkg) {
    try { const c = updatesRepo?.getCache?.(); const u = (c?.updates || []).find((x) => x.package === pkg); return u ? u.candidate : null; }
    catch { return null; }
  }

  // Release-notes source found from apt's own Homepage field (a GitHub repo),
  // for packages outside the vendor registry. Null when there is none.
  async function discoveredSource(pkg) {
    if (!agentConfigured()) return null;
    try {
      const r = await agentCall('apt.pkgInfo', { pkg }, null, 30000);
      const stanza = String(r?.show || '').split(/\n\s*\n/)[0];
      const field = (k) => ((stanza.match(new RegExp(`^${k}:[ \\t]*(.+)$`, 'mi')) || [])[1] || '').trim();
      return discoverSource(field('Homepage'), field('Maintainer'));
    } catch { return null; }
  }

  // Packages that ship no Debian changelog (see vendor-changelogs.js): read
  // the vendor's published release notes instead, up to apt's candidate.
  // Registry packages always qualify; `discover` also tries the package's
  // GitHub Homepage (used only once apt has found nothing). Null when there
  // is no source or the fetch failed, so callers fall through to apt.
  async function vendorChangelog(pkg, { discover = false } = {}) {
    let source = null;
    if (!hasVendorChangelog(pkg)) {
      if (!discover) return null;
      source = await discoveredSource(pkg);
      if (!source) return null;
    }
    const cand = candidateOf(pkg);
    try {
      const candEpoch = cand ? (parseVer(cand).epoch || 0) : 0;
      const keep = cand ? (v) => vercmp(v, cand, candEpoch) <= 0 : null;
      const r = await vendorFetch(pkg, source ? { keep, source, candidate: cand } : { keep, candidate: cand });
      if (!r || !r.changelog) return null;
      const ver = cand || r.newestVersion;
      // Store only notes that cover apt's candidate: a vendor page can lag
      // behind its apt repo, and a stored copy is never fetched again.
      const candUp = cand ? parseVer(cand).upstream : null;
      const covers = !candUp || (r.versions || []).some((v) => cmpPart(parseVer(v).upstream, candUp) === 0);
      if (covers) {
        updatesRepo?.saveChangelog?.(pkg, ver, r.changelog);
        updatesRepo?.saveReleaseDate?.(pkg, ver, parseChangelogReleaseDate(r.changelog));
      }
      return { changelog: r.changelog, candidateVersion: ver, source: 'candidate', vendorUrl: r.url };
    } catch { return null; }
  }

  async function changelog(pkg, candidate = true) {
    if (!agentConfigured()) return { changelog: 'agent unavailable' };
    if (candidate) {
      const cand = candidateOf(pkg);
      // 1) DB cache first — any prior successful fetch (range or full download).
      const stored = updatesRepo?.getChangelog?.(pkg, cand);
      // a registry package's stored copy counts only if it came from the
      // vendor (Docker's own stub changelog is what the notes replace)
      const usable = stored && stored.changelog && (!hasVendorChangelog(pkg) || VENDOR_MARK_RE.test(stored.changelog));
      if (usable) return { changelog: stored.changelog, candidateVersion: stored.candidateVersion || cand, source: 'candidate' };
      // 2) vendor release notes, ahead of a stored "no changelog" verdict
      // (apt has nothing for these packages, so that verdict is expected);
      // once apt has found nothing, a GitHub Homepage is tried too.
      const v = await vendorChangelog(pkg, { discover: !!(stored && stored.none) });
      if (v) return v;
      if (stored && stored.none) return { changelog: '', candidateVersion: cand, source: 'none', none: true };
      // 3) range-fetch (cheap); store on success.
      try {
        const r = await agentCall('apt.changelogRange', { pkg }, null, 50000);
        if (r && r.changelog) { updatesRepo?.saveChangelog?.(pkg, r.candidateVersion || cand, r.changelog); updatesRepo?.saveReleaseDate?.(pkg, r.candidateVersion || cand, parseChangelogReleaseDate(r.changelog)); return r; }
      } catch { /* fall through */ }
    }
    // local installed changelog (instant fallback; NOT stored as candidate)
    return agentCall('apt.changelog', { pkg, candidate: false }, null, 30000);
  }

  // Full download with progress (for big packages whose docs are past budget).
  async function changelogFull(pkg, onProgress) {
    // vendor notes need no 190 MB download (the .deb has no changelog anyway)
    const v = await vendorChangelog(pkg);
    if (v) return v;
    if (!agentConfigured()) throw new Error('host agent required');
    const r = await agentCall('apt.changelogFull', { pkg },
      (line) => { try { onProgress?.(JSON.parse(line)); } catch { /* */ } }, 200000);
    // persist so future views reuse it instantly with the proper format
    if (r && r.changelog) { updatesRepo?.saveChangelog?.(pkg, r.candidateVersion || candidateOf(pkg), r.changelog); updatesRepo?.saveReleaseDate?.(pkg, r.candidateVersion || candidateOf(pkg), parseChangelogReleaseDate(r.changelog)); }
    // record a sentinel when the package genuinely has no changelog (even after
    // the source-package fallback) so we don't re-download it every view.
    else if (r && r.source === 'none') {
      const d = await vendorChangelog(pkg, { discover: true });
      if (d) return d;
      updatesRepo?.markNoChangelog?.(pkg, candidateOf(pkg));
    }
    return r;
  }

  // Bulk security scan, now cheap thanks to range-fetched changelogs.
  async function securityScan(packages, installedMap, onProgress) {
    if (!agentConfigured()) return {};
    const out = {};
    let done = 0;
    for (const pkg of packages) {
      try {
        // range-fetch only — cheap. Giants whose docs are past budget return
        // empty and are simply left untagged (user can download individually).
        const r = (await vendorChangelog(pkg)) || await agentCall('apt.changelogRange', { pkg }, null, 50000);
        if (r && r.changelog) {
          const head = newerThanInstalledWindow(r.changelog, installedMap?.[pkg], r.candidateVersion);
          const cves = new Set((head.match(/CVE-\d{4}-\d+/g) || [])).size;
          const urgency = highestUrgency(head);
          const security = /-security;/.test(head) || cves > 0 || urgency === 'high' || urgency === 'critical' || urgency === 'emergency';
          const releaseDate = parseChangelogReleaseDate(r.changelog);
          out[pkg] = { security, cves, urgency, releaseDate, scanned: true };
          updatesRepo?.saveSecurityTag?.(pkg, { candidate: r.candidateVersion, security, cves, urgency, changelog: r.changelog, releaseDate });
          updatesRepo?.saveChangelog?.(pkg, r.candidateVersion, r.changelog);
        } else {
          // range-fetch couldn't reach the changelog (docs past budget = large pkg)
          out[pkg] = { scanned: false };
        }
      } catch { out[pkg] = { scanned: false }; }
      done++;
      onProgress?.({ done, total: packages.length, pkg });
    }
    return out;
  }

  async function firmware() {
    if (!agentConfigured()) return { available: false };
    try { const r = await agentCall('eeprom.check', {}, null, 25000); return { available: true, ...r }; }
    catch { return { available: false }; }
  }

  // Streaming upgrade: onLine receives each output line for SSE relay.
  async function upgrade({ packages = null, full = false, simulate = false, runId = null }, onLine) {
    if (!agentConfigured()) throw new Error('host agent required');
    const params = full ? { full: true, simulate } : { packages, simulate };
    if (runId && !simulate) params.runId = runId;
    return agentCall('apt.upgrade', params, onLine, 1800000); // up to 30 min
  }

  // The agent's record of an upgrade run: state plus the output after line `after`.
  async function upgradeStatus(runId, after = 0) {
    if (!agentConfigured()) throw new Error('host agent required');
    return agentCall('apt.upgradeStatus', { runId, after }, null, 10000);
  }

  // Describe a simulated plan for the confirm card. Best effort: a failure
  // returns the plan without summaries rather than failing the simulation.
  async function planDetails(planText, selected) {
    const items = parseAptPlan(planText);
    if (!items.length || !agentConfigured()) return describePlan(items, {}, selected);
    try {
      const names = [...new Set(items.map((i) => i.name))].slice(0, 300);
      const r = await agentCall('apt.planInfo', { packages: names }, null, 35000);
      return describePlan(items, parseAptCacheShow(r && r.show), selected);
    } catch { return describePlan(items, {}, selected); }
  }

  // Facts for the "About" panel. Throws on agent failure so the route can
  // report it (an old agent answers "operation not allowed").
  async function about(pkg) {
    if (!agentConfigured()) throw new Error('host agent required');
    const r = await agentCall('apt.pkgInfo', { pkg }, null, 30000);
    return parsePackageAbout(pkg, r);
  }

  async function firmwareUpdate(onLine) {
    if (!agentConfigured()) throw new Error('host agent required');
    return agentCall('eeprom.update', {}, onLine, 300000);
  }

  return { refresh, cached, list, changelog, changelogFull, securityScan, tagSecurityFromChangelog, firmware, upgrade, upgradeStatus, planDetails, about, firmwareUpdate };
}
