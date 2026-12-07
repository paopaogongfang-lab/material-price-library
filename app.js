const LS_KEY = "material_price_db_manual";
const RATING_KEY = "material_price_db_ratings";
let manual = JSON.parse(localStorage.getItem(LS_KEY) || "[]");
let ratings = JSON.parse(localStorage.getItem(RATING_KEY) || "{}"); // {记录id: 评价文本}，覆盖源数据
let editRatingId = null;
let sortKey = null, sortAsc = true;

function allData() {
  return BASE_DATA.concat(manual.map(m => ({...m, _manual: true})));
}
function diff(r){ return (r.salePrice||0) && (r.buyPrice!=null) ? +( (r.salePrice||0) - (r.buyPrice||0) ).toFixed(2) : null; }
function fmt(v){ return v==null||v===""?"—":(typeof v==="number"?v.toLocaleString("zh-CN",{maximumFractionDigits:2}):v); }
/* 供应商考核等级（2026-11-02 重建，2026-11-03 补主键名）
   数据源：2026年第一/二季度供应商考核数据--已完成.xlsx（总分+等级）、2025年供应商复评数据分析-已完成.xlsx
   说明：库内供应商名多为品牌简称或分包方自采，能对应到考核主体的仅 16 家（覆盖 613 条记录）
   取值：优先 2026Q2，其次 2026Q1，仅有复评时取 2025复评
   供应商名统一去掉 1/2/3 等数字后缀后并入主名，故按主键名建表，不再保留别名键
   优先级：手写评价 > 源数据rating > 此处 */
const SUP_ASSESS={
  "华信自动化": "2026Q1 B级(82)",
  "中科智联": "2026Q1 B级(81)",
  "恒通电气": "2026Q1 B级(80)",
  "瑞德仪表": "2026Q1 A级(91)",
  "安捷科技": "2026Q2 B级(83)",
  "博远自控": "2026Q1 A级(89)",
  "天启智能": "2026Q1 B级(84)",
  "凯达电子": "2026Q2 B级(80)",
};
/* 读取记录的最终评价：手写 > 源数据rating > 供应商考核等级 */
function getRating(r){
  if(ratings[r.id]!==undefined)return ratings[r.id];
  if(r.rating)return r.rating;
  return (r.supplier&&SUP_ASSESS[r.supplier])||"";
}
/* 判断当前评价是否来自考核表自动带入 */
function ratingFromAssess(r){ return ratings[r.id]===undefined && !(r.rating) && !!(r.supplier&&SUP_ASSESS[r.supplier]); }
/* 供应商评价标签：按关键词分色 */
function ratingTag(v){
  if(v==null||v==="")return "—";
  const s=String(v);
  let cls="";
  if(/优|好|满意|a/i.test(s))cls="rt-good";
  else if(/良|b/i.test(s))cls="rt-fair";
  else if(/中|一般|合格|c/i.test(s))cls="rt-mid";
  else if(/差|不满|d/i.test(s))cls="rt-bad";
  return cls?`<span class="tag ${cls}" title="${s}">${s}</span>`:`<span title="${s}">${s}</span>`;
}

