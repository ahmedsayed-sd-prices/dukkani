/* app5.js — قناة الطلبات المباشرة (MQTT عبر WebSocket) + هوية المحل + ربط جهاز المحل
   يُحمّل بعد app4.js. كل الرسائل مشفّرة AES-GCM بمفتاح مشتق من shopKey. */

/* ================= هوية المحل ================= */
var SHOP_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function shopRandomCode(n) {
  var out = '', i;
  try {
    var b = new Uint8Array(n); crypto.getRandomValues(b);
    for (i = 0; i < n; i++) out += SHOP_ALPHABET.charAt(b[i] % SHOP_ALPHABET.length);
  } catch (e) {
    for (i = 0; i < n; i++) out += SHOP_ALPHABET.charAt(Math.floor(Math.random() * SHOP_ALPHABET.length));
  }
  return out;
}
function shopIdFromCode(code) { return 'dk' + sha256Hex('dukkani-id|' + String(code)).slice(0, 30); }
function shopKeyFromCode(code) { return sha256Hex('dukkani-key|' + String(code)); }
function shopIdentity() {
  var s = db.settings || {};
  if (!s.shopCode) return null;
  if (!s.shopId || !s.shopKey) {
    s.shopId = shopIdFromCode(s.shopCode);
    s.shopKey = shopKeyFromCode(s.shopCode);
    saveDB();
  }
  return { code: s.shopCode, id: s.shopId, key: s.shopKey };
}
function shopIsDevice() { return !!(db.settings && db.settings.shopDevice); }
function shopIsCustomerDevice() { return !!(db.settings && db.settings.customerShop && !db.settings.shopDevice); }
function deviceRegister() {
  if (db.settings.shopCode) {
    db.settings.shopDevice = db.settings.shopDevice || { at: Date.now(), token: shopRandomCode(16) };
    saveDB();
    mqStartShopChannel();
    return;
  }
  db.settings.shopCode = shopRandomCode(12);
  db.settings.shopId = shopIdFromCode(db.settings.shopCode);
  db.settings.shopKey = shopKeyFromCode(db.settings.shopCode);
  db.settings.shopDevice = { at: Date.now(), token: shopRandomCode(16) };
  saveDB();
  mqStartShopChannel();
}
function deviceRecover(code) {
  var c = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (c.length !== 12) { toast('كود الاستعادة 12 حرف', 'err'); return; }
  db.settings.shopCode = c;
  db.settings.shopId = shopIdFromCode(c);
  db.settings.shopKey = shopKeyFromCode(c);
  db.settings.shopDevice = { at: Date.now(), token: shopRandomCode(16) };
  delete db.settings.customerShop;
  saveDB();
  mqStartShopChannel();
  adminUnlocked = false;
  render();
  toast('الجهاز ده بقى جهاز المحل — اكتب كلمة السر', 'ok');
}
function catalogLink() {
  var id = shopIdentity();
  if (!id) return '';
  var base = location.origin + location.pathname;
  var pub = (db.settings && db.settings.shopPub) || '';
  if (pub) return base + '?s=' + encodeURIComponent(id.id) + '&p=' + encodeURIComponent(pub);
  return base + '?s=' + encodeURIComponent(id.id) + '&k=' + encodeURIComponent(id.key);
}
/* الزبون: يستقبل هوية المحل من الرابط */
function adoptShopFromUrl() {
  try {
    var q = new URLSearchParams(location.search || '');
    var s = q.get('s'), k = q.get('k') || '', p = q.get('p') || '';
    if (!s || (!k && !p)) return;
    if (db.settings.shopDevice) {
      /* جهاز لسه ما بدأش (ما فيش كلمة سر ولا أصناف) — لو فتح رابط محل يبقى زبون */
      var freshDev = !db.settings.adminPin && !(db.products || []).length && !(db.sales || []).length;
      if (!freshDev) return;
      db.settings.shopDevice = null;
      db.settings.shopCode = ''; db.settings.shopId = ''; db.settings.shopKey = '';
      db.settings.shopPub = ''; db.settings.shopPriv = '';
      db.settings.setupDone = false;
    }
    var cur = db.settings.customerShop;
    if (cur && cur.id === s && cur.key === k && (cur.pub || '') === p) return;
    db.settings.customerShop = { id: s, key: k, pub: p, legacy: (!p && !!k), at: Date.now() };
    saveDB();
  } catch (e) {}
}
function customerShop() { return (db.settings && db.settings.customerShop) || null; }

/* ================= تشفير AES-GCM ================= */
function mqBytesToB64(u8) { var s = '', i; for (i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s); }
function mqB64ToBytes(b64) { var s = atob(b64), u = new Uint8Array(s.length), i; for (i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
function mqCryptoOK() { return !!(window.crypto && window.crypto.subtle && window.TextEncoder); }
function mqKey(shopKey) {
  var enc = new TextEncoder();
  return crypto.subtle.importKey('raw', enc.encode(String(shopKey)), 'PBKDF2', false, ['deriveKey']).then(function (base) {
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: enc.encode('dukkani-mqtt-v1'), iterations: 1000, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  });
}
function mqEncrypt(shopKey, obj) {
  if (!mqCryptoOK()) return Promise.reject(new Error('nocrypto'));
  return mqKey(shopKey).then(function (k) {
    var iv = crypto.getRandomValues(new Uint8Array(12));
    return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, k, new TextEncoder().encode(JSON.stringify(obj)))
      .then(function (ct) { return 'DK2.' + mqBytesToB64(iv) + '.' + mqBytesToB64(new Uint8Array(ct)); });
  });
}
function mqDecrypt(shopKey, s) {
  if (!mqCryptoOK()) return Promise.resolve(null);
  var m = String(s || '').trim().match(/^DK2\.([A-Za-z0-9+/=]+)\.([A-Za-z0-9+/=]+)$/);
  if (!m) return Promise.resolve(null);
  return mqKey(shopKey).then(function (k) {
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv: mqB64ToBytes(m[1]) }, k, mqB64ToBytes(m[2]));
  }).then(function (pt) { return JSON.parse(new TextDecoder().decode(pt)); }).catch(function () { return null; });
}

