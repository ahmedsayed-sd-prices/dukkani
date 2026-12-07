/* دكاني — إدارة الدكان
   تطبيق يعمل بدون إنترنت، وكل البيانات محفوظة على الجهاز. */
'use strict';

var KEY = 'dukkani.db.v1';
/* عقد الترحيل مع غلاف الأندرويد:
   الغلاف يحط بيانات النسخة القديمة في localStorage['dukkani.legacy.v1']
   أو في window.__DUKKANI_LEGACY__ قبل ما يشتغل app.js. التطبيق يتصرف بأمان:
   - لو الدكان الجديد فاضي: ينقل القديم كامل.
   - لو الجديد فيه بيانات: ما يلمسها، يحفظ القديم في 'dukkani.legacy.kept.v1' ويوري تنبيه. */
var LEGACY_KEY = 'dukkani.legacy.v1';
var KEPT_KEY = 'dukkani.legacy.kept.v1';
var __bootPhase = true;
var UNITS = ['حبة', 'كيلو', 'كرتون', 'لتر', 'علبة', 'دستة', 'أسطوانة'];
var CURRENCY = 'ج.س';

/* ---------------- helpers ---------------- */

function uid(p) {
  return (p || 'x') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}
function pad2(n) { return (n < 10 ? '0' : '') + n; }
function dayKey(ts) {
  var d = new Date(ts);
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
function num(n) {
  if (n === null || n === undefined || isNaN(n)) return '0';
  var r = Math.round(n * 100) / 100;
  return r.toLocaleString('en-US', { maximumFractionDigits: 2 });
}
function money(n) { return num(n) + ' ' + CURRENCY; }
function money0(n) { return num(Math.round(n)) + ' ' + CURRENCY; }

var AR_DATE = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
var AR_DATE_SHORT = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', year: 'numeric' });
var AR_TIME = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { hour: '2-digit', minute: '2-digit' });
var AR_DAY = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { weekday: 'long' });

function arDate(ts) { return AR_DATE.format(new Date(ts)); }
function arDateShort(ts) { return AR_DATE_SHORT.format(new Date(ts)); }
function arTime(ts) { return AR_TIME.format(new Date(ts)); }
function arDay(ts) { return AR_DAY.format(new Date(ts)); }

function parseNum(v) {
  if (v === null || v === undefined) return NaN;
  var s = String(v).trim()
    .replace(/[٠-٩]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(d); })
    .replace(/[۰-۹]/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'.indexOf(d); })
    .replace(/[,٬\s]/g, '')
    .replace(/٫/g, '.');
  if (s === '') return NaN;
  return Number(s);
}
function esc(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function normAr(s) {
  return String(s || '').toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/ة/g, 'ه').trim();
}
function isoLtr(v) {
  /* عزل اتجاهي: يخلي الأرقام والهواتف تنقرأ صح داخل نص عربي (واتساب مثلاً) */
  return '\u2066' + String(v) + '\u2069';
}
function icon(id, cls) {
  return '<svg class="' + (cls || '') + '" aria-hidden="true"><use href="#i-' + id + '"/></svg>';
}

/* ---------------- store ---------------- */

var db = null;
var cart = {};              // productId -> qty (session only)
var ui = { q: '', filter: 'all', sellQ: '', debtTab: 'debts', debtQ: '', pay: 'cash', creditCustomer: '',
  hq: '', paid: '', custForSale: '', payAmt: '', qprice: null, plMode: 'share', plCust: '', more: {} };

/* كاش صغير للأرقام المتكررة: الرصيد، تقرير اليوم، آخر بيع لكل صنف.
   بينمسح مع كل حفظ، فما في أرقام قديمة. */
var __c = { bal: null, day: null, sold: null, byDay: null, last: null };
function clearCaches() { __c.bal = null; __c.day = null; __c.sold = null; __c.byDay = null; __c.last = null; }
var route = { name: 'home', param: '' };

function loadDB() {
  var raw = null;
  try { raw = localStorage.getItem(KEY); } catch (e) { raw = null; }
  if (!raw) {
    db = emptyDB();
  } else {
    try { db = normalize(JSON.parse(raw)); } catch (e) { db = emptyDB(); }
  }
  /* نسخة قديمة كانت ببيانات تجريبية: نمسحها مرة واحدة لو ما تغيّرت.
     لو الزبون زاد أو عدّل أي شي، بنحتفظ بكل شي ونشيل العلامة بس. */
  if (db.sample === true) {
    if (sameAsDemoSeed(db)) {
      var shop = db.shop;
      db = emptyDB();
      db.shop = shop;
    } else {
      delete db.sample;
    }
  }
  /* بيانات النسخة القديمة: تنتقل بس لو الدكان الجديد فاضي.
     لو فيه بيانات، القديمة تتحفظ جانباً وما ينلمس شي. */
  adoptLegacyIfAny();
  saveDB();
}

/* بصمة البيانات التجريبية القديمة: نقارن بيها عشان نعرف إذا الزبون لمسها */
function seedSignature(d) {
  return JSON.stringify({
    p: (d.products || []).map(function (p) { return [p.id, p.name, p.unit, p.buy, p.sell, p.qty, p.min, !!p.share, !!p.gas, p.available !== false]; }),
    s: (d.sales || []).map(function (x) { return [x.id, x.no, x.pay, x.total, x.cost, (x.items || []).map(function (i) { return [i.id, i.qty, i.sell]; })]; }),
    c: (d.customers || []).map(function (c) { return [c.id, c.name, c.phone]; }),
    e: (d.entries || []).map(function (e) { return [e.id, e.type, e.amount, e.customerId, e.note || '']; }),
    o: (d.orders || []).map(function (o) { return [o.id, o.productId, o.qty, o.status, o.note || '']; })
  });
}
function sameAsDemoSeed(d) {
  try { return seedSignature(d) === seedSignature(demoSeed()); } catch (e) { return false; }
}

function hasRecords(d) {
  if (!d) return false;
  if ((d.products || []).length || (d.sales || []).length || (d.customers || []).length ||
    (d.entries || []).length || (d.orders || []).length) return true;
  /* اسم الدكان أو رقمه لو اتغير، دي بيانات حقيقية: ما نعتبر الدكان فاضي */
  var sh = d.shop || {};
  var nm = String(sh.name || '').trim();
  var ph = String(sh.phone || '').trim();
  if (nm && nm !== 'دكان النيل' && nm !== 'دكاني') return true;
  if (ph && ph !== '+249910001001') return true;
  return false;
}

function saveDB() {
  clearCaches();
  try {
    /* حماية الإقلاع: ما نكتب دكان فاضي فوق بيانات موجودة */
    if (__bootPhase) {
      var cur = localStorage.getItem(KEY);
      if (cur && !hasRecords(db)) {
        var old = null;
        try { old = JSON.parse(cur); } catch (e) { old = null; }
        if (hasRecords(old)) return;
      }
    }
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch (e) { toast('ما قدرنا نحفظ البيانات. المساحة في الجهاز ممكن تكون مليانة.', 'err'); }
}

/* ---------- ترحيل بيانات النسخة القديمة ---------- */
function readLegacyPayload() {
  var raw = null;
  try { raw = localStorage.getItem(LEGACY_KEY); } catch (e) { raw = null; }
  if (!raw && window.__DUKKANI_LEGACY__) {
    try {
      raw = typeof window.__DUKKANI_LEGACY__ === 'string'
        ? window.__DUKKANI_LEGACY__
        : JSON.stringify(window.__DUKKANI_LEGACY__);
    } catch (e) { raw = null; }
  }
  if (!raw) return null;
  var d = null;
  try { d = JSON.parse(raw); } catch (e) { return null; }
  if (!d || !Array.isArray(d.products)) return null;
  try { return normalize(d); } catch (e) { return null; }
}

function payloadSig(leg) {
  try {
    var t = JSON.stringify(leg);
    return t.length + ':' + t.slice(0, 40) + ':' + t.slice(-40);
  } catch (e) { return ''; }
}

function adoptLegacyIfAny() {
  var leg = readLegacyPayload();
  if (!leg) return;
  try { localStorage.removeItem(LEGACY_KEY); } catch (e) {}
  try { window.__DUKKANI_LEGACY__ = null; } catch (e) {}
  var sig = payloadSig(leg);
  var dismissed = null;
  try { dismissed = localStorage.getItem('dukkani.legacy.dismissed'); } catch (e) {}
  if (sig && dismissed === sig) return;   /* المستخدم شافها وقرر قبل كده */
  if (!hasRecords(leg)) return;
  if (!hasRecords(db)) {
    if (!leg.shop || !leg.shop.name) leg.shop = db.shop;
    db = leg;
    window.__migrated = true;
    saveDB();
    return;
  }
  /* الجديد فيه بيانات: نحفظ القديم جانباً، وما نستبدل ولا ندمج من غير ما نوري المستخدم */
  try { localStorage.setItem(KEPT_KEY, JSON.stringify(leg)); } catch (e) {}
  window.__legacyKept = true;
}

function keptLegacy() {
  var raw = null;
  try { raw = localStorage.getItem(KEPT_KEY); } catch (e) { raw = null; }
  if (!raw) return null;
  try { return normalize(JSON.parse(raw)); } catch (e) { return null; }
}

function dropKeptLegacy() {
  var kept = keptLegacy();
  if (kept) {
    try { localStorage.setItem('dukkani.legacy.dismissed', payloadSig(kept)); } catch (e) {}
  }
  try { localStorage.removeItem(KEPT_KEY); } catch (e) {}
}

function legacySheet() {
  var kept = keptLegacy();
  if (!kept) { toast('ما في بيانات قديمة محفوظة', 'ok'); return; }
  var h = sheetHead('بيانات النسخة القديمة');
  h += '<div class="sheet-body">';
  h += '<p class="muted" style="font-size:13.5px">لقينا بيانات من نسخة سابقة وقت الدكان الجديد فيه بيانات. حافظنا عليها جانباً، وما لمّسنا دكانك الحالي.</p>';
  h += '<div class="card rcard">';
  h += '<div class="kv"><span>القديمة</span><b>' + legacyCounts(kept) + '</b></div>';
  h += '<div class="kv"><span>الحالية</span><b>' + legacyCounts(db) + '</b></div>';
  h += '</div>';
  h += '<button class="btn btn-primary btn-block" data-act="legacy-restore">استعادة القديمة بدل الحالية</button>';
  h += '<button class="btn btn-quiet btn-block" data-act="legacy-drop">خلي الحالية وامسح القديمة</button>';
  h += '<button class="btn btn-block" data-act="close-sheet">إغلاق</button>';
  h += '</div>';
  openSheet(h);
}

function legacyCounts(d) {
  return num((d.products || []).length) + ' صنف · ' + num((d.sales || []).length) + ' فاتورة · ' +
    num((d.customers || []).length) + ' عميل · ' + num((d.entries || []).length) + ' حركة حساب';
}

function normalize(d) {
  d = d || {};
  d.version = 2;
  d.shop = d.shop || { name: 'دكان النيل', phone: '+249910001001' };
  if (!d.shop.name) d.shop.name = 'دكان النيل';
  d.settings = d.settings || {};
  if (!d.settings.gasId) d.settings.gasId = 'p-gas';
  d.products = Array.isArray(d.products) ? d.products : [];
  d.products.forEach(function (p) {
    p.qty = Number(p.qty) || 0;
    p.buy = Number(p.buy) || 0;
    p.sell = Number(p.sell) || 0;
    if (p.min === undefined || p.min === null || p.min === '') p.min = 5;
    p.min = Number(p.min) || 0;
    if (!p.unit) p.unit = 'حبة';
  });
  d.sales = Array.isArray(d.sales) ? d.sales : [];
  d.customers = Array.isArray(d.customers) ? d.customers : [];
  d.entries = Array.isArray(d.entries) ? d.entries : [];
  d.orders = Array.isArray(d.orders) ? d.orders : [];
  d.seq = d.seq || { sale: 1 };
  return d;
}

function demoSeed() {
  var now = new Date();
  var t = now.getTime();
  function at(dayOffset, h, m) {
    var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset, h, m, 0, 0);
    return d.getTime();
  }
  var P = [
    { id: 'p-gas', name: 'أسطوانة غاز', unit: 'أسطوانة', buy: 16000, sell: 18000, qty: 7, min: 3, share: true, gas: true, available: true },
    { id: 'p-sugar', name: 'سكر', unit: 'كيلو', buy: 3200, sell: 3600, qty: 42, min: 10, share: true },
    { id: 'p-oil', name: 'زيت', unit: 'لتر', buy: 4400, sell: 5000, qty: 3, min: 6, share: true },
    { id: 'p-flour', name: 'دقيق', unit: 'كيلو', buy: 2800, sell: 3200, qty: 18, min: 8, share: true },
    { id: 'p-tea', name: 'شاي', unit: 'علبة', buy: 4600, sell: 5300, qty: 12, min: 4, share: true },
    { id: 'p-milk', name: 'لبن بودرة', unit: 'علبة', buy: 3800, sell: 4400, qty: 2, min: 4, share: true },
    { id: 'p-pasta', name: 'مكرونة', unit: 'حبة', buy: 1300, sell: 1600, qty: 24, min: 8, share: false },
    { id: 'p-lentil', name: 'عدس', unit: 'كيلو', buy: 2500, sell: 2900, qty: 15, min: 5, share: false },
    { id: 'p-soap', name: 'صابون', unit: 'حبة', buy: 850, sell: 1200, qty: 30, min: 10, share: false },
    { id: 'p-biscuit', name: 'بسكويت', unit: 'حبة', buy: 300, sell: 500, qty: 48, min: 12, share: false },
    { id: 'p-battery', name: 'بطاريات', unit: 'حبة', buy: 550, sell: 900, qty: 20, min: 6, share: false },
    { id: 'p-credit', name: 'رصيد شحن 1000', unit: 'حبة', buy: 950, sell: 1000, qty: 25, min: 10, share: false },
    { id: 'p-water', name: 'ماء', unit: 'كرتون', buy: 2200, sell: 2800, qty: 9, min: 3, share: false },
    { id: 'p-rice', name: 'أرز', unit: 'كيلو', buy: 2900, sell: 3400, qty: 4, min: 5, share: false },
    { id: 'p-sauce', name: 'صلصة', unit: 'حبة', buy: 1000, sell: 1300, qty: 14, min: 6, share: false }
  ];

  var C = [
    { id: 'c-othman', name: 'عثمان محمد', phone: '+249910002211', createdAt: at(-20, 9, 0) },
    { id: 'c-fatima', name: 'فاطمة إبراهيم', phone: '+249910002212', createdAt: at(-12, 10, 30) },
    { id: 'c-mohamed', name: 'محمد علي', phone: '', createdAt: at(-8, 17, 10) }
  ];

  function sale(id, no, ts, items, pay, custId) {
    var total = 0, cost = 0;
    var lines = items.map(function (it) {
      var p = P.filter(function (x) { return x.id === it[0]; })[0];
      var q = it[1];
      total += p.sell * q;
      cost += p.buy * q;
      return { id: p.id, name: p.name, unit: p.unit, qty: q, sell: p.sell, buy: p.buy };
    });
    return { id: id, no: no, ts: ts, items: lines, total: total, cost: cost, profit: total - cost, pay: pay, customerId: custId || null };
  }

  var S = [
    sale('s-1', 1, at(0, 9, 20), [['p-tea', 1], ['p-sugar', 2]], 'cash'),
    sale('s-2', 2, at(0, 11, 5), [['p-oil', 1], ['p-biscuit', 2]], 'cash'),
    sale('s-3', 3, at(0, 13, 40), [['p-gas', 1]], 'credit', 'c-othman'),
    sale('s-4', 4, at(-1, 10, 15), [['p-pasta', 2], ['p-lentil', 1]], 'cash'),
    sale('s-5', 5, at(-1, 18, 5), [['p-soap', 3], ['p-battery', 2]], 'cash'),
    sale('s-6', 6, at(-3, 12, 30), [['p-water', 1], ['p-credit', 2]], 'cash')
  ];

  var E = [
    { id: 'e-1', customerId: 'c-othman', ts: at(-9, 17, 30), type: 'charge', amount: 18000, note: 'أسطوانة غاز' },
    { id: 'e-2', customerId: 'c-othman', ts: at(-4, 11, 0), type: 'payment', amount: 5000, note: 'دفعة' },
    { id: 'e-3', customerId: 'c-othman', ts: at(0, 13, 40), type: 'charge', amount: 18000, note: 'فاتورة بيع رقم 3', saleId: 's-3' },
    { id: 'e-4', customerId: 'c-fatima', ts: at(-6, 9, 15), type: 'charge', amount: 4200, note: 'سكر وشاي' },
    { id: 'e-5', customerId: 'c-mohamed', ts: at(-5, 16, 0), type: 'charge', amount: 2000, note: 'بضاعة' },
    { id: 'e-6', customerId: 'c-mohamed', ts: at(-2, 16, 45), type: 'payment', amount: 2000, note: 'سدد الكل' }
  ];

  var O = [
    { id: 'o-1', ts: at(0, 12, 10), customerId: 'c-mohamed', customerName: 'محمد علي', productId: 'p-gas', qty: 2, note: 'يجي بعد العصر', status: 'pending' },
    { id: 'o-2', ts: at(-1, 9, 40), customerId: 'c-fatima', customerName: 'فاطمة إبراهيم', productId: 'p-gas', qty: 1, note: '', status: 'delivered' }
  ];

  return normalize({
    version: 2,
    sample: true,
    createdAt: t,
    shop: { name: 'دكان النيل', phone: '+249910001001' },
    settings: { gasId: 'p-gas', lowStockDefault: 5 },
    products: P,
    customers: C,
    sales: S,
    entries: E,
    orders: O,
    seq: { sale: 7 }
  });
}

