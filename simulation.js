import { investmentIncomes, investmentIncomeTotal } from './investments.js';
import { collectDossiers } from './dossiers.js';
import { inTruce } from './state.js';
import { openNextEvent } from './main.js';
/**
 * PALADYA 1974 — Simülasyon Motoru
 * Ekonomi, bütçe, SP, politika eğrileri, krizler, yaşayan dünya, savaş ve seçimler.
 */

import {
  CRISIS_DEFS,
  FACTOR_NODES,
  FLAGSHIP_POLICIES,
  NICHE_POLICIES,
  POLICY_DEFS,
  SECTORS,
  polRatio
} from './policies.js';
import {
  CABINET_PORTFOLIOS,
  NATION_DEFS,
  NATION_MIL_DOCTRINE,
  PARTY_DEFS,
  PROVINCE_DEFS,
  STORY_ARC_DEFS,
  STORY_STAGE_LABELS,
  PALADYA_WORLD_LORE,
  VOTER_DEFS
} from './factions.js';
import {
  MONTHS_SHORT,
  buildMinisterPriority,
  buildMinisterUltimatum,
  clamp,
  ensureStoryArcsState,
  fmtDec,
  fmtNum,
  formatDate,
  getMinisterParabolicLeakProb,
  isPromiseSatisfied,
  saveState,
  state,
  ui
} from './state.js';
import {
  escapeHtml,
  generateAICabinetDossiers,
  generateAIDilemma,
  generateAIPersonalEvent,
  generateAIStoryDilemma,
  parseJsonResponse,
  requestLiveAI
} from './ai-client.js';
import {
  openCoalitionModal,
  rebuildParliament3DSeats
} from './parliament.js';
import {
  ensureCabinetCandidates,
  openDilemmaModal,
  openPersonalEventModal,
  openReportModal,
  renderAll,
  sfxAlert,
  sfxClick,
  sfxTurn,
  sfxVotePass,
  showToast,
  updateBgReportPill,
  updateStoryDossiersBadges
} from './main.js';

export function getActiveStoryArcsSummary() {
  ensureStoryArcsState(state);
  const items = [];
  Object.values(STORY_ARC_DEFS).forEach(def => {
    const a = state.storyArcs.arcs[def.id];
    if (!a || (a.stage === 0 && a.heat < 25)) return;
    const stageLbl = STORY_STAGE_LABELS[a.stage] || 'Aktif';
    const lastDec = a.history.length ? a.history[a.history.length - 1] : null;
    const line = `${def.title} [${stageLbl}, Gerilim %${Math.round(a.heat)}${a.stanceLabel ? `, Tavır: ${a.stanceLabel}` : ''}${lastDec ? `, Son Karar: ${lastDec.choiceTitle}` : ''}]`;
    items.push(line);
  });
  return items.length ? items.join(' | ') : 'Henüz patlak vermiş büyük gizli devlet dosyası yok (kulisler sakin).';
}

export function computeStoryArcHeatDelta(arcId) {
  const a = state.storyArcs.arcs[arcId];
  const def = STORY_ARC_DEFS[arcId];
  if (!a || !def || a.stage >= 4) return 0;
  const m = state.macro || {};
  const p = state.parliament?.parties || {};
  const n = state.world?.nations || {};
  let delta = 0;

  if (arcId === 'demirhan_dosyasi') {
    if ((m.legitimacy ?? 58) < 60) delta += 3;
    if ((state.parliament?.discipline ?? 78) < 76) delta += 2;
    if ((p.krp?.relation ?? 70) < 66) delta += 2;
    const lowLoyaltyMin = (state.cabinet?.ministers || []).some(min => (min.loyalty ?? 62) < 52);
    if (lowLoyaltyMin) delta += 3;
    if (state.meta.turn >= 2 && a.stage === 0) delta += 2;
  } else if (arcId === 'serona_kiyi') {
    const ser = n.serona || {};
    const ost = n.ostovya || {};
    if ((ser.relation ?? 30) < 42) delta += 3;
    if (ser.sanctionedPlayer || ser.atWar) delta += 6;
    if ((ost.relation ?? -20) < -15) delta += 2;
    if ((p.mbc?.relation ?? 40) < 48) delta += 2;
    if (state.meta.turn >= 3 && a.stage === 0) delta += 2;
  } else if (arcId === 'gizli_ek') {
    if (state.city?.pressStance === 'free') delta += 3;
    if ((p.mbc?.relation ?? 40) < 55) delta += 2;
    if ((m.legitimacy ?? 58) < 58) delta += 2;
    if ((n.serona?.relation ?? 30) < 35 || (n.ostovya?.relation ?? -20) < -25) delta += 2;
    if (state.meta.turn >= 4 && a.stage === 0) delta += 2;
  } else if (arcId === 'hanedan_golgesi') {
    const man = n.mantro || {};
    if ((man.relation ?? 40) < 52) delta += 3;
    if ((m.stability ?? 56) < 56) delta += 3;
    if ((m.treasury ?? 680) < 460) delta += 2;
    if ((p.abp?.relation ?? 40) < 46) delta += 2;
    if (state.meta.turn >= 5 && a.stage === 0) delta += 2;
  }

  // Cross-arc synergy: active or high-heat linked dossiers feed tension into each other
  (def.links || []).forEach(linkId => {
    const la = state.storyArcs.arcs[linkId];
    if (!la) return;
    if (la.stage >= 1 && la.stage <= 3) delta += 1;
    if (la.heat >= 65 && la.stage < 4) delta += 1;
  });

  // Slight natural floor so active arcs don't freeze forever
  if (a.stage >= 1 && a.stage <= 2) delta = Math.max(delta, 2);
  // Oyun ilk seçimde bittiği için hiçbir dosya uykuda kalmasın
  if (a.stage < 3 && state.meta.turn >= def.minTurn) delta = Math.max(delta, 4);
  return clamp(Math.round(delta), 0, 9);
}

export function tickStoryArcsMonthly(turnLogs = []) {
  if (state.meta.tutorial?.active) return null;
  ensureStoryArcsState(state);
  const curTurn = state.meta.turn || 1;
  const curDate = formatDate(state.meta.year, state.meta.month);

  Object.values(STORY_ARC_DEFS).forEach(def => {
    const a = state.storyArcs.arcs[def.id];
    if (!a || a.stage >= 4) return;
    if (curTurn < def.minTurn) return;
    const dHeat = computeStoryArcHeatDelta(def.id);
    const prevHeat = a.heat;
    const stageHeatCap = a.stage === 0 ? 45 : (a.stage === 1 ? 74 : 100);
    a.heat = clamp(a.heat + dHeat, 0, stageHeatCap);
    if (a.stage === 0 && prevHeat < 20 && a.heat >= 20) {
      turnLogs.push({ type: 'amber', text: `${curDate} (Kulis): ${def.title} etrafında ilk fısıltılar başkent koridorlarına ulaştı.` });
    }
  });

  // Check if a story beat can trigger this month
  const noPending = !state.meta.pendingDilemma && !state.meta.dilemmaDue && !state.meta.storyBeatDue
    && !state.meta.pendingPersonalEvent && !state.meta.personalEventDue && !state.meta.gameOver;
  const turnsSinceStory = curTurn - (state.storyArcs.lastStoryTurn ?? -99);
  const turnsSinceAny = curTurn - (state.meta.lastAnyEventTurn || 0);
  if (!noPending || curTurn < 3 || turnsSinceStory < 3 || turnsSinceAny < 2) return null;

  // Pick highest-heat eligible arc that crossed its next stage threshold
  const candidates = [];
  Object.values(STORY_ARC_DEFS).forEach(def => {
    const a = state.storyArcs.arcs[def.id];
    if (!a || a.stage >= 3 || curTurn < def.minTurn) return;
    if ((curTurn - (a.lastBeatTurn ?? -99)) < 3) return;
    const nextStage = a.stage + 1;
    const threshold = nextStage === 1 ? 28 : (nextStage === 2 ? 58 : 84);
    if (a.heat >= threshold) {
      candidates.push({ arcId: def.id, targetStage: nextStage, heat: a.heat, title: def.title });
    }
  });

  if (!candidates.length) return null;
  candidates.sort((x, y) => y.heat - x.heat);
  const chosen = candidates[0];
  state.meta.storyBeatDue = { arcId: chosen.arcId, targetStage: chosen.targetStage };
  state.storyArcs.lastStoryTurn = curTurn;
  state.meta.lastAnyEventTurn = curTurn;
  return `Gizli Gündem: ${chosen.title}`;
}

const STORY_DIPLOMACY = {
  'serona_kiyi:guc': { serona: -30 }, 'serona_kiyi:anlas': { serona: 20 }, 'serona_kiyi:oylama': { serona: -10 },
  'gizli_ek:acikla': { serona: -10, ostovya: -10 }, 'hanedan_golgesi:red': { mantro: -20 }, 'hanedan_golgesi:izin': { mantro: 12 }
};

function applyStoryDiplomacy(arcId, stage, stance) {
  const date = formatDate(state.meta.year, state.meta.month);
  Object.entries(STORY_DIPLOMACY[`${arcId}:${stance}`] || {}).forEach(([id, d]) => {
    const n = state.world.nations[id];
    if (n && isNationAlive(id)) n.relation = clamp(n.relation + d, -100, 100);
  });
  const serona = state.world.nations.serona;
  if (arcId === 'serona_kiyi' && stance === 'guc' && stage >= 3 && !serona.atWar && !inTruce('serona') && isNationAlive('serona')) {
    Object.assign(serona, { atWar: true, treaties: [], relation: -100 });
    state.world.militaryDirective = { text: 'Serona cephesinde sınırlı taarruz', targetNation: 'serona', targetProvince: null, stance: 'limited' };
    pushEvent(date, 'Kıyı krizi savaşa dönüştü: Paladya ile Serona savaşta.');
    showToast('Serona ile savaş başladı!', 'rose');
    triggerGeopoliticalBacklash('serona', 'war', date);
  }
}

export function applyStoryDilemmaResolution(dilemmaObj, choice) {
  if (!dilemmaObj || !dilemmaObj.storyArcId || !STORY_ARC_DEFS[dilemmaObj.storyArcId]) return;
  ensureStoryArcsState(state);
  const arcId = dilemmaObj.storyArcId;
  const def = STORY_ARC_DEFS[arcId];
  const arc = state.storyArcs.arcs[arcId];
  const stageNum = clamp(Number(dilemmaObj.storyStage) || (arc.stage + 1), 1, 3);
  const curDate = formatDate(state.meta.year, state.meta.month);

  arc.stage = stageNum >= 3 ? 4 : stageNum;
  arc.lastBeatTurn = state.meta.turn || 1;
  arc.stance = choice.stance || arc.stance;
  arc.stanceLabel = choice.stanceLabel || arc.stanceLabel || '';
  arc.heat = stageNum >= 3 ? 100 : clamp(arc.heat + 8, 35, 82);
  if (stageNum >= 3) arc.resolvedOutcome = choice.outcome || choice.title;

  arc.history.push({
    turn: state.meta.turn || 1,
    date: curDate,
    stage: stageNum,
    title: dilemmaObj.title || def.title,
    choiceTitle: choice.title || '',
    stance: choice.stance || '',
    stanceLabel: choice.stanceLabel || '',
    outcome: choice.outcome || ''
  });

  // Apply cross-arc heat propagation (explicit from AI + structural link resonance)
  const crossApplied = [];
  const crossMap = (choice.crossHeat && typeof choice.crossHeat === 'object') ? choice.crossHeat : {};
  (def.links || []).forEach(lid => {
    const la = state.storyArcs.arcs[lid];
    const ld = STORY_ARC_DEFS[lid];
    if (!la || !ld || la.stage >= 4) return;
    const aiDelta = Number(crossMap[lid] || 0);
    const baseResonance = aiDelta !== 0 ? aiDelta : 6;
    la.heat = clamp(la.heat + baseResonance, 0, 100);
    if (baseResonance > 0) crossApplied.push(`${ld.title} (+${baseResonance})`);
    else if (baseResonance < 0) crossApplied.push(`${ld.title} (${baseResonance})`);
  });
  updateStoryDossiersBadges();
  applyStoryDiplomacy(dilemmaObj.storyArcId, dilemmaObj.storyStage, choice.stance);
}

export function getOverallApproval() {
  let weighted = 0, totalW = 0;
  VOTER_DEFS.forEach(v => {
    const w = v.share * (v.turnout || 0.7);
    weighted += (state.voters[v.id]?.happiness || 50) * w;
    totalW += w;
  });
  return Math.round(weighted / (totalW || 1));
}

export function getPopularityColor(val) {
  if (val < 40) return '#ef4444'; // Red
  if (val < 60) return '#eab308'; // Yellow
  return '#16a34a';               // Green
}

export function getPolicyBudgetImpact(pDef, val) {
  if (pDef.type === 'tax') {
    const econMult = 0.75 + state.macro.economyPower / 280000;
    const r = clamp(getPolicyNormRatio(pDef, val), 0, 1);
    // Laffer Curve: revenue rises strongly at low/mid rates, slows above 70%, peaks ~88%, slightly dips at extreme 95-100%
    const lafferFactor = r * (1.28 - 0.58 * Math.pow(r, 1.55));
    const basePart = (pDef.min || 0) * pDef.revPerUnit;
    const varPart = Math.max(0, (pDef.max || 1) - (pDef.min || 0)) * pDef.revPerUnit * lafferFactor;
    return Number(((basePart + varPart) * econMult).toFixed(1));
  }
  if (pDef.type === 'spend') return Number((-val).toFixed(1));
  if (pDef.type === 'tier') return pDef.tierCost[val] || 0;
  return 0;
}

export function getPolicyDisplayValue(pDef, val) {
  if (pDef.type === 'tax') return `%${fmtDec(val)} (+${fmtDec(getPolicyBudgetImpact(pDef, val))} M$/ay)`;
  if (pDef.type === 'spend') return `-${fmtDec(val)} M$/ay`;
  if (pDef.type === 'tier') return pDef.tiers[val] || '';
  return String(val);
}

export function formatSigned(delta, isPct = false) {
  const sign = delta > 0 ? '+' : '-';
  const absStr = fmtDec(Math.abs(delta));
  return isPct ? `${sign}%${absStr}` : `${sign}${absStr}`;
}

// Realistic Policy Impact Tiering (Flagship Pillars vs Standard vs Niche/Targeted)
export function getPolicyImpactWeight(pDef) {
  if (!pDef) return 0.9;
  if (FLAGSHIP_POLICIES.has(pDef.id)) return 1.45;
  if (NICHE_POLICIES.has(pDef.id)) return 0.45;
  return 0.95;
}

// Non-linear economic response curves:
// - Tax penalties & negative side-effects are CONVEX PARABOLIC (low tax = mild, extreme tax = steep backlash)
// - Spending benefits & positive policy effects are CONCAVE / DIMINISHING RETURNS (first funds help most, extreme funding yields less per M$)
export function evalPolicyEffectCurve(pDef, r, isBeneficialWhenRaised, isVoter = false) {
  const x = clamp(r, 0, 1);
  if (pDef.type === 'tax') {
    if (isVoter) {
      // Voter morale on taxes: very gentle at low rates, steep parabolic collapse at high/extreme rates
      return isBeneficialWhenRaised
        ? Math.pow(x, 0.68)
        : (0.12 * x + 0.88 * Math.pow(x, 2.55));
    }
    return isBeneficialWhenRaised
      ? Math.pow(x, 0.72)
      : (0.18 * x + 0.82 * Math.pow(x, 2.35));
  }
  if (pDef.type === 'spend') {
    if (isVoter) {
      // Voter morale on spending: deep cuts hurt parabolically, top-end extra spending has diminishing morale gains
      return isBeneficialWhenRaised
        ? Math.pow(x, 0.54)
        : (0.16 * x + 0.84 * Math.pow(x, 2.2));
    }
    return isBeneficialWhenRaised
      ? Math.pow(x, 0.58)
      : (0.18 * x + 0.82 * Math.pow(x, 2.1));
  }
  return isBeneficialWhenRaised
    ? Math.pow(x, 0.74)
    : (0.22 * x + 0.78 * Math.pow(x, 2.0));
}

// Exact non-linear impact calculation shared 1-to-1 by BOTH live preview and delayed execution!
export function computePolicyProjectedImpacts(pDef, fromVal, toVal, isNewEnact = false) {
  const rFrom = isNewEnact ? 0 : clamp(getPolicyNormRatio(pDef, fromVal), 0, 1);
  const rTo = isNewEnact ? Math.max(0.22, clamp(getPolicyNormRatio(pDef, toVal), 0, 1)) : clamp(getPolicyNormRatio(pDef, toVal), 0, 1);
  if (Math.abs(rTo - rFrom) < 0.0001) return [];
  const weight = getPolicyImpactWeight(pDef);
  const reverseMetrics = new Set(['inflation', 'unemployment', 'crime', 'poverty', 'energyCost', 'traffic']);
  const list = [];
  Object.entries(pDef.effects).forEach(([k, val]) => {
    const voter = VOTER_DEFS.find(x => x.id === k);
    const fac = FACTOR_NODES.find(x => x.id === k);
    const isGoodWhenRaised = reverseMetrics.has(k) ? (val < 0) : (val > 0);
    const curvedDelta = evalPolicyEffectCurve(pDef, rTo, isGoodWhenRaised, Boolean(voter)) - evalPolicyEffectCurve(pDef, rFrom, isGoodWhenRaised, Boolean(voter));

    if (voter) {
      const raw = val * curvedDelta * weight * 38.0;
      const delta = Number(clamp(raw, -42, 42).toFixed(1));
      if (Math.abs(delta) >= 0.2) list.push({ key: k, kind: 'voter', label: voter.name, delta, fmt: formatSigned(delta, true), good: delta > 0 });
    } else if (k === 'militaryScale') {
      const raw = val * curvedDelta * weight * 16500;
      const delta = Math.round(clamp(raw, -22000, 22000));
      if (Math.abs(delta) >= 50) list.push({ key: k, kind: 'mil', label: 'Ordu Gücü', delta, fmt: `${delta > 0 ? '+' : '-'}${fmtNum(Math.abs(delta))}`, good: delta > 0 });
    } else if (k in state.macro) {
      let scale = 18.0, cap = 19.0;
      if (k === 'gdpGrowth') { scale = 38.0; cap = 2.8; }
      else if (k === 'inflation') { scale = 26.0; cap = 4.5; }
      else if (k === 'unemployment') { scale = 32.0; cap = 3.5; }
      else if (k === 'stability' || k === 'legitimacy' || k === 'prestige') { scale = 13.5; cap = 12.0; }
      const raw = val * curvedDelta * weight * scale;
      const delta = Number(clamp(raw, -cap, cap).toFixed(1));
      const label = fac ? fac.label : ({ stability:'İstikrar', legitimacy:'Meşruiyet', prestige:'İtibar' }[k] || k);
      const reverseGood = reverseMetrics.has(k);
      const isPct = ['gdpGrowth', 'inflation', 'unemployment', 'crime', 'poverty', 'traffic', 'stability', 'legitimacy'].includes(k);
      if (Math.abs(delta) >= 0.1) list.push({ key: k, kind: 'macro', label, delta, fmt: formatSigned(delta, isPct), good: reverseGood ? delta < 0 : delta > 0 });
    }
  });
  return list;
}

export function getPolicyShortBadge(pDef, val) {
  if (pDef.type === 'tax') return `%${fmtDec(val)}`;
  if (pDef.type === 'spend') return `-${fmtDec(val)}M`;
  if (pDef.type === 'tier') return (pDef.tiers[val] || '').split(' ')[0];
  return '';
}

export function getPolicyNormRatio(pDef, val) {
  if (pDef.type === 'tier') return val / Math.max(1, pDef.tiers.length - 1);
  return (val - pDef.min) / Math.max(0.1, pDef.max - pDef.min);
}

export function calcBudgetBreakdown() {
  let income = 205; // base customs, state enterprises & tariffs
  let expense = 24; // base state administration
  const evasionSev = state.crises?.tax_evasion?.severity || 0;
  const bmSev = state.crises?.black_market?.severity || 0;
  const taxLossMult = clamp(1 - (evasionSev >= 6 ? evasionSev * 0.0042 : 0) - (bmSev >= 8 ? bmSev * 0.0024 : 0), 0.42, 1);
  POLICY_DEFS.forEach(p => {
    const st = state.policies[p.id];
    if (!st || !st.active) return;
    let imp = getPolicyBudgetImpact(p, st.value);
    if (p.type === 'tax' && imp > 0) imp = imp * taxLossMult;
    if (imp >= 0) income += imp; else expense += Math.abs(imp);
  });
  let activeWarsCnt = 0;
  Object.entries(state.world.nations).forEach(([nid, n]) => {
    const alive = PROVINCE_DEFS.some(p => state.world.provinces[p.id]?.controller === nid);
    if (!alive) return;
    if (n.treaties.includes('trade')) income += 16;
    if (n.treaties.includes('energy')) income += 10;
    if (n.atWar) activeWarsCnt += 1;
    if (n.sanctionedPlayer) income = Math.max(40, income - 18);
  });
  if (activeWarsCnt > 0) {
    // Parabolic multi-front war & logistics cost
    expense += Math.round(42 * Math.pow(activeWarsCnt, 1.45));
  }
  PROVINCE_DEFS.forEach(p => {
    const pSt = state.world.provinces[p.id];
    if (p.owner !== 'player' && pSt?.controller === 'player') {
      if ((pSt.resistance || 0) > 15) {
        expense += Math.round(pSt.resistance * 0.22);
      } else {
        // Pacified / assimilated province contributes real tax & industry revenue
        income += Math.round((pSt.ind || 50) * 0.22 + (pSt.pop || 2) * 3.5);
      }
    }
  });
  if (state.macro.treasury < 0) {
    expense += Math.round(Math.abs(state.macro.treasury) * 0.035);
  }
  expense += state.espionage.upgrades.length * 8;
  income += investmentIncomeTotal();
  return { income: Math.round(income), expense: Math.round(expense), net: Math.round(income - expense) };
}

export function isNationAlive(nId) {
  if (nId === 'player') return true;
  return PROVINCE_DEFS.some(p => state.world.provinces[p.id]?.controller === nId);
}

export function isActiveCapital(pDef) {
  return Boolean(pDef && pDef.capital && state.world.provinces[pDef.id]?.controller === pDef.owner);
}

export function getMaxManpower() {
  const corePop = PROVINCE_DEFS.reduce((sum, p) => {
    const pSt = state.world.provinces[p.id];
    if (pSt?.controller === 'player' && (p.owner === 'player' || (pSt.resistance || 0) <= 15)) {
      return sum + (pSt.pop || 2);
    }
    return sum;
  }, 0);
  const conVal = state.policies.national_service?.active ? (state.policies.national_service.value || 0) : 0;
  return Math.round(corePop * 5200 + conVal * 15000);
}

export function getPendingRecruitTotal() {
  return (state.world.pendingRecruits || []).reduce((s, r) => s + (r.amount || 0), 0);
}

