/**
 * PALADYA 1974 — Oyun Durumu, Kayıt/Yükleme (localStorage & Bulut Uyumluluğu),
 * Tek Doğruluk Kaynağı (Single Source of Truth)
 * NOT: Firebase proje kimliği/App Check debug token mevcut kayıt yolu uyumluluğu
 *      (valerya1974 / valerya_saves) için birebir korunmuştur.
 */

import {
  CRISIS_DEFS,
  FACTOR_NODES,
  MAJOR_POLICIES,
  POLICY_DEFS
} from './policies.js';
import {
  ADVISOR_DEFS,
  CABINET_PORTFOLIOS,
  MINISTER_FIRST_NAMES,
  MINISTER_IDEOLOGIES,
  MINISTER_LAST_NAMES,
  NATION_DEFS,
  PARTY_DEFS,
  PROVINCE_DEFS,
  STORY_ARC_DEFS,
  VOTER_DEFS
} from './factions.js';
import {
  getPolicyNormRatio
} from './simulation.js';
import {
  renderOnboardingBriefing,
  showToast
} from './main.js';

'use strict';

/* =========================================================================
   PALADYA 1974 — KOD HARİTASI (HIZLI GEZİNTİ)
   -------------------------------------------------------------------------
   §0  PERFORMANS AYARLARI (PERF_CFG & Metin Genişliği Önbelleği)
   §1  SES MOTORU (Web Audio SFX + Palas Şehir Sesleri) & FORMAT
   §2  7 SEKTÖR POLİTİKA VERİTABANI (117 Politika, 12 Faktör, 21 Seçmen)
   §3  BÖLGE HARİTASI VERİLERİ (7 Ülke, Organik Eyalet Poligonları)
   §4  OYUN DURUMU, KİŞİSEL HAYAT & BÜTÇE/SP HESAPLARI
   §5  SİMÜLASYON MOTORU (Aylık Tur, Gecikmeli Etkiler, Kriz/Olay Zamanlayıcı)
   §6  POLİTİKA DEFTERİ ÇİZİM MOTORU & MERKEZİ MODALLAR
   §7  3D PALADYA ULUSAL MECLİSİ (Three.js)
   §8  HOI4 BÖLGE HARİTASI & DİPLOMASİ/ORDU
   §9  CANLI YAPAY ZEKA DANIŞMANLIK, LOBİ & ÖZEL HAYAT OLAYLARI
   §10 ANA ÇİZİM DÖNGÜSÜ, 4 KATMANLI MEKAN GEÇİŞLERİ & OLAY BAĞLANTILARI
   ========================================================================= */

/* =========================================================================
   0. PERFORMANS AYARLARI & ÇİZİM ÖNBELLEĞİ
   ========================================================================= */
export const PERF_CFG = {
  max2dDpr: 1.5,     // Tablet/HiDPI ekranlarda keskinliği koruyup piksel yükünü %55+ azaltır
  max3dDpr: 1.75,    // 3D Meclis için akıcı WebGL çözünürlük tavanı
  cityLifeSkip: 2    // Şehir ambiyans efektlerini ~30 FPS'te yumuşak çalıştırır
};

export const fmtNum = (n) => Math.round(n).toLocaleString('tr-TR');
export const fmtDec = (n, d = 1) => Number(n).toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
export const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
export const MONTHS_TR = ['Ocak','Şubat','Mart','Nisan','Mayıs','Haziran','Temmuz','Ağustos','Eylül','Ekim','Kasım','Aralık'];
export const MONTHS_SHORT = ['Oca','Şub','Mar','Nis','May','Haz','Tem','Ağu','Eyl','Eki','Kas','Ara'];
export const formatDate = (y, m) => `${MONTHS_TR[(m - 1) % 12]} ${y}`;

/* =========================================================================
   2. COMPLETE 7-SECTOR POLICY SYSTEM (117 POLICIES + 12 FACTORS + 21 VOTERS)
   ========================================================================= */
export function getActiveAdvisor() {
  return ADVISOR_DEFS.find(a => a.id === (state.activeAdvisorId || 'kemal')) || ADVISOR_DEFS[0];
}
export function getChatHistory(ch) {
  if (ch === 'advisor') {
    const adv = getActiveAdvisor();
    if (!state.chats.advisorById) state.chats.advisorById = {};
    if (!Array.isArray(state.chats.advisorById[adv.id])) {
      state.chats.advisorById[adv.id] = [{ sender: 'ai', speaker: adv.name, text: adv.greeting }];
    }
    return state.chats.advisorById[adv.id];
  }
  if (!Array.isArray(state.chats[ch])) state.chats[ch] = [];
  return state.chats[ch];
}

export const STORAGE_KEY = 'valerya_1974_state_v4';
export const API_KEY_STORAGE = 'valerya_1974_gemini_key';
export const FB_PREFS_STORAGE = 'valerya_1974_firebase_prefs_v3';
export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyA2S-9y0W1L4CggawwQdVYPfAK4Ga8wQwA",
  authDomain: "valerya1974.firebaseapp.com",
  projectId: "valerya1974",
  storageBucket: "valerya1974.firebasestorage.app",
  messagingSenderId: "739956474497",
  appId: "1:739956474497:web:20f9aa2b4e8399ed230380"
};
export const DEFAULT_APPCHECK_DEBUG_TOKEN = 'E32A50CC-0C8E-4216-A7C1-33ACB1C0B608';

export function getPolicyActionSpCost(pDef, isNew, fromVal = null, toVal = null) {
  const isMajor = MAJOR_POLICIES.has(pDef.id);
  if (isNew) {
    const base = pDef.spCost + (isMajor ? 7 : 3);
    if (toVal !== null) {
      const r = clamp(getPolicyNormRatio(pDef, toVal), 0, 1);
      return Math.max(2, Math.round(base * (0.72 + 0.50 * r)));
    }
    return base;
  }
  const fullCost = pDef.spCost + (isMajor ? 3 : 0);
  if (fromVal !== null && toVal !== null) {
    const deltaRatio = Math.abs(getPolicyNormRatio(pDef, toVal) - getPolicyNormRatio(pDef, fromVal));
    if (deltaRatio < 0.0001) return 0;
    return Math.max(1, Math.round(0.6 + fullCost * Math.pow(deltaRatio, 0.85) * 1.35));
  }
  return fullCost;
}

