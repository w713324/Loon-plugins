// 活力伊利签到
// 作者：w713324
// 版本日期: 2026-12-29 23:35:00
// 微信「伊利之家」小程序每日签到：打开小程序首页自动抓 CK，每天定时签到，
// 按北京时间复查签到记录，显示日签/连签奖励、本月签到天数、积分与成长值。
// 登录态保存在本机，失效时打开小程序首页一次即可自动恢复。

const NAME = '活力伊利签到';
const KEY = 'zhu_yili_state';
const API = 'https://msmarket.msx.digitalyili.com/gateway/api';
const TENANT = '1559474730809618433';
const APPID = 'wx06af0ef532292cd3';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.81 NetType/WIFI Language/zh_CN';
const REFERER = 'https://servicewechat.com/' + APPID + '/944/page-frame.html';

const store = {
  read() { try { return JSON.parse($persistentStore.read(KEY) || '{}') || {}; } catch (e) { return {}; } },
  write(v) { $persistentStore.write(JSON.stringify(v), KEY); }
};
const log = (s) => console.log('[' + NAME + '] ' + s);
const notify = (sub, body) => { log(sub + (body ? '\n' + body : '')); $notification.post(NAME, sub, body || ''); };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const hdr = (h, n) => { const k = Object.keys(h || {}).find(x => x.toLowerCase() === n.toLowerCase()); return k ? String(h[k] || '') : ''; };
const mask = (m) => { const s = String(m || ''); const t = s.match(/^(\d{3})\d{4}(\d{4})$/); return t ? t[1] + '****' + t[2] : s; };
const dayStart = (ts) => { const d = new Date(ts + 8 * 3600e3); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - 8 * 3600e3; };
const dateStr = (ts) => new Date(ts + 8 * 3600e3).toISOString().slice(0, 10);

// ---------- 抓 CK ----------
function saveToken(token, extra) {
  let tok = String(token || '').trim();
  if (tok.indexOf('Bearer ') === 0) tok = tok.slice(7).trim();
  if (tok.length < 20) return;
  const st = store.read();
  const had = !!st.token, changed = tok !== st.token;
  if (extra) {
    if (extra.tenantId) st.tenantId = extra.tenantId;
    if (extra.ua) st.ua = extra.ua;
    if (extra.referer) st.referer = extra.referer;
    if (extra.mobile) st.mobile = mask(extra.mobile);
  }
  if (changed) { st.token = tok; st.updatedAt = Date.now(); st.authNotifyDate = ''; }
  const now = Date.now();
  if (changed && now - Number(st.capNotifyAt || 0) > 10 * 60e3) {
    st.capNotifyAt = now; store.write(st);
    notify(had ? 'CK 已自动刷新' : 'CK 已自动获取', (st.mobile ? st.mobile + ' · ' : '') + '登录态已自动保存');
  } else store.write(st);
  log('CK ' + (changed ? '已更新' : '未变化'));
}
function captureRequest() {
  const url = String($request.url || '');
  if (url.indexOf('/gateway/api/') === -1) return;
  const h = $request.headers || {};
  const tok = hdr(h, 'access-token');
  if (tok) saveToken(tok, { tenantId: hdr(h, 'tenant-id') || undefined, ua: hdr(h, 'User-Agent') || undefined, referer: hdr(h, 'Referer') || undefined });
}
function captureResponse() {
  let j; try { j = JSON.parse(String($response.body || '')); } catch (e) { return; }
  if (!j || j.status === false || !j.data || typeof j.data !== 'object') return;
  const d = j.data;
  const tok = d.accessToken || d.access_token || d.token || (typeof d.loginToken === 'string' ? d.loginToken : '');
  if (!tok) return;
  const ui = (d.userInfo && typeof d.userInfo === 'object') ? d.userInfo : {};
  saveToken(tok, { mobile: d.mobile || ui.mobile || undefined });
}

// ---------- 请求 ----------
function fetchJson(st, method, path, body) {
  return new Promise((resolve, reject) => {
    const opts = {
      url: API + path,
      headers: {
        'content-type': 'application/json',
        'tenant-id': String(st.tenantId || TENANT),
        'access-token': String(st.token || ''),
        'scene': '1106',
        'User-Agent': st.ua || UA,
        'Referer': st.referer || REFERER
      }
    };
    if (method !== 'GET') opts.body = JSON.stringify(body || {});
    const cb = (err, resp, data) => {
      if (err) return reject(new Error(String(err).slice(0, 120)));
      if (!resp || Number(resp.status) !== 200) return reject(new Error('HTTP ' + (resp && resp.status)));
      try { resolve(JSON.parse(data || '{}')); } catch (e) { reject(new Error('非JSON响应')); }
    };
    if (method === 'GET') $httpClient.get(opts, cb); else $httpClient.post(opts, cb);
  });
}
const isAuthErr = (j) => !!(j && j.status === false && j.error && Number(j.error.code) === 401);
async function call(st, method, path, body) {
  let j = await fetchJson(st, method, path, body);
  if (isAuthErr(j)) {
    const fresh = store.read();
    if (fresh.token && fresh.token !== st.token) { Object.assign(st, fresh); j = await fetchJson(st, method, path, body); }
  }
  if (isAuthErr(j)) { const e = new Error((j.error && j.error.msg) || '登录态失效'); e.authFail = true; throw e; }
  return j;
}
async function safeGet(st, path) {
  try { const j = await call(st, 'GET', path); return (j && j.status === true) ? j.data : null; }
  catch (e) { if (e.authFail) throw e; return null; }
}
async function signMap(st, todayTs, backDays) {
  const dates = [];
  for (let i = backDays; i >= 0; i--) dates.push(todayTs - i * 86400e3);
  const j = await call(st, 'POST', '/member//sign/list', { signDates: dates, useNewLogic: true });
  if (!j || j.status !== true || !Array.isArray(j.data)) throw new Error((j && j.error && j.error.msg) || '签到状态查询失败');
  const map = {};
  j.data.forEach(it => { if (it && it.signDate != null) map[String(Number(it.signDate))] = it; });
  return map;
}
const reward = (o, pk, gk) => {
  const out = [], p = Number(o && o[pk] || 0), g = Number(o && o[gk] || 0);
  if (p > 0) out.push('+' + p + '积分');
  if (g > 0) out.push('+' + g + '成长值');
  return out;
};
function authFailNotify(st) {
  const day = dateStr(Date.now());
  if (st.authNotifyDate === day) { log('CK 仍失效（今日已提醒）'); return; }
  st.authNotifyDate = day; store.write(st);
  notify('CK 已失效', '登录态已过期或在其他端重新登录。打开伊利之家小程序进入首页一次即可自动恢复');
}

