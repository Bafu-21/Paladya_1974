/**
 * PALADYA 1974 — Politika Ağacı, Sektörler, Faktörler ve Kriz Verileri
 * Kaynak: Tek-dosya HTML'den birebir taşındı.
 */

// Döngüsel ES modül bağımlılığını (TDZ) önlemek için saf yerel yardımcılar
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const fmtNum = (n) => Math.round(n).toLocaleString('tr-TR');
const fmtDec = (n, d = 1) => Number(n).toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
function getPolicyNormRatio(pDef, val) {
  if (!pDef) return 0;
  if (pDef.type === 'tier') return clamp(val / Math.max(1, (pDef.tiers.length - 1)), 0, 1);
  return clamp((val - pDef.min) / Math.max(0.001, (pDef.max - pDef.min)), 0, 1);
}

export const SECTORS = [
  { id: 'tax',       name: 'Vergiler',        short: 'Vergi',    icon: '%',  color: '#0284c7' },
  { id: 'economy',   name: 'Ekonomi',         short: 'Ekonomi',  icon: '🏭', color: '#0d9488' },
  { id: 'public',    name: 'Kamu Hizmetleri', short: 'Kamu',     icon: '🏛', color: '#2563eb' },
  { id: 'law',       name: 'Hukuk & Asayiş',  short: 'Hukuk',    icon: '⚖',  color: '#dc2626' },
  { id: 'welfare',   name: 'Sosyal Yardım',   short: 'Sosyal',   icon: '🤝', color: '#d97706' },
  { id: 'transport', name: 'Ulaşım',          short: 'Ulaşım',   icon: '🚆', color: '#7c3aed' },
  { id: 'foreign',   name: 'Dış Politika',    short: 'Dış Pol.', icon: '🌍', color: '#059669' }
];

// Helper builders for concise, rich, bug-free 117-policy catalog
export const mkTax = (id, name, short, icon, spCost, delay, min, max, rev, defVal, active, effects, opts = {}) => ({
  id, cat: 'tax', name, short, icon, type: 'tax', track: opts.track || 'parliament',
  spCost, delay, min, max, step: 0.1, revPerUnit: rev, defaultVal: defVal, startActive: active,
  unlockYear: opts.unlockYear || 1974, unlockTech: opts.unlockTech || 0, conflictsWith: opts.conflictsWith || [],
  effects, partyBias: opts.partyBias || { krp: -0.1, abp: -0.1, mbc: -0.1, lib: -0.45, hsb: 0.3 }
});
export const mkSpend = (id, cat, name, short, icon, spCost, delay, min, max, defVal, active, effects, opts = {}) => ({
  id, cat, name, short, icon, type: 'spend', track: opts.track || 'decree',
  spCost, delay, min, max, step: 0.1, defaultVal: defVal, startActive: active,
  unlockYear: opts.unlockYear || 1974, unlockTech: opts.unlockTech || 0, conflictsWith: opts.conflictsWith || [],
  effects, partyBias: opts.partyBias || { krp: 0.2, abp: 0.15, mbc: 0.1, lib: -0.35, hsb: 0.45 }
});
export const mkTier = (id, cat, name, short, icon, spCost, delay, tiers, tierCost, defVal, active, effects, opts = {}) => ({
  id, cat, name, short, icon, type: 'tier', track: opts.track || 'parliament',
  spCost, delay, tiers, tierCost, defaultVal: defVal, startActive: active,
  unlockYear: opts.unlockYear || 1974, unlockTech: opts.unlockTech || 0, conflictsWith: opts.conflictsWith || [],
  effects, partyBias: opts.partyBias || { krp: 0.1, abp: 0.1, mbc: 0.1, lib: 0.0, hsb: 0.05 }
});

