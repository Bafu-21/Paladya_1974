import { resumeParked } from './ui-fixes.js';
import { inTruce } from './state.js';
/**
 * PALADYA 1974 — Organik Bölge Haritası Çizimi, Diplomasi ve İstihbarat Panelleri
 * NOT: harita_deniz_dokusu.jpg CDN üzerinden crossorigin='anonymous' ile yüklenir.
 */

import {
  ECON_STYLE,
  ESPIONAGE_UPGRADES,
  MAP_EDGES,
  NATION_DEFS,
  NEG_META,
  PROVINCE_DEFS,
  TREATY_LABELS
} from './factions.js';
import {
  PERF_CFG,
  clamp,
  fmtDec,
  fmtNum,
  formatDate,
  saveState,
  state,
  ui
} from './state.js';
import {
  formatPowerEstimate,
  getMaxManpower,
  getPendingRecruitTotal,
  isActiveCapital,
  isNationAlive,
  pushEvent,
  syncProvinceGarrisonsForNation,
  triggerGeopoliticalBacklash
} from './simulation.js';
import {
  evaluateAITreatyEffects,
  submitNegotiationOffer
} from './ai-client.js';
import {
  animTick,
  renderAll,
  renderChat,
  sfxAlert,
  sfxClick,
  sfxVotePass,
  showToast
} from './main.js';

export const mapCam = { x: 0, y: 0, tx: 0, ty: 0, zoom: 1, tzoom: 1, dragging: false, moved: false, pointerId: null, lastX: 0, lastY: 0 };

export function getCountryFlagSvg(nId, cls = 'w-7 h-5 rounded-sm shadow-sm shrink-0') {
  const flags = {
    player: `<svg viewBox="0 0 36 24" class="${cls}"><rect width="36" height="24" fill="#9b111e"/><path d="M6.2,13.2 Q18,23.2 29.8,13.2 Q18,18.4 6.2,13.2 Z" fill="#2563eb"/><polygon points="18,4.2 19.0,6.6 21.4,5.6 20.4,8.0 22.8,9.0 20.4,10.0 21.4,12.4 19.0,11.4 18,13.8 17.0,11.4 14.6,12.4 15.6,10.0 13.2,9.0 15.6,8.0 14.6,5.6 17.0,6.6" fill="#16a34a"/></svg>`,
    ostovya: `<svg viewBox="0 0 36 24" class="${cls}"><rect width="36" height="24" fill="#8f1d32"/><rect y="18" width="36" height="6" fill="#2b1219"/><polygon points="11,5 12.6,9.5 17.3,9.5 13.5,12.2 14.9,16.7 11,14 7.1,16.7 8.5,12.2 4.7,9.5 9.4,9.5" fill="#fbbf24" transform="scale(0.85) translate(1,1)"/></svg>`,
    serona: `<svg viewBox="0 0 36 24" class="${cls}"><rect width="12" height="24" fill="#1d4ed8"/><rect x="12" width="12" height="24" fill="#f8fafc"/><rect x="24" width="12" height="24" fill="#0ea5e9"/><circle cx="18" cy="12" r="3.5" fill="#1e3a8a"/></svg>`,
    sarmatya: `<svg viewBox="0 0 36 24" class="${cls}"><rect width="36" height="24" fill="#15803d"/><rect y="15" width="36" height="9" fill="#0f172a"/><circle cx="15" cy="9" r="4.5" fill="#facc15"/><circle cx="17" cy="9" r="3.6" fill="#15803d"/></svg>`,
    cerpi: `<svg viewBox="0 0 36 24" class="${cls}"><rect width="36" height="8" fill="#6d28d9"/><rect y="8" width="36" height="8" fill="#f8fafc"/><rect y="16" width="36" height="8" fill="#312e81"/><polygon points="0,0 13,12 0,24" fill="#c084fc"/></svg>`,
    mantro: `<svg viewBox="0 0 36 24" class="${cls}"><rect width="36" height="24" fill="#0f766e"/><rect y="10" width="36" height="4" fill="#f8fafc"/><rect x="11" width="4" height="24" fill="#f8fafc"/><circle cx="13" cy="12" r="3.2" fill="#f59e0b"/></svg>`,
    kaldor: `<svg viewBox="0 0 36 24" class="${cls}"><rect width="36" height="24" fill="#9a3412"/><polygon points="0,0 36,24 0,24" fill="#1c1917"/><polygon points="18,6 22,12 18,18 14,12" fill="#fdba74"/></svg>`
  };
  return flags[nId] || flags.player;
}

export function updateHeaderCountryBadge() {
  const flagEl = document.getElementById('header-flag-svg');
  const nameEl = document.getElementById('header-country-name');
  const btnEl = document.getElementById('btn-header-country');
  if (!flagEl || !nameEl || !btnEl) return;
  const showForeign = ui.activeScreen === 'map' && ui.mapDrawerOpen && ui.selectedNationId && ui.selectedNationId !== 'player';
  const activeId = showForeign ? ui.selectedNationId : 'player';
  const def = NATION_DEFS[activeId] || NATION_DEFS.player;
  flagEl.innerHTML = getCountryFlagSvg(activeId);
  nameEl.textContent = def.name;
  if (showForeign) {
    btnEl.classList.add('border-sky-400', 'bg-sky-50/90', 'ring-1', 'ring-sky-300');
    btnEl.title = `Şu an ${def.fullName} inceleniyor — Paladya'ya dönmek için tıkla`;
  } else {
    btnEl.classList.remove('border-sky-400', 'bg-sky-50/90', 'ring-1', 'ring-sky-300');
    btnEl.title = 'Paladya Cumhuriyeti';
  }
}

export function getRelationColor(rel, atWar) {
  if (atWar) return '#b91c1c';
  if (rel >= 45) return '#15803d';
  if (rel >= 15) return '#22c55e';
  if (rel <= -35) return '#dc2626';
  if (rel <= -10) return '#f97316';
  return '#64748b';
}

export let _mapStaticCache = null;
export let _mapTopoCache = null;

export function ensureMapCaches() {
  if (_mapStaticCache && _mapTopoCache) return;
  const S = 2; // 1920x1200 crisp cartographic cache rendered ONCE
  const bg = document.createElement('canvas');
  bg.width = 960 * S; bg.height = 600 * S;
  const bctx = bg.getContext('2d');
  bctx.scale(S, S);

  // 1. 1974 Vintage Nautical Chart Ocean Texture + Bathymetric Depth Vignette
  const seaTex = document.getElementById('map-sea-texture-img');
  if (seaTex && seaTex.complete && seaTex.naturalWidth > 0) {
    bctx.drawImage(seaTex, 0, 0, 960, 600);
    const tint = bctx.createRadialGradient(500, 360, 60, 480, 300, 600);
    tint.addColorStop(0, 'rgba(24, 58, 78, 0.14)');
    tint.addColorStop(0.65, 'rgba(16, 39, 58, 0.34)');
    tint.addColorStop(1, 'rgba(14, 22, 32, 0.62)');
    bctx.fillStyle = tint;
    bctx.fillRect(0, 0, 960, 600);
  } else {
    const sea = bctx.createRadialGradient(540, 320, 40, 480, 300, 620);
    sea.addColorStop(0, '#1c4257');
    sea.addColorStop(0.5, '#133044');
    sea.addColorStop(1, '#0c1e2e');
    bctx.fillStyle = sea;
    bctx.fillRect(0, 0, 960, 600);
    if (seaTex && !seaTex._boundReload) {
      seaTex._boundReload = true;
      seaTex.addEventListener('load', () => { _mapStaticCache = null; _mapTopoCache = null; }, { once: true });
    }
  }

  // 2. Cartographic Graticule + Lat/Lon Markers
  bctx.strokeStyle = 'rgba(186, 214, 235, 0.08)';
  bctx.lineWidth = 0.7;
  const lons = [120, 240, 360, 480, 600, 720, 840];
  const lats = [100, 200, 300, 400, 500];
  lons.forEach(gx => { bctx.beginPath(); bctx.moveTo(gx, 0); bctx.lineTo(gx, 600); bctx.stroke(); });
  lats.forEach(gy => { bctx.beginPath(); bctx.moveTo(0, gy); bctx.lineTo(960, gy); bctx.stroke(); });
  bctx.fillStyle = 'rgba(186, 214, 235, 0.24)';
  bctx.font = '600 8px IBM Plex Mono, monospace';
  bctx.textAlign = 'center';
  lons.forEach((gx, i) => bctx.fillText(`${24 + i * 3}°D`, gx, 14));
  bctx.textAlign = 'left';
  lats.forEach((gy, i) => bctx.fillText(`${44 - i * 2}°K`, 8, gy - 3));

  // 3. Multi-Ring Bathymetry Shelf Contours around all land
  bctx.save();
  bctx.lineJoin = 'round';
  const rings = [
    { w: 30, col: 'rgba(56, 189, 248, 0.045)' },
    { w: 18, col: 'rgba(56, 189, 248, 0.085)' },
    { w: 9,  col: 'rgba(125, 211, 252, 0.14)' },
    { w: 3.5, col: 'rgba(186, 230, 253, 0.24)' }
  ];
  rings.forEach(rg => {
    bctx.strokeStyle = rg.col;
    bctx.lineWidth = rg.w;
    PROVINCE_DEFS.forEach(p => {
      bctx.beginPath();
      p.poly.forEach(([px, py], i) => i === 0 ? bctx.moveTo(px, py) : bctx.lineTo(px, py));
      bctx.closePath();
      bctx.stroke();
    });
  });
  // Base dark landmass silhouette
  bctx.fillStyle = '#0d1824';
  PROVINCE_DEFS.forEach(p => {
    bctx.beginPath();
    p.poly.forEach(([px, py], i) => i === 0 ? bctx.moveTo(px, py) : bctx.lineTo(px, py));
    bctx.closePath();
    bctx.fill();
  });
  bctx.restore();

  // 4. Sea Shipping Lanes
  bctx.save();
  bctx.strokeStyle = 'rgba(186, 230, 253, 0.22)';
  bctx.setLineDash([5, 5]);
  bctx.lineWidth = 1.1;
  bctx.beginPath(); bctx.moveTo(772, 342); bctx.quadraticCurveTo(705, 312, 615, 355); bctx.quadraticCurveTo(445, 392, 248, 378); bctx.stroke();
  bctx.beginPath(); bctx.moveTo(248, 378); bctx.quadraticCurveTo(170, 395, 92, 360); bctx.stroke();
  bctx.restore();

  // 5. Sea Names & Classic 1974 Compass Rose
  bctx.fillStyle = 'rgba(186, 230, 253, 0.22)';
  bctx.font = 'italic 700 13px Oswald, sans-serif';
  bctx.textAlign = 'center';
  bctx.fillText('İ Ç   D E N İ Z', 524, 412);
  bctx.font = 'italic 600 9.5px Oswald, sans-serif';
  bctx.fillText('PALADYA BOĞAZI', 274, 414);
  bctx.fillText('BATI AÇIKLARI', 84, 548);

  // Compass Rose at (76, 515)
  bctx.save();
  bctx.translate(76, 515);
  bctx.strokeStyle = 'rgba(226, 232, 240, 0.22)';
  bctx.lineWidth = 0.9;
  bctx.beginPath(); bctx.arc(0, 0, 20, 0, Math.PI * 2); bctx.stroke();
  bctx.beginPath(); bctx.arc(0, 0, 15, 0, Math.PI * 2); bctx.stroke();
  for (let a = 0; a < 4; a++) {
    bctx.save();
    bctx.rotate((a * Math.PI) / 2);
    bctx.beginPath(); bctx.moveTo(0, -24); bctx.lineTo(4, -4); bctx.lineTo(0, 0); bctx.closePath();
    bctx.fillStyle = a === 0 ? 'rgba(251, 191, 36, 0.65)' : 'rgba(226, 232, 240, 0.38)';
    bctx.fill();
    bctx.beginPath(); bctx.moveTo(0, -24); bctx.lineTo(-4, -4); bctx.lineTo(0, 0); bctx.closePath();
    bctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
    bctx.fill();
    bctx.restore();
  }
  bctx.fillStyle = 'rgba(251, 191, 36, 0.72)';
  bctx.font = '700 8px Oswald, sans-serif';
  bctx.textAlign = 'center';
  bctx.fillText('K', 0, -27);
  bctx.restore();

  _mapStaticCache = bg;

  // TOPOGRAPHIC OVERLAY CACHE (Mountains, Rivers, Strategic Highways, Subtle Vintage Grain)
  const tp = document.createElement('canvas');
  tp.width = 960 * S; tp.height = 600 * S;
  const tctx = tp.getContext('2d');
  tctx.scale(S, S);

  // Clip everything to landmass union
  tctx.save();
  tctx.beginPath();
  PROVINCE_DEFS.forEach(p => {
    p.poly.forEach(([px, py], i) => i === 0 ? tctx.moveTo(px, py) : tctx.lineTo(px, py));
    tctx.closePath();
  });
  tctx.clip();

  // Subtle diagonal cartographic relief hatch
  tctx.strokeStyle = 'rgba(255, 250, 235, 0.035)';
  tctx.lineWidth = 0.8;
  for (let d = -600; d < 1560; d += 12) {
    tctx.beginPath(); tctx.moveTo(d, 0); tctx.lineTo(d + 600, 600); tctx.stroke();
  }

  // Major Rivers
  const rivers = [
    [[420, 62], [412, 128], [402, 198], [434, 266], [454, 326]],
    [[192, 86], [178, 158], [164, 228], [194, 314]],
    [[684, 96], [662, 174], [648, 240], [642, 282]],
    [[496, 558], [486, 512], [474, 464]]
  ];
  tctx.save();
  tctx.strokeStyle = 'rgba(125, 211, 252, 0.34)';
  tctx.lineWidth = 1.5;
  tctx.lineCap = 'round';
  tctx.lineJoin = 'round';
  rivers.forEach(rv => {
    tctx.beginPath();
    rv.forEach(([rx, ry], i) => i === 0 ? tctx.moveTo(rx, ry) : tctx.lineTo(rx, ry));
    tctx.stroke();
  });
  tctx.restore();

  // Drawn Shaded Mountain Ridges on mountainous provinces
  const drawPeak = (x, y, sz) => {
    tctx.beginPath();
    tctx.moveTo(x - sz, y); tctx.lineTo(x, y - sz * 0.92); tctx.lineTo(x + sz, y); tctx.closePath();
    tctx.fillStyle = 'rgba(15, 23, 42, 0.26)';
    tctx.fill();
    tctx.beginPath();
    tctx.moveTo(x, y - sz * 0.92); tctx.lineTo(x + sz, y); tctx.lineTo(x + sz * 0.15, y); tctx.closePath();
    tctx.fillStyle = 'rgba(255, 248, 225, 0.14)';
    tctx.fill();
    tctx.beginPath();
    tctx.moveTo(x - sz, y); tctx.lineTo(x, y - sz * 0.92); tctx.lineTo(x + sz, y);
    tctx.strokeStyle = 'rgba(15, 23, 42, 0.38)';
    tctx.lineWidth = 0.7;
    tctx.stroke();
  };
  PROVINCE_DEFS.forEach(p => {
    if (!p.mtn) return;
    drawPeak(p.cx - 14, p.cy - 12, 7.5);
    drawPeak(p.cx - 2,  p.cy - 15, 9.5);
    drawPeak(p.cx + 12, p.cy - 11, 7.0);
  });

  // Strategic Road/Rail Connections between adjacent provinces
  tctx.save();
  tctx.strokeStyle = 'rgba(254, 243, 199, 0.13)';
  tctx.lineWidth = 0.9;
  tctx.setLineDash([3, 3]);
  const drawnRoads = new Set();
  PROVINCE_DEFS.forEach(p => {
    p.adj.forEach(aid => {
      const k = p.id < aid ? `${p.id}_${aid}` : `${aid}_${p.id}`;
      if (drawnRoads.has(k)) return;
      drawnRoads.add(k);
      const q = PROVINCE_DEFS.find(x => x.id === aid);
      const isSeaCrossing = (a, b) => (a === 'ma_1' || b === 'ma_1') ||
        ((a === 'pa_5' || a === 'se_3') && (b === 'sa_1' || b === 'sa_2')) ||
        ((b === 'pa_5' || b === 'se_3') && (a === 'sa_1' || a === 'sa_2'));
      if (!q || isSeaCrossing(p.id, q.id)) return;
      tctx.beginPath(); tctx.moveTo(p.cx, p.cy); tctx.lineTo(q.cx, q.cy); tctx.stroke();
    });
  });
  tctx.restore();
  tctx.restore();

  _mapTopoCache = tp;
}

