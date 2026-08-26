# Imalat PDF ve Stok Hesap Analizi

Bu dokuman, uygulamada imalat PDF olusurken hangi kalemlerin nasil hesaplandigini ve stok dusumu/rezervasyonunda hangi miktarlarin kullanildigini aciklar. Amac, son kullaniciya teslim edilmeden once eksik recete ve stok takip noktalarini netlestirmektir.

## 1. PDF Hesap Akisi

Imalat PDF icin ana veri `preparePdfDataForDesign` fonksiyonunda hazirlanir.

Akis:

1. Tasarimdan panel/olcu ozeti cikarilir.
2. Secili uretim profil sistemi ve firma uretim kurallari yuklenir.
3. Kasa, kanat, orta kayit, cam, destek saci ve aksesuar hesaplari yapilir.
4. Profil cubuk kesim optimizasyonu yapilir.
5. Uretim malzeme ozeti ve stok uygunlugu olusturulur.
6. PDF sadece bu hazirlanan veriyi gosterir; PDF renderer kendi basina yeni kesim matematigi yapmaz.

Kaynaklar:
- `src/features/quotes/services/pdfDataPreparationService.ts`
- `src/domain/production-calculation/fullDesignProductionEngine.ts`
- `src/domain/pdf/pdfViewModels.ts`
- `src/features/quotes/services/pdfService.ts`

## 2. Kasa / Kanat / Orta Kayit Profil Kesimleri

Profil kesimlerinde ana prensip:

`referans olcu +/- firma kesim kural degeri + kaynak payi = nihai kesim boyu`

Kural `ADD` ise referans olcuye eklenir, `SUBTRACT` ise referans olcuden dusulur.

Kaynak payi:

- `MACHINE_HANDLES` veya `NONE`: ek kaynak payi uygulanmaz.
- `ADD_TO_CUT` ve `PER_PIECE_TOTAL`: parca basina tanimli kaynak payi eklenir.
- `ADD_TO_CUT` ve `PER_CUT_END`: kaynak payi, kaynakli uc sayisi ile carpilir.

Parca bazinda:

- Kasa: dis genislik ve dis yukseklik referans alinir. Normal dikdortgende 2 yatay + 2 dikey parca uretilir.
- Egimli ust kasa: alt yatay, ust egimli, sol dikey, sag dikey olarak 4 parca uretilir. Ust egimli boy `sqrt(genislik^2 + egim dususu^2)` ile hesaplanir.
- Orta kayit: tasarim layout splitlerinden gelir. Dikey split icin gercek uzunluk yukseklik, yatay split icin gercek uzunluk genisliktir. 2 adet uretilir.
- Kanat: sabit olmayan paneller icin uretilir. Her acilir panelde 2 yatay + 2 dikey kanat parcasi vardir.
- Kapi kanadi: `door-left` ve `door-right` acilimlari kanat yerine kapi kanadi olarak hesaplanir.

Bloklayan durumlar:

- Profil sistemi yoksa veya dogrulanmamis ise.
- Kasa profil kodu yoksa.
- Ilgili profil tipi icin aktif kesim kurali yoksa.
- Kaynak payi veya kaynak payi uygulama sekli eksikse.
- Hesap sonucu 0 veya negatif cikarsa.

## 3. Cam Hesabi

Cam hesabi panel bosluklarindan calisir. Camsiz uretim tiplerinde cam hesabi bos gecer.

Cam referanslari:

- Sabit panel: `FIXED_GLAZING_OPENING`
- Normal acilir kanat: `SASH_INNER_OPENING`
- Kapi: `DOOR_GLAZING_OPENING`

Formul:

`cam eni = panel/bosluk eni +/- cam kural eni`

`cam boyu = panel/bosluk boyu +/- cam kural boyu`

Camlar ayni cam tipi, kalinlik, en ve boy ile gruplanir; adet artirilir.

Ek kontrol:

- Profil sisteminde `glassMinMm` veya `glassMaxMm` varsa secili cam kalinligi buna gore kontrol edilir.
- Kural yoksa, kural dogrulanmamis ise veya cam olcusu 0/negatif ise uretim guvenligi bloklanir.

## 4. Destek Saci Hesabi

Destek saci hesaplari basarili PVC kesim sonuclarindan turetilir.

Akis:

1. Her basarili PVC kesimi kaynak parca olarak alinir.
2. Destek saci gerekiyorsa uygun destek saci profili aranir.
3. Uygun sac kesim kurali bulunur.
4. Referans uzunluk secilir:
   - `PVC_FINAL_CUT_LENGTH`: kaynak payi dahil nihai PVC kesim boyu.
   - `PVC_BASE_CUT_LENGTH`: kaynak payi eklenmeden onceki kesim boyu.
5. Formul uygulanir:

`destek saci boyu = referans PVC boyu +/- sac kural degeri`

Adet:

- `ONE_PER_SOURCE_PIECE`: her PVC parca icin 1 adet sac.
- `NONE`: hesap sonucunda miktar 0.
- `CUSTOM`: su anda bloklayici kabul edilir.

Destek saci BOM'u ayrica cubuk optimizasyonuna girer ve gercek stok ihtiyacina `REINFORCEMENT / BAR` olarak baglanir. Boylece destek saci rezerve edilebilir ve uretime cikista stoktan dusulebilir.

## 5. Cam Citasi Durumu

Profil tipleri icinde `GLAZING_BEAD` tanimli ve profil sistemi icinde cam citasi kodu/uyumlulugu tutuluyor.

Mevcut hesapta:

- Cam hesabi kurallarinda `glazingBeadProfileId` filtre ve izleme amaciyla kullanilabiliyor.
- Basarili cam sonuclarindan cam citasi kesim satirlari turetilir.
- Yatay cita boyu: `cam eni - glazingBeadHorizontalDeductionMm`
- Dikey cita boyu: `cam boyu - glazingBeadVerticalDeductionMm`
- Her cam icin 2 yatay + 2 dikey cita satiri uretilir.
- Cita satirlari `GLAZING_BEAD` profil tipiyle `Imalatta Kullanilacak Urunler` ve cubuk kesim/stok planina girer.

Blok/uyari durumlari:

- Cam citasi kodu yoksa cita kesimi uretilmez ve PDF uyarisi verilir.
- Yatay/dikey cita dusum degeri yoksa cita kesimi uretilmez ve PDF uyarisi verilir.
- Hesap sonucu 0 veya negatif cikarsa cita kesimi uretilmez ve PDF uyarisi verilir.

## 6. Aksesuar Hesabi

Aksesuar hesaplari firma `ACCESSORY` kurallarindan calisir.

Hedefler panel acilimina gore uretilir:

- Sabit: `FIXED_WINDOW`
- Sol/sag acilir: `TURN_SASH` ve `SASH`
- Vasistas: `TILT_SASH` ve `SASH`
- Cift acilim: `TILT_AND_TURN_SASH` ve `SASH`
- Kapi: `DOOR` ve `DOOR_SASH`

Formuller:

- `FIXED_PER_TARGET`, `PER_SASH`, `PER_DOOR`: kuraldaki miktar direkt kullanilir.
- `PER_METER`: `hedef uzunlugu / 1000 * kural miktari` uygulanir. Hedef uzunluk once `lengthMm`, yoksa `heightMm`, yoksa `widthMm` alinir.
- `CUSTOM`: su anda bloklayici kabul edilir.

Aksesuarlar ayni `accessoryId + unit` ile gruplanir ve miktarlar toplanir. Kuraldaki aksesuar artik gercek envanter karti ile eslesmek zorundadir. Eslesme `InventoryItem.itemType = ACCESSORY` ve `InventoryItem.referenceId = accessoryId` uzerinden yapilir. Stok kodu ve malzeme adi gercek envanter kartindan alinir.

Bloklayan durumlar:

- Aksesuar kuralinin olmamasi.
- Ayni hedefe ayni ozellikte birden fazla kural eslesmesi.
- Kuralda aksesuar id/kategori/birim eksigi.
- Kuraldaki aksesuar gercek stok/katalog kaydinin bulunamamasi.
- Adet kuralinin eksik veya gecersiz olmasi.
- Kuralin dogrulanmamis olmasi.

## 7. Profil Cubuk Optimizasyonu

Basarili kasa/kanat/kayit kesimleri stok cubuk planina cevrilir.

Akis:

1. Kesimler profil id, renk ve varyanta gore gruplanir.
2. Uzun parcadan kisa parcaya siralanir.
3. Her parca mevcut ilk uygun cubuga yerlestirilir; sigmazsa yeni cubuk acilir.
4. Testere payi stratejisine gore tuketim hesaplanir:
   - `PER_PIECE_CUT`: her parca `kesim boyu + testere payi`.
   - `BETWEEN_PIECES_ONLY`: cubuktaki ilk parcada testere payi yok, sonraki parcalarda eklenir.
