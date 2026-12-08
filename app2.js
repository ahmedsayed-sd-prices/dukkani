function findBarcodeLine(code) {
  code = String(code || '').trim();
  if (!code) return null;
  for (var i = 0; i < db.products.length; i++) {
    var p = db.products[i];
    if (p.barcode && String(p.barcode) === code) return lineKey(p.id, '');
    if (hasVariants(p)) {
      for (var j = 0; j < p.variants.length; j++) {
        if (p.variants[j].barcode && String(p.variants[j].barcode) === code) return lineKey(p.id, p.variants[j].id);
      }
    }
  }
  return null;
}

function findByBarcode(code) {
  code = String(code || '').trim();
  if (!code) return null;
  var byCode = db.products.filter(function (p) { return p.barcode && String(p.barcode) === code; })[0];
  if (byCode) return byCode;
  return db.products.filter(function (p) { return normAr(p.name) === normAr(code); })[0] || null;
}

function cartBarHTML() {
  var lines = cartLines();
  var t = cartTotals();
  var heldN = (db.held || []).length;
  var heldBtn = heldN ? '<button class="held-chip" data-act="held">' + icon('book') + 'محفوظة ' + heldN + '</button>' : '';
  if (!lines.length) return heldBtn ? '<div class="held-strip">' + heldBtn + '</div>' : '';
  return '<div class="cartbar">' +
    '<button class="hold-btn" data-act="hold-cart">تعليق</button>' +
    '<div class="tot"><b>' + money0(t.total) + '</b><span>' + lines.length + ' صنف' +
    (t.disc ? ' · خصم ' + money0(t.disc) : ' · ربح ' + money0(t.profit)) + '</span></div>' +
    '<button class="go" data-act="checkout">متابعة</button></div>';
}

/* ---- تعليق واستئناف الفواتير ---- */
function holdCart() {
  var lines = cartLines();
  if (!lines.length) { toast('الفاتورة فاضية', 'err'); return; }
  db.held.push({
    id: uid('h'), ts: Date.now(), userId: currentUser().id || '',
    customerId: ui.custForSale || '',
    lines: lines.map(function (l) { return { id: l.p.id, vid: l.v ? l.v.id : '', qty: l.qty }; }),
    disc: ui.disc, discType: ui.discType
  });
  cart = {};
  ui.disc = '';
  ui.custForSale = '';
  ui.paid = '';
  saveDB();
  render();
  toast('تم تعليق الفاتورة', 'ok');
}

function resumeCart(id) {
  var h = (db.held || []).filter(function (x) { return x.id === id; })[0];
  if (!h) return;
  cart = {};
  h.lines.forEach(function (l) { if (productById(l.id)) cart[lineKey(l.id, l.vid || '')] = l.qty; });
  ui.disc = h.disc || '';
  ui.discType = h.discType || 'amount';
  ui.custForSale = h.customerId || '';
  db.held = db.held.filter(function (x) { return x.id !== id; });
  saveDB();
  closeSheet();
  go('sell');
  toast('رجعت الفاتورة المعلّقة', 'ok');
}

function dropHeld(id) {
  db.held = (db.held || []).filter(function (x) { return x.id !== id; });
  saveDB();
  heldSheet();
}

function heldSheet() {
  var list = (db.held || []).slice().sort(function (a, b) { return b.ts - a.ts; });
  var h = sheetHead('فواتير معلّقة');
  h += '<div class="sheet-body">';
  if (!list.length) {
    h += '<div class="card empty">' + icon('book') + 'ما في فواتير معلّقة.<br>أي فاتورة تحب تكملها بعدين، اضغط «تعليق».</div>';
  } else {
    h += '<div class="card list">';
    list.forEach(function (x) {
      var sum = 0, cnt = 0;
      x.lines.forEach(function (l) { var p = productById(l.id); if (p) { sum += p.sell * l.qty; cnt += l.qty; } });
      var c = x.customerId ? customerById(x.customerId) : null;
      h += '<div class="list-row row-actions">';
      h += '<button class="row-main" data-act="resume-cart" data-id="' + x.id + '">';
      h += '<span class="thumb amber">' + icon('book') + '</span>';
      h += '<span class="grow"><span class="t">' + num(cnt) + ' صنف · ' + money0(sum) + '</span>' +
        '<span class="s">' + arTime(x.ts) + (c ? ' · ' + esc(c.name) : '') + '</span></span>';
      h += '<span class="end"><span class="amt">استئناف</span></span>';
      h += '</button>';
      h += '<button class="row-pay" data-act="drop-held" data-id="' + x.id + '">حذف</button>';
      h += '</div>';
    });
    h += '</div>';
  }
  h += '<button class="btn btn-block" data-act="close-sheet">إغلاق</button>';
  h += '</div>';
  openSheet(h);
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
  h += '<div class="hello"><div><h1>العملاء</h1><div class="date">حسابات العملاء والديون والطلبات</div></div></div>';

  h += '<div class="balance-card"><div class="lbl">إجمالي اللي عند الناس</div>' +
    '<div class="big">' + money0(total) + '</div>' +
    '<div class="sub">' + debtors.length + ' عميل عليه دين · ' + pendingOrders().length + ' طلب معلّق</div></div>';

  h += '<button class="btn btn-quiet btn-block" style="margin-top:10px" data-act="print-debts">' + icon('print') + 'كشف الديون</button>';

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
  h += '<div class="cust-id"><h1>' + esc(c.name) + '</h1><div class="s">' +
    (c.phone ? '<span class="ltr">' + esc(c.phone) + '</span>' : 'بدون رقم') + '</div></div>';
  h += '<span class="cust-spacer" aria-hidden="true"></span>';
  h += '</div>';
  if (c.notes || c.email) {
    h += '<div class="card" style="margin-top:10px;padding:2px 14px">';
    if (c.email) h += '<div class="info-row"><span class="lbl">الإيميل</span><span class="val iso" dir="ltr">' + esc(c.email) + '</span></div>';
    if (c.notes) h += '<div class="info-row"><span class="lbl">ملاحظات</span><span class="val">' + esc(c.notes) + '</span></div>';
    h += '</div>';
  }

  h += '<div class="balance-card"><div class="lbl">' + (bal > 0 ? 'عليه' : (bal < 0 ? 'له عندنا' : 'الحساب')) + '</div>' +
    '<div class="big' + (bal > 0 ? ' red' : '') + '">' + money0(Math.abs(bal)) + '</div>' +
    '<div class="sub">' + (bal > 0 ? 'دين مستحق' : (bal < 0 ? 'دفع زيادة' : 'مسدد بالكامل')) + '</div></div>';

  var cwa = c.phone ? waNumber(c.phone) : '';
  var coff = !c.phone || !cwa;
  h += '<div class="cust-actions">';
  h += '<button class="btn btn-sm btn-quiet" data-act="print-statement" data-id="' + c.id + '">' + icon('print') + 'كشف</button>';
  h += '<button class="btn btn-sm ' + (bal > 0 ? 'btn-primary' : 'btn-quiet') + '" data-act="pay-debt" data-id="' + c.id + '">' + icon('cash') + 'سداد</button>';
  h += '<button class="btn btn-sm btn-quiet" data-act="add-charge" data-id="' + c.id + '">' + icon('plus') + 'دين</button>';
  h += '<a class="btn btn-sm btn-quiet' + (coff ? ' is-off' : '') + '" href="' + (coff ? '#' : 'tel:' + esc(c.phone)) + '"' +
    (coff ? ' aria-disabled="true" tabindex="-1"' : '') + '>' + icon('phone') + 'اتصال</a>';
  h += '<a class="btn btn-sm btn-quiet' + (coff ? ' is-off' : '') + '" href="' + (coff ? '#' : 'https://wa.me/' + cwa) + '"' +
    (coff ? ' aria-disabled="true" tabindex="-1"' : ' target="_blank" rel="noopener"') + '>' + icon('wa') + 'واتساب</a>';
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

  h += '<div class="h-sec"><span>خيارات</span></div>';
  h += '<div class="card list">';
  h += '<button class="list-row" data-act="edit-cust" data-id="' + c.id + '">' +
    '<span class="thumb">' + icon('edit') + '</span><span class="grow"><span class="t">تعديل بيانات العميل</span>' +
    '<span class="s">الاسم · الهاتف · الإيميل · الملاحظات · حد الائتمان</span></span></button>';
  h += '<button class="list-row" data-act="delete-cust" data-id="' + c.id + '">' +
    '<span class="thumb" style="color:var(--red)">' + icon('trash') + '</span><span class="grow">' +
    '<span class="t" style="color:var(--red)">حذف العميل</span><span class="s">بيشيل حسابه وحركاته نهائياً</span></span></button>';
  h += '</div>';
  return h;
}

