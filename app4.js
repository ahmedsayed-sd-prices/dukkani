/* app4.js — وضع المستخدم (واجهة عامة بدون تسجيل) + بوابة الأدمن + طلبات العملاء
   يُحمّل بعد app3.js. البيانات كلها على الجهاز، وما فيش أي طلب شبكة. */

function uiMode() { return (db.settings && db.settings.uiMode) || 'user'; }
/* القفل في الذاكرة بس — ما بيتحفظش، فأول ما التطبيق يتفتح تاني لازم كلمة السر */
var adminUnlocked = false;
function setUiMode(m) {
  db.settings.uiMode = m;
  saveDB();
  if (m !== 'admin') adminUnlocked = false;
  render();
}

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
/* v51: سلة الزائر بتتحفظ على الجهاز — لو قفل التطبيق ورجع يلاقي اختياره */
var GUEST_CART_KEY = 'dukkani.guestcart.v1';
function gcSave() {
  try { localStorage.setItem(GUEST_CART_KEY, JSON.stringify(guestCart || {})); } catch (e) {}
}
function gcLoad() {
  try {
    var raw = localStorage.getItem(GUEST_CART_KEY);
    if (!raw) return;
    var o = JSON.parse(raw) || {};
    for (var k in o) {
      var p = productById(k);
      if (p && Number(o[k]) > 0) guestCart[k] = Math.min(999, Math.round(Number(o[k])));
    }
  } catch (e) {}
}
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
    if (p && guestCart[k] > 0) out.push({ id: p.id, name: p.name, unit: p.unit, qty: guestCart[k], sell: Number(p.sell) || 0, service: !!p.service });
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
    return '<div class="card empty">' + icon('box') +
      (all.length ? 'ما في صنف بالاسم ده.' : 'المحل لسه ما أضاف أصناف.') +
      (all.length ? '<br><button class="btn btn-quiet btn-block" style="margin-top:10px" data-act="g-ask-q">اسأل المحل على واتساب</button>' : '') +
      '</div>';
  }
  var have = list.filter(function (p) { return !isService(p) && stockState(p) !== 'out'; });
  var gone = list.filter(function (p) { return !isService(p) && stockState(p) === 'out'; });
  var svcs = list.filter(function (p) { return isService(p); });
  function card(p) {
    var s = stockState(p);
    var n = guestCart[p.id] || 0;
    var cls = 'cat-card' + (n ? ' on' : '') + (s === 'out' ? ' off' : '');
    return '<button class="' + cls + '" data-act="g-add" data-id="' + p.id + '"' + (s === 'out' ? ' disabled' : '') + '>' +
      '<span class="cc-thumb" style="background:' + avatarFor(p.name).color + ';color:#fff">' +
      '<b>' + esc(avatarFor(p.name).ch) + '</b></span>' +
      (n ? '<span class="cc-qty">' + num(n) + '</span><span class="cc-minus" data-act="g-sub" data-id="' + p.id + '">−</span>' : '') +
      (p.createdAt && (Date.now() - p.createdAt) < 604800000 ? '<span class="cc-new">جديد</span>' : '') +
      '<span class="cc-name">' + esc(p.name) + '</span>' +
      '<span class="cc-price">' + num(p.sell) + '<small>' + CURRENCY + '</small></span>' +
      '<span class="cc-unit">' + esc(p.unit || '') + '</span>' +
      '<span class="cc-state ' + (s === 'out' ? 'out' : (s === 'low' ? 'low' : 'ok')) + '">' +
      (s === 'out' ? 'خلصان' : (s === 'low' ? 'آخر كمية' : 'متوفر')) + '</span></button>';
  }
  var h = '';
  if (!q) h += '<button class="share-list" data-act="g-share-list">' + icon('share') + 'شارك قائمة الأسعار</button>';
  if (q) h += '<p class="res-count">' + num(have.length + svcs.length + gone.length) + ' نتيجة لـ «' + esc(guestQ) + '»</p>';
  if (!q && (have.length || svcs.length || gone.length)) {
    h += '<div class="jump-row">';
    if (have.length) h += '<button class="jump" data-act="g-jump" data-target="sec-have">المتوفر</button>';
    if (svcs.length) h += '<button class="jump" data-act="g-jump" data-target="sec-svc">خدمات</button>';
    if (gone.length) h += '<button class="jump" data-act="g-jump" data-target="sec-gone">خلصان</button>';
    h += '</div>';
  }
  if (have.length) {
    h += '<div id="sec-have"><div class="h-sec"><span>' + (q ? 'نتيجة البحث' : 'الأصناف المتوفرة') + '</span><span class="h-count">' + num(have.length) + ' صنف</span></div>';
    h += '<div class="cat-grid">' + have.map(card).join('') + '</div></div>';
  }
  if (svcs.length) {
    h += '<div id="sec-svc"><div class="h-sec"><span>خدمات</span><span class="h-count">' + num(svcs.length) + ' خدمة</span></div>';
    h += '<div class="cat-grid">' + svcs.map(function (p) {
      var n = guestCart[p.id] || 0;
      return '<button class="cat-card' + (n ? ' on' : '') + '" data-act="g-add" data-id="' + p.id + '">' +
        '<span class="cc-thumb" style="background:' + avatarFor(p.name).color + ';color:#fff"><b>' + esc(avatarFor(p.name).ch) + '</b></span>' +
        (n ? '<span class="cc-qty">' + num(n) + '</span><span class="cc-minus" data-act="g-sub" data-id="' + p.id + '">−</span>' : '') +
        '<span class="cc-name">' + esc(p.name) + '</span>' +
        '<span class="cc-price">' + num(p.sell) + '<small>' + CURRENCY + '</small></span>' +
        '<span class="cc-unit">' + esc(p.unit || '') + '</span>' +
        '<span class="cc-state ok">خدمة</span></button>';
    }).join('') + '</div></div>';
  }
  if (gone.length) {
    h += '<div id="sec-gone"><div class="h-sec"><span>خلصان</span><span class="h-count">' + num(gone.length) + '</span></div>';
    h += '<p class="gone-help">اضغط «بلّغني» وبنرد عليك على واتساب أول ما يوصل.</p>';
    h += '<div class="cat-grid">' + gone.map(function (p) {
      return '<button class="cat-card off" data-act="g-ask" data-id="' + p.id + '">' +
        '<span class="cc-thumb" style="background:' + avatarFor(p.name).color + ';color:#fff">' +
        '<b>' + esc(avatarFor(p.name).ch) + '</b></span>' +
        '<span class="cc-name">' + esc(p.name) + '</span>' +
        '<span class="cc-price">' + num(p.sell) + '<small>' + CURRENCY + '</small></span>' +
        '<span class="cc-unit">' + esc(p.unit || '') + '</span>' +
        '<span class="cc-state out">بلّغني</span></button>';
    }).join('') + '</div></div>';
  }
  h += '<button class="btn btn-quiet btn-block ask-item" data-act="g-ask-item">' + icon('wa') + 'مش لاقي صنف في الكتالوج؟ اسأل المحل</button>';
  return h;
}
function userBarHTML() {
  var n = guestCount();
  if (!n) return '';
  return '<div class="guest-bar"><span class="gb-info"><b>' + num(n) + '</b> صنف · ' + money0(guestTotal()) + '</span>' +
    '<button class="btn btn-primary" data-act="g-review">' + icon('check') + 'متابعة الطلب · ' + num(n) + '</button></div>';
}
function renderUser() {
  if (!window.__gcLoaded) { window.__gcLoaded = 1; gcLoad(); }
  var main = document.getElementById('main');
  var h = '';
  h += '<div class="guest-top"><span class="gt-name">' + esc(db.shop.name || '') + '</span>' +
    '<button class="admin-link" data-act="g-admin" aria-label="دخول الإدارة">' + icon('gear') + 'الأدمن</button></div>';
  h += welcomeHTML();
  h += orderViaNoteHTML();
  var __os = shopOpenState();
  if (__os.known) {
    h += '<p class="open-line ' + (__os.open ? 'ok' : 'off') + '">' + icon(__os.open ? 'check' : 'clock') + '<span>' + esc(__os.label) + '</span></p>';
  }
  var __lu = (db.settings && db.settings.pricesUpdatedAt) || 0;
  if (__lu) h += '<p class="price-upd">آخر تحديث للأسعار: ' + arDateShort(__lu) + '</p>';
  var __pend = (db.requests || []).filter(function (r) { return (Date.now() - r.ts) < 86400000; }).slice(-1)[0];
  if (__pend) {
    var __st = __pend.status || 'new';
    var __cls = __st === 'accepted' ? ' ok' : (__st === 'rejected' ? ' bad' : (__st === 'delivered' ? ' done' : ''));
    var __txt = __st === 'accepted' ? 'المحل قبل طلبك ' + arTime(__pend.ts) + ' — تقدر تمر تستلم'
      : (__st === 'rejected' ? 'المحل رفض طلبك ' + arTime(__pend.ts) + ' — كلّم المحل'
      : (__st === 'delivered' ? 'طلبك ' + arTime(__pend.ts) + ' اتسلّم — شكراً ليك'
      : 'طلبك اللي بعتّه ' + arTime(__pend.ts) + ' عند المحل — قيد المراجعة'));
    h += '<button class="pend-strip' + __cls + '" data-act="g-my-orders">' + icon('clock') + '<span>' + __txt +
      (__pend.reply ? '<small>رد المحل: ' + esc(__pend.reply) + '</small>' : '') + '</span></button>';
  }
  var __lg = (db.settings && db.settings.lastGuestOrder) || null;
  if (__lg && __lg.items && __lg.items.length && !guestCount()) {
    h += '<button class="again-strip" data-act="g-again">' + icon('clock') +
      'اطلب تاني آخر طلب (' + num(__lg.items.length) + ' صنف)</button>';
  }
  h += '<div class="search">' + icon('search') +
    '<input id="q-guest" type="search" placeholder="دوّر على صنف" value="' + esc(guestQ) + '" autocomplete="off">' +
    (guestQ ? '<button class="clr" data-act="g-clear" aria-label="مسح">' + icon('x') + '</button>' : '') + '</div>';
  h += userGridHTML();
  h += userBarHTML();
  main.innerHTML = h;
  main.classList.remove('with-cart');
  document.body.classList.add('user-mode');
  if (window.__syncToTop) window.__syncToTop();
}
function render() {
  try { updateReqBadge(); } catch (e) {}
  if (!window.__abTick) { window.__abTick = 1; autoBackupTick(); }
  if (typeof mqPublishCatalogIfChanged === 'function') { try { mqPublishCatalogIfChanged(); } catch (e) {} }
  if (uiMode() === 'user') { document.body.classList.remove('locked'); renderUser(); return; }
  if (!adminUnlocked) { renderLock(); return; }
  document.body.classList.remove('user-mode');
  document.body.classList.remove('locked');
  renderAdmin();
}