export function triggerGeopoliticalBacklash(targetId, kind, curDate, turnLogs = null) {
  const tDef = NATION_DEFS[targetId];
  const tSt = state.world.nations[targetId];
  if (!tDef || !tSt) return;
  const logOut = (type, text) => {
    pushEvent(curDate, text);
    if (Array.isArray(turnLogs)) turnLogs.push({ type, text });
  };

  if (kind === 'war') {
    const provoked = Boolean(tSt.hadUltimatum);
    const threatAdd = provoked ? 10 : 24;
    state.world.threat = clamp(Number(((state.world.threat || 0) + threatAdd).toFixed(1)), 0, 100);
    tSt.hadUltimatum = false;

    // Domestic polarization on war declaration
    if (!provoked) {
      if (state.voters.patriots) state.voters.patriots.happiness = clamp(state.voters.patriots.happiness + 8, 5, 98);
      if (state.voters.liberals) state.voters.liberals.happiness = clamp(state.voters.liberals.happiness - 14, 5, 98);
      if (state.voters.youth) state.voters.youth.happiness = clamp(state.voters.youth.happiness - 12, 5, 98);
      if (state.voters.socialists) state.voters.socialists.happiness = clamp(state.voters.socialists.happiness - 10, 5, 98);
      if (state.parliament.parties.mbc) state.parliament.parties.mbc.relation = clamp(state.parliament.parties.mbc.relation + 8, 0, 100);
      if (state.parliament.parties.lib) state.parliament.parties.lib.relation = clamp(state.parliament.parties.lib.relation - 16, 0, 100);
      if (state.parliament.parties.abp) state.parliament.parties.abp.relation = clamp(state.parliament.parties.abp.relation - 6, 0, 100);
      if (state.parliament.parties.hsb) state.parliament.parties.hsb.relation = clamp(state.parliament.parties.hsb.relation - 12, 0, 100);
    }

    // Neighbor diplomatic shock
    const targetAdjNations = new Set();
    PROVINCE_DEFS.filter(p => p.owner === targetId).forEach(p => {
      p.adj.forEach(aid => {
        const ctrl = state.world.provinces[aid]?.controller;
        if (ctrl && ctrl !== 'player' && ctrl !== targetId) targetAdjNations.add(ctrl);
      });
    });

    const broken = [];
    Object.entries(state.world.nations).forEach(([nid, nSt]) => {
      if (nid === targetId || !isNationAlive(nid)) return;
      const near = targetAdjNations.has(nid);
      const drop = (provoked ? 6 : 15) + (near ? 12 : 0) + (nid === 'serona' || nid === 'mantro' ? 6 : 0);
      nSt.relation = clamp(nSt.relation - drop, -100, 100);
      if (nSt.relation < -15 && (nSt.treaties.includes('alliance') || nSt.treaties.includes('nap'))) {
        nSt.treaties = nSt.treaties.filter(t => t !== 'alliance' && t !== 'nap');
        broken.push(NATION_DEFS[nid].name);
      }
    });
    if (broken.length) {
      logOut('rose', `${curDate} (Tepki): ${broken.join(', ')} saldırganlık gerekçesiyle Paladya ile güvenlik paktlarını feshetti!`);
    }

    // If target is in Anti-Paladya Coalition, all coalition members join the war!
    if ((state.world.coalition || []).includes(targetId)) {
      const allies = state.world.coalition.filter(cid => cid !== targetId && isNationAlive(cid) && !state.world.nations[cid].atWar && !inTruce(cid));
      if (allies.length) {
        allies.forEach(cid => {
          const cSt = state.world.nations[cid];
          cSt.atWar = true; cSt.treaties = []; cSt.relation = -100; cSt.sanctionedPlayer = true;
        });
        logOut('rose', `${curDate} (Koalisyon Savaşı): Savunma Koalisyonu devreye girdi! ${allies.map(c => NATION_DEFS[c].name).join(', ')} Paladya'ya savaş ilan etti!`);
        showToast('Karşı Koalisyon savaşa girdi!', 'rose');
      }
    }
  } else if (kind === 'capture') {
    state.world.threat = clamp(Number(((state.world.threat || 0) + 6).toFixed(1)), 0, 100);
    Object.entries(state.world.nations).forEach(([nid, nSt]) => {
      if (nid === targetId || !isNationAlive(nid)) return;
      nSt.relation = clamp(nSt.relation - 5, -100, 100);
    });
  } else if (kind === 'annex') {
    state.world.threat = clamp(Number(((state.world.threat || 0) + 28).toFixed(1)), 0, 100);
    state.world.coalition = (state.world.coalition || []).filter(cid => cid !== targetId && isNationAlive(cid));
    state.macro.legitimacy = clamp(state.macro.legitimacy - 6, 5, 100);
    if (state.voters.patriots) state.voters.patriots.happiness = clamp(state.voters.patriots.happiness + 6, 5, 98);
    if (state.voters.liberals) state.voters.liberals.happiness = clamp(state.voters.liberals.happiness - 10, 5, 98);
    if (state.voters.youth) state.voters.youth.happiness = clamp(state.voters.youth.happiness - 8, 5, 98);

    const newSanctions = [];
    const newCoalition = [];
    Object.entries(state.world.nations).forEach(([nid, nSt]) => {
      if (nid === targetId || !isNationAlive(nid)) return;
      const drop = (nid === 'ostovya' || nid === 'serona' || nid === 'mantro') ? 34 : 24;
      nSt.relation = clamp(nSt.relation - drop, -100, 100);
      if (nSt.relation <= -25) {
        nSt.treaties = nSt.treaties.filter(t => !['trade', 'energy', 'nap', 'alliance'].includes(t));
      }
      if (nSt.relation <= -25 && !nSt.sanctionedPlayer) {
        nSt.sanctionedPlayer = true;
        newSanctions.push(NATION_DEFS[nid].name);
      }
      if (state.world.threat >= 40 && nSt.relation <= -20 && !state.world.coalition.includes(nid)) {
        state.world.coalition.push(nid);
        newCoalition.push(NATION_DEFS[nid].name);
      }
    });

    if (newSanctions.length) {
      logOut('rose', `${curDate} (Yaptırım Dalgası): ${tDef.name} ilhakı sonrası ${newSanctions.join(', ')} Paladya'ya ekonomik ambargo başlattı!`);
    }
    if (newCoalition.length) {
      logOut('rose', `${curDate} (Karşı Koalisyon): Paladya'nın genişlemesine karşı ${newCoalition.join(', ')} ortak savunma koalisyonu kurdu!`);
    }
  }
}

export function ensureFinanceHistory() {
  if (Array.isArray(state.financeHistory) && state.financeHistory.length >= 2) return state.financeHistory;
  const b = calcBudgetBreakdown();
  const t = state.macro.treasury;
  const seed = [];
  for (let k = 5; k >= 0; k--) {
    const mIdx = (state.meta.month - 1 - k + 12) % 12;
    const yr = state.meta.year - (state.meta.month - 1 - k < 0 ? 1 : 0);
    const inc = Math.max(80, Math.round(b.income - k * 6 + (k % 2 ? 4 : -3)));
    const exp = Math.max(60, Math.round(b.expense - k * 4 + (k % 2 ? -2 : 5)));
    seed.push({
      label: `${MONTHS_SHORT[mIdx]} ${String(yr).slice(-2)}`,
      income: k === 0 ? b.income : inc,
      expense: k === 0 ? b.expense : exp,
      net: k === 0 ? b.net : (inc - exp),
      treasury: Math.round(t - k * (b.net * 0.85)),
      inflation: Number((state.macro.inflation - k * 0.2).toFixed(1)),
      gdp: Number((state.macro.gdpGrowth - k * 0.1).toFixed(1))
    });
  }
  state.financeHistory = seed;
  return seed;
}

export function calcDetailedBudget() {
  const expenses = [];
  const incomes = [];
  const sectorMap = {};
  SECTORS.forEach(s => { sectorMap[s.id] = { id: s.id, name: s.name, expense: 0, income: 0 }; });
  sectorMap.other = { id: 'other', name: 'Devlet, Savaş & İstihbarat', expense: 0, income: 0 };

  incomes.push({ id: '_base_inc', policyId: null, label: 'Kamu İktisadi & Temel Gümrük', cat: 'other', amount: 205 });
  expenses.push({ id: '_base_adm', policyId: null, label: 'Devlet İdaresi & Bürokrasisi', cat: 'other', amount: 24 });
  sectorMap.other.expense += 24;
  sectorMap.other.income += 205;

  POLICY_DEFS.forEach(p => {
    const st = state.policies[p.id];
    if (!st || !st.active) return;
    const imp = Math.round(getPolicyBudgetImpact(p, st.value));
    if (imp > 0) {
      incomes.push({ id: p.id, policyId: p.id, label: p.name, cat: p.cat, amount: imp });
      if (sectorMap[p.cat]) sectorMap[p.cat].income += imp;
    } else if (imp < 0) {
      const abs = Math.abs(imp);
      expenses.push({ id: p.id, policyId: p.id, label: p.name, cat: p.cat, amount: abs });
      if (sectorMap[p.cat]) sectorMap[p.cat].expense += abs;
    }
  });

  let treatyInc = 0, warExp = 0, activeWarsCnt = 0, sanctionLoss = 0, occExp = 0, conqueredInc = 0;
  Object.entries(state.world.nations).forEach(([nid, n]) => {
    if (!isNationAlive(nid)) return;
    if (n.treaties.includes('trade')) treatyInc += 16;
    if (n.treaties.includes('energy')) treatyInc += 10;
    if (n.atWar) activeWarsCnt += 1;
    if (n.sanctionedPlayer) sanctionLoss += 18;
  });
  if (activeWarsCnt > 0) warExp = Math.round(42 * Math.pow(activeWarsCnt, 1.45));
  PROVINCE_DEFS.forEach(p => {
    const pSt = state.world.provinces[p.id];
    if (p.owner !== 'player' && pSt?.controller === 'player') {
      if ((pSt.resistance || 0) > 15) occExp += Math.round(pSt.resistance * 0.22);
      else conqueredInc += Math.round((pSt.ind || 50) * 0.22 + (pSt.pop || 2) * 3.5);
    }
  });
  if (conqueredInc > 0) {
    incomes.push({ id: '_conquered_inc', policyId: null, label: 'Asimile Eyalet Geliri', cat: 'other', amount: conqueredInc });
    sectorMap.other.income += conqueredInc;
  }
  if (treatyInc > 0) {
    incomes.push({ id: '_treaties', policyId: null, label: 'Ticaret & Enerji Anlaşmaları', cat: 'other', amount: treatyInc });
    sectorMap.other.income += treatyInc;
  }
  if (sanctionLoss > 0) {
    expenses.push({ id: '_sanctions', policyId: null, label: 'Uluslararası Ambargo Kaybı', cat: 'other', amount: sanctionLoss });
    sectorMap.other.expense += sanctionLoss;
  }
  if (occExp > 0) {
    expenses.push({ id: '_occupation', policyId: null, label: 'İşgal & Partizan Güvenliği', cat: 'other', amount: occExp });
    sectorMap.other.expense += occExp;
  }
  if (state.macro.treasury < 0) {
    const debtInt = Math.round(Math.abs(state.macro.treasury) * 0.035);
    if (debtInt > 0) {
      expenses.push({ id: '_debt_interest', policyId: null, label: 'Borç Faiz Ödemesi', cat: 'other', amount: debtInt });
      sectorMap.other.expense += debtInt;
    }
  }
  if (warExp > 0) {
    expenses.push({ id: '_war', policyId: null, label: 'Aktif Cephe & Savaş Giderleri', cat: 'other', amount: warExp });
    sectorMap.other.expense += warExp;
  }
  const espExp = state.espionage.upgrades.length * 8;
  if (espExp > 0) {
    expenses.push({ id: '_esp', policyId: null, label: 'İstihbarat Operasyon Bütçesi', cat: 'other', amount: espExp });
    sectorMap.other.expense += espExp;
  }

  expenses.sort((a, b) => b.amount - a.amount);
  investmentIncomes().forEach(r => {
    incomes.push(r);
    if (sectorMap[r.cat]) sectorMap[r.cat].income += r.amount;
  });
  incomes.sort((a, b) => b.amount - a.amount);
  const totalExp = expenses.reduce((s, x) => s + x.amount, 0) || 1;
  const totalInc = incomes.reduce((s, x) => s + x.amount, 0) || 1;
  const sectors = Object.values(sectorMap).filter(s => s.expense > 0).sort((a, b) => b.expense - a.expense);
  return { expenses, incomes, totalExp, totalInc, net: totalInc - totalExp, sectors };
}

export function calcMonthlySPGain() {
  const app = getOverallApproval();
  const seats = state.parliament.parties.krp.seats;
  const leg = state.macro.legitimacy;
  const stab = state.macro.stability;
  const stress = state.personal?.stress ?? 38;
  const health = state.personal?.health ?? 82;
  let gain = 2.4;
  gain += (app / 100) * 2.0;
  gain += seats >= 101 ? 1.3 : (seats / 100) * 0.7;
  gain += (leg / 100) * 1.0;
  if (stab < 35) gain -= 0.8;
  if (stress >= 80) gain -= 1.0;
  if (health < 40) gain -= 0.5;
  return clamp(Math.round(gain), 2, 8);
}

export function getCurrentEraAct() {
  const y = state.meta.year || 1974;
  if (y <= 1978) return { num: 'I. Perde', title: 'Emanet ve Hayatta Kalma (1974–1978)', desc: 'Demirhan sonrası petrol şokunu atlatıp 1978 seçiminde kendi meşruiyetini kazanma dönemi.' };
  if (y <= 1986) return { num: 'II. Perde', title: 'İç Deniz Satrancı (1979–1986)', desc: 'Bölgesel bloklaşma, Cerpi dengesi ve enerji koridoru mücadelesi.' };
  if (y <= 1994) return { num: 'III. Perde', title: 'Modernleşme ve Rejim Sınavı (1987–1994)', desc: 'Teknolojik dönüşüm, yeni kuşak ve demokratikleşme ya da güçlü otorite seçimi.' };
  if (y <= 2000) return { num: 'IV. Perde', title: 'Yüzyılın Mirası (1995–2000)', desc: 'Paladya\'nın 21. yüzyıla hangi kimlik ve güçle gireceğini belirleyen son dönemeç.' };
  return { num: 'V. Perde', title: 'Yeni Yüzyıl (2000 Sonrası)', desc: 'Paladya Cumhuriyeti 21. yüzyılda kendi yolunu çiziyor.' };
}

export function getPresidentBioSummary(includeWorldNotes = true) {
  const bio = state.meta.bio || { name: 'Kemal Soylu', traits: [], oath: 'Demirhan\'ın İzinden' };
  const era = getCurrentEraAct();
  const traitsStr = (bio.traits || []).map(t => `${t.year} ${t.label}`).join('; ');
  const baseBio = `Cumhurbaşkanı: ${bio.name || 'Kemal Soylu'} (Palas döneminde eğitim almış, genç yaşta Cumhuriyet bürokrasisinde hızla yükselmiş; Tuğgeneral/Kurucu Cumhurbaşkanı Demirhan\'ın ani kalp kriziyle vefatı sonrası göreve geldi) | Yemin Vaadi: ${bio.oath || 'Belirtilmedi'} | Hayat Geçmişi: ${traitsStr || 'Palas dönemi eğitimi ve hızlı Cumhuriyet bürokrasisi yükselişi'} | Tarihsel Dönem: ${era.num} - ${era.title}`;
  if (!includeWorldNotes) return baseBio;
  return `${baseBio}
- Bayrak: Paladya Cumhuriyeti'nin bayrağı kızıl zemin üzerinde yatay yukarı bakan mavi hilal ve hemen üstünde yeşil 8 köşeli yıldız taşır.
- 1956 Kırılması (Nedensellik): Hazineyi kurutan Serona ticaret imtiyazları ve saray içi muhalefetle köşeye sıkışan yaşlı Palas Kralı, otoritesini kurtarmak için gözü kara bir kumara girişti.
- 1961–1962 Kurtuluş Savaşı (Nedensellik): Ostovya ile Serona'nın geçici ittifakı ganimet ve boğaz paylaşımında çatırdarken, Tuğgeneral Demirhan bu çatlağı fırsat bilip 1 yıllık savaşla toprakların çoğunu kurtardı (yalnız dar batı kıyı şeridi Serona'da kaldı).
- 1974 Kırılganlığı & HSB: Henüz 12 yaşında, kurumları tam oturmamış bir Soğuk Savaş cumhuriyeti. 1961 işgalinin gölgesine rağmen limanlarda ve fabrikalarda Ostovya'ya göz kırpan sosyalist bir damar (HSB, 18 sandalye) büyümektedir.
- Demirhan'ın Ölümü: Kurucu Demirhan tam meclis çoğunluğu kıl payı kaybedilmişken resmî raporlara göre ansızın kalp krizinden öldü; başkent kulislerinde bu ani ölümün şüpheli olduğuna dair fısıltılar dolaşmaktadır.`;
}

export function sanitizeDilemmaEffects(raw) {
  const ef = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  const num = (k, lo, hi, dec = 0) => {
    const v = Number(ef[k]);
    if (!Number.isFinite(v) || v === 0) return;
    const c = clamp(v, lo, hi);
    out[k] = dec > 0 ? Number(c.toFixed(dec)) : Math.round(c);
  };
  num('treasury', -220, 260, 0);
  num('stability', -12, 10, 0);
  num('legitimacy', -12, 10, 0);
  num('prestige', -10, 10, 0);
  num('inflation', -2.5, 2.5, 1);
  num('unemployment', -1.5, 1.5, 1);
  num('gdpGrowth', -1.2, 1.0, 1);
  num('energyCost', -10, 10, 0);
  num('industry', -8, 8, 0);
  num('tech', -1.0, 4.0, 1);
  num('sp', -5, 5, 0);
  num('military', -6000, 6000, 0);
  num('armyOrg', -10, 10, 0);
  num('threat', -10, 12, 0);
  num('parliament', -15, 15, 0);
  if (ef.voters && typeof ef.voters === 'object') {
    const vOut = {};
    Object.entries(ef.voters).forEach(([vid, val]) => {
      const n = Math.round(Number(val));
      if (state.voters[vid] && Number.isFinite(n) && n !== 0) vOut[vid] = clamp(n, -15, 12);
    });
    if (Object.keys(vOut).length) out.voters = vOut;
  }
  if (ef.nations && typeof ef.nations === 'object') {
    const nOut = {};
    Object.entries(ef.nations).forEach(([nid, val]) => {
      const n = Math.round(Number(val));
      if (state.world.nations[nid] && isNationAlive(nid) && Number.isFinite(n) && n !== 0) nOut[nid] = clamp(n, -22, 18);
    });
    if (Object.keys(nOut).length) out.nations = nOut;
  }
  return out;
}

export function applyDilemmaEffects(s, rawEf) {
  const ef = sanitizeDilemmaEffects(rawEf);
  if (ef.treasury) s.macro.treasury = Math.round(s.macro.treasury + ef.treasury);
  if (ef.stability) s.macro.stability = clamp(Math.round(s.macro.stability + ef.stability), 10, 100);
  if (ef.legitimacy) s.macro.legitimacy = clamp(Math.round(s.macro.legitimacy + ef.legitimacy), 10, 100);
  if (ef.prestige) s.macro.prestige = clamp(Math.round(s.macro.prestige + ef.prestige), 5, 100);
  if (ef.inflation) s.macro.inflation = clamp(Number((s.macro.inflation + ef.inflation).toFixed(1)), 1.5, 45);
  if (ef.unemployment) s.macro.unemployment = clamp(Number((s.macro.unemployment + ef.unemployment).toFixed(1)), 2.5, 30);
  if (ef.gdpGrowth) s.macro.gdpGrowth = clamp(Number((s.macro.gdpGrowth + ef.gdpGrowth).toFixed(1)), -6, 9.5);
  if (ef.energyCost) s.macro.energyCost = clamp(Math.round(s.macro.energyCost + ef.energyCost), 10, 100);
  if (ef.industry) s.macro.industry = clamp(Math.round(s.macro.industry + ef.industry), 10, 100);
  if (ef.tech) s.macro.tech = clamp(Number(((s.macro.tech || 46) + ef.tech).toFixed(2)), 10, 100);
  if (ef.sp) s.macro.politicalCapital = clamp(Math.round(s.macro.politicalCapital + ef.sp), 0, 30);
  if (ef.military) s.macro.militaryPower = Math.max(12000, Math.round(s.macro.militaryPower + ef.military));
  if (ef.armyOrg) s.macro.armyOrg = clamp(Math.round((s.macro.armyOrg ?? 90) + ef.armyOrg), 20, 100);
  if (ef.threat) s.world.threat = clamp(Math.round((s.world.threat || 0) + ef.threat), 0, 100);
  if (ef.parliament) {
    Object.values(s.parliament.parties).forEach(pt => { pt.relation = clamp(pt.relation + ef.parliament, -100, 100); });
  }
  if (ef.voters) {
    Object.entries(ef.voters).forEach(([vid, d]) => {
      if (s.voters[vid]) s.voters[vid].happiness = clamp(Math.round(s.voters[vid].happiness + d), 5, 98);
    });
  }
  if (ef.nations) {
    Object.entries(ef.nations).forEach(([nid, d]) => {
      if (s.world.nations[nid] && isNationAlive(nid)) {
        s.world.nations[nid].relation = clamp(Math.round(s.world.nations[nid].relation + d), -100, 100);
      }
    });
  }
}

export function getPersonalStateSummary() {
  const p = state.personal || { birthYear: 1932, stress: 38, health: 82, familyBond: 68, savings: 22, traits: [] };
  const age = state.meta.year - (p.birthYear || 1932);
  const traitsStr = (p.traits || []).length ? p.traits.join(', ') : 'Henüz belirginleşmedi';
  return `Yaş:${age}, Stres:%${Math.round(p.stress)}, Sağlık:%${Math.round(p.health)}, Aile Bağı:%${Math.round(p.familyBond)}, Kişisel Özellikler:[${traitsStr}]`;
}

export function buildPersonalEpilogueText() {
  const p = state.personal || { stress: 40, health: 80, familyBond: 65, traits: [] };
  const name = state.meta.bio?.name || 'Cumhurbaşkanı';
  const spouse = p.spouseName || 'Selin';
  const child = p.childName || 'Deniz';
  const traits = (p.traits || []).slice(0, 4);
  let line = '';
  if (p.familyBond >= 72 && p.stress <= 55) {
    line = `${name}, en çalkantılı devlet yıllarında bile ${spouse} ve ${child} ile kurduğu sıcak bağı koruyarak hem devlet adamlığı hem de insanî dengesiyle hatırlandı.`;
  } else if (p.familyBond < 45) {
    line = `${name}, ömrünün en verimli yıllarını devletin yüküne adarken Köşk'teki ev hayatı sessizleşti; tarih onu kudretli ama ailesine hasret bir lider olarak yazdı.`;
  } else if (p.stress >= 72 || p.health < 45) {
    line = `Yıllar süren krizlerin ve uykusuz gecelerin izi ${name}'nin sağlığında derinleşti; yine de görevini son ana kadar bırakmayan fedakâr bir lider olarak anıldı.`;
  } else {
    line = `${name}, devlet işlerinin ağırlığıyla özel hayatı arasında mütevazı bir denge kurarak Palas'ta iz bırakan bir dönem yaşadı.`;
  }
  if (traits.length) line += ` Kişisel mirası şu izlerle anıldı: ${traits.join(', ')}.`;
  return line;
}

