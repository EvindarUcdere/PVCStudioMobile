import { createDesignFromTemplate } from '../../../domain/templates/factories/createDesignFromTemplate';
import { DesignRepository } from '../../../database/repositories/DesignRepository';
import { TemplateRepository } from '../../../database/repositories/TemplateRepository';
import { ProfileSystemSelection } from '../../../domain/designs/entities/ProfileSystemSelection';
import type { FrameShape } from '../../../domain/designs/entities/FrameNode';
import {
  getRollerShutterColorOption,
  getRollerShutterQualityOption,
} from '../../../domain/designs/rollerShutterOptions';

export type CreateDesignFromTemplateFormInput = {
  templateId: string;
  name: string;
  width: number;
  height: number;
  quantity: number;
  customerId?: string | null | undefined;
  jobName?: string | null | undefined;
  jobId?: string | null | undefined;
  profileSystem?: ProfileSystemSelection | null | undefined;
  rootShapeOverride?: FrameShape | undefined;
  rollerShutterColorId?: string | null | undefined;
  rollerShutterQualityId?: string | null | undefined;
};

export function createTemplateService(
  templateRepository: TemplateRepository,
  designRepository: DesignRepository,
) {
  return {
    async createDesign(input: CreateDesignFromTemplateFormInput) {
      const template = await templateRepository.getById(input.templateId);
      if (!template) {
        throw new Error('Template not found.');
      }

      const project = createDesignFromTemplate({
        template,
        name: input.name,
        width: input.width,
        height: input.height,
        quantity: input.quantity,
        customerId: input.customerId ?? null,
        jobName: input.jobName ?? null,
        jobId: input.jobId ?? null,
        profileSystem: input.profileSystem ?? null,
        rootShapeOverride: input.rootShapeOverride,
      });

      if (project.rootNode.type === 'frame' && project.rootNode.rollerShutter?.enabled) {
        const color = getRollerShutterColorOption(input.rollerShutterColorId);
        const quality = getRollerShutterQualityOption(input.rollerShutterQualityId);
        project.rootNode = {
          ...project.rootNode,
          rollerShutter: {
            ...project.rootNode.rollerShutter,
            colorId: color.id,
            colorName: color.name,
            qualityId: quality.id,
            qualityName: quality.name,
          },
        };
      }

      return designRepository.create(project);
    },
  };
}
