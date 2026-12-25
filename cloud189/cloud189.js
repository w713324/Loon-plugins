// 天翼云盘签到
// 作者：w713324
// 版本日期: 2026-12-25 15:20:00
// 打开天翼云盘 App 一次自动保存登录态（SessionKey），每天 09:05 自动签到领空间。
// 签到接口 mkt/userSign.action，响应 XML，resultTip 为奖励文案。

const NAME = '天翼云盘签到';
const AUTH_KEY = 'zhu_cloud189_auth';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';

const store = {
  read() { try { return JSON.parse($persistentStore.read(AUTH_KEY) || '{}') || {}; } catch (e) { return {}; } },
  write(v) { $persistentStore.write(JSON.stringify(v), AUTH_KEY); }
};
const log = (s) => console.log('[' + NAME + '] ' + s);
const notify = (sub, body) => { log(sub + (body ? '\n' + body : '')); $notification.post(NAME, sub, body || ''); };

function header(headers, name) {
  if (!headers) return '';
  for (const k of Object.keys(headers)) {
    if (k.toLowerCase() === name) return headers[k];
  }
  return '';
}

function capture() {
  const sk = header($request.headers, 'sessionkey');
  if (!sk) return;
  const old = store.read();
  const q = {};
  const qs = String($request.url || '').split('?')[1] || '';
  qs.split('&').forEach(p => {
    const i = p.indexOf('=');
    if (i > 0) q[p.slice(0, i)] = decodeURIComponent(p.slice(i + 1));
  });
  const auth = {
    sessionkey: sk,
    clientSn: q.clientSn || old.clientSn || '',
    version: q.version || old.version || '12.0.0',
    osVersion: q.osVersion || old.osVersion || '18.7'
  };
  store.write(auth);
  if (old.sessionkey !== sk) notify('CK 已保存', '每天 09:05 自动签到');
  else log('CK 已更新');
}

function uuid() {
  return 'xxxxxxxxxxxx4xxxyxxxxxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0;
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
  }).toUpperCase();
}

function run() {
  const auth = store.read();
  if (!auth.sessionkey) {
    notify('缺少 CK', '请打开天翼云盘 App 一次自动保存登录态');
    return Promise.resolve();
  }
  const params = [
    'clientType=TELEIPHONE',
    'version=' + encodeURIComponent(auth.version || '12.0.0'),
    'model=iPhone',
    'osFamily=iOS',
    'osVersion=' + encodeURIComponent(auth.osVersion || '18.7')
  ];
  if (auth.clientSn) params.push('clientSn=' + encodeURIComponent(auth.clientSn));
  const url = 'https://api.cloud.189.cn/mkt/userSign.action?' + params.join('&');
  const headers = {
    'SessionKey': auth.sessionkey,
    'X-Request-ID': uuid(),
    'Date': new Date().toUTCString(),
    'Accept': '*/*',
    'Accept-Language': 'zh-cn',
    'User-Agent': UA
  };
  return new Promise((resolve) => {
    $httpClient.get({ url, headers }, (err, resp, data) => {
      if (err) {
        notify('签到失败', String(err).slice(0, 120));
        return resolve();
      }
      const body = String(data || '');
      const tip = (body.match(/<resultTip>([^<]*)<\/resultTip>/) || [])[1] || '';
      const result = (body.match(/<result>([^<]*)<\/result>/) || [])[1] || '';
      log('HTTP ' + (resp && resp.status) + ' result=' + result + ' tip=' + tip);
      if (tip) {
        notify(/已签|重复/.test(tip) ? '今日已签到' : '签到成功', tip);
      } else if (/session|登录|失效|invalid/i.test(body)) {
        notify('CK 已失效', '请打开天翼云盘 App 一次重新保存登录态');
      } else {
        notify('签到失败', ('HTTP ' + (resp && resp.status) + ' ' + body.replace(/<[^>]+>/g, ' ').trim()).slice(0, 120));
      }
      resolve();
    });
  });
}

if (typeof $request !== 'undefined' && $request) {
  try { capture(); } catch (e) { log('CK 保存失败：' + e.message); }
  $done({});
} else {
  run().then(() => $done({}), () => $done({}));
}
