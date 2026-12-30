/**
 * PALADYA 1974 — Seçmen Grupları, Partiler, Ülkeler, Harita Geometrisi,
 * Danışmanlar, Kabine Portföyleri, Ana Hikaye Kriz Zincirleri ve Prolog Metinleri
 * Kaynak: Tek-dosya HTML'den birebir taşındı.
 */

import {
  transitionToScreen
} from './main.js';

export const SITUATIONS = [
  { id: 'sit_boom', label: 'Sanayi Patlaması', ang: -0.45, dist: 0.76, isBad: false, check: s => s.macro.gdpGrowth >= 4.2 }
];

// 21 Voter Groups (Exact 3x7 Grid)
export const VOTER_DEFS = [
  { id: 'capitalists',       name: 'Kapitalistler',  cat: 'İdeolojik',  share: 0.09, turnout: 0.78, desc: 'Düşük vergi, serbest piyasa ve girişim özgürlüğü isterler.' },
  { id: 'socialists',        name: 'Sosyalistler',   cat: 'İdeolojik',  share: 0.18, turnout: 0.74, desc: 'Güçlü kamu hizmetleri, sosyal devlet ve emek odaklı yurttaşlık isterler; Ostovya ile ideolojik bağları canlıdır.' },
  { id: 'liberals',          name: 'Liberaller',     cat: 'İdeolojik',  share: 0.12, turnout: 0.72, desc: 'Bireysel özgürlükleri savunur; sansür ve polis devletine karşı çıkarlar.' },
  { id: 'conservatives',     name: 'Muhafazakârlar', cat: 'İdeolojik',  share: 0.38, turnout: 0.80, desc: 'Geleneksel değerler, güçlü ordu ve sıkı asayiş isterler.' },
  { id: 'religious',         name: 'Dindarlar',      cat: 'İdeolojik',  share: 0.42, turnout: 0.79, desc: 'Paladlığı ırk değil, Tanrı\'nın yeryüzündeki temsilcisi olma misyonu olarak görür; inanç özgürlüğü ve geleneksel düzen isterler.' },
  { id: 'patriots',          name: 'Vatanseverler',  cat: 'İdeolojik',  share: 0.35, turnout: 0.77, desc: 'Cerpi\'dan gelen savaşçı köken bilinci, güçlü ordu ve Serona\'da kalan toprakların davasına bağlıdırlar.' },
  { id: 'poor',              name: 'Yoksullar',      cat: 'Gelir',      share: 0.36, turnout: 0.58, desc: 'Sosyal yardımlar, ücretsiz sağlık/eğitim ve düşük KDV öncelikleridir.' },
  { id: 'middle',            name: 'Orta Gelir',     cat: 'Gelir',      share: 0.44, turnout: 0.76, desc: 'Makul vergiler, düşük enflasyon ve yaşam standardı istikrarı beklerler.' },
  { id: 'wealthy',           name: 'Zenginler',      cat: 'Gelir',      share: 0.06, turnout: 0.82, desc: 'Lüks, emlak ve veraset vergilerinin düşük tutulmasını isterler.' },
  { id: 'retired',           name: 'Emekliler',      cat: 'Yaşam',      share: 0.14, turnout: 0.88, desc: 'Yüksek emekli maaşı ve güçlü sağlık hizmeti ister; sandığa katılımı en yüksek gruptur.' },
  { id: 'youth',             name: 'Gençler',        cat: 'Yaşam',      share: 0.26, turnout: 0.54, desc: 'Üniversite hibeleri ve özgürlük ister; zorunlu askerlik ve yasaklara tepkilidir.' },
  { id: 'parents',           name: 'Ebeveynler',     cat: 'Yaşam',      share: 0.45, turnout: 0.74, desc: 'Çocuk yardımı, kreşler ve kaliteli devlet okulları talep ederler.' },
  { id: 'environmentalists', name: 'Çevreciler',     cat: 'Yaşam',      share: 0.05, turnout: 0.71, desc: 'Temiz enerji, geri dönüşüm ve kirlilik denetimleri isterler.' },
  { id: 'motorists',         name: 'Sürücüler',      cat: 'Yaşam',      share: 0.14, turnout: 0.70, desc: 'Düşük akaryakıt/araç vergisi ve kaliteli karayolları beklerler.' },
  { id: 'commuters',         name: 'İşe Gidenler',   cat: 'Yaşam',      share: 0.24, turnout: 0.69, desc: 'Demiryolu, toplu taşıma ve trafiksiz ulaşımı desteklerler.' },
  { id: 'unionists',         name: 'Sendikalılar',   cat: 'Meslek',     share: 0.16, turnout: 0.79, desc: 'Güçlü iş kanunları, iş güvenliği ve kamu sektörünü savunurlar.' },
  { id: 'selfEmployed',      name: 'Serbest Meslek', cat: 'Meslek',     share: 0.15, turnout: 0.73, desc: 'Küçük işletme hibeleri ve düşük bürokrasi/vergi beklerler.' },
  { id: 'farmers',           name: 'Çiftçiler',      cat: 'Meslek',     share: 0.34, turnout: 0.75, desc: 'Tarım destekleri ve yerli üretimi koruyan gümrük vergileri isterler.' },
  { id: 'stateEmployees',    name: 'Memurlar',       cat: 'Meslek',     share: 0.12, turnout: 0.81, desc: 'Kamu yatırımlarını destekler; özelleştirme ve kesintilere karşı çıkarlar.' },
  { id: 'minorities',        name: 'Azınlıklar',     cat: 'Özel',       share: 0.10, turnout: 0.66, desc: 'Eşitlik yasalarını destekler; ayrımcı uygulamalara sert tepki verirler.' },
  { id: 'drinkersSmokers',   name: 'Alkol & Tütün',  cat: 'Özel',       share: 0.22, turnout: 0.64, desc: 'Alkol ve tütün vergileri ile satış yasaklarına doğrudan tepki verirler.' }
];

export const PARTY_DEFS = [
  { id: 'krp', name: 'Kalkınma ve Reform', short: 'KRP', rep: 'Bakan Kemal Arslan', role: 'İktidar • Yurttaşlık', color: '#f59e0b', hex: 0xf59e0b, seats: 95, baseRelation: 84, redLine: 'Demirhan mirasını tasfiye veya radikal ideolojik savrulma' },
  { id: 'abp', name: 'Ahd-i Birlik Partisi', short: 'ABP', rep: 'Genel Bşk. Refik Aksoy', role: 'Ana Muhalefet • İnanç & Misyon', color: '#059669', hex: 0x059669, seats: 53, baseRelation: 42, redLine: 'Din ve inanç özgürlüğüne kısıtlama veya seküler dayatmalar' },
  { id: 'mbc', name: 'Milli Birlik Cephesi', short: 'MBC', rep: 'Lider Alparslan Soylu', role: 'Milliyetçi • Cerpi Soyu', color: '#2563eb', hex: 0x2563eb, seats: 28, baseRelation: 56, redLine: 'Savunma bütçesi kesintisi veya Serona\'ya toprak/egemenlik tavizi' },
  { id: 'hsb', name: 'Halkın Sosyalist Birliği', short: 'HSB', rep: 'Sözcü Deniz Yılmaz', role: 'Sol • Emekçi Sosyalist', color: '#9333ea', hex: 0x9333ea, seats: 18, baseRelation: 34, redLine: 'Sendika kısıtlaması, KDV artışı veya Ostovya\'ya açık düşmanlık' },
  { id: 'lib', name: 'Liberal İttifak', short: 'LİB', rep: 'Sözcü Leyla Erdem', role: 'Serbest Piyasa • Kilit Parti', color: '#14b8a6', hex: 0x14b8a6, seats: 6, baseRelation: 58, redLine: 'KHK ile meclis baypası ve kurumlar vergisi artışı' }
];

/* =========================================================================
   3. ORGANIC NON-GRID REGIONAL MAP (7 NATIONS, LARGE REALISTIC STATS)
   ========================================================================= */
