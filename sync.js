/* sync.js — مزامنة دفاتر الدكان بين أجهزة الأدمن (تلفون وكمبيوتر) عبر الريلاي.
   كل سجل له وقت تعديل (u) ورقم نسخة من السيرفر (rv). المحذوف بيتسجل علامة حذف.
   التعارض: دمج على مستوى الحقل، والكميات بتتجمع كفروق، وأي تعارض حقيقي بيتحفظ ويظهر للأدمن. */
var SY_KEY = NS + 'sync.v1';
var SY_COLLS = { products: 'm', customers: 'm', orders: 'm', shifts: 'm', sales: 'l', entries: 'l', stockTakes: 'l', expenses: 'l' };
var SY_DELTA = ['qty', 'points'];
var SY_CFG_SET = ['lowStockDefault', 'loyalty', 'gasId', 'lang', 'shopNote', 'customUnits'];
var SY_ID = /^[A-Za-z0-9_.-]{1,64}$/;
var syncSt = null, syRunning = null, syLast = { state: '', msg: '' }, syTimer = null, syChanged = false;

function syLoad() {
  var s = rjGet(SY_KEY);
  if (!s || typeof s !== 'object' || !s.meta) s = { rev: 0, meta: {}, base: {}, conf: [], last: 0, paused: '' };
  syncSt = s; return s;
}
function sySave() { try { localStorage.setItem(SY_KEY, JSON.stringify(syncSt)); return true; } catch (e) { return false; } }
function syH(o) {
  var s = JSON.stringify(o === undefined ? null : o), h = 2166136261, h2 = 5381;
  for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); h ^= c; h = (h * 16777619) >>> 0; h2 = ((h2 << 5) + h2 + c) >>> 0; }
  return s.length + ':' + h.toString(36) + h2.toString(36);
}
function syEq(a, b) { return JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b); }
function syCopy(o) { return o === undefined ? undefined : JSON.parse(JSON.stringify(o)); }
function syInitU(r) { return Number(r && (r.ts || r.createdAt || r.openedAt)) || 1; }

/* ---- الإعدادات كسجل واحد ---- */
function syCfgGet() {
  var st = {};
  SY_CFG_SET.forEach(function (k) { if (db.settings && db.settings[k] !== undefined) st[k] = db.settings[k]; });
  var mine = !!(db.shop && db.shop.mine);
  return { shop: mine ? { name: db.shop.name || '', phone: db.shop.phone || '', mine: true } : { name: '', phone: '' }, settings: st };
}
function syCfgPut(v) {
  if (!v) return;
  db.shop = db.shop || {};
  if (v.shop && v.shop.mine === true) { if (v.shop.name) db.shop.name = shopCleanName(v.shop.name); if (v.shop.phone !== undefined) db.shop.phone = shopCleanPhone(v.shop.phone); db.shop.mine = true; delete db.shop.fromRelay; }
  db.settings = db.settings || {};
  SY_CFG_SET.forEach(function (k) { if (v.settings && v.settings[k] !== undefined) db.settings[k] = v.settings[k]; });
}
function syIdx(c, id) { var a = db[c] || []; for (var i = 0; i < a.length; i++) if (a[i].id === id) return i; return -1; }
function syGetRec(k) {
  var i = k.indexOf(':'), c = k.slice(0, i), id = k.slice(i + 1);
  if (c === '_cfg') return syCfgGet();
  var j = syIdx(c, id); return j < 0 ? undefined : db[c][j];
}
function syPutRec(k, v) {
  var i = k.indexOf(':'), c = k.slice(0, i), id = k.slice(i + 1);
  if (c === '_cfg') { syCfgPut(v); return; }
  db[c] = db[c] || [];
  var j = syIdx(c, id), rec = syCopy(v); rec.id = id;
  if (j < 0) db[c].push(rec); else db[c][j] = rec;
}
function syDelRec(k) {
  var i = k.indexOf(':'), c = k.slice(0, i), id = k.slice(i + 1), j = syIdx(c, id);
  if (j >= 0) db[c].splice(j, 1);
}
function syLabel(k, rec) {
  var c = k.split(':')[0];
  if (!rec) return k;
  if (c === 'sales') return 'فاتورة ' + (rec.no || '');
  if (c === 'entries') return 'قيد حساب';
  if (c === 'customers') return 'عميل ' + (rec.name || '');
  if (c === '_cfg') return 'إعدادات الدكان';
  return (rec.name || rec.customerName || k);
}

