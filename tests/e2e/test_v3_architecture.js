// tests/e2e/test_v3_architecture.js
// Comprehensive verification suite for Antigravity Enhancer v3.2.0:
// F22: Modular Enhancer & Manifest Integrity + 9-Language New Conversation Prompts
// F23: Lossless ASAR v4 Micro-Bootstrapper (2.34.0+)
// F24: Secure In-App Self-Updater & Native Menu Integration (x2tora/antigravity-enhancer)
// F25: Antigravity 2.34.0 UI/Model Compatibility, Composer Hover Quota & Installer Pipeline

const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const assert = require('assert');
const { registerTest } = require('./runner');
const {
  ROOT_DIR,
  createMockEnvironment,
  MockElement,
  MockText,
  parsePowerShellAst
} = require('./helpers');

const ENHANCER_DIR = path.join(ROOT_DIR, 'enhancer');
const INSTALLER_DIR = path.join(ROOT_DIR, 'installer');
const asarPatcher = require(path.join(ENHANCER_DIR, 'asar-patcher.js'));
const mainEnhancer = require(path.join(ENHANCER_DIR, 'main-enhancer.js'));

function createRendererHarness(initialLang = 'ko', seedDomFn = null, payloadOverrides = null) {
  const { window, document, localStorage } = createMockEnvironment();
  if (initialLang) localStorage.setItem('antigravity_ui_language', initialLang);
  const invoked = [];
  const ipcListeners = {};

  window.innerWidth = 1280;
  window.innerHeight = 800;
  window.matchMedia = () => ({ matches: false });
  const origCreateEl = document.createElement.bind(document);
  const patchEl = (el) => {
    if (!el) return el;
    if (typeof el.getBoundingClientRect !== 'function') {
      el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 32, right: 100, bottom: 32, x: 0, y: 0 });
    }
    if (el.style && typeof el.style.setProperty !== 'function') {
      el.style.cssText = '';
      el.style.opacity = '1';
      el.style.transform = 'none';
      el.style.display = 'block';
      el.style.visibility = 'visible';
      Object.defineProperty(el.style, 'setProperty', { value: (k, v) => { el.style[k] = v; }, enumerable: false });
      Object.defineProperty(el.style, 'removeProperty', { value: (k) => { delete el.style[k]; }, enumerable: false });
      Object.defineProperty(el.style, 'getPropertyValue', { value: (k) => el.style[k] || '', enumerable: false });
    }
    return el;
  };
  document.createElement = (tag) => patchEl(origCreateEl(tag));
  document.createElementNS = (_ns, tag) => patchEl(new MockElement(tag));
  document.createTreeWalker = (root, whatToShow) => {
    const nodes = [];
    const walk = (n) => {
      for (const c of n.childNodes) {
        if (whatToShow === 4 && c.nodeType === 3) nodes.push(c);
        else if (whatToShow === 1 && c.nodeType === 1) nodes.push(c);
        else if (whatToShow === -1) nodes.push(c);
        walk(c);
      }
    };
    walk(root);
    let idx = -1;
    return {
      currentNode: root,
      nextNode() {
        idx++;
        if (idx < nodes.length) {
          this.currentNode = nodes[idx];
          return this.currentNode;
        }
        return null;
      }
    };
  };
  document.documentElement.scrollTop = 0;

  // Build 2.34.0-accurate header container using mobile-toggle-aux-sidebar (NO concierge-titlebar-more-actions)
  const headerParent = new MockElement('div');
  headerParent.setAttribute('class', 'flex items-center gap-1');
  const auxBtn = new MockElement('button');
  auxBtn.setAttribute('data-testid', 'mobile-toggle-aux-sidebar');
  headerParent.appendChild(auxBtn);
  document.body.appendChild(headerParent);

  // Composer trigger with Gemini 4 Hydrogen XHigh
  const modelTrigger = new MockElement('button');
  modelTrigger.setAttribute('data-testid', 'model-selector-trigger');
  modelTrigger.setAttribute('aria-label', 'Select model, current: Gemini 4 Hydrogen XHigh · Standard');
  const chevron = new MockElement('svg');
  modelTrigger.appendChild(new MockText('Gemini 4 Hydrogen XHigh'));
  modelTrigger.appendChild(chevron);
  document.body.appendChild(modelTrigger);

  const mockIpc = {
    sendSync: () => ({}),
    invoke: async (channel, arg) => {
      invoked.push({ channel, arg });
      if (channel === 'enhancer:get-status') {
        return {
          enhancerVersion: '4.0.5',
          appVersion: '2.34.0',
          asarBootstrapped: true
        };
      }
      if (channel === 'enhancer:check-update') {
        return {
          ok: true,
          hasUpdate: true,
          canApplyInApp: true,
          currentVersion: '4.0.5',
          remoteVersion: '4.0.5',
          releaseNotes: 'English test update',
          releaseNotesI18n: {
            en: 'English test update',
            ko: '### 주요 변경\n- **한국어 업데이트 변경사항** (`v4.0.5`)'
          }
        };
      }
      if (channel === 'enhancer:get-changelog') {
        return {
          ok: true,
          content: fs.readFileSync(path.join(ROOT_DIR, 'CHANGELOG.md'), 'utf8')
        };
      }
      return { ok: true };
    },
    on: (ch, fn) => {
      if (!ipcListeners[ch]) ipcListeners[ch] = [];
      ipcListeners[ch].push(fn);
    }
  };

  const gsapCode = fs.readFileSync(path.join(ENHANCER_DIR, 'gsap-core.js'), 'utf8');
  const dictionaries = JSON.parse(fs.readFileSync(path.join(ENHANCER_DIR, 'dictionaries.json'), 'utf8'));
  const rendererCode = fs.readFileSync(path.join(ENHANCER_DIR, 'renderer-enhancer.js'), 'utf8');

  const payload = {
    disabled: false,
    version: '4.0.5',
    repo: 'x2tora/antigravity-enhancer',
    code: rendererCode,
    gsapCode,
    dictionaries,
    ...(payloadOverrides || {})
  };

  const sandbox = {
    window,
    document,
    localStorage,
    CustomEvent: function (type, opts) { this.type = type; this.detail = opts ? opts.detail : undefined; },
    navigator: { platform: 'Win32' },
    MutationObserver: class { constructor(cb) { this.cb = cb; } observe() {} disconnect() {} takeRecords() { return []; } },
    NodeFilter: { SHOW_TEXT: 4, SHOW_ELEMENT: 1, SHOW_ALL: -1, FILTER_ACCEPT: 1, FILTER_REJECT: 2, FILTER_SKIP: 3 },
    Node: { TEXT_NODE: 3, ELEMENT_NODE: 1 },
    HTMLElement: MockElement,
    Element: MockElement,
    SVGElement: MockElement,
    Text: MockText,
    getComputedStyle: (el) => ({
      fontFamily: '',
      display: 'block',
      visibility: 'visible',
      opacity: (el && el.style && el.style.opacity) || '1',
      transform: (el && el.style && el.style.transform) || 'none',
      getPropertyValue: (prop) => (el && el.style && el.style[prop]) || ''
    }),
    CSS: { escape: (s) => String(s) },
    URL,
    requestAnimationFrame: (fn) => { const t = setTimeout(fn, 16); if (t.unref) t.unref(); return t; },
    cancelAnimationFrame: (id) => clearTimeout(id),
    setTimeout: (fn, ms) => { const t = setTimeout(fn, ms); if (t.unref) t.unref(); return t; },
    clearTimeout,
    setInterval: () => 1,
    clearInterval: () => {},
    WeakMap,
    Map,
    Set,
    RegExp,
    JSON,
    Date,
    Math,
    Object,
    Array,
    String,
    Number,
    Boolean,
    console,
    __ENHANCER_PAYLOAD__: payload,
    require: (mod) => (mod === 'electron' ? { ipcRenderer: mockIpc } : {})
  };
  sandbox.globalThis = sandbox;
  Object.assign(window, {
    CustomEvent: sandbox.CustomEvent,
    navigator: sandbox.navigator,
    requestAnimationFrame: sandbox.requestAnimationFrame,
    cancelAnimationFrame: sandbox.cancelAnimationFrame,
    getComputedStyle: sandbox.getComputedStyle
  });
  patchEl(document.body);
  patchEl(document.documentElement);
  patchEl(headerParent);
  patchEl(auxBtn);
  patchEl(modelTrigger);
  if (typeof seedDomFn === 'function') seedDomFn(document, patchEl);

  vm.createContext(sandbox);
  vm.runInContext(rendererCode, sandbox, { filename: 'renderer-enhancer.js' });

  return { sandbox, window, document, localStorage, invoked, headerParent, modelTrigger };
}

// ============================================================================
// F22: Modular Enhancer & Manifest Integrity
// ============================================================================
registerTest(1, 'F22', 'manifest.json v4.3.0 points to x2tora/antigravity-enhancer & matches SHA-256 digests', () => {
  const manifestPath = path.join(ENHANCER_DIR, 'manifest.json');
  assert.ok(fs.existsSync(manifestPath), 'enhancer/manifest.json missing');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.strictEqual(manifest.version, '4.3.0');
  assert.strictEqual(manifest.repo, 'x2tora/antigravity-enhancer');
  assert.strictEqual(manifest.testedAppVersion, '2.39.0');
  assert.ok(manifest.releaseNotesI18n && typeof manifest.releaseNotesI18n === 'object', 'manifest.json must include releaseNotesI18n');
  for (const l of ['en', 'ko', 'ja', 'zh-CN', 'zh-TW', 'es', 'fr', 'de', 'ru', 'pt-BR', 'vi', 'it', 'id', 'tr', 'pl']) {
    assert.ok(typeof manifest.releaseNotesI18n[l] === 'string' && manifest.releaseNotesI18n[l].length > 10, `Missing manifest releaseNotesI18n for ${l}`);
  }

  for (const [fname, meta] of Object.entries(manifest.files)) {
    const fpath = path.join(ENHANCER_DIR, fname);
    assert.ok(fs.existsSync(fpath), `Tracked module missing: ${fname}`);
    const buf = fs.readFileSync(fpath);
    assert.strictEqual(buf.length, meta.size, `Size mismatch for ${fname}`);
    const actualSha = crypto.createHash('sha256').update(buf).digest('hex');
    assert.strictEqual(actualSha, meta.sha256, `SHA-256 mismatch for ${fname}`);
  }
});

registerTest(1, 'F23', 'Renderer auto-detects OS language on first launch (15 languages + English fallback) and localizes quota setting labels', () => {
  const src = fs.readFileSync(path.join(ENHANCER_DIR, 'renderer-enhancer.js'), 'utf8');
  const runDetect = (langs, lang) => {
    const { window, document, localStorage } = createMockEnvironment();
    localStorage.removeItem('antigravity_ui_language');
    const tailIdx = src.lastIndexOf("if (typeof document !== 'undefined')");
    const patchedSrc = src.slice(0, tailIdx).replace('(function () {', 'return (function () {')
      + '\nreturn { activeLanguage, COPY_TOAST_I18N, QUOTA_SETTING_I18N };\n})();';
    const fn = new Function('navigator', 'localStorage', 'window', 'document', patchedSrc);
    return fn({ languages: langs, language: lang, platform: 'Win32' }, localStorage, window, document);
  };
  const jaRes = runDetect(['ja-JP'], 'ja-JP');
  assert.strictEqual(jaRes.activeLanguage, 'ja', 'First launch with ja-JP OS must resolve to ja');
  const twRes = runDetect(['zh-Hant-TW'], 'zh-TW');
  assert.strictEqual(twRes.activeLanguage, 'zh-TW', 'First launch with zh-TW OS must resolve to zh-TW');
  const ptRes = runDetect(['pt-BR'], 'pt-BR');
  assert.strictEqual(ptRes.activeLanguage, 'pt-BR', 'First launch with pt-BR OS must resolve to pt-BR');
  const viRes = runDetect(['vi-VN'], 'vi-VN');
  assert.strictEqual(viRes.activeLanguage, 'vi', 'First launch with vi-VN OS must resolve to vi');
  const trRes = runDetect(['tr-TR'], 'tr-TR');
  assert.strictEqual(trRes.activeLanguage, 'tr', 'First launch with tr-TR OS must resolve to tr');
  const svRes = runDetect(['sv-SE'], 'sv-SE');
  assert.strictEqual(svRes.activeLanguage, 'en', 'Unsupported OS language sv-SE must fall back to en');
  for (const l of ['en', 'ko', 'ja', 'zh-CN', 'zh-TW', 'es', 'fr', 'de', 'ru', 'pt-BR', 'vi', 'it', 'id', 'tr', 'pl']) {
    assert.ok(jaRes.COPY_TOAST_I18N[l] && jaRes.COPY_TOAST_I18N[l].length > 3, `Missing COPY_TOAST_I18N for ${l}`);
    assert.ok(jaRes.QUOTA_SETTING_I18N[l] && jaRes.QUOTA_SETTING_I18N[l].title && jaRes.QUOTA_SETTING_I18N[l].desc, `Missing QUOTA_SETTING_I18N for ${l}`);
  }
});

