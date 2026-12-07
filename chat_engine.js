/* ============================================================
 * chat_engine.js — 本地自然语言查询引擎（无网络、无大模型）
 * 把中文问句解析成结构化查询条件，在本地数据中精确检索。
 * 依赖：调用方传入数据数组；不依赖 DOM，可在 Node 中单测。
 * ============================================================ */
(function (root, factory) {
  var mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  if (root) root.ChatEngine = mod;
})(typeof self !== 'undefined' ? self : (typeof global !== 'undefined' ? global : this), function () {
  'use strict';

  /* ---------------- 词表：停用词 ---------------- */
  var STOP_WORDS = [
    '多少钱', '什么价', '啥价', '价格', '单价', '报价', '采购价', '采购单价', '费用', '成本', '钱', '价',
    '查询', '查一下', '查查', '查', '搜索', '搜一下', '搜', '找一下', '找找', '找', '看看', '看一下', '看', '列出', '列', '显示', '给我', '帮我',
    '哪些', '哪种', '哪个', '哪些个', '什么', '多少', '几个', '几家', '几条', '几种', '是否', '有没有',
    '一共', '总共', '总计', '合计', '全部', '所有', '都', '分别', '各自', '相关', '有关',
    '记录', '数据', '列表', '清单', '明细', '信息', '情况', '条目', '条', '物料', '设备',
    '我的', '我们', '我', '你', '请', '帮忙', '一下', '下',
    '的时候', '情况', '大概', '大约', '左右', '比较', '对比', '比较一下', '差距', '差价',
    '采购', '购买', '买', '卖的', '卖', '供货', '生产',
    '谁供', '供的', '供过', '哪家供', '提供', '来自',
    '最便宜', '最省钱', '最贵', '最划算', '最低价', '最高价', '最低', '最高',
    '各项目', '每个项目', '按项目', '分项目', '不同项目', '各个项目', '项目上', '项目',
    '供应商', '供货商', '厂家', '品牌', '数量', '金额', '总额', '排序', '排名',
    '之间', '之内', '之间差',
    '和', '与', '及', '以及', '跟', '还有', '或者', '或',
    '在', '有', '是', '的', '了', '吗', '呢', '啊', '吧', '着', '过', '都', '也', '还', '就',
    '一个', '一种', '一家', '个', '种', '家', '台', '套', '块', '只', '件'
  ];

  /* ---------------- 词表：物料口语别名 → 数据里的正式说法 ---------------- */
  var SYNONYMS = {
    '交换机': ['交换机', '交换', 'switch', '环网交换', '工业交换机'],
    '路由器': ['路由器', 'router', '路由'],
    '防火墙': ['防火墙', '网闸', '隔离网', 'firewall'],
    '光模块': ['光模块', '光收发', 'sfp', '光电模块', '光口模块'],
    '收发器': ['收发器', '光电转换', '转换器', 'media converter'],
    '光纤': ['光纤', '光缆', '尾纤', '跳线', '单模', '多模'],
    '网线': ['网线', '双绞线', '跳线', 'utp', 'cat6', '六类'],
    '摄像机': ['摄像机', '摄像头', '相机', '球机', '枪机', '半球', 'ipc', '监控'],
    '硬盘录像机': ['录像机', 'nvr', '硬盘录像'],
    '显示器': ['显示器', '显示屏', '监视器', '大屏', '液晶'],
    '服务器': ['服务器', 'server', '机架式', '刀片'],
    '工作站': ['工作站', '工控机', '主机', '计算机', '电脑'],
    '平板电脑': ['平板', 'pad'],
    '电源': ['电源', 'ups', '蓄电池', '电池', 'dc24v', '开关电源', '稳压'],
    '机柜': ['机柜', '柜体', '标准机柜', '19英寸'],
    '控制器': ['控制器', 'plc', '可编程', '控制单元'],
    '模块': ['模块', 'module', '板卡', '板'],
    '接口': ['接口', 'interface', '通讯口', '通信口'],
    '继电器': ['继电器', 'relay'],
    '电阻': ['电阻', '贴片电阻'],
    '电容': ['电容', '贴片电容'],
    '芯片': ['芯片', 'ic'],
    '门禁': ['门禁', '读卡器', '门磁', '出门按钮', '一体机'],
    '广播': ['广播', '扬声器', '喇叭', '功放', '音箱'],
    '时钟': ['时钟', '子钟', '母钟', 'npt'],
    '探测器': ['探测器', '传感器', '感烟', '感温', '烟感', '温感'],
    '火灾报警': ['火灾报警', 'fAS', '报警主机', '气灭', '消防'],
    '软件': ['软件', '授权', 'license', 'licence', '许可'],
    '打印机': ['打印机', '打印'],
    '标签': ['标签', '标牌', '铭牌'],
    '线缆': ['线缆', '电缆', '线材', '电源线'],
    '编码器': ['编码器', 'encoder'],
    '工具': ['工具', '仪表', '测试仪', '万用表'],
    '备件': ['备品', '备件', '备品备件'],
    '锂电': ['锂电池', '蓄电池', '电池组']
  };

  /* ---------------- 词表：品牌/厂商别名 ---------------- */
  var ENTITY_ALIAS = [
    ['施耐德', ['施耐德', 'schneider', '施耐得']],
    ['西门子', ['西门子', 'siemens']],
    ['华为', ['华为', 'huawei']],
    ['新华三', ['新华三', 'h3c']],
    ['联想', ['联想', 'lenovo', 'thinkcentre']],
    ['海康', ['海康', 'hikvision']],
    ['大华', ['大华', 'dahua']],
    ['东土', ['东土', 'kyland']],
    ['研华', ['研华', 'advantech']],
    ['研祥', ['研祥', 'evoc']],
    ['罗克韦尔', ['罗克韦尔', 'rockwell', 'ab']],
    ['达实', ['达实', 'das']],
    ['科华', ['科华', 'kstar']],
    ['深信服', ['深信服', 'sangfor']],
    ['奇安信', ['奇安信', '网神']],
    ['绿盟', ['绿盟', 'nsfocus']],
    ['诺蒂菲尔', ['诺蒂菲尔', 'notifier']],
    ['声迅', ['声迅']],
    ['海能达', ['海能达', 'hytera']],
    ['超聚变', ['超聚变', 'xfusion']],
    ['国巨', ['国巨', 'yageo']],
    ['豪沃尔', ['豪沃尔']],
    ['中航太克', ['中航太克']],
    ['城建智控', ['城建智控', '智控']],
    ['金枪鱼', ['金枪鱼']],
    ['长飞', ['长飞', 'yofc']],
    ['日海', ['日海']],
    ['国人通信', ['国人通信']],
    ['天奕', ['天奕']],
    ['秦安', ['秦安']]
  ];

  /* ---------------- 词表：项目简称（长词优先匹配） ---------------- */
    var PROJ_ALIAS = [
    ["示例市轨道交通A线BAS系统设备采购项目", ["a线bas", "示例a线", "a线"]],
    ["示例市轨道交通B线综合监控系统集成项目", ["b线综合监控", "示例b线", "b线"]],
    ["示例城际C线通信系统集成项目", ["c线通信", "示例c线", "城际c线"]],
    ["示例市地铁D线自动售检票系统项目", ["d线afc", "示例d线", "d线售检票"]],
    ["示例有轨电车E线机电设备采购项目", ["e线有轨电车", "示例e线", "有轨电车"]],
    ["示例新区智慧交通云平台项目", ["云平台", "智慧交通云", "新区云平台"]],
  ];

  /* ---------------- 词表：所属系统 ---------------- */
  var SYS_ALIAS = [
    ['BAS系统', ['bas系统', 'bas']],
    ['FAS系统', ['fas系统', 'fas', '火灾报警']],
    ['安检系统', ['安检系统', '安检']],
    ['通信系统', ['通信系统', '通信']]
  ];

  /* ---------------- 词表：领域词保护名单 ----------------
   * 作用：这些词必须先整体保护起来，再剔除停用词。
   * 否则「显示器」会被停用词「显示」切成「器」，「云台摄像机」会被「台」切成两半。
   */
  var PROTECT_WORDS = [
    '显示器', '显示屏', '监视器', '摄像机', '照相机', '交换机', '服务器', '路由器', '控制器', '收发器',
    '编码器', '探测器', '传感器', '继电器', '打印机', '稳压器', '避雷器', '衰减器', '转换器', '调制器',
    '配线架', '终端盒', '光端机', '录像机', '读写器', '读卡器', '发卡器', '售票机', '工控机', '防火墙',
    '平板电脑', '液晶屏', '触摸屏', '机柜', '光缆', '电缆', '模块', '板卡', '电源', '电池', '蓄电池',
    '接口', '芯片', '模块化', '扬声器', '拾音器', '分配器', '放大器', '中继器', '隔离器', '驱动器',
    '工控机箱', '磁盘阵列', '网络机柜', '门禁', '闸机', '气灭', '云台', '球机', '枪机', '半球', '光模块', '收发器',
    '站台门', '滑动门', '屏蔽门', '安全门', '控制盒', '门机', '门机系统', '单元控制器', '就地控制盘', '中央控制盘',
    '智能轨道', '智轨', '信号系统', '综合监控'
  ];

  /* ---------------- 工具函数 ---------------- */
  function norm(s) {
    return String(s == null ? '' : s)
      .replace(/[\uFF01-\uFF5E]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
      .replace(/\u3000/g, '')
      .replace(/\s+/g, '')
      .toLowerCase();
  }

  function bigrams(s) {
    var out = [];
    if (s.length <= 1) return [s];
    for (var i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2));
    return out;
  }

  function toNumber(numStr, unit) {
    var v = parseFloat(numStr);
    if (isNaN(v)) return null;
    if (unit === '万' || unit === 'w') v *= 10000;
    else if (unit === '千' || unit === 'k') v *= 1000;
    return v;
  }

  function cleanProject(p) {
    return String(p || '')
      .replace(/^PJZK-\d{8}-\d{2}\s*/i, '')
      .replace(/^PJZK-\d{8}-\d{2}/i, '')
      .trim();
  }

  function isBlank(v) {
    return v === null || v === undefined || v === '' || v === '/' || v === '无';
  }

  /* 核心：名称相似度打分 0-100 */
  function scoreText(text, kw, bgCache) {
    if (!kw) return 0;
    var n = text;
    if (n === kw) return 100;
    if (n.indexOf(kw) >= 0) return 94 - Math.min(22, (n.length - kw.length) * 0.6);
    if (kw.length >= 2 && n.indexOf(kw) >= 0) return 90;
    if (kw.length >= 3 && n.length >= 2 && kw.indexOf(n) >= 0) return 86;
    var a = bigrams(kw);
    var b = bgCache || bigrams(n);
    var set = {};
    for (var i = 0; i < b.length; i++) set[b[i]] = 1;
    var hit = 0;
    for (var j = 0; j < a.length; j++) if (set[a[j]]) hit++;
    var cov = hit / a.length;
    var jac = hit / (a.length + b.length - hit || 1);
    return Math.round((cov * 0.68 + jac * 0.32) * 82);
  }

  /* ---------------- 建索引 ---------------- */
  function buildIndex(rows) {
    var items = [];
    var projSet = {}, brandSet = {}, supSet = {}, catSet = {}, sysSet = {};
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (!r || isBlank(r.name)) continue;
      var n = norm(r.name);
      var it = {
        r: r,
        n: n,
        bg: bigrams(n),
        mn: norm(r.model),
        proj: norm(cleanProject(r.project)),
        projLabel: cleanProject(r.project),
        brand: norm(r.brand),
        sup: norm(r.supplier),
        cat: norm(r.category),
        sys: norm(r.system)
      };
      items.push(it);
      if (it.proj) projSet[it.proj] = 1;
      if (r.brand && !isBlank(r.brand)) brandSet[String(r.brand).trim()] = 1;
      if (r.supplier && !isBlank(r.supplier)) supSet[String(r.supplier).trim()] = 1;
      if (r.category && !isBlank(r.category)) catSet[String(r.category).trim()] = 1;
      if (r.system && !isBlank(r.system)) sysSet[String(r.system).trim()] = 1;
    }
    return {
      rows: rows,
      items: items,
      projects: Object.keys(projSet),
      brands: Object.keys(brandSet),
      suppliers: Object.keys(supSet),
      cats: Object.keys(catSet),
      systems: Object.keys(sysSet)
    };
  }

  /* ---------------- 解析问句 ---------------- */
  function parse(text, idx) {
    var raw = String(text || '');
    var t = norm(raw);
    var plan = {
      raw: raw,
      text: t,
      intent: 'search',
      entities: [],   // {type:'brand'|'supplier'|'project'|'system', label, value}
      keywords: [],
      priceCond: null,
      sort: null,
      limit: 20,
      agg: null,
      leftover: ''
    };

    /* 解析过程中命中的「修饰词」，最后统一从待匹配文本中剔除 */
    var dropTexts = [];
    function markDrop(s) { if (s) dropTexts.push(s); }

    /* 1. 排序与 TopN（「前5贵」要先于「前5」处理，否则会残留一个「贵」字） */
    var mNumSort = t.match(/(?:前|top)?(\d+)\s*个?(贵|便宜|高|低)/);
    if (mNumSort) {
      plan.limit = Math.min(100, parseInt(mNumSort[1], 10));
      plan.sort = (mNumSort[2] === '便宜' || mNumSort[2] === '低') ? 'asc' : 'desc';
      markDrop(mNumSort[0]);
    }
    var mTop = t.match(/(?:前|top)(\d+)/);
    if (mTop) { plan.limit = Math.min(100, parseInt(mTop[1], 10)); markDrop(mTop[0]); }
    var mAsc = t.match(/(最便宜|最低价|价格最低|单价最低|最省钱|最划算|越便宜)/);
    if (mAsc) { plan.sort = 'asc'; markDrop(mAsc[0]); }
    var mDesc = t.match(/(最贵|最高价|价格最高|单价最高|最烧钱)/);
    if (mDesc) { plan.sort = 'desc'; markDrop(mDesc[0]); }

    /* 2. 价格条件 */
    var pc = null, mm;
    if ((mm = t.match(/(超过|大于|高于|多于|不低于|至少|>=|>)(\d+(?:\.\d+)?)(万|w|千|k)?/))) {
      pc = { op: 'gt', val: toNumber(mm[2], mm[3]) };
    } else if ((mm = t.match(/(低于|小于|少于|不超过|不高于|至多|<=|<)(\d+(?:\.\d+)?)(万|w|千|k)?/))) {
      pc = { op: 'lt', val: toNumber(mm[2], mm[3]) };
    } else if ((mm = t.match(/(\d+(?:\.\d+)?)(万|w|千|k)?(以上|之上|起步)/))) {
      pc = { op: 'gt', val: toNumber(mm[1], mm[2]) };
    } else if ((mm = t.match(/(\d+(?:\.\d+)?)(万|w|千|k)?(以下|以内|之下)/))) {
      pc = { op: 'lt', val: toNumber(mm[1], mm[2]) };
    }
    if (pc && pc.val != null) { plan.priceCond = pc; markDrop(mm[0]); }

    /* 3. 项目（长词优先，命中即从文本剔除） */
    var work = t;
    for (var d = 0; d < dropTexts.length; d++) work = work.split(dropTexts[d]).join(' ');
    for (var i = 0; i < PROJ_ALIAS.length; i++) {
      var full = PROJ_ALIAS[i][0], alias = PROJ_ALIAS[i][1];
      for (var k = 0; k < alias.length; k++) {
        var a = norm(alias[k]);
        if (a && work.indexOf(a) >= 0) {
          plan.entities.push({ type: 'project', label: alias[k], value: full });
          work = work.split(a).join(' ');
          break;
        }
      }
    }

    /* 4. 系统 */
    for (var s = 0; s < SYS_ALIAS.length; s++) {
      var sa = SYS_ALIAS[s][1];
      for (var sk = 0; sk < sa.length; sk++) {
        var sv = norm(sa[sk]);
        if (sv && work.indexOf(sv) >= 0) {
          plan.entities.push({ type: 'system', label: sa[sk], value: SYS_ALIAS[s][0] });
          work = work.split(sv).join(' ');
          break;
        }
      }
    }

    /* 5. 品牌/厂商别名 */
    for (var b = 0; b < ENTITY_ALIAS.length; b++) {
      var canon = ENTITY_ALIAS[b][0], al = ENTITY_ALIAS[b][1];
      for (var bi = 0; bi < al.length; bi++) {
        var bv = norm(al[bi]);
        if (bv && work.indexOf(bv) >= 0) {
          plan.entities.push({ type: 'party', label: al[bi], value: canon });
          work = work.split(bv).join(' ');
          break;
        }
      }
    }

    /* 6. 供应商（先试全名，再试去掉公司后缀/地名的简称） */
    for (var sp = 0; sp < idx.suppliers.length; sp++) {
      var sfull = idx.suppliers[sp];
      var sfullN = norm(sfull);
      var short = sfullN
        .replace(/(股份有限公司|有限责任公司|有限公司|公司|集团)$/g, '')
        .replace(/^(北京|上海|天津|深圳|广州|河北|江苏|浙江|福建|陕西|云南|山东|湖北|四川)/g, '');
      var hitText = null;
      if (sfullN.length >= 2 && work.indexOf(sfullN) >= 0) hitText = sfullN;
      else if (short.length >= 2 && short !== sfullN && work.indexOf(short) >= 0) hitText = short;
      if (hitText) {
        plan.entities.push({ type: 'supplier', label: sfull, value: sfull });
        work = work.split(hitText).join(' ');
      }
    }

    /* 7. 意图识别 */
    if (/(谁供|哪家供|供应商是谁|供货商|哪个供应商|谁家供|哪家卖|谁卖的)/.test(t)) plan.intent = 'supplierOf';
    else if (/(最便宜|最低价|哪家便宜|哪家最便宜|谁便宜)/.test(t) && /(供应商|厂家|哪家|谁)/.test(t)) plan.intent = 'cheapestSupplier';
    else if (/(多少家|几家).*(供应商|厂家|品牌)/.test(t)) plan.intent = 'countSupplier';
    else if (/(多少个|几种|多少种|多少个品牌)/.test(t) && /(品牌|供应商|厂家)/.test(t)) plan.intent = 'countSupplier';
    else if (/(统计|汇总|分布|各项目|每个项目|按项目)/.test(t)) plan.intent = 'aggProject';
    else if (/(多少钱|价格|单价|报价|采购价|什么价|啥价|贵不贵)/.test(t)) plan.intent = 'price';
    else if (/(对比|比较|各项目价格|不同项目)/.test(t)) plan.intent = 'compare';

    /* 8. 剔除停用词，抽取剩余关键词（先保护领域词，避免被切碎） */
    var cleaned = ' ' + work + ' ';
    var guards = [];
    var protSorted = PROTECT_WORDS.slice().sort(function (x, y) { return y.length - x.length; });
    for (var pw = 0; pw < protSorted.length; pw++) {
      var pn = norm(protSorted[pw]);
      while (pn && cleaned.indexOf(pn) >= 0) {
        guards.push(pn);
        cleaned = cleaned.replace(pn, '\u0001' + (guards.length - 1) + '\u0001');
      }
    }
    var stopSorted = STOP_WORDS.slice().sort(function (x, y) { return y.length - x.length; });
    for (var q = 0; q < stopSorted.length; q++) {
      var sw = norm(stopSorted[q]);
      if (sw) cleaned = cleaned.split(sw).join(' ');
    }
    cleaned = cleaned.replace(/[^\u4e00-\u9fa5a-z0-9\u0001]+/g, ' ').trim();
    cleaned = cleaned.replace(/\u0001(\d+)\u0001/g, function (_, gi) { return guards[+gi]; });
    var parts = cleaned.split(/\s+/).filter(function (x) {
      if (!x) return false;
      if (/^[a-z0-9]+$/.test(x)) return true;          // plc / 24v / ups 等保留
      return x.length >= 2;                              // 中文单字丢弃，避免噪声
    });
    plan.keywords = parts;
    plan.leftover = parts.join(' ');

    /* 9. 同义词扩展（只对完整命中的品类词扩展，避免「器」这类碎片扩散） */
    var expanded = [];
    for (var p = 0; p < parts.length; p++) {
      expanded.push(parts[p]);
      for (var key in SYNONYMS) {
        if (!SYNONYMS.hasOwnProperty(key)) continue;
        var nk = norm(key);
        if (parts[p] === nk || (parts[p].length >= 2 && nk.indexOf(parts[p]) === 0)) {
          var list = SYNONYMS[key];
          for (var li = 0; li < list.length; li++) expanded.push(norm(list[li]));
        }
      }
    }
    plan.expanded = expanded.filter(function (v, i2, arr) { return v && arr.indexOf(v) === i2; });

    return plan;
  }

  /* ---------------- 执行查询 ---------------- */
  function execute(plan, idx) {
    var items = idx.items;
    var ef = {};

    for (var i = 0; i < plan.entities.length; i++) {
      var e = plan.entities[i];
      if (e.type === 'project') ef.project = e.value;
      if (e.type === 'system') ef.system = e.value;
      if (e.type === 'supplier') ef.supplier = e.value;
      if (e.type === 'party') ef.party = e.value;
    }

    /* 关键词加权：用户原词权重 1.0，同义词扩展权重 0.78 */
    var kws = [];
    (plan.keywords || []).forEach(function (k) { if (k) kws.push({ k: k, w: 1 }); });
    (plan.expanded || []).forEach(function (k) {
      if (k && plan.keywords.indexOf(k) < 0) kws.push({ k: k, w: 0.78 });
    });

    var hasFilter = !!(ef.project || ef.system || ef.supplier || ef.party || plan.priceCond);
    var allowAll = (plan.intent === 'countSupplier' || plan.intent === 'aggProject');

    function priceOf(r) {
      var v = Number(r.buyPrice);
      if (r.buyPrice == null || r.buyPrice === '' || isNaN(v)) return null;
      return v;
    }

    function scan(filters) {
      var out = [];
      for (var j = 0; j < items.length; j++) {
        var it = items[j], r = it.r;
        if (filters.project && it.proj !== norm(filters.project) && it.proj.indexOf(norm(filters.project)) < 0) continue;
        if (filters.system && it.sys !== norm(filters.system)) continue;
        if (filters.supplier && it.sup !== norm(filters.supplier)) continue;
        if (filters.party) {
          var pv = norm(filters.party);
          if (it.brand.indexOf(pv) < 0 && it.sup.indexOf(pv) < 0 && it.n.indexOf(pv) < 0) continue;
        }
        if (plan.priceCond) {
          var num = priceOf(r);
          if (num === null) continue;
          if (plan.priceCond.op === 'gt' && !(num > plan.priceCond.val)) continue;
          if (plan.priceCond.op === 'lt' && !(num < plan.priceCond.val)) continue;
        }
        var sc = 0;
        if (kws.length) {
          for (var k = 0; k < kws.length; k++) {
            var kw = kws[k].k;
            var s1 = scoreText(it.n, kw, it.bg);
            var s2 = it.mn ? scoreText(it.mn, kw) : 0;
            var s3 = it.cat ? scoreText(it.cat, kw) : 0;
            var best = Math.max(s1, s2 * 0.9, Math.min(s3 * 0.62, 58)) * kws[k].w;
            if (best > sc) sc = best;
          }
          if (sc < 32) continue;
        } else if (!hasFilter && !allowAll) {
          continue;
        }
        out.push({ it: it, score: sc });
      }
      return out;
    }

    var scored = scan(ef);
    var relaxNote = '';

    /* 所属系统字段只有部分项目填了：按系统过滤为空时自动放宽，改用名称/类别匹配 */
    if (!scored.length && ef.system) {
      var loose = {};
      for (var fk in ef) if (ef.hasOwnProperty(fk) && fk !== 'system') loose[fk] = ef[fk];
      if (!kws.length) kws.push({ k: norm(ef.system).replace('系统', ''), w: 0.9 });
      scored = scan(loose);
      if (scored.length) {
        ef = loose;
        relaxNote = '「所属系统」这一列只有部分项目填了，已改为按名称匹配';
      }
    }

    /* 项目内查不到：回到全库再找一次，好回答「这个项目没有，但全库有 N 条」 */
    var fallback = null;
    if (!scored.length && ef.project) {
      var noProj = {};
      for (var fk2 in ef) if (ef.hasOwnProperty(fk2) && fk2 !== 'project') noProj[fk2] = ef[fk2];
      var tryAll = scan(noProj);
      if (tryAll.length) {
        fallback = {
          scope: 'all',
          total: tryAll.length,
          samples: tryAll.slice(0, 6).map(function (x) { return x.it.r.name; })
        };
      } else {
        var projOnly = scan({ project: ef.project });
        if (projOnly.length) {
          fallback = { scope: 'project', total: projOnly.length, samples: [] };
        }
      }
    }

    /* 排序：先按相关度分档，档内按价格，空价永远排在最后
       分档的必要性：类别字段命中（如 category="交换机" 的光模块）只能算同类，
       不能因为价格低就挤到真正的交换机前面。 */
    function tier(s) { return s >= 88 ? 3 : s >= 70 ? 2 : s >= 50 ? 1 : 0; }
    if (plan.sort) {
      scored.sort(function (a, b) {
        if (kws.length) {
          var ta = tier(a.score), tb = tier(b.score);
          if (ta !== tb) return tb - ta;
        }
        var av = priceOf(a.it.r), bv = priceOf(b.it.r);
        if (av === null && bv === null) return 0;
        if (av === null) return 1;
        if (bv === null) return -1;
        return plan.sort === 'asc' ? av - bv : bv - av;
      });
    } else if (kws.length) {
      scored.sort(function (a, b) {
        if (b.score !== a.score) return b.score - a.score;
        var av = priceOf(a.it.r), bv = priceOf(b.it.r);
        if (av === null) return 1;
        if (bv === null) return -1;
        return av - bv;
      });
    }

    var total = scored.length;

    /* 聚合：按项目 */
    var byProject = {};
    for (var x = 0; x < scored.length; x++) {
      var rr = scored[x].it.r;
      var pk = cleanProject(rr.project) || '（未填）';
      if (!byProject[pk]) byProject[pk] = { key: pk, count: 0, sum: 0, min: null, max: null, priced: 0 };
      var g = byProject[pk];
      g.count++;
      var price = Number(rr.buyPrice);
      if (!isNaN(price) && rr.buyPrice != null && rr.buyPrice !== '') {
        g.sum += price; g.priced++;
        if (g.min === null || price < g.min) g.min = price;
        if (g.max === null || price > g.max) g.max = price;
      }
    }
    var aggProject = Object.keys(byProject).map(function (k) {
      var g = byProject[k];
      g.avg = g.priced ? Math.round(g.sum / g.priced) : null;
      return g;
    }).sort(function (a, b) { return b.count - a.count; });

    /* 聚合：按供应商 */
    var bySup = {};
    for (var y = 0; y < scored.length; y++) {
      var sr = scored[y].it.r;
      var sk2 = (sr.supplier && !isBlank(sr.supplier)) ? String(sr.supplier).trim() : '（未填）';
      if (!bySup[sk2]) bySup[sk2] = { key: sk2, count: 0, sum: 0, min: null, priced: 0 };
      var sg = bySup[sk2];
      sg.count++;
      var sp2 = Number(sr.buyPrice);
      if (!isNaN(sp2) && sr.buyPrice != null && sr.buyPrice !== '') {
        sg.sum += sp2; sg.priced++;
        if (sg.min === null || sp2 < sg.min) sg.min = sp2;
      }
    }
    var aggSup = Object.keys(bySup).map(function (k) {
      var g = bySup[k];
      g.avg = g.priced ? Math.round(g.sum / g.priced) : null;
      return g;
    }).sort(function (a, b) { return b.count - a.count; });

    /* 价格统计 */
    var prices = [];
    for (var z = 0; z < scored.length; z++) {
      var pz = Number(scored[z].it.r.buyPrice);
      if (!isNaN(pz) && scored[z].it.r.buyPrice != null && scored[z].it.r.buyPrice !== '') prices.push(pz);
    }
    var priceStat = null;
    if (prices.length) {
      var sum = prices.reduce(function (a, b) { return a + b; }, 0);
      priceStat = {
        count: prices.length,
        min: Math.min.apply(null, prices),
        max: Math.max.apply(null, prices),
        avg: Math.round(sum / prices.length)
      };
    }

    return {
      total: total,
      limited: scored.slice(0, plan.limit),
      all: scored,
      aggProject: aggProject,
      aggSup: aggSup,
      priceStat: priceStat,
      filters: ef,
      relaxNote: relaxNote,
      fallback: fallback
    };
  }

  /* ---------------- 主入口 ---------------- */
  function ask(text, idx) {
    var plan = parse(text, idx);
    var res = execute(plan, idx);

    /* 结果为空：给候选建议 */
    if (res.total === 0) {
      var suggestions = [];
      if (plan.keywords.length) {
        var kw0 = plan.keywords[0];
        var cand = idx.items.map(function (it) {
          return { name: it.r.name, s: Math.max(scoreText(it.n, kw0, it.bg), it.mn ? scoreText(it.mn, kw0) : 0) };
        }).filter(function (c) { return c.s > 18; })
          .sort(function (a, b) { return b.s - a.s; });
        var seen = {};
        for (var i = 0; i < cand.length && suggestions.length < 5; i++) {
          if (!seen[cand[i].name]) { seen[cand[i].name] = 1; suggestions.push(cand[i].name); }
        }
      }
      return { plan: plan, result: res, type: 'empty', suggestions: suggestions };
    }

    var type = 'rows';
    if (plan.intent === 'countSupplier') type = 'countSupplier';
    else if (plan.intent === 'aggProject') type = 'aggProject';
    else if (plan.intent === 'supplierOf') type = 'supplierOf';
    else if (plan.intent === 'compare') type = 'compare';
    else if (!plan.keywords.length) type = 'rows';

    return { plan: plan, result: res, type: type, suggestions: [] };
  }

  return {
    buildIndex: buildIndex,
    parse: parse,
    execute: execute,
    ask: ask,
    norm: norm,
    cleanProject: cleanProject,
    scoreText: scoreText
  };
});
