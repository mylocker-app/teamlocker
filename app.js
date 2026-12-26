// 매치라커 MATCH LOCKER — 경기 영상 · 일지 · 코멘트
'use strict';
const sb = window.supabase.createClient(TL_CONFIG.url, TL_CONFIG.key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});
const S = { user: null, mems: [], teams: {}, team: null, me: null, tab: 'match', view: null,
  matches: [], members: [], journals: [], filter: 'all', vi: 0, form: null };
const $app = () => document.getElementById('app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
const WD = ['일', '월', '화', '수', '목', '금', '토'];
const fmtDay = d => { const x = new Date(d + 'T00:00:00'); return `${x.getFullYear() === new Date().getFullYear() ? '' : x.getFullYear() + '. '}${x.getMonth() + 1}월 ${x.getDate()}일 (${WD[x.getDay()]})`; };
const fmtDT = iso => { const x = new Date(iso); return `${x.getMonth() + 1}/${x.getDate()} ${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`; };
const mmss = t => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
const ls = { get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const val = id => (document.getElementById(id)?.value || '').trim();
function toast(m) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = m; document.body.appendChild(t); setTimeout(() => t.remove(), 2600); }
// 인터넷이 끊겼을 때 생기는 오류인지
const netErr = e => !navigator.onLine || /failed to fetch|networkerror|load failed|network request failed|fetch failed/i.test(String((e && (e.message || e.details)) || e || ''));
window.addEventListener('unhandledrejection', e => { if (netErr(e.reason)) { e.preventDefault(); toast('인터넷 연결을 확인해 주세요'); } });
window.addEventListener('offline', () => toast('인터넷이 끊겼어요. 연결되면 다시 해 주세요'));
async function q(p) {
  const { data, error } = await p;
  if (error) { console.error(error); toast(netErr(error) ? '인터넷 연결을 확인해 주세요' : /[가-힣]/.test(error.message || '') ? error.message : '처리하지 못했어요. 다시 해 주세요.'); throw error; }
  return data;
}
const ROLE = { admin: '관리자', coach: '코치', player: '선수', parent: '보호자' };
const roleName = m => (m && m.title) || ROLE[m && m.role] || '';
const isStaff = () => S.me && S.me.status === 'approved' && (S.me.role === 'admin' || S.me.role === 'coach');
const isAdmin = () => S.me && S.me.status === 'approved' && S.me.role === 'admin';
const F = k => ((S.teams[S.team] || {}).features || {})[k] !== false;
// 내가 일지를 쓰는 선수(선수 본인 또는 보호자의 자녀)
const myPlayerId = () => !S.me ? null : S.me.role === 'player' ? S.me.id : S.me.role === 'parent' ? S.me.player_id : null;
const memberById = id => S.members.find(m => m.id === id);
const sortDivs = a => [...(a || [])].sort((x, y) => { const n = v => { const m = String(v).match(/\d+/); return m ? +m[0] : 999; }; return n(x) - n(y); });
const DIVS = () => sortDivs((S.teams[S.team] || {}).divisions);
// 내 연령반 (선수 본인 또는 보호자의 자녀 기준)
const myDiv = () => { if (!S.me || isStaff()) return null; const p = memberById(myPlayerId()); return (p && p.division) || S.me.division || null; };
const seeMatch = m => !m.division || !myDiv() || m.division === myDiv();
const divTag = d => d ? `<span class="tag" style="background:#2B3B1A;color:var(--lime)">${esc(d)}</span>` : '';

// ---------- 영상 주소 ----------
function ytId(u) {
  try {
    const x = new URL(u);
    const h = x.hostname.replace(/^www\.|^m\./, '');
    let id = null;
    if (h === 'youtu.be') id = x.pathname.slice(1).split('/')[0];
    else if (h === 'youtube.com' || h === 'youtube-nocookie.com') {
      if (x.pathname === '/watch') id = x.searchParams.get('v');
      else { const m = x.pathname.match(/^\/(shorts|live|embed)\/([^/?]+)/); if (m) id = m[2]; }
    }
    return id && /^[\w-]{6,20}$/.test(id) ? id : null;
  } catch { return null; }
}
const pickUrl = t => { t = String(t || '').trim(); const m = t.match(/https?:\/\/[^\s<>"']+/); return m ? m[0] : t; };
const okUrl = u => { try { const x = new URL(u); return x.protocol === 'https:' || x.protocol === 'http:'; } catch { return false; } };
const siteName = u => { try { const h = new URL(u).hostname.replace(/^www\./, ''); return /youtu/.test(h) ? '유튜브' : /veo\.co/.test(h) ? 'Veo' : /naver/.test(h) ? '네이버' : /drive\.google/.test(h) ? '구글 드라이브' : /kakao/.test(h) ? '카카오' : /dreamcam|drcam/.test(h) ? '드림캠' : /vimeo/.test(h) ? 'Vimeo' : h; } catch { return '링크'; } };
const thumbOf = m => { const v = (m.videos || []).map(x => ytId(x.url)).find(Boolean); return v ? `https://i.ytimg.com/vi/${v}/hqdefault.jpg` : ''; };
const PLAY = `<svg width="20" height="20" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2 L14 8 L4 14 Z" fill="#0B1220"/></svg>`;

// ---------- 팀 로고 ----------
const okLogo = u => typeof u === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(u);
const teamImg = (t, size = 28) => t && okLogo(t.logo)
  ? `<img src="${t.logo}" alt="" style="flex:0 0 auto;width:${size}px;height:${size}px;border-radius:${Math.round(size * .22)}px;object-fit:cover;background:#fff">`
  : `<img src="/logo.svg" alt="" style="flex:0 0 auto;width:${Math.round(size * .88)}px;height:${size}px">`;
// 로고를 칸에 맞게: 바깥 여백(같은 색 테두리)을 잘라내고, 남는 칸은 로고 바탕색으로 채워 정사각형 256px로
function fitLogo(im) {
  const M = 512, k0 = Math.min(1, M / Math.max(im.width, im.height));
  const W = Math.max(1, Math.round(im.width * k0)), H = Math.max(1, Math.round(im.height * k0));
  const t = document.createElement('canvas'); t.width = W; t.height = H;
  const tg = t.getContext('2d'); tg.drawImage(im, 0, 0, W, H);
  let D; try { D = tg.getImageData(0, 0, W, H).data; } catch { D = null; }
  const px = (x, y) => { const i = (y * W + x) * 4; return D[i + 3] < 128 ? [255, 255, 255] : [D[i], D[i + 1], D[i + 2]]; };
  const far = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) > 60;
  let r = { x0: 0, y0: 0, x1: W - 1, y1: H - 1 }, fill = [255, 255, 255], trimmed = false;
  for (let pass = 0; D && pass < 3; pass++) {
    const ix = Math.max(2, Math.round((r.x1 - r.x0) * .03)), iy = Math.max(2, Math.round((r.y1 - r.y0) * .03)); // 둥근 모서리 피해서 살짝 안쪽
    const cs = [px(r.x0 + ix, r.y0 + iy), px(r.x1 - ix, r.y0 + iy), px(r.x0 + ix, r.y1 - iy), px(r.x1 - ix, r.y1 - iy)];
    if (cs.some(c => far(c, cs[0]))) break; // 모서리 색이 제각각이면(사진 등) 그만
    const bg = cs[0]; let x0 = r.x1, y0 = r.y1, x1 = r.x0, y1 = r.y0;
    for (let y = r.y0 + iy; y <= r.y1 - iy; y++) for (let x = r.x0 + ix; x <= r.x1 - ix; x++) // 가장자리 흐린 선은 빼고 봄
      if (far(px(x, y), bg)) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < x0) break; // 전부 한 색
    if (x0 <= r.x0 + ix) x0 = r.x0; if (x1 >= r.x1 - ix) x1 = r.x1; if (y0 <= r.y0 + iy) y0 = r.y0; if (y1 >= r.y1 - iy) y1 = r.y1; // 끝까지 닿은 그림은 자르지 않음
    const shrink = (r.x1 - r.x0) - (x1 - x0) + (r.y1 - r.y0) - (y1 - y0);
    fill = bg; trimmed = true;
    if (shrink < 4) break;
    r = { x0, y0, x1, y1 };
  }
  const bw = r.x1 - r.x0 + 1, bh = r.y1 - r.y0 + 1, side = trimmed ? Math.max(bw, bh) * 1.12 : Math.min(bw, bh); // 사진은 가운데를 꽉 채워 자름
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'); g.fillStyle = `rgb(${fill.join(',')})`; g.fillRect(0, 0, N, N);
  const k = N / side, w = bw * k, h = bh * k; g.imageSmoothingQuality = 'high';
  g.drawImage(t, r.x0, r.y0, bw, bh, (N - w) / 2, (N - h) / 2, w, h);
  return c;
}
// 사진을 골라 256px로 줄여서 글자(data URL)로 바꿈
function pickLogo() {
  return new Promise(res => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
    inp.onchange = () => {
      const f = inp.files && inp.files[0]; if (!f) return res(null);
      if (!/^image\//.test(f.type)) { toast('사진 파일을 골라 주세요'); return res(null); }
      const url = URL.createObjectURL(f); const im = new Image();
      im.onload = () => {
        const c = fitLogo(im);
        URL.revokeObjectURL(url);
        let d = c.toDataURL('image/png');
        if (d.length > 150000) d = c.toDataURL('image/jpeg', .85);
        res(okLogo(d) && d.length <= 200000 ? d : null);
      };
      im.onerror = () => { URL.revokeObjectURL(url); toast('사진을 열 수 없어요. 다른 사진을 골라 주세요'); res(null); };
      im.src = url;
    };
    inp.click();
  });
}
function logoBox(d, act) {
  return `<div class="row" style="gap:14px;align-items:center">
    <div style="flex:0 0 72px;width:72px;height:72px;border-radius:16px;background:${d ? '#fff' : 'var(--card2)'};display:flex;align-items:center;justify-content:center;overflow:hidden">
      ${d ? `<img src="${d}" alt="팀 로고" style="width:100%;height:100%;object-fit:cover">` : '<span style="font-size:26px">🛡️</span>'}</div>
    <div style="flex:1"><button class="sm lime" data-act="${act}">${d ? '로고 바꾸기' : '로고 사진 고르기'}</button>
      ${d ? `<button class="sm" style="margin-left:6px" data-act="${act}Del">빼기</button>` : ''}
      <div class="muted" style="font-size:12px;margin-top:6px">정사각형 사진이 가장 잘 맞아요 (선택)</div></div></div>`;
}

// ---------- 시작 ----------
async function boot() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return viewLogin();
  S.user = session.user;
  await loadMine();
  route();
}
sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT') location.replace('/'); });

async function loadMine() {
  const [mems, pa, cr] = await Promise.all([
    q(sb.from('members').select('*').eq('user_id', S.user.id).order('created_at')),
    q(sb.from('platform_admins').select('user_id').eq('user_id', S.user.id)),
    q(sb.from('coach_requests').select('*').eq('user_id', S.user.id))]);
  S.mems = mems; S.platform = pa.length > 0; S.creq = cr[0] || null;
  const ids = S.mems.map(m => m.team_id);
  S.teams = {};
  if (ids.length) (await q(sb.from('teams').select('*').in('id', ids))).forEach(t => S.teams[t.id] = t);
}

function route() {
  const ok = S.mems.filter(m => m.status === 'approved' && S.teams[m.team_id]);
  if (!ok.length) return isAnon() ? viewKidCode() : viewStart();
  const saved = ls.get('tl_team', null);
  S.me = ok.find(m => m.team_id === saved) || ok[0];
  S.team = S.me.team_id;
  return loadTeam();
}

async function loadTeam() {
  const t = S.team;
  const [ms, mem, jr, nt] = await Promise.all([
    q(sb.from('matches').select('*').eq('team_id', t).order('day', { ascending: false }).order('created_at', { ascending: false })),
    q(sb.from('members').select('*').eq('team_id', t).order('created_at')),
    q(sb.from('journals').select('*').eq('team_id', t)),
    q(sb.from('notices').select('*').eq('team_id', t).order('pinned', { ascending: false }).order('created_at', { ascending: false }).limit(100))]);
  S.matches = ms; S.members = mem; S.journals = jr; S.notices = nt;
  S.me = mem.find(m => m.user_id === S.user.id) || S.me;
  if (deepLink()) return;
  render();
  welcomePop();
  pushRefresh().then(welSync, welSync);
}

// ---------- 로그인 ----------
function viewLogin() {
  $app().innerHTML = `${instBtn()}
  <div class="hero"><img src="/logo.svg" alt=""><h1>매치라커</h1><div class="en">MATCH LOCKER</div>
  <p>우리 팀 경기 영상을 한곳에.<br>보고, 돌아보고, 함께 성장해요.</p></div>
  <div class="wrap">
    <button class="btn kakao" data-act="kakao">카카오로 시작하기</button>
    <button class="btn ghost" data-act="kidStart">선수 폰 연결하기 (코드 6자리)</button>
    <p class="muted center" style="margin-top:18px">감독·코치·보호자는 카카오로 시작해 주세요.<br>카카오가 없는 아이는 보호자에게 받은 코드로 연결해요.</p>
  </div>`;
}
const ACT = {};
ACT.kakao = async () => { await q(sb.auth.signInWithOAuth({ provider: 'kakao', options: { redirectTo: location.origin, scopes: 'profile_nickname' } })); };
ACT.kidStart = async (el) => { el.disabled = true; try { await q(sb.auth.signInAnonymously()); location.reload(); } catch { el.disabled = false; } };
const isAnon = () => !!(S.user && S.user.is_anonymous);
function viewKidCode() {
  $app().innerHTML = `${instBtn()}<div class="hero" style="padding-top:40px"><img src="/logo.svg" alt="" style="width:64px;height:74px"><h1 style="font-size:24px">선수 폰 연결</h1>
  <p>보호자 화면 [팀 → 우리 아이]에서<br>받은 숫자 6자리를 넣어 주세요.</p></div>
  <div class="wrap"><div class="card">
    <input type="text" id="kcode" inputmode="numeric" maxlength="6" placeholder="000000" style="text-align:center;font-size:30px;letter-spacing:10px">
    <button class="btn" data-act="kidRedeem">연결하기</button></div>
    <button class="btn ghost" style="border:0;color:var(--mute)" data-act="kidCancel">처음으로</button></div>`;
}
ACT.kidRedeem = async (el) => {
  const c = val('kcode'); if (!/^\d{6}$/.test(c)) return toast('숫자 6자리를 넣어 주세요');
  el.disabled = true;
  try { const id = await q(sb.rpc('redeem_child_code', { p_code: c })); ls.set('tl_team', id); await loadMine(); route(); toast('연결됐어요!'); }
  catch { el.disabled = false; }
};
ACT.kidCancel = async () => { await sb.auth.signOut(); };
ACT.logout = async () => { if (confirm('로그아웃할까요?')) await sb.auth.signOut(); };
const nick = () => (S.user?.user_metadata?.name || S.user?.user_metadata?.full_name || S.user?.user_metadata?.nickname || '').slice(0, 20);

// ---------- 팀 만들기 / 가입 ----------
const canCreate = () => S.platform || (S.creq && S.creq.status === 'approved');
function startCards() {
  let h = '';
  // 가입 신청 현황 (대기·거절)
  const mine = S.mems.filter(m => m.status !== 'approved');
  if (mine.length) h += `<div class="card"><h3>가입 신청 현황</h3><div class="list">${mine.map(m => `<div class="it">${teamImg(S.teams[m.team_id], 36)}
      <div style="flex:1;min-width:0"><b>${esc(S.teams[m.team_id]?.name || '팀')}</b><div class="muted">${roleName(m)} · ${esc(m.name)}${m.division ? ' · ' + esc(m.division) : ''}</div>
      ${m.status === 'rejected' ? `<div style="color:var(--red);font-size:13px;margin-top:3px">거절됨${m.reason ? ': ' + esc(m.reason) : ''}</div>` : ''}</div>
      ${m.status === 'pending' ? '<span class="tag warn">승인 대기</span>' : `<button class="sm" style="flex:0 0 auto" data-act="dropJoin" data-id="${m.id}">닫기</button>`}</div>`).join('')}</div>
    ${mine.some(m => m.status === 'pending') ? `<p class="muted" style="margin:8px 0 0">코치님이 승인하면 바로 쓸 수 있어요.</p><button class="btn ghost" data-act="reload">새로고침</button>` : ''}
    ${mine.some(m => m.status === 'rejected') ? `<p class="muted" style="margin:8px 0 0">거절된 신청은 내용을 고쳐서 [초대 코드로 가입하기]로 다시 신청할 수 있어요.</p>` : ''}</div>`;
  // 지도자 신청 현황
  const c = S.creq;
  if (c && c.status === 'pending') h += `<div class="card"><h3>새 팀 만들기 신청 ⏳</h3><p class="muted" style="margin:0">「${esc(c.team_name)}」 신청을 검토하고 있어요. 승인까지 2~3일 정도 걸려요. 승인되면 팀을 만들 수 있어요.</p><button class="btn ghost" data-act="reload">새로고침</button></div>`;
  if (c && c.status === 'rejected') h += `<div class="card" style="border:1.5px solid var(--red)"><h3>새 팀 만들기 신청이 거절되었어요</h3>
    ${c.reason ? `<p style="margin:0 0 4px">사유: ${esc(c.reason)}</p>` : ''}<p class="muted" style="margin:0">내용을 고쳐서 다시 신청할 수 있어요.</p>
    <button class="btn" data-act="goReq">다시 신청하기</button></div>`;
  if (canCreate() && c && c.status === 'approved') h += `<div class="card" style="border:1.5px solid var(--lime)"><h3>팀 만들기 승인 완료 🎉</h3><p class="muted" style="margin:0">이제 팀 이름·로고·연령반을 정하고 팀을 만들 수 있어요.</p>
    <button class="btn" data-act="goCreate">팀 만들기</button></div>`;
  return h;
}
function viewStart(extra) {
  const c = S.creq;
  $app().innerHTML = `${instBtn()}
  <div class="hero" style="padding-top:36px"><img src="/logo.svg" alt="" style="width:64px;height:74px"><h1 style="font-size:24px">반가워요!</h1>
  <p>코치님께 초대 코드를 받았다면 가입하고,<br>지도자라면 새 팀 만들기를 신청해 주세요.</p></div>
  <div class="wrap">
    ${extra || ''}${startCards()}
    <button class="btn" data-act="goJoin">초대 코드로 가입하기</button>
    ${S.platform ? `<button class="btn ghost" data-act="goCreate">새 팀 만들기 (운영자)</button>` : !c ? `<button class="btn ghost" data-act="goReq">새 팀 만들기 신청 (지도자)</button>` : ''}
    ${S.platform ? `<button class="btn ghost" data-act="goPlatform">운영자 메뉴</button>` : ''}
    <button class="btn ghost" style="margin-top:28px;border:0;color:var(--mute)" data-act="logout">로그아웃</button>
  </div>`;
}
ACT.dropJoin = async (el) => { await q(sb.from('members').delete().eq('id', el.dataset.id)); await loadMine(); route(); };
// 지도자 신청
ACT.goReq = () => {
  const c = S.creq || {};
  if (S.reqRole === undefined) S.reqRole = c.coach_role || '';
  $app().innerHTML = `<div class="wrap" style="padding-top:24px">
    <button class="back" data-act="home">← 뒤로</button>
    <h2>새 팀 만들기 신청</h2>
    <div class="card">
      <p class="muted" style="margin-top:0">매치라커 운영자가 확인 후 승인하면 팀을 만들 수 있어요.<br><b style="color:var(--lime)">승인은 신청 후 2~3일 정도 걸려요.</b></p>
      <div class="k">팀(클럽) 이름 *</div><input type="text" id="rteam" maxlength="40" value="${esc(c.team_name || '')}" placeholder="예) 청라 FC">
      <div class="k">직책 *</div><div class="chips">${['감독', '코치'].map(r => `<button class="chip ${S.reqRole === r ? 'on' : ''}" data-act="reqRole" data-v="${r}">${r}</button>`).join('')}</div>
      <div class="k">이름 *</div><input type="text" id="rname" maxlength="30" value="${esc(c.name || nick())}" placeholder="예) 김민수">
      <div class="k">연락처 *</div><input type="tel" id="rphone" maxlength="13" inputmode="tel" value="${esc(fmtPhone(c.phone || ''))}" placeholder="예) 010-1234-5678">
      <p class="muted" style="font-size:12px;margin:4px 0 0">연락처는 운영자만 봐요. 확인이 필요할 때 연락드려요.</p>
      <div class="k">지역 (선택)</div><input type="text" id="rregion" maxlength="40" value="${esc(c.region || '')}" placeholder="예) 인천 서구">
      <div class="k">하고 싶은 말 (선택)</div><textarea id="rnote" maxlength="500" placeholder="예) U10·U12 두 반, 선수 40명 정도예요">${esc(c.note || '')}</textarea>
      <button class="btn" data-act="sendReq">신청하기</button>
    </div></div>`;
};
const fmtPhone = p => { const d = String(p).replace(/\D/g, ''); return d.length === 11 ? d.replace(/(\d{3})(\d{4})(\d{4})/, '$1-$2-$3') : d.length === 10 ? d.replace(/(\d{2,3})(\d{3,4})(\d{4})/, '$1-$2-$3') : p; };
ACT.reqRole = (el) => { const keep = ['rteam', 'rname', 'rphone', 'rregion', 'rnote'].map(i => [i, val(i)]); S.reqRole = el.dataset.v; ACT.goReq(); keep.forEach(([i, v]) => { const e = document.getElementById(i); if (e) e.value = v; }); };
ACT.sendReq = async (el) => {
  const n = val('rname'), t = val('rteam'), ph = val('rphone').replace(/\D/g, '');
  if (!t) return toast('팀(클럽) 이름을 넣어 주세요');
  if (!S.reqRole) return toast('감독인지 코치인지 골라 주세요');
  if (!n) return toast('이름을 넣어 주세요');
  if (!/^0\d{8,10}$/.test(ph)) return toast('연락처를 정확히 넣어 주세요 (예: 010-1234-5678)');
  el.disabled = true;
  try { await q(sb.rpc('request_coach', { p_name: n, p_team: t, p_role: S.reqRole, p_phone: ph, p_region: val('rregion'), p_note: val('rnote') })); S.reqRole = undefined; await loadMine(); route(); toast('신청했어요. 승인까지 2~3일 정도 걸려요'); }
  catch { el.disabled = false; }
};
ACT.goCreate = () => { S.newTeam = { name: (S.creq && S.creq.team_name) || '', my: (S.creq && S.creq.name) || nick(), logo: null, divs: [] }; viewCreate(); };
const DIV_PRESET = ['U8', 'U9', 'U10', 'U11', 'U12', 'U13', 'U15', 'U18', '성인'];
function divPicker(divs, act) {
  const all = DIV_PRESET.concat(divs.filter(d => !DIV_PRESET.includes(d)));
  return `<div class="chips">${all.map(d => `<button class="chip ${divs.includes(d) ? 'on' : ''}" data-act="${act}" data-v="${esc(d)}">${esc(d)}</button>`).join('')}</div>
    <div class="row" style="margin-top:8px"><input type="text" id="divnew" maxlength="20" placeholder="직접 입력 (예: 초등 저학년)"><button class="sm" style="flex:0 0 auto" data-act="${act}Add">추가</button></div>`;
}
function keepCreate() { S.newTeam.name = val('tname'); S.newTeam.my = val('myname'); }
function viewCreate() {
  const f = S.newTeam;
  $app().innerHTML = `<div class="wrap" style="padding-top:24px">
    <button class="back" data-act="home">← 뒤로</button>
    <h2>새 팀 만들기</h2>
    <div class="card">
      <div class="k" style="margin-top:0">팀 로고</div>${logoBox(f.logo, 'cLogo')}
      <div class="k">팀 이름</div><input type="text" id="tname" maxlength="40" value="${esc(f.name)}" placeholder="예) 웰니스 FC">
      <div class="k">연령반 (여러 개 고를 수 있어요 · 없으면 그냥 두기)</div>${divPicker(f.divs, 'cDiv')}
      <div class="k">내 이름 (팀원에게 보이는 이름)</div><input type="text" id="myname" maxlength="30" value="${esc(f.my)}" placeholder="예) 김민수">
      <p class="muted" style="margin:12px 0 0">팀을 만들면 관리자가 되고, 팀원에게 보낼 초대 코드 6자리가 생겨요.</p>
      <button class="btn" data-act="createTeam">팀 만들기</button>
    </div></div>`;
}
ACT.cDiv = (el) => { keepCreate(); const d = el.dataset.v, a = S.newTeam.divs; S.newTeam.divs = a.includes(d) ? a.filter(x => x !== d) : a.concat(d); viewCreate(); };
ACT.cDivAdd = () => { const d = val('divnew'); keepCreate(); if (d && !S.newTeam.divs.includes(d) && S.newTeam.divs.length < 12) S.newTeam.divs.push(d); viewCreate(); };
ACT.cLogo = async () => { S.newTeam.name = val('tname'); S.newTeam.my = val('myname'); const d = await pickLogo(); if (d) S.newTeam.logo = d; viewCreate(); };
ACT.cLogoDel = () => { S.newTeam.name = val('tname'); S.newTeam.my = val('myname'); S.newTeam.logo = null; viewCreate(); };
ACT.createTeam = async (el) => {
  const n = val('tname'), my = val('myname');
  if (!n || !my) return toast('팀 이름과 내 이름을 넣어 주세요');
  el.disabled = true;
  try {
    const id = await q(sb.rpc('create_team', { p_name: n, p_my_name: my, p_logo: (S.newTeam && S.newTeam.logo) || null, p_divisions: (S.newTeam && S.newTeam.divs) || [] }));
    ls.set('tl_team', id); S.tab = 'team';
    await loadMine(); route(); toast('팀을 만들었어요! 초대 코드를 팀원에게 보내 주세요');
  } catch { el.disabled = false; }
};
ACT.goJoin = () => { S.form = { role: 'player', step: 1 }; viewJoin(); };
function viewJoin() {
  const f = S.form, r = f.role, t = f.team;
  if (f.step === 1) {
    $app().innerHTML = `<div class="wrap" style="padding-top:24px">
      <button class="back" data-act="home">← 뒤로</button>
      <h2>초대 코드로 가입</h2>
      <div class="card">
        <div class="k" style="margin-top:0">코치님께 받은 초대 코드 6자리</div>
        <input type="text" id="jcode" inputmode="numeric" maxlength="6" placeholder="000000" value="${esc(f.code || '')}" style="text-align:center;font-size:26px;letter-spacing:8px">
        <button class="btn" data-act="jCheck">다음</button>
      </div></div>`;
    return;
  }
  const roles = ['player', 'parent', 'coach'].filter(x => x !== 'parent' || t.parents);
  const needDiv = r !== 'coach' && t.divisions.length;
  $app().innerHTML = `<div class="wrap" style="padding-top:24px">
    <button class="back" data-act="jBack">← 코드 다시 넣기</button>
    <div class="row" style="gap:12px;margin:6px 0 14px">${teamImg({ logo: t.logo }, 52)}<div style="flex:1"><div class="muted">가입할 팀</div><h2 style="margin:0">${esc(t.name)}</h2></div></div>
    <div class="card">
      <div class="k" style="margin-top:0">나는</div>
      <div class="chips">${roles.map(x => `<button class="chip ${r === x ? 'on' : ''}" data-act="jRole" data-v="${x}">${ROLE[x]}</button>`).join('')}</div>
      ${needDiv ? `<div class="k">${r === 'parent' ? '자녀의 ' : ''}연령반</div><div class="chips">${sortDivs(t.divisions).map(d => `<button class="chip ${f.div === d ? 'on' : ''}" data-act="jDiv" data-v="${esc(d)}">${esc(d)}</button>`).join('')}</div>` : ''}
      <div class="k">${r === 'parent' ? '보호자 이름 (예: 김민준 엄마)' : '이름'}</div>
      <input type="text" id="jname" maxlength="30" value="${esc(f.name ?? (r === 'parent' ? '' : nick()))}">
      ${r === 'player' ? `<div class="k">등번호 (없으면 비워 두세요)</div><input type="number" id="jnum" min="0" max="999" inputmode="numeric" value="${esc(f.num ?? '')}">` : ''}
      ${r === 'parent' ? `<div class="k">자녀 이름</div><input type="text" id="jchild" maxlength="30" placeholder="예) 김민준" value="${esc(f.child || '')}">
        <div class="k">자녀 등번호 (없으면 비워 두세요)</div><input type="number" id="jnum" min="0" max="999" inputmode="numeric" value="${esc(f.num ?? '')}">
        <p class="muted" style="margin:8px 0 0">자녀도 함께 등록돼요. 카카오가 없는 아이는 승인 후 [팀 → 우리 아이]에서 <b>선수 폰 연결 코드</b>를 받아 선수 폰에 넣으면 돼요.</p>` : ''}
      ${r === 'coach' ? `<p class="muted" style="margin:10px 0 0">코치로 가입하면 이 팀 감독님이 승인해요.</p>` : ''}
      <button class="btn" data-act="joinTeam">가입 신청하기</button>
    </div></div>`;
}
function keepJoin() { S.form.name = document.getElementById('jname') ? val('jname') : S.form.name; if (document.getElementById('jnum')) S.form.num = val('jnum'); if (document.getElementById('jchild')) S.form.child = val('jchild'); }
ACT.jCheck = async (el) => {
  const code = val('jcode');
  if (!/^\d{6}$/.test(code)) return toast('초대 코드 6자리를 넣어 주세요');
  el.disabled = true;
  try {
    const r = await q(sb.rpc('team_preview', { p_code: code }));
    if (!r || !r.length) { el.disabled = false; return toast('코드를 다시 확인해 주세요'); }
    S.form.code = code; S.form.team = Object.assign({ divisions: [] }, r[0]); S.form.team.divisions = S.form.team.divisions || [];
    S.form.step = 2; viewJoin();
  } catch { el.disabled = false; }
};
ACT.jBack = () => { S.form.step = 1; viewJoin(); };
ACT.jRole = (el) => { keepJoin(); S.form.role = el.dataset.v; S.form.name = undefined; viewJoin(); };
ACT.jDiv = (el) => { keepJoin(); S.form.div = el.dataset.v; viewJoin(); };
ACT.joinTeam = async (el) => {
  keepJoin();
  const f = S.form, r = f.role, name = (f.name || '').trim();
  if (!name) return toast('이름을 넣어 주세요');
  const needDiv = r !== 'coach' && f.team.divisions.length;
  if (needDiv && !f.div) return toast('연령반을 골라 주세요');
  const num = (r === 'player' || r === 'parent') && (f.num ?? '') !== '' ? parseInt(f.num, 10) : null;
  const child = r === 'parent' ? (f.child || '').trim() : null;
  if (r === 'parent' && !child) return toast('자녀 이름을 넣어 주세요');
  el.disabled = true;
  try {
    const id = await q(sb.rpc('join_team', { p_code: f.code, p_role: r, p_name: name, p_number: num, p_child: child, p_division: needDiv ? f.div : null }));
    ls.set('tl_team', id); sendPush('join', id);
    await loadMine(); route(); toast('가입 신청을 보냈어요');
  } catch { el.disabled = false; }
};
ACT.home = () => route();

ACT.reload = () => location.reload();

// ---------- 운영자 (대표님) ----------
ACT.goPlatform = async () => {
  const [reqs, teams] = await Promise.all([q(sb.from('coach_requests').select('*').order('created_at', { ascending: false })), q(sb.rpc('platform_teams'))]);
  S.pf = { reqs, teams }; viewPlatform();
};
function viewPlatform() {
  const { reqs, teams } = S.pf;
  const pend = reqs.filter(r => r.status === 'pending'), done = reqs.filter(r => r.status !== 'pending');
  const card = r => `<div class="it" style="align-items:flex-start"><div style="flex:1;min-width:0">
      <b>${esc(r.team_name)}</b> <span class="muted">· ${r.coach_role ? esc(r.coach_role) + ' ' : ''}${esc(r.name)}${r.region ? ' · ' + esc(r.region) : ''}</span>
      ${r.phone ? `<div style="font-size:14px;margin-top:3px">📞 <a href="tel:${esc(r.phone)}" style="color:var(--lime)">${esc(fmtPhone(r.phone))}</a></div>` : ''}
      ${r.note ? `<div style="font-size:14px;margin-top:4px;white-space:pre-wrap">${esc(r.note)}</div>` : ''}
      <div class="muted" style="font-size:12px;margin-top:3px">${fmtDT(r.created_at)}${r.status === 'rejected' && r.reason ? ' · 거절 사유: ' + esc(r.reason) : ''}</div></div>
      ${r.status === 'pending' ? `<div style="display:flex;flex-direction:column;gap:6px"><button class="sm lime" data-act="pfOk" data-id="${r.id}">승인</button><button class="sm red" data-act="pfNo" data-id="${r.id}">거절</button></div>`
        : r.status === 'approved' ? '<span class="tag ok">승인됨</span>' : '<span class="tag" style="color:var(--red)">거절됨</span>'}</div>`;
  $app().innerHTML = `<div class="wrap" style="padding-top:20px">
    <button class="back" data-act="home">← 돌아가기</button>
    <h2>운영자 메뉴</h2>
    <div class="card"><h3>팀 만들기 신청 ${pend.length ? `<span class="dot">${pend.length}</span>` : ''}</h3>
      <div class="list">${pend.map(card).join('') || '<p class="muted" style="margin:0">새 신청이 없어요.</p>'}</div>
      <button class="btn ghost" data-act="goPlatform">새로고침</button></div>
    ${done.length ? `<div class="card"><h3>처리한 신청</h3><div class="list">${done.map(card).join('')}</div></div>` : ''}
    <div class="card"><h3>전체 팀 <span class="muted" style="font-weight:400">${teams.length}</span></h3>
      <p class="muted" style="margin:0 0 6px;font-size:13px">팀을 누르면 그 팀의 영상·코멘트·선수 일지를 볼 수 있어요 (보기만 가능)</p>
      <div class="list">${teams.map(t => `<div class="it" data-act="pfTeam" data-id="${t.id}" style="cursor:pointer">${teamImg(t, 36)}<div style="flex:1;min-width:0"><b>${esc(t.name)}</b><div class="muted">인원 ${t.members} · 영상 ${t.matches} · ${fmtDT(t.created_at)}</div></div><span class="muted">›</span></div>`).join('') || '<p class="muted" style="margin:0">아직 팀이 없어요.</p>'}</div></div>
  </div>`;
}
// 운영자: 다른 팀 영상·코멘트 보기 (보기 전용)
ACT.pfTeam = async (el) => {
  const t = S.pf.teams.find(x => x.id === el.dataset.id); if (!t) return;
  const [matches, members] = await Promise.all([q(sb.from('matches').select('*').eq('team_id', t.id).order('day', { ascending: false }).order('created_at', { ascending: false })),
    q(sb.from('members').select('id,name,number,role,division,status').eq('team_id', t.id))]);
  S.pfv = { t, matches, members, mid: null, jid: null, comments: [], journals: [], div: 'all' }; S.vi = 0; S.seek = 0; viewPfTeam(); window.scrollTo(0, 0);
};
function viewPfTeam() {
  const { t, matches, mid, div } = S.pfv;
  const ro = '<span class="tag" style="margin-left:6px">보기 전용</span>';
  const pname = id => { const p = (S.pfv.members || []).find(x => x.id === id); return p ? (p.number != null ? p.number + '번 ' : '') + p.name : '선수'; };
  const cmt = c => `<div class="cmt">${false ? `<button class="tm" data-act="pfSeek" data-t="${c.t_sec}">${mmss(c.t_sec)}</button>` : ''}<b>${esc(c.author_name)}</b> <span class="muted" style="font-size:12px">${fmtDT(c.created_at)}</span>
          <div style="white-space:pre-wrap;margin-top:3px">${esc(c.body)}</div></div>`;
  if (mid && S.pfv.jid) {
    const j = S.pfv.journals.find(x => x.id === S.pfv.jid) || {}; const b = j.body || {};
    const m = matches.find(x => x.id === mid) || {};
    const jc = S.pfv.comments.filter(c => c.journal_id === j.id);
    $app().innerHTML = `<div class="wrap" style="padding-top:20px">
      <button class="back" data-act="pfJrBack">← 영상으로</button>
      <div class="muted">${m.day ? fmtDay(m.day) : ''} · ${m.kind === 'match' ? 'vs ' + esc(m.opponent || '상대팀') : esc(m.opponent || '훈련')}</div>
      <h2 style="margin:2px 0 12px">${esc(pname(j.player_id))} 일지${ro}</h2>
      <div class="card">
        ${JQ.map(([k, n]) => `<div class="k" ${k === 'good' ? 'style="margin-top:0"' : ''}>${n}</div><div style="white-space:pre-wrap;line-height:1.6">${esc(b[k] || '—')}</div>`).join('')}
        ${b.rate ? `<div class="k">스스로 준 점수</div><div class="score" style="font-size:18px">${'★'.repeat(b.rate)}${'☆'.repeat(5 - b.rate)}</div>` : ''}
        <p class="muted" style="margin:12px 0 0;font-size:12px">작성 ${fmtDT(j.updated_at || j.created_at)} · ${j.coach_ok ? '<span style="color:var(--lime)">코치 확인 ✓</span>' : '코치 확인 전'}</p>
      </div>
      <div class="card"><h3>일지 코멘트 <span class="muted" style="font-weight:400">${jc.length}</span></h3>
        ${jc.map(cmt).join('') || '<p class="muted" style="margin:0">아직 코멘트가 없어요.</p>'}</div>
    </div>`;
    return;
  }
  if (mid) {
    const m = matches.find(x => x.id === mid);
    const vc = S.pfv.comments.filter(c => !c.journal_id);
    const js = S.pfv.journals.filter(x => x.match_id === mid);
    const sc = m.kind === 'match' && m.our_score != null && m.their_score != null ? `<span class="score" style="font-size:28px">${m.our_score} : ${m.their_score}</span>` : '';
    $app().innerHTML = `<div class="wrap" style="padding-top:20px">
      <button class="back" data-act="pfBack">← ${esc(t.name)} 영상 목록</button>
      ${playerBox(m).replace(/data-act="vtab"/g, 'data-act="pfVtab"')}
      <div class="row" style="margin:14px 0 6px;align-items:flex-start"><div style="flex:1"><div class="muted">${fmtDay(m.day)} · ${m.kind === 'match' ? '경기' : '훈련'} ${divTag(m.division)}</div>
        <h2 style="margin:2px 0 0">${m.kind === 'match' ? 'vs ' + esc(m.opponent || '상대팀') : esc(m.opponent || '훈련 영상')}</h2></div>${sc}</div>
      ${m.memo ? `<div class="card" style="white-space:pre-wrap;line-height:1.6">${esc(m.memo)}</div>` : ''}
      <div class="card"><h3>영상 코멘트 <span class="muted" style="font-weight:400">${vc.length}</span>${ro}</h3>
        ${vc.map(cmt).join('') || '<p class="muted" style="margin:0">아직 코멘트가 없어요.</p>'}</div>
      <div class="card"><h3>선수 일지 <span class="muted" style="font-weight:400">${js.length}</span>${ro}</h3>
        <div class="list">${js.map(j => { const n = S.pfv.comments.filter(c => c.journal_id === j.id).length;
          return `<div class="it" data-act="pfJr" data-id="${j.id}" style="cursor:pointer"><div style="flex:1;min-width:0">${esc(pname(j.player_id))}${n ? ` <span class="muted" style="font-size:12px">코멘트 ${n}</span>` : ''}</div>${j.coach_ok ? '<span class="tag ok">확인 ✓</span>' : '<span class="tag">확인 전</span>'}<span class="muted">›</span></div>`; }).join('') || '<p class="muted" style="margin:0">이 영상에 쓴 일지가 없어요.</p>'}</div></div>
      ${viewsCard(S.pfv.views, S.pfv.members, m, js)}
    </div>`;
    return;
  }
  const divs = sortDivs([...new Set(matches.map(m => m.division).filter(Boolean))]);
  const list = matches.filter(m => div === 'all' || m.division === div);
  let lastMon = '', rows = '';
  list.forEach(m => {
    const mon = m.day.slice(0, 7);
    if (mon !== lastMon) { lastMon = mon; const [y, mo] = mon.split('-'); rows += `<div class="k" style="margin:16px 0 6px">${y}년 ${+mo}월</div>`; }
    const th = thumbOf(m), n = (m.videos || []).length;
    rows += `<button class="mcard" data-act="pfOpen" data-id="${m.id}">
      <div class="thumb" style="${th ? `background-image:url('${th}')` : 'background:linear-gradient(135deg,#18233D,#0B1220)'}">
        <span class="play">${PLAY}</span><span class="cnt">${n ? '영상 ' + n + '개' : '영상 없음'}</span>
        <span class="kind"><span class="tag ${m.kind === 'match' ? 'lime' : ''}">${m.kind === 'match' ? '경기' : '훈련'}</span> ${divTag(m.division)}</span></div>
      <div class="minfo"><div style="flex:1;min-width:0"><div class="d">${fmtDay(m.day)}</div>
        <div class="o">${m.kind === 'match' ? 'vs ' + esc(m.opponent || '상대팀') : esc(m.opponent || '훈련 영상')}</div></div></div></button>`;
  });
  $app().innerHTML = `<div class="wrap" style="padding-top:20px">
    <button class="back" data-act="goPlatform">← 운영자 메뉴</button>
    <div class="row" style="margin-bottom:6px;justify-content:flex-start;gap:10px">${teamImg(t, 40)}<h2 style="margin:0;flex:1">${esc(t.name)}</h2></div>
    <p class="muted" style="margin:0 0 12px">운영자 보기 전용 · 영상 ${matches.length}개 · 영상을 누르면 코멘트·선수 일지도 보여요</p>
    ${(S.mems || []).some(x => x.team_id === t.id && x.status === 'approved') ? `<button class="btn" style="margin:0 0 14px" data-act="pfMyTeam" data-id="${t.id}">내 팀 화면으로 가기 (달력·일지 확인·가입 승인)</button>` : ''}
    ${divs.length ? `<div class="chips" style="margin-bottom:10px">${[['all', '모든 반']].concat(divs.map(d => [d, d])).map(([k, nm]) => `<button class="chip ${div === k ? 'on' : ''}" data-act="pfDiv" data-v="${esc(k)}">${esc(nm)}</button>`).join('')}</div>` : ''}
    ${rows || '<div class="card center" style="padding:30px 16px"><div style="font-size:36px">🎬</div><p class="muted">아직 올린 영상이 없어요</p></div>'}
  </div>`;
}
ACT.pfDiv = (el) => { S.pfv.div = el.dataset.v; viewPfTeam(); };
ACT.pfOpen = async (el) => {
  S.pfv.mid = el.dataset.id; S.pfv.jid = null; S.pfv.comments = []; S.pfv.journals = []; S.pfv.views = null; S.vi = 0; S.seek = 0; viewPfTeam(); window.scrollTo(0, 0);
  const [c, js] = await Promise.all([q(sb.from('comments').select('*').eq('match_id', el.dataset.id).order('created_at')), q(sb.from('journals').select('*').eq('match_id', el.dataset.id))]);
  const vw = await loadViews(el.dataset.id);
  if (S.pfv.mid === el.dataset.id) { S.pfv.comments = c; S.pfv.journals = js; S.pfv.views = vw; viewPfTeam(); }
};
ACT.pfJr = (el) => { S.pfv.jid = el.dataset.id; viewPfTeam(); window.scrollTo(0, 0); };
ACT.pfJrBack = () => { S.pfv.jid = null; viewPfTeam(); window.scrollTo(0, 0); };
ACT.pfBack = () => { S.pfv.mid = null; S.seek = 0; viewPfTeam(); window.scrollTo(0, 0); };
ACT.pfVtab = (el) => { S.vi = +el.dataset.v; S.seek = 0; viewPfTeam(); };
ACT.pfSeek = (el) => {
  const m = S.pfv.matches.find(x => x.id === S.pfv.mid) || {}; const vs = m.videos || [];
  if (vs.length && !ytId((vs[S.vi] || {}).url)) { const i = vs.findIndex(v => ytId(v.url)); if (i >= 0) S.vi = i; }
  S.seek = +el.dataset.t; S.pfv.jid = null; viewPfTeam(); window.scrollTo(0, 0);
};
ACT.pfOk = async (el) => { await q(sb.rpc('decide_coach', { p_id: el.dataset.id, p_ok: true })); toast('승인했어요. 이제 그 지도자가 팀을 만들 수 있어요'); ACT.goPlatform(); };
ACT.pfNo = async (el) => {
  const why = prompt('거절 사유를 적어 주세요 (지도자에게 보여요)\n예) 팀 정보를 조금 더 자세히 적어 주세요', '');
  if (why === null) return;
  await q(sb.rpc('decide_coach', { p_id: el.dataset.id, p_ok: false, p_reason: why })); toast('거절했어요. 지도자가 다시 신청할 수 있어요'); ACT.goPlatform();
};

// ---------- 공통 화면 틀 ----------
function render() {
  const t = S.teams[S.team];
  const tabs = [['match', '▶', '경기 영상'], ['notice', '📢', '공지']];
  if (F('journal')) tabs.push(['jr', '✎', '일지']);
  const ntNew = noticeUnread();
  tabs.push(['team', '☰', '팀']);
  if (!tabs.some(x => x[0] === S.tab)) S.tab = 'match';
  const pend = isStaff() ? S.members.filter(m => m.status === 'pending' && m.user_id).length : 0;
  const jrWait = isStaff() ? S.journals.filter(j => !j.coach_ok).length : 0;
  let body = '';
  if (S.view && S.view.type === 'match') body = viewMatch();
  else if (S.view && S.view.type === 'mform') body = viewMatchForm();
  else if (S.view && S.view.type === 'journal') body = viewJournalStaff();
  else if (S.view && S.view.type === 'nform') body = viewNoticeForm();
  else body = S.tab === 'match' ? viewMatches() : S.tab === 'notice' ? viewNotices() : S.tab === 'jr' ? viewJournals() : viewTeam();
  if (S.tab === 'notice' && !S.view) noticeSeen();
  $app().innerHTML = `
  <div class="top">${teamImg(t, 34)}<div><div class="t1">${esc(t?.name || '')}</div><div class="t2">매치라커 · ${roleName(S.me)} ${esc(S.me.name)}</div></div><div class="sp"></div>
    ${S.platform ? `<button class="sm" data-act="goPlatform">운영자</button>` : ''}${S.mems.filter(m => m.status === 'approved').length > 1 ? `<button class="sm" style="margin-left:6px" data-act="switchTeam">팀 바꾸기</button>` : ''}</div>
  <div class="wrap">${body}</div>
  <nav class="tabs"><div class="in">${tabs.map(([k, i, n]) => `<button class="${S.tab === k && !S.view ? 'on' : ''}" data-act="tab" data-v="${k}"><i>${i}</i>${n}${k === 'team' && pend ? `<span class="dot">${pend}</span>` : ''}${k === 'jr' && jrWait ? `<span class="dot">${jrWait}</span>` : ''}${k === 'notice' && ntNew && S.tab !== 'notice' ? `<span class="dot">${ntNew}</span>` : ''}</button>`).join('')}</div></nav>`;
}
ACT.tab = (el) => { if (el.dataset.v === 'notice' && S.tab !== 'notice') S.ntSeenBefore = null; S.tab = el.dataset.v; S.view = null; render(); window.scrollTo(0, 0); };
ACT.pfMyTeam = (el) => {
  const mm = (S.mems || []).find(x => x.team_id === el.dataset.id && x.status === 'approved'); if (!mm) return;
  ls.set('tl_team', mm.team_id); S.me = mm; S.team = mm.team_id; S.view = null; S.tab = 'match'; S.pfv = null;
  loadTeam(); window.scrollTo(0, 0);
};
ACT.switchTeam = () => {
  const ok = S.mems.filter(m => m.status === 'approved');
  const i = ok.findIndex(m => m.team_id === S.team);
  const nx = ok[(i + 1) % ok.length];
  ls.set('tl_team', nx.team_id); S.me = nx; S.team = nx.team_id; S.view = null; S.tab = 'match';
  loadTeam();
};

// ---------- 공지사항 ----------
const ntKey = () => 'tl_nseen_' + S.user.id.slice(0, 8) + '_' + S.team;
function noticeUnread() { const seen = ls.get(ntKey(), ''); return (S.notices || []).filter(n => n.created_at > seen && n.author !== S.user.id).length; }
function noticeSeen() { const top = (S.notices || []).reduce((a, n) => n.created_at > a ? n.created_at : a, ''); if (top) ls.set(ntKey(), top); }
function viewNotices() {
  const list = S.notices || [];
  const seen = S.ntSeenBefore != null ? S.ntSeenBefore : (S.ntSeenBefore = ls.get(ntKey(), ''));
  const card = n => {
    const open = S.ntOpen === n.id || list.length <= 3 || n.pinned;
    const isNew = n.created_at > seen && n.author !== S.user.id;
    return `<div class="card" style="${n.pinned ? 'border:1.5px solid var(--lime)' : ''}">
      <div class="row" style="align-items:flex-start;gap:8px;cursor:pointer" data-act="ntOpen" data-id="${n.id}">
        <div style="flex:1;min-width:0"><div style="font-weight:800;font-size:17px">${n.pinned ? '📌 ' : ''}${esc(n.title)}${isNew ? ' <span class="tag lime" style="font-size:11px">NEW</span>' : ''}${!open && (n.images || []).filter(okImg).length ? ` <span class="muted" style="font-size:13px;font-weight:600">📷 ${(n.images || []).filter(okImg).length}</span>` : ''}</div>
        <div class="muted" style="font-size:12px;margin-top:3px">${esc(n.author_name)} · ${fmtDT(n.created_at)}${n.updated_at && n.updated_at.slice(0, 16) !== n.created_at.slice(0, 16) ? ' · 수정됨' : ''}</div></div>
        ${!open ? '<span class="muted">›</span>' : ''}</div>
      ${open && n.body ? `<div style="white-space:pre-wrap;line-height:1.65;margin-top:10px">${linkify(n.body)}</div>` : ''}
      ${open ? ntImgs(n) : ''}
      ${open && (isAdmin() || (isStaff() && n.author === S.user.id)) ? `<div class="row" style="margin-top:12px"><button class="sm" data-act="ntEdit" data-id="${n.id}">✎ 수정</button><button class="sm red" data-act="ntDel" data-id="${n.id}">삭제</button></div>` : ''}
    </div>`;
  };
  return `<div class="row" style="margin-bottom:12px"><h2 style="margin:0">우리 팀 공지</h2>
      ${isStaff() ? `<button class="sm lime" style="flex:0 0 auto" data-act="ntNew">＋ 공지 쓰기</button>` : ''}</div>
    ${pushCard(true)}
    ${list.map(card).join('') || `<div class="card center" style="padding:36px 16px"><div style="font-size:40px">📢</div><h3 style="margin-top:8px">아직 공지가 없어요</h3>
      <p class="muted">${isStaff() ? '[＋ 공지 쓰기]로 경기 일정, 준비물 같은 소식을 알려 주세요.<br>알림을 켠 사람 휴대폰에 바로 울려요.' : '감독·코치님이 공지를 올리면 여기에 보여요.'}</p></div>`}`;
}
// ----- 공지 사진 -----
const NT_MAX = 5, NT_BUCKET = 'notice-images';
const NT_PREFIX = TL_CONFIG.url + '/storage/v1/object/public/' + NT_BUCKET + '/';
function okImg(u) { return typeof u === 'string' && u.startsWith(NT_PREFIX) && !/[\s"'<>]/.test(u); }
function ntImgs(n) {
  const im = (n.images || []).filter(okImg); if (!im.length) return '';
  if (im.length === 1) return `<img src="${esc(im[0])}" alt="공지 사진" loading="lazy" data-act="ntImg" data-u="${esc(im[0])}" style="display:block;width:100%;max-height:460px;object-fit:cover;border-radius:12px;margin-top:10px;cursor:zoom-in;background:var(--card2)">`;
  return `<div style="display:grid;grid-template-columns:repeat(${im.length === 2 || im.length === 4 ? 2 : 3},1fr);gap:6px;margin-top:10px">${im.map(u => `<img src="${esc(u)}" alt="공지 사진" loading="lazy" data-act="ntImg" data-u="${esc(u)}" style="width:100%;aspect-ratio:1;object-fit:cover;border-radius:10px;cursor:zoom-in;background:var(--card2)">`).join('')}</div>`;
}
function ntPath(u) { return okImg(u) ? decodeURIComponent(u.slice(NT_PREFIX.length).split('?')[0]) : null; }
function ntRemoveFiles(urls) {
  const p = (urls || []).map(ntPath).filter(Boolean);
  if (p.length) sb.storage.from(NT_BUCKET).remove(p).catch(() => {});
}
function ntKeep() {
  if (!S.nform) return;
  const t = document.getElementById('ntitle'), b = document.getElementById('nbody'), pi = document.getElementById('npin'), pu = document.getElementById('npush');
  if (t) S.nform.title = t.value; if (b) S.nform.body = b.value; if (pi) S.nform.pinned = pi.checked; if (pu) S.nform.push = pu.checked;
}
// 휴대폰 사진은 커서, 긴 쪽 1600px · JPEG로 줄여서 올림
function shrinkImg(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => {
      const k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight));
      const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(b => b ? res(b) : rej(new Error('blob')), 'image/jpeg', 0.82);
    };
    im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('load')); };
    im.src = url;
  });
}
ACT.ntImgAdd = () => {
  if (S.ntUp) return;
  const left = NT_MAX - (S.nform.images || []).length; if (left <= 0) return toast(`사진은 ${NT_MAX}장까지 올릴 수 있어요`);
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.multiple = true;
  inp.onchange = async () => {
    const fs = [...(inp.files || [])].filter(f => /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name));
    if (!fs.length) return;
    if (fs.length > left) toast(`사진은 ${NT_MAX}장까지라 ${left}장만 올릴게요`);
    ntKeep(); S.ntUp = true; render();
    let fail = 0;
    for (const f of fs.slice(0, left)) {
      try {
        const blob = await shrinkImg(f);
        const id = (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
        const path = `${S.team}/${id}.jpg`;
        const { error } = await sb.storage.from(NT_BUCKET).upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false });
        if (error) throw error;
        const u = sb.storage.from(NT_BUCKET).getPublicUrl(path).data.publicUrl;
        S.nform.images.push(u); S.ntAdded = (S.ntAdded || []).concat(u);
      } catch (e) { console.error(e); fail++; }
    }
    S.ntUp = false;
    if (S.view && S.view.type === 'nform') render();
    if (fail) toast(`사진 ${fail}장을 올리지 못했어요. 다른 사진으로 다시 해 주세요`);
  };
  inp.click();
};
ACT.ntImgDel = (el) => {
  ntKeep(); const i = +el.dataset.i, u = S.nform.images[i]; if (u == null) return;
  S.nform.images.splice(i, 1);
  if ((S.ntAdded || []).includes(u)) { ntRemoveFiles([u]); S.ntAdded = S.ntAdded.filter(x => x !== u); }
  render();
};
ACT.ntImg = (el) => {
  const u = el.dataset.u; if (!okImg(u)) return;
  const d = document.createElement('div');
  d.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.94);display:flex;align-items:center;justify-content:center;padding:12px;cursor:zoom-out';
  const im = document.createElement('img'); im.src = u; im.alt = '공지 사진'; im.style.cssText = 'max-width:100%;max-height:100%;object-fit:contain;border-radius:8px';
  const x = document.createElement('div'); x.textContent = '✕'; x.style.cssText = 'position:absolute;top:14px;right:18px;color:#fff;font-size:28px;font-weight:700';
  d.appendChild(im); d.appendChild(x); d.onclick = () => d.remove(); document.body.appendChild(d);
};
function linkify(t) { return esc(t).replace(/https?:\/\/[^\s<]+/g, u => `<a href="${u}" target="_blank" rel="noopener noreferrer" style="color:var(--lime);word-break:break-all">${u}</a>`); }
ACT.ntOpen = (el) => { S.ntOpen = S.ntOpen === el.dataset.id ? null : el.dataset.id; render(); };
ACT.ntNew = () => { S.view = { type: 'nform', id: null }; S.nform = { title: '', body: '', pinned: false, push: true, images: [], orig: [] }; S.ntAdded = []; render(); window.scrollTo(0, 0); };
ACT.ntEdit = (el) => { const n = S.notices.find(x => x.id === el.dataset.id); if (!n) return; S.view = { type: 'nform', id: n.id }; S.nform = { title: n.title, body: n.body, pinned: n.pinned, push: false, images: (n.images || []).filter(okImg), orig: (n.images || []).filter(okImg) }; S.ntAdded = []; render(); window.scrollTo(0, 0); };
function viewNoticeForm() {
  const f = S.nform, edit = !!S.view.id;
  return `<button class="back" data-act="ntCancel">← 공지</button>
    <h2>${edit ? '공지 고치기' : '새 공지'}</h2>
    <div class="card">
      <div class="k" style="margin-top:0">제목</div><input type="text" id="ntitle" maxlength="80" value="${esc(f.title)}" placeholder="예) 12/20(토) 연습경기 안내">
      <div class="k">내용</div><textarea id="nbody" maxlength="3000" style="min-height:160px" placeholder="예) 9시까지 운동장 집합, 물·간식 준비해 주세요">${esc(f.body)}</textarea>
      <div class="k">사진 <span class="muted" style="font-weight:400;font-size:12px">(최대 ${NT_MAX}장 · 선택)</span></div>
      <div style="display:flex;flex-wrap:wrap;gap:8px">${(f.images || []).map((u, i) => `<div style="position:relative;width:86px;height:86px;border-radius:12px;overflow:hidden;background:var(--card2)"><img src="${esc(u)}" alt="첨부 사진" style="width:100%;height:100%;object-fit:cover"><button type="button" data-act="ntImgDel" data-i="${i}" aria-label="사진 빼기" style="position:absolute;top:4px;right:4px;width:28px;height:28px;min-height:0;border-radius:50%;border:0;background:rgba(0,0,0,.7);color:#fff;font-size:14px;line-height:28px;padding:0;margin:0">✕</button></div>`).join('')}
        ${(f.images || []).length < NT_MAX ? `<button type="button" class="sm" data-act="ntImgAdd" ${S.ntUp ? 'disabled' : ''} style="width:86px;height:86px;border-radius:12px;flex:0 0 auto;margin:0;line-height:1.35;font-size:13px">${S.ntUp ? '올리는 중…' : '📷<br>사진 추가'}</button>` : ''}</div>
      <label style="display:flex;align-items:center;gap:10px;margin-top:14px;font-size:15px"><input type="checkbox" id="npin" ${f.pinned ? 'checked' : ''} style="width:22px;height:22px;flex:0 0 auto;margin:0"> 맨 위에 고정 📌</label>
      ${edit ? '' : `<label style="display:flex;align-items:center;gap:10px;margin-top:10px;font-size:15px"><input type="checkbox" id="npush" ${f.push ? 'checked' : ''} style="width:22px;height:22px;flex:0 0 auto;margin:0"> 팀원 휴대폰에 알림 보내기 🔔</label>`}
      <button class="btn" data-act="ntSave">${edit ? '저장' : '공지 올리기'}</button>
    </div>`;
}
ACT.ntCancel = () => { if (S.ntUp) return toast('사진을 올리는 중이에요. 잠시만요'); ntRemoveFiles(S.ntAdded || []); S.ntAdded = []; S.view = null; render(); };
ACT.ntSave = async (el) => {
  if (S.ntUp) return toast('사진을 올리는 중이에요. 잠시만요');
  const title = val('ntitle'), body = (document.getElementById('nbody').value || '').trim(), images = (S.nform.images || []).filter(okImg);
  const pinned = document.getElementById('npin').checked, push = !!(document.getElementById('npush') || {}).checked;
  if (!title) return toast('제목을 적어 주세요');
  el.disabled = true;
  const wasEdit = !!S.view.id;
  try {
    if (S.view.id) await q(sb.from('notices').update({ title, body, pinned, images }).eq('id', S.view.id));
    else {
      const id = (await q(sb.from('notices').insert({ team_id: S.team, author: S.user.id, author_name: S.me.name, title, body, pinned, images }).select('id')))[0].id;
      if (push) sendPush('notice', id);
    }
    ntRemoveFiles((S.nform.orig || []).concat(S.ntAdded || []).filter(u => !images.includes(u))); S.ntAdded = [];
    S.notices = await q(sb.from('notices').select('*').eq('team_id', S.team).order('pinned', { ascending: false }).order('created_at', { ascending: false }).limit(100));
    S.view = null; S.tab = 'notice'; render(); window.scrollTo(0, 0); toast(wasEdit ? '고쳤어요' : push ? '공지를 올리고 알림을 보냈어요' : '공지를 올렸어요');
  } catch { el.disabled = false; }
};
ACT.ntDel = async (el) => {
  if (!confirm('이 공지를 지울까요?')) return;
  const dn = (S.notices || []).find(x => x.id === el.dataset.id);
  await q(sb.from('notices').delete().eq('id', el.dataset.id));
  if (dn) ntRemoveFiles((dn.images || []).filter(okImg));
  S.notices = S.notices.filter(x => x.id !== el.dataset.id); render(); toast('지웠어요');
};
// 알림에서 눌러 들어온 경우
function deepLink() {
  const p = new URLSearchParams(location.search), go = p.get('go'), id = p.get('id'), tid = p.get('t');
  if (!go) return false;
  // 알림이 다른 팀 것이면 그 팀으로 바꿔서 다시 불러옴 (주소는 그대로 두고)
  if (tid && tid !== S.team) {
    const mm = (S.mems || []).find(x => x.team_id === tid && x.status === 'approved');
    if (mm) { ls.set('tl_team', tid); S.team = tid; S.me = mm; S.view = null; loadTeam(); return true; }
  }
  history.replaceState(null, '', '/');
  if (go === 'team') { S.tab = 'team'; S.view = null; }
  else if (go === 'notice') { S.tab = 'notice'; S.view = null; S.ntOpen = id; }
  else if (go === 'match' && S.matches.some(m => m.id === id)) { S.view = { type: 'match', id }; S.vi = 0; S.seek = 0; loadComments(id); }
  else if (go === 'jr') {
    S.tab = F('journal') ? 'jr' : S.tab; S.view = null;
    const j = (S.journals || []).find(x => x.id === id);
    if (j && isStaff()) { S.view = { type: 'journal', id: j.id, mid: j.match_id, from: null }; loadComments(j.match_id); }
  }
  return false;
}
navigator.serviceWorker && navigator.serviceWorker.addEventListener('message', e => {
  if (e.data && e.data.type === 'open' && S.team) { history.replaceState(null, '', e.data.url); loadTeam(); }
});