export function drawRegionMap() {
  if (ui.activeScreen !== 'map') return;
  const canvas = document.getElementById('region-map-canvas');
  const wrap = document.getElementById('map-canvas-wrap');
  if (!canvas || !wrap || wrap.clientWidth === 0) return;

  ensureMapCaches();
  mapCam.x += (mapCam.tx - mapCam.x) * 0.22;
  mapCam.y += (mapCam.ty - mapCam.y) * 0.22;
  mapCam.zoom += (mapCam.tzoom - mapCam.zoom) * 0.22;

  const dpr = Math.min(window.devicePixelRatio || 1, PERF_CFG.max2dDpr);
  const w = wrap.clientWidth, h = wrap.clientHeight;
  const targetW = Math.round(w * dpr), targetH = Math.round(h * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW; canvas.height = targetH;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  ctx.fillStyle = '#081829';
  ctx.fillRect(0, 0, w, h);

  const baseScale = Math.min((w - 30) / 960, (h - 30) / 600);
  const scale = baseScale * mapCam.zoom;
  const ox = (w - 960 * scale) / 2 + mapCam.x;
  const oy = (h - 600 * scale) / 2 + mapCam.y;

  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(scale, scale);

  // 1. Pre-rendered Bathymetry, Graticule, Shipping Lanes & Compass Rose (single blit)
  ctx.drawImage(_mapStaticCache, 0, 0, 960, 600);

  // 2. Organic Provinces Fill with Soft Vertical Shading
  PROVINCE_DEFS.forEach(p => {
    const pSt = state.world.provinces[p.id];
    const ctrl = pSt.controller;
    const nation = NATION_DEFS[ctrl];
    const isProvSel = ui.mapDrawerOpen && ui.mapPanelView === 'province' && ui.selectedProvinceId === p.id;
    const isNationSel = ui.mapDrawerOpen && ui.selectedNationId === ctrl;

    ctx.beginPath();
    p.poly.forEach(([px, py], i) => i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py));
    ctx.closePath();

    if (ui.mapMode === 'intel' && ctrl !== 'player') {
      const net = state.espionage.networks[ctrl] || 0;
      ctx.fillStyle = `rgba(20, 184, 166, ${0.18 + (net / 100) * 0.68})`;
    } else if (ui.mapMode === 'relations') {
      if (ctrl === 'player') {
        ctx.fillStyle = '#0284c7';
      } else {
        const nSt = state.world.nations[ctrl];
        ctx.fillStyle = getRelationColor(nSt.relation, nSt.atWar);
      }
      ctx.globalAlpha = isNationSel ? 0.94 : 0.80;
    } else if (ui.mapMode === 'resources') {
      ctx.fillStyle = (ECON_STYLE[p.econ] || ECON_STYLE['Tarım']).fill;
      ctx.globalAlpha = isProvSel ? 0.96 : 0.84;
    } else {
      ctx.fillStyle = nation.color;
      ctx.globalAlpha = isProvSel ? 0.98 : (isNationSel ? 0.92 : 0.82);
    }
    ctx.fill();
    ctx.globalAlpha = 1;

    if (isProvSel) {
      ctx.fillStyle = 'rgba(254, 240, 138, 0.16)';
      ctx.fill();
    }
  });

  // 3. Pre-rendered Topographic Overlay (Mountains, Rivers, Roads, Relief Grain — single blit)
  ctx.drawImage(_mapTopoCache, 0, 0, 960, 600);

  // 4. Crisp Cartographic Border Hierarchy: Internal (thin dashed) vs International (bold) vs Coastline
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  MAP_EDGES.forEach(e => {
    const cA = state.world.provinces[e.pA]?.controller;
    const cB = e.pB ? state.world.provinces[e.pB]?.controller : null;
    ctx.beginPath();
    e.pts.forEach(([px, py], i) => i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py));
    if (!cB) {
      // Coastline
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.82)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([]);
      ctx.stroke();
    } else if (cA === cB) {
      // Internal province border
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.36)';
      ctx.lineWidth = 0.85;
      ctx.setLineDash([3, 3]);
      ctx.stroke();
    } else {
      // International border (check war)
      const atWarEdge = (cA === 'player' && state.world.nations[cB]?.atWar) || (cB === 'player' && state.world.nations[cA]?.atWar);
      ctx.setLineDash([]);
      ctx.strokeStyle = atWarEdge ? 'rgba(225, 29, 72, 0.92)' : 'rgba(10, 15, 26, 0.90)';
      ctx.lineWidth = atWarEdge ? 3.2 : 2.6;
      ctx.stroke();
      ctx.strokeStyle = atWarEdge ? 'rgba(254, 205, 211, 0.85)' : 'rgba(254, 243, 199, 0.42)';
      ctx.lineWidth = atWarEdge ? 1.1 : 0.85;
      ctx.stroke();
    }
  });
  ctx.restore();

  // 4b. Live Geopolitical Sea Lanes & Energy Corridors (Reacting to Treaties, Sanctions & Wars)
  ctx.save();
  ctx.lineCap = 'round';
  const dashOff = -(animTick * 0.25) % 24;
  const drawCorridor = (pts, stroke, width, dash) => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    if (pts.length === 3) ctx.quadraticCurveTo(pts[1][0], pts[1][1], pts[2][0], pts[2][1]);
    else for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.lineDashOffset = dashOff;
    ctx.stroke();
  };
  const osSt = state.world.nations.ostovya;
  const saSt = state.world.nations.sarmatya;
  const veSt = state.world.nations.mantro;
  const alSt = state.world.nations.serona;
  // Northern Gas Pipeline (Volkovgrad -> Paladya Industrial Heartland)
  if (isNationAlive('ostovya')) {
    const osBlocked = osSt.atWar || osSt.sanction || osSt.relation <= -35;
    const osActive = osSt.trade || osSt.relation >= 25;
    drawCorridor([[535, 92], [468, 165], [408, 245]],
      osBlocked ? 'rgba(244, 63, 94, 0.55)' : (osActive ? 'rgba(251, 191, 36, 0.62)' : 'rgba(251, 191, 36, 0.28)'),
      osActive ? 2.1 : 1.4, [6, 5]);
  }
  // Paladya Strait Maritime Trade Route (Western Open Sea -> Strait -> Inner Sea -> Mantro)
  if (isNationAlive('mantro') || isNationAlive('serona')) {
    const straitHot = veSt?.atWar || alSt?.atWar || veSt?.sanction || alSt?.sanction;
    const straitRich = veSt?.trade || alSt?.trade || (veSt?.relation >= 20);
    drawCorridor([[142, 492], [294, 412], [506, 404], [612, 386]],
      straitHot ? 'rgba(244, 63, 94, 0.52)' : (straitRich ? 'rgba(56, 189, 248, 0.62)' : 'rgba(125, 211, 252, 0.30)'),
      straitRich ? 2.0 : 1.3, [5, 5]);
  }
  // Southern Oil Tanker Route (Sarmatya -> Paladya Shipyards across Inner Sea)
  if (isNationAlive('sarmatya')) {
    const saBlocked = saSt.atWar || saSt.sanction || saSt.relation <= -35;
    const saRich = saSt.trade || saSt.relation >= 20;
    drawCorridor([[482, 488], [434, 422], [358, 376]],
      saBlocked ? 'rgba(244, 63, 94, 0.52)' : (saRich ? 'rgba(245, 158, 11, 0.58)' : 'rgba(245, 158, 11, 0.26)'),
      saRich ? 1.9 : 1.3, [4, 5]);
  }
  ctx.restore();

  // Selected province / nation crisp highlight
  PROVINCE_DEFS.forEach(p => {
    const ctrl = state.world.provinces[p.id].controller;
    const isProvSel = ui.mapDrawerOpen && ui.mapPanelView === 'province' && ui.selectedProvinceId === p.id;
    if (!isProvSel) return;
    ctx.beginPath();
    p.poly.forEach(([px, py], i) => i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py));
    ctx.closePath();
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 2.6;
    ctx.stroke();
  });

  // Frontline War Highlight in Military Mode
  if (ui.mapMode === 'military') {
    const pulse = 0.65 + 0.35 * Math.sin(animTick * 0.08);
    PROVINCE_DEFS.forEach(p => {
      const ctrl = state.world.provinces[p.id].controller;
      if (ctrl !== 'player') return;
      p.adj.forEach(adjId => {
        const adjSt = state.world.provinces[adjId];
        if (!adjSt || adjSt.controller === 'player') return;
        if (!state.world.nations[adjSt.controller]?.atWar) return;
        const adjDef = PROVINCE_DEFS.find(x => x.id === adjId);
        if (!adjDef) return;
        ctx.save();
        ctx.strokeStyle = `rgba(244, 63, 94, ${pulse})`;
        ctx.lineWidth = 2.6;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(p.cx, p.cy);
        ctx.lineTo(adjDef.cx, adjDef.cy);
        ctx.stroke();
        ctx.restore();
      });
    });
  }

  // Diplomatic Arcs in Relations Mode (only for surviving nations)
  if (ui.mapMode === 'relations') {
    const vaCap = PROVINCE_DEFS.find(p => p.id === 'pa_3');
    Object.entries(state.world.nations).forEach(([nid, nSt]) => {
      if (!isNationAlive(nid)) return;
      const cap = PROVINCE_DEFS.find(p => state.world.provinces[p.id]?.controller === nid && p.capital)
        || PROVINCE_DEFS.find(p => state.world.provinces[p.id]?.controller === nid);
      if (!vaCap || !cap) return;
      const hasAny = nSt.atWar || nSt.treaties.length > 0 || (state.world.coalition || []).includes(nid);
      if (!hasAny) return;
      ctx.save();
      ctx.beginPath();
      const mx = (vaCap.cx + cap.cx) / 2, my = (vaCap.cy + cap.cy) / 2 - 28;
      ctx.moveTo(vaCap.cx, vaCap.cy);
      ctx.quadraticCurveTo(mx, my, cap.cx, cap.cy);
      ctx.lineWidth = nSt.atWar ? 2.4 : 1.8;
      ctx.strokeStyle = nSt.atWar ? 'rgba(244, 63, 94, 0.85)' : ((state.world.coalition || []).includes(nid) ? 'rgba(251, 146, 60, 0.88)' : (nSt.treaties.includes('alliance') || nSt.treaties.includes('nap') ? 'rgba(129, 140, 248, 0.85)' : 'rgba(52, 211, 153, 0.82)'));
      if (nSt.atWar || (state.world.coalition || []).includes(nid)) ctx.setLineDash([6, 4]);
      ctx.stroke();
      ctx.restore();
    });
  }

  // Country Names (drawn ONLY for surviving nations, positioned over their controlled territory)
  Object.values(NATION_DEFS).forEach(n => {
    const ownedProvs = PROVINCE_DEFS.filter(p => state.world.provinces[p.id]?.controller === n.id);
    if (!ownedProvs.length) return;
    const holdsOrigCap = ownedProvs.some(p => p.owner === n.id && p.capital);
    const lx = holdsOrigCap ? n.labelPos[0] : (ownedProvs.reduce((s, p) => s + p.cx, 0) / ownedProvs.length);
    const lyC = holdsOrigCap ? n.labelPos[1] : (ownedProvs.reduce((s, p) => s + p.cy, 0) / ownedProvs.length - 12);
    ctx.save();
    ctx.font = '700 16px Oswald, sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)'; ctx.fillText(n.name, lx + 1.2, lyC + 1.2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.86)'; ctx.fillText(n.name, lx, lyC);
    if (ui.mapMode === 'relations' && n.id !== 'player') {
      const nSt = state.world.nations[n.id];
      const inCoal = (state.world.coalition || []).includes(n.id);
      ctx.font = '700 10px IBM Plex Mono';
      ctx.fillStyle = nSt.atWar ? '#fecdd3' : (inCoal ? '#fed7aa' : '#f8fafc');
      const subLbl = nSt.atWar ? '⚔ SAVAŞ' : (inCoal ? `🛡 KOALİSYON (${nSt.relation})` : `${nSt.relation > 0 ? '+' : ''}${nSt.relation}`);
      ctx.fillText(subLbl, lx, lyC + 12);
    }
    ctx.restore();
  });

  // Clean Non-Overlapping Province Labels & Layer Badges
  PROVINCE_DEFS.forEach(p => {
    const pSt = state.world.provinces[p.id];
    const ctrl = pSt.controller;
    const nation = NATION_DEFS[ctrl];
    const activeCap = isActiveCapital(p);
    const ownerAlive = isNationAlive(p.owner);
    const nPos = ownerAlive ? NATION_DEFS[p.owner]?.labelPos : null;
    const nearCountryLabel = nPos && Math.hypot(p.cx - nPos[0], p.cy - nPos[1]) < 26;
    const ly = nearCountryLabel ? p.cy + 14 : p.cy + 2;

    ctx.font = activeCap ? '700 9.5px Inter' : '600 8.5px Inter';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
    ctx.fillText(p.name, p.cx + 0.8, ly + 0.8);
    ctx.fillStyle = activeCap ? '#fef08a' : 'rgba(248, 250, 252, 0.92)';
    ctx.fillText(p.name, p.cx, ly);

    if (activeCap) {
      ctx.save();
      ctx.beginPath(); ctx.arc(p.cx, ly - 10, 4.2, 0, Math.PI * 2);
      ctx.fillStyle = '#0f172a'; ctx.fill();
      ctx.strokeStyle = '#fde047'; ctx.lineWidth = 1.4; ctx.stroke();
      ctx.beginPath(); ctx.arc(p.cx, ly - 10, 1.6, 0, Math.PI * 2);
      ctx.fillStyle = '#fef08a'; ctx.fill();
      ctx.restore();
      ctx.font = '700 7.5px Inter';
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillText('★ Başkent', p.cx + 0.6, ly + 9.6);
      ctx.fillStyle = '#fde047';
      ctx.fillText('★ Başkent', p.cx, ly + 9);
    } else if (ctrl === 'player' && p.owner !== 'player' && (pSt.resistance || 0) >= 15) {
      ctx.font = '700 7.5px Inter';
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillText(`🔥 Direniş %${Math.round(pSt.resistance)}`, p.cx + 0.6, ly + 9.6);
      ctx.fillStyle = '#fda4af';
      ctx.fillText(`🔥 Direniş %${Math.round(pSt.resistance)}`, p.cx, ly + 9);
    }

    if ((pSt.captureProgress || 0) > 0 && pSt.captureProgress < 100) {
      const progY = activeCap ? ly + 17 : ly + 11;
      const bw = 42, bh = 5;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
      ctx.fillRect(p.cx - bw / 2, progY, bw, bh);
      ctx.fillStyle = pSt.capturer === 'player' ? '#38bdf8' : '#f43f5e';
      ctx.fillRect(p.cx - bw / 2 + 1, progY + 1, Math.max(2, ((bw - 2) * pSt.captureProgress) / 100), bh - 2);
      ctx.font = '700 7px IBM Plex Mono';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`⚔ %${Math.round(pSt.captureProgress)}`, p.cx, progY + 12);
    }

    if (ui.mapMode === 'military') {
      const intelPct = ctrl === 'player' ? 100 : (state.espionage.networks[ctrl] || 0);
      const armyTxt = (ctrl === 'player' || intelPct >= 35) ? `${(pSt.army / 1000).toFixed(1)}K` : `~${Math.round(pSt.army / 1000)}K?`;
      const bx = p.cx - 24, by = ly + 5;
      ctx.fillStyle = '#0f172a'; ctx.fillRect(bx, by, 48, 14);
      ctx.fillStyle = nation.color; ctx.fillRect(bx, by, 5, 14);
      ctx.strokeStyle = ctrl === 'player' ? '#fbbf24' : '#e2e8f0'; ctx.lineWidth = 0.9;
      ctx.strokeRect(bx, by, 48, 14);
      ctx.fillStyle = '#f8fafc'; ctx.font = '700 8px IBM Plex Mono';
      ctx.fillText(armyTxt, bx + 26, by + 10);
      if (pSt.fort > 0) {
        ctx.fillStyle = '#cbd5e1'; ctx.font = '700 8px Inter';
        ctx.fillText(`🛡${pSt.fort}`, bx + 56, by + 10);
      }
      if (state.world.militaryDirective.targetProvince === p.id) {
        const r = 13 + Math.sin(animTick * 0.12) * 2.5;
        ctx.strokeStyle = '#fb7185'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(p.cx, ly - 2, r, 0, Math.PI * 2); ctx.stroke();
      }
    } else if (ui.mapMode === 'resources') {
      const es = ECON_STYLE[p.econ] || ECON_STYLE['Tarım'];
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.fillRect(p.cx - 22, ly + 5, 44, 13);
      ctx.fillStyle = '#f8fafc'; ctx.font = '700 8px Inter';
      ctx.fillText(`${es.badge} ${es.label}`, p.cx, ly + 14);
    } else if (ui.mapMode === 'intel' && ctrl !== 'player') {
      ctx.fillStyle = '#ccfbf1'; ctx.font = '700 9px IBM Plex Mono';
      ctx.fillText(`Ağ %${state.espionage.networks[ctrl] || 0}`, p.cx, ly + 13);
    }
  });

  // Sea label rendered in _mapStaticCache

  ctx.restore();
}

