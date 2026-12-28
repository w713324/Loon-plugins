// WeTalk签到
// 作者：w713324
// 版本日期: 2026-12-28 11:11:47
// 打开「我的」页自动保存登录参数，每天定时签到并领取视频奖励，支持多账号。

const APP = 'WeTalk';
const API_BASE = 'https://api.wetalkapp.com/app/';
const SIGN_KEY = '0fOiukQq7jXZV2GRi9LGlO';
const BOX_ACCOUNTS = 'zhu_wetalk_accounts';
const BOX_INVITE = 'zhu_wetalk_invite_code';
const VIDEO_TIMES = 5;
const VIDEO_PAUSE_MS = 10000;

// ---------- MD5（签名用） ----------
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

// ---------- 存储 ----------
const box = {
  read(key, fallback) {
    try { const v = $persistentStore.read(key); return v ? JSON.parse(v) : fallback; }
    catch (e) { return fallback; }
  },
  write(key, value) { $persistentStore.write(JSON.stringify(value), key); }
};
const loadAccounts = () => box.read(BOX_ACCOUNTS, {});
const saveAccounts = accounts => box.write(BOX_ACCOUNTS, accounts);
const pause = ms => new Promise(r => setTimeout(r, ms));
const notify = (subtitle, body) => { console.log('[' + APP + '签到] ' + subtitle + (body ? '\n' + body : '')); $notification.post(APP + '签到', subtitle, body || ''); };

// ---------- 参数与签名 ----------
function parseQuery(text) {
  const out = {};
  String(text || '').split('&').forEach(pair => {
    const eq = pair.indexOf('=');
    if (eq > 0) out[pair.slice(0, eq)] = pair.slice(eq + 1);
  });
  return out;
}
const decode = v => { try { return decodeURIComponent(String(v || '')); } catch (e) { return String(v || ''); } };

function utcStamp() {
  const d = new Date(), p = n => String(n).padStart(2, '0');
  return d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate()) +
         ' ' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) + ':' + p(d.getUTCSeconds());
}

// 用抓到的原始参数重签：去掉旧 sign/signDate，补新时间戳后按 key 排序签名
function buildQuery(account, extra) {
  const params = {};
  Object.keys(account.params).forEach(k => {
    if (k !== 'sign' && k !== 'signDate') params[k] = decode(account.params[k]);
  });
  Object.assign(params, extra || {});
  params.signDate = utcStamp();
  const plain = Object.keys(params).sort().map(k => k + '=' + params[k]).join('&');
  params.sign = md5(plain + SIGN_KEY);
  return Object.keys(params).map(k => encodeURIComponent(k) + '=' + encodeURIComponent(params[k])).join('&');
}

function buildHeaders(account) {
  const skip = ['host', 'content-length', 'cookie', ':authority', ':method', ':path', ':scheme'];
  const headers = { Host: 'api.wetalkapp.com', Accept: 'application/json' };
  Object.keys(account.headers || {}).forEach(k => {
    if (skip.indexOf(k.toLowerCase()) < 0) headers[k] = account.headers[k];
  });
  if (!headers['User-Agent'] && !headers['user-agent']) headers['User-Agent'] = account.ua || APP;
  return headers;
}

// ---------- 接口调用 ----------
function callApi(account, api, extra) {
  const options = { url: API_BASE + api + '?' + buildQuery(account, extra), headers: buildHeaders(account) };
  if (account.route) options.node = account.route;
  return new Promise((resolve, reject) => {
    $httpClient.get(options, (err, resp, body) => {
      if (err) return reject(new Error(String(err)));
      let json;
      try { json = JSON.parse(body || '{}'); }
      catch (e) { return reject(new Error('HTTP ' + resp.status + '，返回不是 JSON')); }
      if (resp.status !== 200) return reject(new Error('HTTP ' + resp.status));
      if (json.retcode !== undefined && json.retcode !== 0) {
        const e = new Error(json.retmsg || ('retcode ' + json.retcode));
        e.retcode = json.retcode;
        return reject(e);
      }
      resolve(json.result !== undefined ? json.result : json);
    });
  });
}

const canWork = info => !!(info && (info.isallowcheckin || info.isallowvideobonus !== false));

// 查余额并选出口：记住的出口、直连、默认各试一次，哪个允许做任务用哪个
async function probeBalance(id, account, accounts) {
  const routes = [];
  [(typeof $argument !== 'undefined' && $argument && typeof $argument.exit_policy === 'string' && $argument.exit_policy.trim()) || undefined, account.route, 'DIRECT', undefined].forEach(r => { if (routes.indexOf(r) < 0) routes.push(r); });
  let fallback = null, fallbackRoute, lastError = null;
  for (const route of routes) {
    account.route = route;
    try {
      const info = await callApi(account, 'queryBalanceAndBonus');
      if (canWork(info)) {
        accounts[id].route = route; saveAccounts(accounts);
        return info;
      }
      if (!fallback) { fallback = info; fallbackRoute = route; }
    } catch (e) {
      lastError = e;
      if (e.retcode !== 100008 && route !== 'DIRECT') continue; // 出口被拒才值得换，别的错误也继续试直连
    }
  }
  if (fallback) {
    account.route = fallbackRoute;
    accounts[id].route = fallbackRoute; saveAccounts(accounts);
    return fallback;
  }
  throw lastError || new Error('查余额失败');
}

const amountOf = (result, fallback) =>
  result && result.bonus !== undefined ? result.bonus :
  result && result.checkinbonus !== undefined ? result.checkinbonus :
  result && result.videobonus !== undefined ? result.videobonus : fallback;

