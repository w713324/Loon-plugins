// GuoDongPure for Loon — 果冻宝盒接口响应过滤 v0.3
// 覆盖 getWidget / getPages / getTemplate / getEvent 四个接口。
// 递归扫描响应 JSON：元素带 key 字段且命中精确名单或推广关键词的，整条删掉。
// 仍会把每个接口看到的 widget key 打到 Loon 脚本日志（过滤 [GuoDongPure] 查看）。
const BLOCK_WORDS = ['banner', 'packet', 'activity', 'insert_ad', 'splash', 'float', 'popup', 'redpacket'];
const BLOCK_KEYS = ['personal_center'];

function isBlocked(key) {
  if (typeof key !== 'string') return false;
  if (BLOCK_KEYS.indexOf(key) !== -1) return true;
  const k = key.toLowerCase();
  return BLOCK_WORDS.some(w => k.indexOf(w) !== -1);
}

try {
  const url = ($request && $request.url) || '';
  const ep = url.split('?')[0].split('/').pop();
  const obj = JSON.parse($response.body);
  const seen = [];
  const removed = [];

  function walk(node) {
    if (Array.isArray(node)) {
      const kept = [];
      for (const el of node) {
        if (el && typeof el === 'object' && typeof el.key === 'string') {
          seen.push(el.key);
          if (isBlocked(el.key)) { removed.push(el.key); continue; }
        }
        kept.push(walk(el));
      }
      return kept;
    }
    if (node && typeof node === 'object') {
      for (const k in node) node[k] = walk(node[k]);
      return node;
    }
    return node;
  }

  const out = walk(obj);
  console.log('[GuoDongPure] ' + ep + ' keys: ' + (seen.join(', ') || '(none)'));
  if (removed.length > 0) {
    console.log('[GuoDongPure] ' + ep + ' removed: ' + removed.join(', '));
    $done({ body: JSON.stringify(out) });
  } else {
    $done({});
  }
} catch (e) {
  console.log('[GuoDongPure] body parse failed (可能不是明文 JSON): ' + e);
  $done({});
}
