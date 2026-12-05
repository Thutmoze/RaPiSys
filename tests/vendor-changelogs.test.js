/** RaPiSys — vendor release notes converted to Debian changelog text.
 *
 * The fixture copies the shape of Anthropic's published Claude Desktop
 * changelog (claude.com/docs/cowork/changelog.md): an announcement block, then
 * one `**vX.Y.Z**` block per release with an ISO date and bold sections.
 */
import { describe, it, expect, vi } from 'vitest';

// The collector talks to the host agent; here it is "configured" but must not
// be reached, proving the vendor notes are used instead.
vi.mock('../server/core/agent-client.js', () => ({
  agentConfigured: () => true,
  agentCall: async (op) => { throw new Error(`agent not expected: ${op}`); },
}));
import {
  parseBoldVersionMarkdown, markdownToDebianLines, entriesToDebianChangelog, fetchVendorChangelog, hasVendorChangelog,
  parseRssReleases, parseGithubAtom, htmlToDebianLines, discoverSource, versionFromTag, VENDOR_CHANGELOGS,
  parseHeadingVersionMarkdown, compareDotted,
} from '../server/collectors/vendor-changelogs.js';
import { createUpdatesCollector, newerThanInstalledWindow } from '../server/collectors/updates.js';

const MD = `> ## Documentation Index
> Fetch the complete documentation index at: https://claude.com/docs/llms.txt

# Changelog

> Release notes for Claude Desktop

**Coming soon: Code Mode in the Code tab**

2026-12-02

The experimental [Code Mode](https://code.claude.com/docs/en/code-mode) is coming.

* Announcement bullet that belongs to no release.

**v18.19841.1**

2026-12-01

Bundled Claude Code version: 2.1.334.

**General**

* Changed how Claude Desktop versions are numbered: the first number moves to 18.
* Fixed a [crash](https://example.com/x) on **Linux**.

**Code**

* Changed \`allowedWorkspaceFolders\`.
  * A nested detail.

**v7.37095.0**

2026-11-24

**General**

* Something in 7.

**v6.28899.6**

2026-11-20

**General**

* No user-facing changes.
`;

describe('parseBoldVersionMarkdown', () => {
  it('reads one entry per version and skips announcements', () => {
    const e = parseBoldVersionMarkdown(MD);
    expect(e.map((x) => x.version)).toEqual(['18.19841.1', '7.37095.0', '6.28899.6']);
    expect(e.map((x) => x.date)).toEqual(['2026-12-01', '2026-11-24', '2026-11-20']);
    expect(e[0].lines.join('\n')).not.toMatch(/Announcement bullet/);
    expect(e[2].lines.join('\n')).toMatch(/No user-facing changes/);
  });
});

describe('entriesToDebianChangelog', () => {
  const text = entriesToDebianChangelog(parseBoldVersionMarkdown(MD).map((e) => ({ ...e, body: markdownToDebianLines(e.lines) })),
    { pkg: 'claude-desktop', maintainer: 'Anthropic PBC <support@anthropic.com>', source: 'claude.com' });

  it('writes Debian headers, sections, bullets and trailers', () => {
    expect(text).toMatch(/^claude-desktop \(18\.19841\.1\) stable; release notes from claude\.com$/m);
    expect(text).toMatch(/^ {2}\[ General \]$/m);
    expect(text).toMatch(/^ {2}\* Fixed a crash on Linux\.$/m);          // link + bold flattened
    expect(text).toMatch(/^ {4}- A nested detail\.$/m);
    expect(text).toMatch(/^ -- Anthropic PBC <support@anthropic\.com> {2}Tue, 01 Dec 2026 00:00:00 \+0000$/m);
  });

  it('works with the existing new-entry window', () => {
    const win = newerThanInstalledWindow(text, '6.28899.6', '18.19841.1');
    expect(win).toMatch(/\(18\.19841\.1\)/);
    expect(win).toMatch(/\(7\.37095\.0\)/);       // skipped by apt, still arrives
    expect(win).not.toMatch(/\(6\.28899\.6\)/);
  });
});

describe('fetchVendorChangelog', () => {
  const okFetch = async () => ({ ok: true, status: 200, text: async () => MD });

  it('only knows listed packages', async () => {
    expect(hasVendorChangelog('claude-desktop')).toBe(true);
    expect(hasVendorChangelog('bash')).toBe(false);
    expect(await fetchVendorChangelog('bash', { fetchImpl: okFetch })).toBeNull();
  });

  it('applies keep and limit', async () => {
    const r = await fetchVendorChangelog('claude-desktop', { fetchImpl: okFetch, keep: (v) => v !== '18.19841.1', limit: 1 });
    expect(r.newestVersion).toBe('7.37095.0');
    expect(r.changelog).not.toMatch(/18\.19841\.1/);
    expect(r.changelog).not.toMatch(/6\.28899\.6/);
  });

  it('throws on an HTTP error', async () => {
    await expect(fetchVendorChangelog('claude-desktop', { fetchImpl: async () => ({ ok: false, status: 503 }) })).rejects.toThrow(/503/);
  });
});

