import { inTruce } from './state.js';
/**
 * PALADYA 1974 — Yapay Zeka İstemcisi (API Çağrıları, Kota & Hata Yönetimi)
 * NOT: Kullanıcıya ait kişisel API anahtarı koda gömülü değildir; yalnızca
 *      isteğe bağlı tarayıcı localStorage alanı (valerya_1974_gemini_key) okunur.
 */

import {
  CRISIS_DEFS,
  POLICY_DEFS
} from './policies.js';
import {
  NATION_DEFS,
  NEG_META,
  PARTY_DEFS,
  PROVINCE_DEFS,
  STORY_ARC_DEFS,
  STORY_STAGE_LABELS,
  TREATY_EFFECT_CAPS,
  TREATY_LABELS,
  PALADYA_WORLD_LORE,
  VOTER_DEFS
} from './factions.js';
import {
  DEFAULT_APPCHECK_DEBUG_TOKEN,
  FIREBASE_CONFIG,
  clamp,
  ensureStoryArcsState,
  fmtNum,
  formatDate,
  getActiveAdvisor,
  getChatHistory,
  getPolicyActionSpCost,
  isPolicyUnlocked,
  saveState,
  state,
  ui
} from './state.js';
import {
  calcBudgetBreakdown,
  calcPlayerMonthlyTechGrowth,
  formatPowerEstimate,
  getActiveStoryArcsSummary,
  getMaxManpower,
  getOverallApproval,
  getPendingRecruitTotal,
  getPersonalStateSummary,
  getPlayerRegimeProfile,
  getPolicyDisplayValue,
  getPolicyShortBadge,
  getPresidentBioSummary,
  isNationAlive,
  pushEvent,
  queuePolicyEffect,
  sanitizeDilemmaEffects,
  syncProvinceGarrisonsForNation,
  triggerGeopoliticalBacklash
} from './simulation.js';
import {
  applyNegotiationOutcome,
  escNeg,
  finalizeTreaty,
  renderNegotiationModal
} from './map.js';
import {
  renderAll,
  renderChat,
  renderPolicyLedger,
  showToast
} from './main.js';

export async function generateAIStoryDilemma(beat, turnLogs = []) {
  if (!beat || !STORY_ARC_DEFS[beat.arcId]) return null;
  if (!ui.useFirebaseAI && !ui.geminiApiKey) {
    showToast('Gizli gündem dosyası için Ayarlar üzerinden bağlantıyı etkinleştirin.', 'rose');
    return null;
  }
  ensureStoryArcsState(state);
  const def = STORY_ARC_DEFS[beat.arcId];
  const arc = state.storyArcs.arcs[beat.arcId];
  const stageNum = clamp(Number(beat.targetStage) || 1, 1, 3);
  const stageLbl = STORY_STAGE_LABELS[stageNum] || 'Kıvılcım';
  const curDate = formatDate(state.meta.year, state.meta.month);

  const linkedCtx = (def.links || []).map(lid => {
    const ld = STORY_ARC_DEFS[lid];
    const la = state.storyArcs.arcs[lid];
    if (!ld || !la) return '';
    return `${ld.id}(${ld.title}): ${STORY_STAGE_LABELS[la.stage]}, Gerilim %${Math.round(la.heat)}${la.stanceLabel ? `, Tavır: ${la.stanceLabel}` : ''}`;
  }).filter(Boolean).join(' | ');

  const prevSteps = (arc.history || []).map(h => `${h.date} (${STORY_STAGE_LABELS[h.stage]}): ${h.choiceTitle} -> ${h.outcome}`).join(' || ') || 'İlk temas (önceki karar yok)';
  const partiesLine = PARTY_DEFS.map(p => `${p.short}:${state.parliament?.parties?.[p.id]?.relation ?? 50}`).join(', ');
  const nationsLine = Object.entries(state.world?.nations || {})
    .filter(([id]) => isNationAlive(id))
    .map(([id, n]) => `${id}(${NATION_DEFS[id].name}):${n.relation}${n.atWar ? '[SAVAŞ]' : ''}${n.sanctionedPlayer ? '[AMBARGO]' : ''}`)
    .join(' | ');
  const stancesSpec = def.stances.map(s => `${s.id} (${s.label})`).join(' | ');

  const prompt = `Sen "Paladya 1974 — İç Deniz'in Gölgesinde" oyununun ANA HİKAYE KRİZ ZİNCİRİ motorusun.
Aşağıdaki CANLI oyun durumuna ve kesinleşmiş evren tarihçesine tam sadık kalarak bu hikaye aşaması için sürükleyici, politik ağırlığı yüksek, ÖZGÜN 1 adet karar dosyası üret.

DOSYA: ${def.title} | AŞAMA: ${stageLbl} (${stageNum}/3) | TARİH: ${curDate}
EVREN CANON ÖZETİ:
${PALADYA_WORLD_LORE}
CUMHURBAŞKANI BİYOGRAFİSİ:
${getPresidentBioSummary(false)}

CUMHURBAŞKANININ GİZLİ GEÇMİŞİ (kamu bilmez): seçilme nedeni=${state.meta.bio?.why || 'sadik'}, o gece=${state.meta.bio?.night || 'cagirdi'}

BU DOSYANIN ÇEKİRDEĞİ:
${def.canonBrief}

BU AŞAMANIN SAHNE YÖNERGESİ:
${def.stageBriefs[stageNum]}

BU DOSYADA ÖNCEKİ ADIMLAR:
${prevSteps}

BAĞLANTILI DİĞER DEVLET DOSYALARI (Çapraz etki kurabilirsin):
${linkedCtx}

CANLI ÜLKE DURUMU:
- Hazine: ${state.macro.treasury} M$, Aylık Net: ${state.macro.monthlyNet >= 0 ? '+' : ''}${state.macro.monthlyNet} M$, Enflasyon: %${state.macro.inflation.toFixed(1)}
- Halk Desteği: %${getOverallApproval()}, İstikrar: %${state.macro.stability}, Meşruiyet: %${state.macro.legitimacy}, İtibar: ${state.macro.prestige}
- Meclis İlişkileri: ${partiesLine} | KRP Disiplin: %${state.parliament?.discipline ?? 78}
- Komşular: ${nationsLine}
- Basın Duruşu: ${state.city?.pressStance || 'guided'}

KURALLAR:
- Seçenekleri verilen sırayla yaz. Hiçbir seçeneği doğru/yanlış gösterme; kazanç, risk veya sonuç ima etme.
- "outcome" alanında yalnızca Başkanın gördüğü küçük bir insani anı anlat (bir bakış, bir mektup, bir sessizlik); siyasi sonucu ya da kararın iyi/kötü olduğunu söyleme.
- Tam 3 seçenek üret; her seçenek şu 3 siyasi eksenden birine karşılık gelsin: ${stancesSpec}.
- HİÇBİR SEÇENEK BEDELSİZ OLMAMALI (her seçimin hem kazanımı hem riski/maliyeti olmalı).
- Bağlantılı dosyalara gerçekçi çapraz gerilim etkisi ("crossHeat") ekleyebilirsin (ör. {"hanedan_golgesi": 12, "gizli_ek": -6}; aralık -10..20).
- SADECE tek geçerli JSON döndür (markdown/ek açıklama yazma):
{"icon":"${def.icon}","badge":"${def.badge} • ${stageLbl}","title":"Kısa çarpıcı başlık","desc":"en fazla 2 kısa cümle (toplam 35 kelime), 1974 devlet ciddiyetinde ve önceki kararlarla tutarlı sahne anlatımı","choices":[{"title":"Net seçenek başlığı","stance":"${def.stances[0].id}","stanceLabel":"${def.stances[0].label}","outcome":"tek kısa cümlelik insani iz","effects":{"treasury":0,"stability":0,"legitimacy":0,"prestige":0,"voters":{"patriots":0},"nations":{"serona":0}},"crossHeat":{"hanedan_golgesi":0}}]}
Geçerli voter anahtarları: capitalists, socialists, liberals, conservatives, religious, patriots, poor, middle, wealthy, retired, youth, parents, environmentalists, motorists, commuters, unionists, selfEmployed, farmers, stateEmployees, minorities, drinkersSmokers.
Geçerli nation anahtarları: ostovya, serona, sarmatya, cerpi, mantro, kaldor.
Geçerli crossHeat anahtarları: demirhan_dosyasi, serona_kiyi, gizli_ek, hanedan_golgesi.
Sınırlar: treasury -180..180, stability/legitimacy/prestige -10..10, voters -8..8, nations -14..14, crossHeat -10..20.`;

  const res = await requestLiveAI({
    prompt,
    jsonMode: true,
    ladder: [
      { model: ui.simModel || 'gemini-helium', thinking: 'MINIMAL', wait: 12000 },
      { model: 'gemini-3.5-flash-lite', thinking: 'MINIMAL', wait: 10000 }
          ],
    validate: raw => {
      const p = parseJsonResponse(raw);
      return (p && p.title && p.desc && Array.isArray(p.choices) && p.choices.length === 3) ? p : null;
    }
  });

  if (res.ok && res.parsed) {
    const parsed = res.parsed;
    return {
      icon: String(parsed.icon || def.icon).slice(0, 4),
      badge: String(parsed.badge || `${def.badge} • ${stageLbl}`).slice(0, 42),
      title: String(parsed.title).slice(0, 96),
      desc: String(parsed.desc).slice(0, 560),
      storyArcId: def.id,
      storyStage: stageNum,
      choices: parsed.choices.slice(0, 3).map((ch, idx) => {
        const st = def.stances.find(x => x.id === ch?.stance) || def.stances[idx];
        const cleanCross = {};
        if (ch?.crossHeat && typeof ch.crossHeat === 'object') {
          Object.entries(ch.crossHeat).forEach(([k, v]) => {
            if (STORY_ARC_DEFS[k] && k !== def.id && Number.isFinite(Number(v)) && Number(v) !== 0) {
              cleanCross[k] = clamp(Math.round(Number(v)), -10, 20);
            }
          });
        }
        return {
          title: String(ch?.title || `Seçenek ${idx + 1}`).slice(0, 115),
          stance: st.id,
          stanceLabel: st.label,
          outcome: String(ch?.outcome || 'Karar devlet kaydına işlendi.').slice(0, 280),
          effects: sanitizeDilemmaEffects(ch?.effects),
          crossHeat: cleanCross
        };
      })
    };
  }

  showToast('Gizli gündem dosyası şu an alınamadı; sonraki turda yeniden denenecek.', 'amber');
  return null;
}

export async function generateAIPersonalEvent(turnLogs = []) {
  if (!ui.useFirebaseAI && !ui.geminiApiKey) return null;
  const p = state.personal;
  const curDate = formatDate(state.meta.year, state.meta.month);
  const age = state.meta.year - (p.birthYear || 1932);
  const childAge = Math.max(1, state.meta.year - (p.childBirthYear || 1962));
  const wars = Object.entries(state.world.nations || {}).filter(([, n]) => n && n.atWar).map(([id]) => NATION_DEFS[id].name).join(', ') || 'Yok (Barış)';
  const activeCrises = CRISIS_DEFS.filter(c => (state.crises?.[c.id]?.severity || 0) >= c.showAt).map(c => c.label).join(', ') || 'Yok';
  const prevTitles = (p.eventHistory || []).slice(-8).join(' | ') || 'Yok';
  const recentDiary = (p.diary || []).slice(-3).map(d => `${d.date}: ${d.title}`).join(' | ') || 'Yok';

  const prompt = `Sen "Paladya 1974" oyununun Suzerain tarzı İNSANİ & KİŞİSEL HAYAT hikâye motorusun.
Cumhurbaşkanının (${state.meta.bio?.name || 'Kemal Soylu'}, ${age} yaşında) tamamen ÖZEL HAYATINA dair samimi, gerçekçi, 1970'ler-1990'lar atmosferinde 1 adet kişisel olay üret.
ÖNEMLİ KURALLAR:
- Bu olay ÜLKE İSTATİSTİKLERİNİ (bütçe, oy, GSYH, ordu) ASLA ETKİLEMEZ; sadece Başkanın kendi ruh hali (stress), sağlığı (health), aile bağı (familyBond), mütevazı kişisel birikimi (savings, Bin $ cinsinden) ve karakter izleri (trait) üzerinde etki yaratır.
- Ancak ülkenin şu anki ruh hali (savaş: ${wars}, krizler: ${activeCrises}, tarih: ${curDate}) arka planda evdeki sohbete veya ruh haline doğalca sızabilir.
- Aile & yakın çevre: Eşi ${p.spouseName}, çocuğu ${p.childName} (${childAge} yaşında), 1968 Kaldor sınır çatışmasından eski silah arkadaşı ${p.friendName}.
- Konu çeşitliliği: aile akşamı, çocuğun okul/üniversite/hayat dönüm noktası, eşle yıldönümü veya tartışma, sağlık/doktor uyarısı, eski silah arkadaşının ziyareti/mektubu, Palas'ta kılık değiştirip çay içme, kişisel hobi/dinlenme, yaşlanan anne-baba vb.
- Daha önce yaşanan şu olayları tekrar etme: ${prevTitles}
- SADECE tek geçerli JSON döndür (başka metin/markdown yazma):
{"icon":"tek emoji","badge":"2-3 kelimelik sıcak kategori","title":"Kısa edebi başlık","desc":"en fazla 2 kısa cümlelik sıcak sahne","choices":[{"title":"Seçenek başlığı","outcome":"Seçildiğinde yaşanacak tek kısa cümle","diaryNote":"Başkanın günlüğüne yazılacak 1 cümlelik birinci tekil şahıs anı","trait":"Opsiyonel 2 kelimelik karakter izi (ör: Aile Babası, İşkolik, Sakin Lider, Vefalı Dost, Mütevazı, Yorgun Savaşçı veya boş string)","effects":{"stress":0,"health":0,"familyBond":0,"savings":0}}]}
Sınırlar: stress -14..14 (negatif = rahatlama), health -8..8, familyBond -12..12, savings -5..3 (Bin $).

BİYOGRAFİ: ${getPresidentBioSummary()}
AKTİF GİZLİ DEVLET DOSYALARI (Sadece arka plan atmosferi/ruh hali olarak hissettir): ${getActiveStoryArcsSummary()}
GÜNCEL KİŞİSEL DURUM: ${getPersonalStateSummary()} | Kişisel Birikim: ${Math.round(p.savings)} Bin $
SON GÜNLÜK ANILARI: ${recentDiary}`;

  try {
    const res = await requestLiveAI({
      prompt,
      jsonMode: true,
      ladder: [
        { model: ui.chatModel || 'gemini-helium', thinking: 'MINIMAL', wait: 12000 },
        { model: 'gemini-3.5-flash-lite', thinking: 'MINIMAL', wait: 10000 }
      ],
      validate: raw => {
        const p = parseJsonResponse(raw);
        return (p && p.title && Array.isArray(p.choices) && p.choices.length >= 2) ? p : null;
      }
    });
    const parsed = res.parsed;
    if (parsed) {
      return {
        id: 'pe_' + Date.now(),
        icon: parsed.icon || '🏡',
        badge: parsed.badge || 'Özel Hayat',
        title: String(parsed.title).slice(0, 90),
        desc: String(parsed.desc || '').slice(0, 560),
        choices: parsed.choices.slice(0, 3).map(ch => ({
          title: String(ch.title || 'Devam Et').slice(0, 90),
          outcome: String(ch.outcome || '').slice(0, 260),
          diaryNote: String(ch.diaryNote || ch.outcome || ch.title || '').slice(0, 220),
          trait: String(ch.trait || '').trim().slice(0, 28),
          effects: {
            stress: clamp(Math.round(Number(ch.effects?.stress || 0)), -15, 15),
            health: clamp(Math.round(Number(ch.effects?.health || 0)), -10, 10),
            familyBond: clamp(Math.round(Number(ch.effects?.familyBond || 0)), -14, 14),
            savings: clamp(Math.round(Number(ch.effects?.savings || 0)), -8, 5)
          }
        }))
      };
    }
  } catch (err) {
    console.warn('Personal event error:', err);
  }
  return null;
}

