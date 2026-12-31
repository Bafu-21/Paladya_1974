# PALADYA 1974 — Proje Haritası (`PROJECT_MAP.md`)

> Yeni bir sohbete başlarken bu dosyayı ve ilgili kaynak dosyaları paylaş.

## Dosyalar ve Depolar
**Oyun deposu** `Bafu-21/Paladya_1974` (GitHub Pages; tüm dosyalar aynı klasörde):

| Dosya | İçerik |
|---|---|
| `index.html` | HTML iskeleti, CDN bağlantıları, ES modül girişi |
| `styles.css` | Arayüz stilleri |
| `main.js` | Ses, ön yükleme, prolog, defter, modallar, sohbet, rehber arayüzü, menü işaretleri |
| `state.js` | `state`, `ui`, kayıt/yükleme, eski kayıt dönüştürme, `inTruce` |
| `simulation.js` | Aylık tur, ekonomi, savaş, seçim ve final, hikaye krizleri, rastgele olaylar |
| `ai-client.js` | Firebase AI / Gemini istekleri ve içerik üretimi |
| `factions.js` | Seçmenler, partiler, ülkeler, vilayetler, prolog, hikaye dosyaları, rehber adımları |
| `policies.js` | Politikalar, faktörler, krizler |
| `map.js` | Harita, diplomasi, istihbarat, vilayet olaylarına müdahale |
| `parliament.js` | Meclis sahnesi, yasalar, kulis |
| `dossiers.js` | Köşk’teki “Bu Ayın Dosyaları” gündemi |
| `investments.js` | Doğrudan kamu yatırımları (maliyet, gelir, sınır) |
| `ui-fixes.js` | Bekleyen görüşmeler, üst çubuk açıklamaları, maliye alan özeti |
| `PROJECT_MAP.md` | Bu harita |

**Görsel deposu** `Bafu-21/Paladya1974`: prolog görselleri (`prolog_o_gece.jpg` dahil), jsDelivr ile yüklenir.

## Ekonomi Güncellemesi
- Maliye ekranında sektörel gelir/gider dengesi ayrı gösterilir.
- Doğrudan kamu yatırımları: sanayi, tarım, enerji, ulaşım ve hizmetler; her alanda en fazla 5 yatırım.
- Yatırım maliyeti anında hazineden düşer ve proje başına aylık gelir bütçe hesaplarına eklenir.

## Temel Kimlik: Siyasi Liderlik
- Oyuncu devlet başkanıdır; tüm sistemler bu deneyime hizmet eder. Zaman birimi aydır.
- Kararların tek doğrusu yoktur; yeni sistem eklemek yerine mevcutlar derinleştirilip bağlanır.
- Öncelik: Köşk gündemi, Meclis, görünür ekonomi, canlı bakanlar, diplomasi/istihbarat, görsel atmosfer, hikaye.
- Palet: #211A14, #E8DDC5, #343B30, #762C32, #A58A54, #28231D.

## Kimlikler
- Ülkeler: `ostovya`, `serona`, `sarmatya`, `cerpi`, `mantro`, `kaldor`; oyuncu `player`.
- Vilayet önekleri: `pa_` (Paladya), `se_`, `ce_`, `ma_` ve diğerleri.
- Eski kayıtlardaki kimlikler `migrateLegacyIds` (`state.js`) ile çevrilir.

## Hikaye
- **Omurga:** “Demirhan senin hakkında haklı mıydı?”
- **Prolog:** 1972’deki seçim (`bio.why`: sadik / nefes / kriz) Demirhan’ın suçlamasını belirler. “O Gece” sahnesinde oyuncu oradadır (`bio.night`). Bu sır kamuya açık değildir.
- **Dört dosya** (`STORY_ARC_DEFS`): Ölüm Dosyası, Serona Kıyısı (halk bölünmüş), Gizli Ek (rapor değiştirilmiş; sızdıran tarihçinin kızı: **taslak**), Hanedan Gölgesi (Leyla samimi; tanık Nedim Efendi).
- **Final:** İlk seçimde (Mayıs 1978) Demirhan Anıtı; yalnızca “anlat / sus”. Seçim sonucu ne olursa olsun oyun biter.
- **Gizlilik:** Hikaye kararlarının etkisi ve gizli ölçü (`isDemirhanRight`, seçeneklerdeki `t`) oyuncuya gösterilmez. Ekonomi ve politika etkileri görünür.

## Oyun Sistemleri
- **Rehber:** 10 adım, `ONBOARDING_STEPS` (`factions.js`) + `applyTutorialFocus` (`main.js`). Yalnızca yeni oyunda açılır. Anlatılmamış sayfalar gizlenir, “sayfaya git” düğmesi yoktur. Rehber sürerken rastgele olay, ikilem ve hikaye krizi çıkmaz.
- **Sayfa rolleri:** Defter haber verir; kulis Meclis’te, vilayet yardımı Haritada yapılır; aile olayları Köşk’te açılır.
- **Olaylar:** 2–3 ayda bir `runHardship`; yerel olanlar vilayete bağlanır.
- **İlişkiler:** Aylık Hazine/istikrar etkisi ve anlaşma eşikleri vardır.
- **Savaş:** Savunma avantajlıdır; ateşkes `inTruce` ile her savaş yolunda korunur.
- **Defter önerileri:** Kaydırıcıyla ayarlanır; her yeni dosyaya yürürlükte olmayan bir taslak eklenir.

## Bozulmaması Gereken Kurallar
1. Durum `state.js` içindeki `state` nesnesidir; alanlar doğrudan güncellenir, nesnenin tamamı `setState(...)` ile değiştirilir.
2. `valerya_` ile başlayan kayıt anahtarları, Firebase kimliği `valerya1974` ve `valerya_saves` yolu korunur.
3. Kişisel Gemini anahtarı koda gömülmez.
4. Meclis kapsamlı sözler (`scope: 'parliament'`) seçmen memnuniyetini doğrudan etkilemez.
5. Yollar `./dosya.js` biçimindedir; alt klasör açılmaz.
6. Modüller birbirini karşılıklı içe aktarır; yüklenirken çalışan üst düzey kod eklerken dikkat et.
7. Yeni prolog görseli `PROLOGUE_BG_IMAGES` listesine eklenir ve `bg` sırasıyla bağlanır.

## Bilinen Açık Konular
- Bulut profil kimliği tüm oyunculara aynı varsayılanla gelir.
- Açılışta okunamayan kayıt sessizce yeni oyuna döner.
- Tur işlenirken kayıt yüklenebilir.
- App Check debug token kodda açık (şimdilik ertelendi).
- Final Mayıs 1978’de olduğu için 2000 yılı karnesine ulaşılamaz.
- Köşk’teki rehber aile seçimi etkisizdir; rehber karakterinin resmi yok.

## Yerel Çalıştırma
`python3 -m http.server 8000` → `http://localhost:8000` (`file://` ile açılmaz).