describe('updates collector uses vendor notes', () => {
  function repo(candidate) {
    const saved = {};
    return {
      saved,
      getCache: () => ({ updates: [{ package: 'claude-desktop', installed: '6.28899.6', candidate }] }),
      saveChangelog: (pkg, cand, cl) => { saved[pkg] = { cand, cl }; },
      saveReleaseDate: (pkg, cand, rd) => { saved[`${pkg}:rd`] = rd; },
    };
  }
  const vendorFetch = (pkg, opts) => fetchVendorChangelog(pkg, { ...opts, fetchImpl: async () => ({ ok: true, status: 200, text: async () => MD }) });

  it('returns and stores notes up to apt\'s candidate, without the agent download', async () => {
    const updatesRepo = repo('7.37095.0');                // page is ahead of apt
    const c = createUpdatesCollector({ updatesRepo, vendorFetch });
    const r = await c.changelogFull('claude-desktop');
    expect(r.source).toBe('candidate');
    expect(r.candidateVersion).toBe('7.37095.0');
    expect(r.changelog.split('\n')[0]).toBe('claude-desktop (7.37095.0) stable; release notes from claude.com');
    expect(updatesRepo.saved['claude-desktop'].cand).toBe('7.37095.0');
    expect(updatesRepo.saved['claude-desktop:rd']).toBe(Date.parse('2026-11-24T00:00:00Z'));
  });

  it('falls back to the agent when the fetch fails', async () => {
    const c = createUpdatesCollector({ updatesRepo: repo('18.19841.1'), vendorFetch: async () => { throw new Error('offline'); } });
    // the normal apt path is reached, proving the fall-through
    await expect(c.changelogFull('claude-desktop')).rejects.toThrow(/agent not expected: apt\.changelogFull/);
  });
});

// Shapes of tailscale.com/changelog/index.xml: one item per product release.
const RSS = `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0"><channel><title>Changelog on Tailscale</title>
<item><title>Tailscale Kubernetes Operator v1.106.4</title><pubDate>Fri, 04 Dec 2026 00:00:00 GMT</pubDate>
<description>&lt;p&gt;Operator notes.&lt;/p&gt;</description></item>
<item><title>Tailscale v1.106.4</title><pubDate>Thu, 03 Dec 2026 00:00:00 GMT</pubDate>
<description>&lt;h5&gt;All Platforms&lt;/h5&gt;
&lt;ul&gt;
&lt;li&gt;New: &lt;a href=&quot;/docs/x&quot;&gt;&lt;code&gt;tailscale status --verbose&lt;/code&gt;&lt;/a&gt; shows a label &amp;amp; more.&lt;/li&gt;
&lt;/ul&gt;
&lt;h5&gt;Linux&lt;/h5&gt;
&lt;ul&gt;&lt;li&gt;Fixed: one thing.&lt;ul&gt;&lt;li&gt;detail&lt;/li&gt;&lt;/ul&gt;&lt;/li&gt;&lt;/ul&gt;</description></item>
<item><title>Tailscale v1.104.7</title><pubDate>Tue, 24 Nov 2026 00:00:00 GMT</pubDate>
<description><![CDATA[<p>Older release.</p>]]></description></item>
</channel></rss>`;

