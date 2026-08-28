import { describe, expect, it } from 'vitest';

import { RepositoryError } from '../../../domain/designs/errors';
import { PaymentInstallment } from '../../../domain/payments/entities/PaymentPlan';
import { SavePaymentPlanInput } from '../PaymentRepository';
import { SqliteDatabaseLike } from '../SqliteDesignRepository';
import { SqlitePaymentRepository } from '../SqlitePaymentRepository';

type PaymentPlanRow = {
  id: string;
  quote_id: string;
  design_id: string;
  customer_name: string | null;
  total_amount: number;
  paid_now_amount: number;
  remaining_amount: number;
  installment_count: number;
  first_due_date: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

type PaymentInstallmentRow = {
  id: string;
  plan_id: string;
  quote_id: string;
  design_id: string;
  sequence: number;
  amount: number;
  due_date: string;
  paid_at: string | null;
  status: PaymentInstallment['status'];
  customer_name: string | null;
};

class InMemoryPaymentDatabase implements SqliteDatabaseLike {
  readonly plans = new Map<string, PaymentPlanRow>();
  readonly installments = new Map<string, PaymentInstallmentRow>();

  async execAsync(_sql: string): Promise<void> {}

  async runAsync(sql: string, params: unknown[] = []): Promise<unknown> {
    const normalized = sql.trim().toLowerCase();

    if (normalized.startsWith('insert or replace into payment_plans')) {
      const row: PaymentPlanRow = {
        id: String(params[0]),
        quote_id: String(params[1]),
        design_id: String(params[2]),
        customer_name: params[3] === null ? null : String(params[3]),
        total_amount: Number(params[4]),
        paid_now_amount: Number(params[5]),
        remaining_amount: Number(params[6]),
        installment_count: Number(params[7]),
        first_due_date: String(params[8]),
        notes: params[9] === null ? null : String(params[9]),
        created_at: String(params[10]),
        updated_at: String(params[11]),
      };
      this.plans.set(row.id, row);
    }

    if (normalized.startsWith('delete from payment_installments')) {
      const planId = String(params[0]);
      Array.from(this.installments.values())
        .filter((installment) => installment.plan_id === planId)
        .forEach((installment) => this.installments.delete(installment.id));
    }

    if (normalized.startsWith('insert into payment_installments')) {
      const row: PaymentInstallmentRow = {
        id: String(params[0]),
        plan_id: String(params[1]),
        quote_id: String(params[2]),
        design_id: String(params[3]),
        sequence: Number(params[4]),
        amount: Number(params[5]),
        due_date: String(params[6]),
        paid_at: params[7] === null ? null : String(params[7]),
        status: params[8] as PaymentInstallment['status'],
        customer_name: params[9] === null ? null : String(params[9]),
      };
      this.installments.set(row.id, row);
    }

    if (normalized.startsWith('update payment_installments set status')) {
      const id = String(params[2]);
      const existing = this.installments.get(id);
      if (existing) {
        this.installments.set(id, {
          ...existing,
          status: params[0] as PaymentInstallment['status'],
          paid_at: String(params[1]),
        });
      }
    }

    if (normalized.startsWith('update payment_installments set due_date')) {
      const id = String(params[1]);
      const existing = this.installments.get(id);
      if (existing) {
        this.installments.set(id, {
          ...existing,
          due_date: String(params[0]),
        });
      }
    }

    return {};
  }

  async getFirstAsync<T>(sql: string, params: unknown[] = []): Promise<T | null> {
    const normalized = sql.trim().toLowerCase();

    if (normalized.includes('from payment_plans') && normalized.includes('where quote_id = ?')) {
      const quoteId = String(params[0]);
      return (Array.from(this.plans.values()).find((plan) => plan.quote_id === quoteId) as T | undefined) ?? null;
    }

    if (normalized.includes('from payment_installments') && normalized.includes('where id = ?')) {
      return (this.installments.get(String(params[0])) as T | undefined) ?? null;
    }

    return null;
  }

  async getAllAsync<T>(sql: string, params: unknown[] = []): Promise<T[]> {
    const normalized = sql.trim().toLowerCase();

    if (normalized.includes('from payment_installments') && normalized.includes('where plan_id = ?')) {
      const planId = String(params[0]);
      return Array.from(this.installments.values())
        .filter((installment) => installment.plan_id === planId)
        .sort((left, right) => left.sequence - right.sequence) as T[];
    }

    if (normalized.includes('from payment_installments')) {
      return Array.from(this.installments.values()) as T[];
    }

    if (normalized.includes('from payment_plans')) {
      return Array.from(this.plans.values()) as T[];
    }

    return [];
  }
}

describe('SqlitePaymentRepository', () => {
  it('splits the remaining amount into exact installments and keeps month-end dates valid', async () => {
    const repository = new SqlitePaymentRepository(new InMemoryPaymentDatabase());

    const plan = await repository.savePlan(createPaymentPlanInput({
      totalAmount: 1200,
      paidNowAmount: 200,
      installmentCount: 3,
      firstDueDate: '2026-01-31',
    }));
    const installments = await repository.listInstallmentsByPlan(plan.id);

    expect(plan.remainingAmount).toBe(1000);
    expect(installments).toHaveLength(3);
    expect(installments.map((installment) => installment.amount)).toEqual([333.33, 333.33, 333.34]);
    expect(installments.reduce((sum, installment) => sum + installment.amount, 0)).toBe(1000);
    expect(installments.map((installment) => installment.dueDate)).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
    ]);
  });

  it('rejects installment plans that are already fully paid by the down payment', async () => {
    const repository = new SqlitePaymentRepository(new InMemoryPaymentDatabase());

    await expect(repository.savePlan(createPaymentPlanInput({
      totalAmount: 1200,
      paidNowAmount: 1200,
      installmentCount: 2,
    }))).rejects.toBeInstanceOf(RepositoryError);
  });
});

function createPaymentPlanInput(overrides: Partial<SavePaymentPlanInput> = {}): SavePaymentPlanInput {
  return {
    quoteId: overrides.quoteId ?? 'quote-1',
    designId: overrides.designId ?? 'design-1',
    customerName: overrides.customerName ?? 'Ali Usta',
    totalAmount: overrides.totalAmount ?? 1200,
    paidNowAmount: overrides.paidNowAmount ?? 1200,
    installmentCount: overrides.installmentCount ?? 0,
    firstDueDate: overrides.firstDueDate ?? '2026-01-31',
    notes: overrides.notes ?? null,
  };
}
