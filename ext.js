/* ext.js v1 — حزمة تحسينات (v49): ١٠ للإدارة + ١٠ للزبون.
   كلها إضافات فوق الشاشات الموجودة: ما بتغيّرش شكل التطبيق الأساسي ولا المزامنة ولا بوابة الأدمن. */

/* ================= حالة مساعدة ================= */
var EX_KEY = NS + 'ext.v1';
var exS = null;
function exState() {
  if (exS) return exS;
  try { exS = JSON.parse(localStorage.getItem(EX_KEY) || 'null') || {}; } catch (e) { exS = {}; }
  exS.seen = exS.seen || {};
  return exS;
}
function exSave() { try { localStorage.setItem(EX_KEY, JSON.stringify(exState())); } catch (e) {} }
function exDays(ts) { return Math.max(0, Math.floor((Date.now() - (Number(ts) || Date.now())) / 86400000)); }
function exOpen(html) { try { openSheet(html); } catch (e) { } }
function exToast(m, k) { try { toast(m, k || 'ok'); } catch (e) { } }
function exWa(phone, text) {
  var n = String(phone || '').replace(/[^\d]/g, '');
  if (n.indexOf('00') === 0) n = n.slice(2);
  if (n.length === 10 && n.indexOf('0') === 0) n = '249' + n.slice(1);
  if (n.length < 9) return null;
  return 'https://wa.me/' + n + '?text=' + encodeURIComponent(text);
}
function exShareText(text, title) {
  try {
    if (navigator.share) { navigator.share({ text: text, title: title || '' }).catch(function () { }); return true; }
  } catch (e) { }
  try { copyText(text); exToast('اتنسخ النص — الصقه في الواتساب'); return true; } catch (e2) { return false; }
}

/* ================= ١) أولويات اليوم في الرئيسية ================= */
function exAgedDebts() {
  var out = [];
  (db.customers || []).forEach(function (c) {
    var bal = balanceOf(c.id);
    if (bal <= 0) return;
    var oldest = 0;
    (db.entries || []).forEach(function (e) {
      if (e.customerId !== c.id) return;
      if (e.type !== 'charge') return;
      if (!oldest || e.ts < oldest) oldest = e.ts;
    });
    out.push({ c: c, bal: bal, days: oldest ? exDays(oldest) : 0, ts: oldest });
  });
  out.sort(function (a, b) { return b.days - a.days; });
  return out;
}
function exNewReqs() { return (db.requests || []).filter(function (r) { return r.status === 'new'; }); }
function exPrioHTML() {
  var out = (db.products || []).filter(function (p) { return !p.service && stockState(p) === 'out'; }).length;
  var low = lowStock().length;
  var aged = exAgedDebts().filter(function (x) { return x.days >= 30; });
  var reqs = exNewReqs().length;
  if (!out && !low && !aged.length && !reqs) return '';
  var h = '<div class="ex-prio">';
  if (out) h += '<button class="ex-chip red" data-act="x-out">' + icon('x') + num(out) + ' نفدت</button>';
  if (low) h += '<button class="ex-chip amber" data-act="x-low">' + icon('alert') + num(low) + ' ناقصة</button>';
  if (reqs) h += '<button class="ex-chip" data-act="x-reqs">' + icon('clock') + num(reqs) + ' طلب جديد</button>';
  if (aged.length) h += '<button class="ex-chip amber" data-act="x-aging">' + icon('clock') + num(aged.length) + ' دين قديم</button>';
  h += '</div>';
  return h;
}

/* ================= ٢+٣) أعمار الديون + تذكير واتساب ================= */
function exAgingSheet() {
  var list = exAgedDebts();
  var h = sheetHead('أعمار الديون');
  h += '<div class="sheet-body">';
  if (!list.length) {
    h += '<div class="card empty">' + icon('check') + 'ما في ديون مفتوحة.</div>';
    h += '<button class="btn btn-quiet btn-block" data-act="close-sheet">إغلاق</button></div>';
    exOpen(h); return;
  }
  var old30 = list.filter(function (x) { return x.days >= 30; });
  var sumOld = old30.reduce(function (s, x) { return s + x.bal; }, 0);
  h += '<div class="card" style="padding:12px"><div class="ex-kv"><span>إجمالي الديون</span><b>' + money0(list.reduce(function (s, x) { return s + x.bal; }, 0)) + '</b></div>' +
    '<div class="ex-kv"><span>متأخر أكثر من ٣٠ يوم</span><b>' + money0(sumOld) + ' · ' + num(old30.length) + ' عميل</b></div></div>';
  h += '<div class="h-sec"><span>الأقدم أولاً</span></div><div class="card list">';
  list.forEach(function (x) {
    var txt = 'تذكير ودّي: عليك عند ' + (db.shop.name || 'المحل') + ' مبلغ ' + money0(x.bal) + '. كودك ' + custCodeFmt(custCodeFor(x.c)) + '. شكراً لك.';
    var link = exWa(x.c.phone, txt);
    h += '<div class="list-row"><span class="grow"><span class="t">' + esc(x.c.name) + '</span>' +
      '<span class="s">' + money0(x.bal) + ' · ' + (x.days ? 'أقدم دين من ' + num(x.days) + ' يوم' : 'ما في تاريخ') + '</span></span>' +
      '<span class="req-acts">' +
      (link ? '<a class="mini ok" href="' + link + '" target="_blank" rel="noopener">تذكير</a>' : '<button class="mini" data-act="x-copy-remind" data-id="' + x.c.id + '">نسخ</button>') +
      '<button class="mini" data-act="open-customer" data-id="' + x.c.id + '">الحساب</button></span></div>';
  });
  h += '</div><button class="btn btn-quiet btn-block" data-act="close-sheet">إغلاق</button></div>';
  exOpen(h);
}
function custCodeFor(c) { return (c && (c.code || '')) || ''; }

/* ================= ٤) تحذير البيع فوق المخزون ================= */
function exOverLines() {
  return cartLines().filter(function (l) {
    if (l.p && l.p.service) return false;
    return Number(l.qty) > Number(l.stock);
  });
}
function exCartWarnHTML() {
  var over = exOverLines();
  if (!over.length) return '';
  var names = over.map(function (l) { return esc(l.name) + ' (' + num(l.stock) + ')'; }).join('، ');
  return '<div class="ex-warn">' + icon('alert') + 'الكمية أكبر من المخزون: ' + names + '</div>';
}

