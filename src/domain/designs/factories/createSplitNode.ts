import { DesignNode } from '../entities/DesignNode';
import { SplitNode } from '../entities/SplitNode';
import { SplitDirection } from '../enums/SplitDirection';
import { createId } from '../utils/id';

type CreateSplitNodeInput = {
  direction: SplitDirection;
  first: DesignNode;
  second: DesignNode;
  ratio?: number;
  sizesMm?: [number, number] | undefined;
};

export function createSplitNode({
  direction,
  first,
  second,
  ratio = 0.5,
  sizesMm,
}: CreateSplitNodeInput): SplitNode {
  return {
    id: createId(),
    type: 'split',
    direction,
    ratio,
    ...(sizesMm ? { sizesMm } : {}),
    first,
    second,
  };
}
