# Faz 17.1 - Firestore Security Baseline

## Mevcut Durum

- Repository icinde gercek Firebase CLI deploy config yoktu.
- `docs/firestore-security-rules.example` vardi, ancak bu dosya deploy source degildi.
- `firestore.rules`, `firebase.json`, `firestore.indexes.json`, `.firebaserc` ve `storage.rules` yoktu.
- Firebase client config `EXPO_PUBLIC_FIREBASE_*` env alanlarindan okunuyor; hardcoded production project id bulunmadi.
- Storage SDK kullanimi yok. `sectionImageUrl` alanlari var, ancak ekranda upload altyapisi olmadigi belirtiliyor.

## Deploy Source

- Production Firestore Rules source: `firestore.rules`
- Firebase CLI config: `firebase.json`
- Firestore index config: `firestore.indexes.json`
- Manual deploy komutu:

```bash
firebase deploy --only firestore:rules,firestore:indexes
```

Bu fazda production deploy yapilmadi.

## Auth ve Membership Modeli

- Kullanici Firebase Auth ile `request.auth.uid` uzerinden taninir.
- Lisans kaynagi `licenses/{companyId}` dokumanidir.
- Aktif koltuk `licenses/{companyId}.activeUserIds.{uid} == true` ile belirlenir.
- Sirket dokumani `companies/{companyId}` altindadir.
- Sirket uyeligi `memberUserIds.{uid}` veya aktif lisans koltugu ile okunabilir.
- Yazma yetkileri icin explicit role gerekir: `memberRoles.{uid}`.

## Role Baseline

Ilk release icin minimum roller:

- `ADMIN`: sirket icindeki tum kritik business konfigurasyonu ve surec yazmalari.
- `SALES`: musteri, tasarim, teklif ve odeme planlari.
- `PRODUCTION`: uretim kurallari, profil sistemleri ve is/uretim durumu.
- `WAREHOUSE`: stok kartlari, gercek inventory itemlari ve stok hareketleri.

Legacy role policy:

- Role alani olmayan kullanici otomatik ADMIN sayilmaz.
- Role alani olmayan aktif lisans kullanicisi sirket verisini okuyabilir, ancak kritik write yapamaz.
- Yeni sirket ilk olusturuldugunda app `ownerUserId` ve `memberRoles.{uid}: ADMIN` yazar.
- Mevcut production verileri icin migration calistirilmadi; legacy sirketlerde owner/role atamasi Firebase console veya sonraki migration fazi ile yapilmali.

## Security Scope

- Company isolation Firestore Rules seviyesinde uygulanir; Company A kullanicisi Company B pathlerine erisemez.
- Tanimsiz tum pathler default deny.
- `profileCatalog/global/*` authenticated read, client write deny.
- `licenses/{companyId}` sadece `activeUserIds` icinde kendi koltugunu ekleme/cikarma icin update alir; `isActive`, `expiresAt`, `maxUsers` client tarafindan degistirilemez.
- `companies/{companyId}` role/member update sadece ADMIN/owner veya kendi membership join patch'i ile sinirlidir.

## Collection Policy

- `productionProfileSystems`: read company member, write ADMIN/PRODUCTION.
- `productionRules`: read company member, write ADMIN/PRODUCTION.
- `productionProfilePrices`: read company member, write ADMIN.
- `inventoryItems`: read company member, write ADMIN/WAREHOUSE.
- `stockMovements`: read company member, create only; ADJUST sadece ADMIN, diger hareketler ADMIN/WAREHOUSE; update/delete deny.
- `inventoryRemnants`: read company member, write ADMIN/WAREHOUSE.
- `customers`: read company member, write ADMIN/SALES.
- `designs`: read company member, write ADMIN/SALES.
- `jobProjects`: read company member, write ADMIN/SALES/PRODUCTION.
- `quotes`: read company member, write ADMIN/SALES.
- `paymentPlans` ve `paymentInstallments`: read company member, write/delete ADMIN/SALES. Delete izni mevcut taksit yeniden olusturma workflow'u icin dar kapsamli acik kaldi.
- `cashTransactions`: read/write ADMIN/SALES.
- Legacy `stockItems` ve `stockConsumptions`: read company member, write ADMIN/WAREHOUSE.
- `activityLogs`: read/create/update company member, delete deny.

## Kritik Alan Korumalari

- Company wrapped dokumanlarda `companyId` path ile eslesmek zorunda.
- `productionRules.data.verificationStatus` sadece `DRAFT`, `VERIFIED`, `LEGACY` olabilir.
- Verified production rule yaziminda `verifiedByUserId`, varsa `request.auth.uid` ile eslesmek zorunda.
- SALES kullanicisi production rule verification yazamaz.
- Inventory quantity alanlari non-negative olmak zorunda ve reserved quantity on-hand miktarini asamaz.
- Stock movement `inventoryItemId` ayni company altindaki gercek inventory itema referans vermek zorunda.
- Stock movement `idempotencyKey` dokuman id ile eslesmek zorunda.
- Stock movement `createdBy`, varsa current auth uid ile eslesmek zorunda.

## Index Durumu

- Mevcut Firestore repository sorgularinin cogu collection full read + client-side filtre/sort yapiyor.
- Global profil katalogda yalniz `systemId == ...` single-field sorgulari var; Firestore single-field indexleri otomatik saglar.
- Bu fazda gerekli composite index bulunmadigi icin `firestore.indexes.json` bos baseline ile eklendi.

## Test Durumu

- `npm.cmd run typecheck`: gecti.
- `npm.cmd run lint`: gecti; mevcut `ProductionProfileSettingsScreen.tsx` icinde 5 warning devam ediyor.
- `npm.cmd run test`: gecti; 41 test file / 321 test.
- Firestore Emulator security test altyapisi bu repoda henuz yok; `@firebase/rules-unit-testing` kurulu degil.
- Emulator testleri eklenmeden production deploy oncesi su senaryolar manuel/emulator ile dogrulanmali:
  - unauthenticated company read/write deny
  - Company A kullanicisi Company B pathlerinde read/create/update/delete deny
  - ADMIN authorized company writes allow, cross-company deny
  - SALES customer/quote/payment allow, production rule verify ve inventory ADJUST deny
  - PRODUCTION production rule/system/job allow, pricing ve arbitrary inventory deny
  - WAREHOUSE inventory movement allow, pricing/rule/customer commercial edit deny
  - global catalog write deny
  - license critical field escalation deny
  - self role escalation deny

## Kalan Riskler

- Emulator security test suite henuz yok; deploy oncesi eklenmeli.
- Legacy company dokumanlarinda `ownerUserId/memberRoles` yoksa kullanicilar read alir ama kritik write alamaz; role migration plani gerekir.
- Role assignment UI yok; ADMIN role atamalari simdilik console/manual veya sonraki faz migration ile yapilmeli.
- Odeme taksitleri mevcut workflow yuzunden physical delete kullaniyor; state-machine/snapshot fazinda immutable modele alinmali.
- Inventory transaction client-side calisiyor. Rules yetkiyi daraltiyor ama Cloud Functions seviyesinde server-authoritative stok hareketi henuz yok.
- Storage upload yok; ileride upload acilirsa company-scoped `storage.rules` eklenmeli.
