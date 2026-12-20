// 美的服务签到
// 作者：w713324
// 版本日期: 2026-12-20 10:00:27
// 打开美的服务小程序自动保存登录态，每天定时签到，登录态过期自动刷新。

const NAME = '美的服务签到';
const STORE_KEY = 'zhu_midea_account';

// 小程序固定参数（接口事实）
const API_KEY = 'b6db9d5cf2d449538d3a0dd5d77b2e35';
const APP_ID = 'ee07f27990db48109efcccd322d3a873';
const APP_SECRET = '2646746f07bb46199aff49002e6dce81';
const MINI_VER = '3.0.383';
const WX_APPID = 'wx49a622805968d156';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.81 NetType/WIFI Language/zh_CN';
const ACTV_ID = '401670810827462661';
const GAME_ID = '28';
const CHANNEL_ID = '401670810907154451';

const URL_INIT = 'https://mcsp-api.midea.com/api/cms_api/activity-center-im-service/im-svr/cmimp/activity/initData?apikey=' + API_KEY;
const URL_SIGN = 'https://mcsp-api.midea.com/api/cms_api/activity-center-im-service/im-svr/im/game/page/sign?apikey=' + API_KEY;
const URL_REFRESH = 'https://mcsp.midea.com/api/cms_bff/mcsp-uc-mvip-bff/app/login/refreshUcToken.do';

const box = {
  read() { try { return JSON.parse($persistentStore.read(STORE_KEY) || '{}') || {}; } catch (e) { return {}; } },
  write(v) { $persistentStore.write(JSON.stringify(v), STORE_KEY); }
};
const log = (s) => console.log('[' + NAME + '] ' + s);
const notify = (sub, body) => { log(sub + (body ? '\n' + body : '')); $notification.post(NAME, sub, body || ''); };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const todayKey = () => {
  const d = new Date(Date.now() + 28800000);
  return '' + d.getUTCFullYear() + String(d.getUTCMonth() + 1).padStart(2, '0') + String(d.getUTCDate()).padStart(2, '0');
};
const codeOf = (j) => (j && (j.code !== undefined ? j.code : j.errorCode) != null) ? String(j.code !== undefined ? j.code : j.errorCode) : '';
const msgOf = (j) => j ? String(j.message || j.msg || j.msgTemp || '') : '';
const authDead = (j) => codeOf(j) === '40302' || codeOf(j) === '401' || /登录.*(过期|失效)|未登录|重新登录|请登录/.test(msgOf(j));
const expiry = (v) => { const n = Number(v); return isFinite(n) && n > 0 ? (n > 1e12 ? n : n * 1000) : 0; };

// ---------- 抓 CK ----------
function saveLogin(data) {
  const token = String((data && data.ucAccessToken) || '').trim();
  if (!token) return;
  const acc = box.read();
  const isNew = !acc.token;
  const changed = acc.token !== token;
  acc.token = token;
  ['openId', 'unionId', 'uid', 'c4aUid', 'sukey'].forEach(k => { if (data[k]) acc[k] = String(data[k]); });
  if (data.ucRefreshToken) acc.refreshToken = String(data.ucRefreshToken);
  if (expiry(data.ucAccessTokenExpireTime)) acc.expireAt = expiry(data.ucAccessTokenExpireTime);
  if (expiry(data.ucRefreshTokenExpireTime)) acc.refreshExpireAt = expiry(data.ucRefreshTokenExpireTime);
  acc.updatedAt = Date.now();
  box.write(acc);
  if (changed) {
    log(isNew ? 'CK 获取成功' : 'CK 已自动刷新');
    if (isNew) notify('CK 获取成功', '登录态已保存，每天自动签到');
  }
}
function captureFromResponse() {
  let json = {};
  try { json = JSON.parse(($response && $response.body) || '{}'); } catch (e) { return; }
  saveLogin(json.data || {});
}
function captureFromRequest() {
  const headers = ($request && $request.headers) || {};
  let token = '';
  Object.keys(headers).forEach(k => {
    const lk = k.toLowerCase();
    if (lk === 'ucaccesstoken' || lk === 'userkey') token = String(headers[k] || '').trim();
  });
  if (!token || token.length < 16) return;
  const acc = box.read();
  if (acc.token === token) return;
  saveLogin({ ucAccessToken: token });
}

// ---------- 接口调用 ----------
function post(url, payload, acc) {
  const options = {
    url,
    headers: {
      'Content-Type': 'application/json',
      apikey: API_KEY,
      ucAccessToken: acc.token,
      userKey: acc.token,
      appId: APP_ID,
      appsecret: APP_SECRET,
      miniAppVersion: MINI_VER,
      Referer: 'https://servicewechat.com/' + WX_APPID + '/588/page-frame.html',
      'User-Agent': UA
    },
    body: JSON.stringify(payload || {}),
    node: 'DIRECT',
    timeout: 60
  };
  return new Promise((resolve, reject) => {
    $httpClient.post(options, (err, resp, body) => {
      if (err) return reject(new Error(String(err)));
      let json = null;
      try { json = JSON.parse(body || ''); } catch (e) { json = null; }
      resolve({ status: resp && resp.status, json, body: body || '' });
    });
  });
}
const initPayload = (acc) => {
  const rest = { actvId: ACTV_ID, rootCode: 'DJ', appCode: 'DJ_WX', userType: 1, templateId: '2', channelId: CHANNEL_ID, wasLogin: true };
  if (acc.openId) rest.openId = acc.openId;
  return { restParams: rest };
};
function readInit(json) {
  const root = json && json.data;
  const arr = Array.isArray(root) ? root : (root ? [root] : []);
  let item = arr.find(x => x && String(x.playId) === GAME_ID)
    || arr.find(x => x && Array.isArray(x.rollSignList) && x.rollSignList.length)
    || arr[0] || {};
  const list = Array.isArray(item.rollSignList) ? item.rollSignList : [];
  const today = list.find(x => x && x.isToday === true) || list.find(x => x && String(x.signDate) === todayKey());
  const detail = (item.signStyleContentDetail && typeof item.signStyleContentDetail === 'object') ? item.signStyleContentDetail : {};
  const num = (v) => (v !== undefined && v !== null && v !== '' && isFinite(Number(v))) ? Number(v) : null;
  return {
    loaded: arr.length > 0 && item.isLoad !== false,
    signed: today ? String(today.signStatus == null ? '0' : today.signStatus) !== '0' : false,
    total: num(item.totalScore),
    days: num(detail.signedDays)
  };
}
const summary = (info) => {
  const lines = [];
  if (info.total !== null) lines.push('当前积分：' + info.total);
  if (info.days !== null) lines.push('已签到：' + info.days + ' 天');
  return lines.join('\n');
};