export function applyCabinetOption(dossierId, optIdx, overrides = {}) {
  const dossiers = state.cabinetAgenda?.dossiers || [];
  const dIdx = dossiers.findIndex(d => d.id === dossierId);
  if (dIdx < 0) return;
  const dos = dossiers[dIdx];
  const opt = dos.options?.[optIdx];
  if (!opt) return;

  if (state.macro.politicalCapital < opt.spCost) {
    showToast(`Bu karar için ${opt.spCost} SP gerekli!`, 'rose');
    return;
  }

  sfxClick();
  state.meta.inactionMonths = 0;
  state.macro.politicalCapital -= opt.spCost;

  let sentToParl = 0;
  (opt.policyChanges || []).forEach(pc => {
    const p = POLICY_DEFS.find(x => x.id === pc.id);
    const st = p ? state.policies[p.id] : null;
    if (!p || !st) return;
    const base = st.active ? st.value : (p.type === 'tier' ? 0 : p.defaultVal);
    const minV = p.type === 'tier' ? 0 : p.min;
    const maxV = p.type === 'tier' ? p.tiers.length - 1 : p.max;
    const stepV = p.type === 'tier' ? 1 : p.step;
    let target = clamp(base + pc.delta, minV, maxV);
    target = Math.round(target / stepV) * stepV;
    target = clamp(Number(target.toFixed(1)), minV, maxV);
    if (overrides[p.id] !== undefined) {
      target = overrides[p.id];
      if (st.active && target === st.value) return;
    } else if (st.active && target === st.value) {
      target = clamp(st.value + (pc.delta > 0 ? stepV : -stepV), minV, maxV);
    }
    if (p.track === 'parliament') {
      st.pendingValue = target;
      st.pendingAction = st.active ? 'update' : 'enact';
      state.parliament.pendingBills = state.parliament.pendingBills.filter(b => !(b.changes.length === 1 && b.changes[0].policyId === p.id));
      state.parliament.pendingBills.push({
        id: 'bill_' + Date.now() + '_' + p.id,
        title: `${p.name} (${getPolicyShortBadge(p, st.active ? st.value : minV)} → ${getPolicyShortBadge(p, target)})`,
        changes: [{ policyId: p.id, policyName: p.name, fromValue: st.active ? st.value : minV, targetValue: target, action: st.active ? 'update' : 'enact' }]
      });
      sentToParl++;
    } else {
      const oldV = st.active ? st.value : minV;
      st.active = true;
      st.value = target;
      queuePolicyEffect(p.id, oldV, target);
    }
  });

  const ef = opt.effects || {};
  if (ef.treasury) state.macro.treasury += ef.treasury;
  if (ef.stability) state.macro.stability = clamp(state.macro.stability + ef.stability, 5, 100);
  if (ef.legitimacy) state.macro.legitimacy = clamp(state.macro.legitimacy + ef.legitimacy, 5, 100);
  if (ef.prestige) state.macro.prestige = clamp(state.macro.prestige + ef.prestige, 0, 100);
  (opt.voters || []).forEach(v => {
    if (state.voters[v.id]) state.voters[v.id].happiness = clamp(state.voters[v.id].happiness + v.delta, 5, 98);
  });

  state.cabinetAgenda.dossiers.splice(dIdx, 1);
  state.cabinetAgenda.history = [...(state.cabinetAgenda.history || []).slice(-12), dos.title];
  pushEvent(formatDate(state.meta.year, state.meta.month), `${dos.ministry} — ${dos.title}: ${opt.outcome}`);

  if (state.cabinetAgenda.dossiers.length > 0) {
    ui.selectedDossierId = state.cabinetAgenda.dossiers[0].id;
    ui.ledgerRightMode = 'dossier';
  } else {
    ui.selectedDossierId = null;
    ui.ledgerRightMode = 'overview';
  }

  saveState();
  showToast(sentToParl > 0 ? `İmzalandı (${sentToParl} yasa Meclis gündemine eklendi).` : opt.outcome, sentToParl > 0 ? 'amber' : 'emerald');
  renderAll();
}

export function estimateBillVotes(bill) {
  let yes = 0;
  const disc = state.parliament?.discipline ?? 78;
  const coalId = state.parliament?.coalitionPartner || null;
  PARTY_DEFS.forEach(pDef => {
    const pSt = state.parliament.parties[pDef.id];
    let score = (pSt.relation - 45) * 0.9;
    bill.changes.forEach(ch => {
      const polDef = POLICY_DEFS.find(x => x.id === ch.policyId);
      if (!polDef) return;
      const dir = ch.targetValue >= ch.fromValue ? 1 : -1;
      score += (polDef.partyBias[pDef.id] || 0) * dir * 40;
    });
    if (pDef.id === 'krp') {
      score += 35 + (disc - 75) * 0.9;
    } else if (coalId && pDef.id === coalId) {
      score += 28;
    }
    score += (pSt.lobbyBonus || 0) * 1.4;
    const ratio = clamp((score + 50) / 100, 0.04, 0.98);
    yes += Math.round(pSt.seats * ratio);
  });
  return { yes, no: 200 - yes, passed: yes >= 101 };
}

export function queuePolicyEffect(policyId, fromVal, toVal, isNewEnact = false) {
  const pDef = POLICY_DEFS.find(x => x.id === policyId);
  if (!pDef || (!isNewEnact && fromVal === toVal)) return;
  const normDelta = isNewEnact
    ? Math.max(0.25, getPolicyNormRatio(pDef, toVal))
    : (getPolicyNormRatio(pDef, toVal) - getPolicyNormRatio(pDef, fromVal));
  state.delayQueue.push({
    kind: 'policy', policyId, label: pDef.name, fromVal, toVal, isNewEnact, normDelta, monthsLeft: pDef.delay
  });
}

export function queueGradualTreatyEffect(label, statKey, perMonthDelta, totalMonths) {
  state.delayQueue.push({
    kind: 'gradual', label, statKey, perMonthDelta, monthsLeft: totalMonths
  });
}

export function pushEvent(date, text) {
  state.history.recentEvents.unshift({ date, text });
  if (state.history.recentEvents.length > 28) state.history.recentEvents.pop();
}

export function compressAnnualHistory() {
  if (state.history.recentEvents.length < 3) return;
  const py = state.meta.year - 1;
  const sample = state.history.recentEvents.slice(0, 4).map(e => e.text).join(' ');
  state.history.archivedSummaries.unshift({
    year: py,
    summary: `${py} Özeti: Hazine ${fmtNum(state.macro.treasury)} M$, Enflasyon %${state.macro.inflation}, Ordu ${fmtNum(state.macro.militaryPower)}. ${sample.slice(0, 190)}...`
  });
}

const HARDSHIPS = [
  ['Orta Anadolu tipi bir deprem iç vilayetleri vurdu', { treasury: -35, stability: -4 }],
  ['Kuraklık tahıl hasadını düşürdü', { treasury: -18, inflation: 2.2, stability: -2 }],
  ['Liman işçileri greve gitti, ihracat aksadı', { treasury: -20, gdpGrowth: -0.6 }],
  ['Dünya petrol fiyatları sıçradı', { treasury: -25, inflation: 2.5 }],
  ['Sel köprüleri ve tarım arazilerini tahrip etti', { treasury: -25, stability: -3 }],
  ['Maden ocağında göçük ülkeyi yasa boğdu', { stability: -4, legitimacy: -4 }],
  ['Ağır bir grip salgını üretimi yavaşlattı', { treasury: -15, gdpGrowth: -0.5, stability: -2 }],
  ['Döviz piyasasında spekülasyon dalgası başladı', { treasury: -18, inflation: 1.6 }],
  ['Ana elektrik santralinde arıza: sanayide kesintiler', { gdpGrowth: -0.8, stability: -3 }],
  ['Sınırda büyük bir kaçakçılık ağı ortaya çıktı', { treasury: -20, legitimacy: -4 }],
  ['Üniversitelerde harç ve yurt protestoları büyüdü', { stability: -5 }],
  ['Büyük bir fabrika iflas etti, binlerce işçi açıkta', { gdpGrowth: -0.5, stability: -4, treasury: -20 }]
];

const LOCAL_HARDSHIPS = new Set([0, 1, 2, 4, 5, 6, 8, 9, 10, 11]);

// 2-3 ayda bir olumsuz olay
function runHardship(turnLogs) {
  if (state.meta.tutorial?.active) return;
  const m = state.meta;
  if (m.nextHardshipTurn == null) m.nextHardshipTurn = m.turn + 2;
  // Müdahale edilmeyen vilayetler istikrarı aşındırır
  const open = Object.values(state.world.provinces).filter(p => p.disaster && p.controller === 'player').length;
  if (open) state.macro.stability = clamp(state.macro.stability - Math.min(3, open), 5, 100);
  if (m.turn < m.nextHardshipTurn) return;
  const recent = m.recentHardships || [];
  const pool = HARDSHIPS.map((_, i) => i).filter(i => !recent.includes(i));
  const i = pool[Math.floor(Math.random() * pool.length)];
  const [title, ef] = HARDSHIPS[i];
  if (ef.treasury) ef.treasury = Math.round(ef.treasury);
Object.entries(ef).forEach(([k, v]) => { state.macro[k] = Number(((state.macro[k] || 0) + v).toFixed(1)); });
  m.recentHardships = [...recent, i].slice(-6);
  m.nextHardshipTurn = m.turn + 2 + Math.floor(Math.random() * 2);
  const names = { treasury: 'Hazine', inflation: 'Enflasyon', stability: 'İstikrar', legitimacy: 'Meşruiyet', gdpGrowth: 'Büyüme' };
  let where = '';
  if (LOCAL_HARDSHIPS.has(i)) {
    const free = PROVINCE_DEFS.filter(p => state.world.provinces[p.id]?.controller === 'player' && !state.world.provinces[p.id].disaster);
    const prov = free[Math.floor(Math.random() * free.length)];
    if (prov) {
      state.world.provinces[prov.id].disaster = { title };
      where = ` — ${prov.name}. Haritadan müdahale edin`;
    }
  }
  const text = `${formatDate(m.year, m.month)}: ${title}${where} (${Object.entries(ef).map(([k, v]) => `${names[k]} ${v > 0 ? '+' : ''}${v}`).join(', ')}).`;
  turnLogs.push({ type: 'rose', text });
  pushEvent(formatDate(m.year, m.month), text);
}

// Dost ülkeler gelir getirir, düşmanlık masraf çıkarır
function applyRelationEffects(turnLogs) {
  let money = 0, tension = 0;
  Object.entries(state.world.nations).forEach(([id, n]) => {
    if (!isNationAlive(id) || n.atWar) return;
    if (n.relation >= 40) money += n.relation >= 70 ? 8 : 4;
    else if (n.relation <= -40) { money -= n.relation <= -70 ? 9 : 5; tension += 1; }
  });
  state.macro.treasury = Math.round(state.macro.treasury + money);
  if (tension >= 2) {
    state.macro.stability = clamp(state.macro.stability - 1, 5, 100);
    state.macro.inflation = Number((state.macro.inflation + 0.2 * (tension - 1)).toFixed(1));
  }
  if (money && state.meta.month % 3 === 1) turnLogs.push({ type: money > 0 ? 'emerald' : 'amber', text: `Dış ilişkilerin aylık Hazine etkisi: ${money > 0 ? '+' : ''}${money} M$.` });
}