function initFilters(){
  const d = allData();
  fill("fCat",[...new Set(d.map(x=>x.category).filter(Boolean))]);
  fill("fSup",[...new Set(d.map(x=>x.supplier).filter(s=>s&&s!=="0"))]);
  fill("fProj",[...new Set(d.map(x=>x.project).filter(Boolean))]);
  document.getElementById("supList").innerHTML=[...new Set(d.map(x=>x.supplier).filter(s=>s&&s!=="0"))].map(s=>`<option value="${s}">`).join("");
  document.getElementById("sysList").innerHTML=[...new Set(d.map(x=>x.system).filter(Boolean))].map(s=>`<option value="${s}">`).join("");
}
function fill(id,arr){
  const el=document.getElementById(id);
  const cur=el.value;
  /* 超长名称（如近百字的项目全称）下拉只显示截断文本，value 保持完整 */
  el.innerHTML=el.options[0].outerHTML+arr.sort().map(v=>{
    const full=String(v).replace(/&/g,"&amp;").replace(/"/g,"&quot;").replace(/</g,"&lt;");
    const txt=String(v).length>28?String(v).slice(0,28)+"…":String(v);
    return `<option value="${full}" title="${full}">${txt.replace(/&/g,"&amp;").replace(/</g,"&lt;")}</option>`;
  }).join("");
  el.value=cur;
}
/* 时间筛选辅助：把 "2024-03" / "2024" / "2024/8" 等采购日期解析为 年*12+月 序号；无法解析返回 null */
function parseYm(s){
  if(s==null)return null;
  const m=/^(\d{4})\D?(\d{1,2})?/.exec(String(s).trim());
  if(!m)return null;
  const y=+m[1], mo=m[2]?+m[2]:1;
  if(y<1900||y>2100||mo<1||mo>12)return null;
  return y*12+mo;
}
function filtered(){
  const q=document.getElementById("q").value.trim().toLowerCase();
  const kws=q?q.split(/\s+/):[];
  const cat=document.getElementById("fCat").value, sup=document.getElementById("fSup").value, proj=document.getElementById("fProj").value;
  const time=+document.getElementById("fTime").value||0; // 往前推的月数：0/6/12/24/36
  const now=new Date();
  const cutMon=time?(now.getFullYear()*12+(now.getMonth()+1)-time):0;
  let d=allData().filter(r=>{
    if(cat&&r.category!==cat)return false;
    if(sup&&r.supplier!==sup)return false;
    if(proj&&r.project!==proj)return false;
    if(time){
      const ym=parseYm(r.date);
      if(ym==null||ym<cutMon)return false;
    }
    if(kws.length){
      const hay=(r.name+" "+(r.code||"")+" "+(r.model||"")+" "+(r.brand||"")+" "+(r.supplier||"")+" "+(r.system||"")+" "+getRating(r)+" "+(r.maker||"")).toLowerCase();
      return kws.every(k=>hay.includes(k));
    }
    return true;
  });
  if(sortKey){
    d.sort((a,b)=>{
      let va=sortKey==="diff"?diff(a):a[sortKey], vb=sortKey==="diff"?diff(b):b[sortKey];
      if(va==null)return 1; if(vb==null)return -1;
      if(typeof va==="string")return sortAsc?va.localeCompare(vb,"zh"):vb.localeCompare(va,"zh");
      return sortAsc?va-vb:vb-va;
    });
  }
  return d;
}
function sortBy(k){ if(sortKey===k)sortAsc=!sortAsc; else {sortKey=k;sortAsc=true;} pageLimit=200; render(); }
/* 单行渲染模板（o.badge=重复角标HTML，o.member=是否为合并展开明细行） */
function rowHtml(r,o){
  o=o||{};
  const badge=o.badge||"";
  const extra=o.member?' class="dup-member"':"";
  return `<tr${extra}>
<td style="max-width:90px;overflow:hidden;text-overflow:ellipsis" title="${r.code||''}">${fmt(r.code)}</td>
<td><b style="display:inline-block;max-width:140px;overflow:hidden;text-overflow:ellipsis;vertical-align:middle" title="${r.name}">${r.name}</b>${badge}${r._manual?' <span class="tag manual">手工</span>':''}</td>
<td style="max-width:150px;overflow:hidden;text-overflow:ellipsis" title="${r.model||''}">${fmt(r.model)}</td>
<td style="max-width:70px;overflow:hidden;text-overflow:ellipsis" title="${r.brand||''}">${fmt(r.brand)}</td>
<td>${fmt(r.unit)}</td>
<td><b>${fmt(r.buyPrice)}</b></td>
<td style="max-width:110px;overflow:hidden;text-overflow:ellipsis" title="${r.supplier||''}">${r.supplier&&r.supplier!=="0"?`<span class="tag">${r.supplier}</span>`:"—"}</td>
<td style="cursor:pointer" onclick="editRating(${r.id})">${(()=>{const rt=getRating(r);return rt?ratingTag(rt):'<span style="color:#b6c2d0">＋评价</span>';})()}</td>
<td style="max-width:90px;overflow:hidden;text-overflow:ellipsis" title="${r.system||''}">${fmt(r.system)}</td>
<td style="max-width:90px;overflow:hidden;text-overflow:ellipsis" title="${r.category||''}">${fmt(r.category)}</td>
<td><span style="display:inline-block;max-width:110px;overflow:hidden;text-overflow:ellipsis;vertical-align:middle" title="${r.project||''}">${fmt(r.project)}</span><span style="color:#8492a6;margin-left:5px">${fmt(r.date)}</span></td>
<td style="max-width:110px;overflow:hidden;text-overflow:ellipsis" title="${r.payTerms||''}">${fmt(r.payTerms)}</td>
<td style="max-width:100px;overflow:hidden;text-overflow:ellipsis" title="${r.note||''}">${fmt(r.note)}</td>
<td>${r._manual?`<span class="del" onclick="delRec(${r.id})">删除</span>`:""}</td>
</tr>`;
}
/* 合并重复：按 名称+型号+品牌+单价+供应商 分组 */
function groupKey(r){ return [r.name,(r.model||""),(r.brand||""),(r.buyPrice??""),(r.supplier||"")].join("||"); }
let mergeOpen=new Set();
function toggleMergeOpen(k){ if(mergeOpen.has(k))mergeOpen.delete(k); else mergeOpen.add(k); render(); }
function escAttr(s){ return encodeURIComponent(s); }
/* 分批渲染：库内已超万条，一次性铺 DOM 会卡死浏览器（2026-11-27） */
let pageLimit=200;
function loadMore(){ pageLimit+=300; render(); }
function render(){
  const d=filtered();
  const mergeOn=document.getElementById("mergeDup").checked;
  let lines=[],countText;
  if(mergeOn){
    const groups=[]; const gidx=new Map();
    for(const r of d){
      const k=groupKey(r);
      if(gidx.has(k)){groups[gidx.get(k)].push(r);}else{gidx.set(k,groups.length);groups.push([r]);}
    }
    for(const g of groups){
      const r=g[0],k=groupKey(r),N=g.length;
      const badge=N>1?`<span class="dup-badge" onclick="toggleMergeOpen('${escAttr(k)}')" title="点击展开/收起明细">×${N}${mergeOpen.has(k)?" ▲":" ▼"}</span>`:"";
      lines.push({r,o:{badge}});
      if(N>1&&mergeOpen.has(k)) for(const m of g.slice(1)) lines.push({r:m,o:{member:true}});
    }
    countText=`共 ${d.length} 条记录 · 合并重复后 ${groups.length} 组`;
  }else{
    lines=d.map(r=>({r,o:{}}));
    countText=`共 ${d.length} 条记录`;
  }
  const total=lines.length;
  const shown=lines.slice(0,pageLimit);
  document.getElementById("tbody").innerHTML=shown.map(x=>rowHtml(x.r,x.o)).join("");
  document.getElementById("count").innerHTML=countText+(total>pageLimit
    ? `<button class="ghost more-btn" onclick="loadMore()">显示更多（已显示 ${shown.length} / ${total} 行）</button>`
    : "");
  const all=allData();
  document.getElementById("stTotal").textContent=all.length;
  document.getElementById("stSupplier").textContent=new Set(all.map(x=>x.supplier).filter(s=>s&&s!=="0")).size;
  document.getElementById("stProject").textContent=new Set(all.map(x=>x.project).filter(Boolean)).size;
}
function resetFilter(){ ["q"].forEach(i=>document.getElementById(i).value="");["fCat","fSup","fProj","fTime"].forEach(i=>document.getElementById(i).value="");sortKey=null;pageLimit=200;render(); }

const dlg=document.getElementById("dlg");
function openAdd(){ dlg.showModal(); }
function saveRec(){
  const g=id=>document.getElementById(id).value.trim();
  const name=g("fName"), buy=g("fBuy"), sup=g("fSupIn");
  if(!name||!buy||!sup){ alert("物料名称、采购价、供应商为必填项");return; }
  manual.push({
    id: Date.now(), name, code:g("fCode"), model:g("fModel"), brand:g("fBrand"), unit:g("fUnit"),
    qty:null, salePrice:null, buyPrice:+buy,
    supplier:sup, system:g("fSys"), rating:g("fRating"), sourceType:"", maker:"", category:g("fCatIn"),
    project:g("fProjIn"), date:g("fDate"), payTerms:g("fPay"), note:g("fNote")
  });
  localStorage.setItem(LS_KEY,JSON.stringify(manual));
  dlg.close(); ["fName","fCode","fModel","fBrand","fUnit","fBuy","fSupIn","fSys","fRating","fProjIn","fDate","fCatIn","fPay","fNote"].forEach(i=>document.getElementById(i).value="");
  initFilters(); render();
}
function delRec(id){
  if(!confirm("确定删除这条手工记录？"))return;
  manual=manual.filter(m=>m.id!==id);
  localStorage.setItem(LS_KEY,JSON.stringify(manual));
  initFilters(); render();
}
/* ========== 点击编辑供应商评价 ========== */
function editRating(id){
  const rec=allData().find(r=>r.id===id);
  if(!rec)return;
  editRatingId=id;
  const cur=getRating(rec);
  const quick=["优","良","中","差"];
  document.getElementById("ratingSel").value=quick.includes(cur)?cur:"";
  document.getElementById("ratingCustom").value=quick.includes(cur)?"":cur;
  document.getElementById("ratingInfo").textContent=
    `物料：${rec.name}${rec.model?"（"+rec.model+"）":""} ｜ 供应商：${rec.supplier&&rec.supplier!=="0"?rec.supplier:"—"}`+
    (ratingFromAssess(rec)?`\n（该记录的评价由 2026年供应商考核 自动带入，可在下方修改或覆盖；清除后将恢复显示考核等级）`:"");
  document.getElementById("dlgRating").showModal();
}
function saveRating(){
  if(editRatingId==null)return;
  const custom=document.getElementById("ratingCustom").value.trim();
  const sel=document.getElementById("ratingSel").value;
  const v=custom||sel; // 自定义评语优先
  if(v)ratings[editRatingId]=v; else delete ratings[editRatingId];
  localStorage.setItem(RATING_KEY,JSON.stringify(ratings));
  editRatingId=null;
  document.getElementById("dlgRating").close();
  render();
}
function exportXlsx(){
  const d=filtered().map(r=>({
    "物料编码":r.code,"物料名称":r.name,"规格型号":r.model,"品牌":r.brand,"单位":r.unit,
    "采购单价(含税)":r.buyPrice,
    "供应商":r.supplier,"供应商评价":getRating(r),"所属系统":r.system,"分类":r.category,
    "所属项目":r.project,"采购日期":r.date,"支付条款":r.payTerms||"","备注":r.note,"数据来源":r._manual?"手工录入":"项目导入"
  }));
  const ws=XLSX.utils.json_to_sheet(d);
  ws["!cols"]=[{wch:12},{wch:30},{wch:16},{wch:10},{wch:6},{wch:14},{wch:12},{wch:10},{wch:12},{wch:16},{wch:30},{wch:10},{wch:24},{wch:10}];
  const wb=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb,ws,"物料价格台账");
  XLSX.writeFile(wb,"物料历史价格台账_"+new Date().toISOString().slice(0,10)+".xlsx");
}
["q","fCat","fSup","fProj","fTime"].forEach(i=>document.getElementById(i).addEventListener("input",()=>{pageLimit=200;render();}));
initFilters(); render();