/* ================= v52: DK3 — مفتاح عام للمحل (ECDH P-256 + HKDF) ================= */
var DK3_CURVE = { name: 'ECDH', namedCurve: 'P-256' };
function mqPairGen() {
  return crypto.subtle.generateKey(DK3_CURVE, true, ['deriveBits']).then(function (kp) {
    return Promise.all([
      crypto.subtle.exportKey('jwk', kp.privateKey),
      crypto.subtle.exportKey('raw', kp.publicKey)
    ]).then(function (a) {
      return { pub: mqBytesToB64(new Uint8Array(a[1])), priv: a[0] };
    });
  });
}
function mqAes3(privJwk, pubB64) {
  var enc = new TextEncoder();
  return Promise.all([
    crypto.subtle.importKey('jwk', privJwk, DK3_CURVE, false, ['deriveBits']),
    crypto.subtle.importKey('raw', mqB64ToBytes(pubB64), DK3_CURVE, true, [])
  ]).then(function (ks) {
    return crypto.subtle.deriveBits({ name: 'ECDH', public: ks[1] }, ks[0], 256);
  }).then(function (bits) {
    return crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
  }).then(function (base) {
    return crypto.subtle.deriveKey(
      { name: 'HKDF', hash: 'SHA-256', salt: enc.encode('dukkani-dk3-v1'), info: enc.encode('dukkani-channel-v1') },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  });
}
function mqSeal(privJwk, myPub, pubB64, obj) {
  return mqAes3(privJwk, pubB64).then(function (k) {
    var iv = crypto.getRandomValues(new Uint8Array(12));
    return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, k, new TextEncoder().encode(JSON.stringify(obj)))
      .then(function (ct) {
        return 'DK3.' + myPub + '.' + mqBytesToB64(iv) + '.' + mqBytesToB64(new Uint8Array(ct));
      });
  });
}
function mqSealTo(pubB64, obj) {
  return mqPairGen().then(function (mine) {
    return mqSeal(mine.priv, mine.pub, pubB64, obj).then(function (env) {
      return { env: env, priv: mine.priv, pub: mine.pub };
    });
  });
}
function mqOpen(privJwk, s) {
  if (!mqCryptoOK() || !privJwk) return Promise.resolve(null);
  var m = String(s || '').trim().match(/^DK3\.([A-Za-z0-9+/=]+)\.([A-Za-z0-9+/=]+)\.([A-Za-z0-9+/=]+)$/);
  if (!m) return Promise.resolve(null);
  return mqAes3(privJwk, m[1]).then(function (k) {
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv: mqB64ToBytes(m[2]) }, k, mqB64ToBytes(m[3]));
  }).then(function (pt) { return JSON.parse(new TextDecoder().decode(pt)); }).catch(function () { return null; });
}
function mqEphPubOf(s) {
  var m = String(s || '').trim().match(/^DK3\.([A-Za-z0-9+/=]+)\./);
  return m ? m[1] : '';
}
function shopPair() {
  var s = db.settings || {};
  if (s.shopPub && s.shopPriv) return Promise.resolve({ pub: s.shopPub, priv: s.shopPriv });
  return mqPairGen().then(function (p) {
    db.settings.shopPub = p.pub;
    db.settings.shopPriv = p.priv;
    saveDB();
    return { pub: p.pub, priv: p.priv };
  });
}
function catKey(pubB64) { return sha256Hex('dukkani-cat-v1|' + String(pubB64 || '')); }

/* ================= عميل MQTT صغير ================= */
var MQ_BROKER = 'wss://broker.hivemq.com:8884/mqtt';
var MQ_FALLBACK = 'wss://broker.emqx.io:8084/mqtt';
var mq = { ws: null, ready: false, cid: '', subs: {}, pid: 1, tries: 0, ping: 0, retry: 0, lastErr: '', url: MQ_BROKER, pending: {} };

