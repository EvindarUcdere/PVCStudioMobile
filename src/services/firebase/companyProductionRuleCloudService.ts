import { collection, doc, getDoc, getDocs, serverTimestamp, setDoc } from 'firebase/firestore';

import { companyProductionRuleSchema } from '../../domain/production-calculation/productionProfileSystemSchema';
import { applyRuleVerificationTransition } from '../../domain/production-calculation/productionRuleVerification';
import {
  CompanyProductionRule,
  CompanyProductionRuleType,
  CutReferenceContext,
  ProductionProfileType,
} from '../../domain/production-calculation/types';
import { getCompanyProductionRuleScope } from '../../domain/production-calculation/ruleResolution';
import { logger } from '../logger';
import { ensureCompanyWorkspace, getCloudWorkspacePath } from './companyWorkspaceService';
import { isFirebasePermissionError } from './firebaseErrorUtils';
import { getFirebaseServices } from './firebaseConfig';
import { COMPANY_COLLECTIONS, FIRESTORE_ROOT_COLLECTIONS } from './firestoreSchema';

export type SaveCompanyProductionRuleInput = Omit<CompanyProductionRule, 'id' | 'createdAt' | 'updatedAt'> & {
  id?: string | undefined;
  createdAt?: string | undefined;
  updatedAt?: string | undefined;
};

export type FindCompanyProductionRuleInput = {
  companyId: string;
  productionProfileSystemId: string;
  ruleType?: CompanyProductionRuleType | undefined;
  resultProfileType?: ProductionProfileType | null | undefined;
  resultProfileId?: string | null | undefined;
  referenceContext?: CutReferenceContext | undefined;
};

export async function createCompanyProductionRule(
  input: SaveCompanyProductionRuleInput,
): Promise<CompanyProductionRule | null> {
  return saveCompanyProductionRule(input);
}

export async function updateCompanyProductionRule(
  input: SaveCompanyProductionRuleInput,
): Promise<CompanyProductionRule | null> {
  return saveCompanyProductionRule(input);
}

export async function archiveCompanyProductionRule(
  companyId: string,
  id: string,
): Promise<CompanyProductionRule | null> {
  const existing = await getCompanyProductionRule(companyId, id);
  if (!existing) {
    return null;
  }

  return saveCompanyProductionRule({
    ...existing,
    status: 'ARCHIVED',
  });
}

export async function getCompanyProductionRule(
  companyId: string,
  id: string,
): Promise<CompanyProductionRule | null> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();

  if (!services || !workspace || workspace.rootId !== companyId) {
    return null;
  }

  try {
    const snapshot = await getDoc(
      doc(services.firestore, FIRESTORE_ROOT_COLLECTIONS.companies, workspace.rootId, COMPANY_COLLECTIONS.productionRules, id),
    );
    return snapshot.exists() ? parseCompanyProductionRule(snapshot.data(), snapshot.id) : null;
  } catch (error) {
    if (isFirebasePermissionError(error)) {
      logger.info('Company production rule get skipped without permission', { companyId, id });
      return null;
    }

    logger.error('Company production rule get failed', error);
    return null;
  }
}

export async function listCompanyProductionRules(companyId: string): Promise<CompanyProductionRule[]> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();

  if (!services || !workspace || workspace.rootId !== companyId) {
    return [];
  }

  try {
    const snapshots = await getDocs(
      collection(services.firestore, FIRESTORE_ROOT_COLLECTIONS.companies, workspace.rootId, COMPANY_COLLECTIONS.productionRules),
    );
    return snapshots.docs
      .map((snapshot) => parseCompanyProductionRule(snapshot.data(), snapshot.id))
      .filter((rule): rule is CompanyProductionRule => rule !== null)
      .sort((first, second) => new Date(second.updatedAt).getTime() - new Date(first.updatedAt).getTime());
  } catch (error) {
    if (isFirebasePermissionError(error)) {
      logger.info('Company production rule list skipped without permission', { companyId });
      return [];
    }

    logger.error('Company production rule list failed', error);
    return [];
  }
}

export async function listCompanyProductionRulesBySystem(
  companyId: string,
  productionProfileSystemId: string,
): Promise<CompanyProductionRule[]> {
  const rules = await listCompanyProductionRules(companyId);
  return rules.filter((rule) => rule.productionProfileSystemId === productionProfileSystemId);
}