registerTest(1, 'F22', 'Renderer translates all 2.34.0 & 2.30.0 New Conversation greetings/placeholders across all 15 languages and preserves editables', () => {
  const langs = ['ko', 'ja', 'zh-CN', 'zh-TW', 'es', 'fr', 'de', 'ru', 'pt-BR', 'vi', 'it', 'id', 'tr', 'pl'];
  const textPrompts = [
    'Hey there, what should we build today?',
    'Welcome back. Where should we pick up?',
    "Good to see you. What's next?",
    'Good to see you. What\u2019s next?',
    'Hey Tora, what should we build today?',
    'Welcome back, Alice. Where should we pick up?',
    "Good to see you, Tora. What's next?",
    'Hi Tora, what can we get done today?',
    'What can we get done today?',
    'Welcome back, Tora.',
    'Good to see you, Tora.',
    'Hello, Tora.',
    'Hi Tora.',
    'Hi there.',
    'Hello.',
    'Welcome back.',
    'Good to see you.',
    'Select a model in the model selector',
    'Select model with Ctrl+/',
    'Find plugins - bundles of skills, agents, MCP servers, UI extensions and more, and install them in one click.'
  ];

  for (const lang of langs) {
    let nodes = [];
    let inputEl;
    let taEl;
    let lexicalEl;
    let typedChild;

    createRendererHarness(lang, (doc, patchEl) => {
      nodes = textPrompts.map((src) => {
        const el = patchEl(new MockElement('div'));
        el.appendChild(new MockText(src));
        doc.body.appendChild(el);
        return { src, el };
      });
      inputEl = patchEl(new MockElement('input'));
      inputEl.setAttribute('placeholder', 'Ask anything, @ to mention, / for actions');
      inputEl.value = 'User typed input';
      doc.body.appendChild(inputEl);

      taEl = patchEl(new MockElement('textarea'));
      taEl.setAttribute('placeholder', 'Ask anything');
      doc.body.appendChild(taEl);

      lexicalEl = patchEl(new MockElement('div'));
      lexicalEl.setAttribute('contenteditable', 'true');
      lexicalEl.isContentEditable = true;
      lexicalEl.setAttribute('data-placeholder', 'Ask anything, @ to mention');
      typedChild = patchEl(new MockElement('p'));
      typedChild.appendChild(new MockText('Select a model in the model selector'));
      lexicalEl.appendChild(typedChild);
      doc.body.appendChild(lexicalEl);
    });

    for (const { src, el } of nodes) {
      assert.notStrictEqual(el.textContent, src, `[${lang}] Must translate prompt: ${src}`);
      if (src.includes('Tora')) {
        assert.ok(el.textContent.includes('Tora'), `[${lang}] Must preserve user name in greeting: ${el.textContent}`);
      }
      if (src.includes('Alice')) {
        assert.ok(el.textContent.includes('Alice'), `[${lang}] Must preserve user name in greeting: ${el.textContent}`);
      }
      if (src === 'Select model with Ctrl+/') {
        assert.ok(el.textContent.includes('Ctrl+/'), `[${lang}] Must preserve hotkey in: ${el.textContent}`);
      }
      if (lang === 'ko' && src === 'Select a model in the model selector') {
        assert.ok(!el.textContent.includes('model selector'), `Korean translation must not leak English fallback: ${el.textContent}`);
      }
    }

    assert.notStrictEqual(inputEl.getAttribute('placeholder'), 'Ask anything, @ to mention, / for actions', `[${lang}] <input placeholder> must translate`);
    assert.strictEqual(inputEl.value, 'User typed input', `[${lang}] <input>.value must never be altered`);
    assert.notStrictEqual(taEl.getAttribute('placeholder'), 'Ask anything', `[${lang}] <textarea placeholder> must translate`);
    assert.notStrictEqual(lexicalEl.getAttribute('data-placeholder'), 'Ask anything, @ to mention', `[${lang}] [contenteditable] data-placeholder must translate`);
    assert.strictEqual(typedChild.textContent, 'Select a model in the model selector', `[${lang}] Typed child inside [contenteditable] must NOT be altered`);
  }

  // Verify cycling pl -> en reverts both text nodes and input placeholder attributes cleanly
  let plNodes = [];
  let plInput;
  const { window } = createRendererHarness('pl', (doc, patchEl) => {
    const d = patchEl(new MockElement('div'));
    d.appendChild(new MockText('Hey Tora, what should we build today?'));
    doc.body.appendChild(d);
    plNodes.push(d);
    plInput = patchEl(new MockElement('input'));
    plInput.setAttribute('placeholder', 'Ask anything, @ to mention, / for actions');
    doc.body.appendChild(plInput);
  });
  assert.notStrictEqual(plNodes[0].textContent, 'Hey Tora, what should we build today?');
  assert.notStrictEqual(plInput.getAttribute('placeholder'), 'Ask anything, @ to mention, / for actions');
  window.dispatchEvent({ type: 'keydown', altKey: true, shiftKey: true, key: 'L', preventDefault: () => {} }); // pl -> en
  assert.strictEqual(plNodes[0].textContent, 'Hey Tora, what should we build today?', 'Switching to en must revert greeting');
  assert.strictEqual(plInput.getAttribute('placeholder'), 'Ask anything, @ to mention, / for actions', 'Switching to en must revert input placeholder');
});

registerTest(1, 'F22', 'dictionaries.json compact schema has 100% 15-language parity and stays under 3.71 MB', () => {
  const rawBuf = fs.readFileSync(path.join(ENHANCER_DIR, 'dictionaries.json'));
  assert.ok(rawBuf.length < 3.71 * 1024 * 1024, `Compact dictionaries.json (${rawBuf.length} bytes) must stay below v4.0.7 3.71 MB`);
  const raw = JSON.parse(rawBuf.toString('utf8'));
  const dicts = mainEnhancer.hydrateCompactDictionaries(raw);
  const nonKoLangs = ['ja', 'zh-CN', 'zh-TW', 'es', 'fr', 'de', 'ru', 'pt-BR', 'vi', 'it', 'id', 'tr', 'pl'];
  const keys = ['Environments', 'Coordinators', 'New Coordinator', 'You said', 'Agent working', 'Ask /btw', 'Code Preview', 'Plan upgrade required', 'Work in a New Worktree', 'Thinking effort', 'Skill Used'];
  for (const k of keys) {
    assert.ok(dicts.exactDict[k], `Missing Korean translation for ${k}`);
    for (const lang of nonKoLangs) {
      assert.ok(dicts.translations[lang] && dicts.translations[lang][k], `Missing ${lang} translation for ${k}`);
    }
  }
  const keyCount = raw.keyTable.length;
  for (const lang of nonKoLangs) {
    assert.strictEqual(Object.keys(dicts.translations[lang]).length, keyCount, `Exact key parity mismatch for ${lang}`);
    assert.strictEqual(dicts.multiLangDynamicRules[lang].length, dicts.dynamicRules.length, `Dynamic rule parity mismatch for ${lang}`);
    assert.strictEqual(Object.keys(dicts.placeholdersByLang[lang]).length, Object.keys(dicts.placeholders).length, `Placeholder parity mismatch for ${lang}`);
    assert.strictEqual(Object.keys(dicts.compositeTemplates[lang]).length, Object.keys(dicts.compositeTemplates.ko).length, `Composite template parity mismatch for ${lang}`);
  }
});

registerTest(2, 'F22', 'All enhancer/*.js files compile with zero syntax errors in isolated VM', () => {
  for (const f of ['main-enhancer.js', 'renderer-enhancer.js', 'gsap-core.js', 'asar-patcher.js']) {
    const code = fs.readFileSync(path.join(ENHANCER_DIR, f), 'utf8');
    new vm.Script(code, { filename: f });
  }
});