export function processSingleMonth(turnLogs) {
  collectDossiers(); // bekleme süresi için ay başındaki açık konuları kaydet
  state.meta.prevApproval = getOverallApproval();
  const prevInfSnap = Number(state.macro.inflation || 0);
  const prevUnempSnap = Number(state.macro.unemployment || 0);
  const prevGdpSnap = Number(state.macro.gdpGrowth || 0);
  const prevEnergySnap = Number(state.macro.energyCost ?? 50);
  state.meta.month += 1;
  if (state.meta.month > 12) { state.meta.month = 1; state.meta.year += 1; compressAnnualHistory(); }
  state.meta.turn += 1;
  state.meta.mobilizedThisTurn = false;
  state.meta.reinforceCountThisTurn = 0;
  state.world.chatRelDeltaThisTurn = {};
  runHardship(turnLogs);
  applyRelationEffects(turnLogs);

  // Training pipeline: queued recruits arrive gradually over months
  if (Array.isArray(state.world.pendingRecruits) && state.world.pendingRecruits.length) {
    let arrivedTotal = 0;
    const stillTraining = [];
    state.world.pendingRecruits.forEach(r => {
      const share = Math.round(r.amount / Math.max(1, r.monthsLeft));
      arrivedTotal += share;
      const leftAmt = r.amount - share;
      const leftM = r.monthsLeft - 1;
      if (leftM > 0 && leftAmt > 0) stillTraining.push({ amount: leftAmt, monthsLeft: leftM });
    });
    state.world.pendingRecruits = stillTraining;
    if (arrivedTotal > 0) {
      const cap = getMaxManpower();
      const add = Math.min(arrivedTotal, Math.max(0, cap - state.macro.militaryPower));
      if (add > 0) {
        state.macro.militaryPower += add;
        state.macro.mobilizedReserve = (state.macro.mobilizedReserve || 0) + add;
        turnLogs.push({ type: 'sky', text: `${formatDate(state.meta.year, state.meta.month)} (Eğitim): +${fmtNum(add)} yeni birlik eğitimini tamamlayıp cepheye katıldı.` });
      }
    }
  }
  const curDate = formatDate(state.meta.year, state.meta.month);

  // 1. Dynamic SP Gain (+2 to +6, cap 25)
  state.macro.politicalCapital = clamp(state.macro.politicalCapital + calcMonthlySPGain(), 0, 30);

  // 2. Vote Pending Parliamentary Bills
  if (state.parliament.pendingBills.length > 0) {
    const bills = [...state.parliament.pendingBills];
    state.parliament.pendingBills = [];
    bills.forEach(bill => {
      const res = estimateBillVotes(bill);
      if (res.passed) {
        sfxVotePass();
        bill.changes.forEach(ch => {
          const pSt = state.policies[ch.policyId];
          const pDef = POLICY_DEFS.find(x => x.id === ch.policyId);
          if (ch.action === 'repeal') {
            pSt.active = false; pSt.pendingValue = null; pSt.pendingAction = null;
            queuePolicyEffect(ch.policyId, ch.fromValue, pDef ? (pDef.type === 'tier' ? 0 : pDef.min) : 0);
          } else {
            if (pDef && pDef.conflictsWith) pDef.conflictsWith.forEach(cid => { if (state.policies[cid]) state.policies[cid].active = false; });
            pSt.active = true;
            pSt.value = ch.targetValue;
            pSt.pendingValue = null; pSt.pendingAction = null;
            queuePolicyEffect(ch.policyId, ch.fromValue, ch.targetValue);
          }
        });
        const msg = `${curDate}: "${bill.title}" Meclisten GEÇTİ (${res.yes}/${res.no}).`;
        state.parliament.legislativeLog.unshift(msg);
        turnLogs.push({ type: 'emerald', text: msg }); pushEvent(curDate, msg);
      } else {
        sfxAlert();
        bill.changes.forEach(ch => { state.policies[ch.policyId].pendingValue = null; });
        const msg = `${curDate}: "${bill.title}" Mecliste REDDEDİLDİ (${res.yes}/${res.no}).`;
        state.parliament.legislativeLog.unshift(msg);
        turnLogs.push({ type: 'rose', text: msg }); pushEvent(curDate, msg);
      }
    });
  }
  // Reset per-turn lobby bonuses
  Object.values(state.parliament.parties).forEach(p => { p.lobbyBonus = 0; p.lobbiedThisTurn = false; });

  // 3. Process Delayed & Gradual Effects Queue
  const remQ = [];
  state.delayQueue.forEach(item => {
    if (item.kind === 'gradual') {
      if (item.statKey in state.macro) {
        state.macro[item.statKey] = Number((state.macro[item.statKey] + item.perMonthDelta).toFixed(2));
      }
      item.monthsLeft -= 1;
      if (item.monthsLeft > 0) remQ.push(item);
      else turnLogs.push({ type: 'sky', text: `${item.label} kademeli etkisini tamamladı.` });
    } else {
      item.monthsLeft -= 1;
      if (item.monthsLeft <= 0) {
        const pDef = POLICY_DEFS.find(x => x.id === item.policyId);
        if (pDef) {
          const impacts = (typeof item.fromVal === 'number' && typeof item.toVal === 'number')
            ? computePolicyProjectedImpacts(pDef, item.fromVal, item.toVal, !!item.isNewEnact)
            : computePolicyProjectedImpacts(pDef, pDef.min || 0, (pDef.min || 0) + (item.normDelta || 0) * ((pDef.max || 1) - (pDef.min || 0)), false);
          impacts.forEach(imp => {
            if (imp.kind === 'voter' && state.voters[imp.key]) {
              state.voters[imp.key].happiness = clamp(Math.round(state.voters[imp.key].happiness + imp.delta), 5, 98);
            } else if (imp.kind === 'mil') {
              state.macro.militaryPower = Math.max(12000, Math.round(state.macro.militaryPower + imp.delta));
            } else if (imp.kind === 'macro' && imp.key in state.macro) {
              state.macro[imp.key] = Number((state.macro[imp.key] + imp.delta).toFixed(2));
            }
          });
          turnLogs.push({ type: 'sky', text: `${pDef.name} düzenlemesinin ekonomik/toplumsal etkileri devreye girdi.` });
        }
      } else remQ.push(item);
    }
  });
  state.delayQueue = remQ;

  // 4. Budget & Macro Drift
  const b = calcBudgetBreakdown();
  state.macro.income = b.income; state.macro.expense = b.expense; state.macro.monthlyNet = b.net;
  state.macro.treasury = Math.round(state.macro.treasury + b.net);
  // Organic Deterioration: High inflation & high unemployment self-reinforce when left untreated!
  const infDrift = (b.net < -25 ? 0.32 : (b.net > 25 ? -0.12 : 0)) + (state.macro.inflation >= 12.0 ? 0.18 : -0.06) + (state.macro.energyCost >= 68 ? 0.14 : 0);
  const unempDrift = (state.macro.gdpGrowth < 1.8 ? 0.20 : -0.10) + (state.macro.unemployment >= 11.5 && state.macro.gdpGrowth < 2.2 ? 0.12 : 0);
  const gdpDrift = (state.macro.inflation > 14 ? -0.14 : (state.macro.inflation < 8 ? 0.06 : 0)) + (state.macro.energyCost > 70 ? -0.08 : 0);
  state.macro.inflation = clamp(Number((state.macro.inflation + infDrift).toFixed(1)), 1.5, 45);
  state.macro.unemployment = clamp(Number((state.macro.unemployment + unempDrift).toFixed(1)), 2.5, 30);
  state.macro.gdpGrowth = clamp(Number((state.macro.gdpGrowth + gdpDrift).toFixed(1)), -6.0, 9.5);

  // Cost of Inaction & Untreated Economic Pain (skips nagging penalty when the indicator is actively improving!)
  state.meta.inactionMonths = (state.meta.inactionMonths || 0) + 1;
  const infImproved = (prevInfSnap - state.macro.inflation) >= 0.35;
  const unempImproved = (prevUnempSnap - state.macro.unemployment) >= 0.25;
  const gdpImproved = (state.macro.gdpGrowth - prevGdpSnap) >= 0.20;
  const curEnergyNow = Number(state.macro.energyCost ?? prevEnergySnap);
  const energyImproved = (prevEnergySnap - curEnergyNow) >= 1.8;

  if (state.macro.inflation >= 13.5 && !infImproved) {
    ['poor', 'middle', 'retired', 'unionists'].forEach(vid => {
      if (state.voters[vid] && state.meta.turn % 2 === 0) {
        state.voters[vid].happiness = clamp(Math.round(state.voters[vid].happiness - 1), 5, 98);
      }
    });
  }
  if (state.macro.unemployment >= 11.5 && !unempImproved) {
    ['poor', 'youth', 'unionists'].forEach(vid => {
      if (state.voters[vid] && state.meta.turn % 2 === 1) {
        state.voters[vid].happiness = clamp(Math.round(state.voters[vid].happiness - 1), 5, 98);
      }
    });
    state.macro.poverty = clamp(Number((state.macro.poverty + 0.20).toFixed(1)), 5, 95);
  }

  // Economic Improvement Momentum Reward: Voters actively feel month-over-month progress!
  if (infImproved) {
    const infBoost = (prevInfSnap - state.macro.inflation) >= 1.1 ? 2 : 1;
    ['poor', 'middle', 'retired', 'unionists', 'stateEmployees'].forEach(vid => {
      if (state.voters[vid] && state.voters[vid].happiness < 86) {
        state.voters[vid].happiness = clamp(Math.round(state.voters[vid].happiness + infBoost), 5, 98);
      }
    });
    state.macro.stability = clamp(state.macro.stability + 0.6, 5, 100);
  }
  if (energyImproved) {
    ['motorists', 'commuters', 'poor', 'selfEmployed'].forEach(vid => {
      if (state.voters[vid] && state.voters[vid].happiness < 86) {
        state.voters[vid].happiness = clamp(Math.round(state.voters[vid].happiness + 1), 5, 98);
      }
    });
  }
  if (unempImproved) {
    ['youth', 'unionists', 'poor', 'selfEmployed'].forEach(vid => {
      if (state.voters[vid] && state.voters[vid].happiness < 86) {
        state.voters[vid].happiness = clamp(Math.round(state.voters[vid].happiness + 1), 5, 98);
      }
    });
  }
  if (gdpImproved && state.macro.gdpGrowth >= 1.6) {
    ['capitalists', 'middle', 'selfEmployed', 'wealthy'].forEach(vid => {
      if (state.voters[vid] && state.voters[vid].happiness < 86) {
        state.voters[vid].happiness = clamp(Math.round(state.voters[vid].happiness + 1), 5, 98);
      }
    });
  }

  // Organic Prosperity Reward (Recalibrated to 1974 post-oil-shock reality)
  if (state.macro.inflation <= 10.5 && state.macro.gdpGrowth >= 2.0 && state.meta.turn % 2 === 0) {
    ['poor', 'middle', 'retired', 'capitalists', 'parents'].forEach(vid => {
      if (state.voters[vid] && state.voters[vid].happiness < 84) {
        state.voters[vid].happiness = clamp(Math.round(state.voters[vid].happiness + 1), 5, 98);
      }
    });
  }
  if (state.macro.unemployment <= 9.0 && state.macro.gdpGrowth >= 1.8 && state.meta.turn % 2 === 1) {
    ['youth', 'unionists', 'selfEmployed'].forEach(vid => {
      if (state.voters[vid] && state.voters[vid].happiness < 84) {
        state.voters[vid].happiness = clamp(Math.round(state.voters[vid].happiness + 1), 5, 98);
      }
    });
  }
  const maxCrisisSev = Math.max(0, ...Object.values(state.crises || {}).map(c => c?.severity || 0));
  if (maxCrisisSev < 25 && state.macro.stability >= 58 && state.meta.turn % 3 === 0) {
    Object.values(state.voters).forEach(v => {
      if (v.happiness < 78) v.happiness = clamp(Math.round(v.happiness + 1), 5, 98);
    });
  }
  if (state.meta.inactionMonths >= 4) {
    state.macro.legitimacy = clamp(state.macro.legitimacy - 1.5, 10, 100);
    if (state.meta.inactionMonths % 2 === 0) {
      Object.values(state.voters).forEach(v => { v.happiness = clamp(Math.round(v.happiness - 1), 5, 98); });
    }
    if (state.meta.inactionMonths === 4 || state.meta.inactionMonths % 5 === 0) {
      const inMsg = `${curDate} (Eylemsizlik Tepkisi): Hükümetin ${state.meta.inactionMonths} aydır somut reform yapmaması kamuoyunda ve Meclis'te sabırsızlık yaratıyor!`;
      turnLogs.push({ type: 'amber', text: inMsg }); pushEvent(curDate, inMsg);
    }
  }

  // Active Parliament Opposition Pressure (opposition doesn't sit idle when you are vulnerable!)
  if (state.meta.turn >= 4 && state.meta.turn % 5 === 0 && getOverallApproval() < 47) {
    state.macro.legitimacy = clamp(state.macro.legitimacy - 3, 10, 100);
    state.macro.stability = clamp(state.macro.stability - 2, 10, 100);
    ['abp', 'mbc'].forEach(pid => {
      if (state.parliament.parties[pid]) state.parliament.parties[pid].relation = clamp(state.parliament.parties[pid].relation - 5, -100, 100);
    });
    const oppMsg = `${curDate} (Meclis Muhalefeti): Ahd-i Birlik (ABP) ve MBC ekonomi ve kimlik politikalarına karşı sert soru önergesi ve gensoru çağrısı yaptı (Meşruiyet -3, İstikrar -2).`;
    turnLogs.push({ type: 'amber', text: oppMsg }); pushEvent(curDate, oppMsg);
  }

  // === YAŞAYAN KABİNE, PARABOLİK SIZINTI, %3,5 GİZLİ YOLSUZLUK, ÜLTİMATOM & SÖZ DEFTERİ ===
  if (state.promises && Array.isArray(state.promises.active) && state.promises.active.length > 0) {
    const stillActive = [];
    state.promises.active.forEach(pr => {
      if (isPromiseSatisfied(pr)) {
        pr.status = 'kept';
        pr.resolvedTurn = state.meta.turn;
        state.promises.history.unshift(pr);
        if (state.promises.history.length > 24) state.promises.history.pop();
        state.credibility = clamp((state.credibility ?? 70) + 5, 0, 100);
        if (pr.scope === 'cabinet') {
          const m = (state.cabinet?.ministers || []).find(x => x && x.id === pr.targetId);
          if (m) m.loyalty = clamp(m.loyalty + 18, 0, 100);
          const kMsg = `${curDate} (Söz Tutuldu): ${pr.targetName} için verilen "${pr.title}" sözü yerine getirildi (Güvenilirlik +5, Bakan Sadakati +18).`;
          turnLogs.push({ type: 'emerald', text: kMsg }); pushEvent(curDate, kMsg);
        } else {
          // Meclis sözü: Halka KESİNLİKLE etkisi yoktur; sadece parti ilişkisi, disiplin ve güvenilirlik etkilenir!
          const pSt = state.parliament?.parties?.[pr.targetId];
          if (pSt) pSt.relation = clamp(pSt.relation + 14, -100, 100);
          state.parliament.discipline = clamp((state.parliament.discipline ?? 78) + 3, 20, 100);
          const kMsg = `${curDate} (Meclis Sözü Tutuldu): ${pr.targetName} ile yapılan "${pr.title}" taahhüdü yerine getirildi (Parti İlişkisi +14, Güvenilirlik +5).`;
          turnLogs.push({ type: 'emerald', text: kMsg }); pushEvent(curDate, kMsg);
        }
      } else if (state.meta.turn > pr.deadlineTurn) {
        pr.status = 'broken';
        pr.resolvedTurn = state.meta.turn;
        state.promises.history.unshift(pr);
        if (state.promises.history.length > 24) state.promises.history.pop();
        if (pr.scope === 'cabinet') {
          state.credibility = clamp((state.credibility ?? 70) - 9, 0, 100);
          state.parliament.discipline = clamp((state.parliament.discipline ?? 78) - 7, 20, 100);
          state.macro.legitimacy = clamp(state.macro.legitimacy - 4, 10, 100);
          const mIdx = (state.cabinet?.ministers || []).findIndex(x => x && x.id === pr.targetId);
          if (mIdx >= 0) {
            const m = state.cabinet.ministers[mIdx];
            const pDef = CABINET_PORTFOLIOS.find(p => p.id === m.portfolioId);
            state.cabinet.ministers[mIdx] = null;
            ensureCabinetCandidates(m.portfolioId);
            const bMsg = `${curDate} (Bozulan Kabine Sözü): ${m.name} (${pDef?.short || ''}) verilen söz tutulmayınca basın açıklamasıyla istifa etti! (Güvenilirlik -9, Disiplin -7, Meşruiyet -4)`;
            turnLogs.push({ type: 'rose', text: bMsg }); pushEvent(curDate, bMsg);
          }
        } else {
          // Meclis sözü bozulursa halka (state.voters) SIFIR etki; yalnızca Meclis ilişkisi ve Güvenilirlik darbe alır!
          state.credibility = clamp((state.credibility ?? 70) - 7, 0, 100);
          const pSt = state.parliament?.parties?.[pr.targetId];
          if (pSt) pSt.relation = clamp(pSt.relation - 18, -100, 100);
          state.parliament.discipline = clamp((state.parliament.discipline ?? 78) - 5, 20, 100);
          const bMsg = `${curDate} (Bozulan Meclis Sözü): ${pr.targetName} için verilen "${pr.title}" taahhüdü tutulmadı! (Parti İlişkisi -18, Güvenilirlik -7)`;
          turnLogs.push({ type: 'rose', text: bMsg }); pushEvent(curDate, bMsg);
        }
      } else {
        stillActive.push(pr);
      }
    });
    state.promises.active = stillActive;
  }

  if (state.cabinet && Array.isArray(state.cabinet.ministers)) {
    let leakTriggeredThisMonth = false;
    const pressStance = state.city?.pressStance || 'guided';
    const pressLeakMult = pressStance === 'free' ? 1.35 : pressStance === 'strict' ? 0.60 : 0.90;
    const interiorMin = state.cabinet.ministers.find(x => x && x.portfolioId === 'interior');
    const intelPolRatio = polRatio(state, 'intel_services');
    const anyActiveUltimatum = state.cabinet.ministers.some(x => x && x.activeUltimatum);

    state.cabinet.ministers.forEach(m => {
      if (!m) return;
      const pDef = CABINET_PORTFOLIOS.find(p => p.id === m.portfolioId);
      // 0. Proactive Ministerial Priority Check (No penalty if ignored; +12 loyalty reward when achieved!)
      if (!m.priority) m.priority = buildMinisterPriority(m);
      if (m.priority && isPromiseSatisfied(m.priority)) {
        m.loyalty = clamp(m.loyalty + 12, 0, 100);
        const prDoneTitle = m.priority.title;
        m.priority = buildMinisterPriority(m);
        const pMsg = `${curDate} (Bakanlık Başarısı): ${m.name} (${pDef?.short}) önceliği olan "${prDoneTitle}" hedefine ulaşıldı; bakanın size güveni arttı (Sadakat +12).`;
        turnLogs.push({ type: 'emerald', text: pMsg }); pushEvent(curDate, pMsg);
      }
      // 1. Ideological Loyalty Drift (covered corrupt ministers stay locked at 100 loyalty!)
      if (m.corruptionState === 'covered') {
        m.loyalty = 100;
      } else {
        let drift = 0;
        if (m.ideology === 'market') drift = state.macro.inflation < 11 ? 1.0 : state.macro.inflation > 15 ? -1.8 : -0.4;
        else if (m.ideology === 'statist') drift = state.macro.industry >= 58 ? 0.9 : -1.0;
        else if (m.ideology === 'nationalist') drift = state.macro.militaryPower >= 60000 ? 0.8 : -1.1;
        else if (m.ideology === 'conservative') drift = state.macro.crime <= 38 ? 0.8 : -1.2;
        else if (m.ideology === 'social_dem') drift = state.macro.poverty <= 30 ? 0.9 : -1.2;
        else drift = state.macro.stability >= 58 ? 0.6 : -0.9;
        if ((state.credibility ?? 70) < 42) drift -= 0.7;
        m.loyalty = clamp(Math.round(m.loyalty + drift), 5, 98);
      }

      // 2. Parabolic Loyalty Leak Probability (sadakat düştükçe parabolik artar)
      if (!leakTriggeredThisMonth && m.corruptionState !== 'covered') {
        const leakProb = getMinisterParabolicLeakProb(m);
        if (Math.random() < leakProb) {
          leakTriggeredThisMonth = true;
          state.parliament.discipline = clamp((state.parliament.discipline ?? 78) - 3, 20, 100);
          state.macro.legitimacy = clamp(state.macro.legitimacy - 2, 10, 100);
          const lMsg = `${curDate} (Kabine Sızıntısı): ${pDef?.title || 'Bakanlık'} kulislerinden (${m.name} çevresi) hükümet içi çatlaklar basına sızdırıldı (Disiplin -3, Meşruiyet -2).`;
          turnLogs.push({ type: 'amber', text: lMsg }); pushEvent(curDate, lMsg);
        }
      }

      // 3. Hidden 3.5% Corruption Monthly Detection (Internal Discovery > Press Leak)
      if (m.corrupt) {
        if (m.corruptionState === 'none') {
          const intComp = interiorMin ? ((interiorMin.competence || 65) / 100) : 0.35;
          // İçişleri Bakanı'nın kendisi yolsuzsa kendi izini gizlemeye çalışır (daha düşük içeriden tespit)!
          const internalProb = ((m.portfolioId === 'interior')
            ? (0.045 + intelPolRatio * 0.08)
            : (0.07 + intComp * 0.11 + intelPolRatio * 0.07)) * 0.35;
          const directPressProb = (0.035 * pressLeakMult) * 0.35;            // ~%2-%4,7 (daha düşük ihtimal)
          if (Math.random() < internalProb) {
            m.corruptionState = 'discovered';
            const cMsg = `${curDate} (GİZLİ İSTİHBARAT DOSYASI): İç Güvenlik, ${m.name} (${pDef?.short}) hakkında basına sızmadan ciddi bir yolsuzluk dosyası tespit etti! Defter → Kabine sekmesinden acil karar verin.`;
            turnLogs.push({ type: 'rose', text: cMsg }); pushEvent(curDate, cMsg);
          } else if (Math.random() < directPressProb) {
            m.corruptionState = 'leaked';
            state.macro.legitimacy = clamp(state.macro.legitimacy - 5, 10, 100);
            state.parliament.discipline = clamp((state.parliament.discipline ?? 78) - 4, 20, 100);
            const cMsg = `${curDate} (YOLSUZLUK SKANDALI): Gazeteler ${m.name} (${pDef?.short}) hakkındaki rüşvet ve ihale dosyasını manşete taşıdı! (Meşruiyet -5, Disiplin -4)`;
            turnLogs.push({ type: 'rose', text: cMsg }); pushEvent(curDate, cMsg);
          }
        } else if (m.corruptionState === 'covered') {
          m.corruptionMonths = (m.corruptionMonths || 0) + 1;
          const escLeakProb = ((0.05 + 0.025 * m.corruptionMonths) * pressLeakMult) * 0.35;
          if (Math.random() < escLeakProb) {
            m.corruptionState = 'leaked';
            m.coverupExposed = true;
            state.credibility = clamp((state.credibility ?? 70) - 14, 0, 100);
            state.macro.legitimacy = clamp(state.macro.legitimacy - 9, 10, 100);
            state.parliament.discipline = clamp((state.parliament.discipline ?? 78) - 8, 20, 100);
            Object.values(state.voters).forEach(v => { v.happiness = clamp(v.happiness - 2, 5, 98); });
            const cMsg = `${curDate} (ÖRTBAS SKANDALI PATLADI!): ${m.name} hakkındaki yolsuzluğun Köşk tarafından gizlendiği basına sızdı! (Güvenilirlik -14, Meşruiyet -9, Disiplin -8)`;
            turnLogs.push({ type: 'rose', text: cMsg }); pushEvent(curDate, cMsg);
          }
        }
      }

      // 4. Ultimatum Trigger (Loyalty < 25)
      if (!anyActiveUltimatum && !m.activeUltimatum && m.corruptionState !== 'covered' && m.loyalty < 25 && state.meta.turn >= (m.ultimatumCooldownTurn || 0)) {
        m.activeUltimatum = buildMinisterUltimatum(m);
        const uMsg = `${curDate} (BAKAN ÜLTİMATOMU): ${m.name} (${pDef?.short}) elinde istifa dilekçesiyle acil görüşme talep ediyor! Defter → Kabine sekmesine bakın.`;
        turnLogs.push({ type: 'rose', text: uMsg }); pushEvent(curDate, uMsg);
      }
    });
  }

  // Proactive World: Neighbors act even if Paladya sits idle!
  if (state.meta.turn >= 3 && state.meta.turn % 6 === 0) {
    const ostrN = state.world.nations.ostovya;
    const tarsN = state.world.nations.cerpi;
    if (ostrN && tarsN && isNationAlive('ostovya') && isNationAlive('cerpi') && !ostrN.atWar) {
      tarsN.economyPower = Math.max(18000, Math.round(tarsN.economyPower * 0.96));
      const pMsg = `${curDate} (Kuzey Hattı): Ostovya, tampon devlet Cerpi üzerindeki ekonomik ve askerî baskısını artırıyor.`;
      turnLogs.push({ type: 'amber', text: pMsg }); pushEvent(curDate, pMsg);
    }
  }
  state.macro.economyPower = Math.max(25000, Math.round(state.macro.economyPower * (1 + state.macro.gdpGrowth / 1200)));
  state.macro.industry = clamp(state.macro.industry, 10, 100);
  state.macro.energyCost = clamp(state.macro.energyCost, 10, 100);
  state.macro.crime = clamp(state.macro.crime, 5, 95);
  state.macro.poverty = clamp(state.macro.poverty, 5, 95);
  state.macro.healthLvl = clamp(state.macro.healthLvl, 15, 100);
  state.macro.eduLvl = clamp(state.macro.eduLvl, 15, 100);
  // Cumulative monthly R&D / Technology progression for Paladya
  const techGrowth = calcPlayerMonthlyTechGrowth();
  state.macro.tech = clamp(Number((state.macro.tech + techGrowth.total).toFixed(2)), 10, 100);
  // High-tech doctrine dividends (industry efficiency & energy ease)
  if (state.macro.tech >= 65) {
    state.macro.industry = clamp(Number((state.macro.industry + 0.12).toFixed(2)), 10, 100);
    state.macro.energyCost = clamp(Number((state.macro.energyCost - 0.08).toFixed(2)), 10, 100);
  }

  // Bidirectional Map/Diplomacy -> Domestic Economy & Policy Feedback
  const regProf = getPlayerRegimeProfile();
  const sarm = state.world.nations.sarmatya;
  const ostr = state.world.nations.ostovya;
  const energySqueeze =
    ((sarm && isNationAlive('sarmatya') && (sarm.atWar || sarm.sanctionedPlayer || sarm.relation <= -45)) ? 1 : 0) +
    ((ostr && isNationAlive('ostovya') && (ostr.atWar || ostr.sanctionedPlayer || ostr.relation <= -45)) ? 1 : 0);
  const energyDeals =
    ((sarm && isNationAlive('sarmatya') && !sarm.atWar && sarm.treaties.includes('energy')) ? 1 : 0) +
    ((ostr && isNationAlive('ostovya') && !ostr.atWar && ostr.treaties.includes('energy')) ? 1 : 0);
  const energyFriendly =
    ((sarm && isNationAlive('sarmatya') && !sarm.atWar && (sarm.treaties.includes('trade') || sarm.treaties.includes('alliance'))) ? 1 : 0) +
    ((ostr && isNationAlive('ostovya') && !ostr.atWar && (ostr.treaties.includes('trade') || ostr.treaties.includes('alliance'))) ? 1 : 0);

  if (energySqueeze > 0) {
    const mitigation = 1 - regProf.energyIndep * 0.65;
    const eSpike = Number((energySqueeze * 0.95 * mitigation).toFixed(2));
    state.macro.energyCost = clamp(Number((state.macro.energyCost + eSpike).toFixed(2)), 10, 100);
    state.macro.inflation = clamp(Number((state.macro.inflation + energySqueeze * 0.09 * mitigation).toFixed(1)), 1.5, 45);
    if (state.voters.motorists) state.voters.motorists.happiness = clamp(Math.round(state.voters.motorists.happiness - (energySqueeze * mitigation > 0.7 ? 1 : 0)), 5, 98);
  } else if (energyDeals > 0 || energyFriendly > 0) {
    const drop = energyDeals * 2.1 + energyFriendly * 0.45;
    state.macro.energyCost = clamp(Number((state.macro.energyCost - drop).toFixed(2)), 18, 100);
    if (energyDeals > 0) {
      state.macro.inflation = clamp(Number((state.macro.inflation - energyDeals * 0.25).toFixed(1)), 1.5, 45);
    }
  }

  // Major economy sanctions feedback into domestic industry & voters
  const majSanctCount = ['serona', 'mantro'].filter(nid => state.world.nations[nid]?.sanctionedPlayer && isNationAlive(nid)).length;
  if (majSanctCount > 0) {
    state.macro.industry = clamp(Number((state.macro.industry - majSanctCount * 0.35).toFixed(2)), 10, 100);
    if (state.voters.capitalists) state.voters.capitalists.happiness = clamp(Math.round(state.voters.capitalists.happiness - majSanctCount), 5, 98);
    if (state.voters.middle && state.meta.turn % 2 === 0) state.voters.middle.happiness = clamp(Math.round(state.voters.middle.happiness - 1), 5, 98);
  }

  // Open-border spillover during regional wars
  const anyRegionalWar = Object.values(state.world.nations).some(n => n.atWar);
  if (anyRegionalWar && regProf.borderLvl < 0.35) {
    state.macro.crime = clamp(Number((state.macro.crime + 0.25).toFixed(2)), 5, 95);
  }

  state.macro.stability = clamp(Math.round(state.macro.stability), 10, 100);
  state.macro.legitimacy = clamp(Math.round(state.macro.legitimacy), 10, 100);
  state.macro.prestige = clamp(Math.round(state.macro.prestige), 5, 100);

  state.macro.environment = clamp(state.macro.environment, 10, 100);
  state.macro.traffic = clamp(state.macro.traffic, 5, 95);

  // 4b. Persistent Crisis & Hysteresis Engine (Entrenched crises decay much slower!)
  if (!state.crises) state.crises = {};
  CRISIS_DEFS.forEach(cDef => {
    if (!state.crises[cDef.id]) state.crises[cDef.id] = { severity: 0, entrenched: false, prevSeverity: 0, history: [0,0,0,0,0,0] };
    const cSt = state.crises[cDef.id];
    const wasActive = cSt.severity >= cDef.showAt;
    const wasEntrenched = cSt.entrenched;
    cSt.prevSeverity = cSt.severity;
    const { target } = cDef.computeTarget(state);
    let nextSev = cSt.severity;
    if (target > cSt.severity) {
      // Rising pressure
      const step = Math.min(target - cSt.severity, 1.4 + (target - cSt.severity) * 0.22);
      nextSev = cSt.severity + step;
    } else if (target < cSt.severity) {
      // Falling pressure: if entrenched above stickyAt, decays ~3x slower (hysteresis!)
      const diff = cSt.severity - target;
      const step = cSt.entrenched
        ? Math.min(diff, 0.38 + diff * 0.055)
        : Math.min(diff, 1.7 + diff * 0.24);
      nextSev = cSt.severity - step;
    }
    cSt.severity = clamp(Number(nextSev.toFixed(1)), 0, 100);
    if (cSt.severity >= cDef.stickyAt) cSt.entrenched = true;
    else if (cSt.severity < cDef.showAt * 0.6) cSt.entrenched = false;

    cSt.history.push(cSt.severity);
    if (cSt.history.length > 12) cSt.history.shift();

    if (!wasActive && cSt.severity >= cDef.showAt) {
      const msg = `${curDate} (Kriz): ${cDef.label} sorunu baş gösterdi (%${Math.round(cSt.severity)})!`;
      turnLogs.push({ type: 'rose', text: msg }); pushEvent(curDate, msg);
    } else if (!wasEntrenched && cSt.entrenched) {
      const msg = `${curDate} (Kritik): ${cDef.label} kemikleşti (%${Math.round(cSt.severity)}) — bundan sonra düşürmek çok daha uzun sürecek!`;
      turnLogs.push({ type: 'rose', text: msg }); pushEvent(curDate, msg);
    } else if (wasActive && cSt.severity < cDef.showAt) {
      const msg = `${curDate} (Çözüm): ${cDef.label} sorunu kontrol altına alındı.`;
      turnLogs.push({ type: 'emerald', text: msg }); pushEvent(curDate, msg);
    }
    cDef.applyMonthly(state, cSt.severity);
  });
  state.macro.stability = clamp(Math.round(state.macro.stability), 10, 100);
  state.macro.legitimacy = clamp(Math.round(state.macro.legitimacy), 10, 100);
  state.macro.prestige = clamp(Math.round(state.macro.prestige), 5, 100);

  // Record 12-month factor history for trend sparklines
  FACTOR_NODES.forEach(f => {
    if (!state.factorHistory[f.id]) state.factorHistory[f.id] = [];
    state.factorHistory[f.id].push(Number(state.macro[f.id].toFixed(1)));
    if (state.factorHistory[f.id].length > 12) state.factorHistory[f.id].shift();
  });

  // Record monthly fiscal snapshot for Mali Reçete charts
  if (!Array.isArray(state.financeHistory)) state.financeHistory = [];
  state.financeHistory.push({
    label: `${MONTHS_SHORT[state.meta.month - 1]} ${String(state.meta.year).slice(-2)}`,
    income: state.macro.income,
    expense: state.macro.expense,
    net: state.macro.income - state.macro.expense,
    treasury: state.macro.treasury,
    inflation: Number(state.macro.inflation.toFixed(1)),
    gdp: Number(state.macro.gdpGrowth.toFixed(1))
  });
  if (state.financeHistory.length > 18) state.financeHistory.shift();

  // Notify on new year technology/era policy unlocks
  if (state.meta.month === 1) {
    const newlyUnlocked = POLICY_DEFS.filter(p => p.unlockYear === state.meta.year);
    if (newlyUnlocked.length > 0) {
      const msg = `${curDate}: Yeni dönem politikaları katalogda açıldı: ${newlyUnlocked.map(p => p.name).join(', ')}.`;
      turnLogs.push({ type: 'sky', text: msg }); pushEvent(curDate, msg);
    }
  }

  // Autonomous Military Scaling from Military Spending + National Service + Economy + Mobilized Reserves
  const milVal = state.policies.military_spending?.active ? state.policies.military_spending.value : 15;
  const conVal = state.policies.national_service?.active ? state.policies.national_service.value : 0;
  const anyWarNow = Object.values(state.world.nations).some(n => n.atWar);
  if (!anyWarNow && state.macro.mobilizedReserve > 0) {
    state.macro.mobilizedReserve = Math.max(0, Math.round(state.macro.mobilizedReserve * 0.96 - 120));
  }
  const targetMil = Math.round(
    18000 + milVal * 360 + conVal * 5800 +
    (state.macro.economyPower * 0.14) + (state.macro.mobilizedReserve || 0) -
    (state.macro.warExhaustion * 220) - (state.macro.treasury < 0 ? 9500 : 0)
  );
  state.macro.militaryPower = Math.max(12000, Math.round(state.macro.militaryPower + (targetMil - state.macro.militaryPower) * (anyWarNow && targetMil > state.macro.militaryPower ? 0.08 : 0.18)));

  if (state.macro.inflation > 14.5) {
    if (state.voters.poor) state.voters.poor.happiness = clamp(state.voters.poor.happiness - 2, 5, 98);
    if (state.voters.retired) state.voters.retired.happiness = clamp(state.voters.retired.happiness - 2, 5, 98);
  }
  // Severe austerity collapse if core public services (health/education/police) are genuinely gutted
  const guttedCount = ['state_health', 'state_schools', 'police_force'].filter(pid => {
    const pSt = state.policies[pid];
    return !pSt || !pSt.active || pSt.value < 15;
  }).length;
  if (guttedCount > 0) {
    state.macro.stability = clamp(state.macro.stability - guttedCount * 2, 5, 100);
    Object.values(state.voters).forEach(v => { v.happiness = clamp(v.happiness - guttedCount * 1.5, 5, 98); });
    if (state.crises?.general_strike) state.crises.general_strike.severity = Math.min(100, (state.crises.general_strike.severity || 0) + guttedCount * 3.5);
    if (state.crises?.organized_crime && (!state.policies.police_force?.active || state.policies.police_force.value < 15)) {
      state.crises.organized_crime.severity = Math.min(100, (state.crises.organized_crime.severity || 0) + 5);
    }
    if (guttedCount >= 2) {
      const gMsg = `${curDate} (Kamu Çöküşü): Temel kamu hizmetlerinin kesilmesi hastanelerde, okullarda ve asayişte kriz yarattı!`;
      turnLogs.push({ type: 'rose', text: gMsg }); pushEvent(curDate, gMsg);
    }
  }

  // 5. Living World Ecosystem (AI Nations evolve organically & interact with each other!)
  runLivingWorldEcosystem(curDate, turnLogs);

  // 6. Internal Security (Handled organically by Interior Minister competence & İstihbarat Servisleri policy — no spy micro-management)
  const intMinSec = (state.cabinet?.ministers || []).find(x => x && x.portfolioId === 'interior');
  const secStrength = (intMinSec ? (intMinSec.competence || 65) * 0.6 : 25) + polRatio(state, 'intel_services') * 40;
  const hostileSpies = Object.entries(state.world.nations || {}).filter(([, n]) => n && n.relation <= -40 && !n.atWar);
  if (hostileSpies.length > 0 && Math.random() < 0.08) {
    if (secStrength >= 62) {
      state.macro.stability = clamp(state.macro.stability + 1, 5, 100);
      const cMsg = `${curDate} (İç Güvenlik): İçişleri Bakanlığı'na bağlı birimler yabancı bir sızma girişimini engelledi (+1 İstikrar).`;
      turnLogs.push({ type: 'emerald', text: cMsg }); pushEvent(curDate, cMsg);
    } else if (secStrength < 38) {
      const [hId] = hostileSpies[Math.floor(Math.random() * hostileSpies.length)];
      state.macro.stability = clamp(state.macro.stability - 1.5, 5, 100);
      const lMsg = `${curDate} (İç Güvenlik Zafiyeti): ${NATION_DEFS[hId]?.name || 'Yabancı'} kaynaklı ajanlık faaliyeti tespit edildi (-1.5 İstikrar). Yetkin bir İçişleri Bakanı veya İstihbarat bütçesi gerekiyor.`;
      turnLogs.push({ type: 'rose', text: lMsg }); pushEvent(curDate, lMsg);
    }
  }

  // 6b. Two-Way Embargo Economics (Player sanctions hurt target AND carry realistic trade/energy cost)
  Object.entries(state.world.nations || {}).forEach(([nid, n]) => {
    if (n && n.sanctioned && isNationAlive(nid)) {
      n.economyPower = Math.max(12000, Math.round(n.economyPower * 0.988));
      n.militaryPower = Math.max(8000, Math.round(n.militaryPower * 0.994));
      state.macro.treasury = Number((state.macro.treasury - 6).toFixed(1));
      if (nid === 'ostovya' || nid === 'sarmatya') {
        state.macro.energyCost = clamp(Number((state.macro.energyCost + 1.1).toFixed(1)), 15, 98);
      }
    }
  });

  // 6c. Press Policy Stance Monthly Effect
  const pressMode = state.city?.pressStance || 'guided';
  if (pressMode === 'free') {
    state.macro.legitimacy = clamp(Number((state.macro.legitimacy + 0.6).toFixed(1)), 5, 100);
    if (state.voters.liberals && state.meta.turn % 2 === 0) state.voters.liberals.happiness = clamp(state.voters.liberals.happiness + 1, 5, 98);
  } else if (pressMode === 'strict') {
    state.macro.stability = clamp(Number((state.macro.stability + 0.7).toFixed(1)), 5, 100);
    state.macro.legitimacy = clamp(Number((state.macro.legitimacy - 0.7).toFixed(1)), 5, 100);
    if (state.voters.liberals && state.meta.turn % 2 === 0) state.voters.liberals.happiness = clamp(state.voters.liberals.happiness - 1, 5, 98);
  }

  // 6d. KRP Party Discipline Drift & Periodic Opposition Counter-Motion
  const curAppParl = getOverallApproval();
  const discDelta = curAppParl >= 55 ? 0.6 : (curAppParl < 40 ? -1.4 : -0.3);
  state.parliament.discipline = clamp(Number(((state.parliament.discipline ?? 78) + discDelta).toFixed(1)), 25, 100);
  if (!state.parliament.oppMotion && state.meta.turn >= 4 && (state.meta.turn - (state.parliament.lastOppMotionTurn || 0)) >= 6) {
    const oppPool = [
      { party: 'abp', title: 'ABP Meclis Önergesi: İnanç Kurumları & Aile Destek Fonu', desc: 'Ahd-i Birlik Partisi geleneksel aile yapısı ve vakıf/inanç kurumları için devlet desteği talep ediyor.', acceptCost: 24, acceptRel: 12, acceptVoter: 'religious', vetoRel: -10 },
      { party: 'mbc', title: 'MBC Meclis Önergesi: Sınır Güvenliği & Çiftçi Sübvansiyonu', desc: 'Milli Birlik Cephesi kırsal üreticiye mazot desteği ve batı sınırında tahkimat istiyor.', acceptCost: 24, acceptRel: 12, acceptVoter: 'farmers', vetoRel: -10 },
      { party: 'hsb', title: 'HSB Gensoru Önergesi: Asgari Ücret & İşçi Koruma Paketi', desc: 'Halkın Sosyalist Birliği artan hayat pahalılığına karşı acil işçi destek fonu talep ediyor.', acceptCost: 26, acceptRel: 12, acceptVoter: 'unionists', vetoRel: -10 },
      { party: 'lib', title: 'LİB Kanun Teklifi: İhracat & Özel Girişim Vergi İndirimi', desc: 'Liberal İttifak Palas liman ihracatçıları için gümrük kolaylığı öneriyor.', acceptCost: 20, acceptRel: 12, acceptVoter: 'capitalists', vetoRel: -10 }
    ];
    oppPool.sort((a, b) => (state.parliament.parties[b.party]?.seats || 0) - (state.parliament.parties[a.party]?.seats || 0));
    const pick = oppPool[state.meta.turn % oppPool.length];
    state.parliament.oppMotion = { ...pick, turn: state.meta.turn };
    state.parliament.lastOppMotionTurn = state.meta.turn;
    const mMsg = `${curDate} (Meclis Gündemi): ${pick.title} Meclis Başkanlığı'na sunuldu.`;
    turnLogs.push({ type: 'amber', text: mMsg }); pushEvent(curDate, mMsg);
  }

  // 7. Autonomous War Tick
  let warActive = false;
  const warLogStart = turnLogs.length;
  const armyBefore = state.macro.militaryPower;
  Object.entries(state.world.nations).forEach(([id, n]) => {
    if (n.atWar) { warActive = true; resolveAutonomousWarTick(id, n, curDate, turnLogs); }
  });
  if (warActive) {
    turnLogs.unshift(...turnLogs.splice(warLogStart));
    showToast(`⚔️ Cephede çatışma: Paladya kaybı ${fmtNum(Math.max(0, armyBefore - state.macro.militaryPower))} asker. Ayrıntı ay raporunda.`, 'rose');
  }
  const activeWarsForExh = Object.values(state.world.nations).filter(x => x.atWar).length;
  if (warActive) {
    state.macro.warExhaustion = clamp(state.macro.warExhaustion + 2 + activeWarsForExh * 2, 0, 100);
    state.voters.youth.happiness = clamp(state.voters.youth.happiness - (1 + activeWarsForExh), 5, 98);
    if (state.macro.warExhaustion >= 65) {
      state.macro.stability = clamp(state.macro.stability - 3, 5, 100);
      state.macro.legitimacy = clamp(state.macro.legitimacy - 2, 5, 100);
      if (state.voters.liberals) state.voters.liberals.happiness = clamp(state.voters.liberals.happiness - 4, 5, 98);
      if (state.voters.socialists) state.voters.socialists.happiness = clamp(state.voters.socialists.happiness - 4, 5, 98);
      const exMsg = `${curDate} (Savaş Yorgunluğu %${state.macro.warExhaustion}): Meydanlarda savaş karşıtı yürüyüşler ve grevler patlak verdi!`;
      turnLogs.push({ type: 'rose', text: exMsg }); pushEvent(curDate, exMsg);
    }
    // Army Organization / Supply drain & recovery based on operational stance & season
    const stMode = state.world.militaryDirective?.stance || 'defend';
    const isWin = [12, 1, 2].includes(state.meta.month);
    if (stMode === 'offensive') {
      const orgDrain = 3 + (isWin ? 2 : 0);
      state.macro.armyOrg = clamp(state.macro.armyOrg - orgDrain, Math.min(60, state.macro.armyOrg), 100);
      if (state.macro.armyOrg < 30) {
        turnLogs.push({ type: 'amber', text: `${curDate} (İkmal Yorgunluğu): Cephe organizasyonu %${Math.round(state.macro.armyOrg)} seviyesine düştü! Taarruz yavaşladı; toparlanmak için Savunma duruşuna geçin.` });
      }
    } else if (stMode === 'limited') {
      state.macro.armyOrg = clamp(state.macro.armyOrg - 1, Math.min(70, state.macro.armyOrg), 100);
    } else {
      state.macro.armyOrg = clamp(state.macro.armyOrg + 14, 15, 100);
    }
  } else {
    if (state.macro.warExhaustion > 0) state.macro.warExhaustion = Math.max(0, state.macro.warExhaustion - 4);
    if ((state.world.threat || 0) > 0) state.world.threat = Math.max(0, Number((state.world.threat - 1.2).toFixed(1)));
    state.macro.armyOrg = clamp((state.macro.armyOrg || 90) + 18, 20, 100);
    // Clear any leftover partial occupation progress when peace returns
    PROVINCE_DEFS.forEach(p => {
      const pSt = state.world.provinces[p.id];
      if (pSt && pSt.captureProgress > 0 && !state.world.nations[pSt.capturer]?.atWar && !state.world.nations[pSt.controller]?.atWar) {
        pSt.captureProgress = 0; pSt.capturer = null;
      }
    });
  }

  // Foreign sanctions economic drag
  const activeSanctioners = Object.entries(state.world.nations).filter(([nid, n]) => isNationAlive(nid) && n.sanctionedPlayer);
  if (activeSanctioners.length > 0) {
    state.macro.inflation = Math.min(45, Number((state.macro.inflation + activeSanctioners.length * 0.25).toFixed(1)));
    state.macro.gdpGrowth = Math.max(-8, Number((state.macro.gdpGrowth - activeSanctioners.length * 0.14).toFixed(1)));
  }

  // Occupation resistance & partisan uprising check
  let rebelledAny = false;
  PROVINCE_DEFS.forEach(pDef => {
    const pSt = state.world.provinces[pDef.id];
    if (!pSt) return;
    if (pDef.owner === 'player' || pSt.controller !== 'player') {
      if (pSt.controller === pDef.owner) pSt.resistance = 0;
      return;
    }
    if (pSt.resistance <= 0) return;
    const army = pSt.army || 0;
    if (army >= 11000) {
      const drop = Math.min(9, 4 + Math.round((army - 11000) / 3500));
      pSt.resistance = Math.max(0, pSt.resistance - drop);
      if (pSt.resistance === 0) {
        const okMsg = `${curDate} (Asimilasyon): ${pDef.name} eyaletinde direniş tamamen bastırıldı ve düzen sağlandı.`;
        turnLogs.push({ type: 'emerald', text: okMsg }); pushEvent(curDate, okMsg);
      }
    } else if (army < 8000) {
      const rise = 6 + (army < 4000 ? 4 : 0);
      pSt.resistance = Math.min(100, pSt.resistance + rise);
      state.macro.stability = clamp(state.macro.stability - 1, 5, 100);
    }
    if (pSt.resistance >= 95) {
      const origId = pDef.owner;
      const origDef = NATION_DEFS[origId];
      const origSt = state.world.nations[origId];
      pSt.controller = origId;
      pSt.resistance = 0;
      if (origSt && !inTruce(origId)) {
        origSt.atWar = true;
        origSt.relation = -100;
        origSt.militaryPower = Math.max(origSt.militaryPower || 0, 14000);
      }
      state.macro.stability = clamp(state.macro.stability - 7, 5, 100);
      const rebMsg = `${curDate} (İsyan!): ${pDef.name} eyaletinde partizan isyanı patlak verdi! ${origDef ? origDef.name : 'Direnişçiler'} kontrolü geri aldı!`;
      turnLogs.push({ type: 'rose', text: rebMsg }); pushEvent(curDate, rebMsg);
      rebelledAny = true;
    }
  });
  if (rebelledAny) syncAllProvinceGarrisons();

  // 8. Auto-Pause Triggers
  if (state.meta.year === state.parliament.nextElection.year && state.meta.month === state.parliament.nextElection.month) {
    Object.assign(state.meta, { dilemmaDue: false, storyBeatDue: null, personalEventDue: false, pendingPersonalEvent: null });
    state.meta.pendingDilemma = {
      final: true, icon: '🕯️', badge: 'Seçim Arifesi', title: 'Demirhan Anıtı',
      desc: 'Anıtın açılış konuşmasını sen yapacaksın. Meydan dolu; kalabalığın arasında Nedim Efendi de var. Kürsüdesin ve o gece aklından çıkmıyor.',
      choices: [{ title: 'O geceyi anlat', tell: true }, { title: 'Sus', tell: false }]
    };
    return 'DEMİRHAN ANITI';
  }
  if (state.meta.year >= 2000 && !state.meta.eraReportShown) {
    state.meta.eraReportShown = true;
    ui.showEraModalPending = true;
    pushEvent(curDate, '2000 yılına ulaşıldı! 1974–2000 Dönem Sonu Karnesi hazırlandı.');
  }
  // Severe Sovereign Debt / Bankruptcy Spiral (when treasury < 0)
  if (state.macro.treasury < 0) {
    const debtAbs = Math.abs(state.macro.treasury);
    const debtSev = Math.min(1.35, debtAbs / 1000);
    const infJump = Number((0.45 + debtSev * 2.1).toFixed(1));
    const unempJump = Number((0.25 + debtSev * 1.1).toFixed(1));
    const gdpDrop = Number((0.35 + debtSev * 1.25).toFixed(1));
    const stabDrop = Math.max(1, Math.round(1.5 + debtSev * 4.5));
    const legDrop = Math.max(1, Math.round(1.2 + debtSev * 3.8));
    state.macro.inflation = Math.min(60, Number((state.macro.inflation + infJump).toFixed(1)));
    state.macro.unemployment = Math.min(45, Number((state.macro.unemployment + unempJump).toFixed(1)));
    state.macro.gdpGrowth = Math.max(-12, Number((state.macro.gdpGrowth - gdpDrop).toFixed(1)));
    state.macro.stability = clamp(state.macro.stability - stabDrop, 5, 100);
    state.macro.legitimacy = clamp(state.macro.legitimacy - legDrop, 5, 100);
    state.macro.prestige = clamp(state.macro.prestige - Math.round(1 + debtSev * 3), 5, 100);

    // Broad voter collapse when state is insolvent (salaries, pensions, markets crash)
    const baseVoterHit = 1.4 + debtSev * 4.4;
    const hardHitGroups = new Set(['civil_servants', 'retired', 'poor', 'middle', 'capitalists', 'unions']);
    Object.entries(state.voters).forEach(([vid, vObj]) => {
      const hit = Math.round(baseVoterHit * (hardHitGroups.has(vid) ? 1.35 : 0.95));
      vObj.happiness = clamp(vObj.happiness - hit, 5, 98);
    });

    // Unpaid army desertion in deep debt
    if (debtAbs >= 500) {
      const desertLoss = Math.round(state.macro.militaryPower * Math.min(0.08, 0.025 + (debtAbs - 500) / 20000));
      state.macro.militaryPower = Math.max(10000, state.macro.militaryPower - desertLoss);
    }

    if (debtAbs >= 1000) {
      state.meta.defaultMonths = (state.meta.defaultMonths || 0) + 1;
      const dMsg = `${curDate} (DEVLET İFLASI): Hazine ${fmtNum(state.macro.treasury)} M$ açıkta! Memur maaşları aksıyor, enflasyon +${infJump}% fırladı, halk öfkeli (${state.meta.defaultMonths}/3 ay).`;
      turnLogs.push({ type: 'rose', text: dMsg }); pushEvent(curDate, dMsg);
    } else if (debtAbs >= 300) {
      state.meta.defaultMonths = 0;
      const wMsg = `${curDate} (Borç Krizi): Hazine ${fmtNum(state.macro.treasury)} M$ ekside; faiz yükü ve enflasyon (+${infJump}%) halk desteğini eritiyor.`;
      turnLogs.push({ type: 'rose', text: wMsg }); pushEvent(curDate, wMsg);
    }
  } else {
    state.meta.defaultMonths = 0;
  }

  // Track political collapse months
  const curApproval = getOverallApproval();
  if (state.macro.stability <= 18 || (curApproval <= 20 && state.macro.legitimacy <= 24)) {
    state.meta.collapseMonths = (state.meta.collapseMonths || 0) + 1;
  } else {
    state.meta.collapseMonths = 0;
  }

  // 9a. One-way Nation -> Personal Atmosphere Drift (never touches national stats!)
  if (state.personal) {
    const pAtWar = Object.values(state.world.nations || {}).some(n => n && n.atWar);
    const pCrises = Object.values(state.crises || {}).filter(c => c && c.severity >= 25).length;
    const pAge = state.meta.year - (state.personal.birthYear || 1932);
    let stressDelta = pAtWar ? 2.2 : (pCrises >= 2 || state.macro.stability < 45 ? 1.1 : -0.9);
    state.personal.stress = clamp(Number((state.personal.stress + stressDelta).toFixed(1)), 5, 100);
    if (pAtWar) state.personal.familyBond = clamp(Number((state.personal.familyBond - 0.5).toFixed(1)), 5, 100);
    let healthDelta = (state.personal.stress >= 78 ? -0.8 : (state.personal.stress <= 35 ? 0.3 : 0)) - (pAge >= 54 ? 0.25 : 0);
    state.personal.health = clamp(Number((state.personal.health + healthDelta).toFixed(1)), 15, 100);
    state.personal.savings = Math.max(0, Number((state.personal.savings + 0.35).toFixed(1)));
    if (state.personal.stress >= 80) {
      turnLogs.push({ type: 'rose', text: `${curDate} (Tükenmişlik): Stres %${Math.round(state.personal.stress)} seviyesinde — aylık SP kazanımın -1 azaldı. Köşkte dinlen veya aile tatili planla.` });
    }
  }

  // 9a. Main Story Crisis Chains monthly condition-driven tick
  const storyPauseReason = tickStoryArcsMonthly(turnLogs);
  if (storyPauseReason) return storyPauseReason;

  // 9b. Unified Event Scheduler (Political Dilemma & Personal Life Event share cooldown — NEVER collide!)
  const turnsSinceAny = state.meta.turn - (state.meta.lastAnyEventTurn || 0);
  const turnsSinceDil = state.meta.turn - (state.meta.lastDilemmaTurn || 0);
  const turnsSincePer = state.meta.turn - (state.meta.lastPersonalTurn || 0);
  const noPendingEvents = !state.meta.pendingDilemma && !state.meta.dilemmaDue && !state.meta.pendingPersonalEvent && !state.meta.personalEventDue && !state.meta.gameOver;
  const majorUrgency = Object.values(state.world.nations || {}).some(n => n && n.atWar) || state.macro.stability < 36;

  if (noPendingEvents && state.meta.turn >= 3 && turnsSinceAny >= 3) {
    // Every ~5-6 months (at least 3 months after any political dilemma), trigger a warm Personal Life Event
    if (turnsSincePer >= 5 && (turnsSincePer >= 6 || Math.random() < 0.52)) {
      state.meta.personalEventDue = !state.meta.tutorial?.active;
      state.meta.lastPersonalTurn = state.meta.turn;
      state.meta.lastAnyEventTurn = state.meta.turn;
      return 'Köşkte Kişisel Bir An';
    }
    // Calmer Political Dilemma cadence (~4-6 months, or 3+ during war/severe crisis)
    const minDilGap = majorUrgency ? 3 : 4;
    if (turnsSinceDil >= minDilGap && (turnsSinceDil >= 6 || Math.random() < (majorUrgency ? 0.52 : 0.38))) {
      state.meta.dilemmaDue = !state.meta.tutorial?.active;
      state.meta.lastDilemmaTurn = state.meta.turn;
      state.meta.lastAnyEventTurn = state.meta.turn;
      return 'Acil Siyasi Karar Bekleniyor';
    }
  }

  // Real Government Fall / Game Over triggers
  const playerProvsLeft = PROVINCE_DEFS.filter(p => state.world.provinces[p.id]?.controller === 'player');
  if (playerProvsLeft.length === 0) {
    state.meta.gameOver = {
      badge: 'ASKERİ YENİLGİ',
      title: 'Paladya Cumhuriyeti Düştü',
      reason: 'Tüm eyaletler düşman işgaline uğradı ve başkent teslim oldu.'
    };
    return 'OYUN SONU: ASKERİ YENİLGİ';
  }
  if (state.macro.treasury <= -2000 || (state.macro.treasury <= -1000 && state.meta.defaultMonths >= 3)) {
    state.meta.gameOver = {
      badge: 'DEVLET İFLASI • MORATORYUM',
      title: 'Hazine İflas Etti, Hükümet Düştü',
      reason: `Hazine ${fmtNum(state.macro.treasury)} M$ borca saplandı. Devlet maaş ve dış borç ödeyemez hale gelince Meclis feshedildi ve olağanüstü geçiş yönetimi kuruldu.`
    };
    return 'OYUN SONU: DEVLET İFLASI';
  }
  if (state.macro.stability <= 10 || (state.macro.stability <= 18 && state.meta.collapseMonths >= 2)) {
    state.meta.gameOver = {
      badge: 'ASKERİ MÜDAHALE • SOKAK KRİZİ',
      title: 'İstikrar Çöktü, Yönetim Devrildi',
      reason: `İstikrar %${state.macro.stability} seviyesine geriledi. Ülke genelindeki grevler ve iç karışıklık üzerine Silahlı Kuvvetler yönetime el koydu.`
    };
    return 'OYUN SONU: HÜKÜMET DEVRİLDİ';
  }
  if (curApproval <= 20 && state.macro.legitimacy <= 24 && state.meta.collapseMonths >= 2) {
    state.meta.gameOver = {
      badge: 'MECLİS GENSORUSU',
      title: 'Hükümet Güvenoyunu Kaybetti',
      reason: `Halk desteği %${curApproval} ve meşruiyet %${state.macro.legitimacy} düzeyine düştü. Meclis olağanüstü gensoru oylamasıyla hükümeti düşürdü.`
    };
    return 'OYUN SONU: HÜKÜMET DÜŞTÜ';
  }

  // --- LIVING NEIGHBOR GEOPOLITICAL DYNAMICS (Monthly active traits) ---
  applyLivingNeighborDynamics(turnLogs);

  if (state.macro.treasury < -300) return 'ACİL DURUM: HAZİNE İFLAS EŞİĞİNDE';
  if (state.macro.stability < 25) return 'ACİL DURUM: ÜLKE GENELİNDE KRİZ';
  return null;
}

