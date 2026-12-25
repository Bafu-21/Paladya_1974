/**
 * PALADYA 1974 — 3B Meclis Sahnesi (Three.js r128) ve Yasa / Koalisyon Arayüzü
 */

import {
  POLICY_DEFS
} from '../data/policies.js';
import {
  PARTY_DEFS
} from '../data/factions.js';
import {
  MONTHS_SHORT,
  PERF_CFG,
  addPromiseToLedger,
  clamp,
  fmtDec,
  formatDate,
  saveState,
  state,
  ui
} from '../engine/state.js';
import {
  computePolicyProjectedImpacts,
  estimateBillVotes,
  getMonthsUntilElection,
  getPolicyBudgetImpact,
  getPolicyDisplayValue
} from '../engine/simulation.js';
import {
  ensureAIOpeningMessage,
  escapeHtml
} from '../engine/ai-client.js';
import {
  renderAll,
  sfxClick,
  showToast
} from '../main.js';

export function openCoalitionModal() {
  const pc = state.parliament?.pendingCoalition;
  if (!pc) return;
  const overlay = document.getElementById('palace-object-overlay');
  const card = document.getElementById('palace-object-card');
  if (!overlay || !card) return;
  card.className = 'anim-pop parchment-card rounded-2xl max-w-lg w-full max-h-[86vh] flex flex-col overflow-hidden text-xs';
  const partners = [
    { id: 'lib', name: 'Liberal İttifak (LİB)', seats: pc.lib, total: pc.krpSeats + pc.lib, desc: 'Piyasa dostu kabine şartı: Vergi/sanayi reformlarına destek verir, hazineden -15M$ teşvik ister.' },
    { id: 'mbc', name: 'Milli Birlik Cephesi (MBC)', seats: pc.mbc, total: pc.krpSeats + pc.mbc, desc: 'Milli güvenlik & Cerpi/sınır hassasiyeti şartı: İstikrar +4, liberaller -4 memnuniyet.' },
    { id: 'abp', name: 'Ahd-i Birlik Partisi (ABP)', seats: pc.abp, total: pc.krpSeats + pc.abp, desc: 'İnanç ve geleneksel değerler şartı: Dindarlar +6 memnuniyet, seküler/liberaller -4.' },
    { id: 'hsb', name: 'Halkın Sosyalist Birliği (HSB)', seats: pc.hsb, total: pc.krpSeats + pc.hsb, desc: 'Sosyal devlet şartı: Yoksul & sendika desteği +5, hazineden -18M$ sosyal paket ister.' }
  ];
  card.innerHTML = `
    <div class="px-4 py-3 border-b border-[#dfd2bc] bg-[#efe5d0]/70 flex items-center justify-between">
      <div>
        <div class="text-[10px] font-bold uppercase tracking-wider text-rose-800">GENEL SEÇİM SONRASI • ${pc.date}</div>
        <h3 class="font-display text-base font-bold text-[#2c2117]">Koalisyon Pazarlığı (${pc.krpSeats}/200 Sandalye)</h3>
      </div>
    </div>
    <div class="p-4 space-y-2.5 overflow-y-auto text-[#3e2f20]">
      <p class="text-[11.5px] leading-relaxed">KRP tek başına 101 çoğunluğa ulaşamadı. Yeni dönemi güvenceye almak için bir koalisyon ortağı seç veya azınlık hükümeti kur:</p>
      ${partners.map(pt => `
        <button type="button" data-coal-partner="${pt.id}" class="coal-pick-btn w-full text-left p-3 rounded-xl border border-[#d6c29f] bg-white/80 hover:bg-amber-50 transition cursor-pointer space-y-1">
          <div class="flex justify-between items-center">
            <strong class="text-[#2c2117]">${pt.name}</strong>
            <span class="font-mono-num text-[11px] font-bold ${pt.total >= 101 ? 'text-emerald-700' : 'text-amber-700'}">Toplam ${pt.total}/200</span>
          </div>
          <div class="text-[10.5px] text-[#6b563f]">${pt.desc}</div>
        </button>
      `).join('')}
      ${pc.krpSeats >= 80 ? `
        <button type="button" data-coal-partner="minority" class="coal-pick-btn w-full text-left p-2.5 rounded-xl border border-stone-300 bg-stone-100/80 hover:bg-stone-200/70 transition cursor-pointer">
          <strong class="text-stone-800">Azınlık Hükümeti ile Devam Et</strong>
          <span class="block text-[10px] text-stone-600">Taviz yok, ancak Meclis'ten yasa geçirmek için her oylamada kulis gerekecek.</span>
        </button>` : ''}
    </div>
  `;
  overlay.classList.remove('hidden');
  card.querySelectorAll('.coal-pick-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      sfxClick();
      const pid = btn.dataset.coalPartner;
      if (pid !== 'minority') {
        state.parliament.coalitionPartner = pid;
        state.parliament.parties[pid].relation = clamp(Math.max(74, state.parliament.parties[pid].relation + 22), 0, 100);
        if (pid === 'lib') state.macro.treasury = Number((state.macro.treasury - 15).toFixed(1));
        if (pid === 'mbc') { state.macro.stability = clamp(state.macro.stability + 4, 5, 100); if (state.voters.liberals) state.voters.liberals.happiness = clamp(state.voters.liberals.happiness - 4, 5, 98); }
        if (pid === 'abp') { if (state.voters.religious) state.voters.religious.happiness = clamp(state.voters.religious.happiness + 6, 5, 98); if (state.voters.liberals) state.voters.liberals.happiness = clamp(state.voters.liberals.happiness - 4, 5, 98); }
        if (pid === 'hsb') { state.macro.treasury = Number((state.macro.treasury - 18).toFixed(1)); if (state.voters.poor) state.voters.poor.happiness = clamp(state.voters.poor.happiness + 5, 5, 98); if (state.voters.unionists) state.voters.unionists.happiness = clamp(state.voters.unionists.happiness + 5, 5, 98); }
        const pName = PARTY_DEFS.find(x => x.id === pid)?.name || pid.toUpperCase();
        state.parliament.legislativeLog.unshift(`${pc.date}: KRP ile ${pName} arasında koalisyon hükümeti kuruldu.`);
        showToast(`${pName} ile koalisyon kuruldu!`, 'emerald');
      } else {
        state.parliament.coalitionPartner = null;
        state.parliament.legislativeLog.unshift(`${pc.date}: KRP azınlık hükümeti olarak güvenoyu aldı.`);
        showToast('Azınlık hükümeti kuruldu.', 'amber');
      }
      state.parliament.pendingCoalition = null;
      overlay.classList.add('hidden');
      saveState(); renderAll();
    });
  });
}

export let p3d = {
  initialized: false, scene: null, camera: null, renderer: null, seatGroup: null,
  chandelier: null, lastW: 0, lastH: 0,
  angle: 0.08, targetAngle: 0.08, pitch: 0.50, targetPitch: 0.50, dist: 21.5, targetDist: 21.5,
  dragging: false, pointerId: null, lastX: 0, lastY: 0
};

export function createParlWoodTexture(THREE, baseHex, grainHex) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = grainHex;
  for (let i = 0; i < 64; i++) {
    ctx.globalAlpha = 0.08 + (i % 5) * 0.03;
    ctx.lineWidth = 1 + (i % 3);
    ctx.beginPath();
    const y = (i / 64) * 256;
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(85, y + Math.sin(i) * 4, 170, y - Math.cos(i) * 4, 256, y);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function createParlCarpetTexture(THREE) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#681728';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 4) {
    ctx.fillStyle = (y % 8 === 0) ? 'rgba(255,215,150,0.045)' : 'rgba(20,5,10,0.08)';
    ctx.fillRect(0, y, 256, 2);
  }
  for (let x = 0; x < 256; x += 6) {
    ctx.fillStyle = 'rgba(255,220,160,0.025)';
    ctx.fillRect(x, 0, 1, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  return tex;
}

export function createPaladyaBannerTexture(THREE) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const ctx = c.getContext('2d');
  // Paladya Republic Flag: Deep Navy, Warm Gold band, Crimson accent + Brass Emblem
  ctx.fillStyle = '#192a46';
  ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = '#d49a35';
  ctx.fillRect(0, 96, 512, 64);
  ctx.fillStyle = '#8b1e2f';
  ctx.fillRect(0, 156, 512, 100);
  // Subtle gold frame
  ctx.strokeStyle = '#f3cf7a';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 492, 236);
  // Center Emblem Circle + 8-point Republic Star
  ctx.beginPath();
  ctx.arc(256, 128, 44, 0, Math.PI * 2);
  ctx.fillStyle = '#1b1410';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#f3cf7a';
  ctx.stroke();
  ctx.fillStyle = '#f5d061';
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const r = (i % 2 === 0) ? 28 : 11;
    const a = (i * Math.PI) / 8 - Math.PI / 2;
    const px = 256 + Math.cos(a) * r;
    const py = 128 + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  return new THREE.CanvasTexture(c);
}