/* ---- مسح التغييرات المحلية ---- */
function syScan() {
  var st = syncSt, meta = st.meta, now = Date.now(), seen = {}, gone = 0, total = 0;
  function visit(k, rec) {
    seen[k] = 1;
    var h = syH(rec), m = meta[k];
    if (!m) meta[k] = { h: h, sh: '', u: syInitU(rec), rv: 0, d: 0 };
    else if (m.d) { m.d = 0; m.h = h; m.u = now; }
    else if (m.h !== h) { m.h = h; m.u = now; }
  }
  Object.keys(SY_COLLS).forEach(function (c) {
    (db[c] || []).forEach(function (r) { if (r && r.id && SY_ID.test(String(r.id))) visit(c + ':' + r.id, r); });
  });
  visit('_cfg:main', syCfgGet());
  Object.keys(meta).forEach(function (k) {
    var m = meta[k]; if (m.d) return;
    total++;
    if (!seen[k]) gone++;
  });
  if (gone > 10 && gone > total * 0.5 && !st.allowMass) { st.paused = 'mass'; return false; }
  if (st.paused === 'mass') st.paused = '';
  Object.keys(meta).forEach(function (k) {
    var m = meta[k];
    if (!m.d && !seen[k]) {
      if (!m.rv && !m.sh) { delete meta[k]; return; }
      m.d = 1; m.u = now; m.h = '';
    }
  });
  st.allowMass = 0;
  return true;
}
function syDirty(m) { return m.sh !== (m.d ? 'D' : m.h); }

