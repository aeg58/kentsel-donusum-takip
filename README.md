# KENTDÖNÜŞÜM — Belediye Kentsel Dönüşüm Yönetim ve Takip Sistemi

Belediyelerin **6306 Sayılı Afet Riski Altındaki Alanların Dönüştürülmesi Hakkında Kanun** kapsamında riskli yapı başvurularını, CBS ada/parsel haritalarını, hak sahipliği (%50+1 salt çoğunluk) uzlaşmalarını, tahliye/yıkım güvenlik kontrollerini, kira yardımlarını ve saha denetim tutanaklarını uçtan uca takip edebilmeleri için geliştirilmiş web uygulamasıdır.

## Temel Özellikler

- **Genel Bakış (Yönetici Özeti):** Aktif dönüşüm dosyası, bağımsız bölüm/nüfus, %50+1 salt çoğunluk oranları, aylık kira yardımı tutarları, 9 aşamalı süreç hunisi, kanuni süre uyarıları ve mahalle bazlı risk/uzlaşma tablosu.
- **CBS Ada/Parsel Haritası:** Mahalle bölgeleri üzerinde Süreç Aşaması, Deprem Riski veya %50+1 Uzlaşma modlarına göre renklendirilen etkileşimli SVG kadastro haritası, fay/alüvyon zemin katmanı ve yakınlaştırma kontrolleri.
- **9 Aşamalı Süreç Yönetimi & 6306 Yıkım Güvenliği Kuralı:** Başvuru'dan İskan & Anahtar Teslim'e kadar aşama takibi. Elektrik, su, doğalgaz kesimleri ve asbest raporu onaylanmadan **Yıkım** veya sonraki aşamalara geçiş sistem tarafından engellenir.
- **%50+1 Salt Çoğunluk Hesaplayıcı:** Maliklerin arsa payları (`pay / payda`) üzerinden anlık uzlaşma yüzdesi hesaplanır.
- **Hak Sahipleri & Kira Yardımı:** KVKK maskeli kimlik bilgileri, canlı uzlaşma/tahliye/kira yardımı güncellemeleri, yeni hak sahibi ekleme ve **CSV İndir** dışa aktarımı.
- **Saha Denetim & Tutanaklar:** Karot, tahliye/altyapı, asbest/yıkım güvenliği ve beton denetim tutanaklarının kaydı ve filtrelenmesi.

## Mimari ve Teknoloji

Harici npm paketi gerektirmeden doğrudan **Node.js v24** yerleşik modülleriyle çalışır:
- **Backend:** `node:http` REST API + `node:sqlite` (`DatabaseSync`) — ilk çalıştırmada veritabanını otomatik oluşturur ve örnek belediye verileriyle doldurur.
- **Frontend:** Semantik HTML5 (`lang="tr"`), erişilebilir CSS tasarım sistemi ve modüler vanilla ES Modules (`public/`).

## Kurulum ve Çalıştırma

Gereksinim: **Node.js 24+** (`node:sqlite` desteği için).

```bash
# Uygulamayı başlat (varsayılan: http://127.0.0.1:4173)
npm start

# Entegrasyon ve iş kuralı testlerini çalıştır
npm test
```
