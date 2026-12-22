// 高德地图打车签到
// 作者：w713324
// 版本日期: 2026-12-22 11:44:14
// 打开高德地图 App → 打车 →「福利中心」自动保存登录参数，每天定时每日签到（里程）+ 成长值领取。

const APP = '高德地图';
const API = 'https://m5.amap.com/ws/';
const BOX_CK = 'zhu_amap_account';
const BOX_REPLAY = 'zhu_amap_replay';
const ACT_ID = '5DRBxfzndQq';
const PLAY_ID = '5DRBxfFiaXN';
const CHANNEL = 'amap';
const NODE = 'Amap';
const SALT = '@oEEln6dQJK7lRfGxQjlyGthZ4loXcRHR';
const RSA_N = BigInt('0xbef300cfa40f68ae05c916b6595e36c44d5a5d688955dba02eab8ebe577a254a29b2401a537ca10a2942dc680f9c679a1750167ba35683563ec811a74128e1f67820d4c9d7c9f4f00180b76e5baebcb3c8eb6ea415336bf330ee85dac5bfdb759ce2f6acd117b3f7d3825a0aa712722f9b142e33896b28ed3072f5f4dba89cd9');
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 amap/17.06.0.1365 AliApp(amap/17.06.0.1365) NetType/WiFi';

const notify = (sub, body) => { console.log('[' + APP + '签到] ' + sub + (body ? '\n' + body : '')); $notification.post(APP + '签到', sub, body || ''); };
const log = s => console.log('[' + APP + '签到] ' + s);
const parseJSON = s => { try { return JSON.parse(s); } catch (e) { return null; } };
const todayCN = () => { const d = new Date(Date.now() + 8 * 3600 * 1000).toISOString(); return d.slice(5, 7) + '月' + d.slice(8, 10) + '日'; };

function headerVal(name) {
  const h = $request.headers || {};
  return Object.keys(h).filter(k => k.toLowerCase() === name).map(k => h[k]).join('; ');
}

// 福利中心活动查询：请求头带 sessionid，响应里有 uid 和 adiu
function captureCookie() {
  let sessionid = headerVal('sessionid');
  if (!sessionid) {
    const m = headerVal('cookie').match(/(?:^|[;,\s])sessionid=([^;,\s]+)/);
    sessionid = m ? m[1] : '';
  }
  const body = parseJSON(typeof $response !== 'undefined' && $response ? $response.body : '');
  const c = (body && body.content) || {};
  if (!sessionid || !c.uid || !c.adiu) { log('抓 CK 跳过：sessionid/uid/adiu 没拿全'); return; }
  const ck = { sessionid: sessionid, adiu: String(c.adiu), userId: String(c.uid) };
  const old = parseJSON($persistentStore.read(BOX_CK));
  if (old && old.sessionid === ck.sessionid && old.userId === ck.userId) { log('CK 未变化'); return; }
  $persistentStore.write(JSON.stringify(ck), BOX_CK);
  notify('CK 获取成功', '每天 09:40 自动签到，可关掉自动抓取 CK');
}

// 里程余额/成长值接口请求自己构造不出来，存下 App 发过的那条，签到时原样重发
const REPLAYS = {
  card: /\/vip\/marketing-center\/member-card/,
  calendar: /\/user\/mileage\/signin\/calendar/,
  growth: /\/member\/growth-value\/auto\/receive/
};
const REPLAY_NAME = { card: '里程余额', calendar: '成长值签到', growth: '成长值签到' };
function captureReplay() {
  const name = Object.keys(REPLAYS).find(k => REPLAYS[k].test($request.url));
  if (!name) return;
  const headers = {};
  Object.keys($request.headers || {}).forEach(k => {
    if (!/^(content-length|host|connection|accept-encoding)$/i.test(k)) headers[k] = $request.headers[k];
  });
  const all = parseJSON($persistentStore.read(BOX_REPLAY)) || {};
  const first = !Object.keys(all).some(k => REPLAY_NAME[k] === REPLAY_NAME[name]);
  all[name] = { url: $request.url, method: $request.method || 'POST', headers: headers, body: $request.body || '', t: Date.now() };
  $persistentStore.write(JSON.stringify(all), BOX_REPLAY);
  if (first) notify('CK 获取成功', '已抓到' + REPLAY_NAME[name] + '，每天 09:40 自动签到');
  else log('已刷新' + REPLAY_NAME[name] + '请求');
}

