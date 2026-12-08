/* app4.js — وضع المستخدم (واجهة عامة بدون تسجيل) + بوابة الأدمن + طلبات العملاء
   يُحمّل بعد app3.js. البيانات كلها على الجهاز، وما فيش أي طلب شبكة. */

function uiMode() { return (db.settings && db.settings.uiMode) || 'user'; }
function setUiMode(m) { db.settings.uiMode = m; saveDB(); render(); }

/* ---------- الاسم التشريفي للزائر ---------- */
var GUEST_POOL = ['الضيف الكريم', 'الزول الطيب', 'عميل الدكان', 'الضيف العزيز', 'صاحب الطلب'];
function guestProfile() {
  var s = db.settings;
  if (!s.guestName) {
    var n = Math.floor(Math.random() * 90) + 10;
    s.guestName = GUEST_POOL[Math.floor(Math.random() * GUEST_POOL.length)] + ' ' + n;
    s.guestSince = Date.now();
    saveDB();
  }
  return { name: s.guestName, since: Number(s.guestSince) || 0 };
}
function welcomeHTML() {
  var g = guestProfile();
  if (!g.since || Date.now() - g.since > 3600000) return '';
  return '<div class="welcome">' + icon('user') +
    '<span>أهلاً بك يا <b>' + esc(g.name) + '</b> — اختر الأصناف وابعت طلبك للمحل</span></div>';
}

/* ---------- سلة الزائر ---------- */
var guestCart = {};
var cartLoaded = false;
function guestCount() { var n = 0; for (var k in guestCart) n += guestCart[k]; return n; }
function portalProducts() {
  if (db.products && db.products.length) return db.products;
  return (typeof relayCatalog === 'function') ? relayCatalog() : [];
}
function gProd(id) { return portalProducts().filter(function (p) { return p.id === id; })[0] || null; }
function guestTotal() {
  var t = 0;
  for (var k in guestCart) { var p = gProd(k); if (p) t += (Number(p.sell) || 0) * guestCart[k]; }
  return Math.round(t * 100) / 100;
}
function guestLines() {
  var out = [];
  for (var k in guestCart) {
    var p = gProd(k);
    if (p && guestCart[k] > 0) out.push({ id: p.id, name: p.name, unit: p.unit, qty: guestCart[k], sell: Number(p.sell) || 0 });
  }
  return out;
}

/* ---------- الواجهة العامة (v41: بوابة الزبون) ---------- */
var guestQ = '';
var guestSort = 'def';
var CART_KEY = 'dukkani.guest.cart.v1', CUST_KEY = 'dukkani.guest.cust.v1';
function lsGet(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
function saveCart() { lsSet(CART_KEY, guestCart); }
function loadCart() {
  var c = lsGet(CART_KEY) || {}, out = {};
  for (var k in c) { var n = Math.floor(Number(c[k])); if (n > 0 && (!portalProducts().length || gProd(k))) out[k] = n; }
  return out;
}
var CODE_KEY = 'dukkani.customer.code.v1';
function custCode() {
  if (typeof relayCode === 'function') return relayCode();
  var c = null;
  try { c = localStorage.getItem(CODE_KEY); } catch (e) {}
  if (!c && db && db.settings && db.settings.custCode) c = db.settings.custCode;
  if (!c || !/^\d{6}$/.test(c)) {
    var n;
    try { var b = new Uint32Array(1); crypto.getRandomValues(b); n = b[0] % 900000; } catch (e) { n = Math.floor(Math.random() * 900000); }
    c = String(100000 + n);
  }
  try { if (localStorage.getItem(CODE_KEY) !== c) localStorage.setItem(CODE_KEY, c); } catch (e) {}
  if (db && db.settings && db.settings.custCode !== c) { db.settings.custCode = c; saveDB(); }
  return c;
}
function custCodeFmt(c) { return String(c).slice(0, 3) + ' ' + String(c).slice(3); }
function custInfo() { var c = lsGet(CUST_KEY) || {}; return { name: c.name || '', phone: c.phone || '', note: c.note || '' }; }
function maxQty(p) {
  if (isService(p)) return 99;
  var q = Number(p.qty);
  return (isFinite(q) && q > 0) ? Math.floor(q) : 99;
}
function setQty(id, n) {
  var p = gProd(id); if (!p) return;
  var m = maxQty(p);
  if (n > m) { n = m; toast('المتوفر ' + num(m) + ' بس', 'err'); }
  if (n <= 0) delete guestCart[id]; else guestCart[id] = n;
  saveCart();
}
function userGridHTML() {
  var q = normAr(guestQ);
  var all = portalProducts().filter(function (p) { return p.available !== false; });
  var list = all.filter(function (p) { return !q || normAr(p.name).indexOf(q) >= 0; });
  if (!list.length) {
    return '<div class="card empty">' + icon('box') + (all.length ? 'ما في صنف بهذا الاسم.' : 'قائمة المحل لسه ما وصلت. شيّك الإنترنت وجرّب تاني.<br><button class="btn btn-quiet" data-act="g-refresh" style="margin-top:10px">حدّث القائمة</button>') + '</div>';
  }
  if (guestSort === 'low') list.sort(function (a, b) { return (Number(a.sell) || 0) - (Number(b.sell) || 0); });
  else if (guestSort === 'high') list.sort(function (a, b) { return (Number(b.sell) || 0) - (Number(a.sell) || 0); });
  else if (guestSort === 'name') list.sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'ar'); });
  var have = list.filter(function (p) { return !isService(p) && stockState(p) !== 'out'; });
  var gone = list.filter(function (p) { return !isService(p) && stockState(p) === 'out'; });
  var svcs = list.filter(function (p) { return isService(p); });
  function card(p, svc) {
    var s = svc ? 'svc' : stockState(p);
    var n = guestCart[p.id] || 0;
    var cls = 'cat-card' + (n ? ' on' : '') + (s === 'out' ? ' off' : '');
    var av = avatarFor(p.name);
    return '<div class="' + cls + '">' +
      '<button class="cc-main" data-act="g-add" data-id="' + p.id + '"' + (s === 'out' ? ' disabled' : '') + ' aria-label="أضف ' + esc(p.name) + '">' +
      '<span class="cc-thumb" style="background:' + av.color + ';color:#fff"><b>' + esc(av.ch) + '</b></span>' +
      '<span class="cc-name">' + esc(p.name) + '</span>' +
      '<span class="cc-price">' + num(p.sell) + '<small>' + CURRENCY + '</small></span>' +
      '<span class="cc-unit">' + (p.unit ? 'لكل ' + esc(p.unit) : '&nbsp;') + '</span>' +
      '<span class="cc-state ' + (s === 'out' ? 'out' : (s === 'low' ? 'low' : 'ok')) + '">' +
      (s === 'out' ? 'خلصان' : (s === 'low' ? 'آخر كمية' : (svc ? 'خدمة' : 'متوفر'))) + '</span></button>' +
      (n ? '<div class="cc-step"><button data-act="g-plus" data-id="' + p.id + '" aria-label="زيادة">+</button>' +
        '<b>' + num(n) + '</b><button data-act="g-minus" data-id="' + p.id + '" aria-label="نقص">−</button></div>' : '') +
      '</div>';
  }
  var h = '';
  if (have.length) {
    h += '<div class="h-sec"><span>' + (q ? 'نتيجة البحث' : 'الأصناف المتوفرة') + '</span><span class="h-count">' + num(have.length) + ' صنف</span></div>';
    h += '<div class="cat-grid">' + have.map(function (p) { return card(p, false); }).join('') + '</div>';
  }
  if (svcs.length) {
    h += '<div class="h-sec"><span>خدمات</span><span class="h-count">' + num(svcs.length) + '</span></div>';
    h += '<div class="cat-grid">' + svcs.map(function (p) { return card(p, true); }).join('') + '</div>';
  }
  if (gone.length) {
    h += '<div class="h-sec"><span>خلصان</span><span class="h-count">' + num(gone.length) + '</span></div>';
    h += '<div class="cat-grid">' + gone.map(function (p) { return card(p, false); }).join('') + '</div>';
  }
  return h;
}
function userBarHTML() {
  var n = guestCount();
  if (!n) return '';
  return '<div class="guest-bar"><button class="gb-info" data-act="g-cart"><span class="gb-n">' + num(n) + '</span> صنف · <b>' + money0(guestTotal()) + '</b><small>اضغط لمراجعة السلة</small></button>' +
    '<button class="btn btn-primary" data-act="g-cart">' + icon('check') + 'راجع وأرسل</button></div>';
}
function sortChipsHTML() {
  var opts = [['def', 'الكل'], ['low', 'الأرخص'], ['high', 'الأغلى'], ['name', 'الاسم']];
  return '<div class="sort-row" role="group" aria-label="ترتيب">' + opts.map(function (o) {
    return '<button class="sort-chip' + (guestSort === o[0] ? ' on' : '') + '" data-act="g-sort" data-id="' + o[0] + '">' + o[1] + '</button>';
  }).join('') + '</div>';
}
function renderUser() {
  if (!cartLoaded) { cartLoaded = true; guestCart = loadCart(); }
  custCode();
  var main = document.getElementById('main');
  var nreq = (db.requests || []).length;
  var h = '';
  h += '<div class="net-bar" id="netbar"' + (navigator.onLine === false ? '' : ' hidden') + '>' + icon('offline') +
    '<span>مفيش إنترنت — تقدر تتصفح وتجهز سلتك، وواتساب بيحتاج نت للإرسال</span></div>';
  h += '<div class="guest-top"><span class="gt-name">' + esc(db.shop.name || '') + '</span>' +
    '<button class="admin-link my-link" data-act="g-mine">' + icon('clock') + 'طلباتي</button>' +
    '<button class="admin-link" data-act="g-admin" aria-label="دخول الإدارة">' + icon('gear') + 'الأدمن</button></div>';
  h += welcomeHTML();
  h += '<div class="search">' + icon('search') +
    '<input id="q-guest" type="search" placeholder="دوّر على صنف" value="' + esc(guestQ) + '" autocomplete="off">' +
    (guestQ ? '<button class="clr" data-act="g-clear" aria-label="مسح">' + icon('x') + '</button>' : '') + '</div>';
  h += sortChipsHTML();
  h += userGridHTML();
  h += userBarHTML();
  main.innerHTML = h;
  main.classList.remove('with-cart');
  document.body.classList.add('user-mode');
}
function render() {
  /* v40: لو الكلمة ما اتكتبتش، التطبيق بيفضل صفحة المستخدم — لوحة الإدارة ما بتفتحش */
  if (!adminUnlocked) {
    if (uiMode() !== 'user') { db.settings.uiMode = 'user'; saveDB(); }
    renderUser();
    return;
  }
  if (uiMode() === 'user') { renderUser(); return; }
  document.body.classList.remove('user-mode');
  renderAdmin();
}