export function initParliament3D() {
  if (p3d.initialized || !window.THREE) return;
  const canvas = document.getElementById('parliament-3d-canvas');
  const wrap = document.getElementById('parl-3d-wrap');
  if (!canvas || !wrap) return;
  const THREE = window.THREE;

  p3d.scene = new THREE.Scene();
  p3d.scene.background = new THREE.Color(0x1b1410);
  p3d.scene.fog = new THREE.Fog(0x1b1410, 26, 56);

  p3d.camera = new THREE.PerspectiveCamera(42, (wrap.clientWidth || 800) / (wrap.clientHeight || 600), 0.5, 110);
  p3d.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  p3d.renderer.shadowMap.enabled = true;
  p3d.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  p3d.renderer.toneMapping = THREE.ACESFilmicToneMapping;
  p3d.renderer.toneMappingExposure = 1.14;
  p3d.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, PERF_CFG.max3dDpr));

  // === 1974 WARM GRAND ASSEMBLY LIGHTING ===
  p3d.scene.add(new THREE.HemisphereLight(0xfff1d6, 0x2d1e15, 0.85));

  const keyLight = new THREE.DirectionalLight(0xffe0ad, 1.05);
  keyLight.position.set(9, 21, 11);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.width = 1024;
  keyLight.shadow.mapSize.height = 1024;
  keyLight.shadow.camera.left = -17;
  keyLight.shadow.camera.right = 17;
  keyLight.shadow.camera.top = 17;
  keyLight.shadow.camera.bottom = -17;
  keyLight.shadow.bias = -0.0008;
  p3d.scene.add(keyLight);

  const chandelierLight = new THREE.PointLight(0xffcf86, 0.95, 34, 1.4);
  chandelierLight.position.set(0, 8.6, 0.5);
  p3d.scene.add(chandelierLight);

  const rostrumSpot = new THREE.PointLight(0xffd79a, 0.65, 16, 1.5);
  rostrumSpot.position.set(0, 4.8, 3.6);
  p3d.scene.add(rostrumSpot);

  // === SHARED 1974 ARCHITECTURAL MATERIALS ===
  const walnutTex = createParlWoodTexture(THREE, '#4a2c19', '#24130a');
  const darkWalnutTex = createParlWoodTexture(THREE, '#2e1b10', '#160c06');
  const carpetTex = createParlCarpetTexture(THREE);

  const walnutMat = new THREE.MeshStandardMaterial({ map: walnutTex, roughness: 0.44, metalness: 0.08 });
  const darkWalnutMat = new THREE.MeshStandardMaterial({ map: darkWalnutTex, roughness: 0.52, metalness: 0.06 });
  const marbleMat = new THREE.MeshStandardMaterial({ color: 0xd9cdb8, roughness: 0.36, metalness: 0.05 });
  const travertineMat = new THREE.MeshStandardMaterial({ color: 0xc9bca4, roughness: 0.55 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a23a, metalness: 0.78, roughness: 0.24 });
  const carpetMat = new THREE.MeshStandardMaterial({ map: carpetTex, roughness: 0.92 });
  const leatherMat = new THREE.MeshStandardMaterial({ color: 0x5c1824, roughness: 0.65 });
  const sconceMat = new THREE.MeshStandardMaterial({ color: 0xfff3d1, emissive: 0xffc864, emissiveIntensity: 0.95, roughness: 0.2 });

  // === FLOOR, BRASS INLAY RING & STEPPED AMPHITHEATER RISERS ===
  const outerMarble = new THREE.Mesh(new THREE.CylinderGeometry(17.5, 17.8, 0.5, 64), travertineMat);
  outerMarble.position.set(0, -0.25, 1.4);
  outerMarble.receiveShadow = true;
  p3d.scene.add(outerMarble);

  const centralCarpet = new THREE.Mesh(new THREE.CylinderGeometry(14.4, 14.4, 0.06, 64), carpetMat);
  centralCarpet.position.set(0, 0.03, 1.4);
  centralCarpet.receiveShadow = true;
  p3d.scene.add(centralCarpet);

  const floorBrassRing = new THREE.Mesh(new THREE.RingGeometry(14.32, 14.55, 64), brassMat);
  floorBrassRing.rotation.x = -Math.PI / 2;
  floorBrassRing.position.set(0, 0.07, 1.4);
  p3d.scene.add(floorBrassRing);

  // 3 Real Stepped Semi-Circular Amphitheater Tiers in the -Z hemisphere (directly beneath the 3 MP rows!)
  const tierSpecs = [
    { rIn: 5.2, rOut: 7.55, h: 0.28 },
    { rIn: 7.55, rOut: 10.15, h: 0.72 },
    { rIn: 10.15, rOut: 13.8, h: 1.22 }
  ];
  tierSpecs.forEach(t => {
    const shape = new THREE.Shape();
    shape.absarc(0, 0, t.rOut, 0.04, Math.PI - 0.04, false);
    shape.absarc(0, 0, t.rIn, Math.PI - 0.04, 0.04, true);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: t.h, bevelEnabled: false, curveSegments: 40 });
    geo.rotateX(-Math.PI / 2); // Maps +Y -> -Z and +Z extrusion -> +Y (upward!)
    const tierMesh = new THREE.Mesh(geo, carpetMat);
    tierMesh.position.set(0, 0, 2.0);
    tierMesh.receiveShadow = true;
    p3d.scene.add(tierMesh);

    // Brass step trim along inner -Z arc
    const trimGeo = new THREE.TorusGeometry(t.rIn + 0.04, 0.045, 8, 42, Math.PI - 0.08);
    const trimMesh = new THREE.Mesh(trimGeo, brassMat);
    trimMesh.rotation.x = -Math.PI / 2;
    trimMesh.rotation.z = 0.04;
    trimMesh.position.set(0, t.h + 0.02, 2.0);
    p3d.scene.add(trimMesh);
  });

  // === CURVED TIMBER-PANELED CHAMBER WALL & GALLERY BALCONY (STRICTLY IN -Z HEMISPHERE) ===
  const wallGeo = new THREE.CylinderGeometry(15.6, 15.6, 9.6, 48, 1, true, Math.PI * 0.52, Math.PI * 0.96);
  const wallMat = new THREE.MeshStandardMaterial({ map: darkWalnutTex, roughness: 0.62, side: THREE.BackSide });
  const chamberWall = new THREE.Mesh(wallGeo, wallMat);
  chamberWall.position.set(0, 4.8, 2.0);
  chamberWall.receiveShadow = true;
  p3d.scene.add(chamberWall);

  // Upper Press & Citizen Gallery Balcony Rim (matched to -Z arc)
  const balconyGeo = new THREE.TorusGeometry(14.8, 0.34, 10, 48, Math.PI - 0.14);
  const balconyRim = new THREE.Mesh(balconyGeo, walnutMat);
  balconyRim.rotation.x = -Math.PI / 2;
  balconyRim.rotation.z = 0.07;
  balconyRim.position.set(0, 5.85, 2.0);
  p3d.scene.add(balconyRim);

  const balconyRail = new THREE.Mesh(new THREE.TorusGeometry(14.42, 0.055, 8, 48, Math.PI - 0.14), brassMat);
  balconyRail.rotation.x = -Math.PI / 2;
  balconyRail.rotation.z = 0.07;
  balconyRail.position.set(0, 6.45, 2.0);
  p3d.scene.add(balconyRail);

  // 12 Classical Travertine Columns with Plinths, Brass Capitals & Warm Wall Sconces
  const colBaseGeo = new THREE.BoxGeometry(1.08, 0.55, 1.08);
  const colShaftGeo = new THREE.CylinderGeometry(0.38, 0.44, 8.2, 16);
  const colCapGeo = new THREE.CylinderGeometry(0.56, 0.40, 0.42, 16);
  const sconceGeo = new THREE.SphereGeometry(0.18, 12, 10);
  for (let i = 0; i < 12; i++) {
    const a = Math.PI + 0.08 + (i / 11) * (Math.PI - 0.16);
    const cx = Math.cos(a) * 14.5;
    const cz = Math.sin(a) * 14.5 + 2.0;

    const base = new THREE.Mesh(colBaseGeo, marbleMat);
    base.position.set(cx, 0.28, cz);
    base.receiveShadow = true;
    p3d.scene.add(base);

    const shaft = new THREE.Mesh(colShaftGeo, travertineMat);
    shaft.position.set(cx, 4.65, cz);
    shaft.castShadow = true; shaft.receiveShadow = true;
    p3d.scene.add(shaft);

    const cap = new THREE.Mesh(colCapGeo, brassMat);
    cap.position.set(cx, 8.92, cz);
    p3d.scene.add(cap);

    // Warm frosted glass sconce between columns
    if (i < 11) {
      const midA = Math.PI + 0.08 + ((i + 0.5) / 11) * (Math.PI - 0.16);
      const sx = Math.cos(midA) * 15.15;
      const sz = Math.sin(midA) * 15.15 + 2.0;
      const sconce = new THREE.Mesh(sconceGeo, sconceMat);
      sconce.position.set(sx, 3.85, sz);
      p3d.scene.add(sconce);
    }
  }

  // === GRAND 1974 BRASS & OPAL-GLASS CHANDELIER RING ===
  const chandGrp = new THREE.Group();
  chandGrp.position.set(0, 9.2, -0.2);
  const outerRing = new THREE.Mesh(new THREE.TorusGeometry(4.4, 0.12, 10, 48), brassMat);
  outerRing.rotation.x = Math.PI / 2;
  chandGrp.add(outerRing);
  const innerRing = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.08, 8, 36), brassMat);
  innerRing.rotation.x = Math.PI / 2;
  innerRing.position.y = -0.35;
  chandGrp.add(innerRing);
  const globeGeo = new THREE.SphereGeometry(0.24, 12, 10);
  for (let g = 0; g < 12; g++) {
    const ga = (g / 12) * Math.PI * 2;
    const globe = new THREE.Mesh(globeGeo, sconceMat);
    globe.position.set(Math.cos(ga) * 4.4, -0.28, Math.sin(ga) * 4.4);
    chandGrp.add(globe);
  }
  for (let s = 0; s < 4; s++) {
    const sa = (s / 4) * Math.PI * 2;
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 4.4, 8), brassMat);
    rod.rotation.z = Math.PI / 2;
    rod.rotation.y = sa;
    chandGrp.add(rod);
  }
  p3d.scene.add(chandGrp);
  p3d.chandelier = chandGrp;

  // === MONUMENTAL SPEAKER'S ROSTRUM, PRESIDIUM & PALADYA BACKDROP WALL ===
  const dais1 = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.24, 4.2), marbleMat);
  dais1.position.set(0, 0.12, 3.3);
  dais1.receiveShadow = true;
  p3d.scene.add(dais1);

  const dais2 = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.24, 3.0), carpetMat);
  dais2.position.set(0, 0.36, 3.5);
  dais2.receiveShadow = true;
  p3d.scene.add(dais2);

  // High Presidium Desk (Meclis Başkanlık Divanı)
  const presDesk = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.28, 1.15), walnutMat);
  presDesk.position.set(0, 1.12, 3.9);
  presDesk.castShadow = true; presDesk.receiveShadow = true;
  p3d.scene.add(presDesk);

  const presTrim = new THREE.Mesh(new THREE.BoxGeometry(4.74, 0.10, 1.24), brassMat);
  presTrim.position.set(0, 1.78, 3.9);
  p3d.scene.add(presTrim);

  // 3 High-Back Presidium Chairs (Speaker + 2 Clerks)
  [-1.4, 0, 1.4].forEach((cx, ci) => {
    const chH = ci === 1 ? 1.65 : 1.35;
    const chairBack = new THREE.Mesh(new THREE.BoxGeometry(0.66, chH, 0.16), leatherMat);
    chairBack.position.set(cx, 0.48 + chH / 2, 4.72);
    chairBack.castShadow = true;
    p3d.scene.add(chairBack);
    const chairTop = new THREE.Mesh(new THREE.BoxGeometry(0.70, 0.08, 0.20), brassMat);
    chairTop.position.set(cx, 0.48 + chH + 0.02, 4.72);
    p3d.scene.add(chairTop);
  });

  // Front Orator's Lectern (Hitabet Kürsüsü) + Golden Emblem + Twin Microphones
  const lectern = new THREE.Mesh(new THREE.BoxGeometry(1.45, 1.18, 0.92), darkWalnutMat);
  lectern.position.set(0, 0.83, 2.35);
  lectern.castShadow = true; lectern.receiveShadow = true;
  p3d.scene.add(lectern);

  const lecternTop = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.08, 1.02), brassMat);
  lecternTop.position.set(0, 1.44, 2.35);
  p3d.scene.add(lecternTop);

  const emblem = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.08, 24), brassMat);
  emblem.rotation.x = Math.PI / 2;
  emblem.position.set(0, 0.94, 1.87);
  p3d.scene.add(emblem);

  // Twin 1974 Gooseneck Microphones on Lectern
  const micMat = new THREE.MeshStandardMaterial({ color: 0x262626, metalness: 0.8, roughness: 0.25 });
  [-0.24, 0.24].forEach(mx => {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.34, 8), micMat);
    stem.position.set(mx, 1.62, 2.42);
    stem.rotation.x = 0.22;
    p3d.scene.add(stem);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), brassMat);
    head.position.set(mx, 1.79, 2.46);
    p3d.scene.add(head);
  });

  // Paladya Republic Flag Banner mounted proudly on the Grand Curved Back Wall (facing front camera, zero obstruction!)
  const bannerTex = createPaladyaBannerTexture(THREE);
  const bannerFrame = new THREE.Mesh(new THREE.BoxGeometry(5.0, 2.65, 0.18), brassMat);
  bannerFrame.position.set(0, 4.15, -13.35);
  p3d.scene.add(bannerFrame);

  const banner = new THREE.Mesh(
    new THREE.PlaneGeometry(4.72, 2.36),
    new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.48 })
  );
  banner.position.set(0, 4.15, -13.24);
  p3d.scene.add(banner);

  // Ceremonial Brass Flagpoles flanking the Speaker's Dais (low profile, clear sightlines)
  [-3.2, 3.2].forEach(fx => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 3.4, 10), brassMat);
    pole.position.set(fx, 1.82, 4.35);
    p3d.scene.add(pole);
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), brassMat);
    finial.position.set(fx, 3.55, 4.35);
    p3d.scene.add(finial);
  });

  // Cabinet Front Benches (Bakanlar Kurulu Sıraları — flanking the rostrum)
  [-5.1, 5.1].forEach(bx => {
    const cabBench = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.78, 0.9), walnutMat);
    cabBench.position.set(bx, 0.42, 3.2);
    cabBench.castShadow = true; cabBench.receiveShadow = true;
    p3d.scene.add(cabBench);
    const cabTrim = new THREE.Mesh(new THREE.BoxGeometry(2.86, 0.06, 0.94), brassMat);
    cabTrim.position.set(bx, 0.83, 3.2);
    p3d.scene.add(cabTrim);
  });

  p3d.seatGroup = new THREE.Group();
  p3d.scene.add(p3d.seatGroup);
  rebuildParliament3DSeats();

  // Silky-smooth pointer capture orbit
  canvas.addEventListener('pointerdown', e => {
    p3d.dragging = true; p3d.pointerId = e.pointerId;
    p3d.lastX = e.clientX; p3d.lastY = e.clientY;
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
  });
  canvas.addEventListener('pointermove', e => {
    if (!p3d.dragging || e.pointerId !== p3d.pointerId) return;
    p3d.targetAngle = clamp(p3d.targetAngle - (e.clientX - p3d.lastX) * 0.0085, -1.25, 1.25);
    p3d.targetPitch = clamp(p3d.targetPitch + (e.clientY - p3d.lastY) * 0.006, 0.24, 1.18);
    p3d.lastX = e.clientX; p3d.lastY = e.clientY;
  });
  const endDrag = e => {
    if (e.pointerId === p3d.pointerId) {
      p3d.dragging = false;
      try { canvas.releasePointerCapture(e.pointerId); } catch (_) {}
    }
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    p3d.targetDist = clamp(p3d.targetDist + e.deltaY * 0.015, 11, 30);
  }, { passive: false });

  p3d.initialized = true;
}