/* ========== Excel 导入功能 ========== */
const IMPORT_FIELDS=[
  {key:"name",label:"物料名称 *",req:true},
  {key:"code",label:"物料编码"},
  {key:"model",label:"规格型号"},
  {key:"brand",label:"品牌"},
  {key:"unit",label:"单位"},
  {key:"buyPrice",label:"采购价(含税) *",req:true},
  {key:"supplier",label:"供应商 *",req:true},
  {key:"rating",label:"供应商评价"},
  {key:"system",label:"所属系统"},
  {key:"category",label:"分类"},
  {key:"project",label:"所属项目"},
  {key:"date",label:"采购日期"},
  {key:"payTerms",label:"支付条款"},
  {key:"note",label:"备注"}
];
const HEADER_ALIASES={
  name:["物料名称","设备名称","名称","材料名称","品名","材料"],
  code:["物料编码","编码","物料编号","材料编码"],
  model:["规格型号","型号规格","型号","规格","规格/型号","型号/规格","型号规格/规格型号"],
  brand:["品牌","厂家","制造商","生产厂家"],
  unit:["单位","计量单位"],
  buyPrice:["采购单价(含税)","采购单价（含税）","采购单价","采购价","实际采购价","含税单价","采购价(含税)","采购价（含税）","报价","报价","合同单价","含税单价","采购合同单价","销售合同单价"],
  supplier:["供应商","供应商","供应商名称","厂家名称","供货商"],
  rating:["供应商评价","评价","供应商评级","评级","供方评价"],
  system:["所属系统","系统","所属子系统","系统分类"],
  category:["分类","类别","系统分类","设备分类"],
  project:["所属项目","项目","项目名称"],
  date:["采购日期","日期","采购时间","时间"],
  payTerms:["支付条款","付款方式","付款条件","支付方式","结算条款","付款条款","支付比例"]
};
let importData=[],importHeaders=[],importMapping={};
const dlgImport=document.getElementById("dlgImport");