/* ---------------- derived ---------------- */

function productById(id) {
  return db.products.filter(function (p) { return p.id === id; })[0] || null;
}
function customerById(id) {
  return db.customers.filter(function (c) { return c.id === id; })[0] || null;
}
function gasProduct() { return productById(db.settings.gasId) || db.products.filter(function (p) { return p.gas; })[0] || null; }

function balanceOf(customerId) {
  if (!__c.bal) {
    var m = {};
    db.entries.forEach(function (e) {
      m[e.customerId] = (m[e.customerId] || 0) + (e.type === 'payment' ? -e.amount : e.amount);
    });
    __c.bal = m;
  }
  return __c.bal[customerId] || 0;
}
function totalDebts() {
  return db.customers.reduce(function (s, c) {
    var b = balanceOf(c.id);
    return s + (b > 0 ? b : 0);
  }, 0);
}
function stockState(p) {
  if (p.gas && p.available === false) return 'out';
  if (p.qty <= 0) return 'out';
  if (p.qty <= p.min) return 'low';
  return 'ok';
}
function stockLabel(p) {
  var s = stockState(p);
  if (s === 'out') return p.gas ? 'خلصان' : 'نفدت';
  if (s === 'low') return 'باقي ' + num(p.qty) + ' ' + p.unit;
  return 'متوفر';
}
/* فهرس المبيعات حسب اليوم: يتبنى مرة واحدة، فتقارير الأيام ما تلف على كل الفواتير كل مرة */
function salesIndex() {
  if (!__c.byDay) {
    var m = {};
    db.sales.forEach(function (s) {
      var k = dayKey(s.ts);
      if (!m[k]) m[k] = [];
      m[k].push(s);
    });
    __c.byDay = m;
  }
  return __c.byDay;
}
function salesOfDay(ts) {
  return salesIndex()[dayKey(ts)] || [];
}
/* آخر حركة لكل عميل: مرة واحدة بدل ما نلف على كل الحركات لكل عميل */
function lastEntryMap() {
  if (!__c.last) {
    var m = {};
    db.entries.forEach(function (e) {
      var cur = m[e.customerId];
      if (!cur || e.ts > cur.ts) m[e.customerId] = e;
    });
    __c.last = m;
  }
  return __c.last;
}
function dayStats(ts) {
  var k = dayKey(ts);
  if (__c.day && __c.day[k]) return __c.day[k];
  var list = salesOfDay(ts);
  var out = { count: list.length, total: 0, profit: 0, cash: 0, credit: 0 };
  list.forEach(function (s) {
    out.total += s.total; out.profit += s.profit;
    if (s.pay === 'credit') out.credit += s.total; else out.cash += s.total;
  });
  __c.day = __c.day || {};
  __c.day[k] = out;
  return out;
}
function topSellers(ts, limit) {
  var map = {};
  salesOfDay(ts).forEach(function (s) {
    s.items.forEach(function (it) {
      var k = it.id;
      if (!map[k]) map[k] = { name: it.name, unit: it.unit, qty: 0, total: 0 };
      map[k].qty += it.qty;
      map[k].total += it.sell * it.qty;
    });
  });
  return Object.keys(map).map(function (k) { return map[k]; })
    .sort(function (a, b) { return b.total - a.total; })
    .slice(0, limit || 5);
}
function pendingOrders() {
  return db.orders.filter(function (o) { return o.status !== 'delivered'; });
}
function lowStock() {
  return db.products.filter(function (p) { return stockState(p) !== 'ok'; })
    .sort(function (a, b) { return (a.qty / (a.min || 1)) - (b.qty / (b.min || 1)); });
}
/* ---------------- render: shell & router ---------------- */

function render() {
  var main = document.getElementById('main');
  var html = '';
  switch (route.name) {
    case 'products': html = viewProducts(); break;
    case 'sell': html = viewSell(); break;
    case 'debts': html = viewDebts(); break;
    case 'customer': html = viewCustomer(route.param); break;
    case 'reports': html = viewReports(); break;
    default: html = viewHome();
  }
  main.innerHTML = html;
  if (window.__flashCust) {
    setTimeout(function () {
      var el = document.querySelector('.list-row.flash');
      if (el) el.classList.remove('flash');
      window.__flashCust = '';
    }, 2600);
  }
  markTabs();
  window.scrollTo(0, 0);
  var t = document.getElementById('shopNameTop');
  if (t) t.textContent = db.shop.name || 'دكاني';
  var sub = document.getElementById('shopSubTop');
  if (sub) sub.textContent = arDate(Date.now());
  main.classList.toggle('with-cart', route.name === 'sell' && cartLines().length > 0);
}

function markTabs() {
  var map = { home: 'home', products: 'products', sell: 'sell', debts: 'debts', customer: 'debts', reports: 'reports' };
  var active = map[route.name] || 'home';
  Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) {
    if (b.dataset.route === active) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
}

var histConsume = 0;   /* خطوات تاريخ منتظر إسقاطها بعد إغلاق شيت */
var histNav = null;    /* تنقّل مؤجّل لحد ما الخطوة تتسقط */
var histDefer = null;  /* شيت مؤجّل يفتح بعد ما الخطوة تتسقط */
var histTimer = null;
var prevRoute = 'home';

var navShield = 0;   /* خطوة واحدة محجوزة وقت ما إحنا في شاشة غير الرئيسية */
var hashIgnore = false;   /* نتجاهل hashchange اللي بييجي من رجوع إحنا تعاملنا معاه */
var hashIgnoreTimer = null;

function ignoreNextHash() {
  hashIgnore = true;
  clearTimeout(hashIgnoreTimer);
  hashIgnoreTimer = setTimeout(function () { hashIgnore = false; }, 700);
}

function routeHash() {
  return '#/' + route.name + (route.param ? '/' + route.param : '');
}

function fixUrl() {
  try { history.replaceState({ dukkani: 'route' }, '', routeHash()); } catch (e) {}
}

function go(name, param) {
  if (histConsume) { histNav = [name, param]; return; }
  applyGo(name, param);
}

/* التنقل بين الشاشات ما يضيفش خطوات في تاريخ المتصفح:
   العنوان بيتبدّل بـ replaceState، والرجوع من أي شاشة بيرجع الرئيسية على طول. */
function applyGo(name, param) {
  if (route.name !== name) prevRoute = route.name;
  route = { name: name, param: param || '' };
  var h = '#/' + name + (param ? '/' + param : '');
  try { history.replaceState({ dukkani: 'route' }, '', h); }
  catch (e) { if (location.hash !== h) location.hash = h; }
  render();
  syncShield();
}

/* خطوة واحدة بس محجوزة للرجوع من أي شاشة للرئيسية */
function syncShield() {
  if (route.name !== 'home') {
    if (!navShield) {
      try { history.pushState({ dukkani: 'back' }, ''); navShield = 1; } catch (e) { navShield = 0; }
    }
  } else if (navShield) {
    navShield = 0;
    histConsume++;
    ignoreNextHash();
    try { history.back(); armHistTimer(); } catch (e) { histConsume = 0; }
  }
}

function armHistTimer() {
  clearTimeout(histTimer);
  histTimer = setTimeout(function () {
    if (histConsume) { histConsume = 0; drainHist(); }
  }, 700);
}

function drainHist() {
  fixUrl();
  if (histDefer) { var d = histDefer; histDefer = null; openSheet(d.html, d.opts); return; }
  if (histNav) { var n = histNav; histNav = null; applyGo(n[0], n[1]); }
}

/* زر الرجوع: لو في شيت مفتوح يقفل الشيت بس، وإلا يطلع خطوة في التطبيق،
   وفي الرئيسية يرجّع 'root' للغلاف عشان يخرج من التطبيق */
function appBack() {
  if (sheetIsOpen()) { closeSheet(); return 'sheet'; }
  if (route.name === 'home') return 'root';
  go('home');
  return 'screen';
}

