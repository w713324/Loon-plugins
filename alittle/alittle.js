// 一点点奶茶签到
// 作者：w713324
// 版本日期: 2026-12-24 17:41:25
// 打开「1点点 alittleTea+」小程序自动保存登录态，每天定时签到；
// 含连签奖励核对、自动补签（只用已有次数）、订阅保持50积分、分享积分（周上限100）；
// 完善资料领100积分默认关（会改昵称/生日等资料，确认后再开）。token 失效用 openid+unionid 自动刷新。

const NAME = '一点点奶茶签到';
const AUTH_KEY = 'zhu_alittle_auth';
const STATE_KEY = 'zhu_alittle_state';

// 小程序接口固定参数
const API = 'https://crmapi.alittle-group.cn/open';
const APP_ID = '202201129689';
const SIGN_KEY = '4645f747025858aa92bdf966eb3d3abc';
const WX_APPID = 'wxe87f500c8cef4c8a';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.81 NetType/WIFI Language/zh_CN';
const REFERER = 'https://servicewechat.com/' + WX_APPID + '/342/page-frame.html';

const store = {
  read(k) { try { return JSON.parse($persistentStore.read(k) || '{}') || {}; } catch (e) { return {}; } },
  write(k, v) { $persistentStore.write(JSON.stringify(v), k); }
};
const log = (s) => console.log('[' + NAME + '] ' + s);
const notify = (sub, body) => { log(sub + (body ? '\n' + body : '')); $notification.post(NAME, sub, body || ''); };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const pad = (n) => String(n).padStart(2, '0');

function args() {
  const def = { auto_resign: true, share_task: true, auto_profile: false };
  try {
    let a = (typeof $argument !== 'undefined') ? $argument : null;
    if (typeof a === 'string' && a) {
      const o = {};
      a.split('&').forEach(p => { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i)] = p.slice(i + 1); });
      a = o;
    }
    if (a && typeof a === 'object') {
      Object.keys(def).forEach(k => {
        if (a[k] !== undefined) def[k] = (a[k] === true || a[k] === 'true' || a[k] === 1);
      });
    }
  } catch (e) {}
  return def;
}

// ---------- MD5（签名用） ----------
function md5(input) {
  const S = [7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,
             5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,
             4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,
             6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
  const K = [];
  for (let i = 0; i < 64; i++) K.push(Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296));
  const bytes = [];
  const str = unescape(encodeURIComponent(String(input)));
  for (let i = 0; i < str.length; i++) bytes.push(str.charCodeAt(i) & 0xff);
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 0; i < 8; i++) bytes.push(Math.floor(bitLen / Math.pow(2, i * 8)) & 0xff);
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  const rotl = (x, c) => (x << c) | (x >>> (32 - c));
  for (let off = 0; off < bytes.length; off += 64) {
    const M = [];
    for (let j = 0; j < 16; j++) {
      const p = off + j * 4;
      M[j] = (bytes[p] | (bytes[p + 1] << 8) | (bytes[p + 2] << 16) | (bytes[p + 3] << 24)) >>> 0;
    }
    let A = a0, B = b0, C = c0, D = d0;
    for (let k = 0; k < 64; k++) {
      let F, g;
      if (k < 16) { F = (B & C) | (~B & D); g = k; }
      else if (k < 32) { F = (D & B) | (~D & C); g = (5 * k + 1) % 16; }
      else if (k < 48) { F = B ^ C ^ D; g = (3 * k + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * k) % 16; }
      const tmp = D;
      D = C; C = B;
      B = (B + rotl((A + F + K[k] + M[g]) >>> 0, S[k])) >>> 0;
      A = tmp;
    }
    a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
  }
  const hex = (n) => { let s = ''; for (let q = 0; q < 4; q++) s += pad2((n >>> (q * 8)) & 0xff); return s; };
  const pad2 = (b) => (b < 16 ? '0' : '') + b.toString(16);
  return hex(a0) + hex(b0) + hex(c0) + hex(d0);
}