/* ---------- v41: السلة + إرسال الطلب بواتساب + طلباتي ---------- */
function cartSheet() {
  var lines = guestLines();
  if (!lines.length) { closeSheet(); render(); return; }
  var c = custInfo();
  var h = sheetHead('سلتك');
  h += '<div class="sheet-body"><div class="card list">';
  lines.forEach(function (l) {
    h += '<div class="list-row"><span class="grow"><span class="t">' + esc(l.name) + '</span>' +
      '<span class="s">' + num(l.sell) + ' ' + CURRENCY + (l.unit ? ' / ' + esc(l.unit) : '') + ' · المجموع ' + money0(l.sell * l.qty) + '</span></span>' +
      '<span class="cc-step inline"><button data-act="g-plus2" data-id="' + l.id + '" aria-label="زيادة">+</button><b>' + num(l.qty) + '</b>' +
      '<button data-act="g-minus2" data-id="' + l.id + '" aria-label="نقص">−</button></span></div>';
  });
  h += '</div>';
  h += '<div class="my-code small"><span>كودك</span><b dir="ltr">' + custCodeFmt(custCode()) + '</b></div>';
  h += '<div class="cart-total"><span>الإجمالي</span><b>' + money0(guestTotal()) + '</b></div>';
  h += '<label class="fld"><span>اسمك</span><input id="c-name" type="text" autocomplete="name" value="' + esc(c.name) + '"></label>';
  h += '<label class="fld"><span>رقم تلفونك</span><input id="c-phone" type="tel" inputmode="tel" dir="ltr" autocomplete="tel" value="' + esc(c.phone) + '"></label>';
  h += '<label class="fld"><span>العنوان أو ملاحظة للمحل</span><input id="c-note" type="text" value="' + esc(c.note) + '" placeholder="مثلاً: التوصيل للحي كذا"></label>';
  h += '<button class="btn btn-primary btn-block" data-act="g-send">' + icon('check') + 'أرسل الطلب للمحل</button>';
  h += '<button class="btn btn-quiet btn-block" data-act="g-empty">تفريغ السلة</button></div>';
  openSheet(h);
}
function readCust() {
  var g = function (id) { var e = document.getElementById(id); return e ? String(e.value || '').trim() : null; };
  var c = custInfo(), n = g('c-name'), p = g('c-phone'), o = g('c-note');
  if (n !== null) c.name = n;
  if (p !== null) c.phone = p;
  if (o !== null) c.note = o;
  lsSet(CUST_KEY, c);
  return c;
}
function guestSubmit() {
  var lines = guestLines();
  if (!lines.length) { toast('اختار صنف واحد على الأقل', 'err'); return; }
  var c = readCust();
  var g = guestProfile();
  var total = guestTotal();
  var req = {
    id: uid('r'), ts: Date.now(), name: c.name || g.name, code: custCode(), phone: c.phone, note: c.note, items: lines,
    total: total, status: 'new', reply: ''
  };
  db.requests = db.requests || [];
  db.requests.push(req);
  audit('guest-order', 'طلب من ' + req.name + ' · ' + money0(total));
  saveDB();
  guestCart = {}; saveCart();
  closeSheet();
  render();
  if (typeof relayQueue === 'function') relayQueue(req);
  toast('بنبعت الطلب للمحل…', 'ok');
  (typeof relayFlush === 'function' ? relayFlush() : Promise.resolve(false)).then(function () {
    var done = false;
    (db.requests || []).forEach(function (r) { if (r.id === req.id && r.synced) done = true; });
    if (done) { toast('وصل الطلب للمحل ✓ — الرد هيظهر في «طلباتي»', 'ok'); render(); }
    else { toast('ما اترسل — هيتبعت أول ما الشبكة ترجع', 'err'); render(); }
  });
}
function copyMyLink() {
  var l = (typeof relayLink === 'function') ? relayLink() : location.href;
  var done = function () { toast('اتنسخ رابطك الشخصي', 'ok'); };
  try { navigator.clipboard.writeText(l).then(done, function () { prompt('رابطك:', l); }); } catch (e) { prompt('رابطك:', l); }
}
var REQ_ST = { 'new': ['وصل للمحل', ''], accepted: ['المحل قبله', 'ok'], rejected: ['المحل اعتذر', 'low'] };
function myOrdersSheet() {
  var list = (db.requests || []).slice().sort(function (a, b) { return b.ts - a.ts; }).slice(0, 15);
  var h = sheetHead('طلباتي');
  h += '<div class="sheet-body"><div class="my-code"><span>كودك عند المحل</span><b dir="ltr">' + custCodeFmt(custCode()) + '</b><small>قوله للمحل لو اتصلت أو راسلت. ما بيتغير إلا لو غيرت التلفون.</small>' + (typeof relayLink === 'function' ? '<button class="mini ok" data-act="g-copy" style="height:34px;margin-top:6px">انسخ رابطك الشخصي</button>' : '') + '</div><div class="card list">';
  if (!list.length) h += '<div class="list-row"><span class="grow"><span class="t">ما في طلبات بعد</span></span></div>';
  list.forEach(function (r) {
    var names = (r.items || []).map(function (i) { return i.name + ' ×' + num(i.qty); }).join('، ');
    var st = REQ_ST[r.status] || REQ_ST['new'];
    if (r.status === 'new' && !r.synced) st = ['ما اترسل — هيتبعت أول ما الشبكة ترجع', 'low'];
    h += '<div class="list-row mine-row"><span class="grow"><span class="t">' + esc(names) + '</span>' +
      '<span class="s">' + arDateShort(r.ts) + ' ' + arTime(r.ts) + ' · ' + money0(r.total) + '</span>' +
      (r.reply ? '<span class="req-reply" style="padding:4px 0 0">رد المحل: ' + esc(r.reply) + '</span>' : '') + '</span>' +
      '<span class="end"><span class="pill ' + st[1] + '">' + st[0] + '</span>' +
      '<button class="mini ok" data-act="g-again" data-id="' + r.id + '">اطلب تاني</button></span></div>';
  });
  h += '</div></div>';
  openSheet(h);
}
function reorder(id) {
  var r = null;
  (db.requests || []).forEach(function (x) { if (x.id === id) r = x; });
  if (!r) return;
  var added = 0, skipped = 0;
  (r.items || []).forEach(function (i) {
    var p = gProd(i.id);
    if (!p || p.available === false || (!isService(p) && stockState(p) === 'out')) { skipped++; return; }
    setQty(i.id, Math.max(guestCart[i.id] || 0, i.qty)); added++;
  });
  closeSheet(); render();
  toast(added ? (skipped ? 'رجّعنا ' + num(added) + ' وفي ' + num(skipped) + ' ما متوفر' : 'رجّعنا الطلب للسلة') : 'الأصناف دي ما متوفرة هسه', added ? 'ok' : 'err');
  if (added) cartSheet();
}