export function pointInPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
    if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}

export function renderGeneralStaffBar() {
  document.getElementById('ui-military-directive').textContent = state.world.militaryDirective.text;
  document.getElementById('map-mil-val').textContent = fmtNum(state.macro.militaryPower);
  const orgEl = document.getElementById('map-org-val');
  if (orgEl) {
    const ov = Math.round(state.macro.armyOrg ?? 95);
    orgEl.textContent = `%${ov}`;
    orgEl.className = `font-mono-num ${ov >= 65 ? 'text-emerald-700' : (ov >= 35 ? 'text-amber-700' : 'text-rose-600')}`;
  }
  const milCtrl = document.getElementById('map-mil-controls');
  if (milCtrl) {
    if (ui.mapMode === 'military') milCtrl.classList.remove('hidden');
    else milCtrl.classList.add('hidden');
  }
  const curStance = state.world.militaryDirective.stance || 'defend';
  document.querySelectorAll('.stance-btn').forEach(b => {
    const act = b.dataset.stance === curStance;
    b.className = `stance-btn px-2 py-1 rounded-lg font-bold border cursor-pointer ${
      act ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
    }`;
  });
  const tBadge = document.getElementById('map-target-badge');
  const tpId = state.world.militaryDirective.targetProvince;
  if (tBadge) {
    if (tpId) {
      const tp = PROVINCE_DEFS.find(p => p.id === tpId);
      tBadge.textContent = `🎯 Hedef: ${tp ? tp.name : tpId}`;
      tBadge.classList.remove('hidden');
    } else {
      tBadge.classList.add('hidden');
    }
  }
}

