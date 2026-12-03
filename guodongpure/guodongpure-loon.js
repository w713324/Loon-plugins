// GuoDongPure for Loon — 果冻宝盒接口响应过滤 v0.5
// 覆盖 getWidget / getPages / getTemplate / getEvent 四个接口。
// 递归扫描响应 JSON：元素带 key 字段且命中精确名单或推广关键词的，整条删掉。
// 看过/删过的 key 会用 $persistentStore 累积，每次运行把全量清单打成一行日志
// （[GuoDongPure] ALL keys: ...），只需回传最后那一行即可对齐全部 key。
const BLOCK_WORDS = ['banner', 'packet', 'activity', 'insert_ad', 'splash', 'float', 'popup', 'redpacket'];
const BLOCK_KEYS = ['personal_center', 'mine_activity_test', 'mine_slides', 'contact_us'];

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
  let store = { seen: [], removed: [] };
  try { store = JSON.parse($persistentStore.read('gdp_keys') || '{"seen":[],"removed":[]}'); } catch (e2) {}
  for (const k of seen) if (store.seen.indexOf(k) === -1) store.seen.push(k);
  for (const k of removed) if (store.removed.indexOf(k) === -1) store.removed.push(k);
  try { $persistentStore.write(JSON.stringify(store), 'gdp_keys'); } catch (e3) {}
  console.log('[GuoDongPure] ' + ep + ' keys: ' + (seen.join(', ') || '(none)'));
  console.log('[GuoDongPure] ALL keys: ' + store.seen.join(', '));
  console.log('[GuoDongPure] ALL removed: ' + store.removed.join(', '));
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
