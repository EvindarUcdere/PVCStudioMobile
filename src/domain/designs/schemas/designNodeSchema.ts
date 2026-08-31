import { z } from 'zod';

import { DesignNode } from '../entities/DesignNode';
import { PanelNode } from '../entities/PanelNode';
import { accessorySelectionSchema } from './accessorySelectionSchema';
import { glassSelectionSchema } from './glassSelectionSchema';

export const panelNodeSchema: z.ZodType<PanelNode> = z.object({
  id: z.string().min(1),
  type: z.literal('panel'),
  openingType: z.enum([
    'fixed',
    'open-left',
    'open-right',
    'tilt',
    'tilt-top',
    'tilt-bottom',
    'tilt-turn-left',
    'tilt-turn-right',
    'double-sash',
    'sliding-left',
    'sliding-right',
    'door-left',
    'door-right',
  ]),
  insectScreen: z.enum(['fixed', 'sliding-horizontal', 'sliding-vertical']).nullable().optional().default(null),
  glass: glassSelectionSchema.nullable(),
  accessories: z.array(accessorySelectionSchema),
  notes: z.string().nullable(),
});

const frameShapeSchema = z.union([
  z.enum(['rect', 'arch-top']),
  z.object({
    type: z.literal('arch-top'),
    archHeight: z.number().positive(),
  }),
  z.object({
    type: z.literal('triangle-top'),
    peakRatio: z.number().min(0.2).max(0.8).optional(),
  }),
  z.object({
    type: z.literal('gable-top'),
    peakRatio: z.number().min(0.2).max(0.8).optional(),
    shoulderRatio: z.number().min(0.15).max(0.6).optional(),
  }),
  z.object({
    type: z.literal('sloped-top'),
    highSide: z.enum(['left', 'right']).optional(),
    shoulderRatio: z.number().min(0.02).max(0.75).optional(),
  }),
]);

export const designNodeSchema: z.ZodType<DesignNode> = z.lazy(() => {
  const frameNodeSchema = z.object({
    id: z.string().min(1),
    type: z.literal('frame'),
    shape: frameShapeSchema.optional(),
    productType: z.enum(['standard', 'roller_shutter_only', 'glassless_production']).optional(),
    rollerShutter: z
      .object({
        enabled: z.boolean(),
        height: z.number().min(100).max(800),
        colorId: z.string().min(1).optional(),
        colorName: z.string().min(1).optional(),
        qualityId: z.string().min(1).optional(),
        qualityName: z.string().min(1).optional(),
      })
      .nullable()
      .optional(),
    child: designNodeSchema,
  });

  const splitNodeSchema = z.object({
    id: z.string().min(1),
    type: z.literal('split'),
    direction: z.enum(['horizontal', 'vertical']),
    ratio: z.number().min(0.05).max(0.95),
    sizesMm: z.tuple([z.number().positive(), z.number().positive()]).optional(),
    first: designNodeSchema,
    second: designNodeSchema,
  });

  return z.union([frameNodeSchema, splitNodeSchema, panelNodeSchema]) as z.ZodType<DesignNode>;
});

export const frameNodeSchema = z.object({
  id: z.string().min(1),
  type: z.literal('frame'),
  shape: frameShapeSchema.optional(),
  productType: z.enum(['standard', 'roller_shutter_only', 'glassless_production']).optional(),
  rollerShutter: z
    .object({
      enabled: z.boolean(),
      height: z.number().min(100).max(800),
      colorId: z.string().min(1).optional(),
      colorName: z.string().min(1).optional(),
      qualityId: z.string().min(1).optional(),
      qualityName: z.string().min(1).optional(),
    })
    .nullable()
    .optional(),
  child: designNodeSchema,
});

export const splitNodeSchema = z.object({
  id: z.string().min(1),
  type: z.literal('split'),
  direction: z.enum(['horizontal', 'vertical']),
  ratio: z.number().min(0.05).max(0.95),
  sizesMm: z.tuple([z.number().positive(), z.number().positive()]).optional(),
  first: designNodeSchema,
  second: designNodeSchema,
});