// ---------- 抓 CK ----------
function parseQuery(url) {
  const out = {};
  const q = String(url || '').split('?')[1] || '';
  q.split('&').forEach(p => {
    if (!p) return;
    const i = p.indexOf('=');
    const k = i >= 0 ? p.slice(0, i) : p;
    let v = i >= 0 ? p.slice(i + 1) : '';
    try { v = decodeURIComponent(v); } catch (e) {}
    out[k] = v;
  });
  return out;
}
function capture() {
  const q = parseQuery($request.url);
  if (!q.token && $request.body) {
    try {
      const b = JSON.parse($request.body);
      ['token', 'openid', 'unionid'].forEach(k => { if (b && b[k]) q[k] = String(b[k]); });
    } catch (e) {}
  }
  const auth = store.read(AUTH_KEY);
  const isNew = !auth.token;
  let changed = false;
  if (q.token && q.token.length >= 16 && q.token !== auth.token) { auth.token = q.token; changed = true; }
  if (q.openid && q.openid !== auth.openid) auth.openid = q.openid;
  if (q.unionid && q.unionid !== auth.unionid) auth.unionid = q.unionid;
  const headers = $request.headers || {};
  Object.keys(headers).forEach(k => {
    const lk = k.toLowerCase();
    if (lk === 'user-agent' && /MicroMessenger/.test(headers[k])) auth.ua = String(headers[k]);
    if (lk === 'referer' && String(headers[k]).indexOf('servicewechat.com') >= 0) auth.referer = String(headers[k]);
  });
  if (changed || q.openid || q.unionid) {
    auth.updatedAt = Date.now();
    store.write(AUTH_KEY, auth);
  }
  log('捕获检查 token=' + (auth.token ? '有' : '无') + ' openid=' + (auth.openid ? '有' : '无') + ' unionid=' + (auth.unionid ? '有' : '无'));
  if (changed) notify(isNew ? 'CK 获取成功' : 'CK 已更新', '登录态已保存，每天自动签到，失效自动刷新');
}

// ---------- 接口调用 ----------
function buildUrl(method, extra, auth, withToken) {
  const p = { method, app_id: APP_ID, sign_type: 'MD5', version: '1.0.0' };
  if (withToken && auth.token) p.token = auth.token;
  if (withToken && auth.openid) p.openid = auth.openid;
  Object.keys(extra || {}).forEach(k => {
    if (extra[k] !== undefined && extra[k] !== null) p[k] = String(extra[k]);
  });
  const base = Object.keys(p).sort().map(k => k + '=' + p[k]).join('&') + '&key=' + SIGN_KEY;
  p.sign = md5(base);
  return API + '?' + Object.keys(p).map(k => encodeURIComponent(k) + '=' + encodeURIComponent(p[k])).join('&');
}
function getJson(url, auth) {
  return new Promise(resolve => {
    $httpClient.get({
      url,
      headers: { 'Content-Type': 'application/json', 'User-Agent': auth.ua || UA, Referer: auth.referer || REFERER }
    }, (err, resp, body) => {
      if (err) return resolve({ errCode: -501, errMsg: String(err).slice(0, 80) });
      try { resolve(JSON.parse(body || '{}')); }
      catch (e) { resolve({ errCode: -500, errMsg: '非JSON响应(' + (resp && resp.status) + ')' }); }
    });
  });
}

async function refresh(auth) {
  if (!auth.openid || !auth.unionid) return { ok: false, errMsg: '缺少 openid/unionid，请打开一次小程序' };
  const j = await getJson(buildUrl('crm.member.wechat.user.login', { openid: auth.openid, unionid: auth.unionid }, auth, false), auth);
  if (j && j.errCode === 10000 && j.data && j.data.token) {
    auth.token = j.data.token;
    if (j.data.member_id) auth.memberId = j.data.member_id;
    if (j.data.account && /^\d{11}$/.test(String(j.data.account))) auth.mobile = String(j.data.account);
    auth.isMember = j.data.is_member;
    store.write(AUTH_KEY, auth);
    return { ok: true };
  }
  return { ok: false, errMsg: (j && j.errMsg) || '刷新 CK 失败' };
}
async function api(method, extra, auth, retried) {
  if (!auth.token) {
    const r = await refresh(auth);
    if (!r.ok) return { errCode: -401, errMsg: r.errMsg };
  }
  const j = await getJson(buildUrl(method, extra, auth, true), auth);
  if (j && (j.errCode === 10004 || j.errMsg === '无效的token') && !retried && auth.openid && auth.unionid) {
    const r = await refresh(auth);
    if (r.ok) return api(method, extra, auth, true);
  }
  return j;
}
const ok = (j) => j && j.errCode === 10000;
async function detail(auth) {
  const j = await api('crm.member.detail', {
    mobile: '', platform: 'WECHAT',
    thirdparty_type: auth.unionid ? 'unionid' : 'openid',
    thirdparty_id: auth.unionid || auth.openid
  }, auth);
  return ok(j) && j.data ? { ok: true, d: j.data } : { ok: false, errMsg: (j && j.errMsg) || '查询会员资料失败' };
}
async function signConfig(auth) {
  const j = await api('crm.activity.sign.in.config', {}, auth);
  return ok(j) && j.data ? { ok: true, d: j.data } : { ok: false, errMsg: (j && j.errMsg) || '查询签到状态失败' };
}

