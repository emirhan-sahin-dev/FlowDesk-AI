# FlowDesk AI kullanım kılavuzu

## Asistanla doğrudan sohbet et

[AI ile dene](https://flowdesk-ai-demo.netlify.app/#try) bağlantısını aç. Bu deneme temsilcinin gelen kutusunda kayıt açmaz. **Yeni sohbet** ile sekmedeki deneme geçmişini ve örnek sipariş işlemlerini temizleyebilirsin. Yalnızca hayalî bilgiler kullan.

**Karmaşık sorularda OpenAI desteği** canlı sayfada başlangıçta açık. Uygun sorular, önceki en fazla üç müşteri sorusuyla birlikte Netlify üzerinden OpenAI’a iletilebilir. Bunu kapatırsan yanıtlar cihazında hazırlanır. Tüm ziyaretçiler için ortak sınır Türkiye saatiyle günde 20, ayda 150 denemedir. Sınır dolarsa veya hizmete ulaşılamazsa yerel asistan devam eder.

- **Örnek siparişlerim** bölümünde **Lina keten kırlent** ürününü seç. “Kaç günüm kaldı?” diye sor. **İade kodu oluştur** seçeneğini dene. Onay verirsen örnek bir kod oluşur. **Param ne zaman yatar?** ile devam et. Bu işlemler sadece demoda geçerli.
- **Ada duvar rafı** ürününde son kargo hareketini sor. **Mira masa lambası** için iptal talebi oluşturup talebin onay beklediğini kontrol et. Örnek siparişler cihazda işlenir.

- **Kayıp kargo** seçeneğini dene. Ardından “Komşularıma da sordum, bulamadım” yaz. Asistanın teslimat kaydını kontrol etmeyi önermesini bekle.
- “Kargo ücreti nedir?” diye sor. Ardından “Sepetim 850 TL” ve “Peki ya 1.200 TL?” yaz. Bilgi bankasındaki ücretsiz kargo sınırını nasıl uyguladığını incele.
- “9 gün önce teslim aldım, iade edebilir miyim?” diye sor. Mağazanın 14 günlük örnek politikasına göre kalan süreyi ve gösterilen kaynağı kontrol et.
- “İade etmek istemiyorum, adresimi değiştirmek istiyorum” yazarak asistanın talebin değiştiğini anlayıp anlamadığını dene.

[Temsilci ekranında](https://flowdesk-ai-demo.netlify.app/) bir görüşmeyi açıp **Görüşme özeti** bölümünden önerilen adımı ve dayanakları incele. Güven düzeyi bir tahmindir. Yanıtı göndermeden önce kontrol et.

## Temsilci ve müşteri arasında mesajlaş

İnteraktif demoyu masaüstünde aç. Mobilde sol üstteki menüyü kullan. Demoda örnek mağaza, 10 talep ve 11 bilgi bankası belgesi var. Sadece örnek bilgiler kullan.

1. **Müşteri ekranı** bağlantısını aç. Yeni sekmede Deniz Kaya adına bir iade sorusu hazır gelir. **Görüşmeyi başlat** düğmesine bas. Yerel asistanın yanıtından sonra “9 gün önce geldi” yaz. **Sorunum çözüldü** ile görüşmeyi kapatabilir veya **Temsilciye bağlan** ile otomatik yanıtları durdurabilirsin. Bu demoda temsilci rolünü diğer sekmede sen üstlenirsin.
2. Önceki sekmede **Gelen kutusu** listesinin en üstündeki Deniz Kaya kaydını aç. Sağdaki **AI Asistan** bölümünde öneri ve kaynak gösterilir. Dar ekranlarda **AI asistan** düğmesine dokun.
3. **İptal ve iade koşulları** belgesini aç. Önerideki 14 günlük sürenin mağaza belgesiyle eşleştiğini kontrol et.
4. **İç not** sekmesinde ekibe bir not yaz. Müşteri ekranında görünmediğini kontrol et.
5. Temsilciye geçtikten sonra gerekirse **Taslağı kullan** düğmesine bas. Yanıtı düzenleyip **Gönder** düğmesine bas. Yanıtın müşteri sekmesine geldiğini kontrol et.
6. **Çöz** düğmesine bas. Müşteri sekmesinden yeni bir soru gönder. Talep tekrar açılır.

Tarayıcı demosu sekmeler arasında aynı cihazın yerel depolamasını kullanır. Gizli pencere veya farklı tarayıcı ayrı veri tutar. Dosyayı doğrudan açtığında sekmelerin eşleşmediği bir tarayıcı kullanıyorsan paneldeki **Müşteri mesajı** ile örnek bir gelen mesaj ekleyebilirsin. Sol altta hesap menüsünden **Demoyu sıfırla** seçeneği örnek verileri geri yükler.

## Windows üzerinde tam sürüm

ZIP paketini tamamen ayıkla. Hazır dağıtım paketinde derlenmiş web dosyaları bulunur. Python 3.12 kuruluysa **Baslat.cmd** dosyasını çalıştır. İlk açılışta Python bağımlılıkları için internet gerekir. GitHub kaynaklarından başlıyorsan Node.js 24 ve npm de gerekir. Terminal açıkken aşağıdaki ekranları ayrı sekmelerde kullanabilirsin.

- [Temsilci paneli](http://127.0.0.1:8000)
- [Müşteri sohbeti](http://127.0.0.1:8000/customer)
- [Swagger API ekranı](http://127.0.0.1:8000/docs)

Uygulamayı durdurmak için terminalde Ctrl+C tuşlarına bas. Yerel veriler **backend/data/desktop.db** dosyasına kaydedilir. İlk kurulumda varsayılan olarak örnek hesap açılır. Oturumu kapatırsan **Demo hesabını aç** seçeneğiyle geri dönebilirsin. Bu başlatıcı yalnızca yerel deneme için tasarlandı.

## Deneyebileceğin diğer senaryolar

| Deneme | Beklenen sonuç |
|---|---|
| Müşteri olarak “Kargom hâlâ gelmedi” yaz. | Olumsuz duygu etiketi görünür. Etkin örnek kural talebin önceliğini yükseltir. |
| Bilgi bankasına “Hediye kartları 180 gün geçerlidir.” başlıklı ve aynı içeriğe sahip bir belge ekle. | Yeni bir talepte hediye kartının geçerliliğini sorunca belge kaynak olarak görünür. |
| “Beden değişimi nasıl yapılır?” diye sor. | Başlangıç belgelerinde açık bir değişim kuralı yoksa ekibin incelemesi istenir. |
| Bir görev ekle, temsilci seç ve **Görevler** sayfasından tamamla. | Görevin durumu konuşmanın detaylarında güncellenir. |
| **Otomasyonlar** içinde her yeni talep için görev oluşturan bir kural kaydet. | Bundan sonra açılan taleplere görev eklenir. |
| Sol üstte Nova Studio yerine Atlas seç. | Ayrı bir çalışma alanı açılır. Önceki mağazanın kayıtları görünmez. |

## Tam sürümün farkı

Tarayıcı demosu Türkçe niyet sınıflandırma modeli, diyalog kuralları ve bilgi bankasıyla yanıt önerir. Eğitim verilerini ve modelin sınırlarını [model açıklamasında](../model/README.md) inceleyebilirsin. Sunuculu sürüm ayrıca oturum ve rol kontrolü, PostgreSQL veya SQLite, canlı WebSocket iletimi, PDF metni çıkarma, webhook, MCP ve n8n entegrasyonu sunar. İsteğe bağlı OpenAI kullanımı için sunucuda API anahtarı gerekir. Yerel başlatıcı ücretli çağrıları kapalı tutar.

PostgreSQL ve Redis ile denemek için Docker Desktop açıkken proje kökünde `docker compose up --build` çalıştır. Aynı anda yerel başlatıcıyı çalıştırma. Kendi model bağlantın için **.env.example** dosyasının bir kopyasını **.env** adıyla oluştur. Örnek modda API çağrıları için hem `OPENAI_API_KEY` hem `ENABLE_DEMO_OPENAI=true` gerekir. Çağrılar ücret doğurabilir. Müşteri ekranından gelen anonim mesajlar yine yerel işlenir. Operatör, iki dairesel ok simgesiyle yeniden analiz isteyebilir.

Sohbet panelindeki WhatsApp, Instagram ve e-posta etiketleri örnektir. Bu sağlayıcılara gerçek mesaj iletimi için harici kanal bağlantısı gerekir. İptal veya geri ödeme talebi gerçek para hareketi başlatmaz.

[Proje ana sayfası](../README.md) · [İngilizce proje açıklaması](../README.en.md) · [Entegrasyon ayarları](integrations.md) · [Testler ve sınırlar](verification.md)