/* ---------- قسم طلبات العملاء في لوحة الإدارة ---------- */
function reqContactHTML(r) {
  var t = [];
  if (r.code) t.push('كود <b dir="ltr">' + esc(r.code) + '</b>');
  if (r.phone) t.push('<span dir="ltr">' + esc(r.phone) + '</span>');
  if (r.note) t.push(esc(r.note));
  return t.length ? '<span class="s">' + t.join(' · ') + '</span>' : '';
}
function requestsSectionHTML(all) {
  var list = (db.requests || []).slice().sort(function (a, b) { return b.ts - a.ts; });
  var fresh = list.filter(function (r) { return r.status === 'new'; });
  if (!list.length) return '';
  var h = '<div class="h-sec"><span>طلبات العملاء' + (fresh.length ? ' (' + num(fresh.length) + ' جديد)' : '') + '</span>' +
    (all ? '' : '<button class="h-lnk" data-act="req-all">الكل</button>') + '</div>';
  h += '<div class="card list">';
  list.slice(0, all ? 200 : 4).forEach(function (r) {
    var names = r.items.map(function (i) { return i.name + ' ×' + num(i.qty); }).join('، ');
    h += '<div class="list-row"><span class="thumb' + (r.status === 'new' ? ' amber' : '') + '">' + icon('user') + '</span>' +
      '<span class="grow"><span class="t">' + esc(r.name) + '</span>' +
      '<span class="s">' + esc(names) + ' · ' + arTime(r.ts) + '</span>' + reqContactHTML(r) + '</span>' +
      '<span class="end"><span class="amt">' + money0(r.total) + '</span>' +
      (r.status === 'new'
        ? '<span class="req-acts"><button class="mini ok" data-act="req-ok" data-id="' + r.id + '">قبول</button>' +
          '<button class="mini no" data-act="req-no" data-id="' + r.id + '">رفض</button>' +
          '<button class="mini" data-act="req-reply" data-id="' + r.id + '">رد</button>' +
          '<button class="mini ok" data-act="req-invoice" data-id="' + r.id + '">فاتورة</button></span>'
        : '<span class="req-acts"><span class="pill ' + (r.status === 'accepted' ? 'ok' : 'low') + '">' +
          (r.status === 'accepted' ? 'مقبول' : 'مرفوض') + '</span>' +
          '<button class="mini" data-act="req-reply" data-id="' + r.id + '">رد</button>' +
          '<button class="mini ok" data-act="req-invoice" data-id="' + r.id + '">فاتورة</button></span>') +
      '</span></div>' +
      (r.reply ? '<div class="req-reply">الرد: ' + esc(r.reply) + '</div>' : '');
  });
  h += '</div>';
  return h;
}
function setRequestStatus(id, st) {
  (db.requests || []).forEach(function (r) { if (r.id === id) r.status = st; });
  audit('request-' + st, id);
  saveDB(); render();
  toast(st === 'accepted' ? 'تم قبول الطلب' : 'تم رفض الطلب', 'ok');
}

