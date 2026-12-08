/* app3.js — الجزء الثالث من كود دكاني (يُحمّل بعد app2.js) */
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
  if (!needPermission('price', 'تعديل السعر')) return;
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
  if (s.discount) {
    h += '<div class="calc-line"><span>المجموع قبل الخصم</span><b>' + money0(s.subtotal || (s.total + s.discount)) + '</b></div>';
    h += '<div class="calc-line"><span>الخصم</span><b style="color:var(--red)">− ' + money0(s.discount) + '</b></div>';
  }
  h += '<div class="calc-line"><span>الإجمالي</span><b>' + money0(s.total) + '</b></div>';
  if (s.note) h += '<div class="calc-line"><span>ملاحظة العميل</span><b style="font-size:13px;max-width:60%;text-align:left">' + esc(s.note) + '</b></div>';
  h += '<div class="calc-line profit"><span>الربح</span><b>' + money0(s.profit) + '</b></div>';
  if (s.redeemVal) h += '<div class="calc-line"><span>نقاط مستبدلة</span><b style="color:var(--green)">-' + money0(s.redeemVal) + '</b></div>';
  h += '<div class="calc-line"><span>الدفع</span><b style="font-size:15px">' + payLabel(s.pay) + (s.pay === 'credit' && cust ? ' — ' + esc(cust.name) : '') + '</b></div>';
  if (s.earnPts) h += '<div class="calc-line"><span>نقاط كسبها العميل</span><b style="color:var(--green)">+' + num(s.earnPts) + '</b></div>';
  if (s.pay === 'cash' && s.paid) {
    h += '<div class="calc-line"><span>المدفوع</span><b>' + money0(s.paid) + '</b></div>';
    h += '<div class="calc-line"><span>الباقي</span><b>' + money0(s.change || 0) + '</b></div>';
  }
  h += '<p class="muted" style="font-size:13.5px;text-align:center">فاتورة رقم ' + s.no + ' · ' + arTime(s.ts) + '</p>';
  h += '<button class="btn btn-primary btn-block" data-act="print-receipt" data-id="' + s.id + '">' + icon('print') + 'طباعة الإيصال</button>';
  h += '<button class="btn btn-block" data-act="wa-image" data-id="' + s.id + '">' + icon('share') + 'إرسال الفاتورة كصورة (واتساب)</button>';
  h += '<button class="btn btn-quiet btn-block" data-act="copy-receipt" data-id="' + s.id + '">' + icon('copy') + 'نسخ نص الفاتورة</button>';
  h += '<button class="btn btn-block" data-act="wa-invoice" data-id="' + s.id + '">' + icon('wa') +
    (cust && cust.phone ? 'إرسال الفاتورة لـ ' + esc(cust.name) : 'إرسال الفاتورة واتساب') + '</button>';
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

