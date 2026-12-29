import { isGitHubPagesHost } from './multiplayer.js';

const SAVE_KEY = 'backrooms_terror_save_v2';
const NAME_KEY = 'backrooms_terror_player_name';

export const STAGES_LIST = [
  { num: 1, title: '1 — Corredores Amarelos' },
  { num: 2, title: '2 — Escritórios Abandonados' },
  { num: 3, title: '3 — Salas Inundadas' },
  { num: 4, title: '4 — Piscinas Subterrâneas' },
  { num: 5, title: '5 — Depósitos Escuros' },
  { num: 6, title: '6 — Túneis Subterrâneos' },
  { num: 7, title: '7 — Laboratórios Abandonados' },
  { num: 8, title: '8 — Setor Industrial Final' },
  { num: 9, title: 'Setor Infinito' }
];
const STAGE_MAP = new Map(STAGES_LIST.map((s) => [s.num, s.title]));
const DIFFICULTY_LABELS = { easy: 'Fácil', normal: 'Normal', medium: 'Médio', hard: 'Difícil', insane: 'Insano' };

let sameOriginCheckPromise = null;
let sameOriginBaseCache = undefined;
let refreshHandler = null;

function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remainder = total % 60;
  const pad = (v) => String(v).padStart(2, '0');
  return hours > 0 ? `${pad(hours)}:${pad(minutes)}:${pad(remainder)}` : `${pad(minutes)}:${pad(remainder)}`;
}

function readSave() {
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return { available: true, save: {} };
    const save = JSON.parse(raw);
    return { available: true, save: save && typeof save === 'object' ? save : {} };
  } catch {
    return { available: false, save: {} };
  }
}

function readBestTimes() {
  const result = readSave();
  const bestTimes = result.save?.progress?.bestTimes;
  return {
    available: result.available,
    times: bestTimes && typeof bestTimes === 'object' && !Array.isArray(bestTimes) ? bestTimes : {}
  };
}

export function getSavedPlayerName() {
  try { return (window.localStorage.getItem(NAME_KEY) || '').trim(); }
  catch { return ''; }
}

export function savePlayerName(name) {
  const cleaned = String(name || '').trim().slice(0, 20);
  try { if (cleaned) window.localStorage.setItem(NAME_KEY, cleaned); } catch {}
  return cleaned;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 4500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal, cache: 'no-store' });
  } finally {
    clearTimeout(timer);
  }
}

async function detectSameOriginApiBase() {
  if (sameOriginBaseCache !== undefined) return sameOriginBaseCache;
  if (isGitHubPagesHost(window.location) || !['http:', 'https:'].includes(window.location.protocol)) {
    sameOriginBaseCache = '';
    return '';
  }
  if (!sameOriginCheckPromise) {
    sameOriginCheckPromise = (async () => {
      try {
        const res = await fetchWithTimeout('./health', { method: 'GET' }, 3000);
        if (!res.ok) return '';
        const health = await res.json();
        return health?.service === 'backrooms-terror-server' ? '.' : '';
      } catch {
        return '';
      }
    })();
  }
  sameOriginBaseCache = await sameOriginCheckPromise;
  return sameOriginBaseCache;
}

export async function resolveLeaderboardApiBase() {
  const sameOrigin = await detectSameOriginApiBase();
  if (sameOrigin) return { base: sameOrigin, source: 'same-origin' };
  return null;
}

function buildApiUrl(base, query = '') {
  const prefix = base === '.' ? './api/leaderboard' : `${base}/api/leaderboard`;
  return query ? `${prefix}?${query}` : prefix;
}