function todayStart() {
  var d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime();
}
function reportsBreakdownHTML() {
  var list = salesOfDay(Date.now());
  if (!list.length) return '';
  var byUser = {}, byCust = {};
  list.forEach(function (s) {
    var un = s.userName || '—';
    byUser[un] = byUser[un] || { n: 0, total: 0 };
    byUser[un].n++; byUser[un].total += s.total;
    var cn = s.customerId ? (customerById(s.customerId) || {}).name : '';
    if (cn) { byCust[cn] = byCust[cn] || { n: 0, total: 0 }; byCust[cn].n++; byCust[cn].total += s.total; }
  });
  var h = '';
  var users = Object.keys(byUser);
  if (users.length > 1) {
    h += '<div class="h-sec"><span>حسب الموظف</span></div><div class="card list">';
    users.sort(function (a, b) { return byUser[b].total - byUser[a].total; }).forEach(function (u) {
      h += '<div class="list-row"><span class="grow"><span class="t">' + esc(u) + '</span>' +
        '<span class="s">' + byUser[u].n + ' فاتورة</span></span>' +
        '<span class="end"><span class="amt">' + money0(byUser[u].total) + '</span></span></div>';
    });
    h += '</div>';
  }
  var __d0 = new Date(); __d0.setHours(0, 0, 0, 0);
  var __today = (db.sales || []).filter(function (sl) { return sl.ts >= __d0.getTime(); });
  if (__today.length) {
    var __avg = __today.reduce(function (t, sl) { return t + (Number(sl.total) || 0); }, 0) / __today.length;
    h += '<div class="card list" style="margin-bottom:10px"><div class="list-row">' +
      '<span class="grow"><span class="t">متوسط الفاتورة اليوم</span>' +
      '<span class="s">' + num(__today.length) + ' فاتورة</span></span>' +
      '<span class="end"><span class="amt">' + money0(Math.round(__avg)) + '</span></span></div></div>';
  }
  var __rq = (db.requests || []).filter(function (r) { return r.ts >= __d0.getTime(); });
  if (__rq.length) {
    var __rqNew = __rq.filter(function (r) { return r.status === 'new'; }).length;
    var __rqTot = __rq.reduce(function (t, r) { return t + (Number(r.total) || 0); }, 0);
    h += '<div class="card list" style="margin-bottom:10px"><div class="list-row">' +
      '<span class="grow"><span class="t">طلبات اليوم</span>' +
      '<span class="s">' + num(__rq.length) + ' طلب · ' + num(__rqNew) + ' لسه جديد</span></span>' +
      '<span class="end"><span class="amt">' + money0(__rqTot) + '</span></span></div></div>';
  }
  var custs = Object.keys(byCust);
  if (custs.length) {
    h += '<div class="h-sec"><span>حسب العميل</span></div><div class="card list">';
    custs.sort(function (a, b) { return byCust[b].total - byCust[a].total; }).slice(0, 6).forEach(function (c) {
      h += '<div class="list-row"><span class="grow"><span class="t">' + esc(c) + '</span>' +
        '<span class="s">' + byCust[c].n + ' فاتورة</span></span>' +
        '<span class="end"><span class="amt">' + money0(byCust[c].total) + '</span></span></div>';
    });
    h += '</div>';
  }
  var top = topSellers(Date.now(), 5);
  if (top.length) {
    h += '<div class="h-sec"><span>الأكثر مبيعاً</span></div><div class="card list">';
    top.forEach(function (t, i) {
      h += '<div class="list-row"><span class="grow"><span class="t">' + (i + 1) + '. ' + esc(t.name) + '</span>' +
        '<span class="s">' + num(t.qty) + ' ' + esc(t.unit || '') + '</span></span>' +
        '<span class="end"><span class="amt">' + money0(t.total) + '</span></span></div>';
    });
    h += '</div>';
  }
  return h;
}


