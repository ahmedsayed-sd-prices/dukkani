/* دكاني — إدارة الدكان
   تطبيق يعمل بدون إنترنت، وكل البيانات محفوظة على الجهاز. */
'use strict';

/* كود الدكان من الرابط (?c=code أو /c/code/): كل كود له مساحة تخزين لوحده.
   بدون كود، المفاتيح تفضل زي ما هي بالحرف — ما في ترحيل ولا فقد بيانات. */
var CUSTOMER_CODE = (function () {
  var c = '';
  try { c = window.__DUKKANI_CODE__ || ''; } catch (e) {}
  return String(c || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);
})();
var NS = CUSTOMER_CODE ? ('dukkani.c.' + CUSTOMER_CODE + '.') : 'dukkani.';
var KEY = NS + 'db.v1';
/* عقد الترحيل مع غلاف الأندرويد:
   الغلاف يحط بيانات النسخة القديمة في localStorage['dukkani.legacy.v1']
   أو في window.__DUKKANI_LEGACY__ قبل ما يشتغل app.js. التطبيق يتصرف بأمان:
   - لو الدكان الجديد فاضي: ينقل القديم كامل.
   - لو الجديد فيه بيانات: ما يلمسها، يحفظ القديم في 'dukkani.legacy.kept.v1' ويوري تنبيه. */
var LEGACY_KEY = NS + 'legacy.v1';
var KEPT_KEY = NS + 'legacy.kept.v1';
var __bootPhase = true;
var UNITS = ['حبة', 'كيلو', 'كرتون', 'لتر', 'علبة', 'دستة', 'أسطوانة'];
var CURRENCY = 'ج.س';
var SESSION_KEY = NS + 'session.v1';
var PAYS = [
  { v: 'cash', t: 'نقداً' },
  { v: 'card', t: 'بطاقة' },
  { v: 'wallet', t: 'محفظة' },
  { v: 'credit', t: 'آجل' }
];
function payLabel(v) {
  var p = PAYS.filter(function (x) { return x.v === v; })[0];
  return p ? p.t : 'نقداً';
}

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
function money(n) { return num(n) + '\u00a0' + CURRENCY; }
function money0(n) { return num(Math.round(n)) + '\u00a0' + CURRENCY; }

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

var DEFAULT_SHOP = { name: 'السوق الصغير للتوفير', phone: '0123577469' };
var db = null;
var cart = {};              // productId -> qty (session only)
var ui = { q: '', filter: 'all', cat: '', sellQ: '', catSell: '', debtTab: 'debts', debtQ: '', pay: 'cash', creditCustomer: '',
  hq: '', paid: '', custForSale: '', payAmt: '', qprice: null, plMode: 'share', plCust: '', more: {},
  disc: '', discType: 'amount', openCash: '', closeCash: '', shiftNote: '', userPin: '', pendingUser: '',
  bc: '', cardAmt: '', redeemPts: '', stockQty: '', stockReason: '', scanMode: '', vq: '' };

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
  /* اسم الدكان الافتراضي الجديد + رقم الهاتف (مرة واحدة، ولو المستخدم ما غيّرهاش) */
  if (!db.shop) db.shop = {};
  /* v55: اسم المحل اللي المستخدم كتبه هو اللي يفضل بعد إعادة التحميل.
     اسم ورقم الديمو القديم ما يرجعوش أبداً، وأي اسم افتراضي قديم يتحوّل لفراغ
     عشان شاشة الإعداد هي اللي تاخد الاسم الحقيقي. */
  var __nm = String(db.shop.name || '').trim();
  var __ph = String(db.shop.phone || '').trim();
  if (__nm === 'دكان النيل' || __nm === 'دكاني') __nm = '';
  if (__ph === '+249910001001') __ph = '';
  db.shop.name = __nm;
  db.shop.phone = __ph;
  /* v57: اسم المحل المحفوظ في النسخ القديمة بيرجع مرة واحدة.
     جهاز محل قديم اسمه اتمسح في v55/v56 (لأنه كان بيتحسب ديمو) بيرجعلوه اسمه ورقمه،
     والجهاز الجديد تماماً بيفضل فاضي و«دكاني» تفضل بس لما مفيش اسم محفوظ. */
  var __seen57 = !!(db.settings && db.settings.v57Seen);
  if (!db.shop.name && !__seen57 && db.settings && (db.settings.shopDevice || db.settings.shopCode)
      && (db.products || []).length) {
    db.shop.name = DEFAULT_SHOP.name;
    if (!db.shop.phone) db.shop.phone = DEFAULT_SHOP.phone;
  }
  if (db.settings) db.settings.v57Seen = 1;
  (db.customers || []).forEach(function (c) { if (!c.code) c.code = nextCustomerCode(); });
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

/* ---------- المستخدم الحالي والصلاحيات وسجل التدقيق ---------- */

var session = { userId: '' };

function loadSession() {
  try {
    var raw = localStorage.getItem(SESSION_KEY);
    if (raw) { var o = JSON.parse(raw); if (o && o.userId) session.userId = o.userId; }
  } catch (e) {}
  if (!session.userId && db.users && db.users.length) session.userId = db.users[0].id;
}

function saveSession() {
  try { localStorage.setItem(SESSION_KEY, JSON.stringify(session)); } catch (e) {}
}

function currentUser() {
  var u = (db.users || []).filter(function (x) { return x.id === session.userId; })[0];
  return u || (db.users || [])[0] || { id: '', name: 'صاحب الدكان', role: 'manager' };
}

function role() { return currentUser().role || 'manager'; }

/* المدير كل حاجة. المشرف: خصم وتعديل سعر ومخزون وإغلاق وردية. الكاشير: بيع وعملاء وبس. */
function can(what) {
  var r = role();
  if (r === 'manager') return true;
  if (r === 'supervisor') return what !== 'users' && what !== 'deleteProduct' && what !== 'settings';
  return what === 'sell' || what === 'customer' || what === 'shiftOpen';
}

function needPermission(what, label) {
  if (can(what)) return true;
  toast((label || 'العملية دي') + ' محتاجة صلاحية أعلى', 'err');
  return false;
}

function audit(action, detail) {
  if (!db || !Array.isArray(db.audit)) return;
  var u = currentUser();
  db.audit.push({
    id: uid('a'), ts: Date.now(), userId: u.id || '', userName: u.name || '',
    action: action, detail: detail || ''
  });
  if (db.audit.length > 800) db.audit.splice(0, db.audit.length - 800);
}