export async function fetchSharedLeaderboard(stageFilter = 'all', limit = 50) {
  const target = await resolveLeaderboardApiBase();
  if (!target) return { ok: false, mode: 'local', reason: 'offline' };
  const params = new URLSearchParams();
  if (/^[1-9]$/.test(String(stageFilter))) params.set('stage', String(stageFilter));
  params.set('limit', String(Math.max(1, Math.min(100, Number(limit) || 50))));

  try {
    const response = await fetchWithTimeout(buildApiUrl(target.base, params.toString()), { method: 'GET' }, 5000);
    if (!response.ok) return { ok: false, mode: 'local', reason: 'unavailable' };
    const data = await response.json();
    if (!data?.ok || data.mode !== 'shared' || !Array.isArray(data.entries)) {
      return { ok: false, mode: 'local', reason: 'unavailable' };
    }
    return { ok: true, mode: 'shared', source: target.source, entries: data.entries, updatedAt: data.updatedAt || null };
  } catch {
    return { ok: false, mode: 'local', reason: 'unavailable' };
  }
}

export async function submitSharedScore({ name, stageNum, timeSeconds, difficulty = 'normal' }) {
  const target = await resolveLeaderboardApiBase();
  if (!target) return { ok: false, mode: 'local', reason: 'offline' };
  const cleanStage = Math.round(Number(stageNum));
  const cleanTime = Number(timeSeconds);
  if (!Number.isInteger(cleanStage) || cleanStage < 1 || cleanStage > 9 || !Number.isFinite(cleanTime) || cleanTime <= 0 || cleanTime > 86400) {
    return { ok: false, mode: 'local', reason: 'invalid_score' };
  }
  const cleanName = savePlayerName(name || getSavedPlayerName() || 'Millon') || 'Millon';
  try {
    const response = await fetchWithTimeout(buildApiUrl(target.base), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: cleanName, stageNum: cleanStage, timeSeconds: Number(cleanTime.toFixed(2)), difficulty })
    }, 5000);
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.ok) return { ok: false, mode: 'shared', reason: 'unavailable' };
    return { ok: true, mode: 'shared', accepted: Boolean(data.accepted), entry: data.entry || null, updatedAt: data.updatedAt || null };
  } catch {
    return { ok: false, mode: 'local', reason: 'unavailable' };
  }
}

export function refreshLeaderboard() {
  if (typeof refreshHandler === 'function') refreshHandler();
}

const modal = document.getElementById('modal-leaderboard');
const openButton = document.getElementById('btn-leaderboard');
const list = document.getElementById('leaderboard-list');
const emptyMessage = document.getElementById('leaderboard-empty');
const unavailableMessage = document.getElementById('leaderboard-unavailable');
const modeDot = document.getElementById('leaderboard-mode-dot');
const modeText = document.getElementById('leaderboard-mode-text');
const noteText = document.getElementById('leaderboard-note');
const stageSelect = document.getElementById('leaderboard-stage-filter');
const refreshButton = document.getElementById('btn-leaderboard-refresh');
const dialog = modal?.querySelector('[role="dialog"]');

