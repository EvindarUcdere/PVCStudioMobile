import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

import { getCompanyProfile } from '../../../database/repositories/CompanyProfileRepository';
import { CompanyProfile, defaultCompanyProfile } from '../../../domain/company/entities/CompanyProfile';
import { DesignNode } from '../../../domain/designs/entities/DesignNode';
import { DesignProject } from '../../../domain/designs/entities/DesignProject';
import { getDesignProfileColor } from '../../../domain/designs/colors/profileColorOptions';
import { calculateDesignLayout } from '../../../domain/designs/layout/calculateDesignLayout';
import { NodeBounds, PanelBounds, SplitBounds } from '../../../domain/designs/layout/layoutTypes';
import {
  calculateDesignMaterialSummary,
  DesignMaterialSummary,
} from '../../../domain/designs/measurement/calculateDesignMaterialSummary';
import {
  calculateDesignPriceEstimate,
  DesignPriceEstimate,
  PriceEstimateRates,
} from '../../../domain/designs/pricing/calculateDesignPriceEstimate';
import { calculateArcLength, calculateCircularArchYAtX } from '../../../domain/designs/utils/archGeometry';
import { collectPanels } from '../../../domain/designs/utils/findNodeById';
import {
  getArchHeight,
  getGableShoulderRatio,
  getSlopedHighSide,
  getSlopedShoulderRatio,
  getTrianglePeakRatio,
  isArchTopFrame,
  isGableTopFrame,
  isSlopedTopFrame,
  isTriangleTopFrame,
} from '../../../domain/designs/utils/frameShape';
import { isGlasslessProductionDesign } from '../../../domain/designs/utils/designProductType';
import { calculateDesignStockNeeds } from '../../../domain/inventory/calculateDesignStockNeeds';
import { StockItem, stockItemTypeLabels, stockUnitLabels } from '../../../domain/inventory/entities/StockItem';
import { buildQuotePdfData, QuotePdfData, WorkshopPdfData, WorkshopStockPlanCut } from '../../../domain/pdf/pdfViewModels';
import { ProductionOrder, ProductionOrderPosition } from '../../../domain/production-orders/entities/ProductionOrder';
import { Quote } from '../../../domain/quotes/entities/Quote';
import {
  createReferenceWindowGeometry,
  defaultFrameProfile,
  defaultMullionProfile,
  defaultSashProfile,
  RectMm,
  toPx,
} from '../../design-editor/components/window-drawing/profileGeometry';
import { preparePdfDataForDesign, PreparedPdfData } from './pdfDataPreparationService';

export type QuotePdfInput = {
  design: DesignProject;
  estimate: DesignPriceEstimate;
  customerName: string;
  customerPhone: string;
  note: string;
  quotePdfData?: QuotePdfData | undefined;
  workshopPdfData?: WorkshopPdfData | undefined;
  showPrices?: boolean | undefined;
};

export type SavedQuotePdfInput = {
  quote: Quote;
};

export type JobProductionPdfInput = {
  jobName: string;
  customerName: string;
  customerPhone: string;
  customerAddress?: string | null | undefined;
  accountTitle?: string | null | undefined;
  quoteTotal?: number | null | undefined;
  designs: DesignProject[];
  rates: PriceEstimateRates;
  stockItems: StockItem[];
  preparedPdfDataByDesignId?: Record<string, PreparedPdfData | null> | undefined;
  showPrices?: boolean | undefined;
};

export type ProductionOrderPdfContext = {
  jobName?: string | null | undefined;
  customerName?: string | null | undefined;
  customerPhone?: string | null | undefined;
  customerAddress?: string | null | undefined;
  accountTitle?: string | null | undefined;
  quoteTotal?: number | null | undefined;
  showPrices?: boolean | undefined;
};

export async function shareCustomerQuotePdf(input: QuotePdfInput | SavedQuotePdfInput): Promise<void> {
  await printAndShare(await buildCustomerQuotePdfHtml(input), 'PVC teklif.pdf');
}

export async function shareProductionPdf(input: QuotePdfInput): Promise<void> {
  await printAndShare(await buildProductionPdfHtml(input), 'PVC imalat formu.pdf');
}

export async function shareJobProductionPdf(input: JobProductionPdfInput): Promise<void> {
  const html = await buildJobProductionPdfHtml(input);
  await printAndShare(html, 'PVC toplu imalat formu.pdf');
}

export async function buildJobProductionPdfHtml(input: JobProductionPdfInput): Promise<string> {
  const companyProfile = await getCompanyProfile();
  return buildJobProductionHtml(await withPreparedJobPdfData(input), companyProfile);
}

export async function shareJobProfileCutListPdf(input: JobProductionPdfInput): Promise<void> {
  const companyProfile = await getCompanyProfile();
  const html = buildJobProfileCutListHtml(await withPreparedJobPdfData(input), companyProfile);
  await printAndShare(html, 'PVC profil kesim listesi.pdf');
}

export async function shareJobPositionsAndProfileCutListPdf(input: JobProductionPdfInput): Promise<void> {
  const companyProfile = await getCompanyProfile();
  const preparedInput = await withPreparedJobPdfData(input);
  await printAndShare(
    buildJobPositionsAndProfileCutListHtml(preparedInput, companyProfile),
    `${input.jobName} pozlar ve profil kesim listesi.pdf`,
  );
}

export async function shareProductionOrderSnapshotPdf(
  order: ProductionOrder,
  context: ProductionOrderPdfContext = {},
): Promise<void> {
  const companyProfile = await getCompanyProfile();
  await printAndShare(
    buildProductionOrderSnapshotHtml(order, companyProfile, context),
    `${order.productionNumber} imalat emri.pdf`,
  );
}

export async function shareProductionOrderPositionsAndProfileCutListPdf(
  order: ProductionOrder,
  context: ProductionOrderPdfContext = {},
): Promise<void> {
  const companyProfile = await getCompanyProfile();
  await printAndShare(
    buildProductionOrderPositionsAndProfileCutListHtml(order, companyProfile, context),
    `${order.productionNumber} pozlar ve profil kesim listesi.pdf`,
  );
}

export async function shareProductionOrderProfileCutListPdf(
  order: ProductionOrder,
  context: ProductionOrderPdfContext = {},
): Promise<void> {
  const companyProfile = await getCompanyProfile();
  await printAndShare(
    buildProductionOrderProfileCutListHtml(order, companyProfile, context),
    `${order.productionNumber} profil kesim listesi.pdf`,
  );
}

export function buildProductionOrderSnapshotHtmlForTest(
  order: ProductionOrder,
  companyProfile: CompanyProfile,
  context: ProductionOrderPdfContext = {},
): string {
  return buildProductionOrderSnapshotHtml(order, companyProfile, context);
}

export function buildProductionOrderPositionsAndProfileCutListHtmlForTest(
  order: ProductionOrder,
  companyProfile: CompanyProfile,
  context: ProductionOrderPdfContext = {},
): string {
  return buildProductionOrderPositionsAndProfileCutListHtml(order, companyProfile, context);
}

export function buildProductionOrderProfileCutListHtmlForTest(
  order: ProductionOrder,
  companyProfile: CompanyProfile,
  context: ProductionOrderPdfContext = {},
): string {
  return buildProductionOrderProfileCutListHtml(order, companyProfile, context);
}

export async function buildCustomerQuotePdfHtml(input: QuotePdfInput | SavedQuotePdfInput): Promise<string> {
  const companyProfile = await getCompanyProfile();
  return 'quote' in input
    ? buildSavedCustomerQuoteHtml(input.quote, companyProfile)
    : buildCustomerQuoteHtml(input, companyProfile);
}

export async function buildProductionPdfHtml(input: QuotePdfInput): Promise<string> {
  const companyProfile = await getCompanyProfile();
  return buildProductionHtml(input, companyProfile);
}

export async function sharePdfHtml(html: string, dialogTitle: string): Promise<void> {
  await printAndShare(html, dialogTitle);
}

async function printAndShare(html: string, dialogTitle: string): Promise<void> {
  const result = await Print.printToFileAsync({ html });

  if (await Sharing.isAvailableAsync()) {
    await withTimeout(
      Sharing.shareAsync(result.uri, {
        dialogTitle,
        mimeType: 'application/pdf',
        UTI: 'com.adobe.pdf',
      }),
      15000,
      'PDF paylaşım penceresi zamanında kapanmadı.',
    );
  }
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error(message)), timeoutMs);
      }),
    ]);
  } finally {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
  }
}

function buildCustomerQuoteHtml({
  design,
  estimate,
  customerName,
  customerPhone,
  note,
  quotePdfData,
}: QuotePdfInput, companyProfile: CompanyProfile): string {
  const resolvedQuotePdfData = quotePdfData ?? buildQuotePdfData({ estimate });
  const displayedTotal = resolvedQuotePdfData.grandTotal ?? estimate.total;
  const glasslessProduction = isGlasslessProductionDesign(design);
  return pageTemplate({
    title: 'PVC Teklif Formu',
    subtitle: design.name,
    companyProfile,
    body: `
      ${customerBlock(customerName, customerPhone, note)}
      ${totalBlock(displayedTotal)}
      ${section('Tasarim Bilgileri', [
        ['Olcu', `${design.width} x ${design.height} mm`],
        ['Adet', String(design.quantity)],
        ['Profil kalitesi', estimate.selectedProfileSystem.name],
        ['Renk', estimate.selectedColor.name],
        ...(glasslessProduction ? [] : [['Cam tipi', estimate.selectedGlassType.name] as [string, string]]),
        ['Birim fiyat', formatCurrency(estimate.unitTotal)],
        ['Toplam', formatCurrency(estimate.total)],
      ])}
      ${section('Fiyat Dokumu', [
        [
          'Profil tutari',
          formatOptionalMoney(
            resolvedQuotePdfData.lines.find((line) => line.label.includes('Profil'))?.amount,
            resolvedQuotePdfData.currency,
          ),
        ],
        ...(glasslessProduction ? [] : [['Cam tutari', formatCurrency(estimate.glassSubtotal)] as [string, string]]),
        ['Aksam/kayit', formatCurrency(estimate.hardwareSubtotal)],
        ['Kemer farki', formatCurrency(estimate.archSubtotal)],
        ['Malzeme karsiligi', formatCurrency(estimate.materialSubtotal)],
        [`Hizmet payi (%${estimate.rates.serviceLaborRate})`, formatCurrency(estimate.serviceLaborSubtotal)],
      ])}
      ${pricingStatusBlock(resolvedQuotePdfData)}
      <p class="muted">${escapeHtml(companyProfile.pdfNote || defaultCompanyProfile.pdfNote)}</p>
      <p class="muted">Teklif gecerlilik suresi: ${companyProfile.quoteValidityDays} gun.</p>
    `,
  });
}

function buildSavedCustomerQuoteHtml(quote: Quote, companyProfile: CompanyProfile): string {
  const quoteItems = quote.items.length > 0 ? quote.items : [];

  return pageTemplate({
    title: 'PVC Teklif Formu',
    subtitle: quote.designName,
    companyProfile,
    body: `
      ${customerBlock(quote.customerName ?? '', quote.customerPhone ?? '', quote.note ?? '')}
      ${totalBlock(quote.total)}
      ${section('Tasarim Bilgileri', [
        ['Tasarim satiri', String(quoteItems.length || 1)],
        ['Toplam adet', String(quote.quantity)],
        ['Ilk tasarim olcusu', `${quote.width} x ${quote.height} mm`],
        ['Toplam', formatCurrency(quote.total)],
        ['Durum', quote.status],
      ])}
      <h2>Tasarim Satirlari</h2>
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>Tasarim</th>
            <th>Olcu</th>
            <th>Adet</th>
            <th>Profil</th>
            <th>Renk</th>
            <th>Cam</th>
            <th>Birim</th>
            <th>Toplam</th>
          </tr>
        </thead>
        <tbody>${buildSavedQuoteItemRows(quote)}</tbody>
      </table>
      <p class="muted">Bu teklif kaydedildigi andaki fiyatlarla olusturulmustur.</p>
    `,
  });
}

function buildSavedQuoteItemRows(quote: Quote): string {
  const items =
    quote.items.length > 0
      ? quote.items
      : [
          {
            id: `quote-item-${quote.designId}`,
            designId: quote.designId,
            designName: quote.designName,
            width: quote.width,
            height: quote.height,
            quantity: quote.quantity,
            profileSystemName: quote.profileSystemName,
            colorName: quote.colorName,
            glassTypeName: quote.glassTypeName,
            unitTotal: quote.unitTotal,
            lineTotal: quote.total,
          },
        ];

  return items
    .map(
      (item, index) => `
        <tr>
          <td>${index + 1}</td>
          <td>${escapeHtml(item.designName)}</td>
          <td>${item.width} x ${item.height} mm</td>
          <td>${item.quantity}</td>
          <td>${escapeHtml(item.profileSystemName)}</td>
          <td>${escapeHtml(item.colorName)}</td>
          <td>${escapeHtml(item.glassTypeName)}</td>
          <td>${formatCurrency(item.unitTotal)}</td>
          <td>${formatCurrency(item.lineTotal)}</td>
        </tr>
      `,
    )
    .join('');
}

function buildProductionHtml(
  { design, estimate, customerName, customerPhone, note, workshopPdfData, showPrices }: QuotePdfInput,
  companyProfile: CompanyProfile,
): string {
  const summary = workshopPdfData?.materialSummary;
  const glasslessProduction = isGlasslessProductionDesign(design);
  const canShowPrices = showPrices === true;
  if (!summary) {
    return pageTemplate({
      title: 'PVC Imalat Formu',
      subtitle: design.name,
      companyProfile,
      body: `
        ${customerBlock(customerName, customerPhone, note)}
        ${legacyWorkshopWarningBlock()}
        <p class="muted">Bu kayit icin hazir PDF view model bulunmuyor. PDF renderer hesaplama yapmadigi icin imalat detayi gosterilmedi.</p>
      `,
      productionMode: true,
    });
  }
  const panelRows = summary.panels
    .map(
      (panel, index) => `
        <tr>
          <td>${index + 1}</td>
          <td>${openingLabel(panel.openingType)}</td>
          <td>${panel.panelWidth} x ${panel.panelHeight}</td>
          <td>${
            glasslessProduction
              ? 'Camsiz'
              : panel.infillType === 'pvc_panel'
                ? `PVC dolgu ${panel.glassWidth} x ${panel.glassHeight}`
                : `${panel.glassWidth} x ${panel.glassHeight}`
          }</td>
          <td>${panel.estimatedCutWidth} x ${panel.estimatedCutHeight}</td>
          <td>${panel.usesSash ? 'Kanatli' : 'Sabit'}</td>
          <td>${panel.insectScreen ? insectScreenLabel(panel.insectScreen) : 'Yok'}</td>
        </tr>
      `,
    )
    .join('');
  const screenCount = summary.panels.filter((panel) => panel.insectScreen).length;
  const profileParts = productionPartSummary(design, summary);

  return pageTemplate({
    title: 'PVC Imalat Formu',
    subtitle: design.name,
    companyProfile,
    body: `
      ${profileBanner(profileParts)}
      <div class="production-grid">
        <div class="production-drawing">
          ${buildDesignSvg(design)}
        </div>
        <div class="production-summary">
          <div class="kv"><span>Item</span><strong>${escapeHtml(design.name)}</strong></div>
          <div class="kv"><span>Qty</span><strong>${design.quantity}</strong></div>
          <div class="kv"><span>Musteri</span><strong>${escapeHtml(customerName.trim() || '-')}</strong></div>
          <div class="kv"><span>Telefon</span><strong>${escapeHtml(customerPhone.trim() || '-')}</strong></div>
          <div class="kv"><span>Dis olcu</span><strong>${design.width} x ${design.height} mm</strong></div>
          <div class="kv"><span>Profil sistemi</span><strong>${escapeHtml(profileParts.system)}</strong></div>
          <div class="kv"><span>Ana kasa</span><strong>${escapeHtml(profileParts.frame)}</strong></div>
          <div class="kv"><span>Kanat</span><strong>${escapeHtml(profileParts.sash)}</strong></div>
          <div class="kv"><span>Kayit</span><strong>${escapeHtml(profileParts.mullion)}</strong></div>
          <div class="kv"><span>Renk</span><strong>${escapeHtml(estimate.selectedColor.name)}</strong></div>
          ${glasslessProduction ? '<div class="kv"><span>Uretim tipi</span><strong>Camsiz PVC uretim</strong></div>' : `<div class="kv"><span>Cam</span><strong>${escapeHtml(estimate.selectedGlassType.name)}</strong></div>`}
          <div class="kv"><span>Acilim</span><strong>${summary.openingPanelCount} acilir / ${summary.fixedPanelCount} sabit</strong></div>
          <div class="kv"><span>Sineklik</span><strong>${screenCount > 0 ? `${screenCount} panel` : 'Yok'}</strong></div>
          <div class="kv"><span>Panjur</span><strong>${formatRollerShutter(summary)}</strong></div>
          <div class="kv"><span>Kemer</span><strong>${summary.archHeight ? `${summary.archHeight} mm` : 'Yok'}</strong></div>
        </div>
      </div>
      <h2>Tasarim Gorunumu</h2>
      <div class="visual-preview">
        ${buildDesignPreviewSvg(design)}
      </div>
      ${referenceWindowDetailsSection(design)}
      ${note.trim() ? `<div class="note-box"><strong>Not:</strong> ${escapeHtml(note.trim())}</div>` : ''}
      ${section('Genel Tasarim Ozeti', [
        ['Dis olcu', `${design.width} x ${design.height} mm`],
        ['Adet', String(design.quantity)],
        ['Profil sistemi', profileParts.system],
        ['Profil rengi', `${estimate.selectedColor.name} (${summary.profileColorHex})`],
        ...(glasslessProduction ? [['Uretim tipi', 'Camsiz PVC uretim'] as [string, string]] : [['Cam tipi', `${estimate.selectedGlassType.name} - ${estimate.selectedGlassType.formula}`] as [string, string]]),
        ['Kasa/kanat payi', `Kasa ${summary.frameWidth} mm, kanat ${summary.sashWidth} mm`],
        ...(glasslessProduction ? [['Kayit payi', `Kayit ${summary.mullionWidth} mm`] as [string, string]] : [['Kayit/cam payi', `Kayit ${summary.mullionWidth} mm, cam ${summary.glassRebate} mm`] as [string, string]]),
        ['Panjur alani', formatRollerShutter(summary)],
        ['Kemer yuksekligi', summary.archHeight ? `${summary.archHeight} mm` : 'Yok'],
      ])}
      ${section('Profil ve Kasa Bilgisi', productionProfileRows(design, summary))}
      ${workshopPdfData ? workshopStatusBlock(workshopPdfData) : legacyWorkshopWarningBlock()}
      ${workshopPdfData ? workshopProductionMaterialSummarySection(workshopPdfData) : ''}
      ${workshopPdfData ? workshopStockAvailabilitySection(workshopPdfData) : ''}
      ${workshopPdfData ? workshopCutTable(workshopPdfData) : ''}
      ${workshopPdfData ? workshopStockPlanSection(workshopPdfData) : ''}
      ${workshopPdfData ? positionDrawingsSection(design, workshopPdfData) : ''}
      <h2>${glasslessProduction ? 'Referans Panel Listesi' : 'Referans Panel ve Cam Olculeri'}</h2>
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>Acilim</th>
            <th>Panel mm</th>
            <th>${glasslessProduction ? 'Dolgu' : 'Cam mm'}</th>
            <th>Tahmini kesim mm</th>
            <th>Tip</th>
            <th>Sineklik</th>
          </tr>
        </thead>
        <tbody>${panelRows}</tbody>
      </table>
      ${section('Uretim Notlari', [
        ['Toplam profil', `${estimate.profileLengthMeters} m`],
        ...(glasslessProduction ? [] : [['Toplam cam alani', `${estimate.glassAreaSquareMeters} m2`] as [string, string]]),
        ...(canShowPrices
          ? [
              ['Malzeme karsiligi', formatCurrency(estimate.materialSubtotal)] as [string, string],
              [`Hizmet payi (%${estimate.rates.serviceLaborRate})`, formatCurrency(estimate.serviceLaborSubtotal)] as [string, string],
              ['Tahmini teklif', formatCurrency(estimate.total)] as [string, string],
            ]
          : []),
        ['Panel sayisi', String(summary.panelCount)],
        ['Acilir panel', String(summary.openingPanelCount)],
        ['Sabit panel', String(summary.fixedPanelCount)],
        ['Sineklikli panel', String(screenCount)],
      ])}
      <p class="muted">Bu form imalat hazirligi icindir. Kesin kesim ve montaj kararlari saha olcusuyle dogrulanmalidir.</p>
    `,
    productionMode: true,
  });
}

async function withPreparedJobPdfData(input: JobProductionPdfInput): Promise<JobProductionPdfInput> {
  if (input.preparedPdfDataByDesignId) {
    return input;
  }

  const entries = await Promise.all(
    input.designs.map(async (design) => [design.id, await preparePdfDataForDesign(design)] as const),
  );

  return {
    ...input,
    preparedPdfDataByDesignId: Object.fromEntries(entries),
  };
}

function buildJobProductionHtml(
  { jobName, customerName, customerPhone, designs, rates, stockItems, preparedPdfDataByDesignId, showPrices }: JobProductionPdfInput,
  companyProfile: CompanyProfile,
): string {
  const canShowPrices = showPrices === true;
  const designBlocks = designs
    .map((design, index) => {
      const estimate = calculateDesignPriceEstimate(design, rates);
      const prepared = preparedPdfDataByDesignId?.[design.id] ?? null;
      const workshopPdfData = prepared?.workshopPdfData;
      const summary = workshopPdfData?.materialSummary ?? calculateDesignMaterialSummary(design);
      const glasslessProduction = isGlasslessProductionDesign(design);
      const profileParts = productionPartSummary(design, summary);
      const screenCount = summary.panels.filter((panel) => panel.insectScreen).length;
      const panelRows = summary.panels
        .map(
          (panel, panelIndex) => `
            <tr>
              <td>${panelIndex + 1}</td>
              <td>${openingLabel(panel.openingType)}</td>
              <td>${panel.panelWidth} x ${panel.panelHeight}</td>
              <td>${
                glasslessProduction
                  ? 'Camsiz'
                  : panel.infillType === 'pvc_panel'
                    ? `PVC dolgu ${panel.glassWidth} x ${panel.glassHeight}`
                    : `${panel.glassWidth} x ${panel.glassHeight}`
              }</td>
              <td>${panel.estimatedCutWidth} x ${panel.estimatedCutHeight}</td>
              <td>${panel.usesSash ? 'Kanatli' : 'Sabit'}</td>
              <td>${panel.insectScreen ? insectScreenLabel(panel.insectScreen) : 'Yok'}</td>
            </tr>
          `,
        )
        .join('');

      return `
        <div class="job-design-block">
          <h2>${index + 1}. ${escapeHtml(design.name)}</h2>
          ${profileBanner(profileParts)}
          <div class="production-grid">
            <div class="production-drawing">
              ${buildDesignSvg(design)}
            </div>
            <div class="production-summary">
              <div class="kv"><span>Adet</span><strong>${design.quantity}</strong></div>
              <div class="kv"><span>Dis olcu</span><strong>${design.width} x ${design.height} mm</strong></div>
              <div class="kv"><span>Profil sistemi</span><strong>${escapeHtml(profileParts.system)}</strong></div>
              <div class="kv"><span>Ana kasa</span><strong>${escapeHtml(profileParts.frame)}</strong></div>
              <div class="kv"><span>Kanat</span><strong>${escapeHtml(profileParts.sash)}</strong></div>
              <div class="kv"><span>Kayit</span><strong>${escapeHtml(profileParts.mullion)}</strong></div>
              <div class="kv"><span>Renk</span><strong>${escapeHtml(estimate.selectedColor.name)}</strong></div>
              ${glasslessProduction ? '<div class="kv"><span>Uretim tipi</span><strong>Camsiz PVC uretim</strong></div>' : `<div class="kv"><span>Cam</span><strong>${escapeHtml(estimate.selectedGlassType.name)} - ${escapeHtml(estimate.selectedGlassType.formula ?? '-')}</strong></div>`}
              <div class="kv"><span>Acilim</span><strong>${summary.openingPanelCount} acilir / ${summary.fixedPanelCount} sabit</strong></div>
              <div class="kv"><span>Sineklik</span><strong>${screenCount > 0 ? `${screenCount} panel` : 'Yok'}</strong></div>
              <div class="kv"><span>Panjur</span><strong>${formatRollerShutter(summary)}</strong></div>
              <div class="kv"><span>Kemer</span><strong>${summary.archHeight ? `${summary.archHeight} mm` : 'Yok'}</strong></div>
            </div>
          </div>
          <div class="visual-preview compact-preview">
            ${buildDesignPreviewSvg(design)}
          </div>
          ${referenceWindowDetailsSection(design)}
          ${section('Profil ve Kasa Bilgisi', productionProfileRows(design, summary))}
          ${workshopPdfData ? workshopStatusBlock(workshopPdfData) : legacyWorkshopWarningBlock()}
          ${workshopPdfData ? workshopProductionMaterialSummarySection(workshopPdfData) : ''}
          ${workshopPdfData ? workshopStockAvailabilitySection(workshopPdfData) : ''}
          ${positionDrawingsSection(design, workshopPdfData ?? buildLegacyWorkshopData(summary), index + 1)}
          ${buildPositionMaterialListSection({
            positionNo: index + 1,
            design,
            summary,
            estimate,
            workshopPdfData,
            stockItems,
            rates,
          })}
          ${workshopPdfData ? workshopCutTable(workshopPdfData, 'Profil Kesim Listesi', index + 1) : ''}
          ${workshopPdfData ? workshopStockPlanSection(workshopPdfData) : ''}
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Acilim</th>
                <th>Panel mm</th>
                <th>Cam mm</th>
                <th>Tahmini kesim mm</th>
                <th>Tip</th>
                <th>Sineklik</th>
              </tr>
            </thead>
            <tbody>${panelRows}</tbody>
          </table>
        </div>
      `;
    })
    .join('');
  const totalEstimate = designs.reduce(
    (total, design) => total + calculateDesignPriceEstimate(design, rates).total,
    0,
  );
  const totalMaterial = designs.reduce(
    (total, design) => total + calculateDesignPriceEstimate(design, rates).materialSubtotal * design.quantity,
    0,
  );
  const totalService = designs.reduce(
    (total, design) => total + calculateDesignPriceEstimate(design, rates).serviceLaborSubtotal * design.quantity,
    0,
  );

  return pageTemplate({
    title: 'PVC Toplu Imalat Formu',
    subtitle: jobName,
    companyProfile,
    body: `
      ${jobCoverSection({
        jobName,
        customerName,
        customerPhone,
        designs,
        rates,
        totalMaterial,
        totalService,
        totalEstimate,
        showPrices: canShowPrices,
      })}
      ${designBlocks}
      <h2>Toplam Malzeme Ihtiyaci</h2>
      <table>
        <thead>
          <tr>
            <th>Malzeme</th>
            <th>Ihtiyac</th>
            <th>Stok</th>
            <th>Durum</th>
          </tr>
        </thead>
        <tbody>${buildJobMaterialRows(designs, stockItems, rates)}</tbody>
      </table>
      <p class="muted">Bu toplu form is altindaki tum tasarimlar icindir. Kesin kesim ve montaj kararlari saha olcusuyle dogrulanmalidir.</p>
    `,
    productionMode: true,
  });
}