const ATOM = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom"><title>Release notes from telegraf</title>
<entry><updated>2026-11-23T18:00:00Z</updated>
<link rel="alternate" type="text/html" href="https://github.com/influxdata/telegraf/releases/tag/v1.40.4"/>
<title>v1.40.4</title>
<content type="html">&lt;h3&gt;Bugfixes&lt;/h3&gt;&lt;ul&gt;&lt;li&gt;#20074 disk-buffer fix&lt;/li&gt;&lt;/ul&gt;</content></entry>
<entry><updated>2026-11-02T18:00:00Z</updated>
<link rel="alternate" type="text/html" href="https://github.com/influxdata/telegraf/releases/tag/v1.40.3"/>
<title>v1.40.3</title><content type="html">&lt;p&gt;Older.&lt;/p&gt;</content></entry>
</feed>`;

describe('feed readers', () => {
  it('reads only the client releases from an RSS feed', () => {
    const e = parseRssReleases(RSS, VENDOR_CHANGELOGS.tailscale.titleRe);
    expect(e.map((x) => x.version)).toEqual(['1.106.4', '1.104.7']);
    expect(e[0].date).toBe('2026-12-03');
    expect(e[0].body).toEqual([
      '  [ All Platforms ]', '  * New: tailscale status --verbose shows a label & more.', '',
      '  [ Linux ]', '  * Fixed: one thing.', '    - detail',
    ]);
    expect(e[1].body).toEqual(['  Older release.']);
  });

  it('reads a GitHub releases feed', () => {
    const e = parseGithubAtom(ATOM);
    expect(e.map((x) => [x.version, x.date])).toEqual([['1.40.4', '2026-11-23'], ['1.40.3', '2026-11-02']]);
    expect(e[0].body).toEqual(['  [ Bugfixes ]', '  * #20074 disk-buffer fix']);
  });

  it('takes versions from release tags', () => {
    expect(versionFromTag('v1.2.3')).toBe('1.2.3');
    expect(versionFromTag('telegraf-1.40.4')).toBe('1.40.4');
    expect(versionFromTag('nightly')).toBeNull();
  });

  it('flattens HTML without losing text', () => {
    expect(htmlToDebianLines('<p>One <b>two</b><br>three</p><p>&#x2713; four</p>')).toEqual(['  One two', '  three', '', '  ✓ four']);
  });
});

describe('discoverSource', () => {
  it('uses a GitHub Homepage', () => {
    const s = discoverSource('https://github.com/influxdata/telegraf', 'InfluxData <support@influxdb.com>');
    expect(s).toMatchObject({ url: 'https://github.com/influxdata/telegraf/releases.atom', format: 'github-atom', maintainer: 'InfluxData <support@influxdb.com>' });
    expect(discoverSource('https://github.com/cli/cli/tree/trunk').url).toBe('https://github.com/cli/cli/releases.atom');
  });

  it('ignores other homepages and odd paths', () => {
    expect(discoverSource('https://www.tailscale.com')).toBeNull();
    expect(discoverSource('https://github.com/onlyowner')).toBeNull();
    expect(discoverSource('https://github.com/a/..')).toBeNull();
    expect(discoverSource('https://evil.example/github.com/a/b')).toBeNull();
  });

  it('feeds a discovered source through fetchVendorChangelog', async () => {
    const r = await fetchVendorChangelog('telegraf', { source: discoverSource('https://github.com/influxdata/telegraf', 'InfluxData <support@influxdb.com>'), fetchImpl: async () => ({ ok: true, status: 200, text: async () => ATOM }) });
    expect(r.changelog.split('\n')[0]).toBe('telegraf (1.40.4) stable; release notes from github.com');
    expect(r.changelog).toMatch(/^ -- InfluxData <support@influxdb\.com> {2}Mon, 23 Nov 2026 00:00:00 \+0000$/m);
  });
});

describe('tailscale through the collector', () => {
  it('returns the RSS notes up to the candidate and stores them', async () => {
    const saved = {};
    const updatesRepo = {
      getCache: () => ({ updates: [{ package: 'tailscale', installed: '1.104.7', candidate: '1.106.4' }] }),
      saveChangelog: (pkg, cand, cl) => { saved[pkg] = { cand, cl }; },
      saveReleaseDate: () => {},
    };
    const vendorFetch = (pkg, opts) => fetchVendorChangelog(pkg, { ...opts, fetchImpl: async () => ({ ok: true, status: 200, text: async () => RSS }) });
    const r = await createUpdatesCollector({ updatesRepo, vendorFetch }).changelogFull('tailscale');
    expect(r.candidateVersion).toBe('1.106.4');
    expect(newerThanInstalledWindow(r.changelog, '1.104.7', '1.106.4')).toMatch(/^tailscale \(1\.106\.4\)/);
    expect(saved.tailscale.cand).toBe('1.106.4');
  });

  it('does not store notes that lag behind apt, so they are fetched again', async () => {
    const saved = {};
    const updatesRepo = {
      getCache: () => ({ updates: [{ package: 'tailscale', installed: '1.104.7', candidate: '1.108.0' }] }),
      saveChangelog: (pkg) => { saved[pkg] = true; }, saveReleaseDate: () => {},
    };
    const vendorFetch = (pkg, opts) => fetchVendorChangelog(pkg, { ...opts, fetchImpl: async () => ({ ok: true, status: 200, text: async () => RSS }) });
    const r = await createUpdatesCollector({ updatesRepo, vendorFetch }).changelogFull('tailscale');
    expect(r.changelog).toMatch(/\(1\.106\.4\)/);      // still shown
    expect(saved.tailscale).toBeUndefined();            // but not cached
  });
});

// Shape of docs.docker.com/engine/release-notes/29.md.
const ENGINE_MD = `# Docker Engine version 29 release notes

## 29.10.1

<em class="text-gray-400 italic dark:text-gray-500">2026-11-24</em>

### Security

