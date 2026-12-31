// Müzakereyi beklemeye alma, üst çubuk açıklamaları ve alan bazlı bütçe özeti
import { state, ui, saveState } from './state.js';
import { renderNegotiationModal } from './map.js';
import { SECTORS } from './policies.js';
import { INVESTMENTS, MAX_PROJECTS, projectCount, invest } from './investments.js';

const $ = id => document.getElementById(id);
const parked = () => (state.meta.parkedTalks ||= []);

export function renderTalkDock() {
  let dock = $('talk-dock');
  if (!dock) { dock = document.createElement('div'); dock.id = 'talk-dock'; document.body.appendChild(dock); }
  dock.replaceChildren(...parked().map((t, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = `Bekleyen görüşme: ${t.title}`;
    b.onclick = () => resume(i);
    return b;
  }));
}

export function parkTalk() {
  const m = ui.activeNegModal;
  if (m?.pending) return tip('Yanıt bekleniyor. Cevap gelince küçültebilirsiniz.');
  if (m && m.status === 'open') {
    const draft = $('neg-counter-input') || $('neg-custom-note');
    if (draft) m.draftInput = draft.value;
    parked().push({ m, title: $('neg-title').textContent, subtitle: $('neg-subtitle').textContent, flag: $('neg-flag-svg').innerHTML });
    saveState();
  }
  ui.activeNegModal = null;
  $('modal-negotiation').classList.add('hidden');
  renderTalkDock();
}

function resume(i) {
  if (ui.activeNegModal) return;
  const [t] = parked().splice(i, 1);
  renderTalkDock();
  if (state.world.nations[t.m.nationId]?.atWar && t.m.action !== 'peace') return tip('Savaş çıktığı için bu görüşme düştü.');
  ui.activeNegModal = t.m;
  $('neg-title').textContent = t.title;
  $('neg-subtitle').textContent = t.subtitle;
  $('neg-flag-svg').innerHTML = t.flag;
  renderNegotiationModal();
  const note = $('neg-custom-note');
  if (note) note.value = t.m.draftInput || '';
  $('modal-negotiation').classList.remove('hidden');
}

// Aynı konuda bekleyen görüşme varsa yenisini açmak yerine onu sürdür
export function resumeParked(nationId, action) {
  const i = parked().findIndex(t => t.m.nationId === nationId && t.m.action === action);
  if (i < 0) return false;
  resume(i);
  return true;
}

function tip(text) {
  let box = $('stat-tip');
  if (!box) { box = document.createElement('div'); box.id = 'stat-tip'; box.setAttribute('role', 'status'); box.onclick = () => box.remove(); document.body.appendChild(box); }
  box.textContent = text;
  clearTimeout(tip.timer);
  tip.timer = setTimeout(() => box.remove(), 6000);
}

const STAT_HELP = {
  'stat-sp': 'Siyasi sermaye: karar, yasa ve diplomasi için harcanır. Parantez içi aylık kazançtır.',
  'stat-pop': 'Halk desteği: seçmen kesimlerinin ortalama memnuniyeti.',
  'stat-legitimacy': 'Meşruiyet: yönetiminizin kurumlar ve kamuoyu gözünde kabul görmesi.',
  'stat-stability': 'İstikrar: iç düzen. Çok düşerse hükümet devrilir.',
  'stat-prestige': 'İtibar: Paladya’nın dış dünyadaki saygınlığı.'
};

document.addEventListener('click', e => {
  for (const [id, text] of Object.entries(STAT_HELP)) {
    const box = $(id)?.parentElement;
    if (box?.contains(e.target)) return tip(text);
  }
}, true);

export function renderSectorStatus(det, refresh) {
  const anchor = $('finance-kpi-row');
  let box = $('sector-status');
  if (!box) { box = document.createElement('div'); box.id = 'sector-status'; anchor.after(box); }
  const sum = (list, cat) => Math.round(list.filter(r => r.cat === cat).reduce((a, r) => a + r.amount, 0));
  const rows = [...SECTORS, { id: 'other', name: 'Devlet, savaş ve diğer' }].map(s => {
    const inc = sum(det.incomes.filter(r => !r.id.startsWith('_inv_')), s.id), exp = sum(det.expenses, s.id);
    if (!inc && !exp) return '';
    return `<div class="sector-row"><b>${s.name}</b><span>Gelir ${inc} M$, gider ${exp} M$. ${inc >= exp ? `Bütçeye ${inc - exp} M$ katkı.` : `Bütçeye ${exp - inc} M$ yük.`}</span></div>`;
  }).join('');
  const cards = INVESTMENTS.map(v => {
    const n = projectCount(v.id);
    const full = n >= MAX_PROJECTS;
    const poor = state.macro.treasury < v.cost;
    return `<div class="sector-row"><b>${v.name}: ${n}/${MAX_PROJECTS} proje</b><span>${v.status()}</span><span>Şu anki getiri: ayda ${n * v.income} M$. Yeni proje: ${v.cost} M$ öde, ayda +${v.income} M$ kazan.</span><button type="button" data-invest="${v.id}" ${full || poor ? 'disabled' : ''}>${full ? 'Sınıra ulaşıldı' : poor ? 'Hazine yetersiz' : 'Yatırım yap'}</button></div>`;
  }).join('');
  box.innerHTML = `<h4>Kamu yatırımları</h4>${cards}<h4>Politikaların aylık gelir ve gideri</h4>${rows}`;
  box.querySelectorAll('[data-invest]').forEach(b => b.addEventListener('click', () => {
    if (!invest(b.dataset.invest)) return;
    saveState();
    refresh();
    tip('Yatırım yapıldı. Gelir aylık bütçeye eklendi.');
  }));
}
