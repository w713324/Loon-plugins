// 闲鱼去广告
// 作者：w713324
// 版本日期: 2026-12-28 11:11:47
// 按接口清理开屏、弹窗、金刚区、信息流广告与各页推广入口，开关在 Loon 插件设置里。
// 防御式写法：结构对不上就原样放行，绝不弄崩响应。

const args = (typeof $argument === 'object' && $argument) || {};
const on = v => v !== false && v !== 'false' && v !== 0;
const opt = {
  topBar: on(args.clean_top_bar),
  kingKong: on(args.home_kk),
  search: on(args.clean_search),
  detailRec: args.clean_detail_rec === true || args.clean_detail_rec === 'true',
  my: on(args.clean_my),
  publish: on(args.clean_pub),
  msgRec: on(args.clean_msg_rec),
  homeTabs: typeof args.home_tabs === 'string' && args.home_tabs.trim()
    ? args.home_tabs.split('/').map(s => s.trim()).filter(Boolean)
    : ['关注', '推荐', '新发']
};

const AD_WORDS = /广告|推广|advert|promo|banner|popup|弹窗|浮窗|红包雨|抽奖/i;
const AI_WORDS = /ai助手|ai助理|智能助手|aiapps|ai_apps|buyer\.agent|assistant/i;
const TOP_DROP = ['集市', '圈子', '回收', '服务代办'];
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

function titleOf(node) {
  if (!node || typeof node !== 'object') return '';
  if (node.showInfo && typeof node.showInfo.title === 'string') return node.showInfo.title.trim();
  for (const k of ['title', 'name', 'text', 'label']) {
    if (typeof node[k] === 'string') return node[k].trim();
  }
  return '';
}

// 首页头部真实结构（2026-12-20 抓包确认）：
// circle.list: data.headList[] 顶部栏目、data.circleList[] 首页标签，标题在 showInfo.title，另有 data.next 同构副本
// home.nextfresh: data.homeTopList[0] / data.widgetReturnDO 为金刚区（sectionType=kingkongDo，
//   widgets[].widgetDO.channelDOList[] 为入口），data.sections[] 为信息流商品不能动
function cleanHome(data) {
  (function walk(node) {
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (!node || typeof node !== 'object') return;
    for (const k of Object.keys(node)) {
      const v = node[k];
      if (k === 'headList' && Array.isArray(v) && opt.topBar) {
        node[k] = v.filter(it => !TOP_DROP.includes(titleOf(it)));
      } else if (k === 'circleList' && Array.isArray(v) &&
                 opt.homeTabs.length && opt.homeTabs[0] !== '全部') {
        node[k] = v.filter(it => opt.homeTabs.includes(titleOf(it)));
      } else if (k === 'homeTopList' && Array.isArray(v) && opt.kingKong) {
        node[k] = v.filter(it => !/kingkong/i.test(String(it && it.sectionType || '')) &&
          !KK_WORDS.test(labelOf(it)));
      } else if (k === 'widgetReturnDO' && v && typeof v === 'object' && opt.kingKong &&
                 /kingkong/i.test(String(v.sectionType || ''))) {
        node[k] = {};
      } else if (k === 'channelDOList' && Array.isArray(v) && opt.kingKong) {
        node[k] = [];
      } else {
        walk(v);
      }
    }
  })(data);
  sweep(data, item => {
    const label = labelOf(item);
    if (AD_WORDS.test(label)) return true;
    if (opt.kingKong && KK_WORDS.test(label)) return true;
    if (opt.topBar && TOP_DROP.includes(titleOf(item))) return true;
    return false;
  });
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
  if (/idle\.playboy\.recommend/.test(api)) {
    // 消息页底部「你感兴趣」推荐玩家：scene=msg 的条目去掉，其他场景保留
    if (opt.msgRec && data && Array.isArray(data.recommends)) {
      data.recommends = data.recommends.filter(it => {
        const m = String(it && it.trackParams && it.trackParams.trackInfo || '')
          .match(/(?:^|%26|&)scene(?:%3D|=)([A-Za-z0-9_]+)/);
        return !!m && m[1] !== 'msg';
      });
      if (!data.recommends.length && Array.isArray(data.needDecryptKeys)) data.needDecryptKeys = [];
    }
    return data;
  }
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
    console.log('[闲鱼去广告] ' + api + ' 已处理');
    $done({ body: JSON.stringify(obj) });
  } catch (e) {
    $done({});
  }
})();