/* ================= ٥) تعبئة المخزون ================= */
function exRefillSheet(pid) {
  var p = productById(pid);
  if (!p) return;
  var need = Math.max(1, Math.round((Number(p.min) || 0) - (Number(p.qty) || 0)));
  var h = sheetHead('وصلت كمية · ' + p.name);
  h += '<div class="sheet-body">';
  h += '<div class="ex-kv"><span>المخزون الحالي</span><b>' + num(p.qty) + ' ' + esc(p.unit || '') + '</b></div>';
  h += '<label class="fld"><span>الكمية الواصلة</span><input id="x-add" type="number" inputmode="decimal" min="0" step="any" value="' + need + '"></label>';
  h += '<label class="fld"><span>سعر الشراء (لو اتغير)</span><input id="x-buy" type="number" inputmode="decimal" min="0" step="any" value="' + (Number(p.buy) || 0) + '"></label>';
  h += '<button class="btn btn-primary btn-block" data-act="x-refill-save" data-id="' + p.id + '">' + icon('check') + 'حدّث المخزون</button>';
  h += '<button class="btn btn-quiet btn-block" data-act="close-sheet">إلغاء</button></div>';
  exOpen(h);
}
function exRefillSave(pid) {
  var p = productById(pid);
  if (!p) return;
  var add = Number((document.getElementById('x-add') || {}).value);
  var buy = Number((document.getElementById('x-buy') || {}).value);
  if (!isFinite(add) || add < 0) { exToast('كمية غير صحيحة', 'err'); return; }
  var from = Number(p.qty) || 0;
  p.qty = from + add;
  if (isFinite(buy) && buy > 0) p.buy = buy;
  var u = currentUser ? currentUser() : {};
  db.stockTakes = db.stockTakes || [];
  db.stockTakes.push({ id: uid('st'), ts: Date.now(), productId: p.id, name: p.name, from: from, to: p.qty, note: 'تعبئة', userId: u.id || '', userName: u.name || '' });
  try { audit('refill', p.name + ' +' + add); } catch (e) { }
  saveDB(); closeSheet(); render();
  exToast('اتحدث المخزون · ' + p.name + ' ' + num(p.qty));
}
function exLowListSheet() {
  var list = lowStock();
  var h = sheetHead('أصناف لازم تشتريها');
  h += '<div class="sheet-body">';
  if (!list.length) { h += '<div class="card empty">' + icon('check') + 'كل الأصناف متوفرة.</div>'; }
  else {
    h += '<div class="card list">';
    list.forEach(function (p) {
      var need = Math.max(0, Math.round((Number(p.min) || 0) - (Number(p.qty) || 0)));
      h += '<div class="list-row"><span class="grow"><span class="t">' + esc(p.name) + '</span>' +
        '<span class="s">باقي ' + num(p.qty) + ' ' + esc(p.unit || '') + (need ? ' · ناقص ' + num(need) : '') + '</span></span>' +
        '<span class="req-acts"><button class="mini ok" data-act="x-refill" data-id="' + p.id + '">وصلت كمية</button>' +
        '<button class="mini" data-act="edit-product" data-id="' + p.id + '">تعديل</button></span></div>';
    });
    h += '</div>';
    h += '<button class="btn btn-primary btn-block" data-act="x-supplier">' + icon('wa') + 'ابعت قائمة النواقص للمورد</button>';
  }
  h += '<button class="btn btn-quiet btn-block" data-act="close-sheet">إغلاق</button></div>';
  exOpen(h);
}
/* ================= ٦) قائمة النواقص للمورد ================= */
function exSupplierList() {
  var list = lowStock();
  if (!list.length) { exToast('ما في نواقص', 'err'); return; }
  var lines = list.map(function (p) {
    var need = Math.max(0, Math.round((Number(p.min) || 0) - (Number(p.qty) || 0)));
    return '• ' + p.name + ' — باقي ' + num(p.qty) + (need ? ' (ناقص ' + num(need) + ')' : '');
  });
  var txt = 'قائمة النواقص — ' + (db.shop.name || '') + '\n' + lines.join('\n') + '\n' + arDateShort(Date.now());
  exShareText(txt, 'قائمة النواقص');
}

/* ================= ٧) تقفيل اليوم ================= */
function exDayCloseSheet() {
  var now = Date.now();
  var st = dayStats(now);
  var today = salesOfDay(now);
  var newDebt = 0, paid = 0;
  (db.entries || []).forEach(function (e) {
    if (dayKey(e.ts) !== dayKey(now)) return;
    if (e.type === 'charge') newDebt += Number(e.amount) || 0;
    if (e.type === 'payment') paid += Number(e.amount) || 0;
  });
  var top = topSellers(now, 3);
  var sh = openShift();
  var drawer = sh ? Math.round((Number(sh.openingCash) || 0) + Number(typeof shiftCashSales === 'function' ? shiftCashSales() : 0)) : 0;
  var exp = 0;
  (db.expenses || []).forEach(function (x) { if (dayKey(x.ts) === dayKey(now)) exp += Number(x.amount) || 0; });
  var lines = [];
  lines.push('تقفيل يوم ' + arDateShort(now) + ' — ' + (db.shop.name || ''));
  lines.push('مبيعات: ' + num(Math.round(st.total)) + ' ' + CURRENCY + ' · ' + num(st.count) + ' فاتورة');
  lines.push('نقدي: ' + num(Math.round(st.cash)) + ' · آجل: ' + num(Math.round(st.credit)));
  lines.push('ربح: ' + num(Math.round(st.profit)));
  lines.push('ديون جديدة اليوم: ' + num(Math.round(newDebt)) + ' · تحصيل: ' + num(Math.round(paid)));
  if (exp) lines.push('مصاريف: ' + num(Math.round(exp)) + ' · الصافي بعد المصاريف: ' + num(Math.round(st.profit - exp)));
  if (sh) lines.push('الصندوق: ' + num(drawer));
  if (top.length) lines.push('أعلى أصناف: ' + top.map(function (t) { return t.name + ' (' + num(t.qty) + ')'; }).join('، '));
  var txt = lines.join('\n');
  var h = sheetHead('تقفيل اليوم');
  h += '<div class="sheet-body"><div class="card" style="padding:12px">';
  h += '<div class="ex-kv"><span>مبيعات اليوم</span><b>' + money0(Math.round(st.total)) + '</b></div>';
  h += '<div class="ex-kv"><span>عدد الفواتير</span><b>' + num(st.count) + '</b></div>';
  h += '<div class="ex-kv"><span>نقدي</span><b>' + money0(Math.round(st.cash)) + '</b></div>';
  h += '<div class="ex-kv"><span>على الحساب</span><b>' + money0(Math.round(st.credit)) + '</b></div>';
  h += '<div class="ex-kv"><span>الربح</span><b>' + money0(Math.round(st.profit)) + '</b></div>';
  h += '<div class="ex-kv"><span>ديون جديدة اليوم</span><b>' + money0(Math.round(newDebt)) + '</b></div>';
  h += '<div class="ex-kv"><span>تحصيل اليوم</span><b>' + money0(Math.round(paid)) + '</b></div>';
  if (sh) h += '<div class="ex-kv"><span>في الصندوق (وردية مفتوحة)</span><b>' + money0(drawer) + '</b></div>';
  h += '<div class="ex-kv"><span>مصاريف اليوم</span><b>' + money0(Math.round(exp)) + '</b></div>';
  h += '<div class="ex-kv"><span>الصافي بعد المصاريف</span><b>' + money0(Math.round(Number(st.profit) - exp)) + '</b></div>';
  h += '</div>';
  if (top.length) {
    h += '<div class="h-sec"><span>أعلى أصناف اليوم</span></div><div class="card list">';
    top.forEach(function (t) { h += '<div class="list-row"><span class="grow"><span class="t">' + esc(t.name) + '</span><span class="s">' + num(t.qty) + ' · ' + money0(Math.round(t.total)) + '</span></span></div>'; });
    h += '</div>';
  }
  h += '<button class="btn btn-quiet btn-block" data-act="x-exp-add">' + icon('plus') + 'سجّل مصروف</button>';
  h += '<button class="btn btn-primary btn-block" data-act="x-copy-day">' + icon('copy') + 'انسخ ملخص اليوم</button>';
  h += '<button class="btn btn-quiet btn-block" data-act="close-sheet">إغلاق</button></div>';
  exOpen(h);
  exDayText = txt;
}
var exDayText = '';
/* ================= ٨) الأصناف الراكدة ================= */
function exSlowSheet() {
  var since = Date.now() - 30 * 86400000;
  var sold = {};
  (db.sales || []).forEach(function (s) { if (s.ts >= since) (s.items || []).forEach(function (it) { sold[it.id] = 1; }); });
  var list = (db.products || []).filter(function (p) { return !p.service && !sold[p.id]; })
    .map(function (p) { return { p: p, val: (Number(p.qty) || 0) * (Number(p.buy) || 0) }; })
    .sort(function (a, b) { return b.val - a.val; });
  var total = list.reduce(function (s, x) { return s + x.val; }, 0);
  var h = sheetHead('أصناف راكدة');
  h += '<div class="sheet-body">';
  h += '<div class="card" style="padding:12px"><div class="ex-kv"><span>أصناف ما اتباعتش من ٣٠ يوم</span><b>' + num(list.length) + '</b></div>' +
    '<div class="ex-kv"><span>فلوس محبوسة فيها</span><b>' + money0(Math.round(total)) + '</b></div></div>';
  if (list.length) {
    h += '<div class="card list">';
    list.slice(0, 40).forEach(function (x) {
      h += '<div class="list-row"><span class="grow"><span class="t">' + esc(x.p.name) + '</span>' +
        '<span class="s">باقي ' + num(x.p.qty) + ' ' + esc(x.p.unit || '') + ' · رأس مال ' + money0(Math.round(x.val)) + '</span></span>' +
        '<span class="req-acts"><button class="mini" data-act="edit-product" data-id="' + x.p.id + '">تعديل</button></span></div>';
    });
    h += '</div>';
  } else h += '<div class="card empty">' + icon('check') + 'كل الأصناف اتباعت في آخر ٣٠ يوم.</div>';
  h += '<button class="btn btn-quiet btn-block" data-act="close-sheet">إغلاق</button></div>';
  exOpen(h);
}

