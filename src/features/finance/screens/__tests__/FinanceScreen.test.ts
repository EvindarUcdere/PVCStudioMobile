import { describe, expect, it } from 'vitest';

import { createEmptyDesignProject } from '../../../../domain/designs/factories/createEmptyDesignProject';
import { calculateDesignPriceEstimate } from '../../../../domain/designs/pricing/calculateDesignPriceEstimate';
import { CashTransaction } from '../../../../domain/finance/entities/CashTransaction';
import { PaymentInstallment, PaymentPlan } from '../../../../domain/payments/entities/PaymentPlan';
import { Quote } from '../../../../domain/quotes/entities/Quote';
import {
  buildBusinessFinanceSummary,
  PaymentTracker,
} from '../../services/financeSummary';

describe('buildBusinessFinanceSummary', () => {
  it('counts only paid cash and paid installments as collections while keeping sales and cost separate', () => {
    const design = createEmptyDesignProject({
      name: 'Salon pencere',
      width: 1200,
      height: 1500,
      quantity: 2,
    });
    const estimate = calculateDesignPriceEstimate(design);
    const quote: Quote = {
      id: 'quote-1',
      designId: design.id,
      jobId: 'job-1',
      customerId: 'customer-1',
      designName: design.name,
      customerName: 'Yildiz PVC',
      customerPhone: null,
      note: null,
      status: 'accepted',
      items: [
        {
          id: 'quote-item-1',
          designId: design.id,
          designName: design.name,
          width: design.width,
          height: design.height,
          quantity: design.quantity,
          profileSystemName: 'Standart 70 mm',
          colorName: 'Beyaz',
          glassTypeName: 'Cift cam',
          unitTotal: estimate.unitTotal,
          lineTotal: estimate.total,
        },
      ],
      subtotal: estimate.total,
      discountTotal: 0,
      width: design.width,
      height: design.height,
      quantity: design.quantity,
      profileSystemName: 'Standart 70 mm',
      colorName: 'Beyaz',
      glassTypeName: 'Cift cam',
      unitTotal: estimate.unitTotal,
      total: estimate.total,
      message: '',
      createdAt: '2026-09-07T00:00:00.000Z',
      updatedAt: '2026-09-07T00:00:00.000Z',
    };
    const plan: PaymentPlan = {
      id: 'plan-1',
      quoteId: quote.id,
      designId: design.id,
      customerName: quote.customerName,
      totalAmount: quote.total,
      paidNowAmount: 5000,
      remainingAmount: quote.total - 5000,
      installmentCount: 3,
      firstDueDate: '2026-10-01',
      notes: null,
      createdAt: '2026-09-07T00:00:00.000Z',
      updatedAt: '2026-09-07T00:00:00.000Z',
    };
    const installments: PaymentInstallment[] = [
      installment(plan, 1, 2000, 'paid'),
      installment(plan, 2, 2000, 'pending'),
      installment(plan, 3, plan.remainingAmount - 4000, 'pending'),
    ];
    const tracker: PaymentTracker = {
      plan,
      installments,
      paidAmount: plan.paidNowAmount + installments[0]!.amount,
      pendingAmount: plan.remainingAmount - installments[0]!.amount,
      dueAmount: 0,
      paidInstallmentCount: 1,
      pendingInstallments: installments.slice(1),
      dueInstallments: [],
      nextInstallment: installments[1]!,
    };
    const transactions: CashTransaction[] = [
      transaction('expense', 1250),
      transaction('income', 9999),
    ];

    const summary = buildBusinessFinanceSummary({
      designs: [design],
      paymentTrackers: [tracker],
      pricingRates: estimate.rates,
      quotes: [quote],
      transactions,
    });

    expect(summary.totalSales).toBe(quote.total);
    expect(summary.totalCollections).toBe(7000);
    expect(summary.totalCost).toBe(estimate.materialSubtotal);
    expect(summary.expectedGrossProfit).toBe(roundMoney(quote.total - estimate.materialSubtotal));
    expect(summary.remainingReceivable).toBe(roundMoney(quote.total - 7000));
    expect(summary.manualExpenses).toBe(1250);
  });
});

function installment(
  plan: PaymentPlan,
  sequence: number,
  amount: number,
  status: PaymentInstallment['status'],
): PaymentInstallment {
  return {
    id: `installment-${sequence}`,
    planId: plan.id,
    quoteId: plan.quoteId,
    designId: plan.designId,
    sequence,
    amount,
    dueDate: `2026-1${sequence}-01`,
    paidAt: status === 'paid' ? '2026-09-07T00:00:00.000Z' : null,
    status,
    customerName: plan.customerName,
  };
}

function transaction(type: CashTransaction['type'], amount: number): CashTransaction {
  return {
    id: `${type}-${amount}`,
    type,
    category: type === 'income' ? 'job_payment' : 'material',
    title: type === 'income' ? 'Odeme' : 'Malzeme',
    amount,
    transactionDate: '2026-09-07',
    customerId: null,
    designId: null,
    notes: null,
    createdAt: '2026-09-07T00:00:00.000Z',
    updatedAt: '2026-09-07T00:00:00.000Z',
    syncStatus: 'local',
    version: 1,
  };
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}
