// 哈啰签到
// 作者：w713324
// 版本日期: 2026-12-22 11:44:14
// 打开哈啰 App「福利中心」页自动保存登录参数，每天定时签到 + 开宝箱 + 领限时礼物。

const APP = '哈啰';
const API = 'https://api.hellobike.com/api';
const BOX_TOKEN = 'zhu_hellobike_token';
const BOX_STATE = 'zhu_hellobike_state';
const HEADERS = {
  'Accept': 'application/json, text/plain, */*',
  'Content-Type': 'application/json',
  'Origin': 'https://m.hellobike.com',
  'Referer': 'https://m.hellobike.com/',
  'Accept-Language': 'zh-CN,zh-Hans;q=0.9',
  'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Ariver/1.0.15 NebulaSDK; app=easybike; version=7.0.95 WK RVKType(1) NebulaX/1.0.0'
};

const notify = (sub, body) => { console.log('[' + APP + '签到] ' + sub + (body ? '\n' + body : '')); $notification.post(APP + '签到', sub, body || ''); };
const log = s => console.log('[' + APP + '签到] ' + s);
const today = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
const clock = t => new Date(t + 8 * 3600 * 1000).toISOString().slice(11, 16);

function loadState() {
  let old = {};
  try { old = JSON.parse($persistentStore.read(BOX_STATE) || '{}') || {}; } catch (e) { old = {}; }
  const fresh = { day: today(), signed: false, sign: 0, streak: '', boxN: 0, box: 0, boxNext: 0, boxDone: false, giftN: 0, giftNext: 0, warned: !!old.warned };
  return old.day === fresh.day ? Object.assign(fresh, old) : fresh;
}
const saveState = st => $persistentStore.write(JSON.stringify(st), BOX_STATE);

function capture() {
  const h = $request.headers || {};
  const token = Object.keys(h).filter(k => k.toLowerCase() === 'token').map(k => h[k])[0];
  if (!token) { log('抓 CK 失败：请求头里没有 token'); return; }
  if ($persistentStore.read(BOX_TOKEN) === token) { log('CK 未变化'); return; }
  $persistentStore.write(token, BOX_TOKEN);
  const st = loadState(); st.warned = false; saveState(st);
  notify('CK 获取成功', '每天 09:50 自动签到，可关掉自动抓取 CK');
}

function call(token, action, extra) {
  const body = Object.assign({ from: 'h5', systemCode: 61, platform: 4, version: '7.0.95', action: action, token: token }, extra || {});
  return new Promise(resolve => {
    $httpClient.post({ url: API + '?' + action, headers: Object.assign({ token: token }, HEADERS), body: JSON.stringify(body) },
      (err, resp, data) => {
        if (err) { log(action + ' 请求失败：' + err); return resolve(null); }
        try { resolve(JSON.parse(data)); } catch (e) { log(action + ' 响应解析失败：' + String(data).slice(0, 200)); resolve(null); }
      });
  });
}

function authFailed(r, st) {
  if (!r || String(r.code) !== '103') return false;
  if (!st.warned) {
    st.warned = true; saveState(st);
    notify('CK 已失效', '登录信息已失效，请打开哈啰 App「福利中心」页重新抓取');
  } else log('CK 已失效（已提醒过）');
  return true;
}