- **CVE-2026-135844** Fix unbounded reads when parsing ID mapping files  
  [GHSA-ffh6-8jcg-cjmw](https://github.com/moby/sys/security/advisories/GHSA-ffh6-8jcg-cjmw)

### Networking

> [!WARNING]
> Pulls from local registries may fail.

- Fix \`docker network rm\`. [moby/moby#1](https://github.com/moby/moby/pull/1)

## 29.10.0

<em>2026-11-16</em>

### New

- Something new.

## Older releases

- not an entry
`;

const DOCKER_ATOM = (tags) => `<feed>${tags.map((t, i) => `<entry><updated>2026-11-${String(20 - i).padStart(2, '0')}T00:00:00Z</updated>
<link rel="alternate" type="text/html" href="https://github.com/containerd/containerd/releases/tag/${t}"/><title>${t}</title>
<content type="html">&lt;p&gt;notes ${t}&lt;/p&gt;</content></entry>`).join('')}</feed>`;

describe('docker', () => {
  it('reads the engine notes page', () => {
    const e = parseHeadingVersionMarkdown(ENGINE_MD);
    expect(e.map((x) => [x.version, x.date])).toEqual([['29.10.1', '2026-11-24'], ['29.10.0', '2026-11-16']]);
    expect(e[1].lines.join('\n')).not.toMatch(/not an entry/);
  });

  it('picks the engine page from the candidate major and keeps CVEs', async () => {
    let url;
    const r = await fetchVendorChangelog('docker-ce', {
      candidate: '5:29.10.1-1~debian.13~trixie',
      fetchImpl: async (u) => { url = u; return { ok: true, status: 200, text: async () => ENGINE_MD }; },
    });
    expect(url).toBe('https://docs.docker.com/engine/release-notes/29.md');
    expect(r.changelog).toMatch(/^ {2}\[ Security \]$/m);
    expect(r.changelog).toMatch(/^ {2}\* CVE-2026-135844 Fix unbounded reads when parsing ID mapping files$/m);
    expect(r.changelog).toMatch(/^ {4}GHSA-ffh6-8jcg-cjmw$/m);
    expect(r.changelog).toMatch(/^ {2}WARNING:$/m);
    expect(r.changelog).toMatch(/^ -- Docker <support@docker\.com> {2}Tue, 24 Nov 2026 00:00:00 \+0000$/m);
  });

  it('fetches nothing without a candidate for the engine page', async () => {
    expect(await fetchVendorChangelog('docker-ce', { fetchImpl: async () => { throw new Error('no fetch expected'); } })).toBeNull();
  });

  it('sorts interleaved branches and skips pre-releases', async () => {
    const r = await fetchVendorChangelog('containerd.io', {
      fetchImpl: async () => ({ ok: true, status: 200, text: async () => DOCKER_ATOM(['v2.4.3', 'v2.3.8', 'v2.5.0-rc.1', 'v2.4.2', 'api/v1.10.0-beta.2']) }),
    });
    expect(r.versions).toEqual(['2.4.3', '2.4.2', '2.3.8']);
    expect(compareDotted('2.4.10', '2.4.9')).toBe(1);
  });

  it('replaces a stored Docker stub with the vendor notes', async () => {
    const saved = {};
    const updatesRepo = {
      getCache: () => ({ updates: [{ package: 'docker-ce', installed: '5:29.10.0-1~debian.13~trixie', candidate: '5:29.10.1-1~debian.13~trixie' }] }),
      getChangelog: () => ({ candidateVersion: '29.10.1-1~debian.13~trixie', changelog: 'docker-ce (5:29.10.1-1~debian.13~trixie) trixie; urgency=low\n  * Version: v29.10.1\n' }),
      saveChangelog: (pkg, cand, cl) => { saved[pkg] = { cand, cl }; }, saveReleaseDate: () => {},
    };
    const vendorFetch = (pkg, opts) => fetchVendorChangelog(pkg, { ...opts, fetchImpl: async () => ({ ok: true, status: 200, text: async () => ENGINE_MD }) });
    const c = createUpdatesCollector({ updatesRepo, vendorFetch });
    const r = await c.changelog('docker-ce');   // the view's first call
    expect(r.changelog).toMatch(/^docker-ce \(29\.10\.1\) stable; release notes from docs\.docker\.com$/m);
    // the new entry is 29.10.1 only: 29.10.0 is what's installed
    const win = newerThanInstalledWindow(r.changelog, '5:29.10.0-1~debian.13~trixie', '5:29.10.1-1~debian.13~trixie');
    expect(win).toMatch(/\(29\.10\.1\)/);
    expect(win).not.toMatch(/\(29\.10\.0\)/);
    expect(saved['docker-ce'].cand).toBe('5:29.10.1-1~debian.13~trixie');
  });
});