function mqVarint(n) { var o = [], d; do { d = n % 128; n = Math.floor(n / 128); if (n > 0) d |= 128; o.push(d); } while (n > 0); return o; }
function mqUtf8(s) { var b = new TextEncoder().encode(String(s)), o = [b.length >> 8, b.length & 255], i; for (i = 0; i < b.length; i++) o.push(b[i]); return o; }
function mqPacket(type, flags, parts) {
  var body = [], i, j;
  for (i = 0; i < parts.length; i++) for (j = 0; j < parts[i].length; j++) body.push(parts[i][j]);
  return new Uint8Array([(type << 4) | flags].concat(mqVarint(body.length), body));
}
function mqConnectPacket(cid) { return mqPacket(1, 0, [mqUtf8('MQTT'), [4], [2, 0, 60], mqUtf8(cid)]); }
function mqSubPacket(pid, topic) { return mqPacket(8, 2, [[pid >> 8, pid & 255], mqUtf8(topic), [0]]); }
function mqPubPacket(topic, payload, retain, qos, pid) {
  var bytes = new TextEncoder().encode(String(payload)), arr = [], i;
  for (i = 0; i < bytes.length; i++) arr.push(bytes[i]);
  var parts = [mqUtf8(topic)];
  if (qos) parts.push([(pid >> 8) & 255, pid & 255]);
  parts.push(arr);
  return mqPacket(3, ((qos || 0) << 1) | (retain ? 1 : 0), parts);
}
function mqReadStr(u8, off) {
  var l = (u8[off] << 8) | u8[off + 1], s = '', i;
  for (i = 0; i < l; i++) s += String.fromCharCode(u8[off + 2 + i]);
  try { s = decodeURIComponent(escape(s)); } catch (e) {}
  return { s: s, next: off + 2 + l };
}
function mqState() {
  if (!mqCryptoOK()) return 'nocrypto';
  if (mq.ready) return 'on';
  if (mq.ws) return 'connecting';
  return 'off';
}
function mqStateText() {
  var st = mqState();
  return st === 'on' ? 'متصل' : (st === 'connecting' ? 'بيحاول يتصل' : (st === 'nocrypto' ? 'المتصفح ما بيدعمش التشفير' : 'مقفول'));
}
function mqConnect() {
  if (!mqCryptoOK()) return;
  if (mq.ws) return;
  var url = MQ_BROKER;
  mq.cid = 'dk' + shopRandomCode(14);
  try { mq.ws = new WebSocket(url, 'mqtt'); }
  catch (e) { mq.ws = null; mqScheduleReconnect(); return; }
  mq.ws.binaryType = 'arraybuffer';
  mq.ws.onopen = function () { try { mq.ws.send(mqConnectPacket(mq.cid)); } catch (e) {} };
  mq.ws.onmessage = function (ev) {
    var u8 = new Uint8Array(ev.data), i = 0;
    while (i < u8.length) {
      var type = u8[i] >> 4, flags = u8[i] & 15; i++;
      var mult = 1, len = 0, b;
      do { b = u8[i++]; len += (b & 127) * mult; mult *= 128; } while (b & 128);
      var body = u8.slice(i, i + len); i += len;
      if (type === 2) { mqOnConnack(); }
      else if (type === 3) { mqOnPublish(flags, body); }
      else if (type === 4) { mqOnPuback(body); }
    }
  };
  mq.ws.onclose = function () { mq.ws = null; mq.ready = false; mqStopPing(); mqScheduleReconnect(); };
  mq.ws.onerror = function () { mq.lastErr = 'net'; };
}
function mqOnConnack() {
  mq.ready = true; mq.tries = 0;
  mq.pending = {};
  (db.outbox || []).forEach(function (e) { delete e.pid; });
  mqStartPing();
  Object.keys(mq.subs).forEach(function (t) { mqSendSub(t); });
  mqFlushOutbox();
  mqRefreshUI();
}
function mqSendSub(topic) {
  if (!mq.ws || !mq.ready) return;
  mq.pid = (mq.pid + 1) % 65535;
  try { mq.ws.send(mqSubPacket(mq.pid, topic)); } catch (e) {}
}
function mqOnPublish(flags, body) {
  var t = mqReadStr(body, 0), payload = '';
  var raw = body.slice(t.next), i;
  for (i = 0; i < raw.length; i++) payload += String.fromCharCode(raw[i]);
  try { payload = decodeURIComponent(escape(payload)); } catch (e) {}
  var cb = mq.subs[t.s];
  if (!cb) {
    Object.keys(mq.subs).forEach(function (pat) {
      if (cb) return;
      var a = pat.split('/'), b = t.s.split('/');
      if (a.length !== b.length) return;
      var okAll = true;
      for (var i = 0; i < a.length; i++) { if (a[i] !== '+' && a[i] !== b[i]) { okAll = false; break; } }
      if (okAll) cb = mq.subs[pat];
    });
  }
  if (cb) { try { cb(payload, (flags & 1) === 1); } catch (e) {} }
}
function mqSubscribe(topic, cb) {
  mq.subs[topic] = cb;
  if (mq.ready) mqSendSub(topic);
  else mqConnect();
}
function mqStartPing() {
  mqStopPing();
  mq.ping = setInterval(function () {
    if (mq.ws && mq.ready) { try { mq.ws.send(new Uint8Array([0xC0, 0])); } catch (e) {} }
  }, 25000);
}
function mqStopPing() { if (mq.ping) { clearInterval(mq.ping); mq.ping = 0; } }
function mqScheduleReconnect() {
  if (mq.retry) return;
  mq.tries++;
  var wait = Math.min(30000, 2000 * mq.tries);
  mq.retry = setTimeout(function () { mq.retry = 0; mqConnect(); }, wait);
}
function mqPublish(topic, payload, retain) {
  if (mq.ready && mq.ws) {
    try { mq.ws.send(mqPubPacket(topic, payload, !!retain)); return true; } catch (e) {}
  }
  return false;
}
function mqRefreshUI() { try { render(); } catch (e) {} }