function replay(r) {
  return new Promise(resolve => {
    const fn = r.method === 'GET' ? $httpClient.get : $httpClient.post;
    fn({ url: r.url, headers: r.headers, body: r.body }, (err, resp, data) => {
      if (err) { log('重发请求失败：' + err); return resolve(null); }
      const j = parseJSON(data);
      if (!j || String(j.code) !== '1') log('重发响应异常：' + String(data).slice(0, 300));
      resolve(j);
    });
  });
}

// 打车 H5 接口：随机 16 位 key，RSA 加密放 xck，参数与请求体用它 XXTEA 加密
function api(ck, path, extra) {
  const chars = 'ABCDEFGHJKMNPQRSTWXYZabcdefhijkmnprstwxyz2345678';
  let key = '';
  for (let i = 0; i < 16; i++) key += chars[Math.floor(Math.random() * chars.length)];
  const sign = md5Hex(CHANNEL + SALT).toUpperCase();
  const query = form({
    adiu: ck.adiu, node: NODE, env: 'prod', xck_channel: 'default',
    xck: encodeURIComponent(rsaEncrypt(key)),
    in: encodeURIComponent(xxtea(form({ channel: CHANNEL, sign: sign }), key))
  });
  const data = Object.assign({}, extra, {
    bizVersion: '080700', h5version: '8.87.10', platform: 'ios',
    tid: ck.adiu, eId: '', adiu: ck.adiu, diu: ck.adiu, imei: ck.adiu, idfa: ck.adiu,
    enterprise: '0', ts: Date.now(), uid: ck.userId, userId: ck.userId,
    channel: CHANNEL, dip: '20020', adCode: '', actID: ACT_ID, node: NODE, sign: sign
  });
  return new Promise(resolve => {
    $httpClient.post({
      url: API + path + '?' + query,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': UA,
        'sessionid': ck.sessionid,
        'Cookie': 'sessionid=' + ck.sessionid,
        'Origin': 'https://dache.amap.com',
        'Referer': 'https://dache.amap.com/'
      },
      body: 'in=' + encodeURIComponent(xxtea(form(data), key))
    }, (err, resp, res) => {
      if (err) { log(path + ' 请求失败：' + err); return resolve(null); }
      const j = parseJSON(res);
      if (!j) log(path + ' 响应不是 JSON：' + String(res).slice(0, 300));
      resolve(j || { message: 'HTTP ' + (resp && resp.status) + ' ' + String(res).slice(0, 100) });
    });
  });
}
const form = o => Object.keys(o).sort().map(k => k + '=' + o[k]).join('&');

