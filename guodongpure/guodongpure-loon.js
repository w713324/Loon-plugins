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
  const BLOCK_KEYS = [];
  for (const g in KEY_GROUPS) if (OPTS[g]) BLOCK_KEYS.push.apply(BLOCK_KEYS, KEY_GROUPS[g]);
  // 关键词兜底：名单外的新广告组件，弹窗/活动开关开着时一并过滤
  const BLOCK_WORDS = ["banner", "packet", "activity", "insert_ad", "splash", "float", "popup", "redpacket", "advert", "pop_window"];
  const KEYWORD_ON = OPTS.popup || OPTS.home_act;

  function isBlocked(key) {
    if (typeof key !== "string") return false;
    if (BLOCK_KEYS.indexOf(key) !== -1) return true;
    // 明确放行：功能组件不删
    if (key === "mine_zujian" || key === "navig_app_newer" || key === "xinshou") return false;
    if (!KEYWORD_ON) return false;
    const k = key.toLowerCase();
    return BLOCK_WORDS.some(w => k.indexOf(w) !== -1);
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