5. Gerekli cubuk sayisi, toplam kesim boyu, testere kaybi ve kalan fire hesaplanir.

Bloklayan durumlar:

- Cubuk boyu yoksa.
- Testere payi yoksa.
- Testere payi stratejisi secilmemisse.
- Bir parca cubuk boyundan uzunsa.
- Kesim boyu gecersizse.

Not: Profil cubuk optimizasyonu artik malzeme ozetindeki profil satirlarindan kurulur. Kasa, kanat, kayit ve cita satirlari kendi profil id/koduna gore uygun profil sistemiyle eslestirilmeye calisilir; stok boyu, testere payi, renk ve seri bilgisi bu eslesen profilden alinir. Eslesme bulunamazsa secili ana profil sistemi yedek olarak kullanilir.

## 8. Stok Ihtiyaci ve Stok Durumu

Yeni gercek stok akisinda stok ihtiyaci `buildStockRequirementsFromProduction` ile uretilir.

Stoga donusen kalemler:

- PVC profil: profil cubuk optimizasyonundan `BAR` biriminde gerekli cubuk sayisi.
- Destek saci: destek saci cubuk optimizasyonundan `REINFORCEMENT / BAR` biriminde gerekli cubuk sayisi.
- Aksesuar: aksesuar BOM satirindan adet/metre/set.
- Cam: cam BOM satirindan `PIECE` adet. Varsayilan politika siparise gore tedariktir.
- PVC dolgu panel: PVC panel secili panellerden `PVC_PANEL / M2` ihtiyaci.
- Sineklik: sineklik secili panellerden `INSECT_SCREEN / PIECE` ihtiyaci.
- Sarf: firma `PROCESSING` kurallari veya profil sisteminde `screwCountPerWindow` tanimliysa `CONSUMABLE` ihtiyaci.

Malzeme ozetindeki profil, cam, destek saci ve aksesuar miktarlari tasarim adediyle carpilir. Bu nedenle 3 adetlik pozda stok kontrolu 1 adetlik degil 3 adetlik toplam ihtiyaca gore yapilir.

Stok eslestirme:

- Stok karti aktif olmali.
- Takip politikasi `TRACKED` olmali.
- Malzeme tipi eslesmeli.
- `referenceId`, renk, varyant ve cubuk boyu eslesmeli.
- Birim ayni olmali.

Durumlar:

- `AVAILABLE`: Kullanilabilir stok yeterli.
- `PARTIAL`: Kismi stok var.
- `OUT_OF_STOCK`: Stok karti var ama kullanilabilir miktar yok.
- `MISSING_INVENTORY_ITEM`: Stok karti bulunamadi.
- `UNIT_MISMATCH`: Birim uyusmuyor.
- `NOT_TRACKED`: Stoktan takip edilmiyor.
- `PURCHASE_TO_ORDER`: Siparise gore tedarik edilecek.

## 8.1. Veri Giris Alanlari

Firma ayarlarinda uretim profil sistemi icin girilen teknik alanlar dogrudan hesaplamaya etki eder:

- Profil cubuk boyu, testere payi ve kerf stratejisi cubuk optimizasyonunda kullanilir.
- Cam citasi profil kodu ve yatay/dikey cam citasi dusumleri cam citasi kesim listesine girer.
- Destek saci uyumluluklari ve destek saci kesim kurallari destek saci BOM'una ve stok planina girer.
- Aksesuar BOM kurallari PDF aksesuar listesine ve `ACCESSORY` stok ihtiyacina girer.
- Sarf kurallari `PROCESSING` olarak kaydedilir; silikon, takoz, kopuk, dubel gibi kalemler PDF hazirliginda `CONSUMABLE` stok ihtiyacina donusur ve uretime cikista stoktan dusulur.

Stok karti `referenceId` degerleri:

- Aksesuar: aksesuar BOM kuralindaki `accessoryId`.
- Sarf: sarf kuralindaki referans kodu.
- PVC dolgu panel: `pvc-panel`.
- Sineklik: `insect-screen:fixed`, `insect-screen:sliding-horizontal`, `insect-screen:sliding-vertical`.
- Vida: `screw`.
- Profil ve destek saci: ilgili profil sistemi id/kodu.

Sarf kuralinda kullanilan hesap tipleri:

- `FIXED_PER_TARGET`: poz/adet basina sabit miktar.
- `PER_SASH`: acilir kanat adediyle carpilir.
- `PER_DOOR`: kapi panel adediyle carpilir.
- `PER_METER`: tasarim dis cevresi metre olarak hesaplanir ve miktarla carpilir.
- `CUSTOM`: otomatik stok ihtiyaci uretmez.