/* ================= طابور الإرسال (أوفلاين) ================= */
function outboxDrop(id) {
  db.outbox = (db.outbox || []).filter(function (e) { return e.id !== id; });
  saveDB();
}
function mqOnPuback(body) {
  var pid = (body[0] << 8) | body[1];
  var oid = mq.pending[pid];
  if (!oid) return;
  delete mq.pending[pid];
  outboxDrop(oid);
  try { mqRefreshUI(); } catch (e) {}
}
function mqPublishQ(topic, payload, retain, pid) {
  if (!(mq.ready && mq.ws)) return false;
  try { mq.ws.send(mqPubPacket(topic, payload, retain, 1, pid)); return true; } catch (e) { return false; }
}
function mqFlushOutbox() {
  if (!mq.ready || !mq.ws) return;
  (db.outbox || []).forEach(function (e) {
    if (e.pid && mq.pending[e.pid] === e.id) return;
    mq.pid = (mq.pid + 1) % 65535; if (!mq.pid) mq.pid = 1;
    var pid = mq.pid;
    mq.pending[pid] = e.id;
    e.pid = pid;
    if (!mqPublishQ(e.topic, e.payload, e.retain, pid)) { delete mq.pending[pid]; delete e.pid; }
  });
  saveDB();
}
function mqSendOrQueue(topic, payload, retain, tag) {
  db.outbox = db.outbox || [];
  db.outbox.push({ id: uid('ob'), topic: topic, payload: payload, retain: !!retain, ts: Date.now(), tag: tag || '' });
  saveDB();
  mqFlushOutbox();
  if (!mq.ready) mqConnect();
  return (db.outbox || []).length === 0;
}

/* ================= جهاز المحل: استقبال الطلبات ================= */
function mqOrdersBase() { var id = shopIdentity(); return id ? ('dukkani/' + id.id + '/orders') : ''; }
function mqRepliesBase() { var id = shopIdentity(); return id ? ('dukkani/' + id.id + '/replies') : ''; }
function mqCustomerRepliesBase() {
  var c = customerShop();
  return c ? ('dukkani/' + c.id + '/replies') : '';
}
function mqStartShopChannel() {
  var id = shopIdentity();
  if (!id || !mqCryptoOK()) return;
  mqConnect();
  shopPair().then(function (pair) {
    mqSubscribe(mqOrdersBase() + '/+', function (payload, retained) {
      mqOpen(pair.priv, payload).then(function (msg) {
        if (msg && msg.kind === 'order') { msg.ephPub = mqEphPubOf(payload); mqTakeOrder(msg, retained); return; }
        /* v53: DK2 وقف — بنعدّ الرسائل القديمة ونقول للمحل يبلّغ العميل */
        if (String(payload || '').indexOf('DK2.') === 0) {
          db.settings.legacyHits = { n: ((db.settings.legacyHits || {}).n || 0) + 1, at: Date.now() };
          saveDB();
          try { render(); } catch (e) {}
        }
      });
    });
    mqPublishCatalogIfChanged(true);
  });
}
function newOrderChime() {
  try {
    if (navigator.vibrate) { try { navigator.vibrate([90, 60, 90]); } catch (e0) {} }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    window.__ac = window.__ac || new AC();
    var ac = window.__ac;
    if (ac.state === 'suspended' && ac.resume) { try { ac.resume(); } catch (e1) {} }
    var t0 = ac.currentTime;
    [880, 1180].forEach(function (f, i) {
      var o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      var at = t0 + i * 0.16;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.16, at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.14);
      o.connect(g); g.connect(ac.destination);
      o.start(at); o.stop(at + 0.16);
    });
  } catch (e) {}
}
function mqTakeOrder(msg, retained) {
  db.requests = db.requests || [];
  window.__mqLog = window.__mqLog || [];
  window.__mqLog.push([String(msg.id || ''), retained ? 1 : 0, Date.now()]);
  if (db.requests.some(function (r) { return r.id === msg.id; })) return;
  /* شبكة أمان: نفس الطلب (وقت + إجمالي + اسم) ما يتسجلش مرتين */
  var mt = Number(msg.ts) || 0;
  if (db.requests.some(function (r) {
    return Math.abs((Number(r.ts) || 0) - mt) < 5000 && Math.round(Number(r.total) || 0) === Math.round(Number(msg.total) || 0) &&
      String(r.name || '') === String(msg.name || '');
  })) return;
  var req = {
    id: msg.id, ts: Number(msg.ts) || Date.now(), name: msg.name || 'عميل التطبيق',
    items: (msg.items || []).map(function (a) {
      return { id: a[0], name: a[1], unit: a[2], qty: Number(a[3]) || 1, sell: Number(a[4]) || 0, service: !!a[5] };
    }),
    total: Number(msg.total) || 0, status: 'new', reply: '', note: msg.note || '',
    via: 'mqtt', fromCustomer: msg.from || '', ephPub: msg.ephPub || ''
  };
  if (!req.items.length) return;
  db.requests.push(req);
  audit('mqtt-order', 'طلب مباشر من ' + req.name + ' · ' + money0(req.total));
  saveDB();
  toast('طلب جديد من ' + req.name + ' · ' + money0(req.total), 'ok');
  if (db.settings.orderSound !== false && !retained) { try { newOrderChime(); } catch (e) {} }
  try { render(); } catch (e) {}
}
function mqSendReply(r) {
  var id = shopIdentity();
  if (!id || !r) return;
  var body = { v: 1, kind: 'reply', id: r.id, reply: r.reply || '', status: r.status || 'new', at: Date.now() };
  if (!r.ephPub) {
    toast('الطلب ده من نسخة قديمة — العميل لازم يحدّث التطبيق عشان يستلم الرد', 'err');
    return;
  }
  mqSealTo(r.ephPub, body).then(function (s) {
    if (s && s.env) mqSendOrQueue('dukkani/' + id.id + '/replies3/' + r.id, s.env, true, 'reply');
  }).catch(function () {});
}