export function createChessPawnGeometry(THREE) {
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.34, 0.0),
    new THREE.Vector2(0.34, 0.10),
    new THREE.Vector2(0.26, 0.16),
    new THREE.Vector2(0.21, 0.32),
    new THREE.Vector2(0.15, 0.68),
    new THREE.Vector2(0.23, 0.74),
    new THREE.Vector2(0.13, 0.80),
    new THREE.Vector2(0.23, 0.96),
    new THREE.Vector2(0.23, 1.08),
    new THREE.Vector2(0.15, 1.20),
    new THREE.Vector2(0.0, 1.24)
  ];
  return new THREE.LatheGeometry(pts, 16);
}

export function rebuildParliament3DSeats() {
  if (!p3d.seatGroup || !window.THREE) return;
  const THREE = window.THREE;
  while (p3d.seatGroup.children.length) p3d.seatGroup.remove(p3d.seatGroup.children[0]);

  const mpColors = [];
  ['hsb', 'lib', 'krp', 'abp', 'mbc'].forEach(pid => {
    const def = PARTY_DEFS.find(x => x.id === pid);
    const reps = Math.max(1, Math.round(state.parliament.parties[pid].seats / 4));
    for (let i = 0; i < reps; i++) mpColors.push(def.hex);
  });
  while (mpColors.length < 52) mpColors.push(0xf59e0b);

  const benchMat = new THREE.MeshStandardMaterial({ color: 0x52311c, roughness: 0.45, metalness: 0.06 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xc99634, metalness: 0.75, roughness: 0.28 });
  const chairMat = new THREE.MeshStandardMaterial({ color: 0x621b27, roughness: 0.7 });
  const pawnGeo = createChessPawnGeometry(THREE);
  const chairGeo = new THREE.BoxGeometry(0.46, 0.62, 0.12);
  const matCache = {};
  const getPartyMat = hex => {
    if (!matCache[hex]) matCache[hex] = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.26, metalness: 0.18 });
    return matCache[hex];
  };

  // Seated directly on the 3 stepped amphitheater risers!
  const rows = [
    { benches: 4, perBench: 3, deskW: 2.75, radius: 6.35, y: 0.28 }, // 12 MPs on Tier 1
    { benches: 4, perBench: 4, deskW: 3.55, radius: 8.80, y: 0.72 }, // 16 MPs on Tier 2
    { benches: 6, perBench: 4, deskW: 3.35, radius: 11.45, y: 1.22 } // 24 MPs on Tier 3
  ];

  let mpIdx = 0;
  rows.forEach(row => {
    const deskGeo = new THREE.BoxGeometry(row.deskW, 0.74, 0.76);
    const ledgeGeo = new THREE.BoxGeometry(row.deskW + 0.08, 0.06, 0.84);
    const railGeo = new THREE.BoxGeometry(row.deskW - 0.16, 0.05, 0.05);
    for (let b = 0; b < row.benches; b++) {
      const ang = Math.PI + 0.16 + ((b + 0.5) / row.benches) * (Math.PI - 0.32);
      const grp = new THREE.Group();
      grp.position.set(Math.cos(ang) * row.radius, row.y, Math.sin(ang) * row.radius + 2.0);
      grp.rotation.y = -ang + Math.PI / 2;

      // Lacquered Walnut Desk + Beveled Top + Brass Front Rail
      const desk = new THREE.Mesh(deskGeo, benchMat);
      desk.position.set(0, 0.37, -0.45);
      desk.castShadow = true; desk.receiveShadow = true;
      grp.add(desk);

      const ledge = new THREE.Mesh(ledgeGeo, benchMat);
      ledge.position.set(0, 0.76, -0.45);
      grp.add(ledge);

      const rail = new THREE.Mesh(railGeo, trimMat);
      rail.position.set(0, 0.62, -0.84);
      grp.add(rail);

      const usableW = row.deskW - 0.78;
      for (let k = 0; k < row.perBench; k++) {
        const lx = row.perBench === 1 ? 0 : -usableW / 2 + (k / (row.perBench - 1)) * usableW;
        const col = mpColors[mpIdx++] || 0xf59e0b;
        const pawn = new THREE.Mesh(pawnGeo, getPartyMat(col));
        pawn.castShadow = true; pawn.receiveShadow = true;
        pawn.position.set(lx, 0, 0.34);
        grp.add(pawn);

        // Upholstered crimson leather seat back behind each deputy
        const seatBack = new THREE.Mesh(chairGeo, chairMat);
        seatBack.position.set(lx, 0.32, 0.66);
        grp.add(seatBack);
      }
      p3d.seatGroup.add(grp);
    }
  });
}

