import { z } from 'zod';

import { DesignProject } from '../../designs/entities/DesignProject';
import type { FrameShape } from '../../designs/entities/FrameNode';
import { ProfileSystemSelection } from '../../designs/entities/ProfileSystemSelection';
import { DomainValidationError } from '../../designs/errors';
import { designProjectSchema } from '../../designs/schemas/designProjectSchema';
import { createIsoTimestamp } from '../../designs/utils/date';
import { isRollerShutterOnlyDesign } from '../../designs/utils/designProductType';
import { createId } from '../../designs/utils/id';
import {
  maxDesignMeasurementMm,
  maxDesignQuantity,
  minDesignMeasurementMm,
} from '../../../utils/inputValidation';
import { DesignTemplate } from '../entities/DesignTemplate';
import { cloneTemplateTree } from '../utils/cloneTemplateTree';

export type CreateDesignFromTemplateInput = {
  template: DesignTemplate;
  name: string;
  width: number;
  height: number;
  quantity: number;
  customerId?: string | null;
  jobName?: string | null;
  jobId?: string | null;
  profileSystem?: ProfileSystemSelection | null;
  rootShapeOverride?: FrameShape | undefined;
};

export const createDesignFromTemplateInputSchema = z.object({
  name: z.string().min(1, 'Tasarım adı zorunludur.'),
  width: z.number().min(minDesignMeasurementMm).max(maxDesignMeasurementMm),
  height: z.number().min(minDesignMeasurementMm).max(maxDesignMeasurementMm),
  quantity: z.number().int().min(1).max(maxDesignQuantity),
  customerId: z.string().min(1).nullable().optional(),
  jobName: z.string().nullable().optional(),
  jobId: z.string().min(1).nullable().optional(),
});

export function createDesignFromTemplate({
  template,
  name,
  width,
  height,
  quantity,
  customerId = null,
  jobName = null,
  jobId = null,
  profileSystem = null,
  rootShapeOverride,
}: CreateDesignFromTemplateInput): DesignProject {
  const now = createIsoTimestamp();
  const project: DesignProject = {
    id: createId(),
    name,
    customerId,
    templateId: template.id,
    width,
    height,
    quantity,
    jobStatus: 'draft',
    jobName,
    jobId,
    unit: 'mm',
    rootNode: cloneTemplateTree(template.rootNode),
    profileSystem,
    defaultGlass: null,
    accessories: [],
    notes: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    syncStatus: 'local',
    version: 1,
  };

  if (rootShapeOverride && project.rootNode.type === 'frame') {
    project.rootNode = {
      ...project.rootNode,
      shape: rootShapeOverride,
    };
  }

  if (isRollerShutterOnlyDesign(project) && project.rootNode.type === 'frame') {
    project.rootNode = {
      ...project.rootNode,
      rollerShutter: {
        ...project.rootNode.rollerShutter,
        enabled: true,
        height: Math.max(100, Math.min(800, height)),
        colorId: project.rootNode.rollerShutter?.colorId ?? 'white',
        colorName: project.rootNode.rollerShutter?.colorName ?? 'Beyaz',
        qualityId: project.rootNode.rollerShutter?.qualityId ?? 'standard',
        qualityName: project.rootNode.rollerShutter?.qualityName ?? 'Standart',
      },
    };
  }

  const parsed = designProjectSchema.safeParse(project);
  if (!parsed.success) {
    throw new DomainValidationError(
      'Design from template validation failed.',
      parsed.error.issues.map((issue) => issue.message),
    );
  }

  return parsed.data;
}