// ---------- 웰리스 회원 첫 접속 환영 팝업 (팀별 1번) ----------
const INSTA = 'https://www.instagram.com/matchlocker_official/';
const welKey = () => 'tl_wel_' + S.user.id.slice(0, 8) + '_' + S.team;
const welDay = () => new Date().toLocaleDateString('sv-SE'); // 오늘 날짜(휴대폰 시간) — 하루 한 번
function welcomePop() {
  const t = S.teams[S.team];
  if (!t || !/웰리스|WELLNESS/i.test(t.name || '') || ls.get(welKey(), '') === welDay() || document.querySelector('.wov')) return;
  const ov = document.createElement('div');
  ov.className = 'wov';
  ov.innerHTML = `<div class="wpop"><button class="x" data-act="welClose" aria-label="닫기">×</button>
  <div class="hd"><img src="/logo.svg" alt=""><h3>웰리스 FC 가족 여러분,<br><em>매치라커</em>에 오신 걸 환영해요! 🎉</h3>
  <p class="lead">이제 경기 영상 · 일지 · 코치님 피드백을<br>여기서 한 번에 확인하실 수 있어요.<br>시작 전에 딱 3가지만 해 주세요.</p></div>
  <div class="wi"><div class="ic">🔔</div><div class="tx"><b>알림 켜기</b><span>새 경기 영상·공지가 올라오면 휴대폰으로 알려 드려요</span></div><button class="go" id="welPushBtn" data-act="welPush">켜기</button></div>
  <div class="wi"><div class="ic">📲</div><div class="tx"><b>홈 화면에 추가</b><span>앱처럼 아이콘을 눌러 바로 열 수 있어요</span></div><button class="go" id="welInstBtn" data-act="welInst">추가</button></div>
  <div class="wi"><div class="ic">📷</div><div class="tx"><b>인스타그램 팔로우</b><span>@matchlocker_official 에서 매치라커 새 소식을 받아 보세요</span></div><a class="go" href="${INSTA}" target="_blank" rel="noopener">팔로우</a></div>
  <button class="btn" style="margin-top:18px" data-act="welClose">시작하기</button></div>`;
  document.body.appendChild(ov);
  welSync();
}
function welSync() {
  const p = document.getElementById('welPushBtn'), i = document.getElementById('welInstBtn');
  if (p && S.push === 'on') { p.textContent = '켜짐 ✓'; p.classList.add('done'); p.disabled = true; }
  if (i && isStandalone()) { i.textContent = '완료 ✓'; i.classList.add('done'); i.disabled = true; }
}
ACT.welClose = () => { ls.set(welKey(), welDay()); document.querySelectorAll('.wov').forEach(o => o.remove()); };
ACT.welPush = async (el) => {
  let st = S.push;
  if (!st) { const ps = pushSupport(); st = ps !== 'ok' ? ps : Notification.permission === 'denied' ? 'denied' : 'off'; }
  if (st === 'on') return welSync();
  if (st === 'off') { await ACT.pushOn(el); el.disabled = false; return welSync(); }
  if (st === 'ios-install' || st === 'kakao') return installGuide();
  if (st === 'denied') return toast('휴대폰 설정 → 알림에서 매치라커 알림을 허용해 주세요');
  toast('이 브라우저는 알림을 지원하지 않아요. 안드로이드는 Chrome, 아이폰은 Safari에서 열어 주세요');
};
ACT.welInst = async () => { await ACT.install(); welSync(); };
window.addEventListener('appinstalled', () => setTimeout(welSync, 100));

