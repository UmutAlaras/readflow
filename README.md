# Okur — Sade EPUB Okuyucu

Mobilde ve bilgisayarda sade, hızlı, sunucusuz çalışan EPUB okuyucu. Yüklediğin kitaplar, kaldığın yer, ayraçların ve notların tamamen kendi tarayıcında (`IndexedDB` + `localStorage`) saklanır; hiçbir sunucuya dosya gönderilmez.

## Özellikler

- **Sonsuz scroll okuma:** Bölümler arası kesintisiz dikey akış, üste sabit ince ilerleme çubuğu, mevcut bölüm adı, `%` ilerleme ve tahmini kalan okuma süresi.
- **Mini Ayraç + otomatik kaldığın yer:**
  - Üstteki **Ayraç** simgesine basarak, paragrafa dokunup açılan bardan seçerek ya da doğrudan **paragrafa çift tıklayarak** tam o satıra kırmızı ayraç şeridi koyabilirsin.
  - Başka bir yere kaydırdığında sağ altta beliren **Ayraca dön** butonuyla tek dokunuşta geri dönersin.
- **Paragrafa tıkla, not ekle:**
  - Telefonda veya bilgisayarda herhangi bir paragrafa dokunduğunda açılan hızlı bardan **Not Ekle** diyerek alıntıya bağlı not yazabilirsin.
  - Not eklenen paragrafın altında sade bir not kartı görünür; dokunarak düzenleyip silebilirsin.
  - Menüdeki **Notlar** sekmesinden tüm notlarını tek yerde görebilir ve **Markdown (`.md`)** olarak dışa aktarabilirsin.
- **Monokrom + 4 tema:** Açık, Sepya, Koyu ve Gece (OLED siyah) temaları + tek tık Koyu/Açık geçişi.
- **Yazı ayarları (`Aa`):** 4 yazı tipi (*Kitap, Sade, Edebi, Rahat*), 14–28 px boyut, satır aralığı ve masaüstü sütun genişliği.
- **İçindekiler ve kitap içi arama:** Bölüm ağacı, ek ayraçlar ve Türkçe uyumlu metin arama.

## Nasıl Kullanılır?

- **Bilgisayarda:** `index.html` dosyasını tarayıcıda doğrudan açıp `.epub` dosyanı seç veya pencereye sürükle.
- **Telefonda (aynı Wi-Fi üzerinden):** `Telefondan-Ac.bat` dosyasını çalıştır; ekranda çıkan `http://192.168.x.x:8080` adresini telefon tarayıcısından aç.
- **Web'de barındırma:** Tamamen statik HTML/CSS/JS olduğu için GitHub Pages, Cloudflare Pages veya Netlify'a doğrudan yüklenebilir.

## Klavye Kısayolları (Masaüstü)

- `D`: Açık / Koyu mod geçişi
- `B`: Bulunduğun yere Mini Ayraç koy / kaldır
- `G`: Mini Ayraca git
- `N`: Seçili veya üstteki paragrafa not ekle
- `T`: İçindekiler menüsünü aç
- `+` / `-`: Yazı boyutunu büyüt / küçült

## Lisans

[MIT](LICENSE)