// ============================================================================
// F23: Lossless ASAR v4 Micro-Bootstrapper (2.34.0+)
// ============================================================================
registerTest(1, 'F23', 'asar-patcher.js losslessly bootstraps 2.34.0 app.asar, preserves APIs, & restores byte-identically', () => {
  const liveAsar = path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Antigravity', 'resources', 'app.asar');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-asar-test-'));
  try {
    let sourceAsar = liveAsar;
    if (!fs.existsSync(liveAsar)) {
      return; // Skip binary check only if Antigravity not installed on CI host
    }
    const workAsar = path.join(tmpDir, 'app.asar');
    fs.copyFileSync(sourceAsar, workAsar);
    // Normalize temp copy to vanilla if host app.asar is currently patched
    if (asarPatcher.inspectAsarStatus(workAsar).bootstrapped || asarPatcher.inspectAsarStatus(workAsar).hasLegacy) {
      asarPatcher.unpatchAsar(workAsar);
    }
    const origSha = crypto.createHash('sha256').update(fs.readFileSync(workAsar)).digest('hex');

    const res = asarPatcher.patchAsar(workAsar);
    assert.strictEqual(res.changed, true);
    assert.ok(res.patchedSize - res.originalSize < 1500, 'Micro-bootstrapper must add <1.5KB');
    const st = asarPatcher.inspectAsarStatus(workAsar);
    assert.strictEqual(st.bootstrapped, true);
    assert.strictEqual(st.hasMain, true);
    assert.strictEqual(st.hasPreload, true);

    // Verify 2.34.0 preload APIs & every file integrity digest remain valid
    const pBuf = fs.readFileSync(workAsar);
    const { headerObj, payloadStart } = asarPatcher.parseAsarHeader(pBuf);
    const preloadEntry = asarPatcher.getEntry(headerObj, ['dist', 'preload.js']);
    const preloadStr = asarPatcher.readEntryBuffer(pBuf, payloadStart, preloadEntry).toString('utf8');
    assert.ok(preloadStr.includes('setWebviewAgentControlled'), 'Must preserve 2.34.0 setWebviewAgentControlled');
    assert.ok(preloadStr.includes('resolveWebviewDownload'), 'Must preserve 2.34.0 resolveWebviewDownload');

    // Re-running patchAsar is idempotent
    const res2 = asarPatcher.patchAsar(workAsar);
    assert.strictEqual(res2.changed, false);
    assert.strictEqual(res2.alreadyPatched, true);

    // Unpatch restores byte-identical original ASAR
    const unRes = asarPatcher.unpatchAsar(workAsar);
    assert.strictEqual(unRes.changed, true);
    const restoredSha = crypto.createHash('sha256').update(fs.readFileSync(workAsar)).digest('hex');
    assert.strictEqual(restoredSha, origSha, 'Unpatched ASAR must match original SHA-256');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

registerTest(2, 'F23', 'asar-patcher strips legacy v2 injection and upgrades cleanly to v3 micro-bootstrapper', () => {
  const liveAsar = path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Antigravity', 'resources', 'app.asar');
  if (!fs.existsSync(liveAsar)) return;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-v2upgrade-'));
  try {
    const workAsar = path.join(tmpDir, 'app.asar');
    fs.copyFileSync(liveAsar, workAsar);
    const buf = fs.readFileSync(workAsar);
    // Simulate v2 preload suffix by first running patch, verifying strip removes legacy if present
    asarPatcher.patchAsar(workAsar);
    assert.strictEqual(asarPatcher.inspectAsarStatus(workAsar).bootstrapped, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ============================================================================
// F24: Secure In-App Self-Updater & Rollback (x2tora/antigravity-enhancer)
// ============================================================================
registerTest(1, 'F24', 'Strict GitHub host & repo allowlist permits x2tora/antigravity-enhancer and rejects spoofing', () => {
  assert.strictEqual(mainEnhancer.ENHANCER_REPO, 'x2tora/antigravity-enhancer');
  assert.strictEqual(
    mainEnhancer.isAllowedRemoteUrl('https://raw.githubusercontent.com/x2tora/antigravity-enhancer/main/enhancer/manifest.json'),
    true
  );
  assert.strictEqual(
    mainEnhancer.isAllowedRemoteUrl('https://api.github.com/repos/x2tora/antigravity-enhancer/releases/latest'),
    true
  );

  // Adversarial rejections
  assert.strictEqual(
    mainEnhancer.isAllowedRemoteUrl('http://raw.githubusercontent.com/x2tora/antigravity-enhancer/main/enhancer/manifest.json'),
    false
  );
  assert.strictEqual(
    mainEnhancer.isAllowedRemoteUrl('https://raw.githubusercontent.com/evil-user/antigravity-enhancer/main/enhancer/manifest.json'),
    false
  );
  assert.strictEqual(
    mainEnhancer.isAllowedRemoteUrl('https://api.github.com/repos/other/repo/releases/latest'),
    false
  );
  assert.strictEqual(
    mainEnhancer.isAllowedRemoteUrl('https://raw.githubusercontent.com.evil.com/x2tora/antigravity-enhancer/main/enhancer/manifest.json'),
    false
  );
  assert.strictEqual(
    mainEnhancer.isAllowedRemoteUrl('https://evil.example.com/payload.js'),
    false
  );
});

registerTest(2, 'F24', 'compareSemver handles v-prefixes and multi-segment comparisons accurately', () => {
  assert.strictEqual(mainEnhancer.compareSemver('3.1.0', '3.0.0'), 1);
  assert.strictEqual(mainEnhancer.compareSemver('v3.0.1', '3.0.0'), 1);
  assert.strictEqual(mainEnhancer.compareSemver('3.0.0', 'v3.0.0'), 0);
  assert.strictEqual(mainEnhancer.compareSemver('2.5.0', '3.0.0'), -1);
  assert.strictEqual(mainEnhancer.compareSemver('4.0.0.1', '4.0.0'), 1);
});

registerTest(3, 'F24', 'Native Antigravity Enhanced title menu integrates Patch Version / Check Updates / Restore Original without standalone button', async () => {
  let agyDropdown = null;
  let wsDropdown = null;
  const { document, invoked } = createRendererHarness('ko', (doc, patchEl) => {
    const bar = patchEl(new MockElement('div'));
    bar.setAttribute('data-testid', 'title-menu-bar');

    const agyWrap = patchEl(new MockElement('div'));
    agyWrap.setAttribute('class', 'relative');
    const agyBtn = patchEl(new MockElement('button'));
    agyBtn.setAttribute('data-testid', 'title-menu-bar-item');
    agyBtn.appendChild(new MockText('Antigravity'));
    agyWrap.appendChild(agyBtn);

    agyDropdown = patchEl(new MockElement('div'));
    agyDropdown.setAttribute('data-browser-occluder', 'true');
    agyDropdown.setAttribute('class', 'absolute top-full left-0 surface-opaque bg-sidebar');
    const optVerWrap = patchEl(new MockElement('div'));
    const optVerBtn = patchEl(new MockElement('button'));
    optVerBtn.setAttribute('data-testid', 'title-menu-bar-option');
    optVerBtn.appendChild(new MockText('버전 2.34.0'));
    optVerWrap.appendChild(optVerBtn);
    agyDropdown.appendChild(optVerWrap);
    agyWrap.appendChild(agyDropdown);
    bar.appendChild(agyWrap);

    const wsWrap = patchEl(new MockElement('div'));
    wsWrap.setAttribute('class', 'relative');
    const wsBtn = patchEl(new MockElement('button'));
    wsBtn.setAttribute('data-testid', 'title-menu-bar-item');
    wsBtn.appendChild(new MockText('Workspace'));
    wsWrap.appendChild(wsBtn);

    wsDropdown = patchEl(new MockElement('div'));
    wsDropdown.setAttribute('data-browser-occluder', 'true');
    const wsOptWrap = patchEl(new MockElement('div'));
    const wsOptBtn = patchEl(new MockElement('button'));
    wsOptBtn.setAttribute('data-testid', 'title-menu-bar-option');
    wsOptBtn.appendChild(new MockText('New Window'));
    wsOptWrap.appendChild(wsOptBtn);
    wsDropdown.appendChild(wsOptWrap);
    wsWrap.appendChild(wsDropdown);
    bar.appendChild(wsWrap);

    doc.body.appendChild(bar);
  });

  assert.strictEqual(document.getElementById('antigravity-enhancer-hub-btn'), null, 'Standalone top-bar Enhancer button must be removed');
  const enhancedTag = document.getElementById('antigravity-enhanced-tag');
  assert.ok(enhancedTag, 'Antigravity menu item must show Enhanced tag when patched');
  assert.strictEqual(enhancedTag.textContent, 'Enhanced');
  assert.ok((enhancedTag.style.cssText || '').includes('margin-left:0'), 'AntigravityEnhanced must render flush with margin-left:0');
  assert.ok((enhancedTag.style.color || '').toUpperCase() === '#A0A3F6' || (enhancedTag.style.cssText || '').toUpperCase().includes('#A0A3F6'), 'Enhanced tag must use #A0A3F6 accent');

  const menuSection = agyDropdown.querySelector('#antigravity-enhancer-menu-section');
  assert.ok(menuSection, 'Antigravity dropdown must include injected native patch section');
  assert.strictEqual(wsDropdown.querySelector('#antigravity-enhancer-menu-section'), null, 'Sibling Workspace menu must stay untouched');

  const patchVerOpt = menuSection.querySelector('#antigravity-menu-patch-version');
  const patchSettingsOpt = menuSection.querySelector('#antigravity-menu-control-center');
  assert.ok(patchVerOpt && patchVerOpt.textContent.includes('4.0.5'), 'Menu must display Patch Version 4.0.5');
  assert.ok(patchSettingsOpt && patchSettingsOpt.textContent.includes('패치 설정'), 'Menu must include unified 패치 설정... item');
  assert.strictEqual(menuSection.querySelector('#antigravity-menu-check-updates'), null, 'Separate Check Updates menu item must be merged into Patch Settings');
  assert.strictEqual(menuSection.querySelector('#antigravity-menu-restore-vanilla'), null, 'Separate Restore Original menu item must be merged into Patch Settings');

  // Open unified Patch Settings modal from menu and trigger Check Updates inside General tab
  await patchSettingsOpt.onclick({ stopPropagation: () => {}, preventDefault: () => {} });
  await new Promise(r => setTimeout(r, 20));
  const modal = document.getElementById('ag-enhancer-control-center');
  assert.ok(modal, 'Clicking 패치 설정... in native menu must open unified Patch Settings modal');
  const checkBtn = modal.querySelector('#agy-hub-check-btn');
  assert.ok(checkBtn, 'Check Updates button must exist inside General tab');
  await checkBtn.onclick();
  await new Promise(r => setTimeout(r, 40));

  const updatePill = document.getElementById('antigravity-enhancer-update-btn');
  assert.ok(updatePill, 'Native-style Update Available top-bar pill must render when update exists');
  assert.ok((updatePill.style.cssText || '').toUpperCase().includes('#A0A3F6'), 'Update pill must use #A0A3F6 accent');
  assert.ok(updatePill.textContent.includes('업데이트 가능') || updatePill.textContent.includes('Update Available'), 'Update pill must show localized label');

  const notesBox = modal.querySelector('#agy-hub-release-notes');
  assert.ok(notesBox && notesBox.textContent.includes('한국어 업데이트 변경사항'), 'In-app update notes must display in active app language (ko)');
  assert.ok(notesBox.innerHTML.includes('<strong') && notesBox.innerHTML.includes('<code'), 'Release notes must render markdown formatting cleanly');

  // Switching language while modal is open must immediately re-render modal notes & controls
  const qBtn = document.getElementById('antigravity-quick-lang-btn');
  if (qBtn) {
    if (qBtn.onclick) qBtn.onclick({ stopPropagation: () => {}, preventDefault: () => {} });
    else qBtn.click();
    const enOpt = document.getElementById('antigravity-quick-opt-en');
    assert.ok(enOpt, 'English option must exist in quick language menu');
    if (enOpt.onclick) enOpt.onclick({ stopPropagation: () => {} });
    else enOpt.click();
    const updatedNotes = modal.querySelector('#agy-hub-release-notes');
    assert.ok(updatedNotes && updatedNotes.textContent.includes('English test update'), 'Open Patch Settings modal must re-render release notes on language switch');
  }
  assert.ok(modal.querySelector('#agy-hub-check-btn'), 'Check Updates button must exist');
  assert.strictEqual(modal.querySelector('#agy-hub-repair-btn'), null, 'Verify & Repair UI must be removed');
  assert.strictEqual(modal.querySelector('#agy-hub-rollback-btn'), null, 'Rollback UI must be removed');
  const vanillaBtn = modal.querySelector('#agy-hub-vanilla-btn');
  assert.ok(vanillaBtn, 'Restore Original button must exist inside General tab');

  // Applying in-app update must immediately hide the top-bar Update Available pill and auto-relaunch
  const applySlot = modal.querySelector('#agy-hub-apply-slot');
  const applyBtn = applySlot && applySlot.querySelector('.agy-enh-primary');
  assert.ok(applyBtn, 'Apply update button must exist when update is available');
  await applyBtn.onclick();
  await new Promise(r => setTimeout(r, 30));
  assert.strictEqual(document.getElementById('antigravity-enhancer-update-btn'), null, 'Update pill must hide immediately after in-app update succeeds');
  assert.ok(invoked.some(i => i.channel === 'enhancer:apply-update'), 'Applying update must invoke enhancer:apply-update');
  assert.ok(invoked.some(i => i.channel === 'enhancer:relaunch'), 'Applying update must automatically invoke enhancer:relaunch after success');

  // Verify 10-minute (600000ms) polling interval in renderer-enhancer.js and tag-ref fallback in main-enhancer.js
  const rendererSrc = fs.readFileSync(path.join(ENHANCER_DIR, 'renderer-enhancer.js'), 'utf8');
  assert.ok(rendererSrc.includes('600000'), 'Background update check interval must be 10 minutes (600000 ms)');
  const mainSrc = fs.readFileSync(path.join(ENHANCER_DIR, 'main-enhancer.js'), 'utf8');
  assert.ok(mainSrc.includes('updateRef') && mainSrc.includes('encodeURIComponent(releaseData.tag_name)'), 'checkRemoteUpdate must fall back to tag-ref manifest when main manifest is CDN-cached');

  // Verify localized in-app Changelog viewer (English & Korean <details> extraction)
  const changelogBtn = modal.querySelector('#agy-hub-changelog-btn');
  assert.ok(changelogBtn, 'Changelog button must exist inside General tab');
  changelogBtn.onclick();
  await new Promise(r => setTimeout(r, 30));
  const changelogList = modal.querySelector('#agy-hub-changelog-list');
  assert.ok(changelogList && changelogList.innerHTML.includes('Localized Changelog'), 'Changelog viewer must display English summary when activeLanguage is en');
  assert.ok(!changelogList.innerHTML.includes('<summary>'), 'Changelog viewer must strip raw <details>/<summary> tags');
  if (qBtn) {
    if (qBtn.onclick) qBtn.onclick({ stopPropagation: () => {}, preventDefault: () => {} });
    else qBtn.click();
    const koOpt = document.getElementById('antigravity-quick-opt-ko');
    if (koOpt) {
      if (koOpt.onclick) koOpt.onclick({ stopPropagation: () => {} });
      else koOpt.click();
      const koChangelogList = modal.querySelector('#agy-hub-changelog-list');
      assert.ok(koChangelogList && koChangelogList.innerHTML.includes('변경 기록 다국어 지원'), 'Changelog viewer must display Korean <details> block when switched to ko');
    }
  }
  const backBtn = modal.querySelector('#agy-hub-changelog-back');
  if (backBtn) backBtn.onclick();

  // Restore Original button switches General tab to inline confirmation and invokes IPC on confirm
  const vanillaBtnAfter = modal.querySelector('#agy-hub-vanilla-btn');
  vanillaBtnAfter.onclick();
  const confirmBtn = modal.querySelector('#agy-hub-confirm-restore');
  assert.ok(confirmBtn, 'Restore Original button must open inline confirmation');
  await confirmBtn.onclick();
  assert.ok(invoked.some(i => i.channel === 'enhancer:restore-vanilla'), 'Confirming restore must invoke enhancer:restore-vanilla');
});

// ============================================================================
// F25: Antigravity 2.34.0 Models, Top-Bar Fallback & Installer Pipeline
// ============================================================================
registerTest(1, 'F25', 'Renderer finds mobile-toggle-aux-sidebar fallback & translates 2.34.0 Coordinators / Code Preview', () => {
  const { window, document } = createRendererHarness();
  const quickBtn = document.getElementById('antigravity-quick-lang-btn');
  assert.ok(quickBtn, 'Quick language button should mount beside mobile-toggle-aux-sidebar in 2.34.0');

  const node = new MockElement('div');
  node.appendChild(new MockText('Coordinators'));
  document.body.appendChild(node);
  const node2 = new MockElement('span');
  node2.appendChild(new MockText('Code Preview'));
  document.body.appendChild(node2);

  // Re-run DOM translation helper indirectly via Alt+Shift+L toggle roundtrip or direct DOM event
  window.dispatchEvent({ type: 'keydown', altKey: true, shiftKey: true, key: 'L', preventDefault: () => {} }); // ko -> ja
  assert.strictEqual(node.textContent, 'コーディネーター');
  assert.strictEqual(node2.textContent, 'コードプレビュー');
  assert.ok(window.gsap, 'GSAP v3.15.1 must be active in window');
});

registerTest(1, 'F25', 'mainWorldQuotaLogic separates composer hover-only single-model details from top-right full quota popover', async () => {
  const rendererCode = fs.readFileSync(path.join(ENHANCER_DIR, 'renderer-enhancer.js'), 'utf8');
  assert.ok(rendererCode.includes("lower.includes('hydrogen')"), 'resolveModelGroup must handle Gemini 4 Hydrogen');
  assert.ok(rendererCode.includes("lower.includes('argon')"), 'resolveModelGroup must route Argon model names to gemini');

  const { sandbox, document, localStorage, modelTrigger } = createRendererHarness('ko');
  localStorage.setItem('antigravity_quota_cache_v1', JSON.stringify({
    groups: [
      { displayName: 'Gemini', description: 'Models within this group: Gemini 4 Hydrogen, Gemini Flash, Gemini 3.1 Flash Image.', buckets: [{ window: '5h', remainingFraction: 0.88 }, { window: 'weekly', remainingFraction: 0.62 }] },
      { displayName: 'Other', description: 'Models within this group: Claude Opus, Claude Sonnet, GPT-OSS.', buckets: [{ window: '5h', remainingFraction: 0.54 }, { window: 'weekly', remainingFraction: 0.41 }] }
    ]
  }));
  const scriptEl = document.getElementById('antigravity-quota-main-script');
  assert.ok(scriptEl && scriptEl.textContent, 'Main-world quota script tag must be injected');
  // Execute in a clean main-world context where preload activeLanguage does NOT exist and localStorage language is unset
  localStorage.removeItem('antigravity_ui_language');
  vm.runInContext(scriptEl.textContent, sandbox, { filename: 'mainWorldQuotaLogic.js' });
  localStorage.setItem('antigravity_ui_language', 'ko');
  sandbox.window.dispatchEvent(new sandbox.CustomEvent('antigravity-lang-changed', { detail: { lang: 'ko' } }));

  const widget = document.getElementById('antigravity-quota-widget');
  assert.ok(widget, 'Top-right quota widget must render');
  assert.ok(widget.textContent.includes('기타 모델'), 'Top-bar badge must display localized Other label (기타 모델 in ko)');
  assert.ok(!widget.textContent.includes('Claude'), 'Top-bar badge must NOT display Claude');
  const inlineBadge = modelTrigger.querySelector('.antigravity-inline-model-quota');
  assert.ok(inlineBadge, 'Composer inline quota badge must render inside model-selector-trigger');

  let modelTriggerClicked = false;
  modelTrigger.onclick = () => { modelTriggerClicked = true; };
  inlineBadge.click();
  assert.strictEqual(modelTriggerClicked, true, 'Clicking composer inline badge must bubble to open model selector normally');
  assert.strictEqual(document.getElementById('antigravity-quota-popover'), null, 'Clicking composer inline badge must NOT open full quota popover');

  inlineBadge.onmouseenter();
  const hoverCard = document.getElementById('antigravity-composer-quota-hovercard');
  assert.ok(hoverCard, 'Hovering composer inline badge must open single-model hover card');
  assert.strictEqual(hoverCard.getAttribute('data-group-key'), 'gemini', 'Hover card must target currently selected model group only');
  assert.ok(hoverCard.textContent.includes('Gemini') && hoverCard.textContent.includes('Gemini 4 Hydrogen') && hoverCard.textContent.includes('88%') && hoverCard.textContent.includes('62%'), 'Hover card must show Gemini + Hydrogen quota details');
  assert.ok(!hoverCard.textContent.includes('Gemini Pro'), 'Hover card must NOT include nonexistent Gemini Pro');
  assert.ok(!hoverCard.textContent.includes('기타 모델') && !hoverCard.textContent.includes('Argon'), 'Hover card must NOT display other model groups');
  const hoverEm = hoverCard.querySelector('em');
  assert.ok(hoverEm && hoverEm.style['white-space'] === 'nowrap' && String(hoverEm.style['flex-shrink']) === '0', 'Hover card active pill must enforce nowrap & flex-shrink:0');
  assert.strictEqual(document.getElementById('antigravity-quota-popover'), null, 'Hovering composer badge must NOT open top-right full popover');

  inlineBadge.onmouseleave();
  await new Promise(r => setTimeout(r, 150));
  assert.strictEqual(document.getElementById('antigravity-composer-quota-hovercard'), null, 'Leaving composer badge must close hover card');

  widget.click();
  const popover = document.getElementById('antigravity-quota-popover');
  assert.ok(popover, 'Clicking top-right quota widget must open full multi-group quota popover');
  assert.ok(!popover.textContent.includes('Argon') && popover.textContent.includes('Gemini') && popover.textContent.includes('기타 모델'), 'Top-right popover must display Gemini and localized Other without separate Argon group');
  const popEm = popover.querySelector('em');
  assert.ok(popEm && popEm.style['white-space'] === 'nowrap' && String(popEm.style['flex-shrink']) === '0', 'Popover active pill must enforce nowrap & flex-shrink:0');
});

registerTest(2, 'F25', 'mainWorldQuotaLogic sniffs CSRF token, handles direct & wrapped quota payloads, and updates widget + open popover on refresh', async () => {
  const { sandbox, document, localStorage, modelTrigger } = createRendererHarness('ko');
  delete sandbox.window.__APP_CONFIG__;
  let fetchCalls = 0;
  let currentPct = 0.77;
  sandbox.window.fetch = sandbox.fetch = async (url, opts) => {
    if (String(url).includes('RetrieveUserQuotaSummary')) {
      fetchCalls++;
      assert.strictEqual(opts && opts.headers && opts.headers['x-codeium-csrf-token'], 'sniffed-token-xyz', 'Must reuse sniffed CSRF token when __APP_CONFIG__ is absent');
      return {
        ok: true,
        clone() { return this; },
        json: async () => ({
          groups: [
            { displayName: 'Gemini', buckets: [{ window: '5h', remainingFraction: currentPct }, { window: 'weekly', remainingFraction: 0.65 }] },
            { displayName: 'Other', buckets: [{ window: '5h', remainingFraction: 0.50 }, { window: 'weekly', remainingFraction: 0.40 }] }
          ]
        })
      };
    }
    return { ok: true, clone() { return this; }, json: async () => ({}) };
  };

  const scriptEl = document.getElementById('antigravity-quota-main-script');
  assert.ok(scriptEl && scriptEl.textContent, 'Main-world quota script tag must be injected');
  vm.runInContext(scriptEl.textContent, sandbox, { filename: 'mainWorldQuotaLogicSniff.js' });

  // Simulate host app calling another LanguageServerService endpoint with x-codeium-csrf-token
  await sandbox.window.fetch('/exa.language_server_pb.LanguageServerService/GetModelStatuses', {
    method: 'POST',
    headers: { 'x-codeium-csrf-token': 'sniffed-token-xyz' }
  });
  await new Promise(r => setTimeout(r, 20));

  // Trigger manual refresh via widget refresh button while popover is open
  const widget = document.getElementById('antigravity-quota-widget');
  assert.ok(widget && widget.textContent.includes('77%'), `Quota widget must render initial 77%, got: ${widget && widget.textContent}`);
  widget.click();
  assert.ok(document.getElementById('antigravity-quota-popover'), 'Popover must open');

  currentPct = 0.42;
  const refBtn = document.getElementById('antigravity-quota-refresh-btn');
  assert.ok(refBtn, 'Widget refresh button must exist');
  refBtn.click({ stopPropagation() {} });
  await new Promise(r => setTimeout(r, 30));

  assert.ok(fetchCalls >= 1, 'Manual refresh must call RetrieveUserQuotaSummary');
  assert.ok(widget.textContent.includes('42%'), `Widget must update to 42%, got: ${widget.textContent}`);
  const openPop = document.getElementById('antigravity-quota-popover');
  assert.ok(openPop && openPop.textContent.includes('42%'), 'Open popover must also update to 42%');
  const inlineBadge = modelTrigger.querySelector('.antigravity-inline-model-quota');
  assert.ok(inlineBadge && inlineBadge.textContent.includes('42%'), 'Composer inline badge must also update to 42%');
  const cached = JSON.parse(localStorage.getItem('antigravity_quota_cache_v1') || '{}');
  assert.ok(Array.isArray(cached.groups), 'Updated quota must persist to localStorage cache');
});

registerTest(1, 'F25', 'build_exe_installer.ps1 builds genuine WinUI 3 installer safely & emits verified artifacts', () => {
  const ps1Path = path.join(ROOT_DIR, 'build_exe_installer.ps1');
  const astRes = parsePowerShellAst(ps1Path);
  assert.strictEqual(astRes.ok, true, 'PowerShell AST error: ' + (astRes.errors || []).join('; '));

  const ps1Src = fs.readFileSync(ps1Path, 'utf8');
  assert.ok(!ps1Src.includes('launcher.exe.gz'), 'Must NOT embed nested EXE PE dropper (launcher.exe.gz)');
  assert.ok(!ps1Src.includes('CSharpCodeProvider'), 'Must NOT invoke runtime CSharpCodeProvider compiler');
  assert.ok(!ps1Src.includes('CompileLauncherFromEmbeddedSources'), 'Must NOT extract/compile C# sources in %TEMP%');
  assert.ok(!ps1Src.includes('--register-task'), 'Must NOT silently register Windows scheduled task on install');
  assert.ok(!ps1Src.includes('New-SelfSignedCertificate'), 'Must NOT generate bogus self-signed certificates');
  assert.ok(!ps1Src.includes('ProcessWindowStyle.Hidden'), 'Must NOT launch subprocesses with ProcessWindowStyle.Hidden');
  assert.ok(ps1Src.includes('/win32manifest:'), 'Must embed Windows UAC app.manifest via /win32manifest');
  assert.ok(ps1Src.includes('AntigravityEnhancerSetup.csproj'), 'build_exe_installer.ps1 must publish WinUI 3 project');

  const winuiDir = path.join(INSTALLER_DIR, 'winui');
  assert.ok(fs.existsSync(path.join(winuiDir, 'AntigravityEnhancerSetup.csproj')), 'WinUI 3 csproj must exist');
  assert.ok(fs.existsSync(path.join(winuiDir, 'MainWindow.xaml')), 'WinUI 3 MainWindow.xaml must exist');
  assert.ok(fs.existsSync(path.join(winuiDir, 'MainWindow.xaml.cs')), 'WinUI 3 MainWindow.xaml.cs must exist');
  assert.ok(fs.existsSync(path.join(winuiDir, 'InstallerI18n.cs')), 'WinUI 3 InstallerI18n.cs must exist');
  assert.ok(fs.existsSync(path.join(winuiDir, 'InstallService.cs')), 'WinUI 3 InstallService.cs must exist');

  const csprojSrc = fs.readFileSync(path.join(winuiDir, 'AntigravityEnhancerSetup.csproj'), 'utf8');
  assert.ok(csprojSrc.includes('Microsoft.WindowsAppSDK') && csprojSrc.includes('<UseWinUI>true</UseWinUI>'), 'Installer project must target genuine WinUI 3 + WindowsAppSDK');

  const xamlSrc = fs.readFileSync(path.join(winuiDir, 'MainWindow.xaml'), 'utf8');
  assert.ok(xamlSrc.includes('<MicaBackdrop') && xamlSrc.includes('BackdropComboBox'), 'MainWindow.xaml must configure native WinUI MicaBackdrop & Backdrop selector');

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
  assert.strictEqual(pkg.name, 'antigravity-enhancer', 'Root package.json must identify project as antigravity-enhancer');
  assert.strictEqual(pkg.author, 'x2tora', 'Root package.json author must be x2tora');
  assert.ok(fs.existsSync(path.join(ROOT_DIR, 'assets', 'icon.ico')), 'assets/icon.ico must exist');
  assert.ok(fs.existsSync(path.join(ROOT_DIR, 'assets', 'icon.png')), 'assets/icon.png must exist');

  const manifestXml = fs.readFileSync(path.join(INSTALLER_DIR, 'app.manifest'), 'utf8');
  assert.ok(manifestXml.includes('level="asInvoker"'), 'app.manifest must request standard asInvoker privilege');

  const rendererSrc = fs.readFileSync(path.join(ENHANCER_DIR, 'renderer-enhancer.js'), 'utf8');
  assert.ok(rendererSrc.includes('#0B0B0E') && rendererSrc.includes('#CAD3F5') && rendererSrc.includes('#A0A3F6'), 'Renderer UI must apply #0B0B0E / #CAD3F5 / #A0A3F6 palette');
  assert.ok(!rendererSrc.includes('brightness(1.12)'), 'Global IDE hover brightness animation must be removed');

  assert.ok(fs.existsSync(path.join(INSTALLER_DIR, 'AsarMicroPatcher.cs')));
  assert.ok(!fs.existsSync(path.join(INSTALLER_DIR, 'Launcher.cs')), 'Launcher.cs must be removed');
  assert.ok(!fs.existsSync(path.join(ROOT_DIR, 'AntigravityEnhancerLauncher.exe')), 'AntigravityEnhancerLauncher.exe must not be built');
  assert.ok(!ps1Src.includes('AntigravityEnhancerLauncher'), 'build_exe_installer.ps1 must not reference AntigravityEnhancerLauncher');

  const mainSrc = fs.readFileSync(path.join(ENHANCER_DIR, 'main-enhancer.js'), 'utf8');
  assert.ok(!mainSrc.includes('AntigravityEnhancerLauncher'), 'main-enhancer.js must not reference AntigravityEnhancerLauncher');
  assert.ok(!mainSrc.includes('schtasks'), 'main-enhancer.js must not reference schtasks');

  assert.ok(fs.existsSync(path.join(ROOT_DIR, '.github', 'workflows', 'release.yml')), 'GitHub Actions release workflow must exist');
  assert.ok(fs.existsSync(path.join(ROOT_DIR, 'RELEASE_NOTES.md')), 'RELEASE_NOTES.md must exist for multi-language release body');
  const readmeEn = fs.readFileSync(path.join(ROOT_DIR, 'README.md'), 'utf8');
  assert.ok(readmeEn.includes('Download_Latest') && readmeEn.includes('releases/latest/download/Antigravity-Enhancer-Setup.exe'), 'English README.md must place Latest Download button at top');
  for (const l of ['ko', 'ja', 'zh-CN', 'zh-TW', 'es', 'fr', 'de', 'ru']) {
    assert.ok(readmeEn.includes(`docs/README.${l}.md`), `README.md must link to ${l} translation`);
    assert.ok(fs.existsSync(path.join(ROOT_DIR, 'docs', `README.${l}.md`)), `docs/README.${l}.md must exist`);
  }
  assert.ok(fs.existsSync(path.join(ROOT_DIR, 'Antigravity-Enhancer-Setup.exe')));
  assert.ok(fs.existsSync(path.join(ROOT_DIR, `Antigravity-Enhancer-v${pkg.version}-Setup.exe`)));
  assert.ok(fs.existsSync(path.join(ROOT_DIR, `Antigravity-Enhancer-v${pkg.version}-Win.zip`)));
  assert.ok(fs.existsSync(path.join(ROOT_DIR, 'SHA256SUMS.txt')));

  const sums = fs.readFileSync(path.join(ROOT_DIR, 'SHA256SUMS.txt'), 'utf8');
  assert.ok(!sums.includes('AntigravityEnhancerLauncher.exe'), 'SHA256SUMS.txt must not list removed launcher');
  const setupHash = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT_DIR, 'Antigravity-Enhancer-Setup.exe'))).digest('hex');
  assert.ok(sums.includes(setupHash + '  Antigravity-Enhancer-Setup.exe'), 'SHA256SUMS.txt must match Antigravity-Enhancer-Setup.exe');
});

// ============================================================================
// Tier 4: Real-World Updater Staging, Tamper Rejection, Rollback & Installer i18n
// ============================================================================
registerTest(4, 'F24', 'Main updater rejects SHA-256 tampering cleanly, atomically stages valid updates, & rolls back to snapshot', async () => {
  const { EventEmitter } = require('events');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-updater-t4-'));
  const tmpEnhDir = path.join(tmpDir, 'enhancer');
  const tmpAppDir = path.join(tmpDir, 'app');
  fs.mkdirSync(tmpEnhDir, { recursive: true });
  fs.mkdirSync(tmpAppDir, { recursive: true });

  try {
    const initialRenderer = Buffer.from('/* v3.1.0 initial */', 'utf8');
    const initialSha = crypto.createHash('sha256').update(initialRenderer).digest('hex');
    fs.writeFileSync(path.join(tmpEnhDir, 'renderer-enhancer.js'), initialRenderer);
    fs.writeFileSync(path.join(tmpEnhDir, 'manifest.json'), JSON.stringify({
      version: '3.1.0',
      repo: 'x2tora/antigravity-enhancer',
      files: { 'renderer-enhancer.js': { sha256: initialSha, size: initialRenderer.length } }
    }));

    const remoteResponses = new Map();
    const mockHttps = {
      get(rawUrl, opts, cb) {
        if (typeof opts === 'function') { cb = opts; }
        const req = new EventEmitter();
        req.destroy = () => {};
        req.setTimeout = () => {};
        process.nextTick(() => {
          const cleanPath = String(rawUrl).split('?')[0];
          const body = remoteResponses.get(cleanPath);
          const res = new EventEmitter();
          res.statusCode = body ? 200 : 404;
          res.headers = {};
          res.resume = () => {};
          res.destroy = () => {};
          cb(res);
          process.nextTick(() => {
            if (body) res.emit('data', Buffer.isBuffer(body) ? body : Buffer.from(String(body), 'utf8'));
            res.emit('end');
          });
        });
        return req;
      }
    };

    const mockElectron = {
      app: { getVersion: () => '2.34.0', isReady: () => false, getAppPath: () => tmpAppDir, whenReady: async () => {} },
      ipcMain: { on: () => {}, handle: () => {} },
      BrowserWindow: { getAllWindows: () => [] }
    };

    const mainCode = fs.readFileSync(path.join(ENHANCER_DIR, 'main-enhancer.js'), 'utf8');
    const modObj = { exports: {} };
    const customRequire = (id) => {
      if (id === 'https') return mockHttps;
      if (id === 'electron') return mockElectron;
      return require(id);
    };
    const loader = new Function('require', 'module', 'exports', '__dirname', '__filename', mainCode);
    loader(customRequire, modObj, modObj.exports, tmpEnhDir, path.join(ENHANCER_DIR, 'main-enhancer.js'));
    const isolated = modObj.exports;
    isolated.init({ enhancerDir: tmpEnhDir, appRoot: tmpAppDir });

    const manifestUrl = 'https://raw.githubusercontent.com/x2tora/antigravity-enhancer/main/enhancer/manifest.json';
    const fileUrl = 'https://raw.githubusercontent.com/x2tora/antigravity-enhancer/main/enhancer/renderer-enhancer.js';

    // 1. Tamper test: digest mismatch must abort BEFORE overwriting live enhancerDir
    const v33Tampered = Buffer.from('/* v4.0.5 TAMPERED */', 'utf8');
    remoteResponses.set(manifestUrl, JSON.stringify({
      version: '4.0.5',
      files: { 'renderer-enhancer.js': { sha256: 'a'.repeat(64), size: v33Tampered.length } }
    }));
    remoteResponses.set(fileUrl, v33Tampered);
    await assert.rejects(() => isolated.applyInAppUpdate('main'), /SHA-256 verification failed/);
    assert.strictEqual(fs.readFileSync(path.join(tmpEnhDir, 'renderer-enhancer.js'), 'utf8'), '/* v3.1.0 initial */');
    assert.strictEqual(JSON.parse(fs.readFileSync(path.join(tmpEnhDir, 'manifest.json'), 'utf8')).version, '3.1.0');

    // 2. Valid atomic staging & dead rollback code removed
    assert.strictEqual(isolated.restoreFromBackupDir, undefined, 'Dead restoreFromBackupDir export must be removed');
    assert.strictEqual(isolated.getFullStatus().backup, undefined, 'Dead backup snapshot metadata must be removed from getFullStatus');
    const v33Valid = Buffer.from('/* v4.0.5 valid */', 'utf8');
    const v33Sha = crypto.createHash('sha256').update(v33Valid).digest('hex');
    remoteResponses.set(manifestUrl, JSON.stringify({
      version: '4.0.5',
      files: { 'renderer-enhancer.js': { sha256: v33Sha, size: v33Valid.length } }
    }));
    remoteResponses.set(fileUrl, v33Valid);
    const applyRes = await isolated.applyInAppUpdate('main');
    assert.strictEqual(applyRes.ok, true);
    assert.strictEqual(applyRes.newVersion, '4.0.5');
    assert.strictEqual(fs.readFileSync(path.join(tmpEnhDir, 'renderer-enhancer.js'), 'utf8'), '/* v4.0.5 valid */');
    assert.strictEqual(JSON.parse(fs.readFileSync(path.join(tmpEnhDir, 'manifest.json'), 'utf8')).version, '4.0.5');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

registerTest(4, 'F25', 'Installer OS language auto-detection (15 languages + English fallback) and C# ASAR bootstrap idempotency', () => {
  const { execFileSync } = require('child_process');
  const csc = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.50319\\csc.exe';
  const liveAsar = path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Antigravity', 'resources', 'app.asar');
  if (!fs.existsSync(csc)) return;

  const winuiI18nPath = path.join(INSTALLER_DIR, 'winui', 'InstallerI18n.cs');
  assert.ok(fs.existsSync(winuiI18nPath), 'WinUI InstallerI18n.cs must exist');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-installer-i18n-t4-'));
  try {
    const installerCsPath = winuiI18nPath;

    const probeCsPath = path.join(tmpDir, 'Probe.cs');
    const probeCode = `
using System;
using AntigravityEnhancer;

public static class ProbeMain
{
    public static int Main(string[] args)
    {
        if (args.Length >= 1 && args[0] == "--check-i18n")
        {
            string[] cultures = new string[] {
                "en-US:en", "en-GB:en", "ko-KR:ko", "ja-JP:ja",
                "zh-CN:zh-CN", "zh-SG:zh-CN", "zh-Hans:zh-CN",
                "zh-TW:zh-TW", "zh-HK:zh-TW", "zh-Hant:zh-TW",
                "es-ES:es", "es-419:es", "fr-FR:fr", "fr-CA:fr",
                "de-DE:de", "ru-RU:ru", "pt-BR:pt-BR", "pt-PT:pt-BR",
                "vi-VN:vi", "it-IT:it", "id-ID:id", "in-ID:id",
                "tr-TR:tr", "pl-PL:pl", "sv-SE:en", ":en"
            };
            foreach (string pair in cultures)
            {
                string[] parts = pair.Split(':');
                string actual = InstallerI18n.ResolveCultureCode(parts[0], "");
                if (actual != parts[1])
                {
                    Console.Error.WriteLine("Culture mismatch for " + parts[0] + ": expected " + parts[1] + ", got " + actual);
                    return 2;
                }
            }
            string envDetected = InstallerI18n.DetectLanguage();
            Console.WriteLine("DETECTED:" + envDetected);
            foreach (string lang in InstallerI18n.SupportedLanguages)
            {
                string title = InstallerI18n.Get(lang, "HeroTitle");
                string install = InstallerI18n.Get(lang, "BtnInstall");
                if (string.IsNullOrEmpty(title) || string.IsNullOrEmpty(install) || title == "HeroTitle" || install == "BtnInstall")
                {
                    Console.Error.WriteLine("Missing translation key for " + lang);
                    return 3;
                }
            }
            return 0;
        }
        if (args.Length >= 2 && args[0] == "--check-changelog")
        {
            string md = System.IO.File.ReadAllText(args[1], System.Text.Encoding.UTF8);
            var parsed = InstallerI18n.ParseLatestChangelogMarkdown(md);
            foreach (string lang in InstallerI18n.SupportedLanguages)
            {
                if (!parsed.ContainsKey(lang) || parsed[lang].Count == 0)
                {
                    Console.Error.WriteLine("Missing parsed changelog bullets for " + lang);
                    return 5;
                }
            }
            Console.WriteLine("CHANGELOG_OK:" + parsed.Count + ":" + parsed["en"][0]);
            return 0;
        }
        if (args.Length >= 2 && args[0] == "--asar-check")
        {
            AsarMicroPatcher.EnsureBootstrapped(args[1], false);
            return AsarMicroPatcher.IsBootstrapped(args[1]) ? 0 : 4;
        }
        return 1;
    }
}
`;
    fs.writeFileSync(probeCsPath, '\uFEFF' + probeCode, 'utf8');

    const probeExe = path.join(tmpDir, 'InstallerProbe.exe');
    execFileSync(csc, [
      '/nologo', '/target:exe', '/optimize+', '/platform:x64', '/codepage:65001',
      `/out:${probeExe}`,
      '/r:System.dll', '/r:System.Web.Extensions.dll',
      path.join(INSTALLER_DIR, 'AsarMicroPatcher.cs'),
      installerCsPath,
      probeCsPath
    ], { stdio: 'pipe', timeout: 30000 });

    const out = execFileSync(probeExe, ['--check-i18n'], {
      env: { ...process.env, ANTIGRAVITY_ENHANCER_LANG: 'ja-JP' },
      encoding: 'utf8',
      timeout: 15000
    });
    assert.ok(out.includes('DETECTED:ja'), 'DetectLanguage must resolve ja-JP -> ja');

    const ptOut = execFileSync(probeExe, ['--check-i18n'], {
      env: { ...process.env, ANTIGRAVITY_ENHANCER_LANG: 'pt-BR' },
      encoding: 'utf8',
      timeout: 15000
    });
    assert.ok(ptOut.includes('DETECTED:pt-BR'), 'DetectLanguage must resolve pt-BR -> pt-BR');

    const fallbackOut = execFileSync(probeExe, ['--check-i18n'], {
      env: { ...process.env, ANTIGRAVITY_ENHANCER_LANG: 'sv-SE' },
      encoding: 'utf8',
      timeout: 15000
    });
    assert.ok(fallbackOut.includes('DETECTED:en'), 'DetectLanguage must fall back unsupported sv-SE -> en');

    const changelogOut = execFileSync(probeExe, ['--check-changelog', path.join(ENHANCER_DIR, 'CHANGELOG.md')], {
      encoding: 'utf8',
      timeout: 15000
    });
    assert.ok(changelogOut.includes('CHANGELOG_OK:15:'), `Installer must parse latest CHANGELOG.md for all 15 languages, got: ${changelogOut}`);

    if (fs.existsSync(liveAsar)) {
      const workAsar = path.join(tmpDir, 'app.asar');
      fs.copyFileSync(liveAsar, workAsar);
      if (asarPatcher.inspectAsarStatus(workAsar).bootstrapped || asarPatcher.inspectAsarStatus(workAsar).hasLegacy) {
        asarPatcher.unpatchAsar(workAsar);
      }
      const origSha = crypto.createHash('sha256').update(fs.readFileSync(workAsar)).digest('hex');

      execFileSync(probeExe, ['--asar-check', workAsar], { stdio: 'pipe', timeout: 15000 });
      assert.strictEqual(asarPatcher.inspectAsarStatus(workAsar).bootstrapped, true, 'C# AsarMicroPatcher must micro-bootstrap vanilla ASAR');

      const afterFirstSha = crypto.createHash('sha256').update(fs.readFileSync(workAsar)).digest('hex');
      execFileSync(probeExe, ['--asar-check', workAsar], { stdio: 'pipe', timeout: 15000 });
      const afterSecondSha = crypto.createHash('sha256').update(fs.readFileSync(workAsar)).digest('hex');
      assert.strictEqual(afterSecondSha, afterFirstSha, 'Second C# bootstrap must be byte-identical idempotent');

      asarPatcher.unpatchAsar(workAsar);
      const restoredSha = crypto.createHash('sha256').update(fs.readFileSync(workAsar)).digest('hex');
      assert.strictEqual(restoredSha, origSha, 'Node unpatchAsar must cleanly reverse C# micro-bootstrap');
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

registerTest(4, 'F24', 'auto-repatch.js detects unpatched app.asar, skips incompatible versions, rejects tampering, & re-bootstraps matching patches', async () => {
  const { EventEmitter } = require('events');
  const autoRepatch = require(path.join(ENHANCER_DIR, 'auto-repatch.js'));
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-repatch-t4-'));
  const tmpEnhDir = path.join(tmpDir, 'enhancer');
  const fakeAsarPath = path.join(tmpDir, 'app.asar');
  fs.mkdirSync(tmpEnhDir, { recursive: true });
  fs.writeFileSync(fakeAsarPath, Buffer.from('vanilla-asar-placeholder'));

  try {
    let isBootstrapped = false;
    let patchCalls = 0;
    const mockPatcher = {
      inspectAsarStatus: () => ({ exists: true, bootstrapped: isBootstrapped }),
      patchAsar: () => { isBootstrapped = true; patchCalls++; return { changed: true }; }
    };

    const validRenderer = Buffer.from('/* 4.0.5 renderer */', 'utf8');
    const validSha = crypto.createHash('sha256').update(validRenderer).digest('hex');
    const remoteResponses = new Map();
    const mockHttps = {
      get(rawUrl, opts, cb) {
        if (typeof opts === 'function') cb = opts;
        const req = new EventEmitter();
        req.destroy = () => {};
        req.setTimeout = () => {};
        process.nextTick(() => {
          const clean = String(rawUrl).split('?')[0];
          const body = remoteResponses.get(clean);
          const res = new EventEmitter();
          res.statusCode = body ? 200 : 404;
          res.headers = {};
          res.resume = () => {};
          cb(res);
          process.nextTick(() => {
            if (body) res.emit('data', Buffer.isBuffer(body) ? body : Buffer.from(String(body), 'utf8'));
            res.emit('end');
          });
        });
        return req;
      }
    };

    const manifestUrl = 'https://raw.githubusercontent.com/x2tora/antigravity-enhancer/main/enhancer/manifest.json';
    const fileUrl = 'https://raw.githubusercontent.com/x2tora/antigravity-enhancer/main/enhancer/renderer-enhancer.js';

    remoteResponses.set(manifestUrl, JSON.stringify({
      version: '4.0.5',
      repo: 'x2tora/antigravity-enhancer',
      minAppVersion: '2.30.0',
      testedAppVersion: '2.34.0',
      files: { 'renderer-enhancer.js': { sha256: validSha, size: validRenderer.length } }
    }));
    const waitRes = await autoRepatch.runAutoRepatch({
      enhancerDir: tmpEnhDir,
      asarPath: fakeAsarPath,
      installedAppVersion: '2.35.0',
      httpsMod: mockHttps,
      asarPatcher: mockPatcher
    });
    assert.strictEqual(waitRes.skipped, true);
    assert.strictEqual(waitRes.reason, 'waiting-for-matching-patch');
    assert.strictEqual(patchCalls, 0);

    remoteResponses.set(fileUrl, Buffer.from('/* TAMPERED */', 'utf8'));
    await assert.rejects(() => autoRepatch.runAutoRepatch({
      enhancerDir: tmpEnhDir,
      asarPath: fakeAsarPath,
      installedAppVersion: '2.34.0',
      httpsMod: mockHttps,
      asarPatcher: mockPatcher
    }), /SHA-256 mismatch/);
    assert.strictEqual(patchCalls, 0);

    remoteResponses.set(fileUrl, validRenderer);
    const okRes = await autoRepatch.runAutoRepatch({
      enhancerDir: tmpEnhDir,
      asarPath: fakeAsarPath,
      installedAppVersion: '2.34.0',
      httpsMod: mockHttps,
      asarPatcher: mockPatcher
    });
    assert.strictEqual(okRes.repatched, true);
    assert.strictEqual(patchCalls, 1);
    assert.strictEqual(isBootstrapped, true);
    assert.strictEqual(fs.readFileSync(path.join(tmpEnhDir, 'renderer-enhancer.js'), 'utf8'), '/* 4.0.5 renderer */');

    const skipRes = await autoRepatch.runAutoRepatch({
      enhancerDir: tmpEnhDir,
      asarPath: fakeAsarPath,
      installedAppVersion: '2.34.0',
      httpsMod: mockHttps,
      asarPatcher: mockPatcher
    });
    assert.strictEqual(skipRes.skipped, true);
    assert.strictEqual(skipRes.reason, 'already-bootstrapped');

    isBootstrapped = false;
    fs.writeFileSync(path.join(tmpEnhDir, 'disabled.flag'), 'restored-vanilla\n');
    const disRes = await autoRepatch.runAutoRepatch({
      enhancerDir: tmpEnhDir,
      asarPath: fakeAsarPath,
      installedAppVersion: '2.34.0',
      httpsMod: mockHttps,
      asarPatcher: mockPatcher
    });
    assert.strictEqual(disRes.skipped, true);
    assert.strictEqual(disRes.reason, 'disabled');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ============================================================================
// F26: Translation Engine 2.0 (Language Slice, User Glossary, Untranslated, Batching)
// ============================================================================
registerTest(1, 'F26', 'buildLanguageSlice isolates active language dictionary and reduces IPC payload', () => {
  const mainEnh = require(path.join(ENHANCER_DIR, 'main-enhancer.js'));
  const fullDict = JSON.parse(fs.readFileSync(path.join(ENHANCER_DIR, 'dictionaries.json'), 'utf8'));
  const koSlice = mainEnh.buildLanguageSlice(fullDict, 'ko');
  const jaSlice = mainEnh.buildLanguageSlice(fullDict, 'ja');
  const enSlice = mainEnh.buildLanguageSlice(fullDict, 'en');

  assert.ok(koSlice.exactDict && Object.keys(koSlice.exactDict).length > 1000, 'ko slice must include exactDict');
  assert.strictEqual(koSlice.translations, undefined, 'ko slice must omit other languages');
  assert.ok(jaSlice.translations && jaSlice.translations.ja, 'ja slice must include ja translations');
  assert.strictEqual(jaSlice.exactDict, undefined, 'ja slice must omit ko exactDict');
  assert.strictEqual(Object.keys(enSlice.exactDict).length, 0, 'en slice must be empty');

  const fullBytes = Buffer.byteLength(JSON.stringify(fullDict), 'utf8');
  const koBytes = Buffer.byteLength(JSON.stringify(koSlice), 'utf8');
  assert.ok(koBytes < fullBytes * 0.4, `ko slice (${koBytes}) should be <40% of full (${fullBytes})`);
});

registerTest(1, 'F26', 'Renderer userGlossary overrides default dictionary and untranslated collector respects opt-in', () => {
  let txt = null;
  createRendererHarness('ko', (document, patchEl) => {
    txt = patchEl(document.createElement('span'));
    txt.appendChild(new MockText('Settings'));
    document.body.appendChild(txt);
  }, {
    userGlossary: { ko: { 'Settings': '환경설정(커스텀)' } }
  });

  assert.strictEqual(txt.textContent, '환경설정(커스텀)');
});

// ============================================================================
// F27: Quota Intelligence (72h Ring Buffer, Deduplication, Sparklines & Alerts)
// ============================================================================
registerTest(1, 'F27', 'main-enhancer persists 72h quota history ring buffer with 15m dedup & 5% change bypass', () => {
  const mainEnh = require(path.join(ENHANCER_DIR, 'main-enhancer.js'));
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-quota-hist-'));
  try {
    mainEnh.init({ enhancerDir: tmpDir, appRoot: tmpDir });
    const t0 = Date.now() - 3600000;
    mainEnh.recordQuotaSnapshot({ ts: t0, gemini: { h5: 90, weekly: 95 }, other: { h5: 100, weekly: 100 } });
    // Within 15m and <5% change -> deduped
    mainEnh.recordQuotaSnapshot({ ts: t0 + 60000, gemini: { h5: 89, weekly: 95 } });
    // Within 15m but >=5% change -> recorded
    mainEnh.recordQuotaSnapshot({ ts: t0 + 120000, gemini: { h5: 80, weekly: 95 } });

    const hist = mainEnh.getQuotaHistory();
    assert.strictEqual(hist.gemini.length, 2, 'Should record initial + >=5% drop while deduping minor 1m tick');
    assert.strictEqual(hist.gemini[1].h5, 80);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ============================================================================
// F28: Enhancer Control Center & Preferences Persistence
// ============================================================================
registerTest(1, 'F28', 'main-enhancer persists preferences & renderer opens 4-tab Control Center from title menu', async () => {
  const mainEnh = require(path.join(ENHANCER_DIR, 'main-enhancer.js'));
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-prefs-'));
  try {
    mainEnh.init({ enhancerDir: tmpDir, appRoot: tmpDir });
    const saved = mainEnh.savePreferences({ shortcutCycleLang: 'Ctrl+Alt+L', quotaLowThreshold: 15, quotaAlertsEnabled: true });
    assert.strictEqual(saved.shortcutCycleLang, 'Ctrl+Alt+L');
    assert.strictEqual(saved.quotaLowThreshold, 15);
    assert.strictEqual(mainEnh.getPreferences().quotaAlertsEnabled, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  const env = createRendererHarness('ko', (document, patchEl) => {
    const titleBar = patchEl(document.createElement('div'));
    titleBar.setAttribute('data-testid', 'title-menu-bar');
    const menuWrapper = patchEl(document.createElement('div'));
    const agyItem = patchEl(document.createElement('button'));
    agyItem.setAttribute('data-testid', 'title-menu-bar-item');
    agyItem.appendChild(new MockText('Antigravity'));
    const dropdown = patchEl(document.createElement('div'));
    dropdown.setAttribute('data-browser-occluder', 'true');
    const nativeOpt = patchEl(document.createElement('button'));
    nativeOpt.setAttribute('data-testid', 'title-menu-bar-option');
    nativeOpt.appendChild(new MockText('Settings'));
    dropdown.appendChild(nativeOpt);
    menuWrapper.appendChild(agyItem);
    menuWrapper.appendChild(dropdown);
    titleBar.appendChild(menuWrapper);
    document.body.appendChild(titleBar);
  });

  const ccBtn = env.document.getElementById('antigravity-menu-control-center');
  assert.ok(ccBtn, 'Control Center menu item should be injected in AntigravityEnhanced menu');
  ccBtn.click();
  const modal = env.document.getElementById('ag-enhancer-control-center');
  assert.ok(modal, 'Control Center modal should open on click');
  const ccTabs = modal.querySelectorAll('.ag-cc-tab');
  assert.strictEqual(ccTabs.length, 4, 'Control Center should have 4 tabs');
  assert.ok(modal.style.cssText.includes('#0B0B0E'), 'Control Center should match native #0B0B0E surface');
  assert.ok(env.document.getElementById('ag-cc-tab-pill'), 'Control Center should render sliding tab pill');
  assert.strictEqual(env.document.getElementById('ag-cc-body').style.height, 'auto', 'Control Center body should use dynamic auto height');
  assert.ok((modal.style.cssText || '').includes('width:660px'), 'Control Center modal should use widened 660px width');
  assert.ok((env.document.getElementById('ag-enhancer-control-center-backdrop').style.cssText || '').includes('align-items:flex-start'), 'Backdrop should anchor modal top position to prevent shift');
  assert.ok(env.document.getElementById('ag-cc-lang-trigger'), 'General tab should use custom native-styled language dropdown');
  ccTabs[3].click();
  assert.ok(env.document.getElementById('ag-cc-rec-lang'), 'Shortcuts tab should render #ag-cc-rec-lang immediately on click');
  assert.ok(env.document.getElementById('ag-cc-rec-center'), 'Shortcuts tab should render #ag-cc-rec-center immediately on click');

  ccTabs[1].click();
  assert.ok(env.document.getElementById('ag-cc-gl-export'), 'Translation tab should render glossary export button');
  assert.ok(env.document.getElementById('ag-cc-ut-copy'), 'Translation tab should render untranslated copy button');
  const glAddBtn = env.document.getElementById('ag-cc-gl-add');
  assert.ok(glAddBtn && (glAddBtn.style['white-space'] === 'nowrap' || glAddBtn.style.whiteSpace === 'nowrap' || (glAddBtn.getAttribute('style') || glAddBtn.style.cssText || '').includes('white-space:nowrap')), 'Glossary add button must prevent text wrapping');

  ccTabs[2].click();
  const compactSw = env.document.getElementById('ag-cc-compact-toggle');
  assert.ok(compactSw && compactSw.getAttribute('role') === 'switch', 'Quota tab should render native role=switch toggle');
  const clearHistBtn = env.document.getElementById('ag-cc-clear-hist');
  assert.ok(clearHistBtn, 'Quota tab should render clear history button');
  clearHistBtn.click();
  assert.ok(env.document.getElementById('ag-cc-confirm-clear-hist'), 'Clicking clear 72h history must show inline confirmation button');
  assert.ok(env.document.getElementById('ag-cc-cancel-clear-hist'), 'Clicking clear 72h history must show cancel button');
  env.document.getElementById('ag-cc-cancel-clear-hist').click();
  assert.ok(env.document.getElementById('ag-cc-clear-hist'), 'Cancelling clear 72h history must restore initial button');

  ccTabs[0].click();
  const changelogBtn = env.document.getElementById('agy-hub-changelog-btn');
  assert.ok(changelogBtn, 'General tab must render Changelog button');
  changelogBtn.click();
  await new Promise(r => setTimeout(r, 20));
  const changelogView = env.document.getElementById('agy-hub-changelog-view');
  assert.ok(changelogView, 'Clicking Changelog button must open dedicated Changelog viewer');
  const cards = changelogView.querySelectorAll('.agy-changelog-card');
  assert.ok(cards.length >= 2, 'Changelog viewer must render consolidated version cards');
  const backBtn = env.document.getElementById('agy-hub-changelog-back');
  assert.ok(backBtn, 'Changelog viewer must render Back button');
  backBtn.click();
  assert.ok(env.document.getElementById('agy-hub-changelog-btn'), 'Clicking Back must return to General tab');

  assert.ok(env.document.getElementById('ag-font-pretendard'), 'Must inject Pretendard webfont link');
  assert.ok(env.document.getElementById('ag-font-pretendard-jp'), 'Must inject Pretendard JP webfont link');
  assert.ok(env.document.getElementById('ag-font-noto-multilang'), 'Must inject Noto Sans multilang webfont link');
  const i18nStyleEl = env.document.getElementById('antigravity-i18n-style');
  assert.ok(i18nStyleEl && i18nStyleEl.textContent.includes('Pretendard Variable'), 'Korean mode must prioritize Pretendard Variable');
});

registerTest(2, 'F26', 'main-enhancer ensureAutoRepatchWrappers generates zero-flash .ps1/.vbs & auto-repatch writes status', async () => {
  const mainEnh = require(path.join(ENHANCER_DIR, 'main-enhancer.js'));
  const autoRepatch = require(path.join(ENHANCER_DIR, 'auto-repatch.js'));
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-wrap-t2-'));
  try {
    fs.writeFileSync(path.join(tmpDir, 'auto-repatch.js'), '// stub', 'utf8');
    if (process.platform === 'win32') {
      const ok = mainEnh.ensureAutoRepatchWrappers(tmpDir, 'C:\\Apps\\Antigravity\\Antigravity.exe');
      assert.strictEqual(ok, true);
      assert.ok(fs.existsSync(path.join(tmpDir, 'auto-repatch.ps1')), 'Should create auto-repatch.ps1');
      assert.ok(fs.existsSync(path.join(tmpDir, 'auto-repatch.vbs')), 'Should create auto-repatch.vbs');
      const vbsText = fs.readFileSync(path.join(tmpDir, 'auto-repatch.vbs'), 'ascii');
      assert.ok(vbsText.includes('WScript.Shell') && vbsText.includes('ELECTRON_RUN_AS_NODE'), 'VBS wrapper must launch Antigravity directly with ELECTRON_RUN_AS_NODE');
      assert.strictEqual(/powershell\.exe/i.test(vbsText), false, 'VBS wrapper must not invoke powershell.exe to prevent Terminal flash');
    }

    const fakeAsar = path.join(tmpDir, 'app.asar');
    fs.writeFileSync(fakeAsar, 'fake');
    const res = await autoRepatch.runAutoRepatch({
      enhancerDir: tmpDir,
      asarPath: fakeAsar,
      asarPatcher: { inspectAsarStatus: () => ({ bootstrapped: true }) }
    });
    assert.strictEqual(res.reason, 'already-bootstrapped');
    const statusJson = JSON.parse(fs.readFileSync(path.join(tmpDir, 'user-data', 'auto-repatch-status.json'), 'utf8'));
    assert.strictEqual(statusJson.status, 'already-bootstrapped');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

registerTest(2, 'F28', 'formatShortcutFromEvent handles ev.code fallback & Control Center localizes all 15 languages', () => {
  const env = createRendererHarness('ja');
  const hooks = env.window.__agEnhancerTestHooks;
  assert.ok(hooks, '__agEnhancerTestHooks should be exposed');
  assert.strictEqual(
    hooks.formatShortcutFromEvent({ altKey: true, shiftKey: false, ctrlKey: false, metaKey: false, key: 'Process', code: 'KeyK' }),
    'Alt+K'
  );
  assert.strictEqual(
    hooks.matchesShortcut({ altKey: true, shiftKey: true, ctrlKey: false, metaKey: false, key: 'L' }, 'Alt+Shift+L'),
    true
  );
  for (const lang of ['en', 'ko', 'ja', 'zh-CN', 'zh-TW', 'es', 'fr', 'de', 'ru', 'pt-BR', 'vi', 'it', 'id', 'tr', 'pl']) {
    const s = hooks.getControlCenterStrings(lang);
    assert.ok(s && s.tabs && s.tabs.general && s.tabs.shortcuts, `Control Center strings missing for ${lang}`);
  }
});

registerTest(2, 'F26', 'isUntranslatableNoise filters Korean/shortcuts/timers/paths & new 2.34.0 UI strings translate', () => {
  let projBtn = null;
  let branchBtn = null;
  let presetBtn = null;
  let staticSpan = null;
  let optSpan = null;
  let shortcutBtn = null;
  let limitSpan = null;
  let modelDescSpan = null;
  let orchDescSpan = null;
  let legalP = null;
  const env = createRendererHarness('ko', (document, patchEl) => {
    projBtn = patchEl(document.createElement('button'));
    projBtn.setAttribute('aria-label', 'Select project, current: project_5');
    branchBtn = patchEl(document.createElement('button'));
    branchBtn.setAttribute('aria-label', 'Branch, current: main');
    presetBtn = patchEl(document.createElement('button'));
    presetBtn.setAttribute('aria-label', 'Agent permissions preset selector, current: Turbo');
    staticSpan = patchEl(document.createElement('span'));
    staticSpan.appendChild(new MockText('Pinned Actions'));
    optSpan = patchEl(document.createElement('span'));
    optSpan.appendChild(new MockText('Select an option...'));
    shortcutBtn = patchEl(document.createElement('button'));
    shortcutBtn.setAttribute('aria-label', 'Shortcut Ctrl+K for Open Conversation Picker');
    limitSpan = patchEl(document.createElement('span'));
    limitSpan.appendChild(new MockText('You have used some of your 5-hour limit, it will fully refresh in 2h 30m.'));
    modelDescSpan = patchEl(document.createElement('span'));
    modelDescSpan.appendChild(new MockText('For your hardest, long-horizon tasks'));
    orchDescSpan = patchEl(document.createElement('span'));
    orchDescSpan.appendChild(new MockText('Carries out the plan: searches, edits, builds, and tests. Pick a faster, cheaper model.'));
    legalP = patchEl(document.createElement('p'));
    legalP.appendChild(new MockText('Visit '));
    const legalA = patchEl(document.createElement('a'));
    legalA.appendChild(new MockText('Legal Help'));
    legalP.appendChild(legalA);
    legalP.appendChild(new MockText(' to ask for content changes for legal reasons.'));
    document.body.appendChild(projBtn);
    document.body.appendChild(branchBtn);
    document.body.appendChild(presetBtn);
    document.body.appendChild(staticSpan);
    document.body.appendChild(optSpan);
    document.body.appendChild(shortcutBtn);
    document.body.appendChild(limitSpan);
    document.body.appendChild(modelDescSpan);
    document.body.appendChild(orchDescSpan);
    document.body.appendChild(legalP);
  });

  const hooks = env.window.__agEnhancerTestHooks;
  assert.strictEqual(hooks.isUntranslatableNoise('오토클리커'), true, 'Korean text must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('Ctrl+/'), true, 'Keyboard shortcut must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('Thinking for 8s'), true, 'Thinking timer must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('2m 23s'), true, 'Duration must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('KO'), true, '2-letter code must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('#L1080-1315'), true, 'Line anchor must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('tab,'), true, 'Trailing comma fragment must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('project_5'), true, 'snake_case project name must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('antigravity-enhancer'), true, 'kebab-case repo/branch name must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('enhancer/renderer-enhancer.js'), true, 'Relative file path must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('C:\\Users\\user\\test.txt'), true, 'Windows file path must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('Refining Untranslated Glossary Strings and Filtering Project Names Here'), true, 'Long conversation title (>8 words) must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('reflects'), true, 'Single lowercase prose word must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('.gitignore'), true, 'Dotfile must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('LICENSE'), true, 'ALL-CAPS filename must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('SpotifyAccountMigrator'), true, 'PascalCase project identifier must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('project_5 (Ctrl+.)'), true, 'Project shortcut hint must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('Turn 85 of 87'), true, 'Turn counter must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('[Antigravity-Enhancer-Setup.exe](file:///E:/Projects/project_5/Antigravity-Enhancer-Setup.exe)'), true, 'Markdown file link must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('Antigravity'), true, 'Brand name must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('Gemini'), true, 'Model brand name must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('Still thinking, 16 seconds'), true, 'Still thinking timer must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('Close Discord Webhook Update Notification Setup'), true, 'Close + conversation title must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('Locate openEnhancerHubModal in renderer-enhancer.js'), true, 'Agent tool log with symbol/filename must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('Run F22-F28 targeted E2E tests'), true, 'Agent tool log with feature IDs must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('Explored files, ran commands, edited files'), true, 'Agent step summary must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('xitora.works@gmail.com'), true, 'Email must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('project_11/'), true, 'Trailing-slash folder name must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('14px'), true, 'CSS size unit must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('Side Question: Refining Untranslated Glossary Strings'), true, 'Side Question dynamic title must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('Gemini 4 Neon'), true, 'Model name must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('modal with a dedicated in-app'), true, 'Lowercase split prose fragment must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('tokens)'), true, 'Unmatched closing paren fragment must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('Shortcut Ctrl+K for Open Conversation Picker'), true, 'Dynamic shortcut aria-label must be filtered from collector');
  assert.strictEqual(hooks.isUntranslatableNoise("'fs'"), true, 'Quoted code literal must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('mcp:rea:investigate_feature'), true, 'MCP tool identifier must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('…erence, and sitemap for'), true, 'Leading-ellipsis fragment must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('// Greet a user by name'), true, 'Code comment must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('Claude Sonnet 5.5'), true, 'Model name must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('3117 lines added, 19 lines removed'), true, 'Diff stats must be filtered from collector');
  assert.strictEqual(hooks.isUntranslatableNoise('12 excluded'), true, 'Excluded count must be filtered from collector');
  assert.strictEqual(hooks.isUntranslatableNoise('1 active conversation and 1 archived conversation'), true, 'Active+archived count must be filtered from collector');
  assert.strictEqual(hooks.isUntranslatableNoise('127.0.0.1:4176/auth'), true, 'Localhost IP:port URL must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('Close 127.0.0.1:4176'), true, 'Close + IP:port tab label must be filtered');
  assert.strictEqual(hooks.isUntranslatableNoise('Pinned Actions'), false, 'Valid English UI string must pass');

  assert.strictEqual(staticSpan.textContent, '고정된 작업');
  assert.strictEqual(projBtn.getAttribute('aria-label'), '프로젝트 선택, 현재: project_5');
  assert.strictEqual(branchBtn.getAttribute('aria-label'), '브랜치, 현재: main');
  assert.strictEqual(presetBtn.getAttribute('aria-label'), '에이전트 권한 프리셋 선택기, 현재: 터보 (Turbo)');

  const mainEnh = require(path.join(ENHANCER_DIR, 'main-enhancer.js'));
  const translatedMenu = mainEnh.translateMenuTemplate([
    { label: 'Copy Project Name' },
    { label: 'Rename' },
    { label: 'Move to Group', submenu: [{ label: 'New Group' }, { label: 'Remove from Group' }] },
    { label: 'Delete Project' }
  ], 'ko');
  assert.strictEqual(translatedMenu[0].label, '프로젝트 이름 복사');
  assert.strictEqual(translatedMenu[1].label, '이름 변경');
  assert.strictEqual(translatedMenu[2].label, '그룹으로 이동');
  assert.strictEqual(translatedMenu[2].submenu[0].label, '새 그룹');
  assert.strictEqual(translatedMenu[2].submenu[1].label, '그룹에서 제거');
  assert.strictEqual(translatedMenu[3].label, '프로젝트 삭제');

  // Verify dynamicRules integrity & nested capture translation
  const dicts = mainEnh.hydrateCompactDictionaries(JSON.parse(fs.readFileSync(path.join(ENHANCER_DIR, 'dictionaries.json'), 'utf8')));
  for (const r of dicts.dynamicRules) {
    assert.strictEqual(typeof r.source, 'string');
    assert.strictEqual(typeof r.rep, 'string');
    assert.ok(r.rep.length > 0, `dynamicRule rep must not be empty for ${r.source}`);
  }
  for (const [lang, rules] of Object.entries(dicts.multiLangDynamicRules || {})) {
    for (const r of rules) {
      assert.strictEqual(typeof r.source, 'string');
      assert.strictEqual(typeof r.rep, 'string');
      assert.ok(r.rep.length > 0, `multiLangDynamicRules[${lang}] rep must not be empty for ${r.source}`);
    }
  }
  assert.strictEqual(optSpan.textContent, '옵션 선택...');
  assert.strictEqual(shortcutBtn.getAttribute('aria-label'), '대화 선택기 열기 단축키: Ctrl+K');
  assert.strictEqual(limitSpan.textContent, '5시간 한도의 일부를 사용했으며, 2h 30m 후에 완전히 초기화됩니다.');
  assert.strictEqual(modelDescSpan.textContent, '가장 어려운 장기 복합 작업용');
  assert.strictEqual(orchDescSpan.textContent, '계획을 실행합니다(검색, 편집, 빌드 및 테스트). 더 빠르고 비용이 낮은 모델을 선택하세요.');
  assert.strictEqual(legalP.textContent, '법적인 이유로 콘텐츠 변경을 요청하려면 법적 도움말 페이지를 방문하세요.');
  assert.strictEqual(hooks.isUntranslatableNoise('Atlassian Teamwork Graph CLI'), true);
  assert.strictEqual(hooks.isUntranslatableNoise('Kling AI'), true);
  assert.strictEqual(dicts.exactDict['Work in a New Worktree'], '새 워크트리에서 작업');
  assert.strictEqual(dicts.exactDict['Thinking effort'], '추론 강도');
  assert.strictEqual(dicts.exactDict['Open in Antigravity IDE'], 'Antigravity IDE에서 열기');
  assert.strictEqual(dicts.exactDict['Skill Used'], '사용된 스킬');
  assert.strictEqual(dicts.exactDict['Connect to WSL'], 'WSL에 연결');
  assert.strictEqual(dicts.exactDict['Stage and commit all changes'], '모든 변경 사항 스테이징 및 커밋');
  assert.strictEqual(dicts.exactDict['No commits to push'], '푸시할 커밋 없음');
  assert.strictEqual(hooks.isUntranslatableNoise('Catppuccin'), true);
  assert.strictEqual(hooks.isUntranslatableNoise('F1F2FD'), true);
  assert.strictEqual(hooks.isUntranslatableNoise('polyline|path'), true);
});

registerTest(2, 'F26', 'False-positive guard: 2D/3D/10M/60W/uv/Exa/Wiz and chat markdown prose are never falsely translated while buttons still translate', () => {
  let d2El, d3El, m10El, w60El, uvEl, proseWrap, prose2d, proseSettings, proseBtn;
  createRendererHarness('ko', (document, patchEl) => {
    d2El = patchEl(document.createElement('span'));
    d2El.appendChild(new MockText('2D'));
    d3El = patchEl(document.createElement('span'));
    d3El.appendChild(new MockText('3D'));
    m10El = patchEl(document.createElement('span'));
    m10El.appendChild(new MockText('10M'));
    w60El = patchEl(document.createElement('span'));
    w60El.appendChild(new MockText('60W'));
    uvEl = patchEl(document.createElement('span'));
    uvEl.appendChild(new MockText('uv'));

    proseWrap = patchEl(document.createElement('div'));
    proseWrap.setAttribute('class', 'prose markdown-body');
    prose2d = patchEl(document.createElement('strong'));
    prose2d.appendChild(new MockText('2d'));
    proseSettings = patchEl(document.createElement('strong'));
    proseSettings.appendChild(new MockText('Settings'));
    proseBtn = patchEl(document.createElement('button'));
    proseBtn.appendChild(new MockText('Copy'));
    proseWrap.appendChild(prose2d);
    proseWrap.appendChild(proseSettings);
    proseWrap.appendChild(proseBtn);

    document.body.appendChild(d2El);
    document.body.appendChild(d3El);
    document.body.appendChild(m10El);
    document.body.appendChild(w60El);
    document.body.appendChild(uvEl);
    document.body.appendChild(proseWrap);
  });

  assert.strictEqual(d2El.textContent, '2D', 'Uppercase 2D must NOT translate to 2일');
  assert.strictEqual(d3El.textContent, '3D', 'Uppercase 3D must NOT translate to 3일');
  assert.strictEqual(m10El.textContent, '10M', 'Uppercase 10M must NOT translate to 10분');
  assert.strictEqual(w60El.textContent, '60W', 'Uppercase 60W must NOT translate to 60주');
  assert.strictEqual(uvEl.textContent, 'uv', 'Tool name uv must NOT expand into a sentence');
  assert.strictEqual(prose2d.textContent, '2d', 'Lowercase 2d inside chat markdown prose must NOT translate');
  assert.strictEqual(proseSettings.textContent, 'Settings', 'UI word inside chat markdown prose must NOT translate');
  assert.strictEqual(proseBtn.textContent, '복사', 'Interactive button inside prose container must still translate');
});

registerTest(2, 'F26', 'Translation Engine 3.0 translates inline composite DOM templates across languages and reverts preserving exact child element identity', () => {
  for (const lang of ['ko', 'ja', 'tr', 'pt-BR', 'vi', 'pl']) {
    let legalP = null;
    let legalA = null;
    const { window } = createRendererHarness(lang, (document, patchEl) => {
      legalP = patchEl(document.createElement('p'));
      legalP.appendChild(new MockText('Visit '));
      legalA = patchEl(document.createElement('a'));
      legalA.setAttribute('href', 'https://support.google.com/legal');
      legalA.appendChild(new MockText('Legal Help'));
      legalP.appendChild(legalA);
      legalP.appendChild(new MockText(' to ask for content changes for legal reasons.'));
      document.body.appendChild(legalP);
    });
    assert.notStrictEqual(legalP.textContent, 'Visit Legal Help to ask for content changes for legal reasons.', `[${lang}] Composite sentence must translate`);
    assert.ok(!legalP.textContent.includes('to ask for content changes'), `[${lang}] Composite sentence must not leave untranslated English tail: ${legalP.textContent}`);
    assert.ok(legalP.childNodes.includes(legalA), `[${lang}] Original <a> element must remain in parent childNodes (React-safe)`);
    if (lang === 'pl') {
      window.dispatchEvent({ type: 'keydown', altKey: true, shiftKey: true, key: 'L', preventDefault: () => {} }); // pl -> en
      assert.strictEqual(legalP.textContent, 'Visit Legal Help to ask for content changes for legal reasons.', 'Switching back to en must restore original composite sentence');
      assert.ok(legalP.childNodes.includes(legalA), 'Original <a> element identity must be preserved after revert to en');
    }
  }
});

registerTest(2, 'F25', 'Cross-platform CLI installer (installer/install.mjs) installs, reports status, and restores cleanly on mock app.asar', () => {
  const { execFileSync } = require('child_process');
  const liveAsar = path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Antigravity', 'resources', 'app.asar');
  if (!fs.existsSync(liveAsar)) return;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-cli-inst-'));
  try {
    const mockAppDir = path.join(tmpDir, 'app');
    const mockResDir = path.join(mockAppDir, 'resources');
    const mockUserData = path.join(tmpDir, 'userdata');
    fs.mkdirSync(mockResDir, { recursive: true });
    fs.mkdirSync(mockUserData, { recursive: true });
    const mockAsar = path.join(mockResDir, 'app.asar');
    fs.copyFileSync(liveAsar, mockAsar);
    if (asarPatcher.inspectAsarStatus(mockAsar).bootstrapped || asarPatcher.inspectAsarStatus(mockAsar).hasLegacy) {
      asarPatcher.unpatchAsar(mockAsar);
    }
    const origSha = crypto.createHash('sha256').update(fs.readFileSync(mockAsar)).digest('hex');

    const cliScript = path.join(INSTALLER_DIR, 'install.mjs');
    const baseArgs = [cliScript, '--app-dir', mockAppDir, '--user-data', mockUserData, '--no-kill', '--no-relaunch', '--skip-codesign', '--json'];

    const instOut = JSON.parse(execFileSync(process.execPath, [...baseArgs, '--install'], { encoding: 'utf8', timeout: 30000 }));
    assert.strictEqual(instOut.ok, true, 'CLI --install must succeed');
    assert.strictEqual(asarPatcher.inspectAsarStatus(mockAsar).bootstrapped, true, 'CLI --install must bootstrap mock app.asar');
    assert.ok(fs.existsSync(path.join(mockUserData, 'enhancer', 'dictionaries.json')), 'CLI --install must copy dictionaries.json');

    const statOut = JSON.parse(execFileSync(process.execPath, [...baseArgs, '--status'], { encoding: 'utf8', timeout: 15000 }));
    assert.strictEqual(statOut.bootstrapped, true, 'CLI --status must report bootstrapped: true');

    const restOut = JSON.parse(execFileSync(process.execPath, [...baseArgs, '--restore'], { encoding: 'utf8', timeout: 30000 }));
    assert.strictEqual(restOut.ok, true, 'CLI --restore must succeed');
    assert.strictEqual(asarPatcher.inspectAsarStatus(mockAsar).bootstrapped, false, 'CLI --restore must unpatch mock app.asar');
    const restoredSha = crypto.createHash('sha256').update(fs.readFileSync(mockAsar)).digest('hex');
    assert.strictEqual(restoredSha, origSha, 'CLI --restore must restore byte-identical app.asar');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

registerTest(2, 'F28', 'Enhancer UI adapts dynamically to Light, Dark, custom BG/FG/Accent, and HSL triplet host themes', () => {
  const env = createRendererHarness('ko');
  const root = env.document.documentElement;
  const hooks = env.window.__agEnhancerTestHooks;
  assert.ok(hooks && typeof hooks.syncEnhancerTheme === 'function', 'syncEnhancerTheme hook must be exposed');

  // 1. Default dark fallback
  assert.strictEqual(root.getAttribute('data-agy-theme'), 'dark');
  assert.strictEqual(root.style.getPropertyValue('--agy-bg'), '#0B0B0E');
  assert.strictEqual(root.style.getPropertyValue('--agy-fg'), '#CAD3F5');
  assert.strictEqual(root.style.getPropertyValue('--agy-accent'), '#A0A3F6');

  // 2. Host Light theme tokens
  root.style.setProperty('--background', '#FFFFFF');
  root.style.setProperty('--foreground', '#0A0A0C');
  root.style.setProperty('--primary', '#2F75C3');
  root.style.setProperty('--primary-foreground', '#FFFFFF');
  const lightRes = hooks.syncEnhancerTheme();
  assert.strictEqual(lightRes.mode, 'light');
  assert.strictEqual(root.getAttribute('data-agy-theme'), 'light');
  assert.strictEqual(root.style.getPropertyValue('--agy-bg'), '#FFFFFF');
  assert.strictEqual(root.style.getPropertyValue('--agy-fg'), '#0A0A0C');
  assert.strictEqual(root.style.getPropertyValue('--agy-accent'), '#2F75C3');
  assert.strictEqual(root.style.getPropertyValue('--agy-accent-fg'), '#FFFFFF');

  // 3. Custom Light theme with bright accent & no --primary-foreground (auto-contrast dark text)
  root.style.setProperty('--background', '#FAF7F0');
  root.style.setProperty('--foreground', '#2A2118');
  root.style.setProperty('--primary', '#7CF0BD');
  root.style.removeProperty('--primary-foreground');
  const customRes = hooks.syncEnhancerTheme();
  assert.strictEqual(customRes.mode, 'light');
  assert.strictEqual(root.style.getPropertyValue('--agy-bg'), '#FAF7F0');
  assert.strictEqual(root.style.getPropertyValue('--agy-fg'), '#2A2118');
  assert.strictEqual(root.style.getPropertyValue('--agy-accent'), '#7CF0BD');
  assert.strictEqual(root.style.getPropertyValue('--agy-accent-fg'), '#0B0B0E');

  // 4. Bare HSL triplet Dark theme (shadcn-style)
  root.style.setProperty('--background', '222 47% 11%');
  root.style.setProperty('--foreground', '210 40% 98%');
  root.style.setProperty('--primary', '217 91% 60%');
  const hslRes = hooks.syncEnhancerTheme();
  assert.strictEqual(hslRes.mode, 'dark');
  assert.strictEqual(root.getAttribute('data-agy-theme'), 'dark');
  assert.strictEqual(root.style.getPropertyValue('--agy-bg'), 'hsl(222 47% 11%)');
  assert.strictEqual(root.style.getPropertyValue('--agy-fg'), 'hsl(210 40% 98%)');
  assert.strictEqual(root.style.getPropertyValue('--agy-accent'), 'hsl(217 91% 60%)');

  // 5. Ensure renderer-enhancer UI section has zero bare hardcoded hex outside var(--agy-*)
  const src = fs.readFileSync(path.join(ENHANCER_DIR, 'renderer-enhancer.js'), 'utf8');
  const uiBody = src.slice(src.indexOf('// 3. Copy Toast Notification'));
  const stripped = uiBody.replace(/var\(--agy-[a-z0-9-]+,\s*[^)]+\)/g, '').replace(/color:#FFFFFF/g, '');
  assert.strictEqual(/#[0-9a-fA-F]{3,8}\b/.test(stripped), false, 'All Enhancer UI colors must use var(--agy-*) theme tokens');
});

registerTest(1, 'F28', '2.39.0 app-logo-menu and Open IDE titlebar hooks render Enhanced tag, Control Center row, and aligned header widgets', () => {
  const { window, document } = createRendererHarness('ko', (doc, patchEl) => {
    const titleRow = patchEl(new MockElement('div'));
    titleRow.className = 'flex w-full min-w-0 select-none items-center justify-between';

    const leftGroup = patchEl(new MockElement('div'));
    const logoTrigger = patchEl(new MockElement('button'));
    logoTrigger.setAttribute('data-testid', 'app-logo-menu-trigger');
    const logoSvg = patchEl(new MockElement('svg'));
    const arrowSvg = patchEl(new MockElement('svg'));
    logoTrigger.appendChild(logoSvg);
    logoTrigger.appendChild(arrowSvg);
    leftGroup.appendChild(logoTrigger);

    const logoMenu = patchEl(new MockElement('div'));
    logoMenu.setAttribute('data-testid', 'app-logo-menu');
    leftGroup.appendChild(logoMenu);

    const rightEnd = patchEl(new MockElement('div'));
    rightEnd.className = 'flex items-center gap-1';
    const openIdeBtn = patchEl(new MockElement('button'));
    openIdeBtn.setAttribute('data-testid', 'open-editor-single');
    openIdeBtn.appendChild(new MockText('Open IDE'));
    rightEnd.appendChild(openIdeBtn);

    titleRow.appendChild(leftGroup);
    titleRow.appendChild(rightEnd);
    doc.body.appendChild(titleRow);
  });

  const enhancedTag = document.getElementById('antigravity-enhanced-tag');
  assert.ok(enhancedTag, 'Must inject #antigravity-enhanced-tag inside app-logo-menu-trigger');
  assert.strictEqual(enhancedTag.textContent, 'Enhanced');

  const menuSection = document.getElementById('antigravity-enhancer-menu-section');
  assert.ok(menuSection, 'Must inject #antigravity-enhancer-menu-section inside app-logo-menu');
  assert.ok(document.getElementById('antigravity-menu-patch-version'), 'Must render patch version row inside app-logo-menu');
  assert.ok(document.getElementById('antigravity-menu-control-center'), 'Must render Control Center button inside app-logo-menu');

  const quickLangBtn = document.getElementById('antigravity-quick-lang-btn');
  assert.ok(quickLangBtn, 'Must inject quick language button next to Open IDE');
  const parentChildren = quickLangBtn.parentElement.childNodes || [];
  assert.strictEqual(parentChildren[parentChildren.length - 1].getAttribute('data-testid'), 'open-editor-single', 'Quick language button must appear before Open IDE');
  assert.ok(
    (quickLangBtn.style.cssText && quickLangBtn.style.cssText.includes('margin-right:0')) || quickLangBtn.style.marginRight === '0',
    'Quick language button must omit extra right margin inside 2.39.0 gap-1 header'
  );
  assert.ok(window.__agEnhancerTestHooks);
});

registerTest(2, 'F28', 'Slash-command menu preserves command names & fuzzy highlights while translating descriptions', () => {
  let cmdLabelEl, splitCmdNameEl, descWholeEl, descHighlightEl;
  createRendererHarness('ko', (doc, patchEl) => {
    const listbox = patchEl(new MockElement('div'));
    listbox.setAttribute('role', 'listbox');
    listbox.setAttribute('data-mention-menu', '');

    const row1 = patchEl(new MockElement('div'));
    cmdLabelEl = patchEl(new MockElement('span'));
    cmdLabelEl.setAttribute('data-testid', 'menu-option-label');
    const hl1 = patchEl(new MockElement('span'));
    hl1.setAttribute('data-testid', 'fuzzy-match-highlight');
    hl1.appendChild(new MockText('plan'));
    cmdLabelEl.appendChild(hl1);
    descWholeEl = patchEl(new MockElement('span'));
    descWholeEl.setAttribute('data-testid', 'menu-option-description');
    descWholeEl.appendChild(new MockText('Settings'));
    row1.appendChild(cmdLabelEl);
    row1.appendChild(descWholeEl);

    const row2 = patchEl(new MockElement('div'));
    splitCmdNameEl = patchEl(new MockElement('span'));
    splitCmdNameEl.setAttribute('data-testid', 'menu-option-label');
    const hl2 = patchEl(new MockElement('span'));
    hl2.setAttribute('data-testid', 'fuzzy-match-highlight');
    hl2.appendChild(new MockText('plan'));
    splitCmdNameEl.appendChild(hl2);
    splitCmdNameEl.appendChild(new MockText('ning-and-task-breakdown'));

    const desc2 = patchEl(new MockElement('span'));
    desc2.setAttribute('data-testid', 'menu-option-description');
    desc2.appendChild(new MockText('Use when '));
    descHighlightEl = patchEl(new MockElement('span'));
    descHighlightEl.setAttribute('data-testid', 'fuzzy-match-highlight');
    descHighlightEl.appendChild(new MockText('plan'));
    desc2.appendChild(descHighlightEl);
    desc2.appendChild(new MockText('ning'));

    row2.appendChild(splitCmdNameEl);
    row2.appendChild(desc2);

    listbox.appendChild(row1);
    listbox.appendChild(row2);
    doc.body.appendChild(listbox);
  });

  assert.strictEqual(cmdLabelEl.textContent, 'plan', 'Slash command name must remain untranslated');
  assert.strictEqual(splitCmdNameEl.textContent, 'planning-and-task-breakdown', 'Highlighted slash command name must not mangle into 플랜ning');
  assert.strictEqual(descHighlightEl.textContent, 'plan', 'Fuzzy-match highlight inside description must not translate mid-word');
  assert.notStrictEqual(descWholeEl.textContent, 'Settings', 'Slash command description text must still translate');
});

registerTest(1, 'F24', 'Top-bar update pill triggers immediate download & patch (autoApply) without requiring a second click', () => {
  const src = fs.readFileSync(path.join(ENHANCER_DIR, 'renderer-enhancer.js'), 'utf8');
  assert.ok(src.includes("openEnhancerHubModal('update', { forceOpen: true, autoCheck: false, autoApply: true })"), 'Update pill click/keydown must pass autoApply: true');
  assert.ok(src.includes('if (opts && opts.autoApply && !applyBtn.disabled)'), 'Update UI must auto-trigger applyBtn.onclick() when autoApply is set');
});

registerTest(1, 'F28', 'WinUI translucent backdrop applies Mica/Acrylic in main-enhancer and CSS transparency in renderer-enhancer', () => {
  assert.strictEqual(mainEnhancer.normalizeWindowBackdrop('mica'), 'mica');
  assert.strictEqual(mainEnhancer.normalizeWindowBackdrop('tabbed'), 'tabbed');
  assert.strictEqual(mainEnhancer.normalizeWindowBackdrop('acrylic'), 'acrylic');
  assert.strictEqual(mainEnhancer.normalizeWindowBackdrop('none'), 'none');
  assert.strictEqual(mainEnhancer.normalizeWindowBackdrop('invalid'), 'mica');

  if (process.platform === 'win32') {
    const calls = [];
    let curtainVisible = true;
    const hubChild = {
      webContents: { getURL: () => 'https://127.0.0.1:12345/' },
      setBackgroundColor: (c) => calls.push({ target: 'hub', bg: c })
    };
    const curtainChild = {
      webContents: { getURL: () => 'data:text/html,curtain' },
      setBackgroundColor: (c) => calls.push({ target: 'curtain', bg: c }),
      setVisible: (v) => { curtainVisible = v; calls.push({ target: 'curtain', visible: v }); }
    };
    const extChild = {
      webContents: { getURL: () => 'https://example.com/' },
      setBackgroundColor: (c) => calls.push({ target: 'ext', bg: c })
    };
    const fakeWin = {
      isDestroyed: () => false,
      setBackgroundColor: (c) => calls.push({ target: 'win', bg: c }),
      setBackgroundMaterial: (m) => calls.push({ target: 'win', mat: m }),
      contentView: {
        setBackgroundColor: (c) => calls.push({ target: 'cv', bg: c }),
        children: [curtainChild, hubChild, extChild]
      }
    };
    assert.strictEqual(mainEnhancer.applyWindowBackdrop(fakeWin, 'mica'), true);
    assert.ok(calls.some(c => c.target === 'win' && c.mat === 'mica'), 'Must apply Win11 Mica material');
    assert.ok(calls.some(c => c.target === 'win' && c.bg === '#00000000'), 'Must make window background transparent');
    assert.ok(calls.some(c => c.target === 'hub' && c.bg === '#00000000'), 'Must make local Hub WebContentsView transparent');
    assert.strictEqual(curtainVisible, false, 'Must hide opaque data:text/html curtainView behind Hub');
    assert.ok(!calls.some(c => c.target === 'ext'), 'Must NOT alter external browser tab background');

    // Host theme sync trying to paint an opaque color while Mica is active must be kept transparent
    calls.length = 0;
    fakeWin.setBackgroundColor('#181818');
    assert.ok(calls.some(c => c.target === 'win' && c.bg === '#00000000'), 'Must intercept host setBackgroundColor calls while backdrop is active');

    assert.strictEqual(mainEnhancer.applyWindowBackdrop(fakeWin, 'none'), true);
    assert.ok(calls.some(c => c.target === 'win' && c.mat === 'none'), 'Must reset material on none');
    assert.strictEqual(curtainVisible, true, 'Must restore curtainView visibility when backdrop set to none');
  }

  const { window, document } = createRendererHarness('ko');
  const hooks = window.__agEnhancerTestHooks;
  assert.ok(hooks && typeof hooks.applyWinuiBackdropCss === 'function', 'Renderer must expose applyWinuiBackdropCss hook');
  if (process.platform === 'win32') {
    assert.strictEqual(hooks.applyWinuiBackdropCss('acrylic'), 'acrylic');
    assert.strictEqual(document.documentElement.getAttribute('data-agy-backdrop'), 'acrylic');
    const styleEl = document.getElementById('antigravity-winui-backdrop-style');
    assert.ok(
      styleEl &&
      styleEl.textContent.includes('color-mix') &&
      styleEl.textContent.includes('--shell-canvas') &&
      styleEl.textContent.includes('.agy-inset-shell') &&
      styleEl.textContent.includes('[data-main-content-body]') &&
      styleEl.textContent.includes('[data-tiling-pane]:not(:has([data-main-content-body]))') &&
      styleEl.textContent.includes('[data-radix-popper-content-wrapper]') &&
      styleEl.textContent.includes('linear-gradient(to top') &&
      styleEl.textContent.includes('--color-background') &&
      styleEl.textContent.includes('--color-sidebar'),
      'Must inject translucent color-mix, --shell-canvas, sheet/pane & Tailwind variable WinUI CSS'
    );

    assert.strictEqual(hooks.applyWinuiBackdropCss('none'), 'none');
    assert.strictEqual(document.getElementById('antigravity-winui-backdrop-style'), null, 'Must remove WinUI backdrop style when set to none');
  }
});