// ---------- 휴대폰 푸시 알림 ----------
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const inKakao = () => /KAKAOTALK/i.test(navigator.userAgent);

// ---------- 홈 화면에 앱 설치 ----------
let BIP = null; // 안드로이드 Chrome이 주는 설치 창
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); BIP = e; });
window.addEventListener('appinstalled', () => { BIP = null; document.querySelectorAll('.inst').forEach(b => b.remove()); toast('홈 화면에 매치라커를 추가했어요'); });
const instBtn = () => isStandalone() ? '' : `<button class="inst" data-act="install">앱 설치</button>`;
ACT.install = async () => {
  if (BIP && !inKakao()) {
    const e = BIP; BIP = null;
    try { await e.prompt(); const r = await e.userChoice; if (r && r.outcome === 'accepted') return; } catch (_) {}
    return;
  }
  installGuide();
};
function installGuide() {
  let title, steps;
  if (inKakao()) {
    title = '카카오톡 안에서는 설치할 수 없어요';
    steps = ['오른쪽 위(또는 아래) <b>⋮</b> 메뉴를 눌러 주세요', '<b>다른 브라우저로 열기</b>를 눌러 주세요', (isIOS() ? 'Safari' : 'Chrome') + '에서 열리면 오른쪽 위 <b>[앱 설치]</b>를 다시 눌러 주세요'];
  } else if (isIOS()) {
    title = '아이폰 홈 화면에 추가하기';
    steps = ['Safari 아래쪽 <b>공유 버튼(□↑)</b>을 눌러 주세요', '아래로 내려서 <b>홈 화면에 추가</b>를 눌러 주세요', '오른쪽 위 <b>추가</b>를 누르면 홈 화면에 매치라커 아이콘이 생겨요'];
  } else if (/Android/i.test(navigator.userAgent)) {
    title = '안드로이드 홈 화면에 추가하기';
    steps = ['Chrome 오른쪽 위 <b>⋮</b> 메뉴를 눌러 주세요', '<b>홈 화면에 추가</b> 또는 <b>앱 설치</b>를 눌러 주세요', '<b>설치</b>(또는 추가)를 누르면 홈 화면에 매치라커 아이콘이 생겨요'];
  } else {
    title = '컴퓨터에서 설치하기';
    steps = ['Chrome 주소창 오른쪽의 <b>설치 아이콘</b>을 눌러 주세요', '휴대폰에서는 이 주소를 열고 <b>[앱 설치]</b>를 누르면 돼요'];
  }
  const ov = document.createElement('div');
  ov.className = 'ov';
  ov.innerHTML = `<div class="sh"><h3 style="margin:0 0 14px;font-size:18px;font-weight:900">${title}</h3><ol class="steps">${steps.map(x => `<li>${x}</li>`).join('')}</ol><p class="muted" style="font-size:13px;margin:12px 0 0">설치하면 앱처럼 바로 열리고, 새 영상·공지 알림도 받을 수 있어요.</p><button class="btn" data-act="instClose">확인</button></div>`;
  ov.addEventListener('click', e => { if (e.target === ov) ov.remove(); });
  document.body.appendChild(ov);
}
ACT.instClose = () => document.querySelectorAll('.ov').forEach(o => o.remove());
// 바로 설치 링크(?install)로 들어오면 설치 창을 바로 띄움
function installSheet() {
  if (isStandalone()) return;
  if (!BIP || inKakao()) return installGuide();
  const ov = document.createElement('div');
  ov.className = 'ov';
  ov.innerHTML = `<div class="sh center"><img src="/logo.svg" alt="" style="width:56px;height:76px"><h3 style="margin:10px 0 6px;font-size:20px;font-weight:900">매치라커 앱 설치</h3><p class="muted" style="margin:0 0 4px">버튼 한 번이면 홈 화면에 매치라커 아이콘이 생겨요.</p><button class="btn" data-act="installNow">지금 설치하기</button><button class="btn ghost" style="border:0;color:var(--mute)" data-act="instClose">나중에</button></div>`;
  ov.addEventListener('click', e => { if (e.target === ov) ov.remove(); });
  document.body.appendChild(ov);
}
ACT.installNow = async () => { ACT.instClose(); await ACT.install(); };
if (/[?&]install\b/.test(location.search)) {
  history.replaceState(null, '', location.pathname);
  let n = 0; const t = setInterval(() => { if (BIP || isIOS() || inKakao() || ++n > 15) { clearInterval(t); installSheet(); } }, 200);
}
function pushSupport() {
  if (inKakao()) return 'kakao';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return isIOS() && !isStandalone() ? 'ios-install' : 'no';
  return 'ok';
}
async function pushRefresh() {
  if (pushSupport() !== 'ok') { S.push = pushSupport(); return; }
  if (Notification.permission === 'denied') { S.push = 'denied'; return; }
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    const prev = S.push;
    S.push = sub ? 'on' : 'off';
    if (sub) savePushSub(sub); // 다른 계정으로 바뀌었을 때도 내 폰으로 다시 등록
    if (prev !== S.push && S.team) render();
  } catch { S.push = 'off'; }
}
function savePushSub(sub) {
  const j = sub.toJSON();
  return q(sb.rpc('save_push_sub', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth }));
}
const b64ToU8 = s => { const p = '='.repeat((4 - s.length % 4) % 4); const r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(r, c => c.charCodeAt(0)); };
async function vapidKey() {
  let k = await q(sb.rpc('vapid_public_key'));
  if (!k) { const { data } = await sb.functions.invoke('send-push', { body: { op: 'init' } }); k = data && data.publicKey; }
  return k;
}
ACT.pushOn = async (el) => {
  el.disabled = true;
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { S.push = perm === 'denied' ? 'denied' : 'off'; render(); return toast('알림이 허용되지 않았어요'); }
    const key = await vapidKey();
    if (!key) throw new Error('key');
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(key) });
    await savePushSub(sub);
    S.push = 'on'; render(); toast('알림을 켰어요 🔔');
  } catch (e) { console.error(e); el.disabled = false; toast('알림을 켜지 못했어요. 잠시 후 다시 해 주세요'); }
};
ACT.pushOff = async () => {
  if (!confirm('이 휴대폰에서 매치라커 알림을 끌까요?')) return;
  try {
    const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription();
    if (sub) { await q(sb.rpc('remove_push_sub', { p_endpoint: sub.endpoint })); await sub.unsubscribe(); }
  } catch { }
  S.push = 'off'; render(); toast('알림을 껐어요');
};
ACT.pushHide = () => { ls.set('tl_push_hide', '1'); render(); };
function pushCard(compact) {
  const st = S.push;
  if (!st) return '';
  if (st === 'on') return compact ? '' : `<div class="card"><div class="row"><div><b>🔔 휴대폰 알림 켜짐</b><div class="muted" style="font-size:13px">새 영상·공지가 올라오면 알려 드려요</div></div><button class="sm" style="flex:0 0 auto" data-act="pushOff">끄기</button></div></div>`;
  if (compact && ls.get('tl_push_hide', '')) return '';
  const hide = compact ? `<button class="sm" style="flex:0 0 auto;border:0;color:var(--mute)" data-act="pushHide">닫기</button>` : '';
  const box = (title, msg, btn) => `<div class="card" style="border:1.5px solid var(--lime)"><div class="row" style="align-items:flex-start"><div style="flex:1"><b>${title}</b><div class="muted" style="font-size:13px;margin-top:3px;line-height:1.55">${msg}</div></div>${hide}</div>${btn || ''}</div>`;
  if (st === 'off') return box('🔔 휴대폰 알림 받기', '새 경기 영상과 팀 공지가 올라오면 휴대폰에 알림이 울려요.', `<button class="btn" data-act="pushOn">알림 켜기</button>`);
  if (st === 'ios-install') return box('🔔 아이폰은 홈 화면에 추가해야 알림이 와요', 'Safari 아래쪽 공유 버튼(□↑) → <b>홈 화면에 추가</b> → 홈 화면의 매치라커 아이콘으로 열고 여기서 [알림 켜기]를 눌러 주세요. (iOS 16.4 이상)');
  if (st === 'kakao') return box('🔔 카카오톡 안에서는 알림을 켤 수 없어요', '오른쪽 위 ⋮ 메뉴 → <b>다른 브라우저로 열기</b>(아이폰은 Safari) → 홈 화면에 추가한 뒤 알림을 켜 주세요.');
  if (st === 'denied') return box('🔕 알림이 막혀 있어요', '휴대폰 <b>설정 → 알림</b>(또는 브라우저 사이트 설정)에서 매치라커 알림을 허용으로 바꾼 뒤 다시 열어 주세요.');
  return compact ? '' : box('🔕 이 브라우저는 알림을 지원하지 않아요', '안드로이드는 Chrome, 아이폰은 Safari에서 홈 화면에 추가해 주세요.');
}
async function sendPush(kind, id) {
  try {
    const { data, error } = await sb.functions.invoke('send-push', { body: { kind, id } });
    if (error) console.warn('push', error); else console.log('push', data);
  } catch (e) { console.warn('push', e); }
}