export function applyLivingNeighborDynamics(logs) {
  const turn = state.meta.turn;
  const ns = state.world.nations;
  // 1. SERONA — Batı Finans, Teknoloji & Demokratik Baskı
  if (ns.serona && isNationAlive('serona')) {
    const n = ns.serona;
    if (n.atWar || n.sanction || n.relation <= -40) {
      state.macro.treasury -= 10;
      state.macro.prestige = clamp(state.macro.prestige - 0.35, 5, 100);
      if (turn % 4 === 0) logs.push({ type: 'rose', text: 'Serona finans çevreleri Paladya tahvillerini kısıtladı (Hazine -10M ₺).' });
    } else if (n.trade || n.relation >= 35) {
      state.macro.treasury += 7;
      state.macro.legitimacy = clamp(state.macro.legitimacy + 0.2, 5, 100);
      if (turn % 5 === 0) logs.push({ type: 'emerald', text: 'Serona ile Batı sermaye ve teknoloji akışı Paladya sanayisini destekliyor (+7M ₺).' });
    }
  }
  // 2. OSTOVYA — Kuzey Doğalgaz Vanası & Enerji Baskısı
  if (ns.ostovya && isNationAlive('ostovya')) {
    const n = ns.ostovya;
    if (n.atWar || n.sanction || n.relation <= -35) {
      state.macro.inflation = Math.min(45, Number((state.macro.inflation + 0.14).toFixed(2)));
      state.macro.treasury -= 12;
      if (turn % 3 === 0) logs.push({ type: 'amber', text: 'Ostovya kuzey gaz hattında basıncı düşürdü; enerji maliyeti ve enflasyon artıyor.' });
    } else if (n.trade || n.relation >= 30) {
      state.macro.inflation = Math.max(0.5, Number((state.macro.inflation - 0.08).toFixed(2)));
      state.macro.treasury += 8;
      if (turn % 6 === 0) logs.push({ type: 'sky', text: 'Ostovya ile uygun maliyetli kuzey gazı akışı enflasyonu yatıştırıyor (+8M ₺).' });
    }
  }
  // 3. SARMATYA — Güney Petrolü & Boğaz Tanker Geliri
  if (ns.sarmatya && isNationAlive('sarmatya')) {
    const n = ns.sarmatya;
    if (n.atWar || n.sanction || n.relation <= -40) {
      state.macro.inflation = Math.min(45, Number((state.macro.inflation + 0.12).toFixed(2)));
      state.macro.treasury -= 8;
      if (turn % 4 === 1) logs.push({ type: 'rose', text: 'Sarmatya petrol tankerleri Paladya Boğazı geçişini azalttı (Hazine -8M ₺).' });
    } else if (n.trade || n.relation >= 25) {
      state.macro.treasury += 10;
      if (turn % 5 === 2) logs.push({ type: 'emerald', text: 'Sarmatya petrol tankerlerinin Paladya Boğazı geçiş ücretleri hazineye aktı (+10M ₺).' });
    }
  }
  // 4. MANTRO — İç Deniz Donanması & Deniz Ticareti
  if (ns.mantro && isNationAlive('mantro')) {
    const n = ns.mantro;
    if (n.atWar || n.relation <= -35) {
      state.macro.stability = clamp(state.macro.stability - 0.3, 5, 100);
      state.macro.treasury -= 7;
      if (turn % 4 === 2) logs.push({ type: 'amber', text: 'Mantro donanmasının İç Deniz devriyeleri Paladya ticaret gemilerini geciktiriyor.' });
    } else if (n.trade || n.relation >= 20) {
      state.macro.treasury += 7;
      state.macro.prestige = clamp(state.macro.prestige + 0.2, 5, 100);
      if (turn % 6 === 3) logs.push({ type: 'sky', text: 'Mantro ile İç Deniz ticaret hatları liman gelirlerini artırdı (+7M ₺).' });
    }
  }
  // 5. KALDOR — Güneydoğu Cunta Sınır Gerilimi
  if (ns.kaldor && isNationAlive('kaldor')) {
    const n = ns.kaldor;
    if (n.atWar || n.relation <= -30) {
      state.macro.stability = clamp(state.macro.stability - 0.35, 5, 100);
      state.macro.treasury -= 6;
      if (turn % 4 === 3) logs.push({ type: 'rose', text: 'Kaldor sınır birliklerinin taciz manevraları doğu garnizonunda teyakkuz maliyetini artırdı.' });
    } else if (n.pact || n.relation >= 30) {
      state.macro.stability = clamp(state.macro.stability + 0.2, 5, 100);
    }
  }
  // 6. CERPİ — Kuzeydoğu Tarım & Maden Tamponu
  if (ns.cerpi && isNationAlive('cerpi')) {
    const n = ns.cerpi;
    if (n.atWar || n.relation <= -40) {
      state.macro.stability = clamp(state.macro.stability - 0.25, 5, 100);
    } else if (n.trade || n.relation >= 20) {
      state.macro.inflation = Math.max(0.5, Number((state.macro.inflation - 0.06).toFixed(2)));
      state.macro.treasury += 5;
    }
  }
}

