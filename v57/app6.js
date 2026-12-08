/* app6.js — إضافات الإدارة والحالة (v51/v53): مواعيد العمل، الأكثر طلباً، أرشفة الطلبات،
   صوت الطلبات، شارة الطلبات الجديدة، تحذير النقص، وإعادة الطلب.
   يُحمّل بعد app5.js. ما فيهوش أي طلب شبكة. */

/* ================= v51 ================= */
/* 1) نص الواجهة حسب القناة الفعلية */
function orderViaState() {
  if (typeof customerShop !== 'function') return 'wa';
  var c = customerShop();
  if (!c) return 'wa';
  if (!c.pub) return 'wa'; /* v53: رابط قديم ما انتقلش — بنرجع لواتساب بدل طابور ميت */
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
  var mine = { 'hours-sheet': 1, 'hours-toggle': 1, 'hours-save': 1, 'hours-closed': 1, 'req-archive': 1, 'sound-toggle': 1, 'g-again-one': 1, 'setup-done': 1, 'g-share-cat': 1, 'g-cat': 1, 'g-use-code': 1, 'g-code-again': 1 };
  if (!mine[act]) return;
  e.preventDefault(); e.stopPropagation();
  if (act === 'hours-sheet') hoursSheet();
  else if (act === 'hours-toggle') hoursToggle();
  else if (act === 'hours-save') hoursSave();
  else if (act === 'hours-closed') hoursClosedToggle();
  else if (act === 'req-archive') archiveOldRequests();
  else if (act === 'setup-done') setupDone();
  else if (act === 'g-cat') { guestCat = el.dataset.val || ''; render(); }
  else if (act === 'g-use-code') useShopCode();
  else if (act === 'g-code-again') { db.settings.customerShop = null; saveDB(); render(); }
  else if (act === 'g-share-cat') {
    var link = (typeof catalogLink === 'function') ? catalogLink() : '';
    if (!link) { toast('القناة لسه بتتظبط — جرّب بعد لحظة', 'err'); return; }
    var nm = (db.shop && db.shop.name) || 'المحل';
    var txt = 'كتالوج ' + nm + ' — اختار أصنافك وابعت طلبك:\n' + link;
    if (navigator.share) {
      navigator.share({ title: nm, text: txt, url: link }).catch(function () {
        copyText(link); toast('نسخنا رابط الكتالوج', 'ok');
      });
    } else { copyText(link); toast('نسخنا رابط الكتالوج — ابعته لزبونك', 'ok'); }
  }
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