// ---------- 경기 영상 목록 ----------
function jrState(matchId) {
  const pid = myPlayerId();
  if (!pid) return '';
  const j = S.journals.find(x => x.match_id === matchId && x.player_id === pid);
  if (!j) return `<span class="tag warn">일지 쓰기</span>`;
  return j.coach_ok ? `<span class="tag ok">코치 확인 ✓</span>` : `<span class="tag">일지 작성함</span>`;
}
function matchCard(m) {
  const th = thumbOf(m);
  const n = (m.videos || []).length;
  const sc = m.kind === 'match' && m.our_score != null && m.their_score != null ? `<div class="score">${m.our_score}:${m.their_score}</div>` : '';
  return `<button class="mcard" data-act="openMatch" data-id="${m.id}">
    <div class="thumb" style="${th ? `background-image:url('${th}')` : 'background:linear-gradient(135deg,#18233D,#0B1220)'}">
      <span class="play">${PLAY}</span>${n ? `<span class="cnt">영상 ${n}개</span>` : '<span class="cnt">영상 없음</span>'}
      <span class="kind"><span class="tag ${m.kind === 'match' ? 'lime' : ''}">${m.kind === 'match' ? '경기' : '훈련'}</span> ${divTag(m.division)}</span></div>
    <div class="minfo"><div style="flex:1;min-width:0"><div class="d">${fmtDay(m.day)}</div>
      <div class="o">${m.kind === 'match' ? 'vs ' + esc(m.opponent || '상대팀') : esc(m.opponent || '훈련 영상')}</div></div>
      ${sc}${F('journal') ? jrState(m.id) : ''}</div></button>`;
}
// 달력
const ym = d => d.slice(0, 7);
const ymShift = (m, k) => { let [y, mo] = m.split('-').map(Number); mo += k; while (mo > 12) { mo -= 12; y++; } while (mo < 1) { mo += 12; y--; } return `${y}-${String(mo).padStart(2, '0')}`; };
function calendar(list) {
  const mon = S.calMonth || (S.calMonth = ym(list[0] ? list[0].day : today()));
  const [y, mo] = mon.split('-').map(Number);
  const first = new Date(y, mo - 1, 1).getDay(), days = new Date(y, mo, 0).getDate();
  const cnt = {}; list.forEach(m => { if (ym(m.day) === mon) cnt[m.day] = (cnt[m.day] || 0) + 1; });
  const sel = S.calDay && ym(S.calDay) === mon ? S.calDay : null;
  let cells = '';
  for (let i = 0; i < first; i++) cells += '<div></div>';
  for (let d = 1; d <= days; d++) {
    const key = `${mon}-${String(d).padStart(2, '0')}`, n = cnt[key] || 0, wd = (first + d - 1) % 7;
    const isT = key === today(), isS = key === sel;
    cells += `<button data-act="calDay" data-v="${key}" style="aspect-ratio:1;border-radius:12px;border:${isS ? '2px solid var(--lime)' : isT ? '1.5px solid var(--mute)' : '1px solid transparent'};background:${n ? 'var(--card2)' : 'transparent'};color:${wd === 0 ? '#FF8A8A' : wd === 6 ? '#8AB4FF' : 'var(--ink)'};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;cursor:pointer;padding:0">
      <span style="font-size:14px;font-weight:${n ? 900 : 400}">${d}</span>${n ? `<span style="min-width:18px;height:18px;border-radius:9px;background:var(--lime);color:var(--on);font-size:11px;font-weight:900;line-height:18px;padding:0 4px">${n}</span>` : '<span style="height:18px"></span>'}</button>`;
  }
  const monTotal = Object.values(cnt).reduce((a, b) => a + b, 0);
  const dayList = sel ? list.filter(m => m.day === sel) : list.filter(m => ym(m.day) === mon);
  return `<div class="card" style="padding:14px 10px">
      <div class="row" style="margin:0 4px 10px"><button class="sm" style="flex:0 0 auto" data-act="calMove" data-v="-1" aria-label="지난달">◀</button>
        <b style="text-align:center;font-size:18px">${y === new Date().getFullYear() ? '' : y + '년 '}${mo}월 <span class="muted" style="font-size:13px;font-weight:400">영상 ${monTotal}</span></b>
        <button class="sm" style="flex:0 0 auto" data-act="calMove" data-v="1" aria-label="다음달">▶</button></div>
      <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px;text-align:center;font-size:12px;color:var(--mute);margin-bottom:4px">${WD.map(w => `<div>${w}</div>`).join('')}</div>
      <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px">${cells}</div></div>
    <div class="row" style="margin:4px 0 10px"><b>${sel ? fmtDay(sel) : `${mo}월 전체`}</b>${sel ? `<button class="sm" style="flex:0 0 auto" data-act="calDay" data-v="">${mo}월 전체 보기</button>` : ''}</div>
    ${dayList.map(matchCard).join('') || `<p class="muted center" style="margin:20px 0">${sel ? '이 날은 영상이 없어요' : '이 달은 영상이 없어요'}</p>`}`;
}
function viewMatches() {
  const dv = S.divFilter || 'all';
  const list = S.matches.filter(m => (S.filter === 'all' || m.kind === S.filter) && seeMatch(m) && (dv === 'all' || !m.division || m.division === dv));
  const mode = S.mView || ls.get('tl_mview', 'cal');
  const body = !S.matches.length ? `<div class="card center" style="padding:36px 16px"><div style="font-size:40px">🎬</div><h3 style="margin-top:8px">아직 올린 영상이 없어요</h3>
      <p class="muted">${isStaff() ? '[＋ 영상 올리기]로 유튜브·Veo 등 영상 주소를 붙여 넣으면 돼요.' : '코치님이 영상을 올리면 여기에 보여요.'}</p></div>`
    : mode === 'cal' ? calendar(list) : (list.map(matchCard).join('') || '<p class="muted center" style="margin:20px 0">조건에 맞는 영상이 없어요</p>');
  return `<div class="row" style="margin-bottom:12px"><h2 style="margin:0">경기 영상</h2>
      ${isStaff() ? `<button class="sm lime" style="flex:0 0 auto" data-act="newMatch">＋ 영상 올리기</button>` : ''}</div>
    <div class="chips" style="margin-bottom:10px">${[['cal', '📅 달력'], ['list', '☰ 목록']].map(([k, n]) => `<button class="chip ${mode === k ? 'on' : ''}" data-act="mView" data-v="${k}">${n}</button>`).join('')}</div>
    ${isStaff() && DIVS().length ? `<div class="chips" style="margin-bottom:8px">${[['all', '모든 반']].concat(DIVS().map(d => [d, d])).map(([k, n]) => `<button class="chip ${dv === k ? 'on' : ''}" data-act="divFilter" data-v="${esc(k)}">${esc(n)}</button>`).join('')}</div>` : ''}
    ${!isStaff() && myDiv() ? `<p class="muted" style="margin:-4px 0 10px">${esc(myDiv())} 영상만 보여요</p>` : ''}
    <div class="chips" style="margin-bottom:14px">${[['all', '전체'], ['match', '경기'], ['train', '훈련']].map(([k, n]) => `<button class="chip ${S.filter === k ? 'on' : ''}" data-act="filter" data-v="${k}">${n}</button>`).join('')}</div>
    ${body}`;
}
ACT.mView = (el) => { S.mView = el.dataset.v; ls.set('tl_mview', S.mView); render(); };
ACT.calMove = (el) => { S.calMonth = ymShift(S.calMonth || ym(today()), +el.dataset.v); S.calDay = null; render(); };
ACT.calDay = (el) => { S.calDay = el.dataset.v === S.calDay ? null : (el.dataset.v || null); render(); };
ACT.filter = (el) => { S.filter = el.dataset.v; render(); };
ACT.jrDiv = (el) => { S.jrDiv = el.dataset.v; render(); };
ACT.divFilter = (el) => { S.divFilter = el.dataset.v; render(); };
ACT.openMatch = (el) => { S.view = { type: 'match', id: el.dataset.id }; S.vi = 0; S.seek = 0; render(); window.scrollTo(0, 0); loadComments(el.dataset.id); };
ACT.back = () => { const v = S.view; S.view = v && v.from ? v.from : null; render(); window.scrollTo(0, 0); };