/* ---------------- المزيد ---------------- */
function viewMore() {
  var sh = openShift();
  var h = '';
  h += '<div class="hello"><div><h1>المزيد</h1><div class="date">التقارير والوردية والإعدادات والنسخ الاحتياطي</div></div></div>';

  h += '<div class="card list">';
  h += '<button class="list-row" data-act="go-reports"><span class="thumb">' + icon('chart') + '</span>' +
    '<span class="grow"><span class="t">التقارير</span><span class="s">مبيعات اليوم والأسبوع والأكثر مبيعاً</span></span>' +
    '<svg class="chev"><use href="#i-chev"/></svg></button>';
  h += '<button class="list-row" data-act="' + (sh ? 'shift-close' : 'shift-open') + '"><span class="thumb amber">' + icon('cash') + '</span>' +
    '<span class="grow"><span class="t">' + (sh ? 'تسليم وإغلاق الوردية' : 'فتح وردية') + '</span><span class="s">' +
    (sh ? 'الصندوق فيه ' + money0(Math.round((sh.openingCash + shiftCashSales(sh)) * 100) / 100) : 'نقدية بداية اليوم') + '</span></span>' +
    '<svg class="chev"><use href="#i-chev"/></svg></button>';
  h += '<button class="list-row" data-act="users"><span class="thumb">' + icon('user') + '</span>' +
    '<span class="grow"><span class="t">الموظفون والصلاحيات</span><span class="s">مين يخصم، مين يعدل المخزون، مين يقفل الوردية</span></span>' +
    '<svg class="chev"><use href="#i-chev"/></svg></button>';
  h += '<button class="list-row" data-act="settings"><span class="thumb">' + icon('gear') + '</span>' +
    '<span class="grow"><span class="t">بيانات المحل</span><span class="s">' +
    esc(db.shop.name || 'بدون اسم') + (db.shop.phone ? ' · <span class="ltr">' + esc(db.shop.phone) + '</span>' : ' · بدون رقم') +
    '</span></span><svg class="chev"><use href="#i-chev"/></svg></button>';
  h += '<button class="list-row" data-act="audit"><span class="thumb">' + icon('book') + '</span>' +
    '<span class="grow"><span class="t">سجل التدقيق</span><span class="s">كل تعديل سعر وجرد ووردية وموظف</span></span>' +
    '<svg class="chev"><use href="#i-chev"/></svg></button>';
  h += '</div>';

  if (typeof adminPrefsHTML === 'function') h += adminPrefsHTML();
  h += '<div class="h-sec"><span>النسخ الاحتياطي</span></div>';
  var kept = keptLegacy();
  if (kept) {
    h += '<button class="legacy-banner" data-act="legacy">' + icon('alert') +
      '<span><b>في بيانات قديمة محفوظة</b><i>من النسخة السابقة — اضغط للمراجعة</i></span></button>';
  }
  h += '<div class="card list">';
  h += '<button class="list-row" data-act="export"><span class="thumb">' + icon('download') + '</span>' +
    '<span class="grow"><span class="t">تصدير نسخة احتياطية</span><span class="s">ملف تحفظه في الواتساب أو الإيميل</span></span>' +
    '<svg class="chev"><use href="#i-chev"/></svg></button>';
  h += '<button class="list-row" data-act="import"><span class="thumb amber">' + icon('upload') + '</span>' +
    '<span class="grow"><span class="t">استعادة من ملف</span><span class="s">يرجّع كل البيانات من نسخة سابقة</span></span>' +
    '<svg class="chev"><use href="#i-chev"/></svg></button>';
  h += '</div>';

  if (CUSTOMER_CODE) {
    h += '<div class="foot">كود الدكان: <span dir="ltr" class="iso">' + esc(CUSTOMER_CODE) + '</span> · بياناته على هذا الجهاز لوحده.</div>';
  }
  h += '<div class="foot">كل البيانات محفوظة على هذا الجهاز فقط.</div>';
  return h;
}

/* ---------------- المتغيرات ---------------- */

function variantsSheet(pid) {
  var p = productById(pid);
  if (!p) return;
  if (!Array.isArray(p.variants)) p.variants = [];
  var h = sheetHead('متغيرات ' + p.name);
  h += '<div class="sheet-body">';
  if (!p.variants.length) {
    h += '<div class="card empty">' + icon('box') + 'ما في متغيرات.<br>مثال: مقاس ١ كيلو / ٥ كيلو، أو لون أحمر / أزرق — كل واحد بسعره ومخزونه.</div>';
  } else {
    h += '<div class="card list">';
    p.variants.forEach(function (v) {
      h += '<div class="list-row row-actions"><button class="row-main" data-act="edit-variant" data-pid="' + p.id + '" data-id="' + v.id + '">' +
        '<span class="thumb">' + icon('box') + '</span>' +
        '<span class="grow"><span class="t">' + esc(v.name) + '</span><span class="s">باقي ' + num(v.qty) + ' · ' + money0(v.sell) + ' · شراء ' + num(v.buy) + '</span></span>' +
        '<span class="end"><span class="amt">تعديل</span></span></button>' +
        '<button class="row-pay" data-act="del-variant" data-pid="' + p.id + '" data-id="' + v.id + '">حذف</button></div>';
    });
    h += '</div>';
  }
  h += '<button class="btn btn-quiet btn-block" data-act="new-variant" data-id="' + p.id + '">' + icon('plus') + 'متغير جديد</button>';
  h += '<button class="btn btn-block" data-act="close-sheet">إغلاق</button></div>';
  openSheet(h);
}

function variantFormSheet(pid, vid) {
  var p = productById(pid);
  if (!p) return;
  var v = vid ? variantById(p, vid) : null;
  var h = sheetHead(v ? 'تعديل المتغير' : 'متغير جديد');
  h += '<div class="sheet-body">';
  h += '<div class="field" id="f-vname"><label for="i-vname">اسم المتغير (مقاس/لون)</label>' +
    '<input id="i-vname" value="' + esc(v ? v.name : '') + '" placeholder="مثال: ١ كيلو" autocomplete="off"><span class="err">اكتب الاسم</span></div>';
  h += '<div class="field-row">' +
    '<div class="field"><label for="i-vqty">الكمية</label><input id="i-vqty" type="number" inputmode="decimal" min="0" step="any" value="' + esc(v ? v.qty : '') + '" placeholder="0"></div>' +
    '<div class="field"><label for="i-vbuy">سعر الشراء</label><input id="i-vbuy" type="number" inputmode="decimal" min="0" step="any" value="' + esc(v ? v.buy : '') + '" placeholder="0"></div></div>';
  h += '<div class="field-row">' +
    '<div class="field" id="f-vsell"><label for="i-vsell">سعر البيع</label><input id="i-vsell" type="number" inputmode="decimal" min="0" step="any" value="' + esc(v ? v.sell : '') + '" placeholder="0"><span class="err">سعر غير صحيح</span></div>' +
    '<div class="field"><label for="i-vbarcode">الباركود</label><input id="i-vbarcode" inputmode="numeric" value="' + esc(v ? v.barcode : '') + '" placeholder="اختياري"></div></div>';
  h += '<button class="btn btn-primary btn-block" data-act="save-variant" data-pid="' + p.id + '" data-id="' + (vid || '') + '">' + icon('check') + 'حفظ</button>';
  h += '</div>';
  openSheet(h);
}