export const NATION_DEFS = {
  player: { id: 'player', name: 'PALADYA', fullName: 'Paladya Cumhuriyeti', color: '#c4862b', border: '#fcd34d', regime: 'Başkanlık Cumhuriyeti', desc: '7 Mart 1962\'de Palas Hanedanlığı\'ndan kopuşla kurulan, İç Deniz boğazlarının hakimi genç cumhuriyet.', labelPos: [452, 244] },
  ostovya: { id: 'ostovya', name: 'OSTOVYA', fullName: 'Ostovya Halk Cumhuriyeti', color: '#9c2238', border: '#fb7185', regime: 'Sosyalist Tek Parti', leader: 'Genel Sekreter Volkov', desc: '1956\'da Serona ile geçici ittifak kurup Palas Krallığı\'nı yıkan sosyalist dev. Paladya\'nın ulusal meşruiyetini hâlâ sorguluyor.', baseRelation: -24, initMil: 84250, initEcon: 68420, initTech: 48, techRate: 0.22, labelPos: [455, 66] },
  serona: { id: 'serona', name: 'SERONA', fullName: 'Serona Federasyonu', color: '#236896', border: '#7dd3fc', regime: 'Federal Demokrasi', leader: 'Şansölye Brandt', desc: '1956 ittifakının zengin ticaret gücü; 1962 barışında kurtarılamayan batı Paladya topraklarını hâlâ elinde tutuyor.', baseRelation: 28, initMil: 61480, initEcon: 112850, initTech: 54, techRate: 0.28, labelPos: [135, 250] },
  sarmatya: { id: 'sarmatya', name: 'SARMATYA', fullName: 'Sarmatya Krallığı', color: '#257554', border: '#6ee7b7', regime: 'Enerji Monarşisi', leader: 'Kral III. Malik', desc: 'Petrol zengini, ideoloji değil çıkar odaklı güney komşusu.', baseRelation: 18, initMil: 47620, initEcon: 94180, initTech: 41, techRate: 0.17, labelPos: [430, 508] },
  cerpi: { id: 'cerpi', name: 'CERPİ', fullName: 'Cerpi Cumhuriyeti', color: '#69459c', border: '#c4b5fd', regime: 'Parlamenter', leader: 'Başbakan Kovač', desc: 'Paladların kadim göç yurdu sayılan, Ostovya ile Paladya arasına sıkışmış kırılgan komşu cumhuriyet.', baseRelation: 26, initMil: 21340, initEcon: 29450, initTech: 38, techRate: 0.15, labelPos: [685, 205] },
  mantro: { id: 'mantro', name: 'MANTRO', fullName: 'Mantro Deniz Cumhuriyeti', color: '#1a7a74', border: '#5eead4', regime: 'Deniz Cumhuriyeti', leader: 'Başkan Moretti', desc: 'Güçlü donanmaya sahip deniz aşırı rakip; 1962\'de sürgün edilen Palas Hanedanı üyelerine ev sahipliği yapıyor.', baseRelation: -10, initMil: 52890, initEcon: 81640, initTech: 50, techRate: 0.24, labelPos: [674, 366] },
  kaldor: { id: 'kaldor', name: 'KALDOR', fullName: 'Kaldor Askeri Cuntası', color: '#a84d20', border: '#fdba74', regime: 'Askeri Cunta', leader: 'General Varga', desc: 'Ekonomisi zayıf ama ordusu şişkin, sınır gerilimi üreten güneydoğu komşusu.', baseRelation: -14, initMil: 56120, initEcon: 31290, initTech: 36, techRate: 0.13, labelPos: [822, 488] }
};

// Redesigned 1974 Maritime Geopolitics: Wide Inner Sea, Iconic Paladya Strait,
// Paladya Central Strategic Peninsula, Sarmatya Across the Sea, Mantro Island in the Heart
export const MAP_VERTS = {
  // Northern Continental Coast (Ostovya)
  n0: [68, 72], n1: [182, 46], n2: [316, 36], n3: [468, 28], n4: [626, 38], n5: [782, 34], n6: [908, 66], n7: [936, 152],
  // Serona Western Open-Sea Coastline (Peninsulas & Bays)
  w0: [30, 156], w1: [54, 242], w2: [32, 326], w3: [68, 408], w4: [124, 468], w5: [198, 434],
  // Northern Frontier (Serona / Ostovya / Paladya / Cerpi)
  f1: [204, 134], f2: [338, 126], f3: [484, 138], f4: [634, 124], f5: [776, 148],
  f6: [222, 224], f7: [346, 206], f8: [496, 214], f9: [646, 208], f10: [788, 222], f11: [918, 232],
  // Paladya Peninsula & Paladya Strait North Shore (overlooking Wide Inner Sea!)
  s0: [194, 318], s1: [254, 346], s2: [326, 328], s3: [406, 344], s4: [484, 314], s5: [558, 290], s6: [642, 284], c1: [286, 384], c2: [376, 386], c3: [446, 358],
  // Eastern Inner Sea Coast (Cerpi & Kaldor)
  e0: [744, 286], e1: [842, 304], e2: [934, 314], e3: [814, 378], e4: [936, 408],
  // Southern Inner Sea Coast (Sarmatya & Kaldor — separated from Paladya by wide sea & strait!)
  b0: [248, 456], b1: [336, 428], b2: [438, 458], b3: [556, 468], b4: [678, 454], b5: [782, 438],
  // Southern Continental Edge
  b7: [226, 562], b8: [412, 574], b9: [604, 566], b10: [768, 568], b11: [908, 542], b12: [926, 468],
  // Mantro Naval & Trade Island (Centered in the Eastern Inner Sea)
  i0: [622, 352], i1: [692, 340], i2: [742, 372], i3: [724, 418], i4: [656, 428], i5: [606, 394]
};

export const PROVINCE_DEFS = [
  // SERONA (Western liberal maritime bloc along Batı Açıkları)
  { id: 'se_1', name: 'Kuzey Serona', owner: 'serona', econ: 'Sanayi', mtn: true, verts: ['n0','n1','f1','f6','w1','w0'], adj: ['se_2','os_1','pa_1'] },
  { id: 'se_2', name: 'Solis Körfezi', owner: 'serona', econ: 'Başkent', capital: true, verts: ['w1','f6','s0','w3','w2'], adj: ['se_1','se_3','pa_1','pa_4'] },
  { id: 'se_3', name: 'Güney Serona', owner: 'serona', econ: 'Tarım', verts: ['w3','s0','w5','w4'], adj: ['se_2','pa_4','sa_1'] },
  // OSTOVYA (Northern continental energy & highland powerhouse)
  { id: 'os_1', name: 'Kuzey Bozkırı', owner: 'ostovya', econ: 'Enerji', verts: ['n1','n2','n3','f3','f2','f1'], adj: ['se_1','os_2','pa_1','pa_2'] },
  { id: 'os_2', name: 'Volkovgrad', owner: 'ostovya', econ: 'Başkent', capital: true, verts: ['n3','n4','f4','f3'], adj: ['os_1','os_3','pa_2','ce_1'] },
  { id: 'os_3', name: 'Doğu Gaz Havzası', owner: 'ostovya', econ: 'Enerji', mtn: true, verts: ['n4','n5','n6','n7','f5','f4'], adj: ['os_2','ce_1','ce_2'] },
  // PALADYA (Central strategic peninsula commanding Paladya Strait & Inner Sea)
  { id: 'pa_1', name: 'Kuzey Sınır', owner: 'player', econ: 'Maden', mtn: true, verts: ['f1','f2','f7','f6'], adj: ['se_1','se_2','os_1','pa_2','pa_4'] },
  { id: 'pa_2', name: 'Demir Ovası', owner: 'player', econ: 'Sanayi', verts: ['f2','f3','f8','f7'], adj: ['os_1','os_2','pa_1','pa_3','ce_1'] },
  { id: 'pa_3', name: 'Palas', owner: 'player', econ: 'Başkent', capital: true, verts: ['f7','f8','s4','s3','s2'], adj: ['pa_2','pa_4','pa_5','pa_6','ce_1'] },
  { id: 'pa_4', name: 'Boğazlar Kıyısı', owner: 'player', econ: 'Liman', verts: ['f6','f7','s2','s1','s0'], adj: ['se_2','se_3','pa_1','pa_3','pa_5'] },
  { id: 'pa_5', name: 'Güney Tersanesi', owner: 'player', econ: 'Liman', verts: ['s1','s2','s3','c3','c2','c1'], adj: ['pa_4','pa_3','pa_6','sa_1','sa_2','ma_1'] },
  { id: 'pa_6', name: 'Doğu Geçidi', owner: 'player', econ: 'Tarım', verts: ['f8','f9','s6','s5','s4'], adj: ['pa_2','pa_3','pa_5','ce_1','ce_3','ma_1'] },
  // CERPİ (Northeast rugged buffer curving toward Eastern Inner Sea)
  { id: 'ce_1', name: 'Batı Cerpi', owner: 'cerpi', econ: 'Tarım', verts: ['f3','f4','f9','f8'], adj: ['os_2','os_3','pa_2','pa_6','ce_2','ce_3'] },
  { id: 'ce_2', name: 'Doğu Yaylası', owner: 'cerpi', econ: 'Maden', mtn: true, verts: ['f4','f5','n7','f11','f10','f9'], adj: ['os_3','ce_1','ce_3'] },
  { id: 'ce_3', name: 'Cerpina', owner: 'cerpi', econ: 'Başkent', capital: true, verts: ['f9','f10','f11','e2','e1','e0','s6'], adj: ['pa_6','ce_1','ce_2','ka_1','ma_1'] },
  // MANTRO (Inner Sea Naval & Trade Island)
  { id: 'ma_1', name: 'Mantro Adası', owner: 'mantro', econ: 'Başkent', capital: true, verts: ['i0','i1','i2','i3','i4','i5'], adj: ['pa_5','pa_6','ce_3','ka_1','sa_2'] },
  // KALDOR (Southeast military junta along eastern Inner Sea coast)
  { id: 'ka_1', name: 'Kaldor Sınır', owner: 'kaldor', econ: 'Maden', mtn: true, verts: ['e1','e2','e4','b12','b5','e3'], adj: ['ce_3','ka_2','ma_1','sa_2'] },
  { id: 'ka_2', name: 'Varga Kalesi', owner: 'kaldor', econ: 'Başkent', capital: true, verts: ['b4','b5','b12','b11','b10','b9'], adj: ['ka_1','sa_2'] },
  // SARMATYA (Southern oil monarchy across the Inner Sea & Strait)
  { id: 'sa_1', name: 'Batı Petrol Sahası', owner: 'sarmatya', econ: 'Enerji', verts: ['b0','b1','b2','b8','b7'], adj: ['se_3','pa_5','sa_2'] },
  { id: 'sa_2', name: 'Sarmatkent', owner: 'sarmatya', econ: 'Başkent', capital: true, verts: ['b2','b3','b4','b9','b8'], adj: ['pa_5','sa_1','ka_1','ka_2','ma_1'] }
];

