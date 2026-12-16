# Vaka çalışması: Runway Ops

*Portföy projesi olarak geliştirilmiş bir havalimanı pist operasyon paneli.*
[Canlı site](https://runway-ops-nu.vercel.app/) · [Kaynak kod](https://github.com/EmirhanSaral1903/Runway-Ops) · [English](case-study.md)

![Demo: arama, panel, canlı trafik, performans hesaplayıcı, kapasite tahmini, rüzgar geçmişi, pist kapatma, paylaşım ve havalimanı karşılaştırma](demo.gif)

---

## Problem

Her havalimanında aynı sorular tekrar tekrar sorulur:

- **Hangi pist kullanılıyor, neden?**
- **Ne zaman değişecek?**
- **Bu uçak bugün bu pistten kalkıp inebilir mi?**
- **Pistler gecikme başlamadan saatte kaç hareketi kaldırabilir?**

Herkese açık araçların çoğu bunlardan yalnızca birini yanıtlar: bir METAR çözücü, bir uçuş takip sitesi ya da bir tablo. Runway Ops dördünü birlikte, ~4.400 havalimanının her biri için yanıtlar. Canlı hava durumunu, tahmini, canlı ADS-B trafiğini ve iki modeli (uçak performansı ve pist kapasitesi) tek sayfada birleştirir.

Amaç yalnızca veri göstermek değildi. **Ham havacılık verisini operasyonel yanıtlara çevirmek** ve bu yanıtların nasıl bulunduğunu göstermekti.

## Ne yaptım

| Modül | Yanıtladığı soru | Yöntem |
| --- | --- | --- |
| Rüzgar ve aktif pist | Hangi pist kullanılmalı? | METAR → her pist ucu için karşı/kuyruk/yan rüzgar, limit kontrolleri, paralel pist gruplama |
| Pist tahmini | Ne zaman değişecek? | TAF → saatlik hâkim rüzgar → aynı analiz, kule tarzı histerezisle |
| Canlı trafik | *Gerçekte* hangi pist kullanılıyor? | ADS-B uçakları her piste göre iniş / kalkış / pistte olarak sınıflandırılır; pas geçmeler son izden tespit edilir |
| Performans | Bu uçak bu piste sığar mı? | Fizik modeli (yoğunluk, itki, sürükleme, sürtünme, eğim), tip başına kalibre edilir |
| Kapasite | Saatte kaç hareket, ne kadar gecikme? | ICAO iz türbülansı ayrımlı olay tabanlı kuyruk simülasyonu; TAF'tan saat saat |
| Karşılaştırma | İki havalimanı şu an nasıl karşılaştırılır? | Aynı pist seçimi ve kapasite modeli, yan yana |
| Gecikme görünümü | Pistler nerede gecikmeye yol açacak? | Canlı talep, her tahmin saatinin pistleriyle kuyruk simülasyonundan geçirilir |
| Herkese açık API | Başka araçlar bunu kullanabilir mi? | `/api/v1/runway/{icao}`: aynı analiz JSON olarak |

Modüller birbirini besler:

- Haritada bir uçağa tıklayınca performans hesaplayıcı o uçağın tipiyle açılır; kullandığı piste göre iniş ya da kalkış seçilir.
- Canlı trafik, kapasite simülasyonuna talep verir.
- Her senaryo bağlantı olarak paylaşılabilir.

## Yaklaşım

### 1. Veriden başla ve onu kontrol et

Pist verisi OurAirports'tan gelir (6.404 pist). Kullanmadan önce yayımlanan pist yönlerini eşik koordinatlarıyla karşılaştırdım. Yaklaşık **%2'si eksik ya da 5°'den fazla hatalıydı**; İstanbul'un pistleri 179° yerine 174° olarak kayıtlıydı. Bu yüzden yönler koordinatlardan hesaplanıyor ve bir test bunu koruyor. Erken öğrenilen ders: **açık veriye güvenmeden önce kontrol etmek gerekir.**

### 2. Yalnızca arayüzü değil, alanı modelle

Her model, React'ten ayrı, birim testleri olan saf bir TypeScript modülüdür:

- **Performans (`performance.ts`):** temel fizikten kalkış ve iniş modeli. Tek başına yeterince doğru değil; bu yüzden her uçak tipi için bir katsayı, sonucu o tipin yayımlanmış pist uzunluklarına ölçekler. Koşullar da sonucu doğru yönde ve makul miktarda değiştirir: sıcak ve yüksek meydan, kuyruk rüzgarı, eğim, ıslak veya buzlu pist.
- **Kapasite (`capacity.ts`):** olay tabanlı simülasyon. İnişler iz türbülansı kategorisine göre deniz mili cinsinden ayrılır ve yaklaşma yer hızıyla süreye çevrilir. Kalkışlar süreyle ayrılır. Karışık kullanılan bir pistte kalkış, ancak inen uçak pisti boşalttıktan sonra ve sıradaki iniş en az 2 NM uzaktayken yapılabilir. Sonuçlar bilinen büyüklüklerle karşılaştırıldı (tek pistte ≈ saatte 43 iniş, karışık kullanımda ≈ saatte 66 hareket).
- **Tahmin (`taf.ts`):** pist seçimini her tahmin saati için yeniden yapmak, pistin her küçük rüzgar değişiminde dönmesine yol açtı. Gerçek kuleler böyle çalışmaz. Bu yüzden **histerezis** ekledim: kuyruk rüzgarı, yan rüzgarı ve karşı rüzgar farkı belirli sınırlar içinde kaldıkça kullanılan pist korunur. Böylece Denver'ın TAF'ı üç yerine iki makul değişiklik veriyor.

### 3. Gerçek dünyayla doğrula

- **Canlı trafik ve model:** İstanbul'da ADS-B'den tespit edilen inişler ve kalkışlar, rüzgara göre önerilen pistle örtüştü.
- **Eski konumlar:** trafik paneli bir inişi 1,9 NM'de gösterirken harita onu çok daha yakında gösteriyordu. Nedeni 37–57 saniye eski konum raporlarıydı. Artık her uçak sınıflandırılmadan önce ölü hesapla "şimdiki" konumuna taşınıyor.

### 4. Bir ürün gibi mühendislik

- **Sayfa üretimi:** Next.js 16 App Router ve Cache Components. Popüler havalimanları önceden üretilir; hava durumu sunucuda önbelleğe alınır (`"use cache"`).
- **Önceden üretimi bozmadan paylaşım bağlantısı:** sorgu metnini `useSearchParams` ile okumak tüm paneli tarayıcıda üretilmeye zorlardı. Bunun yerine sayfa açıldıktan sonra `useSyncExternalStore` ile okunuyor ve yalnızca ilgili iki panel yeniden kuruluyor.
- **Testler:**
  - 144 birim testi alan mantığını kapsar.
  - 23 Playwright uçtan uca testi sahte hava durumu ve trafik verisiyle çalışır, bu yüzden sonuçları değişmez. Arama, dil, hesaplayıcı, paylaşılan bağlantı, bağlantı kopyalama, uçaktan performansa geçiş, rüzgar geçmişi, pist kapatma, havalimanı karşılaştırma, varış sırası, pist değişikliği bildirimi, herkese açık API, demo modu ve telefon düzenini kapsar.
- **Kalite kontrolleri:** her gönderimde lint, tip kontrolü, birim testleri, derleme, uçtan uca testler ve **Lighthouse CI** çalışır.
- **İki dilli arayüz:** Türkçe sözlük İngilizce sözlüğe göre tip denetiminden geçer; eksik çeviri derleme hatası verir.

## Zorluklar ve öğrendiklerim

1. **Ondalık sayılardan kaynaklanan hydration uyuşmazlıkları.** `Math.cos` ile hesaplanan SVG koordinatları Node ile tarayıcı arasında son basamaklarda farklıydı. Pist diyagramında ve grafiklerde 0,01 piksele yuvarlamak sorunu çözdü.
2. **Makul görünen ama yanlış bir simülasyon.** İlk kapasite tahminleri inandırıcı görünüyordu ama düşüktü. Her uçuş 0. saniyede "hazır" olduğu için kalkışlar hiç boşluk bulamıyordu. **Hatasız çalışan bir model de yanlış olabilir**; artık sonuçları erkenden referans değerlerle karşılaştırıyorum.
3. **Güvenilmez dış servisler.** ADS-B sağlayıcıları bulut sunucularından zaman zaman zaman aşımına uğruyor; kendi internet sağlayıcım da birini engelliyor. Bu yüzden yedek sağlayıcı, kısa süreli hata önbelleği ve otomatik yeniden deneme eklendi; hatalar fırlatılmak yerine döndürülüyor.
4. **Optimize etmeden önce ölç.** Masaüstü puanı 80'e düştüğünde ilk şüpheli, uçakların saniyede bir yeniden çizilmesiydi. Lighthouse'ta harita kodunu engellemek, asıl yükün MapLibre'yi başlatmak olduğunu gösterdi (TBT 2,4 s → 0,6 s). Haritayı ilk kullanıcı etkileşiminde yüklemek puanı yerelde 98–99'a, hava durumu kartındaki bir kayma da düzeltilince CI'da 100'e çıkardı.
5. **Şaşırtıcı bir performans darboğazı.** Lighthouse, havalimanı sayfasında mobil LCP'yi 6,7 s ölçtü. "En büyük içerik boyaması" **haritanın telif yazısı** çıktı; MapLibre yüklendikten sonra geç çiziliyordu. Telif yazısını sayfayla birlikte çizmek LCP'yi **0,8 s**'ye indirdi; mobil performans puanı 49'dan 72'ye çıktı.
6. **Canlı verinin sessiz saatleri vardır.** Trafikle ilgili her şey o anda havada ne olduğuna bağlı. Gece geç saatte Heathrow'da neredeyse hiç uçak yok; varış sırası, gecikme görünümü ve pas geçme paneli boş görünüyor. O saatte gelen biri projenin en zayıf hâlini görüyor. Heathrow'dan yoğun bir akşamın 10 dakikası METAR ve TAF'ıyla birlikte kaydedildi ve aynı uç noktalardan oynatılıyor. Böylece modellere dokunmadan sorun çözüldü. Uçak kimlikleri her döngüde yenileniyor; böylece kaydın başına dönüş pas geçme sanılmıyor.

## Sonuçlar

- **Kapsam:** ~4.400 havalimanı ve 6.404 pist, hepsi için canlı veri.
- **Lighthouse (masaüstü, Lighthouse CI):**
  - ana sayfa: 100 / 100 / 100 / 100
  - havalimanı paneli: yerelde performans 98–99 (GitHub'daki Lighthouse CI: 100 (representative run; layout shift 0.005)); erişilebilirlik, iyi uygulamalar ve SEO 100. Harita artık hafif bir önizlemeyle başlıyor ve MapLibre ilk fare hareketi, kaydırma ya da tuş basışında yükleniyor.
- **Telefon (kısıtlı CPU):**
  - ana sayfa: performans 99
  - havalimanı paneli: Lighthouse'un varsayılan mobil ayarlarıyla 95–100, daha sıkı devtools kısıtlamasıyla 83–93
- **Her gönderim** otomatik olarak lint, tip kontrolü, birim testleri, uçtan uca testler ve denetimden geçip yayına alınır.

## Sırada ne var

Bu vaka çalışmasının ilk sürümünden bu yana şunlar eklendi:

- rüzgar gülüyle birlikte 24 saatlik rüzgar geçmişi
- kapasite modelinde pist kapatma senaryosu
- telefonda hafif SVG harita önizlemesi (ana iş parçacığı blokajı 2,2 s → ~0,8 s)
- TAF'tan saat saat kapasite tahmini
- ADS-B'den pas geçme tespiti
- iki havalimanını yan yana karşılaştırma ve 24 saatlik kapasite görünümü
- canlı talepten gecikme görünümü
- herkese açık JSON API ve birim seçimi
- iz türbülansı aralıklarıyla varış sırası
- gömülebilir pist kartı ve OpenAPI tanımı
- tarayıcıda pist değişikliği bildirimi
- Türkçe şehir adları, metropol kodları ve ülke adlarıyla arama
- kayıtlı bir yoğun saati oynatan demo modu

Sırada (ikisi de barındırılan bir veritabanı ya da API anahtarı gerektiriyor):

- **Modeli gerçekle ölçmek:** birkaç dakikada bir modelin önerdiği pisti ve ADS-B'de gerçekte kullanılan pisti kaydetmek, ne sıklıkla örtüştüğünü yayımlamak.
- **Gerçek NOTAM'lardan pist kapanışları:** elle kurulan kapatma senaryosunun yerine.

## Sonuç

Runway Ops bir soruyla başladı: bir havalimanı hangi pisti kullanacak ve neden? Cevap, bir havalimanının operasyon tablosunun büyük kısmını gerektirdi: rüzgar bileşenleri, ADS-B trafiği, uçak performansı, iz türbülansı ayrımıyla kuyruklar ve meydan tahmini. Her parça basitleştirilmiş, ama birbirine bağlı. Bu yüzden rüzgardaki tek bir değişiklik, gerçekte etkileyeceği her yerde görünüyor.

Bu projeden çıkardıklarım:

- **Alan modelleri yalnızca testlerle değil, gerçek dünyayla da sınanmalı.** Kapasite modeli yanlışken testlerini geçiyordu. Pist kullanımını gerçek trafikle karşılaştırmak, herhangi bir birim testinden daha çok sorun buldu.
- **Küçük ve saf fonksiyonlar karşılığını verir.** API, gömülebilir kart, karşılaştırma sayfası ve gecikme görünümü hızlıca eklendi, çünkü mantık zaten arayüzden bağımsız ve test edilmiş fonksiyonlardaydı.
- **Performans çalışması ölçümle başlar.** İki büyük kazanç da (harita cephesi ve LCP düzeltmesi) ilk akla gelen şüpheliyi sorgulamaktan geldi.
- **Projeyi en iyi hâliyle göstermeyi tasarla.** Canlı veri projenin amacı ama aynı zamanda riski. Demo modu, ziyaretçinin hangi saatte gelirse gelsin projenin neler yapabildiğini görmesini sağlıyor.

---

*Eğitim amaçlı bir projedir. Operasyonel, seyrüsefer veya uçuş planlama amaçlı kullanılamaz.*