export const POLICY_DEFS = [
  // ==================== 1. VERGİLER (27) ====================
  mkTax('income_tax', 'Gelir Vergisi', 'Gelir V.', '%', 4, 2, 5, 55, 2.7, 25, true,
    { inflation: -0.07, gdpGrowth: -0.025, middle: -0.5, wealthy: -0.55, capitalists: -0.4, socialists: 0.35 },
    { conflictsWith: ['flat_income_tax'], partyBias: { krp: -0.1, abp: -0.1, mbc: -0.15, lib: -0.75, hsb: 0.5 } }),
  mkTax('flat_income_tax', 'Sabit Oranlı Gelir Vergisi', 'Sabit Gelir V.', '═', 5, 2, 5, 45, 2.5, 18, false,
    { gdpGrowth: 0.03, poverty: 0.35, capitalists: 0.65, wealthy: 0.6, poor: -0.6, socialists: -0.75 },
    { conflictsWith: ['income_tax'], partyBias: { krp: 0.25, abp: 0.05, mbc: 0.1, lib: 0.85, hsb: -0.85 } }),
  mkTax('corp_tax', 'Kurumlar Vergisi', 'Kurumlar V.', '🏢', 5, 3, 5, 50, 2.9, 24, true,
    { gdpGrowth: -0.04, industry: -0.45, unemployment: 0.06, capitalists: -0.75, wealthy: -0.45, socialists: 0.55 },
    { partyBias: { krp: -0.25, abp: 0.15, mbc: 0.05, lib: -0.9, hsb: 0.8 } }),
  mkTax('sales_tax', 'Satış Vergisi (KDV)', 'KDV', '🛒', 4, 1, 0, 25, 3.4, 10, true,
    { inflation: 0.14, poverty: 0.4, poor: -0.65, middle: -0.4, retired: -0.45 },
    { partyBias: { krp: 0.05, abp: -0.35, mbc: -0.2, lib: 0.1, hsb: -0.75 } }),
  mkTax('petrol_tax', 'Akaryakıt Vergisi', 'Akaryakıt V.', '⛽', 3, 1, 0, 40, 1.5, 15, true,
    { energyCost: 0.5, inflation: 0.08, environment: 0.35, traffic: -0.35, motorists: -0.75, farmers: -0.45, environmentalists: 0.45 }),
  mkTax('alcohol_tax', 'Alkol Vergisi', 'Alkol V.', '🍷', 2, 1, 0, 50, 0.8, 15, true,
    { healthLvl: 0.2, crime: -0.15, drinkersSmokers: -0.75, religious: 0.35, conservatives: 0.2 }),
  mkTax('tobacco_tax', 'Tütün Vergisi', 'Tütün V.', '🚬', 2, 1, 0, 50, 0.9, 18, true,
    { healthLvl: 0.3, drinkersSmokers: -0.8, poor: -0.2 }),
  mkTax('airline_tax', 'Havayolu Vergisi', 'Havayolu V.', '✈', 3, 1, 0, 40, 0.6, 10, false,
    { environment: 0.3, gdpGrowth: -0.01, wealthy: -0.35, capitalists: -0.25, environmentalists: 0.45 }),
  mkTax('capital_gains_tax', 'Sermaye Kazancı Vergisi', 'Sermaye K.', '📈', 4, 2, 0, 45, 1.4, 15, false,
    { gdpGrowth: -0.025, capitalists: -0.75, wealthy: -0.7, socialists: 0.55 }),
  mkTax('car_tax', 'Motorlu Taşıtlar Vergisi', 'MTV', '🚗', 3, 1, 0, 40, 1.1, 12, false,
    { traffic: -0.35, environment: 0.25, motorists: -0.7, middle: -0.25, environmentalists: 0.35 }),
  mkTax('carbon_tax', 'Karbon Vergisi', 'Karbon V.', '🌫', 4, 2, 0, 45, 1.3, 14, false,
    { environment: 0.75, energyCost: 0.4, industry: -0.35, environmentalists: 0.8, capitalists: -0.55, motorists: -0.3 },
    { unlockYear: 1988, unlockTech: 65 }),
  mkSpend('enterprise_invest', 'tax', 'Girişim Yatırım Teşviki', 'Girişim T.', '💼', 3, 3, 0, 50, 15, false,
    { gdpGrowth: 0.035, industry: 0.35, unemployment: -0.04, capitalists: 0.55, selfEmployed: 0.65 }),
  mkTax('graduate_tax', 'Mezuniyet Vergisi', 'Mezuniyet V.', '🎓', 4, 2, 0, 25, 0.7, 6, false,
    { eduLvl: -0.25, youth: -0.75, middle: -0.35, liberals: -0.25 }),
  mkSpend('health_food_sub', 'tax', 'Sağlıklı Gıda Teşvikleri', 'Sağ. Gıda', '🥗', 2, 2, 0, 40, 12, false,
    { healthLvl: 0.35, poverty: -0.15, farmers: 0.35, parents: 0.35, poor: 0.25 }),
  mkSpend('health_tax_credits', 'tax', 'Sağlık Vergisi İndirimleri', 'Sağlık İnd.', '🩺', 3, 2, 0, 45, 14, false,
    { healthLvl: 0.25, capitalists: 0.45, middle: 0.35, wealthy: 0.3, socialists: -0.3 }),
  mkTax('inheritance_tax', 'Veraset ve İntikal Vergisi', 'Veraset V.', '🏛', 4, 2, 0, 55, 1.1, 18, false,
    { poverty: -0.2, wealthy: -0.8, conservatives: -0.45, capitalists: -0.5, socialists: 0.65 }),
  mkTax('internet_tax', 'İnternet Vergisi', 'İnternet V.', '🌐', 3, 1, 0, 30, 0.9, 8, false,
    { tech: -0.35, youth: -0.65, liberals: -0.45, selfEmployed: -0.35 },
    { unlockYear: 1994, unlockTech: 74 }),
  mkTax('junk_food_tax', 'Abur Cubur Vergisi', 'Abur Cubur', '🍔', 3, 1, 0, 35, 0.7, 10, false,
    { healthLvl: 0.35, poor: -0.3, parents: 0.2, liberals: -0.25 }),
  mkTax('luxury_goods_tax', 'Lüks Tüketim Vergisi', 'Lüks V.', '💎', 3, 1, 0, 50, 1.2, 20, false,
    { wealthy: -0.75, capitalists: -0.4, socialists: 0.45, poor: 0.2 }),
  mkTax('mansion_tax', 'Malikâne / Lüks Konut Vergisi', 'Malikâne V.', '🏰', 4, 2, 0, 50, 1.0, 15, false,
    { wealthy: -0.85, conservatives: -0.3, socialists: 0.6, poor: 0.25 }),
  mkSpend('married_tax_allow', 'tax', 'Evlilik Vergi Muafiyeti', 'Evlilik M.', '💍', 3, 2, 0, 40, 12, false,
    { conservatives: 0.5, religious: 0.45, parents: 0.4, middle: 0.25 }),
  mkSpend('micro_gen_grants', 'tax', 'Mikro Enerji Üretim Hibeleri', 'Mikro En.', '☀', 3, 3, 0, 45, 14, false,
    { energyCost: -0.35, environment: 0.5, tech: 0.25, environmentalists: 0.65, middle: 0.25 },
    { unlockYear: 1985, unlockTech: 60 }),
  mkSpend('mortgage_relief', 'tax', 'Konut Kredisi Vergi İndirimi', 'Konut İnd.', '🏠', 3, 2, 0, 50, 16, false,
    { poverty: -0.2, middle: 0.55, parents: 0.4, conservatives: 0.25 }),
  mkTax('plastic_bag_tax', 'Plastik Poşet Vergisi', 'Poşet V.', '🛍', 2, 1, 0, 20, 0.3, 5, false,
    { environment: 0.35, environmentalists: 0.55, poor: -0.15 },
    { unlockYear: 1990, unlockTech: 64 }),
  mkTax('property_tax', 'Emlak Vergisi', 'Emlak V.', '🏘', 4, 2, 0, 40, 1.6, 12, false,
    { inflation: -0.05, wealthy: -0.55, middle: -0.35, conservatives: -0.35, socialists: 0.35 }),
  mkTax('rec_drugs_tax', 'Keyif Verici Madde Vergisi', 'Madde V.', '🌿', 3, 1, 0, 45, 0.8, 15, false,
    { crime: -0.25, liberals: 0.35, youth: 0.25, conservatives: -0.5, religious: -0.6 }),
  mkSpend('school_tax_credits', 'tax', 'Eğitim Vergisi İndirimleri', 'Eğitim İnd.', '📚', 3, 2, 0, 45, 14, false,
    { eduLvl: 0.3, parents: 0.45, middle: 0.35, wealthy: 0.3, socialists: -0.25 }),

  // ==================== 2. EKONOMİ (18) ====================
  mkSpend('agri_subsidy', 'economy', 'Tarım Teşvikleri', 'Tarım', '🌾', 2, 2, 0, 80, 28, true,
    { inflation: -0.04, poverty: -0.2, farmers: 0.8, capitalists: -0.25 }),
  mkTier('ban_sunday_shop', 'economy', 'Pazar Günü Alışveriş Yasağı', 'Pazar Yas.', '🏪', 3, 1,
    ['Serbest', 'Kısmi Kısıtlama', 'Tam Pazar Yasağı'], [0, 0, -4], 0, true,
    { gdpGrowth: -0.015, religious: 0.6, conservatives: 0.4, unionists: 0.35, capitalists: -0.5, liberals: -0.4 }),
  mkSpend('clean_energy', 'economy', 'Temiz Enerji Teşvikleri', 'Temiz En.', '🌬', 3, 4, 0, 85, 25, false,
    { energyCost: -0.4, environment: 0.7, tech: 0.3, environmentalists: 0.8, industry: 0.15 },
    { unlockYear: 1978, unlockTech: 52 }),
  mkTier('consumer_rights', 'economy', 'Tüketici Hakları', 'Tüketici', '🛡', 3, 2,
    ['Zayıf', 'Standart', 'Güçlü Koruma', 'Katı Denetim'], [0, -3, -7, -12], 1, true,
    { gdpGrowth: -0.01, middle: 0.45, poor: 0.4, capitalists: -0.45, selfEmployed: -0.3 }),
  mkSpend('foreign_investor_breaks', 'economy', 'Yabancı Yatırımcı Muafiyeti', 'Yab. Yatırım', '🌐', 4, 3, 0, 60, 18, false,
    { gdpGrowth: 0.045, industry: 0.5, unemployment: -0.06, capitalists: 0.65, patriots: -0.45, socialists: -0.4 }),
  mkTier('labor_laws', 'economy', 'İş Kanunları', 'İş Kanunu', '✊', 5, 2,
    ['İşveren Odaklı', 'Esnek Piyasa', 'Dengeli', 'Güçlü Sendika', 'Tam İşçi Koruması'], [0, 0, -4, -9, -15], 2, true,
    { stability: 0.2, unemployment: 0.04, gdpGrowth: -0.015, unionists: 0.85, poor: 0.4, capitalists: -0.75, selfEmployed: -0.45 }),
  mkTier('maternity_leave', 'economy', 'Doğum İzni', 'Doğum İzni', '👶', 3, 2,
    ['Yok', '8 Hafta', '16 Hafta', '6 Ay Ücretli', '1 Yıl Ücretli'], [0, -3, -7, -13, -22], 1, true,
    { parents: 0.75, unionists: 0.45, socialists: 0.35, capitalists: -0.45 }),
  mkSpend('oil_drilling_sub', 'economy', 'Petrol Sondaj Teşvikleri', 'Petrol Sond.', '🛢', 3, 3, 0, 75, 22, false,
    { energyCost: -0.55, industry: 0.4, environment: -0.7, environmentalists: -0.85, capitalists: 0.45, motorists: 0.35 }),
  mkSpend('organic_farming', 'economy', 'Organik Tarım Teşviki', 'Organik T.', '🌱', 2, 3, 0, 50, 15, false,
    { environment: 0.45, healthLvl: 0.25, farmers: 0.55, environmentalists: 0.6 }),
  mkTier('pollution_controls', 'economy', 'Kirlilik Denetimleri', 'Kirlilik D.', '♻', 3, 2,
    ['Denetimsiz', 'Hafif', 'Standart', 'Sıkı Kota', 'Sıfır Emisyon'], [0, -2, -5, -10, -18], 1, true,
    { environment: 0.75, healthLvl: 0.3, industry: -0.35, environmentalists: 0.8, capitalists: -0.55 }),
  mkSpend('recycling', 'economy', 'Geri Dönüşüm', 'Geri Dön.', '🔄', 2, 2, 0, 45, 14, false,
    { environment: 0.55, environmentalists: 0.65, stateEmployees: 0.2 },
    { unlockYear: 1979, unlockTech: 50 }),
  mkSpend('robotics_grants', 'economy', 'Robotik Araştırma Hibeleri', 'Robotik', '🤖', 4, 4, 0, 80, 25, false,
    { tech: 0.75, industry: 0.55, unemployment: 0.08, capitalists: 0.5, unionists: -0.45, youth: 0.3 },
    { unlockYear: 1986, unlockTech: 65 }),
  mkSpend('rural_dev_grants', 'economy', 'Kırsal Kalkınma Hibeleri', 'Kırsal Kalk.', '🚜', 3, 3, 0, 65, 20, false,
    { poverty: -0.3, unemployment: -0.04, farmers: 0.75, conservatives: 0.25 }),
  mkSpend('small_biz_grants', 'economy', 'Küçük İşletme Hibeleri', 'Küçük İşl.', '🏬', 3, 2, 0, 65, 20, true,
    { gdpGrowth: 0.03, unemployment: -0.05, selfEmployed: 0.8, middle: 0.3, capitalists: 0.3 }),
  mkSpend('space_program', 'economy', 'Uzay Programı', 'Uzay Prog.', '🚀', 5, 5, 0, 110, 35, false,
    { tech: 0.8, prestige: 0.7, patriots: 0.55, youth: 0.45, poor: -0.3 }),
  mkTier('tax_shelters', 'economy', 'Vergi Sığınakları / Muafiyet', 'Vergi Sığ.', '🏦', 4, 2,
    ['Yasak', 'Sıkı Denetim', 'Sınırlı Muafiyet', 'Serbest Bölge'], [12, 4, -8, -20], 1, true,
    { gdpGrowth: 0.03, capitalists: 0.7, wealthy: 0.75, socialists: -0.7, poor: -0.4 }),
  mkSpend('tech_grants', 'economy', 'Teknoloji Hibeleri', 'Teknoloji H.', '💻', 3, 3, 0, 80, 26, false,
    { tech: 0.75, industry: 0.4, gdpGrowth: 0.03, youth: 0.4, capitalists: 0.35 }),
  mkTier('work_safety', 'economy', 'İş Güvenliği Yasası', 'İş Güv.', '⛑', 3, 2,
    ['Gevşek', 'Temel', 'Standart', 'Sıkı Denetim'], [0, -2, -6, -12], 2, true,
    { healthLvl: 0.25, industry: -0.15, unionists: 0.65, poor: 0.3, capitalists: -0.4 }),

  // ==================== 3. KAMU HİZMETLERİ (20) ====================
  mkSpend('state_health', 'public', 'Devlet Sağlık Hizmeti', 'Sağlık', '✚', 4, 3, 10, 120, 48, true,
    { healthLvl: 0.8, poverty: -0.25, retired: 0.65, poor: 0.55, socialists: 0.55, stateEmployees: 0.4, capitalists: -0.25 },
    { track: 'parliament' }),
  mkSpend('state_schools', 'public', 'Devlet Okulları', 'Okullar', '🏫', 4, 4, 10, 110, 45, true,
    { eduLvl: 0.8, tech: 0.35, gdpGrowth: 0.025, parents: 0.65, youth: 0.5, socialists: 0.45, stateEmployees: 0.4 },
    { track: 'parliament' }),
  mkSpend('science_funding', 'public', 'Bilim Fonları', 'Bilim', '🔬', 3, 4, 0, 85, 22, true,
    { tech: 0.75, eduLvl: 0.35, prestige: 0.35, youth: 0.35, liberals: 0.25 }),
  mkSpend('public_libraries', 'public', 'Halk Kütüphaneleri', 'Kütüphane', '📖', 2, 2, 0, 40, 10, true,
    { eduLvl: 0.35, youth: 0.3, retired: 0.25, middle: 0.2 }),
  mkTier('abortion_law', 'public', 'Kürtaj Yasası', 'Kürtaj', '⚖', 5, 1,
    ['Tam Yasak', 'Tıbbi Zorunluluk', 'İlk 12 Hafta', 'Serbest'], [0, 0, -2, -4], 1, true,
    { healthLvl: 0.15, liberals: 0.75, youth: 0.4, religious: -0.85, conservatives: -0.65 }),
  mkSpend('adult_edu_sub', 'public', 'Yetişkin Eğitimi Teşvikleri', 'Yetişkin E.', '🧑‍🏫', 3, 3, 0, 50, 15, false,
    { eduLvl: 0.4, unemployment: -0.05, poor: 0.35, middle: 0.25 }),
  mkSpend('arts_subsidies', 'public', 'Sanat Teşvikleri', 'Sanat', '🎭', 2, 2, 0, 45, 12, false,
    { prestige: 0.35, liberals: 0.45, youth: 0.3, conservatives: -0.15 }),
  mkTier('creationism_evo', 'public', 'Yaratılışçılık / Evrim Dengesi', 'Müfredat', '🧬', 4, 2,
    ['Sadece Yaratılışçılık', 'Dengeli Öğretim', 'Sadece Evrim'], [0, 0, 0], 1, true,
    { eduLvl: 0.35, tech: 0.25, liberals: 0.55, religious: -0.8, conservatives: -0.4 }),
  mkSpend('faith_schools', 'public', 'İnanç Okulları Teşvikleri', 'İnanç Okul.', '🕌', 3, 3, 0, 55, 16, false,
    { religious: 0.75, conservatives: 0.4, parents: 0.2, liberals: -0.5, socialists: -0.35 }),
  mkSpend('food_standards', 'public', 'Gıda Standartları Kurumu', 'Gıda Kur.', '🍎', 2, 2, 0, 40, 12, false,
    { healthLvl: 0.4, parents: 0.35, middle: 0.25, farmers: -0.2, capitalists: -0.2 }),
  mkSpend('free_eye_tests', 'public', 'Ücretsiz Göz Muayenesi', 'Göz Muay.', '👁', 2, 1, 0, 30, 9, false,
    { healthLvl: 0.25, retired: 0.5, poor: 0.3 }),
  mkSpend('free_school_meals', 'public', 'Ücretsiz Okul Yemeği', 'Okul Yem.', '🍲', 3, 1, 0, 50, 18, false,
    { healthLvl: 0.3, poverty: -0.25, parents: 0.65, poor: 0.55, socialists: 0.35 }),
  mkSpend('health_vouchers', 'public', 'Sağlık Hizmeti Kuponları', 'Sağ. Kupon', '🎟', 3, 2, 0, 60, 20, false,
    { healthLvl: 0.35, capitalists: 0.6, middle: 0.35, socialists: -0.55, stateEmployees: -0.35 }),
  mkTier('organ_donation', 'public', 'Organ Bağışı Yasası', 'Organ Bağ.', '❤', 3, 2,
    ['İsteğe Bağlı', 'Teşvikli Kayıt', 'Varsayılan Bağışçı'], [0, -2, -4], 0, true,
    { healthLvl: 0.4, liberals: 0.2, religious: -0.35, conservatives: -0.25 }),
  mkTier('school_prayers', 'public', 'Okullarda Dua', 'Okul Dua', '🙏', 3, 1,
    ['Yasak', 'İsteğe Bağlı', 'Zorunlu'], [0, 0, 0], 1, true,
    { religious: 0.75, conservatives: 0.45, liberals: -0.65, minorities: -0.35 }),
  mkSpend('school_vouchers', 'public', 'Eğitim Kuponları', 'Eğt. Kupon', '🎫', 3, 2, 0, 60, 20, false,
    { eduLvl: 0.35, capitalists: 0.6, parents: 0.35, socialists: -0.55, stateEmployees: -0.4 }),
  mkTier('stem_cell', 'public', 'Kök Hücre Araştırmaları', 'Kök Hücre', '🧫', 4, 3,
    ['Yasak', 'Sıkı Denetimli', 'Devlet Destekli'], [0, -6, -16], 1, false,
    { healthLvl: 0.5, tech: 0.5, liberals: 0.45, religious: -0.8, conservatives: -0.4 },
    { unlockYear: 1993, unlockTech: 72 }),
  mkSpend('tech_colleges', 'public', 'Teknoloji Yüksekokulları', 'Tek. Okul', '⚙', 3, 4, 0, 70, 22, false,
    { tech: 0.6, eduLvl: 0.45, industry: 0.35, youth: 0.5, capitalists: 0.3 }),
  mkSpend('uni_grants', 'public', 'Üniversite Hibeleri', 'Üni. Hibe', '🎓', 4, 3, 0, 75, 24, false,
    { eduLvl: 0.65, tech: 0.35, youth: 0.8, parents: 0.35, socialists: 0.35 }),
  mkSpend('youth_clubs', 'public', 'Gençlik Kulübü Teşvikleri', 'Gençlik K.', '⚽', 2, 2, 0, 40, 12, false,
    { crime: -0.3, youth: 0.65, parents: 0.35 }),

  // ==================== 4. HUKUK & ASAYİŞ (27) ====================
  mkSpend('police_force', 'law', 'Polis Teşkilatı Bütçesi', 'Polis', '👮', 3, 1, 10, 95, 38, true,
    { crime: -0.7, stability: 0.35, conservatives: 0.45, patriots: 0.3, liberals: -0.35, stateEmployees: 0.35 }),
  mkSpend('prisons', 'law', 'Cezaevleri', 'Cezaevleri', '⛓', 3, 2, 5, 70, 22, true,
    { crime: -0.45, conservatives: 0.4, liberals: -0.3, stateEmployees: 0.2 }),
  mkTier('handgun_laws', 'law', 'Bireysel Silahlanma Yasaları', 'Silahlanma', '🔫', 4, 1,
    ['Serbest', 'Ruhsatlı', 'Sıkı Denetim', 'Tam Yasak'], [0, -2, -4, -6], 2, true,
    { crime: -0.4, conservatives: -0.45, patriots: -0.35, liberals: 0.25, parents: 0.4 }),
  mkTier('alcohol_law', 'law', 'Alkol Yasası', 'Alkol Yas.', '🍺', 3, 1,
    ['Tam Serbest', '18+ Yaş', 'Gece Satış Yasağı', 'Sıkı Kısıtlama'], [0, 0, -2, -4], 1, true,
    { crime: -0.25, healthLvl: 0.25, drinkersSmokers: -0.75, religious: 0.5, conservatives: 0.3, liberals: -0.35 }),
  mkSpend('intel_services', 'law', 'İstihbarat Servisleri', 'İstihbarat', '🕵', 4, 2, 5, 75, 22, true,
    { stability: 0.4, crime: -0.25, legitimacy: -0.2, patriots: 0.45, conservatives: 0.35, liberals: -0.6 }),
  mkTier('armed_police', 'law', 'Silahlı Polis', 'Silahlı P.', '🛡', 4, 1,
    ['Silahsız', 'Özel Birimler', 'Yaygın Taşıma', 'Ağır Silahlı'], [0, -4, -10, -18], 1, true,
    { crime: -0.45, stability: 0.25, conservatives: 0.45, liberals: -0.7, youth: -0.35 }),
  mkSpend('cctv_cameras', 'law', 'Güvenlik Kameraları', 'Kameralar', '📹', 3, 2, 0, 55, 16, false,
    { crime: -0.5, conservatives: 0.35, liberals: -0.65, youth: -0.25 },
    { unlockYear: 1982, unlockTech: 56 }),
  mkSpend('community_policing', 'law', 'Toplum Destekli Polislik', 'Mahalle P.', '🤝', 3, 2, 0, 50, 16, false,
    { crime: -0.45, stability: 0.2, minorities: 0.45, liberals: 0.35, parents: 0.3 }),
  mkTier('curfews', 'law', 'Sokağa Çıkma Yasakları', 'Sokağa Çık.', '🌙', 4, 1,
    ['Yok', '18 Yaş Altı Gece', 'Bölgesel Yasak', 'Genel Gece Yasağı'], [0, -3, -8, -14], 0, true,
    { crime: -0.5, stability: 0.2, legitimacy: -0.45, youth: -0.85, liberals: -0.8, conservatives: 0.25 }),
  mkTier('death_penalty', 'law', 'İdam Cezası', 'İdam', '⚖', 5, 1,
    ['Yasak', 'Savaş / İhanet', 'Ağır Suçlar', 'Yaygın İdam'], [0, 0, 0, 0], 0, true,
    { crime: -0.2, prestige: -0.45, legitimacy: -0.3, conservatives: 0.65, patriots: 0.35, liberals: -0.9 }),
  mkTier('detention_no_trial', 'law', 'Yargısız Gözaltı', 'Gözaltı', '🔒', 5, 1,
    ['Yasak', '48 Saat', '14 Gün', 'Süresiz OHAL'], [0, -2, -5, -10], 0, true,
    { stability: 0.3, crime: -0.3, legitimacy: -0.65, liberals: -0.9, minorities: -0.55, conservatives: 0.25 }),
  mkTier('gambling_law', 'law', 'Kumar Yasası', 'Kumar', '🎲', 3, 1,
    ['Tam Yasak', 'Devlet Piyangosu', 'Ruhsatlı Casino', 'Serbest'], [0, 8, 16, 22], 1, true,
    { crime: 0.2, poverty: 0.15, liberals: 0.35, capitalists: 0.3, religious: -0.7, conservatives: -0.45 }),
  mkTier('gated_communities', 'law', 'Güvenlikli Siteler', 'Siteler', '🏘', 2, 1,
    ['Yasak', 'Kısıtlı', 'Serbest'], [0, 0, 0], 2, true,
    { crime: -0.15, wealthy: 0.55, capitalists: 0.35, socialists: -0.45, poor: -0.3 }),
  mkTier('id_cards', 'law', 'Kimlik Kartı Zorunluluğu', 'Kimlik K.', '🪪', 3, 2,
    ['İsteğe Bağlı', 'Resmi İşlemlerde', 'Zorunlu Taşıma', 'Biyometrik Zorunlu'], [0, -3, -8, -14], 1, true,
    { crime: -0.35, conservatives: 0.35, patriots: 0.3, liberals: -0.7 }),
  mkTier('internet_censorship', 'law', 'İnternet Sansürü', 'İnt. Sansür', '🚫', 4, 1,
    ['Özgür', 'Zararlı Filtre', 'Sıkı Denetim', 'Devlet Güvenlik Duvarı'], [0, -4, -10, -18], 0, false,
    { stability: 0.2, legitimacy: -0.5, tech: -0.3, liberals: -0.9, youth: -0.8, conservatives: 0.25 },
    { unlockYear: 1995, unlockTech: 75 }),
  mkTier('jury_trial', 'law', 'Jürili Yargılama', 'Jüri', '👨‍⚖️', 4, 2,
    ['Sadece Hakimler', 'Ağır Ceza Jürisi', 'Geniş Jürili Sistem'], [0, -6, -12], 0, true,
    { legitimacy: 0.4, liberals: 0.6, minorities: 0.35, conservatives: -0.15 }),
  mkSpend('legal_aid', 'law', 'Adli Yardım', 'Adli Yardım', '📜', 3, 2, 0, 45, 14, false,
    { legitimacy: 0.35, poor: 0.55, minorities: 0.45, liberals: 0.4 }),
  mkTier('legalize_prostitution', 'law', 'Fuhşun Yasallaştırılması', 'Fuhuş Yas.', '⚖', 4, 1,
    ['Yasak', 'Toleranslı', 'Vergili & Denetimli'], [0, 0, 8], 0, true,
    { crime: -0.25, healthLvl: 0.2, liberals: 0.5, religious: -0.85, conservatives: -0.65 }),
  mkTier('narcotics_law', 'law', 'Uyuşturucu Yasaları', 'Uyuşturucu', '💊', 4, 1,
    ['Ağır Hapis', 'Sıkı Yasak', 'Tıbbi Kullanım', 'Hafif Maddeler Serbest'], [-10, -6, -3, 6], 1, true,
    { crime: -0.35, healthLvl: -0.1, liberals: 0.6, youth: 0.45, conservatives: -0.65, religious: -0.6 }),
  mkSpend('police_drones', 'law', 'Polis İHA\'ları / Dronları', 'Polis İHA', '🛸', 4, 2, 0, 60, 18, false,
    { crime: -0.55, tech: 0.2, liberals: -0.75, youth: -0.4, conservatives: 0.35 },
    { unlockYear: 1998, unlockTech: 80 }),
  mkSpend('prisoner_tagging', 'law', 'Elektronik Kelepçe Takibi', 'Kelepçe', '📡', 3, 2, 0, 40, 12, false,
    { crime: -0.35, liberals: -0.2, conservatives: 0.3 },
    { unlockYear: 1987, unlockTech: 62 }),
  mkTier('private_prisons', 'law', 'Özel Cezaevleri', 'Özel Cez.', '🏢', 4, 2,
    ['Yasak (Tam Kamu)', 'Karma Model', 'Özel İşletme'], [0, 8, 16], 0, true,
    { capitalists: 0.55, socialists: -0.65, stateEmployees: -0.45, liberals: -0.35 }),
  mkTier('racial_profiling', 'law', 'Irksal Profilleme', 'Profilleme', '👁', 4, 1,
    ['Yasak', 'Sınırda İzinli', 'Yaygın Uygulama'], [0, -2, -5], 0, true,
    { crime: -0.15, legitimacy: -0.45, minorities: -0.95, liberals: -0.75, patriots: 0.25 }),
  mkTier('race_disc_act', 'law', 'Irk Ayrımcılığıyla Mücadele', 'Eşitlik Y.', '🤝', 3, 2,
    ['Yok', 'Temel Koruma', 'Güçlü Eşitlik Yasası'], [0, -3, -7], 1, true,
    { legitimacy: 0.4, stability: 0.25, minorities: 0.85, liberals: 0.55, conservatives: -0.2 }),
  mkSpend('speed_cameras', 'law', 'Hız Kameraları', 'Hız Kam.', '📸', 2, 1, 0, 35, 10, false,
    { healthLvl: 0.2, crime: -0.2, motorists: -0.75, parents: 0.3 },
    { unlockYear: 1984, unlockTech: 55 }),
  mkTier('tasers', 'law', 'Şok Tabancaları', 'Şok Tab.', '⚡', 2, 1,
    ['Yok', 'Özel Ekipler', 'Tüm Polislerde'], [0, -3, -8], 0, false,
    { crime: -0.25, conservatives: 0.3, liberals: -0.45, youth: -0.25 },
    { unlockYear: 1989, unlockTech: 60 }),
  mkTier('wire_tapping', 'law', 'Telefon Dinleme', 'Dinleme', '📞', 4, 1,
    ['Yasak', 'Mahkeme İzniyle', 'İstihbarat Yetkisi', 'Sınırsız Dinleme'], [0, -3, -8, -14], 1, true,
    { crime: -0.4, stability: 0.2, legitimacy: -0.45, liberals: -0.85, conservatives: 0.2 }),

  // ==================== 5. SOSYAL YARDIM (10) ====================
  mkSpend('state_pensions', 'welfare', 'Devlet Emekli Maaşları', 'Emekli M.', '👴', 4, 2, 10, 110, 42, true,
    { poverty: -0.4, retired: 0.9, socialists: 0.45, poor: 0.35, capitalists: -0.25 },
    { track: 'parliament' }),
  mkSpend('unemployed_benefit', 'welfare', 'İşsizlik Maaşı', 'İşsizlik M.', '📋', 4, 2, 0, 80, 24, true,
    { poverty: -0.55, crime: -0.35, unemployment: 0.04, poor: 0.75, unionists: 0.5, socialists: 0.5, capitalists: -0.45 },
    { track: 'parliament' }),
  mkSpend('child_benefit', 'welfare', 'Çocuk Yardımı', 'Çocuk Y.', '🧸', 3, 2, 0, 70, 20, true,
    { poverty: -0.35, parents: 0.8, poor: 0.45, religious: 0.25 }),
  mkSpend('childcare_prov', 'welfare', 'Çocuk Bakım Hizmetleri', 'Kreşler', '🍼', 3, 3, 0, 65, 20, false,
    { unemployment: -0.05, parents: 0.8, middle: 0.4, unionists: 0.3 }),
  mkSpend('disability_benefit', 'welfare', 'Engelli Maaşı', 'Engelli M.', '♿', 3, 2, 0, 60, 18, false,
    { poverty: -0.35, poor: 0.5, socialists: 0.45, middle: 0.2 }),
  mkSpend('food_stamps', 'welfare', 'Gıda Yardım Kuponları', 'Gıda Kup.', '🍞', 3, 1, 0, 60, 18, false,
    { poverty: -0.5, healthLvl: 0.2, poor: 0.75, farmers: 0.25, capitalists: -0.35 }),
  mkTier('rent_controls', 'welfare', 'Kira Kontrolleri', 'Kira Kont.', '🔑', 4, 1,
    ['Serbest Piyasa', 'Tavan Zam Sınırı', 'Katı Kira Kontrolü'], [0, -2, -6], 0, true,
    { poverty: -0.35, inflation: -0.06, poor: 0.65, youth: 0.55, socialists: 0.5, capitalists: -0.7, wealthy: -0.6 }),
  mkSpend('state_housing', 'welfare', 'Sosyal Konutlar', 'Sos. Konut', '🏢', 4, 4, 0, 90, 28, false,
    { poverty: -0.55, crime: -0.25, poor: 0.75, youth: 0.4, socialists: 0.55, capitalists: -0.4 }),
  mkSpend('welfare_fraud_dept', 'welfare', 'Sosyal Yardım Usulsüzlüğü Birimi', 'Usulsüzlük', '🔍', 2, 2, 0, 35, 10, false,
    { conservatives: 0.45, capitalists: 0.35, middle: 0.25, poor: -0.35, socialists: -0.3 }),
  mkSpend('winter_fuel_sub', 'welfare', 'Kış Yakıt Yardımı', 'Kış Yakıtı', '🔥', 2, 1, 0, 45, 14, false,
    { poverty: -0.25, healthLvl: 0.2, retired: 0.75, poor: 0.45 }),

  // ==================== 6. ULAŞIM (9) ====================
  mkSpend('road_building', 'transport', 'Karayolu İnşası', 'Karayolu', '🛣', 3, 4, 0, 90, 30, true,
    { gdpGrowth: 0.03, traffic: -0.45, environment: -0.45, motorists: 0.75, commuters: 0.35, environmentalists: -0.65 }),
  mkSpend('rail_subsidies', 'transport', 'Demiryolu Teşvikleri', 'Demiryolu', '🚆', 3, 3, 0, 85, 24, true,
    { traffic: -0.55, environment: 0.45, commuters: 0.8, environmentalists: 0.55, unionists: 0.35 }),
  mkTier('toll_roads', 'transport', 'Ücretli Otoyollar', 'Otoyol Üc.', '🚧', 3, 2,
    ['Ücretsiz', 'Köprü & Tünel', 'Yaygın Otoyol', 'Tüm Ana Yollar'], [0, 8, 16, 26], 1, true,
    { traffic: -0.25, motorists: -0.7, commuters: -0.4, capitalists: 0.35 }),
  mkSpend('free_bus_passes', 'transport', 'Ücretsiz Otobüs Kartları', 'Ücr. Otobüs', '🚌', 2, 1, 0, 45, 14, false,
    { traffic: -0.35, environment: 0.25, retired: 0.65, poor: 0.55, commuters: 0.45 }),
  mkSpend('hybrid_cars', 'transport', 'Hibrit Araç Teşvik Girişimi', 'Hibrit Araç', '🔋', 3, 3, 0, 60, 18, false,
    { environment: 0.6, tech: 0.3, energyCost: -0.25, environmentalists: 0.7, motorists: 0.35 },
    { unlockYear: 1996, unlockTech: 76 }),
  mkSpend('monorail_sys', 'transport', 'Ulusal Monoray Sistemi', 'Monoray', '🚝', 5, 5, 0, 110, 40, false,
    { traffic: -0.7, environment: 0.55, tech: 0.35, prestige: 0.45, commuters: 0.85, environmentalists: 0.5 }),
  mkTier('sat_road_pricing', 'transport', 'Uydu Tabanlı Yol Ücretlendirme', 'Uydu Ücret', '🛰', 4, 2,
    ['Yok', 'Şehir Merkezi', 'Ulusal Ağ'], [0, 14, 28], 0, false,
    { traffic: -0.6, environment: 0.4, motorists: -0.85, liberals: -0.55, environmentalists: 0.45 },
    { unlockYear: 1997, unlockTech: 78 }),
  mkSpend('school_buses', 'transport', 'Destekli Okul Servisleri', 'Okul Serv.', '🚐', 2, 2, 0, 40, 12, false,
    { traffic: -0.25, eduLvl: 0.2, parents: 0.65, farmers: 0.3 }),
  mkSpend('telecommuting', 'transport', 'Uzaktan Çalışma Girişimi', 'Uzaktan Ç.', '💻', 3, 2, 0, 45, 14, false,
    { traffic: -0.55, environment: 0.4, tech: 0.3, commuters: 0.75, youth: 0.45 },
    { unlockYear: 1992, unlockTech: 70 }),

  // ==================== 7. DIŞ POLİTİKA (6) ====================
  mkSpend('military_spending', 'foreign', 'Askeri Harcamalar', 'Ordu', '🎖', 5, 3, 15, 160, 68, true,
    { militaryScale: 1.0, stability: 0.15, patriots: 0.75, conservatives: 0.45, liberals: -0.25, socialists: -0.35 },
    { track: 'parliament', partyBias: { krp: 0.35, abp: 0.4, mbc: 0.9, lib: -0.25, hsb: -0.65 } }),
  mkTier('national_service', 'foreign', 'Zorunlu Askerlik', 'Askerlik', '★', 5, 3,
    ['Askerlik Yok (Prof.)', '3 Ay Temel', '6 Ay', '12 Ay', '18 Ay', 'Kadınlar Dahil Seferberlik'],
    [-18, -10, -8, -6, -4, -12], 3, true,
    { militaryScale: 0.85, unemployment: -0.06, gdpGrowth: -0.02, patriots: 0.7, conservatives: 0.4, youth: -0.85, liberals: -0.5 },
    { track: 'parliament', partyBias: { krp: 0.15, abp: 0.35, mbc: 0.85, lib: -0.65, hsb: -0.6 } }),
  mkTier('border_controls', 'foreign', 'Sınır Kontrolleri', 'Sınır', '🚧', 3, 1,
    ['Açık Sınır', 'Esnek Geçiş', 'Standart', 'Sıkı Denetim', 'Askeri Kordon'], [0, -3, -6, -12, -22], 2, true,
    { crime: -0.35, stability: 0.25, patriots: 0.65, conservatives: 0.5, liberals: -0.45, minorities: -0.45 },
    { track: 'decree', partyBias: { krp: 0.2, abp: 0.3, mbc: 0.8, lib: -0.5, hsb: -0.3 } }),
  Object.assign(mkTax('import_tariffs', 'İthalat Vergileri / Gümrük', 'Gümrük', '🚢', 3, 2, 0, 35, 1.5, 14, true,
    { industry: 0.4, inflation: 0.08, gdpGrowth: -0.02, patriots: 0.5, farmers: 0.45, unionists: 0.3, capitalists: -0.4, liberals: -0.45 },
    { track: 'decree', partyBias: { krp: 0.2, abp: 0.35, mbc: 0.6, lib: -0.8, hsb: 0.3 } }), { cat: 'foreign' }),
  mkTier('citizenship_tests', 'foreign', 'Vatandaşlık Sınavları', 'Vatandaşlık', '🛂', 3, 2,
    ['Yok', 'Dil Sınavı', 'Tarih & Kültür Sınavı', 'Çok Sıkı İnceleme'], [0, -2, -5, -9], 1, true,
    { patriots: 0.5, conservatives: 0.4, minorities: -0.6, liberals: -0.35 }),
  mkSpend('foreign_aid', 'foreign', 'Dış Yardımlar', 'Dış Yardım', '🌐', 3, 2, 0, 60, 15, false,
    { prestige: 0.65, liberals: 0.4, socialists: 0.3, patriots: -0.6, conservatives: -0.35 })
];

