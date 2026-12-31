// Köşk: "Bu Ayın Dosyaları". Yeni kaynak üretmez; mevcut durumdaki açık konuları tek gündemde toplar.
import { state, ui } from './state.js';
import { PROVINCE_DEFS } from './factions.js';

export function collectDossiers() {
  const turn = state.meta.turn;
  const list = [];
  const add = (key, rank, title, note, screen, tab) => list.push({ key, rank, title, note, screen, tab });

  (state.cabinet?.ministers || []).forEach(m => {
    if (!m) return;
    if (m.activeUltimatum) add(`ult_${m.id}`, 1, `${m.name} istifanın eşiğinde`, 'Bakan acil görüşme istiyor.', 'policy-desk', 'cabinet');
    if (m.corruptionState === 'discovered' || m.corruptionState === 'leaked') add(`cor_${m.id}`, 1, `${m.name} hakkında yolsuzluk dosyası`, m.corruptionState === 'leaked' ? 'Basına yansıdı.' : 'Henüz basında değil.', 'policy-desk', 'cabinet');
  });
  PROVINCE_DEFS.forEach(p => {
    const s = state.world.provinces[p.id];
    if (s?.disaster && s.controller === 'player') add(`dis_${p.id}`, 2, `${p.name}: ${s.disaster.title}`, 'Müdahale edilmedikçe istikrarı aşındırır.', 'map');
  });
  (state.promises?.active || []).forEach(pr => {
    const left = pr.deadlineTurn - turn;
    if (left <= 2) add(`pro_${pr.scope}_${pr.targetId}_${pr.title}`, 2, `Söz: ${pr.title}`, `${pr.targetName}. ${left > 0 ? `${left} ay kaldı.` : 'Süre doluyor.'}`, pr.scope === 'cabinet' ? 'policy-desk' : 'parliament', pr.scope === 'cabinet' ? 'cabinet' : null);
  });
  (state.parliament?.pendingBills || []).forEach(b => add(`bill_${b.title}`, 3, b.title, 'Ay sonunda oylanacak.', 'parliament'));

  // Konunun kaç aydır masada olduğunu izle (eski kayıtlarda alan yoktur)
  const old = state.meta.dossierSince || {};
  const since = {};
  list.forEach(d => { since[d.key] = old[d.key] ?? turn; d.age = turn - since[d.key]; });
  state.meta.dossierSince = since;
  return list.sort((a, b) => a.rank - b.rank || b.age - a.age);
}

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function renderDossierDesk() {
  const host = document.getElementById('screen-palace');
  if (!host) return;
  let box = document.getElementById('month-desk');
  if (!box) {
    box = document.createElement('details');
    box.id = 'month-desk';
    box.open = window.innerWidth >= 768;
    box.style.cssText = 'position:absolute;right:12px;top:12px;z-index:25;width:min(300px,calc(100% - 24px));max-height:65%;overflow:auto;background:#E8DDC5;color:#28231D;border:1px solid #A58A54;border-top:6px solid #762C32;border-radius:3px;box-shadow:0 10px 30px rgba(0,0,0,.45);font-family:Georgia,serif';
    host.appendChild(box);
  }
  box.hidden = !!state.meta.tutorial?.active;
  const list = collectDossiers();
  const rows = list.slice(0, 4).map((d, i) => `
    <div style="padding:8px 12px;border-top:1px solid #A58A54">
      <div style="font-size:13px;font-weight:700">${esc(d.title)}</div>
      <div style="font-size:12px;margin:2px 0 6px">${esc(d.note)}${d.age > 0 ? ` <b style="color:#762C32">${d.age} aydır bekliyor.</b>` : ''}</div>
      <button type="button" data-i="${i}" style="font:700 12px Georgia,serif;background:#343B30;color:#E8DDC5;border-radius:2px;padding:4px 10px;cursor:pointer">Dosyayı aç</button>
    </div>`).join('');
  box.innerHTML = `<summary style="padding:9px 12px;font-weight:700;cursor:pointer">Bu Ayın Dosyaları (${list.length})</summary>
    ${rows || '<div style="padding:8px 12px;font-size:12px;border-top:1px solid #A58A54">Masada acil dosya yok. Defterdeki Bakanlar Masası’ndan yeni bir girişim başlatabilirsiniz.</div>'}
    ${list.length > 4 ? `<div style="padding:6px 12px;font-size:12px">${list.length - 4} dosya daha sırada.</div>` : ''}`;
  box.querySelectorAll('button[data-i]').forEach(btn => btn.addEventListener('click', () => {
    const d = list[Number(btn.dataset.i)];
    if (d.tab) ui.ledgerTab = d.tab;
    document.querySelector(`#header-quick-nav [data-nav-screen="${d.screen}"]`)?.click();
  }));
}
