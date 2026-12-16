{
/* ============================================================================
 * SLT Clubs — Frontend SPA conectado 100% ao Backend FastAPI + EA FC Pro Clubs
 * ============================================================================ */
const BASE_CLUBS = [
  {id:'flamengo',    s:'Flamengo',    sh:'FLA', c1:'#c8102e', c2:'#111111', pat:'h'},
  {id:'palmeiras',   s:'Palmeiras',   sh:'PAL', c1:'#00703c', c2:'#ffffff', pat:'solid'},
  {id:'botafogo',    s:'Botafogo',    sh:'BOT', c1:'#151515', c2:'#ffffff', pat:'star'},
  {id:'corinthians', s:'Corinthians', sh:'COR', c1:'#efefef', c2:'#141414', pat:'ring'},
  {id:'fluminense',  s:'Fluminense',  sh:'FLU', c1:'#7a1531', c2:'#00703c', pat:'v'},
  {id:'atletico-mg', s:'Atlético-MG', sh:'CAM', c1:'#111111', c2:'#ffffff', pat:'v'},
  {id:'santos',      s:'Santos',      sh:'SAN', c1:'#f4f4f4', c2:'#141414', pat:'h2'},
  {id:'vasco',       s:'Vasco',       sh:'VAS', c1:'#151515', c2:'#ffffff', pat:'sash'}
];

const POS_MAP = {
  goalkeeper: [0, 'GOL'],
  defender:   [1, 'ZAG'],
  midfielder: [4, 'MEI'],
  forward:    [6, 'ATA']
};
const ALL_TACTICAL_POS = ['GOL','ZAG','LD','LE','AD','AE','VOL','MC','MEI','MD','ME','PD','PE','SA','ATA'];
const MATCH_TYPE_LABEL = {
  leagueMatch: 'Liga Pro Clubs',
  friendlyMatch: 'Amistoso',
  playoffMatch: 'Playoff'
};
const CATS = [
  ['g',    'Artilharia',       'Gols'],
  ['a',    'Assistências',     'Assist.'],
  ['nota', 'Melhores notas',   'Nota'],
  ['ds',   'Desarmes',         'Desarmes'],
  ['sv',   'Goleiros (SG)',    'Jogos s/ gol'],
  ['mv',   'Craque da partida','Prêmios'],
  ['ovr',  'Overall (OVR)',    'OVR']
];
const REACTIONS = ['👍','👎','🤣','🔥'];

let C = BASE_CLUBS.map((b, i) => ({
  ...b, i, n: b.s + ' SLT',
  acc: ['corinthians','santos','botafogo','vasco','atletico-mg'].includes(b.id) ? '#3a3f55' : b.c1,
  found: false, eaId: null, stadium: null, details: null, overall: null, form: [], rawMembers: []
}));
let PL = [];
let ST = [];
let MATCHES = [];
let TB = [];
let TB_SLT = [];
let AUTO_NEWS = [];
let DB_NEWS = [];
let NEWS_RX = {};
let MY_RX = {};
let UPDATED_AT = null;
let SUMMARY = {clubs_total: 8, clubs_connected: 0, players_total: 0, matches_total: 0, slt_matches_total: 0};
let CFG = {
  social_network_name: 'TalaGram',
  tv_tab_name: 'SLT TV',
  support_email: 'suporte@superligatalaricos.com.br',
  transfer_window_open: true,
  supercopa: {season: 'Temporada 1', status: 'AGUARDANDO_CAMPEOES'},
  community: {rules: '', conduct: '', draft: ''},
  club_metas: {}
};

// Sessao do usuario autenticado
let ME = null;        // profile dict ou null
let ME_EA = null;     // ea_sync dict ou null
let LOADED = false;
let LOAD_ERR = null;

// Caches dinamicos de modulos autenticados
let TALAGRAM_POSTS = null;
let TALAGRAM_MEMBERS = [];
let MERCADO_DATA = null;
let ADMIN_DATA = null;
let TV_MSGS = [];
let TV_WS = null;
let AUTH_FLASH = '';

// Filtros UI
let TABLE_SCOPE = 'slt';
let MATCH_CLUB  = 'all';
let MATCH_TYPE  = 'slt';
let AMISTOSO_SCOPE = 'slt';
let AMISTOSO_CLUB  = 'all';
let PLAYER_CLUB = 'all';
let CAT         = 'g';
let CARD_MODE   = 'fut';     // 'fut' (RIT/FIN/PAS/DRI/DEF/FIS 0-99) | 'real' (stats reais da temporada)
let PLAYER_EV   = {};        // agregados reais de eventos por partida (dribbles, saves, interceptions, aerials)
let NCAT        = 'Todas';
let COM_TAB     = 'regulamento'; // regulamento | convivio | inscricao | suporte
let MERC_TAB    = 'free-agents'; // free-agents | draft | historico
let NEWS_FORM_OPEN = false;
let NEWS_EDIT_ITEM = null;
let ADMIN_USER_Q = '';
let X_TAB = 'all';         // all | official | mine | saved | liked
let X_QUERY = '';          // busca ou #hashtag no TalaGram
let X_URL_OPEN = false;    // campo opcional de URL de imagem no composer
let X_DRAFT = '';          // rascunho/citação no composer
let X_MEDIA_URL = '';      // imagem ou video anexado (upload ou URL)
let X_MEDIA_KIND = 'image';// 'image' | 'video'
let X_UPLOADING = false;
let X_OPEN_THREADS = new Set();
let X_REPLY_TO = {};
let X_BOOKMARKS = new Set((() => { try { return JSON.parse(localStorage.getItem('slt-x-bm') || '[]'); } catch (e) { return []; } })());
let TV_CH       = 'talatv2025';
let TV_STATE    = null;
let TV_VOD_ID   = null;  // null = auto (live se ao vivo, senao ultimo VOD)

/* ---------- utilidades ---------- */
const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => '&#' + ch.charCodeAt(0) + ';');
const dec = v => (Number(v) || 0).toFixed(1).replace('.', ',');
const fmtV = (k, v) => k === 'nota' ? dec(v) : (Number(v) || 0);
const parseDate = s => s ? new Date(s) : null;
const dfmt = d => d && !isNaN(d) ? d.toLocaleDateString('pt-BR', {weekday:'short', day:'2-digit', month:'2-digit'}).replace('.', '') : '—';
const dtFull = d => d && !isNaN(d) ? d.toLocaleString('pt-BR', {day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit'}) : '—';
const fmtDur = sec => {
  const s = Number(sec) || 0;
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${String(m).padStart(2, '0')}min` : `${m}min`;
};
const clubById = id => C.find(c => c.id === id) || null;
const clubByEaId = eid => eid != null ? C.find(c => c.eaId === Number(eid)) || null : null;
const hasTag = t => Boolean(ME && Array.isArray(ME.tags) && ME.tags.includes(t));
const rtag = t => `<span class="rtag rtag-${esc(t)}">${esc(t)}</span>`;

const badge = (c, s = 28) => `<img class="bd" src="assets/escudos/${c.id}.png" width="${s}" height="${Math.round(s * 1.1)}" alt="${esc(c.s)}" style="object-fit:contain">`;
const anyBadge = (sltId, crestUrl, name, s = 26) => {
  const slt = sltId ? clubById(sltId) : null;
  if (slt) return badge(slt, s);
  if (crestUrl) return `<img class="extbd" src="${esc(crestUrl)}" width="${s}" height="${s}" alt="${esc(name || '')}" loading="lazy" onerror="this.style.display='none'">`;
  const init = esc((name || '?').slice(0, 2).toUpperCase());
  return `<span class="extbd" style="width:${s}px;height:${s}px;display:inline-grid;place-items:center;background:var(--card2);border:1px solid var(--line);font:700 ${Math.max(10, Math.round(s * .45))}px var(--hd);color:var(--mute)">${init}</span>`;
};

let AVATARS_EA = {};
let AVATARS_HANDLE = {};

function resolveAvatar(p) {
  if (!p) return null;
  if (p.avatar_url) return p.avatar_url;
  if (p.avatarUrl) return p.avatarUrl;
  const ea = String(p.t || p.ea_id || '').trim().toLowerCase();
  if (ea && AVATARS_EA[ea]) return AVATARS_EA[ea];
  const h = String(p.talagram_handle || p.handle || '').trim().toLowerCase();
  if (h && AVATARS_HANDLE[h]) return AVATARS_HANDLE[h];
  return null;
}

async function loadAvatars() {
  try {
    const r = await apiFetch('/api/avatars');
    if (r && r.by_ea) AVATARS_EA = r.by_ea;
    if (r && r.by_handle) AVATARS_HANDLE = r.by_handle;
  } catch {}
}

function openAvatarCropModal(file) {
  const reader = new FileReader();
  reader.onerror = () => alert('Falha ao ler imagem.');
  reader.onload = () => {
    const img = new Image();
    img.onerror = () => alert('Imagem inválida.');
    img.onload = () => {
      document.getElementById('avatarCropOverlay')?.remove();
      const ov = document.createElement('div');
      ov.id = 'avatarCropOverlay';
      ov.className = 'crop-ov';
      ov.innerHTML = `<div class="crop-box">
        <div class="crop-hd">
          <div><strong style="font-size:18px">Ajustar Foto de Perfil</strong><p class="mute" style="font-size:12px">Arraste para posicionar · vai direto pro Card FIFA</p></div>
          <button type="button" class="btn sm" id="cropClose" style="padding:0 10px">✕</button>
        </div>
        <div class="crop-stage" id="cropStage">
          <canvas id="cropCanvas" width="360" height="360"></canvas>
          <div class="crop-guide"></div>
        </div>
        <div class="crop-ctrl">
          <div class="crop-row"><span>Zoom</span><input type="range" id="cropZoom" min="0.4" max="3.5" step="0.02" value="1"><span id="cropZoomVal">100%</span></div>
          <div class="crop-row"><span>Girar</span><input type="range" id="cropRot" min="-180" max="180" step="1" value="0"><span id="cropRotVal">0°</span></div>
        </div>
        <div class="crop-acts">
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="btn sm" id="cropRotL">↺ -90°</button>
            <button type="button" class="btn sm" id="cropRotR">↻ +90°</button>
            <button type="button" class="btn sm" id="cropReset">Resetar</button>
          </div>
          <div style="display:flex;gap:8px">
            <button type="button" class="btn sm" id="cropCancel">Cancelar</button>
            <button type="button" class="btn gold sm" id="cropSave">Salvar Foto</button>
          </div>
        </div>
      </div>`;
      document.body.appendChild(ov);

      const cv = ov.querySelector('#cropCanvas');
      const ctx = cv.getContext('2d');
      const stage = ov.querySelector('#cropStage');
      const zoomEl = ov.querySelector('#cropZoom');
      const rotEl = ov.querySelector('#cropRot');
      const zoomVal = ov.querySelector('#cropZoomVal');
      const rotVal = ov.querySelector('#cropRotVal');

      const S = 360;
      const baseScale = Math.max(S / img.width, S / img.height);
      const st = { zoom: 1, rot: 0, dx: 0, dy: 0 };

      const draw = () => {
        ctx.clearRect(0, 0, S, S);
        ctx.save();
        ctx.translate(S / 2 + st.dx, S / 2 + st.dy);
        ctx.rotate((st.rot * Math.PI) / 180);
        const sc = baseScale * st.zoom;
        ctx.scale(sc, sc);
        ctx.drawImage(img, -img.width / 2, -img.height / 2);
        ctx.restore();
        zoomVal.textContent = Math.round(st.zoom * 100) + '%';
        rotVal.textContent = Math.round(st.rot) + '°';
      };
      draw();

      let drag = null;
      stage.addEventListener('pointerdown', ev => {
        stage.setPointerCapture(ev.pointerId);
        drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, dx: st.dx, dy: st.dy };
      });
      stage.addEventListener('pointermove', ev => {
        if (!drag || drag.id !== ev.pointerId) return;
        const rect = stage.getBoundingClientRect();
        const ratio = S / Math.max(1, rect.width);
        st.dx = drag.dx + (ev.clientX - drag.x) * ratio;
        st.dy = drag.dy + (ev.clientY - drag.y) * ratio;
        draw();
      });
      const endDrag = () => { drag = null; };
      stage.addEventListener('pointerup', endDrag);
      stage.addEventListener('pointercancel', endDrag);
      stage.addEventListener('wheel', ev => {
        ev.preventDefault();
        st.zoom = Math.min(3.5, Math.max(0.4, st.zoom + (ev.deltaY < 0 ? 0.08 : -0.08)));
        zoomEl.value = st.zoom.toFixed(2);
        draw();
      }, { passive: false });

      zoomEl.addEventListener('input', () => { st.zoom = Number(zoomEl.value); draw(); });
      rotEl.addEventListener('input', () => { st.rot = Number(rotEl.value); draw(); });
      ov.querySelector('#cropRotL').addEventListener('click', () => {
        st.rot = ((st.rot - 90 + 180) % 360 + 360) % 360 - 180;
        rotEl.value = st.rot;
        draw();
      });
      ov.querySelector('#cropRotR').addEventListener('click', () => {
        st.rot = ((st.rot + 90 + 180) % 360 + 360) % 360 - 180;
        rotEl.value = st.rot;
        draw();
      });
      ov.querySelector('#cropReset').addEventListener('click', () => {
        st.zoom = 1; st.rot = 0; st.dx = 0; st.dy = 0;
        zoomEl.value = '1'; rotEl.value = '0';
        draw();
      });

      const close = () => ov.remove();
      ov.querySelector('#cropClose').addEventListener('click', close);
      ov.querySelector('#cropCancel').addEventListener('click', close);
      ov.addEventListener('click', ev => { if (ev.target === ov) close(); });

      ov.querySelector('#cropSave').addEventListener('click', async ev => {
        const btn = ev.currentTarget;
        btn.disabled = true;
        btn.textContent = 'Salvando...';
        try {
          const out = cv.toDataURL('image/webp', 0.88);
          const dataUrl = out.startsWith('data:image/webp') ? out : cv.toDataURL('image/png');
          const r = await apiFetch('/api/auth/me/profile', { method: 'PUT', body: JSON.stringify({ avatar_url: dataUrl }) });
          ME = r.user;
          if (ME.ea_id) AVATARS_EA[ME.ea_id.toLowerCase()] = ME.avatar_url;
          if (ME.talagram_handle) AVATARS_HANDLE[ME.talagram_handle.toLowerCase()] = ME.avatar_url;
          AUTH_FLASH = 'Foto de perfil salva e aplicada automaticamente no seu Card FIFA!';
          close();
          renderAuthBar();
          route(true);
        } catch (err) {
          alert(err.message || 'Erro ao salvar foto.');
          btn.disabled = false;
          btn.textContent = 'Salvar Foto';
        }
      });
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}

document.addEventListener('change', e => {
  const inp = e.target;
  if (!inp || inp.id !== 'avatarFileInput' || !inp.files || !inp.files[0]) return;
  const file = inp.files[0];
  inp.value = '';
  if (!file.type.startsWith('image/')) { alert('Selecione uma imagem válida (PNG, JPG ou WebP).'); return; }
  openAvatarCropModal(file);
});

const av = (p, s = 40, o = {}) => {
  const src = resolveAvatar(p);
  const style = src ? 'object-fit:cover;object-position:center top;transform:none;filter:none' : '';
  return `<span class="av${o.gd ? ' gd' : ''}${o.sq ? ' sq' : ''}" style="width:${s}px;height:${s}px"><img src="${esc(src || 'assets/cards/silhouette.png')}" style="${style}" alt="" loading="lazy"></span>`;
};

const hex = v => `<span class="hex"><span>${dec(v)}<small>NOTA</small></span></span>`;
const form = f => f && f.length ? `<span class="form">${f.slice(-5).map(x => `<i class="${x}">${x.toUpperCase()}</i>`).join('')}</span>` : `<span class="mute">—</span>`;
const zone = i => i < 4 ? 'z1' : i > 5 ? 'z3' : '';
const cname = (c, s = 26, short) => `<a class="cn" href="#clube-${c.id}">${badge(c, s)}<span>${esc(short ? c.s : c.n)}</span></a>`;
const nt = v => `<span class="nt${v >= 8 ? ' hi' : v < 6.5 ? ' lo' : ''}">${dec(v)}</span>`;
const plUrl = id => `#jogador-${id}`;
const ph = (t, s, right = '') => `<section class="ph"><div class="wrap"><div><h1>${t}</h1>${s ? `<p>${s}</p>` : ''}</div>${right}</div></section>`;

async function apiFetch(url, opts = {}) {
  const res = await fetch(url, {
    credentials: 'same-origin',
    headers: {'Content-Type': 'application/json', ...(opts.headers || {})},
    ...opts
  });
  let body = null;
  try { body = await res.json(); } catch (e) {}
  if (!res.ok) {
    const err = new Error((body && body.detail) || `Erro HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return body;
}

function rank(k, clubFilter = 'all') {
  let list = ST.filter(s => s.j > 0 || k === 'ovr');
  if (clubFilter !== 'all') list = list.filter(s => C[s.p.c].id === clubFilter);
  if (k === 'nota') list = list.filter(s => s.j >= 1 && s.nota > 0);
  if (k === 'sv') list = list.filter(s => s.p.pi === 0 || s.sv > 0);
  return list.slice().sort((a, b) => (b[k] - a[k]) || (b.nota - a.nota) || (b.j - a.j));
}

function findPlayerByNameAndClub(name, eaClubId) {
  if (!name) return null;
  const low = String(name).trim().toLowerCase();
  const sltClub = clubByEaId(eaClubId);
  if (sltClub) {
    const exact = PL.find(p => p.c === sltClub.i && (p.t.toLowerCase() === low || (p.playerName && p.playerName.toLowerCase() === low)));
    if (exact) return exact;
  }
  return PL.find(p => p.t.toLowerCase() === low) || null;
}

/* ---------- Tela de Bloqueio (Auth Gate) ---------- */
function authGate(title, subtitle, perks) {
  return `<section class="band"><div class="wrap"><div class="gate rv">
    <div class="gate-ico"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></div>
    <span class="tagp t-g" style="margin-bottom:10px">Área exclusiva para cadastrados</span>
    <h2>${title}</h2>
    <p>${subtitle}</p>
    <div class="gate-perks">${perks.map(([b, s]) => `<div><b>${b}</b><span class="mute">${s}</span></div>`).join('')}</div>
    <div class="cta" style="justify-content:center">
      <a class="btn gold" href="#cadastro">Criar conta grátis</a>
      <a class="btn ghost" href="#login">Já tenho conta · Entrar</a>
    </div>
    <p class="note">Informe sua EA ID no cadastro para vincular automaticamente ao seu clube no EA FC Pro Clubs.</p>
  </div></div></section>`;
}

/* ---------- Ingestao de dados reais ---------- */
function applyLeagueData(data) {
  UPDATED_AT = parseDate(data.updated_at);
  SUMMARY = data.summary || SUMMARY;
  const byId = new Map((data.clubs || []).map(c => [c.id, c]));
  C = BASE_CLUBS.map((b, i) => {
    const ec = byId.get(b.id);
    const acc = ['corinthians','santos','botafogo','vasco','atletico-mg'].includes(b.id) ? '#3a3f55' : b.c1;
    return {
      ...b, i,
      n: (ec && ec.found && ec.name) ? ec.name : (b.s + ' SLT'),
      acc,
      found: Boolean(ec && ec.found),
      eaId: ec && ec.ea_club_id != null ? Number(ec.ea_club_id) : null,
      stadium: ec && ec.details && ec.details.stadium ? ec.details.stadium : null,
      details: ec ? ec.details : null,
      overall: ec ? ec.overall : null,
      form: (ec && Array.isArray(ec.form)) ? ec.form : [],
      rawMembers: (ec && Array.isArray(ec.members)) ? ec.members : []
    };
  });

  PL = [];
  ST = [];
  C.forEach(c => {
    if (!c.found || !c.rawMembers.length) return;
    c.rawMembers.forEach((m, idx) => {
      const [pi, posFallback] = POS_MAP[String(m.position || '').toLowerCase()] || [4, 'MEI'];
      const pos = m.proPosCode || posFallback;
      const tag = m.name || m.playerName || `Jogador ${idx + 1}`;
      const id = PL.length;
      const p = {
        id, c: c.i, pi, pos, t: tag,
        playerName: m.playerName && m.playerName !== tag ? m.playerName : '',
        ovr: Number(m.overall) || 0,
        nation: m.nationCode || 'BR',
        height: Number(m.proHeight) || 0
      };
      PL.push(p);
      ST.push({
        p,
        j: Number(m.gamesPlayed) || 0,
        g: Number(m.goals) || 0,
        a: Number(m.assists) || 0,
        nota: Number(m.averageRating) || 0,
        mv: Number(m.manOfTheMatch) || 0,
        sv: Number(m.cleanSheetsGK) || 0,
        csDef: Number(m.cleanSheetsDef) || 0,
        ds: Number(m.tacklesMade) || 0,
        shotPct: Number(m.shotSuccessRate) || 0,
        tacklePct: Number(m.tackleSuccessRate) || 0,
        passes: Number(m.passesMade) || 0,
        passPct: Number(m.passSuccessRate) || 0,
        winRate: Number(m.winRate) || 0,
        ovr: Number(m.overall) || 0
      });
    });
  });

  MATCHES = (data.matches || []).map(m => ({...m, d: parseDate(m.timestamp), players: Array.isArray(m.players) ? m.players : []}));

  // Agrega eventos Opta reais das sumulas para enriquecer as cartinhas FUT
  PLAYER_EV = {};
  for (const m of MATCHES) {
    for (const lp of m.players) {
      const key = `${Number(lp.clubId)}:${String(lp.name || '').trim().toLowerCase()}`;
      const acc = PLAYER_EV[key] || (PLAYER_EV[key] = {games: 0, dribbles: 0, shots: 0, sot: 0, saves: 0, inter: 0, aerials: 0});
      acc.games += 1;
      acc.dribbles += Number(lp.dribblesCompleted) || 0;
      acc.shots += Number(lp.shots) || 0;
      acc.sot += Number(lp.shotsOnTarget) || 0;
      acc.saves += Number(lp.saves) || 0;
      acc.inter += Number(lp.interceptions) || 0;
      acc.aerials += (Number(lp.aerialDuelsWonAttacking) || 0) + (Number(lp.aerialDuelsWonDefending) || 0);
    }
  }

  TB = C.map(c => {
    const ov = c.overall || {};
    const v = Number(ov.wins) || 0, e = Number(ov.ties) || 0, d = Number(ov.losses) || 0;
    const j = Number(ov.gamesPlayed) || (v + e + d);
    const gp = Number(ov.goals) || 0, gc = Number(ov.goalsAgainst) || 0;
    return {c, j, v, e, d, gp, gc, sg: gp - gc, pts: v * 3 + e, sr: Number(ov.skillRating) || 0, f: c.form};
  }).sort((a, b) => (b.c.found - a.c.found) || (b.pts - a.pts) || (b.v - a.v) || (b.sg - a.sg) || (b.gp - a.gp) || a.c.s.localeCompare(b.c.s));

  const sltMap = new Map(C.map(c => [c.id, {c, j:0, v:0, e:0, d:0, gp:0, gc:0, sg:0, pts:0, sr:0, f:[]}]));
  MATCHES.filter(m => m.isSltMatch).slice().reverse().forEach(m => {
    const H = sltMap.get(m.homeSltId), A = sltMap.get(m.awaySltId);
    if (!H || !A) return;
    H.j++; A.j++; H.gp += m.homeGoals; H.gc += m.awayGoals; A.gp += m.awayGoals; A.gc += m.homeGoals;
    if (m.homeGoals > m.awayGoals) { H.v++; A.d++; H.f.push('v'); A.f.push('d'); }
    else if (m.homeGoals < m.awayGoals) { A.v++; H.d++; A.f.push('v'); H.f.push('d'); }
    else { H.e++; A.e++; H.f.push('e'); A.f.push('e'); }
  });
  TB_SLT = [...sltMap.values()].map(t => ({...t, pts: t.v * 3 + t.e, sg: t.gp - t.gc}))
    .sort((a, b) => (b.pts - a.pts) || (b.v - a.v) || (b.sg - a.sg) || (b.gp - a.gp) || a.c.s.localeCompare(b.c.s));

  AUTO_NEWS = buildRealNews();

  document.getElementById('strip').innerHTML = C.map(c =>
    `<a href="#clube-${c.id}" data-c="${c.id}">${badge(c, 20)}${esc(c.s)}${c.found ? '' : ' <span style="opacity:.5;font-size:11px">•</span>'}</a>`
  ).join('');
  document.getElementById('footNote').textContent =
    `Super Liga Talaricos · ${SUMMARY.clubs_connected}/${SUMMARY.clubs_total} clubes na EA FC · Sync: ${dtFull(UPDATED_AT)}`;
  LOADED = true;
  LOAD_ERR = null;
}

function allNews() {
  const fromDb = DB_NEWS.map(a => ({
    id: a.id,
    db_id: a.db_id,
    author_user_id: a.author_user_id,
    club_id: a.club_id,
    cat: a.category || 'Oficial SLT',
    t: a.title,
    sum: a.summary,
    d: parseDate(a.created_at),
    author: a.author_name || 'Talarico Romano',
    synced_talagram: true,
    cv: a.club_id && clubById(a.club_id)
      ? {club: clubById(a.club_id), lb: a.category, big: clubById(a.club_id).s, sm: a.author_name}
      : {logo: 1, lb: a.category || 'Oficial SLT', big: 'SLT News', sm: a.author_name},
    body: a.body
  }));
  return [...fromDb, ...AUTO_NEWS];
}

function buildRealNews() {
  const items = [];
  const lead = TB.find(t => t.c.found && t.j > 0);
  const topG = rank('g')[0];
  const topR = rank('nota')[0];
  const latest = MATCHES[0];
  const pending = C.filter(c => !c.found);

  if (lead) {
    const second = TB.find(t => t !== lead && t.c.found && t.j > 0);
    items.push({
      id: 'lider-' + lead.c.id, cat: 'Série A', author: 'Dados EA FC',
      t: `${lead.c.n} lidera o ranking da liga com ${lead.pts} pontos`,
      sum: `${lead.v} vitórias, ${lead.e} empates e ${lead.d} derrotas em ${lead.j} jogos registrados na EA FC.`,
      d: UPDATED_AT || new Date(),
      cv: {club: lead.c, lb: 'Líder EA', big: lead.c.s, sm: `${lead.pts} pontos`},
      body: [
        `Com base nos dados sincronizados da EA FC Pro Clubs, o ${lead.c.n} ocupa o topo da classificação com ${lead.pts} pontos em ${lead.j} jogos (${lead.v}V ${lead.e}E ${lead.d}D).`,
        `A equipe marcou ${lead.gp} gols e sofreu ${lead.gc} (saldo ${lead.sg > 0 ? '+' : ''}${lead.sg}), com Skill Rating de ${lead.sr || '—'}.`,
        second ? `Logo atrás aparece o ${second.c.n}, com ${second.pts} pontos em ${second.j} partidas.` : ''
      ].filter(Boolean)
    });
  }
  if (topG && topG.g > 0) {
    const club = C[topG.p.c];
    items.push({
      id: 'artilharia-' + topG.p.id, cat: 'Jogadores', author: 'Dados EA FC',
      t: `${topG.p.t} lidera a artilharia da SLT com ${topG.g} gols`,
      sum: `Atleta do ${club.n} soma ${topG.g} gols e ${topG.a} assistências em ${topG.j} jogos (nota média ${dec(topG.nota)}).`,
      d: UPDATED_AT || new Date(),
      cv: {p: topG.p, lb: 'Artilheiro', big: topG.p.t, sm: `${topG.g} gols`},
      body: [
        `${topG.p.t} (${club.n}) é o maior goleador entre os clubes da SLT sincronizados, com ${topG.g} gols em ${topG.j} jogos.`,
        `Além disso, contribuiu com ${topG.a} assistência(s) e mantém nota média ${dec(topG.nota)}.`
      ]
    });
  }
  if (latest) {
    const sltClub = clubById(latest.homeSltId) || clubById(latest.awaySltId);
    items.push({
      id: 'jogo-' + latest.matchId, cat: 'Partidas', author: 'Dados EA FC',
      t: `Último jogo: ${latest.homeName} ${latest.homeGoals} x ${latest.awayGoals} ${latest.awayName}`,
      sum: `Partida de ${MATCH_TYPE_LABEL[latest.matchType] || latest.matchType} disputada em ${dtFull(latest.d)}.`,
      d: latest.d || UPDATED_AT || new Date(),
      cv: sltClub ? {club: sltClub, lb: 'Último jogo', big: `${latest.homeGoals} – ${latest.awayGoals}`, sm: `${latest.homeName} x ${latest.awayName}`} : {logo: 1, lb: 'Partida', big: `${latest.homeGoals} – ${latest.awayGoals}`, sm: latest.homeName},
      body: [`Placar final na EA FC: ${latest.homeName} ${latest.homeGoals} x ${latest.awayGoals} ${latest.awayName}, disputada em ${dtFull(latest.d)}.`, `Confira a súmula completa na aba Série A.`]
    });
  }
  if (topR && topR.nota > 0) {
    const club = C[topR.p.c];
    items.push({
      id: 'nota-' + topR.p.id, cat: 'Destaques', author: 'Dados EA FC',
      t: `${topR.p.t} tem a maior nota média da liga: ${dec(topR.nota)}`,
      sum: `Em ${topR.j} jogos pelo ${club.n}, lidera o ranking geral de avaliações.`,
      d: UPDATED_AT || new Date(),
      cv: {p: topR.p, lb: 'Melhor nota', big: topR.p.t, sm: `nota ${dec(topR.nota)}`},
      body: [`${topR.p.t} (${club.n}) mantém média ${dec(topR.nota)} em ${topR.j} jogos, com ${topR.g} gol(s), ${topR.a} assistência(s) e ${topR.mv} prêmio(s) de Craque.`]
    });
  }
  items.push({
    id: 'status-ea-api', cat: 'Oficial SLT', author: 'Talarico Romano',
    t: `Integração EA FC: ${SUMMARY.clubs_connected} de ${SUMMARY.clubs_total} clubes conectados`,
    sum: pending.length ? `Aguardando 1º jogo na busca da EA: ${pending.map(c => c.n).join(', ')}.` : `Todos os 8 clubes oficiais estão sincronizados!`,
    d: UPDATED_AT || new Date(),
    cv: {logo: 1, lb: 'Oficial SLT', big: `${SUMMARY.clubs_connected}/${SUMMARY.clubs_total} Clubes`, sm: `${SUMMARY.players_total} jogadores`},
    body: [
      `Clubes conectados: ${C.filter(c => c.found).map(c => `${c.n} (ID ${c.eaId})`).join(', ') || 'nenhum'}.`,
      pending.length ? `Clubes pendentes: ${pending.map(c => c.n).join(', ')}. Assim que jogarem a primeira partida de liga (ou vincularem o Club ID), entram automaticamente.` : `Todos os clubes conectados!`
    ]
  });
  return items;
}

function renderAuthBar() {
  const bar = document.getElementById('authbar');
  if (!ME) {
    bar.innerHTML = `<a class="btn darkg sm" href="#login">Entrar</a><a class="btn gold sm" href="#cadastro">Cadastrar</a>`;
  } else {
    const mainTag = hasTag('ADMIN') ? 'ADMIN' : hasTag('PRESIDENTE') ? 'PRESIDENTE' : hasTag('STREAMER') ? 'STREAMER' : 'JOGADOR';
    bar.innerHTML = `
      <a class="upill" href="#meu-perfil" title="${esc(ME.display_name)}">${av(null, 26)}<span>${esc(ME.display_name)}</span>${hasTag('ADMIN') ? '' : rtag(mainTag)}</a>
      ${hasTag('ADMIN') ? `<a class="btn gold sm" href="#admin">Admin</a>` : ''}
      <button class="btn darkg sm" id="logoutBtn" type="button">Sair</button>`;
  }
}

/* ---------- Componentes compartilhados ---------- */
function tableHTML(full, rowsData) {
  const list = rowsData || (TABLE_SCOPE === 'slt' ? TB_SLT : TB);
  if (!list.some(t => t.j > 0) && TABLE_SCOPE === 'slt') {
    return `<div class="empty"><b>Nenhum confronto direto SLT x SLT registrado ainda</b>Assim que os clubes da SLT jogarem entre si no Pro Clubs, a tabela oficial será preenchida automaticamente.</div>`;
  }
  const rows = list.map((t, i) => `
    <tr class="${zone(i)}">
      <td>${i + 1}</td>
      <td class="cl">${cname(t.c, 26, !full)}${t.c.found ? '' : ' <span class="tagp t-warn" style="margin-left:6px;font-size:10px">pendente</span>'}</td>
      ${full
        ? `<td>${t.j}</td><td>${t.v}</td><td>${t.e}</td><td>${t.d}</td><td>${t.gp}</td><td>${t.gc}</td><td>${t.sg > 0 ? '+' : ''}${t.sg}</td><td>${form(t.f)}</td>`
        : `<td>${t.j}</td><td>${t.sg > 0 ? '+' : ''}${t.sg}</td><td>${form(t.f)}</td>`}
      <td class="pts">${t.pts}</td>
    </tr>`).join('');
  const hd = full ? '<th>J</th><th>V</th><th>E</th><th>D</th><th>GP</th><th>GC</th><th>SG</th><th>Últimos</th>' : '<th>J</th><th>SG</th><th>Últimos</th>';
  return `<div class="scroll"><table style="min-width:${full ? 740 : 460}px"><thead><tr><th>#</th><th class="cl">Clube</th>${hd}<th>Pts</th></tr></thead><tbody>${rows}</tbody></table></div>
  <div class="legend"><span>Top 4 vão à semifinal</span><span class="r">Últimos 2 jogam a repescagem</span></div>`;
}

function mrow(m) {
  const hLabel = m.homeSltId ? (clubById(m.homeSltId)?.s || m.homeName) : m.homeName;
  const aLabel = m.awaySltId ? (clubById(m.awaySltId)?.s || m.awayName) : m.awayName;
  return `<a class="m" href="#partida-${esc(m.matchId)}">
    <span class="t h"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(hLabel)}</span>${anyBadge(m.homeSltId, m.homeCrestUrl, m.homeName, 26)}</span>
    <span class="sc">${m.homeGoals}<i>–</i>${m.awayGoals}</span>
    <span class="t">${anyBadge(m.awaySltId, m.awayCrestUrl, m.awayName, 26)}<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(aLabel)}</span></span>
  </a>`;
}

function byDay(list) {
  if (!list.length) return `<div class="empty"><b>Nenhuma partida encontrada</b>Ajuste os filtros ou aguarde novas partidas sincronizadas da EA FC.</div>`;
  let out = '', last = '';
  for (const m of list) {
    const dayStr = dfmt(m.d);
    if (dayStr !== last) {
      out += `<p class="day">${dayStr}${m.isSltMatch ? ' · <span style="color:var(--pink)">SLT x SLT</span>' : ''}</p>`;
      last = dayStr;
    }
    out += mrow(m);
  }
  return out;
}

function rankList(k, n) {
  const L = rank(k).slice(0, n);
  if (!L.length) return `<p class="mute" style="padding:12px 0;font-size:14px">Sem registros nesta categoria ainda.</p>`;
  return L.map((s, i) => `<a class="rk" href="${plUrl(s.p.id)}">
    <span class="n">${i + 1}</span>${av(s.p, 40)}
    <span><b>${esc(s.p.t)}</b><small>${esc(C[s.p.c].s)} · ${s.p.pos}</small></span>
    <span class="v">${fmtV(k, s[k])}</span>
  </a>`).join('');
}

/* ---------- Engine de Cartinhas FIFA / FUT (porta fiel 540x820 GitFut) ---------- */
const clamp99 = n => Math.max(45, Math.min(99, Math.round(Number(n) || 60)));
const pad2 = v => typeof v === 'number' ? String(Math.round(v)).padStart(2, '0') : String(v);

function flagSVG(code) {
  const k = String(code || 'BR').toUpperCase();
  if (k === 'AR') return `<svg class="gf-flag" viewBox="0 0 30 20"><rect width="30" height="20" fill="#74acdf"/><rect y="6.6" width="30" height="6.8" fill="#fff"/><circle cx="15" cy="10" r="2.3" fill="#f6b40e"/></svg>`;
  if (k === 'PT') return `<svg class="gf-flag" viewBox="0 0 30 20"><rect width="30" height="20" fill="#da291c"/><rect width="12" height="20" fill="#046a38"/><circle cx="12" cy="10" r="3.6" fill="#ffdf00" stroke="#da291c" stroke-width="1"/></svg>`;
  if (k === 'ES') return `<svg class="gf-flag" viewBox="0 0 30 20"><rect width="30" height="20" fill="#aa151b"/><rect y="5" width="30" height="10" fill="#f1bf00"/></svg>`;
  if (k === 'FR') return `<svg class="gf-flag" viewBox="0 0 30 20"><rect width="10" height="20" fill="#002395"/><rect x="10" width="10" height="20" fill="#fff"/><rect x="20" width="10" height="20" fill="#ed2939"/></svg>`;
  if (k === 'IT') return `<svg class="gf-flag" viewBox="0 0 30 20"><rect width="10" height="20" fill="#009246"/><rect x="10" width="10" height="20" fill="#fff"/><rect x="20" width="10" height="20" fill="#ce2b37"/></svg>`;
  if (k === 'DE') return `<svg class="gf-flag" viewBox="0 0 30 20"><rect width="30" height="6.7" fill="#000"/><rect y="6.7" width="30" height="6.7" fill="#dd0000"/><rect y="13.4" width="30" height="6.6" fill="#ffce00"/></svg>`;
  if (k === 'UY') return `<svg class="gf-flag" viewBox="0 0 30 20"><rect width="30" height="20" fill="#fff"/><rect y="3" width="30" height="2.4" fill="#0038a8"/><rect y="8" width="30" height="2.4" fill="#0038a8"/><rect y="13" width="30" height="2.4" fill="#0038a8"/><rect y="17.5" width="30" height="2.5" fill="#0038a8"/><rect width="11" height="10.5" fill="#fff"/><circle cx="5.5" cy="5.2" r="2.6" fill="#fcd116"/></svg>`;
  if (k === 'CO') return `<svg class="gf-flag" viewBox="0 0 30 20"><rect width="30" height="10" fill="#fcd116"/><rect y="10" width="30" height="5" fill="#003893"/><rect y="15" width="30" height="5" fill="#ce1126"/></svg>`;
  if (k === 'GB') return `<svg class="gf-flag" viewBox="0 0 30 20"><rect width="30" height="20" fill="#012169"/><path d="M0 0L30 20M30 0L0 20" stroke="#fff" stroke-width="4"/><path d="M0 0L30 20M30 0L0 20" stroke="#c8102e" stroke-width="2"/><path d="M15 0V20M0 10H30" stroke="#fff" stroke-width="6"/><path d="M15 0V20M0 10H30" stroke="#c8102e" stroke-width="3.5"/></svg>`;
  if (k === 'US') return `<svg class="gf-flag" viewBox="0 0 30 20"><rect width="30" height="20" fill="#b22234"/><rect y="3" width="30" height="2.5" fill="#fff"/><rect y="8" width="30" height="2.5" fill="#fff"/><rect y="13" width="30" height="2.5" fill="#fff"/><rect y="17.5" width="30" height="2.5" fill="#fff"/><rect width="13" height="10.5" fill="#3c3b6e"/></svg>`;
  return `<svg class="gf-flag" viewBox="0 0 30 20"><rect width="30" height="20" fill="#009c3b"/><polygon points="15,2 27.5,10 15,18 2.5,10" fill="#ffdf00"/><circle cx="15" cy="10" r="4.6" fill="#002776"/><path d="M10.7 9.1Q15 7.4 19.3 10.6" fill="none" stroke="#fff" stroke-width="1.1"/></svg>`;
}

const GF_THEMES = {
  // Artes oficiais FC 27 (576x800, fundo transparente) baixadas do Futgraphics em assets/cards/fc27/
  toty:   {key:'toty',   label:'TOTY SLT',     bg:'assets/cards/fc27/hero.webp',      ink:'#ffffff', glow:'rgba(160,90,255,.6)',   dk:1},
  icon:   {key:'icon',   label:'ICON SLT',     bg:'assets/cards/fc27/icon.webp',      ink:'#3b2f12', glow:'rgba(243,213,128,.55)', dk:0},
  totw:   {key:'totw',   label:'TOTW SLT',     bg:'assets/cards/fc27/totw.webp',      ink:'#f3d27a', glow:'rgba(245,184,46,.52)',  dk:1},
  star:   {key:'star',   label:'CRAQUE SLT',   bg:'assets/cards/fc27/star.webp',      ink:'#2b1a02', glow:'rgba(255,170,40,.6)',   dk:0},
  gold:   {key:'gold',   label:'OURO RARO',    bg:'assets/cards/fc27/gold.webp',      ink:'#3a2b08', glow:'rgba(225,185,80,.55)',  dk:0},
  silver: {key:'silver', label:'PRATA RARA',   bg:'assets/cards/fc27/silver.webp',    ink:'#262c35', glow:'rgba(170,188,210,.52)', dk:0},
  bronze: {key:'bronze', label:'BRONZE RARO',  bg:'assets/cards/fc27/bronze.webp',    ink:'#3a2010', glow:'rgba(190,120,60,.48)',  dk:0},
  slt:    {key:'slt',    label:'FREE AGENT',   bg:'assets/cards/fc27/champions.webp', ink:'#ffffff', glow:'rgba(220,60,60,.5)',    dk:1}
};

const GF_PLAYSTYLES = [
  ['',      'Nenhum',          ''],
  ['fin',   'Chute Colocado+', 'M12 4l2.2 5.4L20 10l-4.4 3.8 1.4 5.7L12 16.4 7 19.5l1.4-5.7L4 10l5.8-.6z'],
  ['pass',  'Passe Incisivo+', 'M5 12h13M13 6l6 6-6 6'],
  ['tiki',  'Tiki-Taka+',      'M7 17a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm10-6a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm0 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'],
  ['def',   'Antecipação+',    'M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z'],
  ['gk',    'Reflexo GK+',     'M4 14c0-5 3.6-9 8-9s8 4 8 9M8 14v5M16 14v5M12 12v7']
];

function playstyleSVG(key) {
  const ps = GF_PLAYSTYLES.find(x => x[0] === key);
  if (!ps || !ps[2]) return '';
  return `<div class="gf-ps" title="PlayStyle+ ${esc(ps[1])}"><svg viewBox="0 0 44 44" aria-hidden="true">
    <defs><linearGradient id="psg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fff4b8"/><stop offset="50%" stop-color="#f5b82e"/><stop offset="100%" stop-color="#9e6b08"/></linearGradient></defs>
    <polygon points="22,2 41,13 41,31 22,42 3,31 3,13" fill="#0b1228" stroke="url(#psg)" stroke-width="2.6"/>
    <g transform="translate(10,10)" fill="none" stroke="#ffd873" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${ps[2]}"/></g>
    <text x="34" y="13" font-family="sans-serif" font-weight="900" font-size="11" fill="#fff4b8">+</text>
  </svg></div>`;
}

function futTierFor(ovr, nota, mv, isFreeAgent) {
  if (isFreeAgent && !ovr) return GF_THEMES.slt;
  if (ovr >= 88 || (nota >= 8.4 && mv >= 5)) return GF_THEMES.icon;
  if (ovr >= 85 || nota >= 8.1 || mv >= 4) return GF_THEMES.toty;
  if (mv >= 3) return GF_THEMES.star;
  if (ovr >= 80 || nota >= 7.5) return GF_THEMES.totw;
  if (ovr >= 75) return GF_THEMES.gold;
  if (ovr >= 65) return GF_THEMES.silver;
  return GF_THEMES.bronze;
}

function autoPlaystyleFor(s, pos) {
  if (pos === 'GOL' || s.p?.pi === 0) return s.sv >= 2 ? 'gk' : '';
  if (s.g >= 10) return 'fin';
  if (s.a >= 6) return 'pass';
  if (s.ds >= 15) return 'def';
  if (s.nota >= 8.0) return 'tiki';
  return '';
}

function futArchetype(s, pos) {
  const j = Math.max(1, s.j || 1);
  if (pos === 'GOL' || s.p?.pi === 0) return s.sv >= 2 ? 'MURALHA' : 'GOLEIRO';
  if (s.g >= 12 || (s.g / j) >= 1.1) return 'MATADOR';
  if (s.mv >= 3) return 'DECISIVO';
  if ((s.a / j) >= 0.65) return 'MAESTRO';
  if ((s.passPct || 0) >= 82 && s.passes >= 40) return 'REGISTA';
  if ((s.ds / j) >= 2.2) return 'XERIFE';
  if (['ATA','SA','PD','PE'].includes(pos)) return 'ARTILHEIRO';
  if (['MEI','MD','ME'].includes(pos)) return 'ARMADOR';
  if (['MC','VOL'].includes(pos)) return 'MOTORZINHO';
  if (['ZAG','LD','LE','AD','AE'].includes(pos)) return 'DEFENSOR';
  return 'PRO CLUBS';
}

function buildFutCardFromPlayer(s) {
  const p = s.p, c = C[p.c];
  const j = Math.max(1, s.j || 1);
  const ev = PLAYER_EV[`${c.eaId}:${p.t.trim().toLowerCase()}`] || {games: 0, dribbles: 0, shots: 0, sot: 0, saves: 0, inter: 0, aerials: 0};
  const evG = Math.max(1, ev.games || 1);
  const isGK = p.pi === 0 || p.pos === 'GOL';
  const isDef = p.pi === 1 || ['ZAG','LD','LE','AD','AE','VOL'].includes(p.pos);
  const isAtt = p.pi === 6 || ['ATA','SA','PD','PE'].includes(p.pos);
  const base = s.ovr || 72;
  const h = p.height || 178;

  // Ordem horizontal oficial EA FC 25/26/27 (FUTBIN / FUT.GG / FUTWIZ): RIT FIN PAS DRI DEF FIS
  const rit = clamp99(base + (isAtt ? 5 : isDef ? -1 : 2) + (182 - h) * 0.25 + (s.nota - 7) * 2);
  const fin = clamp99(base + (isAtt ? 6 : isDef ? -16 : -2) + (s.g / j) * 7 + ((s.shotPct || 35) - 35) * 0.2);
  const pas = clamp99(base + (isDef ? -4 : 3) + ((s.passPct || 75) - 72) * 0.45 + (s.a / j) * 8);
  const dri = clamp99(base + (isAtt ? 4 : isDef ? -10 : 3) + (s.nota - 7) * 3.5 + Math.min(8, (ev.dribbles / evG) * 1.6));
  const def = clamp99(base + (isDef ? 7 : isAtt ? -28 : -8) + (s.ds / j) * 4.5 + ((s.tacklePct || 50) - 50) * 0.18 + (ev.inter / evG) * 2);
  const fis = clamp99(base + (isDef ? 5 : -2) + (h - 175) * 0.35 + Math.min(8, (ev.aerials / evG) * 2) + Math.min(5, s.j * 0.25));

  const futStats = isGK ? [
    [clamp99(base + (s.nota - 6.8) * 3.5 + (ev.saves / evG) * 2), 'ELG'],
    [clamp99(base + s.sv * 2.5 + (s.winRate - 50) * 0.12), 'MAN'],
    [clamp99(base - 4 + (s.passPct - 65) * 0.35), 'CHU'],
    [clamp99(base + 2 + (s.nota - 6.5) * 4), 'REF'],
    [clamp99(Math.min(78, 52 + (195 - h) * 0.6 + (s.winRate - 45) * 0.15)), 'VEL'],
    [clamp99(base + 1 + s.sv * 2 + (s.nota - 6.5) * 2.5), 'POS']
  ] : [
    [rit, 'RIT'], [fin, 'FIN'], [pas, 'PAS'], [dri, 'DRI'], [def, 'DEF'], [fis, 'FIS']
  ];

  const realStats = isGK ? [
    [String(s.sv), 'SG'], [String(ev.saves || 0), 'DEF'], [dec(s.nota), 'NOT'],
    [`${s.passPct}%`, 'PAS'], [String(s.j), 'JOG'], [`${s.winRate}%`, 'VIT']
  ] : [
    [String(s.g), 'GOL'], [String(s.a), 'ASS'], [dec(s.nota), 'NOT'],
    [`${s.passPct}%`, 'PAS'], [`${s.shotPct || 0}%`, 'FIN'], [String(s.ds), 'DES']
  ];

  const tier = futTierFor(s.ovr, s.nota, s.mv, false);
  const arch = futArchetype(s, p.pos);
  const hLabel = p.height ? ` · ${(p.height / 100).toFixed(2).replace('.', ',')}m` : '';
  return {
    id: `pl-${p.id}`,
    playerId: p.id,
    href: plUrl(p.id),
    name: p.t,
    sub: `${arch}${hLabel}`,
    ovr: s.ovr || Math.round((s.nota || 7) * 10),
    pos: p.pos,
    nation: p.nation || 'BR',
    club: c,
    crestSrc: `assets/escudos/${c.id}.png`,
    avatarUrl: resolveAvatar(p),
    playstyle: autoPlaystyleFor(s, p.pos),
    tier,
    futStats,
    realStats,
    nota: s.nota,
    g: s.g,
    a: s.a,
    j: s.j,
    mv: s.mv
  };
}

function buildFutCardFromMe() {
  if (!ME) return null;
  const linkedPl = ME.ea_id ? PL.find(p => p.t.trim().toLowerCase() === ME.ea_id.trim().toLowerCase()) : null;
  if (linkedPl) {
    const base = buildFutCardFromPlayer(ST[linkedPl.id]);
    const myClub = ME.club_id ? clubById(ME.club_id) : base.club;
    return {
      ...base,
      id: 'me-card',
      href: null,
      name: ME.display_name || base.name,
      pos: (ME.positions && ME.positions[0]) || base.pos,
      club: myClub,
      crestSrc: myClub ? `assets/escudos/${myClub.id}.png` : 'assets/logo.webp'
    };
  }
  const myClub = ME.club_id ? clubById(ME.club_id) : null;
  const pos = (ME.positions && ME.positions[0]) || 'MEI';
  const eaMem = ME_EA && ME_EA.member ? ME_EA.member : null;
  const ovr = eaMem ? (Number(eaMem.overall) || 0) : 0;
  const tier = futTierFor(ovr, eaMem ? Number(eaMem.averageRating) : 0, eaMem ? Number(eaMem.manOfTheMatch) : 0, !myClub);
  const isGK = pos === 'GOL';
  const futStats = isGK
    ? [['--','ELG'],['--','MAN'],['--','CHU'],['--','REF'],['--','VEL'],['--','POS']]
    : [['--','RIT'],['--','FIN'],['--','PAS'],['--','DRI'],['--','DEF'],['--','FIS']];
  const realStats = eaMem
    ? [[String(eaMem.goals || 0),'GOL'],[String(eaMem.assists || 0),'ASS'],[dec(eaMem.averageRating || 0),'NOT'],[`${eaMem.passSuccessRate || 0}%`,'PAS'],[`${eaMem.shotSuccessRate || 0}%`,'FIN'],[String(eaMem.tacklesMade || 0),'DES']]
    : [['0','GOL'],['0','ASS'],['--','NOT'],['--','PAS'],['--','FIN'],['0','DES']];
  return {
    id: 'me-card',
    playerId: null,
    href: null,
    name: ME.display_name || ME.talagram_handle || 'JOGADOR SLT',
    sub: `${myClub ? myClub.sh : 'FREE AGENT'}${ME.height ? ` · ${ME.height}` : ''}`,
    ovr: ovr || 'SLT',
    pos,
    nation: 'BR',
    club: myClub,
    crestSrc: myClub ? `assets/escudos/${myClub.id}.png` : 'assets/logo.webp',
    avatarUrl: (ME && ME.avatar_url) || resolveAvatar(ME),
    playstyle: '',
    tier,
    futStats,
    realStats,
    nota: eaMem ? Number(eaMem.averageRating) || 0 : 0,
    g: eaMem ? Number(eaMem.goals) || 0 : 0,
    a: eaMem ? Number(eaMem.assists) || 0 : 0,
    j: eaMem ? Number(eaMem.gamesPlayed) || 0 : 0,
    mv: eaMem ? Number(eaMem.manOfTheMatch) || 0 : 0
  };
}

function futCardHTML(card, opts = {}) {
  const t = card.tier;
  const mode = opts.mode || CARD_MODE;
  const stats = mode === 'real' ? card.realStats : card.futStats;
  const tag = card.href && !opts.noLink ? 'a' : 'div';
  const hrefAttr = card.href && !opts.noLink ? ` href="${card.href}"` : '';
  const cls = `gf-card${opts.lg ? ' lg' : ''}${opts.hoverable ? ' hoverable' : ''}${opts.rv ? ' rv' : ''}`;
  const dispName = String(card.name || '');
  const isLong = dispName.length > 11;

  return `<${tag} class="${cls}"${hrefAttr} style="--gf-glow:${t.glow};${opts.i != null ? `--i:${opts.i}` : ''}" data-fut-id="${esc(card.id)}">
    <img class="gf-bg" src="${esc(t.bg)}" alt="" aria-hidden="true">

    <div class="gf-av-mask" style="-webkit-mask-image:url('${esc(t.bg)}');mask-image:url('${esc(t.bg)}')">
      <div class="gf-av-box">
        <div class="gf-av-b2">
          <div class="gf-av-b3">
            <img class="gf-sil${!card.avatarUrl && t.dk ? ' dk' : ''}" src="${esc(card.avatarUrl || 'assets/cards/silhouette.png')}" alt="${esc(card.name)}" loading="lazy">
          </div>
        </div>
      </div>
    </div>

    ${card.playstyle ? playstyleSVG(card.playstyle) : ''}

    <div class="gf-ovr" style="color:${t.ink}">${esc(pad2(card.ovr))}</div>
    <div class="gf-pos" style="color:${t.ink}">${esc(card.pos)}</div>

    <div class="gf-name${isLong ? ' sm' : ''}" style="color:${t.ink}">${esc(dispName)}</div>
    <div class="gf-sep" style="background:${t.ink}"></div>

    <div class="gf-hstats">
      ${stats.map(([val, lab]) => {
        const sVal = pad2(val);
        return `<div class="gf-hst">
          <span class="gf-hsl" style="color:${t.ink}">${esc(lab)}</span>
          <span class="gf-hsv${String(sVal).length > 2 ? ' sm' : ''}" style="color:${t.ink}">${esc(sVal)}</span>
        </div>`;
      }).join('')}
    </div>

    <div class="gf-badges">
      ${flagSVG(card.nation)}
      <img class="gf-lglogo" src="assets/logo.webp" alt="SLT Clubs" loading="lazy">
      <img class="gf-crest" src="${esc(card.crestSrc)}" alt="${esc(card.club ? card.club.s : 'SLT')}" loading="lazy">
    </div>

    <div class="gf-glare" style="-webkit-mask-image:url('${esc(t.bg)}');mask-image:url('${esc(t.bg)}')"></div>
  </${tag}>`;
}

async function renderFutCardCanvas(card, modeOverride) {
  // Mesma geometria do CSS (medidas do FUTBIN FC 27), arte 576x800, exporta em 2x
  const W = 576, H = 800, sc = 2;
  const canvas = document.createElement('canvas');
  canvas.width = W * sc; canvas.height = H * sc;
  const ctx = canvas.getContext('2d');
  ctx.scale(sc, sc);
  const t = card.tier;
  const loadImg = src => new Promise((res, rej) => {
    const im = new Image(); im.crossOrigin = 'anonymous';
    im.onload = () => res(im); im.onerror = rej; im.src = src;
  });
  await document.fonts.ready;

  let bgImg = null;
  try { bgImg = await loadImg(t.bg); ctx.drawImage(bgImg, 0, 0, W, H); } catch (e) {}

  // Foto / silhueta: caixa x22 y17.6 w64.3 h46.3, encostada embaixo, fade na base, recortada pela arte
  try {
    const silImg = await loadImg(card.avatarUrl || 'assets/cards/silhouette.png');
    const boxX = W * 0.22, boxY = H * 0.176, boxW = W * 0.643, boxH = H * 0.463;
    const r = Math.min(boxW / silImg.width, boxH / silImg.height);
    const dw = silImg.width * r, dh = silImg.height * r;
    const inner = document.createElement('canvas'); inner.width = W; inner.height = H;
    const ic = inner.getContext('2d');
    if (!card.avatarUrl && t.dk) ic.filter = 'brightness(1.36) contrast(1.06)';
    ic.drawImage(silImg, boxX + (boxW - dw) / 2, boxY + boxH - dh, dw, dh);
    ic.filter = 'none';
    ic.globalCompositeOperation = 'destination-in';
    const fade = ic.createLinearGradient(0, boxY, 0, boxY + boxH);
    fade.addColorStop(0, '#000'); fade.addColorStop(0.82, '#000'); fade.addColorStop(1, 'rgba(0,0,0,0)');
    ic.fillStyle = fade; ic.fillRect(0, 0, W, H);
    if (bgImg) { ic.globalCompositeOperation = 'destination-in'; ic.drawImage(bgImg, 0, 0, W, H); }
    ctx.drawImage(inner, 0, 0);
  } catch (e) {}

  if (card.playstyle) {
    const ps = GF_PLAYSTYLES.find(x => x[0] === card.playstyle);
    if (ps && ps[2]) {
      const psSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 44 44"><polygon points="22,2 41,13 41,31 22,42 3,31 3,13" fill="#0b1228" stroke="#f5b82e" stroke-width="2.6"/><g transform="translate(10,10)" fill="none" stroke="#ffd873" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${ps[2]}"/></g></svg>`;
      try { const im = await loadImg('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(psSvg)); ctx.drawImage(im, W * 0.04, H * 0.514, W * 0.12, W * 0.12); } catch (e) {}
    }
  }

  const fs = k => W * k / 100; // cqw -> px
  ctx.fillStyle = t.ink; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  ctx.font = `700 ${fs(11.9)}px 'DINPro Cond Bold', sans-serif`;
  ctx.fillText(pad2(card.ovr), W * 0.2365, H * 0.223);
  ctx.font = `500 ${fs(5.57)}px 'DINPro Cond Medium', sans-serif`;
  ctx.fillText(String(card.pos), W * 0.2365, H * 0.301);

  const name = String(card.name || '');
  ctx.font = `500 ${fs(name.length > 11 ? 7.2 : 8.36)}px 'DINPro Cond Medium', sans-serif`;
  ctx.fillText(name, W * 0.5, H * (name.length > 11 ? 0.647 : 0.642), W * 0.78);

  const mode = modeOverride || CARD_MODE;
  const stats = mode === 'real' ? card.realStats : card.futStats;
  const colW = W * 0.746 / 6;
  stats.forEach(([val, lab], i) => {
    const cx = W * 0.127 + colW * (i + 0.5), v = String(pad2(val));
    ctx.font = `400 ${fs(5.15)}px 'DINPro Cond', sans-serif`;
    ctx.fillText(String(lab), cx, H * 0.714);
    ctx.font = `500 ${fs(v.length > 2 ? 5.6 : 6.68)}px 'DINPro Cond Medium', sans-serif`;
    ctx.fillText(v, cx, H * 0.759);
  });

  // Nação · liga (logo SLT) · clube: 3 x 8.7% com 1.3% de espaço, centro em 50%, y 81.5%
  const bw = W * 0.087, gap = W * 0.013, bx = W * 0.5 - (bw * 3 + gap * 2) / 2, by = H * 0.815, bh = H * 0.063;
  try {
    const raw = flagSVG(card.nation).replace('<svg class="gf-flag"', '<svg xmlns="http://www.w3.org/2000/svg"');
    const im = await loadImg('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(raw));
    const fh = bw * 2 / 3; ctx.drawImage(im, bx, by + (bh - fh) / 2, bw, fh);
  } catch (e) {}
  try {
    const im = await loadImg('assets/logo.webp');
    ctx.save(); ctx.beginPath(); ctx.arc(bx + bw * 1.5 + gap, by + bh / 2, bw / 2, 0, Math.PI * 2); ctx.clip();
    ctx.drawImage(im, bx + bw + gap, by + bh / 2 - bw / 2, bw, bw); ctx.restore();
  } catch (e) {}
  try {
    const im = await loadImg(card.crestSrc);
    const r = Math.min(bw / im.width, bw / im.height), dw = im.width * r, dh = im.height * r;
    ctx.drawImage(im, bx + (bw + gap) * 2 + (bw - dw) / 2, by + bh / 2 - dh / 2, dw, dh);
  } catch (e) {}
  return canvas;
}

async function downloadFutCardPNG(card, modeOverride) {
  const canvas = await renderFutCardCanvas(card, modeOverride);
  const a = document.createElement('a');
  a.download = `slt-fc-${String(card.name || 'jogador').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
  a.href = canvas.toDataURL('image/png');
  a.click();
  showToast('Cartinha PNG baixada em alta resolução!');
}

async function publishCardImageToTalaGram(card, modeOverride) {
  if (!ME) { location.hash = '#login'; return; }
  showToast('Gerando imagem HD da carta...');
  try {
    const canvas = await renderFutCardCanvas(card, modeOverride);
    const blob = await new Promise(res => canvas.toBlob(res, 'image/png'));
    const fd = new FormData();
    fd.append('file', blob, `carta-${String(card.name || 'slt').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`);
    const res = await fetch('/api/uploads', {method: 'POST', credentials: 'same-origin', body: fd});
    const body = await res.json();
    if (!res.ok) throw new Error(body.detail || 'Erro ao enviar carta');
    X_MEDIA_URL = body.url;
    X_MEDIA_KIND = 'image';
    X_URL_OPEN = false;
    const clubTxt = card.club ? card.club.n : 'Free Agent';
    X_DRAFT = `🃏 Carta Oficial SLT Clubs — ${card.name} (${card.pos} · OVR ${card.ovr} · ${clubTxt}) #CardSLT #SérieASLT`;
    location.hash = '#talagram';
    await route(false);
    showToast('Carta anexada! Agora é só clicar em Postar.');
  } catch (err) {
    showToast(err.message || 'Erro ao publicar carta');
  }
}

const pcard = (s, i, line) => {
  const card = buildFutCardFromPlayer(s);
  return `<div class="fut-wrap rv" style="--i:${i}">
    ${futCardHTML(card)}
    <div class="fut-cap">${line}</div>
  </div>`;
};

function ncover(n) {
  const v = n.cv || {};
  if (v.logo) return `<div class="ncv" style="--a:#2b1d5c"><img class="lg" src="assets/logo.webp" alt=""><span class="lb">${esc(v.lb)}</span><span class="big">${esc(v.big)}<small>${esc(v.sm)}</small></span></div>`;
  if (v.club) return `<div class="ncv" style="--a:${v.club.acc}"><span class="bdg">${badge(v.club, 110)}</span><span class="lb">${esc(v.lb)}</span><span class="big">${esc(v.big)}<small>${esc(v.sm)}</small></span></div>`;
  if (v.p) return `<div class="ncv" style="--a:${C[v.p.c].acc}">${av(v.p, 200)}<span class="lb">${esc(v.lb)}</span><span class="big">${esc(v.big)}<small>${esc(v.sm)}</small></span></div>`;
  return `<div class="ncv" style="--a:#2b1d5c"><img class="lg" src="assets/logo.webp" alt=""></div>`;
}
const ncard = (n, i) => `<a class="na rv" style="--i:${i || 0}" href="#noticia-${esc(n.id)}">${ncover(n)}<span class="meta"><span class="tagp t-g">${esc(n.cat)}</span>${dfmt(n.d)}</span><h3>${esc(n.t)}</h3><p>${esc(n.sum)}</p></a>`;
const nside = n => `<a class="na" href="#noticia-${esc(n.id)}">${ncover(n)}<span><span class="meta"><span class="tagp t-g">${esc(n.cat)}</span>${dfmt(n.d)}</span><h3>${esc(n.t)}</h3></span></a>`;

function ticker() {
  if (!MATCHES.length) return '';
  const items = MATCHES.slice(0, 12).map(m => {
    const h = m.homeSltId ? (clubById(m.homeSltId)?.sh || m.homeName) : m.homeName;
    const a = m.awaySltId ? (clubById(m.awaySltId)?.sh || m.awayName) : m.awayName;
    return `<a href="#partida-${esc(m.matchId)}">${anyBadge(m.homeSltId, m.homeCrestUrl, m.homeName, 20)}${esc(h)} <b>${m.homeGoals} – ${m.awayGoals}</b> ${esc(a)}${anyBadge(m.awaySltId, m.awayCrestUrl, m.awayName, 20)}<span class="mute">${dfmt(m.d)}</span></a>`;
  }).join('');
  return `<div class="tick" aria-label="Últimos placares reais"><div class="tk">${items}${items}</div></div>`;
}

/* ---------- Páginas ---------- */
function home() {
  const lead = TB.find(t => t.c.found && t.j > 0) || TB[0];
  const topG = rank('g')[0];
  const totalGols = TB.reduce((s, t) => s + t.gp, 0);
  const topPlayers = rank('nota').slice(0, 4);
  const newsList = allNews();

  return `<section class="hero">
  <svg class="circ" viewBox="0 0 1200 560" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <g fill="none" stroke="#f5b82e" stroke-width="2" opacity=".2"><path d="M0 110H210L260 160H400"/><path d="M0 300H130L180 250H290"/><path d="M0 470H250L300 420H370"/><path d="M1200 80H990L940 130H830"/><path d="M1200 270H1070L1020 320H910"/><path d="M1200 470H1030L980 420H880"/></g>
    <g fill="none" stroke="#ffd873" stroke-width="2.4" opacity=".55"><path class="fl" d="M0 110H210L260 160H400"/><path class="fl" d="M1200 270H1070L1020 320H910"/><path class="fl" d="M0 470H250L300 420H370"/></g>
    <g fill="#f5b82e" opacity=".55"><circle cx="400" cy="160" r="5"/><circle cx="290" cy="250" r="5"/><circle cx="370" cy="420" r="5"/><circle cx="830" cy="130" r="5"/><circle cx="910" cy="320" r="5"/><circle cx="880" cy="420" r="5"/></g>
    <g fill="none" stroke="#f24976" stroke-width="2" opacity=".3"><path d="M0 200H90L130 160H200"/><path d="M1200 180H1110L1070 220H1000"/></g>
  </svg>
  <div class="wrap dark">
    <div>
      <span class="livepill rv"><span class="dot"></span>EA FC Pro Clubs · ${SUMMARY.clubs_connected}/${SUMMARY.clubs_total} clubes conectados</span>
      <h1 class="rv" style="--i:1">Super Liga Talaricos</h1>
      <p class="lead rv" style="--i:2">Plataforma oficial da SLT Clubs: Série A, Copa SLT, Supercopa do Brasil, súmulas em tempo real da EA FC, Mercado de Free Agents e Comunidade TalaGram.</p>
      <div class="cta rv" style="--i:3">
        ${ME
          ? `<a class="btn gold" href="#talagram">Abrir TalaGram</a><a class="btn ghost" href="#meu-perfil">Meu Card FIFA</a>`
          : `<a class="btn gold" href="#cadastro">Criar minha conta</a><a class="btn ghost" href="#comunidade">Comunidade & Inscrição</a>`}
      </div>
      <div class="figs rv" style="--i:4">
        ${lead ? `<a class="fig" href="#clube-${lead.c.id}"><b>${badge(lead.c, 26)}${lead.c.sh}</b><span>Líder · ${lead.pts} pts</span></a>` : `<div class="fig"><b>—</b><span>Líder</span></div>`}
        ${topG ? `<a class="fig" href="${plUrl(topG.p.id)}"><b style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(topG.p.t)}</b><span>Artilheiro · ${topG.g} gols</span></a>` : `<div class="fig"><b>—</b><span>Artilheiro</span></div>`}
        <div class="fig"><b class="big cu" data-n="${MATCHES.length}">${MATCHES.length}</b><span>Partidas registradas</span></div>
        <div class="fig"><b class="big cu" data-n="${totalGols}">${totalGols}</b><span>Gols dos clubes SLT</span></div>
      </div>
    </div>
    <div class="crest"><div class="rays"></div><img src="assets/logo.webp" alt="Escudo da Super Liga Talaricos"></div>
  </div></section>
  ${ticker()}
  ${tvHomePreview()}
  <section class="band"><div class="wrap grid2">
    <div class="panel rv"><div class="head"><h3>Classificação SLT x SLT</h3><a class="more" href="#serie-a">Tabela completa</a></div>${tableHTML(false, TB_SLT)}</div>
    <div class="panel rv" style="--i:1"><div class="head"><h3>Últimos confrontos SLT x SLT</h3><a class="more" href="#serie-a">Ver todos (${MATCHES.filter(m => m.isSltMatch).length})</a></div>${byDay(MATCHES.filter(m => m.isSltMatch).slice(0, 8))}</div>
  </div></section>
  <section class="band alt"><div class="wrap">
    <div class="head rv"><h2>Destaques da liga · Cartas SLT</h2><a class="more" href="#jogadores">Ver todas as ${PL.length} cartas</a></div>
    ${topPlayers.length ? `<div class="futs">${topPlayers.map((s, i) => pcard(s, i, `<span><strong>${s.g}</strong> gols · <strong>${s.a}</strong> assist.</span><span>Nota <strong>${dec(s.nota)}</strong></span>`)).join('')}</div>` : `<div class="empty"><b>Nenhum jogador sincronizado ainda</b></div>`}
  </div></section>
  ${!ME ? `<section class="band"><div class="wrap"><div class="panel" style="display:flex;flex-wrap:wrap;gap:16px;align-items:center;justify-content:space-between;border-color:color-mix(in srgb,var(--G) 55%,var(--line))">
    <div><h3>Faça parte da Comunidade SLT (TalaGram)</h3><p class="mute">Crie sua conta grátis, informe sua EA ID para sincronizar automaticamente ao seu clube, personalize seu Card FIFA e acesse o Mercado e o chat da SLT TV.</p></div>
    <div class="cta"><a class="btn gold" href="#cadastro">Cadastrar agora</a><a class="btn ghost" href="#login">Entrar</a></div>
  </div></div></section>` : ''}
  <section class="band alt"><div class="wrap">
    <div class="head rv"><h2>News · SLT Clubs</h2><a class="more" href="#news">Todas as notícias</a></div>
    ${newsList.length ? `<div class="nfeat"><div class="rv" style="--i:1">${ncard(newsList[0])}</div><div class="side rv" style="--i:2">${newsList.slice(1, 4).map(nside).join('')}</div></div>` : ''}
  </div></section>`;
}

function seriea() {
  let filtered = MATCHES;
  if (MATCH_CLUB !== 'all') filtered = filtered.filter(m => m.homeSltId === MATCH_CLUB || m.awaySltId === MATCH_CLUB);
  if (MATCH_TYPE === 'slt') filtered = filtered.filter(m => m.isSltMatch);
  else if (MATCH_TYPE !== 'all') filtered = filtered.filter(m => m.matchType === MATCH_TYPE);

  const scopeSeg = `<div class="seg">
    <button data-tscope="slt" class="${TABLE_SCOPE === 'slt' ? 'on' : ''}">Confrontos SLT x SLT</button>
    <button data-tscope="ea" class="${TABLE_SCOPE === 'ea' ? 'on' : ''}">Geral EA FC</button>
  </div>`;

  const sltCount = MATCHES.filter(m => m.isSltMatch).length;
  const friendlyCount = MATCHES.filter(m => m.matchType === 'friendlyMatch').length;

  return ph('Série A · Temporada 1', `${SUMMARY.clubs_connected} de ${SUMMARY.clubs_total} clubes conectados · ${sltCount} confrontos SLT x SLT registrados`, scopeSeg) + `<section class="band"><div class="wrap grid2">
    <div class="panel rv"><h3>${TABLE_SCOPE === 'slt' ? 'Tabela · Confrontos SLT x SLT' : 'Classificação · Desempenho Geral EA FC'}</h3>${tableHTML(true)}</div>
    <div class="panel rv" style="--i:1">
      <h3>Partidas (${filtered.length})</h3>
      <div class="chips" style="margin-bottom:8px">
        <button class="chip${MATCH_CLUB === 'all' ? ' on' : ''}" data-mclub="all">Todos</button>
        ${C.map(c => `<button class="chip${MATCH_CLUB === c.id ? ' on' : ''}" data-mclub="${c.id}">${esc(c.sh)}</button>`).join('')}
      </div>
      <div class="chips" style="margin-bottom:10px">
        ${[['slt','SLT x SLT'],['leagueMatch','Liga (Geral)'],['playoffMatch','Playoffs'],['all','Todas']].map(([k, lab]) =>
          `<button class="chip${MATCH_TYPE === k ? ' on' : ''}" data-mtype="${k}">${lab}</button>`
        ).join('')}
        <a class="chip" href="#amistosos" style="text-decoration:none">Amistosos (${friendlyCount}) →</a>
      </div>
      <div style="max-height:640px;overflow-y:auto;padding-right:4px">${byDay(filtered)}</div>
    </div>
  </div></section>`;
}

function amistosos() {
  const allFriendly = MATCHES.filter(m => m.matchType === 'friendlyMatch');
  const sltFriendly = allFriendly.filter(m => m.isSltMatch);
  let filtered = AMISTOSO_SCOPE === 'slt' ? sltFriendly : allFriendly;
  if (AMISTOSO_CLUB !== 'all') filtered = filtered.filter(m => m.homeSltId === AMISTOSO_CLUB || m.awaySltId === AMISTOSO_CLUB);

  const totalGoals = filtered.reduce((acc, m) => acc + (Number(m.homeGoals) || 0) + (Number(m.awayGoals) || 0), 0);
  const avgGoals = filtered.length ? (totalGoals / filtered.length).toFixed(2) : '0.00';

  const fMap = new Map(C.map(c => [c.id, {c, j:0, v:0, e:0, d:0, gp:0, gc:0, sg:0, pts:0, sr:0, f:[]}]));
  sltFriendly.slice().reverse().forEach(m => {
    const H = fMap.get(m.homeSltId), A = fMap.get(m.awaySltId);
    if (!H || !A) return;
    H.j++; A.j++; H.gp += m.homeGoals; H.gc += m.awayGoals; A.gp += m.awayGoals; A.gc += m.homeGoals;
    if (m.homeGoals > m.awayGoals) { H.v++; A.d++; H.f.push('v'); A.f.push('d'); }
    else if (m.homeGoals < m.awayGoals) { A.v++; H.d++; A.f.push('v'); H.f.push('d'); }
    else { H.e++; A.e++; H.f.push('e'); A.f.push('e'); }
  });
  const fTable = [...fMap.values()].map(t => ({...t, pts: t.v * 3 + t.e, sg: t.gp - t.gc}))
    .sort((a, b) => (b.pts - a.pts) || (b.v - a.v) || (b.sg - a.sg) || (b.gp - a.gp) || a.c.s.localeCompare(b.c.s));

  const scopeSeg = `<div class="seg">
    <button data-ascope="slt" class="${AMISTOSO_SCOPE === 'slt' ? 'on' : ''}">Amistosos SLT x SLT (${sltFriendly.length})</button>
    <button data-ascope="all" class="${AMISTOSO_SCOPE === 'all' ? 'on' : ''}">Todos os Amistosos (${allFriendly.length})</button>
  </div>`;

  return ph('Amistosos · SLT Clubs', 'Jogos preparatórios e treinos separados da tabela oficial da Série A', scopeSeg) + `<section class="band"><div class="wrap grid2">
    <div class="panel rv">
      <h3>Desempenho em Amistosos (SLT x SLT)</h3>
      <p class="mute" style="font-size:13px;margin:-4px 0 12px">Estes jogos <strong>não contam</strong> para a classificação oficial da Série A.</p>
      <div class="kpi" style="margin-bottom:14px">
        <div class="kc"><b>${filtered.length}</b><span>Amistosos</span></div>
        <div class="kc"><b>${totalGoals}</b><span>Gols</span></div>
        <div class="kc"><b>${avgGoals}</b><span>Média/jogo</span></div>
      </div>
      ${tableHTML(true, fTable)}
    </div>
    <div class="panel rv" style="--i:1">
      <h3>Partidas Amistosas (${filtered.length})</h3>
      <div class="chips" style="margin-bottom:10px">
        <button class="chip${AMISTOSO_CLUB === 'all' ? ' on' : ''}" data-aclub="all">Todos</button>
        ${C.map(c => `<button class="chip${AMISTOSO_CLUB === c.id ? ' on' : ''}" data-aclub="${c.id}">${esc(c.sh)}</button>`).join('')}
      </div>
      <div style="max-height:640px;overflow-y:auto;padding-right:4px">${filtered.length ? byDay(filtered) : '<div class="empty"><b>Nenhum amistoso encontrado</b>Ajuste o filtro de clube ou escopo acima.</div>'}</div>
    </div>
  </div></section>`;
}

function supercopa() {
  const sc = CFG.supercopa || {};
  const hc = sc.home_club_id ? clubById(sc.home_club_id) : null;
  const ac = sc.away_club_id ? clubById(sc.away_club_id) : null;
  const hasScore = sc.home_score !== null && sc.home_score !== undefined && sc.home_score !== '' && sc.away_score !== '';
  const lead = TB.find(t => t.c.found && t.j > 0);

  return ph('Supercopa do Brasil · SLT Clubs', 'Duelo único oficial entre o Campeão da Série A e o Campeão da Copa SLT') + `<section class="band"><div class="wrap">
    <div class="super-arena rv">
      <span class="tagp t-g" style="margin-bottom:14px">${esc(sc.season || 'Temporada 1')} · Jogo Único</span>
      <div style="margin:8px auto 14px;width:130px"><img src="assets/logo.webp" alt="Troféu Supercopa SLT" style="width:100%;border-radius:50%;box-shadow:0 0 40px rgba(245,184,46,.5)"></div>
      <h2 style="font-size:clamp(38px,5vw,60px);color:var(--G)">SUPERCOPA DO BRASIL SLT</h2>
      <p style="color:#cdd3ea;margin:6px auto 26px;max-width:46ch">O encontro dos campeões: quem conquista a Série A encara o campeão da Copa SLT valendo a taça oficial de abertura da temporada seguinte.</p>
      <div class="score" style="max-width:740px;margin:0 auto">
        <div class="side">
          ${hc ? `<a href="#clube-${hc.id}" style="display:grid;justify-items:center;gap:8px">${badge(hc, 88)}<span>${esc(hc.n)}</span></a>` : `<div style="width:88px;height:88px;border-radius:50%;border:2px dashed #3b4b80;display:grid;place-items:center;color:var(--G);font-size:36px">?</div><span>Campeão Série A</span>`}
          <span class="tagp t-g" style="font-size:11px">Série A</span>
        </div>
        <div class="big">${hasScore ? `${esc(sc.home_score)}<i>–</i>${esc(sc.away_score)}` : `<span style="color:var(--G);font-size:.65em">VS</span>`}</div>
        <div class="side">
          ${ac ? `<a href="#clube-${ac.id}" style="display:grid;justify-items:center;gap:8px">${badge(ac, 88)}<span>${esc(ac.n)}</span></a>` : `<div style="width:88px;height:88px;border-radius:50%;border:2px dashed #3b4b80;display:grid;place-items:center;color:var(--P);font-size:36px">?</div><span>Campeão Copa SLT</span>`}
          <span class="tagp t-p" style="font-size:11px">Copa SLT</span>
        </div>
      </div>
      <p style="margin-top:22px;color:#cdd3ea;font-weight:700">${sc.date ? `Data marcada: ${esc(sc.date)}` : 'Status: aguardando definição dos campeões da Temporada 1'}</p>
      ${hasTag('ADMIN') ? `<div style="margin-top:16px"><a class="btn gold sm" href="#admin">Definir confronto no Painel Admin</a></div>` : ''}
    </div>
    <div class="rules" style="margin-top:24px">
      <div class="panel rv"><h3>Formato da Supercopa</h3><ul><li>Decisão em jogo único (90 minutos + prorrogação/pênaltis se empatado).</li><li>Disputada entre o campeão da Série A e o campeão da Copa SLT.</li><li>Se o mesmo clube vencer ambos, enfrenta o vice-campeão da Série A.</li></ul></div>
      <div class="panel rv" style="--i:1"><h3>Candidato atual na Série A</h3>${lead ? `<div style="display:flex;align-items:center;gap:14px;margin-top:10px">${badge(lead.c, 52)}<div><strong style="font-size:20px">${esc(lead.c.n)}</strong><p class="mute">Líder atual · ${lead.pts} pts (${lead.v}V ${lead.e}E ${lead.d}D)</p></div></div>` : `<p class="mute">Aguardando jogos.</p>`}</div>
    </div>
  </div></section>`;
}

function copa() {
  const sltMatches = MATCHES.filter(m => m.isSltMatch);
  const slot = (label, a, b) => `<div><div class="tie">
    <div class="tr">${a ? badge(a, 24) : ''}<span>${a ? esc(a.n) : 'A definir'}</span><b>–</b></div>
    <div class="tr">${b ? badge(b, 24) : ''}<span>${b ? esc(b.n) : 'A definir'}</span><b>–</b></div>
    <a href="#serie-a">${label}</a>
  </div></div>`;

  const highlights = [['g','Artilharia','gols'],['a','Assistências','assist.'],['ds','Desarmes','desarmes'],['nota','Melhor nota','nota']].map(([k, t, u]) => {
    const s = rank(k)[0];
    if (!s) return '';
    return `<a class="rk" href="${plUrl(s.p.id)}" style="grid-template-columns:40px minmax(0,1fr) auto">
      <span>${av(s.p, 40)}</span>
      <span><small>${t}</small><b>${esc(s.p.t)}</b><small>${esc(C[s.p.c].n)}</small></span>
      <span class="v" style="text-align:right">${fmtV(k, s[k])}<small style="display:block;font:700 10.5px var(--bd)">${u}</small></span>
    </a>`;
  }).filter(Boolean).join('');

  return ph('Copa SLT Clubs · Temporada 1', 'Mata-mata oficial com os oito clubes da Série A · vaga direta na Supercopa do Brasil') + `<section class="band"><div class="wrap">
  <div class="brk">
    <div class="rd rv"><p>Quartas de final 1</p>${slot('Aguardando jogo', TB[0]?.c, TB[7]?.c)}<p>Quartas de final 2</p>${slot('Aguardando jogo', TB[3]?.c, TB[4]?.c)}</div>
    <div class="rd rv" style="--i:1"><p>Semifinal 1</p>${slot('A definir', null, null)}</div>
    <div class="fin rv" style="--i:2"><img src="assets/logo.webp" alt="Troféu da Copa SLT"><p style="color:var(--gold);font-weight:800;text-transform:uppercase;font-size:14px">Grande Final</p>
      <div class="fbox"><div class="vs">? x ?</div><p style="font-weight:700;margin-top:8px">A definir</p><p class="mute" style="font-size:14px">Campeão classifica para a <a href="#supercopa" style="color:var(--gold);text-decoration:underline">Supercopa do Brasil</a></p></div></div>
    <div class="rd rv" style="--i:3"><p>Semifinal 2</p>${slot('A definir', null, null)}</div>
    <div class="rd rv" style="--i:4"><p>Quartas de final 3</p>${slot('Aguardando jogo', TB[1]?.c, TB[6]?.c)}<p>Quartas de final 4</p>${slot('Aguardando jogo', TB[2]?.c, TB[5]?.c)}</div>
  </div>
  ${sltMatches.length ? `<div class="panel" style="margin-top:28px"><h3>Confrontos diretos SLT x SLT (${sltMatches.length})</h3>${byDay(sltMatches)}</div>` : ''}
  </div></section>
  ${highlights ? `<section class="band alt"><div class="wrap"><div class="panel"><h3>Destaques reais da temporada</h3><div class="ranks" style="margin-top:8px">${highlights}</div></div></div></section>` : ''}`;
}

function clubes() {
  return ph('Clubes da Série A', `${SUMMARY.clubs_connected} de ${SUMMARY.clubs_total} clubes conectados à API do EA FC`) + `<section class="band"><div class="wrap">
  <div class="clubs">${TB.map((t, i) => {
    const squad = PL.filter(p => p.c === t.c.i);
    const meta = (CFG.club_metas || {})[t.c.id] || {};
    return `<a class="cc rv" style="--i:${i};--a:${t.c.acc}" href="#clube-${t.c.id}">
      <div class="cv" style="background:linear-gradient(180deg,rgba(8,13,26,.28),rgba(8,13,26,.78)),url('assets/banners/${t.c.id}.jpg') center/cover no-repeat">${badge(t.c, 72)}</div>
      <div class="tx">
        <b>${esc(t.c.n)}</b>
        ${t.c.found
          ? `<span class="mute">${i + 1}º · ${t.pts} pts · ${t.v}V ${t.e}E ${t.d}D · ${squad.length} jog.</span>`
          : `<span class="tagp t-warn" style="margin-top:4px">Aguardando 1º jogo na EA</span>`}
        ${meta.history ? `<p class="mute" style="font-size:13px;margin-top:8px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${esc(meta.history)}</p>` : ''}
        <div style="margin-top:10px;display:flex;justify-content:space-between;align-items:center">
          ${form(t.f)}
          <span style="display:flex">${squad.slice(0, 4).map(p => `<span style="margin-left:-8px;border-radius:50%;box-shadow:0 0 0 2px var(--card)">${av(p, 30)}</span>`).join('')}</span>
        </div>
      </div>
    </a>`;
  }).join('')}</div></div></section>`;
}

function clube(id) {
  const c = clubById(id);
  if (!c) return null;
  const pos = TB.findIndex(t => t.c.id === c.id);
  const t = TB[pos];
  const meta = (CFG.club_metas || {})[c.id] || {};
  const sq = ST.filter(s => s.p.c === c.i).sort((a, b) => (b.nota - a.nota) || (b.g - a.g) || (b.j - a.j));
  const clubMatches = MATCHES.filter(m => m.homeSltId === c.id || m.awaySltId === c.id);

  // Elenco agrupado por setor (Secao 5.4)
  const sectors = [
    ['Goleiros', sq.filter(s => s.p.pi === 0)],
    ['Defensores', sq.filter(s => s.p.pi === 1)],
    ['Meio-Campistas', sq.filter(s => s.p.pi === 4)],
    ['Atacantes', sq.filter(s => s.p.pi === 6)]
  ].filter(([, list]) => list.length > 0);

  const pendingCard = !c.found ? `<section class="band"><div class="wrap"><div class="panel">
    <h3>Clube ainda não indexado na busca da EA FC</h3>
    <p class="mute" style="margin-top:6px">Clubes recém-criados entram na busca pública da EA após a primeira partida de liga. Se já tiver o <strong>Club ID</strong> na EA, vincule aqui:</p>
    <form class="linkform" id="linkClubForm" data-cid="${c.id}">
      <input id="eaClubIdInput" type="number" min="1" required placeholder="Ex: 2673610 (Club ID na EA)">
      <button class="btn gold" type="submit">Vincular e sincronizar</button>
    </form>
    <p class="note" id="linkStatus"></p>
  </div></div></section>` : '';

  return `<section class="banner dark" style="background:linear-gradient(90deg,rgba(8,13,26,.92) 0%,rgba(8,13,26,.72) 48%,rgba(8,13,26,.36) 100%),url('assets/banners/${c.id}.jpg') center/cover no-repeat"><div class="wrap">
    <a class="back" href="#clubes">← Clubes</a>
    <div style="display:flex;align-items:center;gap:24px;flex-wrap:wrap" class="rv">${badge(c, 110)}<div>
      <h1 style="font-size:clamp(42px,5vw,64px)">${esc(c.n)}</h1>
      <p style="color:#cdd3ea;font-size:14px;margin-top:4px">
        ${esc(meta.founded_season || 'Temporada 1')} · ${c.found ? `EA Club ID: <strong>${c.eaId}</strong>${c.stadium ? ` · Estádio: ${esc(c.stadium)}` : ''}${t.sr ? ` · Skill Rating: <strong>${t.sr}</strong>` : ''}` : 'Aguardando sincronização na EA FC'}
      </p>
      <div class="kv">
        <div><b>${c.found ? (pos + 1) + 'º' : '—'}</b>na tabela</div>
        <div><b class="cu" data-n="${t.pts}">${t.pts}</b>pontos</div>
        <div><b>${t.v}-${t.e}-${t.d}</b>V-E-D</div>
        <div><b>${t.gp}:${t.gc}</b>gols</div>
        <div><b>${form(t.f)}</b>últimos jogos</div>
      </div>
    </div></div>
  </div></section>
  ${pendingCard}
  ${meta.history ? `<section class="band alt"><div class="wrap"><div class="panel"><h3>História do Clube</h3><p class="mute" style="margin-top:6px;font-size:16px">${esc(meta.history)}</p></div></div></section>` : ''}
  <section class="band"><div class="wrap">
    <div class="head"><h2>Elenco real · Cartas EA FC (${sq.length})</h2><span class="mute">Estatísticas oficiais puxadas da EA FC</span></div>
    ${sectors.length
      ? sectors.map(([label, list]) => `<h3 style="margin:22px 0 14px;color:var(--gold)">${label}</h3><div class="futs">${list.map((s, i) => pcard(s, i, `<span><strong>${s.j}</strong> jogos</span><span><strong>${s.p.pi === 0 ? s.sv : s.g}</strong> ${s.p.pi === 0 ? 'SG' : 'gols'} · <strong>${s.a}</strong> assist.</span>`)).join('')}</div>`).join('')
      : `<div class="empty"><b>Sem jogadores sincronizados para ${esc(c.n)}</b></div>`}
  </div></section>
  <section class="band alt"><div class="wrap"><div class="panel"><h3>Partidas reais (${clubMatches.length})</h3>${byDay(clubMatches)}</div></div></section>`;
}

function partida(id) {
  const m = MATCHES.find(x => String(x.matchId) === String(id));
  if (!m) return null;

  const hClub = clubById(m.homeSltId), aClub = clubById(m.awaySltId);
  const hAcc = hClub ? hClub.acc : '#1e2c5c', aAcc = aClub ? aClub.acc : '#1e2c5c';
  const homePlayers = m.players.filter(p => Number(p.clubId) === Number(m.homeClubId));
  const awayPlayers = m.players.filter(p => Number(p.clubId) === Number(m.awayClubId));
  const mv = m.players.find(p => Number(p.manOfTheMatch) === 1) || m.players[0] || null;
  const mvPl = mv ? findPlayerByNameAndClub(mv.name, mv.clubId) : null;
  const hasEvents = m.players.some(p => p.shotsOnTarget !== undefined || p.interceptions !== undefined);

  const sideTable = (name, sltClub, crestUrl, list) => `<div class="panel rv">
    <h3 style="display:flex;align-items:center;gap:10px">${anyBadge(sltClub ? sltClub.id : null, crestUrl, name, 30)}${esc(name)}</h3>
    ${list.length ? `<div class="scroll"><table style="min-width:${hasEvents ? 620 : 500}px"><thead><tr><th class="cl">Jogador</th><th>Nota</th><th>G</th><th>A</th><th>Chut</th>${hasEvents ? '<th>No Gol</th><th>Drib</th><th>Int</th>' : ''}<th>Passes</th><th>Des</th><th>Def</th></tr></thead><tbody>
      ${list.map(lp => {
        const linked = findPlayerByNameAndClub(lp.name, lp.clubId);
        const pos = (POS_MAP[String(lp.position || '').toLowerCase()] || [4, 'MEI'])[1];
        const label = `${esc(lp.name)} <span class="mute" style="font-weight:500">${pos}</span>${Number(lp.manOfTheMatch) === 1 ? ' <span class="tagp t-p">Craque</span>' : ''}`;
        const cell = linked ? `<a class="cn" href="${plUrl(linked.id)}">${av(linked, 32)}<span>${label}</span></a>` : `<span class="cn"><span>${label}</span></span>`;
        return `<tr>
          <td class="cl">${cell}</td>
          <td>${nt(Number(lp.rating) || 0)}</td>
          <td>${lp.goals || '–'}</td>
          <td>${lp.assists || '–'}</td>
          <td>${lp.shots || '–'}</td>
          ${hasEvents ? `<td>${lp.shotsOnTarget || '–'}</td><td>${lp.dribblesCompleted || '–'}</td><td>${lp.interceptions || '–'}</td>` : ''}
          <td>${lp.passesMade || '–'}${lp.passAttempts ? `<small class="mute">/${lp.passAttempts}</small>` : ''}</td>
          <td>${lp.tacklesMade || '–'}</td>
          <td>${lp.saves || '–'}</td>
        </tr>`;
      }).join('')}</tbody></table></div>` : `<div class="empty"><b>Súmula individual indisponível para esta equipe</b></div>`}
  </div>`;

  const hSide = hClub ? `<a class="side" href="#clube-${hClub.id}">${badge(hClub, 92)}${esc(m.homeName)}</a>` : `<div class="side">${anyBadge(null, m.homeCrestUrl, m.homeName, 84)}${esc(m.homeName)}</div>`;
  const aSide = aClub ? `<a class="side" href="#clube-${aClub.id}">${badge(aClub, 92)}${esc(m.awayName)}</a>` : `<div class="side">${anyBadge(null, m.awayCrestUrl, m.awayName, 84)}${esc(m.awayName)}</div>`;

  return `<section class="banner dark" style="background:linear-gradient(90deg,${hAcc},#080d1a 42%,#080d1a 58%,${aAcc})"><div class="wrap" style="text-align:center">
    <a class="back" href="#serie-a">← Série A e Partidas</a>
    <p style="color:#cdd3ea">${MATCH_TYPE_LABEL[m.matchType] || m.matchType} · ${dtFull(m.d)}${m.dnf ? ' · DNF' : ''}</p>
    <div class="score rv">${hSide}<div class="big">${m.homeGoals}<i>–</i>${m.awayGoals}</div>${aSide}</div>
    ${mv ? (mvPl ? `<a class="mvp rv" style="--i:2" href="${plUrl(mvPl.id)}">${av(mvPl, 34)}Craque da partida: ${esc(mv.name)} · nota ${dec(mv.rating)}</a>` : `<span class="mvp rv" style="--i:2">Craque da partida: ${esc(mv.name)} · nota ${dec(mv.rating)}</span>`) : ''}
  </div></section>
  <section class="band"><div class="wrap grid2" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,460px),1fr))">
    ${sideTable(m.homeName, hClub, m.homeCrestUrl, homePlayers)}
    ${sideTable(m.awayName, aClub, m.awayCrestUrl, awayPlayers)}
  </div></section>`;
}

function jogador(id) {
  const p = PL[Number(id)];
  if (!p) return null;
  const c = C[p.c], s = ST[p.id];
  const playerGames = [];
  for (const m of MATCHES) {
    const rec = m.players.find(lp => Number(lp.clubId) === c.eaId && String(lp.name || '').trim().toLowerCase() === p.t.trim().toLowerCase());
    if (rec) playerGames.push({m, rec});
  }
  const chronological = playerGames.slice().reverse().slice(-10);
  const mx = chronological.length ? Math.max(...chronological.map(g => Number(g.rec.rating) || 0)) : 0;

  const box = [['Jogos', s.j],['Gols', s.g],['Assist.', s.a],['Nota média', dec(s.nota)],['Passes', `${s.passes} (${s.passPct}%)`],[p.pi === 0 ? 'Jogos s/ gol' : 'Desarmes', p.pi === 0 ? s.sv : s.ds],['Craque', s.mv],['Vitórias', `${s.winRate}%`]];
  const futCard = buildFutCardFromPlayer(s);

  return `<section class="banner dark" style="background:linear-gradient(115deg,${c.acc},#080d1a 65%)"><div class="wrap">
    <a class="back" href="#clube-${c.id}">← ${esc(c.n)}</a>
    <div style="display:flex;gap:32px;align-items:center;flex-wrap:wrap" class="rv">
      <div style="flex:none">${futCardHTML(futCard, {lg: true, noLink: true, hoverable: true})}</div>
      <div style="flex:1;min-width:250px">
        <div class="tg2" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">
          <span class="tagp t-pos">${esc(p.pos)}</span>
          ${p.ovr ? `<span class="tagp t-g">OVR ${p.ovr}</span>` : ''}
          <span class="tagp t-p">${esc(futCard.tier.label)}</span>
          ${p.height ? `<span class="tagp t-g">${(p.height / 100).toFixed(2).replace('.', ',')}m</span>` : ''}
        </div>
        <h1 style="font-size:clamp(36px,5vw,60px);margin-bottom:6px">${esc(p.t)}</h1>
        <p style="color:#cdd3ea;display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:16px">${badge(c, 26)}<strong>${esc(c.n)}</strong>${p.playerName ? ` · Pro: ${esc(p.playerName)}` : ''} · Nota média <strong style="color:var(--G)">${dec(s.nota)}</strong></p>
        <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center">
          <div class="seg">
            <button type="button" data-card-mode="fut" class="${CARD_MODE === 'fut' ? 'on' : ''}">Atributos FUT</button>
            <button type="button" data-card-mode="real" class="${CARD_MODE === 'real' ? 'on' : ''}">Stats Reais</button>
          </div>
          <button type="button" class="btn gold sm" data-dl-card="pl-${p.id}">Baixar Cartinha (PNG)</button>
          ${ME ? `<button type="button" class="btn pink sm" data-share-card="pl-${p.id}">Postar no TalaGram</button>` : ''}
        </div>
      </div>
    </div>
  </div></section>
  <section class="band"><div class="wrap">
    <div class="bar"><h2>Estatísticas reais (EA FC)</h2><span class="mute">Dados acumulados pelo clube na temporada</span></div>
    <div class="figs" style="grid-template-columns:repeat(auto-fit,minmax(140px,1fr));margin:0 0 22px">
      ${box.map(([k, v], i) => `<div class="panel rv" style="--i:${i}"><b style="font:700 26px/1.1 var(--hd);color:var(--gold)">${v}</b><span class="mute">${k}</span></div>`).join('')}
    </div>
    ${ME ? `<div class="grid2">
      <div class="panel rv">
        <h3>Nota por partida recente (${chronological.length})</h3>
        ${chronological.length ? `<div class="bars">${chronological.map((g, i) => {
          const r = Number(g.rec.rating) || 0;
          const hPct = Math.max(12, Math.min(100, ((r - 4) / 6) * 100));
          return `<div><b>${dec(r)}</b><i class="${r === mx ? 'top' : ''}" style="height:${hPct}%;--i:${i}"></i>${dfmt(g.m.d).slice(-5)}</div>`;
        }).join('')}</div>` : `<div class="empty"><b>Sem partidas recentes na súmula</b></div>`}
      </div>
      <div class="panel rv" style="--i:1">
        <h3>Últimas partidas (${playerGames.length})</h3>
        ${playerGames.length ? playerGames.slice(0, 8).map(g => mrow(g.m)).join('') : `<div class="empty"><b>Nenhuma partida recente registrada</b></div>`}
      </div>
    </div>` : authGate('Histórico detalhado por partida', 'Crie sua conta grátis para desbloquear o gráfico de evolução partida a partida e as súmulas individuais completas.', [
      ['Evolução de notas', 'Gráfico partida a partida direto da EA FC'],
      ['Vínculo EA ID', 'Conecte sua gamertag e ganhe seu Card FIFA'],
      ['Comunidade & Mercado', 'Acesso completo ao TalaGram e Free Agents']
    ])}
  </div></section>`;
}

function jogadores() {
  const [k, t, lab] = CATS.find(x => x[0] === CAT) || CATS[0];
  const L = rank(k, PLAYER_CLUB);
  const modeSeg = `<div class="seg">
    <button type="button" data-card-mode="fut" class="${CARD_MODE === 'fut' ? 'on' : ''}">Atributos FUT (0–99)</button>
    <button type="button" data-card-mode="real" class="${CARD_MODE === 'real' ? 'on' : ''}">Stats Reais</button>
  </div>`;

  return ph('Cartas & Jogadores SLT', `${PL.length} jogadores reais sincronizados da EA FC · Clique em uma carta para abrir e baixar PNG`, modeSeg) + `<section class="band"><div class="wrap">
    <div class="chips" style="margin-bottom:12px">
      <button class="chip${PLAYER_CLUB === 'all' ? ' on' : ''}" data-pclub="all">Todos os clubes</button>
      ${C.filter(c => c.found).map(c => `<button class="chip${PLAYER_CLUB === c.id ? ' on' : ''}" data-pclub="${c.id}">${esc(c.s)}</button>`).join('')}
    </div>
    <div class="chips" id="cats" style="margin-bottom:24px">
      ${CATS.map(([kk, tt]) => `<button class="chip${kk === CAT ? ' on' : ''}" data-k="${kk}">${tt}</button>`).join('')}
    </div>
    ${L.length
      ? `<div class="futs podium" style="margin-bottom:32px">${L.slice(0, 3).map((s, i) => pcard(s, i, `<span><strong>${i + 1}º</strong> em ${t.toLowerCase()}</span><span><strong style="font:400 20px/1 var(--hd);color:var(--gold)">${fmtV(k, s[k])}</strong> ${lab.toLowerCase()}</span>`)).join('')}</div>
         ${ME
           ? `${L.length > 3 ? `<div class="head" style="margin-top:8px"><h3>Todas as Cartas (${L.length})</h3><span class="mute">Raridade e posição puxadas direto da EA FC</span></div>
             <div class="futs" style="margin-bottom:32px">${L.slice(3).map((s, i) => pcard(s, i, `<span>${esc(C[s.p.c].sh)} · <strong>${s.j}</strong> jogos</span><span><strong style="color:var(--gold)">${fmtV(k, s[k])}</strong> ${lab.toLowerCase()}</span>`)).join('')}</div>` : ''}
             <div class="panel rv"><div class="head" style="margin-bottom:10px"><h3>Ranking Completo (${L.length})</h3></div><div class="scroll"><table style="min-width:560px"><thead><tr><th>#</th><th class="cl">Jogador</th><th class="cl">Clube</th><th>OVR</th><th>J</th><th>${lab}</th></tr></thead><tbody>
             ${L.map((s, i) => `<tr><td>${i + 1}</td><td class="cl"><a class="cn" href="${plUrl(s.p.id)}">${av(s.p, 34)}<span>${esc(s.p.t)} <span class="mute" style="font-weight:500">${s.p.pos}</span></span></a></td><td class="cl">${cname(C[s.p.c], 22, 1)}</td><td>${s.ovr || '—'}</td><td>${s.j}</td><td class="pts">${fmtV(k, s[k])}</td></tr>`).join('')}
             </tbody></table></div></div>`
           : authGate('Diretório completo de atletas bloqueado', `Cadastre-se gratuitamente para consultar todos os ${L.length} jogadores do ranking completo, filtros avançados e histórico por partida.`, [
               ['Ranking completo', 'Todos os atletas da Série A em tempo real'],
               ['Card FIFA oficial', 'Personalize posições, horários e bio'],
               ['Sincronização EA ID', 'Vincula automaticamente ao seu clube']
             ])}`
      : `<div class="empty"><b>Nenhum jogador nesta categoria</b>Troque o filtro acima.</div>`}
  </div></section>`;
}

/* ---------- Mercado (Auth Gate + Anti-Scraping) ---------- */
function mercado() {
  const winBadge = `<span class="tagp ${CFG.transfer_window_open ? 't-ok' : 't-bad'}">${CFG.transfer_window_open ? 'Janela Aberta' : 'Janela Fechada'}</span>`;
  if (!ME) {
    return ph('Mercado de Transferências', 'Mural oficial de Free Agents e movimentações da liga', winBadge) +
      authGate('Acesse o Mercado da SLT', 'Faça cadastro ou login para ativar seu status Free Agent, explorar jogadores livres e receber convites oficiais dos presidentes.', [
        ['Mural de Free Agents', 'Cards FIFA com posições e horários livres'],
        ['Proteção de Contatos', 'Discord e WhatsApp liberados só para Presidentes e Admins'],
        ['Convites Oficiais', 'Aceite propostas e entre no histórico da temporada']
      ]);
  }
  const md = MERCADO_DATA;
  if (!md) return ph('Mercado de Transferências', 'Carregando mural...', winBadge) + `<section class="band"><div class="wrap"><div class="empty"><b>Carregando Mercado...</b></div></div></section>`;

  const invitesHtml = md.my_invites.length ? `<div class="panel" style="margin-bottom:22px;border-color:var(--G)">
    <h3>Convites oficiais pendentes (${md.my_invites.length})</h3>
    <div style="display:grid;gap:10px;margin-top:10px">${md.my_invites.map(inv => {
      const cl = clubById(inv.club_id);
      return `<div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between;padding:12px;border-radius:12px;background:var(--card2);border:1px solid var(--line)">
        <div style="display:flex;align-items:center;gap:12px">${cl ? badge(cl, 36) : ''}<div><strong>${cl ? esc(cl.n) : esc(inv.club_id)}</strong><p class="mute" style="font-size:14px">${esc(inv.message)}</p></div></div>
        <div style="display:flex;gap:8px">
          <button class="btn gold sm" data-inv-ok="${inv.id}">Aceitar</button>
          <button class="btn ghost sm" data-inv-no="${inv.id}">Recusar</button>
        </div>
      </div>`;
    }).join('')}</div>
  </div>` : '';

  const faHtml = md.free_agents.length ? `<div class="pcs">${md.free_agents.map((u, i) => `
    <div class="pc rv" style="--i:${i}">
      <span class="ph2">${av(null, 88, {gd: 1, sq: 1})}</span>
      <span>
        <b>${esc(u.display_name)}</b>
        <span class="tg2">
          ${(u.positions.length ? u.positions : ['LIVRE']).slice(0, 3).map(p => `<span class="tagp t-pos">${esc(p)}</span>`).join('')}
        </span>
        <small>@${esc(u.talagram_handle || 'slt')}${u.ea_id ? ` · EA: ${esc(u.ea_id)}` : ''}</small>
        <small>${u.availability ? `Horários: ${esc(u.availability)}` : 'Horário a combinar'}</small>
      </span>
      <span class="tagp t-g">FREE</span>
      <span class="ft">
        <span>${u.contacts_visible
          ? `${u.discord_contact ? `Discord: <strong>${esc(u.discord_contact)}</strong>` : 'Sem Discord'}${u.whatsapp_contact ? ` · WhatsApp: <strong>${esc(u.whatsapp_contact)}</strong>` : ''}`
          : `<span class="mute">Contatos protegidos (visíveis apenas p/ Presidentes/Admins)</span>`}</span>
        ${md.can_invite && u.id !== ME.id ? `<button class="btn gold sm" data-send-inv="${u.id}">Enviar Convite</button>` : ''}
      </span>
    </div>`).join('')}</div>`
    : `<div class="empty"><b>Nenhum jogador marcado como Free Agent no momento</b>Ative a chave "Buscando Clube / Free Agent" em <a href="#meu-perfil" style="color:var(--gold);text-decoration:underline">Meu Perfil</a> para aparecer aqui!</div>`;

  const histHtml = md.history.length
    ? md.history.map(h => {
        const toC = h.to_club_id ? clubById(h.to_club_id) : null;
        return `<div style="display:flex;justify-content:space-between;gap:10px;padding:10px 0;border-bottom:1px solid var(--line)"><span><strong>${esc(h.player_name)}</strong> → ${toC ? esc(toC.n) : 'Livre'}</span><span class="mute" style="font-size:13px">${dtFull(parseDate(h.created_at))}</span></div>`;
      }).join('')
    : `<p class="mute">Nenhuma movimentação registrada ainda nesta temporada.</p>`;

  const mtabs = [
    ['free-agents', `Mural de Free Agents (${md.free_agents.length})`],
    ['draft',       'Draft SLT'],
    ['historico',   `Histórico de Transferências (${md.history.length})`]
  ];

  let mBody = '';
  if (MERC_TAB === 'draft') {
    mBody = `<div style="max-width:860px">
      ${renderCommunityDoc((CFG.community || {}).draft)}
      <div class="panel" style="margin-top:16px;display:flex;flex-wrap:wrap;gap:14px;align-items:center;justify-content:space-between">
        <div><strong>Quer participar do próximo Draft?</strong><p class="mute" style="font-size:14px">Faça sua pré-inscrição oficial ou assista à live do Draft na SLT TV.</p></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn gold sm" data-go-inscricao="1" type="button">Fazer pré-inscrição</button>
          <a class="btn ghost sm" href="#tv">Assistir Draft na SLT TV</a>
        </div>
      </div>
    </div>`;
  } else if (MERC_TAB === 'historico') {
    mBody = `<div class="panel"><h3>Histórico de Transferências</h3>${histHtml}</div>`;
  } else {
    mBody = `${invitesHtml}
      <div class="head"><h2>Mural de Free Agents (${md.free_agents.length})</h2><a class="more" href="#meu-perfil">Configurar meu status Free Agent</a></div>
      ${faHtml}`;
  }

  return ph('Mercado & Draft SLT', 'Mural de Free Agents com blindagem anti-scraping, Draft oficial e transferências da liga', winBadge) + `<section class="band"><div class="wrap">
    <div class="chips" style="margin-bottom:22px">${mtabs.map(([k, lbl]) => `<button type="button" class="chip${MERC_TAB === k ? ' on' : ''}" data-merctab="${k}">${lbl}</button>`).join('')}</div>
    ${mBody}
  </div></section>`;
}

/* ---------- TalaGram — App completo estilo Twitter / X (3 colunas, PRIVADA) ---------- */
const XI = {
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
  bot:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l2.4 5.2L20 9.5l-4.2 3.8 1.2 5.7L12 16l-5 3 1.2-5.7L4 9.5l5.6-2.3z"/></svg>',
  mine: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
  lk:   '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8z"/></svg>',
  lkF:  '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8z"/></svg>',
  bm:   '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>',
  bmF:  '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>',
  user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 20c1.5-4 5-6 8-6s6.5 2 8 6"/></svg>',
  cmt:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z"/></svg>',
  rt:   '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>',
  sh:   '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>',
  img:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>',
  link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>',
  del:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>',
  srch: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>',
  ver:  color => `<svg class="x-ver" viewBox="0 0 24 24" aria-label="Verificado"><path fill="${color}" d="M22.5 12.5c0-1.58-.875-2.95-2.148-3.6.154-.435.238-.905.238-1.4 0-2.21-1.71-3.998-3.818-3.998-.47 0-.92.084-1.336.25C14.818 2.415 13.51 1.5 12 1.5s-2.816.917-3.437 2.25c-.415-.165-.866-.25-1.336-.25-2.11 0-3.818 1.79-3.818 4 0 .494.083.964.237 1.4-1.272.65-2.147 2.018-2.147 3.6 0 1.495.782 2.798 1.942 3.486-.02.17-.032.34-.032.514 0 2.21 1.708 4 3.818 4 .47 0 .92-.086 1.335-.25.62 1.334 1.926 2.25 3.437 2.25 1.512 0 2.818-.916 3.437-2.25.415.163.865.248 1.336.248 2.11 0 3.818-1.79 3.818-4 0-.174-.012-.344-.033-.513 1.158-.687 1.943-1.99 1.943-3.484z"/><path fill="#080d1a" d="M10.5 16.2L6.8 12.5l1.4-1.4 2.3 2.3 5.3-5.3 1.4 1.4z"/></svg>`
};

function showToast(msg) {
  const el = document.getElementById('xToast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 2200);
}

function isVideoUrl(u) {
  return /\.(mp4|webm|mov)(\?|$)/i.test(String(u || ''));
}

function timeAgo(iso) {
  const d = parseDate(iso);
  if (!d) return '';
  const diff = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
  if (diff < 60) return 'agora';
  if (diff < 3600) return `${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} h`;
  return dfmt(d);
}

function formatTweetBody(text) {
  return esc(text)
    .replace(/(#[A-Za-zÀ-ÿ0-9_]+)/g, '<span class="x-hash" data-x-q="$1">$1</span>')
    .replace(/(@[A-Za-z0-9_.]+)/g, '<span class="x-ment" data-x-q="$1">$1</span>');
}

function charRingSVG(len) {
  const max = 500, r = 10, circ = 2 * Math.PI * r;
  const pct = Math.min(1, len / max);
  const off = circ * (1 - pct);
  const col = len >= 480 ? '#f24976' : len >= 420 ? '#f5b82e' : '#f5b82e';
  const rem = max - len;
  return `<span class="x-ring" id="xRingWrap">
    ${len >= 420 ? `<small style="font:800 12px var(--bd);color:${col}">${rem}</small>` : ''}
    <svg viewBox="0 0 26 26"><circle cx="13" cy="13" r="${r}" fill="none" stroke="var(--line)" stroke-width="2.4"/><circle cx="13" cy="13" r="${r}" fill="none" stroke="${col}" stroke-width="2.4" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}" stroke-linecap="round"/></svg>
  </span>`;
}

function verifiedBadgeFor(isBot, tags) {
  const t = tags || [];
  if (isBot || t.includes('ADMIN')) return XI.ver('#f5b82e');
  if (t.includes('PRESIDENTE')) return XI.ver('#3b82f6');
  if (t.includes('STREAMER')) return XI.ver('#f24976');
  return '';
}

function talagram() {
  if (!ME) {
    return ph(`${CFG.social_network_name} · Rede Social SLT`, 'Rede social exclusiva para jogadores e presidentes cadastrados') +
      authGate(`Entre no ${CFG.social_network_name}`, 'O TalaGram é a rede social privativa da SLT no estilo X/Twitter. Crie sua conta para postar fotos, vídeos curtos, threads, citar posts e seguir o Talarico Romano.', [
        ['App estilo Twitter / X', 'Timeline 3 colunas com fotos, vídeos, threads e salvos'],
        ['Talarico Romano', 'Notícias oficiais disparadas automaticamente no feed'],
        ['Verificados SLT', 'Selos Dourado (Admin), Azul (Presidente) e Rosa (Streamer)']
      ]);
  }
  const allPosts = TALAGRAM_POSTS;
  if (!allPosts) return `<section class="band"><div class="wrap"><div class="empty"><b>Carregando TalaGram...</b></div></div></section>`;

  // Filtra timeline por aba + busca/hashtag
  let visible = allPosts.slice();
  if (X_TAB === 'official') visible = visible.filter(p => p.is_system_bot || (p.author_tags || []).includes('PRESIDENTE'));
  else if (X_TAB === 'mine') visible = visible.filter(p => p.author_user_id === ME.id);
  else if (X_TAB === 'liked') visible = visible.filter(p => p.liked_by_me);
  else if (X_TAB === 'saved') visible = visible.filter(p => X_BOOKMARKS.has(p.id));
  if (X_QUERY.trim()) {
    const q = X_QUERY.trim().toLowerCase();
    visible = visible.filter(p =>
      String(p.content || '').toLowerCase().includes(q) ||
      String(p.author_name || '').toLowerCase().includes(q) ||
      ('@' + String(p.author_handle || '')).toLowerCase().includes(q)
    );
  }

  // Hashtags em alta
  const tagCounts = new Map([['#SérieASLT', 0], ['#CopaSLT', 0], ['#SupercopaSLT', 0], ['#MercadoSLT', 0], ['#ProClubs11v11', 0]]);
  for (const p of allPosts) {
    const matches = String(p.content || '').match(/#[A-Za-zÀ-ÿ0-9_]+/g) || [];
    for (const m of matches) tagCounts.set(m, (tagCounts.get(m) || 0) + 1);
  }
  const topTags = [...tagCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const officialCount = allPosts.filter(p => p.is_system_bot).length;
  const savedCount = allPosts.filter(p => X_BOOKMARKS.has(p.id)).length;

  const myClub = ME.club_id ? clubById(ME.club_id) : null;
  const lead = TB.find(t => t.c.found && t.j > 0);
  const topG = rank('g')[0];
  const latestM = MATCHES[0];
  const membersList = [
    {display_name: 'Talarico Romano', handle: 'talarico_romano', tags: ['ADMIN'], is_bot: true},
    ...TALAGRAM_MEMBERS.filter(m => m.handle !== 'talarico_romano')
  ].slice(0, 5);

  return `<section class="x-page"><div class="wrap">
    <div class="x-shell">
      <!-- COLUNA ESQUERDA: Rail estilo X / Twitter -->
      <aside class="x-side x-left">
        <div class="x-logo">
          <img src="assets/logo.webp" alt="TalaGram">
          <div><b>TalaGram</b><small class="mute" style="display:block;font-size:11px;margin-top:-2px">Rede Oficial SLT</small></div>
        </div>

        <div class="x-nav">
          <button type="button" class="${X_TAB === 'all' && !X_QUERY ? 'on' : ''}" data-x-tab="all">${XI.home}<span>Página Inicial</span></button>
          <button type="button" class="${X_TAB === 'official' ? 'on' : ''}" data-x-tab="official">${XI.bot}<span>Talarico Romano</span>${officialCount ? `<span class="x-pill-cnt">${officialCount}</span>` : ''}</button>
          <button type="button" class="${X_TAB === 'mine' ? 'on' : ''}" data-x-tab="mine">${XI.mine}<span>Meus Posts</span></button>
          <button type="button" class="${X_TAB === 'liked' ? 'on' : ''}" data-x-tab="liked">${XI.lk}<span>Curtidos</span></button>
          <button type="button" class="${X_TAB === 'saved' ? 'on' : ''}" data-x-tab="saved">${XI.bm}<span>Salvos</span>${savedCount ? `<span class="x-pill-cnt" style="background:var(--G);color:#1d1405">${savedCount}</span>` : ''}</button>
          <a href="#meu-perfil">${XI.user}<span>Meu Card FIFA</span></a>
        </div>

        <button type="button" class="x-post-cta" data-x-focus="1">Postar</button>

        <a class="x-me-card" href="#meu-perfil">
          ${av(null, 40, {gd: 1})}
          <div style="min-width:0;flex:1">
            <div style="display:flex;align-items:center;gap:4px"><strong style="font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(ME.display_name)}</strong>${verifiedBadgeFor(false, ME.tags)}</div>
            <small class="mute" style="display:block;font-size:12px">@${esc(ME.talagram_handle)} · ${myClub ? esc(myClub.sh) : 'Free Agent'}</small>
          </div>
        </a>
      </aside>

      <!-- COLUNA CENTRAL: Timeline estilo X / Twitter -->
      <div class="x-center">
        <div class="x-top">
          <div class="x-tabs">
            <button type="button" class="${X_TAB === 'all' ? 'on' : ''}" data-x-tab="all">Para você</button>
            <button type="button" class="${X_TAB === 'official' ? 'on' : ''}" data-x-tab="official">Oficiais</button>
            <button type="button" class="${X_TAB === 'mine' ? 'on' : ''}" data-x-tab="mine">Meus posts</button>
            <button type="button" class="${X_TAB === 'saved' ? 'on' : ''}" data-x-tab="saved">Salvos</button>
          </div>
          ${X_QUERY ? `<div style="display:flex;align-items:center;justify-content:space-between;padding:9px 18px;background:color-mix(in srgb,var(--G) 10%,transparent);border-top:1px solid var(--line);font-size:14px">
            <span>Filtrando por <strong style="color:var(--gold)">${esc(X_QUERY)}</strong> · ${visible.length} resultado(s)</span>
            <button type="button" class="btn ghost sm" data-x-clear="1">Limpar ×</button>
          </div>` : ''}
        </div>

        <!-- Composer Premium estilo X / Twitter -->
        <form class="x-comp" id="postForm">
          <div>${av(null, 46, {gd: 1})}</div>
          <div style="min-width:0">
            <span class="x-comp-aud">🌍 Todos da SLT podem responder</span>
            <textarea id="postContent" required maxlength="500" placeholder="O que está acontecendo na SLT?">${esc(X_DRAFT)}</textarea>

            ${X_MEDIA_URL ? `<div class="x-preview">
              ${X_MEDIA_KIND === 'video' || isVideoUrl(X_MEDIA_URL)
                ? `<video src="${esc(X_MEDIA_URL)}" controls playsinline muted></video>`
                : `<img src="${esc(X_MEDIA_URL)}" alt="Preview">`}
              <button type="button" class="x-rm" data-x-rm-media="1" title="Remover mídia">×</button>
            </div>` : ''}

            ${X_URL_OPEN ? `<div style="display:flex;gap:6px;margin-top:8px">
              <input id="postMediaUrl" type="url" value="${esc(X_MEDIA_URL)}" placeholder="Cole o link da imagem ou vídeo .mp4 (https://...)" style="flex:1;min-height:38px;border-radius:10px;border:1px solid var(--line);background:var(--card2);color:var(--ink);padding:0 12px;font:13.5px var(--bd)">
              <button type="button" class="btn ghost sm" data-x-apply-url="1">Anexar</button>
            </div>` : ''}

            <input type="file" id="xFileInput" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm" style="display:none">

            <div class="x-comp-bar">
              <div class="x-tools">
                <button type="button" class="x-ibtn" data-x-upload="1" title="Enviar Foto ou Vídeo curto (até 15 MB)">${XI.img}</button>
                <button type="button" class="x-ibtn${X_URL_OPEN ? ' on' : ''}" data-x-url="1" title="Anexar link de mídia">${XI.link}</button>
                ${['🔥','⚽','🏆'].map(em => `<button type="button" class="x-tool" data-x-ins="${em}" style="padding:3px 7px">${em}</button>`).join('')}
                <button type="button" class="x-tool" data-x-ins="#SérieASLT">#SérieASLT</button>
              </div>
              <div style="display:flex;align-items:center;gap:10px;flex:none">
                ${X_UPLOADING ? `<small style="color:var(--gold);font-weight:700">Enviando...</small>` : charRingSVG(X_DRAFT.length)}
                <button class="btn gold sm" type="submit" ${X_UPLOADING ? 'disabled' : ''} style="border-radius:999px;padding:0 18px;min-height:36px">Postar</button>
              </div>
            </div>
          </div>
        </form>

        <!-- Feed de Posts estilo X / Twitter -->
        ${visible.length ? visible.map(p => {
          const roots = p.comments.filter(c => !c.parent_comment_id);
          const childrenOf = id => p.comments.filter(c => c.parent_comment_id === id);
          const threadOpen = X_OPEN_THREADS.has(p.id) || Boolean(X_REPLY_TO[p.id]);
          const replyTarget = X_REPLY_TO[p.id] || null;
          const canDel = p.author_user_id === ME.id || hasTag('ADMIN');
          const bookmarked = X_BOOKMARKS.has(p.id);
          const rolePills = p.is_system_bot
            ? `<span class="tagp t-g" style="font-size:10px;padding:1px 6px">NEWS OFICIAL</span>`
            : (p.author_tags || []).filter(t => t !== 'JOGADOR').map(rtag).join('');

          return `<article class="x-tweet">
            <div class="x-avcol">
              ${p.is_system_bot
                ? `<img src="assets/logo.webp" width="46" height="46" style="border-radius:50%;display:block;box-shadow:0 0 0 2px var(--G)" alt="">`
                : av(null, 46)}
              ${threadOpen ? `<div class="x-tline"></div>` : ''}
            </div>
            <div style="min-width:0">
              <div class="x-tw-hd">
                <div class="x-tw-au">
                  <strong>${esc(p.author_name)}</strong>
                  ${verifiedBadgeFor(p.is_system_bot, p.author_tags)}
                  ${rolePills}
                  <span class="mute">@${esc(p.author_handle)} · ${timeAgo(p.created_at)}</span>
                </div>
                ${canDel ? `<button type="button" class="x-act a-del" style="padding:5px" data-x-del="${p.id}" title="Excluir postagem">${XI.del}</button>` : ''}
              </div>

              <div class="x-tw-body">${formatTweetBody(p.content)}</div>

              ${p.media_url ? `<div class="x-media">${isVideoUrl(p.media_url)
                ? `<video src="${esc(p.media_url)}" controls playsinline preload="metadata"></video>`
                : `<img src="${esc(p.media_url)}" alt="Mídia da postagem" loading="lazy" data-x-zoom="${esc(p.media_url)}" onerror="this.parentElement.style.display='none'">`}</div>` : ''}

              <div class="x-acts">
                <button type="button" class="x-act a-cmt${threadOpen ? ' on' : ''}" data-x-thread="${p.id}" title="Responder">${XI.cmt}<span>${p.comments.length || ''}</span></button>
                <button type="button" class="x-act a-rt" data-x-quote="${p.id}" title="Citar / Repostar">${XI.rt}<span>Citar</span></button>
                <button type="button" class="x-act a-lk${p.liked_by_me ? ' on' : ''}" data-like="${p.id}" title="Curtir">${p.liked_by_me ? XI.lkF : XI.lk}<span>${p.likes_count || ''}</span></button>
                <button type="button" class="x-act a-bm${bookmarked ? ' on' : ''}" data-x-bm="${p.id}" title="${bookmarked ? 'Remover dos salvos' : 'Salvar post'}">${bookmarked ? XI.bmF : XI.bm}</button>
                <button type="button" class="x-act a-sh" data-x-share="${p.id}" title="Compartilhar">${XI.sh}</button>
              </div>

              ${threadOpen ? `<div class="x-thread">
                ${roots.map(cm => `
                  <div class="x-reply">
                    <div>${av(null, 34)}</div>
                    <div>
                      <div style="display:flex;justify-content:space-between;gap:8px;align-items:center">
                        <span><strong>${esc(cm.author_name)}</strong> <span class="mute">@${esc(cm.author_handle)} · ${timeAgo(cm.created_at)}</span></span>
                        <button type="button" class="x-act a-cmt" style="padding:3px 7px;font-size:12px" data-x-reply-post="${p.id}" data-x-reply-cid="${cm.id}" data-x-reply-h="${esc(cm.author_handle)}">Responder</button>
                      </div>
                      <p style="margin-top:3px;line-height:1.45">${formatTweetBody(cm.content)}</p>
                    </div>
                  </div>
                  ${childrenOf(cm.id).map(sub => `<div class="x-reply sub">
                    <div>${av(null, 28)}</div>
                    <div><strong>${esc(sub.author_name)}</strong> <span class="mute">@${esc(sub.author_handle)} · ${timeAgo(sub.created_at)}</span><p style="margin-top:3px;line-height:1.45">${formatTweetBody(sub.content)}</p></div>
                  </div>`).join('')}
                `).join('')}
                ${replyTarget ? `<div style="display:flex;align-items:center;justify-content:space-between;font-size:12px;color:var(--gold);padding:5px 10px;background:color-mix(in srgb,var(--G) 10%,transparent);border-radius:8px">
                  <span>Respondendo a <strong>@${esc(replyTarget.handle)}</strong></span>
                  <button type="button" style="background:none;border:0;color:var(--ink);cursor:pointer;font-weight:800" data-x-reply-clear="${p.id}">×</button>
                </div>` : ''}
                <form style="display:flex;align-items:center;gap:8px" data-cmt-form="${p.id}">
                  ${av(null, 32)}
                  <input name="content" required maxlength="600" placeholder="${replyTarget ? `Responder @${esc(replyTarget.handle)}...` : 'Postar sua resposta...'}" style="flex:1;min-height:38px;border-radius:999px;border:1px solid var(--line);background:var(--card2);color:var(--ink);padding:0 14px;font:13.5px var(--bd)">
                  <button class="btn gold sm" type="submit" style="border-radius:999px">Responder</button>
                </form>
              </div>` : ''}
            </div>
          </article>`;
        }).join('') : `<div class="empty" style="margin:28px"><b>Nada por aqui ainda</b>Publique a primeira resenha da rodada acima ou limpe os filtros!</div>`}
      </div>

      <!-- COLUNA DIREITA: Busca + O que está acontecendo + Membros da SLT -->
      <aside class="x-side x-right">
        <div class="x-searchbox">
          ${XI.srch}
          <input class="x-search" id="xSearchInput" value="${esc(X_QUERY)}" placeholder="Buscar no TalaGram">
        </div>

        <div class="x-card">
          <div class="x-card-hd">O que está acontecendo</div>
          ${lead ? `<button type="button" class="x-trend" data-x-q="${esc(lead.c.s)}"><small>Série A · Líder atual</small><strong>${esc(lead.c.n)} — ${lead.pts} pontos</strong><small>${lead.v}V ${lead.e}E ${lead.d}D · Saldo ${lead.sg > 0 ? '+' : ''}${lead.sg}</small></button>` : ''}
          ${topG ? `<button type="button" class="x-trend" data-x-q="${esc(topG.p.t)}"><small>Artilharia · EA FC Pro Clubs</small><strong>${esc(topG.p.t)} (${topG.g} gols)</strong><small>${esc(C[topG.p.c].n)} · Nota média ${dec(topG.nota)}</small></button>` : ''}
          ${latestM ? `<a class="x-trend" href="#partida-${esc(latestM.matchId)}"><small>Último placar · EA FC</small><strong>${esc(latestM.homeName)} ${latestM.homeGoals} × ${latestM.awayGoals} ${esc(latestM.awayName)}</strong><small>Abrir súmula completa →</small></a>` : ''}
          <div style="padding:8px 16px 4px"><small class="mute" style="font-size:11.5px;font-weight:700;text-transform:uppercase;letter-spacing:.3px">Assuntos do momento</small></div>
          <div class="x-tags-row">
            ${topTags.map(([tag, cnt]) => `<button type="button" class="x-tool" data-x-q="${esc(tag)}">${esc(tag)}${cnt ? ` · ${cnt}` : ''}</button>`).join('')}
          </div>
        </div>

        <div class="x-card">
          <div class="x-card-hd">Membros na SLT</div>
          ${membersList.map(m => `<div class="x-who">
            ${m.is_bot ? `<img src="assets/logo.webp" width="38" height="38" style="border-radius:50%;box-shadow:0 0 0 1.5px var(--G)" alt="">` : av(null, 38)}
            <div style="min-width:0;flex:1">
              <div style="display:flex;align-items:center;gap:4px"><strong style="font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(m.display_name)}</strong>${verifiedBadgeFor(m.is_bot, m.tags)}</div>
              <small class="mute" style="display:block;font-size:12px">@${esc(m.handle)}</small>
            </div>
            <button type="button" class="btn ghost sm" style="border-radius:999px;min-height:30px;padding:0 12px;font-size:12px" data-x-q="@${esc(m.handle)}">Posts</button>
          </div>`).join('')}
        </div>

        ${TV_STATE ? `<a class="x-card" href="#tv" style="display:block;padding:12px">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
            <strong style="font:700 14.5px/1.1 var(--hd)">SLT TV · talatv2025</strong>
            <span class="tagp ${TV_STATE.is_live ? 't-p' : 't-g'}" style="font-size:10px">${TV_STATE.is_live ? '● AO VIVO' : '▶ VOD'}</span>
          </div>
          ${TV_STATE.vods?.[0]?.thumbnail ? `<img src="${esc(TV_STATE.vods[0].thumbnail)}" alt="" style="width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:10px;display:block;margin-bottom:6px">` : ''}
          <small class="mute" style="display:block;font-size:12px">${esc(TV_STATE.is_live ? (TV_STATE.stream?.title || 'Transmissão ao vivo') : (TV_STATE.vods?.[0]?.title || 'Assistir VODs oficiais'))}</small>
        </a>` : ''}
      </aside>
    </div>
  </div></section>`;
}

/* ---------- Comunidade SLT — ABERTO A VISITANTES (5 sub-abas — Secao 5.8 v2) ---------- */
function renderCommunityDoc(rawText) {
  const blocks = String(rawText || '').split(/\n\n+/).map(b => b.trim()).filter(Boolean);
  if (!blocks.length) return `<div class="empty"><b>Conteúdo em atualização pela administração</b></div>`;
  return blocks.map((blk, i) => {
    const lines = blk.split('\n').map(l => l.trim()).filter(Boolean);
    const title = lines[0];
    const body = lines.slice(1);
    return `<div class="panel rv" style="--i:${i};margin-bottom:14px">
      <h3 style="color:var(--gold)">${esc(title)}</h3>
      ${body.length ? `<div style="display:grid;gap:8px;margin-top:8px">${body.map(l => `<p style="line-height:1.6">${esc(l)}</p>`).join('')}</div>` : ''}
    </div>`;
  }).join('');
}

function comunidade() {
  const tabs = [
    ['regulamento', 'Regulamento do Campeonato'],
    ['convivio',    'Regras de Bom Convívio'],
    ['inscricao',   'Inscrição Próxima Temporada'],
    ['suporte',     'Suporte à Liga']
  ];
  if (COM_TAB === 'draft') COM_TAB = 'regulamento';
  const cm = CFG.community || {};
  let bodyHtml = '';

  if (COM_TAB === 'regulamento') {
    bodyHtml = `<div class="grid2">
      <div>${renderCommunityDoc(cm.rules)}</div>
      <div class="stackp">
        <div class="panel rv">
          <h3>Inscrição Próxima Temporada</h3>
          <span class="tagp t-g" style="margin:4px 0 10px">Inscrições Abertas</span>
          <p class="mute" style="font-size:14px;margin-bottom:14px">Garanta sua vaga na próxima temporada da SLT preenchendo sua EA ID e um contato direto.</p>
          <button class="btn gold sm" data-comtab="inscricao" type="button">Ir para Formulário de Inscrição →</button>
        </div>
        <div class="panel rv" style="--i:1">
          <h3>Central de Suporte</h3>
          <p class="mute" style="font-size:14px;margin:6px 0 12px">Dúvidas, reclamações ou problemas de acesso? Fale diretamente com a diretoria.</p>
          <button class="btn ghost sm" data-comtab="suporte" type="button">Abrir Chamado de Suporte</button>
        </div>
      </div>
    </div>`;
  } else if (COM_TAB === 'convivio') {
    bodyHtml = `<div style="max-width:860px">${renderCommunityDoc(cm.conduct)}</div>`;
  } else if (COM_TAB === 'draft') {
    bodyHtml = `<div style="max-width:860px">${renderCommunityDoc(cm.draft)}
      <div class="panel" style="margin-top:16px;display:flex;flex-wrap:wrap;gap:14px;align-items:center;justify-content:space-between">
        <div><strong>Quer participar do próximo Draft?</strong><p class="mute" style="font-size:14px">Faça sua pré-inscrição pública agora mesmo.</p></div>
        <button class="btn gold" data-comtab="inscricao" type="button">Fazer pré-inscrição</button>
      </div>
    </div>`;
  } else if (COM_TAB === 'inscricao') {
    bodyHtml = `<div class="grid2">
      <form class="panel fgrid rv" id="seasonRegForm">
        <h3>Pré-inscrição · Próxima Temporada SLT</h3>
        <p class="mute" style="font-size:14px">Aberto para novos e atuais atletas. <strong>Atenção:</strong> é obrigatório informar pelo menos um contato direto (<strong>WhatsApp OU Discord</strong>).</p>
        <div class="fgrid2">
          <div class="fld"><label>Nome Real *</label><input id="srReal" required placeholder="Ex: Pedro Henrique Silva" value="${esc(ME?.real_name || '')}"></div>
          <div class="fld"><label>Nome do Jogador (Apelido) *</label><input id="srPlayer" required placeholder="Ex: Pedrinho" value="${esc(ME?.display_name || '')}"></div>
        </div>
        <div class="fld"><label>ID da EA (Gamertag) *</label><input id="srEa" required placeholder="Ex: DIDILSU_BR" value="${esc(ME?.ea_id || '')}"></div>
        <div class="fgrid2">
          <div class="fld"><label>WhatsApp (obrigatório se sem Discord)</label><input id="srWhats" placeholder="(11) 99999-9999" value="${esc(ME?.whatsapp_contact || '')}"></div>
          <div class="fld"><label>Discord (obrigatório se sem WhatsApp)</label><input id="srDiscord" placeholder="seunick#0000 ou @seunick" value="${esc(ME?.discord_contact || '')}"></div>
        </div>
        <div id="srFeedback"></div>
        <button class="btn gold" type="submit">Enviar Pré-inscrição</button>
      </form>
      <div class="stackp">
        <div class="panel rv" style="--i:1">
          <h3>Como funciona a inscrição?</h3>
          <ul style="margin:8px 0 0;padding-left:20px;color:var(--mute)">
            <li>Qualquer jogador (mesmo sem conta criada) pode enviar a pré-inscrição.</li>
            <li>Preencha sua <strong>ID da EA</strong> exata e ao menos um contato (<strong>WhatsApp ou Discord</strong>) para a diretoria chamar você no grupo oficial.</li>
            <li>Para já montar seu Card FIFA e acessar o TalaGram e o Mercado, <a href="#cadastro" style="color:var(--gold);text-decoration:underline">crie sua conta na SLT</a>.</li>
          </ul>
        </div>
      </div>
    </div>`;
  } else {
    bodyHtml = `<div class="grid2">
      <div class="panel rv">
        <h3>Abrir chamado de suporte</h3>
        <p class="mute" style="margin-bottom:14px">Não conseguiu cadastrar sua conta, teve problema com vínculo de clube ou erro em súmula? Envie abaixo ou escreva para <strong style="color:var(--gold)">${esc(CFG.support_email)}</strong>.</p>
        <form class="fgrid" id="pageSupportForm">
          <div class="fld"><label>Seu E-mail</label><input type="email" id="psEmail" required value="${esc(ME?.email || '')}" placeholder="voce@email.com"></div>
          <div class="fld"><label>Assunto</label>
            <select id="psSubject"><option>Problema no Cadastro</option><option>Dúvida</option><option>Erro de Súmula</option><option>Reclamação</option><option>Outros</option></select>
          </div>
          <div class="fld"><label>Mensagem</label><textarea id="psMsg" required placeholder="Descreva o que aconteceu (informe e-mail, EA ID e clube, se aplicável)..."></textarea></div>
          <div id="psFeedback"></div>
          <button class="btn gold" type="submit">Enviar chamado</button>
        </form>
      </div>
      <div class="panel rv" style="--i:1">
        <h3>Perguntas Frequentes</h3>
        <div style="display:grid;gap:14px;margin-top:10px">
          <div><strong>Como funciona o vínculo ao meu clube?</strong><p class="mute" style="font-size:14px">Ao se cadastrar, você entra como Free Agent. Apenas a Administração (tag ADMIN) vincula oficialmente atletas aos elencos dos 8 clubes no Painel Admin.</p></div>
          <div><strong>Por que algumas abas pedem login?</strong><p class="mute" style="font-size:14px">Para proteger os dados dos atletas e manter a liga organizada, Série A, Copa, Supercopa, Jogadores, Mercado, Notícias, SLT TV e TalaGram são exclusivos para cadastrados.</p></div>
          <div><strong>E-mail oficial da liga</strong><p class="mute" style="font-size:14px"><strong style="color:var(--gold)">${esc(CFG.support_email)}</strong></p></div>
        </div>
      </div>
    </div>`;
  }

  return ph('Comunidade SLT', 'Regulamentos, regras de convivência, Draft, pré-inscrições e suporte oficial da liga (aberto ao público)', hasTag('ADMIN') ? `<a class="btn ghost sm" href="#admin">Editar textos no Admin</a>` : '') + `<section class="band"><div class="wrap">
    <div class="chips" style="margin-bottom:22px">
      ${tabs.map(([k, lab]) => `<button class="chip${COM_TAB === k ? ' on' : ''}" data-comtab="${k}" type="button">${lab}</button>`).join('')}
    </div>
    ${bodyHtml}
  </div></section>`;
}

/* ---------- News + 4 Reações + Publicação/Edição/Exclusão (Admin & Presidente) ---------- */
function canEditNews(n) {
  if (!ME || !n || !n.db_id) return false;
  if (hasTag('ADMIN')) return true;
  if (hasTag('PRESIDENTE') && (n.author_user_id === ME.id || (ME.club_id && n.club_id === ME.club_id))) return true;
  return false;
}

function news() {
  const listAll = allNews();
  const cats = ['Todas', ...new Set(listAll.map(n => n.cat))];
  if (!cats.includes(NCAT)) NCAT = 'Todas';
  const L = listAll.filter(n => NCAT === 'Todas' || n.cat === NCAT);
  const canPublish = hasTag('ADMIN') || hasTag('PRESIDENTE');
  const editItem = NEWS_EDIT_ITEM;

  const composer = canPublish && (NEWS_FORM_OPEN || editItem) ? `<form class="panel fgrid rv" id="inlineNewsForm" style="margin-bottom:24px;border-color:var(--G)">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px">
      <h3>${editItem ? `Editar Matéria #${editItem.db_id}` : (hasTag('ADMIN') ? 'Publicar Matéria Oficial (replicada no TalaGram como Talarico Romano)' : 'Publicar Nota Oficial do Clube (replicada no seu TalaGram)')}</h3>
      <button class="btn ghost sm" data-close-news-form="1" type="button">Cancelar</button>
    </div>
    <input type="hidden" id="inEditId" value="${editItem ? editItem.db_id : ''}">
    <div class="fld"><label>Título *</label><input id="inTitle" required value="${esc(editItem ? editItem.t : '')}" placeholder="Ex: Contratação oficial, comunicado do clube..."></div>
    <div class="fld"><label>Resumo *</label><input id="inSum" required value="${esc(editItem ? editItem.sum : '')}" placeholder="Resumo exibido no card e replicado automaticamente no TalaGram"></div>
    <div class="fgrid2">
      <div class="fld"><label>Categoria</label>
        <select id="inCat">
          ${['Oficial SLT','Nota de Clube','Transferências','Série A','Copa SLT','Supercopa','Punições & Tribunal'].map(c => `<option${(editItem?.cat || (hasTag('ADMIN') ? 'Oficial SLT' : 'Nota de Clube')) === c ? ' selected' : ''}>${c}</option>`).join('')}
        </select>
      </div>
      ${hasTag('ADMIN')
        ? `<div class="fld"><label>Clube relacionado</label><select id="inClub"><option value="">Nenhum (Geral SLT)</option>${C.map(c => `<option value="${c.id}"${editItem?.club_id === c.id ? ' selected' : ''}>${esc(c.n)}</option>`).join('')}</select></div>`
        : `<div class="fld"><label>Clube</label><input disabled value="${esc(ME.club_id ? (clubById(ME.club_id)?.n || ME.club_id) : 'Sem clube vinculado')}"></div>`}
    </div>
    <div class="fld"><label>Texto completo *</label><textarea id="inBody" required placeholder="Escreva a matéria completa...">${esc(editItem ? (editItem.body || []).join('\n') : '')}</textarea></div>
    <div id="inFeedback"></div>
    <div style="display:flex;gap:10px;justify-content:flex-end">
      <button class="btn gold" type="submit">${editItem ? 'Salvar alterações' : 'Publicar + Sincronizar no TalaGram'}</button>
    </div>
  </form>` : '';

  const cardWithMod = (n, i) => `<div class="panel rv" style="--i:${i || 0};padding:14px;display:flex;flex-direction:column;gap:8px">
    <a class="na" href="#noticia-${esc(n.id)}" style="flex:1">
      ${ncover(n)}
      <span class="meta"><span class="tagp t-g">${esc(n.cat)}</span>${dfmt(n.d)} · ${esc(n.author || 'Redação SLT')}</span>
      <h3 style="font-size:25px">${esc(n.t)}</h3>
      <p>${esc(n.sum)}</p>
    </a>
    ${n.synced_talagram ? `<span class="tagp t-p" style="align-self:flex-start;font-size:11px">📢 Sincronizado automaticamente no TalaGram</span>` : ''}
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding-top:8px;border-top:1px solid var(--line)">
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        ${REACTIONS.map(em => `<button class="rxbtn${MY_RX[n.id] === em ? ' on' : ''}" style="min-height:32px;padding:0 10px;font-size:13px" data-rx-key="${esc(n.id)}" data-rx-em="${em}" type="button">${em} ${(NEWS_RX[n.id] || {})[em] || 0}</button>`).join('')}
      </div>
      ${canEditNews(n) ? `<div style="display:flex;gap:6px">
        <button class="btn ghost sm" data-edit-news="${n.db_id}" type="button">Editar</button>
        <button class="btn danger sm" data-del-news="${n.db_id}" type="button">Excluir</button>
      </div>` : ''}
    </div>
  </div>`;

  return ph('Notícias SLT · Comunicados & Notas Oficiais', 'Notícias da diretoria, notas oficiais dos Presidentes e resumos reais da EA FC', canPublish ? `<button class="btn gold" data-open-news-form="1" type="button">+ Publicar Matéria</button>` : '') + `<section class="band"><div class="wrap">
    ${composer}
    <div class="chips" id="ncat" style="margin-bottom:22px">${cats.map(c => `<button class="chip${c === NCAT ? ' on' : ''}" data-n="${esc(c)}">${esc(c)}</button>`).join('')}</div>
    ${!L.length ? `<div class="empty"><b>Nenhuma notícia nesta categoria</b></div>` : `<div class="ngrid">${L.map(cardWithMod).join('')}</div>`}
  </div></section>`;
}

function noticia(id) {
  const listAll = allNews();
  const n = listAll.find(x => x.id === id);
  if (!n) return null;
  const rx = NEWS_RX[n.id] || {};
  const mine = MY_RX[n.id] || null;
  const others = listAll.filter(x => x !== n).slice(0, 3);
  return `<section class="band"><div class="wrap"><article class="art rv">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px">
      <a class="back" style="margin:0" href="#news">← Notícias SLT</a>
      ${canEditNews(n) ? `<div style="display:flex;gap:8px"><button class="btn ghost sm" data-edit-news="${n.db_id}" type="button">Editar matéria</button><button class="btn danger sm" data-del-news="${n.db_id}" type="button">Excluir</button></div>` : ''}
    </div>
    ${ncover(n)}
    <p class="na" style="margin-top:16px"><span class="meta" style="margin:0"><span class="tagp t-g">${esc(n.cat)}</span>${dtFull(n.d)} · ${esc(n.author || 'Redação SLT')}</span></p>
    <h1>${esc(n.t)}</h1><p class="mute" style="font-size:20px">${esc(n.sum)}</p>
    ${n.synced_talagram ? `<div style="margin-top:10px"><span class="tagp t-p">📢 Sincronizado automaticamente no TalaGram</span></div>` : ''}
    <div class="body">${(n.body || []).map(x => `<p>${esc(x)}</p>`).join('')}</div>
    <div class="rxbar">
      ${REACTIONS.map(em => `<button class="rxbtn${mine === em ? ' on' : ''}" data-rx-key="${esc(n.id)}" data-rx-em="${em}" type="button">${em} <span>${rx[em] || 0}</span></button>`).join('')}
    </div>
  </article>
  ${others.length ? `<div style="max-width:1240px;margin:44px auto 0"><h2 style="margin-bottom:16px">Mais notícias</h2><div class="ngrid">${others.map(ncard).join('')}</div></div>` : ''}
  </div></section>`;
}

/* ---------- SLT TV: Ao Vivo -> Fallback automatico para VODs + Chat Nativo ---------- */
function tvHomePreview() {
  if (!TV_STATE) return '';
  const live = TV_STATE.is_live;
  const vods = TV_STATE.vods || [];
  const firstVod = vods[0] || null;
  if (!live && !firstVod) return '';
  const title = live ? (TV_STATE.stream?.title || 'Transmissão ao vivo') : firstVod.title;
  const sub = live
    ? `AO VIVO agora · ${TV_STATE.stream?.viewers_count || 0} assistindo em twitch.tv/${TV_STATE.channel}`
    : `Canal offline · Reproduzindo último VOD (${fmtDur(firstVod.duration_sec)}) · twitch.tv/${TV_STATE.channel}`;
  return `<section class="band alt" style="padding-block:22px"><div class="wrap">
    <a href="#tv" class="panel rv" style="display:grid;grid-template-columns:minmax(0,240px) minmax(0,1fr) auto;gap:18px;align-items:center;border-color:${live ? 'var(--P)' : 'color-mix(in srgb,var(--G) 45%,var(--line))'}">
      <div style="position:relative;aspect-ratio:16/9;border-radius:10px;overflow:hidden;background:#04081a">
        ${firstVod && firstVod.thumbnail ? `<img src="${esc(firstVod.thumbnail)}" alt="" style="width:100%;height:100%;object-fit:cover;display:block">` : `<img src="assets/logo.webp" alt="" style="width:100%;height:100%;object-fit:contain">`}
        <span class="tagp ${live ? 't-p' : 't-g'}" style="position:absolute;left:8px;top:8px;background:rgba(8,13,26,.88)">${live ? '● AO VIVO' : '▶ VOD'}</span>
      </div>
      <div>
        <small class="mute" style="font-weight:800;text-transform:uppercase">SLT TV · twitch.tv/${esc(TV_STATE.channel)}</small>
        <h3 style="margin:2px 0 4px">${esc(title)}</h3>
        <p class="mute" style="font-size:14px">${esc(sub)}</p>
      </div>
      <span class="btn ${live ? 'pink' : 'gold'}">Assistir na SLT TV</span>
    </a>
  </div></section>`;
}

function tv() {
  const canEmbed = /^https?:$/.test(location.protocol);
  const host = location.hostname || 'localhost';
  const state = TV_STATE || {channel: TV_CH, is_live: false, stream: null, active_mode: 'channel', active_vod_id: null, vods: []};
  const vods = state.vods || [];
  const chSafe = encodeURIComponent(state.channel || TV_CH);

  // Decide modo ativo: se usuario clicou num VOD -> VOD; senao se ao vivo -> LIVE; senao -> ultimo VOD automaticamente!
  const playingVodId = TV_VOD_ID || (!state.is_live ? (state.active_vod_id || (vods[0] && vods[0].id) || null) : null);
  const playingLive = !playingVodId && state.is_live;
  const activeVod = playingVodId ? vods.find(v => v.id === playingVodId) : null;

  const iframeSrc = playingVodId
    ? `https://player.twitch.tv/?video=${encodeURIComponent(playingVodId)}&parent=${encodeURIComponent(host)}&autoplay=true&muted=true`
    : `https://player.twitch.tv/?channel=${chSafe}&parent=${encodeURIComponent(host)}&autoplay=true&muted=true`;

  const player = canEmbed
    ? `<div class="scr"><iframe src="${iframeSrc}" allowfullscreen title="SLT TV · ${esc(state.channel)}"></iframe></div>`
    : `<div class="empty"><a class="btn gold" href="https://www.twitch.tv/${chSafe}" target="_blank" rel="noopener">Abrir twitch.tv/${esc(state.channel)}</a></div>`;

  const statusBadge = playingLive
    ? `<span class="livepill" style="margin:0;color:var(--pink)"><span class="dot"></span>AO VIVO · ${state.stream?.viewers_count || 0} assistindo</span>`
    : playingVodId
      ? `<span class="tagp t-g">▶ Reproduzindo VOD · Canal offline</span>`
      : `<span class="tagp t-warn">Canal offline</span>`;

  const nowPlayingTitle = playingLive
    ? (state.stream?.title || `Ao vivo em twitch.tv/${state.channel}`)
    : activeVod
      ? activeVod.title
      : `twitch.tv/${state.channel}`;

  const vodGrid = vods.length ? `<div style="margin-top:32px">
    <div class="head">
      <h2>Acervo de Replays e VODs (${vods.length})</h2>
      ${state.is_live && playingVodId ? `<button class="btn pink sm" data-tv-live="1" type="button">Voltar para o AO VIVO</button>` : `<a class="more" href="https://www.twitch.tv/${chSafe}/videos" target="_blank" rel="noopener">Ver todos na Twitch ↗</a>`}
    </div>
    <div class="ngrid">${vods.map(v => {
      const isPlaying = v.id === playingVodId;
      return `<button type="button" data-vod-id="${esc(v.id)}" class="panel" style="text-align:left;padding:12px;cursor:pointer;border-color:${isPlaying ? 'var(--G)' : 'var(--line)'};box-shadow:${isPlaying ? '0 0 0 2px color-mix(in srgb,var(--G) 35%,transparent)' : 'var(--sh)'}">
        <div style="position:relative;aspect-ratio:16/9;border-radius:10px;overflow:hidden;background:#04081a;margin-bottom:10px">
          ${v.thumbnail ? `<img src="${esc(v.thumbnail)}" alt="" loading="lazy" style="width:100%;height:100%;object-fit:cover;display:block">` : ''}
          <span style="position:absolute;right:8px;bottom:8px;background:rgba(4,8,20,.85);color:#fff;font-size:12px;font-weight:700;padding:2px 7px;border-radius:6px">${fmtDur(v.duration_sec)}</span>
          ${isPlaying ? `<span style="position:absolute;left:8px;top:8px;background:var(--G);color:#1d1405;font-size:11px;font-weight:800;padding:2px 8px;border-radius:6px;text-transform:uppercase">Reproduzindo</span>` : ''}
        </div>
        <strong style="display:block;font-size:15px;line-height:1.3;margin-bottom:4px">${esc(v.title)}</strong>
        <small class="mute">${dfmt(parseDate(v.published_at))} · ${v.views} visualizações</small>
      </button>`;
    }).join('')}</div>
  </div>` : '';

  return ph('SLT TV', `Canal oficial twitch.tv/${esc(state.channel)} · Reproduz VODs automaticamente quando offline`, statusBadge) + `<section class="band"><div class="wrap">
    <div class="tvg">
      <div class="rv">
        <form class="linkform" id="tvForm" style="margin-top:0;margin-bottom:14px">
          <input id="tvInput" value="${esc(TV_CH)}" placeholder="Canal na Twitch (ex: talatv2025)" aria-label="Canal na Twitch">
          <button class="btn gold" type="submit">Carregar canal</button>
          <a class="btn ghost" href="https://www.twitch.tv/${chSafe}" target="_blank" rel="noopener">Abrir na Twitch</a>
        </form>
        ${player}
        <div style="margin-top:12px;display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center">
          <div><strong style="font-size:18px;display:block">${esc(nowPlayingTitle)}</strong><small class="mute">Player único ativo · ${playingLive ? 'Transmissão ao vivo' : activeVod ? `VOD #${activeVod.id} · ${fmtDur(activeVod.duration_sec)}` : `twitch.tv/${state.channel}`}</small></div>
        </div>
      </div>
      <div class="panel chat rv" style="--i:1">
        <div class="chh"><h3>Chat nativo SLT TV</h3><span class="mute" style="font-size:13px">Tempo real · exclusivo para usuários logados</span></div>
        <div class="msgs" id="msgs">
          ${TV_MSGS.length
            ? TV_MSGS.map(m => `<p class="msg">${(m.tags || []).slice(0, 1).map(rtag).join('')} <span class="u" style="color:var(--gold)">${esc(m.author_name)}:</span>${esc(m.message)}</p>`).join('')
            : `<p class="mute" style="font-size:14px;text-align:center;margin-top:24px">Chat aberto! Nenhuma mensagem ainda.</p>`}
        </div>
        ${ME
          ? `<form class="chf" id="chf"><input id="chin" placeholder="Enviar mensagem no chat SLT..." aria-label="Mensagem" autocomplete="off"><button class="btn pink" style="padding:0 14px">Enviar</button></form>`
          : `<div class="chf" style="justify-content:center;flex-wrap:wrap"><span class="mute" style="font-size:13px">Faça login para participar do chat</span><a class="btn gold sm" href="#login">Entrar</a><a class="btn ghost sm" href="#cadastro">Cadastrar</a></div>`}
      </div>
    </div>
    ${vodGrid}
    <div class="panel" style="margin-top:28px"><h3>Últimos jogos registrados na EA FC</h3>${byDay(MATCHES.slice(0, 6))}</div>
  </div></section>`;
}

/* ---------- Suporte & Regulamento (atalhos diretos para Comunidade) ---------- */
function suporte() {
  COM_TAB = 'suporte';
  return comunidade();
}

/* ---------- Acesso & Cadastro Estruturado (Secao 3.1 v2 + Wireframe 00000039) ---------- */
function authDualPage(focus) {
  if (ME) { location.hash = '#meu-perfil'; return ''; }
  return ph('Acesso e Cadastro de Atletas', 'Faça parte da Super Liga Talaricos — EA Sports FC Pro Clubs') + `<section class="band"><div class="wrap">
    <div class="grid2" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr));align-items:start">
      <div class="panel rv" style="${focus === 'login' ? 'border-color:var(--G)' : ''}">
        <h3>Entrar na SLT</h3>
        <p class="mute" style="font-size:14px;margin-bottom:14px">Acesse sua conta de jogador com seu e-mail e senha</p>
        <form class="fgrid" id="loginForm">
          <div class="fld"><label>E-mail</label><input type="text" id="logIdent" required placeholder="seu.email@exemplo.com"></div>
          <div class="fld"><label>Senha</label><input type="password" id="logPass" required placeholder="••••••••"></div>
          <label class="chk"><input type="checkbox" id="logRemember"> Lembrar de mim (30 dias)</label>
          <div id="logErr"></div>
          <button class="btn gold" type="submit">Entrar no portal →</button>
        </form>
        <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--line);display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;font-size:14px">
          <span class="mute">Novo na liga? Cadastre-se ao lado</span>
          <button type="button" id="forgotToggle" style="background:none;border:0;color:var(--gold);cursor:pointer;text-decoration:underline">Esqueceu a senha?</button>
        </div>
        <form class="fgrid" id="forgotForm" style="display:none;margin-top:14px;padding-top:14px;border-top:1px dashed var(--line)">
          <div class="fld"><label>E-mail para recuperação (link válido por 30 min)</label><input type="email" id="forgotEmail" required placeholder="voce@email.com"></div>
          <div id="forgotMsg"></div>
          <button class="btn ghost sm" type="submit">Solicitar recuperação</button>
        </form>
      </div>

      <div class="panel rv" style="--i:1;${focus === 'cadastro' ? 'border-color:var(--G)' : ''}">
        <h3>Cadastro de Atleta</h3>
        <p class="mute" style="font-size:14px;margin-bottom:14px">Crie seu perfil completo e entre como Free Agent (a Administração vincula seu clube oficial)</p>
        <form class="fgrid" id="registerForm">
          <div class="fgrid2">
            <div class="fld"><label>E-mail *</label><input type="email" id="regEmail" required placeholder="jogador@email.com"></div>
            <div class="fld"><label>ID da EA (Gamertag) *</label><input type="text" id="regEa" required placeholder="Ex: DIDILSU_BR"></div>
            <div class="fld"><label>Nome do Jogador (Apelido em campo) *</label><input type="text" id="regPlayerName" required placeholder="Ex: Pedrinho"></div>
            <div class="fld"><label>Nome Real *</label><input type="text" id="regRealName" required placeholder="Ex: Pedro Henrique Silva"></div>
            <div class="fld"><label>Idade *</label><input type="number" id="regAge" required min="13" max="80" placeholder="Ex: 22"></div>
            <div class="fld"><label>Senha * (mín. 6 caracteres)</label><input type="password" id="regPass" required minlength="6" placeholder="••••••••"></div>
          </div>
          <div class="fld">
            <label>Selecione até 3 Posições (Pro Clubs) *</label>
            <div style="display:flex;flex-wrap:wrap;gap:6px" id="regPosWrap">
              ${ALL_TACTICAL_POS.map(pos => `<label class="chip" style="display:inline-flex;align-items:center;gap:6px;min-height:34px;padding:0 11px;font-size:13px"><input type="checkbox" name="regpos" value="${pos}" style="display:none">${pos}</label>`).join('')}
            </div>
          </div>
          <div id="regErr"></div>
          <button class="btn gold" type="submit">Criar conta de jogador →</button>
          <p class="note">Problemas no cadastro? Clique no botão <strong>?</strong> de suporte ou acesse <a href="#comunidade" style="color:var(--gold);text-decoration:underline">Comunidade → Suporte</a>.</p>
        </form>
      </div>
    </div>
  </div></section>`;
}
const cadastro = () => authDualPage('cadastro');
const login = () => authDualPage('login');

function meuPerfil() {
  if (!ME) {
    return ph('Meu Perfil · Card FIFA', 'Personalize seus dados de atleta e vincule sua EA ID') +
      authGate('Acesse seu Card FIFA', 'Faça login ou crie sua conta para configurar sua EA ID, posições táticas, horários e status Free Agent.', [
        ['Sync automático', 'Sua EA ID identifica seu clube na EA FC'],
        ['Até 6 posições', 'Defina posição primária e secundárias'],
        ['Privacidade garantida', 'Seus contatos ficam protegidos contra scraping']
      ]);
  }
  const club = ME.club_id ? clubById(ME.club_id) : null;
  const eaMem = ME_EA && ME_EA.member ? ME_EA.member : null;
  const selectedPos = new Set(ME.positions || []);
  const myCard = buildFutCardFromMe();

  return ph('Meu Perfil · Card FIFA', `Conectado como @${esc(ME.talagram_handle)}`) + `<section class="band"><div class="wrap grid2">
    <div class="stackp">
      <div class="panel rv" style="border-color:color-mix(in srgb,var(--G) 50%,var(--line))">
        <div style="display:flex;gap:24px;align-items:center;flex-wrap:wrap;justify-content:center">
          <div style="flex:none">${futCardHTML(myCard, {lg: true, noLink: true, hoverable: true})}</div>
          <div style="flex:1;min-width:220px">
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">${(ME.tags || []).map(rtag).join('')} ${ME.ea_club_verified ? `<span class="tagp t-ok" style="font-size:10px">Sincronizado EA FC</span>` : ''}</div>
            <h2 style="font-size:32px">${esc(ME.display_name)}</h2>
            <p class="mute">@${esc(ME.talagram_handle)}${ME.ea_id ? ` · EA ID: <strong>${esc(ME.ea_id)}</strong>` : ''}</p>
            <p class="mute" style="font-size:14px;margin-top:4px">${club ? esc(club.n) : 'Sem clube vinculado'}${ME.is_free_agent ? ' · <strong style="color:var(--gold)">Buscando Clube (Free Agent)</strong>' : ''}</p>
            <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:14px">
              <div class="seg">
                <button type="button" data-card-mode="fut" class="${CARD_MODE === 'fut' ? 'on' : ''}">FUT</button>
                <button type="button" data-card-mode="real" class="${CARD_MODE === 'real' ? 'on' : ''}">Reais</button>
              </div>
              <button type="button" class="btn gold sm" data-dl-card="me-card">Baixar PNG</button>
              <button type="button" class="btn pink sm" data-share-card="me-card">Postar no TalaGram</button>
              <button type="button" class="btn sm" id="btnPickAvatar">📷 Foto de Perfil</button>
              ${ME.avatar_url ? `<button type="button" class="btn sm" id="btnClearAvatar" style="color:var(--mute)">Remover Foto</button>` : ''}
              <input type="file" id="avatarFileInput" accept="image/*" style="display:none">
            </div>
            <p class="mute" style="font-size:12px;margin-top:8px">Sua foto de perfil vai automaticamente para o seu Card FIFA (PNG sem fundo fica ainda melhor!).</p>
          </div>
        </div>
        ${eaMem ? `<div class="figs" style="grid-template-columns:repeat(4,1fr);margin-top:16px">
          <div class="fig"><b style="color:var(--G)">${eaMem.overall || '—'}</b><span>OVR EA</span></div>
          <div class="fig"><b>${eaMem.gamesPlayed || 0}</b><span>Jogos</span></div>
          <div class="fig"><b>${eaMem.goals || 0}</b><span>Gols</span></div>
          <div class="fig"><b>${eaMem.assists || 0}</b><span>Assist.</span></div>
        </div>` : ''}
        ${AUTH_FLASH ? `<div class="okmsg" style="margin-top:14px">${esc(AUTH_FLASH)}</div>` : ''}
      </div>

      <form class="panel fgrid rv" style="--i:1" id="profileForm">
        <h3>Editar Card FIFA</h3>
        <div class="fgrid2">
          <div class="fld"><label>Nome do Jogador (em campo)</label><input id="pfName" value="${esc(ME.display_name || '')}"></div>
          <div class="fld"><label>Nome Real</label><input id="pfRealName" value="${esc(ME.real_name || '')}"></div>
          <div class="fld"><label>ID / Conta EA (Gamertag)</label><input id="pfEa" value="${esc(ME.ea_id || '')}" placeholder="Ex: DIDILSU_BR"></div>
          <div class="fld"><label>@TalaGram</label><input id="pfHandle" value="${esc(ME.talagram_handle || '')}"></div>
          <div class="fld"><label>Idade</label><input type="number" id="pfAge" min="13" max="80" value="${esc(ME.age || '')}"></div>
          <div class="fld"><label>Altura</label><input id="pfHeight" value="${esc(ME.height || '')}" placeholder="Ex: 1,80m"></div>
          <div class="fld"><label>Perna preferida</label>
            <select id="pfFoot">
              <option value="">Selecionar</option>
              ${['Direita','Esquerda','Ambidestro'].map(f => `<option${ME.preferred_foot === f ? ' selected' : ''}>${f}</option>`).join('')}
            </select>
          </div>
        </div>
        ${!club && ME_EA ? `<div class="okmsg">EA ID localizada no elenco real do <strong>${esc(ME_EA.club_name)}</strong> na API da EA! Aguarde a Administração confirmar seu vínculo oficial no Painel Admin.</div>` : ''}
        <div class="fld">
          <label>Posições táticas (até 6 — a 1ª marcada é primária)</label>
          <div style="display:flex;flex-wrap:wrap;gap:6px">${ALL_TACTICAL_POS.map(pos => `<label class="chip${selectedPos.has(pos) ? ' on' : ''}" style="display:inline-flex;align-items:center;gap:6px;min-height:36px;padding:0 12px"><input type="checkbox" name="pos" value="${pos}"${selectedPos.has(pos) ? ' checked' : ''} style="display:none">${pos}</label>`).join('')}</div>
        </div>
        <div class="fld"><label>Dias e horários disponíveis</label><input id="pfAvail" value="${esc(ME.availability || '')}" placeholder="Ex: Terça a quinta, 21h às 23h"></div>
        <div class="fld"><label>Bio de apresentação</label><textarea id="pfBio" placeholder="Fale sobre seu estilo de jogo...">${esc(ME.bio || '')}</textarea></div>
        <div class="fgrid2">
          <div class="fld"><label>Discord (protegido anti-scraping)</label><input id="pfDiscord" value="${esc(ME.discord_contact || '')}" placeholder="seunick"></div>
          <div class="fld"><label>WhatsApp (protegido anti-scraping)</label><input id="pfWhats" value="${esc(ME.whatsapp_contact || '')}" placeholder="(11) 99999-9999"></div>
        </div>
        <label class="chk"><input type="checkbox" id="pfFree"${ME.is_free_agent ? ' checked' : ''}> <strong>Buscando Clube / Free Agent</strong> (aparecer no Mercado)</label>
        <div id="pfFeedback"></div>
        <button class="btn gold" type="submit">Salvar perfil e sincronizar EA</button>
      </form>
    </div>

    <div class="stackp">
      <form class="panel fgrid rv" style="--i:2" id="passForm">
        <h3>Segurança · Alterar senha</h3>
        <div class="fld"><label>Senha atual</label><input type="password" id="pwCur" required></div>
        <div class="fld"><label>Nova senha (mín. 6 caracteres)</label><input type="password" id="pwNew" required minlength="6"></div>
        <div id="pwFeedback"></div>
        <button class="btn ghost" type="submit">Atualizar senha</button>
      </form>
      <div class="panel rv" style="--i:3">
        <h3>Privacidade Anti-Scraping</h3>
        <p class="mute" style="font-size:14px">Seu <strong>Discord</strong> e <strong>WhatsApp</strong> nunca são retornados em APIs públicas. Apenas você, <strong>Presidentes</strong> de clube e <strong>Admins</strong> autenticados conseguem visualizar seus contatos no Mercado.</p>
      </div>
    </div>
  </div></section>`;
}

/* ---------- Painel Admin (RBAC ADMIN) ---------- */
function adminPage() {
  if (!ME || !hasTag('ADMIN')) {
    return ph('Painel Admin', 'Acesso restrito a administradores') +
      authGate('Área restrita a ADMIN', 'Somente contas autenticadas com a tag ADMIN podem acessar o painel operacional da liga.', [
        ['Gestão de RBAC', 'Atribuir tags ADMIN, PRESIDENTE, STREAMER e JOGADOR'],
        ['Publicação Talarico Romano', 'Notícias oficiais replicadas automaticamente no TalaGram'],
        ['Auditoria e LGPD', 'Logs de ações críticas e exclusão segura de contas']
      ]);
  }
  const ad = ADMIN_DATA;
  if (!ad) return ph('Painel Admin', 'Carregando módulos...') + `<section class="band"><div class="wrap"><div class="empty"><b>Carregando Painel Admin...</b></div></div></section>`;
  const st = ad.settings || {};
  const winOpen = (st.transfer_window_open || 'true') === 'true';

  return ph('Painel Admin · SLT Clubs', 'Central operacional, RBAC, notícias oficiais, Supercopa, suporte e auditoria', `<button class="btn gold" id="adminSyncBtn" type="button">Sincronizar EA FC agora</button>`) + `<section class="band"><div class="wrap stackp">
    <div class="grid2">
      <form class="panel fgrid" id="adminNewsForm">
        <h3>Publicar Notícia Oficial (dispara no TalaGram como Talarico Romano)</h3>
        <div class="fld"><label>Título</label><input id="anTitle" required placeholder="Ex: Final da Copa SLT definida!"></div>
        <div class="fld"><label>Resumo</label><input id="anSum" required placeholder="Resumo curto para o card e TalaGram..."></div>
        <div class="fgrid2">
          <div class="fld"><label>Categoria</label><select id="anCat"><option>Oficial SLT</option><option>Série A</option><option>Copa SLT</option><option>Supercopa</option><option>Mercado</option></select></div>
          <div class="fld"><label>Clube relacionado (opcional)</label><select id="anClub"><option value="">Nenhum (Geral SLT)</option>${C.map(c => `<option value="${c.id}">${esc(c.n)}</option>`).join('')}</select></div>
        </div>
        <div class="fld"><label>Texto completo</label><textarea id="anBody" required placeholder="Corpo da notícia..."></textarea></div>
        <div id="anFeedback"></div>
        <button class="btn gold" type="submit">Publicar Notícia + TalaGram</button>
      </form>

      <form class="panel fgrid" id="adminSettingsForm">
        <h3>Mercado & Supercopa do Brasil</h3>
        <label class="chk"><input type="checkbox" id="asWin"${winOpen ? ' checked' : ''}> <strong>Janela de Transferências Aberta</strong></label>
        <div class="fgrid2">
          <div class="fld"><label>Supercopa · Campeão Série A</label><select id="asScHome"><option value="">A definir</option>${C.map(c => `<option value="${c.id}"${st.supercopa_home_club_id === c.id ? ' selected' : ''}>${esc(c.n)}</option>`).join('')}</select></div>
          <div class="fld"><label>Supercopa · Campeão Copa SLT</label><select id="asScAway"><option value="">A definir</option>${C.map(c => `<option value="${c.id}"${st.supercopa_away_club_id === c.id ? ' selected' : ''}>${esc(c.n)}</option>`).join('')}</select></div>
          <div class="fld"><label>Placar Casa</label><input id="asScHs" value="${esc(st.supercopa_home_score || '')}" placeholder="Ex: 2"></div>
          <div class="fld"><label>Placar Fora</label><input id="asScAs" value="${esc(st.supercopa_away_score || '')}" placeholder="Ex: 1"></div>
        </div>
        <div class="fld"><label>Data da Supercopa</label><input id="asScDate" value="${esc(st.supercopa_date || '')}" placeholder="Ex: Domingo, 21h"></div>
        <div id="asFeedback"></div>
        <button class="btn gold" type="submit">Salvar configurações</button>
      </form>
    </div>

    <div class="panel">
      <div class="bar" style="margin-bottom:12px">
        <h3>Gerenciamento de Usuários, Clubes & TAGS (${ad.users.length})</h3>
        <input id="adminUserSearch" value="${esc(ADMIN_USER_Q)}" placeholder="Buscar por nome, e-mail ou EA ID..." style="min-height:38px;min-width:240px;border-radius:10px;border:1px solid var(--line);background:var(--card2);color:var(--ink);padding:0 12px;font:13.5px var(--bd)">
      </div>
      <p class="mute" style="font-size:13px;margin-bottom:12px">Apenas administradores podem vincular/transferir jogadores aos 8 clubes oficiais e atribuir tags RBAC.</p>
      <div class="scroll"><table style="min-width:860px"><thead><tr><th class="cl">Usuário</th><th class="cl">Clube Oficial (Admin)</th><th>Tags</th><th>Ações</th></tr></thead><tbody>
        ${ad.users.filter(u => {
          if (!ADMIN_USER_Q.trim()) return true;
          const q = ADMIN_USER_Q.trim().toLowerCase();
          return [u.display_name, u.real_name, u.email, u.ea_id, u.talagram_handle].some(v => String(v || '').toLowerCase().includes(q));
        }).map(u => `<tr>
          <td class="cl">
            <strong>${esc(u.display_name)}</strong>${u.real_name ? ` <span class="mute">(${esc(u.real_name)})</span>` : ''}<br>
            <small class="mute">${esc(u.email || '—')} · EA: <strong>${esc(u.ea_id || '—')}</strong>${u.ea_detected_club_name ? ` <span class="tagp t-ok" style="font-size:10px;padding:1px 5px">EA: ${esc(u.ea_detected_club_name)}</span>` : ''}</small>
          </td>
          <td class="cl">
            ${u.is_active ? `<select data-user-club="${u.id}" style="min-height:36px;border-radius:8px;border:1px solid var(--line);background:var(--card2);color:var(--ink);padding:4px 8px;font:13px var(--bd)">
              <option value="">Sem Clube (Free Agent)</option>
              ${C.map(c => `<option value="${c.id}"${u.club_id === c.id ? ' selected' : ''}>${esc(c.n)}</option>`).join('')}
            </select>` : '<span class="mute">—</span>'}
          </td>
          <td>${(u.tags || []).map(rtag).join(' ')}</td>
          <td>
            ${u.is_active ? `
              <button class="btn ghost sm" data-toggle-tag="${u.id}" data-tag="ADMIN">${(u.tags || []).includes('ADMIN') ? '- Adm' : '+ Adm'}</button>
              <button class="btn ghost sm" data-toggle-tag="${u.id}" data-tag="PRESIDENTE">${(u.tags || []).includes('PRESIDENTE') ? '- Pres.' : '+ Pres.'}</button>
              <button class="btn ghost sm" data-toggle-tag="${u.id}" data-tag="STREAMER">${(u.tags || []).includes('STREAMER') ? '- Stream' : '+ Stream'}</button>
              ${u.id !== ME.id ? `<button class="btn danger sm" data-del-user="${u.id}">Excluir LGPD</button>` : ''}
            ` : `<span class="tagp t-bad">Excluído LGPD</span>`}
          </td>
        </tr>`).join('')}
      </tbody></table></div>
    </div>

    <form class="panel fgrid" id="adminCommunityForm">
      <h3>Conteúdo Oficial da Aba Comunidade (editável apenas por ADMIN)</h3>
      <div class="fld"><label>Regulamento do Campeonato</label><textarea id="acRules" style="min-height:130px">${esc(st.community_rules || '')}</textarea></div>
      <div class="fgrid2">
        <div class="fld"><label>Regras de Bom Convívio</label><textarea id="acConduct" style="min-height:120px">${esc(st.community_conduct || '')}</textarea></div>
        <div class="fld"><label>Regras do Draft SLT</label><textarea id="acDraft" style="min-height:120px">${esc(st.community_draft || '')}</textarea></div>
      </div>
      <div id="acFeedback"></div>
      <button class="btn gold" type="submit">Salvar textos da Comunidade</button>
    </form>

    <div class="panel">
      <h3>Inscrições Próxima Temporada (${(ad.registrations || []).length})</h3>
      ${(ad.registrations || []).length ? `<div class="scroll"><table style="min-width:720px"><thead><tr><th>#</th><th class="cl">Nome Real / Apelido</th><th class="cl">ID da EA</th><th class="cl">WhatsApp</th><th class="cl">Discord</th><th>Data</th></tr></thead><tbody>
        ${ad.registrations.map(r => `<tr><td>${r.id}</td><td class="cl"><strong>${esc(r.player_name)}</strong><br><small class="mute">${esc(r.real_name)}</small></td><td class="cl">${esc(r.ea_id)}</td><td class="cl">${esc(r.whatsapp || '—')}</td><td class="cl">${esc(r.discord || '—')}</td><td>${dtFull(parseDate(r.created_at))}</td></tr>`).join('')}
      </tbody></table></div>` : `<p class="mute">Nenhuma pré-inscrição recebida ainda.</p>`}
    </div>

    <div class="grid2">
      <div class="panel">
        <h3>Chamados de Suporte (${ad.tickets.length})</h3>
        ${ad.tickets.length ? ad.tickets.map(t => `<div style="padding:10px 0;border-bottom:1px solid var(--line)"><strong>#${t.id} · ${esc(t.subject)}</strong> <span class="mute">(${esc(t.email)})</span><p class="mute" style="font-size:14px">${esc(t.message)}</p></div>`).join('') : `<p class="mute">Nenhum chamado aberto.</p>`}
      </div>
      <div class="panel">
        <h3>Logs de Auditoria (${ad.audit_logs.length})</h3>
        ${ad.audit_logs.length ? ad.audit_logs.map(l => `<div style="padding:8px 0;border-bottom:1px solid var(--line);font-size:13px"><strong>${esc(l.action)}</strong> · Admin #${l.admin_user_id} · <span class="mute">${dtFull(parseDate(l.created_at))}</span></div>`).join('') : `<p class="mute">Sem registros ainda.</p>`}
      </div>
    </div>
  </div></section>`;
}

function regulamento() {
  COM_TAB = 'regulamento';
  return comunidade();
}

/* ---------- Carregadores dinâmicos por rota ---------- */
async function ensureRouteData(h) {
  if (h === 'talagram' && ME) {
    try { const d = await apiFetch('/api/talagram/posts'); TALAGRAM_POSTS = d.posts || []; TALAGRAM_MEMBERS = d.members || []; } catch (e) { TALAGRAM_POSTS = []; }
  } else if (h === 'mercado' && ME) {
    try { MERCADO_DATA = await apiFetch('/api/mercado'); } catch (e) { MERCADO_DATA = null; }
  } else if (h === 'admin' && ME && hasTag('ADMIN')) {
    try { ADMIN_DATA = await apiFetch('/api/admin/overview'); } catch (e) { ADMIN_DATA = null; }
  } else if (h === 'tv' && ME) {
    await loadTvStatus(TV_CH);
    try { const d = await apiFetch('/api/tv/chat'); TV_MSGS = d.messages || []; } catch (e) {}
    connectTvSocket();
  }
}

async function loadTvStatus(channel) {
  try {
    TV_STATE = await apiFetch(`/api/tv/status?channel=${encodeURIComponent(channel || TV_CH)}`);
  } catch (e) {}
}

function connectTvSocket() {
  if (TV_WS && TV_WS.readyState <= 1) return;
  try {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    TV_WS = new WebSocket(`${proto}//${location.host}/ws/tv/chat`);
    TV_WS.onmessage = ev => {
      try {
        const msg = JSON.parse(ev.data);
        if (!TV_MSGS.some(x => x.id === msg.id)) TV_MSGS.push(msg);
        if ((location.hash.slice(1) || 'inicio') === 'tv') {
          const box = document.getElementById('msgs');
          if (box) {
            box.insertAdjacentHTML('beforeend', `<p class="msg">${(msg.tags || []).slice(0, 1).map(rtag).join('')} <span class="u" style="color:var(--gold)">${esc(msg.author_name)}:</span>${esc(msg.message)}</p>`);
            box.scrollTop = box.scrollHeight;
          }
        }
      } catch (e) {}
    };
  } catch (e) {}
}

/* ---------- Roteador ---------- */
const app = document.getElementById('app');
const nav = document.querySelectorAll('#nav a');
const root = document.documentElement;
const tg = document.getElementById('tg');

const V = {
  inicio: home, 'serie-a': seriea, copa, supercopa, amistosos, clubes, jogadores,
  mercado, news, comunidade, suporte, regulamento, tv, talagram,
  login, cadastro, 'meu-perfil': meuPerfil, admin: adminPage
};
const D = {clube, partida, jogador, noticia};
const NAVOF = {clube: 'clubes', partida: 'serie-a', jogador: 'jogadores', noticia: 'news', suporte: 'comunidade', regulamento: 'comunidade'};
const PUBLIC_ROUTES = new Set(['inicio', 'clubes', 'comunidade', 'suporte', 'regulamento', 'login', 'cadastro']);
const GATE_TITLES = {
  'serie-a':   ['Série A exclusiva para cadastrados', 'Crie sua conta grátis para acompanhar a tabela completa, filtros de rodadas e súmulas oficiais da EA FC.'],
  copa:        ['Copa SLT exclusiva para cadastrados', 'Faça login ou cadastre-se para acessar o chaveamento completo, resultados e estatísticas da Copa SLT.'],
  supercopa:   ['Supercopa do Brasil SLT', 'Faça login ou cadastre-se para acompanhar o duelo oficial entre o Campeão da Série A e o Campeão da Copa SLT.'],
  amistosos:   ['Amistosos SLT', 'Faça login ou cadastre-se para acompanhar todos os amistosos e treinos separados da tabela oficial.'],
  jogadores:   ['Estatísticas e Jogadores', 'Crie sua conta grátis para explorar os rankings completos de artilharia, assistências, notas e perfis individuais.'],
  mercado:     ['Mercado de Transferências', 'Faça cadastro ou login para ativar seu status Free Agent, ver atletas livres e receber convites oficiais.'],
  news:        ['Notícias SLT', 'Crie sua conta grátis para ler comunicados oficiais, notas dos Presidentes e reagir às matérias da liga.'],
  tv:          ['SLT TV · Transmissões & VODs', 'Faça cadastro ou login para assistir às lives/VODs da talatv2025 e participar do chat nativo em tempo real.'],
  talagram:    ['Entre no TalaGram', 'O TalaGram é a rede social privativa da SLT. Crie sua conta para postar, curtir, comentar e seguir o Talarico Romano.'],
  partida:     ['Súmula da Partida bloqueada', 'Crie sua conta grátis para abrir súmulas completas com notas, gols, chutes, dribles e interceptações da EA FC.'],
  jogador:     ['Perfil de Atleta bloqueado', 'Crie sua conta grátis para consultar o histórico detalhado e gráfico de notas partida a partida.'],
  noticia:     ['Notícia completa bloqueada', 'Crie sua conta grátis para ler matérias na íntegra e reagir com a comunidade.'],
  'meu-perfil':['Acesse seu Card FIFA', 'Faça login ou cadastre-se para editar seu perfil de atleta, posições e status Free Agent.'],
  admin:       ['Painel Admin', 'Acesso restrito a administradores autenticados com a tag ADMIN.']
};
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

function countUp() {
  if (reduce) return;
  app.querySelectorAll('.cu').forEach(el => {
    const n = +el.dataset.n, t0 = performance.now();
    const step = t => {
      const k = Math.min(1, (t - t0) / 900);
      el.textContent = Math.round(n * (1 - (1 - k) ** 3));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

async function route(keep) {
  if (!LOADED) {
    if (LOAD_ERR) app.innerHTML = `<section class="band"><div class="wrap"><div class="empty"><b>Erro ao carregar dados</b>${esc(LOAD_ERR)}</div></div></section>`;
    return;
  }
  const h = decodeURIComponent(location.hash.slice(1) || 'inicio');
  const m = h.match(/^(clube|partida|jogador|noticia)-(.+)$/);
  const baseKey = m ? m[1] : h;

  // Matriz de Acesso para Visitantes (Secao 2.4 item 5 v2):
  // Apenas Inicio, Clubes (/clube-*), Comunidade (5 sub-abas), Login e Cadastro sao abertos a visitantes.
  const isPublic = PUBLIC_ROUTES.has(h) || (m && m[1] === 'clube');
  document.body.classList.toggle('in-x', Boolean(ME && h === 'talagram'));
  if (!ME && !isPublic) {
    const [gt, gd] = GATE_TITLES[baseKey] || ['Conteúdo exclusivo para cadastrados', 'Crie sua conta grátis na SLT Clubs para desbloquear todas as abas da liga.'];
    app.innerHTML = ph(gt, 'Acesso exclusivo para atletas e membros cadastrados') + authGate(gt, gd, [
      ['Acesso total à liga', 'Série A, Copa SLT, Supercopa, Súmulas e Estatísticas'],
      ['TalaGram & SLT TV', 'Rede social exclusiva com Talarico Romano e chat ao vivo'],
      ['Card FIFA & Mercado', 'Entre como Free Agent com sua EA ID e até 3 posições']
    ]);
    const top = V[h] ? (NAVOF[h] || h) : (m ? NAVOF[m[1]] : 'inicio');
    nav.forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + top));
    document.querySelectorAll('#strip a').forEach(a => a.classList.remove('on'));
    if (!keep) scrollTo(0, 0);
    return;
  }

  if (['talagram','mercado','admin','tv'].includes(h)) {
    await ensureRouteData(h);
  }
  let html = V[h] ? V[h]() : m ? D[m[1]](m[2]) : null;
  if (html === null) {
    html = ph('Página não encontrada', 'O endereço acessado não corresponde a nenhum item ativo.') + `<section class="band"><div class="wrap"><div class="empty"><b>Conteúdo indisponível</b><a class="btn gold" style="margin-top:12px" href="#inicio">Voltar ao início</a></div></div></section>`;
  }
  app.innerHTML = html;
  const top = V[h] ? (NAVOF[h] || h) : (m ? NAVOF[m[1]] : 'inicio');
  nav.forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + top));
  document.querySelectorAll('#strip a').forEach(a => a.classList.toggle('on', Boolean(m && m[1] === 'clube' && a.dataset.c === m[2])));
  AUTH_FLASH = '';
  if (!keep) { scrollTo(0, 0); countUp(); }
}

/* ---------- Eventos Globais ---------- */
document.addEventListener('click', async e => {
  if (e.target.id === 'logoutBtn') {
    await apiFetch('/api/auth/logout', {method: 'POST'});
    ME = null; ME_EA = null; TALAGRAM_POSTS = null; MERCADO_DATA = null; ADMIN_DATA = null;
    renderAuthBar();
    location.hash = '#inicio';
    route();
    return;
  }
  if (e.target.id === 'forgotToggle') {
    const f = document.getElementById('forgotForm');
    if (f) f.style.display = f.style.display === 'none' ? 'grid' : 'none';
    return;
  }
  if (e.target.id === 'adminSyncBtn') {
    e.target.disabled = true;
    e.target.textContent = 'Sincronizando EA FC...';
    try {
      const data = await apiFetch('/api/sync', {method: 'POST'});
      applyLeagueData(data);
      route(true);
    } finally {
      e.target.disabled = false;
      e.target.textContent = 'Sincronizar EA FC agora';
    }
    return;
  }
  const labelChip = e.target.closest('label.chip');
  if (labelChip && labelChip.querySelector('input[name="pos"],input[name="regpos"]')) {
    const inp = labelChip.querySelector('input');
    const maxPos = inp.name === 'regpos' ? 3 : 6;
    setTimeout(() => {
      const boxes = [...document.querySelectorAll(`input[name="${inp.name}"]:checked`)];
      if (boxes.length > maxPos) inp.checked = false;
      labelChip.classList.toggle('on', inp.checked);
    }, 0);
    return;
  }
});

app.addEventListener('input', e => {
  if (e.target.id === 'adminUserSearch') {
    ADMIN_USER_Q = e.target.value;
    const pos = e.target.selectionStart;
    route(true).then(() => {
      const el = document.getElementById('adminUserSearch');
      if (el) { el.focus(); el.setSelectionRange(pos, pos); }
    });
  } else if (e.target.id === 'xSearchInput') {
    X_QUERY = e.target.value;
    const pos = e.target.selectionStart;
    route(true).then(() => {
      const el = document.getElementById('xSearchInput');
      if (el) { el.focus(); el.setSelectionRange(pos, pos); }
    });
  } else if (e.target.id === 'postContent') {
    X_DRAFT = e.target.value;
    e.target.style.height = 'auto';
    e.target.style.height = Math.max(76, Math.min(260, e.target.scrollHeight)) + 'px';
    const wrap = document.getElementById('xRingWrap');
    if (wrap) wrap.outerHTML = charRingSVG(X_DRAFT.length);
  }
});

app.addEventListener('change', async e => {
  if (e.target.dataset.userClub) {
    const uid = Number(e.target.dataset.userClub);
    const u = (ADMIN_DATA?.users || []).find(x => x.id === uid);
    if (!u) return;
    await apiFetch(`/api/admin/users/${uid}/tags`, {
      method: 'PUT',
      body: JSON.stringify({tags: u.tags || ['JOGADOR'], club_id: e.target.value})
    });
    route(true);
    return;
  }
  if (e.target.id === 'xFileInput') {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    X_UPLOADING = true;
    route(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/uploads', {method: 'POST', credentials: 'same-origin', body: fd});
      const body = await res.json();
      if (!res.ok) throw new Error(body.detail || 'Falha no upload');
      X_MEDIA_URL = body.url;
      X_MEDIA_KIND = body.kind || 'image';
      X_URL_OPEN = false;
      showToast('Mídia anexada com sucesso!');
    } catch (err) {
      showToast(err.message);
    } finally {
      X_UPLOADING = false;
      route(true);
    }
  }
});

app.addEventListener('click', async e => {
  const zoomImg = e.target.closest('[data-x-zoom]');
  if (zoomImg) {
    const lb = document.getElementById('xLightbox'), img = document.getElementById('xLbImg');
    if (lb && img) { img.src = zoomImg.dataset.xZoom; lb.classList.add('open'); lb.setAttribute('aria-hidden', 'false'); }
    return;
  }
  const hashEl = e.target.closest('[data-x-q]');
  if (hashEl && hashEl.tagName !== 'BUTTON') {
    X_QUERY = hashEl.dataset.xQ;
    route(true);
    return;
  }
  const b = e.target.closest('button');
  if (!b) return;

  // Botoes internos do composer TalaGram (dentro de form!)
  if (b.dataset.xUpload) { const f = document.getElementById('xFileInput'); if (f) f.click(); return; }
  if (b.dataset.xUrl) { X_URL_OPEN = !X_URL_OPEN; route(true); return; }
  if (b.dataset.xApplyUrl) {
    const inp = document.getElementById('postMediaUrl');
    if (inp && inp.value.trim()) { X_MEDIA_URL = inp.value.trim(); X_MEDIA_KIND = isVideoUrl(X_MEDIA_URL) ? 'video' : 'image'; X_URL_OPEN = false; route(true); }
    return;
  }
  if (b.dataset.xRmMedia) { X_MEDIA_URL = ''; route(true); return; }
  if (b.dataset.xIns) {
    const inp = document.getElementById('postContent');
    if (inp) {
      inp.value = (inp.value ? inp.value.trimEnd() + ' ' : '') + b.dataset.xIns + ' ';
      X_DRAFT = inp.value;
      const wrap = document.getElementById('xRingWrap');
      if (wrap) wrap.outerHTML = charRingSVG(X_DRAFT.length);
      inp.focus();
    }
    return;
  }

  if (b.closest('form')) return;
  if (b.dataset.xFocus) {
    const ta = document.getElementById('postContent');
    if (ta) { ta.focus(); scrollTo({top: 0, behavior: 'smooth'}); }
    return;
  }
  if (b.dataset.xTab) { X_TAB = b.dataset.xTab; X_QUERY = ''; route(true); return; }
  if (b.dataset.xQ) { X_QUERY = b.dataset.xQ; route(true); return; }
  if (b.dataset.xClear) { X_QUERY = ''; route(true); return; }
  if (b.dataset.xBm) {
    const pid = Number(b.dataset.xBm);
    if (X_BOOKMARKS.has(pid)) { X_BOOKMARKS.delete(pid); showToast('Removido dos Salvos'); }
    else { X_BOOKMARKS.add(pid); showToast('Post salvo nos seus Favoritos!'); }
    try { localStorage.setItem('slt-x-bm', JSON.stringify([...X_BOOKMARKS])); } catch (err) {}
    route(true);
    return;
  }
  if (b.dataset.xThread) {
    const pid = Number(b.dataset.xThread);
    if (X_OPEN_THREADS.has(pid)) X_OPEN_THREADS.delete(pid); else X_OPEN_THREADS.add(pid);
    route(true);
    return;
  }
  if (b.dataset.xQuote) {
    const p = (TALAGRAM_POSTS || []).find(x => x.id === Number(b.dataset.xQuote));
    if (p) {
      const snippet = String(p.content || '').slice(0, 110).replace(/\s+/g, ' ');
      X_DRAFT = `RT @${p.author_handle}: "${snippet}${p.content.length > 110 ? '...' : ''}"\n\n`;
      await route(true);
      const ta = document.getElementById('postContent');
      if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
      scrollTo({top: 0, behavior: 'smooth'});
    }
    return;
  }
  if (b.dataset.xShare) {
    const p = (TALAGRAM_POSTS || []).find(x => x.id === Number(b.dataset.xShare));
    if (p && navigator.clipboard) {
      try { await navigator.clipboard.writeText(`${p.author_name} (@${p.author_handle}) no TalaGram: "${p.content}" — ${location.origin}/#talagram`); } catch (err) {}
    }
    showToast('Link da postagem copiado!');
    return;
  }
  if (b.dataset.xDel) {
    if (!confirm('Excluir esta postagem do TalaGram?')) return;
    await apiFetch(`/api/talagram/posts/${b.dataset.xDel}`, {method: 'DELETE'});
    showToast('Postagem excluída');
    route(true);
    return;
  }
  if (b.dataset.xReplyPost) {
    const pid = Number(b.dataset.xReplyPost);
    X_OPEN_THREADS.add(pid);
    X_REPLY_TO[pid] = {id: Number(b.dataset.xReplyCid), handle: b.dataset.xReplyH};
    route(true);
    return;
  }
  if (b.dataset.xReplyClear) {
    delete X_REPLY_TO[Number(b.dataset.xReplyClear)];
    route(true);
    return;
  }
  if (b.dataset.tscope) { TABLE_SCOPE = b.dataset.tscope; route(true); return; }
  if (b.dataset.mclub) { MATCH_CLUB = b.dataset.mclub; route(true); return; }
  if (b.dataset.mtype) { MATCH_TYPE = b.dataset.mtype; route(true); return; }
  if (b.dataset.ascope) { AMISTOSO_SCOPE = b.dataset.ascope; route(true); return; }
  if (b.dataset.aclub) { AMISTOSO_CLUB = b.dataset.aclub; route(true); return; }
  if (b.id === 'btnPickAvatar') { document.getElementById('avatarFileInput')?.click(); return; }
  if (b.id === 'btnClearAvatar') {
    b.disabled = true;
    apiFetch('/api/auth/me/profile', { method: 'PUT', body: JSON.stringify({ avatar_url: '' }) })
      .then(r => {
        ME = r.user;
        if (ME.ea_id) delete AVATARS_EA[ME.ea_id.toLowerCase()];
        if (ME.talagram_handle) delete AVATARS_HANDLE[ME.talagram_handle.toLowerCase()];
        AUTH_FLASH = 'Foto removida — voltando à silhueta padrão.';
        renderAuthBar();
        route(true);
      })
      .catch(err => { alert(err.message || 'Erro ao remover foto.'); b.disabled = false; });
    return;
  }
  if (b.dataset.pclub) { PLAYER_CLUB = b.dataset.pclub; route(true); return; }
  if (b.dataset.k) { CAT = b.dataset.k; route(true); return; }
  if (b.dataset.cardMode) { CARD_MODE = b.dataset.cardMode; route(true); return; }
  if (b.dataset.dlCard) {
    const cid = b.dataset.dlCard;
    const card = cid === 'me-card'
      ? buildFutCardFromMe()
      : (cid.startsWith('pl-') && ST[Number(cid.slice(3))] ? buildFutCardFromPlayer(ST[Number(cid.slice(3))]) : null);
    if (card) await downloadFutCardPNG(card);
    return;
  }
  if (b.dataset.shareCard) {
    const cid = b.dataset.shareCard;
    const card = cid === 'me-card'
      ? buildFutCardFromMe()
      : (cid.startsWith('pl-') && ST[Number(cid.slice(3))] ? buildFutCardFromPlayer(ST[Number(cid.slice(3))]) : null);
    if (card) await publishCardImageToTalaGram(card);
    return;
  }
  if (b.dataset.n) { NCAT = b.dataset.n; route(true); return; }
  if (b.dataset.comtab) { COM_TAB = b.dataset.comtab; route(true); return; }
  if (b.dataset.merctab) { MERC_TAB = b.dataset.merctab; route(true); return; }
  if (b.dataset.goInscricao) { COM_TAB = 'inscricao'; location.hash = '#comunidade'; route(false); return; }
  if (b.dataset.openNewsForm) { NEWS_FORM_OPEN = true; NEWS_EDIT_ITEM = null; route(true); return; }
  if (b.dataset.closeNewsForm) { NEWS_FORM_OPEN = false; NEWS_EDIT_ITEM = null; route(true); return; }
  if (b.dataset.editNews) {
    const dbId = Number(b.dataset.editNews);
    const found = allNews().find(x => x.db_id === dbId);
    if (found) { NEWS_EDIT_ITEM = found; NEWS_FORM_OPEN = true; location.hash = '#news'; route(true); }
    return;
  }
  if (b.dataset.delNews) {
    if (!confirm('Remover esta notícia (e ocultar o espelho no TalaGram)?')) return;
    await apiFetch(`/api/news/${b.dataset.delNews}`, {method: 'DELETE'});
    await loadNewsApi();
    if (location.hash.startsWith('#noticia-')) location.hash = '#news';
    route(true);
    return;
  }
  if (b.dataset.vodId) { TV_VOD_ID = b.dataset.vodId; route(true); scrollTo({top: 0, behavior: 'smooth'}); return; }
  if (b.dataset.tvLive) { TV_VOD_ID = null; route(true); return; }

  // Reacoes em Noticias
  if (b.dataset.rxKey) {
    if (!ME) { location.hash = '#login'; return; }
    try {
      const res = await apiFetch(`/api/news/${encodeURIComponent(b.dataset.rxKey)}/react`, {
        method: 'POST', body: JSON.stringify({emoji: b.dataset.rxEm})
      });
      NEWS_RX[res.news_key] = res.counts;
      if (res.my_reaction) MY_RX[res.news_key] = res.my_reaction; else delete MY_RX[res.news_key];
      route(true);
    } catch (err) {}
    return;
  }

  // Like TalaGram
  if (b.dataset.like) {
    try {
      const res = await apiFetch(`/api/talagram/posts/${b.dataset.like}/like`, {method: 'POST'});
      const p = (TALAGRAM_POSTS || []).find(x => x.id === res.post_id);
      if (p) { p.liked_by_me = res.liked; p.likes_count = res.likes_count; }
      route(true);
    } catch (err) {}
    return;
  }

  // Convite Mercado
  if (b.dataset.sendInv) {
    try {
      await apiFetch('/api/mercado/invite', {method: 'POST', body: JSON.stringify({player_user_id: Number(b.dataset.sendInv)})});
      b.textContent = 'Convite enviado!';
      b.disabled = true;
    } catch (err) { alert(err.message); }
    return;
  }
  if (b.dataset.invOk || b.dataset.invNo) {
    const id = b.dataset.invOk || b.dataset.invNo;
    const accept = Boolean(b.dataset.invOk);
    try {
      await apiFetch(`/api/mercado/invites/${id}/respond`, {method: 'POST', body: JSON.stringify({accept})});
      await refreshSession();
      route(true);
    } catch (err) { alert(err.message); }
    return;
  }

  // Admin: tags RBAC & LGPD delete
  if (b.dataset.toggleTag) {
    const uid = Number(b.dataset.toggleTag), tag = b.dataset.tag;
    const u = (ADMIN_DATA?.users || []).find(x => x.id === uid);
    if (!u) return;
    const set = new Set(u.tags || ['JOGADOR']);
    if (set.has(tag)) set.delete(tag); else set.add(tag);
    await apiFetch(`/api/admin/users/${uid}/tags`, {method: 'PUT', body: JSON.stringify({tags: [...set]})});
    route(true);
    return;
  }
  if (b.dataset.delUser) {
    if (!confirm('Executar Exclusão Segura (Anonimização LGPD) desta conta?')) return;
    await apiFetch(`/api/admin/users/${b.dataset.delUser}`, {method: 'DELETE'});
    route(true);
    return;
  }
});

app.addEventListener('submit', async e => {
  const f = e.target;
  e.preventDefault();

  if (f.id === 'registerForm') {
    const errBox = document.getElementById('regErr');
    errBox.innerHTML = '';
    const positions = [...f.querySelectorAll('input[name="regpos"]:checked')].map(x => x.value).slice(0, 3);
    if (!positions.length) {
      errBox.innerHTML = `<div class="err">Selecione entre 1 e 3 posições táticas para finalizar o cadastro.</div>`;
      return;
    }
    try {
      const res = await apiFetch('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          email: document.getElementById('regEmail').value,
          password: document.getElementById('regPass').value,
          ea_id: document.getElementById('regEa').value,
          player_name: document.getElementById('regPlayerName').value,
          real_name: document.getElementById('regRealName').value,
          age: Number(document.getElementById('regAge').value),
          positions
        })
      });
      ME = res.user; ME_EA = res.ea_sync;
      AUTH_FLASH = res.ea_sync
        ? `Conta criada como Free Agent! Sua EA ID foi localizada no ${res.ea_sync.club_name} — a Administração pode vincular seu clube oficial no Painel Admin.`
        : 'Conta criada com sucesso! Você iniciou como Free Agent — complete seu Card FIFA abaixo.';
      renderAuthBar();
      await loadNewsApi();
      location.hash = '#meu-perfil';
    } catch (err) {
      errBox.innerHTML = `<div class="err">${esc(err.message)}</div>`;
    }
    return;
  }

  if (f.id === 'loginForm') {
    const errBox = document.getElementById('logErr');
    errBox.innerHTML = '';
    try {
      const res = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          identifier: document.getElementById('logIdent').value,
          password: document.getElementById('logPass').value,
          remember_me: document.getElementById('logRemember').checked
        })
      });
      ME = res.user; ME_EA = res.ea_sync;
      renderAuthBar();
      await loadNewsApi();
      location.hash = '#inicio';
      route();
    } catch (err) {
      errBox.innerHTML = `<div class="err">${esc(err.message)}</div>`;
    }
    return;
  }

  if (f.id === 'forgotForm') {
    const msgBox = document.getElementById('forgotMsg');
    try {
      const res = await apiFetch('/api/auth/forgot-password', {
        method: 'POST', body: JSON.stringify({email: document.getElementById('forgotEmail').value})
      });
      msgBox.innerHTML = `<div class="okmsg">${esc(res.message)}</div>`;
    } catch (err) {
      msgBox.innerHTML = `<div class="err">${esc(err.message)}</div>`;
    }
    return;
  }

  if (f.id === 'profileForm') {
    const fb = document.getElementById('pfFeedback');
    fb.innerHTML = '';
    const positions = [...f.querySelectorAll('input[name="pos"]:checked')].map(x => x.value).slice(0, 6);
    const ageVal = document.getElementById('pfAge').value;
    try {
      const res = await apiFetch('/api/auth/me/profile', {
        method: 'PUT',
        body: JSON.stringify({
          display_name: document.getElementById('pfName').value,
          real_name: document.getElementById('pfRealName').value,
          ea_id: document.getElementById('pfEa').value,
          talagram_handle: document.getElementById('pfHandle').value,
          age: ageVal ? Number(ageVal) : null,
          height: document.getElementById('pfHeight').value,
          preferred_foot: document.getElementById('pfFoot').value,
          positions,
          availability: document.getElementById('pfAvail').value,
          bio: document.getElementById('pfBio').value,
          discord_contact: document.getElementById('pfDiscord').value,
          whatsapp_contact: document.getElementById('pfWhats').value,
          is_free_agent: document.getElementById('pfFree').checked
        })
      });
      ME = res.user; ME_EA = res.ea_sync;
      AUTH_FLASH = res.ea_sync ? `Perfil salvo e sincronizado ao clube ${res.ea_sync.club_name}!` : 'Perfil atualizado com sucesso!';
      renderAuthBar();
      route(true);
    } catch (err) {
      fb.innerHTML = `<div class="err">${esc(err.message)}</div>`;
    }
    return;
  }

  if (f.id === 'passForm') {
    const fb = document.getElementById('pwFeedback');
    try {
      await apiFetch('/api/auth/me/password', {
        method: 'PUT',
        body: JSON.stringify({
          current_password: document.getElementById('pwCur').value,
          new_password: document.getElementById('pwNew').value
        })
      });
      f.reset();
      fb.innerHTML = `<div class="okmsg">Senha atualizada com sucesso!</div>`;
    } catch (err) {
      fb.innerHTML = `<div class="err">${esc(err.message)}</div>`;
    }
    return;
  }

  if (f.id === 'postForm') {
    const inp = document.getElementById('postContent');
    const med = document.getElementById('postMediaUrl');
    if (!inp.value.trim()) return;
    const mediaFinal = X_MEDIA_URL || (med && med.value.trim() ? med.value.trim() : null);
    await apiFetch('/api/talagram/posts', {
      method: 'POST',
      body: JSON.stringify({
        content: inp.value.trim(),
        media_url: mediaFinal
      })
    });
    inp.value = '';
    X_DRAFT = '';
    X_MEDIA_URL = '';
    X_URL_OPEN = false;
    showToast('Publicado no TalaGram!');
    route(true);
    return;
  }

  if (f.dataset.cmtForm) {
    const pid = Number(f.dataset.cmtForm);
    const inp = f.querySelector('input[name="content"]');
    if (!inp.value.trim()) return;
    const parentId = X_REPLY_TO[pid] ? X_REPLY_TO[pid].id : null;
    await apiFetch(`/api/talagram/posts/${pid}/comments`, {
      method: 'POST',
      body: JSON.stringify({content: inp.value.trim(), parent_comment_id: parentId})
    });
    delete X_REPLY_TO[pid];
    X_OPEN_THREADS.add(pid);
    route(true);
    return;
  }

  if (f.id === 'chf') {
    const inp = document.getElementById('chin');
    if (!inp.value.trim()) return;
    try {
      const msg = await apiFetch('/api/tv/chat', {method: 'POST', body: JSON.stringify({message: inp.value.trim()})});
      inp.value = '';
      if (!TV_MSGS.some(x => x.id === msg.id)) TV_MSGS.push(msg);
      route(true);
    } catch (err) {}
    return;
  }

  if (f.id === 'tvForm') {
    const ch = document.getElementById('tvInput').value.trim().replace(/^https?:\/\/(www\.)?twitch\.tv\//i, '').replace(/[^a-zA-Z0-9_]/g, '');
    if (ch) { TV_CH = ch; TV_VOD_ID = null; await loadTvStatus(TV_CH); route(true); }
    return;
  }

  if (f.id === 'seasonRegForm') {
    const fb = document.getElementById('srFeedback');
    fb.innerHTML = '';
    const whats = document.getElementById('srWhats').value.trim();
    const disc = document.getElementById('srDiscord').value.trim();
    if (!whats && !disc) {
      fb.innerHTML = `<div class="err">Validação obrigatória: preencha pelo menos um contato direto (WhatsApp OU Discord).</div>`;
      return;
    }
    try {
      const res = await apiFetch('/api/season-registrations', {
        method: 'POST',
        body: JSON.stringify({
          real_name: document.getElementById('srReal').value,
          player_name: document.getElementById('srPlayer').value,
          ea_id: document.getElementById('srEa').value,
          whatsapp: whats || null,
          discord: disc || null
        })
      });
      f.reset();
      fb.innerHTML = `<div class="okmsg">${esc(res.message)}</div>`;
    } catch (err) {
      fb.innerHTML = `<div class="err">${esc(err.message)}</div>`;
    }
    return;
  }

  if (f.id === 'inlineNewsForm') {
    const fb = document.getElementById('inFeedback');
    const editId = document.getElementById('inEditId').value;
    const payload = {
      title: document.getElementById('inTitle').value,
      summary: document.getElementById('inSum').value,
      category: document.getElementById('inCat').value,
      body: document.getElementById('inBody').value,
      ...(hasTag('ADMIN') && document.getElementById('inClub') ? {club_id: document.getElementById('inClub').value || null} : {})
    };
    try {
      if (editId) {
        await apiFetch(`/api/news/${editId}`, {method: 'PUT', body: JSON.stringify(payload)});
      } else {
        await apiFetch('/api/news', {method: 'POST', body: JSON.stringify(payload)});
      }
      NEWS_FORM_OPEN = false;
      NEWS_EDIT_ITEM = null;
      await loadNewsApi();
      route(true);
    } catch (err) {
      fb.innerHTML = `<div class="err">${esc(err.message)}</div>`;
    }
    return;
  }

  if (f.id === 'adminCommunityForm') {
    const fb = document.getElementById('acFeedback');
    try {
      await apiFetch('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          community_rules: document.getElementById('acRules').value,
          community_conduct: document.getElementById('acConduct').value,
          community_draft: document.getElementById('acDraft').value
        })
      });
      await loadConfig();
      fb.innerHTML = `<div class="okmsg">Textos da aba Comunidade atualizados com sucesso!</div>`;
    } catch (err) {
      fb.innerHTML = `<div class="err">${esc(err.message)}</div>`;
    }
    return;
  }

  if (f.id === 'pageSupportForm') {
    const fb = document.getElementById('psFeedback');
    try {
      const res = await apiFetch('/api/support', {
        method: 'POST',
        body: JSON.stringify({
          email: document.getElementById('psEmail').value,
          subject: document.getElementById('psSubject').value,
          message: document.getElementById('psMsg').value
        })
      });
      f.reset();
      fb.innerHTML = `<div class="okmsg">${esc(res.message)}</div>`;
    } catch (err) {
      fb.innerHTML = `<div class="err">${esc(err.message)}</div>`;
    }
    return;
  }

  if (f.id === 'linkClubForm') {
    const cid = f.dataset.cid, val = Number(document.getElementById('eaClubIdInput').value);
    const st = document.getElementById('linkStatus');
    st.textContent = 'Vinculando e sincronizando com a EA FC...';
    try {
      const data = await apiFetch(`/api/clubs/${encodeURIComponent(cid)}/link`, {method: 'POST', body: JSON.stringify({ea_club_id: val})});
      applyLeagueData(data);
      route(true);
    } catch (err) { st.textContent = 'Erro: ' + err.message; }
    return;
  }

  if (f.id === 'adminNewsForm') {
    const fb = document.getElementById('anFeedback');
    try {
      await apiFetch('/api/news', {
        method: 'POST',
        body: JSON.stringify({
          title: document.getElementById('anTitle').value,
          summary: document.getElementById('anSum').value,
          category: document.getElementById('anCat').value,
          club_id: document.getElementById('anClub').value || null,
          body: document.getElementById('anBody').value
        })
      });
      f.reset();
      await loadNewsApi();
      fb.innerHTML = `<div class="okmsg">Notícia publicada e replicada no TalaGram como Talarico Romano!</div>`;
    } catch (err) { fb.innerHTML = `<div class="err">${esc(err.message)}</div>`; }
    return;
  }

  if (f.id === 'adminSettingsForm') {
    const fb = document.getElementById('asFeedback');
    try {
      await apiFetch('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          transfer_window_open: document.getElementById('asWin').checked,
          supercopa_home_club_id: document.getElementById('asScHome').value,
          supercopa_away_club_id: document.getElementById('asScAway').value,
          supercopa_home_score: document.getElementById('asScHs').value,
          supercopa_away_score: document.getElementById('asScAs').value,
          supercopa_date: document.getElementById('asScDate').value
        })
      });
      await loadConfig();
      fb.innerHTML = `<div class="okmsg">Configurações da liga e Supercopa salvas!</div>`;
    } catch (err) { fb.innerHTML = `<div class="err">${esc(err.message)}</div>`; }
    return;
  }
});

