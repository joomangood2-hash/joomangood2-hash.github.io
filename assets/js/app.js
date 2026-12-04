/* 공개 사이트 ↔ Supabase 연동. config 가 없거나 요청 실패 시 data.js / localStorage 목업으로 폴백. */
(function(){
  const mapProfile = p => p && ({
    id: p.id,
    username: p.username,
    name: p.name||'',
    phone: p.phone||'',
    email: p.email||'',
    birth: p.birth||'',
    zip: p.zip||'',
    addr: [p.addr,p.addr2].filter(Boolean).join(' ') || (p.addr||''),
    addr2: p.addr2||'',
    mkt: !!p.mkt,
    role: p.role,
    joined: (p.created_at||'').slice(0,10),
    withdrawn_at: p.withdrawn_at||null
  });
  const mapInv = x => ({
    id: x.display_no || x.id,
    uuid: x.id,
    uid: x.user_id,
    pid: x.product_id,
    title: (x.products && x.products.title) || x.product_id,
    amount: Number(x.amount),
    income: x.income!=null?Number(x.income):null,
    refund: x.refund!=null?Number(x.refund):null,
    date: (x.created_at||'').slice(0,10),
    status: x.status,
    name: x.applicant_name, phone: x.phone,
    bank: x.bank, acct: x.acct, itype: x.income_type, ctime: x.consult_time
  });
  const mapNotice = n => ({ id:n.id, cat:n.category, date:(n.published_at||'').slice(0,10), title:n.title, body:n.body });
  const mapFaq = f => ({ c:f.category, q:f.question, a:f.answer });

  async function refreshMine(){
    if(!BT._me){ BT._investments=[]; BT._inquiries=[]; BT._tax=[]; return; }
    const [inv, inq, tax] = await Promise.all([
      BTAPI.investments.listMine(),
      BTAPI.inquiries.listMine(),
      BTAPI.taxRequests.listMine()
    ]);
    BT._investments = (inv||[]).map(mapInv);
    BT._inquiries = inq||[];
    BT._tax = tax||[];
  }

  function patch(){
    BT.backend = true;
    const origRequire = BT.requireLogin;
    BT.me = () => BT._me || null;
    BT.login = async (id, pw) => {
      try{
        const email = String(id||'').includes('@') ? String(id).trim() : '';
        if(!email) return '이메일 주소로 로그인해 주세요.';
        await BTAPI.auth.signIn(email, pw);
        const p = await BTAPI.auth.profile();
        if(p && p.withdrawn_at){ await BTAPI.auth.signOut(); return '탈퇴한 계정입니다.'; }
        BT._me = mapProfile(p);
        await refreshMine();
        return null;
      }catch(e){
        const m=e.message||'';
        if(/invalid login/i.test(m)) return '이메일 또는 비밀번호가 일치하지 않습니다.';
        if(/email not confirmed/i.test(m)) return '이메일 인증 후 로그인해 주세요. 받은 편지함의 확인 링크를 눌러 주세요.';
        return m || '로그인에 실패했습니다.';
      }
    };
    BT.logout = async ()=>{ try{ await BTAPI.auth.signOut(); }catch(e){} BT._me=null; location.href='index.html'; };
    BT.requireLogin = (msg)=>{
      if(BT._me) return true;
      alert(msg||'회원 전용 서비스입니다. 로그인 후 이용해 주세요.');
      location.href='login.html?next='+encodeURIComponent(location.pathname.split('/').pop()+location.search);
      return false;
    };
    BT.saveUser = async u=>{
      const p = await BTAPI.auth.updateProfile({
        name:u.name, phone:u.phone, email:u.email, addr:u.addr, addr2:u.addr2, zip:u.zip, mkt:!!u.mkt
      });
      BT._me = mapProfile(p);
    };
    BT.usernameAvailable = un => BTAPI.auth.usernameAvailable(un);
    BT.signUp = async (fields, password) => {
      const res = await BTAPI.auth.signUp({
        email: fields.email, password,
        username: fields.id, name: fields.name, phone: fields.phone,
        birth: fields.birth, zip: fields.zip, addr: fields.addr, addr2: fields.addr2,
        ref: fields.ref, mkt: fields.mkt
      });
      if(res && res.session){
        BT._me = mapProfile(await BTAPI.auth.profile());
        await refreshMine();
        return { confirmed:true };
      }
      return { confirmed:false, message:'가입이 접수되었습니다. 이메일로 보낸 확인 링크를 눌러 계정을 활성화해 주세요.' };
    };
    BT.changePassword = async (oldPw, newPw) => {
      const email = BT._me && BT._me.email;
      if(!email) throw new Error('로그인이 필요합니다.');
      await BTAPI.auth.signIn(email, oldPw);
      const sb = await BTAPI.client();
      const { error } = await sb.auth.updateUser({ password: newPw });
      if(error) throw error;
    };
    BT.withdraw = async ()=>{
      await BTAPI.auth.updateProfile({ withdrawn_at: new Date().toISOString() });
      await BT.logout();
    };
    BT.investments = ()=> BT._investments||[];
    BT.myInvestments = ()=> BT._investments||[];
    BT.createInvestment = async rec=>{
      const row = await BTAPI.investments.create({
        product_id: rec.pid, amount: rec.amount, income: rec.income, refund: rec.refund,
        applicant_name: rec.name, phone: rec.phone, bank: rec.bank, acct: rec.acct,
        income_type: rec.itype, consult_time: rec.ctime
      });
      await refreshMine();
      return mapInv(row);
    };
    BT.cancelInvestment = async idOrUuid=>{
      const x = (BT._investments||[]).find(i=>i.id===idOrUuid || i.uuid===idOrUuid);
      if(!x) throw new Error('신청을 찾을 수 없습니다.');
      await BTAPI.investments.cancel(x.uuid);
      await refreshMine();
    };
    BT.listInquiries = ()=> (BT._inquiries||[]).map(x=>({
      id:x.id, uid:x.user_id, cat:x.category, title:x.title, body:x.body,
      date:(x.created_at||'').slice(0,10), answer:x.answer||null
    }));
    BT.createInquiry = async ({cat,title,body})=>{
      await BTAPI.inquiries.create({ category:cat, title, body });
      await refreshMine();
    };
    BT.listTaxReq = ()=> (BT._tax||[]).map(x=>({
      uid:x.user_id, inv:x.investment_id, year:x.year, way:x.delivery, date:(x.created_at||'').slice(0,10), status:x.status
    }));
    BT.createTaxReq = async ({inv, year, way})=>{
      const found = (BT._investments||[]).find(i=>i.id===inv || i.uuid===inv);
      await BTAPI.taxRequests.create({ investment_id: found?found.uuid:null, year:Number(year), delivery:way });
      await refreshMine();
    };
    BT.submitPartner = async row => BTAPI.partners.create(row);
  }

  function hideProductFallback(){
    /* 비로그인 시 data.js 상품 상세가 화면에 쓰이지 않도록 비움 */
    BT.products = [];
  }

  async function boot(){
    let loggedIn=false;
    try{
      if(!window.BTAPI || !BTAPI.isConfigured()){
        BT.backend=false;
        if(!BT.me()) hideProductFallback();
        return;
      }
      const session = await BTAPI.auth.session();
      loggedIn=!!session;
      if(session){
        const p = await BTAPI.auth.profile();
        if(p && !p.withdrawn_at){ BT._me = mapProfile(p); loggedIn=true; }
        else { BT._me=null; loggedIn=false; }
      }
      await loadPublic(loggedIn);
      patch();
      if(loggedIn) await refreshMine();
    }catch(e){
      console.warn('Supabase 연동 실패, 목업 데이터로 표시합니다.', e);
      BT.backend=false;
      if(!loggedIn && !BT.me()) hideProductFallback();
    }finally{
      if(typeof BT._signalReady==='function') BT._signalReady();
    }
  }

  async function loadPublic(loggedIn){
    const [prods, notices, faqs, track] = await Promise.all([
      loggedIn ? BTAPI.products.list({includeUnpublished:false}) : Promise.resolve([]),
      BTAPI.notices.list(false),
      BTAPI.faqs.list(false),
      BTAPI.track.stats()
    ]);
    if(loggedIn){
      if(!prods || !prods.length) throw new Error('상품 데이터를 불러오지 못했습니다.');
      BT.products = prods.map(BTAPI.productFromRow);
    } else {
      hideProductFallback();
    }
    BT.notices = (notices||[]).map(mapNotice);
    BT.faqs = (faqs||[]).map(mapFaq);
    const t = track || {};
    BT.track = {
      repaidInvested: Number(t.repaid_invested||0),
      repaidCount: Number(t.repaid_count||0),
      runningCount: Number(t.running_count||0),
      openCount: Number(t.open_count||0),
      firstYear: t.first_year,
      repaidReturnPct: t.repaid_return_pct!=null?Number(t.repaid_return_pct):null,
      repaidInvestorProfit: Number(t.repaid_investor_profit||0),
      years: (BT.company && BT.company.years) || 22
    };
  }

  if(document.readyState==='loading'){
    document.addEventListener('DOMContentLoaded', boot);
  }else{
    boot();
  }
})();