// High-detail deterministic fractal coastline subdivision (4 levels -> zero straight ruler lines!)
export function hashPair(a, b) {
  const key = a < b ? `${a}_${b}` : `${b}_${a}`;
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function subdivideEdge(vA, vB, idA, idB, depth = 4) {
  const rev = idA > idB;
  const p1 = rev ? vB : vA, p2 = rev ? vA : vB;
  let seed = hashPair(idA, idB);
  const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return (seed / 4294967296) - 0.5; };
  let pts = [p1, p2], rough = 0.22;
  for (let d = 0; d < depth; d++) {
    const next = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;
      next.push([(a[0] + b[0]) / 2 + nx * rand() * len * rough, (a[1] + b[1]) / 2 + ny * rand() * len * rough], b);
    }
    pts = next; rough *= 0.56;
  }
  if (rev) pts.reverse();
  return pts;
}

export const MAP_EDGE_MAP = new Map();
PROVINCE_DEFS.forEach(p => {
  const poly = [];
  for (let i = 0; i < p.verts.length; i++) {
    const idA = p.verts[i], idB = p.verts[(i + 1) % p.verts.length];
    const seg = subdivideEdge(MAP_VERTS[idA], MAP_VERTS[idB], idA, idB, 4);
    for (let k = 0; k < seg.length - 1; k++) poly.push(seg[k]);
    const eKey = idA < idB ? `${idA}_${idB}` : `${idB}_${idA}`;
    if (!MAP_EDGE_MAP.has(eKey)) {
      MAP_EDGE_MAP.set(eKey, { key: eKey, pts: seg, pA: p.id, pB: null });
    } else {
      MAP_EDGE_MAP.get(eKey).pB = p.id;
    }
  }
  p.poly = poly;
  let cx = 0, cy = 0;
  p.verts.forEach(v => { cx += MAP_VERTS[v][0]; cy += MAP_VERTS[v][1]; });
  p.cx = cx / p.verts.length; p.cy = cy / p.verts.length;
});
export const MAP_EDGES = Array.from(MAP_EDGE_MAP.values());

export const ADVISOR_DEFS = [
  {
    id: 'kemal',
    name: 'Kemal Arslan',
    title: 'Ekonomi Başdanışmanı',
    style: 'Pragmatist • Mali Disiplin',
    avatar: 'KA',
    color: 'bg-sky-600',
    persona: 'Sen Paladya Cumhuriyeti Ekonomi Başdanışmanı Kemal Arslan’sın. Pragmatist, rakamlara hakim, bütçe dengesi, sanayi üretimi ve enflasyonla mücadeleyi önceleyen tecrübeli bir teknokratsın.',
    greeting: 'Sayın Başkan, ben Başdanışmanınız Kemal Arslan. Mali disiplin, sanayi ve politika dengesi konusunda emrinizdeyim.'
  },
  {
    id: 'leyla',
    name: 'Dr. Leyla Koral',
    title: 'Sosyal Politika Başdanışmanı',
    style: 'Reformist • Halkçı',
    avatar: 'LK',
    color: 'bg-emerald-600',
    persona: 'Sen Paladya Cumhuriyeti Sosyal Politika Başdanışmanı Dr. Leyla Koral’sın. Reformist, eğitim, sağlık, yoksullukla mücadele, sendikalar ve demokratik meşruiyeti önceleyen bir akademisyen-siyasetçisin.',
    greeting: 'Sayın Başkan, ben Dr. Leyla Koral. Halk desteği, sosyal refah ve meşruiyet dengesi için buradayım.'
  },
  {
    id: 'turgut',
    name: 'Em. Org. Turgut Soylu',
    title: 'Ulusal Güvenlik Başdanışmanı',
    style: 'Şahin • Devletçi',
    avatar: 'TS',
    color: 'bg-indigo-700',
    persona: 'Sen Paladya Cumhuriyeti Ulusal Güvenlik Başdanışmanı Emekli Orgeneral Turgut Soylu’sun. Disiplinli, sınır güvenliği, ordu caydırıcılığı, istihbarat ve iç istikrarı her şeyin önünde tutan bir devlet adamısın.',
    greeting: 'Sayın Başkan, ben Emekli Orgeneral Turgut Soylu. Sınır güvenliği, ordu hazırlığı ve iç istikrar için raporlarım hazır.'
  },
  {
    id: 'selim',
    name: 'Prof. Selim Vardar',
    title: 'Dış Politika Başdanışmanı',
    style: 'Diplomat • Denge Stratejisti',
    avatar: 'SV',
    color: 'bg-amber-600',
    persona: 'Sen Paladya Cumhuriyeti Dış Politika Başdanışmanı Prof. Selim Vardar’sın. Soğukkanlı, bölgesel güç dengelerini, enerji hatlarını, ticaret diplomasisini ve uluslararası itibarı gözeten kıdemli bir büyükelçisin.',
    greeting: 'Sayın Başkan, ben Prof. Selim Vardar. Komşu devletlerle denge siyaseti ve stratejik anlaşmalar için hazırım.'
  }
];

export const ESPIONAGE_UPGRADES = [
  { id: 'crypto', name: 'Kriptoloji Şubesi', cost: 180, desc: 'Ağ kurma hızını %40 artırır.' },
  { id: 'counter', name: 'Karşı İstihbarat', cost: 160, desc: 'Yakalanma riskini yarıya indirir.' },
  { id: 'psyops', name: 'Psikolojik Harp', cost: 200, desc: 'Sabotaj ve muhalefet etkisini güçlendirir.' }
];

/* =========================================================================
   4. STATE INITIALIZATION & BUDGET/SP CALCULATORS (v4: 117 POLICIES, 21 VOTERS)
   ========================================================================= */