export function isPolicyUnlocked(pDef) {
  return state.meta.year >= (pDef.unlockYear || 1974) || state.macro.tech >= (pDef.unlockTech || 999);
}

/* =========================================================================
   2B. YAŞAYAN KABİNE (5 MİRAS PROSEDÜREL BAKAN) & SÖZ DEFTERİ MOTORU
   ========================================================================= */
export function generateRandomMinister(portfolioId, usedNames, opts = {}) {
  const pDef = CABINET_PORTFOLIOS.find(p => p.id === portfolioId) || CABINET_PORTFOLIOS[0];
  let fullName = '';
  const usedFirst = new Set([...usedNames].map(n => String(n).split(' ')[0]));
  for (let tries = 0; tries < 50; tries++) {
    const fn = MINISTER_FIRST_NAMES[Math.floor(Math.random() * MINISTER_FIRST_NAMES.length)];
    const ln = MINISTER_LAST_NAMES[Math.floor(Math.random() * MINISTER_LAST_NAMES.length)];
    const cand = `${fn} ${ln}`;
    if (!usedNames.has(cand) && (tries > 25 || !usedFirst.has(fn))) { fullName = cand; usedNames.add(cand); break; }
  }
  if (!fullName) fullName = `Bakan ${portfolioId.toUpperCase()} ${Math.floor(10 + Math.random() * 89)}`;
  const ideo = MINISTER_IDEOLOGIES[Math.floor(Math.random() * MINISTER_IDEOLOGIES.length)];
  const baseLoyalty = opts.inherited
    ? Math.round(54 + Math.random() * 20)
    : Math.round(64 + Math.random() * 18);
  return {
    id: `min_${portfolioId}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    portfolioId: pDef.id,
    name: fullName,
    ideology: ideo.id,
    loyalty: clamp(baseLoyalty, 35, 88),
    competence: Math.round(58 + Math.random() * 34),
    corrupt: Math.random() < 0.012, // Gizli %1,2 yolsuzluk eğilimi (sadakatten bağımsız!)
    corruptionState: 'none',        // 'none' | 'discovered' | 'covered' | 'leaked'
    corruptionMonths: 0,
    coverupExposed: false,
    ultimatumCooldownTurn: opts.inherited ? 3 : ((typeof state !== 'undefined' && state?.meta?.turn ? state.meta.turn : 1) + 4),
    activeUltimatum: null,
    priority: null,
    lastPraiseTurn: -99,
    inherited: !!opts.inherited,
    appointedTurn: opts.inherited ? 0 : (typeof state !== 'undefined' && state?.meta?.turn ? state.meta.turn : 1)
  };
}

export function buildMinisterPriority(m) {
  if (!m || !state?.macro) return null;
  const pId = m.portfolioId;
  const ideo = m.ideology;
  if (pId === 'economy') {
    if (ideo === 'market' || ideo === 'technocrat') {
      const cur = Number((state.macro.inflation || 14).toFixed(1));
      const tgt = Number(Math.max(4, cur - 1.8).toFixed(1));
      return { title: `Enflasyonu %${tgt} veya altına çekmek`, metric: 'inflation', dir: 'lte', targetVal: tgt };
    }
    if (ideo === 'social_dem') {
      const cur = Number((state.macro.unemployment || 11).toFixed(1));
      const tgt = Number(Math.max(4, cur - 1.4).toFixed(1));
      return { title: `İşsizliği %${tgt} veya altına indirmek`, metric: 'unemployment', dir: 'lte', targetVal: tgt };
    }
    const cur = Math.round(state.macro.industry || 54);
    const tgt = Math.min(96, cur + 5);
    return { title: `Sanayi üretimini %${tgt} düzeyine taşımak`, metric: 'industry', dir: 'gte', targetVal: tgt };
  }
  if (pId === 'interior') {
    if (ideo === 'conservative' || ideo === 'nationalist') {
      const cur = Math.round(state.macro.crime || 41);
      const tgt = Math.max(8, cur - 4);
      return { title: `Suç oranını %${tgt} veya altına düşürmek`, metric: 'crime', dir: 'lte', targetVal: tgt };
    }
    const cur = Math.round(state.macro.stability || 56);
    const tgt = Math.min(96, cur + 5);
    return { title: `İç istikrarı %${tgt} üzerine çıkarmak`, metric: 'stability', dir: 'gte', targetVal: tgt };
  }
  if (pId === 'defense') {
    const cur = Math.round(state.macro.militaryPower || 58000);
    const tgt = cur + 4000;
    return { title: `Ordu caydırıcılığını ${tgt.toLocaleString('tr-TR')} gücüne ulaştırmak`, metric: 'militaryPower', dir: 'gte', targetVal: tgt };
  }
  if (pId === 'foreign') {
    const cur = Math.round(state.macro.prestige || 54);
    const tgt = Math.min(96, cur + 5);
    return { title: `Paladya'nın uluslararası itibarını %${tgt} seviyesine yükseltmek`, metric: 'prestige', dir: 'gte', targetVal: tgt };
  }
  const cur = Math.round(state.macro.poverty || 33);
  const tgt = Math.max(8, cur - 4);
  return { title: `Yoksulluğu %${tgt} veya altına indirmek`, metric: 'poverty', dir: 'lte', targetVal: tgt };
}

export function createInitialCabinet() {
  const used = new Set();
  return {
    ministers: CABINET_PORTFOLIOS.map(p => generateRandomMinister(p.id, used, { inherited: true })),
    pendingCandidates: {}, // portfolioId -> [3 candidate objects]
    negotiationChats: {}   // ministerId -> [{ sender, text, speaker? }]
  };
}

export function getCredibilityLabel(score) {
  const c = Math.round(score ?? 70);
  if (c >= 82) return { text: 'Sözünün Eri', cls: 'text-emerald-800 bg-emerald-100 border-emerald-300' };
  if (c >= 60) return { text: 'Güvenilir', cls: 'text-sky-800 bg-sky-100 border-sky-300' };
  if (c >= 38) return { text: 'Şüpheli', cls: 'text-amber-900 bg-amber-100 border-amber-300' };
  return { text: 'İtibarı Sarsılmış', cls: 'text-rose-800 bg-rose-100 border-rose-300' };
}

