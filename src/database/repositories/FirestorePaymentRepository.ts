import {
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { z } from 'zod';

import { EntityNotFoundError, RepositoryError } from '../../domain/designs/errors';
import { createIsoTimestamp } from '../../domain/designs/utils/date';
import { createId } from '../../domain/designs/utils/id';
import { PaymentInstallment, PaymentPlan } from '../../domain/payments/entities/PaymentPlan';
import { ensureCompanyWorkspace, getCloudWorkspacePath } from '../../services/firebase/companyWorkspaceService';
import { getFirebaseServices } from '../../services/firebase/firebaseConfig';
import { COMPANY_COLLECTIONS } from '../../services/firebase/firestoreSchema';
import { maxMoneyAmount } from '../../utils/inputValidation';
import { PaymentRepository, SavePaymentPlanInput } from './PaymentRepository';

type CloudPaymentPlanDocument = {
  data: PaymentPlan;
  updatedAt: string;
};

type CloudPaymentInstallmentDocument = {
  data: PaymentInstallment;
  updatedAt: string;
};

const paymentPlanSchema: z.ZodType<PaymentPlan> = z.object({
  id: z.string().min(1),
  quoteId: z.string().min(1),
  designId: z.string().min(1),
  customerName: z.string().nullable(),
  totalAmount: z.number().positive(),
  paidNowAmount: z.number().min(0),
  remainingAmount: z.number().min(0),
  installmentCount: z.number().int().min(0),
  firstDueDate: z.string().min(1),
  notes: z.string().nullable(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

const paymentInstallmentSchema: z.ZodType<PaymentInstallment> = z.object({
  id: z.string().min(1),
  planId: z.string().min(1),
  quoteId: z.string().min(1),
  designId: z.string().min(1),
  sequence: z.number().int().positive(),
  amount: z.number().positive(),
  dueDate: z.string().min(1),
  paidAt: z.string().nullable(),
  status: z.enum(['pending', 'paid']),
  customerName: z.string().nullable(),
});

export class FirestorePaymentRepository implements PaymentRepository {
  async savePlan(input: SavePaymentPlanInput): Promise<PaymentPlan> {
    const services = getFirebaseServices();
    const workspace = await getCloudWorkspacePath();

    if (!services || !workspace) {
      throw new RepositoryError('Firebase company workspace is required for payment plans.');
    }

    if (
      hasInvalidPaymentPlanValues(input)
    ) {
      throw new RepositoryError('Payment plan values are invalid.');
    }

    const authorizedCompanyId = await ensureCompanyWorkspace();
    if (authorizedCompanyId !== workspace.rootId) {
      throw new RepositoryError('Payment plan workspace is not authorized.');
    }

    const existing = await this.getPlanByQuoteId(input.quoteId);
    const id = existing?.id ?? createId();
    const now = createIsoTimestamp();
    const remainingAmount = Math.max(0, input.totalAmount - input.paidNowAmount);
    const plan = paymentPlanSchema.parse({
      id,
      quoteId: input.quoteId,
      designId: input.designId,
      customerName: normalizeOptionalText(input.customerName),
      totalAmount: input.totalAmount,
      paidNowAmount: input.paidNowAmount,
      remainingAmount,
      installmentCount: input.installmentCount,
      firstDueDate: input.firstDueDate,
      notes: normalizeOptionalText(input.notes),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    });
    const oldInstallments = await this.listInstallmentsByPlan(id);
    const oldInstallmentBySequence = new Map(oldInstallments.map((installment) => [installment.sequence, installment]));
    const installments = buildInstallments({
      planId: id,
      quoteId: input.quoteId,
      designId: input.designId,
      customerName: normalizeOptionalText(input.customerName),
      remainingAmount,
      installmentCount: input.installmentCount,
      firstDueDate: input.firstDueDate,
    }).map((installment) =>
      paymentInstallmentSchema.parse(preserveInstallmentPayment(installment, oldInstallmentBySequence.get(installment.sequence))),
    );

    const batch = writeBatch(services.firestore);
    oldInstallments.forEach((installment) => {
      batch.delete(
        doc(services.firestore, workspace.rootCollection, workspace.rootId, COMPANY_COLLECTIONS.paymentInstallments, installment.id),
      );
    });
    batch.set(
      doc(services.firestore, workspace.rootCollection, workspace.rootId, COMPANY_COLLECTIONS.paymentPlans, id),
      {
        data: plan,
        updatedAt: plan.updatedAt,
        syncedAt: serverTimestamp(),
      },
      { merge: true },
    );
    installments.forEach((installment) => {
      batch.set(
        doc(services.firestore, workspace.rootCollection, workspace.rootId, COMPANY_COLLECTIONS.paymentInstallments, installment.id),
        {
          data: installment,
          updatedAt: now,
          syncedAt: serverTimestamp(),
        },
      );
    });
    await batch.commit();

    return plan;
  }

  async getPlanByQuoteId(quoteId: string): Promise<PaymentPlan | null> {
    const plans = await this.listPlans({ limit: 500 });
    return plans.find((plan) => plan.quoteId === quoteId) ?? null;
  }

  async listPlans(options: { limit?: number } = {}): Promise<PaymentPlan[]> {
    const services = getFirebaseServices();
    const workspace = await getCloudWorkspacePath();

    if (!services || !workspace) {
      throw new RepositoryError('Firebase company workspace is required for payment plans.');
    }

    const snapshots = await getDocs(
      collection(services.firestore, workspace.rootCollection, workspace.rootId, COMPANY_COLLECTIONS.paymentPlans),
    );
    const limit = options.limit ?? 100;

    return snapshots.docs
      .map((snapshot) => parseCloudPaymentPlan(snapshot.data()))
      .filter((plan): plan is PaymentPlan => plan !== null)
      .sort((first, second) => new Date(second.updatedAt).getTime() - new Date(first.updatedAt).getTime())
      .slice(0, limit);
  }

  async listInstallments(
    options: { status?: PaymentInstallment['status']; dueTo?: string; limit?: number } = {},
  ): Promise<PaymentInstallment[]> {
    const installments = await this.listAllInstallments();
    const limit = options.limit ?? 100;

    return installments
      .filter((installment) => !options.status || installment.status === options.status)
      .filter((installment) => !options.dueTo || installment.dueDate <= options.dueTo)
      .sort((first, second) => first.dueDate.localeCompare(second.dueDate))
      .slice(0, limit);
  }

  async listInstallmentsByPlan(planId: string): Promise<PaymentInstallment[]> {
    return (await this.listAllInstallments())
      .filter((installment) => installment.planId === planId)
      .sort((first, second) => first.sequence - second.sequence);
  }

  async updateInstallmentDueDate(id: string, dueDate: string): Promise<PaymentInstallment> {
    const existing = await this.getInstallmentById(id);
    if (!existing) {
      throw new EntityNotFoundError('PaymentInstallment', id);
    }

    return this.saveInstallment({
      ...existing,
      dueDate,
    });
  }

  async markInstallmentPaid(id: string, paidAt = new Date().toISOString()): Promise<PaymentInstallment> {
    const existing = await this.getInstallmentById(id);
    if (!existing) {
      throw new EntityNotFoundError('PaymentInstallment', id);
    }

    return this.saveInstallment({
      ...existing,
      paidAt,
      status: 'paid',
    });
  }

  private async listAllInstallments(): Promise<PaymentInstallment[]> {
    const services = getFirebaseServices();
    const workspace = await getCloudWorkspacePath();

    if (!services || !workspace) {
      throw new RepositoryError('Firebase company workspace is required for payment installments.');
    }

    const snapshots = await getDocs(
      collection(services.firestore, workspace.rootCollection, workspace.rootId, COMPANY_COLLECTIONS.paymentInstallments),
    );

    return snapshots.docs
      .map((snapshot) => parseCloudPaymentInstallment(snapshot.data()))
      .filter((installment): installment is PaymentInstallment => installment !== null);
  }

  private async getInstallmentById(id: string): Promise<PaymentInstallment | null> {
    const services = getFirebaseServices();
    const workspace = await getCloudWorkspacePath();

    if (!services || !workspace) {
      throw new RepositoryError('Firebase company workspace is required for payment installments.');
    }

    const snapshot = await getDoc(
      doc(services.firestore, workspace.rootCollection, workspace.rootId, COMPANY_COLLECTIONS.paymentInstallments, id),
    );

    return snapshot.exists() ? parseCloudPaymentInstallment(snapshot.data()) : null;
  }

  private async saveInstallment(installment: PaymentInstallment): Promise<PaymentInstallment> {
    const services = getFirebaseServices();
    const workspace = await getCloudWorkspacePath();

    if (!services || !workspace) {
      throw new RepositoryError('Firebase company workspace is required for payment installments.');
    }

    const parsed = paymentInstallmentSchema.parse(installment);
    await setDoc(
      doc(services.firestore, workspace.rootCollection, workspace.rootId, COMPANY_COLLECTIONS.paymentInstallments, parsed.id),
      {
        data: parsed,
        updatedAt: createIsoTimestamp(),
        syncedAt: serverTimestamp(),
      },
      { merge: true },
    );

    return parsed;
  }
}

function buildInstallments({
  planId,
  quoteId,
  designId,
  customerName,
  remainingAmount,
  installmentCount,
  firstDueDate,
}: {
  planId: string;
  quoteId: string;
  designId: string;
  customerName: string | null;
  remainingAmount: number;
  installmentCount: number;
  firstDueDate: string;
}): PaymentInstallment[] {
  if (installmentCount === 0) {
    return [];
  }

  const baseAmount = Math.floor((remainingAmount / installmentCount) * 100) / 100;
  let allocated = 0;

  return Array.from({ length: installmentCount }, (_, index) => {
    const isLast = index === installmentCount - 1;
    const amount = isLast ? Math.round((remainingAmount - allocated) * 100) / 100 : baseAmount;
    allocated += amount;
    return {
      id: createId(),
      planId,
      quoteId,
      designId,
      sequence: index + 1,
      amount,
      dueDate: addMonths(firstDueDate, index),
      paidAt: null,
      status: 'pending',
      customerName,
    };
  });
}

function addMonths(dateString: string, months: number): string {
  const parts = dateString.split('-').map(Number);
  const year = parts[0] ?? new Date().getFullYear();
  const month = parts[1] ?? 1;
  const day = parts[2] ?? 1;
  const targetMonthIndex = month - 1 + months;
  const targetYear = year + Math.floor(targetMonthIndex / 12);
  const normalizedMonthIndex = ((targetMonthIndex % 12) + 12) % 12;
  const lastDayOfTargetMonth = new Date(targetYear, normalizedMonthIndex + 1, 0).getDate();
  const date = new Date(targetYear, normalizedMonthIndex, Math.min(day, lastDayOfTargetMonth));
  return toDateInputValue(date);
}

function hasInvalidPaymentPlanValues(input: SavePaymentPlanInput): boolean {
  if (
    !Number.isFinite(input.totalAmount) ||
    !Number.isFinite(input.paidNowAmount) ||
    !Number.isInteger(input.installmentCount) ||
    input.totalAmount <= 0 ||
    input.totalAmount > maxMoneyAmount ||
    input.paidNowAmount < 0 ||
    input.paidNowAmount > maxMoneyAmount ||
    input.paidNowAmount > input.totalAmount ||
    input.installmentCount < 0 ||
    (input.installmentCount === 0 && input.paidNowAmount < input.totalAmount)
  ) {
    return true;
  }

  return input.installmentCount > 0 && input.paidNowAmount >= input.totalAmount;
}

function toDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseCloudPaymentPlan(value: unknown): PaymentPlan | null {
  const document = value as Partial<CloudPaymentPlanDocument>;
  const parsed = paymentPlanSchema.safeParse(document.data ?? value);
  return parsed.success ? parsed.data : null;
}

function parseCloudPaymentInstallment(value: unknown): PaymentInstallment | null {
  const document = value as Partial<CloudPaymentInstallmentDocument>;
  const parsed = paymentInstallmentSchema.safeParse(document.data ?? value);
  return parsed.success ? parsed.data : null;
}

function normalizeOptionalText(value: string | null | undefined): string | null {
  const normalized = value?.trim();
  return normalized ? normalized : null;
}

function preserveInstallmentPayment(
  next: PaymentInstallment,
  previous: PaymentInstallment | undefined,
): PaymentInstallment {
  if (!previous || previous.status !== 'paid' || previous.amount !== next.amount) {
    return next;
  }

  return {
    ...next,
    paidAt: previous.paidAt,
    status: 'paid',
  };
}