function openShift() {
  return (db.shifts || []).filter(function (s) { return !s.closedAt; })[0] || null;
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
  try { dismissed = localStorage.getItem(NS + 'legacy.dismissed'); } catch (e) {}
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

/* زرارين الاتصال والواتساب — ظاهرين دايماً، وبيبقوا باهتين لو مفيش رقم */
function contactBtnsHTML(phone) {
  var p = String(phone || '').trim();
  var wa = p ? waNumber(p) : '';
  var off = !p || !wa;
  var out = '';
  out += '<a class="act-btn' + (off ? ' is-off' : '') + '" href="' + (off ? '#' : 'https://wa.me/' + wa) + '"' +
    (off ? ' aria-disabled="true" tabindex="-1"' : ' target="_blank" rel="noopener"') +
    ' aria-label="واتساب">' + icon('wa') + '</a>';
  out += '<a class="act-btn' + (off ? ' is-off' : '') + '" href="' + (off ? '#' : 'tel:' + p) + '"' +
    (off ? ' aria-disabled="true" tabindex="-1"' : '') +
    ' aria-label="اتصال">' + icon('phone') + '</a>';
  return out;
}

/* رقم واتساب بالصيغة الدولية: 0123577469 -> 249123577469 */
function waNumber(raw) {
  var d = String(raw || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.indexOf('00') === 0) d = d.slice(2);
  if (d.charAt(0) === '0') d = '249' + d.slice(1);
  else if (d.length <= 9 && d.indexOf('249') !== 0) d = '249' + d;
  return d;
}

/* كود العميل: قصير وثابت، بيتطبع على بطاقة الولاء والماسح بيلاقيه في شاشة البيع */
function nextCustomerCode() {
  var used = {}, max = 0;
  (db.customers || []).forEach(function (c) {
    if (!c.code) return;
    used[c.code] = 1;
    var m = /^D(\d+)$/.exec(c.code);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  });
  var n = max + 1, code = '';
  do { code = 'D' + ('0000' + n).slice(-4); n++; } while (used[code]);
  return code;
}
function ensureCustomerCode(c) {
  if (!c) return '';
  if (!c.code) { c.code = nextCustomerCode(); saveDB(); }
  return c.code;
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
    try { localStorage.setItem(NS + 'legacy.dismissed', payloadSig(kept)); } catch (e) {}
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
    if (!p.barcode) p.barcode = '';
    p.wholesale = Number(p.wholesale) || 0;
    if (!Array.isArray(p.variants)) p.variants = [];
    p.category = String(p.category || '').trim();
  });
  d.customers.forEach(function (c) {
    c.creditLimit = Number(c.creditLimit) || 0;
    c.points = Number(c.points) || 0;
    if (!c.email) c.email = '';
    if (!c.notes) c.notes = '';
    if (!c.code) c.code = '';
  });
  d.users = (Array.isArray(d.users) && d.users.length) ? d.users : [
    { id: 'u-owner', name: 'صاحب الدكان', pin: '', role: 'manager', active: true }
  ];
  d.audit = Array.isArray(d.audit) ? d.audit : [];
  d.shifts = Array.isArray(d.shifts) ? d.shifts : [];
  d.held = Array.isArray(d.held) ? d.held : [];
  d.stockTakes = Array.isArray(d.stockTakes) ? d.stockTakes : [];
  if (!d.settings.loyalty) d.settings.loyalty = { enabled: true, per: 1000, value: 1 };
  if (!d.settings.lang) d.settings.lang = 'ar';
  d.sales = Array.isArray(d.sales) ? d.sales : [];
  d.customers = Array.isArray(d.customers) ? d.customers : [];
  d.entries = Array.isArray(d.entries) ? d.entries : [];
  d.orders = Array.isArray(d.orders) ? d.orders : [];
  d.expenses = Array.isArray(d.expenses) ? d.expenses : [];
  d.expenses.forEach(function (x) {
    x.amount = Number(x.amount) || 0;
    x.name = String(x.name || '').trim();
    x.note = String(x.note || '').trim();
    if (!x.ts) x.ts = Date.now();
  });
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
  var out = { count: list.length, total: 0, profit: 0, cash: 0, credit: 0, card: 0, wallet: 0, disc: 0 };
  list.forEach(function (s) {
    out.total += s.total; out.profit += s.profit;
    out.disc += Number(s.discount) || 0;
    if (s.pay === 'credit') out.credit += s.total;
    else if (s.pay === 'card') out.card += s.total;
    else if (s.pay === 'wallet') out.wallet += s.total;
    else out.cash += s.total;
  });
  out.exp = 0;
  (db.expenses || []).forEach(function (x) { if (dayKey(x.ts) === k) out.exp += Number(x.amount) || 0; });
  out.net = out.profit - out.exp;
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
  return db.products.filter(function (p) { return !p.service && stockState(p) !== 'ok'; })
    .sort(function (a, b) { return (a.qty / (a.min || 1)) - (b.qty / (b.min || 1)); });
}
/* ---------------- render: shell & router ---------------- */

function renderAdmin() {
  var main = document.getElementById('main');
  var html = '';
  switch (route.name) {
    case 'products': html = viewProducts(); break;
    case 'sell': html = viewSell(); break;
    case 'debts': html = viewDebts(); break;
    case 'customer': html = viewCustomer(route.param); break;
    case 'reports': html = viewReports(); break;
    case 'more': html = viewMore(); break;
    default: html = viewHome();
  }
  window.__renders = (window.__renders || 0) + 1;
  var rkey = route.name + ':' + (route.param || '');
  var routeChanged = rkey !== lastRenderKey;
  lastRenderKey = rkey;
  main.innerHTML = html;
  if (window.__flashCust) {
    setTimeout(function () {
      var el = document.querySelector('.list-row.flash');
      if (el) el.classList.remove('flash');
      window.__flashCust = '';
    }, 2600);
  }
  markTabs();
  if (typeof updateReqBadge === 'function') { try { updateReqBadge(); } catch (e) {} }
  if (routeChanged) window.scrollTo(0, 0);
  var t = document.getElementById('shopNameTop');
  if (t) t.textContent = db.shop.name || DEFAULT_SHOP.name;
  var sub = document.getElementById('shopSubTop');
  if (sub) sub.textContent = 'نظام إدارة المحل والمبيعات';
  var cbn = document.getElementById('cbName');
  if (cbn) cbn.textContent = db.shop.name || DEFAULT_SHOP.name;
  var cbp = document.getElementById('cbPhone');
  if (cbp) cbp.textContent = db.shop.phone || '';
  var cbc = document.getElementById('cbCall');
  if (cbc) cbc.setAttribute('href', 'tel:' + (db.shop.phone || ''));
  var cbw = document.getElementById('cbWa');
  if (cbw) cbw.setAttribute('href', 'https://wa.me/' + waNumber(db.shop.phone));
  main.classList.toggle('with-cart', route.name === 'sell' && cartLines().length > 0);
}

function render() { renderAdmin(); }

