// 京东去广告
// 版本日期: 2026-12-21 13:47:59
// 作者: w713324
(function () {
  var args = {};
  try { args = typeof $argument === 'object' ? $argument : JSON.parse($argument || '{}'); } catch (e) { args = {}; }
  function on(k, d) { return args[k] === undefined ? d : !!args[k]; }
  var url = $request.url;
  var fn = (url.match(/functionId=([^&]+)/) || [])[1] || '';
  var body = $response.body || '';
  var isB64 = false, obj = null;
  try { obj = JSON.parse(body); } catch (e) {
    try { obj = JSON.parse(decodeURIComponent(escape(atob(body)))); isB64 = true; } catch (e2) {}
  }
  if (!obj || typeof obj !== 'object') { $done({}); return; }
  var changed = false;
  function emptyData() { if (obj.data !== undefined) { obj.data = Array.isArray(obj.data) ? [] : {}; changed = true; } }
  if (fn === 'start' && on('splash', true)) {
    obj.images = []; obj.countdown = 0; obj.showTimesDaily = 0; changed = true;
  } else if ((fn === 'homeAreaPop' || fn === 'videoHb_newCustomerHbLayer') && on('popup', true)) {
    emptyData();
  } else if ((fn === 'cornerCarousel' || fn === 'getBubbleInfo' || fn === 'hourOrder_entrance_bubble') && on('bubble', true)) {
    emptyData(); if (obj.result !== undefined) { obj.result = Array.isArray(obj.result) ? [] : {}; changed = true; }
  } else if ((fn === 'resources_delivery' || fn === 'universalResourceDetail' || fn === 'universalResourceAvailable') && on('resource', true)) {
    emptyData();
  } else if (fn === 'welcomeHome' && on('popup', true)) {
    if (obj.popMessage) { obj.popMessage = 0; changed = true; }
  } else if (fn === 'personinfoBusiness' && on('mine', true)) {
    if (Array.isArray(obj.floors)) { var before=obj.floors.length; obj.floors=obj.floors.filter(function(f){return !/banner|activity|promo|ad_|advert|member|plus/i.test(JSON.stringify(f).slice(0,300));}); if(obj.floors.length!==before) changed=true; }
  } else if (fn === 'jdDiscoveryFloorWithList' && on('discovery', true)) {
    if (obj.indexBanner && obj.indexBanner.length) { obj.indexBanner=[]; changed=true; }
    if (obj.backgroundImg) { obj.backgroundImg=''; changed=true; }
    if (obj.backgroundImgConfig) { obj.backgroundImgConfig.backgroundImg=''; obj.backgroundImgConfig.backgroundImgBlack=''; changed=true; }
  } else if (fn === 'searchBoxWord' && on('search', true)) {
    obj={}; changed=true;
  } else if ((fn === 'barrageQuery' || fn === 'video_authorLiveInfo') && on('barrage', true)) {
    if (obj.result !== undefined) { obj.result={}; changed=true; } emptyData();
  }
  if (!changed) { $done({}); return; }
  var out = JSON.stringify(obj);
  if (isB64) out = btoa(unescape(encodeURIComponent(out)));
  $done({ body: out });
})();