// ---------- 영상 본 사람 (기록은 각자, 보는 건 운영자만) ----------
const vlogged = new Set();
function vlog(mid, vi) {
  const m = (S.matches || []).find(x => x.id === mid);
  if (!m || !S.user || S.platform || !S.team || m.team_id !== S.team) return;
  const k = mid + ':' + vi; if (vlogged.has(k)) return; vlogged.add(k);
  sb.from('match_views').insert({ team_id: m.team_id, match_id: mid, user_id: S.user.id, vi: vi || 0 }).then(() => {}, () => {});
}
document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('a[data-vlog]'); if (a) vlog(a.dataset.vlog, +a.dataset.vi || 0); }, true);
async function loadViews(mid) {
  if (!S.platform) return null;
  try { return await q(sb.from('match_views').select('*').eq('match_id', mid).order('created_at', { ascending: false })); } catch { return null; }
}
function viewsCard(rows, members, m, journals) {
  if (!S.platform) return '';
  if (!rows) return `<div class="card"><h3>👁 영상 본 사람 <span class="muted" style="font-weight:400;font-size:12px">대표님만 보여요</span></h3><p class="muted" style="margin:0">불러오는 중…</p></div>`;
  const all = members || [];
  const divOf = x => x.division || ((all.find(p => p.id === x.player_id) || {}).division) || null;
  const ok = all.filter(x => x.status === 'approved' && x.user_id && (!m || !m.division || !divOf(x) || divOf(x) === m.division));
  const ja = new Set((journals || []).filter(j => !m || j.match_id === m.id).map(j => j.author).filter(Boolean));
  const by = {};
  rows.forEach(r => { const o = by[r.user_id] || (by[r.user_id] = { n: 0, last: r.created_at }); o.n++; if (r.created_at > o.last) o.last = r.created_at; });
  const label = u => { const ms = ok.filter(x => x.user_id === u); const x = ms.find(y => y.role === 'player') || ms[0]; return x ? esc(x.name) : '<span class="muted">다른 반 · 나간 사람</span>'; };
  const okU = new Set(ok.map(x => x.user_id));
  const seen = Object.keys(by).sort((a, b) => by[b].last.localeCompare(by[a].last)).concat([...ja].filter(u => !by[u] && okU.has(u)));
  const notYet = ok.filter(x => x.role !== 'admin' && x.role !== 'coach' && !by[x.user_id] && !ja.has(x.user_id));
  const nyNames = [...new Set(notYet.map(x => x.user_id))].map(label);
  return `<div class="card"><h3>👁 영상 본 사람 <span class="muted" style="font-weight:400">${seen.length}명</span> <span class="muted" style="font-weight:400;font-size:12px">· 대표님만 보여요</span></h3>
    <div class="list">${seen.map(u => `<div class="it"><div style="flex:1">${label(u)}</div>${by[u] ? `<span class="muted" style="font-size:12px">${by[u].n}번 · ${fmtDT(by[u].last)}</span>` : ''}${ja.has(u) ? ' <span class="tag ok" style="font-size:11px">일지 작성</span>' : ''}</div>`).join('') || '<p class="muted" style="margin:0">아직 영상을 연 사람이 없어요.</p>'}</div>
    ${nyNames.length ? `<div class="k" style="margin-top:12px">아직 안 본 사람 ${nyNames.length}명${m && m.division ? ` · ${esc(m.division)}` : ''}</div><div style="line-height:1.8">${nyNames.join(', ')}</div>` : ''}
    <p class="muted" style="margin:10px 0 0;font-size:12px">'영상 보기'를 누른 기록이에요. 끝까지 봤는지는 알 수 없어요.<br>12월 19일부터 기록해요. 그 전에 봤어도 일지를 쓴 사람은 본 사람에 넣었어요.</p></div>`;
}