// 12 Clickable Blue Simulation Factors (Inner Ring around 21 Voter Groups)
export const FACTOR_NODES = [
  { id: 'gdpGrowth',    label: 'GSYH',       ang: -0.32, dist: 0.60, r: 26, color: '#0284c7', reverse: false, unit: '%', fmt: v => `${v >= 0 ? '+' : ''}${fmtDec(v)}%`, desc: 'Ülkenin yıllık reel ekonomik büyüme hızı; istihdamı, vergi gelirlerini ve ekonomik gücü belirler.', crisis: 'GSYH -2% altına inerse Resesyon başlar.' },
  { id: 'inflation',    label: 'Enflasyon',  ang:  0.18, dist: 0.56, r: 22, color: '#0ea5e9', reverse: true,  unit: '%', fmt: v => `${fmtDec(v)}%`, desc: 'Genel fiyat artış hızı. Yüksek enflasyon alım gücünü eritir, yoksul ve emeklileri sert vurur.', crisis: '%15 ve üzerinde Enflasyon Krizi tetiklenir.' },
  { id: 'unemployment', label: 'İşsizlik',   ang: -0.82, dist: 0.57, r: 22, color: '#0ea5e9', reverse: true,  unit: '%', fmt: v => `${fmtDec(v)}%`, desc: 'İş arayan nüfusun oranı. Yüksek işsizlik suç oranını ve yoksulluğu tırmandırır.', crisis: '%16 üzerinde kitlesel grev ve huzursuzluk riski artar.' },
  { id: 'industry',     label: 'Sanayi',     ang: -0.58, dist: 0.65, r: 20, color: '#0284c7', reverse: false, unit: '',  fmt: v => `${Math.round(v)}`, desc: 'İmalat ve ağır sanayi üretim kapasitesi. İhracat ve ekonomik gücün omurgasıdır.', crisis: '75+ düzeyinde Sanayi Patlaması yaşanır.' },
  { id: 'energyCost',   label: 'Enerji Mal.',ang: -1.20, dist: 0.58, r: 20, color: '#0284c7', reverse: true,  unit: '',  fmt: v => `${Math.round(v)}`, desc: 'Sanayi ve haneler için enerji maliyeti endeksi. Düşük olması üretimi ve enflasyonu rahatlatır.', crisis: '80+ düzeyinde Enerji Darboğazı oluşur.' },
  { id: 'tech',         label: 'Teknoloji',  ang: -1.62, dist: 0.58, r: 20, color: '#0284c7', reverse: false, unit: '',  fmt: v => `${Math.round(v)}`, desc: 'Bilimsel ve teknolojik gelişmişlik düzeyi. Yüksek teknoloji yeni çağ politikalarının kilidini açar.', crisis: '60/70/80 eşiklerinde modern politikalar açılır.' },
  { id: 'crime',        label: 'Suç Oranı',  ang: -2.35, dist: 0.58, r: 22, color: '#0ea5e9', reverse: true,  unit: '%', fmt: v => `${Math.round(v)}%`, desc: 'Asayiş ve suç endeksi. Yoksulluk ve işsizlik yükseldikçe artar; polis ve sosyal destekle düşer.', crisis: '%60 üzerinde Güvenlik Krizi baş gösterir.' },
  { id: 'eduLvl',       label: 'Eğitim Düz.',ang:  2.72, dist: 0.58, r: 21, color: '#0284c7', reverse: false, unit: '',  fmt: v => `${Math.round(v)}`, desc: 'Okullaşma ve nitelikli işgücü kalitesi. Uzun vadede teknolojiyi ve büyümeyi sıçratır.', crisis: '40 altına düşerse beyin göçü ve verim kaybı yaşanır.' },
  { id: 'poverty',      label: 'Yoksulluk',  ang:  2.22, dist: 0.57, r: 22, color: '#0ea5e9', reverse: true,  unit: '%', fmt: v => `${Math.round(v)}%`, desc: 'Temel geçim sınırının altındaki nüfus oranı. Sosyal yardımlar ve istihdamla düşürülür.', crisis: '%45 üzerinde toplumsal çalkantı riski yükselir.' },
  { id: 'healthLvl',    label: 'Sağlık Düz.',ang:  1.72, dist: 0.58, r: 21, color: '#0284c7', reverse: false, unit: '',  fmt: v => `${Math.round(v)}`, desc: 'Halk sağlığı ve hastane hizmet kalitesi. Emekliler, aileler ve genel yaşam ömrü için kritiktir.', crisis: '40 altında salgın ve sağlık krizi riski doğar.' },
  { id: 'environment',  label: 'Çevre',      ang:  1.15, dist: 0.57, r: 20, color: '#0d9488', reverse: false, unit: '',  fmt: v => `${Math.round(v)}`, desc: 'Hava, su ve doğa kalitesi endeksi. Temiz enerji, geri dönüşüm ve karbon denetimiyle yükselir.', crisis: '30 altında Çevre Kirliliği Krizi başlar.' },
  { id: 'traffic',      label: 'Trafik',     ang:  0.65, dist: 0.58, r: 20, color: '#6366f1', reverse: true,  unit: '%', fmt: v => `${Math.round(v)}%`, desc: 'Şehir içi ve şehirlerarası ulaşım yoğunluğu. Toplu taşıma, demiryolu ve yol yatırımlarıyla azalır.', crisis: '%75 üzerinde Ulaşım Felci verimliliği düşürür.' }
];