/* ================= تطبيق الزبون: إرسال الطلب ================= */
function mqCustomerSendOrder(req) {
  var c = customerShop();
  if (!c || !mqCryptoOK()) return Promise.resolve(false);
  var payload = {
    v: 1, kind: 'order', id: req.id, ts: req.ts, name: req.name, note: req.note || '',
    total: req.total, from: (db.settings && db.settings.guestName) || '',
    items: (req.items || []).map(function (i) {
      return [i.id, i.name, i.unit || '', Number(i.qty) || 1, Number(i.sell) || 0, i.service ? 1 : 0];
    })
  };
  var topic = 'dukkani/' + c.id + '/orders/' + req.id;
  if (!c.pub) return Promise.resolve(false);
  if (c.pub) {
    return mqSealTo(c.pub, payload).then(function (s) {
      if (!s || !s.env) return false;
      db.settings.orderKeys = db.settings.orderKeys || {};
      db.settings.orderKeys[req.id] = s.priv;
      var ks = Object.keys(db.settings.orderKeys);
      if (ks.length > 30) {
        ks.slice(0, ks.length - 30).forEach(function (k) { delete db.settings.orderKeys[k]; });
      }
      saveDB();
      return mqSendOrQueue(topic, s.env, true, 'order');
    }).catch(function () { return false; });
  }
  return mqEncrypt(c.key, payload).then(function (enc) {
    return mqSendOrQueue(topic, enc, true, 'order');
  }).catch(function () { return false; });
}
function applyCustomerReply(msg) {
  if (!msg || msg.kind !== 'reply') return;
  var hit = (db.requests || []).filter(function (r) { return r.id === msg.id; })[0];
  if (!hit) return;
  hit.reply = msg.reply || '';
  if (msg.status && msg.status !== 'new') hit.status = msg.status;
  saveDB();
  try { render(); } catch (e) {}
  toast('رد المحل على طلبك: ' + (msg.reply || 'اتحدّثت الحالة'), 'ok');
}
function mqStartCustomerChannel() {
  var c = customerShop();
  if (!c || !mqCryptoOK()) return;
  mqConnect();
  if (c.pub) {
    mqSubscribe(mqCatalogTopic(c.id) + '3', function (payload) {
      mqDecrypt(catKey(c.pub), payload).then(mqTakeCatalog);
    });
  }
  if (c.key) {
    mqSubscribe(mqCatalogTopic(c.id), function (payload) {
      mqDecrypt(c.key, payload).then(mqTakeCatalog);
    });
  }
  mqSubscribe('dukkani/' + c.id + '/replies3/+', function (payload) {
    var keys = Object.keys((db.settings && db.settings.orderKeys) || {});
    var tries = keys.slice(-12).reverse(), i = 0;
    (function next() {
      if (i >= tries.length) return;
      var k = tries[i++];
      mqOpen((db.settings.orderKeys || {})[k], payload).then(function (msg) {
        if (msg && msg.kind === 'reply') applyCustomerReply(msg);
        else next();
      });
    })();
  });
}
function mqBoot() {
  adoptShopFromUrl();
  if (!mqCryptoOK()) return;
  /* v56: مفيش محل بيتعمل لوحده. المحل بيتعمل مرة واحدة من جوه لوحة الإدارة. */
  if (customerShop() && !shopIsDevice()) mqStartCustomerChannel();
  else if (shopIsDevice()) mqStartShopChannel();
  setInterval(function () { mqFlushOutbox(); }, 20000);
}

