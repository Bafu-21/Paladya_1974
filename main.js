/**
 * PALADYA 1974 — Ana Giriş Modülü (ES Module Bootstrap)
 * Ses motoru, görsel ön-yükleyici (video hariç 14 görsel), köşk/prolog/defter/sohbet
 * arayüzleri, ana render döngüsü ve olay bağlantıları.
 */

import { renderDossierDesk, collectDossiers } from './dossiers.js';
import { parkTalk, renderTalkDock, renderSectorStatus } from './ui-fixes.js';
import {
  CRISIS_DEFS,
  FACTOR_NODES,
  FIN_EXP_PALETTE,
  FIN_INC_PALETTE,
  MAJOR_POLICIES,
  POLICY_DEFS,
  SECTORS
} from './policies.js';
import {
  ADVISOR_DEFS,
  CABINET_PORTFOLIOS,
  INTRO_CINEMATIC_VIDEO,
  MINISTER_IDEOLOGIES,
  NATION_DEFS,
  ONBOARDING_STEPS,
  TUTORIAL_GUIDE,
  PARTY_DEFS,
  PROLOGUE_BG_IMAGES,
  PROLOGUE_CHAPTERS,
  PROVINCE_DEFS,
  SCREEN_DEPTH,
  STORY_ARC_DEFS,
  STORY_STAGE_LABELS,
  VOTER_DEFS
} from './factions.js';
import {
  API_KEY_STORAGE,
  DEFAULT_APPCHECK_DEBUG_TOKEN,
  FB_PREFS_STORAGE,
  FIREBASE_CONFIG,
  PERF_CFG,
  STORAGE_KEY,
  addPromiseToLedger,
  buildMinisterPriority,
  clamp,
  createInitialCabinet,
  createInitialState,
  ensureOnboardingState,
  ensureStoryArcsState,
  fmtDec,
  fmtNum,
  formatDate,
  formatPromiseMetric,
  generateRandomMinister,
  getActiveAdvisor,
  getChatHistory,
  getCredibilityLabel,
  getMinisterParabolicLeakProb,
  getPolicyActionSpCost,
  getPromiseMetricValue,
  isPolicyUnlocked,
  isPromiseSatisfied,
  markOnboardingStep,
  sanitizeLoadedState,
  saveState,
  setState,
  state,
  ui
} from './state.js';
import {
  advanceTurns,
  applyCabinetOption,
  applyDilemmaEffects,
  applyStoryDilemmaResolution,
  resolveFinale,
  buildCompactWorldContext,
  buildPersonalEpilogueText,
  calcBudgetBreakdown,
  calcDetailedBudget,
  calcMonthlySPGain,
  calcPlayerMonthlyTechGrowth,
  computePolicyProjectedImpacts,
  ensureFinanceHistory,
  formatSigned,
  getCurrentEraAct,
  getMaxManpower,
  getOverallApproval,
  getPendingRecruitTotal,
  getPlayerRegimeProfile,
  getPolicyBudgetImpact,
  getPolicyDisplayValue,
  getPolicyExternalImpacts,
  getPolicyNormRatio,
  getPolicyShortBadge,
  getPopularityColor,
  getPresidentBioSummary,
  isNationAlive,
  pushEvent,
  queuePolicyEffect,
  syncProvinceGarrisonsForNation
} from './simulation.js';
import {
  aiRateGuard,
  ensureAIOpeningMessage,
  ensureFirebaseAI,
  escapeHtml,
  fbRuntime,
  fetchAppCheckRestToken,
  generateAICabinetDossiers,
  parseJsonResponse,
  processChatMessage,
  requestLiveAI,
  testFirebaseConnection
} from './ai-client.js';
import {
  drawRegionMap,
  mapCam,
  pointInPoly,
  renderGeneralStaffBar,
  renderMapRightPanel,
  updateHeaderCountryBadge
} from './map.js';
import {
  initParliament3D,
  rebuildParliament3DSeats,
  renderParliament3DFrame,
  renderParliamentUI
} from './parliament.js';

export const _labelWidthCache = new Map();
export let _lastVBoxTransform = '';

export function getCachedLabelWidth(ctx, text, font) {
  const key = font + '|' + text;
  let width = _labelWidthCache.get(key);
  if (width === undefined) {
    ctx.font = font;
    width = ctx.measureText(text).width;
    _labelWidthCache.set(key, width);
  }
  return width;
}

/* =========================================================================
   1. AUDIO & FORMAT HELPERS
   ========================================================================= */
export let audioCtx = null, soundEnabled = true;
export const AUDIO_PREFS_KEY = 'valerya_audio_prefs_v1';
export let ambientVolume = 0.65;
export let sfxVolume = 0.75;
try {
  const savedAud = JSON.parse(localStorage.getItem(AUDIO_PREFS_KEY) || 'null');
  if (savedAud) {
    if (typeof savedAud.ambientVolume === 'number') ambientVolume = Math.max(0, Math.min(1, savedAud.ambientVolume));
    if (typeof savedAud.sfxVolume === 'number') sfxVolume = Math.max(0, Math.min(1, savedAud.sfxVolume));
  }
} catch (_) {}
export function saveAudioPrefs() {
  try { localStorage.setItem(AUDIO_PREFS_KEY, JSON.stringify({ ambientVolume, sfxVolume })); } catch (_) {}
}

export function playTone(freq, dur = 0.08, type = 'sine', g = 0.04) {
  if (!soundEnabled || sfxVolume <= 0.005) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    const scaled = Math.max(0.001, g * (sfxVolume / 0.75));
    gain.gain.setValueAtTime(scaled, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0008, audioCtx.currentTime + dur);
    osc.connect(gain); gain.connect(audioCtx.destination);
    osc.start(); osc.stop(audioCtx.currentTime + dur);
  } catch (_) {}
}
export const sfxClick = () => playTone(520, 0.04, 'triangle', 0.03);
export const sfxTurn = () => { playTone(380, 0.06, 'sine', 0.04); setTimeout(() => playTone(510, 0.08, 'sine', 0.04), 55); };
export const sfxVotePass = () => { playTone(440, 0.08, 'triangle', 0.05); setTimeout(() => playTone(660, 0.14, 'triangle', 0.05), 80); };
export const sfxAlert = () => { playTone(250, 0.12, 'sawtooth', 0.04); setTimeout(() => playTone(200, 0.15, 'sawtooth', 0.04), 100); };

// ==================== NATURAL LIVING 1974 PALAS SOUNDSCAPE ====================
export const cityAudio = (() => {
  let masterGain = null, bedStarted = false, noiseBuf = null;
  let nextHornAt = 0, nextPassAt = 0, nextShipAt = 0, nextGullAt = 0, nextBellAt = 0;

  function buildNoiseBuffer(ctx) {
    if (noiseBuf) return noiseBuf;
    const sr = ctx.sampleRate;
    const len = sr * 4;
    const buf = ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + w * 0.029;
      b1 = 0.985 * b1 + w * 0.032;
      b2 = 0.950 * b2 + w * 0.048;
      data[i] = (b0 + b1 + b2 + w * 0.015) * 1.35;
    }
    noiseBuf = buf;
    return buf;
  }

  function ensureContext() {
    if (!soundEnabled) return null;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      if (!masterGain) {
        masterGain = audioCtx.createGain();
        masterGain.gain.setValueAtTime(0.0001, audioCtx.currentTime);
        masterGain.connect(audioCtx.destination);
      }
      if (!bedStarted && audioCtx.state === 'running') {
        startCityBed();
      }
      return audioCtx;
    } catch (_) { return null; }
  }

  function startCityBed() {
    if (bedStarted || !audioCtx || !masterGain) return;
    bedStarted = true;
    try {
      const buf = buildNoiseBuffer(audioCtx);
      const now = audioCtx.currentTime;

      // Layer 1: Warm Distant Boulevard Traffic Swell (gently breathing low rumble)
      const urbanSrc = audioCtx.createBufferSource();
      urbanSrc.buffer = buf; urbanSrc.loop = true;
      const urbanLP = audioCtx.createBiquadFilter();
      urbanLP.type = 'lowpass';
      urbanLP.frequency.setValueAtTime(215, now);

      const urbanGain = audioCtx.createGain();
      urbanGain.gain.setValueAtTime(0.068, now);

      const lfo1 = audioCtx.createOscillator();
      const lfo1Gain = audioCtx.createGain();
      lfo1.frequency.setValueAtTime(0.11, now);
      lfo1Gain.gain.setValueAtTime(0.018, now);
      lfo1.connect(lfo1Gain);
      lfo1Gain.connect(urbanGain.gain);
      lfo1.start(now);

      urbanSrc.connect(urbanLP);
      urbanLP.connect(urbanGain);
      urbanGain.connect(masterGain);
      urbanSrc.start(now);

      // Layer 2: Soft Coastal Sea Breeze & Distant Plaza Air
      const airSrc = audioCtx.createBufferSource();
      airSrc.buffer = buf; airSrc.loop = true;
      const airBP = audioCtx.createBiquadFilter();
      airBP.type = 'bandpass';
      airBP.frequency.setValueAtTime(480, now);
      airBP.Q.setValueAtTime(0.85, now);

      const airGain = audioCtx.createGain();
      airGain.gain.setValueAtTime(0.032, now);

      const lfo2 = audioCtx.createOscillator();
      const lfo2Gain = audioCtx.createGain();
      lfo2.frequency.setValueAtTime(0.07, now);
      lfo2Gain.gain.setValueAtTime(0.011, now);
      lfo2.connect(lfo2Gain);
      lfo2Gain.connect(airGain.gain);
      lfo2.start(now);

      airSrc.connect(airBP);
      airBP.connect(airGain);
      airGain.connect(masterGain);
      airSrc.start(now);
    } catch (_) {}
  }

  function syncVolume() {
    if (!audioCtx || !masterGain) return;
    const now = audioCtx.currentTime;
    const inCityOrPalace = (ui.activeScreen === 'policies' || ui.activeScreen === 'palace' || ui.activeScreen === 'policy-desk');
    const active = soundEnabled && !document.hidden && inCityOrPalace && ambientVolume > 0.005;
    const screenMul = ui.activeScreen === 'policies' ? 1.05 : 0.34;
    const target = !active ? 0.0001 : Math.max(0.0001, ambientVolume * screenMul);
    try {
      masterGain.gain.setTargetAtTime(target, now, 0.30);
    } catch (_) {}
  }

  function connectWithPan(ctx, node, panStart, panEnd, dur, offset = 0) {
    if (typeof ctx.createStereoPanner === 'function') {
      const pan = ctx.createStereoPanner();
      const now = ctx.currentTime + offset;
      pan.pan.setValueAtTime(panStart, now);
      if (panEnd !== panStart) pan.pan.linearRampToValueAtTime(panEnd, now + dur);
      node.connect(pan);
      pan.connect(masterGain);
    } else {
      node.connect(masterGain);
    }
  }

  // Natural passing boulevard car / bus engine wash (Doppler-like pan + pitch glide)
  function playPassingVehicle() {
    const ctx = ensureContext();
    if (!ctx || ctx.state !== 'running' || !masterGain) return;
    const now = ctx.currentTime;
    const dur = 1.9 + Math.random() * 1.4;
    const dir = Math.random() < 0.5 ? 1 : -1;
    const isBus = Math.random() < 0.25;

    const src = ctx.createBufferSource();
    src.buffer = buildNoiseBuffer(ctx);
    src.loop = true;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.setValueAtTime(isBus ? 2.4 : 1.7, now);
    const fBase = isBus ? 115 : 195;
    bp.frequency.setValueAtTime(fBase * 0.85, now);
    bp.frequency.linearRampToValueAtTime(fBase * 1.35, now + dur * 0.45);
    bp.frequency.exponentialRampToValueAtTime(fBase * 0.72, now + dur);

    const g = ctx.createGain();
    const peak = isBus ? 0.085 : 0.055;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peak, now + dur * 0.42);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(bp);
    bp.connect(g);
    connectWithPan(ctx, g, -0.7 * dir, 0.7 * dir, dur);
    src.start(now, Math.random() * 1.5);
    src.stop(now + dur + 0.05);
  }

  // Warm, natural 1974 dual-tone car horn (realistic European Klaxon harmonics + distant air filter)
  function playDistantHorn(forceSample = false) {
    const ctx = ensureContext();
    if (!ctx || ctx.state !== 'running' || !masterGain) return;
    const now = ctx.currentTime;
    const roll = Math.random();
    const isDouble = forceSample ? true : roll < 0.46;
    const isBusHorn = !forceSample && roll > 0.84;
    const pairs = isBusHorn
      ? [[277, 349], [293, 370]]
      : [[392, 494], [415, 523], [370, 466], [440, 554]];
    const freqs = pairs[Math.floor(Math.random() * pairs.length)];
    const panVal = (Math.random() * 1.3) - 0.65;

    const triggerBeep = (offset, dur, peak) => {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(isBusHorn ? 720 : 1180, now + offset);
      lp.Q.setValueAtTime(1.1, now + offset);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now + offset);
      g.gain.linearRampToValueAtTime(peak, now + offset + 0.028);
      g.gain.setValueAtTime(peak * 0.88, now + offset + Math.max(0.04, dur - 0.055));
      g.gain.exponentialRampToValueAtTime(0.0001, now + offset + dur + 0.08);

      lp.connect(g);
      connectWithPan(ctx, g, panVal, panVal, dur + 0.08, offset);

      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        osc.type = idx === 0 ? 'sawtooth' : 'triangle';
        const det = (Math.random() * 4 - 2);
        osc.frequency.setValueAtTime(f + det - 5, now + offset);
        osc.frequency.linearRampToValueAtTime(f + det, now + offset + 0.03);
        const og = ctx.createGain();
        og.gain.setValueAtTime(idx === 0 ? 0.52 : 0.65, now + offset);
        osc.connect(og);
        og.connect(lp);
        osc.start(now + offset);
        osc.stop(now + offset + dur + 0.10);
      });
    };

    const peak = (isBusHorn ? 0.052 : (0.032 + Math.random() * 0.018));
    if (isDouble) {
      triggerBeep(0, 0.14, peak);
      triggerBeep(0.21, 0.18, peak * 0.94);
    } else {
      triggerBeep(0, (isBusHorn ? 0.42 : 0.22) + Math.random() * 0.14, peak);
    }
  }

  // Resonant İç Deniz Harbor Ship Foghorn
  function playShipHorn() {
    const ctx = ensureContext();
    if (!ctx || ctx.state !== 'running' || !masterGain) return;
    const now = ctx.currentTime;
    const dur = 1.85;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(360, now);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.064, now + 0.42);
    g.gain.setValueAtTime(0.052, now + dur - 0.55);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur + 0.35);

    lp.connect(g);
    connectWithPan(ctx, g, 0.35, 0.35, dur + 0.35);

    [98, 146.8, 196].forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(f, now);
      const og = ctx.createGain();
      og.gain.setValueAtTime(idx === 0 ? 0.55 : (idx === 1 ? 0.35 : 0.18), now);
      osc.connect(og);
      og.connect(lp);
      osc.start(now);
      osc.stop(now + dur + 0.4);
    });
  }

  // Natural 2-3 Syllable Coastal Seagull Calls
  function playDistantGull() {
    const ctx = ensureContext();
    if (!ctx || ctx.state !== 'running' || !masterGain) return;
    const now = ctx.currentTime;
    const calls = 2 + (Math.random() < 0.45 ? 1 : 0);
    const panVal = -0.3 + Math.random() * 0.9;

    for (let i = 0; i < calls; i++) {
      const off = i * (0.34 + Math.random() * 0.12);
      const dur = 0.24 + Math.random() * 0.10;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1650, now + off);
      bp.Q.setValueAtTime(2.6, now + off);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now + off);
      g.gain.linearRampToValueAtTime(0.024, now + off + 0.045);
      g.gain.exponentialRampToValueAtTime(0.0001, now + off + dur);

      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      const fStart = 1850 + Math.random() * 240 - i * 80;
      osc.frequency.setValueAtTime(fStart * 0.92, now + off);
      osc.frequency.linearRampToValueAtTime(fStart, now + off + 0.05);
      osc.frequency.exponentialRampToValueAtTime(fStart * 0.66, now + off + dur);

      osc.connect(bp);
      bp.connect(g);
      connectWithPan(ctx, g, panVal, panVal, dur, off);
      osc.start(now + off);
      osc.stop(now + off + dur + 0.03);
    }
  }

  // Soft Distant Municipal Bell / Clocktower Resonance
  function playCityBell() {
    const ctx = ensureContext();
    if (!ctx || ctx.state !== 'running' || !masterGain) return;
    const now = ctx.currentTime;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1250, now);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.030, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 2.5);

    lp.connect(g);
    connectWithPan(ctx, g, -0.15, -0.15, 2.5);

    [330, 661.5, 994].forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now);
      const og = ctx.createGain();
      og.gain.setValueAtTime(idx === 0 ? 0.65 : (idx === 1 ? 0.28 : 0.12), now);
      osc.connect(og);
      og.connect(lp);
      osc.start(now);
      osc.stop(now + 2.55);
    });
  }

  function playPreview() {
    const ctx = ensureContext();
    if (!ctx) return;
    syncVolume();
    playPassingVehicle();
    setTimeout(() => playDistantHorn(true), 220);
    setTimeout(() => playDistantGull(), 680);
  }

  function tick() {
    syncVolume();
    if (!soundEnabled || document.hidden || ui.activeScreen !== 'policies' || ambientVolume <= 0.005) return;
    if (!audioCtx || audioCtx.state !== 'running') return;
    if (!bedStarted) startCityBed();
    const nowMs = performance.now();
    if (!nextHornAt) {
      nextPassAt = nowMs + 1400 + Math.random() * 1800;
      nextHornAt = nowMs + 2600 + Math.random() * 2800;
      nextGullAt = nowMs + 5200 + Math.random() * 4800;
      nextShipAt = nowMs + 10500 + Math.random() * 7500;
      nextBellAt = nowMs + 22000 + Math.random() * 14000;
      return;
    }
    if (nowMs >= nextPassAt) {
      playPassingVehicle();
      nextPassAt = nowMs + 4200 + Math.random() * 5200;
    }
    if (nowMs >= nextHornAt) {
      playDistantHorn();
      nextHornAt = nowMs + 4800 + Math.random() * 6800;
    }
    if (nowMs >= nextGullAt) {
      playDistantGull();
      nextGullAt = nowMs + 9500 + Math.random() * 9500;
    }
    if (nowMs >= nextShipAt) {
      playShipHorn();
      nextShipAt = nowMs + 19000 + Math.random() * 15000;
    }
    if (nowMs >= nextBellAt) {
      playCityBell();
      nextBellAt = nowMs + 34000 + Math.random() * 22000;
    }
  }

  const unlock = () => {
    if (soundEnabled) ensureContext();
  };
  window.addEventListener('pointerdown', unlock, { once: true });
  window.addEventListener('keydown', unlock, { once: true });

  return { tick, syncVolume, ensureContext, playPreview };
})();

export function escStoryHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function updateStoryDossiersBadges() {
  ensureStoryArcsState(state);
  const activeCount = Object.values(state.storyArcs.arcs).filter(a => a && ((a.stage >= 1 && a.stage <= 3) || a.heat >= 22)).length;
  const hasPendingStory = !!(state.meta?.pendingDilemma?.storyArcId);
  const countToShow = hasPendingStory ? Math.max(1, activeCount) : activeCount;
  ['palace-dossiers-dot'].forEach(elId => {
    const el = document.getElementById(elId);
    if (!el) return;
    if (countToShow > 0) {
      el.textContent = hasPendingStory ? '!' : String(countToShow);
      el.classList.remove('hidden');
    } else {
      el.classList.add('hidden');
    }
  });
}

export function openStoryDossiersModal() {
  ensureStoryArcsState(state);
  const body = document.getElementById('story-dossiers-body');
  const modal = document.getElementById('modal-story-dossiers');
  if (!body || !modal) return;

  const pendingStory = state.meta?.pendingDilemma?.storyArcId ? state.meta.pendingDilemma : null;
  const pendingBanner = pendingStory ? `
    <div class="bg-rose-50 border-2 border-rose-300 rounded-xl p-3 flex items-center justify-between gap-3">
      <div class="min-w-0">
        <div class="text-[10px] font-extrabold uppercase tracking-wider text-rose-700">Bekleyen Acil Karar Dosyası</div>
        <div class="text-xs sm:text-sm font-extrabold text-slate-900 truncate">${escStoryHtml(pendingStory.title)}</div>
      </div>
      <button id="btn-open-pending-story-dilemma" type="button" class="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-extrabold cursor-pointer shrink-0">Dosyayı Aç</button>
    </div>` : '';

  const cardsHtml = Object.values(STORY_ARC_DEFS).map(def => {
    const a = state.storyArcs.arcs[def.id];
    const stageLbl = STORY_STAGE_LABELS[a.stage] || 'Uykuda';
    const isResolved = a.stage >= 4;
    const isActive = a.stage >= 1 && a.stage <= 3;
    const heatPct = Math.round(clamp(a.heat || 0, 0, 100));
    const badgeCls = isResolved
      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
      : (isActive ? 'bg-rose-100 text-rose-800 border-rose-200' : 'bg-slate-100 text-slate-600 border-slate-200');
    const barCls = isResolved ? 'bg-emerald-600' : (heatPct >= 75 ? 'bg-rose-600' : (heatPct >= 45 ? 'bg-amber-500' : 'bg-slate-400'));
    const linkedChips = (def.links || []).map(lid => {
      const ld = STORY_ARC_DEFS[lid];
      const la = state.storyArcs.arcs[lid];
      if (!ld || !la) return '';
      const hot = la.stage >= 1 && la.stage <= 3;
      return `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full border ${hot ? 'bg-amber-100 border-amber-300 text-amber-900' : 'bg-slate-100 border-slate-200 text-slate-600'}">${ld.icon} ${escStoryHtml(ld.title)}</span>`;
    }).join('');

    const stepsHtml = [1, 2, 3].map(sNum => {
      const done = a.stage >= sNum || isResolved;
      const lbl = sNum === 1 ? 'Kıvılcım' : (sNum === 2 ? 'Tırmanma' : 'Kırılma');
      return `<div class="flex-1 text-center py-1 rounded-md text-[10px] font-extrabold border ${done ? 'bg-amber-900 text-amber-50 border-amber-900' : 'bg-white text-slate-400 border-slate-200'}">${lbl}</div>`;
    }).join('');

    const historyHtml = a.history.length ? `
      <div class="mt-2.5 pt-2.5 border-t border-amber-200/70 space-y-1.5">
        <div class="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">Kayıtlı Kararlar</div>
        ${a.history.map(h => `
          <div class="bg-white border border-slate-200 rounded-lg p-2 text-[11px]">
            <div class="flex items-center justify-between gap-2">
              <span class="font-extrabold text-slate-800">${escStoryHtml(h.choiceTitle)}</span>
              <span class="text-[10px] font-mono-num text-slate-500 shrink-0">${escStoryHtml(h.date)}</span>
            </div>
            ${h.outcome ? `<div class="text-slate-600 mt-0.5 leading-snug">${escStoryHtml(h.outcome)}</div>` : ''}
          </div>
        `).join('')}
      </div>` : `
      <div class="mt-2 text-[11px] text-slate-500 italic">${escStoryHtml(def.dormantHint)}</div>`;

    return `
      <div class="bg-white border ${isActive ? 'border-amber-400 shadow-md' : 'border-slate-200 shadow-sm'} rounded-xl p-3.5 sm:p-4">
        <div class="flex items-start justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <span class="text-xl shrink-0">${def.icon}</span>
            <div class="min-w-0">
              <h4 class="text-xs sm:text-sm font-extrabold text-slate-900">${escStoryHtml(def.title)}</h4>
              <div class="text-[10px] text-slate-500 font-semibold">${escStoryHtml(def.badge)}</div>
            </div>
          </div>
          <span class="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border shrink-0 ${badgeCls}">${escStoryHtml(stageLbl)}</span>
        </div>
        <div class="grid grid-cols-3 gap-1.5 mt-2.5">${stepsHtml}</div>
        <div class="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span class="text-[10px] font-bold text-slate-400 uppercase">Bağlantılar:</span>
          ${linkedChips}
        </div>
        ${historyHtml}
      </div>`;
  }).join('');

  body.innerHTML = pendingBanner + cardsHtml;
  const jumpBtn = document.getElementById('btn-open-pending-story-dilemma');
  if (jumpBtn && pendingStory) {
    jumpBtn.addEventListener('click', () => {
      modal.classList.add('hidden');
      openDilemmaModal(pendingStory);
    });
  }
  modal.classList.remove('hidden');
  if (window.lucide) window.lucide.createIcons();
}

export function jumpToPolicyFromFinance(policyId) {
  if (!policyId) return;
  sfxClick();
  document.getElementById('modal-finance').classList.add('hidden');
  ui.activeScreen = 'policies';
  ui.modalMode = 'policy';
  ui.selectedPolicyId = policyId;
  ui.selectedFactorId = null;
  ui.selectedVoterId = null;
  renderAll();
  renderCenterModal();
}

export function buildInteractiveDonutSVG(items, total, palette, centerLabel, centerColor) {
  const top = items.slice(0, 8);
  const restSum = items.slice(8).reduce((s, x) => s + x.amount, 0);
  const slices = top.map((it, idx) => ({ ...it, color: palette[idx % palette.length] }));
  if (restSum > 0) slices.push({ id: '_rest', policyId: null, label: `Diğer (${items.length - 8} kalem)`, amount: restSum, color: '#cbd5e1' });

  const r = 56, cx = 74, cy = 74, circ = 2 * Math.PI * r;
  let offset = 0;
  const segs = slices.map(s => {
    const frac = s.amount / (total || 1);
    const dash = Math.max(1.5, frac * circ);
    const curOff = offset;
    offset += frac * circ;
    const pct = Math.round(frac * 100);
    const clickable = s.policyId ? `data-fin-policy="${s.policyId}" class="fin-slice cursor-pointer hover:opacity-80 transition"` : 'class="fin-slice"';
    return `<circle ${clickable} cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${s.color}" stroke-width="22" stroke-dasharray="${dash.toFixed(2)} ${(circ - dash).toFixed(2)}" stroke-dashoffset="${(-curOff).toFixed(2)}" transform="rotate(-90 ${cx} ${cy})"><title>${s.label}: ${s.amount} M$ (%${pct})</title></circle>`;
  }).join('');

  return {
    slices,
    svg: `<svg viewBox="0 0 148 148" class="w-36 h-36 select-none drop-shadow-xs">
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#e2e8f0" stroke-width="22" />
      ${segs}
      <text x="${cx}" y="${cy - 4}" text-anchor="middle" fill="#64748b" font-size="9" font-weight="700">${centerLabel}</text>
      <text x="${cx}" y="${cy + 12}" text-anchor="middle" fill="${centerColor}" font-size="13" font-weight="800" font-family="JetBrains Mono, monospace">${fmtNum(total)} M$</text>
    </svg>`
  };
}

export function buildFinanceTrendSVG(hist) {
  const w = 360, h = 118, padL = 32, padR = 10, padT = 14, padB = 22;
  const maxV = Math.max(...hist.map(x => Math.max(x.income, x.expense)), 100) * 1.12;
  const minV = 0;
  const xAt = i => padL + (hist.length <= 1 ? 0 : (i / (hist.length - 1)) * (w - padL - padR));
  const yAt = v => padT + (1 - (v - minV) / (maxV - minV || 1)) * (h - padT - padB);
  const incPts = hist.map((d, i) => `${xAt(i).toFixed(1)},${yAt(d.income).toFixed(1)}`).join(' ');
  const expPts = hist.map((d, i) => `${xAt(i).toFixed(1)},${yAt(d.expense).toFixed(1)}`).join(' ');
  const xLabels = hist.map((d, i) => (i === 0 || i === hist.length - 1 || i === Math.floor(hist.length / 2))
    ? `<text x="${xAt(i).toFixed(1)}" y="${h - 5}" text-anchor="middle" fill="#64748b" font-size="8.5" font-weight="600">${d.label}</text>` : '').join('');
  const incDots = hist.map((d, i) => `<circle cx="${xAt(i).toFixed(1)}" cy="${yAt(d.income).toFixed(1)}" r="2.6" fill="#059669"><title>${d.label} Gelir: +${d.income} M$</title></circle>`).join('');
  const expDots = hist.map((d, i) => `<circle cx="${xAt(i).toFixed(1)}" cy="${yAt(d.expense).toFixed(1)}" r="2.6" fill="#e11d48"><title>${d.label} Gider: -${d.expense} M$</title></circle>`).join('');
  return `<svg viewBox="0 0 ${w} ${h}" class="w-full h-28">
    <line x1="${padL}" y1="${padT}" x2="${w - padR}" y2="${padT}" stroke="#e2e8f0" stroke-dasharray="3 3" />
    <line x1="${padL}" y1="${(padT + h - padB) / 2}" x2="${w - padR}" y2="${(padT + h - padB) / 2}" stroke="#e2e8f0" stroke-dasharray="3 3" />
    <line x1="${padL}" y1="${h - padB}" x2="${w - padR}" y2="${h - padB}" stroke="#cbd5e1" />
    <text x="${padL - 4}" y="${padT + 3}" text-anchor="end" fill="#94a3b8" font-size="8">${Math.round(maxV)}</text>
    <text x="${padL - 4}" y="${h - padB}" text-anchor="end" fill="#94a3b8" font-size="8">0</text>
    <polyline fill="none" stroke="#059669" stroke-width="2.2" points="${incPts}" />
    <polyline fill="none" stroke="#e11d48" stroke-width="2.2" points="${expPts}" />
    ${incDots}${expDots}${xLabels}
    <circle cx="${padL + 6}" cy="7" r="3" fill="#059669" /><text x="${padL + 13}" y="10" fill="#059669" font-size="8.5" font-weight="700">Gelir</text>
    <circle cx="${padL + 52}" cy="7" r="3" fill="#e11d48" /><text x="${padL + 59}" y="10" fill="#e11d48" font-size="8.5" font-weight="700">Gider</text>
  </svg>`;
}

export function buildTreasurySparkSVG(hist) {
  const w = 360, h = 76, padL = 36, padR = 10, padT = 12, padB = 16;
  const vals = hist.map(d => d.treasury);
  const minV = Math.min(...vals, 0);
  const maxV = Math.max(...vals, minV + 100);
  const xAt = i => padL + (hist.length <= 1 ? 0 : (i / (hist.length - 1)) * (w - padL - padR));
  const yAt = v => padT + (1 - (v - minV) / (maxV - minV || 1)) * (h - padT - padB);
  const pts = hist.map((d, i) => `${xAt(i).toFixed(1)},${yAt(d.treasury).toFixed(1)}`).join(' ');
  const area = `${padL},${h - padB} ${pts} ${xAt(hist.length - 1).toFixed(1)},${h - padB}`;
  const last = hist[hist.length - 1];
  return `<div class="flex items-center justify-between text-[10px] font-bold text-slate-500 mb-0.5">
    <span>Hazine Rezerv Trendi</span>
    <span class="font-mono-num ${last.treasury < 0 ? 'text-rose-600' : 'text-sky-700'}">${fmtNum(last.treasury)} M$</span>
  </div>
  <svg viewBox="0 0 ${w} ${h}" class="w-full h-18">
    <polygon fill="rgba(2,132,199,0.12)" points="${area}" />
    <polyline fill="none" stroke="#0284c7" stroke-width="2" points="${pts}" />
    <text x="${padL - 4}" y="${padT + 3}" text-anchor="end" fill="#94a3b8" font-size="8">${fmtNum(Math.round(maxV))}</text>
    <text x="${padL - 4}" y="${h - padB}" text-anchor="end" fill="#94a3b8" font-size="8">${fmtNum(Math.round(minV))}</text>
  </svg>`;
}

export function renderFinanceModal() {
  const det = calcDetailedBudget();
  renderSectorStatus(det, () => { renderAll(); renderFinanceModal(); });
  const hist = ensureFinanceHistory();
  const netTone = det.net >= 0 ? 'text-emerald-700 bg-emerald-50 border-emerald-200' : 'text-rose-700 bg-rose-50 border-rose-200';
  const treasTone = state.macro.treasury >= 0 ? 'text-sky-800 bg-sky-50 border-sky-200' : 'text-rose-700 bg-rose-50 border-rose-200';

  document.getElementById('finance-kpi-row').innerHTML = `
    <div class="bg-emerald-50/80 border border-emerald-200 rounded-xl p-2.5">
      <div class="text-[10px] font-bold text-emerald-700 uppercase">Aylık Gelir</div>
      <div class="text-base font-extrabold font-mono-num text-emerald-700">+${fmtNum(det.totalInc)} M$</div>
    </div>
    <div class="bg-rose-50/80 border border-rose-200 rounded-xl p-2.5">
      <div class="text-[10px] font-bold text-rose-700 uppercase">Aylık Gider</div>
      <div class="text-base font-extrabold font-mono-num text-rose-700">-${fmtNum(det.totalExp)} M$</div>
    </div>
    <div class="${netTone} border rounded-xl p-2.5">
      <div class="text-[10px] font-bold uppercase">Net Bütçe Dengesi</div>
      <div class="text-base font-extrabold font-mono-num">${det.net >= 0 ? '+' : ''}${fmtNum(det.net)} M$</div>
    </div>
    <div class="${treasTone} border rounded-xl p-2.5">
      <div class="text-[10px] font-bold uppercase">Hazine • Enflasyon</div>
      <div class="text-base font-extrabold font-mono-num">${fmtNum(state.macro.treasury)} M$ <span class="text-[11px] font-bold opacity-80">• %${state.macro.inflation.toFixed(1)}</span></div>
    </div>`;

  document.getElementById('fin-exp-total-badge').textContent = `-${fmtNum(det.totalExp)} M$`;
  document.getElementById('fin-inc-total-badge').textContent = `+${fmtNum(det.totalInc)} M$`;

  const expDonut = buildInteractiveDonutSVG(det.expenses, det.totalExp, FIN_EXP_PALETTE, 'TOPLAM GİDER', '#be123c');
  document.getElementById('fin-exp-donut').innerHTML = expDonut.svg;
  document.getElementById('fin-exp-legend').innerHTML = det.expenses.map((it, idx) => {
    const col = idx < 8 ? FIN_EXP_PALETTE[idx % FIN_EXP_PALETTE.length] : '#94a3b8';
    const pct = ((it.amount / det.totalExp) * 100).toFixed(1);
    const isPol = Boolean(it.policyId);
    return `<button type="button" ${isPol ? `data-fin-policy="${it.policyId}"` : 'disabled'} class="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg border text-left transition ${isPol ? 'bg-white hover:bg-rose-50 border-slate-200 hover:border-rose-300 cursor-pointer' : 'bg-slate-100/70 border-slate-200/60 opacity-80 cursor-default'}">
      <span class="flex items-center gap-1.5 min-w-0">
        <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${col}"></span>
        <span class="font-bold text-slate-700 truncate">${it.label}</span>
      </span>
      <span class="flex items-center gap-1.5 shrink-0 font-mono-num">
        <span class="font-bold text-rose-600">-${it.amount} M$</span>
        <span class="text-[10px] text-slate-400">(%${pct})</span>
        ${isPol ? '<span class="text-sky-600 font-bold text-[10px]">→</span>' : ''}
      </span>
    </button>`;
  }).join('');

  const incDonut = buildInteractiveDonutSVG(det.incomes, det.totalInc, FIN_INC_PALETTE, 'TOPLAM GELİR', '#047857');
  document.getElementById('fin-inc-donut').innerHTML = incDonut.svg;
  document.getElementById('fin-inc-legend').innerHTML = det.incomes.map((it, idx) => {
    const col = idx < 8 ? FIN_INC_PALETTE[idx % FIN_INC_PALETTE.length] : '#94a3b8';
    const pct = ((it.amount / det.totalInc) * 100).toFixed(1);
    const isPol = Boolean(it.policyId);
    return `<button type="button" ${isPol ? `data-fin-policy="${it.policyId}"` : 'disabled'} class="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg border text-left transition ${isPol ? 'bg-white hover:bg-emerald-50 border-slate-200 hover:border-emerald-300 cursor-pointer' : 'bg-slate-100/70 border-slate-200/60 opacity-80 cursor-default'}">
      <span class="flex items-center gap-1.5 min-w-0">
        <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${col}"></span>
        <span class="font-bold text-slate-700 truncate">${it.label}</span>
      </span>
      <span class="flex items-center gap-1.5 shrink-0 font-mono-num">
        <span class="font-bold text-emerald-600">+${it.amount} M$</span>
        <span class="text-[10px] text-slate-400">(%${pct})</span>
        ${isPol ? '<span class="text-sky-600 font-bold text-[10px]">→</span>' : ''}
      </span>
    </button>`;
  }).join('');

  document.getElementById('fin-trend-svg').innerHTML = buildFinanceTrendSVG(hist);
  document.getElementById('fin-treasury-svg').innerHTML = buildTreasurySparkSVG(hist);

  const maxSec = Math.max(...det.sectors.map(s => s.expense), 1);
  document.getElementById('fin-sector-bars').innerHTML = det.sectors.map((s, idx) => {
    const wPct = Math.max(6, Math.round((s.expense / maxSec) * 100));
    const share = ((s.expense / det.totalExp) * 100).toFixed(1);
    const barCol = FIN_EXP_PALETTE[idx % FIN_EXP_PALETTE.length];
    return `<div class="space-y-1">
      <div class="flex justify-between text-[11px]">
        <span class="font-bold text-slate-700">${s.name}</span>
        <span class="font-mono-num font-bold text-slate-600">-${s.expense} M$ <span class="text-slate-400 font-normal">(%${share})</span></span>
      </div>
      <div class="w-full h-2.5 bg-slate-200/80 rounded-full overflow-hidden">
        <div class="h-full rounded-full transition-all duration-300" style="width:${wPct}%;background:${barCol}"></div>
      </div>
    </div>`;
  }).join('');

  document.querySelectorAll('#modal-finance [data-fin-policy]').forEach(el => {
    el.addEventListener('click', () => jumpToPolicyFromFinance(el.getAttribute('data-fin-policy')));
  });
  if (window.lucide) window.lucide.createIcons();
}

// Dynamic, balanced SP generation (+2 to +6 SP/month)
export function showToast(msg, tone = 'sky') {
  const colors = {
    amber: 'border-amber-400 bg-white text-amber-800',
    emerald: 'border-emerald-400 bg-white text-emerald-800',
    rose: 'border-rose-400 bg-white text-rose-800',
    sky: 'border-sky-400 bg-white text-sky-800'
  };
  const div = document.createElement('div');
  div.className = `pointer-events-auto border-l-4 border ${colors[tone] || colors.sky} px-4 py-2 rounded-xl shadow-xl text-xs font-semibold transition-all duration-300`;
  div.textContent = msg;
  document.getElementById('toast-container').appendChild(div);
  setTimeout(() => { div.style.opacity = '0'; setTimeout(() => div.remove(), 300); }, 3200);
}

export let cinePaused = false;
export let cineMuted = false;

export function formatCineTime(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export function getCineVideo() {
  const el = document.getElementById('cine-video');
  if (el && !el.dataset.loaded && typeof INTRO_CINEMATIC_VIDEO === 'string' && INTRO_CINEMATIC_VIDEO) {
    el.src = INTRO_CINEMATIC_VIDEO;
    el.dataset.loaded = '1';
  }
  return el;
}

export function finishIntroCinematic() {
  const vid = document.getElementById('cine-video');
  if (vid) { try { vid.pause(); vid.currentTime = 0; } catch (_) {} }
  document.getElementById('modal-intro-cinematic')?.classList.add('hidden');
  openPrologueModal();
}

export function toggleCinePause() {
  const vid = getCineVideo();
  const pBtn = document.getElementById('btn-cine-pause');
  if (!vid) return;
  if (vid.paused) {
    cinePaused = false;
    vid.play().catch(() => {});
    if (pBtn) pBtn.textContent = 'Duraklat';
  } else {
    cinePaused = true;
    vid.pause();
    if (pBtn) pBtn.textContent = 'Devam Et';
  }
}

export function openIntroCinematic() {
  cinePaused = false;
  const pBtn = document.getElementById('btn-cine-pause');
  if (pBtn) pBtn.textContent = 'Duraklat';
  document.getElementById('modal-intro-cinematic')?.classList.remove('hidden');
  const vid = getCineVideo();
  if (vid) {
    vid.muted = cineMuted;
    try { vid.currentTime = 0; } catch (_) {}
    if (!vid.dataset.wired) {
      vid.dataset.wired = '1';
      vid.addEventListener('timeupdate', () => {
        const cur = vid.currentTime || 0;
        const dur = (vid.duration && isFinite(vid.duration)) ? vid.duration : 207;
        const prg = document.getElementById('cine-progress-bar');
        const lbl = document.getElementById('cine-time-label');
        if (prg) prg.style.width = `${Math.min(100, (cur / dur) * 100).toFixed(2)}%`;
        if (lbl) lbl.textContent = `${formatCineTime(cur)} / ${formatCineTime(dur)}`;
      });
      vid.addEventListener('ended', () => {
        if (!document.getElementById('modal-intro-cinematic')?.classList.contains('hidden')) {
          finishIntroCinematic();
        }
      });
      vid.addEventListener('click', () => { sfxClick(); toggleCinePause(); });
    }
    vid.play().catch(() => {
      cinePaused = true;
      if (pBtn) pBtn.textContent = 'Oynat';
    });
  }
}

document.getElementById('btn-cine-skip')?.addEventListener('click', () => { sfxClick(); finishIntroCinematic(); });
document.getElementById('btn-cine-pause')?.addEventListener('click', () => { sfxClick(); toggleCinePause(); });
document.getElementById('btn-cine-mute')?.addEventListener('click', () => {
  sfxClick();
  cineMuted = !cineMuted;
  const vid = document.getElementById('cine-video');
  if (vid) vid.muted = cineMuted;
  const mBtn = document.getElementById('btn-cine-mute');
  if (mBtn) mBtn.textContent = cineMuted ? '🔇 Sessiz' : '🔊 Ses Açık';
});
document.getElementById('cine-progress-track')?.addEventListener('click', e => {
  const vid = getCineVideo();
  if (!vid || !vid.duration || !isFinite(vid.duration)) return;
  const rect = e.currentTarget.getBoundingClientRect();
  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  vid.currentTime = ratio * vid.duration;
});

export let prologueStepIdx = 0;
export let prologueDraftTraits = [];
let prologueDraftWhy = 'sadik';
let prologueDraftNight = 'cagirdi';
export let prologueDraftName = 'Kemal Soylu';
export let prologueDraftOath = 'Demirhan’ın İzinden';

export function openPrologueModal() {
  prologueStepIdx = 0;
  prologueDraftTraits = [];
  prologueDraftWhy = 'sadik';
  prologueDraftNight = 'cagirdi';
  prologueDraftName = state.meta.bio?.name || 'Kemal Soylu';
  prologueDraftOath = 'Demirhan’ın İzinden';
  renderPrologueStep();
  document.getElementById('modal-prologue')?.classList.remove('hidden');
}

export function finishPrologue(skipped = false) {
  const inp = document.getElementById('prologue-name-input');
  if (inp && inp.value.trim()) prologueDraftName = inp.value.trim().slice(0, 32);
  state.meta.bio = {
    name: prologueDraftName || 'Kemal Soylu',
    traits: prologueDraftTraits.slice(),
    oath: prologueDraftOath,
    why: prologueDraftWhy,
    night: prologueDraftNight,
    summary: skipped
      ? `${prologueDraftName || 'Kemal Soylu'}, Cumhurbaşkanı Demirhan’ın vefatı sonrası anayasal halefiyetle Ocak 1974’te göreve başladı.`
      : `${prologueDraftName || 'Kemal Soylu'}: ${prologueDraftTraits.map(t => `${t.year} (${t.label})`).join(' → ')}.`
  };
  state.meta.prologueDone = true;
  pushEvent('Ocak 1974', `Cumhurbaşkanı ${state.meta.bio.name}, Demirhan’ın vefatı sonrası anayasal yeminle göreve başladı (${state.meta.bio.oath}).`);
  document.getElementById('modal-prologue')?.classList.add('hidden');
  saveState();
  renderAll();
  showToast(`Hoş geldiniz Sayın Cumhurbaşkanı ${state.meta.bio.name}.`, 'sky');
  generateAICabinetDossiers(false);
}

export const _IMAGE_PRELOAD_CACHE = new Map();
export let _imagePreloadStarted = false;

export function _preloadSingleImage(url, useCors = false) {
  if (!url || _IMAGE_PRELOAD_CACHE.has(url)) {
    return Promise.resolve(_IMAGE_PRELOAD_CACHE.get(url) || null);
  }
  return new Promise(resolve => {
    const img = new Image();
    if (useCors) img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.fetchPriority = useCors ? 'high' : 'low';
    const finish = () => {
      _IMAGE_PRELOAD_CACHE.set(url, img);
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {}).finally(() => resolve(img));
      } else {
        resolve(img);
      }
    };
    img.onload = finish;
    img.onerror = () => resolve(null);
    img.src = url;
    if (img.complete && img.naturalWidth > 0) finish();
  });
}

export function preloadGameImages() {
  if (_imagePreloadStarted) return;
  _imagePreloadStarted = true;
  const cdn = 'https://cdn.jsdelivr.net/gh/Bafu-21/Paladya1974@main';
  const coreUrls = [
    { url: `${cdn}/ana_menu_arkaplan.jpg`, cors: false },
    { url: `${cdn}/palas_sehir_arkaplan.jpg`, cors: false },
    { url: `${cdn}/kosk_calisma_odasi.jpg`, cors: false },
    { url: `${cdn}/politika_masasi_arkaplan.jpg`, cors: false },
    { url: `${cdn}/harita_deniz_dokusu.jpg`, cors: true }
  ];
  const prologueUrls = (Array.isArray(PROLOGUE_BG_IMAGES) ? PROLOGUE_BG_IMAGES : [])
    .map(url => ({ url, cors: false }));

  const runQueue = async () => {
    // Phase 1: 5 core screen images in parallel (high priority)
    await Promise.allSettled(coreUrls.map(item => _preloadSingleImage(item.url, item.cors)));
    // Phase 2: 9 prologue scenes in calm batches of 3 to keep tablet smooth
    for (let i = 0; i < prologueUrls.length; i += 3) {
      const batch = prologueUrls.slice(i, i + 3);
      await Promise.allSettled(batch.map(item => _preloadSingleImage(item.url, item.cors)));
    }
  };
  runQueue().catch(() => {});
}
window._paladyaImageCache = _IMAGE_PRELOAD_CACHE;

export function renderPrologueStep() {
  const ch = PROLOGUE_CHAPTERS[prologueStepIdx];
  if (!ch) { finishPrologue(false); return; }
  const bgImg = document.getElementById('prologue-bg-img');
  const nextSrc = PROLOGUE_BG_IMAGES[ch.bg ?? prologueStepIdx] || PROLOGUE_BG_IMAGES[0] || '';
  if (bgImg && nextSrc && bgImg.src !== nextSrc) {
    bgImg.style.opacity = '0.35';
    bgImg.src = nextSrc;
    requestAnimationFrame(() => { bgImg.style.opacity = '0.95'; });
  }
  const upcomingProSrc = PROLOGUE_BG_IMAGES[prologueStepIdx + 1];
  if (upcomingProSrc) _preloadSingleImage(upcomingProSrc, false);
  document.getElementById('prologue-step-badge').textContent = `Bölüm ${prologueStepIdx + 1} / ${PROLOGUE_CHAPTERS.length}`;
  document.getElementById('prologue-year').textContent = ch.year;
  document.getElementById('prologue-title').textContent = ch.title;
  document.getElementById('prologue-progress').style.width = `${Math.round(((prologueStepIdx + 1) / PROLOGUE_CHAPTERS.length) * 100)}%`;
  const nameWrap = document.getElementById('prologue-name-wrap');
  if (nameWrap) {
    if (ch.showName) {
      nameWrap.classList.remove('hidden');
      const inp = document.getElementById('prologue-name-input');
      if (inp) inp.value = prologueDraftName;
    } else {
      nameWrap.classList.add('hidden');
    }
  }
  document.getElementById('prologue-story').textContent = typeof ch.story === 'function' ? ch.story(prologueDraftWhy) : ch.story;
  const box = document.getElementById('prologue-choices');
  box.innerHTML = ch.choices.map((c, idx) => `
    <button type="button" data-pro-idx="${idx}" class="w-full text-left bg-[#140b06]/52 hover:bg-[#4a1222]/78 border border-amber-200/22 hover:border-amber-300/70 rounded-lg px-3 py-2 transition cursor-pointer group" style="backdrop-filter:blur(4px);">
      <div class="font-semibold text-xs sm:text-[12.5px] text-[#fdf6e7] group-hover:text-amber-200 leading-snug">${c.title}</div>
      <div class="text-[10.5px] text-amber-100/65 mt-0.5 leading-snug">${c.sub}</div>
    </button>
  `).join('');
  box.querySelectorAll('button[data-pro-idx]').forEach(btn => {
    btn.addEventListener('click', () => {
      const c = ch.choices[Number(btn.dataset.proIdx)];
      if (!c) return;
      sfxClick();
      if (ch.showName) {
        const inp = document.getElementById('prologue-name-input');
        if (inp && inp.value.trim()) prologueDraftName = inp.value.trim().slice(0, 32);
      }
      applyDilemmaEffects(state, c.effects || {});
      if (typeof c.custom === 'function') c.custom(state);
      if (!ch.secret) prologueDraftTraits.push({ year: ch.year, label: c.label });
      if (c.why) prologueDraftWhy = c.why;
      if (c.night) prologueDraftNight = c.night;
      if (c.oath) prologueDraftOath = c.oath;
      prologueStepIdx++;
      if (prologueStepIdx >= PROLOGUE_CHAPTERS.length) finishPrologue(false);
      else renderPrologueStep();
    });
  });
}

export function formatDilemmaEffectsBadges(ef) {
  const tags = [];
  const add = (text, good) => tags.push({ text, good });
  if (ef.treasury) add(`Hazine ${ef.treasury > 0 ? '+' : ''}${ef.treasury} M$`, ef.treasury > 0);
  if (ef.inflation) add(`Enflasyon ${ef.inflation > 0 ? '+' : ''}%${ef.inflation.toFixed(1)}`, ef.inflation < 0);
  if (ef.unemployment) add(`İşsizlik ${ef.unemployment > 0 ? '+' : ''}%${ef.unemployment.toFixed(1)}`, ef.unemployment < 0);
  if (ef.gdpGrowth) add(`GSYH ${ef.gdpGrowth > 0 ? '+' : ''}%${ef.gdpGrowth.toFixed(1)}`, ef.gdpGrowth > 0);
  if (ef.energyCost) add(`Enerji Mal. ${ef.energyCost > 0 ? '+' : ''}${ef.energyCost}`, ef.energyCost < 0);
  if (ef.industry) add(`Sanayi ${ef.industry > 0 ? '+' : ''}${ef.industry}`, ef.industry > 0);
  if (ef.tech) add(`Teknoloji ${ef.tech > 0 ? '+' : ''}${ef.tech.toFixed(1)}`, ef.tech > 0);
  if (ef.stability) add(`İstikrar ${ef.stability > 0 ? '+' : ''}${ef.stability}`, ef.stability > 0);
  if (ef.legitimacy) add(`Meşruiyet ${ef.legitimacy > 0 ? '+' : ''}${ef.legitimacy}`, ef.legitimacy > 0);
  if (ef.prestige) add(`İtibar ${ef.prestige > 0 ? '+' : ''}${ef.prestige}`, ef.prestige > 0);
  if (ef.sp) add(`SP ${ef.sp > 0 ? '+' : ''}${ef.sp}`, ef.sp > 0);
  if (ef.military) add(`Ordu ${ef.military > 0 ? '+' : ''}${fmtNum(ef.military)}`, ef.military > 0);
  if (ef.armyOrg) add(`Ordu Org ${ef.armyOrg > 0 ? '+' : ''}%${ef.armyOrg}`, ef.armyOrg > 0);
  if (ef.threat) add(`Tehdit ${ef.threat > 0 ? '+' : ''}${ef.threat}`, ef.threat < 0);
  if (ef.parliament) add(`Meclis İlişkisi ${ef.parliament > 0 ? '+' : ''}${ef.parliament}`, ef.parliament > 0);
  if (ef.voters) {
    Object.entries(ef.voters).forEach(([vid, d]) => {
      const vDef = VOTER_DEFS.find(x => x.id === vid);
      add(`${vDef ? vDef.name : vid} ${d > 0 ? '+' : ''}${d}`, d > 0);
    });
  }
  if (ef.nations) {
    Object.entries(ef.nations).forEach(([nid, d]) => {
      const nDef = NATION_DEFS[nid];
      add(`${nDef ? nDef.name : nid} ${d > 0 ? '+' : ''}${d}`, d > 0);
    });
  }
  if (!tags.length) return `<span class="text-slate-400">Dengeli / düşük riskli seçenek</span>`;
  return tags.map(t => `<span class="inline-block px-1.5 py-0.5 rounded font-mono-num font-bold text-[10px] ${t.good ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'}">${t.text}</span>`).join(' ');
}

export function openPersonalEventModal(ev) {
  if (!ev) return;
  const modal = document.getElementById('modal-personal-event');
  if (!modal) return;
  document.getElementById('pe-icon').textContent = ev.icon || '🏡';
  document.getElementById('pe-badge').textContent = `${ev.badge || 'Özel Hayat'} • ${formatDate(state.meta.year, state.meta.month)}`;
  document.getElementById('pe-title').textContent = ev.title || 'Kişisel Anı';
  document.getElementById('pe-desc').textContent = ev.desc || '';
  const box = document.getElementById('pe-choices');
  box.innerHTML = '';

  (ev.choices || []).forEach((ch) => {
    const ef = ch.effects || {};
    const pills = [];
    if (ef.stress) pills.push(`<span class="px-1.5 py-0.5 rounded ${ef.stress < 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}">Stres ${ef.stress > 0 ? '+' : ''}${ef.stress}</span>`);
    if (ef.health) pills.push(`<span class="px-1.5 py-0.5 rounded ${ef.health > 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}">Sağlık ${ef.health > 0 ? '+' : ''}${ef.health}</span>`);
    if (ef.familyBond) pills.push(`<span class="px-1.5 py-0.5 rounded ${ef.familyBond > 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}">Aile Bağı ${ef.familyBond > 0 ? '+' : ''}${ef.familyBond}</span>`);
    if (ef.savings) pills.push(`<span class="px-1.5 py-0.5 rounded ${ef.savings > 0 ? 'bg-sky-50 text-sky-700' : 'bg-amber-50 text-amber-800'}">Birikim ${ef.savings > 0 ? '+' : ''}${ef.savings} Bin $</span>`);
    if (ch.trait) pills.push(`<span class="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700">✦ ${escapeHtml(ch.trait)}</span>`);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'w-full text-left p-3 rounded-xl border border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/50 transition cursor-pointer space-y-1.5';
    btn.innerHTML = `
      <div class="font-bold text-slate-800 text-[13px]">${escapeHtml(ch.title)}</div>
      ${ch.outcome ? `<div class="text-[11px] text-slate-600 leading-relaxed">${escapeHtml(ch.outcome)}</div>` : ''}
      ${pills.length ? `<div class="flex flex-wrap gap-1 text-[10px] font-mono-num font-bold pt-0.5">${pills.join('')}</div>` : ''}
    `;
    btn.addEventListener('click', () => {
      sfxClick();
      const p = state.personal;
      p.stress = clamp(Math.round(p.stress + (ef.stress || 0)), 0, 100);
      p.health = clamp(Math.round(p.health + (ef.health || 0)), 10, 100);
      p.familyBond = clamp(Math.round(p.familyBond + (ef.familyBond || 0)), 0, 100);
      p.savings = Math.max(0, Number((p.savings + (ef.savings || 0)).toFixed(1)));
      if (ch.trait && !p.traits.includes(ch.trait)) {
        p.traits = [...p.traits.slice(-5), ch.trait];
      }
      p.diary.unshift({
        date: formatDate(state.meta.year, state.meta.month),
        title: ev.title,
        text: ch.diaryNote || ch.outcome || ch.title
      });
      if (p.diary.length > 24) p.diary = p.diary.slice(0, 24);
      state.meta.pendingPersonalEvent = null;
      modal.classList.add('hidden');
      saveState();
      renderAll();
      showToast(`Günlüğe işlendi: ${ev.title}`, 'emerald');
    });
    box.appendChild(btn);
  });

  modal.classList.remove('hidden');
}

export function renderPalaceHUD() {
  renderDossierDesk();
  const p = state.personal;
  const bio = state.meta.bio || {};
  const name = bio.name || 'Kemal Soylu';
  const age = state.meta.year - (p.birthYear || 1932);
  const yearsInOffice = Math.max(1, state.meta.year - 1974 + 1);
  const nameEl = document.getElementById('palace-hud-name');
  const subEl = document.getElementById('palace-hud-sub');
  if (nameEl) nameEl.textContent = name;
  if (subEl) subEl.textContent = `${age} Yaş • ${formatDate(state.meta.year, state.meta.month)} • Görevde ${yearsInOffice}. Yıl`;
}

export function closePalaceObject() {
  document.getElementById('palace-object-overlay')?.classList.add('hidden');
}

// ---- Karakter sayfası ----
export function openCharacterPage() {
  document.getElementById('character-page')?.remove();
  const bio = state.meta.bio || {};
  const name = bio.name || 'Cumhurbaşkanı';
  const hist = state.promises?.history || [];
  const nations = Object.values(state.world.nations || {});
  const traits = [
    { sadik: 'Sadık devlet adamı', nefes: 'Yeni bir nefes', kriz: 'Kriz yöneticisi' }[bio.why],
    hist.filter(p => p.status === 'kept').length >= 2 && 'Sözünün eri',
    hist.filter(p => p.status === 'broken').length >= 2 && 'Sözü tartışılan',
    nations.some(n => n.atWar) && 'Savaş dönemi lideri',
    nations.reduce((a, n) => a + (n.treaties || []).length, 0) >= 2 && 'Masada güçlü',
    state.city?.pressStance === 'free' && 'Basına açık',
    state.city?.pressStance === 'strict' && 'Basını sıkı tutan',
    state.meta.turn - (state.city?.lastSquareVisitTurn ?? -99) <= 3 && 'Meydanlara inen'
  ].filter(Boolean);
  const night = {
    cagirdi: 'O gece hemen yardım çağırdın; son sözünü kimseye söylemedin.',
    duraksadi: 'O gece bir an duraksadın.',
    toparladi: 'O gece yardım çağırmadan önce odayı toparladın.'
  }[bio.night];
  const decisions = Object.values(STORY_ARC_DEFS).flatMap(def => (state.storyArcs?.arcs?.[def.id]?.history || []).map(h => `${def.title}: ${h.choiceTitle}`));
  const list = (title, items, empty) => `<h3 style="margin:14px 0 4px;font-weight:800;color:#881337">${title}</h3>${items.length ? items.map(x => `<div style="padding:3px 0;border-bottom:1px solid #e6d9bf">${x}</div>`).join('') : `<div style="opacity:.7">${empty}</div>`}`;
  const page = document.createElement('div');
  page.id = 'character-page';
  page.style.cssText = 'position:fixed;inset:0;z-index:60;background:rgba(12,8,5,.75);display:flex;align-items:center;justify-content:center;padding:12px';
  page.innerHTML = `<div style="background:#fdf9f0;color:#3f2e1f;border-radius:14px;width:min(640px,100%);max-height:90vh;overflow-y:auto;padding:18px;font-size:12.5px">
    <div style="display:flex;gap:16px;align-items:center">
      <div style="position:relative;width:112px;height:140px;border-radius:10px;background:#2b1d12;color:#e0a846;display:flex;align-items:center;justify-content:center;font-size:48px;font-weight:700;overflow:hidden;flex:none">${name[0]}
        <img alt="" src="https://cdn.jsdelivr.net/gh/Bafu-21/Paladya1974@main/karakter_portre.png" onerror="this.remove()" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover"></div>
      <div style="flex:1"><div style="font-size:20px;font-weight:800">${escapeHtml(name)}</div><div>${state.meta.year - 1932} yaşında • Paladya Cumhurbaşkanı</div>
        <div style="margin-top:8px">${traits.map(t => `<span style="display:inline-block;border:1px solid #881337;border-radius:999px;padding:2px 9px;margin:2px">${t}</span>`).join('')}</div></div>
      <button type="button" data-close style="align-self:flex-start;font-size:18px;cursor:pointer">✕</button>
    </div>
    ${list('Geçmişin', (bio.traits || []).map(t => `<b>${t.year}</b> — ${t.label}`), 'Kayıtlı geçmiş yok.')}
    ${list('Yalnız senin bildiğin', night ? [night] : [], '—')}
    ${list('Verdiğin büyük kararlar', decisions, 'Henüz büyük bir karar vermedin.')}
  </div>`;
  page.addEventListener('click', e => { if (e.target === page || e.target.closest('[data-close]')) page.remove(); });
  document.body.appendChild(page);
}

// ---- Liman, matbaa ve meydan ----
function addLandmarkExtras(kind) {
  const card = document.getElementById('palace-object-card');
  if (!card) return;
  const host = card.querySelector('.overflow-y-auto') || card;
  state.city.cd = state.city.cd || {};
  const ready = (key, months) => state.meta.turn - (state.city.cd[key] ?? -99) >= months;
  const m = state.macro;
  const actions = {};
  const button = (key, label, months, res, cost, apply) => {
    actions[key] = { res, cost, apply };
    return `<button type="button" data-city="${key}" ${ready(key, months) ? '' : 'disabled'} style="display:block;width:100%;margin-top:6px;padding:8px;border:1px solid #881337;border-radius:8px;cursor:pointer;opacity:${ready(key, months) ? 1 : .45}">${label}${ready(key, months) ? '' : ' (henüz hazır değil)'}</button>`;
  };
  let html = '';
  if (kind === 'press') {
    const war = Object.entries(state.world.nations).find(([, n]) => n.atWar);
    const wound = Object.values(state.world.provinces).find(p => p.disaster);
    const news = state.city.pressStance === 'strict'
      ? ['Hükümet Sesi: “Cumhurbaşkanı duruma hâkim”', 'Halkın Postası: “Cumhurbaşkanı duruma hâkim”', 'Liman Gazetesi: (sansür nedeniyle boş sütun)']
      : [`Hükümet Sesi: “${m.stability >= 60 ? 'Ülkede huzur sürüyor' : 'Köşk sükûnet çağrısı yaptı'}”`,
         `Halkın Postası: “${m.inflation >= 10 ? `Pazarda yangın: enflasyon %${m.inflation.toFixed(1)}` : 'Fiyatlar nihayet dizginlendi'}”`,
         `Liman Gazetesi: “${war ? `${NATION_DEFS[war[0]].name} cephesinden haberler` : wound ? wound.disaster.title : 'İç Deniz’de sefer trafiği olağan'}”`];
    html = `<b>Bugünün manşetleri</b>${news.map(n => `<div style="padding:4px 0;border-bottom:1px solid #d9c9a8">${n}</div>`).join('')}`
      + button('presser', 'Basın toplantısı düzenle (1 SP, Meşruiyet artar)', 1, 'politicalCapital', 1, () => { m.legitimacy = Math.min(100, m.legitimacy + (state.city.pressStance === 'free' ? 3 : 2)); });
  } else if (kind === 'square') {
    const low = VOTER_DEFS.map(v => [v, state.voters[v.id]?.happiness ?? 50]).sort((a, b) => a[1] - b[1]).slice(0, 3);
    html = `<b>Meydanda en çok yakınanlar</b>${low.map(([v, h], i) => `<div style="padding:4px 0">${v.name} (memnuniyet %${Math.round(h)})${button('listen' + i, `${v.name} temsilcisini dinle (1 SP)`, 1, 'politicalCapital', 1, () => { state.voters[v.id].happiness = Math.min(100, h + 5); })}</div>`).join('')}`;
  } else if (kind === 'harbor') {
    const names = { trade: 'ticaret', energy: 'enerji', nap: 'saldırmazlık', alliance: 'ittifak' };
    html = `<b>Ticaret ortakları</b>${Object.entries(state.world.nations).map(([id, n]) => `<div style="display:flex;justify-content:space-between;padding:3px 0"><span>${NATION_DEFS[id]?.name || id}</span><span>ilişki ${n.relation} • ${n.atWar ? 'savaş' : (n.treaties || []).map(t => names[t] || t).join(', ') || 'anlaşma yok'}</span></div>`).join('')}`
      + button('customs', 'Gümrük denetimi (1 SP, +15 M$)', 3, 'politicalCapital', 1, () => { m.treasury += 15; })
      + button('fair', 'İhracat fuarı (20 M$, Büyüme +0,3)', 6, 'treasury', 20, () => { m.gdpGrowth = Number((m.gdpGrowth + 0.3).toFixed(1)); });
  }
  if (!html) return;
  host.insertAdjacentHTML('beforeend', `<div style="margin-top:12px;padding:10px;border-top:2px solid #881337">${html}</div>`);
  host.querySelectorAll('[data-city]').forEach(b => b.addEventListener('click', () => {
    const key = b.dataset.city;
    const a = actions[key];
    if (m[a.res] < a.cost) { showToast(a.res === 'treasury' ? 'Hazine yetersiz.' : 'SP yetersiz.', 'rose'); return; }
    m[a.res] -= a.cost;
    a.apply();
    state.city.cd[key] = state.meta.turn;
    saveState();
    renderAll();
    openCityLandmark(kind);
  }));
}

export function openCityLandmark(kind) {
  queueMicrotask(() => addLandmarkExtras(kind));
  const overlay = document.getElementById('palace-object-overlay');
  const card = document.getElementById('palace-object-card');
  if (!overlay || !card) return;
  if (!state.city) state.city = { pressStance: 'guided', lastPortInvestTurn: -99, lastSquareVisitTurn: -99 };
  card.className = 'anim-pop parchment-card rounded-2xl max-w-lg w-full max-h-[84vh] flex flex-col overflow-hidden text-xs';
  let title = '', sub = '', bodyHtml = '';

  if (kind === 'harbor') {
    title = 'Palas Ticaret Limanı';
    sub = 'İç Deniz Rıhtımı • Enerji & Dış Ticaret Akışı';
    const activeTrades = Object.entries(state.world.nations || {}).filter(([, n]) => n && (n.treaties || []).includes('trade')).map(([id]) => NATION_DEFS[id]?.name).filter(Boolean);
    const activeEnergy = Object.entries(state.world.nations || {}).filter(([, n]) => n && (n.treaties || []).includes('energy')).map(([id]) => NATION_DEFS[id]?.name).filter(Boolean);
    const embargoes = Object.entries(state.world.nations || {}).filter(([, n]) => n && (n.sanctioned || n.sanctionedPlayer)).map(([id]) => NATION_DEFS[id]?.name).filter(Boolean);
    const portCd = Math.max(0, (state.city.lastPortInvestTurn || -99) + 6 - state.meta.turn);
    bodyHtml = `
      <div class="space-y-3">
        <div class="grid grid-cols-3 gap-2 text-center">
          <div class="bg-white/80 border border-[#dfd2bc] rounded-xl p-2"><div class="text-[10px] font-bold uppercase text-amber-900/70">Enerji Mal.</div><div class="text-base font-mono-num font-bold text-[#2c2117]">${Math.round(state.macro.energyCost)}</div></div>
          <div class="bg-white/80 border border-[#dfd2bc] rounded-xl p-2"><div class="text-[10px] font-bold uppercase text-amber-900/70">Sanayi</div><div class="text-base font-mono-num font-bold text-[#2c2117]">${Math.round(state.macro.industry)}</div></div>
          <div class="bg-white/80 border border-[#dfd2bc] rounded-xl p-2"><div class="text-[10px] font-bold uppercase text-amber-900/70">Ticaret Hattı</div><div class="text-base font-mono-num font-bold text-emerald-800">${activeTrades.length}</div></div>
        </div>
        <div class="bg-white/75 border border-[#dfd2bc] rounded-xl p-3 space-y-1 text-[11px]">
          <div><strong>Aktif Ticaret:</strong> ${activeTrades.length ? activeTrades.join(', ') : 'Yok (Haritadan anlaşma imzala)'}</div>
          <div><strong>Enerji İthalatı:</strong> ${activeEnergy.length ? activeEnergy.join(', ') : 'Spot piyasa (yüksek maliyet)'}</div>
          <div><strong>Ambargo / Gerilim:</strong> ${embargoes.length ? embargoes.join(', ') : 'Liman trafiği açık'}</div>
        </div>
        <button id="btn-city-port-invest" type="button" ${(portCd > 0 || state.macro.treasury < 40) ? 'disabled' : ''} class="w-full py-2.5 px-3 rounded-xl font-bold text-xs transition ${(portCd > 0 || state.macro.treasury < 40) ? 'bg-stone-200 text-stone-500 cursor-not-allowed' : 'bg-[#2c2117] hover:bg-[#3f3021] text-amber-100 cursor-pointer'}">
          ${portCd > 0 ? `Rıhtım Modernizasyonu Sürüyor (${portCd} ay)` : '⚓ Liman Vinç & Depo Yatırımı (40 M$ • Sanayi +2, Enerji Mal. -3)'}
        </button>
      </div>`;
  } else if (kind === 'square') {
    title = 'Cumhuriyet Meydanı';
    sub = 'Başkentin Kalbi • Sokağın Nabzı & Halkla Buluşma';
    const sortedV = VOTER_DEFS.map(v => ({ name: v.name, id: v.id, h: Math.round(state.voters[v.id]?.happiness ?? 50) })).sort((a, b) => a.h - b.h);
    const angriest = sortedV.slice(0, 3);
    const happiest = sortedV.slice(-3).reverse();
    const sqCd = Math.max(0, (state.city.lastSquareVisitTurn || -99) + 3 - state.meta.turn);
    bodyHtml = `
      <div class="space-y-3">
        <div class="grid grid-cols-2 gap-2">
          <div class="bg-rose-50/80 border border-rose-200 rounded-xl p-2.5 space-y-1">
            <div class="text-[10px] font-extrabold uppercase text-rose-800">En Tepkili Kesimler</div>
            ${angriest.map(v => `<div class="flex justify-between text-[11px]"><span>${v.name}</span><strong class="font-mono-num text-rose-700">%${v.h}</strong></div>`).join('')}
          </div>
          <div class="bg-emerald-50/80 border border-emerald-200 rounded-xl p-2.5 space-y-1">
            <div class="text-[10px] font-extrabold uppercase text-emerald-800">En Memnun Kesimler</div>
            ${happiest.map(v => `<div class="flex justify-between text-[11px]"><span>${v.name}</span><strong class="font-mono-num text-emerald-700">%${v.h}</strong></div>`).join('')}
          </div>
        </div>
        <button id="btn-city-square-visit" type="button" ${(sqCd > 0 || state.macro.politicalCapital < 1) ? 'disabled' : ''} class="w-full py-2.5 px-3 rounded-xl font-bold text-xs transition ${(sqCd > 0 || state.macro.politicalCapital < 1) ? 'bg-stone-200 text-stone-500 cursor-not-allowed' : 'bg-rose-900 hover:bg-rose-800 text-amber-50 cursor-pointer'}">
          ${sqCd > 0 ? `Halkla Buluşma (${sqCd} ay bekle)` : '🏛 Meydanda Halkla Buluş (1 SP • En tepkili 3 kesime +4, Meşruiyet +2, Stres +5)'}
        </button>
      </div>`;
  } else if (kind === 'press') {
    title = 'Paladya Basın & Matbaa';
    sub = 'Medya Rejimi • Meşruiyet & İstikrar Dengesi';
    const cur = state.city.pressStance || 'guided';
    const modes = [
      { id: 'free', name: 'Serbest Basın', desc: 'Aylık +0.6 Meşruiyet ve Liberal destek; krizlerde muhalif manşetler özgürce basılır.' },
      { id: 'guided', name: 'Devlet Yönlendirmesi (Dengeli)', desc: '1974 Cumhuriyet standardı; meşruiyet ve istikrar üzerinde ek yan etki yaratmaz.' },
      { id: 'strict', name: 'Sıkı Basın Denetimi', desc: 'Aylık +0.7 İstikrar sağlar; ancak her ay -0.7 Meşruiyet ve Liberal tepki doğurur.' }
    ];
    bodyHtml = `
      <div class="space-y-2">
        ${modes.map(m => `
          <button type="button" data-press-mode="${m.id}" class="press-mode-btn w-full text-left p-3 rounded-xl border transition cursor-pointer ${cur === m.id ? 'bg-[#2c2117] text-amber-50 border-[#2c2117]' : 'bg-white/80 hover:bg-amber-50 text-[#2c2117] border-[#d6c29f]'}">
            <div class="flex justify-between items-center font-bold text-[12px]"><span>${m.name}</span>${cur === m.id ? '<span class="text-[10px] text-amber-300">AKTİF</span>' : ''}</div>
            <div class="text-[10.5px] mt-0.5 ${cur === m.id ? 'text-amber-100/85' : 'text-[#6b563f]'}">${m.desc}</div>
          </button>
        `).join('')}
      </div>`;
  }

  card.innerHTML = `
    <div class="px-4 py-3 border-b border-[#dfd2bc] bg-[#efe5d0]/70 flex items-center justify-between">
      <div>
        <div class="text-[10px] font-bold uppercase tracking-wider text-amber-900/75">${sub}</div>
        <h3 class="font-display text-base font-bold text-[#2c2117]">${title}</h3>
      </div>
      <button id="btn-close-palace-obj" type="button" class="text-[#6b563f] hover:text-[#2c2117] p-1 cursor-pointer"><i data-lucide="x" class="w-4 h-4"></i></button>
    </div>
    <div class="p-4 overflow-y-auto text-[#3e2f20]">${bodyHtml}</div>
  `;
  overlay.classList.remove('hidden');
  if (typeof lucide !== 'undefined') lucide.createIcons({ nodes: [card] });
  document.getElementById('btn-close-palace-obj')?.addEventListener('click', () => { sfxClick(); closePalaceObject(); });

  document.getElementById('btn-city-port-invest')?.addEventListener('click', () => {
    if (state.macro.treasury < 40) return;
    sfxClick();
    state.macro.treasury = Number((state.macro.treasury - 40).toFixed(1));
    state.macro.industry = clamp(Number((state.macro.industry + 2).toFixed(1)), 10, 100);
    state.macro.energyCost = clamp(Number((state.macro.energyCost - 3).toFixed(1)), 15, 98);
    state.macro.gdpGrowth = clamp(Number((state.macro.gdpGrowth + 0.3).toFixed(1)), -10, 12);
    state.city.lastPortInvestTurn = state.meta.turn;
    pushEvent(formatDate(state.meta.year, state.meta.month), 'Palas Limanı modernizasyon yatırımı tamamlandı (Sanayi +2, Enerji Maliyeti -3).');
    saveState(); renderAll(); openCityLandmark('harbor');
    showToast('Liman lojistik yatırımı başlatıldı!', 'emerald');
  });
  document.getElementById('btn-city-square-visit')?.addEventListener('click', () => {
    if (state.macro.politicalCapital < 1) return;
    sfxClick();
    state.macro.politicalCapital -= 1;
    state.macro.legitimacy = clamp(state.macro.legitimacy + 2, 5, 100);
    if (state.personal) state.personal.stress = clamp(Math.round(state.personal.stress + 5), 0, 100);
    const angriest = VOTER_DEFS.map(v => ({ id: v.id, h: state.voters[v.id]?.happiness ?? 50 })).sort((a, b) => a.h - b.h).slice(0, 3);
    angriest.forEach(v => { if (state.voters[v.id]) state.voters[v.id].happiness = clamp(state.voters[v.id].happiness + 4, 5, 98); });
    state.city.lastSquareVisitTurn = state.meta.turn;
    saveState(); renderAll(); openCityLandmark('square');
    showToast('Cumhuriyet Meydanı ziyareti halkın moralini yükseltti!', 'emerald');
  });
  card.querySelectorAll('.press-mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      sfxClick();
      state.city.pressStance = btn.dataset.pressMode;
      saveState(); renderAll(); openCityLandmark('press');
      showToast('Basın ve yayın politikası güncellendi.', 'amber');
    });
  });
}

export function openPalaceObject(kind) {
  const overlay = document.getElementById('palace-object-overlay');
  const card = document.getElementById('palace-object-card');
  if (!overlay || !card) return;
  const p = state.personal;
  const bio = state.meta.bio || {};
  const name = bio.name || 'Kemal Soylu';
  const age = state.meta.year - (p.birthYear || 1932);
  const childAge = Math.max(1, state.meta.year - (p.childBirthYear || 1962));
  const atWar = Object.values(state.world.nations || {}).some(n => n && n.atWar);
  const activeCrises = Object.values(state.crises || {}).filter(c => c && c.severity >= 25).length;

  card.className = 'anim-pop parchment-card rounded-2xl max-w-lg w-full max-h-[82vh] flex flex-col overflow-hidden text-xs';
  let title = '', sub = '', bodyHtml = '';

  if (kind === 'diary') {
    card.className = 'anim-pop parchment-card rounded-2xl max-w-2xl w-full max-h-[86vh] flex flex-col overflow-hidden text-xs';
    if (!ui.diaryTab) ui.diaryTab = 'chronicle';
    if (!ui.diaryFilter) ui.diaryFilter = 'personal';
    if (!Array.isArray(p.customGoals)) p.customGoals = [];
    title = 'Başkanın Deri Defteri';
    sub = `1932 – ${state.meta.year} • ${(p.diary || []).length} Anı • ${p.customGoals.filter(g => !g.done).length} Açık Not`;

    const tabBar = `
      <div class="flex items-center gap-1.5 bg-[#eadbc0]/75 p-1 rounded-xl border border-[#d6c29f]">
        <button data-diary-tab="chronicle" type="button" class="diary-tab-btn flex-1 py-1.5 px-2.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${ui.diaryTab === 'chronicle' ? 'bg-[#3b2919] text-amber-50 shadow-xs' : 'text-[#5b442d] hover:bg-amber-900/10'}">📖 Anılar & Kronik</button>
        <button data-diary-tab="goals" type="button" class="diary-tab-btn flex-1 py-1.5 px-2.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${ui.diaryTab === 'goals' ? 'bg-[#3b2919] text-amber-50 shadow-xs' : 'text-[#5b442d] hover:bg-amber-900/10'}">🎯 Hedefler & Ajanda</button>
        <button data-diary-tab="scorecard" type="button" class="diary-tab-btn flex-1 py-1.5 px-2.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${ui.diaryTab === 'scorecard' ? 'bg-[#3b2919] text-amber-50 shadow-xs' : 'text-[#5b442d] hover:bg-amber-900/10'}">📊 Dönem Karnesi</button>
      </div>`;

    let tabContent = '';
    if (ui.diaryTab === 'chronicle') {
      const stateChronicle = [
        ...(state.history?.recentEvents || []).map(ev => ({ date: ev.date || formatDate(state.meta.year, state.meta.month), title: 'Devlet Gündemi', text: typeof ev === 'string' ? ev : (ev.text || '') })),
        ...(state.parliament?.legislativeLog || []).slice(0, 8).map(l => ({ date: 'Meclis Kaydı', title: 'Yasama Kararı', text: l }))
      ].filter(x => x.text).slice(0, 20);
      const list = ui.diaryFilter === 'personal' ? (p.diary || []) : stateChronicle;
      tabContent = `
        ${bio.summary ? `<div class="bg-amber-900/5 border border-amber-900/15 rounded-xl p-2.5 text-[11.5px] text-[#463423] leading-relaxed italic">"${escapeHtml(bio.summary)}"</div>` : ''}
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <div class="inline-flex rounded-lg border border-[#d6c29f] overflow-hidden bg-white/60">
            <button data-diary-filter="personal" type="button" class="diary-filter-btn px-2.5 py-1 text-[11px] font-bold cursor-pointer ${ui.diaryFilter === 'personal' ? 'bg-amber-800 text-amber-50' : 'text-[#5b442d] hover:bg-amber-900/10'}">Kişisel Anılar (${(p.diary || []).length})</button>
            <button data-diary-filter="state" type="button" class="diary-filter-btn px-2.5 py-1 text-[11px] font-bold cursor-pointer ${ui.diaryFilter === 'state' ? 'bg-amber-800 text-amber-50' : 'text-[#5b442d] hover:bg-amber-900/10'}">Devlet Kronolojisi (${stateChronicle.length})</button>
          </div>
        </div>
        ${ui.diaryFilter === 'personal' ? `
          <div class="flex gap-1.5">
            <input id="diary-new-note-input" type="text" maxlength="220" placeholder="Deftere tarihli bir başkanlık notu veya hatırlatma yaz..." class="flex-1 bg-white/85 border border-[#d4c09d] rounded-lg px-2.5 py-1.5 text-[11.5px] text-[#2c2117] focus:outline-none focus:border-amber-700" />
            <button id="btn-diary-add-note" type="button" class="px-3 py-1.5 rounded-lg bg-[#6b3e2e] hover:bg-[#563022] text-amber-50 font-bold text-[11px] shrink-0 cursor-pointer">Deftere Yaz</button>
          </div>
        ` : ''}
        <div class="space-y-2.5 max-h-[42vh] overflow-y-auto pr-1">
          ${list.length ? list.map((entry, idx) => `
            <div class="border-l-2 ${entry.userNote ? 'border-emerald-700/70 bg-emerald-950/[0.03]' : 'border-amber-700/60'} pl-3 pr-2 py-1 rounded-r-lg">
              <div class="flex items-center justify-between gap-2">
                <span class="font-bold text-[#2c2117] text-[12px]">${escapeHtml(entry.title)}${entry.userNote ? ' <span class="text-[9.5px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 ml-1">Kişisel Not</span>' : ''}</span>
                <div class="flex items-center gap-1.5 shrink-0">
                  <span class="text-[10px] font-mono-num text-amber-900/65">${escapeHtml(entry.date)}</span>
                  ${entry.userNote && ui.diaryFilter === 'personal' ? `<button data-del-diary="${idx}" type="button" class="btn-del-diary text-[11px] text-rose-700 hover:text-rose-900 px-1 cursor-pointer" title="Notu sil">×</button>` : ''}
                </div>
              </div>
              <p class="text-[11.5px] text-[#4f3d2b] leading-relaxed mt-0.5">${escapeHtml(entry.text)}</p>
            </div>
          `).join('') : '<div class="text-center text-[#7a644b] py-6">Henüz kayıt bulunmuyor.</div>'}
        </div>`;
    } else if (ui.diaryTab === 'goals') {
      tabContent = `
        <div class="space-y-2 pt-2 border-t border-[#dfd2bc]">
          <div class="text-[10.5px] font-bold uppercase tracking-wider text-amber-900/75">Kişisel Strateji & Hatırlatma Listesi</div>
          <div class="flex gap-1.5">
            <input id="diary-new-goal-input" type="text" maxlength="140" placeholder="Örn: Ostovya ile enerji hattı imzala, okul bütçesini artır..." class="flex-1 bg-white/85 border border-[#d4c09d] rounded-lg px-2.5 py-1.5 text-[11.5px] text-[#2c2117] focus:outline-none focus:border-amber-700" />
            <button id="btn-diary-add-goal" type="button" class="px-3 py-1.5 rounded-lg bg-[#2f4f6f] hover:bg-[#233d57] text-amber-50 font-bold text-[11px] shrink-0 cursor-pointer">Hedef Ekle</button>
          </div>
          <div class="space-y-1.5 max-h-[24vh] overflow-y-auto pr-1">
            ${p.customGoals.length ? p.customGoals.map(g => `
              <div class="flex items-center justify-between gap-2 bg-white/75 border border-[#dfd2bc] rounded-lg px-2.5 py-1.5">
                <button data-toggle-goal="${g.id}" type="button" class="btn-toggle-goal flex items-center gap-2 text-left flex-1 cursor-pointer">
                  <span class="text-sm">${g.done ? '☑️' : '⬜'}</span>
                  <span class="text-[11.5px] ${g.done ? 'line-through text-[#8a755c]' : 'text-[#2c2117] font-medium'}">${escapeHtml(g.text)}</span>
                </button>
                <button data-del-goal="${g.id}" type="button" class="btn-del-goal text-rose-700 hover:text-rose-900 text-xs font-bold px-1.5 cursor-pointer" title="Sil">×</button>
              </div>
            `).join('') : '<div class="text-[11px] text-[#7a644b] italic py-2">Henüz özel bir strateji hedefi eklemedin.</div>'}
          </div>
        </div>`;
    } else {
      const curApp = getOverallApproval();
      const rows = [
        { label: 'GSYH Büyümesi', start: 1.1, cur: state.macro.gdpGrowth, fmt: v => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`, better: 'high' },
        { label: 'Enflasyon', start: 14.8, cur: state.macro.inflation, fmt: v => `%${v.toFixed(1)}`, better: 'low' },
        { label: 'İşsizlik', start: 11.6, cur: state.macro.unemployment, fmt: v => `%${v.toFixed(1)}`, better: 'low' },
        { label: 'Hazine', start: 680, cur: state.macro.treasury, fmt: v => `${Math.round(v)} M$`, better: 'high' },
        { label: 'Halk Desteği', start: 46, cur: curApp, fmt: v => `%${Math.round(v)}`, better: 'high' },
        { label: 'İstikrar', start: 66, cur: state.macro.stability, fmt: v => `%${Math.round(v)}`, better: 'high' },
        { label: 'Meşruiyet', start: 56, cur: state.macro.legitimacy, fmt: v => `%${Math.round(v)}`, better: 'high' }
      ];
      const epiloguePreview = typeof buildPersonalEpilogueText === 'function' ? buildPersonalEpilogueText() : '';
      tabContent = `
        <div class="bg-white/80 border border-[#dfd2bc] rounded-xl overflow-hidden">
          <div class="grid grid-cols-4 px-3 py-1.5 bg-[#eadbc0]/70 text-[10px] font-bold uppercase tracking-wider text-amber-950/75">
            <span>Gösterge</span><span class="text-right">Ocak 1974</span><span class="text-right">Şu An</span><span class="text-right">Fark</span>
          </div>
          <div class="divide-y divide-[#ece0ca]">
            ${rows.map(r => {
              const diff = r.cur - r.start;
              const good = r.better === 'high' ? diff > 0.05 : diff < -0.05;
              const bad = r.better === 'high' ? diff < -0.05 : diff > 0.05;
              const diffStr = Math.abs(diff) < 0.05 ? '0' : `${diff > 0 ? '+' : ''}${Math.abs(diff) >= 10 ? Math.round(diff) : diff.toFixed(1)}`;
              return `<div class="grid grid-cols-4 px-3 py-1.5 text-[11.5px] items-center">
                <span class="font-semibold text-[#2c2117]">${r.label}</span>
                <span class="text-right font-mono-num text-[#78634a]">${r.fmt(r.start)}</span>
                <span class="text-right font-mono-num font-bold text-[#2c2117]">${r.fmt(r.cur)}</span>
                <span class="text-right font-mono-num font-bold ${good ? 'text-emerald-700' : bad ? 'text-rose-700' : 'text-[#78634a]'}">${diffStr}</span>
              </div>`;
            }).join('')}
          </div>
        </div>
        ${epiloguePreview ? `<div class="bg-amber-900/5 border border-amber-900/15 rounded-xl p-3 text-[11.5px] text-[#463423] leading-relaxed"><div class="text-[10px] font-bold uppercase tracking-wider text-amber-900/75 mb-1">Tarihçilerin Ön Değerlendirmesi</div>${escapeHtml(epiloguePreview)}</div>` : ''}`;
    }

    bodyHtml = `${tabBar}<div class="space-y-3">${tabContent}</div>`;
  } else if (kind === 'family') {
    const spouseMood = atWar
      ? 'Savaş haberleri yüzünden geceleri gözüne uyku girmiyor; eve sağ salim dönmeni bekliyor.'
      : (p.familyBond >= 70 ? 'Zor günlere rağmen evin huzurundan ve ilginden çok mutlu.' : (p.familyBond < 45 ? 'Devlet işlerine gömülüp aileyi ihmal etmenden dolayı biraz kırgın.' : 'Yoğun tempona alışmaya çalışıyor; akşamları biraz daha sohbet etmek istiyor.'));
    const childMood = childAge < 18
      ? (p.familyBond >= 65 ? 'Okulda arkadaşlarına seninle gurur duyduğunu anlatıyor.' : 'Akşam yemeklerinde seni masada daha sık görmek istiyor.')
      : (childAge < 23 ? 'Üniversite yıllarında; siyaset ve ülkenin geleceği hakkında seninle uzun sohbetler etmek istiyor.' : 'Kendi hayatını kuruyor; tecrübene ve öğütlerine değer veriyor.');
    const friendMood = atWar
      ? '1968 Kaldor günlerini hatırlatıp cephedeki askerlere moral mektubu yazmanı önerdi.'
      : (activeCrises >= 2 ? 'Eski dostun olarak kriz günlerinde sağlığına dikkat etmen için haber yolladı.' : '1968 sınır günlerinden kalan eski dostluk sıcaklığını koruyor; arada bir kahveye uğramak istiyor.');
    const interactedThisTurn = (p.lastFamilyInteractTurn === state.meta.turn);

    const portraitSvg = (type) => {
      if (type === 'spouse') return `<svg viewBox="0 0 80 80" class="w-full h-full"><rect width="80" height="80" fill="#e7dac3"/><circle cx="40" cy="40" r="36" fill="#d9c6a5" opacity="0.5"/><path d="M22,76 C22,57 30,52 40,52 C50,52 58,57 58,76 Z" fill="#6b3e2e"/><path d="M26,34 C25,18 33,14 40,14 C48,14 55,19 54,36 C54,43 52,47 50,48 L30,48 C28,47 26,42 26,34 Z" fill="#3e2723"/><ellipse cx="40" cy="34" rx="10.5" ry="12" fill="#e9cdb0"/><circle cx="36" cy="33" r="1.2" fill="#2c1e16"/><circle cx="44" cy="33" r="1.2" fill="#2c1e16"/><path d="M36.5,39 Q40,42 43.5,39" fill="none" stroke="#8d5543" stroke-width="1.3" stroke-linecap="round"/><circle cx="40" cy="54" r="2.2" fill="#f3e6cf"/></svg>`;
      if (type === 'child') return `<svg viewBox="0 0 80 80" class="w-full h-full"><rect width="80" height="80" fill="#e4dac8"/><circle cx="40" cy="40" r="36" fill="#cfd6c4" opacity="0.45"/><path d="M24,76 C24,59 31,54 40,54 C49,54 56,59 56,76 Z" fill="#2f4f6f"/><path d="M29,31 C29,19 34,16 40,16 C47,16 51,20 51,31 Z" fill="#4a3121"/><ellipse cx="40" cy="35" rx="9.5" ry="11" fill="#edd3b8"/><circle cx="36.5" cy="34" r="1.2" fill="#2c1e16"/><circle cx="43.5" cy="34" r="1.2" fill="#2c1e16"/><path d="M36.5,39.5 Q40,42.5 43.5,39.5" fill="none" stroke="#7c4a3a" stroke-width="1.3" stroke-linecap="round"/></svg>`;
      return `<svg viewBox="0 0 80 80" class="w-full h-full"><rect width="80" height="80" fill="#e2d7c2"/><circle cx="40" cy="40" r="36" fill="#c7bba4" opacity="0.5"/><path d="M19,76 C20,56 29,51 40,51 C51,51 60,56 61,76 Z" fill="#46513a"/><rect x="27" y="53" width="8" height="3" rx="1" fill="#c99b3b"/><rect x="45" y="53" width="8" height="3" rx="1" fill="#c99b3b"/><path d="M29,29 C29,18 35,16 40,16 C46,16 51,19 51,29 Z" fill="#3a332c"/><ellipse cx="40" cy="34" rx="10.5" ry="12" fill="#e2c2a2"/><circle cx="36" cy="33" r="1.2" fill="#2c1e16"/><circle cx="44" cy="33" r="1.2" fill="#2c1e16"/><path d="M35,38.5 Q40,36.8 45,38.5" fill="none" stroke="#3a332c" stroke-width="2" stroke-linecap="round"/></svg>`;
    };

    card.className = 'anim-pop album-cover rounded-2xl max-w-2xl w-full max-h-[86vh] flex flex-col overflow-hidden text-xs p-2 sm:p-2.5';
    card.innerHTML = `
      <div class="album-page rounded-xl flex flex-col overflow-hidden border border-[#ccb893]">
        <div class="px-4 py-3 border-b border-[#d9c7a7] flex items-center justify-between gap-2 bg-[#efe2c6]/80">
          <div>
            <div class="text-[10px] font-bold uppercase tracking-widest text-amber-900/75">1974 Aile Albümü • Aile Bağı %${Math.round(p.familyBond)}</div>
            <h4 class="font-display text-base tracking-wide font-bold text-[#2c2117]">${escapeHtml(name)} • Yakın Çevre & Hatıralar</h4>
          </div>
          <button id="btn-close-palace-obj" type="button" class="p-1.5 rounded-lg hover:bg-amber-900/10 text-[#4a3219] cursor-pointer"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <div class="p-4 sm:p-5 overflow-y-auto space-y-4">
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-4 items-stretch">
            <div class="album-polaroid rounded-md p-2 pb-3 flex flex-col" style="transform:rotate(-1.6deg);">
              <div class="aspect-square rounded-sm overflow-hidden border border-[#d6c7ad] mb-2 relative">
                ${portraitSvg('spouse')}
                <span class="absolute bottom-1 right-1 bg-[#2c2117]/80 text-amber-100 text-[9px] font-bold px-1.5 py-0.5 rounded">Eşi</span>
              </div>
              <div class="font-display text-sm font-bold text-[#2c2117] tracking-wide">${escapeHtml(p.spouseName)}</div>
              <p class="text-[11px] text-[#5a4532] leading-snug mt-1 italic flex-1">"${spouseMood}"</p>
            </div>
            <div class="album-polaroid rounded-md p-2 pb-3 flex flex-col" style="transform:rotate(1.2deg);">
              <div class="aspect-square rounded-sm overflow-hidden border border-[#d6c7ad] mb-2 relative">
                ${portraitSvg('child')}
                <span class="absolute bottom-1 right-1 bg-[#2c2117]/80 text-amber-100 text-[9px] font-bold px-1.5 py-0.5 rounded">${childAge} Yaş</span>
              </div>
              <div class="font-display text-sm font-bold text-[#2c2117] tracking-wide">${escapeHtml(p.childName)}</div>
              <p class="text-[11px] text-[#5a4532] leading-snug mt-1 italic flex-1">"${childMood}"</p>
            </div>
            <div class="album-polaroid rounded-md p-2 pb-3 flex flex-col" style="transform:rotate(-1deg);">
              <div class="aspect-square rounded-sm overflow-hidden border border-[#d6c7ad] mb-2 relative">
                ${portraitSvg('friend')}
                <span class="absolute bottom-1 right-1 bg-[#2c2117]/80 text-amber-100 text-[9px] font-bold px-1.5 py-0.5 rounded">1968 Dostu</span>
              </div>
              <div class="font-display text-sm font-bold text-[#2c2117] tracking-wide">${escapeHtml(p.friendName)}</div>
              <p class="text-[11px] text-[#5a4532] leading-snug mt-1 italic flex-1">"${friendMood}"</p>
            </div>
          </div>

          <div class="pt-3 border-t border-[#d8c7a8] flex flex-wrap items-center justify-between gap-2">
            <span class="text-[11px] font-bold text-[#5a4532]">${interactedThisTurn ? '✦ Bu ay yakınlarınla vakit geçirdin.' : 'Bu ay bir yakınını ara veya vakit ayır (ülkeyi etkilemez):'}</span>
            <div class="flex flex-wrap gap-1.5">
              <button data-fam-act="spouse" type="button" ${interactedThisTurn ? 'disabled' : ''} class="fam-act-btn px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition ${interactedThisTurn ? 'bg-stone-200 text-stone-400 cursor-not-allowed' : 'bg-[#6b3e2e] hover:bg-[#563022] text-amber-50 cursor-pointer shadow-xs'}">☕ ${escapeHtml(p.spouseName)}'le Kahve</button>
              <button data-fam-act="child" type="button" ${interactedThisTurn ? 'disabled' : ''} class="fam-act-btn px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition ${interactedThisTurn ? 'bg-stone-200 text-stone-400 cursor-not-allowed' : 'bg-[#2f4f6f] hover:bg-[#233d57] text-amber-50 cursor-pointer shadow-xs'}">📖 ${escapeHtml(p.childName)}'le Sohbet</button>
              <button data-fam-act="friend" type="button" ${interactedThisTurn ? 'disabled' : ''} class="fam-act-btn px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition ${interactedThisTurn ? 'bg-stone-200 text-stone-400 cursor-not-allowed' : 'bg-[#46513a] hover:bg-[#353e2b] text-amber-50 cursor-pointer shadow-xs'}">✉️ ${escapeHtml(p.friendName)}'a Mektup</button>
            </div>
          </div>
        </div>
      </div>`;
    overlay.classList.remove('hidden');
    if (window.lucide) window.lucide.createIcons();
    document.getElementById('btn-close-palace-obj')?.addEventListener('click', () => { sfxClick(); closePalaceObject(); });
    card.querySelectorAll('.fam-act-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        sfxClick();
        const act = btn.dataset.famAct;
        p.lastFamilyInteractTurn = state.meta.turn;
        if (act === 'spouse') {
          p.familyBond = clamp(Math.round(p.familyBond + 4), 0, 100);
          p.stress = clamp(Math.round(p.stress - 3), 0, 100);
          p.diary.unshift({ date: formatDate(state.meta.year, state.meta.month), title: `${p.spouseName} ile Balkon Kahvesi`, text: `Akşamüstü ${p.spouseName} ile balkonda kahve içip devlet işlerini bir saatliğine unuttuk.` });
        } else if (act === 'child') {
          p.familyBond = clamp(Math.round(p.familyBond + 5), 0, 100);
          p.stress = clamp(Math.round(p.stress - 2), 0, 100);
          p.diary.unshift({ date: formatDate(state.meta.year, state.meta.month), title: `${p.childName} ile Uzun Sohbet`, text: `${p.childName} ile oturup hayallerini ve gününü dinledim.` });
        } else {
          p.stress = clamp(Math.round(p.stress - 4), 0, 100);
          p.diary.unshift({ date: formatDate(state.meta.year, state.meta.month), title: `${p.friendName}'a Mektup`, text: `1968 günlerinden eski dostum ${p.friendName}'a hal hatır soran samimi bir mektup yolladım.` });
        }
        if (p.diary.length > 24) p.diary = p.diary.slice(0, 24);
        saveState();
        openPalaceObject('family');
      });
    });
    return;
  } else if (kind === 'chair') {
    title = 'Dinlenme Köşesi & Ruh Hali';
    sub = `${name} • ${age} Yaş • Kişisel Denge & Özel Hesap`;
    const allTraits = [...new Set([...(p.traits || []), ...(bio.traits || []).slice(0, 4)].map(t => typeof t === 'string' ? t : (t?.label || t?.title || '')).filter(Boolean))];
    const restedThisTurn = (p.lastRestTurn === state.meta.turn);
    const charityCd = Math.max(0, (p.lastCharityTurn || -99) + 3 - state.meta.turn);
    const vacationCd = Math.max(0, (p.lastVacationTurn || -99) + 4 - state.meta.turn);
    const fundCd = Math.max(0, (p.lastFundTurn || -99) + 4 - state.meta.turn);
    const burnoutAlert = p.stress >= 80
      ? `<div class="bg-rose-50 border border-rose-300 rounded-xl px-3 py-2 text-[11px] text-rose-900 font-semibold">⚠ Tükenmişlik Uyarısı: Stres %80 üzerinde olduğu için aylık SP kazanımın -1 azaldı. Dinlen veya aile tatili planla.</div>`
      : (p.health < 40 ? `<div class="bg-amber-50 border border-amber-300 rounded-xl px-3 py-2 text-[11px] text-amber-900 font-semibold">⚠ Sağlık Uyarısı: Yorgunluk siyasi karar hızını düşürüyor.</div>` : '');
    bodyHtml = `
      <div class="space-y-3">
        ${burnoutAlert}
        <div class="grid grid-cols-3 gap-2 text-center">
          <div class="bg-white/75 border border-[#dfd2bc] rounded-xl p-2.5">
            <div class="text-[10px] font-bold uppercase text-amber-900/70">Stres</div>
            <div class="text-lg font-mono-num font-bold ${p.stress >= 70 ? 'text-rose-700' : 'text-[#2c2117]'}">%${Math.round(p.stress)}</div>
            <div class="text-[10px] text-[#6b563f]">${p.stress >= 80 ? 'Tükenmiş (-1 SP)' : (p.stress >= 65 ? 'Yorgun' : (p.stress >= 45 ? 'Dengeli' : 'Huzurlu'))}</div>
          </div>
          <div class="bg-white/75 border border-[#dfd2bc] rounded-xl p-2.5">
            <div class="text-[10px] font-bold uppercase text-amber-900/70">Sağlık</div>
            <div class="text-lg font-mono-num font-bold ${p.health < 50 ? 'text-rose-700' : 'text-emerald-800'}">%${Math.round(p.health)}</div>
            <div class="text-[10px] text-[#6b563f]">${p.health >= 70 ? 'Zinde' : 'Dinlenmeli'}</div>
          </div>
          <div class="bg-white/75 border border-[#dfd2bc] rounded-xl p-2.5">
            <div class="text-[10px] font-bold uppercase text-amber-900/70">Birikim</div>
            <div class="text-lg font-mono-num font-bold text-[#2c2117]">${Math.round(p.savings)}B$</div>
            <div class="text-[10px] text-[#6b563f]">Özel Hesap</div>
          </div>
        </div>
        ${allTraits.length ? `<div class="flex flex-wrap gap-1.5">${allTraits.map(tr => `<span class="px-2.5 py-0.5 rounded-full bg-amber-900/10 border border-amber-900/20 text-[#4a3219] text-[11px] font-bold">✦ ${escapeHtml(tr)}</span>`).join('')}</div>` : ''}
        <button id="btn-palace-tea-rest" type="button" ${restedThisTurn ? 'disabled' : ''} class="w-full py-2.5 px-3 rounded-xl font-bold text-xs transition ${restedThisTurn ? 'bg-stone-200 text-stone-500 cursor-not-allowed' : 'bg-amber-800 hover:bg-amber-700 text-amber-50 shadow cursor-pointer'}">
          ${restedThisTurn ? '☕ Bu ay çayını içip dinlendin' : '☕ Bir Bardak Çay İç & Kısa Mola Ver (Stres -4, Sağlık +1)'}
        </button>
        <div class="pt-1 border-t border-[#dfd2bc] space-y-1.5">
          <div class="text-[10px] font-extrabold uppercase tracking-wider text-amber-900/70">Özel Hesap & Kişisel İnisiyatifler</div>
          <button id="btn-personal-charity" type="button" ${(charityCd > 0 || p.savings < 5) ? 'disabled' : ''} class="w-full text-left px-3 py-2 rounded-xl border text-[11px] transition flex justify-between items-center ${(charityCd > 0 || p.savings < 5) ? 'bg-stone-100 border-stone-200 text-stone-400 cursor-not-allowed' : 'bg-white/80 hover:bg-amber-50 border-[#d6c29f] text-[#2c2117] cursor-pointer'}">
            <span><strong>Hayır Kurumlarına Bağış</strong><span class="block text-[10px] text-[#6b563f]">+3 Meşruiyet, Yoksul/Dindar sempatisi, Stres -3</span></span>
            <span class="font-mono-num font-bold shrink-0 ml-2">${charityCd > 0 ? `${charityCd} ay` : '5B$'}</span>
          </button>
          <button id="btn-personal-vacation" type="button" ${(vacationCd > 0 || p.savings < 8) ? 'disabled' : ''} class="w-full text-left px-3 py-2 rounded-xl border text-[11px] transition flex justify-between items-center ${(vacationCd > 0 || p.savings < 8) ? 'bg-stone-100 border-stone-200 text-stone-400 cursor-not-allowed' : 'bg-white/80 hover:bg-amber-50 border-[#d6c29f] text-[#2c2117] cursor-pointer'}">
            <span><strong>Ailece Kıyı Tatili</strong><span class="block text-[10px] text-[#6b563f]">Stres -16, Sağlık +8, Aile Bağı +8</span></span>
            <span class="font-mono-num font-bold shrink-0 ml-2">${vacationCd > 0 ? `${vacationCd} ay` : '8B$'}</span>
          </button>
          <button id="btn-personal-partyfund" type="button" ${(fundCd > 0 || p.savings < 10) ? 'disabled' : ''} class="w-full text-left px-3 py-2 rounded-xl border text-[11px] transition flex justify-between items-center ${(fundCd > 0 || p.savings < 10) ? 'bg-stone-100 border-stone-200 text-stone-400 cursor-not-allowed' : 'bg-white/80 hover:bg-amber-50 border-[#d6c29f] text-[#2c2117] cursor-pointer'}">
            <span><strong>KRP Teşkilat & Seçim Fonu</strong><span class="block text-[10px] text-[#6b563f]">Parti Disiplini +%8, +2 SP</span></span>
            <span class="font-mono-num font-bold shrink-0 ml-2">${fundCd > 0 ? `${fundCd} ay` : '10B$'}</span>
          </button>
        </div>
      </div>`;
  } else if (kind === 'radio') {
    card.className = 'anim-pop parchment-card rounded-2xl max-w-2xl w-full max-h-[86vh] flex flex-col overflow-hidden text-xs';
    if (!ui.radioBand) ui.radioBand = 'state';
    if (!ui.radioSpeechTopic) ui.radioSpeechTopic = 'ekonomi';
    title = '1974 Köşk Radyosu';
    sub = `Palas Devlet Radyosu • ${formatDate(state.meta.year, state.meta.month)}`;

    const bands = [
      { id: 'state', freq: 'FM 94.2', label: 'Devlet Bülteni' },
      { id: 'econ', freq: 'AM 720', label: 'Piyasa & Ekonomi' },
      { id: 'world', freq: 'SW 11.8', label: 'Dış Basın' },
      { id: 'street', freq: 'FM 98.0', label: 'Halkın Sesi' }
    ];

    let bandHtml = '';
    if (ui.radioBand === 'state') {
      const recent = (state.history?.recentEvents || []).slice(0, 4);
      const crisisList = Object.entries(state.crises || {}).filter(([, c]) => c && c.severity >= 20).map(([cid, c]) => {
        const def = (typeof CRISIS_DEFS !== 'undefined' ? CRISIS_DEFS : []).find(x => x.id === cid);
        return `${def?.name || cid} (%${Math.round(c.severity)})`;
      });
      bandHtml = `
        <div class="text-[10px] uppercase tracking-widest text-amber-400 mb-2">FM 94.2 • Palas Devlet Radyosu Ana Haberler</div>
        <div class="space-y-2">
          ${recent.length ? recent.map(ev => `
            <div class="border-l-2 border-amber-500/60 pl-2.5">
              <div class="text-[9.5px] font-mono-num text-amber-300/75">${escapeHtml(ev.date || formatDate(state.meta.year, state.meta.month))}</div>
              <p class="text-[12px] text-amber-50 leading-snug">"${escapeHtml(typeof ev === 'string' ? ev : (ev.text || ''))}"</p>
            </div>
          `).join('') : '<p class="text-[12px] text-amber-100/80">"Palas limanında sakin bir akşamüstü yaşanıyor."</p>'}
        </div>
        <div class="mt-3 pt-2.5 border-t border-amber-500/20 flex flex-wrap gap-2 text-[10.5px] text-amber-200/90">
          <span>🏛️ Meclis Gündemi: <strong>${(state.parliament?.pendingBills || []).length} tasarı</strong></span>
          <span>•</span>
          <span>⚠️ Kriz Hattı: <strong>${crisisList.length ? escapeHtml(crisisList.join(', ')) : 'Aktif büyük kriz yok'}</strong></span>
        </div>`;
    } else if (ui.radioBand === 'econ') {
      const netBal = Math.round(state.macro.income - state.macro.expense);
      const trendNote = state.macro.inflation > 12 && state.macro.gdpGrowth < 1.5
        ? 'Piyasalarda stagflasyon ve hayat pahalılığı baskısı sürüyor.'
        : (state.macro.gdpGrowth >= 2.0 && state.macro.inflation <= 11
          ? 'Sanayi üretimi ve büyüme verileri piyasalara güven veriyor.'
          : 'Ekonomide dengelenme süreci yakından takip ediliyor.');
      bandHtml = `
        <div class="text-[10px] uppercase tracking-widest text-amber-400 mb-2">AM 720 • Piyasa, Borsa & Hazine Bülteni</div>
        <div class="grid grid-cols-3 gap-2 text-center mb-2.5">
          <div class="bg-amber-950/60 border border-amber-500/25 rounded-lg p-2"><div class="text-[9.5px] text-amber-300/75">GSYH</div><div class="font-mono-num font-bold text-sm text-amber-50">${state.macro.gdpGrowth >= 0 ? '+' : ''}${state.macro.gdpGrowth.toFixed(1)}%</div></div>
          <div class="bg-amber-950/60 border border-amber-500/25 rounded-lg p-2"><div class="text-[9.5px] text-amber-300/75">Enflasyon</div><div class="font-mono-num font-bold text-sm text-amber-50">%${state.macro.inflation.toFixed(1)}</div></div>
          <div class="bg-amber-950/60 border border-amber-500/25 rounded-lg p-2"><div class="text-[9.5px] text-amber-300/75">İşsizlik</div><div class="font-mono-num font-bold text-sm text-amber-50">%${state.macro.unemployment.toFixed(1)}</div></div>
          <div class="bg-amber-950/60 border border-amber-500/25 rounded-lg p-2"><div class="text-[9.5px] text-amber-300/75">Aylık Denge</div><div class="font-mono-num font-bold text-sm ${netBal >= 0 ? 'text-emerald-300' : 'text-rose-300'}">${netBal >= 0 ? '+' : ''}${netBal} M$</div></div>
          <div class="bg-amber-950/60 border border-amber-500/25 rounded-lg p-2"><div class="text-[9.5px] text-amber-300/75">Hazine</div><div class="font-mono-num font-bold text-sm text-amber-50">${Math.round(state.macro.treasury)} M$</div></div>
          <div class="bg-amber-950/60 border border-amber-500/25 rounded-lg p-2"><div class="text-[9.5px] text-amber-300/75">Enerji Mal.</div><div class="font-mono-num font-bold text-sm text-amber-50">${Math.round(state.macro.energyCost)}</div></div>
        </div>
        <p class="text-[11.5px] text-amber-100/90 italic">"${trendNote}"</p>`;
    } else if (ui.radioBand === 'world') {
      const neighbors = Object.values(NATION_DEFS).filter(n => n.id !== 'player').map(n => {
        const st = state.world.nations[n.id] || {};
        const net = state.espionage?.networks?.[n.id] || 0;
        const tags = [];
        if (st.atWar) tags.push('⚔️ SAVAŞ');
        if (st.sanctioned) tags.push('🚫 Ambargo');
        if ((st.treaties || []).length) tags.push(`📜 ${st.treaties.length} Anlaşma`);
        if (net >= 35) tags.push(`🕵️ Ağ %${net}`);
        return { name: n.name, rel: Math.round(st.relation || 0), tags };
      });
      bandHtml = `
        <div class="text-[10px] uppercase tracking-widest text-amber-400 mb-2">SW 11.8 MHz • Kısa Dalga Dış Basın & Sınır İstihbaratı</div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          ${neighbors.map(n => `
            <div class="bg-amber-950/55 border border-amber-500/20 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
              <div class="min-w-0">
                <div class="font-bold text-amber-50 text-[11.5px]">${escapeHtml(n.name)}</div>
                <div class="text-[10px] text-amber-300/80 truncate">${n.tags.length ? n.tags.join(' • ') : 'Sınır hattı olağan'}</div>
              </div>
              <span class="font-mono-num font-bold text-[11px] px-1.5 py-0.5 rounded shrink-0 ${n.rel >= 20 ? 'bg-emerald-900/70 text-emerald-200' : n.rel <= -20 ? 'bg-rose-900/70 text-rose-200' : 'bg-amber-900/70 text-amber-200'}">${n.rel > 0 ? '+' : ''}${n.rel}</span>
            </div>
          `).join('')}
        </div>`;
    } else {
      const ranked = VOTER_DEFS.map(v => ({ name: v.name, val: Math.round(state.voters[v.id]?.happiness ?? 50) })).sort((a, b) => b.val - a.val);
      const topHappy = ranked.slice(0, 3);
      const topAngry = ranked.slice(-3).reverse();
      bandHtml = `
        <div class="text-[10px] uppercase tracking-widest text-amber-400 mb-2">FM 98.0 • Sokak Röportajları & Seçmen Nabzı (Genel: %${getOverallApproval()})</div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div class="bg-emerald-950/45 border border-emerald-500/30 rounded-lg p-2.5 space-y-1">
            <div class="text-[10px] font-bold uppercase text-emerald-300">En Memnun Kesimler</div>
            ${topHappy.map(v => `<div class="flex justify-between text-[11.5px] text-amber-50"><span>${escapeHtml(v.name)}</span><strong class="font-mono-num text-emerald-300">%${v.val}</strong></div>`).join('')}
          </div>
          <div class="bg-rose-950/45 border border-rose-500/30 rounded-lg p-2.5 space-y-1">
            <div class="text-[10px] font-bold uppercase text-rose-300">En Tepkili Kesimler</div>
            ${topAngry.map(v => `<div class="flex justify-between text-[11.5px] text-amber-50"><span>${escapeHtml(v.name)}</span><strong class="font-mono-num text-rose-300">%${v.val}</strong></div>`).join('')}
          </div>
        </div>`;
    }

    const speechCooldown = Math.max(0, 3 - (state.meta.turn - (p.lastRadioSpeechTurn ?? -99)));
    const lastSpeech = p.lastRadioSpeechResult || null;

    bodyHtml = `
      <div class="space-y-3">
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          ${bands.map(b => `
            <button data-radio-band="${b.id}" type="button" class="radio-band-btn px-2 py-1.5 rounded-xl border text-left transition cursor-pointer ${ui.radioBand === b.id ? 'bg-[#2c2117] text-amber-100 border-amber-500/60 shadow-sm' : 'bg-white/75 text-[#463423] border-[#d8c7a8] hover:bg-amber-900/10'}">
              <div class="text-[9.5px] font-mono-num font-bold ${ui.radioBand === b.id ? 'text-amber-400' : 'text-amber-900/65'}">${b.freq}</div>
              <div class="text-[11px] font-bold truncate">${b.label}</div>
            </button>
          `).join('')}
        </div>

        <div class="bg-[#241a12] text-amber-100 rounded-xl p-3.5 border border-amber-500/35 font-serif shadow-inner">
          ${bandHtml}
        </div>

        <div class="bg-white/80 border border-[#dfd2bc] rounded-xl p-3 space-y-2.5">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <div class="text-[10px] font-bold uppercase tracking-wider text-amber-900/75">🎙️ Canlı Mikrofon • Ulusa Sesleniş</div>
              <div class="text-[11px] text-[#5b442d]">3 ayda bir radyodan halka seslenerek güven tazele (2 SP).</div>
            </div>
            <span class="text-[10.5px] font-mono-num font-bold px-2 py-0.5 rounded-full ${speechCooldown > 0 ? 'bg-stone-200 text-stone-600' : 'bg-amber-100 text-amber-900'}">
              ${speechCooldown > 0 ? `${speechCooldown} ay bekleme` : 'Yayına Hazır'}
            </span>
          </div>
          <div class="grid grid-cols-3 gap-1.5">
            ${[
              { id: 'ekonomi', label: 'Ekonomi & Güven' },
              { id: 'istikrar', label: 'Birlik & İstikrar' },
              { id: 'refah', label: 'Sosyal Dayanışma' }
            ].map(t => `
              <button data-speech-topic="${t.id}" type="button" class="radio-topic-btn py-1.5 px-2 rounded-lg text-[11px] font-bold border transition cursor-pointer ${ui.radioSpeechTopic === t.id ? 'bg-[#6b3e2e] text-amber-50 border-[#6b3e2e]' : 'bg-white text-[#4f3d2b] border-[#d8c7a8] hover:bg-amber-900/5'}">${t.label}</button>
            `).join('')}
          </div>
          <div class="flex gap-1.5">
            <input id="radio-speech-note" type="text" maxlength="120" placeholder="İsteğe bağlı vurgu (örn: Petrol zammına karşı destek paketi yolda)..." class="flex-1 bg-white border border-[#d4c09d] rounded-lg px-2.5 py-1.5 text-[11.5px] text-[#2c2117] focus:outline-none focus:border-amber-700" />
            <button id="btn-radio-broadcast" type="button" ${speechCooldown > 0 ? 'disabled' : ''} class="px-3 py-1.5 rounded-lg font-bold text-[11px] shrink-0 transition ${speechCooldown > 0 ? 'bg-stone-200 text-stone-400 cursor-not-allowed' : 'bg-amber-800 hover:bg-amber-700 text-amber-50 cursor-pointer shadow-xs'}">🎙️ Yayına Geç (2 SP)</button>
          </div>
          ${lastSpeech ? `
            <div class="bg-amber-900/5 border border-amber-900/15 rounded-lg p-2.5 text-[11.5px] text-[#3f2e1e] space-y-1">
              <div class="text-[10px] font-bold text-amber-900/75">Son Yayın (${escapeHtml(lastSpeech.date)})</div>
              <p class="italic leading-snug">"${escapeHtml(lastSpeech.speech)}"</p>
              <div class="text-[11px] text-emerald-800 font-semibold">${escapeHtml(lastSpeech.reaction)}</div>
            </div>
          ` : ''}
        </div>
      </div>`;
  }

  card.innerHTML = `
    <div class="px-4 py-3 border-b border-[#dfd2bc] bg-[#f3e9d6] flex items-center justify-between gap-2">
      <div>
        <div class="text-[10px] font-bold uppercase tracking-widest text-amber-900/75">${sub}</div>
        <h4 class="font-display text-base tracking-wide font-bold text-[#2c2117]">${title}</h4>
      </div>
      <button id="btn-close-palace-obj" type="button" class="p-1.5 rounded-lg hover:bg-amber-900/10 text-[#4a3219] cursor-pointer"><i data-lucide="x" class="w-4 h-4"></i></button>
    </div>
    <div class="p-4 space-y-3 overflow-y-auto">${bodyHtml}</div>
  `;
  overlay.classList.remove('hidden');
  if (window.lucide) window.lucide.createIcons();

  document.getElementById('btn-close-palace-obj')?.addEventListener('click', () => { sfxClick(); closePalaceObject(); });
  document.getElementById('btn-palace-tea-rest')?.addEventListener('click', () => {
    sfxClick();
    p.stress = clamp(Math.round(p.stress - 4), 0, 100);
    p.health = clamp(Math.round(p.health + 1), 10, 100);
    p.lastRestTurn = state.meta.turn;
    saveState();
    openPalaceObject('chair');
    showToast('Bir bardak sıcak çay zihnini rahatlattı.', 'emerald');
  });
  document.getElementById('btn-personal-charity')?.addEventListener('click', () => {
    if (p.savings < 5) return;
    sfxClick();
    p.savings = Number((p.savings - 5).toFixed(1));
    p.stress = clamp(Math.round(p.stress - 3), 0, 100);
    p.lastCharityTurn = state.meta.turn;
    state.macro.legitimacy = clamp(Math.round(state.macro.legitimacy + 3), 5, 100);
    if (state.voters.poor) state.voters.poor.happiness = clamp(state.voters.poor.happiness + 3, 5, 98);
    if (state.voters.religious) state.voters.religious.happiness = clamp(state.voters.religious.happiness + 2, 5, 98);
    p.diary.unshift({ date: formatDate(state.meta.year, state.meta.month), title: 'Hayır Kurumlarına Kişisel Bağış', text: 'Özel hesabımdan Palas aşevleri ve öğrenci burslarına 5B$ bağışladım.' });
    saveState(); renderAll(); openPalaceObject('chair');
    showToast('Bağış kamuoyunda takdirle karşılandı (+3 Meşruiyet).', 'emerald');
  });
  document.getElementById('btn-personal-vacation')?.addEventListener('click', () => {
    if (p.savings < 8) return;
    sfxClick();
    p.savings = Number((p.savings - 8).toFixed(1));
    p.stress = clamp(Math.round(p.stress - 16), 5, 100);
    p.health = clamp(Math.round(p.health + 8), 10, 100);
    p.familyBond = clamp(Math.round(p.familyBond + 8), 0, 100);
    p.lastVacationTurn = state.meta.turn;
    p.diary.unshift({ date: formatDate(state.meta.year, state.meta.month), title: 'Ailece Kıyı Tatili', text: `${p.spouseName} ve ${p.childName} ile İç Deniz kıyısında birkaç gün nefes aldık.` });
    saveState(); renderAll(); openPalaceObject('chair');
    showToast('Kısa kıyı tatili yorgunluğunu aldı (Stres -16, Sağlık +8).', 'emerald');
  });
  document.getElementById('btn-personal-partyfund')?.addEventListener('click', () => {
    if (p.savings < 10) return;
    sfxClick();
    p.savings = Number((p.savings - 10).toFixed(1));
    p.lastFundTurn = state.meta.turn;
    state.parliament.discipline = clamp((state.parliament.discipline ?? 78) + 8, 25, 100);
    state.macro.politicalCapital = clamp(state.macro.politicalCapital + 2, 0, 30);
    saveState(); renderAll(); openPalaceObject('chair');
    showToast('KRP teşkilatı güçlendi (Parti Disiplini +%8, +2 SP).', 'emerald');
  });

  // Diary interactive handlers
  card.querySelectorAll('.diary-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      sfxClick();
      ui.diaryTab = btn.dataset.diaryTab;
      openPalaceObject('diary');
    });
  });
  card.querySelectorAll('.diary-filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      sfxClick();
      ui.diaryFilter = btn.dataset.diaryFilter;
      openPalaceObject('diary');
    });
  });
  document.getElementById('btn-diary-add-note')?.addEventListener('click', () => {
    const inp = document.getElementById('diary-new-note-input');
    const txt = (inp?.value || '').trim();
    if (!txt) { showToast('Önce deftere bir not yaz.', 'amber'); return; }
    sfxClick();
    p.diary.unshift({ date: formatDate(state.meta.year, state.meta.month), title: 'Başkanlık Notu', text: txt, userNote: true });
    if (p.diary.length > 36) p.diary = p.diary.slice(0, 36);
    saveState();
    openPalaceObject('diary');
  });
  card.querySelectorAll('.btn-del-diary').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.delDiary);
      if (!Number.isNaN(idx) && p.diary[idx]?.userNote) {
        sfxClick();
        p.diary.splice(idx, 1);
        saveState();
        openPalaceObject('diary');
      }
    });
  });
  document.getElementById('btn-diary-add-goal')?.addEventListener('click', () => {
    const inp = document.getElementById('diary-new-goal-input');
    const txt = (inp?.value || '').trim();
    if (!txt) { showToast('Önce bir hedef yaz.', 'amber'); return; }
    sfxClick();
    if (!Array.isArray(p.customGoals)) p.customGoals = [];
    p.customGoals.unshift({ id: 'g_' + Date.now(), text: txt, done: false });
    saveState();
    openPalaceObject('diary');
  });
  card.querySelectorAll('.btn-toggle-goal').forEach(btn => {
    btn.addEventListener('click', () => {
      const g = (p.customGoals || []).find(x => x.id === btn.dataset.toggleGoal);
      if (g) { sfxClick(); g.done = !g.done; saveState(); openPalaceObject('diary'); }
    });
  });
  card.querySelectorAll('.btn-del-goal').forEach(btn => {
    btn.addEventListener('click', () => {
      sfxClick();
      p.customGoals = (p.customGoals || []).filter(x => x.id !== btn.dataset.delGoal);
      saveState();
      openPalaceObject('diary');
    });
  });

  // Radio interactive handlers
  card.querySelectorAll('.radio-band-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      sfxClick();
      ui.radioBand = btn.dataset.radioBand;
      openPalaceObject('radio');
    });
  });
  card.querySelectorAll('.radio-topic-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      sfxClick();
      ui.radioSpeechTopic = btn.dataset.speechTopic;
      openPalaceObject('radio');
    });
  });
  document.getElementById('btn-radio-broadcast')?.addEventListener('click', async () => {
    const cooldown = Math.max(0, 3 - (state.meta.turn - (p.lastRadioSpeechTurn ?? -99)));
    if (cooldown > 0) return;
    if (state.macro.politicalCapital < 2) { showToast('Ulusa Sesleniş yayını için 2 SP gerekli.', 'rose'); return; }
    const btn = document.getElementById('btn-radio-broadcast');
    const note = (document.getElementById('radio-speech-note')?.value || '').trim();
    const topicMap = {
      ekonomi: 'Ekonomik güven, enflasyonla mücadele ve üretim seferberliği',
      istikrar: 'Milli birlik, devlet otoritesi ve toplumsal istikrar',
      refah: 'Sosyal dayanışma, dar gelirli desteği ve kamu hizmetleri'
    };
    const topicText = topicMap[ui.radioSpeechTopic] || topicMap.ekonomi;
    if (btn) { btn.disabled = true; btn.textContent = '📡 Yayına Bağlanıyor...'; }
    try {
      sfxClick();
      const prompt = `Sen 1974 Paladya Cumhuriyeti Devlet Radyosu yayın editörüsün.
Cumhurbaşkanı: ${getPresidentBioSummary()}
Tarih: ${formatDate(state.meta.year, state.meta.month)} | Destek: %${getOverallApproval()} | İstikrar: %${Math.round(state.macro.stability)} | Enflasyon: %${state.macro.inflation.toFixed(1)} | GSYH: %${state.macro.gdpGrowth.toFixed(1)}
Konuşma Teması: ${topicText}
${note ? `Başkanın Özel Vurgusu: ${note}` : ''}

Sadece geçerli JSON döndür:
{
"speech": "1974 dönem dilinde, Cumhurbaşkanının radyodan halka seslendiği 2 cümlelik etkileyici konuşma özeti",
"reaction": "Halkın ve basının bu yayına verdiği 1 cümlelik somut tepki",
"approvalDelta": 1 ile 3 arası tam sayı,
"stabilityDelta": 0 ile 3 arası tam sayı,
"legitimacyDelta": 0 ile 3 arası tam sayı
}`;
      const res = await requestLiveAI({
        prompt,
        jsonMode: true,
        ladder: [
          { model: 'gemini-helium', thinking: 'LOW', wait: 22000 },
          { model: 'gemini-4-hydrogen', thinking: 'LOW', wait: 22000 },
          { model: 'gemini-3.5-flash-lite', thinking: 'LOW', wait: 20000 }
        ],
        validate: raw => {
          const j = parseJsonResponse(raw);
          return (j && j.speech && j.reaction) ? j : null;
        }
      });
      if (!res.ok || !res.parsed) {
        showToast('Radyo yayını bağlantısı kurulamadı, tekrar dene.', 'rose');
        openPalaceObject('radio');
        return;
      }
      const out = res.parsed;
      const appD = clamp(Math.round(Number(out.approvalDelta || 2)), 1, 3);
      const stabD = clamp(Math.round(Number(out.stabilityDelta || 1)), 0, 3);
      const legD = clamp(Math.round(Number(out.legitimacyDelta || 1)), 0, 3);
      state.macro.politicalCapital = Math.max(0, state.macro.politicalCapital - 2);
      state.macro.stability = clamp(Math.round(state.macro.stability + stabD), 0, 100);
      state.macro.legitimacy = clamp(Math.round(state.macro.legitimacy + legD), 0, 100);
      VOTER_DEFS.forEach(v => {
        if (state.voters[v.id]) {
          state.voters[v.id].happiness = clamp(Number((state.voters[v.id].happiness + appD).toFixed(1)), 5, 100);
        }
      });
      const curDate = formatDate(state.meta.year, state.meta.month);
      p.lastRadioSpeechTurn = state.meta.turn;
      p.lastRadioSpeechResult = { date: curDate, speech: String(out.speech).slice(0, 320), reaction: `${String(out.reaction).slice(0, 220)} (Destek +${appD}, İstikrar +${stabD}, Meşruiyet +${legD})` };
      pushEvent(curDate, `Devlet Radyosu Ulusa Sesleniş: "${String(out.speech).slice(0, 150)}"`);
      p.diary.unshift({ date: curDate, title: 'Radyodan Ulusa Sesleniş', text: String(out.speech).slice(0, 260) });
      if (p.diary.length > 36) p.diary = p.diary.slice(0, 36);
      saveState();
      renderAll();
      showToast(`Ulusa Sesleniş yayınlandı (Destek +${appD}, İstikrar +${stabD})`, 'emerald');
      openPalaceObject('radio');
    } catch (err) {
      console.warn('Radio broadcast error:', err);
      showToast('Yayın sırasında hata oluştu.', 'rose');
      openPalaceObject('radio');
    }
  });
}

export function enterPalaceScreen(origin = '23% 58%') {
  closePalaceObject();
  transitionToScreen('palace', 'zoom-in', origin);
}

export function openDilemmaModal(dilemmaObj) {
  if (!dilemmaObj || typeof dilemmaObj !== 'object' || !Array.isArray(dilemmaObj.choices)) {
    state.meta.pendingDilemma = null;
    return;
  }
  document.getElementById('dilemma-icon').textContent = dilemmaObj.icon || '⚠️';
  document.getElementById('dilemma-badge').textContent = dilemmaObj.badge || 'Acil Karar';
  document.getElementById('dilemma-date').textContent = formatDate(state.meta.year, state.meta.month);
  document.getElementById('dilemma-title').textContent = dilemmaObj.title || 'Siyasi İkilem';
  document.getElementById('dilemma-desc').textContent = dilemmaObj.desc || '';
  const box = document.getElementById('dilemma-choices');
  const isStory = !!(dilemmaObj.storyArcId && STORY_ARC_DEFS[dilemmaObj.storyArcId]);
  const badgeEl = document.getElementById('dilemma-badge');
  if (badgeEl) {
    badgeEl.className = isStory
      ? 'text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-900 text-amber-100'
      : 'text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-rose-100 text-rose-700';
  }
  box.innerHTML = dilemmaObj.choices.map((ch, idx) => `
    <button data-dilemma-idx="${idx}" class="w-full text-left bg-slate-50 hover:bg-sky-50 border ${isStory ? 'border-amber-200 hover:border-amber-500' : 'border-slate-200 hover:border-sky-400'} rounded-xl p-3 transition cursor-pointer group">
      <div class="flex items-center justify-between gap-2">
        <div class="font-extrabold text-xs sm:text-[13px] text-slate-900 group-hover:text-sky-800">${idx + 1}. ${escStoryHtml(ch.title)}</div>
        ${!isStory && ch.stanceLabel ? `<span class="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-900 shrink-0">${escStoryHtml(ch.stanceLabel)}</span>` : ''}
      </div>
      <div class="flex flex-wrap gap-1 mt-1.5">${isStory || dilemmaObj.final ? '' : formatDilemmaEffectsBadges(ch.effects || {})}</div>
    </button>
  `).join('');
  box.querySelectorAll('button[data-dilemma-idx]').forEach(btn => {
    btn.addEventListener('click', () => {
      const ch = dilemmaObj.choices[Number(btn.dataset.dilemmaIdx)];
      if (!ch) return;
      sfxClick();
      if (dilemmaObj.final) {
        document.getElementById('modal-dilemma').classList.add('hidden');
        resolveFinale(!!ch.tell);
        saveState();
        renderAll();
        renderGameOverModal();
        return;
      }
      applyDilemmaEffects(state, ch.effects || {});
      if (isStory) applyStoryDilemmaResolution(dilemmaObj, ch);
      const curDate = formatDate(state.meta.year, state.meta.month);
      const outcomeText = ch.outcome || `${ch.title} yürürlüğe alındı.`;
      pushEvent(curDate, `${dilemmaObj.title}: ${outcomeText}`);
      state.meta.pendingDilemma = null;
      state.meta.inactionMonths = 0;
      document.getElementById('modal-dilemma').classList.add('hidden');
      setTimeout(openNextEvent, 0);
      saveState();
      renderAll();
      showToast(outcomeText, isStory ? 'amber' : 'sky');
    });
  });
  document.getElementById('modal-dilemma').classList.remove('hidden');
}

// Sırada bekleyen karar ya da kişisel olayı açar
export function openNextEvent() {
  if (state.meta.gameOver) return;
  if (state.meta.pendingDilemma) openDilemmaModal(state.meta.pendingDilemma);
  else if (state.meta.pendingPersonalEvent) {
    if (ui.activeScreen === 'palace') openPersonalEventModal(state.meta.pendingPersonalEvent);
    else showToast('Köşk’te sizi bekleyen bir mesele var.', 'amber');
  }
}

export function openReportModal(title, htmlBody) {
  document.getElementById('report-title').textContent = title;
  document.getElementById('report-body').innerHTML = htmlBody;
  document.getElementById('modal-report').classList.remove('hidden');
}

/* =========================================================================
   5. SIMULATION ENGINE (MONTHLY TICK, GRADUAL EFFECTS, LIVING WORLD ECOSYSTEM)
   ========================================================================= */
export function updateBgReportPill(mode, text) {
  const pill = document.getElementById('btn-ai-bg-report');
  const dot = document.getElementById('ai-bg-dot');
  const lbl = document.getElementById('ai-bg-text');
  if (!pill || !dot || !lbl) return;
  if (mode === 'hidden') { pill.classList.add('hidden'); return; }
  pill.classList.remove('hidden');
  lbl.textContent = text;
  if (mode === 'loading') {
    pill.className = 'fixed bottom-4 left-4 z-40 flex items-center gap-2 bg-white/95 border border-amber-300 text-amber-800 shadow-lg rounded-full px-3.5 py-2 text-xs font-bold transition cursor-default';
    dot.className = 'w-2 h-2 rounded-full bg-amber-400 animate-pulse';
  } else {
    pill.className = 'fixed bottom-4 left-4 z-40 flex items-center gap-2 bg-sky-600 hover:bg-sky-500 border border-sky-700 text-white shadow-xl rounded-full px-3.5 py-2 text-xs font-bold transition cursor-pointer';
    dot.className = 'w-2 h-2 rounded-full bg-emerald-300';
  }
}

export let animTick = 0;
export const nodeAnim = {};
export const polCam = { x: 0, y: 0, tx: 0, ty: 0, zoom: 0.72, tzoom: 0.72, minZoom: 0.62, maxZoom: 1.90, fittedOnce: false, dragging: false, moved: false, pointerId: null, lastX: 0, lastY: 0 };

export let _lastPaperRectKey = '';
export function syncLedgerPaperWrap() {
  const desk = document.getElementById('screen-policy-desk');
  const wrap = document.getElementById('ledger-spread-wrap');
  if (!desk || !wrap) return;
  const W = desk.clientWidth, H = desk.clientHeight;
  if (!W || !H) return;
  // Exact open-page paper rectangle of the 1344x756 (16:9) leather-bound ledger photograph under object-cover
  const imgAspect = 1344 / 756;
  const viewAspect = W / H;
  let drawW, drawH, offX, offY;
  if (viewAspect > imgAspect) {
    drawW = W; drawH = W / imgAspect; offX = 0; offY = (H - drawH) * 0.5;
  } else {
    drawH = H; drawW = H * imgAspect; offX = (W - drawW) * 0.5; offY = 0;
  }
  const left   = Math.max(6, Math.round(offX + drawW * 0.158));
  const right  = Math.min(W - 6, Math.round(offX + drawW * 0.835));
  const top    = Math.max(6, Math.round(offY + drawH * 0.088));
  const bottom = Math.min(H - 6, Math.round(offY + drawH * 0.912));
  const rw = Math.max(240, right - left);
  const rh = Math.max(180, bottom - top);
  const key = `${left}|${top}|${rw}|${rh}`;
  if (key !== _lastPaperRectKey) {
    _lastPaperRectKey = key;
    wrap.style.left = left + 'px';
    wrap.style.top = top + 'px';
    wrap.style.width = rw + 'px';
    wrap.style.height = rh + 'px';
    wrap.style.right = 'auto';
    wrap.style.bottom = 'auto';
  }
}

export function smoothNode(id, targetAlpha, targetScale) {
  if (!nodeAnim[id]) nodeAnim[id] = { a: targetAlpha, s: targetScale };
  nodeAnim[id].a += (targetAlpha - nodeAnim[id].a) * 0.18;
  nodeAnim[id].s += (targetScale - nodeAnim[id].s) * 0.18;
  return nodeAnim[id];
}

export function closeCenterModal() {
  ui.modalMode = null;
  ui.selectedPolicyId = null;
  ui.selectedFactorId = null;
  ui.selectedVoterId = null;
  ui.hoveredPolicyId = null;
  ui.hoveredFactorId = null;
  ui.hoveredVoterId = null;
  document.getElementById('center-modal-backdrop').classList.add('hidden');
}

// Compute dynamic non-overlapping world positions for all currently ACTIVE policies & 12 factors
export let _layoutCacheKey = '';
export let _layoutCacheVal = null;

export function getPolicyWebLayout(w, h) {
  const activeIds = POLICY_DEFS.filter(p => state.policies[p.id]?.active).map(p => p.id).join(',');
  const activeCrisisIds = CRISIS_DEFS.filter(c => (state.crises?.[c.id]?.severity || 0) >= c.showAt).map(c => c.id).join(',');
  const cacheKey = `${Math.round(w)}|${Math.round(h)}|${activeIds}|${activeCrisisIds}`;
  if (_layoutCacheKey === cacheKey && _layoutCacheVal) return _layoutCacheVal;

  const cx = w * 0.5, cy = h * 0.5;
  const rx = Math.max(290, w * 0.39);
  const ry = Math.max(215, h * 0.375);

  // Weighted sector arcs so crowded sectors (Law & Order, Economy) breathe while sparse sectors tighten gracefully
  const secCounts = SECTORS.map(sec => POLICY_DEFS.filter(p => p.cat === sec.id && state.policies[p.id]?.active).length);
  const secWeights = secCounts.map(cnt => 2.5 + cnt * 0.88);
  const totalWeight = secWeights.reduce((a, b) => a + b, 0) || 1;
  const sectorArcs = [];
  let curAng = -Math.PI / 2;
  SECTORS.forEach((sec, idx) => {
    const span = (secWeights[idx] / totalWeight) * Math.PI * 2;
    sectorArcs.push({ id: sec.id, name: sec.name, a0: curAng, a1: curAng + span, aMid: curAng + span * 0.5, span });
    curAng += span;
  });

  // Center voter box exclusion rectangle (keeps all bubbles cleanly clear of the 21-group box)
  const boxHalfW = (w < 640 ? 168 : 202);
  const boxHalfH = (w < 640 ? 136 : 148);
  const pushOutsideCenterBox = (node, extraPad = 24) => {
    const limX = boxHalfW + extraPad;
    const limY = boxHalfH + extraPad;
    const dx = node.x - cx, dy = node.y - cy;
    if (Math.abs(dx) < limX && Math.abs(dy) < limY) {
      const penX = limX - Math.abs(dx);
      const penY = limY - Math.abs(dy);
      if (penX < penY) node.x = cx + (dx >= 0 ? limX : -limX);
      else node.y = cy + (dy >= 0 ? limY : -limY);
    }
  };

  const facPos = {};
  FACTOR_NODES.forEach(f => {
    const item = { x: cx + Math.cos(f.ang) * rx * (f.dist * 1.04), y: cy + Math.sin(f.ang) * ry * (f.dist * 1.06), f, kind: 'fac', rad: (f.r || 20) + 12 };
    pushOutsideCenterBox(item, 28);
    facPos[f.id] = item;
  });

  const crisisPos = {};
  CRISIS_DEFS.forEach((cDef, cIdx) => {
    const cSt = state.crises?.[cDef.id];
    if (!cSt || cSt.severity < cDef.showAt) return;
    // Place crises slightly outside the inner factor orbit so they stand out cleanly
    const ang = cDef.ang + (cIdx % 2 === 0 ? -0.14 : 0.14);
    const item = {
      x: cx + Math.cos(ang) * rx * Math.max(0.70, cDef.dist + 0.12),
      y: cy + Math.sin(ang) * ry * Math.max(0.70, cDef.dist + 0.12),
      cDef, kind: 'crisis', rad: 34
    };
    pushOutsideCenterBox(item, 36);
    crisisPos[cDef.id] = item;
  });

  const polPos = {};
  SECTORS.forEach((sec, sIdx) => {
    const arc = sectorArcs[sIdx];
    const activeInSec = POLICY_DEFS.filter(p => p.cat === sec.id && state.policies[p.id]?.active);
    const baseCap = Math.max(3, Math.round((arc.span / (Math.PI * 2 / 7)) * 4.5));
    const ringCaps = [baseCap, baseCap + 2, baseCap + 4, baseCap + 6, baseCap + 8];
    let rem = activeInSec.length, cursor = 0;
    for (let ring = 0; rem > 0; ring++) {
      const cap = ringCaps[Math.min(ring, ringCaps.length - 1)];
      const countInRing = Math.min(cap, rem);
      const pad = countInRing >= 6 ? 0.08 : 0.13;
      const radX = rx * 0.86 + ring * Math.max(72, rx * 0.19);
      const radY = ry * 0.86 + ring * Math.max(66, ry * 0.22);
      for (let posInRing = 0; posInRing < countInRing; posInRing++) {
        const p = activeInSec[cursor++];
        const frac = countInRing === 1 ? 0.5 : (pad + (posInRing / (countInRing - 1)) * (1 - 2 * pad));
        const ang = arc.a0 + frac * arc.span;
        const item = {
          x: cx + Math.cos(ang) * radX,
          y: cy + Math.sin(ang) * radY,
          p, kind: 'pol', rad: 31
        };
        pushOutsideCenterBox(item, 30);
        polPos[p.id] = item;
      }
      rem -= countInRing;
    }
  });

  // Deterministic pairwise collision-repulsion pass so zero bubbles overlap (especially crises vs factors/policies)
  const allNodes = [...Object.values(facPos), ...Object.values(crisisPos), ...Object.values(polPos)];
  for (let iter = 0; iter < 18; iter++) {
    for (let i = 0; i < allNodes.length; i++) {
      const a = allNodes[i];
      for (let j = i + 1; j < allNodes.length; j++) {
        const b = allNodes[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let dist = Math.hypot(dx, dy);
        const minDist = a.rad + b.rad;
        if (dist < minDist) {
          if (dist < 0.01) { dx = 1; dy = 0.4; dist = 1.07; }
          const overlap = (minDist - dist) * 0.52;
          const nx = dx / dist, ny = dy / dist;
          const wA = a.kind === 'fac' ? 0.28 : (a.kind === 'crisis' ? 0.65 : 0.55);
          const wB = b.kind === 'fac' ? 0.28 : (b.kind === 'crisis' ? 0.65 : 0.55);
          const wSum = wA + wB || 1;
          a.x -= nx * overlap * (wA / wSum) * 2;
          a.y -= ny * overlap * (wA / wSum) * 2;
          b.x += nx * overlap * (wB / wSum) * 2;
          b.y += ny * overlap * (wB / wSum) * 2;
        }
      }
      pushOutsideCenterBox(a, a.kind === 'crisis' ? 36 : 28);
    }
  }

  // Compute exact bounding box of all active bubbles so default zoom fits 100% cleanly inside the open ledger pages
  let minX = cx - boxHalfW, maxX = cx + boxHalfW;
  let minY = cy - boxHalfH, maxY = cy + boxHalfH;
  allNodes.forEach(n => {
    const padX = n.rad + 22;
    const padTop = n.rad + 8;
    const padBot = n.rad + 24;
    if (n.x - padX < minX) minX = n.x - padX;
    if (n.x + padX > maxX) maxX = n.x + padX;
    if (n.y - padTop < minY) minY = n.y - padTop;
    if (n.y + padBot > maxY) maxY = n.y + padBot;
  });
  const halfSpanX = Math.max(cx - minX, maxX - cx, 120);
  const halfSpanY = Math.max(cy - minY, maxY - cy, 100);
  const fitZoom = clamp(Math.min((w * 0.5 - 12) / halfSpanX, (h * 0.5 - 12) / halfSpanY), 0.42, 0.94);

  _layoutCacheKey = cacheKey;
  _layoutCacheVal = { cx, cy, rx, ry, facPos, polPos, crisisPos, sectorArcs, fitZoom, halfSpanX, halfSpanY };
  return _layoutCacheVal;
}

/* ---------- 1974 DOUBLE-PAGE STATE LEDGER RENDERER (AI CABINET DESK + ARCHIVE) ---------- */
export function renderPolicyLedger() {
  if (ui.activeScreen !== 'policy-desk') return;
  syncLedgerPaperWrap();

  const dateStamp = document.getElementById('ledger-date-stamp');
  if (dateStamp) dateStamp.textContent = `${formatDate(state.meta.year, state.meta.month)} • T${state.meta.turn}`;

  const dossiers = state.cabinetAgenda?.dossiers || [];
  // Auto-summon live AI dossiers if desk is empty when opened
  if (dossiers.length === 0 && !ui.cabinetLoading && !ui.cabinetError) {
    generateAICabinetDossiers(false);
  }
  // Default right page to first dossier when available
  if (ui.ledgerRightMode === 'dossier') {
    if (dossiers.length > 0 && (!ui.selectedDossierId || !dossiers.some(d => d.id === ui.selectedDossierId))) {
      ui.selectedDossierId = dossiers[0].id;
    } else if (dossiers.length === 0) {
      ui.selectedDossierId = null;
    }
  }

  // 1. Clean 3-Tab Header on Left Page (Bakanlar Masası | Kabine | Yasalar ve Politikalar)
  const cabAlerts = (state.cabinet?.ministers || []).filter(m => !m || m.activeUltimatum || m.corruptionState === 'discovered' || m.corruptionState === 'leaked').length;
  const tabBar = document.getElementById('ledger-tab-bar');
  if (tabBar) {
    tabBar.innerHTML = `
      <button type="button" data-ledger-tab="agenda" class="ledger-tab ${ui.ledgerTab === 'agenda' ? 'active' : ''} flex-1 px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold cursor-pointer flex items-center justify-center gap-1">
        <span>★ Gündem</span>
        ${dossiers.length ? `<span class="px-1.5 py-0 rounded-full text-[9.5px] font-mono-num ${ui.ledgerTab === 'agenda' ? 'bg-amber-300 text-[#2c2117]' : 'bg-[#2c2117]/15 text-[#2c2117]'}">${dossiers.length}</span>` : ''}
      </button>
      <button type="button" data-ledger-tab="cabinet" class="ledger-tab ${ui.ledgerTab === 'cabinet' ? 'active' : ''} flex-1 px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold cursor-pointer flex items-center justify-center gap-1">
        <span>🏛️ Kabine</span>
        ${cabAlerts ? `<span class="px-1.5 py-0 rounded-full text-[9.5px] font-mono-num bg-rose-600 text-white animate-pulse">${cabAlerts}</span>` : ''}
      </button>
      <button type="button" data-ledger-tab="archive" class="ledger-tab ${ui.ledgerTab === 'archive' ? 'active' : ''} px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer">
        📚 Yasalar
      </button>
    `;
    tabBar.querySelectorAll('[data-ledger-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        sfxClick();
        ui.ledgerTab = btn.dataset.ledgerTab;
        if (ui.ledgerTab === 'cabinet') {
          ui.ledgerRightMode = 'minister';
          if (!ui.selectedMinisterPortfolio) ui.selectedMinisterPortfolio = 'economy';
        }
        renderPolicyLedger();
      });
    });
  }

  // 2. Toggle Filter Row (only in Yasalar ve Politikalar)
  const filterRow = document.getElementById('ledger-filter-row');
  if (filterRow) {
    if (ui.ledgerTab !== 'archive') {
      filterRow.classList.add('hidden');
      filterRow.classList.remove('flex');
    } else {
      filterRow.classList.remove('hidden');
      filterRow.classList.add('flex');
      const inp = document.getElementById('ledger-search-input');
      if (inp && inp.value !== ui.ledgerSearch) inp.value = ui.ledgerSearch;
      filterRow.querySelectorAll('.ledger-filter-btn').forEach(b => {
        const on = b.dataset.ledgerFilter === ui.ledgerFilter;
        b.className = `ledger-filter-btn px-2 py-1 cursor-pointer ${on ? 'bg-[#2c2117] text-amber-50' : 'bg-[#fffaf0]/60 text-[#5c4732]'}`;
      });
    }
  }

  // 3. Render Left Page
  const leftList = document.getElementById('ledger-left-list');
  if (leftList) {
    if (ui.ledgerTab === 'agenda') renderLedgerAgendaLeft(leftList);
    else if (ui.ledgerTab === 'cabinet') renderLedgerCabinetLeft(leftList);
    else renderLedgerArchiveLeft(leftList);
  }

  // 4. Render Right Page
  const rightPage = document.getElementById('ledger-right-page');
  if (rightPage) {
    if (ui.ledgerRightMode === 'minister') renderLedgerRightMinister(rightPage, ui.selectedMinisterPortfolio || 'economy');
    else if (ui.ledgerRightMode === 'dossier' && ui.selectedDossierId) renderLedgerRightDossier(rightPage, ui.selectedDossierId);
    else if (ui.ledgerRightMode === 'policy' && ui.selectedPolicyId) renderLedgerRightPolicy(rightPage, ui.selectedPolicyId);
    else if (ui.ledgerRightMode === 'crisis' && ui.selectedCrisisId) renderLedgerRightCrisis(rightPage, ui.selectedCrisisId);
    else if (ui.ledgerRightMode === 'voter' && ui.selectedVoterId) renderLedgerRightVoter(rightPage, ui.selectedVoterId);
    else if (ui.ledgerRightMode === 'factor' && ui.selectedFactorId) renderLedgerRightFactor(rightPage, ui.selectedFactorId);
    else renderLedgerRightOverview(rightPage);
  }

  if (window.lucide) window.lucide.createIcons();
}


export function ensureCabinetCandidates(portfolioId) {
  if (!state.cabinet) state.cabinet = createInitialCabinet();
  if (!state.cabinet.pendingCandidates) state.cabinet.pendingCandidates = {};
  if (!Array.isArray(state.cabinet.pendingCandidates[portfolioId]) || state.cabinet.pendingCandidates[portfolioId].length < 3) {
    const used = new Set((state.cabinet.ministers || []).filter(Boolean).map(m => m.name));
    state.cabinet.pendingCandidates[portfolioId] = [
      generateRandomMinister(portfolioId, used, { inherited: false }),
      generateRandomMinister(portfolioId, used, { inherited: false }),
      generateRandomMinister(portfolioId, used, { inherited: false })
    ];
  }
  return state.cabinet.pendingCandidates[portfolioId];
}

export function renderLedgerCabinetLeft(container) {
  if (!state.cabinet) state.cabinet = createInitialCabinet();
  const cred = Math.round(state.credibility ?? 70);
  const credMeta = getCredibilityLabel(cred);
  let html = `
    <div class="mb-2.5 p-2.5 rounded-xl bg-[#f4ebd8]/90 border border-[#cbb691] flex items-center justify-between gap-2">
      <div>
        <div class="text-[9.5px] font-extrabold uppercase tracking-wider text-[#6e563b]">Başkan Güvenilirliği</div>
        <div class="text-xs font-extrabold text-[#2c2117] mt-0.5">%${cred} • <span class="px-1.5 py-0.5 rounded border text-[9.5px] ${credMeta.cls}">${credMeta.text}</span></div>
      </div>
      <button type="button" id="btn-open-promises-from-cab" class="px-2.5 py-1 rounded-lg bg-[#2c2117] hover:bg-[#3f3021] text-amber-100 text-[10px] font-bold cursor-pointer shrink-0">Söz Defteri (${(state.promises?.active || []).length})</button>
    </div>
    <div class="space-y-1.5">
  `;
  CABINET_PORTFOLIOS.forEach((pDef, idx) => {
    const m = state.cabinet.ministers[idx];
    const isSel = ui.selectedMinisterPortfolio === pDef.id;
    if (!m) {
      html += `
        <button type="button" data-cab-port="${pDef.id}" class="ledger-row ${isSel ? 'selected' : ''} w-full text-left px-2.5 py-2 rounded-lg border border-rose-300 bg-rose-50/70 flex items-center justify-between gap-2 cursor-pointer">
          <div class="min-w-0">
            <div class="text-xs font-extrabold text-rose-900">${pDef.icon} ${pDef.short} — MAKAM BOŞ</div>
            <div class="text-[10px] text-rose-700 mt-0.5">3 aday arasından yeni bakan atayın</div>
          </div>
          <span class="px-2 py-0.5 rounded bg-rose-700 text-white text-[9.5px] font-bold shrink-0">Ata</span>
        </button>`;
      return;
    }
    const ideo = MINISTER_IDEOLOGIES.find(x => x.id === m.ideology) || MINISTER_IDEOLOGIES[0];
    const loyCol = m.loyalty >= 65 ? 'bg-emerald-700' : m.loyalty >= 35 ? 'bg-amber-600' : 'bg-rose-700';
    const badge = m.corruptionState === 'discovered'
      ? '<span class="px-1.5 py-0.5 rounded bg-rose-700 text-white text-[9px] font-extrabold animate-pulse">🕵️ Gizli Dosya</span>'
      : m.corruptionState === 'leaked'
        ? '<span class="px-1.5 py-0.5 rounded bg-rose-900 text-amber-100 text-[9px] font-extrabold animate-pulse">📰 Skandal</span>'
        : m.activeUltimatum
          ? '<span class="px-1.5 py-0.5 rounded bg-amber-700 text-white text-[9px] font-extrabold animate-pulse">⚠️ Ültimatom</span>'
          : m.corruptionState === 'covered'
            ? '<span class="px-1.5 py-0.5 rounded bg-stone-800 text-amber-200 text-[9px] font-bold">🔒 Örtbas</span>'
            : '';
    html += `
      <button type="button" data-cab-port="${pDef.id}" class="ledger-row ${isSel ? 'selected' : ''} w-full text-left px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 cursor-pointer">
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="text-sm">${pDef.icon}</span>
            <span class="text-xs font-extrabold text-[#2b2118] truncate">${escapeHtml(m.name)}</span>
            ${badge}
          </div>
          <div class="text-[10px] text-[#6e563b] mt-0.5 truncate">${pDef.short} • ${ideo.label}${m.inherited ? ' • Demirhan Mirası' : ''}</div>
          <div class="mt-1 flex items-center gap-1.5">
            <div class="flex-1 h-1.5 bg-[#e2d4ba] rounded-full overflow-hidden"><div class="h-full ${loyCol}" style="width:${m.loyalty}%"></div></div>
            <span class="text-[9.5px] font-mono-num font-bold text-[#3f2e1f]">Sadakat %${m.loyalty}</span>
          </div>
        </div>
        <span class="text-[#8b7355] text-xs font-bold shrink-0">›</span>
      </button>`;
  });
  html += `</div>`;
  container.innerHTML = html;
  container.querySelectorAll('[data-cab-port]').forEach(btn => {
    btn.addEventListener('click', () => {
      sfxClick();
      ui.selectedMinisterPortfolio = btn.dataset.cabPort;
      ui.ledgerRightMode = 'minister';
      renderPolicyLedger();
    });
  });
  document.getElementById('btn-open-promises-from-cab')?.addEventListener('click', () => {
    sfxClick();
    ui.chatOpen = true;
    ui.chatChannel = 'promises';
    renderChat();
  });
}

export function renderLedgerRightMinister(container, portfolioId) {
  const idx = CABINET_PORTFOLIOS.findIndex(p => p.id === portfolioId);
  const pDef = CABINET_PORTFOLIOS[idx >= 0 ? idx : 0];
  const m = state.cabinet?.ministers?.[idx >= 0 ? idx : 0];
  if (!m) {
    const cands = ensureCabinetCandidates(pDef.id);
    container.innerHTML = `
      <div class="space-y-3">
        <div class="flex items-center justify-between border-b border-[#d6c29f] pb-2">
          <div>
            <div class="text-[10px] font-extrabold uppercase tracking-wider text-rose-800">KABİNE ATAMASI</div>
            <h3 class="font-display text-lg font-extrabold text-[#2b2118]">${pDef.icon} ${pDef.title}</h3>
          </div>
          <button type="button" id="btn-cab-back-pulse" class="text-[10.5px] font-bold text-[#6e563b] hover:text-[#2b2118] cursor-pointer">← Nabız</button>
        </div>
        <p class="text-xs text-[#4b3826]">Bu bakanlık şu an boş. Aşağıdaki rastgele 3 adaydan birini atayın:</p>
        <div class="space-y-2">
          ${cands.map((c, ci) => {
            const idDef = MINISTER_IDEOLOGIES.find(x => x.id === c.ideology) || MINISTER_IDEOLOGIES[0];
            return `
              <div class="p-3 rounded-xl bg-[#fffaf0]/90 border border-[#cbb691] flex items-center justify-between gap-2">
                <div class="min-w-0">
                  <div class="text-xs font-extrabold text-[#2b2118]">${escapeHtml(c.name)}</div>
                  <div class="text-[10.5px] font-bold text-amber-900 mt-0.5">${idDef.label} • Yetkinlik %${c.competence}</div>
                  <div class="text-[10px] text-[#6e563b] mt-0.5">${idDef.desc}</div>
                  <div class="text-[10px] font-mono-num text-emerald-800 font-bold mt-1">Başlangıç Sadakati: %${c.loyalty}</div>
                </div>
                <button type="button" data-appoint-idx="${ci}" class="btn-appoint-cand px-3 py-1.5 rounded-lg bg-[#2c2117] hover:bg-[#3f3021] text-amber-100 text-[11px] font-extrabold cursor-pointer shrink-0">Ata</button>
              </div>`;
          }).join('')}
        </div>
      </div>`;
    document.getElementById('btn-cab-back-pulse')?.addEventListener('click', () => { sfxClick(); ui.ledgerRightMode = 'overview'; renderPolicyLedger(); });
    container.querySelectorAll('.btn-appoint-cand').forEach(btn => {
      btn.addEventListener('click', () => {
        const ci = Number(btn.dataset.appointIdx);
        const chosen = cands[ci];
        if (!chosen) return;
        sfxClick();
        chosen.appointedTurn = state.meta.turn;
        state.cabinet.ministers[idx >= 0 ? idx : 0] = chosen;
        delete state.cabinet.pendingCandidates[pDef.id];
        pushEvent(formatDate(state.meta.year, state.meta.month), `Kabine Ataması: ${chosen.name}, ${pDef.title} görevine atandı.`);
        saveState(); renderAll();
        showToast(`${chosen.name}, ${pDef.title} olarak atandı.`, 'emerald');
      });
    });
    return;
  }

  const ideo = MINISTER_IDEOLOGIES.find(x => x.id === m.ideology) || MINISTER_IDEOLOGIES[0];
  const leakPct = (getMinisterParabolicLeakProb(m) * 100).toFixed(1);
  const activePr = (state.promises?.active || []).filter(pr => pr.scope === 'cabinet' && pr.targetId === m.id);

  container.innerHTML = `
    <div class="space-y-3">
      <div class="flex items-start justify-between border-b border-[#d6c29f] pb-2 gap-2">
        <div>
          <div class="text-[10px] font-extrabold uppercase tracking-wider text-[#7a5d3e]">${pDef.icon} ${pDef.title}${m.inherited ? ' • DEMİRHAN MİRASI' : ''}</div>
          <h3 class="font-display text-lg font-extrabold text-[#2b2118]">${escapeHtml(m.name)}</h3>
          <div class="text-[11px] font-bold text-amber-900 mt-0.5">${ideo.label}</div>
        </div>
        <button type="button" id="btn-cab-back-pulse" class="text-[10.5px] font-bold text-[#6e563b] hover:text-[#2b2118] cursor-pointer shrink-0">← Nabız</button>
      </div>
      <p class="text-[11.5px] text-[#4b3826] leading-relaxed">${ideo.desc}${pDef.id === 'interior' ? ' <span class="font-bold text-[#2b2118]">İçişleri Bakanı&#39;nın yetkinliği ve İstihbarat Servisleri bütçesi, kabinedeki olası yolsuzlukları basına sızmadan tespit etmenizi sağlar.</span>' : ''}</p>
      <div class="grid grid-cols-3 gap-2 text-center">
        <div class="bg-[#fffaf0]/80 border border-[#d6c29f] rounded-xl p-2">
          <div class="text-[9.5px] font-bold uppercase text-[#6e563b]">Sadakat</div>
          <div class="text-base font-mono-num font-extrabold ${m.loyalty < 30 ? 'text-rose-700' : m.loyalty >= 65 ? 'text-emerald-800' : 'text-amber-800'}">%${m.loyalty}</div>
        </div>
        <div class="bg-[#fffaf0]/80 border border-[#d6c29f] rounded-xl p-2">
          <div class="text-[9.5px] font-bold uppercase text-[#6e563b]">Yetkinlik</div>
          <div class="text-base font-mono-num font-extrabold text-[#2b2118]">%${m.competence}</div>
        </div>
        <div class="bg-[#fffaf0]/80 border border-[#d6c29f] rounded-xl p-2">
          <div class="text-[9.5px] font-bold uppercase text-[#6e563b]">Sızıntı Riski</div>
          <div class="text-base font-mono-num font-extrabold ${Number(leakPct) >= 10 ? 'text-rose-700' : 'text-[#2b2118]'}">%${leakPct}/ay</div>
        </div>
      </div>

      ${m.corruptionState === 'discovered' ? `
        <div class="p-3 rounded-xl bg-rose-50 border-2 border-rose-400 space-y-2">
          <div class="text-[10px] font-extrabold uppercase tracking-wider text-rose-800">🕵️ GİZLİ İSTİHBARAT DOSYASI (BASINA SIZMADI)</div>
          <p class="text-xs text-rose-950 font-medium">İç Güvenlik, ${escapeHtml(m.name)} hakkında rüşvet ve örtülü ihale kanıtlarına ulaştı. Basın henüz bilmiyor!</p>
          <button type="button" id="btn-open-corrupt-modal" class="w-full py-1.5 rounded-lg bg-rose-800 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer">Dosyayı Aç & Karar Ver</button>
        </div>` : ''}

      ${m.corruptionState === 'leaked' ? `
        <div class="p-3 rounded-xl bg-rose-950 text-amber-50 border border-rose-700 space-y-2">
          <div class="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">📰 YOLSUZLUK SKANDALI MANŞETTE!</div>
          <p class="text-xs text-amber-100/90">${m.coverupExposed ? 'Örtbas ettiğiniz dosya basına sızdı! Kamuoyu ve Meclis ayakta.' : 'Gazeteler bakanın yolsuzluk belgelerini yayımladı. Hemen tavır almalısınız.'}</p>
          <button type="button" id="btn-open-corrupt-modal" class="w-full py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-[#2b2118] text-xs font-extrabold cursor-pointer">Skandalı Yönet</button>
        </div>` : ''}

      ${m.corruptionState === 'covered' ? `
        <div class="p-2.5 rounded-xl bg-stone-900 text-amber-100 border border-amber-700/50 text-[11px]">
          <strong>🔒 Örtbas Aktif (${m.corruptionMonths || 0} aydır):</strong> Bakan tamamen avucunuzda (Sadakat %100), ancak dosya her ay artan bir olasılıkla basına sızabilir.
        </div>` : ''}

      ${m.activeUltimatum ? `
        <div class="p-3 rounded-xl bg-amber-50 border-2 border-amber-500 space-y-2">
          <div class="text-[10px] font-extrabold uppercase tracking-wider text-amber-900">⚠️ BAKAN ÜLTİMATOMU (İSTİFA TEHDİDİ)</div>
          <p class="text-xs text-[#2b2118] italic">"${escapeHtml(m.activeUltimatum.demandText)}"</p>
          <button type="button" id="btn-open-ultimatum-modal" class="w-full py-1.5 rounded-lg bg-amber-700 hover:bg-amber-600 text-white text-xs font-extrabold cursor-pointer">Ültimatomu Çöz / Pazarlık Et</button>
        </div>` : ''}

      ${activePr.length ? `
        <div class="p-2.5 rounded-xl bg-[#f4ebd8]/80 border border-[#cbb691] space-y-1">
          <div class="text-[10px] font-extrabold uppercase text-[#6e563b]">Bu Bakana Verilen Aktif Söz</div>
          ${activePr.map(pr => `<div class="text-xs font-bold text-[#2b2118]">📜 ${escapeHtml(pr.title)} <span class="text-[10px] font-mono-num text-amber-900">(${Math.max(0, pr.deadlineTurn - state.meta.turn)} ay kaldı)</span></div>`).join('')}
        </div>` : ''}

      ${(() => {
        if (!m.priority) m.priority = buildMinisterPriority(m);
        const pr = m.priority;
        if (!pr) return '';
        const curVal = getPromiseMetricValue(pr.metric);
        const met = isPromiseSatisfied(pr);
        return `
          <div class="p-2.5 rounded-xl bg-[#f4ebd8]/90 border border-[#cbb691] space-y-1.5">
            <div class="flex items-center justify-between gap-1.5">
              <span class="text-[9.5px] font-extrabold uppercase tracking-wider text-[#6e563b]">📌 Bakanın Gündem Beklentisi</span>
              <span class="text-[9.5px] font-bold px-1.5 py-0.5 rounded ${met ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : 'bg-amber-900/10 text-amber-900'}">${met ? '✓ Karşılandı (+12 Sadakat)' : 'İsteğe Bağlı • +12 Sadakat'}</span>
            </div>
            <div class="text-xs font-bold text-[#2b2118]">${escapeHtml(pr.title)}</div>
            <div class="flex items-center justify-between text-[10.5px] font-mono-num text-[#5c4734]">
              <span>Mevcut: <strong>${formatPromiseMetric(pr.metric, curVal)}</strong></span>
              <span>Hedef: <strong>${pr.dir === 'lte' ? '≤' : '≥'} ${formatPromiseMetric(pr.metric, pr.targetVal)}</strong></span>
            </div>
            ${met ? `<button type="button" id="btn-minister-claim-pr" class="w-full py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-[11px] font-extrabold cursor-pointer">✓ Başarıyı Takdir Et (+12 Sadakat)</button>` : ''}
          </div>`;
      })()}

      <div class="grid grid-cols-1 gap-2 pt-1">
        ${(() => {
          const pCd = Math.max(0, (m.lastPraiseTurn ?? -99) + 3 - state.meta.turn);
          return `<button type="button" id="btn-minister-praise" ${pCd > 0 ? 'disabled' : ''} class="w-full py-1.5 rounded-xl text-xs font-bold border transition ${pCd > 0 ? 'bg-stone-100 text-stone-400 border-stone-200 cursor-not-allowed' : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border-emerald-300 cursor-pointer'}">
            ${pCd > 0 ? `🤝 Çalışmalarını Takdir Et (${pCd} ay bekle)` : '🤝 Çalışmalarını Takdir Et & Destek Ver (1 SP • +7 Sadakat)'}
          </button>`;
        })()}
        <button type="button" id="btn-minister-neg" class="w-full py-2 rounded-xl bg-[#2c2117] hover:bg-[#3f3021] text-amber-100 text-xs font-extrabold cursor-pointer">💬 Kapalı Kapı AI Görüşme & Pazarlık</button>
        <button type="button" id="btn-minister-fire" class="w-full py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-300 text-xs font-bold cursor-pointer">🔄 Görevden Al (3 SP • -4 Disiplin • 3 Adaydan Seç)</button>
      </div>
    </div>`;

  document.getElementById('btn-cab-back-pulse')?.addEventListener('click', () => { sfxClick(); ui.ledgerRightMode = 'overview'; renderPolicyLedger(); });
  document.getElementById('btn-open-corrupt-modal')?.addEventListener('click', () => { sfxClick(); openCorruptionModal(pDef.id); });
  document.getElementById('btn-open-ultimatum-modal')?.addEventListener('click', () => { sfxClick(); openUltimatumModal(pDef.id); });
  document.getElementById('btn-minister-claim-pr')?.addEventListener('click', () => {
    if (!m.priority || !isPromiseSatisfied(m.priority)) return;
    sfxClick();
    m.loyalty = clamp(m.loyalty + 12, 0, 100);
    const doneT = m.priority.title;
    m.priority = buildMinisterPriority(m);
    pushEvent(formatDate(state.meta.year, state.meta.month), `Bakanlık Başarısı: ${m.name} (${pDef.short}) önceliği "${doneT}" tamamlandı (Sadakat +12).`);
    saveState(); renderAll();
    showToast(`${m.name} takdir edildi (Sadakat +12)! Yeni gündem beklentisi belirlendi.`, 'emerald');
  });
  document.getElementById('btn-minister-praise')?.addEventListener('click', () => {
    const pCd = Math.max(0, (m.lastPraiseTurn ?? -99) + 3 - state.meta.turn);
    if (pCd > 0) return;
    if (state.macro.politicalCapital < 1) { showToast('1 SP gerekli.', 'rose'); return; }
    sfxClick();
    state.macro.politicalCapital -= 1;
    m.loyalty = clamp(m.loyalty + 7, 0, 100);
    m.lastPraiseTurn = state.meta.turn;
    saveState(); renderAll();
    showToast(`${m.name} için açık destek verdiniz (Sadakat +7).`, 'emerald');
  });
  document.getElementById('btn-minister-neg')?.addEventListener('click', () => { sfxClick(); openMinisterNegotiationModal(pDef.id); });
  document.getElementById('btn-minister-fire')?.addEventListener('click', () => {
    if (state.macro.politicalCapital < 3) { showToast('Bakan değişikliği için 3 SP gerekli.', 'rose'); return; }
    sfxClick();
    state.macro.politicalCapital -= 3;
    state.parliament.discipline = clamp((state.parliament.discipline ?? 78) - 4, 20, 100);
    const oldName = m.name;
    state.cabinet.ministers[idx >= 0 ? idx : 0] = null;
    ensureCabinetCandidates(pDef.id);
    pushEvent(formatDate(state.meta.year, state.meta.month), `Kabine Revizyonu: ${oldName} (${pDef.short}) görevden alındı.`);
    saveState(); renderAll();
    showToast(`${oldName} görevden alındı. 3 adaydan yeni bakanınızı seçin.`, 'amber');
  });
}

export function openCorruptionModal(portfolioId) {
  const idx = CABINET_PORTFOLIOS.findIndex(p => p.id === portfolioId);
  const pDef = CABINET_PORTFOLIOS[idx];
  const m = state.cabinet?.ministers?.[idx];
  if (!m) return;
  const ov = document.getElementById('palace-object-overlay');
  const card = document.getElementById('palace-object-card');
  if (!ov || !card) return;
  const isDiscovered = m.corruptionState === 'discovered';
  card.innerHTML = `
    <div class="space-y-3">
      <div class="flex items-start justify-between gap-2">
        <div>
          <div class="text-[10px] font-extrabold uppercase tracking-wider text-rose-800">${isDiscovered ? '🕵️ GİZLİ İSTİHBARAT DOSYASI • BASINA SIZMADI' : '📰 BASINA SIZAN YOLSUZLUK SKANDALI'}</div>
          <h3 class="font-display text-xl font-extrabold text-[#2b2118] mt-0.5">${escapeHtml(m.name)} (${pDef.title})</h3>
        </div>
        <button id="btn-close-corrupt" class="p-1 text-[#6e563b] hover:text-[#2b2118] cursor-pointer">✕</button>
      </div>
      <p class="text-xs text-[#3f2e1f] leading-relaxed">
        ${isDiscovered
          ? 'İç Güvenlik raporuna göre bakanlık ihalelerinde usulsüz komisyon ve örtülü hesap akışı belgelenmiş. Henüz hiçbir gazete bunu bilmiyor. Nasıl bir yol izleyeceksiniz?'
          : 'Yolsuzluk belgeleri Palas gazetelerinin birinci sayfasında! Meclis ve kamuoyu sizden acil bir hamle bekliyor.'}
      </p>
      <div class="space-y-2 pt-1">
        ${isDiscovered ? `
          <button type="button" data-cact="prosecute" class="w-full text-left p-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 cursor-pointer">
            <div class="text-xs font-extrabold text-emerald-950">⚖️ Savcılığa Ver & Görevden Al (Temiz Eller)</div>
            <div class="text-[10.5px] text-emerald-800 mt-0.5">Meşruiyet +5, Güvenilirlik +4, KRP Disiplini -6 • Yeni bakan için 3 aday açılır.</div>
          </button>
          <button type="button" data-cact="quiet" class="w-full text-left p-3 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 cursor-pointer">
            <div class="text-xs font-extrabold text-amber-950">🤝 Sağlık Gerekçesiyle Sessizce İstifa Ettir</div>
            <div class="text-[10.5px] text-amber-900 mt-0.5">Kriz basına yansımadan kapanır, Disiplin -2 • Yeni bakan için 3 aday açılır.</div>
          </button>
          <button type="button" data-cact="coverup" class="w-full text-left p-3 rounded-xl bg-stone-900 hover:bg-stone-800 text-amber-100 border border-amber-700/50 cursor-pointer">
            <div class="text-xs font-extrabold text-amber-300">🔒 Göz Yum & Dosyayı Kasaya Kilitle (Şantaj)</div>
            <div class="text-[10.5px] text-amber-100/80 mt-0.5">Bakan tamamen avucunuza girer (Sadakat %100 kilitlenir), fakat her ay artan riskle basına sızarsa örtbas skandalı doğrudan sizi vurur!</div>
          </button>
        ` : `
          <button type="button" data-cact="fire_leaked" class="w-full text-left p-3 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 cursor-pointer">
            <div class="text-xs font-extrabold text-amber-950">🔄 Bakanın Görevine Derhal Son Ver</div>
            <div class="text-[10.5px] text-amber-900 mt-0.5">Hasar kontrolü yapılır (Meşruiyet -2, Disiplin -3) • Yeni bakan için 3 aday açılır.</div>
          </button>
          <button type="button" data-cact="defend_leaked" class="w-full text-left p-3 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-300 cursor-pointer">
            <div class="text-xs font-extrabold text-rose-950">🛡️ "Siyasi Kumpas" Deyip Arkasında Dur</div>
            <div class="text-[10.5px] text-rose-800 mt-0.5">Bakan sadakati +15, ancak Meşruiyet -6 ve Güvenilirlik -6 darbe alır.</div>
          </button>
        `}
      </div>
    </div>`;
  ov.classList.remove('hidden');
  document.getElementById('btn-close-corrupt')?.addEventListener('click', () => ov.classList.add('hidden'));
  card.querySelectorAll('[data-cact]').forEach(btn => {
    btn.addEventListener('click', () => {
      const act = btn.dataset.cact;
      sfxClick();
      const curDate = formatDate(state.meta.year, state.meta.month);
      if (act === 'prosecute') {
        state.macro.legitimacy = clamp(state.macro.legitimacy + 5, 10, 100);
        state.credibility = clamp((state.credibility ?? 70) + 4, 0, 100);
        state.parliament.discipline = clamp((state.parliament.discipline ?? 78) - 6, 20, 100);
        state.cabinet.ministers[idx] = null;
        ensureCabinetCandidates(pDef.id);
        pushEvent(curDate, `Temiz Eller Kararı: ${m.name} yolsuzluk soruşturmasıyla görevden alındı (Meşruiyet +5, Güvenilirlik +4).`);
        showToast('Bakan savcılığa sevk edildi; 3 adaydan yenisini seçin.', 'emerald');
      } else if (act === 'quiet') {
        state.parliament.discipline = clamp((state.parliament.discipline ?? 78) - 2, 20, 100);
        state.cabinet.ministers[idx] = null;
        ensureCabinetCandidates(pDef.id);
        pushEvent(curDate, `Sessiz Değişim: ${m.name} sağlık gerekçesiyle istifa etti.`);
        showToast('Bakan sessizce ayrıldı; 3 adaydan yenisini seçin.', 'amber');
      } else if (act === 'coverup') {
        m.corruptionState = 'covered';
        m.corruptionMonths = 1;
        m.loyalty = 100;
        m.activeUltimatum = null;
        pushEvent(curDate, `Gizli Dosya Kilitlendi: ${m.name} hakkındaki rapor Köşk kasasına kaldırıldı.`);
        showToast(`${m.name} artık tamamen avucunuzda (Sadakat %100), ama sızma riski her ay artacak.`, 'amber');
      } else if (act === 'fire_leaked') {
        state.macro.legitimacy = clamp(state.macro.legitimacy - 2, 10, 100);
        state.parliament.discipline = clamp((state.parliament.discipline ?? 78) - 3, 20, 100);
        state.cabinet.ministers[idx] = null;
        ensureCabinetCandidates(pDef.id);
        pushEvent(curDate, `Skandal Sonrası Görevden Alma: ${m.name} görevden alındı.`);
        showToast('Bakan görevden alındı; 3 adaydan yenisini seçin.', 'amber');
      } else if (act === 'defend_leaked') {
        state.macro.legitimacy = clamp(state.macro.legitimacy - 6, 10, 100);
        state.credibility = clamp((state.credibility ?? 70) - 6, 0, 100);
        m.loyalty = clamp(m.loyalty + 15, 0, 100);
        m.corruptionState = 'none';
        m.corrupt = false;
        pushEvent(curDate, `Köşk Savunması: Başkan, ${m.name} hakkındaki iddiaları "kumpas" diyerek reddetti.`);
        showToast('Bakanın arkasında durdunuz (Meşruiyet -6, Güvenilirlik -6).', 'rose');
      }
      ov.classList.add('hidden');
      saveState(); renderAll();
    });
  });
}

export function openUltimatumModal(portfolioId) {
  const idx = CABINET_PORTFOLIOS.findIndex(p => p.id === portfolioId);
  const pDef = CABINET_PORTFOLIOS[idx];
  const m = state.cabinet?.ministers?.[idx];
  if (!m || !m.activeUltimatum) return;
  const ult = m.activeUltimatum;
  const cred = Math.round(state.credibility ?? 70);
  const persuadeChance = clamp(Math.round(cred * 0.9), 15, 92);
  const hasKompromat = m.corruptionState === 'covered' || m.corruptionState === 'discovered';
  const ov = document.getElementById('palace-object-overlay');
  const card = document.getElementById('palace-object-card');
  if (!ov || !card) return;
  card.innerHTML = `
    <div class="space-y-3">
      <div class="flex items-start justify-between gap-2">
        <div>
          <div class="text-[10px] font-extrabold uppercase tracking-wider text-amber-800">⚠️ BAKAN ÜLTİMATOMU • KAPALI ODA</div>
          <h3 class="font-display text-xl font-extrabold text-[#2b2118] mt-0.5">${escapeHtml(m.name)} (${pDef.short})</h3>
        </div>
        <button id="btn-close-ult" class="p-1 text-[#6e563b] hover:text-[#2b2118] cursor-pointer">✕</button>
      </div>
      <div class="p-3 rounded-xl bg-[#f4ebd8] border border-[#cbb691] text-xs text-[#2b2118] italic leading-relaxed">
        "${escapeHtml(ult.demandText)}"
      </div>
      <div class="space-y-2">
        <button type="button" data-uact="accept" class="w-full text-left p-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 cursor-pointer">
          <div class="text-xs font-extrabold text-emerald-950">📜 Şartı Kabul Et (Söz Defteri'ne Ekle • ${ult.months} Ay)</div>
          <div class="text-[10.5px] text-emerald-800">Bakan kalır (Sadakat → %46). Tutmazsanız basın açıklamasıyla istifa eder!</div>
        </button>
        <button type="button" data-uact="persuade" class="w-full text-left p-2.5 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-300 cursor-pointer">
          <div class="text-xs font-extrabold text-sky-950">🤝 Güvenilirliğinle Zaman Kazan (2 SP • Başarı: %${persuadeChance})</div>
          <div class="text-[10.5px] text-sky-800">Söz vermeden ikna etmeye çalışın (Başarı şansı Güvenilirlik puanınıza bağlı).</div>
        </button>
        <button type="button" data-uact="ai_neg" class="w-full text-left p-2.5 rounded-xl bg-[#2c2117] hover:bg-[#3f3021] text-amber-100 border border-amber-700/40 cursor-pointer">
          <div class="text-xs font-extrabold text-amber-200">💬 Kapalı Kapı AI Pazarlık Başlat</div>
          <div class="text-[10.5px] text-amber-100/80">Bakanla birebir konuşarak uzlaşma veya alternatif bir anlaşma arayın.</div>
        </button>
        <button type="button" data-uact="reject" class="w-full text-left p-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-300 cursor-pointer">
          <div class="text-xs font-extrabold text-rose-950">🚪 İstifasını Kabul Et & Kapıyı Göster</div>
          <div class="text-[10.5px] text-rose-800">KRP Disiplini -4 • Hemen 3 yeni aday arasından bakan seçin.</div>
        </button>
        ${hasKompromat ? `
          <button type="button" data-uact="kompromat" class="w-full text-left p-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-amber-200 border border-amber-500/60 cursor-pointer">
            <div class="text-xs font-extrabold">🔒 Yolsuzluk Dosyasını Masaya Koy</div>
            <div class="text-[10.5px] text-amber-100/80">Ültimatom anında düşer; bakan sessizce koltuğuna döner (Sadakat %100).</div>
          </button>` : ''}
      </div>
    </div>`;
  ov.classList.remove('hidden');
  document.getElementById('btn-close-ult')?.addEventListener('click', () => ov.classList.add('hidden'));
  card.querySelectorAll('[data-uact]').forEach(btn => {
    btn.addEventListener('click', () => {
      const act = btn.dataset.uact;
      sfxClick();
      if (act === 'ai_neg') {
        openMinisterNegotiationModal(pDef.id);
        return;
      }
      const curDate = formatDate(state.meta.year, state.meta.month);
      if (act === 'accept') {
        addPromiseToLedger({
          scope: 'cabinet',
          targetId: m.id,
          targetName: `${m.name} (${pDef.short})`,
          title: ult.demandText.slice(0, 72),
          metric: ult.metric,
          dir: ult.dir,
          targetVal: ult.targetVal,
          months: ult.months
        });
        m.activeUltimatum = null;
        m.loyalty = Math.max(m.loyalty, 46);
        m.ultimatumCooldownTurn = state.meta.turn + 5;
        showToast("Söz Defteri'ne işlendi! Süre dolmadan hedefi tutturun.", "emerald");
      } else if (act === 'persuade') {
        if (state.macro.politicalCapital < 2) { showToast('2 SP gerekli.', 'rose'); return; }
        state.macro.politicalCapital -= 2;
        if (Math.random() * 100 < persuadeChance) {
          m.activeUltimatum = null;
          m.loyalty = Math.max(m.loyalty, 42);
          m.ultimatumCooldownTurn = state.meta.turn + 4;
          showToast(`${m.name} sözünüze güvendi ve istifasını geri çekti!`, 'emerald');
        } else {
          state.parliament.discipline = clamp((state.parliament.discipline ?? 78) - 5, 20, 100);
          state.cabinet.ministers[idx] = null;
          ensureCabinetCandidates(pDef.id);
          pushEvent(curDate, `Kabine İstifası: ${m.name} ikna olmadı ve görevinden ayrıldı.`);
          showToast(`${m.name} güvenmedi ve istifa etti! 3 adaydan yeni bakan seçin.`, 'rose');
        }
      } else if (act === 'reject') {
        state.parliament.discipline = clamp((state.parliament.discipline ?? 78) - 4, 20, 100);
        state.cabinet.ministers[idx] = null;
        ensureCabinetCandidates(pDef.id);
        pushEvent(curDate, `Kabine İstifası: Başkan, ${m.name} isimli bakanın istifasını kabul etti.`);
        showToast('İstifa kabul edildi; 3 adaydan yeni bakan seçin.', 'amber');
      } else if (act === 'kompromat') {
        m.corruptionState = 'covered';
        m.corruptionMonths = Math.max(1, m.corruptionMonths || 0);
        m.loyalty = 100;
        m.activeUltimatum = null;
        showToast('Dosyayı görünce bakanın yüzü bembeyaz oldu; ültimatom düştü.', 'amber');
      }
      ov.classList.add('hidden');
      saveState(); renderAll();
    });
  });
}

export function openMinisterNegotiationModal(portfolioId) {
  const idx = CABINET_PORTFOLIOS.findIndex(p => p.id === portfolioId);
  const pDef = CABINET_PORTFOLIOS[idx];
  const m = state.cabinet?.ministers?.[idx];
  if (!m) return;
  if (!state.cabinet.negotiationChats) state.cabinet.negotiationChats = {};
  if (!Array.isArray(state.cabinet.negotiationChats[m.id]) || state.cabinet.negotiationChats[m.id].length === 0) {
    const opening = m.activeUltimatum
      ? `Sayın Cumhurbaşkanım, kapıyı kapattığımıza göre açık konuşayım: ${m.activeUltimatum.demandText} Masada benimle ne konuşmak istiyorsunuz?`
      : `Sayın Cumhurbaşkanım, ${pDef.title} olarak özel görüşme talebinize geldim. Kabine ve bakanlığımız hakkında neyi değerlendirelim?`;
    state.cabinet.negotiationChats[m.id] = [{ sender: 'ai', speaker: m.name, text: opening }];
  }
  const ov = document.getElementById('palace-object-overlay');
  const card = document.getElementById('palace-object-card');
  if (!ov || !card) return;
  const ideo = MINISTER_IDEOLOGIES.find(x => x.id === m.ideology) || MINISTER_IDEOLOGIES[0];

  const renderNegBox = () => {
    const msgs = state.cabinet.negotiationChats[m.id] || [];
    card.innerHTML = `
      <div class="space-y-2.5">
        <div class="flex items-start justify-between border-b border-[#d6c29f] pb-2 gap-2">
          <div>
            <div class="text-[10px] font-extrabold uppercase tracking-wider text-amber-900">🚪 KAPALI KAPI PAZARLIK • ${pDef.short.toUpperCase()}</div>
            <h3 class="font-display text-lg font-extrabold text-[#2b2118]">${escapeHtml(m.name)} <span class="text-xs font-sans font-bold text-[#6e563b]">(${ideo.label} • Sadakat %${m.loyalty})</span></h3>
          </div>
          <button id="btn-close-neg" class="p-1 text-[#6e563b] hover:text-[#2b2118] cursor-pointer">✕</button>
        </div>
        <div id="min-neg-messages" class="h-60 overflow-y-auto space-y-2 p-2.5 rounded-xl bg-[#f7f0e2] border border-[#d6c29f] text-xs">
          ${msgs.map(ms => `
            <div class="flex ${ms.sender === 'user' ? 'justify-end' : 'justify-start'}">
              <div class="max-w-[88%] rounded-xl px-3 py-2 leading-relaxed ${ms.sender === 'user' ? 'bg-[#2c2117] text-amber-50 font-semibold' : 'bg-white border border-[#d6c29f] text-[#2b2118]'}">
                ${ms.sender === 'ai' ? `<div class="text-[9.5px] font-extrabold text-amber-900 mb-0.5">${escapeHtml(ms.speaker || m.name)}</div>` : ''}
                <div>${escapeHtml(ms.text)}</div>
                ${ms.tag ? `<div class="mt-1 pt-1 border-t border-[#e8dcc4] text-[10px] font-bold text-emerald-800">${escapeHtml(ms.tag)}</div>` : ''}
              </div>
            </div>
          `).join('')}
        </div>
        <div class="flex gap-1.5 overflow-x-auto text-[10px]">
          <button type="button" class="min-neg-chip shrink-0 px-2 py-1 rounded-md bg-white border border-[#cbb691] text-[#3f2e1f] font-bold cursor-pointer">Bana 4 ay süre ver, hedefini Söz Defteri'ne yazalım</button>
          <button type="button" class="min-neg-chip shrink-0 px-2 py-1 rounded-md bg-white border border-[#cbb691] text-[#3f2e1f] font-bold cursor-pointer">Ülke zor dönemden geçiyor, kabinede birlik şart</button>
        </div>
        <form id="min-neg-form" class="flex gap-2">
          <input id="min-neg-input" type="text" placeholder="Bakana mesajını yaz..." autocomplete="off" class="flex-1 bg-white border border-[#cbb691] rounded-lg px-3 py-1.5 text-xs text-[#2b2118] outline-none" />
          <button id="min-neg-send" type="submit" class="px-3.5 py-1.5 rounded-lg bg-[#2c2117] hover:bg-[#3f3021] text-amber-100 text-xs font-extrabold cursor-pointer">Gönder</button>
        </form>
      </div>`;
    const mBox = document.getElementById('min-neg-messages');
    if (mBox) mBox.scrollTop = mBox.scrollHeight;
    document.getElementById('btn-close-neg')?.addEventListener('click', () => ov.classList.add('hidden'));
    card.querySelectorAll('.min-neg-chip').forEach(ch => {
      ch.addEventListener('click', () => {
        const inp = document.getElementById('min-neg-input');
        if (inp) { inp.value = ch.textContent; document.getElementById('min-neg-form')?.dispatchEvent(new Event('submit')); }
      });
    });
    document.getElementById('min-neg-form')?.addEventListener('submit', async e => {
      e.preventDefault();
      const inp = document.getElementById('min-neg-input');
      const txt = (inp?.value || '').trim();
      if (!txt || ui.aiPending) return;
      const useLive = ui.useFirebaseAI || Boolean(ui.geminiApiKey);
      if (!useLive) { showToast('Canlı pazarlık için Ayarlar üzerinden yapay zekâ bağlantısını açın.', 'amber'); return; }
      ui.aiPending = true;
      state.cabinet.negotiationChats[m.id].push({ sender: 'user', text: txt });
      state.cabinet.negotiationChats[m.id].push({ sender: 'ai', speaker: m.name, text: 'Düşünüyor...' });
      renderNegBox();
      try {
        const histText = state.cabinet.negotiationChats[m.id].slice(-6, -1).map(x => `${x.sender === 'user' ? 'Cumhurbaşkanı' : m.name}: ${x.text}`).join('\n');
        const prompt = `Sen "Paladya 1974" oyununda ${pDef.title} ${m.name} karakterisin. İdeolojin: ${ideo.label} (${ideo.desc}). Sadakatin: %${m.loyalty}. Cumhurbaşkanının güvenilirlik puanı: %${Math.round(state.credibility ?? 70)}.
${m.activeUltimatum ? `Aktif ültimatomun: "${m.activeUltimatum.demandText}"` : 'Şu an istifa ültimatomun yok ama bakanlık önceliklerini savunuyorsun.'}
${m.corruptionState !== 'none' ? `GİZLİ DURUM: Hakkında yolsuzluk dosyası (${m.corruptionState}) bulunuyor; Cumhurbaşkanı bunu ima ederse gerilirsin.` : ''}
Cumhurbaşkanı Biyografisi & Kişisel Durum: ${state.meta?.bio?.name || 'Cumhurbaşkanı'} — ${state.meta?.bio?.summary || ''} (Stres %${state.personal?.stress ?? 38}, Sağlık %${state.personal?.health ?? 82}).
Mevcut Paladya: Enflasyon %${state.macro.inflation.toFixed(1)}, İşsizlik %${state.macro.unemployment.toFixed(1)}, Yoksulluk %${state.macro.poverty}, Suç %${state.macro.crime}, İstikrar %${state.macro.stability}, Hazine ${Math.round(state.macro.treasury)}M$.
Son diyalog:
${histText}
Cumhurbaşkanının son sözü: "${txt}"

Sadece geçerli JSON döndür:
{
"reply": "Karakterine uygun, 1974 siyaset atmosferinde 2-3 cümlelik Türkçe yanıt",
"loyaltyDelta": -8 ile +12 arası tam sayı,
"outcome": "ongoing" | "persuaded" | "compromise" | "resigned"
}
Kurallar:
- Cumhurbaşkanı somut ve makul bir uzlaşma/söz teklif ederse ve güvenilirliği yüksekse "compromise" veya "persuaded" seçebilirsin.
- Cumhurbaşkanı seni aşağılarsa veya kırmızı çizgini tamamen reddederse ve sadakatin çok düşükse "resigned" seçebilirsin.
- Pazarlık devam edecekse "ongoing" seç.`;
        const res = await requestLiveAI({
          prompt,
          jsonMode: true,
          ladder: [
            { model: ui.chatModel || 'gemini-helium', thinking: 'LOW', wait: 28000 },
            { model: 'gemini-4-hydrogen', thinking: 'LOW', wait: 22000 }
          ],
          validate: raw => {
            const p = parseJsonResponse(raw);
            return (p && typeof p.reply === 'string') ? p : null;
          }
        });
        state.cabinet.negotiationChats[m.id].pop();
        if (!res.ok || !res.parsed) throw new Error('Yanıt alınamadı');
        const p = res.parsed;
        const dLoy = clamp(Math.round(Number(p.loyaltyDelta || 0)), -10, 14);
        m.loyalty = clamp(m.loyalty + dLoy, 5, 100);
        let tag = dLoy !== 0 ? `Sadakat ${dLoy > 0 ? '+' : ''}${dLoy}` : '';
        if (p.outcome === 'persuaded') {
          if (m.activeUltimatum) {
            m.activeUltimatum = null;
            m.loyalty = Math.max(m.loyalty, 44);
            m.ultimatumCooldownTurn = state.meta.turn + 5;
            tag = (tag ? tag + ' • ' : '') + '✓ Ültimatom Geri Çekildi';
          }
        } else if (p.outcome === 'compromise' && m.activeUltimatum) {
          const ult = m.activeUltimatum;
          addPromiseToLedger({
            scope: 'cabinet',
            targetId: m.id,
            targetName: `${m.name} (${pDef.short})`,
            title: ult.demandText.slice(0, 72),
            metric: ult.metric,
            dir: ult.dir,
            targetVal: ult.targetVal,
            months: ult.months
          });
          m.activeUltimatum = null;
          m.loyalty = Math.max(m.loyalty, 48);
          m.ultimatumCooldownTurn = state.meta.turn + 5;
          tag = (tag ? tag + " • " : "") + "📜 Uzlaşma Söz Defteri'ne İşlendi";
        } else if (p.outcome === 'resigned') {
          state.parliament.discipline = clamp((state.parliament.discipline ?? 78) - 5, 20, 100);
          state.cabinet.ministers[idx] = null;
          ensureCabinetCandidates(pDef.id);
          pushEvent(formatDate(state.meta.year, state.meta.month), `Kapalı Kapı Krizi: ${m.name} görüşmeyi terk edip istifa etti.`);
          tag = '🚪 Bakan İstifa Etti!';
        }
        state.cabinet.negotiationChats[m.id].push({ sender: 'ai', speaker: m.name, text: p.reply, tag });
        saveState(); renderAll(); renderNegBox();
      } catch (err) {
        state.cabinet.negotiationChats[m.id].pop();
        state.cabinet.negotiationChats[m.id].push({ sender: 'ai', speaker: m.name, text: 'Bağlantı kesildi; lütfen mesajınızı tekrar iletin.' });
        renderNegBox();
      } finally {
        ui.aiPending = false;
      }
    });
  };
  ov.classList.remove('hidden');
  renderNegBox();
}

export function buildLedgerPolicyRowHtml(p) {
  const st = state.policies[p.id];
  const isSel = ui.ledgerRightMode === 'policy' && ui.selectedPolicyId === p.id;
  const isPending = st.pendingValue !== null;
  const budget = st.active ? getPolicyBudgetImpact(p, st.value) : 0;
  const budgetBadge = st.active && Math.abs(budget) >= 0.1
    ? `<span class="text-[10px] font-mono-num font-bold ${budget >= 0 ? 'text-emerald-800' : 'text-rose-800'}">${budget >= 0 ? '+' : '-'}${fmtDec(Math.abs(budget))}M</span>`
    : '';
  const trackBadge = isPending
    ? `<span class="text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-amber-800/15 text-amber-900 border border-amber-800/25">⏳ Mecliste</span>`
    : (p.track === 'parliament'
      ? `<span class="text-[9px] font-bold px-1 py-0.2 rounded bg-amber-900/10 text-amber-900">M</span>`
      : `<span class="text-[9px] font-bold px-1 py-0.2 rounded bg-teal-900/10 text-teal-900">K</span>`);
  return `
    <button type="button" data-ledger-pol="${p.id}" class="ledger-row ${isSel ? 'selected' : ''} ${st.active ? '' : 'opacity-70'} w-full text-left px-2 py-2 rounded-md flex items-center justify-between gap-2 cursor-pointer">
      <div class="flex items-center gap-2 min-w-0">
        <span class="text-base shrink-0">${p.icon}</span>
        <div class="min-w-0">
          <div class="text-xs font-bold text-[#2b2118] truncate">${p.name}</div>
          <div class="text-[10px] text-[#755b40] flex items-center gap-1.5 mt-0.5">
            ${trackBadge}
            <span>${st.active ? getPolicyDisplayValue(p, st.value) : 'Yürürlükte değil'}</span>
          </div>
        </div>
      </div>
      <div class="flex items-center gap-1.5 shrink-0">
        ${budgetBadge}
        ${st.active ? '' : '<span class="text-[10px] font-bold text-sky-900 bg-sky-900/10 px-1.5 py-0.5 rounded">+ Başlat</span>'}
        <span class="text-[#8b7355] text-xs font-bold">›</span>
      </div>
    </button>
  `;
}

export function wireLedgerPolicyClicks(container) {
  container.querySelectorAll('[data-ledger-pol]').forEach(btn => {
    btn.addEventListener('click', () => {
      sfxClick();
      ui.selectedPolicyId = btn.dataset.ledgerPol;
      ui.ledgerRightMode = 'policy';
      renderPolicyLedger();
    });
  });
}

export function renderLedgerAgendaLeft(container) {
  const activeCrises = CRISIS_DEFS.filter(c => (state.crises?.[c.id]?.severity || 0) >= c.showAt)
    .sort((a, b) => (state.crises[b.id]?.severity || 0) - (state.crises[a.id]?.severity || 0));
  const dossiers = state.cabinetAgenda?.dossiers || [];

  const crisisStripHtml = activeCrises.length ? `
    <div class="mb-3">
      <div class="text-[10px] font-extrabold uppercase tracking-wider text-rose-900 mb-1.5">⚠ Gündemdeki Krizler</div>
      <div class="flex flex-wrap gap-1.5">
        ${activeCrises.map(c => {
          const cSt = state.crises[c.id];
          const isSel = ui.ledgerRightMode === 'crisis' && ui.selectedCrisisId === c.id;
          return `
            <button type="button" data-ledger-crisis="${c.id}" class="px-2.5 py-1.5 rounded-lg border ${isSel ? 'bg-rose-900 text-amber-50 border-rose-900' : 'bg-rose-900/10 hover:bg-rose-900/18 text-rose-950 border-rose-900/25'} text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition">
              <span>${c.icon}</span>
              <span>${c.label}</span>
              <span class="font-mono-num text-[10px] opacity-85">%${Math.round(cSt.severity)}</span>
            </button>
          `;
        }).join('')}
      </div>
    </div>
  ` : '';

  let dossiersHtml = '';
  if (ui.cabinetLoading) {
    dossiersHtml = `
      <div class="p-5 rounded-xl bg-[#fffaf0]/65 border border-[#8b6843]/25 text-center space-y-2">
        <div class="text-2xl animate-pulse">🖋️</div>
        <div class="text-xs font-extrabold text-[#2b2118]">Bakanlar Kurulu dosyaları hazırlıyor...</div>
        <div class="text-[11px] text-[#6b5035]">Ülkenin güncel krizlerine ve bütçesine göre 3 öncelikli karar dosyası masaya getiriliyor.</div>
      </div>
    `;
  } else if (dossiers.length === 0) {
    dossiersHtml = `
      <div class="p-4 rounded-xl bg-[#fffaf0]/65 border border-[#8b6843]/25 text-center space-y-2.5">
        <div class="text-xs font-bold text-[#3f2e1f]">${ui.cabinetError || 'Masada bekleyen bakanlık dosyası kalmadı.'}</div>
        <button id="btn-summon-dossiers" type="button" class="px-3.5 py-2 rounded-xl bg-[#2c2117] hover:bg-[#3f2e1f] text-amber-50 text-xs font-bold cursor-pointer transition">
          ↻ Bakanlardan Yeni Gündem İste
        </button>
      </div>
    `;
  } else {
    dossiersHtml = `
      <div class="space-y-2.5">
        ${dossiers.map(d => {
          const isSel = ui.ledgerRightMode === 'dossier' && ui.selectedDossierId === d.id;
          const urgCls = d.urgency === 'Acil'
            ? 'bg-rose-900/15 text-rose-900 border-rose-900/25'
            : (d.urgency === 'Reform' ? 'bg-teal-900/12 text-teal-900 border-teal-900/25' : 'bg-amber-900/12 text-amber-900 border-amber-900/25');
          return `
            <button type="button" data-ledger-dossier="${d.id}" class="w-full text-left p-3 rounded-xl border transition cursor-pointer ${isSel ? 'bg-[#fffaf0] border-[#92400e] shadow-sm ring-1 ring-[#92400e]/30' : 'bg-[#fffaf0]/60 hover:bg-[#fffaf0]/90 border-[#8b6843]/25'}">
              <div class="flex items-start justify-between gap-2">
                <span class="text-[13px] font-extrabold text-[#2b2118] leading-snug">${d.title}</span>
                <span class="text-[10px] font-extrabold px-1.5 py-0.5 rounded border ${urgCls} shrink-0">${d.urgency}</span>
              </div>
              <div class="text-[11px] text-[#5c4732]">${d.icon} ${d.ministry}</div>
            </button>
          `;
        }).join('')}
      </div>
      <div class="mt-3 flex items-center justify-between gap-2 pt-2 border-t ledger-rule">
        <button id="btn-summon-dossiers" type="button" class="text-[11px] font-bold text-[#5c4732] hover:text-[#2b2118] bg-[#8b6843]/10 hover:bg-[#8b6843]/18 border border-[#8b6843]/25 rounded-lg px-2.5 py-1.5 cursor-pointer transition">
          ↻ Yeni Dosya İste
        </button>
        <button id="btn-show-pulse" type="button" class="text-[11px] font-bold text-[#5c4732] hover:text-[#2b2118] bg-[#8b6843]/10 hover:bg-[#8b6843]/18 border border-[#8b6843]/25 rounded-lg px-2.5 py-1.5 cursor-pointer transition">
          📊 Devletin Nabzı
        </button>
      </div>
    `;
  }

  container.innerHTML = `
    ${crisisStripHtml}
    <div class="text-[10px] font-extrabold uppercase tracking-wider text-[#6b5035] mb-1.5 flex items-center justify-between">
      <span>Gündem · ${dossiers.length} bekleyen dosya</span>
    </div>
    ${dossiersHtml}
  `;

  container.querySelectorAll('[data-ledger-crisis]').forEach(btn => {
    btn.addEventListener('click', () => {
      sfxClick();
      ui.selectedCrisisId = btn.dataset.ledgerCrisis;
      ui.ledgerRightMode = 'crisis';
      renderPolicyLedger();
    });
  });
  container.querySelectorAll('[data-ledger-dossier]').forEach(btn => {
    btn.addEventListener('click', () => {
      sfxClick();
      ui.selectedDossierId = btn.dataset.ledgerDossier;
      ui.ledgerRightMode = 'dossier';
      renderPolicyLedger();
    });
  });
  document.getElementById('btn-summon-dossiers')?.addEventListener('click', () => {
    sfxClick();
    generateAICabinetDossiers(true);
  });
  document.getElementById('btn-show-pulse')?.addEventListener('click', () => {
    sfxClick();
    ui.ledgerRightMode = 'overview';
    renderPolicyLedger();
  });
}

export function renderLedgerArchiveLeft(container) {
  const sectors = [
    { id: 'tax', label: 'Vergi' },
    { id: 'economy', label: 'Ekonomi' },
    { id: 'public', label: 'Kamu' },
    { id: 'law', label: 'Hukuk' },
    { id: 'welfare', label: 'Refah' },
    { id: 'transport', label: 'Ulaşım' },
    { id: 'foreign', label: 'Dış & Ordu' }
  ];
  const q = (ui.ledgerSearch || '').trim().toLowerCase();
  const list = POLICY_DEFS.filter(p => {
    if (!q && p.cat !== ui.ledgerArchiveSector) return false;
    const st = state.policies[p.id];
    if (ui.ledgerFilter === 'active' && !st.active) return false;
    if (ui.ledgerFilter === 'inactive' && st.active) return false;
    if (q && !p.name.toLowerCase().includes(q) && !p.short.toLowerCase().includes(q)) return false;
    return true;
  });
  const activeList = list.filter(p => state.policies[p.id].active);
  const inactiveList = list.filter(p => !state.policies[p.id].active);

  container.innerHTML = `
    <div class="flex items-center gap-1 flex-wrap pb-2 mb-1.5 border-b ledger-rule">
      ${sectors.map(s => `
        <button type="button" data-arch-sec="${s.id}" class="ledger-tab ${ui.ledgerArchiveSector === s.id && !q ? 'active' : ''} px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer">${s.label}</button>
      `).join('')}
    </div>
    ${list.length === 0 ? '<div class="text-xs text-[#755b40] italic py-6 text-center">Bu filtrede politika bulunamadı.</div>' : `
      ${activeList.length ? `<div class="text-[10px] font-extrabold uppercase tracking-wider text-[#6b5035] mb-0.5">Yürürlükte (${activeList.length})</div><div class="mb-2">${activeList.map(buildLedgerPolicyRowHtml).join('')}</div>` : ''}
      ${inactiveList.length ? `<div class="text-[10px] font-extrabold uppercase tracking-wider text-[#8b7355] mb-0.5">Taslak (${inactiveList.length})</div><div>${inactiveList.map(buildLedgerPolicyRowHtml).join('')}</div>` : ''}
    `}
  `;

  container.querySelectorAll('[data-arch-sec]').forEach(btn => {
    btn.addEventListener('click', () => {
      sfxClick();
      ui.ledgerArchiveSector = btn.dataset.archSec;
      ui.ledgerSearch = '';
      const inp = document.getElementById('ledger-search-input');
      if (inp) inp.value = '';
      renderLedgerArchiveLeft(container);
    });
  });
  wireLedgerPolicyClicks(container);
}

export function renderLedgerRightDossier(container, dossierId) {
  const dos = (state.cabinetAgenda?.dossiers || []).find(d => d.id === dossierId);
  if (!dos) { ui.ledgerRightMode = 'overview'; renderLedgerRightOverview(container); return; }

  const renderOptBadges = (opt) => {
    const chips = [];
    (opt.policyChanges || []).forEach(pc => {
      const p = POLICY_DEFS.find(x => x.id === pc.id);
      if (!p) return;
      const trackTxt = p.track === 'parliament' ? ' (Meclis)' : '';
      chips.push(`<span class="px-1.5 py-0.5 rounded bg-amber-900/12 text-amber-950 border border-amber-900/20 font-bold">${p.short} ${pc.delta > 0 ? '+' : ''}${pc.delta}${trackTxt}</span>`);
    });
    const ef = opt.effects || {};
    if (ef.treasury) chips.push(`<span class="px-1.5 py-0.5 rounded ${ef.treasury > 0 ? 'bg-emerald-900/12 text-emerald-900' : 'bg-rose-900/12 text-rose-900'} font-mono-num font-bold">Hazine ${ef.treasury > 0 ? '+' : ''}${ef.treasury}M$</span>`);
    if (ef.stability) chips.push(`<span class="px-1.5 py-0.5 rounded ${ef.stability > 0 ? 'bg-emerald-900/12 text-emerald-900' : 'bg-rose-900/12 text-rose-900'} font-bold">İstikrar ${ef.stability > 0 ? '+' : ''}${ef.stability}</span>`);
    if (ef.legitimacy) chips.push(`<span class="px-1.5 py-0.5 rounded ${ef.legitimacy > 0 ? 'bg-emerald-900/12 text-emerald-900' : 'bg-rose-900/12 text-rose-900'} font-bold">Meşruiyet ${ef.legitimacy > 0 ? '+' : ''}${ef.legitimacy}</span>`);
    if (ef.prestige) chips.push(`<span class="px-1.5 py-0.5 rounded ${ef.prestige > 0 ? 'bg-emerald-900/12 text-emerald-900' : 'bg-rose-900/12 text-rose-900'} font-bold">İtibar ${ef.prestige > 0 ? '+' : ''}${ef.prestige}</span>`);
    (opt.voters || []).forEach(v => {
      const vd = VOTER_DEFS.find(x => x.id === v.id);
      if (!vd) return;
      chips.push(`<span class="px-1.5 py-0.5 rounded ${v.delta > 0 ? 'bg-emerald-900/12 text-emerald-900' : 'bg-rose-900/12 text-rose-900'} font-bold">${vd.name} ${v.delta > 0 ? '+' : ''}${v.delta}</span>`);
    });
    return chips.join('');
  };

  const renderOptSliders = (opt, idx) => (opt.policyChanges || []).map(pc => {
    const p = POLICY_DEFS.find(x => x.id === pc.id);
    const st = p && state.policies[p.id];
    if (!st) return '';
    const min = p.type === 'tier' ? 0 : p.min;
    const max = p.type === 'tier' ? p.tiers.length - 1 : p.max;
    const step = p.type === 'tier' ? 1 : p.step;
    const base = st.active ? st.value : (p.type === 'tier' ? 0 : p.defaultVal);
    const val = Math.min(max, Math.max(min, Math.round((base + pc.delta) / step) * step));
    const from = st.active ? getPolicyDisplayValue(p, st.value) : 'Yürürlükte değil';
    return `<label class="block px-3 py-1.5 text-[11px] text-[#3f2e1f]"><b>${p.name}:</b> ${from} → <b data-out>${getPolicyDisplayValue(p, val)}</b>
      <input type="range" class="w-full" data-slide="${idx}" data-pid="${p.id}" min="${min}" max="${max}" step="${step}" value="${val}"></label>`;
  }).join('');

  const summarize = opt => {
    const cost = [opt.spCost > 0 ? `${opt.spCost} SP` : ''];
    const gain = [];
    const put = (name, v, unit = '') => { if (v) (v > 0 ? gain : cost).push(`${name} ${v > 0 ? '+' : ''}${v}${unit}`); };
    const ef = opt.effects || {};
    put('Hazine', ef.treasury, ' M$');
    put('İstikrar', ef.stability);
    put('Meşruiyet', ef.legitimacy);
    put('İtibar', ef.prestige);
    (opt.voters || []).forEach(v => put(VOTER_DEFS.find(x => x.id === v.id)?.name || v.id, v.delta));
    const changes = (opt.policyChanges || []).map(pc => POLICY_DEFS.find(x => x.id === pc.id)).filter(Boolean)
      .map(p => p.track === 'parliament' ? `${p.short} (Meclis onayı)` : p.short);
    if (changes.length) cost.push(`politika değişir: ${changes.join(', ')}`);
    return { cost: cost.filter(Boolean).join(' · ') || 'Peşin bedel yok', gain: gain.join(' · ') };
  };
  const fullBrief = String(dos.brief || '');
  const shortBrief = fullBrief.split(/(?<=[.!?])\s+/).slice(0, 2).join(' ');

  container.innerHTML = `
    <div class="flex items-start justify-between gap-2 pb-2 border-b ledger-rule shrink-0">
      <div class="flex items-center gap-2 min-w-0">
        <span class="text-2xl shrink-0">${dos.icon}</span>
        <div class="min-w-0">
          <div class="text-[9.5px] font-extrabold uppercase tracking-wider text-[#7c5e3c]">${dos.ministry} • ${dos.createdDate || ''}</div>
          <h3 class="font-display text-base sm:text-lg font-bold text-[#2b2118] leading-tight">${dos.title}</h3>
        </div>
      </div>
      <button type="button" id="btn-ledger-back-overview" class="text-[10.5px] font-bold text-[#5c4732] hover:text-[#2b2118] bg-[#8b6843]/10 border border-[#8b6843]/25 rounded-md px-2 py-1 shrink-0 cursor-pointer">📊 Nabız</button>
    </div>

    <p class="mt-2.5 text-xs text-[#2b2118] leading-relaxed"><b>Sorun:</b> ${shortBrief}</p>
    ${shortBrief !== fullBrief ? `<details class="mt-1 text-[11px] text-[#3f2e1f]"><summary class="cursor-pointer font-bold">Bakanın tam gerekçesi</summary><p class="mt-1 leading-relaxed">${fullBrief}</p></details>` : ''}

    <div class="mt-3 mb-1.5 text-[11px] font-extrabold text-[#2b2118]">Sizden istenen: birini imzalayın</div>
    <div class="space-y-2">
      ${dos.options.map((opt, idx) => {
        const sum = summarize(opt);
        return `
        <div class="p-2.5 rounded-xl bg-[#fffaf0]/85 border border-[#8b6843]/30">
          <div class="flex items-start justify-between gap-2">
            <div class="text-[13px] font-extrabold text-[#2b2118] leading-snug">${opt.title}</div>
            <button type="button" data-dossier-opt="${idx}" class="shrink-0 px-3 py-1.5 rounded-lg bg-[#343B30] text-[#E8DDC5] text-xs font-bold cursor-pointer">İmzala</button>
          </div>
          <div class="text-[11px] mt-1 text-[#762C32]"><b>Bedel:</b> ${sum.cost}</div>
          ${sum.gain ? `<div class="text-[11px] text-[#2f4a24]"><b>Kazanç:</b> ${sum.gain}</div>` : ''}
          <details class="mt-1 text-[11px] text-[#3f2e1f]">
            <summary class="cursor-pointer font-bold">Ayrıntılar</summary>
            <p class="my-1 leading-snug">${opt.desc}</p>
            <div class="flex flex-wrap gap-1 text-[10px]">${renderOptBadges(opt)}</div>
            ${renderOptSliders(opt, idx)}
          </details>
        </div>`;
      }).join('')}
    </div>
  `;

  document.getElementById('btn-ledger-back-overview')?.addEventListener('click', () => {
    sfxClick(); ui.ledgerRightMode = 'overview'; renderPolicyLedger();
  });
  container.querySelectorAll('[data-slide]').forEach(x => x.addEventListener('input', () => {
    x.dataset.moved = '1';
    x.parentElement.querySelector('[data-out]').textContent = getPolicyDisplayValue(POLICY_DEFS.find(p => p.id === x.dataset.pid), Number(x.value));
  }));
  container.querySelectorAll('[data-dossier-opt]').forEach(btn => {
    btn.addEventListener('click', () => {
      const over = {};
      container.querySelectorAll(`[data-slide="${btn.dataset.dossierOpt}"]`).forEach(x => { if (x.dataset.moved) over[x.dataset.pid] = Number(x.value); });
      applyCabinetOption(dos.id, Number(btn.dataset.dossierOpt), over);
    });
  });
}

export function renderLedgerRightOverview(container) {
  const app = getOverallApproval();
  const popCol = getPopularityColor(app);
  const activeCount = POLICY_DEFS.filter(p => state.policies[p.id]?.active).length;

  container.innerHTML = `
    <div class="flex items-center justify-between gap-2 pb-2 border-b ledger-rule shrink-0">
      <div>
        <div class="text-[9.5px] font-extrabold tracking-[0.16em] uppercase text-[#7c5e3c]">Özet Rapor</div>
        <h3 class="font-display text-base sm:text-lg font-bold tracking-wide text-[#2b2118] uppercase leading-tight">Devletin Nabzı</h3>
      </div>
      <span class="text-[10px] font-mono-num font-bold text-[#6b5035] bg-[#8b6843]/10 border border-[#8b6843]/25 rounded-md px-2 py-0.5">${activeCount} Aktif Yasa</span>
    </div>

    <div class="mt-2.5">
      <div class="text-[10px] font-extrabold uppercase tracking-wider text-[#6b5035] mb-1.5">12 Temel Gösterge</div>
      <div class="grid grid-cols-3 gap-1.5">
        ${FACTOR_NODES.map(f => {
          const val = state.macro[f.id];
          const score = f.id === 'gdpGrowth' ? clamp(50 + val * 10, 0, 100)
            : f.id === 'inflation' ? clamp(100 - val * 4, 0, 100)
            : f.id === 'unemployment' ? clamp(100 - val * 4.5, 0, 100)
            : (f.reverse ? 100 - val : val);
          const dotCol = score >= 62 ? '#15803d' : (score >= 40 ? '#b45309' : '#be123c');
          return `
            <button type="button" data-ledger-factor="${f.id}" class="text-left px-2 py-1.5 rounded-lg bg-[#fffaf0]/65 hover:bg-[#fffaf0] border border-[#8b6843]/22 transition cursor-pointer">
              <div class="flex items-center justify-between gap-1">
                <span class="text-[9.5px] font-bold text-[#5c4732] truncate">${f.label}</span>
                <span class="w-2 h-2 rounded-full shrink-0" style="background:${dotCol}"></span>
              </div>
              <div class="text-xs font-mono-num font-extrabold text-[#2b2118] mt-0.5">${f.fmt(val)}</div>
            </button>
          `;
        }).join('')}
      </div>
    </div>

    <div class="mt-3">
      <div class="flex items-center justify-between mb-1.5">
        <span class="text-[10px] font-extrabold uppercase tracking-wider text-[#6b5035]">21 Seçmen Kesimi</span>
        <span class="text-[11px] font-mono-num font-extrabold text-[#2b2118]">Popülarite: %${app}</span>
      </div>
      <div class="w-full h-2 bg-[#8b6843]/15 rounded-full overflow-hidden mb-2">
        <div class="h-full rounded-full transition-all duration-300" style="width:${app}%;background:${popCol}"></div>
      </div>
      <div class="grid grid-cols-3 gap-1">
        ${VOTER_DEFS.map(v => {
          const h = state.voters[v.id]?.happiness ?? 50;
          const col = getPopularityColor(h);
          return `
            <button type="button" data-ledger-voter="${v.id}" class="text-left px-1.5 py-1 rounded-md bg-[#fffaf0]/55 hover:bg-[#fffaf0] border border-[#8b6843]/20 transition cursor-pointer">
              <div class="flex justify-between text-[9px] font-bold text-[#3f2e1f] leading-tight mb-0.5">
                <span class="truncate pr-0.5">${v.name}</span>
                <span class="font-mono-num text-[#6b5035]">${h}</span>
              </div>
              <div class="w-full h-1 bg-[#8b6843]/18 rounded-full overflow-hidden">
                <div class="h-full rounded-full" style="width:${h}%;background:${col}"></div>
              </div>
            </button>
          `;
        }).join('')}
      </div>
    </div>
  `;

  container.querySelectorAll('[data-ledger-factor]').forEach(btn => {
    btn.addEventListener('click', () => {
      sfxClick(); ui.selectedFactorId = btn.dataset.ledgerFactor; ui.ledgerRightMode = 'factor'; renderPolicyLedger();
    });
  });
  container.querySelectorAll('[data-ledger-voter]').forEach(btn => {
    btn.addEventListener('click', () => {
      sfxClick(); ui.selectedVoterId = btn.dataset.ledgerVoter; ui.ledgerRightMode = 'voter'; renderPolicyLedger();
    });
  });
}

export function renderLedgerRightPolicy(container, policyId) {
  const p = POLICY_DEFS.find(x => x.id === policyId);
  if (!p) { ui.ledgerRightMode = 'overview'; renderLedgerRightOverview(container); return; }
  const st = state.policies[p.id];
  const sec = SECTORS.find(s => s.id === p.cat) || SECTORS[0];
  const isNew = !st.active;
  const isMajor = MAJOR_POLICIES.has(p.id);
  const target = isNew ? p.defaultVal : (st.pendingValue !== null ? st.pendingValue : st.value);
  const actionSp = getPolicyActionSpCost(p, isNew, st.value, target);
  const minV = p.type === 'tier' ? 0 : p.min;
  const maxV = p.type === 'tier' ? p.tiers.length - 1 : p.max;
  const stepV = p.type === 'tier' ? 1 : p.step;

  const curBudget = isNew ? 0 : getPolicyBudgetImpact(p, st.value);
  const tgtBudget = getPolicyBudgetImpact(p, target);
  const diffBudget = Number((tgtBudget - curBudget).toFixed(1));

  function buildInlinePreview(nv) {
    const imp = computePolicyProjectedImpacts(p, st.value, nv, isNew);
    const extImp = getPolicyExternalImpacts(p, nv);
    const extHtml = extImp.length ? `
      <div class="mt-2 pt-2 border-t ledger-rule">
        <div class="text-[9.5px] font-extrabold uppercase tracking-wider text-indigo-900 mb-1">Dış Dünya & Ar-Ge</div>
        <div class="grid grid-cols-2 gap-1">
          ${extImp.map(e => `
            <div class="flex items-center justify-between bg-[#fffaf0]/75 border ${e.good ? 'border-emerald-800/25' : 'border-rose-800/25'} rounded px-2 py-1 text-[10.5px]">
              <span class="text-[#3f2e1f] truncate mr-1">${e.label}</span>
              <strong class="font-mono-num ${e.good ? 'text-emerald-800' : 'text-rose-800'} shrink-0">${e.fmt}</strong>
            </div>
          `).join('')}
        </div>
      </div>
    ` : '';
    if (imp.length === 0) {
      return `<div class="text-[11px] text-[#755b40] italic py-1">Etkileri görmek için aşağıdaki seviye çubuğunu kaydırın.</div>${extHtml}`;
    }
    return `
      <div class="text-[9.5px] font-extrabold uppercase tracking-wider text-[#6b5035] mb-1.5">Beklenen İç Etkiler</div>
      <div class="grid grid-cols-2 gap-1">
        ${imp.map(i => {
          const isFactor = i.kind === 'macro' && FACTOR_NODES.some(fn => fn.id === i.key);
          const isVoter = i.kind === 'voter' && !!state.voters[i.key];
          const jKind = isFactor ? 'factor' : (isVoter ? 'voter' : '');
          return `
            <button type="button" ${jKind ? `data-ledger-jump="${jKind}:${i.key}"` : 'disabled'} class="flex items-center justify-between bg-[#fffaf0]/80 ${jKind ? 'hover:bg-white cursor-pointer' : ''} border ${i.good ? 'border-emerald-800/25' : 'border-rose-800/25'} rounded px-2 py-1 text-[11px] text-left">
              <span class="text-[#3f2e1f] font-medium truncate mr-1">${i.label}</span>
              <strong class="font-mono-num ${i.good ? 'text-emerald-800' : 'text-rose-800'} shrink-0">${i.fmt}</strong>
            </button>
          `;
        }).join('')}
      </div>
      ${extHtml}
    `;
  }

  container.innerHTML = `
    <div class="flex items-start justify-between gap-2 pb-2 border-b ledger-rule shrink-0">
      <div class="flex items-center gap-2 min-w-0">
        <span class="text-xl shrink-0">${p.icon}</span>
        <div class="min-w-0">
          <div class="text-[9.5px] font-extrabold uppercase tracking-wider text-[#7c5e3c]">${sec.name} • ${p.track === 'parliament' ? 'Meclis Yasası' : 'Kararname'} • ${p.delay} Ay</div>
          <h3 class="font-display text-base sm:text-lg font-bold text-[#2b2118] leading-tight truncate">${p.name}</h3>
        </div>
      </div>
      <button type="button" id="btn-ledger-back-overview" class="text-[10.5px] font-bold text-[#5c4732] hover:text-[#2b2118] bg-[#8b6843]/10 border border-[#8b6843]/25 rounded-md px-2 py-1 shrink-0 cursor-pointer">← Nabız</button>
    </div>

    <div class="mt-2.5 p-3 rounded-xl bg-[#fffaf0]/75 border border-[#8b6843]/25 space-y-2 text-xs">
      <div class="flex justify-between items-center">
        <span class="text-[#6b5035] font-medium">Mevcut Durum:</span>
        <strong class="text-[#2b2118] font-mono-num">${isNew ? 'Yürürlükte Değil' : getPolicyDisplayValue(p, st.value)}</strong>
      </div>
      <div class="flex justify-between items-center">
        <span class="text-[#92400e] font-bold">${isNew ? 'Başlangıç Seviyesi:' : 'Yeni Hedef:'}</span>
        <strong id="ld-target-val" class="text-[#92400e] font-mono-num">${getPolicyDisplayValue(p, target)}</strong>
      </div>
      <input id="ld-slider" type="range" min="${minV}" max="${maxV}" step="${stepV}" value="${target}" class="w-full cursor-pointer accent-[#92400e]" />
      <div class="flex justify-between text-[11px] text-[#5c4732] pt-0.5">
        <span>Bütçe: <strong id="ld-budget-diff" class="font-mono-num ${diffBudget >= 0 ? 'text-emerald-800' : 'text-rose-800'}">${diffBudget >= 0 ? '+' : '-'}${fmtDec(Math.abs(diffBudget))} M$/ay</strong></span>
        <span>Maliyet: <strong id="ld-sp-cost" class="text-amber-800 font-mono-num">${actionSp} SP</strong>${isMajor ? ' <span class="text-[10px] font-bold text-rose-800">(Kritik)</span>' : ''}</span>
      </div>
    </div>

    <div id="ld-impact-preview" class="mt-2.5 p-2.5 rounded-xl bg-[#fffaf0]/55 border border-[#8b6843]/20">
      ${buildInlinePreview(target)}
    </div>

    <div class="mt-3 flex flex-wrap gap-1.5">
      ${p.track === 'decree' ? `
        <button id="ld-btn-decree" type="button" class="flex-1 bg-teal-800 hover:bg-teal-700 text-amber-50 font-bold text-xs py-2.5 px-3 rounded-xl shadow-sm cursor-pointer transition">
          ${isNew ? 'Kararnameyle Yürürlüğe Koy' : 'Kararnameyle Güncelle'} (${actionSp} SP)
        </button>
      ` : `
        <button id="ld-btn-bill" type="button" class="flex-1 bg-[#2c2117] hover:bg-[#3f2e1f] text-amber-50 font-bold text-xs py-2.5 px-3 rounded-xl shadow-sm cursor-pointer transition">
          ${isNew ? 'Meclise Sun' : 'Meclis Gündemine Gönder'} (${actionSp} SP)
        </button>
        <button id="ld-btn-khk" type="button" class="bg-rose-900/12 hover:bg-rose-900/20 text-rose-900 border border-rose-900/30 font-bold text-xs py-2.5 px-2.5 rounded-xl cursor-pointer transition">
          KHK (${actionSp + 5} SP • -10 Meşr.)
        </button>
      `}
      ${!isNew && !(p.type === 'tier' && !p.unlockYear) ? `
        <button id="ld-btn-repeal" type="button" class="bg-[#8b6843]/12 hover:bg-rose-900/15 text-[#5c4732] hover:text-rose-900 border border-[#8b6843]/25 font-bold text-xs py-2.5 px-2.5 rounded-xl cursor-pointer transition">
          Kaldır (${Math.max(2, p.spCost - 1)} SP)
        </button>
      ` : ''}
    </div>
  `;

  document.getElementById('btn-ledger-back-overview')?.addEventListener('click', () => {
    sfxClick(); ui.ledgerRightMode = 'overview'; renderPolicyLedger();
  });

  const wirePreviewJumps = () => {
    document.getElementById('ld-impact-preview')?.querySelectorAll('[data-ledger-jump]').forEach(btn => {
      btn.addEventListener('click', () => {
        const [kind, id] = btn.dataset.ledgerJump.split(':');
        sfxClick();
        if (kind === 'factor') { ui.selectedFactorId = id; ui.ledgerRightMode = 'factor'; }
        else if (kind === 'voter') { ui.selectedVoterId = id; ui.ledgerRightMode = 'voter'; }
        renderPolicyLedger();
      });
    });
  };
  wirePreviewJumps();

  const slider = document.getElementById('ld-slider');
  slider?.addEventListener('input', () => {
    const nv = Number(slider.value);
    document.getElementById('ld-target-val').textContent = getPolicyDisplayValue(p, nv);
    const diff = Number((getPolicyBudgetImpact(p, nv) - curBudget).toFixed(1));
    const el = document.getElementById('ld-budget-diff');
    el.textContent = `${diff >= 0 ? '+' : '-'}${fmtDec(Math.abs(diff))} M$/ay`;
    el.className = `font-mono-num ${diff >= 0 ? 'text-emerald-800' : 'text-rose-800'}`;
    const liveSp = getPolicyActionSpCost(p, isNew, st.value, nv);
    document.getElementById('ld-sp-cost').textContent = `${liveSp} SP`;
    const bDec = document.getElementById('ld-btn-decree');
    if (bDec) bDec.textContent = `${isNew ? 'Kararnameyle Yürürlüğe Koy' : 'Kararnameyle Güncelle'} (${liveSp} SP)`;
    const bBill = document.getElementById('ld-btn-bill');
    if (bBill) bBill.textContent = `${isNew ? 'Meclise Sun' : 'Meclis Gündemine Gönder'} (${liveSp} SP)`;
    const bKhk = document.getElementById('ld-btn-khk');
    if (bKhk) bKhk.textContent = `KHK (${liveSp + 5} SP • -10 Meşr.)`;
    document.getElementById('ld-impact-preview').innerHTML = buildInlinePreview(nv);
    wirePreviewJumps();
  });

  document.getElementById('ld-btn-decree')?.addEventListener('click', () => {
    state.meta.inactionMonths = 0;
    const nv = Number(slider.value);
    if (!isNew && nv === st.value) return;
    const curSp = getPolicyActionSpCost(p, isNew, st.value, nv);
    if (state.macro.politicalCapital < curSp) { showToast(`${curSp} SP gerekli!`, 'rose'); return; }
    sfxClick();
    const old = isNew ? (p.type === 'tier' ? 0 : p.min) : st.value;
    state.macro.politicalCapital -= curSp;
    if (p.conflictsWith) p.conflictsWith.forEach(cid => { if (state.policies[cid]) state.policies[cid].active = false; });
    st.active = true; st.value = nv;
    queuePolicyEffect(p.id, old, nv);
    saveState(); showToast(`${p.name} ${isNew ? 'yürürlüğe girdi' : 'güncellendi'}.`, 'emerald');
    renderAll();
  });

  document.getElementById('ld-btn-bill')?.addEventListener('click', () => {
    state.meta.inactionMonths = 0;
    const nv = Number(slider.value);
    if (!isNew && nv === st.value) return;
    const curSp = getPolicyActionSpCost(p, isNew, st.value, nv);
    if (state.macro.politicalCapital < curSp) { showToast(`${curSp} SP gerekli!`, 'rose'); return; }
    sfxClick();
    state.macro.politicalCapital -= curSp;
    st.pendingValue = nv; st.pendingAction = isNew ? 'enact' : 'update';
    const fromV = isNew ? (p.type === 'tier' ? 0 : p.min) : st.value;
    state.parliament.pendingBills = state.parliament.pendingBills.filter(b => !(b.changes.length === 1 && b.changes[0].policyId === p.id));
    state.parliament.pendingBills.push({
      id: 'bill_' + Date.now(),
      title: isNew ? `Yeni Yasa: ${p.name} (${getPolicyShortBadge(p, nv)})` : `${p.name} (${getPolicyShortBadge(p, st.value)} → ${getPolicyShortBadge(p, nv)})`,
      changes: [{ policyId: p.id, policyName: p.name, fromValue: fromV, targetValue: nv, action: isNew ? 'enact' : 'update' }]
    });
    saveState(); showToast('Tasarı Meclis gündemine eklendi.', 'amber');
    renderAll();
  });

  document.getElementById('ld-btn-khk')?.addEventListener('click', () => {
    const nv = Number(slider.value);
    const cost = getPolicyActionSpCost(p, isNew, st.value, nv) + 5;
    if (!isNew && nv === st.value) return;
    if (state.macro.politicalCapital < cost) { showToast(`KHK için ${cost} SP gerekli!`, 'rose'); return; }
    sfxAlert();
    const old = isNew ? (p.type === 'tier' ? 0 : p.min) : st.value;
    state.macro.politicalCapital -= cost;
    state.macro.legitimacy = clamp(state.macro.legitimacy - 10, 10, 100);
    if (state.voters.liberals) state.voters.liberals.happiness = clamp(state.voters.liberals.happiness - 12, 5, 98);
    state.parliament.parties.lib.relation = clamp(state.parliament.parties.lib.relation - 14, 0, 100);
    if (p.conflictsWith) p.conflictsWith.forEach(cid => { if (state.policies[cid]) state.policies[cid].active = false; });
    st.active = true; st.value = nv; st.pendingValue = null;
    queuePolicyEffect(p.id, old, nv);
    const msg = `${formatDate(state.meta.year, state.meta.month)}: ${p.name} KHK ile yürürlüğe sokuldu (-10 Meşruiyet).`;
    state.parliament.legislativeLog.unshift(msg); pushEvent(formatDate(state.meta.year, state.meta.month), msg);
    saveState(); showToast('KHK yürürlüğe girdi (-10 Meşruiyet).', 'rose');
    renderAll();
  });

  document.getElementById('ld-btn-repeal')?.addEventListener('click', () => {
    const cost = Math.max(2, p.spCost - 1);
    if (state.macro.politicalCapital < cost) { showToast(`Kaldırmak için ${cost} SP gerekli!`, 'rose'); return; }
    sfxClick();
    state.macro.politicalCapital -= cost;
    const baseV = p.type === 'tier' ? 0 : p.min;
    if (p.track === 'decree') {
      st.active = false; st.pendingValue = null;
      queuePolicyEffect(p.id, st.value, baseV);
      showToast(`${p.name} yürürlükten kaldırıldı.`, 'amber');
    } else {
      st.pendingValue = baseV; st.pendingAction = 'repeal';
      state.parliament.pendingBills.push({
        id: 'bill_' + Date.now(),
        title: `İptal: ${p.name}`,
        changes: [{ policyId: p.id, policyName: p.name, fromValue: st.value, targetValue: baseV, action: 'repeal' }]
      });
      showToast(`${p.name} iptal tasarısı Meclise gönderildi.`, 'amber');
    }
    saveState(); renderAll();
  });
}

export function renderLedgerRightCrisis(container, crisisId) {
  const cDef = CRISIS_DEFS.find(c => c.id === crisisId);
  const cSt = state.crises?.[crisisId];
  if (!cDef || !cSt) { ui.ledgerRightMode = 'overview'; renderLedgerRightOverview(container); return; }
  // FIXED: Read exact { target, causes } from cDef.computeTarget(state)!
  const computed = cDef.computeTarget ? cDef.computeTarget(state) : { target: 0, causes: [] };
  const causes = (computed.causes || []).sort((a, b) => Math.abs(b.pts || 0) - Math.abs(a.pts || 0));

  container.innerHTML = `
    <div class="flex items-start justify-between gap-2 pb-2 border-b ledger-rule">
      <div class="flex items-center gap-2">
        <span class="text-xl">${cDef.icon}</span>
        <div>
          <div class="text-[9.5px] font-extrabold uppercase tracking-wider text-rose-900">${cSt.entrenched ? 'Kökleşmiş Kriz Dosyası' : 'Aktif Kriz Dosyası'}</div>
          <h3 class="font-display text-base sm:text-lg font-bold text-rose-950 leading-tight">${cDef.label}</h3>
        </div>
      </div>
      <button type="button" id="btn-ledger-back-overview" class="text-[10.5px] font-bold text-[#5c4732] hover:text-[#2b2118] bg-[#8b6843]/10 border border-[#8b6843]/25 rounded-md px-2 py-1 cursor-pointer">← Nabız</button>
    </div>
    <div class="mt-2.5 p-3 rounded-xl bg-rose-900/8 border border-rose-900/20">
      <div class="flex justify-between text-xs font-bold text-rose-950 mb-1">
        <span>Kriz Şiddeti (Hedef Baskı: %${computed.target})</span><span class="font-mono-num">%${Math.round(cSt.severity)}</span>
      </div>
      <div class="w-full h-2.5 bg-rose-900/15 rounded-full overflow-hidden">
        <div class="h-full bg-rose-700 rounded-full" style="width:${clamp(cSt.severity, 0, 100)}%"></div>
      </div>
      <p class="text-[11.5px] text-[#3f2e1f] mt-2 leading-relaxed">${cDef.desc || ''}</p>
    </div>
    <div class="mt-3">
      <div class="text-[10px] font-extrabold uppercase tracking-wider text-[#6b5035] mb-1.5">Kök Sebepler & Çözüm Politikaları (Dokun)</div>
      <div class="space-y-1.5">
        ${causes.length ? causes.map(cs => {
          const tgt = resolveCrisisCauseTarget(cs.label);
          const ptsVal = Number(cs.pts || 0);
          return `
            <button type="button" ${tgt ? `data-crisis-jump="${tgt.kind}:${tgt.id}"` : 'disabled'} class="w-full text-left px-2.5 py-2 rounded-lg bg-[#fffaf0]/80 ${tgt ? 'hover:bg-white cursor-pointer' : ''} border border-[#8b6843]/25 flex items-center justify-between gap-2 text-xs">
              <span class="font-bold text-[#2b2118]">${cs.label}</span>
              <span class="font-mono-num text-[11px] font-bold ${cs.bad ? 'text-rose-800' : 'text-emerald-800'} shrink-0">${ptsVal > 0 ? '+' : ''}${ptsVal} ${tgt ? '›' : ''}</span>
            </button>
          `;
        }).join('') : '<div class="text-xs text-[#755b40] italic py-2">Şu an ek baskı oluşturan etken kalmadı; kriz zamanla kendiliğinden sönümlenecek.</div>'}
      </div>
    </div>
  `;
  document.getElementById('btn-ledger-back-overview')?.addEventListener('click', () => {
    sfxClick(); ui.ledgerRightMode = 'overview'; renderPolicyLedger();
  });
  container.querySelectorAll('[data-crisis-jump]').forEach(btn => {
    btn.addEventListener('click', () => {
      const [kind, id] = btn.dataset.crisisJump.split(':');
      sfxClick();
      if (kind === 'policy') { ui.selectedPolicyId = id; ui.ledgerRightMode = 'policy'; }
      else if (kind === 'factor') { ui.selectedFactorId = id; ui.ledgerRightMode = 'factor'; }
      renderPolicyLedger();
    });
  });
}

export function renderLedgerRightVoter(container, voterId) {
  const v = VOTER_DEFS.find(x => x.id === voterId);
  if (!v) { ui.ledgerRightMode = 'overview'; renderLedgerRightOverview(container); return; }
  const h = state.voters[v.id]?.happiness ?? 50;
  const drivers = POLICY_DEFS.filter(p => state.policies[p.id]?.active && p.effects[v.id])
    .map(p => ({ p, val: p.effects[v.id] * (getPolicyNormRatio(p, state.policies[p.id].value) - 0.35) }))
    .sort((a, b) => Math.abs(b.val) - Math.abs(a.val)).slice(0, 8);

  container.innerHTML = `
    <div class="flex items-start justify-between gap-2 pb-2 border-b ledger-rule">
      <div>
        <div class="text-[9.5px] font-extrabold uppercase tracking-wider text-[#7c5e3c]">Seçmen Kesimi Raporu</div>
        <h3 class="font-display text-base sm:text-lg font-bold text-[#2b2118] leading-tight">${v.name} — %${h}</h3>
      </div>
      <button type="button" id="btn-ledger-back-overview" class="text-[10.5px] font-bold text-[#5c4732] bg-[#8b6843]/10 border border-[#8b6843]/25 rounded-md px-2 py-1 cursor-pointer">← Nabız</button>
    </div>
    <div class="mt-2.5 text-[10px] font-extrabold uppercase tracking-wider text-[#6b5035] mb-1.5">Bu Kesimi En Çok Etkileyen Politikalar</div>
    <div class="space-y-1">
      ${drivers.length ? drivers.map(d => `
        <button type="button" data-ledger-pol="${d.p.id}" class="ledger-row w-full text-left px-2 py-1.5 rounded flex items-center justify-between text-xs cursor-pointer">
          <span class="font-bold text-[#2b2118] truncate">${d.p.icon} ${d.p.name}</span>
          <span class="font-mono-num text-[11px] font-bold ${d.val >= 0 ? 'text-emerald-800' : 'text-rose-800'} shrink-0">${d.val >= 0 ? 'Olumlu' : 'Olumsuz'} ›</span>
        </button>
      `).join('') : '<div class="text-xs text-[#755b40] italic">Şu an doğrudan etkileyen aktif politika yok.</div>'}
    </div>
  `;
  document.getElementById('btn-ledger-back-overview')?.addEventListener('click', () => {
    sfxClick(); ui.ledgerRightMode = 'overview'; renderPolicyLedger();
  });
  wireLedgerPolicyClicks(container);
}

export function renderLedgerRightFactor(container, factorId) {
  const f = FACTOR_NODES.find(x => x.id === factorId);
  if (!f) { ui.ledgerRightMode = 'overview'; renderLedgerRightOverview(container); return; }
  const val = state.macro[f.id];
  const drivers = POLICY_DEFS.filter(p => state.policies[p.id]?.active && p.effects[f.id])
    .map(p => ({ p, eff: p.effects[f.id] }))
    .sort((a, b) => Math.abs(b.eff) - Math.abs(a.eff)).slice(0, 8);

  container.innerHTML = `
    <div class="flex items-start justify-between gap-2 pb-2 border-b ledger-rule">
      <div>
        <div class="text-[9.5px] font-extrabold uppercase tracking-wider text-[#7c5e3c]">Devlet Göstergesi</div>
        <h3 class="font-display text-base sm:text-lg font-bold text-[#2b2118] leading-tight">${f.label}: ${f.fmt(val)}</h3>
      </div>
      <button type="button" id="btn-ledger-back-overview" class="text-[10.5px] font-bold text-[#5c4732] bg-[#8b6843]/10 border border-[#8b6843]/25 rounded-md px-2 py-1 cursor-pointer">← Nabız</button>
    </div>
    <div class="mt-2.5 text-[10px] font-extrabold uppercase tracking-wider text-[#6b5035] mb-1.5">Bu Göstergeyi Yönlendiren Politikalar</div>
    <div class="space-y-1">
      ${drivers.length ? drivers.map(d => {
        const good = f.reverse ? d.eff < 0 : d.eff > 0;
        return `
          <button type="button" data-ledger-pol="${d.p.id}" class="ledger-row w-full text-left px-2 py-1.5 rounded flex items-center justify-between text-xs cursor-pointer">
            <span class="font-bold text-[#2b2118] truncate">${d.p.icon} ${d.p.name}</span>
            <span class="font-mono-num text-[11px] font-bold ${good ? 'text-emerald-800' : 'text-rose-800'} shrink-0">${good ? 'İyileştirir' : 'Zorlar'} ›</span>
          </button>
        `;
      }).join('') : '<div class="text-xs text-[#755b40] italic">Şu an doğrudan bağlı aktif politika yok.</div>'}
    </div>
  `;
  document.getElementById('btn-ledger-back-overview')?.addEventListener('click', () => {
    sfxClick(); ui.ledgerRightMode = 'overview'; renderPolicyLedger();
  });
  wireLedgerPolicyClicks(container);
}

export function renderCenterVoterBox() { renderPolicyLedger(); }
export function drawPolicyWeb() { /* Replaced by zero-lag 1974 Double-Page Ledger DOM */ }

/* ---------- CENTERED MODAL RENDERER (POLICY / FACTOR / VOTER / CATALOG) ---------- */
export function renderCenterModal() {
  const backdrop = document.getElementById('center-modal-backdrop');
  const card = document.getElementById('center-modal-card');
  if (!ui.modalMode) { backdrop.classList.add('hidden'); return; }
  backdrop.classList.remove('hidden');

  if (ui.modalMode === 'policy') renderPolicyModal(card);
  else if (ui.modalMode === 'factor') renderFactorModal(card);
  else if (ui.modalMode === 'voter') renderVoterModal(card);
  else if (ui.modalMode === 'crisis') renderCrisisModal(card);
  else if (ui.modalMode === 'catalog') renderCatalogModal(card);
  if (window.lucide) window.lucide.createIcons();
}

export function resolveCrisisCauseTarget(label) {
  const l = String(label || '');
  const map = {
    'Yüksek Gelir Vergisi': { kind: 'policy', id: 'income_tax' },
    'Yüksek Kurumlar Vergisi': { kind: 'policy', id: 'corp_tax' },
    'Yüksek KDV': { kind: 'policy', id: 'sales_tax' },
    'Sermaye Kazancı Vergisi': { kind: 'policy', id: 'capital_gains_tax' },
    'Lüks & Malikâne Vergileri': { kind: 'policy', id: 'luxury_goods_tax' },
    'Polis & Mali Denetim': { kind: 'policy', id: 'police_force' },
    'Polis Teşkilatı': { kind: 'policy', id: 'police_force' },
    'Polis & Cezaevleri': { kind: 'policy', id: 'police_force' },
    'İstihbarat Denetimi': { kind: 'policy', id: 'intel_services' },
    'Aşırı Akaryakıt Vergisi': { kind: 'policy', id: 'petrol_tax' },
    'Aşırı Alkol / Tütün Vergisi': { kind: 'policy', id: 'alcohol_tax' },
    'Alkol / Madde Yasakları': { kind: 'policy', id: 'alcohol_law' },
    'Sınır Kontrolleri': { kind: 'policy', id: 'border_controls' },
    'Mezuniyet Vergisi': { kind: 'policy', id: 'graduate_tax' },
    'Bilim & Teknoloji Fonları': { kind: 'policy', id: 'science_funding' },
    'Temiz Enerji & Sondaj': { kind: 'policy', id: 'clean_energy' },
    'Küçük İşletme & Teknoloji': { kind: 'policy', id: 'small_biz_grants' },
    'Yüksek İşsizlik': { kind: 'factor', id: 'unemployment' },
    'Düşük Teknoloji Altyapısı': { kind: 'factor', id: 'tech' },
    'Yüksek Enflasyon Oranı': { kind: 'factor', id: 'inflation' },
    'Yüksek Enflasyon': { kind: 'factor', id: 'inflation' },
    'Kronik Enflasyon': { kind: 'factor', id: 'inflation' },
    'Yüksek Suç Oranı': { kind: 'factor', id: 'crime' },
    'Yüksek Yoksulluk': { kind: 'factor', id: 'poverty' },
    'Yüksek Enerji Maliyeti': { kind: 'factor', id: 'energyCost' },
    'Durgun Büyüme': { kind: 'factor', id: 'gdpGrowth' },
    'Derin Bütçe Açığı': { kind: 'finance', id: 'finance' },
    'Hazine Açığı': { kind: 'finance', id: 'finance' },
    'Sarmatya Petrol Gerilimi': { kind: 'nation', id: 'sarmatya' },
    'Sarmatya Enerji Ticareti': { kind: 'nation', id: 'sarmatya' },
    'Ostovya Gaz Gerilimi': { kind: 'nation', id: 'ostovya' },
    'Sendika Memnuniyetsizliği': { kind: 'voter', id: 'unionists' },
    'Yoksul Kesim Öfkesi': { kind: 'voter', id: 'poor' }
  };
  return map[l] || null;
}

export function jumpToEntity(kind, id) {
  sfxClick();
  if (kind === 'policy') {
    ui.selectedPolicyId = id; ui.ledgerRightMode = 'policy';
    const pDef = POLICY_DEFS.find(x => x.id === id);
    if (pDef) { ui.ledgerTab = 'archive'; ui.ledgerArchiveSector = pDef.cat; }
    closeCenterModal();
    if (ui.activeScreen !== 'policy-desk') transitionToScreen('policy-desk', 'zoom-in', '20% 73%');
    else renderPolicyLedger();
  } else if (kind === 'factor') {
    ui.selectedFactorId = id; ui.ledgerRightMode = 'factor';
    closeCenterModal();
    if (ui.activeScreen !== 'policy-desk') transitionToScreen('policy-desk', 'zoom-in', '20% 73%');
    else renderPolicyLedger();
  } else if (kind === 'crisis') {
    ui.selectedCrisisId = id; ui.ledgerRightMode = 'crisis';
    closeCenterModal();
    if (ui.activeScreen !== 'policy-desk') transitionToScreen('policy-desk', 'zoom-in', '20% 73%');
    else renderPolicyLedger();
  } else if (kind === 'voter') {
    ui.selectedVoterId = id; ui.ledgerRightMode = 'voter';
    closeCenterModal();
    if (ui.activeScreen !== 'policy-desk') transitionToScreen('policy-desk', 'zoom-in', '20% 73%');
    else renderPolicyLedger();
  } else if (kind === 'finance') {
    closeCenterModal();
    renderFinanceModal();
    document.getElementById('modal-finance')?.classList.remove('hidden');
  } else if (kind === 'nation') {
    closeCenterModal();
    ui.selectedNationId = id;
    ui.mapDrawerOpen = true;
    ui.mapPanelView = 'country';
    transitionToScreen('map', 'zoom-out', '64% 24%');
    renderMapRightPanel();
  }
}

export function renderCrisisModal(card) {
  const cDef = CRISIS_DEFS.find(x => x.id === ui.selectedCrisisId);
  if (!cDef) { closeCenterModal(); return; }
  const cSt = state.crises?.[cDef.id] || { severity: 0, entrenched: false, prevSeverity: 0, history: [0] };
  const { target, causes } = cDef.computeTarget(state);
  const diff = cSt.severity - (cSt.prevSeverity || 0);
  const trendTxt = diff > 0.2 ? '▲ Yükseliyor' : (diff < -0.2 ? (cSt.entrenched ? '▼ Kemikleşmiş (Yavaş Geriliyor)' : '▼ Geriliyor') : '• Durağan');
  const trendCls = diff > 0.2 ? 'bg-rose-100 text-rose-700' : (cSt.entrenched ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-700');

  const hist = cSt.history.length >= 2 ? cSt.history : [0, cSt.severity];
  const svgW = 320, svgH = 74;
  const pts = hist.map((v, i) => {
    const x = (i / Math.max(1, hist.length - 1)) * (svgW - 12) + 6;
    const y = svgH - 8 - (clamp(v, 0, 100) / 100) * (svgH - 18);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  const stickyY = svgH - 8 - (cDef.stickyAt / 100) * (svgH - 18);

  card.innerHTML = `
    <div class="px-5 py-3.5 bg-rose-50 border-b border-rose-200 flex items-center justify-between gap-3">
      <div class="flex items-center gap-2.5">
        <div class="w-10 h-10 rounded-xl bg-rose-600 text-white shadow-sm flex items-center justify-center text-xl">${cDef.icon}</div>
        <div>
          <div class="flex items-center gap-2">
            <h3 class="text-base font-extrabold text-rose-950">${cDef.label}</h3>
            <span class="font-mono-num text-xs font-extrabold px-2 py-0.5 rounded-full bg-rose-600 text-white">%${Math.round(cSt.severity)}</span>
          </div>
          <div class="flex items-center gap-2 mt-0.5 text-[11px]">
            <span class="px-2 py-0.2 rounded font-bold ${trendCls}">${trendTxt}</span>
            <span class="text-slate-500">Hedef Baskı: <strong class="font-mono-num text-slate-800">%${target}</strong></span>
          </div>
        </div>
      </div>
      <button id="btn-close-center-modal" class="p-1.5 rounded-lg text-rose-400 hover:text-rose-700 hover:bg-rose-100 cursor-pointer"><i data-lucide="x" class="w-4 h-4"></i></button>
    </div>
    <div class="p-5 overflow-y-auto space-y-4 bg-white text-xs">
      <p class="text-slate-600 leading-relaxed">${cDef.desc}</p>
      ${cSt.entrenched ? `<div class="bg-amber-50 border border-amber-300 rounded-xl p-2.5 text-amber-900 font-semibold text-[11px]">🔒 Bu sorun %${cDef.stickyAt} eşiğini aşıp kemikleşti; kök nedenleri düzeltsen bile normalden çok daha yavaş gerileyecek.</div>` : ''}
      <div class="bg-slate-50 border border-slate-200 rounded-xl p-3">
        <div class="flex items-center justify-between text-[10px] font-bold text-slate-500 uppercase mb-1">
          <span>Şiddet Seyri (Son 12 Ay)</span>
          <span class="text-amber-700">--- Kemikleşme Eşiği (%${cDef.stickyAt})</span>
        </div>
        <svg viewBox="0 0 ${svgW} ${svgH}" class="w-full h-[74px]">
          <line x1="6" y1="${stickyY.toFixed(1)}" x2="${svgW - 6}" y2="${stickyY.toFixed(1)}" stroke="#f59e0b" stroke-dasharray="4 3" stroke-width="1.2"/>
          <polyline fill="none" stroke="#dc2626" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="${pts}"/>
        </svg>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div class="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5">
          <div class="text-[10px] font-extrabold uppercase text-slate-500">Tetikleyen / Azaltan Etkenler</div>
          ${causes.length ? causes.map(cs => {
            const tgt = resolveCrisisCauseTarget(cs.label);
            if (tgt) {
              return `
                <button type="button" data-jump-kind="${tgt.kind}" data-jump-id="${tgt.id}" class="w-full flex items-center justify-between text-[11px] bg-white hover:bg-sky-50 border border-slate-200 hover:border-sky-300 rounded-lg px-2 py-1.5 transition cursor-pointer group text-left">
                  <span class="text-slate-700 group-hover:text-sky-800 font-medium truncate mr-2">${cs.label}</span>
                  <span class="flex items-center gap-1 shrink-0">
                    <strong class="font-mono-num ${cs.bad ? 'text-rose-600' : 'text-emerald-600'}">${cs.pts > 0 ? '+' : ''}${cs.pts}</strong>
                    <span class="text-slate-400 group-hover:text-sky-600 font-bold">›</span>
                  </span>
                </button>
              `;
            }
            return `
              <div class="flex items-center justify-between text-[11px] px-1 py-0.5">
                <span class="text-slate-700">${cs.label}</span>
                <strong class="font-mono-num ${cs.bad ? 'text-rose-600' : 'text-emerald-600'}">${cs.pts > 0 ? '+' : ''}${cs.pts}</strong>
              </div>
            `;
          }).join('') : '<div class="text-slate-400 italic">Şu an aktif yeni baskı yok; mevcut birikim eriyor.</div>'}
        </div>
        <div class="bg-rose-50/60 border border-rose-200 rounded-xl p-3 space-y-1.5">
          <div class="text-[10px] font-extrabold uppercase text-rose-700">Devam Eden Aylık Hasar</div>
          ${cDef.effectsText(cSt.severity).map(t => `<div class="text-[11px] text-rose-900 font-medium">• ${t}</div>`).join('')}
        </div>
      </div>
    </div>
  `;
  document.getElementById('btn-close-center-modal')?.addEventListener('click', closeCenterModal);
  card.querySelectorAll('[data-jump-kind]').forEach(btn => {
    btn.addEventListener('click', () => jumpToEntity(btn.dataset.jumpKind, btn.dataset.jumpId));
  });
}

export function renderPolicyModal(card) {
  const p = POLICY_DEFS.find(x => x.id === ui.selectedPolicyId);
  if (!p) { closeCenterModal(); return; }
  const st = state.policies[p.id];
  const sec = SECTORS.find(s => s.id === p.cat) || SECTORS[0];
  const isNew = !st.active;
  const isMajor = MAJOR_POLICIES.has(p.id);
  const target = isNew ? p.defaultVal : (st.pendingValue !== null ? st.pendingValue : st.value);
  const actionSp = getPolicyActionSpCost(p, isNew, st.value, target);
  const minV = p.type === 'tier' ? 0 : p.min;
  const maxV = p.type === 'tier' ? p.tiers.length - 1 : p.max;
  const stepV = p.type === 'tier' ? 1 : p.step;

  const curBudget = isNew ? 0 : getPolicyBudgetImpact(p, st.value);
  const tgtBudget = getPolicyBudgetImpact(p, target);
  const diffBudget = Number((tgtBudget - curBudget).toFixed(1));

  function buildPreviewHtml(nv) {
    const imp = computePolicyProjectedImpacts(p, st.value, nv, isNew);
    if (imp.length === 0) {
      const extNow = getPolicyExternalImpacts(p, nv);
      const extNowHtml = extNow.length ? `
        <div class="mt-2 pt-2 border-t border-slate-200 text-left">
          <div class="text-[10.5px] font-bold text-indigo-600 uppercase tracking-wide mb-1.5">Dış Dünya & Ar-Ge Etkisi (Mevcut)</div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            ${extNow.map(e => `
              <div class="flex items-center justify-between bg-indigo-50/50 border ${e.good ? 'border-emerald-200' : 'border-rose-200'} rounded-lg px-2.5 py-1.5 text-[11px]">
                <span class="text-slate-700 font-medium truncate mr-1">${e.label}</span>
                <strong class="font-mono-num ${e.good ? 'text-emerald-700' : 'text-rose-700'} shrink-0">${e.fmt}</strong>
              </div>
            `).join('')}
          </div>
        </div>
      ` : '';
      return `<div class="text-xs text-slate-400 text-center py-1.5">İç etki önizlemesi için kaydırıcıyı oynat.</div>${extNowHtml}`;
    }
    const deltaVal = Number((nv - st.value).toFixed(1));
    const head = isNew
      ? `Yürürlüğe girdiğinde beklenen etkiler:`
      : p.type === 'spend'
        ? `Harcama ${formatSigned(deltaVal, false)} M$ değişirse:`
        : p.type === 'tax'
          ? `Vergi ${formatSigned(deltaVal, true)} değişirse:`
          : `Yeni kademe (${p.tiers[nv]}) onaylanırsa:`;
    const extImp = getPolicyExternalImpacts(p, nv);
    const extHtml = extImp.length ? `
      <div class="mt-3 pt-2.5 border-t border-slate-200">
        <div class="text-[10.5px] font-bold text-indigo-600 uppercase tracking-wide mb-1.5">Dış Dünya & Ar-Ge Etkisi</div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          ${extImp.map(e => `
            <div class="flex items-center justify-between bg-indigo-50/50 border ${e.good ? 'border-emerald-200' : 'border-rose-200'} rounded-lg px-2.5 py-1.5 text-[11px]">
              <span class="text-slate-700 font-medium truncate mr-1">${e.label}</span>
              <strong class="font-mono-num ${e.good ? 'text-emerald-700' : 'text-rose-700'} shrink-0">${e.fmt}</strong>
            </div>
          `).join('')}
        </div>
      </div>
    ` : '';
    return `
      <div class="text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-2">${head}</div>
      <div class="grid grid-cols-2 gap-1.5">
        ${imp.map(i => {
          const isFactor = i.kind === 'macro' && FACTOR_NODES.some(fn => fn.id === i.key);
          const isVoter = i.kind === 'voter' && !!state.voters[i.key];
          const jKind = isFactor ? 'factor' : (isVoter ? 'voter' : '');
          if (jKind) {
            return `
              <button type="button" data-jump-kind="${jKind}" data-jump-id="${i.key}" class="flex items-center justify-between bg-white hover:bg-sky-50 border ${i.good ? 'border-emerald-200 hover:border-sky-300' : 'border-rose-200 hover:border-sky-300'} rounded-lg px-2.5 py-1.5 text-xs shadow-sm transition cursor-pointer group text-left">
                <span class="text-slate-700 group-hover:text-sky-800 font-medium truncate mr-1">${i.label}</span>
                <span class="flex items-center gap-1 shrink-0">
                  <strong class="font-mono-num ${i.good ? 'text-emerald-600' : 'text-rose-600'}">${i.fmt}</strong>
                  <span class="text-slate-300 group-hover:text-sky-500 font-bold">›</span>
                </span>
              </button>
            `;
          }
          return `
            <div class="flex items-center justify-between bg-white border ${i.good ? 'border-emerald-200' : 'border-rose-200'} rounded-lg px-2.5 py-1.5 text-xs shadow-sm">
              <span class="text-slate-700 font-medium truncate mr-1">${i.label}</span>
              <strong class="font-mono-num ${i.good ? 'text-emerald-600' : 'text-rose-600'} shrink-0">${i.fmt}</strong>
            </div>
          `;
        }).join('')}
      </div>
      ${extHtml}
    `;
  }

  card.innerHTML = `
    <div class="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
      <div class="flex items-center gap-2.5">
        <div class="w-10 h-10 rounded-xl bg-white border border-slate-200 shadow-sm flex items-center justify-center text-xl">${p.icon}</div>
        <div>
          <div class="flex items-center gap-2">
            <h3 class="text-base font-extrabold text-slate-800">${p.name}</h3>
            <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-100 text-sky-700">${sec.name}</span>
          </div>
          <div class="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
            <span>${p.track === 'parliament' ? 'Meclis Yasası' : 'Cumhurbaşkanlığı Kararnamesi'}</span>
            <span>•</span>
            <span>Gecikme: <strong>${p.delay} Ay</strong></span>
            ${isNew ? '<span class="text-amber-600 font-bold">• Henüz Yürürlükte Değil</span>' : ''}
          </div>
        </div>
      </div>
      <button id="btn-close-center-modal" class="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"><i data-lucide="x" class="w-4 h-4"></i></button>
    </div>

    <div class="p-5 overflow-y-auto space-y-4">
      <div class="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2.5 text-xs">
        <div class="flex justify-between items-center">
          <span class="text-slate-500 font-medium">Mevcut Durum:</span>
          <strong class="text-slate-800 font-mono-num">${isNew ? 'Uygulanmıyor' : getPolicyDisplayValue(p, st.value)}</strong>
        </div>
        <div class="flex justify-between items-center">
          <span class="text-sky-700 font-semibold">${isNew ? 'Başlangıç Hedefi:' : 'Yeni Hedef:'}</span>
          <strong id="insp-target-val" class="text-sky-700 font-mono-num">${getPolicyDisplayValue(p, target)}</strong>
        </div>
        <input id="insp-slider" type="range" min="${minV}" max="${maxV}" step="${stepV}" value="${target}" class="w-full cursor-pointer" />
        <div class="flex justify-between text-[11px] text-slate-500 pt-0.5">
          <span>Aylık Bütçe Etkisi: <strong id="insp-budget-diff" class="font-mono-num ${diffBudget >= 0 ? 'text-emerald-600' : 'text-rose-600'}">${diffBudget >= 0 ? '+' : '-'}${fmtDec(Math.abs(diffBudget))} M$/ay</strong></span>
          <span>Maliyet: <strong id="insp-sp-cost" class="text-amber-600 font-mono-num">${actionSp} SP</strong>${isMajor ? ' <span class="text-[10px] font-bold text-rose-600">(Büyük/Kritik)</span>' : ''}</span>
        </div>
      </div>

      <div id="insp-impact-preview" class="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
        ${buildPreviewHtml(target)}
      </div>

      <div class="flex flex-wrap gap-2 pt-1">
        ${p.track === 'decree' ? `
          <button id="btn-apply-decree" class="flex-1 bg-teal-600 hover:bg-teal-500 text-white font-bold text-xs py-2.5 px-4 rounded-xl shadow-sm cursor-pointer transition">
            ${isNew ? 'Kararnameyle Yürürlüğe Koy' : 'Kararnameyle Güncelle'} (${actionSp} SP)
          </button>
        ` : `
          <button id="btn-send-bill" class="flex-1 bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs py-2.5 px-4 rounded-xl shadow-sm cursor-pointer transition">
            ${isNew ? 'Yasa Teklifini Meclise Gönder' : 'Meclis Gündemine Gönder'} (${actionSp} SP)
          </button>
          <button id="btn-force-khk" class="bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs py-2.5 px-3 rounded-xl cursor-pointer transition">
            KHK (${actionSp + 5} SP • -10 Meşr.)
          </button>
        `}
        ${!isNew ? (p.type === 'tier' && !p.unlockYear ? '' : `
          <button id="btn-repeal-policy" class="bg-slate-100 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 text-slate-600 border border-slate-200 font-bold text-xs py-2.5 px-3 rounded-xl cursor-pointer transition">
            Kaldır (${Math.max(2, p.spCost - 1)} SP)
          </button>
        `) : `
          <button id="btn-back-catalog" class="bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 font-bold text-xs py-2.5 px-3 rounded-xl cursor-pointer transition">
            Kataloğa Dön
          </button>
        `}
      </div>
    </div>
  `;

  document.getElementById('btn-close-center-modal').addEventListener('click', closeCenterModal);
  document.getElementById('insp-impact-preview')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-jump-kind]');
    if (btn) jumpToEntity(btn.dataset.jumpKind, btn.dataset.jumpId);
  });
  const slider = document.getElementById('insp-slider');
  slider.addEventListener('input', () => {
    const nv = Number(slider.value);
    document.getElementById('insp-target-val').textContent = getPolicyDisplayValue(p, nv);
    const diff = Number((getPolicyBudgetImpact(p, nv) - curBudget).toFixed(1));
    const el = document.getElementById('insp-budget-diff');
    el.textContent = `${diff >= 0 ? '+' : '-'}${fmtDec(Math.abs(diff))} M$/ay`;
    el.className = `font-mono-num ${diff >= 0 ? 'text-emerald-600' : 'text-rose-600'}`;
    const liveSp = getPolicyActionSpCost(p, isNew, st.value, nv);
    const spEl = document.getElementById('insp-sp-cost');
    if (spEl) spEl.textContent = `${liveSp} SP`;
    const bDec = document.getElementById('btn-apply-decree');
    if (bDec) bDec.textContent = `${isNew ? 'Kararnameyle Yürürlüğe Koy' : 'Kararnameyle Güncelle'} (${liveSp} SP)`;
    const bBill = document.getElementById('btn-send-bill');
    if (bBill) bBill.textContent = `${isNew ? 'Yasa Teklifini Meclise Gönder' : 'Meclis Gündemine Gönder'} (${liveSp} SP)`;
    const bKhk = document.getElementById('btn-force-khk');
    if (bKhk) bKhk.textContent = `KHK (${liveSp + 5} SP • -10 Meşr.)`;
    document.getElementById('insp-impact-preview').innerHTML = buildPreviewHtml(nv);
  });

  const btnBack = document.getElementById('btn-back-catalog');
  if (btnBack) btnBack.addEventListener('click', () => { sfxClick(); ui.modalMode = 'catalog'; renderCenterModal(); });

  const btnDecree = document.getElementById('btn-apply-decree');
  if (btnDecree) {
    btnDecree.addEventListener('click', () => {
      state.meta.inactionMonths = 0;
      const nv = Number(slider.value);
      if (!isNew && nv === st.value) return;
      const curSp = getPolicyActionSpCost(p, isNew, st.value, nv);
      if (state.macro.politicalCapital < curSp) { showToast(`${curSp} SP gerekli!`, 'rose'); return; }
      sfxClick();
      const old = isNew ? (p.type === 'tier' ? 0 : p.min) : st.value;
      state.macro.politicalCapital -= curSp;
      if (p.conflictsWith) p.conflictsWith.forEach(cid => { if (state.policies[cid]) state.policies[cid].active = false; });
      st.active = true; st.value = nv;
      queuePolicyEffect(p.id, old, nv);
      saveState(); showToast(`${p.name} ${isNew ? 'yürürlüğe girdi' : 'güncellendi'}.`, 'emerald');
      closeCenterModal(); renderAll();
    });
  }

  const btnBill = document.getElementById('btn-send-bill');
  if (btnBill) {
    btnBill.addEventListener('click', () => {
      state.meta.inactionMonths = 0;
      const nv = Number(slider.value);
      if (!isNew && nv === st.value) return;
      const curSp = getPolicyActionSpCost(p, isNew, st.value, nv);
      if (state.macro.politicalCapital < curSp) { showToast(`${curSp} SP gerekli!`, 'rose'); return; }
      sfxClick();
      state.macro.politicalCapital -= curSp;
      st.pendingValue = nv; st.pendingAction = isNew ? 'enact' : 'update';
      const fromV = isNew ? (p.type === 'tier' ? 0 : p.min) : st.value;
      state.parliament.pendingBills = state.parliament.pendingBills.filter(b => !(b.changes.length === 1 && b.changes[0].policyId === p.id));
      state.parliament.pendingBills.push({
        id: 'bill_' + Date.now(),
        title: isNew ? `Yeni Yasa: ${p.name} (${getPolicyShortBadge(p, nv)})` : `${p.name} (${getPolicyShortBadge(p, st.value)} → ${getPolicyShortBadge(p, nv)})`,
        changes: [{ policyId: p.id, policyName: p.name, fromValue: fromV, targetValue: nv, action: isNew ? 'enact' : 'update' }]
      });
      saveState(); showToast('Tasarı Meclis gündemine eklendi.', 'amber');
      closeCenterModal(); renderAll();
    });
  }

  const btnKhk = document.getElementById('btn-force-khk');
  if (btnKhk) {
    btnKhk.addEventListener('click', () => {
      const nv = Number(slider.value);
      const cost = getPolicyActionSpCost(p, isNew, st.value, nv) + 5;
      if (!isNew && nv === st.value) return;
      if (state.macro.politicalCapital < cost) { showToast(`KHK için ${cost} SP gerekli!`, 'rose'); return; }
      sfxAlert();
      const old = isNew ? (p.type === 'tier' ? 0 : p.min) : st.value;
      state.macro.politicalCapital -= cost;
      state.macro.legitimacy = clamp(state.macro.legitimacy - 10, 10, 100);
      if (state.voters.liberals) state.voters.liberals.happiness = clamp(state.voters.liberals.happiness - 12, 5, 98);
      state.parliament.parties.lib.relation = clamp(state.parliament.parties.lib.relation - 14, 0, 100);
      if (p.conflictsWith) p.conflictsWith.forEach(cid => { if (state.policies[cid]) state.policies[cid].active = false; });
      st.active = true; st.value = nv; st.pendingValue = null;
      queuePolicyEffect(p.id, old, nv);
      const msg = `${formatDate(state.meta.year, state.meta.month)}: ${p.name} KHK ile yürürlüğe sokuldu (-10 Meşruiyet).`;
      state.parliament.legislativeLog.unshift(msg); pushEvent(formatDate(state.meta.year, state.meta.month), msg);
      saveState(); showToast('KHK yürürlüğe girdi (-10 Meşruiyet).', 'rose');
      closeCenterModal(); renderAll();
    });
  }

  const btnRepeal = document.getElementById('btn-repeal-policy');
  if (btnRepeal) {
    btnRepeal.addEventListener('click', () => {
      const cost = Math.max(2, p.spCost - 1);
      if (state.macro.politicalCapital < cost) { showToast(`Kaldırmak için ${cost} SP gerekli!`, 'rose'); return; }
      sfxClick();
      state.macro.politicalCapital -= cost;
      const baseV = p.type === 'tier' ? 0 : p.min;
      if (p.track === 'decree') {
        st.active = false; st.pendingValue = null;
        queuePolicyEffect(p.id, st.value, baseV);
        showToast(`${p.name} yürürlükten kaldırıldı.`, 'amber');
      } else {
        st.pendingValue = baseV; st.pendingAction = 'repeal';
        state.parliament.pendingBills.push({
          id: 'bill_' + Date.now(),
          title: `İptal: ${p.name}`,
          changes: [{ policyId: p.id, policyName: p.name, fromValue: st.value, targetValue: baseV, action: 'repeal' }]
        });
        showToast(`${p.name} iptal tasarısı Meclise gönderildi.`, 'amber');
      }
      saveState(); closeCenterModal(); renderAll();
    });
  }
}

export function renderFactorModal(card) {
  const f = FACTOR_NODES.find(x => x.id === ui.selectedFactorId);
  if (!f) { closeCenterModal(); return; }
  const val = state.macro[f.id];
  const hist = state.factorHistory[f.id] || [val];
  const score = f.id === 'gdpGrowth' ? clamp(50 + val * 10, 0, 100)
    : f.id === 'inflation' ? clamp(100 - val * 4, 0, 100)
    : f.id === 'unemployment' ? clamp(100 - val * 4.5, 0, 100)
    : (f.reverse ? 100 - val : val);
  const statusLabel = score >= 62 ? 'Sağlıklı' : score >= 40 ? 'Dengeli' : 'Kritik';
  const statusCls = score >= 62 ? 'bg-emerald-100 text-emerald-700' : score >= 40 ? 'bg-amber-100 text-amber-700' : 'bg-rose-100 text-rose-700';

  // Build inline SVG sparkline
  const minH = Math.min(...hist) - 1, maxH = Math.max(...hist) + 1;
  const pts = hist.map((v, idx) => {
    const x = hist.length === 1 ? 120 : 12 + (idx / (hist.length - 1)) * 216;
    const y = 46 - ((v - minH) / Math.max(0.1, maxH - minH)) * 34;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');

  // Find active policies affecting this factor
  const drivers = POLICY_DEFS
    .filter(p => state.policies[p.id]?.active && p.effects[f.id])
    .map(p => {
      const eff = p.effects[f.id];
      const ratio = getPolicyNormRatio(p, state.policies[p.id].value);
      const strength = Number((eff * (0.4 + ratio) * 10).toFixed(1));
      const good = f.reverse ? eff < 0 : eff > 0;
      return { p, eff, strength, good };
    })
    .sort((a, b) => Math.abs(b.strength) - Math.abs(a.strength));

  card.innerHTML = `
    <div class="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
      <div class="flex items-center gap-3">
        <div class="w-11 h-11 rounded-full flex items-center justify-center text-white font-mono-num font-bold text-xs shadow" style="background:${f.color}">${f.fmt(val)}</div>
        <div>
          <div class="flex items-center gap-2">
            <h3 class="text-base font-extrabold text-slate-800">${f.label}</h3>
            <span class="text-[10px] font-bold px-2 py-0.5 rounded-full ${statusCls}">${statusLabel}</span>
          </div>
          <p class="text-[11px] text-slate-500 mt-0.5">${f.desc}</p>
        </div>
      </div>
      <button id="btn-close-center-modal" class="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"><i data-lucide="x" class="w-4 h-4"></i></button>
    </div>

    <div class="p-5 overflow-y-auto space-y-4">
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div class="bg-slate-50 border border-slate-200 rounded-xl p-3">
          <div class="text-[10px] font-bold text-slate-500 uppercase mb-1">Son ${hist.length} Aylık Gidişat</div>
          <svg viewBox="0 0 240 56" class="w-full h-14">
            <polyline fill="none" stroke="${f.color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="${pts}" />
          </svg>
        </div>
        <div class="bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-col justify-between">
          <div class="text-[10px] font-bold text-slate-500 uppercase">Kritik Eşik & Durum</div>
          <div class="text-xs text-slate-700 font-medium mt-1">${f.crisis}</div>
          <div class="text-[11px] text-slate-500 mt-2">Mevcut Değer: <strong class="font-mono-num text-slate-800">${f.fmt(val)}</strong></div>
        </div>
      </div>

      ${f.id === 'tech' ? (() => {
        const tg = calcPlayerMonthlyTechGrowth();
        return `
          <div class="bg-indigo-50/70 border border-indigo-200 rounded-xl p-3 text-xs space-y-1">
            <div class="flex items-center justify-between">
              <span class="font-bold text-indigo-900 uppercase text-[10.5px]">Aylık Kümülatif Ar-Ge Hızı</span>
              <strong class="font-mono-num ${tg.total >= 0 ? 'text-emerald-700' : 'text-rose-700'}">${tg.total >= 0 ? '+' : ''}${tg.total.toFixed(2)} / ay</strong>
            </div>
            <div class="text-[11px] text-slate-600 flex flex-wrap gap-x-3 gap-y-0.5">
              <span>Taban: +${tg.base.toFixed(2)}</span>
              <span>Politikalar: ${tg.policyGain >= 0 ? '+' : ''}${tg.policyGain.toFixed(2)}</span>
              ${tg.transfer > 0 ? `<span class="text-emerald-700 font-semibold">Transfer (${tg.transferPartner}): +${tg.transfer.toFixed(2)}</span>` : ''}
              ${tg.activeWars > 0 ? `<span class="text-rose-600 font-semibold">Savaş Freni (${tg.activeWars} cephe)</span>` : ''}
              ${tg.majorSanctions > 0 ? `<span class="text-rose-600 font-semibold">Teknoloji Yaptırımı</span>` : ''}
            </div>
          </div>
        `;
      })() : ''}
      ${f.id === 'energyCost' ? (() => {
        const rp = getPlayerRegimeProfile();
        const sarm = state.world.nations.sarmatya;
        const ostr = state.world.nations.ostovya;
        const issues = [];
        if (sarm && isNationAlive('sarmatya') && (sarm.atWar || sarm.sanctionedPlayer || sarm.relation <= -45)) issues.push('Sarmatya Petrol Baskısı');
        if (ostr && isNationAlive('ostovya') && (ostr.atWar || ostr.sanctionedPlayer || ostr.relation <= -45)) issues.push('Ostovya Gaz Baskısı');
        return `
          <div class="bg-amber-50/70 border border-amber-200 rounded-xl p-3 text-xs flex items-center justify-between gap-2">
            <div>
              <div class="font-bold text-amber-900 uppercase text-[10.5px]">Jeopolitik Enerji Bağımlılığı</div>
              <div class="text-[11px] text-slate-600 mt-0.5">${issues.length ? `<span class="text-rose-700 font-semibold">${issues.join(' • ')}</span>` : 'Dış enerji arzı şu an stabil.'}</div>
            </div>
            <span class="font-mono-num text-[11px] font-bold text-emerald-700 shrink-0">Yerli Bağımsızlık: %${Math.round(rp.energyIndep * 100)}</span>
          </div>
        `;
      })() : ''}
      ${(() => {
        const linkedCrises = CRISIS_DEFS.filter(c => {
          const sev = state.crises?.[c.id]?.severity || 0;
          if (sev < c.showAt) return false;
          const { causes } = c.computeTarget(state);
          return causes.some(cs => {
            const t = resolveCrisisCauseTarget(cs.label);
            return t && t.kind === 'factor' && t.id === f.id;
          });
        });
        if (!linkedCrises.length) return '';
        return `
          <div>
            <div class="text-[11px] font-bold text-rose-600 uppercase tracking-wide mb-1.5">Bu Göstergenin Tetiklediği Aktif Krizler (${linkedCrises.length})</div>
            <div class="flex flex-wrap gap-1.5">
              ${linkedCrises.map(c => `
                <button type="button" data-jump-kind="crisis" data-jump-id="${c.id}" class="flex items-center gap-1.5 bg-rose-50 hover:bg-rose-100 border border-rose-200 hover:border-rose-400 text-rose-800 rounded-lg px-2.5 py-1.5 text-xs font-bold transition cursor-pointer">
                  <span>${c.icon}</span>
                  <span>${c.label}</span>
                  <span class="font-mono-num text-[10px] bg-rose-600 text-white px-1.5 py-0.2 rounded-full">%${Math.round(state.crises[c.id].severity)}</span>
                  <span class="text-rose-400">›</span>
                </button>
              `).join('')}
            </div>
          </div>
        `;
      })()}
      <div>
        <div class="text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-2">Bu Göstergeyi Etkileyen Aktif Politikalar (${drivers.length})</div>
        <div class="space-y-1.5 max-h-52 overflow-y-auto pr-1">
          ${drivers.length ? drivers.map(d => `
            <button data-jump-pol="${d.p.id}" class="w-full flex items-center justify-between bg-white hover:bg-sky-50 border border-slate-200 rounded-xl px-3 py-2 text-xs transition cursor-pointer">
              <div class="flex items-center gap-2">
                <span>${d.p.icon}</span>
                <span class="font-bold text-slate-700">${d.p.name}</span>
                <span class="text-[10px] text-slate-400 font-mono-num">${getPolicyShortBadge(d.p, state.policies[d.p.id].value)}</span>
              </div>
              <span class="font-mono-num font-bold ${d.good ? 'text-emerald-600' : 'text-rose-600'}">${d.good ? '▲ Olumlu' : '▼ Olumsuz'}</span>
            </button>
          `).join('') : '<div class="text-xs text-slate-400 italic">Şu an bu göstergeye doğrudan etki eden aktif politika yok.</div>'}
        </div>
      </div>
    </div>
  `;

  document.getElementById('btn-close-center-modal').addEventListener('click', closeCenterModal);
  card.querySelectorAll('[data-jump-pol]').forEach(btn => {
    btn.addEventListener('click', () => {
      sfxClick();
      ui.selectedPolicyId = btn.dataset.jumpPol;
      ui.selectedFactorId = null;
      ui.modalMode = 'policy';
      renderCenterModal();
    });
  });
  card.querySelectorAll('[data-jump-kind]').forEach(btn => {
    btn.addEventListener('click', () => jumpToEntity(btn.dataset.jumpKind, btn.dataset.jumpId));
  });
}

export function renderVoterModal(card) {
  const v = VOTER_DEFS.find(x => x.id === ui.selectedVoterId);
  if (!v) { closeCenterModal(); return; }
  const h = state.voters[v.id]?.happiness ?? 50;
  const col = getPopularityColor(h);
  const activeDrivers = POLICY_DEFS
    .filter(p => state.policies[p.id]?.active && p.effects[v.id])
    .map(p => ({ p, eff: p.effects[v.id] }))
    .sort((a, b) => Math.abs(b.eff) - Math.abs(a.eff));

  card.innerHTML = `
    <div class="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
      <div>
        <div class="flex items-center gap-2">
          <h3 class="text-base font-extrabold text-slate-800">${v.name}</h3>
          <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-600">${v.cat}</span>
        </div>
        <p class="text-[11px] text-slate-500 mt-0.5">${v.desc}</p>
      </div>
      <button id="btn-close-center-modal" class="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"><i data-lucide="x" class="w-4 h-4"></i></button>
    </div>
    <div class="p-5 overflow-y-auto space-y-4">
      <div class="grid grid-cols-3 gap-2 text-center">
        <div class="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
          <div class="text-[10px] text-slate-500 font-bold uppercase">Memnuniyet</div>
          <div class="text-lg font-mono-num font-extrabold mt-0.5" style="color:${col}">%${h}</div>
        </div>
        <div class="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
          <div class="text-[10px] text-slate-500 font-bold uppercase">Nüfus Payı</div>
          <div class="text-lg font-mono-num font-extrabold text-slate-800 mt-0.5">%${fmtDec(v.share * 100)}</div>
        </div>
        <div class="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
          <div class="text-[10px] text-slate-500 font-bold uppercase">Sandık Katılımı</div>
          <div class="text-lg font-mono-num font-extrabold text-sky-700 mt-0.5">%${Math.round((v.turnout || 0.7) * 100)}</div>
        </div>
      </div>
      <div>
        <div class="text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-2">Bu Grubu Etkileyen Aktif Politikalar</div>
        <div class="space-y-1.5 max-h-56 overflow-y-auto pr-1">
          ${activeDrivers.length ? activeDrivers.map(d => `
            <button data-jump-pol="${d.p.id}" class="w-full flex items-center justify-between bg-white hover:bg-sky-50 border border-slate-200 rounded-xl px-3 py-2 text-xs transition cursor-pointer">
              <span class="font-bold text-slate-700">${d.p.icon} ${d.p.name}</span>
              <span class="font-mono-num font-bold ${d.eff > 0 ? 'text-emerald-600' : 'text-rose-600'}">${d.eff > 0 ? '▲ Destekliyor' : '▼ Tepkili'}</span>
            </button>
          `).join('') : '<div class="text-xs text-slate-400 italic">Aktif politika etkisi bulunmuyor.</div>'}
        </div>
      </div>
    </div>
  `;
  document.getElementById('btn-close-center-modal').addEventListener('click', closeCenterModal);
  card.querySelectorAll('[data-jump-pol]').forEach(btn => {
    btn.addEventListener('click', () => {
      sfxClick();
      ui.selectedPolicyId = btn.dataset.jumpPol;
      ui.selectedVoterId = null;
      ui.modalMode = 'policy';
      renderCenterModal();
    });
  });
}

export function renderCatalogModal(card) {
  const q = (ui.catalogSearch || '').trim().toLocaleLowerCase('tr-TR');
  const filtered = POLICY_DEFS.filter(p => {
    if (ui.catalogCat !== 'all' && p.cat !== ui.catalogCat) return false;
    if (q && !p.name.toLocaleLowerCase('tr-TR').includes(q) && !p.short.toLocaleLowerCase('tr-TR').includes(q)) return false;
    return true;
  }).sort((a, b) => {
    const aAct = state.policies[a.id]?.active ? 1 : 0;
    const bAct = state.policies[b.id]?.active ? 1 : 0;
    if (aAct !== bAct) return aAct - bAct;
    const aUn = isPolicyUnlocked(a) ? 0 : 1;
    const bUn = isPolicyUnlocked(b) ? 0 : 1;
    return aUn - bUn;
  });

  card.innerHTML = `
    <div class="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
      <div>
        <h3 class="text-base font-extrabold text-slate-800">Politika Kataloğu (${POLICY_DEFS.length} Politika)</h3>
        <div class="text-[11px] text-slate-500">Yürürlükte: <strong>${POLICY_DEFS.filter(p => state.policies[p.id]?.active).length}</strong> • Katalogda: <strong>${POLICY_DEFS.filter(p => !state.policies[p.id]?.active).length}</strong></div>
      </div>
      <button id="btn-close-center-modal" class="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"><i data-lucide="x" class="w-4 h-4"></i></button>
    </div>
    <div class="px-5 pt-3 pb-2 bg-white border-b border-slate-200 space-y-2">
      <input id="catalog-search-input" type="text" value="${ui.catalogSearch}" placeholder="Politika ara (ör. Karbon, İdam, Monoray)..." class="w-full bg-slate-50 border border-slate-300 focus:border-sky-500 rounded-xl px-3 py-1.5 text-xs text-slate-800 outline-none" />
      <div class="flex gap-1 overflow-x-auto pb-0.5 text-[11px]">
        <button data-cat-tab="all" class="px-2.5 py-1 rounded-lg font-bold shrink-0 cursor-pointer ${ui.catalogCat === 'all' ? 'bg-sky-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}">Tümü</button>
        ${SECTORS.map(s => `
          <button data-cat-tab="${s.id}" class="px-2.5 py-1 rounded-lg font-bold shrink-0 cursor-pointer ${ui.catalogCat === s.id ? 'bg-sky-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}">${s.icon} ${s.short}</button>
        `).join('')}
      </div>
    </div>
    <div class="p-4 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[54vh]">
      ${filtered.map(p => {
        const act = !!state.policies[p.id]?.active;
        const unlocked = isPolicyUnlocked(p);
        const sec = SECTORS.find(s => s.id === p.cat);
        return `
          <button data-pick-pol="${p.id}" ${!unlocked ? 'disabled' : ''} class="text-left p-2.5 rounded-xl border transition flex items-center justify-between gap-2 ${act ? 'bg-emerald-50/70 border-emerald-200 hover:border-emerald-400 cursor-pointer' : unlocked ? 'bg-white border-slate-200 hover:border-sky-400 hover:bg-sky-50/50 cursor-pointer' : 'bg-slate-100/80 border-slate-200 opacity-65 cursor-not-allowed'}">
            <div class="flex items-center gap-2 min-w-0">
              <span class="text-base shrink-0">${p.icon}</span>
              <div class="min-w-0">
                <div class="text-xs font-bold text-slate-800 truncate">${p.name}</div>
                <div class="text-[10px] text-slate-500">${sec.short} • <strong class="${MAJOR_POLICIES.has(p.id) ? 'text-rose-600' : 'text-amber-700'}">${getPolicyActionSpCost(p, !act)} SP</strong>${MAJOR_POLICIES.has(p.id) ? ' • Kritik' : ''}</div>
              </div>
            </div>
            ${act ? '<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 shrink-0">Aktif</span>'
              : unlocked ? '<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-100 text-sky-700 shrink-0">+ Ekle</span>'
              : `<span class="text-[9.5px] font-mono-num font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-600 shrink-0">🔒 ${p.unlockYear}</span>`}
          </button>
        `;
      }).join('')}
    </div>
  `;

  document.getElementById('btn-close-center-modal').addEventListener('click', closeCenterModal);
  const inp = document.getElementById('catalog-search-input');
  inp.addEventListener('input', () => {
    ui.catalogSearch = inp.value;
    renderCatalogModal(card);
    const nextInp = document.getElementById('catalog-search-input');
    if (nextInp) { nextInp.focus(); nextInp.setSelectionRange(nextInp.value.length, nextInp.value.length); }
  });
  card.querySelectorAll('[data-cat-tab]').forEach(b => {
    b.addEventListener('click', () => { sfxClick(); ui.catalogCat = b.dataset.catTab; renderCatalogModal(card); });
  });
  card.querySelectorAll('[data-pick-pol]').forEach(b => {
    b.addEventListener('click', () => {
      sfxClick();
      ui.selectedPolicyId = b.dataset.pickPol;
      ui.modalMode = 'policy';
      renderCenterModal();
    });
  });
}

/* =========================================================================
   7. SCREEN 2: PRESTIGIOUS 3D PARLIAMENT (CHESS-PAWN MPS + SILKY CAMERA)
   ========================================================================= */
export function renderChat() {
  const panel = document.getElementById('ai-chat-panel');
  if (ui.chatChannel === 'orders') ui.chatChannel = 'promises';
  if (ui.chatOpen) {
    panel.classList.remove('hidden');
    if (ui.chatChannel !== 'promises') setTimeout(() => ensureAIOpeningMessage(ui.chatChannel, false), 0);
  } else panel.classList.add('hidden');
  const adv = getActiveAdvisor();
  const hdrTitle = document.getElementById('chat-header-title');
  const hdrSub = document.getElementById('ai-mode-label');
  if (ui.chatChannel === 'advisor') {
    if (hdrTitle) hdrTitle.textContent = 'BAŞDANIŞMANLIK';
    if (hdrSub) hdrSub.textContent = `${adv.name} • ${adv.title}`;
  } else if (ui.chatChannel === 'lobby') {
    const pDef = ui.activeLobbyParty ? PARTY_DEFS.find(x => x.id === ui.activeLobbyParty) : null;
    if (hdrTitle) hdrTitle.textContent = 'MECLİS KULİS ODASI';
    if (hdrSub) hdrSub.textContent = pDef ? `${pDef.rep} • ${pDef.name}` : 'Parti Temsilcileri Görüşmesi';
  } else if (ui.chatChannel === 'diplomat') {
    const nDef = NATION_DEFS[ui.chatTargetNation] || NATION_DEFS.ostovya;
    if (hdrTitle) hdrTitle.textContent = 'DIŞİŞLERİ MÜZAKERE MASASI';
    if (hdrSub) hdrSub.textContent = `${nDef.leader} • ${nDef.fullName}`;
  } else if (ui.chatChannel === 'military') {
    if (hdrTitle) hdrTitle.textContent = 'GENELKURMAY BAŞKANLIĞI';
    if (hdrSub) hdrSub.textContent = 'Orgeneral Kaya • Genelkurmay Başkanı';
  } else {
    const credVal = Math.round(state.credibility ?? 70);
    const credMeta = getCredibilityLabel(credVal);
    if (hdrTitle) hdrTitle.textContent = 'SÖZ DEFTERİ & GÜVENİLİRLİK';
    if (hdrSub) hdrSub.textContent = `Güvenilirlik: %${credVal} • ${credMeta.text}`;
  }

  document.querySelectorAll('.chat-ch-btn').forEach(btn => {
    const act = btn.dataset.chatChannel === ui.chatChannel;
    btn.className = `chat-ch-btn flex-1 py-1 px-1 rounded-md font-bold cursor-pointer whitespace-nowrap ${btn.dataset.chatChannel === 'promises' ? 'flex items-center justify-center gap-0.5 ' : ''}${act ? 'bg-sky-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-200'}`;
  });

  const activePromises = state.promises?.active || [];
  const pLen = activePromises.length;
  const tabBadge = document.getElementById('orders-tab-badge');
  const btnBadge = document.getElementById('chat-btn-orders-badge');
  if (tabBadge) { tabBadge.textContent = pLen; tabBadge.classList.toggle('hidden', pLen === 0); }
  if (btnBadge) { btnBadge.textContent = pLen; btnBadge.classList.toggle('hidden', pLen === 0); }

  const chatFormEl = document.getElementById('chat-form');
  const quickWrapEl = document.getElementById('chat-quick-prompts');
  const chatInp = document.getElementById('chat-input');
  const chatSubBtn = document.querySelector('#chat-form button[type="submit"]');
  if (chatFormEl) chatFormEl.classList.toggle('hidden', ui.chatChannel === 'promises');
  if (quickWrapEl) quickWrapEl.classList.toggle('hidden', ui.chatChannel === 'promises');
  if (chatInp && chatSubBtn) {
    chatInp.placeholder = 'Mesajını yaz...';
    chatSubBtn.textContent = 'Gönder';
  }

  const ctxBar = document.getElementById('chat-context-bar');
  if (ui.chatChannel === 'diplomat') {
    ctxBar.classList.remove('hidden');
    const negBadge = ui.activeTreatyNegotiation
      ? `<span class="text-[10px] bg-amber-500/20 text-amber-900 border border-amber-400/50 px-2 py-0.5 rounded-full font-extrabold shrink-0">Müzakere Açık: ${ui.activeTreatyNegotiation.label}</span>`
      : `<span class="text-slate-500">Muhatap:</span>`;
    const opts = Object.values(NATION_DEFS).filter(n => n.id !== 'player')
      .map(n => `<option value="${n.id}" ${ui.chatTargetNation === n.id ? 'selected' : ''}>${n.name} (${n.leader})</option>`).join('');
    ctxBar.innerHTML = `${negBadge}<select id="chat-nation-select" class="bg-white border border-slate-300 text-slate-800 rounded px-2 py-0.5 text-[11px] outline-none">${opts}</select>`;
    document.getElementById('chat-nation-select').addEventListener('change', e => { ui.chatTargetNation = e.target.value; ui.activeTreatyNegotiation = null; renderChat(); ensureAIOpeningMessage('diplomat', true); });
  } else if (ui.chatChannel === 'lobby') {
    ctxBar.classList.remove('hidden');
    if (ui.activeLobbyParty) {
      const pDef = PARTY_DEFS.find(x => x.id === ui.activeLobbyParty);
      ctxBar.innerHTML = `<span class="text-sky-700 font-bold">Aktif Kulis: ${pDef.rep} (${pDef.short})</span><span class="text-[10px] text-slate-400">İkna et!</span>`;
    } else {
      ctxBar.innerHTML = `<span class="text-slate-400">Meclis → Partiler sekmesinden 2 SP ile görüşme başlat.</span>`;
    }
  } else if (ui.chatChannel === 'advisor') {
    ctxBar.classList.remove('hidden');
    ctxBar.innerHTML = `
      <div class="flex items-center gap-2 min-w-0">
        <span class="w-6 h-6 rounded-full ${adv.color} text-white text-[10px] font-extrabold flex items-center justify-center shrink-0 shadow-xs">${adv.avatar}</span>
        <div class="min-w-0 leading-tight">
          <div class="text-[11px] font-extrabold text-slate-800 truncate">${adv.name}</div>
          <div class="text-[9.5px] text-slate-500 truncate">${adv.style}</div>
        </div>
      </div>
      <button id="btn-toggle-advisor-picker" type="button" class="shrink-0 inline-flex items-center gap-1 bg-white hover:bg-sky-50 border border-slate-300 hover:border-sky-400 text-slate-700 hover:text-sky-700 font-bold text-[10.5px] px-2.5 py-1 rounded-lg shadow-xs transition cursor-pointer">
        <span>${ui.advisorPickerOpen ? 'Kapat' : 'Danışman Değiştir'}</span>
      </button>
    `;
    document.getElementById('btn-toggle-advisor-picker').addEventListener('click', () => {
      sfxClick();
      ui.advisorPickerOpen = !ui.advisorPickerOpen;
      renderChat();
    });
  } else if (ui.chatChannel === 'promises') {
    const credVal = Math.round(state.credibility ?? 70);
    const credMeta = getCredibilityLabel(credVal);
    ctxBar.classList.remove('hidden');
    ctxBar.innerHTML = `<span class="text-amber-900 font-extrabold text-[10.5px]">📜 Aktif Sözler (${pLen})</span><span class="px-2 py-0.5 rounded-full border text-[9.5px] font-extrabold ${credMeta.cls}">Güvenilirlik %${credVal} • ${credMeta.text}</span>`;
  } else {
    ctxBar.classList.add('hidden');
  }

  const msgBox = document.getElementById('chat-messages');
  if (ui.chatChannel === 'promises') {
    const credVal = Math.round(state.credibility ?? 70);
    const hist = (state.promises?.history || []).slice(0, 8);
    msgBox.innerHTML = `
      <div class="space-y-2.5">
        <div class="p-2.5 rounded-xl bg-[#f7f0e2] border border-[#d6c29f] space-y-1">
          <div class="flex justify-between items-center text-[10.5px] font-extrabold text-[#2b2118]">
            <span>Siyasi Güvenilirlik Endeksi</span>
            <span class="font-mono-num">%${credVal}/100</span>
          </div>
          <div class="w-full h-2 bg-[#e2d4ba] rounded-full overflow-hidden">
            <div class="h-full ${credVal >= 60 ? 'bg-emerald-700' : credVal >= 38 ? 'bg-amber-600' : 'bg-rose-700'}" style="width:${credVal}%"></div>
          </div>
          <p class="text-[10px] text-[#5c4734]">Kabine ültimatomlarında ikna şansınızı ve Meclis pazarlıklarındaki ağırlığınızı belirler.</p>
        </div>
        ${pLen === 0 ? `
          <div class="text-center p-4 rounded-xl bg-slate-50 border border-slate-200 text-slate-500 space-y-1">
            <div class="text-xl">📜</div>
            <div class="font-bold text-slate-700 text-xs">Aktif söz bulunmuyor</div>
            <p class="text-[10.5px] leading-relaxed">Bakan ültimatomlarında uzlaştığınızda veya Meclis → Partiler sekmesinde kapalı kapı sözü verdiğinizde buraya işlenir.</p>
          </div>
        ` : `
          <div class="text-[10px] font-extrabold uppercase tracking-wider text-[#6e563b]">Aktif Taahhütler (${pLen})</div>
          ${activePromises.map(pr => {
            const curVal = getPromiseMetricValue(pr.metric);
            const rem = Math.max(0, pr.deadlineTurn - state.meta.turn);
            const done = isPromiseSatisfied(pr);
            const scopeBadge = pr.scope === 'parliament'
              ? '<span class="px-1.5 py-0.5 rounded bg-sky-100 text-sky-900 border border-sky-200 text-[9px] font-bold">Meclis • Halka Etkisiz</span>'
              : '<span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 text-[9px] font-bold">Kabine</span>';
            return `
              <div class="p-2.5 rounded-xl bg-[#fffaf0] border ${done ? 'border-emerald-400' : rem <= 1 ? 'border-rose-400' : 'border-[#cbb691]'} space-y-1">
                <div class="flex items-center justify-between gap-1.5">
                  <span class="font-extrabold text-[11px] text-[#2b2118] truncate">${escapeHtml(pr.targetName)}</span>
                  ${scopeBadge}
                </div>
                <div class="text-[11px] text-[#3f2e1f] font-medium">${escapeHtml(pr.title)}</div>
                <div class="flex items-center justify-between text-[10px] font-mono-num pt-0.5">
                  <span class="text-[#5c4734]">Mevcut: <strong>${formatPromiseMetric(pr.metric, curVal)}</strong> → Hedef: <strong>${pr.dir === 'lte' ? '≤' : '≥'} ${formatPromiseMetric(pr.metric, pr.targetVal)}</strong></span>
                  <span class="font-extrabold ${done ? 'text-emerald-700' : rem <= 1 ? 'text-rose-700' : 'text-amber-800'}">${done ? '✓ Hazır' : `${rem} ay`}</span>
                </div>
              </div>`;
          }).join('')}
        `}
        ${hist.length ? `
          <div class="pt-1 space-y-1">
            <div class="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">Geçmiş Kayıtlar</div>
            ${hist.map(pr => `
              <div class="px-2.5 py-1.5 rounded-lg border text-[10.5px] flex items-center justify-between gap-2 ${pr.status === 'kept' ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'}">
                <span class="truncate"><strong>${pr.status === 'kept' ? '✓' : '✗'} ${escapeHtml(pr.targetName)}:</strong> ${escapeHtml(pr.title)}</span>
                <span class="text-[9.5px] font-bold shrink-0">${pr.status === 'kept' ? 'Tutuldu' : 'Bozuldu'}</span>
              </div>
            `).join('')}
          </div>
        ` : ''}
      </div>`;
  } else {
    const msgs = getChatHistory(ui.chatChannel);
    msgBox.innerHTML = msgs.map(m => `
      <div class="flex ${m.sender === 'user' ? 'justify-end' : 'justify-start'}">
        <div class="max-w-[88%] rounded-xl px-3 py-2 leading-relaxed ${m.sender === 'user' ? 'bg-sky-600 text-white font-semibold' : 'bg-slate-100 border border-slate-200 text-slate-800'}">
          ${m.sender === 'ai' && m.speaker ? `<div class="text-[10px] font-extrabold text-sky-700 mb-0.5">${m.speaker}</div>` : ''}
          <div ${m._pending ? 'id="chat-stream-live"' : ''}>${m.text}</div>
          ${m.effectTag ? `<div class="mt-1.5 text-[10px] font-mono-num border-t border-slate-200 pt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">${String(m.effectTag).split(' • ').map(part => {
            const isBad = /✗|⚔|Yetersiz|Başarısız|Feshedildi|İkna Olmadı|Reddedildi|Ambargo Uygulandı|:\s*-\d|-\d+\s*(SP|M\$|Destek)/i.test(part);
            const isNeutral = /Yerel Yedek|Direktif:|Meclise Sunuldu/i.test(part) && !isBad;
            const cls = isBad ? 'text-rose-600 font-bold' : (isNeutral ? 'text-slate-600 font-semibold' : 'text-emerald-700 font-bold');
            return `<span class="${cls}">${part}</span>`;
          }).join('<span class="text-slate-300">•</span>')}</div>` : ''}
        </div>
      </div>
    `).join('');
  }
  msgBox.scrollTop = msgBox.scrollHeight;

  const picker = document.getElementById('advisor-picker-overlay');
  if (picker) {
    if (ui.chatChannel === 'advisor' && ui.advisorPickerOpen) {
      picker.classList.remove('hidden');
      picker.innerHTML = `
        <div class="flex items-center justify-between pb-1.5 border-b border-slate-200">
          <div>
            <div class="text-xs font-extrabold text-slate-900">Başdanışman Seçimi</div>
            <div class="text-[10px] text-slate-500">Her danışmanın kendi sohbet geçmişi ve uzmanlık alanı ayrıdır</div>
          </div>
          <button id="btn-close-adv-picker" type="button" class="text-slate-400 hover:text-slate-700 text-xs font-bold px-1.5 py-0.5 rounded hover:bg-slate-200 cursor-pointer">✕</button>
        </div>
        <div class="grid grid-cols-1 gap-2">
          ${ADVISOR_DEFS.map(a => {
            const isCur = a.id === adv.id;
            return `
              <button data-pick-adv="${a.id}" type="button" class="pick-adv-card w-full text-left rounded-xl p-2.5 border transition cursor-pointer flex items-start gap-2.5 ${
                isCur ? 'bg-sky-50 border-sky-400 ring-1 ring-sky-300 shadow-xs' : 'bg-white hover:bg-slate-50 border-slate-200 hover:border-sky-300'
              }">
                <span class="w-9 h-9 rounded-xl ${a.color} text-white text-xs font-extrabold flex items-center justify-center shrink-0 shadow-sm">${a.avatar}</span>
                <div class="min-w-0 flex-1">
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-xs font-extrabold text-slate-900">${a.name}</span>
                    ${isCur ? '<span class="text-[9.5px] font-extrabold bg-sky-600 text-white px-1.5 py-0.5 rounded-full">Aktif</span>' : '<span class="text-[9.5px] font-bold text-sky-600">Seç →</span>'}
                  </div>
                  <div class="text-[10.5px] font-semibold text-slate-600">${a.title}</div>
                  <div class="text-[10px] text-slate-500 mt-0.5">${a.style}</div>
                </div>
              </button>`;
          }).join('')}
        </div>
      `;
      document.getElementById('btn-close-adv-picker')?.addEventListener('click', () => {
        sfxClick(); ui.advisorPickerOpen = false; renderChat();
      });
      picker.querySelectorAll('.pick-adv-card').forEach(btn => {
        btn.addEventListener('click', () => {
          sfxClick();
          const newId = btn.dataset.pickAdv;
          state.activeAdvisorId = newId;
          ui.advisorPickerOpen = false;
          saveState();
          showToast(`Başdanışman: ${getActiveAdvisor().name}`, 'sky');
          renderChat();
        });
      });
    } else {
      picker.classList.add('hidden');
    }
  }

  const quick = document.getElementById('chat-quick-prompts');
  const sugs = ui.chatChannel === 'advisor'
    ? ['Bütçeyi nasıl dengeleriz?', 'Enflasyon için ne yapalım?']
    : ui.chatChannel === 'lobby'
      ? ['Gelecek ay taleplerinizi destekleyeceğim, bu yasaya evet deyin', 'Ulusal güvenlik için ortak hareket edelim', 'Bunu zorla geçiririm, itiraz etmeyin (Riskli)']
      : ui.chatChannel === 'diplomat'
        ? ['Karşılıklı gümrük ve yatırım garantisi sunuyoruz, imzalayalım', 'Sınır güvenliği ve uzun vadeli enerji ortaklığı öneriyoruz']
        : ui.chatChannel === 'orders'
          ? ['Kuzey sınırında tahkimat ve ikmal hazırlığı başlat', 'Sarmatya ile gizli petrol indirimi görüşmesi yap', 'Sanayi odasıyla enflasyonla mücadele toplantısı düzenle']
          : ['Kuzey sınırında savunma hattı kur', 'Ostovya cephesinde sınırlı taarruz hazırla'];
  quick.innerHTML = sugs.map(s => `<button type="button" class="quick-prompt-btn shrink-0 bg-white hover:bg-sky-50 border border-slate-300 text-slate-700 px-2 py-1 rounded-md cursor-pointer">${s}</button>`).join('');
  quick.querySelectorAll('.quick-prompt-btn').forEach(b => {
    b.addEventListener('click', () => {
      document.getElementById('chat-input').value = b.textContent;
      document.getElementById('chat-form').dispatchEvent(new Event('submit'));
    });
  });
}

export function renderTopBar() {
  document.getElementById('ui-date').textContent = `${formatDate(state.meta.year, state.meta.month)} • T${state.meta.turn}`;
  const b = calcBudgetBreakdown();
  document.getElementById('stat-income').textContent = `+${b.income}`;
  document.getElementById('stat-expense').textContent = `-${b.expense}`;
  const tr = document.getElementById('stat-treasury');
  tr.textContent = `${fmtNum(state.macro.treasury)} M$`;
  tr.className = `font-mono-num font-bold ${state.macro.treasury < 0 ? 'text-rose-600' : 'text-slate-800'}`;

  document.getElementById('stat-sp').textContent = state.macro.politicalCapital;
  document.getElementById('stat-sp-rate').textContent = `(+${calcMonthlySPGain()})`;
  updateStoryDossiersBadges();
  const popBtn = document.getElementById('stat-pop-btn');
  const popEl = document.getElementById('stat-pop');
  const popTrendEl = document.getElementById('stat-pop-trend');
  if (popBtn && popEl) {
    const app = getOverallApproval();
    const prevApp = typeof state.meta.prevApproval === 'number' ? state.meta.prevApproval : app;
    const diffApp = app - prevApp;
    popEl.textContent = `${app}%`;
    const toneCls = app < 40
      ? 'bg-rose-50 hover:bg-rose-100 border-rose-200 text-rose-700'
      : (app < 55
        ? 'bg-amber-50/90 hover:bg-amber-100 border-amber-200 text-amber-800'
        : 'bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-700');
    popBtn.className = `${toneCls} border rounded-lg px-2 py-1 flex items-center gap-1 cursor-pointer transition`;
    if (popTrendEl) {
      if (diffApp > 0) { popTrendEl.textContent = '▲'; popTrendEl.className = 'text-[9px] font-extrabold text-emerald-600 leading-none'; }
      else if (diffApp < 0) { popTrendEl.textContent = '▼'; popTrendEl.className = 'text-[9px] font-extrabold text-rose-600 leading-none'; }
      else { popTrendEl.textContent = ''; }
    }
    const nextEl = state.parliament?.nextElection || { year: 1978, month: 1 };
    const monthsLeft = Math.max(0, (nextEl.year - state.meta.year) * 12 + (nextEl.month - state.meta.month));
    popBtn.title = `Halk Desteği: %${app} • Sonraki Seçim: ${formatDate(nextEl.year, nextEl.month)} (${monthsLeft} ay kaldı) — 21 seçmen detayı için tıklayın`;
  }
  document.getElementById('stat-legitimacy').textContent = `${Math.round(state.macro.legitimacy)}%`;
  document.getElementById('stat-stability').textContent = `${Math.round(state.macro.stability)}%`;
  document.getElementById('stat-prestige').textContent = Math.round(state.macro.prestige);

  const bc = state.parliament.pendingBills.length;
  const badge = document.getElementById('badge-bills');
  if (badge) {
    if (bc > 0) { badge.textContent = bc; badge.classList.remove('hidden'); }
    else badge.classList.add('hidden');
  }
  const hsBills = document.getElementById('hotspot-parl-bills');
  if (hsBills) {
    if (bc > 0) { hsBills.textContent = bc; hsBills.classList.remove('hidden'); }
    else hsBills.classList.add('hidden');
  }
  document.querySelectorAll('#header-quick-nav [data-nav-screen]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.navScreen === ui.activeScreen);
  });
  updateHeaderCountryBadge();
}

export function renderGameOverModal() {
  const modal = document.getElementById('modal-gameover');
  if (!modal) return;
  const go = state.meta.gameOver;
  if (!go) { modal.classList.add('hidden'); return; }
  document.getElementById('go-badge').textContent = go.badge || 'HÜKÜMET DÜŞTÜ';
  document.getElementById('go-title').textContent = go.title || 'Devlet Krizi';
  document.getElementById('go-reason').textContent = go.reason || '';
  document.getElementById('go-stats').innerHTML = `
    <div class="bg-slate-50 border border-slate-200 rounded-lg p-2"><span class="text-[10px] text-slate-500 block">Tarih</span><strong class="font-mono-num text-slate-800">${formatDate(state.meta.year, state.meta.month)}</strong></div>
    <div class="bg-slate-50 border border-slate-200 rounded-lg p-2"><span class="text-[10px] text-slate-500 block">Hazine</span><strong class="font-mono-num ${state.macro.treasury < 0 ? 'text-rose-600' : 'text-emerald-700'}">${fmtNum(state.macro.treasury)} M$</strong></div>
    <div class="bg-slate-50 border border-slate-200 rounded-lg p-2"><span class="text-[10px] text-slate-500 block">Halk Desteği</span><strong class="font-mono-num text-rose-600">%${getOverallApproval()}</strong></div>
    <div class="bg-slate-50 border border-slate-200 rounded-lg p-2"><span class="text-[10px] text-slate-500 block">İstikrar / Meşruiyet</span><strong class="font-mono-num text-rose-600">%${state.macro.stability} / %${state.macro.legitimacy}</strong></div>
  `;
  const reasonEl = document.getElementById('go-reason');
  Object.assign(reasonEl.style, { whiteSpace: 'pre-line', maxHeight: '45vh', overflowY: 'auto' });
  document.getElementById('btn-go-bailout')?.classList.toggle('hidden', !!go.final);
  modal.classList.remove('hidden');
}

export function renderEraCompleteModal() {
  const modal = document.getElementById('modal-era-complete');
  if (!modal || !ui.showEraModalPending) return;
  ui.showEraModalPending = false;
  const app = getOverallApproval();
  const provCount = PROVINCE_DEFS.filter(p => state.world.provinces[p.id]?.controller === 'player').length;
  const score = Math.round(
    app * 0.30 + state.macro.stability * 0.20 + state.macro.legitimacy * 0.20 +
    state.macro.prestige * 0.15 + clamp(state.macro.gdpGrowth * 5 + 30, 0, 50) * 0.30 +
    (state.macro.treasury >= 0 ? 10 : -15) + Math.min(15, (provCount - 6) * 2.5)
  );
  const grade = score >= 82 ? 'S' : (score >= 70 ? 'A' : (score >= 56 ? 'B' : (score >= 42 ? 'C' : 'D')));
  const title = provCount >= 12
    ? 'İç Deniz İmparatorluğu'
    : (state.macro.legitimacy >= 70 && app >= 60 ? 'Demokratik Refah Mimarı' : (state.macro.treasury >= 1500 ? 'Ekonomik Süper Güç' : 'Yeni Yüzyıla Ulaşan Cumhuriyet'));
  document.getElementById('era-title').textContent = title;
  document.getElementById('era-grade').textContent = grade;
  document.getElementById('era-summary').textContent = `1974 petrol kriziyle başlayan 26 yıllık tarihi dönem 2000 yılına ulaştı. Paladya Cumhuriyeti yeni yüzyıla ${provCount} eyalet, %${app} halk desteği ve ${fmtNum(state.macro.treasury)} M$ hazine ile giriyor. ${buildPersonalEpilogueText()}`;
  document.getElementById('era-stats').innerHTML = `
    <div class="bg-slate-50 border border-slate-200 rounded-lg p-2"><span class="text-[10px] text-slate-500 block">Hazine</span><strong class="font-mono-num ${state.macro.treasury < 0 ? 'text-rose-600' : 'text-emerald-700'}">${fmtNum(state.macro.treasury)} M$</strong></div>
    <div class="bg-slate-50 border border-slate-200 rounded-lg p-2"><span class="text-[10px] text-slate-500 block">Halk Desteği</span><strong class="font-mono-num text-sky-700">%${app}</strong></div>
    <div class="bg-slate-50 border border-slate-200 rounded-lg p-2"><span class="text-[10px] text-slate-500 block">Eyaletler</span><strong class="font-mono-num text-indigo-700">${provCount} / ${PROVINCE_DEFS.length}</strong></div>
    <div class="bg-slate-50 border border-slate-200 rounded-lg p-2"><span class="text-[10px] text-slate-500 block">İtibar / Tehdit</span><strong class="font-mono-num text-slate-800">${state.macro.prestige} / %${Math.round(state.world.threat || 0)}</strong></div>
  `;
  modal.classList.remove('hidden');
}

export let isScreenTransitioning = false;
export function updateCityAtmosphere() {
  const atmo = document.getElementById('palas-atmo');
  const dot = document.getElementById('city-atmo-dot');
  const label = document.getElementById('city-atmo-label');

  if (!atmo) return;
  const atWar = Object.values(state.world?.nations || {}).some(n => n.atWar);
  const activeCrises = Object.values(state.crises || {}).filter(c => c && c.active).length;
  const isCrisis = !atWar && (activeCrises >= 2 || (state.macro?.stability || 50) < 42);
  atmo.classList.toggle('atmo-war', atWar);
  atmo.classList.toggle('atmo-crisis', isCrisis);
  if (dot && label) {
    if (atWar) {
      dot.className = 'w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse shadow-sm shrink-0';
      label.textContent = `${formatDate(state.meta.year, state.meta.month)} • Savaş Alarmı (Karartma)`;
    } else if (isCrisis) {
      dot.className = 'w-2.5 h-2.5 rounded-full bg-amber-400 shadow-sm shrink-0';
      label.textContent = `${formatDate(state.meta.year, state.meta.month)} • Gergin Kriz Havası`;
    } else {
      dot.className = 'w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-sm shrink-0';
      label.textContent = `${formatDate(state.meta.year, state.meta.month)} • Başkent Gündüzü`;
    }
  }
}

export function transitionToScreen(targetScreen, direction = null, origin = '50% 50%') {
  if (!targetScreen) return;
  const prevScreen = ui.activeScreen;
  if (prevScreen === targetScreen) {
    updateCityAtmosphere();
    renderAll();
    return;
  }
  if (isScreenTransitioning) return;

  const prevEl = document.getElementById(`screen-${prevScreen}`);
  const nextEl = document.getElementById(`screen-${targetScreen}`);
  if (!prevEl || !nextEl) {
    ui.activeScreen = targetScreen;
    renderAll();
    return;
  }

  const dir = direction || ((SCREEN_DEPTH[targetScreen] ?? 1) > (SCREEN_DEPTH[prevScreen] ?? 1) ? 'zoom-in' : 'zoom-out');
  isScreenTransitioning = true;
  ui.activeScreen = targetScreen;
  if (targetScreen === 'palace') { markOnboardingStep('palace'); setTimeout(openNextEvent, 700); }
  else if (targetScreen === 'parliament') markOnboardingStep('parliament');
  else if (targetScreen === 'policy-desk') markOnboardingStep('policy');
  else if (targetScreen === 'map') markOnboardingStep('map');
  renderTopBar();

  // Prepare target screen content before revealing it
  if (targetScreen === 'policies') {
    updateCityAtmosphere();
  } else if (targetScreen === 'policy-desk') {
    nextEl.classList.remove('hidden');
    polCam.fittedOnce = false;
    _lastPaperRectKey = '';
    renderCenterVoterBox();
    renderCenterModal();
    drawPolicyWeb();
  } else if (targetScreen === 'parliament') {
    nextEl.classList.remove('hidden');
    initParliament3D();
    renderParliamentUI();
  } else if (targetScreen === 'palace') {
    nextEl.classList.remove('hidden');
    renderPalaceHUD();
  } else if (targetScreen === 'map') {
    nextEl.classList.remove('hidden');
    renderMapRightPanel();
    drawRegionMap();
  }

  const animClasses = ['anim-screen', 'cam-zoom-in-exit', 'cam-zoom-in-enter', 'cam-zoom-out-exit', 'cam-zoom-out-enter'];
  prevEl.classList.remove(...animClasses);
  nextEl.classList.remove(...animClasses, 'hidden');

  prevEl.style.transformOrigin = origin;
  nextEl.style.transformOrigin = origin;
  void nextEl.offsetWidth;

  if (dir === 'zoom-in') {
    prevEl.classList.add('cam-zoom-in-exit');
    nextEl.classList.add('cam-zoom-in-enter');
  } else {
    prevEl.classList.add('cam-zoom-out-exit');
    nextEl.classList.add('cam-zoom-out-enter');
  }

  renderChat();
  if (window.lucide) window.lucide.createIcons();

  setTimeout(() => {
    prevEl.classList.add('hidden');
    prevEl.classList.remove(...animClasses);
    nextEl.classList.remove(...animClasses);
    prevEl.style.transformOrigin = '';
    nextEl.style.transformOrigin = '';
    isScreenTransitioning = false;
    if (targetScreen === 'policy-desk') drawPolicyWeb();
    else if (targetScreen === 'map') drawRegionMap();
  }, 430);
}


/* =========================================================================
   ÖZEL KALEM — İLK 30 GÜN BRİFİNGİ (ONBOARDING SYSTEM)
   ========================================================================= */
// Rehberli başlangıç: Suna Hanım
function enterTutorialStep(t) {
  const step = ONBOARDING_STEPS[t.step];
  t.startTurn = state.meta.turn;
  t.stats = [state.macro.treasury, state.macro.inflation, state.macro.stability];
  step?.setup?.(state, t);
}

// Anlatılmamış yerleri gizler, sıradaki hedefi parlatır
function applyTutorialFocus() {
  const t = state.meta.tutorial;
  const on = !!t?.active;
  const step = on ? ONBOARDING_STEPS[t.step] : null;
  const known = new Set(['policies', ...ONBOARDING_STEPS.slice(0, (t?.step || 0) + 1).map(x => x.screen)]);
  document.querySelectorAll('.quick-nav-btn[data-nav-screen]').forEach(b => { b.style.display = !on || known.has(b.dataset.navScreen) ? '' : 'none'; });
  ['btn-city-open-palace', 'btn-city-enter-parl', 'btn-city-leave-map'].forEach(id => { const b = document.getElementById(id); if (b) b.style.display = on ? 'none' : ''; });
  document.querySelectorAll('header button').forEach(b => {
    if (b.classList.contains('quick-nav-btn') || ['btn-next-turn', 'btn-sound', 'btn-settings'].includes(b.id)) return;
    b.style.pointerEvents = on ? 'none' : '';
    b.style.opacity = on ? '0.45' : '';
  });
  const next = document.getElementById('btn-next-turn');
  if (next) next.style.visibility = !on || step?.advance ? '' : 'hidden';
  document.querySelectorAll('.city-hotspot').forEach(h => {
    const hide = on && !step.hl.includes('#' + h.id);
    h.style.opacity = hide ? '0.15' : '';
    h.style.pointerEvents = hide ? 'none' : '';
  });
  document.querySelectorAll('[data-tut-glow]').forEach(el => { el.style.boxShadow = ''; delete el.dataset.tutGlow; });
  (step?.hl || []).forEach(sel => document.querySelectorAll(sel).forEach(el => {
    el.dataset.tutGlow = '1';
    el.style.boxShadow = '0 0 0 3px #facc15, 0 0 18px 6px #facc15';
  }));
}

export function renderOnboardingBriefing() {
  const widget = document.getElementById('onboarding-widget');
  if (!widget) return;
  if (!state.meta.tutorial) {
    const fresh = (state.meta.turn || 1) === 1;
    state.meta.tutorial = { step: 0, active: fresh, notes: [] };
    if (fresh) { state.city.pressStance = 'strict'; enterTutorialStep(state.meta.tutorial); }
  }
  const t = state.meta.tutorial;
  t.notes = t.notes || [];
  const step = ONBOARDING_STEPS[t.step];
  applyTutorialFocus();
  const notes = t.notes.map(n => `<li class="mb-1">${n}</li>`).join('');
  if (state.meta.gameOver || (!t.active && !notes)) { widget.classList.add('hidden'); return; }
  widget.classList.remove('hidden');
  widget.style.cssText = t.active && step?.intro ? 'left:50%;bottom:50%;transform:translate(-50%,50%)' : '';
  const box = 'pointer-events-auto max-w-[calc(100vw-24px)] rounded-xl border border-amber-900/40 bg-[#fdf9f0] text-[#3f2e1f] shadow-xl';
  if (!t.active || !step) {
    widget.innerHTML = `<details class="${box} p-2 text-xs"><summary class="cursor-pointer font-bold">📒 Suna’nın Notları</summary><ul class="mt-2 w-[280px] max-h-[40vh] overflow-y-auto">${notes}</ul></details>`;
    return;
  }
  const done = !!step.done(state, ui, t);
  const diff = done && t.stats ? [['Hazine', state.macro.treasury], ['Enflasyon', state.macro.inflation], ['İstikrar', state.macro.stability]]
    .map(([name, v], i) => [name, Number((v - t.stats[i]).toFixed(1))]).filter(x => x[1])
    .map(([name, d]) => `${name} ${d > 0 ? '+' : ''}${d}`).join(' • ') : '';
  const btn = (act, label) => `<button type="button" data-tut="${act}" class="mt-2 mr-2 px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-[11px] font-bold cursor-pointer">${label}</button>`;
  const last = t.step === ONBOARDING_STEPS.length - 1;
  widget.innerHTML = `<div class="${box} w-[300px] p-3">
    <div class="flex items-center gap-2 mb-1">
      <div class="w-8 h-8 rounded-full bg-[#881337] text-amber-50 flex items-center justify-center font-bold">${TUTORIAL_GUIDE.name[0]}</div>
      <div class="flex-1"><div class="text-xs font-extrabold">${step.title}</div><div class="text-[10px] opacity-70">${TUTORIAL_GUIDE.name} • ${t.step + 1}/${ONBOARDING_STEPS.length}</div></div>
      <button type="button" data-tut="skip" class="text-[10px] underline cursor-pointer">Atla</button>
    </div>
    <p class="text-xs leading-relaxed">${done && step.after ? step.after : step.say}</p>
    ${diff ? `<p class="mt-1 text-[11px] font-bold animate-pulse">${diff}</p>` : ''}
    ${done ? (step.choices ? step.choices.map(c => btn('next', c)).join('') : btn('next', last ? 'Rehberi bitir' : 'Devam')) : ''}
  </div>`;
  t.shownDone = done;
}

export function initOnboardingEvents() {
  // Karakter düğmesi Köşk yerine karakter sayfasını açar
  document.addEventListener('click', e => {
    if (!e.target.closest('#btn-open-character')) return;
    e.stopPropagation();
    sfxClick();
    openCharacterPage();
  }, true);
  document.getElementById('btn-nav-laws')?.addEventListener('click', () => {
    sfxClick();
    ui.ledgerTab = 'archive';
    transitionToScreen('policy-desk');
    renderPolicyLedger();
  });
  // Bakan krizleri Köşk’te görüşülür
  document.addEventListener('click', e => {
    if (e.target.closest('#btn-open-corrupt-modal, #btn-open-ultimatum-modal') && ui.activeScreen !== 'palace') transitionToScreen('palace');
  }, true);
  const widget = document.getElementById('onboarding-widget');
  widget?.addEventListener('click', e => {
    const act = e.target.closest('[data-tut]')?.dataset.tut;
    const t = state.meta.tutorial;
    if (!act || !t) return;
    sfxClick();
    if (act === 'skip') {
      t.active = false;
      state.city.pressStance = 'guided';
      delete state.world.provinces.pa_2.disaster;
    } else {
      t.notes.push(`<b>${ONBOARDING_STEPS[t.step].title}:</b> ${ONBOARDING_STEPS[t.step].say}`);
      t.step += 1;
      if (t.step >= ONBOARDING_STEPS.length) t.active = false;
      else enterTutorialStep(t);
    }
    saveState();
    renderAll();
  });
  setInterval(() => {
    const t = state.meta.tutorial;
    if (!t?.active || widget.classList.contains('hidden')) return;
    applyTutorialFocus();
    if (!!ONBOARDING_STEPS[t.step]?.done(state, ui, t) !== t.shownDone) renderOnboardingBriefing();
  }, 500);
}

// Bekleyen işi olan sayfanın menü düğmesine işaret koyar
export function updateNavBadges() {
  const provs = Object.values(state.world?.provinces || {});
  const flags = {
    palace: !!state.meta.pendingPersonalEvent || (state.cabinet?.ministers || []).some(m => m && (m.corruptionState === 'discovered' || m.corruptionState === 'leaked')),
    parliament: (state.parliament?.pendingBills?.length || 0) > 0,
    map: provs.some(p => p.disaster && p.controller === 'player') || Object.values(state.world?.nations || {}).some(n => n.atWar)
  };
  document.querySelectorAll('.quick-nav-btn[data-nav-screen]').forEach(b => {
    b.querySelector('.nav-dot')?.remove();
    if (flags[b.dataset.navScreen]) b.insertAdjacentHTML('beforeend', '<span class="nav-dot" style="width:8px;height:8px;border-radius:50%;background:#e11d48;display:inline-block"></span>');
  });
}

export function getStateGoals() {
  const curApp = getOverallApproval();
  const netBal = state.macro.income - state.macro.expense;
  const crises = Object.values(state.crises || {}).filter(c => c && c.severity >= 25).length;
  return [
    { label: 'Enflasyonu %10 altına düşür', cur: `%${state.macro.inflation.toFixed(1)}`, done: state.macro.inflation < 10 },
    { label: 'Aylık bütçeyi artıya geçir', cur: `${netBal >= 0 ? '+' : ''}${Math.round(netBal)} M$`, done: netBal >= 0 },
    { label: 'Halk desteği %55 üstü', cur: `%${curApp}`, done: curApp >= 55 },
    { label: 'İstikrar %70', cur: `%${Math.round(state.macro.stability)}`, done: state.macro.stability >= 70 },
    { label: 'Büyük krizleri söndür', cur: `${crises} aktif`, done: crises === 0 }
  ];
}

// Ana sayfanın sol üstündeki hedef paneli
export function renderHomeGoals() {
  const screen = document.getElementById('screen-policies');
  if (!screen) return;
  let box = document.getElementById('home-goals');
  if (!box) {
    box = document.createElement('details');
    box.id = 'home-goals';
    box.open = window.innerWidth >= 900;
    box.style.cssText = 'position:absolute;top:12px;left:12px;z-index:20;width:250px;max-width:70vw;background:rgba(20,13,8,.86);color:#fdf6e7;border:1px solid rgba(224,168,70,.45);border-radius:10px;padding:8px 10px;font-size:11.5px';
    screen.appendChild(box);
  }
  const goals = getStateGoals();
  const x = state.macro;
  const problems = [
    x.treasury < 0 && 'Hazine açıkta',
    x.unemployment >= 11.5 && `İşsizlik yüksek: %${x.unemployment.toFixed(1)}`,
    x.stability < 35 && 'İstikrar tehlikeli düzeyde',
    x.energyCost >= 68 && 'Enerji maliyeti yüksek',
    ...Object.entries(state.world.nations).filter(([, n]) => n.atWar).map(([id]) => `Savaş: ${NATION_DEFS[id].fullName}`),
    ...collectDossiers().map(d => d.title)
  ].filter(Boolean);
  box.style.maxHeight = '70%';
  box.style.overflow = 'auto';
  box.innerHTML = `<summary style="cursor:pointer;font-weight:800;letter-spacing:.08em;color:#e0a846">HEDEFLER ${goals.filter(g => g.done).length}/${goals.length}</summary>${goals.map(g => `
    <div style="display:flex;justify-content:space-between;gap:8px;margin-top:6px;${g.done ? 'color:#86efac' : ''}"><span>${g.done ? '✓' : '○'} ${g.label}</span><b style="white-space:nowrap">${g.cur}</b></div>`).join('')}`;
  box.innerHTML += `<div style="margin-top:10px;font-weight:800;color:#e0a846">Güncel sorunlar (${problems.length})</div>${problems.map(p => `<div style="margin-top:4px">${String(p).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</div>`).join('') || '<div style="margin-top:4px">Acil sorun yok.</div>'}`;
}

export function renderAll() {
  renderTalkDock();
  renderHomeGoals();
  updateNavBadges();
  renderOnboardingBriefing();
  renderGameOverModal();
  renderEraCompleteModal();
  renderTopBar();
  document.querySelectorAll('.screen-view').forEach(el => el.classList.add('hidden'));
  const activeEl = document.getElementById(`screen-${ui.activeScreen}`);
  activeEl.classList.remove('hidden', 'anim-screen');
  void activeEl.offsetWidth;
  activeEl.classList.add('anim-screen');

  if (ui.activeScreen === 'policies') {
    updateCityAtmosphere();
  } else if (ui.activeScreen === 'policy-desk') {
    renderCenterVoterBox();
    renderCenterModal();
    drawPolicyWeb();
  } else if (ui.activeScreen === 'parliament') {
    initParliament3D();
    renderParliamentUI();
  } else if (ui.activeScreen === 'palace') {
    renderPalaceHUD();
  } else if (ui.activeScreen === 'map') {
    renderMapRightPanel();
    drawRegionMap();
  }
  renderChat();
  if (window.lucide) window.lucide.createIcons();
}

// Living 1974 Palas Ambient Canvas (harbor shimmer, ships, port smoke, subtle plaza pedestrians, drifting cloud shadows & seagulls — cars removed since real 1974 cars are in the photograph)
export const cityLife = (() => {
  const coatColors = ['#1e293b', '#475569', '#7c2d12', '#1e3a5f', '#3f6212', '#78350f', '#334155', '#991b1b', '#d6d3d1'];
  // Realigned to the new 1974 Palas & Strait Panorama (Parliament Plaza, Palm Square, Waterfront Promenade)
  const pedZones = [
    { x0: 0.485, y0: 0.815, x1: 0.645, y1: 0.875 },
    { x0: 0.410, y0: 0.845, x1: 0.560, y1: 0.915 },
    { x0: 0.260, y0: 0.560, x1: 0.370, y1: 0.630 },
    { x0: 0.215, y0: 0.755, x1: 0.335, y1: 0.825 }
  ];
  const pedestrians = Array.from({ length: 30 }, (_, i) => {
    const z = pedZones[i % pedZones.length];
    return {
      zone: i % pedZones.length,
      x: z.x0 + Math.random() * (z.x1 - z.x0),
      y: z.y0 + Math.random() * (z.y1 - z.y0),
      tx: z.x0 + Math.random() * (z.x1 - z.x0),
      ty: z.y0 + Math.random() * (z.y1 - z.y0),
      speed: 0.000038 + Math.random() * 0.000036,
      phase: Math.random() * Math.PI * 2,
      coat: coatColors[i % coatColors.length],
      pause: 0
    };
  });
  const ships = [
    { x: 0.49, y: 0.465, vx: 0.000036, len: 14 },
    { x: 0.72, y: 0.515, vx: -0.000030, len: 17 },
    { x: 0.59, y: 0.415, vx: -0.000024, len: 11 }
  ];
  const clouds = [
    { x: 0.18, y: 0.14, rx: 0.22, ry: 0.08, vx: 0.00007 },
    { x: 0.74, y: 0.18, rx: 0.25, ry: 0.09, vx: 0.00005 }
  ];
  const birds = Array.from({ length: 7 }, (_, i) => ({
    x: 0.22 + (i * 0.095), y: 0.16 + (i % 3) * 0.055,
    vx: 0.00020 + (i % 3) * 0.00005, phase: i * 1.4
  }));
  const smokes = Array.from({ length: 12 }, (_, i) => ({
    life: (i / 12), x0: i % 2 === 0 ? 0.355 : 0.855, y0: i % 2 === 0 ? 0.475 : 0.505, drift: (Math.random() - 0.3) * 0.014
  }));
  return { pedZones, pedestrians, ships, clouds, birds, smokes };
})();

export function drawPalasLife() {
  if (animTick % PERF_CFG.cityLifeSkip !== 0) return;
  const canvas = document.getElementById('palas-life-canvas');
  if (!canvas) return;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  const dpr = Math.min(window.devicePixelRatio || 1, PERF_CFG.max2dDpr);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const t = animTick * 0.016;
  const atWar = Object.values(state.world?.nations || {}).some(n => n.atWar);
  const activeCrises = Object.values(state.crises || {}).filter(c => c && c.severity >= 20).length;
  const approval = typeof getOverallApproval === 'function' ? getOverallApproval() : 50;

  // 1. Gentle Strait & Harbor Water Sunlight Shimmer + Harbor Lighthouse Glow
  if (!atWar) {
    ctx.save();
    for (let i = 0; i < 20; i++) {
      const sx = w * (0.31 + ((i * 0.034 + Math.sin(i * 4.1) * 0.02) % 0.64));
      const sy = h * (0.41 + ((i * 0.023) % 0.22));
      const tw = 0.25 + 0.75 * Math.max(0, Math.sin(t * 2.1 + i * 1.7));
      ctx.fillStyle = `rgba(255, 246, 214, ${(tw * 0.32).toFixed(3)})`;
      ctx.fillRect(sx, sy, 4 + tw * 4, 1.15);
    }
    // Subtle Golden Harbor Lighthouse Pulse at (0.438, 0.352)
    const lhPulse = 0.35 + 0.65 * Math.max(0, Math.sin(t * 1.6));
    const lhx = w * 0.438, lhy = h * 0.352;
    const lhg = ctx.createRadialGradient(lhx, lhy, 1, lhx, lhy, 14 + lhPulse * 10);
    lhg.addColorStop(0, `rgba(255, 245, 196, ${(0.55 * lhPulse).toFixed(3)})`);
    lhg.addColorStop(1, 'rgba(255, 245, 196, 0)');
    ctx.fillStyle = lhg;
    ctx.beginPath(); ctx.arc(lhx, lhy, 24, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // 2. Slow Harbor Ships & Faint White Wakes
  ctx.save();
  cityLife.ships.forEach(s => {
    s.x += s.vx;
    if (s.x > 0.94) s.x = 0.34;
    if (s.x < 0.33) s.x = 0.93;
    const sx = s.x * w, sy = s.y * h;
    const dir = s.vx >= 0 ? 1 : -1;
    ctx.strokeStyle = 'rgba(241, 245, 249, 0.38)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(sx - dir * (s.len * 0.5), sy);
    ctx.lineTo(sx - dir * (s.len * 2.4), sy - 2.2);
    ctx.moveTo(sx - dir * (s.len * 0.5), sy);
    ctx.lineTo(sx - dir * (s.len * 2.4), sy + 2.2);
    ctx.stroke();
    ctx.fillStyle = atWar ? 'rgba(51, 65, 85, 0.85)' : 'rgba(248, 250, 252, 0.86)';
    ctx.beginPath();
    ctx.ellipse(sx, sy, s.len * 0.45, 2.2, 0, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();

  // 3. Port / Industrial Smoke Wisps
  const smokeAlphaBase = clamp(0.10 + Math.max(0, (state.macro?.gdpGrowth || 1) * 0.03), 0.08, 0.24);
  ctx.save();
  cityLife.smokes.forEach(sm => {
    sm.life = (sm.life + 0.0028) % 1;
    const px = (sm.x0 + sm.life * (0.025 + sm.drift)) * w;
    const py = (sm.y0 - sm.life * 0.055) * h;
    const rad = 2.5 + sm.life * 9.5;
    const alpha = Math.sin(sm.life * Math.PI) * smokeAlphaBase;
    ctx.fillStyle = `rgba(226, 232, 240, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();

  // 4. Subtle Miniature Pedestrians on Parliament Plaza & Crosswalk
  ctx.save();
  cityLife.pedestrians.forEach(p => {
    if (p.pause > 0) {
      p.pause--;
    } else {
      const dx = p.tx - p.x, dy = p.ty - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 0.004) {
        const z = cityLife.pedZones[p.zone];
        p.tx = z.x0 + Math.random() * (z.x1 - z.x0);
        p.ty = z.y0 + Math.random() * (z.y1 - z.y0);
        p.pause = 20 + Math.floor(Math.random() * 55);
      } else {
        p.x += (dx / dist) * p.speed;
        p.y += (dy / dist) * p.speed;
      }
    }
    const px = p.x * w;
    const py = p.y * h;
    const pScale = clamp(0.65 + (p.y - 0.62) * 1.3, 0.65, 1.12);
    const stride = p.pause > 0 ? 0 : Math.sin(t * 7.2 + p.phase) * 0.8 * pScale;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
    ctx.beginPath();
    ctx.ellipse(px - 1.4 * pScale, py + 1.7 * pScale, 2.1 * pScale, 0.95 * pScale, -0.35, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(15, 23, 42, 0.82)';
    ctx.lineWidth = 0.85 * pScale;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px - stride, py + 1.8 * pScale);
    ctx.moveTo(px, py);
    ctx.lineTo(px + stride, py + 1.8 * pScale);
    ctx.stroke();

    ctx.fillStyle = p.coat;
    ctx.beginPath();
    ctx.ellipse(px, py - 0.9 * pScale, 1.1 * pScale, 1.5 * pScale, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f1d2b6';
    ctx.beginPath();
    ctx.arc(px, py - 2.6 * pScale, 0.88 * pScale, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();

  // 5. Dynamic Protest Crowd with Miniature Placards on Parliament Plaza During Low Approval / Crises
  if (approval < 46 || activeCrises >= 2) {
    ctx.save();
    const intensity = Math.min(22, Math.max(8, Math.round((50 - approval) * 0.7 + activeCrises * 4)));
    for (let i = 0; i < intensity; i++) {
      const jx = Math.sin(t * 3.1 + i * 2.1) * 1.1;
      const jy = Math.cos(t * 2.6 + i * 1.7) * 0.7;
      const px = w * (0.542 + (i % 8) * 0.0085) + jx;
      const py = h * (0.684 + Math.floor(i / 8) * 0.012) + jy;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.34)';
      ctx.beginPath(); ctx.ellipse(px - 1.2, py + 1.5, 2.0, 0.9, -0.3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = i % 2 === 0 ? '#1e293b' : '#475569';
      ctx.fillRect(px - 1, py - 2.2, 2.0, 3.0);
      ctx.fillStyle = '#f1d2b6';
      ctx.beginPath(); ctx.arc(px, py - 3.0, 0.9, 0, Math.PI * 2); ctx.fill();
      if (i % 4 === 0) {
        const wave = Math.sin(t * 5.2 + i) * 0.8;
        ctx.fillStyle = i % 8 === 0 ? '#dc2626' : '#f8fafc';
        ctx.fillRect(px + 1.2 + wave, py - 6.2, 3.6, 2.2);
      }
    }
    ctx.restore();
  }

  // 6. Soft Drifting Cloud Shadows
  ctx.save();
  cityLife.clouds.forEach(cl => {
    cl.x += cl.vx;
    if (cl.x - cl.rx > 1.15) cl.x = -cl.rx - 0.1;
    const gx = cl.x * w, gy = cl.y * h, gr = cl.rx * w;
    const grad = ctx.createRadialGradient(gx, gy, gr * 0.1, gx, gy, gr);
    grad.addColorStop(0, 'rgba(15, 23, 42, 0.08)');
    grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(gx, gy, gr, cl.ry * h, 0, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();

  // 7. Occasional Harbor Seagulls
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = 1.1;
  cityLife.birds.forEach(b => {
    b.x += b.vx;
    if (b.x > 1.05) { b.x = -0.05; b.y = 0.11 + Math.random() * 0.14; }
    const bx = b.x * w;
    const by = (b.y + Math.sin(t * 1.4 + b.phase) * 0.008) * h;
    const flap = Math.sin(t * 6.5 + b.phase) * 2.2;
    ctx.beginPath();
    ctx.moveTo(bx - 3.5, by + flap);
    ctx.quadraticCurveTo(bx - 1.5, by - 1.8, bx, by);
    ctx.quadraticCurveTo(bx + 1.5, by - 1.8, bx + 3.5, by + flap);
    ctx.stroke();
  });
  ctx.restore();
}

export function mainAnimLoop() {
  animTick++;
  cityAudio.tick();
  if (ui.activeScreen === 'policies') drawPalasLife();
  if (ui.activeScreen === 'parliament') renderParliament3DFrame();
  if (ui.activeScreen === 'map') drawRegionMap();
  requestAnimationFrame(mainAnimLoop);
}

export function initEvents() {
  // Palas Interactive Landmarks

  const enterParliamentFromCity = () => {
    sfxClick();
    transitionToScreen('parliament', 'zoom-in', '50% 53%');
  };
  const leaveCityToMap = () => {
    sfxClick();
    transitionToScreen('map', 'zoom-out', '64% 24%');
  };

  const hsParl = document.getElementById('hotspot-parliament');
  if (hsParl) hsParl.addEventListener('click', enterParliamentFromCity);
  const openPalaceClick = () => { sfxClick(); enterPalaceScreen('23% 58%'); };
  document.getElementById('btn-open-character')?.addEventListener('click', () => {
    sfxClick();
    if (ui.activeScreen === 'palace') {
      transitionToScreen('policies', 'zoom-out', '23% 58%', { cityView: true });
    } else {
      enterPalaceScreen('23% 58%');
    }
  });
  document.getElementById('hotspot-palace')?.addEventListener('click', openPalaceClick);
  document.getElementById('btn-city-open-palace')?.addEventListener('click', openPalaceClick);
  document.getElementById('hotspot-harbor-trade')?.addEventListener('click', () => { sfxClick(); openCityLandmark('harbor'); });
  document.getElementById('hotspot-republic-square')?.addEventListener('click', () => { sfxClick(); openCityLandmark('square'); });
  document.getElementById('hotspot-press-house')?.addEventListener('click', () => { sfxClick(); openCityLandmark('press'); });

  // Interactive Physical Objects Inside the 1974 Presidential Residence
  document.getElementById('room-obj-diary')?.addEventListener('click', () => {
    sfxClick();
    closePalaceObject();
    transitionToScreen('policy-desk', 'zoom-in', '20% 73%');
  });
  document.getElementById('room-obj-memoir')?.addEventListener('click', () => { sfxClick(); openPalaceObject('diary'); });
document.getElementById('room-obj-dossiers')?.addEventListener('click', () => { sfxClick(); openStoryDossiersModal(); });
document.getElementById('btn-close-story-dossiers')?.addEventListener('click', () => { sfxClick(); document.getElementById('modal-story-dossiers')?.classList.add('hidden'); });
document.getElementById('modal-story-dossiers')?.addEventListener('click', (e) => { if (e.target && e.target.id === 'modal-story-dossiers') e.target.classList.add('hidden'); });
  document.getElementById('room-obj-family')?.addEventListener('click', () => { sfxClick(); openPalaceObject('family'); });
  document.getElementById('btn-exit-policy-desk')?.addEventListener('click', () => {
    sfxClick();
    closeCenterModal();
    transitionToScreen('palace', 'zoom-out', '20% 73%');
  });
  document.getElementById('room-obj-chair')?.addEventListener('click', () => { sfxClick(); openPalaceObject('chair'); });
  document.getElementById('room-obj-radio')?.addEventListener('click', () => { sfxClick(); openPalaceObject('radio'); });
  document.getElementById('room-obj-balcony')?.addEventListener('click', () => {
    sfxClick();
    transitionToScreen('policies', 'zoom-out', '44% 36%', { cityView: true });
  });
  document.getElementById('palace-object-overlay')?.addEventListener('click', (e) => {
    if (e.target.id === 'palace-object-overlay') closePalaceObject();
  });

  // Köşk Kapısı -> Swing Open + Zoom Out Back to Palas
  const btnPalaceDoor = document.getElementById('btn-palace-exit-door');
  if (btnPalaceDoor) {
    btnPalaceDoor.addEventListener('click', () => {
      if (isScreenTransitioning) return;
      sfxClick();
      closePalaceObject();
      btnPalaceDoor.classList.add('door-opening');
      setTimeout(() => {
        transitionToScreen('policies', 'zoom-out', '23% 58%', { cityView: true });
        setTimeout(() => btnPalaceDoor.classList.remove('door-opening'), 460);
      }, 240);
    });
  }


  const btnCityParl = document.getElementById('btn-city-enter-parl');
  if (btnCityParl) btnCityParl.addEventListener('click', enterParliamentFromCity);

  const hsLeave = document.getElementById('hotspot-leave-city');
  if (hsLeave) hsLeave.addEventListener('click', leaveCityToMap);
  const btnCityLeave = document.getElementById('btn-city-leave-map');
  if (btnCityLeave) btnCityLeave.addEventListener('click', leaveCityToMap);

  // Parliament Architectural Exit Door -> Swing Open + Zoom Out into Palas
  const btnParlDoor = document.getElementById('btn-parl-exit-door');
  if (btnParlDoor) {
    btnParlDoor.addEventListener('click', () => {
      if (isScreenTransitioning) return;
      sfxClick();
      btnParlDoor.classList.add('door-opening');
      setTimeout(() => {
        transitionToScreen('policies', 'zoom-out', '50% 53%', { cityView: true });
        setTimeout(() => btnParlDoor.classList.remove('door-opening'), 460);
      }, 240);
    });
  }

  // Regional Map -> Dive Down into Palas
  const btnMapEnterCity = document.getElementById('btn-map-enter-city');
  if (btnMapEnterCity) {
    btnMapEnterCity.addEventListener('click', () => {
      sfxClick();
      transitionToScreen('policies', 'zoom-in', '50% 50%', { cityView: true });
    });
  }



  // Top Bar Live Popularity Pill -> Open Devletin Nabzı directly
  document.getElementById('stat-pop-btn')?.addEventListener('click', () => {
    sfxClick();
    ui.ledgerRightMode = 'overview';
    if (ui.activeScreen !== 'policy-desk') transitionToScreen('policy-desk');
    else renderPolicyLedger();
  });

  // Top Bar 1-Tap Quick-Nav Strip (Şehir • Köşk • Defter • Meclis • Harita)
  document.querySelectorAll('#header-quick-nav [data-nav-screen]').forEach(btn => {
    btn.addEventListener('click', () => {
      sfxClick();
      const target = btn.dataset.navScreen;
      if (target && target !== ui.activeScreen) transitionToScreen(target);
    });
  });

  // Pinch-out or scroll-out on panoramic Palas (#screen-policies) -> Regional Map
  let polZoomTransitionCooldownUntil = 0;
  const cityScreenEl = document.getElementById('screen-policies');
  if (cityScreenEl) {
    const cityPtrs = new Map();
    let cityPinchStart = 0;
    cityScreenEl.addEventListener('pointerdown', e => {
      if (e.target.closest('button')) return;
      cityPtrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (cityPtrs.size >= 2) {
        const pts = [...cityPtrs.values()];
        cityPinchStart = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      }
    });
    cityScreenEl.addEventListener('pointermove', e => {
      if (!cityPtrs.has(e.pointerId)) return;
      cityPtrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (cityPtrs.size >= 2 && cityPinchStart > 0) {
        const pts = [...cityPtrs.values()];
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
        if (dist - cityPinchStart < -55 && performance.now() >= polZoomTransitionCooldownUntil) {
          polZoomTransitionCooldownUntil = performance.now() + 700;
          cityPinchStart = dist;
          sfxClick();
          transitionToScreen('map', 'zoom-out', '64% 24%');
        }
      }
    });
    const endCityPtr = e => { cityPtrs.delete(e.pointerId); if (cityPtrs.size < 2) cityPinchStart = 0; };
    window.addEventListener('pointerup', endCityPtr);
    window.addEventListener('pointercancel', endCityPtr);
    cityScreenEl.addEventListener('wheel', e => {
      if (e.deltaY > 22 && performance.now() >= polZoomTransitionCooldownUntil) {
        polZoomTransitionCooldownUntil = performance.now() + 700;
        sfxClick();
        transitionToScreen('map', 'zoom-out', '64% 24%');
      }
    }, { passive: true });
  }

  // 1974 Double-Page Ledger Search, Filter & Resize Alignment
  const ledgerSearchInput = document.getElementById('ledger-search-input');
  if (ledgerSearchInput) {
    ledgerSearchInput.addEventListener('input', () => {
      ui.ledgerSearch = ledgerSearchInput.value;
      const leftList = document.getElementById('ledger-left-list');
      if (leftList && ui.ledgerTab === 'archive') renderLedgerArchiveLeft(leftList);
    });
  }
  document.querySelectorAll('.ledger-filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      sfxClick();
      ui.ledgerFilter = btn.dataset.ledgerFilter || 'all';
      renderPolicyLedger();
    });
  });
  window.addEventListener('resize', () => {
    if (ui.activeScreen === 'policy-desk') { _lastPaperRectKey = ''; syncLedgerPaperWrap(); }
  });

  document.getElementById('center-modal-backdrop').addEventListener('click', e => {
    if (e.target.id === 'center-modal-backdrop') closeCenterModal();
  });
  window.addEventListener('keydown', e => { if (e.key === 'Escape' && ui.modalMode) closeCenterModal(); });

  // Parliament Sub-tabs
  document.querySelectorAll('.parl-sub-btn').forEach(b => {
    b.addEventListener('click', () => { sfxClick(); ui.parlTab = b.dataset.parlTab; renderParliamentUI(); });
  });

  // Top-Left Header Country Flag Click -> Return to Paladya (or open Paladya info on map)
  document.getElementById('btn-header-country').addEventListener('click', () => {
    sfxClick();
    if (ui.activeScreen === 'map') {
      if (ui.selectedNationId !== 'player') {
        ui.selectedNationId = 'player';
        ui.mapPanelView = 'country';
        ui.mapDrawerOpen = false;
      } else {
        ui.mapDrawerOpen = !ui.mapDrawerOpen;
        ui.mapPanelView = 'country';
      }
      renderMapRightPanel();
    }
  });

  // Map Silky-Smooth Pan + Two-Finger Pinch-to-Zoom + Exact 3-Click Province/Country Rule
  const mapCanvas = document.getElementById('region-map-canvas');
  const mapPointers = new Map();
  let mapPinchDist = 0, mapPinchMid = null;
  mapCanvas.addEventListener('pointerdown', e => {
    mapPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { mapCanvas.setPointerCapture(e.pointerId); } catch (_) {}
    if (mapPointers.size === 1) {
      mapCam.dragging = true; mapCam.moved = false; mapCam.pointerId = e.pointerId;
      mapCam.lastX = e.clientX; mapCam.lastY = e.clientY;
    } else if (mapPointers.size === 2) {
      mapCam.moved = true;
      const pts = [...mapPointers.values()];
      mapPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      mapPinchMid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
    }
  });
  mapCanvas.addEventListener('pointermove', e => {
    if (!mapPointers.has(e.pointerId)) return;
    mapPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (mapPointers.size === 2) {
      const pts = [...mapPointers.values()];
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      if (mapPinchDist > 0) mapCam.tzoom = clamp(mapCam.tzoom * (dist / mapPinchDist), 0.72, 2.8);
      if (mapPinchMid) { mapCam.tx += (mid.x - mapPinchMid.x); mapCam.ty += (mid.y - mapPinchMid.y); }
      mapPinchDist = dist; mapPinchMid = mid; mapCam.moved = true;
      return;
    }
    if (!mapCam.dragging || e.pointerId !== mapCam.pointerId) return;
    const dx = e.clientX - mapCam.lastX, dy = e.clientY - mapCam.lastY;
    if (Math.hypot(dx, dy) > 4) mapCam.moved = true;
    mapCam.tx += dx; mapCam.ty += dy;
    mapCam.lastX = e.clientX; mapCam.lastY = e.clientY;
  });
  const endMapDrag = e => {
    mapPointers.delete(e.pointerId);
    try { mapCanvas.releasePointerCapture(e.pointerId); } catch (_) {}
    if (mapPointers.size < 2) { mapPinchDist = 0; mapPinchMid = null; }
    if (mapPointers.size === 1) {
      const [remId, remPt] = [...mapPointers.entries()][0];
      mapCam.pointerId = remId; mapCam.lastX = remPt.x; mapCam.lastY = remPt.y; mapCam.dragging = true;
    } else {
      mapCam.dragging = false;
    }
  };
  mapCanvas.addEventListener('pointerup', endMapDrag);
  mapCanvas.addEventListener('pointercancel', endMapDrag);
  mapCanvas.addEventListener('wheel', e => {
    e.preventDefault();
    mapCam.tzoom = clamp(mapCam.tzoom * (e.deltaY < 0 ? 1.14 : 0.88), 0.72, 2.8);
  }, { passive: false });
  mapCanvas.addEventListener('click', e => {
    if (mapCam.moved) return;
    const rect = mapCanvas.getBoundingClientRect();
    const baseScale = Math.min((rect.width - 30) / 960, (rect.height - 30) / 600);
    const scale = baseScale * mapCam.zoom;
    const ox = (rect.width - 960 * scale) / 2 + mapCam.x;
    const oy = (rect.height - 600 * scale) / 2 + mapCam.y;
    const wx = (e.clientX - rect.left - ox) / scale;
    const wy = (e.clientY - rect.top - oy) / scale;
    const hit = PROVINCE_DEFS.find(p => pointInPoly(wx, wy, p.poly));
    if (!hit) return;

    sfxClick();
    const ctrl = state.world.provinces[hit.id].controller;
    if (!ui.mapDrawerOpen) {
      ui.mapDrawerOpen = true;
      ui.mapSubTab = 'diplomacy';
      ui.selectedNationId = ctrl;
      ui.selectedProvinceId = hit.id;
      ui.mapPanelView = 'country';
    } else if (ui.mapPanelView === 'province') {
      if (hit.id === ui.selectedProvinceId) {
        // 3rd click on same province -> return to Country Info
        ui.mapPanelView = 'country';
        ui.selectedNationId = ctrl;
      } else if (ctrl === ui.selectedNationId) {
        // Same country, different province -> jump directly to that province's detail
        ui.selectedProvinceId = hit.id;
        ui.mapPanelView = 'province';
      } else {
        // Different country -> Country Info of new country
        ui.selectedNationId = ctrl;
        ui.selectedProvinceId = hit.id;
        ui.mapPanelView = 'country';
      }
    } else {
      // Currently in Country Info mode
      if (hit.id === ui.selectedProvinceId && ctrl === ui.selectedNationId) {
        // 2nd click on same province -> Province Detail
        ui.mapPanelView = 'province';
      } else {
        ui.selectedNationId = ctrl;
        ui.selectedProvinceId = hit.id;
        ui.mapPanelView = 'country';
      }
    }
    renderMapRightPanel();
  });

  document.getElementById('btn-zoom-in').addEventListener('click', () => { mapCam.tzoom = clamp(mapCam.tzoom * 1.22, 0.72, 2.8); });
  document.getElementById('btn-zoom-out').addEventListener('click', () => { mapCam.tzoom = clamp(mapCam.tzoom * 0.82, 0.72, 2.8); });
  document.getElementById('btn-zoom-reset').addEventListener('click', () => { mapCam.tx = 0; mapCam.ty = 0; mapCam.tzoom = 1; });

  document.querySelectorAll('.map-mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      sfxClick(); ui.mapMode = btn.dataset.mapMode;
      document.querySelectorAll('.map-mode-btn').forEach(b => {
        const act = b.dataset.mapMode === ui.mapMode;
        b.className = `map-mode-btn px-2.5 py-1 rounded-lg font-bold cursor-pointer ${act ? 'bg-sky-600 text-white shadow-sm' : 'text-slate-700 hover:bg-slate-100'}`;
      });
      renderGeneralStaffBar();
    });
  });

  document.querySelectorAll('.stance-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      sfxClick();
      const st = btn.dataset.stance;
      state.world.militaryDirective.stance = st;
      state.world.militaryDirective.text = st === 'defend'
        ? 'Tüm sınırlarda teyakkuz ve savunma hattı'
        : (st === 'limited' ? 'Sınır cephelerinde sınırlı taarruz emri' : 'Tüm birliklerle topyekün taarruz doktrini');
      saveState(); renderGeneralStaffBar();
    });
  });

  document.getElementById('btn-mobilize').addEventListener('click', () => {
    if (state.meta.mobilizedThisTurn) { showToast('Bu ay zaten seferberlik ilan edildi; gelecek ay tekrar celp açabilirsin.', 'rose'); return; }
    if (state.macro.politicalCapital < 4) { showToast('Seferberlik için 4 SP gerekli.', 'rose'); return; }
    if (state.macro.treasury < 80) { showToast('Seferberlik için 80 M$ gerekli.', 'rose'); return; }
    const maxMp = getMaxManpower();
    if (state.macro.militaryPower + getPendingRecruitTotal() >= maxMp) { showToast(`İnsan gücü tavanına (${fmtNum(maxMp)}) ulaşıldı.`, 'rose'); return; }
    sfxVotePass();
    state.meta.mobilizedThisTurn = true;
    state.macro.politicalCapital -= 4;
    state.macro.treasury -= 80;
    state.macro.militaryPower += 2500;
    state.macro.mobilizedReserve = (state.macro.mobilizedReserve || 0) + 2500;
    state.world.pendingRecruits.push({ amount: 5000, monthsLeft: 2 });
    state.macro.stability = clamp(state.macro.stability - 4, 5, 100);
    syncProvinceGarrisonsForNation('player', state.macro.militaryPower);
    pushEvent(formatDate(state.meta.year, state.meta.month), 'Kısmi seferberlik ilan edildi (+2.500 hemen, +5.000 asker 2 ayda katılacak).');
    showToast('Seferberlik başladı: +2.500 hemen, +5.000 asker eğitim sonrası cepheye katılacak.', 'emerald');
    saveState(); renderAll();
  });

  document.getElementById('btn-close-negotiation').addEventListener('click', () => {
    document.getElementById('modal-negotiation').classList.add('hidden');
    ui.activeNegModal = null;
  });
  const minBtn = document.createElement('button');
  minBtn.type = 'button';
  minBtn.textContent = 'Küçült';
  minBtn.className = 'ml-auto mr-3 text-xs font-bold text-slate-800 border border-slate-300 rounded px-2 py-1 cursor-pointer';
  minBtn.addEventListener('click', parkTalk);
  document.getElementById('btn-close-negotiation').before(minBtn);
  // Dışarı dokunmak görüşmeyi silmez, beklemeye alır
  document.getElementById('modal-negotiation').addEventListener('click', e => {
    if (e.target === e.currentTarget) parkTalk();
  });

  document.querySelectorAll('.map-sub-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      sfxClick(); ui.mapSubTab = btn.dataset.mapSub;
      document.querySelectorAll('.map-sub-btn').forEach(b => {
        const act = b.dataset.mapSub === ui.mapSubTab;
        b.className = `map-sub-btn flex-1 py-1.5 text-xs font-bold rounded-lg cursor-pointer ${act ? 'bg-sky-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-200'}`;
      });
      renderMapRightPanel();
    });
  });

  document.getElementById('btn-toggle-map-drawer').addEventListener('click', () => { ui.mapDrawerOpen = false; renderMapRightPanel(); });
  document.getElementById('btn-show-map-drawer').addEventListener('click', () => { ui.mapDrawerOpen = true; renderMapRightPanel(); });
  document.getElementById('btn-open-general-chat').addEventListener('click', () => { sfxClick(); ui.chatOpen = true; ui.chatChannel = 'military'; renderChat(); });

  // Turn Advance
  document.getElementById('btn-next-turn').addEventListener('click', () => {
    advanceTurns(Number(document.getElementById('turn-step-select').value) || 1);
  });

  // Chat
  document.getElementById('btn-toggle-chat').addEventListener('click', () => { sfxClick(); ui.chatOpen = !ui.chatOpen; renderChat(); });
  document.getElementById('btn-close-chat').addEventListener('click', () => { ui.chatOpen = false; renderChat(); });
  document.querySelectorAll('.chat-ch-btn').forEach(btn => {
    btn.addEventListener('click', () => { sfxClick(); ui.chatChannel = btn.dataset.chatChannel; ui.advisorPickerOpen = false; renderChat(); });
  });
  document.getElementById('chat-form').addEventListener('submit', e => {
    e.preventDefault();
    const inp = document.getElementById('chat-input');
    const txt = inp.value.trim();
    if (!txt) return;
    inp.value = '';
    processChatMessage(txt);
  });

  // Modals & Utilities
  const closeReport = () => { document.getElementById('modal-report').classList.add('hidden'); openNextEvent(); };
  document.getElementById('btn-ai-bg-report').addEventListener('click', () => {
    if (!ui.latestBgReport) return;
    sfxClick();
    openReportModal(ui.latestBgReport.title, ui.latestBgReport.html);
    updateBgReportPill('hidden', '');
  });
  document.getElementById('btn-close-report').addEventListener('click', closeReport);
  document.getElementById('btn-ok-report').addEventListener('click', closeReport);

  document.getElementById('btn-history').addEventListener('click', () => {
    sfxClick();
    const era = getCurrentEraAct();
    const bio = state.meta.bio || { name: 'Kemal Soylu', traits: [], oath: 'Demirhan’ın İzinden' };
    const bioEl = document.getElementById('history-bio-card');
    if (bioEl) {
      bioEl.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span class="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-sky-100 text-sky-800">${era.num}: ${era.title}</span>
            <div class="text-sm font-extrabold text-slate-900 mt-1">Cumhurbaşkanı ${bio.name || 'Kemal Soylu'}</div>
          </div>
          <span class="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">Yemin Vaadi: ${bio.oath || 'Belirtilmedi'}</span>
        </div>
        <div class="text-[11px] text-slate-600">${era.desc}</div>
        ${(bio.traits && bio.traits.length) ? `<div class="flex flex-wrap gap-1 pt-1">${bio.traits.map(t => `<span class="text-[10px] font-semibold bg-white border border-slate-200 text-slate-700 px-2 py-0.5 rounded-full"><strong class="text-sky-700 font-mono-num">${t.year}</strong> ${t.label}</span>`).join('')}</div>` : ''}
      `;
    }
    document.getElementById('history-summaries').innerHTML = state.history.archivedSummaries.length
      ? state.history.archivedSummaries.map(s => `<div class="bg-amber-50 border border-amber-200 rounded-lg p-2.5 text-slate-700">${s.summary}</div>`).join('')
      : '<div class="text-slate-500 italic">İlk yıllık özet 1975 Ocak ayında oluşturulacak.</div>';
    document.getElementById('history-recent').innerHTML = state.history.recentEvents.map(e => `<div class="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-700"><strong class="text-sky-600 font-mono-num">${e.date}:</strong> ${e.text}</div>`).join('');
    document.getElementById('modal-history').classList.remove('hidden');
  });
  document.getElementById('btn-close-history').addEventListener('click', () => document.getElementById('modal-history').classList.add('hidden'));

  document.getElementById('btn-sound').addEventListener('click', () => {
    soundEnabled = !soundEnabled;
    if (soundEnabled) cityAudio.ensureContext();
    cityAudio.syncVolume();
    document.getElementById('icon-sound').setAttribute('data-lucide', soundEnabled ? 'volume-2' : 'volume-x');
    if (window.lucide) window.lucide.createIcons();
  });

  // Settings Audio Volume Sliders (Palas City Ambience & UI SFX)
  const rangeAmb = document.getElementById('range-ambient-vol');
  const lblAmb = document.getElementById('lbl-ambient-vol');
  const rangeSfx = document.getElementById('range-sfx-vol');
  const lblSfx = document.getElementById('lbl-sfx-vol');
  const syncAudioSlidersUI = () => {
    if (rangeAmb) rangeAmb.value = String(Math.round(ambientVolume * 100));
    if (lblAmb) lblAmb.textContent = `%${Math.round(ambientVolume * 100)}`;
    if (rangeSfx) rangeSfx.value = String(Math.round(sfxVolume * 100));
    if (lblSfx) lblSfx.textContent = `%${Math.round(sfxVolume * 100)}`;
  };
  syncAudioSlidersUI();
  if (rangeAmb) {
    rangeAmb.addEventListener('input', () => {
      ambientVolume = clamp(Number(rangeAmb.value) / 100, 0, 1);
      if (lblAmb) lblAmb.textContent = `%${Math.round(ambientVolume * 100)}`;
      if (ambientVolume > 0 && soundEnabled) cityAudio.ensureContext();
      cityAudio.syncVolume();
      saveAudioPrefs();
    });
  }
  if (rangeSfx) {
    rangeSfx.addEventListener('input', () => {
      sfxVolume = clamp(Number(rangeSfx.value) / 100, 0, 1);
      if (lblSfx) lblSfx.textContent = `%${Math.round(sfxVolume * 100)}`;
      saveAudioPrefs();
    });
    rangeSfx.addEventListener('change', () => sfxClick());
  }
  const btnTestAudio = document.getElementById('btn-test-city-audio');
  if (btnTestAudio) {
    btnTestAudio.addEventListener('click', () => {
      if (!soundEnabled) {
        soundEnabled = true;
        document.getElementById('icon-sound').setAttribute('data-lucide', 'volume-2');
        if (window.lucide) window.lucide.createIcons();
      }
      if (ambientVolume < 0.15) {
        ambientVolume = 0.65;
        syncAudioSlidersUI();
        saveAudioPrefs();
      }
      cityAudio.playPreview();
    });
  }

  function saveFirebasePrefs() {
    try {
      localStorage.setItem(FB_PREFS_STORAGE, JSON.stringify({
        enabled: ui.useFirebaseAI,
        chatModel: ui.chatModel,
        simModel: ui.simModel,
        debugToken: ui.appCheckDebugToken
      }));
    } catch (_) {}
  }

  document.getElementById('btn-open-finance').addEventListener('click', () => {
    sfxClick();
    renderFinanceModal();
    document.getElementById('modal-finance').classList.remove('hidden');
  });
  document.getElementById('btn-go-restart')?.addEventListener('click', () => {
    sfxClick();
    try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
    setState(createInitialState());
    document.getElementById('modal-gameover').classList.add('hidden');
    document.getElementById('modal-report')?.classList.add('hidden');
    showToast('Yeni 1974 dönemi başlatıldı.', 'sky');
    saveState(); renderAll();
  });
  document.getElementById('btn-era-continue')?.addEventListener('click', () => {
    sfxClick();
    document.getElementById('modal-era-complete').classList.add('hidden');
    showToast('2000 sonrası Sonsuz Mod aktif — yönetime devam edebilirsin!', 'sky');
  });
  document.getElementById('btn-era-restart')?.addEventListener('click', () => {
    sfxClick();
    try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
    setState(createInitialState());
    document.getElementById('modal-era-complete').classList.add('hidden');
    document.getElementById('modal-report')?.classList.add('hidden');
    showToast('Yeni 1974 dönemi başlatıldı.', 'sky');
    saveState(); renderAll();
  });

  document.getElementById('btn-go-bailout')?.addEventListener('click', () => {
    sfxAlert();
    state.meta.gameOver = null;
    state.meta.defaultMonths = 0;
    state.meta.collapseMonths = 0;
    if (state.macro.treasury < -200) state.macro.treasury = -150;
    if (state.macro.stability < 32) state.macro.stability = 32;
    if (state.macro.legitimacy < 30) state.macro.legitimacy = 30;
    state.macro.prestige = clamp(state.macro.prestige - 20, 5, 100);
    pushEvent(formatDate(state.meta.year, state.meta.month), 'Acil IMF kurtarma ve olağanüstü hal paketiyle yönetim geçici olarak ayakta tutuldu (-20 İtibar).');
    document.getElementById('modal-gameover').classList.add('hidden');
    showToast('Acil kurtarma paketi uygulandı (-20 İtibar).', 'amber');
    saveState(); renderAll();
  });

  document.getElementById('btn-close-finance').addEventListener('click', () => {
    document.getElementById('modal-finance').classList.add('hidden');
  });
  document.getElementById('modal-finance').addEventListener('click', e => {
    if (e.target === e.currentTarget) e.currentTarget.classList.add('hidden');
  });

  document.getElementById('btn-settings').addEventListener('click', () => {
    sfxClick();
    document.getElementById('chk-use-firebase').checked = ui.useFirebaseAI;
    document.getElementById('select-chat-model').value = ui.chatModel;
    document.getElementById('select-sim-model').value = ui.simModel;
    document.getElementById('input-appcheck-debug').value = ui.appCheckDebugToken;
    const box = document.getElementById('firebase-status-box');
    if (box) {
      box.textContent = ui.firebaseLastStatus;
      box.className = 'text-[11px] bg-white/80 border border-amber-200/80 rounded-lg px-2.5 py-1.5 text-slate-600';
    }
    document.getElementById('input-gemini-key').value = ui.geminiApiKey;
    document.getElementById('modal-settings').classList.remove('hidden');
  });
  document.getElementById('btn-close-settings').addEventListener('click', () => document.getElementById('modal-settings').classList.add('hidden'));
  document.getElementById('btn-save-firebase').addEventListener('click', () => {
    ui.useFirebaseAI = document.getElementById('chk-use-firebase').checked;
    ui.chatModel = document.getElementById('select-chat-model').value;
    ui.simModel = document.getElementById('select-sim-model').value;
    ui.appCheckDebugToken = document.getElementById('input-appcheck-debug').value.trim() || DEFAULT_APPCHECK_DEBUG_TOKEN;
    fbRuntime.cachedToken = null;
    fbRuntime.cachedExp = 0;
    fbRuntime.tokenForDebug = '';
    fbRuntime.modelCache.clear();
    aiRateGuard.cooldowns.clear();
    saveFirebasePrefs();
    showToast(ui.useFirebaseAI ? 'Bağlantı ayarları kaydedildi.' : 'Bağlantı kapatıldı.', 'emerald');
    renderChat();
  });
  document.getElementById('btn-test-firebase').addEventListener('click', () => {
    ui.useFirebaseAI = document.getElementById('chk-use-firebase').checked;
    ui.chatModel = document.getElementById('select-chat-model').value;
    ui.simModel = document.getElementById('select-sim-model').value;
    ui.appCheckDebugToken = document.getElementById('input-appcheck-debug').value.trim() || DEFAULT_APPCHECK_DEBUG_TOKEN;
    fbRuntime.cachedToken = null;
    fbRuntime.cachedExp = 0;
    fbRuntime.tokenForDebug = '';
    fbRuntime.modelCache.clear();
    aiRateGuard.cooldowns.clear();
    saveFirebasePrefs();
    renderChat();
    testFirebaseConnection();
  });
  document.getElementById('btn-save-gemini').addEventListener('click', () => {
    const k = document.getElementById('input-gemini-key').value.trim();
    ui.geminiApiKey = k;
    try { localStorage.setItem(API_KEY_STORAGE, k); } catch (_) {}
    showToast(k ? 'Gemini API anahtarı kaydedildi!' : 'API anahtarı temizlendi (Firebase AI aktif).', 'emerald');
    renderChat();
  });
  document.getElementById('btn-export-json').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `paladya_1974_tur_${state.meta.turn}.json`; a.click();
    URL.revokeObjectURL(url);
  });
  document.getElementById('input-import-json').addEventListener('change', e => {
    const f = e.target.files?.[0]; if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        const p = JSON.parse(r.result);
        if (p && p.meta && p.macro && p.policies) { setState(sanitizeLoadedState(p)); saveState(); renderAll(); rebuildParliament3DSeats(); document.getElementById('modal-settings').classList.add('hidden'); if (typeof window._closeMainMenu === 'function') window._closeMainMenu(); showToast('Kayıt yüklendi!', 'emerald'); }
      } catch (_) { showToast('Geçersiz JSON.', 'rose'); }
    };
    r.readAsText(f);
  });
  document.getElementById('btn-skip-prologue')?.addEventListener('click', () => {
    sfxClick();
    finishPrologue(true);
  });
  function hasSavedCampaign() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      return !!(parsed && parsed.meta && (parsed.meta.prologueDone || parsed.meta.turn > 1));
    } catch (_) { return false; }
  }

  function openMainMenu() {
    document.getElementById('onboarding-widget')?.classList.add('hidden');
    const ov = document.getElementById('main-menu-overlay');
    if (!ov) return;
    // Main menu uses its own dedicated 1974 War Room cover image
    const hasSave = hasSavedCampaign();
    const contBtn = document.getElementById('btn-mm-continue');
    const saveCard = document.getElementById('mm-save-card');
    const confBox = document.getElementById('mm-new-confirm');
    if (confBox) confBox.classList.add('hidden');
    if (hasSave) {
      if (contBtn) contBtn.classList.remove('hidden');
      if (saveCard) saveCard.classList.remove('hidden');
      const presEl = document.getElementById('mm-save-pres');
      const turnEl = document.getElementById('mm-save-turn');
      const metaEl = document.getElementById('mm-save-meta');
      if (presEl) presEl.textContent = `Cumhurbaşkanı ${state.meta.bio?.name || 'Kemal Soylu'}`;
      if (turnEl) turnEl.textContent = `Tur ${state.meta.turn}`;
      if (metaEl) metaEl.textContent = `${formatDate(state.meta.year, state.meta.month)} • Halk Desteği %${getOverallApproval()} • Hazine ${fmtNum(state.macro.treasury)} M$`;
    } else {
      if (contBtn) contBtn.classList.add('hidden');
      if (saveCard) saveCard.classList.add('hidden');
    }
    ov.classList.remove('hidden');
    if (window.lucide) lucide.createIcons();
  }

  function closeMainMenu() {
    const ov = document.getElementById('main-menu-overlay');
    if (ov) ov.classList.add('hidden');
    renderOnboardingBriefing();
  }

  document.getElementById('btn-mm-continue')?.addEventListener('click', () => {
    sfxClick();
    closeMainMenu();
    renderAll();
    if (!state.meta.prologueDone) openPrologueModal();
  });

  document.getElementById('btn-mm-new')?.addEventListener('click', () => {
    sfxClick();
    if (hasSavedCampaign()) {
      document.getElementById('mm-new-confirm')?.classList.remove('hidden');
    } else {
      setState(createInitialState());
      saveState();
      rebuildParliament3DSeats();
      closeMainMenu();
      renderAll();
      openIntroCinematic();
    }
  });

  document.getElementById('btn-mm-new-cancel')?.addEventListener('click', () => {
    sfxClick();
    document.getElementById('mm-new-confirm')?.classList.add('hidden');
  });

  document.getElementById('btn-mm-new-confirm')?.addEventListener('click', () => {
    sfxClick();
    setState(createInitialState());
    saveState();
    rebuildParliament3DSeats();
    closeMainMenu();
    renderAll();
    openIntroCinematic();
  });

  document.getElementById('btn-mm-import')?.addEventListener('click', () => {
    sfxClick();
    document.getElementById('input-import-json')?.click();
  });

  document.getElementById('btn-mm-settings')?.addEventListener('click', () => {
    document.getElementById('btn-settings')?.click();
  });

  document.getElementById('btn-return-main-menu')?.addEventListener('click', () => {
    sfxClick();
    saveState();
    document.getElementById('modal-settings').classList.add('hidden');
    openMainMenu();
  });

  document.getElementById('btn-reset-game').addEventListener('click', () => {
    setState(createInitialState()); saveState(); rebuildParliament3DSeats();
    document.getElementById('modal-settings').classList.add('hidden');
    closeMainMenu();
    renderAll();
    openIntroCinematic();
  });

  // --- PROACTIVE LIVE AI DIPLOMATIC TELEGRAMS ---
  function updateDiplomaticTelegramPill() {
    const btn = document.getElementById('btn-diplomatic-telegram');
    const lbl = document.getElementById('diplomatic-telegram-label');
    if (!btn || !lbl) return;
    const t = state.world?.unreadTelegram;
    if (!t || !t.nationId) {
      btn.classList.add('hidden');
      return;
    }
    lbl.textContent = `Telgraf: ${t.nationName || t.nationId} — ${t.subject || 'Diplomatik Mesaj'}`;
    btn.classList.remove('hidden');
  }

  document.getElementById('btn-diplomatic-telegram')?.addEventListener('click', () => {
    sfxClick();
    const t = state.world?.unreadTelegram;
    if (!t || !t.nationId) return;
    state.world.unreadTelegram = null;
    updateDiplomaticTelegramPill();
    saveState();
    ui.activeTreatyNegotiation = null;
    ui.chatOpen = true;
    ui.chatChannel = 'diplomat';
    ui.chatTargetNation = t.nationId;
    renderChat();
  });

  async function maybeTriggerDiplomaticTelegram() {
    if (!state?.world?.nations) return;
    const turn = state.meta.turn || 1;
    const lastTurn = state.world.lastTelegramTurn || 0;
    if (turn < 2 || (turn - lastTurn) < 2) return;
    if (ui.turnPending) return;

    // Pick the most geopolitically relevant surviving neighbor
    const candidates = Object.keys(NATION_DEFS).filter(id => id !== 'player' && isNationAlive(id)).map(id => {
      const n = state.world.nations[id];
      const def = NATION_DEFS[id];
      let score = Math.abs(n.relation) * 0.4 + Math.random() * 14;
      let reason = 'bölgesel diplomatik temas';
      if (n.atWar) { score += 45; reason = 'devam eden savaş ve cephe gerilimi'; }
      else if (n.sanction) { score += 32; reason = 'ekonomik yaptırım ve ambargo'; }
      else if (n.relation <= -35) { score += 28; reason = 'yükselen sınır ve diplomatik gerilim'; }
      else if (n.pact || n.trade) { score += 20; reason = 'mevcut ticaret/pakt işbirliği'; }
      else if (n.relation >= 40) { score += 18; reason = 'yakınlaşma ve yeni işbirliği fırsatı'; }
      if (state.world.lastTelegramNation === id) score -= 28;
      return { id, n, def, score, reason };
    }).sort((a, b) => b.score - a.score);

    if (!candidates.length) return;
    const pick = candidates[0];
    state.world.lastTelegramTurn = turn;
    state.world.lastTelegramNation = pick.id;

    const worldCtx = buildCompactWorldContext();
    const presName = state.meta.presidentName || 'Cumhurbaşkanı';
    const presBio = state.meta.presidentBio ? `Başkan Biyografisi: ${state.meta.presidentBio}` : '';
    const pState = state.personal ? `Başkan Kişisel Durumu: Sağlık %${Math.round(state.personal.health)}, Stres %${Math.round(state.personal.stress)}, Aile %${Math.round(state.personal.family)}` : '';

    const prompt = [
      `Sen 1974 yılında ${pick.def.name} lideri ${pick.def.leader} (${pick.def.ideology}) olarak Paladya Cumhurbaşkanı ${presName}'a doğrudan kısa bir diplomatik telgraf gönderiyorsun.`,
      `Ülkenin karakteri: ${pick.def.trait || pick.def.desc || pick.def.ideology}.`,
      `Paladya ile mevcut durum: İlişki ${pick.n.relation}, Savaş: ${pick.n.atWar ? 'EVET' : 'Hayır'}, Ticaret: ${pick.n.trade ? 'EVET' : 'Hayır'}, Saldırmazlık/Pakt: ${pick.n.pact ? 'EVET' : 'Hayır'}, Yaptırım: ${pick.n.sanction ? 'EVET' : 'Hayır'}.`,
      `Telgraf sebebi: ${pick.reason}.`,
      presBio,
      pState,
      `Güncel Bölge Özeti:\n${worldCtx}`,
      `Sadece geçerli JSON döndür: {"subject":"en fazla 5 kelimelik 1974 telgraf başlığı","message":"2-3 cümlelik, doğrudan ${presName}'a hitap eden, gerçekçi ve tepki uyandıran diplomatik telgraf metni (Türkçe)"}`
    ].filter(Boolean).join('\n');

    const raw = await requestLiveAI({
      prompt,
      json: true,
      thinking: 'LOW',
      timeoutMs: 22000,
      maxOutputTokens: 320
    });
    if (!raw) return;
    const parsed = safeParseJson(raw);
    if (!parsed || !parsed.message) return;

    const subj = String(parsed.subject || 'Diplomatik Telgraf').slice(0, 64);
    const msgText = `[TELGRAF — ${subj}]\n${String(parsed.message).trim()}`;
    const hist = getChatHistory('diplomat');
    hist.push({
      sender: 'ai',
      speaker: `${pick.def.leader} (${pick.def.name})`,
      nationId: pick.id,
      isTelegram: true,
      subject: subj,
      text: msgText,
      turn
    });
    if (hist.length > 40) hist.splice(0, hist.length - 40);

    state.world.unreadTelegram = {
      nationId: pick.id,
      leader: pick.def.leader,
      nationName: pick.def.name,
      subject: subj
    };
    saveState();
    updateDiplomaticTelegramPill();
    showToast(`${pick.def.name} liderinden diplomatik telgraf geldi!`, 'amber');
  }

  // --- FIREBASE CLOUD SAVE SLOTS (4 SLOTS VIA FIRESTORE REST API + SYNC PROTECTION) ---
  const DEFAULT_CLOUD_PROFILE = 'valerya-hasan-1974';
  const CLOUD_PROFILE_KEY = 'valerya_1974_cloud_profile';
  const CLOUD_SLOT_IDS = ['slot_1', 'slot_2', 'slot_3', 'slot_4'];
  let cloudSlotsCache = {};
  let cloudSlotsLoaded = false;
  let cloudDeleteConfirmSlot = null;
  let cloudOverwriteConfirm = null; // { slotId, warning, remoteUpdatedAt }

  function sanitizeCloudProfileId(raw) {
    return String(raw || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
  }

  function getCloudProfileId() {
    const inp = document.getElementById('input-cloud-profile');
    if (inp && inp.value.trim()) return sanitizeCloudProfileId(inp.value);
    try {
      const stored = sanitizeCloudProfileId(localStorage.getItem(CLOUD_PROFILE_KEY) || '');
      if (stored.length >= 6) return stored;
    } catch (_) {}
    return DEFAULT_CLOUD_PROFILE;
  }

  function isLocalStateFreshUnstarted() {
    return !state?.meta?.prologueDone && (state?.meta?.turn || 1) <= 1;
  }

  function setCloudStatus(msg, tone) {
    const el = document.getElementById('cloud-status-bar');
    if (!el) return;
    el.className = 'text-[11px] font-medium ' + (
      tone === 'rose' ? 'text-rose-700' :
      tone === 'emerald' ? 'text-emerald-800' :
      tone === 'amber' ? 'text-amber-800' : 'text-slate-600'
    );
    el.textContent = msg;
  }

  function firestoreSlotUrl(profileId, slotId) {
    const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_CONFIG.projectId)}/databases/(default)/documents/valerya_saves/${encodeURIComponent(profileId)}/slots`;
    return `${base}${slotId ? '/' + encodeURIComponent(slotId) : ''}?key=${encodeURIComponent(FIREBASE_CONFIG.apiKey)}`;
  }

  async function buildFirestoreHeaders() {
    const headers = { 'Content-Type': 'application/json' };
    try {
      const tok = await fetchAppCheckRestToken(ui.appCheckDebugToken);
      if (tok) headers['X-Firebase-AppCheck'] = tok;
    } catch (_) {}
    return headers;
  }

  function parseFirestoreSlotDoc(doc) {
    if (!doc || !doc.fields) return null;
    const f = doc.fields;
    const str = k => f[k]?.stringValue || '';
    const num = k => Number(f[k]?.integerValue ?? f[k]?.doubleValue ?? 0);
    return {
      slotName: str('slotName'),
      updatedAt: str('updatedAt'),
      dateLabel: str('dateLabel'),
      presidentName: str('presidentName'),
      turn: num('turn'),
      approval: num('approval'),
      treasury: num('treasury'),
      payload: str('payload')
    };
  }

  async function fetchSingleRemoteSlot(profileId, slotId) {
    const headers = await buildFirestoreHeaders();
    const res = await fetch(firestoreSlotUrl(profileId, slotId), { method: 'GET', headers });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const doc = await res.json();
    return parseFirestoreSlotDoc(doc);
  }

  function renderCloudSlotsList() {
    const box = document.getElementById('cloud-slots-list');
    if (!box) return;
    const pid = getCloudProfileId();
    const localFresh = isLocalStateFreshUnstarted();
    const localTurn = Math.round(state?.meta?.turn || 1);
    box.innerHTML = CLOUD_SLOT_IDS.map((sid, idx) => {
      const slot = cloudSlotsCache[sid];
      const label = `Slot ${idx + 1}`;
      const isConfirmDel = cloudDeleteConfirmSlot === sid;
      const ovConf = cloudOverwriteConfirm && cloudOverwriteConfirm.slotId === sid ? cloudOverwriteConfirm : null;
      if (!slot) {
        return `<div class="rounded-xl border border-slate-200 bg-slate-50/90 p-3 space-y-2">
          <div class="flex items-center justify-between gap-2">
            <div>
              <div class="font-bold text-slate-700">${label} <span class="text-[10px] font-normal text-slate-400">• Boş</span></div>
              <div class="text-[11px] text-slate-400">${cloudSlotsLoaded ? 'Bu slotta kayıtlı oyun yok.' : 'Önce bulut kontrol ediliyor...'}</div>
            </div>
            <button type="button" data-cloud-save="${sid}" ${(!cloudSlotsLoaded || localFresh) ? 'disabled' : ''} class="bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-bold px-3 py-1.5 rounded-lg cursor-pointer transition ${pid.length < 6 ? 'opacity-50' : ''}" title="${localFresh ? 'Önce bir oyun başlat veya buluttan yükle' : ''}">Buraya Kaydet</button>
          </div>
          ${localFresh && cloudSlotsLoaded ? `<div class="text-[10px] text-slate-500">Yeni başlangıç durumu boş slota yazılmaz; önce oyuna başla veya dolu bir slottan yükle.</div>` : ''}
        </div>`;
      }
      const dtStr = slot.updatedAt ? new Date(slot.updatedAt).toLocaleString('tr-TR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
      const isBehind = localFresh || localTurn < (slot.turn || 1);
      return `<div class="rounded-xl border border-emerald-200 bg-white p-3 space-y-2 shadow-sm">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <span class="font-extrabold text-slate-800">${label}</span>
              <span class="text-[10px] font-mono-num bg-emerald-50 border border-emerald-200 text-emerald-800 px-1.5 py-0.5 rounded font-bold">${escapeHtml(slot.dateLabel || ('Tur ' + slot.turn))}</span>
              ${dtStr ? `<span class="text-[10px] text-slate-400">${escapeHtml(dtStr)}</span>` : ''}
            </div>
            <div class="font-bold text-slate-900 text-xs mt-0.5 truncate">${escapeHtml(slot.presidentName || 'Cumhurbaşkanı')}</div>
            <div class="text-[11px] text-slate-600 font-mono-num">Tur ${slot.turn || 1} • Destek %${Math.round(slot.approval || 0)} • Hazine ${fmtNum(Math.round(slot.treasury || 0))}M ₺</div>
          </div>
        </div>
        ${ovConf ? `
          <div class="rounded-lg bg-amber-50 border border-amber-300 p-2.5 space-y-2">
            <div class="text-[11px] font-bold text-amber-900 leading-snug">${escapeHtml(ovConf.warning)}</div>
            <div class="flex items-center justify-end gap-1.5">
              <button type="button" data-cloud-ov-cancel="${sid}" class="bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-bold px-2.5 py-1 rounded-lg cursor-pointer">Vazgeç</button>
              <button type="button" data-cloud-ov-confirm="${sid}" class="bg-amber-600 hover:bg-amber-700 text-white font-extrabold px-2.5 py-1 rounded-lg cursor-pointer">Evet, Üzerine Yaz</button>
            </div>
          </div>
        ` : `
          <div class="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
            <button type="button" data-cloud-load="${sid}" class="bg-sky-600 hover:bg-sky-700 text-white font-bold px-3 py-1 rounded-lg cursor-pointer transition">Yükle</button>
            <button type="button" data-cloud-save="${sid}" ${localFresh ? 'disabled' : ''} class="${isBehind ? 'bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-900' : 'bg-emerald-50 hover:bg-emerald-100 border-emerald-300 text-emerald-800'} disabled:opacity-45 disabled:cursor-not-allowed border font-bold px-2.5 py-1 rounded-lg cursor-pointer transition">Üzerine Yaz</button>
            ${isConfirmDel ? `
              <button type="button" data-cloud-del-confirm="${sid}" class="bg-rose-600 hover:bg-rose-700 text-white font-bold px-2.5 py-1 rounded-lg cursor-pointer ml-auto">Evet, Sil</button>
              <button type="button" data-cloud-del-cancel="${sid}" class="bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold px-2 py-1 rounded-lg cursor-pointer">Vazgeç</button>
            ` : `
              <button type="button" data-cloud-del="${sid}" class="bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 font-semibold px-2.5 py-1 rounded-lg cursor-pointer ml-auto">Sil</button>
            `}
          </div>
        `}
      </div>`;
    }).join('');
  }

  async function refreshCloudSlots() {
    const pid = getCloudProfileId();
    if (pid.length < 6) {
      setCloudStatus('Lütfen en az 6 karakterli bir Kişisel Bulut Kodu gir (harf, rakam, - veya _).', 'amber');
      cloudSlotsCache = {};
      cloudSlotsLoaded = false;
      renderCloudSlotsList();
      return;
    }
    try { localStorage.setItem(CLOUD_PROFILE_KEY, pid); } catch (_) {}
    setCloudStatus('Bulut slotları okunuyor...', 'amber');
    try {
      const headers = await buildFirestoreHeaders();
      const res = await fetch(firestoreSlotUrl(pid, ''), { method: 'GET', headers });
      if (!res.ok) {
        const errTxt = await res.text().catch(() => '');
        throw new Error(`HTTP ${res.status} ${errTxt.slice(0, 120)}`);
      }
      const data = await res.json();
      const nextMap = {};
      (data.documents || []).forEach(doc => {
        const sid = String(doc.name || '').split('/').pop();
        if (CLOUD_SLOT_IDS.includes(sid)) {
          const parsed = parseFirestoreSlotDoc(doc);
          if (parsed) nextMap[sid] = parsed;
        }
      });
      cloudSlotsCache = nextMap;
      cloudSlotsLoaded = true;
      cloudDeleteConfirmSlot = null;
      cloudOverwriteConfirm = null;
      renderCloudSlotsList();
      const filled = Object.keys(nextMap).length;
      setCloudStatus(`Bağlandı (${pid}) • ${filled}/4 slot dolu.`, 'emerald');
    } catch (e) {
      cloudSlotsLoaded = false;
      setCloudStatus(`Buluta erişilemedi: ${e.message || e}`, 'rose');
    }
  }

  async function requestSaveToCloudSlot(slotId, forceConfirmed) {
    const pid = getCloudProfileId();
    if (pid.length < 6) {
      setCloudStatus('Kaydetmek için en az 6 karakterli bir Kişisel Bulut Kodu gir.', 'amber');
      return;
    }
    if (isLocalStateFreshUnstarted()) {
      setCloudStatus('Koruma: Henüz başlamamış (Tur 1) boş oyun buluta kaydedilemez. Önce oyuna başla veya buluttan yükle.', 'amber');
      return;
    }
    try { localStorage.setItem(CLOUD_PROFILE_KEY, pid); } catch (_) {}

    // Sync conflict guard: always check live cloud slot before writing!
    setCloudStatus(`${slotId.replace('slot_', 'Slot ')} senkronizasyon kontrolü yapılıyor...`, 'amber');
    let liveRemote = null;
    try {
      liveRemote = await fetchSingleRemoteSlot(pid, slotId);
    } catch (e) {
      setCloudStatus(`Senkronizasyon kontrolü başarısız: ${e.message || e}`, 'rose');
      return;
    }

    const localTurn = Math.round(state?.meta?.turn || 1);
    if (liveRemote) {
      cloudSlotsCache[slotId] = liveRemote;
      const confirmedSameVersion = forceConfirmed && cloudOverwriteConfirm && cloudOverwriteConfirm.slotId === slotId && cloudOverwriteConfirm.remoteUpdatedAt === liveRemote.updatedAt;
      if (!confirmedSameVersion) {
        const changedExternally = forceConfirmed && cloudOverwriteConfirm && cloudOverwriteConfirm.remoteUpdatedAt !== liveRemote.updatedAt;
        let warn = `Bu slotta kayıtlı bir oyun var (${liveRemote.dateLabel || ('Tur ' + liveRemote.turn)}, ${liveRemote.presidentName || 'Cumhurbaşkanı'}). Şu anki yerel oyunun (Tur ${localTurn}) bunun üzerine yazılsın mı?`;
        if (changedExternally) {
          warn = `Senkronizasyon Uyarısı! Başka bir cihaz bu slotu az önce güncelledi (${liveRemote.dateLabel || ('Tur ' + liveRemote.turn)}). Eski kaydı silmemek için önce Yükle veya eminsen tekrar onayla.`;
        } else if (localTurn < (liveRemote.turn || 1)) {
          warn = `Dikkat! Buluttaki kayıt (Tur ${liveRemote.turn} — ${liveRemote.dateLabel}) mevcut yerel oyunundan (Tur ${localTurn}) daha ileri! Üzerine yazarsan ileri kayıt kalıcı olarak silinir.`;
        }
        cloudOverwriteConfirm = { slotId, warning: warn, remoteUpdatedAt: liveRemote.updatedAt };
        cloudDeleteConfirmSlot = null;
        renderCloudSlotsList();
        setCloudStatus('Üzerine yazma koruması: Devam etmek için slottaki onayı kontrol et.', 'amber');
        return;
      }
    }

    setCloudStatus(`${slotId.replace('slot_', 'Slot ')} buluta kaydediliyor...`, 'amber');
    try {
      let payloadStr = JSON.stringify(state);
      if (payloadStr.length > 880000) {
        const trimmed = JSON.parse(payloadStr);
        if (trimmed.chats) {
          ['diplomat', 'lobby', 'military'].forEach(k => {
            if (Array.isArray(trimmed.chats[k])) trimmed.chats[k] = trimmed.chats[k].slice(-16);
          });
        }
        payloadStr = JSON.stringify(trimmed);
      }
      const curApp = typeof calcOverallApproval === 'function' ? Math.round(calcOverallApproval()) : 50;
      const body = {
        fields: {
          slotName: { stringValue: slotId.replace('slot_', 'Slot ') },
          updatedAt: { stringValue: new Date().toISOString() },
          dateLabel: { stringValue: formatDate(state.meta.year, state.meta.month) },
          presidentName: { stringValue: String(state.meta.presidentName || 'Cumhurbaşkanı') },
          turn: { integerValue: String(localTurn) },
          approval: { integerValue: String(curApp) },
          treasury: { integerValue: String(Math.round(state.macro.treasury || 0)) },
          payload: { stringValue: payloadStr }
        }
      };
      const headers = await buildFirestoreHeaders();
      const res = await fetch(firestoreSlotUrl(pid, slotId), {
        method: 'PATCH',
        headers,
        body: JSON.stringify(body)
      });
      if (!res.ok) {
        const errTxt = await res.text().catch(() => '');
        throw new Error(`HTTP ${res.status} ${errTxt.slice(0, 120)}`);
      }
      cloudOverwriteConfirm = null;
      showToast(`${slotId.replace('slot_', 'Slot ')} buluta kaydedildi!`, 'emerald');
      await refreshCloudSlots();
    } catch (e) {
      setCloudStatus(`Bulut kaydı başarısız: ${e.message || e}`, 'rose');
    }
  }

  async function loadFromCloudSlot(slotId) {
    const slot = cloudSlotsCache[slotId];
    if (!slot || !slot.payload) {
      setCloudStatus('Bu slotta yüklenecek veri bulunamadı.', 'rose');
      return;
    }
    try {
      const parsed = JSON.parse(slot.payload);
      if (!parsed || !parsed.meta || !parsed.macro || !parsed.policies) {
        throw new Error('Kayıt formatı bozuk.');
      }
      setState(sanitizeLoadedState(parsed));
      saveState();
      renderAll();
      rebuildParliament3DSeats();
      updateDiplomaticTelegramPill();
      document.getElementById('modal-cloud-saves')?.classList.add('hidden');
      document.getElementById('modal-settings')?.classList.add('hidden');
      closeMainMenu();
      showToast(`${slotId.replace('slot_', 'Slot ')} buluttan yüklendi!`, 'emerald');
    } catch (e) {
      setCloudStatus(`Kayıt yüklenemedi: ${e.message || e}`, 'rose');
    }
  }

  async function deleteCloudSlot(slotId) {
    const pid = getCloudProfileId();
    if (pid.length < 6) return;
    setCloudStatus(`${slotId.replace('slot_', 'Slot ')} siliniyor...`, 'amber');
    try {
      const headers = await buildFirestoreHeaders();
      const res = await fetch(firestoreSlotUrl(pid, slotId), { method: 'DELETE', headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      cloudDeleteConfirmSlot = null;
      cloudOverwriteConfirm = null;
      showToast(`${slotId.replace('slot_', 'Slot ')} silindi.`, 'sky');
      await refreshCloudSlots();
    } catch (e) {
      setCloudStatus(`Slot silinemedi: ${e.message || e}`, 'rose');
    }
  }

  function openCloudSavesModal() {
    const modal = document.getElementById('modal-cloud-saves');
    const inp = document.getElementById('input-cloud-profile');
    if (!modal) return;
    if (inp && !inp.value.trim()) {
      let savedPid = '';
      try { savedPid = sanitizeCloudProfileId(localStorage.getItem(CLOUD_PROFILE_KEY) || ''); } catch (_) {}
      inp.value = savedPid.length >= 6 ? savedPid : DEFAULT_CLOUD_PROFILE;
    }
    cloudDeleteConfirmSlot = null;
    cloudOverwriteConfirm = null;
    modal.classList.remove('hidden');
    renderCloudSlotsList();
    refreshCloudSlots();
    if (window.lucide) lucide.createIcons();
  }

  document.getElementById('btn-mm-cloud')?.addEventListener('click', () => { sfxClick(); openCloudSavesModal(); });
  document.getElementById('btn-open-cloud-saves')?.addEventListener('click', () => { sfxClick(); openCloudSavesModal(); });
  document.getElementById('btn-close-cloud-saves')?.addEventListener('click', () => {
    sfxClick();
    document.getElementById('modal-cloud-saves')?.classList.add('hidden');
  });
  document.getElementById('btn-cloud-refresh')?.addEventListener('click', () => { sfxClick(); refreshCloudSlots(); });
  document.getElementById('cloud-slots-list')?.addEventListener('click', e => {
    const saveBtn = e.target.closest('[data-cloud-save]');
    if (saveBtn && !saveBtn.disabled) { sfxClick(); requestSaveToCloudSlot(saveBtn.dataset.cloudSave, false); return; }
    const ovCancel = e.target.closest('[data-cloud-ov-cancel]');
    if (ovCancel) { sfxClick(); cloudOverwriteConfirm = null; renderCloudSlotsList(); return; }
    const ovConf = e.target.closest('[data-cloud-ov-confirm]');
    if (ovConf) { sfxClick(); requestSaveToCloudSlot(ovConf.dataset.cloudOvConfirm, true); return; }
    const loadBtn = e.target.closest('[data-cloud-load]');
    if (loadBtn) { sfxClick(); loadFromCloudSlot(loadBtn.dataset.cloudLoad); return; }
    const delBtn = e.target.closest('[data-cloud-del]');
    if (delBtn) { sfxClick(); cloudOverwriteConfirm = null; cloudDeleteConfirmSlot = delBtn.dataset.cloudDel; renderCloudSlotsList(); return; }
    const delCancel = e.target.closest('[data-cloud-del-cancel]');
    if (delCancel) { sfxClick(); cloudDeleteConfirmSlot = null; renderCloudSlotsList(); return; }
    const delConf = e.target.closest('[data-cloud-del-confirm]');
    if (delConf) { sfxClick(); deleteCloudSlot(delConf.dataset.cloudDelConfirm); return; }
  });

  updateDiplomaticTelegramPill();
  window._maybeTriggerDiplomaticTelegram = maybeTriggerDiplomaticTelegram;
  window._openMainMenu = openMainMenu;
  window._closeMainMenu = closeMainMenu;
}

window.addEventListener('load', () => {
  if (ui.useFirebaseAI) { setTimeout(() => ensureFirebaseAI().catch(() => {}), 300); }
  initEvents();
  initOnboardingEvents();
  renderAll();
  if (typeof window._openMainMenu === 'function') window._openMainMenu();
  requestAnimationFrame(mainAnimLoop);
  setTimeout(() => preloadGameImages(), 120);
});