// ---------- 任务 ----------
function dateParts() {
  const d = new Date(Date.now() + 28800000);
  const y = d.getUTCFullYear(), m = d.getUTCMonth() + 1, day = d.getUTCDate();
  return {
    ymd: '' + y + pad(m) + pad(day),
    ym: y + '-' + pad(m),
    yyyymm: '' + y + pad(m),
    daysInMonth: new Date(Date.UTC(y, m, 0)).getUTCDate()
  };
}
function weekKey() {
  const d = new Date(Date.now() + 28800000);
  const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - dayNum + 3);
  const firstThu = new Date(Date.UTC(date.getUTCFullYear(), 0, 4));
  const week = 1 + Math.round((date - firstThu) / (7 * 86400000));
  return date.getUTCFullYear() + '-W' + pad(week);
}

async function runResign(auth, opt, parts, cfg, lines) {
  if (!opt.auto_resign) return cfg;
  const left = Number(cfg.d.week_count || 0);
  if (left <= 0) { lines.push('补签：本周次数已用完'); return cfg; }
  const ml = await api('crm.activity.sign.in.list', { month: parts.ym }, auth);
  if (!ok(ml) || !ml.data || !Array.isArray(ml.data.list)) { lines.push('补签：月历查询失败'); return cfg; }
  const missed = ml.data.list
    .map(x => ({ raw: x, dy: String(x.day || x.day2 || '').replace(/-/g, '') }))
    .filter(x => x.dy.length === 8 && x.dy.slice(0, 6) === parts.yyyymm && x.dy < parts.ymd && Number(x.raw.is_sgin) === 0)
    .sort((a, b) => a.dy.localeCompare(b.dy))
    .slice(0, left);
  if (!missed.length) { lines.push('补签：本月无需补签（本周剩 ' + left + ' 次）'); return cfg; }
  const done = [];
  let err = '';
  for (const item of missed) {
    await sleep(700);
    const rj = await api('crm.activity.sign.in.sign', { day: item.dy }, auth);
    if (ok(rj)) done.push(item.dy.slice(4, 6) + '-' + item.dy.slice(6));
    else { err = (rj && rj.errMsg) || '补签失败'; break; }
  }
  await sleep(500);
  const cfg2 = await signConfig(auth);
  const fin = cfg2.ok ? cfg2 : cfg;
  lines.push('补签：成功 ' + done.length + ' 天' + (done.length ? '（' + done.join('、') + '）' : '') +
    (err ? '，中断：' + err : '') + '；本周剩 ' + Number(fin.d.week_count || 0) + ' 次');
  return fin;
}