/* ---------- v49: شاشة قفل لوحة الإدارة ---------- */
function renderLock() {
  var main = document.getElementById('main');
  document.body.classList.remove('user-mode');
  document.body.classList.add('locked');
  if (typeof shopIsCustomerDevice === 'function' && shopIsCustomerDevice()) {
    main.innerHTML = '<div class="lock-wrap"><div class="lock-card">' +
      '<div class="lock-ico">' + icon('alert') + '</div>' +
      '<h2>الجهاز ده مش جهاز المحل</h2>' +
      '<p class="muted">لوحة الإدارة بتفتح من جهاز المحل. لو ده جهاز المحل، اكتب كود الاستعادة.</p>' +
      '<input id="pin-lock" class="lock-in" dir="ltr" autocomplete="off" placeholder="كود الاستعادة 12 حرف">' +
      '<div class="lock-err" id="lock-err"></div>' +
      '<button class="btn btn-primary btn-block" data-act="device-recover">استخدم الكود</button>' +
      '<button class="btn btn-quiet btn-block" data-act="lock-user">رجوع للكتالوج</button>' +
      '</div></div>';
    return;
  }
  var has = !!((db.settings && db.settings.adminPin) || '');
  var h = '<div class="lock-wrap"><div class="lock-card">' +
    '<div class="lock-ico">' + icon('gear') + '</div>' +
    '<h2>لوحة الإدارة مقفولة</h2>' +
    '<p class="muted">' + (has ? 'اكتب كلمة السر عشان تدخل.' : 'أول مرة: اختر كلمة سر للإدارة (4 أرقام على الأقل).') + '</p>' +
    '<input id="pin-lock" class="lock-in" type="password" inputmode="numeric" autocomplete="current-password" placeholder="كلمة السر">' +
    (has ? '' : '<input id="pin-lock2" class="lock-in" type="password" inputmode="numeric" autocomplete="new-password" placeholder="تأكيد كلمة السر">') +
    '<div class="lock-err" id="lock-err"></div>' +
    '<button class="btn btn-primary btn-block" data-act="lock-go">' + (has ? 'دخول' : 'حفظ وفتح الإدارة') + '</button>' +
    '<button class="btn btn-quiet btn-block" data-act="lock-user">رجوع للكتالوج</button>' +
    '</div></div>';
  main.innerHTML = h;
  if (window.__syncToTop) window.__syncToTop();
}
function lockGo() {
  var has = !!((db.settings && db.settings.adminPin) || '');
  var err = document.getElementById('lock-err');
  var pin = (document.getElementById('pin-lock') || {}).value || '';
  if (!has) {
    var pin2 = (document.getElementById('pin-lock2') || {}).value || '';
    if (String(pin).length < 4) { if (err) err.textContent = 'كلمة السر 4 أرقام على الأقل'; return; }
    if (pin !== pin2) { if (err) err.textContent = 'التأكيد ما طابق — اكتب نفس الكلمة تاني'; return; }
    pinSet(pin);
    if (typeof deviceRegister === 'function') deviceRegister();
    db.settings.uiMode = 'admin';
    saveDB();
    adminUnlocked = true;
    render();
    toast('تم — إنت في لوحة الإدارة', 'ok');
    return;
  }
  if (pinVerify(pin)) {
    adminUnlocked = true;
    render();
    toast('أهلاً — لوحة الإدارة', 'ok');
  } else {
    if (err) err.textContent = 'كلمة السر غلط — جرّب تاني';
    toast('كلمة السر غلط', 'err');
    var inp = document.getElementById('pin-lock');
    if (inp) { inp.value = ''; inp.focus(); }
  }
}

/* ---------- إرسال الطلب ---------- */
function guestSubmit() {
  var lines = guestLines();
  if (!lines.length) { toast('اختار صنف واحد على الأقل', 'err'); return; }
  var g = guestProfile();
  var req = {
    id: uid('r'), ts: Date.now(), name: g.name, items: lines,
    total: guestTotal(), status: 'new', reply: '', note: (guestNote || '').trim()
  };
  db.requests = db.requests || [];
  db.requests.push(req);
  db.settings.lastGuestOrder = {
    ts: req.ts,
    items: (req.items || []).map(function (i) { return { id: i.id, qty: i.qty }; })
  };
  audit('guest-order', 'طلب من ' + g.name + ' · ' + money0(guestTotal()));
  var viaMq = (typeof customerShop === 'function') && !!customerShop() && typeof mqCustomerSendOrder === 'function';
  req.via = viaMq ? 'mqtt' : 'wa';
  saveDB();
  if (viaMq) {
    mqCustomerSendOrder(req).then(function () { try { render(); } catch (e) {} });
  } else {
    deliverOrderWA(req);
  }
  guestCart = {};
  gcSave();
  guestNote = '';
  render();
  orderSentSheet(req);
}

var guestNote = '';
function guestCartSheet() {
  var lines = guestLines();
  var h = sheetHead('طلبك');
  h += '<div class="sheet-body">';
  if (!lines.length) {
    h += '<div class="card empty">' + icon('cart') + 'السلة فاضية.<br>اختار أصناف من الكتالوج.</div>';
  } else {
    h += '<div class="card list">';
    lines.forEach(function (it) {
      var n = guestCart[it.id] || 0;
      h += '<div class="list-row"><span class="grow"><span class="t">' + esc(it.name) + '</span>' +
        '<span class="s">' + (it.service ? 'خدمة' : num(it.qty) + ' ' + esc(it.unit || '') + ' × ' + num(it.sell)) + '</span></span>' +
        '<span class="end"><span class="amt">' + money0(it.sell * it.qty) + '</span>' +
        '<span class="qty-ctl"><button class="qbtn" data-act="g-sub" data-id="' + it.id + '">−</button>' +
        '<input class="qty-in" type="text" inputmode="numeric" maxlength="3" value="' + Number(it.qty) + '" data-input="g-qty" data-id="' + it.id + '" aria-label="الكمية">' +
        '<button class="qbtn" data-act="g-add" data-id="' + it.id + '">+</button></span></span></div>';
    });
    h += '</div>';
    h += '<div class="calc-line"><span>الإجمالي</span><b>' + money0(guestTotal()) + '</b></div>';
    h += '<p class="muted gname-line">الطلب هيتسجل عند المحل باسم: <b>' + esc(guestProfile().name) + '</b></p>';
    h += '<div class="field"><label for="i-gnote">ملاحظة للمحل (اختياري)</label>' +
      '<textarea id="i-gnote" rows="2" placeholder="مثال: التوصيل بعد العصر">' + esc(guestNote) + '</textarea></div>';
    var __pu = (db.settings && db.settings.pricesUpdatedAt) || 0;
    var __via = orderViaState();
    if (__via === 'wa') {
      h += '<p class="muted" style="font-size:12.5px;text-align:center;line-height:1.7">' +
        'بالضغط على «أرسل» بيتبعت طلبك للمحل على واتساب (صورة + نص).' +
        (__pu ? '<br>الأسعار محدّثة ' + arDateShort(__pu) : '') + '</p>';
      h += '<button class="btn btn-primary btn-block" data-act="g-send">' + icon('wa') + 'أرسل الطلب على واتساب</button>';
    } else {
      var __os2 = shopOpenState();
      if (__os2.known && !__os2.open) {
        h += '<p class="close-warn">' + icon('clock') + '<span>المحل ' + esc(__os2.label) + ' — طلبك بيتسجل وهيتشاف أول ما يفتح.</span></p>';
      }
      h += '<p class="muted" style="font-size:12.5px;text-align:center;line-height:1.7">' +
        (__via === 'direct' ? 'طلبك بيروح للمحل جوه التطبيق على طول — ما بتحتاج تبعته على واتساب.'
          : 'النت واقف دلوقتي — طلبك بيتحفظ على جهازك وبيتبعت لوحده أول ما يرجع.') +
        (__pu ? '<br>الأسعار محدّثة ' + arDateShort(__pu) : '') + '</p>';
      h += '<button class="btn btn-primary btn-block" data-act="g-send">' + icon('check') + 'أرسل الطلب للمحل</button>';
    }
    h += '<a class="btn btn-quiet btn-block" href="tel:' + esc((db.shop && db.shop.phone) || '') + '">' + icon('phone') + 'اتصل بالمحل</a>';
    h += '<button class="btn btn-quiet btn-block" data-act="g-empty">تفريغ السلة</button>';
  }
  h += '</div>';
  openSheet(h);
}

