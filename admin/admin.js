/* 블록타운 관리자 콘솔 — BTAPI(Supabase) 전용. 설정/권한 없으면 입장 불가. */
(function(){
  const $ = (s,el=document)=>el.querySelector(s);
  const $$ = (s,el=document)=>[...el.querySelectorAll(s)];
  const esc = s => String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const won = n => n==null || n==='' ? '—' : Math.round(Number(n)).toLocaleString('ko-KR')+'원';
  const man = n => {
    if(n==null || n==='') return '—';
    n=Math.round(Number(n));
    if(n>=100000000){const e=Math.floor(n/100000000), r=Math.round((n%100000000)/10000); return e+'억'+(r?' '+r.toLocaleString()+'만':'')+'원';}
    return (n/10000).toLocaleString('ko-KR')+'만원';
  };
  const ymd = s => s ? String(s).slice(0,10) : '—';
  const toast = m => { const t=document.createElement('div'); t.className='toast'; t.textContent=m; document.body.appendChild(t); setTimeout(()=>t.remove(),2400); };
  const errMsg = e => (e && (e.message||e.error_description||String(e))) || '오류가 발생했습니다.';

  let me = null;
  let cache = { products:[], investments:[], members:[], inquiries:[], notices:[], faqs:[], partners:[], tax:[], track:null };

  function badgeProd(st){ const x=BTAPI.PROD_STATUS[st]||{label:st,cls:'gray'}; return `<span class="badge ${x.cls}">${x.label}</span>`; }
  function badgeInv(st){ const x=BTAPI.INV_STATUS[st]||{label:st,cls:'gray'}; return `<span class="badge ${x.cls}">${x.label}</span>`; }
  function badgePar(st){ const x=BTAPI.PARTNER_STATUS[st]||{label:st,cls:'gray'}; return `<span class="badge ${x.cls}">${x.label}</span>`; }

  function viewFromHash(){
    const h = (location.hash||'').replace(/^#/,'').split('?')[0].trim();
    return (h && views[h]) ? h : 'dash';
  }

  let shownView = null;
  function go(name, opts){
    opts = opts || {};
    if(!views[name]) name = 'dash';
    const cur = (location.hash||'').replace(/^#/,'').split('?')[0];
    if(cur !== name) location.hash = name;
    if(opts.fromHash && shownView === name) return;
    shownView = name;
    $$('#nav button').forEach(b=>b.classList.toggle('on', b.dataset.view===name));
    $('#side').classList.remove('open');
    const fn = views[name] || views.dash;
    Promise.resolve(fn()).then(html => { $('#view').innerHTML = html; bind(name); }).catch(e => {
      $('#view').innerHTML = `<div class="panel"><h2>불러오기 실패</h2><p>${esc(errMsg(e))}</p></div>`;
    });
  }

  function modal(html){
    closeModal();
    const bg=document.createElement('div');
    bg.className='modal-bg'; bg.id='modal';
    bg.innerHTML=`<div class="modal">${html}</div>`;
    bg.addEventListener('click',e=>{ if(e.target===bg) closeModal(); });
    document.body.appendChild(bg);
    return bg;
  }
  function closeModal(){ const m=$('#modal'); if(m) m.remove(); }

  /* ---------- views ---------- */
  const views = {};

  views.dash = async () => {
    await refreshAll();
    const t = cache.track || {};
    const wait = cache.investments.filter(x=>x.status==='wait').length;
    const openQ = cache.inquiries.filter(x=>x.status==='open').length;
    const newP = cache.partners.filter(x=>x.status==='new').length;
    const recentInv = cache.investments.slice(0,8);
    const recentQ = cache.inquiries.filter(x=>x.status==='open').slice(0,5);
    return `
      <div class="top"><div><h1>대시보드</h1><p>상환완료 상품의 총 투자금액 합계가 누적 투자금액으로 자동 집계됩니다.</p></div></div>
      <div class="kpis">
        <div class="kpi"><dt>누적 투자금액</dt><dd>${esc(man(t.repaid_invested||0))}</dd></div>
        <div class="kpi"><dt>상환완료</dt><dd>${t.repaid_count||0}<small>건</small></dd></div>
        <div class="kpi"><dt>모집상품</dt><dd>${t.open_count||0}<small>건</small></dd></div>
        <div class="kpi"><dt>투자진행중</dt><dd>${t.running_count||0}<small>건</small></dd></div>
      </div>
      <div class="kpis">
        <div class="kpi"><dt>투자 신청 (상담대기)</dt><dd>${wait}<small>건</small></dd></div>
        <div class="kpi"><dt>미답변 문의</dt><dd>${openQ}<small>건</small></dd></div>
        <div class="kpi"><dt>신규 제휴·제안</dt><dd>${newP}<small>건</small></dd></div>
        <div class="kpi"><dt>회원</dt><dd>${cache.members.length}<small>명</small></dd></div>
      </div>
      <div class="panel"><h2>최근 투자 신청</h2>${invTable(recentInv, true)}</div>
      <div class="panel"><h2>미답변 1:1 문의</h2>${recentQ.length? qTable(recentQ):'<div class="empty">미답변 문의가 없습니다.</div>'}</div>
    `;
  };

  function invTable(list, compact){
    if(!list.length) return '<div class="empty">투자 신청이 없습니다.</div>';
    return `<div class="tbl-wrap"><table class="tbl"><thead><tr>
      <th>신청번호</th><th>신청자</th><th>상품</th><th class="right">금액</th><th>신청일</th><th>상태</th>${compact?'':'<th>메모</th>'}<th></th>
    </tr></thead><tbody>${list.map(x=>{
      const p=x.profiles||{}; const pr=x.products||{};
      return `<tr>
        <td>${esc(x.display_no||x.id.slice(0,8))}</td>
        <td>${esc(p.name||'—')}<div style="color:var(--sub);font-size:12px">${esc(p.email||'')}</div></td>
        <td>${esc(pr.title||x.product_id)}</td>
        <td class="right">${won(x.amount)}</td>
        <td>${ymd(x.created_at)}</td>
        <td>${badgeInv(x.status)}</td>
        ${compact?'':`<td class="wrap">${esc(x.admin_note||'')}</td>`}
        <td><button class="btn btn-o btn-sm" data-edit-inv="${x.id}">처리</button></td>
      </tr>`;
    }).join('')}</tbody></table></div>`;
  }

  function qTable(list){
    return `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>유형</th><th>제목</th><th>작성자</th><th>일자</th><th>상태</th><th></th></tr></thead><tbody>
    ${list.map(x=>{
      const p=x.profiles||{};
      return `<tr>
        <td>${esc(x.category)}</td>
        <td class="wrap">${esc(x.title)}</td>
        <td>${esc(p.name||'—')}</td>
        <td>${ymd(x.created_at)}</td>
        <td>${x.status==='answered'?'<span class="badge ok">답변완료</span>':'<span class="badge wait">미답변</span>'}</td>
        <td><button class="btn btn-o btn-sm" data-ans="${x.id}">보기/답변</button></td>
      </tr>`;
    }).join('')}</tbody></table></div>`;
  }

  views.products = async () => {
    cache.products = await BTAPI.products.list();
    const st = new URLSearchParams(location.hash.split('?')[1]||'').get('st') || 'all';
    return `
      <div class="top"><div><h1>상품 관리</h1><p>모집상품 · 투자진행중 · 상환완료. 상환완료 상품의 총 투자금액이 누적 투자금액에 합산됩니다.</p></div>
        <button class="btn btn-p" id="newProd" style="width:auto">새 상품</button></div>
      <div class="panel">
        <div class="toolbar">
          <select id="fltSt">
            <option value="all">전체 (${cache.products.length})</option>
            ${['open','run','closed','soon'].map(s=>`<option value="${s}">${BTAPI.PROD_STATUS[s].label} (${cache.products.filter(p=>p.status===s).length})</option>`).join('')}
          </select>
          <input type="search" id="fltQ" placeholder="상품명, 물건, 사건번호">
        </div>
        <div id="prodTable"></div>
      </div>`;
  };

  function drawProducts(){
    const st = $('#fltSt').value, q=($('#fltQ').value||'').trim();
    let list = cache.products;
    if(st!=='all') list = list.filter(p=>p.status===st);
    if(q) list = list.filter(p=>`${p.title} ${p.asset||''} ${p.case_no||''}`.includes(q));
    $('#prodTable').innerHTML = list.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr>
      <th>상품</th><th>물건</th><th>상태</th><th class="right">총 투자금액</th><th class="right">수익률</th><th>투자일</th><th>공개</th><th></th>
    </tr></thead><tbody>${list.map(p=>`<tr>
      <td><b>${esc(p.title)}</b><div style="color:var(--sub);font-size:12px">${esc(p.id)}</div></td>
      <td class="wrap">${esc(p.asset||'—')}</td>
      <td>${badgeProd(p.status)}</td>
      <td class="right">${p.invested!=null?won(p.invested):'—'}</td>
      <td class="right">${p.yield_pct!=null?Number(p.yield_pct).toFixed(2)+'%':'—'}</td>
      <td>${ymd(p.invest_date)}</td>
      <td>${p.published?'게시':'숨김'}</td>
      <td><button class="btn btn-o btn-sm" data-edit-prod="${esc(p.id)}">수정</button></td>
    </tr>`).join('')}</tbody></table></div>` : '<div class="empty">해당하는 상품이 없습니다.</div>';
  }

  function prodForm(p){
    const x = p || { status:'open', published:true, icon:'🏢', example:false };
    const num = k => x[k]==null?'':x[k];
    modal(`<h2>${p?'상품 수정':'새 상품'}</h2>
      <form id="pf" class="form-grid">
        <div class="f"><label>상품 ID (영문/숫자/-)</label><input name="id" required value="${esc(x.id||'')}" ${p?'readonly':''}></div>
        <div class="f"><label>상품명</label><input name="title" required value="${esc(x.title||'')}"></div>
        <div class="f span2"><label>물건명/소재</label><input name="asset" value="${esc(x.asset||'')}"></div>
        <div class="f"><label>유형</label><input name="type" value="${esc(x.type||'')}" placeholder="아파트, 근린상가 등"></div>
        <div class="f"><label>사건번호</label><input name="case_no" value="${esc(x.case_no||'')}"></div>
        <div class="f"><label>상태</label><select name="status">${['open','run','closed','soon'].map(s=>`<option value="${s}" ${x.status===s?'selected':''}>${BTAPI.PROD_STATUS[s].label}</option>`).join('')}</select></div>
        <div class="f"><label>원본 상태</label><input name="src_status" value="${esc(x.src_status||'')}" placeholder="모집중/보유중/운영중/상환완료"></div>
        <div class="f"><label>감정가</label><input name="appraisal" type="number" value="${num('appraisal')}"></div>
        <div class="f"><label>낙찰가</label><input name="bid" type="number" value="${num('bid')}"></div>
        <div class="f"><label>모집금액</label><input name="target" type="number" value="${num('target')}"></div>
        <div class="f"><label>총 투자금액</label><input name="invested" type="number" value="${num('invested')}"></div>
        <div class="f"><label>투자일자</label><input name="invest_date" type="date" value="${esc((x.invest_date||'').slice(0,10))}"></div>
        <div class="f"><label>매각일자</label><input name="sell_date" type="date" value="${esc((x.sell_date||'').slice(0,10))}"></div>
        <div class="f"><label>매각금액</label><input name="sell_amt" type="number" value="${num('sell_amt')}"></div>
        <div class="f"><label>매각이익</label><input name="sell_profit" type="number" value="${num('sell_profit')}"></div>
        <div class="f"><label>보유기간(월)</label><input name="hold_months" type="number" step="0.01" value="${num('hold_months')}"></div>
        <div class="f"><label>월임대료</label><input name="rent_month" type="number" value="${num('rent_month')}"></div>
        <div class="f"><label>운영이익</label><input name="op_profit" type="number" value="${num('op_profit')}"></div>
        <div class="f"><label>투자자 수익</label><input name="investor_profit" type="number" value="${num('investor_profit')}"></div>
        <div class="f"><label>수익률 %</label><input name="yield_pct" type="number" step="0.01" value="${num('yield_pct')}"></div>
        <div class="f"><label>아이콘</label><input name="icon" value="${esc(x.icon||'🏢')}"></div>
        <div class="f span2"><label>썸네일 그라데이션 CSS</label><input name="grad" value="${esc(x.grad||'')}"></div>
        <div class="f"><label>공개</label><select name="published"><option value="true" ${x.published!==false?'selected':''}>게시</option><option value="false" ${x.published===false?'selected':''}>숨김</option></select></div>
        <div class="f"><label>예시 여부</label><select name="example"><option value="false" ${!x.example?'selected':''}>실제</option><option value="true" ${x.example?'selected':''}>예시</option></select></div>
        <div class="f span2"><label>메모</label><textarea name="notes">${esc(x.notes||'')}</textarea></div>
        <div class="span2 actions">
          ${p?`<button type="button" class="btn btn-d" id="delProd">삭제</button>`:''}
          <button type="button" class="btn btn-o" id="cancelM">취소</button>
          <button class="btn btn-p" style="width:auto" type="submit">저장</button>
        </div>
      </form>`);
    $('#cancelM').onclick=closeModal;
    if(p) $('#delProd').onclick=async()=>{
      if(!confirm(p.title+' 을(를) 삭제할까요? 투자 신청이 연결된 상품은 삭제되지 않습니다.')) return;
      try{ await BTAPI.products.remove(p.id); toast('삭제했습니다.'); closeModal(); go('products'); }
      catch(e){ toast(errMsg(e)); }
    };
    $('#pf').onsubmit=async ev=>{
      ev.preventDefault();
      const fd=new FormData(ev.target);
      const row={};
      for(const [k,v] of fd.entries()) row[k]=v;
      ['appraisal','bid','target','invested','sell_amt','sell_profit','hold_months','rent_month','op_profit','investor_profit','yield_pct'].forEach(k=>{
        row[k] = row[k]===''? null : Number(row[k]);
      });
      ['invest_date','sell_date'].forEach(k=>{ if(!row[k]) row[k]=null; });
      row.published = row.published==='true';
      row.example = row.example==='true';
      try{ await BTAPI.products.upsert(row); toast('저장했습니다.'); closeModal(); go('products'); }
      catch(e){ toast(errMsg(e)); }
    };
  }

  views.investments = async () => {
    cache.investments = await BTAPI.investments.listAll();
    const by = {};
    cache.investments.forEach(x=>{ by[x.status]=(by[x.status]||0)+1; });
    return `
      <div class="top"><div><h1>투자 신청</h1><p>상담대기 → 계약완료 → 입금확인 → 운용중. 상담대기 건만 회원이 직접 취소할 수 있습니다.</p></div></div>
      <div class="panel">
        <div class="toolbar">
          <select id="invSt">
            <option value="all">전체 (${cache.investments.length})</option>
            ${Object.keys(BTAPI.INV_STATUS).map(s=>`<option value="${s}">${BTAPI.INV_STATUS[s].label} (${by[s]||0})</option>`).join('')}
          </select>
        </div>
        <div id="invBox">${invTable(cache.investments)}</div>
      </div>`;
  };

  function editInv(id){
    const x = cache.investments.find(i=>i.id===id); if(!x) return;
    const p=x.profiles||{}, pr=x.products||{};
    modal(`<h2>투자 신청 처리</h2>
      <p style="margin-bottom:12px;color:var(--sub)">${esc(x.display_no||'')} · ${esc(pr.title||x.product_id)} · ${won(x.amount)}<br>
      ${esc(p.name||'')} ${esc(p.phone||'')} ${esc(p.email||'')}<br>
      수령계좌 ${esc(x.bank||'')} ${esc(x.acct||'')} · ${esc(x.income_type||'')} · ${esc(x.consult_time||'')}</p>
      <form id="ivf">
        <div class="f"><label>상태</label><select name="status">${Object.keys(BTAPI.INV_STATUS).map(s=>`<option value="${s}" ${x.status===s?'selected':''}>${BTAPI.INV_STATUS[s].label}</option>`).join('')}</select></div>
        <div class="f"><label>관리자 메모</label><textarea name="admin_note">${esc(x.admin_note||'')}</textarea></div>
        <div class="actions"><button type="button" class="btn btn-o" id="cancelM">닫기</button>
        <button class="btn btn-p" style="width:auto">저장</button></div>
      </form>`);
    $('#cancelM').onclick=closeModal;
    $('#ivf').onsubmit=async ev=>{
      ev.preventDefault();
      const fd=new FormData(ev.target);
      try{ await BTAPI.investments.setStatus(x.id, fd.get('status'), fd.get('admin_note')); toast('상태를 변경했습니다.'); closeModal(); go('investments'); }
      catch(e){ toast(errMsg(e)); }
    };
  }

  views.members = async () => {
    cache.members = await BTAPI.members.list();
    return `
      <div class="top"><div><h1>회원</h1><p>비밀번호는 Auth에만 보관되며 여기 표시되지 않습니다.</p></div></div>
      <div class="panel">
        <div class="tbl-wrap"><table class="tbl"><thead><tr>
          <th>아이디</th><th>이름</th><th>이메일</th><th>연락처</th><th>가입일</th><th>권한</th>
        </tr></thead><tbody>
        ${cache.members.map(m=>`<tr>
          <td>${esc(m.username)}</td>
          <td>${esc(m.name||'—')}</td>
          <td>${esc(m.email||'—')}</td>
          <td>${esc(m.phone||'—')}</td>
          <td>${ymd(m.created_at)}</td>
          <td>${m.role==='admin'?'<span class="badge gold">관리자</span>':'회원'}${m.withdrawn_at?' · 탈퇴':''}</td>
        </tr>`).join('') || '<tr><td colspan="6" class="empty">회원이 없습니다.</td></tr>'}
        </tbody></table></div>
      </div>`;
  };

  views.inquiries = async () => {
    cache.inquiries = await BTAPI.inquiries.listAll();
    return `<div class="top"><div><h1>1:1 문의</h1><p>회원 마이페이지에서 접수된 문의에 답변합니다.</p></div></div>
      <div class="panel">${qTable(cache.inquiries)}</div>`;
  };

  function answerInq(id){
    const x = cache.inquiries.find(i=>i.id===id) || cache.inquiries.find(i=>String(i.id)===String(id));
    if(!x) return;
    const p=x.profiles||{};
    modal(`<h2>문의 답변</h2>
      <p style="color:var(--sub);margin-bottom:8px">${esc(x.category)} · ${ymd(x.created_at)} · ${esc(p.name||'')} ${esc(p.email||'')}</p>
      <h3 style="font-size:16px;margin-bottom:8px">${esc(x.title)}</h3>
      <div class="ans">${esc(x.body)}</div>
      <form id="af" style="margin-top:14px">
        <div class="f"><label>답변</label><textarea name="answer" required>${esc(x.answer||'')}</textarea></div>
        <div class="actions"><button type="button" class="btn btn-o" id="cancelM">닫기</button>
        <button class="btn btn-p" style="width:auto">답변 등록</button></div>
      </form>`);
    $('#cancelM').onclick=closeModal;
    $('#af').onsubmit=async ev=>{
      ev.preventDefault();
      try{ await BTAPI.inquiries.answer(x.id, new FormData(ev.target).get('answer')); toast('답변을 등록했습니다.'); closeModal(); go('inquiries'); }
      catch(e){ toast(errMsg(e)); }
    };
  }

  views.notices = async () => {
    cache.notices = await BTAPI.notices.list(true);
    return `
      <div class="top"><div><h1>공지사항</h1></div><button class="btn btn-p" id="newNotice" style="width:auto">새 글</button></div>
      <div class="panel"><div class="tbl-wrap"><table class="tbl"><thead><tr>
        <th>분류</th><th>제목</th><th>게시일</th><th>공개</th><th></th>
      </tr></thead><tbody>
      ${cache.notices.map(n=>`<tr>
        <td>${esc(n.category)}</td>
        <td class="wrap">${esc(n.title)}</td>
        <td>${ymd(n.published_at)}</td>
        <td>${n.published?'게시':'숨김'}</td>
        <td><button class="btn btn-o btn-sm" data-edit-notice="${n.id}">수정</button></td>
      </tr>`).join('')}</tbody></table></div></div>`;
  };

  function noticeForm(n){
    const x=n||{ category:'공지', published:true, published_at: new Date().toISOString().slice(0,10) };
    modal(`<h2>${n?'공지 수정':'새 공지'}</h2>
      <form id="nf">
        <div class="form-grid">
          <div class="f"><label>분류</label><input name="category" required value="${esc(x.category||'공지')}"></div>
          <div class="f"><label>게시일</label><input name="published_at" type="date" required value="${esc((x.published_at||'').slice(0,10))}"></div>
          <div class="f span2"><label>제목</label><input name="title" required value="${esc(x.title||'')}"></div>
          <div class="f span2"><label>본문</label><textarea name="body" required>${esc(x.body||'')}</textarea></div>
          <div class="f"><label>공개</label><select name="published"><option value="true" ${x.published!==false?'selected':''}>게시</option><option value="false" ${x.published===false?'selected':''}>숨김</option></select></div>
        </div>
        <div class="actions">
          ${n?`<button type="button" class="btn btn-d" id="delN">삭제</button>`:''}
          <button type="button" class="btn btn-o" id="cancelM">취소</button>
          <button class="btn btn-p" style="width:auto">저장</button>
        </div>
      </form>`);
    $('#cancelM').onclick=closeModal;
    if(n) $('#delN').onclick=async()=>{
      if(!confirm('이 글을 삭제할까요?')) return;
      try{ await BTAPI.notices.remove(n.id); toast('삭제했습니다.'); closeModal(); go('notices'); }
      catch(e){ toast(errMsg(e)); }
    };
    $('#nf').onsubmit=async ev=>{
      ev.preventDefault();
      const fd=new FormData(ev.target);
      const row={ category:fd.get('category'), title:fd.get('title'), body:fd.get('body'),
        published_at:fd.get('published_at'), published:fd.get('published')==='true' };
      if(n) row.id=n.id;
      try{ await BTAPI.notices.upsert(row); toast('저장했습니다.'); closeModal(); go('notices'); }
      catch(e){ toast(errMsg(e)); }
    };
  }

  views.faqs = async () => {
    cache.faqs = await BTAPI.faqs.list(true);
    return `
      <div class="top"><div><h1>FAQ</h1></div><button class="btn btn-p" id="newFaq" style="width:auto">새 질문</button></div>
      <div class="panel"><div class="tbl-wrap"><table class="tbl"><thead><tr>
        <th>#</th><th>분류</th><th>질문</th><th>공개</th><th></th>
      </tr></thead><tbody>
      ${cache.faqs.map(f=>`<tr>
        <td>${f.sort_order||''}</td>
        <td>${esc(f.category)}</td>
        <td class="wrap">${esc(f.question)}</td>
        <td>${f.published?'게시':'숨김'}</td>
        <td><button class="btn btn-o btn-sm" data-edit-faq="${f.id}">수정</button></td>
      </tr>`).join('')}</tbody></table></div></div>`;
  };

  function faqForm(f){
    const x=f||{ category:'서비스', published:true, sort_order: cache.faqs.length+1 };
    modal(`<h2>${f?'FAQ 수정':'새 FAQ'}</h2>
      <form id="ff">
        <div class="form-grid">
          <div class="f"><label>분류</label><input name="category" required value="${esc(x.category||'')}"></div>
          <div class="f"><label>정렬</label><input name="sort_order" type="number" value="${x.sort_order||0}"></div>
          <div class="f span2"><label>질문</label><input name="question" required value="${esc(x.question||'')}"></div>
          <div class="f span2"><label>답변</label><textarea name="answer" required>${esc(x.answer||'')}</textarea></div>
          <div class="f"><label>공개</label><select name="published"><option value="true" ${x.published!==false?'selected':''}>게시</option><option value="false" ${x.published===false?'selected':''}>숨김</option></select></div>
        </div>
        <div class="actions">
          ${f?`<button type="button" class="btn btn-d" id="delF">삭제</button>`:''}
          <button type="button" class="btn btn-o" id="cancelM">취소</button>
          <button class="btn btn-p" style="width:auto">저장</button>
        </div>
      </form>`);
    $('#cancelM').onclick=closeModal;
    if(f) $('#delF').onclick=async()=>{
      if(!confirm('이 FAQ를 삭제할까요?')) return;
      try{ await BTAPI.faqs.remove(f.id); toast('삭제했습니다.'); closeModal(); go('faqs'); }
      catch(e){ toast(errMsg(e)); }
    };
    $('#ff').onsubmit=async ev=>{
      ev.preventDefault();
      const fd=new FormData(ev.target);
      const row={ category:fd.get('category'), question:fd.get('question'), answer:fd.get('answer'),
        sort_order:Number(fd.get('sort_order')||0), published:fd.get('published')==='true' };
      if(f) row.id=f.id;
      try{ await BTAPI.faqs.upsert(row); toast('저장했습니다.'); closeModal(); go('faqs'); }
      catch(e){ toast(errMsg(e)); }
    };
  }

  views.partners = async () => {
    cache.partners = await BTAPI.partners.listAll();
    return `
      <div class="top"><div><h1>제휴·물건제안</h1><p>공개 사이트의 물건제안·제휴 폼으로 접수된 문의입니다.</p></div></div>
      <div class="panel"><div class="tbl-wrap"><table class="tbl"><thead><tr>
        <th>유형</th><th>성명/회사</th><th>연락처</th><th>사건번호/소재</th><th>일자</th><th>상태</th><th></th>
      </tr></thead><tbody>
      ${cache.partners.map(x=>`<tr>
        <td>${esc(x.kind)}</td>
        <td>${esc(x.name)}</td>
        <td>${esc(x.phone||'')} <div style="color:var(--sub);font-size:12px">${esc(x.email||'')}</div></td>
        <td class="wrap">${esc(x.case_no||'—')}</td>
        <td>${ymd(x.created_at)}</td>
        <td>${badgePar(x.status)}</td>
        <td><button class="btn btn-o btn-sm" data-edit-par="${x.id}">보기</button></td>
      </tr>`).join('') || '<tr><td colspan="7" class="empty">접수 내역이 없습니다.</td></tr>'}
      </tbody></table></div></div>`;
  };

  function editPar(id){
    const x=cache.partners.find(p=>p.id===id); if(!x) return;
    modal(`<h2>제휴·제안</h2>
      <p style="color:var(--sub)">${esc(x.kind)} · ${ymd(x.created_at)} · ${esc(x.name)} ${esc(x.phone||'')} ${esc(x.email||'')}<br>${esc(x.case_no||'')}</p>
      <div class="ans pre">${esc(x.body)}</div>
      <form id="prf" style="margin-top:14px">
        <div class="f"><label>상태</label><select name="status">${Object.keys(BTAPI.PARTNER_STATUS).map(s=>`<option value="${s}" ${x.status===s?'selected':''}>${BTAPI.PARTNER_STATUS[s].label}</option>`).join('')}</select></div>
        <div class="f"><label>메모</label><textarea name="admin_note">${esc(x.admin_note||'')}</textarea></div>
        <div class="actions"><button type="button" class="btn btn-o" id="cancelM">닫기</button>
        <button class="btn btn-p" style="width:auto">저장</button></div>
      </form>`);
    $('#cancelM').onclick=closeModal;
    $('#prf').onsubmit=async ev=>{
      ev.preventDefault();
      const fd=new FormData(ev.target);
      try{ await BTAPI.partners.setStatus(x.id, fd.get('status'), fd.get('admin_note')); toast('저장했습니다.'); closeModal(); go('partners'); }
      catch(e){ toast(errMsg(e)); }
    };
  }

  views.tax = async () => {
    cache.tax = await BTAPI.taxRequests.listAll();
    const ST={requested:'요청',issued:'발급완료',rejected:'반려'};
    return `
      <div class="top"><div><h1>소득공제 서류 요청</h1></div></div>
      <div class="panel"><div class="tbl-wrap"><table class="tbl"><thead><tr>
        <th>회원</th><th>연도</th><th>수령방법</th><th>일자</th><th>상태</th><th></th>
      </tr></thead><tbody>
      ${cache.tax.map(x=>{
        const p=x.profiles||{};
        return `<tr>
          <td>${esc(p.name||'—')}<div style="color:var(--sub);font-size:12px">${esc(p.email||'')}</div></td>
          <td>${esc(x.year)}</td>
          <td>${esc(x.delivery)}</td>
          <td>${ymd(x.created_at)}</td>
          <td>${esc(ST[x.status]||x.status)}</td>
          <td>
            <select data-tax="${x.id}">
              ${Object.keys(ST).map(s=>`<option value="${s}" ${x.status===s?'selected':''}>${ST[s]}</option>`).join('')}
            </select>
          </td>
        </tr>`;
      }).join('') || '<tr><td colspan="6" class="empty">요청이 없습니다.</td></tr>'}
      </tbody></table></div></div>`;
  };

  /* ---------- bind / refresh ---------- */
  function koPasswordError(e){
    const raw = errMsg(e);
    const code = (e && (e.code || (e.details && e.details.code))) || '';
    const t = (String(raw)+' '+String(code)).toLowerCase();
    if(/[가-힣]/.test(raw) && !/reauth|nonce|current.?password/.test(t)) return raw;
    if(/do not match|mismatch|일치하지/.test(t)) return '새 비밀번호가 서로 일치하지 않습니다.';
    if(/at least|too short|weak.?password|password should be|minimum/.test(t)) return '비밀번호는 8자 이상이어야 합니다.';
    if(/same as|different from the old|same_password|same password/.test(t)) return '새 비밀번호는 기존 비밀번호와 달라야 합니다.';
    if(/leaked|pwned|compromised/.test(t)) return '유출된 것으로 확인된 비밀번호는 사용할 수 없습니다. 다른 비밀번호를 입력해 주세요.';
    if(/reauth|nonce/.test(t)) return '보안을 위해 추가 확인이 필요합니다. 이메일로 받은 확인 코드를 입력해 주세요.';
    if(/current.?password/.test(t)) return '현재 비밀번호를 입력해 주세요.';
    if(/invalid.?login|invalid.?credentials|wrong.?password|incorrect/.test(t)) return '현재 비밀번호가 올바르지 않습니다.';
    if(/session missing|not authenticated|jwt expired|로그인/.test(t)) return '로그인이 만료되었습니다. 다시 로그인해 주세요.';
    if(/rate.?limit|too many/.test(t)) return '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.';
    if(/network|failed to fetch/.test(t)) return '네트워크 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.';
    return raw && raw !== '오류가 발생했습니다.' ? ('비밀번호 변경에 실패했습니다. ' + raw) : '비밀번호 변경에 실패했습니다.';
  }

  function needsReauth(e){
    const t = (errMsg(e)+' '+((e && (e.code || (e.details && e.details.code)))||'')).toLowerCase();
    return /reauth|nonce|recently logged|secure password/.test(t);
  }
  function needsCurrentPassword(e){
    const t = (errMsg(e)+' '+((e && (e.code || (e.details && e.details.code)))||'')).toLowerCase();
    return /current.?password/.test(t);
  }

  views.password = async () => {
    return `<div class="top"><div><h1>비밀번호 변경</h1><p>로그인한 관리자 계정의 비밀번호를 변경합니다.</p></div></div>
      <div class="panel pw-panel">
        <form id="passwordForm">
          <div class="f">
            <label for="new-password">새 비밀번호</label>
            <input id="new-password" type="password" autocomplete="new-password" minlength="8" required>
          </div>
          <div class="f">
            <label for="new-password-confirm">새 비밀번호 확인</label>
            <input id="new-password-confirm" type="password" autocomplete="new-password" minlength="8" required>
          </div>
          <div class="f hide" id="nonceWrap">
            <label for="password-nonce">이메일로 받은 확인 코드</label>
            <input id="password-nonce" type="text" autocomplete="one-time-code" inputmode="numeric">
            <p class="hint">보안을 위해 확인 코드를 이메일로 보냈습니다. 받은 코드를 입력한 뒤 다시 변경해 주세요.</p>
          </div>
          <div class="f hide" id="currentPwWrap">
            <label for="current-password">현재 비밀번호</label>
            <input id="current-password" type="password" autocomplete="current-password">
          </div>
          <div class="err" id="passwordErr"></div>
          <div class="ok hide" id="passwordOk"></div>
          <button class="btn btn-p" type="submit" id="changePasswordBtn">비밀번호 변경</button>
        </form>
      </div>`;
  };

  async function changeAdminPassword(ev){
    ev.preventDefault();
    const errEl = $('#passwordErr');
    const okEl = $('#passwordOk');
    const btn = $('#changePasswordBtn');
    errEl.textContent = '';
    okEl.textContent = '';
    okEl.classList.add('hide');
    const pw = ($('#new-password')||{}).value || '';
    const pw2 = ($('#new-password-confirm')||{}).value || '';
    if(pw.length < 8 || pw2.length < 8){
      errEl.textContent = '비밀번호는 8자 이상이어야 합니다.';
      return;
    }
    if(pw !== pw2){
      errEl.textContent = '새 비밀번호가 서로 일치하지 않습니다.';
      return;
    }
    const payload = { password: pw };
    const nonce = (($('#password-nonce')||{}).value || '').trim();
    const current = (($('#current-password')||{}).value || '');
    if(nonce) payload.nonce = nonce;
    if(current) payload.current_password = current;
    btn.disabled = true;
    try{
      await BTAPI.auth.updatePassword(payload);
      okEl.textContent = '비밀번호가 변경되었습니다';
      okEl.classList.remove('hide');
      $('#new-password').value = '';
      $('#new-password-confirm').value = '';
      if($('#password-nonce')) $('#password-nonce').value = '';
      if($('#current-password')) $('#current-password').value = '';
    }catch(e){
      if(needsReauth(e)){
        try{ await BTAPI.auth.reauthenticate(); }catch(re){ /* still show the nonce field */ }
        $('#nonceWrap').classList.remove('hide');
        errEl.textContent = koPasswordError(e);
      }else if(needsCurrentPassword(e)){
        $('#currentPwWrap').classList.remove('hide');
        errEl.textContent = koPasswordError(e);
      }else{
        errEl.textContent = koPasswordError(e);
      }
    }finally{
      btn.disabled = false;
    }
  }

  function bind(name){
    if(name==='products'){
      drawProducts();
      $('#fltSt').onchange=drawProducts;
      $('#fltQ').oninput=drawProducts;
      $('#newProd').onclick=()=>prodForm(null);
      $$('[data-edit-prod]').forEach(b=>b.onclick=()=>prodForm(cache.products.find(p=>p.id===b.dataset.editProd)));
      // re-bind after filter redraw
      const box=$('#prodTable');
      const mo=new MutationObserver(()=>$$('[data-edit-prod]').forEach(b=>b.onclick=()=>prodForm(cache.products.find(p=>p.id===b.dataset.editProd))));
      mo.observe(box,{childList:true,subtree:true});
    }
    if(name==='investments'){
      $('#invSt').onchange=()=>{
        const s=$('#invSt').value;
        const list=s==='all'?cache.investments:cache.investments.filter(x=>x.status===s);
        $('#invBox').innerHTML=invTable(list);
        $$('[data-edit-inv]').forEach(b=>b.onclick=()=>editInv(b.dataset.editInv));
      };
      $$('[data-edit-inv]').forEach(b=>b.onclick=()=>editInv(b.dataset.editInv));
    }
    if(name==='inquiries' || name==='dash'){
      $$('[data-ans]').forEach(b=>b.onclick=()=>answerInq(b.dataset.ans));
      $$('[data-edit-inv]').forEach(b=>b.onclick=()=>editInv(b.dataset.editInv));
    }
    if(name==='notices'){
      $('#newNotice').onclick=()=>noticeForm(null);
      $$('[data-edit-notice]').forEach(b=>b.onclick=()=>noticeForm(cache.notices.find(n=>n.id===b.dataset.editNotice)));
    }
    if(name==='faqs'){
      $('#newFaq').onclick=()=>faqForm(null);
      $$('[data-edit-faq]').forEach(b=>b.onclick=()=>faqForm(cache.faqs.find(n=>n.id===b.dataset.editFaq)));
    }
    if(name==='partners'){
      $$('[data-edit-par]').forEach(b=>b.onclick=()=>editPar(b.dataset.editPar));
    }
    if(name==='tax'){
      $$('[data-tax]').forEach(s=>s.onchange=async()=>{
        try{ await BTAPI.taxRequests.setStatus(s.dataset.tax, s.value); toast('상태를 변경했습니다.'); }
        catch(e){ toast(errMsg(e)); }
      });
    }
    if(name==='password'){
      $('#passwordForm').onsubmit = changeAdminPassword;
    }
  }

  async function refreshAll(){
    const [track, products, investments, members, inquiries, partners, tax] = await Promise.all([
      BTAPI.track.stats(),
      BTAPI.products.list(),
      BTAPI.investments.listAll(),
      BTAPI.members.list(),
      BTAPI.inquiries.listAll(),
      BTAPI.partners.listAll(),
      BTAPI.taxRequests.listAll()
    ]);
    cache = { ...cache, track, products, investments, members, inquiries, partners, tax };
    $('#nInv').textContent = investments.filter(x=>x.status==='wait').length;
    $('#nInq').textContent = inquiries.filter(x=>x.status==='open').length;
    $('#nPar').textContent = partners.filter(x=>x.status==='new').length;
  }

  /* ---------- boot ---------- */
  async function boot(){
    if(!BTAPI.isConfigured()){
      $('#setup').classList.remove('hide');
      return;
    }
    try{
      const session = await BTAPI.auth.session();
      if(!session){ $('#login').classList.remove('hide'); return; }
      const profile = await BTAPI.auth.profile();
      if(!profile || profile.role!=='admin'){
        await BTAPI.auth.signOut();
        $('#login').classList.remove('hide');
        $('#loginErr').textContent = '관리자 권한이 없는 계정입니다.';
        return;
      }
      me = profile;
      $('#whoName').textContent = profile.name || profile.username || '관리자';
      $('#whoEmail').textContent = profile.email || '';
      $('#app').classList.remove('hide');
      try{ await refreshAll(); }catch(e){ console.warn(e); }
      go(viewFromHash());
    }catch(e){
      $('#login').classList.remove('hide');
      $('#loginErr').textContent = errMsg(e);
    }
  }

  document.addEventListener('DOMContentLoaded', ()=>{
    $('#loginForm').onsubmit = async ev=>{
      ev.preventDefault();
      $('#loginErr').textContent='';
      const fd=new FormData(ev.target);
      try{
        await BTAPI.auth.signIn(fd.get('email'), fd.get('password'));
        const profile = await BTAPI.auth.profile();
        if(!profile || profile.role!=='admin'){
          await BTAPI.auth.signOut();
          $('#loginErr').textContent='관리자 권한이 없는 계정입니다. 프로필 role 을 admin 으로 지정해 주세요.';
          return;
        }
        location.reload();
      }catch(e){ $('#loginErr').textContent = errMsg(e); }
    };
    $('#logout').onclick = async ()=>{ await BTAPI.auth.signOut(); location.reload(); };
    $$('#nav button').forEach(b=>b.onclick=()=>go(b.dataset.view));
    $('#menuBtn').onclick=()=>$('#side').classList.toggle('open');
    window.addEventListener('hashchange', ()=>{
      if($('#app').classList.contains('hide')) return;
      go(viewFromHash(), { fromHash:true });
    });
    boot();
  });
})();