function downloadTemplate(){
  const headers=["物料编码","物料名称","规格型号","品牌","单位","采购单价(含税)","供应商","供应商评价","所属系统","分类","所属项目","采购日期","支付条款","备注"];
  const sample=["","示例：门禁控制器","DCU-4K/品牌A","海康威视","套",1500,"供应商A","优","门禁系统","门禁系统","示例项目A","2025-09","预付款30%，到货款60%，质保金10%","这是示例行，导入前请删除"];
  const ws=XLSX.utils.aoa_to_sheet([headers,sample]);
  ws["!cols"]=[{wch:12},{wch:25},{wch:22},{wch:12},{wch:6},{wch:16},{wch:16},{wch:10},{wch:12},{wch:14},{wch:18},{wch:12},{wch:20}];
  const wb=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb,ws,"导入模板");
  XLSX.writeFile(wb,"物料价格库_导入模板.xlsx");
}

function importExcel(){ document.getElementById("fileInput").click(); }

function handleFile(e){
  const file=e.target.files[0];
  if(!file)return;
  const reader=new FileReader();
  reader.onload=function(evt){
    try{
      const data=new Uint8Array(evt.target.result);
      const wb=XLSX.read(data,{type:"array"});
      const ws=wb.Sheets[wb.SheetNames[0]];
      const rows=XLSX.utils.sheet_to_json(ws,{header:1,defval:""});
      if(rows.length<2){alert("文件内容为空或只有表头");return;}
      // 自动检测表头行：前5行中找包含"名称"或"型号"或"单价"的行
      let headerRow=0;
      for(let i=0;i<Math.min(5,rows.length);i++){
        if(rows[i].some(h=>/名称|型号|品牌|单价|供应商|项目/.test(String(h)))){
          headerRow=i;break;
        }
      }
      importHeaders=rows[headerRow].map(h=>String(h||"").trim());
      importData=rows.slice(headerRow+1).map(row=>
        row.map(c=>{
          const s=String(c||"").trim();
          if(s===""||s==="/"||s==="0"||s==="None"||s==="null")return"";
          if(/^-?[\d.,]+$/.test(s.replace(/\s/g,""))){
            const n=parseFloat(s.replace(/,/g,""));
            if(!isNaN(n))return n;
          }
          return s;
        })
      ).filter(row=>row.some(v=>v!==""));
      autoMapColumns();
      document.getElementById("importFileInfo").textContent=
        `文件：${file.name} ｜ Sheet：${wb.SheetNames[0]} ｜ 共 ${importData.length} 行数据`;
      document.getElementById("importProj").value="";
      renderImportMap();
      renderImportPreview();
      dlgImport.showModal();
    }catch(err){
      alert("解析失败："+err.message);
    }
  };
  reader.readAsArrayBuffer(file);
  e.target.value="";
}