function orderSentSheet(req) {
  var viaMq = req && req.via === 'mqtt';
  var h = sheetHead(viaMq ? 'طلبك وصل المحل' : 'تم إرسال طلبك');
  h += '<div class="sheet-body">';
  if (viaMq) {
    var qn = (typeof mq !== 'undefined' && mq.ready) ? 0 : 1;
    h += '<p class="muted" style="text-align:center;font-size:13.5px;line-height:1.7">' +
      (qn ? 'النت مقفول دلوقتي — طلبك محفوظ وهيروح للمحل أول ما النت يرجع.'
          : 'طلبك اتبعت للمحل على طول. أول ما يرد، الرد هيظهر لك في «طلباتي».') +
      '<br>لو حبيت، ابعته كمان على واتساب كاحتياطي.</p>';
  } else {
    h += '<p class="muted" style="text-align:center;font-size:13.5px;line-height:1.7">' +
      'لو واتساب اتفتح عندك، اضغط إرسال في المحادثة.<br>لو ما اتفتحش، نزّلنا صورة الطلب — ابعتها للمحل.</p>';
  }
  h += '<div class="card list">';
  (req.items || []).forEach(function (it) {
    h += '<div class="list-row"><span class="grow"><span class="t">' + esc(it.name) + '</span>' +
      '<span class="s">' + (it.service ? 'خدمة' : (num(it.qty) + ' ' + esc(it.unit || '') + ' × ' + num(it.sell))) + '</span></span>' +
      '<span class="end"><span class="amt">' + money0(it.sell * it.qty) + '</span></span></div>';
  });
  h += '</div>';
  h += '<div class="calc-line"><span>الإجمالي</span><b>' + money0(req.total) + '</b></div>';
  h += '<button class="btn ' + (viaMq ? 'btn-quiet' : 'btn-primary') + ' btn-block" data-act="g-resend" data-id="' + req.id + '">' + icon('wa') + (viaMq ? 'إرسال على واتساب كاحتياطي' : 'إرسال تاني على واتساب') + '</button>';
  h += '<button class="btn btn-quiet btn-block" data-act="g-save-img" data-id="' + req.id + '">' + icon('download') + 'احتفظ بصورة الطلب</button>';
  h += '<button class="btn btn-block" data-act="close-sheet">طلب جديد</button>';
  h += '</div>';
  openSheet(h);
}