async function run() {
  const ck = parseJSON($persistentStore.read(BOX_CK));
  if (!ck || !ck.sessionid) { notify('需要获取 CK', '打开高德地图 App → 打车 →「福利中心」自动保存'); return; }

  const show = await api(ck, 'car-place/show', { playTypes: 'dailySign', playIDs: PLAY_ID });
  if (!show) { notify('签到查询无响应', '稍后手动运行一次'); return; }
  if (String(show.code) !== '1') {
    if (String(show.code) === '14') notify('CK 已失效', '登录已失效，请打开高德地图 App → 打车 →「福利中心」重新抓取');
    else notify('签到查询失败', show.message || ('code=' + show.code));
    return;
  }
  const ds = show.data && show.data.playMap && show.data.playMap.dailySign;
  const today = ds && (ds.signList || []).find(x => x.date === todayCN());
  if (!ds || !today) {
    log('签到活动数据异常：' + JSON.stringify(show.data).slice(0, 500));
    notify('签到活动已换期', '没找到今天的签到，活动可能已换期，等更新');
    return;
  }

  const lines = [];
  let gain = 0, days = ds.continuousDays, signedNow = false;
  if (today.isSign === 1) lines.push('每日签到：今日已签');
  else {
    const r = await api(ck, 'alice/activity/daily_sign/do_sign', { playID: PLAY_ID, signTerm: ds.signTerm, signType: '1', signDay: today.day, div: '' });
    if (r && String(r.code) === '1' && r.data && r.data.signResult === 1) {
      gain = (r.data.award && r.data.award.amount) || 0;
      days = r.data.continuousDays || days;
      signedNow = true;
      lines.push('每日签到：+' + gain + ' 里程');
    } else {
      log('签到失败：' + JSON.stringify(r).slice(0, 300));
      const why = !r ? '无响应' : (r.message || ('code=' + r.code));
      if (r && String(r.code) === '14') notify('CK 已失效', '登录已失效，请打开高德地图 App → 打车 →「福利中心」重新抓取');
      else notify('签到失败', '每日签到：' + why);
      return;
    }
  }
  if (days) lines.push('连续签到：' + days + ' 天');

  const rp = parseJSON($persistentStore.read(BOX_REPLAY)) || {};
  if (rp.calendar || rp.growth) {
    const cal = rp.calendar ? await replay(rp.calendar) : null;
    const got = rp.growth ? await replay(rp.growth) : null;
    const cd = cal && String(cal.code) === '1' && cal.data;
    const gv = got && String(got.code) === '1' && got.data ? (got.data.growth_value || 0) : null;
    if (cd || gv !== null) {
      const bits = [];
      if (cd) bits.push(cd.today_signed ? '已签，连签 ' + cd.continuity_days + ' 天' : '今天还没签上');
      if (gv !== null) bits.push(gv ? '领取 +' + gv : '没有可领的');
      lines.push('成长值签到：' + bits.join(' · '));
    } else lines.push('成长值签到：请求已过期，打开 App 进「我的」重新抓取');
  } else lines.push('成长值签到：未抓取，打开 App 进「我的」即可');

  if (rp.card) {
    const card = await replay(rp.card);
    const d = card && String(card.code) === '1' && card.data;
    if (d) lines.push((d.memberTitle || '会员') + ' · 里程 ' + d.mileage);
    else lines.push('里程余额：请求已过期，进一次打车「福利中心」重新抓取');
  }

  notify(signedNow ? '签到成功' : '今日已签到', lines.join('\n'));
}