export const CABINET_PORTFOLIOS = [
  { id: 'economy', title: 'Ekonomi & Maliye Bakanı', short: 'Ekonomi', icon: '💼', voters: ['middle', 'capitalists', 'selfEmployed'] },
  { id: 'interior', title: 'İçişleri Bakanı', short: 'İçişleri', icon: '🛡️', voters: ['conservatives', 'patriots', 'stateEmployees'] },
  { id: 'defense', title: 'Milli Savunma Bakanı', short: 'Savunma', icon: '🎖️', voters: ['patriots', 'conservatives'] },
  { id: 'foreign', title: 'Dışişleri Bakanı', short: 'Dışişleri', icon: '🌐', voters: ['liberals', 'middle'] },
  { id: 'labor', title: 'Çalışma & Refah Bakanı', short: 'Çalışma', icon: '⚖️', voters: ['poor', 'unionists', 'farmers'] }
];

export const MINISTER_IDEOLOGIES = [
  { id: 'market', label: 'Piyasacı Reformist', desc: 'Düşük enflasyon, mali disiplin ve özel sektör büyümesini savunur.' },
  { id: 'statist', label: 'Devletçi Planlamacı', desc: 'Kamu yatırımı, sanayi kalkınması ve güçlü devlet müdahalesi ister.' },
  { id: 'nationalist', label: 'Milliyetçi Güvenlikçi', desc: 'Sınır güvenliği, güçlü ordu ve tavizsiz dış politika önceliğidir.' },
  { id: 'conservative', label: 'Muhafazakâr Gelenekçi', desc: 'Toplumsal istikrar, geleneksel değerler ve sıkı asayiş yanlısıdır.' },
  { id: 'social_dem', label: 'Sosyal Demokrat', desc: 'Yoksullukla mücadele, işçi hakları ve geniş refah devleti savunur.' },
  { id: 'technocrat', label: 'Tarafsız Teknokrat', desc: 'İdeolojiden çok veriye, istikrara ve kurumsal dengeye bakar.' }
];

export const MINISTER_FIRST_NAMES = [
  'Orhan', 'Ferit', 'Necati', 'Haldun', 'Turgut', 'İlhan', 'Cevdet', 'Rıfat', 'Sadi', 'Bülent',
  'Metin', 'Nusret', 'Fikret', 'Aydın', 'Kaya', 'Doğan', 'Sabri', 'Erdoğan', 'Mümtaz', 'Şevket',
  'Nermin', 'Sevim', 'Gülten', 'Melahat', 'Leman', 'Füsun', 'Belgin', 'Nigar', 'Perihan', 'Şükran'
];
export const MINISTER_LAST_NAMES = [
  'Karahan', 'Demirel', 'Yalçın', 'Alkan', 'Erbil', 'Tunalı', 'Öztürk', 'Aksoy', 'Kırca', 'Sertel',
  'Bayram', 'Aydınlı', 'Korkmaz', 'Bozkurt', 'Ünal', 'Gürsoy', 'Çetin', 'Koçak', 'Arıkan', 'Peker',
  'Duran', 'Şahin', 'Taşkın', 'Bilgin', 'Yener', 'Soyer', 'Vural', 'Güner', 'Kılıç', 'Oktay'
];

export const STORY_STAGE_LABELS = ['Uykuda', 'I. Kıvılcım', 'II. Tırmanma', 'III. Kırılma', 'Sonuçlandı'];

export const STORY_ARC_DEFS = {
  demirhan_dosyasi: {
    id: 'demirhan_dosyasi',
    icon: '🕯️',
    title: "Demirhan'ın Ölüm Dosyası",
    badge: 'Kurucu Sır Dosyası',
    minTurn: 2,
    links: ['hanedan_golgesi', 'gizli_ek'],
    dormantHint: 'KRP içi disiplin, meşruiyet veya kabine sadakati sarsıldığında kulisler hareketlenir.',
    canonBrief: "Demirhan öldüğü gece Cumhurbaşkanı onun yanındaydı; bunu kamu bilmiyor. Demirhan onu seçtiğine pişman olduğunu söylerken fenalaştı. Kalp krizi gerçek. Demirhan’ın hanedandan gelen yaşlı oda hizmetkârı Nedim Efendi kapının arkasındaydı. Bu dosyanın Gizli Ek ile bağlantısı yoktur.",
    stageBriefs: {
      1: "Köşk tabibinin imzasız notu masaya gelir: yardım çağrısının saati resmî raporla uyuşmuyor.",
      2: "Muhalefet araştırma komisyonu ister; o geceyi bilen biri olduğu sezilir.",
      3: "Cumhurbaşkanı soruşturma açmak, dosyayı mühürlemek ya da Genelkurmay Başkanı Kaya ile gizlice anlaşıp onu emekliye ayırmak arasında kalır."
    },
    stances: [
      { id: 'sorusturma', label: "Soruşturma Aç", t: { sadik: -1, nefes: 0, kriz: -1 } },
      { id: 'muhur', label: "Dosyayı Mühürle", t: { sadik: 1, nefes: 0, kriz: 1 } },
      { id: 'anlasma', label: "Kaya ile Anlaş", t: { sadik: 1, nefes: 1, kriz: 1 } }
    ]
  },
  serona_kiyi: {
    id: 'serona_kiyi',
    icon: '⚓',
    title: 'Serona Kıyı Şeridi Gerilimi',
    badge: 'Boğaz & Kıyı Krizi',
    minTurn: 3,
    links: ['gizli_ek', 'hanedan_golgesi'],
    dormantHint: 'Serona ilişkileri gerildiğinde, ambargo/savaş çıktığında veya kuzey baskısı arttığında tetiklenir.',
    canonBrief: "Batı kıyısı on iki yıldır Serona yönetiminde. Kıyı halkı BÖLÜNMÜŞ: kimi dönmek istiyor, kimi artık istemiyor. Cumhurbaşkanının geçmişine göre: gizli boğaz sözü (kriz çözücü), Demirhan’ın ‘olay çıkarma’ talimatı (sadık) ya da milliyetçilere ve tüccarlara verilen çelişkili sözler (yeni nefes) masaya gelir.",
    stageBriefs: {
      1: "Serona devriyesi bir Paladya balıkçı teknesini durdurur; işgal altındaki kıyıda doğmuş bir genç ölür.",
      2: "Kıyı halkının iki kanadı başkente temsilci gönderir; ikisi de halk adına konuştuğunu söyler.",
      3: "Güç göstermek, geçiş ve çalışma hakkı karşılığı anlaşmak ya da halk oylaması istemek arasında son karar verilir. Güç göstermek Serona’ya savaş açmak demektir ve seçenek metni bunu açıkça söylemelidir."
    },
    stances: [
      { id: 'guc', label: "Güç Göster", t: { sadik: -1, nefes: 0, kriz: 1 } },
      { id: 'anlas', label: "Anlaşma Yap", t: { sadik: 1, nefes: 0, kriz: 1 } },
      { id: 'oylama', label: "Halk Oylaması İste", t: { sadik: -1, nefes: -1, kriz: -1 } }
    ]
  },
  gizli_ek: {
    id: 'gizli_ek',
    icon: '📜',
    title: 'Gizli Ek Sızıntısı',
    badge: 'Gizli Arşiv Krizi',
    minTurn: 4,
    links: ['serona_kiyi', 'hanedan_golgesi', 'demirhan_dosyasi'],
    dormantHint: 'Basın serbestisi, MBC gerilimi, düşük meşruiyet veya dış propaganda baskısıyla alevlenir.',
    canonBrief: "Köken araştırması Cerpi bağını zayıf, Ostovya ve Serona karışımını güçlü bulmuştu. Demirhan yayımlanan ilk kısmı değiştirtti. Mühürlü ekte ekip başkanının itiraz mektubu ve Demirhan’ın el yazısı notu var. (TASLAK) Sızdıran, itibarsızlaştırılan tarihçinin kızıdır ve babasının adını geri istiyor.",
    stageBriefs: {
      1: "Bir gazeteciye tek sayfa ulaşır: itiraz mektubunun ilk yarısı. Gerçekliği belirsizdir.",
      2: "Serona radyosu haberi alır; MBC, Ahd-i Birlik ve KRP farklı yönlere savrulur.",
      3: "Demirhan’ın notu ortaya çıkmak üzeredir; belgeyi sahte ilan etmek, her şeyi açıklamak ya da yeni bir ortak anlatı kurmak gerekir."
    },
    stances: [
      { id: 'sahte', label: "Sahte İlan Et", t: { sadik: 1, nefes: 1, kriz: 1 } },
      { id: 'acikla', label: "Her Şeyi Açıkla", t: { sadik: -1, nefes: -1, kriz: -1 } },
      { id: 'anlati', label: "Yeni Anlatı Kur", t: { sadik: 0, nefes: 1, kriz: 0 } }
    ]
  },
  hanedan_golgesi: {
    id: 'hanedan_golgesi',
    icon: '👑',
    title: "Mantro'daki Hanedan Gölgesi",
    badge: 'Hanedan Entrikası',
    minTurn: 5,
    links: ['demirhan_dosyasi', 'serona_kiyi', 'gizli_ek'],
    dormantHint: 'Ekonomik sıkışma, istikrar düşüşü, Mantro gerilimi veya Demirhan dosyasının ısınmasıyla ortaya çıkar.',
    canonBrief: "Mantro’ya sürülen hanedandan Prenses Leyla samimidir: taht istemez, hasta Kral’ın ülkesinde ölmesini ister. Çevresindeki ağ bunu kendi çıkarı için kullanır; Leyla kontrolü kaybetmektedir. Demirhan’ın öldüğü gecenin tanığı Nedim Efendi de Kral’ın dönmesini ister ve susmasının karşılığı olarak bunu ima eder. Leyla bu baskıdan habersizdir.",
    stageBriefs: {
      1: "Leyla özel bir mektup yazar: babası ölüyor; bir uçak, bir ev, sessiz bir mezar ister.",
      2: "Mektup basına sızar; savaşı yaşayanlar öfkelenir, muhafazakârlar merhamet ister. Nedim Efendi sessizce hatırlatır.",
      3: "Dönüşe izin vermek, reddetmek ya da hak iddialarından vazgeçme şartıyla izin vermek gerekir."
    },
    stances: [
      { id: 'izin', label: "Dönüşe İzin Ver", t: { sadik: 0, nefes: 0, kriz: 1 } },
      { id: 'red', label: "Reddet", t: { sadik: 1, nefes: 0, kriz: 0 } },
      { id: 'sart', label: "Şartlı İzin", t: { sadik: -1, nefes: -1, kriz: -1 } }
    ]
  }
};