/* ---------- قسم طلبات العملاء في لوحة الإدارة ---------- */
function requestsSectionHTML() {
  var list = (db.requests || []).slice().sort(function (a, b) { return b.ts - a.ts; });
  var fresh = list.filter(function (r) { return r.status === 'new'; });
  if (!list.length) return '';
  var freshTotal = fresh.reduce(function (t, r) { return t + (Number(r.total) || 0); }, 0);
  var h = '<div class="h-sec"><span>طلبات العملاء (على هذا الجهاز)' + (fresh.length ? ' (' + num(fresh.length) + ' جديد · ' + money0(freshTotal) + ')' : '') + '</span>' +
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
          '<button class="mini no" data-act="req-no" data-id="' + r.id + '">رفض</button>' +
          '<button class="mini" data-act="req-reply" data-id="' + r.id + '">رد</button>' +
          '<button class="mini ok" data-act="req-invoice" data-id="' + r.id + '">فاتورة</button></span>'
        : '<span class="req-acts"><span class="pill ' + ((r.status === 'accepted' || r.status === 'delivered') ? 'ok' : 'low') + '">' +
          (r.status === 'accepted' ? 'مقبول' : (r.status === 'delivered' ? 'مُسلَّم' : 'مرفوض')) + '</span>' +
          '<button class="mini" data-act="req-reply" data-id="' + r.id + '">رد</button>' +
          '<button class="mini ok" data-act="req-invoice" data-id="' + r.id + '">فاتورة</button></span>') +
      '</span></div>' +
      requestShortHTML(r) + (r.reply ? '<div class="req-reply">الرد: ' + esc(r.reply) + '</div>' : '');
  });
  h += '</div>';
  return h;
}
function setRequestStatus(id, st) {
  var hit = null;
  (db.requests || []).forEach(function (r) { if (r.id === id) { r.status = st; hit = r; } });
  audit('request-' + st, id);
  saveDB(); render();
  if (hit && typeof mqSendReply === 'function') mqSendReply(hit);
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
function pinHash(v) {
  var h = 5381, s = 'dukkani|' + String(v || '');
  for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return 'h' + (h >>> 0).toString(16);
}
function adminGate() {
  if (typeof shopIsCustomerDevice === 'function' && shopIsCustomerDevice()) { mqDeviceBlockedSheet(); return; }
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
  pinSet(a);
  if (typeof deviceRegister === 'function') deviceRegister();
  adminUnlocked = true;
  setUiMode('admin');
  closeSheet();
  toast('تم — إنت في لوحة الإدارة', 'ok');
}
function pinLogin() {
  var a = (document.getElementById('pin1') || {}).value || '';
  if (!pinVerify(a)) { toast('كلمة السر غلط', 'err'); return; }
  adminUnlocked = true;
  setUiMode('admin');
  closeSheet();
  toast('أهلاً — لوحة الإدارة', 'ok');
}
function pinChangeSheet() {
  var h = sheetHead('تغيير كلمة سر الإدارة');
  h += '<div class="sheet-body">' +
    '<div class="field"><label for="pc-old">كلمة السر الحالية</label>' +
    '<input id="pc-old" type="password" inputmode="numeric" autocomplete="current-password"></div>' +
    '<div class="field"><label for="pc-new">كلمة السر الجديدة</label>' +
    '<input id="pc-new" type="password" inputmode="numeric" autocomplete="new-password"></div>' +
    '<div class="field"><label for="pc-new2">تأكيد الجديدة</label>' +
    '<input id="pc-new2" type="password" inputmode="numeric" autocomplete="new-password"></div>' +
    '<button class="btn btn-primary btn-block" data-act="pin-change">حفظ كلمة السر</button>' +
    '<button class="btn btn-quiet btn-block" data-act="close-sheet">إلغاء</button></div>';
  openSheet(h);
}
function pinChange() {
  var o = (document.getElementById('pc-old') || {}).value || '';
  var n = (document.getElementById('pc-new') || {}).value || '';
  var n2 = (document.getElementById('pc-new2') || {}).value || '';
  if (!pinVerify(o)) { toast('كلمة السر الحالية غلط', 'err'); return; }
  if (String(n).length < 4) { toast('كلمة السر 4 أرقام على الأقل', 'err'); return; }
  if (n !== n2) { toast('التأكيد ما طابق', 'err'); return; }
  pinSet(n);
  saveDB();
  closeSheet();
  toast('اتغيرت كلمة السر — هتحتاجها المرة الجاية', 'ok');
}

/* ---------- أحداث واجهة المستخدم ---------- */
document.addEventListener('click', function (e) {
  var el = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
  if (!el) return;
  var act = el.dataset.act, id = el.dataset.id || '';
  var mine = { 'g-add': 1, 'g-send': 1, 'g-clear': 1, 'g-admin': 1, 'pin-setup': 1, 'pin-login': 1,
    'req-ok': 1, 'req-no': 1, 'req-all': 1, 'mode-user': 1, 'mode-admin': 1,
    'g-jump': 1, 'g-resend': 1, 'req-copy': 1, 'req-filter': 1, 'req-copy-all': 1, 'g-sub': 1, 'g-review': 1, 'g-empty': 1, 'g-ask': 1, 'g-again': 1, 'g-top': 1, 'g-share-list': 1, 'g-ask-q': 1, 'g-save-img': 1,
    'g-my-orders': 1, 'g-ask-item': 1, 'quick-prices': 1, 'qp-save': 1, 'reply-q': 1, 'req-q-clear': 1, 'req-csv': 1,
    'autobak-info': 1, 'autobak-restore': 1, 'autobak-do': 1,
    'lock-go': 1, 'lock-user': 1, 'pin-change-sheet': 1, 'pin-change': 1, 'lock-now': 1,
    'paste-order': 1, 'paste-read': 1, 'paste-save': 1,
    'shop-identity': 1, 'copy-shop-code': 1, 'copy-catalog-link': 1, 'device-recover': 1, 'mq-reconnect': 1 };
  if (!mine[act]) return;
  e.preventDefault(); e.stopPropagation();
  if (act === 'g-add') {
    guestCart[id] = (guestCart[id] || 0) + 1;
    gcSave();
    if (sheetIsOpen()) guestCartSheet(); else render();
  }
  else if (act === 'g-sub') {
    if (guestCart[id]) {
      guestCart[id] -= 1;
      if (guestCart[id] <= 0) delete guestCart[id];
      gcSave();
    }
    if (sheetIsOpen()) guestCartSheet(); else render();
  }
  else if (act === 'g-review') guestCartSheet();
  else if (act === 'g-ask') {
    var ap = productById(id);
    if (ap) {
      var msg = 'السلام عليكم، عايز ' + ap.name + ' من ' + ((db.shop && db.shop.name) || 'المحل') + ' — متى يتوفر؟';
      window.open('https://wa.me/' + waNumber() + '?text=' + encodeURIComponent(msg), '_blank');
    }
  }
  else if (act === 'g-again') {
    var lg = (db.settings && db.settings.lastGuestOrder) || null;
    if (lg && lg.items) {
      guestCart = {};
      lg.items.forEach(function (i) {
        var pp = productById(i.id);
        if (pp) guestCart[i.id] = Number(i.qty) || 1;
      });
      gcSave();
      if (Object.keys(guestCart).length) guestCartSheet();
      else toast('الأصناف مش موجودة دلوقتي', 'err');
    }
  }
  else if (act === 'g-top') { window.scrollTo({ top: 0, behavior: 'smooth' }); }
  else if (act === 'g-ask-q') {
    var qq = 'عندكم ' + (guestQ || '') + '؟';
    window.open('https://wa.me/' + waNumber() + '?text=' + encodeURIComponent(qq), '_blank');
  }
  else if (act === 'g-share-list') { sharePriceList(); }
  else if (act === 'g-save-img') {
    var sq = (db.requests || []).filter(function (r) { return r.id === id; })[0];
    if (sq) orderBlob(sq).then(function (b) { if (b) { saveBlobAs(b, 'order-' + sq.id + '.png'); toast('حفظنا صورة الطلب', 'ok'); } });
  }
  else if (act === 'shop-identity') mqIdentitySheet();
  else if (act === 'copy-shop-code') copyShopCode();
  else if (act === 'copy-catalog-link') copyCatalogLink();
  else if (act === 'device-recover') deviceRecoverFromSheet();
  else if (act === 'mq-reconnect') { mqConnect(); toast('بنحاول نتصل بالقناة', 'ok'); }
  else if (act === 'lock-go') lockGo();
  else if (act === 'lock-user') { setUiMode('user'); }
  else if (act === 'pin-change-sheet') pinChangeSheet();
  else if (act === 'pin-change') pinChange();
  else if (act === 'lock-now') { closeSheet(); adminUnlocked = false; render(); toast('اتقفلت لوحة الإدارة', 'ok'); }
  else if (act === 'paste-order') { pasteText = ''; pasteParsed = null; pasteOrderSheet(); }
  else if (act === 'paste-read') pasteOrderRead();
  else if (act === 'paste-save') pasteOrderSave();
  else if (act === 'g-my-orders') guestOrdersSheet();
  else if (act === 'g-ask-item') {
    var aq = 'السلام عليكم، بدور على صنف مش موجود في الكتالوج: ';
    window.open('https://wa.me/' + waNumber() + '?text=' + encodeURIComponent(aq), '_blank');
  }
  else if (act === 'quick-prices') quickPricesSheet();
  else if (act === 'qp-save') quickPricesSave();
  else if (act === 'reply-q') {
    var ri = document.getElementById('i-reply');
    if (ri) { ri.value = el.dataset.t || ''; ri.focus(); }
  }
  else if (act === 'req-q-clear') { reqQ = ''; requestsSheet(); }
  else if (act === 'req-csv') requestsCSV();
  else if (act === 'autobak-info') {
    if (!autoBackupAt()) { autoBackupTick(); }
    var hh = sheetHead('النسخة الاحتياطية التلقائية');
    hh += '<div class="sheet-body"><p class="muted" style="font-size:13.5px;text-align:center;line-height:1.8">' +
      (autoBackupAt() ? 'آخر نسخة اتخدت ' + arDateShort(autoBackupAt()) + ' ' + arTime(autoBackupAt()) + '.' :
        'ما في نسخة بعد — بتتعمل لوحدها كل 24 ساعة.') +
      '<br>النسخة محفوظة على هذا الجهاز بس، ومش بترفع لأي مكان.</p>' +
      '<button class="btn btn-quiet btn-block" data-act="close-sheet">تم</button></div>';
    openSheet(hh);
  }
  else if (act === 'autobak-restore') autoBackupRestoreSheet();
  else if (act === 'autobak-do') autoBackupRestore();
  else if (act === 'g-empty') { guestCart = {}; gcSave(); closeSheet(); render(); toast('فرّغنا السلة', 'ok'); }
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
  else if (act === 'g-jump') {
    var tgt = document.getElementById(el.dataset.target || '');
    if (tgt && tgt.scrollIntoView) tgt.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  else if (act === 'g-resend') {
    var rq = (db.requests || []).filter(function (r) { return r.id === id; })[0];
    if (rq) deliverOrderWA(rq);
  }
  else if (act === 'req-copy') {
    var rc = (db.requests || []).filter(function (r) { return r.id === id; })[0];
    if (rc) { copyText(orderText(rc)); toast('نسخنا نص الطلب', 'ok'); }
  }
  else if (act === 'req-copy-all') {
    var nn = (db.requests || []).filter(function (r) { return r.status === 'new'; });
    if (!nn.length) { toast('ما في طلبات جديدة', 'err'); return; }
    copyText(nn.map(orderText).join('\n\n———\n\n'));
    toast('نسخنا ' + nn.length + ' طلب', 'ok');
  }
  else if (act === 'req-filter') {
    reqFilter = el.dataset.val || 'all';
    requestsSheet();
  }
}, true);

document.addEventListener('input', function (e) {
  if (e.target && e.target.dataset && e.target.dataset.input === 'g-qty') {
    var qid = e.target.dataset.id || '';
    var qraw = String(e.target.value || '').replace(/[^0-9]/g, '');
    var qv = qraw ? Math.min(999, Math.round(Number(qraw))) : 0;
    clearTimeout(window.__gq2T);
    window.__gq2T = setTimeout(function () {
      if (!qid) return;
      if (!qv) { delete guestCart[qid]; gcSave(); guestCartSheet(); return; }
      guestCart[qid] = qv;
      gcSave();
      var pp = productById(qid);
      var inp = document.querySelector('.qty-in[data-id="' + qid + '"]');
      var box = inp && inp.closest ? inp.closest('.list-row') : null;
      var am = box ? box.querySelector('.amt') : null;
      if (pp && am) am.textContent = money0((Number(pp.sell) || 0) * qv);
      var sl = box ? box.querySelector('.s') : null;
      if (pp && sl) sl.textContent = isService(pp) ? 'خدمة' : (num(qv) + ' ' + (pp.unit || '') + ' × ' + num(pp.sell));
      var cl = document.querySelector('.calc-line b');
      if (cl) cl.textContent = money0(guestTotal());
    }, 340);
    return;
  }
  if (e.target && e.target.id === 'i-gnote') { guestNote = e.target.value; return; }
  if (e.target && e.target.id === 'i-paste') { pasteText = e.target.value; return; }
  if (e.target && e.target.id === 'i-req-q') {
    reqQ = e.target.value;
    clearTimeout(window.__rqT);
    window.__rqT = setTimeout(function () {
      requestsSheet();
      var ri = document.getElementById('i-req-q');
      if (ri) { ri.focus(); ri.setSelectionRange(ri.value.length, ri.value.length); }
    }, 180);
    return;
  }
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

var reqFilter = 'all';
var reqQ = '';
function requestsSheet() {
  var all = (db.requests || []).slice().sort(function (a, b) { return b.ts - a.ts; });
  var qn = normAr(reqQ || '');
  var list = all.filter(function (r) { return reqFilter === 'all' || r.status === reqFilter; })
    .filter(function (r) {
      if (!qn) return true;
      var blob = normAr((r.name || '') + ' ' + (r.note || '') + ' ' + (r.reply || '') + ' ' +
        (r.items || []).map(function (i) { return i.name; }).join(' '));
      return blob.indexOf(qn) >= 0;
    });
  var h = sheetHead('طلبات العملاء');
  h += '<div class="sheet-body">';
  h += '<div class="search">' + icon('search') +
    '<input id="i-req-q" type="search" placeholder="دوّر باسم العميل أو صنف أو ملاحظة" value="' + esc(reqQ) + '" autocomplete="off">' +
    (reqQ ? '<button class="clr" data-act="req-q-clear" aria-label="مسح">' + icon('x') + '</button>' : '') + '</div>';
  if (all.filter(function (r) { return r.status === 'new'; }).length) {
    h += '<button class="btn btn-quiet btn-block" data-act="req-copy-all">' + icon('copy') + 'نسخ كل الطلبات الجديدة</button>';
  }
  h += '<button class="btn btn-quiet btn-block" data-act="paste-order">' + icon('wa') + 'لصق طلب من واتساب</button>';
  h += '<button class="btn btn-quiet btn-block" data-act="req-csv">' + icon('download') + 'تصدير الطلبات CSV</button>';
  var __oldN = all.filter(function (r) { return r.status !== 'new' && (Number(r.ts) || 0) < (Date.now() - 30 * 86400000); }).length;
  if (__oldN) h += '<button class="btn btn-quiet btn-block" data-act="req-archive">' + icon('box') + 'أرشفة ' + num(__oldN) + ' طلب قديم (أكثر من 30 يوم)</button>';
  h += '<div class="seg" role="group">' +
    '<button data-act="req-filter" data-val="all" aria-pressed="' + (reqFilter === 'all') + '">الكل (' + num(all.length) + ')</button>' +
    '<button data-act="req-filter" data-val="new" aria-pressed="' + (reqFilter === 'new') + '">جديد</button>' +
    '<button data-act="req-filter" data-val="accepted" aria-pressed="' + (reqFilter === 'accepted') + '">مقبول</button>' +
    '<button data-act="req-filter" data-val="rejected" aria-pressed="' + (reqFilter === 'rejected') + '">مرفوض</button>' +
    '<button data-act="req-filter" data-val="delivered" aria-pressed="' + (reqFilter === 'delivered') + '">مُسلَّم</button></div>';
  h += '<div class="card list">';
  if (!list.length) h += '<div class="list-row"><span class="grow"><span class="t">' + (qn ? 'ما في طلب بالاسم ده' : 'ما في طلبات بعد') + '</span></span></div>';
  list.forEach(function (r) {
    var names = r.items.map(function (i) { return i.name + ' ×' + num(i.qty); }).join('، ');
    h += '<div class="list-row"><span class="grow"><span class="t">' + esc(r.name) + '</span>' +
      '<span class="s">' + esc(names) + ' · ' + arDateShort(r.ts) + ' ' + arTime(r.ts) +
      (r.note ? '<br><b class="r-note">ملاحظة: ' + esc(r.note) + '</b>' : '') + '</span></span>' +
      '<span class="end"><span class="amt">' + money0(r.total) + '</span>' +
      '<span class="pill ' + (r.status === 'accepted' ? 'ok' : (r.status === 'rejected' ? 'low' : '')) + '">' +
      (r.status === 'new' ? 'جديد' : (r.status === 'accepted' ? 'مقبول' : (r.status === 'delivered' ? 'مُسلَّم' : 'مرفوض'))) + '</span>' +
      '<button class="mini" data-act="req-copy" data-id="' + r.id + '">نسخ</button>' +
      (r.status === 'accepted' ? '<button class="mini ok" data-act="req-deliver" data-id="' + r.id + '">تسليم</button>' : '') +
      '<button class="mini" data-act="req-del" data-id="' + r.id + '">حذف</button></span></div>' + requestShortHTML(r);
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
  ['سجائر', 'كرتونة'], ['فحم', 'كيس'], ['غاز', 'اسطوانة'], ['بخور', 'حبة'], ['حلبة', 'كيلو']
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
  h += '<button class="list-row" data-act="quick-prices"><span class="thumb">' + icon('edit') + '</span>' +
    '<span class="grow"><span class="t">تعديل أسعار سريع</span><span class="s">كل الأصناف في شاشة واحدة — عدّل واحفظ</span></span>' +
    '<svg class="chev"><use href="#i-chev"/></svg></button>';
  h += '<button class="list-row" data-act="autobak-info"><span class="thumb">' + icon('download') + '</span>' +
    '<span class="grow"><span class="t">نسخة احتياطية تلقائية</span><span class="s">' +
    (autoBackupAt() ? 'آخر نسخة ' + arDateShort(autoBackupAt()) + ' ' + arTime(autoBackupAt()) : 'بتتعمل لوحدها كل 24 ساعة') +
    '</span></span></button>';
  h += '<button class="list-row" data-act="autobak-restore"><span class="thumb">' + icon('upload') + '</span>' +
    '<span class="grow"><span class="t">استعادة النسخة التلقائية</span><span class="s">ترجّع بيانات آخر نسخة تلقائية</span></span>' +
    '<svg class="chev"><use href="#i-chev"/></svg></button>';
  if (typeof mqStatusRowHTML === 'function') {
    h += '<button class="list-row" data-act="shop-identity"><span class="thumb">' + icon('wa') + '</span>' +
      '<span class="grow"><span class="t">قناة الطلبات المباشرة</span><span class="s">' +
      (typeof shopIdentity === 'function' && shopIdentity() ? 'كود المحل والرابط والاتصال' : 'لسه ما اتسجلش') +
      '</span></span><span class="end"><span class="pill ' + (typeof mqState === 'function' && mqState() === 'on' ? 'ok' : 'low') + '">' +
      (typeof mqStateText === 'function' ? mqStateText() : '') + '</span></span></button>';
  }
  var __os = shopOpenState();
  var __hOn = !!(db.settings && db.settings.hours && db.settings.hours.on);
  h += '<button class="list-row" data-act="hours-sheet"><span class="thumb">' + icon('clock') + '</span>' +
    '<span class="grow"><span class="t">مواعيد العمل</span><span class="s">' +
    (__hOn ? (hhmmLabel(db.settings.hours.from) + ' — ' + hhmmLabel(db.settings.hours.to) + (db.settings.hours.closed ? ' · مقفول مؤقتاً' : ''))
      : 'مقفولة — الكتالوج ما بيوريش حالة المحل') +
    '</span></span><span class="end"><span class="pill ' + (__os.open ? 'ok' : 'low') + '">' +
    (__os.known ? __os.label : 'مفتوح') + '</span></span></button>';
  h += '<button class="list-row" data-act="sound-toggle"><span class="thumb">' + icon('alert') + '</span>' +
    '<span class="grow"><span class="t">صوت الطلبات</span><span class="s">نغمة قصيرة واهتزاز لما يوصل طلب جديد على القناة</span></span>' +
    '<span class="end"><span class="pill ' + (db.settings.orderSound !== false ? 'ok' : 'low') + '">' +
    (db.settings.orderSound !== false ? 'شغال' : 'مقفول') + '</span></span></button>';
  h += '<button class="list-row" data-act="pin-change-sheet"><span class="thumb">' + icon('gear') + '</span>' +
    '<span class="grow"><span class="t">تغيير كلمة سر الإدارة</span><span class="s">الكلمة مطلوبة كل مرة تفتح لوحة الإدارة</span></span>' +
    '<svg class="chev"><use href="#i-chev"/></svg></button>';
  h += '<button class="list-row" data-act="lock-now"><span class="thumb amber">' + icon('x') + '</span>' +
    '<span class="grow"><span class="t">اقفل لوحة الإدارة الآن</span><span class="s">ترجع شاشة كلمة السر على طول</span></span>' +
    '<svg class="chev"><use href="#i-chev"/></svg></button>';
  h += '</div>';
  return h;
}
function applyFontScale() {
  var fs = db.settings.fontScale || 'normal';
  document.documentElement.style.fontSize = fs === 'big' ? '18px' : (fs === 'small' ? '14.5px' : '16px');
}
function togglePrefMode() { setUiMode(uiMode() === 'admin' ? 'user' : 'admin'); toast(uiMode() === 'admin' ? 'التطبيق هيفتح على الإدارة' : 'التطبيق هيفتح على الكتالوج', 'ok'); }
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
    '<div class="qr-chips">' +
    ['الطلب جاهز، تعال استلم', 'بعد نص ساعة إن شاء الله', 'الصنف ده خلصان، بنبلغك أول ما يوصل'].map(function (t) {
      return '<button type="button" class="qr-chip" data-act="reply-q" data-t="' + esc(t) + '">' + esc(t) + '</button>';
    }).join('') + '</div>' +
    '<div class="field"><label for="i-reply">الرد (بيظهر للموظف، وبتقدر تبعته للعميل بنفسك)</label>' +
    '<input id="i-reply" value="' + esc(r.reply || '') + '" placeholder="مثال: الطلب جاهز، تعال بعد نص ساعة"></div>' +
    '<button class="btn btn-primary btn-block" data-act="req-reply-save" data-id="' + id + '">حفظ الرد</button>' +
    '<button class="btn btn-quiet btn-block" data-act="close-sheet">إلغاء</button></div>';
  openSheet(h);
}
function saveRequestReply(id) {
  var v = (document.getElementById('i-reply') || {}).value || '';
  var hit = null;
  (db.requests || []).forEach(function (r) { if (r.id === id) { r.reply = v; hit = r; } });
  saveDB(); closeSheet(); render();
  if (hit && typeof mqSendReply === 'function') mqSendReply(hit);
  toast('اتحفظ الرد', 'ok');
}

/* ---------- v48: طلباتي للزائر ---------- */
function guestOrdersSheet() {
  var list = (db.requests || []).slice().sort(function (a, b) { return b.ts - a.ts; }).slice(0, 12);
  var h = sheetHead('طلباتي');
  h += '<div class="sheet-body">';
  if (!list.length) {
    h += '<div class="card empty">' + icon('clock') + 'ما بعتّ ولا طلب لسه.</div>';
  } else {
    h += '<div class="card list">';
    list.forEach(function (r) {
      var names = (r.items || []).map(function (i) { return i.name + ' ×' + num(i.qty); }).join('، ');
      var st = r.status || 'new';
      var lbl = st === 'new' ? 'قيد المراجعة' : (st === 'accepted' ? 'مقبول' : (st === 'delivered' ? 'اتسلّم' : 'مرفوض'));
      var cls = st === 'new' ? 'low' : (st === 'rejected' ? 'out' : 'ok');
      h += '<div class="list-row"><span class="grow"><span class="t">' + arDateShort(r.ts) + ' ' + arTime(r.ts) + '</span>' +
        '<span class="s">' + esc(names) +
        (r.note ? '<br>ملاحظتك: ' + esc(r.note) : '') +
        (r.reply ? '<br><b class="r-note">رد المحل: ' + esc(r.reply) + '</b>' : '') + '</span></span>' +
        '<span class="end"><span class="amt">' + money0(r.total) + '</span>' +
        '<span class="pill ' + cls + '">' + lbl + '</span>' +
        '<button class="mini ok" data-act="g-again-one" data-id="' + r.id + '">أعد الطلب</button></span></div>';
    });
    h += '</div>';
  }
  h += '<button class="btn btn-quiet btn-block" data-act="close-sheet">تم</button></div>';
  openSheet(h);
}

/* ---------- v49: لصق طلب من واتساب ---------- */
var pasteText = '', pasteParsed = null;
function pasteOrderSheet() {
  var h = sheetHead('لصق طلب من واتساب');
  h += '<div class="sheet-body">';
  h += '<p class="muted" style="font-size:12.5px;text-align:center;line-height:1.7">' +
    'الصق هنا نص الرسالة اللي وصلتك على واتساب — الأصناف والأسعار وكود الطلب اللي تحت.</p>';
  h += '<div class="field"><label for="i-paste">نص الرسالة</label>' +
    '<textarea id="i-paste" rows="6" placeholder="الصق الرسالة هنا">' + esc(pasteText) + '</textarea></div>';
  if (pasteParsed && pasteParsed === 'bad') {
    h += '<div class="card empty">' + icon('alert') + 'النص ده مش طلب من التطبيق.</div>';
  }
  if (pasteParsed && pasteParsed.ok) {
    var pr = pasteParsed.req;
    var dup = (db.requests || []).some(function (r) { return r.id === pr.id; });
    h += '<div class="card list">';
    h += '<div class="list-row"><span class="grow"><span class="t">' + esc(pr.name) + '</span>' +
      '<span class="s">' + arDateShort(pr.ts) + ' ' + arTime(pr.ts) + (pr.note ? ' · ملاحظة: ' + esc(pr.note) : '') + '</span></span>' +
      '<span class="end"><span class="amt">' + money0(pr.total) + '</span></span></div>';
    (pr.items || []).forEach(function (it) {
      h += '<div class="list-row"><span class="grow"><span class="t">' + esc(it.name) + '</span>' +
        '<span class="s">' + (it.service ? 'خدمة' : num(it.qty) + ' ' + esc(it.unit || '') + ' × ' + num(it.sell)) + '</span></span>' +
        '<span class="end"><span class="amt">' + money0(it.sell * it.qty) + '</span></span></div>';
    });
    h += '</div>';
    if (dup) {
      h += '<div class="card empty">' + icon('alert') + 'الطلب ده مسجل قبل كده.</div>';
    } else {
      h += '<button class="btn btn-primary btn-block" data-act="paste-save">سجّل الطلب</button>';
    }
  }
  h += '<button class="btn btn-quiet btn-block" data-act="paste-read">اقرأ الطلب من النص</button>';
  h += '<button class="btn btn-quiet btn-block" data-act="close-sheet">إلغاء</button></div>';
  openSheet(h);
}
function pasteOrderRead() {
  var ta = document.getElementById('i-paste');
  pasteText = ta ? ta.value : pasteText;
  var r = parseOrderCode(pasteText);
  pasteParsed = r.ok ? r : 'bad';
  pasteOrderSheet();
}
function pasteOrderSave() {
  if (!pasteParsed || !pasteParsed.ok) { toast('النص ده مش طلب من التطبيق', 'err'); return; }
  var r = pasteParsed.req;
  db.requests = db.requests || [];
  if (db.requests.some(function (x) { return x.id === r.id; })) { toast('الطلب ده مسجل قبل كده', 'err'); return; }
  db.requests.push(r);
  audit('paste-order', 'طلب ملصوق من واتساب · ' + r.name + ' · ' + money0(r.total));
  saveDB();
  pasteText = ''; pasteParsed = null;
  render();
  requestsSheet();
  toast('اتسجل الطلب من واتساب', 'ok');
}

/* ---------- v48: تعديل أسعار سريع ---------- */
function quickPricesSheet() {
  var list = db.products.slice().sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'ar'); });
  var h = sheetHead('تعديل أسعار سريع');
  h += '<div class="sheet-body">';
  if (!list.length) {
    h += '<div class="card empty">' + icon('box') + 'ما في أصناف بعد.</div>';
  } else {
    h += '<p class="muted" style="font-size:12.5px;text-align:center">عدّل سعر البيع في الخانات واحفظ مرة واحدة.</p>';
    h += '<div class="card list">';
    list.forEach(function (p) {
      h += '<div class="list-row"><span class="grow"><span class="t">' + esc(p.name) + '</span>' +
        '<span class="s">' + esc(p.unit || '') + (isService(p) ? ' · خدمة' : '') + '</span></span>' +
        '<span class="end"><input class="qp-in" inputmode="decimal" data-qp="' + p.id + '" value="' + num(p.sell) + '"></span></div>';
    });
    h += '</div>';
    h += '<button class="btn btn-primary btn-block" data-act="qp-save">حفظ الأسعار</button>';
  }
  h += '<button class="btn btn-quiet btn-block" data-act="close-sheet">إلغاء</button></div>';
  openSheet(h);
}
function quickPricesSave() {
  var ins = document.querySelectorAll('[data-qp]'), n = 0;
  Array.prototype.forEach.call(ins, function (el) {
    var p = productById(el.dataset.qp);
    if (!p) return;
    var v = Number(String(el.value).replace(/[^\d.]/g, ''));
    if (!isFinite(v) || v < 0) return;
    v = Math.round(v * 100) / 100;
    if (v !== Math.round((Number(p.sell) || 0) * 100) / 100) { p.sell = v; n++; }
  });
  if (!n) { toast('ما في تغيير في الأسعار', 'ok'); return; }
  db.settings.pricesUpdatedAt = Date.now();
  audit('quick-prices', 'تعديل أسعار ' + n + ' صنف');
  saveDB(); clearCaches(); closeSheet(); render();
  toast('اتحدّثت أسعار ' + n + ' صنف', 'ok');
}

/* ---------- v48: نسخة احتياطية تلقائية ---------- */
var AB_KEY = (typeof KEY === 'string' ? KEY : 'dukkani.db.v1') + '.autobak';
function autoBackupAt() {
  try { return Number(localStorage.getItem(AB_KEY + '.at') || 0) || 0; } catch (e) { return 0; }
}
function autoBackupTick() {
  try {
    if (Date.now() - autoBackupAt() < 86400000) return;
    localStorage.setItem(AB_KEY, JSON.stringify(db));
    localStorage.setItem(AB_KEY + '.at', String(Date.now()));
  } catch (e) {}
}
function autoBackupRestoreSheet() {
  var at = autoBackupAt();
  var h = sheetHead('استعادة النسخة التلقائية');
  h += '<div class="sheet-body">';
  if (!at) {
    h += '<div class="card empty">' + icon('download') + 'ما في نسخة تلقائية بعد.<br>بتتعمل لوحدها أول ما تفتح التطبيق.</div>';
  } else {
    h += '<p class="muted" style="font-size:13.5px;text-align:center;line-height:1.8">النسخة اللي عندنا من ' +
      arDateShort(at) + ' ' + arTime(at) + '.<br>الاستعادة بترجّع الأصناف والمبيعات والطلبات زي ما كانوا وقتها.</p>';
    h += '<button class="btn btn-primary btn-block" data-act="autobak-do">استعادة النسخة</button>';
  }
  h += '<button class="btn btn-quiet btn-block" data-act="close-sheet">إلغاء</button></div>';
  openSheet(h);
}
function autoBackupRestore() {
  var raw = null;
  try { raw = localStorage.getItem(AB_KEY); } catch (e) {}
  if (!raw) { toast('ما في نسخة تلقائية', 'err'); return; }
  var d = null;
  try { d = JSON.parse(raw); } catch (e) { d = null; }
  if (!d || !d.products) { toast('النسخة التلقائية تالفة', 'err'); return; }
  Object.keys(d).forEach(function (k) { db[k] = d[k]; });
  if (!db.settings) db.settings = {};
  saveDB(); clearCaches(); closeSheet(); render();
  toast('رجّعنا بيانات ' + arDateShort(autoBackupAt()), 'ok');
}

/* ---------- v48: تصدير طلبات العملاء CSV ---------- */
function requestsCSV() {
  var rows = [['التاريخ', 'الاسم', 'الأصناف', 'الإجمالي', 'الحالة', 'ملاحظة العميل', 'رد المحل']];
  (db.requests || []).slice().sort(function (a, b) { return a.ts - b.ts; }).forEach(function (r) {
    rows.push([
      arDateShort(r.ts) + ' ' + arTime(r.ts), r.name || '',
      (r.items || []).map(function (i) { return i.name + ' x' + i.qty; }).join(' | '),
      String(r.total || 0), r.status || 'new', r.note || '', r.reply || ''
    ]);
  });
  var csv = '\ufeff' + rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n');
  var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'dukkani-requests-' + dayKey(Date.now()) + '.csv';
  document.body.appendChild(a); a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  toast('نزّلنا ملف الطلبات', 'ok');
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
  var mine = { 'g-chip': 1, 'use-sug': 1, 'pref-mode': 1, 'pref-font': 1, 'req-reply': 1, 'req-reply-save': 1,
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
    var q = Number(i.qty) || 0;
    var sell = p ? (Number(p.sell) || 0) : (Number(i.sell) || 0);
    var buy = p ? (Number(p.buy) || 0) : 0;
    items.push({
      id: p ? p.id : (i.id || ''), vid: '', name: p ? p.name : (i.name || ''),
      unit: p ? p.unit : (i.unit || ''), qty: q, sell: sell, buy: buy
    });
    total += sell * q;
    cost += buy * q;
  });
  if (!items.length) { toast('أصناف الطلب مش موجودة', 'err'); return; }
  var sh = openShift();
  var u = currentUser();
  var sale = {
    id: uid('s'), no: db.seq.sale++, ts: Date.now(), items: items,
    subtotal: total, discount: 0, total: total, cost: cost, profit: Math.round((total - cost) * 100) / 100,
    pay: 'cash', customerId: null, paid: total, change: 0,
    shiftId: sh ? sh.id : '', userId: u.id || '', userName: u.name || '',
    redeemPts: 0, redeemVal: 0, earnPts: 0, fromRequest: r.id, guestName: r.name, note: r.note || ''
  };
  db.sales.push(sale);
  items.forEach(function (it) {
    var p = productById(it.id);
    if (p) p.qty = Math.max(0, Math.round((Number(p.qty) - it.qty) * 100) / 100);
  });
  r.status = 'delivered'; r.saleId = sale.id;
  audit('request-invoice', 'فاتورة ' + sale.no + ' من طلب ' + r.name);
  saveDB(); clearCaches(); render();
  toast('اتعملت فاتورة رقم ' + sale.no + ' من طلب ' + r.name, 'ok');
  receiptSheet(sale.id);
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
  var __c = s.customerId ? (typeof customerById === 'function' ? customerById(s.customerId) : null) : null;
  if (__c) { x.textAlign = 'left'; x.fillStyle = 'rgba(255,255,255,.9)'; x.font = '600 19px ' + F; x.fillText('العميل: ' + __c.name, pad, 104); x.textAlign = 'right'; }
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
  if (s.note) {
    var __nn = String(s.note);
    if (__nn.length > 44) __nn = __nn.slice(0, 43) + '…';
    x.fillStyle = '#C2542B'; x.font = '600 18px ' + F;
    x.fillText('ملاحظة: ' + __nn, W - pad, y); y += 30;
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
  var nnew = (db.requests || []).filter(function (r) { return r.status === 'new'; }).length;
  h += '<button class="q4" data-act="req-all">' + icon('book') + '<span>الطلبات</span>' +
    (nnew ? '<i class="q4-badge">' + num(nnew) + '</i>' : '') + '</button>';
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


/* ---------- v46: مشاركة قائمة الأسعار كصورة ---------- */
function priceListCanvas() {
  var list = (db.products || []).filter(function (p) { return p.available !== false; })
    .sort(function (a, b) { return a.name.localeCompare(b.name, 'ar'); });
  var W = 720, pad = 36, rowH = 54;
  var H = 250 + list.length * rowH + 120;
  var c = document.createElement('canvas');
  c.width = W; c.height = H;
  var x = c.getContext('2d');
  x.direction = 'rtl'; x.textAlign = 'right'; x.textBaseline = 'alphabetic';
  var F = '-apple-system, "Segoe UI", "Noto Naskh Arabic", Tahoma, sans-serif';
  x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#1B2540'; x.fillRect(0, 0, W, 140);
  x.fillStyle = '#FFFFFF'; x.font = '700 34px ' + F;
  x.fillText((db.shop && db.shop.name) || '', W - pad, 62);
  x.fillStyle = 'rgba(255,255,255,.75)'; x.font = '600 19px ' + F;
  x.fillText('قائمة الأسعار · ' + arDateShort(Date.now()), W - pad, 100);
  if (db.shop && db.shop.phone) { x.textAlign = 'left'; x.fillText(db.shop.phone, pad, 100); x.textAlign = 'right'; }
  var y = 200;
  list.forEach(function (p) {
    x.fillStyle = '#1B2540'; x.font = '700 22px ' + F; x.textAlign = 'right';
    x.fillText(String(p.name), W - pad, y);
    x.fillStyle = '#5B6472'; x.font = '600 16px ' + F;
    x.fillText(p.unit || '', W - pad, y + 22);
    x.textAlign = 'left'; x.fillStyle = '#1B2540'; x.font = '700 22px ' + F;
    x.fillText(num(p.sell) + ' ' + CURRENCY, pad, y);
    x.textAlign = 'right';
    y += rowH;
  });
  x.fillStyle = '#8A93A3'; x.font = '600 16px ' + F;
  x.fillText('الأسعار قابلة للتغيير — للاستفسار واتساب المحل', W - pad, y + 30);
  return c;
}
function sharePriceList() {
  var c = priceListCanvas();
  c.toBlob(function (blob) {
    if (!blob) { toast('المتصفح ما بيدعم الصور', 'err'); return; }
    var file = null;
    try { file = new File([blob], 'prices.png', { type: 'image/png' }); } catch (e) {}
    var txt = 'قائمة أسعار ' + ((db.shop && db.shop.name) || '');
    if (file && navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
      navigator.share({ files: [file], text: txt }).catch(function () {
        saveBlobAs(blob, 'prices-' + Date.now() + '.png');
        toast('نزّلنا صورة قائمة الأسعار', 'ok');
      });
    } else {
      saveBlobAs(blob, 'prices-' + Date.now() + '.png');
      toast('نزّلنا صورة قائمة الأسعار — ابعتها في واتساب', 'ok');
    }
  }, 'image/png');
}

/* ---------- v45: زر فوق العائم في الكتالوج ---------- */
(function () {
  var btn = null;
  function ensure() {
    var want = uiMode() === 'user';
    if (want && !btn) {
      btn = document.createElement('button');
      btn.className = 'to-top';
      btn.setAttribute('data-act', 'g-top');
      btn.setAttribute('aria-label', 'فوق');
      btn.innerHTML = icon('chev');
      document.body.appendChild(btn);
    } else if (!want && btn) { btn.remove(); btn = null; }
  }
  function sync() {
    ensure();
    if (!btn) return;
    btn.classList.toggle('show', window.scrollY > 320);
  }
  window.addEventListener('scroll', sync, { passive: true });
  document.addEventListener('click', function () { setTimeout(sync, 60); }, true);
  window.__syncToTop = sync;
})();

/* ---------- v41: تسليم الطلب للمحل على واتساب ---------- */
function waNumber() {
  var p = String((db.shop && db.shop.phone) || '0123577469').replace(/[^\d]/g, '');
  p = p.replace(/^0+/, '');
  if (p.indexOf('249') !== 0) p = '249' + p;
  return p;
}
function b64utf8(s) {
  try { return btoa(unescape(encodeURIComponent(String(s)))); } catch (e) { return ''; }
}
function unb64utf8(s) {
  try { return decodeURIComponent(escape(atob(String(s)))); } catch (e) { return ''; }
}
function orderCodeBlock(req) {
  var payload = {
    v: 1, id: req.id, ts: req.ts, name: req.name || '', total: req.total, note: req.note || '',
    items: (req.items || []).map(function (i) {
      return [i.id, i.name, i.unit || '', Number(i.qty) || 1, Number(i.sell) || 0, i.service ? 1 : 0];
    })
  };
  return '--- كود الطلب (متلزمش تغيّره) ---\nDK1.' + b64utf8(JSON.stringify(payload)) + '\n--- نهاية كود الطلب ---';
}
function parseOrderCode(text) {
  var s = String(text || '');
  var m = s.match(/DK1\.([A-Za-z0-9+/=\s]+)/);
  if (!m) return { ok: false, why: 'nocode' };
  var raw = m[1].replace(/\s+/g, '');
  var json = unb64utf8(raw);
  if (!json) return { ok: false, why: 'bad' };
  var d = null;
  try { d = JSON.parse(json); } catch (e) { return { ok: false, why: 'bad' }; }
  if (!d || !d.items || !d.items.length) return { ok: false, why: 'bad' };
  var items = d.items.map(function (a) {
    return { id: a[0], name: a[1], unit: a[2], qty: Number(a[3]) || 1, sell: Number(a[4]) || 0, service: !!a[5] };
  });
  var total = Number(d.total);
  if (!isFinite(total)) total = items.reduce(function (t, i) { return t + i.sell * i.qty; }, 0);
  return {
    ok: true,
    req: {
      id: d.id || uid('r'), ts: Number(d.ts) || Date.now(), name: d.name || 'عميل واتساب',
      items: items, total: Math.round(total * 100) / 100, status: 'new', reply: '',
      note: d.note || '', fromPaste: true
    }
  };
}
function orderText(req) {
  var t = 'طلب جديد من ' + (req.name || 'زائر') + '\n' + ((db.shop && db.shop.name) || '') + '\n';
  t += '———————————\n';
  (req.items || []).forEach(function (it) {
    t += it.service
      ? '• ' + it.name + ' = ' + num(Math.round(it.sell * it.qty * 100) / 100) + ' ' + CURRENCY + '\n'
      : '• ' + it.name + ' × ' + num(it.qty) + ' ' + (it.unit || '') + ' = ' + num(Math.round(it.sell * it.qty * 100) / 100) + ' ' + CURRENCY + '\n';
  });
  t += '———————————\n';
  t += 'الإجمالي: ' + num(Math.round(req.total)) + ' ' + CURRENCY + '\n';
  if (req.note) t += 'ملاحظة: ' + req.note + '\n';
  t += isoLtr(arDateShort(req.ts) + ' · ' + arTime(req.ts));
  t += '\n\n' + orderCodeBlock(req);
  return t;
}
function orderCanvas(req) {
  var items = req.items || [];
  var W = 720, pad = 36, rowH = 62;
  var H = 330 + items.length * rowH + 240;
  var c = document.createElement('canvas');
  c.width = W; c.height = H;
  var x = c.getContext('2d');
  x.direction = 'rtl'; x.textAlign = 'right'; x.textBaseline = 'alphabetic';
  var F = '-apple-system, "Segoe UI", "Noto Naskh Arabic", Tahoma, sans-serif';
  x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#1B2540'; x.fillRect(0, 0, W, 150);
  x.fillStyle = '#FFFFFF'; x.font = '700 34px ' + F;
  x.fillText((db.shop && db.shop.name) || '', W - pad, 66);
  x.fillStyle = 'rgba(255,255,255,.75)'; x.font = '600 20px ' + F;
  x.fillText(db.shop && db.shop.phone ? 'هاتف: ' + db.shop.phone : '', W - pad, 104);
  var y = 205;
  x.fillStyle = '#B4553A'; x.font = '700 26px ' + F;
  x.fillText('طلب جديد', W - pad, y);
  x.fillStyle = '#5B6472'; x.font = '600 19px ' + F;
  x.textAlign = 'left';
  x.fillText(arDateShort(req.ts) + ' · ' + arTime(req.ts), pad, y);
  x.textAlign = 'right';
  y += 30;
  x.fillStyle = '#1B2540'; x.font = '700 22px ' + F;
  x.fillText('الاسم: ' + (req.name || 'زائر'), W - pad, y);
  y += 20;
  x.strokeStyle = '#E4E8EE'; x.lineWidth = 2;
  x.beginPath(); x.moveTo(pad, y); x.lineTo(W - pad, y); x.stroke();
  y += 42;
  items.forEach(function (it) {
    x.fillStyle = '#1B2540'; x.font = '700 22px ' + F; x.textAlign = 'right';
    x.fillText(String(it.name), W - pad, y);
    x.fillStyle = '#5B6472'; x.font = '600 17px ' + F;
    x.fillText(it.service ? 'خدمة' : (num(it.qty) + ' ' + (it.unit || '') + ' × ' + num(it.sell)), W - pad, y + 26);
    x.fillStyle = '#1B2540'; x.font = '700 22px ' + F; x.textAlign = 'left';
    x.fillText(num(Math.round(it.sell * it.qty * 100) / 100), pad, y + 10);
    x.textAlign = 'right';
    y += rowH;
  });
  y += 6;
  x.strokeStyle = '#E4E8EE'; x.beginPath(); x.moveTo(pad, y); x.lineTo(W - pad, y); x.stroke();
  y += 50;
  x.fillStyle = '#1B2540'; x.font = '700 26px ' + F; x.textAlign = 'right';
  x.fillText('الإجمالي', W - pad, y);
  x.textAlign = 'left'; x.fillText(num(Math.round(req.total)) + ' ' + CURRENCY, pad, y);
  x.textAlign = 'right';
  y += 52;
  if (req.note) {
    x.fillStyle = '#5B6472'; x.font = '600 18px ' + F;
    x.fillText('ملاحظة: ' + String(req.note).slice(0, 60), W - pad, y);
    y += 30;
  }
  x.fillStyle = '#8A93A3'; x.font = '600 17px ' + F;
  x.fillText('الطلب وصل من تطبيق ' + ((db.shop && db.shop.name) || ''), W - pad, y);
  return c;
}
function orderBlob(req) {
  var c = orderCanvas(req);
  return new Promise(function (res) {
    if (c.toBlob) c.toBlob(function (b) { res(b); }, 'image/png');
    else res(null);
  });
}
function deliverOrderWA(req) {
  var txt = orderText(req);
  var num2 = waNumber();
  orderBlob(req).then(function (blob) {
    var file = null;
    try { if (blob) file = new File([blob], 'order-' + req.id + '.png', { type: 'image/png' }); } catch (e) {}
    if (file && navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
      navigator.share({ files: [file], text: txt }).then(function () {
        toast('الطلب اتبعت واتساب للمحل', 'ok');
      }).catch(function () {
        fallbackOrderWA(blob, txt, num2);
      });
    } else {
      fallbackOrderWA(blob, txt, num2);
    }
  });
}
function saveBlobAs(blob, name) {
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
}
function fallbackOrderWA(blob, txt, num2) {
  if (blob) saveBlobAs(blob, 'order-' + Date.now() + '.png');
  var url = 'https://wa.me/' + num2 + '?text=' + encodeURIComponent(txt);
  try { window.open(url, '_blank'); } catch (e) { location.href = url; }
  toast('نزّلنا صورة الطلب — ابعتها في واتساب المحل', 'ok');
  }

/* ================= v51 ================= */
/* 1) نص الواجهة حسب القناة الفعلية */
function orderViaState() {
  if (typeof customerShop !== 'function' || !customerShop()) return 'wa';
  return (typeof mqState === 'function' && mqState() === 'on') ? 'direct' : 'queue';
}
function orderViaNoteHTML() {
  var s = orderViaState();
  if (s === 'direct') return '<p class="wa-note"><i class="wa-ico">' + icon('check') + '</i>طلبك بيوصل المحل مباشرة جوه التطبيق</p>';
  if (s === 'queue') return '<p class="wa-note"><i class="wa-ico">' + icon('clock') + '</i>النت واقف — طلبك بيتحفظ وبيتبعت لوحده أول ما يرجع</p>';
  return '<p class="wa-note"><i class="wa-ico">' + icon('wa') + '</i>الطلب بيوصل للمحل على واتساب</p>';
}

/* 2) مواعيد العمل وحالة المحل */
function shopHours() {
  var h = (db.settings && db.settings.hours) || null;
  return (h && h.on) ? h : null;
}
function minutesOf(v) {
  var m = String(v || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return -1;
  var hh = Number(m[1]), mm = Number(m[2]);
  if (hh > 23 || mm > 59) return -1;
  return hh * 60 + mm;
}
function hhmmLabel(v) {
  var t = minutesOf(v);
  if (t < 0) return '';
  var hh = Math.floor(t / 60), mm = t % 60;
  var ap = hh < 12 ? 'ص' : 'م';
  var h12 = hh % 12; if (!h12) h12 = 12;
  return num(h12) + ':' + (mm < 10 ? '0' + mm : String(mm)) + ' ' + ap;
}
function shopOpenState() {
  var h = shopHours();
  if (!h) return { known: false, open: true, label: '' };
  if (h.closed) return { known: true, open: false, label: 'مقفول مؤقتاً' };
  var f = minutesOf(h.from), t = minutesOf(h.to);
  if (f < 0 || t < 0 || f === t) return { known: false, open: true, label: '' };
  var d = new Date(), cur = d.getHours() * 60 + d.getMinutes();
  var open = (f < t) ? (cur >= f && cur < t) : (cur >= f || cur < t);
  return { known: true, open: open, label: open ? 'فاتح دلوقتي' : ('مقفول · يفتح ' + hhmmLabel(h.from)) };
}
function hoursSheet() {
  var h = (db.settings && db.settings.hours) || {};
  var on = !!h.on, from = h.from || '08:00', to = h.to || '22:00', closed = !!h.closed;
  var st = shopOpenState();
  var s = sheetHead('مواعيد العمل');
  s += '<div class="sheet-body">';
  s += '<p class="muted" style="font-size:13px;text-align:center;line-height:1.8">لما تشغّل المواعيد، الكتالوج بيوري للزبون «فاتح دلوقتي» أو «مقفول · يفتح ...»، وبيطلع تحذير في السلة وقت الإغلاق.</p>';
  s += '<div class="card list"><button class="list-row" data-act="hours-toggle"><span class="grow">' +
    '<span class="t">شغّل مواعيد العمل</span><span class="s">' + (on ? 'شغالة — الكتالوج بيوري الحالة' : 'مقفولة — الكتالوج ما بيوريش حالة') + '</span></span>' +
    '<span class="end"><span class="pill ' + (on ? 'ok' : 'low') + '">' + (on ? 'شغال' : 'مقفول') + '</span></span></button></div>';
  s += '<div class="field-row">' +
    '<div class="field"><label for="i-hfrom">من</label><input id="i-hfrom" type="time" value="' + esc(from) + '"></div>' +
    '<div class="field"><label for="i-hto">لـ</label><input id="i-hto" type="time" value="' + esc(to) + '"></div>' +
    '</div>';
  s += '<p class="muted" style="font-size:12.5px;text-align:center">دلوقتي: <b>' + esc(st.known ? st.label : 'ما فيش مواعيد') + '</b></p>';
  s += '<button class="btn btn-quiet btn-block" data-act="hours-closed">' +
    (closed ? 'رجّع المحل مفتوح' : 'اقفل المحل مؤقتاً (إجازة)') + '</button>';
  s += '<button class="btn btn-primary btn-block" data-act="hours-save">' + icon('check') + 'حفظ المواعيد</button>';
  s += '<button class="btn btn-quiet btn-block" data-act="close-sheet">إلغاء</button></div>';
  openSheet(s);
}
function hoursSave() {
  var f = (document.getElementById('i-hfrom') || {}).value || '08:00';
  var t = (document.getElementById('i-hto') || {}).value || '22:00';
  if (minutesOf(f) < 0 || minutesOf(t) < 0) { toast('اكتب الوقت صح', 'err'); return; }
  db.settings.hours = db.settings.hours || {};
  db.settings.hours.from = f;
  db.settings.hours.to = t;
  db.settings.hours.on = true;
  saveDB(); closeSheet(); render();
  toast('اتحفظت المواعيد — ' + shopOpenState().label, 'ok');
}
function hoursToggle() {
  db.settings.hours = db.settings.hours || { from: '08:00', to: '22:00' };
  db.settings.hours.on = !db.settings.hours.on;
  saveDB(); hoursSheet(); render();
}
function hoursClosedToggle() {
  db.settings.hours = db.settings.hours || { from: '08:00', to: '22:00', on: true };
  db.settings.hours.closed = !db.settings.hours.closed;
  saveDB(); hoursSheet(); render();
}

/* 4) تحذير نقص المخزون في الطلب */
function requestShortHTML(r) {
  var out = [];
  ((r && r.items) || []).forEach(function (i) {
    var p = productById(i.id);
    if (!p || isService(p)) return;
    var have = Number(p.qty) || 0, need = Number(i.qty) || 0;
    if (need > have) out.push(esc(p.name) + ' (مطلوب ' + num(need) + ' · متوفر ' + num(have) + ')');
  });
  if (!out.length) return '';
  return '<div class="short-warn">' + icon('alert') + '<span>ناقص في المخزون: ' + out.join('، ') + '</span></div>';
}

/* 5) أرشفة الطلبات القديمة */
function archiveOldRequests() {
  var cut = Date.now() - 30 * 86400000;
  var old = (db.requests || []).filter(function (r) { return r.status !== 'new' && (Number(r.ts) || 0) < cut; });
  if (!old.length) { toast('ما في طلبات قديمة تتأرشف', 'ok'); return; }
  confirmSheet('أرشفة الطلبات القديمة',
    'هنتشيل <b>' + num(old.length) + '</b> طلب مخلّص أقدم من 30 يوم من القايمة، وتتحفظ في الأرشيف (ما بتتمسحش).',
    'أرشفة', function () {
      var ids = {};
      old.forEach(function (r) { ids[r.id] = 1; });
      db.requestsArchive = (db.requestsArchive || []).concat(old);
      if (db.requestsArchive.length > 3000) db.requestsArchive = db.requestsArchive.slice(-3000);
      db.requests = (db.requests || []).filter(function (r) { return !ids[r.id]; });
      saveDB(); requestsSheet(); render();
      toast('اتأرشف ' + num(old.length) + ' طلب', 'ok');
    });
}

/* 6) شارة عدد الطلبات الجديدة على شريط التنقل */
function updateReqBadge() {
  var b = document.getElementById('req-badge');
  if (!b) return;
  var n = (db.requests || []).filter(function (r) { return r.status === 'new'; }).length;
  if (n > 0) { b.textContent = num(n); b.hidden = false; }
  else { b.textContent = ''; b.hidden = true; }
}

/* مفاتيح v51 */
document.addEventListener('click', function (e) {
  var el = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
  if (!el) return;
  var act = el.dataset.act;
  var mine = { 'hours-sheet': 1, 'hours-toggle': 1, 'hours-save': 1, 'hours-closed': 1, 'req-archive': 1, 'sound-toggle': 1, 'g-again-one': 1 };
  if (!mine[act]) return;
  e.preventDefault(); e.stopPropagation();
  if (act === 'hours-sheet') hoursSheet();
  else if (act === 'hours-toggle') hoursToggle();
  else if (act === 'hours-save') hoursSave();
  else if (act === 'hours-closed') hoursClosedToggle();
  else if (act === 'req-archive') archiveOldRequests();
  else if (act === 'g-again-one') {
    var pr = (db.requests || []).filter(function (r) { return r.id === el.dataset.id; })[0];
    if (!pr) return;
    var added = 0, skipped = [];
    (pr.items || []).forEach(function (i) {
      var p = productById(i.id);
      if (p && p.available !== false && (isService(p) || stockState(p) !== 'out')) {
        guestCart[p.id] = Math.min(999, Number(i.qty) || 1); added++;
      } else { skipped.push(i.name); }
    });
    gcSave();
    if (!added) { toast('أصناف الطلب ده مش متوفرة دلوقتي', 'err'); return; }
    guestCartSheet();
    toast(skipped.length ? ('اتضاف ' + num(added) + ' صنف — مش متوفر: ' + skipped.join('، '))
      : ('اتضاف ' + num(added) + ' صنف للسلة'), 'ok');
  }
  else if (act === 'sound-toggle') {
    db.settings.orderSound = (db.settings.orderSound === false);
    saveDB(); render();
    toast(db.settings.orderSound ? 'صوت الطلبات شغال' : 'صوت الطلبات مقفول', 'ok');
  }
});
/* نهاية الملف — علامة سطر أخير ثابتة عشان المحررات ما تعيدش التنسيق */