function buildJobProfileCutListHtml(
  { jobName, customerName, customerPhone, designs, rates, stockItems, preparedPdfDataByDesignId }: JobProductionPdfInput,
  companyProfile: CompanyProfile,
): string {
  const blocks = designs
    .map((design, index) => {
      const workshopPdfData = preparedPdfDataByDesignId?.[design.id]?.workshopPdfData ?? null;
      const summary = workshopPdfData?.materialSummary ?? calculateDesignMaterialSummary(design);
      const estimate = calculateDesignPriceEstimate(design, rates);
      const cutList = workshopPdfData ? workshopCutTable(workshopPdfData, 'Profil Kesim Listesi', index + 1) : legacyWorkshopWarningBlock();
      const stockPlan = workshopPdfData ? workshopStockPlanSection(workshopPdfData) : '';

      return `
        <div class="job-design-block">
          <h2>${index + 1}. ${escapeHtml(design.name)}</h2>
          ${section('Poz Bilgisi', [
            ['Poz no', String(index + 1)],
            ['Adet', String(design.quantity)],
            ['Dis olcu', `${design.width} x ${design.height} mm`],
          ])}
          ${buildPositionMaterialListSection({
            positionNo: index + 1,
            design,
            summary,
            estimate,
            workshopPdfData,
            stockItems,
            rates,
          })}
          ${cutList}
          ${stockPlan}
        </div>
      `;
    })
    .join('');

  return pageTemplate({
    title: 'PVC Profil Kesim Listesi',
    subtitle: jobName,
    companyProfile,
    body: `
      <div class="production-summary job-summary">
        <div class="kv"><span>Is</span><strong>${escapeHtml(jobName)}</strong></div>
        <div class="kv"><span>Musteri</span><strong>${escapeHtml(customerName.trim() || '-')}</strong></div>
        <div class="kv"><span>Telefon</span><strong>${escapeHtml(customerPhone.trim() || '-')}</strong></div>
        <div class="kv"><span>Poz sayisi</span><strong>${designs.length}</strong></div>
        <div class="kv"><span>Toplam adet</span><strong>${designs.reduce((sum, design) => sum + design.quantity, 0)}</strong></div>
      </div>
      ${blocks}
      <p class="muted">Bu liste hazir uretim hesap sonucu ile olusturulur. Hesap eksikse ilgili pozda uyari gosterilir.</p>
    `,
    productionMode: true,
  });
}

function buildJobPositionsAndProfileCutListHtml(
  input: JobProductionPdfInput,
  companyProfile: CompanyProfile,
): string {
  return pageTemplate({
    title: 'Pozlar ve Profil Kesim Listesi',
    subtitle: input.jobName,
    companyProfile,
    body: `
      <div class="drawing-sheet">
        ${jobPositionsSheetHeader(input, companyProfile)}
        ${jobPositionsInfoPanel(input)}
        ${jobPositionOverviewGrid(input.designs)}
      </div>
      ${jobProfileCutListTable(input)}
      <p class="muted">Bu PDF is altindaki poz cizimleri ve profil kesim listesi icindir. Eksik uretim kurali varsa ilgili satirlar eksik/uyari olarak gosterilir.</p>
    `,
    productionMode: true,
    hideDocumentHeader: true,
  });
}

function jobPositionsSheetHeader(input: JobProductionPdfInput, companyProfile: CompanyProfile): string {
  const totalQuantity = input.designs.reduce((sum, design) => sum + design.quantity, 0);

  return `
    <div class="sheet-header">
      <div>
        <div class="sheet-kicker">POZLAR VE PROFIL KESIM LISTESI</div>
        <div class="sheet-title">${escapeHtml(input.jobName)}</div>
      </div>
      <div class="sheet-meta">
        <span>Firma: ${escapeHtml(companyProfile.companyName || companyProfile.ownerName || '-')}</span>
        <span>Musteri: ${escapeHtml(input.customerName.trim() || '-')}</span>
        <span>Tarih: ${new Date().toLocaleDateString('tr-TR')}</span>
        <span>Poz: ${input.designs.length}</span>
        <span>Adet: ${totalQuantity}</span>
        <span>Durum: Taslak</span>
      </div>
    </div>
  `;
}

function jobPositionsInfoPanel(input: JobProductionPdfInput): string {
  const totals = getJobJoineryTotals(input.designs);
  const offerBand = input.showPrices === true
    ? `
      <div class="offer-band">
        <span>Fiyat Teklif Alani</span>
        <strong>${typeof input.quoteTotal === 'number' && Number.isFinite(input.quoteTotal) ? formatCurrency(input.quoteTotal) : 'Teklif tutari girilecek'}</strong>
      </div>
    `
    : '';

  return `
    <div class="order-info-panel">
      <div class="order-info-row">
        <span>Siparis No</span><strong>${escapeHtml(input.jobName)}</strong>
        <span>Adres</span><strong>${escapeHtml(input.customerAddress?.trim() || '-')}</strong>
      </div>
      <div class="order-info-row">
        <span>Musteri Telefon No</span><strong>${escapeHtml(input.customerPhone.trim() || '-')}</strong>
        <span>Cari Unvan</span><strong>${escapeHtml(input.accountTitle?.trim() || input.customerName.trim() || '-')}</strong>
      </div>
      ${offerBand}
      <div class="joinery-summary-grid">
        <div><span>Toplam Poz Adedi</span><strong>${input.designs.length}</strong></div>
        <div><span>Toplam Dograma Adedi</span><strong>${totals.totalJoinery}</strong></div>
        <div><span>Pencere Adedi</span><strong>${totals.window}</strong></div>
        <div><span>Kapi Adedi</span><strong>${totals.door}</strong></div>
        <div><span>Surme Pencere Adedi</span><strong>${totals.slidingWindow}</strong></div>
        <div><span>Surme Kapi Adedi</span><strong>${totals.slidingDoor}</strong></div>
      </div>
    </div>
  `;
}