/* ---------- بوابة الأدمن (PIN محفوظ مشفّر محلياً) ---------- */
/* SHA-256 نقي بجافاسكربت — عشان كلمة السر تتخزن hash حقيقي مع salt */
function sha256Hex(str) {
  var K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
  var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  var s = unescape(encodeURIComponent(String(str))), n = s.length;
  var w = [], i, j;
  for (i = 0; i < n; i++) w[i >> 2] = (w[i >> 2] || 0) | (s.charCodeAt(i) << (24 - (i % 4) * 8));
  w[n >> 2] = (w[n >> 2] || 0) | (0x80 << (24 - (n % 4) * 8));
  var total = (((n + 8) >> 6) + 1) * 16;
  for (i = 0; i < total; i++) w[i] = w[i] | 0;
  w[total - 1] = n * 8;
  function rotr(x, y) { return (x >>> y) | (x << (32 - y)); }
  for (i = 0; i < total; i += 16) {
    var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], hh = H[7], m = [];
    for (j = 0; j < 64; j++) {
      if (j < 16) m[j] = w[i + j] | 0;
      else {
        var s0 = rotr(m[j - 15], 7) ^ rotr(m[j - 15], 18) ^ (m[j - 15] >>> 3);
        var s1 = rotr(m[j - 2], 17) ^ rotr(m[j - 2], 19) ^ (m[j - 2] >>> 10);
        m[j] = (m[j - 16] + s0 + m[j - 7] + s1) | 0;
      }
      var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      var ch = (e & f) ^ (~e & g);
      var t1 = (hh + S1 + ch + K[j] + m[j]) | 0;
      var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      var mj = (a & b) ^ (a & c) ^ (b & c);
      var t2 = (S0 + mj) | 0;
      hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + hh) | 0;
  }
  var out = '';
  for (i = 0; i < 8; i++) out += ('00000000' + (H[i] >>> 0).toString(16)).slice(-8);
  return out;
}
function pinSalt() {
  var a = '';
  try {
    var b = new Uint8Array(8); crypto.getRandomValues(b);
    for (var i = 0; i < b.length; i++) a += ('0' + b[i].toString(16)).slice(-2);
  } catch (e) {
    for (var k = 0; k < 16; k++) a += Math.floor(Math.random() * 16).toString(16);
  }
  return a;
}
function pinDigest(pin, salt) {
  var h = sha256Hex(salt + ':' + String(pin));
  for (var i = 0; i < 1200; i++) h = sha256Hex(h + ':' + salt);
  return h;
}
function pinSet(pin) {
  var salt = pinSalt();
  db.settings.adminPinSalt = salt;
  db.settings.adminPin = 'v2$' + salt + '$' + pinDigest(pin, salt);
}
function pinVerify(pin) {
  var s = String((db.settings && db.settings.adminPin) || '');
  if (!s) return false;
  if (s.indexOf('v2$') === 0) {
    var parts = s.split('$');
    if (parts.length !== 3) return false;
    return pinDigest(pin, parts[1]) === parts[2];
  }
  /* ترقية تلقائية من الصيغة القديمة غير المملّحة */
  if (pinHash(pin) === s) { pinSet(pin); saveDB(); return true; }
  return false;
}

/* v40: كلمة سر واحدة، مقفولة. من غيرها لوحة الإدارة ما بتفتحش أبداً. */
/* v46: الجلسة بتفضل مفتوحة لحد ما الأدمن يعمل «تسجيل خروج» بنفسه */
var ADMIN_SESS_KEY = NS + 'admin.session.v1';
function adminSessRead() { try { var o = JSON.parse(localStorage.getItem(ADMIN_SESS_KEY) || 'null'); return (o && o.on) ? o : null; } catch (e) { return null; } }
function adminSessSave(tok) { try { localStorage.setItem(ADMIN_SESS_KEY, JSON.stringify({ on: 1, tok: tok || null, t: Date.now() })); } catch (e) {} }
function adminSessClear() { try { localStorage.removeItem(ADMIN_SESS_KEY); } catch (e) {} }
var adminUnlocked = !!adminSessRead();
function adminGate() {
  var h = sheetHead('دخول الإدارة');
  h += '<div class="sheet-body">';
  h += '<label class="fld"><span>كلمة السر</span><input id="pin1" type="password" inputmode="numeric" autocomplete="current-password"></label>';
  h += '<button class="btn btn-primary btn-block" data-act="pin-login">دخول</button>';
  h += '<button class="btn btn-quiet btn-block" data-act="close-sheet">إلغاء</button></div>';
  openSheet(h);
}
function pinLogin() {
  var a = (document.getElementById('pin1') || {}).value || '';
  var has = String((db.settings && db.settings.adminPin) || '');
  if (!has) {
    /* أول مرة على الجهاز ده: أول كلمة تتكتب هي اللي بتتحفظ وتفتح */
    if (String(a).length < 4) { toast('كلمة السر 4 أرقام على الأقل', 'err'); return; }
    pinSet(a);
  } else if (!pinVerify(a)) {
    toast('كلمة السر غلط', 'err');
    return;
  }
  adminUnlocked = true;
  adminSessSave();
  db.settings.uiMode = 'admin';
  saveDB();
  closeSheet();
  render();
  toast('أهلاً — لوحة الإدارة', 'ok');
}
function pinChangeSheet() {
  if (!adminUnlocked) { adminGate(); return; }
  var h = sheetHead('تغيير كلمة السر');
  h += '<div class="sheet-body">';
  h += '<label class="fld"><span>كلمة السر الحالية</span><input id="pc0" type="password" inputmode="numeric" autocomplete="current-password"></label>';
  h += '<label class="fld"><span>كلمة السر الجديدة</span><input id="pc1" type="password" inputmode="numeric" autocomplete="new-password"></label>';
  h += '<label class="fld"><span>تأكيد الجديدة</span><input id="pc2" type="password" inputmode="numeric" autocomplete="new-password"></label>';
  h += '<button class="btn btn-primary btn-block" data-act="pin-change">حفظ</button>';
  h += '<button class="btn btn-quiet btn-block" data-act="close-sheet">إلغاء</button></div>';
  openSheet(h);
}
function pinChange() {
  if (!adminUnlocked) { adminGate(); return; }
  var c = (document.getElementById('pc0') || {}).value || '';
  var a = (document.getElementById('pc1') || {}).value || '';
  var b = (document.getElementById('pc2') || {}).value || '';
  if (!pinVerify(c)) { toast('كلمة السر الحالية غلط', 'err'); return; }
  if (String(a).length < 4) { toast('الجديدة 4 أرقام على الأقل', 'err'); return; }
  if (a !== b) { toast('التأكيد ما طابق', 'err'); return; }
  pinSet(a);
  saveDB();
  closeSheet();
  toast('اتغيرت كلمة السر', 'ok');
}
/* تسجيل الخروج الفعلي: القفل بيرجع، والباسورد بيتطلب تاني */
function logoutAdmin() {
  adminUnlocked = false;
  adminSessClear();
  db.settings.uiMode = 'user';
  saveDB();
  try { closeSheet(); } catch (e) {}
  render();
}
/* التحويل لواجهة الكتالوج من غير قفل (الجلسة بتفضل مفتوحة) */
function lockAdmin() {
  db.settings.uiMode = 'user';
  saveDB();
  render();
}

/* ---------- أحداث واجهة المستخدم ---------- */
document.addEventListener('click', function (e) {
  var el = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
  if (!el) return;
  var act = el.dataset.act, id = el.dataset.id || '';
  var mine = { 'g-add': 1, 'g-plus': 1, 'g-minus': 1, 'g-plus2': 1, 'g-minus2': 1, 'g-cart': 1, 'g-sort': 1, 'g-mine': 1, 'g-again': 1, 'g-empty': 1, 'g-send': 1, 'g-refresh': 1, 'g-copy': 1, 'g-clear': 1, 'g-admin': 1, 'pin-login': 1,
    'req-ok': 1, 'req-no': 1, 'req-all': 1, 'mode-user': 1, 'mode-admin': 1, 'logout-admin': 1 };
  if (!mine[act]) return;
  e.preventDefault(); e.stopPropagation();
  if (act === 'g-add' || act === 'g-plus') { setQty(id, (guestCart[id] || 0) + 1); render(); }
  else if (act === 'g-minus') { setQty(id, (guestCart[id] || 0) - 1); render(); }
  else if (act === 'g-plus2' || act === 'g-minus2') { readCust(); setQty(id, (guestCart[id] || 0) + (act === 'g-plus2' ? 1 : -1)); render(); cartSheet(); }
  else if (act === 'g-cart') cartSheet();
  else if (act === 'g-sort') { guestSort = id; render(); }
  else if (act === 'g-mine') myOrdersSheet();
  else if (act === 'g-again') reorder(id);
  else if (act === 'g-empty') { guestCart = {}; saveCart(); closeSheet(); render(); toast('السلة اتفرغت', 'ok'); }
  else if (act === 'g-send') guestSubmit();
  else if (act === 'g-refresh') { toast('بنحدّث القائمة…', 'ok'); if (typeof relayPullCatalog === 'function') relayPullCatalog(true); }
  else if (act === 'g-copy') copyMyLink();
  else if (act === 'g-clear') { guestQ = ''; render(); }
  else if (act === 'g-admin') { if (adminUnlocked) { db.settings.uiMode = 'admin'; saveDB(); render(); } else adminGate(); }
  else if (act === 'logout-admin') { logoutAdmin(); toast('تم تسجيل الخروج', 'ok'); }
  else if (act === 'pin-login') pinLogin();
  else if (act === 'req-ok') setRequestStatus(id, 'accepted');
  else if (act === 'req-no') setRequestStatus(id, 'rejected');
  else if (act === 'req-all') requestsSheet();
  else if (act === 'mode-user') { closeSheet(); lockAdmin(); }
  else if (act === 'mode-admin') { closeSheet(); if (adminUnlocked) { db.settings.uiMode = 'admin'; saveDB(); render(); } else adminGate(); }
}, true);