/* ---------- Widget Flutuante Global de Suporte (?) ---------- */
const fabHelp = document.getElementById('fabHelp');
const supportModal = document.getElementById('supportModal');
const closeSupport = document.getElementById('closeSupport');
fabHelp.addEventListener('click', () => {
  if (ME && ME.email) document.getElementById('wsEmail').value = ME.email;
  document.getElementById('wsFeedback').innerHTML = '';
  supportModal.classList.add('open');
  supportModal.setAttribute('aria-hidden', 'false');
});
closeSupport.addEventListener('click', () => {
  supportModal.classList.remove('open');
  supportModal.setAttribute('aria-hidden', 'true');
});
const xLb = document.getElementById('xLightbox');
if (xLb) {
  xLb.addEventListener('click', () => { xLb.classList.remove('open'); xLb.setAttribute('aria-hidden', 'true'); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { xLb.classList.remove('open'); closeSupport.click(); } });
}
supportModal.addEventListener('click', e => { if (e.target === supportModal) closeSupport.click(); });
document.getElementById('widgetSupportForm').addEventListener('submit', async e => {
  e.preventDefault();
  const fb = document.getElementById('wsFeedback');
  try {
    const res = await apiFetch('/api/support', {
      method: 'POST',
      body: JSON.stringify({
        email: document.getElementById('wsEmail').value,
        subject: document.getElementById('wsSubject').value,
        message: document.getElementById('wsMsg').value
      })
    });
    document.getElementById('wsMsg').value = '';
    fb.innerHTML = `<div class="okmsg">${esc(res.message)}</div>`;
  } catch (err) {
    fb.innerHTML = `<div class="err">${esc(err.message)}</div>`;
  }
});