// Vilayet olaylarına yalnızca haritadan müdahale edilir
function renderDisasterBlock(panel) {
  const inProv = ui.mapPanelView === 'province';
  const list = PROVINCE_DEFS.filter(p => state.world.provinces[p.id]?.disaster && state.world.provinces[p.id].controller === 'player' && (!inProv || p.id === ui.selectedProvinceId));
  panel.querySelector('#disaster-block')?.remove();
  if (!list.length) return;
  panel.insertAdjacentHTML('afterbegin', `<div id="disaster-block" style="border:1px solid #be123c;border-radius:10px;padding:8px;margin-bottom:8px;font-size:11px">${list.map(p => `
    <div><b>⚠️ ${p.name}:</b> ${state.world.provinces[p.id].disaster.title}</div>
    ${inProv ? '<button type="button" data-aid="money" style="text-decoration:underline;margin-right:12px">Yardım gönder (20 M$, İstikrar +3)</button><button type="button" data-aid="troops" style="text-decoration:underline">Asker sevk et (1 SP, İstikrar +2)</button>'
      : `<button type="button" data-goto="${p.id}" style="text-decoration:underline">Vilayete git</button>`}`).join('')}</div>`);
  panel.querySelectorAll('[data-goto]').forEach(b => b.addEventListener('click', () => {
    ui.selectedProvinceId = b.dataset.goto;
    ui.mapPanelView = 'province';
    renderMapRightPanel();
  }));
  panel.querySelectorAll('[data-aid]').forEach(b => b.addEventListener('click', () => {
    const money = b.dataset.aid === 'money';
    const key = money ? 'treasury' : 'politicalCapital';
    const cost = money ? 20 : 1;
    if (state.macro[key] < cost) { showToast(money ? 'Hazine yetersiz.' : 'SP yetersiz.', 'rose'); return; }
    state.macro[key] -= cost;
    state.macro.stability = Math.min(100, state.macro.stability + (money ? 3 : 2));
    delete state.world.provinces[ui.selectedProvinceId].disaster;
    showToast('Müdahale edildi.', 'emerald');
    saveState();
    renderAll();
    renderMapRightPanel();
  }));
}

export function renderMapRightPanel() {
  const charLbl = document.getElementById('header-char-label');
  if (charLbl) charLbl.textContent = (state.meta.bio?.name || 'Karakter').split(' ')[0];
  updateHeaderCountryBadge();
  renderGeneralStaffBar();

  const drawer = document.getElementById('map-right-drawer');
  const showBtn = document.getElementById('btn-show-map-drawer');
  if (ui.mapDrawerOpen) { drawer.classList.remove('hidden'); showBtn.classList.add('hidden'); }
  else { drawer.classList.add('hidden'); showBtn.classList.remove('hidden'); }

  if (ui.mapSubTab !== 'diplomacy') ui.mapSubTab = 'diplomacy';
  if (ui.mapMode === 'intel') ui.mapMode = 'political';
  const dipPanel = document.getElementById('panel-diplomacy');
  if (dipPanel) {
    dipPanel.classList.remove('hidden');
    if (ui.mapPanelView === 'province' && ui.selectedProvinceId) {
      renderProvinceDetailPanel(dipPanel);
    } else {
      renderDiplomacyPanel(dipPanel);
    }
    renderDisasterBlock(dipPanel);
  }
  if (window.lucide) window.lucide.createIcons();
}

export function renderProvinceDetailPanel(container) {
  const pDef = PROVINCE_DEFS.find(p => p.id === ui.selectedProvinceId);
  if (!pDef) { ui.mapPanelView = 'country'; renderDiplomacyPanel(container); return; }
  const pSt = state.world.provinces[pDef.id];
  const ctrl = pSt.controller;
  const nation = NATION_DEFS[ctrl];
  const isPlayer = ctrl === 'player';
  const intelPct = isPlayer ? 100 : (state.espionage.networks[ctrl] || 0);
  const atWar = !isPlayer && state.world.nations[ctrl]?.atWar;
  const isMarked = state.world.militaryDirective.targetProvince === pDef.id;
  const sameCountryProvs = PROVINCE_DEFS.filter(p => state.world.provinces[p.id].controller === ctrl);

  container.innerHTML = `
    <div class="flex items-center justify-between gap-2">
      <button id="btn-back-to-country" type="button" class="text-[11px] font-bold text-sky-700 hover:text-sky-900 flex items-center gap-1 cursor-pointer">
        ← ${nation.name} Ülke Bilgisi
      </button>
      <span class="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">Eyalet Detayı</span>
    </div>

    <div class="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          ${getCountryFlagSvg(ctrl, 'w-6 h-4 rounded-sm shadow-sm shrink-0')}
          <div>
            <div class="text-sm font-extrabold text-slate-900">${pDef.name}${isActiveCapital(pDef) ? ' <span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 align-middle ml-1">★ Başkent</span>' : ''}</div>
            <div class="text-[11px] text-slate-500">${nation.fullName}${pDef.mtn ? ' • Dağlık Arazi' : ''}${isPlayer && pDef.owner !== 'player' ? ` • Eski ${NATION_DEFS[pDef.owner]?.name || ''} Toprağı` : ''}</div>
          </div>
        </div>
        <span class="text-[10px] font-bold px-2 py-0.5 rounded bg-sky-100 text-sky-800">${pDef.econ}</span>
      </div>

      <div class="grid grid-cols-3 gap-1.5 text-[11px]">
        <div class="bg-white border border-slate-200 rounded-lg p-2">
          <span class="text-[9.5px] text-slate-500 block">Nüfus</span>
          <strong class="font-mono-num text-slate-900">${fmtDec(pSt.pop, 1)}M</strong>
        </div>
        <div class="bg-white border border-slate-200 rounded-lg p-2">
          <span class="text-[9.5px] text-slate-500 block">Sanayi</span>
          <strong class="font-mono-num text-sky-700">${pSt.ind}/100</strong>
        </div>
        <div class="bg-white border border-slate-200 rounded-lg p-2">
          <span class="text-[9.5px] text-slate-500 block">Tahkimat</span>
          <strong class="font-mono-num text-indigo-700">Sv. ${pSt.fort}/5</strong>
        </div>
        <div class="bg-white border border-slate-200 rounded-lg p-2 col-span-2">
          <span class="text-[9.5px] text-slate-500 block">Garnizon ${!isPlayer && intelPct < 35 ? '(Tahmini)' : ''}</span>
          <strong class="font-mono-num text-slate-900">${formatPowerEstimate(pSt.army, intelPct)}</strong>
        </div>
        <div class="bg-white border border-slate-200 rounded-lg p-2">
          <span class="text-[9.5px] text-slate-500 block">İkmal</span>
          <strong class="font-mono-num text-emerald-700">%${pSt.supply}</strong>
        </div>
      </div>
    </div>

    ${(pSt.captureProgress || 0) > 0 && pSt.captureProgress < 100 ? `
      <div class="bg-sky-50 border border-sky-200 rounded-xl p-2.5 space-y-1.5 text-[11px]">
        <div class="flex items-center justify-between font-bold text-sky-900">
          <span>⚔️ Cephe İşgal İlerlemesi (${pSt.capturer === 'player' ? 'Paladya' : (NATION_DEFS[pSt.capturer]?.name || 'Düşman')})</span>
          <span class="font-mono-num">%${Math.round(pSt.captureProgress)}</span>
        </div>
        <div class="w-full h-1.5 bg-sky-200 rounded-full overflow-hidden">
          <div class="h-full ${pSt.capturer === 'player' ? 'bg-sky-600' : 'bg-rose-600'} rounded-full" style="width:${Math.min(100, Math.round(pSt.captureProgress))}%"></div>
        </div>
      </div>
    ` : ''}

    ${isPlayer && pDef.owner !== 'player' && (pSt.resistance || 0) > 0 ? `
      <div class="bg-rose-50 border border-rose-200 rounded-xl p-2.5 space-y-1.5 text-[11px]">
        <div class="flex items-center justify-between font-bold text-rose-800">
          <span>🔥 İşgal Direnişi (Partizanlık)</span>
          <span class="font-mono-num">%${Math.round(pSt.resistance)}</span>
        </div>
        <div class="w-full h-1.5 bg-rose-200 rounded-full overflow-hidden">
          <div class="h-full bg-rose-600 rounded-full" style="width:${Math.min(100, Math.round(pSt.resistance))}%"></div>
        </div>
        <div class="text-[10px] text-rose-700 leading-snug">
          ${(pSt.army || 0) >= 11000
            ? 'Garnizon yeterli — direniş her ay düşüyor.'
            : 'Garnizon yetersiz (<11.000 asker) — direniş büyüyor! %95’te silahlı isyan çıkar; takviye gönder.'}
        </div>
      </div>
    ` : ''}

    ${isPlayer ? `
      <div class="grid grid-cols-2 gap-1.5 text-[11px]">
        <button id="btn-prov-fortify" type="button" class="bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 py-2 px-2 rounded-lg font-bold cursor-pointer ${pSt.fort >= 5 ? 'opacity-50' : ''}">
          🛡 Tahkimat (60 M$)
        </button>
        <button id="btn-prov-reinforce" type="button" class="bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 py-2 px-2 rounded-lg font-bold cursor-pointer">
          ➕ Takviye (45 M$)
        </button>
      </div>
    ` : `
      <div class="space-y-1.5 text-[11px]">
        ${atWar ? `
          <button id="btn-prov-target" type="button" class="w-full ${isMarked ? 'bg-rose-600 text-white' : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300'} py-2 px-3 rounded-lg font-bold cursor-pointer">
            ${isMarked ? '🎯 Cephe Hedefi Olarak İşaretli (Kaldır)' : '🎯 Bu Eyaleti Cephe Hedefi İşaretle'}
          </button>
        ` : ''}
      </div>
    `}

    <div class="pt-2 border-t border-slate-200 space-y-1">
      <div class="text-[10px] font-bold text-slate-500 uppercase">${nation.name} Eyaletleri (Tek tıkla geçiş)</div>
      <div class="flex flex-wrap gap-1">
        ${sameCountryProvs.map(sp => `
          <button data-jump-prov="${sp.id}" class="jump-prov-btn px-2 py-1 rounded text-[10px] font-semibold border cursor-pointer ${
            sp.id === pDef.id ? 'bg-sky-600 text-white border-sky-600' : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
          }">${sp.capital ? '★ ' : ''}${sp.name}</button>
        `).join('')}
      </div>
    </div>
  `;

  document.getElementById('btn-back-to-country')?.addEventListener('click', () => {
    sfxClick(); ui.mapPanelView = 'country'; renderMapRightPanel();
  });
  document.getElementById('btn-prov-fortify')?.addEventListener('click', () => {
    if (pSt.fort >= 5) { showToast('Tahkimat maksimum seviyede (5).', 'amber'); return; }
    if (state.macro.treasury < 60) { showToast('60 M$ hazine gerekli.', 'rose'); return; }
    sfxClick(); state.macro.treasury -= 60; pSt.fort += 1;
    showToast(`${pDef.name} tahkimatı Seviye ${pSt.fort} oldu.`, 'emerald');
    saveState(); renderAll();
  });
  document.getElementById('btn-prov-reinforce')?.addEventListener('click', () => {
    if ((state.meta.reinforceCountThisTurn || 0) >= 2) { showToast('Ayda en fazla 2 kez takviye emri verilebilir.', 'rose'); return; }
    if (state.macro.treasury < 45) { showToast('45 M$ hazine gerekli.', 'rose'); return; }
    const maxMp = getMaxManpower();
    if (state.macro.militaryPower + getPendingRecruitTotal() >= maxMp) { showToast(`İnsan gücü tavanına (${fmtNum(maxMp)}) ulaşıldı.`, 'rose'); return; }
    sfxClick();
    state.meta.reinforceCountThisTurn = (state.meta.reinforceCountThisTurn || 0) + 1;
    state.macro.treasury -= 45;
    state.macro.militaryPower += 800;
    state.macro.mobilizedReserve = (state.macro.mobilizedReserve || 0) + 800;
    state.world.pendingRecruits.push({ amount: 1700, monthsLeft: 2 });
    pSt.extraWeight = Math.min(1.5, (pSt.extraWeight || 0) + 0.35);
    syncProvinceGarrisonsForNation('player', state.macro.militaryPower);
    showToast(`${pDef.name}: +800 hemen sevk edildi, +1.700 asker 2 ayda eğitimden katılacak.`, 'emerald');
    saveState(); renderAll();
  });
  document.getElementById('btn-prov-target')?.addEventListener('click', () => {
    sfxClick();
    if (isMarked) {
      state.world.militaryDirective.targetProvince = null;
      showToast('Cephe hedef işareti kaldırıldı.', 'sky');
    } else {
      state.world.militaryDirective.targetProvince = pDef.id;
      if (state.world.militaryDirective.stance === 'defend') state.world.militaryDirective.stance = 'limited';
      state.world.militaryDirective.text = `${pDef.name} (${nation.name}) ekseninde harekât`;
      showToast(`${pDef.name} öncelikli cephe hedefi işaretlendi!`, 'amber');
    }
    saveState(); renderMapRightPanel();
  });
  container.querySelectorAll('.jump-prov-btn').forEach(b => {
    b.addEventListener('click', () => {
      sfxClick(); ui.selectedProvinceId = b.dataset.jumpProv; ui.mapPanelView = 'province'; renderMapRightPanel();
    });
  });
}