/* ---------- LIVE AI CABINET AGENDA DOSSIERS (SUZERAIN-STYLE DESK) ---------- */
export async function generateAICabinetDossiers(force = false) {
  if (ui.cabinetLoading) return;
  if (!force && (state.cabinetAgenda?.dossiers || []).length >= 3 && state.meta.turn - (state.cabinetAgenda.lastGeneratedTurn || 0) < 2) return;
  if (!ui.useFirebaseAI && !ui.geminiApiKey) {
    ui.cabinetError = 'Canlı Bakanlar Kurulu gündemi için Ayarlar üzerinden yapay zekâ bağlantısını etkinleştirin.';
    if (ui.activeScreen === 'policy-desk') renderPolicyLedger();
    return;
  }
  ui.cabinetLoading = true;
  ui.cabinetError = '';
  if (ui.activeScreen === 'policy-desk') renderPolicyLedger();

  const curDate = formatDate(state.meta.year, state.meta.month);
  const budget = calcBudgetBreakdown();
  const activeCrises = CRISIS_DEFS
    .filter(c => (state.crises?.[c.id]?.severity || 0) >= c.showAt)
    .sort((a, b) => (state.crises[b.id]?.severity || 0) - (state.crises[a.id]?.severity || 0))
    .slice(0, 4)
    .map(c => {
      const res = c.computeTarget ? c.computeTarget(state) : { causes: [] };
      const topCauses = (res.causes || []).filter(x => x.bad).slice(0, 3).map(x => x.label).join(', ');
      return `${c.label} (%${Math.round(state.crises[c.id].severity)}${topCauses ? ' — sebepler: ' + topCauses : ''})`;
    }).join(' | ') || 'Yok';

  const angryVoters = VOTER_DEFS
    .map(v => ({ id: v.id, name: v.name, h: state.voters[v.id]?.happiness ?? 50 }))
    .sort((a, b) => a.h - b.h)
    .slice(0, 4)
    .map(v => `${v.name} (%${v.h}, json_id="${v.id}")`).join(', ');

  const wars = Object.entries(state.world.nations || {}).filter(([, n]) => n && n.atWar).map(([id]) => NATION_DEFS[id].name).join(', ') || 'Barış';
  const prevTitles = [
    ...(state.cabinetAgenda?.dossiers || []).map(d => d.title),
    ...(state.cabinetAgenda?.history || []).slice(-8)
  ].join(' | ') || 'Yok';

  // Compact list of real policy levers so AI options mutate real game laws!
  const samplePolicyIds = [
    'income_tax', 'corp_tax', 'sales_tax', 'petrol_tax', 'alcohol_tax', 'luxury_goods_tax', 'property_tax',
    'agri_subsidy', 'small_biz_grants', 'science_funding', 'clean_energy', 'state_health', 'state_schools',
    'police_force', 'intel_services', 'border_controls', 'state_pensions', 'unemployment_benefit',
    'road_building', 'public_transit', 'military_spending', 'foreign_aid'
  ];
  const policyCatalogCtx = samplePolicyIds.map(id => {
    const p = POLICY_DEFS.find(x => x.id === id);
    if (!p) return '';
    const st = state.policies[id];
    const cur = st?.active ? getPolicyDisplayValue(p, st.value) : 'Pasif';
    const rng = p.type === 'tier' ? `0..${p.tiers.length - 1}` : `${p.min}..${p.max} (adım ${p.step})`;
    return `${p.id}=${p.name}[${cur}; ${rng}]`;
  }).filter(Boolean).join('; ');

  const needCount = force ? 3 : Math.max(1, 3 - (state.cabinetAgenda?.dossiers || []).length);

  const prompt = `Sen "Paladya 1974" (Suzerain tarzı devlet yönetimi) oyununun Bakanlar Kurulu Gündem motorusun.
Cumhurbaşkanının masasına koymak üzere ${needCount} adet SOMUT, FERAH, 1970'ler devlet ciddiyetinde Bakanlık Karar Dosyası hazırla.
ÜLKE DURUMU (${curDate}):
- Hazine: ${fmtNum(state.macro.treasury)} M$ (Aylık +${budget.income} / -${budget.expense} M$) | SP: ${state.macro.politicalCapital}
- Halk Desteği: %${getOverallApproval()} | İstikrar: %${state.macro.stability} | Meşruiyet: %${state.macro.legitimacy} | İtibar: ${state.macro.prestige}
- Aktif Krizler: ${activeCrises}
- Ana Hikaye & Gizli Gündem Dosyaları: ${getActiveStoryArcsSummary()}
- En Kızgın Seçmenler: ${angryVoters}
- Dış Güvenlik: ${wars}
- Daha önce gelen dosyalar (tekrar etme): ${prevTitles}

KULLANABİLECEĞİN GERÇEK POLİTİKA ID'LERİ (seçeneklere gerçek yasa değişikliği bağlamak için):
${policyCatalogCtx}

KURALLAR:
- Her dosya bir bakanlıktan gelsin (ör. Maliye Bakanlığı, Enerji & Ticaret Bakanlığı, İçişleri Bakanlığı, Çalışma & Sosyal Güvenlik, Milli Savunma).
- Her dosyada 2 veya 3 net, birbirinden farklı stratejik seçenek olsun (oyuncu sürgüyle uğraşmadan tek tıkla karar verebilsin).
- KISITLAMA: Her aktif karar seçeneği mutlaka yukarıdaki listeden gerçek bir "policyChanges":[{"id":"gercek_politika_id","delta":sayı}] içermelidir (yalnızca "ertele/reddet" gibi pasif seçeneklerde policyChanges boş olabilir).
- Tek seferlik ekstra etkiler ("effects" ve "voters") çok sınırlı ve gerçekçi tutulmalıdır; abartılı veya oyunda karşılığı olmayan etkiler uydurma.
- Metinlerde ("title", "brief", "desc", "outcome") ASLA İngilizce ID (commuters, poor vb.) yazma, daima doğal Türkçe seçmen adını kullan.
- Dar Sınırlar: spCost 1..5 (erteleme 0..1), treasury -20..15, stability -2..2, legitimacy -2..2, prestige -2..2, en fazla 2 seçmen grubu (delta -3..3).
- SADECE geçerli JSON döndür (markdown/ek açıklama yok):
{"dossiers":[{"icon":"tek emoji","ministry":"Bakanlık Adı","urgency":"Acil|Gündem|Reform","title":"Kısa çarpıcı başlık","brief":"Bakanın durumu ve neden imza gerektiğini anlatan 2 net Türkçe cümle.","options":[{"title":"Kısa emir/karar başlığı","desc":"Ne yapılacağını anlatan 1 kısa net cümle.","spCost":2,"policyChanges":[{"id":"petrol_tax","delta":-5}],"effects":{"treasury":-15,"stability":2,"legitimacy":0,"prestige":0},"voters":[{"id":"motorists","delta":6},{"id":"poor","delta":4}],"outcome":"İmzalandığında gazetede çıkacak 1 cümlelik sonuç."}]}]}`;

  try {
    const res = await requestLiveAI({
      prompt: prompt + `\nDaha önce sunulan başlıklar (benzerini ASLA tekrarlama): ${(state.cabinetAgenda.seenTitles || []).join(' | ') || 'yok'}\nHer dosyada en az bir seçenek şu yürürlükte OLMAYAN politikalardan birini başlatsın: ${POLICY_DEFS.filter(p => !state.policies[p.id]?.active).map(p => p.id).sort(() => Math.random() - 0.5).slice(0, 15).join(', ')}`,
      jsonMode: true,
      ladder: [
        { model: ui.chatModel || 'gemini-helium', thinking: 'MINIMAL', wait: 40000 },
        { model: 'gemini-3.5-flash-lite', thinking: 'MINIMAL', wait: 35000 }
      ],
      validate: raw => {
        const p = parseJsonResponse(raw);
        return (p && (Array.isArray(p.dossiers) || Array.isArray(p))) ? p : null;
      }
    });
    if (!res.ok) throw new Error(res.error || 'Dosya yanıtı alınamadı');
    const parsed = res.parsed;
    const list = Array.isArray(parsed?.dossiers) ? parsed.dossiers : (Array.isArray(parsed) ? parsed : []);
    const validDossiers = list.slice(0, 3).filter(d => d && d.title && Array.isArray(d.options) && d.options.length >= 2).map((d, idx) => ({
      id: 'dos_' + Date.now() + '_' + idx,
      icon: d.icon || '📁',
      ministry: String(d.ministry || 'Başbakanlık Müsteşarlığı').slice(0, 42),
      urgency: ['Acil', 'Gündem', 'Reform'].includes(d.urgency) ? d.urgency : 'Gündem',
      title: String(d.title).slice(0, 84),
      brief: String(d.brief || '').slice(0, 420),
      createdDate: curDate,
      options: d.options.slice(0, 3).map(o => ({
        title: String(o.title || 'Onayla').slice(0, 76),
        desc: String(o.desc || '').slice(0, 180),
        spCost: clamp(Math.round(Number(o.spCost ?? 2)), 0, 8),
        policyChanges: Array.isArray(o.policyChanges) ? o.policyChanges.filter(pc => pc && POLICY_DEFS.some(p => p.id === pc.id) && Number(pc.delta)).slice(0, 2).map(pc => ({
          id: pc.id,
          delta: Number(pc.delta)
        })) : [],
        effects: {
          treasury: clamp(Math.round(Number(o.effects?.treasury || 0)), -25, 20),
          stability: clamp(Math.round(Number(o.effects?.stability || 0)), -3, 3),
          legitimacy: clamp(Math.round(Number(o.effects?.legitimacy || 0)), -2, 2),
          prestige: clamp(Math.round(Number(o.effects?.prestige || 0)), -2, 2)
        },
        voters: Array.isArray(o.voters) ? o.voters.filter(v => v && state.voters[v.id] && Number(v.delta)).slice(0, 2).map(v => ({
          id: v.id,
          delta: clamp(Math.round(Number(v.delta)), -4, 4)
        })) : [],
        outcome: String(o.outcome || o.title || 'Karar yürürlüğe girdi.').slice(0, 220)
      }))
    }));

    const used = state.cabinetAgenda.usedDrafts || [];
    validDossiers.forEach(d => {
      const pool = POLICY_DEFS.filter(p => !state.policies[p.id]?.active && !used.includes(p.id));
      const p = pool[Math.floor(Math.random() * pool.length)];
      if (!p) return;
      used.push(p.id);
      d.options.push({ title: `Yeni taslak: ${p.name}`, desc: 'Henüz yürürlükte olmayan bu düzenlemeyi başlat.', spCost: 2, policyChanges: [{ id: p.id, delta: p.type === 'tier' ? 1 : 0, track: p.track }], effects: {}, voters: [], outcome: `${p.name} taslağı işleme alındı.` });
    });
    state.cabinetAgenda.usedDrafts = used.slice(-20);
    state.cabinetAgenda.seenTitles = [...(state.cabinetAgenda.seenTitles || []), ...validDossiers.map(d => d.title)].slice(-15);
    if (validDossiers.length > 0) {
      state.cabinetAgenda.dossiers = force
        ? validDossiers
        : [...validDossiers, ...(state.cabinetAgenda.dossiers || [])].slice(0, 3);
      state.cabinetAgenda.lastGeneratedTurn = state.meta.turn;
      if (!ui.selectedDossierId || !state.cabinetAgenda.dossiers.some(x => x.id === ui.selectedDossierId)) {
        ui.selectedDossierId = state.cabinetAgenda.dossiers[0].id;
      }
      saveState();
    } else {
      ui.cabinetError = `Bakanlık dosyaları hazırlanamadı: ${String(res.error || 'geçersiz yanıt').slice(0, 160)}`;
    }
  } catch (err) {
    ui.cabinetError = 'Bakanlar Kurulu bağlantısı zaman aşımına uğradı. Tekrar isteyebilirsiniz.';
  } finally {
    ui.cabinetLoading = false;
    if (ui.activeScreen === 'policy-desk') renderPolicyLedger();
  }
}