function markTabs() {
  var map = { home: 'home', products: 'products', sell: 'sell', debts: 'debts', customer: 'debts', reports: 'more', more: 'more' };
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

var lastRenderKey = '';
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
function parentRoute() {
  if (route.name === 'customer') return 'debts';
  return 'home';
}

function appBack() {
  if (sheetIsOpen()) { closeSheet(); return 'sheet'; }
  if (route.name === 'home') return 'root';
  applyGo(parentRoute(), '');
  return 'screen';
}

function parseHash() {
  var h = (location.hash || '#/home').replace(/^#\/?/, '');
  var parts = h.split('/');
  var name = parts[0] || 'home';
  var known = ['home', 'products', 'sell', 'debts', 'reports', 'customer', 'more'];
  if (known.indexOf(name) < 0) name = 'home';
  route = { name: name, param: parts[1] || '' };
}

/* ---------------- الوردية ---------------- */

function shiftCashSales(sh) {
  if (!sh) return 0;
  return db.sales.filter(function (x) { return x.shiftId === sh.id && x.pay === 'cash'; })
    .reduce(function (a, x) { return a + (Number(x.total) || 0); }, 0);
}

function shiftOpenSheet() {
  if (openShift()) { toast('في وردية مفتوحة بالفعل', 'err'); return; }
  var h = sheetHead('فتح وردية');
  h += '<div class="sheet-body">';
  h += '<p class="muted" style="font-size:13.5px">اكتب النقدية اللي في الصندوق الآن قبل أول بيع.</p>';
  h += '<div class="field" id="f-opencash"><label for="i-opencash">نقدية بداية الوردية</label>' +
    '<input id="i-opencash" type="text" inputmode="none" readonly value="' + esc(ui.openCash) + '" placeholder="0">' +
    '<span class="err">مبلغ غير صحيح</span></div>';
  h += '<div class="pay-chips">' +
    '<button data-act="open-add" data-val="1000">+1,000</button>' +
    '<button data-act="open-add" data-val="5000">+5,000</button>' +
    '<button data-act="open-clear">مسح</button></div>';
  h += keypadHTML('i-opencash', '');
  h += '</div><div class="sheet-actions">' +
    '<button class="btn btn-primary btn-block" data-act="open-shift-save">' + icon('check') + 'فتح الوردية</button>' +
    '<button class="btn btn-block" data-act="close-sheet">إلغاء</button></div>';
  openSheet(h);
}

function shiftOpenSave() {
  var v = parseNum(ui.openCash);
  if (isNaN(v) || v < 0) { var f = document.getElementById('f-opencash'); if (f) f.classList.add('invalid'); return; }
  var u = currentUser();
  db.shifts.push({
    id: uid('sh'), userId: u.id || '', userName: u.name || '',
    openedAt: Date.now(), openingCash: v, closedAt: 0, closingCash: null, expected: null, note: ''
  });
  audit('shift-open', 'فتح وردية · بداية ' + money0(v));
  saveDB();
  ui.openCash = '';
  closeSheet();
  render();
  toast('الوردية مفتوحة · بداية ' + money0(v), 'ok');
}

function shiftCloseSheet() {
  var sh = openShift();
  if (!sh) { toast('ما في وردية مفتوحة', 'err'); return; }
  if (!needPermission('shiftClose', 'إغلاق الوردية')) return;
  var cash = shiftCashSales(sh);
  var expected = Math.round((sh.openingCash + cash) * 100) / 100;
  var salesN = db.sales.filter(function (x) { return x.shiftId === sh.id; }).length;
  var h = sheetHead('تسليم وإغلاق الوردية');
  h += '<div class="sheet-body">';
  h += '<div class="calc-line"><span>بداية الوردية</span><b>' + money0(sh.openingCash) + '</b></div>';
  h += '<div class="calc-line"><span>مبيعات نقدية (' + salesN + ' فاتورة)</span><b>' + money0(cash) + '</b></div>';
  h += '<div class="calc-line"><span>المفروض في الصندوق</span><b>' + money0(expected) + '</b></div>';
  h += '<div class="field" id="f-closecash"><label for="i-closecash">النقدية المعدودة</label>' +
    '<input id="i-closecash" type="text" inputmode="none" readonly value="' + esc(ui.closeCash) + '" placeholder="' + num(Math.round(expected)) + '">' +
    '<span class="err">مبلغ غير صحيح</span></div>';
  h += '<div class="pay-chips">' +
    '<button data-act="close-exact">زي المفروض</button>' +
    '<button data-act="close-clear">مسح</button></div>';
  h += keypadHTML('i-closecash', '');
  h += '<div class="field"><label for="i-shiftnote">ملاحظة (اختياري)</label>' +
    '<input id="i-shiftnote" value="' + esc(ui.shiftNote) + '" placeholder="مثال: تسليم للمالك"></div>';
  h += '<div class="calc-line" id="shift-diff">' + shiftDiffHTML(expected) + '</div>';
  h += '</div><div class="sheet-actions">' +
    '<button class="btn btn-primary btn-block" data-act="close-shift-save">' + icon('check') + 'تسليم وإغلاق</button>' +
    '<button class="btn btn-block" data-act="close-sheet">إلغاء</button></div>';
  openSheet(h);
}

function shiftDiffHTML(expected) {
  var v = parseNum(ui.closeCash);
  if (isNaN(v)) return '<span>الفرق</span><b>—</b>';
  var d = Math.round((v - expected) * 100) / 100;
  if (d === 0) return '<span>الفرق</span><b style="color:var(--ok)">مطابق</b>';
  return '<span>' + (d > 0 ? 'زيادة' : 'نقص') + '</span><b style="color:' + (d > 0 ? 'var(--ok)' : 'var(--red)') + '">' + money0(Math.abs(d)) + '</b>';
}

function shiftCloseSave() {
  var sh = openShift();
  if (!sh) return;
  var v = parseNum(ui.closeCash);
  if (isNaN(v) || v < 0) { var f = document.getElementById('f-closecash'); if (f) f.classList.add('invalid'); return; }
  var noteEl = document.getElementById('i-shiftnote');
  var cash = shiftCashSales(sh);
  var expected = Math.round((sh.openingCash + cash) * 100) / 100;
  sh.closedAt = Date.now();
  sh.closingCash = v;
  sh.expected = expected;
  sh.note = noteEl ? noteEl.value.trim() : '';
  audit('shift-close', 'إغلاق وردية · المفروض ' + money0(expected) + ' · المعدود ' + money0(v) + ' · فرق ' + money0(v - expected));
  saveDB();
  ui.closeCash = '';
  ui.shiftNote = '';
  closeSheet();
  render();
  var d = Math.round((v - expected) * 100) / 100;
  toast(d === 0 ? 'الوردية اتقفلت · الصندوق مطابق' : (d > 0 ? 'الوردية اتقفلت · زيادة ' + money0(d) : 'الوردية اتقفلت · نقص ' + money0(Math.abs(d))), d === 0 ? 'ok' : '');
}

/* ---------------- الموظفون ---------------- */

var ROLE_LABEL = { manager: 'مدير', supervisor: 'مشرف', cashier: 'كاشير' };
var AUDIT_LABEL = { sale: 'بيع', price: 'سعر', 'product-add': 'صنف جديد', 'product-del': 'حذف صنف',
  'shift-open': 'فتح وردية', 'shift-close': 'إغلاق وردية', 'user-save': 'موظف', 'user-delete': 'حذف موظف',
  'stock': 'مخزون', 'pay': 'سداد', 'order': 'طلب', 'import': 'استعادة', 'settings': 'إعدادات', 'cust-save': 'عميل' };

function usersSheet() {
  var h = sheetHead('الموظفون والصلاحيات');
  h += '<div class="sheet-body">';
  var u = currentUser();
  h += '<div class="calc-line"><span>المستخدم الحالي</span><b>' + esc(u.name) + ' · ' + (ROLE_LABEL[u.role] || 'مدير') + '</b></div>';
  h += '<div class="card list">';
  (db.users || []).forEach(function (x) {
    h += '<div class="list-row row-actions">';
    h += '<button class="row-main" data-act="edit-user" data-id="' + x.id + '">';
    h += '<span class="thumb">' + esc((x.name || '؟').slice(0, 1)) + '</span>';
    h += '<span class="grow"><span class="t">' + esc(x.name) + (x.id === u.id ? ' · الحالي' : '') + '</span>' +
      '<span class="s">' + (ROLE_LABEL[x.role] || 'كاشير') + (x.pin ? ' · له PIN' : ' · بدون PIN') + '</span></span>';
    h += '<span class="end"><span class="mini-ico">' + icon('edit') + '</span></span></button>';
    if ((db.users || []).length > 1) {
      h += '<button class="row-pay" data-act="del-user" data-id="' + x.id + '">حذف</button>';
    }
    h += '</div>';
  });
  h += '</div>';
  h += '<button class="btn btn-quiet btn-block" data-act="new-user">' + icon('plus') + 'موظف جديد</button>';
  h += '<button class="btn btn-quiet btn-block" data-act="switch-user">تبديل المستخدم</button>';
  h += '<button class="btn btn-block" data-act="close-sheet">إغلاق</button>';
  h += '</div>';
  openSheet(h);
}

function userFormSheet(id) {
  if (!needPermission('users', 'إدارة الموظفين')) return;
  var u = id ? (db.users || []).filter(function (x) { return x.id === id; })[0] : null;
  var isNew = !u;
  u = u || { name: '', pin: '', role: 'cashier' };
  var h = sheetHead(isNew ? 'موظف جديد' : 'تعديل الموظف');
  h += '<div class="sheet-body">';
  h += '<div class="field" id="f-uname"><label for="i-uname">الاسم</label>' +
    '<input id="i-uname" value="' + esc(u.name) + '" placeholder="اسم الموظف" autocomplete="off">' +
    '<span class="err">اكتب الاسم</span></div>';
  h += '<div class="field"><label for="i-upin">PIN (٤ أرقام، اختياري)</label>' +
    '<input id="i-upin" inputmode="numeric" maxlength="6" value="' + esc(u.pin || '') + '" placeholder="••••">' +
    '<span class="hint">لو حطيته، الموظف لازم يدخله عشان يفتح التطبيق باسمه.</span></div>';
  h += '<div class="field"><label for="i-urole">الصلاحية</label><select id="i-urole">' +
    ['cashier', 'supervisor', 'manager'].map(function (r) {
      return '<option value="' + r + '"' + (u.role === r ? ' selected' : '') + '>' + ROLE_LABEL[r] + '</option>';
    }).join('') + '</select></div>';
  h += '<p class="muted" style="font-size:13px">الكاشير: بيع وعملاء بس. المشرف: كمان خصم وتعديل سعر ومخزون وإغلاق وردية. المدير: كل حاجة.</p>';
  h += '</div><div class="sheet-actions">' +
    '<button class="btn btn-primary btn-block" data-act="save-user" data-id="' + (id || '') + '">' + icon('check') + 'حفظ</button>' +
    '<button class="btn btn-block" data-act="close-sheet">إلغاء</button></div>';
  openSheet(h, { window: true });
}

function saveUser(id) {
  var nameEl = document.getElementById('i-uname');
  var name = (nameEl.value || '').trim();
  if (!name) { document.getElementById('f-uname').classList.add('invalid'); return; }
  var pin = (document.getElementById('i-upin').value || '').replace(/\D/g, '');
  var r = document.getElementById('i-urole').value;
  if (id) {
    var u = db.users.filter(function (x) { return x.id === id; })[0];
    if (!u) return;
    u.name = name; u.pin = pin; u.role = r;
  } else {
    db.users.push({ id: uid('u'), name: name, pin: pin, role: r, active: true });
  }
  audit('user-save', (id ? 'تعديل موظف: ' : 'موظف جديد: ') + name + ' · ' + (ROLE_LABEL[r] || r));
  saveDB();
  closeSheet();
  usersSheet();
  toast('تم حفظ الموظف', 'ok');
}

function deleteUser(id) {
  if (!needPermission('users', 'حذف موظف')) return;
  if ((db.users || []).length <= 1) { toast('لازم يفضل موظف واحد على الأقل', 'err'); return; }
  var u = db.users.filter(function (x) { return x.id === id; })[0];
  db.users = db.users.filter(function (x) { return x.id !== id; });
  if (session.userId === id) { session.userId = db.users[0].id; saveSession(); }
  audit('user-delete', 'حذف موظف: ' + (u ? u.name : id));
  saveDB();
  usersSheet();
  toast('اتحذف', 'ok');
}

function switchUserSheet() {
  var h = sheetHead('تبديل المستخدم');
  h += '<div class="sheet-body"><div class="card list">';
  (db.users || []).forEach(function (x) {
    h += '<button class="list-row" data-act="pick-user" data-id="' + x.id + '">' +
      '<span class="thumb">' + esc((x.name || '؟').slice(0, 1)) + '</span>' +
      '<span class="grow"><span class="t">' + esc(x.name) + '</span><span class="s">' + (ROLE_LABEL[x.role] || 'كاشير') + '</span></span>' +
      '<span class="end"><span class="amt">' + (x.id === session.userId ? 'الحالي' : 'دخول') + '</span></span></button>';
  });
  h += '</div><button class="btn btn-block" data-act="close-sheet">إلغاء</button></div>';
  openSheet(h, { window: true });
}

function pickUser(id) {
  var u = (db.users || []).filter(function (x) { return x.id === id; })[0];
  if (!u) return;
  if (u.pin) { ui.pendingUser = id; ui.userPin = ''; pinSheet(); return; }
  session.userId = id;
  saveSession();
  closeSheet();
  render();
  toast('أهلاً ' + u.name, 'ok');
}

function pinSheet() {
  var u = (db.users || []).filter(function (x) { return x.id === ui.pendingUser; })[0];
  var h = sheetHead('PIN — ' + esc(u ? u.name : ''));
  h += '<div class="sheet-body">';
  h += '<div class="field"><label for="i-pin">اكتب الرقم السري</label>' +
    '<input id="i-pin" type="password" inputmode="numeric" maxlength="6" value="" autocomplete="off">' +
    '<span class="err">PIN غلط</span></div>';
  h += '</div><div class="sheet-actions">' +
    '<button class="btn btn-primary btn-block" data-act="pin-ok">دخول</button>' +
    '<button class="btn btn-block" data-act="close-sheet">إلغاء</button></div>';
  openSheet(h);
}

function pinOk() {
  var el = document.getElementById('i-pin');
  var u = (db.users || []).filter(function (x) { return x.id === ui.pendingUser; })[0];
  if (!el || !u) return;
  if ((el.value || '').replace(/\D/g, '') !== String(u.pin)) {
    el.closest('.field').classList.add('invalid');
    return;
  }
  session.userId = u.id;
  saveSession();
  ui.pendingUser = '';
  closeSheet();
  render();
  toast('أهلاً ' + u.name, 'ok');
}

/* ---------------- سجل التدقيق ---------------- */

function auditSheet() {
  var list = (db.audit || []).slice().reverse().slice(0, 120);
  var h = sheetHead('سجل التدقيق');
  h += '<div class="sheet-body">';
  if (!list.length) {
    h += '<div class="card empty">' + icon('book') + 'ما في عمليات مسجّلة بعد.</div>';
  } else {
    h += '<div class="card list">';
    list.forEach(function (a) {
      h += '<div class="list-row"><span class="grow"><span class="t wrap">' + esc(a.detail || a.action) + '</span>' +
        '<span class="s">' + esc(AUDIT_LABEL[a.action] || a.action) + ' · ' + esc(a.userName || '') + ' · ' +
        arDateShort(a.ts) + ' ' + arTime(a.ts) + '</span></span></div>';
    });
    h += '</div>';
  }
  h += '<button class="btn btn-block" data-act="close-sheet">إغلاق</button>';
  h += '</div>';
  openSheet(h);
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
  if (typeof requestsSectionHTML === 'function') h += requestsSectionHTML();
  var sh = openShift();
  h += '<div class="search">' + icon('search') +
    '<input type="search" placeholder="دوّر: صنف · عميل · رقم فاتورة · باركود" value="' + esc(ui.hq || '') + '" data-input="q-home" autocomplete="off">' +
    (ui.hq ? '<button class="clr" data-act="clear-hq" aria-label="مسح">' + icon('x') + '</button>' : '') + '</div>';
  h += '<div id="home-search">' + (ui.hq ? homeSearchHTML() : '') + '</div>';
  /* v35: بحث واحد في الرئيسية — صنف أو عميل أو رقم فاتورة أو باركود */


  /* الدرج: مبيعات اليوم في المقدمة */
  var debtors = db.customers.filter(function (c) { return balanceOf(c.id) > 0; }).length;
  h += '<section class="counter">';
  h += '<div class="counter-top"><span class="counter-lbl">مبيعات اليوم</span><span class="counter-pill">' + num(st.count) + ' فاتورة</span></div>';
  if (sh) {
    var inDrawer = Math.round((sh.openingCash + shiftCashSales(sh)) * 100) / 100;
    h += '<div class="shift-line">وردية مفتوحة · في الصندوق ' + money0(inDrawer) + '</div>';
  }
  h += '<div class="counter-val"><span class="num">' + num(Math.round(st.total)) + '</span><small>' + CURRENCY + '</small></div>';
  h += '<div class="counter-row">';
  h += '<div class="crt"><span>ربح اليوم</span><b class="num">' + num(Math.round(st.profit)) + '</b><i>بعد سعر الشراء</i></div>';
  h += '<div class="crt"><span>ديون عند الناس</span><b class="num">' + num(Math.round(debts)) + '</b><i>' + num(debtors) + ' عميل</i></div>';
  h += '<div class="crt"><span>أصناف ناقصة</span><b class="num">' + num(low.length) + '</b><i>' + num(orders.length) + ' طلب معلّق</i></div>';
  h += '</div></section>';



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

    h += '</section>';
  }

  var lbTs = Number((db.settings || {}).lastBackupTs) || 0;
  var lbOld = !lbTs || (Date.now() - lbTs > 7 * 864e5);
  h += '<div class="card list" style="margin-bottom:14px"><button class="list-row" data-act="export">' +
    '<span class="thumb' + (lbOld ? ' amber' : '') + '">' + icon('download') + '</span>' +
    '<span class="grow"><span class="t">نسخة احتياطية</span><span class="s">' +
    (lbTs ? 'آخر نسخة ' + arDateShort(lbTs) + ' · ' + arTime(lbTs) : 'ما عملت نسخة احتياطية بعد') +
    '</span></span><svg class="chev"><use href="#i-chev"/></svg></button></div>';
  /* low stock */
  if (low.length) {
  h += '<div class="h-sec"><span>أصناف لازم تشتريها</span></div>';
    h += '<div class="card list">';
    low.slice(0, 3).forEach(function (p) {
      h += '<button class="prod-row" data-act="edit-product" data-id="' + p.id + '">';
      h += '<span class="thumb ' + (stockState(p) === 'out' ? 'red' : 'amber') + '">' + icon(stockState(p) === 'out' ? 'x' : 'alert') + '</span>';
      h += '<span class="info"><span class="name">' + esc(p.name) + '</span><span class="meta">' + esc(p.unit) + ' · سعر البيع ' + money0(p.sell) + '</span></span>';
      h += '<span class="price"><span class="pill ' + (stockState(p) === 'out' ? 'out' : 'low') + '">' + stockLabel(p) + '</span>' +
        '<span class="restock" data-act="quick-restock" data-id="' + p.id + '">+10</span></span>';
      h += '</button>';
    });
    h += '</div>';
  }

  /* recent sales */
  if (db.products.length || recent.length) {
  h += '<div class="h-sec"><span>آخر المبيعات</span>' +
    (recent.length ? '<button class="h-lnk" data-act="undo-sale-sheet">تراجع عن آخر بيع</button>' : '') + '</div>';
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

/* v35: تراجع عن آخر بيع + أصناف اتباعت قريب */
function lastSale() {
  var arr = db.sales.slice().sort(function (a, b) { return b.ts - a.ts; });
  return arr[0] || null;
}
function recentSoldProducts(n) {
  var seen = {}, out = [];
  db.sales.slice().sort(function (a, b) { return b.ts - a.ts; }).forEach(function (s) {
    (s.items || []).forEach(function (i) {
      if (out.length >= n || seen[i.id]) return;
      var p = productById(i.id);
      if (!p || p.gas) return;
      seen[i.id] = 1; out.push(p);
    });
  });
  return out;
}
function undoLastSaleSheet() {
  var s = lastSale();
  if (!s) { toast('ما في فاتورة تترجع', 'err'); return; }
  var names = (s.items || []).map(function (i) { return i.name; }).join('، ');
  var h = sheetHead('تراجع عن بيع');
  h += '<div class="sheet-body">';
  h += '<div class="card list" style="margin-bottom:12px">' +
    '<div class="list-row"><span class="grow"><span class="t">فاتورة <span dir="ltr" class="iso">' + s.no + '</span></span>' +
    '<span class="s">' + arDateShort(s.ts) + ' · ' + arTime(s.ts) + '</span></span>' +
    '<span class="end"><span class="amt">' + money0(s.total) + '</span></span></div>' +
    '<div class="list-row"><span class="grow"><span class="t">' + esc(names) + '</span>' +
    '<span class="s">' + payLabel(s.pay) + (s.customerId ? ' · ' + esc((customerById(s.customerId) || {}).name || '') : '') + '</span></span></div></div>';
  h += '<p class="hint">هنرجّع الكميات للمخزون ونلغي الفاتورة' +
    (s.pay === 'credit' ? ' وديْنها' : '') + (s.earnPts ? ' ونشيل نقاط الولاء' : '') + '. ما ينفعش بعد كده.</p>';
  h += '<button class="btn btn-primary btn-block" data-act="undo-last-sale-yes" data-id="' + s.id + '">' + icon('check') + 'أيوه، ارجع الفاتورة</button>';
  h += '<button class="btn btn-quiet btn-block" data-act="close-sheet">إلغاء</button>';
  h += '</div>';
  openSheet(h);
}
function undoLastSaleYes(saleId) {
  var idx = -1;
  for (var i = 0; i < db.sales.length; i++) if (db.sales[i].id === saleId) { idx = i; break; }
  if (idx < 0) { toast('الفاتورة مش موجودة', 'err'); return; }
  var s = db.sales[idx];
  (s.items || []).forEach(function (it) {
    var p = productById(it.id);
    if (!p) return;
    if (it.vid) {
      var v = variantById(p, it.vid);
      if (v) v.qty = Math.round((Number(v.qty) + Number(it.qty)) * 100) / 100;
    } else {
      p.qty = Math.round((Number(p.qty) + Number(it.qty)) * 100) / 100;
    }
  });
  db.entries = db.entries.filter(function (e) { return e.saleId !== s.id; });
  if (s.customerId) {
    var cu = customerById(s.customerId);
    if (cu) cu.points = Math.max(0, Math.round((Number(cu.points) || 0) - (Number(s.earnPts) || 0) + (Number(s.redeemPts) || 0)));
  }
  db.sales.splice(idx, 1);
  audit('undo-sale', 'رجّع فاتورة ' + s.no + ' · ' + money0(s.total));
  clearCaches();
  saveDB();
  closeSheet();
  ui.negOk = false;
  render();
  toast('اترجعت فاتورة ' + s.no + ' ورجعت الكميات', 'ok');
}

function homeSearchHTML() {
  var raw = (ui.hq || '').trim();
  if (!raw) return '';
  var q = normAr(raw);
  var prods = db.products.filter(function (p) { return normAr(p.name).indexOf(q) >= 0; }).slice(0, 8);
  var custs = db.customers.filter(function (c) {
    return normAr(c.name).indexOf(q) >= 0 || (c.phone && String(c.phone).replace(/\D/g, '').indexOf(raw.replace(/\D/g, '') || '\u0000') >= 0);
  }).slice(0, 6);
  var digits = raw.replace(/\D/g, '');
  var invs = digits ? db.sales.filter(function (s) { return String(s.no).indexOf(digits) >= 0; })
    .sort(function (a, b) { return b.ts - a.ts; }).slice(0, 5) : [];
  var byCode = null;
  try { byCode = findByBarcode(raw); } catch (e) { byCode = null; }
  if (byCode && !prods.some(function (p) { return p.id === byCode.id; })) prods = [byCode].concat(prods).slice(0, 8);
  if (!prods.length && !custs.length && !invs.length) {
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
  if (invs.length) {
    h += '<div class="h-sec"><span>فواتير</span></div><div class="card list">';
    invs.forEach(function (s) {
      h += '<button class="list-row" data-act="open-sale" data-id="' + s.id + '">' +
        '<span class="thumb' + (s.pay === 'credit' ? ' amber' : '') + '">' + icon('book') + '</span>' +
        '<span class="grow"><span class="t">فاتورة <span dir="ltr" class="iso">' + s.no + '</span></span>' +
        '<span class="s">' + arDateShort(s.ts) + ' · ' + payLabel(s.pay) + '</span></span>' +
        '<span class="end"><span class="amt">' + money0(s.total) + '</span></span></button>';
    });
    h += '</div>';
  }
  if (prods.length) {
    h += '<div class="h-sec"><span>أصناف</span></div><div class="card list">';
    prods.forEach(function (p) {
      var s = stockState(p);
      h += '<button class="prod-row" data-act="edit-product" data-id="' + p.id + '">';
      h += '<span class="thumb" style="' + (p.service ? 'background:#EDF1F7;color:#1B2540' : '') + '">' + icon(p.service ? 'book' : (p.gas ? 'flame' : 'box')) + '</span>';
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
  h += '<div class="seg" role="group">' + segBtn('all', 'الكل') + segBtn('low', 'ناقصة') + segBtn('out', 'نفدت') + segBtn('svc', 'خدمات') + segBtn('nobc', 'بلا باركود') + '</div>';
  h += catChipsHTML(ui.cat, 'cat');
  h += '<div class="sort-row">' +
    '<button class="sort-chip" data-act="prod-sort" data-val="name" aria-pressed="' + ((ui.psort || 'name') === 'name') + '">الاسم</button>' +
    '<button class="sort-chip" data-act="prod-sort" data-val="low" aria-pressed="' + (ui.psort === 'low') + '">الأقل كمية</button>' +
    '<button class="sort-chip" data-act="prod-sort" data-val="price" aria-pressed="' + (ui.psort === 'price') + '">الأغلى</button>' +
    '<button class="sort-chip" data-act="prod-sort" data-val="last" aria-pressed="' + (ui.psort === 'last') + '">آخر بيع</button>' +
    '</div>';
  h += '<div class="row-2" style="margin-top:2px">';
  h += '<button class="btn btn-quiet" data-act="import-products">' + icon('upload') + 'استيراد CSV</button>';
  h += '<button class="btn btn-quiet" data-act="export-products">' + icon('download') + 'تصدير CSV</button>';
  h += '</div>';
  h += '<div class="row-2" style="margin-top:8px">';
  h += '<button class="btn btn-quiet" data-act="print-stock">' + icon('print') + 'قائمة الأسعار</button>';
  h += '<button class="btn btn-quiet" data-act="labels">' + icon('print') + 'ملصقات الباركود</button>';
  h += '</div>';
  h += '<div id="products-list">' + productsListHTML() + '</div>';
  h += '<input type="file" id="csv-file" accept=".csv,text/csv" hidden>';
  h += '<button class="fab" data-act="new-product">' + icon('plus') + 'صنف جديد</button>';
  return h;
}

/* تصنيفات الأصناف: بتتجمع من الأصناف نفسها — ما في جدول تصنيفات منفصل */
function allCats() {
  var seen = {}, out = [];
  (db.products || []).forEach(function (p) {
    var c = String(p.category || '').trim();
    if (c && !seen[c]) { seen[c] = 1; out.push(c); }
  });
  return out.sort(function (a, b) { return a.localeCompare(b, 'ar'); });
}
function catsList() {
  return allCats().map(function (c) { return '<option value="' + esc(c) + '"></option>'; }).join('');
}
function catChipsHTML(cur, actName) {
  var cats = allCats();
  if (!cats.length) return '';
  var h = '<div class="cat-row">';
  h += '<button class="cat-chip' + (!cur ? ' on' : '') + '" data-act="' + actName + '" data-val="">الكل</button>';
  cats.forEach(function (c) {
    h += '<button class="cat-chip' + (cur === c ? ' on' : '') + '" data-act="' + actName + '" data-val="' + esc(c) + '">' + esc(c) + '</button>';
  });
  return h + '</div>';
}

function segBtn(val, label) {
  return '<button data-act="filter" data-val="' + val + '" aria-pressed="' + (ui.filter === val) + '">' + label + '</button>';
}

function filteredProducts() {
  var q = normAr(ui.q);
  return db.products.filter(function (p) {
    if (ui.cat && String(p.category || '') !== ui.cat) return false;
    if (ui.filter === 'svc') return !!p.service;
    if (ui.filter === 'nobc') return !p.service && !p.barcode;
    if (p.service && ui.filter !== 'all') return false;
    if (ui.filter === 'low' && stockState(p) === 'ok') return false;
    if (ui.filter === 'out' && stockState(p) !== 'out') return false;
    if (q && normAr(p.name).indexOf(q) < 0) return false;
    return true;
  }).sort(function (a, b) {
    var ps = ui.psort || 'name';
    if (ps === 'low') return (Number(a.qty) || 0) - (Number(b.qty) || 0);
    if (ps === 'price') return (Number(b.sell) || 0) - (Number(a.sell) || 0);
    if (ps === 'last') {
      var lm = lastSaleMap();
      return (lm[b.id] || 0) - (lm[a.id] || 0);
    }
    if (ui.filter === 'all') {
      var sa = stockState(a) === 'ok' ? 1 : 0, sb = stockState(b) === 'ok' ? 1 : 0;
      if (sa !== sb) return sa - sb;
    }
    return a.name.localeCompare(b.name, 'ar');
  });
}

function lastSaleMap() {
  var m = {};
  (db.sales || []).forEach(function (sl) {
    (sl.items || []).forEach(function (it) {
      if (!m[it.id] || sl.ts > m[it.id]) m[it.id] = sl.ts;
    });
  });
  return m;
}
function productsListHTML() {
  var list = filteredProducts();
  var lastMap = lastSaleMap();
  if (!list.length) {
    return '<div class="card empty">' + icon('box') + (db.products.length
      ? 'ما في صنف بهذا الاسم.<br>تقدر تضيفه من زر «صنف جديد».'
      : 'ما في أصناف بعد.<br>ابدأ بإضافة أول صنف في دكانك.') + '</div>';
  }
  var cap = ui.more.prod ? list.length : 60;
  var h = '<div class="card list">';
  list.slice(0, cap).forEach(function (p) {
    var s = productStockState(p);
    h += '<button class="prod-row" data-act="edit-product" data-id="' + p.id + '">';
    h += '<span class="thumb' + (p.service ? ' svc' : (s === 'ok' ? '' : (s === 'out' ? ' red' : ' amber'))) + '">' + icon(p.service ? 'book' : (p.gas ? 'flame' : 'box')) + '</span>';
    h += '<span class="info"><span class="name">' + esc(p.name) + '</span>';
    h += '<span class="meta">' + (p.service ? 'خدمة · بدون مخزون' : esc(p.unit) + ' · شراء ' + num(p.buy)) +
      (lastMap[p.id] ? ' · آخر بيع ' + arDateShort(lastMap[p.id]) : ' · ما اتباع') + '</span></span>';
    h += '<span class="price"><span class="qstep"><i class="qs" data-act="qty-minus" data-id="' + p.id + '">−</i>' +
      '<i class="qs" data-act="qty-plus" data-id="' + p.id + '">+</i>' +
      '<i class="qs svc-tgl" data-act="toggle-service" data-id="' + p.id + '" title="خدمة/بضاعة">' + (p.service ? 'خ' : 'ب') + '</i></span>' +
      '<span class="p" data-act="quick-price" data-id="' + p.id + '">' + num(p.sell) + '<small>' + CURRENCY + '</small>' + icon('edit', 'pen') + '</span>' +
      '<span class="q"><span class="pill ' + (p.service ? 'ok' : (s === 'ok' ? 'ok' : (s === 'out' ? 'out' : 'low'))) + '">' +
      (p.service ? 'خدمة' : (hasVariants(p) ? (s === 'out' ? 'نفدت' : 'باقي ' + num(totalQty(p)) + ' ' + esc(p.unit)) : stockLabel(p))) +
      '</span></span></span>';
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
  if (!ui.sellQ) {
    var recs = recentSoldProducts(6);
    if (recs.length) {
      h += '<div class="qs-row">';
      recs.forEach(function (p) {
        h += '<button class="qs-chip" data-act="add-cart" data-id="' + p.id + '">' + esc(p.name) + '</button>';
      });
      h += '</div>';
    }
  }
  h += '<div class="row-2" style="margin-bottom:8px">' +
    '<button class="btn btn-quiet" data-act="scan">' + icon('search') + 'مسح باركود</button>' +
    '<button class="btn btn-quiet" data-act="held">' + icon('book') + 'فواتير معلّقة</button></div>';
  h += catChipsHTML(ui.catSell, 'cat-sell');
  h += '<div class="search">' + icon('search') +
    '<input id="q-sell" type="search" placeholder="دوّر على صنف" value="' + esc(ui.sellQ) + '" data-input="q-sell" autocomplete="off">' +
    (ui.sellQ ? '<button class="clr" data-act="clear-sell-q" aria-label="مسح">' + icon('x') + '</button>' : '') + '</div>';
  var cs = ui.custForSale ? customerById(ui.custForSale) : null;
  h += '<div class="sell-cust-row">';
  h += '<button class="cust-chip' + (cs ? ' on' : '') + '" data-act="pick-customer">' + icon('user') +
    '<span>' + (cs ? 'الفاتورة على اسم <b>' + esc(cs.name) + '</b>' : 'أضف عميل للفاتورة') + '</span>' +
    (cs ? '<i class="chip-x" data-act="clear-cust" aria-label="شيل العميل">' + icon('x') + '</i>' : '') +
    '</button>';
  if (cs) h += contactBtnsHTML(cs.phone);
  h += '</div>';
  var __recent = (db.customers || []).slice().sort(function (a, b) {
    return (Number(b.lastSeen) || Number(b.createdAt) || 0) - (Number(a.lastSeen) || Number(a.createdAt) || 0);
  }).slice(0, 4);
  if (__recent.length) {
    h += '<div class="recent-cust"><span class="rc-lbl">آخر عملاء</span>' +
      __recent.map(function (c) {
        return '<button class="rc-chip' + (ui.custForSale === c.id ? ' on' : '') + '" data-act="choose-cust" data-id="' + c.id + '">' +
          esc(c.name) + '</button>';
      }).join('') + '</div>';
  }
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
  var list = db.products.filter(function (p) {
    if (ui.catSell && String(p.category || '') !== ui.catSell) return false;
    return !q || normAr(p.name).indexOf(q) >= 0;
  });
  var sold = lastSoldMap();
  list.sort(function (a, b) {
    var sa = sold[a.id] || 0, sb = sold[b.id] || 0;
    if (sa !== sb) return sb - sa;                       /* اللي اتباع قريب أول */
    return (b.share ? 1 : 0) - (a.share ? 1 : 0) || a.name.localeCompare(b.name, 'ar');
  });
  if (!list.length) {
    return '<div class="card empty">' + icon('box') + (db.products.length
      ? 'ما في صنف بهذا الاسم.'
      : 'ما في أصناف بعد.<br>أضف أول صنف من تبويب «الأصناف».') +
      '<br><button class="btn btn-quiet" style="margin-top:12px" data-act="new-product">' + icon('plus') + 'أضف صنف جديد</button></div>';
  }
  var cap = ui.more.sell ? list.length : 80;
  var h = '<div class="sell-grid">';
  list.slice(0, cap).forEach(function (p) {
    var s = productStockState(p);
    var q = totalQty(p);
    var inCart = cart[p.id] || Object.keys(cart).some(function (k) { return splitKey(k)[0] === p.id; }) ? ' in-cart' : '';
    var dis = (s === 'out' && !p.service) ? ' disabled' : '';
    var inN = Object.keys(cart).reduce(function (n, k) { return splitKey(k)[0] === p.id ? n + cart[k] : n; }, 0);
    h += '<button class="sell-card' + inCart + '" data-act="add-cart" data-id="' + p.id + '"' + dis + '>';
    if (inN) h += '<span class="cnt">' + num(inN) + '</span>';
    h += '<span class="n">' + esc(p.name) + (hasVariants(p) ? ' <small style="font-size:11px;opacity:.7">(' + p.variants.length + ' متغير)</small>' : '') + '</span>';
    h += '<span class="p">' + (hasVariants(p) ? 'من ' : '') + num(priceFor(p, null)) + ' <small style="font-size:11px;font-weight:600">' + CURRENCY + '</small></span>';
    h += '<span class="st">' + (p.service ? 'خدمة' : (s === 'out' ? (p.gas ? 'خلصان' : 'نفدت') : 'باقي ' + num(q) + ' ' + esc(p.unit))) + '</span>';
    h += '</button>';
  });
  h += '</div>';
  if (list.length > cap) {
    h += '<button class="btn btn-quiet btn-block show-more" data-act="show-more" data-list="sell">' +
      'عرض الباقي (' + num(list.length - cap) + ' صنف)</button>';
  }
  return h;
}

/* سطر السلة: مفتاحه معرّف الصنف، أو 'معرّف#معرّف المتغير' لو الصنف له متغيرات */
function lineKey(pid, vid) { return vid ? pid + '#' + vid : pid; }
function splitKey(k) {
  var i = String(k).indexOf('#');
  return i < 0 ? [k, ''] : [k.slice(0, i), k.slice(i + 1)];
}
function variantById(p, vid) {
  if (!p || !p.variants) return null;
  return p.variants.filter(function (v) { return v.id === vid; })[0] || null;
}
function hasVariants(p) { return !!(p && p.variants && p.variants.length); }
function wholesaleOn() {
  var c = ui.custForSale ? customerById(ui.custForSale) : null;
  return !!(c && c.priceType === 'wholesale');
}
function loyaltyConfig() {
  var l = (db && db.settings && db.settings.loyalty) || {};
  return {
    on: l.enabled !== false,
    per: Number(l.per) > 0 ? Number(l.per) : 1000,
    value: Number(l.value) > 0 ? Number(l.value) : 1
  };
}
function priceFor(p, v) {
  if (v) return Number(v.sell) || 0;
  var w = Number(p.wholesale) || 0;
  if (w > 0 && wholesaleOn()) return w;
  return Number(p.sell) || 0;
}
function lineInfo(key) {
  var a = splitKey(key), p = productById(a[0]);
  if (!p) return null;
  var v = variantById(p, a[1]);
  if (v) {
    return { key: key, p: p, v: v, name: p.name + ' · ' + v.name, unit: p.unit,
      sell: Number(v.sell) || 0, buy: Number(v.buy) || 0, stock: Number(v.qty) || 0, barcode: v.barcode || '' };
  }
  return { key: key, p: p, v: null, name: p.name, unit: p.unit,
    sell: priceFor(p, null), buy: Number(p.buy) || 0, stock: Number(p.qty) || 0, barcode: p.barcode || '' };
}
function cartLines() {
  return Object.keys(cart).filter(function (k) { return cart[k] > 0; }).map(function (k) {
    var l = lineInfo(k);
    if (!l) return null;
    l.qty = cart[k];
    return l;
  }).filter(Boolean);
}
/* إجمالي مخزون الصنف (متغيراته أو كميته) */
function totalQty(p) {
  if (!hasVariants(p)) return Number(p.qty) || 0;
  return p.variants.reduce(function (s, v) { return s + (Number(v.qty) || 0); }, 0);
}
function productStockState(p) {
  if (hasVariants(p)) {
    var q = totalQty(p);
    if (q <= 0) return 'out';
    return q <= (Number(p.min) || 0) ? 'low' : 'ok';
  }
  return stockState(p);
}
function cartTotals() {
  var t = { subtotal: 0, disc: 0, total: 0, cost: 0, profit: 0, count: 0 };
  cartLines().forEach(function (l) {
    t.subtotal += l.sell * l.qty;
    t.cost += l.buy * l.qty;
    t.count += l.qty;
  });
  var dv = parseNum(ui.disc);
  if (!isNaN(dv) && dv > 0) {
    t.disc = ui.discType === 'percent'
      ? Math.round(t.subtotal * Math.min(dv, 100) / 100 * 100) / 100
      : Math.min(dv, t.subtotal);
  }
  t.subtotal = Math.round(t.subtotal * 100) / 100;
  t.redeemPts = 0;
  t.redeemVal = 0;
  var rp = parseNum(ui.redeemPts);
  var rc = ui.custForSale ? customerById(ui.custForSale) : null;
  var pv = loyaltyConfig().value;
  if (!isNaN(rp) && rp > 0 && rc && pv > 0) {
    t.redeemPts = Math.min(Math.floor(rp), Math.floor(Number(rc.points) || 0));
    t.redeemVal = Math.round(Math.min(t.redeemPts * pv, t.subtotal - t.disc) * 100) / 100;
    t.redeemPts = pv > 0 ? Math.ceil(t.redeemVal / pv) : 0;
  }
  t.total = Math.round((t.subtotal - t.disc - t.redeemVal) * 100) / 100;
  t.cost = Math.round(t.cost * 100) / 100;
  t.profit = Math.round((t.total - t.cost) * 100) / 100;
  return t;
  }
/* نهاية الملف — علامة سطر أخير ثابتة عشان المحررات ما تعيدش التنسيق */
