// QQ音乐签到
// 作者：w713324
// 版本日期: 2026-12-22 11:44:14
// 打开 QQ 音乐「我的 / 会员 / 每日签到」或「金币中心 / 每日签到」自动保存登录参数，每天定时签到。

const APP = 'QQ音乐';
const API = 'https://u.y.qq.com/cgi-bin/musicu.fcg';
const BOX = 'zhu_qqmusic_account';
const COIN_ACT = 'Z25hHGi';
const COIN_SCENE = '2';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';

const box = {
  read() { try { const v = $persistentStore.read(BOX); return v ? JSON.parse(v) : null; } catch (e) { return null; } },
  write(v) { $persistentStore.write(JSON.stringify(v), BOX); }
};
const notify = (sub, body) => { console.log('[' + APP + '签到] ' + sub + (body ? '\n' + body : '')); $notification.post(APP + '签到', sub, body || ''); };
const log = s => console.log('[' + APP + '签到] ' + s);

function cookieString(headers) {
  return Object.keys(headers || {}).filter(k => k.toLowerCase() === 'cookie')
    .map(k => String(headers[k]).replace(/^cookie:\s*/i, '')).join('; ');
}
function pick(cookie, name) {
  const m = new RegExp('(?:^|[;\\s])' + name + '=([^;\\s]+)').exec(cookie);
  return m ? m[1] : '';
}

function capture() {
  const cookie = cookieString($request.headers);
  const authst = pick(cookie, 'qm_keyst');
  const uin = pick(cookie, 'uin').replace(/^o/, '');
  if (!authst || !uin) { log('抓 CK 失败：请求里缺 qm_keyst 或 uin'); return; }
  const old = box.read() || {};
  const acc = {
    uin: uin, authst: authst,
    refresh_key: pick(cookie, 'refresh_key') || old.refresh_key || '',
    login_type: pick(cookie, 'tmeLoginType') || old.login_type || '1',
    ts: Date.now()
  };
  const changed = old.authst !== acc.authst || old.uin !== acc.uin;
  box.write(acc);
  if (changed) notify('CK 获取成功', '每天 09:20 自动签到，可关掉自动抓取 CK');
  else log('CK 未变化');
}