async function run() {
  const token = $persistentStore.read(BOX_TOKEN);
  if (!token) { notify('需要获取 CK', '打开哈啰 App「福利中心」页自动保存'); return; }
  const st = loadState();
  const now = Date.now();
  const lines = [];
  let signedNow = false;

  if (!st.signed) {
    const r = await call(token, 'common.welfare.sign', { newWelfare: true });
    if (authFailed(r, st)) return;
    const d = (r && r.code === 0 && r.data) || null;
    if (!d) {
      const m = r ? (r.msg || ('code=' + r.code)) : '无响应';
      log('签到失败：' + JSON.stringify(r).slice(0, 300));
      notify('签到失败', '每日签到：' + m);
      return;
    }
    st.signed = true;
    st.streak = ((String(d.title || '').match(/连签(\d+)天/) || [])[1]) || '';
    if (d.doSignThisTime) {
      st.sign = Number(d.bountyCountToday) || 0;
      signedNow = true;
      lines.push('每日签到：+' + st.sign + ' 奖励金' + (st.streak ? '（已连签 ' + st.streak + ' 天）' : ''));
    } else lines.push('每日签到：今日已签');
  } else lines.push('每日签到：今日已签' + (st.sign ? '（+' + st.sign + ' 奖励金）' : ''));

  if (now >= st.boxNext && !st.boxDone) {
    const q = await call(token, 'common.welfare.query.treasure.box', {});
    if (authFailed(q, st)) { saveState(st); return; }
    const b = (q && q.code === 0 && q.data) || null;
    if (!b) { log('宝箱查询失败：' + JSON.stringify(q).slice(0, 300)); lines.push('宝箱：查询失败'); }
    else if (!b.show || b.todayOpenCount >= b.maxDailyCount) { st.boxDone = true; lines.push('宝箱：今天已开满 ' + b.todayOpenCount + ' 次'); }
    else if (b.status === 'AVAILABLE') {
      const o = await call(token, 'common.welfare.open.treasure.box', { boxType: 1 });
      if (authFailed(o, st)) { saveState(st); return; }
      const od = (o && o.data) || {};
      if (o && o.code === 0 && od.success) {
        st.boxN += 1; st.box += Number(od.rewardAmount) || 0;
        st.boxNext = Number(od.nextAvailableTime) || now + 5 * 60 * 1000;
        lines.push('宝箱：+' + od.rewardAmount + ' 奖励金（今天第 ' + od.todayOpenCount + ' 次）');
      } else { log('宝箱没开成：' + JSON.stringify(o).slice(0, 300)); st.boxNext = now + 5 * 60 * 1000; lines.push('宝箱：没开成，稍后再试'); }
    } else { st.boxNext = Number(b.nextAvailableTime) || now + 5 * 60 * 1000; lines.push('宝箱：冷却中，' + clock(st.boxNext) + ' 可开'); }
  } else if (st.boxDone) lines.push('宝箱：今天已开满');
  else lines.push('宝箱：冷却中，' + clock(st.boxNext) + ' 可开');

  if (now >= st.giftNext) {
    const g = await call(token, 'common.welfare.banner.gift', {});
    if (authFailed(g, st)) { saveState(st); return; }
    if (g && g.code === 0 && g.data && g.data.nextCycleStartTime) {
      st.giftN += 1; st.giftNext = Number(g.data.nextCycleStartTime);
      lines.push('限时礼物：已领取，下一轮 ' + clock(st.giftNext));
    } else if (g && g.code === 0) { st.giftNext = now + 5 * 60 * 1000; lines.push('限时礼物：还没到下一轮'); }
    else { log('限时礼物失败：' + JSON.stringify(g).slice(0, 300)); st.giftNext = now + 5 * 60 * 1000; lines.push('限时礼物：领取失败'); }
  } else lines.push('限时礼物：下一轮 ' + clock(st.giftNext));

  saveState(st);

  const p = await call(token, 'user.taurus.pointInfo', { pointType: 1 });
  const pd = (p && p.code === 0 && p.data) || null;
  if (pd) lines.push('奖励金余额：' + pd.points + '（¥' + pd.amount + '）');
  if (st.boxN || st.giftN) lines.push('今天累计：' + [st.boxN ? '宝箱 ' + st.boxN + ' 次 +' + st.box : '', st.giftN ? '限时礼物 ' + st.giftN + ' 次' : ''].filter(Boolean).join(' · '));

  notify(signedNow ? '签到成功' : '今日已签到', lines.join('\n'));
}

if (typeof $request !== 'undefined' && $request && $request.url && /api\.hellobike\.com\/api\?common\.welfare\./.test($request.url)) {
  try { capture(); } catch (e) { log('抓 CK 异常：' + e.message); }
  $done({});
} else {
  run().catch(e => notify('签到异常', e.message)).then(() => $done({}));
}