## 9. Stok Rezervasyon ve Dusum Mantigi

Is detay ekranindaki gercek stok akisinda kullanici once stok kontrolu yapar.

Rezervasyon:

`reservedQuantity = reservedQuantity + gerekli miktar`

Kosul:

`onHandQuantity - reservedQuantity >= gerekli miktar`

Uretime cikis / stok dusumu:

`onHandQuantity = onHandQuantity - gerekli miktar`

`reservedQuantity = reservedQuantity - gerekli miktar`

Kosul:

- Tuketilecek kadar rezerve stok olmali.
- Elde stok negatif olmamali.

Rezervasyon iptali:

`reservedQuantity = reservedQuantity - gerekli miktar`

Her hareket `idempotencyKey` ile kaydedilir; ayni hareket tekrar gonderilirse tekrar stok dusmemesi hedeflenir.

## 10. Kullanici Rolleri ve Ekran Yetkileri

Uygulamada kullanici akisi uc ana role ayrilir:

- `ADMIN`: tum ekranlari, fiyatlari, maliyetleri, stok ve firma ayarlarini gorur.
- `WORKSHOP`: atolyeye gonderilen isleri, imalat PDF'lerini, stok kontrol/uretime ayirma/uretime cikis adimlarini kullanir. Fiyat, maliyet, finans ve ayar ekranlarini gormez.
- `DESIGNER`: musteri, tasarim ve is emri olusturur. Fiyat, maliyet, finans, stok ve teknik ayar ekranlarini gormez.

Korunan alanlar:

- Fiyat/teklif ekranlari `VIEW_QUOTES` veya `VIEW_PRICES` yetkisine baglidir.
- Finans ekrani `VIEW_FINANCE` yetkisine baglidir.
- Stok ve urun ekranlari `VIEW_STOCK` yetkisine baglidir.
- Profil sistemi, profil parcalari, fiyat ayarlari, hareketler ve geri donusum gibi yonetim ekranlari `MANAGE_SETTINGS` veya `EDIT_PRICES` yetkisine baglidir.
- Atolye ve uretim PDF akisi `VIEW_WORKSHOP` yetkisine baglidir.
- Tasarim olusturma/duzenleme `MANAGE_DESIGNS` yetkisine baglidir.

Not: Bu fazda rol secimi cihazdaki lokal ayara yazilir ve uygulama ekranlarini/akislarini ayirir. Cok kullanicili kesin guvenlik icin sonraki fazda bu rol Firebase kullanici kaydina ve Firestore guvenlik kurallarina baglanmalidir.

Giris yol ayrimi:

- Firma kodu/lisans dogrulama once yapilir.
- Kullanici giriste rol secer ve secilen role ait sifreyi girer.
- Sifre, firma lisans kaydindaki role ozel sifreyle kontrol edilir. Uygulama icinde sabit genel sifre tutulmaz.
- Sifre dogruysa rol cihaz ayarina kaydedilir ve ilgili ekranlar acilir.
- Sifre dogrulanmadan, firma lisansi dogru olsa bile uygulama ana ekrana gecmez.
- Rol degistirme ekrani da secilen role ait sifreyi ister.

Lisans kaydinda tanimli olmasi gereken alan:

```json
{
  "rolePasswords": {
    "ADMIN": "firma-yonetici-sifresi",
    "WORKSHOP": "firma-atolye-sifresi",
    "DESIGNER": "firma-tasarim-sifresi"
  },
  "activeRoleSeats": {
    "ADMIN": "aktif-yonetici-cihaz-kullanici-id",
    "WORKSHOP": "aktif-atolye-cihaz-kullanici-id",
    "DESIGNER": "aktif-tasarim-cihaz-kullanici-id"
  }
}
```

Her rol ayni anda yalnizca bir cihaz tarafindan tutulabilir. Rol sifresi dogru olsa bile `activeRoleSeats` icinde ayni rol baska bir kullanici/cihaz id'sine bagliysa giris reddedilir. Cihaz firmadan ciktiginda veya lisans koltugu bosaltildiginda o cihaza ait rol koltugu da bosaltilir.

Yonetici firma bilgileri ekraninda aktif lisans cihazlarini ve hangi rolu tuttuklarini gorebilir. Bir cihaz kaybolursa veya yanlis rolde kalirsa yonetici sifresi ile ilgili rol koltugu bosaltilabilir. Yonetici rolu baska/kayip cihazda kilitli kalirsa Firebase lisans kaydindaki `activeRoleSeats.ADMIN` alaninin lisans sahibi tarafindan manuel bosaltilmasi gerekir.