// ---------- 单账号执行 ----------
async function runAccount(id, account, accounts) {
  const lines = [];
  const before = await probeBalance(id, account, accounts);
  lines.push('出口：' + (account.route === 'DIRECT' ? '直连' : account.route || '默认') + '，余额 ' + before.balance + ' Coins');

  if (before.isallowcheckin) {
    try {
      const r = await callApi(account, 'checkIn');
      lines.push('签到成功，+' + amountOf(r, before.checkinbonus) + ' Coins');
    } catch (e) { lines.push('签到失败：' + e.message); }
  } else {
    lines.push('签到：' + (before.notallowcheckinreason || '今天已经签过了'));
  }

  let got = 0, earned = 0;
  if (before.isallowvideobonus === false) {
    // 服务端说不让领也强制试一次，把原话带回来
    try {
      const r = await callApi(account, 'videoBonus');
      got = 1; earned = Number(amountOf(r, before.videobonus)) || 0;
      lines.push('视频奖励：强制尝试成功，+' + earned + ' Coins');
    } catch (e) {
      lines.push('视频奖励：' + (before.notallowvideobonusreason || '当前不可领取') + '（强制尝试：' + e.message + '）');
    }
  } else {
    for (let i = 1; i <= VIDEO_TIMES; i++) {
      try {
        const r = await callApi(account, 'videoBonus');
        const n = Number(amountOf(r, before.videobonus)) || 0;
        got++; earned += n;
        lines.push('视频 ' + i + '/' + VIDEO_TIMES + '：+' + n + ' Coins');
      } catch (e) {
        lines.push('视频 ' + i + '/' + VIDEO_TIMES + ' 失败：' + e.message);
        break;
      }
      if (i < VIDEO_TIMES) await pause(VIDEO_PAUSE_MS);
    }
  }
  if (got) lines.push('视频合计：' + got + ' 次，+' + earned.toFixed(4) + ' Coins');

  const invite = box.read(BOX_INVITE, '');
  if (before.canSetInviter && invite) {
    try { await callApi(account, 'setInviter', { inviteCode: invite }); lines.push('邀请码已回填'); }
    catch (e) { lines.push('邀请码回填失败：' + e.message); }
  }

  try {
    const after = await callApi(account, 'queryBalanceAndBonus');
    const diff = Number(after.balance) - Number(before.balance);
    lines.push('最新余额 ' + after.balance + ' Coins（' + (diff >= 0 ? '+' : '') + diff.toFixed(4) + '）');
  } catch (e) { /* 查不到最新余额不影响结果 */ }

  return (account.name || id) + '\n' + lines.join('\n');
}

async function runAll() {
  const accounts = loadAccounts();
  const ids = Object.keys(accounts);
  if (!ids.length) { notify('还没抓到 CK', '打开 App「我的」页，等余额加载出来再试'); return; }
  const reports = [];
  for (let i = 0; i < ids.length; i++) {
    try { reports.push(await runAccount(ids[i], accounts[ids[i]], accounts)); }
    catch (e) {
      const reason = e.retcode !== undefined
        ? '请求失败（retcode ' + e.retcode + '）：' + e.message + '\n冷启动 App 进「我的」页更新 CK 后再试'
        : '网络请求失败：' + e.message + '（检查 Loon 运行状态与出口策略，非 CK 失效）';
      reports.push((accounts[ids[i]].name || ids[i]) + '\n' + reason);
    }
    if (i + 1 < ids.length) await pause(3000);
  }
  notify('完成（' + ids.length + ' 个账号）', reports.join('\n——————\n'));
}

// ---------- 抓 CK / 邀请码 ----------
function captureFromRequest() {
  const url = String($request.url || '');
  const params = url.indexOf('?') >= 0 ? parseQuery(url.split('?')[1].split('#')[0]) : parseQuery($request.body);
  if (!params.callpin || !params.uniquedeviceid) throw new Error('请求里缺账号参数');
  const headers = {}; let ua = '';
  Object.keys($request.headers || {}).forEach(k => {
    headers[k] = $request.headers[k];
    if (k.toLowerCase() === 'user-agent') ua = $request.headers[k];
  });
  const id = md5(params.callpin + '|' + params.uniquedeviceid).slice(0, 12);
  const accounts = loadAccounts();
  const isNew = !accounts[id];
  const old = accounts[id] || {};
  accounts[id] = {
    params, headers, ua,
    name: decode(params.email) || old.name || id,
    route: old.route,
    savedAt: Date.now()
  };
  saveAccounts(accounts);
  if (isNew) notify('CK 已保存', accounts[id].name + '\n共 ' + Object.keys(accounts).length + ' 个账号');
  else console.log('[' + APP + '签到] CK 已静默更新：' + accounts[id].name);
}

function captureInviteCode() {
  const json = JSON.parse($response.body || '{}');
  const code = json && json.result && json.result.inviteCode;
  if (code && box.read(BOX_INVITE, '') !== code) {
    box.write(BOX_INVITE, code);
    notify('邀请码已保存', '能绑邀请人的账号会在任务里自动回填');
  }
}

// ---------- 入口 ----------
if (typeof $response !== 'undefined' && $response) {
  try { captureInviteCode(); } catch (e) { console.log('[' + APP + '] 邀请码解析失败：' + e.message); }
  $done({});
} else if (typeof $request !== 'undefined' && $request) {
  try { captureFromRequest(); } catch (e) { notify('CK 保存失败', e.message); }
  $done({});
} else {
  runAll().catch(e => notify('任务异常', e.message)).then(() => $done(), () => $done());
}