function autoMapColumns(){
  importMapping={};
  for(const f of IMPORT_FIELDS){
    importMapping[f.key]=-1;
    const aliases=HEADER_ALIASES[f.key]||[];
    for(let i=0;i<importHeaders.length;i++){
      const h=importHeaders[i];
      if(!h)continue;
      const hNorm=h.replace(/\s/g,"").replace(/（/g,"(").replace(/）/g,")").toLowerCase();
      if(aliases.some(a=>{
        const aNorm=a.replace(/\s/g,"").replace(/（/g,"(").replace(/）/g,")").toLowerCase();
        return hNorm===aNorm||hNorm.includes(aNorm)||aNorm.includes(hNorm);
      })){
        importMapping[f.key]=i;
        break;
      }
    }
  }
}

function renderImportMap(){
  const html=IMPORT_FIELDS.map(f=>{
    const opts=["<option value='-1'>（不导入）</option>"]
      .concat(importHeaders.map((h,i)=>
        `<option value="${i}"${importMapping[f.key]===i?" selected":""}>${h||"列"+(i+1)}</option>`
      )).join("");
    return `<div><label>${f.label}</label><select id="map_${f.key}" onchange="onMapChange()">${opts}</select></div>`;
  }).join("");
  document.getElementById("importMap").innerHTML=html;
}