function saveVariant(pid, vid) {
  if (!needPermission('stock', 'تعديل المتغيرات')) return;
  var p = productById(pid);
  if (!p) return;
  if (!Array.isArray(p.variants)) p.variants = [];
  var name = (document.getElementById('i-vname').value || '').trim();
  var sell = parseNum(document.getElementById('i-vsell').value);
  var ok = true;
  if (!name) { document.getElementById('f-vname').classList.add('invalid'); ok = false; }
  if (isNaN(sell) || sell < 0) { document.getElementById('f-vsell').classList.add('invalid'); ok = false; }
  if (!ok) return;
  var data = {
    name: name,
    qty: parseNum(document.getElementById('i-vqty').value) || 0,
    buy: parseNum(document.getElementById('i-vbuy').value) || 0,
    sell: sell,
    barcode: (document.getElementById('i-vbarcode').value || '').trim()
  };
  if (vid) {
    var v = variantById(p, vid);
    if (v) { v.name = data.name; v.qty = data.qty; v.buy = data.buy; v.sell = data.sell; v.barcode = data.barcode; }
  } else {
    data.id = uid('v');
    p.variants.push(data);
  }
  audit('variant-save', (vid ? 'تعديل متغير: ' : 'متغير جديد: ') + p.name + ' · ' + name);
  saveDB(); closeSheet(); variantsSheet(pid); render();
  toast('تم حفظ المتغير', 'ok');
}

function delVariant(pid, vid) {
  if (!needPermission('stock', 'حذف متغير')) return;
  var p = productById(pid);
  var v = variantById(p, vid);
  if (!p || !v) return;
  confirmSheet('حذف المتغير', 'تأكد من حذف «' + esc(v.name) + '» من ' + esc(p.name) + '؟', 'حذف', function () {
    p.variants = p.variants.filter(function (x) { return x.id !== vid; });
    delete cart[lineKey(p.id, vid)];
    audit('variant-del', 'حذف متغير: ' + p.name + ' · ' + v.name);
    saveDB(); closeSheet(); variantsSheet(pid); render();
    toast('اتحذف المتغير', 'ok');
  });
}

/* ---------------- الجرد ---------------- */

var STOCK_REASONS = ['جرد دوري', 'بضاعة تالفة', 'بضاعة راجعة', 'خطأ في الإدخال', 'سرقة/فقد', 'أخرى'];

function stockTakeSheet(pid) {
  var p = productById(pid);
  if (!p) return;
  if (!needPermission('stock', 'الجرد')) return;
  var h = sheetHead('جرد ' + p.name);
  h += '<div class="sheet-body">';
  h += '<div class="calc-line"><span>الكمية في النظام</span><b>' + num(hasVariants(p) ? totalQty(p) : p.qty) + ' ' + esc(p.unit) + '</b></div>';
  if (hasVariants(p)) {
    h += '<p class="muted" style="font-size:13.5px">الصنف ده له متغيرات — اعمل الجرد من جوه كل متغير عشان يبقى دقيق.</p>';
    h += '<div class="card list">';
    p.variants.forEach(function (v) {
      h += '<div class="list-row"><span class="grow"><span class="t">' + esc(v.name) + '</span>' +
        '<span class="s">في النظام ' + num(v.qty) + '</span></span></div>';
    });
    h += '</div><button class="btn btn-block" data-act="close-sheet">إغلاق</button></div>';
    openSheet(h);
    return;
  }
  h += '<div class="field" id="f-stockqty"><label for="i-stockqty">الكمية الفعلية بعد العدّ</label>' +
    '<input id="i-stockqty" type="number" inputmode="decimal" min="0" step="any" value="' + esc(p.qty) + '"><span class="err">كمية غير صحيحة</span></div>';
  h += '<div class="field"><label for="i-stockreason">سبب التعديل (إلزامي)</label><select id="i-stockreason">' +
    STOCK_REASONS.map(function (r) { return '<option value="' + r + '">' + r + '</option>'; }).join('') + '</select></div>';
  h += '<div class="field" id="f-stocknote"><label for="i-stocknote">ملاحظة (لو «أخرى» اكتبها هنا)</label>' +
    '<input id="i-stocknote" placeholder="اختياري"><span class="err">اكتب السبب</span></div>';
  h += '<button class="btn btn-primary btn-block" data-act="save-stock-take" data-id="' + p.id + '">' + icon('check') + 'حفظ الجرد</button>';
  h += '<button class="btn btn-block" data-act="close-sheet">إلغاء</button></div>';
  openSheet(h);
}
function saveStockTake(pid) {
  var p = productById(pid);
  if (!p) return;
  var qtyEl = document.getElementById('i-stockqty');
  var q = parseNum(qtyEl.value);
  if (isNaN(q) || q < 0) { document.getElementById('f-stockqty').classList.add('invalid'); return; }
  var reason = document.getElementById('i-stockreason').value;
  var note = (document.getElementById('i-stocknote').value || '').trim();
  if (reason === 'أخرى' && !note) { document.getElementById('f-stocknote').classList.add('invalid'); return; }
  var old = Number(p.qty) || 0;
  if (Math.abs(old - q) < 0.001) { toast('الكمية زي ما هي، ما في تعديل', ''); closeSheet(); return; }
  p.qty = q;
  db.stockTakes.push({ id: uid('st'), ts: Date.now(), productId: p.id, name: p.name, from: old, to: q,
    reason: reason, note: note, userId: currentUser().id || '', userName: currentUser().name || '' });
  audit('stock-take', 'جرد ' + p.name + ': من ' + num(old) + ' إلى ' + num(q) + ' · ' + reason + (note ? ' · ' + note : ''));
  saveDB(); closeSheet(); render();
  toast('تم حفظ الجرد', 'ok');
}

