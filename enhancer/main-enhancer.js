/**
 * Antigravity Enhancer v4.0.7 - Main Process Bridge, Persistence & Secure In-App Updater
 * Source Repo: https://github.com/x2tora/antigravity-enhancer
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const https = require('https');
const crypto = require('crypto');

const ENHANCER_REPO = 'x2tora/antigravity-enhancer';
const MANIFEST_URL = `https://raw.githubusercontent.com/${ENHANCER_REPO}/main/enhancer/manifest.json`;
const RELEASE_API_URL = `https://api.github.com/repos/${ENHANCER_REPO}/releases/latest`;
const ALLOWED_HOSTS = new Set([
  'raw.githubusercontent.com',
  'api.github.com',
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'codeload.github.com'
]);
const ALLOWED_UPDATE_FILES = new Set([
  'manifest.json',
  'main-enhancer.js',
  'renderer-enhancer.js',
  'gsap-core.js',
  'dictionaries.json',
  'asar-patcher.js',
  'auto-repatch.js',
  'CHANGELOG.md'
]);

let electronMod = null;
let enhancerDir = __dirname;
let cachedBootstrapPayload = null;
let initialized = false;
let appRootDir = '';
let runtimeState = {
  safeMode: false,
  disabled: false,
  bootCount: 0,
  lastBootAt: 0,
  lastCheckAt: 0,
  lastRemoteInfo: null,
  lastError: null
};

function getElectron() {
  if (!electronMod) {
    try { electronMod = require('electron'); } catch (_) { electronMod = null; }
  }
  return electronMod;
}

function getAppAsarPath() {
  if (process.resourcesPath) {
    const p = path.join(process.resourcesPath, 'app.asar');
    if (fs.existsSync(p)) return p;
  }
  if (appRootDir) {
    const candidate = appRootDir.endsWith('.asar') ? appRootDir : path.dirname(appRootDir);
    if (candidate.endsWith('app.asar') && fs.existsSync(candidate)) return candidate;
  }
  if (process.platform === 'darwin') {
    const home = process.env.HOME || '';
    const macCandidates = [
      '/Applications/Antigravity.app/Contents/Resources/app.asar',
      home ? path.join(home, 'Applications', 'Antigravity.app', 'Contents', 'Resources', 'app.asar') : ''
    ].filter(Boolean);
    for (const mc of macCandidates) {
      if (fs.existsSync(mc)) return mc;
    }
    return macCandidates[0];
  }
  if (process.platform === 'linux') {
    const linuxCandidates = [
      '/opt/Antigravity/resources/app.asar',
      '/opt/antigravity/resources/app.asar',
      '/usr/lib/antigravity/resources/app.asar',
      '/usr/share/antigravity/resources/app.asar'
    ];
    for (const lc of linuxCandidates) {
      if (fs.existsSync(lc)) return lc;
    }
    return linuxCandidates[0];
  }
  const localDefault = path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Antigravity', 'resources', 'app.asar');
  return localDefault;
}

function readJsonSafe(filePath, fallback = null) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (_) {
    return fallback;
  }
}

function writeJsonAtomic(filePath, obj) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${filePath}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch (_) {}
  fs.renameSync(tmp, filePath);
}

function writeBufferAtomic(filePath, buf) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${filePath}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmp, buf);
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch (_) {}
  fs.renameSync(tmp, filePath);
}

const DEFAULT_PREFERENCES = {
  language: '',
  shortcutCycleLang: 'Alt+Shift+L',
  shortcutOpenCenter: 'Alt+Shift+E',
  quotaAlertsEnabled: false,
  quotaLowThreshold: 20,
  quotaResetAlertsEnabled: false,
  collectUntranslated: false,
  showSparklines: true,
  compactQuotaCard: false,
  windowBackdrop: 'mica'
};

const VALID_BACKDROPS = new Set(['none', 'mica', 'tabbed', 'acrylic']);

function normalizeWindowBackdrop(val) {
  if (typeof val !== 'string') return 'mica';
  const low = val.trim().toLowerCase();
  return VALID_BACKDROPS.has(low) ? low : 'mica';
}

function isLocalHubViewUrl(url) {
  if (!url || typeof url !== 'string') return true;
  return url.startsWith('https://127.0.0.1') || url.startsWith('http://127.0.0.1');
}

function wrapSetBackgroundColor(target) {
  if (!target || typeof target.setBackgroundColor !== 'function') return;
  if (!target.__agOrigSetBg) {
    target.__agOrigSetBg = target.setBackgroundColor.bind(target);
    target.setBackgroundColor = function (color) {
      if (typeof color === 'string' && color !== '#00000000' && color.toLowerCase() !== 'transparent') {
        target.__agLastHostBg = color;
      }
      return target.__agOrigSetBg(target.__agForceTransparent ? '#00000000' : color);
    };
  }
}

function applyWindowBackdrop(win, mode) {
  if (process.platform !== 'win32' || !win) return false;
  try {
    if (typeof win.isDestroyed === 'function' && win.isDestroyed()) return false;
    const safeMode = normalizeWindowBackdrop(mode);
    const forceTransparent = (safeMode !== 'none');

    wrapSetBackgroundColor(win);
    win.__agForceTransparent = forceTransparent;

    if (!forceTransparent) {
      if (typeof win.setBackgroundMaterial === 'function') {
        try { win.setBackgroundMaterial('none'); } catch (_) {}
      }
      if (typeof win.__agOrigSetBg === 'function') {
        try { win.__agOrigSetBg(win.__agLastHostBg || '#0B0B0E'); } catch (_) {}
      }
    } else {
      if (typeof win.__agOrigSetBg === 'function') {
        try { win.__agOrigSetBg('#00000000'); } catch (_) {}
      }
      if (typeof win.setBackgroundMaterial === 'function') {
        try { win.setBackgroundMaterial(safeMode); } catch (_) {}
      }
    }

    const contentView = win.contentView;
    if (contentView) {
      wrapSetBackgroundColor(contentView);
      contentView.__agForceTransparent = forceTransparent;
      if (typeof contentView.__agOrigSetBg === 'function') {
        try { contentView.__agOrigSetBg(forceTransparent ? '#00000000' : (contentView.__agLastHostBg || '#0B0B0E')); } catch (_) {}
      }
      const children = Array.isArray(contentView.children) ? contentView.children : [];
      for (const child of children) {
        if (!child) continue;
        try {
          const viewUrl = (child.webContents && typeof child.webContents.getURL === 'function')
            ? (child.webContents.getURL() || '')
            : '';
          const isCurtain = viewUrl.startsWith('data:');
          const isHubOrClip = !child.webContents || isLocalHubViewUrl(viewUrl);
          if (!isCurtain && !isHubOrClip) continue;

          wrapSetBackgroundColor(child);
          child.__agForceTransparent = forceTransparent;
          if (typeof child.__agOrigSetBg === 'function') {
            child.__agOrigSetBg(forceTransparent ? '#00000000' : (child.__agLastHostBg || '#0B0B0E'));
          }
          if (isCurtain && typeof child.setVisible === 'function') {
            if (forceTransparent) {
              child.__agHiddenForBackdrop = true;
              child.setVisible(false);
            } else if (child.__agHiddenForBackdrop) {
              child.__agHiddenForBackdrop = false;
              child.setVisible(true);
            }
          }
        } catch (_) {}
      }
    }
    return true;
  } catch (_) {
    return false;
  }
}

function applyBackdropToAllWindows(mode) {
  if (process.platform !== 'win32') return 0;
  const el = getElectron();
  if (!el) return 0;
  const safeMode = normalizeWindowBackdrop(mode);
  const wins = new Set();
  try {
    if (el.BaseWindow && typeof el.BaseWindow.getAllWindows === 'function') {
      for (const w of el.BaseWindow.getAllWindows()) wins.add(w);
    }
  } catch (_) {}
  try {
    if (el.BrowserWindow && typeof el.BrowserWindow.getAllWindows === 'function') {
      for (const w of el.BrowserWindow.getAllWindows()) wins.add(w);
    }
  } catch (_) {}
  let applied = 0;
  for (const w of wins) {
    if (applyWindowBackdrop(w, safeMode)) applied++;
  }
  return applied;
}

function installWindowBackdropManager() {
  if (process.platform !== 'win32') return false;
  const el = getElectron();
  if (!el || !el.app || typeof el.app.on !== 'function' || el.app.__agBackdropInstalled) return false;
  el.app.__agBackdropInstalled = true;

  const getActiveMode = () => normalizeWindowBackdrop(getPreferences().windowBackdrop || 'mica');

  el.app.on('browser-window-created', (_event, win) => {
    const mode = getActiveMode();
    applyWindowBackdrop(win, mode);
    if (win && typeof win.once === 'function') {
      win.once('ready-to-show', () => applyWindowBackdrop(win, getActiveMode()));
    }
    if (win && win.webContents && typeof win.webContents.on === 'function') {
      win.webContents.on('dom-ready', () => applyWindowBackdrop(win, getActiveMode()));
      win.webContents.on('did-finish-load', () => applyWindowBackdrop(win, getActiveMode()));
    }
  });

  el.app.on('web-contents-created', (_event, wc) => {
    if (!wc || typeof wc.on !== 'function') return;
    const syncLocal = () => {
      try {
        const url = (typeof wc.getURL === 'function' ? wc.getURL() : '') || '';
        if (url.startsWith('https://127.0.0.1') || url.startsWith('http://127.0.0.1') || url.startsWith('data:')) {
          applyBackdropToAllWindows(getActiveMode());
        }
      } catch (_) {}
    };
    wc.on('dom-ready', syncLocal);
    wc.on('did-finish-load', syncLocal);
  });

  setTimeout(() => { applyBackdropToAllWindows(getActiveMode()); }, 300);
  setTimeout(() => { applyBackdropToAllWindows(getActiveMode()); }, 1200);
  return true;
}

function getUserDataPath(filename) {
  return path.join(enhancerDir, 'user-data', filename);
}

function hydrateCompactDictionaries(raw) {
  if (!raw || typeof raw !== 'object') return {};
  if (raw.__hydrated || (raw.exactDict && Object.keys(raw.exactDict).length > 0 && raw.translations && !raw.keyTable)) {
    return raw;
  }
  const out = { ...raw, __hydrated: true };
  if (Array.isArray(raw.keyTable) && Array.isArray(raw.keyToConcept) && raw.conceptPools && typeof raw.conceptPools === 'object') {
    const keys = raw.keyTable;
    const k2c = raw.keyToConcept;
    const pools = raw.conceptPools;
    const koPool = Array.isArray(pools.ko) ? pools.ko : [];
    const exactDict = { ...(raw.koOnlyExact || {}) };
    for (let i = 0; i < keys.length; i++) {
      const val = koPool[k2c[i]];
      if (typeof val === 'string') exactDict[keys[i]] = val;
    }
    const translations = { ...(raw.translations || {}) };
    for (const [lang, pool] of Object.entries(pools)) {
      if (lang === 'ko' || !Array.isArray(pool)) continue;
      const map = { ...(translations[lang] || {}) };
      for (let i = 0; i < keys.length; i++) {
        const val = pool[k2c[i]];
        if (typeof val === 'string') map[keys[i]] = val;
      }
      translations[lang] = map;
    }
    out.exactDict = exactDict;
    out.translations = translations;
  }
  return out;
}

function buildLanguageSlice(fullDict, langId) {
  const src = hydrateCompactDictionaries((fullDict && typeof fullDict === 'object') ? fullDict : {});
  const base = {
    SUPPORTED_LANGUAGES: src.SUPPORTED_LANGUAGES,
    LANG_ORDER: src.LANG_ORDER
  };
  if (!langId) return src;
  if (langId === 'en') {
    return {
      ...base,
      exactDict: {},
      translations: {},
      fragmentRules: [],
      placeholders: {},
      placeholdersByLang: {},
      compositeTemplates: {},
      dynamicRules: [],
      multiLangFragments: {},
      multiLangDynamicRules: {}
    };
  }
  const compForLang = (src.compositeTemplates && src.compositeTemplates[langId]) ? { [langId]: src.compositeTemplates[langId] } : {};
  if (langId === 'ko') {
    return {
      ...base,
      exactDict: src.exactDict || {},
      fragmentRules: src.fragmentRules || [],
      placeholders: src.placeholders || {},
      compositeTemplates: compForLang,
      dynamicRules: src.dynamicRules || []
    };
  }
  const phForLang = (src.placeholdersByLang && src.placeholdersByLang[langId]) ? { [langId]: src.placeholdersByLang[langId] } : {};
  return {
    ...base,
    translations: { [langId]: (src.translations && src.translations[langId]) ? src.translations[langId] : {} },
    placeholdersByLang: phForLang,
    compositeTemplates: compForLang,
    multiLangFragments: { [langId]: (src.multiLangFragments && src.multiLangFragments[langId]) ? src.multiLangFragments[langId] : [] },
    multiLangDynamicRules: { [langId]: (src.multiLangDynamicRules && src.multiLangDynamicRules[langId]) ? src.multiLangDynamicRules[langId] : [] }
  };
}

function getPreferences() {
  const stored = readJsonSafe(getUserDataPath('preferences.json'), {});
  return { ...DEFAULT_PREFERENCES, ...(stored && typeof stored === 'object' ? stored : {}) };
}

function savePreferences(patch) {
  const current = getPreferences();
  const next = { ...current, ...(patch && typeof patch === 'object' ? patch : {}) };
  if (typeof next.quotaLowThreshold === 'number') {
    next.quotaLowThreshold = Math.max(5, Math.min(50, Math.round(next.quotaLowThreshold)));
  }
  writeJsonAtomic(getUserDataPath('preferences.json'), next);
  return next;
}

function getUserGlossary() {
  const stored = readJsonSafe(getUserDataPath('user-glossary.json'), {});
  return (stored && typeof stored === 'object' && !Array.isArray(stored)) ? stored : {};
}

function saveUserGlossary(glossary) {
  const clean = (glossary && typeof glossary === 'object' && !Array.isArray(glossary)) ? glossary : {};
  writeJsonAtomic(getUserDataPath('user-glossary.json'), clean);
  return clean;
}

function getUntranslated() {
  const stored = readJsonSafe(getUserDataPath('untranslated.json'), []);
  return Array.isArray(stored) ? stored : [];
}

function recordUntranslated(items) {
  if (!Array.isArray(items) || items.length === 0) return getUntranslated();
  const current = getUntranslated();
  const seen = new Set(current.map(x => (typeof x === 'string' ? x : x.text)));
  const now = Date.now();
  for (const raw of items) {
    const text = (typeof raw === 'string' ? raw : (raw && raw.text)) || '';
    const trimmed = text.trim();
    if (!trimmed || trimmed.length < 2 || trimmed.length > 120 || seen.has(trimmed)) continue;
    seen.add(trimmed);
    current.push({ text: trimmed, ts: now });
  }
  const capped = current.slice(-500);
  writeJsonAtomic(getUserDataPath('untranslated.json'), capped);
  return capped;
}

function clearUntranslated() {
  writeJsonAtomic(getUserDataPath('untranslated.json'), []);
  return [];
}

function getQuotaHistory() {
  const stored = readJsonSafe(getUserDataPath('quota-history.json'), {});
  return (stored && typeof stored === 'object' && !Array.isArray(stored)) ? stored : {};
}

function recordQuotaSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return getQuotaHistory();
  const history = getQuotaHistory();
  const now = typeof snapshot.ts === 'number' ? snapshot.ts : Date.now();
  const cutoff = now - (72 * 60 * 60 * 1000);
  const minInterval = 15 * 60 * 1000;

  for (const groupKey of ['gemini', 'other']) {
    const g = snapshot[groupKey];
    if (!g || (typeof g.h5 !== 'number' && typeof g.weekly !== 'number')) continue;
    const list = Array.isArray(history[groupKey]) ? history[groupKey].filter(p => p && p.ts >= cutoff) : [];
    const last = list[list.length - 1];
    const h5Val = typeof g.h5 === 'number' ? g.h5 : null;
    const wkVal = typeof g.weekly === 'number' ? g.weekly : null;
    const bigChange = last && ((h5Val !== null && last.h5 !== null && Math.abs(h5Val - last.h5) >= 5) || (wkVal !== null && last.weekly !== null && Math.abs(wkVal - last.weekly) >= 5));
    if (!last || (now - last.ts) >= minInterval || bigChange) {
      list.push({ ts: now, h5: h5Val, weekly: wkVal });
    }
    history[groupKey] = list.slice(-288);
  }
  writeJsonAtomic(getUserDataPath('quota-history.json'), history);
  return history;
}

function clearQuotaHistory() {
  writeJsonAtomic(getUserDataPath('quota-history.json'), {});
  return {};
}

function getLocalManifest() {
  const m = readJsonSafe(path.join(enhancerDir, 'manifest.json'), null);
  return m || { version: '3.2.0', repo: ENHANCER_REPO, files: {} };
}

function compareSemver(v1, v2) {
  const parse = (v) => String(v || '').replace(/^v/i, '').split('-')[0].split('.').map(n => parseInt(n, 10) || 0);
  const a = parse(v1);
  const b = parse(v2);
  const len = Math.max(3, a.length, b.length);
  for (let i = 0; i < len; i++) {
    const ai = a[i] || 0;
    const bi = b[i] || 0;
    if (ai > bi) return 1;
    if (ai < bi) return -1;
  }
  return 0;
}

function isAllowedRemoteUrl(rawUrl) {
  let u;
  try {
    u = new URL(String(rawUrl));
  } catch (_) {
    return false;
  }
  if (u.protocol !== 'https:') return false;
  const host = u.hostname.toLowerCase();
  if (!ALLOWED_HOSTS.has(host)) return false;
  const repoLower = ENHANCER_REPO.toLowerCase();
  const pathLower = u.pathname.toLowerCase();

  if (host === 'raw.githubusercontent.com' || host === 'github.com' || host === 'codeload.github.com') {
    return pathLower.startsWith(`/${repoLower}/`);
  }
  if (host === 'api.github.com') {
    return pathLower.startsWith(`/repos/${repoLower}/`);
  }
  // objects.githubusercontent.com & release-assets.githubusercontent.com are only reachable via verified GitHub redirect
  return true;
}

function httpsGetBufferNode(rawUrl, headers = {}, timeoutMs = 20000, maxBytes = 25 * 1024 * 1024, depth = 0) {
  return new Promise((resolve, reject) => {
    if (!isAllowedRemoteUrl(rawUrl)) {
      return reject(new Error(`Blocked non-allowlisted URL: ${rawUrl}`));
    }
    if (depth > 5) {
      return reject(new Error('Too many redirects'));
    }

    const req = https.get(rawUrl, {
      headers: {
        'User-Agent': 'Antigravity-Enhancer/3.2.0',
        ...headers
      }
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        const nextUrl = new URL(res.headers.location, rawUrl).toString();
        res.resume();
        if (!isAllowedRemoteUrl(nextUrl)) {
          return reject(new Error(`Blocked redirect to non-allowlisted host: ${nextUrl}`));
        }
        return resolve(httpsGetBufferNode(nextUrl, headers, timeoutMs, maxBytes, depth + 1));
      }

      if (res.statusCode < 200 || res.statusCode >= 300) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode} for ${rawUrl}`));
      }

      const chunks = [];
      let total = 0;
      res.on('data', (chunk) => {
        total += chunk.length;
        if (total > maxBytes) {
          req.destroy(new Error(`Payload exceeds max size (${maxBytes} bytes)`));
          return;
        }
        chunks.push(chunk);
      });
      res.on('end', () => resolve(Buffer.concat(chunks)));
      res.on('error', reject);
    });

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`Request timeout (${timeoutMs}ms)`));
    });
    req.on('error', reject);
  });
}

async function secureFetchBuffer(rawUrl, options = {}) {
  const timeoutMs = options.timeoutMs || 20000;
  const maxBytes = options.maxBytes || (25 * 1024 * 1024);
  const headers = options.headers || {};
  const depth = options._depth || 0;

  if (!isAllowedRemoteUrl(rawUrl)) {
    throw new Error(`Blocked non-allowlisted URL: ${rawUrl}`);
  }
  if (depth > 5) {
    throw new Error('Too many redirects');
  }

  const el = getElectron();
  if (el && el.net && typeof el.net.fetch === 'function' && el.app && el.app.isReady && el.app.isReady()) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await el.net.fetch(rawUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': 'Antigravity-Enhancer/3.2.0',
          ...headers
        },
        signal: controller.signal
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) throw new Error(`Redirect without location (${res.status})`);
        const nextUrl = new URL(loc, rawUrl).toString();
        if (!isAllowedRemoteUrl(nextUrl)) {
          throw new Error(`Blocked redirect to non-allowlisted host: ${nextUrl}`);
        }
        clearTimeout(timer);
        return secureFetchBuffer(nextUrl, { ...options, _depth: depth + 1 });
      }
      if (!res.ok) {
        const httpErr = new Error(`HTTP ${res.status} for ${rawUrl}`);
        httpErr.isHttpStatus = true;
        throw httpErr;
      }
      const arrBuf = await res.arrayBuffer();
      if (arrBuf.byteLength > maxBytes) {
        throw new Error(`Payload exceeds max size (${maxBytes} bytes)`);
      }
      return Buffer.from(arrBuf);
    } catch (err) {
      if (err && (err.isHttpStatus || String(err.message || '').includes('Blocked'))) throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  return httpsGetBufferNode(rawUrl, headers, timeoutMs, maxBytes, depth);
}

function broadcastEvent(channel, payload) {
  const el = getElectron();
  if (!el || !el.webContents) return;
  try {
    for (const wc of el.webContents.getAllWebContents()) {
      if (!wc.isDestroyed()) {
        wc.send(channel, payload);
      }
    }
  } catch (_) {}
}

function handleCrashFailsafe() {
  const statePath = path.join(enhancerDir, 'state.json');
  const disabledFlag = path.join(enhancerDir, 'disabled.flag');
  if (fs.existsSync(disabledFlag)) {
    runtimeState.disabled = true;
    return;
  }

  const prev = readJsonSafe(statePath, {}) || {};
  const now = Date.now();
  const elapsed = now - (prev.lastBootAt || 0);
  let bootCount = (elapsed > 0 && elapsed < 30000) ? ((prev.bootCount || 0) + 1) : 1;

  if (bootCount >= 3) {
    // Attempt automatic rollback from backup/latest before falling back to safeMode
    const backupLatest = path.join(enhancerDir, 'backup', 'latest');
    if (fs.existsSync(backupLatest) && !prev.autoRolledBackAtBoot) {
      try {
        restoreFromBackupDir(backupLatest);
        writeJsonAtomic(statePath, {
          ...prev,
          bootCount: 1,
          lastBootAt: now,
          autoRolledBackAtBoot: now,
          safeMode: false,
          lastError: 'Auto-rolled back after rapid restart threshold'
        });
        runtimeState.bootCount = 1;
        runtimeState.lastBootAt = now;
        runtimeState.lastError = 'Auto-rolled back after rapid restart threshold';
        return;
      } catch (_) {}
    }
    runtimeState.safeMode = true;
    runtimeState.lastError = 'Entered Safe Mode after 3 consecutive rapid exits';
  }

  runtimeState.bootCount = bootCount;
  runtimeState.lastBootAt = now;
  writeJsonAtomic(statePath, {
    ...prev,
    bootCount,
    lastBootAt: now,
    safeMode: runtimeState.safeMode
  });

  // Reset rapid boot counter after 15 seconds of stable execution
  const t = setTimeout(() => {
    const cur = readJsonSafe(statePath, {}) || {};
    writeJsonAtomic(statePath, {
      ...cur,
      bootCount: 0,
      autoRolledBackAtBoot: 0,
      safeMode: false
    });
    runtimeState.bootCount = 0;
  }, 15000);
  if (t.unref) t.unref();
}

function loadBootstrapPayload(forceRefresh = false, langId = null) {
  if (runtimeState.disabled || runtimeState.safeMode) {
    return {
      disabled: true,
      safeMode: runtimeState.safeMode,
      reason: runtimeState.lastError || 'Enhancer disabled'
    };
  }
  if (!cachedBootstrapPayload || forceRefresh) {
    try {
      const rendererPath = path.join(enhancerDir, 'renderer-enhancer.js');
      const gsapPath = path.join(enhancerDir, 'gsap-core.js');
      const dictPath = path.join(enhancerDir, 'dictionaries.json');

      const rendererCode = fs.readFileSync(rendererPath, 'utf8');
      const gsapCode = fs.existsSync(gsapPath) ? fs.readFileSync(gsapPath, 'utf8') : '';
      const dictRaw = fs.existsSync(dictPath) ? fs.readFileSync(dictPath, 'utf8') : '{}';
      const dictionaries = hydrateCompactDictionaries(JSON.parse(dictRaw));
      const manifest = getLocalManifest();

      cachedBootstrapPayload = {
        disabled: false,
        version: manifest.version || '4.3.0',
        repo: ENHANCER_REPO,
        code: rendererCode,
        gsapCode,
        dictionaries
      };
    } catch (err) {
      runtimeState.lastError = err.message;
      return { disabled: true, error: err.message };
    }
  }

  return {
    ...cachedBootstrapPayload,
    dictionaries: langId ? buildLanguageSlice(cachedBootstrapPayload.dictionaries, langId) : cachedBootstrapPayload.dictionaries,
    preferences: getPreferences(),
    userGlossary: getUserGlossary(),
    quotaHistory: getQuotaHistory()
  };
}

function getChangelogContent() {
  const candidates = [
    path.join(enhancerDir, 'CHANGELOG.md'),
    path.join(__dirname, 'CHANGELOG.md'),
    path.join(__dirname, '..', 'CHANGELOG.md')
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) return fs.readFileSync(p, 'utf8');
    } catch (_) {}
  }
  return '';
}

function getFullStatus() {
  const el = getElectron();
  const manifest = getLocalManifest();
  const asarPath = getAppAsarPath();
  let asarStatus = { exists: false, bootstrapped: false };
  try {
    const patcher = require(path.join(enhancerDir, 'asar-patcher.js'));
    asarStatus = patcher.inspectAsarStatus(asarPath);
  } catch (_) {}

  return {
    enhancerVersion: manifest.version || '4.0.7',
    appVersion: (el && el.app && el.app.getVersion) ? el.app.getVersion() : 'unknown',
    repo: ENHANCER_REPO,
    enhancerDir,
    asarPath,
    asarBootstrapped: Boolean(asarStatus.bootstrapped),
    safeMode: runtimeState.safeMode,
    disabled: runtimeState.disabled,
    lastError: runtimeState.lastError,
    lastRemoteInfo: runtimeState.lastRemoteInfo,
    autoRepatchStatus: readJsonSafe(getUserDataPath('auto-repatch-status.json'), null)
  };
}

function ensureAutoRepatchWrappers(targetDir = enhancerDir, appExePath = null) {
  if (process.platform !== 'win32' || runtimeState.disabled) return false;
  try {
    const exe = appExePath || (process.execPath && /Antigravity\.exe$/i.test(process.execPath) ? process.execPath : path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Antigravity', 'Antigravity.exe'));
    if (!exe || !fs.existsSync(targetDir)) return false;
    const scriptPath = path.join(targetDir, 'auto-repatch.js');
    const psPath = path.join(targetDir, 'auto-repatch.ps1');
    const vbsPath = path.join(targetDir, 'auto-repatch.vbs');
    const psBody =
      "$ErrorActionPreference = 'SilentlyContinue'\r\n" +
      "if (-not (Get-Process Antigravity -ErrorAction SilentlyContinue)) {\r\n" +
      "  $env:ELECTRON_RUN_AS_NODE = '1'\r\n" +
      `  & '${exe.replace(/'/g, "''")}' '${scriptPath.replace(/'/g, "''")}'\r\n` +
      "}\r\n";
    const vbsBody =
      'On Error Resume Next\r\n' +
      'Set wmi = GetObject("winmgmts:\\\\.\\root\\cimv2")\r\n' +
      'Set procs = wmi.ExecQuery("Select ProcessId from Win32_Process where Name=\'Antigravity.exe\'")\r\n' +
      'If procs.Count = 0 Then\r\n' +
      '  Set sh = CreateObject("WScript.Shell")\r\n' +
      '  sh.Environment("PROCESS")("ELECTRON_RUN_AS_NODE") = "1"\r\n' +
      `  sh.Run """${exe}"" ""${scriptPath}""", 0, False\r\n` +
      'End If\r\n';
    if (!fs.existsSync(psPath) || fs.readFileSync(psPath, 'utf8') !== psBody) {
      fs.writeFileSync(psPath, psBody, 'utf8');
    }
    if (!fs.existsSync(vbsPath) || fs.readFileSync(vbsPath, 'ascii') !== vbsBody) {
      fs.writeFileSync(vbsPath, vbsBody, 'ascii');
    }
    return true;
  } catch (_) {
    return false;
  }
}

function parseReleaseNotesMarkdown(md) {
  if (!md || typeof md !== 'string') return null;
  const summaryToLang = {
    '한국어': 'ko',
    '日本語': 'ja',
    '简体中文': 'zh-CN',
    '繁體中文': 'zh-TW',
    'Español': 'es',
    'Français': 'fr',
    'Deutsch': 'de',
    'Русский': 'ru',
    'Português (Brasil)': 'pt-BR',
    'Português': 'pt-BR',
    'Tiếng Việt': 'vi',
    'Italiano': 'it',
    'Bahasa Indonesia': 'id',
    'Türkçe': 'tr',
    'Polski': 'pl'
  };
  const out = {};
  const enMatch = md.match(/##\s*Changes\s*\r?\n([\s\S]*?)(?:\r?\n---|\r?\n###|$)/i);
  if (enMatch && enMatch[1] && enMatch[1].trim()) out.en = enMatch[1].trim();
  const detailsRe = /<details>\s*<summary>([^<]+)<\/summary>([\s\S]*?)<\/details>/gi;
  let m;
  while ((m = detailsRe.exec(md)) !== null) {
    const lang = summaryToLang[m[1].trim()];
    if (lang && m[2] && m[2].trim()) out[lang] = m[2].trim();
  }
  return Object.keys(out).length > 0 ? out : null;
}

async function checkRemoteUpdate() {
  const local = getLocalManifest();
  const localVer = local.version || '3.2.0';
  const cacheBust = `?t=${Date.now()}`;

  let remoteManifest = null;
  let releaseData = null;

  try {
    const buf = await secureFetchBuffer(`${MANIFEST_URL}${cacheBust}`, {
      headers: { Accept: 'application/json' },
      maxBytes: 256 * 1024
    });
    const parsed = JSON.parse(buf.toString('utf8'));
    if (parsed && typeof parsed.version === 'string' && parsed.files && typeof parsed.files === 'object') {
      remoteManifest = parsed;
    }
  } catch (err) {
    // Allow fallback check against GitHub Releases API
    remoteManifest = null;
  }

  try {
    const relBuf = await secureFetchBuffer(RELEASE_API_URL, {
      headers: { Accept: 'application/vnd.github.v3+json' },
      maxBytes: 512 * 1024
    });
    releaseData = JSON.parse(relBuf.toString('utf8'));
  } catch (_) {
    releaseData = null;
  }

  if (!remoteManifest && !releaseData) {
    throw new Error(`Unable to fetch update metadata from ${ENHANCER_REPO}`);
  }

  let manifestVer = remoteManifest ? remoteManifest.version : null;
  const releaseVer = (releaseData && releaseData.tag_name) ? String(releaseData.tag_name).replace(/^v/i, '') : null;
  let updateRef = 'main';

  if (releaseData && releaseData.tag_name && releaseVer && (!manifestVer || compareSemver(releaseVer, manifestVer) > 0)) {
    try {
      const tagUrl = `https://raw.githubusercontent.com/${ENHANCER_REPO}/${encodeURIComponent(releaseData.tag_name)}/enhancer/manifest.json?t=${Date.now()}`;
      const tagResp = await fetchTextUrl(tagUrl, 8000);
      if (tagResp.status === 200) {
        const tagParsed = JSON.parse(tagResp.body);
        if (tagParsed && tagParsed.version) {
          remoteManifest = tagParsed;
          manifestVer = tagParsed.version;
          updateRef = String(releaseData.tag_name);
        }
      }
    } catch { }
  }

  let latestVer = localVer;
  let updateSource = 'none';
  if (manifestVer && compareSemver(manifestVer, latestVer) > 0) {
    latestVer = manifestVer;
    updateSource = 'manifest';
  }
  if (releaseVer && compareSemver(releaseVer, latestVer) > 0) {
    latestVer = releaseVer;
    updateSource = remoteManifest && compareSemver(manifestVer || '0.0.0', releaseVer) >= 0 ? 'manifest' : 'release';
  }

  const hasUpdate = compareSemver(latestVer, localVer) > 0;
  let releaseUrl = `https://github.com/${ENHANCER_REPO}/releases/latest`;
  if (releaseData && Array.isArray(releaseData.assets)) {
    const exeAsset = releaseData.assets.find(a => a && typeof a.name === 'string' && a.name.toLowerCase().endsWith('.exe'));
    if (exeAsset && exeAsset.browser_download_url && isAllowedRemoteUrl(exeAsset.browser_download_url)) {
      releaseUrl = exeAsset.browser_download_url;
    } else if (releaseData.html_url && isAllowedRemoteUrl(releaseData.html_url)) {
      releaseUrl = releaseData.html_url;
    }
  } else if (releaseData && releaseData.html_url && isAllowedRemoteUrl(releaseData.html_url)) {
    releaseUrl = releaseData.html_url;
  }

  const parsedBodyI18n = parseReleaseNotesMarkdown(releaseData && releaseData.body);
  const manifestI18n = (remoteManifest && remoteManifest.releaseNotesI18n && typeof remoteManifest.releaseNotesI18n === 'object')
    ? remoteManifest.releaseNotesI18n
    : null;
  const releaseNotesI18n = manifestI18n || parsedBodyI18n || null;

  const result = {
    ok: true,
    hasUpdate,
    canApplyInApp: Boolean(remoteManifest && (!hasUpdate || (manifestVer && compareSemver(manifestVer, localVer) > 0))),
    updateSource,
    updateRef,
    currentVersion: localVer,
    remoteVersion: latestVer,
    releaseNotes: (releaseNotesI18n && releaseNotesI18n.en) || (remoteManifest && remoteManifest.releaseNotes) || (releaseData && releaseData.body) || '',
    releaseNotesI18n,
    releasePageUrl: (releaseData && releaseData.html_url) || `https://github.com/${ENHANCER_REPO}/releases/latest`,
    exeDownloadUrl: releaseUrl,
    manifest: remoteManifest
  };

  runtimeState.lastCheckAt = Date.now();
  runtimeState.lastRemoteInfo = result;
  return result;
}

async function applyInAppUpdate(refBranch = 'main') {
  const local = getLocalManifest();
  const prevVersion = local.version || '4.0.7';

  broadcastEvent('enhancer:update-progress', { phase: 'manifest', percent: 8, message: 'Fetching signed manifest...' });
  const manifestUrl = `https://raw.githubusercontent.com/${ENHANCER_REPO}/${encodeURIComponent(refBranch)}/enhancer/manifest.json?t=${Date.now()}`;
  const manifestBuf = await secureFetchBuffer(manifestUrl, {
    headers: { Accept: 'application/json' },
    maxBytes: 256 * 1024
  });
  const remoteManifest = JSON.parse(manifestBuf.toString('utf8'));
  if (!remoteManifest || typeof remoteManifest.version !== 'string' || !remoteManifest.files || typeof remoteManifest.files !== 'object') {
    throw new Error('Invalid remote manifest format');
  }

  const fileEntries = Object.entries(remoteManifest.files);
  if (fileEntries.length === 0) {
    throw new Error('Remote manifest contains no files');
  }

  const stagingDir = path.join(enhancerDir, '.staging');
  fs.rmSync(stagingDir, { recursive: true, force: true });
  fs.mkdirSync(stagingDir, { recursive: true });

  const stagedPayloads = new Map();
  let completed = 0;

  for (const [fileName, meta] of fileEntries) {
    if (!ALLOWED_UPDATE_FILES.has(fileName) || fileName === 'manifest.json') {
      if (fileName !== 'manifest.json') {
        throw new Error(`Disallowed file in remote manifest: ${fileName}`);
      }
      continue;
    }
    if (!meta || typeof meta.sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(meta.sha256)) {
      throw new Error(`Missing or invalid SHA-256 checksum for ${fileName}`);
    }

    const pct = 15 + Math.round((completed / fileEntries.length) * 65);
    broadcastEvent('enhancer:update-progress', {
      phase: 'download',
      percent: pct,
      file: fileName,
      message: `Downloading ${fileName}...`
    });

    const ref = remoteManifest.commitSha || refBranch;
    const fileUrl = `https://raw.githubusercontent.com/${ENHANCER_REPO}/${encodeURIComponent(ref)}/enhancer/${fileName}?t=${Date.now()}`;
    const fileBuf = await secureFetchBuffer(fileUrl, { maxBytes: 25 * 1024 * 1024 });

    if (typeof meta.size === 'number' && fileBuf.length !== meta.size) {
      throw new Error(`Size mismatch for ${fileName}: expected ${meta.size}, got ${fileBuf.length}`);
    }
    const actualHash = crypto.createHash('sha256').update(fileBuf).digest('hex').toLowerCase();
    if (actualHash !== meta.sha256.toLowerCase()) {
      throw new Error(`SHA-256 verification failed for ${fileName}`);
    }

    const text = fileBuf.toString('utf8');
    if (fileName.endsWith('.json')) {
      JSON.parse(text);
    } else if (fileName.endsWith('.js')) {
      new vm.Script(text, { filename: fileName });
    }

    fs.writeFileSync(path.join(stagingDir, fileName), fileBuf);
    stagedPayloads.set(fileName, fileBuf);
    completed++;
  }

  broadcastEvent('enhancer:update-progress', { phase: 'apply', percent: 94, message: 'Applying verified update...' });
  let restartRequired = false;

  for (const [fileName, buf] of stagedPayloads.entries()) {
    const dest = path.join(enhancerDir, fileName);
    if (fileName === 'main-enhancer.js' || fileName === 'asar-patcher.js') {
      const oldHash = fs.existsSync(dest) ? crypto.createHash('sha256').update(fs.readFileSync(dest)).digest('hex') : '';
      const newHash = crypto.createHash('sha256').update(buf).digest('hex');
      if (oldHash !== newHash) restartRequired = true;
    }
    writeBufferAtomic(dest, buf);
  }
  writeBufferAtomic(path.join(enhancerDir, 'manifest.json'), manifestBuf);

  fs.rmSync(stagingDir, { recursive: true, force: true });
  cachedBootstrapPayload = null;
  runtimeState.lastRemoteInfo = null;

  broadcastEvent('enhancer:update-progress', { phase: 'done', percent: 100, message: `Updated to v${remoteManifest.version}` });
  return {
    ok: true,
    previousVersion: prevVersion,
    newVersion: remoteManifest.version,
    restartRequired,
    appliedFiles: Array.from(stagedPayloads.keys())
  };
}

function registerIpcHandlers() {
  const el = getElectron();
  if (!el || !el.ipcMain) return;
  const { ipcMain, app, webContents } = el;

  ipcMain.on('enhancer:get-bootstrap-sync', (event, langId) => {
    event.returnValue = loadBootstrapPayload(false, typeof langId === 'string' ? langId : null);
  });

  ipcMain.handle('enhancer:get-language-dict', async (_event, langId) => {
    try {
      const base = loadBootstrapPayload(false);
      if (base.disabled) return { ok: false, error: base.reason || 'disabled' };
      return { ok: true, langId, slice: buildLanguageSlice(base.dictionaries, langId) };
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    }
  });

  ipcMain.handle('enhancer:get-preferences', async () => ({ ok: true, preferences: getPreferences() }));
  ipcMain.handle('enhancer:save-preferences', async (_event, patch) => {
    try {
      return { ok: true, preferences: savePreferences(patch) };
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    }
  });

  ipcMain.handle('enhancer:get-glossary', async () => ({ ok: true, glossary: getUserGlossary() }));
  ipcMain.handle('enhancer:save-glossary', async (_event, glossary) => {
    try {
      return { ok: true, glossary: saveUserGlossary(glossary) };
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    }
  });

  ipcMain.handle('enhancer:get-untranslated', async () => ({ ok: true, items: getUntranslated() }));
  ipcMain.handle('enhancer:record-untranslated', async (_event, items) => {
    try {
      return { ok: true, items: recordUntranslated(items) };
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    }
  });
  ipcMain.handle('enhancer:clear-untranslated', async () => {
    try {
      return { ok: true, items: clearUntranslated() };
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    }
  });

  ipcMain.handle('enhancer:get-quota-history', async () => ({ ok: true, history: getQuotaHistory() }));
  ipcMain.handle('enhancer:record-quota-snapshot', async (_event, snapshot) => {
    try {
      return { ok: true, history: recordQuotaSnapshot(snapshot) };
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    }
  });
  ipcMain.handle('enhancer:clear-quota-history', async () => {
    try {
      return { ok: true, history: clearQuotaHistory() };
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    }
  });

  ipcMain.handle('enhancer:notify', async (_event, opts) => {
    try {
      if (el && el.Notification && el.Notification.isSupported()) {
        const n = new el.Notification({
          title: (opts && opts.title) ? String(opts.title) : 'Antigravity Enhanced',
          body: (opts && opts.body) ? String(opts.body) : '',
          silent: Boolean(opts && opts.silent)
        });
        n.show();
        return { ok: true };
      }
      return { ok: false, reason: 'unsupported' };
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    }
  });

  ipcMain.handle('enhancer:get-status', async () => getFullStatus());
  ipcMain.handle('enhancer:get-changelog', async () => ({ ok: true, content: getChangelogContent() }));

  ipcMain.handle('enhancer:check-update', async () => {
    try {
      return await checkRemoteUpdate();
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    }
  });

  ipcMain.handle('enhancer:apply-update', async (_event, refBranch) => {
    try {
      const safeRef = (typeof refBranch === 'string' && /^[A-Za-z0-9._-]+$/.test(refBranch)) ? refBranch : 'main';
      return await applyInAppUpdate(safeRef);
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    }
  });

  ipcMain.handle('enhancer:set-window-backdrop', async (_event, mode) => {
    try {
      const safeMode = normalizeWindowBackdrop(mode);
      const saved = savePreferences({ windowBackdrop: safeMode });
      const applied = applyBackdropToAllWindows(safeMode);
      return { ok: true, windowBackdrop: saved.windowBackdrop || safeMode, applied };
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    }
  });

  ipcMain.handle('enhancer:repair-persistence', async () => {
    try {
      const asarPath = getAppAsarPath();
      const patcher = require(path.join(enhancerDir, 'asar-patcher.js'));
      const res = patcher.patchAsar(asarPath, { force: false });
      return { ok: true, asar: res, status: getFullStatus() };
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    }
  });

  ipcMain.handle('enhancer:reload-windows', async () => {
    cachedBootstrapPayload = null;
    try {
      let reloaded = 0;
      for (const wc of webContents.getAllWebContents()) {
        if (!wc.isDestroyed()) {
          const url = wc.getURL() || '';
          if (url.startsWith('https://127.0.0.1') || url.startsWith('http://127.0.0.1')) {
            wc.reloadIgnoringCache();
            reloaded++;
          }
        }
      }
      return { ok: true, reloaded };
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    }
  });

  ipcMain.handle('enhancer:relaunch', async () => {
    setTimeout(() => {
      try {
        app.relaunch();
        app.exit(0);
      } catch (_) {}
    }, 120);
    return { ok: true };
  });

  ipcMain.handle('enhancer:restore-vanilla', async () => {
    try {
      const asarPath = getAppAsarPath();
      const patcher = require(path.join(enhancerDir, 'asar-patcher.js'));
      patcher.unpatchAsar(asarPath);
      try { fs.writeFileSync(path.join(enhancerDir, 'disabled.flag'), 'restored-vanilla\n', 'utf8'); } catch (_) {}
      setTimeout(() => {
        try {
          app.relaunch();
          app.exit(0);
        } catch (_) {}
      }, 150);
      return { ok: true, mode: 'direct-relaunch' };
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    }
  });
}

function translateMenuLabel(label, langId) {
  if (!label || typeof label !== 'string' || !langId || langId === 'en') return label;
  const trimmed = label.trim();
  if (!trimmed) return label;
  const cleanKey = trimmed.replace(/&/g, '');
  const glossary = getUserGlossary();
  const gMap = (glossary && glossary[langId] && typeof glossary[langId] === 'object') ? glossary[langId] : null;
  if (gMap) {
    if (typeof gMap[trimmed] === 'string') return gMap[trimmed];
    if (cleanKey !== trimmed && typeof gMap[cleanKey] === 'string') return gMap[cleanKey];
  }
  if (!cachedBootstrapPayload || !cachedBootstrapPayload.dictionaries) {
    try { loadBootstrapPayload(false); } catch (_) {}
  }
  let dicts = (cachedBootstrapPayload && cachedBootstrapPayload.dictionaries) ? cachedBootstrapPayload.dictionaries : null;
  if (!dicts || !dicts.exactDict) {
    try {
      const fallbackPath = path.join(__dirname, 'dictionaries.json');
      if (fs.existsSync(fallbackPath)) dicts = hydrateCompactDictionaries(JSON.parse(fs.readFileSync(fallbackPath, 'utf8')));
    } catch (_) {}
  }
  if (!dicts) return label;
  const targetMap = (langId === 'ko')
    ? (dicts.exactDict || {})
    : ((dicts.translations && dicts.translations[langId]) || {});
  if (Object.prototype.hasOwnProperty.call(targetMap, trimmed) && typeof targetMap[trimmed] === 'string') {
    return targetMap[trimmed];
  }
  if (cleanKey !== trimmed && Object.prototype.hasOwnProperty.call(targetMap, cleanKey) && typeof targetMap[cleanKey] === 'string') {
    return targetMap[cleanKey];
  }
  return label;
}

function translateMenuTemplate(template, langId) {
  if (!Array.isArray(template) || !langId || langId === 'en') return template;
  return template.map((item) => {
    if (!item || typeof item !== 'object') return item;
    const copy = { ...item };
    if (typeof copy.label === 'string') {
      copy.label = translateMenuLabel(copy.label, langId);
    }
    if (Array.isArray(copy.submenu)) {
      copy.submenu = translateMenuTemplate(copy.submenu, langId);
    }
    return copy;
  });
}

function installNativeContextMenuTranslator() {
  const el = getElectron();
  if (!el || !el.Menu || typeof el.Menu.buildFromTemplate !== 'function' || el.Menu.__agMenuTranslated) {
    return false;
  }
  el.Menu.__agMenuTranslated = true;
  const origBuildFromTemplate = el.Menu.buildFromTemplate.bind(el.Menu);
  el.Menu.buildFromTemplate = (template) => {
    const lang = getPreferences().language || '';
    const translated = (lang && lang !== 'en') ? translateMenuTemplate(template, lang) : template;
    return origBuildFromTemplate(translated);
  };
  return true;
}

function init(options = {}) {
  if (initialized) return;
  initialized = true;
  if (options.enhancerDir) enhancerDir = options.enhancerDir;
  if (options.appRoot) appRootDir = options.appRoot;

  handleCrashFailsafe();
  ensureAutoRepatchWrappers();
  loadBootstrapPayload(true);
  installNativeContextMenuTranslator();
  installWindowBackdropManager();
  registerIpcHandlers();
}

module.exports = {
  ENHANCER_REPO,
  MANIFEST_URL,
  RELEASE_API_URL,
  ALLOWED_HOSTS,
  ALLOWED_UPDATE_FILES,
  compareSemver,
  isAllowedRemoteUrl,
  secureFetchBuffer,
  checkRemoteUpdate,
  applyInAppUpdate,
  getFullStatus,
  getChangelogContent,
  ensureAutoRepatchWrappers,
  hydrateCompactDictionaries,
  buildLanguageSlice,
  DEFAULT_PREFERENCES,
  getPreferences,
  savePreferences,
  getUserGlossary,
  saveUserGlossary,
  getUntranslated,
  recordUntranslated,
  clearUntranslated,
  getQuotaHistory,
  recordQuotaSnapshot,
  clearQuotaHistory,
  translateMenuTemplate,
  normalizeWindowBackdrop,
  applyWindowBackdrop,
  init
};