export function renderDiplomacyPanel(container) {
  const nId = ui.selectedNationId || 'player';
  const pills = Object.values(NATION_DEFS).map(n => `
    <button data-sel-nation="${n.id}" class="sel-nation-btn px-2 py-1 rounded text-[10px] font-bold border transition cursor-pointer ${
      n.id === nId ? 'bg-sky-600 text-white border-sky-600 shadow-sm' : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
    }">${n.name}</button>
  `).join('');

  if (nId === 'player') {
    const myProvs = PROVINCE_DEFS.filter(p => state.world.provinces[p.id].controller === 'player');
    const wars = Object.entries(state.world.nations).filter(([, s]) => s.atWar).map(([id]) => NATION_DEFS[id].name);
    const treaties = Object.entries(state.world.nations).flatMap(([id, s]) => s.treaties.map(t => `${NATION_DEFS[id].name}: ${t}`));
    container.innerHTML = `
      <div class="flex flex-wrap gap-1">${pills}</div>
      <div class="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2 text-slate-800">
        <div class="flex items-center gap-2.5">
          ${getCountryFlagSvg('player', 'w-8 h-5 rounded-sm shadow-sm shrink-0')}
          <div>
            <div class="text-sm font-extrabold text-slate-900">${NATION_DEFS.player.fullName}</div>
            <div class="text-[11px] text-slate-500">${NATION_DEFS.player.regime} • ${myProvs.length} Eyalet</div>
          </div>
        </div>
        <p class="text-[11px] text-slate-600 leading-relaxed">${NATION_DEFS.player.desc}</p>
        <div class="grid grid-cols-2 gap-2 text-[11px]">
          <div class="bg-white border border-slate-200 rounded-lg p-2">
            <span class="text-slate-500 block text-[10px]">Aktif Ordu</span>
            <strong class="font-mono-num text-slate-900">${fmtNum(state.macro.militaryPower)}</strong>
          </div>
          <div class="bg-white border border-slate-200 rounded-lg p-2">
            <span class="text-slate-500 block text-[10px]">Hazine / İtibar</span>
            <strong class="font-mono-num text-emerald-700">${fmtNum(state.macro.treasury)} M$ • ${state.macro.prestige}</strong>
          </div>
        </div>
        <div class="text-[10.5px] text-slate-600 pt-1 border-t border-slate-200 space-y-0.5">
          <div><strong>Savaşlar:</strong> ${wars.length ? wars.join(', ') : 'Barış dönemi'}</div>
          <div><strong>Uluslararası Tehdit:</strong> <span class="font-mono-num font-bold ${(state.world.threat || 0) >= 40 ? 'text-rose-600' : (state.world.threat || 0) >= 20 ? 'text-amber-700' : 'text-emerald-700'}">%${Math.round(state.world.threat || 0)}</span></div>
          ${(state.world.coalition || []).filter(isNationAlive).length ? `<div class="text-rose-700"><strong>🛡 Karşı Koalisyon:</strong> ${state.world.coalition.filter(isNationAlive).map(c => NATION_DEFS[c].name).join(', ')}</div>` : ''}
          ${Object.entries(state.world.nations).filter(([id, s]) => isNationAlive(id) && s.sanctionedPlayer).length ? `<div class="text-amber-800"><strong>🚫 Paladya'ya Ambargo:</strong> ${Object.entries(state.world.nations).filter(([id, s]) => isNationAlive(id) && s.sanctionedPlayer).map(([id]) => NATION_DEFS[id].name).join(', ')}</div>` : ''}
          <div><strong>Anlaşmalar:</strong> ${treaties.length ? treaties.slice(0, 6).join(' • ') : 'Henüz yok'}</div>
        </div>
      </div>
      <div class="space-y-1">
        <div class="text-[10px] font-bold text-slate-500 uppercase">Paladya Eyaletleri (Detay için tıkla)</div>
        <div class="flex flex-wrap gap-1">
          ${myProvs.map(p => { const res = Math.round(state.world.provinces[p.id]?.resistance || 0); return `<button data-open-prov="${p.id}" class="open-prov-btn px-2 py-1 rounded bg-white hover:bg-sky-50 border ${res > 15 ? 'border-rose-300 text-rose-800' : 'border-slate-200 text-slate-700'} text-[10px] font-semibold cursor-pointer">${isActiveCapital(p) ? '★ ' : ''}${p.name}${res > 15 ? ` 🔥%${res}` : ''}</button>`; }).join('')}
        </div>
      </div>
    `;
    container.querySelectorAll('.sel-nation-btn').forEach(b => {
      b.addEventListener('click', () => { sfxClick(); ui.selectedNationId = b.dataset.selNation; ui.mapPanelView = 'country'; renderMapRightPanel(); });
    });
    container.querySelectorAll('.open-prov-btn').forEach(b => {
      b.addEventListener('click', () => { sfxClick(); ui.selectedProvinceId = b.dataset.openProv; ui.mapPanelView = 'province'; renderMapRightPanel(); });
    });
    return;
  }

  const def = NATION_DEFS[nId];
  const st = state.world.nations[nId];
  const intelPct = state.espionage.networks[nId] || 0;
  const has = t => st.treaties.includes(t);

  container.innerHTML = `
    <div class="flex flex-wrap gap-1">${pills}</div>
    <div class="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2 text-slate-800">
      <div class="flex items-start justify-between gap-2">
        <div class="flex items-center gap-2">
          ${getCountryFlagSvg(nId, 'w-7 h-5 rounded-sm shadow-sm shrink-0')}
          <div>
            <div class="text-sm font-extrabold text-slate-900 leading-tight">${def.fullName}</div>
            <div class="text-[10.5px] text-slate-500">${def.leader} • ${def.regime}</div>
          </div>
        </div>
        <span class="font-mono-num text-xs font-bold px-2 py-0.5 rounded-md ${st.relation >= 15 ? 'bg-emerald-100 text-emerald-700' : st.relation <= -15 ? 'bg-rose-100 text-rose-700' : 'bg-slate-200 text-slate-700'}">
          ${st.relation > 0 ? '+' : ''}${st.relation}
        </span>
      </div>
      <p class="text-[11px] text-slate-600 leading-relaxed">${def.desc}</p>
      <div class="grid grid-cols-3 gap-1.5 text-[11px]">
        <div class="bg-white border border-slate-200 rounded-lg p-2">
          <span class="text-slate-500 block text-[9.5px]">Askeri Güç ${intelPct < 35 ? '(Tah.)' : ''}</span>
          <strong class="font-mono-num text-slate-900 text-[10.5px]">${formatPowerEstimate(st.militaryPower, intelPct)}</strong>
        </div>
        <div class="bg-white border border-slate-200 rounded-lg p-2">
          <span class="text-slate-500 block text-[9.5px]">Ekonomi ${intelPct < 35 ? '(Tah.)' : ''}</span>
          <strong class="font-mono-num text-emerald-700 text-[10.5px]">${formatPowerEstimate(st.economyPower, intelPct)}</strong>
        </div>
        <div class="bg-white border border-slate-200 rounded-lg p-2">
          <span class="text-slate-500 block text-[9.5px]">Teknoloji</span>
          <strong class="font-mono-num text-indigo-700 text-[10.5px]">${intelPct >= 35 ? `Sv. ${Math.round(st.tech || 42)}` : `~${Math.max(10, Math.round((st.tech || 42) - 4))}–${Math.min(99, Math.round((st.tech || 42) + 4))}`}</strong>
        </div>
      </div>
      <div class="flex flex-wrap gap-1 text-[10px]">
        ${st.atWar ? '<span class="px-2 py-0.5 rounded bg-rose-600 text-white font-bold">⚔️ SAVAŞ</span>' : ''}
        ${has('trade') ? '<span class="px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 border border-emerald-200 font-semibold">Ticaret</span>' : ''}
        ${has('energy') ? '<span class="px-2 py-0.5 rounded bg-sky-100 text-sky-700 border border-sky-200 font-semibold">Enerji</span>' : ''}
        ${has('arms') ? '<span class="px-2 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 font-semibold">Silah Anlaşması</span>' : ''}
        ${has('nap') ? '<span class="px-2 py-0.5 rounded bg-indigo-100 text-indigo-700 border border-indigo-200 font-semibold">Saldırmazlık</span>' : ''}
        ${has('alliance') ? '<span class="px-2 py-0.5 rounded bg-purple-100 text-purple-700 border border-purple-200 font-semibold">İttifak</span>' : ''}
        ${has('access') ? '<span class="px-2 py-0.5 rounded bg-teal-100 text-teal-700 border border-teal-200 font-semibold">Askeri Geçiş</span>' : ''}
        ${!isNationAlive(nId) ? '<span class="px-2 py-0.5 rounded bg-slate-800 text-white font-bold">İlhak Edildi</span>' : ''}
        ${(state.world.coalition || []).includes(nId) && isNationAlive(nId) ? '<span class="px-2 py-0.5 rounded bg-orange-100 text-orange-800 border border-orange-300 font-bold">🛡 Karşı Koalisyon</span>' : ''}
        ${st.sanctionedPlayer && isNationAlive(nId) ? '<span class="px-2 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-300 font-bold">🚫 Paladya’ya Ambargo</span>' : ''}
        ${st.sanctioned ? '<span class="px-2 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 font-semibold">Bizim Ambargomuz</span>' : ''}
      </div>
    </div>

    <!-- 3-GROUP DIPLOMACY CATALOG -->
    <div class="space-y-2 text-[11px]">
      <div>
        <div class="text-[9.5px] font-extrabold uppercase tracking-wider text-slate-400 mb-1">Ekonomik Diplomasi</div>
        <div class="grid grid-cols-2 gap-1.5">
          <button data-dip="trade" class="dip-act-btn bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 py-1.5 px-2 rounded-lg font-semibold cursor-pointer">${has('trade') ? 'Ticareti Kes' : 'Ticaret Masası'}</button>
          <button data-dip="energy" class="dip-act-btn bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 py-1.5 px-2 rounded-lg font-semibold cursor-pointer">${has('energy') ? 'Enerjiyi Kes' : 'Enerji Hattı'}</button>
          <button data-dip="arms" class="dip-act-btn bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 py-1.5 px-2 rounded-lg font-semibold cursor-pointer">${has('arms') ? 'Silah Satışını Kes' : 'Silah Satışı'}</button>
          <button data-dip="embargo" class="dip-act-btn bg-white hover:bg-amber-50 text-amber-800 border border-amber-300 py-1.5 px-2 rounded-lg font-semibold cursor-pointer">${st.sanctioned ? 'Ambargoyu Kaldır' : 'Ambargo Uygula'}</button>
        </div>
      </div>

      <div>
        <div class="text-[9.5px] font-extrabold uppercase tracking-wider text-slate-400 mb-1">Askeri & Siyasi</div>
        <div class="grid grid-cols-2 gap-1.5">
          <button data-dip="improve" ${(st.improveCooldownUntil || 0) > state.meta.turn ? 'disabled' : ''} class="dip-act-btn ${(st.improveCooldownUntil || 0) > state.meta.turn ? 'bg-stone-100 text-stone-400 border-stone-200 cursor-not-allowed' : 'bg-white hover:bg-slate-100 text-slate-800 border-slate-300 cursor-pointer'} border py-1.5 px-2 rounded-lg font-semibold">${(st.improveCooldownUntil || 0) > state.meta.turn ? `Heyet (${st.improveCooldownUntil - state.meta.turn} ay)` : 'Heyet Gönder (2 SP)'}</button>
          <button data-dip="nap" class="dip-act-btn bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 py-1.5 px-2 rounded-lg font-semibold cursor-pointer">${has('nap') ? 'Paktı Feshet' : 'Saldırmazlık'}</button>
          <button data-dip="alliance" class="dip-act-btn bg-white hover:bg-indigo-50 text-indigo-800 border border-indigo-200 py-1.5 px-2 rounded-lg font-semibold cursor-pointer">${has('alliance') ? 'İttifakı Boz' : 'Askeri İttifak'}</button>
          <button data-dip="access" class="dip-act-btn bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 py-1.5 px-2 rounded-lg font-semibold cursor-pointer">${has('access') ? 'Geçişi Kapat' : 'Askeri Geçiş'}</button>
        </div>
      </div>

      <div>
        <div class="text-[9.5px] font-extrabold uppercase tracking-wider text-slate-400 mb-1">Kriz & Savaş</div>
        <div class="grid grid-cols-2 gap-1.5">
          <button data-dip="ultimatum" class="dip-act-btn bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 py-1.5 px-2 rounded-lg font-bold cursor-pointer">Ültimatom Ver</button>
          <button data-dip="war" class="dip-act-btn ${st.atWar ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-300' : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-300'} border py-1.5 px-2 rounded-lg font-bold cursor-pointer">
            ${st.atWar ? 'Barış Konferansı' : 'Savaş İlan Et (8 SP)'}
          </button>
        </div>
      </div>
    </div>

    <button id="btn-chat-with-nation" class="w-full bg-sky-600 hover:bg-sky-500 text-white py-2 rounded-lg text-xs font-extrabold cursor-pointer shadow-sm">
      💬 ${def.leader} ile Görüş
    </button>
  `;

  container.querySelectorAll('.sel-nation-btn').forEach(b => {
    b.addEventListener('click', () => { sfxClick(); ui.selectedNationId = b.dataset.selNation; ui.mapPanelView = 'country'; renderMapRightPanel(); });
  });
  container.querySelectorAll('.dip-act-btn').forEach(b => {
    b.addEventListener('click', () => handleDiplomaticAction(nId, b.dataset.dip));
  });
  document.getElementById('btn-chat-with-nation').addEventListener('click', () => {
    sfxClick(); ui.activeTreatyNegotiation = null; ui.chatOpen = true; ui.chatChannel = 'diplomat'; ui.chatTargetNation = nId; renderChat();
  });
}

/* ---------- AI-DRIVEN TREATY IMPACT ENGINE (STRICT MIN/MAX GUARDRAILS) ---------- */
export function finalizeTreaty(nId, treatyType, negotiationContext = null) {
  const st = state.world.nations[nId];
  const name = NATION_DEFS[nId].fullName;
  const label = TREATY_LABELS[treatyType] || treatyType;
  const date = formatDate(state.meta.year, state.meta.month);
  if (st.treaties.includes(treatyType)) return;
  st.treaties.push(treatyType);

  let allowCashBonus = true;
  if (treatyType === 'arms') {
    allowCashBonus = state.meta.turn >= (st.armsCooldownUntil || 0);
    if (allowCashBonus) st.armsCooldownUntil = state.meta.turn + 18;
  }

  if (!Array.isArray(state.world.pendingTurnTreaties)) state.world.pendingTurnTreaties = [];
  state.world.pendingTurnTreaties.push({
    nationId: nId,
    nationName: name,
    type: treatyType,
    label,
    summary: String(negotiationContext?.agreedSummary || '').slice(0, 180),
    cashCost: Number(negotiationContext?.agreedCashCost || 0),
    date
  });
  pushEvent(date, `${name} ile ${label} imzalandı.`);
  showToast(`${name} ile ${label} imzalandı — etkiler hesaplanıyor...`, 'sky');
  evaluateAITreatyEffects(nId, treatyType, allowCashBonus, negotiationContext);
}

export function escNeg(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function applyNegotiationOutcome(m, outcome) {
  const { nationId: nId, action } = m;
  const def = NATION_DEFS[nId];
  const st = state.world.nations[nId];
  const date = formatDate(state.meta.year, state.meta.month);
  const relD = clamp(Math.round(Number(outcome.relationDelta) || 0), -20, 20);
  st.relation = clamp(st.relation + relD, -100, 100);
  m.lastRelDelta = relD;
  m.lastGrantTerritory = Boolean(outcome.grantTerritory && m.demandedProvs.length);

  if (outcome.decision === 'accept') {
    sfxVotePass();
    m.status = 'accepted';
    const transcript = m.history.slice(-6).map(h => `${h.role === 'player' ? 'Paladya' : def.leader}: ${h.text}`).join('\n');
    const negCtx = {
      agreedSummary: outcome.agreedSummary || m.counterDemand || m.clauses.join(', '),
      agreedCashCost: Math.max(0, Math.round(Number(outcome.agreedCashCost ?? m.counterCashCost ?? 0))),
      transcript
    };
    if (action === 'peace') {
      st.atWar = false;
      st.truceUntilTurn = state.meta.turn + 24;
      st.relation = Math.max(st.relation, -25);
      if (state.world.militaryDirective.targetNation === nId) state.world.militaryDirective.targetProvince = null;
      if (m.lastGrantTerritory) {
        m.demandedProvs.forEach(dp => { if (state.world.provinces[dp.id]) state.world.provinces[dp.id].controller = 'player'; });
      }
      const td = clamp(Math.round(Number(outcome.treasuryDelta) || 0), -50, 200);
      if (td !== 0) state.macro.treasury = Math.round(state.macro.treasury + td);
      if (!Array.isArray(state.world.pendingTurnTreaties)) state.world.pendingTurnTreaties = [];
      state.world.pendingTurnTreaties.push({ nationId: nId, nationName: def.fullName, type: 'peace', label: 'Barış Antlaşması', summary: String(negCtx.agreedSummary || '').slice(0, 180), cashCost: 0, date });
      pushEvent(date, `${def.fullName} ile Barış Antlaşması imzalandı.`);
    } else if (action === 'ultimatum') {
      state.macro.prestige = clamp(state.macro.prestige + 6, 0, 100);
      if (!Array.isArray(state.world.pendingTurnTreaties)) state.world.pendingTurnTreaties = [];
      state.world.pendingTurnTreaties.push({ nationId: nId, nationName: def.fullName, type: 'ultimatum', label: 'Ültimatom Kabulü', summary: String(negCtx.agreedSummary || '').slice(0, 180), cashCost: 0, date });
      pushEvent(date, `${def.fullName}, Paladya ültimatomuna boyun eğdi!`);
    } else {
      finalizeTreaty(nId, action, negCtx);
    }
  } else if (outcome.decision === 'reject') {
    sfxAlert();
    m.status = 'rejected';
    if (action === 'ultimatum') {
      st.hadUltimatum = true;
      pushEvent(date, `${def.fullName}, Paladya ültimatomunu reddetti!`);
      const bold = nId === 'ostovya' || nId === 'kaldor' || st.militaryPower >= state.macro.militaryPower * 0.90;
      if (isNationAlive(nId) && !st.atWar && !inTruce(nId) && bold && st.relation <= -40 && Math.random() < 0.30) {
        st.atWar = true; st.treaties = []; st.relation = -100;
        syncProvinceGarrisonsForNation('player', state.macro.militaryPower);
        pushEvent(date, `${def.fullName}, Paladya'nın ültimatomuna savaş ilan ederek karşılık verdi!`);
        showToast(`${def.name} ültimatomu savaş ilanı ile yanıtladı!`, 'rose');
        m.history.push({ role: 'leader', text: 'Ültimatomunuzu savaş sebebi sayıyor, sınır birliklerimize taarruz emri veriyoruz!' });
      }
    } else {
      pushEvent(date, `${def.fullName}, ${NEG_META[action]?.title || action} teklifini reddetti.`);
    }
  } else {
    sfxClick();
    m.status = 'counter';
    m.round = Math.min(4, m.round + 1);
    m.counterDemand = String(outcome.counterDemand || 'Karşılıklı taviz ve somut güvence talep ediyoruz.').slice(0, 260);
    m.counterCashCost = clamp(Math.round(Number(outcome.cashCost) || 0), 0, 50);
  }

  document.getElementById('neg-subtitle').textContent = `${def.leader} • ${def.regime} • İlişki: ${st.relation > 0 ? '+' : ''}${st.relation}`;
  saveState();
  renderAll();
  renderNegotiationModal();
}