export async function generateAIDilemma(turnLogs = []) {
  if (!ui.useFirebaseAI && !ui.geminiApiKey) { showToast('Dinamik ikilemler için Ayarlar’dan bağlantıyı etkinleştirin.', 'rose'); return null; }

  const curDate = formatDate(state.meta.year, state.meta.month);
  const rp = getPlayerRegimeProfile();
  const activeCrises = CRISIS_DEFS
    .filter(c => (state.crises?.[c.id]?.severity || 0) >= c.showAt)
    .map(c => `${c.label} (%${Math.round(state.crises[c.id].severity)})`)
    .join(', ') || 'Yok';
  const wars = Object.entries(state.world.nations)
    .filter(([id, n]) => isNationAlive(id) && n.atWar)
    .map(([id]) => NATION_DEFS[id].fullName)
    .join(', ') || 'Yok';
  const nationsLine = Object.entries(state.world.nations)
    .filter(([id]) => isNationAlive(id))
    .map(([id, n]) => `${id}(${NATION_DEFS[id].name}):İlişki ${n.relation}${n.sanctionedPlayer ? ' [AMBARGO]' : ''}${n.atWar ? ' [SAVAŞ]' : ''},Teknoloji ${Math.round(n.tech || 42)}`)
    .join(' | ');
  const recentEvents = [
    ...turnLogs.slice(0, 4).map(l => l.text),
    ...(state.history?.recentEvents || []).slice(0, 5).map(h => `${h.date}: ${h.text}`)
  ].slice(0, 7).join(' || ');
  const prevTitles = (state.meta.dilemmaHistory || []).slice(-6).join(' | ') || 'Yok';

  const prompt = `Sen "Paladya 1974" devlet yönetimi ve jeopolitik strateji oyununun dinamik kriz/ikilem motorusun.
Aşağıdaki CANLI oyun durumuna ve son yaşanan olaylara doğrudan bağlı, gerçekçi, sürükleyici ve ÖZGÜN 1 adet siyasi/ekonomik/diplomatik ikilem üret.
Önemli kurallar:
- İkilem mutlaka oyunda şu an gerçekten yaşanan krizlere, savaşlara, enflasyona, bütçeye, rejime veya komşu ilişkilerine doğrudan dayanmalı.
- 3 adet birbirinden net biçimde farklı seçenek üret. HİÇBİR SEÇENEK BEDELSİZ OLMAMALI (her seçeneğin hem kazancı hem maliyeti/riski olmalı).
- Daha önce çıkan şu ikilemleri tekrar etme: ${prevTitles}
- SADECE tek geçerli JSON döndür (başka metin/markdown yazma):
{"icon":"tek emoji","badge":"2-3 kelimelik kategori","title":"Kısa çarpıcı başlık","desc":"en fazla 2 kısa cümle (35 kelime) ikilem açıklaması","choices":[{"title":"Seçenek başlığı","outcome":"Seçildiğinde yaşanacak 1 cümle somut sonuç","effects":{"treasury":0,"stability":0,"legitimacy":0,"prestige":0,"inflation":0,"unemployment":0,"gdpGrowth":0,"energyCost":0,"industry":0,"tech":0,"sp":0,"military":0,"armyOrg":0,"threat":0,"parliament":0,"voters":{},"nations":{}}}]}
Geçerli voter anahtarları: capitalists, socialists, liberals, conservatives, religious, patriots, poor, middle, wealthy, retired, youth, parents, environmentalists, motorists, commuters, unionists, selfEmployed, farmers, stateEmployees, minorities.
Geçerli nation anahtarları: ostovya, serona, sarmatya, cerpi, mantro, kaldor.
Sınırlar: treasury -200..220, stability/legitimacy/prestige -10..10, inflation -2.2..2.2, unemployment -1.2..1.2, gdpGrowth -1.0..0.9, energyCost -9..9, tech -0.8..3.5, sp -4..4, voters -12..10, nations -20..16.

CUMHURBAŞKANI BİYOGRAFİSİ & HİKAYE BAĞLAMI:
${getPresidentBioSummary()}
(Mümkün olduğunda ikilemleri Cumhurbaşkanının kişisel geçmişine, aile hayatına, 1968 sınır çatışmasına, askerlik anılarına veya yemin vaadine de bağlayabilirsin.)

CANLI DURUM (${curDate}):
Ekonomi: Hazine ${state.macro.treasury} M$, Aylık Net ${state.macro.monthlyNet >= 0 ? '+' : ''}${state.macro.monthlyNet} M$, Enflasyon %${state.macro.inflation.toFixed(1)}, İşsizlik %${state.macro.unemployment.toFixed(1)}, GSYH %${state.macro.gdpGrowth.toFixed(1)}, Enerji Maliyeti ${Math.round(state.macro.energyCost)}, Sanayi ${Math.round(state.macro.industry)}, Teknoloji ${Math.round(state.macro.tech || 46)}
Siyaset: Popülarite %${getOverallApproval()}, İstikrar %${state.macro.stability}, Meşruiyet %${state.macro.legitimacy}, İtibar ${state.macro.prestige}, Rejim: ${rp.authLabel} / ${rp.econLabel}, Eylemsizlik: ${state.meta.inactionMonths || 0} ay
Aktif Krizler: ${activeCrises}
Aktif Devlet Dosyaları (Gizli Gündem): ${getActiveStoryArcsSummary()}
Aktif Savaşlar: ${wars} | Uluslararası Tehdit: ${state.world.threat || 0}/100
Komşular: ${nationsLine}
Son Olaylar: ${recentEvents}`;

  const res = await requestLiveAI({
    prompt,
    jsonMode: true,
    ladder: [
      { model: ui.simModel || 'gemini-helium', thinking: 'MINIMAL', wait: 12000 },
      { model: 'gemini-3.5-flash-lite', thinking: 'MINIMAL', wait: 10000 }
          ],
    validate: raw => {
      const p = parseJsonResponse(raw);
      return (p && p.title && p.desc && Array.isArray(p.choices) && p.choices.length >= 2) ? p : null;
    }
  });
  if (res.ok && res.parsed) {
    const parsed = res.parsed;
    return {
      icon: String(parsed.icon || '⚠️').slice(0, 4),
      badge: String(parsed.badge || 'Acil Karar').slice(0, 32),
      title: String(parsed.title).slice(0, 90),
      desc: String(parsed.desc).slice(0, 450),
      choices: parsed.choices.slice(0, 3).map((ch, idx) => ({
        title: String(ch?.title || `Seçenek ${idx + 1}`).slice(0, 110),
        outcome: String(ch?.outcome || 'Karar yürürlüğe alındı.').slice(0, 240),
        effects: sanitizeDilemmaEffects(ch?.effects)
      }))
    };
  }
  showToast('Acil karar dosyası alınamadı; bağlantıyı kontrol edin.', 'amber');
  return null;
}

export async function evaluateAITreatyEffects(nId, treatyType, allowCashBonus, negotiationContext = null) {
  const def = NATION_DEFS[nId];
  const st = state.world.nations[nId];
  if (!def || !st) return;
  if (!ui.useFirebaseAI && !ui.geminiApiKey) return;

  const label = TREATY_LABELS[treatyType] || treatyType;
  const date = formatDate(state.meta.year, state.meta.month);
  const activeCrises = CRISIS_DEFS
    .filter(c => (state.crises?.[c.id]?.severity || 0) >= c.showAt)
    .map(c => `${c.id}:${c.label}(%${Math.round(state.crises[c.id].severity)})`)
    .join(', ') || 'Yok';
  const voterIds = VOTER_DEFS.map(v => `${v.id}:${v.name}`).join(', ');
  const C = TREATY_EFFECT_CAPS;

  let negBlock = '';
  if (negotiationContext) {
    const parts = [];
    if (negotiationContext.agreedSummary) parts.push(`Uzlaşılan Şartlar: ${negotiationContext.agreedSummary}`);
    if (negotiationContext.agreedCashCost > 0) parts.push(`Paladya'nın kabul ettiği peşin ödeme/taviz: ~${negotiationContext.agreedCashCost} M$`);
    if (negotiationContext.transcript) parts.push(`Pazarlık Özeti:\n${negotiationContext.transcript}`);
    if (parts.length) {
      negBlock = `\nPAZARLIK MASASI DETAYLARI:\n${parts.join('\n')}\nÖNEMLİ: Pazarlıkta Paladya'nın verdiği tavizleri (peşin nakit ödeme, gümrük/liman tavizi, siyasi ödün) ve kopardığı kazanımları (düşük fiyat, sabit garanti, stratejik avantaj) etki hesabına GERÇEKÇİ biçimde yansıt. Peşin ödeme kabul edildiyse treasury negatif olmalı; güçlü pazarlık yapıldıysa enerji/enflasyon/itibar kazanımı daha güçlü olmalı.\n`;
    }
  }

  const prompt = `Sen "Paladya 1974" oyununun diplomatik etki simülasyon motorusun.
Paladya Cumhuriyeti, ${def.fullName} (${def.ideology}; ${def.desc}; ilişki: ${st.relation}) ile "${label}" (${treatyType}) imzaladı.
PALADYA GÜNCEL DURUMU (${date}):
- Hazine: ${fmtNum(state.macro.treasury)} M$ | Enflasyon: %${state.macro.inflation} | GSYH Büyümesi: %${state.macro.gdpGrowth} | Enerji Maliyeti: ${state.macro.energyCost}/100 | Sanayi: ${state.macro.industry}
- İstikrar: %${Math.round(state.macro.stability)} | Meşruiyet: %${Math.round(state.macro.legitimacy)} | İtibar: ${Math.round(state.macro.prestige)}
- Aktif Krizler: ${activeCrises}
- Kullanabileceğin seçmen ID'leri: ${voterIds}
${negBlock}
GÖREV: Bu anlaşmanın ülke, ideoloji, anlaşma türü ve pazarlıkta uzlaşılan şartlara göre GERÇEKÇİ, ORANTILI etkilerini hesapla.
Örneğin petrol/gaz zengini bir komşuyla Enerji Hattı imzalamak enerji maliyetini, enflasyonu ve varsa energy_inflation_crisis krizini ciddi rahatlatır; büyük bir ekonomiyle Ticaret Anlaşması GSYH/sanayiyi güçlendirir; Askeri İttifak itibar ve güvenliği artırırken rakip ideolojideki bazı seçmenleri kızdırabilir.
${allowCashBonus ? '' : 'NOT: Bu anlaşmada tekrarlı para istismarını önlemek için treasury değerini 0 bırak.'}

KESİN MİN/MAKS SINIRLAR (dışına çıkma, ilgisiz alanları 0 bırak):
- treasury: ${allowCashBonus ? `${C.treasury.min}..${C.treasury.max}` : '0'}
- energyCost: ${C.energyCost.min}..${C.energyCost.max} (negatif = enerji ucuzlar)
- inflation: ${C.inflation.min}..${C.inflation.max} (ondalıklı olabilir, negatif = enflasyon düşer)
- gdpGrowth: ${C.gdpGrowth.min}..${C.gdpGrowth.max}
- industry: ${C.industry.min}..${C.industry.max}
- stability: ${C.stability.min}..${C.stability.max}
- legitimacy: ${C.legitimacy.min}..${C.legitimacy.max}
- prestige: ${C.prestige.min}..${C.prestige.max}
- relation: ${C.relation.min}..${C.relation.max}
- crisisRelief: aktif bir krizi doğrudan etkiliyorsa {"id":"kriz_id","delta":${C.crisisDelta.min}..${C.crisisDelta.max}}, yoksa null
- voters: en fazla 3 seçmen kesimi [{"id":"secmen_id","delta":${C.voterDelta.min}..${C.voterDelta.max}}]

SADECE tek geçerli JSON döndür:
{"summary":"Anlaşmanın somut etkisini anlatan 1 net Türkçe cümle.","treasury":0,"energyCost":0,"inflation":0,"gdpGrowth":0,"industry":0,"stability":0,"legitimacy":0,"prestige":0,"relation":6,"crisisRelief":null,"voters":[]}`;

  try {
    const res = await requestLiveAI({
      prompt,
      jsonMode: true,
      ladder: [
        { model: ui.chatModel || 'gemini-helium', thinking: 'MINIMAL', wait: 12000 },
        { model: 'gemini-3.5-flash-lite', thinking: 'MINIMAL', wait: 10000 }
      ],
      validate: raw => {
        const p = parseJsonResponse(raw);
        return (p && typeof p === 'object') ? p : null;
      }
    });
    const parsed = res.parsed;
    if (!parsed) return;

    const tags = [];
    const trD = allowCashBonus ? clamp(Math.round(Number(parsed.treasury || 0)), C.treasury.min, C.treasury.max) : 0;
    const enD = clamp(Number(Number(parsed.energyCost || 0).toFixed(1)), C.energyCost.min, C.energyCost.max);
    const inD = clamp(Number(Number(parsed.inflation || 0).toFixed(1)), C.inflation.min, C.inflation.max);
    const gdD = clamp(Number(Number(parsed.gdpGrowth || 0).toFixed(2)), C.gdpGrowth.min, C.gdpGrowth.max);
    const idD = clamp(Number(Number(parsed.industry || 0).toFixed(1)), C.industry.min, C.industry.max);
    const stD = clamp(Math.round(Number(parsed.stability || 0)), C.stability.min, C.stability.max);
    const lgD = clamp(Math.round(Number(parsed.legitimacy || 0)), C.legitimacy.min, C.legitimacy.max);
    const prD = clamp(Math.round(Number(parsed.prestige || 0)), C.prestige.min, C.prestige.max);
    const rlD = clamp(Math.round(Number(parsed.relation || 0)), C.relation.min, C.relation.max);

    if (trD) { state.macro.treasury = Math.round(state.macro.treasury + trD); tags.push(`Hazine ${trD > 0 ? '+' : ''}${trD}M$`); }
    if (enD) { state.macro.energyCost = clamp(Number((state.macro.energyCost + enD).toFixed(1)), 15, 100); tags.push(`Enerji ${enD > 0 ? '+' : ''}${enD}`); }
    if (inD) { state.macro.inflation = clamp(Number((state.macro.inflation + inD).toFixed(1)), 1.5, 45); tags.push(`Enflasyon ${inD > 0 ? '+' : ''}${inD}`); }
    if (gdD) { state.macro.gdpGrowth = clamp(Number((state.macro.gdpGrowth + gdD).toFixed(2)), -6, 9.5); tags.push(`GSYH ${gdD > 0 ? '+' : ''}${gdD}`); }
    if (idD) { state.macro.industry = clamp(Number((state.macro.industry + idD).toFixed(1)), 10, 100); tags.push(`Sanayi ${idD > 0 ? '+' : ''}${idD}`); }
    if (stD) { state.macro.stability = clamp(Math.round(state.macro.stability + stD), 10, 100); tags.push(`İstikrar ${stD > 0 ? '+' : ''}${stD}`); }
    if (lgD) { state.macro.legitimacy = clamp(Math.round(state.macro.legitimacy + lgD), 10, 100); tags.push(`Meşruiyet ${lgD > 0 ? '+' : ''}${lgD}`); }
    if (prD) { state.macro.prestige = clamp(Math.round(state.macro.prestige + prD), 5, 100); tags.push(`İtibar ${prD > 0 ? '+' : ''}${prD}`); }
    if (rlD) { st.relation = clamp(Math.round(st.relation + rlD), -100, 100); }

    if (parsed.crisisRelief && parsed.crisisRelief.id && state.crises?.[parsed.crisisRelief.id]) {
      const cId = parsed.crisisRelief.id;
      const cD = clamp(Number(Number(parsed.crisisRelief.delta || 0).toFixed(1)), C.crisisDelta.min, C.crisisDelta.max);
      if (cD) {
        state.crises[cId].severity = clamp(Number((state.crises[cId].severity + cD).toFixed(1)), 0, 100);
        const cDef = CRISIS_DEFS.find(x => x.id === cId);
        tags.push(`${cDef ? cDef.label : cId} ${cD > 0 ? '+' : ''}${cD}`);
      }
    }

    if (Array.isArray(parsed.voters)) {
      parsed.voters.slice(0, 3).forEach(v => {
        if (!v || !state.voters[v.id]) return;
        const vd = clamp(Math.round(Number(v.delta || 0)), C.voterDelta.min, C.voterDelta.max);
        if (vd) {
          state.voters[v.id].happiness = clamp(Math.round(state.voters[v.id].happiness + vd), 5, 98);
          const vDef = VOTER_DEFS.find(x => x.id === v.id);
          if (vDef) tags.push(`${vDef.name} ${vd > 0 ? '+' : ''}${vd}`);
        }
      });
    }

    const summary = String(parsed.summary || `${def.fullName} ile ${label} yürürlüğe girdi.`).slice(0, 220);
    const tagStr = tags.length ? ` (${tags.slice(0, 4).join(', ')})` : '';
    pushEvent(date, `${summary}${tagStr}`);
    showToast(`${def.name} • ${label}: ${tags.length ? tags.slice(0, 4).join(' • ') : summary}`, 'emerald');
    saveState();
    renderAll();
  } catch (_) {
    // Treaty stays signed and its ongoing monthly diplomacy bonuses remain active
  }
}

