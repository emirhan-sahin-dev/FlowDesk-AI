<p align="center"><strong>Türkçe</strong> &nbsp;|&nbsp; <a href="README.en.md">English</a></p>

<h1 align="center">FlowDesk AI</h1>

<p align="center">Türkçe müşteri desteği için mağaza kurallarına göre yanıt veren bir asistan ve canlı destek paneli.</p>

<p align="center">
  <a href="https://flowdesk-ai-demo.netlify.app/#try"><img src="docs/demo-tr.svg" alt="Canlı demoyu aç"></a>
</p>

<p align="center">
  <a href="https://flowdesk-ai-demo.netlify.app/">Destek paneli</a> ·
  <a href="https://flowdesk-ai-demo.netlify.app/#customer">Müşteri sohbeti</a> ·
  <a href="docs/FlowDesk-AI.mp4">24 saniyelik tanıtım</a>
</p>

[![FlowDesk gelen kutusunda müşteri görüşmesi, yanıt taslağı ve taslağın dayandığı mağaza kuralları](docs/inbox.png)](https://flowdesk-ai-demo.netlify.app/)

**“Kırlenti dokuz gün önce teslim aldım. Hâlâ iade edebilir miyim?”** FlowDesk, mağazanın 14 günlük iade süresini kontrol eder, müşteriye beş günü kaldığını söyler ve örnek iade kodu oluşturmadan önce onayını ister. Müşteri sohbetinde bir temsilci devreye girerse önceki mesajları ve yanıtın dayandığı belgeyi aynı ekranda görebilir.

Projeyi [Emirhan Şahin](https://github.com/emirhan-sahin-dev) yapay zekâ desteğiyle geliştirdi.

[Çevrimdışı demoyu indir](docs/FlowDesk-Demo.zip?raw=true) · [Kullanım kılavuzu](docs/KULLANIM.md) · [Entegrasyonlar](docs/integrations.md) · [Test sonuçları](docs/verification.md)

## Demoda neler deneyebilirsiniz?

**Kayıp kargo** örneğiyle başlayın. “Kargom teslim edildi görünüyor ama bana ulaşmadı.” yazın. Ardından “Komşularıma da sordum, bulamadım.” diye devam edin. Asistan önceki mesajı dikkate alarak bir sonraki adımı önerir. Yanıtın altındaki belgeyi açıp önerinin hangi kurala dayandığını inceleyebilirsiniz.

- **İade kodu oluşturun.** **Örnek siparişlerim** bölümünden **Lina keten kırlent** ürününü seçin. İade kodu isteyin, işlemi onaylayın ve “Param ne zaman yatar?” diye sorun. Üç örnek siparişte yapılan değişiklikler yalnızca o sekmede geçerlidir. Gerçek ödeme veya iade işlemi yapılmaz.
- **Kargo hesabını sınayın.** “Sepetim 850 TL. Ücretsiz kargo için ne kadar eksik?” diye sorun. Ardından “150 TL daha eklersem?” yazın. Sepet tam 1.000 TL olur. Mağaza yalnızca bu tutarın üzerindeki siparişlerde ücretsiz kargo sunduğu için bir kuruş daha gerekir.
- **Görüşmeyi devralın.** [Müşteri sohbetini](https://flowdesk-ai-demo.netlify.app/#customer) ve [destek panelini](https://flowdesk-ai-demo.netlify.app/) aynı tarayıcıda iki ayrı sekmede açın. Bir sipariş için kartınızda iki çekim göründüğünü yazın. Asistan, bekleyen provizyonla kesinleşmiş iki ödeme için farklı adımlar önerir. **Temsilciye bağlan** seçeneği otomatik yanıtları durdurur. Diğer sekmede temsilci olarak görüşmeye devam edebilirsiniz.

### Tarayıcı demosu nasıl yanıt veriyor?

Asistan, sık sorulan soruları cihazda yanıtlamak için 333 örnek müşteri mesajıyla eğitilmiş bir [Türkçe niyet sınıflandırıcısı](model/README.md), 11 mağaza belgesi ve konuşmanın akışını izleyen kurallar kullanır. **AI ile dene** bölümündeki görüşme sekmenin belleğinde kalır. Destek paneli ve müşteri sohbeti ise örnek kayıtları tarayıcının yerel depolama alanında tutar.

**Yalnızca örnek bilgiler kullanın.** Canlı demoda **Karmaşık sorularda OpenAI desteği** varsayılan olarak açıktır. Bu seçenek açıkken bazı sorular, önceki en fazla üç müşteri sorusu ve herkese açık mağaza kurallarıyla birlikte Netlify üzerinden OpenAI’a gönderilebilir. Kişisel bilgi filtreleri her hassas veriyi tanıyamayabilir. Bu işlevin temsilci gelen kutusuna erişimi yoktur.

Yanıtları tamamen cihazda hazırlamak için OpenAI desteğini kapatabilirsiniz. Örnek siparişlerde, müşteri sohbetinde, bilgi bankası değiştirildiğinde ve çevrimdışı sürümde yerel asistan çalışır.

Gelişmiş yanıtlar için tüm ziyaretçilerin paylaştığı sınır, Türkiye saatiyle **günde 20, takvim ayında 150 denemedir**. Netlify Blobs her deneme için bir kullanım kaydı tutar. Başarısız denemeler de kotadan düşebilir. Sınır dolduğunda, depolama hizmetine erişilemediğinde veya üretilen yanıt doğrulamadan geçmediğinde tarayıcı yerel yanıtı gösterir. Ayrıntılar için [yayınlama kılavuzuna](hosting/README.md) bakın.

## Kurulum yapmadan çevrimdışı kullanım

[Demo ZIP dosyasını](docs/FlowDesk-Demo.zip?raw=true) indirip bir klasöre çıkarın. **FlowDesk-AI.html** dosyasını güncel bir masaüstü tarayıcısında açın. **Müşteri ekranı** bağlantısı ikinci bir sekme açar. Örnek veriler ve yerel asistan pakete dahildir. Hesap veya API anahtarı gerekmez.

## Uygulamayı bilgisayarınızda çalıştırın

PostgreSQL, pgvector ve Redis ile çalıştırmak için proje kökünde Docker Compose v2 ile aşağıdaki komutu kullanın.

```sh
docker compose up --build
```

[Destek panelini](http://127.0.0.1:8000) ve [müşteri sohbetini](http://127.0.0.1:8000/customer) ayrı sekmelerde açın. Demo, örnek çalışma alanında otomatik oturum açar. API anahtarı gerekmez. Verileri koruyarak servisleri durdurmak için `docker compose down` komutunu çalıştırın.

SQLite ile çalıştırmak için Python 3.12, Node.js 24 ve npm kullanın. Windows’ta **Baslat.cmd** dosyasına çift tıklayabilir veya desteklenen sistemlerde şu komutu çalıştırabilirsiniz.

```sh
python scripts/start.py
```

Başlatıcı sanal ortamı oluşturur, API bağımlılıklarını yükler, gerekirse web arayüzünü derler ve uygulamayı yerel adreste açar. Arayüzü değiştirdikten sonra yeniden derlemek için komuta `--build` ekleyin. Başlatıcı her zaman yerel asistanı ve ayrı bir SQLite dosyasını kullanır. Sağlayıcı ve veritabanı ayarlarını kendiniz belirlemek için aşağıdaki geliştirme adımlarını izleyin.

> Demo modunda örnek bir yönetici hesabı açılır. Bu modu yalnızca kendi bilgisayarınızda örnek verilerle kullanın. Oturumu kapatırsanız `demo@flowdesk.local` adresi ve `Flowdesk!2026` parolasıyla yeniden giriş yapabilirsiniz.

### İki dakikada destek akışını deneyin

1. Müşteri sekmesinde örnek bir ad ve e-posta adresi girin. **“Ürünümü kaç gün içinde iade edebilirim?”** sorusuyla görüşmeyi başlatın.
2. **Gelen kutusu** bölümünde yeni talebi açın. Asistanın önerdiği 14 günlük süreyi bağlantılı mağaza belgesiyle karşılaştırın.
3. **İç not** sekmesinden bir not ekleyin. Notun müşteri ekranında görünmediğini kontrol edin.
4. **Taslağı kullan** ile yanıtı düzenleyin, **Gönder** düğmesine basın ve mesajın müşteri sekmesine ulaştığını kontrol edin.
5. **Çöz** düğmesiyle talebi kapatın. Müşteri yeni bir mesaj yazdığında talep yeniden açılır. Öncelik kuralını denemek için bir şikâyet gönderin.

## Özellikler

| Alan | Neler yapabilirsiniz? |
|---|---|
| Destek paneli | Görüşmeleri arayın ve duruma, kanala veya temsilciye göre filtreleyin. Talep atayın, iç not ve görev ekleyin. Her talebin yanıt taslağı ayrı tutulur. |
| Müşteri sohbeti | FastAPI sürümünde ziyaretçi oturumu 24 saat boyunca tek bir görüşmeye erişim sağlar. Onaylanmış mesajlar WebSocket üzerinden güncellenir. |
| Bilgi bankası | Metin içeren PDF, Markdown veya UTF-8 metin dosyaları ekleyin. Bir belgeyi düzenlediğinizde o belgeye bağlı taslaklar geçersiz olur. |
| Asistan | Türkçe mesajların amacını ve duygu tonunu inceleyin. Departman ayarlarını düzenleyin, yanıt önerilerini ve kaynaklarını kontrol edin. |
| Otomasyon | Görsel kural editörüyle departman atayın, önceliği yükseltin veya görev oluşturun. Varsayılan kural, 24 saat yanıtsız kalan talepler için ekibe takip görevi açar. |
| Ekip | Yönetici ve temsilci rollerini tanımlayın. Üyelik yetkilerine göre çalışma alanları arasında geçiş yapın. Her alanın kayıtları ayrıdır. |
| Raporlar | Talep dağılımını, asistan çağrılarını ve tahmini model kullanımını izleyin. |
| Entegrasyonlar | Kimlik doğrulamalı webhook ile olayları alın, yinelenen kayıtları önleyin ve müşteriye açık mesajlara erişin. n8n akışı, Postman koleksiyonu ve üç salt okunur MCP aracı dahildir. |

![Olumsuz mesajlar için otomasyon kuralı oluşturma ekranı](docs/automations.png)

<details>
<summary>Diğer ekran görüntüleri</summary>

![Bilgi bankası](docs/knowledge.png)
![Raporlar](docs/reports.png)
![Çevrimdışı demoda müşteri ekranı](docs/visitor.png)
<img src="docs/mobile.png" width="320" alt="Mobil görüşme ekranı">
<img src="docs/customer.png" width="320" alt="Mobil müşteri iletişim formu">

</details>

## Mimari

FastAPI, statik olarak derlenen Next.js arayüzünü ve API’yi aynı adresten sunar. Her değişiklik, ilgili çalışma alanının kayıtlı durumunu ve sürüm numarasını günceller. WebSocket bildirimi alan yetkili istemciler güncel verileri yeniden çeker. Redis bu bildirimleri süreçler arasında iletir. Düzenli sürüm kontrolleri, kaçırılan güncellemelerin alınmasını sağlar.

```mermaid
flowchart TD
  C[Müşteri sohbeti] --> V[Ziyaretçi oturumu]
  W[Harici iş akışı] --> H[Webhook ve olay kimliği kontrolü]
  V --> S[FastAPI destek servisi]
  H --> S
  D[Next.js temsilci paneli] --> S
  S --> R[Kurallar ve hatırlatmalar]
  S --> A[Asistan ve kaynak arama]
  A --> L[Yerel yanıt taslakları]
  A --> O[İsteğe bağlı OpenAI ve pgvector]
  R --> DB[(SQLite veya PostgreSQL)]
  S --> DB
  DB --> B[Sürüm kontrolü ve Redis]
  B --> X[WebSocket bildirimleri]
  X --> D
  X --> C
```

| Katman | Kullanılan teknolojiler |
|---|---|
| Arayüz | Next.js, React, TypeScript, Tailwind CSS, Lucide ve uygulamayla sunulan Inter yazı tipi |
| Sunucu | Python, FastAPI, Pydantic, Uvicorn, WebSocket ve pypdf |
| Veri | Yerel geliştirmede SQLite veya psycopg ile PostgreSQL, isteğe bağlı pgvector vektör önbelleği ve Redis Pub/Sub |
| Asistan | Türkçe metin arama, isteğe bağlı OpenAI Responses API, yapılandırılmış çıktı ve yalnızca görüşmeye bağlı siparişi okuyan işlev |
| Doğrulama | Pytest, Playwright, Postman ve derleme, test, konteyner başlatma kontrollerini çalıştıran GitHub Actions iş akışı |

### Yanıtlar hangi bilgilere dayanıyor?

Yerel asistan, soruyla eşleşen belge bölümlerini sıralar ve ilgili cümleleri seçer. Tarayıcı sürümünde eğitilmiş sınıflandırıcı ile TypeScript konuşma kuralları birlikte çalışır. Asistan, iade için kalan süreyle geri ödemenin banka hesabına yansıma süresini ayırır. Ücretsiz kargo eşiğini kuruş hassasiyetinde hesaplar.

Sunucudaki isteğe bağlı OpenAI entegrasyonu, belgeleri anlamsal benzerliğe göre yeniden sıralayabilir ve modelden belirli bir şemaya uygun yanıt ister. Yanıt geçersizse veya model bilinmeyen bir kaynak gösterirse yerel asistan devreye girer. Oturum açmış bir temsilci yeniden analiz isteyene kadar ziyaretçi mesajları yerel olarak işlenir.

FastAPI sürümünde sipariş bilgileri doğrulanmış webhook verilerinden veya örnek kayıtlardan gelir. Model yalnızca ilgili görüşmeye bağlanmış siparişi okuyabilir. Sunucunun hazırladığı her taslağı temsilci kontrol edip gönderir. Asistanın gerçek ödeme veya sipariş iptal sistemlerine erişimi yoktur. Yerleşik web sohbeti temsilci yanıtlarını müşteriye iletir. WhatsApp, Instagram ve e-posta üzerinden gerçek mesajlaşma için ayrıca sağlayıcı bağlantısı gerekir.

Sağlayıcı ayarlarını, veri işleme adımlarını ve MCP komutlarını [entegrasyon kılavuzunda](docs/integrations.md) bulabilirsiniz. [n8n iş akışını](integrations/flowdesk-n8n.json) ve [Postman koleksiyonunu](integrations/FlowDesk.postman_collection.json) doğrudan içe aktarabilirsiniz.

## Geliştirme ve testler

Bağımlılıkları yüklemeden önce Python 3.12 sanal ortamını etkinleştirin. Windows Komut İstemi’nde `.venv\Scripts\activate`, macOS veya Linux’ta `source .venv/bin/activate` komutunu kullanın.

```sh
python -m pip install -r backend/requirements.txt
python -m pytest -q backend
node scripts/train-intent.mjs --check
node scripts/evaluate-intent.mjs
node --test scripts/*.test.mjs
cd web
npm ci
npm run build
npm run check
npm run demo
npx playwright install chromium --only-shell
npm test
cd ..
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

- Sunucu çalışırken [etkileşimli API belgelerine](http://127.0.0.1:8000/docs) ve [servis durumuna](http://127.0.0.1:8000/api/health) erişebilirsiniz.
- `web/demo/index.html` tek başına çalışır. Örnek kayıtları tarayıcıda saklar. **Müşteri ekranı** ikinci bir sekme açar. Bu sürümde API anahtarı veya sunucu kimlik doğrulaması bulunmaz.
- Arayüz değişikliklerinden sonra statik istemciyi yeniden derleyin. Next.js geliştirme sunucusu tek başına API sağlamaz. Tarayıcı testleri kendi geçici sunucusunu başlatır.
- [GitHub Actions iş akışı](.github/workflows/verify.yml) uygulamayı derler, geçici servislerle test eder ve bağımsız HTML demosunu indirilebilir bir dosya olarak sunar.

## Dağıtım ve kullanım sınırları

FlowDesk küçük bir destek ekibi ve yerel denemeler için tasarlandı. Her çalışma alanının durumu tek bir JSON kaydında saklanır. Temsilci, yetkili olduğu çalışma alanının tüm verilerini alır. Büyük gelen kutuları için sayfalama, daha dar kapsamlı sorgular ve daha küçük veri gruplarını güncelleyen işlemler gerekir. Modelden yanıt beklerken veritabanı yazma işlemi açık kalabildiğinden yüksek trafikte görev kuyruğu kullanılması önerilir.

Özel bir kurulumda boş bir veritabanıyla başlayın. `DEMO_MODE=false` ayarını yapın, `ADMIN_EMAIL` değerini girin, en az 12 karakterlik güçlü bir `ADMIN_PASSWORD` belirleyin ve örnek veritabanı parolasını ilk başlatmadan önce değiştirin. Docker Compose, [.env.example](.env.example) dosyasından oluşturacağınız yerel `.env` dosyasını okur. Elle başlatılan sunucu ise süreç ortam değişkenlerini kullanır.

Gizli bilgileri Git deposuna eklemeyin. Bağlantı adresinde kullanılan veritabanı parolası için URL ile uyumlu karakterler seçin. Kullanılmıyorsa müşteri girişini devre dışı bırakın. Uygulamayı ağa açmadan önce TLS ve güvenli çerezleri yapılandırın, erişimi sınırlandırın, dosya ve iletişim bilgilerinin saklama sürelerini gözden geçirin. Yedekleri ve sağlayıcı izinlerini doğrulayın. Projedeki Compose ayarları uygulamayı yalnızca yerel bilgisayardan erişilebilir şekilde başlatır.

Tarayıcı sürümüne dahil edilen bileşenler için [üçüncü taraf lisanslarına](docs/THIRD_PARTY.txt) bakabilirsiniz.