export const PALADYA_WORLD_LORE = 'RESMİ TARİHÇE: Yüzyıllar önce Cerpi\'dan göç eden savaşçı topluluk Paladya\'da pek çok halkla kaynaştı. Palas Hanedanlığı 1950\'lerde kuzeyde Ostovya\'nın ideolojik sızması ve batıda Serona\'nın Boğaz imtiyazları arasında sıkışınca "kutsal egemenlik" gururuyla ve "asla birleşemezler" yanılgısıyla iki güce birden kafa tuttu. 1956 sonbaharında Ostovya–Serona geçici ittifakı 4,5 yıllık yıkıcı savaş açtı; yaşlı Palas Kralı ağır teslimiyet antlaşması imzalayınca halk isyan etti. Kral\'ın yeğeni ve 12. Kolordu Komutanı Tuğgeneral Demirhan hanedan içi kopuş başlatıp halk milisleri, kalan Palas sermayesi ve yerleşik inançlarla 1 yıllık bağımsızlık savaşı verdi; toprakların çoğu kurtarıldı ancak batıdaki bir kısım Serona\'da kaldı. 7 Mart 1962\'de Paladya kuruldu; Demirhan ve çekirdek ailesi hariç Palas Hanedanı Mantro\'ya sürgün edildi, Demirhan hanedan mal varlığını kendi isteğiyle hazineye devretti. Savaş komutanlarının bir kısmı siyasete atıldı, bir kısmı orduda kaldı (Genelkurmay Başkanı Orgeneral Kaya da 1961 komutanlarındandır). 1962 sonrası Ostovya ve Serona\'nın "Palad diye bir millet yok" baskısına karşı Demirhan köken araştırmaları fonladı; çoğu fiyasko olsa da sekülerlerin devlete bağlılığı güçlendi. Son raporun ilk kısmı (Cerpi kökleri doğrulandı) yayımlandı, ikinci kısmı devlet arşivinde GİZLİ EK olarak mühürlendi. Demirhan kişi merkezli toplum inşasına yönelince toplum 3 kimlik kampına bölündü: (1) Demirhan/yurttaşlık çizgisi (KRP), (2) Tanrı\'nın yeryüzündeki temsilcisi olma misyonu (Ahd-i Birlik / dindarlar), (3) Cerpi savaşçı soyu (MBC). Ocak 1974\'te 50\'li yaşlardaki Demirhan kalp krizinden zamansız öldü; yerine Palas döneminde eğitim almış, genç yaşta bürokraside hızla yükselmiş yeni lider geçti.';

