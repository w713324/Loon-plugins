// 网易云签到
// 作者：w713324
// 版本日期: 2026-12-22 11:44:14
// 打开网易云音乐「云贝中心」自动保存登录参数，每天定时云贝签到 + VIP 签到，支持多账号。

const APP = '网易云';
const API = 'https://interface3.music.163.com/eapi/';
const BOX = 'zhu_netease_accounts';
const EAPI_KEY = 'e82ckenh8dichen8';
const UA = 'NeteaseMusic 9.6.41/7870 (iPhone; iOS 17.0; zh_CN)';

const box = {
  read() { try { const v = $persistentStore.read(BOX); return v ? JSON.parse(v) : []; } catch (e) { return []; } },
  write(v) { $persistentStore.write(JSON.stringify(v), BOX); }
};
const notify = (sub, body) => { console.log('[' + APP + '签到] ' + sub + (body ? '\n' + body : '')); $notification.post(APP + '签到', sub, body || ''); };
const log = s => console.log('[' + APP + '签到] ' + s);

function md5(input) {
  const S = [7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,
             5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,
             4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,
             6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
  const K = [];
  for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296);
  const bytes = unescape(encodeURIComponent(input));
  const words = [];
  for (let i = 0; i < bytes.length; i++) words[i >> 2] = (words[i >> 2] || 0) | (bytes.charCodeAt(i) << ((i % 4) * 8));
  const bitLen = bytes.length * 8;
  words[bitLen >> 5] = (words[bitLen >> 5] || 0) | (0x80 << (bitLen % 32));
  words[((bitLen + 64) >>> 9 << 4) + 14] = bitLen;
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  const rot = (x, n) => (x << n) | (x >>> (32 - n));
  for (let chunk = 0; chunk < words.length; chunk += 16) {
    let a = a0, b = b0, c = c0, d = d0;
    for (let i = 0; i < 64; i++) {
      let f, g;
      if (i < 16)      { f = (b & c) | (~b & d);          g = i; }
      else if (i < 32) { f = (d & b) | (~d & c);          g = (5 * i + 1) % 16; }
      else if (i < 48) { f = b ^ c ^ d;                   g = (3 * i + 5) % 16; }
      else             { f = c ^ (b | ~d);                g = (7 * i) % 16; }
      const tmp = d; d = c; c = b;
      b = (b + rot((a + f + K[i] + (words[chunk + g] || 0)) | 0, S[i])) | 0;
      a = tmp;
    }
    a0 = (a0 + a) | 0; b0 = (b0 + b) | 0; c0 = (c0 + c) | 0; d0 = (d0 + d) | 0;
  }
  return [a0, b0, c0, d0].map(n => {
    let hex = '';
    for (let i = 0; i < 4; i++) hex += ((n >> (i * 8)) & 0xff).toString(16).padStart(2, '0');
    return hex;
  }).join('');
}

// ---------- AES-128-ECB（eapi 请求体加密） ----------
function aesEcbHex(plain, keyStr) {
  const sbox = [];
  const gfMul = (a, b) => { let r = 0; while (b) { if (b & 1) r ^= a; a = ((a << 1) ^ (a & 0x80 ? 0x1b : 0)) & 0xff; b >>= 1; } return r; };
  const gfInv = x => { if (!x) return 0; let r = 1; for (let i = 0; i < 254; i++) r = gfMul(r, x); return r; };
  const rotl = (x, n) => ((x << n) | (x >>> (8 - n))) & 0xff;
  for (let i = 0; i < 256; i++) { const inv = gfInv(i); sbox[i] = (inv ^ rotl(inv, 1) ^ rotl(inv, 2) ^ rotl(inv, 3) ^ rotl(inv, 4) ^ 0x63) & 0xff; }
  const xtime = x => ((x << 1) ^ (x & 0x80 ? 0x1b : 0)) & 0xff;
  const mul = (a, b) => { let r = 0; while (b) { if (b & 1) r ^= a; a = xtime(a); b >>= 1; } return r; };
  const key = []; for (let i = 0; i < 16; i++) key.push(keyStr.charCodeAt(i) & 0xff);
  const w = key.slice(); let rcon = 1;
  for (let i = 16; i < 176; i += 4) {
    let t = w.slice(i - 4, i);
    if (i % 16 === 0) { t = [sbox[t[1]] ^ rcon, sbox[t[2]], sbox[t[3]], sbox[t[0]]]; rcon = xtime(rcon); }
    for (let j = 0; j < 4; j++) w.push(w[i - 16 + j] ^ t[j]);
  }
  const bytes = unescape(encodeURIComponent(plain)).split('').map(c => c.charCodeAt(0));
  const pad = 16 - (bytes.length % 16);
  for (let i = 0; i < pad; i++) bytes.push(pad);
  let out = '';
  for (let off = 0; off < bytes.length; off += 16) {
    const s = bytes.slice(off, off + 16);
    const addKey = r => { for (let i = 0; i < 16; i++) s[i] ^= w[r * 16 + i]; };
    addKey(0);
    for (let round = 1; round <= 10; round++) {
      for (let i = 0; i < 16; i++) s[i] = sbox[s[i]];
      const t = s.slice();
      for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) s[c * 4 + r] = t[((c + r) % 4) * 4 + r];
      if (round < 10) for (let c = 0; c < 4; c++) {
        const a = s.slice(c * 4, c * 4 + 4);
        s[c * 4] = mul(a[0], 2) ^ mul(a[1], 3) ^ a[2] ^ a[3];
        s[c * 4 + 1] = a[0] ^ mul(a[1], 2) ^ mul(a[2], 3) ^ a[3];
        s[c * 4 + 2] = a[0] ^ a[1] ^ mul(a[2], 2) ^ mul(a[3], 3);
        s[c * 4 + 3] = mul(a[0], 3) ^ a[1] ^ a[2] ^ mul(a[3], 2);
      }
      addKey(round);
    }
    out += s.map(b => b.toString(16).padStart(2, '0')).join('');
  }
  return out;
}

