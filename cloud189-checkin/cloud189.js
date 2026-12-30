// 天翼云盘签到
// 作者：w713324
// 版本日期: 2026-12-30 10:34:05
// CK 过期快修复：打开 App 时从日常请求/登录响应顺手保存 sessionKey、accessToken、refreshToken；
// 签到先走无签名 portal 接口（sessionKey），失效用 refreshToken 续期换新 sessionKey 再签，
// 最后才用旧版保存的完整签到请求重放兜底。手动签到一次仍可保存重放请求。

const NAME = '天翼云盘签到';
const REPLAY_KEY = 'zhu_cloud189_sign_req';
const AUTH_KEY = 'zhu_cloud189_auth';
const DEFAULT_CLIENT_ID = '8025431004';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

const store = {
  read(k) { try { return JSON.parse($persistentStore.read(k) || '{}') || {}; } catch (e) { return {}; } },
  write(k, v) { $persistentStore.write(JSON.stringify(v), k); }
};
const log = (s) => console.log('[' + NAME + '] ' + s);
const notify = (sub, body) => { log(sub + (body ? '\n' + body : '')); $notification.post(NAME, sub, body || ''); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function pick(text, field) {
  if (!text) return '';
  const s = String(text);
  const patterns = [
    new RegExp('[?&]' + field + '=([^&\\s"\']+)', 'i'),
    new RegExp('"' + field + '"\\s*:\\s*"([^"]+)"', 'i'),
    new RegExp('"' + field + '"\\s*:\\s*([A-Za-z0-9._-]+)', 'i'),
    new RegExp('<' + field + '>([^<]+)</' + field + '>', 'i'),
    new RegExp(field + '=([^&;\\s"\']+)', 'i')
  ];
  for (const re of patterns) {
    const m = s.match(re);
    if (m && m[1]) {
      let v = m[1].trim();
      try { v = decodeURIComponent(v); } catch (e) {}
      if (v && v !== 'null' && v !== 'undefined') return v;
    }
  }
  return '';
}

function extractAuth(text) {
  return {
    sessionKey: pick(text, 'sessionKey'),
    accessToken: pick(text, 'accessToken'),
    refreshToken: pick(text, 'refreshToken'),
    clientId: pick(text, 'clientId') || pick(text, 'appId')
  };
}

function mergeAuth(found, source) {
  const clean = {};
  for (const k of ['sessionKey', 'accessToken', 'refreshToken', 'clientId']) {
    if (found[k]) clean[k] = found[k];
  }
  if (!Object.keys(clean).length) return;
  const old = store.read(AUTH_KEY);
  let changed = false;
  for (const k of Object.keys(clean)) {
    if (old[k] !== clean[k]) { old[k] = clean[k]; changed = true; }
  }
  if (!changed) return;
  old.savedAt = Date.now();
  const first = !old.notifiedAt && (old.sessionKey || old.refreshToken);
  if (first) old.notifiedAt = Date.now();
  store.write(AUTH_KEY, old);
  log('登录态已更新（' + source + '）：' + Object.keys(clean).join(','));
  if (first) notify('CK 已自动获取', '打开 App 即可自动续期，每天 09:05 自动签到');
}

function captureRequest() {
  const url = String($request.url || '');
  const headers = $request.headers || {};
  let headerText = '';
  for (const k of Object.keys(headers)) headerText += k + '=' + headers[k] + '&';
  mergeAuth(extractAuth(url + '&' + headerText + '&' + String($request.body || '')), '请求');
  if (/\/mkt\/userSign\.action/i.test(url) && /api\.cloud\.189\.cn/i.test(url)) {
    const keep = {};
    for (const k of Object.keys(headers)) {
      if (/^(host|content-length|connection)$/i.test(k)) continue;
      keep[k] = headers[k];
    }
    const old = store.read(REPLAY_KEY);
    store.write(REPLAY_KEY, { url, headers: keep, savedAt: Date.now() });
    log(old.url ? '签到重放请求已更新' : '签到重放请求已保存');
  }
}

function captureResponse() {
  const body = typeof $response !== 'undefined' && $response ? String($response.body || '') : '';
  if (body) mergeAuth(extractAuth(body), '响应');
}

function http(method, url, headers, body) {
  return new Promise((resolve) => {
    const opts = { url, headers: headers || {}, node: 'DIRECT', timeout: 30 };
    if (body !== undefined) opts.body = body;
    const fn = method === 'POST' ? $httpClient.post : $httpClient.get;
    fn(opts, (err, resp, data) => {
      resolve({ err: err ? String(err) : '', status: resp ? resp.status : 0, body: String(data || '') });
    });
  });
}

async function portalSign(sessionKey) {
  const url = 'https://cloud.189.cn/api/portal/mkt/userSign.action?clientType=TELEANDROID&version=9.0.6&model=KB2000&sessionKey=' + encodeURIComponent(sessionKey);
  const r = await http('GET', url, { 'User-Agent': UA });
  log('portal 签到 HTTP ' + r.status + ' ' + r.body.slice(0, 200));
  if (r.err) return { ok: false, msg: r.err };
  const isSign = pick(r.body, 'isSign');
  const bonus = pick(r.body, 'netdiskBonus');
  if (isSign !== '') return { ok: true, already: isSign === 'true', bonus };
  return { ok: false, msg: (pick(r.body, 'msg') || pick(r.body, 'message') || ('HTTP ' + r.status)).slice(0, 120) };
}

async function refreshSession(auth) {
  const clientId = auth.clientId || DEFAULT_CLIENT_ID;
  let accessToken = '';
  for (let i = 0; i < 8; i++) {
    const body = 'clientId=' + encodeURIComponent(clientId)
      + '&refreshToken=' + encodeURIComponent(auth.refreshToken)
      + '&grantType=refresh_token&format=json';
    const r = await http('POST', 'https://open.e.189.cn/api/oauth2/refreshToken.do',
      { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body);
    log('refreshToken 续期 HTTP ' + r.status + '（第 ' + (i + 1) + ' 次）');
    if (r.status === 429) { await sleep(2000); continue; }
    if (r.err) return { ok: false, msg: r.err };
    accessToken = pick(r.body, 'accessToken');
    const newRefresh = pick(r.body, 'refreshToken');
    if (newRefresh && newRefresh !== auth.refreshToken) {
      auth.refreshToken = newRefresh;
      store.write(AUTH_KEY, auth);
      log('refreshToken 已轮换保存');
    }
    break;
  }
  if (!accessToken) return { ok: false, msg: '续期没拿到 accessToken' };
  auth.accessToken = accessToken;
  store.write(AUTH_KEY, auth);
  const url = 'https://api.cloud.189.cn/getSessionForPC.action?appId=' + encodeURIComponent(clientId)
    + '&clientType=TELEPC&version=6.2&channelId=web_cloud.189.cn&accessToken=' + encodeURIComponent(accessToken);
  const r2 = await http('GET', url, { 'User-Agent': UA });
  log('换 sessionKey HTTP ' + r2.status);
  if (r2.err) return { ok: false, msg: r2.err };
  const found = extractAuth(r2.body);
  if (!found.sessionKey) return { ok: false, msg: '换 sessionKey 失败 HTTP ' + r2.status };
  mergeAuth(found, '续期');
  return { ok: true, sessionKey: found.sessionKey };
}

async function replaySign() {
  const saved = store.read(REPLAY_KEY);
  if (!saved.url || !saved.headers) return { ok: false, msg: '没有保存的签到请求' };
  const r = await http('GET', saved.url, saved.headers);
  log('重放签到 HTTP ' + r.status);
  if (r.err) return { ok: false, msg: r.err };
  const result = (r.body.match(/<result>([^<]*)<\/result>/) || [])[1] || '';
  const tip = (r.body.match(/<resultTip>([^<]*)<\/resultTip>/) || [])[1] || '';
  if (result === '1') return { ok: true, already: false, tip };
  if (result === '-1') return { ok: true, already: true, tip };
  return { ok: false, msg: tip || ('HTTP ' + r.status) };
}

function report(res, route) {
  const detail = res.bonus ? '奖励 ' + res.bonus + ' MB' : (res.tip || (res.already ? '今天已经签过了' : ''));
  notify(res.already ? '今日已签到' : '签到成功', detail + '（' + route + '）');
}

async function run() {
  const auth = store.read(AUTH_KEY);
  const errors = [];
  if (auth.sessionKey) {
    const res = await portalSign(auth.sessionKey);
    if (res.ok) return report(res, 'sessionKey');
    errors.push('sessionKey：' + res.msg);
    log('sessionKey 签到失败：' + res.msg);
  }
  if (auth.refreshToken) {
    const ref = await refreshSession(auth);
    if (ref.ok) {
      const res = await portalSign(ref.sessionKey);
      if (res.ok) return report(res, 'refreshToken 续期');
      errors.push('续期后签到：' + res.msg);
    } else {
      errors.push('续期：' + ref.msg);
      log('续期失败：' + ref.msg);
    }
  }
  const rep = await replaySign();
  if (rep.ok) return report(rep, '重放兜底');
  errors.push('重放：' + rep.msg);
  if (!auth.sessionKey && !auth.refreshToken && !store.read(REPLAY_KEY).url) {
    notify('缺少 CK', '请打开天翼云盘 App 一次自动抓取，或手动签到一次');
  } else {
    notify('签到失败', errors.join('；').slice(0, 200) + '。打开 App 一次可自动续 CK');
  }
}

if (typeof $response !== 'undefined' && $response) {
  try { captureResponse(); } catch (e) { log('响应抓取失败：' + e.message); }
  $done({});
} else if (typeof $request !== 'undefined' && $request) {
  try { captureRequest(); } catch (e) { log('抓取失败：' + e.message); }
  $done({});
} else {
  run().then(() => $done({}), (e) => { notify('签到失败', String(e && e.message || e).slice(0, 120)); $done({}); });
}