/* ---- دمج ثلاثي ---- */
function syMergeVariants(bv, lv, rv, lu, ru, conf, label) {
  bv = bv || []; lv = lv || []; rv = rv || [];
  function by(a) { var o = {}; a.forEach(function (x) { if (x && x.id) o[x.id] = x; }); return o; }
  var B = by(bv), L = by(lv), R = by(rv), ids = {}, out = [];
  [bv, lv, rv].forEach(function (a) { a.forEach(function (x) { if (x && x.id) ids[x.id] = 1; }); });
  Object.keys(ids).forEach(function (id) {
    var b = B[id], l = L[id], r = R[id];
    if (l && r) out.push(syMerge(b || null, l, r, lu, ru, conf, label + ' / ' + (l.name || id)));
    else if (l && !r) { if (!b || !syEq(l, b)) out.push(l); }
    else if (r && !l) { if (!b || !syEq(r, b)) out.push(r); }
  });
  return out;
}
function syMerge(base, L, R, lu, ru, conf, label) {
  var out = {}, keys = {};
  [base, L, R].forEach(function (o) { if (o) Object.keys(o).forEach(function (f) { keys[f] = 1; }); });
  Object.keys(keys).forEach(function (f) {
    var b = base ? base[f] : undefined, l = L[f], r = R[f], v;
    if (syEq(l, r)) v = l;
    else if (!base) { var tr = ru >= lu; v = tr ? r : l; if (label !== 'إعدادات الدكان') conf.push({ label: label, f: f, mine: l, theirs: r, took: tr ? 'theirs' : 'mine' }); }
    else {
      var lc = !syEq(l, b), rc = !syEq(r, b);
      if (lc && !rc) v = l;
      else if (!lc && rc) v = r;
      else if (SY_DELTA.indexOf(f) >= 0) v = Math.round(((Number(b) || 0) + ((Number(l) || 0) - (Number(b) || 0)) + ((Number(r) || 0) - (Number(b) || 0))) * 1e6) / 1e6;
      else if (f === 'variants') v = syMergeVariants(b, l, r, lu, ru, conf, label);
      else { var t2 = ru >= lu; v = t2 ? r : l; conf.push({ label: label, f: f, mine: l, theirs: r, took: t2 ? 'theirs' : 'mine' }); }
    }
    if (v !== undefined) out[f] = v;
  });
  return out;
}
function syAddConf(k, items) {
  var st = syncSt;
  items.forEach(function (c) {
    st.conf.unshift({ id: 'cf_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), k: k, label: c.label, f: c.f, mine: c.mine, theirs: c.theirs, took: c.took, ts: Date.now() });
  });
  if (st.conf.length > 40) st.conf.length = 40;
}

/* ---- تطبيق سجل جاي من السيرفر ---- */
function syApplyRemote(r) {
  var st = syncSt, meta = st.meta, base = st.base, now = Date.now();
  var k = r.k, c = k.split(':')[0], kind = c === '_cfg' ? 'm' : SY_COLLS[c];
  if (!kind) return;
  var id = k.slice(k.indexOf(':') + 1);
  var m = meta[k], cur = syGetRec(k), dirty = false;
  if (m && m.rv === r.rv) return;
  function setClean(rec) { var h = syH(rec); meta[k] = { h: h, sh: h, u: r.u, rv: r.rv, d: 0 }; if (kind === 'm') base[k] = syCopy(rec); syChanged = true; }
  function setTomb() { meta[k] = { h: '', sh: 'D', u: r.u, rv: r.rv, d: 1 }; delete base[k]; syChanged = true; }
  if (!m) {
    if (cur !== undefined) { m = meta[k] = { h: syH(cur), sh: '', u: syInitU(cur), rv: 0, d: 0 }; dirty = true; }
    else { if (r.d) { setTomb(); syChanged = false; return; } syPutRec(k, r.v); setClean(syGetRec(k)); return; }
  } else dirty = syDirty(m);
  if (!dirty) {
    if (r.d) { syDelRec(k); setTomb(); } else { syPutRec(k, r.v); setClean(syGetRec(k)); }
    return;
  }
  if (m.d) {
    if (r.d) { m.rv = r.rv; m.sh = 'D'; return; }
    if (m.u > r.u) { m.rv = r.rv; return; }
    syPutRec(k, r.v); setClean(syGetRec(k)); return;
  }
  if (r.d) {
    if (m.u > r.u) { m.rv = r.rv; return; }
    syDelRec(k); setTomb(); return;
  }
  if (syEq(cur, r.v)) { m.rv = r.rv; m.sh = m.h; if (kind === 'm') base[k] = syCopy(r.v); return; }
  if (kind === 'm') {
    var conf = [], mg = syMerge(base[k] || null, cur, r.v, m.u, r.u, conf, syLabel(k, cur));
    syPutRec(k, mg); var after = syGetRec(k);
    m.h = syH(after); m.u = now; m.rv = r.rv; base[k] = syCopy(r.v);
    if (syEq(after, r.v)) m.sh = m.h;
    if (conf.length) syAddConf(k, conf);
    syChanged = true;
  } else {
    var mine = syCopy(cur);
    if (r.u >= m.u) { syPutRec(k, r.v); var a2 = syGetRec(k); m.h = syH(a2); m.sh = m.h; m.u = r.u; m.rv = r.rv; syAddConf(k, [{ label: syLabel(k, mine), f: '(السجل كله)', mine: mine, theirs: r.v, took: 'theirs' }]); syChanged = true; }
    else { m.rv = r.rv; syAddConf(k, [{ label: syLabel(k, mine), f: '(السجل كله)', mine: mine, theirs: r.v, took: 'mine' }]); }
  }
}

/* ---- شبكة ---- */
function syPull(tok) {
  var st = syncSt;
  function page() {
    return relayFetch('/sync?since=' + st.rev + '&limit=150', { admin: tok }, 20000).then(function (j) {
      if (j.__status === 403) throw { code: (j.error === 'locked') ? 'locked' : 'bad' };
      if (j.__status === 409) throw { code: 'unclaimed' };
      if (!j.recs) throw { code: 'net' };
      j.recs.forEach(function (r) { try { syApplyRemote(r); } catch (e) { } if (r.rv > st.rev) st.rev = r.rv; });
      if (j.more && j.recs.length) return page();
    });
  }
  return page();
}
var syRejKeys = [];
function syRepair(tok, keys) {
  keys = (keys || []).slice(0, 20);
  return keys.reduce(function (p, k) {
    return p.then(function () {
      return relayFetch('/sync?key=' + encodeURIComponent(k), { admin: tok }, 20000).then(function (j) {
        if (!j || !j.recs || !j.recs.length) return;
        j.recs.forEach(function (r) {
          try { syApplyRemote(r); } catch (e) {}
          var m = syncSt.meta[k], cur = syGetRec(k);
          if (!m) return;
          m.rv = r.rv;
          if (m.d) { m.sh = 'D'; return; }
          /* لو اللي عندنا مختلف عن نسخة الخادم، يفضل «محتاج يتبعت» فوق النسخة الجديدة،
             وإلا التعديل بتاعه كان هيضيع ساكت */
          if (!syEq(cur, r.v)) m.sh = '';
        });
      }).catch(function () {});
    });
  }, Promise.resolve());
}
/* v57: تقرير صغير عن حالة المزامنة على جهاز صاحب المحل — أسماء حالات وأرقام بس،
   من غير أي بيانات زباين ولا أسعار، عشان نقدر نشوف المشكلة من غير ما نسأله. */
function syReport(res) {
  try {
    var st = syncSt, meta = st.meta || {}, dirty = 0;
    Object.keys(meta).forEach(function (k) { if (syDirty(meta[k])) dirty++; });
    relayFetch('/diag-report', { body: {
      v: '57', res: String(res), st: syLast.state, tok: !!relayTok,
      unlocked: (typeof adminUnlocked !== 'undefined' && !!adminUnlocked),
      rev: st.rev || 0, keys: Object.keys(meta).length, dirty: dirty,
      rej: (res === 'rej' ? (syRejKeys || []) : []).slice(0, 6), err: st.err || '',
      vis: document.visibilityState, relay: (typeof relayState !== 'undefined' ? relayState : '')
    } }, 12000).catch(function () {});
  } catch (e) {}
}
function syPush(tok) {
  var st = syncSt, meta = st.meta;
  function batch() {
    var keys = Object.keys(meta).filter(function (k) { return syDirty(meta[k]); }).slice(0, 60), recs = [], sent = {};
    if (!keys.length) return Promise.resolve(0);
    keys.forEach(function (k) {
      var m = meta[k];
      if (m.d && !m.rv) { m.sh = 'D'; return; }
      var v = m.d ? null : syGetRec(k);
      if (!m.d && v === undefined) return;
      sent[k] = { hh: m.d ? 'D' : syH(v), v: m.d ? null : syCopy(v) };
      recs.push({ k: k, u: m.u, d: !!m.d, v: sent[k].v, bv: m.rv || 0 });
    });
    if (!recs.length) return Promise.resolve(0);
    return relayFetch('/sync', { admin: tok, body: { recs: recs } }, 25000).then(function (j) {
      if (j.__status === 403) throw { code: (j.error === 'locked') ? 'locked' : 'bad' };
      if (j.__status === 409) throw { code: 'unclaimed' };
      if (!j.ok) throw { code: 'net' };
      j.ok.forEach(function (o) {
        var m = meta[o.k], s = sent[o.k]; if (!m || !s) return;
        m.rv = o.rv; m.sh = s.hh;
        if (o.rv > st.rev) { /* هنجيبها في السحبة الجاية ونتجاهلها لأن rv متطابق */ }
        var kind = o.k.split(':')[0] === '_cfg' ? 'm' : SY_COLLS[o.k.split(':')[0]];
        if (kind === 'm' && !m.d) st.base[o.k] = s.v;
      });
      if (j.rej && j.rej.length) { syRejKeys = j.rej.slice(0, 20); return -1; }
      syRejKeys = [];
      return j.ok.length;
    });
  }
  var rounds = 0;
  function loop() {
    return batch().then(function (n) {
      if (n === -1) return 'rej';
      if (n > 0 && ++rounds < 40) return loop();
      return 'ok';
    });
  }
  return loop();
}

/* ---- دورة المزامنة ---- */
function syBusyUI() {
  var a = document.activeElement;
  if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return true;
  var sr = document.getElementById('sheet-root'); return !!(sr && sr.children.length);
}
function syLease() {
  try {
    var o = JSON.parse(localStorage.getItem(SY_KEY + '.lease') || 'null'), now = Date.now();
    /* v57: لو صاحب الحجز بطّل يبعت نبضة (تبويب اتقفل أو اتخفى) بناخد الحجز مكانه،
       بدل ما المزامنة تفضل واقفة ساكتة ٦٠ ثانية كل مرة */
    if (o && o.until > now && o.id !== syTabId && (now - (o.hb || o.until - 60000)) < 15000) return false;
    localStorage.setItem(SY_KEY + '.lease', JSON.stringify({ id: syTabId, until: now + 60000, hb: now }));
    return true;
  } catch (e) { return true; }
}
function syHeartbeat() {
  try {
    var o = JSON.parse(localStorage.getItem(SY_KEY + '.lease') || 'null');
    if (o && o.id === syTabId) { o.hb = Date.now(); o.until = Date.now() + 60000; localStorage.setItem(SY_KEY + '.lease', JSON.stringify(o)); }
  } catch (e) {}
}
var syTabId = Math.random().toString(36).slice(2);
function syUnlease() { try { var o = JSON.parse(localStorage.getItem(SY_KEY + '.lease') || 'null'); if (o && o.id === syTabId) localStorage.removeItem(SY_KEY + '.lease'); } catch (e) {} }
var SY_IDLE_PULL = 120000;
function syDuePull() { if (!syncSt) syLoad(); return !syncSt.last || (Date.now() - syncSt.last) > SY_IDLE_PULL; }
function syncRun(reason) {
  if (syRunning) return syRunning;
  if (typeof adminUnlocked === 'undefined' || !adminUnlocked || !relayTok) { syStatus('idle'); return Promise.resolve(); }
  if (!navigator.onLine) { syStatus('offline'); return Promise.resolve(); }
  if (document.visibilityState === 'hidden') { syStatus('idle'); return Promise.resolve(); }
  var hold = relayHoldGet();
  if (hold) { syStatus(hold.why === 'locked' ? 'locked' : 'bad'); return Promise.resolve(); }
  if (!syLease()) { syStatus('idle'); return Promise.resolve(); }
  var tok = relayTok;
  syLoad();
  if (!syScan()) { sySave(); syStatus('paused'); syUnlease(); return Promise.resolve(); }
  sySave();
  syStatus('syncing');
  syChanged = false;
  var tries = 0, repaired = false;
  function cycle() {
    syHeartbeat();
    return syPull(tok).then(function () { return syPush(tok); }).then(function (res) {
      /* v57: الخادم رفض سجل لأن رقم نسخته عنده مختلف — بنجيب نسخة السجل من الخادم
         ونطبقها (دمج عادي)، وبعدها الإرسال يعدي. قبل كده كانت بتلف وتفضل «جاري المزامنة». */
      if (res === 'rej' && !repaired) {
        repaired = true;
        return syRepair(tok, syRejKeys).then(function () { return syPush(tok); }).then(function (r2) {
          if (r2 === 'rej' && ++tries < 3) return cycle();
          return r2;
        });
      }
      if (res === 'rej' && ++tries < 3) return cycle();
      return res;
    });
  }
  syRunning = cycle().then(function (res) {
    var st = syncSt;
    if (syChanged) {
      try { normalize(db); } catch (e) { }
      /* بعد normalize نحدّث بصمات السجلات النضيفة عشان ما تظهرش كتعديل محلي */
      Object.keys(st.meta).forEach(function (k) {
        var m = st.meta[k]; if (m.d || syDirty(m)) return;
        var rec = syGetRec(k); if (rec === undefined) return;
        var h = syH(rec); if (h !== m.h) { m.h = h; m.sh = h; if (st.base[k]) st.base[k] = syCopy(rec); }
      });
      try { if (db.sales && db.sales.length) { var mx = 0; db.sales.forEach(function (s) { if (Number(s.no) > mx) mx = Number(s.no); }); db.seq = db.seq || {}; if (!(db.seq.sale > mx)) db.seq.sale = mx + 1; } } catch (e) { }
      saveDBraw();
    }
    st.last = Date.now(); st.err = '';
    sySave();
    /* v57: «جاري المزامنة» معناها شغل بيحصل دلوقتي — مش حالة تفضل معلّقة بعد ما الدورة تخلص */
    syStatus(res === 'rej' ? 'stuck' : 'ok');
    syReport(res);
    if (syChanged) { syChanged = false; if (!syBusyUI()) { try { render(); } catch (e) { } } else syPendingRender = true; }
  }).catch(function (e) {
    syncSt.err = (e && e.code) || 'net';
    /* v53: نفس الوقفة بتتسجل من مسار المزامنة كمان، عشان ما نضربش الخادم بمحاولات على الفاضي */
    if (syncSt.err === 'locked') relayHoldFail('locked');
    else if (syncSt.err === 'bad') relayHoldFail('bad');
    sySave();
    syStatus(syncSt.err === 'bad' ? 'bad' : (syncSt.err === 'locked' ? 'locked' : (syncSt.err === 'unclaimed' ? 'unclaimed' : 'offline')));
  }).then(function () { syRunning = null; syUnlease(); syDot(); });
  return syRunning;
}
var syPendingRender = false;
var _saveDBorig = saveDB;
function saveDBraw() { _saveDBorig.apply(this, arguments); }
saveDB = function () {
  _saveDBorig.apply(this, arguments);
  sySchedule();
};
function sySchedule() {
  if (typeof adminUnlocked === 'undefined' || !adminUnlocked) return;
  clearTimeout(syTimer);
  syTimer = setTimeout(function () {
    if (!syncSt) syLoad(); else syLoad();
    if (!syScan()) { sySave(); syStatus('paused'); return; }
    sySave();
    /* v57: لو الجلسة مفتوحة والتوكن ضاع (بعد تحديث الصفحة مثلًا) بنرجّعه،
       ولو مفيش توكن خالص بنقول الحقيقة بدل ما نعلّق «جاري المزامنة» على الفاضي */
    if (!relayTok) { try { var _ss = adminSessRead(); relayTok = relayLinkGet() || (_ss && /^[0-9a-f]{64}$/.test(_ss.tok || '') ? _ss.tok : null); } catch (e) {} }
    if (!navigator.onLine) { syStatus('offline'); return; }
    if (!relayTok) { syStatus('idle'); return; }
    syncRun('save');
  }, 3000);
}

/* ---- الحالة للمستخدم ---- */
function syCounts() {
  if (!syncSt) syLoad();
  var n = 0; Object.keys(syncSt.meta).forEach(function (k) { if (syDirty(syncSt.meta[k])) n++; });
  return n;
}
function syStatus(s) { syLast.state = s; syPaint(); }
function syStatusText() {
  if (!syncSt) syLoad();
  var s = syLast.state, st = syncSt, t = st.last ? arTime(st.last) : '';
  var conf = st.conf.length ? ' · ' + num(st.conf.length) + ' تعارض' : '';
  if (st.paused === 'mass') return 'المزامنة متوقفة: اتحذف عدد كبير من السجلات. اضغط للمراجعة';
  if (s === 'bad') return 'مزامنة الدفاتر واقفة. اضغط هنا واكتب كلمة السر اللي بتفتح بيها الإدارة';
  if (s === 'locked') return 'الخادم قفل المحاولات بعد محاولات كتير — بنحاول لوحدنا وهترجع بعد شوية';
  if (s === 'unclaimed') return 'المحل لسه مش مربوط. الدفاتر ما اتزامنتش';
  if (s === 'syncing') return 'جاري المزامنة…' + conf;
  if (s === 'stuck') return 'المزامنة لسه بتحاول' + (t ? ' · آخر محاولة ' + t : '') + conf;
  if (s === 'idle') return st.last ? 'متزامن · آخر مزامنة ' + t : 'المزامنة لسه ما بدأتش';
  if (s === 'offline') { var d = syCounts(); return 'في انتظار الاتصال' + (d ? ' · ' + num(d) + ' تغيير هيتبعت' : '') + (t ? ' · آخر مزامنة ' + t : '') + conf; }
  if (!st.last) return 'المزامنة لسه ما بدأتش' + conf;
  var d2 = syCounts();
  return (d2 ? 'في انتظار الإرسال · ' + num(d2) + ' تغيير' : 'متزامن') + ' · آخر مزامنة ' + t + conf;
}
/* v54: مفيش أي كلام عن المزامنة في وشه — نقطة صغيرة ساكتة في الشريط العلوي بس،
   والتفاصيل وزر الربط ما يظهروش غير لو هو دوس عليها بنفسه. */
function syWarn() {
  return syLast.state === 'bad' || syLast.state === 'locked' || syLast.state === 'unclaimed' ||
    !!(syncSt && (syncSt.paused || (syncSt.conf && syncSt.conf.length)));
}
function syDot() {
  try {
    var bar = document.querySelector('.topbar-in');
    if (!bar) return;
    var d = bar.querySelector('.sync-dot');
    if (typeof adminUnlocked === 'undefined' || !adminUnlocked) { if (d) d.remove(); return; }
    if (!d) {
      d = document.createElement('button');
      d.className = 'sync-dot';
      d.setAttribute('data-act', 'sync-open');
      d.setAttribute('aria-label', 'المزامنة');
      var more = bar.querySelector('.topbar-more');
      if (more) bar.insertBefore(d, more); else bar.appendChild(d);
    }
    d.className = 'sync-dot' + (syWarn() ? ' warn' : '');
  } catch (e) {}
}
function syStatusHTML() { syDot(); return ''; }
function syPaint() { syDot(); }
function syFmt(v) {
  if (v === undefined || v === null || v === '') return '—';
  if (typeof v === 'object') { try { return JSON.stringify(v).slice(0, 120); } catch (e) { return '…'; } }
  return String(v);
}
function syncSheet() {
  if (!syncSt) syLoad();
  var st = syncSt;
  var h = sheetHead('مزامنة الدفاتر');
  var stxt = syStatusText();
  if (syLast.state === 'bad') stxt = 'مزامنة الدفاتر واقفة — التطبيق جرّب كلمة السر اللي على الجهاز ده لوحده وما نفعتش.';
  else if (syLast.state === 'locked') stxt = 'الخادم قفل المحاولات بعد محاولات كتير — بنحاول لوحدنا وهترجع بعد شوية.';
  h += '<div class="sheet-body"><div class="card"><div class="s" style="padding:10px 12px">' + esc(stxt) + '</div></div>';
  h += '<button class="btn btn-primary btn-block" data-act="sync-now">زامن الآن</button>';
  if (syLast.state === 'bad' || syLast.state === 'locked') {
    h += '<button class="btn btn-quiet btn-block" data-act="x-shoplink">اربط المحل بكلمة السر</button>';
  }
  if (st.paused === 'mass') {
    h += '<div class="card empty" style="margin-top:10px">اتحذف عدد كبير من السجلات مرة واحدة، فوقفنا المزامنة عشان ما يتمسحش من الأجهزة التانية بالغلط.</div>';
    h += '<button class="btn btn-quiet btn-block" data-act="sync-restore">رجّع السجلات من السيرفر</button>';
    h += '<button class="btn btn-quiet btn-block" data-act="sync-allow">الحذف مقصود، كمّل</button>';
  }
  if (st.conf.length) {
    h += '<div class="h-sec"><span>تعارضات (' + num(st.conf.length) + ')</span></div><div class="card list">';
    st.conf.forEach(function (c) {
      h += '<div class="list-row" style="flex-wrap:wrap"><span class="grow"><span class="t">' + esc(c.label) + ' · ' + esc(c.f) + '</span>' +
        '<span class="s">اتاخدت: ' + (c.took === 'theirs' ? 'قيمة الجهاز التاني' : 'قيمتك') + '</span>' +
        '<span class="s">قيمتك: ' + esc(syFmt(c.mine)) + ' · الجهاز التاني: ' + esc(syFmt(c.theirs)) + '</span></span>' +
        '<span class="req-acts"><button class="mini" data-act="sync-conf-ok" data-id="' + c.id + '">تمام</button>' +
        '<button class="mini ok" data-act="sync-conf-flip" data-id="' + c.id + '">اعكس</button></span></div>';
    });
    h += '</div>';
  }
  h += '<button class="btn btn-quiet btn-block" data-act="close-sheet">إغلاق</button></div>';
  openSheet(h);
}
document.addEventListener('click', function (e) {
  var el = e.target && e.target.closest ? e.target.closest('[data-act]') : null; if (!el) return;
  var a = el.dataset.act, id = el.dataset.id || '';
  if (a.indexOf('sync-') !== 0) return;
  e.preventDefault(); e.stopPropagation();
  if (!syncSt) syLoad();
  var st = syncSt;
  if (a === 'sync-open') syncSheet();
  else if (a === 'sync-now') { closeSheet(); syncRun('manual').then(function () { toast(syStatusText(), 'ok'); }); }
  else if (a === 'sync-allow') { st.allowMass = 1; st.paused = ''; sySave(); closeSheet(); syncRun('allow'); }
  else if (a === 'sync-restore') { st.paused = ''; st.rev = 0; st.meta = {}; st.base = {}; sySave(); closeSheet(); syncRun('restore'); }
  else if (a === 'sync-conf-ok') { st.conf = st.conf.filter(function (c) { return c.id !== id; }); sySave(); syncSheet(); syPaint(); }
  else if (a === 'sync-conf-flip') {
    var c = st.conf.filter(function (x) { return x.id === id; })[0];
    if (c) {
      var rec = syGetRec(c.k), val = c.took === 'theirs' ? c.mine : c.theirs;
      if (rec && c.f.charAt(0) !== '(') {
        var fld = c.f.split(' / ')[0];
        rec[fld] = syCopy(val);
        saveDB(); render();
      } else if (c.f.charAt(0) === '(' && val && c.k) { syPutRec(c.k, val); saveDB(); render(); }
      st.conf = st.conf.filter(function (x) { return x.id !== id; }); sySave();
    }
    syncSheet();
  }
}, true);

/* ---- ربط بالواجهة ---- */
(function () {
  var _rd = render;
  render = function () { var h = _rd.apply(this, arguments); try { syDot(); } catch (e) {} return h; };
  var _vh = viewHome;
  viewHome = function () { var h = _vh.apply(this, arguments); syDot(); return h; };
  var _vm = viewMore;
  viewMore = function () { var h = _vm.apply(this, arguments); syDot(); return h; };
  var _rat = relayAdminTick;
  /* v54: التيك ما يعملش مزامنة كاملة كل ٢٥ ثانية — بس لو فيه تغييرات مستنية أو فات دقيقتين */
  relayAdminTick = function () {
    return _rat.apply(this, arguments).then(function () {
      try { if (syCounts() > 0 || syDuePull()) return syncRun('tick'); } catch (e) {}
    }, function () {});
  };
  window.addEventListener('online', function () { setTimeout(function () { syncRun('online'); }, 800); });
  window.addEventListener('offline', function () { syStatus('offline'); });
  document.addEventListener('focusout', function () { if (syPendingRender) setTimeout(function () { if (!syBusyUI()) { syPendingRender = false; try { render(); } catch (e) { } } }, 600); });
  window.addEventListener('storage', function (e) { if (e.key === SY_KEY) { syncSt = null; syPaint(); } });
  setTimeout(function () { if (adminUnlocked && relayTok) syncRun('boot'); }, 2500);
})();