export function normalizeNegotiationVerdict(raw) {
  if (!raw || typeof raw !== 'string') return null;
  let replyFromStream = '';
  let jsonSource = raw;
  const markerIdx = raw.search(/\n?---KARAR---/i);
  if (markerIdx !== -1) {
    replyFromStream = raw.slice(0, markerIdx).trim();
    jsonSource = raw.slice(markerIdx).replace(/^\s*---KARAR---\s*/i, '').trim();
  }
  let v = parseJsonResponse(jsonSource);
  if (!v) {
    const flat = jsonSource.replace(/\r?\n/g, ' ').replace(/,\s*}/g, '}');
    v = parseJsonResponse(flat);
  }
  if (v && typeof v === 'object') {
    const rawDec = String(v.decision || '').trim().toLowerCase();
    let dec = null;
    if (['accept', 'accepted', 'kabul', 'onay', 'imza', 'agree'].includes(rawDec)) dec = 'accept';
    else if (['reject', 'rejected', 'red', 'ret', 'refuse', 'decline'].includes(rawDec)) dec = 'reject';
    else if (['counter', 'pazarlik', 'pazarlık', 'karsi', 'karşı', 'negotiate', 'offer'].includes(rawDec)) dec = 'counter';
    else if (typeof v.accepted === 'boolean') dec = v.accepted ? 'accept' : 'reject';
    else if (v.counterDemand) dec = 'counter';
    if (dec) return { ...v, reply: v.reply || replyFromStream, decision: dec };
  }
  return null;
}

export async function submitNegotiationOffer() {
  const m = ui.activeNegModal;
  if (!m || m.pending) return;
  const { nationId: nId, action } = m;
  const def = NATION_DEFS[nId];
  const st = state.world.nations[nId];

  let playerMsg = '';
  if (m.status === 'open') {
    m.clauses = [...document.querySelectorAll('.neg-clause-chk:checked')].map(el => el.value);
    m.demandedProvs = [...document.querySelectorAll('.neg-prov-chk:checked')].map(el => ({ id: el.value, name: el.dataset.name }));
    const note = (document.getElementById('neg-custom-note')?.value || '').trim();
    const clauseStr = m.clauses.length ? m.clauses.join(' • ') : 'Standart şartlar';
    const provStr = m.demandedProvs.length ? ` | Toprak talebi: ${m.demandedProvs.map(p => p.name).join(', ')}` : '';
    playerMsg = `${clauseStr}${provStr}${note ? ` — "${note}"` : ''}`;
  } else {
    playerMsg = (document.getElementById('neg-counter-input')?.value || '').trim();
    if (!playerMsg) {
      m.lastError = 'Karşı teklifini veya pazarlık yanıtını yaz, ya da karşı şartı doğrudan kabul et.';
      renderNegotiationModal();
      return;
    }
    m.draftInput = playerMsg;
  }

  m.lastError = '';
  m.liveText = '';
  m.pending = true;
  m.history.push({ role: 'player', text: playerMsg });
  renderNegotiationModal();

  const transcriptText = m.history.slice(-8).map(h => `${h.role === 'player' ? 'Paladya' : def.leader}: ${h.text}`).join('\n');
  const roundRule = m.round === 1
    ? `3. TUR 1 KURALI:
 - İlişki çok düşükse (genel anlaşmalar için < -25, ittifak için < 15), ambargo altındaysan veya orantısız toprak/ültimatom isteniyorsa "reject" dön.
 - İlişki >= 55 olup teklif zaten çok cömert olmadıkça İLK TURDA HEMEN "accept" DEME; kendi çıkarına göre somut, makul bir karşı şart koyup "counter" dön (ör. Sarmatya petrol için 15-40 M$ peşin altyapı payı, liman/gümrük kolaylığı veya Kaldor'a karşı siyasi taviz; Ostovya gaz için sanayi/ticaret dengesi veya siyasi güvence; Ticaret için gümrük/kota dengesi; İttifak için askeri taahhüt).`
    : (m.round >= 4
      ? `3. FİNAL TURU (4/4) KURALI:
 - Bu son turdur: KESİN karar ver ("accept" veya "reject", ASLA "counter" dönme).
 - Paladya karşı şartını kabul ediyorsa veya makul bir orta yol/paket sunuyorsa "accept" dön ve agreedSummary içine HER İKİ TARAFIN uzlaştığı tüm şartları açıkça yaz; aksi halde "reject" ile masadan kalk (relationDelta negatif).`
      : `3. ORTA TUR (${m.round}/4) KURALI:
 - Paladya karşı şartını kabul ederse veya makul bir orta yol/paket önerirse paketi bir bütün olarak değerlendir; çıkarına uyuyorsa "accept" dön ve agreedSummary içine HER İKİ TARAFIN uzlaştığı tüm şartları açıkça yaz.
 - Paladya şartını sertçe reddedip hiç taviz sunmazsa ya sıkı bir "counter" ver ya da "reject" ile masadan kalk (relationDelta negatif).`);

  const prompt = `Sen ${def.fullName} lideri ${def.leader} olarak Paladya Cumhuriyeti ile diplomatik PAZARLIK MASASINDASIN.
Ülken: ${def.regime} (${def.ideology}; ${def.desc}) | İlişki: ${st.relation} | Savaş: ${st.atWar ? 'EVET' : 'HAYIR'} | Ambargo: ${st.sanctioned ? 'EVET' : 'HAYIR'} | Askeri Güç: ${st.militaryPower} (Paladya: ${state.macro.militaryPower}).
Müzakere Konusu: ${NEG_META[action]?.title || action} (${action}) | Mevcut Tur: ${m.round}/4
${m.counterDemand ? `Önceki Karşı Şartın: ${m.counterDemand} (Peşin talep: ${m.counterCashCost} M$)` : ''}
MÜZAKERE GEÇMİŞİ:
${transcriptText}

GERÇEKÇİ DİPLOMATİK PAZARLIK KURALLARI:
1. BÜTÜN PAKET KURALI (ÇOK ÖNEMLİ): Başkan "X karşılığında Y veriyorum" dediğinde bu İKİSİ AYRILMAZ BİR PAKETTİR. ASLA Başkanın önerdiği parayı/tavizi kabul edip karşılığında istediği şartı (ör. sabit fiyat garantisini) reddederek "accept" deme! Ya paketin TAMAMINI kabul edip "accept" dön, ya da "counter" dönüp net bir yeni paket öner.
2. DOĞRUDAN YANIT VER: Başkanın son mesajında söylediği somut rakam ve şartlara birebir değin; mantıklı ve tutarlı ol.
${roundRule}
4. FORMAT: Önce en fazla 2 kısa cümle zeki, tutarlı lider cevabını doğrudan Türkçe düz metin olarak yaz (JSON veya kod bloğu ile başlama). Hemen ardından yeni satırda ---KARAR--- yazıp tek satır geçerli JSON ekle:
---KARAR---{"decision":"counter","counterDemand":"decision counter ise 1 cümle somut karşı şart/paket, değilse null","cashCost":0,"agreedCashCost":0,"relationDelta":0,"treasuryDelta":0,"grantTerritory":false,"agreedSummary":"decision accept ise her iki tarafın uzlaştığı tüm şartların 1 cümle özeti, değilse null"}`;

  let verdict = null;
  let lastErr = '';
  try {
    const res = await requestLiveAI({
      prompt,
      jsonMode: false,
      ladder: [
        { model: ui.simModel || 'gemini-helium', thinking: 'MINIMAL', wait: 12000 },
        { model: 'gemini-3.5-flash-lite', thinking: 'MINIMAL', wait: 10000 }
      ],
      onChunk: chunk => {
        const visible = chunk.split(/\n?---KAR/i)[0].trim();
        if (visible && ui.activeNegModal === m) {
          m.liveText = visible;
          const el = document.getElementById('neg-stream-live');
          if (el) {
            el.innerHTML = escNeg(visible).replace(/\n/g, '<br>');
            const hist = document.getElementById('neg-history');
            if (hist) hist.scrollTop = hist.scrollHeight;
          }
        }
      },
      validate: raw => normalizeNegotiationVerdict(raw)
    });
    if (res.ok && res.parsed) {
      verdict = res.parsed;
    } else {
      lastErr = String(res.error || 'Bağlantı kapalı').slice(0, 90);
    }
  } finally {
    m.pending = false;
    m.liveText = '';
  }

  if (ui.activeNegModal !== m) return;
  if (!verdict || !['accept', 'counter', 'reject'].includes(verdict.decision)) {
    m.history.pop();
    m.lastError = `Diplomatik heyetten yanıt alınamadı${lastErr ? ` (${lastErr})` : ''}. Tekrar dene.`;
    renderNegotiationModal();
    return;
  }

  m.draftInput = '';
  const finalDec = (verdict.decision === 'counter' && m.round >= 4) ? 'reject' : verdict.decision;
  const replyText = String(verdict.reply || (finalDec === 'accept' ? 'Şartlarda uzlaştık, anlaşmayı imzalıyoruz.' : finalDec === 'reject' ? 'Bu şartlarla uzlaşmamız mümkün değil, masadan kalkıyoruz.' : 'Teklifinizi değerlendirdik; ancak karşı şartlarımız var.')).slice(0, 420);
  m.history.push({ role: 'leader', text: replyText });
  applyNegotiationOutcome(m, { ...verdict, decision: finalDec });
}