export function renderParliament3DFrame() {
  if (ui.activeScreen !== 'parliament' || !p3d.initialized) return;
  const wrap = document.getElementById('parl-3d-wrap');
  if (!wrap || wrap.clientWidth === 0) return;
  p3d.angle += (p3d.targetAngle - p3d.angle) * 0.14;
  p3d.pitch += (p3d.targetPitch - p3d.pitch) * 0.14;
  p3d.dist += (p3d.targetDist - p3d.dist) * 0.14;

  const w = wrap.clientWidth, h = wrap.clientHeight;
  if (w !== p3d.lastW || h !== p3d.lastH) {
    p3d.lastW = w; p3d.lastH = h;
    p3d.camera.aspect = w / h;
    p3d.camera.updateProjectionMatrix();
    p3d.renderer.setSize(w, h, false);
  }

  if (p3d.chandelier) {
    p3d.chandelier.rotation.y += 0.0008;
  }

  const camX = Math.sin(p3d.angle) * Math.cos(p3d.pitch) * p3d.dist - 2.0;
  const camY = Math.sin(p3d.pitch) * p3d.dist;
  const camZ = Math.cos(p3d.angle) * Math.cos(p3d.pitch) * p3d.dist + 2.0;
  p3d.camera.position.set(camX, camY, camZ);
  p3d.camera.lookAt(-1.1, 1.35, 0.8);
  p3d.renderer.render(p3d.scene, p3d.camera);
}



