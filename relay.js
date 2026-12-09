/* relay.js — ربط الزبائن بالدكان عبر Worker صغير (dukkani-orders).
   وحدة منفصلة: لو الشبكة وقعت، التطبيق يشتغل أوفلاين زي ما هو، والطلب بيتحفظ ويتبعت واتساب. */
var RELAY = 'https://dukkani-orders.n0otnam0e.workers.dev';
var RK = { cid: 'dukkani.cid.v1', q: 'dukkani.relay.q.v1', cat: 'dukkani.catalog.v1' };
function rjGet(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
function rjSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

/* ---------- هوية الزبون: رقم سري طويل + كود قصير + رابط شخصي ---------- */
function relayRandHex(n) {
  var a = '';
  try { var b = new Uint8Array(n); crypto.getRandomValues(b); for (var i = 0; i < n; i++) a += ('0' + b[i].toString(16)).slice(-2); }
  catch (e) { for (var k = 0; k < n * 2; k++) a += Math.floor(Math.random() * 16).toString(16); }
  return a;
}
function relayCid() {
  var c = null;
  try { c = localStorage.getItem(RK.cid); } catch (e) {}
  var m = /[?&]u=([0-9a-f]{32})(?:&|$)/.exec(location.search || '');
  if (m && m[1] !== c) { c = m[1]; try { localStorage.setItem(RK.cid, c); } catch (e) {} }
  if (!c || !/^[0-9a-f]{32}$/.test(c)) { c = relayRandHex(16); try { localStorage.setItem(RK.cid, c); } catch (e) {} }
  return c;
}
function relayCode() { return String(100000 + (parseInt(relayCid().slice(0, 7), 16) % 900000)); }
function relayLink() {
  var base = location.origin + location.pathname.replace(/index\.html$/, '');
  return base + '?u=' + relayCid();
}

/* ---------- شبكة ---------- */
function relayFetch(path, opt, ms) {
  opt = opt || {};
  var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  var t = setTimeout(function () { if (ctl) ctl.abort(); }, ms || 9000);
  var init = { method: opt.method || 'GET', headers: {}, cache: 'no-store' };
  if (ctl) init.signal = ctl.signal;
  if (opt.admin) init.headers['x-admin'] = opt.admin;
  if (opt.body !== undefined) { init.method = 'POST'; init.headers['content-type'] = 'application/json'; init.body = JSON.stringify(opt.body); }
  return fetch(RELAY + path, init).then(function (r) {
    clearTimeout(t);
    return r.json().catch(function () { return {}; }).then(function (j) { j.__status = r.status; return j; });
  }, function (e) { clearTimeout(t); throw e; });
}

/* ---------- الكتالوج (للزبون: قائمة الأصناف من الدكان) ---------- */
function relayCatalog() { var c = rjGet(RK.cat); return (c && c.products) || []; }
var relayCatTs = 0;
function relayApplyShop(j) {
  /* الزبون: اسم المحل ورقمه من صاحب المحل (عبر الكتالوج)، مش من التطبيق نفسه */
  try {
    if (!j || !j.shop || j.shop.mine !== true || typeof adminUnlocked === 'undefined' || adminUnlocked) return;
    var nm = shopCleanName(j.shop.name), ph = shopCleanPhone(j.shop.phone);
    db.shop = db.shop || {};
    if (db.shop.mine) return;
    if (db.shop.name !== nm || db.shop.phone !== ph || !db.shop.fromRelay) { db.shop.name = nm; db.shop.phone = ph; db.shop.fromRelay = true; saveDB(); return true; }
  } catch (e) {}
}
function relayPullCatalog(force) {
  return relayFetch('/catalog').then(function (j) {
    if (!j || !j.products) return false;
    var old = rjGet(RK.cat);
    var shopChanged = relayApplyShop(j);
    if (shopChanged) { try { render(); } catch (e) {} }
    if (!old || old.ts !== j.ts) {
      rjSet(RK.cat, { ts: j.ts, products: j.products, shop: j.shop || null });
      relayCatTs = j.ts;
      relayMaybeRender();
    } else if (force) relayMaybeRender();
    return true;
  }).catch(function () { return false; });
}
function relayMaybeRender() {
  try {
    if (typeof adminUnlocked !== 'undefined' && adminUnlocked) return;
    var a = document.activeElement;
    if (a && /^(INPUT|TEXTAREA)$/.test(a.tagName)) return;
    if (document.querySelector('#sheet-root .sheet, #sheet-root [class*=sheet]') && document.getElementById('sheet-root').children.length) return;
    render();
  } catch (e) {}
}

/* ---------- طابور الطلبات ---------- */
function relayQueue(rq) {
  var q = rjGet(RK.q) || [];
  if (!q.some(function (x) { return x.id === rq.id; })) q.push({ id: rq.id, cid: relayCid(), code: relayCode(), name: rq.name, phone: rq.phone || '', note: rq.note || '', items: rq.items, ts: rq.ts });
  rjSet(RK.q, q);
}
var relayFlushing = null;
function relayFlush() {
  if (relayFlushing) return relayFlushing;
  var q = rjGet(RK.q) || [];
  if (!q.length) return Promise.resolve(true);
  var okAll = true;
  relayFlushing = q.reduce(function (p, o) {
    return p.then(function () {
      return relayFetch('/order', { body: o }).then(function (j) {
        if (j && j.ok) {
          var cur = rjGet(RK.q) || [];
          rjSet(RK.q, cur.filter(function (x) { return x.id !== o.id; }));
          (db.requests || []).forEach(function (r) { if (r.id === o.id) r.synced = true; });
          saveDB();
        } else if (j && j.__status >= 400 && j.__status < 500 && j.__status !== 429) {
          var c2 = rjGet(RK.q) || []; rjSet(RK.q, c2.filter(function (x) { return x.id !== o.id; })); okAll = false; /* طلب مرفوض من الخادم: ما نعيدش */
        } else okAll = false;
      }, function () { okAll = false; });
    });
  }, Promise.resolve()).then(function () { relayFlushing = null; return okAll; }, function () { relayFlushing = null; return false; });
  return relayFlushing;
}

/* ---------- ردود الدكان للزبون ---------- */
function relayMine() {
  var has = (db.requests || []).some(function (r) { return r.synced; });
  if (!has) return Promise.resolve(false);
  return relayFetch('/mine?cid=' + relayCid()).then(function (j) {
    if (!j || !j.orders) return false;
    var changed = false;
    j.orders.forEach(function (o) {
      (db.requests || []).forEach(function (r) {
        if (r.id === o.id && (r.status !== o.status || (r.reply || '') !== (o.reply || ''))) { r.status = o.status; r.reply = o.reply || ''; changed = true; }
      });
    });
    if (changed) {
      saveDB();
      if (document.querySelector('.my-code:not(.small)')) myOrdersSheet();
      toast('وصل رد من المحل على طلبك', 'ok');
    }
    return true;
  }).catch(function () { return false; });
}

/* ---------- الإدارة ---------- */
var relayTok = null, relayState = '', relayLastCat = '', relayBusy = false, relayWarned = {};

/* v52: توكن ربط المحل محفوظ لوحده، عشان كلمة السر اللي بتفتح الإدارة على الجهاز ده
   ما تكونش شرط لمزامنة الدفاتر. بيتحفظ أول مرة المحل يتزامن صح، وأي ربط ناجح بيحدّثه. */
var SL_KEY = 'dukkani.shoplink.v1', HOLD_KEY = 'dukkani.relayhold.v1';
function relayLinkGet() { try { var o = JSON.parse(localStorage.getItem(SL_KEY) || 'null'); return (o && /^[0-9a-f]{64}$/.test(o.tok || '')) ? o.tok : null; } catch (e) { return null; } }
function relayLinkSet(t) { try { if (/^[0-9a-f]{64}$/.test(t || '')) localStorage.setItem(SL_KEY, JSON.stringify({ tok: t, t: Date.now() })); } catch (e) {} }
function relayHoldGet() { try { var o = JSON.parse(localStorage.getItem(HOLD_KEY) || 'null'); return (o && o.until > Date.now()) ? o : null; } catch (e) { return null; } }
function relayHoldSet(ms, why) { try { localStorage.setItem(HOLD_KEY, JSON.stringify({ until: Date.now() + ms, why: why || 'bad' })); } catch (e) {} }
function relayHoldClear() { try { localStorage.removeItem(HOLD_KEY); } catch (e) {} }
/* v54: وقفة بتطول لو المشكلة بتتكرر — ١٠، ٢٠، ٤٠، ٦٠ دقيقة — عشان ما نحرقش محاولات الخادم */
var FAIL_KEY = 'dukkani.relayfails.v1';
function relayHoldFail(why) {
  var n = 1;
  try { n = (Number(localStorage.getItem(FAIL_KEY)) || 0) + 1; localStorage.setItem(FAIL_KEY, String(n)); } catch (e) {}
  relayHoldSet(Math.min(60, 10 * Math.pow(2, n - 1)) * 60000, why);
}
function relayHoldOk() { try { localStorage.removeItem(FAIL_KEY); } catch (e) {} }

/* v53: إصلاح ذاتي — بنجرّب كلمة السر اللي كتبها دلوقتي الأول، وبعدها التوكن المحفوظ،
   كله في الخفاء. مفيش رسالة ولا شاشة ولا طلب من صاحب المحل وهو بيدخل الإدارة. */
var relayPinTok = null, relayCands = [], relayCandI = 0;
function relayCandsSet(derived) {
  var saved = relayLinkGet(), out = [];
  if (derived) out.push(derived);
  if (saved && saved !== derived) out.push(saved);
  relayCands = out; relayCandI = 0;
  return out;
}
function relayAdminStart(pw) {
  var derived = null;
  try { derived = pinDigest(String(pw), 'dukkani-orders-v1'); } catch (e) { derived = null; }
  relayPinTok = derived;
  relayTok = relayCandsSet(derived)[0] || null;
  relayState = ''; relayLastCat = '';
  /* كلمة سر مكتوبة بإيده = محاولة جديدة: نلغي وقفة «الكلمة مش مطابقة» ونجرّب فوراً.
     وقفة «الخادم قفل المحاولات» بتفضل شغالة لحد ما تنتهي لوحدها. */
  var h0 = relayHoldGet();
  if (h0 && h0.why !== 'locked') relayHoldClear();
  if (relayTok && !relayHoldGet()) relayAdminTick();
}
function relayWarn(key, msg) { if (!relayWarned[key]) { relayWarned[key] = 1; toast(msg, 'err'); } }
function relayCatalogPayload() {
  return (db.products || []).map(function (p) {
    return { id: p.id, name: p.name, unit: p.unit, sell: Number(p.sell) || 0, qty: Number(p.qty) || 0, min: Number(p.min) || 0,
      available: p.available !== false, service: !!p.service, gas: !!p.gas };
  });
}
function relayAdminTick() {
  var tok = relayTok;
  if (!tok || relayBusy || !navigator.onLine) return Promise.resolve();
  var hold = relayHoldGet();
  if (hold) { relayState = hold.why; return Promise.resolve(); }
  relayBusy = true;
  return relayFetch('/orders?since=0', { admin: tok }).then(function (j) {
    if (j.__status === 409) {
      return relayFetch('/claim', { body: { token: tok } }).then(function (c) {
        if (c && c.ok) { relayState = 'ok'; relayLinkSet(tok); relayHoldClear(); relayHoldOk(); setTimeout(relayAdminTick, 600); return; }
        relayState = 'unarmed';
        relayWarn('unarmed', 'ربط الزباين لسه مش متفعل — كلم الدعم');
      });
    }
    if (j.__status === 403) {
      if (j.error !== 'locked' && relayCandI + 1 < relayCands.length) {
        /* التوكن ده ما نفعش: جرّب التاني المحفوظ بهدوء قبل ما نعلن أي مشكلة */
        relayCandI++; relayTok = relayCands[relayCandI];
        setTimeout(relayAdminTick, 500); return;
      }
      if (j.error === 'locked') { relayState = 'locked'; relayHoldFail('locked'); }
      else { relayState = 'bad'; relayHoldFail('bad'); }
      return;
    }
    if (!j.orders) return;
    relayState = 'ok'; relayLinkSet(tok); relayHoldClear(); relayHoldOk(); relayCands = [tok]; relayCandI = 0;
    var added = 0;
    db.requests = db.requests || [];
    j.orders.forEach(function (o) {
      var ex = null;
      db.requests.forEach(function (r) { if (r.id === o.id) ex = r; });
      if (ex) { if (!ex.synced) ex.synced = true; if (!ex.code && o.code) ex.code = o.code; return; }
      db.requests.push({ id: o.id, ts: o.ts, name: o.name || 'زبون', code: o.code, cid: o.cid, phone: o.phone, note: o.note, items: o.items,
        total: o.total, status: o.status || 'new', reply: o.reply || '', synced: true, viaRelay: true });
      audit('guest-order', 'طلب من ' + (o.name || 'زبون') + ' · ' + money0(o.total));
      added++;
    });
    var dirty = db.requests.filter(function (r) { return r.relayDirty; });
    var p = Promise.resolve();
    dirty.forEach(function (r) {
      p = p.then(function () {
        return relayFetch('/reply', { admin: tok, body: { id: r.id, status: r.status, reply: r.reply || '' } }).then(function (x) {
          if (x && (x.ok || x.__status === 404)) { delete r.relayDirty; }
        });
      });
    });
    return p.then(function () {
      if (added || dirty.length) { saveDB(); }
      if (added) {
        toast(added === 1 ? 'طلب جديد من زبون' : num(added) + ' طلبات جديدة', 'ok');
        var a = document.activeElement;
        if (!(a && /^(INPUT|TEXTAREA)$/.test(a.tagName)) && !document.getElementById('sheet-root').children.length) render();
      }
      var payload = relayCatalogPayload(), shopP = { name: shopCleanName(db.shop && db.shop.name), phone: shopCleanPhone(db.shop && db.shop.phone), mine: !!(db.shop && db.shop.mine) }, h = JSON.stringify([payload, shopP]);
      if (h !== relayLastCat) {
        return relayFetch('/catalog', { admin: tok, body: { products: payload, shop: shopP } }).then(function (x) { if (x && x.ok) relayLastCat = h; });
      }
    });
  }).catch(function () {}).then(function () { relayBusy = false; });
}
/* v52: ربط المحل بكلمة السر — محاولة واحدة بس، وبعد النجاح بنحفظ التوكن ونكمّل مزامنة. */
function relayLinkTry(pw) {
  var t = null;
  try { t = pinDigest(String(pw), 'dukkani-orders-v1'); } catch (e) { t = null; }
  if (!t) return Promise.resolve('net');
  return relayFetch('/orders?since=0', { admin: t }, 9000).then(function (j) {
    if (j && j.orders) { relayTok = t; relayCands = [t]; relayCandI = 0; relayLinkSet(t); relayHoldClear(); relayHoldOk(); relayState = 'ok'; try { adminSessSave(t); } catch (e) {} return 'ok'; }
    if (j && j.__status === 409) return 'unclaimed';
    if (j && j.__status === 403) return (j.error === 'locked') ? 'locked' : 'bad';
    return 'net';
  }, function () { return 'net'; });
}
function relayMarkDirty(id) {
  (db.requests || []).forEach(function (r) { if (r.id === id && (r.synced || r.viaRelay)) r.relayDirty = true; });
  saveDB();
  if (relayTok) relayAdminTick();
}

/* ---------- ربط بالتطبيق (من غير ما نلمس بوابة الأدمن) ---------- */
(function () {
  var _pl = pinLogin;
  pinLogin = function () {
    var v = (document.getElementById('pin1') || {}).value || '';
    _pl();
    if (adminUnlocked) { relayAdminStart(v); adminSessSave(relayTok); }
  };
  /* v56: لو كلمة سر الإدارة اتغيرت، ربط المحل بينتقل للتوكن الجديد في نفس اللحظة،
     عشان المزامنة ما تفضلش معلّقة على كلمة سر قديمة. من غير أي رسالة ولا خطوة زيادة. */
  var _pc = pinChange;
  pinChange = function () {
    var o = (document.getElementById('pc0') || {}).value || '';
    var n = (document.getElementById('pc1') || {}).value || '';
    _pc();
    if (!n || n === o) return;
    var ok = false; try { ok = pinVerify(n); } catch (e) { ok = false; }
    if (!ok) return;
    var oldT = null, newT = null;
    try { oldT = pinDigest(o, 'dukkani-orders-v1'); newT = pinDigest(n, 'dukkani-orders-v1'); } catch (e) { return; }
    if (!oldT || !newT || oldT === newT) return;
    relayFetch('/rebind', { body: { old: oldT, new: newT } }).then(function (r) {
      if (r && r.ok) { relayTok = newT; relayCands = [newT]; relayCandI = 0; relayLinkSet(newT); relayHoldOk(); relayHoldClear(); relayState = 'ok'; }
    }).catch(function () {});
  };
  var _la = logoutAdmin;
  logoutAdmin = function () {
    if (relayTok) { var t = relayTok; relayAdminTick(); setTimeout(function () { if (relayTok === t) relayTok = null; }, 5000); }
    _la();
  };
  var _sr = setRequestStatus;
  setRequestStatus = function (id, st) { _sr(id, st); relayMarkDirty(id); };
  var _srr = saveRequestReply;
  saveRequestReply = function (id) { _srr(id); relayMarkDirty(id); };
})();

var relayN = 0;
function relayTickLoop() {
  if (document.visibilityState === 'hidden') return;
  relayN++;
  if (typeof adminUnlocked !== 'undefined' && adminUnlocked) { relayAdminTick(); return; }
  relayFlush().then(function () {
    if (relayN % 2 === 0 || !relayCatalog().length) relayPullCatalog();
    relayMine();
  });
}
setInterval(relayTickLoop, 25000);
window.addEventListener('online', function () { setTimeout(relayTickLoop, 400); });
document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') setTimeout(relayTickLoop, 300); });
/* v46: الجلسة المحفوظة: نرجّع توكن الربط من غير ما نطلب الباسورد */
(function () {
  var s = adminSessRead();
  var _sl = relayLinkGet();
  var _t = _sl || (s && /^[0-9a-f]{64}$/.test(s.tok || '') ? s.tok : null);
  if (_t) { relayTok = _t; relayCands = [_t]; relayCandI = 0; setTimeout(relayAdminTick, 1200); }
})();
setTimeout(function () { relayCid(); relayPullCatalog(); relayFlush().then(relayMine); }, 900);