export async function processChatMessage(userText) {
  const ch = ui.chatChannel;
  if (ch === 'promises' || ch === 'orders') {
    return;
  }
  if (ui.aiPending) return;
  ui.advisorPickerOpen = false;
  const chatArr = getChatHistory(ch);
  chatArr.push({ sender: 'user', text: userText });
  const useLive = ui.useFirebaseAI || Boolean(ui.geminiApiKey);
  const getSpeakerName = () => {
    if (ch === 'advisor') return getActiveAdvisor().name;
    if (ch === 'diplomat') return (NATION_DEFS[ui.chatTargetNation] || NATION_DEFS.ostovya).leader;
    if (ch === 'lobby') return (PARTY_DEFS.find(x => x.id === ui.activeLobbyParty)?.rep) || 'Meclis Temsilcisi';
    if (ch === 'military') return 'Orgeneral Kaya';
    return '';
  };
  const speakerName = getSpeakerName();
  let streamMsg = null;
  let targetStreamText = '';
  let shownLen = 0;
  let revealTimer = null;

  const paintLiveStream = () => {
    if (!streamMsg || !targetStreamText) return;
    if (shownLen < targetStreamText.length) {
      const gap = targetStreamText.length - shownLen;
      const step = gap > 60 ? 6 : (gap > 24 ? 3 : 2);
      shownLen = Math.min(targetStreamText.length, shownLen + step);
      const htmlTxt = escapeHtml(targetStreamText.slice(0, shownLen)) + '<span class="inline-block w-1.5 h-3 bg-sky-500 ml-0.5 align-middle animate-pulse"></span>';
      streamMsg.text = htmlTxt;
      const liveEl = document.getElementById('chat-stream-live');
      if (liveEl && ui.chatChannel === ch) {
        liveEl.innerHTML = htmlTxt;
        const box = document.getElementById('chat-messages');
        if (box) box.scrollTop = box.scrollHeight;
      }
    }
  };

  ui.aiPending = true;
  streamMsg = {
    sender: 'ai',
    speaker: speakerName,
    text: `<span class="text-slate-500 italic inline-flex items-center gap-1.5">${escapeHtml(speakerName)} yazıyor <span class="inline-flex gap-0.5"><span class="w-1 h-1 rounded-full bg-sky-500 animate-bounce"></span><span class="w-1 h-1 rounded-full bg-sky-500 animate-bounce" style="animation-delay:0.12s"></span><span class="w-1 h-1 rounded-full bg-sky-500 animate-bounce" style="animation-delay:0.24s"></span></span></span>`,
    _pending: true
  };
  chatArr.push(streamMsg);
  renderChat();
  revealTimer = setInterval(paintLiveStream, 22);

  let result;
  try {
    const onPartialText = txt => {
      if (!streamMsg || !txt) return;
      const clean = txt.replace(/\n?---ETK[\s\S]*$/i, '').trimStart();
      if (clean.length > targetStreamText.length) targetStreamText = clean;
    };
    if (!useLive) {
      showToast('Görüşme için Ayarlar’dan bağlantıyı etkinleştirin.', 'rose');
      result = null;
    } else {
      result = await callLiveGemini(ch, userText, onPartialText);
    }
    // If response arrived fast or in a single burst, let the user see it flow out smoothly (~0.4-0.9s max)
    if (result && result.replyText) {
      targetStreamText = result.replyText;
      const startWait = Date.now();
      while (shownLen < targetStreamText.length && Date.now() - startWait < 1400) {
        paintLiveStream();
        await new Promise(r => setTimeout(r, 18));
      }
    }
  } finally {
    if (revealTimer) clearInterval(revealTimer);
    ui.aiPending = false;
    for (let i = chatArr.length - 1; i >= 0; i--) { if (chatArr[i]._pending) chatArr.splice(i, 1); }
  }
  if (!result || !result.replyText) {
    renderChat();
    return;
  }
  let effectTag = '';

  const STANCE_LABELS = { defend: 'Savunma', limited: 'Sınırlı Taarruz', offensive: 'Topyekün Taarruz' };
  const TREATY_LABELS = {
    trade: 'Ticaret Anlaşması',
    energy: 'Enerji Hattı',
    arms: 'Silah Satışı',
    nap: 'Saldırmazlık Paktı',
    alliance: 'Askeri İttifak',
    access: 'Askeri Geçiş'
  };
  const addTag = t => { if (t) effectTag += `${effectTag ? ' • ' : ''}${t}`; };
  const normalizeStance = (raw, fallbackText = '') => {
    const s = String(raw || '').toLowerCase().trim();
    if (s === 'defend' || s === 'defensive' || s.includes('savun')) return 'defend';
    if (s === 'limited' || s.includes('sınırlı') || s.includes('sinirli') || s.includes('kısmi')) return 'limited';
    if (s === 'offensive' || s === 'total' || s === 'full' || s === 'all_out' || s.includes('topyek') || s.includes('tam kapsam') || s.includes('imha')) return 'offensive';
    const fb = String(fallbackText || '').toLowerCase();
    if (fb.includes('sınırlı değil') || fb.includes('var gücümüzle') || fb.includes('tüm gücümüzle') || fb.includes('topyek') || fb.includes('tam kapsam') || fb.includes('imha') || fb.includes('yok et') || fb.includes('yok edin') || fb.includes('tüm güçle') || fb.includes('başkentlerini düşür') || fb.includes('başkenti düşür') || fb.includes('başkente yür')) return 'offensive';
    if (fb.includes('sınırlı taarruz') || fb.includes('sınırlı harekât') || fb.includes('sınırlı harekat')) return 'limited';
    if (fb.includes('savunmaya geç') || fb.includes('savunma hattı') || fb.includes('geri çekil') || fb.includes('tahkimat')) return 'defend';
    return null;
  };
  const resolveNationId = raw => {
    if (!raw) return null;
    const q = String(raw).toLowerCase().trim();
    if (NATION_DEFS[q] && q !== 'player') return q;
    const hit = Object.values(NATION_DEFS).find(n => n.id !== 'player' && (n.name.toLowerCase() === q || n.fullName.toLowerCase().includes(q) || q.includes(n.name.toLowerCase())));
    return hit ? hit.id : null;
  };
  const resolveProvinceId = (raw, prefNationId = null) => {
    if (!raw) return null;
    const q = String(raw).toLowerCase().trim();
    const exact = PROVINCE_DEFS.find(p => p.id.toLowerCase() === q || p.name.toLowerCase() === q);
    if (exact) return exact.id;
    const partial = PROVINCE_DEFS.find(p => (!prefNationId || state.world.provinces[p.id]?.controller === prefNationId) && (p.name.toLowerCase().includes(q) || q.includes(p.name.toLowerCase())));
    return partial ? partial.id : null;
  };

  const ef = result.proposedEffects || {};
  const curDateStr = formatDate(state.meta.year, state.meta.month);

  if (ch === 'lobby' && ui.activeLobbyParty && result.proposedEffects) {
    const pSt = state.parliament.parties[ui.activeLobbyParty];
    const pDef = PARTY_DEFS.find(x => x.id === ui.activeLobbyParty);
    const bonus = clamp(Math.round(ef.lobbySupport || 0), 0, 35);
    pSt.lobbiedThisTurn = true;
    pSt.lobbyBonus = bonus;
    if (bonus > 0) pSt.relation = clamp(pSt.relation + Math.round(bonus / 5), 0, 100);
    else pSt.relation = clamp(pSt.relation - 4, 0, 100);
    addTag(bonus > 0 ? `${pDef.short} İkna Edildi: +${bonus} Destek` : `${pDef.short} İkna Olmadı: 0 Destek`);
    ui.activeLobbyParty = null;
  }

  if (ch === 'diplomat' && result.proposedEffects) {
    const targetId = ui.chatTargetNation;
    const nSt = state.world.nations[targetId];
    const nDef = NATION_DEFS[targetId];
    if (ef.relationDelta) {
      if (!state.world.chatRelDeltaThisTurn) state.world.chatRelDeltaThisTurn = {};
      const used = state.world.chatRelDeltaThisTurn[targetId] || 0;
      const rawCl = clamp(Math.round(ef.relationDelta), -15, 15);
      const allowed = rawCl > 0 ? Math.max(0, Math.min(rawCl, 15 - used)) : Math.min(0, Math.max(rawCl, -15 - used));
      if (allowed !== 0) {
        state.world.chatRelDeltaThisTurn[targetId] = used + allowed;
        nSt.relation = clamp(nSt.relation + allowed, -100, 100);
        addTag(`İlişki: ${allowed > 0 ? '+' : ''}${allowed}`);
      } else {
        addTag('Aylık diplomasi etki tavanına ulaşıldı');
      }
    }
    if (ef.peaceAccepted === true && nSt.atWar) {
      nSt.atWar = false;
      nSt.truceUntilTurn = state.meta.turn + 24;
      nSt.relation = Math.max(nSt.relation, -25);
      if (state.world.militaryDirective.targetNation === targetId) state.world.militaryDirective.targetProvince = null;
      pushEvent(curDateStr, `${nDef.fullName} ile diplomasi masasında Barış Antlaşması imzalandı.`);
      showToast(`${nDef.name} ile barış sağlandı!`, 'emerald');
      addTag('✓ Barış İmzalandı');
    }
    if (ef.declareWar === true && !nSt.atWar && !inTruce(targetId)) {
      const spSpend = Math.min(state.macro.politicalCapital, 8);
      state.macro.politicalCapital -= spSpend;
      nSt.atWar = true; nSt.treaties = []; nSt.relation = -100;
      state.macro.prestige = clamp(state.macro.prestige - 10, 5, 100);
      state.world.militaryDirective = { text: `${nDef.name} cephesinde sınırlı taarruz`, targetNation: targetId, targetProvince: null, stance: 'limited' };
      syncProvinceGarrisonsForNation('player', state.macro.militaryPower);
      pushEvent(curDateStr, `${nDef.fullName} ile savaş başladı!`);
      showToast(`${nDef.name} ile savaş başladı!`, 'rose');
      triggerGeopoliticalBacklash(targetId, 'war', curDateStr);
      addTag(`⚔ Savaş Başladı: ${nDef.name}`);
    }
    if (typeof ef.setEmbargo === 'boolean' && ef.setEmbargo !== Boolean(nSt.sanctioned)) {
      nSt.sanctioned = ef.setEmbargo;
      nSt.relation = clamp(nSt.relation + (nSt.sanctioned ? -18 : 8), -100, 100);
      if (nSt.sanctioned) nSt.treaties = nSt.treaties.filter(t => t !== 'trade');
      pushEvent(curDateStr, nSt.sanctioned ? `${nDef.fullName} devletine ekonomik ambargo uygulandı.` : `${nDef.fullName} üzerindeki ambargo kaldırıldı.`);
      addTag(nSt.sanctioned ? 'Ambargo Uygulandı' : 'Ambargo Kaldırıldı');
    }
    const recentDipTranscript = (state.chats.diplomat || [])
      .slice(-6)
      .map(x => `${x.role === 'user' ? 'Paladya' : nDef.leader}: ${x.text}`)
      .join('\n');
    if (ef.openNegotiation && TREATY_LABELS[ef.openNegotiation] && !nSt.atWar && !nSt.treaties.includes(ef.openNegotiation)) {
      const oType = ef.openNegotiation;
      if (oType !== 'energy' || ['ostovya', 'sarmatya'].includes(targetId)) {
        ui.activeTreatyNegotiation = { nationId: targetId, treatyType: oType, label: TREATY_LABELS[oType] };
        addTag(`⚖ Pazarlık Açık: ${TREATY_LABELS[oType]}`);
      }
    }
    if (ef.signedTreaty && TREATY_LABELS[ef.signedTreaty] && !nSt.atWar && nSt.relation >= ({ trade: -10, nap: -25, alliance: 40, energy: 0 }[ef.signedTreaty] ?? -100)) {
      const tType = ef.signedTreaty;
      if (tType === 'energy' && !['ostovya', 'sarmatya'].includes(targetId)) {
        addTag('Enerji anlaşması sadece Ostovya/Sarmatya ile yapılır');
      } else if (!nSt.treaties.includes(tType)) {
        finalizeTreaty(targetId, tType, { agreedSummary: ef.agreedSummary || TREATY_LABELS[tType], transcript: recentDipTranscript });
        addTag(`✓ ${TREATY_LABELS[tType]} İmzalandı`);
        if (ui.activeTreatyNegotiation && ui.activeTreatyNegotiation.treatyType === tType) ui.activeTreatyNegotiation = null;
      }
    }
    if (ef.cancelTreaty && TREATY_LABELS[ef.cancelTreaty] && nSt.treaties.includes(ef.cancelTreaty)) {
      nSt.treaties = nSt.treaties.filter(t => t !== ef.cancelTreaty);
      nSt.relation = clamp(nSt.relation - 12, -100, 100);
      pushEvent(curDateStr, `${nDef.fullName} ile ${TREATY_LABELS[ef.cancelTreaty]} feshedildi.`);
      addTag(`✗ ${TREATY_LABELS[ef.cancelTreaty]} Feshedildi`);
    }
    if (ef.treatyAccepted && ui.activeTreatyNegotiation && ui.activeTreatyNegotiation.nationId === targetId) {
      finalizeTreaty(ui.activeTreatyNegotiation.nationId, ui.activeTreatyNegotiation.treatyType, { agreedSummary: ef.agreedSummary || ui.activeTreatyNegotiation.label, transcript: recentDipTranscript });
      addTag(`✓ ${ui.activeTreatyNegotiation.label} İmzalandı`);
      ui.activeTreatyNegotiation = null;
    } else if (ui.activeTreatyNegotiation && ef.treatyAccepted === false) {
      addTag('✗ Anlaşma Reddedildi');
      ui.activeTreatyNegotiation = null;
    }
  }

  if (ef.prestigeDelta) {
    const cp = clamp(Math.round(ef.prestigeDelta), -8, 5);
    state.macro.prestige = clamp(state.macro.prestige + cp, 5, 100);
    addTag(`İtibar: ${cp > 0 ? '+' : ''}${cp}`);
  }

  if (ch === 'military') {
    let garrisonsDirty = false;
    if (ef.declareWar) {
      const wId = resolveNationId(ef.declareWar);
      if (wId && state.world.nations[wId] && !state.world.nations[wId].atWar && !inTruce(wId)) {
        if (state.macro.politicalCapital >= 8) {
          const wDef = NATION_DEFS[wId];
          state.macro.politicalCapital -= 8;
          state.world.nations[wId].atWar = true;
          state.world.nations[wId].treaties = [];
          state.world.nations[wId].relation = -100;
          state.macro.prestige = clamp(state.macro.prestige - 12, 5, 100);
          state.world.militaryDirective = {
            ...(state.world.militaryDirective || {}),
            text: `${wDef.name} cephesinde taarruz`,
            targetNation: wId,
            stance: 'offensive'
          };
          pushEvent(curDateStr, `Paladya, ${wDef.fullName} devletine savaş ilan etti!`);
          showToast(`${wDef.name} cephesinde savaş başladı!`, 'rose');
          triggerGeopoliticalBacklash(wId, 'war', curDateStr);
          addTag(`⚔ Savaş İlanı: ${wDef.name} (-8 SP)`);
          garrisonsDirty = true;
        } else {
          addTag('Savaş İlanı için 8 SP gerekli');
        }
      }
    }
    if (ef.mobilize === true) {
      if (state.meta.mobilizedThisTurn) {
        addTag('Bu ay zaten seferberlik ilan edildi');
      } else if (state.macro.militaryPower + getPendingRecruitTotal() >= getMaxManpower()) {
        addTag('İnsan gücü tavanına ulaşıldı');
      } else if (state.macro.politicalCapital >= 4 && state.macro.treasury >= 80) {
        state.meta.mobilizedThisTurn = true;
        state.macro.politicalCapital -= 4;
        state.macro.treasury -= 80;
        state.macro.militaryPower += 2500;
        state.macro.mobilizedReserve = (state.macro.mobilizedReserve || 0) + 2500;
        state.world.pendingRecruits.push({ amount: 5000, monthsLeft: 2 });
        state.macro.stability = clamp(state.macro.stability - 4, 5, 100);
        pushEvent(curDateStr, 'Genelkurmay emriyle kısmi seferberlik ilan edildi (+2.500 hemen, +5.000 eğitimde).');
        showToast('Seferberlik başladı (+2.500 hemen, +5.000 eğitimde)!', 'emerald');
        addTag('Seferberlik: +2.500 Hemen / +5.000 Eğitimde (-4 SP)');
        garrisonsDirty = true;
      } else {
        addTag('Seferberlik için 4 SP ve 80 M$ gerekli');
      }
    }
    const inferredStance = normalizeStance(
      typeof ef.newDirective === 'object' && ef.newDirective ? ef.newDirective.stance : null,
      `${userText} ${result.replyText || ''}`
    );
    if (ef.newDirective || inferredStance) {
      const curDir = state.world.militaryDirective || { text: 'Tüm sınırlarda savunma', stance: 'defend' };
      const nextStance = inferredStance || curDir.stance || 'defend';
      const rawNation = typeof ef.newDirective === 'object' && ef.newDirective ? ef.newDirective.targetNation : null;
      const resolvedNation = resolveNationId(rawNation) || resolveNationId(userText) || curDir.targetNation || Object.keys(state.world.nations).find(id => state.world.nations[id].atWar) || null;
      const rawProv = typeof ef.newDirective === 'object' && ef.newDirective ? ef.newDirective.targetProvince : null;
      const wantsCapital = userText.toLowerCase().includes('başkent') && resolvedNation;
      const capProv = wantsCapital ? (PROVINCE_DEFS.find(p => p.capital && state.world.provinces[p.id]?.controller === resolvedNation)?.id || null) : null;
      const resolvedProv = resolveProvinceId(rawProv, resolvedNation) || capProv || (rawProv === null ? null : curDir.targetProvince || null);
      const defaultText = resolvedNation
        ? `${NATION_DEFS[resolvedNation].name} cephesinde ${STANCE_LABELS[nextStance].toLowerCase()}`
        : `Tüm sınırlarda ${STANCE_LABELS[nextStance].toLowerCase()}`;
      const rawDirText = typeof ef.newDirective === 'string'
        ? ef.newDirective
        : (ef.newDirective?.text || ef.newDirective?.directive || defaultText);
      state.world.militaryDirective = {
        ...curDir,
        text: String(rawDirText).slice(0, 80),
        stance: nextStance,
        targetNation: resolvedNation,
        targetProvince: resolvedProv
      };
      const tpName = resolvedProv ? (PROVINCE_DEFS.find(p => p.id === resolvedProv)?.name || '') : '';
      addTag(`Direktif: ${STANCE_LABELS[nextStance]}${tpName ? ` (${tpName})` : ''}`);
      garrisonsDirty = true;
    }
    if (garrisonsDirty) syncProvinceGarrisonsForNation('player', state.macro.militaryPower);
  }

  if (ch === 'advisor' && result.proposedEffects) {
    if (ef.policyAdjust && typeof ef.policyAdjust === 'object') {
      const rawPolId = String(ef.policyAdjust.id || '').toLowerCase().trim();
      const pDef = POLICY_DEFS.find(p => p.id === rawPolId || p.name.toLowerCase() === rawPolId || p.short.toLowerCase() === rawPolId);
      if (pDef && isPolicyUnlocked(pDef)) {
        const pSt = state.policies[pDef.id];
        const isNew = !pSt.active;
        const minV = pDef.type === 'tier' ? 0 : pDef.min;
        const maxV = pDef.type === 'tier' ? pDef.tiers.length - 1 : pDef.max;
        const stepV = pDef.type === 'tier' ? 1 : (pDef.step || 1);
        const rawTarget = typeof ef.policyAdjust.targetValue === 'number'
          ? ef.policyAdjust.targetValue
          : (pSt.value + (Number(ef.policyAdjust.delta) || 0));
        const snapped = clamp(Math.round(rawTarget / stepV) * stepV, minV, maxV);
        if (isNew || snapped !== pSt.value) {
          const spCost = getPolicyActionSpCost(pDef, isNew, pSt.value, snapped);
          if (state.macro.politicalCapital >= spCost) {
            state.macro.politicalCapital -= spCost;
            const fromV = isNew ? minV : pSt.value;
            if (pDef.needsParliament) {
              pSt.pendingValue = snapped; pSt.pendingAction = isNew ? 'enact' : 'update';
              state.parliament.pendingBills = state.parliament.pendingBills.filter(b => !(b.changes.length === 1 && b.changes[0].policyId === pDef.id));
              state.parliament.pendingBills.push({
                id: 'bill_' + Date.now(),
                title: isNew ? `Yeni Yasa: ${pDef.name} (${getPolicyShortBadge(pDef, snapped)})` : `${pDef.name} (${getPolicyShortBadge(pDef, pSt.value)} → ${getPolicyShortBadge(pDef, snapped)})`,
                changes: [{ policyId: pDef.id, policyName: pDef.name, fromValue: fromV, targetValue: snapped, action: isNew ? 'enact' : 'update' }]
              });
              addTag(`Meclise Sunuldu: ${pDef.name} → ${getPolicyShortBadge(pDef, snapped)} (-${spCost} SP)`);
            } else {
              if (pDef.conflictsWith) pDef.conflictsWith.forEach(cid => { if (state.policies[cid]) state.policies[cid].active = false; });
              pSt.active = true; pSt.value = snapped;
              queuePolicyEffect(pDef.id, fromV, snapped);
              addTag(`Uygulandı: ${pDef.name} → ${getPolicyShortBadge(pDef, snapped)} (-${spCost} SP)`);
            }
          } else {
            addTag(`Yetersiz SP: ${pDef.name} için ${spCost} SP gerekli`);
          }
        }
      }
    }
    if (ef.queueOrder && typeof ef.queueOrder === 'string' && ef.queueOrder.trim().length > 3) {
      const ordText = ef.queueOrder.trim().slice(0, 140);
      if (!Array.isArray(state.queuedOrders)) state.queuedOrders = [];
      if (!state.queuedOrders.some(o => o.text.toLowerCase() === ordText.toLowerCase())) {
        state.queuedOrders.push({ id: `ord_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, text: ordText });
        addTag('✓ Emir Kuyruğuna Eklendi');
      }
    }
  }

  if (result._fallbackReason) addTag(`Yerel Yedek (${result._fallbackReason})`);
  chatArr.push({ sender: 'ai', speaker: speakerName, text: result.replyText, effectTag });
  saveState(); renderAll();
}

export function withTimeout(promise, ms, label = 'İşlem') {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} zaman aşımına uğradı (${Math.round(ms / 1000)}sn)`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export function parseJsonResponse(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.replace(/```json\s*/gi, '').replace(/```/g, '').trim();
  const sIdx = cleaned.indexOf('{');
  const eIdx = cleaned.lastIndexOf('}');
  if (sIdx === -1 || eIdx <= sIdx) return null;
  const slice = cleaned.slice(sIdx, eIdx + 1);
  try {
    return JSON.parse(slice);
  } catch (_) {
    try {
      const repaired = slice
        .replace(/\r?\n/g, ' ')
        .replace(/\t/g, ' ')
        .replace(/,\s*([}\]])/g, '$1');
      return JSON.parse(repaired);
    } catch (__) {
      return null;
    }
  }
}

export let fbRuntime = {
  app: null, ai: null, appCheck: null, sdk: null,
  cachedToken: null, cachedExp: 0, tokenForDebug: '',
  tokenPromise: null, initPromise: null,
  modelCache: new Map()
};

export const aiRateGuard = {
  lastCallAt: 0,
  minGapMs: 320,
  cooldowns: new Map(),
  isCoolingDown(modelName) {
    const until = this.cooldowns.get(modelName) || 0;
    if (until > Date.now()) return true;
    if (until) this.cooldowns.delete(modelName);
    return false;
  },
  markRateLimited(modelName, ms = 25000) {
    this.cooldowns.set(modelName, Date.now() + ms);
  },
  async pace() {
    const wait = this.minGapMs - (Date.now() - this.lastCallAt);
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    this.lastCallAt = Date.now();
  }
};

export function supportsThinkingLevel(modelName) {
  const m = String(modelName || '');
  return m.includes('helium') || m.includes('hydrogen') || m.includes('neon') || m.includes('carbon') || m.includes('3.8');
}

export function supportsMinimalThinking(modelName) {
  const m = String(modelName || '').toLowerCase();
  return m.includes('gemini-helium') || m.includes('flash-lite') || m.includes('3.6-flash');
}
export function buildGenerationConfig(modelName, thinkingLevel = 'MINIMAL', jsonMode = false) {
  const gc = {};
  let safeLevel = thinkingLevel;
  if (safeLevel === 'MINIMAL' && !supportsMinimalThinking(modelName)) safeLevel = 'LOW';
  if (safeLevel && supportsThinkingLevel(modelName)) {
    gc.thinkingConfig = { thinkingLevel: safeLevel };
  }
  if (jsonMode) {
    gc.responseMimeType = 'application/json';
  }
  return Object.keys(gc).length ? gc : null;
}

export function isAppCheckError(err) {
  const em = String(err?.message || err || '').toLowerCase();
  return em.includes('403') || em.includes('app check') || em.includes('appcheck');
}

export function isRateLimitError(err) {
  const em = String(err?.message || err || '').toLowerCase();
  return /\b429\b|quota|resource_exhausted|rate.?limit|too many requests/.test(em);
}

export async function fetchAppCheckRestToken(debugToken) {
  const now = Date.now();
  if (fbRuntime.cachedToken && fbRuntime.tokenForDebug === debugToken && now < fbRuntime.cachedExp - 60000) {
    return { token: fbRuntime.cachedToken, expireTimeMillis: fbRuntime.cachedExp };
  }
  if (fbRuntime.tokenPromise && fbRuntime.tokenForDebug === debugToken) {
    return fbRuntime.tokenPromise;
  }
  fbRuntime.tokenForDebug = debugToken;
  fbRuntime.tokenPromise = (async () => {
    try {
      const url = `https://firebaseappcheck.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_CONFIG.projectId)}/apps/${encodeURIComponent(FIREBASE_CONFIG.appId)}:exchangeDebugToken?key=${encodeURIComponent(FIREBASE_CONFIG.apiKey)}`;
      const r = await withTimeout(fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ debugToken })
      }), 12000, 'App Check');
      if (!r.ok) {
        const errTxt = await r.text().catch(() => '');
        throw new Error(`App Check (${r.status}): ${errTxt.slice(0, 120)}`);
      }
      const data = await r.json();
      const ttlSec = parseFloat(String(data.ttl || '3600s').replace('s', '')) || 3600;
      const exp = Date.now() + ttlSec * 1000;
      fbRuntime.cachedToken = data.token;
      fbRuntime.cachedExp = exp;
      return { token: data.token, expireTimeMillis: exp };
    } finally {
      fbRuntime.tokenPromise = null;
    }
  })();
  return fbRuntime.tokenPromise;
}

