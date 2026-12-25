// 版本日期: 2026-12-25 09:35:00
// TikTok 分享链接跳转证书版：请求层 mock 跳转页 / 短链响应层整页替换，不让真实网页 JS 跑起来抢跳 App Store
(function () {
  var arg = {};
  try { arg = typeof $argument === 'string' ? JSON.parse($argument) : ($argument || {}); } catch (e) {}
  if (arg.enable === false || arg.enable === 'false') { $done({}); return; }

  function page(id) {
    var scheme = 'snssdk1233://aweme/detail/' + id;
    return '<!doctype html><html><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<meta http-equiv="refresh" content="0;url=' + scheme + '">' +
      '<title>正在打开 TikTok…</title></head>' +
      '<body style="font-family:-apple-system;text-align:center;padding-top:40vh">' +
      '<a href="' + scheme + '" style="font-size:20px">在 TikTok 中打开</a>' +
      '<script>location.href=' + JSON.stringify(scheme) + ';</script>' +
      '</body></html>';
  }
  function idFrom(s) {
    if (!s) return null;
    var m = String(s).match(/\/(?:video|photo)\/(\d{10,})/) || String(s).match(/[?&](?:aweme_id|item_id|video_id)=(\d{10,})/);
    return m ? m[1] : null;
  }

  var url = ($request && $request.url) || '';
  var id = idFrom(url);

  // 短链 vm/vt：响应 302 的 Location 里带作品 ID，整页替换
  if (!id && typeof $response !== 'undefined' && $response && $response.headers) {
    var h = $response.headers;
    id = idFrom(h.Location || h.location || '');
    if (id) {
      console.log('[TikTok跳转] 短链命中 id=' + id);
      $done({ status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, body: page(id) });
      return;
    }
  }

  // www/m 作品页：请求层直接 mock，真实网页不加载
  if (id && (typeof $response === 'undefined' || !$response)) {
    console.log('[TikTok跳转] 作品页命中 id=' + id);
    $done({ response: { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, body: page(id) } });
    return;
  }

  // 兜底：www 响应层整页替换
  if (id) {
    console.log('[TikTok跳转] 响应层命中 id=' + id);
    $done({ status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, body: page(id) });
    return;
  }

  $done({});
})();