export function getMinisterParabolicLeakProb(minister) {
  if (!minister || minister.corruptionState === 'covered') return 0;
  const loy = clamp(minister.loyalty ?? 60, 0, 100);
  const base = loy >= 90 ? 0.002 : (0.002 + 0.28 * Math.pow((92 - loy) / 92, 2));
  const stance = state?.city?.pressStance || 'guided';
  const mult = stance === 'free' ? 1.25 : stance === 'strict' ? 0.65 : 0.9;
  return clamp(base * mult, 0.001, 0.35);
}

export function getPromiseMetricValue(metric) {
  if (!state?.macro) return 0;
  switch (metric) {
    case 'inflation': return Number((state.macro.inflation || 0).toFixed(1));
    case 'unemployment': return Number((state.macro.unemployment || 0).toFixed(1));
    case 'poverty': return Number((state.macro.poverty || 0).toFixed(1));
    case 'crime': return Number((state.macro.crime || 0).toFixed(1));
    case 'stability': return Math.round(state.macro.stability || 0);
    case 'prestige': return Math.round(state.macro.prestige || 0);
    case 'treasury': return Math.round(state.macro.treasury || 0);
    case 'gdpGrowth': return Number((state.macro.gdpGrowth || 0).toFixed(1));
    case 'energyCost': return Math.round(state.macro.energyCost || 0);
    case 'industry': return Math.round(state.macro.industry || 0);
    case 'militaryPower': return Math.round(state.macro.militaryPower || 0);
    default: return 0;
  }
}

export function formatPromiseMetric(metric, val) {
  if (['inflation', 'unemployment', 'gdpGrowth'].includes(metric)) return `%${Number(val).toFixed(1)}`;
  if (['poverty', 'crime', 'stability', 'prestige', 'energyCost', 'industry'].includes(metric)) return `%${Math.round(val)}`;
  if (metric === 'treasury') return `${Math.round(val)} M$`;
  if (metric === 'militaryPower') return `${Math.round(val).toLocaleString('tr-TR')}`;
  return String(val);
}

export function isPromiseSatisfied(pr) {
  const cur = getPromiseMetricValue(pr.metric);
  return pr.dir === 'lte' ? (cur <= pr.targetVal) : (cur >= pr.targetVal);
}

