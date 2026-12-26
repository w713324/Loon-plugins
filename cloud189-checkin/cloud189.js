// 天翼云盘签到
// 作者：w713324
// 版本日期: 2026-12-26 14:54:19
// 签到接口强制验 Signature（密钥只在登录响应里），所以抓 CK 改为：在 App 里手动签到一次时，
// 保存那次 userSign 请求的完整 url+headers，每天 09:05 原样重放（服务端不严验 Date 新鲜度，已实测）。
// result=1 签到成功，result=-1 今日已签；400 签名失效时提示手动签到一次重新抓取。

const NAME = '天翼云盘签到';
const AUTH_KEY = 'zhu_cloud189_sign_req';

const store = {
  read() { try { return JSON.parse($persistentStore.read(AUTH_KEY) || '{}') || {}; } catch (e) { return {}; } },
  write(v) { $persistentStore.write(JSON.stringify(v), AUTH_KEY); }
};
const log = (s) => console.log('[' + NAME + '] ' + s);
const notify = (sub, body) => { log(sub + (body ? '\n' + body : '')); $notification.post(NAME, sub, body || ''); };

function capture() {
  const url = String($request.url || '');
  if (!/\/mkt\/userSign\.action/i.test(url)) return;
  const headers = {};
  const src = $request.headers || {};
  for (const k of Object.keys(src)) {
    if (/^(host|content-length|connection)$/i.test(k)) continue;
    headers[k] = src[k];
  }
  const old = store.read();
  store.write({ url, headers, savedAt: Date.now() });
  if (!old.url) notify('签到请求已保存', '每天 09:05 自动签到');
  else log('签到请求已更新');
}

function run() {
  const saved = store.read();
  if (!saved.url || !saved.headers) {
    notify('缺少签到请求', '请在天翼云盘 App 里手动签到一次，自动保存完整请求');
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    $httpClient.get({ url: saved.url, headers: saved.headers, node: 'DIRECT' }, (err, resp, data) => {
      if (err) {
        notify('签到失败', String(err).slice(0, 120));
        return resolve();
      }
      const status = resp && resp.status;
      const body = String(data || '');
      const tip = (body.match(/<resultTip>([^<]*)<\/resultTip>/) || [])[1] || '';
      const result = (body.match(/<result>([^<]*)<\/result>/) || [])[1] || '';
      log('HTTP ' + status + ' result=' + result + ' tip=' + tip);
      if (status === 400 || /InvalidSessionKey|sessionSignatureCheck/i.test(body)) {
        notify('签名已失效', '请在 App 里手动签到一次重新抓取');
      } else if (result === '-1') {
        notify('今日已签到', tip || '今天已经签过了');
      } else if (result === '1') {
        notify('签到成功', tip);
      } else {
        // result 不是 1/-1 就不算签上，哪怕带了 tip 也如实报失败，避免假签到
        notify('签到失败', (tip || ('HTTP ' + status + ' ' + body.replace(/<[^>]+>/g, ' ').trim())).slice(0, 120));
      }
      resolve();
    });
  });
}

if (typeof $request !== 'undefined' && $request) {
  try { capture(); } catch (e) { log('保存失败：' + e.message); }
  $done({});
} else {
  run().then(() => $done({}), () => $done({}));
}
