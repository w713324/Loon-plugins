// 特来电签到
// 作者：w713324
// 版本日期: 2026-12-24 17:48:00
// 特来电小程序每日签到：先在小程序「我的 → 签到」选奖品并开始打卡，
// 再进签到页一次自动保存登录态；每天定时签当前进行中的打卡挑战，凭证自动刷新。

const NAME = '特来电签到';
const AUTH_KEY = 'zhu_teld_auth';
const API = 'https://sgi.teld.cc/api/invoke';
const REFRESH_APIS = ['https://sgi.teld.cc/api/invoke', 'https://sgi.teld.cn/api/invoke'];
const ORIGIN = 'https://c2.teld.cc';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.81 NetType/WIFI Language/zh_CN miniProgram/wx8d32c1a71ecd965d';
// 接口固定参数
const SALT = 'rWoT8TDpIhHTqNG8mPtM1CDU7FCdqg3puZhVbo51JBg';
const AES_KEY = '7fb498553e3c462988c3b9573692bd5f';
const AES_IV = '98d71fe589499967';
const RSA_N = BigInt('0xC2D84A72668932EBE5CC2BADB5DE288E59AD587775C1E45F33F6CC9DAB376C793AFF12050C0648D5C3016F685B9F4FA2460A59B6B07793808B4E68A883CA2830FD7895C66F68F64A829DB99DEDE978EC2E04711184A872C1F43956B1B72CFA803C1D677BAE386209368B3F3ED7A8CB06BEC64B0D0369EE62A49E6B417FC55959');
const RSA_E = 65537n;

const store = {
  read() { try { return JSON.parse($persistentStore.read(AUTH_KEY) || '{}') || {}; } catch (e) { return {}; } },
  write(v) { $persistentStore.write(JSON.stringify(v), AUTH_KEY); }
};
const log = (s) => console.log('[' + NAME + '] ' + s);
const notify = (sub, body) => { log(sub + (body ? '\n' + body : '')); $notification.post(NAME, sub, body || ''); };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const pad = (n) => String(n).padStart(2, '0');

// ---------- 字节/编码 ----------
function utf8Bytes(str) {
  const s = unescape(encodeURIComponent(String(str)));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff;
  return out;
}
function bytesUtf8(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  try { return decodeURIComponent(escape(s)); } catch (e) { return s; }
}
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function b64encode(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i], b = i + 1 < bytes.length ? bytes[i + 1] : 0, c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += B64[a >> 2] + B64[((a & 3) << 4) | (b >> 4)] +
      (i + 1 < bytes.length ? B64[((b & 15) << 2) | (c >> 6)] : '=') +
      (i + 2 < bytes.length ? B64[c & 63] : '=');
  }
  return out;
}
function b64decode(text) {
  let s = String(text || '').replace(/-/g, '+').replace(/_/g, '/').replace(/[^A-Za-z0-9+/=]/g, '');
  while (s.length % 4) s += '=';
  const out = [];
  for (let i = 0; i < s.length; i += 4) {
    const a = B64.indexOf(s[i]), b = B64.indexOf(s[i + 1]);
    const c = s[i + 2] === '=' ? -1 : B64.indexOf(s[i + 2]);
    const d = s[i + 3] === '=' ? -1 : B64.indexOf(s[i + 3]);
    if (a < 0 || b < 0) continue;
    out.push(((a << 2) | (b >> 4)) & 255);
    if (c >= 0) out.push(((b << 4) | (c >> 2)) & 255);
    if (c >= 0 && d >= 0) out.push(((c << 6) | d) & 255);
  }
  return new Uint8Array(out);
}
const hexOf = (bytes) => Array.from(bytes, b => pad(b.toString(16))).join('');