// ---------- 경기 상세 ----------
async function loadComments(mid) {
  const c = await q(sb.from('comments').select('*').eq('match_id', mid).order('created_at'));
  if (!S.view || S.view.id !== mid && S.view.mid !== mid) return;
  S.comments = c; S.cmid = mid;
  if (S.platform) S.vws = { mid, rows: await loadViews(mid) };
  render();
}
function playerBox(m) {
  const vs = m.videos || [];
  if (!vs.length) return `<div class="player"><div class="ext"><div style="font-size:34px">🎬</div><div class="muted">아직 영상 주소가 없어요</div></div></div>`;
  const v = vs[Math.min(S.vi, vs.length - 1)];
  const id = ytId(v.url);
  const tabs = vs.length > 1 ? `<div class="vtabs">${vs.map((x, i) => `<button class="chip ${i === S.vi ? 'on' : ''}" data-act="vtab" data-v="${i}">${esc(x.label || '영상 ' + (i + 1))}</button>`).join('')}</div>` : '';
  const box = id
    ? `<div class="player"><iframe src="https://www.youtube-nocookie.com/embed/${id}?rel=0&playsinline=1${S.seek ? `&start=${S.seek}&autoplay=1` : ''}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen title="경기 영상"></iframe></div>`
    : `<div class="player"><div class="ext"><div style="font-size:34px">▶</div><div style="font-weight:700">${esc(siteName(v.url))} 영상</div><div class="muted" style="font-size:13px">버튼을 누르면 ${esc(siteName(v.url))} 화면에서 바로 재생돼요</div>
        <a class="sm lime" style="text-decoration:none" href="${esc(v.url)}" target="_blank" rel="noopener noreferrer" data-vlog="${m.id}" data-vi="${Math.min(S.vi, vs.length - 1)}">▶ 영상 보기</a></div></div>`;
  if (id) vlog(m.id, Math.min(S.vi, vs.length - 1));
  return tabs + box;
}
ACT.vtab = (el) => { S.vi = +el.dataset.v; S.seek = 0; render(); };
ACT.seek = (el) => {
  S.seek = +el.dataset.t;
  const m = S.matches.find(x => x.id === (S.view && (S.view.mid || S.view.id))) || {};
  const vs = m.videos || [];
  if (vs.length && !ytId((vs[S.vi] || {}).url)) { const i = vs.findIndex(v => ytId(v.url)); if (i >= 0) S.vi = i; }
  if (S.view && S.view.type === 'journal') S.view = { type: 'match', id: m.id };
  render(); window.scrollTo(0, 0);
};
function viewMatch() {
  const m = S.matches.find(x => x.id === S.view.id);
  if (!m) { S.view = null; return viewMatches(); }
  const sc = m.kind === 'match' && m.our_score != null && m.their_score != null ? `<span class="score" style="font-size:28px">${m.our_score} : ${m.their_score}</span>` : '';
  const cm = S.cmid === m.id ? (S.comments || []) : [];
  const vc = cm.filter(c => !c.journal_id);
  const vComments = F('comments') ? `<div class="card"><h3>영상 코멘트 <span class="muted" style="font-weight:400">${vc.length}</span></h3>
      ${vc.map(c => cmtHtml(c)).join('') || '<p class="muted" style="margin:0">영상을 보고 의견을 남겨 보세요.</p>'}
      <div class="row" style="margin-top:12px"><input type="text" id="cbody" maxlength="1000" placeholder="코멘트 남기기"></div>
      <button class="btn" data-act="addCmt" data-m="${m.id}">남기기</button></div>` : '';
  return `<button class="back" data-act="back">← 목록</button>
    ${playerBox(m)}
    <div class="row" style="margin:14px 0 6px;align-items:flex-start"><div style="flex:1"><div class="muted">${fmtDay(m.day)} · ${m.kind === 'match' ? '경기' : '훈련'} ${divTag(m.division)}</div>
      <h2 style="margin:2px 0 0">${m.kind === 'match' ? 'vs ' + esc(m.opponent || '상대팀') : esc(m.opponent || '훈련 영상')}</h2></div>${sc}</div>
    ${m.memo ? `<div class="card" style="white-space:pre-wrap;line-height:1.6">${esc(m.memo)}</div>` : ''}
    ${isStaff() ? `<div class="row" style="margin-bottom:12px"><button class="sm" data-act="editMatch" data-id="${m.id}">✎ 수정</button><button class="sm red" data-act="delMatch" data-id="${m.id}">삭제</button></div>` : ''}
    ${F('journal') ? journalBlock(m, cm) : ''}
    ${vComments}
    ${S.platform ? viewsCard(S.vws && S.vws.mid === m.id ? S.vws.rows : null, S.members, m, S.journals) : ''}`;
}
function cmtHtml(c) {
  const mine = c.author === S.user.id;
  return `<div class="cmt">${false ? `<button class="tm" data-act="seek" data-t="${c.t_sec}">${mmss(c.t_sec)}</button>` : ''}<b>${esc(c.author_name)}</b> <span class="muted" style="font-size:12px">${fmtDT(c.created_at)}</span>
    ${mine || isStaff() ? `<button class="sm" style="float:right;padding:2px 8px;font-size:12px;border:0;color:var(--mute)" data-act="delCmt" data-id="${c.id}">지우기</button>` : ''}
    <div style="white-space:pre-wrap;margin-top:3px">${esc(c.body)}</div></div>`;
}
const parseTime = s => { if (!s) return null; const m = s.match(/^(\d{1,3})(?::(\d{1,2}))?$/); if (!m) return undefined; const sec = m[2] != null ? (+m[1]) * 60 + (+m[2]) : (+m[1]) * 60; return sec <= 36000 ? sec : undefined; };
ACT.addCmt = async (el) => {
  const body = val('cbody'); const t = null;
  if (!body) return toast('코멘트를 적어 주세요');
  el.disabled = true;
  try {
    await q(sb.from('comments').insert({ team_id: S.team, match_id: el.dataset.m, author: S.user.id, author_name: S.me.name, body, t_sec: t }));
    await loadComments(el.dataset.m);
  } finally { el.disabled = false; }
};
ACT.delCmt = async (el) => {
  if (!confirm('코멘트를 지울까요?')) return;
  await q(sb.from('comments').delete().eq('id', el.dataset.id));
  await loadComments(S.cmid);
};

// ---------- 일지 ----------
const JQ = [['good', '오늘 잘한 점', '예) 첫 터치를 앞으로 가져갔다'], ['bad', '아쉬운 점', '예) 수비 전환이 늦었다'], ['next', '다음 목표', '예) 고개 들고 주변 보기']];
function journalBlock(m, cm) {
  if (isStaff()) {
    const players = S.members.filter(x => x.role === 'player' && x.status === 'approved' && (!m.division || !x.division || x.division === m.division));
    const rows = players.map(p => {
      const j = S.journals.find(x => x.match_id === m.id && x.player_id === p.id);
      return `<div class="it" ${j ? `data-act="openJr" data-id="${j.id}" style="cursor:pointer"` : ''}><span class="no">${p.number ?? ''}</span><div style="flex:1">${esc(p.name)}</div>
        ${!j ? '<span class="tag">미작성</span>' : j.coach_ok ? '<span class="tag ok">확인 ✓</span>' : '<span class="tag warn">확인하기 ›</span>'}</div>`;
    }).join('');
    const done = S.journals.filter(x => x.match_id === m.id).length;
    return `<div class="card"><h3>선수 일지 <span class="muted" style="font-weight:400">${done}/${players.length} 작성</span></h3>
      <div class="list">${rows || '<p class="muted" style="margin:0">아직 선수가 없어요. [팀] 탭에서 초대 코드를 보내 주세요.</p>'}</div></div>`;
  }
  const pid = myPlayerId();
  if (!pid) return S.me.role === 'parent' ? `<div class="card"><h3>자녀 일지</h3><p class="muted" style="margin:0">아직 자녀가 연결되지 않았어요. 코치님께 연결을 부탁해 주세요.</p></div>` : '';
  const j = S.journals.find(x => x.match_id === m.id && x.player_id === pid);
  const b = (j && j.body) || {};
  const editing = !j || S.jEdit === m.id;
  const who = S.me.role === 'parent' ? `${esc(memberById(pid)?.name || '자녀')} 일지` : '나의 일지';
  const jc = j ? cm.filter(c => c.journal_id === j.id) : [];
  if (editing) {
    const rate = S.jRate ?? b.rate ?? 0;
    return `<div class="card"><h3>${who} ✎</h3>
      ${JQ.map(([k, n, ph]) => `<div class="k">${n}</div><textarea id="j_${k}" maxlength="500" placeholder="${ph}">${esc(b[k] || '')}</textarea>`).join('')}
      <div class="k">오늘 나의 점수</div><div class="stars">${[1, 2, 3, 4, 5].map(i => `<button class="${rate === i ? 'on' : ''}" data-act="jRate" data-v="${i}">${i}</button>`).join('')}</div>
      <button class="btn" data-act="saveJr" data-m="${m.id}">${j ? '고친 내용 저장' : '일지 저장'}</button>
      ${j ? `<button class="btn ghost" data-act="cancelJr">취소</button>` : ''}
      ${j && j.coach_ok ? '<p class="muted center" style="margin:10px 0 0">고쳐서 저장하면 코치님이 다시 확인해요.</p>' : ''}</div>`;
  }
  return `<div class="card"><div class="row"><h3 style="margin:0">${who}</h3>${j.coach_ok ? '<span class="tag ok" style="flex:0 0 auto">코치 확인 ✓</span>' : '<span class="tag warn" style="flex:0 0 auto">확인 기다리는 중</span>'}</div>
    ${JQ.map(([k, n]) => b[k] ? `<div class="k">${n}</div><div style="white-space:pre-wrap;line-height:1.6">${esc(b[k])}</div>` : '').join('')}
    ${b.rate ? `<div class="k">오늘 나의 점수</div><div class="score" style="font-size:18px">${'★'.repeat(b.rate)}${'☆'.repeat(5 - b.rate)}</div>` : ''}
    ${jc.map(c => cmtHtml(c)).join('')}
    <div class="row" style="margin-top:12px"><input type="text" id="jcbody" maxlength="1000" placeholder="코치님께 답글"><button class="sm lime" style="flex:0 0 auto" data-act="addJrCmt" data-j="${j.id}" data-m="${m.id}">보내기</button></div>
    <button class="btn ghost" data-act="editJr" data-m="${m.id}">일지 고치기</button></div>`;
}
ACT.jRate = (el) => {
  const keep = {}; JQ.forEach(([k]) => keep[k] = val('j_' + k));
  S.jRate = +el.dataset.v; render();
  JQ.forEach(([k]) => { const t = document.getElementById('j_' + k); if (t) t.value = keep[k]; });
};
ACT.editJr = (el) => { S.jEdit = el.dataset.m; S.jRate = undefined; render(); };
ACT.cancelJr = () => { S.jEdit = null; S.jRate = undefined; render(); };
ACT.saveJr = async (el) => {
  const pid = myPlayerId(); const mid = el.dataset.m;
  const old = S.journals.find(x => x.match_id === mid && x.player_id === pid);
  const body = {}; JQ.forEach(([k]) => body[k] = val('j_' + k));
  body.rate = S.jRate ?? (old && old.body && old.body.rate) ?? null;
  if (!body.good && !body.bad && !body.next) return toast('한 칸 이상 적어 주세요');
  el.disabled = true;
  try {
    if (old) await q(sb.from('journals').update({ body }).eq('id', old.id));
    else {
      const ins = await q(sb.from('journals').insert({ team_id: S.team, match_id: mid, player_id: pid, author: S.user.id, body }).select('id'));
      const nid = ins && ins[0] && ins[0].id;
      if (nid) sendPush('journal', nid); // 감독·코치에게 새 일지 알림 (처음 쓸 때 한 번)
    }
    S.jEdit = null; S.jRate = undefined;
    S.journals = await q(sb.from('journals').select('*').eq('team_id', S.team));
    render(); toast('일지를 저장했어요');
  } catch { el.disabled = false; }
};
ACT.addJrCmt = async (el) => {
  const id = el.dataset.j === 'staff' ? null : el.dataset.j;
  const body = val('jcbody'); if (!body) return toast('내용을 적어 주세요');
  el.disabled = true;
  try {
    await q(sb.from('comments').insert({ team_id: S.team, match_id: el.dataset.m, journal_id: id, author: S.user.id, author_name: S.me.name, body }));
    await loadComments(el.dataset.m);
  } finally { el.disabled = false; }
};
// 코치: 일지 하나 보기
ACT.openJr = (el) => {
  const j = S.journals.find(x => x.id === el.dataset.id); if (!j) return;
  S.view = { type: 'journal', id: j.id, mid: j.match_id, from: S.view && S.view.type === 'match' ? S.view : null };
  render(); window.scrollTo(0, 0); loadComments(j.match_id);
};
function viewJournalStaff() {
  const j = S.journals.find(x => x.id === S.view.id);
  if (!j) { S.view = null; return viewMatches(); }
  const m = S.matches.find(x => x.id === j.match_id) || {};
  const p = memberById(j.player_id) || {};
  const b = j.body || {};
  const jc = (S.cmid === j.match_id ? S.comments || [] : []).filter(c => c.journal_id === j.id);
  return `<button class="back" data-act="back">← 뒤로</button>
    <div class="muted">${m.day ? fmtDay(m.day) : ''} · ${m.kind === 'match' ? 'vs ' + esc(m.opponent || '상대팀') : esc(m.opponent || '훈련')}</div>
    <h2 style="margin:2px 0 12px">${p.number != null ? `<span class="no" style="display:inline-block">${p.number}</span> ` : ''}${esc(p.name || '선수')} 일지</h2>
    <div class="card">
      ${JQ.map(([k, n]) => `<div class="k" ${k === 'good' ? 'style="margin-top:0"' : ''}>${n}</div><div style="white-space:pre-wrap;line-height:1.6">${esc(b[k] || '—')}</div>`).join('')}
      ${b.rate ? `<div class="k">스스로 준 점수</div><div class="score" style="font-size:18px">${'★'.repeat(b.rate)}${'☆'.repeat(5 - b.rate)}</div>` : ''}
      <p class="muted" style="margin:12px 0 0;font-size:12px">작성 ${fmtDT(j.updated_at || j.created_at)}</p>
    </div>
    <div class="card"><h3>코멘트</h3>
      ${jc.map(c => cmtHtml(c)).join('') || '<p class="muted" style="margin:0">칭찬이나 조언을 남겨 주세요. 선수와 보호자에게 보여요.</p>'}
      <textarea id="jcbody" maxlength="1000" placeholder="예) 첫 터치 좋았어! 다음엔 고개 들고 패스해 보자" style="margin-top:10px"></textarea>
      <button class="btn ghost" data-act="addJrCmt" data-j="${j.id}" data-m="${j.match_id}">코멘트 남기기</button>
      ${j.coach_ok ? `<button class="btn ghost" data-act="jrOk" data-v="0" data-id="${j.id}">확인 취소</button>` : `<button class="btn" data-act="jrOk" data-v="1" data-id="${j.id}">✓ 확인 완료</button>`}
    </div>`;
}
ACT.jrOk = async (el) => {
  const ok = el.dataset.v === '1';
  const body = document.getElementById('jcbody') ? val('jcbody') : '';
  el.disabled = true;
  try {
    const j = S.journals.find(x => x.id === el.dataset.id);
    if (ok && body) await q(sb.from('comments').insert({ team_id: S.team, match_id: j.match_id, journal_id: j.id, author: S.user.id, author_name: S.me.name, body }));
    await q(sb.rpc('set_journal_ok', { p_journal: el.dataset.id, p_ok: ok }));
    S.journals = await q(sb.from('journals').select('*').eq('team_id', S.team));
    toast(ok ? '확인했어요' : '확인을 취소했어요');
    if (ok) {
      // 다음 확인할 일지로
      const nx = S.journals.find(x => !x.coach_ok && x.match_id === j.match_id) || S.journals.find(x => !x.coach_ok);
      if (nx) { S.view = Object.assign({}, S.view, { id: nx.id, mid: nx.match_id }); await loadComments(nx.match_id); return; }
      S.view = S.view.from || null;
    }
    await loadComments(j.match_id); render();
  } catch { el.disabled = false; }
};