async function refresh(acc) {
  const uid = acc.uid || acc.c4aUid || '';
  const key = acc.refreshToken || acc.sukey || '';
  if (!uid || !key) return false;
  try {
    const res = await post(URL_REFRESH, { uid, suKey: key, platformType: 'WX_MVIP_MINI' }, acc);
    const data = (res.json && res.json.data) || {};
    if (!data.ucAccessToken) return false;
    saveLogin(data);
    Object.assign(acc, box.read());
    log('CK 已自动刷新');
    return true;
  } catch (e) {
    log('CK 自动刷新失败：' + e.message);
    return false;
  }
}
function markExpired(acc) {
  acc.lastRunDate = todayKey();
  acc.lastResult = 'expired';
  box.write(acc);
  notify('CK 已失效', '打开美的服务小程序重新登录后会自动抓取');
}

async function run() {
  const acc = box.read();
  if (!acc.token) { notify('需要获取 CK', '打开美的服务小程序，登录后会自动保存'); return; }

  let init = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await post(URL_INIT, initPayload(acc), acc);
    log('initData HTTP=' + res.status + ' code=' + codeOf(res.json));
    if (authDead(res.json) || (codeOf(res.json) === '000000' && !readInit(res.json).loaded)) {
      if (attempt === 0 && await refresh(acc)) continue;
      markExpired(acc);
      return;
    }
    if (codeOf(res.json) !== '000000') {
      notify('签到失败', (codeOf(res.json) ? '错误码：' + codeOf(res.json) + '\n' : '') + (msgOf(res.json) || ('HTTP ' + res.status)));
      return;
    }
    init = readInit(res.json);
    break;
  }

  log('状态：今日已签=' + init.signed + '，积分=' + init.total);
  if (init.signed) {
    notify('今日已签到', summary(init) || '明日可继续签到');
    acc.lastRunDate = todayKey(); acc.lastResult = 'signed'; box.write(acc);
    return;
  }

  const signPayload = { restParams: { gameId: GAME_ID, actvId: ACTV_ID, rootCode: 'DJ', appCode: 'DJ_WX' } };
  let sign = await post(URL_SIGN, signPayload, acc);
  log('sign HTTP=' + sign.status + ' code=' + codeOf(sign.json));
  if (authDead(sign.json)) {
    if (await refresh(acc)) sign = await post(URL_SIGN, signPayload, acc);
    else { markExpired(acc); return; }
  }
  if (codeOf(sign.json) !== '000000') {
    notify('签到失败', (codeOf(sign.json) ? '错误码：' + codeOf(sign.json) + '\n' : '') + (msgOf(sign.json) || ('HTTP ' + sign.status)));
    return;
  }
  const sd = (sign.json.data && typeof sign.json.data === 'object') ? sign.json.data : {};
  if (sd.result !== true) {
    const tip = String(sd.tips || msgOf(sign.json) || '').trim();
    notify('今日未签到成功', tip ? '服务器返回：' + tip : '服务器未返回成功，请稍后再试');
    acc.lastRunDate = todayKey(); acc.lastResult = 'fail'; box.write(acc);
    return;
  }

  const reward = (sd.dailyRewardInfo && typeof sd.dailyRewardInfo === 'object') ? sd.dailyRewardInfo : {};
  const rewardName = String(reward.name || reward.prizeName || (reward.points ? reward.points + '积分' : '')).trim();
  let after = null;
  try {
    await sleep(600);
    const re = await post(URL_INIT, initPayload(acc), acc);
    if (codeOf(re.json) === '000000') after = readInit(re.json);
  } catch (e) { log('复查失败：' + e.message); }

  const lines = [];
  if (rewardName) lines.push('获得：' + rewardName);
  if (sd.consecutiveDays != null) lines.push('连续签到：' + sd.consecutiveDays + ' 天');
  if (after) { const s = summary(after); if (s) lines.push(s); }
  notify('签到成功', lines.join('\n') || '签到完成');
  acc.lastRunDate = todayKey(); acc.lastResult = 'signed'; box.write(acc);
}

// ---------- 入口 ----------
if (typeof $response !== 'undefined' && $response) {
  try { captureFromResponse(); } catch (e) { log('登录响应保存失败：' + e.message); }
  $done({});
} else if (typeof $request !== 'undefined' && $request) {
  try { captureFromRequest(); } catch (e) { log('请求保存失败：' + e.message); }
  $done({});
} else {
  run().catch(e => notify('签到异常', e.message)).then(() => $done({}));
}