/* ================= ٩) نسخ صنف ================= */
function exDupProduct(pid) {
  var p = productById(pid);
  if (!p) return;
  var c = JSON.parse(JSON.stringify(p));
  c.id = uid('p');
  c.name = p.name + ' (نسخة)';
  c.qty = 0;
  c.barcode = '';
  c.variants = (p.variants || []).map(function (v) { var n = JSON.parse(JSON.stringify(v)); n.id = uid('v'); n.qty = 0; return n; });
  db.products.push(c);
  saveDB(); closeSheet(); render();
  exToast('اتنسخ الصنف — عدّل الاسم والسعر');
  try { productFormSheet(c.id); } catch (e) { }
}

/* ================= ١٠) تراجع بعد الحذف ================= */
var exUndo = null, exUndoTimer = null;
function exUndoOffer(kind, snap) {
  if (!snap) return;
  var alive = kind === 'p' ? !!productById(snap.id) : !!customerById(snap.id);
  if (alive) return;
  exUndo = { kind: kind, snap: snap };
  var bar = document.getElementById('x-undo');
  if (bar) bar.remove();
  bar = document.createElement('div');
  bar.id = 'x-undo';
  bar.className = 'ex-undo';
  bar.innerHTML = '<span>اتحذف «' + esc(snap.name || '') + '»</span><button data-act="x-undo">تراجع</button>';
  document.body.appendChild(bar);
  clearTimeout(exUndoTimer);
  exUndoTimer = setTimeout(function () { var b = document.getElementById('x-undo'); if (b) b.remove(); exUndo = null; }, 9000);
}
function exUndoRun() {
  if (!exUndo) return;
  if (exUndo.kind === 'p') db.products.push(exUndo.snap);
  else db.customers.push(exUndo.snap);
  saveDB(); render();
  var b = document.getElementById('x-undo'); if (b) b.remove();
  exToast('رجّعنا «' + (exUndo.snap.name || '') + '»');
  exUndo = null;
}

