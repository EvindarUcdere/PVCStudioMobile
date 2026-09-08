# Yeni Firma Kurulum ve Kullanim Kilavuzu

Bu dokuman yeni bir firmaya uygulama teslim edilirken Firebase tarafinda hangi alanlarin girilecegini ve kullanicinin uygulamayi hangi sirayla kullanacagini ozetler.

## 1. Firebase yeni firma lisansi

Yeni firma icin Firestore icinde `licenses` koleksiyonuna bir dokuman eklenir.

Dokuman ID'si, kullanicinin uygulamada girecegi firma kodu ile birebir ayni olmalidir.

Ornek dokuman yolu:

```text
licenses/YILDIZ-PVC-2026
```

Girilmesi gereken alanlar:

| Alan | Firebase tipi | Ornek | Aciklama |
| --- | --- | --- | --- |
| `companyId` | string | `YILDIZ-PVC-2026` | Firma kodu. Dokuman ID'si ile ayni olmali. |
| `companyName` | string | `Yildiz PVC` | Ekranda gosterilecek firma adi. |
| `isActive` | boolean | `true` | `false` olursa firma giris yapamaz. |
| `maxUsers` | number | `3` | Ayni lisansa baglanabilecek cihaz/kullanici limiti. Limitsiz istenirse alan bos birakilabilir veya `null` verilebilir. |
| `expiresAt` | null veya string | `null` / `2027-09-08` | `null` suresiz lisans demektir. Sureli lisans icin `YYYY-MM-DD` formatinda string girilir. Timestamp girilmemeli. |
| `offlineEnabled` | boolean | `true` | Internet yokken son basarili kontrolden sonra calismaya izin verir. |
| `offlineGraceDays` | number | `7` | Offline izin gun sayisi. |
| `rolePasswords` | map | asagidaki ornek | Rol sifreleri. Anahtarlar buyuk harf olmali. |

`rolePasswords` map ornegi:

```text
ADMIN: "YildizAdmin4646"
DESIGNER: "Tasarim2727"
WORKSHOP: "YildizAtolye2727"
```

Elle girilmemesi gereken alanlar:

| Alan | Neden elle girilmez? |
| --- | --- |
| `activeUserIds` | Ilk giris yapan cihazlari uygulama otomatik ekler. |
| `activeRoleSeats` | Hangi cihaz hangi rolle girdi bilgisini uygulama otomatik tutar. |
| `lastJoinedAt` | Uygulama yazar. |
| `updatedAt` | Uygulama yazar. |

## 2. Firebase on kosullari

- Firebase Authentication icinde Anonymous giris aktif olmali.
- Firestore Database acik olmali.
- `firestore.rules` Firebase'e deploy edilmis olmali.
- `licenses/{FIRMA-KODU}` dokumani var olmali.
- Firma kodu uygulamada girilen kodla ayni olmali. Bosluk varsa uygulama `-` yapar ve buyuk harfe cevirir; bu yuzden kodu bastan ASCII buyuk harf yazmak en temizidir.

## 3. Ilk giris akisi

1. Uygulama acilir.
2. Firma kodu girilir.
3. Rol secilir:
   - `ADMIN`: tam yetkili.
   - `DESIGNER`: musteri, is, tasarim, teklif ve is emri baslatma.
   - `WORKSHOP`: atolye, stok/uretim ve is emri ilerletme.
4. Secilen rolun sifresi girilir.
5. Ilk basarili giriste uygulama `companies/{FIRMA-KODU}` alanini ve kullanici kaydini otomatik olusturur.

## 4. Kisa kullanim kilavuzu

### Admin kurulumu

1. `Diger > Firma Bilgileri` alaninda firma bilgileri kontrol edilir.
2. `Diger > Fiyat Ayarlari` alaninda genel fiyat, cam, dolgu, aksesuar ve iscilik ayarlari girilir.
3. `Diger > Profil Sistemleri` alaninda profil kartlari hazirlanir:
   - Ana kasa profili.
   - Kanat profili.
   - Kapi kanadi profili.
   - Kesim kurallari.
   - Cam/dolgu bosluklari.
   - Aksesuar kurallari.
   - Sarf ve destek saci bilgileri.
4. `Stok` alaninda gercek stok kartlari acilir ve miktarlar girilir.

### Musteri ve is

1. `+ Yeni Is` ile musteri ve is bilgisi girilir.
2. Tasarim eklenir.
3. Olcu, acilim tipi, dolgu/cam ve profil sistemi secilir.
4. Kaydedildikten sonra teklif olusturulur.

### Teklif ve odeme

1. Teklif on izlemede tasarim satirlari ve toplam tutar kontrol edilir.
2. Odeme plani secilir:
   - Tam pesin.
   - Pesin + taksit.
   - Taksitli.
3. Tahsil edilen pesin veya taksit odendikce isaretlenir.
4. Finans ekrani sadece gercek tahsilati gelir olarak sayar.

### Uretim

1. Is detayindan `Uretim Emri Olustur` secilir.
2. Atolye ekraninda isler durumlara gore takip edilir.
3. Kesim, montaj ve tamamlandi adimlari sirayla ilerletilir.
4. Imalat PDF, profil kesim PDF ve toplu malzeme ihtiyaci PDF'i kontrol edilir.
5. Stok kontrolu yapildiginda eksik malzeme varsa once tamamlanir.

### Stok ve finans

1. Gercek stok, uretimde esas alinan stoktur.
2. Eski stok listesi sadece gecis/fiyat uyumlulugu icin kalir; uretim icin ana kaynak gercek stoktur.
3. Finans ekraninda su alanlar takip edilir:
   - Toplam satis.
   - Toplam tahsilat.
   - Toplam maliyet.
   - Beklenen brut kar.
   - Kalan alacak.
   - Manuel giderler.

## 5. Teslimden once kontrol listesi

- Firma kodu ile ADMIN girisi basarili mi?
- DESIGNER sifresi ile tasarim ve teklif olusturuluyor mu?
- WORKSHOP sifresi ile atolye isleri ilerletiliyor mu?
- Profil sistemi secilen tasarimlarda imalat PDF dogru profil kodlarini gosteriyor mu?
- Kasa, kanat, kapi kanadi ve destek saci PDF'te gorunuyor mu?
- Odeme tahsilati Finans ekranina dogru yansiyor mu?
- APK temiz kurulumda firma kodu ve rol sifresi ile aciliyor mu?