function post(body) {
  return new Promise(resolve => {
    $httpClient.post({ url: API, headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': UA }, body: JSON.stringify(body) },
      (err, resp, data) => {
        if (err) { log('请求失败：' + err); return resolve(null); }
        try { resolve(JSON.parse(data)); } catch (e) { log('响应解析失败：' + String(data).slice(0, 200)); resolve(null); }
      });
  });
}
const comm = acc => ({ uin: Number(acc.uin), authst: acc.authst, mina: 1, appid: 'wxada7aab80ba27074', ct: 29, cv: 0, format: 'json' });

async function refresh(acc) {
  if (!acc.refresh_key) { log('无 refresh_key，跳过续期'); return; }
  const res = await post({
    comm: { ct: 24, cv: 0, format: 'json', tmeAppID: 'qqmusic', tmeLoginType: acc.login_type || '1', uin: Number(acc.uin), authst: acc.authst },
    req1: { module: 'music.login.LoginServer', method: 'Login', param: { str_musicid: acc.uin, musicid: Number(acc.uin), musickey: acc.authst, refresh_key: acc.refresh_key, loginMode: 2 } }
  });
  const data = res && res.req1 && res.req1.data;
  if (res && res.code === 0 && res.req1.code === 0 && data && data.musickey) {
    acc.authst = data.musickey;
    if (data.refresh_key) acc.refresh_key = data.refresh_key;
    acc.ts = Date.now(); box.write(acc); log('登录态已续期');
  } else log('续期失败，用库存登录态继续');
}

async function lvzSign(acc, lines) {
  const res = await post({ comm: comm(acc), req_0: { module: 'music.lvz.MuFest13TaskSvr', method: 'EveryDaySignLvzScore', param: { Uin: acc.uin, Cmd: 'get' } } });
  if (!res) { lines.push('绿钻成长值签到无响应'); return false; }
  const r0 = res.req_0 || {}, data = r0.data || {};
  if (res.code !== 0 || (r0.code !== 0 && data.Ret === undefined)) {
    lines.push('绿钻签到失败，登录态可能失效（code=' + res.code + '），请重进每日签到页抓 CK');
    return false;
  }
  if (data.Ret === 0) lines.push('绿钻成长值签到成功' + (data.Info && data.Info.Score ? '：+' + data.Info.Score : ''));
  else if (data.Ret === 20019 || /已.*领取|已签|重复/.test(data.Msg || '')) lines.push('绿钻成长值今日已签');
  else lines.push('绿钻成长值已处理（Ret=' + data.Ret + '）' + (data.Msg ? '：' + data.Msg : ''));
  return true;
}

async function coinState(acc) {
  const res = await post({
    comm: comm(acc),
    req_0: { module: 'music.actCenter.ActCenterSignNewSvr', method: 'GetSignInSummary', param: { ActID: COIN_ACT } },
    req_1: { module: 'music.actCenter.ActCenterSignNewSvr', method: 'GetSignInTaskList', param: { ActID: COIN_ACT, ScenesID: COIN_SCENE } }
  });
  const s = res && res.req_0, t = res && res.req_1;
  if (!res || res.code !== 0 || !s || s.code !== 0 || !t || t.code !== 0 || !s.data || s.data.retCode !== 0 || !t.data || t.data.retCode !== 0) return null;
  return { info: t.data.Info || s.data.Info || {}, tasks: ((t.data.TaskListInfo || {}).TaskList || {}).ContinueTaskList || {} };
}

async function coinSign(acc, lines) {
  let state = await coinState(acc);
  if (!state) { lines.push('金币中心状态查询失败'); return; }
  let signedNow = false;
  if (!state.info.IsSignIn) {
    const res = await post({ comm: comm(acc), req_0: { module: 'music.actCenter.ActCenterSignNewSvr', method: 'SignIn', param: { ActID: COIN_ACT, ScenesID: COIN_SCENE } } });
    const r = res && res.req_0, d = r && r.data;
    if (!res || res.code !== 0 || !r || r.code !== 0 || !d || d.retCode !== 0 || !d.Info || !d.Info.IsSignIn) {
      lines.push('金币中心签到失败（code=' + (r ? r.code : '?') + '，ret=' + (d ? d.retCode : '?') + '）'); return;
    }
    signedNow = true;
    state = await coinState(acc);
    if (!state) { lines.push('金币中心签到成功，状态复查失败'); return; }
  }
  const day = Number(state.info.ContinueSignInCount || 0);
  const task = Object.values(state.tasks).find(x => x && x.State === 2) || state.tasks[String(day)];
  const prize = task && Array.isArray(task.PrizeList) ? task.PrizeList[0] : null;
  const reward = prize ? (prize.Name ? '（' + prize.Name + '）' : prize.Value ? '（+' + prize.Value + ' 金币）' : '') : '';
  if (task && task.State === 2) {
    const res = await post({ comm: comm(acc), req_0: { module: 'music.actCenter.ActCenterSignNewSvr', method: 'AwardPrize', param: { ActID: COIN_ACT, TaskID: task.ID } } });
    const r = res && res.req_0, d = r && r.data;
    if (res && res.code === 0 && r && r.code === 0 && d && (d.retCode === 0 || d.retCode === 100004))
      lines.push((signedNow ? '金币中心签到成功' : '金币中心奖励已领取') + reward);
    else lines.push('金币中心已签到，领奖失败（code=' + (r ? r.code : '?') + '，ret=' + (d ? d.retCode : '?') + '）');
  } else if (state.info.IsSignIn) lines.push('金币中心今日已签' + reward);
  else lines.push('金币中心签到状态未确认');
}

async function run() {
  const acc = box.read();
  if (!acc || !acc.authst || !acc.uin) { notify('需要获取 CK', '打开 QQ 音乐「我的 / 会员 / 每日签到」页自动保存'); return; }
  await refresh(acc);
  const lines = [];
  const ok = await lvzSign(acc, lines);
  await coinSign(acc, lines);
  notify(ok ? '签到完成' : '签到异常', lines.join('\n'));
}

if (typeof $request !== 'undefined' && $request && $request.url && /musics\.fcg/.test($request.url)) {
  try { capture(); } catch (e) { log('抓 CK 异常：' + e.message); }
  $done({});
} else {
  run().catch(e => notify('签到异常', e.message)).then(() => $done({}));
}
