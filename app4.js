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
function guestCount() { var n = 0; for (var k in guestCart) n += guestCart[k]; return n; }
function guestTotal() {
  var t = 0;
  for (var k in guestCart) { var p = productById(k); if (p) t += (Number(p.sell) || 0) * guestCart[k]; }
  return Math.round(t * 100) / 100;
}
function guestLines() {
  var out = [];
  for (var k in guestCart) {
    var p = productById(k);
    if (p && guestCart[k] > 0) out.push({ id: p.id, name: p.name, unit: p.unit, qty: guestCart[k], sell: Number(p.sell) || 0 });
  }
  return out;
}

/* ---------- الواجهة العامة ---------- */
var guestQ = '';
function userGridHTML() {
  var q = normAr(guestQ);
  var all = db.products.filter(function (p) { return p.available !== false; });
  var list = all.filter(function (p) { return !q || normAr(p.name).indexOf(q) >= 0; });
  if (!list.length) {
    return '<div class="card empty">' + icon('box') + (all.length ? 'ما في صنف بهذا الاسم.' : 'المحل لسه ما أضاف أصناف.') + '</div>';
  }
  var have = list.filter(function (p) { return stockState(p) !== 'out'; });
  var gone = list.filter(function (p) { return stockState(p) === 'out'; });
  function card(p) {
    var s = stockState(p);
    var n = guestCart[p.id] || 0;
    var cls = 'cat-card' + (n ? ' on' : '') + (s === 'out' ? ' off' : '');
    return '<button class="' + cls + '" data-act="g-add" data-id="' + p.id + '"' + (s === 'out' ? ' disabled' : '') + '>' +
      '<span class="cc-thumb">' + icon(p.gas ? 'flame' : 'box') + '</span>' +
      (n ? '<span class="cc-qty">' + num(n) + '</span>' : '') +
      '<span class="cc-name">' + esc(p.name) + '</span>' +
      '<span class="cc-price">' + num(p.sell) + '<small>' + CURRENCY + '</small></span>' +
      '<span class="cc-state ' + (s === 'out' ? 'out' : (s === 'low' ? 'low' : 'ok')) + '">' +
      (s === 'out' ? 'خلصان' : (s === 'low' ? 'آخر كمية' : 'متوفر')) + '</span></button>';
  }
  var h = '';
  if (have.length) {
    h += '<div class="h-sec"><span>' + (q ? 'نتيجة البحث' : 'الأصناف المتوفرة') + '</span><span class="h-count">' + num(have.length) + ' صنف</span></div>';
    h += '<div class="cat-grid">' + have.map(card).join('') + '</div>';
  }
  if (gone.length) {
    h += '<div class="h-sec"><span>خلصان</span><span class="h-count">' + num(gone.length) + '</span></div>';
    h += '<div class="cat-grid">' + gone.map(card).join('') + '</div>';
  }
  return h;
}
function userBarHTML() {
  var n = guestCount();
  if (!n) return '';
  return '<div class="guest-bar"><span class="gb-info"><b>' + num(n) + '</b> صنف · ' + money0(guestTotal()) + '</span>' +
    '<button class="btn btn-primary" data-act="g-send">' + icon('check') + 'أرسل الطلب</button></div>';
}
function renderUser() {
  var main = document.getElementById('main');
  var h = '';
  h += '<div class="guest-top"><span class="gt-name">' + esc(db.shop.name || '') + '</span>' +
    '<button class="admin-link" data-act="g-admin" aria-label="دخول الإدارة">' + icon('gear') + 'الأدمن</button></div>';
  h += welcomeHTML();
  h += '<div class="search">' + icon('search') +
    '<input id="q-guest" type="search" placeholder="دوّر على صنف" value="' + esc(guestQ) + '" autocomplete="off">' +
    (guestQ ? '<button class="clr" data-act="g-clear" aria-label="مسح">' + icon('x') + '</button>' : '') + '</div>';
  h += userGridHTML();
  h += userBarHTML();
  main.innerHTML = h;
  main.classList.remove('with-cart');
  document.body.classList.add('user-mode');
}
function render() {
  if (uiMode() === 'user') { renderUser(); return; }
  document.body.classList.remove('user-mode');
  renderAdmin();
}

/* ---------- إرسال الطلب ---------- */
function guestSubmit() {
  var lines = guestLines();
  if (!lines.length) { toast('اختار صنف واحد على الأقل', 'err'); return; }
  var g = guestProfile();
  db.requests = db.requests || [];
  db.requests.push({
    id: uid('r'), ts: Date.now(), name: g.name, items: lines,
    total: guestTotal(), status: 'new', reply: ''
  });
  audit('guest-order', 'طلب من ' + g.name + ' · ' + money0(guestTotal()));
  saveDB();
  guestCart = {};
  render();
  toast('طلبك وصل للمحل باسم ' + g.name, 'ok');
}