export function syncProvinceGarrisonsForNation(nationId, totalPower) {
  const owned = PROVINCE_DEFS.filter(p => state.world.provinces[p.id]?.controller === nationId);
  if (!owned.length) return;
  const weights = owned.map(p => {
    const pSt = state.world.provinces[p.id];
    let w = 1.0 + (p.capital ? 0.55 : 0) + (pSt.fort || 0) * 0.14 + (pSt.extraWeight || 0);
    const bordersEnemy = p.adj.some(aid => {
      const ac = state.world.provinces[aid]?.controller;
      if (!ac || ac === nationId) return false;
      if (nationId === 'player') return state.world.nations[ac]?.atWar || (state.world.nations[ac]?.relation || 0) < -15;
      if (ac === 'player') return state.world.nations[nationId]?.atWar || (state.world.nations[nationId]?.relation || 0) < -15;
      return false;
    });
    if (bordersEnemy) w += 0.85;
    if (nationId === 'player' && state.world.militaryDirective?.targetProvince && p.adj.includes(state.world.militaryDirective.targetProvince)) {
      w += 0.7;
    }
    if (nationId === 'player' && p.owner !== 'player' && (pSt.resistance || 0) > 10) w += 0.95;
    return w;
  });
  const sumW = weights.reduce((a, b) => a + b, 0) || 1;
  let allocated = 0;
  owned.forEach((p, idx) => {
    const share = idx === owned.length - 1
      ? Math.max(1500, totalPower - allocated)
      : Math.max(1500, Math.round(totalPower * (weights[idx] / sumW)));
    state.world.provinces[p.id].army = share;
    allocated += share;
  });
}

export function syncAllProvinceGarrisons() {
  syncProvinceGarrisonsForNation('player', state.macro.militaryPower);
  Object.entries(state.world.nations).forEach(([id, n]) => {
    syncProvinceGarrisonsForNation(id, n.militaryPower);
  });
}

export function runLivingWorldEcosystem(curDate, turnLogs) {
  // Economy-linked & Tension/Arms-Race driven AI Nation evolution
  state.world.coalition = (state.world.coalition || []).filter(cid => isNationAlive(cid));
  Object.entries(state.world.nations).forEach(([id, n]) => {
    if (!isNationAlive(id)) {
      n.militaryPower = 0; n.atWar = false; n.sanctionedPlayer = false;
      return;
    }
    const inCoalition = state.world.coalition.includes(id);
    const hasPeacePact = n.treaties.includes('nap') || n.treaties.includes('alliance');
    const hasTrade = n.treaties.includes('trade') || n.treaties.includes('energy');
    const hostile = n.atWar || inCoalition || n.relation <= -20;
    const armsRace = (state.macro.militaryPower > n.militaryPower * 1.12 && n.relation < 25) || (state.world.threat || 0) >= 35;

    // Dynamic coalition / sanctions join or lift
    if ((state.world.threat || 0) >= 40 && n.relation <= -25 && !inCoalition) {
      state.world.coalition.push(id);
      const cMsg = `${curDate} (Koalisyon): ${NATION_DEFS[id].fullName}, Paladya'ya karşı savunma koalisyonuna katıldı!`;
      turnLogs.push({ type: 'rose', text: cMsg }); pushEvent(curDate, cMsg);
    } else if ((state.world.threat || 0) < 18 && n.relation >= 0) {
      if (inCoalition) state.world.coalition = state.world.coalition.filter(c => c !== id);
      if (n.sanctionedPlayer) {
        n.sanctionedPlayer = false;
        const lMsg = `${curDate} (Diplomasi): ${NATION_DEFS[id].fullName} Paladya üzerindeki ambargoyu kaldırdı.`;
        turnLogs.push({ type: 'emerald', text: lMsg }); pushEvent(curDate, lMsg);
      }
    }

    // Domestic Policy -> Diplomatic Reaction Bridge (Regime, Tariffs, Foreign Aid, Borders)
    if (!n.atWar) {
      const rp = getPlayerRegimeProfile();
      let polRelDelta = 0;
      if (id === 'serona') {
        if (rp.authScore >= 60) {
          polRelDelta -= 2.2;
          if (!n.sanctionedPlayer && n.relation <= -15 && Math.random() < 0.30) {
            n.sanctionedPlayer = true;
            const sMsg = `${curDate} (Demokratik Yaptırım): Serona Federasyonu, Paladya'daki otoriter uygulamalar nedeniyle ticaret ve teknoloji kısıtlaması başlattı!`;
            turnLogs.push({ type: 'rose', text: sMsg }); pushEvent(curDate, sMsg);
          }
        } else if (rp.authScore >= 42) {
          polRelDelta -= 1.0;
        } else if (rp.authScore <= 22) {
          polRelDelta += 0.6;
        }
        if (rp.tariffLvl >= 0.65) polRelDelta -= 1.0;
      } else if (id === 'mantro') {
        if (rp.tariffLvl >= 0.65) polRelDelta -= 1.1;
        else if (rp.tariffLvl <= 0.25) polRelDelta += 0.4;
      } else if (id === 'ostovya') {
        if (rp.stateEconScore >= 55) polRelDelta += 0.6;
        if (rp.milPosture >= 0.72 && rp.borderLvl >= 0.65) polRelDelta -= 1.0;
      } else if (id === 'cerpi') {
        if (rp.foreignAidLvl >= 0.25) polRelDelta += rp.foreignAidLvl * 1.2;
      } else if (id === 'kaldor' || id === 'sarmatya') {
        if (rp.foreignAidLvl >= 0.35) polRelDelta += rp.foreignAidLvl * 0.45;
        if (rp.borderLvl >= 0.75) polRelDelta -= 0.45;
      }
      if (Math.abs(polRelDelta) >= 0.25) {
        n.relation = clamp(Math.round(n.relation + polRelDelta), -100, 100);
      }
    }

    // Economic growth (trade & peace boost economy; war & heavy rearmament slow it)
    const econDrift = (hasTrade ? 0.004 : 0.001) + (hasPeacePact ? 0.002 : 0) - (n.atWar ? 0.012 : (hostile ? 0.003 : 0)) - (n.sanctioned ? 0.008 : 0);
    const econNoise = (Math.random() - 0.48) * 0.012;
    n.economyPower = Math.max(15000, Math.round(n.economyPower * (1 + econDrift + econNoise)));
    // Per-nation technological development (economy, peace, trade, and regime R&D drive progress)
    const baseTechRate = NATION_DEFS[id]?.techRate || 0.16;
    const econFactor = clamp(n.economyPower / 80000, 0.55, 1.55);
    const techMod = (hasTrade ? 1.18 : 1.0) * (n.atWar ? 0.72 : 1.0) * (n.sanctioned ? 0.80 : 1.0);
    n.tech = clamp(Number(((n.tech || 42) + baseTechRate * econFactor * techMod).toFixed(2)), 10, 99);

    // Target military based on economy + regime doctrine + threat/arms-race/coalition posture
    const doc = NATION_MIL_DOCTRINE[id] || 0.7;
    const threatMult = n.atWar ? 1.32 : (inCoalition ? 1.28 : (hostile || armsRace ? 1.16 : (hasPeacePact && n.relation >= 35 ? 0.90 : 1.0)));
    const targetAiMil = Math.round(n.economyPower * doc * threatMult);
    const stepRate = (n.atWar || inCoalition) ? 0.14 : (hostile || armsRace ? 0.09 : 0.05);
    const milNoise = Math.round((Math.random() - 0.48) * 650);
    n.militaryPower = Math.max(10000, Math.round(n.militaryPower + (targetAiMil - n.militaryPower) * (n.atWar && targetAiMil > n.militaryPower ? 0.06 : stepRate) + milNoise));
  });

  // High-threat Coalition preventive war check
  let aiStartedWarThisMonth = false;
  const coalThreshold = state.macro.treasury < -600 ? 50 : 70;
  const coalChance = state.macro.treasury < -600 ? 0.34 : 0.20;
  if ((state.world.threat || 0) >= coalThreshold && state.world.coalition.length >= 2) {
    const coalReady = state.world.coalition.filter(cid => isNationAlive(cid) && !state.world.nations[cid].atWar && !inTruce(cid));
    if (coalReady.length >= 2 && Math.random() < coalChance) {
      coalReady.forEach(cid => {
        const cSt = state.world.nations[cid];
        cSt.atWar = true; cSt.treaties = []; cSt.relation = -100; cSt.sanctionedPlayer = true;
      });
      const cwMsg = `${curDate} (Önleyici Savaş!): Paladya'nın aşırı yayılmacılığına karşı ${coalReady.map(c => NATION_DEFS[c].name).join(', ')} koalisyonu ortak savaş ilan etti!`;
      turnLogs.push({ type: 'rose', text: cwMsg }); pushEvent(curDate, cwMsg);
      aiStartedWarThisMonth = true;
    }
  }

  // Standalone opportunistic neighbor war & border mobilization warning
  if (!aiStartedWarThisMonth) {
    const playerBusyAtWar = Object.values(state.world.nations).some(x => x.atWar);
    const playerWeakened = playerBusyAtWar || state.macro.stability < 45 || state.macro.warExhaustion >= 35 || state.macro.treasury < -450;
    const borderCandidates = Object.entries(state.world.nations).filter(([nid, n]) => {
      if (!isNationAlive(nid) || n.atWar || inTruce(nid)) return false;
      if (n.treaties.includes('nap') || n.treaties.includes('alliance')) return false;
      const sharesBorder = PROVINCE_DEFS.some(p => state.world.provinces[p.id]?.controller === nid && p.adj.some(a => state.world.provinces[a]?.controller === 'player'));
      return sharesBorder;
    });
    for (const [nid, n] of borderCandidates) {
      const aggressive = nid === 'ostovya' || nid === 'kaldor';
      const ratio = n.militaryPower / Math.max(12000, state.macro.militaryPower);
      // Border warning when very hostile
      if (n.relation <= -45 && !n.warnedBorder && ratio >= 0.85 && Math.random() < 0.35) {
        n.warnedBorder = true;
        const wMsg = `${curDate} (Sınır Krizi): ${NATION_DEFS[nid].fullName} Paladya sınırına ağır birlik yığıyor; savaş riski yüksek!`;
        turnLogs.push({ type: 'amber', text: wMsg }); pushEvent(curDate, wMsg);
      } else if (n.relation > -30) {
        n.warnedBorder = false;
      }
      // Opportunistic strike check
      const minRatio = aggressive ? (playerWeakened ? 0.82 : 0.96) : (playerWeakened ? 1.05 : 1.22);
      if (n.relation <= -55 && ratio >= minRatio) {
        const strikeChance = Math.min(0.18, 0.05 + Math.max(0, (-n.relation - 55) * 0.002) + (ratio - minRatio) * 0.12 + (playerWeakened ? 0.04 : 0));
        if (Math.random() < strikeChance) {
          n.atWar = true; n.treaties = []; n.relation = -100; n.warnedBorder = false;
          const reason = playerBusyAtWar ? 'Paladya’nın başka cephede meşgul olmasını fırsat bilerek' : 'sınır geriliminin tırmanmasıyla';
          const atkMsg = `${curDate} (Fırsatçı Saldırı!): ${NATION_DEFS[nid].fullName}, ${reason} Paladya'ya savaş ilan etti!`;
          turnLogs.push({ type: 'rose', text: atkMsg }); pushEvent(curDate, atkMsg);
          aiStartedWarThisMonth = true;
          break;
        }
      }
    }
  }
  syncAllProvinceGarrisons();

  // Serona democratic sanction check
  const serona = state.world.nations.serona;
  if (state.macro.legitimacy < 45 && !serona.sanctioned) {
    serona.sanctioned = true; serona.treaties = serona.treaties.filter(t => t !== 'trade'); serona.relation = clamp(serona.relation - 18, -100, 100);
    const msg = `${curDate}: Serona Federasyonu demokratik gerileme nedeniyle Paladya'ya yaptırım başlattı!`;
    turnLogs.push({ type: 'rose', text: msg }); pushEvent(curDate, msg);
  }

  // Inter-nation autonomous diplomacy & world events (every ~3 months)
  if (state.meta.turn % 3 === 0) {
    const events = [
      () => {
        state.world.nations.serona.economyPower += 2450;
        state.world.nations.mantro.economyPower += 1820;
        state.world.interRelations.serona_mantro = clamp((state.world.interRelations.serona_mantro || 30) + 8, -100, 100);
        return `${curDate} (Dünya): Serona Federasyonu ile Mantro Deniz Cumhuriyeti deniz ticareti protokolü imzaladı.`;
      },
      () => {
        state.world.nations.ostovya.militaryPower += 2150;
        state.world.nations.cerpi.economyPower -= 980;
        state.world.interRelations.ostovya_cerpi = clamp((state.world.interRelations.ostovya_cerpi || -30) - 10, -100, 100);
        return `${curDate} (Dünya): Ostovya, Cerpi sınırına zırhlı birlik kaydırarak diplomatik baskıyı artırdı.`;
      },
      () => {
        state.world.nations.sarmatya.economyPower += 3120;
        state.world.nations.kaldor.militaryPower += 1740;
        state.world.interRelations.sarmatya_kaldor = clamp((state.world.interRelations.sarmatya_kaldor || 15) + 9, -100, 100);
        return `${curDate} (Dünya): Sarmatya Krallığı, Kaldor Cuntasına indirimli yakıt ve kredi paketi açtı.`;
      },
      () => {
        state.world.nations.ostovya.economyPower -= 1650;
        return `${curDate} (Dünya): Ostovya'nın doğu gaz havzasındaki teknik arıza ihracatı yavaşlattı.`;
      },
      () => {
        state.world.nations.mantro.militaryPower += 1550;
        return `${curDate} (Dünya): Mantro donanması İç Deniz'e iki yeni firkateyn indirdi.`;
      }
    ];
    const ev = events[Math.floor(Math.random() * events.length)]();
    pushEvent(curDate, ev);
    turnLogs.push({ type: 'amber', text: ev });
  }
}