// Dynamic Crisis & Hysteresis Engine (Democracy 3/4 Style Red Crisis Bubbles with Sticky Decay)
export function polRatio(s, id) {
  const pDef = POLICY_DEFS.find(x => x.id === id);
  const pSt = s.policies?.[id];
  if (!pDef || !pSt || !pSt.active) return 0;
  return clamp(getPolicyNormRatio(pDef, pSt.value), 0, 1);
}
export function highPolPush(s, id, threshold, maxPts) {
  const r = polRatio(s, id);
  if (r <= threshold) return 0;
  const excess = (r - threshold) / (1 - threshold);
  return Number((Math.pow(excess, 1.85) * maxPts).toFixed(1));
}

export const CRISIS_DEFS = [
  {
    id: 'tax_evasion',
    label: 'Vergi Kaçakçılığı',
    icon: '💸',
    ang: -0.98, dist: 0.71,
    showAt: 6, stickyAt: 22,
    desc: 'Aşırı vergi yükü şirketleri ve varlıklı kesimleri kayıt dışı ekonomiye ve offshore hesaplara itiyor. Belli eşiği aştığında kayıt dışı düzen kemikleşir ve vergileri indirsen bile geri dönüşü uzun sürer.',
    computeTarget(s) {
      const causes = [];
      let pressure = 0;
      const add = (lbl, pts) => { if (pts > 0.4) { pressure += pts; causes.push({ label: lbl, pts: Number(pts.toFixed(1)), bad: true }); } };
      const sub = (lbl, pts) => { if (pts > 0.4) { pressure -= pts; causes.push({ label: lbl, pts: -Number(pts.toFixed(1)), bad: false }); } };
      add('Yüksek Gelir Vergisi', highPolPush(s, 'income_tax', 0.48, 42));
      add('Yüksek Kurumlar Vergisi', highPolPush(s, 'corp_tax', 0.46, 38));
      add('Yüksek KDV', highPolPush(s, 'sales_tax', 0.55, 22));
      add('Sermaye Kazancı Vergisi', highPolPush(s, 'capital_gains_tax', 0.45, 22));
      add('Lüks & Malikâne Vergileri', highPolPush(s, 'luxury_goods_tax', 0.50, 14) + highPolPush(s, 'mansion_tax', 0.50, 14));
      sub('Polis & Mali Denetim', polRatio(s, 'police_force') * 12);
      sub('İstihbarat Denetimi', polRatio(s, 'intel_services') * 10);
      return { target: clamp(Math.round(pressure), 0, 100), causes };
    },
    effectsText: sev => [
      `Vergi Geliri Kaybı: -%${(sev * 0.42).toFixed(1)}`,
      `GSYH Baskısı: -%${(sev * 0.008).toFixed(2)}/ay`,
      `İstikrar & İtibar erozyonu`
    ],
    applyMonthly(s, sev) {
      if (sev < this.showAt) return;
      const f = sev / 100;
      s.macro.gdpGrowth = clamp(Number((s.macro.gdpGrowth - f * 0.16).toFixed(2)), -6, 9.5);
      s.macro.prestige = clamp(s.macro.prestige - f * 0.45, 5, 100);
      s.macro.stability = clamp(s.macro.stability - f * 0.35, 10, 100);
    }
  },
  {
    id: 'black_market',
    label: 'Karaborsa',
    icon: '🕶',
    ang: -1.42, dist: 0.72,
    showAt: 8, stickyAt: 25,
    desc: 'Tüketim ve akaryakıt üzerindeki aşırı vergiler ile yasaklar yeraltı ticaret ağlarını büyütüyor. Kökleşmiş karaborsa ağları uzun süre vergi kaybı ve suç üretir.',
    computeTarget(s) {
      const causes = [];
      let pressure = 0;
      const add = (lbl, pts) => { if (pts > 0.4) { pressure += pts; causes.push({ label: lbl, pts: Number(pts.toFixed(1)), bad: true }); } };
      const sub = (lbl, pts) => { if (pts > 0.4) { pressure -= pts; causes.push({ label: lbl, pts: -Number(pts.toFixed(1)), bad: false }); } };
      add('Aşırı Akaryakıt Vergisi', highPolPush(s, 'petrol_tax', 0.52, 26));
      add('Aşırı Alkol / Tütün Vergisi', highPolPush(s, 'alcohol_tax', 0.55, 22) + highPolPush(s, 'tobacco_tax', 0.55, 22));
      add('Yüksek KDV', highPolPush(s, 'sales_tax', 0.58, 22));
      add('Alkol / Madde Yasakları', highPolPush(s, 'alcohol_law', 0.60, 24) + highPolPush(s, 'narcotics_law', 0.70, 16));
      sub('Sınır Kontrolleri', polRatio(s, 'border_controls') * 12);
      sub('Polis Teşkilatı', polRatio(s, 'police_force') * 14);
      return { target: clamp(Math.round(pressure), 0, 100), causes };
    },
    effectsText: sev => [
      `Vergi Geliri Kaybı: -%${(sev * 0.24).toFixed(1)}`,
      `Suç Oranı Artışı: +%${(sev * 0.03).toFixed(1)}/ay`,
      `Meşruiyet kaybı`
    ],
    applyMonthly(s, sev) {
      if (sev < this.showAt) return;
      const f = sev / 100;
      s.macro.crime = clamp(Number((s.macro.crime + f * 1.4).toFixed(1)), 5, 95);
      s.macro.legitimacy = clamp(s.macro.legitimacy - f * 0.4, 10, 100);
    }
  },
  {
    id: 'brain_drain',
    label: 'Beyin Göçü',
    icon: '✈',
    ang: -1.92, dist: 0.72,
    showAt: 10, stickyAt: 28,
    desc: 'Yüksek gelir vergisi, işsizlik ve yetersiz bilim-teknoloji yatırımları nitelikli gençleri yurt dışına itiyor. Göç dalgası başladığında tersine çevirmek yıllar alır.',
    computeTarget(s) {
      const causes = [];
      let pressure = 0;
      const add = (lbl, pts) => { if (pts > 0.4) { pressure += pts; causes.push({ label: lbl, pts: Number(pts.toFixed(1)), bad: true }); } };
      const sub = (lbl, pts) => { if (pts > 0.4) { pressure -= pts; causes.push({ label: lbl, pts: -Number(pts.toFixed(1)), bad: false }); } };
      add('Yüksek Gelir Vergisi', highPolPush(s, 'income_tax', 0.55, 30));
      add('Mezuniyet Vergisi', highPolPush(s, 'graduate_tax', 0.25, 24));
      if (s.macro.unemployment > 11.5) add('Yüksek İşsizlik', Math.pow((s.macro.unemployment - 11.5) / 10, 1.5) * 38);
      if (s.macro.tech < 42) add('Düşük Teknoloji Altyapısı', (42 - s.macro.tech) * 0.9);
      sub('Bilim & Teknoloji Fonları', (polRatio(s, 'science_funding') + polRatio(s, 'tech_grants')) * 12);
      return { target: clamp(Math.round(pressure), 0, 100), causes };
    },
    effectsText: sev => [
      `Teknoloji Kaybı: -${(sev * 0.025).toFixed(1)}/ay`,
      `Sanayi & GSYH yavaşlaması`,
      `Gençler ve Liberaller moral kaybı`
    ],
    applyMonthly(s, sev) {
      if (sev < this.showAt) return;
      const f = sev / 100;
      s.macro.tech = clamp(Number((s.macro.tech - f * 1.1).toFixed(1)), 10, 100);
      s.macro.gdpGrowth = clamp(Number((s.macro.gdpGrowth - f * 0.12).toFixed(2)), -6, 9.5);
      if (s.voters.youth) s.voters.youth.happiness = clamp(Math.round(s.voters.youth.happiness - f * 1.4), 5, 98);
    }
  },
  {
    id: 'hyperinflation',
    label: 'Enflasyon Krizi',
    icon: '🔥',
    ang: 0.42, dist: 0.72,
    showAt: 10, stickyAt: 30,
    desc: 'Fiyatlar genel düzeyi kontrolden çıkıyor. Enflasyon beklentisi yerleştikten sonra sıkı maliye politikasıyla bile düşmesi zaman alır.',
    computeTarget(s) {
      const causes = [];
      let pressure = 0;
      const add = (lbl, pts) => { if (pts > 0.4) { pressure += pts; causes.push({ label: lbl, pts: Number(pts.toFixed(1)), bad: true }); } };
      if (s.macro.inflation > 14.0) add('Yüksek Enflasyon Oranı', Math.pow((s.macro.inflation - 14.0) / 14, 1.45) * 85);
      if (s.macro.monthlyNet < -55) add('Derin Bütçe Açığı', Math.min(30, ((-s.macro.monthlyNet) - 55) * 0.25));
      return { target: clamp(Math.round(pressure), 0, 100), causes };
    },
    effectsText: sev => [
      `Yoksulluk Artışı: +%${(sev * 0.025).toFixed(1)}/ay`,
      `Orta Sınıf, Yoksul ve Emekli moral düşüşü`,
      `İstikrar kaybı`
    ],
    applyMonthly(s, sev) {
      if (sev < this.showAt) return;
      const f = sev / 100;
      s.macro.poverty = clamp(Number((s.macro.poverty + f * 1.2).toFixed(1)), 5, 95);
      s.macro.stability = clamp(s.macro.stability - f * 0.9, 10, 100);
      ['poor', 'middle', 'retired'].forEach(v => {
        if (s.voters[v]) s.voters[v].happiness = clamp(Math.round(s.voters[v].happiness - f * 1.5), 5, 98);
      });
    }
  },
  {
    id: 'organized_crime',
    label: 'Organize Suç',
    icon: '🔫',
    ang: -2.62, dist: 0.72,
    showAt: 12, stickyAt: 30,
    desc: 'Yüksek suç oranı ve yoksulluk çeteleri güçlendiriyor. Organize suç yerleştikten sonra yalnızca polis bütçesini artırmakla hemen dağılmaz.',
    computeTarget(s) {
      const causes = [];
      let pressure = 0;
      const add = (lbl, pts) => { if (pts > 0.4) { pressure += pts; causes.push({ label: lbl, pts: Number(pts.toFixed(1)), bad: true }); } };
      const sub = (lbl, pts) => { if (pts > 0.4) { pressure -= pts; causes.push({ label: lbl, pts: -Number(pts.toFixed(1)), bad: false }); } };
      if (s.macro.crime > 46) add('Yüksek Suç Oranı', Math.pow((s.macro.crime - 46) / 30, 1.4) * 65);
      if (s.macro.poverty > 36) add('Yüksek Yoksulluk', (s.macro.poverty - 36) * 1.1);
      sub('Polis & Cezaevleri', (polRatio(s, 'police_force') * 18 + polRatio(s, 'prisons') * 8));
      return { target: clamp(Math.round(pressure), 0, 100), causes };
    },
    effectsText: sev => [
      `İstikrar Kaybı: -${(sev * 0.025).toFixed(1)}/ay`,
      `Sanayi ve yatırım güveni kaybı`,
      `Orta Sınıf ve Muhafazakâr tepkisi`
    ],
    applyMonthly(s, sev) {
      if (sev < this.showAt) return;
      const f = sev / 100;
      s.macro.stability = clamp(s.macro.stability - f * 1.1, 10, 100);
      s.macro.industry = clamp(Number((s.macro.industry - f * 0.7).toFixed(1)), 10, 100);
    }
  },
  {
    id: 'strike_wave',
    label: 'Genel Grev',
    icon: '✊',
    ang: 2.02, dist: 0.72,
    showAt: 10, stickyAt: 28,
    desc: 'Sendikalar ve işçi sınıfındaki ağır memnuniyetsizlik üretim hatlarını durduran grev dalgalarına dönüşüyor.',
    computeTarget(s) {
      const causes = [];
      let pressure = 0;
      const add = (lbl, pts) => { if (pts > 0.4) { pressure += pts; causes.push({ label: lbl, pts: Number(pts.toFixed(1)), bad: true }); } };
      const uHap = s.voters.unionists?.happiness ?? 50;
      const pHap = s.voters.poor?.happiness ?? 50;
      if (uHap < 38) add('Sendika Memnuniyetsizliği', Math.pow((38 - uHap) / 25, 1.5) * 65);
      if (pHap < 36) add('Yoksul Kesim Öfkesi', (36 - pHap) * 1.2);
      if (s.macro.unemployment > 13.5) add('Yüksek İşsizlik', (s.macro.unemployment - 13.5) * 2.4);
      return { target: clamp(Math.round(pressure), 0, 100), causes };
    },
    effectsText: sev => [
      `Sanayi Üretimi: -${(sev * 0.03).toFixed(1)}/ay`,
      `GSYH Baskısı: -%${(sev * 0.01).toFixed(2)}/ay`,
      `İstikrar kaybı`
    ],
    applyMonthly(s, sev) {
      if (sev < this.showAt) return;
      const f = sev / 100;
      s.macro.industry = clamp(Number((s.macro.industry - f * 1.2).toFixed(1)), 10, 100);
      s.macro.gdpGrowth = clamp(Number((s.macro.gdpGrowth - f * 0.18).toFixed(2)), -6, 9.5);
      s.macro.stability = clamp(s.macro.stability - f * 0.9, 10, 100);
    }
  },
  {
    id: 'energy_inflation_crisis',
    label: 'Petrol & Hayat Pahalılığı',
    icon: '⛽',
    ang: -0.86, dist: 0.66,
    showAt: 10, stickyAt: 26,
    desc: '1974 küresel petrol şoku ve yüksek enflasyon halkın alım gücünü eritiyor. Akaryakıt ve enerji maliyetleri düşürülmedikçe enflasyon sarmalı ve geçim öfkesi her ay büyür.',
    computeTarget(s) {
      const causes = [];
      let pressure = 0;
      const add = (lbl, pts) => { if (pts > 0.4) { pressure += pts; causes.push({ label: lbl, pts: Number(pts.toFixed(1)), bad: true }); } };
      const sub = (lbl, pts) => { if (pts > 0.4) { pressure -= pts; causes.push({ label: lbl, pts: -Number(pts.toFixed(1)), bad: false }); } };
      if (s.macro.energyCost > 56) add('Yüksek Enerji Maliyeti', (s.macro.energyCost - 56) * 1.45);
      if (s.macro.inflation > 10.5) add('Yüksek Enflasyon', (s.macro.inflation - 10.5) * 3.1);
      const sarm = s.world?.nations?.sarmatya;
      const ostr = s.world?.nations?.ostrovya;
      if (sarm && (sarm.atWar || sarm.sanctionedPlayer || sarm.relation <= -40)) add('Sarmatya Petrol Gerilimi', 14);
      if (ostr && (ostr.atWar || ostr.sanctionedPlayer || ostr.relation <= -40)) add('Ostovya Gaz Gerilimi', 10);
      sub('Temiz Enerji & Sondaj', (polRatio(s, 'clean_energy') * 16 + polRatio(s, 'oil_drilling_sub') * 14));
      if (sarm?.treaties?.includes('energy')) sub('Sarmatya Petrol Hattı Anlaşması', 22);
      else if (sarm?.treaties?.includes('trade')) sub('Sarmatya Ticaret Anlaşması', 10);
      if (ostr?.treaties?.includes('energy')) sub('Ostovya Doğalgaz Hattı Anlaşması', 16);
      return { target: clamp(Math.round(pressure), 0, 100), causes };
    },
    effectsText: sev => [
      `Enflasyon Baskısı: +%${(sev * 0.006).toFixed(2)}/ay`,
      `Sanayi & Sürücü/Yoksul memnuniyeti baskı altında`,
      `İstikrar: -${(sev * 0.015).toFixed(1)}/ay`
    ],
    applyMonthly(s, sev) {
      if (sev < this.showAt) return;
      const f = sev / 100;
      s.macro.inflation = clamp(Number((s.macro.inflation + f * 0.24).toFixed(1)), 1.5, 45);
      s.macro.industry = clamp(Number((s.macro.industry - f * 0.40).toFixed(1)), 10, 100);
      s.macro.stability = clamp(s.macro.stability - f * 0.55, 10, 100);
      // Fairer cadence: only drains voters every 2 months so it doesn't stack brutally with inflation drift
      if (s.meta.turn % 2 === 0) {
        ['motorists', 'poor', 'commuters'].forEach(vid => {
          if (s.voters[vid] && Math.random() < 0.35 + f * 0.35) {
            s.voters[vid].happiness = clamp(Math.round(s.voters[vid].happiness - 1), 5, 98);
          }
        });
      }
    }
  },
  {
    id: 'debt_stagflation',
    label: 'Stagflasyon',
    icon: '📉',
    ang: 0.48, dist: 0.69,
    showAt: 12, stickyAt: 30,
    desc: 'Durgun büyüme, yüksek işsizlik ve yükselen enflasyonun birleşimi yatırımcıyı kaçırıyor ve hazine gelirlerini aşındırıyor.',
    computeTarget(s) {
      const causes = [];
      let pressure = 0;
      const add = (lbl, pts) => { if (pts > 0.4) { pressure += pts; causes.push({ label: lbl, pts: Number(pts.toFixed(1)), bad: true }); } };
      const sub = (lbl, pts) => { if (pts > 0.4) { pressure -= pts; causes.push({ label: lbl, pts: -Number(pts.toFixed(1)), bad: false }); } };
      if (s.macro.gdpGrowth < 1.5) add('Durgun Büyüme', (1.5 - s.macro.gdpGrowth) * 14);
      if (s.macro.unemployment > 10.5) add('Yüksek İşsizlik', (s.macro.unemployment - 10.5) * 3.2);
      if (s.macro.inflation > 13.5) add('Kronik Enflasyon', (s.macro.inflation - 13.5) * 2.5);
      if (s.macro.treasury < 0) add('Hazine Açığı', Math.min(28, Math.abs(s.macro.treasury) / 45));
      sub('Küçük İşletme & Teknoloji', (polRatio(s, 'small_biz_grants') * 12 + polRatio(s, 'tech_grants') * 10));
      return { target: clamp(Math.round(pressure), 0, 100), causes };
    },
    effectsText: sev => [
      `GSYH Daralması: -%${(sev * 0.009).toFixed(2)}/ay`,
      `İşsizlik Artışı & Meşruiyet erozyonu`,
      `Kapitalist & Orta Gelir tepkisi`
    ],
    applyMonthly(s, sev) {
      if (sev < this.showAt) return;
      const f = sev / 100;
      s.macro.gdpGrowth = clamp(Number((s.macro.gdpGrowth - f * 0.14).toFixed(2)), -6, 9.5);
      s.macro.unemployment = clamp(Number((s.macro.unemployment + f * 0.22).toFixed(1)), 2.5, 30);
      s.macro.legitimacy = clamp(s.macro.legitimacy - f * 0.45, 10, 100);
      if (s.meta.turn % 2 === 1) {
        ['capitalists', 'middle', 'self_employed'].forEach(vid => {
          if (s.voters[vid] && Math.random() < 0.30 + f * 0.30) {
            s.voters[vid].happiness = clamp(Math.round(s.voters[vid].happiness - 1), 5, 98);
          }
        });
      }
    }
  }
];