export async function findMatchingCompanyProductionRule(
  input: FindCompanyProductionRuleInput,
): Promise<CompanyProductionRule | null> {
  const rules = await listCompanyProductionRulesBySystem(input.companyId, input.productionProfileSystemId);
  return (
    rules
      .filter((rule) => rule.status === 'ACTIVE')
      .filter((rule) => !input.ruleType || rule.ruleType === input.ruleType)
      .filter((rule) => !input.resultProfileType || rule.resultProfileType === input.resultProfileType)
      .filter((rule) => !input.resultProfileId || rule.resultProfileId === input.resultProfileId)
      .filter((rule) => !input.referenceContext || rule.referenceContext === input.referenceContext)[0] ?? null
  );
}

async function saveCompanyProductionRule(
  input: SaveCompanyProductionRuleInput,
): Promise<CompanyProductionRule | null> {
  const services = getFirebaseServices();
  const workspace = await getCloudWorkspacePath();

  if (!services || !workspace || workspace.rootId !== input.companyId) {
    return null;
  }

  const now = new Date().toISOString();
  const candidate = companyProductionRuleSchema.parse({
    ...input,
    id: input.id ?? newCompanyProductionRuleId(),
    createdAt: input.createdAt ?? now,
    updatedAt: now,
  });

  try {
    const authorizedCompanyId = await ensureCompanyWorkspace();
    if (authorizedCompanyId !== workspace.rootId) {
      return null;
    }

    const existingRule = input.id ? await getCompanyProductionRule(candidate.companyId, input.id) : null;
    const activeDuplicate = await findActiveDuplicate(candidate);
    const previousRule = existingRule ?? activeDuplicate;
    const id = previousRule?.id ?? candidate.id;
    const createdAt = previousRule?.createdAt ?? candidate.createdAt;
    const saved = companyProductionRuleSchema.parse(
      applyRuleVerificationTransition({
        previous: previousRule,
        next: {
          ...candidate,
          id,
          createdAt,
          updatedAt: now,
        },
      }),
    );

    await setDoc(
      doc(
        services.firestore,
        FIRESTORE_ROOT_COLLECTIONS.companies,
        workspace.rootId,
        COMPANY_COLLECTIONS.productionRules,
        saved.id,
      ),
      {
        data: saved,
        companyId: saved.companyId,
        productionProfileSystemId: saved.productionProfileSystemId,
        ruleType: saved.ruleType,
        resultProfileType: saved.resultProfileType ?? null,
        resultProfileId: saved.resultProfileId ?? null,
        referenceContext: saved.referenceContext,
        targetContext: saved.targetContext ?? null,
        glazingBeadProfileId: saved.glazingBeadProfileId ?? null,
        sourceProfileType: saved.sourceProfileType ?? null,
        reinforcementProfileId: saved.reinforcementProfileId ?? null,
        reinforcementReferenceContext: saved.reinforcementReferenceContext ?? null,
        quantityRule: saved.quantityRule ?? null,
        accessoryTargetContext: saved.accessoryTargetContext ?? null,
        accessoryOpeningType: saved.accessoryOpeningType ?? null,
        accessoryId: saved.accessoryId ?? null,
        accessoryCategory: saved.accessoryCategory ?? null,
        accessoryUnit: saved.accessoryUnit ?? null,
        quantityCalculationType: saved.quantityCalculationType ?? null,
        status: saved.status,
        scopeKey: getCompanyProductionRuleScope(saved),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );

    return saved;
  } catch (error) {
    if (isFirebasePermissionError(error)) {
      logger.info('Company production rule save skipped without permission', {
        companyId: candidate.companyId,
        productionProfileSystemId: candidate.productionProfileSystemId,
        ruleType: candidate.ruleType,
      });
      return null;
    }

    logger.error('Company production rule save failed', error);
    return null;
  }
}

async function findActiveDuplicate(rule: CompanyProductionRule): Promise<CompanyProductionRule | null> {
  const rules = await listCompanyProductionRulesBySystem(rule.companyId, rule.productionProfileSystemId);
  const scope = getCompanyProductionRuleScope(rule);
  return rules.find((candidate) => candidate.status === 'ACTIVE' && getCompanyProductionRuleScope(candidate) === scope) ?? null;
}

function parseCompanyProductionRule(value: unknown, documentId: string): CompanyProductionRule | null {
  const document = value as { data?: unknown };
  const parsed = companyProductionRuleSchema.safeParse(document.data ?? value);
  if (!parsed.success) {
    logger.error('Company production rule document invalid', parsed.error, {
      action: 'company_production_rule_parse',
      entityId: documentId,
      entityType: 'companyProductionRule',
    });
    return null;
  }

  return parsed.data;
}

function newCompanyProductionRuleId(): string {
  return `production-rule-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}
