# PALADYA 1974 — Proje Haritası (`PROJECT_MAP.md`)

> Yeni bir sohbete başlarken bu dosyayı yapıştırman yeterli; mimari, veri akışı ve korunması gereken kurallar aşağıdadır.

## Klasör Yapısı
```text
paladya_1974_modular/      # Tüm dosyalar aynı klasörde (alt klasör yok)
├── index.html         # HTML iskeleti, UI konteynerleri, CDN bağlantıları ve ES modül girişi
├── main.js            # Ses motoru, görsel ön-yükleyici (14 görsel), köşk/prolog/defter/modal/sohbet UI, olaylar ve başlangıç
├── PROJECT_MAP.md     # Bu özet harita ve geliştirme kuralları
├── styles.css         # Tüm arayüz stilleri, animasyonlar ve temalar
├── policies.js        # 7 sektör, 117 politika, 12 faktör, kriz tanımları ve bütçe paletleri
├── factions.js        # Seçmen grupları (21), partiler, ülkeler (7), harita geometrisi, danışmanlar, kabine portföyleri, 4 ana hikaye kriz zinciri, prolog metinleri
├── state.js           # Tek doğruluk kaynağı (state, ui), kayıt/yükleme (localStorage + bulut uyumluluğu), setState(), kabine & söz defteri yardımcıları
├── simulation.js      # Aylık tur motoru, ekonomi/bütçe/SP hesabı, politika eğrileri, seçimler, yaşayan dünya, savaş, casusluk ve hikaye kriz ilerleyişi
├── ai-client.js       # Firebase AI + isteğe bağlı Gemini REST istemcisi, akış (stream), kota/zaman aşımı koruması, ikilem/kabine/sohbet/antlaşma üretimi
├── map.js             # Organik bölge haritası çizimi (Canvas), bayraklar, vilayet, diplomasi, istihbarat ve müzakere panelleri
└── parliament.js      # 3B Meclis sahnesi (Three.js r128), yasa detayı, meclis sözleri ve koalisyon ekranları
```

## Modül Sorumlulukları ve Başlıca Dışa Aktarımlar (`export`)
- **`policies.js`**: `SECTORS`, `POLICY_DEFS`, `FACTOR_NODES`, `CRISIS_DEFS`, `MAJOR_POLICIES`, `FLAGSHIP_POLICIES`, `NICHE_POLICIES`, `polRatio`, `highPolPush`.
- **`factions.js`**: `SITUATIONS`, `VOTER_DEFS`, `PARTY_DEFS`, `NATION_DEFS`, `MAP_VERTS`, `PROVINCE_DEFS`, `MAP_EDGES`, `ADVISOR_DEFS`, `ESPIONAGE_UPGRADES`, `CABINET_PORTFOLIOS`, `STORY_ARC_DEFS`, `PALADYA_WORLD_LORE`, `PROLOGUE_CHAPTERS`, `PROLOGUE_BG_IMAGES`, `INTRO_CINEMATIC_VIDEO`, `TREATY_EFFECT_CAPS`, `NEG_META`, `ONBOARDING_STEPS`.
- **`state.js`**: `state`, `ui`, `setState`, `STORAGE_KEY`, `API_KEY_STORAGE`, `FIREBASE_CONFIG`, `createInitialState`, `sanitizeLoadedState`, `pruneStateForSave`, `saveState`, `ensureStoryArcsState`, `createInitialCabinet`, `addPromiseToLedger`, `getPolicyActionSpCost`, `isPolicyUnlocked`.
- **`simulation.js`**: `processSingleMonth`, `advanceTurns`, `calcBudgetBreakdown`, `calcDetailedBudget`, `calcMonthlySPGain`, `computePolicyProjectedImpacts`, `runElection`, `runLivingWorldEcosystem`, `resolveAutonomousWarTick`, `resolveEspionageOp`, `tickStoryArcsMonthly`, `applyStoryDilemmaResolution`, `runAITurnSimulation`.
- **`ai-client.js`**: `ensureFirebaseAI`, `requestLiveAI`, `callFirebaseAIStream`, `callDirectGeminiRest`, `callLiveGemini`, `ensureAIOpeningMessage`, `generateAIDilemma`, `generateAIStoryDilemma`, `generateAIPersonalEvent`, `generateAICabinetDossiers`, `evaluateAITreatyEffects`, `submitNegotiationOffer`, `processChatMessage`, `testFirebaseConnection`.
- **`map.js`**: `drawRegionMap`, `ensureMapCaches`, `renderMapRightPanel`, `renderProvinceDetailPanel`, `renderDiplomacyPanel`, `renderEspionagePanel`, `openNegotiationModal`, `handleDiplomaticAction`.
- **`parliament.js`**: `initParliament3D`, `rebuildParliament3DSeats`, `renderParliament3DFrame`, `renderParliamentUI`, `openBillDetailModal`, `openParliamentPromiseModal`, `openCoalitionModal`.
- **`main.js`**: `renderAll`, `mainAnimLoop`, `initEvents`, `preloadGameImages`, `openPalaceObject`, `renderPolicyLedger`, `renderChat`, `initOnboardingEvents`.

## Bozulmaması Gereken Kritik Kurallar
1. **Tek doğruluk kaynağı**: Oyun durumu `state.js` içindeki `state` nesnesidir; ikinci bir kopya tutma. Alanlar mevcut kodda doğrudan güncellenir (`state.meta.turn = ...`). Nesnenin tamamını değiştirirken (yeni oyun, kayıt yükleme) `setState(...)` kullan.
2. **Kayıt ve bulut uyumluluğu**: `localStorage` anahtarları (`valerya_1974_state_v4` vb.), Firebase proje kimliği (`valerya1974`) ve kayıt yolu (`valerya_saves`) ile App Check debug token uyumluluk için korunur.
3. **API güvenliği**: Kişisel Gemini API anahtarı hiçbir zaman koda gömülmez; kullanıcı isterse yalnızca kendi tarayıcı deposundan (`valerya_1974_gemini_key`) okunur.
4. **Görsel & video önbellek kuralı**: Başlangıç ön-yükleyici 14 görseli (jsDelivr CDN) belleğe alır; açılış videosu (`paladya_1974_acilis_hafif.mp4`) kasıtlı olarak ön-yükleme dışındadır.
5. **Meclis söz defteri kuralı**: `scope: 'parliament'` olarak verilen sözler seçmen memnuniyetini (`state.voters`) doğrudan etkilemez.
6. **DOM & olay bütünlüğü**: Tüm HTML kimlikleri (`id`), dış CDN bağlantıları (Tailwind, Lucide, Three.js r128, Google Fonts, Firebase SDK) ve ses motoru birebir korunur.

7. **Tek klasör düzeni**: İçe aktarma ve bağlantı yolları `./dosya.js`, `./styles.css` biçimindedir; alt klasör açma.
8. **Döngüsel bağımlılık**: Modüller birbirini karşılıklı içe aktarır. Dosya yüklenirken hemen çalışan üst düzey kod eklerken dikkat et.

## Yerel Sunucu ile Çalıştırma
ES modülleri `file://` protokolü yerine yerel bir HTTP sunucusuyla açılmalıdır:
1. **VS Code Live Server**: Klasörü aç → `index.html` üzerine sağ tıkla → **Open with Live Server**.
2. **Python**: Klasör içinde `python3 -m http.server 8000` çalıştır → tarayıcıda `http://localhost:8000` aç.
3. **Node (`npx`)**: Klasör içinde `npx serve .` çalıştır → verilen yerel adresi aç.