export function openBillDetailModal(billId, changeIdx = null) {
  const bill = (state.parliament?.pendingBills || []).find(b => b.id === billId);
  if (!bill) return;
  const ov = document.getElementById('palace-object-overlay');
  const card = document.getElementById('palace-object-card');
  if (!ov || !card) return;
  const changes = bill.changes || [];
  const est = estimateBillVotes(bill);

  // 1. Torba Yasa Overview (list of laws inside the bundle)
  if (changeIdx === null && changes.length > 1) {
    card.innerHTML = `
      <div class="space-y-3">
        <div class="flex items-start justify-between gap-2 border-b border-[#d6c29f] pb-2">
          <div>
            <div class="text-[10px] font-extrabold uppercase tracking-wider text-amber-800">📦 TORBA YASA İÇERİĞİ (${changes.length} MADDE)</div>
            <h3 class="font-display text-lg font-extrabold text-[#2b2118] mt-0.5">${escapeHtml(bill.title)}</h3>
            <div class="text-[11px] font-bold mt-0.5 ${est.passed ? 'text-emerald-700' : 'text-rose-700'}">Oylama Tahmini: ${est.yes} Evet / ${est.no} Hayır (${est.passed ? 'GEÇER' : `${101 - est.yes} oy eksik`})</div>
          </div>
          <button id="btn-close-bill-det" class="p-1 text-[#6e563b] hover:text-[#2b2118] cursor-pointer">✕</button>
        </div>
        <p class="text-[11px] text-[#5c4734]">İçindeki herhangi bir yasanın üzerine tıklayarak eski/yeni değerini, bütçe farkını ve seçmen etkilerini görebilirsiniz:</p>
        <div class="space-y-2 max-h-72 overflow-y-auto pr-1">
          ${changes.map((ch, idx) => {
            const p = POLICY_DEFS.find(x => x.id === ch.policyId);
            if (!p) return '';
            const isNew = ch.action === 'enact';
            const isRepeal = ch.action === 'repeal';
            const curB = isNew ? 0 : getPolicyBudgetImpact(p, ch.fromValue);
            const tgtB = isRepeal ? 0 : getPolicyBudgetImpact(p, ch.targetValue);
            const diffB = Number((tgtB - curB).toFixed(1));
            const badgeTxt = isNew ? 'Yeni Yasa' : isRepeal ? 'İptal' : 'Değişiklik';
            const valStr = isNew
              ? `Yürürlükte değil → ${getPolicyDisplayValue(p, ch.targetValue)}`
              : isRepeal
                ? `${getPolicyDisplayValue(p, ch.fromValue)} → Kaldırılacak`
                : `${getPolicyDisplayValue(p, ch.fromValue)} → ${getPolicyDisplayValue(p, ch.targetValue)}`;
            return `
              <button type="button" data-bundle-idx="${idx}" class="w-full text-left p-2.5 rounded-xl bg-[#fffaf0] hover:bg-amber-50 border border-[#cbb691] flex items-center justify-between gap-2 transition cursor-pointer">
                <div class="min-w-0">
                  <div class="flex items-center gap-1.5">
                    <span>${p.icon || '📜'}</span>
                    <span class="text-xs font-extrabold text-[#2b2118] truncate">${escapeHtml(p.name)}</span>
                    <span class="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-900/10 text-amber-900">${badgeTxt}</span>
                  </div>
                  <div class="text-[10.5px] font-mono-num text-[#5c4734] mt-0.5">${escapeHtml(valStr)}</div>
                </div>
                <div class="text-right shrink-0">
                  ${Math.abs(diffB) >= 0.1 ? `<div class="text-[10.5px] font-mono-num font-extrabold ${diffB >= 0 ? 'text-emerald-700' : 'text-rose-700'}">${diffB >= 0 ? '+' : ''}${fmtDec(diffB)} M$/ay</div>` : ''}
                  <div class="text-[10px] font-bold text-amber-800">Detay ›</div>
                </div>
              </button>`;
          }).join('')}
        </div>
      </div>`;
    ov.classList.remove('hidden');
    document.getElementById('btn-close-bill-det')?.addEventListener('click', () => ov.classList.add('hidden'));
    card.querySelectorAll('[data-bundle-idx]').forEach(btn => {
      btn.addEventListener('click', () => {
        sfxClick();
        openBillDetailModal(billId, Number(btn.dataset.bundleIdx));
      });
    });
    return;
  }

  // 2. Single Law Detail (either standalone bill or drilled-down from Torba Yasa)
  const ch = changes[changeIdx || 0];
  const p = ch ? POLICY_DEFS.find(x => x.id === ch.policyId) : null;
  if (!ch || !p) return;
  const isNew = ch.action === 'enact';
  const isRepeal = ch.action === 'repeal';
  const curB = isNew ? 0 : getPolicyBudgetImpact(p, ch.fromValue);
  const tgtB = isRepeal ? 0 : getPolicyBudgetImpact(p, ch.targetValue);
  const diffB = Number((tgtB - curB).toFixed(1));
  const impacts = isRepeal
    ? computePolicyProjectedImpacts(p, ch.fromValue, p.type === 'tier' ? 0 : p.min, false)
    : computePolicyProjectedImpacts(p, ch.fromValue, ch.targetValue, isNew);
  const fromLabel = isNew ? 'Yürürlükte Değil' : getPolicyDisplayValue(p, ch.fromValue);
  const toLabel = isRepeal ? 'Yürürlükten Kaldırılacak' : getPolicyDisplayValue(p, ch.targetValue);

  card.innerHTML = `
    <div class="space-y-3">
      <div class="flex items-start justify-between gap-2 border-b border-[#d6c29f] pb-2">
        <div>
          <div class="flex items-center gap-2">
            ${changes.length > 1 ? `<button type="button" id="btn-back-bundle" class="text-[10px] font-extrabold px-2 py-0.5 rounded bg-[#2c2117] text-amber-100 hover:bg-[#3f3021] cursor-pointer">← Torba Yasaya Dön</button>` : ''}
            <span class="text-[10px] font-extrabold uppercase tracking-wider text-amber-800">${isNew ? 'YENİ YASA TASARISI' : isRepeal ? 'İPTAL TASARISI' : 'YASA DEĞİŞİKLİĞİ'}</span>
          </div>
          <h3 class="font-display text-lg font-extrabold text-[#2b2118] mt-1">${p.icon || '📜'} ${escapeHtml(p.name)}</h3>
        </div>
        <button id="btn-close-bill-det" class="p-1 text-[#6e563b] hover:text-[#2b2118] cursor-pointer">✕</button>
      </div>

      <div class="grid grid-cols-2 gap-2">
        <div class="p-2.5 rounded-xl bg-[#f4ebd8] border border-[#cbb691]">
          <div class="text-[9.5px] font-extrabold uppercase text-[#6e563b]">Mevcut Durum</div>
          <div class="text-xs font-extrabold text-[#2b2118] mt-0.5">${escapeHtml(fromLabel)}</div>
        </div>
        <div class="p-2.5 rounded-xl bg-amber-50 border border-amber-400">
          <div class="text-[9.5px] font-extrabold uppercase text-amber-900">Önerilen Yeni Durum</div>
          <div class="text-xs font-extrabold text-amber-950 mt-0.5">${escapeHtml(toLabel)}</div>
        </div>
      </div>

      <div class="flex items-center justify-between px-3 py-2 rounded-xl bg-[#fffaf0] border border-[#d6c29f] text-xs">
        <span class="font-bold text-[#5c4734]">Aylık Bütçe Etkisi</span>
        <strong class="font-mono-num ${diffB > 0 ? 'text-emerald-700' : diffB < 0 ? 'text-rose-700' : 'text-[#2b2118]'}">
          ${diffB > 0 ? '+' : ''}${fmtDec(diffB)} M$/ay
        </strong>
      </div>

      <div>
        <div class="text-[10px] font-extrabold uppercase tracking-wider text-[#6e563b] mb-1.5">Beklenen Makro & Seçmen Etkileri</div>
        ${impacts.length ? `
          <div class="grid grid-cols-2 gap-1.5 max-h-48 overflow-y-auto pr-1">
            ${impacts.map(im => `
              <div class="flex items-center justify-between bg-white border ${im.good ? 'border-emerald-200' : 'border-rose-200'} rounded-lg px-2.5 py-1.5 text-[11px]">
                <span class="text-[#3f2e1f] font-medium truncate mr-1">${escapeHtml(im.label)}</span>
                <strong class="font-mono-num ${im.good ? 'text-emerald-700' : 'text-rose-700'} shrink-0">${escapeHtml(im.fmt)}</strong>
              </div>
            `).join('')}
          </div>
        ` : `<div class="text-xs text-[#6e563b] italic">Bu değişiklik için belirgin iç etki öngörülmüyor.</div>`}
      </div>

      <div class="pt-1 border-t border-[#d6c29f] flex items-center justify-between text-[11px]">
        <span class="text-[#5c4734] font-bold">Meclis Tahmini</span>
        <strong class="${est.passed ? 'text-emerald-700' : 'text-rose-700'}">${est.yes} Evet / ${est.no} Hayır (${est.passed ? 'GEÇER' : `${101 - est.yes} eksik`})</strong>
      </div>
    </div>`;
  ov.classList.remove('hidden');
  document.getElementById('btn-close-bill-det')?.addEventListener('click', () => ov.classList.add('hidden'));
  document.getElementById('btn-back-bundle')?.addEventListener('click', () => {
    sfxClick();
    openBillDetailModal(billId, null);
  });
}

