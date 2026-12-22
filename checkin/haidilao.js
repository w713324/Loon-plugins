// 海底捞签到
// 作者：w713324
// 版本日期: 2026-12-22 11:44:14
// 打开微信「海底捞」小程序签到页自动保存登录参数，每天定时签到，支持多账号。

const APP = '海底捞';
const BASE = 'https://superapp-public.kiwa-tech.com/activity/wxapp/signin/';
const BOX = 'zhu_haidilao_tokens';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.49 NetType/WIFI Language/zh_CN miniProgram/wx1ddeb67115f30d1a';

const notify = (sub, body) => { console.log('[' + APP + '签到] ' + sub + (body ? '\n' + body : '')); $notification.post(APP + '签到', sub, body || ''); };
const log = s => console.log('[' + APP + '签到] ' + s);
const load = () => { try { return JSON.parse($persistentStore.read(BOX) || '[]') || []; } catch (e) { return []; } };
const save = v => $persistentStore.write(JSON.stringify(v), BOX);

function capture() {
  const h = $request.headers || {};
  const token = Object.keys(h).filter(k => k.toLowerCase() === '_haidilao_app_token').map(k => h[k])[0];
  if (!token) { log('抓 CK 失败：请求头里没有 _haidilao_app_token'); return; }
  const list = load();
  if (list.indexOf(token) >= 0) { log('CK 未变化'); return; }
  list.push(token); save(list);
  notify('CK 获取成功', '已添加账号（共 ' + list.length + ' 个），每天 10:00 自动签到，可关掉自动抓取 CK');
}

function post(token, path, body) {
  return new Promise(resolve => {
    $httpClient.post({
      url: BASE + path,
      headers: {
        'Accept': 'application/json, text/plain, */*',
        'Content-Type': 'application/json',
        'User-Agent': UA,
        'reqtype': 'APPH5',
        'deviceid': 'null',
        '_haidilao_app_token': token,
        'Origin': 'https://superapp-public.kiwa-tech.com',
        'Referer': 'https://superapp-public.kiwa-tech.com/app-sign-in/?SignInToken=' + token + '&source=MiniApp'
      },
      body: body
    }, (err, resp, data) => {
      if (err) { log(path + ' 请求失败：' + err); return resolve(null); }
      try { resolve(JSON.parse(data)); } catch (e) { log(path + ' 响应解析失败：' + String(data).slice(0, 200)); resolve(null); }
    });
  });
}

async function signOne(token) {
  const r = await post(token, 'signin', JSON.stringify({ signinSource: 'MiniApp' }));
  if (!r) return '签到无响应';
  if (r.code === 'unauthorized' || /token|登录|未授权/i.test(r.msg || '')) return '登录已失效，请重进小程序签到页抓 CK';
  if (r.success !== true) { log('签到失败：' + JSON.stringify(r).slice(0, 300)); return '签到失败：' + (r.msg || ('code=' + r.code)); }
  const list = (r.data && r.data.signinQueryDetailList) || [];
  const today = list.find(x => x.currentOr === 1);
  let line;
  if (today && today.dailySigninStatus === 1) line = '今日已签';
  else if (today) line = '签到成功，+' + (today.fragment || 0) + ' 碎片，连签 ' + (today.daysSeries || 0) + ' 天';
  else line = '签到成功';
  const f = await post(token, 'queryFragment', '');
  if (f && f.success === true && f.data && f.data.total !== undefined) line += '，当前共 ' + f.data.total + ' 碎片';
  else log('碎片查询失败：' + JSON.stringify(f).slice(0, 300));
  return line;
}

async function run() {
  const list = load();
  if (!list.length) { notify('需要获取 CK', '打开微信「海底捞」小程序签到页自动保存'); return; }
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const line = await signOne(list[i]);
    out.push((list.length > 1 ? '账号' + (i + 1) + '：' : '') + line);
  }
  notify('签到完成', out.join('\n'));
}

if (typeof $request !== 'undefined' && $request && $request.url && /superapp-public\.kiwa-tech\.com\/activity\/wxapp\/signin\//.test($request.url)) {
  try { capture(); } catch (e) { log('抓 CK 异常：' + e.message); }
  $done({});
} else {
  run().catch(e => notify('签到异常', e.message)).then(() => $done({}));
}
