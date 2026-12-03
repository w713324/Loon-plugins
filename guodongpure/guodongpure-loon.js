// GuoDongPure for Loon — 果冻宝盒 getWidget 响应过滤 v0.1
// 作用：把服务器下发的 widget 列表里，key 命中推广类关键词的条目删掉再交给 App。
// v0.1 是试探版：会把看到的所有 widget key 打到 Loon 脚本日志里（过滤 [GuoDongPure] 查看），
// 拿到真实 key 清单后，下一版会换成精确名单。
const BLOCK_WORDS = ['banner', 'packet', 'activity', 'insert_ad', 'splash', 'float', 'popup', 'redpacket'];

function isBlocked(key) {
  if (typeof key !== 'string') return false;
  const k = key.toLowerCase();
  return BLOCK_WORDS.some(w => k.indexOf(w) !== -1);
}

try {
  const obj = JSON.parse($response.body);
  const seen = [];
  const removed = [];
  function filt(arr) {
    return arr.filter(w => {
      if (w && typeof w === 'object') {
        seen.push(w.key || '(no key)');
        if (isBlocked(w.key)) { removed.push(w.key); return false; }
      }
      return true;
    });
  }
  if (Array.isArray(obj.result)) {
    obj.result = filt(obj.result);
  } else if (obj.result && typeof obj.result === 'object') {
    for (const k in obj.result) {
      if (Array.isArray(obj.result[k])) obj.result[k] = filt(obj.result[k]);
    }
  }
  if (Array.isArray(obj.data)) obj.data = filt(obj.data);
  console.log('[GuoDongPure] widget keys: ' + seen.join(', '));
  if (removed.length > 0) {
    console.log('[GuoDongPure] removed: ' + removed.join(', '));
    $done({ body: JSON.stringify(obj) });
  } else {
    $done({});
  }
} catch (e) {
  console.log('[GuoDongPure] body parse failed (可能不是明文 JSON): ' + e);
  $done({});
}