export function resolveAutonomousWarTick(enemyId, enemy, curDate, turnLogs) {
  const eId = enemyId || enemy.id;
  const eDef = NATION_DEFS[eId];
  if (!eId || !eDef) return;
  const dir = state.world.militaryDirective || { stance: 'defend' };
  const activeWarsCount = Math.max(1, Object.values(state.world.nations).filter(x => x.atWar).length);
  const isWinter = [12, 1, 2].includes(state.meta.month);

  const eProvs = PROVINCE_DEFS.filter(p => state.world.provinces[p.id]?.controller === eId);
  const pProvs = PROVINCE_DEFS.filter(p => state.world.provinces[p.id]?.controller === 'player');
  if (eProvs.length === 0) {
    enemy.atWar = false; enemy.militaryPower = 0;
    if (dir.targetNation === eId) { dir.targetNation = null; dir.targetProvince = null; }
    return;
  }

  // Deduct troops tied down policing occupied provinces with resistance
  const occLocked = PROVINCE_DEFS.reduce((sum, p) => {
    const pSt = state.world.provinces[p.id];
    if (p.owner !== 'player' && pSt?.controller === 'player' && (pSt.resistance || 0) > 10) {
      return sum + Math.min(pSt.army || 0, 11000);
    }
    return sum;
  }, 0);
  const availableFrontPool = Math.max(6000, state.macro.militaryPower - occLocked);
  const perFrontArmy = availableFrontPool / activeWarsCount;
  const multiFrontLogistics = 1 / (1 + (activeWarsCount - 1) * 0.22);
  const exhaustionMod = 1 - Math.max(0, (state.macro.warExhaustion - 35) * 0.0065);
  const orgVal = state.macro.armyOrg ?? 90;
  const orgMod = orgVal < 30 ? 0.35 : (0.55 + (orgVal / 100) * 0.55);
  const stanceMult = dir.stance === 'offensive' ? 1.18 : (dir.stance === 'limited' ? 1.03 : 1.35);

  // Technology & military funding quality multipliers
  const milBudget = state.policies.military_spending?.active ? (state.policies.military_spending.value || 40) : 20;
  const pTechMult = (0.72 + ((state.macro.tech || 46) / 100) * 0.65) * (0.88 + Math.min(0.24, (milBudget / 120) * 0.24));
  const eTechMult = 0.72 + ((enemy.tech || 42) / 100) * 0.65;

  // Coalition combined coordination bonus for enemy
  const coalAlliesAtWar = (state.world.coalition || []).includes(eId)
    ? state.world.coalition.filter(cid => cid !== eId && state.world.nations[cid]?.atWar).length
    : 0;
  const coalBoost = 1 + coalAlliesAtWar * 0.14;

  // Select active front target province
  const inProgressTarget = eProvs.find(ep => (state.world.provinces[ep.id]?.captureProgress || 0) > 0 && state.world.provinces[ep.id]?.capturer === 'player');
  const marked = dir.targetProvince ? eProvs.find(ep => ep.id === dir.targetProvince) : null;
  const borderTarget = eProvs.find(ep => ep.adj.some(a => state.world.provinces[a]?.controller === 'player'));
  const target = marked || inProgressTarget || borderTarget || eProvs[0];
  const tSt = state.world.provinces[target.id];
  const isAmphibious = target && (target.id === 'ma_1' || !target.adj.some(a => state.world.provinces[a]?.controller === 'player'));
  const amphibMod = isAmphibious ? 0.72 : 1.0;

  const pEff = perFrontArmy * pTechMult * stanceMult * multiFrontLogistics * exhaustionMod * amphibMod * orgMod * (0.93 + Math.random() * 0.14);
  const eEff = Math.max(2000, enemy.militaryPower) * eTechMult * coalBoost * (0.93 + Math.random() * 0.14);
  const ratio = pEff / Math.max(1000, eEff);

  // Terrain, fort, urban siege & winter speed modifiers
  const terrainSpeed = (target.mtn ? 0.50 : 1.0) * (target.capital ? 0.55 : 1.0) * (1 / (1 + (tSt.fort || 0) * 0.16));
  const seasonSpeed = isWinter ? 0.62 : 1.0;
  const terrainCasMult = (target.mtn ? 1.45 : 1.0) * (target.capital ? 1.35 : 1.0) * (1 + (tSt.fort || 0) * 0.14);

  // Realistic asymmetric combat casualties
  const intensity = dir.stance === 'offensive' ? 1.0 : (dir.stance === 'limited' ? 0.62 : 0.34);
  const attackPenalty = dir.stance === 'defend' ? 0.55 : terrainCasMult;
  const pLoss = Math.min(Math.round(state.macro.militaryPower * 0.08), Math.round(Math.max(400, enemy.militaryPower * 0.052 * intensity * attackPenalty * (eTechMult / pTechMult))));
  const eLoss = Math.min(Math.round(enemy.militaryPower * 0.20), Math.round(Math.max(700, perFrontArmy * 0.08 * intensity * (pTechMult / eTechMult))));
  state.macro.militaryPower = Math.max(10000, state.macro.militaryPower - pLoss);
  enemy.militaryPower = Math.max(1200, enemy.militaryPower - eLoss);

  // Player advancing on enemy province (gradual 0 -> 100%)
  if (dir.stance !== 'defend' && ratio > 0.85) {
    // First push back if enemy was advancing on a player border province
    const threatenedPlayerProv = pProvs.find(pp => (state.world.provinces[pp.id]?.captureProgress || 0) > 0 && state.world.provinces[pp.id]?.capturer === eId);
    if (threatenedPlayerProv) {
      const tpSt = state.world.provinces[threatenedPlayerProv.id];
      const pushBack = Math.round(clamp((ratio - 0.9) * 26 * seasonSpeed, 10, 45));
      tpSt.captureProgress = Math.max(0, tpSt.captureProgress - pushBack);
      if (tpSt.captureProgress === 0) tpSt.capturer = null;
      turnLogs.push({ type: 'sky', text: `${curDate} (Karşı Taarruz): ${threatenedPlayerProv.name} hattında ${eDef.name} birlikleri geri püskürtüldü (Düşman ilerlemesi: %${Math.round(tpSt.captureProgress)}).` });
    } else {
      const baseGain = clamp((ratio - 0.6) * 55, 22, 70);
      const gain = Math.max(18, Math.round(baseGain * terrainSpeed * seasonSpeed * (dir.stance === 'limited' ? 0.72 : 1.0)));
      const prevProg = tSt.captureProgress || 0;
      tSt.captureProgress = Math.min(100, prevProg + gain);
      tSt.capturer = 'player';
      // Active combat damages province industry
      tSt.ind = Math.max(12, (tSt.ind || 50) - (dir.stance === 'offensive' ? 3 : 1));

      if (tSt.captureProgress >= 100) {
        tSt.controller = 'player';
        tSt.captureProgress = 0;
        tSt.capturer = null;
        if (target.owner !== 'player') tSt.resistance = 65;
        if (dir.targetProvince === target.id) dir.targetProvince = null;
        enemy.militaryPower = Math.max(1000, Math.round(enemy.militaryPower * 0.85));

        if (!enemy.homelandMobilized && eProvs.length > 1) {
          enemy.homelandMobilized = true;
          const emergency = Math.round(Math.max(8000, enemy.economyPower * 0.28));
          enemy.militaryPower += emergency;
          const hmMsg = `${curDate} (Vatan Savunması): ${eDef.fullName} topraklarının işgali üzerine genel seferberlik ilan etti (+${fmtNum(emergency)} asker)!`;
          turnLogs.push({ type: 'rose', text: hmMsg }); pushEvent(curDate, hmMsg);
        }

        const msg = `${curDate} (Cephe): Ordularımız ${target.name} eyaletini ele geçirdi! (Kayıplar: Paladya -${fmtNum(pLoss)}, ${eDef.name} -${fmtNum(eLoss)})`;
        turnLogs.push({ type: 'emerald', text: msg }); pushEvent(curDate, msg);
        triggerGeopoliticalBacklash(eId, 'capture', curDate, turnLogs);

        const remaining = PROVINCE_DEFS.filter(p => state.world.provinces[p.id]?.controller === eId);
        if (remaining.length === 0) {
          enemy.atWar = false;
          enemy.militaryPower = 0;
          state.macro.prestige = clamp(state.macro.prestige + 6, 5, 100);
          if (dir.targetNation === eId) { dir.targetNation = null; dir.targetProvince = null; dir.stance = 'defend'; dir.text = 'İlhak sonrası işgal güvenliği'; }
          const capMsg = `${curDate} (İlhak): ${eDef.fullName} teslim oldu! Tüm toprakları Paladya kontrolüne geçti; işgal bölgelerinde direniş ve uluslararası tepki başladı.`;
          turnLogs.push({ type: 'emerald', text: capMsg }); pushEvent(curDate, capMsg);
          triggerGeopoliticalBacklash(eId, 'annex', curDate, turnLogs);
        }
      } else {
        const notes = [];
        if (isWinter) notes.push('Kış');
        if (target.mtn) notes.push('Dağlık');
        if (target.capital) notes.push('Şehir Savaşı');
        if (orgVal < 30) notes.push('Düşük Org');
        const noteStr = notes.length ? ` [${notes.join(', ')}]` : '';
        turnLogs.push({ type: 'sky', text: `${curDate} (Cephe): ${target.name} hattında ilerleme %${Math.round(prevProg)} → %${Math.round(tSt.captureProgress)}${noteStr} (Paladya -${fmtNum(pLoss)}, ${eDef.name} -${fmtNum(eLoss)}).` });
      }
    }
  } else if (dir.stance === 'defend' && ratio > 1.15 && pProvs.some(pp => state.world.provinces[pp.id]?.capturer === eId)) {
    const held = pProvs.find(pp => state.world.provinces[pp.id]?.capturer === eId);
    const hSt = state.world.provinces[held.id];
    hSt.captureProgress = Math.max(0, hSt.captureProgress - 18);
    if (hSt.captureProgress === 0) hSt.capturer = null;
    turnLogs.push({ type: 'sky', text: `${curDate} (Savunma): ${held.name} hattında ${eDef.name} geriletildi (%${Math.round(hSt.captureProgress)}) (Paladya -${fmtNum(pLoss)}, ${eDef.name} -${fmtNum(eLoss)}).` });
  } else if (ratio < (dir.stance === 'defend' ? 1.0 : 0.85) && pProvs.length > 0) {
    // Enemy counterattack: first push back player progress if any, otherwise advance into a player border province
    if ((tSt.captureProgress || 0) > 0 && tSt.capturer === 'player') {
      const pushBack = Math.max(6, Math.round(clamp((1 / Math.max(0.25, ratio) - 0.9) * 20 * seasonSpeed, 8, 36)));
      tSt.captureProgress = Math.max(0, tSt.captureProgress - pushBack);
      if (tSt.captureProgress === 0) tSt.capturer = null;
      turnLogs.push({ type: 'rose', text: `${curDate} (Karşı Taarruz): ${eDef.name} ordusu ${target.name} hattında ilerlememizi %${Math.round(tSt.captureProgress)} seviyesine geriletti!` });
    } else {
      const pTarget = pProvs.find(pp => (state.world.provinces[pp.id]?.captureProgress || 0) > 0 && state.world.provinces[pp.id]?.capturer === eId)
        || pProvs.find(pp => pp.id !== 'pa_3' && pp.adj.some(a => state.world.provinces[a]?.controller === eId))
        || pProvs.find(pp => pp.adj.some(a => state.world.provinces[a]?.controller === eId));
      if (pTarget) {
        const ptSt = state.world.provinces[pTarget.id];
        const pDefSpeed = (pTarget.mtn ? 0.50 : 1.0) * (pTarget.capital ? 0.55 : 1.0) * (1 / (1 + (ptSt.fort || 0) * 0.16)) * seasonSpeed;
        const eGain = Math.max(10, Math.round(clamp((1.5 - ratio) * 40, 18, 60) * pDefSpeed * (dir.stance === 'defend' ? 0.6 : 1)));
        ptSt.captureProgress = Math.min(100, (ptSt.captureProgress || 0) + eGain);
        ptSt.capturer = eId;
        ptSt.ind = Math.max(12, (ptSt.ind || 50) - 2);
        if (ptSt.captureProgress >= 100) {
          ptSt.controller = eId;
          ptSt.captureProgress = 0;
          ptSt.capturer = null;
          state.macro.stability = clamp(state.macro.stability - 6, 5, 100);
          const msg = `${curDate} (Cephe): ${eDef.fullName} birlikleri ${pTarget.name} eyaletini işgal etti!`;
          turnLogs.push({ type: 'rose', text: msg }); pushEvent(curDate, msg);
        } else {
          turnLogs.push({ type: 'rose', text: `${curDate} (Savunma Alarmı): ${eDef.name} ordusu ${pTarget.name} eyaletinde %${Math.round(ptSt.captureProgress)} işgal ilerlemesine ulaştı!` });
        }
      }
    }
  } else {
    const stanceText = dir.stance === 'defend' ? 'savunma hattında tutuldu (Org toparlandı)' : 'kilitlendi; mevzi çatışmaları sürdü';
    turnLogs.push({ type: 'amber', text: `${curDate} (Cephe): ${eDef.name} hattı ${stanceText} (Paladya -${fmtNum(pLoss)}, ${eDef.name} -${fmtNum(eLoss)}).` });
  }

  syncProvinceGarrisonsForNation('player', state.macro.militaryPower);
  syncProvinceGarrisonsForNation(eId, enemy.militaryPower);
}

export function resolveEspionageOp(mission, curDate, turnLogs) {
  const nName = NATION_DEFS[mission.nationId].fullName;
  const op = state.espionage.operatives.find(o => o.id === mission.operativeId);
  const isSabSpec = op && (op.specialty || '').includes('Sabotaj') && mission.type === 'sabotage';
  const baseRisk = state.espionage.upgrades.includes('counter') ? 0.14 : 0.28;
  const risk = Math.max(0.08, baseRisk - (isSabSpec ? 0.06 : 0));
  if (op) op.status = 'network';
  if (Math.random() < risk) {
    const targetSt = state.world.nations[mission.nationId];
    targetSt.relation = clamp(targetSt.relation - 22, -100, 100);
    state.macro.prestige = clamp(state.macro.prestige - 10, 5, 100);
    state.espionage.networks[mission.nationId] = clamp((state.espionage.networks[mission.nationId] || 0) - 18, 0, 100);
    if (op) { op.burnedUntilTurn = state.meta.turn + 3; op.status = 'idle'; }
    const msg = `${curDate} (Skandal): ${nName} içindeki "${mission.label}" operasyonu ifşa oldu! ${op ? `${op.name} 3 ay deşifre oldu ve ağ -%18 zayıfladı.` : ''}`;
    turnLogs.push({ type: 'rose', text: msg }); pushEvent(curDate, msg);
    const hostileOp = mission.type === 'sabotage' || mission.type === 'fund_opp' || mission.type === 'steal_tech';
    if (hostileOp && !inTruce(mission.nationId) && isNationAlive(mission.nationId) && !targetSt.atWar && !targetSt.treaties.includes('alliance') && targetSt.relation <= -55 && targetSt.militaryPower >= state.macro.militaryPower * 0.65 && Math.random() < 0.35) {
      targetSt.atWar = true; targetSt.treaties = []; targetSt.relation = -100;
      const wMsg = `${curDate} (Casusluk Savaşı!): ${nName}, ifşa olan gizli operasyonu savaş sebebi sayarak Paladya'ya savaş ilan etti!`;
      turnLogs.push({ type: 'rose', text: wMsg }); pushEvent(curDate, wMsg);
    }
  } else {
    const psy = state.espionage.upgrades.includes('psyops') ? 1.35 : 1.0;
    if (mission.type === 'sabotage') {
      state.world.nations[mission.nationId].economyPower = Math.max(15000, Math.round(state.world.nations[mission.nationId].economyPower * (1 - 0.08 * psy)));
      state.world.nations[mission.nationId].militaryPower = Math.max(10000, Math.round(state.world.nations[mission.nationId].militaryPower * (1 - 0.06 * psy)));
    } else if (mission.type === 'fund_opp') {
      state.world.nations[mission.nationId].militaryPower = Math.max(10000, Math.round(state.world.nations[mission.nationId].militaryPower * (1 - 0.05 * psy)));
    } else if (mission.type === 'steal_intel') {
      state.macro.politicalCapital = clamp(state.macro.politicalCapital + 4, 0, 30);
    } else if (mission.type === 'steal_tech') {
      const tTech = state.world.nations[mission.nationId]?.tech || 42;
      const gap = Math.max(0, tTech - (state.macro.tech || 46));
      const gain = Number(Math.min(5.0, (1.4 + gap * 0.22) * psy).toFixed(1));
      state.macro.tech = clamp(Number(((state.macro.tech || 46) + gain).toFixed(2)), 10, 100);
      const tMsg = `${curDate} (Teknoloji Çalma): ${nName} Ar-Ge arşivlerinden sızdırılan veriler Paladya Teknolojisini +${gain} yükseltti!`;
      turnLogs.push({ type: 'emerald', text: tMsg }); pushEvent(curDate, tMsg);
      return;
    }
    const msg = `${curDate} (İstihbarat): ${nName} hedefindeki "${mission.label}" operasyonu başarıyla tamamlandı.`;
    turnLogs.push({ type: 'emerald', text: msg }); pushEvent(curDate, msg);
  }
}

export function getMonthsUntilElection() {
  const ey = state.parliament?.nextElection?.year || 1978;
  const em = state.parliament?.nextElection?.month || 5;
  return Math.max(0, (ey - state.meta.year) * 12 + (em - state.meta.month));
}

export function runElection(curDate, turnLogs) {
  const app = getOverallApproval();
  const krpSeats = clamp(Math.round((app - 8) * 2.15), 14, 148);
  const rem = 200 - krpSeats;
  const dis = id => Math.max(10, 100 - (state.voters?.[id]?.happiness ?? 50));
  const wAbp  = (dis('religious') + dis('conservatives') + dis('farmers') + dis('parents')) / 4 * 1.22;
  const wMbc  = (dis('patriots') + dis('conservatives') + dis('farmers')) / 3 * 0.85;
  const wHsb  = (dis('socialists') + dis('unionists') + dis('poor') + dis('stateEmployees')) / 4 * 0.68;
  const wLib  = (dis('liberals') + dis('capitalists') + dis('wealthy') + dis('youth')) / 4 * 0.32;
  const wTot  = Math.max(1, wAbp + wMbc + wHsb + wLib);
  const abp  = Math.max(12, Math.round(rem * (wAbp / wTot)));
  const mbc  = Math.max(8, Math.round(rem * (wMbc / wTot)));
  const hsb  = Math.max(6, Math.round(rem * (wHsb / wTot)));
  const lib  = Math.max(3, 200 - krpSeats - abp - mbc - hsb);
  state.parliament.parties.krp.seats = krpSeats;
  state.parliament.parties.abp.seats = abp;
  state.parliament.parties.mbc.seats = mbc;
  state.parliament.parties.hsb.seats = hsb;
  state.parliament.parties.lib.seats = lib;
  state.parliament.coalitionPartner = null;
  state.parliament.nextElection.year += 4;

  const topOpp = Math.max(abp, mbc, hsb, lib);
  const lostElection = app < 34 || (krpSeats < 62);
  const needsCoalition = !lostElection && krpSeats < 101;
  const msg = lostElection
    ? `${curDate} (SEÇİM YENİLGİSİ): Halk desteği %${app} ile KRP sadece ${krpSeats} sandalye alabildi; muhalefet seçimi kazandı!`
    : needsCoalition
      ? `${curDate} (KOALİSYON MECLİSİ): KRP ${krpSeats} sandalye ile güçlü çıktı ama çoğunluk (101) için koalisyon pazarlığı gerekiyor!`
      : `${curDate} (SEÇİM ZAFERİ): Genel seçimler tamamlandı! Halk desteği %${app} ile KRP ${krpSeats} sandalye kazanarak tek başına iktidar oldu.`;
  state.parliament.legislativeLog.unshift(msg);
  turnLogs.push({ type: lostElection ? 'rose' : (needsCoalition ? 'amber' : 'emerald'), text: msg }); pushEvent(curDate, msg);
  rebuildParliament3DSeats();

  return { lostElection, krpSeats, app };
}

// Gizli ölçü: oyuncuya hiçbir zaman gösterilmez
export function isDemirhanRight() {
  const why = state.meta.bio?.why || 'sadik';
  let score = 0;
  Object.entries(state.storyArcs?.arcs || {}).forEach(([id, arc]) => {
    (arc.history || []).forEach(h => {
      score += STORY_ARC_DEFS[id]?.stances.find(x => x.id === h.stance)?.t?.[why] || 0;
    });
  });
  if (why === 'nefes') {
    const hist = state.promises?.history || [];
    score += clamp(hist.filter(p => p.status === 'broken').length - hist.filter(p => p.status === 'kept').length, -3, 3);
  }
  return score >= 0;
}

export function resolveFinale(tell) {
  const right = isDemirhanRight();
  const result = runElection(formatDate(state.meta.year, state.meta.month), []);
  const night = {
    cagirdi: 'Son sözünü yıllardır içinde taşıdın.',
    duraksadi: 'O bir anı hâlâ sayıyorsun.',
    toparladi: 'O gece düzelttiğin koltuk hâlâ gözünün önünde.'
  }[state.meta.bio?.night || 'cagirdi'];
  const ending = right
    ? (tell ? ['İlk Kez Koltuğu Seçmedin', 'Demirhan senin hakkında haklıydı. Bunu kürsüden kendin söyledin.']
            : ['Tarif Ettiği Adam', 'Sustun. Demirhan’ın o gece tarif ettiği adam artık sensin.'])
    : (tell ? ['O Geceyle Birlikte', 'Demirhan yanılmıştı. Yine de halk seni o geceyle birlikte tartacak.']
            : ['Mühürlü Cumhuriyet', 'Demirhan yanılmıştı. Ama cumhuriyet hâlâ bir sırrın üzerinde; sıra bir gün halefine gelecek.']);
  const vote = result.lostElection
    ? 'Sandıktan muhalefet çıktı. Köşkten ayrılıyorsun.'
    : 'Seçimi KRP kazandı. Köşkte kalıyorsun.';
  const files = Object.values(STORY_ARC_DEFS).map(def => {
    const h = state.storyArcs?.arcs?.[def.id]?.history || [];
    const last = h[h.length - 1];
    return `• ${def.title}: ${last ? last.choiceTitle : 'Kapanmadan kaldı.'}`;
  });
  state.meta.pendingDilemma = null;
  state.meta.gameOver = {
    final: true,
    badge: 'FİNAL',
    title: ending[0],
    reason: [ending[1], night, vote, '', ...files].join('\n')
  };
}

export function buildCompactWorldContext(steps, baseLogs) {
  const net = state.macro.income - state.macro.expense;
  const nationsLine = Object.keys(NATION_DEFS)
    .filter(id => id !== 'player')
    .map(id => `${id}:${state.world.nations[id]?.relation ?? 0}${state.world.nations[id]?.atWar ? '(SAVAŞ)' : ''}`)
    .join(', ');
  const topPol = POLICY_DEFS
    .filter(p => state.policies[p.id]?.active)
    .slice(0, 8)
    .map(p => `${p.short}=${state.policies[p.id].value.toFixed(1)}`)
    .join(', ');
  const lastEv = (state.history.recentEvents || []).slice(0, 3).map(e => typeof e === 'string' ? e : e.text).join(' | ');
  const monthEv = (baseLogs || []).slice(0, 3).map(l => l.text).join(' | ');
  const signedNow = (state.world.pendingTurnTreaties || []).map(t =>
    `${t.nationName} — ${t.label}${t.summary ? ` (${t.summary})` : ''}${t.cashCost > 0 ? ` [Peşin -${t.cashCost}M$]` : ''}`
  ).join(' ; ');
  return [
    `Tarih: ${formatDate(state.meta.year, state.meta.month)} (+${steps} ay) | ${getCurrentEraAct().num}: ${getCurrentEraAct().title}`,
    PALADYA_WORLD_LORE,
    `Lider: ${getPresidentBioSummary(false)}`,
    `Gizli Gündem Dosyaları: ${getActiveStoryArcsSummary()}`,
    `Ekonomi: Net ${net >= 0 ? '+' : ''}${net}M$, Hazine ${state.macro.treasury}M$, Enf %${state.macro.inflation.toFixed(1)}, GSYH %${state.macro.gdpGrowth.toFixed(1)}, İşsizlik %${state.macro.unemployment.toFixed(1)}`,
    `Siyaset: Destek %${getOverallApproval()}, İstikrar %${state.macro.stability}, Meşruiyet %${state.macro.legitimacy}, İtibar ${state.macro.prestige}`,
    `Komşular: ${nationsLine}`,
    `Politikalar: ${topPol}`,
    signedNow ? `BU DÖNEM İMZALANAN ANLAŞMALAR (MUTLAKA DEĞERLENDİR): ${signedNow}` : '',
    monthEv ? `Dönem Akışı: ${monthEv}` : '',
    lastEv ? `Son Olaylar: ${lastEv}` : ''
  ].filter(Boolean).join('\n');
}