function customerFormSheet(id) {
  var c = id ? customerById(id) : null;
  var h = sheetHead(c ? 'تعديل العميل' : 'عميل جديد');
  h += '<div class="sheet-body">';
  h += '<div class="field" id="f-cname"><label for="i-cname">اسم العميل</label>' +
    '<input id="i-cname" value="' + esc(c ? c.name : '') + '" placeholder="مثال: عثمان محمد" autocomplete="off">' +
    '<span class="err">اكتب اسم العميل</span></div>';
  h += '<div class="field"><label for="i-cphone">رقم الهاتف (اختياري)</label>' +
    '<input id="i-cphone" type="tel" inputmode="tel" value="' + esc(c && c.phone ? c.phone : '') + '" placeholder="09xxxxxxxx" dir="ltr"></div>';
  h += '<div class="field"><label for="i-cemail">الإيميل (اختياري)</label>' +
    '<input id="i-cemail" type="email" inputmode="email" value="' + esc(c && c.email ? c.email : '') + '" placeholder="name@mail.com" dir="ltr"></div>';
  h += '<div class="field"><label for="i-cnote">ملاحظات (اختياري)</label>' +
    '<input id="i-cnote" value="' + esc(c && c.notes ? c.notes : '') + '" placeholder="مثال: صاحب البقالة القبلي"></div>';
  if (c) {
    h += '<div class="field"><label for="i-climit">حد الائتمان (0 = بدون حد)</label>' +
      '<input id="i-climit" type="number" inputmode="decimal" min="0" step="any" value="' + esc(c.creditLimit || '') + '" placeholder="0"></div>';
  }
  if (c) {
    h += '<div class="field"><label for="i-ptype">نوع السعر</label><select id="i-ptype">' +
      '<option value="retail"' + (c.priceType === 'wholesale' ? '' : ' selected') + '>تجزئة</option>' +
      '<option value="wholesale"' + (c.priceType === 'wholesale' ? ' selected' : '') + '>جملة</option></select>' +
      '<span class="hint">الجملة بياخد سعر الجملة تلقائياً لو الصنف عنده سعر جملة.</span></div>';
    if (loyaltyConfig().on) {
      h += '<div class="field"><label>نقاط الولاء</label>' +
        '<div class="kv"><span>النقاط الحالية</span><b>' + num(c.points || 0) + ' نقطة</b></div>' +
        '<button class="btn btn-quiet btn-block" data-act="loyalty-card" data-id="' + c.id + '">' + icon('print') + 'بطاقة الولاء بالباركود</button></div>';
    }
  }
  h += '<button class="btn btn-primary btn-block" data-act="save-customer" data-id="' + (id || '') + '">' +
    icon('check') + 'حفظ</button>';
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
  var h = sheetHead('بيانات المحل');
  h += '<div class="sheet-body">';
  h += '<div class="card" style="padding:2px 14px">';
  h += '<div class="info-row"><span class="lbl">اسم المحل</span><span class="val">' + esc(db.shop.name) + '</span></div>';
  h += '<div class="info-row"><span class="lbl">رقم الهاتف</span><span class="val iso" dir="ltr">' + esc(db.shop.phone || '—') + '</span></div>';
  h += '</div>';
  h += '<p class="muted" style="font-size:12.5px;text-align:center;line-height:1.7">الاسم والرقم بيظهروا في أعلى التطبيق وفي الإيصال المطبوع.</p>';
  h += '<div class="card" style="padding:12px 14px;margin-top:10px">' +
    '<div class="set-row"><span class="grow"><b>يفتح التطبيق على</b>' +
    '<span class="s">الوضع اللي يبدأ بيه كل مرة</span></span>' +
    '<span class="seg-mini">' +
    '<button data-act="mode-user" aria-pressed="' + (uiMode() === 'user') + '">الكتالوج</button>' +
    '<button data-act="mode-admin" aria-pressed="' + (uiMode() === 'admin') + '">الإدارة</button>' +
    '</span></div></div>';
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
  h += '<div class="d-meta"><span>' + arTime(s.ts) + '</span><span>' + payLabel(s.pay) + '</span></div>';
  h += '<hr><table>';
  s.items.forEach(function (it) {
    h += '<tr><td><div class="d-item-name">' + esc(it.name) + '</div>' +
      '<div class="d-item-detail">' + num(it.qty) + ' ' + esc(it.unit) + ' × ' + num(it.sell) + '</div></td>' +
      '<td class="n">' + num(it.sell * it.qty) + '</td></tr>';
  });
  h += '</table><hr>';
  if (s.discount) {
    h += '<div class="d-line"><span>المجموع</span><span>' + num(s.subtotal || (s.total + s.discount)) + '</span></div>';
    h += '<div class="d-line"><span>خصم</span><span>− ' + num(s.discount) + '</span></div>';
  }
  h += '<div class="d-total"><span>الإجمالي</span><span>' + num(s.total) + ' ' + CURRENCY + '</span></div>';
  if (cust) {
    h += '<div class="d-line"><span>العميل</span><span>' + esc(cust.name) + '</span></div>';
    if (s.pay === 'credit') {
      h += '<div class="d-line"><span>الباقي عليه</span><span>' + num(balanceOf(cust.id)) + ' ' + CURRENCY + '</span></div>';
    }
  }
  if (s.pay === 'cash' && s.paid) {
    h += '<div class="d-line"><span>المدفوع</span><span>' + num(s.paid) + '</span></div>';
    h += '<div class="d-line"><span>الباقي</span><span>' + num(s.change || 0) + '</span></div>';
  }
  h += '<hr><div class="d-thanks">شكراً لزيارتكم</div>';
  h += '<div class="d-foot">' + (db.shop.name ? '' : '') + '</div>';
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

/* v56: رسم باركود الملصقات — المكتبة بتتحمل عند الطلب بس (مش مع كل فتحة للتطبيق) */
function drawLabelBarcodes(root) {
  if (typeof JsBarcode === 'undefined') return;
  var svgs = root.querySelectorAll('svg[data-code]');
  for (var i = 0; i < svgs.length; i++) {
    try {
      JsBarcode(svgs[i], svgs[i].getAttribute('data-code'),
        { format: 'CODE128', displayValue: false, height: 34, width: 1.4, margin: 2 });
    } catch (e) {}
  }
}

function doPrint(kind, id, size) {
  var html = '';
  if (kind === 'receipt') html = receiptHTML(id, size);
  else if (kind === 'statement') html = statementHTML(id, size);
  else if (kind === 'debts') html = debtsHTML(size);
  else if (kind === 'stock') html = stockHTML(size);
  else if (kind === 'labels') html = labelsHTML(size);
  else html = reportHTML(size, id ? Number(id) : 0);
  if (!html) { toast('ما قدرنا نجهز الطباعة.', 'err'); return; }
  var root = document.getElementById('print-root');
  root.innerHTML = html;
  if (kind === 'labels') {
    drawLabelBarcodes(root);
    if (typeof JsBarcode === 'undefined') {
      loadLib('barcode.js', function () { drawLabelBarcodes(root); });
    }
  }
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
  var q = Object.keys(cart).reduce(function (n, k) { return splitKey(k)[0] === id ? n + cart[k] : n; }, 0);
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
    case 'cat': ui.cat = val; render(); break;
    case 'cat-sell': ui.catSell = val; render(); break;
    case 'shop-create': {
      if (typeof deviceRegister === 'function') { deviceRegister(); closeSheet(); render(); toast('اتعملت هوية المحل', 'ok'); }
      break;
    }
    case 'expense': expenseSheet(id); break;
    case 'expenses': expensesSheet(); break;
    case 'del-expense': delExpense(id); break;
    case 'save-expense': saveExpense(id); break;
    case 'export-expenses': exportExpensesCSV(); break;
    case 'shortages': shortagesSheet(); break;
    case 'shortages-wa': shortagesWA(); break;
    case 'shortages-copy': copyText(shortagesText()); toast('نسخنا قائمة النواقص', 'ok'); break;
    case 'labels': labelsSheet(); break;
    case 'print-labels': printSheet('labels', ''); break;
    case 'prod-sort': ui.psort = t.dataset.val || 'name'; render(); break;
    case 'toggle-service': {
      var __ts = productById(id);
      if (__ts) {
        __ts.service = !__ts.service;
        saveDB(); render();
        toast(__ts.service ? __ts.name + ' بقى خدمة' : __ts.name + ' رجع بضاعة', 'ok');
      }
      break;
    }
    case 'qty-plus':
    case 'qty-minus': {
      var __qp = productById(id);
      if (__qp) {
        var __d = act === 'qty-plus' ? 1 : -1;
        __qp.qty = Math.max(0, Math.round(((Number(__qp.qty) || 0) + __d) * 100) / 100);
        saveDB(); render();
      }
      break;
    }
    case 'duplicate-product': {
      var __src = productById(id);
      if (!__src) break;
      var __cp = JSON.parse(JSON.stringify(__src));
      __cp.id = uid('p');
      __cp.name = __src.name + ' (نسخة)';
      __cp.qty = 0;
      __cp.barcode = '';
      __cp.createdAt = Date.now();
      db.products.push(__cp);
      saveDB(); clearCaches(); render();
      closeSheet();
      toast('نسخنا ' + __src.name + ' — عدّل الاسم والسعر', 'ok');
      productFormSheet(__cp.id);
      break;
    }
    case 'clear-q': ui.q = ''; render(); break;
    case 'save-product': window.__saveAgain = t.dataset.again === '1'; saveProduct(id); break;
    case 'delete-product': {
      if (!needPermission('deleteProduct', 'حذف الصنف')) break;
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
    case 'cart-inc': addLine(t.dataset.key || id); if (document.getElementById('sheet-root').classList.contains('open')) checkoutSheet(); break;
    case 'cart-dec': decCart(t.dataset.key || id); break;
    case 'pick-variant': addLine(lineKey(id, t.dataset.vid)); checkoutSheet(); break;
    case 'variants': variantsSheet(id); break;
    case 'new-variant': variantFormSheet(id, ''); break;
    case 'edit-variant': variantFormSheet(t.dataset.pid, id); break;
    case 'save-variant': saveVariant(t.dataset.pid, id); break;
    case 'del-variant': delVariant(t.dataset.pid, id); break;
    case 'stock-take': stockTakeSheet(id); break;
    case 'save-stock-take': saveStockTake(id); break;
    case 'export-products': exportProductsCSV(); break;
    case 'import-products': document.getElementById('csv-file').click(); break;
    case 'loyalty-card': loyaltyCardSheet(id); break;
    case 'scan': scanSheet(); break;
    case 'go-sell': go('sell'); break;
    case 'go-more': go('more'); break;
    case 'go-reports': go('reports'); break;
    case 'clear-sell-q': ui.sellQ = ''; render(); break;
    case 'checkout': checkoutSheet(); break;
    case 'pay-type': ui.pay = val; checkoutSheet(); break;
    case 'disc-type': ui.discType = val; checkoutSheet(); break;
    case 'hold-cart': holdCart(); break;
    case 'shift-open': shiftOpenSheet(); break;
    case 'shift-close': shiftCloseSheet(); break;
    case 'open-shift-save': shiftOpenSave(); break;
    case 'close-shift-save': shiftCloseSave(); break;
    case 'open-add': ui.openCash = String(Math.max(0, (parseNum(ui.openCash) || 0) + Number(val))); shiftOpenSheet(); break;
    case 'open-clear': ui.openCash = ''; shiftOpenSheet(); break;
    case 'close-exact': {
      var osh = openShift();
      ui.closeCash = osh ? String(Math.round((osh.openingCash + shiftCashSales(osh)) * 100) / 100) : '';
      shiftCloseSheet();
      break;
    }
    case 'close-clear': ui.closeCash = ''; shiftCloseSheet(); break;
    case 'users': usersSheet(); break;
    case 'new-user': userFormSheet(); break;
    case 'edit-user': userFormSheet(id); break;
    case 'save-user': saveUser(id); break;
    case 'del-user': deleteUser(id); break;
    case 'switch-user': switchUserSheet(); break;
    case 'pick-user': pickUser(id); break;
    case 'pin-ok': pinOk(); break;
    case 'audit': auditSheet(); break;
    case 'export-csv': exportSalesCSV(); break;
    case 'held': heldSheet(); break;
    case 'resume-cart': resumeCart(id); break;
    case 'drop-held': dropHeld(id); break;
    case 'wa-invoice': sendInvoiceWA(id); break;
    case 'confirm-sale': confirmSale(); break;
    case 'open-sale': receiptSheet(id); break;
    case 'copy-receipt': {
      var __s = saleById(id);
      if (__s) { copyText(invoiceShortText(__s)); toast('نسخنا نص الفاتورة', 'ok'); }
      break;
    }
    case 'quick-restock': {
      var __p = productById(id);
      if (__p) {
        __p.qty = (Number(__p.qty) || 0) + 10;
        saveDB(); render(); toast('زدنا 10 ' + (__p.unit || '') + ' لـ ' + __p.name, 'ok');
      }
      break;
    }
    case 'req-deliver': setRequestStatus(id, 'delivered'); requestsSheet(); break;
    case 'req-del': {
      db.requests = (db.requests || []).filter(function (r) { return r.id !== id; });
      saveDB(); render(); requestsSheet(); toast('حذفنا الطلب', 'ok');
      break;
    }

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
    case 'edit-cust': customerFormSheet(id); break;
    case 'delete-cust': deleteCustomer(id); break;
    case 'save-customer': saveCustomer(id); break;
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
    case 'undo-sale-sheet': undoLastSaleSheet(); break;
    case 'undo-last-sale-yes': undoLastSaleYes(id); break;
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
      } else if (tgt === 'i-opencash') {
        ui.openCash = cur;
      } else if (tgt === 'i-closecash') {
        ui.closeCash = cur;
        var sd = document.getElementById('shift-diff');
        if (sd && openShift()) sd.innerHTML = shiftDiffHTML(openShift().openingCash + shiftCashSales(openShift()));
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
      db.settings.lastBackupTs = Date.now(); saveDB();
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
    } else if (k === 'disc') {
      if (!can('discount')) {
        toast('الخصم محتاج صلاحية مشرف', 'err');
        t.value = ui.disc;
        return;
      }
      ui.disc = v;
      refreshCheckoutTotals();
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
  if (hasVariants(p)) { variantPickSheet(p.id); return; }
  addLine(lineKey(p.id, ''));
}

function addLine(key) {
  var l = lineInfo(key);
  if (!l) return;
  if (l.stock <= 0 && !l.p.service) { toast((l.v ? l.v.name + ' ' : '') + 'خلص من المخزن', 'err'); return; }
  var have = cart[key] || 0;
  if (!l.p.service && have + 1 > l.stock) { toast('المتوفر ' + num(l.stock) + ' ' + l.unit + ' بس', 'err'); return; }
  cart[key] = have + 1;
  refreshCartBar();
  refreshSellCard(l.p.id);
}

function decCart(key) {
  if (!cart[key]) return;
  cart[key] -= 1;
  if (cart[key] <= 0) delete cart[key];
  refreshCartBar();
  if (sheetIsOpen()) checkoutSheet();
}

function variantPickSheet(pid) {
  var p = productById(pid);
  if (!p || !hasVariants(p)) return;
  var h = sheetHead('اختر ' + p.name);
  h += '<div class="sheet-body"><div class="card list">';
  p.variants.forEach(function (v) {
    var out = (Number(v.qty) || 0) <= 0;
    var k = lineKey(p.id, v.id);
    var n = cart[k] || 0;
    h += '<button class="list-row" data-act="pick-variant" data-id="' + p.id + '" data-vid="' + v.id + '"' + (out ? ' disabled' : '') + '>' +
      '<span class="thumb">' + icon('box') + '</span>' +
      '<span class="grow"><span class="t">' + esc(v.name) + '</span><span class="s">' +
      (out ? 'خلص' : 'باقي ' + num(v.qty)) + ' · ' + money0(priceFor(p, v)) + '</span></span>' +
      '<span class="end"><span class="amt">' + (n ? '×' + num(n) : (out ? '' : '+')) + '</span></span></button>';
  });
  h += '</div><button class="btn btn-block" data-act="close-sheet">إغلاق</button></div>';
  openSheet(h);
}

function saveProduct(id) {
  if (!needPermission('stock', id ? 'تعديل الصنف' : 'إضافة صنف')) return;
  var nameEl = document.getElementById('i-name');
  var name = nameEl.value.trim();
  var buy = parseNum(document.getElementById('i-buy').value);
  var sell = parseNum(document.getElementById('i-sell').value);
  var qty = parseNum(document.getElementById('i-qty').value);
  var min = parseNum(document.getElementById('i-min').value);
  var unit = document.getElementById('i-unit').value;
  var bcEl = document.getElementById('i-barcode');
  var barcode = bcEl ? bcEl.value.trim() : '';
  var catEl = document.getElementById('i-cat');
  var category = catEl ? catEl.value.trim() : '';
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
    p.name = name; p.unit = unit; p.buy = buy; p.sell = sell; p.qty = qty; p.min = min; p.barcode = barcode;
    p.category = category;
    var whEl = document.getElementById('i-wholesale');
    p.wholesale = whEl ? (parseNum(whEl.value) || 0) : (Number(p.wholesale) || 0);
    var sh = document.getElementById('i-share');
    if (sh) p.share = sh.checked;
    var sv = document.getElementById('i-service');
    if (sv) p.service = sv.checked;
  } else {
    db.products.push({
      id: uid('p'), name: name, unit: unit, buy: buy, sell: sell, qty: qty, min: min, barcode: barcode, category: category,
      wholesale: parseNum(document.getElementById('i-wholesale').value) || 0,
      variants: [], share: false, service: !!(document.getElementById('i-service') || {}).checked, createdAt: Date.now()
    });
  }
  db.settings.pricesUpdatedAt = Date.now();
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
  var t = cartTotals();
  if (t.profit < 0 && !ui.negOk) {
    ui.negOk = true;
    toast('في أصناف سعر بيعها أقل من سعر الشراء — اضغط «تسجيل البيع» تاني لو ماشي', 'err');
    return;
  }
  var items = lines.map(function (l) {
    return { id: l.p.id, vid: l.v ? l.v.id : '', name: l.name, unit: l.unit, qty: l.qty, sell: l.sell, buy: l.buy };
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
    }
    if (!custId) { toast('اختر العميل اللي هياخد على الحساب', 'err'); return; }
    var cc = customerById(custId);
    var lim = cc ? Number(cc.creditLimit) || 0 : 0;
    if (lim > 0) {
      var bal = balanceOf(custId);
      if (bal + t.total > lim + 0.005) {
        toast('تجاوز الحد الائتماني: عليه ' + money0(bal) + ' والحد ' + money0(lim), 'err');
        return;
      }
    }
  }
  var paid = null, change = 0;
  if (pay === 'cash') {
    var pv = parseNum(ui.paid);
    paid = isNaN(pv) ? t.total : pv;
    if (paid < t.total - 0.005) { toast('المدفوع أقل من الإجمالي', 'err'); return; }
    change = Math.round((paid - t.total) * 100) / 100;
  } else if (pay === 'card' || pay === 'wallet') {
    paid = t.total;
  }
  var sh = openShift();
  var u = currentUser();
  var lc = loyaltyConfig();
  var earnPts = 0;
  if (lc.on && custId && lc.per > 0) earnPts = Math.floor(t.total / lc.per);
  var sale = {
    id: uid('s'), no: db.seq.sale++, ts: Date.now(), items: items,
    subtotal: t.subtotal, discount: t.disc, total: t.total, cost: t.cost, profit: t.profit,
    pay: pay, customerId: custId, paid: paid, change: change,
    shiftId: sh ? sh.id : '', userId: u.id || '', userName: u.name || '',
    redeemPts: t.redeemPts || 0, redeemVal: t.redeemVal || 0, earnPts: earnPts
  };
  db.sales.push(sale);
  lines.forEach(function (l) {
    if (l.v) {
      var vv = variantById(l.p, l.v.id);
      if (vv) vv.qty = Math.max(0, Math.round((vv.qty - l.qty) * 100) / 100);
    } else {
      var p = productById(l.p.id);
      if (p) p.qty = Math.max(0, Math.round((p.qty - l.qty) * 100) / 100);
    }
  });
  if (custId && (t.redeemPts || earnPts)) {
    var cu = customerById(custId);
    if (cu) {
      cu.points = Math.max(0, Math.round((Number(cu.points) || 0) - (t.redeemPts || 0) + earnPts));
    }
  }
  if (pay === 'credit' && custId) {
    db.entries.push({
      id: uid('e'), customerId: custId, ts: sale.ts, type: 'charge',
      amount: t.total, note: 'فاتورة بيع رقم ' + sale.no, saleId: sale.id
    });
  }
  ui.negOk = false;
  audit('sale', 'فاتورة ' + sale.no + ' · ' + money0(sale.total) + ' · ' + payLabel(pay) + (t.disc ? ' · خصم ' + money0(t.disc) : ''));
  saveDB();
  cart = {};
  ui.pay = 'cash';
  ui.creditCustomer = '';
  ui.custForSale = '';
  ui.paid = '';
  ui.disc = '';
  ui.redeemPts = '';
  render();
  receiptSheet(sale.id);
}

function saveCustomer(id) {
  var el = document.getElementById('i-cname');
  var name = el.value.trim();
  var f = document.getElementById('f-cname');
  if (!name) { f.classList.add('invalid'); return; }
  var phone = (document.getElementById('i-cphone').value || '').trim();
  var email = (document.getElementById('i-cemail').value || '').trim();
  var notes = (document.getElementById('i-cnote').value || '').trim();
  var limEl = document.getElementById('i-climit');
  var lim = limEl ? parseNum(limEl.value) : NaN;
  if (id) {
    var c0 = customerById(id);
    if (!c0) { closeSheet(); return; }
    c0.name = name; c0.phone = phone; c0.email = email; c0.notes = notes;
    c0.creditLimit = isNaN(lim) ? (Number(c0.creditLimit) || 0) : Math.max(0, lim);
    var ptEl = document.getElementById('i-ptype');
    if (ptEl) c0.priceType = ptEl.value === 'wholesale' ? 'wholesale' : 'retail';
    audit('cust-save', 'تعديل عميل: ' + name);
    saveDB(); closeSheet();
    if (route.name === 'customer' && route.param === id) render();
    else if (route.name === 'debts') { window.__flashCust = id; render(); }
    else go('debts');
    toast('تم حفظ بيانات العميل', 'ok');
    return;
  }
  var ex = db.customers.filter(function (c) { return normAr(c.name) === normAr(name); })[0];
  var c = ex || { id: uid('c'), name: name, phone: phone, email: email, notes: notes, createdAt: Date.now() };
  if (ex) {
    ex.phone = phone || ex.phone; ex.email = email || ex.email; ex.notes = notes || ex.notes;
  } else {
    c.code = nextCustomerCode();
    db.customers.push(c);
    audit('cust-save', 'عميل جديد: ' + name);
  }
  saveDB(); closeSheet();
  window.__flashCust = c.id;
  if (route.name !== 'debts') go('debts'); else render();
  toast(ex ? 'العميل موجود في القائمة' : 'تمت إضافة العميل', 'ok');
}

/* حذف العميل: تأكيد، وتنبيه واضح لو عليه دين */
function deleteCustomer(id) {
  var c = customerById(id);
  if (!c) return;
  if (!needPermission('customers', 'حذف عميل')) return;
  var bal = balanceOf(id);
  var msg = 'تأكد من حذف «' + esc(c.name) + '»؟';
  if (bal > 0) msg += '<br><br><b style="color:var(--red)">عليه دين ' + money0(bal) + '</b> — لو حذفته الدين ده بيتشال من حسابك، ومش هتقدر ترجّعه.';
  else if (bal < 0) msg += '<br><br><b>له عندك ' + money0(Math.abs(bal)) + '</b> — لو حذفته الرصيد ده بيتشال.';
  msg += '<br><br>كل حركات الحساب (ديون وسدادات) بتتشال معاه. الفواتير القديمة تبقى زي ما هي.';
  confirmSheet('حذف العميل', msg, 'حذف نهائي', function () {
    db.customers = db.customers.filter(function (x) { return x.id !== id; });
    db.entries = db.entries.filter(function (e) { return e.customerId !== id; });
    db.orders.forEach(function (o) { if (o.customerId === id) o.customerId = ''; });
    if (ui.custForSale === id) ui.custForSale = '';
    if (ui.creditCustomer === id) ui.creditCustomer = '';
    audit('cust-delete', 'حذف عميل: ' + c.name + (bal > 0 ? ' · كان عليه ' + money0(bal) : ''));
    saveDB(); closeSheet();
    go('debts');
    toast('اتحذف العميل', 'ok');
  });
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
  audit('price', p.name + ': من ' + money0(old) + ' إلى ' + money0(p.sell));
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
  /* اسم المحل والرقم ثابتين في هذا الإصدار — مفيش حقول تعديل */
  closeSheet();
}

function emptyDB() {
  return normalize({
    version: 2,
    sample: false,
    shop: { name: (db && db.shop && db.shop.name) || DEFAULT_SHOP.name, phone: (db && db.shop && db.shop.phone) || DEFAULT_SHOP.phone },
    settings: { gasId: '', lowStockDefault: 5 },
    products: [], customers: [], sales: [], entries: [], orders: [], seq: { sale: 1 }
  });
}

function csvCell(v) {
  var t = String(v == null ? '' : v);
  if (/[",\n\r]/.test(t)) t = '"' + t.replace(/"/g, '""') + '"';
  return t;
}

function exportSalesCSV() {
  var list = salesOfDay(Date.now()).slice().sort(function (a, b) { return a.ts - b.ts; });
  if (!list.length) { toast('ما في فواتير النهاردة', 'err'); return; }
  var rows = [['رقم الفاتورة', 'الوقت', 'العميل', 'طريقة الدفع', 'المجموع', 'الخصم', 'الإجمالي', 'الربح', 'الأصناف', 'الموظف']];
  list.forEach(function (s) {
    var c = s.customerId ? customerById(s.customerId) : null;
    var u = (db.users || []).filter(function (x) { return x.id === s.userId; })[0];
    rows.push([
      s.no, arDateShort(s.ts) + ' ' + arTime(s.ts), c ? c.name : '', payLabel(s.pay),
      s.subtotal || (s.total + (Number(s.discount) || 0)), Number(s.discount) || 0, s.total, s.profit,
      s.items.map(function (it) { return it.name + '×' + it.qty; }).join(' | '),
      u ? u.name : ''
    ]);
  });
  var csv = '\ufeff' + rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n');
  try {
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'dukkani-sales-' + dayKey(Date.now()) + '.csv';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
  } catch (e) {
    copyText(csv);
    toast('ما قدرنا ننزّل الملف — نسخنا البيانات', 'err');
    return;
  }
  toast('تم تصدير ' + list.length + ' فاتورة', 'ok');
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
window.Dukkani.code = CUSTOMER_CODE;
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
  loadSession();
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
    applyGo(parentRoute(), '');
    return;
  });
  document.addEventListener('change', function (e) {
    if (e.target && e.target.id === 'csv-file' && e.target.files && e.target.files[0]) {
      importProductsCSV(e.target.files[0]);
      e.target.value = '';
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && sheetIsOpen()) { closeSheet(); return; }
    if (e.key !== 'Enter') return;
    var t = e.target;
    if (!t || t.id !== 'q-sell') return;
    e.preventDefault();
    var code = (t.value || '').trim();
    if (!code) return;
    var lk = findBarcodeLine(code);
    var nm = '';
    if (lk) {
      var li = lineInfo(lk);
      nm = li ? li.name : '';
      addLine(lk);
    } else {
      var pb = findByBarcode(code);
      if (!pb) { toast('ما لقينا صنف بالباركود ده', 'err'); return; }
      nm = pb.name;
      addToCart(pb.id);
    }
    ui.sellQ = '';
    t.value = '';
    toast('اتضاف: ' + nm, 'ok');
  });
  window.dukkaniBack = appBack;
  registerSW();
  window.addEventListener('offline', function () { toast('ما في شبكة — التطبيق شغال عادي'); });
  window.addEventListener('online', function () { toast('رجعت الشبكة', 'ok'); });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
/* نهاية الملف — علامة سطر أخير ثابتة عشان المحررات ما تعيدش التنسيق */