if (modal && openButton && list && emptyMessage && unavailableMessage && dialog) {
  let previousFocus = null;
  let loadSeq = 0;

  function setModeIndicator(kind, label, note) {
    if (modeDot) modeDot.className = `dot ${kind === 'shared' ? 'dot-on' : kind === 'loading' ? 'dot-wait' : 'dot-off'}`;
    if (modeText) modeText.textContent = label;
    if (noteText) noteText.textContent = note;
  }

  function renderLocal(stageFilter) {
    const result = readBestTimes();
    list.replaceChildren();
    unavailableMessage.hidden = result.available;
    setModeIndicator('local', 'Seus melhores tempos', 'Mostrando seus recordes salvos neste aparelho.');

    const filtered = stageFilter === 'all' ? STAGES_LIST : STAGES_LIST.filter((s) => String(s.num) === String(stageFilter));
    let hasRecord = false;
    for (const stage of filtered) {
      const val = result.times[stage.num] ?? result.times[String(stage.num)];
      const ok = val !== undefined && val !== '' && Number.isFinite(Number(val)) && Number(val) >= 0;
      const li = document.createElement('li');
      li.className = 'leaderboard-row';
      const sn = document.createElement('span');
      sn.className = 'leaderboard-stage';
      sn.textContent = stage.title;
      const tm = document.createElement('strong');
      tm.className = ok ? 'leaderboard-time' : 'leaderboard-time is-empty';
      tm.textContent = ok ? formatTime(Number(val)) : '—';
      li.append(sn, tm);
      list.append(li);
      hasRecord ||= ok;
    }
    emptyMessage.textContent = 'Nenhum tempo registrado ainda.';
    emptyMessage.hidden = !result.available || hasRecord;
    list.hidden = !result.available;
  }

  function renderShared(entries, stageFilter, updatedAt) {
    list.replaceChildren();
    unavailableMessage.hidden = true;
    const updatedLabel = updatedAt ? ` Atualizado em ${new Date(updatedAt).toLocaleString('pt-BR')}.` : '';
    setModeIndicator('shared', 'Ranking global', `Melhores tempos dos sobreviventes.${updatedLabel}`);

    const ranks = new Map();
    for (const entry of entries) {
      const sNum = Number(entry.stageNum);
      const r = (ranks.get(sNum) || 0) + 1;
      ranks.set(sNum, r);
      const li = document.createElement('li');
      li.className = 'leaderboard-row';
      const main = document.createElement('div');
      main.className = 'leaderboard-row-main';
      const rk = document.createElement('span');
      rk.className = 'leaderboard-rank';
      rk.textContent = `#${r}`;
      const info = document.createElement('div');
      info.className = 'leaderboard-info';
      const pl = document.createElement('span');
      pl.className = 'leaderboard-player';
      pl.textContent = String(entry.name || 'Sobrevivente');
      const meta = document.createElement('span');
      meta.className = 'leaderboard-meta';
      const title = stageFilter === 'all' ? (STAGE_MAP.get(sNum) || `Estágio ${sNum}`) : `Estágio ${sNum}`;
      meta.textContent = `${title} • ${DIFFICULTY_LABELS[entry.difficulty] || 'Normal'}`;
      info.append(pl, meta);
      main.append(rk, info);
      const tm = document.createElement('strong');
      tm.className = 'leaderboard-time';
      tm.textContent = formatTime(Number(entry.timeSeconds));
      li.append(main, tm);
      list.append(li);
    }
    emptyMessage.textContent = 'Nenhum tempo registrado neste estágio ainda.';
    emptyMessage.hidden = entries.length > 0;
    list.hidden = entries.length === 0;
  }

  async function loadAndRender() {
    const seq = ++loadSeq;
    const stageFilter = stageSelect?.value || 'all';
    setModeIndicator('loading', 'Carregando placar...', 'Buscando os melhores tempos...');
    const shared = await fetchSharedLeaderboard(stageFilter, 50);
    if (seq !== loadSeq) return;
    if (shared.ok) renderShared(shared.entries, stageFilter, shared.updatedAt);
    else renderLocal(stageFilter);
  }

  refreshHandler = () => { if (modal.classList.contains('open')) loadAndRender(); };

  function openModal() {
    previousFocus = document.activeElement;
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    loadAndRender();
    try { dialog.focus({ preventScroll: true }); } catch { dialog.focus(); }
  }

  function closeModal() {
    if (!modal.classList.contains('open')) return;
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    if (previousFocus && typeof previousFocus.focus === 'function') previousFocus.focus();
  }

  openButton.addEventListener('click', openModal);
  stageSelect?.addEventListener('change', loadAndRender);
  refreshButton?.addEventListener('click', loadAndRender);
  modal.querySelectorAll('[data-leaderboard-close]').forEach((b) => b.addEventListener('click', closeModal));
  modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal.classList.contains('open')) {
      e.preventDefault(); e.stopPropagation(); closeModal();
    }
  });
}