document.addEventListener('input', function (e) {
  if (e.target && /^c-(name|phone|note)$/.test(e.target.id || '')) readCust();
  if (e.target && e.target.id === 'q-guest') {
    guestQ = e.target.value;
    clearTimeout(window.__gqT);
    window.__gqT = setTimeout(function () {
      var g = document.querySelector('#main .sell-grid');
      var wrap = document.getElementById('main');
      if (wrap) { renderUser(); var i = document.getElementById('q-guest'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
    }, 140);
  }
});

function requestsSheet() {
  var list = (db.requests || []).slice().sort(function (a, b) { return b.ts - a.ts; });
  var h = sheetHead('طلبات العملاء');
  h += '<div class="sheet-body"><div class="card list">';
  if (!list.length) h += '<div class="list-row"><span class="grow"><span class="t">ما في طلبات بعد</span></span></div>';
  list.forEach(function (r) {
    var names = r.items.map(function (i) { return i.name + ' ×' + num(i.qty); }).join('، ');
    h += '<div class="list-row"><span class="grow"><span class="t">' + esc(r.name) + '</span>' +
      '<span class="s">' + esc(names) + ' · ' + arDateShort(r.ts) + ' ' + arTime(r.ts) + '</span>' + reqContactHTML(r) + '</span>' +
      '<span class="end"><span class="amt">' + money0(r.total) + '</span>' +
      '<span class="pill ' + (r.status === 'accepted' ? 'ok' : (r.status === 'rejected' ? 'low' : '')) + '">' +
      (r.status === 'new' ? 'جديد' : (r.status === 'accepted' ? 'مقبول' : 'مرفوض')) + '</span></span></div>';
  });
  h += '</div></div>';
  openSheet(h);
}

/* ---------- v38: تسهيلات لوحة الإدارة ---------- */
var COMMON_GOODS = [
  ['سكر', 'كيلو'], ['شاي', 'حبة'], ['زيت', 'حبة'], ['دقيق', 'كيلو'], ['رز', 'كيلو'],
  ['ملح', 'كيلو'], ['عدس', 'كيلو'], ['فول', 'كيلو'], ['لوبيا', 'كيلو'], ['معكرونة', 'حبة'],
  ['صلصة', 'حبة'], ['لبن', 'حبة'], ['جبنة', 'حبة'], ['صابون', 'حبة'], ['منظف', 'حبة'],
  ['بسكويت', 'حبة'], ['مياه', 'كرتونة'], ['كولا', 'كرتونة'], ['عصير', 'حبة'], ['شيبس', 'حبة'],
  ['سجائر', 'كرتونة'], ['فحم', 'كيس'], ['بخور', 'حبة'], ['حلبة', 'كيلو']
];
function goodsChipsHTML() {
  var h = '<div class="goods-wrap"><div class="goods-lbl">أصناف شائعة — ضغطة تملأ الاسم والوحدة</div><div class="goods-chips">';
  COMMON_GOODS.forEach(function (g) {
    h += '<button type="button" class="goods-chip" data-act="g-chip" data-name="' + esc(g[0]) + '" data-unit="' + esc(g[1]) + '">' + esc(g[0]) + '</button>';
  });
  h += '</div></div>';
  return h;
}
function goodsNamesList() {
  var names = {}, out = '';
  COMMON_GOODS.forEach(function (g) { names[g[0]] = 1; });
  db.products.forEach(function (p) { if (p.name) names[p.name] = 1; });
  Object.keys(names).forEach(function (n) { out += '<option value="' + esc(n) + '"></option>'; });
  return out;
}
/* اقتراح سعر من آخر إدخال/بيع لنفس الاسم */
function lastKnownPrices(name) {
  var n = normAr(name || '');
  if (!n) return null;
  var hit = null;
  db.products.forEach(function (p) { if (normAr(p.name) === n) hit = { buy: Number(p.buy) || 0, sell: Number(p.sell) || 0, unit: p.unit }; });
  if (!hit) {
    db.sales.forEach(function (s) {
      (s.items || []).forEach(function (i) {
        if (!hit && normAr(i.name) === n) hit = { buy: Number(i.buy) || 0, sell: Number(i.sell) || 0, unit: i.unit };
      });
    });
  }
  return hit;
}
function fillNameSuggestion() {
  var el = document.getElementById('i-name'), hint = document.getElementById('name-hint');
  if (!el || !hint) return;
  var k = lastKnownPrices(el.value);
  if (!k) { hint.textContent = ''; return; }
  hint.innerHTML = 'آخر سعر: شراء ' + num(k.buy) + ' · بيع ' + num(k.sell) +
    ' <button type="button" class="mini ok" data-act="use-sug" data-buy="' + k.buy + '" data-sell="' + k.sell + '">استخدمه</button>';
}
/* إعدادات الإدارة */
function adminPrefsHTML() {
  var mode = uiMode();
  var fs = db.settings.fontScale || 'normal';
  var h = '<div class="h-sec"><span>تفضيلات الإدارة</span></div><div class="card list">';
  h += '<button class="list-row" data-act="pref-mode"><span class="thumb">' + icon('gear') + '</span>' +
    '<span class="grow"><span class="t">افتح التطبيق على</span><span class="s">' +
    (mode === 'admin' ? 'لوحة الإدارة على طول' : 'واجهة المستخدم (الكتالوج)') + '</span></span>' +
    '<span class="end"><span class="pill">' + (mode === 'admin' ? 'الإدارة' : 'المستخدم') + '</span></span></button>';
  h += '<button class="list-row" data-act="logout-admin"><span class="thumb red">' + icon('x') + '</span>' +
    '<span class="grow"><span class="t">تسجيل خروج</span><span class="s">بيقفل لوحة الإدارة، والدخول بعدها بالكلمة</span></span></button>';
  h += '<button class="list-row" data-act="pin-change-sheet"><span class="thumb">' + icon('check') + '</span>' +
    '<span class="grow"><span class="t">تغيير كلمة السر</span><span class="s">بتطلب الكلمة الحالية قبل التغيير</span></span>' +
    '<svg class="chev"><use href="#i-chev"/></svg></button>';
  h += '<button class="list-row" data-act="pref-font"><span class="thumb">' + icon('edit') + '</span>' +
    '<span class="grow"><span class="t">حجم الخط</span><span class="s">' +
    (fs === 'big' ? 'كبير' : (fs === 'small' ? 'صغير' : 'عادي')) + '</span></span>' +
    '<span class="end"><span class="pill">' + (fs === 'big' ? 'كبير' : (fs === 'small' ? 'صغير' : 'عادي')) + '</span></span></button>';
  h += '<button class="list-row" data-act="bulk-price"><span class="thumb">' + icon('chart') + '</span>' +
    '<span class="grow"><span class="t">تعديل جماعي للأسعار</span><span class="s">زيادة أو تخفيض بنسبة على كل الأصناف</span></span>' +
    '<svg class="chev"><use href="#i-chev"/></svg></button>';
  h += '<button class="list-row" data-act="names-import"><span class="thumb">' + icon('upload') + '</span>' +
    '<span class="grow"><span class="t">استيراد أسماء أصناف</span><span class="s">الصق قائمة أسماء وتتضاف مرة واحدة</span></span>' +
    '<svg class="chev"><use href="#i-chev"/></svg></button>';
  h += '</div>';
  return h;
}
function applyFontScale() {
  var fs = db.settings.fontScale || 'normal';
  document.documentElement.style.fontSize = fs === 'big' ? '18px' : (fs === 'small' ? '14.5px' : '16px');
}
function togglePrefMode() { if (uiMode() === 'admin') { lockAdmin(); toast('رجعنا للكتالوج — الجلسة لسه مفتوحة', 'ok'); } else { adminGate(); } }
function cycleFontScale() {
  var order = ['small', 'normal', 'big'];
  var cur = db.settings.fontScale || 'normal';
  var next = order[(order.indexOf(cur) + 1) % 3];
  db.settings.fontScale = next; saveDB(); applyFontScale(); render();
  toast('حجم الخط: ' + (next === 'big' ? 'كبير' : (next === 'small' ? 'صغير' : 'عادي')), 'ok');
}

/* ---------- v38: رد الإدارة على الطلب ---------- */
function requestReplySheet(id) {
  var r = (db.requests || []).filter(function (x) { return x.id === id; })[0];
  if (!r) return;
  var h = sheetHead('رد على ' + r.name);
  h += '<div class="sheet-body">' +
    '<div class="field"><label for="i-reply">الرد (بيظهر للموظف، وبتقدر تبعته للعميل بنفسك)</label>' +
    '<input id="i-reply" value="' + esc(r.reply || '') + '" placeholder="مثال: الطلب جاهز، تعال بعد نص ساعة"></div>' +
    '<button class="btn btn-primary btn-block" data-act="req-reply-save" data-id="' + id + '">حفظ الرد</button>' +
    '<button class="btn btn-quiet btn-block" data-act="close-sheet">إلغاء</button></div>';
  openSheet(h);
}
function saveRequestReply(id) {
  var v = (document.getElementById('i-reply') || {}).value || '';
  (db.requests || []).forEach(function (r) { if (r.id === id) r.reply = v; });
  saveDB(); closeSheet(); render();
  toast('اتحفظ الرد', 'ok');
}

/* ---------- v38: الأكثر طلباً في الكتالوج ---------- */
function topRequested(limit) {
  var qty = {};
  (db.sales || []).forEach(function (s) { (s.items || []).forEach(function (i) { qty[i.id] = (qty[i.id] || 0) + Number(i.qty || 0); }); });
  (db.requests || []).forEach(function (r) { (r.items || []).forEach(function (i) { qty[i.id] = (qty[i.id] || 0) + Number(i.qty || 0); }); });
  var list = Object.keys(qty).map(function (id) { return { id: id, q: qty[id], p: productById(id) }; })
    .filter(function (x) { return x.p && x.p.available !== false && stockState(x.p) !== 'out'; })
    .sort(function (a, b) { return b.q - a.q; }).slice(0, limit || 6);
  return list;
}
function topRequestedHTML() {
  var list = topRequested(6);
  if (!list.length) return '';
  var h = '<div class="h-sec"><span>الأكثر طلباً</span></div><div class="top-row">';
  list.forEach(function (x) {
    h += '<button class="top-chip" data-act="g-add" data-id="' + x.p.id + '">' + esc(x.p.name) +
      '<small>' + num(x.p.sell) + '</small></button>';
  });
  h += '</div>';
  return h;
}

/* ---------- v38: ربط الأحداث الجديدة ---------- */
document.addEventListener('click', function (e) {
  var el = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
  if (!el) return;
  var act = el.dataset.act, id = el.dataset.id || '';
  var mine = { 'g-chip': 1, 'use-sug': 1, 'pref-mode': 1, 'pref-font': 1, 'req-reply': 1, 'req-reply-save': 1, 'pin-change-sheet': 1, 'pin-change': 1,
    'bulk-price': 1, 'bulk-apply': 1, 'names-import': 1, 'names-apply': 1, 'req-invoice': 1 };
  if (!mine[act]) return;
  e.preventDefault(); e.stopPropagation();
  if (act === 'g-chip') {
    var nm = document.getElementById('i-name'), un = document.getElementById('i-unit');
    if (nm) nm.value = el.dataset.name || '';
    if (un && el.dataset.unit) un.value = el.dataset.unit;
    fillNameSuggestion();
    if (nm) nm.focus();
  } else if (act === 'use-sug') {
    var b = document.getElementById('i-buy'), s2 = document.getElementById('i-sell');
    if (b) b.value = el.dataset.buy || '';
    if (s2) s2.value = el.dataset.sell || '';
  } else if (act === 'pref-mode') togglePrefMode();
  else if (act === 'pin-change-sheet') pinChangeSheet();
  else if (act === 'pin-change') pinChange();
  else if (act === 'pref-font') cycleFontScale();
  else if (act === 'req-reply') requestReplySheet(id);
  else if (act === 'req-reply-save') saveRequestReply(id);
  else if (act === 'bulk-price') bulkPriceSheet();
  else if (act === 'bulk-apply') bulkApply();
  else if (act === 'names-import') importNamesSheet();
  else if (act === 'names-apply') importNamesApply();
  else if (act === 'req-invoice') requestToInvoice(id);
}, true);

document.addEventListener('input', function (e) {
  if (e.target && e.target.id === 'i-name') fillNameSuggestion();
});

/* استخدم الأكثر طلباً داخل الكتالوج + تطبيق حجم الخط عند الإقلاع */
(function () {
  var oldUser = renderUser;
  renderUser = function () {
    oldUser();
    var main = document.getElementById('main');
    if (main && !main.querySelector('.top-row')) {
      var search = main.querySelector('.search');
      if (search && search.parentNode) search.insertAdjacentHTML('afterend', topRequestedHTML());
    }
  };
  try { applyFontScale(); } catch (e) {}
})();

/* ---------- v39: تعديل جماعي للأسعار + استيراد أسماء + تحويل الطلب لفاتورة ---------- */
function bulkPriceSheet() {
  var h = sheetHead('تعديل جماعي للأسعار');
  h += '<div class="sheet-body">' +
    '<p class="hint">النسبة بتتطبق على كل الأصناف. مثال: 10 معناها زيادة 10%، و-5 معناها تخفيض 5%.</p>' +
    '<div class="field-row">' +
    '<div class="field"><label for="i-bulk-pct">النسبة %</label><input id="i-bulk-pct" type="number" inputmode="decimal" step="any" placeholder="10"></div>' +
    '<div class="field"><label for="i-bulk-which">تطبق على</label><select id="i-bulk-which">' +
    '<option value="sell">سعر البيع</option><option value="buy">سعر الشراء</option><option value="both">الاتنين</option></select></div>' +
    '</div>' +
    '<button class="btn btn-primary btn-block" data-act="bulk-apply">تطبيق على كل الأصناف</button>' +
    '<button class="btn btn-quiet btn-block" data-act="close-sheet">إلغاء</button></div>';
  openSheet(h);
}
function bulkApply() {
  var pct = parseNum((document.getElementById('i-bulk-pct') || {}).value);
  var which = (document.getElementById('i-bulk-which') || {}).value || 'sell';
  if (isNaN(pct) || pct === 0) { toast('اكتب نسبة غير صفر', 'err'); return; }
  if (Math.abs(pct) > 100) { toast('النسبة كبيرة — راجعها', 'err'); return; }
  var k = 1 + pct / 100;
  var n = 0;
  db.products.forEach(function (p) {
    if (which === 'sell' || which === 'both') { p.sell = Math.round((Number(p.sell) || 0) * k); n++; }
    if (which === 'buy' || which === 'both') { p.buy = Math.round((Number(p.buy) || 0) * k); }
  });
  audit('bulk-price', which + ' ' + pct + '% على ' + n + ' صنف');
  saveDB(); clearCaches(); closeSheet(); render();
  toast('اتعدلت أسعار ' + n + ' صنف (' + pct + '%)', 'ok');
}
function importNamesSheet() {
  var h = sheetHead('استيراد أسماء أصناف');
  h += '<div class="sheet-body">' +
    '<p class="hint">اكتب أو الصق أسماء الأصناف، كل اسم في سطر. هتتضاف بكمية صفر وبأسعار صفر، وتعدلها بعدين. الأسماء الموجودة بتتخطى.</p>' +
    '<div class="field"><textarea id="i-names" rows="6" placeholder="سكر&#10;شاي&#10;زيت"></textarea></div>' +
    '<button class="btn btn-primary btn-block" data-act="names-apply">أضف الأصناف</button>' +
    '<button class="btn btn-quiet btn-block" data-act="close-sheet">إلغاء</button></div>';
  openSheet(h);
}
function importNamesApply() {
  var raw = (document.getElementById('i-names') || {}).value || '';
  var lines = raw.split('\n').map(function (s) { return s.trim(); }).filter(function (s) { return s.length; });
  if (!lines.length) { toast('ما في أسماء', 'err'); return; }
  var have = {};
  db.products.forEach(function (p) { have[normAr(p.name)] = 1; });
  var added = 0;
  lines.forEach(function (nm) {
    if (have[normAr(nm)]) return;
    have[normAr(nm)] = 1;
    db.products.push({ id: uid('p'), name: nm, unit: 'حبة', buy: 0, sell: 0, qty: 0, min: db.settings.lowStockDefault || 5 });
    added++;
  });
  audit('import-names', added + ' صنف');
  saveDB(); clearCaches(); closeSheet(); render();
  toast('اتضاف ' + added + ' صنف', 'ok');
}
function requestToInvoice(id) {
  var r = (db.requests || []).filter(function (x) { return x.id === id; })[0];
  if (!r) return;
  var items = [], total = 0, cost = 0;
  (r.items || []).forEach(function (i) {
    var p = productById(i.id);
    if (!p) return;
    var q = Number(i.qty) || 0;
    items.push({ id: p.id, vid: '', name: p.name, unit: p.unit, qty: q, sell: Number(p.sell) || 0, buy: Number(p.buy) || 0 });
    total += (Number(p.sell) || 0) * q;
    cost += (Number(p.buy) || 0) * q;
  });
  if (!items.length) { toast('أصناف الطلب مش موجودة', 'err'); return; }
  var sh = openShift();
  var u = currentUser();
  var sale = {
    id: uid('s'), no: db.seq.sale++, ts: Date.now(), items: items,
    subtotal: total, discount: 0, total: total, cost: cost, profit: Math.round((total - cost) * 100) / 100,
    pay: 'cash', customerId: null, paid: total, change: 0,
    shiftId: sh ? sh.id : '', userId: u.id || '', userName: u.name || '',
    redeemPts: 0, redeemVal: 0, earnPts: 0, fromRequest: r.id, guestName: r.name
  };
  db.sales.push(sale);
  items.forEach(function (it) {
    var p = productById(it.id);
    if (p) p.qty = Math.max(0, Math.round((Number(p.qty) - it.qty) * 100) / 100);
  });
  r.status = 'accepted'; r.saleId = sale.id;
  audit('request-invoice', 'فاتورة ' + sale.no + ' من طلب ' + r.name);
  saveDB(); clearCaches(); render();
  toast('اتعملت فاتورة رقم ' + sale.no + ' من طلب ' + r.name, 'ok');
}

/* ---------- v40: فاتورة واتساب كصورة (canvas → PNG → Web Share) ---------- */
function invoiceShortText(s) {
  var shop = (db.shop && db.shop.name) || '';
  return shop + ' — فاتورة رقم ' + s.no + ' · ' + money0(s.total) + ' · ' + arDateShort(s.ts) + ' ' + arTime(s.ts);
}
function invoiceCanvas(s) {
  var items = s.items || [];
  var W = 720, pad = 36;
  var rowH = 62;
  var H = 300 + items.length * rowH + 260;
  var c = document.createElement('canvas');
  c.width = W; c.height = H;
  var x = c.getContext('2d');
  x.direction = 'rtl'; x.textAlign = 'right'; x.textBaseline = 'alphabetic';
  var F = '-apple-system, "Segoe UI", "Noto Naskh Arabic", Tahoma, sans-serif';
  /* خلفية */
  x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, W, H);
  /* شريط علوي */
  x.fillStyle = '#1B2540'; x.fillRect(0, 0, W, 150);
  x.fillStyle = '#FFFFFF'; x.font = '700 34px ' + F;
  x.fillText((db.shop && db.shop.name) || '', W - pad, 66);
  x.fillStyle = 'rgba(255,255,255,.75)'; x.font = '600 20px ' + F;
  x.fillText(db.shop && db.shop.phone ? 'هاتف: ' + db.shop.phone : '', W - pad, 104);
  /* بيانات الفاتورة */
  var y = 205;
  x.fillStyle = '#1B2540'; x.font = '700 24px ' + F;
  x.fillText('فاتورة رقم ' + s.no, W - pad, y);
  x.fillStyle = '#5B6472'; x.font = '600 19px ' + F;
  x.fillText(arDateShort(s.ts) + ' · ' + arTime(s.ts) + ' · ' + payLabel(s.pay), pad + 200, y);
  y += 26;
  x.strokeStyle = '#E4E8EE'; x.lineWidth = 2;
  x.beginPath(); x.moveTo(pad, y); x.lineTo(W - pad, y); x.stroke();
  y += 40;
  /* الأصناف */
  items.forEach(function (it) {
    x.fillStyle = '#1B2540'; x.font = '700 22px ' + F;
    x.fillText(String(it.name), W - pad, y);
    x.fillStyle = '#5B6472'; x.font = '600 17px ' + F;
    x.fillText(num(it.qty) + ' ' + (it.unit || '') + ' × ' + num(it.sell), W - pad, y + 26);
    x.fillStyle = '#1B2540'; x.font = '700 22px ' + F;
    x.textAlign = 'left';
    x.fillText(num(Math.round(it.sell * it.qty * 100) / 100), pad, y + 10);
    x.textAlign = 'right';
    y += rowH;
  });
  y += 6;
  x.strokeStyle = '#E4E8EE'; x.beginPath(); x.moveTo(pad, y); x.lineTo(W - pad, y); x.stroke();
  y += 46;
  if (s.discount) {
    x.fillStyle = '#5B6472'; x.font = '600 19px ' + F; x.fillText('خصم', W - pad, y);
    x.textAlign = 'left'; x.fillText('- ' + num(s.discount), pad, y); x.textAlign = 'right';
    y += 32;
  }
  x.fillStyle = '#1B2540'; x.font = '800 30px ' + F;
  x.fillText('الإجمالي', W - pad, y);
  x.textAlign = 'left'; x.fillText(num(s.total) + ' ' + CURRENCY, pad, y); x.textAlign = 'right';
  y += 44;
  var cust = s.customerId ? customerById(s.customerId) : null;
  var who = cust ? cust.name : (s.guestName || '');
  if (who) {
    x.fillStyle = '#5B6472'; x.font = '600 19px ' + F;
    x.fillText('العميل: ' + who, W - pad, y); y += 30;
  }
  if (s.pay === 'credit' && cust) {
    x.fillStyle = '#B42318'; x.font = '700 20px ' + F;
    x.fillText('الباقي عليه: ' + num(balanceOf(cust.id)) + ' ' + CURRENCY, W - pad, y); y += 30;
  }
  /* تذييل */
  x.fillStyle = '#C2542B'; x.font = '700 22px ' + F;
  x.fillText('شكراً لزيارتكم', W - pad, H - 60);
  x.fillStyle = '#98A0AE'; x.font = '600 16px ' + F;
  x.fillText('دكاني — إدارة المحل', W - pad, H - 30);
  return c;
}
function shareInvoiceImage(saleId) {
  var s = db.sales.filter(function (x) { return x.id === saleId; })[0];
  if (!s) return;
  var text = invoiceShortText(s);
  var c = invoiceCanvas(s);
  function done(blob) {
    try {
      var file = new File([blob], 'invoice-' + s.no + '.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], text: text }).then(function () {
          toast('اتفتحت المشاركة — اختار واتساب', 'ok');
        }).catch(function () { saveBlob(blob, s); });
      } else saveBlob(blob, s);
    } catch (e) { saveBlob(blob, s); }
  }
  if (c.toBlob) c.toBlob(done, 'image/png');
  else { toast('المتصفح ما بيدعم الصور', 'err'); }
}
function saveBlob(blob, s) {
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url; a.download = 'invoice-' + s.no + '.png';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  copyText(invoiceShortText(s));
  toast('نزلت صورة الفاتورة + نسخت النص — ابعتها في واتساب', 'ok');
}