/* ---------- قسم طلبات العملاء في لوحة الإدارة ---------- */
function requestsSectionHTML() {
  var list = (db.requests || []).slice().sort(function (a, b) { return b.ts - a.ts; });
  var fresh = list.filter(function (r) { return r.status === 'new'; });
  if (!list.length) return '';
  var h = '<div class="h-sec"><span>طلبات العملاء' + (fresh.length ? ' (' + num(fresh.length) + ' جديد)' : '') + '</span>' +
    '<button class="h-lnk" data-act="req-all">الكل</button></div>';
  h += '<div class="card list">';
  list.slice(0, 4).forEach(function (r) {
    var names = r.items.map(function (i) { return i.name + ' ×' + num(i.qty); }).join('، ');
    h += '<div class="list-row"><span class="thumb' + (r.status === 'new' ? ' amber' : '') + '">' + icon('user') + '</span>' +
      '<span class="grow"><span class="t">' + esc(r.name) + '</span>' +
      '<span class="s">' + esc(names) + ' · ' + arTime(r.ts) + '</span></span>' +
      '<span class="end"><span class="amt">' + money0(r.total) + '</span>' +
      (r.status === 'new'
        ? '<span class="req-acts"><button class="mini ok" data-act="req-ok" data-id="' + r.id + '">قبول</button>' +
          '<button class="mini no" data-act="req-no" data-id="' + r.id + '">رفض</button></span>'
        : '<span class="pill ' + (r.status === 'accepted' ? 'ok' : 'low') + '">' + (r.status === 'accepted' ? 'مقبول' : 'مرفوض') + '</span>') +
      '</span></div>';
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
function pinHash(v) {
  var h = 5381, s = 'dukkani|' + String(v || '');
  for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return 'h' + (h >>> 0).toString(16);
}
function adminGate() {
  var pin = db.settings.adminPin;
  var h = sheetHead(pin ? 'دخول الإدارة' : 'إعداد كلمة سر الإدارة');
  h += '<div class="sheet-body">';
  if (!pin) {
    h += '<p class="hint">أول مرة: اختر كلمة سر (4 أرقام أو أكثر). هتتحفظ مشفّرة على هذا الجهاز بس، وهتحتاجها كل مرة تفتح لوحة الإدارة.</p>';
    h += '<label class="fld"><span>كلمة السر</span><input id="pin1" type="password" inputmode="numeric" autocomplete="new-password"></label>';
    h += '<label class="fld"><span>تأكيد كلمة السر</span><input id="pin2" type="password" inputmode="numeric" autocomplete="new-password"></label>';
    h += '<button class="btn btn-primary btn-block" data-act="pin-setup">حفظ وفتح الإدارة</button>';
  } else {
    h += '<label class="fld"><span>كلمة السر</span><input id="pin1" type="password" inputmode="numeric" autocomplete="current-password"></label>';
    h += '<button class="btn btn-primary btn-block" data-act="pin-login">دخول</button>';
  }
  h += '<button class="btn btn-quiet btn-block" data-act="close-sheet">إلغاء</button></div>';
  openSheet(h);
}
function pinSetup() {
  var a = (document.getElementById('pin1') || {}).value || '';
  var b = (document.getElementById('pin2') || {}).value || '';
  if (String(a).length < 4) { toast('كلمة السر 4 أرقام على الأقل', 'err'); return; }
  if (a !== b) { toast('التأكيد ما طابق', 'err'); return; }
  db.settings.adminPin = pinHash(a);
  setUiMode('admin');
  closeSheet();
  toast('تم — إنت في لوحة الإدارة', 'ok');
}
function pinLogin() {
  var a = (document.getElementById('pin1') || {}).value || '';
  if (pinHash(a) !== db.settings.adminPin) { toast('كلمة السر غلط', 'err'); return; }
  setUiMode('admin');
  closeSheet();
  toast('أهلاً — لوحة الإدارة', 'ok');
}

/* ---------- أحداث واجهة المستخدم ---------- */
document.addEventListener('click', function (e) {
  var el = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
  if (!el) return;
  var act = el.dataset.act, id = el.dataset.id || '';
  var mine = { 'g-add': 1, 'g-send': 1, 'g-clear': 1, 'g-admin': 1, 'pin-setup': 1, 'pin-login': 1,
    'req-ok': 1, 'req-no': 1, 'req-all': 1, 'mode-user': 1, 'mode-admin': 1 };
  if (!mine[act]) return;
  e.preventDefault(); e.stopPropagation();
  if (act === 'g-add') { guestCart[id] = (guestCart[id] || 0) + 1; render(); }
  else if (act === 'g-send') guestSubmit();
  else if (act === 'g-clear') { guestQ = ''; render(); }
  else if (act === 'g-admin') adminGate();
  else if (act === 'pin-setup') pinSetup();
  else if (act === 'pin-login') pinLogin();
  else if (act === 'req-ok') setRequestStatus(id, 'accepted');
  else if (act === 'req-no') setRequestStatus(id, 'rejected');
  else if (act === 'req-all') requestsSheet();
  else if (act === 'mode-user') { closeSheet(); setUiMode('user'); }
  else if (act === 'mode-admin') { closeSheet(); setUiMode('admin'); }
}, true);

document.addEventListener('input', function (e) {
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
      '<span class="s">' + esc(names) + ' · ' + arDateShort(r.ts) + ' ' + arTime(r.ts) + '</span></span>' +
      '<span class="end"><span class="amt">' + money0(r.total) + '</span>' +
      '<span class="pill ' + (r.status === 'accepted' ? 'ok' : (r.status === 'rejected' ? 'low' : '')) + '">' +
      (r.status === 'new' ? 'جديد' : (r.status === 'accepted' ? 'مقبول' : 'مرفوض')) + '</span></span></div>';
  });
  h += '</div></div>';
  openSheet(h);
}