function api(token, path, data) {
  const text = JSON.stringify(data || {});
  const plain = path + '-36cd479b6b5-' + text + '-36cd479b6b5-' + md5('nobody' + path + 'use' + text + 'md5forencrypt');
  return new Promise(resolve => {
    $httpClient.post({
      url: API + path.replace(/^\/api\//, ''),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: 'MUSIC_U=' + token, 'User-Agent': UA },
      body: 'params=' + aesEcbHex(plain, EAPI_KEY)
    }, (err, resp, body) => {
      if (err) { log(path + ' 请求失败：' + err); return resolve(null); }
      try { resolve(JSON.parse(body)); } catch (e) { log(path + ' 响应不是 JSON：' + String(body).slice(0, 200)); resolve(null); }
    });
  });
}

async function capture() {
  const cookie = Object.keys($request.headers || {}).filter(k => k.toLowerCase() === 'cookie')
    .map(k => String($request.headers[k])).join('; ');
  const m = /(?:^|[;,\s])MUSIC_U=([^;,\s]+)/.exec(cookie);
  if (!m) { log('抓 CK 失败：Cookie 里没有 MUSIC_U'); return; }
  const token = m[1];
  const list = box.read();
  if (list.some(a => a.token === token)) { log('CK 未变化'); return; }
  const acc = await api(token, '/api/nuser/account/get');
  const uid = acc && acc.account && acc.account.id;
  const name = acc && acc.profile && acc.profile.nickname;
  if (!uid) { log('抓到的 CK 查不到账号，跳过'); return; }
  const i = list.findIndex(a => String(a.uid) === String(uid));
  if (i >= 0) list[i] = { uid: uid, name: name || '', token: token };
  else list.push({ uid: uid, name: name || '', token: token });
  box.write(list);
  notify('CK 获取成功', (i >= 0 ? '已更新' : '已添加') + '账号' + (name ? '：' + name : '') + '（共 ' + list.length + ' 个），每天 09:30 自动签到');
}

async function signOne(a) {
  const lines = [];
  const acc = await api(a.token, '/api/nuser/account/get');
  if (!acc || !acc.account || acc.code === 301) return { ok: false, lines: ['登录已失效，请重进「云贝中心」抓 CK'] };
  const r = await api(a.token, '/api/pointmall/user/sign');
  if (r && r.data && r.data.sign) lines.push('云贝签到：+' + r.data.yunbeiNum + ' 云贝');
  else if (r && r.data) lines.push('云贝签到：今日已签');
  else lines.push('云贝签到失败' + (r && r.message ? '：' + r.message : ''));
  const v = await api(a.token, '/api/vip-center-bff/task/sign');
  if (v && v.code === 200) lines.push('VIP 签到：完成');
  else lines.push('VIP 签到：' + ((v && v.message) || '未完成'));
  const home = await api(a.token, '/api/pointmall/point/home/core');
  if (home && home.data && home.data.yunbeiBalance !== undefined) lines.push('当前云贝：' + home.data.yunbeiBalance);
  return { ok: true, lines: lines };
}

async function run() {
  const list = box.read();
  if (!list.length) { notify('需要获取 CK', '打开网易云音乐「云贝中心」自动保存'); return; }
  const out = [];
  for (const a of list) {
    const r = await signOne(a);
    out.push((a.name ? a.name + '：' : '') + r.lines.join('；'));
  }
  notify('签到完成', out.join('\n'));
}

if (typeof $request !== 'undefined' && $request && $request.url && /yunbei\/task\/list\/all/.test($request.url)) {
  capture().catch(e => log('抓 CK 异常：' + e.message)).then(() => $done({}));
} else {
  run().catch(e => notify('签到异常', e.message)).then(() => $done({}));
}