/* ---------- v40: قسم الخدمات ---------- */
function isService(p) { return !!(p && p.service); }
function servicesList() { return db.products.filter(function (p) { return isService(p) && p.available !== false; }); }

/* ---------- v40: أفاتار بلون ثابت لكل صنف ---------- */
var AV_COLORS = ['#1B2540', '#C2542B', '#177245', '#7C3AED', '#0F766E', '#B45309', '#1D4ED8', '#BE123C'];
function avatarFor(name) {
  var s = String(name || ''), h = 0;
  for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 9973;
  return { ch: s.trim().slice(0, 1) || '؟', color: AV_COLORS[h % AV_COLORS.length] };
}

/* ---------- v40: أزرار سريعة في لوحة الإدارة ---------- */
function adminQuickHTML() {
  var h = '<div class="quick-4">';
  h += '<button class="q4" data-act="go-sell">' + icon('cart') + '<span>بيع سريع</span></button>';
  h += '<button class="q4" data-act="new-product">' + icon('box') + '<span>صنف جديد</span></button>';
  h += '<button class="q4" data-act="new-customer">' + icon('user') + '<span>عميل جديد</span></button>';
  h += '<button class="q4" data-act="export">' + icon('download') + '<span>نسخة احتياطية</span></button>';
  h += '</div>';
  return h;
}