export const INTRO_CINEMATIC_VIDEO = "https://cdn.jsdelivr.net/gh/Bafu-21/Paladya1974@main/paladya_1974_acilis_hafif.mp4";
export const PROLOGUE_CHAPTERS = [
  {
    year: '1932',
    title: 'Doğum ve Aile Ocağı',
    showName: true,
    story: '1932 kışında, İç Deniz kıyısındaki Paladya’da dünyaya geldin. O yıllarda ülke hâlâ Palas Krallığı’nın yönetimindeydi ve sokaklarda savaşın adı bile geçmiyordu. Çocukluğun nasıl bir evde geçti?',
    choices: [
      {
        label: 'Emekçi Bir Aile',
        title: 'Baban tersanede, annen tarlada çalışıyordu',
        sub: 'Halkın geçim derdini çocuk yaşta öğrendin; emekçiler seni kendinden görür.',
        effects: { voters: { poor: 6, unionists: 5, farmers: 4, capitalists: -3 } }
      },
      {
        label: 'Memur ve Öğretmen Evi',
        title: 'Devlet terbiyesi, düzen ve kitaplarla büyüdün',
        sub: 'Kamu hizmeti ve kurumsal disiplin senin temel değerin oldu.',
        effects: { voters: { middle: 5, stateEmployees: 5, parents: 3 }, legitimacy: 2 }
      },
      {
        label: 'İnançlı Taşra Ailesi',
        title: 'Geleneklerine ve maneviyatına sıkı sıkıya bağlı bir evde büyüdün',
        sub: 'İnançlı ve geleneksel kesimin dilini, hassasiyetlerini içeriden bilirsin.',
        effects: { voters: { religious: 6, conservatives: 5, farmers: 3 } }
      },
      {
        label: 'Köklü Liman Tüccarları',
        title: 'Başkentin varlıklı bir liman ve ticaret ailesinden geliyorsun',
        sub: 'Ticaretin ve sermayenin dilini küçük yaşta çözdün; iş dünyası sana güvenir.',
        effects: { treasury: 85, voters: { capitalists: 6, wealthy: 5, socialists: -4 } }
      }
    ]
  },
  {
    year: '1950 • 18 Yaş',
    title: 'Gençlik ve Yükseköğrenim',
    story: 'On sekiz yaşına geldiğinde başkent Palas’a gittin. Palas Krallığı dışarıdan hâlâ görkemli görünüyordu ama sokaklarda huzursuzluk büyüyordu. Geleceğini hangi okulda kurdun?',
    choices: [
      {
        label: 'İktisat',
        title: 'Ekonomi, bütçe ve liman ticareti okudun',
        sub: 'Rakamların, enflasyonun ve üretimin dilini erken yaşta öğrendin.',
        effects: { sp: 2, voters: { capitalists: 3, middle: 3 }, gdpGrowth: 0.2 }
      },
      {
        label: 'Hukuk',
        title: 'Hukuk ve devlet yönetimi okudun',
        sub: 'Keyfi kararlara karşı yasa, adalet ve kurumsal düzeni savundun.',
        effects: { legitimacy: 6, voters: { liberals: 5 }, nations: { serona: 4 } }
      },
      {
        label: 'Tarih ve Diplomasi',
        title: 'Tarih, siyaset ve dış ilişkiler okudun',
        sub: 'Komşu ülkelerin hesaplarını ve masadaki satrancı genç yaşta çözdün.',
        effects: { prestige: 5, parliament: 8 }
      },
      {
        label: 'Harp Akademisi',
        title: 'Subaylık ve askeri strateji okudun',
        sub: 'Disiplin, sınır güvenliği ve ordu geleneğiyle yetiştin.',
        effects: { armyOrg: 5, voters: { patriots: 6, liberals: -3 } }
      }
    ]
  },
  {
    year: '1956 • 24 Yaş',
    title: 'Büyük Savaş Patlak Veriyor',
    story: '1956 sonbaharında korkulan oldu: kuzeyden Ostovya, batıdan Serona aynı anda saldırdı. Dört buçuk yıl boyunca şehirler karartıldı, ekmek karneye bağlandı. Bu karanlık yıllarda kendini nerede buldun?',
    choices: [
      {
        label: 'Cepheye Gittin',
        title: 'Silah altına girip kuzey sınırında savaştın',
        sub: 'Zorlu cephe yılları sana halkta saygınlık ve orduda güçlü bağlar kazandırdı.',
        effects: { armyOrg: 4, voters: { patriots: 5 }, prestige: 3 }
      },
      {
        label: 'Devlet Masasında Kaldın',
        title: 'Açlığı önlemek için gıda, yakıt ve lojistik sevkiyatını yönettin',
        sub: 'Genç yaşına rağmen kriz anlarında devleti ayakta tutan akıl oldun.',
        effects: { stability: 4, voters: { stateEmployees: 5, conservatives: 3 } }
      },
      {
        label: 'Sivil Halka Koştun',
        title: 'Bombardıman altındaki mahallelerde yardım ve dayanışma örgütledin',
        sub: 'Yoksulların, ailelerin ve işçilerin güvenini kazandın.',
        effects: { voters: { poor: 5, unionists: 4, parents: 4 }, legitimacy: 3 }
      }
    ]
  },
  {
    year: '1961 • 29 Yaş',
    title: 'Teslimiyet ve Direniş',
    story: 'Dört buçuk yıllık savaşın sonunda yaşlı Kral ağır bir teslimiyet antlaşması imzaladı. Halk sokaklara döküldü. O günlerde Kral’ın yeğeni Tuğgeneral Demirhan, 12. Kolordu ve halk direnişiyle bağımsızlık mücadelesi başlattı. Bu kavşakta hangi rolü üstlendin?',
    choices: [
      {
        label: 'Direniş Karargâhı',
        title: 'Demirhan’ın karargâhında genç bir idareci olarak görev aldın',
        sub: 'Kurucu kadronun ve savaş komutanlarının güvenini kazandın.',
        effects: { stability: 3, sp: 2, armyOrg: 3 }
      },
      {
        label: 'Halkla Ordu Arasında Köprü',
        title: 'Gönüllü halk birlikleriyle düzenli orduyu uyumlu hale getirdin',
        sub: 'Hem inançlı halkla hem subaylarla anlaşabilen nadir isim oldun.',
        effects: { legitimacy: 4, voters: { religious: 5, patriots: 4 } }
      },
      {
        label: 'Kaynak ve İkmal',
        title: 'Krallığın kalan sermayesini ve ikmali gizlice cepheye ulaştırdın',
        sub: 'Bir yıllık mücadelenin ayakta kalmasında kilit rol oynadın.',
        effects: { treasury: 75, prestige: 3, voters: { conservatives: 3 } }
      }
    ]
  },
  {
    year: '7 Mart 1962 • 30 Yaş',
    title: 'Yeni Devlet, Yeni Hayat',
    story: 'Bir yıl sonra toprakların büyük bölümü kurtarıldı ve yeni Paladya kuruldu. Eski hanedan sürgüne gitti; Demirhan ailesinin tüm servetini devlet hazinesine bağışladı. Barış geldikten kısa süre sonra eşin Selin ile evlendin; ancak hızla yükseldiğin devlet görevi tüm vaktini alıyordu. Hayatında önceliği neye verdin?',
    choices: [
      {
        label: 'Önce Ailem',
        title: 'Makam hırsını frenleyip eşine ve çocuğuna her zaman zaman ayırdın',
        sub: 'Halk seni dürüst, mütevazı ve güvenilir bir aile insanı olarak tanıdı.',
        effects: { legitimacy: 4, voters: { parents: 6, conservatives: 3 }, sp: -1 }
      },
      {
        label: 'Birlikte Yükseliş',
        title: 'Eşinle birlikte başkentin yeni siyaset ve cemiyet hayatına atıldın',
        sub: 'Modern çevrelerde etkin ve itibarın hızla büyüdü.',
        effects: { prestige: 5, voters: { liberals: 4, capitalists: 3 } }
      },
      {
        label: 'Her Şey Devlet İçin',
        title: 'Gece gündüz bakanlıkta çalıştın; evde soğuk rüzgârlar esmeye başladı',
        sub: 'Bürokraside en hızlı sen yükseldin ama aile bağların yıprandı.',
        effects: { sp: 3, stability: 2, voters: { parents: -5 } }
      }
    ]
  },
  {
    year: '1966 • 34 Yaş',
    title: 'Devlette Yükseliş ve Gizli Dosya',
    story: 'Genç yaşına rağmen devletin üst kademelerine tırmandın. O yıllarda Demirhan, yabancı ülkelerin küçümsemesine karşı halkın kökenini araştıran projeler başlattı. Raporun bir kısmı yayımlandı, bir kısmı ise devlet arşivinde mühürlendi. Seni ülke çapında tanıtan asıl uzmanlık alanın hangisi oldu?',
    choices: [
      {
        label: 'Ekonomi ve Hazine',
        title: 'Devredilen varlıklarla fabrikalar, yollar ve bütçe düzeni kurdun',
        sub: 'Ekonomik krizlerde piyasaların ve orta sınıfın güvendiği isim oldun.',
        effects: { treasury: 70, inflation: -0.6, nations: { serona: 4 } }
      },
      {
        label: 'Dışişleri ve Diplomasi',
        title: 'Komşu ülkelerle ticaret ve sınır görüşmelerini yürüttün',
        sub: 'Komşu başkentlerde tanınan, masada sözü dinlenen bir diplomatsın.',
        effects: { prestige: 5, nations: { serona: 4, cerpi: 5, sarmatya: 4, mantro: 4 } }
      },
      {
        label: 'İçişleri ve Devlet Sırları',
        title: 'Asayişi ve mühürlü arşivler dahil en mahrem devlet dosyalarını korudun',
        sub: 'Devletin tüm sırlarına vakıf, soğukkanlı ve sert bir yönetici oldun.',
        effects: { stability: 5, voters: { conservatives: 4, patriots: 3, liberals: -3 } }
      },
      {
        label: 'Çalışma ve Sosyal Haklar',
        title: 'İşçiler, çiftçiler ve emekliler için ilk sosyal güvenceleri kurdun',
        sub: 'Dar gelirlinin gözünde devletin merhametli yüzü olarak biliniyorsun.',
        effects: { voters: { unionists: 6, poor: 5, retired: 4, capitalists: -3 } }
      }
    ]
  },
  {
    year: '1969 • 37 Yaş',
    title: 'Üç Parçalı Toplum',
    story: 'Ülke büyüyordu ama halk derin bir kimlik kavgasına sürüklenmişti: kimi Demirhan’ın yurttaşlık çizgisini, kimi inanç ve kutsal görev fikrini, kimi de kadim soy ve sınır davasını savunuyordu. Meydanlar gerilirken sen nasıl bir duruş sergiledin?',
    choices: [
      {
        label: 'Ekonomiye Odaklandın',
        title: '“İnsanların karnı doyarsa kimlik kavgası diner” dedin',
        sub: 'Pragmatik ve soğukkanlı çizginle orta sınıfın ve iş dünyasının güvenini kazandın.',
        effects: { gdpGrowth: 0.2, voters: { middle: 5, capitalists: 4 } }
      },
      {
        label: 'Sert Düzen İstediğin İçin Destek Verdin',
        title: '“Devlet otoritesi sarsılırsa ülke dağılır” dedin',
        sub: 'Ordu ve güvenlik çevreleri kararlılığını alkışladı; gençler ise mesafeli kaldı.',
        effects: { stability: 5, armyOrg: 3, voters: { conservatives: 4, patriots: 4, youth: -3 } }
      },
      {
        label: 'Üç Tarafa da Kulak Verdin',
        title: 'Hiçbir kesimi dışlamadan ortak bir zemin aradın',
        sub: 'Uzlaşmacı dilinle dindarların, liberallerin ve gençlerin sempatisini kazandın.',
        effects: { legitimacy: 4, voters: { religious: 4, liberals: 4, youth: 3 } }
      }
    ]
  },
  {
    year: '1972 • 40 Yaş',
    title: 'Kurucu Liderin Seçimi',
    story: 'Kuruluşun onuncu yılında ekonomik sıkıntılar büyürken, ellili yaşlarına giren Demirhan yorgun düşmüştü. Eski savaş arkadaşları arasında rekabet kızışırken Demirhan sürpriz bir karar aldı: genç yaşına rağmen bürokraside hızla yükselmiş seni Başkan Yardımcısı ilan etti. Demirhan seni neden seçti?',
    choices: [
      {
        label: 'Sadık ve Güvenilir Olduğun İçin',
        why: 'sadik',
        title: 'Devlet geleneğine bağlılığınla düzeni koruyacağına inandı',
        sub: 'İktidar tabanı ve memurlar sana güveniyor; muhalefet ise seni eski düzenin devamı görür.',
        effects: { legitimacy: 5, voters: { stateEmployees: 5, conservatives: 4, liberals: -3 } }
      },
      {
        label: 'Yeni Bir Nefes Olduğun İçin',
        why: 'nefes',
        title: 'Bölünmüş toplumu ancak genç bir reformcu birleştirebilir dedi',
        sub: 'Değişim isteyenler umutlu; eski kadrolar ise adımlarını yakından izliyor.',
        effects: { sp: 2, voters: { liberals: 5, youth: 5, conservatives: -3 } }
      },
      {
        label: 'Krizleri Çözdüğün İçin',
        why: 'kriz',
        title: 'Yaklaşan ekonomik fırtınayı yönetecek en keskin akıl sensin dedi',
        sub: 'Piyasalar ve orta sınıf sana kredi açıyor; siyasi tabanın ise daha kırılgan.',
        effects: { tech: 1.5, prestige: 4, voters: { capitalists: 4, middle: 4 } }
      }
    ]
  },
  {
    year: 'Ocak 1974 • O Gece',
    title: 'Çalışma Odası',
    bg: 9,
    secret: true,
    story: why => ({
      sadik: 'Gece yarısını geçti; odada yalnızsınız. Geçen hafta sınamak için önüne yanlış olduğunu bildiği bir kararname koymuş, sen itirazsız uygulamışsın. “On iki yılda bana bir kez bile hayır demedin. Ben ölünce kime evet diyeceksin?”',
      nefes: 'Gece yarısını geçti; odada yalnızsınız. Aynı hafta dindarlara, milliyetçilere ve reformculara çelişen sözler verdiğini öğrenmiş. “Seni kimsenin adamı değilsin diye seçtim. Meğer herkesin adamıymışsın.”',
      kriz: 'Gece yarısını geçti; odada yalnızsınız. 1973 kışındaki yakıt krizini Serona’ya gizli bir boğaz sözü vererek çözdüğünü öğrenmiş. “Sen yangın söndürmeyi biliyorsun. Ev yapmayı bilmiyorsun.”'
    }[why] || '') + ' İlk kez ona karşı çıkıyorsun. Cümlenin ortasında eli göğsüne gidiyor ve koltuğa çöküyor.',
    choices: [
      { label: 'Hemen Aradın', night: 'cagirdi', title: 'Telefona sarılıp yardım çağırdın', sub: 'Son sözünü ise kimseye söylemedin.', effects: {} },
      { label: 'Duraksadın', night: 'duraksadi', title: 'Bir an bekledin, sonra çağırdın', sub: 'O anın kaç dakika sürdüğünü bilmiyorsun.', effects: {} },
      { label: 'Odayı Toparladın', night: 'toparladi', title: 'Önce odayı toparladın, sonra çağırdın', sub: 'Konuşulanların duyulmasını istemedin.', effects: {} }
    ]
  },
  {
    year: 'Ocak 1974 • 42 Yaş',
    bg: 8,
    title: 'Büyük Sorumluluk',
    story: 'İktidar partisinin son seçimde meclis çoğunluğunu kıl payı kaybetmesinin hemen ardından, kurucu lider Demirhan geçirdiği ani kalp kriziyle hayata veda etti. Anayasa gereği artık Cumhurbaşkanı sensin. Meclis kürsüsünden Paladya halkına ilk sözün ne olacak?',
    choices: [
      {
        label: 'İstikrar ve Kurucu Miras',
        title: '“Demirhan’ın emanetine ve devlet düzenine sahip çıkacağız!”',
        sub: 'Devlet kadroları ve iktidar tabanı rahatlar; meşruiyetin güçlenir.',
        oath: 'Demirhan’ın İzinden (İstikrar)',
        effects: { legitimacy: 6, stability: 4, voters: { conservatives: 4, stateEmployees: 4 } }
      },
      {
        label: 'Ekonomik Kurtuluş',
        title: '“Enflasyonu kırıp Paladya’yı yeniden üreten bir ülke yapacağız!”',
        sub: 'Piyasalarda ve dış dünyada güven dalgası doğar; yatırım morali yükselir.',
        oath: 'Ekonomik Kurtuluş Programı',
        effects: { treasury: 110, inflation: -0.7, voters: { capitalists: 4, middle: 4 }, nations: { serona: 6 } }
      },
      {
        label: 'Barış ve Sosyal Adalet',
        title: '“Kimlik kavgasını bitirip krizin yükünü halka yıkmayacağız!”',
        sub: 'Dar gelirli, işçi ve inançlı kesimde umut doğar; toplumsal gerilim yumuşar.',
        oath: 'Toplumsal Uzlaşı ve Sosyal Adalet',
        effects: { voters: { poor: 5, religious: 4, unionists: 5, retired: 4, capitalists: -4 } }
      },
      {
        label: 'Güçlü Ordu ve Güvenlik',
        title: '“Hiçbir komşu Paladya’yı zayıf sanmasın; sınırlarımız güvendedir!”',
        sub: 'Ordu ve milliyetçiler arkanda kenetlenir; komşu ülkeler ise teyakkuza geçer.',
        oath: 'Ulusal Güvenlik ve Güçlü Ordu',
        effects: { armyOrg: 5, voters: { patriots: 7 }, nations: { ostovya: -6, kaldor: -6 } }
      }
    ]
  }
];