// 일지 탭
function viewJournals() {
  if (isStaff()) {
    // 학년(반)별로 나눠 보기: 팀에 반이 2개 이상일 때만
    const dl = DIVS(), jd = j => memberById(j.player_id)?.division || (S.matches.find(x => x.id === j.match_id) || {}).division || '';
    if (S.jrDiv && S.jrDiv !== 'all' && !dl.includes(S.jrDiv)) S.jrDiv = 'all';
    const sel = dl.length > 1 ? S.jrDiv || 'all' : 'all', inD = j => sel === 'all' || jd(j) === sel;
    const nWait = d => S.journals.filter(j => !j.coach_ok && (d === 'all' || jd(j) === d)).length;
    const chips = dl.length > 1 ? `<div class="chips" style="margin-bottom:14px">${['all', ...dl].map(d => `<button class="chip ${sel === d ? 'on' : ''}" data-act="jrDiv" data-v="${esc(d)}">${d === 'all' ? '전체' : esc(d)}${nWait(d) ? ` <span style="opacity:.75">${nWait(d)}</span>` : ''}</button>`).join('')}</div>` : '';
    const wait = S.journals.filter(j => !j.coach_ok && inD(j)).sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));
    const done = S.journals.filter(j => j.coach_ok && inD(j)).sort((a, b) => (b.coach_ok_at || '').localeCompare(a.coach_ok_at || '')).slice(0, 30);
    const row = j => { const m = S.matches.find(x => x.id === j.match_id) || {}; const p = memberById(j.player_id) || {};
      return `<div class="it" data-act="openJr" data-id="${j.id}" style="cursor:pointer"><span class="no">${p.number ?? ''}</span><div style="flex:1;min-width:0"><b>${esc(p.name || '선수')}</b> ${sel === 'all' && dl.length > 1 ? divTag(jd(j)) : ''}
        <div class="muted">${m.day ? fmtDay(m.day) : ''} · ${m.kind === 'match' ? 'vs ' + esc(m.opponent || '') : esc(m.opponent || '훈련')}</div></div>${j.coach_ok ? '<span class="tag ok">✓</span>' : '<span class="tag warn">확인 ›</span>'}</div>`; };
    return `<h2>일지 확인</h2>${chips}
      <div class="card"><h3>확인 기다리는 일지 <span class="muted" style="font-weight:400">${wait.length}</span></h3><div class="list">${wait.map(row).join('') || '<p class="muted" style="margin:0">모두 확인했어요 👍</p>'}</div></div>
      ${done.length ? `<div class="card"><h3>최근 확인한 일지</h3><div class="list">${done.map(row).join('')}</div></div>` : ''}`;
  }
  const pid = myPlayerId();
  if (!pid) return `<h2>일지</h2><div class="card"><p class="muted" style="margin:0">${S.me.role === 'parent' ? '아직 자녀가 연결되지 않았어요. 코치님께 연결을 부탁해 주세요.' : '일지는 선수와 보호자가 써요.'}</p></div>`;
  const rows = S.matches.filter(seeMatch).map(m => {
    const j = S.journals.find(x => x.match_id === m.id && x.player_id === pid);
    return `<div class="it" data-act="openMatch" data-id="${m.id}" style="cursor:pointer"><div style="flex:1;min-width:0"><b>${m.kind === 'match' ? 'vs ' + esc(m.opponent || '상대팀') : esc(m.opponent || '훈련')}</b><div class="muted">${fmtDay(m.day)}</div></div>
      ${!j ? '<span class="tag warn">쓰기 ›</span>' : j.coach_ok ? '<span class="tag ok">코치 확인 ✓</span>' : '<span class="tag">작성함</span>'}</div>`;
  }).join('');
  const n = S.journals.filter(j => j.player_id === pid).length;
  return `<h2>${S.me.role === 'parent' ? esc(memberById(pid)?.name || '자녀') + ' 일지' : '나의 일지'}</h2>
    <div class="card"><div class="row"><div><div class="muted">작성한 일지</div><div class="score">${n}</div></div><div><div class="muted">코치 확인</div><div class="score">${S.journals.filter(j => j.player_id === pid && j.coach_ok).length}</div></div></div></div>
    <div class="card"><div class="list">${rows || '<p class="muted" style="margin:0">아직 경기 영상이 없어요.</p>'}</div></div>`;
}

// ---------- 영상 올리기 / 수정 ----------
ACT.newMatch = () => { S.view = { type: 'mform', id: null }; S.form = { kind: 'match', div: S.divFilter && S.divFilter !== 'all' ? S.divFilter : (DIVS().length === 1 ? DIVS()[0] : null), videos: [{ url: '', label: '' }] }; S.formInit = {}; render(); window.scrollTo(0, 0); };
ACT.editMatch = (el) => {
  const m = S.matches.find(x => x.id === el.dataset.id);
  S.view = { type: 'mform', id: m.id, from: S.view };
  S.form = { kind: m.kind, div: m.division || null, videos: (m.videos || []).length ? m.videos.map(v => ({ url: v.url, label: v.label || '' })) : [{ url: '', label: '' }] };
  S.formInit = m; render(); window.scrollTo(0, 0);
};
function viewMatchForm() {
  const m = S.formInit || {};
  const f = S.form;
  return `<button class="back" data-act="back">← 취소</button><h2>${S.view.id ? '영상 수정' : '영상 올리기'}</h2>
    <div class="card">
      <div class="chips">${[['match', '경기'], ['train', '훈련']].map(([k, n]) => `<button class="chip ${f.kind === k ? 'on' : ''}" data-act="fKind" data-v="${k}">${n}</button>`).join('')}</div>
      ${DIVS().length ? `<div class="k">연령반</div><div class="chips">${[[null, '전체 반']].concat(DIVS().map(d => [d, d])).map(([k, n]) => `<button class="chip ${(f.div || null) === k ? 'on' : ''}" data-act="fDiv" data-v="${esc(k || '')}">${esc(n)}</button>`).join('')}</div>` : ''}
      <div class="k">날짜</div><input type="date" id="fday" value="${esc(m.day || today())}">
      <div class="k">${f.kind === 'match' ? '상대팀' : '제목'}</div><input type="text" id="fopp" maxlength="40" value="${esc(m.opponent || '')}" placeholder="${f.kind === 'match' ? '예) 청라 FC' : '예) 패스 훈련'}">
      ${f.kind === 'match' ? `<div class="k">점수 (우리 : 상대, 모르면 비워 두기)</div><div class="row"><input type="number" id="fus" min="0" max="99" inputmode="numeric" value="${m.our_score ?? ''}" style="text-align:center"><b style="flex:0 0 auto">:</b><input type="number" id="fthem" min="0" max="99" inputmode="numeric" value="${m.their_score ?? ''}" style="text-align:center"></div>` : ''}
    </div>
    <div class="card"><h3>영상 주소</h3><p class="muted" style="margin:-4px 0 6px">유튜브(일부 공개 추천)·Veo·드라이브 등 주소를 붙여 넣어 주세요. 전반/후반처럼 여러 개도 돼요.</p>
      ${f.videos.map((v, i) => `<div style="border-top:${i ? '1px solid var(--line)' : '0'};padding-top:${i ? '12px' : '0'};margin-top:${i ? '12px' : '0'}">
        <div class="row"><input type="text" id="vl${i}" maxlength="20" value="${esc(v.label)}" placeholder="${['전반', '후반'][i] || '영상 ' + (i + 1)}" style="flex:0 0 110px">
        ${f.videos.length > 1 ? `<button class="sm red" style="flex:0 0 auto" data-act="fDelV" data-v="${i}">빼기</button>` : ''}</div>
        <input type="url" id="vu${i}" value="${esc(v.url)}" placeholder="https://youtu.be/..." style="margin-top:8px" inputmode="url"></div>`).join('')}
      ${f.videos.length < 8 ? `<button class="btn ghost" data-act="fAddV">＋ 영상 하나 더</button>` : ''}
    </div>
    <div class="card"><h3>메모 (선택)</h3><textarea id="fmemo" maxlength="1000" placeholder="예) 오늘 포인트: 빌드업 때 측면 활용">${esc(m.memo || '')}</textarea></div>
    <button class="btn" data-act="saveMatch">${S.view.id ? '저장' : '올리기'}</button>`;
}
function keepForm() {
  S.form.videos = S.form.videos.map((v, i) => ({ url: pickUrl(val('vu' + i)), label: val('vl' + i) }));
  const n = id => val(id) === '' ? null : +val(id);
  S.formInit = Object.assign({}, S.formInit || {}, { day: val('fday'), opponent: val('fopp'), memo: val('fmemo'),
    our_score: document.getElementById('fus') ? n('fus') : (S.formInit || {}).our_score, their_score: document.getElementById('fthem') ? n('fthem') : (S.formInit || {}).their_score });
}
ACT.fDiv = (el) => { keepForm(); S.form.div = el.dataset.v || null; render(); };
ACT.fKind = (el) => { keepForm(); S.form.kind = el.dataset.v; render(); };
ACT.fAddV = () => { keepForm(); S.form.videos.push({ url: '', label: '' }); render(); };
ACT.fDelV = (el) => { keepForm(); S.form.videos.splice(+el.dataset.v, 1); render(); };
ACT.saveMatch = async (el) => {
  keepForm();
  const day = val('fday');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return toast('날짜를 골라 주세요');
  const videos = S.form.videos.filter(v => v.url).map(v => ({ url: v.url, label: v.label }));
  const bad = videos.find(v => !okUrl(v.url));
  if (bad) return toast('영상 주소는 https:// 로 시작해야 해요');
  const num = id => { const s = val(id); if (s === '') return null; const n = parseInt(s, 10); return n >= 0 && n <= 99 ? n : null; };
  const row = { team_id: S.team, day, kind: S.form.kind, division: S.form.div || null, opponent: val('fopp') || null, memo: val('fmemo') || null, videos,
    our_score: S.form.kind === 'match' ? num('fus') : null, their_score: S.form.kind === 'match' ? num('fthem') : null };
  el.disabled = true;
  try {
    let id = S.view.id; const isNew = !id;
    if (id) await q(sb.from('matches').update(row).eq('id', id));
    else id = (await q(sb.from('matches').insert(Object.assign(row, { created_by: S.user.id })).select('id')))[0].id;
    if (isNew) sendPush('match', id);
    S.matches = await q(sb.from('matches').select('*').eq('team_id', S.team).order('day', { ascending: false }).order('created_at', { ascending: false }));
    S.view = { type: 'match', id }; S.vi = 0; S.seek = 0; S.calMonth = ym(day); S.calDay = day;
    render(); window.scrollTo(0, 0); loadComments(id); toast('저장했어요');
  } catch { el.disabled = false; }
};
ACT.delMatch = async (el) => {
  if (!confirm('이 영상과 선수 일지·코멘트가 모두 지워져요. 지울까요?')) return;
  await q(sb.from('matches').delete().eq('id', el.dataset.id));
  S.matches = S.matches.filter(x => x.id !== el.dataset.id);
  S.journals = S.journals.filter(x => x.match_id !== el.dataset.id);
  S.view = null; render(); toast('지웠어요');
};