/* ---------- v40: ربط ---------- */
document.addEventListener('click', function (e) {
  var el = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
  if (!el) return;
  var act = el.dataset.act, id = el.dataset.id || '';
  if (act === 'wa-image') { e.preventDefault(); e.stopPropagation(); shareInvoiceImage(id); }
  else if (act === 'go-sell') { e.preventDefault(); e.stopPropagation(); go('sell'); }
}, true);

/* إدراج زر الصورة في شيت الفاتورة + الأزرار السريعة في الرئيسية */
(function () {
  var oldAdmin = renderAdmin;
  renderAdmin = function () {
    oldAdmin();
    if (route.name === 'home') {
      var main = document.getElementById('main');
      if (!main || main.querySelector('.quick-4')) return;
      var host = main.querySelector('.counter') || main.querySelector('.counter-card') || main.firstElementChild;
      if (host) host.insertAdjacentHTML('afterend', adminQuickHTML());
      else main.insertAdjacentHTML('afterbegin', adminQuickHTML());
    }
  };
})();

/* v41: حالة الاتصال */
window.addEventListener('online', function () { var e = document.getElementById('netbar'); if (e) e.hidden = true; });
window.addEventListener('offline', function () { var e = document.getElementById('netbar'); if (e) e.hidden = false; });