function parseHash() {
  var h = (location.hash || '#/home').replace(/^#\/?/, '');
  var parts = h.split('/');
  var name = parts[0] || 'home';
  var known = ['home', 'products', 'sell', 'debts', 'reports', 'customer'];
  if (known.indexOf(name) < 0) name = 'home';
  route = { name: name, param: parts[1] || '' };
}

/* ---------------- home ---------------- */

function viewHome() {
  var st = dayStats(Date.now());
  var debts = totalDebts();
  var low = lowStock();
  var gas = gasProduct();
  var orders = pendingOrders();
  var recent = db.sales.slice().sort(function (a, b) { return b.ts - a.ts; }).slice(0, 4);

  var h = '';
  /* بحث واحد على الأصناف والعملاء */
  h += '<div class="search home-search">' + icon('search') +
    '<input id="q-home" type="search" placeholder="دوّر على صنف أو عميل" value="' + esc(ui.hq) + '" data-input="q-home" autocomplete="off">' +
    (ui.hq ? '<button class="clr" data-act="clear-hq" aria-label="مسح">' + icon('x') + '</button>' : '') + '</div>';
  h += '<div id="home-search">' + homeSearchHTML() + '</div>';
  var kept = keptLegacy();
  if (kept) {
    h += '<button class="legacy-banner" data-act="legacy">' + icon('alert') +
      '<span><b>في بيانات قديمة محفوظة</b><i>من النسخة السابقة — اضغط للمراجعة</i></span></button>';
  }

  /* الدرج: مبيعات اليوم في المقدمة */
  var debtors = db.customers.filter(function (c) { return balanceOf(c.id) > 0; }).length;
  h += '<section class="counter">';
  h += '<div class="counter-top"><span class="counter-lbl">مبيعات اليوم</span><span class="counter-pill">' + num(st.count) + ' فاتورة</span></div>';
  h += '<div class="counter-val"><span class="num">' + num(Math.round(st.total)) + '</span><small>' + CURRENCY + '</small></div>';
  h += '<div class="counter-row">';
  h += '<div class="crt"><span>ربح اليوم</span><b class="num">' + num(Math.round(st.profit)) + '</b><i>بعد سعر الشراء</i></div>';
  h += '<div class="crt"><span>ديون عند الناس</span><b class="num">' + num(Math.round(debts)) + '</b><i>' + num(debtors) + ' عميل</i></div>';
  h += '<div class="crt"><span>أصناف ناقصة</span><b class="num">' + num(low.length) + '</b><i>' + num(orders.length) + ' طلب معلّق</i></div>';
  h += '</div></section>';

  /* quick actions */
  h += '<div class="quick">';
  h += '<button data-act="new-product"><span class="qic">' + icon('plus') + '</span>صنف جديد</button>';
  h += '<button data-act="new-customer"><span class="qic">' + icon('user') + '</span>عميل جديد</button>';
  h += '<button data-act="price-list"><span class="qic amber">' + icon('wa') + '</span>الأسعار</button>';
  h += '<button data-act="print-report"><span class="qic">' + icon('print') + '</span>تقرير اليوم</button>';
  h += '</div>';

  /* gas card */
  if (gas) {
    var gs = stockState(gas);
    var pillCls = gs === 'ok' ? 'ok' : (gs === 'low' ? 'low' : 'out');
    h += '<section class="gas-card">';
    h += '<div class="gas-top">';
    h += '<span class="gas-ic">' + icon('flame') + '</span>';
    h += '<div class="gas-title"><b>' + esc(gas.name) + '</b><span class="pill ' + pillCls + '">' + stockLabel(gas) + '</span></div>';
    h += '<div class="gas-price num">' + num(gas.sell) + '<small>' + CURRENCY + '</small></div>';
    h += '</div>';
    h += '<div class="gas-actions">';
    h += '<button class="gbtn" data-act="gas-price">' + icon('edit') + 'تغيير السعر</button>';
    h += '<button class="gbtn" data-act="gas-toggle">' + (gas.available === false ? icon('check') + 'رجّعها متوفرة' : icon('x') + 'خلصت') + '</button>';
    h += '<button class="gbtn" data-act="new-order">' + icon('plus') + 'تسجيل طلب</button>';
    h += '</div>';
    h += '</section>';
  }

  if (!db.products.length) {
    h += '<section class="firstrun">';
    h += '<span class="fr-ic">' + icon('box') + '</span>';
    h += '<h2>دكانك لسه فاضي</h2>';
    h += '<p>أضف أول صنف بالاسم وسعر الشراء والبيع، وبعدها تقدر تسجّل مبيعاتك وتطبع الفواتير.</p>';
    h += '<button class="btn btn-primary btn-block" data-act="new-product">' + icon('plus') + 'أضف أول صنف</button>';
    h += '<button class="btn btn-ghost btn-block" data-act="import">' + icon('upload') + 'أو استعيد نسخة احتياطية</button>';
    h += '</section>';
  }

  /* low stock */
  if (low.length) {
    h += '<div class="h-sec"><span>أصناف لازم تشتريها</span><button data-act="go-products-low">الكل</button></div>';
    h += '<div class="card list">';
    low.slice(0, 3).forEach(function (p) {
      h += '<button class="prod-row" data-act="edit-product" data-id="' + p.id + '">';
      h += '<span class="thumb ' + (stockState(p) === 'out' ? 'red' : 'amber') + '">' + icon(stockState(p) === 'out' ? 'x' : 'alert') + '</span>';
      h += '<span class="info"><span class="name">' + esc(p.name) + '</span><span class="meta">' + esc(p.unit) + ' · سعر البيع ' + money0(p.sell) + '</span></span>';
      h += '<span class="price"><span class="pill ' + (stockState(p) === 'out' ? 'out' : 'low') + '">' + stockLabel(p) + '</span></span>';
      h += '</button>';
    });
    h += '</div>';
  }

  /* recent sales */
  if (db.products.length || recent.length) {
  h += '<div class="h-sec"><span>آخر المبيعات</span><button data-act="go-reports">التقرير</button></div>';
  if (!recent.length) {
    h += '<div class="card empty">' + icon('cart') + 'ما في مبيعات بعد. ابدأ من زر «بيع سريع».</div>';
  } else {
    h += '<div class="card list">';
    recent.forEach(function (s) {
      var names = s.items.map(function (i) { return i.name; }).join('، ');
      h += '<button class="list-row" data-act="open-sale" data-id="' + s.id + '">';
      h += '<span class="thumb' + (s.pay === 'credit' ? ' amber' : '') + '">' + icon(s.pay === 'credit' ? 'credit' : 'cash') + '</span>';
      h += '<span class="grow"><span class="t">' + esc(names) + '</span><span class="s">' + arTime(s.ts) + ' · ' + (s.pay === 'credit' ? 'على الحساب' : 'نقداً') + '</span></span>';
      h += '<span class="end"><span class="amt">' + money0(s.total) + '</span></span>';
      h += '</button>';
    });
    h += '</div>';
  }
  }

  return h;
}

function homeSearchHTML() {
  var raw = (ui.hq || '').trim();
  if (!raw) return '';
  var q = normAr(raw);
  var prods = db.products.filter(function (p) { return normAr(p.name).indexOf(q) >= 0; }).slice(0, 8);
  var custs = db.customers.filter(function (c) {
    return normAr(c.name).indexOf(q) >= 0 || (c.phone && String(c.phone).replace(/\D/g, '').indexOf(raw.replace(/\D/g, '') || '\u0000') >= 0);
  }).slice(0, 6);
  if (!prods.length && !custs.length) {
    return '<div class="card empty">' + icon('search') + 'ما في صنف ولا عميل باسم «' + esc(raw) + '».</div>';
  }
  var h = '';
  if (custs.length) {
    h += '<div class="h-sec"><span>عملاء</span></div><div class="card list">';
    custs.forEach(function (c) {
      var b = balanceOf(c.id);
      h += '<button class="list-row" data-act="open-customer" data-id="' + c.id + '">';
      h += '<span class="thumb' + (b > 0 ? ' red' : '') + '">' + esc((c.name || '؟').slice(0, 1)) + '</span>';
      h += '<span class="grow"><span class="t">' + esc(c.name) + '</span><span class="s">' +
        (b > 0 ? 'عليه ' + money0(b) : 'مسدد') + '</span></span>';
      h += '<svg class="chev"><use href="#i-chev"/></svg></button>';
    });
    h += '</div>';
  }
  if (prods.length) {
    h += '<div class="h-sec"><span>أصناف</span></div><div class="card list">';
    prods.forEach(function (p) {
      var s = stockState(p);
      h += '<button class="prod-row" data-act="edit-product" data-id="' + p.id + '">';
      h += '<span class="thumb ' + (s === 'ok' ? '' : (s === 'out' ? 'red' : 'amber')) + '">' + icon(p.gas ? 'flame' : 'box') + '</span>';
      h += '<span class="info"><span class="name">' + esc(p.name) + '</span><span class="meta">' + esc(p.unit) + ' · ' + stockLabel(p) + '</span></span>';
      h += '<span class="price"><span class="p">' + num(p.sell) + '<small>' + CURRENCY + '</small></span></span>';
      h += '</button>';
    });
    h += '</div>';
  }
  return h;
}

function lastDays(n) {
  var out = [];
  for (var i = 0; i < n; i++) {
    var d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    out.push({ ts: d.getTime(), stats: dayStats(d.getTime()) });
  }
  return out;
}

function statCard(color, ic, label, value, sub) {
  return '<div class="stat ' + color + '"><span class="ic">' + icon(ic) + '</span>' +
    '<span class="lbl">' + label + '</span><span class="val">' + value + '</span>' +
    '<span class="sub">' + sub + '</span></div>';
}

/* ---------------- products ---------------- */

function viewProducts() {
  var h = '';
  h += '<div class="hello"><div><h1>الأصناف</h1><div class="date">' + db.products.length + ' صنف في الدكان</div></div></div>';
  h += '<div class="search">' + icon('search') +
    '<input id="q-products" type="search" placeholder="دوّر على صنف بالاسم" value="' + esc(ui.q) + '" data-input="q-products" autocomplete="off">' +
    (ui.q ? '<button class="clr" data-act="clear-q" aria-label="مسح">' + icon('x') + '</button>' : '') + '</div>';
  h += '<div class="seg" role="group">' + segBtn('all', 'الكل') + segBtn('low', 'ناقصة') + segBtn('out', 'نفدت') + '</div>';
  h += '<div id="products-list">' + productsListHTML() + '</div>';
  h += '<button class="btn btn-quiet btn-block print-btn" data-act="print-stock">' + icon('print') + 'طباعة قائمة الأصناف والأسعار</button>';
  h += '<button class="fab" data-act="new-product">' + icon('plus') + 'صنف جديد</button>';
  return h;
}

function segBtn(val, label) {
  return '<button data-act="filter" data-val="' + val + '" aria-pressed="' + (ui.filter === val) + '">' + label + '</button>';
}

function filteredProducts() {
  var q = normAr(ui.q);
  return db.products.filter(function (p) {
    if (ui.filter === 'low' && stockState(p) === 'ok') return false;
    if (ui.filter === 'out' && stockState(p) !== 'out') return false;
    if (q && normAr(p.name).indexOf(q) < 0) return false;
    return true;
  }).sort(function (a, b) {
    if (ui.filter === 'all') {
      var sa = stockState(a) === 'ok' ? 1 : 0, sb = stockState(b) === 'ok' ? 1 : 0;
      if (sa !== sb) return sa - sb;
    }
    return a.name.localeCompare(b.name, 'ar');
  });
}

function productsListHTML() {
  var list = filteredProducts();
  if (!list.length) {
    return '<div class="card empty">' + icon('box') + (db.products.length
      ? 'ما في صنف بهذا الاسم.<br>تقدر تضيفه من زر «صنف جديد».'
      : 'ما في أصناف بعد.<br>ابدأ بإضافة أول صنف في دكانك.') + '</div>';
  }
  var cap = ui.more.prod ? list.length : 60;
  var h = '<div class="card list">';
  list.slice(0, cap).forEach(function (p) {
    var s = stockState(p);
    h += '<button class="prod-row" data-act="edit-product" data-id="' + p.id + '">';
    h += '<span class="thumb ' + (s === 'ok' ? '' : (s === 'out' ? 'red' : 'amber')) + '">' + icon(p.gas ? 'flame' : 'box') + '</span>';
    h += '<span class="info"><span class="name">' + esc(p.name) + '</span>';
    h += '<span class="meta">' + esc(p.unit) + ' · شراء ' + num(p.buy) + '</span></span>';
    h += '<span class="price"><span class="p" data-act="quick-price" data-id="' + p.id + '">' + num(p.sell) + '<small>' + CURRENCY + '</small>' + icon('edit', 'pen') + '</span>' +
      '<span class="q"><span class="pill ' + (s === 'ok' ? 'ok' : (s === 'out' ? 'out' : 'low')) + '">' + stockLabel(p) + '</span></span></span>';
    h += '</button>';
  });
  h += '</div>';
  if (list.length > cap) {
    h += '<button class="btn btn-quiet btn-block show-more" data-act="show-more" data-list="prod">' +
      'عرض الباقي (' + num(list.length - cap) + ' صنف)</button>';
  }
  return h;
}

/* ---------------- sell ---------------- */

function viewSell() {
  var h = '';
  h += '<div class="hello"><div><h1>بيع سريع</h1><div class="date">اضغط على الصنف لتحسبه في الفاتورة</div></div></div>';
  h += '<div class="search">' + icon('search') +
    '<input id="q-sell" type="search" placeholder="دوّر على صنف" value="' + esc(ui.sellQ) + '" data-input="q-sell" autocomplete="off">' +
    (ui.sellQ ? '<button class="clr" data-act="clear-sell-q" aria-label="مسح">' + icon('x') + '</button>' : '') + '</div>';
  var cs = ui.custForSale ? customerById(ui.custForSale) : null;
  h += '<button class="cust-chip' + (cs ? ' on' : '') + '" data-act="pick-customer">' + icon('user') +
    '<span>' + (cs ? 'الفاتورة على اسم <b>' + esc(cs.name) + '</b>' : 'أضف عميل للفاتورة') + '</span>' +
    (cs ? '<i class="chip-x" data-act="clear-cust" aria-label="شيل العميل">' + icon('x') + '</i>' : '') +
    '</button>';
  h += '<div id="sell-grid">' + sellGridHTML() + '</div>';
  h += '<div id="cart-slot">' + cartBarHTML() + '</div>';
  return h;
}

function lastSoldMap() {
  if (__c.sold) return __c.sold;
  var m = {};
  db.sales.forEach(function (s) {
    (s.items || []).forEach(function (i) {
      if (!m[i.id] || s.ts > m[i.id]) m[i.id] = s.ts;
    });
  });
  __c.sold = m;
  return m;
}

function sellGridHTML() {
  var q = normAr(ui.sellQ);
  var list = db.products.filter(function (p) { return !q || normAr(p.name).indexOf(q) >= 0; });
  var sold = lastSoldMap();
  list.sort(function (a, b) {
    var sa = sold[a.id] || 0, sb = sold[b.id] || 0;
    if (sa !== sb) return sb - sa;                       /* اللي اتباع قريب أول */
    return (b.share ? 1 : 0) - (a.share ? 1 : 0) || a.name.localeCompare(b.name, 'ar');
  });
  if (!list.length) {
    return '<div class="card empty">' + icon('box') + (db.products.length
      ? 'ما في صنف بهذا الاسم.'
      : 'ما في أصناف بعد.<br>أضف أول صنف من تبويب «الأصناف».') + '</div>';
  }
  var cap = ui.more.sell ? list.length : 80;
  var h = '<div class="sell-grid">';
  list.slice(0, cap).forEach(function (p) {
    var s = stockState(p);
    var inCart = cart[p.id] ? ' in-cart' : '';
    var dis = s === 'out' ? ' disabled' : '';
    h += '<button class="sell-card' + inCart + '" data-act="add-cart" data-id="' + p.id + '"' + dis + '>';
    if (cart[p.id]) h += '<span class="cnt">' + num(cart[p.id]) + '</span>';
    h += '<span class="n">' + esc(p.name) + '</span>';
    h += '<span class="p">' + num(p.sell) + ' <small style="font-size:11px;font-weight:600">' + CURRENCY + '</small></span>';
    h += '<span class="st">' + (s === 'out' ? (p.gas ? 'خلصان' : 'نفدت') : 'باقي ' + num(p.qty) + ' ' + esc(p.unit)) + '</span>';
    h += '</button>';
  });
  h += '</div>';
  if (list.length > cap) {
    h += '<button class="btn btn-quiet btn-block show-more" data-act="show-more" data-list="sell">' +
      'عرض الباقي (' + num(list.length - cap) + ' صنف)</button>';
  }
  return h;
}

function cartLines() {
  return Object.keys(cart).filter(function (id) { return cart[id] > 0; }).map(function (id) {
    var p = productById(id);
    if (!p) return null;
    return { p: p, qty: cart[id] };
  }).filter(Boolean);
}
function cartTotals() {
  var t = { total: 0, cost: 0, profit: 0, count: 0 };
  cartLines().forEach(function (l) {
    t.total += l.p.sell * l.qty;
    t.cost += l.p.buy * l.qty;
    t.count += l.qty;
  });
  t.profit = t.total - t.cost;
  return t;
}

function cartBarHTML() {
  var lines = cartLines();
  if (!lines.length) return '';
  var t = cartTotals();
  return '<div class="cartbar">' +
    '<div class="tot"><b>' + money0(t.total) + '</b><span>' + lines.length + ' صنف · ربح ' + money0(t.profit) + '</span></div>' +
    '<button class="go" data-act="checkout">متابعة</button></div>';
}
/* ---------------- debts ---------------- */

function viewDebts() {
  var total = totalDebts();
  var debtors = db.customers.filter(function (c) { return balanceOf(c.id) > 0; })
    .sort(function (a, b) { return balanceOf(b.id) - balanceOf(a.id); });
  var others = db.customers.filter(function (c) { return balanceOf(c.id) <= 0; });
  var orders = db.orders.slice().sort(function (a, b) {
    if ((a.status === 'delivered') !== (b.status === 'delivered')) return a.status === 'delivered' ? 1 : -1;
    return b.ts - a.ts;
  });

  var h = '';
  h += '<div class="hello"><div><h1>الديون</h1><div class="date">دفتر العملاء والطلبات</div></div></div>';

  h += '<div class="balance-card"><div class="lbl">إجمالي اللي عند الناس</div>' +
    '<div class="big">' + money0(total) + '</div>' +
    '<div class="sub">' + debtors.length + ' عميل عليه دين · ' + pendingOrders().length + ' طلب معلّق</div></div>';

  h += '<div class="row-2" style="margin-top:10px">' +
    '<button class="btn btn-sm btn-quiet" data-act="print-debts">' + icon('print') + 'كشف الديون</button>' +
    '<button class="btn btn-sm btn-quiet" data-act="new-customer">' + icon('plus') + 'عميل جديد</button>' +
    '</div>';

  h += '<div class="seg" style="margin-top:14px">' +
    '<button data-act="debt-tab" data-val="debts" aria-pressed="' + (ui.debtTab === 'debts') + '">العملاء</button>' +
    '<button data-act="debt-tab" data-val="orders" aria-pressed="' + (ui.debtTab === 'orders') + '">الطلبات' + (pendingOrders().length ? ' (' + pendingOrders().length + ')' : '') + '</button>' +
    '</div>';

  if (ui.debtTab === 'orders') {
    if (!orders.length) {
      h += '<div class="card empty">' + icon('flame') + 'ما في طلبات. سجّل طلب الغاز من زر «طلب جديد».</div>';
    } else {
      h += '<div class="card list">';
      orders.forEach(function (o) {
        var p = productById(o.productId);
        var done = o.status === 'delivered';
        h += '<button class="list-row" data-act="open-order" data-id="' + o.id + '">';
        h += '<span class="thumb ' + (done ? '' : 'amber') + '">' + icon('flame') + '</span>';
        h += '<span class="grow"><span class="t">' + num(o.qty) + ' × ' + esc(p ? p.name : 'صنف') + '</span>';
        h += '<span class="s">' + esc(o.customerName || 'عميل') + ' · ' + arDateShort(o.ts) + ' ' + arTime(o.ts) + '</span></span>';
        h += '<span class="end"><span class="pill ' + (done ? 'ok' : 'low') + '">' + (done ? 'تم التسليم' : 'لم يُسلَّم') + '</span></span>';
        h += '</button>';
      });
      h += '</div>';
    }
    h += '<button class="fab" data-act="new-order">' + icon('plus') + 'طلب جديد</button>';
    return h;
  }

  h += '<div class="search">' + icon('search') +
    '<input type="search" placeholder="دوّر على عميل" value="' + esc(ui.debtQ) + '" data-input="q-debts" autocomplete="off">' +
    (ui.debtQ ? '<button class="clr" data-act="clear-debt-q" aria-label="مسح">' + icon('x') + '</button>' : '') + '</div>';

  h += '<div id="debts-list">' + debtsListHTML() + '</div>';
  h += '<button class="fab" data-act="new-customer">' + icon('plus') + 'عميل جديد</button>';
  return h;
}

function debtsListHTML() {
  var q = normAr(ui.debtQ);
  var shown = db.customers.filter(function (c) { return !q || normAr(c.name).indexOf(q) >= 0; })
    .sort(function (a, b) { return balanceOf(b.id) - balanceOf(a.id); });
  if (!shown.length) {
    return '<div class="card empty">' + icon('user') + 'ما في عميل بهذا الاسم.<br>تقدر تضيفه من زر «عميل جديد».</div>';
  }
  var cap = ui.more.debts ? shown.length : 60;
  var h = '<div class="card list">';
  shown.slice(0, cap).forEach(function (c) {
    var b = balanceOf(c.id);
    var last = lastEntryMap()[c.id];
    h += '<div class="list-row row-actions' + (window.__flashCust === c.id ? ' flash' : '') + '">';
    h += '<button class="row-main" data-act="open-customer" data-id="' + c.id + '">';
    h += '<span class="thumb' + (b > 0 ? ' red' : '') + '">' + esc((c.name || '؟').slice(0, 1)) + '</span>';
    h += '<span class="grow"><span class="t">' + esc(c.name) + '</span><span class="s">' +
      (last ? 'آخر حركة ' + arDateShort(last.ts) : 'ما في حركات') + '</span></span>';
    h += '<span class="end"><span class="amt ' + (b > 0 ? 'red' : 'green') + '">' + (b > 0 ? money0(b) : 'مسدد') + '</span></span>';
    h += '</button>';
    if (b > 0) h += '<button class="row-pay" data-act="pay-debt" data-id="' + c.id + '">سدد</button>';
    h += '</div>';
  });
  h += '</div>';
  if (shown.length > cap) {
    h += '<button class="btn btn-quiet btn-block show-more" data-act="show-more" data-list="debts">' +
      'عرض الباقي (' + num(shown.length - cap) + ' عميل)</button>';
  }
  return h;
}

/* ---------------- customer ---------------- */

function viewCustomer(id) {
  var c = customerById(id);
  if (!c) return '<div class="card empty">ما لقينا هذا العميل.</div>';
  var bal = balanceOf(c.id);
  var list = db.entries.filter(function (e) { return e.customerId === c.id; })
    .sort(function (a, b) { return a.ts - b.ts; });
  var run = 0;
  var rows = list.map(function (e) {
    run += (e.type === 'payment' ? -e.amount : e.amount);
    return { e: e, bal: run };
  }).reverse();
  var orders = db.orders.filter(function (o) { return o.customerId === c.id; })
    .sort(function (a, b) { return b.ts - a.ts; });

  var h = '';
  h += '<div class="cust-head">';
  h += '<button class="back-btn" data-act="back" aria-label="رجوع">' + icon('back') + '</button>';
  h += '<div style="flex:1;min-width:0"><h1>' + esc(c.name) + '</h1><div class="s">' +
    (c.phone ? '<span class="ltr">' + esc(c.phone) + '</span>' : 'بدون رقم') + '</div></div>';
  if (c.phone) h += '<a class="back-btn" href="tel:' + esc(c.phone) + '" aria-label="اتصال">' + icon('phone') + '</a>';
  h += '</div>';

  h += '<div class="balance-card"><div class="lbl">' + (bal > 0 ? 'عليه' : (bal < 0 ? 'له عندنا' : 'الحساب')) + '</div>' +
    '<div class="big' + (bal > 0 ? ' red' : '') + '">' + money0(Math.abs(bal)) + '</div>' +
    '<div class="sub">' + (bal > 0 ? 'دين مستحق' : (bal < 0 ? 'دفع زيادة' : 'مسدد بالكامل')) + '</div></div>';

  if (bal > 0) {
    h += '<button class="btn btn-primary btn-block" style="margin-top:12px" data-act="pay-debt" data-id="' + c.id + '">' +
      icon('cash') + 'سجّل سداد (كامل أو جزء) ' + money0(bal) + '</button>';
  }
  h += '<div class="row-3" style="margin-top:10px">';
  h += '<button class="btn btn-sm btn-quiet" data-act="add-charge" data-id="' + c.id + '">' + icon('plus') + 'دين</button>';
  h += '<button class="btn btn-sm btn-quiet" data-act="pay-debt" data-id="' + c.id + '">' + icon('cash') + 'سداد</button>';
  h += '<button class="btn btn-sm btn-quiet" data-act="print-statement" data-id="' + c.id + '">' + icon('print') + 'كشف</button>';
  h += '</div>';
  if (c.phone) {
    h += '<button class="btn btn-quiet btn-block" style="margin-top:10px" data-act="wa-price-cust" data-id="' + c.id + '">' +
      icon('wa') + 'أرسل قائمة الأسعار على واتساب</button>';
  }

  if (orders.length) {
    h += '<div class="h-sec"><span>طلباته</span></div><div class="card list">';
    orders.forEach(function (o) {
      var p = productById(o.productId);
      var done = o.status === 'delivered';
      h += '<button class="list-row" data-act="open-order" data-id="' + o.id + '">';
      h += '<span class="thumb ' + (done ? '' : 'amber') + '">' + icon('flame') + '</span>';
      h += '<span class="grow"><span class="t">' + num(o.qty) + ' × ' + esc(p ? p.name : 'صنف') + '</span><span class="s">' +
        arDateShort(o.ts) + ' ' + arTime(o.ts) + (o.note ? ' · ' + esc(o.note) : '') + '</span></span>';
      h += '<span class="end"><span class="pill ' + (done ? 'ok' : 'low') + '">' + (done ? 'تم التسليم' : 'لم يُسلَّم') + '</span></span>';
      h += '</button>';
    });
    h += '</div>';
  }

  h += '<div class="h-sec"><span>كشف الحساب</span></div>';
  if (!rows.length) {
    h += '<div class="card empty">' + icon('book') + 'ما في حركات على هذا الحساب.</div>';
  } else {
    h += '<div class="card list">';
    rows.forEach(function (r) {
      var e = r.e, isPay = e.type === 'payment';
      h += '<div class="entry' + (isPay ? ' pay' : '') + '">';
      h += '<span class="dot"></span>';
      h += '<span class="b"><span class="t">' + (isPay ? 'سداد' : 'دين') + (e.note ? ' · ' + esc(e.note) : '') + '</span>' +
        '<span class="s">' + arDateShort(e.ts) + ' · ' + arTime(e.ts) + '</span></span>';
      h += '<span class="e"><span class="a ' + (isPay ? 'green' : 'red') + '">' + money0(e.amount) + '</span>' +
        '<span class="bal">الرصيد ' + money0(r.bal) + '</span></span>';
      h += '</div>';
    });
    h += '</div>';
  }

  h += '<button class="btn btn-primary btn-block" style="margin-top:16px" data-act="add-charge" data-id="' + c.id + '">' + icon('plus') + 'إضافة دين جديد</button>';
  return h;
}

/* ---------------- reports ---------------- */

function viewReports() {
  var st = dayStats(Date.now());
  var top = topSellers(Date.now(), 5);
  var maxTop = top.length ? top[0].total : 1;
  var debts = totalDebts();
  var low = lowStock();
  var pend = pendingOrders();

  var h = '';
  h += '<div class="hello"><div><h1>التقارير</h1><div class="date">' + arDate(Date.now()) + '</div></div></div>';

  h += '<div class="card rcard">';
  h += '<h3>تقرير اليوم</h3>';
  h += '<div class="kv"><span>المبيعات</span><b>' + money0(st.total) + '</b></div>';
  h += '<div class="kv"><span>الربح</span><b style="color:var(--green)">' + money0(st.profit) + '</b></div>';
  h += '<div class="kv"><span>عدد الفواتير</span><b>' + st.count + '</b></div>';
  h += '<div class="kv"><span>نقداً</span><b>' + money0(st.cash) + '</b></div>';
  h += '<div class="kv"><span>على الحساب</span><b style="color:var(--red)">' + money0(st.credit) + '</b></div>';
  if (st.count) h += '<div class="kv"><span>متوسط الفاتورة</span><b>' + money0(st.total / st.count) + '</b></div>';
  h += '</div>';

  var days = lastDays(7);
  var dayMax = 1;
  days.forEach(function (d) { if (d.stats.total > dayMax) dayMax = d.stats.total; });
  h += '<div class="h-sec"><span>آخر 7 أيام</span></div>';
  h += '<div class="card list">';
  days.forEach(function (d, i) {
    var s2 = d.stats;
    var w = Math.max(3, Math.round((s2.total / dayMax) * 100));
    h += '<button class="list-row day-row" data-act="open-day" data-ts="' + d.ts + '">';
    h += '<span class="grow"><span class="t">' + (i === 0 ? 'اليوم' : arDay(d.ts) + ' · ' + arDateShort(d.ts)) + '</span>';
    h += '<span class="s">' + num(s2.count) + ' فاتورة · ربح ' + money0(s2.profit) + '</span>';
    h += '<span class="day-bar"><span class="bar-fill" style="width:' + w + '%"></span></span></span>';
    h += '<span class="end"><span class="amt">' + money0(s2.total) + '</span></span>';
    h += '</button>';
  });
  h += '</div>';

  h += '<div class="h-sec"><span>الأكثر بيعاً اليوم</span></div>';
  if (!top.length) {
    h += '<div class="card empty">' + icon('chart') + 'ما في مبيعات اليوم بعد.</div>';
  } else {
    h += '<div class="card rcard"><div class="bars">';
    top.forEach(function (t) {
      var w = Math.max(4, Math.round((t.total / maxTop) * 100));
      h += '<div class="bar-row"><div class="top"><span>' + esc(t.name) + ' <span class="muted" style="font-size:12.5px">' + num(t.qty) + ' ' + esc(t.unit) + '</span></span><b>' + money0(t.total) + '</b></div>' +
        '<div class="bar-track"><div class="bar-fill" style="width:' + w + '%"></div></div></div>';
    });
    h += '</div></div>';
  }

  h += '<div class="h-sec"><span>الوضع العام</span></div>';
  h += '<div class="card rcard">';
  h += '<div class="kv"><span>ديون عند الناس</span><b style="color:var(--red)">' + money0(debts) + '</b></div>';
  h += '<div class="kv"><span>طلبات معلّقة</span><b>' + pend.length + '</b></div>';
  h += '<div class="kv"><span>أصناف ناقصة</span><b style="color:var(--amber)">' + low.length + '</b></div>';
  h += '<div class="kv"><span>قيمة البضاعة (بسعر الشراء)</span><b>' + money0(db.products.reduce(function (s, p) { return s + p.qty * p.buy; }, 0)) + '</b></div>';
  h += '</div>';

  h += '<div class="row-2" style="margin-top:14px">';
  h += '<button class="btn btn-quiet" data-act="print-report">' + icon('print') + 'طباعة التقرير</button>';
  h += '<button class="btn btn-quiet" data-act="price-list">' + icon('wa') + 'قائمة الأسعار</button>';
  h += '</div>';

  h += '<div class="h-sec"><span>النسخ الاحتياطي</span></div>';
  h += '<div class="card list settings-list">';
  h += '<button class="list-row" data-act="export"><span class="thumb">' + icon('download') + '</span><span class="grow"><span class="t">تصدير نسخة احتياطية</span><span class="s">ملف تحفظه في الواتساب أو الإيميل</span></span><svg class="chev"><use href="#i-chev"/></svg></button>';
  h += '<button class="list-row" data-act="import"><span class="thumb amber">' + icon('upload') + '</span><span class="grow"><span class="t">استعادة من ملف</span><span class="s">يرجّع كل البيانات من نسخة سابقة</span></span><svg class="chev"><use href="#i-chev"/></svg></button>';
  h += '<button class="list-row" data-act="settings"><span class="thumb">' + icon('gear') + '</span><span class="grow"><span class="t">إعدادات الدكان</span><span class="s">اسم الدكان والهاتف للفاتورة</span></span><svg class="chev"><use href="#i-chev"/></svg></button>';
  h += '</div>';

  h += '<div class="foot">كل البيانات محفوظة على هذا الجهاز فقط.</div>';
  return h;
}
/* ---------------- sheets ---------------- */

var sheetRoot = null;
var sheetHist = 0;    /* عدد خطوات التاريخ المحجوزة للنوافذ المفتوحة */
var sheetStack = [];  /* النوافذ اللي تحت النافذة العليا */

function sheetIsOpen() {
  sheetRoot = sheetRoot || document.getElementById('sheet-root');
  return !!(sheetRoot && sheetRoot.classList.contains('open'));
}

/* صورة من النافذة الحالية بقيم الحقول زي ما هي، عشان الرجوع يرجّعها كما كانت */
function sheetSnapshot() {
  var el = sheetRoot.querySelector('.sheet');
  if (!el) return null;
  var clone = el.cloneNode(true);
  var grip = clone.querySelector('.sheet-grip');
  if (grip) grip.parentNode.removeChild(grip);
  var src = el.querySelectorAll('input,select,textarea');
  var dst = clone.querySelectorAll('input,select,textarea');
  for (var i = 0; i < src.length && i < dst.length; i++) {
    var a = src[i], b = dst[i];
    if (a.tagName === 'SELECT') {
      for (var k = 0; k < b.options.length; k++) b.options[k].selected = a.options[k] ? a.options[k].selected : false;
    } else if (a.tagName === 'TEXTAREA') {
      b.textContent = a.value;
    } else {
      b.setAttribute('value', a.value);
      if (a.checked) b.setAttribute('checked', 'checked'); else b.removeAttribute('checked');
    }
  }
  return clone.innerHTML;
}

function mountSheet(inner) {
  sheetRoot.innerHTML = '<div class="backdrop" data-act="close-sheet"></div>' +
    '<div class="sheet" role="dialog" aria-modal="true">' +
    '<div class="sheet-grip"></div>' + inner + '</div>';
  sheetRoot.classList.add('open');
  document.body.style.overflow = 'hidden';
  var f = sheetRoot.querySelector('input:not([type=hidden]),select');
  if (f && f.dataset.focus !== 'no') setTimeout(function () { try { f.focus(); } catch (e) {} }, 60);
}

/* opts.window = نافذة جديدة فوق اللي مفتوحة (الرجوع يقفلها هي بس ويرجّع اللي تحتها) */
function openSheet(inner, opts) {
  if (histConsume) { histDefer = { html: inner, opts: opts }; return; }
  sheetRoot = sheetRoot || document.getElementById('sheet-root');
  var wasOpen = sheetIsOpen();
  if (wasOpen && opts && opts.window) sheetStack.push(sheetSnapshot());
  else if (!wasOpen) sheetStack = [];
  mountSheet(inner);
  if (!wasOpen || (opts && opts.window)) {
    try { history.pushState({ dukkani: 'sheet' }, ''); sheetHist++; } catch (e) {}
  }
}

function closeSheetDom() {
  sheetRoot = sheetRoot || document.getElementById('sheet-root');
  sheetRoot.classList.remove('open');
  sheetRoot.innerHTML = '';
  document.body.style.overflow = '';
  sheetStack = [];
}

/* إغلاق كل النوافذ (بعد الحفظ أو الإلغاء) */
function closeSheet() {
  if (!sheetIsOpen()) { sheetHist = 0; sheetStack = []; return; }
  var n = sheetHist;
  sheetHist = 0;
  closeSheetDom();
  if (n) {
    histConsume += n;
    try { history.go(-n); armHistTimer(); } catch (e) { histConsume = 0; }
  }
}

/* الرجوع: يقفل النافذة العليا بس ويرجّع اللي تحتها */
function popSheet() {
  if (sheetStack.length) {
    var html = sheetStack.pop();
    sheetHist = Math.max(0, sheetHist - 1);
    mountSheet(html);
    return;
  }
  sheetHist = 0;
  closeSheetDom();
}

function sheetHead(title) {
  return '<div class="sheet-head"><h2>' + title + '</h2>' +
    '<button class="icon-btn" data-act="close-sheet" aria-label="إغلاق">' + icon('x') + '</button></div>';
}

/* ---- product form ---- */

function productFormSheet(id) {
  var p = id ? productById(id) : null;
  var isNew = !p;
  p = p || { name: '', unit: 'حبة', buy: '', sell: '', qty: '', min: db.settings.lowStockDefault || 5 };
  var h = sheetHead(isNew ? 'صنف جديد' : 'تعديل الصنف');
  h += '<div class="sheet-body">';
  h += '<div class="field" id="f-name"><label for="i-name">اسم الصنف</label>' +
    '<input id="i-name" value="' + esc(p.name) + '" placeholder="مثال: سكر" autocomplete="off">' +
    '<span class="err">اكتب اسم الصنف</span></div>';
  h += '<div class="field-row">';
  h += '<div class="field"><label for="i-unit">الوحدة</label><select id="i-unit">' +
    UNITS.map(function (u) { return '<option value="' + u + '"' + (p.unit === u ? ' selected' : '') + '>' + u + '</option>'; }).join('') +
    '</select></div>';
  h += '<div class="field" id="f-qty"><label for="i-qty">الكمية المتوفرة</label>' +
    '<input id="i-qty" type="number" inputmode="decimal" min="0" step="any" value="' + esc(p.qty) + '">' +
    '<span class="err">كمية غير صحيحة</span></div>';
  h += '</div>';
  h += '<div class="field-row">';
  h += '<div class="field" id="f-buy"><label for="i-buy">سعر الشراء</label>' +
    '<input id="i-buy" type="number" inputmode="decimal" min="0" step="any" value="' + esc(p.buy) + '" placeholder="0">' +
    '<span class="err">سعر غير صحيح</span></div>';
  h += '<div class="field" id="f-sell"><label for="i-sell">سعر البيع</label>' +
    '<input id="i-sell" type="number" inputmode="decimal" min="0" step="any" value="' + esc(p.sell) + '" placeholder="0">' +
    '<span class="err">سعر غير صحيح</span></div>';
  h += '</div>';
  h += '<div class="field" id="f-min"><label for="i-min">تنبيه لما الكمية توصل</label>' +
    '<input id="i-min" type="number" inputmode="decimal" min="0" step="any" value="' + esc(p.min) + '">' +
    '<span class="hint">لما تبقى الكمية أقل أو تساوي هذا الرقم، الصنف يظهر في «ناقص».</span>' +
    '<span class="err">رقم غير صحيح</span></div>';
  if (!isNew) {
    h += '<label class="check-line"><input type="checkbox" id="i-share"' + (p.share ? ' checked' : '') + '>' +
      '<span>يظهر في قائمة أسعار الواتساب</span></label>';
  }
  h += '<div class="sheet-actions">';
  h += '<button class="btn btn-primary btn-block" data-act="save-product" data-id="' + (id || '') + '">' + icon('check') + 'حفظ</button>';
  if (isNew) h += '<button class="btn btn-quiet btn-block" data-act="save-product" data-id="" data-again="1">' + icon('plus') + 'حفظ وأضف صنف ثاني</button>';
  if (!isNew) h += '<button class="btn btn-block" style="color:var(--red)" data-act="delete-product" data-id="' + id + '">' + icon('trash') + 'حذف الصنف</button>';
  h += '</div></div>';
  openSheet(h, { window: true });
}

/* ---- gas price ---- */

function gasPriceSheet() {
  var g = gasProduct();
  if (!g) { toast('ما في صنف غاز. أضفه من الأصناف.', 'err'); return; }
  var h = sheetHead('سعر أسطوانة الغاز');
  h += '<div class="sheet-body">';
  h += '<div class="field" id="f-gprice"><label for="i-gprice">سعر البيع للأسطوانة</label>' +
    '<input id="i-gprice" type="number" inputmode="decimal" min="0" step="any" value="' + esc(g.sell) + '">' +
    '<span class="hint">سعر الشراء الحالي: ' + money0(g.buy) + ' · الربح في الأسطوانة: ' + money0(g.sell - g.buy) + '</span>' +
    '<span class="err">اكتب سعر صحيح</span></div>';
  h += '<div class="row-3">';
  h += '<button class="btn btn-sm btn-quiet" data-act="gas-price-step" data-val="500">+500</button>';
  h += '<button class="btn btn-sm btn-quiet" data-act="gas-price-step" data-val="1000">+1,000</button>';
  h += '<button class="btn btn-sm btn-quiet" data-act="gas-price-step" data-val="-500">-500</button>';
  h += '</div>';
  h += '<button class="btn btn-primary btn-block" data-act="save-gas-price">' + icon('check') + 'حفظ السعر</button>';
  h += '<p class="muted" style="font-size:13px;text-align:center">بعد الحفظ، قائمة الواتساب تطلع بالسعر الجديد على طول.</p>';
  h += '</div>';
  openSheet(h);
}

/* ---- checkout ---- */

function checkoutSheet() {
  var lines = cartLines();
  if (!lines.length) { toast('الفاتورة فاضية. اختر صنف أول.', 'err'); return; }
  var t = cartTotals();
  var cs = ui.custForSale ? customerById(ui.custForSale) : null;
  var h = sheetHead('إتمام البيع');
  h += '<div class="sheet-body">';
  lines.forEach(function (l) {
    h += '<div class="citem"><div class="info"><div class="n">' + esc(l.p.name) + '</div>' +
      '<div class="s">' + num(l.p.sell) + ' × ' + num(l.qty) + ' = ' + money0(l.p.sell * l.qty) + '</div></div>' +
      '<div class="stepper">' +
      '<button data-act="cart-inc" data-id="' + l.p.id + '" aria-label="زيد">' + icon('plus') + '</button>' +
      '<span class="q">' + num(l.qty) + '<small>' + esc(l.p.unit) + '</small></span>' +
      '<button data-act="cart-dec" data-id="' + l.p.id + '" aria-label="أنقص">' + icon('minus') + '</button>' +
      '</div></div>';
  });
  h += '<div class="payseg">' +
    '<button data-act="pay-type" data-val="cash" aria-pressed="' + (ui.pay === 'cash') + '">' + icon('cash') + 'نقداً</button>' +
    '<button data-act="pay-type" data-val="credit" aria-pressed="' + (ui.pay === 'credit') + '">' + icon('credit') + 'على الحساب</button>' +
    '</div>';
  if (ui.pay === 'credit') {
    var pre = ui.creditCustomer || ui.custForSale || '';
    h += '<div class="field"><label for="i-cust">العميل</label><select id="i-cust">' +
      '<option value="">— اختر عميل —</option>' +
      db.customers.map(function (c) {
        return '<option value="' + c.id + '"' + (pre === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>';
      }).join('') +
      '<option value="__new"' + (pre === '__new' ? ' selected' : '') + '>+ عميل جديد</option>' +
      '</select></div>';
    if (pre === '__new') {
      h += '<div class="field" id="f-newcust"><label for="i-newcust">اسم العميل الجديد</label>' +
        '<input id="i-newcust" placeholder="اسم العميل" autocomplete="off"><span class="err">اكتب اسم العميل</span></div>';
    }
  } else {
    h += '<div class="cust-line"><span>' + (cs ? 'العميل: <b>' + esc(cs.name) + '</b>' : 'العميل: <span class="muted">بدون اسم</span>') + '</span>' +
      '<button class="mini" data-act="pick-customer">' + (cs ? 'تغيير' : 'أضف عميل') + '</button></div>';
  }
  h += '<div class="calc-line"><span>الإجمالي</span><b>' + money0(t.total) + '</b></div>';
  h += '<div class="calc-line ' + (t.profit >= 0 ? 'profit' : 'loss') + '"><span>الربح في الفاتورة</span><b>' + money0(t.profit) + '</b></div>';
  if (ui.pay === 'cash') {
    h += '<div class="field"><label for="i-paid">المدفوع من الزبون</label>' +
      '<input id="i-paid" type="text" inputmode="none" readonly value="' + esc(ui.paid) + '" placeholder="' + num(Math.round(t.total)) + '">' +
      '<span class="hint">لو خليتها فاضية، بنحسبها بالمبلغ بالضبط.</span></div>';
    h += '<div class="calc-line change" id="paid-change">' + paidChangeHTML(t.total) + '</div>';
    h += '<div class="pay-chips">' +
      '<button data-act="paid-exact">بالضبط ' + num(Math.round(t.total)) + '</button>' +
      '<button data-act="paid-add" data-val="1000">+1,000</button>' +
      '<button data-act="paid-add" data-val="5000">+5,000</button>' +
      '<button data-act="paid-clear">مسح</button>' +
      '</div>';
    h += keypadHTML('i-paid', '');
  }
  h += '</div>';
  h += '<div class="sheet-actions">' +
    '<button class="btn btn-primary btn-block" data-act="confirm-sale">' + icon('check') + 'تسجيل البيع</button></div>';
  openSheet(h);
}

/* لوحة أرقام كبيرة: للكتابة بالإصبع على شاشة صغيرة بدون كيبورد الجهاز */
function keypadHTML(target, owner) {
  var keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', '\u232B'];
  var h = '<div class="keypad" role="group" aria-label="لوحة الأرقام">';
  keys.forEach(function (k) {
    h += '<button class="key' + (k === '\u232B' ? ' key-del' : '') + '" data-act="key" data-target="' + target +
      '" data-id="' + (owner || '') + '" data-val="' + k + '">' + k + '</button>';
  });
  return h + '</div>';
}

function paidChangeHTML(total) {
  var paid = parseNum(ui.paid);
  if (isNaN(paid)) paid = total;
  var diff = Math.round((paid - total) * 100) / 100;
  if (diff < 0) return '<span>الباقي عليه</span><b style="color:var(--red)">' + money0(-diff) + '</b>';
  return '<span>الباقي للزبون</span><b style="color:var(--ok)">' + money0(diff) + '</b>';
}

/* ---- اختيار عميل الفاتورة ---- */
function customerPickerSheet() {
  var h = sheetHead('عميل الفاتورة');
  h += '<div class="sheet-body">';
  h += '<div class="field"><label for="i-nc">عميل جديد بسرعة</label>' +
    '<input id="i-nc" placeholder="اسم العميل" autocomplete="off"></div>';
  h += '<button class="btn btn-quiet btn-block" data-act="quick-add-cust">' + icon('plus') + 'أضف واختار للفاتورة</button>';
  h += '<div class="search">' + icon('search') +
    '<input id="q-pickcust" type="search" placeholder="دوّر بين العملاء" data-input="q-pickcust" autocomplete="off"></div>';
  h += '<div id="pickcust-list">' + pickCustListHTML('') + '</div>';
  if (ui.custForSale) {
    h += '<button class="btn btn-block" style="color:var(--red)" data-act="clear-cust">' + icon('x') + 'شيل العميل من الفاتورة</button>';
  }
  h += '</div>';
  openSheet(h, { window: true });
}

function pickCustListHTML(raw) {
  var q = normAr(raw);
  var list = db.customers.filter(function (c) { return !q || normAr(c.name).indexOf(q) >= 0; }).slice(0, 40);
  if (!list.length) return '<div class="card empty">' + icon('user') + 'ما في عميل بهذا الاسم.</div>';
  var h = '<div class="card list">';
  list.forEach(function (c) {
    var b = balanceOf(c.id);
    var on = ui.custForSale === c.id;
    h += '<button class="list-row" data-act="choose-cust" data-id="' + c.id + '">';
    h += '<span class="thumb' + (on ? ' ok' : (b > 0 ? ' red' : '')) + '">' + esc((c.name || '؟').slice(0, 1)) + '</span>';
    h += '<span class="grow"><span class="t">' + esc(c.name) + '</span><span class="s">' +
      (b > 0 ? 'عليه ' + money0(b) : 'مسدد') + (on ? ' · مختار' : '') + '</span></span>';
    h += '<svg class="chev"><use href="#i-chev"/></svg></button>';
  });
  h += '</div>';
  return h;
}

/* ---- سداد كامل أو جزء من الدين ---- */
function paymentSheet(customerId) {
  var c = customerById(customerId);
  if (!c) return;
  var bal = balanceOf(c.id);
  var h = sheetHead('سداد — ' + esc(c.name));
  h += '<div class="sheet-body">';
  h += '<div class="balance-mini"><span>عليه الآن</span><b>' + money0(bal > 0 ? bal : 0) + '</b></div>';
  h += '<div class="field" id="f-amount"><label for="i-amount">المبلغ المدفوع</label>' +
    '<input id="i-amount" type="text" inputmode="none" readonly value="' + esc(ui.payAmt) + '" placeholder="0">' +
    '<span class="err">اكتب مبلغ صحيح</span></div>';
  h += '<div class="pay-chips">' +
    '<button data-act="pay-half" data-id="' + c.id + '">النص ' + num(Math.round((bal > 0 ? bal : 0) / 2)) + '</button>' +
    '<button data-act="pay-all" data-id="' + c.id + '">الكل ' + num(Math.round(bal > 0 ? bal : 0)) + '</button>' +
    '<button data-act="pay-clear" data-id="' + c.id + '">مسح</button>' +
    '</div>';
  h += keypadHTML('i-amount', c.id);
  h += '<div class="calc-line" id="pay-left">' + payLeftHTML(bal) + '</div>';
  h += '</div>';
  h += '<div class="sheet-actions">' +
    '<button class="btn btn-primary btn-block" data-act="save-payment" data-id="' + c.id + '">' + icon('check') + 'سجّل السداد</button>' +
    '<button class="btn btn-block" data-act="close-sheet">إلغاء</button></div>';
  openSheet(h, { window: true });
}

function payLeftHTML(bal) {
  var amt = parseNum(ui.payAmt);
  if (isNaN(amt) || amt <= 0) return '<span>الباقي بعد السداد</span><b>' + money0(bal > 0 ? bal : 0) + '</b>';
  var left = Math.round((bal - amt) * 100) / 100;
  if (left > 0) return '<span>الباقي عليه بعد السداد</span><b style="color:var(--red)">' + money0(left) + '</b>';
  if (left < 0) return '<span>دفع زيادة عن الحساب</span><b style="color:var(--ok)">' + money0(-left) + '</b>';
  return '<span>الحساب يتصفّى</span><b style="color:var(--ok)">' + money0(0) + '</b>';
}

/* ---- تعديل سعر سريع من قائمة الأصناف ---- */
function quickPriceSheet(id) {
  var p = productById(id);
  if (!p) return;
  if (!ui.qprice || ui.qprice.id !== id) ui.qprice = { id: id, v: String(p.sell), fresh: true };
  var h = sheetHead('سعر ' + esc(p.name));
  h += '<div class="sheet-body">';
  h += '<div class="field"><label for="i-qprice">سعر البيع (' + CURRENCY + ')</label>' +
    '<input id="i-qprice" type="text" inputmode="none" readonly value="' + esc(ui.qprice.v) + '">' +
    '<span class="hint">سعر الشراء ' + num(p.buy) + ' · الربح في الوحدة <b id="qp-profit">' + qpProfitHTML(id) + '</b></span></div>';
  h += '<div class="pay-chips">' +
    '<button data-act="qprice-add" data-id="' + id + '" data-val="500">+500</button>' +
    '<button data-act="qprice-add" data-id="' + id + '" data-val="1000">+1,000</button>' +
    '<button data-act="qprice-add" data-id="' + id + '" data-val="-500">-500</button>' +
    '<button data-act="qprice-clear" data-id="' + id + '">مسح</button>' +
    '</div>';
  h += keypadHTML('i-qprice', id);
  h += '</div>';
  h += '<div class="sheet-actions">' +
    '<button class="btn btn-primary btn-block" data-act="save-qprice" data-id="' + id + '">' + icon('check') + 'حفظ السعر</button>' +
    '<button class="btn btn-quiet btn-block" data-act="edit-product" data-id="' + id + '">تعديل الصنف كامل</button></div>';
  openSheet(h);
}

function qpProfitHTML(id) {
  var p = productById(id);
  if (!p) return '';
  var v = parseNum(ui.qprice ? ui.qprice.v : '');
  if (isNaN(v)) v = p.sell;
  var d = Math.round((v - p.buy) * 100) / 100;
  if (d < 0) return '<span style="color:var(--red)">خسارة ' + money0(-d) + '</span>';
  return '<span style="color:var(--ok)">ربح ' + money0(d) + '</span>';
}

/* ---- تقرير يوم معيّن ---- */
function daySheet(ts) {
  var st = dayStats(ts);
  var top = topSellers(ts, 6);
  var h = sheetHead(arDay(ts) + ' · ' + arDateShort(ts));
  h += '<div class="sheet-body">';
  h += '<div class="card rcard">';
  h += '<div class="kv"><span>المبيعات</span><b>' + money0(st.total) + '</b></div>';
  h += '<div class="kv"><span>الربح</span><b style="color:var(--ok)">' + money0(st.profit) + '</b></div>';
  h += '<div class="kv"><span>عدد الفواتير</span><b>' + num(st.count) + '</b></div>';
  h += '<div class="kv"><span>نقداً</span><b>' + money0(st.cash) + '</b></div>';
  h += '<div class="kv"><span>على الحساب</span><b style="color:var(--red)">' + money0(st.credit) + '</b></div>';
  if (st.count) h += '<div class="kv"><span>متوسط الفاتورة</span><b>' + money0(st.total / st.count) + '</b></div>';
  h += '</div>';
  if (top.length) {
    h += '<div class="card rcard"><div class="bars">';
    var mx = top[0].total || 1;
    top.forEach(function (t) {
      var w = Math.max(4, Math.round((t.total / mx) * 100));
      h += '<div class="bar-row"><div class="top"><span>' + esc(t.name) + ' <span class="muted" style="font-size:12px">' + num(t.qty) + ' ' + esc(t.unit) + '</span></span><b>' + money0(t.total) + '</b></div>' +
        '<div class="bar-track"><div class="bar-fill" style="width:' + w + '%"></div></div></div>';
    });
    h += '</div></div>';
  } else {
    h += '<div class="card empty">' + icon('chart') + 'ما في مبيعات في هذا اليوم.</div>';
  }
  h += '</div>';
  h += '<div class="sheet-actions">' +
    '<button class="btn btn-primary btn-block" data-act="print-day" data-ts="' + ts + '">' + icon('print') + 'طباعة تقرير اليوم</button>' +
    '<button class="btn btn-block" data-act="close-sheet">إغلاق</button></div>';
  openSheet(h);
}

/* ---- receipt ---- */

function receiptSheet(saleId) {
  var s = db.sales.filter(function (x) { return x.id === saleId; })[0];
  if (!s) return;
  var cust = s.customerId ? customerById(s.customerId) : null;
  var h = sheetHead('تم تسجيل البيع');
  h += '<div class="sheet-body">';
  h += '<div class="calc-line"><span>الإجمالي</span><b>' + money0(s.total) + '</b></div>';
  h += '<div class="calc-line profit"><span>الربح</span><b>' + money0(s.profit) + '</b></div>';
  h += '<div class="calc-line"><span>الدفع</span><b style="font-size:15px">' + (s.pay === 'credit' ? 'على الحساب' + (cust ? ' — ' + esc(cust.name) : '') : 'نقداً') + '</b></div>';
  if (s.pay === 'cash' && s.paid) {
    h += '<div class="calc-line"><span>المدفوع</span><b>' + money0(s.paid) + '</b></div>';
    h += '<div class="calc-line"><span>الباقي</span><b>' + money0(s.change || 0) + '</b></div>';
  }
  h += '<p class="muted" style="font-size:13.5px;text-align:center">فاتورة رقم ' + s.no + ' · ' + arTime(s.ts) + '</p>';
  h += '<button class="btn btn-primary btn-block" data-act="print-receipt" data-id="' + s.id + '">' + icon('print') + 'طباعة الإيصال</button>';
  h += '<button class="btn btn-block" data-act="close-sheet">تم</button>';
  h += '</div>';
  openSheet(h);
}

/* ---- print size chooser ---- */

function printSheet(kind, id) {
  var h = sheetHead('حجم الطباعة');
  h += '<div class="sheet-body">';
  h += '<p class="muted" style="font-size:14px">اختر حجم الورق. الطابعة الحرارية في الدكان غالباً ٥٨ أو ٨٠ ملم، والورق العادي A4.</p>';
  var last = (db.settings && db.settings.paperSize) || '80';
  var sizes = [
    { v: '58', t: 'ورق حراري ٥٨ ملم' },
    { v: '80', t: 'ورق حراري ٨٠ ملم' },
    { v: 'a4', t: 'ورق عادي A4' }
  ];
  sizes.sort(function (a, b) { return (b.v === last) - (a.v === last); });
  sizes.forEach(function (o) {
    h += '<button class="btn ' + (o.v === last ? 'btn-primary' : 'btn-quiet') + ' btn-block" data-act="do-print" data-kind="' + kind + '" data-id="' + id + '" data-size="' + o.v + '">' +
      o.t + (o.v === last ? ' · آخر مرة' : '') + '</button>';
  });
  h += '<button class="btn btn-ghost btn-block" data-act="close-sheet">إلغاء</button>';
  h += '</div>';
  openSheet(h);
}

/* ---- orders ---- */

function orderSheet(id, draft) {
  var o = id ? db.orders.filter(function (x) { return x.id === id; })[0] : null;
  var isNew = !o;
  o = o || { customerId: '', customerName: '', productId: (gasProduct() ? gasProduct().id : ''), qty: 1, note: '', status: 'pending' };
  if (draft) {
    o = {
      customerId: draft.customerId, customerName: draft.customerName, productId: draft.productId,
      qty: draft.qty, note: draft.note, status: draft.status
    };
  }
  window.__orderStatus = o.status || 'pending';
  var h = sheetHead(isNew ? 'طلب جديد' : 'الطلب');
  h += '<div class="sheet-body">';
  h += '<div class="field"><label for="i-ocust">العميل</label><select id="i-ocust">' +
    '<option value="">— عميل غير مسجل —</option>' +
    db.customers.map(function (c) {
      return '<option value="' + c.id + '"' + (o.customerId === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>';
    }).join('') + '</select></div>';
  h += '<div class="field" id="f-oname"><label for="i-oname">أو اكتب اسم العميل</label>' +
    '<input id="i-oname" value="' + esc(o.customerName || '') + '" placeholder="اسم الشخص" autocomplete="off"></div>';
  h += '<div class="field-row">';
  h += '<div class="field"><label for="i-oprod">الصنف</label><select id="i-oprod">' +
    db.products.map(function (p) {
      return '<option value="' + p.id + '"' + (o.productId === p.id ? ' selected' : '') + '>' + esc(p.name) + '</option>';
    }).join('') + '</select></div>';
  h += '<div class="field" id="f-oqty"><label for="i-oqty">الكمية</label>' +
    '<input id="i-oqty" type="number" inputmode="decimal" min="0" step="any" value="' + esc(o.qty) + '">' +
    '<span class="err">كمية غير صحيحة</span></div>';
  h += '</div>';
  h += '<div class="field"><label for="i-onote">ملاحظة</label>' +
    '<input id="i-onote" value="' + esc(o.note || '') + '" placeholder="مثال: يجي بعد العصر"></div>';
  h += '<div class="payseg">' +
    '<button data-act="order-status" data-val="pending" aria-pressed="' + (o.status !== 'delivered') + '">لم يُسلَّم</button>' +
    '<button data-act="order-status" data-val="delivered" aria-pressed="' + (o.status === 'delivered') + '">تم التسليم</button>' +
    '</div>';
  h += '<button class="btn btn-primary btn-block" data-act="save-order" data-id="' + (id || '') + '">' + icon('check') + 'حفظ الطلب</button>';
  if (!isNew) h += '<button class="btn btn-block" style="color:var(--red)" data-act="delete-order" data-id="' + id + '">' + icon('trash') + 'حذف الطلب</button>';
  h += '</div>';
  openSheet(h);
}

/* ---- customers & ledger ---- */

function customerFormSheet() {
  var h = sheetHead('عميل جديد');
  h += '<div class="sheet-body">';
  h += '<div class="field" id="f-cname"><label for="i-cname">اسم العميل</label>' +
    '<input id="i-cname" placeholder="مثال: عثمان محمد" autocomplete="off"><span class="err">اكتب اسم العميل</span></div>';
  h += '<div class="field"><label for="i-cphone">رقم الهاتف (اختياري)</label>' +
    '<input id="i-cphone" type="tel" inputmode="tel" placeholder="09xxxxxxxx" dir="ltr"></div>';
  h += '<button class="btn btn-primary btn-block" data-act="save-customer">' + icon('check') + 'حفظ</button>';
  h += '</div>';
  openSheet(h);
}

function ledgerSheet(type, customerId) {
  var c = customerById(customerId);
  if (!c) return;
  var isPay = type === 'payment';
  var h = sheetHead(isPay ? 'تسجيل سداد' : 'إضافة دين');
  h += '<div class="sheet-body">';
  h += '<p class="muted" style="font-size:14px">' + esc(c.name) + ' — الرصيد الحالي ' + money0(balanceOf(c.id)) + '</p>';
  h += '<div class="field" id="f-amount"><label for="i-amount">المبلغ</label>' +
    '<input id="i-amount" type="number" inputmode="decimal" min="0" step="any" placeholder="0">' +
    '<span class="err">اكتب مبلغ صحيح</span></div>';
  h += '<div class="field"><label for="i-lnote">ملاحظة (اختياري)</label>' +
    '<input id="i-lnote" placeholder="' + (isPay ? 'مثال: دفع نص المبلغ' : 'مثال: أسطوانة غاز') + '"></div>';
  h += '<button class="btn ' + (isPay ? 'btn-primary' : 'btn-danger') + ' btn-block" data-act="save-ledger" data-type="' + type + '" data-id="' + customerId + '">' + icon('check') + 'حفظ</button>';
  h += '</div>';
  openSheet(h);
}

/* ---- settings ---- */

function settingsSheet() {
  var h = sheetHead('إعدادات الدكان');
  h += '<div class="sheet-body">';
  h += '<div class="field" id="f-shopname"><label for="i-shopname">اسم الدكان</label>' +
    '<input id="i-shopname" value="' + esc(db.shop.name) + '" autocomplete="off">' +
    '<span class="hint">يظهر في أول التطبيق وفي الإيصالات.</span><span class="err">اكتب اسم الدكان</span></div>';
  h += '<div class="field"><label for="i-shopphone">رقم الهاتف</label>' +
    '<input id="i-shopphone" type="tel" inputmode="tel" value="' + esc(db.shop.phone || '') + '" dir="ltr" placeholder="+249...">' +
    '<span class="hint">يظهر في الإيصال وفي قائمة الواتساب.</span></div>';
  h += '<button class="btn btn-primary btn-block" data-act="save-settings">' + icon('check') + 'حفظ</button>';
  h += '<p class="muted" style="font-size:12.5px;text-align:center">البيانات محفوظة على هذا الجهاز فقط.<br>خد نسخة احتياطية بين فترة وفترة.</p>';
  h += '</div>';
  openSheet(h);
}

/* ---- whatsapp price list ---- */

function priceListText(opts) {
  opts = opts || {};
  var all = opts.mode === 'all';
  var g = gasProduct();
  var lines = [];
  lines.push(db.shop.name || 'دكاننا');
  lines.push('قائمة الأسعار — ' + arDay(Date.now()) + ' ' + arDateShort(Date.now()));
  var who = opts.customerId ? customerById(opts.customerId) : null;
  if (who) lines.push('للأخ ' + who.name);
  lines.push('');
  if (g) {
    var gs = stockState(g);
    lines.push(g.name + ': ' + num(g.sell) + ' ' + CURRENCY + ' — ' + (gs === 'out' ? 'خلصان' : (gs === 'low' ? 'الكمية محدودة' : 'متوفر')));
  }
  var want = ['سكر', 'زيت', 'دقيق', 'شاي', 'لبن بودرة'];
  var picked = [];
  if (all) {
    picked = db.products.filter(function (p) { return !p.gas; })
      .sort(function (a, b) { return a.name.localeCompare(b.name, 'ar'); });
  } else {
    want.forEach(function (n) {
      var p = db.products.filter(function (x) { return normAr(x.name) === normAr(n) || (normAr(x.name).indexOf(normAr(n)) === 0 && !x.gas); })[0];
      if (p) picked.push(p);
    });
    db.products.forEach(function (p) {
      if (p.share && !p.gas && picked.indexOf(p) < 0) picked.push(p);
    });
  }
  if (picked.length) lines.push('');
  picked.forEach(function (p) {
    var s = stockState(p);
    lines.push(p.name + ' (' + p.unit + '): ' + num(p.sell) + (s === 'low' ? ' — الكمية محدودة' : (s === 'out' ? ' — خلصان' : '')));
  });
  lines.push('');
  if (db.shop.phone) lines.push('للاستفسار والطلب: ' + isoLtr(db.shop.phone));
  lines.push('الأسعار تتحدث أول بأول.');
  return lines.join('\n');
}

function priceListSheet(customerId) {
  if (customerId) ui.plCust = customerId;
  if (ui.plCust && !customerById(ui.plCust)) ui.plCust = '';
  var text = priceListText({ mode: ui.plMode, customerId: ui.plCust });
  var withPhone = db.customers.filter(function (c) { return c.phone; });
  var who = ui.plCust ? customerById(ui.plCust) : null;
  var h = sheetHead('قائمة الأسعار للواتساب');
  h += '<div class="sheet-body">';
  h += '<div class="seg">' +
    '<button data-act="pl-mode" data-val="share" aria-pressed="' + (ui.plMode !== 'all') + '">الأصناف المختارة</button>' +
    '<button data-act="pl-mode" data-val="all" aria-pressed="' + (ui.plMode === 'all') + '">كل الأصناف</button>' +
    '</div>';
  if (withPhone.length) {
    h += '<div class="field"><label for="i-plcust">إرسال لعميل</label><select id="i-plcust">' +
      '<option value="">— بدون عميل —</option>' +
      withPhone.map(function (c) {
        return '<option value="' + c.id + '"' + (ui.plCust === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>';
      }).join('') + '</select></div>';
  }
  h += '<p class="muted" style="font-size:13.5px">الرسالة تتبني من أسعار اليوم. أي تغيير في السعر أو التوفر يظهر فيها على طول.</p>';
  h += '<pre id="price-text" class="wa-preview">' + esc(text) + '</pre>';
  h += '<button class="btn btn-primary btn-block" data-act="wa-send">' + icon('wa') +
    (who ? 'إرسال لـ ' + esc(who.name) : 'إرسال على واتساب') + '</button>';
  h += '<button class="btn btn-quiet btn-block" data-act="wa-copy">' + icon('copy') + 'نسخ النص</button>';
  h += '</div>';
  openSheet(h);
}

/* ---- import ---- */

function importSheet(text) {
  var data;
  try { data = JSON.parse(text); } catch (e) { toast('الملف مو نسخة احتياطية صحيحة.', 'err'); return; }
  if (!data || !Array.isArray(data.products) || !Array.isArray(data.sales)) {
    toast('الملف مو نسخة احتياطية صحيحة.', 'err'); return;
  }
  var h = sheetHead('استعادة نسخة');
  h += '<div class="sheet-body">';
  h += '<p style="font-size:15px">الملف فيه <b>' + data.products.length + '</b> صنف و<b>' + (data.sales.length) + '</b> فاتورة' +
    (data.customers ? ' و<b>' + data.customers.length + '</b> عميل' : '') + '.</p>';
  h += '<p class="muted" style="font-size:13.5px">لو استعدت النسخة، كل بيانات الدكان الحالية تنمسح وتتبدل ببيانات الملف.</p>';
  h += '<button class="btn btn-danger btn-block" data-act="do-import">استبدال البيانات بهذا الملف</button>';
  h += '<button class="btn btn-block" data-act="close-sheet">إلغاء</button>';
  h += '</div>';
  openSheet(h);
  window.__pendingImport = data;
}
/* ---------------- printing ---------------- */

function docClass(size) {
  return size === '58' ? 'doc--58' : (size === '80' ? 'doc--80' : 'doc--a4');
}

function receiptHTML(saleId, size) {
  var s = db.sales.filter(function (x) { return x.id === saleId; })[0];
  if (!s) return '';
  var cust = s.customerId ? customerById(s.customerId) : null;
  var h = '<div class="doc ' + docClass(size) + '">';
  h += '<div class="d-head"><div class="d-shop">' + esc(db.shop.name) + '</div>';
  if (db.shop.phone) h += '<div class="d-sub">هاتف: <span dir="ltr" class="iso">' + esc(db.shop.phone) + '</span></div>';
  h += '</div><hr>';
  h += '<div class="d-meta"><span>فاتورة رقم <span dir="ltr">' + s.no + '</span></span><span>' + arDateShort(s.ts) + '</span></div>';
  h += '<div class="d-meta"><span>' + arTime(s.ts) + '</span><span>' + (s.pay === 'credit' ? 'على الحساب' : 'نقداً') + '</span></div>';
  h += '<hr><table>';
  s.items.forEach(function (it) {
    h += '<tr><td><div class="d-item-name">' + esc(it.name) + '</div>' +
      '<div class="d-item-detail">' + num(it.qty) + ' ' + esc(it.unit) + ' × ' + num(it.sell) + '</div></td>' +
      '<td class="n">' + num(it.sell * it.qty) + '</td></tr>';
  });
  h += '</table><hr>';
  h += '<div class="d-total"><span>الإجمالي</span><span>' + num(s.total) + ' ' + CURRENCY + '</span></div>';
  if (cust) {
    h += '<div class="d-line"><span>العميل</span><span>' + esc(cust.name) + '</span></div>';
  }
  if (s.pay === 'cash' && s.paid) {
    h += '<div class="d-line"><span>المدفوع</span><span>' + num(s.paid) + '</span></div>';
    h += '<div class="d-line"><span>الباقي</span><span>' + num(s.change || 0) + '</span></div>';
  }
  h += '<hr><div class="d-thanks">شكراً لزيارتكم</div>';
  h += '<div class="d-foot">دكاني — إدارة الدكان</div>';
  h += '</div>';
  return h;
}

function statementHTML(customerId, size) {
  var c = customerById(customerId);
  if (!c) return '';
  var list = db.entries.filter(function (e) { return e.customerId === c.id; })
    .sort(function (a, b) { return a.ts - b.ts; });
  var run = 0;
  var rows = list.map(function (e) {
    run += (e.type === 'payment' ? -e.amount : e.amount);
    return { e: e, bal: run };
  });
  var bal = run;
  var wide = size === 'a4';
  var h = '<div class="doc ' + docClass(size) + '">';
  h += '<div class="d-head"><div class="d-shop">' + esc(db.shop.name) + '</div>' +
    '<div class="d-sub">كشف حساب عميل</div>';
  if (db.shop.phone) h += '<div class="d-sub">هاتف: <span dir="ltr" class="iso">' + esc(db.shop.phone) + '</span></div>';
  h += '</div><hr>';
  h += '<div class="d-meta"><span>العميل: ' + esc(c.name) + '</span><span>' + arDateShort(Date.now()) + '</span></div>';
  if (c.phone) h += '<div class="d-meta"><span>هاتف: <span dir="ltr" class="iso">' + esc(c.phone) + '</span></span><span></span></div>';
  h += '<hr>';

  if (wide) {
    h += '<table><thead><tr><th>التاريخ</th><th>البيان</th><th class="n">عليه</th><th class="n">دفع</th><th class="n">الرصيد</th></tr></thead><tbody>';
    rows.forEach(function (r) {
      var pay = r.e.type === 'payment';
      h += '<tr><td>' + arDateShort(r.e.ts) + '</td><td>' + (pay ? 'سداد' : 'دين') + (r.e.note ? ' — ' + esc(r.e.note) : '') + '</td>' +
        '<td class="n">' + (pay ? '' : num(r.e.amount)) + '</td><td class="n">' + (pay ? num(r.e.amount) : '') + '</td>' +
        '<td class="n">' + num(r.bal) + '</td></tr>';
    });
    h += '</tbody></table>';
  } else {
    h += '<table>';
    rows.forEach(function (r) {
      var pay = r.e.type === 'payment';
      h += '<tr><td><div class="d-item-name">' + (pay ? 'سداد' : 'دين') + (r.e.note ? ' — ' + esc(r.e.note) : '') + '</div>' +
        '<div class="d-item-detail">' + arDateShort(r.e.ts) + ' · الرصيد ' + num(r.bal) + '</div></td>' +
        '<td class="n">' + (pay ? '-' : '+') + num(r.e.amount) + '</td></tr>';
    });
    h += '</table>';
  }
  h += '<hr>';
  h += '<div class="d-total"><span>الرصيد المستحق</span><span>' + num(bal > 0 ? bal : 0) + ' ' + CURRENCY + '</span></div>';
  h += '<div class="d-foot">' + (rows.length ? 'عدد الحركات: ' + rows.length : 'ما في حركات على الحساب') + '</div>';
  h += '<div class="d-foot">دكاني — إدارة الدكان</div>';
  h += '</div>';
  return h;
}

function reportHTML(size, dayTs) {
  var day = dayTs || Date.now();
  var st = dayStats(day);
  var top = topSellers(day, 8);
  var h = '<div class="doc ' + docClass(size) + '">';
  h += '<div class="d-head"><div class="d-shop">' + esc(db.shop.name) + '</div>' +
    '<div class="d-sub">تقرير يوم ' + arDay(day) + ' ' + arDateShort(day) + '</div></div>';
  h += '<hr>';
  h += '<table><tbody>';
  function row(a, b) { return '<tr><td>' + a + '</td><td class="n">' + b + '</td></tr>'; }
  h += row('المبيعات', num(st.total) + ' ' + CURRENCY);
  h += row('الربح', num(st.profit) + ' ' + CURRENCY);
  h += row('عدد الفواتير', num(st.count));
  h += row('نقداً', num(st.cash) + ' ' + CURRENCY);
  h += row('على الحساب', num(st.credit) + ' ' + CURRENCY);
  h += row('إجمالي الديون', num(totalDebts()) + ' ' + CURRENCY);
  h += row('طلبات معلقة', num(pendingOrders().length));
  h += '</tbody></table>';
  if (top.length) {
    h += '<hr><div class="d-line"><b>الأكثر بيعاً</b></div><table><tbody>';
    top.forEach(function (t) {
      h += '<tr><td>' + esc(t.name) + ' <span class="d-item-detail">(' + num(t.qty) + ' ' + esc(t.unit) + ')</span></td>' +
        '<td class="n">' + num(t.total) + '</td></tr>';
    });
    h += '</tbody></table>';
  }
  h += '<hr><div class="d-foot">دكاني — إدارة الدكان</div>';
  h += '</div>';
  return h;
}

function debtsHTML(size) {
  var wide = size === 'a4';
  var list = db.customers.map(function (c) { return { c: c, b: balanceOf(c.id) }; })
    .filter(function (x) { return x.b > 0; })
    .sort(function (a, b) { return b.b - a.b; });
  var total = list.reduce(function (s, x) { return s + x.b; }, 0);
  var h = '<div class="doc ' + docClass(size) + '">';
  h += '<div class="d-head"><div class="d-shop">' + esc(db.shop.name) + '</div>' +
    '<div class="d-sub">كشف الديون — ' + arDateShort(Date.now()) + '</div></div><hr>';
  h += '<table>';
  list.forEach(function (x) {
    h += '<tr><td><div class="d-item-name">' + esc(x.c.name) + '</div>' +
      (x.c.phone ? '<div class="d-item-detail" dir="ltr">' + esc(x.c.phone) + '</div>' : '') + '</td>' +
      '<td class="n">' + num(x.b) + '</td></tr>';
  });
  h += '</table><hr>';
  h += '<div class="d-total"><span>الإجمالي (' + num(list.length) + ' عميل)</span><span>' + num(total) + ' ' + CURRENCY + '</span></div>';
  if (!list.length) h += '<div class="d-foot">ما في ديون على أي عميل.</div>';
  h += '<div class="d-foot">دكاني — إدارة الدكان</div>';
  return h + '</div>';
}

function stockHTML(size) {
  var list = db.products.slice().sort(function (a, b) { return a.name.localeCompare(b.name, 'ar'); });
  var h = '<div class="doc ' + docClass(size) + '">';
  h += '<div class="d-head"><div class="d-shop">' + esc(db.shop.name) + '</div>' +
    '<div class="d-sub">قائمة الأصناف والأسعار — ' + arDateShort(Date.now()) + '</div></div><hr>';
  h += '<table>';
  list.forEach(function (p) {
    h += '<tr><td><div class="d-item-name">' + esc(p.name) + '</div>' +
      '<div class="d-item-detail">' + esc(p.unit) + ' · ' + (stockState(p) === 'out' ? 'نفدت' : 'باقي ' + num(p.qty)) + '</div></td>' +
      '<td class="n">' + num(p.sell) + '</td></tr>';
  });
  h += '</table><hr>';
  h += '<div class="d-total"><span>عدد الأصناف</span><span>' + num(list.length) + '</span></div>';
  h += '<div class="d-foot">الأسعار بالـ ' + CURRENCY + ' — دكاني</div>';
  return h + '</div>';
}

function doPrint(kind, id, size) {
  var html = '';
  if (kind === 'receipt') html = receiptHTML(id, size);
  else if (kind === 'statement') html = statementHTML(id, size);
  else if (kind === 'debts') html = debtsHTML(size);
  else if (kind === 'stock') html = stockHTML(size);
  else html = reportHTML(size, id ? Number(id) : 0);
  if (!html) { toast('ما قدرنا نجهز الطباعة.', 'err'); return; }
  var root = document.getElementById('print-root');
  root.innerHTML = html;
  var st = document.getElementById('page-size');
  if (!st) { st = document.createElement('style'); st.id = 'page-size'; document.head.appendChild(st); }
  st.textContent = size === '58' ? '@page{size:58mm auto;margin:3mm}'
    : size === '80' ? '@page{size:80mm auto;margin:3mm}'
      : '@page{size:A4;margin:14mm}';
  var cleanup = function () {
    root.innerHTML = '';
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  /* داخل تطبيق الأندرويد (WebView) ما في window.print، فالتطبيق يوفّر جسر اسمه AndroidPrint.
     في المتصفح العادي نرجع لـ window.print. */
  var bridge = window.AndroidPrint;
  var hasBridge = !!(bridge && typeof bridge.print === 'function');
  var widthMm = size === '58' ? 58 : size === '80' ? 80 : 210;
  setTimeout(function () {
    try {
      if (hasBridge) bridge.print(widthMm);
      else window.print();
    } catch (e) {
      try { window.print(); } catch (e2) { toast('الطباعة ما اشتغلت من هذا المتصفح.', 'err'); }
    }
    setTimeout(cleanup, hasBridge ? 4000 : 1500);
  }, 60);
}

/* ---------------- toast & confirm ---------------- */

var toastTimer = null;
function toast(msg, kind) {
  var box = document.getElementById('toast');
  box.innerHTML = '<div class="toast-in ' + (kind || '') + '">' + esc(msg) + '</div>';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { box.innerHTML = ''; }, 2600);
}

var confirmCb = null;
function confirmSheet(title, text, btnLabel, cb) {
  confirmCb = cb;
  var h = sheetHead(title);
  h += '<div class="sheet-body"><p style="font-size:15px;line-height:1.6">' + text + '</p>' +
    '<button class="btn btn-danger btn-block" data-act="confirm-yes">' + btnLabel + '</button>' +
    '<button class="btn btn-block" data-act="close-sheet">إلغاء</button></div>';
  openSheet(h);
}
/* ---------------- actions ---------------- */

function updateSellView() {
  var g = document.getElementById('sell-grid');
  if (g) g.innerHTML = sellGridHTML();
  refreshCartBar();
}

function refreshCartBar() {
  var c = document.getElementById('cart-slot');
  if (c) c.innerHTML = cartBarHTML();
  var m = document.getElementById('main');
  if (m) m.classList.toggle('with-cart', route.name === 'sell' && cartLines().length > 0);
}

function refreshSellCard(id) {
  var btn = document.querySelector('.sell-card[data-id="' + id + '"]');
  if (!btn) return;
  var q = cart[id] || 0;
  btn.classList.toggle('in-cart', q > 0);
  var cnt = btn.querySelector('.cnt');
  if (q > 0) {
    if (!cnt) { cnt = document.createElement('span'); cnt.className = 'cnt'; btn.appendChild(cnt); }
    cnt.textContent = num(q);
  } else if (cnt) { cnt.remove(); }
}

function readOrderFields() {
  function v(id) { var e = document.getElementById(id); return e ? e.value : ''; }
  return {
    customerId: v('i-ocust'),
    customerName: v('i-oname').trim(),
    productId: v('i-oprod'),
    qty: v('i-oqty'),
    note: v('i-onote').trim()
  };
}

function findOrCreateCustomer(name) {
  var n = normAr(name);
  if (!n) return null;
  var ex = db.customers.filter(function (c) { return normAr(c.name) === n; })[0];
  if (ex) return ex.id;
  var c = { id: uid('c'), name: name, phone: '', createdAt: Date.now() };
  db.customers.push(c);
  return c.id;
}

document.addEventListener('click', function (e) {
  var tab = e.target.closest ? e.target.closest('.tab') : null;
  if (tab) { go(tab.dataset.route); return; }
  var t = e.target.closest ? e.target.closest('[data-act]') : null;
  if (!t) return;
  var act = t.dataset.act;
  var id = t.dataset.id || '';
  var val = t.dataset.val || '';
  var p;

  switch (act) {
    /* navigation */
    case 'go-sell': go('sell'); break;
    case 'go-products': go('products'); break;
    case 'go-reports': go('reports'); break;
    case 'go-products-low': ui.filter = 'low'; go('products'); break;
    case 'open-customer': go('customer', id); break;
    case 'back': appBack(); break;
    case 'close-sheet': closeSheet(); break;
    case 'confirm-yes': {
      var cb = confirmCb; confirmCb = null; closeSheet();
      if (cb) cb();
      break;
    }

    /* products */
    case 'new-product': productFormSheet(); break;
    case 'edit-product': productFormSheet(id); break;
    case 'filter': ui.filter = val; render(); break;
    case 'clear-q': ui.q = ''; render(); break;
    case 'save-product': window.__saveAgain = t.dataset.again === '1'; saveProduct(id); break;
    case 'delete-product': {
      var prod = productById(id);
      confirmSheet('حذف الصنف', 'تأكد من حذف «' + esc(prod ? prod.name : '') + '»؟ الفواتير القديمة تبقى زي ما هي.',
        'حذف', function () {
          db.products = db.products.filter(function (x) { return x.id !== id; });
          delete cart[id];
          saveDB(); closeSheet(); render(); toast('تم حذف الصنف', 'ok');
        });
      break;
    }

    /* sell */
    case 'add-cart': addToCart(id); break;
    case 'cart-inc': addToCart(id); if (document.getElementById('sheet-root').classList.contains('open')) checkoutSheet(); break;
    case 'cart-dec': decCart(id); if (document.getElementById('sheet-root').classList.contains('open')) checkoutSheet(); break;
    case 'clear-sell-q': ui.sellQ = ''; render(); break;
    case 'checkout': checkoutSheet(); break;
    case 'pay-type': ui.pay = val; checkoutSheet(); break;
    case 'confirm-sale': confirmSale(); break;
    case 'open-sale': receiptSheet(id); break;

    /* print */
    case 'print-receipt': printSheet('receipt', id); break;
    case 'print-statement': printSheet('statement', id); break;
    case 'print-report': printSheet('report', ''); break;
    case 'do-print':
      db.settings.paperSize = t.dataset.size;
      saveDB();
      doPrint(t.dataset.kind, t.dataset.id, t.dataset.size);
      break;

    /* debts */
    case 'debt-tab': ui.debtTab = val; render(); break;
    case 'clear-debt-q': ui.debtQ = ''; render(); break;
    case 'new-customer': customerFormSheet(); break;
    case 'save-customer': saveCustomer(); break;
    case 'add-charge': ledgerSheet('charge', id); break;
    case 'add-payment': ledgerSheet('payment', id); break;
    case 'settle-all':
      var cbal = balanceOf(id);
      if (cbal <= 0) { toast('الحساب مسدد', 'ok'); break; }
      confirmSheet('سدد الكل', 'نسجّل سداد ' + money0(cbal) + ' ويصفّى حساب العميل.', 'سجّل السداد', function () {
        db.entries.push({ id: uid('e'), customerId: id, ts: Date.now(), type: 'payment', amount: cbal, note: 'سداد كامل' });
        saveDB(); render(); toast('تم تسجيل السداد', 'ok');
      });
      break;
    case 'save-ledger': saveLedger(t.dataset.type, id); break;

    /* orders */
    case 'new-order': orderSheet(); break;
    case 'open-order': orderSheet(id); break;
    case 'order-status': {
      var draft = readOrderFields();
      draft.status = val;
      orderSheet(id, draft);
      break;
    }
    case 'save-order': saveOrder(id); break;
    case 'delete-order':
      confirmSheet('حذف الطلب', 'تحذف هذا الطلب من السجل؟', 'حذف', function () {
        db.orders = db.orders.filter(function (x) { return x.id !== id; });
        saveDB(); closeSheet(); render(); toast('تم حذف الطلب', 'ok');
      });
      break;

    /* gas */
    case 'gas-price': gasPriceSheet(); break;
    case 'gas-price-step': {
      var inp = document.getElementById('i-gprice');
      if (inp) inp.value = Math.max(0, (parseNum(inp.value) || 0) + Number(val));
      break;
    }
    case 'save-gas-price': saveGasPrice(); break;
    case 'gas-toggle': {
      var g = gasProduct();
      if (!g) break;
      var isAvail = g.available !== false;
      g.available = !isAvail;
      saveDB(); render();
      toast(g.available ? 'الغاز متوفر الآن' : 'الغاز خلصان', 'ok');
      break;
    }

    /* price list */
    case 'price-list': priceListSheet(); break;
    case 'print-report': printSheet('report', ''); break;
    case 'wa-send': {
      var text = priceListText({ mode: ui.plMode, customerId: ui.plCust });
      var who = ui.plCust ? customerById(ui.plCust) : null;
      var num2 = who && who.phone ? String(who.phone).replace(/\D/g, '') : '';
      var url = 'https://wa.me/' + num2 + '?text=' + encodeURIComponent(text);
      window.open(url, '_blank');
      if (!navigator.onLine) toast('لو ما فتح واتساب، استخدم «نسخ النص».');
      break;
    }
    case 'wa-copy': copyText(priceListText({ mode: ui.plMode, customerId: ui.plCust })); break;
    case 'wa-price-cust': ui.plCust = id; ui.plMode = 'share'; priceListSheet(id); break;
    case 'pl-mode': ui.plMode = val; priceListSheet(); break;

    /* v18: بحث الرئيسية، عميل الفاتورة، الباقي، السداد، السعر السريع، الأيام */
    case 'clear-hq': ui.hq = ''; render(); break;
    case 'pick-customer': ui.pickOver = document.getElementById('i-paid') ? 'checkout' : ''; customerPickerSheet(); break;
    case 'choose-cust': {
      ui.custForSale = id;
      var pickedC = customerById(id);
      var overCheckout = ui.pickOver === 'checkout';
      ui.pickOver = '';
      closeSheet();
      render();
      if (overCheckout && cartLines().length) checkoutSheet();
      toast('الفاتورة على اسم ' + (pickedC ? pickedC.name : ''), 'ok');
      break;
    }
    case 'quick-add-cust': {
      var ncEl = document.getElementById('i-nc');
      var ncName = ncEl ? ncEl.value.trim() : '';
      if (!ncName) { toast('اكتب اسم العميل', 'err'); if (ncEl) ncEl.focus(); break; }
      var newCid = findOrCreateCustomer(ncName);
      saveDB();
      ui.custForSale = newCid;
      var overCheckout2 = ui.pickOver === 'checkout';
      ui.pickOver = '';
      closeSheet();
      render();
      if (overCheckout2 && cartLines().length) checkoutSheet();
      toast('تمت إضافة ' + ncName + ' للفاتورة', 'ok');
      break;
    }
    case 'clear-cust': ui.custForSale = ''; ui.creditCustomer = ''; closeSheet(); render(); break;
    case 'paid-exact': ui.paid = String(Math.round(cartTotals().total)); checkoutSheet(); break;
    case 'paid-add': ui.paid = String(Math.max(0, (parseNum(ui.paid) || 0) + Number(val))); checkoutSheet(); break;
    case 'paid-clear': ui.paid = ''; checkoutSheet(); break;
    case 'key': {
      var tgt = t.dataset.target;
      var el2 = document.getElementById(tgt);
      if (!el2) break;
      var cur = el2.value || '';
      if (tgt === 'i-qprice' && ui.qprice && ui.qprice.fresh && val !== '\u232B') cur = '';
      if (val === '\u232B') cur = cur.slice(0, -1);
      else {
        if (cur === '0') cur = '';
        if (cur.length < 8) cur = cur + val;
      }
      el2.value = cur;
      if (tgt === 'i-paid') {
        ui.paid = cur;
        var pb = document.getElementById('paid-change');
        if (pb) pb.innerHTML = paidChangeHTML(cartTotals().total);
      } else if (tgt === 'i-amount') {
        ui.payAmt = cur;
        var lb = document.getElementById('pay-left');
        if (lb) lb.innerHTML = payLeftHTML(balanceOf(id));
      } else if (tgt === 'i-qprice') {
        ui.qprice.v = cur;
        ui.qprice.fresh = false;
        var qb = document.getElementById('qp-profit');
        if (qb) qb.innerHTML = qpProfitHTML(id);
      }
      break;
    }
    case 'pay-debt': ui.payAmt = ''; paymentSheet(id); break;
    case 'pay-half': ui.payAmt = String(Math.round(balanceOf(id) / 2)); paymentSheet(id); break;
    case 'pay-all': ui.payAmt = String(Math.round(balanceOf(id))); paymentSheet(id); break;
    case 'pay-clear': ui.payAmt = ''; paymentSheet(id); break;
    case 'save-payment': savePayment(id); break;
    case 'quick-price': ui.qprice = null; quickPriceSheet(id); break;
    case 'qprice-add': {
      var base = parseNum(ui.qprice ? ui.qprice.v : '');
      if (isNaN(base)) base = 0;
      ui.qprice = { id: id, v: String(Math.max(0, Math.round(base + Number(val)))), fresh: false };
      quickPriceSheet(id);
      break;
    }
    case 'qprice-clear': ui.qprice = { id: id, v: '', fresh: false }; quickPriceSheet(id); break;
    case 'save-qprice': saveQuickPrice(id); break;
    case 'open-day': daySheet(Number(t.dataset.ts)); break;
    case 'print-day': printSheet('report', t.dataset.ts); break;
    case 'print-debts': printSheet('debts', ''); break;
    case 'print-stock': printSheet('stock', ''); break;
    case 'show-more': ui.more[t.dataset.list] = true; render(); break;
    case 'legacy': legacySheet(); break;
    case 'legacy-restore': {
      var keptD = keptLegacy();
      if (!keptD) { toast('ما في بيانات قديمة', 'ok'); break; }
      confirmSheet('استعادة البيانات القديمة',
        'دكانك الحالي (<b>' + legacyCounts(db) + '</b>) ينمسح ويتستبدل بالقديم (<b>' + legacyCounts(keptD) + '</b>).<br>متأكد؟',
        'استعيد القديمة', function () {
          db = keptD;
          dropKeptLegacy();
          cart = {};
          saveDB();
          render();
          toast('تم استرجاع بيانات النسخة القديمة', 'ok');
        });
      break;
    }
    case 'legacy-drop':
      confirmSheet('مسح البيانات القديمة', 'بنمسح النسخة القديمة المحفوظة، ودكانك الحالي يبقى زي ما هو.', 'امسح القديمة', function () {
        dropKeptLegacy();
        render();
        toast('تم مسح البيانات القديمة', 'ok');
      });
      break;

    /* data */
    case 'settings': settingsSheet(); break;
    case 'save-settings': saveSettings(); break;
    case 'export': exportBackup(); break;
    case 'import': pickImportFile(); break;
    case 'do-import': doImport(); break;
  }
});

/* input / change */
var __searchTimer = null;
document.addEventListener('input', function (e) {
  var t = e.target;
  var k = t.dataset ? t.dataset.input : '';
  if (!k) return;
  var v = t.value;
  /* البحث يتأخر شوية عشان ما نعيد رسم القائمة مع كل حرف على الجوال */
  if (__searchTimer) clearTimeout(__searchTimer);
  __searchTimer = setTimeout(function () {
    if (k === 'q-products') {
      ui.q = v;
      var box = document.getElementById('products-list');
      if (box) box.innerHTML = productsListHTML();
    } else if (k === 'q-sell') {
      ui.sellQ = v;
      var g = document.getElementById('sell-grid');
      if (g) g.innerHTML = sellGridHTML();
    } else if (k === 'q-debts') {
      ui.debtQ = v;
      var dl = document.getElementById('debts-list');
      if (dl) dl.innerHTML = debtsListHTML();
    } else if (k === 'q-home') {
      ui.hq = v;
      var hs = document.getElementById('home-search');
      if (hs) hs.innerHTML = homeSearchHTML();
    } else if (k === 'q-pickcust') {
      var pl = document.getElementById('pickcust-list');
      if (pl) pl.innerHTML = pickCustListHTML(v);
    }
  }, 140);
});

document.addEventListener('change', function (e) {
  if (e.target.id === 'i-cust') {
    ui.creditCustomer = e.target.value;
    checkoutSheet();
  } else if (e.target.id === 'i-plcust') {
    ui.plCust = e.target.value;
    priceListSheet();
  }
});

/* ---------------- operations ---------------- */

function addToCart(id) {
  var p = productById(id);
  if (!p) return;
  if (stockState(p) === 'out') { toast(p.gas ? 'الغاز خلصان' : 'الصنف نفد من المخزن', 'err'); return; }
  var have = cart[id] || 0;
  if (have + 1 > p.qty) { toast('المتوفر ' + num(p.qty) + ' ' + p.unit + ' بس', 'err'); return; }
  cart[id] = have + 1;
  refreshSellCard(id);
  refreshCartBar();
}

function decCart(id) {
  if (!cart[id]) return;
  cart[id] -= 1;
  if (cart[id] <= 0) delete cart[id];
  refreshSellCard(id);
  refreshCartBar();
}

function saveProduct(id) {
  var nameEl = document.getElementById('i-name');
  var name = nameEl.value.trim();
  var buy = parseNum(document.getElementById('i-buy').value);
  var sell = parseNum(document.getElementById('i-sell').value);
  var qty = parseNum(document.getElementById('i-qty').value);
  var min = parseNum(document.getElementById('i-min').value);
  var unit = document.getElementById('i-unit').value;
  var ok = true;
  function bad(f, cond) {
    var el = document.getElementById(f);
    if (!el) return;
    if (cond) { el.classList.add('invalid'); ok = false; } else el.classList.remove('invalid');
  }
  bad('f-name', !name);
  bad('f-buy', isNaN(buy) || buy < 0);
  bad('f-sell', isNaN(sell) || sell < 0);
  bad('f-qty', isNaN(qty) || qty < 0);
  bad('f-min', isNaN(min) || min < 0);
  if (!ok) return;
  if (buy > sell && sell > 0) toast('تنبيه: سعر البيع أقل من سعر الشراء', '');

  if (id) {
    var p = productById(id);
    p.name = name; p.unit = unit; p.buy = buy; p.sell = sell; p.qty = qty; p.min = min;
    var sh = document.getElementById('i-share');
    if (sh) p.share = sh.checked;
  } else {
    db.products.push({
      id: uid('p'), name: name, unit: unit, buy: buy, sell: sell, qty: qty, min: min,
      share: false, createdAt: Date.now()
    });
  }
  saveDB();
  var again = !id && document.querySelector('[data-act="save-product"][data-again]') &&
    window.__saveAgain === true;
  closeSheet();
  render();
  toast('تم حفظ الصنف', 'ok');
  if (again) { window.__saveAgain = false; setTimeout(function () { productFormSheet(); }, 260); }
}

function saveGasPrice() {
  var g = gasProduct();
  var v = parseNum(document.getElementById('i-gprice').value);
  var f = document.getElementById('f-gprice');
  if (isNaN(v) || v < 0) { f.classList.add('invalid'); return; }
  g.sell = v;
  saveDB(); closeSheet(); render();
  toast('سعر الأسطوانة صار ' + money0(v), 'ok');
}

function confirmSale() {
  var lines = cartLines();
  if (!lines.length) { toast('الفاتورة فاضية', 'err'); return; }
  var pay = ui.pay;
  var total = 0, cost = 0;
  var items = lines.map(function (l) {
    total += l.p.sell * l.qty;
    cost += l.p.buy * l.qty;
    return { id: l.p.id, name: l.p.name, unit: l.p.unit, qty: l.qty, sell: l.p.sell, buy: l.p.buy };
  });
  var custId = ui.custForSale || null;
  if (pay === 'credit') {
    var sel = document.getElementById('i-cust');
    var v = sel ? sel.value : '';
    if (v === '__new') {
      var nmEl = document.getElementById('i-newcust');
      var nm = nmEl ? nmEl.value.trim() : '';
      if (!nm) { toast('اكتب اسم العميل', 'err'); if (nmEl) nmEl.focus(); return; }
      custId = findOrCreateCustomer(nm);
    } else if (v) {
      custId = v;
    } else if (!custId) {
      toast('اختر العميل اللي هياخد على الحساب', 'err'); return;
    }
  }
  var paid = null, change = 0;
  if (pay === 'cash') {
    var pv = parseNum(ui.paid);
    paid = isNaN(pv) ? total : pv;
    if (paid < total - 0.005) { toast('المدفوع أقل من الإجمالي', 'err'); return; }
    change = Math.round((paid - total) * 100) / 100;
  }
  var sale = {
    id: uid('s'), no: db.seq.sale++, ts: Date.now(), items: items,
    total: total, cost: cost, profit: total - cost, pay: pay, customerId: custId,
    paid: paid, change: change
  };
  db.sales.push(sale);
  lines.forEach(function (l) {
    var p = productById(l.p.id);
    if (p) p.qty = Math.max(0, Math.round((p.qty - l.qty) * 100) / 100);
  });
  if (pay === 'credit' && custId) {
    db.entries.push({
      id: uid('e'), customerId: custId, ts: sale.ts, type: 'charge',
      amount: total, note: 'فاتورة بيع رقم ' + sale.no, saleId: sale.id
    });
  }
  saveDB();
  cart = {};
  ui.pay = 'cash';
  ui.creditCustomer = '';
  ui.custForSale = '';
  ui.paid = '';
  render();
  receiptSheet(sale.id);
  toast(pay === 'cash' && change > 0 ? 'تم تسجيل البيع · الباقي ' + money0(change) : 'تم تسجيل البيع', 'ok');
}

function saveCustomer() {
  var el = document.getElementById('i-cname');
  var name = el.value.trim();
  var f = document.getElementById('f-cname');
  if (!name) { f.classList.add('invalid'); return; }
  var phone = (document.getElementById('i-cphone').value || '').trim();
  var ex = db.customers.filter(function (c) { return normAr(c.name) === normAr(name); })[0];
  var c = ex || { id: uid('c'), name: name, phone: phone, createdAt: Date.now() };
  if (ex) { ex.phone = phone || ex.phone; } else { db.customers.push(c); }
  saveDB(); closeSheet();
  window.__flashCust = c.id;
  if (route.name !== 'debts') go('debts'); else render();
  toast(ex ? 'العميل موجود في القائمة' : 'تمت إضافة العميل', 'ok');
}

function saveLedger(type, customerId) {
  var amtEl = document.getElementById('i-amount');
  var amt = parseNum(amtEl.value);
  var f = document.getElementById('f-amount');
  if (isNaN(amt) || amt <= 0) { f.classList.add('invalid'); return; }
  var note = (document.getElementById('i-lnote').value || '').trim();
  db.entries.push({
    id: uid('e'), customerId: customerId, ts: Date.now(), type: type,
    amount: amt, note: note
  });
  saveDB(); closeSheet(); render();
  toast(type === 'payment' ? 'تم تسجيل السداد' : 'تمت إضافة الدين', 'ok');
}

function savePayment(customerId) {
  var amt = parseNum(ui.payAmt);
  var f = document.getElementById('f-amount');
  if (isNaN(amt) || amt <= 0) { if (f) f.classList.add('invalid'); return; }
  var bal = balanceOf(customerId);
  var full = Math.abs(amt - bal) < 0.005;
  db.entries.push({
    id: uid('e'), customerId: customerId, ts: Date.now(), type: 'payment',
    amount: amt, note: full ? 'سداد كامل' : 'سداد جزء'
  });
  saveDB();
  ui.payAmt = '';
  closeSheet();
  render();
  var left = Math.round((bal - amt) * 100) / 100;
  toast(left > 0 ? 'تم تسجيل ' + money0(amt) + ' · الباقي ' + money0(left) : 'تم تسجيل السداد · الحساب تصفّى', 'ok');
}

function saveQuickPrice(id) {
  var p = productById(id);
  if (!p || !ui.qprice) return;
  var v = parseNum(ui.qprice.v);
  if (isNaN(v) || v < 0) { toast('اكتب سعر صحيح', 'err'); return; }
  var old = p.sell;
  p.sell = Math.round(v * 100) / 100;
  saveDB();
  ui.qprice = null;
  closeSheet();
  render();
  toast('سعر ' + p.name + ': ' + money0(old) + ' ← ' + money0(p.sell), 'ok');
}

function saveOrder(id) {
  var d = readOrderFields();
  var qty = parseNum(d.qty);
  var fq = document.getElementById('f-oqty');
  if (isNaN(qty) || qty <= 0) { fq.classList.add('invalid'); return; }
  var custId = d.customerId || null;
  var custName = d.customerName;
  if (!custId && custName) custId = findOrCreateCustomer(custName);
  if (custId && !custName) {
    var c = customerById(custId);
    custName = c ? c.name : '';
  }
  var statusEl = window.__orderStatus || null;
  var status = statusEl || 'pending';
  if (id) {
    var o = db.orders.filter(function (x) { return x.id === id; })[0];
    o.customerId = custId; o.customerName = custName; o.productId = d.productId;
    o.qty = qty; o.note = d.note; o.status = status;
  } else {
    db.orders.push({
      id: uid('o'), ts: Date.now(), customerId: custId, customerName: custName || 'عميل',
      productId: d.productId, qty: qty, note: d.note, status: status
    });
  }
  window.__orderStatus = null;
  saveDB(); closeSheet(); render(); toast('تم حفظ الطلب', 'ok');
}

function saveSettings() {
  var n = document.getElementById('i-shopname').value.trim();
  var ph = (document.getElementById('i-shopphone').value || '').trim();
  var f = document.getElementById('f-shopname');
  if (!n) { f.classList.add('invalid'); return; }
  db.shop.name = n;
  db.shop.phone = ph;
  saveDB(); closeSheet(); render(); toast('تم حفظ الإعدادات', 'ok');
}

function emptyDB() {
  return normalize({
    version: 2,
    sample: false,
    shop: { name: (db && db.shop && db.shop.name) || 'دكاني', phone: (db && db.shop && db.shop.phone) || '' },
    settings: { gasId: '', lowStockDefault: 5 },
    products: [], customers: [], sales: [], entries: [], orders: [], seq: { sale: 1 }
  });
}

function exportBackup() {
  var text = JSON.stringify(db, null, 2);
  var blob = new Blob([text], { type: 'application/json' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = 'dukkani-backup-' + dayKey(Date.now()) + '.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
  toast('تم تصدير نسخة احتياطية', 'ok');
}

/* نقاط دخول لغلاف الأندرويد: الغلاف يقرأ الملف ويرسل النص هنا،
   أو ينادي DukkaniFile.pick() ويرجع بالنتيجة على dukkaniImportText. */
window.dukkaniImportText = function (text) {
  try { importSheet(String(text || '')); } catch (e) { toast('ما قدرنا نقرأ الملف', 'err'); }
};
window.dukkaniImportBase64 = function (b64) {
  try {
    var bin = atob(String(b64 || ''));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    window.dukkaniImportText(new TextDecoder('utf-8').decode(bytes));
  } catch (e) { toast('ما قدرنا نقرأ الملف', 'err'); }
};
window.Dukkani = window.Dukkani || {};
/* بصمة ملفات التطبيق: الغلاف يقارنها بـ assets.json بدل ما يقارن نسخة الـ APK */
window.Dukkani.assets = (function () {
  var m = document.querySelector('meta[name="dukkani-assets"]');
  return m ? m.getAttribute('content') : '';
})();
window.Dukkani.importText = window.dukkaniImportText;
window.Dukkani.importBase64 = window.dukkaniImportBase64;

function pickImportFile() {
  var bridge = window.DukkaniFile || window.AndroidFile;
  if (bridge && typeof bridge.pick === 'function') {
    try { bridge.pick(); return; } catch (e) { /* نرجع للمتصفح */ }
  }
  var inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = '.json,application/json';
  inp.style.display = 'none';
  document.body.appendChild(inp);
  inp.addEventListener('change', function () {
    var f = inp.files && inp.files[0];
    if (!f) { inp.remove(); return; }
    var r = new FileReader();
    r.onload = function () { importSheet(String(r.result)); inp.remove(); };
    r.onerror = function () { toast('ما قدرنا نقرأ الملف', 'err'); inp.remove(); };
    r.readAsText(f);
  });
  inp.click();
}

function doImport() {
  var d = window.__pendingImport;
  if (!d) return;
  db = normalize(d);
  delete db.sample;
  saveDB();
  window.__pendingImport = null;
  cart = {};
  closeSheet();
  render();
  toast('تم استعادة النسخة الاحتياطية', 'ok');
}

function copyText(text) {
  function fallback() {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); toast('تم نسخ النص', 'ok'); }
    catch (e) { toast('ما قدرنا ننسخ، حدد النص يدوي', 'err'); }
    ta.remove();
  }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(function () { toast('تم نسخ النص', 'ok'); }, fallback);
  } else fallback();
}

/* ---------------- boot ---------------- */

function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('sw.js').catch(function () { /* يشتغل التطبيق حتى لو التسجيل فشل */ });
  });
}

function boot() {
  loadDB();
  __bootPhase = false;
  parseHash();
  render();
  syncShield();
  if (window.__migrated) { window.__migrated = false; toast('تم نقل بيانات دكانك القديمة', 'ok'); }
  window.addEventListener('hashchange', function () {
    if (hashIgnore) { hashIgnore = false; clearTimeout(hashIgnoreTimer); return; }
    if (sheetIsOpen()) { closeSheetDom(); sheetHist = 0; }
    parseHash(); render();
  });
  window.addEventListener('popstate', function () {
    if (histConsume) {
      histConsume = 0;
      clearTimeout(histTimer);
      drainHist();
      return;
    }
    ignoreNextHash();
    if (sheetIsOpen()) { popSheet(); return; }
    navShield = 0;
    applyGo('home');
    return;
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && sheetIsOpen()) { closeSheet(); }
  });
  window.dukkaniBack = appBack;
  registerSW();
  window.addEventListener('offline', function () { toast('ما في شبكة — التطبيق شغال عادي'); });
  window.addEventListener('online', function () { toast('رجعت الشبكة', 'ok'); });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