/* ================= الزبون ================= */
var EX_REQ_ST = { 'new': ['قيد المراجعة', ''], accepted: ['المحل قبله', 'ok'], rejected: ['المحل اعتذر', 'low'] };
function exLastReq() {
  var list = (db.requests || []).slice().sort(function (a, b) { return b.ts - a.ts; });
  return list[0] || null;
}
function exUnseenReplies() {
  var s = exState(), n = 0;
  (db.requests || []).forEach(function (r) {
    if (r.status && r.status !== 'new' && s.seen[r.id] !== r.status) n++;
  });
  return n;
}
var EX_PR = 'dukkani.guest.prices.v1';
function exPrices() { try { return JSON.parse(localStorage.getItem(EX_PR) || '{}') || {}; } catch (e) { return {}; } }
function exCatTs() {
  try { var c = rjGet(RK.cat); return (c && c.ts) || 0; } catch (e) { return 0; }
}
function exUserBarHTML() {
  var h = '';
  var last = exLastReq();
  if (last) {
    var stt = EX_REQ_ST[last.status] || EX_REQ_ST['new'];
    var nm = (last.items || []).length ? (last.items[0].name + ((last.items || []).length > 1 ? ' +' + num(last.items.length - 1) : '')) : (last.note || 'طلب مكتوب');
    h += '<div class="ex-last"><span class="grow"><b>آخر طلب</b><i>' + esc(nm) + ' · ' + money0(last.total || 0) + ' · ' + arDateShort(last.ts) + '</i></span>' +
      '<span class="pill ' + stt[1] + '">' + stt[0] + '</span>' +
      '<button class="mini ok" data-act="x-again">اطلب تاني</button>' +
      '<button class="mini" data-act="g-mine">اعرض</button></div>';
  }
  var ts = exCatTs();
  h += '<div class="ex-fresh"><span>' + (ts ? 'الأسعار محدثة ' + arTime(ts) : 'القائمة محفوظة على جهازك') + '</span>' +
    '<button class="mini" data-act="x-refresh">تحديث</button>' +
    '<button class="mini" data-act="x-write">اكتب طلبك</button>' +
    '<button class="mini" data-act="x-about">عن المحل</button>' +
    '<button class="mini" data-act="x-dense">' + (exState().dense ? 'بطاقات كبيرة' : 'عرض مضغوط') + '</button></div>';
  if (!(db.requests || []).length && !guestCount()) {
    h += '<div class="ex-first"><b>كيف تطلب من المحل؟</b><span>١) اختار الصنف ٢) زوّد الكمية ٣) «راجع وأرسل»</span></div>';
  }
  return h;
}
function exAgain() {
  var last = exLastReq();
  if (!last || !(last.items || []).length) { exToast('ما في طلب سابق بأصناف', 'err'); return; }
  var added = 0;
  last.items.forEach(function (it) {
    var p = gProd(it.id);
    if (!p) return;
    var m = maxQty(p), q = Math.min(Number(it.qty) || 1, m);
    if (q > 0) { guestCart[it.id] = q; added++; }
  });
  saveCart();
  render();
  exToast(added ? 'حطينا ' + num(added) + ' صنف في السلة' : 'الأصناف دي مش متوفرة دلوقتي', added ? 'ok' : 'err');
}
function exWriteSheet() {
  var c = custInfo();
  var h = sheetHead('اكتب طلبك');
  h += '<div class="sheet-body"><p class="muted" style="font-size:13.5px">اكتب اللي محتاجه بالكلام — المحل بيشوفه في الطلبات ويرد عليك.</p>';
  h += '<label class="fld"><span>طلبك</span><textarea id="x-txt" rows="4" style="width:100%;padding:10px;border-radius:12px;border:1px solid var(--line);font:inherit"></textarea></label>';
  h += '<label class="fld"><span>اسمك</span><input id="x-name" type="text" value="' + esc(c.name) + '"></label>';
  h += '<label class="fld"><span>تلفونك</span><input id="x-phone" type="tel" inputmode="tel" dir="ltr" value="' + esc(c.phone) + '"></label>';
  h += '<button class="btn btn-primary btn-block" data-act="x-write-send">' + icon('check') + 'أرسل الطلب</button>';
  h += '<button class="btn btn-quiet btn-block" data-act="close-sheet">إلغاء</button></div>';
  exOpen(h);
}
function exWriteSend() {
  var t = String((document.getElementById('x-txt') || {}).value || '').trim();
  if (t.length < 3) { exToast('اكتب طلبك الأول', 'err'); return; }
  var name = String((document.getElementById('x-name') || {}).value || '').trim();
  var phone = String((document.getElementById('x-phone') || {}).value || '').trim();
  var c = custInfo(); c.name = name; c.phone = phone; lsSet(CUST_KEY, c);
  var req = { id: uid('r'), ts: Date.now(), name: name || guestProfile().name, code: custCode(), phone: phone, note: t,
    items: [{ id: 'txt', name: 'طلب مكتوب', unit: '', qty: 1, sell: 0 }], total: 0, status: 'new', reply: '', textOnly: 1 };
  db.requests = db.requests || [];
  db.requests.push(req);
  try { audit('guest-order', 'طلب مكتوب من ' + req.name); } catch (e) { }
  saveDB(); closeSheet(); render();
  if (typeof relayQueue === 'function') relayQueue(req);
  exToast('بنبعت طلبك للمحل…');
  if (typeof relayFlush === 'function') relayFlush();
}
function exAboutSheet() {
  var s = db.shop || {};
  var note = String((db.settings && db.settings.shopNote) || '').trim();
  var h = sheetHead('عن المحل');
  h += '<div class="sheet-body">';
  h += '<div class="card" style="padding:14px"><b style="font-size:17px">' + esc(s.name || '') + '</b>';
  if (s.phone) h += '<div class="ex-kv"><span>التليفون</span><b dir="ltr">' + esc(s.phone) + '</b></div>';
  if (note) h += '<p style="margin:8px 0 0;font-size:14px;line-height:1.7">' + esc(note) + '</p>';
  h += '</div>';
  if (s.phone) h += '<a class="btn btn-quiet btn-block" href="tel:' + esc(s.phone) + '">' + icon('phone') + 'اتصل بالمحل</a>';
  /* v59: أسئلة الزباين — كلام بسيط ودافي، بلغة السوق */
  h += '<div class="h-sec"><span>أسئلة بنتسأل كتير</span></div><div class="card" style="padding:12px 14px">';
  [['كيف أطلب؟', 'اختار الأصناف اللي عايزها، اكتب اسمك ورقمك، وابعت. طلبك بيوصل للمحل على طول.'],
   ['الصنف مش موجود في القايمة؟', 'كلّم المحل على الرقم اللي فوق وقوله عايز شنو، وإن شاء الله يجيبه ليك.'],
   ['الطلب متين يوصل؟', 'المحل بيرد عليك في نفس التطبيق تحت «طلباتي»، وبيتفق معاك على التوصيل.'],
   ['السعر نهائي؟', 'الأسعار اللي في التطبيق هي أسعار المحل. لو في أي تغيير، المحل بيوضحه ليك قبل ما يتم الطلب.'],
   ['الطلب ما اترسل؟', 'لو الشبكة قطعت، طلبك بيتحفظ على جهازك وبيتبعت لوحده أول ما الشبكة ترجع.'],
   ['أقدر أرجع صنف؟', 'كلّم المحل وقوله، وهو بيرتب معاك. راحتك أهم من أي حاجة.']
  ].forEach(function (q) {
    h += '<div style="padding:8px 0;border-bottom:1px solid var(--line)"><b style="font-size:14px">' + esc(q[0]) + '</b>' +
      '<p class="muted" style="margin:4px 0 0;font-size:13.5px;line-height:1.75">' + esc(q[1]) + '</p></div>';
  });
  h += '<p style="margin:10px 0 0;font-size:13.5px;line-height:1.75">أي حاجة تحتاجها، إحنا في الخدمة.</p></div>';
  h += '<button class="btn btn-quiet btn-block" data-act="close-sheet">إغلاق</button></div>';
  exOpen(h);
}
function exOrdersSheet() {
  var s = exState();
  var of = s.of || 'all';
  var all = (db.requests || []).slice().sort(function (a, b) { return b.ts - a.ts; });
  var list = all.filter(function (r) {
    if (of === 'open') return r.status === 'new';
    if (of === 'done') return r.status && r.status !== 'new';
    return true;
  }).slice(0, 15);
  var h = sheetHead('طلباتي');
  h += '<div class="sheet-body"><div class="my-code"><span>كودك عند المحل</span><b dir="ltr">' + custCodeFmt(custCode()) + '</b><small>قوله للمحل لو اتصلت أو راسلت.</small>' + '</div>';
  h += '<div class="ex-strip">' + [['all', 'الكل'], ['open', 'الجارية'], ['done', 'اللي خلص']].map(function (o) {
    return '<button class="ex-chip' + (of === o[0] ? ' amber' : '') + '" data-act="x-of" data-id="' + o[0] + '">' + o[1] + '</button>';
  }).join('') + '</div>';
  if (!list.length) h += '<div class="card empty">' + icon('cart') + (all.length ? 'ما في طلبات في القسم ده.' : 'ما في طلبات لسه. اختار اللي محتاجه وابعته، إحنا في انتظارك.') + '</div>';
  list.forEach(function (r) {
    var st = EX_REQ_ST[r.status] || EX_REQ_ST['new'];
    var nm = (r.items || []).length ? (r.items || []).map(function (i) { return i.name + ' ×' + num(i.qty); }).join('، ') : (r.note || 'طلب مكتوب');
    if (r.status === 'new' && !r.synced) st = ['ما اترسل — هيتبعت أول ما الشبكة ترجع', 'low'];
    var step2 = r.synced ? 'on' : '';
    var step3 = r.status && r.status !== 'new' ? 'on' : '';
    h += '<div class="card" style="padding:12px;margin-bottom:10px">';
    h += '<div class="ex-row"><span class="grow"><b style="font-size:14.5px">' + esc(nm) + '</b><i style="display:block;font-size:12.5px;color:var(--muted);margin-top:2px">' + arDateShort(r.ts) + ' ' + arTime(r.ts) + ' · ' + money0(r.total || 0) + '</i></span><span class="pill ' + st[1] + '">' + st[0] + '</span></div>';
    h += '<div class="ex-steps"><span class="on">اترسل</span><span class="' + step2 + '">وصل المحل</span><span class="' + step3 + '">' + (r.status === 'rejected' ? 'اعتذر' : 'الرد') + '</span></div>';
    if (r.reply) h += '<div class="req-reply" style="padding:6px 0 0">رد المحل: ' + esc(r.reply) + '</div>';
    h += '<div class="ex-row" style="margin-top:8px"><button class="mini ok" data-act="g-again" data-id="' + r.id + '">اطلب تاني</button></div>';
    h += '</div>';
  });
  h += '<button class="btn btn-quiet btn-block" data-act="close-sheet">إغلاق</button></div>';
  list.forEach(function (r) { if (r.status && r.status !== 'new') s.seen[r.id] = r.status; });
  exSave();
  exOpen(h);
}
function exUserInject() {
  var main = document.getElementById('main');
  if (!main || !document.body.classList.contains('user-mode')) return;
  var bar = main.querySelector('.ex-last, .ex-fresh');
  if (bar) return;
  main.insertAdjacentHTML('afterbegin', exUserBarHTML());
  var g = main.querySelector('.cat-grid');
  if (g && exState().dense) g.classList.add('dense');
  var link = main.querySelector('.my-link');
  var n = exUnseenReplies();
  if (link && n) {
    var b = link.querySelector('.ex-badge');
    if (!b) { b = document.createElement('span'); b.className = 'ex-badge'; link.appendChild(b); }
    b.textContent = num(n);
  }
}

