import { DesignMaterialSummary } from '../designs/measurement/calculateDesignMaterialSummary';
import { AccessoryBomTarget, mapOpeningTypeToAccessoryContext } from './accessoryCalculation';
import { AccessoryTargetContext, CompanyProductionRule } from './types';

export function createAccessoryTargetsFromMaterialSummary(
  materialSummary: Pick<DesignMaterialSummary, 'panels'>,
  rules: CompanyProductionRule[] = [],
): AccessoryBomTarget[] {
  const ruledContexts = new Set(rules.map((rule) => rule.accessoryTargetContext).filter(Boolean));
  return materialSummary.panels.flatMap((panel) => {
    const contexts = getAccessoryContextsForOpening(panel.openingType).filter(
      (context) => ruledContexts.size === 0 || ruledContexts.has(context),
    );
    return contexts.map((context) => ({
      targetId: `${panel.panelId}:${context}`,
      context,
      openingType: panel.openingType,
      widthMm: panel.panelWidth,
      heightMm: panel.panelHeight,
      lengthMm: panel.panelHeight,
    }));
  });
}

function getAccessoryContextsForOpening(openingType: string): AccessoryTargetContext[] {
  const primary = mapOpeningTypeToAccessoryContext(openingType);

  if (primary === 'DOOR') {
    return ['DOOR', 'DOOR_SASH'];
  }

  if (primary === 'TURN_SASH') {
    return ['TURN_SASH', 'SASH'];
  }

  if (primary === 'TILT_SASH') {
    return ['TILT_SASH', 'SASH'];
  }

  if (primary === 'TILT_AND_TURN_SASH') {
    return ['TILT_AND_TURN_SASH', 'SASH'];
  }

  if (primary === 'SLIDING_SASH') {
    return ['SLIDING_SASH', 'SASH'];
  }

  if (primary === 'FIXED_WINDOW') {
    return ['FIXED_WINDOW'];
  }

  return primary === 'OTHER' ? [] : [primary];
}
