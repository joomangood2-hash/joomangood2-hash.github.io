/* 블록타운 데이터 계층 — Supabase (config.js 의 URL/anon 키).
   설정이 비어 있으면 isConfigured() === false. 공개 페이지는 아직 data.js 를 사용하고
   이 모듈은 관리자 페이지와 이후 연동을 위해 준비되어 있습니다. */
(function(){
  const CFG = () => window.BT_CONFIG || {};
  const ready = () => {
    const { supabaseUrl, supabaseAnonKey } = CFG();
    return !!(supabaseUrl && supabaseAnonKey && !/YOUR_PROJECT_REF|YOUR_SUPABASE/.test(supabaseUrl+supabaseAnonKey));
  };

  let _sb = null;
  let _sdkPromise = null;

  function loadSdk(){
    if(window.supabase && window.supabase.createClient) return Promise.resolve();
    if(_sdkPromise) return _sdkPromise;
    _sdkPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('supabase-js 를 불러오지 못했습니다.'));
      document.head.appendChild(s);
    });
    return _sdkPromise;
  }

  async function client(){
    if(!ready()) throw new Error('BACKEND_NOT_CONFIGURED');
    await loadSdk();
    if(_sb) return _sb;
    const { supabaseUrl, supabaseAnonKey } = CFG();
    _sb = window.supabase.createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
    return _sb;
  }

  function unwrap(res){
    if(res.error){
      const e = new Error(res.error.message || '요청에 실패했습니다.');
      e.code = res.error.code;
      e.details = res.error;
      throw e;
    }
    return res.data;
  }

  const INV_STATUS = {
    wait:        { label:'상담대기',  cls:'wait' },
    contracted:  { label:'계약완료',  cls:'ok' },
    paid:        { label:'입금확인',  cls:'paid' },
    run:         { label:'운용중',    cls:'run' },
    cancel:      { label:'취소',      cls:'cancel' }
  };
  const PROD_STATUS = {
    open:   { label:'모집상품',    cls:'green' },
    run:    { label:'투자 진행중', cls:'blue' },
    closed: { label:'상환완료',    cls:'gold' },
    soon:   { label:'모집예정',    cls:'gray' }
  };
  const PARTNER_STATUS = {
    new: { label:'신규', cls:'wait' }, reviewing: { label:'검토중', cls:'run' }, done: { label:'처리완료', cls:'ok' }
  };

  const auth = {
    async signUp({ email, password, username, name, phone, birth, zip, addr, addr2, ref, mkt }){
      const sb = await client();
      return unwrap(await sb.auth.signUp({
        email, password,
        options: {
          emailRedirectTo: location.origin + '/login.html',
          data: { username, name, phone, birth, zip, addr, addr2, ref, mkt: !!mkt }
        }
      }));
    },
    async signIn(email, password){
      const sb = await client();
      return unwrap(await sb.auth.signInWithPassword({ email, password }));
    },
    async signOut(){ const sb = await client(); await sb.auth.signOut(); },
    async session(){ const sb = await client(); const { data } = await sb.auth.getSession(); return data.session||null; },
    async user(){ const s = await auth.session(); return s? s.user : null; },
    async profile(){
      const u = await auth.user();
      if(!u) return null;
      const sb = await client();
      const rows = unwrap(await sb.from('profiles').select('*').eq('id', u.id).limit(1));
      return rows[0] || null;
    },
    async isAdmin(){ const p = await auth.profile(); return !!(p && p.role==='admin'); },
    async updateProfile(patch){
      const u = await auth.user();
      if(!u) throw new Error('로그인이 필요합니다.');
      const sb = await client();
      const rows = unwrap(await sb.from('profiles').update(patch).eq('id', u.id).select());
      return rows[0];
    },
    async usernameAvailable(username){
      const sb = await client();
      const { data, error } = await sb.rpc('username_available', { p_username: username });
      if(error) throw error;
      return !!data;
    },
    onAuth(cb){ client().then(sb => sb.auth.onAuthStateChange((_e, session) => cb(session))); },
    async updatePassword({ password, nonce, current_password }){
      const sb = await client();
      const body = { password };
      if(nonce) body.nonce = nonce;
      if(current_password) body.current_password = current_password;
      return unwrap(await sb.auth.updateUser(body));
    },
    async reauthenticate(){
      const sb = await client();
      return unwrap(await sb.auth.reauthenticate());
    }
  };

  const products = {
    async list(opts={}){
      const sb = await client();
      let q = sb.from('products').select('*').order('sort_order', { ascending:true, nullsFirst:false }).order('title');
      if(opts.status) q = q.eq('status', opts.status);
      if(opts.q){
        const s = opts.q.replace(/%/g,'');
        q = q.or(`title.ilike.%${s}%,asset.ilike.%${s}%,case_no.ilike.%${s}%`);
      }
      if(opts.includeUnpublished===false) q = q.eq('published', true);
      return unwrap(await q);
    },
    async get(id){
      const sb = await client();
      const rows = unwrap(await sb.from('products').select('*').eq('id', id).limit(1));
      return rows[0]||null;
    },
    async upsert(row){
      const sb = await client();
      const rows = unwrap(await sb.from('products').upsert(row).select());
      return rows[0];
    },
    async remove(id){
      const sb = await client();
      unwrap(await sb.from('products').delete().eq('id', id));
    }
  };

  const track = {
    async stats(){
      const sb = await client();
      const { data, error } = await sb.rpc('get_track_stats');
      if(error) throw error;
      const r = Array.isArray(data) ? data[0] : data;
      return r || { repaid_invested:0, repaid_count:0, running_count:0, open_count:0 };
    }
  };

  const investments = {
    async listMine(){
      const sb = await client();
      const u = await auth.user();
      if(!u) return [];
      return unwrap(await sb.from('investments').select('*, products(title, asset, status)').eq('user_id', u.id).order('created_at', { ascending:false }));
    },
    async listAll(opts={}){
      const sb = await client();
      let q = sb.from('investments').select('*, products(title, asset, status), profiles!user_id(username, name, email, phone)').order('created_at', { ascending:false });
      if(opts.status) q = q.eq('status', opts.status);
      return unwrap(await q);
    },
    async create(row){
      const sb = await client();
      const u = await auth.user();
      if(!u) throw new Error('로그인이 필요합니다.');
      const rows = unwrap(await sb.from('investments').insert({ ...row, user_id:u.id, status:'wait' }).select());
      return rows[0];
    },
    async cancel(id){
      const sb = await client();
      const rows = unwrap(await sb.from('investments').update({ status:'cancel' }).eq('id', id).select());
      return rows[0];
    },
    async setStatus(id, status, admin_note){
      const sb = await client();
      const patch = { status };
      if(admin_note!==undefined) patch.admin_note = admin_note;
      const rows = unwrap(await sb.from('investments').update(patch).eq('id', id).select());
      return rows[0];
    }
  };

  const members = {
    async list(){
      const sb = await client();
      return unwrap(await sb.from('profiles').select('*').order('created_at', { ascending:false }));
    }
  };

  const inquiries = {
    async listMine(){
      const sb = await client();
      const u = await auth.user();
      if(!u) return [];
      return unwrap(await sb.from('inquiries').select('*').eq('user_id', u.id).order('created_at', { ascending:false }));
    },
    async listAll(){
      const sb = await client();
      return unwrap(await sb.from('inquiries').select('*, profiles!user_id(username, name, email, phone)').order('created_at', { ascending:false }));
    },
    async create({ category, title, body }){
      const sb = await client();
      const u = await auth.user();
      if(!u) throw new Error('로그인이 필요합니다.');
      const rows = unwrap(await sb.from('inquiries').insert({ user_id:u.id, category, title, body, status:'open' }).select());
      return rows[0];
    },
    async answer(id, answer){
      const sb = await client();
      const u = await auth.user();
      const rows = unwrap(await sb.from('inquiries').update({
        answer, status:'answered', answered_at: new Date().toISOString(), answered_by: u && u.id
      }).eq('id', id).select());
      return rows[0];
    }
  };

  const partners = {
    async create(row){
      const sb = await client();
      const payload = {
        kind: row.kind || row.type,
        name: row.name,
        phone: row.phone,
        email: row.email,
        case_no: row.case_no || row.case || null,
        body: row.body,
        status: 'new'
      };
      // insert only — anon has INSERT but not SELECT, so RETURNING/.select() is blocked by RLS
      unwrap(await sb.from('partner_inquiries').insert(payload));
      return payload;
    },
    async listAll(){
      const sb = await client();
      return unwrap(await sb.from('partner_inquiries').select('*').order('created_at', { ascending:false }));
    },
    async setStatus(id, status, admin_note){
      const sb = await client();
      const patch = { status };
      if(admin_note!==undefined) patch.admin_note = admin_note;
      const rows = unwrap(await sb.from('partner_inquiries').update(patch).eq('id', id).select());
      return rows[0];
    }
  };

  const notices = {
    async list(all=false){
      const sb = await client();
      let q = sb.from('notices').select('*').order('published_at', { ascending:false });
      if(!all) q = q.eq('published', true);
      return unwrap(await q);
    },
    async upsert(row){
      const sb = await client();
      const rows = unwrap(await sb.from('notices').upsert(row).select());
      return rows[0];
    },
    async remove(id){
      const sb = await client();
      unwrap(await sb.from('notices').delete().eq('id', id));
    }
  };

  const faqs = {
    async list(all=false){
      const sb = await client();
      let q = sb.from('faqs').select('*').order('sort_order');
      if(!all) q = q.eq('published', true);
      return unwrap(await q);
    },
    async upsert(row){
      const sb = await client();
      const rows = unwrap(await sb.from('faqs').upsert(row).select());
      return rows[0];
    },
    async remove(id){
      const sb = await client();
      unwrap(await sb.from('faqs').delete().eq('id', id));
    }
  };

  const taxRequests = {
    async listMine(){
      const sb = await client();
      const u = await auth.user();
      if(!u) return [];
      return unwrap(await sb.from('tax_requests').select('*').eq('user_id', u.id).order('created_at', { ascending:false }));
    },
    async listAll(){
      const sb = await client();
      return unwrap(await sb.from('tax_requests').select('*, profiles!user_id(username, name, email)').order('created_at', { ascending:false }));
    },
    async create(row){
      const sb = await client();
      const u = await auth.user();
      if(!u) throw new Error('로그인이 필요합니다.');
      const rows = unwrap(await sb.from('tax_requests').insert({ ...row, user_id:u.id, status:'requested' }).select());
      return rows[0];
    },
    async setStatus(id, status, admin_note){
      const sb = await client();
      const patch = { status };
      if(admin_note!==undefined) patch.admin_note = admin_note;
      const rows = unwrap(await sb.from('tax_requests').update(patch).eq('id', id).select());
      return rows[0];
    }
  };

  /* 프론트 상품 객체 형태(data.js)와 DB 행을 맞추는 변환 */
  function productFromRow(r){
    if(!r) return null;
    return {
      id:r.id, title:r.title, asset:r.asset, type:r.type, case:r.case_no,
      status:r.status, srcStatus:r.src_status,
      appraisal:num(r.appraisal), bid:num(r.bid), target:num(r.target), invested:num(r.invested),
      investDate:r.invest_date, sellDate:r.sell_date,
      sellAmt:num(r.sell_amt), sellProfit:num(r.sell_profit),
      holdMonths:num(r.hold_months), rentMonth:num(r.rent_month),
      opProfit:num(r.op_profit), investorProfit:num(r.investor_profit),
      yieldPct:num(r.yield_pct), icon:r.icon, grad:r.grad,
      example:!!r.example, published:r.published!==false
    };
  }
  function num(v){ return v==null || v==='' ? null : Number(v); }

  window.BTAPI = {
    isConfigured: ready,
    client, loadSdk,
    auth, products, track, investments, members, inquiries, partners, notices, faqs, taxRequests,
    INV_STATUS, PROD_STATUS, PARTNER_STATUS, productFromRow
  };
})();