export async function ensureFirebaseAI(onStatus = null) {
  const dbg = (ui.appCheckDebugToken || DEFAULT_APPCHECK_DEBUG_TOKEN).trim();
  if (fbRuntime.ai && fbRuntime.tokenForDebug === dbg && fbRuntime.cachedToken && Date.now() < fbRuntime.cachedExp - 60000) {
    return fbRuntime;
  }
  if (fbRuntime.initPromise) return fbRuntime.initPromise;
  fbRuntime.initPromise = (async () => {
    try {
      if (onStatus) onStatus('Bağlantı hazırlanıyor...');
      if (!fbRuntime.sdk) {
        const [appMod, aiMod, acMod] = await withTimeout(Promise.all([
          import('https://www.gstatic.com/firebasejs/13.5.0/firebase-app.js'),
          import('https://www.gstatic.com/firebasejs/13.5.0/firebase-ai.js'),
          import('https://www.gstatic.com/firebasejs/13.5.0/firebase-app-check.js')
        ]), 18000, 'Firebase SDK');
        fbRuntime.sdk = { appMod, aiMod, acMod };
      }
      const { appMod, aiMod, acMod } = fbRuntime.sdk;
      if (onStatus) onStatus('Güvenlik doğrulanıyor...');
      await fetchAppCheckRestToken(dbg);
      if (!fbRuntime.app) {
        const existing = typeof appMod.getApps === 'function' ? appMod.getApps().find(a => a.name === 'valerya1974_app') : null;
        fbRuntime.app = existing || appMod.initializeApp(FIREBASE_CONFIG, 'valerya1974_app');
      }
      if (!fbRuntime.appCheck) {
        const provider = new acMod.CustomProvider({
          getToken: () => fetchAppCheckRestToken((ui.appCheckDebugToken || DEFAULT_APPCHECK_DEBUG_TOKEN).trim())
        });
        fbRuntime.appCheck = acMod.initializeAppCheck(fbRuntime.app, { provider, isTokenAutoRefreshEnabled: false });
      }
      if (!fbRuntime.ai) {
        fbRuntime.ai = aiMod.getAI(fbRuntime.app, { backend: new aiMod.GoogleAIBackend() });
      }
      return fbRuntime;
    } finally {
      fbRuntime.initPromise = null;
    }
  })();
  return fbRuntime.initPromise;
}

export async function callFirebaseAIStream(prompt, modelName = 'gemini-helium', onStatus = null, thinkingLevel = 'MINIMAL', onChunk = null, timeoutMs = 26000, jsonMode = false) {
  const rt = await ensureFirebaseAI(onStatus);
  const { aiMod } = rt.sdk;
  if (onStatus) onStatus('Yanıt hazırlanıyor...');
  const cacheKey = `${modelName}|${thinkingLevel || ''}|${jsonMode ? 1 : 0}`;
  let model = rt.modelCache.get(cacheKey);
  if (!model) {
    const cfg = { model: modelName };
    const gc = buildGenerationConfig(modelName, thinkingLevel, jsonMode);
    if (gc) cfg.generationConfig = gc;
    model = aiMod.getGenerativeModel(rt.ai, cfg);
    rt.modelCache.set(cacheKey, model);
  }
  const firstChunkMs = Math.max(8000, Math.min(timeoutMs || 14000, 14000));
  const chunkStallMs = 9000;
  const hardCeilingMs = Math.max(firstChunkMs + 14000, 28000);

  return await new Promise((resolve, reject) => {
    let settled = false;
    let stallTimer = null;
    const done = (ok, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(stallTimer);
      clearTimeout(hardTimer);
      ok ? resolve(val) : reject(val);
    };
    const resetStall = (ms) => {
      clearTimeout(stallTimer);
      stallTimer = setTimeout(() => done(false, new Error('Yanıt zaman aşımı')), ms);
    };
    const hardTimer = setTimeout(() => done(false, new Error('Toplam süre aşımı')), hardCeilingMs);
    resetStall(firstChunkMs);

    (async () => {
      let full = '';
      try {
        const streamRes = await model.generateContentStream(prompt);
        if (streamRes && streamRes.response && typeof streamRes.response.catch === 'function') {
          streamRes.response.catch(() => {});
        }
        for await (const chunk of streamRes.stream) {
          if (settled) return;
          resetStall(chunkStallMs);
          let piece = '';
          try { piece = chunk.text() || ''; } catch (_) {}
          if (piece) {
            full += piece;
            if (onChunk) onChunk(full);
          }
        }
        if (!full && !settled) {
          resetStall(chunkStallMs);
          const finalResp = await streamRes.response;
          try { full = finalResp.text() || ''; } catch (_) {}
        }
        done(true, full);
      } catch (err) {
        if (settled) return;
        // If stream failed to parse (AI/parse-failed) before delivering text, fall back cleanly to non-streaming call
        if (!full && /parse-failed|parse stream|stream/i.test(String(err?.message || err || ''))) {
          try {
            resetStall(chunkStallMs);
            const singleRes = await model.generateContent(prompt);
            const txt = singleRes?.response?.text?.() || '';
            if (txt) {
              if (onChunk) onChunk(txt);
              done(true, txt);
              return;
            }
          } catch (_) {}
        }
        done(false, err);
      }
    })();
  });
}