// ---- 纯 JS 加密：MD5 / XXTEA / RSA(PKCS#1 v1.5) / base64 ----
function utf8Bytes(s) {
  const out = [];
  const enc = unescape(encodeURIComponent(s));
  for (let i = 0; i < enc.length; i++) out.push(enc.charCodeAt(i));
  return out;
}
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function b64enc(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i], b = bytes[i + 1] || 0, c = bytes[i + 2] || 0;
    s += B64[a >> 2] + B64[((a & 3) << 4) | (b >> 4)] +
      (i + 1 < bytes.length ? B64[((b & 15) << 2) | (c >> 6)] : '=') +
      (i + 2 < bytes.length ? B64[c & 63] : '=');
  }
  return s;
}
function toWords(bytes) {
  const pad = 4 - (bytes.length % 4);
  const v = [];
  for (let i = 0; i < Math.floor(bytes.length / 4) + 1; i++)
    v[i] = ((pad << 24) | (pad << 16) | (pad << 8) | pad) >>> 0;
  for (let i = 0; i < bytes.length; i++) {
    v[i >> 2] = (v[i >> 2] & ~(255 << ((i & 3) << 3))) >>> 0;
    v[i >> 2] = (v[i >> 2] | (bytes[i] << ((i & 3) << 3))) >>> 0;
  }
  return v;
}
// 明文和密钥末尾各带一个 0 字节，与页面实现一致
function xxtea(text, key) {
  const v = toWords(utf8Bytes(text).concat(0));
  const kb = utf8Bytes(key).concat(0);
  while (kb.length < 16) kb.push(0);
  const k = toWords(kb);
  const n = v.length, D = 0x9e3779b9;
  let z = v[n - 1], sum = 0;
  for (let q = Math.floor(6 + 52 / n); q > 0; q--) {
    sum = (sum + D) >>> 0;
    const e = (sum >>> 2) & 3;
    for (let p = 0; p < n; p++) {
      const y = v[(p + 1) % n];
      const mx = ((((z >>> 5) ^ (y << 2)) + ((y >>> 3) ^ (z << 4))) ^ ((sum ^ y) + (k[(p & 3) ^ e] ^ z))) >>> 0;
      z = v[p] = (v[p] + mx) >>> 0;
    }
  }
  const out = [];
  for (let i = 0; i < n * 4; i++) out.push((v[i >> 2] >>> ((i & 3) << 3)) & 255);
  return b64enc(out);
}
function rsaEncrypt(msg) {
  const size = 128, m = utf8Bytes(msg);
  const block = [0x00, 0x02];
  for (let i = 0; i < size - 3 - m.length; i++) block.push(1 + Math.floor(Math.random() * 255));
  block.push(0x00);
  m.forEach(b => block.push(b));
  let x = 0n;
  block.forEach(b => { x = (x << 8n) | BigInt(b); });
  let r = 1n, base = x % RSA_N, e = 65537n;
  while (e > 0n) {
    if (e & 1n) r = (r * base) % RSA_N;
    e >>= 1n;
    base = (base * base) % RSA_N;
  }
  const hex = r.toString(16).padStart(size * 2, '0');
  const out = [];
  for (let i = 0; i < hex.length; i += 2) out.push(parseInt(hex.substr(i, 2), 16));
  return b64enc(out);
}
function md5Hex(str) {
  const S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
             5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
             4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
             6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
  const K = [];
  for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0;
  const rol = (n, c) => (n << c) | (n >>> (32 - c));
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  const m = utf8Bytes(str);
  const origLen = m.length;
  m.push(0x80);
  while (m.length % 64 !== 56) m.push(0);
  const bitLen = origLen * 8;
  for (let i = 0; i < 8; i++) m.push(Math.floor(bitLen / Math.pow(2, 8 * i)) & 0xff);
  for (let off = 0; off < m.length; off += 64) {
    const M = [];
    for (let i = 0; i < 16; i++)
      M[i] = m[off + i * 4] | (m[off + i * 4 + 1] << 8) | (m[off + i * 4 + 2] << 16) | (m[off + i * 4 + 3] << 24);
    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F, g;
      if (i < 16) { F = (B & C) | (~B & D); g = i; }
      else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
      else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * i) % 16; }
      F = (F + A + K[i] + M[g]) >>> 0;
      A = D; D = C; C = B;
      B = (B + rol(F, S[i])) >>> 0;
    }
    a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
  }
  const hexLE = n => { let h = ''; for (let i = 0; i < 4; i++) h += ((n >>> (i * 8)) & 255).toString(16).padStart(2, '0'); return h; };
  return hexLE(a0) + hexLE(b0) + hexLE(c0) + hexLE(d0);
}

if (typeof $response !== 'undefined' && $response && typeof $request !== 'undefined' && $request && /\/ws\/yuece\/openapi\/activity\/current\/query/.test($request.url || '')) {
  try { captureCookie(); } catch (e) { log('抓 CK 异常：' + e.message); }
  $done({});
} else if (typeof $request !== 'undefined' && $request && $request.url && /m5(-zb)?\.amap\.com\/ws\//.test($request.url)) {
  try { captureReplay(); } catch (e) { log('抓 CK 异常：' + e.message); }
  $done({});
} else {
  run().catch(e => notify('签到异常', e.message)).then(() => $done({}));
}