/* ---------- Tema claro / escuro ---------- */
const isDark = () => root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
const paint = () => {
  tg.innerHTML = isDark()
    ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>'
    : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/></svg>';
  tg.title = isDark() ? 'Tema claro' : 'Tema escuro';
};
try { const t = localStorage.getItem('slt-theme'); if (t) root.dataset.theme = t; } catch (e) {}
tg.addEventListener('click', () => {
  const n = isDark() ? 'light' : 'dark';
  root.dataset.theme = n;
  try { localStorage.setItem('slt-theme', n); } catch (e) {}
  paint();
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paint);
paint();

/* ---------- Tilt 3D + Glare estilo GitFut nas Cartinhas FIFA ---------- */
app.addEventListener('pointermove', e => {
  const card = e.target.closest('.gf-card');
  if (!card) return;
  const r = card.getBoundingClientRect();
  const px = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
  const py = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
  const rx = (0.5 - py) * 14;
  const ry = (px - 0.5) * 14;
  card.style.transform = `translateY(-8px) scale(1.03) rotateX(${rx.toFixed(1)}deg) rotateY(${ry.toFixed(1)}deg)`;
  card.style.setProperty('--gx', `${(px * 100).toFixed(1)}%`);
  card.style.setProperty('--gy', `${(py * 100).toFixed(1)}%`);
});
app.addEventListener('pointerout', e => {
  const card = e.target.closest('.gf-card');
  if (card && (!e.relatedTarget || !card.contains(e.relatedTarget))) {
    card.style.transform = '';
  }
});

/* ---------- Boot ---------- */
async function loadConfig() {
  try {
    CFG = await apiFetch('/api/config');
    const em = document.getElementById('modalSupportEmail');
    if (em) em.textContent = CFG.support_email;
  } catch (e) {}
}
async function refreshSession() {
  try {
    const res = await apiFetch('/api/auth/me');
    ME = res.authenticated ? res.user : null;
    ME_EA = res.ea_sync || null;
  } catch (e) { ME = null; ME_EA = null; }
  renderAuthBar();
}
async function loadNewsApi() {
  try {
    const res = await apiFetch('/api/news');
    DB_NEWS = res.articles || [];
    NEWS_RX = res.reactions || {};
    MY_RX = res.my_reactions || {};
  } catch (e) {}
}

async function boot() {
  try {
    const [league] = await Promise.all([
      apiFetch('/api/league').catch(() => apiFetch('data/league.json')),
      loadConfig(),
      loadAvatars(),
      refreshSession(),
      loadNewsApi(),
      loadTvStatus(TV_CH)
    ]);
    applyLeagueData(league);
    route();
  } catch (err) {
    LOAD_ERR = err.message;
    route(true);
  }
}

addEventListener('hashchange', () => route());
boot();
}