/* ---------- v46: تزامن التابات: أي تغيير في تاب بيظهر في التابات التانية من غير ريفريش ---------- */
(function () {
  var timer = null, tries = 0;
  function busy() {
    var a = document.activeElement;
    if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return true;
    try { if (sheetIsOpen()) return true; } catch (e) {}
    return false;
  }
  function apply() {
    timer = null;
    if (busy() && tries++ < 40) { timer = setTimeout(apply, 1500); return; }
    tries = 0;
    var raw = null, nd = null;
    try { raw = localStorage.getItem(KEY); nd = raw ? normalize(JSON.parse(raw)) : null; } catch (e) { nd = null; }
    if (!nd) return;
    var mode = db && db.settings ? db.settings.uiMode : 'user';
    db = nd;
    db.settings.uiMode = mode;
    try { clearCaches(); } catch (e) {}
    try { applyFontScale(); } catch (e) {}
    render();
  }
  window.addEventListener('storage', function (e) {
    if (e.key === KEY && adminUnlocked) {
      if (!timer) timer = setTimeout(apply, 250);
    } else if (e.key === ADMIN_SESS_KEY) {
      var s = adminSessRead();
      if (!s && adminUnlocked) {
        adminUnlocked = false;
        try { if (typeof relayTok !== 'undefined') relayTok = null; } catch (x) {}
        try { closeSheet(); } catch (x) {}
        render();
      } else if (s && !adminUnlocked) {
        adminUnlocked = true;
        try { if (s.tok && typeof relayTok !== 'undefined') relayTok = s.tok; } catch (x) {}
        var raw = null; try { raw = localStorage.getItem(KEY); if (raw) db = normalize(JSON.parse(raw)); } catch (x) {}
        render();
      }
    }
  });
})();
