import { DesignProject } from '../../../domain/designs/entities/DesignProject';
import {
  calculateDesignPriceEstimate,
  PriceEstimateRates,
} from '../../../domain/designs/pricing/calculateDesignPriceEstimate';
import { CashTransaction } from '../../../domain/finance/entities/CashTransaction';
import { PaymentInstallment, PaymentPlan } from '../../../domain/payments/entities/PaymentPlan';
import { Quote } from '../../../domain/quotes/entities/Quote';

export type PaymentTracker = {
  plan: PaymentPlan;
  installments: PaymentInstallment[];
  paidAmount: number;
  pendingAmount: number;
  dueAmount: number;
  paidInstallmentCount: number;
  pendingInstallments: PaymentInstallment[];
  dueInstallments: PaymentInstallment[];
  nextInstallment: PaymentInstallment | null;
};

export type BusinessFinanceSummary = {
  totalSales: number;
  totalCollections: number;
  totalCost: number;
  expectedGrossProfit: number;
  remainingReceivable: number;
  manualExpenses: number;
};

export function buildBusinessFinanceSummary({
  designs,
  paymentTrackers,
  pricingRates,
  quotes,
  transactions,
}: {
  designs: DesignProject[];
  paymentTrackers: PaymentTracker[];
  pricingRates: PriceEstimateRates;
  quotes: Quote[];
  transactions: CashTransaction[];
}): BusinessFinanceSummary {
  const designById = new Map(designs.map((design) => [design.id, design]));
  const trackedQuoteIds = new Set(paymentTrackers.map((tracker) => tracker.plan.quoteId));
  const totalSalesFromPlans = paymentTrackers.reduce((total, tracker) => total + tracker.plan.totalAmount, 0);
  const totalSalesWithoutPlan = quotes
    .filter((quote) => !trackedQuoteIds.has(quote.id))
    .reduce((total, quote) => total + quote.total, 0);
  const totalSales = roundMoney(totalSalesFromPlans + totalSalesWithoutPlan);
  const totalCollections = roundMoney(
    paymentTrackers.reduce((total, tracker) => total + tracker.paidAmount, 0),
  );
  const totalCost = roundMoney(
    quotes.reduce((total, quote) => total + estimateQuoteMaterialCost(quote, designById, pricingRates), 0),
  );
  const manualExpenses = roundMoney(
    transactions
      .filter((transaction) => transaction.type === 'expense')
      .reduce((total, transaction) => total + transaction.amount, 0),
  );

  return {
    totalSales,
    totalCollections,
    totalCost,
    expectedGrossProfit: roundMoney(totalSales - totalCost),
    remainingReceivable: roundMoney(Math.max(0, totalSales - totalCollections)),
    manualExpenses,
  };
}

function estimateQuoteMaterialCost(
  quote: Quote,
  designById: Map<string, DesignProject>,
  pricingRates: PriceEstimateRates,
): number {
  const items = quote.items.length > 0 ? quote.items : [{
    id: `legacy-${quote.designId}`,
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
  }];

  return roundMoney(
    items.reduce((total, item) => {
      const design = designById.get(item.designId);
      if (!design) {
        return total;
      }

      const estimate = calculateDesignPriceEstimate(
        {
          ...design,
          quantity: item.quantity,
        },
        pricingRates,
      );
      return total + estimate.materialSubtotal;
    }, 0),
  );
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}