function onMapChange(){
  for(const f of IMPORT_FIELDS){
    importMapping[f.key]=+document.getElementById("map_"+f.key).value;
  }
  renderImportPreview();
}

function renderImportPreview(){
  const mapped=IMPORT_FIELDS.filter(f=>importMapping[f.key]>=0);
  const previewRows=importData.slice(0,5);
  let html="<thead><tr>";
  html+=mapped.map(f=>`<th>${f.label.replace(/ \*$/,"").replace(/ \(含税\)/,"")}</th>`).join("");
  html+="</tr></thead><tbody>";
  if(previewRows.length===0){
    html+="<tr><td colspan='"+mapped.length+"' style='text-align:center;color:#8492a6;padding:20px'>无数据</td></tr>";
  }else{
    html+=previewRows.map(row=>
      "<tr>"+mapped.map(f=>{
        const v=row[importMapping[f.key]]||"";
        return`<td title="${String(v)}">${v}</td>`;
      }).join("")+"</tr>"
    ).join("");
  }
  html+="</tbody>";
  document.getElementById("importPreview").innerHTML=html;
  const nameIdx=importMapping.name,buyIdx=importMapping.buyPrice;
  const valid=importData.filter(row=>{
    const n=nameIdx>=0?String(row[nameIdx]||"").trim():"";
    const b=buyIdx>=0?row[buyIdx]:null;
    return n&&b!=null&&b!=="";
  }).length;
  document.getElementById("importCount").textContent=
    `将导入 ${valid} 条有效记录（物料名称+采购价均非空）`;
}

function confirmImport(){
  const nameIdx=importMapping.name,buyIdx=importMapping.buyPrice,supIdx=importMapping.supplier;
  if(nameIdx<0||buyIdx<0){
    alert("请至少映射：物料名称、采购价 两列");return;
  }
  const defaultProj=document.getElementById("importProj").value.trim();
  let count=0,skip=0;
  for(const row of importData){
    const name=String(row[nameIdx]||"").trim();
    if(!name){skip++;continue;}
    const buyRaw=row[buyIdx];
    const buy=typeof buyRaw==="number"?buyRaw:parseFloat(String(buyRaw||"").replace(/,/g,""));
    if(!buy||isNaN(buy)){skip++;continue;}
    const sup=supIdx>=0?String(row[supIdx]||"").trim():"";
    if(!sup||sup==="/"||sup==="0"){skip++;continue;}
    const rec={
      id:Date.now()+count,
      name,
      code:importMapping.code>=0?String(row[importMapping.code]||"").trim():"",
      model:importMapping.model>=0?String(row[importMapping.model]||"").trim():"",
      brand:importMapping.brand>=0?String(row[importMapping.brand]||"").trim():"",
      unit:importMapping.unit>=0?String(row[importMapping.unit]||"").trim():"",
      qty:null,salePrice:null,buyPrice:buy,
      supplier:sup,system:importMapping.system>=0?String(row[importMapping.system]||"").trim():"",rating:importMapping.rating>=0?String(row[importMapping.rating]||"").trim():"",sourceType:"",maker:"",
      category:importMapping.category>=0?String(row[importMapping.category]||"").trim():"",
      project:importMapping.project>=0?(String(row[importMapping.project]||"").trim()||defaultProj):defaultProj,
      date:importMapping.date>=0?String(row[importMapping.date]||"").trim():"",
      payTerms:importMapping.payTerms>=0?String(row[importMapping.payTerms]||"").trim():"",
      note:importMapping.note>=0?String(row[importMapping.note]||"").trim():""
    };
    manual.push(rec);
    count++;
  }
  if(count>0){
    localStorage.setItem(LS_KEY,JSON.stringify(manual));
    initFilters();render();
  }
  dlgImport.close();
  alert(`导入完成！成功 ${count} 条，跳过 ${skip} 条无效行（名称/采购价/供应商为空）`);
}