/* ================= واجهة ================= */
function mqStatusRowHTML() {
  var st = mqState();
  var cls = st === 'on' ? 'ok' : (st === 'connecting' ? 'low' : 'out');
  return '<div class="list-row"><span class="thumb' + (st === 'on' ? '' : ' amber') + '">' + icon('wa') + '</span>' +
    '<span class="grow"><span class="t">قناة الطلبات المباشرة</span>' +
    '<span class="s">' + mqStateText() + ((db.outbox || []).length ? ' · ' + num(db.outbox.length) + ' في الطابور' : '') + '</span></span>' +
    '<span class="end"><span class="pill ' + cls + '">' + (st === 'on' ? 'شغالة' : 'مقفولة') + '</span></span></div>';
}
function mqIdentitySheet() {
  var id = shopIdentity();
  var h = sheetHead('هوية المحل والقناة');
  h += '<div class="sheet-body">';
  if (!id) {
    h += '<div class="card empty">' + icon('alert') + 'لسه ما فيش هوية للمحل.<br>اعملها مرة واحدة من هنا، وبعدها كود المحل ورابط الكتالوج بيشتغلوا.</div>';
    h += '<button class="btn btn-primary btn-block" data-act="shop-create">' + icon('plus') + 'أنشئ هوية المحل</button>';
  }
  else {
    h += '<div class="card list">' + mqStatusRowHTML() + '</div>';
    h += '<div class="field"><label>كود استعادة جهاز المحل (12 حرف)</label>' +
      '<div class="code-box" id="shop-code">' + esc(id.code) + '</div></div>';
    h += '<button class="btn btn-quiet btn-block" data-act="copy-shop-code">' + icon('copy') + 'نسخ الكود</button>';
    h += '<p class="muted" style="font-size:12px;text-align:center;line-height:1.7">' +
      'رابط الكتالوج بقى في واجهة الكتالوج نفسها — زر «شارك الكتالوج مع زبون». الزبون يفتحه مرة واحدة وبعدها طلباته توصل هنا على طول.<br>' +
      (db.settings.shopPub
        ? 'الرابط فيه المفتاح العام للمحل بس — الطلبات والردود مشفّرة بمفتاح المحل الخاص، فحد معاه الرابط ما يقدرش يقراها.'
        : 'الكود والرابط سرّ المحل — اللي معاه الرابط يقدر يقرا رسائل القناة.') +
      '<br>كود المحل (12 حرف) لسه بيشتغل مع الأجهزة القديمة، والنسخة الاحتياطية فيها مفتاح المحل — خليها في مكان آمن.</p>';
  }
  h += '<button class="btn btn-quiet btn-block" data-act="close-sheet">تم</button></div>';
  openSheet(h);
}
function mqDeviceBlockedSheet() {
  var h = sheetHead('الجهاز ده مش جهاز المحل');
  h += '<div class="sheet-body">' +
    '<div class="card empty">' + icon('alert') + 'الجهاز ده عليه كتالوج المحل بس. لوحة الإدارة بتفتح من جهاز المحل.</div>' +
    '<div class="field"><label for="i-recover">كود استعادة جهاز المحل (12 حرف)</label>' +
    '<input id="i-recover" dir="ltr" autocomplete="off" placeholder="ABCD-EFGH-JKLM"></div>' +
    '<button class="btn btn-primary btn-block" data-act="device-recover">استخدم الكود</button>' +
    '<button class="btn btn-quiet btn-block" data-act="close-sheet">رجوع للكتالوج</button></div>';
  openSheet(h);
}
function deviceRecoverFromSheet() {
  var v = (document.getElementById('i-recover') || {}).value || '';
  deviceRecover(v);
}
function copyShopCode() { var id = shopIdentity(); if (id) { copyText(id.code); toast('نسخنا كود المحل', 'ok'); } }
function copyCatalogLink() { var l = catalogLink(); if (l) { copyText(l); toast('نسخنا رابط الكتالوج', 'ok'); } }

/* ================= كتالوج المحل يوصل لجهاز الزبون ================= */
var mqCatHash = '';
function mqCatalogJSON() {
  return JSON.stringify((db.products || []).map(function (p) {
    return [p.id, p.name, p.unit || '', Number(p.sell) || 0, p.service ? 1 : 0, p.available === false ? 0 : 1];
  }));
}
function mqPublishCatalogIfChanged(force) {
  var id = shopIdentity();
  if (!id || !mq.ready) return;
  var json = mqCatalogJSON();
  var h = sha256Hex(json);
  if (!force && h === mqCatHash) return;
  mqCatHash = h;
  var items = JSON.parse(json);
  var body = { v: 1, kind: 'catalog', at: Date.now(), items: items, pub: (db.settings && db.settings.shopPub) || '',
    nm: (db.shop && db.shop.name) || '', ph: (db.shop && db.shop.phone) || '' };
  mqEncrypt(id.key, body).then(function (enc) {
    if (enc) mqPublish('dukkani/' + id.id + '/catalog', enc, true);
  }).catch(function () {});
  var pub = (db.settings && db.settings.shopPub) || '';
  if (pub) {
    mqEncrypt(catKey(pub), body).then(function (enc) {
      if (enc) mqPublish('dukkani/' + id.id + '/catalog3', enc, true);
    }).catch(function () {});
  }
}
function mqTakeCatalog(msg) {
  if (!msg || msg.kind !== 'catalog' || !msg.items) return;
  /* v53: انتقال تلقائي — الكتالوج القديم بيجيب المفتاح العام للمحل */
  try {
    var cs = customerShop();
    if (cs && !cs.pub && msg.pub && String(msg.pub).length > 40) {
      cs.pub = String(msg.pub);
      saveDB();
      if (typeof mqStartCustomerChannel === 'function') mqStartCustomerChannel();
      try { render(); } catch (e) {}
      toast('اتحدّثت القناة لمفتاح المحل الجديد', 'ok');
    }
  } catch (e) {}
  var cur = mqCatalogJSON(), next = JSON.stringify(msg.items);
  if (cur === next) return;
  db.products = msg.items.map(function (a) {
    return { id: a[0], name: a[1], unit: a[2], sell: Number(a[3]) || 0, buy: 0, qty: 0, min: 0,
      service: !!a[4], available: a[5] !== 0, remote: true };
  });
  db.settings.remoteCatalogAt = Date.now();
  /* v57: اسم المحل ورقمه بيوصلوا مع الكتالوج — الهيدر بيكتب اسم المحل الحقيقي مش «دكاني» */
  try {
    var csN = customerShop();
    if (csN) {
      if (msg.nm && String(msg.nm).trim()) csN.name = String(msg.nm).trim().slice(0, 60);
      if (msg.ph && String(msg.ph).trim()) csN.phone = String(msg.ph).trim().slice(0, 24);
    }
  } catch (eN) {}
  saveDB();
  try { render(); } catch (e) {}
}
function mqCatalogTopic(id) { return 'dukkani/' + id + '/catalog'; }

/* ================= تشغيل ================= */

/* ---------------- v55: المصروفات ---------------- */

