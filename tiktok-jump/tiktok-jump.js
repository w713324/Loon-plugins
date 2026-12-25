// 版本日期: 2026-12-25 23:09:23
// TikTok 分享链接跳转证书版：请求层 mock 跳转页 / 短链响应层整页替换，不让真实网页 JS 跑起来抢跳 App Store
// 自动跳转：meta refresh + iframe + a.click + location 多重触发，微信内也尽量自动（微信拦非白名单 scheme，纯空白页无可见文字）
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
      '<title></title></head>' +
      '<body style="margin:0;background:#fff">' +
      '<a id="go" href="' + scheme + '" style="display:none"></a>' +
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