/* ========== 版本更新日志（脱敏示例版） ========== */
const CHANGELOG=[
  {ver:"v1.7.4",date:"2026-12-03",tags:[["数据","data"],["修复",""]],items:[
    "新增示例数据集，覆盖 6 个项目、45 条记录、8 家虚构供应商，演示多项目跨系统比价场景",
    "优化工程量清单式重复行折叠：同型号同价但行号分散的记录判定为多台设备清单，折叠为一条单价参考；连续重复行判定为录入错误",
    "对话查询补充领域保护词，避免「站台门」「门禁」等复合词被单字停用词切碎导致查不到"
  ]},
  {ver:"v1.7.0",date:"2026-11-10",tags:[["功能",""]],items:[
    "新增对话式价格查询浮窗：纯本地规则引擎，不依赖任何外部服务，数据不出本机",
    "支持问法：查单价／价格排序（最便宜的交换机、前5贵的服务器）／价格区间（10万以上）／按项目·系统·品牌·供应商筛选／供应商归属／供应商数量统计／跨项目比价"
  ]},
  {ver:"v1.6.0",date:"2026-11-03",tags:[["性能",""]],items:[
    "列表明细改为分批渲染（每批 200 条 + 加载更多按钮），万级数据首屏不再卡顿"
  ]},
  {ver:"v1.5.0",date:"2026-09-02",tags:[["功能",""]],items:[
    "供应商考核等级自动带入评价字段，手写评价优先级高于自动带入值"
  ]},
  {ver:"v1.4.0",date:"2026-08-31",tags:[["功能",""]],items:[
    "新增供应商评价标签（按关键词自动分色）",
    "新增「合并重复项」视图：同项目内名称/型号/单价/供应商一致的记录折叠展示"
  ]},
  {ver:"v1.3.0",date:"2026-08-26",tags:[["功能",""]],items:[
    "新增 Excel 导入：智能列识别 + 字段映射 + 导入前预览，兼容台账 12 列与投标库 15 列两种格式",
    "统一记录字段结构为 18 字段，无数据字段一律置空而非填「/」"
  ]},
  {ver:"v1.0.0",date:"初始版本",tags:[["功能",""]],items:[
    "物料价格台账浏览、按项目/系统/品牌/供应商多维筛选、关键词搜索",
    "手工录入与修改，数据暂存 localStorage，可一键导出 Excel"
  ]}
];
function showChangelog(){
  document.getElementById("changelogBox").innerHTML=CHANGELOG.map(c=>`
<div class="log-item">
  <div class="log-head">
    <span class="log-ver">${c.ver}</span>
    <span class="log-date">${c.date}</span>
    ${c.tags.map(t=>`<span class="log-tag ${t[1]}">${t[0]}</span>`).join("")}
  </div>
  <ul>${c.items.map(i=>`<li>${i}</li>`).join("")}</ul>
</div>`).join("");
  document.getElementById("dlgLog").showModal();
}