export function openParliamentPromiseModal(partyId) {
  const pDef = PARTY_DEFS.find(x => x.id === partyId);
  const pSt = state.parliament?.parties?.[partyId];
  if (!pDef || !pSt) return;
  const alreadyHas = (state.promises?.active || []).some(pr => pr.scope === 'parliament' && pr.targetId === partyId);
  if (alreadyHas) { showToast(`${pDef.short} ile zaten aktif bir Meclis sözünüz var.`, 'amber'); return; }
  const ov = document.getElementById('palace-object-overlay');
  const card = document.getElementById('palace-object-card');
  if (!ov || !card) return;
  const offers = partyId === 'hsb'
    ? [
        { title: `${pDef.short}: Yoksulluğu %${Math.max(8, Math.round(state.macro.poverty - 3))} altına çek`, metric: 'poverty', dir: 'lte', targetVal: Math.max(8, Math.round(state.macro.poverty - 3)), months: 4 },
        { title: `${pDef.short}: İşsizliği %${Number(Math.max(4, state.macro.unemployment - 1.2).toFixed(1))} altına düşür`, metric: 'unemployment', dir: 'lte', targetVal: Number(Math.max(4, state.macro.unemployment - 1.2).toFixed(1)), months: 4 }
      ]
    : partyId === 'abp'
      ? [
          { title: `${pDef.short}: Toplumsal istikrarı %${Math.min(95, Math.round(state.macro.stability + 5))} düzeyine çıkar`, metric: 'stability', dir: 'gte', targetVal: Math.min(95, Math.round(state.macro.stability + 5)), months: 4 },
          { title: `${pDef.short}: Yoksulluğu %${Math.max(8, Math.round(state.macro.poverty - 3))} altına indir`, metric: 'poverty', dir: 'lte', targetVal: Math.max(8, Math.round(state.macro.poverty - 3)), months: 4 }
        ]
    : partyId === 'mbc'
      ? [
          { title: `${pDef.short}: Ordu gücünü ${(Math.round(state.macro.militaryPower + 3000)).toLocaleString('tr-TR')} düzeyine çıkar`, metric: 'militaryPower', dir: 'gte', targetVal: Math.round(state.macro.militaryPower + 3000), months: 4 },
          { title: `${pDef.short}: Suç oranını %${Math.max(10, Math.round(state.macro.crime - 3))} altına indir`, metric: 'crime', dir: 'lte', targetVal: Math.max(10, Math.round(state.macro.crime - 3)), months: 4 }
        ]
      : [
          { title: `${pDef.short}: Enflasyonu %${Number(Math.max(4, state.macro.inflation - 1.4).toFixed(1))} altına çek`, metric: 'inflation', dir: 'lte', targetVal: Number(Math.max(4, state.macro.inflation - 1.4).toFixed(1)), months: 4 },
          { title: `${pDef.short}: Büyümeyi %${Number((state.macro.gdpGrowth + 0.6).toFixed(1))} üstüne taşı`, metric: 'gdpGrowth', dir: 'gte', targetVal: Number((state.macro.gdpGrowth + 0.6).toFixed(1)), months: 4 }
        ];
  card.innerHTML = `
    <div class="space-y-3">
      <div class="flex items-start justify-between gap-2">
        <div>
          <div class="text-[10px] font-extrabold uppercase tracking-wider text-amber-800">📜 MECLİS KULİS TAAHHÜDÜ • HALKA ETKİSİZ</div>
          <h3 class="font-display text-lg font-extrabold text-[#2b2118]">${pDef.name} (${pDef.rep})</h3>
        </div>
        <button id="btn-close-pprom" class="p-1 text-[#6e563b] hover:text-[#2b2118] cursor-pointer">✕</button>
      </div>
      <p class="text-xs text-[#4b3826] leading-relaxed">
        Kapalı kapılar ardında verilecek bu söz <strong>halk popülaritesini etkilemez</strong>; sadece Meclis oylama desteğini (+18 oy, +12 ilişki) ve siyasi Güvenilirlik puanınızı bağlar.
      </p>
      <div class="space-y-2">
        ${offers.map((o, oi) => `
          <button type="button" data-pp-idx="${oi}" class="w-full text-left p-3 rounded-xl bg-[#fffaf0] hover:bg-amber-50 border border-[#cbb691] cursor-pointer">
            <div class="text-xs font-extrabold text-[#2b2118]">${escapeHtml(o.title)}</div>
            <div class="text-[10.5px] text-[#6e563b] mt-0.5">Süre: ${o.months} Ay • Maliyet: 1 SP • Anında +12 İlişki & +18 Meclis Oyu Desteği</div>
          </button>
        `).join('')}
      </div>
    </div>`;
  ov.classList.remove('hidden');
  document.getElementById('btn-close-pprom')?.addEventListener('click', () => ov.classList.add('hidden'));
  card.querySelectorAll('[data-pp-idx]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (state.macro.politicalCapital < 1) { showToast('1 SP gerekli.', 'rose'); return; }
      const o = offers[Number(btn.dataset.ppIdx)];
      if (!o) return;
      sfxClick();
      state.macro.politicalCapital -= 1;
      pSt.relation = clamp(pSt.relation + 12, -100, 100);
      pSt.lobbyBonus = Math.min(35, (pSt.lobbyBonus || 0) + 18);
      addPromiseToLedger({
        scope: 'parliament',
        targetId: pDef.id,
        targetName: `${pDef.short} (${pDef.rep})`,
        title: o.title,
        metric: o.metric,
        dir: o.dir,
        targetVal: o.targetVal,
        months: o.months
      });
      ov.classList.add('hidden');
      saveState(); renderAll();
      showToast(`${pDef.short} ile Meclis sözü bağlandı (+18 oy desteği). Söz Defteri'ne eklendi.`, 'emerald');
    });
  });
}

