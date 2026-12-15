// ==UserScript==
// @name         Steam 游戏汉化综合助手
// @name:en      Steam Localization Hub
// @namespace    https://store.steampowered.com/
// @version      1.1.3
// @homepageURL  https://github.com/newbility/Steam_Library_Localization_Finder
// @supportURL   https://github.com/newbility/Steam_Library_Localization_Finder/issues
// @license      MIT
// @description  合并 Steam 个人及家庭游戏库，筛选无中文游戏、查询汉化补丁、管理汉化项目并自愿参与社区共享。可选 GitHub 私人备份。
// @description:en Merge personal and family Steam libraries, find games without Chinese support, browse translation patches, manage localization projects, and optionally share progress or back up privately to GitHub.
// @match        https://store.steampowered.com/account/familymanagement*
// @match        https://newbility.github.io/Steam_Library_Localization_Finder/auth/callback.html*
// @grant        GM_xmlhttpRequest
// @grant        GM_openInTab
// @grant        GM_registerMenuCommand
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// @grant        GM_removeValueChangeListener
// @grant        unsafeWindow
// @connect      api.github.com
// @connect      kiwzqsxlcfjucrygmooc.supabase.co
// @connect      api.steampowered.com
// @connect      store.steampowered.com
// @connect      lanlanlz.github.io
// @connect      raw.githubusercontent.com
// @connect      cdn.jsdelivr.net
// @run-at       document-idle
// ==/UserScript==
(function () {
  'use strict';
  const DAY = 86400000,
    VERSION = '1.1.3',
    API = 'https://api.steampowered.com/',
    STORE = 'https://store.steampowered.com/',
    SOURCES = [
      ['GitHub Pages', 'https://lanlanlz.github.io/steam-patch-badge/data/'],
      ['GitHub Raw', 'https://raw.githubusercontent.com/lanlanLZ/steam-patch-badge/main/data/'],
      ['jsDelivr', 'https://cdn.jsdelivr.net/gh/lanlanLZ/steam-patch-badge@main/data/'],
    ];
  const RELEASE_LOG = 'https://github.com/newbility/Steam_Library_Localization_Finder/blob/main/CHANGELOG.md';
  function compareVersion(a, b) {
    const pattern = /^\d+(?:\.\d+){1,3}$/;
    if (!pattern.test(a) || !pattern.test(b)) throw Error('版本号格式无效');
    const x = a.split('.').map(Number),
      y = b.split('.').map(Number);
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
      const d = (x[i] || 0) - (y[i] || 0);
      if (d) return Math.sign(d);
    }
    return 0;
  }
  function readReleaseVersion(body) {
    const m = String(body).match(/^\/\/\s*@version\s+(\d+(?:\.\d+){1,3})\s*$/m);
    if (!m || !String(body).includes('// ==UserScript==') || !String(body).includes('// ==/UserScript=='))
      throw Error('版本元数据格式无效');
    return m[1];
  }
  const BROWSE_FIELDS = {
    include_assets: true,
    include_release: true,
    include_platforms: true,
    include_tag_count: 20,
    include_reviews: true,
    include_basic_info: true,
    include_supported_languages: true,
    include_extra_details: true,
    include_best_purchase_option: false,
  };
  const LANG = [
    '英语',
    '德语',
    '法语',
    '意大利语',
    '韩语',
    '西班牙语',
    '简体中文',
    '繁体中文',
    '俄语',
    '泰语',
    '日语',
    '葡萄牙语',
    '波兰语',
    '丹麦语',
    '荷兰语',
    '芬兰语',
    '挪威语',
    '瑞典语',
    '罗马尼亚语',
    '土耳其语',
    '匈牙利语',
    '捷克语',
    '巴西葡语',
    '保加利亚语',
    '希腊语',
    '阿拉伯语',
    '乌克兰语',
    '拉美西语',
    '越南语',
    '印度尼西亚语',
  ];
  const TYPES = [
    '正式游戏',
    '试玩版',
    'Mod',
    '电影',
    'DLC',
    '指南',
    '软件',
    '视频',
    '系列',
    '单集',
    '硬件',
    '音乐',
    '测试版',
    '工具',
    '广告',
  ];
  const STATES = ['未处理', '待汉化', '汉化中', '待测试', '已完成', '已忽略'];
  // Preserve legacy codes in storage and on the wire; never broaden consent on upgrade.
  const STORED_STATES = [...STATES, '已发布'];
  function displayProjectStatus(status) {
    return status === '已发布' ? '已完成' : status || '未处理';
  }
  function preserveProjectStatus(previous, next) {
    return previous === '已发布' && next === '已完成' ? '已发布' : next;
  }
  const DEF = {
    q: '',
    source: 'all',
    cn: 'none',
    patch: 'none',
    community: 'all',
    communityLang: 'all',
    type: 'all',
    reason: 'all',
    status: '未处理',
    rate: '',
    reviews: '',
    from: '',
    to: '',
    tags: '',
    mode: 'all',
    windows: 'all',
    langs: [],
    sort: 'name',
    desc: false,
    size: 100,
  };
  const PREF = { cover: true, name: true, video: true, shots: true, delay: 300 };
  const idOK = (x) => Number.isSafeInteger(Number(x)) && Number(x) > 0 && Number(x) <= 4294967295;
  const arr = (x) => (Array.isArray(x) ? x : []);
  const esc = (x) =>
    String(x ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  const safe = (x) => {
    try {
      const u = new URL(x);
      return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : '';
    } catch {
      return '';
    }
  };
  const date = (x) => (Number(x) > 0 ? new Date(Number(x) * 1000).toISOString().slice(0, 10) : '');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const fmt = (x) => (x == null ? '—' : Number(x).toLocaleString('zh-CN'));
  // Persist UTC instants, display Beijing time independently of the browser timezone.
  const now = () => new Date().toISOString();
  function beijingTime(value, fallback = '时间未知') {
    if (value === null || value === undefined || value === '') return fallback;
    if (typeof value === 'string') {
      const v = value.trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
      if (!/(?:Z|[+-]\d{2}:?\d{2}|GMT|UTC)$/i.test(v)) return v + '（旧记录，时区未知）';
    }
    const ms =
      typeof value === 'number' ? value : value instanceof Date ? value.getTime() : Date.parse(value);
    if (!Number.isFinite(ms)) return fallback;
    const d = new Date(ms + 8 * 3600000);
    return Number.isFinite(d.getTime())
      ? d.toISOString().slice(0, 19).replace('T', ' ') + '（北京时间）'
      : fallback;
  }
  const cover = (id) => `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${id}/header.jpg`;
  const links = (u, t) =>
    safe(u) ? `<a href="${esc(safe(u))}" target="_blank" rel="noopener noreferrer">${esc(t)}</a>` : '';
  const isGame = (g) => g.type === 0 || g.type === 2;
  const knownNonGame = (g) => Number.isInteger(g.type) && g.type >= 0 && g.type < TYPES.length && !isGame(g);
  const FAMILY_NON = new Set([
    2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048, 8192, 16384, 32768, 65536, 1073741824, -2147483648,
  ]);
  function familyType(n) {
    return n === 1 ? 0 : FAMILY_NON.has(n) ? -2 : null;
  }
  const REASONS = {
    pending: '尚未查询',
    network: '网络或接口失败',
    missing: '商店未返回条目',
    unavailable: '商店不可用（原因未明）',
    region: '明确地区限制',
    language: '商店未提供有效语言',
    type: '类型待核实',
    deferred: '备用查询待处理',
    rate: '接口限流',
  };
  const HOUR = 3600000,
    STEAM_GAP = 5000,
    STEAM_GATE_KEY = 'slf:steam-request-gate:v1';
  function rateError(message) {
    return /HTTP (429|503)\b|EResult 84\b|too many requests|请求太多|请求过多|限流冷却|请求冷却/i.test(
      String(message),
    );
  }
  function retryAfter(value, t = Date.now()) {
    if (!value) return 0;
    const s = String(value).trim();
    const ms = /^\d+$/.test(s) ? Number(s) * 1000 : Date.parse(s) - t;
    return Number.isFinite(ms) ? Math.max(0, ms) : 0;
  }
  function gateWait(state, t) {
    return Math.max(0, (Number(state?.last) || 0) + STEAM_GAP - t);
  }
  function gateCooldown(state, t) {
    return Math.max(0, (Number(state?.until) || 0) - t);
  }
  let gateState = { last: 0, until: 0 },
    gateTail = Promise.resolve();
  function readGate() {
    try {
      const x = JSON.parse(localStorage.getItem(STEAM_GATE_KEY) || '{}');
      return {
        last: Math.max(gateState.last, Number(x.last) || 0),
        until: Math.max(gateState.until, Number(x.until) || 0),
      };
    } catch {
      return gateState;
    }
  }
  function writeGate(state) {
    gateState = state;
    try {
      localStorage.setItem(STEAM_GATE_KEY, JSON.stringify(state));
    } catch {}
  }
  function cooldownUntil() {
    return Math.max(rateUntil, readGate().until);
  }
  function noteSteamRate(message, after = 0) {
    const state = readGate(),
      until = Math.max(state.until, Date.now() + Math.max(HOUR, after));
    writeGate({ ...state, until });
    rateUntil = Math.max(rateUntil, until);
    stop = true;
    paused = false;
    log('Steam 请求冷却至 ' + beijingTime(until) + '：' + message);
    void save().catch(() => {});
  }
  function checkSteamResponse(status, result, body, after) {
    const message =
      Number(status) === 429
        ? 'HTTP 429'
        : Number(status) === 503
          ? 'HTTP 503'
          : String(result) === '84'
            ? 'EResult 84'
            : /too many requests|最近作出的请求太多|请求过多/i.test(String(body || '').slice(0, 200000))
              ? 'Steam 返回请求太多页面'
              : '';
    if (message) {
      noteSteamRate(message, retryAfter(after));
      throw Error(message);
    }
  }
  function steamGuard(task, valid = () => opened && !stop) {
    const run = async () => {
      if (!valid()) throw Error('Steam 请求已取消');
      if (Date.now() < cooldownUntil()) throw Error('Steam 限流冷却中');
      const wait = gateWait(readGate(), Date.now());
      if (wait) await sleep(wait);
      if (!valid()) throw Error('Steam 请求已取消');
      if (Date.now() < cooldownUntil()) throw Error('Steam 限流冷却中');
      const state = readGate();
      writeGate({ ...state, last: Date.now() });
      return task();
    };
    const locked = () =>
      typeof navigator !== 'undefined' && navigator.locks?.request
        ? navigator.locks.request(STEAM_GATE_KEY, run)
        : run();
    const p = gateTail.then(locked, locked);
    gateTail = p.catch(() => {});
    return p;
  }
  function isSteamAPI(url) {
    try {
      return ['store.steampowered.com', 'api.steampowered.com'].includes(new URL(url).hostname);
    } catch {
      return false;
    }
  }

  function retryDelay(reason, count = 1) {
    return reason === 'region' || reason === 'language' || reason === 'type'
      ? 30 * DAY
      : reason === 'unavailable'
        ? 90 * DAY
        : reason === 'missing'
          ? DAY
          : ['rate', 'deferred'].includes(reason)
            ? HOUR
            : Math.min(24, 2 ** Math.min(5, Math.max(0, count - 1))) * HOUR;
  }
  function markFailure(g, reason, message, t = Date.now()) {
    const n = g.failure?.reason === reason ? (g.failure.count || 0) + 1 : 1;
    g.failure = { reason, count: n, at: t, next: t + retryDelay(reason, n), message: String(message || '') };
    g.error = REASONS[reason] + (message ? '：' + message : '');
  }
  function due(g, mode = 'auto', t = Date.now()) {
    if (mode === 'all' || (mode === 'unknown' && (!isGame(g) || cnState(g) === 'unknown' || g.failure)))
      return true;
    if (mode === 'unknown') return false;
    if (g.failure) return t >= g.failure.next;
    return !g.ts || t - g.ts >= 7 * DAY || !isGame(g) || cnState(g) === 'unknown';
  }
  function storeReason(x) {
    return !x
      ? 'missing'
      : x.unvailable_for_country_restriction
        ? 'region'
        : Number(x.success) !== 1
          ? 'unavailable'
          : null;
  }
  const GENRES = {
    1: '动作',
    2: '策略',
    3: '角色扮演',
    4: '休闲',
    9: '竞速',
    18: '体育',
    23: '独立',
    25: '冒险',
    28: '模拟',
    29: '大型多人在线',
    37: '免费开玩',
    70: '抢先体验',
  };
  function mergeLibrary(owned, shared, me) {
    const m = new Map();
    for (const v of owned) {
      if (idOK(v)) m.set(Number(v), { id: Number(v), own: true, family: false, owners: [] });
    }
    for (const a of shared) {
      if (!idOK(a.appid)) continue;
      const id = Number(a.appid),
        old = m.get(id) || { id, own: false, family: false, owners: [] },
        owners = arr(a.owner_steamids).map(String),
        own = old.own || owners.includes(me),
        family = Number(a.exclude_reason || 0) === 0 && owners.some((x) => x !== me);
      if (!own && !family) continue;
      m.set(id, {
        ...old,
        name: a.name || old.name,
        own,
        family: old.family || family,
        owners: [...new Set([...old.owners, ...owners])],
        familyType: familyType(a.app_type),
        acquired: date(a.rt_time_acquired) || old.acquired,
      });
    }
    return [...m.values()];
  }
  function parseItem(x) {
    if (!x || Number(x.success) !== 1 || x.unvailable_for_country_restriction) return null;
    const raw = x.supported_languages;
    let langs = null;
    if (
      Array.isArray(raw) &&
      raw.length &&
      raw.every((l) => Number.isInteger(l.elanguage) && l.elanguage >= 0) &&
      raw.some((l) => l.supported || l.full_audio || l.subtitles)
    )
      langs = raw.map((l) => ({
        id: l.elanguage,
        interface: !!l.supported,
        audio: !!l.full_audio,
        subtitles: !!l.subtitles,
      }));
    const review = x.reviews?.summary_filtered || x.reviews?.summary_unfiltered;
    const cat = arr(x.categories?.supported_player_categoryids);
    return {
      name: x.name || '',
      type: Number.isInteger(x.type) ? x.type : 0,
      langs,
      rate: Number.isFinite(review?.percent_positive) ? review.percent_positive : null,
      reviews: Number.isFinite(review?.review_count) ? review.review_count : null,
      reviewLabel: review?.review_score_label || '',
      released: date(x.release?.steam_release_date || x.release?.original_release_date),
      windows: x.platforms ? !!x.platforms.windows : null,
      categories: x.categories ? cat : null,
      genres: arr(x.genres),
      tagids: arr(x.tagids).length ? x.tagids : arr(x.tags).map((t) => t.tagid),
      desc: x.basic_info?.short_description || '',
      image: asset(x.assets) || '',
      ts: Date.now(),
    };
  }
  function asset(a) {
    return a?.asset_url_format && a.header
      ? safe(a.asset_url_format.replace('${FILENAME}', a.header).replace('{FILENAME}', a.header))
      : '';
  }
  function hasLang(g, id) {
    return g.langs === null || !Array.isArray(g.langs)
      ? null
      : g.langs.some((l) => l.id === id && (l.interface || l.audio || l.subtitles || l.listed));
  }
  function cnState(g) {
    const s = hasLang(g, 6),
      t = hasLang(g, 7);
    return s === null || t === null ? 'unknown' : s && t ? 'both' : s ? 'simp' : t ? 'trad' : 'none';
  }
  function patchState(g, idx) {
    if (!idx) return 'unknown';
    return Number(idx.games?.[g.id]?.c || 0) > 0 ? 'has' : 'none';
  }
  function tagTokens(v) {
    return (String(v || '').match(/"[^"]+"|[^\s,，"]+/g) || [])
      .map((x) => x.replace(/^"|"$/g, '').trim().toLowerCase())
      .filter(Boolean);
  }
  function passes(g, f, idx, tagNames) {
    const cn = cnState(g),
      p = patchState(g, idx),
      status = displayProjectStatus(g.project?.status);
    const name = (g.name || '') + ' ' + (g.enName || '') + ' ' + g.id;
    return (
      (!f.q || name.toLowerCase().includes(f.q.toLowerCase())) &&
      (f.source === 'all' ||
        (f.source === 'own' && g.own) ||
        (f.source === 'family' && g.family) ||
        (f.source === 'shared' && g.family && !g.own) ||
        (f.source === 'both' && g.family && g.own)) &&
      (f.cn === 'all' || f.cn === cn || (f.cn === 'has' && ['simp', 'trad', 'both'].includes(cn))) &&
      (f.patch === 'all' || p === f.patch) &&
      (f.type === 'unknown' ? !isGame(g) : isGame(g) && (f.type === 'all' || g.type === Number(f.type))) &&
      (!f.reason || f.reason === 'all' || (g.failure?.reason || (!g.ts ? 'pending' : '')) === f.reason) &&
      (f.status === 'all' || status === displayProjectStatus(f.status)) &&
      (!f.rate || (g.rate != null && g.rate >= Number(f.rate))) &&
      (!f.reviews || (g.reviews != null && g.reviews >= Number(f.reviews))) &&
      (!f.from || (g.released && g.released >= f.from)) &&
      (!f.to || (g.released && g.released <= f.to)) &&
      (!f.tags ||
        tagTokens(f.tags).every((t) =>
          arr(g.tagids).some((i) => (tagNames[i] || String(i)).toLowerCase().includes(t)),
        )) &&
      (f.mode === 'all' ||
        (f.mode === 'single' && g.categories?.includes(2)) ||
        (f.mode === 'multi' && g.categories?.some((i) => [1, 9, 20, 24, 27, 36, 37, 38, 39].includes(i)))) &&
      (f.windows === 'all' || g.windows === (f.windows === 'yes')) &&
      arr(f.langs).every((i) => hasLang(g, Number(i)) === true)
    );
  }
  function validIndex(x) {
    return !!(
      x &&
      x.schema === 1 &&
      x.games &&
      typeof x.games === 'object' &&
      !Array.isArray(x.games) &&
      Object.keys(x.games).length > 0 &&
      Number(x.counts?.games) === Object.keys(x.games).length &&
      Object.entries(x.games).every(
        ([id, v]) => idOK(id) && Number.isInteger(v?.c) && v.c >= 0 && Number.isInteger(v?.r) && v.r >= 0,
      )
    );
  }
  function csvCell(x) {
    let s = String(x ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }
  const LOCAL_FORMAT = 'slf-local-2',
    PROJECT_FORMAT = 'slf-projects-2';
  const copy = (v) => JSON.parse(JSON.stringify(v));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const object = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const revNum = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : 0);
  function projectRecord(r) {
    if (!object(r) || !STORED_STATES.includes(r.status)) return null;
    const deleted = r.deleted === true;
    return {
      status: deleted ? '未处理' : r.status,
      note: deleted ? '' : String(r.note ?? ''),
      manual: deleted ? '' : String(r.manual ?? ''),
      repo: deleted ? '' : String(r.repo ?? ''),
      changed: Number.isFinite(Date.parse(r.changed)) ? new Date(r.changed).toISOString() : '',
      rev: revNum(r.rev),
      deleted,
    };
  }
  function cleanRecords(raw) {
    const out = {};
    if (object(raw))
      for (const [id, r] of Object.entries(raw)) {
        const p = projectRecord(r);
        if (idOK(id) && String(Number(id)) === id && p) out[id] = p;
      }
    return out;
  }
  function cleanSettings(raw, defaults) {
    const out = {};
    for (const [k, d] of Object.entries(defaults)) {
      const v = raw?.[k];
      out[k] = Array.isArray(d)
        ? Array.isArray(v)
          ? [...new Set(v.map(Number).filter((i) => Number.isInteger(i) && i >= 0 && i < LANG.length))]
          : copy(d)
        : typeof d === 'boolean'
          ? typeof v === 'boolean'
            ? v
            : d
          : typeof d === 'number'
            ? Number.isFinite(Number(v)) && v !== '' && v != null
              ? Number(v)
              : d
            : typeof v === 'string'
              ? v
              : d;
    }
    return out;
  }
  function cleanFilters(raw) {
    const out = cleanSettings(raw, DEF);
    if (out.status === '已发布') out.status = '已完成';
    if (out.community === 'published') out.community = 'completed';
    if (!['all', '0', '2', 'unknown'].includes(out.type)) out.type = 'all';
    if (![50, 100, 200].includes(out.size)) out.size = 100;
    if (
      ![
        'all',
        'none',
        'has',
        'planned',
        'translating',
        'testing',
        'completed',
        'published',
        'unknown',
        'stale',
      ].includes(out.community)
    )
      out.community = 'all';
    if (!['all', 'zh-CN', 'zh-TW'].includes(out.communityLang)) out.communityLang = 'all';
    return out;
  }
  function cleanPrefs(raw) {
    const out = cleanSettings(raw, PREF);
    if (![0, 200, 300, 500, 1000].includes(out.delay)) out.delay = PREF.delay;
    return out;
  }
  function cleanConflicts(raw) {
    const out = {};
    if (object(raw))
      for (const [id, values] of Object.entries(raw))
        if (idOK(id) && String(Number(id)) === id && Array.isArray(values)) {
          const a = [];
          for (const v of values) {
            const r = projectRecord(v);
            if (r && !a.some((x) => same(x, r))) a.push(r);
          }
          if (a.length) out[id] = a.slice(-20);
        }
    return out;
  }

  const HISTORY_SHA_K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  function historySHA256(value) {
    const bytes = new TextEncoder().encode(value),
      len = bytes.length,
      pad = new Uint8Array(Math.ceil((len + 9) / 64) * 64);
    pad.set(bytes);
    pad[len] = 128;
    const dv = new DataView(pad.buffer);
    dv.setUint32(pad.length - 8, Math.floor((len * 8) / 4294967296));
    dv.setUint32(pad.length - 4, (len * 8) >>> 0);
    const h = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
      ],
      w = new Uint32Array(64),
      rr = (v, n) => (v >>> n) | (v << (32 - n));
    for (let off = 0; off < pad.length; off += 64) {
      for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
      for (let i = 16; i < 64; i++) {
        const x = w[i - 15],
          y = w[i - 2];
        w[i] =
          (w[i - 16] +
            (rr(x, 7) ^ rr(x, 18) ^ (x >>> 3)) +
            w[i - 7] +
            (rr(y, 17) ^ rr(y, 19) ^ (y >>> 10))) >>>
          0;
      }
      let [a, b, c, d, e, f, g, z] = h;
      for (let i = 0; i < 64; i++) {
        const t1 =
            (z + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & f) ^ (~e & g)) + HISTORY_SHA_K[i] + w[i]) >>> 0,
          t2 = ((rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
        z = g;
        g = f;
        f = e;
        e = (d + t1) >>> 0;
        d = c;
        c = b;
        b = a;
        a = (t1 + t2) >>> 0;
      }
      [a, b, c, d, e, f, g, z].forEach((v, i) => (h[i] = (h[i] + v) >>> 0));
    }
    return h.map((v) => v.toString(16).padStart(8, '0')).join('');
  }
  function conflictIdentity(id, value) {
    const r = projectRecord(value);
    return r ? historySHA256(JSON.stringify([String(id), r])) : null;
  }
  function cleanDismissed(raw) {
    const out = {};
    if (object(raw))
      for (const [id, values] of Object.entries(raw))
        if (idOK(id) && String(Number(id)) === id && Array.isArray(values)) {
          const a = [
            ...new Set(values.filter((x) => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x))),
          ].sort();
          if (a.length) out[id] = a;
        }
    return out;
  }
  function mergeDismissed(a, b) {
    const out = cleanDismissed(a);
    for (const [id, vs] of Object.entries(cleanDismissed(b)))
      out[id] = [...new Set([...(out[id] || []), ...vs])].sort();
    return out;
  }
  function filterDismissed(conflicts, dismissed) {
    const out = cleanConflicts(conflicts);
    for (const [id, vs] of Object.entries(out)) {
      if (!dismissed?.[id]?.length) continue;
      const gone = new Set(dismissed[id]);
      const keep = vs.filter((r) => !gone.has(conflictIdentity(id, r)));
      if (keep.length) out[id] = keep;
      else delete out[id];
    }
    return out;
  }
  function dismissVersions(existing, entries) {
    const out = cleanDismissed(existing);
    for (const { id, r } of entries) {
      if (!idOK(id) || String(Number(id)) !== String(id)) continue;
      const key = conflictIdentity(id, r);
      if (key) out[id] = [...new Set([...(out[id] || []), key])].sort();
    }
    return out;
  }
  function pruneDismissed(p) {
    p.dismissedConflicts = cleanDismissed(p.dismissedConflicts);
    p.conflicts = filterDismissed(p.conflicts, p.dismissedConflicts);
    return p;
  }

  function blankProtected(me) {
    return {
      format: LOCAL_FORMAT,
      account: me,
      records: {},
      filters: cleanFilters(),
      prefs: cleanPrefs(),
      settingsRev: 0,
      conflicts: {},
      dismissedConflicts: {},
    };
  }
  function protectedSnapshot(raw, me) {
    if (!object(raw) || raw.format !== LOCAL_FORMAT || raw.account !== me || !object(raw.records))
      return null;
    return {
      format: LOCAL_FORMAT,
      account: me,
      records: cleanRecords(raw.records),
      filters: cleanFilters(raw.filters),
      prefs: cleanPrefs(raw.prefs),
      settingsRev: revNum(raw.settingsRev),
      conflicts: filterDismissed(raw.conflicts, cleanDismissed(raw.dismissedConflicts)),
      dismissedConflicts: cleanDismissed(raw.dismissedConflicts),
    };
  }
  function legacyProtected(cached, me) {
    const p = blankProtected(me);
    p.records = cleanRecords(cached?.records);
    for (const g of arr(cached?.games)) {
      if (!idOK(g.id) || p.records[g.id]) continue;
      const r = projectRecord(g.project);
      if (r && (r.status !== '未处理' || r.note || r.manual || r.repo || r.changed || r.deleted))
        p.records[g.id] = r;
    }
    p.filters = cleanFilters(cached?.filters);
    p.prefs = cleanPrefs(cached?.prefs);
    p.dismissedConflicts = cleanDismissed(cached?.dismissedConflicts);
    p.conflicts = filterDismissed(cached?.conflicts, p.dismissedConflicts);
    return p;
  }
  function addConflict(target, id, value) {
    const r = projectRecord(value);
    if (!r) return;
    const a = target[id] || [];
    if (!a.some((x) => same(x, r))) a.push(r);
    target[id] = a.slice(-20);
  }
  function recordOrder(a, b) {
    return revNum(a.rev) - revNum(b.rev) || (Date.parse(a.changed) || 0) - (Date.parse(b.changed) || 0);
  }
  function mergeProtected(a, b) {
    if (!a) return b ? pruneDismissed(copy(b)) : null;
    if (!b) return pruneDismissed(copy(a));
    if (a.account !== b.account) throw Error('账号不匹配');
    const out = copy(a);
    out.dismissedConflicts = mergeDismissed(a.dismissedConflicts, b.dismissedConflicts);
    out.conflicts = filterDismissed(out.conflicts, out.dismissedConflicts);
    for (const [id, variants] of Object.entries(filterDismissed(b.conflicts, out.dismissedConflicts)))
      for (const v of variants) addConflict(out.conflicts, id, v);
    for (const [id, r] of Object.entries(b.records)) {
      const old = out.records[id];
      if (!old) {
        out.records[id] = copy(r);
        continue;
      }
      if (same(old, r)) continue;
      const order = recordOrder(r, old);
      if (order === 0) {
        const winner = JSON.stringify(r) > JSON.stringify(old) ? r : old;
        addConflict(out.conflicts, id, winner === r ? old : r);
        out.records[id] = copy(winner);
      } else if (order > 0) out.records[id] = copy(r);
    }
    if (b.settingsRev > a.settingsRev) {
      out.filters = copy(b.filters);
      out.prefs = copy(b.prefs);
      out.settingsRev = b.settingsRev;
    }
    return pruneDismissed(out);
  }
  function applyProtectedChanges(latest, base, draft, nowISO = new Date().toISOString()) {
    const out = copy(latest);
    out.dismissedConflicts = mergeDismissed(latest.dismissedConflicts, draft.dismissedConflicts);
    out.conflicts = filterDismissed(out.conflicts, out.dismissedConflicts);
    for (const [id, variants] of Object.entries(filterDismissed(draft.conflicts, out.dismissedConflicts)))
      for (const v of variants) addConflict(out.conflicts, id, v);
    for (const [id, r] of Object.entries(draft.records)) {
      if (same(r, base.records[id])) continue;
      const old = out.records[id];
      if (old && same(old, r)) continue;
      if (old && !same(old, base.records[id])) addConflict(out.conflicts, id, old);
      out.records[id] = {
        ...r,
        rev: Math.max(revNum(old?.rev), revNum(r.rev), revNum(base.records[id]?.rev)) + 1,
        changed: nowISO,
      };
    }
    let settingsChanged = false;
    for (const group of ['filters', 'prefs'])
      for (const k of Object.keys(draft[group]))
        if (!same(draft[group][k], base[group][k])) {
          if (!same(out[group][k], draft[group][k])) {
            out[group][k] = copy(draft[group][k]);
            settingsChanged = true;
          }
        }
    if (settingsChanged) out.settingsRev = Math.max(latest.settingsRev, base.settingsRev) + 1;
    return pruneDismissed(out);
  }
  function importProjectRecords(current, incoming, conflicts) {
    const out = copy(current);
    for (const [id, r] of Object.entries(cleanRecords(incoming))) {
      const old = out[id];
      if (!old) {
        out[id] = r;
        continue;
      }
      if (same(old, r)) continue;
      const order = recordOrder(r, old);
      if (
        order > 0 &&
        (Date.parse(r.changed) || 0) >= (Date.parse(old.changed) || 0) &&
        !(old.deleted && !r.deleted && r.rev <= old.rev)
      ) {
        addConflict(conflicts, id, old);
        out[id] = r;
      } else addConflict(conflicts, id, r);
    }
    return out;
  }
  function projectForDisplay(r) {
    return r && !r.deleted ? r : { status: '未处理' };
  }
  function projectBackup(me, p) {
    return {
      format: PROJECT_FORMAT,
      account: me,
      exported_at: new Date().toISOString(),
      records: copy(p.records),
      conflicts: filterDismissed(p.conflicts, p.dismissedConflicts),
      dismissedConflicts: cleanDismissed(p.dismissedConflicts),
    };
  }
  function validateProjectImport(j, me) {
    if (
      !me ||
      !object(j) ||
      j.account !== me ||
      !['slf-1', PROJECT_FORMAT].includes(j.format) ||
      !object(j.records)
    )
      throw Error('备份格式或 Steam 账号不匹配');
    if (j.format === 'slf-1' && !Array.isArray(j.games)) throw Error('完整备份格式不正确');
    for (const [id, r] of Object.entries(j.records))
      if (!idOK(id) || String(Number(id)) !== id || !projectRecord(r)) throw Error('无效项目记录：' + id);
    return j;
  }

  // Node-only test entry; no browser APIs required.

  let db,
    account = '',
    excluded = {},
    migration = 0,
    rateUntil = 0,
    tagsAt = 0,
    sourceStatus = {},
    games = [],
    records = {},
    idx = null,
    idxMeta = null,
    tagNames = {},
    filters = { ...DEF },
    prefs = { ...PREF },
    root,
    sh,
    page = 0,
    busy = false,
    patchBusy = false,
    paused = false,
    stop = false,
    opened = false,
    refreshTimer,
    hoverTimer,
    hideTimer,
    slideTimer,
    hoverSeq = 0,
    hoverId = 0,
    selected = new Set(),
    report = '',
    errors = [],
    lastSync = '',
    lastCheck = '',
    notice = '',
    syncComplete = false;
  const detailCache = new Map(),
    mediaCache = new Map();
  let storageBase = null,
    storageConflicts = {},
    storageDismissed = {},
    storageQueue = Promise.resolve(),
    storageListener = null,
    storageMessage = '未登录',
    storageReady = false;
  function request(url, { auth = false, timeout = 25000, index = false, valid } = {}) {
    const steam = isSteamAPI(url);
    const run = () =>
      new Promise((resolve, reject) =>
        GM_xmlhttpRequest({
          method: 'GET',
          url,
          ...(index ? { headers: { Accept: 'application/json' } } : { anonymous: !auth }),
          timeout: index ? 6000 : timeout,
          onload: (r) => {
            try {
              if (steam) {
                const after = String(r.responseHeaders || '').match(/^retry-after:\s*([^\r\n]+)/im)?.[1];
                checkSteamResponse(
                  r.status,
                  null,
                  /^\s*</.test(r.responseText || '') ? r.responseText : '',
                  after,
                );
              }
              if (r.status >= 200 && r.status < 300) {
                try {
                  resolve(JSON.parse(r.responseText));
                } catch {
                  reject(Error('非 JSON 响应'));
                }
              } else reject(Error('HTTP ' + r.status));
            } catch (e) {
              reject(e);
            }
          },
          onerror: () => reject(Error('网络错误')),
          ontimeout: () => reject(Error('请求超时')),
          onabort: () => reject(Error('请求取消')),
        }),
      );
    return steam ? steamGuard(run, valid) : run();
  }
  async function indexRequest(url) {
    try {
      return await request(url, { index: true });
    } catch (e) {
      if (new URL(url).hostname !== 'lanlanlz.github.io' || !['网络错误', '请求超时'].includes(e.message))
        throw e;
      const ctrl = new AbortController(),
        timer = setTimeout(() => ctrl.abort(), 6000);
      try {
        const r = await fetch(url, {
          credentials: 'omit',
          mode: 'cors',
          cache: 'no-cache',
          signal: ctrl.signal,
          headers: { Accept: 'application/json' },
        });
        if (!r.ok) throw Error('HTTP ' + r.status);
        return await r.json();
      } catch (e2) {
        throw Error(e.message + '；浏览器直连亦失败：' + e2.message);
      } finally {
        clearTimeout(timer);
      }
    }
  }
  async function steamLocal(path) {
    return steamGuard(async () => {
      const r = await fetch(STORE + path, { credentials: 'same-origin', cache: 'no-store' });
      checkSteamResponse(r.status, null, '', r.headers.get('retry-after'));
      if (!r.ok) throw Error(path + ' HTTP ' + r.status);
      const text = await r.text();
      if (/^\s*</.test(text)) checkSteamResponse(r.status, null, text, r.headers.get('retry-after'));
      try {
        return JSON.parse(text);
      } catch {
        throw Error(
          path + ' 返回非 JSON' + (/^\s*</.test(text) ? '（HTML 页面，可能已退出登录或接口变更）' : ''),
        );
      }
    });
  }
  // Minimal protobuf wire codec, based on SteamTracking/Protobufs. SteamID64 remains BigInt/string.
  function vi(value) {
    let n = BigInt(value);
    if (n < 0n) n = BigInt.asUintN(64, n);
    const a = [];
    while (n > 127n) {
      a.push(Number(n & 127n) | 128);
      n >>= 7n;
    }
    a.push(Number(n));
    return a;
  }
  function pv(n, v) {
    return [...vi(n * 8), ...vi(v)];
  }
  function pf(n, v) {
    let x = BigInt(v);
    const a = vi(n * 8 + 1);
    for (let i = 0; i < 8; i++) {
      a.push(Number(x & 255n));
      x >>= 8n;
    }
    return a;
  }
  function pb(n, v) {
    const a = typeof v === 'string' ? new TextEncoder().encode(v) : v;
    return [...vi(n * 8 + 2), ...vi(a.length), ...a];
  }
  function fields(bytes) {
    const a = bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes);
    let i = 0;
    const f = new Map();
    function read() {
      let v = 0n;
      for (let k = 0; k < 10; k++) {
        if (i >= a.length) throw Error('Protobuf 截断');
        const b = a[i++];
        v |= BigInt(b & 127) << BigInt(k * 7);
        if (!(b & 128)) return v;
      }
      throw Error('Protobuf varint 无效');
    }
    while (i < a.length) {
      const t = Number(read()),
        n = t >>> 3,
        w = t & 7;
      let v;
      if (!n) throw Error('Protobuf 字段无效');
      if (w === 0) v = read();
      else if (w === 1 || w === 5) {
        const l = w === 1 ? 8 : 4;
        if (i + l > a.length) throw Error('Protobuf 定长字段截断');
        v = 0n;
        for (let j = 0; j < l; j++) v |= BigInt(a[i++]) << BigInt(j * 8);
      } else if (w === 2) {
        const l = Number(read());
        if (!Number.isSafeInteger(l) || l < 0 || i + l > a.length) throw Error('Protobuf 长度无效');
        v = a.subarray(i, i + l);
        i += l;
      } else throw Error('不支持的 Protobuf wire type ' + w);
      if (!f.has(n)) f.set(n, []);
      f.get(n).push({ w, v });
    }
    return f;
  }
  const first = (f, n) => f.get(n)?.[0];
  const num = (f, n, d = undefined) => {
    const a = first(f, n);
    return a && typeof a.v === 'bigint' ? Number(a.v) : d;
  };
  const str = (f, n, d = '') => {
    const a = first(f, n);
    return a?.w === 2 ? new TextDecoder().decode(a.v) : d;
  };
  const big = (f, n) => {
    const a = first(f, n);
    return a && typeof a.v === 'bigint' ? String(a.v) : '';
  };
  const nested = (f, n) => (first(f, n)?.w === 2 ? fields(first(f, n).v) : null);
  const messages = (f, n) => (f.get(n) || []).filter((a) => a.w === 2).map((a) => fields(a.v));
  function nums(f, n, fixed = false) {
    const out = [];
    for (const a of f.get(n) || []) {
      if (typeof a.v === 'bigint') {
        out.push(a.v);
        continue;
      }
      if (a.w !== 2) continue;
      let i = 0;
      while (i < a.v.length) {
        let v = 0n;
        if (fixed) {
          if (i + 8 > a.v.length) throw Error('packed fixed64 截断');
          for (let j = 0; j < 8; j++) v |= BigInt(a.v[i++]) << BigInt(8 * j);
        } else {
          let k = 0;
          for (;;) {
            if (i >= a.v.length || k >= 10) throw Error('packed varint 截断');
            const b = a.v[i++];
            v |= BigInt(b & 127) << BigInt(k++ * 7);
            if (!(b & 128)) break;
          }
        }
        out.push(v);
      }
    }
    return out;
  }
  function decodeFamily(f) {
    return { family_groupid: big(f, 1), is_not_member_of_any_group: num(f, 2, 0) === 1 };
  }
  function decodeShared(f) {
    return {
      apps: messages(f, 1).map((a) => ({
        appid: num(a, 1),
        owner_steamids: nums(a, 2, true).map(String),
        name: str(a, 6),
        exclude_reason: num(a, 10, 0),
        rt_time_acquired: num(a, 11, 0),
        app_type: num(a, 14, 1),
      })),
      owner_steamid: big(f, 2),
    };
  }
  function decodeOwned(f) {
    return {
      count: num(f, 1),
      games: messages(f, 2).map((a) => ({
        appid: num(a, 1),
        name: str(a, 2),
        family_shared: num(a, 21, 0) === 1,
      })),
    };
  }
  function decodeStore(f) {
    const obj = (a, n, fn) => {
      const b = nested(a, n);
      return b ? fn(b) : undefined;
    };
    const summary = (a) => ({
      review_count: num(a, 1),
      percent_positive: num(a, 2),
      review_score_label: str(a, 4),
    });
    return {
      store_items: messages(f, 1).map((a) => ({
        id: num(a, 2),
        appid: num(a, 9),
        success: num(a, 3),
        type: num(a, 10, 0),
        unvailable_for_country_restriction: !!num(a, 5, 0),
        name: str(a, 6),
        tagids: nums(a, 21).map(Number),
        tags: messages(a, 25).map((t) => ({ tagid: num(t, 1) })),
        categories: obj(a, 22, (b) => ({ supported_player_categoryids: nums(b, 2).map(Number) })),
        reviews: obj(a, 23, (b) => ({
          summary_filtered: obj(b, 1, summary),
          summary_unfiltered: obj(b, 2, summary),
        })),
        basic_info: obj(a, 24, (b) => ({ short_description: str(b, 1) })),
        assets: obj(a, 30, (b) => ({ asset_url_format: str(b, 1), header: str(b, 4) })),
        release: obj(a, 31, (b) => ({ steam_release_date: num(b, 1), original_release_date: num(b, 2) })),
        platforms: obj(a, 32, (b) => ({ windows: !!num(b, 1, 0) })),
        genres: (() => {
          const d = nested(a, 75),
            l = d && nested(d, 22);
          return l ? nums(l, 7).map(Number) : [];
        })(),
        supported_languages: messages(a, 52).map((b) => ({
          elanguage: num(b, 1, -1),
          supported: !!num(b, 2, 0),
          full_audio: !!num(b, 3, 0),
          subtitles: !!num(b, 4, 0),
        })),
      })),
    };
  }
  async function um(method, bytes, decode) {
    return steamGuard(async () => {
      let r;
      const path = 'um/' + method + '/';
      try {
        r = await fetch(
          STORE +
            path +
            '?' +
            new URLSearchParams({ input_protobuf_encoded: btoa(String.fromCharCode(...bytes)) }),
          { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/octet-stream' } },
        );
      } catch {
        throw Error(method + ' 网络请求失败');
      }
      const result = r.headers.get('x-eresult');
      checkSteamResponse(r.status, result, '', r.headers.get('retry-after'));
      if (!r.ok || (result && result !== '1')) {
        const msg = r.headers.get('x-error_message') || '';
        throw Error(
          method +
            ' HTTP ' +
            r.status +
            (result ? ' / EResult ' + result : '') +
            (msg
              ? '：' + msg.slice(0, 300)
              : result === '8'
                ? '（参数无效；可能缺少必要上下文）'
                : result === '21'
                  ? '（未登录）'
                  : ''),
        );
      }
      const data = new Uint8Array(await r.arrayBuffer());
      const ct = r.headers.get('content-type') || '';
      if (/html|json/i.test(ct) || data[0] === 60) {
        checkSteamResponse(r.status, result, new TextDecoder().decode(data), r.headers.get('retry-after'));
        throw Error(method + ' 返回非 Protobuf（' + (ct || 'HTML') + '）');
      }
      try {
        return decode(fields(data));
      } catch (e) {
        throw Error(method + ' 解码失败：' + e.message);
      }
    });
  }
  function currentSteamID() {
    const w = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
    const cfg = document.getElementById('application_config');
    const candidates = [w.g_steamID, w.g_steamID64];
    for (const k of ['data-userinfo', 'data-store_user_config']) {
      try {
        const x = JSON.parse(cfg?.getAttribute(k) || '{}');
        candidates.push(x.steamid, x.steam_id, x.steamid64);
      } catch {}
    }
    for (const x of candidates) if (typeof x === 'string' && /^7656\d{13}$/.test(x)) return x;
    const a = Number(w.g_AccountID);
    if (Number.isInteger(a) && a > 0 && a <= 4294967295) return String(76561197960265728n + BigInt(a));
    return '';
  }
  async function session() {
    const me = currentSteamID();
    if (!me) throw Error('未能识别当前 Steam 登录账户，请登录商店并刷新家庭管理页面');
    return { me };
  }
  async function ownGames(me) {
    try {
      const d = await steamLocal('dynamicstore/userdata/');
      if (!Array.isArray(d.rgOwnedApps)) throw Error('个人库格式异常');
      return d.rgOwnedApps;
    } catch (e) {
      if (rateError(e.message) || stop) throw e;
      log('个人库 userdata：' + e.message + '；尝试新版 Player/GetOwnedGames');
      const d = await um(
        'Player/GetOwnedGames',
        [...pv(1, me), ...pv(2, 1), ...pv(5, 1), ...pv(6, 0), ...pb(7, 'english')],
        decodeOwned,
      );
      if (d.count == null || d.count !== d.games.length) throw Error('Player/GetOwnedGames 数量不完整');
      return d.games.filter((x) => !x.family_shared).map((x) => x.appid);
    }
  }
  async function familyGames(me) {
    const fam = await um('FamilyGroups/GetFamilyGroupForUser', [...pv(1, me), ...pv(2, 1)], decodeFamily);
    if (fam.is_not_member_of_any_group) return [];
    if (!fam.family_groupid || fam.family_groupid === '0') throw Error('未确认家庭成员状态');
    const data = await um(
      'FamilyGroups/GetSharedLibraryApps',
      [
        ...pf(1, fam.family_groupid),
        ...pv(2, 1),
        ...pv(3, 0),
        ...pb(5, 'english'),
        ...pv(7, 1),
        ...pf(8, me),
      ],
      decodeShared,
    );
    if (!data.apps.length && !data.owner_steamid) throw Error('家庭库返回空数据，无法确认完整性');
    if (data.apps.some((a) => !idOK(a.appid) || !a.owner_steamids.length))
      throw Error('家庭库返回不完整的游戏归属');
    return data.apps;
  }

  /* Private GitHub backup: no community backend, no Steam cookies, no full library. */
  const CLOUD_FORMAT = 'slf-cloud-1',
    CLOUD_MAX = 750000;
  function cloudCanonical(v) {
    if (v === undefined) return 'undefined';
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map(cloudCanonical).join(',') + ']';
    return (
      '{' +
      Object.keys(v)
        .sort()
        .map((k) => JSON.stringify(k) + ':' + cloudCanonical(v[k]))
        .join(',') +
      '}'
    );
  }
  const cloudEqual = (a, b) => cloudCanonical(a) === cloudCanonical(b);
  function cloudRepoName(v) {
    const name = String(v || '').trim();
    if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9_.-]{1,100}$/.test(name) || /\/\.{1,2}$/.test(name))
      throw Error('仓库格式应为 用户名/仓库名');
    return name;
  }
  function cloudToken(v) {
    const t = String(v || '').trim();
    if (!/^github_pat_[A-Za-z0-9_]{20,250}$/.test(t))
      throw Error('仅支持 Fine-grained personal access token');
    return t;
  }
  function cloudVerifyRepo(r, c) {
    if (
      !r ||
      r.private !== true ||
      r.visibility !== 'private' ||
      r.owner?.type !== 'User' ||
      r.archived ||
      r.disabled ||
      !Number.isSafeInteger(r.id) ||
      !r.default_branch ||
      String(r.full_name).toLowerCase() !== c.repo.toLowerCase()
    )
      throw Error('必须使用本人名下的独立私有仓库，仓库不可归档或公开');
    if (
      (c.id && c.id !== r.id) ||
      (c.ownerId && c.ownerId !== r.owner.id) ||
      (c.branch && c.branch !== r.default_branch)
    )
      throw Error('仓库身份或默认分支发生变化，请重新配置');
    if (r.permissions?.push === false) throw Error('当前账号没有仓库写入权限');
    return { ...c, repo: r.full_name, id: r.id, ownerId: r.owner.id, branch: r.default_branch };
  }
  function cloudMerge(local, remote, base) {
    if (!remote) return { snapshot: pruneDismissed(copy(local)), conflictCount: 0, settingsConflict: false };
    if (local.account !== remote.account || (base && base.account !== local.account))
      throw Error('备份账号不匹配');
    const out = copy(local);
    out.dismissedConflicts = mergeDismissed(
      mergeDismissed(local.dismissedConflicts, remote.dismissedConflicts),
      base?.dismissedConflicts,
    );
    out.conflicts = filterDismissed(out.conflicts, out.dismissedConflicts);
    let conflictCount = 0,
      settingsConflict = false;
    for (const [id, vs] of Object.entries(filterDismissed(remote.conflicts, out.dismissedConflicts)))
      for (const v of vs) addConflict(out.conflicts, id, v);
    for (const [id, r] of Object.entries(remote.records)) {
      const l = local.records[id],
        b = base?.records[id];
      if (!l) {
        out.records[id] = copy(r);
        continue;
      }
      if (cloudEqual(l, r)) continue;
      if (base && cloudEqual(l, b) && !(l.deleted && !r.deleted && r.rev <= l.rev)) {
        out.records[id] = copy(r);
        continue;
      }
      if (base && cloudEqual(r, b) && !(r.deleted && !l.deleted && l.rev <= r.rev)) continue;
      const lval = { ...l, rev: 0, changed: '' },
        rval = { ...r, rev: 0, changed: '' };
      if (cloudEqual(lval, rval)) {
        out.records[id] = copy(recordOrder(l, r) >= 0 ? l : r);
        continue;
      }
      // With no shared baseline, never silently resurrect a tombstone.
      const winner =
        l.deleted !== r.deleted
          ? l.deleted
            ? l
            : r
          : recordOrder(l, r) > 0
            ? l
            : recordOrder(l, r) < 0
              ? r
              : cloudCanonical(l) > cloudCanonical(r)
                ? l
                : r;
      const loser = winner === l ? r : l;
      addConflict(out.conflicts, id, loser);
      out.records[id] = {
        ...winner,
        rev: winner.rev <= loser.rev ? Math.max(winner.rev, loser.rev) + 1 : winner.rev,
      };
      conflictCount++;
    }
    for (const group of ['prefs'])
      for (const k of Object.keys(out[group])) {
        const l = local[group][k],
          r = remote[group][k],
          b = base?.[group]?.[k];
        if (cloudEqual(l, r)) continue;
        if ((base && cloudEqual(l, b)) || (!base && remote.settingsRev > local.settingsRev))
          out[group][k] = copy(r);
        else if ((base && !cloudEqual(r, b)) || (!base && local.settingsRev === remote.settingsRev))
          settingsConflict = true;
      }
    out.settingsRev = Math.max(local.settingsRev, remote.settingsRev);
    const settings = (x) => x.prefs;
    if (
      (local.settingsRev === out.settingsRev && !cloudEqual(settings(out), settings(local))) ||
      (remote.settingsRev === out.settingsRev && !cloudEqual(settings(out), settings(remote)))
    )
      out.settingsRev++;
    return { snapshot: pruneDismissed(out), conflictCount, settingsConflict };
  }
  function cloudPayload(p, scope) {
    return {
      format: CLOUD_FORMAT,
      scope,
      records: cleanRecords(p.records),
      conflicts: filterDismissed(p.conflicts, p.dismissedConflicts),
      dismissedConflicts: cleanDismissed(p.dismissedConflicts),
      filters: Object.fromEntries(
        Object.entries(cleanFilters(null)).filter(([k]) => k !== 'community' && k !== 'communityLang'),
      ),
      prefs: cleanPrefs(p.prefs),
      settingsRev: revNum(p.settingsRev),
    };
  }
  function cloudUnpack(j, me, scope) {
    if (
      !object(j) ||
      j.format !== CLOUD_FORMAT ||
      j.scope !== scope ||
      !object(j.records) ||
      !object(j.conflicts) ||
      !object(j.filters) ||
      !object(j.prefs)
    )
      throw Error('云端备份格式或账号标识不匹配，已停止');
    for (const [id, r] of Object.entries(j.records))
      if (!idOK(id) || String(Number(id)) !== id || !projectRecord(r))
        throw Error('云端备份存在无效项目，已停止');
    return protectedSnapshot(
      {
        format: LOCAL_FORMAT,
        account: me,
        records: j.records,
        conflicts: j.conflicts,
        dismissedConflicts: j.dismissedConflicts,
        filters: j.filters,
        prefs: j.prefs,
        settingsRev: j.settingsRev,
      },
      me,
    );
  }
  function cloudB64(bytes) {
    let a = '';
    for (let i = 0; i < bytes.length; i += 8192) a += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(a);
  }
  function cloudBytes(b64) {
    if (typeof b64 !== 'string' || b64.length > 2 * CLOUD_MAX || !/^[A-Za-z0-9+/=\s]*$/.test(b64))
      throw Error('云端文件编码无效或过大');
    return Uint8Array.from(atob(b64.replace(/\s/g, '')), (c) => c.charCodeAt(0));
  }
  async function cloudScope(me, id) {
    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode('slf-cloud-1:' + id + ':' + me),
    );
    return Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, '0')).join('');
  }
  async function cloudEncode(payload) {
    const bytes = new TextEncoder().encode(JSON.stringify(payload, null, 2));
    if (bytes.length > CLOUD_MAX) throw Error('备份超过 750 KB 安全上限，请先导出 JSON');
    return cloudB64(bytes);
  }
  async function cloudDecode(content, me, scope) {
    let j;
    try {
      j = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(cloudBytes(content)));
    } catch {
      throw Error('无法验证云端备份；未覆盖原文件');
    }
    if (j?.format === CLOUD_FORMAT + '-encrypted')
      throw Error('检测到旧测试版加密备份；新版不读取或覆盖，请使用旧测试版导出 JSON 或另建私有仓库');
    return cloudUnpack(j, me, scope);
  }

  /* V1.0.9 community identity only. Public deployment configuration; no administrator credentials. */
  const COMMUNITY_URL = 'https://kiwzqsxlcfjucrygmooc.supabase.co',
    COMMUNITY_KEY = 'sb_publishable_k6LWm66cOfDMeTI-A7jazA_VaHUkQqD';
  const COMMUNITY_CALLBACK =
    'https://newbility.github.io/Steam_Library_Localization_Finder/auth/callback.html';
  const COMMUNITY_PENDING = 'slf-community-pending-v1',
    COMMUNITY_RESULT = 'slf-community-result-v1';
  const COMMUNITY_TTL = 10 * 60 * 1000;
  function communityConfig(url = COMMUNITY_URL, key = COMMUNITY_KEY) {
    if (
      typeof url !== 'string' ||
      typeof key !== 'string' ||
      !/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url) ||
      !/^sb_publishable_[A-Za-z0-9_-]{15,150}$/.test(key)
    )
      return null;
    return { url, key };
  }
  function communityB64(bytes) {
    return cloudB64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  async function communityPKCE() {
    const verifier = communityB64(crypto.getRandomValues(new Uint8Array(48))),
      challenge = communityB64(
        new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))),
      );
    return { verifier, challenge };
  }
  function communityAuthorize(c, challenge) {
    if (!communityConfig(c.url, c.key) || !/^[A-Za-z0-9_-]{43}$/.test(challenge))
      throw Error('社区认证配置无效');
    const u = new URL(c.url + '/auth/v1/authorize');
    u.search = new URLSearchParams({
      provider: 'github',
      redirect_to: COMMUNITY_CALLBACK,
      code_challenge: challenge,
      code_challenge_method: 's256',
    }).toString();
    return u.href;
  }
  function communityCallbackCode(href) {
    const u = new URL(href),
      expected = new URL(COMMUNITY_CALLBACK);
    if (
      u.origin !== expected.origin ||
      u.pathname !== expected.pathname ||
      u.hash ||
      u.searchParams.has('error') ||
      u.searchParams.has('error_code') ||
      u.searchParams.getAll('code').length !== 1
    )
      return '';
    const code = u.searchParams.get('code');
    return /^[A-Za-z0-9_-]{10,200}$/.test(code) ? code : '';
  }
  function communitySession(raw, now = Date.now()) {
    if (
      !raw ||
      typeof raw.access_token !== 'string' ||
      !/^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(raw.access_token) ||
      raw.access_token.length > 16000 ||
      typeof raw.refresh_token !== 'string' ||
      !/^[A-Za-z0-9_-]{10,512}$/.test(raw.refresh_token)
    )
      throw Error('社区登录响应无效');
    const exp =
      Number(raw.expires_at) > 0 ? Number(raw.expires_at) * 1000 : now + Number(raw.expires_in) * 1000;
    if (!Number.isFinite(exp) || exp <= now || exp > now + DAY * 7) throw Error('社区会话到期时间无效');
    const uid = raw.user?.id || raw.uid;
    if (
      typeof uid !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uid)
    )
      throw Error('社区账号标识无效');
    return { access_token: raw.access_token, refresh_token: raw.refresh_token, expires_at: exp / 1000, uid };
  }
  function communityUser(raw, uid) {
    if (
      !raw ||
      raw.id !== uid ||
      raw.is_anonymous === true ||
      !Array.isArray(raw.identities) ||
      !raw.identities.some((x) => x.provider === 'github')
    )
      throw Error('仅支持已验证的 GitHub 社区账号');
    return { id: uid };
  }
  function communityValidPending(p, now = Date.now()) {
    return (
      !!p &&
      typeof p.me === 'string' &&
      /^7656\d{13}$/.test(p.me) &&
      /^[A-Za-z0-9_-]{32}$/.test(p.id || '') &&
      /^[A-Za-z0-9_-]{64}$/.test(p.verifier || '') &&
      Number.isFinite(p.created) &&
      now >= p.created &&
      now - p.created < COMMUNITY_TTL
    );
  }
  function communityRoute(path, method) {
    return (
      (method === 'POST' &&
        [
          '/auth/v1/token?grant_type=pkce',
          '/auth/v1/token?grant_type=refresh_token',
          '/auth/v1/logout?scope=local',
          '/rest/v1/rpc/slf_community_me',
          '/rest/v1/rpc/slf_community_index',
          '/rest/v1/rpc/slf_catalog_page',
          '/rest/v1/rpc/slf_catalog_details',
          '/rest/v1/rpc/slf_link_rules',
          '/rest/v1/rpc/slf_catalog_link_details',
          '/rest/v1/rpc/slf_catalog_open_link',
          '/rest/v1/rpc/slf_catalog_open_link_v2',
          '/rest/v1/rpc/slf_catalog_release_page_v2',
          '/rest/v1/rpc/slf_catalog_link_details_v2',
          '/rest/v1/rpc/slf_catalog_link_details_v3',
          '/rest/v1/rpc/slf_report_submit',
          '/rest/v1/rpc/slf_my_governance',
          '/rest/v1/rpc/slf_my_notice_summary',
          '/rest/v1/rpc/slf_my_notice_read',
          '/rest/v1/rpc/slf_my_appeal',
          '/rest/v1/rpc/slf_link_classify_v2',
          '/rest/v1/rpc/slf_sharing_state',
          '/rest/v1/rpc/slf_sharing_apply',
          '/rest/v1/rpc/slf_sharing_apply_v2',
          '/rest/v1/rpc/slf_progress_confirm',
          '/rest/v1/rpc/slf_sharing_auto',
          '/rest/v1/rpc/slf_sharing_revoke',
        ].includes(path)) ||
      (method === 'GET' && path === '/auth/v1/user')
    );
  }

  const SHARE_STATES = {
    '待汉化': 'planned',
    '汉化中': 'translating',
    '待测试': 'testing',
    '已完成': 'completed',
    '已发布': 'published',
  };
  const SHARE_LABELS = {
    ...Object.fromEntries(Object.entries(SHARE_STATES).map(([k, v]) => [v, k])),
    published: '已完成',
  };
  function mergedShareStatuses(original, selected, touched) {
    const out = selected.filter((v) => v !== 'completed' && v !== 'published');
    if (!touched) {
      for (const v of ['completed', 'published']) if (original.includes(v)) out.push(v);
    } else if (selected.includes('completed')) out.push('completed', 'published');
    return out;
  }
  function sharingEntry(id, language, status, choice, link = '') {
    const a = Number(id);
    if (
      !Number.isSafeInteger(a) ||
      a < 1 ||
      a > 4294967295 ||
      !['zh-CN', 'zh-TW'].includes(language) ||
      !['inherit', 'share', 'never'].includes(choice)
    )
      throw Error('共享项目参数无效');
    const st = choice === 'never' ? null : SHARE_STATES[status] || null;
    if (choice === 'share' && !st) throw Error('请选择可公开的汉化状态');
    if (link) {
      const u = new URL(link);
      if (
        u.protocol !== 'https:' ||
        u.username ||
        u.password ||
        (u.port && u.port !== '443') ||
        link.length > 500 ||
        /[\s<>]/.test(link)
      )
        throw Error('公开链接须为有效 HTTPS 地址');
    }
    return {
      appid: a,
      language,
      status: st,
      choice,
      release_url: st && choice !== 'never' ? link || null : null,
    };
  }
  function sharingPreview(local, remote, settings, language) {
    const result = [];
    const existing = new Map(
      remote.projects.filter((p) => p.language === language).map((p) => [String(p.appid), p]),
    );
    const modern = Object.hasOwn(settings, 'link_policy'),
      policy = linkPolicyOf(settings);
    for (const [id, r] of Object.entries(local)) {
      const old = existing.get(id),
        choice = old?.choice || 'inherit';
      if (choice === 'never' || old?.progress_state === 'suspended') continue;
      if (
        settings.mode !== 'auto' &&
        !(
          modern &&
          settings.mode === 'manual' &&
          old?.visible &&
          choice === 'share' &&
          effectiveLinkChoice(old) === 'inherit'
        )
      )
        continue;
      if (choice === 'share' && (!modern || !old?.visible)) continue;
      if (
        r.deleted ||
        !SHARE_STATES[r.status] ||
        (choice === 'inherit' && !settings.statuses.includes(SHARE_STATES[r.status]))
      ) {
        if (old?.visible && choice === 'inherit') {
          const e = sharingEntry(id, language, '未处理', 'inherit');
          if (modern) e.link_choice = effectiveLinkChoice(old);
          result.push(e);
        }
        continue;
      }
      const lc = effectiveLinkChoice(old),
        link =
          modern && lc === 'inherit'
            ? policy === 'own'
              ? normalizedOwnLink(r.repo)
              : ''
            : old?.visible
              ? old.release_url || ''
              : '';
      const e = sharingEntry(id, language, r.status, choice, link);
      if (modern) e.link_choice = lc;
      result.push(e);
    }
    if (result.length > 200) throw Error('本次预览超过200条，请先减少自动共享状态，或分批手动登记');
    return result;
  }
  function sharingAutoEntries(state, ids, local, lang) {
    if (!state || state.mode === 'off') return [];
    const out = [],
      seen = new Set();
    for (const id of ids) {
      if (!idOK(id)) continue;
      const existing = state.projects.filter((p) => p.appid === Number(id));
      const langs = new Set(existing.map((p) => p.language));
      if (state.mode === 'auto' && ['zh-CN', 'zh-TW'].includes(lang)) langs.add(lang);
      for (const language of langs) {
        const p = existing.find((x) => x.language === language),
          r = local[id],
          st = r && !r.deleted ? SHARE_STATES[r.status] || null : null;
        const choice = p?.choice || 'inherit';
        if (choice === 'never' || p?.progress_state === 'suspended' || (choice === 'share' && !p?.visible))
          continue;
        if (choice === 'inherit' && (state.mode !== 'auto' || !state.statuses.includes(st)) && !p?.visible)
          continue;
        const canLink =
          linkPolicyOf(state) === 'own' &&
          effectiveLinkChoice(p) === 'inherit' &&
          st &&
          (choice === 'share' || (state.mode === 'auto' && state.statuses.includes(st))) &&
          Object.hasOwn(r || {}, 'repo');
        const own = canLink ? normalizedOwnLink(r.repo) : null;
        if (p?.visible && p.status === st && (!canLink || (p.release_url || '') === own)) continue;
        const key = id + ':' + language;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ appid: Number(id), language, status: st, ...(canLink ? { own_link: own || null } : {}) });
      }
    }
    return out;
  }

  function quickProjectStatus(status) {
    return status === '未处理' ? '待汉化' : status === '待汉化' ? '未处理' : null;
  }
  function sharingDefaultLanguage(device, uid) {
    return device?.uid === uid && ['zh-CN', 'zh-TW'].includes(device.lang) ? device.lang : 'zh-CN';
  }
  function sharingLink(mode, own, custom) {
    if (mode === 'none') return '';
    if (!['own', 'custom'].includes(mode)) throw Error('请选择链接公开方式');
    const value = String(mode === 'own' ? own || '' : custom || '').trim();
    if (!value) throw Error(mode === 'own' ? '个人记录没有已保存的发布链接' : '请填写公开链接，或选择不公开');
    return value;
  }

  function cloudFailure(status, data, headers = '', now = Date.now()) {
    const msg = String(data?.message || ''),
      retry = Number(String(headers).match(/^retry-after:\s*(\d+)/im)?.[1] || 0),
      reset = Number(String(headers).match(/^x-ratelimit-reset:\s*(\d+)/im)?.[1] || 0),
      limited =
        status === 429 ||
        retry > 0 ||
        /rate.limit|secondary rate|spam|abuse/i.test(msg) ||
        (status === 403 && /^x-ratelimit-remaining:\s*0\s*$/im.test(headers));
    const until = limited ? Math.max(now + 60000, now + retry * 1000, reset * 1000) : 0;
    const requestId = String(headers).match(/^x-github-request-id:\s*([A-Za-z0-9:-]{1,80})\s*$/im)?.[1] || '';
    return {
      status,
      limited,
      until,
      requestId,
      message:
        'GitHub HTTP ' +
        status +
        '：' +
        (limited
          ? '访问或写入频率受限'
          : status === 409
            ? '文件版本冲突'
            : status === 422
              ? '写入请求验证失败（请核对仓库分支、文件及写入规则）'
              : status === 403
                ? '权限不足或仓库规则限制'
                : '请求失败'),
    };
  }
  function editDraftFields(r) {
    r = projectForDisplay(r);
    return {
      status: STORED_STATES.includes(r.status) ? displayProjectStatus(r.status) : '未处理',
      note: String(r.note || ''),
      manual: String(r.manual || ''),
      repo: String(r.repo || ''),
    };
  }

  function normalizedOwnLink(raw) {
    let v = String(raw || '').trim();
    if (!v) return '';
    if (/^[A-Za-z0-9.-]+\.[A-Za-z]{2,}(?:[/?#]|$)/.test(v)) v = 'https://' + v;
    try {
      const u = new URL(v);
      if (
        u.protocol !== 'https:' ||
        u.username ||
        u.password ||
        (u.port && u.port !== '443') ||
        v.length > 500 ||
        /[\s<>]/.test(v) ||
        !/^https:\/\/[A-Za-z0-9.-]+(:443)?([/?#][^\s<>]*)?$/.test(v)
      )
        return '';
      return v;
    } catch {
      return '';
    }
  }
  function effectiveLinkChoice(p) {
    return p?.link_choice || (p ? (p.release_url ? 'custom' : 'none') : 'inherit');
  }
  function linkPolicyOf(s) {
    return ['none', 'own', 'manual'].includes(s?.link_policy) ? s.link_policy : 'none';
  }

  // Close only on a deliberate primary-pointer click starting AND ending on the backdrop.
  function bindBackdropClose(dialog, close) {
    let gesture = null,
      armed = false;
    dialog.addEventListener('pointerdown', (e) => {
      armed = false;
      gesture =
        e.target === dialog && e.isPrimary !== false && e.button === 0
          ? { id: e.pointerId, x: e.clientX, y: e.clientY }
          : null;
    });
    dialog.addEventListener('pointermove', (e) => {
      if (
        gesture &&
        gesture.id === e.pointerId &&
        (e.target !== dialog || Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) > 6)
      )
        gesture = null;
    });
    dialog.addEventListener('pointerup', (e) => {
      armed =
        !!gesture &&
        gesture.id === e.pointerId &&
        e.target === dialog &&
        Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) <= 6;
      gesture = null;
    });
    dialog.addEventListener('pointercancel', () => {
      gesture = null;
      armed = false;
    });
    dialog.addEventListener('click', (e) => {
      const ok = armed && e.target === dialog && e.button === 0;
      armed = false;
      gesture = null;
      if (ok) close();
    });
  }

  function sharingDropIds(d, ids) {
    const gone = new Set(ids.map(String));
    d.ids = (d.ids || []).filter((id) => !gone.has(String(id)));
    for (const id of gone) if (d.changes) delete d.changes[id];
  }
  function sharingPending(d) {
    return !!(d?.revokeAll || d?.revokes?.length);
  }
  function sharingDeviceStatus(d, uid) {
    if (sharingPending(d))
      return '撤销待服务器确认；' + (d.uid !== uid ? '请登录原社区账号' : '本机自动共享临时暂停');
    if (!uid) return '尚未登录社区账号';
    if (!d || d.uid !== uid || !d.state) return '本机尚未确认自动共享授权';
    if (d.state.mode === 'off') return '全局共享已关闭';
    if (d.blocked) return '自动共享已暂停；须重新核对并确认共享设置';
    return (
      (d.state.mode === 'auto' ? '按状态自动共享已启用' : '逐个授权模式（已公开项目状态自动更新）') +
      (d.ids?.length ? '；' + d.ids.length + ' 项待同步' : '；暂无待同步项目')
    );
  }
  function sharingAfterRevoke(d, next, all, entries) {
    const previous = d.state,
      wasBlocked = !!d.blocked;
    const expected =
      !!previous && Number.isSafeInteger(previous.revision) && next.revision === previous.revision + 1;
    d.state = next;
    d.revokes = all ? [] : (d.revokes || []).slice(entries.length);
    d.revokeAll = false;
    sharingDropIds(
      d,
      entries.map((e) => e.appid),
    );
    if (all || !expected || wasBlocked || next.mode === 'off') {
      d.ids = [];
      d.changes = {};
      d.blocked = all || wasBlocked || !expected;
    } else d.blocked = false;
    return d;
  }
  function sharingAfterWrite(old, uid, next, settings, entries, lang, revision) {
    const prior = old?.uid === uid ? old : null;
    const d = {
      uid,
      state: next,
      lang: lang || prior?.lang || '',
      ids: [],
      changes: {},
      revokeAll: false,
      revokes: [],
      blocked: false,
    };
    if (settings !== null && settings !== undefined) return d;
    // A manual project write cannot authorize a new device or release a genuine safety pause.
    d.blocked = !prior || !!prior.blocked || !prior.state || prior.state.revision !== revision;
    if (!d.blocked && next.mode !== 'off') {
      d.ids = [...(prior.ids || [])];
      d.changes = copy(prior.changes || {});
      sharingDropIds(
        d,
        entries.map((e) => e.appid),
      );
    }
    return d;
  }

  const SHARE_LANGS = ['zh-CN', 'zh-TW'];
  function sharingLanguageLabel(l) {
    return { 'zh-CN': '简体中文', 'zh-TW': '繁体中文' }[l] || '未知语言';
  }
  function sharingProtection(p) {
    return !p.visible && p.choice === 'never' && p.ever_public !== true;
  }
  function sharingGroups(projects) {
    const groups = new Map();
    for (const p of projects || []) {
      const id = Number(p.appid);
      if (!Number.isSafeInteger(id) || id < 1 || !SHARE_LANGS.includes(p.language)) continue;
      if (!groups.has(id)) groups.set(id, { appid: id, public: [], hidden: [], protection: [] });
      const g = groups.get(id);
      g[p.visible ? 'public' : sharingProtection(p) ? 'protection' : 'hidden'].push(p);
    }
    return [...groups.values()].sort((a, b) => a.appid - b.appid);
  }
  function sharingGroupBody(g, view, row) {
    if (view === 'protection') return g.protection.map(row).join('');
    const details = (items, label) =>
      items.length
        ? '<details class="myShareDetails"><summary>' +
          label +
          '（' +
          items.length +
          '条）</summary>' +
          items.map(row).join('') +
          '</details>'
        : '';
    if (g.public.length)
      return g.public.map(row).join('') + details([...g.hidden, ...g.protection], '其他未公开语言');
    return g.hidden.map(row).join('') + details(g.protection, '内部保护 / 旧历史待核实');
  }
  function sharingGroupStats(groups) {
    return {
      publicGames: groups.filter((g) => g.public.length).length,
      publicRows: groups.reduce((n, g) => n + g.public.length, 0),
      hiddenGames: groups.filter((g) => !g.public.length && g.hidden.length).length,
      hiddenRows: groups.reduce((n, g) => n + g.hidden.length, 0),
      allGames: groups.filter((g) => g.public.length || g.hidden.length).length,
      protectionRows: groups.reduce((n, g) => n + g.protection.length, 0),
      unknownRows: groups.reduce((n, g) => n + g.protection.filter((p) => p.ever_public !== false).length, 0),
    };
  }
  function sharingRevokeLanguages(projects, id) {
    return SHARE_LANGS.map((language) => {
      const p = (projects || []).find((x) => Number(x.appid) === Number(id) && x.language === language);
      return {
        language,
        visible: p?.visible === true,
        protected: p?.choice === 'never' && !p?.visible,
        known: !!p,
        ...(p?.progress_state === 'suspended' && p?.consented_visible === true ? { suspended: true } : {}),
      };
    });
  }
  function sharingExplicitLanguages(language) {
    const a = Array.isArray(language) ? language : [language];
    if (!a.length || a.some((l) => !SHARE_LANGS.includes(l))) throw Error('请明确选择需要撤销的目标语言');
    return [...new Set(a)];
  }

  const GOVERNANCE_SCOPES = {
    warning: '违规警告',
    report: '限制举报',
    link: '限制公开链接',
    registration: '限制新登记及重新公开',
    community: '暂停全部社区共享及举报',
  };
  const GOVERNANCE_STATES = { warning: '警告', active: '生效中', expired: '已到期', lifted: '已解除' };
  const APPEAL_STATES = { pending: '待处理', accepted: '申诉通过', rejected: '申诉驳回' };
  const NOTICE_KINDS = {
    issued: '处罚或警告通知',
    lifted: '处罚解除通知',
    appeal_accepted: '申诉通过通知',
    appeal_rejected: '申诉驳回通知',
  };
  const govText = (x) => typeof x === 'string' && [...x].length <= 1000;
  const govTime = (x) =>
    typeof x === 'string' && Number.isFinite(Date.parse(x)) && /(?:Z|[+-]\d{2}:\d{2})$/i.test(x);
  const govNullableTime = (x) => x === null || govTime(x);
  function governanceData(raw) {
    if (
      !object(raw) ||
      !Number.isSafeInteger(raw.unread) ||
      raw.unread < 0 ||
      !Array.isArray(raw.active) ||
      raw.active.length > 4 ||
      !Array.isArray(raw.sanctions) ||
      raw.sanctions.length > 20 ||
      !Array.isArray(raw.notices) ||
      raw.notices.length > 20
    )
      throw Error('社区通知响应无效');
    for (const a of raw.active)
      if (
        !object(a) ||
        !Object.hasOwn(GOVERNANCE_SCOPES, a.scope) ||
        a.scope === 'warning' ||
        !govNullableTime(a.ends_at)
      )
        throw Error('社区限制响应无效');
    for (const a of raw.sanctions)
      if (
        !object(a) ||
        !validLinkRef(a.sanction_id) ||
        !Object.hasOwn(GOVERNANCE_SCOPES, a.scope) ||
        !Object.hasOwn(GOVERNANCE_STATES, a.state) ||
        !govText(a.reason) ||
        !govTime(a.issued_at) ||
        !govNullableTime(a.ends_at) ||
        !govNullableTime(a.lifted_at) ||
        (a.lift_reason !== null && !govText(a.lift_reason)) ||
        (a.appeal_state !== null && !Object.hasOwn(APPEAL_STATES, a.appeal_state)) ||
        (a.appeal_id !== null && !validLinkRef(a.appeal_id)) ||
        (a.appeal_statement !== null && !govText(a.appeal_statement)) ||
        (a.decision_reason !== null && !govText(a.decision_reason)) ||
        !govNullableTime(a.decided_at)
      )
        throw Error('社区处罚记录响应无效');
    for (const n of raw.notices)
      if (
        !object(n) ||
        !validLinkRef(n.notice_id) ||
        !validLinkRef(n.sanction_id) ||
        !Object.hasOwn(NOTICE_KINDS, n.kind) ||
        !govText(n.message) ||
        !govTime(n.created_at) ||
        !govNullableTime(n.read_at)
      )
        throw Error('社区通知记录响应无效');
    return raw;
  }
  function appealPayload(id, statement) {
    const d = String(statement ?? '')
      .replace(/\r\n?/g, '\n')
      .trim();
    if (!validLinkRef(id) || !d || [...d].length > 1000 || /[\x00-\x09\x0b-\x1f\x7f-\x9f]/.test(d))
      throw Error('请填写有效申诉说明（1–1000字）');
    return { p_sanction: id, p_statement: d };
  }
  function governanceAccepted(raw) {
    if (!object(raw) || raw.ok !== true) throw Error('服务器未确认，请重新核对记录');
    return true;
  }

  const PROGRESS_LABELS = {
    soon: '即将到期',
    due: '待确认（宽限期）',
    suspended: '已暂停公开',
    current: '有效',
    long_term: '长期有效',
    hidden: '未公开',
  };
  const PROGRESS_INTERVAL = 5 * 60 * 1000;
  function noticeSummary(raw) {
    if (
      !object(raw) ||
      !Number.isSafeInteger(raw.unread) ||
      raw.unread < 0 ||
      !Number.isSafeInteger(raw.active_games) ||
      raw.active_games < 0 ||
      raw.active_games > 1000 ||
      !Array.isArray(raw.notices) ||
      raw.notices.length > 20 ||
      !Array.isArray(raw.progress) ||
      raw.progress.length > 1000
    )
      throw Error('社区通知摘要响应无效');
    for (const n of raw.notices)
      if (
        !object(n) ||
        !validLinkRef(n.notice_id) ||
        !Object.hasOwn(NOTICE_KINDS, n.kind) ||
        !govTime(n.created_at)
      )
        throw Error('通知摘要无效');
    for (const p of raw.progress)
      if (
        !object(p) ||
        !Number.isInteger(p.appid) ||
        p.appid < 1 ||
        p.appid > 4294967295 ||
        !SHARE_LANGS.includes(p.language) ||
        !Object.hasOwn(SHARE_LABELS, p.status) ||
        !['soon', 'due', 'suspended'].includes(p.state) ||
        !govTime(p.due_at) ||
        !govTime(p.suspend_at)
      )
        throw Error('进度提醒无效');
    return raw;
  }
  function noticeEventKeys(data) {
    return [
      ...data.notices.map((n) => 'n:' + n.notice_id),
      ...data.progress.map(
        (p) => 'p:' + p.appid + ':' + p.language + ':' + Date.parse(p.due_at) + ':' + p.state,
      ),
    ];
  }
  function noticeEventDelta(previous, data) {
    const old = new Set(
        Array.isArray(previous)
          ? previous.filter((x) => typeof x === 'string' && x.length <= 120).slice(-5000)
          : [],
      ),
      keys = noticeEventKeys(data),
      fresh = keys.filter((k) => !old.has(k));
    return { fresh: [...new Set(fresh)], seen: [...new Set([...old, ...keys])].slice(-5000) };
  }
  function progressActiveGames(projects) {
    return new Set(
      (projects || [])
        .filter((p) => p.visible && ['planned', 'translating', 'testing'].includes(p.status))
        .map((p) => p.appid),
    ).size;
  }

  const CAT_STATUSES = ['planned', 'translating', 'testing', 'completed', 'published'],
    CAT_LANGS = ['zh-CN', 'zh-TW'],
    CAT_TTL = 30 * 60 * 1000,
    CAT_MAX_PAGES = 100,
    CAT_MAX_ROWS = 40000;
  const CAT_LABELS = {
    planned: '待汉化',
    translating: '汉化中',
    testing: '待测试',
    completed: '已完成',
    published: '已完成',
  };
  const CAT_DISPLAY_STATES = CAT_STATUSES.filter((st) => st !== 'published');
  function catDisplayFilter(st) {
    return st === 'published' ? 'completed' : st;
  }
  function catDisplayCounts(row) {
    return {
      planned: row.planned || 0,
      translating: row.translating || 0,
      testing: row.testing || 0,
      completed: (row.completed || 0) + (row.published || 0),
    };
  }
  function catStatusText(st, n) {
    return CAT_LABELS[st] + (n > 1 ? '×' + n : '');
  }
  function catVersion(v) {
    return typeof v === 'string' && /^[0-9]{1,20}$/.test(v);
  }
  function catAppid(v) {
    return Number.isInteger(v) && v > 0 && v <= 4294967295;
  }
  function catRows(raw) {
    if (!Array.isArray(raw) || raw.length > CAT_MAX_ROWS) throw Error('社区索引格式无效');
    const rows = [],
      keys = new Set();
    let last = 0;
    for (const v of raw) {
      if (
        !object(v) ||
        !catAppid(v.appid) ||
        !CAT_LANGS.includes(v.language) ||
        v.appid < last ||
        Object.keys(v).sort().join(',') !== ['appid', 'language', ...CAT_STATUSES].sort().join(',')
      )
        throw Error('社区索引条目无效');
      const key = v.appid + ':' + v.language;
      if (keys.has(key)) throw Error('社区索引重复条目');
      keys.add(key);
      last = v.appid;
      const row = { appid: v.appid, language: v.language };
      for (const st of CAT_STATUSES) {
        if (!Number.isSafeInteger(v[st]) || v[st] < 0) throw Error('社区统计无效');
        row[st] = v[st];
      }
      if (!CAT_STATUSES.some((st) => row[st] > 0)) throw Error('社区空条目无效');
      rows.push(row);
    }
    return rows;
  }
  function catSnapshot(raw) {
    if (
      !object(raw) ||
      !catVersion(raw.version) ||
      !Number.isFinite(raw.checked) ||
      raw.checked <= 0 ||
      raw.checked > Date.now() + 60000
    )
      throw Error('社区缓存无效');
    return { version: raw.version, checked: raw.checked, rows: catRows(raw.rows) };
  }
  function catMap(snapshot) {
    const map = new Map();
    for (const r of snapshot?.rows || []) {
      if (!map.has(r.appid)) map.set(r.appid, []);
      map.get(r.appid).push(r);
    }
    return map;
  }
  function catFresh(snapshot, failed = false, now = Date.now()) {
    return !!snapshot && !failed && now - snapshot.checked < CAT_TTL && snapshot.checked <= now + 60000;
  }
  function catStatus(id, lang, map, snapshot, failed = false, now = Date.now(), filter = 'all') {
    if (!snapshot) return { kind: 'unknown', count: 0, counts: {}, label: '查询未知', summary: '查询未知' };
    const rows = (map.get(Number(id)) || []).filter((r) => lang === 'all' || r.language === lang),
      counts = catDisplayCounts(
        Object.fromEntries(CAT_STATUSES.map((st) => [st, rows.reduce((n, r) => n + r[st], 0)])),
      ),
      count = Object.values(counts).reduce((a, b) => a + b, 0),
      fresh = catFresh(snapshot, failed, now),
      states = CAT_DISPLAY_STATES.filter((st) => counts[st]).reverse(),
      selected = catDisplayFilter(filter),
      top = CAT_DISPLAY_STATES.includes(selected) && counts[selected] ? selected : states[0],
      label = top ? catStatusText(top, counts[top]) : '暂无登记',
      summary = states.length
        ? states.map((st) => CAT_LABELS[st] + '×' + counts[st]).join(' / ')
        : '暂无登记';
    return {
      kind: !fresh ? 'stale' : count ? 'has' : 'none',
      count,
      counts,
      label: !fresh ? (count ? '过期 · ' + label : '查询过期') : label,
      summary: !fresh ? '查询过期 · ' + summary : summary,
    };
  }
  function catPass(id, f, map, snapshot, failed, now) {
    const filter = f.community || 'all';
    if (filter === 'all') return true;
    const st = catStatus(id, f.communityLang || 'all', map, snapshot, failed, now);
    return ['has', 'none', 'unknown', 'stale'].includes(filter)
      ? st.kind === filter
      : st.kind === 'has' && Number(st.counts[catDisplayFilter(filter)]) > 0;
  }
  async function catFetchSnapshot(request, old, active = () => true) {
    let cursor = 0,
      version = old?.version || null,
      rows = [];
    for (let i = 0; i < CAT_MAX_PAGES; i++) {
      if (!active()) throw Error('社区索引检查已取消');
      const p = await request({ p_after_appid: cursor, p_version: version });
      if (!active()) throw Error('社区索引检查已取消');
      if (
        !object(p) ||
        !catVersion(p.version) ||
        typeof p.unchanged !== 'boolean' ||
        typeof p.more !== 'boolean'
      )
        throw Error('社区分页响应无效');
      if (p.unchanged) {
        if (
          cursor !== 0 ||
          !old ||
          p.version !== old.version ||
          p.more ||
          !Array.isArray(p.rows) ||
          p.rows.length
        )
          throw Error('社区版本核对异常');
        return { ...old, checked: Date.now() };
      }
      if (cursor && version !== p.version) throw Error('社区索引版本变化，请重新检查');
      version = p.version;
      const page = catRows(p.rows);
      if (
        page.length > 400 ||
        page.some((r) => r.appid <= cursor) ||
        new Set(page.map((r) => r.appid)).size > 200 ||
        rows.length + page.length > CAT_MAX_ROWS ||
        (p.more && !page.length)
      )
        throw Error('社区分页边界无效');
      rows.push(...page);
      if (!p.more) {
        const last = await request({ p_after_appid: 0, p_version: version });
        if (!active()) throw Error('社区索引检查已取消');
        if (
          last?.version !== version ||
          last?.unchanged !== true ||
          last?.more !== false ||
          !Array.isArray(last.rows) ||
          last.rows.length
        )
          throw Error('社区索引在下载期间变化，请重试');
        return { version, checked: Date.now(), rows: catRows(rows) };
      }
      cursor = page.at(-1).appid;
    }
    throw Error('社区索引超出本轮安全分页上限；不将部分结果当作完整索引');
  }
  function catDetails(raw) {
    if (
      !object(raw) ||
      !Array.isArray(raw.rows) ||
      raw.rows.length > 100 ||
      typeof raw.more !== 'boolean' ||
      !catVersion(raw.version)
    )
      throw Error('社区详情格式异常');
    return {
      version: raw.version,
      more: raw.more,
      rows: raw.rows.map((r) => {
        if (
          !object(r) ||
          !CAT_LANGS.includes(r.language) ||
          !CAT_STATUSES.includes(r.status) ||
          !(r.public_name === null || (typeof r.public_name === 'string' && r.public_name.length <= 120)) ||
          typeof r.has_link !== 'boolean' ||
          typeof r.confirmed_at !== 'string' ||
          !Number.isFinite(Date.parse(r.confirmed_at)) ||
          Object.keys(r).sort().join(',') !== 'confirmed_at,has_link,language,public_name,status'
        )
          throw Error('社区详情条目无效');
        return {
          language: r.language,
          status: r.status,
          public_name: r.public_name,
          has_link: r.has_link,
          confirmed_at: r.confirmed_at,
        };
      }),
    };
  }

  const LINK_STATES = ['none', 'allow', 'risk', 'pending', 'blocked'],
    LINK_LABELS = {
      none: '未提供链接',
      allow: '允许平台 · 未验证文件安全',
      risk: '风险提醒平台 · 未验证文件安全',
      pending: '未知域名，待审核，不公开地址',
      blocked: '禁止公开链接',
    };
  const LINK_PREF_KEY = 'slf-link-visitor-pref-v1';
  function linkHost(raw) {
    if (typeof raw !== 'string' || raw.length > 500 || !/^[\x21-\x7e]+$/.test(raw) || /[\\<>]/.test(raw))
      return '';
    const match = raw.match(/^https:\/\/([A-Za-z0-9.-]+)(?::443)?(?:[/?#].*)?$/);
    if (!match) return '';
    const h = match[1].toLowerCase();
    if (
      h.length > 253 ||
      !h.includes('.') ||
      !/[a-z]{2,63}$/.test(h) ||
      !h.split('.').every((x) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(x))
    )
      return '';
    try {
      const u = new URL(raw);
      return u.protocol === 'https:' && !u.username && !u.password && !u.port && u.hostname === h ? h : '';
    } catch {
      return '';
    }
  }
  function cleanLinkRules(raw) {
    if (!Array.isArray(raw) || raw.length > 1000) throw Error('链接规则响应无效');
    const out = Object.create(null);
    for (const r of raw) {
      if (
        !object(r) ||
        typeof r.domain !== 'string' ||
        r.domain !== r.domain.toLowerCase() ||
        r.domain.length > 253 ||
        !(r.domain === 'localhost' || linkHost('https://' + r.domain) === r.domain) ||
        !['allow', 'risk', 'blocked'].includes(r.state) ||
        Object.hasOwn(out, r.domain)
      )
        throw Error('链接规则响应无效');
      out[r.domain] = r.state;
    }
    return out;
  }
  function linkClass(raw, rules) {
    if (!raw) return { state: 'none', domain: null };
    const domain = linkHost(raw);
    if (!domain) return { state: 'blocked', domain: null };
    if (!rules) return { state: 'pending', domain };
    return { state: Object.hasOwn(rules, domain) ? rules[domain] : 'pending', domain };
  }
  function validLinkRef(v) {
    return typeof v === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
  }
  function catLinkDetails(raw) {
    if (!object(raw) || !Array.isArray(raw.rows) || raw.rows.length > 100) throw Error('链接详情响应无效');
    const common = catDetails({
      ...raw,
      rows: raw.rows.map((r) => ({
        language: r.language,
        status: r.status,
        public_name: r.public_name,
        has_link: r.has_link,
        confirmed_at: r.confirmed_at,
      })),
    });
    return {
      ...common,
      rows: common.rows.map((r, i) => {
        const q = raw.rows[i],
          allowed = ['allow', 'risk'].includes(q.link_state);
        if (
          Object.keys(q).sort().join(',') !==
            'confirmed_at,has_link,language,link_domain,link_ref,link_state,public_name,status' ||
          !LINK_STATES.includes(q.link_state) ||
          q.has_link !== (q.link_state !== 'none') ||
          (allowed
            ? !validLinkRef(q.link_ref) ||
              typeof q.link_domain !== 'string' ||
              linkHost('https://' + q.link_domain) !== q.link_domain
            : q.link_ref !== null || q.link_domain !== null)
        )
          throw Error('链接详情响应无效');
        return { ...r, link_state: q.link_state, link_domain: q.link_domain, link_ref: q.link_ref };
      }),
    };
  }
  function resolvedLink(raw) {
    if (
      !object(raw) ||
      Object.keys(raw).sort().join(',') !== 'domain,state,url' ||
      !['allow', 'risk'].includes(raw.state) ||
      typeof raw.domain !== 'string' ||
      linkHost(raw.url) !== raw.domain
    )
      throw Error('链接不可访问或响应无效');
    return { domain: raw.domain, state: raw.state, url: raw.url };
  }

  const LINK_KIND_LABELS = {
    page: '介绍 / 发布页面',
    share: '分享页面',
    download: '疑似直接下载 · 强制提醒',
    unknown: '未识别类型 · 强制提醒',
  };
  function catLinkDetailsV2(raw) {
    if (!object(raw) || !Array.isArray(raw.rows)) throw Error('链接详情响应无效');
    const base = catLinkDetails({
      ...raw,
      rows: raw.rows.map((q) => {
        const { link_kind, link_summary, has_release_page, ...rest } = q;
        return rest;
      }),
    });
    return {
      ...base,
      rows: base.rows.map((r, i) => {
        const q = raw.rows[i],
          allowed = !!r.link_ref;
        if (
          Object.keys(q).sort().join(',') !==
            'confirmed_at,has_link,has_release_page,language,link_domain,link_kind,link_ref,link_state,link_summary,public_name,status' ||
          typeof q.has_release_page !== 'boolean' ||
          (q.has_release_page &&
            (!allowed || q.link_domain !== 'github.com' || q.link_kind !== 'download')) ||
          (allowed
            ? !Object.hasOwn(LINK_KIND_LABELS, q.link_kind) ||
              typeof q.link_summary !== 'string' ||
              q.link_summary.length > 97 ||
              /[\x00-\x1f\x7f<>]/.test(q.link_summary)
            : q.link_kind !== null || q.link_summary !== null)
        )
          throw Error('链接摘要响应无效');
        return {
          ...r,
          link_kind: q.link_kind,
          link_summary: q.link_summary,
          has_release_page: q.has_release_page,
        };
      }),
    };
  }

  const REPORT_REASONS = {
    malware: '疑似恶意程序',
    phishing: '钓鱼诈骗',
    impersonation: '冒充盗用',
    broken: '失效或内容不符',
    false_progress: '虚假进度或占坑',
    advertising: '广告',
    violation: '违规内容',
    other: '其他',
  };
  const DISPLAY_TYPES = {
    repository: '仓库主页',
    release: '版本发布页面',
    video: '视频介绍页面',
    thread: '论坛帖子',
    steam: 'Steam 社区页面',
    mod: '模组页面',
    page: '介绍页面',
    share: '网盘分享页面',
    download: '疑似直接下载',
    unknown: '未识别链接类型',
  };
  const DOMAIN_POLICY_LABELS = {
    allow: '允许平台',
    risk: '风险平台',
    scoped: '限定范围放行',
    blocked: '基础域名禁止',
  };
  function displayText(v, n) {
    return typeof v === 'string' && v.length > 0 && v.length <= n && !/[\x00-\x1f\x7f<>]/.test(v);
  }
  function catLinkDetailsV3(raw) {
    if (!object(raw) || !Array.isArray(raw.rows) || raw.rows.length > 100) throw Error('举报详情响应无效');
    const base = catLinkDetailsV2({
      ...raw,
      rows: raw.rows.map((q) => {
        const { report_ref, link_display, ...rest } = q;
        return rest;
      }),
    });
    return {
      ...base,
      rows: base.rows.map((r, i) => {
        const q = raw.rows[i],
          d = q.link_display;
        if (
          !validLinkRef(q.report_ref) ||
          (!r.link_ref
            ? d !== null
            : !object(d) ||
              Object.keys(d).sort().join(',') !== 'domain_policy,extension,platform,subject,type,version' ||
              !displayText(d.platform, 50) ||
              !Object.hasOwn(DOMAIN_POLICY_LABELS, d.domain_policy) ||
              d.domain_policy === 'blocked' ||
              !Object.hasOwn(DISPLAY_TYPES, d.type) ||
              ![d.subject, d.version, d.extension].every(
                (x, j) => x === null || displayText(x, [160, 64, 8][j]),
              ) ||
              (d.extension !== null && !/^[A-Z0-9]{1,8}$/.test(d.extension)) ||
              (r.link_kind === 'download' && d.type !== 'download') ||
              (r.link_kind !== 'download' && d.extension !== null))
        )
          throw Error('结构化摘要响应无效');
        return { ...r, report_ref: q.report_ref, link_display: d };
      }),
    };
  }
  function linkDisplayLines(r) {
    if (!r.link_display) return [(r.link_domain ? r.link_domain + ' · ' : '') + LINK_LABELS[r.link_state]];
    const d = r.link_display,
      lines = [
        d.platform +
          ' · ' +
          r.link_domain +
          ' · ' +
          DOMAIN_POLICY_LABELS[d.domain_policy] +
          ' · 未验证文件安全',
      ];
    if (d.subject)
      lines.push(
        (['repository', 'release', 'download'].includes(d.type) &&
        ['github.com', 'gitlab.com'].includes(r.link_domain)
          ? '仓库：'
          : d.type === 'video'
            ? '视频编号：'
            : d.type === 'thread'
              ? '帖子编号：'
              : '资源：') + d.subject,
      );
    if (d.version) lines.push('版本：' + d.version);
    lines.push(
      '类型：' +
        (d.extension ? d.extension + ' 文件 · ' : '') +
        DISPLAY_TYPES[d.type] +
        (r.link_kind === 'download' || r.link_kind === 'unknown'
          ? ' · 强制提醒'
          : r.link_state === 'risk'
            ? ' · 风险提醒'
            : ''),
    );
    return lines;
  }
  function reportPayload(ref, reason, description) {
    const d = String(description ?? '')
      .replace(/\r\n?/g, '\n')
      .trim();
    if (
      !validLinkRef(ref) ||
      !Object.hasOwn(REPORT_REASONS, reason) ||
      [...d].length > 1000 ||
      /[\x00-\x09\x0b-\x1f\x7f-\x9f]/.test(d) ||
      (reason === 'other' && !d)
    )
      throw Error('请选择举报原因，说明最多1000字；其他原因须填写说明，不可含异常控制字符。');
    return { p_ref: ref, p_reason: reason, p_description: d };
  }
  function reportAccepted(raw) {
    if (!object(raw) || Object.keys(raw).join(',') !== 'accepted' || raw.accepted !== true)
      throw Error('服务器未确认举报成功');
    return true;
  }

  function resolvedLinkV2(raw) {
    if (
      !object(raw) ||
      Object.keys(raw).sort().join(',') !== 'domain,kind,state,url' ||
      !Object.hasOwn(LINK_KIND_LABELS, raw.kind)
    )
      throw Error('链接响应无效');
    const { kind, ...rest } = raw;
    return { ...resolvedLink(rest), kind };
  }
  function resolvedReleasePage(raw) {
    const r = resolvedLinkV2(raw);
    if (
      r.domain !== 'github.com' ||
      r.kind !== 'page' ||
      !/^https:\/\/github\.com\/[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9_.-]+\/releases\/tag\/[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(
        r.url,
      ) ||
      new URL(r.url).href !== r.url
    )
      throw Error('发布页面响应无效');
    return r;
  }
  function forcedLinkWarning(link) {
    return link.kind === 'download' || link.kind === 'unknown';
  }
  function nicknameValid(n) {
    return (
      typeof n === 'string' &&
      [...n].length >= 1 &&
      [...n].length <= 30 &&
      n === n.trim() &&
      /^[\p{L}\p{N}_ -]+$/u.test(n) &&
      /^[\p{L}\p{N}_ -]+$/u.test(n.normalize('NFKC')) &&
      ![
        '管理员',
        '官方管理员',
        '超级管理员',
        '审核员',
        '社区审核员',
        'admin',
        'administrator',
        'moderator',
        'superadmin',
        'super admin',
      ].includes(n.normalize('NFKC').toLowerCase())
    );
  }

  function cleanVisitorPref(raw) {
    return {
      mode: ['always', 'once', 'never'].includes(raw?.mode) ? raw.mode : 'always',
      seen: Array.isArray(raw?.seen)
        ? [...new Set(raw.seen.filter((x) => typeof x === 'string' && linkHost('https://' + x) === x))].slice(
            -200,
          )
        : [],
    };
  }
  function visitorNeedsWarning(link, pref) {
    return (
      forcedLinkWarning(link) ||
      (link.state === 'risk' &&
        pref.mode !== 'never' &&
        (pref.mode !== 'once' || !pref.seen.includes(link.domain)))
    );
  }
  function visitorWarning(link) {
    return (
      (forcedLinkWarning(link)
        ? '此链接可能直接下载文件或类型无法识别（强制安全提醒）。建议先核实发布页面及来源。\n'
        : '') +
      '即将访问社区用户提供的第三方资源：' +
      link.domain +
      '\n' +
      link.url +
      '\n本项目未验证补丁或安装程序的安全性。请核实来源，不要在外部页面提供 Steam / GitHub 密码。是否继续？'
    );
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = {
      displayProjectStatus,
      preserveProjectStatus,
      mergedShareStatuses,
      cleanFilters,
      mergeLibrary,
      parseItem,
      hasLang,
      cnState,
      patchState,
      passes,
      validIndex,
      csvCell,
      DEF,
      vi,
      pv,
      pf,
      pb,
      fields,
      decodeFamily,
      decodeShared,
      decodeOwned,
      decodeStore,
      familyType,
      isGame,
      knownNonGame,
      retryDelay,
      markFailure,
      due,
      storeReason,
      compareVersion,
      readReleaseVersion,
      browsePayload,
      browseBytes,
      batchFailureKind,
      recoverBatchFailure,
      tagTokens,
      rateError,
      retryAfter,
      gateWait,
      gateCooldown,
      compactMedia,
      languageNames,
      STEAM_GAP,
      LOCAL_FORMAT,
      PROJECT_FORMAT,
      projectRecord,
      cleanRecords,
      blankProtected,
      protectedSnapshot,
      legacyProtected,
      mergeProtected,
      applyProtectedChanges,
      importProjectRecords,
      projectForDisplay,
      projectBackup,
      validateProjectImport,
      cloudCanonical,
      cloudEqual,
      cloudRepoName,
      cloudToken,
      cloudVerifyRepo,
      cloudMerge,
      cloudPayload,
      cloudUnpack,
      cloudScope,
      cloudEncode,
      cloudDecode,
      cloudExpiryHeader,
      cloudExpiryReminder,
      beijingTime,
      cloudRunState,
      communityConfig,
      communityPKCE,
      communityAuthorize,
      communityCallbackCode,
      communitySession,
      communityUser,
      communityValidPending,
      communityRoute,
      sharingEntry,
      sharingPreview,
      sharingAutoEntries,
      quickProjectStatus,
      sharingDefaultLanguage,
      sharingLink,
      historySHA256,
      conflictIdentity,
      cleanDismissed,
      mergeDismissed,
      filterDismissed,
      dismissVersions,
      cloudFailure,
      editDraftFields,
      normalizedOwnLink,
      effectiveLinkChoice,
      linkPolicyOf,
      bindBackdropClose,
      sharingAfterRevoke,
      sharingAfterWrite,
      sharingDeviceStatus,
      sharingGroups,
      sharingGroupStats,
      sharingProtection,
      sharingRevokeLanguages,
      sharingExplicitLanguages,
      sharingGroupBody,
      catRows,
      catSnapshot,
      catMap,
      catStatus,
      catPass,
      catFresh,
      catFetchSnapshot,
      catDetails,
      linkHost,
      cleanLinkRules,
      linkClass,
      catLinkDetails,
      resolvedLink,
      cleanVisitorPref,
      visitorNeedsWarning,
      catLinkDetailsV2,
      resolvedLinkV2,
      resolvedReleasePage,
      forcedLinkWarning,
      nicknameValid,
      catLinkDetailsV3,
      linkDisplayLines,
      reportPayload,
      reportAccepted,
      governanceData,
      appealPayload,
      governanceAccepted,
      noticeSummary,
      noticeEventKeys,
      noticeEventDelta,
      progressActiveGames,
    };
    return;
  }
  function openDB() {
    return new Promise((ok, no) => {
      const r = indexedDB.open('steam-localization-finder-v1', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(Error('无法打开本地数据库'));
    });
  }
  function get(k) {
    return new Promise((ok, no) => {
      const r = db.transaction('kv').objectStore('kv').get(k);
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
    });
  }
  function put(k, v) {
    return new Promise((ok, no) => {
      const t = db.transaction('kv', 'readwrite');
      t.objectStore('kv').put(v, k);
      t.oncomplete = () => ok();
      t.onerror = () => no(t.error);
      t.onabort = () => no(t.error);
    });
  }
  const gmStorageKey = (me) => 'slf:private:v2:' + me;

  const sharingDeviceKey = (me) => 'slf-sharing-device-v1:' + me;
  let sharingTimer = null,
    sharingRunning = false,
    sharingNotice = '',
    sharingRetryUntil = 0;
  function sharingDeviceLock(me, fn) {
    if (!navigator.locks?.request) throw Error('浏览器不支持安全跨标签锁，自动共享及离线撤销不可用');
    return navigator.locks.request('slf-sharing-device:' + me, { mode: 'exclusive' }, fn);
  }
  function sharingReport(msg) {
    sharingNotice = msg;
    const el = sh?.getElementById('shareQueueStatus');
    if (el) el.textContent = msg;
  }
  async function refreshSharingStatus(me = account) {
    try {
      const d = await GM_getValue(sharingDeviceKey(me), null),
        raw = await GM_getValue(communitySessionKey(me), null);
      if (account === me) sharingReport(sharingDeviceStatus(d, raw?.session?.uid));
    } catch {
      if (account === me) sharingReport('无法核对本机共享状态');
    }
  }
  async function sharingRemember(me, uid, state, lang, settings, entries, revision) {
    if (!navigator.locks?.request) {
      sharingReport('浏览器不支持安全锁，仅手动操作可用');
      return;
    }
    const old = await GM_getValue(sharingDeviceKey(me), null);
    if (sharingPending(old)) throw Error('存在待撤销操作，先处理撤销再授权');
    const next = sharingAfterWrite(old, uid, state, settings, entries, lang, revision);
    await GM_setValue(sharingDeviceKey(me), next);
    sharingReport(sharingDeviceStatus(next, uid));
  }
  async function sharingQueueChanges(me, ids) {
    if (!navigator.locks?.request || account !== me || !storageReady) return;
    const snapshots = {};
    for (const id of ids.map(String)) {
      if (!idOK(id)) continue;
      const r = records[id];
      snapshots[id] = {
        status: r?.status || '未处理',
        deleted: !r || !!r.deleted,
        repo: String(r?.repo || ''),
      };
    }
    ids = Object.keys(snapshots);
    if (!ids.length) return;
    try {
      await sharingDeviceLock(me, async () => {
        const d = await GM_getValue(sharingDeviceKey(me), null);
        if (!d || d.blocked || d.revokeAll || !d.state || d.state.mode === 'off') return;
        const revokedIds = new Set((d.revokes || []).map((e) => String(e.appid)));
        ids = ids.filter((id) => !revokedIds.has(id));
        if (!ids.length) return;
        const raw = await GM_getValue(communitySessionKey(me), null);
        if (raw?.session?.uid !== d.uid) return;
        const merged = [...new Set([...(d.ids || []), ...ids.map(String)])];
        d.changes = d.changes || {};
        for (const id of ids) {
          const item = snapshots[id];
          if (linkPolicyOf(d.state) !== 'own') delete item.repo;
          d.changes[id] = item;
        }
        if (merged.length > 2000) {
          d.blocked = true;
          d.ids = [];
          d.changes = {};
          sharingReport('待处理项目过多，自动共享已暂停，请手动复核授权');
        } else d.ids = merged;
        await GM_setValue(sharingDeviceKey(me), d);
      });
      sharingSchedule();
    } catch {
      sharingReport('共享队列保存失败；本地项目仍已保存，请手工复核社区状态');
    }
  }
  function sharingSchedule() {
    if (!opened || !storageReady || sharingTimer !== null) return;
    sharingTimer = setTimeout(() => {
      sharingTimer = null;
      void sharingFlush();
    }, 30000);
  }
  function sharingStop() {
    clearTimeout(sharingTimer);
    sharingTimer = null;
  }
  async function sharingFlush() {
    if (sharingRunning || !opened || !storageReady || !account || !navigator.locks?.request) return;
    if (Date.now() < sharingRetryUntil) {
      sharingSchedule();
      return;
    }
    const me = account;
    sharingRunning = true;
    try {
      await sharingDeviceLock(me, async () => {
        if (!opened || account !== me || !storageReady) return;
        const d = await GM_getValue(sharingDeviceKey(me), null);
        if (!d || (!d.revokeAll && !d.revokes?.length && (d.blocked || !d.ids?.length))) return;
        const raw = await GM_getValue(communitySessionKey(me), null);
        if (raw?.session?.uid !== d.uid) {
          sharingReport('社区操作待处理：请登录原社区账号');
          return;
        }
        try {
          await sharingSession(me, async (c, s) => {
            if (s.uid !== d.uid) throw Error('社区账号变化，操作保留待处理');
            if (!opened || account !== me) return;
            if (sharingPending(d)) {
              const all = !!d.revokeAll,
                entries = all ? [] : d.revokes.slice(0, 200),
                next = await communityRequest(
                  c,
                  '/rest/v1/rpc/slf_sharing_revoke',
                  'POST',
                  { p_all: all, p_entries: entries },
                  s.access_token,
                );
              sharingAfterRevoke(d, next, all, entries);
              await GM_setValue(sharingDeviceKey(me), d);
              sharingReport(
                (sharingPending(d) ? '部分撤销已确认；' : '服务器已确认撤销；') +
                  sharingDeviceStatus(d, s.uid),
              );
              return;
            }
            if (d.blocked) return;
            communityCheckAccount(me);
            const ids = d.ids.slice(0, 100),
              entries = sharingAutoEntries(
                d.state,
                ids.filter((id) => Object.hasOwn(d.changes || {}, id)),
                d.changes || {},
                d.lang,
              );
            if (entries.length) {
              d.state = await communityRequest(
                c,
                '/rest/v1/rpc/slf_sharing_auto',
                'POST',
                { p_revision: d.state.revision, p_entries: entries },
                s.access_token,
              );
            }
            d.ids = d.ids.slice(ids.length);
            for (const id of ids) if (d.changes) delete d.changes[id];
            await GM_setValue(sharingDeviceKey(me), d);
            sharingReport(sharingDeviceStatus(d, s.uid));
          });
        } catch (e) {
          if (e.status === 429) sharingRetryUntil = Date.now() + 60000;
          if ((e.status === 409 || e.status === 403) && !d.revokeAll && !d.revokes?.length) {
            d.blocked = true;
            d.ids = [];
            d.changes = {};
            await GM_setValue(sharingDeviceKey(me), d);
            sharingReport(
              e.status === 403
                ? '社区操作受限；自动共享已暂停，旧队列已丢弃。请查看社区通知，解除后重新确认授权。'
                : e.serverMessage === 'Active community game limit reached'
                  ? '公开未完成游戏已达50款；自动共享已暂停，请减少公开项目后重新确认共享设置。'
                  : '其他设备或服务端已修改授权；自动共享已暂停，旧队列已丢弃，请重新确认共享设置',
            );
          } else
            sharingReport(
              (d.revokeAll || d.revokes?.length ? '撤销待服务器确认：' : '共享待同步：') + e.message,
            );
        }
      });
    } catch {
      sharingReport('无法核对社区队列，请手动检查');
    } finally {
      sharingRunning = false;
      if (opened && account === me) sharingSchedule();
    }
  }
  async function sharingQueueRevoke(g = null, language = null, expectedUid = null) {
    const me = account;
    communityCheckAccount(me);
    if (!navigator.locks?.request) throw Error('浏览器不支持安全锁，请联网后在共享设置中手工撤销');
    const raw = await GM_getValue(communitySessionKey(me), null),
      old = await GM_getValue(sharingDeviceKey(me), null);
    const uid = raw?.session?.uid || old?.uid;
    if (!uid) throw Error('请先登录需撤销的社区账号');
    if (expectedUid && expectedUid !== uid) throw Error('社区账号已变化，请重新核对撤销范围');
    let entries = [];
    if (g) {
      const langs = sharingExplicitLanguages(language);
      if (
        !confirm(
          '撤销 AppID ' +
            g.id +
            ' 的 ' +
            langs.map(sharingLanguageLabel).join(' / ') +
            ' 社区登记，并设为始终不共享？离线时会保留待撤销请求。',
        )
      )
        return;
      entries = langs.map((language) => ({ appid: Number(g.id), language }));
    } else if (!confirm('撤销全部已公开项目并关闭全局共享？离线时会保留待撤销请求，直到服务器确认。')) return;
    await sharingDeviceLock(me, async () => {
      communityCheckAccount(me);
      const session = await GM_getValue(communitySessionKey(me), null);
      if (session?.session?.uid && session.session.uid !== uid) throw Error('社区账号已变化，请重新确认');
      let d = await GM_getValue(sharingDeviceKey(me), null);
      if (d?.uid && d.uid !== uid && (d.revokeAll || d.revokes?.length))
        throw Error('另一社区账号仍有待撤销请求，请先处理');
      if (d?.uid !== uid)
        d = {
          uid,
          state: null,
          lang: '',
          ids: [],
          changes: {},
          revokes: [],
          revokeAll: false,
          blocked: true,
        };
      if (!g) {
        d.revokeAll = true;
        d.revokes = [];
        d.ids = [];
        d.changes = {};
        d.blocked = true;
      } else if (!d.revokeAll) {
        const map = new Map([...(d.revokes || []), ...entries].map((x) => [x.appid + ':' + x.language, x]));
        d.revokes = [...map.values()];
        sharingDropIds(
          d,
          entries.map((e) => e.appid),
        );
      }
      await GM_setValue(sharingDeviceKey(me), d);
    });
    sharingReport('撤销已在本机排队，服务器尚未确认；自动共享临时暂停');
    await sharingFlush();
  }

  async function sharingRevokeDialog(g) {
    const me = account,
      m = modal('撤销社区登记 · ' + g.name, '<p id="revokeLoading">正在核对当前已公开的目标语言…</p>'),
      loading = m.querySelector('#revokeLoading');
    const active = () =>
      opened &&
      account === me &&
      !sh.getElementById('dialog').hidden &&
      m.querySelector('#revokeLoading') === loading;
    let state = null,
      uid = null,
      fresh = false;
    try {
      const data = await sharingSession(me, async (c, s) => ({
        uid: s.uid,
        state: await communityRequest(c, '/rest/v1/rpc/slf_sharing_state', 'POST', {}, s.access_token),
      }));
      state = data.state;
      uid = data.uid;
      fresh = true;
    } catch {
      try {
        const raw = await GM_getValue(communitySessionKey(me), null),
          d = await GM_getValue(sharingDeviceKey(me), null);
        uid = raw?.session?.uid || d?.uid;
        if (uid && d?.uid === uid) state = d.state;
      } catch {}
    }
    if (!active()) return;
    if (!uid) {
      loading.textContent = '请先登录需撤销的社区账号。';
      return;
    }
    loading.textContent = fresh
      ? '默认选择服务器当前已公开或到期暂停但仍有授权的语言。'
      : '暂时无法读取服务器；以下为本机缓存或未知状态，请明确选择需要撤销的语言。';
    const items = sharingRevokeLanguages(state?.projects, g.id);
    const content = document.createElement('div');
    content.innerHTML =
      items
        .map(
          (x) =>
            '<label><input type="checkbox" class="revokeLang" value="' +
            x.language +
            '" ' +
            (x.visible || x.suspended ? 'checked' : '') +
            ' ' +
            (fresh && x.protected ? 'disabled' : '') +
            '> ' +
            sharingLanguageLabel(x.language) +
            '（' +
            (x.visible
              ? fresh
                ? '已公开'
                : '缓存显示已公开'
              : x.suspended
                ? fresh
                  ? '到期暂停，仍有授权'
                  : '缓存显示到期暂停'
                : x.protected
                  ? '已有撤销标记'
                  : fresh
                    ? '当前未公开'
                    : x.known
                      ? '缓存显示未公开'
                      : '状态未知') +
            '）</label>',
        )
        .join('') +
      '<p class="muted">未公开语言仅在你主动勾选时建立保护标记。撤销不修改私人项目记录；离线时保留待撤销请求。</p><button id="revokeSelected">确认撤销</button> <button id="revokeCancel">返回编辑</button><p id="revokeResult" class="muted"></p>';
    m.append(content);
    const btn = content.querySelector('#revokeSelected'),
      result = content.querySelector('#revokeResult');
    btn.onclick = async (e) => {
      if (!e.isTrusted || !active()) return;
      const langs = [...content.querySelectorAll('.revokeLang:checked:not(:disabled)')].map((x) => x.value);
      if (!langs.length) {
        result.textContent = '请选择至少一种语言。';
        return;
      }
      btn.disabled = true;
      try {
        await sharingQueueRevoke(g, langs, uid);
        if (active()) result.textContent = sharingNotice;
      } catch (err) {
        if (active()) result.textContent = err.message;
      } finally {
        btn.disabled = false;
      }
    };
    content.querySelector('#revokeCancel').onclick = () => {
      if (active()) void edit(g);
    };
  }

  async function sharingSession(me, fn) {
    const c = communityConfig();
    if (!c) throw Error('社区服务尚未配置');
    return communityLock(async () => {
      const session = await communityCurrent(me, c);
      if (!session) throw Error('请先登录社区账号');
      communityCheckAccount(me);
      return fn(c, session);
    });
  }
  async function sharingRead(me) {
    return sharingSession(me, (c, s) =>
      communityRequest(c, '/rest/v1/rpc/slf_sharing_state', 'POST', {}, s.access_token),
    );
  }
  async function sharingWrite(me, uid, revision, settings, entries, lang = null) {
    const run = async () => {
      const d = await GM_getValue(sharingDeviceKey(me), null);
      if (d && (d.revokeAll || d.revokes?.length)) throw Error('存在待撤销请求，禁止重新授权');
      if (!opened || account !== me) throw Error('当前窗口已关闭或账号变化');
      const next = await sharingSession(me, (c, s) => {
        if (s.uid !== uid) throw Error('社区账号已变化，请重新打开共享窗口');
        return communityRequest(
          c,
          '/rest/v1/rpc/slf_sharing_apply_v2',
          'POST',
          { p_revision: revision, p_settings: settings, p_entries: entries },
          s.access_token,
        );
      });
      try {
        await sharingRemember(me, uid, next, lang, settings, entries, revision);
      } catch {
        sharingReport('服务器已确认授权，但本机授权缓存保存失败；请重新核对设置');
      }
      return next;
    };
    return navigator.locks?.request ? sharingDeviceLock(me, run) : run();
  }
  async function sharingDialog(g = null, selectedLanguage = null) {
    const me = account;
    const m = modal(
      g ? '社区项目登记 · ' + g.name : '社区共享设置',
      '<p id="shareMsg">正在核对服务端授权…</p>',
    );
    const loading = m.querySelector('#shareMsg');
    let state, uid, device;
    try {
      ({ state, uid } = await sharingSession(me, async (c, s) => ({
        uid: s.uid,
        state: await communityRequest(c, '/rest/v1/rpc/slf_sharing_state', 'POST', {}, s.access_token),
      })));
    } catch (e) {
      const msg = m.querySelector('#shareMsg');
      if (msg === loading) msg.textContent = e.message + '；未修改共享权限。';
      return;
    }
    try {
      device = await GM_getValue(sharingDeviceKey(me), null);
    } catch {}
    if (account !== me || sh.getElementById('dialog').hidden || m.querySelector('#shareMsg') !== loading)
      return;
    const modes = [
      ['off', '关闭全部共享'],
      ['manual', '逐个授权'],
      ['auto', '按状态自动共享'],
    ];
    const opts = (pairs, val) =>
      pairs
        .map(
          ([v, t]) =>
            '<option value="' + esc(v) + '" ' + (val === v ? 'selected' : '') + '>' + esc(t) + '</option>',
        )
        .join('');
    const regKey = g ? registrationDraftKey(me, uid, g.id) : null,
      regDraft = regKey ? await draftGet(regKey) : null;
    if (account !== me || sh.getElementById('dialog').hidden || m.querySelector('#shareMsg') !== loading)
      return;
    const validRegDraft =
      regDraft?.revision === state.revision && ['zh-CN', 'zh-TW'].includes(regDraft.language);
    const defaultLanguage = sharingDefaultLanguage(device, uid),
      language = ['zh-CN', 'zh-TW'].includes(selectedLanguage)
        ? selectedLanguage
        : validRegDraft
          ? regDraft.language
          : defaultLanguage;
    const langs = opts(
      [
        ['zh-CN', '简体中文'],
        ['zh-TW', '繁体中文'],
      ],
      language,
    );
    const statusHtml = '<p id="shareMsg" class="muted"></p>';
    const submit = async (settings, entries) => {
      const btn = m.querySelector('#shareApply');
      btn.disabled = true;
      try {
        const lang = m.querySelector('#shareLang').value;
        await sharingWrite(me, uid, state.revision, settings, entries, settings ? lang : null);
        if (opened && account === me) startGovernancePoll(true);
        if (regKey)
          try {
            await draftPut(regKey, null);
          } catch {}
        if (
          opened &&
          account === me &&
          !sh.getElementById('dialog').hidden &&
          m.querySelector('#shareApply') === btn
        )
          await sharingDialog(g, lang);
      } catch (e) {
        const msg = m.querySelector('#shareMsg');
        if (msg)
          msg.textContent =
            e.serverMessage === 'Active community game limit reached'
              ? e.message + ' 本次没有修改公开登记。'
              : e.status === 409
                ? '其他设备已修改授权；本次没有公开或撤销任何数据，请关闭并重新打开复核。'
                : e.message + '；服务器未确认，请重新核对。';
        btn.disabled = false;
      }
    };
    if (g) {
      m.innerHTML =
        '<h2>社区项目登记 · ' +
        esc(g.name) +
        '</h2><p>本机项目状态：' +
        esc(projectForDisplay(records[g.id]).status) +
        '。公开范围独立于私人记录。全局共享关闭时不能登记。明确确认公开登记会按当前状态重新计算有效期。</p><label>目标语言 <select id="shareLang">' +
        langs +
        '</select></label><label>共享选择 <select id="shareChoice">' +
        opts(
          [
            ['inherit', '遵循全局'],
            ['share', '主动共享'],
            ['never', '撤销且始终不共享'],
          ],
          'inherit',
        ) +
        '</select></label><label>社区公开发布链接 <select id="shareLinkMode">' +
        opts(
          [
            ['inherit', '遵循全局链接策略'],
            ['none', '不公开链接'],
            ['own', '本次引用个人记录中的 GitHub / 发布链接'],
            ['custom', '单独填写公开链接'],
          ],
          'inherit',
        ) +
        '</select></label><label id="shareLinkRow" hidden>即将公开的链接<input id="shareLink" type="url" value=""></label><p id="shareLinkHint" class="muted">仅在明确确认后公开。第三方汉化链接不会被引用。</p><p id="sharePolicyHint" class="muted"></p><button id="sharePolicyCheck">核对当前候选链接</button><div id="shareLinkActions" hidden><button id="shareLinkCustom">改为单独填写</button><button id="shareLinkNone">仅共享项目状态</button><button id="shareLinkEdit">返回编辑个人发布链接</button></div><p id="shareCurrent"></p><p id="regDraftStatus" class="muted"></p><button id="shareApply">预览并确认</button> <button id="shareClose">返回</button> <button id="regDraftDiscard">放弃登记草稿</button>' +
        statusHtml;
      const linkMode = m.querySelector('#shareLinkMode'),
        linkInput = m.querySelector('#shareLink'),
        linkRow = m.querySelector('#shareLinkRow'),
        linkHint = m.querySelector('#shareLinkHint'),
        choiceInput = m.querySelector('#shareChoice'),
        linkActions = m.querySelector('#shareLinkActions'),
        draftStatus = m.querySelector('#regDraftStatus'),
        policyHint = m.querySelector('#sharePolicyHint');
      const activeReg = () =>
        opened &&
        account === me &&
        !sh.getElementById('dialog').hidden &&
        m.querySelector('#regDraftStatus') === draftStatus;
      let ownLink = '',
        customLink = '';
      const updatePolicyHint = () => {
        policyHint.textContent = linkRow.hidden ? '' : publisherLinkText(linkInput.value);
      };
      const updateLink = () => {
        const never = choiceInput.value === 'never';
        linkMode.disabled = never;
        const inherited = linkMode.value === 'inherit',
          showOwn = (inherited && linkPolicyOf(state) === 'own') || linkMode.value === 'own';
        linkRow.hidden = never || linkMode.value === 'none' || (inherited && !showOwn);
        const own = normalizedOwnLink(ownLink);
        linkInput.readOnly = showOwn;
        linkInput.placeholder = showOwn
          ? own
            ? '已保存的个人发布链接'
            : '没有有效的个人发布链接（只读）'
          : 'https://...';
        linkInput.value =
          never || linkMode.value === 'none' ? '' : showOwn ? own : inherited ? '' : customLink;
        linkActions.hidden = never || !showOwn;
        linkHint.textContent = never
          ? '撤销时将清除公开链接。'
          : inherited
            ? showOwn
              ? '遵循全局：有效个人链接会公开，未填写或无效则仅登记状态。'
              : '遵循全局：不自动公开链接。'
            : linkMode.value === 'own'
              ? '引用已保存的个人发布链接；确认后公开其当前值，以后修改私人链接不会自动替换公开链接。'
              : linkMode.value === 'custom'
                ? '单独填写可公开的 HTTPS 地址；不会修改个人记录。'
                : '不公开链接。第三方汉化链接不会被引用。';
        if (!never && showOwn) {
          linkHint.textContent =
            (own
              ? '当前显示的是已保存的个人链接（只读）。'
              : '个人记录中' +
                (ownLink ? '没有符合 HTTPS 格式的发布链接' : '尚未填写发布链接') +
                '；可单独填写、返回编辑个人链接，或仅共享状态。') +
            ' ' +
            linkHint.textContent;
        }
        updatePolicyHint();
      };
      const load = () => {
        const p = state.projects.find(
          (p) => p.appid === Number(g.id) && p.language === m.querySelector('#shareLang').value,
        );
        choiceInput.value = p?.choice || 'inherit';
        ownLink = String(projectForDisplay(records[g.id]).repo || '').trim();
        customLink = p?.visible || p?.progress_state === 'suspended' ? p.release_url || '' : '';
        linkMode.value = effectiveLinkChoice(p);
        updateLink();
        m.querySelector('#shareCurrent').textContent = p?.visible
          ? '当前已公开：' + (SHARE_LABELS[p.status] || p.status)
          : p?.progress_state === 'suspended'
            ? '已到期暂停公开，确认登记后可恢复'
            : '当前未公开';
      };
      load();
      if (
        validRegDraft &&
        regDraft.language === m.querySelector('#shareLang').value &&
        ['inherit', 'share', 'never'].includes(regDraft.choice) &&
        ['inherit', 'none', 'own', 'custom'].includes(regDraft.linkMode)
      ) {
        choiceInput.value = regDraft.choice;
        linkMode.value = regDraft.linkMode;
        customLink = String(regDraft.customLink || '');
        updateLink();
        draftStatus.textContent = '已恢复未确认的登记草稿；不会自动公开';
      } else if (regDraft && !validRegDraft)
        draftStatus.textContent = '服务器授权已变化，旧登记草稿未恢复；请重新核对。';
      const regCache = () => {
        if (!activeReg()) return Promise.resolve(false);
        return draftPut(regKey, {
          revision: state.revision,
          language: m.querySelector('#shareLang').value,
          choice: choiceInput.value,
          linkMode: linkMode.value,
          customLink,
        })
          .then(() => {
            if (activeReg()) draftStatus.textContent = '登记草稿已保存在本机，尚未确认公开';
            return true;
          })
          .catch(() => {
            if (activeReg()) draftStatus.textContent = '登记草稿保存失败，请保留当前窗口';
            return false;
          });
      };
      m.querySelector('#shareLang').onchange = () => {
        load();
        regCache();
      };
      linkMode.onchange = () => {
        updateLink();
        regCache();
      };
      choiceInput.onchange = () => {
        updateLink();
        regCache();
      };
      linkInput.oninput = () => {
        if (linkMode.value === 'custom') customLink = linkInput.value;
        updatePolicyHint();
        regCache();
      };
      m.querySelector('#sharePolicyCheck').onclick = async (e) => {
        if (!e.isTrusted || !activeReg() || linkRow.hidden || !linkInput.value) return;
        const raw = linkInput.value;
        try {
          const p = await sharingSession(me, (c, ss) =>
            communityRequest(c, '/rest/v1/rpc/slf_link_classify_v2', 'POST', { p_url: raw }, ss.access_token),
          );
          if (activeReg() && raw === linkInput.value && !linkRow.hidden && LINK_STATES.includes(p.state))
            policyHint.textContent =
              LINK_LABELS[p.state] + (LINK_KIND_LABELS[p.kind] ? ' · ' + LINK_KIND_LABELS[p.kind] : '');
        } catch (err) {
          if (activeReg() && raw === linkInput.value)
            policyHint.textContent = '暂无法核对；由服务器最终判断。';
        }
      };
      m.querySelector('#shareLinkCustom').onclick = (e) => {
        if (!e.isTrusted || !activeReg() || linkActions.hidden) return;
        linkMode.value = 'custom';
        updateLink();
        void regCache();
        linkInput.focus?.();
      };
      m.querySelector('#shareLinkNone').onclick = (e) => {
        if (!e.isTrusted || !activeReg() || linkActions.hidden) return;
        linkMode.value = 'none';
        updateLink();
        void regCache();
      };
      const returnToEdit = async (e) => {
        if (!e.isTrusted || !activeReg()) return;
        const lang = m.querySelector('#shareLang').value;
        if ((await regCache()) && activeReg()) await edit(g, lang);
      };
      m.querySelector('#shareLinkEdit').onclick = returnToEdit;
      m.querySelector('#regDraftDiscard').onclick = async (e) => {
        if (e.isTrusted && confirm('放弃未确认的登记草稿？')) {
          await draftPut(regKey, null);
          load();
          m.querySelector('#regDraftStatus').textContent = '已放弃登记草稿';
        }
      };
      m.querySelector('#shareClose').onclick = returnToEdit;
      m.querySelector('#shareApply').onclick = (e) => {
        if (!e.isTrusted) return;
        try {
          const choice = m.querySelector('#shareChoice').value;
          const lm = linkMode.value,
            link =
              choice === 'never'
                ? ''
                : lm === 'inherit'
                  ? linkPolicyOf(state) === 'own'
                    ? normalizedOwnLink(ownLink)
                    : ''
                  : lm === 'own'
                    ? normalizedOwnLink(ownLink)
                    : sharingLink(lm, ownLink, linkInput.value);
          const entry = sharingEntry(
            g.id,
            m.querySelector('#shareLang').value,
            projectForDisplay(records[g.id]).status,
            choice,
            link,
          );
          entry.link_choice = choice === 'never' ? 'none' : lm === 'own' ? (link ? 'custom' : 'none') : lm;
          if (state.mode === 'off' && entry.choice !== 'never') throw Error('请先在社区共享设置启用共享');
          if (
            confirm(
              '确认社区操作：AppID ' +
                entry.appid +
                ' / ' +
                entry.language +
                ' / ' +
                (SHARE_LABELS[entry.status] || '撤销') +
                ' / ' +
                entry.choice +
                (entry.release_url
                  ? ' / 提交链接 ' + entry.release_url + ' / ' + publisherLinkText(entry.release_url)
                  : ' / 不公开链接') +
                (lm === 'own' && !link ? '（个人链接为空或无效，仍登记状态）' : '') +
                '？',
            )
          )
            void submit(null, [entry]);
        } catch (err) {
          m.querySelector('#shareMsg').textContent = err.message;
        }
      };
      return;
    }
    m.innerHTML =
      '<h2>社区共享设置</h2><p>默认关闭。仅公开你确认的 AppID、目标语言、状态和可选公开身份/发布链接，不上传私人备注、游戏库或备份凭据。</p><label>共享模式 <select id="shareMode">' +
      opts(modes, state.mode) +
      '</select></label><p>按状态共享范围：</p>' +
      Object.entries(SHARE_LABELS)
        .filter(([v]) => v !== 'published')
        .map(
          ([v, t]) =>
            '<label><input type="checkbox" class="shareStatus" value="' +
            v +
            '" ' +
            ((
              v === 'completed'
                ? state.statuses.includes('completed') || state.statuses.includes('published')
                : state.statuses.includes(v)
            )
              ? 'checked'
              : '') +
            '> ' +
            esc(t) +
            (v === 'completed' &&
            state.statuses.includes('completed') !== state.statuses.includes('published')
              ? '（旧授权仅限' +
                (state.statuses.includes('completed') ? '旧已完成' : '旧已发布') +
                '；不调整则保留，重新勾选才授权全部）'
              : '') +
            '</label>',
        )
        .join('') +
      '<label>公开身份 <select id="shareIdentity">' +
      opts(
        [
          ['anonymous', '匿名'],
          ['nickname', '自定义昵称'],
          ['github', 'GitHub 用户名'],
        ],
        state.identity,
      ) +
      '</select></label><label>昵称 <input id="shareNickname" maxlength="60" value="' +
      esc(state.nickname || '') +
      '"></label><p class="muted">昵称1至30字，仅限文字、数字、空格、下划线、连字符；不可使用网址或保留管理名称。不合规旧昵称以匿名显示，可在此修改。</p><label>默认公开链接策略 <select id="shareLinkPolicy">' +
      opts(
        [
          ['none', '默认不公开链接'],
          ['own', '自动引用自己的 GitHub / 发布链接'],
          ['manual', '每次手动选择'],
        ],
        linkPolicyOf(state),
      ) +
      '</select></label><p class="muted">自动引用需要明确确认；缺少有效 HTTPS 链接时仅登记项目状态。单个项目可选择不公开或独立链接。</p><label>默认汉化目标语言 <select id="shareLang">' +
      langs +
      '</select></label><p class="muted">用于本设备批量登记及后续自动登记；单个项目可独立选择语言，修改默认值不会自动转换已有登记。</p><p>当前公开 ' +
      state.projects.filter((p) => p.visible).length +
      ' 条；未完成游戏 ' +
      progressActiveGames(state.projects) +
      '/50；授权版本 ' +
      state.revision +
      '。关闭全部共享会撤销所有已公开项目。</p><button id="shareApply">预览并确认设置</button> <button id="shareClose">返回</button>' +
      statusHtml;
    let completionTouched = false;
    const completionCheckbox = m.querySelector('.shareStatus[value="completed"]');
    if (completionCheckbox) {
      completionCheckbox.indeterminate =
        state.statuses.includes('completed') !== state.statuses.includes('published');
      completionCheckbox.onchange = () => {
        completionTouched = true;
        completionCheckbox.indeterminate = false;
      };
    }
    m.querySelector('#shareClose').onclick = communityDialog;
    m.querySelector('#shareApply').onclick = (e) => {
      if (!e.isTrusted) return;
      try {
        const settings = {
          mode: m.querySelector('#shareMode').value,
          statuses: mergedShareStatuses(
            state.statuses,
            [...m.querySelectorAll('.shareStatus:checked')].map((x) => x.value),
            completionTouched,
          ),
          identity: m.querySelector('#shareIdentity').value,
          nickname: m.querySelector('#shareNickname').value.trim(),
          link_policy: m.querySelector('#shareLinkPolicy').value,
        };
        if (
          settings.identity === 'nickname' &&
          !nicknameValid(settings.nickname) &&
          !(state.identity === 'nickname' && state.nickname === settings.nickname)
        )
          throw Error(
            '昵称须为1至30个字，仅允许文字、数字、空格、下划线及连字符，不可使用网址或保留管理名称。',
          );
        const entries = sharingPreview(records, state, settings, m.querySelector('#shareLang').value);
        const names = entries
          .map(
            (p) =>
              p.appid +
              ' ' +
              (SHARE_LABELS[p.status] || '撤销') +
              ' ' +
              p.language +
              (p.release_url ? ' · ' + p.release_url : ' · 不公开链接'),
          )
          .join('\n');
        if (
          confirm(
            '确认共享模式：' +
              settings.mode +
              '；公开身份：' +
              settings.identity +
              '；链接策略：' +
              (settings.link_policy === 'own'
                ? '授权自动引用自己的发布链接（后续修改也可能公开）'
                : settings.link_policy === 'manual'
                  ? '手动选择'
                  : '不自动公开链接') +
              '；默认目标语言：' +
              (m.querySelector('#shareLang').value === 'zh-TW' ? '繁体中文' : '简体中文') +
              '；本次登记 ' +
              entries.length +
              ' 条。\n' +
              (names || '无新增批量登记') +
              '\n设置变更可能撤销不再符合条件的项目。本次明确预览并确认的公开登记将重新计算有效期；已到期暂停的登记须单独确认。确认提交？',
          )
        )
          void submit(settings, entries);
      } catch (err) {
        m.querySelector('#shareMsg').textContent = err.message;
      }
    };
  }

  let catCache = null,
    catLookup = new Map(),
    catFailed = false,
    catBusy = false,
    catError = '',
    catRetry = 0,
    catTimer,
    catEpoch = 0,
    catAttempt = 0,
    catRestart = false;
  const CAT_CACHE_KEY = 'slf-public-catalog-v1';
  function catRefreshText() {
    return catBusy
      ? '社区索引正在检查…'
      : catCache
        ? (catFresh(catCache, catFailed) ? '社区索引已核对' : '社区索引过期') +
          ' · ' +
          beijingTime(catCache.checked) +
          (catError ? ' · ' + catError : '')
        : '社区索引未知' + (catError ? ' · ' + catError : '');
  }
  async function refreshCatalog(force = false) {
    if (!opened || catBusy || Date.now() < catRetry) return;
    const epoch = catEpoch,
      active = () => opened && epoch === catEpoch;
    catBusy = true;
    catAttempt = Date.now();
    try {
      if (!catCache && db) {
        try {
          catCache = catSnapshot(await get(CAT_CACHE_KEY));
          catLookup = catMap(catCache);
        } catch {}
      }
      if (!active()) return;
      render();
      const c = communityConfig();
      if (!c) throw Error('社区服务未配置');
      const next = await catFetchSnapshot(
        (p) => communityRequest(c, '/rest/v1/rpc/slf_catalog_page', 'POST', p),
        force ? null : catCache,
        active,
      );
      if (!active()) return;
      catCache = next;
      catLookup = catMap(next);
      catFailed = false;
      catError = '';
      if (db)
        try {
          await put(CAT_CACHE_KEY, next);
        } catch {
          catError = '本机公共缓存保存失败';
        }
    } catch (e) {
      if (active()) {
        catFailed = true;
        catError = e.message;
        catRetry = Date.now() + (e.status === 429 ? 60000 : 30000);
      }
    } finally {
      catBusy = false;
      if (opened) {
        render();
        if (catRestart) {
          catRestart = false;
          void refreshCatalog();
        }
      }
    }
  }
  function startCatalog() {
    clearInterval(catTimer);
    if (!opened) return;
    if (catBusy) catRestart = true;
    else void refreshCatalog();
    let lastFresh = catFresh(catCache, catFailed);
    catTimer = setInterval(() => {
      if (!opened) return;
      const fresh = catFresh(catCache, catFailed);
      if (fresh !== lastFresh) {
        lastFresh = fresh;
        render();
      }
      const b = sh?.getElementById('catRefresh');
      if (b) b.disabled = catBusy || Date.now() < catRetry;
      if (!catBusy && Date.now() - catAttempt >= CAT_TTL) void refreshCatalog();
    }, 15000);
  }
  function stopCatalog() {
    catEpoch++;
    catRestart = false;
    clearInterval(catTimer);
  }
  async function publicDetails(g, lang = filters.communityLang || 'all', offset = 0, version = null) {
    const me = account,
      m = modal('社区汉化 · ' + g.name, '<p id="catDetailStatus">正在核对公开登记…</p>'),
      status = m.querySelector('#catDetailStatus');
    const active = () =>
      opened &&
      me === account &&
      !sh.getElementById('dialog').hidden &&
      m.querySelector('#catDetailStatus') === status;
    try {
      const data = catLinkDetailsV3(
        await communityRequest(communityConfig(), '/rest/v1/rpc/slf_catalog_link_details_v3', 'POST', {
          p_appid: Number(g.id),
          p_language: lang === 'all' ? null : lang,
          p_offset: offset,
          p_version: version,
        }),
      );
      if (!active()) return;
      status.textContent =
        '实时公开登记 · ' +
        (lang === 'all' ? '全部语言' : sharingLanguageLabel(lang)) +
        ' · 第 ' +
        (Math.floor(offset / 100) + 1) +
        ' 页';
      const el = document.createElement('div');
      el.innerHTML =
        '<p class="muted">仅显示公开登记。允许平台不代表文件安全；未知及禁止链接不返回地址。登记不代表独占汉化权。</p>' +
        data.rows
          .map(
            (r, i) =>
              '<div class="patch"><b>' +
              esc(r.public_name || '匿名汉化者') +
              '</b><p>' +
              esc(sharingLanguageLabel(r.language)) +
              ' · ' +
              esc(CAT_LABELS[r.status]) +
              ' · 最近确认 ' +
              esc(beijingTime(r.confirmed_at)) +
              '</p>' +
              linkDisplayLines(r)
                .map((t) => '<p style="overflow-wrap:anywhere;margin:6px 0">' + esc(t) + '</p>')
                .join('') +
              (r.link_ref
                ? '<button data-inspect-link="' +
                  i +
                  '">查看完整地址</button> ' +
                  (r.has_release_page
                    ? '<button data-release-page="' + i + '">先查看发布页面（推荐）</button> '
                    : '') +
                  '<button data-open-link="' +
                  i +
                  '">' +
                  (r.link_kind === 'download' ? '仍然访问下载链接' : '访问发布链接') +
                  '</button><div data-full-address hidden><p style="overflow-wrap:anywhere;user-select:text"></p><button data-copy-address>复制完整地址</button></div>'
                : '') +
              '<p><button data-report-row="' +
              i +
              '">举报该登记</button></p></div>',
          )
          .join('') +
        (data.rows.length ? '' : '<p>当前没有公开登记，不代表没有人制作汉化。</p>') +
        '<p><button id="catDetailPrev" ' +
        (offset ? '' : 'disabled') +
        '>上一页</button> <button id="catDetailNext" ' +
        (data.more && offset < 10000 ? '' : 'disabled') +
        '>下一页</button> <button id="catDetailRefresh">重新核对</button></p><label>外链风险提醒 <select id="visitorPref"><option value="always">每次提醒（默认）</option><option value="once">每个风险平台首次提醒</option><option value="never">不再提醒普通风险链接（强制提醒不受影响）</option></select></label><p class="muted">禁止及待审核链接始终不可访问。疑似直链及未知类型每次强制提醒；推导的发布页面不代表已核实内容。</p><p id="linkFeedback" class="muted"></p>';
      m.append(el);
      void bindVisitorPref(el.querySelector('#visitorPref'), active);
      for (const b of el.querySelectorAll('[data-open-link],[data-inspect-link],[data-release-page]'))
        b.onclick = async (e) => {
          if (!e.isTrusted || !active() || b.disabled) return;
          const r = data.rows[Number(b.dataset.openLink ?? b.dataset.inspectLink ?? b.dataset.releasePage)];
          if (!r?.link_ref) return;
          const mode = b.hasAttribute('data-inspect-link')
              ? 'inspect'
              : b.hasAttribute('data-release-page')
                ? 'release'
                : 'open',
            full = b.closest('.patch').querySelector('[data-full-address]');
          if (mode === 'inspect' && !full.hidden) {
            full.hidden = true;
            full.querySelector('p').textContent = '';
            b.textContent = '查看完整地址';
            return;
          }
          b.disabled = true;
          try {
            const value = await openCommunityLink(
              r.link_ref,
              active,
              el.querySelector('#linkFeedback'),
              mode,
            );
            if (mode === 'inspect' && value && active()) {
              full.querySelector('p').textContent = value;
              full.hidden = false;
              b.textContent = '收起地址';
            }
          } finally {
            b.disabled = false;
          }
        };
      for (const b of el.querySelectorAll('[data-copy-address]'))
        b.onclick = async (e) => {
          if (!e.isTrusted || !active()) return;
          const full = b.closest('[data-full-address]');
          if (full.hidden) return;
          try {
            await navigator.clipboard.writeText(full.querySelector('p').textContent);
            if (active()) el.querySelector('#linkFeedback').textContent = '已复制地址；请自行核实来源。';
          } catch {
            if (active())
              el.querySelector('#linkFeedback').textContent = '浏览器不允许复制，请手动选择地址。';
          }
        };
      for (const b of el.querySelectorAll('[data-report-row]'))
        b.onclick = (e) => {
          if (e.isTrusted && active())
            reportDialog(g, data.rows[Number(b.dataset.reportRow)], lang, offset, data.version);
        };
      el.querySelector('#catDetailPrev').onclick = () =>
        void publicDetails(g, lang, Math.max(0, offset - 100), data.version);
      el.querySelector('#catDetailNext').onclick = () =>
        void publicDetails(g, lang, offset + 100, data.version);
      el.querySelector('#catDetailRefresh').onclick = () => void publicDetails(g, lang);
    } catch (e) {
      if (active()) {
        status.textContent = e.message + '；无法确认当前公开状态。';
        const b = document.createElement('button');
        b.textContent = '重新核对';
        b.onclick = () => void publicDetails(g, lang);
        m.append(b);
      }
    }
  }

  async function reportDialog(g, r, lang, offset, version) {
    if (!r || !validLinkRef(r.report_ref)) return;
    const me = account,
      back = () => void publicDetails(g, lang, offset, version),
      m = modal(
        '举报社区登记 · ' + g.name,
        '<p>' +
          esc(r.public_name || '匿名汉化者') +
          ' · ' +
          esc(sharingLanguageLabel(r.language)) +
          ' · ' +
          esc(CAT_LABELS[r.status]) +
          '</p><p class="muted">需登录 GitHub 社区账号。举报针对当前登记版本，每日最多10条（北京时间08:00重置）。说明仅授权管理人员可见，不会因举报数量自动处罚。请勿填写密码、私人信息或下载提取码。</p><label>举报原因 <select id="reportReason"><option value="">请选择</option>' +
          Object.entries(REPORT_REASONS)
            .map(([k, v]) => '<option value="' + esc(k) + '">' + esc(v) + '</option>')
            .join('') +
          '</select></label><label>情况说明 / 证据文字（最多1000字；其他原因必填）<textarea id="reportDescription" maxlength="1000" rows="4" placeholder="请简述可核实的情况，不上传附件"></textarea></label><p id="reportMsg" role="status">正在核对登录…</p><button id="reportSend" disabled>确认提交举报</button> <button id="reportLogin" hidden>社区账号与登录</button>',
        back,
      ),
      msg = m.querySelector('#reportMsg'),
      btn = m.querySelector('#reportSend'),
      login = m.querySelector('#reportLogin'),
      active = () =>
        opened &&
        me === account &&
        !sh.getElementById('dialog').hidden &&
        m.querySelector('#reportMsg') === msg;
    let uid;
    login.onclick = (e) => {
      if (e.isTrusted && active()) communityDialog();
    };
    try {
      uid = await sharingSession(me, (c, s) => s.uid);
      if (!active()) return;
      btn.disabled = false;
      msg.textContent = '请核实举报对象及原因后提交。';
    } catch (e) {
      if (active()) {
        msg.textContent = e.message;
        login.hidden = false;
      }
      return;
    }
    btn.onclick = async (e) => {
      if (!e.isTrusted || !active() || btn.disabled) return;
      let payload;
      try {
        payload = reportPayload(
          r.report_ref,
          m.querySelector('#reportReason').value,
          m.querySelector('#reportDescription').value,
        );
      } catch (err) {
        msg.textContent = err.message;
        return;
      }
      if (!confirm('确认提交对该登记版本的举报？')) return;
      btn.disabled = true;
      try {
        const raw = await sharingSession(me, (c, s) => {
          if (!active() || s.uid !== uid) throw Error('账号或窗口已变化，请重新核对');
          return communityRequest(c, '/rest/v1/rpc/slf_report_submit', 'POST', payload, s.access_token);
        });
        reportAccepted(raw);
        if (active()) {
          msg.textContent = '举报已提交。系统按同一登记版本合并案件，不代表已认定违规。';
          m.querySelector('#reportReason').disabled = true;
          m.querySelector('#reportDescription').disabled = true;
        }
      } catch (err) {
        if (active()) {
          msg.textContent =
            err.status === 409
              ? '该版本已举报或案件已关闭，请勿重复提交。'
              : err.status === 404
                ? '登记已变化或撤销，请返回重新核对。'
                : err.status === 429
                  ? '举报达到频率或每日上限，请稍后再试。'
                  : err.status === 400
                    ? '举报参数无效，或不能举报自己的登记。'
                    : err.message;
          btn.disabled = false;
        }
      }
    };
  }

  let linkRules = null,
    linkRulesAt = 0;
  async function refreshLinkRules() {
    try {
      linkRules = cleanLinkRules(
        await communityRequest(communityConfig(), '/rest/v1/rpc/slf_link_rules', 'POST', {}),
      );
      linkRulesAt = Date.now();
      return linkRules;
    } catch {
      linkRules = null;
      return null;
    }
  }
  function publisherLinkText(raw) {
    if (!raw) return '';
    if (!linkHost(raw)) return '链接格式不符合公开要求；仍可登记汉化状态。';
    return '域名、路径和下载类型由服务器核对；未知或禁止链接不公开地址，登记状态不受影响。';
  }
  async function openCommunityLink(ref, active, feedback, mode = 'open') {
    if (!validLinkRef(ref) || !active()) return;
    try {
      const release = mode === 'release';
      const raw = await communityRequest(
        communityConfig(),
        release ? '/rest/v1/rpc/slf_catalog_release_page_v2' : '/rest/v1/rpc/slf_catalog_open_link_v2',
        'POST',
        { p_ref: ref },
      );
      const link = release ? resolvedReleasePage(raw) : resolvedLinkV2(raw);
      if (!active()) return;
      if (mode === 'inspect') return link.url;
      let pref = cleanVisitorPref(null);
      try {
        pref = cleanVisitorPref(await GM_getValue(LINK_PREF_KEY, null));
      } catch {}
      if (!active()) return;
      if (visitorNeedsWarning(link, pref)) {
        if (!confirm(visitorWarning(link))) return;
        if (pref.mode === 'once') {
          pref.seen = [...new Set([...pref.seen, link.domain])].slice(-200);
          try {
            await GM_setValue(LINK_PREF_KEY, pref);
          } catch {}
        }
      }
      if (!active()) return;
      GM_openInTab(link.url, { active: true, insert: true });
      feedback.textContent = '已请求打开 ' + link.domain + '；请自行核实第三方资源。';
    } catch (e) {
      if (active()) feedback.textContent = '链接暂不可访问：' + e.message + '；请重新核对登记。';
    }
  }
  async function bindVisitorPref(el, active) {
    let pref = cleanVisitorPref(null);
    try {
      pref = cleanVisitorPref(await GM_getValue(LINK_PREF_KEY, null));
    } catch {}
    if (!active()) return;
    el.value = pref.mode;
    el.onchange = async (e) => {
      if (!e.isTrusted || !active()) return;
      const next = cleanVisitorPref({ ...pref, mode: el.value });
      try {
        await GM_setValue(LINK_PREF_KEY, next);
        pref = next;
      } catch {
        el.value = pref.mode;
      }
    };
  }

  let communityBusy = false,
    communityProbeRetryUntil = 0;
  const communitySessionKey = (me) => 'slf-community-session-v1:' + me;
  function communityRequest(c, path, method = 'GET', body, access) {
    if (!communityConfig(c.url, c.key) || !communityRoute(path, method)) throw Error('拒绝未授权社区接口');
    return new Promise((resolve, reject) => {
      let done = false,
        req,
        timer;
      const finish = (fn, v) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        fn(v);
      };
      const fail = () => finish(reject, Error('社区服务不可达或连接超时；本地功能不受影响'));
      timer = setTimeout(() => {
        fail();
        try {
          req?.abort();
        } catch {}
      }, 25000);
      const headers = { apikey: c.key, Accept: 'application/json', 'Content-Type': 'application/json' };
      if (access) headers.Authorization = 'Bearer ' + access;
      try {
        req = GM_xmlhttpRequest({
          method,
          url: c.url + path,
          anonymous: true,
          redirect: 'error',
          headers,
          data: body === undefined ? undefined : JSON.stringify(body),
          timeout: 20000,
          onload: (r) => {
            try {
              if (
                !r.finalUrl ||
                new URL(r.finalUrl).origin !== c.url ||
                new URL(r.finalUrl).pathname !== new URL(c.url + path).pathname
              )
                throw Error('拒绝非预期社区响应');
              const status = Number(r.status);
              if (status < 200 || status >= 300) {
                const e = Error(
                  status === 401
                    ? '社区认证失效，请重新登录'
                    : status === 429
                      ? '社区服务限流，请稍后重试'
                      : status === 403
                        ? '社区操作受限或权限不足，请查看社区通知与申诉'
                        : '社区服务 HTTP ' + status,
                );
                e.status = status;
                try {
                  const raw = JSON.parse(r.responseText);
                  if (raw?.message === 'Active community game limit reached')
                    e.message = '公开未完成游戏已达50款，请先完成或撤销部分登记；同一游戏不同语言只计一款。';
                  if (raw?.message === 'No eligible community registration to confirm')
                    e.message = '没有可确认的已授权登记，请重新核对。';
                  e.serverMessage = typeof raw?.message === 'string' ? raw.message.slice(0, 200) : '';
                } catch {}
                finish(reject, e);
                return;
              }
              if (status === 204) {
                finish(resolve, null);
                return;
              }
              if (typeof r.responseText !== 'string' || r.responseText.length > 500000)
                throw Error('社区响应过大');
              finish(resolve, JSON.parse(r.responseText));
            } catch (e) {
              finish(reject, Error('社区响应无法验证'));
            }
          },
          onerror: fail,
          ontimeout: fail,
          onabort: fail,
        });
      } catch {
        fail();
      }
    });
  }
  function communityLock(fn) {
    return navigator.locks?.request
      ? navigator.locks.request('slf-community-auth-v1', { mode: 'exclusive' }, fn)
      : fn();
  }
  function communityCheckAccount(me) {
    if (!me || account !== me || !storageReady || currentSteamID() !== me)
      throw Error('请先完成 Steam 账户识别');
  }
  function communityStatus(msg) {
    const el = sh?.getElementById('communityStatus');
    if (el) el.textContent = msg;
  }
  async function communityStartLogin(me) {
    const c = communityConfig();
    if (!c) throw Error('社区服务尚未部署');
    communityCheckAccount(me);
    return communityLock(async () => {
      communityCheckAccount(me);
      const old = await GM_getValue(COMMUNITY_PENDING, null);
      if (communityValidPending(old) && !confirm('已有社区登录正在进行，是否取消并重新开始？')) return;
      const pkce = await communityPKCE(),
        pending = {
          me,
          id: communityB64(crypto.getRandomValues(new Uint8Array(24))),
          verifier: pkce.verifier,
          created: Date.now(),
          project: c.url,
        };
      await GM_setValue(COMMUNITY_RESULT, null);
      await GM_setValue(COMMUNITY_PENDING, pending);
      GM_openInTab(communityAuthorize(c, pkce.challenge), { active: true, insert: true });
      communityStatus(
        '请在新标签页完成 GitHub 登录，再返回本窗口点击「核对登录 / 刷新」。未授权任何项目共享。',
      );
    });
  }
  async function communityConsume(me, c) {
    const p = await GM_getValue(COMMUNITY_PENDING, null),
      r = await GM_getValue(COMMUNITY_RESULT, null);
    if (
      !communityValidPending(p) ||
      p.me !== me ||
      p.project !== c.url ||
      !r ||
      r.id !== p.id ||
      r.project !== c.url ||
      !Number.isFinite(r.created) ||
      r.created > Date.now() ||
      Date.now() - r.created >= COMMUNITY_TTL
    )
      return;
    const session = communitySession(r.session);
    await communityRequest(c, '/auth/v1/user', 'GET', undefined, session.access_token).then((u) =>
      communityUser(u, session.uid),
    );
    communityCheckAccount(me);
    const latest = await GM_getValue(COMMUNITY_PENDING, null);
    if (!communityValidPending(latest) || latest.id !== p.id) throw Error('登录流程已取消或过期');
    await GM_setValue(communitySessionKey(me), { project: c.url, session });
    await GM_setValue(COMMUNITY_PENDING, null);
    await GM_setValue(COMMUNITY_RESULT, null);
  }
  async function communityCurrent(me, c) {
    communityCheckAccount(me);
    await communityConsume(me, c);
    const raw = await GM_getValue(communitySessionKey(me), null);
    if (!raw || raw.project !== c.url) return null;
    let session = raw.session;
    if (!session || !session.uid || !session.refresh_token) {
      await GM_setValue(communitySessionKey(me), null);
      return null;
    }
    if (Number(session.expires_at) * 1000 <= Date.now() + 60000) {
      try {
        const fresh = communitySession(
          await communityRequest(c, '/auth/v1/token?grant_type=refresh_token', 'POST', {
            refresh_token: session.refresh_token,
          }),
        );
        if (fresh.uid !== session.uid) throw Error('社区账号变化，拒绝恢复会话');
        communityCheckAccount(me);
        await GM_setValue(communitySessionKey(me), { project: c.url, session: fresh });
        session = fresh;
      } catch (e) {
        if ([400, 401, 403].includes(e.status)) {
          await GM_setValue(communitySessionKey(me), null);
        }
        throw e;
      }
    } else session = communitySession(session);
    try {
      communityUser(
        await communityRequest(c, '/auth/v1/user', 'GET', undefined, session.access_token),
        session.uid,
      );
      return session;
    } catch (e) {
      if (e.status === 401) await GM_setValue(communitySessionKey(me), null);
      throw e;
    }
  }
  async function communityLogout(me) {
    stopGovernancePoll();
    const c = communityConfig();
    if (!c) return;
    communityCheckAccount(me);
    return communityLock(async () => {
      const p = await GM_getValue(COMMUNITY_PENDING, null);
      if (p?.me === me) {
        await GM_setValue(COMMUNITY_PENDING, null);
        await GM_setValue(COMMUNITY_RESULT, null);
      }
      const raw = await GM_getValue(communitySessionKey(me), null);
      await GM_setValue(communitySessionKey(me), null);
      try {
        if (raw?.project === c.url && raw.session?.access_token)
          await communityRequest(
            c,
            '/auth/v1/logout?scope=local',
            'POST',
            undefined,
            raw.session.access_token,
          );
        communityStatus('已退出社区账号；私人备份和本地记录不受影响。');
      } catch {
        communityStatus(
          '已清除本机社区会话；服务端注销未确认，请在恢复网络后重新登录并注销；原会话可能仍有效至到期。',
        );
      }
    });
  }
  async function communityProbe(me) {
    if (Date.now() < communityProbeRetryUntil)
      throw Error('社区查询暂时限流，请60秒后重试；本地功能不受影响');
    const c = communityConfig();
    if (!c) throw Error('社区服务尚未部署');
    return communityLock(async () => {
      const session = await communityCurrent(me, c);
      const rows = await communityRequest(
        c,
        '/rest/v1/rpc/slf_community_index',
        'POST',
        { p_after_appid: 0, p_limit: 20 },
        session?.access_token,
      );
      if (!Array.isArray(rows)) throw Error('公共索引响应无效');
      if (!session) {
        communityStatus('未登录 · 公共只读接口正常（本页 ' + rows.length + ' 条）。未上传任何私人记录。');
        return;
      }
      const profile = await communityRequest(
        c,
        '/rest/v1/rpc/slf_community_me',
        'POST',
        {},
        session.access_token,
      );
      if (!profile || profile.authenticated !== true) throw Error('社区账号验证失败');
      communityStatus(
        'GitHub 社区账号已验证 · 公共接口正常（本页 ' + rows.length + ' 条）· 可进入社区共享设置核对授权。',
      );
    });
  }

  async function mySharingDialog(view = 'public') {
    const me = account,
      m = modal('我的社区登记', '<p id="myShareStatus">正在读取服务器登记…</p>', communityDialog),
      status = m.querySelector('#myShareStatus');
    const active = () =>
      account === me &&
      opened &&
      !sh.getElementById('dialog').hidden &&
      m.querySelector('#myShareStatus') === status;
    try {
      const { state, uid } = await sharingSession(me, async (c, s) => ({
        uid: s.uid,
        state: await communityRequest(c, '/rest/v1/rpc/slf_sharing_state', 'POST', {}, s.access_token),
      }));
      const d = await GM_getValue(sharingDeviceKey(me), null);
      if (!active()) return;
      const projects = state.projects || [],
        groups = sharingGroups(projects),
        stats = sharingGroupStats(groups),
        pending = d?.uid === uid ? d : null;
      const gameName = (id) => games.find((g) => Number(g.id) === id)?.name || 'AppID ' + id,
        choiceLabel = (p) =>
          ({ inherit: '遵循全局', share: '主动共享', never: '始终不共享' })[p.choice] || '未知',
        pendingRevoke = (p) =>
          !!pending?.revokeAll ||
          !!pending?.revokes?.some((e) => e.appid === p.appid && e.language === p.language);
      status.textContent =
        '已公开 ' +
        stats.publicGames +
        ' 款游戏 / ' +
        stats.publicRows +
        ' 条语言登记 · 未公开 ' +
        stats.hiddenGames +
        ' 款游戏 · 本机待同步 ' +
        (pending?.ids?.length || 0) +
        ' 项 · ' +
        (pending?.revokeAll ? '全部待撤销' : (pending?.revokes?.length || 0) + ' 条待撤销');
      const list = document.createElement('div');
      list.innerHTML =
        '<p id="myShareFeedback" class="muted">' +
        esc(sharingDeviceStatus(d, uid)) +
        '</p><p>按游戏分组；已公开任一语言的游戏归入已公开分类，其他语言在该游戏下查看。保护标记不计入普通游戏数量。旧记录若无法核实是否曾公开，保留在保护标记 / 历史待核实中。链接仅显示文本，尚无恶意链接检测。</p><div class="myShareTools"><button data-view="public">已公开（' +
        stats.publicGames +
        '款）</button> <button data-view="hidden" title="未公开 / 已撤销">未公开（' +
        stats.hiddenGames +
        '款）</button> <button data-view="all">全部（' +
        stats.allGames +
        '款）</button> <button data-view="protection" title="保护标记 / 历史待核实">保护记录（' +
        stats.protectionRows +
        '条）</button> <button id="myShareRefresh">刷新</button> <button id="myShareProgress">项目进度确认</button></div><div id="myShareRows"></div>';
      m.append(list);
      const rows = list.querySelector('#myShareRows'),
        feedback = list.querySelector('#myShareFeedback');
      const row = (p) => {
        const i = projects.indexOf(p),
          protection = sharingProtection(p),
          pendingNow = pendingRevoke(p),
          label =
            p.progress_state === 'suspended'
              ? '已到期暂停公开'
              : p.visible
                ? '已公开'
                : protection
                  ? p.ever_public === false
                    ? '仅保护标记（从未公开）'
                    : '旧撤销标记（公开历史待核实）'
                  : p.ever_public === true
                    ? '已撤销 / 未公开'
                    : '未公开';
        return (
          '<div class="myShareLang"><b>' +
          esc(sharingLanguageLabel(p.language)) +
          '</b><p>' +
          esc(label) +
          ' · ' +
          esc(choiceLabel(p)) +
          (protection ? '' : ' · ' + esc(SHARE_LABELS[p.status] || p.status)) +
          (pendingNow ? ' · 待撤销' : '') +
          '</p>' +
          (p.visible
            ? '<p>公开身份：' +
              esc(p.public_name || '匿名') +
              ' · 链接：' +
              esc(p.release_url || '无') +
              '</p>'
            : '') +
          '<button data-my-edit="' +
          i +
          '" ' +
          (!records[p.appid] || records[p.appid].deleted || pendingNow ? 'disabled' : '') +
          '>编辑此语言登记</button> ' +
          (!p.visible && p.choice === 'never'
            ? '<button disabled>已保护 / 撤销</button>'
            : '<button data-my-revoke="' +
              i +
              '" ' +
              (pendingNow ? 'disabled' : '') +
              '>' +
              (pendingNow ? '待撤销' : '撤销此语言登记') +
              '</button>') +
          '</div>'
        );
      };
      const show = () => {
        for (const b of list.querySelectorAll('[data-view]')) {
          b.classList.toggle('active', b.dataset.view === view);
          b.setAttribute('aria-pressed', String(b.dataset.view === view));
        }
        rows.innerHTML =
          groups
            .filter((g) =>
              view === 'protection'
                ? g.protection.length
                : view === 'all'
                  ? g.public.length || g.hidden.length
                  : view === 'public'
                    ? g.public.length
                    : !g.public.length && g.hidden.length,
            )
            .map(
              (g) =>
                '<div class="patch myShareGame"><b>' +
                esc(gameName(g.appid)) +
                '</b><p class="muted">AppID ' +
                g.appid +
                '</p>' +
                sharingGroupBody(g, view, row) +
                '</div>',
            )
            .join('') || '<p>此分类暂无登记。</p>';
        for (const b of rows.querySelectorAll('[data-my-edit]'))
          b.onclick = (e) => {
            if (!e.isTrusted || !active()) return;
            const p = projects[Number(b.dataset.myEdit)];
            if (p && records[p.appid] && !records[p.appid].deleted)
              void sharingDialog(
                games.find((g) => Number(g.id) === p.appid) || { id: p.appid, name: gameName(p.appid) },
                p.language,
              );
          };
        for (const b of rows.querySelectorAll('[data-my-revoke]'))
          b.onclick = async (e) => {
            if (!e.isTrusted || !active()) return;
            const p = projects[Number(b.dataset.myRevoke)];
            if (!p || pendingRevoke(p) || (!p.visible && p.choice === 'never')) return;
            b.disabled = true;
            try {
              await sharingQueueRevoke({ id: p.appid }, p.language, uid);
              if (active()) await mySharingDialog(view);
            } catch (err) {
              if (active()) feedback.textContent = err.message;
            } finally {
              b.disabled = false;
            }
          };
      };
      for (const b of list.querySelectorAll('[data-view]'))
        b.onclick = () => {
          view = b.dataset.view;
          show();
        };
      list.querySelector('#myShareRefresh').onclick = () => void mySharingDialog(view);
      list.querySelector('#myShareProgress').onclick = (e) => {
        if (e.isTrusted && active()) void progressDialog();
      };
      show();
    } catch (e) {
      if (active()) status.textContent = e.message + '；无法确认当前公开状态。';
    }
  }

  let governancePollTimer = null,
    governancePollEpoch = 0,
    governancePollBusy = false,
    governancePollAccount = '',
    governanceSessionListener = null,
    governanceWatchAccount = '';
  function unwatchGovernanceSession() {
    if (governanceSessionListener != null && typeof GM_removeValueChangeListener === 'function')
      GM_removeValueChangeListener(governanceSessionListener);
    governanceSessionListener = null;
    governanceWatchAccount = '';
  }
  function watchGovernanceSession(me) {
    if (governanceWatchAccount === me) return;
    unwatchGovernanceSession();
    governanceWatchAccount = me;
    if (typeof GM_addValueChangeListener !== 'function') return;
    governanceSessionListener = GM_addValueChangeListener(
      communitySessionKey(me),
      (_key, old, next, remote) => {
        if (!remote || !opened || account !== me || old?.session?.uid === next?.session?.uid) return;
        stopGovernancePoll();
        if (
          sh?.getElementById('govStatus') ||
          sh?.getElementById('progressStatus') ||
          sh?.getElementById('myShareStatus') ||
          sh?.getElementById('shareMsg')
        )
          closeModal();
        if (next?.session?.uid) startGovernancePoll(true);
      },
    );
  }
  function clearGovernanceDisplay() {
    const b = sh?.getElementById('mainGovernance'),
      toast = sh?.getElementById('governanceToast');
    if (b) {
      b.textContent = '社区通知';
      b.title = '登录社区后显示未读通知及进度提醒';
    }
    if (toast) toast.hidden = true;
  }
  function stopGovernancePoll() {
    clearTimeout(governancePollTimer);
    governancePollTimer = null;
    governancePollEpoch++;
    governancePollAccount = '';
    clearGovernanceDisplay();
  }
  function startGovernancePoll(force = false) {
    if (!opened || !storageReady || !account) return;
    watchGovernanceSession(account);
    if (governancePollAccount === account && !force) return;
    clearTimeout(governancePollTimer);
    governancePollAccount = account;
    const me = account,
      epoch = ++governancePollEpoch;
    void pollGovernance(me, epoch);
  }
  async function pollGovernance(me, epoch) {
    const active = () =>
      opened &&
      storageReady &&
      account === me &&
      governancePollEpoch === epoch &&
      governancePollAccount === me;
    if (!active()) return;
    if (governancePollBusy) {
      governancePollTimer = setTimeout(() => void pollGovernance(me, epoch), 2000);
      return;
    }
    governancePollBusy = true;
    try {
      const cached = await GM_getValue(communitySessionKey(me), null);
      if (!active()) return;
      if (!cached?.session?.uid) {
        stopGovernancePoll();
        return;
      }
      const { uid, data } = await sharingSession(me, async (c, session) => ({
        uid: session.uid,
        data: noticeSummary(
          await communityRequest(c, '/rest/v1/rpc/slf_my_notice_summary', 'POST', {}, session.access_token),
        ),
      }));
      if (!active() || uid !== cached.session.uid) return;
      const key = 'slf-community-notice-seen-v1:' + me + ':' + uid;
      const readSeen = async () => {
        if (!active()) return [];
        const prev = await GM_getValue(key, []),
          delta = noticeEventDelta(prev, data);
        if (!active()) return [];
        await GM_setValue(key, delta.seen);
        return delta.fresh;
      };
      let fresh = [];
      try {
        fresh = navigator.locks?.request
          ? await navigator.locks.request(key, { mode: 'exclusive' }, readSeen)
          : await readSeen();
      } catch {
        /* Keep unread count visible; suppress pop-up when dedup storage is unavailable. */
      }
      const current = await GM_getValue(communitySessionKey(me), null);
      if (!active() || current?.session?.uid !== uid) return;
      const b = sh.getElementById('mainGovernance');
      b.textContent =
        '社区通知' +
        (data.unread ? '（' + data.unread + '未读）' : '') +
        (data.progress.length ? ' · ' + data.progress.length + '待确认' : '');
      b.title =
        '未读通知 ' +
        data.unread +
        ' 条；进度提醒 ' +
        data.progress.length +
        ' 条；未完成公开游戏 ' +
        data.active_games +
        '/50';
      if (fresh.length) {
        const toast = sh.getElementById('governanceToast');
        toast.querySelector('span').textContent = '收到新的社区通知或项目进度提醒，请查看。';
        toast.hidden = false;
      }
    } catch (e) {
      if (active() && e.status === 401) {
        stopGovernancePoll();
        return;
      }
      if (active()) {
        const b = sh.getElementById('mainGovernance');
        b.title = '暂无法核对最新社区通知，请手动打开查看；私人功能不受影响。';
      }
    } finally {
      governancePollBusy = false;
      if (active()) governancePollTimer = setTimeout(() => void pollGovernance(me, epoch), PROGRESS_INTERVAL);
    }
  }
  async function confirmRegistration(me, uid, revision, p) {
    const run = async () => {
      const d = await GM_getValue(sharingDeviceKey(me), null);
      if (sharingPending(d)) throw Error('存在待撤销请求，请先完成撤销。');
      if (!opened || account !== me) throw Error('窗口已关闭或账号变化');
      const entries = [{ appid: p.appid, language: p.language }],
        next = await sharingSession(me, (c, s) => {
          if (s.uid !== uid) throw Error('社区账号已变化，请重新核对。');
          return communityRequest(
            c,
            '/rest/v1/rpc/slf_progress_confirm',
            'POST',
            { p_revision: revision, p_entries: entries },
            s.access_token,
          );
        });
      try {
        await sharingRemember(me, uid, next, null, null, entries, revision);
      } catch {
        sharingReport('已确认进度，但本机授权缓存保存失败，请重新核对。');
      }
      return next;
    };
    return navigator.locks?.request ? sharingDeviceLock(me, run) : run();
  }
  async function progressDialog() {
    const me = account,
      m = modal(
        '社区登记进度确认',
        '<p id="progressStatus">正在核对登记期限…</p>',
        () => void governanceDialog(),
      ),
      msg = m.querySelector('#progressStatus'),
      active = () =>
        opened &&
        account === me &&
        !sh.getElementById('dialog').hidden &&
        m.querySelector('#progressStatus') === msg;
    try {
      const { uid, state } = await sharingSession(me, async (c, s) => ({
        uid: s.uid,
        state: await communityRequest(c, '/rest/v1/rpc/slf_sharing_state', 'POST', {}, s.access_token),
      }));
      if (!active()) return;
      const items = (state.projects || [])
        .filter(
          (p) =>
            p.consented_visible === true &&
            p.progress_due_at &&
            ['soon', 'due', 'suspended', 'current'].includes(p.progress_state),
        )
        .sort((a, b) => Date.parse(a.progress_due_at) - Date.parse(b.progress_due_at));
      msg.textContent =
        '公开未完成游戏 ' + progressActiveGames(state.projects) + '/50（同一游戏不同语言只计一款）。';
      const p = document.createElement('div');
      p.innerHTML =
        '<p>待汉化30天，汉化中/待测试90天，已完成长期有效（从未完成状态转入时须主动确认）。到期后7天宽限，结束后暂停公开；普通自动同步不延长期限。确认当前登记内容可续期或恢复公开。已撤销登记须重新授权。</p><p>同一游戏允许多人登记，不独占汉化权。</p><button id="progressRefresh">重新核对</button><p id="progressFeedback" role="status"></p>' +
        (items.length
          ? items
              .map(
                (r, i) =>
                  '<div class="myShareLang"><b>' +
                  esc(games.find((g) => Number(g.id) === r.appid)?.name || 'AppID ' + r.appid) +
                  ' · ' +
                  esc(sharingLanguageLabel(r.language)) +
                  '</b><p>' +
                  esc(SHARE_LABELS[r.status] || r.status) +
                  ' · ' +
                  esc(PROGRESS_LABELS[r.progress_state]) +
                  '</p><p>确认期限：' +
                  esc(beijingTime(r.progress_due_at)) +
                  ' · 暂停时间：' +
                  esc(beijingTime(r.progress_suspend_at)) +
                  '</p><p>公开身份：' +
                  esc(r.public_name || '匿名') +
                  ' · 已授权候选链接：' +
                  esc(r.release_url || '无') +
                  '</p><button data-progress-confirm="' +
                  i +
                  '">' +
                  (r.progress_state === 'suspended' ? '确认并恢复公开' : '确认当前进度') +
                  '</button></div>',
              )
              .join('')
          : '<p>暂无需要定期确认的已授权登记。</p>');
      m.append(p);
      let busy = false;
      const feedback = p.querySelector('#progressFeedback');
      p.querySelector('#progressRefresh').onclick = (e) => {
        if (e.isTrusted && !busy && active()) void progressDialog();
      };
      for (const b of p.querySelectorAll('[data-progress-confirm]'))
        b.onclick = async (e) => {
          if (!e.isTrusted || busy || !active()) return;
          const r = items[Number(b.dataset.progressConfirm)];
          if (!r) return;
          if (
            !confirm(
              '确认当前登记：AppID ' +
                r.appid +
                ' / ' +
                sharingLanguageLabel(r.language) +
                ' / ' +
                (SHARE_LABELS[r.status] || r.status) +
                ' / ' +
                (r.public_name || '匿名') +
                ' / ' +
                (r.release_url || '无公开链接') +
                '？' +
                (r.progress_state === 'suspended'
                  ? '确认后将在符合权限及名额的情况下恢复公开。'
                  : '确认后重新计算期限。'),
            )
          )
            return;
          busy = true;
          b.disabled = true;
          feedback.textContent = '正在提交…';
          try {
            await confirmRegistration(me, uid, state.revision, r);
            if (active()) {
              startGovernancePoll(true);
              await progressDialog();
            }
          } catch (err) {
            if (active()) feedback.textContent = err.message;
          } finally {
            busy = false;
            b.disabled = false;
          }
        };
    } catch (err) {
      if (active()) msg.textContent = err.message;
    }
  }

  async function refreshGovernanceBadge(me, btn) {
    if (!btn) return;
    try {
      const data = await sharingSession(me, async (c, s) =>
        governanceData(
          await communityRequest(
            c,
            '/rest/v1/rpc/slf_my_governance',
            'POST',
            { p_offset: 0 },
            s.access_token,
          ),
        ),
      );
      if (account === me && sh.getElementById('myGovernance') === btn) {
        btn.textContent =
          '社区通知与申诉' +
          (data.unread ? '（' + data.unread + '条未读）' : '') +
          (data.active.length ? ' · 有生效限制' : '');
      }
    } catch {}
  }
  async function governanceDialog(offset = 0) {
    const me = account,
      m = modal('社区通知与申诉', '<p id="govStatus">正在核对社区通知…</p>', communityDialog),
      msg = m.querySelector('#govStatus');
    const active = () =>
      opened &&
      account === me &&
      !sh.getElementById('dialog').hidden &&
      m.querySelector('#govStatus') === msg;
    let uid;
    try {
      const result = await sharingSession(me, async (c, s) => ({
        uid: s.uid,
        data: governanceData(
          await communityRequest(
            c,
            '/rest/v1/rpc/slf_my_governance',
            'POST',
            { p_offset: offset },
            s.access_token,
          ),
        ),
      }));
      uid = result.uid;
      if (!active()) return;
      const d = result.data;
      msg.textContent =
        '未读 ' +
        d.unread +
        ' 条 · 生效限制 ' +
        d.active.length +
        ' 项。仅社区功能受限；私人记录、Steam 查询、私人云备份不受影响。';
      const section = document.createElement('div'),
        expiry = (x) => (x.ends_at ? beijingTime(x.ends_at) : x.scope === 'warning' ? '无功能限制' : '永久');
      section.innerHTML =
        '<p class="muted">到期自动解除限制，但已移除的链接或登记不会自动恢复，须重新明确授权。你仍可撤销公开登记并申诉。每项处罚可申诉一次。</p><p><button id="govProgress">查看项目进度确认 / 到期提醒</button></p><h3>当前生效限制</h3>' +
        (d.active.length
          ? d.active
              .map((x) => '<p>' + esc(GOVERNANCE_SCOPES[x.scope]) + ' · 至 ' + esc(expiry(x)) + '</p>')
              .join('')
          : '<p>无生效限制。</p>') +
        '<h3>社区通知</h3>' +
        (d.notices.length
          ? d.notices
              .map(
                (x, i) =>
                  '<div class="myShareLang"><b>' +
                  esc(NOTICE_KINDS[x.kind]) +
                  (x.read_at ? ' · 已读' : ' · 未读') +
                  '</b><p>' +
                  esc(beijingTime(x.created_at)) +
                  '</p><p style="white-space:pre-wrap;overflow-wrap:anywhere">' +
                  esc(x.message) +
                  '</p>' +
                  (!x.read_at ? '<button data-gov-read="' + i + '">标记已读</button>' : '') +
                  '</div>',
              )
              .join('')
          : '<p>本页没有通知。</p>') +
        '<h3>处罚及申诉记录</h3>' +
        (d.sanctions.length
          ? d.sanctions
              .map(
                (x, i) =>
                  '<div class="myShareLang"><b>' +
                  esc(GOVERNANCE_SCOPES[x.scope]) +
                  ' · ' +
                  esc(GOVERNANCE_STATES[x.state]) +
                  '</b><p>' +
                  esc(beijingTime(x.issued_at)) +
                  ' · 期限：' +
                  esc(expiry(x)) +
                  '</p><p style="white-space:pre-wrap;overflow-wrap:anywhere">理由：' +
                  esc(x.reason) +
                  '</p>' +
                  (x.lifted_at
                    ? '<p>解除：' + esc(beijingTime(x.lifted_at)) + ' · ' + esc(x.lift_reason || '') + '</p>'
                    : '') +
                  (x.appeal_state
                    ? '<p>申诉：' +
                      esc(APPEAL_STATES[x.appeal_state]) +
                      '</p><p style="white-space:pre-wrap;overflow-wrap:anywhere">' +
                      esc(x.appeal_statement || '') +
                      '</p>' +
                      (x.decision_reason
                        ? '<p style="white-space:pre-wrap;overflow-wrap:anywhere">处理结果：' +
                          esc(x.decision_reason) +
                          ' · ' +
                          esc(beijingTime(x.decided_at)) +
                          '</p>'
                        : '')
                    : x.state !== 'lifted'
                      ? '<label>申诉说明（1–1000字）<textarea data-gov-statement="' +
                        i +
                        '" rows="3" maxlength="1000"></textarea></label><button data-gov-appeal="' +
                        i +
                        '">提交申诉</button>'
                      : '') +
                  '</div>',
              )
              .join('')
          : '<p>本页没有处罚记录。</p>') +
        '<p><button id="govPrev" ' +
        (offset ? '' : 'disabled') +
        '>上一页</button> <button id="govNext" ' +
        (Math.max(d.notices.length, d.sanctions.length) === 20 && offset < 10000 ? '' : 'disabled') +
        '>下一页</button> <button id="govRefresh">重新核对</button></p><p id="govFeedback" role="status" class="muted"></p>';
      m.append(section);
      const feedback = section.querySelector('#govFeedback');
      let busy = false;
      section.querySelector('#govProgress').onclick = (e) => {
        if (e.isTrusted && !busy && active()) void progressDialog();
      };
      async function mutate(button, path, payload) {
        if (busy || !active()) return;
        busy = true;
        button.disabled = true;
        feedback.textContent = '正在提交…';
        try {
          const raw = await sharingSession(me, (c, s) => {
            if (s.uid !== uid || !active()) throw Error('社区账号或窗口已变化');
            return communityRequest(c, path, 'POST', payload, s.access_token);
          });
          governanceAccepted(raw);
          if (active()) {
            startGovernancePoll(true);
            await governanceDialog(offset);
          }
        } catch (e) {
          if (active())
            feedback.textContent = e.status === 409 ? '该处罚已解除或申诉已提交，请重新核对。' : e.message;
        } finally {
          busy = false;
          button.disabled = false;
        }
      }
      for (const b of section.querySelectorAll('[data-gov-read]'))
        b.onclick = (e) => {
          if (e.isTrusted && !busy && active())
            void mutate(b, '/rest/v1/rpc/slf_my_notice_read', {
              p_notice: d.notices[Number(b.dataset.govRead)].notice_id,
            });
        };
      for (const b of section.querySelectorAll('[data-gov-appeal]'))
        b.onclick = (e) => {
          if (!e.isTrusted || busy || !active()) return;
          const i = Number(b.dataset.govAppeal);
          let payload;
          try {
            payload = appealPayload(
              d.sanctions[i].sanction_id,
              section.querySelector('[data-gov-statement="' + i + '"]').value,
            );
          } catch (err) {
            feedback.textContent = err.message;
            return;
          }
          if (confirm('确认提交该处罚的申诉？每项处罚仅允许一次。'))
            void mutate(b, '/rest/v1/rpc/slf_my_appeal', payload);
        };
      for (const [id, n] of [
        ['govPrev', Math.max(0, offset - 20)],
        ['govNext', offset + 20],
        ['govRefresh', offset],
      ])
        section.querySelector('#' + id).onclick = (e) => {
          if (e.isTrusted && !busy && active()) void governanceDialog(n);
        };
    } catch (e) {
      if (active()) msg.textContent = e.message;
    }
  }

  function communityDialog() {
    const c = communityConfig();
    modal(
      '社区账号与服务',
      '<p>社区功能和 GitHub 私人云端备份完全独立。社区登记默认关闭，只有明确授权才公开项目。不会上传游戏库、SteamID、备注或私人备份令牌。</p><p>GitHub OAuth 由 Supabase 管理；登录后仅在油猴本地保存社区会话。无需提供私人备份 Token。</p><p><button id="communityLogin" ' +
        (!c ? 'disabled' : '') +
        '>使用 GitHub 登录</button> <button id="communityProbe" ' +
        (!c ? 'disabled' : '') +
        '>核对登录 / 刷新</button> <button id="communityLogout" ' +
        (!c ? 'disabled' : '') +
        '>退出社区账号</button> <button id="sharingSettings">社区共享设置</button> <button id="mySharing">我的社区登记</button> <button id="myGovernance">社区通知与申诉</button> <button id="sharingRevokeAll">撤销全部共享</button></p><p id="shareQueueStatus"></p><p id="communityStatus">' +
        (c ? '尚未核对登录状态' : '社区服务尚未部署，本地功能和私人云备份不受影响。') +
        '</p>',
    );
    sharingReport('正在核对本机共享状态…');
    void refreshSharingStatus(account);
    sh.getElementById('mySharing').onclick = (e) => {
      if (e.isTrusted) void mySharingDialog();
    };
    sh.getElementById('sharingSettings').onclick = (e) => {
      if (e.isTrusted) void sharingDialog();
    };
    sh.getElementById('sharingRevokeAll').onclick = (e) => {
      if (e.isTrusted) void sharingQueueRevoke().catch((err) => sharingReport(err.message));
    };
    const me = account,
      govBtn = sh.getElementById('myGovernance');
    govBtn.onclick = (e) => {
      if (e.isTrusted) void governanceDialog();
    };
    void refreshGovernanceBadge(me, govBtn);
    const actions = {
      communityLogin: () => communityStartLogin(me),
      communityProbe: () => communityProbe(me),
      communityLogout: () => communityLogout(me),
    };
    for (const [id, fn] of Object.entries(actions))
      sh.getElementById(id).onclick = async (e) => {
        if (!e.isTrusted || communityBusy) return;
        communityBusy = true;
        try {
          communityCheckAccount(me);
          await fn();
          await refreshSharingStatus(me);
          if (id === 'communityLogout') govBtn.textContent = '社区通知与申诉';
          else {
            void refreshGovernanceBadge(me, govBtn);
            startGovernancePoll(true);
          }
        } catch (err) {
          if (err.status === 429 && id === 'communityProbe') communityProbeRetryUntil = Date.now() + 60000;
          communityStatus(err.message);
        } finally {
          communityBusy = false;
        }
      };
  }
  async function communityCallback() {
    const c = communityConfig(),
      code = communityCallbackCode(location.href);
    try {
      history.replaceState(null, '', COMMUNITY_CALLBACK);
    } catch {}
    const host = document.createElement('div');
    host.style.cssText = 'max-width:640px;margin:32px auto;padding:20px;font:16px/1.6 system-ui';
    const title = document.createElement('h2');
    title.textContent = '社区登录确认';
    const msg = document.createElement('p');
    const btn = document.createElement('button');
    btn.textContent = '完成社区登录';
    host.append(title, msg, btn);
    document.body.append(host);
    if (!c || !code) {
      btn.disabled = true;
      msg.textContent = '登录回调无效或服务尚未部署，请返回 Steam 助手重新登录。';
      return;
    }
    const p = await GM_getValue(COMMUNITY_PENDING, null);
    if (!communityValidPending(p) || p.project !== c.url) {
      btn.disabled = true;
      msg.textContent = '登录流程已过期或不在同一浏览器，请重新登录。';
      return;
    }
    msg.textContent = '点击确认后完成 GitHub 社区登录；不会公开任何项目。';
    btn.addEventListener('click', async (e) => {
      if (!e.isTrusted || btn.disabled) return;
      btn.disabled = true;
      try {
        const latest = await GM_getValue(COMMUNITY_PENDING, null);
        if (!communityValidPending(latest) || latest.id !== p.id) throw Error('登录流程已取消或过期');
        const session = communitySession(
          await communityRequest(c, '/auth/v1/token?grant_type=pkce', 'POST', {
            auth_code: code,
            code_verifier: p.verifier,
          }),
        );
        communityUser(
          await communityRequest(c, '/auth/v1/user', 'GET', undefined, session.access_token),
          session.uid,
        );
        const current = await GM_getValue(COMMUNITY_PENDING, null);
        if (!communityValidPending(current) || current.id !== p.id) throw Error('登录流程已取消');
        await GM_setValue(COMMUNITY_RESULT, { project: c.url, id: p.id, created: Date.now(), session });
        msg.textContent = '登录已验证。返回原 Steam 标签页，点击「核对登录 / 刷新」完成登录。可关闭本页。';
      } catch (e) {
        msg.textContent = e.message + '；请返回 Steam 重新发起登录。';
      }
    });
  }

  let cloudBusy = false,
    cloudTimer,
    cloudInterval,
    cloudStatus = '未配置（默认关闭）',
    cloudBackoff = 0;
  const cloudConfigKey = (me) => 'slf-github-config-v1:' + me;
  const cloudStateKey = (me, id) => 'slf-github-state-v1:' + me + ':' + id;
  function cloudAccount(me = account) {
    if (!me || me !== account || !storageReady || currentSteamID() !== me)
      throw Error('请先登录并完成 Steam 账号识别');
    return me;
  }
  async function cloudConfig(me) {
    const c = await GM_getValue(cloudConfigKey(me), null);
    return c && c.repo && c.token && c.id ? c : null;
  }

  const cloudHealthMemory = new Map();
  let cloudStatusEpoch = 0;
  function cloudExpiryHeader(headers) {
    const m = String(headers || '').match(/^github-authentication-token-expiration:[ \t]*([^\r\n]+)/im);
    if (!m) return '';
    const raw = m[1].trim(),
      v = Date.parse(raw);
    return Number.isFinite(v) && /(?:UTC|GMT|Z|[+-]\d{2}:?\d{2})$/i.test(raw)
      ? new Date(v).toISOString()
      : '';
  }
  function cloudExpiryReminder(expires, now = Date.now()) {
    const n = Date.parse(expires);
    if (!Number.isFinite(n)) return { text: '到期日未知（未返回或未设置）', warning: false };
    const days = Math.ceil((n - now) / DAY),
      d = beijingTime(n);
    return {
      text:
        days <= 0
          ? '到期日已至：' + d + '，请核对 GitHub'
          : days <= 1
            ? '距到期不足1天：' + d
            : days <= 7
              ? '距到期 ' + days + ' 天（7天提醒）：' + d
              : days <= 30
                ? '距到期 ' + days + ' 天（30天提醒）：' + d
                : '到期日：' + d,
      warning: days <= 30,
    };
  }
  async function cloudHealthKey(me, c) {
    const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(c.token));
    return (
      'slf-github-health-v1:' +
      me +
      ':' +
      c.id +
      ':' +
      Array.from(new Uint8Array(h), (x) => x.toString(16).padStart(2, '0')).join('')
    );
  }
  async function cloudHealth(me, c) {
    const k = await cloudHealthKey(me, c);
    let stored = {};
    try {
      stored = (await GM_getValue(k, {})) || {};
    } catch {}
    const mem = cloudHealthMemory.get(k) || {};
    return { ...stored, ...mem };
  }
  async function cloudHealthUpdate(me, c, patch) {
    const k = await cloudHealthKey(me, c),
      prev = await cloudHealth(me, c),
      next = { ...prev, ...patch };
    cloudHealthMemory.set(k, next);
    try {
      await GM_setValue(k, next);
      cloudHealthMemory.delete(k);
    } catch {}
    return next;
  }
  async function cloudDiagnostic(me, c, event) {
    try {
      const h = await cloudHealth(me, c),
        entry = {
          at: new Date().toISOString(),
          status: Number(event.status) || 0,
          reason: String(event.reason || '').slice(0, 180),
          requestId: /^[A-Za-z0-9:-]{1,80}$/.test(event.requestId || '') ? event.requestId : '',
          cooldown: Number(event.cooldown) || 0,
        };
      await cloudHealthUpdate(me, c, {
        diagnostics: [...(Array.isArray(h.diagnostics) ? h.diagnostics : []), entry].slice(-20),
      });
    } catch {}
  }
  async function cloudConfiguredHealth(c, patch) {
    const me = account;
    if (!me || !storageReady) return;
    const latest = await cloudConfig(me);
    if (latest && latest.id === c.id && latest.token === c.token) {
      await cloudHealthUpdate(me, latest, patch);
      if (account === me) await cloudRefreshStatus(me);
    }
  }
  function cloudSetStatus(msg, level = 'normal') {
    cloudStatus = msg;
    const el = sh?.getElementById('cloudStatus');
    if (el) {
      el.textContent = msg;
      el.style.color = level === 'error' ? '#ff9999' : level === 'warn' ? '#f0cf79' : '';
      el.style.whiteSpace = 'pre-wrap';
    }
    const e = sh?.getElementById('cloudFoot');
    if (e) {
      e.textContent = ' | GitHub：' + msg;
      e.style.color = level === 'error' ? '#ff9999' : level === 'warn' ? '#f0cf79' : '';
      e.style.fontWeight = level === 'error' ? 'bold' : '';
      e.title = msg;
    }
  }
  function cloudRunState(c, h = {}, dirty = false) {
    if (!c) return { setting: '未配置', actual: '未配置', blocked: false };
    const blocked = c.encrypted === true || h.blocked === true;
    return {
      setting: c.auto ? '已开启' : '已关闭',
      actual:
        c.encrypted === true
          ? '旧加密配置已停用'
          : h.blocked
            ? '认证失效，已暂停'
            : !c.auto
              ? '手动同步模式'
              : h.error
                ? '同步异常，等待重试'
                : dirty
                  ? '等待同步'
                  : '自动同步就绪',
      blocked,
    };
  }
  function cloudRenderRunState(c, h = {}, dirty = false) {
    const v = cloudRunState(c, h, dirty),
      el = (id) => sh?.getElementById(id);
    const setting = el('cloudSettingState'),
      actual = el('cloudActualState');
    if (setting) setting.textContent = v.setting;
    if (actual) {
      actual.textContent = v.actual;
      actual.style.color = v.blocked ? '#ff9999' : h.error ? '#f0cf79' : '';
    }
    const auto = el('cloudAuto');
    if (auto) {
      auto.textContent = c?.auto ? '关闭自动同步' : '开启自动同步';
      auto.disabled = !c || (v.blocked && !c.auto);
    }
    for (const id of ['cloudSyncNow', 'cloudHistory']) {
      const btn = el(id);
      if (btn) btn.disabled = !c || v.blocked;
    }
  }
  async function cloudRefreshStatus(me = account) {
    const epoch = ++cloudStatusEpoch;
    if (!me || account !== me || !storageReady) return;
    try {
      const c = await cloudConfig(me);
      if (account !== me || epoch !== cloudStatusEpoch) return;
      if (!c) {
        cloudRenderRunState(null);
        cloudSetStatus('未配置（默认关闭）');
        return;
      }
      const h = await cloudHealth(me, c),
        state = await GM_getValue(cloudStateKey(me, c.id), null),
        base = protectedSnapshot(state?.base, me),
        dirty = !base || !cloudEqual(cloudPayload(draftProtected(me), ''), cloudPayload(base, '')),
        expiry = cloudExpiryReminder(c.manualExpiry || h.expiresAt);
      if (account !== me || epoch !== cloudStatusEpoch) return;
      const last =
        state?.synced && Number.isFinite(Date.parse(state.synced))
          ? beijingTime(state.synced)
          : '尚未成功同步';
      cloudRenderRunState(c, h, dirty);
      const phase =
        c.encrypted === true
          ? '未同步：旧测试版加密配置已停用，请重新配置'
          : h.blocked
            ? '未同步：Token 认证失效，自动同步已暂停；请重新配置 Token'
            : h.error
              ? '未同步：' + h.error
              : dirty
                ? '有待同步变更'
                : c.auto
                  ? '自动同步已开启'
                  : '自动同步已暂停';
      cloudSetStatus(
        phase +
          ' · 最后成功同步：' +
          last +
          ' · ' +
          (dirty ? '存在未同步本地记录/设置' : '本地与上次同步基线一致') +
          (Number(h.cooldown) > Date.now() ? ' · 冷却至 ' + beijingTime(h.cooldown) : '') +
          ' · ' +
          expiry.text,
        c.encrypted === true || h.blocked || h.error ? 'error' : dirty || expiry.warning ? 'warn' : 'normal',
      );
    } catch {
      if (account === me && epoch === cloudStatusEpoch)
        cloudSetStatus('无法读取云备份状态，请检查油猴存储', 'error');
    }
  }

  function cloudHTTP(c, path, method = 'GET', body) {
    if (!/^\/(?:user|repos\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\/[^?#]*)?(?:\?[^#]*)?)$/.test(path))
      throw Error('拒绝非 GitHub API 路径');
    return new Promise((resolve, reject) => {
      let done = false,
        req,
        timer;
      const finish = (fn, v) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        fn(v);
      };
      const fail = () => finish(reject, Error('GitHub 连接失败、超时或重定向被拒绝'));
      timer = setTimeout(() => {
        fail();
        try {
          req?.abort();
        } catch {}
      }, 25000);
      try {
        req = GM_xmlhttpRequest({
          method,
          url: 'https://api.github.com' + path,
          anonymous: true,
          redirect: 'error',
          headers: {
            Accept: 'application/vnd.github+json',
            ...(method === 'GET' ? { 'Cache-Control': 'no-cache' } : {}),
            Authorization: 'Bearer ' + cloudToken(c.token),
            'X-GitHub-Api-Version': '2022-11-28',
            'Content-Type': 'application/json',
          },
          data: body === undefined ? undefined : JSON.stringify(body),
          timeout: 20000,
          onload: (r) => {
            try {
              if (!r.finalUrl || new URL(r.finalUrl).origin !== 'https://api.github.com')
                throw Error('拒绝非 GitHub API 响应');
              let data = null;
              try {
                data = JSON.parse(r.responseText);
              } catch {}
              const status = Number(r.status);
              if (status >= 200 && status < 300) {
                if (data === null) throw Error('GitHub 返回非 JSON 数据');
                finish(resolve, { status, data, expiresAt: cloudExpiryHeader(r.responseHeaders) });
              } else if (status === 401) {
                const err = Error('Token 已过期、撤销或无效（HTTP 401）');
                err.code = 'cloud-auth';
                void cloudConfiguredHealth(c, { blocked: true, error: err.message }).then(
                  () => finish(reject, err),
                  () => finish(reject, err),
                );
              } else if ([404, 409, 422].includes(status))
                finish(resolve, {
                  status,
                  data: null,
                  failure: cloudFailure(status, data, r.responseHeaders),
                });
              else {
                const fail = cloudFailure(status, data, r.responseHeaders);
                const err = Object.assign(Error(fail.message), {
                  cooldown: fail.until,
                  status,
                  requestId: fail.requestId,
                });
                finish(reject, err);
              }
            } catch (e) {
              finish(reject, Error('GitHub API 响应无法验证'));
            }
          },
          onerror: fail,
          ontimeout: fail,
          onabort: fail,
        });
      } catch {
        fail();
      }
    });
  }
  const cloudRepoPath = (c) => '/repos/' + cloudRepoName(c.repo);
  async function cloudVerify(c) {
    const r = await cloudHTTP(c, cloudRepoPath(c));
    if (r.status !== 200) throw Error('无法读取仓库，请确认私有仓库及令牌权限');
    const verified = cloudVerifyRepo(r.data, c);
    if (r.expiresAt) await cloudConfiguredHealth(c, { expiresAt: r.expiresAt });
    return verified;
  }
  async function cloudGuard(me, c, automatic = false) {
    cloudAccount(me);
    if (automatic && !opened) throw Error('面板已关闭，停止自动同步');
    const latest = await cloudConfig(me);
    if (!latest || !cloudEqual(latest, c)) throw Error('备份配置已改变，取消操作');
    if ((await cloudHealth(me, c)).blocked) throw Error('Token 认证失效，请重新配置');
  }
  async function cloudRead(c, me, scope, ref) {
    const path = cloudRepoPath(c) + '/contents/slf-' + scope + '.json',
      query = '?ref=' + encodeURIComponent(ref || c.branch),
      r = await cloudHTTP(c, path + query);
    if (r.status === 404 && !ref) {
      const root = await cloudHTTP(c, cloudRepoPath(c) + '/contents' + query);
      if (
        root.status !== 200 ||
        !Array.isArray(root.data) ||
        root.data.length >= 1000 ||
        root.data.some((x) => x.name === 'slf-' + scope + '.json')
      )
        throw Error('不能确定云端文件不存在；请用 README 初始化独立仓库并核对权限');
      return { sha: null, snapshot: null };
    }
    if (
      r.status !== 200 ||
      r.data?.type !== 'file' ||
      r.data.encoding !== 'base64' ||
      !/^[a-f0-9]{40}$/i.test(r.data.sha) ||
      r.data.size > CLOUD_MAX
    )
      throw Error('云端备份文件不可读或超出安全上限');
    return { sha: r.data.sha, snapshot: await cloudDecode(r.data.content, me, scope) };
  }
  function cloudIntegrate(me, remote, base, restore = false) {
    const job = storageQueue.then(() =>
      withStorageLock(me, async () => {
        cloudAccount(me);
        const stores = await readProtectedStores(me);
        if (!stores.idOKay && !stores.gmOKay) throw Error('本地存储不可用，停止同步');
        const old = copy(storageBase),
          local = applyProtectedChanges(mergeProtected(old, stores.latest), old, draftProtected(me));
        let merged;
        if (restore) {
          const out = copy(local);
          for (const [id, r] of Object.entries(remote.records)) {
            const prev = out.records[id];
            if (cloudEqual(prev, r)) continue;
            if (prev) addConflict(out.conflicts, id, prev);
            out.records[id] = {
              ...r,
              rev: Math.max(revNum(prev?.rev), revNum(r.rev)) + 1,
              changed: new Date().toISOString(),
            };
          }
          merged = { snapshot: out, conflictCount: 0, settingsConflict: false };
        } else merged = cloudMerge(local, remote, base);
        const p = pruneDismissed(merged.snapshot);
        applyLocal(p);
        let i = false,
          g = false;
        if (stores.gmOKay)
          try {
            if (!same(stores.gmSnapshot, p)) await GM_setValue(gmStorageKey(me), copy(p));
            g = true;
          } catch {}
        if (stores.idOKay)
          try {
            await put('account:' + me, {
              games,
              records: p.records,
              filters: p.filters,
              prefs: p.prefs,
              lastSync,
              syncComplete,
              excluded,
              migration,
              rateUntil,
              protected: p,
            });
            i = true;
          } catch {}
        if (!i && !g) {
          storageBase = old;
          setStorageStatus('保存失败：请立即导出项目备份');
          throw Error('本地保存失败，停止云端写入');
        }
        setStorageStatus(
          i && g
            ? '双重存储已保存'
            : i
              ? '仅 IndexedDB 已保存（油猴备份不可用）'
              : '仅油猴备份已保存（网站存储不可用）',
        );
        if (opened) render();
        return merged;
      }),
    );
    storageQueue = job.catch(() => false);
    return job;
  }
  async function cloudSync(manual = false) {
    if (cloudBusy) return;
    if (!opened || !storageReady || !account || currentSteamID() !== account) return;
    const me = account;
    cloudBusy = true;
    let c = null;
    try {
      c = await cloudConfig(me);
      if (!c) {
        await cloudRefreshStatus(me);
        return;
      }
      await cloudRefreshStatus(me);
      const health = await cloudHealth(me, c);
      if (c.encrypted === true || health.blocked || Date.now() < Number(health.cooldown || 0)) return;
      if (!manual && (!c.auto || Date.now() < cloudBackoff)) return;
      const run = async () => {
        await cloudGuard(me, c, !manual);
        if (Date.now() < Number((await cloudHealth(me, c)).cooldown || 0)) return;
        await cloudVerify(c);
        const scope = await cloudScope(me, c.id),
          state = await GM_getValue(cloudStateKey(me, c.id), null);
        const base = protectedSnapshot(state?.base, me);
        let mergeBase = base,
          firstConfirmed = !!base;
        for (let attempt = 0; attempt < 3; attempt++) {
          await cloudGuard(me, c, !manual);
          const writeKey = 'slf-github-write-v1:' + me + ':' + c.id;
          const delay = Math.max(0, Number(await GM_getValue(writeKey, 0)) + 5000 - Date.now());
          if (delay > 0) await sleep(Math.min(delay, 5000));
          await cloudGuard(me, c, !manual);
          const remote = await cloudRead(c, me, scope, null);
          if (mergeBase && !remote.snapshot)
            throw Error('原有云端备份已不存在；不会自动重新创建，请先检查仓库历史');
          if (!firstConfirmed) {
            if (!manual) throw Error('首次同步需要手工确认');
            if (
              !confirm(
                '首次合并：本地 ' +
                  Object.keys(records).length +
                  ' 条，云端 ' +
                  Object.keys(remote.snapshot?.records || {}).length +
                  ' 条（含删除标记）。将保存项目、备注、链接、预览偏好和冲突历史至本人私有仓库（筛选条件仅本机保存）；不含完整游戏库、Steam 登录凭据或 Token。是否继续？',
              )
            )
              return;
            firstConfirmed = true;
          }
          await cloudGuard(me, c, !manual);
          const merged = await cloudIntegrate(me, remote.snapshot, mergeBase);
          const p = merged.snapshot;
          await cloudGuard(me, c, !manual);
          if (!remote.snapshot || !cloudEqual(cloudPayload(p, scope), cloudPayload(remote.snapshot, scope))) {
            const content = await cloudEncode(cloudPayload(p, scope));
            await cloudVerify(c);
            await cloudGuard(me, c, !manual);
            await cloudGuard(me, c, !manual);
            await GM_setValue(writeKey, Date.now());
            const r = await cloudHTTP(c, cloudRepoPath(c) + '/contents/slf-' + scope + '.json', 'PUT', {
              message: 'Update SLF private backup',
              branch: c.branch,
              content,
              ...(remote.sha ? { sha: remote.sha } : {}),
            });
            if ([409, 422].includes(r.status))
              await cloudDiagnostic(me, c, {
                status: r.status,
                reason: r.failure?.message,
                requestId: r.failure?.requestId,
                cooldown: r.failure?.until,
              });
            if (r.status === 409 && !r.failure?.limited) {
              if (attempt === 2)
                throw Object.assign(Error('GitHub HTTP 409：文件版本冲突，已保留本地数据'), {
                  cooldown: Date.now() + 30000,
                });
              mergeBase = remote.snapshot || mergeBase;
              await sleep(1000 * (attempt + 1));
              continue;
            }
            if (r.status === 422 || r.failure?.limited)
              throw Object.assign(Error(r.failure?.message || 'GitHub HTTP 422：写入请求验证失败'), {
                cooldown: r.failure?.until || Date.now() + 60000,
              });
            if (![200, 201].includes(r.status)) throw Error('GitHub 写入失败；本地数据已保留');
          }
          await cloudGuard(me, c, !manual);
          await GM_setValue(cloudStateKey(me, c.id), { base: p, synced: new Date().toISOString() });
          cloudBackoff = 0;
          if (!(await cloudHealth(me, c)).blocked) await cloudHealthUpdate(me, c, { error: '', cooldown: 0 });
          await cloudRefreshStatus(me);
          if (merged.conflictCount || merged.settingsConflict)
            log(
              'GitHub 合并：' +
                merged.conflictCount +
                ' 条项目冲突；' +
                (merged.settingsConflict ? '设置冲突保留本地，旧云端设置可下载' : ''),
            );
          return;
        }
      };
      cloudSetStatus('正在核对私有仓库…');
      if (navigator.locks?.request)
        await navigator.locks.request('slf-github:' + me, { mode: 'exclusive' }, run);
      else await run();
    } catch (e) {
      cloudBackoff = Math.max(cloudBackoff, Date.now() + 300000);
      try {
        if (c && e.status)
          await cloudDiagnostic(me, c, {
            status: e.status,
            reason: e.message,
            requestId: e.requestId,
            cooldown: e.cooldown,
          });
        if (c)
          await cloudConfiguredHealth(c, {
            error: e.message,
            ...(e.cooldown ? { cooldown: e.cooldown } : {}),
            ...(e.code === 'cloud-auth' ? { blocked: true } : {}),
          });
        else cloudSetStatus('未同步：' + e.message, 'error');
      } catch {
        cloudSetStatus('未同步：' + e.message, 'error');
      }
    } finally {
      cloudBusy = false;
    }
  }
  function cloudSchedule() {
    if (!opened || !storageReady) return;
    void cloudRefreshStatus();
    clearTimeout(cloudTimer);
    cloudTimer = setTimeout(() => void cloudSync(), 30000);
  }
  function cloudStart() {
    clearInterval(cloudInterval);
    cloudInterval = setInterval(() => {
      void cloudRefreshStatus();
      void cloudSync();
    }, 300000);
    void cloudSync();
  }
  function cloudStop() {
    clearInterval(cloudInterval);
    clearTimeout(cloudTimer);
  }
  async function cloudHistory() {
    try {
      const me = cloudAccount(),
        c = await cloudConfig(me);
      if (!c) throw Error('请先配置备份');
      if (c.encrypted === true) throw Error('旧测试版加密配置已停用，请使用旧测试版导出历史备份');
      await cloudGuard(me, c);
      await cloudVerify(c);
      const scope = await cloudScope(me, c.id),
        r = await cloudHTTP(
          c,
          cloudRepoPath(c) +
            '/commits?sha=' +
            encodeURIComponent(c.branch) +
            '&path=slf-' +
            scope +
            '.json&per_page=30',
        );
      if (r.status !== 200 || !Array.isArray(r.data)) throw Error('无法读取历史');
      const commits = r.data.filter((x) => /^[a-f0-9]{40}$/i.test(x.sha)).slice(0, 30);
      if (!commits.length) throw Error('暂无备份历史');
      modal(
        'GitHub 备份历史',
        '<p>最近30条文件提交。恢复仅覆盖选中版本中存在的项目（旧当前值保留在冲突历史）；不删除其他项目，不覆盖当前设置。下载则包含历史项目及设置。</p><label>历史版本<select id="cloudCommit">' +
          commits
            .map(
              (x) =>
                '<option value="' +
                esc(x.sha) +
                '">' +
                esc(beijingTime(x.commit?.committer?.date) + ' · ' + x.sha.slice(0, 8)) +
                '</option>',
            )
            .join('') +
          '</select></label><button id="cloudRestore">恢复选中版本的项目</button> <button id="cloudHistoryDownload">下载历史 JSON</button> <button id="cloudBack">返回</button><p id="cloudStatus"></p>',
      );
      const action = async (restore) => {
        if (cloudBusy) return;
        cloudBusy = true;
        try {
          const ref = sh.getElementById('cloudCommit')?.value;
          if (!commits.some((x) => x.sha === ref)) throw Error('无效历史版本');
          await cloudGuard(me, c);
          await cloudVerify(c);
          const h = await cloudRead(c, me, scope, ref);
          if (!h.snapshot) throw Error('历史文件不可用');
          if (restore) {
            if (
              !confirm(
                '恢复 ' +
                  Object.keys(h.snapshot.records).length +
                  ' 条历史项目？当前版本将保留到冲突历史；不会删除历史中没有的项目。',
              )
            )
              return;
            await cloudGuard(me, c);
            await cloudIntegrate(me, h.snapshot, null, true);
            cloudSetStatus('历史项目已恢复到本地，尚未提交云端');
            cloudSchedule();
          } else
            download(
              localBackupName('slf-history-' + ref.slice(0, 8)),
              JSON.stringify(
                {
                  format: 'slf-1',
                  account: me,
                  games: [],
                  records: h.snapshot.records,
                  conflicts: h.snapshot.conflicts,
                  dismissedConflicts: h.snapshot.dismissedConflicts,
                  filters: h.snapshot.filters,
                  prefs: h.snapshot.prefs,
                  excluded: {},
                },
                null,
                2,
              ),
              'application/json',
            );
        } catch (e) {
          cloudSetStatus(e.message);
        } finally {
          cloudBusy = false;
        }
      };
      sh.getElementById('cloudRestore').onclick = (e) => {
        if (e.isTrusted) void action(true);
      };
      sh.getElementById('cloudHistoryDownload').onclick = (e) => {
        if (e.isTrusted) void action(false);
      };
      sh.getElementById('cloudBack').onclick = () => void cloudDialog();
    } catch (e) {
      cloudSetStatus(e.message);
    }
  }
  async function cloudDialog() {
    try {
      const me = cloudAccount(),
        c = await cloudConfig(me);
      await cloudRefreshStatus(me);
      modal(
        'GitHub 私人云端备份',
        '<p>仅向本人独立私有仓库直接同步个人项目和设置。不要使用公开仓库；令牌只保存在油猴本地，不进入导出文件、网页表单或社区服务。</p><p>先在 GitHub 建立私有仓库并勾选初始化 README；创建仅此仓库 Contents 读写、Metadata 只读的细粒度令牌。</p><label>仓库（用户名/仓库名）' +
          input('cloudRepo', c?.repo || '', 'text') +
          '</label><p><button id="cloudConnect">配置 / 更换令牌并测试连接</button> <button id="cloudSyncNow">立即合并 / 同步</button> <button id="cloudAuto">' +
          (c?.auto ? '关闭自动同步' : '开启自动同步') +
          '</button> <button id="cloudHistory">历史备份</button> <button id="cloudDiagnostics">同步诊断</button> <button id="cloudForget">断开并删除本机凭据</button> <button id="cloudExpiry">设置到期提醒日期</button></p><p>备份正文为普通 JSON（不额外加密）。同步期间若仓库被改为公开仍有竞态风险；请始终保持私有，不要提交密码等敏感信息。<br>首次同步必须手动确认；不自动上传全量游戏库。</p><p>自动同步设置：<b id="cloudSettingState"></b> · 实际运行状态：<b id="cloudActualState"></b></p><p id="cloudStatus">' +
          esc(cloudStatus) +
          '</p><p>到期提醒优先使用手工设置，否则使用 GitHub 返回的日期；日期仅供提醒，以实际认证结果为准。</p>',
      );
      const el = (id) => sh.getElementById(id);
      await cloudRefreshStatus(me);
      el('cloudDiagnostics').onclick = async (e) => {
        if (!e.isTrusted) return;
        const cfg = await cloudConfig(me);
        if (!cfg || account !== me) return;
        const h = await cloudHealth(me, cfg);
        modal(
          '私人备份同步诊断',
          '<p>最近20条错误分类及请求编号；不记录令牌、备份正文或原始响应。</p><p>' +
            esc(
              (h.diagnostics || [])
                .map(
                  (d) =>
                    beijingTime(d.at) +
                    ' · ' +
                    d.reason +
                    (d.requestId ? ' · Request ID ' + d.requestId : '') +
                    (d.cooldown ? ' · 冷却至 ' + beijingTime(d.cooldown) : ''),
                )
                .join('\n') || '暂无诊断记录',
            ) +
            '</p><button id="cloudDiagBack">返回</button>',
        );
        sh.getElementById('cloudDiagBack').onclick = () => void cloudDialog();
      };
      el('cloudConnect').onclick = async (e) => {
        if (!e.isTrusted || cloudBusy) return;
        cloudBusy = true;
        try {
          cloudAccount(me);
          const name = cloudRepoName(el('cloudRepo').value);
          const raw = prompt(
            '粘贴仅限该私有仓库的 Fine-grained Token（浏览器输入框不遮蔽，请勿截图或发送给他人）',
          );
          if (raw === null) return;
          const token = cloudToken(raw),
            draft = { repo: name, token, auto: false };
          const user = await cloudHTTP(draft, '/user');
          if (user.status !== 200 || !Number.isSafeInteger(user.data?.id))
            throw Error('无法核实 GitHub 登录身份');
          let verified = await cloudVerify({ ...draft, ownerId: user.data.id });
          const scope = await cloudScope(me, verified.id);
          await cloudRead(verified, me, scope, null);
          cloudAccount(me);
          const current = await cloudConfig(me);
          if (!cloudEqual(current, c)) throw Error('备份配置已改变，请重新打开设置');
          const sameRepo =
            !!c && c.id === verified.id && c.branch === verified.branch && c.encrypted !== true;
          const state = sameRepo ? await GM_getValue(cloudStateKey(me, c.id), null) : null;
          verified = {
            ...verified,
            auto: !!(sameRepo && c.auto && protectedSnapshot(state?.base, me)),
            manualExpiry: sameRepo && c.token === token ? c.manualExpiry || '' : '',
          };
          await GM_setValue(cloudConfigKey(me), verified);
          await cloudHealthUpdate(me, verified, {
            blocked: false,
            error: '',
            cooldown: 0,
            expiresAt: user.expiresAt || '',
          });
          cloudBackoff = 0;
          await cloudDialog();
          if (verified.auto) {
            cloudBusy = false;
            void cloudSync();
          }
        } catch (e) {
          cloudSetStatus(e.message);
        } finally {
          cloudBusy = false;
        }
      };
      el('cloudSyncNow').onclick = (e) => {
        if (e.isTrusted) void cloudSync(true);
      };
      el('cloudAuto').onclick = async (e) => {
        if (!e.isTrusted) return;
        try {
          if (cloudBusy) throw Error('同步正在进行');
          cloudAccount(me);
          const old = await cloudConfig(me);
          if (!old) throw Error('请先配置备份');
          if (old.encrypted === true) throw Error('旧测试版加密配置已停用，请重新配置');
          if (!old.auto) {
            const state = await GM_getValue(cloudStateKey(me, old.id), null);
            if (!protectedSnapshot(state?.base, me)) throw Error('请先完成一次手动同步');
            if (!confirm('开启自动双向同步？面板开启时每5分钟检查，项目修改后30秒合并。')) return;
          }
          await GM_setValue(cloudConfigKey(me), { ...old, auto: !old.auto });
          cloudSetStatus(old.auto ? '自动同步已暂停' : '自动同步已开启');
          await cloudDialog();
          if (!old.auto) void cloudSync();
        } catch (e) {
          cloudSetStatus(e.message);
        }
      };
      el('cloudExpiry').onclick = async (e) => {
        if (!e.isTrusted || cloudBusy) return;
        try {
          cloudAccount(me);
          const old = await cloudConfig(me);
          if (!old) throw Error('请先配置备份');
          const v = prompt(
            '输入到期提醒日期（北京时间 YYYY-MM-DD）；留空恢复自动识别。仅作提醒，不会修改令牌。',
            old.manualExpiry ? beijingTime(old.manualExpiry, '').slice(0, 10) : '',
          );
          if (v === null) return;
          let date = '';
          if (v.trim()) {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(v.trim())) throw Error('日期格式应为 YYYY-MM-DD');
            const d = new Date(v.trim() + 'T00:00:00+08:00');
            if (!Number.isFinite(d.getTime()) || beijingTime(d).slice(0, 10) !== v.trim())
              throw Error('日期无效');
            date = d.toISOString();
          }
          if (!cloudEqual(await cloudConfig(me), old)) throw Error('备份配置已改变，请重试');
          await GM_setValue(cloudConfigKey(me), { ...old, manualExpiry: date });
          await cloudDialog();
        } catch (e) {
          cloudSetStatus(e.message, 'error');
        }
      };
      el('cloudHistory').onclick = (e) => {
        if (e.isTrusted) void cloudHistory();
      };
      el('cloudForget').onclick = async (e) => {
        if (!e.isTrusted || cloudBusy) return;
        if (!confirm('删除本机 GitHub 备份配置及凭据？不会删除 GitHub 仓库或本地项目。')) return;
        cloudAccount(me);
        await GM_setValue(cloudConfigKey(me), null);
        cloudSetStatus('已断开');
        await cloudDialog();
      };
    } catch (e) {
      modal('GitHub 私人云端备份', '<p>' + esc(e.message) + '</p>');
    }
  }

  function setStorageStatus(message) {
    storageMessage = message;
    const el = sh?.getElementById('storageStatus');
    if (el) el.textContent = message;
  }
  function localFilterKey(me) {
    return 'slf-local-filters-v1:' + me;
  }
  function saveLocalFilters() {
    if (!account || !storageReady || currentSteamID() !== account) return Promise.resolve(false);
    const me = account,
      value = cleanFilters(filters);
    return draftPut(localFilterKey(me), value).then(
      () => true,
      (e) => {
        log('本机筛选保存失败：' + e.message);
        return false;
      },
    );
  }
  function draftProtected(me) {
    return {
      format: LOCAL_FORMAT,
      account: me,
      records: cleanRecords(records),
      filters: cleanFilters(storageBase?.filters),
      prefs: cleanPrefs(prefs),
      settingsRev: storageBase?.settingsRev || 0,
      conflicts: filterDismissed(storageConflicts, storageDismissed),
      dismissedConflicts: cleanDismissed(storageDismissed),
    };
  }
  function applyLocal(p) {
    records = copy(p.records);
    storageDismissed = cleanDismissed(p.dismissedConflicts);
    storageConflicts = filterDismissed(p.conflicts, storageDismissed);
    prefs = copy(p.prefs);
    for (const g of games) g.project = projectForDisplay(records[g.id]);
    storageBase = copy(p);
  }
  async function readProtectedStores(me) {
    let cached = null,
      idOKay = false,
      gmOKay = false,
      gmRaw = null;
    try {
      cached = (await get('account:' + me)) || null;
      idOKay = true;
    } catch (e) {
      log('IndexedDB 读取失败：' + e.message);
    }
    try {
      if (typeof GM_getValue === 'function') {
        gmRaw = await GM_getValue(gmStorageKey(me), null);
        if (gmRaw !== null && !protectedSnapshot(gmRaw, me)) throw Error('备份格式异常，已保护原数据');
        gmOKay = true;
      }
    } catch (e) {
      log('油猴存储读取失败：' + e.message);
    }
    const idSnapshot = cached ? protectedSnapshot(cached.protected, me) || legacyProtected(cached, me) : null;
    const gmSnapshot = protectedSnapshot(gmRaw, me);
    return {
      cached,
      idOKay,
      gmOKay,
      gmSnapshot,
      idSnapshot,
      latest: mergeProtected(idSnapshot, gmSnapshot) || blankProtected(me),
    };
  }
  async function withStorageLock(me, fn) {
    return navigator.locks?.request
      ? navigator.locks.request('slf-private-v2:' + me, { mode: 'exclusive' }, fn)
      : fn();
  }
  async function persistProtected(me) {
    if (account !== me || !storageReady || !storageBase) return false;
    return withStorageLock(me, async () => {
      if (account !== me) return false;
      const stores = await readProtectedStores(me);
      if (!stores.idOKay && !stores.gmOKay) {
        setStorageStatus('保存失败：两处存储均无法读取');
        return false;
      }
      const draft = draftProtected(me),
        base = copy(storageBase),
        latest = mergeProtected(base, stores.latest),
        next = applyProtectedChanges(latest, base, draft);
      applyLocal(next);
      let idSaved = false,
        gmSaved = false;
      if (stores.gmOKay)
        try {
          if (!same(stores.gmSnapshot, next)) {
            await GM_setValue(gmStorageKey(me), copy(next));
          }
          gmSaved = true;
        } catch (e) {
          log('油猴存储写入失败：' + e.message);
        }
      if (stores.idOKay)
        try {
          await put('account:' + me, {
            games,
            records: next.records,
            filters: next.filters,
            prefs: next.prefs,
            lastSync,
            syncComplete,
            excluded,
            migration,
            rateUntil,
            protected: next,
          });
          idSaved = true;
        } catch (e) {
          log('IndexedDB 写入失败：' + e.message);
        }
      if (!idSaved && !gmSaved) {
        storageBase = base;
        setStorageStatus('保存失败：请勿关闭网页，立即导出项目备份');
        return false;
      }
      setStorageStatus(
        idSaved && gmSaved
          ? '双重存储已保存'
          : idSaved
            ? '仅 IndexedDB 已保存（油猴备份不可用）'
            : '仅油猴备份已保存（网站存储不可用）',
      );
      return true;
    });
  }
  function save() {
    const me = account;
    if (!me || !storageReady) return Promise.resolve(false);
    const job = storageQueue
      .then(async () => {
        const before = storageBase ? cloudCanonical(storageBase) : '';
        const ok = await persistProtected(me);
        if (ok && before !== cloudCanonical(storageBase)) cloudSchedule();
        return ok;
      })
      .catch((e) => {
        log('保存失败：' + e.message);
        setStorageStatus('保存失败：请导出项目备份');
        return false;
      });
    storageQueue = job;
    return job;
  }
  function installStorageListener(me) {
    if (storageListener != null && typeof GM_removeValueChangeListener === 'function')
      GM_removeValueChangeListener(storageListener);
    storageListener = null;
    if (typeof GM_addValueChangeListener !== 'function') return;
    storageListener = GM_addValueChangeListener(gmStorageKey(me), (_key, _old, _new, remote) => {
      if (!remote || account !== me || !storageReady) return;
      void save().then((ok) => {
        if (ok && account === me && opened) render();
      });
    });
  }
  function setReport(s) {
    report = s;
    if (sh?.getElementById('report')) sh.getElementById('report').textContent = s;
  }
  function log(s) {
    errors.push(String(s));
    if (errors.length > 200) errors.shift();
  }
  function prune() {
    games = games.filter((g) => {
      if (g.project && !records[g.id]) {
        const r = projectRecord(g.project);
        if (r && (r.status !== '未处理' || r.note || r.manual || r.repo || r.changed || r.deleted))
          records[g.id] = r;
      }
      if (knownNonGame(g) || (g.familyType === -2 && g.type !== 2)) {
        excluded[g.id] = { reason: knownNonGame(g) ? 'store_type' : 'family_type', type: g.type ?? null };
        selected.delete(g.id);
        return false;
      }
      return !excluded[g.id];
    });
  }
  async function activate(me) {
    if (account === me && storageReady) {
      await save();
      if (opened) {
        cloudStart();
        sharingSchedule();
        startGovernancePoll();
      }
      return;
    }
    await storageQueue;
    if (account && account !== me) {
      stopGovernancePoll();
      unwatchGovernanceSession();
      closeModal();
    }
    storageReady = false;
    account = me;
    setStorageStatus('正在核对本地备份…');
    const stores = await withStorageLock(me, () => readProtectedStores(me));
    if (!stores.idOKay && !stores.gmOKay) {
      account = '';
      throw Error('本地项目存储均不可用；未执行任何覆盖');
    }
    const cached = stores.cached || {};
    const savedFilters = await draftGet(localFilterKey(me));
    if (account !== me) throw Error('账号已变化');
    filters = cleanFilters(object(savedFilters) ? savedFilters : cached.filters || stores.latest.filters);
    if (!object(savedFilters))
      try {
        await draftPut(localFilterKey(me), cleanFilters(filters));
      } catch {
        log('本机筛选条件迁移保存失败');
      }
    games = arr(cached.games);
    excluded = cached.excluded || {};
    migration = cached.migration || 0;
    rateUntil = Math.max(Number(cached.rateUntil) || 0, readGate().until);
    applyLocal(stores.latest);
    if (migration < 2) {
      for (const g of games) {
        if (g.error && !g.failure) {
          delete g.error;
          g.ts = 0;
        }
      }
      migration = 2;
    }
    if (migration < 3) {
      for (const g of games) recoverBatchFailure(g);
      migration = 3;
    }
    lastSync = cached.lastSync || '';
    syncComplete = !!cached.syncComplete;
    selected.clear();
    page = 0;
    prune();
    storageReady = true;
    installStorageListener(me);
    await save();
    if (opened) {
      cloudStart();
      sharingSchedule();
      startGovernancePoll();
    }
    if (!stores.idSnapshot && stores.gmSnapshot)
      log('已从油猴独立存储恢复项目记录（' + Object.keys(records).length + ' 条，含删除标记）');
    if (stores.idSnapshot && !stores.gmSnapshot && storageMessage === '双重存储已保存')
      log('已迁移 IndexedDB 项目记录至双重存储');
    renderFilters();
    render();
  }
  async function sync() {
    if (busy) return;
    busy = true;
    stop = false;
    paused = false;
    render();
    try {
      if (!db)
        try {
          db = await openDB();
        } catch (e) {
          log('IndexedDB 初始化失败：' + e.message);
        }
      setReport('读取 Steam 登录状态…');
      const { me } = await session();
      await activate(me);
      if (!db) {
        setReport('网站数据库不可用；已尝试恢复私人项目，请先导出项目备份。');
        return;
      }
      if (!opened || stop) return;
      if (Date.now() < cooldownUntil()) {
        setReport('Steam 限流冷却中，' + beijingTime(cooldownUntil()) + ' 后可继续。');
        return;
      }
      let owned,
        shared = [],
        ownOK = false,
        famOK = false;
      try {
        owned = await ownGames(me);
        ownOK = true;
      } catch (e) {
        log('个人库：' + e.message);
      }
      try {
        if (!stop && opened && Date.now() >= cooldownUntil()) {
          shared = await familyGames(me);
          famOK = true;
        }
      } catch (e) {
        log('家庭库：' + e.message);
      }
      if (!ownOK && !famOK) throw Error('两个游戏库均未同步，保留上次数据。请查看查询日志。');
      const old = new Map(games.map((g) => [g.id, g]));
      const fresh = mergeLibrary(owned || [], shared, me);
      const by = new Map(fresh.map((g) => [g.id, g]));
      if (!ownOK || !famOK) {
        for (const g of games) {
          if (!by.has(g.id))
            by.set(g.id, {
              id: g.id,
              own: !ownOK && g.own,
              family: !famOK && g.family,
              owners: g.owners,
              name: g.name,
              acquired: g.acquired,
            });
          else {
            const n = by.get(g.id);
            if (!ownOK) n.own = n.own || g.own;
            if (!famOK) n.family = n.family || g.family;
          }
        }
      }
      games = [...by.values()]
        .filter((g) => (g.own || g.family) && !excluded[g.id])
        .map((g) => ({
          ...old.get(g.id),
          ...g,
          enName: g.name || old.get(g.id)?.enName || '',
          name: old.get(g.id)?.name || g.name || 'App ' + g.id,
          project: projectForDisplay(records[g.id] || old.get(g.id)?.project),
        }));
      for (const g of games) {
        if (g.familyType === -2 && g.type == null) excluded[g.id] = { reason: 'family_type' };
        else if (g.familyType === 0 && g.type == null) {
          g.type = 0;
          g.typeSource = 'family';
        }
      }
      prune();
      syncComplete = ownOK && famOK;
      lastSync = now();
      await save();
      render();
      if (Date.now() < cooldownUntil()) {
        setReport('Steam 限流冷却中，' + beijingTime(cooldownUntil()) + ' 后可继续。');
        return;
      }
      setReport(
        `游戏库 ${games.filter(isGame).length} 款；${syncComplete ? '个人及家庭库同步成功' : '部分同步，保留旧数据'}。`,
      );
      if (opened && !stop) {
        await loadTags();
        if (opened && !stop) await enrich('auto');
      }
    } catch (e) {
      log(e.message);
      setReport(
        Date.now() < cooldownUntil()
          ? 'Steam 限流冷却中，' + beijingTime(cooldownUntil()) + ' 后可继续。'
          : e.message,
      );
    } finally {
      busy = false;
      paused = false;
      render();
    }
  }
  async function loadTags() {
    if (Object.keys(tagNames).length && Date.now() - tagsAt < 7 * DAY) return;
    try {
      const a = await get('tags');
      if (a && Date.now() - a.ts < 7 * DAY) {
        tagNames = a.data;
        tagsAt = a.ts;
        return;
      }
      const d = await request(STORE + 'tagdata/populartags/schinese');
      const rows = Array.isArray(d) ? d : arr(d.tags);
      tagNames = Object.fromEntries(rows.filter((t) => t.tagid && t.name).map((t) => [t.tagid, t.name]));
      if (Object.keys(tagNames).length) {
        tagsAt = Date.now();
        await put('tags', { ts: tagsAt, data: tagNames });
      }
    } catch {}
  }
  function countryCode() {
    const candidates = [];
    try {
      candidates.push(unsafeWindow.g_strCountryCode, unsafeWindow.g_rgAppContextData?.country_code);
    } catch {}
    try {
      candidates.push(
        decodeURIComponent((document.cookie.match(/(?:^|; *)steamCountry=([^;]+)/) || [])[1] || '').split(
          '|',
        )[0],
      );
    } catch {}
    for (const el of document.querySelectorAll('[data-country-code],[data-config]')) {
      candidates.push(el.getAttribute('data-country-code'));
      try {
        const c = JSON.parse(el.getAttribute('data-config') || '{}');
        candidates.push(c.COUNTRY, c.country_code, c.countryCode, c.COUNTRY_CODE);
      } catch {}
    }
    for (const v of candidates) {
      const c = String(v || '')
        .trim()
        .toUpperCase();
      if (/^[A-Z]{2}$/.test(c)) return c;
    }
    return '';
  }
  function browsePayload(ids, country) {
    return {
      ids: ids.map((appid) => ({ appid })),
      context: {
        language: 'schinese',
        elanguage: 6,
        ...(/^[A-Z]{2}$/.test(country || '') ? { country_code: country } : {}),
        steam_realm: 1,
      },
      data_request: { ...BROWSE_FIELDS },
    };
  }
  function browseBytes(ids, country) {
    const p = browsePayload(ids, country);
    return [
      ...ids.flatMap((id) => pb(1, pv(1, id))),
      ...pb(2, [
        ...pb(1, p.context.language),
        ...pv(2, p.context.elanguage),
        ...(p.context.country_code ? pb(3, p.context.country_code) : []),
        ...pv(4, p.context.steam_realm),
      ]),
      ...pb(3, [
        ...pv(1, 1),
        ...pv(2, 1),
        ...pv(3, 1),
        ...pv(8, 20),
        ...pv(9, 1),
        ...pv(10, 1),
        ...pv(11, 1),
        ...pv(18, 1),
        ...pv(19, 0),
      ]),
    ];
  }
  function batchFailureKind(message) {
    return rateError(message) ? 'rate' : 'batch';
  }
  function recoverBatchFailure(g) {
    if (/StoreBrowse\/GetItems HTTP 200 \/ EResult 8\b/.test(g.failure?.message || g.error || '')) {
      delete g.failure;
      delete g.error;
      g.ts = 0;
      return true;
    }
    return false;
  }
  let browseRoute = 'um';
  async function browse(ids) {
    const country = countryCode(),
      context = '地区 ' + (country || '未读取到') + ' / realm 1';
    const run = async (route) => {
      let result;
      if (route === 'um') result = await um('StoreBrowse/GetItems', browseBytes(ids, country), decodeStore);
      else {
        const j = await request(
          API +
            'IStoreBrowseService/GetItems/v1/?' +
            new URLSearchParams({ input_json: JSON.stringify(browsePayload(ids, country)) }),
        );
        result = j?.response || j;
      }
      if (!Array.isArray(result?.store_items)) throw Error('商店批量数据结构异常');
      return result;
    };
    const first = browseRoute,
      second = first === 'um' ? 'json' : 'um';
    try {
      return await run(first);
    } catch (e) {
      if (batchFailureKind(e.message) === 'rate' || stop || !opened) throw e;
      log('商店批量 ' + first + ' 失败（' + context + '）：' + e.message + '；尝试 ' + second);
      try {
        const result = await run(second);
        browseRoute = second;
        log('商店批量备用 ' + second + ' 成功（' + context + '）；本页后续使用此路径');
        return result;
      } catch (e2) {
        if (batchFailureKind(e2.message) === 'rate') throw e2;
        throw Error(
          '商店批量接口均失败（' +
            context +
            '）：' +
            first +
            ' ' +
            e.message +
            '；' +
            second +
            ' ' +
            e2.message,
        );
      }
    }
  }
  // Fallback uses English store language labels; unknown tokens never imply no Chinese.
  const LANGUAGE_EN = [
    'English',
    'German',
    'French',
    'Italian',
    'Korean',
    'Spanish - Spain',
    'Simplified Chinese',
    'Traditional Chinese',
    'Russian',
    'Thai',
    'Japanese',
    'Portuguese - Portugal',
    'Polish',
    'Danish',
    'Dutch',
    'Finnish',
    'Norwegian',
    'Swedish',
    'Romanian',
    'Turkish',
    'Hungarian',
    'Czech',
    'Portuguese - Brazil',
    'Bulgarian',
    'Greek',
    'Arabic',
    'Ukrainian',
    'Spanish - Latin America',
    'Vietnamese',
    'Indonesian',
  ];
  function fallbackLanguages(html) {
    if (typeof html !== 'string' || !html.trim()) return null;
    const d = new DOMParser().parseFromString(html.replace(/<br\s*\/?\s*>/gi, '\n'), 'text/html');
    let text = d.body.textContent.split('\n')[0].trim();
    if (!text) return null;
    const rows = text
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const ls = [];
    for (const row of rows) {
      const name = row.replace(/\*/g, '').trim();
      let id = LANGUAGE_EN.findIndex((x) => x.toLowerCase() === name.toLowerCase());
      if (id < 0)
        id = { 'spanish': 5, 'portuguese': 11, 'brazilian portuguese': 22 }[name.toLowerCase()] ?? -1;
      if (id < 0) return null;
      ls.push({ id, listed: true, interface: false, subtitles: false, audio: row.includes('*') });
    }
    return ls.length ? ls : null;
  }
  async function fallback(g) {
    const j = await request(
      STORE + 'api/appdetails?' + new URLSearchParams({ appids: g.id, l: 'english', cc: countryCode() }),
      { auth: true },
    );
    const d = j?.[g.id];
    if (!d || !d.success || !d.data) return null;
    const x = d.data;
    await cacheMedia(g.id, x);
    const t = {
      game: 0,
      demo: 1,
      mod: 2,
      movie: 3,
      dlc: 4,
      guide: 5,
      software: 6,
      video: 7,
      series: 8,
      episode: 9,
      hardware: 10,
      music: 11,
      beta: 12,
      tool: 13,
      advertising: 14,
    }[String(x.type).toLowerCase()];
    return {
      type: t ?? g.type,
      name: g.name?.startsWith('App ') ? x.name : g.name,
      langs: fallbackLanguages(x.supported_languages),
      desc: g.desc || x.short_description || '',
      image: g.image || safe(x.header_image),
      genres: arr(x.genres)
        .map((v) => Number(v.id))
        .filter(Number.isFinite),
      windows: x.platforms ? !!x.platforms.windows : g.windows,
      categories: arr(x.categories).map((v) => Number(v.id)),
      ts: Date.now(),
    };
  }
  function applyStore(g, p) {
    const oldLang = g.langs;
    Object.assign(g, p, { name: p.name || g.name });
    if (p.langs == null && Array.isArray(oldLang)) g.langs = oldLang;
    if (p.langs == null) {
      markFailure(g, 'language', '未取得有效语言；如有旧数据则保留');
      return false;
    }
    delete g.failure;
    delete g.error;
    return true;
  }
  async function enrich(mode = 'auto', onlyId = null) {
    if (Date.now() < cooldownUntil()) {
      setReport('Steam 限流冷却中，' + beijingTime(cooldownUntil()) + ' 后可继续。');
      return;
    }
    let queue = games
      .filter((g) => (onlyId != null ? g.id === onlyId : due(g, mode)))
      .sort(
        (a, b) => (a.failure?.reason === 'deferred' ? -1 : 0) - (b.failure?.reason === 'deferred' ? -1 : 0),
      );
    let done = 0,
      ok = 0,
      removed = 0,
      fail = 0,
      fallbackCount = 0;
    const totals = {};
    for (let i = 0; i < queue.length; i += 25) {
      while (paused && !stop) await sleep(350);
      if (stop) break;
      const chunk = queue.slice(i, i + 25);
      let limited = false;
      try {
        const r = await browse(chunk.map((g) => g.id));
        if (!Array.isArray(r.store_items)) throw Error('商店批量数据结构异常');
        const map = new Map(r.store_items.map((x) => [Number(x.appid || x.id), x]));
        for (const g of chunk) {
          if (stop || limited) break;
          const x = map.get(g.id),
            reason = storeReason(x),
            parsed = reason ? null : parseItem(x);
          if (parsed && knownNonGame(parsed)) {
            g.type = parsed.type;
            removed++;
            done++;
            continue;
          }
          if (parsed && parsed.langs !== null) {
            applyStore(g, parsed);
            ok++;
            done++;
            continue;
          }
          if (parsed) {
            const old = g.langs;
            Object.assign(g, parsed, { name: parsed.name || g.name });
            if (Array.isArray(old)) g.langs = old;
          }
          let why = reason || 'language',
            message =
              reason === 'missing'
                ? '批量响应未包含此 AppID'
                : reason === 'unavailable'
                  ? 'Steam 未返回成功状态'
                  : reason === 'region'
                    ? 'Steam 明确返回地区限制'
                    : '';
          // Only limited fallback calls, never try to bypass a region restriction.
          if (why !== 'region' && fallbackCount < 30) {
            fallbackCount++;
            try {
              const f = await fallback(g);
              if (f && knownNonGame(f)) {
                g.type = f.type;
                removed++;
                done++;
                await sleep(1100);
                continue;
              }
              if (f && f.langs && isGame(f)) {
                applyStore(g, f);
                ok++;
                done++;
                await sleep(1100);
                continue;
              }
              if (f) {
                const old = g.langs;
                Object.assign(g, f);
                if (Array.isArray(old)) g.langs = old;
                why = isGame(g) ? 'language' : 'type';
              } else if (why === 'missing') message += '；备用商店也未返回数据';
            } catch (e) {
              if (rateError(e.message)) {
                why = 'rate';
                limited = true;
              } else if (stop || !opened) break;
              else if (why !== 'unavailable') why = 'network';
              message += '；备用接口：' + e.message;
            }
            await sleep(1100);
          } else if (why !== 'region' && fallbackCount >= 30) {
            message += '；备用查询尚未执行（本轮30次请求上限）';
            why = 'deferred';
          }
          markFailure(g, why, message);
          fail++;
          done++;
          totals[why] = (totals[why] || 0) + 1;
          if (why !== 'deferred') log('AppID ' + g.id + ' ' + g.error);
          else if (totals.deferred === 1)
            log('备用查询达到脚本每轮30次请求上限，其余条目暂未核实；下轮优先处理，不是 Steam 账号额度。');
        }
      } catch (e) {
        if (!opened || (stop && !rateError(e.message))) {
          await save();
          setReport('商店信息已停止，可继续。');
          return;
        }
        const why = batchFailureKind(e.message);
        if (why === 'rate') {
          rateUntil = Math.max(cooldownUntil(), Date.now() + HOUR);
          await save();
        }
        stop = true;
        log('商店批量查询已中止（未修改该批游戏的失败状态，' + chunk.length + ' 款）：' + e.message);
        prune();
        await save();
        setReport(
          why === 'rate'
            ? 'Steam 限流，本轮停止；1 小时后可继续。'
            : `商店批量接口异常，本轮已中止：${done}/${queue.length}，成功 ${ok}，剩余 ${queue.length - done} 待查询；请查看日志。`,
        );
        render();
        return;
      }
      prune();
      if (limited) rateUntil = Math.max(cooldownUntil(), Date.now() + HOUR);
      await save();
      setReport(
        `商店信息：${done}/${queue.length}，成功 ${ok}，排除 ${removed}，待核实 ${fail}；${games.filter(isGame).length} 款游戏`,
      );
      render();
      if (limited) {
        stop = true;
        setReport('Steam 限流，本轮停止；1 小时后可自动重试失败条目。');
        break;
      }
      await sleep(950);
    }
    if (Date.now() < cooldownUntil()) {
      setReport('Steam 限流，本轮停止；' + beijingTime(cooldownUntil()) + ' 后可继续。');
      return;
    }
    setReport(
      `商店信息${stop ? '已停止，可继续' : '处理结束'}：${done}/${queue.length}，成功 ${ok}，排除 ${removed}，待核实 ${fail}${
        Object.keys(totals).length
          ? '（' +
            Object.entries(totals)
              .map(([k, v]) => REASONS[k] + ' ' + v)
              .join('、') +
            '）'
          : ''
      }。${syncComplete ? '' : '游戏库同步未完整。'}`,
    );
  }

  async function scan(mode = 'auto', onlyId = null) {
    if (busy || !account) return;
    busy = true;
    stop = false;
    paused = false;
    render();
    try {
      await enrich(mode, onlyId);
    } catch (e) {
      setReport(e.message);
    } finally {
      busy = false;
      paused = false;
      render();
    }
  }
  async function refreshIndex(force = false) {
    if (patchBusy) return;
    patchBusy = true;
    sourceStatus = {};
    try {
      const candidates = (
        await Promise.all(
          SOURCES.map(async ([name, base]) => {
            let meta = null;
            try {
              const m = await indexRequest(base + 'meta.json');
              if (m.schema !== 1 || !m.hash || !m.counts?.games) throw Error('版本格式异常');
              meta = m;
              sourceStatus[name] = '版本读取成功';
              return { name, base, meta };
            } catch (e) {
              sourceStatus[name] = '版本读取失败：' + e.message;
              try {
                const data = await indexRequest(base + 'index.json');
                if (!validIndex(data)) throw Error('索引格式异常');
                sourceStatus[name] += '；直接索引成功';
                return {
                  name,
                  base,
                  meta: { built: data.built, rev: data.rev, upstream: data.upstream, counts: data.counts },
                  data,
                };
              } catch (e2) {
                sourceStatus[name] += '；直接索引失败：' + e2.message;
                log(name + ' ' + sourceStatus[name]);
                return null;
              }
            }
          }),
        )
      ).filter(Boolean);
      candidates.sort(
        (a, b) =>
          String(b.meta.built).localeCompare(String(a.meta.built)) ||
          Number(b.meta.rev || 0) - Number(a.meta.rev || 0),
      );
      let applied = false;
      for (const c of candidates) {
        const m = c.meta;
        if (
          idxMeta &&
          (String(m.built) < String(idxMeta.built) ||
            (m.built === idxMeta.built && Number(m.rev || 0) < Number(idxMeta.rev || 0)))
        )
          continue;
        if (!force && idx && m.hash && idxMeta?.hash === m.hash) {
          applied = true;
          sourceStatus[c.name] += '；缓存已核对为当前版本';
          idxMeta = { ...idxMeta, source: c.name, checked: now() };
          await put('index', { idx, idxMeta });
          break;
        }
        try {
          const data = c.data || (await indexRequest(c.base + 'index.json'));
          if (
            !validIndex(data) ||
            data.rev !== m.rev ||
            data.built !== m.built ||
            data.upstream !== m.upstream ||
            data.counts.games !== m.counts.games ||
            data.counts.patches !== m.counts.patches
          )
            throw Error('索引与版本文件不一致');
          if (idx) {
            const added = games.filter(
              (g) =>
                ['待汉化', '汉化中', '待测试'].includes(g.project?.status) &&
                patchState(g, idx) === 'none' &&
                patchState(g, data) === 'has',
            );
            if (added.length) notice = '新收录汉化：' + added.map((g) => g.name).join('、');
          }
          idx = data;
          idxMeta = { ...m, source: c.name, synced: now(), checked: now() };
          detailCache.clear();
          await put('index', { idx, idxMeta });
          sourceStatus[c.name] += '；索引有效';
          applied = true;
          break;
        } catch (e) {
          sourceStatus[c.name] += '；索引失败：' + e.message;
          log(c.name + ' ' + sourceStatus[c.name]);
        }
      }
      lastCheck = now();
      if (!applied) notice = '在线索引更新失败；' + (idx ? '保留上次有效缓存' : '补丁状态未知');
      else if (notice.startsWith('在线索引更新失败')) notice = '';
    } finally {
      patchBusy = false;
      render();
    }
  }
  function list() {
    const result = games.filter(
      (g) => passes(g, filters, idx, tagNames) && catPass(g.id, filters, catLookup, catCache, catFailed),
    );
    const k = filters.sort;
    return result.sort((a, b) => {
      let v = (g) =>
        k === 'patch'
          ? idx
            ? Number(idx.games[g.id]?.c || 0)
            : null
          : k === 'status'
            ? g.project?.changed || ''
            : g[k];
      let x = v(a),
        y = v(b);
      if (x == null || x === '') return y == null || y === '' ? a.id - b.id : 1;
      if (y == null || y === '') return -1;
      return (
        (typeof x === 'number' && typeof y === 'number'
          ? x - y
          : String(x).localeCompare(String(y), 'zh-CN', { numeric: true })) * (filters.desc ? -1 : 1) ||
        a.id - b.id
      );
    });
  }
  const options = (values, current) =>
    values
      .map((v) => {
        const [k, t] = Array.isArray(v) ? v : [v, v];
        return `<option value="${esc(k)}"${String(current) === String(k) ? ' selected' : ''}>${esc(t)}</option>`;
      })
      .join('');
  const sel = (id, values, current) => `<select id="${id}">${options(values, current)}</select>`;
  const field = (title, control) => `<label>${esc(title)}${control}</label>`;
  const input = (id, value, type = 'text', extra = '') =>
    `<input id="${id}" type="${type}" value="${esc(value)}" ${extra}>`;
  const sourceLabel = (g) => (g.own && g.family ? '个人＋家庭' : g.own ? '个人库' : '家庭库');
  const symbol = (v) => (v === null ? '?' : v ? '✓' : '×');
  const statusHTML = (v) =>
    `<span class="${v === true ? 'yes' : v === false ? 'no' : 'muted'}">${symbol(v)}</span>`;
  const patchLabel = (g) =>
    !idx
      ? '未知'
      : Number(idx.games[g.id]?.c || 0) > 0
        ? `${idx.games[g.id].c} 条`
        : Number(idx.games[g.id]?.r || 0) > 0
          ? '仅 R18'
          : '未收录';
  const allStatus = [['all', '全部状态'], ...STATES];
  function stats() {
    const a = games.filter(isGame);
    return [
      ['全部游戏', a.length],
      ['个人拥有', a.filter((g) => g.own).length],
      ['仅家庭共享', a.filter((g) => !g.own && g.family).length],
      ['无官方中文', a.filter((g) => cnState(g) === 'none').length],
      [
        '无中文且索引未收录',
        idx ? a.filter((g) => cnState(g) === 'none' && patchState(g, idx) === 'none').length : '—',
      ],
      [
        '社区已有登记',
        catFresh(catCache, catFailed)
          ? a.filter(
              (g) => catStatus(g.id, filters.communityLang || 'all', catLookup, catCache).kind === 'has',
            ).length
          : '—',
      ],
      [
        '社区暂无登记',
        catFresh(catCache, catFailed)
          ? a.filter(
              (g) => catStatus(g.id, filters.communityLang || 'all', catLookup, catCache).kind === 'none',
            ).length
          : '—',
      ],
      ['待汉化', a.filter((g) => g.project?.status === '待汉化').length],
      ['类型待核实', games.length - a.length],
      [
        '历史排除 AppID',
        Object.keys(excluded).length,
        '历史累计已排除的 AppID（根据商店或家庭库应用类型排除，不代表当前游戏库中的排除数量）',
      ],
    ];
  }
  const CSS = `:host{all:initial;font:14px/1.5 'Segoe UI','Microsoft YaHei',sans-serif;color:#d7e3f0}*{box-sizing:border-box}button,input,select,textarea{font:inherit;color:#e0edf9;background:#172638;border:1px solid #465a70;border-radius:4px;padding:6px 9px}button{cursor:pointer;background:#2c4359}button:hover{background:#3a5b77}button:disabled{opacity:.45;cursor:default}a{color:#8dd1ff;text-decoration:none}a:hover{text-decoration:underline}#panel{position:fixed;inset:0;z-index:2147483646;background:#151f2c;overflow:auto;display:flex;flex-direction:column}#panel[hidden]{display:none}header{display:flex;flex-wrap:wrap;gap:7px;align-items:center;padding:9px 20px;background:#1b2c3e;border-bottom:1px solid #47617b}h1{font-size:22px;margin:0;line-height:1.2;color:#f0f6ff}small,.muted{color:#a0b4c8}.grow{flex:1}.tabs,.toolbar,.foot{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:5px 22px}.tabs button.active{background:#285d94;border-color:#63adf3}.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(155px,1fr));gap:8px;margin:3px 22px 10px}.stat{background:#213347;border:1px solid #32495f;border-radius:6px;padding:5px 12px;min-width:0}.stat-label{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.gov-toast{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:8px 22px 0;padding:8px 12px;background:#26394d;border:1px solid #788fa4;border-radius:5px}.gov-toast[hidden]{display:none}.gov-toast span{flex:1}.stat b{display:block;font-size:20px;color:#a1d5ff}.filters{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:6px;padding:8px;margin:0 22px;background:#1b2939;border-radius:6px}.filters label{display:flex;flex-direction:column;gap:3px;font-size:12px;color:#bacbdc;min-width:0}.filters select,.filters input{min-width:0;width:100%;height:34px}.filters[hidden]{display:none}.languagefield{display:flex;flex-direction:column;gap:3px;font-size:12px;color:#bacbdc;min-width:0}.languagefield button{height:34px;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.langgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(125px,1fr));gap:4px 10px}.modal .langgrid label{margin:3px 0;display:flex;align-items:center;gap:5px}.langgrid input{accent-color:#69baff}.tablewrap{min-width:0;margin:0 22px;overflow:auto;flex:1;min-height:150px;border:1px solid #364b60}table{width:100%;border-collapse:collapse;min-width:1100px;font-size:13px}thead{position:sticky;top:0;z-index:1;background:#273b50}th{text-align:left;color:#aabfd2;white-space:nowrap;padding:9px 8px;cursor:pointer}td{padding:5px 8px;border-bottom:1px solid #2c4053;white-space:nowrap}tbody tr:nth-child(odd){background:#192839}tbody tr:hover{background:#294660}.catBtn{max-width:180px;white-space:normal;font-size:12px;text-align:left;overflow-wrap:anywhere}.gamecell{display:flex;align-items:center;gap:10px;min-width:235px;white-space:normal;max-width:480px}.gamecell img{width:100px;height:40px;object-fit:cover;background:#28394b;border-radius:3px}.gamecell a{font-weight:600;display:block}.gamecell>div{min-width:0;flex:1}.gamecell a,.gamecell small{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}.gamecell small{display:block;font-size:11px}.gamecell .rowreason{color:#f0cf79}.yes{color:#a4db82}.no{color:#e9a0a0}.warn{color:#f0cf79}.foot{background:#1a2838;border-top:1px solid #344a61;font-size:12px}.foot button{font-size:12px}.hidden{display:none!important}#hover{position:fixed;z-index:2147483647;width:min(680px,95vw);padding:12px;background:#263646;border:1px solid #6a8198;box-shadow:0 10px 30px #0009;border-radius:8px;max-height:85vh;overflow:auto}#hover[hidden]{display:none}.preview{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:13px;align-items:start}.preview-left,.preview-right{min-width:0}.preview-facts{padding:5px 8px;margin-top:5px;background:#1b2939;border-radius:4px}.preview-facts p{margin:4px 0!important}.preview #hdesc{max-height:11em;overflow:auto;scrollbar-width:thin}.preview img,.preview video{width:100%;aspect-ratio:16/9;object-fit:contain;background:#101720}.preview h2{font-size:19px;margin:0 0 5px;color:white}.preview p{font-size:12px;white-space:normal;overflow-wrap:anywhere;margin:6px 0}.tags{display:flex;flex-wrap:wrap;gap:4px}.tag{font-size:11px;background:#3b4b5d;padding:2px 5px;border-radius:3px}#dialog{position:fixed;z-index:2147483647;inset:0;background:#0009;display:grid;place-items:center}#dialog[hidden]{display:none}.modal{width:min(740px,95vw);max-height:88vh;overflow:auto;background:#213247;border:1px solid #60788e;padding:20px;border-radius:8px}.modal h2{margin-top:0}.modalHead{display:flex;align-items:center;gap:8px}.modalHead h2{min-width:0;overflow-wrap:anywhere;margin:0}.modalHead button{flex:none;white-space:nowrap}.myShareTools,#shareLinkActions{display:flex;flex-wrap:wrap;gap:5px;align-items:center;margin:8px 0}#shareLinkActions[hidden]{display:none!important}.myShareTools button{padding:5px 7px;white-space:nowrap}.myShareTools button.active{background:#285d94;border-color:#63adf3}.myShareGame p{margin:4px 0}.myShareGame .myShareLang{padding:7px 0}.myShareGame .myShareLang button{margin-top:3px}.myShareDetails{margin:5px 0 0;padding:6px 0 0;border-top:1px solid #40566b}.myShareDetails summary{cursor:pointer;color:#b8cadd}.myShareGame .myShareLang+.myShareLang{border-top:1px solid #344a61}.modal label[hidden]{display:none!important}.modal label{display:block;margin:9px 0}.modal textarea{width:100%;min-height:100px}.modal input[type=text],.modal input[type=url]{width:100%}.modal .patch{padding:10px 0;border-bottom:1px solid #40566b;overflow-wrap:anywhere}.modal p{white-space:pre-wrap}.report{color:#a7d7fb}.error{color:#ffb7a4}#notice{color:#ffe29a;padding:0 22px;overflow-wrap:anywhere}.toolbar input[type=checkbox],td input{accent-color:#69baff}#launch{position:fixed;right:20px;bottom:24px;z-index:99999;background:#245c88;color:#fff;border:1px solid #7bbce4;padding:12px 18px;border-radius:6px;box-shadow:0 3px 14px #0008;font-weight:bold} @media(max-width:750px){header,.tabs,.toolbar,.foot{padding:8px}.stats,.filters,.tablewrap{margin-left:8px;margin-right:8px}.preview{grid-template-columns:1fr}}`;
  function mount() {
    root = document.createElement('div');
    root.id = 'slf-root';
    document.body.append(root);
    sh = root.attachShadow({ mode: 'open' });
    sh.innerHTML = `<style>${CSS}</style><button id="launch">🎮 游戏汉化筛选</button><section id="panel" hidden><header><div><h1>Steam 游戏汉化综合助手</h1><small>Steam Localization Hub · V${VERSION}</small></div><div class="grow"></div><button id="sync">同步游戏库</button><button id="refresh">更新汉化索引</button><button id="catRefresh">更新社区索引</button><button id="scan">继续到期查询</button><button id="retry">重试未知 / 失败</button><button id="force">重新核实商店数据</button><button id="communitySettings">社区账号</button><button id="mainGovernance">社区通知</button><button id="settings">设置</button><button id="versionCheck">版本 / 更新</button><button id="export">导出 / 备份</button><button id="close">关闭 ×</button></header><div id="governanceToast" class="gov-toast" role="status" hidden><span></span><button id="govToastOpen">查看通知</button><button id="govToastClose">关闭提醒</button></div><div id="tabs" class="tabs"></div><div id="stats" class="stats"></div><div id="filters" class="filters"></div><div class="toolbar"><span id="count"></span><span class="grow"></span><button id="filterToggle" aria-expanded="true">收起筛选</button><button id="reset">重置筛选</button><button id="pause">暂停</button><button id="stop">停止</button><button id="batch">批量状态</button><button id="errors">查询日志</button></div><div id="notice"></div><div class="tablewrap"><table><thead><tr><th><input type="checkbox" id="selectAll" title="勾选当前页"></th><th data-sort="name">游戏名称 ↕</th><th>来源</th><th>简中</th><th>繁中</th><th data-sort="patch">汉化补丁 ↕</th><th>社区汉化</th><th data-sort="rate">好评率 ↕</th><th data-sort="reviews">评价数 ↕</th><th data-sort="released">发行日期 ↕</th><th data-sort="acquired">获得日期 ↕</th><th>项目状态</th><th>操作</th></tr></thead><tbody id="rows"></tbody></table></div><div class="toolbar" id="pager"></div><div class="foot"><span id="report" class="report"></span><span class="grow"></span><span id="storageStatus" class="muted" title="私人记录保存状态">未登录</span><span id="cloudFoot"></span><span id="indexstatus"></span><span id="catStatus" class="muted"></span></div></section><div id="hover" hidden></div><div id="dialog" hidden><div class="modal" id="modal"></div></div>`;
    const on = (id, event, fn) => sh.getElementById(id).addEventListener(event, fn);
    on('launch', 'click', openPanel);
    on('close', 'click', closePanel);
    on('sync', 'click', sync);
    on('refresh', 'click', () => refreshIndex(true));
    on('catRefresh', 'click', () => void refreshCatalog(true));
    on('scan', 'click', () => scan());
    on('retry', 'click', () => scan('unknown'));
    on('force', 'click', () => {
      if (confirm('重新查询全部保留游戏的商店信息？')) scan('all');
    });
    on('settings', 'click', settings);
    on('communitySettings', 'click', (e) => {
      if (e.isTrusted) communityDialog();
    });
    on('mainGovernance', 'click', (e) => {
      if (e.isTrusted) void governanceDialog();
    });
    on('govToastOpen', 'click', (e) => {
      if (e.isTrusted) {
        sh.getElementById('governanceToast').hidden = true;
        void governanceDialog();
      }
    });
    on('govToastClose', 'click', (e) => {
      if (e.isTrusted) sh.getElementById('governanceToast').hidden = true;
    });
    on('versionCheck', 'click', versionDialog);
    on('export', 'click', exports);
    on('filterToggle', 'click', () => {
      const el = sh.getElementById('filters'),
        btn = sh.getElementById('filterToggle');
      el.hidden = !el.hidden;
      btn.textContent = el.hidden ? '展开筛选' : '收起筛选';
      btn.setAttribute('aria-expanded', String(!el.hidden));
    });
    on('reset', 'click', () => {
      filters = cleanFilters(null);
      page = 0;
      renderFilters();
      render();
      void saveLocalFilters();
    });
    on('pause', 'click', () => {
      paused = !paused;
      render();
    });
    on('stop', 'click', () => {
      stop = true;
      paused = false;
      render();
    });
    on('batch', 'click', batch);
    on('errors', 'click', () =>
      modal(
        '查询日志',
        `<h3>汉化索引数据源（本轮）</h3><p>${esc(
          Object.entries(sourceStatus)
            .map(([k, v]) => k + '：' + v)
            .join('\n') || '尚未检查',
        )}</p><h3>查询日志（最近 200 条）</h3><p>${esc(errors.join('\n') || '暂无错误')}</p><p>未收录不代表确定不存在汉化；未知语言不会列入默认候选。</p>`,
      ),
    );
    on('selectAll', 'change', (e) => {
      for (const g of currentPage()) e.target.checked ? selected.add(g.id) : selected.delete(g.id);
      renderRows();
    });
    sh.querySelector('thead').addEventListener('click', (e) => {
      const k = e.target.closest('[data-sort]')?.dataset.sort;
      if (k) {
        filters.desc =
          filters.sort === k
            ? !filters.desc
            : ['rate', 'reviews', 'released', 'acquired', 'patch'].includes(k);
        filters.sort = k;
        page = 0;
        render();
        void saveLocalFilters();
      }
    });
    bindBackdropClose(sh.getElementById('dialog'), closeModal);
    const hover = sh.getElementById('hover');
    hover.addEventListener('pointerenter', () => clearTimeout(hideTimer));
    hover.addEventListener('pointerleave', scheduleHide);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && opened) {
        if (!sh.getElementById('dialog').hidden) closeModal();
        else if (!hover.hidden) hideHover();
        else closePanel();
      }
    });
    window.addEventListener('resize', hideHover);
    renderFilters();
    render();
    GM_registerMenuCommand('打开游戏汉化筛选助手', openPanel);
    GM_registerMenuCommand('检查脚本更新', () => {
      if (!opened) void openPanel();
      versionDialog();
    });
  }
  function renderFilters() {
    const f = filters;
    sh.getElementById('filters').innerHTML = [
      field('搜索名称 / AppID', input('q', f.q, 'search', 'placeholder="搜索…"')),
      field(
        '游戏来源',
        sel(
          'source',
          [
            ['all', '全部游戏'],
            ['own', '个人拥有'],
            ['family', '家庭共享'],
            ['shared', '仅家庭共享'],
            ['both', '个人＋家庭'],
          ],
          f.source,
        ),
      ),
      field(
        '官方中文',
        sel(
          'cn',
          [
            ['none', '无简中、无繁中'],
            ['has', '有中文'],
            ['simp', '仅简中'],
            ['trad', '仅繁中'],
            ['both', '双中文'],
            ['unknown', '未知'],
            ['all', '不限'],
          ],
          f.cn,
        ),
      ),
      field(
        '汉化补丁',
        sel(
          'patch',
          [
            ['none', '索引未收录汉化'],
            ['has', '已收录汉化'],
            ['unknown', '未知'],
            ['all', '不限'],
          ],
          f.patch,
        ),
      ),
      field(
        '社区汉化',
        sel(
          'community',
          [
            ['all', '不限'],
            ['none', '暂无登记'],
            ['has', '已有登记'],
            ...CAT_DISPLAY_STATES.map((st) => [st, CAT_LABELS[st]]),
            ['unknown', '查询未知'],
            ['stale', '查询过期'],
          ],
          f.community,
        ),
      ),
      field(
        '社区目标语言',
        sel(
          'communityLang',
          [
            ['all', '不限'],
            ['zh-CN', '简体中文'],
            ['zh-TW', '繁体中文'],
          ],
          f.communityLang,
        ),
      ),
      field(
        '应用类型',
        sel(
          'type',
          [
            ['all', '全部游戏（含 Mod）'],
            ['0', '正式游戏'],
            ['2', 'Mod'],
            ['unknown', '类型待核实'],
          ],
          f.type,
        ),
      ),
      field(
        '标签（空格分隔）',
        input(
          'tags',
          f.tags,
          'search',
          'placeholder="如：冒险 解谜" title="空格或逗号分隔，需全部匹配；多词标签用双引号"',
        ),
      ),
      field('查询状态', sel('reason', [['all', '不限'], ...Object.entries(REASONS)], f.reason)),
      field('项目状态', sel('status', allStatus, f.status)),
      field('最低好评率 (%)', input('rate', f.rate, 'number', 'min="0" max="100" placeholder="不限"')),
      field('最低评价数', input('reviews', f.reviews, 'number', 'min="0" placeholder="不限"')),
      field('发售日期起', input('from', f.from, 'date')),
      field('发售日期止', input('to', f.to, 'date')),
      field(
        '单人 / 多人',
        sel(
          'mode',
          [
            ['all', '不限'],
            ['single', '支持单人'],
            ['multi', '支持多人'],
          ],
          f.mode,
        ),
      ),
      field(
        'Windows',
        sel(
          'windows',
          [
            ['all', '不限'],
            ['yes', '支持'],
            ['no', '不支持'],
          ],
          f.windows,
        ),
      ),
      '<div class="languagefield"><span>支持语言</span><button id="langs" type="button" title="点击选择多种语言">' +
        esc(languageSummary(f.langs)) +
        ' ▾</button></div>',
    ].join('');
    for (const k of [
      'q',
      'source',
      'cn',
      'patch',
      'community',
      'communityLang',
      'type',
      'reason',
      'status',
      'rate',
      'reviews',
      'from',
      'to',
      'tags',
      'mode',
      'windows',
    ]) {
      const el = sh.getElementById(k);
      el.addEventListener(el.tagName === 'INPUT' ? 'input' : 'change', () => {
        filters[k] = el.value;
        page = 0;
        render();
        void saveLocalFilters();
      });
    }
    sh.getElementById('langs').onclick = languageDialog;
  }
  function languageSummary(ids) {
    const names = arr(ids)
      .map((i) => LANG[Number(i)])
      .filter(Boolean);
    return names.length === 0
      ? '不限'
      : names.length <= 2
        ? names.join('、')
        : '已选 ' + names.length + ' 种语言';
  }
  function languageDialog() {
    const chosen = new Set(arr(filters.langs).map(Number));
    const m = modal(
      '支持语言（可多选）',
      `<p>不选任何语言即不限；选中多种语言时须全部支持。</p><div class="langgrid">${LANG.map((name, i) => `<label><input type="checkbox" value="${i}" ${chosen.has(i) ? 'checked' : ''}> ${esc(name)}</label>`).join('')}</div><p><button id="langClear">清空选择</button> <button id="langApply">应用筛选</button></p>`,
    );
    m.querySelector('#langClear').onclick = () =>
      m.querySelectorAll('.langgrid input').forEach((el) => (el.checked = false));
    m.querySelector('#langApply').onclick = () => {
      filters.langs = [...m.querySelectorAll('.langgrid input:checked')].map((el) => Number(el.value));
      page = 0;
      closeModal();
      renderFilters();
      render();
      void saveLocalFilters();
    };
  }
  let resultCache = [],
    rowsDirty = false;
  function currentPage() {
    return resultCache.slice(page * Number(filters.size), (page + 1) * Number(filters.size));
  }
  function render() {
    if (!sh) return;
    resultCache = list();
    const max = Math.max(0, Math.ceil(resultCache.length / Number(filters.size)) - 1);
    page = Math.min(max, Math.max(0, page));
    sh.getElementById('tabs').innerHTML = [['all', '全部游戏'], ...STATES.slice(1).map((s) => [s, s])]
      .map(
        ([s, t]) =>
          `<button data-status="${esc(s)}" class="${filters.status === s ? 'active' : ''}">${esc(t)} (${s === 'all' ? games.filter(isGame).length : games.filter((g) => isGame(g) && displayProjectStatus(g.project?.status) === s).length})</button>`,
      )
      .join('');
    sh.getElementById('tabs')
      .querySelectorAll('button')
      .forEach(
        (b) =>
          (b.onclick = () => {
            filters.status = b.dataset.status;
            if (filters.status !== 'all') {
              filters.cn = 'all';
              filters.patch = 'all';
              filters.type = 'all';
            }
            page = 0;
            renderFilters();
            render();
            void saveLocalFilters();
          }),
      );
    sh.getElementById('stats').innerHTML = stats()
      .map(
        ([k, v, tip]) =>
          `<div class="stat" title="${esc(tip || k)}"><span class="stat-label">${esc(k)}</span><b>${typeof v === 'number' ? fmt(v) : esc(v)}</b></div>`,
      )
      .join('');
    sh.getElementById('count').textContent =
      `符合 ${fmt(resultCache.length)} 款 · 语言未知 ${fmt(games.filter((g) => isGame(g) && cnState(g) === 'unknown').length)} · 已选 ${selected.size}`;
    sh.getElementById('notice').textContent =
      notice || (!syncComplete && games.length ? '游戏库尚未完整核验；可能存在遗漏。' : '');
    sh.getElementById('report').textContent = report;
    sh.getElementById('indexstatus').textContent =
      (idxMeta
        ? `索引 ${idxMeta.source} · ${beijingTime(idxMeta.built)} r${idxMeta.rev} · ${fmt(idx.counts.games)} 款 / ${fmt(idx.counts.patches)} 条 · 最后成功 ${beijingTime(idxMeta.synced, '未知')} · 最近检查 ${beijingTime(lastCheck || idxMeta.checked || idxMeta.synced, '未知')}`
        : '汉化索引尚未取得') + ` | 游戏库 ${beijingTime(lastSync, '未同步')}`;
    for (const k of ['sync', 'scan', 'retry', 'force']) sh.getElementById(k).disabled = busy;
    sh.getElementById('pause').disabled = !busy;
    sh.getElementById('pause').textContent = paused ? '继续' : '暂停';
    sh.getElementById('stop').disabled = !busy;
    sh.getElementById('refresh').disabled = patchBusy;
    sh.getElementById('catRefresh').disabled = catBusy || Date.now() < catRetry;
    sh.getElementById('catStatus').textContent =
      catRefreshText() + (Date.now() < catRetry ? ' · 暂时冷却' : '');
    if (hoverId && busy) {
      rowsDirty = true;
    } else renderRows();
    sh.getElementById('pager').innerHTML =
      `<button id="prev" ${page === 0 ? 'disabled' : ''}>上一页</button><span>第 ${page + 1} / ${max + 1} 页</span><button id="next" ${page >= max ? 'disabled' : ''}>下一页</button>${sel('pageSize', [50, 100, 200], filters.size)}<span class="muted">条/页</span>${input('goto', page + 1, 'number', `min="1" max="${max + 1}" style="width:90px"`)}<button id="go">跳转</button>`;
    sh.getElementById('prev').onclick = () => {
      page--;
      render();
    };
    sh.getElementById('next').onclick = () => {
      page++;
      render();
    };
    sh.getElementById('pageSize').onchange = (e) => {
      filters.size = Number(e.target.value);
      page = 0;
      render();
      void saveLocalFilters();
    };
    sh.getElementById('go').onclick = () => {
      page = Math.min(max, Math.max(0, Math.floor(Number(sh.getElementById('goto').value) || 1) - 1));
      render();
    };
  }
  function renderRows() {
    rowsDirty = false;
    hideHover();
    const rows = currentPage();
    sh.getElementById('selectAll').checked = !!rows.length && rows.every((g) => selected.has(g.id));
    sh.getElementById('rows').innerHTML =
      rows
        .map(
          (g) =>
            `<tr data-id="${g.id}"><td><input type="checkbox" class="choose" ${selected.has(g.id) ? 'checked' : ''}></td><td><div class="gamecell"><img loading="lazy" referrerpolicy="no-referrer" src="${esc(safe(g.image) || cover(g.id))}" alt=""><div><a class="gamename" href="${STORE}app/${g.id}/" target="_blank" rel="noopener noreferrer">${esc(g.name || 'App ' + g.id)}</a><small>AppID ${g.id}${g.enName && g.enName !== g.name ? ' · ' + esc(g.enName) : ''}${g.error ? ` · <span class="rowreason" title="${esc(g.error + (g.failure?.next ? ' · 下次 ' + beijingTime(g.failure.next) : ''))}">${esc(REASONS[g.failure?.reason] || '查询异常')}</span>` : ''}</small></div></div></td><td title="${esc(arr(g.owners).join(', '))}">${sourceLabel(g)}</td><td>${statusHTML(hasLang(g, 6))}</td><td>${statusHTML(hasLang(g, 7))}</td><td><button class="patchBtn" title="查看补丁详情">${esc(patchLabel(g))}</button></td><td><button class="catBtn" title="${esc(catStatus(g.id, filters.communityLang || 'all', catLookup, catCache, catFailed).summary + ' · 不同语言分别计数；点击查看全部登记')}">${esc(catStatus(g.id, filters.communityLang || 'all', catLookup, catCache, catFailed, Date.now(), filters.community).label)}</button></td><td class="${g.rate >= 80 ? 'yes' : ''}">${g.rate == null ? '—' : g.rate + '%'}</td><td>${fmt(g.reviews)}</td><td>${esc(g.released || '—')}</td><td>${esc(g.acquired || '—')}</td><td>${esc(displayProjectStatus(g.project?.status))}</td><td><button class="mark" ${quickProjectStatus(g.project?.status || '未处理') === null ? 'disabled aria-disabled="true"' : ''} title="${quickProjectStatus(g.project?.status || '未处理') === null ? '已有项目状态，请通过编辑修改' : '加入或移出待汉化'}">${g.project?.status === '待汉化' ? '★' : '☆'}</button> <button class="edit">编辑</button> <button class="singleUpdate" title="单独重新查询此游戏">更新</button></td></tr>`,
        )
        .join('') ||
      '<tr><td colspan="13" style="padding:30px;text-align:center">没有符合条件的游戏。首次同步时请等待商店数据查询，或选择「不限 / 未知」查看未核实数据。</td></tr>';
    const by = new Map(rows.map((g) => [g.id, g]));
    for (const tr of sh.querySelectorAll('#rows tr[data-id]')) {
      const g = by.get(Number(tr.dataset.id));
      const img = tr.querySelector('img');
      img.onerror = () => {
        if (img.src !== cover(g.id)) img.src = cover(g.id);
        else {
          img.onerror = null;
          img.style.visibility = 'hidden';
        }
      };
      tr.querySelector('.choose').onchange = (e) => {
        e.target.checked ? selected.add(g.id) : selected.delete(g.id);
        sh.getElementById('count').textContent = `符合 ${fmt(resultCache.length)} 款 · 已选 ${selected.size}`;
        sh.getElementById('selectAll').checked = rows.every((x) => selected.has(x.id));
      };
      tr.querySelector('.patchBtn').onclick = () => patchDetails(g);
      tr.querySelector('.catBtn').onclick = () => void publicDetails(g);
      tr.querySelector('.mark').onclick = (e) => {
        if (!e.isTrusted) return;
        const next = quickProjectStatus(projectForDisplay(records[g.id]).status);
        if (next !== null) void setProject(g, { status: next });
      };
      tr.querySelector('.edit').onclick = () => edit(g);
      tr.querySelector('.singleUpdate').disabled = busy;
      tr.querySelector('.singleUpdate').onclick = () => scan('all', g.id);
      for (const [el, allowed] of [
        [img, prefs.cover],
        [tr.querySelector('.gamename'), prefs.name],
      ])
        if (allowed) {
          el.addEventListener('pointerenter', () => scheduleHover(g, el));
          el.addEventListener('pointerleave', scheduleHide);
        }
    }
  }
  function setProject(g, changes, redraw = true) {
    if (!storageReady || currentSteamID() !== account) return Promise.resolve(false);
    const me = account,
      previous = projectForDisplay(records[g.id]).status,
      previousRepo = projectForDisplay(records[g.id]).repo || '';
    g.project = projectRecord({
      ...g.project,
      ...changes,
      ...(Object.hasOwn(changes, 'status')
        ? { status: preserveProjectStatus(previous, changes.status) }
        : {}),
      deleted: false,
      rev: records[g.id]?.rev || 0,
      changed: new Date().toISOString(),
    });
    records[g.id] = g.project;
    if (redraw) {
      render();
      setStorageStatus('正在保存项目记录…');
      return save().then((ok) => {
        if (
          ok &&
          account === me &&
          (previous !== projectForDisplay(records[g.id]).status ||
            previousRepo !== (projectForDisplay(records[g.id]).repo || ''))
        )
          void sharingQueueChanges(me, [g.id]);
        if (opened) render();
        return ok;
      });
    }
    return Promise.resolve(true);
  }
  function resetProject(g) {
    if (!storageReady || currentSteamID() !== account) return Promise.resolve(false);
    const me = account;
    records[g.id] = projectRecord({
      status: '未处理',
      deleted: true,
      changed: new Date().toISOString(),
      rev: records[g.id]?.rev || 0,
    });
    g.project = projectForDisplay(records[g.id]);
    setStorageStatus('正在保存删除标记…');
    return save().then((ok) => {
      if (ok && account === me) void sharingQueueChanges(me, [g.id]);
      render();
      return ok;
    });
  }
  function modal(title, html, back = null) {
    hideHover();
    const m = sh.getElementById('modal');
    m.innerHTML = `<div class="modalHead"><h2 class="grow">${esc(title)}</h2>${back ? '<button id="modalBack">返回</button>' : ''}<button id="modalClose">关闭 ×</button></div>${html}`;
    sh.getElementById('dialog').hidden = false;
    sh.getElementById('modalClose').onclick = closeModal;
    if (back)
      sh.getElementById('modalBack').onclick = (e) => {
        if (e.isTrusted) back();
      };
    return m;
  }
  function closeModal() {
    sh.getElementById('dialog').hidden = true;
  }

  const draftWrites = new Map();
  function localDraftKey(me, id) {
    return 'slf-edit-draft-v1:' + me + ':' + id;
  }
  function registrationDraftKey(me, uid, id) {
    return 'slf-registration-draft-v1:' + me + ':' + uid + ':' + id;
  }
  async function draftGet(key) {
    try {
      await draftWrites.get(key);
      return await GM_getValue(key, null);
    } catch {
      return null;
    }
  }
  function draftPut(key, value) {
    const prev = draftWrites.get(key) || Promise.resolve();
    const job = prev.catch(() => {}).then(() => GM_setValue(key, value));
    draftWrites.set(key, job);
    job
      .finally(() => {
        if (draftWrites.get(key) === job) draftWrites.delete(key);
      })
      .catch(() => {});
    return job;
  }

  async function edit(g, registrationLanguage = null) {
    const me = account,
      original = copy(records[g.id] || null),
      base = editDraftFields(original),
      key = localDraftKey(me, g.id),
      savedDraft = await draftGet(key);
    if (!opened || account !== me) return;
    const restored =
        savedDraft && object(savedDraft.fields) && STORED_STATES.includes(savedDraft.fields.status),
      p = restored ? editDraftFields(savedDraft.fields) : base;
    const m = modal(
      g.name,
      `<p id="draftStatus" class="muted">${restored ? (same(savedDraft.base, base) ? '已恢复上次未保存的编辑草稿' : '已恢复草稿；正式记录在此期间发生变化，保存前请核对') : '未保存的输入仅缓存在本机，不会上传'}</p><label>项目状态 ${sel('editState', STATES, p.status)}</label><label>私人备注<textarea id="note">${esc(p.note || '')}</textarea></label><label>第三方汉化链接${input('manual', p.manual || '', 'url')}</label><label>自己的 GitHub / 发布链接${input('repo', p.repo || '', 'url')}</label><p class="muted">个人链接默认不公开。社区登记时可明确选择引用已保存的自己的发布链接。</p><p><button id="editSave">保存</button> <button id="editSharing">保存并社区登记</button> <button id="editRevoke">撤销社区登记</button> <button id="editReset">清除项目记录</button> <button id="discardDraft">放弃草稿</button></p><p id="editSaveStatus" class="muted"></p>`,
    );
    const saveBtn = m.querySelector('#editSave'),
      resetBtn = m.querySelector('#editReset'),
      shareBtn = m.querySelector('#editSharing'),
      revokeBtn = m.querySelector('#editRevoke'),
      statusEl = m.querySelector('#editSaveStatus'),
      discardBtn = m.querySelector('#discardDraft'),
      buttons = [saveBtn, resetBtn, shareBtn, revokeBtn, discardBtn];
    let working = false;
    const active = () =>
      opened &&
      account === me &&
      !sh.getElementById('dialog').hidden &&
      m.querySelector('#editSaveStatus') === statusEl;
    const fields = () => ({
      status: m.querySelector('#editState').value,
      note: m.querySelector('#note').value,
      manual: m.querySelector('#manual').value,
      repo: m.querySelector('#repo').value,
    });
    const cache = () => {
      if (working || !active()) return;
      const v = fields();
      void draftPut(key, same(v, base) ? null : { base: restored ? savedDraft.base : base, fields: v })
        .then(() => {
          if (active()) m.querySelector('#draftStatus').textContent = '草稿已保留在本机，尚未正式保存';
        })
        .catch(() => {
          if (active()) m.querySelector('#draftStatus').textContent = '草稿缓存失败，请先保存或复制内容';
        });
    };
    for (const id of ['editState', 'note', 'manual', 'repo']) {
      const e = m.querySelector('#' + id);
      e.oninput = e.onchange = cache;
    }
    discardBtn.onclick = async (e) => {
      if (!e.isTrusted || working || !confirm('放弃未保存草稿，恢复正式记录？')) return;
      await draftPut(key, null);
      if (active()) await edit(g, registrationLanguage);
    };
    const finish = async (fn, register = false) => {
      if (working || !active()) return;
      working = true;
      const inputs = ['editState', 'note', 'manual', 'repo'].map((id) => m.querySelector('#' + id));
      for (const b of [...buttons, ...inputs]) b.disabled = true;
      statusEl.textContent = '正在保存…';
      try {
        await draftPut(key, { base: restored ? savedDraft.base : base, fields: fields() });
        const ok = await fn();
        if (!ok) throw Error('保存失败，请保留网页并导出备份。');
        await draftPut(key, null);
        if (active()) {
          if (register) await sharingDialog(g, registrationLanguage);
          else closeModal();
        }
      } catch (e) {
        if (active()) statusEl.textContent = e.message || '保存失败，请保留网页并导出备份。';
      } finally {
        working = false;
        for (const b of [...buttons, ...inputs]) b.disabled = false;
      }
    };
    const saveDraft = () => {
      const current = records[g.id];
      if (current && !same(current, original)) addConflict(storageConflicts, String(g.id), current);
      return setProject(g, fields());
    };
    saveBtn.onclick = (e) => {
      if (e.isTrusted) return finish(saveDraft);
    };
    shareBtn.onclick = (e) => {
      if (e.isTrusted) return finish(saveDraft, true);
    };
    revokeBtn.onclick = (e) => {
      if (e.isTrusted && !working && active()) void sharingRevokeDialog(g);
    };
    resetBtn.onclick = (e) => {
      if (e.isTrusted && confirm('清除此游戏的个人状态、备注及链接？会保留删除标记，防止旧备份自动恢复。'))
        return finish(() => resetProject(g));
    };
  }
  function batch() {
    if (!selected.size) {
      modal('批量修改', '<p>请先勾选需要修改的游戏。</p>');
      return;
    }
    modal(
      '批量修改',
      `<p>已选 ${selected.size} 款游戏</p>${sel('batchState', STATES, '待汉化')} <button id="batchSave">应用</button><p id="batchSaveStatus" class="muted"></p>`,
    );
    sh.getElementById('batchSave').onclick = async () => {
      const btn = sh.getElementById('batchSave'),
        el = sh.getElementById('batchSaveStatus'),
        status = sh.getElementById('batchState').value;
      btn.disabled = true;
      el.textContent = '正在保存…';
      const changed = games
        .filter(
          (g) =>
            selected.has(g.id) && displayProjectStatus(projectForDisplay(records[g.id]).status) !== status,
        )
        .map((g) => g.id);
      for (const g of games) if (selected.has(g.id)) setProject(g, { status }, false);
      setStorageStatus('正在保存项目记录…');
      const me = account;
      if (await save()) {
        if (account === me) void sharingQueueChanges(me, changed);
        selected.clear();
        closeModal();
        render();
      } else {
        el.textContent = '保存失败，请导出备份。';
        btn.disabled = false;
      }
    };
  }
  function versionDialog() {
    modal(
      '脚本版本 / 更新',
      '<p>当前版本：V' +
        VERSION +
        '（Greasy Fork 版）</p><p>请在 Tampermonkey 管理面板启用或手动检查脚本更新。更新由脚本管理器及 Greasy Fork 提供，本脚本不自行检查或下载新版本。</p><p>' +
        links(RELEASE_LOG, '查看更新日志') +
        '</p>',
    );
  }
  function settings() {
    modal(
      '设置',
      Object.entries({
        cover: '悬停封面时预览',
        name: '悬停名称时预览',
        video: '自动播放静音宣传视频',
        shots: '无视频时轮播截图',
      })
        .map(
          ([k, t]) =>
            `<label><input id="pref_${k}" type="checkbox" ${prefs[k] ? 'checked' : ''}> ${esc(t)}</label>`,
        )
        .join('') +
        `<label>预览延迟 ${sel('pref_delay', [0, 200, 300, 500, 1000], prefs.delay)} 毫秒</label><button id="prefSave">保存设置</button> <button id="cloudSettings">GitHub 私人云端备份</button>`,
    );
    sh.getElementById('cloudSettings').onclick = () => void cloudDialog();
    sh.getElementById('prefSave').onclick = () => {
      for (const k of ['cover', 'name', 'video', 'shots']) prefs[k] = sh.getElementById('pref_' + k).checked;
      prefs.delay = Number(sh.getElementById('pref_delay').value);
      void save();
      closeModal();
      render();
    };
  }
  function download(name, content, type) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  function csv(rows) {
    const header = [
      'AppID',
      '游戏名称',
      '原名',
      '来源',
      '简中',
      '繁中',
      '支持语言',
      '汉化索引',
      '好评率',
      '评价数',
      '发行日期',
      '状态',
      '备注',
      '第三方链接',
      '发布链接',
    ];
    const lines = rows.map((g) => [
      g.id,
      g.name,
      g.enName,
      sourceLabel(g),
      symbol(hasLang(g, 6)),
      symbol(hasLang(g, 7)),
      g.langs
        ? g.langs
            .filter((l) => l.interface || l.audio || l.subtitles || l.listed)
            .map((l) => LANG[l.id] || l.id)
            .join(' / ')
        : '未知',
      patchLabel(g),
      g.rate,
      g.reviews,
      g.released,
      displayProjectStatus(g.project?.status),
      g.project?.note,
      g.project?.manual,
      g.project?.repo,
    ]);
    return '\uFEFF' + [header, ...lines].map((r) => r.map(csvCell).join(',')).join('\r\n');
  }
  function localBackupName(prefix) {
    return prefix + '-' + beijingTime(Date.now()).slice(0, 10) + '.json';
  }
  function conflictDialog() {
    const me = account,
      entries = Object.entries(filterDismissed(storageConflicts, storageDismissed)).flatMap(([id, vs]) =>
        vs.map((r) => ({ id, r, key: conflictIdentity(id, r) })),
      );
    const m = modal(
      '项目冲突及历史恢复',
      `<p>保留同一项目的冲突版本及导入时被保护的旧版本（每款最多20条）。点击恢复将创建新版本，不会静默覆盖其他记录。清除仅移除所选历史版本，不改变当前项目、社区登记或 GitHub 旧提交。</p>${entries.length ? `<p><button id="dismissAllHistory">清除全部当前历史（${entries.length}）</button></p>` : ''}${entries.length ? entries.map(({ id, r, key }) => `<div class="patch"><b>AppID ${esc(id)} · ${esc(r.deleted ? '已清除' : r.status)}</b><p>${esc(beijingTime(r.changed))} · 版本 ${r.rev}</p><p>${esc(r.note)}\n${esc(r.manual)}\n${esc(r.repo)}</p><button data-restore="${esc(key)}">恢复此版本</button> <button data-dismiss="${esc(key)}">清除此历史</button></div>`).join('') : '<p>没有冲突版本。</p>'}`,
    );
    const active = () =>
      account === me &&
      storageReady &&
      currentSteamID() === me &&
      !sh.getElementById('dialog').hidden &&
      m.querySelector('[data-history-status]') === status;
    const status = document.createElement('p');
    status.dataset.historyStatus = '1';
    status.className = 'muted';
    m.append(status);
    let working = false;
    const run = async (fn) => {
      if (working || !active()) return;
      working = true;
      const buttons = [...m.querySelectorAll('button')].filter((b) => b.id !== 'modalClose');
      buttons.forEach((b) => (b.disabled = true));
      try {
        await fn();
        if (active()) {
          render();
          conflictDialog();
        }
      } catch (e) {
        if (active()) status.textContent = e.message;
      } finally {
        working = false;
        buttons.forEach((b) => (b.disabled = false));
      }
    };
    const dismiss = async (targets) => {
      storageDismissed = dismissVersions(storageDismissed, targets);
      storageConflicts = filterDismissed(storageConflicts, storageDismissed);
      if (!(await save())) throw Error('清除标记尚未成功保存，请重新核对双重存储。');
    };
    const all = m.querySelector('#dismissAllHistory');
    if (all)
      all.onclick = (e) => {
        if (
          e.isTrusted &&
          confirm('清除当前显示的 ' + entries.length + ' 条历史？当前项目不变，已清除版本无法在此列表恢复。')
        )
          void run(() => dismiss(entries));
      };
    for (const b of m.querySelectorAll('[data-dismiss]'))
      b.onclick = (e) => {
        const entry = entries.find((x) => x.key === b.dataset.dismiss);
        if (e.isTrusted && entry && confirm('确认清除这一历史版本？当前项目不变。'))
          void run(() => dismiss([entry]));
      };
    for (const b of m.querySelectorAll('[data-restore]'))
      b.onclick = (e) => {
        const entry = entries.find((x) => x.key === b.dataset.restore);
        if (!e.isTrusted || !entry || !confirm('确认将该历史版本恢复为当前项目记录？')) return;
        void run(async () => {
          const { id, r: old } = entry;
          if (
            !filterDismissed(storageConflicts, storageDismissed)[id]?.some(
              (r) => conflictIdentity(id, r) === entry.key,
            )
          )
            throw Error('该历史已变化，请重新打开列表。');
          const current = records[id];
          if (current) addConflict(storageConflicts, id, current);
          records[id] = {
            ...old,
            changed: new Date().toISOString(),
            rev: Math.max(revNum(current?.rev), old.rev),
          };
          for (const g of games) if (String(g.id) === id) g.project = projectForDisplay(records[id]);
          if (!(await save())) throw Error('恢复未成功保存，请重新核对双重存储。');
        });
      };
  }
  function exports() {
    const count = Object.values(records).filter((r) => !r.deleted).length,
      conflicts = Object.values(storageConflicts).reduce((n, a) => n + a.length, 0);
    modal(
      '导出 / 备份与数据管理',
      `<p>个人记录 ${count} 条 · ${esc(storageMessage)}。备份可能包含私人备注，请妥善保存。</p><h3>导出</h3><p><button id="csvCurrent">导出筛选结果 CSV</button> <button id="csvAll">导出全部 CSV</button> <button id="jsonOut">完整备份 JSON</button> <button id="projectOut">仅项目记录 JSON</button></p><h3>导入</h3><label>导入同 Steam 账号的备份（项目记录按版本合并，旧记录不会静默覆盖新记录）<input id="jsonIn" type="file" accept=".json,application/json"></label><button id="import">导入备份</button> <button id="conflicts">冲突及历史恢复 (${conflicts})</button><h3>本地数据保护</h3><p>仅项目备份不包含完整游戏库、普通缓存或授权凭据。清理当前账号游戏缓存后可重新同步，个人项目及设置仍保留。</p><button id="cloudOpen">GitHub 私人云端备份</button> <button id="storageRetry">重新核对双重存储</button> <button id="clearGameCache">仅清理当前账号游戏缓存</button><p id="dataStatus" class="muted"></p>`,
    );
    const requireAccount = () => {
      if (!account || !storageReady || currentSteamID() !== account)
        throw Error('请先登录 Steam 并完成账户识别');
    };
    for (const [id, rows] of [
      ['csvCurrent', resultCache],
      ['csvAll', games.filter(isGame)],
    ])
      sh.getElementById(id).onclick = () =>
        download('steam-localization-' + id + '.csv', csv(rows), 'text/csv;charset=utf-8');
    sh.getElementById('jsonOut').onclick = () => {
      try {
        requireAccount();
        download(
          localBackupName('steam-localization-backup'),
          JSON.stringify(
            {
              format: 'slf-1',
              account,
              games,
              records,
              filters,
              prefs,
              lastSync,
              syncComplete,
              excluded,
              migration,
              conflicts: filterDismissed(storageConflicts, storageDismissed),
              dismissedConflicts: cleanDismissed(storageDismissed),
            },
            null,
            2,
          ),
          'application/json',
        );
      } catch (e) {
        sh.getElementById('dataStatus').textContent = e.message;
      }
    };
    sh.getElementById('projectOut').onclick = () => {
      try {
        requireAccount();
        download(
          localBackupName('steam-localization-projects'),
          JSON.stringify(projectBackup(account, draftProtected(account)), null, 2),
          'application/json',
        );
      } catch (e) {
        sh.getElementById('dataStatus').textContent = e.message;
      }
    };
    sh.getElementById('cloudOpen').onclick = () => void cloudDialog();
    sh.getElementById('conflicts').onclick = conflictDialog;
    sh.getElementById('storageRetry').onclick = async () => {
      if (await save()) {
        renderFilters();
        render();
        exports();
      } else sh.getElementById('dataStatus').textContent = storageMessage;
    };
    sh.getElementById('clearGameCache').onclick = async () => {
      try {
        requireAccount();
        if (busy) throw Error('请先停止查询并等待当前请求结束');
        if (
          !confirm(
            '清理当前账号的游戏库及商店数据缓存？项目记录、备注、设置及限流冷却不受影响。之后可点击同步游戏库重新获取。',
          )
        )
          return;
        if (!(await save())) throw Error('项目记录未成功保存，取消清理');
        games = [];
        excluded = {};
        lastSync = '';
        syncComplete = false;
        selected.clear();
        page = 0;
        if (!(await save()) || storageMessage.startsWith('仅油猴'))
          throw Error('网站缓存清理未持久化，建议重新核对存储');
        render();
        exports();
        sh.getElementById('dataStatus').textContent = '当前账号游戏缓存已清理，项目记录已保留。';
      } catch (e) {
        sh.getElementById('dataStatus').textContent = e.message;
      }
    };
    sh.getElementById('import').onclick = async () => {
      const el = sh.getElementById('dataStatus'),
        btn = sh.getElementById('import');
      try {
        requireAccount();
        if (busy) throw Error('请在查询完成或停止后导入');
        const file = sh.getElementById('jsonIn').files[0];
        if (!file || file.size > 100 * 1024 * 1024) throw Error('请选择有效备份');
        const me = account,
          j = validateProjectImport(JSON.parse(await file.text()), me);
        if (account !== me) throw Error('账号已切换，取消导入');
        if (!confirm('合并 ' + Object.keys(j.records).length + ' 条项目记录？冲突版本将保留供手动恢复。'))
          return;
        btn.disabled = true;
        if (!(await save())) throw Error('当前记录保存失败，取消导入');
        storageDismissed = mergeDismissed(storageDismissed, j.dismissedConflicts);
        for (const [id, vs] of Object.entries(filterDismissed(j.conflicts, storageDismissed)))
          for (const r of vs) addConflict(storageConflicts, id, r);
        const incoming = j.format === 'slf-1' ? legacyProtected(j, me).records : j.records;
        records = importProjectRecords(records, incoming, storageConflicts);
        storageConflicts = filterDismissed(storageConflicts, storageDismissed);
        if (j.format === 'slf-1') {
          if (!games.length) {
            games = j.games.filter((g) => idOK(g.id) && typeof g.name === 'string' && (g.own || g.family));
            for (const [id, v] of Object.entries(j.excluded || {}))
              if (idOK(id) && v && ['store_type', 'family_type'].includes(v.reason)) excluded[id] = v;
          }
          if (confirm('是否同时恢复完整备份中的筛选和预览设置？')) {
            filters = cleanFilters(j.filters);
            prefs = cleanPrefs(j.prefs);
            if (!(await saveLocalFilters())) throw Error('筛选条件本机保存失败');
          }
        }
        for (const g of games) g.project = projectForDisplay(records[g.id]);
        prune();
        if (!(await save())) throw Error('导入已在内存合并，但持久化失败，请导出项目备份');
        renderFilters();
        render();
        exports();
        sh.getElementById('dataStatus').textContent = '备份合并成功；旧版本可在冲突及历史恢复中查看。';
      } catch (e) {
        el.textContent = '导入失败：' + e.message;
        btn.disabled = false;
      }
    };
  }
  async function patchDetails(g) {
    const m = modal(
      g.name + ' · 汉化补丁',
      `<p id="patchContent">正在读取在线补丁详情…</p><p>${links('https://github.com/lanlanLZ/steam-patch-badge', '索引来源')} · ${links('https://keylol.com/t675265-1-1', '其乐汉化汇总')} · ${links('https://steamdb.info/app/' + g.id + '/', 'SteamDB')}</p>`,
    );
    const el = m.querySelector('#patchContent');
    if (!idx) {
      el.textContent = '索引未加载，无法判断。';
      return;
    }
    if (!idx.games[g.id]) {
      el.textContent = '当前索引未收录；不代表一定不存在民间汉化。';
      return;
    }
    try {
      const bucket = g.id % 256;
      let data = detailCache.get(bucket);
      if (!data) {
        for (const [, base] of SOURCES) {
          try {
            const d = await indexRequest(base + 'g/' + bucket + '.json');
            if (!Array.isArray(d[g.id]?.p)) throw Error('详情不存在');
            data = d;
            detailCache.set(bucket, d);
            break;
          } catch {}
        }
      }
      if (!data) throw Error('在线详情读取失败');
      const patches = arr(data[g.id]?.p).filter((p) => p.c !== 'r18');
      el.outerHTML = `<div>${patches.length ? patches.map((p) => `<div class="patch"><b>${esc(p.t || p.name || '补丁')}</b> ${esc(p.v || '')}<p>${links(p.pu, '来源帖子')} ${links(p.u, '打开下载入口')}</p><small>${esc(p.y || '')} ${p.u ? esc(new URL(safe(p.u) || STORE).hostname) : ''}</small><p>${esc(p.d || '')}</p><small>作者实测：${p.vf ? '已实测' : '未标记'}；社区反馈：${esc({ ok: '可打开', dead: '打不开', open_only: '原帖另有可用链接', alt_ok: '备用可用' }[p.m?.dl] || p.m?.dl || '暂无')} ${p.alts?.length ? `<br>备用入口：${p.alts.map((a) => links(a.u, '备用链接')).join(' · ')}` : ''}</small></div>`).join('') : '该游戏没有收录汉化类补丁。'}</div>`;
    } catch (e) {
      el.textContent = e.message;
    }
  }
  function scheduleHover(g, anchor) {
    clearTimeout(hideTimer);
    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(() => showHover(g, anchor), prefs.delay);
  }
  function scheduleHide() {
    clearTimeout(hoverTimer);
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      hideHover();
      if (rowsDirty) renderRows();
    }, 180);
  }
  function hideHover() {
    clearTimeout(hoverTimer);
    clearTimeout(hideTimer);
    clearInterval(slideTimer);
    hoverSeq++;
    hoverId = 0;
    const h = sh?.getElementById('hover');
    if (h) {
      h.querySelectorAll('video').forEach((v) => {
        v.pause();
        v.removeAttribute('src');
        v.load();
      });
      h.hidden = true;
      h.innerHTML = '';
    }
  }
  function locate(h, a) {
    const r = a.getBoundingClientRect();
    let left = r.right + 12;
    if (left + h.offsetWidth > innerWidth - 8) left = r.left - h.offsetWidth - 12;
    if (left < 8) left = Math.max(8, Math.min(r.left, innerWidth - h.offsetWidth - 8));
    let top = Math.min(r.top, innerHeight - h.offsetHeight - 8);
    h.style.left = left + 'px';
    h.style.top = Math.max(8, top) + 'px';
  }
  function plain(s) {
    const d = new DOMParser().parseFromString(String(s || ''), 'text/html');
    return d.body.textContent || '';
  }
  function compactMedia(d) {
    return {
      screenshots: arr(d?.screenshots)
        .slice(0, 8)
        .map((s) => ({ path_full: safe(s.path_full || s.path_thumbnail) }))
        .filter((s) => s.path_full),
      movies: arr(d?.movies)
        .filter((m) => safe(m.mp4?.['480'] || m.mp4?.max || m.webm?.['480'] || m.webm?.max))
        .slice(0, 1)
        .map((m) => ({ mp4: m.mp4, webm: m.webm })),
      header_image: safe(d?.header_image),
      short_description: String(d?.short_description || '').slice(0, 10000),
    };
  }
  async function cacheMedia(id, d) {
    const rec = { ts: Date.now(), data: d ? compactMedia(d) : null };
    mediaCache.set(id, rec);
    if (mediaCache.size > 150) mediaCache.delete(mediaCache.keys().next().value);
    try {
      if (db) await put('media:' + id, rec);
    } catch {}
    return rec.data;
  }
  async function media(g, valid) {
    let c = mediaCache.get(g.id);
    if (!c && db)
      try {
        c = await get('media:' + g.id);
      } catch {}
    if (c && Date.now() - c.ts < (c.data ? 7 * DAY : 30 * 60000)) return c.data;
    if (busy || !valid() || Date.now() < cooldownUntil()) return null;
    const j = await request(
      STORE + 'api/appdetails?' + new URLSearchParams({ appids: g.id, l: 'schinese' }),
      { valid: () => !busy && valid() },
    );
    const d = j[g.id]?.success ? j[g.id].data : null;
    return cacheMedia(g.id, d);
  }
  function languageNames(g) {
    return Array.isArray(g.langs)
      ? g.langs
          .filter((l) => l.interface || l.audio || l.subtitles || l.listed)
          .map((l) => LANG[l.id] || '语言 #' + l.id)
          .join('、') || '未提供'
      : '未知';
  }
  function languageHTML(g) {
    if (!Array.isArray(g.langs)) return '未知';
    return (
      g.langs
        .filter((l) => l.interface || l.audio || l.subtitles || l.listed)
        .map(
          (l) =>
            `${LANG[l.id] || '语言 #' + l.id}（${l.listed ? '商店列出；界面/字幕未细分 ' : ''}${[l.interface ? '界面' : '', l.subtitles ? '字幕' : '', l.audio ? '音频' : ''].filter(Boolean).join('/')}）`,
        )
        .join('、') || '未提供'
    );
  }
  async function showHover(g, anchor) {
    if (!anchor.isConnected || !opened) return;
    hideHover();
    const h = sh.getElementById('hover');
    const seq = ++hoverSeq;
    hoverId = g.id;
    h.innerHTML = `<div class="preview"><div class="preview-left"><div id="media"><img src="${esc(safe(g.image) || cover(g.id))}" alt="游戏预览"></div><div class="preview-facts"><p class="yes">${esc(g.reviewLabel)} ${g.rate == null ? '' : g.rate + '%'} · ${fmt(g.reviews)} 条评价</p><p>发行：${esc(g.released || '未知')} · ${sourceLabel(g)}</p><p>简中 ${statusHTML(hasLang(g, 6))}　繁中 ${statusHTML(hasLang(g, 7))}</p><p>汉化补丁：${esc(patchLabel(g))}</p></div></div><div class="preview-right"><h2>${esc(g.name)}</h2><small>${esc(g.enName || '')}</small><div class="tags" id="htags">${arr(
      g.tagids,
    )
      .slice(0, 8)
      .map((t) => `<span class="tag">${esc(tagNames[t] || '#' + t)}</span>`)
      .join(
        '',
      )}</div><p id="hdesc">${esc(plain(g.desc))}</p><p title="${esc(languageHTML(g))}">支持语言：${esc(languageNames(g))}</p></div></div><div class="toolbar" style="padding:6px 0 0">${links(STORE + 'app/' + g.id + '/', 'Steam 商店')} ${links('https://steamdb.info/app/' + g.id + '/', 'SteamDB')} <button id="hpatch">查看补丁</button><button id="hmark">加入待汉化</button><button id="hignore">忽略</button></div>`;
    h.hidden = false;
    locate(h, anchor);
    h.querySelector('#hpatch').onclick = () => patchDetails(g);
    h.querySelector('#hmark').onclick = () => setProject(g, { status: '待汉化' });
    h.querySelector('#hignore').onclick = () => setProject(g, { status: '已忽略' });
    if (!prefs.video && !prefs.shots) return;
    try {
      await sleep(500);
      if (seq !== hoverSeq || h.hidden) return;
      const d = await media(g, () => seq === hoverSeq && opened && !h.hidden && anchor.isConnected);
      if (!d || seq !== hoverSeq || !anchor.isConnected || h.hidden) return;
      const target = h.querySelector('#media');
      const shots = arr(d.screenshots)
        .map((s) => safe(s.path_full || s.path_thumbnail))
        .filter(Boolean);
      const trailer = arr(d.movies).find((m) =>
        safe(m.mp4?.['480'] || m.mp4?.max || m.webm?.['480'] || m.webm?.max),
      );
      const src = trailer
        ? safe(trailer.mp4?.['480'] || trailer.mp4?.max || trailer.webm?.['480'] || trailer.webm?.max)
        : '';
      function slideshow() {
        if (seq !== hoverSeq) return;
        clearInterval(slideTimer);
        if (!prefs.shots || !shots.length) {
          target.innerHTML = `<img alt="游戏封面" src="${esc(safe(d.header_image) || safe(g.image) || cover(g.id))}">`;
          return;
        }
        let i = 0;
        target.innerHTML = `<img alt="游戏截图" src="${esc(shots[0])}">`;
        if (shots.length > 1)
          slideTimer = setInterval(() => {
            if (seq !== hoverSeq) {
              clearInterval(slideTimer);
              return;
            }
            target.querySelector('img').src = shots[++i % shots.length];
          }, 2500);
      }
      if (prefs.video && src) {
        target.innerHTML = `<video muted autoplay playsinline loop preload="metadata" src="${esc(src)}" poster="${esc(shots[0] || safe(d.header_image) || cover(g.id))}"></video>`;
        const v = target.querySelector('video');
        v.muted = true;
        v.onerror = slideshow;
        v.play().catch(slideshow);
      } else slideshow();
      if (d.short_description && !g.desc) h.querySelector('#hdesc').textContent = plain(d.short_description);
      locate(h, anchor);
    } catch {
      /* Cover remains visible. */
    }
  }
  async function openPanel() {
    if (opened) return;
    opened = true;
    sh.getElementById('panel').hidden = false;
    setReport('正在读取本地缓存…');
    try {
      if (!db)
        try {
          db = await openDB();
        } catch (e) {
          log('IndexedDB 初始化失败：' + e.message);
        }
      startCatalog();
      if (!db) {
        void sync();
        return;
      }
      const cache = await get('index');
      if (validIndex(cache?.idx)) {
        idx = cache.idx;
        idxMeta = cache.idxMeta;
      }
      renderFilters();
      render();
      void refreshIndex();
      clearInterval(refreshTimer);
      refreshTimer = setInterval(
        () => {
          if (opened) void refreshIndex();
        },
        30 * 60 * 1000,
      );
      void sync();
    } catch (e) {
      setReport('本地初始化失败：' + e.message);
      log('初始化：' + e.message);
      render();
    }
  }
  function closePanel() {
    stopGovernancePoll();
    unwatchGovernanceSession();
    cloudStop();
    sharingStop();
    stopCatalog();
    opened = false;
    stop = true;
    paused = false;
    sh.getElementById('panel').hidden = true;
    clearInterval(refreshTimer);
    hideHover();
    closeModal();
  }
  if (
    location.origin === 'https://newbility.github.io' &&
    location.pathname === new URL(COMMUNITY_CALLBACK).pathname
  ) {
    void communityCallback().catch(() => {
      const p = document.createElement('p');
      p.textContent = '无法读取油猴登录状态，请返回 Steam 重新登录。';
      document.body.append(p);
    });
    return;
  }
  if (location.origin === 'https://store.steampowered.com') mount();
})();