// ---------- 팀 ----------
function viewTeam() {
  return pushCard() + viewTeamInner();
}
function viewTeamInner() {
  const t = S.teams[S.team];
  const ap = S.members.filter(m => m.status === 'approved');
  const pend = S.members.filter(m => m.status === 'pending' && m.user_id);
  const order = { admin: 0, coach: 1, player: 2, parent: 3 };
  const rk = m => order[m.role] + (m.role === 'coach' && m.title ? -0.5 : 0);
  // 승인 전 확인: 이미 같은 아이에 연결된 보호자 / 같은 이름 선수
  const joinWarn = m => {
    let w = '';
    if (m.role === 'parent' && m.player_id) {
      const others = S.members.filter(x => x.id !== m.id && x.role === 'parent' && x.status === 'approved' && x.player_id === m.player_id);
      if (others.length) w = `이미 연결된 보호자: ${others.map(x => esc(x.name)).join(', ')} — 같은 아이가 맞는지 확인해 주세요`;
    }
    if (m.role === 'player') {
      const same = S.members.filter(x => x.id !== m.id && x.role === 'player' && x.status === 'approved' && x.name.replace(/\s/g, '') === m.name.replace(/\s/g, ''));
      if (same.length) w = `같은 이름 선수가 이미 있어요 (${same.map(x => (x.division || '반 미정') + (x.number != null ? ' ' + x.number + '번' : '')).join(', ')}) — 같은 아이인지 확인해 주세요`;
    }
    return w ? `<div style="color:#FFB020;font-size:13px;margin-top:4px">⚠ ${w}</div>` : '';
  };
  ap.sort((a, b) => rk(a) - rk(b) || (a.number ?? 999) - (b.number ?? 999) || a.name.localeCompare(b.name));
  const players = ap.filter(m => m.role === 'player');
  const mrow = m => `<div class="it">${m.role === 'player' ? `<span class="no">${m.number ?? ''}</span>` : `<span class="tag ${m.role === 'admin' || m.title ? 'lime' : ''}" style="flex:0 0 auto">${roleName(m)}</span>`}
      <div style="flex:1;min-width:0"><b>${esc(m.name)}</b> ${m.role === 'player' || m.role === 'parent' ? divTag(m.division) : ''}${m.user_id === S.user.id ? ' <span class="muted">(나)</span>' : ''}
        ${m.role === 'parent' ? `<div class="muted">${m.player_id ? '자녀: ' + esc(memberById(m.player_id)?.name || '') : '자녀 연결 안 됨'}</div>` : ''}
        ${m.role === 'player' && !m.user_id ? '<div class="muted" style="font-size:12px">폰 미연결 · 보호자가 관리</div>' : ''}</div>
      ${isStaff() && m.user_id !== S.user.id && (m.role !== 'admin' || isAdmin()) ? `<button class="sm" style="flex:0 0 auto" data-act="editMem" data-id="${m.id}">관리</button>` : ''}</div>`;
  const editing = S.memEdit && S.members.find(m => m.id === S.memEdit);
  const md = myDiv(); // 선수·보호자는 자기 반만 (코치진은 전체)
  const byDiv = md ? [['선수 · ' + md, players.filter(p => p.division === md)]] : DIVS().length ? DIVS().map(d => ['선수 · ' + d, players.filter(p => p.division === d)]).concat([['선수 · 반 미정', players.filter(p => !p.division || !DIVS().includes(p.division))]]) : [['선수', players]];
  const parents = ap.filter(m => m.role === 'parent'), pdiv = m => memberById(m.player_id)?.division || m.division;
  const byDivP = S.me.role === 'player' ? [] : md ? [['보호자 · ' + md, parents.filter(m => pdiv(m) === md)]] : DIVS().length ? DIVS().map(d => ['보호자 · ' + d, parents.filter(m => pdiv(m) === d)]).concat([['보호자 · 반 미정', parents.filter(m => !DIVS().includes(pdiv(m)))]]) : [['보호자', parents]];
  const groups = [['코칭스태프', ap.filter(m => m.role === 'admin' || m.role === 'coach')]].concat(byDiv, byDivP);
  return `<h2>팀</h2>
    ${md && DIVS().length > 1 ? `<p class="muted" style="margin:-4px 0 10px">${esc(md)} 팀원만 보여요</p>` : ''}
    ${kidCard()}
    ${isStaff() ? `<div class="card center"><h3>초대 코드</h3><div class="code">${esc(t.code)}</div>
      <p class="muted" style="margin:4px 0 0">이 숫자와 앱 주소를 단톡방에 보내면 가입할 수 있어요.</p>
      <div class="row" style="margin-top:12px"><button class="sm lime" data-act="shareCode">초대 메시지 복사</button>${isAdmin() ? `<button class="sm" data-act="resetCode">코드 바꾸기</button>` : ''}</div></div>` : ''}
    ${isStaff() && pend.length ? `<div class="card"><h3>가입 요청 <span class="dot">${pend.length}</span></h3><div class="list">${pend.map(m => `<div class="it"><span class="tag">${ROLE[m.role]}</span><div style="flex:1;min-width:0"><b>${esc(m.name)}</b> ${divTag(m.division)}${m.number != null ? ` <span class="muted">${m.number}번</span>` : ''}
        ${m.role === 'parent' ? `<div class="muted">${m.player_id ? '자녀: ' + esc(memberById(m.player_id)?.name || '') + (memberById(m.player_id)?.status === 'pending' ? ' (새로 등록 · 함께 승인돼요)' : '') : '자녀 연결 필요'}</div>` : ''}${joinWarn(m)}</div>
        <button class="sm lime" style="flex:0 0 auto" data-act="approve" data-id="${m.id}">승인</button><button class="sm red" style="flex:0 0 auto" data-act="reject" data-id="${m.id}">거절</button></div>`).join('')}</div></div>` : ''}
    ${editing ? memEditor(editing, players) : ''}
    ${groups.filter(g => g[1].length).map(([n, list]) => `<div class="card"><h3>${n} <span class="muted" style="font-weight:400">${list.length}</span></h3><div class="list">${list.map(mrow).join('')}</div></div>`).join('')}
    ${isAdmin() ? `<div class="card"><h3>연령반</h3><p class="muted" style="margin:-4px 0 8px">눌러서 켜고 끄세요. 영상과 선수를 반별로 나눠요.</p>${divPicker(DIVS(), 'tDiv')}</div>` : ''}
    ${isAdmin() ? `<div class="card"><h3>팀 로고</h3>${logoBox(okLogo(t.logo) ? t.logo : null, 'tLogo')}</div>` : ''}
    ${isAdmin() ? `<div class="card"><h3>기능 켜기·끄기</h3><p class="muted" style="margin:-4px 0 4px">우리 팀에 필요한 것만 켜 두세요. 언제든 바꿀 수 있어요.</p>
      ${[['journal', '선수 일지', '경기마다 선수가 일지를 쓰고 코치가 확인'], ['comments', '영상 코멘트', '영상 아래에 팀원 누구나 의견 남기기'], ['parents', '보호자 가입', '보호자도 가입해서 자녀 일지·영상 보기 (성인팀은 끄기)'], ['approve', '가입 승인', '끄면 코드만 있으면 바로 가입 (코치는 항상 승인)']]
        .map(([k, n, d]) => `<div class="sw"><div class="tx"><b>${n}</b><span>${d}</span></div><button class="tog ${F(k) ? 'on' : ''}" data-act="feat" data-v="${k}" aria-label="${n} ${F(k) ? '끄기' : '켜기'}"></button></div>`).join('')}
      <div class="k">팀 이름</div><div class="row"><input type="text" id="tname2" maxlength="40" value="${esc(t.name)}"><button class="sm" style="flex:0 0 auto" data-act="renameTeam">바꾸기</button></div></div>` : ''}
    <div class="card"><h3>내 정보</h3><div class="muted">${roleName(S.me)} · ${esc(S.me.name)}${isAnon() ? ' · 선수 폰' : ''}</div>
      ${isAnon() ? `<p class="muted" style="margin:10px 0 0">이 폰은 보호자 코드로 연결된 선수 폰이에요.</p>` : `<button class="btn ghost" data-act="otherTeam">다른 팀 가입·만들기</button>
      <button class="btn ghost" data-act="logout">로그아웃</button>
      ${S.me.role !== 'admin' ? `<button class="btn red" data-act="leave">이 팀에서 나가기</button>` : ''}`}
      ${t.owner === S.user.id ? `<button class="btn red" data-act="delTeam">팀 삭제</button>` : ''}</div>
    <p class="muted center" style="font-size:12px">매치라커 MATCH LOCKER</p>`;
}
function kidCard() {
  if (!S.me || S.me.role !== 'parent' || !S.me.player_id) return '';
  const k = memberById(S.me.player_id); if (!k) return '';
  const code = S.kidCode && S.kidCode.pid === k.id && S.kidCode.until > Date.now() ? S.kidCode : null;
  return `<div class="card" style="border:1.5px solid var(--lime)"><h3>우리 아이</h3>
    <div class="row"><div><b style="font-size:17px">${esc(k.name)}</b> ${divTag(k.division)}${k.number != null ? ` <span class="muted">${k.number}번</span>` : ''}
      <div class="muted" style="font-size:13px;margin-top:2px">${k.user_id ? '선수 폰 연결됨 ✓' : '선수 폰 미연결 · 보호자 폰에서 일지를 대신 쓸 수 있어요'}</div></div></div>
    ${!k.user_id ? (code ? `<div class="center" style="margin-top:12px"><div class="muted">선수 폰에서 [선수 폰 연결하기]를 누르고 이 숫자를 넣어 주세요</div>
        <div class="code">${esc(code.code)}</div><div class="muted" style="font-size:12px">10분 동안만 쓸 수 있어요</div></div>`
      : `<button class="btn" data-act="kidCode" data-id="${k.id}">선수 폰 연결 코드 만들기</button>`)
      : `<button class="btn ghost" data-act="kidUnlink" data-id="${k.id}">선수 폰 연결 끊기 (폰 바꿀 때)</button>`}
  </div>`;
}
ACT.kidCode = async (el) => {
  el.disabled = true;
  try { const c = await q(sb.rpc('make_child_code', { p_player: el.dataset.id })); S.kidCode = { pid: el.dataset.id, code: c, until: Date.now() + 10 * 60e3 }; render(); }
  catch { el.disabled = false; }
};
ACT.kidUnlink = async (el) => {
  if (!confirm('선수 폰 연결을 끊을까요? 아이가 쓴 일지는 그대로 남아요. 새 폰은 코드로 다시 연결하면 돼요.')) return;
  await q(sb.rpc('unlink_child', { p_player: el.dataset.id })); await loadTeam(); toast('연결을 끊었어요');
};
function memEditor(m, players) {
  return `<div class="card" style="border:1.5px solid var(--lime)"><h3>${esc(m.name)} 관리</h3>
    <div class="k" style="margin-top:0">이름</div><input type="text" id="me_name" maxlength="30" value="${esc(m.name)}">
    <div class="k">역할</div><div class="chips">${(isAdmin() ? ['admin', 'director', 'coach', 'player', 'parent'] : ['director', 'coach', 'player', 'parent']).map(r => `<button class="chip ${S.memRole === r ? 'on' : ''}" data-act="memRole" data-v="${r}">${r === 'director' ? '감독' : ROLE[r]}</button>`).join('')}</div>
    ${S.memRole === 'player' ? `<div class="k">등번호</div><input type="number" id="me_num" min="0" max="999" value="${m.number ?? ''}">` : ''}
    ${(S.memRole === 'player' || S.memRole === 'parent') && DIVS().length ? `<div class="k">연령반</div><select id="me_div"><option value="">미정</option>${DIVS().map(d => `<option value="${esc(d)}" ${m.division === d ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select>` : ''}
    ${S.memRole === 'parent' ? `<div class="k">자녀 연결</div><select id="me_child"><option value="">선택 안 함</option>${players.map(p => `<option value="${p.id}" ${m.player_id === p.id ? 'selected' : ''}>${esc(p.name)}${p.number != null ? ' (' + p.number + ')' : ''}</option>`).join('')}</select>` : ''}
    ${m.role === 'player' && !m.user_id ? `<div class="k">선수 폰 연결</div>${S.kidCode && S.kidCode.pid === m.id && S.kidCode.until > Date.now() ? `<div class="code" style="text-align:left">${esc(S.kidCode.code)}</div><div class="muted" style="font-size:12px">선수 폰에서 [선수 폰 연결하기] → 이 숫자 (10분)</div>` : `<button class="sm" data-act="kidCode" data-id="${m.id}">연결 코드 만들기</button>`}` : ''}
    <div class="row" style="margin-top:12px"><button class="sm lime" data-act="saveMem">저장</button><button class="sm" data-act="closeMem">닫기</button><button class="sm red" data-act="kick" data-id="${m.id}">팀에서 내보내기</button></div></div>`;
}
ACT.editMem = (el) => { const m = S.members.find(x => x.id === el.dataset.id); S.memEdit = m.id; S.memRole = m.role === 'coach' && m.title === '감독' ? 'director' : m.role; render(); window.scrollTo(0, 0); };
ACT.memRole = (el) => { const n = val('me_name'); S.memRole = el.dataset.v; render(); const i = document.getElementById('me_name'); if (i) i.value = n; };
ACT.closeMem = () => { S.memEdit = null; render(); };
ACT.saveMem = async () => {
  const name = val('me_name'); if (!name) return toast('이름을 넣어 주세요');
  const up = { name, role: S.memRole === 'director' ? 'coach' : S.memRole, title: S.memRole === 'director' ? '감독' : null };
  if (S.memRole === 'player') { const n = val('me_num'); up.number = n === '' ? null : parseInt(n, 10); up.player_id = null; }
  else up.number = null;
  if (S.memRole === 'parent') up.player_id = val('me_child') || null; else if (S.memRole !== 'player') up.player_id = null;
  up.division = document.getElementById('me_div') ? (val('me_div') || null) : (S.memRole === 'player' || S.memRole === 'parent' ? undefined : null);
  if (up.division === undefined) delete up.division;
  await q(sb.from('members').update(up).eq('id', S.memEdit));
  S.memEdit = null; await loadTeam(); toast('저장했어요');
};
ACT.kick = async (el) => {
  const m = S.members.find(x => x.id === el.dataset.id);
  if (!confirm(`${m.name}님을 팀에서 내보낼까요? 이 사람이 쓴 일지도 함께 지워져요.`)) return;
  await q(sb.from('members').delete().eq('id', m.id));
  S.memEdit = null; await loadTeam(); toast('내보냈어요');
};
ACT.approve = async (el) => { await q(sb.from('members').update({ status: 'approved' }).eq('id', el.dataset.id)); await loadTeam(); toast('승인했어요'); };
ACT.reject = async (el) => {
  const why = prompt('거절 사유를 적어 주세요 (신청한 분에게 보여요. 비워도 돼요)\n예) 이름을 실명으로 다시 신청해 주세요', '');
  if (why === null) return;
  await q(sb.rpc('reject_member', { p_member: el.dataset.id, p_reason: why })); await loadTeam(); toast('거절했어요. 다시 신청할 수 있어요');
};
ACT.feat = async (el) => {
  const t = S.teams[S.team]; const k = el.dataset.v;
  const features = Object.assign({ journal: true, parents: true, approve: true, comments: true }, t.features || {});
  features[k] = !F(k);
  await q(sb.from('teams').update({ features }).eq('id', t.id));
  t.features = features; render();
};
async function saveDivs(next) { await q(sb.from('teams').update({ divisions: next }).eq('id', S.team)); S.teams[S.team].divisions = next; render(); }
ACT.tDiv = async (el) => { const d = el.dataset.v, a = DIVS(); if (a.includes(d) && !confirm(`${d} 반을 뺄까요? (영상·선수는 지워지지 않아요)`)) return; await saveDivs(a.includes(d) ? a.filter(x => x !== d) : a.concat(d)); };
ACT.tDivAdd = async () => { const d = val('divnew'), a = DIVS(); if (!d || a.includes(d) || a.length >= 12) return; await saveDivs(a.concat(d)); };
ACT.tLogo = async () => { const d = await pickLogo(); if (!d) return; await q(sb.from('teams').update({ logo: d }).eq('id', S.team)); S.teams[S.team].logo = d; render(); toast('로고를 바꿨어요'); };
ACT.tLogoDel = async () => { if (!confirm('팀 로고를 뺄까요?')) return; await q(sb.from('teams').update({ logo: null }).eq('id', S.team)); S.teams[S.team].logo = null; render(); };
ACT.renameTeam = async () => { const n = val('tname2'); if (!n) return; await q(sb.from('teams').update({ name: n }).eq('id', S.team)); S.teams[S.team].name = n; render(); toast('팀 이름을 바꿨어요'); };
ACT.resetCode = async () => {
  if (!confirm('초대 코드를 새로 만들까요? 예전 코드로는 더 이상 가입할 수 없어요.')) return;
  S.teams[S.team].code = await q(sb.rpc('reset_team_code', { p_team: S.team })); render(); toast('새 코드를 만들었어요');
};
ACT.shareCode = async () => {
  const t = S.teams[S.team];
  const msg = `[매치라커] ${t.name} 팀에 초대합니다!\n\n1) 아래 주소를 눌러 카카오로 시작하기\n${location.origin}\n2) [초대 코드로 가입하기] → 코드 ${t.code} 입력\n\n경기 영상과 일지를 매치라커에서 함께 봐요 ⚽`;
  try { await navigator.clipboard.writeText(msg); toast('복사했어요. 단톡방에 붙여 넣어 주세요'); }
  catch { prompt('아래 내용을 복사해 주세요', msg); }
};
ACT.otherTeam = () => viewStart(`<button class="back" data-act="home">← 돌아가기</button>`);
ACT.leave = async () => {
  if (!confirm('이 팀에서 나갈까요? 내가 쓴 일지도 함께 지워져요.')) return;
  await q(sb.from('members').delete().eq('id', S.me.id));
  ls.set('tl_team', null); await loadMine(); S.view = null; route();
};
ACT.delTeam = async () => {
  const t = S.teams[S.team];
  const typed = prompt(`팀을 지우면 영상·일지·코멘트가 모두 사라지고 되돌릴 수 없어요.\n지우려면 팀 이름 "${t.name}"을 똑같이 적어 주세요.`);
  if (typed === null) return;
  if (typed.trim() !== t.name) return toast('팀 이름이 달라서 지우지 않았어요');
  await q(sb.rpc('delete_team', { p_team: t.id }));
  ls.set('tl_team', null); await loadMine(); S.view = null; route(); toast('팀을 지웠어요');
};

// ---------- 클릭 연결 ----------
// 공유 글을 붙여 넣으면 상대팀·날짜 자동 채우기 (빈 칸일 때만)
function autoFill(text) {
  const t = String(text || '');
  const fopp = document.getElementById('fopp'), fday = document.getElementById('fday');
  const d = t.match(/matches\/(20\d{2})(\d{2})(\d{2})-/);
  if (d && fday && (!fday.value || fday.value === today())) fday.value = `${d[1]}-${d[2]}-${d[3]}`;
  if (!fopp || fopp.value.trim() || S.form?.kind !== 'match') return;
  const m = t.match(/([^\n:.]+?)\s+(?:대|vs\.?|VS)\s+([^\n:.]+?)(?:의\s|\s*[:.\n]|\s*$)/);
  if (!m) return;
  const clean = x => x.replace(/^(?:저와\s*함께|Watch|Join me (?:to )?watch(?:ing)?)\s*/i, '').trim();
  const norm = x => x.replace(/\s|fc|f\.c\.|축구클럽|클럽|유소년/gi, '').toLowerCase();
  const a = clean(m[1]), b = clean(m[2]), me = norm(S.teams[S.team]?.name || '');
  const mine = x => { const n = norm(x); return !!(me && n && (n.includes(me) || me.includes(n))); };
  // 팀 이름으로 못 찾으면(예: 앱엔 'Wellness FC', Veo엔 '청라웰리스FC') Veo 공유 글은 우리 팀이 앞이라 뒤쪽을 상대팀으로
  const opp = mine(a) && !mine(b) ? b : mine(b) && !mine(a) ? a : !mine(a) && !mine(b) ? b : '';
  if (opp) fopp.value = opp.slice(0, 40);
  const u = (m[1] + ' ' + m[2]).match(/U-?(\d{1,2})\b/i), nums = x => (x.match(/\d{1,2}/g) || []).map(Number), un = u && +u[1], pair = un % 2 ? un + 1 : un - 1,
    hit = u && (DIVS().find(x => nums(x).includes(un)) || DIVS().find(x => nums(x).includes(pair)));
  if (hit && !S.form.div) { keepForm(); S.form.div = hit; render(); }
}
document.addEventListener('input', e => { if (/^vu\d+$/.test(e.target.id || '')) autoFill(e.target.value); });
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || !ACT[el.dataset.act]) return;
  if (el.tagName === 'A') return;
  e.preventDefault();
  Promise.resolve(ACT[el.dataset.act](el)).catch(err => console.error(err));
});
boot().catch(e => { console.error(e); $app().innerHTML = `<div class="hero"><img src="/logo.svg" alt=""><h1>매치라커</h1><p>연결이 원활하지 않아요.<br>잠시 후 다시 열어 주세요.</p><button class="btn" style="max-width:240px;margin:16px auto" onclick="location.reload()">다시 시도</button></div>`; });