export function parseStreamedTurnSim(raw) {
  const str = String(raw || '').trim();
  if (!str) return null;
  const markerIdx = str.search(/\n?---ETK[İI]---/i);
  if (markerIdx !== -1) {
    const textPart = str.slice(0, markerIdx).trim();
    const jsonPart = str.slice(markerIdx).replace(/^\s*---ETK[İI]---\s*/i, '').trim();
    const data = parseJsonResponse(jsonPart) || {};
    const lines = textPart.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    let headline = data.headline || '';
    let narrativeLines = [];
    lines.forEach((ln, idx) => {
      if (idx === 0 && /^MANŞET\s*:/i.test(ln)) {
        headline = ln.replace(/^MANŞET\s*:/i, '').trim() || headline;
      } else {
        narrativeLines.push(ln);
      }
    });
    const narrative = narrativeLines.join(' ').trim() || data.narrative || '';
    if (headline || narrative) {
      return {
        headline: headline || 'Dönem Değerlendirmesi',
        narrative,
        orderOutcomes: Array.isArray(data.orderOutcomes) ? data.orderOutcomes : [],
        events: Array.isArray(data.events) ? data.events : [],
        effects: (data.effects && typeof data.effects === 'object') ? data.effects : {},
        voters: Array.isArray(data.voters) ? data.voters : []
      };
    }
  }
  const p = parseJsonResponse(str);
  if (p && (p.narrative || p.headline)) return p;
  const plain = str.replace(/```[\s\S]*?```/g, '').replace(/[{}"]/g, ' ').replace(/\s+/g, ' ').trim();
  if (plain.length >= 24) {
    return { headline: 'Dönem Değerlendirmesi', narrative: plain.slice(0, 320), orderOutcomes: [], events: [], effects: {} };
  }
  return null;
}

export async function runAITurnSimulation(steps, baseLogs, queuedOrders = [], onPartial = null) {
  if (!ui.useFirebaseAI && !ui.geminiApiKey) {
    showToast('Dönem değerlendirmesi için Ayarlar’dan bağlantıyı etkinleştirin.', 'rose');
    return null;
  }
  const compactCtx = buildCompactWorldContext(steps, baseLogs);
  const ordersBlock = queuedOrders.length
    ? `
BAŞKANIN BU DÖNEM İÇİN VERDİĞİ EMİRLER (Her birini gerçekçi biçimde uygula veya sonucu bildir):
` +
      queuedOrders.map((o, i) => `${i + 1}. ${o.text}`).join('\n')
    : '';
  const hasTreaties = (state.world.pendingTurnTreaties || []).length > 0;
  const voterHint = VOTER_DEFS.map(v => `${v.id}:${v.name}`).join(', ');
  const treatyRule = hasTreaties
    ? '\nÖNEMLİ: "BU DÖNEM İMZALANAN ANLAŞMALAR" satırındaki anlaşmayı manşet ve analizde MUTLAKA değerlendir; Palad halkının (ilgili seçmen kesimlerinin) bu anlaşmaya somut tepkisini voters dizisinde yansıt (ör. ideolojik/ekonomik kazananlar artı, rahatsız kesimler eksi).'
    : '';
  const prompt = `Sen 1974-2000 "Paladya Cumhuriyeti" strateji oyununun ana simülasyon beynisin.
Aşağıdaki özete${queuedOrders.length ? ' ve Başkanın verdiği emirlere' : ''} göre gerçekçi, sebep-sonuç odaklı bir dönem gelişmesi üret.${treatyRule}
FORMAT (JSON veya kod bloğu ile başlama, doğrudan metni yaz):
1. satır: MANŞET: <kısa çarpıcı manşet>
2. satır: <2-3 cümle ciddi, doğal Türkçe dönem analizi>
3. satır: ---ETKI---
4. satır (tek satır geçerli JSON): {"orderOutcomes":[{"order":"Emrin özeti","status":"uygulandı|kısmi|reddedildi","result":"1 cümle somut sonuç"}],"events":[{"type":"amber|rose|emerald|sky","text":"Kısa somut gelişme"}],"voters":[{"id":"secmen_id","delta":4}],"effects":{"treasuryDelta":0,"stabilityDelta":0,"legitimacyDelta":0,"prestigeDelta":0,"inflationDelta":0,"militaryDelta":0,"nationRel":{"ostovya":0,"serona":0,"sarmatya":0,"cerpi":0,"mantro":0,"kaldor":0}}}
Sınırlar: treasuryDelta -150..150, stabilityDelta -6..6, legitimacyDelta -5..5, prestigeDelta -5..5, inflationDelta -1.0..1.0, militaryDelta -6000..8000, nationRel -12..12, voters en fazla 3 seçmen (-8..8). Seçmen ID'leri: ${voterHint}.${queuedOrders.length ? ' orderOutcomes dizisinde her emir için bir öğe döndür.' : ' Emir yoksa orderOutcomes boş dizi [] olsun.'}
${compactCtx}${ordersBlock}`;

  const res = await requestLiveAI({
    prompt,
    jsonMode: false,
    ladder: [
      { model: ui.simModel || 'gemini-helium', thinking: 'MINIMAL', wait: 12000 },
      { model: 'gemini-3.5-flash-lite', thinking: 'MINIMAL', wait: 10000 }
    ],
    onChunk: chunk => {
      if (!onPartial) return;
      const visible = chunk.split(/\n?---ETK/i)[0].trim();
      if (!visible) return;
      const lns = visible.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
      let hl = '';
      let body = '';
      if (lns.length && /^MANŞET\s*:/i.test(lns[0])) {
        hl = lns[0].replace(/^MANŞET\s*:/i, '').trim();
        body = lns.slice(1).join(' ').trim();
      } else {
        body = visible;
      }
      onPartial(hl, body);
    },
    validate: raw => parseStreamedTurnSim(raw)
  });
  if (res.ok && res.parsed) {
    res.parsed._usedModel = res.model;
    return res.parsed;
  }
  if (res.error) ui.firebaseLastStatus = `⚠ Dönem değerlendirmesi hatası: ${res.error.slice(0, 120)}`;
  return null;
}

export function renderTurnLogsHtml(logs) {
  return logs.length
    ? logs.map(l => {
        const dot = l.type === 'emerald' ? 'bg-emerald-400' : l.type === 'rose' ? 'bg-rose-400' : l.type === 'sky' ? 'bg-sky-400' : 'bg-amber-400';
        return `<div class="flex items-start gap-2 bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-700"><span class="w-2 h-2 rounded-full ${dot} mt-1 shrink-0"></span><span>${l.text}</span></div>`;
      }).join('')
    : `<div class="bg-slate-50 border border-slate-200 rounded-lg p-3 text-slate-700">Gelir: <strong>+${state.macro.income} M$</strong> • Gider: <strong>-${state.macro.expense} M$</strong> • Halk Desteği: <strong>%${getOverallApproval()}</strong></div>`;
}

export async function advanceTurns(count) {
  if (ui.turnPending) return;
  if (state.meta.pendingDilemma) { openDilemmaModal(state.meta.pendingDilemma); return; }
  ui.turnPending = true;
  const btn = document.getElementById('btn-next-turn');
  const origHtml = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<span class="animate-pulse">Simüle ediliyor...</span>`;
  }
  updateBgReportPill('hidden', '');
  try {
    sfxTurn();
    const logs = [];
    let steps = 0, pauseReason = null;
    for (let i = 0; i < count; i++) {
      steps++;
      const reason = processSingleMonth(logs);
      if (reason) pauseReason = reason;
      if (state.meta.gameOver || state.meta.pendingDilemma?.final) { sfxAlert(); break; }
    }

    if (state.meta.pendingDilemma?.final) {
      saveState();
      renderAll();
      openDilemmaModal(state.meta.pendingDilemma);
      return;
    }

    const ordersToRun = (state.queuedOrders || []).slice();
    const pendingStoryBeat = state.meta.storyBeatDue || null;
    const needDilemma = !pendingStoryBeat && !!state.meta.dilemmaDue;
    const needPersonal = !pendingStoryBeat && !needDilemma && !!state.meta.personalEventDue;
    const reportTitle = pauseReason ? `⏸️ ${pauseReason}` : `Dönem Raporu (${steps} Ay • ${formatDate(state.meta.year, state.meta.month)})`;
    const showLiveReportNow = !pendingStoryBeat && !needDilemma && !needPersonal && (ui.useFirebaseAI || ui.geminiApiKey);
    if (showLiveReportNow) {
      saveState();
      renderAll();
      const liveShell = `
        <div id="turn-ai-live-box" class="bg-sky-50 border border-sky-200 rounded-xl p-3 space-y-1.5">
          <div class="flex items-center justify-between gap-2">
            <span id="turn-ai-live-headline" class="font-extrabold text-sky-900 text-xs">Stratejik Dönem Değerlendirmesi</span>
            <span class="text-[10px] font-mono-num bg-white border border-sky-200 text-sky-700 px-1.5 py-0.5 rounded font-bold shrink-0">${formatDate(state.meta.year, state.meta.month)}</span>
          </div>
          <p id="turn-ai-live-text" class="text-slate-700 leading-relaxed"><span class="text-slate-400 italic">Dönem değerlendirmesi yazılıyor...</span></p>
        </div>
        <div id="turn-logs-wrap" class="space-y-1.5 mt-2">${renderTurnLogsHtml(logs)}</div>`;
      openReportModal(reportTitle, liveShell);
    }
    // Run primary turn simulation and secondary event AI IN PARALLEL (aiRateGuard spaces starts by 320ms)
    const simPromise = runAITurnSimulation(steps, logs, ordersToRun, (hl, body) => {
      if (!showLiveReportNow) return;
      const hlEl = document.getElementById('turn-ai-live-headline');
      const txtEl = document.getElementById('turn-ai-live-text');
      if (hlEl && hl) hlEl.textContent = hl;
      if (txtEl && body) txtEl.textContent = body;
    }).catch(() => null);

    let secondaryPromise = Promise.resolve(null);
    let secondaryKind = null;
    if (pendingStoryBeat) {
      secondaryKind = 'story';
      secondaryPromise = generateAIStoryDilemma(pendingStoryBeat, logs).catch(() => null);
    } else if (needDilemma) {
      secondaryKind = 'dilemma';
      secondaryPromise = generateAIDilemma(logs).catch(() => null);
    } else if (needPersonal) {
      secondaryKind = 'personal';
      secondaryPromise = generateAIPersonalEvent(logs).catch(() => null);
    }

    const [aiSim, secondaryResult] = await Promise.all([simPromise, secondaryPromise]);
    let aiDilemma = null;
    let aiPersonal = null;
    if (secondaryKind === 'story') {
      aiDilemma = secondaryResult;
      state.meta.storyBeatDue = null;
      if (aiDilemma) {
        state.meta.pendingDilemma = aiDilemma;
        state.meta.dilemmaHistory = [...(state.meta.dilemmaHistory || []).slice(-8), aiDilemma.title];
      }
    } else if (secondaryKind === 'dilemma') {
      aiDilemma = secondaryResult;
      state.meta.dilemmaDue = false;
      if (aiDilemma) {
        state.meta.pendingDilemma = aiDilemma;
        state.meta.dilemmaHistory = [...(state.meta.dilemmaHistory || []).slice(-8), aiDilemma.title];
      }
    } else if (secondaryKind === 'personal') {
      aiPersonal = secondaryResult;
      state.meta.personalEventDue = false;
      if (aiPersonal) {
        state.meta.pendingPersonalEvent = aiPersonal;
        state.personal.eventHistory = [...(state.personal.eventHistory || []).slice(-10), aiPersonal.title];
      }
    }
    if (ordersToRun.length) state.queuedOrders = [];
    if ((state.world.pendingTurnTreaties || []).length) state.world.pendingTurnTreaties = [];
    const hadSecondaryAIThisTurn = !!(pendingStoryBeat || needDilemma || needPersonal || state.meta.pendingDilemma || state.meta.pendingPersonalEvent);
    const willRefreshCabinetThisTurn = !hadSecondaryAIThisTurn && !state.meta.gameOver
      && (state.cabinetAgenda?.dossiers || []).length < 2
      && (state.meta.turn - (state.cabinetAgenda?.lastGeneratedTurn || 0)) >= 2;
    if (willRefreshCabinetThisTurn) {
      setTimeout(() => generateAICabinetDossiers(false), 2200);
    }
    let aiBannerHtml = '';
    if (aiSim) {
      const ef = aiSim.effects || {};
      const tags = [];
      if (Number(ef.treasuryDelta)) {
        const d = clamp(Math.round(Number(ef.treasuryDelta)), -120, 120);
        state.macro.treasury += d;
        tags.push({ text: `Hazine ${d > 0 ? '+' : ''}${d} M$`, good: d > 0 });
      }
      if (Number(ef.stabilityDelta)) {
        const d = clamp(Math.round(Number(ef.stabilityDelta)), -5, 5);
        state.macro.stability = clamp(state.macro.stability + d, 5, 100);
        tags.push({ text: `İstikrar ${d > 0 ? '+' : ''}${d}`, good: d > 0 });
      }
      if (Number(ef.legitimacyDelta)) {
        const d = clamp(Math.round(Number(ef.legitimacyDelta)), -4, 4);
        state.macro.legitimacy = clamp(state.macro.legitimacy + d, 5, 100);
        tags.push({ text: `Meşruiyet ${d > 0 ? '+' : ''}${d}`, good: d > 0 });
      }
      if (Number(ef.prestigeDelta)) {
        const d = clamp(Math.round(Number(ef.prestigeDelta)), -4, 4);
        state.macro.prestige = clamp(state.macro.prestige + d, 5, 100);
        tags.push({ text: `İtibar ${d > 0 ? '+' : ''}${d}`, good: d > 0 });
      }
      if (Number(ef.inflationDelta)) {
        const d = clamp(Number(ef.inflationDelta), -1.0, 1.0);
        state.macro.inflation = Math.max(0.5, Number((state.macro.inflation + d).toFixed(1)));
        tags.push({ text: `Enflasyon ${d > 0 ? '+' : ''}${d.toFixed(1)}%`, good: d < 0 });
      }
      if (Number(ef.militaryDelta)) {
        const d = clamp(Math.round(Number(ef.militaryDelta)), -6000, 8000);
        state.macro.militaryPower = Math.max(15000, state.macro.militaryPower + d);
        tags.push({ text: `Ordu ${d > 0 ? '+' : ''}${fmtNum(d)}`, good: d > 0 });
      }
      if (ef.nationRel && typeof ef.nationRel === 'object') {
        Object.entries(ef.nationRel).forEach(([nid, val]) => {
          if (state.world.nations[nid] && isNationAlive(nid) && Number(val)) {
            const d = clamp(Math.round(Number(val)), -8, 8);
            state.world.nations[nid].relation = clamp(state.world.nations[nid].relation + d, -100, 100);
            tags.push({ text: `${NATION_DEFS[nid]?.name || nid} ${d > 0 ? '+' : ''}${d}`, good: d > 0 });
          }
        });
      }
      if (Array.isArray(aiSim.voters)) {
        aiSim.voters.slice(0, 3).forEach(v => {
          if (!v || !state.voters[v.id]) return;
          const vd = clamp(Math.round(Number(v.delta || 0)), -8, 8);
          if (vd) {
            state.voters[v.id].happiness = clamp(Math.round(state.voters[v.id].happiness + vd), 5, 98);
            const vDef = VOTER_DEFS.find(x => x.id === v.id);
            tags.push({ text: `${vDef ? vDef.name : v.id} ${vd > 0 ? '+' : ''}${vd}`, good: vd > 0 });
          }
        });
      }
      if (Array.isArray(aiSim.events)) {
        aiSim.events.slice(0, 3).forEach(ev => {
          if (ev && ev.text) {
            const t = ['emerald', 'rose', 'sky', 'amber'].includes(ev.type) ? ev.type : 'sky';
            logs.unshift({ type: t, text: ev.text });
          }
        });
      }
      if (aiSim.headline) {
        pushEvent(formatDate(state.meta.year, state.meta.month), aiSim.headline);
      }
      const outcomes = Array.isArray(aiSim.orderOutcomes) ? aiSim.orderOutcomes.filter(o => o && (o.order || o.result)) : [];
      const ordersHtml = outcomes.length ? `
        <div class="mt-2 pt-2 border-t border-sky-200 space-y-1.5">
          <div class="text-[10px] font-extrabold uppercase tracking-wider text-amber-800">Uygulanan Başkanlık Emirleri (${outcomes.length})</div>
          ${outcomes.map(o => {
            const st = String(o.status || 'uygulandı').toLowerCase();
            const cls = st.includes('red') ? 'bg-rose-100 text-rose-700' : (st.includes('kıs') ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-700');
            return `<div class="bg-white border border-sky-100 rounded-lg p-2 text-[11px]">
              <div class="flex items-center justify-between gap-2">
                <span class="font-bold text-slate-800">${escapeHtml(o.order || 'Emir')}</span>
                <span class="px-1.5 py-0.2 rounded text-[9px] font-bold uppercase ${cls}">${escapeHtml(o.status || 'uygulandı')}</span>
              </div>
              <div class="text-slate-600 mt-0.5">${escapeHtml(o.result || '')}</div>
            </div>`;
          }).join('')}
        </div>` : '';
      aiBannerHtml = `
        <div class="bg-sky-50 border border-sky-200 rounded-xl p-3 space-y-1.5">
          <div class="flex items-center justify-between gap-2">
            <span class="font-extrabold text-sky-900 text-xs">${escapeHtml(aiSim.headline || 'Stratejik Dönem Değerlendirmesi')}</span>
            <span class="text-[10px] font-mono-num bg-white border border-sky-200 text-sky-700 px-1.5 py-0.5 rounded font-bold shrink-0">${formatDate(state.meta.year, state.meta.month)}</span>
          </div>
          <p class="text-slate-700 leading-relaxed">${escapeHtml(aiSim.narrative || '')}</p>
          ${ordersHtml}
          ${tags.length ? `<div class="pt-1.5 border-t border-sky-200/80 flex flex-wrap gap-1.5 text-[10px] font-mono-num font-bold">${tags.map(t => `<span class="px-1.5 py-0.5 rounded ${t.good ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'}">${t.text}</span>`).join('')}</div>` : ''}
        </div>`;
    } else if (ui.useFirebaseAI || ui.geminiApiKey) {
      aiBannerHtml = `
        <div class="bg-amber-50 border border-amber-200 rounded-xl p-2.5 text-[11px] text-amber-900">
          <strong>Dönem Değerlendirmesi Geçici Olarak Alınamadı:</strong> İletişim yoğunluğu nedeniyle bu turun yazılı özeti gecikti; devlet ekonomisi ve politikaları normal işledi.
        </div>`;
    }

    saveState();
    renderAll();

    const rep = document.getElementById('modal-report');
    if (!showLiveReportNow || (rep && !rep.classList.contains('hidden'))) {
      openReportModal(reportTitle, aiBannerHtml + renderTurnLogsHtml(logs));
    } else {
      openNextEvent();
    }
    // Proactive Live AI Foreign Leader Diplomatic Telegram (only on calm turns without cabinet/dilemma collision)
    if (!hadSecondaryAIThisTurn && !willRefreshCabinetThisTurn && !state.meta.gameOver && !state.meta.pendingDilemma && !state.meta.pendingPersonalEvent) {
      setTimeout(() => { if (typeof window._maybeTriggerDiplomaticTelegram === 'function') window._maybeTriggerDiplomaticTelegram().catch(() => {}); }, 1600);
    }
  } finally {
    ui.turnPending = false;
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = origHtml;
    }
  }
}

/* =========================================================================
   6. SCREEN 1: 7-SECTOR RADIAL WEB + PAN/ZOOM + 21 VOTERS + CENTERED MODALS
   ========================================================================= */
export function getPlayerRegimeProfile() {
  const r = (id) => (state.policies[id]?.active ? getPolicyNormRatio(POLICY_DEFS.find(x => x.id === id), state.policies[id].value) : 0);
  // Authoritarianism (0..100)
  const authRaw =
    r('internet_censorship') * 22 +
    r('detention_no_trial') * 22 +
    r('curfews') * 18 +
    r('death_penalty') * 14 +
    r('wire_tapping') * 15 +
    r('cctv_cameras') * 10 +
    r('armed_police') * 10 +
    r('racial_profiling') * 12 +
    r('id_cards') * 7 +
    Math.max(0, r('border_controls') - 0.5) * 14 -
    r('jury_trial') * 12 -
    r('legal_aid') * 10 -
    r('race_disc_act') * 10 -
    r('community_policing') * 8;
  const authScore = clamp(Math.round(22 + authRaw), 0, 100);

  // State/Socialist vs Free Market (0 = Free Market, 100 = State-Controlled)
  const stateRaw =
    r('labor_laws') * 16 +
    r('state_housing') * 14 +
    r('state_health') * 12 +
    r('state_pensions') * 10 +
    r('import_tariffs') * 18 -
    r('foreign_investor_breaks') * 18 -
    r('tax_shelters') * 14 -
    r('private_prisons') * 10 -
    r('school_vouchers') * 10;
  const stateEconScore = clamp(Math.round(45 + stateRaw), 0, 100);

  const tariffLvl = r('import_tariffs');
  const borderLvl = r('border_controls');
  const foreignAidLvl = r('foreign_aid');
  const milPosture = clamp((r('military_spending') * 0.65 + r('national_service') * 0.35), 0, 1);
  const energyIndep = clamp((r('clean_energy') * 0.55 + r('oil_drilling_sub') * 0.45), 0, 1);

  const authLabel = authScore >= 60 ? 'Otoriter' : (authScore >= 40 ? 'Sert Güvenlikçi' : (authScore <= 22 ? 'İleri Demokratik' : 'Parlamenter'));
  const econLabel = stateEconScore >= 62 ? 'Devletçi' : (stateEconScore <= 35 ? 'Serbest Piyasa' : 'Karma Ekonomi');
  return { authScore, stateEconScore, tariffLvl, borderLvl, foreignAidLvl, milPosture, energyIndep, authLabel, econLabel };
}

export function calcPlayerMonthlyTechGrowth() {
  const r = (id) => (state.policies[id]?.active ? getPolicyNormRatio(POLICY_DEFS.find(x => x.id === id), state.policies[id].value) : 0);
  const base = 0.06;
  const policyGain =
    r('science_funding') * 0.11 +
    r('tech_grants') * 0.09 +
    r('uni_grants') * 0.07 +
    r('tech_colleges') * 0.06 +
    r('robotics_grants') * 0.09 +
    r('space_program') * 0.10 +
    r('state_schools') * 0.04 +
    r('clean_energy') * 0.04 +
    r('hybrid_cars') * 0.03 -
    r('internet_censorship') * 0.08;

  // Tech transfer from trade/alliance partners with higher tech
  let transfer = 0;
  let transferPartner = null;
  Object.entries(state.world.nations).forEach(([nid, n]) => {
    if (!isNationAlive(nid) || n.atWar || n.sanctionedPlayer) return;
    if ((n.treaties.includes('trade') || n.treaties.includes('alliance')) && (n.tech || 42) > (state.macro.tech || 46)) {
      const gap = Math.min(25, (n.tech || 42) - (state.macro.tech || 46));
      const bonus = (n.treaties.includes('alliance') ? 0.05 : 0.03) + gap * 0.0025;
      if (bonus > transfer) { transfer = bonus; transferPartner = NATION_DEFS[nid].name; }
    }
  });

  const activeWars = Object.values(state.world.nations).filter(n => n.atWar).length;
  const majorSanctions = ['serona', 'mantro'].filter(nid => state.world.nations[nid]?.sanctionedPlayer).length;
  const brainDrain = (state.crises?.brain_drain?.severity || 0) >= 35;

  let mult = 1.0;
  if (activeWars > 0) mult *= Math.max(0.58, 1 - activeWars * 0.14);
  if (majorSanctions > 0) mult *= Math.max(0.68, 1 - majorSanctions * 0.16);
  if (brainDrain) mult *= 0.78;

  const total = Number(Math.max(-0.08, (base + policyGain + transfer) * mult).toFixed(3));
  return {
    total,
    base: Number(base.toFixed(3)),
    policyGain: Number(policyGain.toFixed(3)),
    transfer: Number(transfer.toFixed(3)),
    transferPartner,
    activeWars,
    majorSanctions,
    brainDrain
  };
}

export function getPolicyExternalImpacts(p, nv) {
  const ratio = getPolicyNormRatio(p, nv);
  const items = [];
  const add = (label, fmt, good) => items.push({ label, fmt, good });

  const rdMap = {
    science_funding: 0.11, tech_grants: 0.09, uni_grants: 0.07, tech_colleges: 0.06,
    robotics_grants: 0.09, space_program: 0.10, state_schools: 0.04, clean_energy: 0.04,
    hybrid_cars: 0.03, internet_censorship: -0.08
  };
  if (p.id in rdMap) {
    const rate = Number((rdMap[p.id] * ratio).toFixed(3));
    if (Math.abs(rate) >= 0.005) {
      add('Aylık Ar-Ge Hızı', `${rate > 0 ? '+' : ''}${rate.toFixed(2)}/ay`, rate > 0);
    }
  }

  const authPolicies = ['internet_censorship', 'detention_no_trial', 'curfews', 'death_penalty', 'wire_tapping', 'cctv_cameras', 'armed_police', 'racial_profiling', 'id_cards'];
  const demPolicies = ['jury_trial', 'legal_aid', 'race_disc_act', 'community_policing'];
  if (authPolicies.includes(p.id) && ratio > 0.25) {
    add('Serona (Demokratik Tepki)', `Otoriter Baskı ▲`, false);
  } else if (demPolicies.includes(p.id) && ratio > 0.25) {
    add('Serona (Rejim Uyumu)', `Demokratik İmaj ▲`, true);
  }

  if (p.id === 'import_tariffs') {
    if (ratio >= 0.55) add('Serona & Mantro (Ticaret)', `Gümrük Misillemesi ▼`, false);
    else add('Serona & Mantro (Ticaret)', `Serbest Ticaret Uyumu ▲`, true);
  } else if (p.id === 'foreign_investor_breaks' && ratio > 0.25) {
    add('Serona & Mantro (Yatırım)', `Ticaret Cazibesi ▲`, true);
  } else if (p.id === 'foreign_aid' && ratio > 0.2) {
    add('Cerpi & Komşu Nüfuzu', `+${(ratio * 1.2).toFixed(1)} İlişki/ay`, true);
  } else if (p.id === 'border_controls') {
    if (ratio >= 0.65) {
      add('Casusluk & Sınır Güvenliği', `Sızma Savunması ▲`, true);
      add('Kara Komşuları', `Sınır Gerilimi ▼`, false);
    } else if (ratio <= 0.3) {
      add('Sınır & Mülteci Baskısı', `Dış Krizlere Açık`, false);
    }
  } else if (p.id === 'military_spending' || p.id === 'national_service') {
    if (ratio >= 0.65) add('Ostovya & Kaldor', `Silahlanma Gerilimi ▼`, false);
    if (p.id === 'military_spending') add('Cephe Muharebe Kalitesi', `Teknoloji Çarpanı ▲`, true);
  } else if (p.id === 'clean_energy' || p.id === 'oil_drilling_sub') {
    add('Sarmatya/Ostovya Enerji Bağı', `Bağımlılık -%${Math.round(ratio * 45)}`, true);
  } else if (p.id === 'labor_laws' || p.id === 'state_housing') {
    if (ratio >= 0.6) add('Ostovya (İdeoloji)', `Devletçi Yakınlık ▲`, true);
  }
  return items;
}

export function formatPowerEstimate(val, intelPct) {
  if (intelPct >= 35) return fmtNum(val);
  const low = Math.round((val * 0.88) / 1000) * 1000;
  const high = Math.round((val * 1.12) / 1000) * 1000;
  return `~${fmtNum(low)} - ${fmtNum(high)}`;
}