/* ================= ربط ================= */
(function () {
  function wrap(name, fn) {
    var orig = window[name];
    if (typeof orig !== 'function') return;
    window[name] = fn(orig);
  }
  /* الإدارة */
  wrap('viewHome', function (o) { return function () { return exPrioHTML() + o.apply(this, arguments); }; });
  wrap('cartBarHTML', function (o) { return function () { return exCartWarnHTML() + o.apply(this, arguments); }; });
  wrap('viewDebts', function (o) {
    return function () {
      var aged = exAgedDebts().filter(function (x) { return x.days >= 30; });
      var sum = aged.reduce(function (s, x) { return s + x.bal; }, 0);
      var strip = '<div class="ex-strip"><button class="ex-chip' + (aged.length ? ' amber' : '') + '" data-act="x-aging">' +
        icon('clock') + (aged.length ? num(aged.length) + ' دين قديم · ' + money0(Math.round(sum)) : 'ما في ديون قديمة') + '</button></div>';
      return strip + o.apply(this, arguments);
    };
  });
  wrap('viewReports', function (o) {
    return function () {
      return '<div class="ex-strip"><button class="ex-chip" data-act="x-day">' + icon('check') + 'تقفيل اليوم</button>' +
        '<button class="ex-chip" data-act="x-slow">' + icon('box') + 'أصناف راكدة</button></div>' + o.apply(this, arguments);
    };
  });
  wrap('productFormSheet', function (o) {
    return function (id) {
      var r = o.apply(this, arguments);
      try {
        if (id && productById(id)) {
          var act = document.querySelector('#sheet-root .sheet-actions');
          if (act) act.insertAdjacentHTML('beforebegin', '<button class="btn btn-quiet btn-block" data-act="x-refill" data-id="' + id + '">' + icon('plus') + 'وصلت كمية (تعبئة المخزون)</button>' +
            '<button class="btn btn-quiet btn-block" data-act="x-dup" data-id="' + id + '">' + icon('copy') + 'نسخ الصنف</button>');
        }
      } catch (e) { }
      return r;
    };
  });
  wrap('confirmSale', function (o) {
    return function () {
      var over = exOverLines();
      if (over.length && !exState().overOk) {
        exState().overOk = 1; exSave();
        exToast('في أصناف الكمية أكبر من المخزون — اضغط «تسجيل البيع» تاني لو ماشي', 'err');
        return;
      }
      exState().overOk = 0; exSave();
      return o.apply(this, arguments);
    };
  });
  /* الزبون */
  wrap('renderUser', function (o) {
    return function () { var r = o.apply(this, arguments); try { exUserInject(); } catch (e) { } return r; };
  });
  wrap('saveCart', function (o) {
    return function () {
      var r = o.apply(this, arguments);
      try {
        var m = {}, old = exPrices();
        for (var k in guestCart) { var p = gProd(k); m[k] = p ? (Number(p.sell) || 0) : old[k]; }
        localStorage.setItem(EX_PR, JSON.stringify(m));
      } catch (e) { }
      return r;
    };
  });
  wrap('guestSubmit', function (o) {
    return function () {
      var issues = [], pr = exPrices();
      guestLines().forEach(function (l) {
        var p = gProd(l.id);
        if (!p) { issues.push('«' + l.name + '» مش في القائمة دلوقتي'); return; }
        if (p.available === false || stockState(p) === 'out') issues.push('«' + l.name + '» خلص');
        else if (pr[l.id] !== undefined && Number(pr[l.id]) !== (Number(p.sell) || 0)) issues.push('سعر «' + l.name + '» بقى ' + num(p.sell) + ' بدل ' + num(pr[l.id]));
      });
      if (issues.length && !exState().staleOk) {
        confirmSheet('القائمة اتغيرت', issues.join('<br>') + '<br><br>نحدّث السلة ونبعت؟', 'حدّث وأرسل', function () {
          guestLines().forEach(function (l) {
            var p = gProd(l.id);
            if (!p || p.available === false || stockState(p) === 'out') delete guestCart[l.id];
          });
          saveCart();
          exState().staleOk = 1; exSave();
          guestSubmit();
        });
        return;
      }
      exState().staleOk = 0; exSave();
      return o.apply(this, arguments);
    };
  });
  wrap('myOrdersSheet', function () { return function () { return exOrdersSheet(); }; });

  /* أفعال */
  document.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
    if (!el) return;
    var a = el.dataset.act, id = el.dataset.id || '';
    if (a.indexOf('x-') !== 0) return;
    e.preventDefault(); e.stopPropagation();
    if (a === 'x-out') { ui.filter = 'out'; go('products'); }
    else if (a === 'x-low') exLowListSheet();
    else if (a === 'x-reqs') { go('debts'); exToast('الطلبات في تبويب «الطلبات»'); }
    else if (a === 'x-aging') exAgingSheet();
    else if (a === 'x-refill') { closeSheet(); setTimeout(function () { exRefillSheet(id); }, 60); }
    else if (a === 'x-refill-save') exRefillSave(id);
    else if (a === 'x-supplier') exSupplierList();
    else if (a === 'x-day') exDayCloseSheet();
    else if (a === 'x-copy-day') { copyText(exDayText); exToast('اتنسخ ملخص اليوم'); }
    else if (a === 'x-slow') exSlowSheet();
    else if (a === 'x-dup') exDupProduct(id);
    else if (a === 'x-undo') exUndoRun();
    else if (a === 'x-copy-remind') {
      var c = customerById(id);
      if (c) { copyText('تذكير: عليك عند ' + (db.shop.name || '') + ' مبلغ ' + money0(balanceOf(c.id)) + '.'); exToast('اتنسخ نص التذكير'); }
    }
    else if (a === 'x-shopnote') exShopNoteSheet();
    else if (a === 'x-again') exAgain();
    else if (a === 'x-write') exWriteSheet();
    else if (a === 'x-write-send') exWriteSend();
    else if (a === 'x-about') exAboutSheet();
    else if (a === 'x-share') {
      var lk = (typeof relayLink === 'function') ? relayLink() : location.href;
      exShareText((db.shop.name || '') + ' — اطلب من هنا: ' + lk, 'رابط المحل');
    }
    else if (a === 'x-refresh') { if (typeof relayPullCatalog === 'function') relayPullCatalog(true).then(function (ok) { render(); exToast(ok ? 'اتحدثت القائمة' : 'ما قدرنا نحدّث — شيّك النت', ok ? 'ok' : 'err'); }); }
    else if (a === 'x-dense') { exState().dense = exState().dense ? 0 : 1; exSave(); render(); }
  }, true);

  /* تراجع بعد الحذف */
  document.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
    if (!el) return;
    var a = el.dataset.act, id = el.dataset.id;
    if (a !== 'delete-product' && a !== 'delete-cust') return;
    var src = a === 'delete-product' ? productById(id) : customerById(id);
    if (!src) return;
    var snap = JSON.parse(JSON.stringify(src));
    setTimeout(function () { exUndoOffer(a === 'delete-product' ? 'p' : 'c', snap); }, 700);
  }, true);
})();