function expenseSheet(id) {
  if (!needPermission('price', id ? 'تعديل مصروف' : 'تسجيل مصروف')) return;
  var ex = id ? (db.expenses || []).filter(function (x) { return x.id === id; })[0] : null;
  var h = sheetHead(ex ? 'تعديل المصروف' : 'مصروف جديد');
  h += '<div class="sheet-body">';
  h += '<div class="field" id="f-exname"><label for="i-exname">المصروف على إيه؟</label>' +
    '<input id="i-exname" value="' + esc(ex ? ex.name : '') + '" placeholder="مثال: إيجار، كهرباء، نقل" autocomplete="off">' +
    '<span class="err">اكتب اسم المصروف</span></div>';
  h += '<div class="field" id="f-examt"><label for="i-examt">المبلغ</label>' +
    '<input id="i-examt" type="number" inputmode="decimal" min="0" step="any" value="' + esc(ex ? ex.amount : '') + '" placeholder="0">' +
    '<span class="err">مبلغ غير صحيح</span></div>';
  h += '<div class="field"><label for="i-exnote">ملاحظة (اختياري)</label>' +
    '<input id="i-exnote" value="' + esc(ex ? ex.note : '') + '" placeholder="دفعتها لمين أو ليه" autocomplete="off"></div>';
  h += '<div class="sheet-actions"><button class="btn btn-primary btn-block" data-act="save-expense" data-id="' + (id || '') + '">' + icon('check') + 'حفظ المصروف</button></div>';
  h += '</div>';
  openSheet(h);
}

function saveExpense(id) {
  if (!needPermission('price', id ? 'تعديل مصروف' : 'تسجيل مصروف')) return;
  var nameEl = document.getElementById('i-exname');
  var amtEl = document.getElementById('i-examt');
  var noteEl = document.getElementById('i-exnote');
  var name = nameEl ? nameEl.value.trim() : '';
  var amt = parseNum(amtEl ? amtEl.value : '');
  var note = noteEl ? noteEl.value.trim() : '';
  var ok = true;
  var f1 = document.getElementById('f-exname'), f2 = document.getElementById('f-examt');
  if (!name) { f1.classList.add('invalid'); ok = false; } else f1.classList.remove('invalid');
  if (isNaN(amt) || amt <= 0) { f2.classList.add('invalid'); ok = false; } else f2.classList.remove('invalid');
  if (!ok) return;
  if (id) {
    var ex = (db.expenses || []).filter(function (x) { return x.id === id; })[0];
    if (ex) { ex.name = name; ex.amount = amt; ex.note = note; }
  } else {
    db.expenses.push({ id: uid('ex'), ts: Date.now(), name: name, amount: amt, note: note, userId: currentUser().id || '' });
  }
  saveDB();
  __c.day = null;
  closeSheet(); render();
  toast('تم تسجيل المصروف ' + money0(amt), 'ok');
}

function delExpense(id) {
  if (!needPermission('price', 'حذف مصروف')) return;
  var ex = (db.expenses || []).filter(function (x) { return x.id === id; })[0];
  if (!ex) return;
  confirmSheet('حذف المصروف',
    'هتشيل «' + esc(ex.name) + '» بمبلغ ' + money0(ex.amount) + '؟',
    'احذف المصروف', function () {
      db.expenses = (db.expenses || []).filter(function (x) { return x.id !== id; });
      saveDB(); __c.day = null; render(); expensesSheet();
      toast('اتحذف المصروف', 'ok');
    });
}

function expensesSheet() {
  var list = (db.expenses || []).slice().sort(function (a, b) { return b.ts - a.ts; });
  var today = list.filter(function (x) { return x.ts >= todayStart(); });
  var sumToday = today.reduce(function (t, x) { return t + (Number(x.amount) || 0); }, 0);
  var h = sheetHead('سجل المصروفات');
  h += '<div class="sheet-body">';
  h += '<div class="rep-grid">' +
    '<div class="rep-tile"><span>مصروفات اليوم</span><b class="red">' + money0(sumToday) + '</b></div>' +
    '<div class="rep-tile"><span>عدد الحركات</span><b>' + num(today.length) + '</b></div></div>';
  h += '<button class="btn btn-primary btn-block" data-act="expense">' + icon('plus') + 'مصروف جديد</button>';
  if (!list.length) {
    h += '<div class="card empty" style="margin-top:10px">' + icon('cash') + 'ما في مصروفات مسجّلة.<br>سجّل الإيجار والكهرباء والنقل عشان تعرف صافي ربحك.</div>';
  } else {
    h += '<div class="card list" style="margin-top:10px">';
    list.slice(0, 60).forEach(function (x) {
      h += '<div class="list-row"><span class="grow"><span class="t">' + esc(x.name) + '</span>' +
        '<span class="s">' + arDateShort(x.ts) + ' · ' + arTime(x.ts) + (x.note ? ' · ' + esc(x.note) : '') + '</span></span>' +
        '<span class="end"><span class="amt" style="color:var(--red)">' + money0(x.amount) + '</span></span>' +
        '<button class="exp-del" data-act="del-expense" data-id="' + x.id + '" aria-label="حذف">' + icon('trash') + '</button></div>';
    });
    h += '</div>';
  }
  h += '<button class="btn btn-quiet btn-block" data-act="export-expenses">' + icon('download') + 'تصدير المصروفات CSV</button>';
  h += '<button class="btn btn-ghost btn-block" data-act="close-sheet">إغلاق</button>';
  h += '</div>';
  openSheet(h);
}

