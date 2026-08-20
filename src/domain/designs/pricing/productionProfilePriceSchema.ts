import { z } from 'zod';

import {
  ProductionProfilePrice,
  ProductionProfilePricingPolicy,
} from './productionProfilePricing';

export const currencyCodeSchema = z.enum(['TRY', 'EUR', 'USD']);

export const productionProfilePricingUnitSchema = z.enum(['PER_METER', 'PER_BAR']);

export const productionProfilePricingMethodSchema = z.enum(['USED_LENGTH', 'REQUIRED_BARS']);

export const productionProfilePriceStatusSchema = z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']);

export const productionProfilePriceSchema: z.ZodType<ProductionProfilePrice> = z.object({
  id: z.string().min(1),
  companyId: z.string().min(1),
  productionProfileSystemId: z.string().min(1),
  profileId: z.string().min(1).nullable().optional(),
  color: z.string().min(1).nullable().optional(),
  variant: z.string().min(1).nullable().optional(),
  pricingUnit: productionProfilePricingUnitSchema,
  purchasePrice: z.number().nonnegative().nullable().optional(),
  salePrice: z.number().nonnegative().nullable().optional(),
  currency: currencyCodeSchema,
  validFrom: z.string().min(1),
  validTo: z.string().min(1).nullable().optional(),
  status: productionProfilePriceStatusSchema,
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export const productionProfilePricingPolicySchema: z.ZodType<ProductionProfilePricingPolicy> = z.object({
  pricingMethod: productionProfilePricingMethodSchema,
  billKerfLossToCustomer: z.boolean(),
  markupPercent: z.number().nonnegative().nullable().optional(),
});
