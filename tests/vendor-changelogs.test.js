/** RaPiSys — vendor release notes converted to Debian changelog text.
 *
 * The fixture copies the shape of Anthropic's published Claude Desktop
 * changelog (claude.com/docs/cowork/changelog.md): an announcement block, then
 * one `**vX.Y.Z**` block per release with an ISO date and bold sections.
 */
import { describe, it, expect } from 'vitest';
import {
  parseBoldVersionMarkdown, entriesToDebianChangelog, fetchVendorChangelog, hasVendorChangelog,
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
  const text = entriesToDebianChangelog(parseBoldVersionMarkdown(MD),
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
    // no agent configured in tests: the normal path reports that, proving the fall-through
    await expect(c.changelogFull('claude-desktop')).rejects.toThrow(/host agent required/);
  });
});