export const PROLOGUE_BG_IMAGES = [
  "https://cdn.jsdelivr.net/gh/Bafu-21/Paladya1974@main/prolog_1_1932_dogum.jpg",
  "https://cdn.jsdelivr.net/gh/Bafu-21/Paladya1974@main/prolog_2_1950_genclik.jpg",
  "https://cdn.jsdelivr.net/gh/Bafu-21/Paladya1974@main/prolog_3_1956_savas.jpg",
  "https://cdn.jsdelivr.net/gh/Bafu-21/Paladya1974@main/prolog_4_1961_direnis.jpg",
  "https://cdn.jsdelivr.net/gh/Bafu-21/Paladya1974@main/prolog_5_1962_cumhuriyet.jpg",
  "https://cdn.jsdelivr.net/gh/Bafu-21/Paladya1974@main/prolog_6_1966_gizli_dosya.jpg",
  "https://cdn.jsdelivr.net/gh/Bafu-21/Paladya1974@main/prolog_7_1969_toplum.jpg",
  "https://cdn.jsdelivr.net/gh/Bafu-21/Paladya1974@main/prolog_8_1972_secim.jpg",
  "https://cdn.jsdelivr.net/gh/Bafu-21/Paladya1974@main/prolog_9_1974_sorumluluk.jpg",
  "https://cdn.jsdelivr.net/gh/Bafu-21/Paladya1974@main/prolog_o_gece.jpg"
];


/* =========================================================================
   GÖRSEL ÖN-YÜKLEME & BELLEK HAVUZU (VİDEO HARİÇ 14 GÖRSEL)
   ========================================================================= */
export const NATION_MIL_DOCTRINE = {
  ostovya: 1.18, // heavily militarized socialist bloc
  kaldor:   1.55, // military junta (large army vs small economy)
  mantro:   0.68, // naval republic
  serona:     0.56, // rich democratic federation
  sarmatya: 0.52, // oil monarchy
  cerpi:   0.72  // buffer republic
};

export const ECON_STYLE = {
  'Başkent': { fill: '#d97706', badge: '★', label: 'Başkent' },
  'Sanayi':  { fill: '#2563eb', badge: '⚙', label: 'Sanayi' },
  'Enerji':  { fill: '#ea580c', badge: '⚡', label: 'Enerji' },
  'Maden':   { fill: '#64748b', badge: '⛏', label: 'Maden' },
  'Liman':   { fill: '#0891b2', badge: '⚓', label: 'Liman' },
  'Tarım':   { fill: '#16a34a', badge: '🌾', label: 'Tarım' }
};

