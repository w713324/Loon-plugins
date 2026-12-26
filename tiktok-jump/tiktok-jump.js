// 版本日期: 2026-12-26 08:53:00
// TikTok 分享链接跳转证书版：请求层 mock 跳转页 / 短链响应层整页替换，不让真实网页 JS 跑起来抢跳 App Store
// 自动跳转：meta refresh + iframe + a.click + location 多重触发，微信内也尽量自动（微信拦非白名单 scheme，按钮仅作兜底）
(function () {
  var arg = {};
  try { arg = typeof $argument === 'string' ? JSON.parse($argument) : ($argument || {}); } catch (e) {}
  if (arg.enable === false || arg.enable === 'false') { $done({}); return; }

  var ua = '';
  try {
    var rh = ($request && $request.headers) || {};
    ua = rh['User-Agent'] || rh['user-agent'] || '';
  } catch (e) {}
  var inWeChat = /MicroMessenger/i.test(ua);

  function page(id) {
    var scheme = 'snssdk1233://aweme/detail/' + id;
    var s = JSON.stringify(scheme);
    return '<!doctype html><html><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<meta http-equiv="refresh" content="0;url=' + scheme + '">' +
      '<title>正在打开 TikTok…</title></head>' +
      '<body style="font-family:-apple-system;text-align:center;padding-top:38vh;margin:0">' +
      '<a id="go" href="' + scheme + '" style="display:inline-block;background:#000;color:#fff;' +
      'font-size:22px;padding:18px 44px;border-radius:12px;text-decoration:none">在 TikTok 中打开</a>' +
      (inWeChat ? '<p style="color:#888;font-size:15px;margin-top:28px;line-height:1.7">没自动跳时点上面按钮<br>还不行就点右上角 ··· → 在浏览器打开</p>' : '') +
      '<script>(function(){var u=' + s + ';' +
      'try{var f=document.createElement("iframe");f.style.display="none";f.src=u;document.body.appendChild(f);}catch(e){}' +
      'setTimeout(function(){try{document.getElementById("go").click();}catch(e){}},120);' +
      'setTimeout(function(){try{location.href=u;}catch(e){}},350);' +
      '})();</script>' +
      '</body></html>';
  }
  function idFrom(s) {
    if (!s) return null;
    var m = String(s).match(/\/(?:video|photo)\/(\d{10,})/) || String(s).match(/[?&](?:aweme_id|item_id|video_id)=(\d{10,})/);
    return m ? m[1] : null;
  }
  function donePage(id, isRequest) {
    console.log('[TikTok跳转] 命中 id=' + id + (inWeChat ? ' (微信)' : ''));
    var resp = { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, body: page(id) };
    $done(isRequest ? { response: resp } : resp);
  }

  var url = ($request && $request.url) || '';
  var id = idFrom(url);
  var isResponse = (typeof $response !== 'undefined' && !!$response);

  // 短链 vm/vt 与 www/m 的 /t/ 新短链：响应 302 的 Location 里带作品 ID，整页替换
  if (!id && isResponse && $response.headers) {
    var h = $response.headers;
    id = idFrom(h.Location || h.location || '');
    if (id) { donePage(id, false); return; }
  }

  // www/m 作品页：请求层直接 mock，真实网页不加载
  if (id && !isResponse) { donePage(id, true); return; }

  // 兜底：www 响应层整页替换
  if (id) { donePage(id, false); return; }

  $done({});
})();