export async function callDirectGeminiRest(prompt, modelName, thinkingLevel = 'MINIMAL', timeoutMs = 24000, jsonMode = false) {
  const body = { contents: [{ role: 'user', parts: [{ text: prompt }] }] };
  const gc = buildGenerationConfig(modelName, thinkingLevel, jsonMode);
  if (gc) body.generationConfig = gc;
  const r = await withTimeout(fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(ui.geminiApiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  }), timeoutMs, 'Direct API');
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const d = await r.json();
  return d.candidates?.[0]?.content?.parts?.[0]?.text || '';
}

// Her isteğe eklenen kısalık ve üslup kuralları
const STYLE_RULES = `

YAZIM KURALLARI (yukarıdaki her metin alanı için geçerli, JSON yapısını değiştirme):
- Giriş cümlesi, hitap tekrarı ve özet yazma; doğrudan konuya gir.
- Aynı bilgiyi iki kez söyleme. Sıfat ve benzetme yığma.
- Sınırlar: başlık en fazla 6 kelime; açıklama ya da cevap en fazla 2 cümle (35 kelime); seçenek açıklaması ve sonuç en fazla 15 kelime; haber maddesi tek cümle ve en fazla 3 madde.`;

export async function requestLiveAI({ prompt, ladder, jsonMode = false, onChunk = null, onStatus = null, validate = null }) {
  prompt += STYLE_RULES;
  const dedup = [];
  const seen = new Set();
  for (const step of (ladder || [])) {
    const m = step?.model || 'gemini-helium';
    const th = step?.thinking || 'MINIMAL';
    const k = `${m}:${th}`;
    if (!seen.has(k)) { seen.add(k); dedup.push({ model: m, thinking: th, wait: step.wait || 26000 }); }
  }
  if (!dedup.length) return { ok: false, raw: '', parsed: null, error: 'Model listesi boş', is403: false, is429: false };

  const ordered = [
    ...dedup.filter(s => !aiRateGuard.isCoolingDown(s.model)),
    ...dedup.filter(s => aiRateGuard.isCoolingDown(s.model))
  ];

  let lastErr = '';
  let saw403 = false;
  let saw429 = false;

  const runStep = async (step, viaFirebase) => {
    await aiRateGuard.pace();
    const raw = viaFirebase
      ? await callFirebaseAIStream(prompt, step.model, onStatus, step.thinking, onChunk, step.wait, jsonMode)
      : await callDirectGeminiRest(prompt, step.model, step.thinking, step.wait, jsonMode);
    const parsed = validate ? validate(raw) : (jsonMode ? parseJsonResponse(raw) : raw);
    if (parsed) return { ok: true, raw, parsed, model: step.model, thinking: step.thinking };
    return null;
  };

  if (ui.useFirebaseAI) {
    for (const step of ordered) {
      try {
        const hit = await runStep(step, true);
        if (hit) return hit;
        lastErr = 'Geçersiz veya boş yanıt';
      } catch (err) {
        lastErr = String(err?.message || err || '');
        if (isAppCheckError(err)) { saw403 = true; break; }
        if (isRateLimitError(err)) {
          saw429 = true;
          aiRateGuard.markRateLimited(step.model, 25000);
          await new Promise(res => setTimeout(res, 450));
        }
      }
    }
  }

  if (ui.geminiApiKey) {
    for (const step of ordered) {
      try {
        const hit = await runStep(step, false);
        if (hit) return hit;
        lastErr = 'Geçersiz veya boş yanıt';
      } catch (err) {
        lastErr = String(err?.message || err || '');
        if (isRateLimitError(err)) {
          saw429 = true;
          aiRateGuard.markRateLimited(step.model, 25000);
          await new Promise(res => setTimeout(res, 450));
        }
      }
    }
  }

  return { ok: false, raw: '', parsed: null, error: lastErr || 'Bağlantı kapalı', is403: saw403, is429: saw429 };
}

