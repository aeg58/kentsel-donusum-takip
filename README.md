# KENTDÖNÜŞÜM V2 — Belediye, Müteahhit ve Malik Kentsel Dönüşüm Platformu

Türkiye ve özellikle İstanbul'daki **6306 / 7471 Sayılı Kanun** kapsamındaki kentsel dönüşüm süreçlerini **Belediye**, **Müteahhit** ve **Malik & Kiracı** rollerine özel 3 ayrı arayüz ve tam mobil uyumlu deneyimle yöneten uçtan uca takip ve erken uyarı sistemidir.

## V2 Yenilikleri ve Modüller

- **3 Ayrı Rol Paneli + Mobil Versiyon:**
  - **Belediye Paneli:** İlçe bazlı yönetici özeti, 9 aşamalı 6306/7471 süreç hunisi, **3B İstanbul Haritası**, proje envanteri (Tablo/Kanban), YAMBİS müteahhit kapasite/hayalet şantiye denetimi ve Sosyal/Kiracı Koruma Kalkanı.
  - **Müteahhit Paneli:** YAMBİS yetki sınıfı (`A–H`) & `%19` devreden KDV sermaye blokajı karnesi, **4 dilimli Yarısı Bizden hakediş takibi** (`%0 Ruhsat → %30 Subasman → %30 Kaba → %30 Sıva → %10 İskân`), BEDAŞ/AYEDAŞ `12–20 m²` trafo yeri, AYKOME/UKOME/komşu ankraj kontrolleri ve **3 Model Şantiye Fizibilite Simülatörü**.
  - **Malik & Kiracı Paneli:** Vatandaş profiline göre canlı `%50+1` oy kullanma, eski/yeni net alan kaybı (`NAKO`), **Yarısı Bizden vs. 8.000 TL Kira Yardımı (`m. 16/7` çakışma kuralı)** & 10 yıl (`2 yıl ödemesiz + TÜFE/2`) hesaplayıcısı, **Hazine Paydaşlığı & Ömür Boyu Sükna** talebi ve **Yargıtay 3. HD (`TBK m. 355`)** kiracı tahliye kalkanı.
  - **Mobil Deneyim:** `< 768px` cihazlarda otomatik alt navigasyon çubuğu, tek sütunlu kart düzeni, alt çekmece (*bottom-sheet*) ve masaüstünden test edilebilir **Mobil Görünüm** anahtarı.
- **3B İstanbul CBS Haritası (`MapLibre GL JS + OpenFreeMap + 3B İzometrik Yedek Motor`):**
  - İstanbul ilçelerinde (Kadıköy, Bakırköy, Bahçelievler, Avcılar, Fatih, Beşiktaş, Üsküdar, Maltepe, Zeytinburnu) **Mevcut Riskli Kütle ↔ Yeni Proje + Mansard Çatı** (İstanbul 14. İdare Mahkemesi 2026/281 iptal riski / kazanılmış hak göstergeli) 3B görselleştirmesi.
- **6306 Yıkım Güvenliği & Koruma Kalkanları:**
  - Elektrik, su, doğalgaz kesimleri ve asbest raporu onaylanmadan `Yıkım` aşamasına geçişi engelleyen güvenlik kapısı.
  - Arsa Payı Sapma Endeksi (`APSE > %15`), peşin tapu devri (`TMK m. 1023`), sınırsız vekaletname, H Grubu kapasite aşımı ve yıkılmayan binada yeni abonelik tespit eden **Karot Suistimali Avcısı**.

## Mimari ve Teknoloji

Harici npm paketi gerektirmeyen **Node.js v24** yerleşik modülleriyle çalışır:
- **Backend:** `node:http` REST API + `node:sqlite` (`DatabaseSync`) + `src/domain-rules.mjs` kural ve finansman motoru.
- **Frontend:** Semantik HTML5 (`lang="tr"`), responsive CSS tasarım sistemi ve modüler vanilla ES Modules (`public/`).

## Kurulum ve Çalıştırma

Gereksinim: **Node.js 24+** (`node:sqlite` desteği için).

```bash
# Uygulamayı başlat (varsayılan: http://127.0.0.1:4173)
npm start

# V2 entegrasyon ve mevzuat kuralı testlerini çalıştır
npm test
```