async function runSign(auth, opt, parts, lines) {
  const cfg0 = await signConfig(auth);
  if (!cfg0.ok) { lines.push('签到：状态查询失败（' + cfg0.errMsg + '）'); return; }
  const before = cfg0.d.task || {};
  const today = (cfg0.d.list || []).find(x => String(x.day) === parts.ymd);
  if (today && Number(today.is_sgin) === 1) {
    lines.push('签到：今日已签到（连续 ' + (cfg0.d.sign_d || 0) + ' 天）');
  } else {
    const sj = await api('crm.activity.sign.in.sign', {}, auth);
    if (ok(sj) && sj.data) {
      const pt = Number(sj.data.bonus);
      lines.push('签到：' + (sj.data.up_title || '签到成功') + (isFinite(pt) && pt > 0 ? ' +' + pt + '积分' : '') +
        (sj.data.up_desc ? '（' + sj.data.up_desc + '）' : ''));
    } else {
      const msg = (sj && sj.errMsg) || '未知错误';
      lines.push(/已签|重复|签到过/.test(msg) ? '签到：今日已签到（' + msg + '）' : '签到：失败（' + msg + '）');
    }
    await sleep(600);
  }
  const cfg1 = await signConfig(auth);
  const fin = await runResign(auth, opt, parts, cfg1.ok ? cfg1 : cfg0, lines);
  const task = fin.d.task || {};
  const tiers = [['sign_3', '连签3天'], ['sign_7', '连签7天'], ['sign_10', '连签10天'], ['sign_month', '满签' + parts.daysInMonth + '天']];
  const newly = tiers.filter(([k]) => Number(before[k] || 0) === 0 && Number(task[k] || 0) !== 0).map(([, n]) => n);
  const doneCount = tiers.filter(([k]) => Number(task[k] || 0) !== 0).length;
  lines.push(newly.length ? '连签奖励：已发放 ' + newly.join('、')
    : '连签奖励：已达成 ' + doneCount + '/4 档（当前连签 ' + (fin.d.sign_d || 0) + ' 天）');
}

async function runProfile(auth, opt, lines) {
  if (!opt.auto_profile) return;
  const res = await detail(auth);
  if (!res.ok) { lines.push('资料100积分：资料查询失败'); return; }
  const d = res.d;
  if (Number(d.is_perfect) === 1) { lines.push('资料100积分：资料已完善'); return; }
  const payload = {
    nickname: d.nickname || '茶友',
    gender: (d.gender !== undefined && d.gender !== null && d.gender !== '') ? String(d.gender) : '3',
    birthday: d.birthday || '2000-01-01',
    province: d.province || '上海市',
    city: d.city || '上海市',
    area: d.area || '徐汇区',
    platform: 'WECHAT',
    thirdparty_type: auth.unionid ? 'unionid' : 'openid',
    thirdparty_id: auth.unionid || auth.openid
  };
  if (d.mobile) payload.mobile = String(d.mobile);
  if (d.avatar) payload.avatar = String(d.avatar);
  const before = Number(d.bonus);
  const pf = await api('crm.member.perfect', payload, auth);
  await sleep(800);
  const res2 = await detail(auth);
  const after = res2.ok ? Number(res2.d.bonus) : NaN;
  if (ok(pf) && isFinite(after) && isFinite(before) && after > before) {
    lines.push('资料100积分：已完善资料并领取 +' + (after - before) + '积分');
  } else if (ok(pf)) {
    lines.push('资料100积分：资料已提交（服务端未发分）');
  } else {
    lines.push('资料100积分：提交失败（' + ((pf && pf.errMsg) || '未知错误') + '）');
  }
}