export function escapeHtml(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

export async function ensureAIOpeningMessage(ch, forceNew = false) {
  if (!ui.chatOpen || ch === 'orders' || ui.aiPending) return;
  if (!ui.useFirebaseAI && !ui.geminiApiKey) return;
  if (ch === 'lobby' && !ui.activeLobbyParty) return;

  const adv = getActiveAdvisor();
  let chatArr, key, speakerName, rolePrompt;
  if (ch === 'advisor') {
    if (!state.chats.advisorById) state.chats.advisorById = {};
    if (!Array.isArray(state.chats.advisorById[adv.id])) state.chats.advisorById[adv.id] = [];
    chatArr = state.chats.advisorById[adv.id];
    key = `advisor:${adv.id}`;
    speakerName = adv.name;
    rolePrompt = `Sen Paladya Cumhuriyeti Başdanışmanı ${adv.name} (${adv.title}). Uzmanlığın: ${adv.persona}. Cumhurbaşkanı seninle yeni bir görüşme açtı.`;
  } else if (ch === 'military') {
    chatArr = state.chats.military;
    key = 'military';
    speakerName = 'Orgeneral Kaya';
    rolePrompt = `Sen Paladya Silahlı Kuvvetleri Genelkurmay Başkanı Orgeneral Kaya'sın; 1961 bağımsızlık mücadelesinde Tuğgeneral Demirhan ile omuz omuza savaşmış komutanlardan birisin. Cumhurbaşkanı karargâh hattını açtı.`;
  } else if (ch === 'diplomat') {
    chatArr = state.chats.diplomat;
    const nDef = NATION_DEFS[ui.chatTargetNation] || NATION_DEFS.ostovya;
    key = `diplomat:${nDef.id}:${ui.activeTreatyNegotiation ? ui.activeTreatyNegotiation.treatyType : 'free'}`;
    speakerName = `${nDef.leader} (${nDef.name})`;
    const negTxt = ui.activeTreatyNegotiation ? `Masadaki gündem: ${ui.activeTreatyNegotiation.label}.` : 'Doğrudan diplomatik görüşme açıldı.';
    rolePrompt = `Sen ${nDef.fullName} lideri ${nDef.leader} (${nDef.regime}) olarak konuşuyorsun. ${negTxt}`;
  } else if (ch === 'lobby') {
    chatArr = state.chats.lobby;
    const pDef = PARTY_DEFS.find(x => x.id === ui.activeLobbyParty);
    if (!pDef) return;
    key = `lobby:${pDef.id}:${state.meta.turn}`;
    speakerName = `${pDef.rep} (${pDef.short})`;
    const billTxt = state.parliament.pendingBills.length ? `Meclis gündemindeki "${state.parliament.pendingBills[0].title}" tasarısı` : 'güncel yasama gündemi';
    rolePrompt = `Sen Paladya Meclisi'nde ${pDef.name} temsilcisi ${pDef.rep} olarak kulis odasına çağrıldın. Gündem: ${billTxt}.`;
  } else {
    return;
  }

  if (!forceNew && chatArr.length > 0) return;
  if (ui.openingInFlight[key]) return;
  ui.openingInFlight[key] = true;

  const curDate = formatDate(state.meta.year, state.meta.month);
  const activeCrises = CRISIS_DEFS
    .filter(c => (state.crises?.[c.id]?.severity || 0) >= c.showAt)
    .map(c => `${c.label} (%${Math.round(state.crises[c.id].severity)})`)
    .join(', ') || 'Yok';
  const wars = Object.entries(state.world.nations)
    .filter(([id, n]) => isNationAlive(id) && n.atWar)
    .map(([id]) => NATION_DEFS[id].fullName)
    .join(', ') || 'Yok';

  const openPrompt = `${rolePrompt}
Rolüne tam sadık kalarak, kalıp/robotik cümle kurmadan, şu an ülkede ve bölgede GERÇEKTEN yaşanan gelişmelere, aktif krizlere, savaşlara ve Cumhurbaşkanının geçmişine değinen doğal, canlı en fazla 2 kısa cümlelik bir açılış mesajı yaz. Sadece karakterin konuşma metnini yaz (JSON veya ---ETKI--- yazma).

Tarih: ${curDate} | ${getPresidentBioSummary()}
Hazine: ${state.macro.treasury} M$ (Net ${state.macro.monthlyNet >= 0 ? '+' : ''}${state.macro.monthlyNet} M$), Enflasyon: %${state.macro.inflation.toFixed(1)}, İşsizlik: %${state.macro.unemployment.toFixed(1)}, Popülarite: %${getOverallApproval()}, İstikrar: %${state.macro.stability}, Ordu: ${fmtNum(state.macro.militaryPower)} (Org %${Math.round(state.macro.armyOrg ?? 92)})
Aktif Krizler: ${activeCrises} | Aktif Savaşlar: ${wars}`;

  const pendingBubble = {
    sender: 'ai',
    speaker: speakerName,
    text: `<span class="text-slate-500 italic inline-flex items-center gap-1.5">${escapeHtml(speakerName)} görüşmeyi açıyor <span class="inline-flex gap-0.5"><span class="w-1 h-1 rounded-full bg-sky-500 animate-bounce"></span><span class="w-1 h-1 rounded-full bg-sky-500 animate-bounce" style="animation-delay:0.12s"></span><span class="w-1 h-1 rounded-full bg-sky-500 animate-bounce" style="animation-delay:0.24s"></span></span></span>`,
    _pending: true
  };
  chatArr.push(pendingBubble);
  renderChat();

  let finalTxt = '';
  let lastOpenErr = '';
  try {
    const res = await requestLiveAI({
      prompt: openPrompt,
      jsonMode: false,
      ladder: [
        { model: ui.chatModel || 'gemini-helium', thinking: 'MINIMAL', wait: 12000 },
        { model: 'gemini-3.5-flash-lite', thinking: 'MINIMAL', wait: 10000 }
      ],
      onChunk: chunk => {
        const clean = chunk.split('---ETKI---')[0].trim();
        if (clean) {
          const liveEl = document.getElementById('chat-stream-live');
          if (liveEl && ui.chatChannel === ch) liveEl.innerHTML = escapeHtml(clean).replace(/\n/g, '<br>');
        }
      },
      validate: raw => {
        const clean = String(raw || '').split('---ETKI---')[0].trim();
        return clean || null;
      }
    });
    if (res.ok && res.parsed) finalTxt = res.parsed;
    else lastOpenErr = res.error || '';
  } finally {
    for (let i = chatArr.length - 1; i >= 0; i--) { if (chatArr[i]._pending) chatArr.splice(i, 1); }
    if (finalTxt) {
      chatArr.push({ sender: 'ai', speaker: speakerName, text: finalTxt });
      saveState();
      delete ui.openingInFlight[key];
    } else {
      ui.openingInFlight[key] = 'failed';
      showToast(`${speakerName} ile hat kurulamadı${lastOpenErr ? ` (${lastOpenErr.slice(0, 60)})` : ''}.`, 'rose');
      setTimeout(() => { if (ui.openingInFlight[key] === 'failed') delete ui.openingInFlight[key]; }, 15000);
    }
    renderChat();
  }
}

export function parseStreamedChatPayload(rawText) {
  const str = String(rawText || '').trim();
  const marker = '---ETKI---';
  const idx = str.indexOf(marker);
  if (idx !== -1) {
    const replyText = str.slice(0, idx).trim();
    const jsonPart = str.slice(idx + marker.length).trim();
    let proposedEffects = null;
    try { proposedEffects = parseJsonResponse(jsonPart); } catch (_) {}
    if (replyText) return { replyText, proposedEffects };
  }
  try {
    const parsed = parseJsonResponse(str);
    if (parsed && parsed.replyText) return parsed;
  } catch (_) {}
  if (str) return { replyText: str.replace(/```[\s\S]*?```/g, '').trim(), proposedEffects: null };
  throw new Error('Boş yanıt döndü.');
}

export function buildCompactChatContext(channel) {
  const net = state.macro.income - state.macro.expense;
  const atWarList = Object.entries(state.world.nations)
    .filter(([, n]) => n.atWar)
    .map(([id, n]) => `${NATION_DEFS[id].fullName} (Güç:${formatPowerEstimate(n.militaryPower, state.espionage.networks[id] || 0)})`);
  const warLine = atWarList.length ? `AKTİF SAVAŞLAR: ${atWarList.join(', ')}` : 'AKTİF SAVAŞLAR: Yok (Barış dönemi)';
  const activeCrises = CRISIS_DEFS
    .filter(c => (state.crises?.[c.id]?.severity || 0) >= c.showAt)
    .map(c => `${c.label} %${Math.round(state.crises[c.id].severity)}${state.crises[c.id].entrenched ? '(Kemikleşmiş)' : ''}`);
  const lastEvents = (state.history.recentEvents || []).slice(0, 3).map(e => `${e.date}: ${e.text}`).join(' | ');
  const recentMsgs = getChatHistory(channel).filter(m => !m._pending).slice(-4)
    .map(m => `${m.sender === 'user' ? 'Başkan' : (m.speaker || 'Muhatap')}: ${String(m.text || '').replace(/<[^>]+>/g, '').slice(0, 140)}`).join('\n');

  const coalNames = (state.world.coalition || []).filter(isNationAlive).map(c => NATION_DEFS[c].name);
  const sancNames = Object.entries(state.world.nations).filter(([id, n]) => isNationAlive(id) && n.sanctionedPlayer).map(([id]) => NATION_DEFS[id].name);
  const resProvs = PROVINCE_DEFS.filter(p => p.owner !== 'player' && state.world.provinces[p.id]?.controller === 'player' && (state.world.provinces[p.id]?.resistance || 0) > 10)
    .map(p => `${p.name}(%${Math.round(state.world.provinces[p.id].resistance)})`);
  const lines = [
    PALADYA_WORLD_LORE,
    `Tarih:${formatDate(state.meta.year, state.meta.month)} | Net:${net >= 0 ? '+' : ''}${net}M$ | Hazine:${state.macro.treasury}M$ | GSYH:%${state.macro.gdpGrowth.toFixed(1)} | Enf:%${state.macro.inflation.toFixed(1)} | İşsizlik:%${state.macro.unemployment.toFixed(1)} | Destek:%${getOverallApproval()} | İstikrar:%${state.macro.stability} | Ordu:${fmtNum(state.macro.militaryPower)} | Uluslararası Tehdit:%${Math.round(state.world.threat || 0)}`,
    warLine
  ];
  if (coalNames.length) lines.push(`PALADYA KARŞITI KOALİSYON: ${coalNames.join(', ')}`);
  if (sancNames.length) lines.push(`PALADYA'YA AMBARGO UYGULAYANLAR: ${sancNames.join(', ')}`);
  if (resProvs.length) lines.push(`İŞGAL DİRENİŞİ OLAN EYALETLER: ${resProvs.join(', ')}`);
  if (activeCrises.length) lines.push(`Aktif Krizler: ${activeCrises.join(', ')}`);
  const storyCtxLine = getActiveStoryArcsSummary();
  if (storyCtxLine) lines.push(`Ana Hikaye Devlet Dosyaları: ${storyCtxLine}`);
  if (lastEvents) lines.push(`Son Olaylar: ${lastEvents}`);

  if (channel === 'military') {
    const dir = state.world.militaryDirective || {};
    const stLbl = dir.stance === 'offensive' ? 'Topyekün Taarruz (offensive)' : (dir.stance === 'limited' ? 'Sınırlı Taarruz (limited)' : 'Savunma (defend)');
    const tp = dir.targetProvince ? (PROVINCE_DEFS.find(p => p.id === dir.targetProvince)?.name || dir.targetProvince) : 'Yok';
    const neighbors = Object.entries(state.world.nations)
      .map(([id, n]) => {
        const provs = PROVINCE_DEFS.filter(p => state.world.provinces[p.id]?.controller === id).map(p => `${p.id}:${p.name}`).join(',');
        return `${id}(${NATION_DEFS[id].name}):İlişki ${n.relation}${n.atWar ? ' [SAVAŞTA]' : ''},Güç ${formatPowerEstimate(n.militaryPower, state.espionage.networks[id] || 0)},Teknoloji ${Math.round(n.tech || 42)},Eyaletler[${provs}]`;
      })
      .join(' | ');
    lines.push(`Cumhurbaşkanı & Hikaye: ${getPresidentBioSummary(false)}`);
    lines.push(`Genelkurmay Direktifi: "${dir.text || 'Savunma'}" | Duruş:${stLbl} | Hedef Eyalet:${tp} | Cephe Org:%${Math.round(state.macro.armyOrg ?? 95)} | Paladya Teknoloji:${Math.round(state.macro.tech || 46)} | Savaş Yorgunluğu:%${state.macro.warExhaustion} | Mevcut SP:${state.macro.politicalCapital}`);
    lines.push(`Komşular ve Eyalet ID: ${neighbors}`);
  } else if (channel === 'lobby') {
    const pDef = ui.activeLobbyParty ? PARTY_DEFS.find(x => x.id === ui.activeLobbyParty) : null;
    const pSt = ui.activeLobbyParty ? state.parliament.parties[ui.activeLobbyParty] : null;
    const bills = (state.parliament.pendingBills || []).map(b => b.title).join(', ') || 'Yok';
    lines.push(`Aktif Kulis Partisi: ${pDef ? `${pDef.name} (${pDef.rep}), Sandalye:${pSt?.seats}, İlişki:${pSt?.relation}` : 'Yok (Başkan önce Meclis → Partiler sekmesinden görüşmeye çağırmalı)'} | Gündemdeki Tasarılar: ${bills}`);
  } else if (channel === 'diplomat') {
    const nDef = NATION_DEFS[ui.chatTargetNation];
    const nSt = state.world.nations[ui.chatTargetNation];
    const neg = ui.activeTreatyNegotiation ? `Müzakere:${ui.activeTreatyNegotiation.label}` : 'Serbest görüşme';
    const rpCtx = getPlayerRegimeProfile();
    const tgCtx = calcPlayerMonthlyTechGrowth();
    lines.push(`Cumhurbaşkanı & Hikaye: ${getPresidentBioSummary(false)}`);
    lines.push(`Paladya Rejim Profili: ${rpCtx.authLabel} (Otoriterlik:${rpCtx.authScore}/100), ${rpCtx.econLabel}, Gümrük:%${Math.round(rpCtx.tariffLvl * 35)}, Paladya Teknoloji:${Math.round(state.macro.tech || 46)} (${tgCtx.total >= 0 ? '+' : ''}${tgCtx.total.toFixed(2)}/ay)`);
    lines.push(`Muhatap ID:${ui.chatTargetNation} | ${nDef.fullName} (${nDef.leader}, ${nDef.regime}), İlişki:${nSt.relation}, Teknoloji:${Math.round(nSt.tech || 42)}, Savaş:${nSt.atWar ? 'EVET' : 'Hayır'}, Ambargo:${nSt.sanctioned ? 'EVET' : 'Hayır'}, Anlaşmalar:${nSt.treaties.join(',') || 'Yok'}, Enerji İhracatçısı:${['ostovya','sarmatya'].includes(ui.chatTargetNation) ? 'EVET' : 'Hayır'}, ${neg}`);
  } else if (channel === 'advisor') {
    const neighbors = Object.entries(state.world.nations)
      .map(([id, n]) => `${NATION_DEFS[id].name}:${n.relation}${n.atWar ? '(SAVAŞ)' : ''}`).join(', ');
    const activePols = POLICY_DEFS.filter(p => state.policies[p.id]?.active).slice(0, 18)
      .map(p => `${p.id}:${p.short}(${getPolicyShortBadge(p, state.policies[p.id].value)})`).join(', ');
    lines.push(`Mevcut SP:${state.macro.politicalCapital} | Dış İlişkiler: ${neighbors}`);
    lines.push(`Aktif Politikalar (id:ad): ${activePols}`);
  }
  lines.push(`Başkan Kişisel Durumu (ülke sayılarını etkilemez, sadece sohbet tonuna yansıyabilir): ${getPersonalStateSummary()}`);
  if (recentMsgs) lines.push(`Son Mesajlar:\n${recentMsgs}`);
  return lines.join('\n');
}

export async function testFirebaseConnection() {
  const box = document.getElementById('firebase-status-box');
  const btn = document.getElementById('btn-test-firebase');
  const setStep = msg => {
    if (box) { box.textContent = msg; box.className = 'text-[11px] bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 text-amber-800 font-semibold'; }
  };
  setStep('Firebase AI Logic test ediliyor...');
  if (btn) btn.disabled = true;
  try {
    const raw = await callFirebaseAIStream('Sadece şu JSON yanıtı dön: {"ok":true,"msg":"Bağlantı aktif."}', ui.chatModel, setStep, 'LOW', null, 20000, true);
    const parsed = parseJsonResponse(raw);
    const msg = parsed?.msg || 'Bağlantı başarılı!';
    ui.firebaseLastStatus = `✓ Bağlantı aktif (${msg})`;
    if (box) { box.textContent = ui.firebaseLastStatus; box.className = 'text-[11px] bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5 text-emerald-700 font-semibold'; }
    showToast('Bağlantı aktif!', 'emerald');
  } catch (err) {
    const em = String(err?.message || err || '');
    ui.firebaseLastStatus = `⚠ Bağlantı hatası: ${em.slice(0, 160)}`;
    if (box) { box.textContent = ui.firebaseLastStatus; box.className = 'text-[11px] bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5 text-rose-700 font-semibold'; }
    showToast('Bağlantı testi başarısız oldu; hata detayına bakın.', 'rose');
  } finally {
    if (btn) btn.disabled = false;
  }
}

export async function callLiveGemini(channel, userText, onPartialText) {
  const isAgreement = channel === 'diplomat' || channel === 'lobby';
  const compactCtx = buildCompactChatContext(channel);
  const adv = getActiveAdvisor();
  const roleIntro = channel === 'advisor'
    ? adv.persona
    : (channel === 'military'
      ? 'Sen Paladya Genelkurmay Başkanı Orgeneral Kaya’sın; 1961 bağımsızlık mücadelesinde Tuğgeneral Demirhan ile savaşmış komutanlardan birisin. Net, askeri disiplinli ve somut konuşursun.'
      : `Sen 1974-2000 "Paladya Cumhuriyeti" strateji oyununda ${channel} kanalındaki muhatapsın.`);
  const channelActionSpec = channel === 'military'
    ? `---ETKI---{"prestigeDelta":0,"newDirective":null,"mobilize":false,"declareWar":null}
Kurallar: Başkanın emrine göre GERÇEKTEN HAREKETE GEÇ.
- Başkan taarruz, saldırı, savunma, geri çekilme veya cephe hedefi emri verirse newDirective doldur: {"text":"Kısa Türkçe direktif","stance":"defend|limited|offensive","targetNation":"ulke_id|null","targetProvince":"eyalet_id|null"}.
- "yok et / topyekün / tam kapsamlı saldır / tüm güçle" -> stance:"offensive"; "sınırlı taarruz / yoklama" -> stance:"limited"; "savunma / tahkimat / geri çekil" -> stance:"defend".
- "seferberlik ilan et / yedekleri çağır" derse mobilize:true.
- Barıştaki bir ülkeye açıkça savaş/işgal başlatma emri verirse declareWar:"ulke_id".
- Başkan sadece bilgi soruyorsa aksiyon alanlarını null/false bırak.`
    : channel === 'diplomat'
      ? `---ETKI---{"relationDelta":0,"prestigeDelta":0,"openNegotiation":null,"treatyAccepted":null,"signedTreaty":null,"agreedSummary":null,"cancelTreaty":null,"setEmbargo":null,"peaceAccepted":null,"declareWar":false}
Kurallar: relationDelta -15..15. Gerçekçi ve çıkarını kollayan bir devlet lideri gibi PAZARLIK YAP:
- İLK TURDA HEMEN İMZALAMA: Başkan bir anlaşma önerdiğinde (ilişki >= 55 ve teklif aşırı cömert değilse) hemen onaylama; openNegotiation:"trade"|"energy"|"arms"|"nap"|"alliance"|"access" yaz, treatyAccepted:null ve signedTreaty:null bırak, ülkenin çıkarına göre somut karşı şart sun (peşin ödeme, gümrük/liman ayrıcalığı, siyasi/rakip tavizi vb.).
- GERÇEK RET: İlişki düşükse, teklif tek taraflıysa veya Başkan karşı şartı reddedip hiç taviz vermiyorsa treatyAccepted:false ve negatif relationDelta ile masadan kalk.
- İMZA: Ancak karşılıklı pazarlıkta somut uzlaşı sağlanınca treatyAccepted:true (veya serbest görüşmede signedTreaty:"...") doldur ve agreedSummary içine uzlaşılan şartları 1 cümle yaz (savaştayken imzalanmaz; energy sadece ostovya/sarmatya).
- Anlaşma iptali için cancelTreaty:"trade"|...; ambargo koy/kaldır için setEmbargo:true|false.
- Savaştayken barış/ateşkes kabul edilirse peaceAccepted:true; açık savaş ilanında declareWar:true.`
      : channel === 'advisor'
        ? `---ETKI---{"prestigeDelta":0,"policyAdjust":null,"queueOrder":null}
Kurallar: Başkan sadece soru soruyorsa policyAdjust ve queueOrder null olsun.
- Başkan açıkça listedeki bir politika/vergi/bütçeyi değiştirme emri verirse policyAdjust:{"id":"politika_id","delta":sayı} (ör. +5, -5, +10).
- Başkan politika kaydırıcısı dışındaki somut bir icraat emri verirse ("... yap", "... başlat", "... gönder", "... hazırla") queueOrder:"Kısa Türkçe emir metni" yazarak Emirler kuyruğuna ekle.`
        : `---ETKI---{"prestigeDelta":0,"lobbySupport":0}
Kurallar: Aktif kulis partisi varsa ikna gücüne ve parti çizgisine göre lobbySupport 0..35 (kaba/tehditkar üslupta 0). Aktif parti yoksa lobbySupport:0 bırak ve Başkan'a Meclis → Partiler sekmesinden temsilci çağırmasını hatırlat.`;

  const fullPrompt = `${roleIntro}
Önce en fazla 2 kısa cümle ciddi, doğal Türkçe yanıt yaz (JSON veya kod bloğu ile başlama, doğrudan konuşmaya başla). Hemen ardından yeni satırda ---ETKI--- yazıp tek satır JSON ekle:
${channelActionSpec}
${compactCtx}
Başkan: ${userText}`;

  const ladder = isAgreement
    ? [
        { model: ui.simModel || 'gemini-helium', thinking: 'MINIMAL', wait: 12000 },
                { model: 'gemini-3.5-flash-lite', thinking: 'MINIMAL', wait: 10000 }
      ]
    : [
        { model: ui.chatModel || 'gemini-helium', thinking: 'MINIMAL', wait: 12000 },
        { model: 'gemini-3.5-flash-lite', thinking: 'MINIMAL', wait: 10000 }
      ];

  const res = await requestLiveAI({
    prompt: fullPrompt,
    jsonMode: false,
    ladder,
    onChunk: chunk => {
      if (!onPartialText) return;
      const visible = chunk.split('---ETKI---')[0].trim();
      if (visible) onPartialText(visible);
    },
    validate: raw => {
      try {
        const p = parseStreamedChatPayload(raw);
        return p && p.replyText ? p : null;
      } catch (_) { return null; }
    }
  });
  if (res.ok && res.parsed) {
    ui.firebaseLastStatus = '✓ Bağlantı aktif.';
    return res.parsed;
  }
  if (res.is403) {
    ui.firebaseLastStatus = '⚠ App Check (403): Ayarlar → Debug Token kontrol edin.';
    showToast('Güvenlik doğrulaması (403): Ayarlar’dan Debug Token’ı kontrol edin.', 'amber');
  } else if (res.error) {
    ui.firebaseLastStatus = `⚠ Bağlantı hatası: ${res.error.slice(0, 140)}`;
    const reason = res.is429 ? 'Yoğunluk (429)' : (res.error.toLowerCase().includes('zaman aşımı') ? 'Zaman Aşımı' : 'Bağlantı');
    showToast(`Yanıt alınamadı (${reason}).`, 'rose');
  }
  return null;
}

/* =========================================================================
   10. MASTER RENDER, ANIMATION LOOP & EVENT WIRING
   ========================================================================= */
