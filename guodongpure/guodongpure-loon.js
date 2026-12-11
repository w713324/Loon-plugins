// 果冻宝盒去广告 — Loon 版
// 作者：w713324
// 递归扫描接口响应 JSON，按开关删除广告/推广组件（元素 key 命中名单即整条删掉）。
(() => {
  const OPTS = (() => {
    const def = { popup: true, home_act: true, carousel: false, feed_ad: true, life: true, mine_act: true, mine_mod: true };
    let arg = null;
    try {
      if (typeof $argument === "string" && $argument) {
        arg = {};
        for (const kv of $argument.split("&")) {
          const i = kv.indexOf("=");
          if (i > 0) arg[kv.slice(0, i).trim()] = kv.slice(i + 1).trim();
        }
      } else if (typeof $argument === "object" && $argument) arg = $argument;
    } catch (e) {}
    if (arg) for (const k in def) {
      if (k in arg) def[k] = arg[k] === true || arg[k] === "true" || arg[k] === 1 || arg[k] === "1";
    }
    return def;
  })();

  const KEY_GROUPS = {
    popup: ["Bottom_pop_window", "Right_pop_window", "start_pop_window", "mine_pop_window"],
    home_act: ["activity_home", "index_activity_test", "activity_pictures", "activity_hongbaoA", "kq_activity_pictures"],
    carousel: ["slides_new", "fq_slides"],
    feed_ad: ["advert"],
    life: ["local_waimai_lift", "slides_lift_pictures", "local_app_lift"],
    mine_act: ["mine_slides", "mine_activity_test"],
    mine_mod: ["personal_center", "contact_us", "mine_tool"]
  };
  // 已知组件严格按所属开关走：开关关掉就保留，关键词兜底不许越权删
  const KEY_GROUP = {};
  for (const g in KEY_GROUPS) for (const k of KEY_GROUPS[g]) KEY_GROUP[k] = g;
  // 关键词兜底只管名单外的新组件，并按词类绑到对应开关
  const KEYWORD_GROUPS = [
    ["popup", ["pop_window", "popup", "splash", "float", "insert_ad"]],
    ["home_act", ["activity", "banner", "packet", "redpacket"]],
    ["feed_ad", ["advert"]]
  ];

  function isBlocked(key) {
    if (typeof key !== "string") return false;
    // 明确放行：功能组件不删
    if (key === "mine_zujian" || key === "navig_app_newer" || key === "xinshou") return false;
    if (key in KEY_GROUP) return !!OPTS[KEY_GROUP[key]];
    const k = key.toLowerCase();
    return KEYWORD_GROUPS.some(([g, words]) => OPTS[g] && words.some(w => k.indexOf(w) !== -1));
  }

  try {
    const obj = JSON.parse($response.body);
    const removed = [];
    function walk(node) {
      if (Array.isArray(node)) {
        const kept = [];
        for (const el of node) {
          if (el && typeof el === "object" && typeof el.key === "string" && isBlocked(el.key)) {
            removed.push(el.key);
            continue;
          }
          kept.push(walk(el));
        }
        return kept;
      }
      if (node && typeof node === "object") {
        for (const k in node) node[k] = walk(node[k]);
        return node;
      }
      return node;
    }
    const out = walk(obj);
    if (removed.length > 0) {
      console.log("[果冻宝盒去广告] removed: " + removed.join(", "));
      $done({ body: JSON.stringify(out) });
    } else {
      $done({});
    }
  } catch (e) {
    $done({});
  }
})();