export function renderNegotiationModal() {
  const m = ui.activeNegModal;
  if (!m) return;
  const def = NATION_DEFS[m.nationId];
  const st = state.world.nations[m.nationId];
  const meta = NEG_META[m.action] || NEG_META.trade;
  const enemyProvs = m.action === 'peace' ? PROVINCE_DEFS.filter(p => state.world.provinces[p.id].controller === m.nationId) : [];
  const body = document.getElementById('neg-body');

  const statusBadge = m.status === 'accepted'
    ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300">✅ Anlaşma İmzalandı</span>`
    : m.status === 'rejected'
      ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-100 text-rose-800 border border-rose-300">❌ Masa Dağıldı</span>`
      : m.status === 'counter'
        ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-800 border border-amber-300">Tur ${m.round}/4 • Karşı Şart Masada</span>`
        : `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-sky-100 text-sky-800 border border-sky-300">Tur 1/4 • Teklif Hazırlığı</span>`;

  const liveNegBubble = m.pending ? `
    <div class="mr-6 bg-slate-50 border border-sky-200 rounded-xl px-3 py-2 text-slate-800">
      <div class="text-[10px] font-extrabold text-sky-700 mb-0.5">${escNeg(def.leader)} (${escNeg(def.name)})</div>
      <div id="neg-stream-live" class="leading-relaxed">${m.liveText ? escNeg(m.liveText).replace(/\n/g, '<br>') : '<span class="text-slate-400 italic">Yanıt hazırlanıyor...</span>'}</div>
    </div>` : '';
  const historyHtml = m.history.length ? `
    <div id="neg-history" class="space-y-2 max-h-48 overflow-y-auto pr-1">
      ${m.history.map(h => h.role === 'player'
        ? `<div class="ml-6 bg-sky-50 border border-sky-200 rounded-xl px-3 py-2 text-sky-950"><div class="text-[10px] font-extrabold text-sky-700 mb-0.5">Paladya Heyeti</div><div class="leading-relaxed">${escNeg(h.text)}</div></div>`
        : `<div class="mr-6 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800"><div class="text-[10px] font-extrabold text-slate-600 mb-0.5">${escNeg(def.leader)} (${escNeg(def.name)})</div><div class="leading-relaxed">${escNeg(h.text)}</div></div>`
      ).join('')}
      ${liveNegBubble}
    </div>
  ` : `
    <div class="bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-700 leading-relaxed">
      <strong>${escNeg(def.leader)}:</strong> "Sayın Başkan, ${escNeg(meta.title.toLowerCase())} için teklifinizi dinliyoruz. Ancak masaya koyduğunuz her maddenin karşılığında ülkemizin çıkarlarını da gözetmemiz gerekecek."
    </div>
  `;

  let actionArea = '';
  if (m.status === 'open') {
    actionArea = `
      <div class="space-y-1.5">
        <div class="text-[10px] font-bold uppercase text-slate-500">Anlaşma Maddeleri</div>
        ${meta.clauses.map((c, i) => `
          <label class="flex items-center gap-2 bg-white border border-slate-200 hover:border-sky-300 rounded-lg px-2.5 py-2 cursor-pointer">
            <input type="checkbox" class="neg-clause-chk accent-sky-600" value="${escNeg(c)}" ${i === 0 ? 'checked' : ''} />
            <span class="text-slate-800 font-medium">${escNeg(c)}</span>
          </label>
        `).join('')}
      </div>
      ${enemyProvs.length ? `
        <div class="space-y-1.5">
          <div class="text-[10px] font-bold uppercase text-rose-600">Toprak Talebi (Opsiyonel — Zorlaştırır)</div>
          <div class="flex flex-wrap gap-1.5">
            ${enemyProvs.map(ep => `
              <label class="inline-flex items-center gap-1.5 bg-rose-50/70 border border-rose-200 rounded-lg px-2 py-1 cursor-pointer text-[11px]">
                <input type="checkbox" class="neg-prov-chk accent-rose-600" value="${ep.id}" data-name="${escNeg(ep.name)}" />
                <span class="font-semibold text-rose-900">${escNeg(ep.name)}</span>
              </label>
            `).join('')}
          </div>
        </div>
      ` : ''}
      <div class="space-y-1">
        <label for="neg-custom-note" class="text-[10px] font-bold uppercase text-slate-500">Ek Diplomatik Mesaj / Teklifiniz</label>
        <textarea id="neg-custom-note" rows="2" placeholder="Örn: Karşılıklı güven için 5 yıllık sabit fiyat garantisi sunuyoruz..." class="w-full bg-white border border-slate-300 focus:border-sky-500 rounded-lg p-2 text-xs text-slate-800 outline-none"></textarea>
      </div>
      ${m.lastError ? `<div class="rounded-lg bg-rose-50 border border-rose-200 text-rose-800 px-3 py-2 text-[11px] font-semibold">${escNeg(m.lastError)}</div>` : ''}
      <div class="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
        <button id="btn-neg-cancel" type="button" class="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 font-bold hover:bg-slate-100 cursor-pointer">Kapat</button>
        <button id="btn-neg-submit" type="button" ${m.pending ? 'disabled' : ''} class="px-4 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white font-extrabold cursor-pointer shadow-sm">${m.pending ? 'Heyet değerlendiriyor...' : 'Teklifi Masaya Koy'}</button>
      </div>
    `;
  } else if (m.status === 'counter') {
    actionArea = `
      <div class="rounded-xl bg-amber-50 border border-amber-300 p-3 space-y-1.5">
        <div class="flex items-center justify-between gap-2">
          <span class="text-[10px] font-extrabold uppercase tracking-wide text-amber-800">Karşı Tarafın Şartı</span>
          ${m.counterCashCost > 0 ? `<span class="text-[10px] font-mono-num font-extrabold bg-amber-200/80 text-amber-950 px-1.5 py-0.5 rounded">Peşin Talep: -${m.counterCashCost} M$</span>` : ''}
        </div>
        <div class="text-amber-950 font-semibold leading-relaxed">${escNeg(m.counterDemand)}</div>
      </div>
      <div class="space-y-1">
        <label for="neg-counter-input" class="text-[10px] font-bold uppercase text-slate-500">Pazarlık Yanıtın / Karşı Teklifin</label>
        <textarea id="neg-counter-input" rows="2" placeholder="Örn: Bu tutar yüksek; yarı peşin ödeyelim, karşılığında liman geçişinde kolaylık sağlayalım..." class="w-full bg-white border border-slate-300 focus:border-amber-500 rounded-lg p-2 text-xs text-slate-800 outline-none">${escNeg(m.draftInput || '')}</textarea>
      </div>
      ${m.lastError ? `<div class="rounded-lg bg-rose-50 border border-rose-200 text-rose-800 px-3 py-2 text-[11px] font-semibold">${escNeg(m.lastError)}</div>` : ''}
      <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
        <button id="btn-neg-cancel" type="button" class="px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-600 font-bold hover:bg-slate-100 cursor-pointer">Masadan Kalk</button>
        <div class="flex items-center gap-1.5">
          <button id="btn-neg-accept-counter" type="button" ${m.pending ? 'disabled' : ''} class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-extrabold cursor-pointer shadow-sm">Şartı Kabul Et &amp; İmzala</button>
          <button id="btn-neg-submit" type="button" ${m.pending ? 'disabled' : ''} class="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-60 text-white font-extrabold cursor-pointer shadow-sm">${m.pending ? 'Müzakere sürüyor...' : 'Pazarlık Yap'}</button>
        </div>
      </div>
    `;
  } else {
    const ok = m.status === 'accepted';
    actionArea = `
      <div id="neg-result-box" class="rounded-xl p-3 border text-xs space-y-1 ${ok ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'}">
        <div class="font-extrabold">${ok ? '✅ Uzlaşma Sağlandı — Anlaşma İmzalandı' : '❌ Müzakere Başarısız — Teklif Reddedildi'}</div>
        <div class="text-[11px] opacity-90">${ok ? 'Pazarlıkta uzlaşılan şartlar doğrultusunda anlaşma yürürlüğe girdi ve etkileri hesaplanıyor.' : 'Karşı taraf masadan kalktı. İlişkileri güçlendirip veya farklı tavizlerle daha sonra yeniden deneyebilirsin.'}</div>
        <div class="text-[10px] font-mono-num opacity-80">İlişki: ${m.lastRelDelta >= 0 ? '+' : ''}${m.lastRelDelta}${m.lastGrantTerritory ? ' • Toprak devri onaylandı' : ''}</div>
      </div>
      <div class="flex items-center justify-end pt-2 border-t border-slate-200">
        <button id="btn-neg-cancel" type="button" class="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-extrabold cursor-pointer">Kapat</button>
      </div>
    `;
  }

  body.innerHTML = `
    <div class="flex items-center justify-between gap-2 pb-1 border-b border-slate-100">
      <span class="text-[10px] font-bold text-slate-500">İlişki: ${st.relation > 0 ? '+' : ''}${st.relation} • Güç: ~${fmtNum(st.militaryPower)}</span>
      ${statusBadge}
    </div>
    ${historyHtml}
    ${actionArea}
  `;

  const histEl = document.getElementById('neg-history');
  if (histEl) histEl.scrollTop = histEl.scrollHeight;

  document.getElementById('btn-neg-cancel')?.addEventListener('click', () => {
    document.getElementById('modal-negotiation').classList.add('hidden');
    ui.activeNegModal = null;
  });
  document.getElementById('btn-neg-submit')?.addEventListener('click', () => submitNegotiationOffer());
  document.getElementById('btn-neg-accept-counter')?.addEventListener('click', () => {
    if (!ui.activeNegModal || ui.activeNegModal.pending) return;
    const acceptMsg = `Karşı şartınızı (${m.counterDemand}) kabul ediyoruz. Anlaşmayı imzalayalım.`;
    m.history.push({ role: 'player', text: acceptMsg });
    m.history.push({ role: 'leader', text: 'Makul bir uzlaşıya vardık Sayın Başkan. Heyetlerimiz imzaları atıyor.' });
    applyNegotiationOutcome(m, {
      decision: 'accept',
      relationDelta: 5,
      agreedSummary: `${m.clauses.join(', ')}; kabul edilen karşı şart: ${m.counterDemand}`,
      agreedCashCost: m.counterCashCost || 0,
      treasuryDelta: m.action === 'peace' && m.clauses.some(c => c.includes('120')) ? 120 : 0,
      grantTerritory: false
    });
  });
}

