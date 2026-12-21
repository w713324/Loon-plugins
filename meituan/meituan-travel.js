// 版本日期: 2026-12-21 11:11:37
// 美团酒店/机票/火车页精简：只留搜索框相关模块，其余营销模块清掉。
// 请求阶段：若本次请求要的模块里没有搜索框，直接本地回空列表，省一次大包往返。
// 响应阶段：只保留 searcher-base / capsule-word 两个模块。
(function () {
  var KEEP = { "searcher-base": true, "capsule-word": true };
  function parseBody(body) {
    if (!body) return null;
    if (typeof body === "object") return body;
    try { return JSON.parse(body); } catch (e) { return null; }
  }
  try {
    if (typeof $response !== "undefined" && $response) {
      var data = parseBody($response.body);
      if (data && Array.isArray(data.moduleDataList)) {
        data.moduleDataList = data.moduleDataList.filter(function (mod) {
          return mod && KEEP[mod.moduleId];
        });
        $done({ body: JSON.stringify(data) });
      } else {
        $done({});
      }
      return;
    }
    var req = parseBody($request && $request.body);
    var list = req && Array.isArray(req.moduleParamList) ? req.moduleParamList : [];
    var wantsSearch = list.some(function (mod) { return mod && KEEP[mod.moduleId]; });
    if (list.length && !wantsSearch) {
      $done({
        response: {
          status: 200,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code: 20000, msg: "OK", moduleDataList: [] })
        }
      });
    } else {
      $done({});
    }
  } catch (e) {
    $done({});
  }
})();