export const TREATY_EFFECT_CAPS = {
  treasury:    { min: -50,  max: 85 },   // Tek seferlik Hazine (M$)
  energyCost:  { min: -18,  max: 5 },    // Enerji Maliyeti (puan)
  inflation:   { min: -2.4, max: 0.8 },  // Enflasyon (puan)
  gdpGrowth:   { min: -0.4, max: 1.0 },  // GSYH Büyümesi (puan)
  industry:    { min: -2,   max: 7 },    // Sanayi Gücü
  stability:   { min: -4,   max: 6 },    // İç İstikrar
  legitimacy:  { min: -4,   max: 5 },    // Demokratik Meşruiyet
  prestige:    { min: -4,   max: 7 },    // Uluslararası İtibar
  relation:    { min: -5,   max: 20 },   // İkili İlişki
  crisisDelta: { min: -18,  max: 4 },    // İlgili Kriz Şiddeti (negatif = hafifletir)
  voterDelta:  { min: -6,   max: 6 }     // Seçmen Kesimi (en fazla 3 kesim)
};

export const TREATY_LABELS = {
  trade: 'Ticaret Anlaşması',
  energy: 'Enerji Hattı Anlaşması',
  arms: 'Silah Satışı Anlaşması',
  nap: 'Saldırmazlık Paktı',
  alliance: 'Askeri İttifak',
  access: 'Askeri Geçiş Anlaşması'
};

export const NEG_META = {
  trade:     { title: 'Ticaret Anlaşması Müzakeresi', clauses: ['Gümrük vergilerinde %15 indirim', 'Ortak deniz taşımacılığı kotası', 'Paladya sanayi ürünlerine öncelik'] },
  energy:    { title: 'Enerji Hattı Müzakeresi', clauses: ['5 yıllık sabit fiyat garantisi', 'Boğaz geçiş ücreti indirimi karşılığı indirim', 'Ortak boru hattı güvenliği'] },
  arms:      { title: 'Silah Satışı Görüşmesi', clauses: ['Zırhlı araç ve mühimmat paketi (+75 M$)', 'Bakım ve eğitim desteği', 'Üçüncü ülkelere devir yasağı'] },
  nap:       { title: 'Saldırmazlık Paktı Masası', clauses: ['Sınır birliklerinin 20 km geri çekilmesi', '5 yıllık karşılıklı saldırmazlık', 'Kriz anında acil telefon hattı'] },
  alliance:  { title: 'Askeri İttifak Zirvesi', clauses: ['Ortak savunma maddesi', 'Yıllık ortak tatbikat ve istihbarat paylaşımı', 'Silah standardizasyonu'] },
  access:    { title: 'Askeri Geçiş Görüşmesi', clauses: ['Lojistik ve hava sahası geçiş izni', 'Liman ikmal kolaylığı', 'Sınır gümrük muafiyeti'] },
  ultimatum: { title: 'Diplomatik Ültimatom', clauses: ['Sınırdaki birlikleri derhal geri çekin', 'Ticari imtiyaz ve tazminat talep ediyoruz', 'Aksi halde askeri tedbir alınacaktır'] },
  peace:     { title: 'Barış Konferansı', clauses: ['Mevcut cephe hattında ateşkes', 'Savaş tazminatı (120 M$) talep et', 'Sınır silahsızlandırma bölgesi kur'] }
};

export const SCREEN_DEPTH = { map: 0, policies: 1, parliament: 2, palace: 2, 'policy-desk': 3 };

export const TUTORIAL_GUIDE = { name: 'Suna Hanım', role: 'Özel Kalem Müdürü' };
const NAV = id => `.quick-nav-btn[data-nav-screen="${id}"]`;
const NEXT = '#btn-next-turn';
const snapshot = s => JSON.stringify([s.policies, s.parliament?.pendingBills?.length]);
export const ONBOARDING_STEPS = [
  { title: 'Hoş Geldiniz', intro: true, screen: 'policies', hl: [], say: 'Sayın Cumhurbaşkanım, başınız sağ olsun. Ben Suna, Özel Kalem Müdürünüz. Demirhan’ı toprağa vereli üç gün oldu; köşkte herkes fısıldaşıyor, herkes size bakıyor.', after: '', done: () => true },
  { title: 'İlk Sabah', intro: true, screen: 'policies', hl: [], say: 'On iki yıllık cumhuriyet artık sizin omzunuzda. Meclis’te çoğunluğunuz yok, hazine dar, sınırda Serona bekliyor. Seçime dört yıl var. İsterseniz ilk günü birlikte geçirelim.', after: '', done: () => true },
  { title: 'Susturulmuş Sabah', screen: 'policies', hl: ['#hotspot-press-house'], say: 'Demirhan öldüğü geceden beri gazeteler susturulmuş. Basın Evi’ni bulup yayını standart seviyeye alın.', after: 'Matbaalar çalışıyor. Serbest basın hoşunuza gitmeyeni de söyler.', done: s => s.city?.pressStance === 'guided' },
  { title: 'Halkın Önünde', screen: 'policies', hl: ['#hotspot-republic-square'], say: 'Halk sizi görmek istiyor. Cumhuriyet Meydanı’na inin.', after: 'Sizi gördüler. Meydan öfkeyi yatıştırır ama Siyasi Sermaye harcar.', done: s => s.city?.lastSquareVisitTurn === s.meta.turn },
  { title: 'İlk Ay', screen: 'policies', hl: [NEXT], advance: true, say: 'Ayı kapatın ve raporu okuyun.', after: 'Her ay böyle geçer: karar, ilerletme, sonuç.', done: (s, u, t) => s.meta.turn > t.startTurn },
  { title: 'Sel', screen: 'map', hl: [NAV('map')], setup: s => { s.world.provinces.pa_2.disaster = { title: 'Sel köprüleri ve tarlaları götürdü' }; }, say: 'Bir vilayeti sel vurdu. Haritayı açın, uyarıdan vilayete gidip yardım edin.', after: 'Vilayet sorunları yalnızca haritadan çözülür.', done: s => !s.world.provinces.pa_2.disaster },
  { title: 'Petrol Krizi', screen: 'policy-desk', hl: [NAV('policy-desk')], setup: s => { s.macro.inflation += 2.5; s.macro.treasury -= 25; }, say: 'Petrol fiyatı sıçradı. Defteri açıp Hazine ve enflasyona bakın.', after: 'Bunu parayla çözemeyiz. Petrol bulmamız gerek.', done: (s, u) => u.activeScreen === 'policy-desk' },
  { title: 'Sarmatya', screen: 'map', hl: [NAV('map')], say: 'Haritada Sarmatya’yı seçin ve enerji anlaşması teklif edin.', after: 'Petrol geliyor. Her çözümün bir faturası var: batılı komşular bozuldu.', done: s => s.world.nations.sarmatya.treaties.includes('energy') },
  { title: 'İlk Düzenleme', screen: 'policy-desk', hl: [NAV('policy-desk')], setup: (s, t) => { t.before = snapshot(s); s.macro.politicalCapital = Math.max(s.macro.politicalCapital, 6); }, say: 'Defterden bir politika seçin, kaydırıcıyı ayarlayıp onaylayın.', after: 'Bazı kararlar hemen işler, bazıları Meclis’ten geçmek zorundadır.', done: (s, u, t) => snapshot(s) !== t.before },
  { title: 'Çoğunluk', screen: 'parliament', hl: [NAV('parliament')], setup: s => { s.macro.politicalCapital = Math.max(s.macro.politicalCapital, 4); }, say: 'Meclis’e gidin. Bekleyen yasa varsa bir partiyle kulis yapın.', after: 'Yerinde kulis, oylamanın kaderini değiştirir.', done: (s, u) => Object.values(s.parliament.parties || {}).some(p => p.lobbyBonus > 0) || (u.activeScreen === 'parliament' && !(s.parliament.pendingBills || []).length) },
  { title: 'Köşk', screen: 'palace', hl: [NAV('palace')], say: 'Köşk’e geçin. Evde sizi bekleyen biri var.', after: 'Selin Hanım: “Bu akşam yemeğe gelecek misin?”', choices: ['Akşamı ailene ayır', 'Dosyalarla kal'], done: (s, u) => u.activeScreen === 'palace' },
  { title: 'İmzasız Zarf', screen: 'palace', hl: [], say: 'Masanızda imzasız bir zarf var. İçinde tek satır: “O gece yalnız değildiniz.”', after: '', done: () => true }
];

