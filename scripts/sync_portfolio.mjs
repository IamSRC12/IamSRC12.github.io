#!/usr/bin/env node
/**
 * Syncs public @IamSRC12 GitHub repositories into:
 *   - data/projects.json
 *   - index.html (between <!-- AUTO-SYNC:START --> and <!-- AUTO-SYNC:END -->)
 *
 * Strictly public repositories only (private == false, archived == false, fork == false).
 * Zero external dependencies — requires Node.js 20+ (native fetch & crypto).
 *
 * Usage:
 *   node scripts/sync_portfolio.mjs             # update files only when data changes
 *   node scripts/sync_portfolio.mjs --dry-run   # preview changes without writing
 *   node scripts/sync_portfolio.mjs --force     # rewrite even if content hash matches
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA_PATH = path.join(ROOT, 'data', 'projects.json');
const HTML_PATH = path.join(ROOT, 'index.html');

const OWNER = 'IamSRC12';
const API_BASE = 'https://api.github.com';
const API_VERSION = '2022-11-28';
const USER_AGENT = 'IamSRC12-portfolio-sync';
const DOWNLOAD_EXTENSIONS = new Set(['.exe', '.apk', '.zip']);
const EXCLUDED_REPOS = new Set(['IamSRC12', 'IamSRC12.github.io', '.github']);
const FEATURED_VISIBLE_COUNT = 6;
const SCHEDULE_LABEL = 'Every Saturday · 12:00 UTC (17:30 IST)';

const START_MARKER = '<!-- AUTO-SYNC:START -->';
const END_MARKER = '<!-- AUTO-SYNC:END -->';

const CURATED_ORDER = [
  'railpipe',
  'omnivault-tv',
  'AetherPlay',
  'clipboard-for-windows',
  'omnibox',
  'FireTV-PDF-Viewer',
  'GrabTube',
  'FireTV-CleanHome',
  'Quick-Convert-Pro',
  'Background-File-Organizer',
  'Gemini-Multi-Queue',
];

const CURATED_COPY = {
  railpipe: {
    title: 'RailPipe',
    stack: 'Rust · Kotlin · Tauri',
    summary:
      'Zero-cloud multi-path local file transfer bonding Direct Wi-Fi/LAN and USB ADB with bounded-RAM streaming',
  },
  'omnivault-tv': {
    title: 'OmniVault TV',
    stack: 'TypeScript · Android',
    summary:
      'Offline-first file manager (AnExplorer & X-plore alternative), media player, vault & LAN transfer suite for Fire TV and Android TV',
  },
  AetherPlay: {
    title: 'AetherPlay',
    stack: 'Tauri · Rust · Svelte',
    summary:
      'Lightweight native Windows 11 VLC alternative — video & audio player powered by libmpv (D3D11VA)',
  },
  'clipboard-for-windows': {
    title: 'Clipboard for Windows',
    stack: 'Tauri · Rust · SQLite',
    summary:
      'Native Windows 11/10 clipboard manager with Acrylic UI, FTS5 search, unlimited pins & Win+V override',
  },
  omnibox: {
    title: 'OmniBox',
    stack: 'Electron · TypeScript',
    summary:
      'Offline desktop toolkit and media downloader with FFmpeg, Sharp, pdf-lib & yt-dlp',
  },
  'FireTV-PDF-Viewer': {
    title: 'FireTV-PDF-Viewer',
    stack: 'Kotlin · Android TV',
    summary:
      'Native Fire TV PDF reader using platform PdfRenderer with page prefetch & resume',
  },
  GrabTube: {
    title: 'GrabTube',
    stack: 'Python · FastAPI · React',
    summary:
      'Multi-platform video & audio downloader with yt-dlp backend and Windows installer',
  },
  'FireTV-CleanHome': {
    title: 'FireTV-CleanHome',
    stack: 'Java · Android TV',
    summary:
      'Customized Fire TV launcher mod with quick Wi-Fi, Bluetooth & settings popups',
  },
  'Quick-Convert-Pro': {
    title: 'Quick-Convert-Pro',
    stack: 'Electron · FFmpeg',
    summary:
      'Batch desktop converter for video, audio, image, and data formats',
  },
  'Background-File-Organizer': {
    title: 'Background-File-Organizer',
    stack: 'Electron · Node.js',
    summary:
      'Silent desktop watcher that sorts Downloads and Desktop files with undo support',
  },
  'Gemini-Multi-Queue': {
    title: 'Gemini-Multi-Queue',
    stack: 'JavaScript · MV3',
    summary:
      'Browser extension for running sequential CSV and prompt queues in Gemini tabs',
  },
};

const args = new Set(process.argv.slice(2));
const DRY_RUN = args.has('--dry-run');
const FORCE = args.has('--force');

class RateLimitError extends Error {
  constructor(message, resetAt) {
    super(message);
    this.name = 'RateLimitError';
    this.resetAt = resetAt;
  }
}

function getHeaders() {
  const token = (process.env.GITHUB_TOKEN || '').trim();
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': API_VERSION,
    'User-Agent': USER_AGENT,
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function ghFetch(url, { allow404 = false, retries = 2 } = {}) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const res = await fetch(url, { headers: getHeaders() });

    const remaining = res.headers.get('x-ratelimit-remaining');
    const resetHeader = res.headers.get('x-ratelimit-reset');
    const resetAt = resetHeader ? new Date(Number(resetHeader) * 1000).toISOString() : null;

    if (res.status === 404 && allow404) {
      return { ok: false, status: 404, data: null, headers: res.headers };
    }

    if (res.status === 429 || (res.status === 403 && remaining === '0')) {
      const retryAfter = Number(res.headers.get('retry-after') || 0);
      if (retryAfter > 0 && retryAfter <= 15 && attempt < retries) {
        console.warn(`Rate limited on ${url}; retrying in ${retryAfter}s...`);
        await sleep(retryAfter * 1000);
        continue;
      }
      throw new RateLimitError(
        `GitHub API rate limit reached (remaining=${remaining ?? 'unknown'}, reset=${resetAt ?? 'unknown'}).`,
        resetAt
      );
    }

    if (res.status >= 500 && attempt < retries) {
      const waitMs = 1000 * (attempt + 1);
      console.warn(`GitHub API ${res.status} on ${url}; retrying in ${waitMs}ms...`);
      await sleep(waitMs);
      continue;
    }

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`GitHub API ${res.status} for ${url}: ${body.slice(0, 200)}`);
    }

    if (remaining !== null && Number(remaining) <= 5) {
      console.warn(`Low GitHub API rate limit remaining: ${remaining} (resets ${resetAt ?? 'soon'})`);
    }

    const data = await res.json();
    return { ok: true, status: res.status, data, headers: res.headers };
  }
  throw new Error(`Failed to fetch ${url} after ${retries + 1} attempts`);
}

function parseNextLink(linkHeader) {
  if (!linkHeader) return null;
  for (const part of linkHeader.split(',')) {
    const match = part.match(/<([^>]+)>;\s*rel="next"/);
    if (match) return match[1];
  }
  return null;
}

async function ghFetchPaginated(initialUrl) {
  const items = [];
  let nextUrl = initialUrl;
  while (nextUrl) {
    const { data, headers } = await ghFetch(nextUrl);
    if (Array.isArray(data)) {
      items.push(...data);
    } else {
      break;
    }
    nextUrl = parseNextLink(headers.get('link'));
  }
  return items;
}

function toDateOnly(iso) {
  if (!iso) return null;
  return String(iso).slice(0, 10);
}

function getExt(filename) {
  const idx = filename.lastIndexOf('.');
  return idx === -1 ? '' : filename.slice(idx).toLowerCase();
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let val = bytes / 1024;
  let unitIdx = 0;
  while (val >= 1024 && unitIdx < units.length - 1) {
    val /= 1024;
    unitIdx++;
  }
  return `${val >= 100 ? Math.round(val) : val.toFixed(1)} ${units[unitIdx]}`;
}

function assetLabel(name, ext) {
  const lower = name.toLowerCase();
  if (ext === '.apk') return 'APK';
  if (ext === '.zip') return lower.includes('portable') ? 'Portable .zip' : 'ZIP';
  if (ext === '.exe') {
    if (lower.includes('setup') || lower.includes('installer')) return 'Setup .exe';
    return 'Portable .exe';
  }
  return ext.replace('.', '').toUpperCase() || 'File';
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sortAssets(assets) {
  const rank = (a) => {
    if (a.ext === '.apk') return 0;
    if (a.ext === '.exe' && a.label === 'Setup .exe') return 1;
    if (a.ext === '.exe') return 2;
    if (a.ext === '.zip') return 3;
    return 4;
  };
  return [...assets].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

function deriveStack(repo) {
  const curated = CURATED_COPY[repo.name];
  if (curated?.stack) return curated.stack;
  const parts = [];
  if (repo.language) parts.push(repo.language);
  for (const topic of repo.topics || []) {
    if (parts.length >= 3) break;
    const pretty = topic.replace(/-/g, ' ');
    if (repo.language && pretty.toLowerCase() === repo.language.toLowerCase()) continue;
    parts.push(pretty);
  }
  return parts.join(' · ') || 'Open Source';
}

async function fetchProjectDetails(repo) {
  // Single paginated releases request provides both total downloads and the latest release,
  // saving one API call per repository compared to querying /releases/latest separately.
  const [allReleases, runsRes] = await Promise.all([
    ghFetchPaginated(`${API_BASE}/repos/${OWNER}/${repo.name}/releases?per_page=100`).catch((err) => {
      if (err instanceof RateLimitError) throw err;
      console.warn(`Could not list releases for ${repo.name}: ${err.message}`);
      return [];
    }),
    ghFetch(`${API_BASE}/repos/${OWNER}/${repo.name}/actions/runs?per_page=10`, { allow404: true }).catch((err) => {
      if (err instanceof RateLimitError) throw err;
      console.warn(`Could not fetch actions runs for ${repo.name}: ${err.message}`);
      return { ok: false, data: null };
    }),
  ]);

  const publishedReleases = (allReleases || []).filter((r) => !r.draft);
  let totalDownloads = 0;
  for (const rel of publishedReleases) {
    for (const asset of rel.assets || []) {
      totalDownloads += Number(asset.download_count || 0);
    }
  }

  const latestStable =
    publishedReleases
      .filter((r) => !r.prerelease)
      .sort((a, b) => String(b.published_at || b.created_at || '').localeCompare(String(a.published_at || a.created_at || '')))[0] ||
    null;

  let latestRelease = null;
  if (latestStable) {
    const rel = latestStable;
    const downloadAssets = sortAssets(
      (rel.assets || [])
        .map((a) => {
          const ext = getExt(a.name);
          if (!DOWNLOAD_EXTENSIONS.has(ext)) return null;
          return {
            name: a.name,
            label: assetLabel(a.name, ext),
            ext,
            size_bytes: Number(a.size || 0),
            download_count: Number(a.download_count || 0),
            url: a.browser_download_url,
          };
        })
        .filter(Boolean)
    );

    latestRelease = {
      tag_name: rel.tag_name,
      name: rel.name || rel.tag_name,
      published_at: rel.published_at || null,
      published_date: toDateOnly(rel.published_at),
      html_url: rel.html_url,
      assets: downloadAssets,
    };
  }

  let ci = { status: 'none', conclusion: null, name: null, updated_at: null, html_url: null };
  if (runsRes.ok && runsRes.data && Array.isArray(runsRes.data.workflow_runs) && runsRes.data.workflow_runs.length > 0) {
    const runs = runsRes.data.workflow_runs;
    const preferred =
      runs.find((r) => r.name === 'CI' && r.status === 'completed' && r.conclusion !== 'skipped') ||
      runs.find((r) => r.status === 'completed' && r.conclusion !== 'skipped') ||
      runs.find((r) => r.name === 'CI' && r.conclusion !== 'skipped') ||
      runs[0];
    ci = {
      name: preferred.name || 'CI',
      status: preferred.status || 'unknown',
      conclusion: preferred.conclusion || null,
      updated_at: preferred.updated_at || null,
      html_url: preferred.html_url || null,
    };
  }

  const curated = CURATED_COPY[repo.name];
  return {
    name: repo.name,
    title: curated?.title || repo.name,
    url: repo.html_url,
    homepage: repo.homepage || null,
    description: repo.description || '',
    summary: curated?.summary || repo.description || '',
    stack: deriveStack(repo),
    language: repo.language || null,
    topics: Array.isArray(repo.topics) ? [...repo.topics].sort() : [],
    stars: Number(repo.stargazers_count || 0),
    default_branch: repo.default_branch || 'main',
    pushed_at: repo.pushed_at || null,
    pushed_date: toDateOnly(repo.pushed_at),
    release_count: publishedReleases.length,
    total_downloads: totalDownloads,
    latest_release: latestRelease,
    ci,
  };
}

function sortProjects(projects) {
  const rank = new Map(CURATED_ORDER.map((name, i) => [name.toLowerCase(), i]));
  return [...projects].sort((a, b) => {
    const ra = rank.has(a.name.toLowerCase()) ? rank.get(a.name.toLowerCase()) : Number.MAX_SAFE_INTEGER;
    const rb = rank.has(b.name.toLowerCase()) ? rank.get(b.name.toLowerCase()) : Number.MAX_SAFE_INTEGER;
    if (ra !== rb) return ra - rb;
    return String(b.pushed_at || '').localeCompare(String(a.pushed_at || ''));
  });
}

function computeContentHash(projects) {
  return crypto.createHash('sha256').update(JSON.stringify(projects)).digest('hex').slice(0, 16);
}

function renderCiBadge(ci) {
  if (!ci || ci.status === 'none' || !ci.html_url) return '';
  let stateClass = 'ci-pending';
  let stateLabel = 'CI running';
  if (ci.status === 'completed') {
    if (ci.conclusion === 'success') {
      stateClass = 'ci-pass';
      stateLabel = 'CI passing';
    } else if (ci.conclusion === 'failure' || ci.conclusion === 'timed_out') {
      stateClass = 'ci-fail';
      stateLabel = 'CI failing';
    } else {
      stateClass = 'ci-pending';
      stateLabel = `CI ${ci.conclusion || 'neutral'}`;
    }
  }
  return `<a class="ci-badge ${stateClass}" href="${escapeHtml(ci.html_url)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(`${ci.name || 'CI'}: ${stateLabel}`)}"><span class="ci-dot" aria-hidden="true"></span><span>${escapeHtml(stateClass === 'ci-pass' ? 'CI' : stateClass === 'ci-fail' ? 'CI fail' : 'CI')}</span></a>`;
}

function renderProjectRow(project, { hidden = false } = {}) {
  const tabIndexAttr = hidden ? ' tabindex="-1"' : '';
  const release = project.latest_release;
  const href = release?.html_url || project.url;
  const versionText = release?.tag_name || 'Source';
  const yearSource = release?.published_date || project.pushed_date || '';
  const yearText = yearSource ? yearSource.slice(0, 4) : '';
  const metaText = yearText ? `${versionText} · ${yearText}` : versionText;
  const dateTitle = release?.published_date
    ? `Released ${release.published_date}${project.total_downloads > 0 ? ` · ${project.total_downloads} total downloads` : ''}`
    : `Updated ${project.pushed_date || 'recently'}`;

  const assetLinks = (release?.assets || []).map((a) => {
    const sizeText = formatBytes(a.size_bytes);
    const title = sizeText ? `Download ${a.name} (${sizeText})` : `Download ${a.name}`;
    return `<a class="dl-chip" href="${escapeHtml(a.url)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(title)}"${tabIndexAttr}><span class="dl-icon" aria-hidden="true">&darr;</span><span>${escapeHtml(a.label)}</span></a>`;
  });

  const dlSummary =
    project.total_downloads > 0
      ? `<span class="work-dl-count" title="Total downloads across all releases">${project.total_downloads} dl</span>`
      : '';

  const actionsHtml =
    assetLinks.length > 0 || dlSummary
      ? `\n            <span class="work-actions">${assetLinks.join('')}${dlSummary}</span>`
      : '';

  const ciHtml = renderCiBadge(project.ci).replace('<a ', `<a${tabIndexAttr} `);

  return `          <div class="work-row">
            <a class="work-title-col" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer"${tabIndexAttr}>
              <span class="work-title">${escapeHtml(project.title)}</span>
              <span class="work-stack">${escapeHtml(project.stack)}</span>
            </a>
            <div class="work-body-col">
              <a class="work-desc" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer"${tabIndexAttr}>${escapeHtml(project.summary)}</a>${actionsHtml}
            </div>
            <div class="work-meta-col">
              <a class="work-meta" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(dateTitle)}"${tabIndexAttr}><span>${escapeHtml(metaText)}</span><span class="work-arrow" aria-hidden="true">&#8599;</span></a>
              ${ciHtml}
            </div>
          </div>`;
}

function renderAutoSyncHtml(projects, syncedDate) {
  const visible = projects.slice(0, FEATURED_VISIBLE_COUNT);
  const extra = projects.slice(FEATURED_VISIBLE_COUNT);

  const visibleHtml = visible.map((p) => renderProjectRow(p)).join('\n\n');
  let extraBlock = '';
  let toggleBlock = '';

  if (extra.length > 0) {
    const extraHtml = extra.map((p) => renderProjectRow(p, { hidden: true })).join('\n\n');
    extraBlock = `

          <div class="work-extra" id="more-projects" aria-hidden="true">
            <div class="work-extra-inner">
${extraHtml}
            </div>
          </div>`;
    const noun = extra.length === 1 ? 'project' : 'projects';
    toggleBlock = `

        <div class="work-controls">
          <button class="toggle-btn" id="toggle-projects" type="button" aria-expanded="false" aria-controls="more-projects" data-count="${extra.length}">
            <span class="toggle-icon" aria-hidden="true">+</span>
            <span id="toggle-label">Show ${extra.length} more ${noun}</span>
          </button>
          <p class="sync-note">Synced every Saturday &middot; Last updated ${escapeHtml(syncedDate)} &middot; <a href="data/projects.json" target="_blank" rel="noopener noreferrer">JSON</a></p>
        </div>`;
  } else {
    toggleBlock = `

        <div class="work-controls">
          <p class="sync-note">Synced every Saturday &middot; Last updated ${escapeHtml(syncedDate)} &middot; <a href="data/projects.json" target="_blank" rel="noopener noreferrer">JSON</a></p>
        </div>`;
  }

  return `${START_MARKER}
        <div class="work-list">
${visibleHtml}${extraBlock}
        </div>${toggleBlock}
        ${END_MARKER}`;
}

function replaceMarkerBlock(content, newBlock) {
  const startIdx = content.indexOf(START_MARKER);
  const endIdx = content.indexOf(END_MARKER);
  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) {
    throw new Error(`Missing or invalid ${START_MARKER} / ${END_MARKER} markers in index.html`);
  }
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const normalizedBlock = newBlock.replace(/\r?\n/g, eol);
  return content.slice(0, startIdx) + normalizedBlock + content.slice(endIdx + END_MARKER.length);
}

function readExistingPayload() {
  if (!fs.existsSync(DATA_PATH)) return null;
  try {
    return JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
  } catch {
    return null;
  }
}

async function main() {
  console.log(`Syncing public repositories for @${OWNER}${DRY_RUN ? ' (dry-run)' : ''}...`);

  const allRepos = await ghFetchPaginated(
    `${API_BASE}/users/${OWNER}/repos?type=public&per_page=100&sort=pushed`
  );

  // Strict public-only guard — never include private, archived, forked, or meta repos.
  const publicRepos = allRepos.filter(
    (r) =>
      r.private === false &&
      r.archived === false &&
      r.fork === false &&
      !EXCLUDED_REPOS.has(r.name)
  );

  console.log(`Fetched ${allRepos.length} public repos; ${publicRepos.length} active project repos selected.`);

  const projects = [];
  for (const repo of publicRepos) {
    projects.push(await fetchProjectDetails(repo));
  }

  const ordered = sortProjects(projects);
  const contentHash = computeContentHash(ordered);
  const existing = readExistingPayload();
  const today = new Date().toISOString().slice(0, 10);
  const unchanged = existing?.content_hash === contentHash && !FORCE;
  const syncedDate = unchanged && existing?.synced_at ? existing.synced_at : today;

  const payload = {
    schema_version: 1,
    owner: OWNER,
    schedule: SCHEDULE_LABEL,
    synced_at: syncedDate,
    content_hash: contentHash,
    project_count: ordered.length,
    total_downloads: ordered.reduce((sum, p) => sum + p.total_downloads, 0),
    projects: ordered,
  };

  const jsonOutput = `${JSON.stringify(payload, null, 2)}\n`;
  const existingHtml = fs.readFileSync(HTML_PATH, 'utf8');
  const markerBlock = renderAutoSyncHtml(ordered, syncedDate);
  const nextHtml = replaceMarkerBlock(existingHtml, markerBlock);

  const jsonChanged = !fs.existsSync(DATA_PATH) || fs.readFileSync(DATA_PATH, 'utf8') !== jsonOutput;
  const htmlChanged = existingHtml !== nextHtml;

  console.log('');
  console.log('Repo                          Version    DL   CI        Updated     Assets');
  console.log('--------------------------------------------------------------------------------');
  for (const p of ordered) {
    const ver = (p.latest_release?.tag_name || '—').padEnd(10);
    const dl = String(p.total_downloads).padStart(3);
    const ciState =
      p.ci.status === 'none'
        ? '—'
        : p.ci.status === 'completed'
          ? p.ci.conclusion || 'done'
          : p.ci.status;
    const assets = (p.latest_release?.assets || []).map((a) => a.ext).join(',');
    console.log(
      `${p.name.padEnd(29)} ${ver} ${dl}  ${ciState.padEnd(9)} ${(p.pushed_date || '—').padEnd(11)} ${assets || '—'}`
    );
  }
  console.log('');
  console.log(
    `Content hash: ${contentHash} | unchanged=${unchanged} | jsonChanged=${jsonChanged} | htmlChanged=${htmlChanged}`
  );

  if (DRY_RUN) {
    console.log('Dry-run mode: no files written.');
    return;
  }

  if (unchanged && !jsonChanged && !htmlChanged) {
    console.log('No changes detected — skipping file writes for clean commit history.');
    return;
  }

  fs.mkdirSync(path.dirname(DATA_PATH), { recursive: true });
  if (jsonChanged) {
    fs.writeFileSync(DATA_PATH, jsonOutput, 'utf8');
    console.log(`Updated ${path.relative(ROOT, DATA_PATH)}`);
  }
  if (htmlChanged) {
    fs.writeFileSync(HTML_PATH, nextHtml, 'utf8');
    console.log(`Updated ${path.relative(ROOT, HTML_PATH)}`);
  }
}

main().catch((err) => {
  if (err instanceof RateLimitError) {
    console.error(`ERROR: ${err.message}`);
    process.exit(1);
  }
  console.error(`ERROR: ${err.message}`);
  process.exit(1);
});