export function renderParliamentUI() {
  document.getElementById('parl-seats-pill').textContent = `${state.parliament.parties.krp.seats}/200`;
  document.getElementById('parl-tab-bill-cnt').textContent = `(${state.parliament.pendingBills.length})`;
  document.getElementById('parl-timeline-year').textContent = state.meta.year;
  document.getElementById('parl-next-elec-bar').textContent = formatDate(state.parliament.nextElection.year, state.parliament.nextElection.month);

  document.getElementById('parl-timeline-cells').innerHTML = MONTHS_SHORT.map((m, idx) => {
    const cur = (idx + 1) === state.meta.month;
    const past = (idx + 1) < state.meta.month;
    return `<div class="flex-1 h-7 rounded-md flex items-center justify-center text-[10px] font-mono-num font-bold border ${cur ? 'bg-sky-600 text-white border-sky-600 shadow-sm' : past ? 'bg-slate-100 text-slate-400 border-slate-200' : 'bg-white text-slate-700 border-slate-200'}">${m}</div>`;
  }).join('');

  document.querySelectorAll('.parl-sub-btn').forEach(b => {
    const act = b.dataset.parlTab === ui.parlTab;
    b.className = `parl-sub-btn flex-1 py-2 cursor-pointer ${act ? 'text-sky-600 border-b-2 border-sky-600' : 'text-slate-500 hover:text-slate-800'}`;
  });

  const body = document.getElementById('parl-panel-body');
  if (ui.parlTab === 'overview') {
    const seatCols = [];
    ['hsb', 'lib', 'krp', 'abp', 'mbc'].forEach(pid => {
      const def = PARTY_DEFS.find(x => x.id === pid);
      for (let i = 0; i < Math.max(1, Math.round(state.parliament.parties[pid].seats / 4)); i++) seatCols.push(def.color);
    });
    const arcRows = [12, 17, 21];
    let dots = `<text x="120" y="108" text-anchor="middle" fill="#0f172a" font-size="14" font-weight="700" font-family="IBM Plex Mono">200</text>`;
    let si = 0;
    arcRows.forEach((cnt, ri) => {
      const rad = 42 + ri * 18;
      for (let i = 0; i < cnt; i++) {
        const a = Math.PI - (i / (cnt - 1)) * Math.PI;
        dots += `<circle cx="${(120 + Math.cos(a)*rad).toFixed(1)}" cy="${(112 - Math.sin(a)*rad).toFixed(1)}" r="4.6" fill="${seatCols[si++] || '#f59e0b'}"/>`;
      }
    });
    const disc = Math.round(state.parliament.discipline ?? 78);
    const grupCd = Math.max(0, (state.parliament.lastGrupTurn || -99) + 2 - state.meta.turn);
    const coalDef = state.parliament.coalitionPartner ? PARTY_DEFS.find(x => x.id === state.parliament.coalitionPartner) : null;
    const mLeft = getMonthsUntilElection();
    const campCd = Math.max(0, (state.parliament.lastCampaignTurn || -99) + 1 - state.meta.turn);
    const campaignHtml = mLeft <= 6 ? `
      <div class="bg-amber-50/90 border border-amber-300 rounded-xl p-2.5 space-y-1.5 mt-2">
        <div class="flex justify-between items-center">
          <span class="text-[10px] font-extrabold uppercase tracking-wider text-rose-800">★ Seçim Kampanyası (${mLeft} Ay Kaldı)</span>
        </div>
        <div class="grid grid-cols-1 gap-1">
          <button data-camp="labor" ${campCd > 0 ? 'disabled' : ''} class="parl-camp-btn text-left px-2.5 py-1.5 rounded-lg border text-[10.5px] font-bold transition ${campCd > 0 ? 'bg-stone-100 text-stone-400 border-stone-200 cursor-not-allowed' : 'bg-white hover:bg-amber-100/70 text-[#2c2117] border-[#d6c29f] cursor-pointer'}">İşçi & Emek Mitingi (2 SP • 15M$)</button>
          <button data-camp="middle" ${campCd > 0 ? 'disabled' : ''} class="parl-camp-btn text-left px-2.5 py-1.5 rounded-lg border text-[10.5px] font-bold transition ${campCd > 0 ? 'bg-stone-100 text-stone-400 border-stone-200 cursor-not-allowed' : 'bg-white hover:bg-amber-100/70 text-[#2c2117] border-[#d6c29f] cursor-pointer'}">Orta Sınıf & Ekonomi Turu (2 SP • 15M$)</button>
          <button data-camp="national" ${campCd > 0 ? 'disabled' : ''} class="parl-camp-btn text-left px-2.5 py-1.5 rounded-lg border text-[10.5px] font-bold transition ${campCd > 0 ? 'bg-stone-100 text-stone-400 border-stone-200 cursor-not-allowed' : 'bg-white hover:bg-amber-100/70 text-[#2c2117] border-[#d6c29f] cursor-pointer'}">Büyük Cumhuriyet Mitingi (3 SP • 25M$)</button>
        </div>
      </div>` : '';
    body.innerHTML = `
      <div class="space-y-1.5 text-[11px]">
        <div class="flex justify-between bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-lg"><span class="text-slate-500">Meclis Başkanı</span><strong class="text-slate-800">Kemal Arslan (KRP)</strong></div>
        <div class="flex justify-between bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-lg"><span class="text-slate-500">Çoğunluk Eşiği</span><strong class="font-mono-num text-sky-700">101 Sandalye${coalDef ? ` • ${coalDef.short} Ortağı` : ''}</strong></div>
        <div class="bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-lg space-y-1">
          <div class="flex justify-between items-center"><span class="text-slate-500">KRP Parti Disiplini</span><strong class="font-mono-num ${disc < 60 ? 'text-rose-700' : 'text-emerald-700'}">%${disc}</strong></div>
          <div class="w-full h-1.5 bg-stone-200 rounded-full overflow-hidden"><div class="h-full ${disc < 60 ? 'bg-rose-600' : 'bg-amber-700'}" style="width:${disc}%"></div></div>
          <button id="btn-parl-grup" type="button" ${grupCd > 0 ? 'disabled' : ''} class="w-full mt-1 py-1 rounded-md text-[10.5px] font-bold transition ${grupCd > 0 ? 'bg-stone-200 text-stone-500 cursor-not-allowed' : 'bg-[#2c2117] hover:bg-[#3f3021] text-amber-100 cursor-pointer'}">
            ${grupCd > 0 ? `Grup Toplantısı (${grupCd} ay bekle)` : 'Grup Toplantısı Yap (1 SP • +%10 Disiplin)'}
          </button>
        </div>
      </div>
      ${campaignHtml}
      <div class="bg-slate-50 border border-slate-200 rounded-xl p-2 mt-2"><svg viewBox="0 0 240 122" class="w-full h-auto">${dots}</svg></div>
      <div class="space-y-1.5 pt-1">
        <div class="text-[10px] font-bold uppercase text-slate-500">Son Kararlar</div>
        ${state.parliament.legislativeLog.slice(0, 4).map(l => `<div class="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-[11px] text-slate-700">${l}</div>`).join('')}
      </div>
    `;
    document.getElementById('btn-parl-grup')?.addEventListener('click', () => {
      if (state.macro.politicalCapital < 1) { showToast('1 SP gerekli.', 'rose'); return; }
      sfxClick();
      state.macro.politicalCapital -= 1;
      state.parliament.discipline = clamp((state.parliament.discipline ?? 78) + 10, 25, 100);
      state.parliament.parties.krp.relation = clamp(state.parliament.parties.krp.relation + 3, 0, 100);
      state.parliament.lastGrupTurn = state.meta.turn;
      saveState(); renderAll();
      showToast('KRP Meclis Grubu kenetlendi (Disiplin +%10).', 'emerald');
    });
    body.querySelectorAll('.parl-camp-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const kind = btn.dataset.camp;
        const spCost = kind === 'national' ? 3 : 2;
        const cashCost = kind === 'national' ? 25 : 15;
        if (state.macro.politicalCapital < spCost) { showToast(`${spCost} SP gerekli.`, 'rose'); return; }
        if (state.macro.treasury < cashCost) { showToast(`${cashCost} M$ bütçe gerekli.`, 'rose'); return; }
        sfxClick();
        state.macro.politicalCapital -= spCost;
        state.macro.treasury = Number((state.macro.treasury - cashCost).toFixed(1));
        state.parliament.lastCampaignTurn = state.meta.turn;
        const targets = kind === 'labor' ? ['poor', 'unionists', 'socialists'] : kind === 'middle' ? ['middle', 'selfEmployed', 'capitalists'] : ['patriots', 'youth', 'parents', 'conservatives'];
        const boost = kind === 'national' ? 4 : 5;
        targets.forEach(vid => { if (state.voters[vid]) state.voters[vid].happiness = clamp(state.voters[vid].happiness + boost, 5, 98); });
        saveState(); renderAll();
        showToast('Seçim mitingi coşkulu geçti! Hedef seçmen desteği arttı.', 'emerald');
      });
    });
  } else if (ui.parlTab === 'parties') {
    body.innerHTML = '';
    PARTY_DEFS.forEach(pDef => {
      const pSt = state.parliament.parties[pDef.id];
      const card = document.createElement('div');
      card.className = 'bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-1.5 text-slate-800';
      card.innerHTML = `
        <div class="flex items-center justify-between">
          <span class="flex items-center gap-1.5 font-bold"><span class="w-2.5 h-2.5 rounded-full" style="background:${pDef.color}"></span>${pDef.name}</span>
          <span class="font-mono-num font-bold text-sky-700">${pSt.seats}</span>
        </div>
        <div class="text-[10px] text-slate-600">${pDef.rep} • İlişki: <strong class="text-slate-900">${pSt.relation}/100</strong></div>
        <div class="text-[10px] text-slate-500">Kırmızı Çizgi: ${pDef.redLine}</div>
        ${pDef.id !== 'krp' ? `
          <button data-lobby-ai="${pDef.id}" class="btn-lobby-ai w-full py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
            pSt.lobbiedThisTurn
              ? (pSt.lobbyBonus > 0 ? 'bg-emerald-50 text-emerald-700 border-emerald-300' : 'bg-rose-50 text-rose-700 border-rose-300')
              : 'bg-sky-50 hover:bg-sky-100 text-sky-700 border-sky-300'
          }">
            ${pSt.lobbiedThisTurn ? (pSt.lobbyBonus > 0 ? `✓ İkna Edildi (+${pSt.lobbyBonus} Destek)` : '✗ Görüşme Başarısız (0 Destek)') : '💬 AI Kulis Görüşmesi Başlat (2 SP)'}
          </button>
          <button data-parl-promise="${pDef.id}" class="btn-parl-promise w-full py-1.5 rounded-lg text-[10.5px] font-bold border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 transition cursor-pointer">
            📜 Söz Defteri Pazarlığı (1 SP • Halka Etkisiz)
          </button>
        ` : ''}
      `;
      body.appendChild(card);
    });
    body.querySelectorAll('.btn-lobby-ai').forEach(btn => {
      btn.addEventListener('click', () => {
        const pid = btn.dataset.lobbyAi;
        const pSt = state.parliament.parties[pid];
        const pDef = PARTY_DEFS.find(x => x.id === pid);
        if (pSt.lobbiedThisTurn) { showToast('Bu partiyle bu ay zaten görüşüldü.', 'sky'); return; }
        if (state.macro.politicalCapital < 2) { showToast('Görüşme için 2 SP gerekli!', 'rose'); return; }
        sfxClick();
        state.macro.politicalCapital -= 2;
        ui.activeLobbyParty = pid;
        ui.chatOpen = true;
        ui.chatChannel = 'lobby';
        saveState(); renderAll();
        ensureAIOpeningMessage('lobby', true);
      });
    });
    body.querySelectorAll('.btn-parl-promise').forEach(btn => {
      btn.addEventListener('click', () => {
        sfxClick();
        openParliamentPromiseModal(btn.dataset.parlPromise);
      });
    });
  } else if (ui.parlTab === 'bills') {
    const oppM = state.parliament.oppMotion;
    const oppCardHtml = oppM ? `
      <div class="bg-rose-50/90 border border-rose-300 rounded-xl p-2.5 space-y-2 mb-2 text-[#2c2117]">
        <div class="text-[9.5px] font-extrabold uppercase tracking-wider text-rose-800">Muhalefet Önergesi</div>
        <div class="font-bold text-[11.5px]">${escapeHtml(oppM.title)}</div>
        <div class="text-[10.5px] text-[#5c4734]">${escapeHtml(oppM.desc)}</div>
        <div class="grid grid-cols-3 gap-1 pt-1">
          <button data-opp-act="accept" class="opp-motion-btn bg-emerald-700 hover:bg-emerald-600 text-white py-1 px-1.5 rounded-lg text-[10px] font-bold cursor-pointer">Kabul (${oppM.acceptCost}M$)</button>
          <button data-opp-act="compromise" class="opp-motion-btn bg-amber-700 hover:bg-amber-600 text-white py-1 px-1.5 rounded-lg text-[10px] font-bold cursor-pointer">Uzlaş (1 SP)</button>
          <button data-opp-act="veto" class="opp-motion-btn bg-rose-800 hover:bg-rose-700 text-white py-1 px-1.5 rounded-lg text-[10px] font-bold cursor-pointer">Reddet</button>
        </div>
      </div>` : '';
    if (state.parliament.pendingBills.length === 0) {
      body.innerHTML = oppCardHtml + `<div class="bg-slate-50 border border-slate-200 rounded-xl p-4 text-center text-slate-500">Gündemde bekleyen hükümet tasarısı yok.</div>`;
    } else {
      body.innerHTML = oppCardHtml + (state.parliament.pendingBills.length >= 2
        ? `<button id="btn-bundle-bills" class="w-full bg-amber-700 hover:bg-amber-600 text-amber-50 font-extrabold py-1.5 rounded-lg text-[11px] mb-2 cursor-pointer">Torba Yasa Yap</button>`
        : '');
      state.parliament.pendingBills.forEach(bill => {
        const est = estimateBillVotes(bill);
        const pct = Math.round((est.yes / 200) * 100);
        const isBundle = (bill.changes || []).length > 1;
        const card = document.createElement('div');
        card.className = 'bill-inspect-card bg-slate-50 hover:bg-amber-50/70 border border-slate-200 hover:border-amber-400 rounded-xl p-2.5 space-y-2 text-slate-800 transition cursor-pointer';
        card.dataset.billId = bill.id;
        card.innerHTML = `
          <div class="flex justify-between items-start gap-2">
            <div class="min-w-0">
              <strong class="text-slate-900 block leading-snug">${escapeHtml(bill.title)}</strong>
              <span class="text-[9.5px] font-bold text-amber-800">${isBundle ? '📦 Maddeleri görmek için tıklayın ›' : '📄 Değişikliği incelemek için tıklayın ›'}</span>
            </div>
            <button data-withdraw="${bill.id}" class="btn-withdraw text-[10px] text-rose-600 hover:underline cursor-pointer shrink-0">Geri Çek</button>
          </div>
          <div class="text-[11px] font-bold ${est.passed ? 'text-emerald-700' : 'text-rose-600'}">Tahmin: ${est.yes} Evet / ${est.no} Hayır (${est.passed ? 'GEÇER' : `${101 - est.yes} eksik`})</div>
          <div class="w-full h-2 bg-slate-200 rounded-full overflow-hidden relative">
            <div class="h-full ${est.passed ? 'bg-emerald-400' : 'bg-rose-500'}" style="width:${pct}%"></div>
            <div class="absolute top-0 bottom-0 left-[50.5%] w-0.5 bg-white"></div>
          </div>
        `;
        card.addEventListener('click', (e) => {
          if (e.target.closest('.btn-withdraw')) return;
          sfxClick();
          openBillDetailModal(bill.id, isBundle ? null : 0);
        });
        body.appendChild(card);
      });
      const bundleBtn = document.getElementById('btn-bundle-bills');
      if (bundleBtn) {
        bundleBtn.addEventListener('click', () => {
          sfxClick();
          const allCh = state.parliament.pendingBills.flatMap(b => b.changes);
          state.parliament.pendingBills = [{ id: 'bundle_' + Date.now(), title: `Torba Yasa (${allCh.length} Madde)`, changes: allCh }];
          saveState(); renderAll();
        });
      }
      body.querySelectorAll('.btn-withdraw').forEach(btn => {
        btn.addEventListener('click', () => {
          const bill = state.parliament.pendingBills.find(b => b.id === btn.dataset.withdraw);
          if (bill) {
            bill.changes.forEach(c => { state.policies[c.policyId].pendingValue = null; });
            state.parliament.pendingBills = state.parliament.pendingBills.filter(b => b.id !== bill.id);
            saveState(); renderAll();
          }
        });
      });
    }
    if (oppM) {
      body.querySelectorAll('.opp-motion-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const act = btn.dataset.oppAct;
          const pObj = state.parliament.parties[oppM.party];
          const date = formatDate(state.meta.year, state.meta.month);
          if (act === 'accept') {
            if (state.macro.treasury < oppM.acceptCost) { showToast(`${oppM.acceptCost} M$ bütçe gerekli.`, 'rose'); return; }
            sfxClick();
            state.macro.treasury = Number((state.macro.treasury - oppM.acceptCost).toFixed(1));
            if (pObj) pObj.relation = clamp(pObj.relation + oppM.acceptRel, 0, 100);
            if (state.voters[oppM.acceptVoter]) state.voters[oppM.acceptVoter].happiness = clamp(state.voters[oppM.acceptVoter].happiness + 5, 5, 98);
            state.parliament.legislativeLog.unshift(`${date}: ${oppM.title} kabul edildi.`);
            showToast('Muhalefet önergesi kabul edildi (+12 parti ilişkisi).', 'emerald');
          } else if (act === 'compromise') {
            if (state.macro.politicalCapital < 1) { showToast('1 SP gerekli.', 'rose'); return; }
            sfxClick();
            state.macro.politicalCapital -= 1;
            if (pObj) pObj.relation = clamp(pObj.relation + 5, 0, 100);
            state.parliament.legislativeLog.unshift(`${date}: ${oppM.title} üzerinde kısmi uzlaşma sağlandı.`);
            showToast('Kısmi uzlaşma sağlandı (+5 parti ilişkisi).', 'amber');
          } else {
            sfxClick();
            if (pObj) pObj.relation = clamp(pObj.relation + oppM.vetoRel, 0, 100);
            state.macro.legitimacy = clamp(state.macro.legitimacy - 2, 5, 100);
            state.parliament.legislativeLog.unshift(`${date}: ${oppM.title} hükümetçe reddedildi.`);
            showToast('Muhalefet önergesi reddedildi (-10 parti ilişkisi).', 'rose');
          }
          state.parliament.oppMotion = null;
          saveState(); renderAll();
        });
      });
    }
  }
}

/* =========================================================================
   8. SCREEN 3: HOI4 ORGANIC MAP (5 LAYERS + LEFT COUNTRY/PROVINCE PANEL + DIPLOMACY)
   ========================================================================= */