// Positive Boom Situation Bubble
export const MAJOR_POLICIES = new Set([
  'death_penalty', 'abortion_law', 'detention_no_trial', 'curfews', 'internet_censorship',
  'flat_income_tax', 'space_program', 'monorail_sys', 'legalize_prostitution', 'narcotics_law',
  'wire_tapping', 'armed_police', 'racial_profiling', 'creationism_evo', 'stem_cell',
  'private_prisons', 'mansion_tax', 'inheritance_tax', 'carbon_tax', 'police_drones',
  'sat_road_pricing', 'rent_controls', 'military_spending', 'national_service', 'labor_laws'
]);
export const FLAGSHIP_POLICIES = new Set([
  'income_tax', 'flat_income_tax', 'corp_tax', 'sales_tax',
  'state_health', 'state_schools', 'military_spending', 'state_pensions',
  'police_force', 'labor_laws', 'unemployment_ben', 'national_service',
  'clean_energy', 'rail_subsidies', 'road_building', 'carbon_tax',
  'border_controls', 'tech_grants', 'science_funding', 'intel_services',
  'public_housing', 'minimum_wage', 'energy_subsidy'
]);
export const NICHE_POLICIES = new Set([
  'plastic_bag_tax', 'junk_food_tax', 'alcohol_tax', 'tobacco_tax',
  'airline_tax', 'luxury_goods_tax', 'mansion_tax', 'libraries',
  'speed_cameras', 'cycle_lanes', 'carpooling', 'ban_sunday_shop',
  'flag_burning', 'gambling_law', 'micro_gen_grants', 'health_food_sub',
  'monorail_sys', 'married_tax_allow', 'rec_drugs_tax', 'smoking_ban',
  'bus_lanes', 'free_parenting', 'arts_subsidies', 'alcohol_law'
]);

export const FIN_EXP_PALETTE = ['#e11d48', '#f97316', '#f59e0b', '#8b5cf6', '#0284c7', '#0d9488', '#ec4899', '#6366f1', '#64748b'];
export const FIN_INC_PALETTE = ['#059669', '#0d9488', '#0284c7', '#2563eb', '#7c3aed', '#16a34a', '#0891b2', '#4f46e5', '#64748b'];

