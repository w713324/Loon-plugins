// 彩云天气净化：去广告 + 页面精简（开关自选）
(function () {
  var DEFAULTS = {
    popup: true,      // 会员/一日卡弹窗
    feed_ad: true,    // 首页/地图页广告卡位 AD*
    svip_card: true,  // SVIP 引导卡
    splash: true,     // 开屏/活动位
    ai_tab: false,    // AI 助手入口
    home_icons: false,// 首页活动图标（AQI/主题）
    features: false,  // 运营功能入口
    search_sug: false // 搜索建议
  };
  var cfg = {};
  for (var k in DEFAULTS) cfg[k] = DEFAULTS[k];
  try {
    var arg = (typeof $argument !== "undefined") ? $argument : null;
    if (arg && typeof arg === "object") {
      for (var key in cfg) if (key in arg) cfg[key] = (arg[key] === true || arg[key] === "true");
    } else if (typeof arg === "string" && arg) {
      arg.split("&").forEach(function (pair) {
        var kv = pair.split("=");
        if (kv[0] in cfg) cfg[kv[0]] = (kv[1] === "true");
      });
    }
  } catch (e) {}

  var url = ($request && $request.url) || "";
  var raw = ($response && typeof $response.body === "string") ? $response.body : "";
  if (!raw) { $done({}); return; }

  function b64dec(s) {
    var c = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    var out = [], buf = 0, bits = 0;
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      if (ch === "=") break;
      var v = c.indexOf(ch);
      if (v < 0) continue;
      buf = (buf << 6) | v; bits += 6;
      if (bits >= 8) { bits -= 8; out.push((buf >> bits) & 0xff); }
    }
    var str = "";
    for (var j = 0; j < out.length; j++) str += String.fromCharCode(out[j]);
    try { return decodeURIComponent(escape(str)); } catch (e) { return str; }
  }
  function b64enc(str) {
    var bytes = unescape(encodeURIComponent(str));
    var c = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    var out = "";
    for (var i = 0; i < bytes.length; i += 3) {
      var b0 = bytes.charCodeAt(i);
      var b1 = i + 1 < bytes.length ? bytes.charCodeAt(i + 1) : 0;
      var b2 = i + 2 < bytes.length ? bytes.charCodeAt(i + 2) : 0;
      out += c.charAt(b0 >> 2);
      out += c.charAt(((b0 & 3) << 4) | (b1 >> 4));
      out += i + 1 < bytes.length ? c.charAt(((b1 & 15) << 2) | (b2 >> 6)) : "=";
      out += i + 2 < bytes.length ? c.charAt(b2 & 63) : "=";
    }
    return out;
  }

  var isB64 = raw.trim().charAt(0) !== "{";
  var text = isB64 ? b64dec(raw.trim()) : raw;
  var j = null;
  try { j = JSON.parse(text); } catch (e) { $done({}); return; }
  if (!j || typeof j !== "object") { $done({}); return; }

  var changed = false;

  // 首页弹窗（会员限时优惠 / 一日卡）
  if (cfg.popup && Array.isArray(j.popups)) {
    j.popups = []; changed = true;
    if (Array.isArray(j.actions)) j.actions = [];
    if (Array.isArray(j.results)) j.results = [];
  }

  // 首页/地图页卡片排序：删广告位 AD*
  if (cfg.feed_ad) {
    ["pic_page_card_orders", "map_page_card_orders"].forEach(function (field) {
      if (Array.isArray(j[field])) {
        var before = j[field].length;
        j[field] = j[field].filter(function (c) {
          return !(c && typeof c.name === "string" && /^AD\d+$/i.test(c.name));
        });
        if (j[field].length !== before) changed = true;
      }
    });
  }
  if (cfg.search_sug && Array.isArray(j.search_suggestions)) {
    j.search_suggestions = []; changed = true;
  }

  // 运营功能入口
  if (cfg.features && Array.isArray(j.data) && url.indexOf("/operation/features") >= 0) {
    j.data = []; changed = true;
  }

  // wrapper activity 各活动位
  if (Array.isArray(j.activities)) {
    var typeId = "";
    var m = url.match(/[?&]type_id=([^&]+)/);
    if (m) typeId = m[1];
    if (cfg.splash && /^(A05|A08|W04|P02)$/.test(typeId)) {
      j = { status: "failed" }; changed = true;
    } else if (typeId === "C01" && cfg.svip_card) {
      var b1 = j.activities.length;
      j.activities = j.activities.filter(function (a) {
        return !(a && /svip|identity_tag/.test(a.name || ""));
      });
      if (j.activities.length !== b1) changed = true;
    } else if (typeId === "A03" && cfg.ai_tab) {
      j.activities.forEach(function (a) {
        if (a && a.name === "aichat") { a.feature = false; changed = true; }
      });
    } else if (typeId === "A02" && cfg.home_icons) {
      var b2 = j.activities.length;
      j.activities = j.activities.filter(function (a) {
        return a && a.index_name === "limit";
      });
      if (j.activities.length !== b2) changed = true;
    }
  }

  if (!changed) { $done({}); return; }
  var out = JSON.stringify(j);
  $done({ body: isB64 ? b64enc(out) : out });
})();
