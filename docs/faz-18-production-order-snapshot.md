# Faz 18 - ProductionOrder ve Immutable Snapshot

## Eski Iliski

- `JobProject` is/siparis kabugu gibi calisiyordu; `designs.jobId` ile tasarimlar job'a baglaniyor.
- `Quote` hem `designId` hem `jobId` tasiyabiliyor; job detayinda son quote okunuyor.
- `DesignProject.version` ve `JobProject.version` var, fakat revision/state machine guard yok.
- Firestore save islemleri `setDoc(..., { merge: true })` ile canli dokumani overwrite ediyor.
- Eski toplu imalat PDF canli `design`, canli production rules, canli fiyat ve canli stok verisinden yeniden hazirlaniyordu.

## Yeni Model

- Entity: `ProductionOrder`
- Collection: `companies/{companyId}/productionOrders`
- Counter: `companies/{companyId}/productionOrderCounters/{jobId-designId}`
- Status enum:
  - `DRAFT`
  - `READY_FOR_PRODUCTION`
  - `STOCK_RESERVED`
  - `IN_PRODUCTION`
  - `READY`
  - `DELIVERED`
  - `CANCELLED`
- Revision: ayni `jobId + designId` icin `revisionNumber` artar. Yeni production-affecting degisiklik eski snapshot'i update etmez.
- `supersedesProductionOrderId` onceki current order'i gosterir.
- `productionNumber`: kullaniciya okunabilir `jobId-designId-Rn` formunda uretilir.

## Snapshot Icerigi

`ProductionSnapshot` Firestore-safe sekilde sunlari dondurur:

- Design snapshot: olcu, adet, job/customer baglantisi, profil/cam/accessory secimleri, root domain node, kaynak version ve updatedAt.
- Profile/material snapshot: `productionMaterialSummary.profileRows`.
- Cut snapshot: workshop cut rows, final cut length, quantity, angle ve rule trace.
- Glazing snapshot: `productionMaterialSummary.glassRows`.
- Reinforcement snapshot: `productionMaterialSummary.reinforcementRows`.
- Accessory snapshot: `productionMaterialSummary.accessoryRows`.
- ProductionMaterialSummary snapshot.
- Stock optimization snapshot: workshop stock plans.
- Pricing snapshot: `QuotePdfData`.
- Safety snapshot: `ProductionSafetyResult`.
- PDF reprint view-model: `WorkshopPdfData` ve `QuotePdfData`.
- `fingerprint`: stable serialization uzerinden FNV-1a tabanli degisim izi.

## Validation ve Serialization

- Snapshot builder: `buildProductionSnapshot`.
- Validation: `productionSnapshotSchema` ve `productionOrderSchema`.
- `undefined` JSON disina atilir.
- `NaN` ve `Infinity` `null` yapilir.
- Function/class instance beklenmez; JSON-safe olmayan snapshot persist edilmeden schema tarafinda reddedilir.

## Creation Use Case

- Use case: `createProductionOrderFromDesign`.
- Mevcut PDF/production preparation pipeline'i reuse eder; yeni kesim/cam/sac/aksesuar matematigi yazmaz.
- `ProductionSafety.status !== SAFE` ise normal `READY_FOR_PRODUCTION` order olusturulmaz.
- `DRAFT` status ileride unsafe preview icin desteklenebilir.
- Idempotency: `jobId + designId + sourceDesignVersion` ayniysa ayni doc id kullanilir, ikinci tiklama ikinci R1 uretmez.
- Concurrent revision: Firestore transaction + per-design counter ile revision number artar.

## Job Iliskisi ve UI

- Job birden fazla ProductionOrder revision icerebilir.
- Current revision deterministik olarak en yuksek revision/current counter uzerinden izlenebilir; UI su an listeyi revision desc siralar.
- Job detail icine minimum `Uretim emri` bolumu eklendi:
  - legacy job icin bos mesaj
  - R1/R2 gorunumu
  - status/safety/olcu
  - PVC/cam/sac/aksesuar satir sayilari
  - design version yeni ise `yeni revizyon gerekli` uyarisi
  - snapshot tabanli `Imalat PDF`

## PDF ve Inventory

- Yeni `shareProductionOrderSnapshotPdf(order)` canli master data'dan yeniden hesap yapmadan ProductionOrder snapshot'ini basar.
- Eski `Toplu Imalat PDF` butonu geriye uyumluluk icin canli pipeline'i kullanmaya devam ediyor.
- StockMovement modeline geriye uyumlu `productionOrderId` eklendi.
- Job stok hareketleri artik `productionOrderId` ile baglanan hareketleri de gosterebilir.

## Firestore Rules

- `productionOrders` rules'a eklendi.
- Read: company member.
- Create: `ADMIN/PRODUCTION`.
- Update: snapshot immutable; sadece status/updatedAt degisimi.
- Delete: deny.
- `productionOrderCounters`: `ADMIN/PRODUCTION` create/update.
- Production deploy yapilmadi.

## Index

- Bu fazda production order listesi collection read + client filter ile uyumlu tutuldu.
- Composite index eklenmedi; `firestore.indexes.json` degismedi.
- Buyuk veri hacminde `jobId + revisionNumber` query'si icin composite index Faz 20/21'de eklenmeli.

## Testler

- Snapshot immutability testi: design width sonradan degisse R1 width ayni kalir.
- Serialization testi: `undefined`, `NaN`, `Infinity` temizlenir.
- Revision-needed helper testi eklendi.

## Kalan Riskler

- Eski `Toplu Imalat PDF` hala canli master data pipeline'ina bagli; ProductionOrder PDF eklendi ama eski buton kaldirilmadi.
- Quote immutable revision henuz yok.
- Full ProductionOrder state machine Faz 21'e kaldi.
- Firestore Emulator security tests henuz yok.
- Server-authoritative inventory transaction/Cloud Functions henuz yok.
- Design edit lock yok; sadece snapshot degismezligi saglandi.