## 11. Eski Tasarim Bazli Stok Dusumu

`consumeDesignStock` fonksiyonu daha eski/tahmini stok dusum akisidir.

Bu akis uretim BOM'u yerine fiyat tahmininden gelen degerleri kullanir:

- PVC profil: tahmini profil metre x tasarim adedi.
- Cam: tahmini cam alani x tasarim adedi.
- Aksam: acilir panel sayisi x tasarim adedi.
- Panjur: lamel m2, kutu kapagi metre, alt kapak metre, kit set.
- Sineklik: sineklikli panel sayisi x tasarim adedi.

Bu akista kasa/kanat/cita/sac bazinda gercek parca kesimlerine gore stok dusulmez. Bu nedenle son kullaniciya "gercek uretim stok dusumu" olarak degil, eski yaklasik stok akisi olarak anlatilmalidir.

## 12. Teslim Oncesi Kontrol Edilecek Eksikler

1. Duzeltildi: Cam citasi kesim satirlari artik cam sonucundan turetiliyor ve profil stok planina giriyor.
2. Duzeltildi: Destek saci BOM'u artik destek saci cubuk planina ve gercek stok ihtiyacina baglaniyor.
3. Duzeltildi: Profil cubuk optimizasyonu artik malzeme ozetindeki profil satirlarindan ve eslesen profil sisteminden besleniyor.
4. Duzeltildi: Gercek stok ihtiyacinda tasarim adedi malzeme miktarlarina uygulaniyor.
5. Duzeltildi: Aksesuar kurallari artik gercek ACCESSORY stok karti ile eslesmeden guvenli kabul edilmiyor.
6. Duzeltildi: PVC dolgu paneller gercek stok ihtiyacina `PVC_PANEL / M2` olarak ekleniyor.
7. Duzeltildi: Sineklik secimleri gercek stok ihtiyacina `INSECT_SCREEN / PIECE` olarak ekleniyor.
8. Duzeltildi: Firma `PROCESSING` kurallari silikon, takoz, kopuk, dubel gibi sarflari `CONSUMABLE` stok ihtiyacina cevirebiliyor. `screwCountPerWindow` tanimliysa vida/sarf ihtiyaci ayrica `CONSUMABLE / PIECE` olarak ekleniyor.
9. Duzeltildi: Cam stok politikasi varsayilan olarak siparise gore tedarik edilecek sekilde isaretleniyor.
10. Duzeltildi: Toplu is stok satirlari ayni stok karti/ihtiyac icin birlestiriliyor; rezervasyon idempotency anahtari artik toplu satir miktarini temsil ediyor.
11. Duzeltildi: PDF'de kesin recete bolumu `Kesin Imalat Recetesi`, eski panel olculeri ise referans olcu olarak ayrildi.
12. Duzeltildi: Aktif firma varken demo profil fallback uretim icin bloklanir; gercek profil sistemi secilmesi gerekir.
13. Duzeltildi: Uretime cikis sonrasi profil ve destek saci cubuk planlarinda kalan parcalar `inventoryRemnants` kaydi olarak saklanir. Tam cubuk stoktan duser; kalan parca kaydi ayrica izlenir.
14. Kalan karar: Artan parcanin `REUSABLE` veya `SCRAP` olarak otomatik siniflanmasi icin firma bazli minimum kullanilabilir parca uzunlugu politikasi gerekir. Politika yoksa kayit `UNKNOWN` kalir.

## 13. Son Kullaniciya Verilecek Kisa Ozet

Sistem, imalat PDF olustururken kasa, kanat, orta kayit, cam, cam citasi, destek saci, aksesuar, PVC dolgu, sineklik ve tanimli sarf kalemlerini firma uretim kurallarina gore hesaplar. Profil ve destek saci kesimleri cubuk planina cevrilir; stok kontrolu bu planlardan, cam BOM'undan, aksesuar BOM'undan ve ek stok gereksinimlerinden yapilir. Stok dusumu dogrudan eldeki stoktan yapilmadan once rezervasyon mantigiyla korunur.

Teslim oncesinde ozellikle artan parca/fire icin minimum kullanilabilir uzunluk politikasinin ve firma ozel sarf kurallarinin uygulamadaki kural ekranindan girilmesi netlestirilmelidir.