function exShopNoteSheet() {
  var note = String((db.settings && db.settings.shopNote) || '');
  var h = sheetHead('ملاحظة للزباين');
  h += '<div class="sheet-body"><p class="muted" style="font-size:13.5px">تظهر في «عن المحل» عند الزبون: مواعيد العمل، التوصيل، أو أي كلام تحبه.</p>';
  h += '<label class="fld"><span>الملاحظة</span><textarea id="x-note" rows="3" style="width:100%;padding:10px;border-radius:12px;border:1px solid var(--line);font:inherit">' + esc(note) + '</textarea></label>';
  h += '<button class="btn btn-primary btn-block" data-act="x-shopnote-save">حفظ</button>';
  h += '<button class="btn btn-quiet btn-block" data-act="close-sheet">إلغاء</button></div>';
  exOpen(h);
}
document.addEventListener('click', function (e) {
  var el = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
  if (!el || el.dataset.act !== 'x-shopnote-save') return;
  e.preventDefault(); e.stopPropagation();
  var t = document.getElementById('x-note');
  db.settings.shopNote = t ? String(t.value || '').trim().slice(0, 300) : '';
  saveDB(); closeSheet(); render();
  exToast('اتحفظت الملاحظة');
}, true);

/* ================= v51: عشرة تحسينات كمان ================= */
(function () {
  function wrap(name, fn) {
    var o = window[name];
    if (typeof o !== 'function') return;
    window[name] = fn(o);
  }
  /* ---------- أدوات ---------- */
  function exSince(days) { return Date.now() - days * 86400000; }
  function exSalesBetween(from, to) {
    return (db.sales || []).filter(function (s) { return s.ts >= from && s.ts < (to || Date.now() + 1); });
  }
  function exExpenses() { return (db.expenses = db.expenses || []); }
  function exExpSum(from, to) {
    var t = 0;
    exExpenses().forEach(function (e) { if (e.ts >= from && e.ts < (to || Date.now() + 1)) t += Number(e.amount) || 0; });
    return t;
  }
  function exProfitByProduct(from) {
    var m = {};
    exSalesBetween(from).forEach(function (s) {
      (s.items || []).forEach(function (it) {
        var k = it.id || it.name;
        if (!m[k]) m[k] = { name: it.name, qty: 0, rev: 0, cost: 0 };
        m[k].qty += Number(it.qty) || 0;
        m[k].rev += (Number(it.sell !== undefined ? it.sell : it.price) || 0) * (Number(it.qty) || 0);
        m[k].cost += (Number(it.buy) || 0) * (Number(it.qty) || 0);
      });
    });
    return Object.keys(m).map(function (k) {
      var x = m[k]; x.profit = x.rev - x.cost; x.margin = x.rev > 0 ? Math.round(x.profit / x.rev * 100) : 0; return x;
    }).sort(function (a, b) { return b.profit - a.profit; });
  }

  /* ---------- ١) أعلى الأصناف ربحاً ---------- */
  function topProfitSheet() {
    var list = exProfitByProduct(exSince(30));
    var h = sheetHead('أرباح الأصناف · ٣٠ يوم');
    h += '<div class="sheet-body">';
    if (!list.length) h += '<div class="card empty">' + icon('chart') + 'ما في مبيعات في آخر ٣٠ يوم.</div>';
    else {
      h += '<div class="card list">';
      list.slice(0, 25).forEach(function (x, i) {
        h += '<div class="list-row"><span class="grow"><span class="t">' + num(i + 1) + '. ' + esc(x.name) + '</span>' +
          '<span class="s">' + num(x.qty) + ' اتباع · مبيعات ' + money0(Math.round(x.rev)) + ' · هامش ' + num(x.margin) + '%</span></span>' +
          '<span class="end"><span class="amt" style="color:var(--green-d)">' + money0(Math.round(x.profit)) + '</span></span></div>';
      });
      h += '</div>';
      var tot = list.reduce(function (s, x) { return s + x.profit; }, 0);
      h += '<div class="card" style="padding:12px"><div class="ex-kv"><span>إجمالي ربح الأصناف</span><b>' + money0(Math.round(tot)) + '</b></div></div>';
    }
    h += '<button class="btn btn-quiet btn-block" data-act="close-sheet">إغلاق</button></div>';
    exOpen(h);
  }

  /* ---------- ٢) أصناف تُباع بخسارة ---------- */
  function lossSheet() {
    var list = (db.products || []).filter(function (p) { return !p.service && Number(p.buy) > 0 && Number(p.sell) < Number(p.buy); });
    var h = sheetHead('أصناف سعرها أقل من الشراء');
    h += '<div class="sheet-body">';
    if (!list.length) h += '<div class="card empty">' + icon('check') + 'كل الأصناف سعر بيعها فوق سعر الشراء.</div>';
    else {
      h += '<div class="card list">';
      list.forEach(function (p) {
        var loss = Number(p.buy) - Number(p.sell);
        h += '<div class="list-row"><span class="grow"><span class="t">' + esc(p.name) + '</span>' +
          '<span class="s">شراء ' + money0(p.buy) + ' · بيع ' + money0(p.sell) + ' · خسارة ' + money0(loss) + ' في الوحدة</span></span>' +
          '<span class="req-acts"><button class="mini" data-act="edit-product" data-id="' + p.id + '">تعديل</button></span></div>';
      });
      h += '</div>';
    }
    h += '<button class="btn btn-quiet btn-block" data-act="close-sheet">إغلاق</button></div>';
    exOpen(h);
  }

  /* ---------- ٣) الشهر ده مقابل اللي فات ---------- */
  function monthSheet() {
    var d = new Date(), y = d.getFullYear(), m = d.getMonth();
    var start = new Date(y, m, 1).getTime();
    var prevStart = new Date(y, m - 1, 1).getTime();
    function sum(from, to) {
      var t = 0, pr = 0, n = 0;
      exSalesBetween(from, to).forEach(function (s) { t += Number(s.total) || 0; pr += Number(s.profit) || 0; n++; });
      return { t: t, p: pr, n: n };
    }
    var cur = sum(start), prev = sum(prevStart, start);
    var exp = exExpSum(start);
    function pct(a, b) { return b > 0 ? Math.round((a - b) / b * 100) : (a > 0 ? 100 : 0); }
    var h = sheetHead('الشهر ده مقابل اللي فات');
    h += '<div class="sheet-body"><div class="card" style="padding:12px">';
    h += '<div class="ex-kv"><span>مبيعات الشهر</span><b>' + money0(Math.round(cur.t)) + '</b></div>';
    h += '<div class="ex-kv"><span>الشهر اللي فات</span><b>' + money0(Math.round(prev.t)) + '</b></div>';
    h += '<div class="ex-kv"><span>التغيير</span><b>' + (pct(cur.t, prev.t) >= 0 ? '▲ ' : '▼ ') + num(Math.abs(pct(cur.t, prev.t))) + '%</b></div>';
    h += '<div class="ex-kv"><span>ربح الشهر</span><b>' + money0(Math.round(cur.p)) + '</b></div>';
    h += '<div class="ex-kv"><span>مصاريف الشهر</span><b>' + money0(Math.round(exp)) + '</b></div>';
    h += '<div class="ex-kv"><span>الصافي بعد المصاريف</span><b>' + money0(Math.round(cur.p - exp)) + '</b></div>';
    h += '<div class="ex-kv"><span>عدد الفواتير</span><b>' + num(cur.n) + ' · الشهر اللي فات ' + num(prev.n) + '</b></div>';
    h += '</div><button class="btn btn-quiet btn-block" data-act="close-sheet">إغلاق</button></div>';
    exOpen(h);
  }

  /* ---------- ٤) آخر تعبئة وآخر بيع للصنف ---------- */
  function lastRefill(pid) {
    var t = 0;
    (db.stockTakes || []).forEach(function (s) { if (s.productId === pid && s.ts > t) t = s.ts; });
    return t;
  }
  function lastSaleOf(pid) {
    var t = 0;
    (db.sales || []).forEach(function (s) {
      if (s.ts <= t) return;
      if ((s.items || []).some(function (it) { return it.id === pid; })) t = s.ts;
    });
    return t;
  }
  function productHistoryHTML(pid) {
    var p = productById(pid);
    if (!p) return '';
    var lr = lastRefill(pid), ls = lastSaleOf(pid);
    var h = '<div class="card" style="padding:10px 12px;margin:8px 0"><div class="ex-kv"><span>آخر تعبئة</span><b>' + (lr ? arDateShort(lr) + ' · ' + arTime(lr) : 'ما في تعبئة مسجلة') + '</b></div>';
    h += '<div class="ex-kv"><span>آخر بيع</span><b>' + (ls ? arDateShort(ls) + ' · ' + arTime(ls) : 'ما اتباعش لسه') + '</b></div>';
    if (p.buy > 0 && p.sell > 0) {
      var margin = Math.round((Number(p.sell) - Number(p.buy)) / Number(p.sell) * 100);
      h += '<div class="ex-kv"><span>الهامش</span><b>' + num(margin) + '% · ' + money0(Number(p.sell) - Number(p.buy)) + ' في الوحدة</b></div>';
    }
    h += '</div>';
    return h;
  }

  /* ---------- ٥) المصاريف ---------- */
  var EX_KINDS = ['كهرباء', 'إيجار', 'نقل', 'بضاعة', 'صيانة', 'أخرى'];
  function addExpenseSheet() {
    var h = sheetHead('تسجيل مصروف');
    h += '<div class="sheet-body">';
    h += '<label class="fld"><span>النوع</span><select id="x-k">' + EX_KINDS.map(function (k) { return '<option value="' + k + '">' + k + '</option>'; }).join('') + '</select></label>';
    h += '<label class="fld"><span>المبلغ</span><input id="x-amt" type="number" inputmode="decimal" min="0" step="any" placeholder="0"></label>';
    h += '<label class="fld"><span>ملاحظة (اختياري)</span><input id="x-note2" type="text"></label>';
    h += '<button class="btn btn-primary btn-block" data-act="x-exp-save">' + icon('check') + 'سجّل المصروف</button>';
    h += '<button class="btn btn-quiet btn-block" data-act="close-sheet">إلغاء</button></div>';
    exOpen(h);
  }
  function saveExpense() {
    var k = (document.getElementById('x-k') || {}).value || 'أخرى';
    var a = Number((document.getElementById('x-amt') || {}).value);
    var n = String((document.getElementById('x-note2') || {}).value || '').trim();
    if (!isFinite(a) || a <= 0) { exToast('اكتب مبلغ صحيح', 'err'); return; }
    var u = currentUser ? currentUser() : {};
    exExpenses().push({ id: uid('x'), ts: Date.now(), kind: k, amount: a, note: n, userId: u.id || '', userName: u.name || '' });
    try { audit('expense', k + ' · ' + money0(a)); } catch (e) { }
    saveDB(); closeSheet(); render();
    exToast('اتسجل مصروف ' + money0(a));
  }
  function expensesSheet() {
    var from = exSince(31);
    var list = exExpenses().filter(function (e) { return e.ts >= from; }).sort(function (a, b) { return b.ts - a.ts; });
    var h = sheetHead('المصاريف · آخر ٣١ يوم');
    h += '<div class="sheet-body">';
    var tot = list.reduce(function (s, e) { return s + (Number(e.amount) || 0); }, 0);
    h += '<div class="card" style="padding:12px"><div class="ex-kv"><span>إجمالي المصاريف</span><b>' + money0(Math.round(tot)) + '</b></div></div>';
    if (list.length) {
      h += '<div class="card list">';
      list.slice(0, 40).forEach(function (e) {
        h += '<div class="list-row"><span class="grow"><span class="t">' + esc(e.kind) + (e.note ? ' · ' + esc(e.note) : '') + '</span>' +
          '<span class="s">' + arDateShort(e.ts) + ' ' + arTime(e.ts) + '</span></span>' +
          '<span class="end"><span class="amt">' + money0(e.amount) + '</span></span></div>';
      });
      h += '</div>';
    } else h += '<div class="card empty">' + icon('cash') + 'ما في مصاريف مسجلة.</div>';
    h += '<button class="btn btn-primary btn-block" data-act="x-exp-add">' + icon('plus') + 'مصروف جديد</button>';
    h += '<button class="btn btn-quiet btn-block" data-act="close-sheet">إغلاق</button></div>';
    exOpen(h);
  }

  /* ---------- ٦) كرر الفاتورة ---------- */
  function repeatSale(sid) {
    var s = (db.sales || []).filter(function (x) { return x.id === sid; })[0];
    if (!s) return;
    cart = {};
    var added = 0;
    (s.items || []).forEach(function (it) {
      var p = productById(it.id);
      if (!p) return;
      cart[lineKey(it.id, it.vid || '')] = (cart[lineKey(it.id, it.vid || '')] || 0) + (Number(it.qty) || 1);
      added++;
    });
    if (!added) { exToast('أصناف الفاتورة دي مش موجودة دلوقتي', 'err'); return; }
    closeSheet(); ui.custForSale = s.customerId || ''; go('sell');
    exToast('اتحطت ' + num(added) + ' صنف في الفاتورة');
  }

  /* ---------- ربط الإدارة ---------- */
  wrap('viewReports', function (o) {
    return function () {
      return '<div class="ex-strip"><button class="ex-chip" data-act="x-topprofit">' + icon('chart') + 'أرباح الأصناف</button>' +
        '<button class="ex-chip" data-act="x-loss">' + icon('alert') + 'بيع بخسارة</button>' +
        '<button class="ex-chip" data-act="x-month">' + icon('clock') + 'الشهر مقابل اللي فات</button>' +
        '<button class="ex-chip" data-act="x-exp">' + icon('cash') + 'المصاريف</button></div>' + o.apply(this, arguments);
    };
  });
  wrap('receiptSheet', function (o) {
    return function (id) {
      var r = o.apply(this, arguments);
      try {
        var act = document.querySelector('#sheet-root [data-act="print-receipt"]');
        if (act && id && (db.sales || []).some(function (s) { return s.id === id; }))
          act.insertAdjacentHTML('beforebegin', '<button class="btn btn-quiet btn-block" data-act="x-repeat" data-id="' + id + '">' + icon('cart') + 'كرر الفاتورة (نفس الأصناف)</button>');
      } catch (e) { }
      return r;
    };
  });
  wrap('productFormSheet', function (o) {
    return function (id) {
      var r = o.apply(this, arguments);
      try {
        if (id && productById(id)) {
          var body = document.querySelector('#sheet-root .sheet-body');
          if (body) body.insertAdjacentHTML('afterbegin', productHistoryHTML(id));
        }
      } catch (e) { }
      return r;
    };
  });

  /* ---------- ربط الزبون ---------- */
  var _inject = exUserInject;
  exUserInject = function () {
    _inject();
    try {
      var main = document.getElementById('main');
      if (!main) return;
      var st = exState();
      /* آخر مرة طلبت الصنف */
      if (st.tags !== 0) {
        var lastMap = {};
        (db.requests || []).forEach(function (r) {
          (r.items || []).forEach(function (it) { if (!lastMap[it.id] || r.ts > lastMap[it.id]) lastMap[it.id] = r.ts; });
        });
        var cards = main.querySelectorAll('.cat-card .cc-main[data-id]');
        for (var i = 0; i < cards.length; i++) {
          var id = cards[i].dataset.id;
          if (!lastMap[id] || cards[i].querySelector('.cc-last')) continue;
          var sp = document.createElement('span');
          sp.className = 'cc-last';
          sp.textContent = 'طلبتها ' + arDateShort(lastMap[id]);
          cards[i].appendChild(sp);
        }
      }
      /* زر إخفاء اللي خلص */
      var fr = main.querySelector('.ex-fresh');
      if (fr && !fr.querySelector('[data-act="x-hideout"]')) {
        var b = document.createElement('button');
        b.className = 'mini';
        b.setAttribute('data-act', 'x-hideout');
        b.textContent = st.hideOut ? 'أظهر اللي خلص' : 'إخفاء اللي خلص';
        fr.appendChild(b);
      }
    } catch (e) { }
  };
  wrap('userGridHTML', function (o) {
    return function () {
      var h = o.apply(this, arguments);
      if (!exState().hideOut) return h;
      var i = h.indexOf('<div class="h-sec"><span>خلصان</span>');
      if (i < 0) return h;
      var j = h.indexOf('<div class="h-sec">', i + 10);
      return h.slice(0, i) + (j > 0 ? h.slice(j) : '');
    };
  });

  /* v52: ربط المحل بكلمة السر */
  function shopLinkSheet() {
    var st = (typeof relayState === 'undefined') ? '' : relayState;
    var h = sheetHead('ربط المحل');
    h += '<div class="sheet-body">';
    if (st === 'locked') h += '<div class="card"><div class="s" style="padding:10px 12px">الخادم قفل المحاولات بعد محاولات كتير، والتطبيق بيحاول لوحده لحد ما ترجع — ما محتاج تعمل حاجة. لو فضلت واقفة بعد ساعة، اكتب كلمة السر هنا.</div></div>';
    else h += '<div class="card"><div class="s" style="padding:10px 12px">التطبيق جرّب كلمة السر اللي على الجهاز ده لوحده وما نفعتش. اكتب كلمة السر اللي بتفتح بيها الإدارة — لو هي الصح هتتربط وتشتغل على طول.</div></div>';
    h += '<label class="fld"><span>كلمة سر المحل</span><input id="sl0" type="password" inputmode="numeric" autocomplete="current-password"></label>';
    h += '<button class="btn btn-primary btn-block" data-act="x-shoplink-save">اربط المحل</button>';
    h += '<button class="btn btn-quiet btn-block" data-act="close-sheet">إغلاق</button></div>';
    openSheet(h);
  }
  function shopLinkSave() {
    var v = (document.getElementById('sl0') || {}).value || '';
    if (String(v).length < 4) { toast('اكتب كلمة السر', 'err'); return; }
    var b = document.querySelector('[data-act="x-shoplink-save"]');
    if (b) { b.disabled = true; b.textContent = 'بنجرّب…'; }
    relayLinkTry(v).then(function (r) {
      if (b) { b.disabled = false; b.textContent = 'اربط المحل'; }
      if (r === 'ok') { closeSheet(); toast('اتربط المحل — المزامنة رجعت', 'ok'); try { syncRun('link'); } catch (e) {} }
      else if (r === 'locked') toast('الخادم قفل المحاولات — استنى شوية وجرّب', 'err');
      else if (r === 'unclaimed') toast('المحل لسه مش مربوط — كلم الدعم', 'err');
      else if (r === 'net') toast('ما قدرناش نوصل — اتأكد من النت', 'err');
      else toast('الكلمة دي مش هي اللي المحل اتربط بيها', 'err');
    });
  }

  /* أفعال جديدة */
  document.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
    if (!el) return;
    var a = el.dataset.act, id = el.dataset.id || '';
    if (a.indexOf('x-') !== 0) return;
    var mine = { 'x-topprofit': 1, 'x-loss': 1, 'x-month': 1, 'x-exp': 1, 'x-exp-add': 1, 'x-exp-save': 1, 'x-repeat': 1, 'x-hideout': 1, 'x-of': 1, 'x-shoplink': 1, 'x-shoplink-save': 1 };
    if (!mine[a]) return;
    e.preventDefault(); e.stopPropagation();
    if (a === 'x-topprofit') topProfitSheet();
    else if (a === 'x-loss') lossSheet();
    else if (a === 'x-month') monthSheet();
    else if (a === 'x-exp') expensesSheet();
    else if (a === 'x-exp-add') addExpenseSheet();
    else if (a === 'x-exp-save') saveExpense();
    else if (a === 'x-repeat') repeatSale(id);
    else if (a === 'x-hideout') { exState().hideOut = exState().hideOut ? 0 : 1; exSave(); render(); }
    else if (a === 'x-of') { exState().of = id; exSave(); exOrdersSheet(); }
    else if (a === 'x-shoplink') shopLinkSheet();
    else if (a === 'x-shoplink-save') shopLinkSave();
  }, true);

})();