function jobPositionOverviewGrid(designs: DesignProject[]): string {
  return `
    <div class="cover-position-grid">
      ${designs.map((design, index) => {
        const measurementSummary = getDesignMeasuredSplitSummary(design.rootNode);

        return `
          <div class="cover-position-card">
            <div class="cover-position-title">Poz ${index + 1} / Ad: ${design.quantity}</div>
            <div class="cover-position-drawing">${buildDesignSvg(design)}</div>
            <div class="cover-position-meta">${design.width} x ${design.height} mm</div>
            <div class="cover-position-meta">${escapeHtml(compactMeasuredSplitLabel(measurementSummary))}</div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

function jobProfileCutListTable(input: JobProductionPdfInput): string {
  const rows = aggregateJobProfileCutRows(input);
  const warnings = getJobProfileCutListWarnings(input, rows.length);
  let previousGroup = '';
  let previousProfile = '';

  return `
    <div class="list-page page-break-before">
    ${jobProfileCutListHeader(input)}
    ${warnings.length > 0 ? `
      <div class="po-warning">
        ${warnings.map((warning) => `<div>${escapeHtml(warning)}</div>`).join('')}
      </div>
    ` : ''}
    ${rows.length === 0 ? '<p class="muted compact-muted">Profil kesim satiri yok. Uretim kurallari eksik olabilir.</p>' : `
      <table class="compact-table repeating-table">
        <thead>
          <tr>
            <th>Stok Kodu</th>
            <th>Profil</th>
            <th>Parca</th>
            <th>Adet</th>
            <th>Yatay</th>
            <th>Dikey</th>
            <th>K. Acisi</th>
            <th>Poz</th>
          </tr>
        </thead>
        <tbody>${rows.map((row) => {
          const groupRow =
            row.groupLabel !== previousGroup
              ? `<tr class="cut-group-row"><td colspan="8">${escapeHtml(row.groupLabel)}</td></tr>`
              : '';
          if (groupRow) {
            previousProfile = '';
          }
          previousGroup = row.groupLabel;
          const profileKey = `${row.groupLabel}|${row.stockCode}|${row.description}`;
          const repeatedProfile = profileKey === previousProfile;
          previousProfile = profileKey;

          return `
            ${groupRow}
            <tr>
              <td>${repeatedProfile ? '' : escapeHtml(row.stockCode)}</td>
              <td>${repeatedProfile ? '' : escapeHtml(row.description)}</td>
              <td>${escapeHtml(row.partLabel)}</td>
              <td>${row.quantity}</td>
              <td>${escapeHtml(row.horizontalLabel)}</td>
              <td>${escapeHtml(row.verticalLabel)}</td>
              <td>${escapeHtml(row.angleLabel)}</td>
              <td>${escapeHtml(formatPositionRefs(row.positionNos))}</td>
            </tr>
          `;
        }).join('')}</tbody>
      </table>
    `}
    </div>
  `;
}

function jobProfileCutListHeader(input: JobProductionPdfInput): string {
  return `
    <div class="production-list-head">
      <div class="list-head-grid">
        <span>Cari Kodu</span><strong>${escapeHtml(input.customerName.trim() || '-')}</strong>
        <span>Siparis No</span><strong>${escapeHtml(input.jobName)}</strong>
        <span>Sayfa</span><strong></strong>
        <span>Cari Unvani</span><strong>${escapeHtml(input.accountTitle?.trim() || input.customerName.trim() || '-')}</strong>
        <span>Telefon</span><strong>${escapeHtml(input.customerPhone.trim() || '-')}</strong>
        <span>Tarih</span><strong>${new Date().toLocaleDateString('tr-TR')}</strong>
      </div>
      <div class="production-list-title">PROFIL KESIM LISTESI</div>
    </div>
  `;
}

function aggregateJobProfileCutRows(input: JobProductionPdfInput): AggregatedProductionTableRow[] {
  const map = new Map<string, AggregatedProductionTableRow>();

  input.designs.forEach((design, index) => {
    const positionNo = index + 1;
    const workshopPdfData = input.preparedPdfDataByDesignId?.[design.id]?.workshopPdfData ?? null;

    if (!workshopPdfData) {
      return;
    }

    if (workshopPdfData.cutRows.length > 0) {
      workshopPdfData.cutRows.forEach((row) => {
        getProductionCutDisplayRows(row).forEach((displayRow) => {
          addAggregatedProductionRow(map, {
            stockCode: row.stockCode ?? row.profileId ?? '-',
            description: displayRow.description,
            quantity: displayRow.quantity * design.quantity,
            horizontalLabel: displayRow.horizontalLabel,
            verticalLabel: displayRow.verticalLabel,
            lengthLabel: '',
            partLabel: displayRow.directionLabel,
            angleLabel: formatWorkshopCutRowAngle(row, displayRow.directionLabel),
            groupLabel: profileTypeGroupLabel(row.profileType ?? 'CASE'),
            positionNo,
          });
        });
      });
      return;
    }

    if (workshopPdfData.profileCutListRows.length > 0) {
      workshopPdfData.profileCutListRows.forEach((row) => {
        addAggregatedProductionRow(map, {
          stockCode: row.stockCode || '-',
          description: row.description || '-',
          quantity: row.quantity * design.quantity,
          horizontalLabel: formatPlainMm(row.horizontalLengthMm),
          verticalLabel: formatPlainMm(row.verticalLengthMm),
          lengthLabel: '',
          partLabel: row.directionLabel,
          angleLabel: row.angleLabel,
          groupLabel: profileTypeGroupLabel(row.profileType),
          positionNo,
        });
      });
      return;
    }
  });

  return sortAggregatedProductionRows(map);
}

function getJobProfileCutListWarnings(input: JobProductionPdfInput, rowCount: number): string[] {
  const warnings = input.designs.flatMap((design, index) => {
    const positionNo = index + 1;
    const workshopPdfData = input.preparedPdfDataByDesignId?.[design.id]?.workshopPdfData ?? null;
    const profileSelection = design.profileSystem;
    const missingProfileSystem =
      !profileSelection?.productionProfileSystemId || !profileSelection.productionProfileSystemVersion;
    const missingRows =
      !workshopPdfData || (workshopPdfData.cutRows.length === 0 && workshopPdfData.profileCutListRows.length === 0);

    return [
      ...(missingProfileSystem && missingRows
        ? [`POZ ${positionNo}: Tasarimda uretim profili secili degil ve otomatik/demo profil ile kesim satiri uretilemedi.`]
        : []),
      ...(missingRows && !missingProfileSystem
        ? [`POZ ${positionNo}: Kesim kural snapshot'i yok. Kasa/kanat/kayit stok kodlari ve CUT kurallari tamamlanmali.`]
        : []),
      ...(workshopPdfData?.warnings.map((warning) => `POZ ${positionNo}: ${warning}`) ?? []),
    ];
  });

  if (rowCount === 0 && warnings.length === 0) {
    return ['Profil kesim listesi icin dogrulanmis uretim profil sistemi, stok kodlari ve kesim kurallari gerekli.'];
  }

  return warnings;
}

function buildProductionOrderSnapshotHtml(
  order: ProductionOrder,
  companyProfile: CompanyProfile,
  context: ProductionOrderPdfContext = {},
): string {
  return buildProductionOrderWorksheetHtml({
    order,
    companyProfile,
    context,
    title: 'PVC Uretim Emri',
    subtitle: `${order.productionNumber} - Uretim R${order.revisionNumber}`,
    sheetKicker: 'IMALAT POZ CIZIMLERI',
  });
}

function buildProductionOrderPositionsAndProfileCutListHtml(
  order: ProductionOrder,
  companyProfile: CompanyProfile,
  context: ProductionOrderPdfContext = {},
): string {
  return buildProductionOrderWorksheetHtml({
    order,
    companyProfile,
    context,
    title: 'Pozlar ve Profil Kesim Listesi',
    subtitle: `${order.productionNumber} - R${order.revisionNumber}`,
    sheetKicker: 'POZLAR VE PROFIL KESIM LISTESI',
  });
}

function buildProductionOrderProfileCutListHtml(
  order: ProductionOrder,
  companyProfile: CompanyProfile,
  context: ProductionOrderPdfContext = {},
): string {
  return pageTemplate({
    title: 'Profil Kesim Listesi',
    subtitle: `${order.productionNumber} - R${order.revisionNumber}`,
    companyProfile,
    body: `
      ${productionOrderProfileCutListTable(order, context)}
      ${productionOrderWarningsBlock(order.positions)}
      <p class="muted">Bu PDF canli master veriden yeniden hesaplanmadi; ProductionOrder snapshot verisi kullanildi.</p>
    `,
    productionMode: true,
    hideDocumentHeader: true,
  });
}

function buildProductionOrderWorksheetHtml({
  order,
  companyProfile,
  context,
  title,
  subtitle,
  sheetKicker,
}: {
  order: ProductionOrder;
  companyProfile: CompanyProfile;
  context: ProductionOrderPdfContext;
  title: string;
  subtitle: string;
  sheetKicker: string;
}): string {
  const positions = order.positions;
  const totalQuantity = positions.reduce((sum, position) => sum + position.quantity, 0);

  return pageTemplate({
    title,
    subtitle,
    companyProfile,
    body: `
      <div class="drawing-sheet">
        ${productionOrderSheetHeader({ order, companyProfile, totalQuantity, context, sheetKicker })}
        ${productionOrderInfoPanel(order, context)}
        ${positionOverviewGrid(positions)}
      </div>
      ${productionOrderProfileCutListTable(order, context)}
      ${productionOrderReinforcementCutListTable(order, context)}
      ${productionOrderGlassFillTable(order, context)}
      ${productionOrderAccessoryListTable(order, context)}
      ${productionOrderStockPlanTable(order, context)}
      <div class="final-summary">
        <h2>Is Emri Toplam Malzeme Ozeti</h2>
        ${productionOrderWarningsBlock(positions)}
        ${productionOrderMaterialTotalsTable(order)}
        ${productionOrderStockStatusTable(order)}
      </div>
      <p class="muted">Bu PDF canli master veriden yeniden hesaplanmadi; ProductionOrder snapshot verisi kullanildi.</p>
    `,
    productionMode: true,
    hideDocumentHeader: true,
  });
}

function productionOrderSheetHeader({
  order,
  companyProfile,
  totalQuantity,
  context,
  sheetKicker,
}: {
  order: ProductionOrder;
  companyProfile: CompanyProfile;
  totalQuantity: number;
  context: ProductionOrderPdfContext;
  sheetKicker: string;
}): string {
  return `
    <div class="sheet-header">
      <div>
        <div class="sheet-kicker">${escapeHtml(sheetKicker)}</div>
        <div class="sheet-title">${escapeHtml(order.productionNumber)} / R${order.revisionNumber}</div>
      </div>
      <div class="sheet-meta">
        <span>Firma: ${escapeHtml(companyProfile.companyName || companyProfile.ownerName || '-')}</span>
        <span>Musteri: ${escapeHtml(getProductionOrderCustomerLabel(order, context))}</span>
        <span>Tarih: ${formatDateForPdf(order.createdAt)}</span>
        <span>Poz: ${order.positions.length}</span>
        <span>Adet: ${totalQuantity}</span>
        <span>Durum: ${escapeHtml(order.status)}</span>
      </div>
    </div>
  `;
}

function productionOrderInfoPanel(order: ProductionOrder, context: ProductionOrderPdfContext): string {
  const totals = getProductionOrderJoineryTotals(order);
  const offerBand = context.showPrices === true
    ? `
      <div class="offer-band">
        <span>Fiyat Teklif Alani</span>
        <strong>${formatOptionalProductionOfferTotal(order, context)}</strong>
      </div>
    `
    : '';

  return `
    <div class="order-info-panel">
      <div class="order-info-row">
        <span>Siparis No</span><strong>${escapeHtml(order.productionNumber)}</strong>
        <span>Adres</span><strong>${escapeHtml(context.customerAddress?.trim() || '-')}</strong>
      </div>
      <div class="order-info-row">
        <span>Musteri Telefon No</span><strong>${escapeHtml(context.customerPhone?.trim() || '-')}</strong>
        <span>Cari Unvan</span><strong>${escapeHtml(getProductionOrderAccountTitle(order, context))}</strong>
      </div>
      ${offerBand}
      <div class="joinery-summary-grid">
        <div><span>Toplam Poz Adedi</span><strong>${order.positions.length}</strong></div>
        <div><span>Toplam Dograma Adedi</span><strong>${totals.totalJoinery}</strong></div>
        <div><span>Pencere Adedi</span><strong>${totals.window}</strong></div>
        <div><span>Kapi Adedi</span><strong>${totals.door}</strong></div>
        <div><span>Surme Pencere Adedi</span><strong>${totals.slidingWindow}</strong></div>
        <div><span>Surme Kapi Adedi</span><strong>${totals.slidingDoor}</strong></div>
      </div>
    </div>
  `;
}

function buildDesignFromProductionPosition(position: ProductionOrderPosition): DesignProject {
  return {
    id: position.designSnapshot.id,
    name: position.designSnapshot.name,
    templateId: null,
    width: position.designSnapshot.width,
    height: position.designSnapshot.height,
    quantity: position.quantity,
    jobStatus: 'approved',
    unit: position.designSnapshot.unit,
    jobId: position.designSnapshot.jobId,
    jobName: position.designSnapshot.jobName,
    customerId: position.designSnapshot.customerId,
    profileSystem: position.designSnapshot.profileSystem as DesignProject['profileSystem'],
    defaultGlass: position.designSnapshot.defaultGlass as DesignProject['defaultGlass'],
    accessories: position.designSnapshot.accessories as DesignProject['accessories'],
    notes: null,
    rootNode: position.designSnapshot.rootNode as DesignProject['rootNode'],
    createdAt: position.sourceDesignUpdatedAt,
    updatedAt: position.sourceDesignUpdatedAt,
    deletedAt: null,
    syncStatus: 'synced',
    version: position.sourceDesignVersion,
  };
}

function positionOverviewGrid(positions: ProductionOrderPosition[]): string {
  return `
    <div class="cover-position-grid">
      ${positions.map((position) => {
        const design = buildDesignFromProductionPosition(position);
        const measurementSummary = getDesignMeasuredSplitSummary(design.rootNode);

        return `
          <div class="cover-position-card">
            <div class="cover-position-title">Poz ${position.positionNo} / Ad: ${position.quantity}</div>
            <div class="cover-position-drawing">${buildDesignSvg(design)}</div>
            <div class="cover-position-meta">${position.designSnapshot.width} x ${position.designSnapshot.height} mm</div>
            <div class="cover-position-meta">${escapeHtml(compactMeasuredSplitLabel(measurementSummary))}</div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

function productionOrderWarningsBlock(positions: ProductionOrderPosition[]): string {
  const warnings = positions.flatMap((position) => {
    const safety = position.productionOutputs.productionSafety;
    const data = position.productionOutputs.workshopPdfData;
    return [
      ...(data.calculationStatus === 'LEGACY' ? [`POZ ${position.positionNo}: Bu poz legacy/taslak snapshot ile olusturuldu.`] : []),
      ...data.warnings.map((warning) => `POZ ${position.positionNo}: ${warning}`),
      ...safety.issues.map((issue) => `POZ ${position.positionNo}: ${issue.message}`),
    ];
  });

  if (warnings.length === 0) {
    return '';
  }

  return `
    <div class="po-warning">
      ${warnings.map((warning) => `<div>${escapeHtml(warning)}</div>`).join('')}
    </div>
  `;
}

function getDesignMeasuredSplitSummary(rootNode: DesignNode): { widthGroups: number[][]; heightGroups: number[][] } {
  const widthGroups: number[][] = [];
  const heightGroups: number[][] = [];

  function visit(node: DesignNode): void {
    if (node.type === 'frame') {
      visit(node.child);
      return;
    }

    if (node.type !== 'split') {
      return;
    }

    const sizes = collectDirectionalMeasuredSizes(node);
    if (sizes.length > 1) {
      if (node.direction === 'vertical') {
        widthGroups.push(sizes);
      } else {
        heightGroups.push(sizes);
      }
    }

    visit(node.first);
    visit(node.second);
  }

  visit(rootNode);

  return {
    widthGroups: keepLargestMeasuredGroups(uniqueNumberGroups(widthGroups)),
    heightGroups: keepLargestMeasuredGroups(uniqueNumberGroups(heightGroups)),
  };
}

function collectDirectionalMeasuredSizes(node: DesignNode): number[] {
  if (node.type !== 'split' || !node.sizesMm) {
    return [];
  }

  const first = node.sizesMm[0];
  const secondSizes =
    node.second.type === 'split' && node.second.direction === node.direction
      ? collectDirectionalMeasuredSizes(node.second)
      : [node.sizesMm[1]];

  return [first, ...secondSizes];
}

function uniqueNumberGroups(groups: number[][]): number[][] {
  const seen = new Set<string>();
  return groups.filter((group) => {
    const key = group.join('/');
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

function keepLargestMeasuredGroups(groups: number[][]): number[][] {
  if (groups.length <= 1) {
    return groups;
  }

  const largestLength = Math.max(...groups.map((group) => group.length));
  return groups.filter((group) => group.length === largestLength);
}

function compactMeasuredSplitLabel(summary: { widthGroups: number[][]; heightGroups: number[][] }): string {
  const width = summary.widthGroups[0]?.join(' / ');
  const height = summary.heightGroups[0]?.join(' / ');
  const parts = [
    width ? `Gen: ${width}` : null,
    height ? `Yuk: ${height}` : null,
  ].filter(Boolean);

  return parts.length ? `${parts.join(' | ')} mm` : 'Bolum olcusu: tek parca';
}

function productionOrderProfileCutListTable(order: ProductionOrder, context: ProductionOrderPdfContext): string {
  const rows = aggregateProductionOrderProfileCutRows(order);
  let previousGroup = '';
  let previousProfile = '';

  return `
    <div class="list-page page-break-before">
    ${productionListHeader(order, 'PROFIL KESIM LISTESI', context)}
    ${rows.length === 0 ? '<p class="muted compact-muted">Profil kesim snapshot satiri yok. Eksik.</p>' : `
      <table class="compact-table repeating-table">
        <thead>
          <tr>
            <th>Stok Kodu</th>
            <th>Profil</th>
            <th>Parca</th>
            <th>Adet</th>
            <th>Yatay</th>
            <th>Dikey</th>
            <th>K. Acisi</th>
            <th>Poz No</th>
          </tr>
        </thead>
        <tbody>${rows.map((row) => {
          const groupRow =
            row.groupLabel !== previousGroup
              ? `<tr class="cut-group-row"><td colspan="8">${escapeHtml(row.groupLabel)}</td></tr>`
              : '';
          if (groupRow) {
            previousProfile = '';
          }
          previousGroup = row.groupLabel;
          const profileKey = `${row.groupLabel}|${row.stockCode}|${row.description}`;
          const repeatedProfile = profileKey === previousProfile;
          previousProfile = profileKey;

          return `
            ${groupRow}
            <tr>
              <td>${repeatedProfile ? '' : escapeHtml(row.stockCode)}</td>
              <td>${repeatedProfile ? '' : escapeHtml(row.description)}</td>
              <td>${escapeHtml(row.partLabel)}</td>
              <td>${row.quantity}</td>
              <td>${escapeHtml(row.horizontalLabel)}</td>
              <td>${escapeHtml(row.verticalLabel)}</td>
              <td>${escapeHtml(row.angleLabel)}</td>
              <td>${escapeHtml(formatPositionRefs(row.positionNos))}</td>
            </tr>
          `;
        }).join('')}</tbody>
      </table>
    `}
    </div>
  `;
}

function aggregateProductionOrderProfileCutRows(order: ProductionOrder): AggregatedProductionTableRow[] {
  const map = new Map<string, AggregatedProductionTableRow>();

  order.positions.forEach((position) => {
    const cutRows = position.productionOutputs.cuts;
    if (cutRows.length > 0) {
      cutRows.forEach((row) => {
        getProductionCutDisplayRows(row).forEach((displayRow) => {
          addAggregatedProductionRow(map, {
            stockCode: row.stockCode ?? row.profileId ?? '-',
            description: displayRow.description,
            quantity: displayRow.quantity * position.quantity,
            horizontalLabel: displayRow.horizontalLabel,
            verticalLabel: displayRow.verticalLabel,
            lengthLabel: '',
            partLabel: displayRow.directionLabel,
            angleLabel: formatWorkshopCutRowAngle(row, displayRow.directionLabel),
            groupLabel: profileTypeGroupLabel(row.profileType ?? 'CASE'),
            positionNo: position.positionNo,
          });
        });
      });
      return;
    }

    position.productionOutputs.workshopPdfData.profileCutListRows.forEach((row) => {
      addAggregatedProductionRow(map, {
        stockCode: row.stockCode || '-',
        description: row.description || '-',
        quantity: row.quantity * position.quantity,
        horizontalLabel: formatPlainMm(row.horizontalLengthMm),
        verticalLabel: formatPlainMm(row.verticalLengthMm),
        lengthLabel: '',
        partLabel: row.directionLabel,
        angleLabel: row.angleLabel,
        groupLabel: profileTypeGroupLabel(row.profileType),
        positionNo: position.positionNo,
      });
    });
  });

  return sortAggregatedProductionRows(map);
}

function productionOrderReinforcementCutListTable(order: ProductionOrder, context: ProductionOrderPdfContext): string {
  const map = new Map<string, AggregatedProductionTableRow>();

  order.positions.forEach((position) => {
    position.productionOutputs.productionMaterials.reinforcementRows.forEach((row) => {
      addAggregatedProductionRow(map, {
        stockCode: row.stockCode ?? row.reinforcementProfileId ?? '-',
        description: row.reinforcementProfileId ?? '-',
        quantity: row.quantity,
        horizontalLabel: '',
        verticalLabel: '',
        lengthLabel: formatMm(row.cutLengthMm),
        partLabel: row.sourceProfileIds.join(', ') || 'Takviye',
        angleLabel: row.status ?? '-',
        positionNo: position.positionNo,
      });
    });
  });

  const rows = sortAggregatedProductionRows(map);
  return `
    <div class="list-page">
    ${productionListHeader(order, 'DESTEK SACI KESIM LISTESI', context)}
    ${rows.length === 0 ? '<p class="muted compact-muted">Destek saci snapshot satiri yok. Eksik.</p>' : `
      <table class="compact-table repeating-table">
        <thead><tr><th>Stok Kodu</th><th>Profil / Aciklama</th><th>Adet</th><th>Boy mm</th><th>Bagli Profil</th><th>Durum</th><th>Poz No</th></tr></thead>
        <tbody>${rows.map((row) => `
          <tr>
            <td>${escapeHtml(row.stockCode)}</td>
            <td>${escapeHtml(row.description)}</td>
            <td>${row.quantity}</td>
            <td>${escapeHtml(row.lengthLabel)}</td>
            <td>${escapeHtml(row.partLabel)}</td>
            <td>${escapeHtml(row.angleLabel)}</td>
            <td>${escapeHtml(formatPositionRefs(row.positionNos))}</td>
          </tr>
        `).join('')}</tbody>
      </table>
    `}
    </div>
  `;
}

function productionOrderGlassFillTable(order: ProductionOrder, context: ProductionOrderPdfContext): string {
  const map = new Map<string, AggregatedProductionTableRow>();

  order.positions.forEach((position) => {
    position.productionOutputs.productionMaterials.glassRows.forEach((row) => {
      addAggregatedProductionRow(map, {
        stockCode: row.glassType ?? '-',
        description: row.glassType ?? 'Cam / Dolgu',
        quantity: row.quantity,
        horizontalLabel: '',
        verticalLabel: '',
        lengthLabel: `${formatPlainMm(row.widthMm)} x ${formatPlainMm(row.heightMm)} mm`,
        partLabel: row.sourceOpeningIds.join(', ') || 'Opening',
        angleLabel: row.status ?? '-',
        positionNo: position.positionNo,
      });
    });
  });

  const rows = sortAggregatedProductionRows(map);
  return `
    <div class="list-page">
    ${productionListHeader(order, 'CAM / DOLGU LISTESI', context)}
    ${rows.length === 0 ? '<p class="muted compact-muted">Cam/dolgu snapshot satiri yok. Eksik.</p>' : `
      <table class="compact-table repeating-table">
        <thead><tr><th>Tip</th><th>Aciklama</th><th>Adet</th><th>Olcu</th><th>Kaynak</th><th>Durum</th><th>Poz No</th></tr></thead>
        <tbody>${rows.map((row) => `
          <tr>
            <td>${escapeHtml(row.stockCode)}</td>
            <td>${escapeHtml(row.description)}</td>
            <td>${row.quantity}</td>
            <td>${escapeHtml(row.lengthLabel)}</td>
            <td>${escapeHtml(row.partLabel)}</td>
            <td>${escapeHtml(row.angleLabel)}</td>
            <td>${escapeHtml(formatPositionRefs(row.positionNos))}</td>
          </tr>
        `).join('')}</tbody>
      </table>
    `}
    </div>
  `;
}

function productionOrderAccessoryListTable(order: ProductionOrder, context: ProductionOrderPdfContext): string {
  const map = new Map<string, AggregatedProductionTableRow>();

  order.positions.forEach((position) => {
    position.productionOutputs.productionMaterials.accessoryRows.forEach((row) => {
      addAggregatedProductionRow(map, {
        stockCode: row.stockCode ?? row.accessoryId ?? '-',
        description: row.name ?? row.accessoryId ?? '-',
        quantity: row.quantity,
        horizontalLabel: '',
        verticalLabel: '',
        lengthLabel: formatAccessoryQuantity(row.quantity, row.unit),
        partLabel: row.category ?? '-',
        angleLabel: row.status ?? '-',
        positionNo: position.positionNo,
      });
    });
  });

  const rows = sortAggregatedProductionRows(map);
  return `
    <div class="list-page">
    ${productionListHeader(order, 'AKSESUAR LISTESI', context)}
    ${rows.length === 0 ? '<p class="muted compact-muted">Aksesuar snapshot satiri yok. Eksik.</p>' : `
      <table class="compact-table repeating-table">
        <thead><tr><th>Stok Kodu</th><th>Ad</th><th>Adet</th><th>Miktar</th><th>Kategori</th><th>Durum</th><th>Poz No</th></tr></thead>
        <tbody>${rows.map((row) => `
          <tr>
            <td>${escapeHtml(row.stockCode)}</td>
            <td>${escapeHtml(row.description)}</td>
            <td>${row.quantity}</td>
            <td>${escapeHtml(row.lengthLabel)}</td>
            <td>${escapeHtml(row.partLabel)}</td>
            <td>${escapeHtml(row.angleLabel)}</td>
            <td>${escapeHtml(formatPositionRefs(row.positionNos))}</td>
          </tr>
        `).join('')}</tbody>
      </table>
    `}
    </div>
  `;
}

function productionOrderStockPlanTable(order: ProductionOrder, context: ProductionOrderPdfContext): string {
  const rows = order.positions.flatMap((position) =>
    position.productionOutputs.stockOptimization.map((plan) => ({ position, plan })),
  );

  return `
    <div class="list-page">
    ${productionListHeader(order, 'STOK / CUBUK OPTIMIZASYONU', context)}
    ${rows.length === 0 ? '<p class="muted compact-muted">Cubuk optimizasyon snapshot satiri yok. Eksik.</p>' : `
      <table class="compact-table repeating-table">
        <thead><tr><th>Profil</th><th>Durum</th><th>Cubuk</th><th>Stok Boyu</th><th>Kesimler ve Acilar</th><th>Kalan</th><th>Poz No</th></tr></thead>
        <tbody>${rows.map(({ position, plan }) => {
          const cuts = plan.status === 'COMPLETE'
            ? plan.bars.map((bar) => `C${bar.barIndex}: ${bar.cuts.map((cut) => formatStockPlanCut(cut)).join(', ')}`).join(' | ')
            : plan.warnings.join(' | ');
          return `
            <tr>
              <td>${escapeHtml(plan.profileId)}</td>
              <td>${escapeHtml(plan.status)}</td>
              <td>${plan.status === 'COMPLETE' ? plan.requiredBars : '-'}</td>
              <td>${plan.status === 'COMPLETE' ? formatMm(plan.stockLengthMm) : '-'}</td>
              <td>${escapeHtml(cuts || 'Eksik')}</td>
              <td>${plan.status === 'COMPLETE' ? formatMm(plan.totalRemainingMm) : '-'}</td>
              <td>POZ ${position.positionNo}</td>
            </tr>
          `;
        }).join('')}</tbody>
      </table>
    `}
    </div>
  `;
}

function productionListHeader(order: ProductionOrder, title: string, context: ProductionOrderPdfContext): string {
  return `
    <div class="production-list-head">
      <div class="list-head-grid">
        <span>Cari Kodu</span><strong>${escapeHtml(getProductionOrderCustomerCode(order))}</strong>
        <span>Siparis No</span><strong>${escapeHtml(order.productionNumber)}</strong>
        <span>Sayfa</span><strong></strong>
        <span>Cari Unvani</span><strong>${escapeHtml(getProductionOrderAccountTitle(order, context))}</strong>
        <span>Revizyon</span><strong>R${order.revisionNumber}</strong>
        <span>Tarih</span><strong>${formatDateForPdf(order.createdAt)}</strong>
      </div>
      <div class="production-list-title">${escapeHtml(title)}</div>
    </div>
  `;
}

type AggregatedProductionTableRow = {
  stockCode: string;
  description: string;
  quantity: number;
  horizontalLabel: string;
  verticalLabel: string;
  lengthLabel: string;
  partLabel: string;
  angleLabel: string;
  groupLabel: string;
  positionNos: number[];
};

function addAggregatedProductionRow(
  map: Map<string, AggregatedProductionTableRow>,
  row: Omit<AggregatedProductionTableRow, 'positionNos' | 'groupLabel'> & {
    groupLabel?: string | undefined;
    positionNo: number;
  },
): void {
  const groupLabel = row.groupLabel ?? '';
  const key = [
    groupLabel,
    row.stockCode,
    row.description,
    row.horizontalLabel,
    row.verticalLabel,
    row.lengthLabel,
    row.partLabel,
    row.angleLabel,
  ].join('|');
  const existing = map.get(key);

  if (existing) {
    existing.quantity += row.quantity;
    if (!existing.positionNos.includes(row.positionNo)) {
      existing.positionNos.push(row.positionNo);
    }
    return;
  }

  map.set(key, {
    stockCode: row.stockCode,
    description: row.description,
    quantity: row.quantity,
    horizontalLabel: row.horizontalLabel,
    verticalLabel: row.verticalLabel,
    lengthLabel: row.lengthLabel,
    partLabel: row.partLabel,
    angleLabel: row.angleLabel,
    groupLabel,
    positionNos: [row.positionNo],
  });
}

function sortAggregatedProductionRows(map: Map<string, AggregatedProductionTableRow>): AggregatedProductionTableRow[] {
  return [...map.values()].sort(
    (first, second) =>
      first.groupLabel.localeCompare(second.groupLabel) ||
      first.stockCode.localeCompare(second.stockCode) ||
      first.description.localeCompare(second.description) ||
      first.horizontalLabel.localeCompare(second.horizontalLabel) ||
      first.verticalLabel.localeCompare(second.verticalLabel),
  );
}

function getProductionCutDisplayRows(row: WorkshopPdfData['cutRows'][number]): {
  description: string;
  quantity: number;
  horizontalLabel: string;
  verticalLabel: string;
  directionLabel: string;
}[] {
  const baseDescription = row.profileName ?? row.profileId ?? '-';
  const sourceLabel = row.sourceModuleLabel;
  const isHorizontal = isHorizontalCutRow(sourceLabel);
  const isVertical = isVerticalCutRow(sourceLabel) || !sourceLabel;
  const canSplitDirectionalPair = row.quantity === 2;
  const directions =
    canSplitDirectionalPair && isHorizontal
      ? ['Ust yatay', 'Alt yatay']
      : canSplitDirectionalPair && isVertical
        ? ['Sol dikey', 'Sag dikey']
        : [sourceLabel || (isHorizontal ? 'Yatay' : 'Dikey')];

  return directions.map((directionLabel) => ({
    description: baseDescription,
    quantity: directions.length > 1 ? row.quantity / directions.length : row.quantity,
    horizontalLabel: isHorizontal ? formatPlainMm(row.cutLengthMm) : '',
    verticalLabel: isVertical ? formatPlainMm(row.cutLengthMm) : '',
    directionLabel,
  }));
}

function isHorizontalCutRow(label: string | undefined): boolean {
  const normalized = label?.toLocaleLowerCase('tr-TR') ?? '';
  return normalized.includes('yatay') || normalized.includes('horizontal') || normalized.includes('kemer');
}

function isVerticalCutRow(label: string | undefined): boolean {
  const normalized = label?.toLocaleLowerCase('tr-TR') ?? '';
  return normalized.includes('dikey') || normalized.includes('vertical');
}

function formatPositionRefs(positionNos: number[]): string {
  return positionNos
    .sort((first, second) => first - second)
    .map((positionNo) => `POZ ${positionNo}`)
    .join(', ');
}

function productionOrderMaterialTotalsTable(order: ProductionOrder): string {
  const totals = new Map<string, { group: string; code: string; quantity: number; unit: string; stockStatus: string }>();

  order.positions.forEach((position) => {
    const summary = position.productionOutputs.productionMaterials;
    summary.profileRows.forEach((row) => addTotal(totals, {
      group: 'PVC',
      code: row.stockCode ?? row.profileId ?? '-',
      quantity: row.quantity,
      unit: 'adet',
      stockStatus: getPositionStockStatus(position, row.stockCode ?? row.profileId ?? '-'),
    }));
    summary.glassRows.forEach((row) => addTotal(totals, {
      group: 'Cam',
      code: row.glassType ?? '-',
      quantity: row.quantity,
      unit: 'adet',
      stockStatus: getPositionStockStatus(position, row.glassType ?? '-'),
    }));
    summary.reinforcementRows.forEach((row) => addTotal(totals, {
      group: 'Sac',
      code: row.stockCode ?? row.reinforcementProfileId ?? '-',
      quantity: row.quantity,
      unit: 'adet',
      stockStatus: getPositionStockStatus(position, row.stockCode ?? row.reinforcementProfileId ?? '-'),
    }));
    summary.accessoryRows.forEach((row) => addTotal(totals, {
      group: 'Aksesuar',
      code: row.stockCode ?? row.accessoryId ?? '-',
      quantity: row.quantity,
      unit: row.unit,
      stockStatus: getPositionStockStatus(position, row.stockCode ?? row.accessoryId ?? '-'),
    }));
  });

  if (totals.size === 0) {
    return '<p class="muted">Toplam malzeme satiri yok.</p>';
  }

  return `
    <table class="compact-table">
      <thead><tr><th>Grup</th><th>Stok / Kod</th><th>Gerekli</th><th>Stok Durumu</th></tr></thead>
      <tbody>${[...totals.values()].map((row) => `
        <tr>
          <td>${escapeHtml(row.group)}</td>
          <td>${escapeHtml(row.code)}</td>
          <td>${escapeHtml(formatTotalQuantity(row.quantity, row.unit))}</td>
          <td>${escapeHtml(row.stockStatus)}</td>
        </tr>
      `).join('')}</tbody>
    </table>
  `;
}

function productionOrderStockStatusTable(order: ProductionOrder): string {
  const rows = order.positions.flatMap((position) =>
    (position.productionOutputs.stockAvailability ?? []).map((row) => ({ position, row })),
  );
  const missingRows = rows.filter(({ row }) =>
    row.status !== 'AVAILABLE' && row.status !== 'NOT_TRACKED',
  );

  if (missingRows.length === 0) {
    return '<p class="muted">Eksik malzeme bulunmuyor veya stok snapshot kaydi yok.</p>';
  }

  return `
    <h2>Eksik Malzemeler</h2>
    <table class="compact-table">
      <thead><tr><th>Poz</th><th>Malzeme</th><th>Gerekli</th><th>Mevcut</th><th>Durum</th></tr></thead>
      <tbody>${missingRows.map(({ position, row }) => `
        <tr>
          <td>POZ ${position.positionNo}</td>
          <td>${escapeHtml(row.requirement.name)}</td>
          <td>${escapeHtml(formatStockQuantity(row.requiredQuantity, row.requirement.unit))}</td>
          <td>${escapeHtml(formatStockQuantity(row.availableQuantity, row.requirement.unit))}</td>
          <td>${escapeHtml(getStockAvailabilityLabel(row.status))}</td>
        </tr>
      `).join('')}</tbody>
    </table>
  `;
}

function addTotal(
  totals: Map<string, { group: string; code: string; quantity: number; unit: string; stockStatus: string }>,
  row: { group: string; code: string; quantity: number; unit: string; stockStatus: string },
): void {
  const key = `${row.group}|${row.code}|${row.unit}`;
  const existing = totals.get(key);
  if (existing) {
    existing.quantity += row.quantity;
    if (existing.stockStatus === 'Snapshot yok') {
      existing.stockStatus = row.stockStatus;
    }
    return;
  }

  totals.set(key, { ...row });
}

function getPositionStockStatus(position: ProductionOrderPosition, code: string): string {
  const stockRows = position.productionOutputs.stockAvailability ?? [];
  const matched = stockRows.find((row) =>
    row.requirement.stockCode === code ||
    row.requirement.referenceId === code ||
    row.inventoryItem?.stockCode === code,
  );

  return matched ? getStockAvailabilityLabel(matched.status) : 'Snapshot yok';
}

function getProductionOrderCustomerLabel(order: ProductionOrder, context: ProductionOrderPdfContext = {}): string {
  return context.customerName?.trim() || getProductionOrderCustomerCode(order);
}

function getProductionOrderCustomerCode(order: ProductionOrder): string {
  return order.positions.map((position) => position.designSnapshot.customerId).find(Boolean) ?? '-';
}

function getProductionOrderAccountTitle(order: ProductionOrder, context: ProductionOrderPdfContext): string {
  return context.accountTitle?.trim() || context.customerName?.trim() || getProductionOrderCustomerCode(order);
}

function formatOptionalProductionOfferTotal(order: ProductionOrder, context: ProductionOrderPdfContext): string {
  if (typeof context.quoteTotal === 'number' && Number.isFinite(context.quoteTotal)) {
    return formatCurrency(context.quoteTotal);
  }

  const total = order.positions.reduce((sum, position) => {
    const value = position.productionOutputs.quotePdfData.grandTotal ?? position.productionOutputs.pricing.grandTotal;
    return typeof value === 'number' && Number.isFinite(value) ? sum + value : sum;
  }, 0);

  return total > 0 ? formatCurrency(total) : 'Teklif tutari girilecek';
}

function getProductionOrderJoineryTotals(order: ProductionOrder): {
  totalJoinery: number;
  window: number;
  door: number;
  slidingWindow: number;
  slidingDoor: number;
} {
  return getJobJoineryTotals(order.positions.map((position) => buildDesignFromProductionPosition(position)));
}

function getJobJoineryTotals(designs: DesignProject[]): {
  totalJoinery: number;
  window: number;
  door: number;
  slidingWindow: number;
  slidingDoor: number;
} {
  return designs.reduce(
    (totals, position) => {
      const design = position;
      const panels = collectPanels(design.rootNode);
      const hasDoor = panels.some((panel) => panel.openingType === 'door-left' || panel.openingType === 'door-right');
      const hasSliding = panels.some((panel) => panel.openingType === 'sliding-left' || panel.openingType === 'sliding-right');
      const looksLikeDoor = design.height >= 1900 || design.name.toLocaleLowerCase('tr-TR').includes('kapi');
      const quantity = design.quantity;

      totals.totalJoinery += quantity;
      if (hasDoor) {
        totals.door += quantity;
      } else if (hasSliding && looksLikeDoor) {
        totals.slidingDoor += quantity;
      } else if (hasSliding) {
        totals.slidingWindow += quantity;
      } else {
        totals.window += quantity;
      }

      return totals;
    },
    { totalJoinery: 0, window: 0, door: 0, slidingWindow: 0, slidingDoor: 0 },
  );
}

function formatDateForPdf(value: string): string {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString('tr-TR') : '-';
}

function formatTotalQuantity(quantity: number, unit: string): string {
  if (unit === 'adet') {
    return `${quantity.toLocaleString('tr-TR', { maximumFractionDigits: 2 })} adet`;
  }

  return `${quantity.toLocaleString('tr-TR', { maximumFractionDigits: 2 })} ${unit}`;
}

function pageTemplate({
  title,
  subtitle,
  companyProfile,
  body,
  productionMode = false,
  hideDocumentHeader = false,
}: {
  title: string;
  subtitle: string;
  companyProfile: CompanyProfile;
  body: string;
  productionMode?: boolean;
  hideDocumentHeader?: boolean;
}): string {
  return `
    <!doctype html>
    <html>
      <head>
        <meta charset="utf-8" />
        <style>
          body { color: #16211d; font-family: Arial, sans-serif; margin: ${productionMode ? '18px' : '28px'}; }
          h1 { font-size: ${productionMode ? '22px' : '26px'}; margin: 0; }
          h2 { border-bottom: 1px solid #d9e2dc; font-size: 16px; margin: 18px 0 8px; padding-bottom: 5px; }
          .subtitle { color: #60716a; margin-top: 4px; }
          .meta { color: #60716a; font-size: 12px; margin-top: 8px; }
          .company { background: #f6faf7; border: 1px solid #d9e2dc; border-radius: 8px; margin-bottom: 14px; padding: 10px 12px; }
          .company-name { font-size: 18px; font-weight: 700; }
          .company-detail { color: #60716a; font-size: 12px; margin-top: 3px; }
          .total { background: #157A69; border-radius: 8px; color: white; margin: 18px 0; padding: 16px; }
          .total .label { font-size: 12px; opacity: 0.9; }
          .total .value { font-size: 30px; font-weight: 700; margin-top: 4px; }
          .section { border: 1px solid #d9e2dc; border-radius: 8px; margin-top: 12px; overflow: hidden; }
          .row { display: flex; border-bottom: 1px solid #edf2ef; }
          .row:last-child { border-bottom: 0; }
          .key { background: #f6faf7; color: #60716a; flex: 1; padding: 9px 11px; }
          .val { flex: 1.4; font-weight: 700; padding: 9px 11px; text-align: right; }
          .muted { color: #60716a; font-size: 12px; margin-top: 18px; }
          table { border-collapse: collapse; margin-top: 8px; width: 100%; }
          th, td { border: 1px solid #d9e2dc; font-size: 12px; padding: 8px; text-align: left; }
          th { background: #f6faf7; color: #60716a; }
          .production-grid { align-items: flex-start; display: flex; gap: 14px; margin-top: 16px; }
          .profile-banner { background: #f6faf7; border: 1px solid #b8d5cb; border-radius: 8px; display: flex; gap: 8px; margin-top: 12px; padding: 10px; }
          .profile-pill { flex: 1; }
          .profile-pill span { color: #60716a; display: block; font-size: 10px; }
          .profile-pill strong { color: #16211d; display: block; font-size: 12px; margin-top: 3px; }
          .production-drawing { background: #ffffff; border: 1px solid #d9e2dc; border-radius: 8px; flex: 1.8; padding: 10px; text-align: center; }
          .production-summary { border: 1px solid #d9e2dc; border-radius: 8px; flex: 1; overflow: hidden; }
          .visual-preview { background: #eef3f0; border: 1px solid #d9e2dc; border-radius: 8px; padding: 10px; text-align: center; }
          .job-summary { margin-top: 14px; }
          .cover-card { page-break-after: auto; }
          .drawing-sheet { page-break-after: always; }
          .sheet-header { align-items: flex-start; border-bottom: 1px solid #16211d; display: flex; gap: 10px; justify-content: space-between; margin-bottom: 6px; padding-bottom: 4px; }
          .sheet-kicker { color: #60716a; font-size: 8px; font-weight: 800; letter-spacing: 0; }
          .sheet-title { color: #16211d; font-size: 13px; font-weight: 800; margin-top: 1px; }
          .sheet-meta { color: #16211d; display: grid; font-size: 8px; gap: 1px 8px; grid-template-columns: repeat(3, auto); text-align: right; }
          .job-design-block { page-break-inside: avoid; margin-top: 18px; }
          .compact-preview { margin-top: 10px; }
          .kv { display: flex; border-bottom: 1px solid #edf2ef; font-size: 11px; }
          .kv:last-child { border-bottom: 0; }
          .kv span { background: #f6faf7; color: #60716a; flex: 0.8; padding: 7px; }
          .kv strong { flex: 1.2; padding: 7px; text-align: right; }
          .note-box { border: 1px solid #d9e2dc; border-radius: 8px; font-size: 12px; margin-top: 10px; padding: 10px; }
          .status-box { align-items: center; border-radius: 8px; display: flex; justify-content: space-between; margin-top: 10px; padding: 10px; }
          .status-box.ok { background: #edf8f3; border: 1px solid #82c5ad; }
          .status-box.warn { background: #fff7e6; border: 1px solid #f0c36d; }
          .warnings { color: #8a4b00; font-size: 12px; margin: 8px 0 0 18px; padding: 0; }
          .stock-plan { border: 1px solid #d9e2dc; border-radius: 8px; margin-top: 8px; padding: 10px; page-break-inside: avoid; }
          .stock-plan.blocked { background: #fff7e6; border-color: #f0c36d; }
          .stock-plan-head { display: flex; justify-content: space-between; margin-bottom: 5px; }
          .bar-row { border-top: 1px solid #edf2ef; display: grid; font-size: 11px; gap: 6px; grid-template-columns: 70px 1fr 90px; padding: 6px 0; }
          .cut-list-table th, .cut-list-table td { font-size: 10.5px; padding: 5px 6px; }
          .compact-table th, .compact-table td { font-size: 9.6px; padding: 4px 5px; }
          .repeating-table thead { display: table-header-group; }
          .repeating-table tr { page-break-inside: avoid; }
          .list-page { margin-top: 14px; }
          .page-break-before { page-break-before: always; }
          .production-list-head { margin: 0 0 8px; }
          .list-head-grid { display: grid; font-size: 9px; gap: 2px 8px; grid-template-columns: 62px 1fr 58px 1fr 42px 62px; }
          .list-head-grid span { color: #60716a; }
          .list-head-grid strong { color: #16211d; font-weight: 700; min-height: 10px; }
          .production-list-title { border-bottom: 1px solid #16211d; border-top: 1px solid #16211d; font-size: 15px; font-weight: 800; letter-spacing: 3px; margin-top: 8px; padding: 5px 0; text-align: center; }
          .material-list-table th, .material-list-table td { font-size: 9.8px; padding: 4px 5px; vertical-align: top; }
          .material-list-table th:nth-child(4), .material-list-table td:nth-child(4) { white-space: nowrap; }
          .material-list-table th:nth-child(5), .material-list-table td:nth-child(5) { white-space: nowrap; }
          .cut-list-table .num { text-align: right; white-space: nowrap; }
          .cut-group-row td { background: #f6faf7; color: #16211d; font-weight: 700; }
          .direction-symbol { display: inline-block; font-family: "Courier New", monospace; font-size: 13px; min-width: 16px; text-align: center; }
          .position-grid { display: grid; gap: 12px; grid-template-columns: repeat(2, minmax(0, 1fr)); margin-top: 10px; }
          .position-card { border: 1px solid #d9e2dc; border-radius: 8px; page-break-inside: avoid; padding: 8px; }
          .position-card-title { color: #16211d; display: flex; font-size: 11px; font-weight: 700; justify-content: space-between; margin-bottom: 4px; }
          .position-card-meta { color: #60716a; font-size: 10px; margin-top: 3px; }
          .tech-summary, .measurement-box { border: 1px solid #d9e2dc; border-radius: 8px; overflow: hidden; }
          .tech-title { background: #f6faf7; color: #16211d; font-size: 11px; font-weight: 800; padding: 7px 9px; }
          .tech-row, .measure-row { display: flex; border-top: 1px solid #edf2ef; font-size: 10.5px; }
          .tech-row span, .measure-row span { color: #60716a; flex: 0.9; padding: 6px 8px; }
          .tech-row strong, .measure-row strong { flex: 1.1; padding: 6px 8px; text-align: right; }
          .po-warning { background: #fff7e6; border: 1px solid #f0c36d; border-radius: 8px; color: #7a3d00; font-size: 11px; margin-top: 10px; padding: 8px 10px; }
          .compact-muted { margin-top: 6px; }
          .final-summary { page-break-before: auto; }
          .order-info-panel { border-bottom: 1px solid #16211d; border-top: 1px solid #16211d; margin: 8px 0 10px; padding: 6px 0; }
          .order-info-row { display: grid; font-size: 8.5px; gap: 4px 6px; grid-template-columns: 78px 1fr 46px 1.7fr; margin-bottom: 3px; }
          .order-info-row span, .offer-band span, .joinery-summary-grid span { color: #60716a; font-weight: 700; }
          .order-info-row strong, .offer-band strong, .joinery-summary-grid strong { color: #16211d; font-weight: 800; }
          .offer-band { background: #f6faf7; display: flex; font-size: 9px; justify-content: space-between; margin: 4px 0; padding: 5px 6px; }
          .joinery-summary-grid { display: grid; gap: 3px 6px; grid-template-columns: repeat(6, minmax(0, 1fr)); }
          .joinery-summary-grid div { border: 1px solid #d9e2dc; min-height: 26px; padding: 4px; text-align: center; }
          .joinery-summary-grid span { display: block; font-size: 7px; line-height: 8px; }
          .joinery-summary-grid strong { display: block; font-size: 12px; line-height: 14px; margin-top: 1px; }
          .cover-position-grid { column-count: 3; column-gap: 10px; margin-top: 6px; }
          .cover-position-card { break-inside: avoid; display: inline-block; margin: 0 0 8px; page-break-inside: avoid; padding: 0; width: 100%; }
          .cover-position-title { color: #16211d; font-size: 9px; font-weight: 800; line-height: 11px; }
          .cover-position-drawing { background: transparent; margin-top: 2px; padding: 0; text-align: center; }
          .cover-position-drawing .design-svg { max-height: 132px; width: 100%; }
          .cover-position-meta { color: #16211d; font-size: 7.8px; font-weight: 700; line-height: 9px; margin-top: 1px; }
          .drawing { background: #f4f7f5; border: 1px solid #d9e2dc; border-radius: 8px; margin-top: 18px; padding: 18px; text-align: center; }
          .design-svg { max-width: 100%; }
          @page { margin: 16px; }
        </style>
      </head>
      <body>
        ${hideDocumentHeader ? '' : companyBlock(companyProfile)}
        ${hideDocumentHeader ? '' : `<h1>${escapeHtml(title)}</h1>`}
        ${hideDocumentHeader ? '' : `<div class="subtitle">${escapeHtml(subtitle)}</div>`}
        ${hideDocumentHeader ? '' : `<div class="meta">Tarih: ${new Date().toLocaleDateString('tr-TR')}</div>`}
        ${body}
      </body>
    </html>
  `;
}

function companyBlock(companyProfile: CompanyProfile): string {
  if (!companyProfile.companyName && !companyProfile.ownerName && !companyProfile.phone && !companyProfile.address) {
    return '';
  }

  return `
    <div class="company">
      <div class="company-name">${escapeHtml(companyProfile.companyName || 'Firma')}</div>
      ${companyProfile.ownerName ? `<div class="company-detail">Yetkili: ${escapeHtml(companyProfile.ownerName)}</div>` : ''}
      ${companyProfile.phone ? `<div class="company-detail">Telefon: ${escapeHtml(companyProfile.phone)}</div>` : ''}
      ${companyProfile.address ? `<div class="company-detail">Adres: ${escapeHtml(companyProfile.address)}</div>` : ''}
      ${companyProfile.taxInfo ? `<div class="company-detail">${escapeHtml(companyProfile.taxInfo)}</div>` : ''}
    </div>
  `;
}

function buildDesignSvg(design: DesignProject): string {
  const referencePanels = getReferenceWindowPanelsForPdf(design);
  if (referencePanels) {
    return buildReferenceWindowSvg(620, 455, design, true);
  }

  const canvasWidth = 620;
  const canvasHeight = 455;
  const summary = calculateDesignMaterialSummary(design);
  const layout = calculateDesignLayout({
    rootNode: design.rootNode,
    designWidth: design.width,
    designHeight: design.height,
    canvasWidth,
    canvasHeight,
    padding: 78,
  });
  const profileColor = getDesignProfileColor(design.profileSystem).hexValue;
  const frame = layout.frameBounds;
  const rootFrame = design.rootNode.type === 'frame' ? design.rootNode : null;
  const isArch = rootFrame ? isArchTopFrame(rootFrame) : false;
  const isTriangle = rootFrame ? isTriangleTopFrame(rootFrame) : false;
  const isGable = rootFrame ? isGableTopFrame(rootFrame) : false;
  const isSloped = rootFrame ? isSlopedTopFrame(rootFrame) : false;
  const archHeight = isArch && rootFrame ? getArchHeight(rootFrame, design.height) * layout.scale : 0;
  const trianglePeakRatio = rootFrame ? getTrianglePeakRatio(rootFrame) : 0.5;
  const gableShoulderRatio = rootFrame ? getGableShoulderRatio(rootFrame) : 0.34;
  const slopedHighSide = rootFrame ? getSlopedHighSide(rootFrame) : 'left';
  const slopedShoulderRatio = rootFrame ? getSlopedShoulderRatio(rootFrame) : 0.24;
  const framePath = isTriangle
    ? buildTriangleFramePath(frame.x, frame.y, frame.width, frame.height, trianglePeakRatio)
    : isGable
      ? buildGableFramePath(frame.x, frame.y, frame.width, frame.height, trianglePeakRatio, gableShoulderRatio)
      : isSloped
        ? buildSlopedTopFramePath(frame.x, frame.y, frame.width, frame.height, slopedHighSide, slopedShoulderRatio)
    : isArch
      ? buildArchFramePath(frame.x, frame.y, frame.width, frame.height, archHeight)
      : '';
  const isShapedFrame = isArch || isTriangle || isGable || isSloped;
  const frameStroke = 8;
  const frameProfileThickness = getSafePdfFrameThickness(summary.frameWidth, layout.scale, frame, 24);
  const splitProfileThickness = getSafePdfSplitThickness(summary.mullionWidth, layout.scale, frame, 24);
  const panelNodes = new Map(collectPanels(design.rootNode).map((panel) => [panel.id, panel]));
  const panelMeasurements = new Map(summary.panels.map((panel) => [panel.panelId, panel]));
  const isSingleTrianglePanel = isTriangle && layout.panelBounds.length === 1 && layout.splitBounds.length === 0;
  const isSingleSlopedPanel = isSloped && layout.panelBounds.length === 1 && layout.splitBounds.length === 0;
  const shutterHeight =
    rootFrame?.rollerShutter?.enabled
      ? Math.min(frame.height * 0.34, Math.max(16, rootFrame.rollerShutter.height * layout.scale))
      : 0;

  const panels = isGable
    ? buildGablePanelSetSvg({
        frame,
        panelBounds: layout.panelBounds,
        splitBounds: layout.splitBounds,
        panelNodes,
        panelMeasurements,
        frameProfileThickness,
        splitProfileThickness,
        profileColor,
        peakRatio: trianglePeakRatio,
        shoulderRatio: gableShoulderRatio,
        withLabels: true,
      })
    : isSingleSlopedPanel
    ? buildSlopedFixedPanelSvg(
        frame.x,
        frame.y,
        frame.width,
        frame.height,
        slopedHighSide,
        slopedShoulderRatio,
        frameProfileThickness,
        profileColor,
        panelMeasurements.get(layout.panelBounds[0]?.nodeId ?? '')?.glassWidth && panelMeasurements.get(layout.panelBounds[0]?.nodeId ?? '')?.glassHeight
          ? `${panelMeasurements.get(layout.panelBounds[0]?.nodeId ?? '')?.glassWidth} * ${panelMeasurements.get(layout.panelBounds[0]?.nodeId ?? '')?.glassHeight}`
          : '',
        Boolean(panelNodes.get(layout.panelBounds[0]?.nodeId ?? '')?.insectScreen),
        panelNodes.get(layout.panelBounds[0]?.nodeId ?? '')?.glass?.glassTypeId === 'pvc-panel',
      )
    : isSingleTrianglePanel
    ? buildTriangleFixedPanelSvg(
        frame.x,
        frame.y,
        frame.width,
        frame.height,
        trianglePeakRatio,
        frameProfileThickness,
        profileColor,
        Boolean(panelNodes.get(layout.panelBounds[0]?.nodeId ?? '')?.insectScreen),
      )
    : isArch
    ? buildArchPanelSetSvg({
        frame,
        archHeight,
        panelBounds: layout.panelBounds,
        panelNodes,
        panelMeasurements,
        frameProfileThickness,
        splitProfileThickness,
        profileColor,
        withLabels: true,
      })
    : layout.panelBounds
        .map((panel, index) => {
      const drawablePanel = getDrawablePanelBoundsForPdf(panel, frame, frameProfileThickness, splitProfileThickness);
      const panelNode = panelNodes.get(panel.nodeId);
      const isPvcPanel = panelNode?.glass?.glassTypeId === 'pvc-panel';
      const measurement = panelMeasurements.get(panel.nodeId);
      const hasSash = drawablePanel.openingType !== 'fixed';
      const panelInsets = getSafePdfPanelInsets(drawablePanel, hasSash);
      const effectiveInset = panelInsets.glassInset;
      const x = round(drawablePanel.x + effectiveInset);
      const y = round(drawablePanel.y + effectiveInset);
      const width = round(Math.max(8, drawablePanel.width - effectiveInset * 2));
      const height = round(Math.max(8, drawablePanel.height - effectiveInset * 2));
      const openingBounds = getOpeningSymbolBoundsForPdf(drawablePanel);
      const opening = isPvcPanel
        ? ''
        : buildOpeningSymbol(
            drawablePanel.openingType,
            openingBounds.x,
            openingBounds.y,
            openingBounds.width,
            openingBounds.height,
          );
      const insectScreen = panelNode?.insectScreen ? buildInsectScreenSymbol(drawablePanel, effectiveInset) : '';
      const glassLabel = measurement
        ? isPvcPanel
          ? `PVC ${measurement.glassWidth} * ${measurement.glassHeight}`
          : `${measurement.glassWidth} * ${measurement.glassHeight}`
        : '';
      const panelLabel = `${index + 1}`;

      return `
        ${buildProfiledPanelSvg(drawablePanel.x + 4, drawablePanel.y + 4, drawablePanel.width - 8, drawablePanel.height - 8, panelInsets.profileInset, profileColor)}
        <rect x="${round(x - 3)}" y="${round(y - 3)}" width="${round(width + 6)}" height="${round(height + 6)}" fill="none" stroke="${mixHexForPdf('#17211e', profileColor, 0.18)}" stroke-width="1.4" />
        <rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${isPvcPanel ? '#f3f5f1' : 'url(#pdfGlassGradient)'}" stroke="#aebbb7" stroke-width="1.2" />
        ${isPvcPanel ? buildPvcPanelDetailSvg(x, y, width, height) : buildGlassUnitDetailSvg(x, y, width, height, profileColor)}
        ${insectScreen}
        ${opening}
        <circle cx="${round(x + width / 2)}" cy="${round(y + height / 2)}" r="2.5" fill="#16211d" />
        <text x="${round(x + width / 2)}" y="${round(y + height / 2 - 8)}" text-anchor="middle" font-size="10" font-weight="700" fill="#16211d">${escapeHtml(glassLabel)}</text>
        <text x="${round(x + 8)}" y="${round(y + 14)}" font-size="10" font-weight="700" fill="#16211d">P${panelLabel}</text>
        ${buildHorizontalDimension(panel.x, panel.x + panel.width, frame.y + frame.height + 42 + index * 4, `${Math.round(panel.realWidth)} mm`)}
      `;
        })
        .join('');

  const splits = isSingleTrianglePanel || isGable
    ? ''
    : isArch
      ? layout.splitBounds
          .map((split) => buildArchSplitProfileSvg(split, frame, archHeight, splitProfileThickness, profileColor))
          .join('')
    : layout.splitBounds
        .map((split) => buildSplitProfileSvg(split, splitProfileThickness, profileColor))
        .join('');
  const innerFramePath =
    isArch || isTriangle || isSloped
      ? isTriangle
        ? buildTriangleFramePath(
            frame.x + frameProfileThickness,
            frame.y + frameProfileThickness,
            frame.width - frameProfileThickness * 2,
            frame.height - frameProfileThickness * 2,
            trianglePeakRatio,
          )
        : isSloped
          ? buildSlopedTopFramePath(
              frame.x + frameProfileThickness,
              frame.y + frameProfileThickness,
              frame.width - frameProfileThickness * 2,
              frame.height - frameProfileThickness * 2,
              slopedHighSide,
              slopedShoulderRatio,
            )
        : buildArchFramePath(
            frame.x + frameProfileThickness,
            frame.y + frameProfileThickness,
            frame.width - frameProfileThickness * 2,
            frame.height - frameProfileThickness * 2,
            Math.max(20, archHeight - frameProfileThickness),
          )
      : null;
  const shapedInnerFramePath = isGable
    ? buildGableFramePath(
        frame.x + frameProfileThickness,
        frame.y + frameProfileThickness,
        frame.width - frameProfileThickness * 2,
        frame.height - frameProfileThickness * 2,
        trianglePeakRatio,
        gableShoulderRatio,
      )
    : innerFramePath;

  return `
    <svg class="design-svg" width="${canvasWidth}" height="${canvasHeight}" viewBox="0 0 ${canvasWidth} ${canvasHeight}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="pdfGlassGradient" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#a7ddf2" stop-opacity="0.88" />
          <stop offset="0.5" stop-color="#f4fcfe" stop-opacity="0.98" />
          <stop offset="1" stop-color="#c2eaf8" stop-opacity="0.9" />
        </linearGradient>
        ${shapedInnerFramePath ? `<clipPath id="pdfFrameClip"><path d="${shapedInnerFramePath}" /></clipPath>` : ''}
      </defs>
      <rect x="0" y="0" width="${canvasWidth}" height="${canvasHeight}" rx="10" fill="#eef3f0" />
      ${!isShapedFrame ? buildGenericMountingFrameSvg(frame.x, frame.y, frame.width, frame.height, frameProfileThickness, profileColor) : ''}
      ${
        isShapedFrame
          ? `<path d="${framePath}" fill="#f8fbf9" stroke="${profileColor}" stroke-width="${frameStroke}" />`
          : `<rect x="${round(frame.x)}" y="${round(frame.y)}" width="${round(frame.width)}" height="${round(frame.height)}" fill="#f8fbf9" stroke="${profileColor}" stroke-width="${frameStroke}" />`
      }
      ${shutterHeight > 0 ? buildRollerShutterSvg(frame.x, frame.y, frame.width, shutterHeight) : ''}
      <g ${shapedInnerFramePath ? 'clip-path="url(#pdfFrameClip)"' : ''}>
        ${panels}
        ${splits}
      </g>
      ${
        isSloped
          ? buildSlopedFrameProfileSvg(frame.x, frame.y, frame.width, frame.height, frameProfileThickness, profileColor, slopedHighSide, slopedShoulderRatio)
          : isGable
            ? buildGableFrameProfileSvg(frame.x, frame.y, frame.width, frame.height, frameProfileThickness, profileColor, trianglePeakRatio, gableShoulderRatio)
          : isArch
            ? buildArchFrameProfileSvg(frame.x, frame.y, frame.width, frame.height, frameProfileThickness, profileColor, archHeight)
          : buildFrameProfileSvg(frame.x, frame.y, frame.width, frame.height, frameProfileThickness, profileColor, isShapedFrame ? framePath : null, shapedInnerFramePath)
      }
      ${
        isShapedFrame
          ? `<path d="${framePath}" fill="none" stroke="#24302c" stroke-width="2" />`
          : `<rect x="${round(frame.x)}" y="${round(frame.y)}" width="${round(frame.width)}" height="${round(frame.height)}" fill="none" stroke="#24302c" stroke-width="2" />`
      }
      <line x1="${round(frame.x)}" y1="${round(frame.y + frame.height + 22)}" x2="${round(frame.x + frame.width)}" y2="${round(frame.y + frame.height + 22)}" stroke="#16211d" stroke-width="1" />
      <text x="${round(frame.x + frame.width / 2)}" y="${round(frame.y + frame.height + 38)}" text-anchor="middle" font-size="12" fill="#16211d">${design.width} mm</text>
      <line x1="${round(frame.x - 24)}" y1="${round(frame.y)}" x2="${round(frame.x - 24)}" y2="${round(frame.y + frame.height)}" stroke="#16211d" stroke-width="1" />
      <text x="${round(frame.x - 34)}" y="${round(frame.y + frame.height / 2)}" transform="rotate(-90 ${round(frame.x - 34)} ${round(frame.y + frame.height / 2)})" text-anchor="middle" font-size="12" fill="#16211d">${design.height} mm</text>
      ${shutterHeight > 0 && rootFrame?.rollerShutter ? buildVerticalDimension(frame.x + frame.width + 28, frame.y, frame.y + shutterHeight, `Panjur ${rootFrame.rollerShutter.height} mm`) : ''}
      ${isArch ? buildVerticalDimension(frame.x + frame.width + 48, frame.y, frame.y + Math.min(archHeight, frame.height * 0.46), `Kemer ${Math.round(archHeight / Math.max(layout.scale, 0.001))} mm`) : ''}
      ${isSloped ? buildSlopedTopDimensions(frame, design.width, design.height, slopedHighSide, slopedShoulderRatio) : ''}
      ${buildPanelHeightDimensions(layout.panelBounds, frame.x - 52)}
    </svg>
  `;
}

function buildDesignPreviewSvg(design: DesignProject): string {
  const referencePanels = getReferenceWindowPanelsForPdf(design);
  if (referencePanels) {
    return buildReferenceWindowSvg(520, 300, design, false);
  }

  const canvasWidth = 520;
  const canvasHeight = 300;
  const layout = calculateDesignLayout({
    rootNode: design.rootNode,
    designWidth: design.width,
    designHeight: design.height,
    canvasWidth,
    canvasHeight,
    padding: 40,
  });
  const profileColor = getDesignProfileColor(design.profileSystem).hexValue;
  const summary = calculateDesignMaterialSummary(design);
  const frame = layout.frameBounds;
  const rootFrame = design.rootNode.type === 'frame' ? design.rootNode : null;
  const isArch = rootFrame ? isArchTopFrame(rootFrame) : false;
  const isTriangle = rootFrame ? isTriangleTopFrame(rootFrame) : false;
  const isGable = rootFrame ? isGableTopFrame(rootFrame) : false;
  const isSloped = rootFrame ? isSlopedTopFrame(rootFrame) : false;
  const archHeight = isArch && rootFrame ? getArchHeight(rootFrame, design.height) * layout.scale : 0;
  const trianglePeakRatio = rootFrame ? getTrianglePeakRatio(rootFrame) : 0.5;
  const gableShoulderRatio = rootFrame ? getGableShoulderRatio(rootFrame) : 0.34;
  const slopedHighSide = rootFrame ? getSlopedHighSide(rootFrame) : 'left';
  const slopedShoulderRatio = rootFrame ? getSlopedShoulderRatio(rootFrame) : 0.24;
  const framePath = isTriangle
    ? buildTriangleFramePath(frame.x, frame.y, frame.width, frame.height, trianglePeakRatio)
    : isGable
      ? buildGableFramePath(frame.x, frame.y, frame.width, frame.height, trianglePeakRatio, gableShoulderRatio)
      : isSloped
        ? buildSlopedTopFramePath(frame.x, frame.y, frame.width, frame.height, slopedHighSide, slopedShoulderRatio)
    : isArch
      ? buildArchFramePath(frame.x, frame.y, frame.width, frame.height, archHeight)
      : '';
  const isShapedFrame = isArch || isTriangle || isGable || isSloped;
  const frameProfileThickness = getSafePdfFrameThickness(summary.frameWidth, layout.scale, frame, 22);
  const splitProfileThickness = getSafePdfSplitThickness(summary.mullionWidth, layout.scale, frame, 22);
  const panelNodes = new Map(collectPanels(design.rootNode).map((panel) => [panel.id, panel]));
  const isSingleTrianglePanel = isTriangle && layout.panelBounds.length === 1 && layout.splitBounds.length === 0;
  const isSingleSlopedPanel = isSloped && layout.panelBounds.length === 1 && layout.splitBounds.length === 0;
  const shutterHeight =
    rootFrame?.rollerShutter?.enabled
      ? Math.min(frame.height * 0.34, Math.max(16, rootFrame.rollerShutter.height * layout.scale))
      : 0;

  const panels = isGable
    ? buildGablePanelSetSvg({
        frame,
        panelBounds: layout.panelBounds,
        splitBounds: layout.splitBounds,
        panelNodes,
        panelMeasurements: new Map(),
        frameProfileThickness,
        splitProfileThickness,
        profileColor,
        peakRatio: trianglePeakRatio,
        shoulderRatio: gableShoulderRatio,
        withLabels: false,
      })
    : isSingleSlopedPanel
    ? buildSlopedFixedPanelSvg(
        frame.x,
        frame.y,
        frame.width,
        frame.height,
        slopedHighSide,
        slopedShoulderRatio,
        frameProfileThickness,
        profileColor,
        '',
        Boolean(panelNodes.get(layout.panelBounds[0]?.nodeId ?? '')?.insectScreen),
        panelNodes.get(layout.panelBounds[0]?.nodeId ?? '')?.glass?.glassTypeId === 'pvc-panel',
      )
    : isSingleTrianglePanel
    ? buildTriangleFixedPanelSvg(
        frame.x,
        frame.y,
        frame.width,
        frame.height,
        trianglePeakRatio,
        frameProfileThickness,
        profileColor,
        Boolean(panelNodes.get(layout.panelBounds[0]?.nodeId ?? '')?.insectScreen),
      )
    : isArch
    ? buildArchPanelSetSvg({
        frame,
        archHeight,
        panelBounds: layout.panelBounds,
        panelNodes,
        panelMeasurements: new Map(),
        frameProfileThickness,
        splitProfileThickness,
        profileColor,
        withLabels: false,
      })
    : layout.panelBounds
        .map((panel) => {
      const drawablePanel = getDrawablePanelBoundsForPdf(panel, frame, frameProfileThickness, splitProfileThickness);
      const panelNode = panelNodes.get(panel.nodeId);
      const isPvcPanel = panelNode?.glass?.glassTypeId === 'pvc-panel';
      const hasSash = drawablePanel.openingType !== 'fixed';
      const panelInsets = getSafePdfPanelInsets(drawablePanel, hasSash);
      const glassInset = panelInsets.glassInset;
      const glassX = round(drawablePanel.x + glassInset);
      const glassY = round(drawablePanel.y + glassInset);
      const glassWidth = round(Math.max(0, drawablePanel.width - glassInset * 2));
      const glassHeight = round(Math.max(0, drawablePanel.height - glassInset * 2));
      const openingBounds = getOpeningSymbolBoundsForPdf(drawablePanel);

      return `
        ${buildProfiledPanelSvg(drawablePanel.x + 3, drawablePanel.y + 3, drawablePanel.width - 6, drawablePanel.height - 6, panelInsets.profileInset, profileColor)}
        <rect x="${round(glassX - 3)}" y="${round(glassY - 3)}" width="${round(glassWidth + 6)}" height="${round(glassHeight + 6)}" fill="none" stroke="${mixHexForPdf('#17211e', profileColor, 0.18)}" stroke-width="1.3" />
        <rect x="${glassX}" y="${glassY}" width="${glassWidth}" height="${glassHeight}" fill="${isPvcPanel ? '#f3f5f1' : 'url(#pdfGlassGradient)'}" stroke="#aebbb7" stroke-width="1.2" />
        ${isPvcPanel ? buildPvcPanelDetailSvg(glassX, glassY, glassWidth, glassHeight) : buildGlassUnitDetailSvg(glassX, glassY, glassWidth, glassHeight, profileColor)}
        ${panelNode?.insectScreen ? buildInsectScreenSymbol(drawablePanel, glassInset) : ''}
        ${isPvcPanel ? '' : buildOpeningSymbol(drawablePanel.openingType, openingBounds.x, openingBounds.y, openingBounds.width, openingBounds.height)}
      `;
        })
        .join('');

  const splits = isSingleTrianglePanel || isGable
    ? ''
    : isArch
      ? layout.splitBounds
          .map((split) => buildArchSplitProfileSvg(split, frame, archHeight, splitProfileThickness, profileColor))
          .join('')
    : layout.splitBounds
        .map((split) => buildSplitProfileSvg(split, splitProfileThickness, profileColor))
        .join('');
  const innerFramePath =
    isArch || isTriangle || isSloped
      ? isTriangle
        ? buildTriangleFramePath(
            frame.x + frameProfileThickness,
            frame.y + frameProfileThickness,
            frame.width - frameProfileThickness * 2,
            frame.height - frameProfileThickness * 2,
            trianglePeakRatio,
          )
        : isSloped
          ? buildSlopedTopFramePath(
              frame.x + frameProfileThickness,
              frame.y + frameProfileThickness,
              frame.width - frameProfileThickness * 2,
              frame.height - frameProfileThickness * 2,
              slopedHighSide,
              slopedShoulderRatio,
            )
        : buildArchFramePath(
            frame.x + frameProfileThickness,
            frame.y + frameProfileThickness,
            frame.width - frameProfileThickness * 2,
            frame.height - frameProfileThickness * 2,
            Math.max(20, archHeight - frameProfileThickness),
          )
      : null;
  const shapedInnerFramePath = isGable
    ? buildGableFramePath(
        frame.x + frameProfileThickness,
        frame.y + frameProfileThickness,
        frame.width - frameProfileThickness * 2,
        frame.height - frameProfileThickness * 2,
        trianglePeakRatio,
        gableShoulderRatio,
      )
    : innerFramePath;

  return `
    <svg class="design-svg" width="${canvasWidth}" height="${canvasHeight}" viewBox="0 0 ${canvasWidth} ${canvasHeight}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        ${shapedInnerFramePath ? `<clipPath id="pdfPreviewFrameClip"><path d="${shapedInnerFramePath}" /></clipPath>` : ''}
      </defs>
      <rect x="0" y="0" width="${canvasWidth}" height="${canvasHeight}" rx="10" fill="#eef3f0" />
      ${!isShapedFrame ? buildGenericMountingFrameSvg(frame.x, frame.y, frame.width, frame.height, frameProfileThickness, profileColor) : ''}
      ${
        isShapedFrame
          ? `<path d="${framePath}" fill="#f8fbf9" stroke="${profileColor}" stroke-width="9" />`
          : `<rect x="${round(frame.x)}" y="${round(frame.y)}" width="${round(frame.width)}" height="${round(frame.height)}" fill="#f8fbf9" stroke="${profileColor}" stroke-width="9" />`
      }
      ${shutterHeight > 0 ? buildRollerShutterSvg(frame.x, frame.y, frame.width, shutterHeight) : ''}
      <g ${shapedInnerFramePath ? 'clip-path="url(#pdfPreviewFrameClip)"' : ''}>
        ${panels}
        ${splits}
      </g>
      ${
        isSloped
          ? buildSlopedFrameProfileSvg(frame.x, frame.y, frame.width, frame.height, frameProfileThickness, profileColor, slopedHighSide, slopedShoulderRatio)
          : isGable
            ? buildGableFrameProfileSvg(frame.x, frame.y, frame.width, frame.height, frameProfileThickness, profileColor, trianglePeakRatio, gableShoulderRatio)
          : isArch
            ? buildArchFrameProfileSvg(frame.x, frame.y, frame.width, frame.height, frameProfileThickness, profileColor, archHeight)
          : buildFrameProfileSvg(frame.x, frame.y, frame.width, frame.height, frameProfileThickness, profileColor, isShapedFrame ? framePath : null, shapedInnerFramePath)
      }
      ${
        isShapedFrame
          ? `<path d="${framePath}" fill="none" stroke="#24302c" stroke-width="2" />`
          : `<rect x="${round(frame.x)}" y="${round(frame.y)}" width="${round(frame.width)}" height="${round(frame.height)}" fill="none" stroke="#24302c" stroke-width="2" />`
      }
    </svg>
  `;
}

function buildArchFramePath(x: number, y: number, width: number, height: number, archHeight: number): string {
  const safeArchHeight = Math.min(height * 0.46, width / 2, Math.max(20, archHeight));
  const bodyTop = y + safeArchHeight;
  const { radiusMm } = calculateArcLength(width, safeArchHeight);

  return [
    `M ${round(x)} ${round(y + height)}`,
    `L ${round(x)} ${round(bodyTop)}`,
    `A ${round(radiusMm)} ${round(radiusMm)} 0 0 1 ${round(x + width)} ${round(bodyTop)}`,
    `L ${round(x + width)} ${round(y + height)}`,
    'Z',
  ].join(' ');
}

function buildArchPanelSetSvg({
  frame,
  archHeight,
  panelBounds,
  panelNodes,
  panelMeasurements,
  frameProfileThickness,
  splitProfileThickness,
  profileColor,
  withLabels,
}: {
  frame: NodeBounds;
  archHeight: number;
  panelBounds: PanelBounds[];
  panelNodes: Map<string, ReturnType<typeof collectPanels>[number]>;
  panelMeasurements: Map<string, DesignMaterialSummary['panels'][number]>;
  frameProfileThickness: number;
  splitProfileThickness: number;
  profileColor: string;
  withLabels: boolean;
}): string {
  return panelBounds
    .map((panel, index) => {
      const drawablePanel = getDrawablePanelBoundsForPdf(panel, frame, frameProfileThickness, splitProfileThickness);

      if (!isPanelUnderArchCurveForPdf(drawablePanel, frame, archHeight)) {
        return buildRectPanelForPdf({
          panel,
          index,
          frame,
          panelNodes,
          panelMeasurements,
          frameProfileThickness,
          splitProfileThickness,
          profileColor,
          withLabels,
        });
      }

      return buildArchPanelForPdf({
        panel: drawablePanel,
        originalPanel: panel,
        index,
        frame,
        archHeight,
        panelNodes,
        panelMeasurements,
        profileColor,
        withLabels,
      });
    })
    .join('');
}

function buildArchPanelForPdf({
  panel,
  originalPanel,
  index,
  frame,
  archHeight,
  panelNodes,
  panelMeasurements,
  profileColor,
  withLabels,
}: {
  panel: PanelBounds;
  originalPanel: PanelBounds;
  index: number;
  frame: NodeBounds;
  archHeight: number;
  panelNodes: Map<string, ReturnType<typeof collectPanels>[number]>;
  panelMeasurements: Map<string, DesignMaterialSummary['panels'][number]>;
  profileColor: string;
  withLabels: boolean;
}): string {
  const panelNode = panelNodes.get(panel.nodeId);
  const isPvcPanel = panelNode?.glass?.glassTypeId === 'pvc-panel';
  const measurement = panelMeasurements.get(panel.nodeId);
  const hasSash = panel.openingType !== 'fixed';
  const panelInsets = getSafePdfPanelInsets(panel, hasSash);
  const profilePath = buildArchPanelPathForPdf(panel, frame, archHeight, 4);
  const beadPath = buildArchPanelPathForPdf(panel, frame, archHeight, panelInsets.profileInset);
  const glassPath = buildArchPanelPathForPdf(panel, frame, archHeight, panelInsets.glassInset);
  const glassPoints = buildArchPanelPointsForPdf(panel, frame, archHeight, panelInsets.glassInset);
  const glassBounds = getPdfPolygonBounds(glassPoints);
  const center = getPdfPolygonCenter(glassPoints);
  const base = mixHexForPdf(profileColor, '#ffffff', 0.84);
  const sash = mixHexForPdf(base, '#d9dedc', 0.35);
  const gasket = mixHexForPdf('#17211e', profileColor, 0.18);
  const openingBounds = glassBounds
    ? {
        x: glassBounds.x + Math.min(12, glassBounds.width * 0.08),
        y: glassBounds.y + Math.min(12, glassBounds.height * 0.08),
        width: Math.max(1, glassBounds.width - Math.min(12, glassBounds.width * 0.08) * 2),
        height: Math.max(1, glassBounds.height - Math.min(12, glassBounds.height * 0.08) * 2),
      }
    : getOpeningSymbolBoundsForPdf(panel);
  const glassLabel = measurement
    ? isPvcPanel
      ? `PVC ${measurement.glassWidth} * ${measurement.glassHeight}`
      : `${measurement.glassWidth} * ${measurement.glassHeight}`
    : '';

  return `
    <path d="${profilePath}" fill="${hasSash ? sash : mixHexForPdf(base, '#ffffff', 0.5)}" stroke="#4c5753" stroke-width="1.1" stroke-linejoin="round" />
    <path d="${beadPath}" fill="none" stroke="${gasket}" stroke-opacity="0.55" stroke-width="1.5" stroke-linejoin="round" />
    <path d="${glassPath}" fill="${isPvcPanel ? '#f3f5f1' : 'url(#pdfGlassGradient)'}" stroke="#aebbb7" stroke-width="1.2" stroke-linejoin="round" />
    ${isPvcPanel && glassBounds ? buildPvcPanelDetailSvg(glassBounds.x, glassBounds.y, glassBounds.width, glassBounds.height) : buildArchGlassHighlightsForPdf(glassPoints)}
    ${panelNode?.insectScreen ? `<path d="${glassPath}" fill="none" stroke="#166e61" stroke-width="1.6" stroke-dasharray="5 4" stroke-linejoin="round" />` : ''}
    ${isPvcPanel ? '' : buildOpeningSymbol(panel.openingType, openingBounds.x, openingBounds.y, openingBounds.width, openingBounds.height)}
    ${withLabels ? `<circle cx="${round(center.x)}" cy="${round(center.y)}" r="2.5" fill="#16211d" />
    <text x="${round(center.x)}" y="${round(center.y - 8)}" text-anchor="middle" font-size="10" font-weight="700" fill="#16211d">${escapeHtml(glassLabel)}</text>
    <text x="${round((glassBounds?.x ?? panel.x) + 8)}" y="${round((glassBounds?.y ?? panel.y) + 14)}" font-size="10" font-weight="700" fill="#16211d">P${index + 1}</text>
    ${buildHorizontalDimension(originalPanel.x, originalPanel.x + originalPanel.width, frame.y + frame.height + 42 + index * 4, `${Math.round(originalPanel.realWidth)}`)}` : ''}
  `;
}

function buildArchGlassHighlightsForPdf(points: PdfPoint[]): string {
  const bounds = getPdfPolygonBounds(points);
  if (!bounds) {
    return '';
  }

  return `
    <line x1="${round(bounds.x + bounds.width * 0.2)}" y1="${round(bounds.y + bounds.height * 0.35)}" x2="${round(bounds.x + bounds.width * 0.78)}" y2="${round(bounds.y + bounds.height * 0.12)}" stroke="#ffffff" stroke-opacity="0.55" stroke-width="1.2" />
    <line x1="${round(bounds.x + bounds.width * 0.34)}" y1="${round(bounds.y + bounds.height * 0.72)}" x2="${round(bounds.x + bounds.width * 0.9)}" y2="${round(bounds.y + bounds.height * 0.28)}" stroke="#ffffff" stroke-opacity="0.36" stroke-width="1" />
  `;
}

function buildArchPanelPathForPdf(
  panel: PanelBounds,
  frame: NodeBounds,
  archHeight: number,
  inset: number,
): string {
  return pdfPolygonToPath(buildArchPanelPointsForPdf(panel, frame, archHeight, inset));
}

function buildArchPanelPointsForPdf(
  panel: PanelBounds,
  frame: NodeBounds,
  archHeight: number,
  inset: number,
): PdfPoint[] {
  const left = panel.x + inset;
  const right = panel.x + panel.width - inset;
  const bottom = panel.y + panel.height - inset;
  const top = panel.y + inset;
  const width = Math.max(1, right - left);
  const topPoints = Array.from({ length: 9 }, (_, index) => {
    const pointX = left + (width * index) / 8;
    return {
      x: pointX,
      y: Math.max(top, getArchTopYAtXForPdf(pointX, frame.x, frame.y, frame.width, frame.height, archHeight) + inset),
    };
  }).filter((point) => point.y < bottom - 1);

  if (topPoints.length < 2) {
    return [
      { x: left, y: bottom },
      { x: left, y: top },
      { x: right, y: top },
      { x: right, y: bottom },
    ];
  }

  return [
    { x: left, y: bottom },
    ...topPoints,
    { x: right, y: bottom },
  ];
}

function isPanelUnderArchCurveForPdf(panel: PanelBounds, frame: NodeBounds, archHeight: number): boolean {
  return panel.y <= frame.y + getSafeArchHeightForPdf(frame.width, frame.height, archHeight) + 1;
}

function getArchTopYAtXForPdf(
  pointX: number,
  x: number,
  y: number,
  width: number,
  height: number,
  archHeight: number,
): number {
  const safeArchHeight = getSafeArchHeightForPdf(width, height, archHeight);
  return y + calculateCircularArchYAtX(pointX - x, width, safeArchHeight);
}

function getSafeArchHeightForPdf(width: number, height: number, archHeight: number): number {
  return Math.min(height * 0.46, width / 2, Math.max(20, archHeight));
}

function buildRollerShutterSvg(x: number, y: number, width: number, height: number): string {
  const lineCount = Math.max(3, Math.floor(height / 9));
  const lines = Array.from(
    { length: lineCount },
    (_, index) =>
      `<line x1="${round(x + 10)}" y1="${round(y + ((index + 1) * height) / (lineCount + 1))}" x2="${round(x + width - 10)}" y2="${round(y + ((index + 1) * height) / (lineCount + 1))}" stroke="#8A9693" stroke-width="1" />`,
  ).join('');

  return `<rect x="${round(x + 5)}" y="${round(y + 5)}" width="${round(width - 10)}" height="${round(height - 10)}" fill="#c9d0cf" stroke="#6f7b78" stroke-width="1.5" />${lines}`;
}

function buildInsectScreenSymbol(panel: PanelBounds, inset: number): string {
  const x = round(panel.x + inset + 2);
  const y = round(panel.y + inset + 2);
  const width = round(Math.max(0, panel.width - (inset + 2) * 2));
  const height = round(Math.max(0, panel.height - (inset + 2) * 2));
  const meshOne = round(x + width / 3);
  const meshTwo = round(x + (width * 2) / 3);

  return `
    <rect x="${x}" y="${y}" width="${width}" height="${height}" fill="none" stroke="#166e61" stroke-width="1.6" stroke-dasharray="5 4" />
    <line x1="${meshOne}" y1="${round(y + 3)}" x2="${meshOne}" y2="${round(y + height - 3)}" stroke="#166e61" stroke-width="1" opacity="0.35" />
    <line x1="${meshTwo}" y1="${round(y + 3)}" x2="${meshTwo}" y2="${round(y + height - 3)}" stroke="#166e61" stroke-width="1" opacity="0.35" />
  `;
}

function buildSlopedFixedPanelSvg(
  x: number,
  y: number,
  width: number,
  height: number,
  highSide: 'left' | 'right',
  shoulderRatio: number,
  frameThickness: number,
  profileColor: string,
  glassLabel: string,
  hasInsectScreen: boolean,
  isPvcPanel: boolean,
): string {
  const sashInset = Math.max(12, frameThickness + 10);
  const beadInset = sashInset + Math.max(8, frameThickness * 0.42);
  const gasketInset = beadInset + Math.max(5, frameThickness * 0.22);
  const glassInset = gasketInset + Math.max(8, frameThickness * 0.34);
  const sashPath = buildSlopedTopFramePath(
    x + sashInset,
    y + sashInset,
    Math.max(1, width - sashInset * 2),
    Math.max(1, height - sashInset * 2),
    highSide,
    shoulderRatio,
  );
  const beadPath = buildSlopedTopFramePath(
    x + beadInset,
    y + beadInset,
    Math.max(1, width - beadInset * 2),
    Math.max(1, height - beadInset * 2),
    highSide,
    shoulderRatio,
  );
  const gasketPath = buildSlopedTopFramePath(
    x + gasketInset,
    y + gasketInset,
    Math.max(1, width - gasketInset * 2),
    Math.max(1, height - gasketInset * 2),
    highSide,
    shoulderRatio,
  );
  const glassPoints = getSlopedTopPointsForPdf(
    x + glassInset,
    y + glassInset,
    Math.max(1, width - glassInset * 2),
    Math.max(1, height - glassInset * 2),
    highSide,
    shoulderRatio,
  );
  const glassPath = pdfPolygonToPath(glassPoints);
  const center = getPdfPolygonCenter(glassPoints);
  const base = mixHexForPdf(profileColor, '#ffffff', 0.24);
  const sash = mixHexForPdf(base, '#d9dedc', 0.38);
  const bead = mixHexForPdf(base, '#ffffff', 0.72);
  const gasket = mixHexForPdf('#17211e', profileColor, 0.18);
  const fill = isPvcPanel ? '#f3f5f1' : 'url(#pdfGlassGradient)';
  const mesh = hasInsectScreen
    ? `<path d="${glassPath}" fill="none" stroke="#166e61" stroke-width="1.6" stroke-dasharray="5 4" stroke-linejoin="round" />`
    : '';

  return `
    <path d="${sashPath}" fill="none" stroke="${sash}" stroke-width="${round(Math.max(5, frameThickness * 0.38))}" stroke-linejoin="round" />
    <path d="${beadPath}" fill="none" stroke="${bead}" stroke-width="2" stroke-linejoin="round" />
    <path d="${gasketPath}" fill="none" stroke="${gasket}" stroke-width="1.8" stroke-linejoin="round" />
    <path d="${glassPath}" fill="${fill}" stroke="#aebbb7" stroke-width="1.2" stroke-linejoin="round" />
    ${isPvcPanel ? `<path d="${glassPath}" fill="none" stroke="#d8ddd9" stroke-width="5" stroke-linejoin="round" opacity="0.55" />` : buildSlopedGlassHighlights(glassPoints)}
    ${mesh}
    ${glassLabel ? `<text x="${round(center.x)}" y="${round(center.y - 8)}" text-anchor="middle" font-size="10" font-weight="700" fill="#16211d">${escapeHtml(glassLabel)}</text>` : ''}
    <text x="${round(center.x)}" y="${round(center.y + 10)}" text-anchor="middle" font-size="10" font-weight="700" fill="#16211d">P1</text>
  `;
}

function buildSlopedGlassHighlights(points: PdfPoint[]): string {
  const [bottomLeft, topLeft, topRight, bottomRight] = points;
  if (!bottomLeft || !topLeft || !topRight || !bottomRight) {
    return '';
  }

  return `
    <line x1="${round(topLeft.x + (topRight.x - topLeft.x) * 0.18)}" y1="${round(topLeft.y + (bottomLeft.y - topLeft.y) * 0.18)}" x2="${round(topLeft.x + (topRight.x - topLeft.x) * 0.72)}" y2="${round(topLeft.y + (bottomRight.y - topRight.y) * 0.72)}" stroke="#ffffff" stroke-opacity="0.55" stroke-width="1.2" />
    <line x1="${round(topLeft.x + (topRight.x - topLeft.x) * 0.32)}" y1="${round(topLeft.y + (bottomLeft.y - topLeft.y) * 0.72)}" x2="${round(topLeft.x + (topRight.x - topLeft.x) * 0.88)}" y2="${round(topRight.y + (bottomRight.y - topRight.y) * 0.28)}" stroke="#ffffff" stroke-opacity="0.36" stroke-width="1" />
  `;
}

function buildGablePanelSetSvg({
  frame,
  panelBounds,
  splitBounds,
  panelNodes,
  panelMeasurements,
  frameProfileThickness,
  splitProfileThickness,
  profileColor,
  peakRatio,
  shoulderRatio,
  withLabels,
}: {
  frame: NodeBounds;
  panelBounds: PanelBounds[];
  splitBounds: SplitBounds[];
  panelNodes: Map<string, ReturnType<typeof collectPanels>[number]>;
  panelMeasurements: Map<string, DesignMaterialSummary['panels'][number]>;
  frameProfileThickness: number;
  splitProfileThickness: number;
  profileColor: string;
  peakRatio: number;
  shoulderRatio: number;
  withLabels: boolean;
}): string {
  const topPanel = panelBounds[0] ?? null;
  const bottomPanels = panelBounds.slice(1);
  const shoulderY = frame.y + frame.height * Math.min(0.62, Math.max(0.15, shoulderRatio));
  const topPanelSvg = topPanel
    ? buildGableTopFixedPanelSvg(
        frame.x,
        frame.y,
        frame.width,
        Math.max(1, shoulderY - frame.y),
        peakRatio,
        frameProfileThickness,
        profileColor,
        panelNodes.get(topPanel.nodeId)?.glass?.glassTypeId === 'pvc-panel',
        Boolean(panelNodes.get(topPanel.nodeId)?.insectScreen),
        withLabels ? 'P1' : '',
      )
    : '';
  const bottomPanelSvg = bottomPanels
    .map((panel, index) =>
      buildRectPanelForPdf({
        panel,
        index: index + 1,
        frame,
        panelNodes,
        panelMeasurements,
        frameProfileThickness,
        splitProfileThickness,
        profileColor,
        withLabels,
      }),
    )
    .join('');
  const lowerSplits = splitBounds
    .filter((split) => split.direction !== 'horizontal' || split.dividerY1 >= shoulderY - splitProfileThickness)
    .map((split) => buildSplitProfileSvg(split, splitProfileThickness, profileColor))
    .join('');

  return `${topPanelSvg}${bottomPanelSvg}${lowerSplits}`;
}

function buildRectPanelForPdf({
  panel,
  index,
  frame,
  panelNodes,
  panelMeasurements,
  frameProfileThickness,
  splitProfileThickness,
  profileColor,
  withLabels,
}: {
  panel: PanelBounds;
  index: number;
  frame: NodeBounds;
  panelNodes: Map<string, ReturnType<typeof collectPanels>[number]>;
  panelMeasurements: Map<string, DesignMaterialSummary['panels'][number]>;
  frameProfileThickness: number;
  splitProfileThickness: number;
  profileColor: string;
  withLabels: boolean;
}): string {
  const drawablePanel = getDrawablePanelBoundsForPdf(panel, frame, frameProfileThickness, splitProfileThickness);
  const panelNode = panelNodes.get(panel.nodeId);
  const isPvcPanel = panelNode?.glass?.glassTypeId === 'pvc-panel';
  const measurement = panelMeasurements.get(panel.nodeId);
  const hasSash = drawablePanel.openingType !== 'fixed';
  const panelInsets = getSafePdfPanelInsets(drawablePanel, hasSash);
  const effectiveInset = panelInsets.glassInset;
  const x = round(drawablePanel.x + effectiveInset);
  const y = round(drawablePanel.y + effectiveInset);
  const width = round(Math.max(8, drawablePanel.width - effectiveInset * 2));
  const height = round(Math.max(8, drawablePanel.height - effectiveInset * 2));
  const openingBounds = getOpeningSymbolBoundsForPdf(drawablePanel);
  const opening = isPvcPanel
    ? ''
    : buildOpeningSymbol(
        drawablePanel.openingType,
        openingBounds.x,
        openingBounds.y,
        openingBounds.width,
        openingBounds.height,
      );
  const insectScreen = panelNode?.insectScreen ? buildInsectScreenSymbol(drawablePanel, effectiveInset) : '';
  const glassLabel = measurement
    ? isPvcPanel
      ? `PVC ${measurement.glassWidth} * ${measurement.glassHeight}`
      : `${measurement.glassWidth} * ${measurement.glassHeight}`
    : '';

  return `
    ${buildProfiledPanelSvg(drawablePanel.x + 4, drawablePanel.y + 4, drawablePanel.width - 8, drawablePanel.height - 8, panelInsets.profileInset, profileColor)}
    <rect x="${round(x - 3)}" y="${round(y - 3)}" width="${round(width + 6)}" height="${round(height + 6)}" fill="none" stroke="${mixHexForPdf('#17211e', profileColor, 0.18)}" stroke-width="1.4" />
    <rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${isPvcPanel ? '#f3f5f1' : 'url(#pdfGlassGradient)'}" stroke="#aebbb7" stroke-width="1.2" />
    ${isPvcPanel ? buildPvcPanelDetailSvg(x, y, width, height) : buildGlassUnitDetailSvg(x, y, width, height, profileColor)}
    ${insectScreen}
    ${opening}
    ${withLabels ? `<circle cx="${round(x + width / 2)}" cy="${round(y + height / 2)}" r="2.5" fill="#16211d" />
    <text x="${round(x + width / 2)}" y="${round(y + height / 2 - 8)}" text-anchor="middle" font-size="10" font-weight="700" fill="#16211d">${escapeHtml(glassLabel)}</text>
    <text x="${round(x + 8)}" y="${round(y + 14)}" font-size="10" font-weight="700" fill="#16211d">P${index + 1}</text>
    ${buildHorizontalDimension(panel.x, panel.x + panel.width, frame.y + frame.height + 42 + index * 4, `${Math.round(panel.realWidth)} mm`)}` : ''}
  `;
}

function buildGableTopFixedPanelSvg(
  x: number,
  y: number,
  width: number,
  height: number,
  peakRatio: number,
  frameThickness: number,
  profileColor: string,
  isPvcPanel: boolean,
  hasInsectScreen: boolean,
  label: string,
): string {
  const base = mixHexForPdf(profileColor, '#ffffff', 0.24);
  const light = mixHexForPdf(base, '#ffffff', 0.72);
  const mid = mixHexForPdf(base, '#d9dedc', 0.38);
  const gasket = mixHexForPdf('#17211e', profileColor, 0.18);
  const firstInset = Math.max(8, frameThickness + 4);
  const beadInset = firstInset + Math.max(8, frameThickness * 0.42);
  const gasketInset = beadInset + Math.max(4, frameThickness * 0.22);
  const glassInset = gasketInset + Math.max(7, frameThickness * 0.34);
  const outerPoints = [
    { x, y: y + height },
    { x: x + width * Math.min(0.8, Math.max(0.2, peakRatio)), y },
    { x: x + width, y: y + height },
  ];
  const glassPoints = getInsetPolygonPointsForPdf(outerPoints, glassInset);
  const glassPath = pdfPolygonToPath(glassPoints);
  const center = getPdfPolygonCenter(glassPoints);

  return `
    <path d="${pdfPolygonToPath(getInsetPolygonPointsForPdf(outerPoints, firstInset))}" fill="none" stroke="${mid}" stroke-width="${round(Math.max(4, frameThickness * 0.35))}" stroke-linejoin="round" />
    <path d="${pdfPolygonToPath(getInsetPolygonPointsForPdf(outerPoints, beadInset))}" fill="none" stroke="${light}" stroke-width="2" stroke-linejoin="round" />
    <path d="${pdfPolygonToPath(getInsetPolygonPointsForPdf(outerPoints, gasketInset))}" fill="none" stroke="${gasket}" stroke-width="1.8" stroke-linejoin="round" />
    <path d="${glassPath}" fill="${isPvcPanel ? '#f3f5f1' : 'url(#pdfGlassGradient)'}" stroke="#aebbb7" stroke-width="1.2" stroke-linejoin="round" />
    <path d="${pdfPolygonToPath(getInsetPolygonPointsForPdf(outerPoints, glassInset + 7))}" fill="none" stroke="${mixHexForPdf(gasket, '#ffffff', 0.2)}" stroke-opacity="0.36" stroke-width="0.9" stroke-linejoin="round" />
    ${isPvcPanel ? `<path d="${glassPath}" fill="none" stroke="#d8ddd9" stroke-width="5" stroke-linejoin="round" opacity="0.55" />` : buildTriangleGlassHighlightsForPdf(glassPoints)}
    ${hasInsectScreen ? `<path d="${glassPath}" fill="none" stroke="#166e61" stroke-width="1.6" stroke-dasharray="5 4" stroke-linejoin="round" />` : ''}
    ${label ? `<text x="${round(center.x)}" y="${round(center.y)}" text-anchor="middle" font-size="10" font-weight="700" fill="#16211d">${escapeHtml(label)}</text>` : ''}
  `;
}

function buildTriangleGlassHighlightsForPdf(points: PdfPoint[]): string {
  const bounds = getPdfPolygonBounds(points);
  if (!bounds) {
    return '';
  }

  return `
    <line x1="${round(bounds.x + bounds.width * 0.2)}" y1="${round(bounds.y + bounds.height * 0.66)}" x2="${round(bounds.x + bounds.width * 0.68)}" y2="${round(bounds.y + bounds.height * 0.18)}" stroke="#ffffff" stroke-opacity="0.55" stroke-width="1.2" />
    <line x1="${round(bounds.x + bounds.width * 0.32)}" y1="${round(bounds.y + bounds.height * 0.86)}" x2="${round(bounds.x + bounds.width * 0.86)}" y2="${round(bounds.y + bounds.height * 0.34)}" stroke="#ffffff" stroke-opacity="0.36" stroke-width="1" />
  `;
}

function buildTriangleFixedPanelSvg(
  x: number,
  y: number,
  width: number,
  height: number,
  peakRatio: number,
  frameThickness: number,
  profileColor: string,
  hasInsectScreen: boolean,
): string {
  const base = mixHexForPdf(profileColor, '#ffffff', 0.24);
  const light = mixHexForPdf(base, '#ffffff', 0.72);
  const mid = mixHexForPdf(base, '#d9dedc', 0.38);
  const gasket = mixHexForPdf('#17211e', profileColor, 0.18);
  const firstInset = Math.max(8, frameThickness + 4);
  const beadInset = firstInset + Math.max(8, frameThickness * 0.42);
  const gasketInset = beadInset + Math.max(4, frameThickness * 0.22);
  const glassInset = gasketInset + Math.max(7, frameThickness * 0.34);
  const glassX = x + glassInset;
  const glassY = y + glassInset;
  const glassWidth = Math.max(1, width - glassInset * 2);
  const glassHeight = Math.max(1, height - glassInset * 2);

  return `
    <path d="${buildTriangleFramePath(x, y, width, height, peakRatio, firstInset)}" fill="none" stroke="${mid}" stroke-width="${round(Math.max(4, frameThickness * 0.35))}" stroke-linejoin="round" />
    <path d="${buildTriangleFramePath(x, y, width, height, peakRatio, beadInset)}" fill="none" stroke="${light}" stroke-width="2" stroke-linejoin="round" />
    <path d="${buildTriangleFramePath(x, y, width, height, peakRatio, gasketInset)}" fill="none" stroke="${gasket}" stroke-width="1.8" stroke-linejoin="round" />
    <path d="${buildTriangleFramePath(x, y, width, height, peakRatio, glassInset)}" fill="url(#pdfGlassGradient)" stroke="#aebbb7" stroke-width="1.2" stroke-linejoin="round" />
    <path d="${buildTriangleFramePath(x, y, width, height, peakRatio, glassInset + 7)}" fill="none" stroke="${mixHexForPdf(gasket, '#ffffff', 0.2)}" stroke-opacity="0.36" stroke-width="0.9" stroke-linejoin="round" />
    ${hasInsectScreen ? buildTriangleInsectScreenSvg(x, y, width, height, peakRatio, glassInset + 12) : ''}
    <line x1="${round(glassX + glassWidth * 0.18)}" y1="${round(glassY + glassHeight * 0.52)}" x2="${round(glassX + glassWidth * 0.68)}" y2="${round(glassY + glassHeight * 0.12)}" stroke="#ffffff" stroke-opacity="0.55" stroke-width="1.2" />
    <line x1="${round(glassX + glassWidth * 0.28)}" y1="${round(glassY + glassHeight * 0.78)}" x2="${round(glassX + glassWidth * 0.86)}" y2="${round(glassY + glassHeight * 0.28)}" stroke="#ffffff" stroke-opacity="0.36" stroke-width="1" />
  `;
}

function buildTriangleInsectScreenSvg(
  x: number,
  y: number,
  width: number,
  height: number,
  peakRatio: number,
  inset: number,
): string {
  const left = x + inset;
  const top = y + inset;
  const innerWidth = Math.max(1, width - inset * 2);
  const innerHeight = Math.max(1, height - inset * 2);
  const peakX = left + innerWidth * Math.min(0.8, Math.max(0.2, peakRatio));
  const bottom = top + innerHeight;
  const meshA = left + innerWidth * 0.34;
  const meshB = left + innerWidth * 0.66;

  return `
    <path d="${buildTriangleFramePath(x, y, width, height, peakRatio, inset)}" fill="none" stroke="#166e61" stroke-width="1.6" stroke-dasharray="5 4" stroke-linejoin="round" />
    <line x1="${round(meshA)}" y1="${round(bottom - 4)}" x2="${round(peakX)}" y2="${round(top + 4)}" stroke="#166e61" stroke-opacity="0.28" stroke-width="1" />
    <line x1="${round(meshB)}" y1="${round(bottom - 4)}" x2="${round(peakX)}" y2="${round(top + 4)}" stroke="#166e61" stroke-opacity="0.28" stroke-width="1" />
    <line x1="${round(left + 4)}" y1="${round(bottom - innerHeight * 0.32)}" x2="${round(left + innerWidth - 4)}" y2="${round(bottom - innerHeight * 0.32)}" stroke="#166e61" stroke-opacity="0.22" stroke-width="1" />
    <line x1="${round(left + 4)}" y1="${round(bottom - innerHeight * 0.58)}" x2="${round(left + innerWidth - 4)}" y2="${round(bottom - innerHeight * 0.58)}" stroke="#166e61" stroke-opacity="0.18" stroke-width="1" />
  `;
}

function buildTriangleFramePath(
  x: number,
  y: number,
  width: number,
  height: number,
  peakRatio = 0.5,
  inset = 0,
): string {
  const points = inset > 0
    ? getInsetTrianglePointsForPdf(x, y, width, height, peakRatio, inset)
    : [
        { x, y: y + height },
        { x: x + width * Math.min(0.8, Math.max(0.2, peakRatio)), y },
        { x: x + width, y: y + height },
      ];

  return points
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${round(point.x)} ${round(point.y)}`)
    .concat('Z')
    .join(' ');
}

function buildGableFramePath(
  x: number,
  y: number,
  width: number,
  height: number,
  peakRatio = 0.5,
  shoulderRatio = 0.34,
): string {
  return pdfPolygonToPath(getGableTopPointsForPdf(x, y, width, height, peakRatio, shoulderRatio));
}

function getGableTopPointsForPdf(
  x: number,
  y: number,
  width: number,
  height: number,
  peakRatio = 0.5,
  shoulderRatio = 0.34,
): PdfPoint[] {
  const peakX = x + width * Math.min(0.8, Math.max(0.2, peakRatio));
  const shoulderY = y + height * Math.min(0.6, Math.max(0.15, shoulderRatio));

  return [
    { x, y: y + height },
    { x, y: shoulderY },
    { x: peakX, y },
    { x: x + width, y: shoulderY },
    { x: x + width, y: y + height },
  ];
}

function buildSlopedTopFramePath(
  x: number,
  y: number,
  width: number,
  height: number,
  highSide: 'left' | 'right',
  shoulderRatio = 0.24,
): string {
  return pdfPolygonToPath(getSlopedTopPointsForPdf(x, y, width, height, highSide, shoulderRatio));
}

function getSlopedTopPointsForPdf(
  x: number,
  y: number,
  width: number,
  height: number,
  highSide: 'left' | 'right',
  shoulderRatio = 0.24,
): PdfPoint[] {
  const drop = height * Math.min(0.75, Math.max(0.02, shoulderRatio));
  const leftTopY = highSide === 'left' ? y : y + drop;
  const rightTopY = highSide === 'right' ? y : y + drop;

  return [
    { x, y: y + height },
    { x, y: leftTopY },
    { x: x + width, y: rightTopY },
    { x: x + width, y: y + height },
  ];
}

function pdfPolygonToPath(points: PdfPoint[]): string {
  return points
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${round(point.x)} ${round(point.y)}`)
    .concat('Z')
    .join(' ');
}

function getPdfPolygonCenter(points: PdfPoint[]): PdfPoint {
  return {
    x: points.reduce((sum, point) => sum + point.x, 0) / Math.max(1, points.length),
    y: points.reduce((sum, point) => sum + point.y, 0) / Math.max(1, points.length),
  };
}

function getPdfPolygonBounds(points: PdfPoint[]): { x: number; y: number; width: number; height: number } | null {
  if (points.length === 0) {
    return null;
  }

  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);

  return {
    x: left,
    y: top,
    width: Math.max(...xs) - left,
    height: Math.max(...ys) - top,
  };
}

function buildSlopedTopDimensions(
  frame: NodeBounds,
  designWidth: number,
  designHeight: number,
  highSide: 'left' | 'right',
  shoulderRatio: number,
): string {
  const dropMm = designHeight * Math.min(0.75, Math.max(0.02, shoulderRatio));
  const lowSideHeightMm = Math.round(designHeight - dropMm);
  const topLengthMm = Math.round(Math.sqrt(designWidth * designWidth + dropMm * dropMm));
  const points = getSlopedTopPointsForPdf(frame.x, frame.y, frame.width, frame.height, highSide, shoulderRatio);
  const highTop = highSide === 'left' ? points[1]! : points[2]!;
  const lowTop = highSide === 'left' ? points[2]! : points[1]!;
  const topCenter = {
    x: (points[1]!.x + points[2]!.x) / 2,
    y: (points[1]!.y + points[2]!.y) / 2,
  };
  const lowDimensionX = highSide === 'left' ? frame.x + frame.width + 34 : frame.x - 34;
  const lowTextX = highSide === 'left' ? lowDimensionX + 10 : lowDimensionX - 10;
  const lowTextAnchor = highSide === 'left' ? 'start' : 'end';
  const angle = Math.atan2(points[2]!.y - points[1]!.y, points[2]!.x - points[1]!.x) * (180 / Math.PI);

  return `
    <line x1="${round(points[1]!.x)}" y1="${round(points[1]!.y - 14)}" x2="${round(points[2]!.x)}" y2="${round(points[2]!.y - 14)}" stroke="#16211d" stroke-width="1" stroke-dasharray="4 3" />
    <text x="${round(topCenter.x)}" y="${round(topCenter.y - 20)}" transform="rotate(${round(angle)} ${round(topCenter.x)} ${round(topCenter.y - 20)})" text-anchor="middle" font-size="11" font-weight="700" fill="#16211d">Ust egimli profil ${topLengthMm} mm</text>
    <line x1="${round(lowTop.x)}" y1="${round(lowTop.y)}" x2="${round(lowTop.x)}" y2="${round(frame.y + frame.height)}" stroke="#16211d" stroke-width="1" stroke-dasharray="4 3" />
    <line x1="${round(lowDimensionX)}" y1="${round(lowTop.y)}" x2="${round(lowDimensionX)}" y2="${round(frame.y + frame.height)}" stroke="#16211d" stroke-width="1" />
    <text x="${round(lowTextX)}" y="${round(lowTop.y + (frame.y + frame.height - lowTop.y) / 2)}" text-anchor="${lowTextAnchor}" font-size="11" font-weight="700" fill="#16211d">${lowSideHeightMm} mm alcak yan</text>
    <circle cx="${round(highTop.x)}" cy="${round(highTop.y)}" r="2.8" fill="#16211d" />
    <circle cx="${round(lowTop.x)}" cy="${round(lowTop.y)}" r="2.8" fill="#16211d" />
    <text x="${round(topCenter.x)}" y="${round(frame.y + frame.height + 58)}" text-anchor="middle" font-size="10.5" fill="#42504b">Sag-sol kasa boylari esit degil; ust profil egimli kesilir.</text>
  `;
}

type PdfPoint = {
  x: number;
  y: number;
};

type PdfOffsetLine = {
  a: number;
  b: number;
  c: number;
};

function getInsetTrianglePointsForPdf(
  x: number,
  y: number,
  width: number,
  height: number,
  peakRatio: number,
  inset: number,
): PdfPoint[] {
  return getInsetPolygonPointsForPdf([
    { x, y: y + height },
    { x: x + width * Math.min(0.8, Math.max(0.2, peakRatio)), y },
    { x: x + width, y: y + height },
  ], inset);
}

function getInsetPolygonPointsForPdf(outer: PdfPoint[], inset: number): PdfPoint[] {
  const centroid = {
    x: outer.reduce((sum, point) => sum + point.x, 0) / outer.length,
    y: outer.reduce((sum, point) => sum + point.y, 0) / outer.length,
  };
  const lines = outer.map((point, index) =>
    offsetPdfLineTowardPoint(point, outer[(index + 1) % outer.length]!, centroid, inset),
  );

  return lines.map((line, index) => intersectPdfLines(line, lines[(index + lines.length - 1) % lines.length]!));
}

function offsetPdfLineTowardPoint(
  start: PdfPoint,
  end: PdfPoint,
  target: PdfPoint,
  distance: number,
): PdfOffsetLine {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.max(1, Math.sqrt(dx * dx + dy * dy));
  const a = dy / length;
  const b = -dx / length;
  const c = -(a * start.x + b * start.y);
  const targetSide = a * target.x + b * target.y + c;

  return { a, b, c: c + Math.sign(targetSide || 1) * distance };
}

function intersectPdfLines(first: PdfOffsetLine, second: PdfOffsetLine): PdfPoint {
  const determinant = first.a * second.b - second.a * first.b;

  if (Math.abs(determinant) < 0.001) {
    return { x: 0, y: 0 };
  }

  return {
    x: (first.b * second.c - second.b * first.c) / determinant,
    y: (first.c * second.a - second.c * first.a) / determinant,
  };
}

function getReferenceWindowPanelsForPdf(design: DesignProject): { leftPanelId: string; rightPanelId: string } | null {
  const rootChild = design.rootNode.type === 'frame' ? design.rootNode.child : design.rootNode;

  if (design.width !== 1400 || design.height !== 1400 || rootChild.type !== 'split') {
    return null;
  }

  if (rootChild.direction !== 'vertical' || Math.abs(rootChild.ratio - 0.5) > 0.02) {
    return null;
  }

  if (rootChild.first.type !== 'panel' || rootChild.second.type !== 'panel') {
    return null;
  }

  if (rootChild.first.openingType !== 'fixed' || rootChild.second.openingType === 'fixed') {
    return null;
  }

  return {
    leftPanelId: rootChild.first.id,
    rightPanelId: rootChild.second.id,
  };
}

function referenceWindowDetailsSection(design: DesignProject): string {
  if (!getReferenceWindowPanelsForPdf(design)) {
    return '';
  }

  return section('Referans Kasa Detayi', [
    [
      'Montaj sirasi',
      'Once duvara gomulu ana kasa, sonra orta T kayit, sabit cam ve acilir kanat yerlesir.',
    ],
    ['Ana kasa', `${defaultFrameProfile.faceWidthMm} mm; duvar acikliginin icinde dis cerceve`],
    ['Orta T kayit', `${defaultMullionProfile.faceWidthMm} mm; modul alanindan gercek genisligi dusulur`],
    ['Sol bolum', 'Sabit cam; kanat profili yok, cam citasi ve conta ile tutulur'],
    ['Sag bolum', `${defaultSashProfile.faceWidthMm} mm kanat profili; hafif onde gosterilen acilir kanat`],
    ['Cam yapisi', 'Isicam 4+16+4 referans gosterimi; kesin cam formulu profil sisteminden dogrulanmalidir'],
  ]);
}

function buildReferenceWindowSvg(width: number, height: number, design: DesignProject, includeDimensions: boolean): string {
  const geometry = createReferenceWindowGeometry(width, height);
  const profileColor = getDesignProfileColor(design.profileSystem).hexValue;
  const wallOpening = toPx(geometry.wallOpening, geometry);
  const frameOuter = toPx(geometry.frameOuter, geometry);
  const frameInner = toPx(geometry.frameInner, geometry);
  const mullion = toPx(geometry.mullion, geometry);
  const leftModule = toPx(geometry.leftModule, geometry);
  const rightModule = toPx(geometry.rightModule, geometry);
  const leftGlass = toPx(geometry.leftGlass, geometry);
  const rightSashOuter = toPx(geometry.rightSashOuter, geometry);
  const rightSashInner = toPx(geometry.rightSashInner, geometry);
  const rightGlass = toPx(geometry.rightGlass, geometry);

  return `
    <svg class="design-svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="referencePdfGlassGradient" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#a7ddf2" stop-opacity="0.9" />
          <stop offset="0.48" stop-color="#f6fcfe" stop-opacity="0.98" />
          <stop offset="1" stop-color="#c2eaf8" stop-opacity="0.94" />
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="${width}" height="${height}" rx="10" fill="#eef2ef" />
      ${buildReferenceMountingFrameSvg(wallOpening, frameOuter, geometry.scale)}
      ${buildReferenceFrameSvg(frameOuter, frameInner, profileColor)}
      ${buildReferenceMullionSvg(mullion, profileColor)}
      ${buildReferenceFixedGlassSvg(leftGlass)}
      ${buildReferenceSashSvg(rightSashOuter, rightSashInner, rightGlass, profileColor)}
      ${buildReferenceOpeningSvg(rightSashOuter)}
      ${
        includeDimensions
          ? `
            ${buildHorizontalDimension(frameOuter.x, frameOuter.x + frameOuter.width, frameOuter.y + frameOuter.height + 22, '1400')}
            ${buildVerticalDimension(frameOuter.x - 24, frameOuter.y, frameOuter.y + frameOuter.height, '1400')}
            ${buildHorizontalDimension(mullion.x, mullion.x + mullion.width, frameOuter.y + frameOuter.height + 44, `${defaultMullionProfile.faceWidthMm}`)}
            ${buildHorizontalDimension(leftModule.x, leftModule.x + leftModule.width, frameOuter.y + frameOuter.height + 66, `${Math.round(geometry.leftModule.width)}`)}
            ${buildHorizontalDimension(rightModule.x, rightModule.x + rightModule.width, frameOuter.y + frameOuter.height + 66, `${Math.round(geometry.rightModule.width)}`)}
          `
          : ''
      }
      <text x="${round(frameOuter.x - 16)}" y="${round(frameOuter.y - 9)}" font-size="9" font-weight="700" fill="#16211d">Duvara gomulu montaj kasasi</text>
      <text x="${round(frameOuter.x + 8)}" y="${round(frameOuter.y + 16)}" font-size="10" font-weight="700" fill="#16211d">Ana kasa ${defaultFrameProfile.faceWidthMm} mm</text>
      <text x="${round(mullion.x - 8)}" y="${round(mullion.y + 18)}" text-anchor="end" font-size="9" fill="#16211d">Orta T kayit ${defaultMullionProfile.faceWidthMm} mm</text>
      <text x="${round(leftGlass.x + leftGlass.width / 2)}" y="${round(leftGlass.y + leftGlass.height / 2)}" text-anchor="middle" font-size="10" font-weight="700" fill="#21413a">Sabit cam</text>
      <text x="${round(rightSashOuter.x + 8)}" y="${round(rightSashOuter.y + 16)}" font-size="9" fill="#16211d">Acilir kanat ${defaultSashProfile.faceWidthMm} mm</text>
      <text x="${round(rightGlass.x + rightGlass.width / 2)}" y="${round(rightGlass.y + rightGlass.height / 2 + 16)}" text-anchor="middle" font-size="9" fill="#21413a">Isicam 4+16+4</text>
    </svg>
  `;
}

function buildReferenceMountingFrameSvg(wallOpening: RectMm, frameOuter: RectMm, scale: number): string {
  const reveal = 24 * scale;
  const tapeInset = 10 * scale;

  return `
    <rect x="${wallOpening.x}" y="${wallOpening.y}" width="${wallOpening.width}" height="${wallOpening.height}" fill="#d8ddd9" stroke="#a8b0ac" stroke-width="1" />
    <rect x="${frameOuter.x - reveal}" y="${frameOuter.y - reveal}" width="${frameOuter.width + reveal * 2}" height="${frameOuter.height + reveal * 2}" fill="#303735" stroke="#111816" stroke-width="1.2" />
    <rect x="${frameOuter.x - tapeInset}" y="${frameOuter.y - tapeInset}" width="${frameOuter.width + tapeInset * 2}" height="${frameOuter.height + tapeInset * 2}" fill="#151c1a" stroke="#5b6460" stroke-width="0.8" />
  `;
}

function buildGenericMountingFrameSvg(
  x: number,
  y: number,
  width: number,
  height: number,
  thickness: number,
  profileColor: string,
): string {
  const reveal = Math.max(8, Math.min(18, thickness * 0.75));
  const tapeInset = Math.max(3, Math.min(8, thickness * 0.32));
  const wallColor = mixHexForPdf(profileColor, '#17211e', 0.58);
  const seatColor = mixHexForPdf(profileColor, '#17211e', 0.74);

  return `
    <rect x="${round(x - reveal)}" y="${round(y - reveal)}" width="${round(width + reveal * 2)}" height="${round(height + reveal * 2)}" fill="${wallColor}" opacity="0.28" />
    <rect x="${round(x - tapeInset)}" y="${round(y - tapeInset)}" width="${round(width + tapeInset * 2)}" height="${round(height + tapeInset * 2)}" fill="${seatColor}" opacity="0.42" />
  `;
}

function buildReferenceFrameSvg(outer: RectMm, inner: RectMm, color: string): string {
  return `
    <polygon points="${outer.x},${outer.y} ${outer.x + outer.width},${outer.y} ${inner.x + inner.width},${inner.y} ${inner.x},${inner.y}" fill="#ffffff" stroke="#4d5753" stroke-width="1.1" />
    <polygon points="${outer.x + outer.width},${outer.y} ${outer.x + outer.width},${outer.y + outer.height} ${inner.x + inner.width},${inner.y + inner.height} ${inner.x + inner.width},${inner.y}" fill="#b8c1bd" stroke="#4d5753" stroke-width="1.1" />
    <polygon points="${outer.x},${outer.y + outer.height} ${outer.x + outer.width},${outer.y + outer.height} ${inner.x + inner.width},${inner.y + inner.height} ${inner.x},${inner.y + inner.height}" fill="#b8c1bd" stroke="#4d5753" stroke-width="1.1" />
    <polygon points="${outer.x},${outer.y} ${inner.x},${inner.y} ${inner.x},${inner.y + inner.height} ${outer.x},${outer.y + outer.height}" fill="${color}" stroke="#4d5753" stroke-width="1.1" />
    <rect x="${inner.x}" y="${inner.y}" width="${inner.width}" height="${inner.height}" fill="#f6faf7" stroke="#8d9894" stroke-width="1" />
  `;
}

function buildReferenceMullionSvg(rect: RectMm, color: string): string {
  return `
    <rect x="${rect.x}" y="${rect.y}" width="${rect.width}" height="${rect.height}" fill="${color}" stroke="#4d5753" stroke-width="1.1" />
    <rect x="${rect.x + rect.width * 0.18}" y="${rect.y + 6}" width="${rect.width * 0.64}" height="${rect.height - 12}" fill="#eef3f0" stroke="#8d9894" stroke-width="0.8" />
    `;
}

function buildReferenceFixedGlassSvg(glass: RectMm): string {
  return `
    <rect x="${glass.x - 5}" y="${glass.y - 5}" width="${glass.width + 10}" height="${glass.height + 10}" fill="none" stroke="#dfe6e2" stroke-width="5" />
    <rect x="${glass.x - 3}" y="${glass.y - 3}" width="${glass.width + 6}" height="${glass.height + 6}" fill="none" stroke="#1d2a26" stroke-opacity="0.6" stroke-width="1.2" />
    <rect x="${glass.x}" y="${glass.y}" width="${glass.width}" height="${glass.height}" fill="url(#referencePdfGlassGradient)" stroke="#89a7af" stroke-width="1.2" />
    <rect x="${glass.x + 5}" y="${glass.y + 5}" width="${glass.width - 10}" height="${glass.height - 10}" fill="none" stroke="#48635f" stroke-opacity="0.42" stroke-width="0.8" />
  `;
}

function buildReferenceSashSvg(outer: RectMm, inner: RectMm, glass: RectMm, color: string): string {
  const liftX = Math.max(2, Math.min(6, outer.width * 0.03));
  const liftY = Math.max(1.5, Math.min(4, outer.height * 0.018));
  const liftedOuter = offsetPdfRect(outer, liftX, liftY);
  const liftedInner = offsetPdfRect(inner, liftX, liftY);
  const liftedGlass = offsetPdfRect(glass, liftX, liftY);

  return `
    <rect x="${outer.x + liftX * 0.35}" y="${outer.y + liftY * 0.35}" width="${outer.width}" height="${outer.height}" fill="#101816" opacity="0.18" />
    <polygon points="${outer.x},${outer.y} ${liftedOuter.x},${liftedOuter.y} ${liftedOuter.x},${
      liftedOuter.y + liftedOuter.height
    } ${outer.x},${outer.y + outer.height}" fill="#d9e0dc" stroke="#4d5753" stroke-width="0.8" />
    <polygon points="${outer.x},${outer.y + outer.height} ${liftedOuter.x},${liftedOuter.y + liftedOuter.height} ${
      liftedOuter.x + liftedOuter.width
    },${liftedOuter.y + liftedOuter.height} ${outer.x + outer.width},${outer.y + outer.height}" fill="#aab4b0" stroke="#4d5753" stroke-width="0.8" />
    <polygon points="${liftedOuter.x},${liftedOuter.y} ${liftedOuter.x + liftedOuter.width},${liftedOuter.y} ${
      liftedInner.x + liftedInner.width
    },${liftedInner.y} ${liftedInner.x},${liftedInner.y}" fill="#ffffff" stroke="#4d5753" stroke-width="1" />
    <polygon points="${liftedOuter.x + liftedOuter.width},${liftedOuter.y} ${liftedOuter.x + liftedOuter.width},${
      liftedOuter.y + liftedOuter.height
    } ${liftedInner.x + liftedInner.width},${liftedInner.y + liftedInner.height} ${
      liftedInner.x + liftedInner.width
    },${liftedInner.y}" fill="#c8d0cc" stroke="#4d5753" stroke-width="1" />
    <polygon points="${liftedOuter.x},${liftedOuter.y + liftedOuter.height} ${liftedOuter.x + liftedOuter.width},${
      liftedOuter.y + liftedOuter.height
    } ${liftedInner.x + liftedInner.width},${liftedInner.y + liftedInner.height} ${liftedInner.x},${
      liftedInner.y + liftedInner.height
    }" fill="#b9c2be" stroke="#4d5753" stroke-width="1" />
    <polygon points="${liftedOuter.x},${liftedOuter.y} ${liftedInner.x},${liftedInner.y} ${liftedInner.x},${
      liftedInner.y + liftedInner.height
    } ${liftedOuter.x},${liftedOuter.y + liftedOuter.height}" fill="${color}" stroke="#4d5753" stroke-width="1" />
    <rect x="${liftedGlass.x - 5}" y="${liftedGlass.y - 5}" width="${liftedGlass.width + 10}" height="${liftedGlass.height + 10}" fill="none" stroke="#dfe6e2" stroke-width="5" />
    <rect x="${liftedGlass.x - 3}" y="${liftedGlass.y - 3}" width="${liftedGlass.width + 6}" height="${liftedGlass.height + 6}" fill="none" stroke="#1d2a26" stroke-opacity="0.6" stroke-width="1.2" />
    <rect x="${liftedGlass.x}" y="${liftedGlass.y}" width="${liftedGlass.width}" height="${liftedGlass.height}" fill="url(#referencePdfGlassGradient)" stroke="#89a7af" stroke-width="1.2" />
    <rect x="${liftedGlass.x + 5}" y="${liftedGlass.y + 5}" width="${liftedGlass.width - 10}" height="${liftedGlass.height - 10}" fill="none" stroke="#48635f" stroke-opacity="0.42" stroke-width="0.8" />
  `;
}

function buildReferenceOpeningSvg(sash: RectMm): string {
  const liftX = Math.max(2, Math.min(6, sash.width * 0.03));
  const liftY = Math.max(1.5, Math.min(4, sash.height * 0.018));
  const liftedSash = offsetPdfRect(sash, liftX, liftY);

  return `
    <path d="M ${liftedSash.x + liftedSash.width - 8} ${liftedSash.y + 8} L ${liftedSash.x + 10} ${
      liftedSash.y + liftedSash.height / 2
    } L ${liftedSash.x + liftedSash.width - 8} ${liftedSash.y + liftedSash.height - 8}" fill="none" stroke="#1747ff" stroke-width="1.8" />
    <rect x="${liftedSash.x + 8}" y="${liftedSash.y + liftedSash.height / 2 - 18}" width="5" height="36" rx="2.5" fill="#6f7b78" stroke="#e6efeb" stroke-width="0.8" />
  `;
}

function offsetPdfRect(rect: RectMm, x: number, y: number): RectMm {
  return {
    ...rect,
    x: rect.x + x,
    y: rect.y + y,
  };
}

function buildGlassUnitDetailSvg(
  x: number,
  y: number,
  width: number,
  height: number,
  profileColor: string,
): string {
  const edgeOffset = Math.max(3, Math.min(7, Math.min(width, height) * 0.045));
  const shineOffset = Math.max(8, Math.min(18, Math.min(width, height) * 0.16));
  const gasket = mixHexForPdf('#17211e', profileColor, 0.18);

  return `
    <rect x="${round(x + edgeOffset)}" y="${round(y + edgeOffset)}" width="${round(Math.max(0, width - edgeOffset * 2))}" height="${round(Math.max(0, height - edgeOffset * 2))}" fill="none" stroke="${gasket}" stroke-opacity="0.45" stroke-width="0.8" />
    <line x1="${round(x + shineOffset)}" y1="${round(y + 4)}" x2="${round(x + width - 4)}" y2="${round(y + height - shineOffset)}" stroke="#ffffff" stroke-opacity="0.55" stroke-width="1.2" />
  `;
}

function buildPvcPanelDetailSvg(x: number, y: number, width: number, height: number): string {
  return `
    <line x1="${round(x + width * 0.12)}" y1="${round(y + height * 0.33)}" x2="${round(x + width * 0.88)}" y2="${round(y + height * 0.33)}" stroke="#c8d0cc" stroke-width="1.2" />
    <line x1="${round(x + width * 0.12)}" y1="${round(y + height * 0.66)}" x2="${round(x + width * 0.88)}" y2="${round(y + height * 0.66)}" stroke="#c8d0cc" stroke-width="1.2" />
    <rect x="${round(x + 4)}" y="${round(y + 4)}" width="${round(Math.max(0, width - 8))}" height="${round(Math.max(0, height - 8))}" fill="none" stroke="#d4dbd7" stroke-width="0.9" />
  `;
}

function getSafePdfFrameThickness(
  frameWidthMm: number,
  scale: number,
  frame: NodeBounds,
  maxThickness: number,
): number {
  return Math.max(
    5,
    Math.min(
      maxThickness,
      frameWidthMm * scale * 0.82,
      frame.width * 0.11,
      frame.height * 0.11,
    ),
  );
}

function getSafePdfSplitThickness(
  mullionWidthMm: number,
  scale: number,
  frame: NodeBounds,
  maxThickness: number,
): number {
  return Math.max(
    4,
    Math.min(
      maxThickness,
      mullionWidthMm * scale * 0.86,
      frame.width * 0.085,
      frame.height * 0.085,
    ),
  );
}

function getSafePdfPanelInsets(
  panel: PanelBounds,
  hasSash: boolean,
): { profileInset: number; glassInset: number } {
  const shortestSide = Math.max(1, Math.min(panel.width, panel.height));
  const maxGlassInset = Math.max(4, Math.min(18, panel.width * 0.27, panel.height * 0.27));
  const wantedProfileInset = hasSash
    ? Math.max(5, Math.min(17, shortestSide * 0.09))
    : Math.max(4, Math.min(13, shortestSide * 0.07));
  const profileInset = Math.max(3, Math.min(wantedProfileInset, maxGlassInset * 0.62));
  const wantedBeadInset = Math.max(2, Math.min(8, shortestSide * 0.04));
  const beadInset = Math.max(1.5, Math.min(wantedBeadInset, maxGlassInset - profileInset));

  return {
    profileInset,
    glassInset: Math.min(maxGlassInset, profileInset + beadInset),
  };
}

function getDrawablePanelBoundsForPdf(
  panel: PanelBounds,
  frame: NodeBounds,
  frameThickness: number,
  splitThickness: number,
): PanelBounds {
  const tolerance = 0.8;
  const frameRight = frame.x + frame.width;
  const frameBottom = frame.y + frame.height;
  const panelRight = panel.x + panel.width;
  const panelBottom = panel.y + panel.height;
  const halfSplit = Math.max(4, splitThickness / 2);
  const leftTrim = Math.abs(panel.x - frame.x) <= tolerance ? frameThickness : halfSplit;
  const rightTrim = Math.abs(panelRight - frameRight) <= tolerance ? frameThickness : halfSplit;
  const topTrim = Math.abs(panel.y - frame.y) <= tolerance ? frameThickness : halfSplit;
  const bottomTrim = Math.abs(panelBottom - frameBottom) <= tolerance ? frameThickness : halfSplit;

  return {
    ...panel,
    x: panel.x + leftTrim,
    y: panel.y + topTrim,
    width: Math.max(1, panel.width - leftTrim - rightTrim),
    height: Math.max(1, panel.height - topTrim - bottomTrim),
  };
}

function getOpeningSymbolBoundsForPdf(panel: PanelBounds): PanelBounds {
  const inset = Math.max(8, Math.min(18, Math.min(panel.width, panel.height) * 0.08));

  return {
    ...panel,
    x: round(panel.x + inset),
    y: round(panel.y + inset),
    width: round(Math.max(1, panel.width - inset * 2)),
    height: round(Math.max(1, panel.height - inset * 2)),
  };
}

function buildProfiledPanelSvg(
  x: number,
  y: number,
  width: number,
  height: number,
  inset: number,
  profileColor: string,
): string {
  const left = round(x);
  const top = round(y);
  const right = round(x + width);
  const bottom = round(y + height);
  const innerLeft = round(x + inset);
  const innerTop = round(y + inset);
  const innerRight = round(x + width - inset);
  const innerBottom = round(y + height - inset);
  const base = mixHexForPdf(profileColor, '#ffffff', 0.84);
  const light = mixHexForPdf(base, '#ffffff', 0.5);
  const mid = mixHexForPdf(base, '#d9dedc', 0.35);
  const shadow = mixHexForPdf(base, '#7f8985', 0.18);

  return `
    <polygon points="${left},${top} ${right},${top} ${innerRight},${innerTop} ${innerLeft},${innerTop}" fill="${light}" stroke="#4c5753" stroke-width="1.1" />
    <polygon points="${right},${top} ${right},${bottom} ${innerRight},${innerBottom} ${innerRight},${innerTop}" fill="${shadow}" stroke="#4c5753" stroke-width="1.1" />
    <polygon points="${left},${bottom} ${right},${bottom} ${innerRight},${innerBottom} ${innerLeft},${innerBottom}" fill="${shadow}" stroke="#4c5753" stroke-width="1.1" />
    <polygon points="${left},${top} ${innerLeft},${innerTop} ${innerLeft},${innerBottom} ${left},${bottom}" fill="${mid}" stroke="#4c5753" stroke-width="1.1" />
    <rect x="${innerLeft}" y="${innerTop}" width="${round(Math.max(0, innerRight - innerLeft))}" height="${round(Math.max(0, innerBottom - innerTop))}" fill="none" stroke="#a0aaa6" stroke-width="1" />
    <rect x="${round(innerLeft + inset * 0.18)}" y="${round(innerTop + inset * 0.18)}" width="${round(Math.max(0, innerRight - innerLeft - inset * 0.36))}" height="${round(Math.max(0, innerBottom - innerTop - inset * 0.36))}" fill="none" stroke="${mixHexForPdf(profileColor, '#24302c', 0.22)}" stroke-opacity="0.7" stroke-width="0.8" />
    <line x1="${round(x + 4)}" y1="${round(y + 4)}" x2="${innerLeft}" y2="${innerTop}" stroke="#4c5753" stroke-width="0.8" />
    <line x1="${round(x + width - 4)}" y1="${round(y + 4)}" x2="${innerRight}" y2="${innerTop}" stroke="#4c5753" stroke-width="0.8" />
    <line x1="${round(x + 4)}" y1="${round(y + height - 4)}" x2="${innerLeft}" y2="${innerBottom}" stroke="#4c5753" stroke-width="0.8" />
    <line x1="${round(x + width - 4)}" y1="${round(y + height - 4)}" x2="${innerRight}" y2="${innerBottom}" stroke="#4c5753" stroke-width="0.8" />
  `;
}

function buildFrameProfileSvg(
  x: number,
  y: number,
  width: number,
  height: number,
  thickness: number,
  profileColor: string,
  archPath: string | null,
  innerArchPath: string | null,
): string {
  const base = mixHexForPdf(profileColor, '#ffffff', 0.24);
  const light = mixHexForPdf(base, '#ffffff', 0.72);
  const mid = mixHexForPdf(base, '#d9dedc', 0.38);
  const shadow = mixHexForPdf(base, '#7f8985', 0.28);
  const stroke = mixHexForPdf(profileColor, '#17211e', 0.35);

  if (archPath) {
    return `
      ${
        innerArchPath
          ? `<path d="${archPath} ${innerArchPath}" fill="${base}" fill-rule="evenodd" stroke="${stroke}" stroke-width="1.4" stroke-linejoin="round" />`
          : `<path d="${archPath}" fill="none" stroke="${base}" stroke-width="${round(thickness)}" stroke-linejoin="round" />`
      }
      <path d="${archPath}" fill="none" stroke="#24302c" stroke-width="2.2" stroke-linejoin="round" />
      ${innerArchPath ? `<path d="${innerArchPath}" fill="none" stroke="${light}" stroke-width="1.6" stroke-linejoin="round" />` : ''}
    `;
  }

  return buildBeveledFrameSvg(x, y, width, height, thickness, light, mid, shadow, stroke);
}

function buildArchFrameProfileSvg(
  x: number,
  y: number,
  width: number,
  height: number,
  thickness: number,
  profileColor: string,
  archHeight: number,
): string {
  const base = mixHexForPdf(profileColor, '#ffffff', 0.24);
  const light = mixHexForPdf(base, '#ffffff', 0.72);
  const mid = mixHexForPdf(base, '#d9dedc', 0.38);
  const shadow = mixHexForPdf(base, '#7f8985', 0.28);
  const stroke = mixHexForPdf(profileColor, '#17211e', 0.35);
  const inset = Math.min(thickness, Math.min(width, height) * 0.18);
  const outerPath = buildArchFramePath(x, y, width, height, archHeight);
  const innerPath = buildArchFramePath(
    x + inset,
    y + inset,
    Math.max(1, width - inset * 2),
    Math.max(1, height - inset * 2),
    Math.max(20, archHeight - inset),
  );
  const highlightPath = buildArchFramePath(
    x + inset * 0.34,
    y + inset * 0.34,
    Math.max(1, width - inset * 0.68),
    Math.max(1, height - inset * 0.68),
    Math.max(20, archHeight - inset * 0.34),
  );
  const groovePath = buildArchFramePath(
    x + inset * 0.68,
    y + inset * 0.68,
    Math.max(1, width - inset * 1.36),
    Math.max(1, height - inset * 1.36),
    Math.max(20, archHeight - inset * 0.68),
  );
  const shoulderY = y + getSafeArchHeightForPdf(width, height, archHeight);
  const lowerGrooveY = y + height - inset * 0.52;

  return `
    <path d="${outerPath}" fill="none" stroke="${base}" stroke-width="${round(Math.max(1, inset * 1.32))}" stroke-linejoin="round" stroke-linecap="round" />
    <path d="${outerPath} ${innerPath}" fill="${mid}" fill-rule="evenodd" stroke="${stroke}" stroke-width="1.2" stroke-linejoin="round" />
    <path d="${highlightPath}" fill="none" stroke="${light}" stroke-opacity="0.92" stroke-width="1.35" stroke-linejoin="round" />
    <path d="${groovePath}" fill="none" stroke="${mixHexForPdf(stroke, '#ffffff', 0.18)}" stroke-opacity="0.58" stroke-width="0.9" stroke-linejoin="round" />
    <line x1="${round(x + inset * 0.48)}" y1="${round(shoulderY + inset * 0.28)}" x2="${round(x + inset * 0.48)}" y2="${round(lowerGrooveY)}" stroke="${light}" stroke-opacity="0.78" stroke-width="1.1" />
    <line x1="${round(x + width - inset * 0.48)}" y1="${round(shoulderY + inset * 0.28)}" x2="${round(x + width - inset * 0.48)}" y2="${round(lowerGrooveY)}" stroke="${shadow}" stroke-opacity="0.7" stroke-width="1.1" />
    <line x1="${round(x + inset * 0.72)}" y1="${round(lowerGrooveY)}" x2="${round(x + width - inset * 0.72)}" y2="${round(lowerGrooveY)}" stroke="${shadow}" stroke-opacity="0.72" stroke-width="1.1" />
    <path d="${outerPath}" fill="none" stroke="#24302c" stroke-width="2.2" stroke-linejoin="round" />
    <path d="${innerPath}" fill="none" stroke="${light}" stroke-width="1.7" stroke-linejoin="round" />
  `;
}

function buildArchSplitProfileSvg(
  split: SplitBounds,
  frame: NodeBounds,
  archHeight: number,
  thickness: number,
  profileColor: string,
): string {
  if (split.direction !== 'vertical') {
    return buildSplitProfileSvg(split, thickness, profileColor);
  }

  const curveTop = getArchTopYAtXForPdf(
    split.dividerX1,
    frame.x,
    frame.y,
    frame.width,
    frame.height,
    archHeight,
  );
  const top = Math.max(split.dividerY1, curveTop);

  if (top >= split.dividerY2 - 1) {
    return '';
  }

  return buildSplitProfileSvg(
    {
      ...split,
      y: top,
      height: split.dividerY2 - top,
      dividerY1: top,
    },
    thickness,
    profileColor,
  );
}

function buildSlopedFrameProfileSvg(
  x: number,
  y: number,
  width: number,
  height: number,
  thickness: number,
  profileColor: string,
  highSide: 'left' | 'right',
  shoulderRatio: number,
): string {
  const base = mixHexForPdf(profileColor, '#ffffff', 0.24);
  const light = mixHexForPdf(base, '#ffffff', 0.72);
  const mid = mixHexForPdf(base, '#d9dedc', 0.38);
  const shadow = mixHexForPdf(base, '#7f8985', 0.28);
  const stroke = mixHexForPdf(profileColor, '#17211e', 0.35);
  const inset = Math.min(thickness, Math.min(width, height) * 0.18);
  const outer = getSlopedTopPointsForPdf(x, y, width, height, highSide, shoulderRatio);
  const inner = getSlopedTopPointsForPdf(
    x + inset,
    y + inset,
    Math.max(1, width - inset * 2),
    Math.max(1, height - inset * 2),
    highSide,
    shoulderRatio,
  );
  const outerBottomLeft = outer[0]!;
  const outerTopLeft = outer[1]!;
  const outerTopRight = outer[2]!;
  const outerBottomRight = outer[3]!;
  const innerBottomLeft = inner[0]!;
  const innerTopLeft = inner[1]!;
  const innerTopRight = inner[2]!;
  const innerBottomRight = inner[3]!;

  return `
    <path d="${pdfPolygonToPath(outer)}" fill="none" stroke="${mid}" stroke-width="${round(Math.max(1, inset * 1.22))}" stroke-linejoin="miter" stroke-linecap="square" />
    <polygon points="${pdfPointsAttribute([outerTopLeft, outerTopRight, innerTopRight, innerTopLeft])}" fill="${light}" stroke="${stroke}" stroke-width="1.2" />
    <polygon points="${pdfPointsAttribute([outerTopRight, outerBottomRight, innerBottomRight, innerTopRight])}" fill="${mid}" stroke="${stroke}" stroke-width="1.2" />
    <polygon points="${pdfPointsAttribute([outerBottomLeft, outerBottomRight, innerBottomRight, innerBottomLeft])}" fill="${shadow}" stroke="${stroke}" stroke-width="1.2" />
    <polygon points="${pdfPointsAttribute([outerTopLeft, innerTopLeft, innerBottomLeft, outerBottomLeft])}" fill="${mid}" stroke="${stroke}" stroke-width="1.2" />
    <path d="${pdfPolygonToPath(inner)}" fill="none" stroke="${light}" stroke-width="1.5" stroke-linejoin="round" />
    <path d="${pdfPolygonToPath(outer)}" fill="none" stroke="#24302c" stroke-width="2.2" stroke-linejoin="round" />
    <path d="${pdfPolygonToPath(getSlopedTopPointsForPdf(x + inset * 0.34, y + inset * 0.34, Math.max(1, width - inset * 0.68), Math.max(1, height - inset * 0.68), highSide, shoulderRatio))}" fill="none" stroke="${mixHexForPdf(stroke, '#ffffff', 0.18)}" stroke-opacity="0.68" stroke-width="0.8" stroke-linejoin="round" />
  `;
}

function buildGableFrameProfileSvg(
  x: number,
  y: number,
  width: number,
  height: number,
  thickness: number,
  profileColor: string,
  peakRatio: number,
  shoulderRatio: number,
): string {
  const base = mixHexForPdf(profileColor, '#ffffff', 0.24);
  const light = mixHexForPdf(base, '#ffffff', 0.72);
  const mid = mixHexForPdf(base, '#d9dedc', 0.38);
  const shadow = mixHexForPdf(base, '#7f8985', 0.28);
  const stroke = mixHexForPdf(profileColor, '#17211e', 0.35);
  const inset = Math.min(thickness, Math.min(width, height) * 0.16);
  const outer = getGableTopPointsForPdf(x, y, width, height, peakRatio, shoulderRatio);
  const inner = getInsetPolygonPointsForPdf(outer, inset);
  const [outerBottomLeft, outerLeftShoulder, outerPeak, outerRightShoulder, outerBottomRight] = outer;
  const [innerBottomLeft, innerLeftShoulder, innerPeak, innerRightShoulder, innerBottomRight] = inner;

  if (!outerBottomLeft || !outerLeftShoulder || !outerPeak || !outerRightShoulder || !outerBottomRight || !innerBottomLeft || !innerLeftShoulder || !innerPeak || !innerRightShoulder || !innerBottomRight) {
    return '';
  }

  return `
    <path d="${pdfPolygonToPath(outer)}" fill="none" stroke="${mid}" stroke-width="${round(Math.max(1, inset * 1.22))}" stroke-linejoin="miter" stroke-linecap="square" />
    <polygon points="${pdfPointsAttribute([outerLeftShoulder, outerPeak, innerPeak, innerLeftShoulder])}" fill="${light}" stroke="${stroke}" stroke-width="1.2" />
    <polygon points="${pdfPointsAttribute([outerPeak, outerRightShoulder, innerRightShoulder, innerPeak])}" fill="${light}" stroke="${stroke}" stroke-width="1.2" />
    <polygon points="${pdfPointsAttribute([outerLeftShoulder, outerRightShoulder, innerRightShoulder, innerLeftShoulder])}" fill="${mid}" stroke="${stroke}" stroke-width="1.2" />
    <polygon points="${pdfPointsAttribute([outerRightShoulder, outerBottomRight, innerBottomRight, innerRightShoulder])}" fill="${mid}" stroke="${stroke}" stroke-width="1.2" />
    <polygon points="${pdfPointsAttribute([outerBottomLeft, outerBottomRight, innerBottomRight, innerBottomLeft])}" fill="${shadow}" stroke="${stroke}" stroke-width="1.2" />
    <polygon points="${pdfPointsAttribute([outerBottomLeft, innerBottomLeft, innerLeftShoulder, outerLeftShoulder])}" fill="${mid}" stroke="${stroke}" stroke-width="1.2" />
    <path d="${pdfPolygonToPath(inner)}" fill="none" stroke="${light}" stroke-width="1.5" stroke-linejoin="round" />
    <path d="${pdfPolygonToPath(outer)}" fill="none" stroke="#24302c" stroke-width="2.2" stroke-linejoin="round" />
  `;
}

function pdfPointsAttribute(points: PdfPoint[]): string {
  return points.map((point) => `${round(point.x)},${round(point.y)}`).join(' ');
}

function buildBeveledFrameSvg(
  x: number,
  y: number,
  width: number,
  height: number,
  thickness: number,
  light: string,
  mid: string,
  shadow: string,
  stroke: string,
): string {
  const inset = Math.min(thickness, Math.min(width, height) * 0.18);
  const left = round(x);
  const top = round(y);
  const right = round(x + width);
  const bottom = round(y + height);
  const innerLeft = round(x + inset);
  const innerTop = round(y + inset);
  const innerRight = round(x + width - inset);
  const innerBottom = round(y + height - inset);

  return `
    <polygon points="${left},${top} ${right},${top} ${innerRight},${innerTop} ${innerLeft},${innerTop}" fill="${light}" stroke="${stroke}" stroke-width="1.2" />
    <polygon points="${right},${top} ${right},${bottom} ${innerRight},${innerBottom} ${innerRight},${innerTop}" fill="${mid}" stroke="${stroke}" stroke-width="1.2" />
    <polygon points="${left},${bottom} ${right},${bottom} ${innerRight},${innerBottom} ${innerLeft},${innerBottom}" fill="${shadow}" stroke="${stroke}" stroke-width="1.2" />
    <polygon points="${left},${top} ${innerLeft},${innerTop} ${innerLeft},${innerBottom} ${left},${bottom}" fill="${mid}" stroke="${stroke}" stroke-width="1.2" />
    <rect x="${innerLeft}" y="${innerTop}" width="${round(Math.max(0, innerRight - innerLeft))}" height="${round(Math.max(0, innerBottom - innerTop))}" fill="none" stroke="${light}" stroke-width="1.1" />
    <rect x="${round(innerLeft + inset * 0.22)}" y="${round(innerTop + inset * 0.22)}" width="${round(Math.max(0, innerRight - innerLeft - inset * 0.44))}" height="${round(Math.max(0, innerBottom - innerTop - inset * 0.44))}" fill="none" stroke="${mixHexForPdf(stroke, '#ffffff', 0.18)}" stroke-opacity="0.7" stroke-width="0.8" />
  `;
}

function buildSplitProfileSvg(split: SplitBounds, thickness: number, profileColor: string): string {
  const base = mixHexForPdf(profileColor, '#ffffff', 0.24);
  const light = mixHexForPdf(base, '#ffffff', 0.72);
  const mid = mixHexForPdf(base, '#d9dedc', 0.38);
  const shadow = mixHexForPdf(base, '#7f8985', 0.28);
  const stroke = mixHexForPdf(profileColor, '#17211e', 0.35);
  const half = thickness / 2;

  if (split.direction === 'vertical') {
    const x = split.dividerX1 - half;

    return `
      <rect x="${round(x)}" y="${round(split.dividerY1)}" width="${round(thickness)}" height="${round(split.dividerY2 - split.dividerY1)}" fill="${mid}" stroke="${stroke}" stroke-width="1.2" />
      <line x1="${round(x + 3)}" y1="${round(split.dividerY1 + 4)}" x2="${round(x + 3)}" y2="${round(split.dividerY2 - 4)}" stroke="${light}" stroke-width="1.1" />
      <line x1="${round(x + thickness - 3)}" y1="${round(split.dividerY1 + 4)}" x2="${round(x + thickness - 3)}" y2="${round(split.dividerY2 - 4)}" stroke="${shadow}" stroke-width="1.1" />
      <line x1="${round(split.dividerX1)}" y1="${round(split.dividerY1 + 5)}" x2="${round(split.dividerX1)}" y2="${round(split.dividerY2 - 5)}" stroke="${mixHexForPdf(stroke, '#ffffff', 0.18)}" stroke-width="0.8" />
    `;
  }

  const y = split.dividerY1 - half;

  return `
    <rect x="${round(split.dividerX1)}" y="${round(y)}" width="${round(split.dividerX2 - split.dividerX1)}" height="${round(thickness)}" fill="${mid}" stroke="${stroke}" stroke-width="1.2" />
    <line x1="${round(split.dividerX1 + 4)}" y1="${round(y + 3)}" x2="${round(split.dividerX2 - 4)}" y2="${round(y + 3)}" stroke="${light}" stroke-width="1.1" />
    <line x1="${round(split.dividerX1 + 4)}" y1="${round(y + thickness - 3)}" x2="${round(split.dividerX2 - 4)}" y2="${round(y + thickness - 3)}" stroke="${shadow}" stroke-width="1.1" />
    <line x1="${round(split.dividerX1 + 5)}" y1="${round(split.dividerY1)}" x2="${round(split.dividerX2 - 5)}" y2="${round(split.dividerY1)}" stroke="${mixHexForPdf(stroke, '#ffffff', 0.18)}" stroke-width="0.8" />
  `;
}

function buildVerticalDimension(x: number, y1: number, y2: number, label: string): string {
  const midY = (y1 + y2) / 2;

  return `
    <line x1="${round(x)}" y1="${round(y1)}" x2="${round(x)}" y2="${round(y2)}" stroke="#16211d" stroke-width="1" />
    <line x1="${round(x - 5)}" y1="${round(y1)}" x2="${round(x + 5)}" y2="${round(y1)}" stroke="#16211d" stroke-width="1" />
    <line x1="${round(x - 5)}" y1="${round(y2)}" x2="${round(x + 5)}" y2="${round(y2)}" stroke="#16211d" stroke-width="1" />
    <rect x="${round(x - 34)}" y="${round(midY - 9)}" width="68" height="18" rx="4" fill="#ffffff" stroke="#d9e2dc" />
    <text x="${round(x)}" y="${round(midY + 4)}" text-anchor="middle" font-size="9" fill="#16211d">${escapeHtml(label)}</text>
  `;
}

function buildHorizontalDimension(x1: number, x2: number, y: number, label: string): string {
  const midX = (x1 + x2) / 2;

  return `
    <line x1="${round(x1)}" y1="${round(y)}" x2="${round(x2)}" y2="${round(y)}" stroke="#16211d" stroke-width="1" />
    <line x1="${round(x1)}" y1="${round(y - 5)}" x2="${round(x1)}" y2="${round(y + 5)}" stroke="#16211d" stroke-width="1" />
    <line x1="${round(x2)}" y1="${round(y - 5)}" x2="${round(x2)}" y2="${round(y + 5)}" stroke="#16211d" stroke-width="1" />
    <rect x="${round(midX - 22)}" y="${round(y - 9)}" width="44" height="17" rx="4" fill="#ffffff" stroke="#d9e2dc" />
    <text x="${round(midX)}" y="${round(y + 4)}" text-anchor="middle" font-size="10" fill="#16211d">${escapeHtml(label)}</text>
  `;
}

function buildPanelHeightDimensions(panels: PanelBounds[], x: number): string {
  return panels
    .map((panel, index) =>
      buildVerticalDimension(
        x - (index % 3) * 12,
        panel.y,
        panel.y + panel.height,
        `${Math.round(panel.realHeight)} mm`,
      ),
    )
    .join('');
}

function buildOpeningSymbol(openingType: string, x: number, y: number, width: number, height: number): string {
  const stroke = '#1747ff';
  const cx = round(x + width / 2);
  const cy = round(y + height / 2);

  if (openingType === 'fixed') {
    return '';
  }

  if (openingType === 'open-left' || openingType === 'door-left' || openingType === 'tilt-turn-left') {
    const swing = `<polyline points="${x},${y} ${round(x + width)},${cy} ${x},${round(y + height)}" fill="none" stroke="${stroke}" stroke-width="2" />`;
    const handle = `<rect x="${round(x + width - 8)}" y="${round(cy - 12)}" width="3" height="24" rx="1.5" fill="${stroke}" />`;
    const tilt = openingType === 'tilt-turn-left' ? `<polyline points="${x},${round(y + height)} ${cx},${y} ${round(x + width)},${round(y + height)}" fill="none" stroke="${stroke}" stroke-width="1.5" opacity="0.7" />` : '';
    return `${swing}${tilt}${handle}`;
  }

  if (openingType === 'open-right' || openingType === 'door-right' || openingType === 'tilt-turn-right') {
    const swing = `<polyline points="${round(x + width)},${y} ${x},${cy} ${round(x + width)},${round(y + height)}" fill="none" stroke="${stroke}" stroke-width="2" />`;
    const handle = `<rect x="${round(x + 5)}" y="${round(cy - 12)}" width="3" height="24" rx="1.5" fill="${stroke}" />`;
    const tilt = openingType === 'tilt-turn-right' ? `<polyline points="${x},${round(y + height)} ${cx},${y} ${round(x + width)},${round(y + height)}" fill="none" stroke="${stroke}" stroke-width="1.5" opacity="0.7" />` : '';
    return `${swing}${tilt}${handle}`;
  }

  if (openingType === 'tilt-top') {
    return `<polyline points="${x},${y} ${cx},${round(y + height)} ${round(x + width)},${y}" fill="none" stroke="${stroke}" stroke-width="2" />`;
  }

  if (openingType === 'tilt-bottom') {
    return `<polyline points="${x},${round(y + height)} ${cx},${y} ${round(x + width)},${round(y + height)}" fill="none" stroke="${stroke}" stroke-width="2" />`;
  }

  if (openingType === 'sliding-left' || openingType === 'sliding-right') {
    const startX = openingType === 'sliding-left' ? x + width * 0.72 : x + width * 0.28;
    const endX = openingType === 'sliding-left' ? x + width * 0.28 : x + width * 0.72;
    const head = openingType === 'sliding-left' ? 7 : -7;

    return `
      <line x1="${round(startX)}" y1="${cy}" x2="${round(endX)}" y2="${cy}" stroke="${stroke}" stroke-width="3" />
      <polyline points="${round(endX + head)},${round(cy - 7)} ${round(endX)},${cy} ${round(endX + head)},${round(cy + 7)}" fill="none" stroke="${stroke}" stroke-width="3" />
    `;
  }

  return `<line x1="${x}" y1="${y}" x2="${round(x + width)}" y2="${round(y + height)}" stroke="${stroke}" stroke-width="2" />`;
}

function totalBlock(total: number): string {
  return `
    <div class="total">
      <div class="label">Tahmini toplam</div>
      <div class="value">${formatCurrency(total)}</div>
    </div>
  `;
}

function customerBlock(customerName: string, customerPhone: string, note: string): string {
  return section('Musteri Bilgisi', [
    ['Musteri', customerName.trim() || '-'],
    ['Telefon', customerPhone.trim() || '-'],
    ['Not', note.trim() || '-'],
  ]);
}

function pricingStatusBlock(data: QuotePdfData): string {
  const warnings = data.warnings.length
    ? `<ul class="warnings">${data.warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join('')}</ul>`
    : '';
  const lines = data.lines
    .map(
      (line) => `
        <tr>
          <td>${escapeHtml(line.label)}</td>
          <td>${escapeHtml(line.status)}</td>
          <td>${formatOptionalMoney(line.amount, line.currency)}</td>
        </tr>
      `,
    )
    .join('');

  return `
    <h2>Fiyat Durumu</h2>
    <div class="status-box ${data.pricingStatus === 'EXACT' ? 'ok' : 'warn'}">
      <strong>${escapeHtml(data.pricingStatus)}</strong>
      <span>${escapeHtml(data.pricingSource)}</span>
    </div>
    ${warnings}
    <table>
      <thead>
        <tr><th>Kalem</th><th>Durum</th><th>Tutar</th></tr>
      </thead>
      <tbody>${lines}</tbody>
    </table>
  `;
}

function workshopStatusBlock(data: WorkshopPdfData): string {
  const warnings = data.warnings.length
    ? `<ul class="warnings">${data.warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join('')}</ul>`
    : '';
  const safetyStatus = data.productionSafety ? `Guvenlik: ${data.productionSafety.status}` : data.calculationStatus;

  return `
    <h2>Uretim Hesap Durumu</h2>
    <div class="status-box ${data.calculationStatus === 'COMPLETE' ? 'ok' : 'warn'}">
      <strong>${escapeHtml(data.statusLabel)}</strong>
      <span>${escapeHtml(safetyStatus)}</span>
    </div>
    ${warnings}
  `;
}

function legacyWorkshopWarningBlock(): string {
  return `
    <h2>Uretim Hesap Durumu</h2>
    <div class="status-box warn">
      <strong>Yaklasik uretim bilgisi</strong>
      <span>Gercek kesim snapshot bulunmuyor.</span>
    </div>
  `;
}

function workshopProductionMaterialSummarySection(data: WorkshopPdfData): string {
  const summary = data.productionMaterialSummary;
  if (!summary) {
    return '';
  }

  const rows = [
    ...summary.profileRows.map((row) => `
      <tr>
        <td>Profil</td>
        <td>${escapeHtml(row.stockCode ?? row.profileId ?? '-')}</td>
        <td>${escapeHtml(String(row.profileType))}</td>
        <td>${row.quantity}</td>
        <td>${formatMm(row.cutLengthMm)}</td>
        <td>${escapeHtml(formatAnglePair(row.angleStartDeg, row.angleEndDeg))}</td>
      </tr>
    `),
    ...summary.glassRows.map((row) => `
      <tr>
        <td>Cam</td>
        <td>${escapeHtml(row.glassType ?? '-')}</td>
        <td>${row.thicknessMm ? `${row.thicknessMm} mm` : '-'}</td>
        <td>${row.quantity}</td>
        <td>${formatMm(row.widthMm)} x ${formatMm(row.heightMm)}</td>
        <td>${escapeHtml(row.sourceOpeningIds.join(', ') || '-')}</td>
      </tr>
    `),
    ...summary.reinforcementRows.map((row) => `
      <tr>
        <td>Destek saci</td>
        <td>${escapeHtml(row.stockCode ?? row.reinforcementProfileId)}</td>
        <td>${escapeHtml(row.name ?? '-')}</td>
        <td>${row.quantity}</td>
        <td>${formatMm(row.cutLengthMm)}</td>
        <td>${escapeHtml(row.sourceCutResultIds.join(', ') || '-')}</td>
      </tr>
    `),
    ...summary.accessoryRows.map((row) => `
      <tr>
        <td>Aksesuar</td>
        <td>${escapeHtml(row.stockCode ?? row.accessoryId)}</td>
        <td>${escapeHtml(row.name)} / ${escapeHtml(row.category)}</td>
        <td>${formatAccessoryQuantity(row.quantity, row.unit)}</td>
        <td>-</td>
        <td>${escapeHtml(row.sourceTargetIds.join(', ') || '-')}</td>
      </tr>
    `),
  ];

  if (rows.length === 0 && summary.warnings.length === 0 && summary.blockers.length === 0) {
    return '';
  }

  const alerts = [...summary.blockers, ...summary.warnings];
  return `
    <h2>Kesin Imalat Recetesi</h2>
    ${alerts.length ? `<ul class="warnings">${alerts.map((alert) => `<li>${escapeHtml(alert)}</li>`).join('')}</ul>` : ''}
    ${rows.length ? `
      <table class="material-list-table">
        <thead>
          <tr>
            <th>Grup</th>
            <th>Kod</th>
            <th>Aciklama</th>
            <th>Adet/Miktar</th>
            <th>Olcu</th>
            <th>Kaynak</th>
          </tr>
        </thead>
        <tbody>${rows.join('')}</tbody>
      </table>
    ` : ''}
  `;
}

function workshopStockAvailabilitySection(data: WorkshopPdfData): string {
  const stockAvailability = data.stockAvailability ?? [];
  if (stockAvailability.length === 0) {
    return '';
  }

  return `
    <h2>Stok Durumu</h2>
    <table class="material-list-table">
      <thead>
        <tr>
          <th>Malzeme</th>
          <th>Gerekli</th>
          <th>Mevcut</th>
          <th>Rezerve</th>
          <th>Kullanilabilir</th>
          <th>Durum</th>
        </tr>
      </thead>
      <tbody>
        ${stockAvailability
          .map((row) => `
            <tr>
              <td>${escapeHtml(row.requirement.name)}<br /><span class="muted">${escapeHtml(row.requirement.stockCode ?? row.requirement.referenceId)}</span></td>
              <td>${formatStockQuantity(row.requiredQuantity, row.requirement.unit)}</td>
              <td>${formatStockQuantity(row.onHandQuantity, row.requirement.unit)}</td>
              <td>${formatStockQuantity(row.reservedQuantity, row.requirement.unit)}</td>
              <td>${formatStockQuantity(row.availableQuantity, row.requirement.unit)}</td>
              <td>${escapeHtml(getStockAvailabilityLabel(row.status))}</td>
            </tr>
          `)
          .join('')}
      </tbody>
    </table>
  `;
}

function buildLegacyWorkshopData(summary: DesignMaterialSummary): WorkshopPdfData {
  return {
    calculationStatus: 'LEGACY',
    statusLabel: 'Yaklasik uretim bilgisi',
    generatedAt: new Date().toISOString(),
    materialSummary: summary,
    cutRows: [],
    profileCutListRows: [],
    stockPlans: [],
    productionMaterialSummary: undefined,
    stockAvailability: undefined,
    warnings: ['Gercek kesim snapshot bulunmuyor.'],
  };
}

function jobCoverSection({
  jobName,
  customerName,
  customerPhone,
  designs,
  rates,
  totalMaterial,
  totalService,
  totalEstimate,
  showPrices,
}: {
  jobName: string;
  customerName: string;
  customerPhone: string;
  designs: DesignProject[];
  rates: PriceEstimateRates;
  totalMaterial: number;
  totalService: number;
  totalEstimate: number;
  showPrices: boolean;
}): string {
  const priceSummaryRows = showPrices
    ? `
        <div class="kv"><span>Malzeme karsiligi</span><strong>${formatCurrency(totalMaterial)}</strong></div>
        <div class="kv"><span>Toplam hizmet payi</span><strong>${formatCurrency(totalService)}</strong></div>
        <div class="kv"><span>Tahmini toplam</span><strong>${formatCurrency(totalEstimate)}</strong></div>
      `
    : '';
  const amountHeader = showPrices ? '<th>Tutar</th>' : '';
  const positionRows = designs
    .map((design, index) => {
      const estimate = calculateDesignPriceEstimate(design, rates);
      const glasslessProduction = isGlasslessProductionDesign(design);
      const amountCell = showPrices ? `<td>${formatCurrency(estimate.total * design.quantity)}</td>` : '';

      return `
        <tr>
          <td>${index + 1}</td>
          <td>${escapeHtml(design.name)}</td>
          <td>${design.quantity}</td>
          <td>${design.width} x ${design.height}</td>
          <td>${escapeHtml(estimate.selectedProfileSystem.name)}</td>
          <td>${glasslessProduction ? '-' : escapeHtml(estimate.selectedGlassType.name)}</td>
          ${amountCell}
        </tr>
      `;
    })
    .join('');

  return `
    <div class="cover-card">
      <h2>Is ve Uretim Ozeti</h2>
      <div class="production-summary job-summary">
        <div class="kv"><span>Is</span><strong>${escapeHtml(jobName)}</strong></div>
        <div class="kv"><span>Musteri</span><strong>${escapeHtml(customerName.trim() || '-')}</strong></div>
        <div class="kv"><span>Telefon</span><strong>${escapeHtml(customerPhone.trim() || '-')}</strong></div>
        <div class="kv"><span>Poz sayisi</span><strong>${designs.length}</strong></div>
        <div class="kv"><span>Toplam adet</span><strong>${designs.reduce((sum, design) => sum + design.quantity, 0)}</strong></div>
        ${priceSummaryRows}
      </div>
      <h2>Poz Ozeti</h2>
      <table class="compact-table">
        <thead>
          <tr>
            <th>Poz</th>
            <th>Tasarim</th>
            <th>Adet</th>
            <th>Olcu</th>
            <th>Profil</th>
            <th>Cam</th>
            ${amountHeader}
          </tr>
        </thead>
        <tbody>${positionRows}</tbody>
      </table>
    </div>
  `;
}

function buildPositionMaterialListSection({
  positionNo,
  design,
  summary,
  estimate,
  workshopPdfData,
  stockItems,
  rates,
}: {
  positionNo: number;
  design: DesignProject;
  summary: DesignMaterialSummary;
  estimate: DesignPriceEstimate;
  workshopPdfData: WorkshopPdfData | null | undefined;
  stockItems: StockItem[];
  rates: PriceEstimateRates;
}): string {
  const rows: string[] = [];

  if (workshopPdfData?.profileCutListRows.length) {
    workshopPdfData.profileCutListRows.forEach((row) => {
      rows.push(
        materialListRow({
          group: profileTypeGroupLabel(row.profileType),
          name: row.description,
          code: row.stockCode,
          quantity: String(row.quantity * design.quantity),
          measure: formatCutRowMeasure(row),
          note: `${row.directionSymbol} ${row.directionLabel}; ${row.angleLabel}`,
          status: 'Kesim',
        }),
      );
    });
  } else {
    rows.push(
      materialListRow({
        group: 'Kasa/Kanat Profilleri',
        name: productionPartSummary(design, summary).frame,
        code: '-',
        quantity: '-',
        measure: 'Kesin kesim yok',
        note: 'Profil kesim kurali veya uretim snapshot eksik.',
        status: 'Eksik',
      }),
    );
  }

  summary.panels.forEach((panel, index) => {
    if (!isGlasslessProductionDesign(design)) {
      rows.push(
        materialListRow({
          group: panel.infillType === 'pvc_panel' ? 'PVC Dolgu' : 'Cam',
          name: panel.infillType === 'pvc_panel' ? 'PVC dolgu panel' : estimate.selectedGlassType.name,
          code: panel.infillType === 'pvc_panel' ? '-' : (estimate.selectedGlassType.formula ?? '-'),
          quantity: `${design.quantity} adet`,
          measure: `${panel.glassWidth} x ${panel.glassHeight} mm`,
          note: `Panel ${index + 1}; ${openingLabel(panel.openingType)}`,
          status: panel.infillType === 'pvc_panel' ? 'Olcu' : 'Cam kesim',
        }),
      );
    }

    if (panel.insectScreen) {
      rows.push(
        materialListRow({
          group: 'Sineklik',
          name: insectScreenLabel(panel.insectScreen),
          code: '-',
          quantity: `${design.quantity} adet`,
          measure: `${panel.panelWidth} x ${panel.panelHeight} mm`,
          note: `Panel ${index + 1}; kesin sineklik profili firma kuralindan dogrulanmali.`,
          status: 'Kontrol',
        }),
      );
    }
  });

  calculateDesignStockNeeds(design, stockItems, rates)
    .filter((need) => need.type === 'hardware' || need.type === 'accessory' || need.type === 'roller_shutter')
    .forEach((need) => {
      rows.push(
        materialListRow({
          group: stockItemTypeLabels[need.type],
          name: need.label,
          code: need.stockMatcherKey ?? '-',
          quantity: formatQuantityForPdf(need.requiredQuantity, need.unit),
          measure: need.detail,
          note: need.missingQuantity > 0 ? `Stok eksik: ${formatQuantityForPdf(need.missingQuantity, need.unit)}` : 'Stok yeterli',
          status: need.status === 'ok' ? 'Hazir' : 'Kontrol',
        }),
      );
    });

  collectExplicitAccessories(design).forEach((accessory) => {
    rows.push(
      materialListRow({
        group: 'Aksesuar',
        name: accessory.accessoryTypeId,
        code: accessory.id,
        quantity: `${accessory.quantity * design.quantity} adet`,
        measure: accessory.scope === 'panel' ? 'Panel uzeri' : 'Tasarim geneli',
        note: accessory.notes ?? '-',
        status: 'Secili',
      }),
    );
  });

  if (summary.openingPanelCount > 0) {
    rows.push(
      materialListRow({
        group: 'Sarf / Yardimci',
        name: 'Menteseler, vidalar, takozlar, silikon vb.',
        code: '-',
        quantity: '-',
        measure: '-',
        note: 'Bu kalemler icin firma uretim kurali tanimlaninca otomatik hesaplanacak.',
        status: 'Kural eksik',
      }),
    );
  }

  return `
    <h2>Poz ${positionNo} Malzeme Listesi</h2>
    <table class="material-list-table">
      <thead>
        <tr>
          <th>Grup</th>
          <th>Malzeme</th>
          <th>Kod</th>
          <th>Miktar</th>
          <th>Olcu</th>
          <th>Not</th>
          <th>Durum</th>
        </tr>
      </thead>
      <tbody>${rows.join('')}</tbody>
    </table>
  `;
}

function collectExplicitAccessories(design: DesignProject) {
  return [
    ...design.accessories,
    ...collectPanels(design.rootNode).flatMap((panel) => panel.accessories),
  ];
}

function materialListRow({
  group,
  name,
  code,
  quantity,
  measure,
  note,
  status,
}: {
  group: string;
  name: string;
  code: string;
  quantity: string;
  measure: string;
  note: string;
  status: string;
}): string {
  return `
    <tr>
      <td>${escapeHtml(group)}</td>
      <td>${escapeHtml(name)}</td>
      <td>${escapeHtml(code)}</td>
      <td>${escapeHtml(quantity)}</td>
      <td>${escapeHtml(measure)}</td>
      <td>${escapeHtml(note)}</td>
      <td>${escapeHtml(status)}</td>
    </tr>
  `;
}

function formatCutRowMeasure(row: WorkshopPdfData['profileCutListRows'][number]): string {
  if (row.horizontalLengthMm !== undefined) {
    return `${formatPlainMm(row.horizontalLengthMm)} yatay`;
  }

  if (row.verticalLengthMm !== undefined) {
    return `${formatPlainMm(row.verticalLengthMm)} dikey`;
  }

  return '-';
}

function workshopCutTable(data: WorkshopPdfData, title = 'Profil Kesim Listesi', positionNoOverride?: number): string {
  if (data.profileCutListRows.length === 0) {
    return '';
  }

  const rows = [...data.profileCutListRows].sort(
    (first, second) =>
      first.positionNo - second.positionNo ||
      first.profileType.localeCompare(second.profileType) ||
      first.stockCode.localeCompare(second.stockCode) ||
      (second.horizontalLengthMm ?? 0) - (first.horizontalLengthMm ?? 0) ||
      (second.verticalLengthMm ?? 0) - (first.verticalLengthMm ?? 0),
  );
  let previousGroup = '';
  let previousProfile = '';

  return `
    <h2>${escapeHtml(title)}</h2>
    <table class="cut-list-table">
      <thead>
        <tr>
          <th>Stok Kodu</th>
          <th>Profil</th>
          <th>Parca</th>
          <th>Adet</th>
          <th>Yatay</th>
          <th>Dikey</th>
          <th>K.Acisi</th>
          <th>Poz No</th>
        </tr>
      </thead>
      <tbody>
        ${rows
          .map((row) => {
            const group = profileTypeGroupLabel(row.profileType);
            const groupRow =
              group !== previousGroup
                ? `<tr class="cut-group-row"><td colspan="8">${escapeHtml(group)}</td></tr>`
                : '';
            if (groupRow) {
              previousProfile = '';
            }
            previousGroup = group;
            const profileKey = `${group}|${row.stockCode}|${row.description}`;
            const repeatedProfile = profileKey === previousProfile;
            previousProfile = profileKey;

            return `
              ${groupRow}
              <tr>
                <td>${repeatedProfile ? '' : escapeHtml(row.stockCode)}</td>
                <td>${repeatedProfile ? '' : escapeHtml(row.description)}</td>
                <td><span class="direction-symbol">${escapeHtml(row.directionSymbol)}</span>${escapeHtml(row.directionLabel)}</td>
                <td>${row.quantity}</td>
                <td class="num">${formatPlainMm(row.horizontalLengthMm)}</td>
                <td class="num">${formatPlainMm(row.verticalLengthMm)}</td>
                <td>${escapeHtml(row.angleLabel)}</td>
                <td>${positionNoOverride ?? row.positionNo}</td>
              </tr>
            `;
          })
          .join('')}
      </tbody>
    </table>
  `;
}

function profileTypeGroupLabel(profileType: string): string {
  const labels: Record<string, string> = {
    CASE: 'Kasa Profilleri',
    SASH: 'Kanat Profilleri',
    DOOR_SASH: 'Kapi Kanat Profilleri',
    MULLION: 'Orta Kayit Profilleri',
    GLAZING_BEAD: 'Cam Citasi Profilleri',
    REINFORCEMENT: 'Destek Saci Profilleri',
    ADAPTER: 'Yardimci Profiller',
    CONNECTOR: 'Yardimci Profiller',
    TRIM: 'Yardimci Profiller',
    OTHER: 'Diger Profiller',
  };

  return labels[profileType] ?? profileType;
}

function workshopStockPlanSection(data: WorkshopPdfData): string {
  if (data.stockPlans.length === 0) {
    return '';
  }

  return `
    <h2>Cubuk Kesim Plani</h2>
    ${data.stockPlans
      .map((plan) => {
        if (plan.status === 'BLOCKED') {
          return `
            <div class="stock-plan blocked">
              <strong>${escapeHtml(plan.profileId)}</strong>
              <ul class="warnings">${plan.warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join('')}</ul>
            </div>
          `;
        }

        return `
          <div class="stock-plan">
            <div class="stock-plan-head">
              <strong>${escapeHtml(plan.profileId)}</strong>
              <span>${plan.requiredBars} cubuk x ${formatMm(plan.stockLengthMm)}</span>
            </div>
            <div class="muted">Kesim: ${formatMm(plan.totalCutLengthMm)} | Testere kaybi: ${formatMm(plan.totalKerfLossMm)} | Kalan: ${formatMm(plan.totalRemainingMm)}</div>
            ${plan.bars
              .map(
                (bar) => `
                  <div class="bar-row">
                    <strong>Cubuk ${bar.barIndex}</strong>
                    <span>${escapeHtml(bar.cuts.map((cut) => formatStockPlanCut(cut)).join(', '))}</span>
                    <span>Kalan: ${formatMm(bar.remainingMm)}</span>
                  </div>
                `,
              )
              .join('')}
          </div>
        `;
      })
      .join('')}
  `;
}

function positionDrawingsSection(design: DesignProject, data: WorkshopPdfData, positionNo = 1): string {
  const summary = data.materialSummary;
  if (!summary) {
    return '';
  }

  return `
    <h2>Poz Cizimi</h2>
    <div class="position-grid">
      <div class="position-card">
        <div class="position-card-title"><span>Poz: ${positionNo}</span><span>Ad: ${design.quantity}</span></div>
        ${buildDesignPreviewSvg(design)}
        <div class="position-card-meta">Dis olcu: ${design.width} x ${design.height} mm</div>
      </div>
    </div>
  `;
}

function section(title: string, rows: [string, string][]): string {
  return `
    <h2>${escapeHtml(title)}</h2>
    <div class="section">
      ${rows
        .map(
          ([key, value]) => `
            <div class="row">
              <div class="key">${escapeHtml(key)}</div>
              <div class="val">${escapeHtml(value)}</div>
            </div>
          `,
        )
        .join('')}
    </div>
  `;
}

type PdfMaterialSummary = DesignMaterialSummary;

function formatRollerShutter(summary: PdfMaterialSummary): string {
  if (!summary.rollerShutterHeight) {
    return 'Yok';
  }

  return `${summary.rollerShutterHeight} mm, ${summary.rollerShutterAreaSquareMeters} m2`;
}

function productionProfileRows(
  design: DesignProject,
  summary: PdfMaterialSummary = calculateDesignMaterialSummary(design),
): [string, string][] {
  const parts = productionPartSummary(design, summary);
  const profileSystem = design.profileSystem;

  if (!profileSystem?.productionProfileSystemId) {
    return [
      ['Profil sistemi', parts.system],
      ['Teknik durum', 'Profil Kutuphanesi secilmedi; mevcut tasarim olculerinden yaklasik bilgi gosteriliyor'],
      ['Ana kasa', parts.frame],
      ['Kanat', parts.sash],
      ['Orta kayit', parts.mullion],
      ['Yatay / T kayit', parts.transom],
      ['Cam citasi', parts.glazingBead],
      ['Conta', parts.gasket],
      ['Aksesuar seti', parts.hardwareSet],
    ];
  }

  return [
    [
      'Profil sistemi',
      parts.system,
    ],
    ['Durum', profileSystem.productionProfileSystemStatus ?? '-'],
    ['Ana kasa', parts.frame],
    ['Kanat', parts.sash],
    ['Orta kayit', parts.mullion],
    ['Yatay / T kayit', parts.transom],
    ['Cam citasi', parts.glazingBead],
    ['Conta', parts.gasket],
    ['Aksesuar seti', parts.hardwareSet],
  ];
}

function profileBanner(parts: ReturnType<typeof productionPartSummary>): string {
  return `
    <div class="profile-banner">
      <div class="profile-pill">
        <span>Profil sistemi</span>
        <strong>${escapeHtml(parts.system)}</strong>
      </div>
      <div class="profile-pill">
        <span>Ana kasa</span>
        <strong>${escapeHtml(parts.frame)}</strong>
      </div>
      <div class="profile-pill">
        <span>Kanat / kayit</span>
        <strong>${escapeHtml(`${parts.sash} | ${parts.mullion}`)}</strong>
      </div>
    </div>
  `;
}

function productionPartSummary(design: DesignProject, summary: PdfMaterialSummary) {
  const profileSystem = design.profileSystem;
  const hasOpeningPanel = summary.openingPanelCount > 0;
  const systemName = profileSystem?.productionProfileSystemId
    ? `${profileSystem.productionProfileSystemName ?? profileSystem.productionProfileSystemId} v${
        profileSystem.productionProfileSystemVersion ?? '-'
      }`
    : `${summary.profileName} (yaklasik)`;

  return {
    system: systemName,
    frame: partValue(profileSystem?.productionFrameProfileCode, `Kasa ${summary.frameWidth} mm; kod secilmedi`),
    sash: hasOpeningPanel
      ? partValue(profileSystem?.productionSashProfileCode, `Kanat ${summary.sashWidth} mm; kod secilmedi`)
      : partValue(profileSystem?.productionSashProfileCode, 'Bu tasarimda acilir kanat yok'),
    mullion: partValue(profileSystem?.productionMullionProfileCode, `Orta kayit ${summary.mullionWidth} mm; kod secilmedi`),
    transom: partValue(profileSystem?.productionTransomProfileCode, `Yatay/T kayit ${summary.mullionWidth} mm; kod secilmedi`),
    glazingBead: partValue(profileSystem?.productionGlazingBeadProfileCode, `Cam payi ${summary.glassRebate} mm; citasi kodu secilmedi`),
    gasket: partValue(profileSystem?.productionGasketCode, 'Kod secilmedi'),
    hardwareSet: partValue(profileSystem?.productionHardwareSetCode, 'Kod secilmedi'),
  };
}

function partValue(value: string | undefined, fallback: string): string {
  const trimmed = value?.trim();
  return trimmed ? trimmed : fallback;
}

function openingLabel(value: string): string {
  const labels: Record<string, string> = {
    fixed: 'Sabit',
    'open-left': 'Sol acilir',
    'open-right': 'Sag acilir',
    'tilt-top': 'Vasistas alt',
    'tilt-bottom': 'Vasistas ust',
    'tilt-turn-left': 'Sol cift acilim',
    'tilt-turn-right': 'Sag cift acilim',
    'door-left': 'Sol kapi',
    'door-right': 'Sag kapi',
    'sliding-left': 'Surme sol',
    'sliding-right': 'Surme sag',
  };

  return labels[value] ?? value;
}

function insectScreenLabel(value: string): string {
  const labels: Record<string, string> = {
    fixed: 'Sabit',
    'sliding-horizontal': 'Surme sag/sol',
    'sliding-vertical': 'Surme yukari',
  };

  return labels[value] ?? value;
}

function buildJobMaterialRows(
  designs: DesignProject[],
  stockItems: StockItem[],
  rates: PriceEstimateRates,
): string {
  const totals = new Map<
    string,
    {
      label: string;
      requiredQuantity: number;
      availableQuantity: number;
      unit: StockItem['unit'];
      missingQuantity: number;
    }
  >();

  designs.forEach((design) => {
    calculateDesignStockNeeds(design, stockItems, rates).forEach((need) => {
      const key = `${need.type}:${need.unit}`;
      const existing = totals.get(key);

      if (existing) {
        existing.requiredQuantity += need.requiredQuantity;
        existing.missingQuantity = Math.max(0, existing.requiredQuantity - existing.availableQuantity);
        return;
      }

      totals.set(key, {
        label: need.type === 'pvc_profile' ? 'PVC profil' : need.label,
        requiredQuantity: need.requiredQuantity,
        availableQuantity: need.availableQuantity,
        missingQuantity: need.missingQuantity,
        unit: need.unit,
      });
    });
  });

  if (totals.size === 0) {
    return '<tr><td colspan="4">Malzeme ihtiyaci bulunamadi.</td></tr>';
  }

  return Array.from(totals.values())
    .map((item) => {
      const status =
        item.missingQuantity > 0
          ? `Eksik ${formatQuantityForPdf(item.missingQuantity, item.unit)}`
          : 'Yeterli';

      return `
        <tr>
          <td>${escapeHtml(item.label)}</td>
          <td>${formatQuantityForPdf(item.requiredQuantity, item.unit)}</td>
          <td>${formatQuantityForPdf(item.availableQuantity, item.unit)}</td>
          <td>${status}</td>
        </tr>
      `;
    })
    .join('');
}

function formatQuantityForPdf(value: number, unit: StockItem['unit']): string {
  return `${roundQuantityForPdf(value).toLocaleString('tr-TR', { maximumFractionDigits: 2 })} ${stockUnitLabels[unit]}`;
}

function formatAccessoryQuantity(value: number, unit: string): string {
  const labels: Record<string, string> = {
    PIECE: 'adet',
    METER: 'm',
    SET: 'set',
  };
  return `${roundQuantityForPdf(value).toLocaleString('tr-TR', { maximumFractionDigits: 2 })} ${labels[unit] ?? unit}`;
}

function formatStockQuantity(value: number | undefined, unit: string): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return '-';
  }

  const labels: Record<string, string> = {
    BAR: 'cubuk',
    PIECE: 'adet',
    METER: 'm',
    M2: 'm2',
    SHEET: 'plaka',
    SET: 'set',
    KG: 'kg',
    BOX: 'kutu',
  };
  return `${roundQuantityForPdf(value).toLocaleString('tr-TR', { maximumFractionDigits: 2 })} ${labels[unit] ?? unit}`;
}

function getStockAvailabilityLabel(status: string): string {
  const labels: Record<string, string> = {
    AVAILABLE: 'Yeterli',
    PARTIAL: 'Kismen yeterli',
    OUT_OF_STOCK: 'Stok yok',
    MISSING_INVENTORY_ITEM: 'Stok kaydi yok',
    UNIT_MISMATCH: 'Birim uyusmuyor',
    NOT_TRACKED: 'Takip edilmiyor',
    PURCHASE_TO_ORDER: 'Siparise gore',
  };
  return labels[status] ?? status;
}

function formatWorkshopCutRowAngle(row: WorkshopPdfData['cutRows'][number], partLabel: string): string {
  if (row.shapeLabel) {
    return row.shapeLabel;
  }

  const normalizedPart = partLabel.toLocaleLowerCase('tr-TR');
  const pair = formatAnglePair(row.horizontalAngle, row.verticalAngle);
  if (pair === '-') {
    return '-';
  }

  if (normalizedPart.includes('yatay') || normalizedPart.includes('egimli') || normalizedPart.includes('kemer')) {
    return `Sol/Sag ${pair}`;
  }

  if (normalizedPart.includes('dikey') || normalizedPart.includes('dik')) {
    return `Alt/Ust ${pair}`;
  }

  return pair;
}

function formatStockPlanCut(cut: WorkshopStockPlanCut): string {
  if (typeof cut === 'number') {
    return formatMm(cut);
  }

  const angle = cut.angleLabel ?? formatAnglePair(cut.angleStartDeg, cut.angleEndDeg);
  const label = [cut.partLabel, angle !== '-' ? angle : null].filter(Boolean).join('; ');
  return label ? `${formatMm(cut.lengthMm)} (${label})` : formatMm(cut.lengthMm);
}

function formatAnglePair(first: number | null | undefined, second: number | null | undefined): string {
  if (typeof first !== 'number' && typeof second !== 'number') {
    return '-';
  }

  return `${formatAngleValue(first)} / ${formatAngleValue(second)}`;
}

function formatAngleValue(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return '-';
  }

  return value.toLocaleString('tr-TR', { maximumFractionDigits: 1 });
}