export function openNegotiationModal(nId, action) {
  if (resumeParked(nId, action)) return;
  const def = NATION_DEFS[nId];
  const st = state.world.nations[nId];
  const meta = NEG_META[action] || NEG_META.trade;
  ui.activeNegModal = {
    nationId: nId,
    action,
    pending: false,
    round: 1,
    status: 'open',
    history: [],
    counterDemand: null,
    counterCashCost: 0,
    clauses: [],
    demandedProvs: [],
    lastRelDelta: 0,
    lastGrantTerritory: false,
    lastError: '',
    draftInput: ''
  };

  document.getElementById('neg-flag-svg').innerHTML = getCountryFlagSvg(nId, 'w-8 h-5 rounded-sm shadow-sm shrink-0');
  document.getElementById('neg-title').textContent = `${def.name} • ${meta.title}`;
  document.getElementById('neg-subtitle').textContent = `${def.leader} • ${def.regime} • İlişki: ${st.relation > 0 ? '+' : ''}${st.relation}`;
  renderNegotiationModal();
  document.getElementById('modal-negotiation').classList.remove('hidden');
}

export function handleDiplomaticAction(nId, action) {
  const st = state.world.nations[nId];
  const def = NATION_DEFS[nId];
  const date = formatDate(state.meta.year, state.meta.month);

  if (action === 'improve') {
    if ((st.improveCooldownUntil || 0) > state.meta.turn) { showToast(`${def.name} heyeti için ${st.improveCooldownUntil - state.meta.turn} ay beklemelisin.`, 'amber'); return; }
    if (state.macro.politicalCapital < 2) { showToast('2 SP gerekli.', 'rose'); return; }
    sfxClick(); state.macro.politicalCapital -= 2; st.relation = clamp(st.relation + 8, -100, 100);
    st.improveCooldownUntil = state.meta.turn + 2;
    showToast(`${def.name} ile diplomatik heyet görüşmesi olumlu geçti (+8).`, 'emerald');
    saveState(); renderAll(); return;
  }
  if (action === 'embargo') {
    sfxClick();
    st.sanctioned = !st.sanctioned;
    st.relation = clamp(st.relation + (st.sanctioned ? -18 : 8), -100, 100);
    if (st.sanctioned) st.treaties = st.treaties.filter(t => t !== 'trade');
    pushEvent(date, st.sanctioned ? `${def.fullName} devletine ekonomik ambargo uygulandı.` : `${def.fullName} üzerindeki ambargo kaldırıldı.`);
    showToast(st.sanctioned ? `${def.name} için ambargo yürürlükte.` : 'Ambargo kaldırıldı.', 'amber');
    saveState(); renderAll(); return;
  }
  if (['trade', 'energy', 'arms', 'nap', 'alliance', 'access'].includes(action)) {
    if (st.treaties.includes(action)) {
      st.treaties = st.treaties.filter(t => t !== action);
      st.relation = clamp(st.relation - 12, -100, 100);
      showToast('Anlaşma feshedildi.', 'amber');
      saveState(); renderAll(); return;
    }
    if (st.atWar) { showToast('Savaş halindeyken önce Barış Konferansı açmalısın.', 'rose'); return; }
    if (action === 'energy' && !['ostovya', 'sarmatya'].includes(nId)) { showToast('Sadece Ostovya veya Sarmatya enerji ihraç eder.', 'sky'); return; }
    sfxClick();
    if (state.meta.tutorial?.active && nId === 'sarmatya' && action === 'energy' && !st.treaties.includes('energy')) {
      st.treaties.push('energy');
      st.relation = Math.min(100, st.relation + 8);
      state.macro.inflation = Number(Math.max(0, state.macro.inflation - 1.5).toFixed(1));
      [['serona', -6], ['cerpi', -4]].forEach(([id, d]) => { state.world.nations[id].relation += d; });
      showToast('Sarmatya petrol sözü verdi. Serona ve Cerpi bundan hoşlanmadı.', 'emerald');
      saveState(); renderAll(); renderMapRightPanel();
      return;
    }
    const need = { trade: -10, nap: -25, alliance: 40, energy: 0 }[action];
    if (need !== undefined && st.relation < need) { showToast(`Bu anlaşma için ilişki en az ${need} olmalı (şu an ${st.relation}).`, 'rose'); return; }
    openNegotiationModal(nId, action);
    return;
  }
  if (action === 'ultimatum') {
    sfxClick();
    openNegotiationModal(nId, 'ultimatum');
    return;
  }
  if (action === 'war') {
    if (st.atWar) {
      sfxClick();
      openNegotiationModal(nId, 'peace');
    } else {
      if (state.meta.turn < (st.truceUntilTurn || 0)) {
        showToast(`${def.name} ile ateşkes yürürlükte (${st.truceUntilTurn - state.meta.turn} ay kaldı).`, 'amber');
        return;
      }
      if (state.macro.politicalCapital < 8) { showToast('8 SP gerekli.', 'rose'); return; }
      sfxAlert(); state.macro.politicalCapital -= 8; st.atWar = true; st.treaties = []; st.relation = -100;
      state.macro.prestige = clamp(state.macro.prestige - 12, 5, 100);
      state.world.militaryDirective = { text: `${def.name} cephesinde sınırlı taarruz`, targetNation: nId, targetProvince: null, stance: 'limited' };
      pushEvent(date, `Paladya, ${def.fullName} devletine savaş ilan etti!`); showToast('Savaş başladı!', 'rose');
      triggerGeopoliticalBacklash(nId, 'war', date);
      saveState(); renderAll();
    }
  }
}

