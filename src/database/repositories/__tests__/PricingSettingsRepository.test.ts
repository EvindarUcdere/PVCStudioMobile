import { describe, expect, it, vi } from 'vitest';

import { defaultPriceEstimateRates } from '../../../domain/designs/pricing/calculateDesignPriceEstimate';
import { maxMoneyAmount } from '../../../utils/inputValidation';
import { normalizePricingSettings } from '../PricingSettingsRepository';

vi.mock('expo-sqlite', () => ({
  openDatabaseAsync: vi.fn(),
}));

describe('normalizePricingSettings', () => {
  it('keeps valid material prices, service rate and multipliers', () => {
    const settings = normalizePricingSettings({
      ...defaultPriceEstimateRates,
      profileMeterPrice: 500,
      glassSquareMeterPrice: 900,
      serviceLaborRate: 18,
      customColorMultiplier: 1.25,
    });

    expect(settings.profileMeterPrice).toBe(500);
    expect(settings.glassSquareMeterPrice).toBe(900);
    expect(settings.serviceLaborRate).toBe(18);
    expect(settings.customColorMultiplier).toBe(1.25);
  });

  it('rejects unsafe zero multipliers and oversized money values', () => {
    const settings = normalizePricingSettings({
      ...defaultPriceEstimateRates,
      profileMeterPrice: maxMoneyAmount + 1,
      customColorMultiplier: 0,
    });

    expect(settings.profileMeterPrice).toBe(defaultPriceEstimateRates.profileMeterPrice);
    expect(settings.customColorMultiplier).toBe(defaultPriceEstimateRates.customColorMultiplier);
  });
});