function exportExpensesCSV() {
  var list = (db.expenses || []).slice().sort(function (a, b) { return a.ts - b.ts; });
  if (!list.length) { toast('ما في مصروفات للتصدير', 'err'); return; }
  var rows = [['التاريخ', 'الوقت', 'المصروف', 'المبلغ', 'ملاحظة']];
  list.forEach(function (x) {
    rows.push([arDateShort(x.ts), arTime(x.ts), x.name, x.amount, x.note || '']);
  });
  var csv = '\ufeff' + rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n');
  try {
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    saveBlobAs(blob, 'dukkani-expenses-' + dayKey(Date.now()) + '.csv');
  } catch (e) {
    copyText(csv);
    toast('ما قدرنا ننزّل الملف — نسخنا البيانات', 'err');
    return;
  }
  toast('تم تصدير ' + list.length + ' مصروف', 'ok');
}

/* ---------------- v55: ملصقات الباركود ---------------- */

function labelsSheet() {
  var withBc = (db.products || []).filter(function (p) { return !p.service && p.barcode; });
  var h = sheetHead('ملصقات الباركود');
  h += '<div class="sheet-body">';
  if (!withBc.length) {
    h += '<div class="card empty">' + icon('box') + 'ما في صنف عليه باركود.<br>افتح الصنف واكتب باركوده الأول.</div>';
  } else {
    h += '<p class="muted" style="font-size:13.5px;line-height:1.7">ملصق لكل صنف فيه باركود — ' +
      num(withBc.length) + ' صنف. الملصق فيه اسم الصنف والسعر والباركود.</p>';
    h += '<button class="btn btn-primary btn-block" data-act="print-labels">' + icon('print') + 'اختار حجم الورق واطبع</button>';
    if (typeof loadLib === 'function') loadLib('barcode.js', function () {});
  }
  h += '<button class="btn btn-ghost btn-block" data-act="close-sheet">إغلاق</button></div>';
  openSheet(h);
}

function labelsHTML(size) {
  var list = (db.products || []).filter(function (p) { return !p.service && p.barcode; });
  var h = '<div class="doc ' + docClass(size) + '">';
  h += '<div class="d-head"><div class="d-shop">' + esc(db.shop.name || 'دكاني') + '</div>' +
    '<div class="d-sub">ملصقات باركود · ' + num(list.length) + ' صنف</div></div><hr>';
  h += '<div class="lbl-grid">';
  list.forEach(function (p) {
    h += '<div class="lbl">' +
      '<div class="lbl-name">' + esc(p.name) + '</div>' +
      '<div class="lbl-price">' + num(p.sell) + ' ' + CURRENCY + '</div>' +
      '<svg class="lbl-bc" data-code="' + esc(p.barcode) + '"></svg>' +
      '<div class="lbl-code" dir="ltr">' + esc(p.barcode) + '</div></div>';
  });
  h += '</div></div>';
  return h;
}

/* ---------------- v55: نواقص المخزون ---------------- */

function shortagesText() {
  var list = lowStock();
  var lines = [];
  lines.push(db.shop.name || 'دكاني');
  lines.push('نواقص المخزون — ' + arDateShort(Date.now()));
  lines.push('');
  list.forEach(function (p) {
    var st = stockState(p);
    lines.push('• ' + p.name + ' — ' + (st === 'out' ? 'خلصان' : 'باقي ' + num(p.qty) + ' ' + p.unit) +
      ' (الحد الأدنى ' + num(p.min) + ')');
  });
  lines.push('');
  lines.push('محتاج توريد للكميات دي.');
  return lines.join('\n');
}

function shortagesWA() {
  var text = shortagesText();
  if (!lowStock().length) { toast('ما في نواقص', 'ok'); return; }
  var url = 'https://wa.me/?text=' + encodeURIComponent(text);
  try { window.open(url, '_blank'); } catch (e) { copyText(text); toast('نسخنا القائمة — الصقها في واتساب', 'ok'); }
}

function shortagesSheet() {
  var list = lowStock();
  var h = sheetHead('نواقص المخزون');
  h += '<div class="sheet-body">';
  if (!list.length) {
    h += '<div class="card empty">' + icon('check') + 'ما في نواقص.<br>كل الأصناف فوق الحد الأدنى.</div>';
  } else {
    h += '<p class="muted" style="font-size:13px;line-height:1.7">' + num(list.length) + ' صنف محتاج توريد، الأشد نقصاً الأول.</p>';
    h += '<div class="card list">';
    list.forEach(function (p) {
      var st = stockState(p);
      h += '<div class="list-row"><span class="grow"><span class="t">' + esc(p.name) + '</span>' +
        '<span class="s">' + (st === 'out' ? 'خلصان' : 'باقي ' + num(p.qty) + ' ' + esc(p.unit)) +
        ' · الحد ' + num(p.min) + '</span></span>' +
        '<span class="end"><span class="pill ' + (st === 'out' ? 'out' : 'low') + '">' + num(p.qty) + '</span></span></div>';
    });
    h += '</div>';
    h += '<button class="btn btn-primary btn-block" data-act="shortages-wa">' + icon('wa') + 'ابعت القائمة للمورد على واتساب</button>';
    h += '<button class="btn btn-quiet btn-block" data-act="shortages-copy">' + icon('copy') + 'انسخ القائمة</button>';
  }
  h += '<button class="btn btn-ghost btn-block" data-act="close-sheet">إغلاق</button></div>';
  openSheet(h);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', function () { setTimeout(mqBoot, 900); });
} else {
  setTimeout(mqBoot, 900);
}
/* نهاية الملف — علامة سطر أخير ثابتة عشان المحررات ما تعيدش التنسيق */