// ---------- 签到 ----------
async function run() {
  const st = store.read();
  if (!st.token) { notify('未获取 CK', '打开伊利之家小程序进入首页一次即可自动获取登录态'); return; }
  try {
    const ui = await safeGet(st, '/auth/account/user/info');
    if (ui && typeof ui === 'object') {
      if (ui.mobile) st.mobile = mask(ui.mobile);
      if (ui.expiredFlag === true) { authFailNotify(st); return; }
      store.write(st);
    }
    const todayTs = dayStart(Date.now());
    let map = await signMap(st, todayTs, 62);
    let today = map[String(todayTs)];
    const lines = [];
    let sub = '';
    let cfg = null;
    try { const j = await call(st, 'GET', '/member/sign/config'); cfg = (j && j.status === true) ? j.data : null; } catch (e) { if (e.authFail) throw e; }

    if (!(today && today.signed === true)) {
      const sj = await call(st, 'POST', '/member//daily/sign?isUseNewLogic=1', {});
      await sleep(500);
      map = await signMap(st, todayTs, 62);
      today = map[String(todayTs)];
      if (today && today.signed === true) {
        sub = sj.status === true ? '签到成功' : '今日已签到';
        const d = reward(sj.data && sj.data.dailySign, 'bonusPoint', 'bonusGrowth');
        const c = reward(sj.data && sj.data.continuationSign, 'bonusPoint', 'bonusGrowth');
        if (d.length) lines.push('签到奖励：' + d.join('、'));
        if (c.length) lines.push('连续天数奖励：' + c.join('、'));
        if (!d.length && !c.length) {
          const r = reward(today, 'bonusPoints', 'bonusGrowths');
          if (r.length) lines.push('今日奖励记录：' + r.join('、'));
        }
      } else if (sj.status === false && sj.error) {
        sub = '签到未完成';
        lines.push('原因：' + String(sj.error.msg || ('code ' + sj.error.code)));
      } else {
        sub = '签到结果待确认';
        lines.push('签到接口已返回，但状态复核仍未显示今日已签');
      }
    } else {
      sub = '今日已签到';
      const r = reward(today, 'bonusPoints', 'bonusGrowths');
      if (r.length) lines.push('今日奖励：' + r.join('、'));
    }

    let streak = 0, cur = (today && today.signed === true) ? todayTs : todayTs - 86400e3;
    while (streak < 400 && map[String(cur)] && map[String(cur)].signed === true) { streak++; cur -= 86400e3; }
    const ym = dateStr(todayTs).slice(0, 7);
    let month = 0;
    Object.keys(map).forEach(k => { const it = map[k]; if (it && it.signed === true && dateStr(Number(it.signDate)).slice(0, 7) === ym) month++; });
    let cond = '';
    if (cfg && cfg.dailySignConfig && Number(cfg.dailySignConfig.condition) > 0) cond = ' · 连续周期 ' + Number(cfg.dailySignConfig.condition) + ' 天';
    lines.push('连续签到 ' + streak + ' 天 · 本月已签 ' + month + ' 天' + cond);

    const pt = await safeGet(st, '/member//point/info');
    const lv = await safeGet(st, '/member//level/info');
    const tail = [];
    if (pt && pt.totalPoint != null) tail.push('积分 ' + pt.totalPoint);
    if (lv && lv.currentLevel != null) tail.push('L' + lv.currentLevel + '（成长 ' + (lv.totalGrowth || 0) + '）');
    tail.push('CK 正常');
    lines.push(tail.join(' · '));
    notify(sub, lines.join('\n'));
  } catch (e) {
    if (e && e.authFail) authFailNotify(st);
    else notify('执行异常', String((e && e.message) || e).slice(0, 180));
  }
}

if (typeof $response !== 'undefined' && $response) {
  try { captureResponse(); } catch (e) { log('响应捕获异常：' + e); }
  $done({});
} else if (typeof $request !== 'undefined' && $request) {
  try { captureRequest(); } catch (e) { log('请求捕获异常：' + e); }
  $done({});
} else {
  run().then(() => $done(), (e) => { notify('签到异常', String((e && e.message) || e).slice(0, 180)); $done(); });
}