async function runTasks(auth, opt, lines) {
  const c50 = await api('crm.activity.msg.check50', {}, auth);
  if (ok(c50) && c50.data) {
    if (String(c50.data.is_sign) === '2') {
      await sleep(400);
      const g50 = await api('crm.activity.msg.get50', {}, auth);
      if (ok(g50)) {
        const pt = g50.data && g50.data.integral !== undefined ? Number(g50.data.integral) : (Number(c50.data.integral) || 50);
        lines.push('订阅保持奖励：领取成功 +' + pt + '积分');
      } else lines.push('订阅保持奖励：领取失败（' + ((g50 && g50.errMsg) || '') + '）');
    } else lines.push('订阅保持奖励：50积分已领取');
  } else lines.push('订阅保持奖励：状态查询失败');

  if (!opt.share_task) return;
  const d0 = await detail(auth);
  if (!d0.ok) { lines.push('分享积分：余额查询失败'); return; }
  const state = store.read(STATE_KEY);
  const wk = weekKey();
  if (!state.shareWeek || state.shareWeek.key !== wk) state.shareWeek = { key: wk, earned: 0, capped: false };
  const CAP = 100;
  if (state.shareWeek.capped || Number(state.shareWeek.earned || 0) >= CAP) {
    lines.push('分享积分：本周已领满（上限 ' + CAP + ' 积分）');
    return;
  }
  const ga = await api('crm.activity.get.in.all', {}, auth);
  const bp = (ga && ga.data && ga.data.bonus_prize_info) || {};
  const actId = String(bp.id || '106');
  const actName = String(bp.name || '积分抽奖');
  let bal = Number(d0.d.bonus);
  let cnt = 0, earned = 0, stop = '';
  for (let i = 0; i < 12; i++) {
    if (Number(state.shareWeek.earned || 0) >= CAP) { state.shareWeek.capped = true; break; }
    const sn = 'pointlottery_' + (auth.memberId || 'm') + '_' + Math.random().toString(36).slice(2, 14);
    const sh = await api('crm.activity.share.integral', { sn, activity_id: actId, activity_name: actName, type: '2' }, auth);
    await sleep(700);
    if (!ok(sh)) {
      const m = (sh && sh.errMsg) || '领取受限';
      if (/上限|最多|已达/.test(m)) state.shareWeek.capped = true;
      stop = m;
      break;
    }
    const dn = await detail(auth);
    if (dn.ok && typeof dn.d.bonus === 'number' && isFinite(bal) && dn.d.bonus > bal) {
      const gain = dn.d.bonus - bal;
      bal = dn.d.bonus;
      earned += gain; cnt++;
      state.shareWeek.earned = Number(state.shareWeek.earned || 0) + gain;
      if (state.shareWeek.earned >= CAP) state.shareWeek.capped = true;
    } else {
      state.shareWeek.capped = true;
      break;
    }
  }
  store.write(STATE_KEY, state);
  lines.push('分享积分：' + (cnt > 0 ? '完成 ' + cnt + ' 次，+' + earned + '积分' : (state.shareWeek.capped ? '本周已领满' : '未完成')) +
    (state.shareWeek.capped ? '（本周 ' + CAP + ' 积分上限已达）' : (stop && cnt === 0 ? '（' + stop + '）' : '')));
}

async function run() {
  const opt = args();
  const parts = dateParts();
  const auth = store.read(AUTH_KEY);
  if (!auth.token && !(auth.openid && auth.unionid)) {
    notify('未获取到 CK', '打开「1点点 alittleTea+」小程序进「我的」或签到页一次，再手动运行');
    return;
  }
  if (auth.openid && auth.unionid) {
    const r = await refresh(auth);
    if (!r.ok && !auth.token) { notify('CK 失效且刷新失败', r.errMsg + '；请重新打开小程序更新 CK'); return; }
  }
  const d0 = await detail(auth);
  if (!d0.ok) { notify('登录态校验失败', d0.errMsg + '；请打开一次小程序刷新 CK'); return; }
  if (Number(auth.isMember) === 2) { notify('非正式会员', '账号尚未开通一点点会员，请先在小程序完成入会'); return; }
  const startBonus = Number(d0.d.bonus);
  const lines = [];
  await runSign(auth, opt, parts, lines);
  await runProfile(auth, opt, lines);
  await runTasks(auth, opt, lines);
  await sleep(800);
  const df = await detail(auth);
  if (df.ok && typeof df.d.bonus === 'number') {
    if (isFinite(startBonus) && df.d.bonus !== startBonus) {
      const diff = df.d.bonus - startBonus;
      lines.push('积分变动：' + (diff > 0 ? '+' : '') + diff + '（当前积分 ' + df.d.bonus + '）');
    } else lines.push('当前积分：' + df.d.bonus);
  }
  notify(lines[0] ? lines[0].replace(/^签到：/, '') : '执行完成', lines.join('\n'));
  const state = store.read(STATE_KEY);
  state.lastRun = Date.now();
  state.lastLines = lines;
  store.write(STATE_KEY, state);
}

if (typeof $request !== 'undefined' && $request && $request.headers) {
  try { capture(); } catch (e) { log('捕获异常：' + e.message); }
  $done({});
} else {
  run().catch(e => notify('签到异常', e.message)).then(() => $done({}));
}
