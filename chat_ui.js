/* ============================================================
 * chat_ui.js — 物料价格对话查询界面
 * 纯前端浮窗，复用主表数据（含浏览器本地手工录入），不走网络。
 * ============================================================ */
(function () {
  'use strict';

  var E = window.ChatEngine;
  if (!E) { console.warn('ChatEngine 未加载，对话查询不可用'); return; }

  var cache = { key: '', idx: null, count: 0 };

  function getIndex() {
    var rows;
    if (typeof window.allData === 'function') rows = window.allData();
    else if (typeof BASE_DATA !== 'undefined') rows = BASE_DATA;   // materials_data.js 的顶层 const 不挂 window
    else rows = [];
    var last = rows.length ? (rows[rows.length - 1] && rows[rows.length - 1].id) : 0;
    var key = rows.length + ':' + last;
    if (cache.key !== key || !cache.idx) {
      cache.idx = E.buildIndex(rows);
      cache.key = key;
      cache.count = cache.idx.items.length;
    }
    return cache.idx;
  }

  /* ---------- 格式化 ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(v) {
    if (v === null || v === undefined || v === '' || v === '/') return '—';
    var n = Number(v);
    if (isNaN(n)) return esc(v);
    return '¥' + n.toLocaleString('zh-CN', { maximumFractionDigits: 2 });
  }
  function num(v) {
    if (v === null || v === undefined || v === '') return '—';
    return Number(v).toLocaleString('zh-CN', { maximumFractionDigits: 0 });
  }
  function projShort(p) {
    var s = E.cleanProject(p).replace(/（[^）]*）/g, '').replace(/\([^)]*\)/g, '');
    return s.length > 8 ? s.slice(0, 8) + '…' : s;
  }
  function dash(v) { return (v === null || v === undefined || v === '' || v === '/') ? '—' : esc(v); }

  /* ---------- 表格渲染 ---------- */
  function table(headers, rows, opt) {
    opt = opt || {};
    if (!rows.length) return '';
    var h = '<table class="cq-tbl"><thead><tr>';
    for (var i = 0; i < headers.length; i++) h += '<th>' + esc(headers[i]) + '</th>';
    h += '</tr></thead><tbody>';
    for (var r = 0; r < rows.length; r++) {
      h += '<tr>' + rows[r].map(function (c) { return '<td>' + c + '</td>'; }).join('') + '</tr>';
    }
    h += '</tbody></table>';
    if (opt.more) h += '<div class="cq-more">' + opt.more + '</div>';
    return h;
  }

  function rowCells(r) {
    return [
      esc(r.name),
      dash(r.model),
      dash(r.brand),
      '<b>' + money(r.buyPrice) + '</b>',
      dash(r.supplier),
      '<span class="cq-proj">' + esc(projShort(r.project)) + '</span>'
    ];
  }

  /* ---------- 生成回答 ---------- */
  function buildAnswer(q) {
    var idx = getIndex();
    var out = E.ask(q, idx);
    var plan = out.plan, res = out.result;
    var html = '';
    var chips = [];

    /* 条件标签 */
    var tags = [];
    plan.entities.forEach(function (e) {
      var label = e.type === 'project' ? '项目' : e.type === 'system' ? '系统' :
        e.type === 'supplier' ? '供应商' : '品牌/厂商';
      tags.push(label + '：' + e.label);
    });
    if (plan.priceCond) tags.push('单价 ' + (plan.priceCond.op === 'gt' ? '>' : '<') + ' ' + num(plan.priceCond.val) + ' 元');
    if (plan.keywords.length) tags.push('关键词：' + plan.keywords.join(' / '));
    if (plan.sort) tags.push(plan.sort === 'asc' ? '按单价从低到高' : '按单价从高到低');

    /* 空结果 */
    if (out.type === 'empty') {
      var inAll = res.fallback && res.fallback.scope === 'all';
      html += '<div class="cq-line">没有找到匹配的记录。';
      if (inAll) {
        html += '<br><span class="cq-hint">这个项目里没有，但全库有 <b>' + res.fallback.total + '</b> 条相关记录。</span>';
      } else if (res.fallback && res.fallback.scope === 'project') {
        html += '<br><span class="cq-hint">该项目共 <b>' + res.fallback.total + '</b> 条记录，但没有这一种。</span>';
      }
      html += '</div>';
      if (out.suggestions.length) {
        html += '<div class="cq-sub">' + (inAll ? '全库中相近的物料：' : '你可能想找：') + '</div><div class="cq-chips">';
        out.suggestions.forEach(function (s) {
          chips.push(s);
          html += '<span class="cq-chip" data-q="' + esc(s) + '">' + esc(s) + '</span>';
        });
        html += '</div>';
      }
      return { html: html, tags: tags, chips: chips, count: 0 };
    }

    var st = res.priceStat;

    /* 供应商数量统计 */
    if (out.type === 'countSupplier') {
      var sup = res.aggSup.filter(function (g) { return g.key !== '（未填）'; });
      html += '<div class="cq-line">库里共 <b>' + sup.length + '</b> 家供应商，覆盖 <b>' + num(res.total) + '</b> 条记录。</div>';
      html += '<div class="cq-sub">供货条数最多的 15 家</div>';
      html += table(['供应商', '条数', '最低单价', '平均单价'], sup.slice(0, 15).map(function (g) {
        return [esc(g.key), num(g.count), money(g.min), money(g.avg)];
      }));
      return { html: html, tags: tags, chips: chips, count: res.total };
    }

    /* 按项目聚合 */
    if (out.type === 'aggProject') {
      html += '<div class="cq-line">命中 <b>' + num(res.total) + '</b> 条，分布在 <b>' + res.aggProject.length + '</b> 个项目。</div>';
      html += table(['项目', '条数', '最低单价', '最高单价', '均价'], res.aggProject.map(function (g) {
        return [esc(projShort(g.key)), num(g.count), money(g.min), money(g.max), money(g.avg)];
      }));
      if (res.limited.length) {
        html += '<div class="cq-sub">明细（前 ' + Math.min(8, res.limited.length) + ' 条）</div>';
        html += table(['物料', '型号', '品牌', '单价', '供应商', '项目'],
          res.limited.slice(0, 8).map(function (x) { return rowCells(x.it.r); }));
      }
      return { html: html, tags: tags, chips: chips, count: res.total };
    }

    /* 供应商归属 */
    if (out.type === 'supplierOf') {
      var row = res.limited[0] ? res.limited[0].it.r : null;
      html += '<div class="cq-line">';
      if (row) {
        html += '「' + esc(row.name) + '」相关记录 <b>' + num(res.total) + '</b> 条';
        if (st) html += '，单价 ' + money(st.min) + ' ~ ' + money(st.max);
        html += '。';
      } else {
        html += '共找到 <b>' + num(res.total) + '</b> 条记录。';
      }
      html += '</div>';
      html += '<div class="cq-sub">供货方</div>';
      html += table(['供应商', '条数', '最低单价', '均价'], res.aggSup.slice(0, 12).map(function (g) {
        return [esc(g.key), num(g.count), money(g.min), money(g.avg)];
      }));
      return { html: html, tags: tags, chips: chips, count: res.total };
    }

    /* 默认：明细列表 */
    var line = '找到 <b>' + num(res.total) + '</b> 条记录';
    if (st) {
      line += '，单价 ' + money(st.min) + ' ~ ' + money(st.max) + '，均价 <b>' + money(st.avg) + '</b>';
    } else {
      line += '（这些记录都没有填单价）';
    }
    line += '。';
    if (res.total > 1 && st && st.min >= 100 && st.max > st.min * 20) {
      line += '<br><span class="cq-warn">最高价是最低价的 ' + Math.round(st.max / st.min) + ' 倍，可能混入了配件或按米/按只计价的行，注意核对单位。</span>';
    }
    if (res.relaxNote) line += '<br><span class="cq-hint">' + esc(res.relaxNote) + '</span>';
    html += '<div class="cq-line">' + line + '</div>';

    if (res.aggProject.length > 1 && plan.intent !== 'rows') {
      html += '<div class="cq-sub">按项目分布</div>';
      html += table(['项目', '条数', '最低', '最高', '均价'], res.aggProject.slice(0, 8).map(function (g) {
        return [esc(projShort(g.key)), num(g.count), money(g.min), money(g.max), money(g.avg)];
      }));
    }

    html += table(['物料', '型号', '品牌', '单价', '供应商', '项目'],
      res.limited.map(function (x) { return rowCells(x.it.r); }),
      { more: res.total > res.limited.length ? '共 ' + num(res.total) + ' 条，这里显示前 ' + res.limited.length + ' 条' : '' });

    return { html: html, tags: tags, chips: chips, count: res.total };
  }

  /* ---------- DOM ---------- */
  var fab, panel, bodyEl, inputEl, isOpen = false;

  function injectStyle() {
    var css = ''
      + '#cqFab{position:fixed;right:26px;bottom:26px;width:56px;height:56px;border-radius:50%;background:#1a6ee0;color:#fff;'
      + 'display:flex;align-items:center;justify-content:center;font-size:15px;font-weight:600;cursor:pointer;'
      + 'box-shadow:0 6px 20px rgba(26,110,224,.38);z-index:9998;user-select:none;transition:transform .15s}'
      + '#cqFab:hover{transform:scale(1.06)}'
      + '#cqPanel{position:fixed;right:26px;bottom:26px;width:470px;max-width:calc(100vw - 32px);height:640px;max-height:calc(100vh - 52px);'
      + 'background:#fff;border-radius:16px;box-shadow:0 12px 40px rgba(0,0,0,.16);display:none;flex-direction:column;'
      + 'z-index:9999;overflow:hidden;font-size:13px}'
      + '#cqPanel.open{display:flex}'
      + '.cq-head{background:#1a6ee0;color:#fff;padding:13px 16px;display:flex;align-items:center;gap:10px;flex-shrink:0}'
      + '.cq-head .cq-title{font-size:14px;font-weight:600}'
      + '.cq-head .cq-meta{font-size:11px;opacity:.82}'
      + '.cq-head .cq-act{margin-left:auto;display:flex;gap:6px}'
      + '.cq-head button{background:rgba(255,255,255,.18);color:#fff;border:none;border-radius:6px;padding:4px 9px;font-size:12px;cursor:pointer}'
      + '.cq-head button:hover{background:rgba(255,255,255,.3)}'
      + '.cq-body{flex:1;overflow-y:auto;padding:14px;background:#f5f7fa}'
      + '.cq-msg{display:flex;margin-bottom:12px}'
      + '.cq-msg.me{justify-content:flex-end}'
      + '.cq-bub{max-width:92%;background:#fff;border-radius:12px;padding:10px 12px;box-shadow:0 1px 4px rgba(0,0,0,.06);line-height:1.6}'
      + '.cq-msg.me .cq-bub{background:#1a6ee0;color:#fff;max-width:78%}'
      + '.cq-line{font-size:13px;color:#2c3e50;margin-bottom:8px}'
      + '.cq-sub{font-size:12px;color:#8492a6;margin:10px 0 5px}'
      + '.cq-hint{font-size:12px;color:#8492a6}'
      + '.cq-warn{font-size:12px;color:#e6a23c}'
      + '.cq-tbl{width:100%;border-collapse:collapse;font-size:11.5px;margin-bottom:4px}'
      + '.cq-tbl th{background:#f0f4f9;color:#5e6d82;font-weight:500;padding:4px 5px;text-align:left;white-space:nowrap;font-size:11px}'
      + '.cq-tbl td{padding:4px 5px;border-top:1px solid #eef1f5;vertical-align:top}'
      + '.cq-tbl td:nth-child(4){white-space:nowrap;color:#d03050}'
      + '.cq-tbl tr:hover td{background:#f7faff}'
      + '.cq-proj{color:#8492a6;font-size:10.5px}'
      + '.cq-more{font-size:11px;color:#8492a6;margin-top:4px}'
      + '.cq-tags{margin-top:8px;display:flex;flex-wrap:wrap;gap:4px}'
      + '.cq-tag{font-size:10.5px;background:#eef4fe;color:#1a6ee0;padding:1px 6px;border-radius:8px;line-height:16px}'
      + '.cq-src{font-size:10.5px;color:#b3bec9;margin-top:6px}'
      + '.cq-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}'
      + '.cq-chip{font-size:12px;background:#fff;border:1px solid #d6e2f5;color:#1a6ee0;padding:4px 10px;border-radius:14px;cursor:pointer}'
      + '.cq-chip:hover{background:#eef4fe}'
      + '.cq-foot{flex-shrink:0;padding:10px;background:#fff;border-top:1px solid #eef1f5;display:flex;gap:8px;align-items:flex-end}'
      + '.cq-foot textarea{flex:1;resize:none;height:38px;max-height:96px;padding:9px 11px;border:1px solid #dcdfe6;border-radius:8px;'
      + 'font-size:13px;font-family:inherit;outline:none;line-height:1.4}'
      + '.cq-foot textarea:focus{border-color:#1a6ee0}'
      + '.cq-foot button{background:#1a6ee0;color:#fff;border:none;border-radius:8px;padding:0 16px;height:38px;font-size:13px;cursor:pointer}'
      + '.cq-foot button:disabled{background:#b9cbe8;cursor:default}'
      + '.cq-welcome{font-size:12.5px;color:#5e6d82;line-height:1.7}'
      + '.cq-welcome b{color:#1a6ee0}';
    var s = document.createElement('style');
    s.textContent = css;
    document.head.appendChild(s);
  }

  function scrollBottom() { bodyEl.scrollTop = bodyEl.scrollHeight; }

  function addMe(text) {
    var d = document.createElement('div');
    d.className = 'cq-msg me';
    d.innerHTML = '<div class="cq-bub">' + esc(text) + '</div>';
    bodyEl.appendChild(d);
    scrollBottom();
  }

  function addBot(payload) {
    var d = document.createElement('div');
    d.className = 'cq-msg';
    var h = '<div class="cq-bub">' + payload.html;
    if (payload.tags && payload.tags.length) {
      h += '<div class="cq-tags">';
      payload.tags.forEach(function (t) { h += '<span class="cq-tag">' + esc(t) + '</span>'; });
      h += '</div>';
    }
    h += '<div class="cq-src">基于本地 ' + (cache.count ? num(cache.count) : '—') + ' 条数据'
      + (payload.count != null ? ' · 匹配 ' + num(payload.count) + ' 条' : '') + '</div>';
    h += '</div>';
    d.innerHTML = h;
    bodyEl.appendChild(d);
    scrollBottom();
  }

  function addTyping() {
    var d = document.createElement('div');
    d.className = 'cq-msg cq-typing';
    d.innerHTML = '<div class="cq-bub" style="color:#8492a6">检索中…</div>';
    bodyEl.appendChild(d);
    scrollBottom();
    return d;
  }

  function ask(q) {
    q = String(q || '').trim();
    if (!q) return;
    addMe(q);
    inputEl.value = '';
    var t = addTyping();
    setTimeout(function () {
      var payload;
      try {
        payload = buildAnswer(q);
      } catch (err) {
        payload = { html: '<div class="cq-line" style="color:#d03050">解析出错了：' + esc(err.message) + '</div>', tags: [], count: 0 };
      }
      if (t.parentNode) t.parentNode.removeChild(t);
      addBot(payload);
    }, 90);
  }

  function welcome() {
    var idx = null;
    try { idx = getIndex(); } catch (e) { /* 数据异常时仍允许打开面板 */ }
    var html = '<div class="cq-welcome">直接问我，例如：</div>'
      + '<div class="cq-chips">'
      + ['施耐德PLC多少钱', '最便宜的交换机', '超过10万的设备', '谁供的A端PLC', '一共有多少家供应商', '摄像机各项目价格对比']
        .map(function (q) { return '<span class="cq-chip" data-q="' + esc(q) + '">' + esc(q) + '</span>'; })
        .join('')
      + '</div>'
      + '<div class="cq-line" style="margin-top:12px;font-size:12px;color:#8492a6">'
      + (idx
        ? '当前库内 <b>' + num(idx.items.length) + '</b> 条记录、' + idx.projects.length + ' 个项目、' + idx.suppliers.length + ' 家供应商。<br>'
        : '')
      + '全部在本地检索，不联网、不上传任何数据。</div>';
    addBot({ html: html, tags: [], count: null });
  }

  function open() {
    panel.classList.add('open');
    fab.style.display = 'none';
    isOpen = true;
    if (!bodyEl.dataset.inited) { welcome(); bodyEl.dataset.inited = '1'; }
    setTimeout(function () { inputEl.focus(); }, 60);
  }
  function close() {
    panel.classList.remove('open');
    fab.style.display = 'flex';
    isOpen = false;
  }

  function init() {
    injectStyle();

    fab = document.createElement('div');
    fab.id = 'cqFab';
    fab.textContent = '问价格';
    fab.onclick = open;

    panel = document.createElement('div');
    panel.id = 'cqPanel';
    panel.innerHTML = ''
      + '<div class="cq-head">'
      + '  <div><div class="cq-title">物料价格助手</div><div class="cq-meta">本地检索 · 不联网</div></div>'
      + '  <div class="cq-act"><button id="cqClear">清空</button><button id="cqClose">收起</button></div>'
      + '</div>'
      + '<div class="cq-body" id="cqBody"></div>'
      + '<div class="cq-foot">'
      + '  <textarea id="cqInput" placeholder="例如：施耐德PLC多少钱 / 最便宜的交换机 / 超过10万的设备"></textarea>'
      + '  <button id="cqSend">发送</button>'
      + '</div>';

    document.body.appendChild(fab);
    document.body.appendChild(panel);

    bodyEl = document.getElementById('cqBody');
    inputEl = document.getElementById('cqInput');

    document.getElementById('cqClose').onclick = close;
    document.getElementById('cqClear').onclick = function () {
      bodyEl.innerHTML = '';
      welcome();
    };
    document.getElementById('cqSend').onclick = function () { ask(inputEl.value); };

    inputEl.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        ask(inputEl.value);
      }
    });

    bodyEl.addEventListener('click', function (e) {
      var chip = e.target.closest('.cq-chip');
      if (chip && chip.dataset.q) ask(chip.dataset.q);
    });

    /* 主表的搜索框旁挂一个入口，方便从搜索转成对话 */
    var qBox = document.getElementById('q');
    if (qBox) {
      qBox.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && e.ctrlKey) {
          e.preventDefault();
          open();
          ask(qBox.value);
        }
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