// ---------- SHA-256 ----------
function sha256hex(input) {
  const K = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
  const msg = utf8Bytes(input);
  const total = ((msg.length + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(total);
  buf.set(msg);
  buf[msg.length] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(total - 4, (msg.length * 8) >>> 0);
  dv.setUint32(total - 8, Math.floor(msg.length / 0x20000000));
  let H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
  const rr = (x, n) => ((x >>> n) | (x << (32 - n))) >>> 0;
  const w = new Uint32Array(64);
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rr(w[i - 15], 7) ^ rr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rr(w[i - 2], 17) ^ rr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
      const t2 = ((rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H = H.map((v, i) => (v + [a, b, c, d, e, f, g, h][i]) >>> 0);
  }
  const out = new Uint8Array(32);
  const ov = new DataView(out.buffer);
  H.forEach((v, i) => ov.setUint32(i * 4, v));
  return hexOf(out);
}

// ---------- AES-CBC（128/256） ----------
function gfMul(a, b) {
  let p = 0;
  for (let i = 0; i < 8; i++) {
    if (b & 1) p ^= a;
    a = ((a << 1) & 0xff) ^ (a & 0x80 ? 0x1b : 0);
    b >>= 1;
  }
  return p;
}
const SBOX = (() => {
  const s = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    let inv = 0;
    if (i) { let r = 1, a = i, e = 254; while (e) { if (e & 1) r = gfMul(r, a); a = gfMul(a, a); e >>= 1; } inv = r; }
    s[i] = (inv ^ ((inv << 1) | (inv >> 7)) ^ ((inv << 2) | (inv >> 6)) ^ ((inv << 3) | (inv >> 5)) ^ ((inv << 4) | (inv >> 4)) ^ 0x63) & 0xff;
  }
  return s;
})();
const RSBOX = (() => { const s = new Uint8Array(256); SBOX.forEach((v, i) => s[v] = i); return s; })();
function aesRoundKeys(keyBytes) {
  const nk = keyBytes.length / 4, nr = nk + 6;
  const w = new Uint32Array(4 * (nr + 1));
  for (let i = 0; i < nk; i++) w[i] = (keyBytes[4 * i] << 24) | (keyBytes[4 * i + 1] << 16) | (keyBytes[4 * i + 2] << 8) | keyBytes[4 * i + 3];
  let rcon = 1;
  for (let i = nk; i < w.length; i++) {
    let t = w[i - 1];
    if (i % nk === 0) {
      t = ((SBOX[(t >>> 16) & 255] << 24) | (SBOX[(t >>> 8) & 255] << 16) | (SBOX[t & 255] << 8) | SBOX[t >>> 24]) ^ (rcon << 24);
      rcon = gfMul(rcon, 2);
    } else if (nk > 6 && i % nk === 4) {
      t = (SBOX[t >>> 24] << 24) | (SBOX[(t >>> 16) & 255] << 16) | (SBOX[(t >>> 8) & 255] << 8) | SBOX[t & 255];
    }
    w[i] = (w[i - nk] ^ t) >>> 0;
  }
  return { w, nr };
}
function aesBlock(block, rk, decrypt) {
  const s = Uint8Array.from(block);
  const addKey = (r) => { for (let c = 0; c < 4; c++) { const v = rk.w[4 * r + c]; s[4 * c] ^= v >>> 24; s[4 * c + 1] ^= (v >>> 16) & 255; s[4 * c + 2] ^= (v >>> 8) & 255; s[4 * c + 3] ^= v & 255; } };
  const shift = (inv) => {
    const t = Uint8Array.from(s);
    for (let r = 1; r < 4; r++) for (let c = 0; c < 4; c++) s[4 * c + r] = t[4 * ((inv ? c - r + 4 : c + r) % 4) + r];
  };
  const mix = (inv) => {
    for (let c = 0; c < 4; c++) {
      const a = [s[4 * c], s[4 * c + 1], s[4 * c + 2], s[4 * c + 3]];
      const m = inv ? [[14,11,13,9],[9,14,11,13],[13,9,14,11],[11,13,9,14]] : [[2,3,1,1],[1,2,3,1],[1,1,2,3],[3,1,1,2]];
      for (let r = 0; r < 4; r++) s[4 * c + r] = gfMul(a[0], m[r][0]) ^ gfMul(a[1], m[r][1]) ^ gfMul(a[2], m[r][2]) ^ gfMul(a[3], m[r][3]);
    }
  };
  if (!decrypt) {
    addKey(0);
    for (let r = 1; r <= rk.nr; r++) {
      for (let i = 0; i < 16; i++) s[i] = SBOX[s[i]];
      shift(false);
      if (r < rk.nr) mix(false);
      addKey(r);
    }
  } else {
    addKey(rk.nr);
    for (let r = rk.nr - 1; r >= 0; r--) {
      shift(true);
      for (let i = 0; i < 16; i++) s[i] = RSBOX[s[i]];
      addKey(r);
      if (r > 0) mix(true);
    }
  }
  return s;
}
function aesEncText(text, key, iv) {
  const rk = aesRoundKeys(utf8Bytes(key));
  const plain = utf8Bytes(text);
  const padLen = 16 - (plain.length % 16);
  const data = new Uint8Array(plain.length + padLen);
  data.set(plain); data.fill(padLen, plain.length);
  const out = new Uint8Array(data.length);
  let prev = utf8Bytes(iv);
  for (let off = 0; off < data.length; off += 16) {
    const blk = new Uint8Array(16);
    for (let i = 0; i < 16; i++) blk[i] = data[off + i] ^ prev[i];
    prev = aesBlock(blk, rk, false);
    out.set(prev, off);
  }
  return b64encode(out);
}
function aesDecText(b64, key, iv) {
  const rk = aesRoundKeys(utf8Bytes(key));
  const cipher = b64decode(b64);
  const out = new Uint8Array(cipher.length);
  let prev = utf8Bytes(iv);
  for (let off = 0; off < cipher.length; off += 16) {
    const blk = cipher.subarray(off, off + 16);
    const dec = aesBlock(blk, rk, true);
    for (let i = 0; i < 16; i++) out[off + i] = dec[i] ^ prev[i];
    prev = blk;
  }
  const p = out.length ? out[out.length - 1] : 0;
  return bytesUtf8(out.subarray(0, out.length - (p >= 1 && p <= 16 ? p : 0)));
}

// ---------- RSA PKCS#1 v1.5 ----------
function rsaEncryptHex(text) {
  const msg = utf8Bytes(text);
  const em = new Uint8Array(128);
  em[1] = 2;
  const ps = 125 - msg.length;
  for (let i = 0; i < ps; i++) { let r = 0; while (!r) r = Math.floor(Math.random() * 256); em[2 + i] = r; }
  em.set(msg, 3 + ps);
  let base = BigInt('0x' + hexOf(em)), exp = RSA_E, result = 1n;
  base %= RSA_N;
  while (exp > 0n) {
    if (exp & 1n) result = (result * base) % RSA_N;
    base = (base * base) % RSA_N;
    exp >>= 1n;
  }
  return result.toString(16).padStart(256, '0');
}

// ---------- 登录态 ----------
function jwtPayload(token) {
  try { return JSON.parse(bytesUtf8(b64decode(String(token || '').split('.')[1] || ''))) || {}; }
  catch (e) { return {}; }
}
const tokenExp = (t) => Number(jwtPayload(t).exp || 0);
function clientIdOf(auth) {
  return String(jwtPayload(auth.teldb).client_id || jwtPayload(auth.telda).client_id || '');
}
function headerOf(headers, name) {
  const k = Object.keys(headers || {}).find(x => x.toLowerCase() === name);
  return k ? String(headers[k] || '') : '';
}
function capture() {
  const cookie = headerOf($request.headers, 'cookie');
  if (!cookie) return;
  const map = {};
  cookie.split(/;\s*/).forEach(pair => {
    const i = pair.indexOf('=');
    if (i > 0) map[pair.slice(0, i).trim()] = pair.slice(i + 1).trim();
  });
  if (!map.telda && !map.teldb) return;
  const auth = store.read();
  let changed = false;
  if (map.telda && map.telda !== auth.telda && tokenExp(map.telda) >= (auth.teldaExp || 0)) {
    auth.telda = map.telda; auth.teldaExp = tokenExp(map.telda); changed = true;
  }
  ['teldb', 'teldc', 'teldz'].forEach(k => {
    if (map[k] && map[k] !== auth[k]) { auth[k] = map[k]; changed = true; }
  });
  const cityMatch = String($request.url || '').match(/[?&]cityCode=(\d{2,6})/i) ||
    String($request.body || '').match(/CityCode\\?"?\s*:\s*\\?"?(\d{2,6})/i) ||
    cookie.match(/ta_cityCode=(\d{2,6})/i);
  if (cityMatch && cityMatch[1] !== auth.cityCode) { auth.cityCode = cityMatch[1]; changed = true; }
  if (!changed) return;
  const first = !auth.ckNotified && !!auth.telda && !!auth.teldb;
  if (first) auth.ckNotified = true;
  store.write(auth);
  log('CK 已保存' + (first ? '（首次）' : ''));
  if (first) notify('CK 获取成功', '登录态已保存\n请确认已在小程序选好打卡奖品，之后每天 08:45 自动签到并刷新凭证');
}

// ---------- 接口调用 ----------
function postForm(url, body) {
  return new Promise((resolve, reject) => {
    $httpClient.post({
      url, body,
      headers: {
        'Accept': 'application/json, text/plain, */*',
        'Content-Type': 'application/x-www-form-urlencoded',
        'Origin': ORIGIN, 'Referer': ORIGIN + '/', 'User-Agent': UA
      }
    }, (err, resp, data) => {
      if (err) return reject(new Error(String(err).slice(0, 80)));
      if (!resp || resp.status < 200 || resp.status >= 300) return reject(new Error('HTTP ' + (resp && resp.status)));
      try { resolve(JSON.parse(data || '{}')); }
      catch (e) { reject(new Error('返回内容无法解析')); }
    });
  });
}
async function callApi(auth, base, sid, fields, rpc) {
  const clientId = clientIdOf(auth);
  const wts = String(Math.floor(Date.now() / 1000));
  const wver = rsaEncryptHex(wts);
  const token = String(auth.telda || '');
  const sign = [sha256hex(token), sha256hex(clientId), sha256hex(wver), sha256hex(wts), '2'].join('_');
  const pairs = fields.map(([k, v]) => [k, String(v)]);
  pairs.push(
    ['X-Token', token], ['WTS', wts], ['WVER', wver],
    ['WSDI', String(auth.teldz || '')], ['WRS', 'WEB'], ['WCOI', ''], ['WCOL', ''],
    ['Sign', sign],
    ['Teld-RequestID', clientId + '_' + Date.now() + '_WRF'],
    ['Teld-RpcID', '0.' + rpc]
  );
  const obj = {};
  pairs.forEach(([k, v]) => obj[k] = v);
  const sig = sha256hex(token + SALT + 'SID=' + sid + JSON.stringify(obj));
  const body = pairs.map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&') +
    '&t=' + encodeURIComponent(sig);
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    try { return await postForm(base + '?SID=' + encodeURIComponent(sid), body); }
    catch (e) { lastErr = e; if (!attempt) await sleep(1200); }
  }
  throw lastErr;
}
const isAuthError = (t) => /BIZ-User-0043|TTP-SG-2003|token|登录|登陆|过期|失效|未授权|unauth/i.test(String(t || ''));

async function refresh(auth) {
  if (!auth.teldb) throw new Error('缺少刷新凭证，请重新打开特来电签到页');
  const uts = String(Math.floor(Date.now() / 1000));
  const uver = aesEncText(uts, AES_KEY, AES_IV).slice(0, 16);
  const param = JSON.stringify({
    DeviceType: 'WEB', ReqSource: 100,
    RefreshToken: String(auth.teldb).split('.').reverse().join('.'),
    ClientIP: String(auth.teldz || '')
  });
  const rt = JSON.stringify({
    Data: aesEncText(param, uts + '000000', uver),
    UTS: uts, UVER: uver,
    UUID: String(Date.now()) + String(Math.floor(Math.random() * 1e10)).padStart(10, '0')
  });
  let json = null, lastMsg = '';
  for (const base of REFRESH_APIS) {
    try { json = await callApi(auth, base, 'UserAPI-WEBUI-SRefreshToken', [['refreshToken', rt]], '2'); }
    catch (e) { lastMsg = e.message; continue; }
    if (String(json.state) === '1' && json.data) break;
    lastMsg = json.errmsg || json.errcode || json.ErrorInfo || lastMsg;
  }
  if (!json || String(json.state) !== '1' || !json.data) throw new Error(lastMsg || '凭证刷新失败');
  const outer = JSON.parse(aesDecText(String(json.data), AES_KEY, AES_IV));
  const real = JSON.parse(aesDecText(String(outer.Data), String(outer.UTS) + '000000', String(outer.UVER)));
  if (!real.AccessToken) throw new Error('刷新结果缺少令牌');
  auth.telda = String(real.AccessToken);
  auth.teldaExp = tokenExp(auth.telda);
  if (real.RefreshToken) auth.teldb = String(real.RefreshToken);
  auth.teldc = '0';
  store.write(auth);
  log('CK 已刷新');
}

async function activityList(auth) {
  if (!auth.cityCode) return null;
  try {
    const json = await callApi(auth, API, 'ProSrv-GetCheckInActivityList',
      [['request', JSON.stringify({ CityCode: String(auth.cityCode) })]], '1');
    if (String(json.state) !== '1' || !Array.isArray(json.data)) return null;
    return json.data.filter(a => a && a.ActivityId);
  } catch (e) { return null; }
}
const rewardName = (info) => {
  const r = info && info.RewardInfo;
  return r ? String(r.RewardName || r.RewardDesc || r.RewardRemark || r.RewardStandard || '').trim() : '';
};

async function run() {
  const auth = store.read();
  if (!auth.telda || !auth.teldb) {
    notify('尚未获取 CK', '请打开特来电小程序 → 我的 → 签到，进入签到页一次后自动获取');
    return;
  }
  if (!clientIdOf(auth)) throw new Error('登录凭证格式异常，请重新打开签到页');
  let authRetried = false;
  const ensureToken = async (force) => {
    const exp = auth.teldaExp || tokenExp(auth.telda);
    if (force || !exp || exp * 1000 < Date.now() + 60000) await refresh(auth);
  };
  const pro = async (sid, params) => {
    let json = await callApi(auth, API, sid, [['request', JSON.stringify(params || {})]], '1');
    if (String(json.state) !== '1' && !authRetried && isAuthError(json.errcode || json.errmsg || json.ErrorInfo)) {
      authRetried = true;
      await ensureToken(true);
      json = await callApi(auth, API, sid, [['request', JSON.stringify(params || {})]], '1');
    }
    return json;
  };
  await ensureToken(false);
  const now = new Date(Date.now() + 8 * 3600 * 1000);
  const ym = now.getUTCFullYear() * 100 + now.getUTCMonth() + 1;
  const today = now.getUTCFullYear() + '-' + pad(now.getUTCMonth() + 1) + '-' + pad(now.getUTCDate());
  const json = await pro('ProSrv-GetCheckInStatus', { YearMonth: ym });
  const noChallenge = String(json.state) !== '1' && String(json.errcode) === '12904';
  if (String(json.state) !== '1' && !noChallenge) {
    throw new Error(json.errmsg || json.errcode || json.ErrorInfo || '签到状态查询失败');
  }
  const info = json.data || {};
  if (noChallenge || !info.ChallengeID) {
    const acts = await activityList(auth);
    const options = (acts || []).slice(0, 6).map((a, i) =>
      (i + 1) + '.' + (a.RewardName || a.ActivityName || '活动') + (a.TargetDays ? '(' + a.TargetDays + '天)' : '')).join(' ');
    notify('请先在小程序选择打卡奖品',
      '特来电 →「我的」→「签到」→ 选一个奖品并点开始打卡，之后每天自动签这一个' + (options ? '\n可选：' + options : ''));
    return;
  }
  let name = rewardName(info) || String(info.ActivityName || '');
  if (!name) {
    const acts = await activityList(auth);
    const hit = (acts || []).find(a => String(a.ActivityId) === String(info.ActivityID || ''));
    if (hit) name = String(hit.RewardName || hit.ActivityName || '');
  }
  const progress = '连续签到 ' + (Number(info.ContinuousDays) || 0) + ' 天' +
    (info.TargetDays ? ' / 目标 ' + info.TargetDays + ' 天' : '');
  const calendar = Array.isArray(info.CheckInCalendar) ? info.CheckInCalendar : [];
  const todayRec = calendar.find(x => String(x.Date || '').slice(0, 10) === today);
  const signed = todayRec ? !!todayRec.IsSuccess : info.CompleteDailyTask === 2;
  if (signed) {
    notify('今日已签到', progress + (name ? '\n奖品：' + name : ''));
    return;
  }
  const result = await pro('ProSrv-CompleteCheckInTask', {});
  if (String(result.state) !== '1') {
    if (/已签到|已打卡|已完成/.test(String(result.errmsg || ''))) {
      notify('今日已签到', String(result.errmsg));
      return;
    }
    throw new Error(result.errmsg || result.errcode || '签到失败');
  }
  const r = result.data || {};
  if (!r.IsCheckInSuccess) throw new Error('签到未成功');
  const reward = rewardName(r) || name;
  notify('签到成功',
    '连续签到 ' + (r.ContinuousDays || 0) + ' 天 · 累计 ' + (r.TotalDays || 0) + ' 天' +
    (reward ? '\n奖品：' + reward : ''));
}

if (typeof $request !== 'undefined' && $request) {
  try { capture(); } catch (e) { log('CK 保存失败：' + e.message); }
  $done({});
} else {
  run().catch(e => {
    const msg = String((e && e.message) || e);
    if (/缺少刷新凭证|登录凭证格式异常/.test(msg) || isAuthError(msg)) {
      notify('CK 已失效', '请打开特来电小程序 → 我的 → 签到，重新进入签到页一次');
    } else {
      notify('签到失败', msg.slice(0, 120));
    }
  }).then(() => $done({}), () => $done({}));
}
