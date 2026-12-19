// 闲鱼去广告
// 作者：w713324
// 版本日期: 2026-12-19 23:59:18
// 按接口清理开屏、弹窗、金刚区、信息流广告与各页推广入口，开关在 Loon 插件设置里。
// 防御式写法：结构对不上就原样放行，绝不弄崩响应。

const args = (typeof $argument === 'object' && $argument) || {};
const opt = {
  topBar: args.clean_top_bar !== false,
  kingKong: args.home_kk !== false,
  search: args.clean_search !== false,
  detailRec: args.clean_detail_rec === true,
  my: args.clean_my !== false,
  publish: args.clean_pub !== false,
  homeTabs: typeof args.home_tabs === 'string' && args.home_tabs.trim()
    ? args.home_tabs.split('/').map(s => s.trim()).filter(Boolean)
    : ['关注', '推荐', '新发']
};

const AD_WORDS = /广告|推广|advert|promo|banner|popup|弹窗|浮窗|红包雨|抽奖/i;
const AI_WORDS = /ai助手|ai助理|智能助手|aiapps|ai_apps|buyer\.agent|assistant/i;
const TOP_DROP = ['集市', '圈子', '回收'];
const MY_DROP = /活动|任务中心|签到|红包|推广|广告|banner|金币|赚钱|借钱|贷款|保险/i;
const PUB_DROP = /ai|推广|广告|一键转卖|帮卖|寄卖|回收/i;
const DETAIL_REC = /同类|相似|推荐|猜你喜欢|related|recommend/i;
const KK_WORDS = /kingkong|金刚/i;

function labelOf(node) {
  if (!node || typeof node !== 'object') return '';
  const keys = ['title', 'name', 'text', 'label', 'type', 'cardType', 'bizType',
    'templateName', 'module', 'moduleName', 'sectionType', 'key'];
  const parts = [];
  for (const k of keys) {
    const v = node[k];
    if (typeof v === 'string') parts.push(v);
  }
  if (node.showInfo && typeof node.showInfo === 'object') {
    const t = node.showInfo.title || node.showInfo.text || node.showInfo.name;
    if (typeof t === 'string') parts.push(t);
  }
  if (node.template && typeof node.template === 'object' && typeof node.template.name === 'string') {
    parts.push(node.template.name);
  }
  return parts.join(' ');
}

function sweep(node, drop) {
  if (Array.isArray(node)) {
    for (let i = node.length - 1; i >= 0; i--) {
      const item = node[i];
      if (item && typeof item === 'object' && drop(item)) node.splice(i, 1);
      else sweep(item, drop);
    }
  } else if (node && typeof node === 'object') {
    for (const k of Object.keys(node)) {
      if (/^(ad|ads|advert|popup|popUp|floatWindow|bannerList|promo)/i.test(k)) delete node[k];
      else sweep(node[k], drop);
    }
  }
  return node;
}

function cleanHome(data) {
  sweep(data, item => {
    const label = labelOf(item);
    if (AD_WORDS.test(label)) return true;
    if (opt.kingKong && KK_WORDS.test(label)) return true;
    if (opt.topBar && TOP_DROP.includes(label.trim())) return true;
    return false;
  });
  if (opt.homeTabs.length && opt.homeTabs[0] !== '全部') {
    (function filterTabs(node) {
      if (Array.isArray(node)) {
        const titles = node.map(n => (n && typeof n === 'object') ? labelOf(n).trim() : '');
        const hit = titles.filter(t => opt.homeTabs.includes(t)).length;
        if (hit >= 2 && titles.every(t => t && t.length <= 8)) {
          for (let i = node.length - 1; i >= 0; i--) {
            if (!opt.homeTabs.includes(titles[i])) node.splice(i, 1);
          }
          return;
        }
        node.forEach(filterTabs);
      } else if (node && typeof node === 'object') {
        Object.values(node).forEach(filterTabs);
      }
    })(data);
  }
}

function cleanByWords(data, words) {
  sweep(data, item => {
    const label = labelOf(item);
    return AD_WORDS.test(label) || words.test(label);
  });
}

function handle(api, data) {
  if (/splash/.test(api)) return {};
  if (/idle\.ai\.apps/.test(api)) return {};
  if (/idlehome|idle\.local\.home/.test(api)) { cleanHome(data); return data; }
  if (/idlemtopsearch/.test(api)) { if (opt.search) cleanByWords(data, AI_WORDS); return data; }
  if (/awesome\.detail|item\.buy\.feeds/.test(api)) {
    sweep(data, item => {
      const label = labelOf(item);
      if (AD_WORDS.test(label) || AI_WORDS.test(label)) return true;
      if (opt.detailRec && DETAIL_REC.test(label)) return true;
      return false;
    });
    return data;
  }
  if (/user\.page\.my\.adapter/.test(api)) { if (opt.my) cleanByWords(data, MY_DROP); return data; }
  if (/publish\.button/.test(api)) { if (opt.publish) cleanByWords(data, PUB_DROP); return data; }
  if (/idlemessage/.test(api)) { cleanByWords(data, AI_WORDS); return data; }
  if (/user\.strategy/.test(api)) { cleanByWords(data, /popup|弹窗|浮窗|运营/i); return data; }
  sweep(data, item => AD_WORDS.test(labelOf(item)));
  return data;
}

(function main() {
  try {
    const url = ($request && $request.url) || '';
    const m = url.match(/\/gw\/(mtop\.[^/?]+)/i);
    const api = m ? m[1].toLowerCase() : '';
    const body = $response && $response.body;
    if (!body) return $done({});
    const obj = JSON.parse(body);
    if (!obj || typeof obj !== 'object' || !('data' in obj)) return $done({});
    obj.data = handle(api, obj.data);
    $done({ body: JSON.stringify(obj) });
  } catch (e) {
    $done({});
  }
})();