function roundQuantityForPdf(value: number): number {
  return Math.round(value * 100) / 100;
}

function formatCurrency(value: number): string {
  return `${Math.round(value).toLocaleString('tr-TR')} TL`;
}

function formatOptionalMoney(value: number | undefined, currency = 'TRY'): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 'Eksik';
  }

  const suffix = currency === 'TRY' ? 'TL' : currency;
  return `${Math.round(value).toLocaleString('tr-TR')} ${suffix}`;
}

function formatMm(value: number | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return '-';
  }

  return `${value.toLocaleString('tr-TR', { maximumFractionDigits: 1 })} mm`;
}

function formatPlainMm(value: number | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return '';
  }

  return value.toLocaleString('tr-TR', { maximumFractionDigits: 1 });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

function mixHexForPdf(firstHex: string, secondHex: string, ratio: number): string {
  const first = parseHexForPdf(firstHex);
  const second = parseHexForPdf(secondHex);
  const safeRatio = Math.max(0, Math.min(1, ratio));

  return toHexForPdf({
    r: Math.round(first.r * (1 - safeRatio) + second.r * safeRatio),
    g: Math.round(first.g * (1 - safeRatio) + second.g * safeRatio),
    b: Math.round(first.b * (1 - safeRatio) + second.b * safeRatio),
  });
}

function parseHexForPdf(hexValue: string): { r: number; g: number; b: number } {
  const normalized = /^#[0-9a-fA-F]{6}$/.test(hexValue) ? hexValue.slice(1) : 'FFFFFF';

  return {
    r: Number.parseInt(normalized.slice(0, 2), 16),
    g: Number.parseInt(normalized.slice(2, 4), 16),
    b: Number.parseInt(normalized.slice(4, 6), 16),
  };
}

function toHexForPdf({ r, g, b }: { r: number; g: number; b: number }): string {
  return `#${[r, g, b].map((value) => value.toString(16).padStart(2, '0')).join('')}`;
}