export function addPromiseToLedger(pr) {
  if (!state.promises) state.promises = { active: [], history: [] };
  const entry = {
    id: `prm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    scope: pr.scope || 'cabinet', // 'cabinet' | 'parliament' (parliament NEVER affects public voters!)
    targetId: pr.targetId,
    targetName: pr.targetName,
    title: pr.title,
    metric: pr.metric,
    dir: pr.dir || 'lte',
    baseline: getPromiseMetricValue(pr.metric),
    targetVal: pr.targetVal,
    createdTurn: state.meta.turn,
    deadlineTurn: state.meta.turn + (pr.months || 4),
    status: 'active'
  };
  state.promises.active.push(entry);
  return entry;
}

export function buildMinisterUltimatum(m) {
  const pId = m.portfolioId;
  const ideo = m.ideology;
  if (pId === 'economy') {
    if (ideo === 'market' || ideo === 'technocrat') {
      const tgt = Number(Math.max(4, (state.macro.inflation || 12) - 1.5).toFixed(1));
      return { demandText: `Enflasyonu 4 ay içinde %${tgt} veya altına çekmezseniz görevde kalamam.`, metric: 'inflation', dir: 'lte', targetVal: tgt, months: 4 };
    }
    const tgt = Math.min(95, Math.round((state.macro.industry || 55) + 4));
    return { demandText: `Sanayi üretim endeksini 4 ay içinde %${tgt} seviyesine çıkaralım.`, metric: 'industry', dir: 'gte', targetVal: tgt, months: 4 };
  }
  if (pId === 'defense') {
    const tgt = Math.round((state.macro.militaryPower || 58000) + 3500);
    return { demandText: `Ordunun caydırıcılığını 4 ay içinde en az ${tgt.toLocaleString('tr-TR')} gücüne ulaştırmalıyız.`, metric: 'militaryPower', dir: 'gte', targetVal: tgt, months: 4 };
  }
  if (pId === 'interior') {
    const tgt = Math.max(10, Math.round((state.macro.crime || 40) - 4));
    return { demandText: `Asayiş zafiyeti büyüyor; 4 ay içinde suç oranını %${tgt} altına indirmeliyiz.`, metric: 'crime', dir: 'lte', targetVal: tgt, months: 4 };
  }
  if (pId === 'foreign') {
    const tgt = Math.min(96, Math.round((state.macro.prestige || 54) + 5));
    return { demandText: `Dış politikada inisiyatif kaybettik; 4 ay içinde itibarı %${tgt} düzeyine taşımalıyız.`, metric: 'prestige', dir: 'gte', targetVal: tgt, months: 4 };
  }
  const tgt = Math.max(8, Math.round((state.macro.poverty || 33) - 3));
  return { demandText: `Halkın geçim yükü ağırlaştı; 4 ay içinde yoksulluğu %${tgt} veya altına düşürelim.`, metric: 'poverty', dir: 'lte', targetVal: tgt, months: 4 };
}


/* =========================================================================
   4B. ANA HİKAYE KRİZ ZİNCİRLERİ (1974–1978 • KOŞULLU & BİRBİRİNE BAĞLI)
   ========================================================================= */
export function createInitialStoryArcs() {
  const arcs = {};
  Object.keys(STORY_ARC_DEFS).forEach(id => {
    arcs[id] = {
      stage: 0,           // 0: Uykuda, 1: Kıvılcım, 2: Tırmanma, 3: Kırılma, 4: Sonuçlandı
      heat: 0,            // 0..100
      stance: null,
      stanceLabel: '',
      lastBeatTurn: -99,
      resolvedOutcome: '',
      history: []         // [{ turn, date, stage, title, choiceTitle, stanceLabel, outcome }]
    };
  });
  return { arcs, lastStoryTurn: -99 };
}

export function ensureStoryArcsState(st) {
  if (!st || typeof st !== 'object') return;
  if (!st.storyArcs || typeof st.storyArcs !== 'object') {
    st.storyArcs = createInitialStoryArcs();
  }
  if (!st.storyArcs.arcs || typeof st.storyArcs.arcs !== 'object') {
    st.storyArcs.arcs = createInitialStoryArcs().arcs;
  }
  if (typeof st.storyArcs.lastStoryTurn !== 'number') st.storyArcs.lastStoryTurn = -99;
  Object.keys(STORY_ARC_DEFS).forEach(id => {
    const a = st.storyArcs.arcs[id];
    if (!a || typeof a !== 'object') {
      st.storyArcs.arcs[id] = createInitialStoryArcs().arcs[id];
    } else {
      if (typeof a.stage !== 'number') a.stage = 0;
      if (typeof a.heat !== 'number' || Number.isNaN(a.heat)) a.heat = 0;
      if (typeof a.stance === 'undefined') a.stance = null;
      if (typeof a.stanceLabel !== 'string') a.stanceLabel = '';
      if (typeof a.lastBeatTurn !== 'number') a.lastBeatTurn = -99;
      if (typeof a.resolvedOutcome !== 'string') a.resolvedOutcome = '';
      if (!Array.isArray(a.history)) a.history = [];
    }
  });
  if (st.meta && typeof st.meta.storyBeatDue === 'undefined') st.meta.storyBeatDue = null;
}

export function createInitialState() {
  const policies = {};
  POLICY_DEFS.forEach(p => {
    policies[p.id] = { active: !!p.startActive, value: p.defaultVal, pendingValue: null, pendingAction: null };
  });

  const voters = {};
  const initHappy = {
    capitalists: 47, socialists: 40, liberals: 46, conservatives: 51, religious: 50, patriots: 54,
    poor: 36, middle: 42, wealthy: 50, retired: 43, youth: 39, parents: 44, environmentalists: 41,
    motorists: 40, commuters: 41, unionists: 39, selfEmployed: 46, farmers: 48, stateEmployees: 46,
    minorities: 44, drinkersSmokers: 47
  };
  VOTER_DEFS.forEach(v => { voters[v.id] = { happiness: initialOr(initHappy[v.id], 50) }; });

  const parties = {};
  PARTY_DEFS.forEach(p => { parties[p.id] = { seats: p.seats, relation: p.baseRelation, lobbyBonus: 0, lobbiedThisTurn: false }; });

  const nations = {};
  Object.values(NATION_DEFS).forEach(n => {
    if (n.id === 'player') return;
    nations[n.id] = {
      id: n.id,
      relation: n.baseRelation, militaryPower: n.initMil, economyPower: n.initEcon, tech: n.initTech || 42,
      treaties: n.id === 'serona' ? ['trade'] : [], atWar: false, sanctioned: false,
      sanctionedPlayer: false, hadUltimatum: false,
      truceUntilTurn: 0, armsCooldownUntil: 0, homelandMobilized: false
    };
  });

  const provinces = {};
  PROVINCE_DEFS.forEach((pr, idx) => {
    const basePop = pr.capital ? 4.6 : (pr.econ === 'Sanayi' || pr.econ === 'Liman' ? 2.9 : 1.7);
    const baseInd = pr.capital ? 82 : (pr.econ === 'Sanayi' ? 76 : (pr.econ === 'Enerji' || pr.econ === 'Liman' ? 62 : 44));
    provinces[pr.id] = {
      controller: pr.owner,
      army: pr.owner === 'player' ? (pr.id === 'pa_1' || pr.id === 'pa_2' ? 14200 : 7600) : (pr.owner === 'ostovya' ? 18500 : 9400),
      pop: Number((basePop + ((idx % 4) * 0.3)).toFixed(1)),
      ind: baseInd,
      fort: pr.capital ? 2 : (pr.mtn ? 1 : 0),
      resistance: 0,
      captureProgress: 0,
      capturer: null,
      supply: pr.capital ? 100 : (pr.mtn ? 84 : 92)
    };
  });

  const initMacro = {
    treasury: 240, income: 280, expense: 315, monthlyNet: -35,
    gdpGrowth: 1.1, inflation: 14.8, unemployment: 11.6,
    industry: 54, energyCost: 72, tech: 46, crime: 41, poverty: 33, healthLvl: 60, eduLvl: 59,
    environment: 52, traffic: 48,
    politicalCapital: 12, stability: 56, legitimacy: 58, prestige: 54,
    militaryPower: 58976, economyPower: 76346, warExhaustion: 0, mobilizedReserve: 0, armyOrg: 92
  };

  const factorHistory = {};
  FACTOR_NODES.forEach(f => {
    const cur = initMacro[f.id];
    const step = f.id === 'gdpGrowth' ? 0.15 : (f.id === 'inflation' || f.id === 'unemployment' ? 0.35 : 1.4);
    factorHistory[f.id] = [
      Number((cur - step * 2.2).toFixed(1)),
      Number((cur - step * 1.4).toFixed(1)),
      Number((cur - step * 0.9).toFixed(1)),
      Number((cur - step * 0.4).toFixed(1)),
      Number((cur - step * 0.1).toFixed(1)),
      cur
    ];
  });

  return {
    storyArcs: createInitialStoryArcs(),
    meta: { scenarioId: 'ic_deniz_1974', year: 1974, month: 1, turn: 1, governmentType: 'presidential', defaultMonths: 0, collapseMonths: 0, gameOver: null, mobilizedThisTurn: false, reinforceCountThisTurn: 0, eraReportShown: false, inactionMonths: 0, lastDilemmaTurn: 0, lastPersonalTurn: 0, lastAnyEventTurn: 0, dilemmaHistory: [], pendingDilemma: null, pendingPersonalEvent: null, personalEventDue: false, baselineLawsMigrated: true, prologueDone: false, bio: { name: 'Kemal Soylu', traits: [], oath: 'Demirhan\'ın İzinden', summary: 'Palas döneminde eğitimini almış, genç yaşta Cumhuriyet bürokrasisinde hızla yükselip Demirhan\'ın kalp kriziyle vefatı sonrası göreve gelen yeni Cumhurbaşkanı.' } },
    macro: initMacro,
    factorHistory,
    policies,
    delayQueue: [],
    voters,
    parliament: {
      parties,
      pendingBills: [],
      legislativeLog: ['Ocak 1974: Kurucu lider Demirhan\'ın kalp kriziyle ani vefatı sonrası yeni dönem başladı. KRP 95 sandalye ile birinci parti ama salt çoğunluk (101) için en az 6 oy gerekiyor.'],
      nextElection: { year: 1978, month: 5 },
      discipline: 78,
      coalitionPartner: null,
      pendingCoalition: null,
      oppMotion: null,
      lastGrupTurn: -99,
      lastCampaignTurn: -99,
      lastOppMotionTurn: 0
    },
    city: {
      pressStance: 'guided',
      lastPortInvestTurn: -99,
      lastSquareVisitTurn: -99
    },
    world: {
      nations,
      provinces,
      interRelations: { 'serona_mantro': 35, 'ostovya_cerpi': -30, 'sarmatya_kaldor': 15, 'serona_ostovya': -55 },
      threat: 0,
      coalition: [],
      pendingRecruits: [],
      chatRelDeltaThisTurn: {},
      militaryDirective: { text: 'Tüm sınırlarda teyakkuz ve savunma hattı', targetNation: null, stance: 'defend' }
    },
    espionage: {
      upgrades: [],
      counterIntel: 42,
      operatives: [
        { id: 'op1', name: 'Ajan Demir', specialty: 'Diplomasi & Sızma', assignedNation: null, status: 'idle', burnedUntilTurn: 0 },
        { id: 'op2', name: 'Ajan Selin', specialty: 'Ekonomik Sabotaj', assignedNation: null, status: 'idle', burnedUntilTurn: 0 }
      ],
      networks: { ostovya: 18, serona: 8, sarmatya: 0, cerpi: 14, mantro: 0, kaldor: 10 },
      activeOps: []
    },
    cabinetAgenda: {
      dossiers: [],
      history: [],
      lastGeneratedTurn: 0
    },
    cabinet: createInitialCabinet(),
    credibility: 70,
    promises: {
      active: [],
      history: []
    },
    personal: {
      birthYear: 1932,
      stress: 38,
      health: 82,
      familyBond: 68,
      savings: 22,
      spouseName: 'Selin',
      childName: 'Deniz',
      childBirthYear: 1962,
      friendName: 'Binbaşı Tarık',
      traits: [],
      diary: [
        { date: 'Ocak 1974', title: 'Palas Köşküne Yerleşme', text: 'Anayasal halefiyet yemininden sonra ailece Cumhurbaşkanlığı Köşkü’ne taşındık. Devletin ağırlığı omuzlarımızda ama evin ışığı sönmeyecek.' }
      ],
      eventHistory: []
    },
    history: {
      recentEvents: [{ date: 'Ocak 1974', text: 'Petrol şoku Paladya enflasyonunu %11.4 seviyesine taşıdı. Ostovya kuzey sınırında tatbikat başlattı.' }],
      archivedSummaries: []
    },
    activeAdvisorId: 'kemal',
    chats: {
      advisorById: { kemal: [], leyla: [], turgut: [], selim: [] },
      advisor: [],
      lobby: [],
      diplomat: [],
      military: []
    },
    queuedOrders: [],
    crises: (() => {
      const obj = {};
      CRISIS_DEFS.forEach(c => {
        if (c.id === 'energy_inflation_crisis') {
          obj[c.id] = { severity: 36, entrenched: true, prevSeverity: 34, history: [22, 25, 28, 31, 34, 36] };
        } else if (c.id === 'debt_stagflation') {
          obj[c.id] = { severity: 16, entrenched: false, prevSeverity: 14, history: [8, 10, 11, 13, 14, 16] };
        } else {
          obj[c.id] = { severity: 0, entrenched: false, prevSeverity: 0, history: [0, 0, 0, 0, 0, 0] };
        }
      });
      return obj;
    })()
  };
}
export function initialOr(v, fb) { return typeof v === 'number' ? v : fb; }

// Eski kayıtlardaki ülke ve bölge kimliklerini yeni adlara çevirir (yalnızca boşluksuz kimlik metinleri)
const LEGACY_NATION_IDS = { ostrovya: 'ostovya', alba: 'serona', tarsia: 'cerpi', vespia: 'mantro' };
const LEGACY_PROVINCE_PREFIXES = { va: 'pa', al: 'se', ta: 'ce', ve: 'ma' };
function migrateLegacyIds(node) {
  if (typeof node === 'string') {
    if (!/^[\w:-]+$/.test(node)) return node;
    return node
      .replace(/(?<![A-Za-z])(ostrovya|alba|tarsia|vespia)(?![A-Za-z])/g, (_, id) => LEGACY_NATION_IDS[id])
      .replace(/(?<![A-Za-z0-9])(va|al|ta|ve)_(\d)(?!\d)/g, (_, p, n) => `${LEGACY_PROVINCE_PREFIXES[p]}_${n}`);
  }
  if (Array.isArray(node)) return node.map(migrateLegacyIds);
  if (node && typeof node === 'object') {
    return Object.fromEntries(Object.entries(node).map(([k, v]) => [migrateLegacyIds(k), migrateLegacyIds(v)]));
  }
  return node;
}

export function sanitizeLoadedState(s) {
  const def = createInitialState();
  if (!s || !s.meta || !s.macro) return def;
  s = migrateLegacyIds(s);
  if (typeof s.macro.environment !== 'number') s.macro.environment = 54;
  if (typeof s.macro.traffic !== 'number') s.macro.traffic = 46;
  if (typeof s.macro.mobilizedReserve !== 'number') s.macro.mobilizedReserve = 0;
  if (typeof s.macro.armyOrg !== 'number') s.macro.armyOrg = 92;
  if (!s.factorHistory) s.factorHistory = def.factorHistory;
  POLICY_DEFS.forEach(p => {
    if (!s.policies[p.id]) s.policies[p.id] = { active: !!p.startActive, value: p.defaultVal, pendingValue: null, pendingAction: null };
    else if (typeof s.policies[p.id].active !== 'boolean') s.policies[p.id].active = !!p.startActive;
  });
  VOTER_DEFS.forEach(v => {
    if (!s.voters[v.id]) s.voters[v.id] = { happiness: 50 };
  });
  if (!Array.isArray(s.queuedOrders)) s.queuedOrders = [];
  if (!s.activeAdvisorId || !ADVISOR_DEFS.some(a => a.id === s.activeAdvisorId)) s.activeAdvisorId = 'kemal';
  if (!s.chats) s.chats = def.chats;
  if (!s.chats.advisorById || typeof s.chats.advisorById !== 'object') {
    s.chats.advisorById = {};
  }
  ADVISOR_DEFS.forEach(a => {
    if (!Array.isArray(s.chats.advisorById[a.id])) s.chats.advisorById[a.id] = [];
  });
  if (!s.crises || typeof s.crises !== 'object') s.crises = {};
  CRISIS_DEFS.forEach(c => {
    if (!s.crises[c.id]) s.crises[c.id] = { severity: 0, entrenched: false, prevSeverity: 0, history: [0, 0, 0, 0, 0, 0] };
    if (!Array.isArray(s.crises[c.id].history)) s.crises[c.id].history = [s.crises[c.id].severity || 0];
  });
  if (typeof s.world.threat !== 'number') s.world.threat = 0;
  if (!Array.isArray(s.world.coalition)) s.world.coalition = [];
  Object.entries(s.world.nations || {}).forEach(([nid, nObj]) => {
    if (!nObj) return;
    if (!nObj.id) nObj.id = nid;
    if (typeof nObj.sanctionedPlayer !== 'boolean') nObj.sanctionedPlayer = false;
    if (typeof nObj.hadUltimatum !== 'boolean') nObj.hadUltimatum = false;
    if (typeof nObj.truceUntilTurn !== 'number') nObj.truceUntilTurn = 0;
    if (typeof nObj.armsCooldownUntil !== 'number') nObj.armsCooldownUntil = 0;
    if (typeof nObj.homelandMobilized !== 'boolean') nObj.homelandMobilized = false;
    if (typeof nObj.tech !== 'number') nObj.tech = (NATION_DEFS[nid]?.initTech || 42);
  });
  if (!Array.isArray(s.world.pendingRecruits)) s.world.pendingRecruits = [];
  if (!s.world.chatRelDeltaThisTurn || typeof s.world.chatRelDeltaThisTurn !== 'object') s.world.chatRelDeltaThisTurn = {};
  PROVINCE_DEFS.forEach((pr, idx) => {
    if (!s.world.provinces[pr.id]) s.world.provinces[pr.id] = def.world.provinces[pr.id];
    const pSt = s.world.provinces[pr.id];
    if (typeof pSt.pop !== 'number') pSt.pop = def.world.provinces[pr.id].pop;
    if (typeof pSt.ind !== 'number') pSt.ind = def.world.provinces[pr.id].ind;
    if (typeof pSt.fort !== 'number') pSt.fort = def.world.provinces[pr.id].fort;
    if (typeof pSt.supply !== 'number') pSt.supply = def.world.provinces[pr.id].supply;
    if (typeof pSt.resistance !== 'number') pSt.resistance = (pr.owner !== 'player' && pSt.controller === 'player') ? 45 : 0;
    if (typeof pSt.captureProgress !== 'number') pSt.captureProgress = 0;
    if (typeof pSt.capturer === 'undefined') pSt.capturer = null;
  });
  if (typeof s.meta.defaultMonths !== 'number') s.meta.defaultMonths = 0;
  if (typeof s.meta.collapseMonths !== 'number') s.meta.collapseMonths = 0;
  if (typeof s.meta.gameOver === 'undefined') s.meta.gameOver = null;
  if (typeof s.meta.inactionMonths !== 'number') s.meta.inactionMonths = 0;
  if (typeof s.meta.lastDilemmaTurn !== 'number') s.meta.lastDilemmaTurn = 0;
  if (typeof s.meta.lastPersonalTurn !== 'number') s.meta.lastPersonalTurn = 0;
  if (typeof s.meta.lastAnyEventTurn !== 'number') s.meta.lastAnyEventTurn = Math.max(s.meta.lastDilemmaTurn || 0, s.meta.lastPersonalTurn || 0);
  if (typeof s.meta.personalEventDue !== 'boolean') s.meta.personalEventDue = false;
  if (!s.meta.pendingPersonalEvent || typeof s.meta.pendingPersonalEvent !== 'object') s.meta.pendingPersonalEvent = null;
  if (!s.cabinetAgenda || typeof s.cabinetAgenda !== 'object') {
    s.cabinetAgenda = { dossiers: [], history: [], lastGeneratedTurn: 0 };
  } else {
    if (!Array.isArray(s.cabinetAgenda.dossiers)) s.cabinetAgenda.dossiers = [];
    if (!Array.isArray(s.cabinetAgenda.history)) s.cabinetAgenda.history = [];
    if (typeof s.cabinetAgenda.lastGeneratedTurn !== 'number') s.cabinetAgenda.lastGeneratedTurn = 0;
  }
  if (!s.personal || typeof s.personal !== 'object') {
    s.personal = def.personal;
  } else {
    if (typeof s.personal.birthYear !== 'number') s.personal.birthYear = 1932;
    if (typeof s.personal.stress !== 'number') s.personal.stress = 38;
    if (typeof s.personal.health !== 'number') s.personal.health = 82;
    if (typeof s.personal.familyBond !== 'number') s.personal.familyBond = 68;
    if (typeof s.personal.savings !== 'number') s.personal.savings = 22;
    if (!s.personal.spouseName) s.personal.spouseName = 'Selin';
    if (!s.personal.childName) s.personal.childName = 'Deniz';
    if (typeof s.personal.childBirthYear !== 'number') s.personal.childBirthYear = 1962;
    if (!s.personal.friendName) s.personal.friendName = 'Binbaşı Tarık';
    if (!Array.isArray(s.personal.traits)) s.personal.traits = [];
    if (!Array.isArray(s.personal.diary)) s.personal.diary = def.personal.diary.slice();
    if (!Array.isArray(s.personal.eventHistory)) s.personal.eventHistory = [];
  }
  if (!Array.isArray(s.meta.dilemmaHistory)) s.meta.dilemmaHistory = [];
  if (!s.meta.pendingDilemma || typeof s.meta.pendingDilemma !== 'object') s.meta.pendingDilemma = null;
  if (typeof s.meta.dilemmaDue !== 'boolean') s.meta.dilemmaDue = false;
  if (typeof s.meta.prologueDone !== 'boolean') s.meta.prologueDone = (s.meta.turn > 1);
  if (!s.meta.bio || typeof s.meta.bio !== 'object') {
    s.meta.bio = { name: 'Kemal Soylu', traits: [], oath: 'Demirhan\'ın İzinden', summary: 'Palas döneminde eğitimini almış, genç yaşta Cumhuriyet bürokrasisinde hızla yükselip Demirhan\'ın kalp kriziyle vefatı sonrası göreve gelen yeni Cumhurbaşkanı.' };
  }
  if (!s.meta.baselineLawsMigrated) {
    POLICY_DEFS.forEach(pDef => {
      if (pDef.type === 'tier' && pDef.initActive && s.policies[pDef.id] && !s.policies[pDef.id].active) {
        s.policies[pDef.id].active = true;
        s.policies[pDef.id].value = pDef.defaultVal;
      }
    });
    s.meta.baselineLawsMigrated = true;
  }
  if (typeof s.meta.mobilizedThisTurn !== 'boolean') s.meta.mobilizedThisTurn = false;
  if (typeof s.meta.reinforceCountThisTurn !== 'number') s.meta.reinforceCountThisTurn = 0;
  if (typeof s.meta.eraReportShown !== 'boolean') s.meta.eraReportShown = false;

  // Retroactively calibrate threat/coalition/sanctions for existing saves that already annexed a nation
  const annexedIds = Object.keys(s.world.nations || {}).filter(nid =>
    !PROVINCE_DEFS.some(p => s.world.provinces[p.id]?.controller === nid)
  );
  if (annexedIds.length > 0 && (s.world.threat || 0) < 45) {
    s.world.threat = Math.min(100, Math.max(s.world.threat || 0, annexedIds.length * 58));
    Object.entries(s.world.nations || {}).forEach(([nid, nObj]) => {
      if (!nObj || annexedIds.includes(nid)) return;
      nObj.relation = clamp((nObj.relation || 0) - 28, -100, 100);
      if (nObj.relation <= -20) {
        nObj.sanctionedPlayer = true;
        nObj.treaties = (nObj.treaties || []).filter(t => !['trade', 'energy', 'nap', 'alliance'].includes(t));
        if (!s.world.coalition.includes(nid)) s.world.coalition.push(nid);
      }
    });
  }
  if (!s.world) s.world = {};
  if (!Array.isArray(s.world.pendingTurnTreaties)) s.world.pendingTurnTreaties = [];
  if (!s.city) s.city = { pressStance: 'guided', lastPortInvestTurn: -99, lastSquareVisitTurn: -99 };
  if (s.parliament) {
    if (s.parliament.parties && s.parliament.parties.sdep && !s.parliament.parties.abp) {
      s.parliament.parties.abp = { ...s.parliament.parties.sdep };
      delete s.parliament.parties.sdep;
    }
    if (s.parliament.parties) {
      PARTY_DEFS.forEach(pd => {
        if (!s.parliament.parties[pd.id]) s.parliament.parties[pd.id] = { seats: pd.seats, relation: pd.baseRelation };
      });
      delete s.parliament.parties.sdep;
    }
    if (s.parliament.coalitionPartner === 'sdep') s.parliament.coalitionPartner = 'abp';
    if (s.parliament.oppMotion && s.parliament.oppMotion.party === 'sdep') s.parliament.oppMotion.party = 'abp';
    if (typeof s.parliament.discipline !== 'number') s.parliament.discipline = 78;
    if (typeof s.parliament.coalitionPartner === 'undefined') s.parliament.coalitionPartner = null;
    if (typeof s.parliament.pendingCoalition === 'undefined') s.parliament.pendingCoalition = null;
    if (typeof s.parliament.oppMotion === 'undefined') s.parliament.oppMotion = null;
    if (typeof s.parliament.lastGrupTurn !== 'number') s.parliament.lastGrupTurn = -99;
    if (typeof s.parliament.lastCampaignTurn !== 'number') s.parliament.lastCampaignTurn = -99;
    if (typeof s.parliament.lastOppMotionTurn !== 'number') s.parliament.lastOppMotionTurn = 0;
  }
  if (s.espionage) {
    if (typeof s.espionage.counterIntel !== 'number') s.espionage.counterIntel = 42;
    (s.espionage.operatives || []).forEach(op => { if (typeof op.burnedUntilTurn !== 'number') op.burnedUntilTurn = 0; });
  }
  if (!s.cabinet || !Array.isArray(s.cabinet.ministers) || s.cabinet.ministers.length === 0) {
    s.cabinet = createInitialCabinet();
  } else {
    if (!s.cabinet.pendingCandidates || typeof s.cabinet.pendingCandidates !== 'object') s.cabinet.pendingCandidates = {};
    if (!s.cabinet.negotiationChats || typeof s.cabinet.negotiationChats !== 'object') s.cabinet.negotiationChats = {};
    s.cabinet.ministers.forEach(m => {
      if (typeof m.loyalty !== 'number') m.loyalty = 62;
      if (typeof m.corrupt !== 'boolean') m.corrupt = Math.random() < 0.012;
      if (!m.corruptionState) m.corruptionState = 'none';
      if (typeof m.corruptionMonths !== 'number') m.corruptionMonths = 0;
      if (typeof m.ultimatumCooldownTurn !== 'number') m.ultimatumCooldownTurn = 3;
      if (typeof m.lastPraiseTurn !== 'number') m.lastPraiseTurn = -99;
    });
  }
  if (typeof s.credibility !== 'number' || Number.isNaN(s.credibility)) s.credibility = 70;
  if (!s.promises || typeof s.promises !== 'object') s.promises = { active: [], history: [] };
  if (!Array.isArray(s.promises.active)) s.promises.active = [];
  if (!Array.isArray(s.promises.history)) s.promises.history = [];
  ensureStoryArcsState(s);
  pruneStateForSave(s);
  return s;
}

export let state = (() => {
  try { const r = localStorage.getItem(STORAGE_KEY); if (r) return sanitizeLoadedState(JSON.parse(r)); } catch (_) {}
  return createInitialState();
})();

export let ui = {
  activeScreen: 'policies',
  ledgerTab: 'agenda',       // 'agenda' (Bakanlar Masası) | 'cabinet' (Kabine) | 'archive' (Mevzuat Arşivi)
  selectedMinisterPortfolio: 'economy',
  ledgerArchiveSector: 'tax',
  ledgerFilter: 'all',       // 'all' | 'active' | 'inactive'
  ledgerSearch: '',
  ledgerRightMode: 'dossier', // 'dossier' | 'overview' | 'policy' | 'crisis' | 'voter' | 'factor'
  selectedDossierId: null,
  cabinetLoading: false,
  cabinetError: '',
  modalMode: null, // null | 'policy' | 'factor' | 'voter' | 'catalog'
  selectedPolicyId: null,
  selectedFactorId: null,
  selectedVoterId: null,
  selectedCrisisId: null,
  catalogCat: 'all',
  catalogSearch: '',
  hoveredPolicyId: null,
  hoveredFactorId: null,
  hoveredVoterId: null,
  parlTab: 'overview',
  mapMode: 'political',
  mapSubTab: 'diplomacy',
  mapDrawerOpen: false,
  mapPanelView: 'country',
  selectedNationId: 'player',
  selectedProvinceId: null,
  activeNegModal: null,
  chatOpen: false,
  chatChannel: 'advisor',
  advisorPickerOpen: false,
  chatTargetNation: 'ostovya',
  activeLobbyParty: null,
  activeTreatyNegotiation: null,
  openingInFlight: {},
  geminiApiKey: (() => { try { return localStorage.getItem(API_KEY_STORAGE) || ''; } catch (_) { return ''; } })(),
  useFirebaseAI: (() => { try { const p = JSON.parse(localStorage.getItem(FB_PREFS_STORAGE) || '{}'); return p.enabled !== false; } catch (_) { return true; } })(),
  chatModel: (() => { try { const p = JSON.parse(localStorage.getItem(FB_PREFS_STORAGE) || '{}'); return p.chatModel || 'gemini-helium'; } catch (_) { return 'gemini-helium'; } })(),
  simModel: (() => { try { const p = JSON.parse(localStorage.getItem(FB_PREFS_STORAGE) || '{}'); return p.simModel || 'gemini-helium'; } catch (_) { return 'gemini-helium'; } })(),
  appCheckDebugToken: (() => { try { const p = JSON.parse(localStorage.getItem(FB_PREFS_STORAGE) || '{}'); return (p.debugToken && p.debugToken.trim()) ? p.debugToken.trim() : DEFAULT_APPCHECK_DEBUG_TOKEN; } catch (_) { return DEFAULT_APPCHECK_DEBUG_TOKEN; } })(),
  aiPending: false,
  turnPending: false,
  bgSimRunning: false,
  latestBgReport: null,
  firebaseLastStatus: 'Bağlantı hazır (Tüm sistemler: LOW)'
};


export function pruneStateForSave(st) {
  if (!st || typeof st !== 'object') return;
  if (st.factorHistory && typeof st.factorHistory === 'object') {
    Object.keys(st.factorHistory).forEach(k => {
      if (Array.isArray(st.factorHistory[k]) && st.factorHistory[k].length > 36) {
        st.factorHistory[k] = st.factorHistory[k].slice(-36);
      }
    });
  }
  if (Array.isArray(st.financeHistory) && st.financeHistory.length > 36) {
    st.financeHistory = st.financeHistory.slice(-36);
  }
  if (st.parliament && Array.isArray(st.parliament.legislativeLog) && st.parliament.legislativeLog.length > 40) {
    st.parliament.legislativeLog = st.parliament.legislativeLog.slice(0, 40);
  }
  if (st.cabinet && st.cabinet.negotiationChats && typeof st.cabinet.negotiationChats === 'object') {
    const activeIds = new Set((st.cabinet.ministers || []).map(m => m && m.id).filter(Boolean));
    Object.keys(st.cabinet.negotiationChats).forEach(mid => {
      if (activeIds.size && !activeIds.has(mid)) {
        delete st.cabinet.negotiationChats[mid];
        return;
      }
      const arr = st.cabinet.negotiationChats[mid];
      if (Array.isArray(arr) && arr.length > 20) {
        st.cabinet.negotiationChats[mid] = arr.slice(-20);
      }
    });
  }
  if (st.promises && Array.isArray(st.promises.history) && st.promises.history.length > 30) {
    st.promises.history = st.promises.history.slice(0, 30);
  }
  if (st.history && Array.isArray(st.history.archivedSummaries) && st.history.archivedSummaries.length > 30) {
    st.history.archivedSummaries = st.history.archivedSummaries.slice(0, 30);
  }
}

export const inTruce = id => state.meta.turn < (state.world.nations[id]?.truceUntilTurn || 0);

export function saveState() {
  try {
    pruneStateForSave(state);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    saveState.warned = false;
  } catch (err) {
    console.error('Kayıt başarısız:', err);
    if (saveState.warned) return; // Başarılı bir kayda kadar tek uyarı yeterli
    saveState.warned = true;
    try { showToast('Oyun kaydedilemedi! Tarayıcı depolaması dolu veya kapalı olabilir.', 'rose'); } catch (_) {}
  }
}

export function ensureOnboardingState() {
  if (!state || !state.meta) return null;
  if (!state.meta.onboarding) {
    const alreadyExperienced = (state.meta.turn || 1) > 2;
    state.meta.onboarding = {
      dismissed: alreadyExperienced,
      minimized: false,
      steps: { palace: false, parliament: false, policy: false, map: false, turn: false }
    };
  }
  if (!state.meta.onboarding.steps) {
    state.meta.onboarding.steps = { palace: false, parliament: false, policy: false, map: false, turn: false };
  }
  if ((state.meta.turn || 1) > 1 && !state.meta.onboarding.steps.turn) {
    state.meta.onboarding.steps.turn = true;
  }
  return state.meta.onboarding;
}

export function markOnboardingStep(stepKey) {
  const ob = ensureOnboardingState();
  if (!ob || ob.dismissed || !stepKey) return;
  if (!ob.steps[stepKey]) {
    ob.steps[stepKey] = true;
    saveState();
    renderOnboardingBriefing();
  }
}


/** ES modül uyumlu durum değiştirici (yeni oyun / kayıt yükleme). */
export function setState(nextState) { state = nextState; return state; }
