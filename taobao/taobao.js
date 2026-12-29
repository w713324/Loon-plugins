// 淘宝去广告
// 版本日期: 2026-12-29 10:05:19
// 作者: w713324
// 说明: 按 mtop 接口名分场景清理响应里的广告/营销模块。响应可能是普通 JSON、
//       内嵌 JSON 字符串或流式 data: 行，三种都处理；解析不了就原样放行。
//       Loon 版开关经 $argument 传入；QX 版无开关，全部按默认开（闪购频道默认保留）。

(function () {
  var url = ($request && $request.url) || "";
  var lower = url.toLowerCase();
  var args = (typeof $argument !== "undefined" && $argument) || {};

  function on(name, dflt) {
    var v = args[name];
    if (v === undefined || v === null) return dflt;
    if (typeof v === "string") return v === "true" || v === "1";
    return !!v;
  }

  // ---------- 请求阶段：非首页推荐瀑布流直接回空，不等它加载 ----------
  if (typeof $response === "undefined" || !$response) {
    var reqBody = ($request && typeof $request.body === "string") ? $request.body : "";
    var decoded = reqBody;
    try { if (decoded.indexOf("%") >= 0) decoded = decodeURIComponent(decoded); } catch (e) {}
    var nonHome = /recommend_(orderlist|orderdetail|paysuccess|pay_success|collection|cart|my_taobao|waitpay)/i.test(decoded);
    if (on("waterfall", true) && lower.indexOf("mtop.relationrecommend.newfacerecommend.recommend") >= 0 && nonHome) {
      var empty = JSON.stringify({ api: "mtop.relationrecommend.newfacerecommend.recommend", v: "1.0", ret: ["SUCCESS::调用成功"], data: {} });
      if (typeof $task !== "undefined") {
        $done({ status: "HTTP/1.1 200 OK", headers: { "Content-Type": "application/json;charset=UTF-8" }, body: empty });
      } else {
        $done({ response: { status: 200, headers: { "Content-Type": "application/json;charset=UTF-8" }, body: empty } });
      }
      return;
    }
    // QX 版靠这里改请求头（Loon 版在插件里用 header-replace/header-del 完成）
    var headers = ($request && $request.headers) || null;
    if (headers && lower.indexOf("/gw/") >= 0) {
      var out = {};
      Object.keys(headers).forEach(function (k) {
        var lk = k.toLowerCase();
        if (lk === "available-dictionary" || lk === "x-zstd") return;
        out[k] = lk === "accept-encoding" ? "gzip" : headers[k];
      });
      out["Accept-Encoding"] = "gzip";
      $done({ headers: out });
      return;
    }
    $done({});
    return;
  }

  // ---------- 场景判定 ----------
  function sceneOf(u) {
    if (/wireless\.home\.|newface\.(awesome|stream)|relationrecommend\.newfacerecommend/.test(u)) return "home";
    if (/reborn\.mclaren|mclaren\.menue|volvo\.mytaobao/.test(u)) return "mine";
    if (/detail\.data\.get/.test(u)) return "detail";
    if (/newbuy\.data|trade\.order\.build/.test(u)) return "buy";
    if (/trade\.(query|update)\.bag/.test(u)) return "cart";
    if (/receipt\.rendersimplepaysuccess/.test(u)) return "pay";
    if (/wirelessrecommend\.recommend/.test(u)) return "waterfall";
    if (/alimp\.bentley\.msg|bentley\.plugin\.account/.test(u)) return "msg";
    if (/shot\.resources\.load|regera\.searchbar|upp\.service\.gateway|mp\.ucp\.forward/.test(u)) return "search";
    if (/guge\.guangguang\.redpoint/.test(u)) return "badge";
    if (/alsc\.|eleme|waimai-guide/.test(u)) return "shangou";
    if (/imba\.sync\.rebase/.test(u)) return "home";
    return "general";
  }
  var scene = sceneOf(lower);

  var sceneSwitch = {
    home: "home_clean", mine: "mine_clean", detail: "detail_clean",
    buy: "buy_clean", cart: "waterfall", pay: "waterfall",
    waterfall: "waterfall", msg: "msg_clean", search: "search_clean",
    badge: "badge_clean", shangou: "shangou_clean", general: "home_clean"
  };
  if (!on(sceneSwitch[scene] || "home_clean", true)) { $done({}); return; }

  // ---------- 顶栏频道 ----------
  var TAB_SWITCH = [
    ["tab_hide_shangou", ["闪购"], false],
    ["tab_hide_guobu", ["国补"], true],
    ["tab_hide_double12", ["双12", "双11", "大促"], true],
    ["tab_hide_fliggy", ["飞猪"], true],
    ["tab_hide_chuanda", ["穿搭"], true],
    ["tab_hide_jujia", ["居家"], true],
    ["tab_hide_meishi", ["美食"], true],
    ["tab_hide_shuma", ["数码"], true],
    ["tab_hide_xinpin", ["新品"], true],
    ["tab_hide_yundong", ["运动"], true],
    ["tab_hide_meizhuang", ["美妆"], true],
    ["tab_hide_huwai", ["户外"], true],
    ["tab_hide_muying", ["母婴"], true],
    ["tab_hide_qiche", ["汽车"], true],
    ["tab_hide_yuanchandi", ["原产地"], true],
    ["tab_hide_shepin", ["奢品"], true],
    ["tab_hide_chaowan", ["潮玩"], true],
    ["tab_hide_shuangdan", ["双旦"], true],
    ["tab_hide_chongwu", ["宠物"], true],
    ["tab_hide_chaojilijian", ["超级立减"], true],
    ["tab_hide_shengqianzhou", ["省钱周"], true]
  ];
  var TAB_KEEP = ["推荐", "关注", "首页", "视频", "直播", "同城", "发现", "精选"];
  var knownTabTitles = TAB_KEEP.slice();
  TAB_SWITCH.forEach(function (t) { knownTabTitles = knownTabTitles.concat(t[1]); });

  function tabTitle(item) {
    if (!item || typeof item !== "object") return "";
    var v = item.title || item.name || item.tabName || item.showText || item.text || "";
    return typeof v === "string" ? v.trim() : "";
  }
  function looksLikeTab(item) {
    if (!item || typeof item !== "object" || !tabTitle(item)) return false;
    var s = JSON.stringify(item).toLowerCase();
    return s.indexOf("pindao") >= 0 || "tabId" in item || "channelId" in item ||
           "tabType" in item || "categoryId" in item || /"type"\s*:\s*"tab/.test(s);
  }
  function dropTab(item) {
    var title = tabTitle(item);
    for (var i = 0; i < TAB_SWITCH.length; i++) {
      var names = TAB_SWITCH[i][1];
      for (var j = 0; j < names.length; j++) {
        if (title === names[j] || title.indexOf(names[j]) === 0) {
          return on(TAB_SWITCH[i][0], TAB_SWITCH[i][2]);
        }
      }
    }
    if (on("tab_hide_unknown", true) && knownTabTitles.indexOf(title) < 0) return true;
    return false;
  }

  // ---------- 模块识别 ----------
  function identOf(item) {
    if (!item || typeof item !== "object") return "";
    var parts = [];
    ["moduleName", "name", "type", "template", "templateName", "bizChannel",
     "id", "key", "title", "showText", "displayText", "cardType", "componentName"]
      .forEach(function (k) {
        if (typeof item[k] === "string") parts.push(item[k]);
      });
    return parts.join(" ").toLowerCase();
  }

  var AD_WORDS = ["advert", "marketing", "bigsales", "zhuhuichang", "super_subsidy",
    "newadvertisingslot", "channel_banner", "brand_banner", "recommend_banner",
    "promotioncard", "conditionsalecard", "market_activity", "bonus", "couponfloat",
    "floatbar", "float_bar", "bottomfloat", "detail3float", "poplayer", "popup",
    "backhomeextpop", "close_retention_bubble", "retentionbubble"];
  var KINGKONG_WORDS = ["kingkong", "gongge", "icon_slider", "icon_convert_slide",
    "slider_icons", "miniapp_xsd"];
  var WATERFALL_WORDS = ["guessyoulike", "guess_you_like", "toppicks", "top picks",
    "recommend_gongge", "shunshoumai", "顺手买", "看了又看", "你可能还喜欢",
    "猜你喜欢", "为你推荐"];
  var SEARCH_WORDS = ["hotword", "hot_word", "rank_card", "searchdoor", "搜索发现",
    "热搜", "大家都在搜"];
  var AI_WORDS = ["ai购物助手", "ai助手", "ai陪你逛"];

  function hasAny(s, words) {
    for (var i = 0; i < words.length; i++) if (s.indexOf(words[i]) >= 0) return true;
    return false;
  }

  function dropItem(item) {
    var id = identOf(item);
    if (!id) return false;
    if (scene === "home") {
      if (on("hide_home_icon_bar", true) && hasAny(id, KINGKONG_WORDS)) return true;
      if (hasAny(id, AD_WORDS)) return true;
      if (id.indexOf("新人特惠") >= 0 || id.indexOf("领淘金币") >= 0) return true;
    }
    if (scene === "mine") {
      if (on("mine_hide_coupon_card", true) && (id.indexOf("领券中心") >= 0 || id.indexOf("couponcard") >= 0)) return true;
      if (hasAny(id, AD_WORDS) || hasAny(id, WATERFALL_WORDS) || hasAny(id, AI_WORDS)) return true;
    }
    if (scene === "detail") {
      if (hasAny(id, AD_WORDS) || hasAny(id, WATERFALL_WORDS)) return true;
      if (id.indexOf("uspcard") >= 0 || id.indexOf("skuusp") >= 0 || id.indexOf("skunewusp") >= 0) return true;
    }
    if (scene === "buy" || scene === "cart" || scene === "pay" || scene === "waterfall") {
      if (hasAny(id, WATERFALL_WORDS) || hasAny(id, AD_WORDS)) return true;
      if (id.indexOf("newbuy_carousel") >= 0 || id.indexOf("buyone") >= 0) return true;
    }
    if (scene === "msg" && hasAny(id, AI_WORDS)) return true;
    if (scene === "search" && hasAny(id, SEARCH_WORDS)) return true;
    if (scene === "shangou" && (hasAny(id, AD_WORDS) || hasAny(id, WATERFALL_WORDS))) return true;
    return false;
  }

  // 键级清理：弹窗/浮层/滚动热词/角标等直接置空或删除
  var DROP_KEYS = ["popData", "popDatas", "pops", "poplayer", "popupData",
    "floatBar", "bottomFloat", "detail3FloatView", "couponFloat", "overlays"];
  var EMPTY_STR_KEYS = ["defaultWord", "hintq_rolling", "shadeWord", "rollingWord"];
  var EMPTY_ARR_KEYS = ["hotWords", "hotWordList", "rankList", "searchRank"];

  function clean(node, depth) {
    if (depth > 40 || node === null || typeof node !== "object") return node;
    if (Array.isArray(node)) {
      var isTabArray = scene === "home" && node.length > 1 &&
        node.filter(looksLikeTab).length >= Math.ceil(node.length / 2);
      var out = [];
      for (var i = 0; i < node.length; i++) {
        var item = node[i];
        if (isTabArray && looksLikeTab(item) && dropTab(item)) continue;
        if (item && typeof item === "object" && dropItem(item)) continue;
        out.push(clean(item, depth + 1));
      }
      return out;
    }
    var res = {};
    Object.keys(node).forEach(function (k) {
      var v = node[k];
      var lk = k.toLowerCase();
      if (DROP_KEYS.indexOf(k) >= 0) return;
      if (EMPTY_STR_KEYS.indexOf(k) >= 0 && typeof v === "string") { res[k] = ""; return; }
      if (EMPTY_ARR_KEYS.indexOf(k) >= 0 && Array.isArray(v)) { res[k] = []; return; }
      if (scene === "badge" && (lk.indexOf("redpoint") >= 0 || lk.indexOf("badge") >= 0)) {
        res[k] = typeof v === "number" ? 0 : (typeof v === "string" ? "" : v);
        return;
      }
      // 内嵌 JSON 字符串：解开清理再装回去
      if (typeof v === "string" && v.length > 2 && (v[0] === "{" || v[0] === "[")) {
        try {
          var parsed = JSON.parse(v);
          if (parsed && typeof parsed === "object") {
            res[k] = JSON.stringify(clean(parsed, depth + 1));
            return;
          }
        } catch (e) {}
      }
      res[k] = clean(v, depth + 1);
    });
    return res;
  }

  function processText(text) {
    try {
      var obj = JSON.parse(text);
      if (obj && typeof obj === "object") return JSON.stringify(clean(obj, 0));
      return text;
    } catch (e) {}
    // 流式响应：逐行处理 data: {...}
    if (text.indexOf("data:") >= 0) {
      return text.split("\n").map(function (line) {
        var m = line.match(/^(\s*data:\s*)(\{.*\})\s*$/);
        if (!m) return line;
        try { return m[1] + JSON.stringify(clean(JSON.parse(m[2]), 0)); }
        catch (e) { return line; }
      }).join("\n");
    }
    return text;
  }

  var body = $response.body;
  if (typeof body !== "string" || !body) { $done({}); return; }
  var newBody = processText(body);
  if (newBody === body) { $done({}); return; }
  $done({ body: newBody });
})();