export function renderEspionagePanel(container) {
  const targetId = ui.selectedNationId === 'player' ? 'ostovya' : ui.selectedNationId;
  const netPct = state.espionage.networks[targetId] || 0;
  const ciPct = Math.round(state.espionage.counterIntel ?? 42);
  const ciBanner = `
    <div class="bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-[11px] space-y-1">
      <div class="flex justify-between items-center">
        <strong class="text-[#2c2117]">Karşı İstihbarat (İç Güvenlik)</strong>
        <span class="font-mono-num font-bold ${ciPct >= 60 ? 'text-emerald-700' : (ciPct < 36 ? 'text-rose-700' : 'text-amber-700')}">%${ciPct}</span>
      </div>
      <div class="w-full h-1.5 bg-stone-200 rounded-full overflow-hidden"><div class="h-full ${ciPct >= 60 ? 'bg-emerald-600' : (ciPct < 36 ? 'bg-rose-600' : 'bg-amber-600')}" style="width:${ciPct}%"></div></div>
      <div class="text-[10px] text-[#6b563f]">${ciPct >= 60 ? 'Yabancı casus ağlarına karşı tam koruma.' : (ciPct < 36 ? 'Sızıntı riski yüksek! Bir ajanı İç Güvenliğe ata.' : 'Standart koruma.')}</div>
    </div>`;
  const opsHtml = ciBanner + state.espionage.operatives.map(op => {
    const burnedLeft = Math.max(0, (op.burnedUntilTurn || 0) - state.meta.turn);
    const opts = `<option value="home_counter" ${op.assignedNation === 'home_counter' ? 'selected' : ''}>🛡 Karşı İstihbarat (İç Güvenlik)</option>` + Object.values(NATION_DEFS).filter(n => n.id !== 'player').map(n => `<option value="${n.id}" ${op.assignedNation === n.id ? 'selected' : ''}>${n.name} (Ağ: %${state.espionage.networks[n.id]||0})</option>`).join('');
    return `
      <div class="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-1 text-[11px]">
        <div class="flex justify-between"><strong class="text-teal-700">${op.name}</strong><span class="text-slate-500">${burnedLeft > 0 ? `Deşifre (${burnedLeft} ay)` : op.specialty}</span></div>
        <select data-op-assign="${op.id}" ${burnedLeft > 0 ? 'disabled' : ''} class="op-assign-sel w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-[11px] text-slate-800 ${burnedLeft > 0 ? 'opacity-60 cursor-not-allowed' : ''}">
          <option value="">Boşta</option>${opts}
        </select>
      </div>
    `;
  }).join('');

  const upgHtml = ESPIONAGE_UPGRADES.map(u => {
    const owned = state.espionage.upgrades.includes(u.id);
    return `
      <div class="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-lg p-2 text-[11px]">
        <div><div class="font-bold text-slate-800">${u.name}</div><div class="text-[10px] text-slate-500">${u.desc}</div></div>
        <button data-esp-upg="${u.id}" ${owned ? 'disabled' : ''} class="esp-upg-btn shrink-0 ml-2 px-2 py-1 rounded-md font-bold ${owned ? 'bg-emerald-100 text-emerald-700' : 'bg-sky-100 hover:bg-sky-200 text-sky-700 cursor-pointer'}">${owned ? 'Kuruldu' : `${u.cost} M$`}</button>
      </div>
    `;
  }).join('');

  container.innerHTML = `
    <div class="space-y-1.5">${opsHtml}</div>
    <div class="bg-slate-50 border border-teal-200 rounded-xl p-2.5 space-y-1.5 text-[11px] text-slate-800">
      <div class="flex justify-between"><strong>Hedef: ${NATION_DEFS[targetId].name}</strong><span class="font-mono-num text-teal-700 font-bold">Ağ: %${netPct}</span></div>
      <button data-esp-op="steal_intel" class="esp-op-btn w-full bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 py-1.5 rounded-lg font-semibold cursor-pointer">Veri Sızdır (≥ %40 • 2 Ay)</button>
      <button data-esp-op="fund_opp" class="esp-op-btn w-full bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 py-1.5 rounded-lg font-semibold cursor-pointer">Muhalefeti Fonla (≥ %50 • 3 Ay)</button>
      <button data-esp-op="steal_tech" class="esp-op-btn w-full bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 py-1.5 rounded-lg font-semibold cursor-pointer">Teknoloji Çalma (≥ %55 • 3 Ay)</button>
      <button data-esp-op="sabotage" class="esp-op-btn w-full bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 py-1.5 rounded-lg font-semibold cursor-pointer">Ekonomi Sabotajı (≥ %60 • 4 Ay)</button>
      ${state.espionage.activeOps.length ? `<div class="text-[10px] text-amber-700 font-semibold pt-1">Aktif: ${state.espionage.activeOps.map(o => `${o.label} (${o.monthsLeft} ay)`).join(', ')}</div>` : ''}
    </div>
    <div class="space-y-1.5">${upgHtml}</div>
  `;

  container.querySelectorAll('.op-assign-sel').forEach(sel => {
    sel.addEventListener('change', () => {
      const op = state.espionage.operatives.find(o => o.id === sel.dataset.opAssign);
      if (op) { op.assignedNation = sel.value || null; op.status = sel.value ? 'network' : 'idle'; saveState(); }
    });
  });
  container.querySelectorAll('.esp-upg-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const u = ESPIONAGE_UPGRADES.find(x => x.id === btn.dataset.espUpg);
      if (!u || state.espionage.upgrades.includes(u.id)) return;
      if (state.macro.treasury < u.cost) { showToast('Yeterli hazine yok!', 'rose'); return; }
      sfxClick(); state.macro.treasury -= u.cost; state.espionage.upgrades.push(u.id); saveState(); renderAll();
    });
  });
  container.querySelectorAll('.esp-op-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const type = btn.dataset.espOp;
      const req = type === 'steal_intel' ? 40 : type === 'fund_opp' ? 50 : type === 'steal_tech' ? 55 : 60;
      const months = type === 'steal_intel' ? 2 : (type === 'fund_opp' || type === 'steal_tech') ? 3 : 4;
      const label = type === 'steal_intel' ? 'Veri Sızdırma' : type === 'fund_opp' ? 'Muhalefeti Fonlama' : type === 'steal_tech' ? 'Teknoloji Çalma' : 'Ekonomi Sabotajı';
      if (netPct < req) { showToast(`En az %${req} Ağ Gücü gerekli!`, 'rose'); return; }
      const freeOp = state.espionage.operatives.find(o => o.assignedNation === targetId && o.status === 'network');
      if (!freeOp) { showToast(`Önce bir ajanı ${NATION_DEFS[targetId].name} ülkesine ata!`, 'rose'); return; }
      sfxClick(); freeOp.status = 'mission'; state.espionage.networks[targetId] = Math.max(10, netPct - 25);
      state.espionage.activeOps.push({ type, label, nationId: targetId, operativeId: freeOp.id, monthsLeft: months });
      saveState(); showToast(`"${label}" operasyonu başladı.`, 'amber'); renderAll();
    });
  });
}

/* =========================================================================
   9. AI CHAT ENGINE (ADVISOR, PARLIAMENT LOBBY, TREATY NEGOTIATION, MILITARY)
   ========================================================================= */