/* ---------------- CSV المخزون ---------------- */
function csvCell(v) {
  var x = String(v == null ? '' : v);
  return /[",\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x;
}

function exportProductsCSV() {
  var rows = [['الاسم', 'الوحدة', 'الشراء', 'البيع', 'الجملة', 'الكمية', 'التنبيه', 'الباركود', 'المتغير', 'التصنيف']];
  db.products.forEach(function (p) {
    if (hasVariants(p)) {
      p.variants.forEach(function (v) {
        rows.push([p.name, p.unit, v.buy, v.sell, '', v.qty, p.min, v.barcode || '', v.name, p.category || '']);
      });
    } else {
      rows.push([p.name, p.unit, p.buy, p.sell, p.wholesale || '', p.qty, p.min, p.barcode || '', '', p.category || '']);
    }
  });
  var csv = '\ufeff' + rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n');
  var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'dukkani-stock-' + new Date().toISOString().slice(0, 10) + '.csv';
  document.body.appendChild(a); a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  toast('نزل ملف المخزون', 'ok');
}

function parseCSV(text) {
  var rows = [], row = [], cur = '', q = false;
  text = String(text).replace(/^\ufeff/, '');
  for (var i = 0; i < text.length; i++) {
    var ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cur); cur = ''; }
    else if (ch === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else if (ch === '\r') { }
    else cur += ch;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows.filter(function (r) { return r.some(function (c) { return String(c).trim() !== ''; }); });
}

function importProductsCSV(file) {
  if (!needPermission('stock', 'استيراد المخزون')) return;
  var reader = new FileReader();
  reader.onload = function () {
    var rows = parseCSV(String(reader.result || ''));
    if (!rows.length) { toast('الملف فاضي', 'err'); return; }
    var head = rows[0].map(function (h) { return String(h).trim(); });
    var idx = {};
    head.forEach(function (h, i) { idx[h] = i; });
    var col = function (r, names) {
      for (var i = 0; i < names.length; i++) if (idx[names[i]] !== undefined) return r[idx[names[i]]];
      return '';
    };
    var added = 0, updated = 0, skipped = 0;
    rows.slice(1).forEach(function (r) {
      var name = String(col(r, ['الاسم', 'name']) || '').trim();
      if (!name) { skipped++; return; }
      var unit = String(col(r, ['الوحدة', 'unit']) || 'حبة').trim() || 'حبة';
      var buy = parseNum(col(r, ['الشراء', 'buy'])) || 0;
      var sell = parseNum(col(r, ['البيع', 'sell'])) || 0;
      var whole = parseNum(col(r, ['الجملة', 'wholesale'])) || 0;
      var qty = parseNum(col(r, ['الكمية', 'qty'])) || 0;
      var min = parseNum(col(r, ['التنبيه', 'min']));
      var barcode = String(col(r, ['الباركود', 'barcode']) || '').trim();
      var vname = String(col(r, ['المتغير', 'variant']) || '').trim();
      var category = String(col(r, ['التصنيف', 'category']) || '').trim();
      var p = db.products.filter(function (x) { return normAr(x.name) === normAr(name); })[0];
      if (!p) {
        p = { id: uid('p'), name: name, unit: unit, buy: buy, sell: sell, qty: vname ? 0 : qty,
          min: isNaN(min) ? (db.settings.lowStockDefault || 5) : min, barcode: barcode, wholesale: whole,
          variants: [], share: false, category: category, createdAt: Date.now() };
        db.products.push(p);
        added++;
      } else {
        updated++;
        if (!vname) { p.qty = qty; p.buy = buy; p.sell = sell; p.wholesale = whole; if (barcode) p.barcode = barcode; if (category) p.category = category; }
      }
      if (vname) {
        if (!Array.isArray(p.variants)) p.variants = [];
        var v = p.variants.filter(function (x) { return normAr(x.name) === normAr(vname); })[0];
        if (v) { v.qty = qty; v.buy = buy; v.sell = sell; v.barcode = barcode; }
        else p.variants.push({ id: uid('v'), name: vname, qty: qty, buy: buy, sell: sell, barcode: barcode });
      }
    });
    audit('import', 'استيراد مخزون: جديد ' + added + ' · محدّث ' + updated + ' · متجاهل ' + skipped);
    saveDB(); render();
    toast('استوردنا ' + added + ' صنف جديد وحدّثنا ' + updated, 'ok');
  };
  reader.readAsText(file, 'utf-8');
}

/* ---------------- بطاقة الولاء ---------------- */
function loyaltyCardSheet(cid) {
  var c = customerById(cid);
  if (!c) return;
  ensureCustomerCode(c);
  var h = sheetHead('بطاقة ولاء — ' + esc(c.name));
  h += '<div class="sheet-body">';
  h += '<div class="card" style="padding:16px;text-align:center">' +
    '<div style="font-size:15px;font-weight:800;margin-bottom:6px">' + esc(db.shop.name || 'دكاني') + '</div>' +
    '<div class="muted" style="font-size:13px;margin-bottom:10px">' + esc(c.name) + ' · ' + num(c.points || 0) + ' نقطة</div>' +
    '<div class="bc-holder"><svg id="loyalty-barcode"></svg></div>' +
    '<div dir="ltr" class="iso" style="font-size:13px;margin-top:6px">' + esc(c.code) + '</div></div>';
  h += '<p class="muted" style="font-size:13px;text-align:center">امسح الباركود من شاشة البيع عشان تفتح حساب العميل على طول.</p>';
  h += '<button class="btn btn-quiet btn-block" data-act="close-sheet">إغلاق</button></div>';
  openSheet(h);
  loadLib('barcode.js', function () {
    try {
      JsBarcode('#loyalty-barcode', c.code, { format: 'CODE128', displayValue: false, height: 60, width: 2, margin: 4 });
      var hd = document.querySelector('.bc-holder');
      if (hd) hd.classList.add('ready');
    } catch (e) { toast('ما قدرنا نرسم الباركود', 'err'); }
  });
}

/* ---------------- ماسح الباركود بالكاميرا ---------------- */

var scanStream = null, scanReader = null, scanTimer = null;

function loadLib(src, cb) {
  if (document.querySelector('script[data-lib="' + src + '"]')) {
    if (window.__libReady && window.__libReady[src]) { cb(); return; }
    var t = setInterval(function () {
      if (window.__libReady && window.__libReady[src]) { clearInterval(t); cb(); }
    }, 60);
    return;
  }
  window.__libReady = window.__libReady || {};
  var sc = document.createElement('script');
  sc.src = src; sc.dataset.lib = src;
  sc.onload = function () { window.__libReady[src] = 1; cb(); };
  sc.onerror = function () { toast('ما قدرنا نحمّل مكتبة الماسح', 'err'); };
  document.head.appendChild(sc);
}

function stopScan() {
  if (scanTimer) { clearInterval(scanTimer); scanTimer = null; }
  try { if (scanReader && scanReader.reset) scanReader.reset(); } catch (e) {}
  try { if (scanStream) scanStream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
  scanStream = null; scanReader = null;
}

function scanSheet() {
  var h = sheetHead('مسح باركود');
  h += '<div class="sheet-body">';
  h += '<video id="scan-video" playsinline muted style="width:100%;border-radius:14px;background:#000;min-height:220px"></video>';
  h += '<p class="muted" style="font-size:13.5px;text-align:center;margin-top:10px" id="scan-hint">وجّه الكاميرا على الباركود</p>';
  h += '<button class="btn btn-block" data-act="close-sheet">إغلاق</button></div>';
  openSheet(h);
  loadLib('scan.js', function () { startScan(); });
}

function startScan() {
  var video = document.getElementById('scan-video');
  if (!video) return;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    document.getElementById('scan-hint').textContent = 'الكاميرا مش متاحة على الجهاز ده';
    return;
  }
  navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
    .then(function (stream) {
      scanStream = stream;
      video.srcObject = stream;
      return video.play();
    })
    .then(function () {
      if (!window.ZXingBrowser) { document.getElementById('scan-hint').textContent = 'مكتبة المسح ما اتحملتش'; return; }
      scanReader = new ZXingBrowser.BrowserMultiFormatReader();
      var cv = document.createElement('canvas');
      scanTimer = setInterval(function () {
        if (!video.videoWidth) return;
        try {
          cv.width = video.videoWidth; cv.height = video.videoHeight;
          cv.getContext('2d').drawImage(video, 0, 0, cv.width, cv.height);
          var res = scanReader.decodeFromCanvas(cv);
          if (res && res.then) {
            res.then(function (r) { if (r && r.getText) handleScan(r.getText()); }).catch(function () {});
          } else if (res && res.getText) {
            handleScan(res.getText());
          }
        } catch (e) {}
      }, 400);
    })
    .catch(function () {
      var hint = document.getElementById('scan-hint');
      if (hint) hint.textContent = 'ما قدرنا نفتح الكاميرا — اسمح بالكاميرا من إعدادات الجهاز';
    });
}

function handleScan(code) {
  code = String(code || '').trim();
  if (!code) return;
  stopScan();
  closeSheet();
  var up = code.toUpperCase();
  var cust = db.customers.filter(function (c) { return c.code && String(c.code).toUpperCase() === up; })[0];
  if (cust) { go('customer', cust.id); toast('حساب ' + cust.name, 'ok'); return; }
  var line = findBarcodeLine(code);
  if (line) { addLine(line); toast('اتضاف للسلة', 'ok'); return; }
  toast('ما لقينا حاجة بالباركود ده: ' + code, 'err');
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

  /* رقم كبير أول حاجة، وبعده أرقام صغيرة واضحة — بدون جداول مزدحمة */
  h += '<section class="rep-hero">';
  h += '<div class="rep-lbl">مبيعات اليوم</div>';
  h += '<div class="rep-big"><span class="num">' + num(Math.round(st.total)) + '</span><small>' + CURRENCY + '</small></div>';
  h += '<div class="rep-sub">' + num(st.count) + ' فاتورة · متوسط ' + money0(st.count ? st.total / st.count : 0) + '</div>';
  var yst = dayStats(Date.now() - 864e5);
  var pct = yst.total > 0 ? Math.round((st.total - yst.total) / yst.total * 100) : (st.total > 0 ? 100 : 0);
  h += '<div class="rep-cmp">' + (yst.total > 0
    ? (pct >= 0 ? '▲ ' : '▼ ') + Math.abs(pct) + '% عن أمس · ' + money0(yst.total)
    : 'أمس ما كان فيه مبيعات') + '</div>';
  h += '</section>';

  h += '<div class="rep-grid">';
  h += '<div class="rep-tile"><span>الربح</span><b class="green">' + money0(st.profit) + '</b></div>';
  h += '<div class="rep-tile"><span>على الحساب</span><b class="red">' + money0(st.credit) + '</b></div>';
  h += '<div class="rep-tile"><span>ديون عند الناس</span><b>' + money0(debts) + '</b></div>';
  h += '<div class="rep-tile"><span>أصناف ناقصة</span><b class="amber">' + num(low.length) + '</b></div>';
  h += '<div class="rep-tile"><span>مصروفات اليوم</span><b class="red">' + money0(st.exp || 0) + '</b></div>';
  h += '<div class="rep-tile"><span>صافي اليوم</span><b>' + money0(st.net || 0) + '</b></div>';
  h += '</div>';
  h += '<div class="row-2" style="margin-top:10px">' +
    '<button class="btn btn-quiet" data-act="expense">' + icon('plus') + 'مصروف جديد</button>' +
    '<button class="btn btn-quiet" data-act="expenses">' + icon('book') + 'سجل المصروفات</button></div>';
  h += '<button class="btn btn-quiet btn-block" style="margin-top:8px" data-act="shortages">' + icon('alert') + 'نواقص المخزون وطلب المورد</button>';

  h += '<div class="h-sec"><span>حسب طريقة الدفع</span></div>';
  h += '<div class="card list">';
  [['نقداً', st.cash], ['بطاقة', st.card], ['محفظة', st.wallet], ['على الحساب', st.credit]].forEach(function (r) {
    if (!r[1]) return;
    h += '<div class="list-row"><span class="grow"><span class="t">' + r[0] + '</span></span>' +
      '<span class="end"><span class="amt">' + money0(r[1]) + '</span></span></div>';
  });
  if (st.disc) {
    h += '<div class="list-row"><span class="grow"><span class="t">خصومات اليوم</span></span>' +
      '<span class="end"><span class="amt" style="color:var(--red)">' + money0(st.disc) + '</span></span></div>';
  }
  h += '</div>';
  h += reportsBreakdownHTML();
  h += '<div class="row-2" style="margin-top:12px">' +
    '<button class="btn btn-quiet" data-act="export-csv">' + icon('download') + 'CSV فواتير اليوم</button>' +
    '<button class="btn btn-quiet" data-act="print-report">' + icon('print') + 'طباعة التقرير</button></div>';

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

  var __rq2 = (db.requests || []).filter(function (r) { return r.ts >= todayStart(); });
  if (__rq2.length) {
    var __rq2New = __rq2.filter(function (r) { return r.status === 'new'; }).length;
    var __rq2Tot = __rq2.reduce(function (t, r) { return t + (Number(r.total) || 0); }, 0);
    h += '<div class="h-sec"><span>طلبات اليوم</span></div>';
    h += '<div class="card list"><div class="list-row">' +
      '<span class="grow"><span class="t">' + num(__rq2.length) + ' طلب</span>' +
      '<span class="s">' + num(__rq2New) + ' لسه جديد</span></span>' +
      '<span class="end"><span class="amt">' + money0(__rq2Tot) + '</span></span></div></div>';
  }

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

  h += '<button class="btn btn-quiet btn-block" style="margin-top:10px" data-act="go-more">' + icon('gear') + 'باقي الحاجات في «المزيد»</button>';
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

/* قفل التمرير بدون أي تغيير في layout الصفحة (مفيش overflow ولا position:fixed على body) */
var scrollLockOn = false;
function sheetScrollGuard(e) {
  var t = e.target;
  while (t && t.nodeType === 1 && t !== document.body) {
    if (t.classList && t.classList.contains('sheet')) {
      if (t.scrollHeight > t.clientHeight + 1) return; /* الشيت نفسه بيتسكرول عادي */
      break;
    }
    t = t.parentNode;
  }
  if (e.cancelable) e.preventDefault();
}
function lockSheetScroll() {
  if (scrollLockOn) return;
  scrollLockOn = true;
  document.addEventListener('touchmove', sheetScrollGuard, { passive: false });
  document.addEventListener('wheel', sheetScrollGuard, { passive: false });
}
function unlockSheetScroll() {
  if (!scrollLockOn) return;
  scrollLockOn = false;
  document.removeEventListener('touchmove', sheetScrollGuard, { passive: false });
  document.removeEventListener('wheel', sheetScrollGuard, { passive: false });
}

function mountSheet(inner) {
  var wasOpen = sheetRoot.classList.contains('open');
  sheetRoot.innerHTML = '<div class="backdrop" data-act="close-sheet"></div>' +
    '<div class="sheet" role="dialog" aria-modal="true">' +
    '<div class="sheet-grip"></div>' + inner + '</div>';
  if (!wasOpen) {
    sheetRoot.classList.add('open');
    document.body.classList.add('sheet-open'); /* التنبيهات تطلع فوق، مش فوق محتوى النافذة */
    lockSheetScroll();
  }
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
  if (typeof stopScan === 'function') stopScan();
  sheetRoot = sheetRoot || document.getElementById('sheet-root');
  sheetRoot.classList.remove('open');
  document.body.classList.remove('sheet-open');
  sheetRoot.innerHTML = '';
  unlockSheetScroll();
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

function updateMargin() {
  var bel = document.getElementById('i-buy'), sel = document.getElementById('i-sell');
  var hint = document.getElementById('margin-hint');
  if (!bel || !sel || !hint) return;
  var b = parseNum(bel.value), sv = parseNum(sel.value);
  if (!isFinite(b) || !isFinite(sv) || sv <= 0) { hint.textContent = ''; hint.className = 'margin-hint'; return; }
  var profit = sv - b;
  var pct = b > 0 ? Math.round((profit / b) * 100) : 0;
  hint.textContent = 'الربح ' + num(Math.round(profit * 100) / 100) + ' ' + CURRENCY + (b > 0 ? ' · هامش ' + pct + '%' : '');
  hint.className = 'margin-hint' + (profit < 0 ? ' bad' : '');
}

function productFormSheet(id) {
  var p = id ? productById(id) : null;
  var isNew = !p;
  p = p || { name: '', unit: 'حبة', buy: '', sell: '', qty: '', min: db.settings.lowStockDefault || 5 };
  var h = sheetHead(isNew ? 'صنف جديد' : 'تعديل الصنف');
  h += '<div class="sheet-body">';
  if (isNew && typeof goodsChipsHTML === 'function') h += goodsChipsHTML();
  h += '<div class="field" id="f-name"><label for="i-name">اسم الصنف</label>' +
    '<input id="i-name" value="' + esc(p.name) + '" placeholder="مثال: سكر" autocomplete="off" list="dl-goods">' +
    '<span class="hint" id="name-hint"></span>' +
    '<span class="err">اكتب اسم الصنف</span></div>';
  h += '<div class="field" id="f-cat"><label for="i-cat">التصنيف (اختياري)</label>' +
    '<input id="i-cat" value="' + esc(p.category || '') + '" placeholder="مثال: مواد غذائية" autocomplete="off" list="dl-cats">' +
    '<span class="hint">التصنيف بيخليك تفلتر الأصناف بسرعة، وبيوصل للزبون في الكتالوج كمان.</span></div>';
  h += '<datalist id="dl-cats">' + catsList() + '</datalist>';
  h += '<datalist id="dl-goods">' + (typeof goodsNamesList === 'function' ? goodsNamesList() : '') + '</datalist>';
  h += '<div class="field" id="f-barcode"><label for="i-barcode">الباركود</label>' +
    '<input id="i-barcode" inputmode="numeric" value="' + esc(p.barcode || '') + '" placeholder="امسح الباركود أو اكتبه" autocomplete="off">' +
    '<span class="hint">الماسح بيكتب الرقم هنا، وEnter في شاشة البيع بيضيف الصنف.</span></div>';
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
    '<input id="i-buy" type="number" inputmode="decimal" min="0" step="any" value="' + esc(p.buy) + '" placeholder="0" oninput="updateMargin()">' +
    '<span class="err">سعر غير صحيح</span></div>';
  h += '<p class="margin-hint" id="margin-hint"></p>';
  h += '<div class="field" id="f-sell"><label for="i-sell">سعر البيع</label>' +
    '<input id="i-sell" type="number" inputmode="decimal" min="0" step="any" value="' + esc(p.sell) + '" placeholder="0" oninput="updateMargin()">' +
    '<span class="err">سعر غير صحيح</span></div>';
  h += '</div>';
  h += '<div class="field" id="f-wholesale"><label for="i-wholesale">سعر الجملة (اختياري)</label>' +
    '<input id="i-wholesale" type="number" inputmode="decimal" min="0" step="any" value="' + esc(p.wholesale || '') + '" placeholder="0">' +
    '<span class="hint">بيتطبق تلقائياً على العميل اللي نوع سعره «جملة». صفر = ما في سعر جملة.</span></div>';
  if (!isNew) {
    h += '<button class="btn btn-quiet btn-block" data-act="variants" data-id="' + id + '">' + icon('box') +
      'المتغيرات (مقاس/لون) ' + (hasVariants(p) ? '· ' + p.variants.length : '') + '</button>';
    h += '<button class="btn btn-quiet btn-block" data-act="stock-take" data-id="' + id + '">' + icon('check') + 'جرد الصنف (تعديل الكمية بسبب)</button>';
  }
  h += '<label class="check-line"><input type="checkbox" id="i-service" onchange="var d=this.checked?\'none\':\'\';var a=document.getElementById(\'f-qty\'),b=document.getElementById(\'f-min\'),c=document.getElementById(\'f-barcode\');if(a)a.style.display=d;if(b)b.style.display=d;if(c)c.style.display=d;"' + (p.service ? ' checked' : '') + '>' +
    '<span>خدمة (مش بضاعة — بدون مخزون، وتظهر في قسم «خدمات» بالكتالوج)</span></label>';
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
  if (!isNew) h += '<button class="btn btn-quiet btn-block" data-act="duplicate-product" data-id="' + id + '">' + icon('copy') + 'نسخ الصنف (صنف شبيه)</button>';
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
    h += '<div class="citem"><div class="info"><div class="n">' + esc(l.name) + '</div>' +
      '<div class="s">' + num(l.sell) + ' × ' + num(l.qty) + ' = ' + money0(l.sell * l.qty) + '</div></div>' +
      '<div class="stepper">' +
      '<button data-act="cart-inc" data-key="' + esc(l.key) + '" aria-label="زيد">' + icon('plus') + '</button>' +
      '<span class="q">' + num(l.qty) + '<small>' + esc(l.unit) + '</small></span>' +
      '<button data-act="cart-dec" data-key="' + esc(l.key) + '" aria-label="أنقص">' + icon('minus') + '</button>' +
      '</div></div>';
  });
  h += '<div class="payseg payseg-4">' +
    PAYS.map(function (p) {
      return '<button data-act="pay-type" data-val="' + p.v + '" aria-pressed="' + (ui.pay === p.v) + '">' + p.t + '</button>';
    }).join('') +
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
    var preC = pre && pre !== '__new' ? customerById(pre) : null;
    if (preC) {
      var lim = Number(preC.creditLimit) || 0;
      var bal = balanceOf(preC.id);
      h += '<div class="calc-line"><span>حد الائتمان</span><b>' + (lim > 0 ? money0(lim) : 'ما في حد محدد') + '</b></div>';
      if (lim > 0) {
        h += '<div class="calc-line ' + (bal + t.total > lim ? 'loss' : '') + '"><span>عليه دلوقتي (مع الفاتورة دي)</span><b>' +
          money0(bal + t.total) + '</b></div>';
      }
    }
  } else {
    h += '<div class="cust-line"><span>' + (cs ? 'العميل: <b>' + esc(cs.name) + '</b>' : 'العميل: <span class="muted">بدون اسم</span>') + '</span>' +
      '<button class="mini" data-act="pick-customer">' + (cs ? 'تغيير' : 'أضف عميل') + '</button></div>';
  }
  var lc0 = loyaltyConfig();
  if (lc0.on && cs && (Number(cs.points) || 0) > 0) {
    h += '<div class="disc-line"><span>استبدال نقاط (' + num(cs.points) + ' نقطة = ' + money0(cs.points * lc0.value) + ')</span>' +
      '<input id="i-redeem" type="number" inputmode="numeric" min="0" step="any" data-input="redeemPts" value="' + esc(ui.redeemPts) + '" placeholder="0"></div>';
    if (t.redeemVal) h += '<div class="calc-line"><span>قيمة النقاط المستبدلة</span><b style="color:var(--green)">-' + money0(t.redeemVal) + '</b></div>';
  }
  h += '<div class="disc-line"><span>خصم</span>' +
    '<button class="disc-type" data-act="disc-type" data-val="' + (ui.discType === 'percent' ? 'amount' : 'percent') + '">' +
    (ui.discType === 'percent' ? '٪' : 'مبلغ') + '</button>' +
    '<input id="i-disc" type="number" inputmode="decimal" min="0" step="any" data-input="disc" value="' + esc(ui.disc) + '" placeholder="0">' +
    '</div>';
  if (t.disc) h += '<div class="calc-line"><span>المجموع قبل الخصم</span><b id="ck-sub">' + money0(t.subtotal) + '</b></div>';
  h += '<div class="calc-line"><span>الإجمالي</span><b id="ck-total">' + money0(t.total) + '</b></div>';
  h += '<div class="calc-line ' + (t.profit >= 0 ? 'profit' : 'loss') + '"><span>الربح في الفاتورة</span><b id="ck-profit">' + money0(t.profit) + '</b></div>';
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

function refreshCheckoutTotals() {
  var t = cartTotals();
  function set(id, html) { var el = document.getElementById(id); if (el) el.innerHTML = html; }
  set('ck-sub', money0(t.subtotal));
  set('ck-total', money0(t.total));
  set('ck-profit', money0(t.profit));
  set('paid-change', paidChangeHTML(t.total));
}

function invoiceText(s) {
  var c = s.customerId ? customerById(s.customerId) : null;
  var L = [];
  L.push('*' + (db.shop.name || 'دكاني') + '*');
  L.push('فاتورة رقم ' + s.no + ' · ' + arDateShort(s.ts) + ' ' + arTime(s.ts));
  if (c) L.push('العميل: ' + c.name);
  L.push('');
  s.items.forEach(function (it) {
    L.push('• ' + it.name + ' × ' + num(it.qty) + ' = ' + num(it.sell * it.qty));
  });
  L.push('');
  if (s.discount) {
    L.push('المجموع: ' + num(s.subtotal || (s.total + s.discount)));
    L.push('الخصم: ' + num(s.discount));
  }
  L.push('الإجمالي: ' + num(s.total) + ' ' + CURRENCY);
  if (s.pay === 'cash' && s.paid) {
    L.push('المدفوع: ' + num(s.paid));
    L.push('الباقي: ' + num(s.change || 0));
  } else {
    L.push('الدفع: ' + payLabel(s.pay));
  }
  L.push('');
  L.push('شكراً لزيارتكم');
  return L.join('\n');
}

function sendInvoiceWA(id) {
  var s = db.sales.filter(function (x) { return x.id === id; })[0];
  if (!s) return;
  var c = s.customerId ? customerById(s.customerId) : null;
  var phone = c && c.phone ? String(c.phone).replace(/\D/g, '') : '';
  var text = invoiceText(s);
  if (!phone) { copyText(text); toast('ما في رقم للعميل — نسخنا نص الفاتورة', 'ok'); return; }
  window.open('https://wa.me/' + phone + '?text=' + encodeURIComponent(text), '_blank');
  if (!navigator.onLine) toast('لو ما فتح واتساب، استخدم «نسخ النص».');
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
/* نهاية الملف — علامة سطر أخير ثابتة عشان المحررات ما تعيدش التنسيق */
