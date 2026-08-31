import { Fragment, memo, ReactNode, useMemo } from 'react';
import Svg, { ClipPath, Defs, G, Line, Path, Rect } from 'react-native-svg';

import { DesignNode } from '../../../domain/designs/entities/DesignNode';
import {
  getArchHeight,
  getGableShoulderRatio,
  getSlopedHighSide,
  getSlopedShoulderRatio,
  getTrianglePeakRatio,
  isArchTopFrame,
  isGableTopFrame,
  isSlopedTopFrame,
  isTriangleTopFrame,
} from '../../../domain/designs/utils/frameShape';
import { colors } from '../../../theme';
import { calculateNodeLayout, PanelLayout } from '../utils/calculateNodeLayout';

type TemplatePreviewProps = {
  rootNode: DesignNode;
  aspectRatio: number;
  designHeight?: number;
  profileColorHex?: string;
  compact?: boolean;
};

const viewBoxWidth = 240;
const padding = 10;

function getFramePath(x: number, y: number, width: number, height: number, archHeight: number): string {
  const safeArchHeight = Math.min(height * 0.46, width / 2, Math.max(14, archHeight));
  const bodyTop = y + safeArchHeight;
  const centerX = x + width / 2;

  return [
    `M ${x} ${y + height}`,
    `L ${x} ${bodyTop}`,
    `C ${x} ${y + safeArchHeight * 0.45} ${x + width * 0.24} ${y} ${centerX} ${y}`,
    `C ${x + width * 0.76} ${y} ${x + width} ${y + safeArchHeight * 0.45} ${x + width} ${bodyTop}`,
    `L ${x + width} ${y + height}`,
    'Z',
  ].join(' ');
}

function getInsetFramePath(
  x: number,
  y: number,
  width: number,
  height: number,
  archHeight: number,
  inset: number,
): string {
  return getFramePath(
    x + inset,
    y + inset,
    Math.max(1, width - inset * 2),
    Math.max(1, height - inset * 2),
    Math.max(14, archHeight - inset),
  );
}

function getTriangleFramePath(
  x: number,
  y: number,
  width: number,
  height: number,
  peakRatio = 0.5,
): string {
  const peakX = x + width * Math.min(0.8, Math.max(0.2, peakRatio));

  return [`M ${x} ${y + height}`, `L ${peakX} ${y}`, `L ${x + width} ${y + height}`, 'Z'].join(' ');
}

function getGableFramePath(
  x: number,
  y: number,
  width: number,
  height: number,
  peakRatio = 0.5,
  shoulderRatio = 0.34,
): string {
  const peakX = x + width * Math.min(0.8, Math.max(0.2, peakRatio));
  const shoulderY = y + height * Math.min(0.6, Math.max(0.15, shoulderRatio));

  return [
    `M ${x} ${y + height}`,
    `L ${x} ${shoulderY}`,
    `L ${peakX} ${y}`,
    `L ${x + width} ${shoulderY}`,
    `L ${x + width} ${y + height}`,
    'Z',
  ].join(' ');
}

function getSlopedTopFramePath(
  x: number,
  y: number,
  width: number,
  height: number,
  highSide: 'left' | 'right' = 'left',
  shoulderRatio = 0.24,
): string {
  return previewPolygonToPath(getSlopedTopPoints(x, y, width, height, highSide, shoulderRatio));
}

function getInsetSlopedTopFramePath(
  x: number,
  y: number,
  width: number,
  height: number,
  highSide: 'left' | 'right',
  shoulderRatio: number,
  inset: number,
): string {
  const outer = getSlopedTopPoints(x, y, width, height, highSide, shoulderRatio);
  const centroid = getPreviewPolygonCentroid(outer);
  return previewPolygonToPath(
    outer.map((point) => movePreviewPointToward(point, centroid, inset)),
  );
}

function getSlopedTopPoints(
  x: number,
  y: number,
  width: number,
  height: number,
  highSide: 'left' | 'right',
  shoulderRatio: number,
): PreviewPoint[] {
  const drop = height * Math.min(0.75, Math.max(0.02, shoulderRatio));

  if (highSide === 'right') {
    return [
      { x, y: y + drop },
      { x: x + width, y },
      { x: x + width, y: y + height },
      { x, y: y + height },
    ];
  }

  return [
    { x, y },
    { x: x + width, y: y + drop },
    { x: x + width, y: y + height },
    { x, y: y + height },
  ];
}

function getInsetTriangleFramePath(
  x: number,
  y: number,
  width: number,
  height: number,
  peakRatio: number,
  inset: number,
): string {
  return previewPolygonToPath(getInsetTrianglePoints(x, y, width, height, peakRatio, inset));
}

type PreviewPoint = {
  x: number;
  y: number;
};

type PreviewOffsetLine = {
  a: number;
  b: number;
  c: number;
};

function getInsetTrianglePoints(
  x: number,
  y: number,
  width: number,
  height: number,
  peakRatio: number,
  inset: number,
): PreviewPoint[] {
  const outer = [
    { x, y: y + height },
    { x: x + width * Math.min(0.8, Math.max(0.2, peakRatio)), y },
    { x: x + width, y: y + height },
  ];
  const centroid = {
    x: outer.reduce((sum, point) => sum + point.x, 0) / outer.length,
    y: outer.reduce((sum, point) => sum + point.y, 0) / outer.length,
  };
  const lines = outer.map((point, index) =>
    offsetPreviewLineTowardPoint(point, outer[(index + 1) % outer.length]!, centroid, inset),
  );

  return lines.map((line, index) => intersectPreviewLines(line, lines[(index + lines.length - 1) % lines.length]!));
}

function offsetPreviewLineTowardPoint(
  start: PreviewPoint,
  end: PreviewPoint,
  target: PreviewPoint,
  distance: number,
): PreviewOffsetLine {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.max(1, Math.sqrt(dx * dx + dy * dy));
  const a = dy / length;
  const b = -dx / length;
  const c = -(a * start.x + b * start.y);
  const targetSide = a * target.x + b * target.y + c;

  return { a, b, c: c + Math.sign(targetSide || 1) * distance };
}

function intersectPreviewLines(first: PreviewOffsetLine, second: PreviewOffsetLine): PreviewPoint {
  const determinant = first.a * second.b - second.a * first.b;

  if (Math.abs(determinant) < 0.001) {
    return { x: 0, y: 0 };
  }

  return {
    x: (first.b * second.c - second.b * first.c) / determinant,
    y: (first.c * second.a - second.c * first.a) / determinant,
  };
}

function previewPolygonToPath(points: PreviewPoint[]): string {
  return points
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`)
    .concat('Z')
    .join(' ');
}

function getPreviewPolygonCentroid(points: PreviewPoint[]): PreviewPoint {
  const totals = points.reduce(
    (current, point) => ({ x: current.x + point.x, y: current.y + point.y }),
    { x: 0, y: 0 },
  );

  return {
    x: totals.x / Math.max(1, points.length),
    y: totals.y / Math.max(1, points.length),
  };
}

function movePreviewPointToward(
  point: PreviewPoint,
  target: PreviewPoint,
  distance: number,
): PreviewPoint {
  const dx = target.x - point.x;
  const dy = target.y - point.y;
  const length = Math.max(1, Math.sqrt(dx * dx + dy * dy));

  return {
    x: point.x + (dx / length) * distance,
    y: point.y + (dy / length) * distance,
  };
}

function renderOpeningSymbol(panel: PanelLayout, compact: boolean): ReactNode {
  const stroke = colors.primary;
  const x1 = panel.x;
  const y1 = panel.y;
  const x2 = panel.x + panel.width;
  const y2 = panel.y + panel.height;
  const midX = panel.x + panel.width / 2;
  const midY = panel.y + panel.height / 2;

  if (panel.openingType === 'open-left' || panel.openingType === 'door-left') {
    return (
      <>
        <Line x1={x2} y1={y1} x2={x1} y2={midY} stroke={stroke} strokeWidth={1.8} />
        <Line x1={x2} y1={y2} x2={x1} y2={midY} stroke={stroke} strokeWidth={1.8} />
        {renderPreviewHandle(panel, 'right', compact)}
      </>
    );
  }

  if (panel.openingType === 'open-right' || panel.openingType === 'door-right') {
    return (
      <>
        <Line x1={x1} y1={y1} x2={x2} y2={midY} stroke={stroke} strokeWidth={1.8} />
        <Line x1={x1} y1={y2} x2={x2} y2={midY} stroke={stroke} strokeWidth={1.8} />
        {renderPreviewHandle(panel, 'left', compact)}
      </>
    );
  }

  if (panel.openingType === 'tilt' || panel.openingType === 'tilt-top') {
    return (
      <>
        <Path
          d={`M ${x1} ${y2} L ${midX} ${y1} L ${x2} ${y2}`}
          stroke={stroke}
          strokeWidth={1.8}
          fill="none"
        />
        {renderPreviewHandle(panel, 'bottom', compact)}
      </>
    );
  }

  if (panel.openingType === 'tilt-bottom') {
    return (
      <>
        <Path
          d={`M ${x1} ${y1} L ${midX} ${y2} L ${x2} ${y1}`}
          stroke={stroke}
          strokeWidth={1.8}
          fill="none"
        />
        {renderPreviewHandle(panel, 'top', compact)}
      </>
    );
  }

  if (panel.openingType === 'tilt-turn-left' || panel.openingType === 'tilt-turn-right') {
    return (
      <>
        {renderOpeningSymbol(
          {
            ...panel,
            openingType: panel.openingType.endsWith('left') ? 'open-left' : 'open-right',
          },
          compact,
        )}
        {renderPreviewTiltSymbol(panel)}
      </>
    );
  }

  if (panel.openingType === 'sliding-left' || panel.openingType === 'sliding-right') {
    const arrowStart = panel.openingType === 'sliding-left' ? x2 - 14 : x1 + 14;
    const arrowEnd = panel.openingType === 'sliding-left' ? x1 + 14 : x2 - 14;
    const head = panel.openingType === 'sliding-left' ? 6 : -6;
    return (
      <Path
        d={`M ${arrowStart} ${midY} L ${arrowEnd} ${midY} M ${arrowEnd + head} ${midY - 5} L ${arrowEnd} ${midY} L ${arrowEnd + head} ${midY + 5}`}
        stroke={stroke}
        strokeWidth={compact ? 1.6 : 2}
        fill="none"
      />
    );
  }

  if (panel.openingType === 'double-sash') {
    return <Line x1={midX} y1={y1} x2={midX} y2={y2} stroke={stroke} strokeWidth={1.5} />;
  }

  return null;
}

function renderPreviewTiltSymbol(panel: PanelLayout): ReactNode {
  const stroke = colors.primary;
  const x1 = panel.x;
  const y1 = panel.y;
  const x2 = panel.x + panel.width;
  const y2 = panel.y + panel.height;
  const midX = panel.x + panel.width / 2;

  return (
    <Path
      d={`M ${x1} ${y2} L ${midX} ${y1} L ${x2} ${y2}`}
      stroke={stroke}
      strokeWidth={1.8}
      fill="none"
    />
  );
}

function renderPreviewHandle(
  panel: PanelLayout,
  side: 'left' | 'right' | 'top' | 'bottom',
  compact: boolean,
): ReactNode {
  const handleLength = Math.max(compact ? 9 : 12, Math.min(compact ? 18 : 24, Math.min(panel.width, panel.height) * 0.24));
  const handleWidth = compact ? 3.5 : 4.5;
  const radius = handleWidth / 2;

  if (side === 'left') {
    return (
      <Rect
        x={panel.x + 7}
        y={panel.y + panel.height / 2 - handleLength / 2}
        width={handleWidth}
        height={handleLength}
        rx={radius}
        fill={colors.primary}
        stroke={colors.surface}
        strokeWidth={0.8}
      />
    );
  }

  if (side === 'right') {
    return (
      <Rect
        x={panel.x + panel.width - 7 - handleWidth}
        y={panel.y + panel.height / 2 - handleLength / 2}
        width={handleWidth}
        height={handleLength}
        rx={radius}
        fill={colors.primary}
        stroke={colors.surface}
        strokeWidth={0.8}
      />
    );
  }

  if (side === 'top') {
    return (
      <Rect
        x={panel.x + panel.width / 2 - handleLength / 2}
        y={panel.y + 7}
        width={handleLength}
        height={handleWidth}
        rx={radius}
        fill={colors.primary}
        stroke={colors.surface}
        strokeWidth={0.8}
      />
    );
  }

  return (
    <Rect
      x={panel.x + panel.width / 2 - handleLength / 2}
      y={panel.y + panel.height - 7 - handleWidth}
      width={handleLength}
      height={handleWidth}
      rx={radius}
      fill={colors.primary}
      stroke={colors.surface}
      strokeWidth={0.8}
    />
  );
}

export const TemplatePreview = memo(function TemplatePreview({
  rootNode,
  aspectRatio,
  designHeight,
  profileColorHex = '#FFFFFF',
  compact = false,
}: TemplatePreviewProps) {
  const viewBoxHeight = Math.max(90, viewBoxWidth / aspectRatio);
  const frameIsArch = rootNode.type === 'frame' && isArchTopFrame(rootNode);
  const frameIsTriangle = rootNode.type === 'frame' && isTriangleTopFrame(rootNode);
  const frameIsGable = rootNode.type === 'frame' && isGableTopFrame(rootNode);
  const frameIsSloped = rootNode.type === 'frame' && isSlopedTopFrame(rootNode);
  const archHeight =
    frameIsArch && rootNode.type === 'frame'
      ? getArchHeight(rootNode, designHeight ?? viewBoxHeight) *
        (viewBoxHeight / Math.max(designHeight ?? viewBoxHeight, 1))
      : 0;
  const trianglePeakRatio = rootNode.type === 'frame' ? getTrianglePeakRatio(rootNode) : 0.5;
  const gableShoulderRatio = rootNode.type === 'frame' ? getGableShoulderRatio(rootNode) : 0.34;
  const slopedHighSide = rootNode.type === 'frame' ? getSlopedHighSide(rootNode) : 'left';
  const slopedShoulderRatio = rootNode.type === 'frame' ? getSlopedShoulderRatio(rootNode) : 0.24;
  const framePath = frameIsTriangle
    ? getTriangleFramePath(
        padding,
        padding,
        viewBoxWidth - padding * 2,
        viewBoxHeight - padding * 2,
        trianglePeakRatio,
      )
    : frameIsGable
      ? getGableFramePath(
          padding,
          padding,
          viewBoxWidth - padding * 2,
          viewBoxHeight - padding * 2,
          trianglePeakRatio,
          gableShoulderRatio,
        )
      : frameIsSloped
        ? getSlopedTopFramePath(
            padding,
            padding,
            viewBoxWidth - padding * 2,
            viewBoxHeight - padding * 2,
            slopedHighSide,
            slopedShoulderRatio,
          )
    : getFramePath(
        padding,
        padding,
        viewBoxWidth - padding * 2,
        viewBoxHeight - padding * 2,
        archHeight,
      );
  const profilePalette = getProfilePalette(profileColorHex);
  const frameInset = compact ? 6 : 8;
  const shutterHeight =
    rootNode.type === 'frame' && rootNode.rollerShutter?.enabled
      ? Math.min(
          (viewBoxHeight - padding * 2) * 0.34,
          Math.max(
            12,
            rootNode.rollerShutter.height *
              (viewBoxHeight / Math.max(designHeight ?? viewBoxHeight, 1)),
          ),
        )
      : 0;
  const innerFramePath = frameIsTriangle
    ? getInsetTriangleFramePath(
        padding,
        padding,
        viewBoxWidth - padding * 2,
        viewBoxHeight - padding * 2,
        trianglePeakRatio,
        frameInset,
      )
    : frameIsGable
      ? getGableFramePath(
          padding + frameInset,
          padding + frameInset,
          Math.max(1, viewBoxWidth - padding * 2 - frameInset * 2),
          Math.max(1, viewBoxHeight - padding * 2 - frameInset * 2),
          trianglePeakRatio,
          gableShoulderRatio,
        )
      : frameIsSloped
        ? getInsetSlopedTopFramePath(
            padding,
            padding,
            viewBoxWidth - padding * 2,
            viewBoxHeight - padding * 2,
            slopedHighSide,
            slopedShoulderRatio,
            frameInset,
          )
    : getInsetFramePath(
        padding,
        padding,
        viewBoxWidth - padding * 2,
        viewBoxHeight - padding * 2,
        archHeight,
        frameInset,
      );
  const panels = useMemo(
    () =>
      calculateNodeLayout(rootNode, {
        x: padding,
        y: padding,
        width: viewBoxWidth - padding * 2,
        height: viewBoxHeight - padding * 2,
      }),
    [rootNode, viewBoxHeight],
  );
  const isSingleTrianglePanel = frameIsTriangle && panels.length === 1;
  const isSingleSlopedPanel = frameIsSloped && panels.length === 1;
  const shutterOnly = rootNode.type === 'frame' && rootNode.productType === 'roller_shutter_only';
  const glasslessProduction = rootNode.type === 'frame' && rootNode.productType === 'glassless_production';

  if (shutterOnly) {
    return (
      <Svg width="100%" height="100%" viewBox={`0 0 ${viewBoxWidth} ${viewBoxHeight}`}>
        <PreviewRollerShutterSample
          x={padding}
          y={padding}
          width={viewBoxWidth - padding * 2}
          height={viewBoxHeight - padding * 2}
          profilePalette={profilePalette}
        />
      </Svg>
    );
  }

  return (
    <Svg width="100%" height="100%" viewBox={`0 0 ${viewBoxWidth} ${viewBoxHeight}`}>
      {frameIsArch || frameIsTriangle || frameIsGable || frameIsSloped ? (
        <Path d={framePath} fill={colors.surface} stroke={colors.textPrimary} strokeWidth={2.4} />
      ) : (
        <Rect
          x={padding}
          y={padding}
          width={viewBoxWidth - padding * 2}
          height={viewBoxHeight - padding * 2}
          fill={colors.surface}
          stroke={colors.textPrimary}
          strokeWidth={2.4}
        />
      )}
      {frameIsArch || frameIsTriangle || frameIsGable || frameIsSloped ? (
        <Defs>
          <ClipPath id="templateFrameClip">
            <Path d={innerFramePath} />
          </ClipPath>
        </Defs>
      ) : null}
      {frameIsArch || frameIsTriangle || frameIsGable || frameIsSloped ? (
        <Path
          d={`${framePath} ${innerFramePath}`}
          fill={profilePalette.outer}
          fillRule="evenodd"
          stroke={profilePalette.stroke}
          strokeLinejoin="round"
          strokeWidth={1.4}
        />
      ) : null}
      {isSingleSlopedPanel ? (
        <PreviewSlopedFixedPanel
          x={padding}
          y={padding}
          width={viewBoxWidth - padding * 2}
          height={viewBoxHeight - padding * 2}
          highSide={slopedHighSide}
          shoulderRatio={slopedShoulderRatio}
          inset={frameInset}
          profilePalette={profilePalette}
        />
      ) : isSingleTrianglePanel ? (
        <PreviewTriangleFixedPanel
          x={padding}
          y={padding}
          width={viewBoxWidth - padding * 2}
          height={viewBoxHeight - padding * 2}
          peakRatio={trianglePeakRatio}
          inset={frameInset}
          profilePalette={profilePalette}
        />
      ) : (
        <G clipPath={frameIsArch || frameIsTriangle || frameIsGable || frameIsSloped ? 'url(#templateFrameClip)' : undefined}>
          {panels.map((panel) => (
            <PreviewPanel
              key={panel.id}
              panel={panel}
              profilePalette={profilePalette}
              glasslessProduction={glasslessProduction}
            />
          ))}
          {panels.map((panel) => (
            <Fragment key={`${panel.id}-symbol`}>{renderOpeningSymbol(panel, compact)}</Fragment>
          ))}
        </G>
      )}
      {shutterHeight > 0 ? (
        <PreviewRollerShutter
          x={padding}
          y={padding}
          width={viewBoxWidth - padding * 2}
          height={shutterHeight}
        />
      ) : null}
      {frameIsArch || frameIsTriangle || frameIsGable || frameIsSloped ? (
        <>
          <Path d={framePath} fill="none" stroke={colors.textPrimary} strokeWidth={2.4} />
          <Path d={innerFramePath} fill="none" stroke={profilePalette.stroke} strokeWidth={2} />
        </>
      ) : null}
    </Svg>
  );
});

function PreviewPanel({
  panel,
  profilePalette,
  glasslessProduction,
}: {
  panel: PanelLayout;
  profilePalette: ProfilePalette;
  glasslessProduction?: boolean;
}) {
  const profileInset = Math.max(3, Math.min(8, panel.width * 0.18, panel.height * 0.08));
  const glassInset = Math.max(
    4,
    Math.min(
      profileInset + Math.max(2, Math.min(6, Math.min(panel.width, panel.height) * 0.04)),
      panel.width * 0.3,
      panel.height * 0.3,
    ),
  );
  const isPvcPanel = panel.glass?.glassTypeId === 'pvc-panel';
  const fillX = panel.x + glassInset;
  const fillY = panel.y + glassInset;
  const fillWidth = Math.max(0, panel.width - glassInset * 2);
  const fillHeight = Math.max(0, panel.height - glassInset * 2);

  return (
    <>
      <Rect
        x={panel.x}
        y={panel.y}
        width={panel.width}
        height={panel.height}
        fill={profilePalette.outer}
        stroke="#96A5A0"
        strokeWidth={1.8}
      />
      <Rect
        x={panel.x + profileInset}
        y={panel.y + profileInset}
        width={Math.max(0, panel.width - profileInset * 2)}
        height={Math.max(0, panel.height - profileInset * 2)}
        fill={profilePalette.inner}
        stroke={profilePalette.stroke}
        strokeWidth={1.2}
      />
      <Rect
        x={fillX}
        y={fillY}
        width={fillWidth}
        height={fillHeight}
        fill={glasslessProduction ? '#FBFDFB' : isPvcPanel ? '#F3F5F1' : '#D8E6F5'}
        stroke={glasslessProduction ? '#C9D4CF' : '#AEBBB7'}
        {...(glasslessProduction ? { strokeDasharray: [4, 3] } : {})}
        strokeWidth={glasslessProduction ? 1.2 : 1}
      />
      {glasslessProduction ? (
        <>
          <Line
            x1={fillX + fillWidth * 0.2}
            y1={fillY + fillHeight * 0.5}
            x2={fillX + fillWidth * 0.8}
            y2={fillY + fillHeight * 0.5}
            stroke="#C9D4CF"
            strokeWidth={1}
            strokeDasharray="3 3"
          />
        </>
      ) : isPvcPanel ? (
        <>
          <Line
            x1={fillX + fillWidth * 0.12}
            y1={fillY + fillHeight * 0.33}
            x2={fillX + fillWidth * 0.88}
            y2={fillY + fillHeight * 0.33}
            stroke="#C8D0CC"
            strokeWidth={1}
          />
          <Line
            x1={fillX + fillWidth * 0.12}
            y1={fillY + fillHeight * 0.66}
            x2={fillX + fillWidth * 0.88}
            y2={fillY + fillHeight * 0.66}
            stroke="#C8D0CC"
            strokeWidth={1}
          />
        </>
      ) : null}
      {panel.insectScreen ? <PreviewInsectScreen panel={panel} inset={glassInset} /> : null}
    </>
  );
}

function PreviewTriangleFixedPanel({
  x,
  y,
  width,
  height,
  peakRatio,
  inset,
  profilePalette,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  peakRatio: number;
  inset: number;
  profilePalette: ProfilePalette;
}) {
  const firstInset = inset + 4;
  const beadInset = firstInset + 6;
  const glassInset = beadInset + 5;

  return (
    <G>
      <Path
        d={getInsetTriangleFramePath(x, y, width, height, peakRatio, firstInset)}
        fill="none"
        stroke={profilePalette.inner}
        strokeWidth={3}
        strokeLinejoin="round"
      />
      <Path
        d={getInsetTriangleFramePath(x, y, width, height, peakRatio, beadInset)}
        fill="none"
        stroke={profilePalette.stroke}
        strokeWidth={1.2}
        strokeLinejoin="round"
      />
      <Path
        d={getInsetTriangleFramePath(x, y, width, height, peakRatio, glassInset)}
        fill="#D8E6F5"
        stroke="#AEBBB7"
        strokeWidth={1}
        strokeLinejoin="round"
      />
    </G>
  );
}

function PreviewSlopedFixedPanel({
  x,
  y,
  width,
  height,
  highSide,
  shoulderRatio,
  inset,
  profilePalette,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  highSide: 'left' | 'right';
  shoulderRatio: number;
  inset: number;
  profilePalette: ProfilePalette;
}) {
  const firstInset = inset + 4;
  const beadInset = firstInset + 6;
  const glassInset = beadInset + 5;

  return (
    <G>
      <Path
        d={getInsetSlopedTopFramePath(x, y, width, height, highSide, shoulderRatio, firstInset)}
        fill="none"
        stroke={profilePalette.inner}
        strokeWidth={3}
        strokeLinejoin="round"
      />
      <Path
        d={getInsetSlopedTopFramePath(x, y, width, height, highSide, shoulderRatio, beadInset)}
        fill="none"
        stroke={profilePalette.stroke}
        strokeWidth={1.2}
        strokeLinejoin="round"
      />
      <Path
        d={getInsetSlopedTopFramePath(x, y, width, height, highSide, shoulderRatio, glassInset)}
        fill="#D8E6F5"
        stroke="#AEBBB7"
        strokeWidth={1}
        strokeLinejoin="round"
      />
    </G>
  );
}

function PreviewRollerShutter({
  x,
  y,
  width,
  height,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
}) {
  const lineCount = Math.max(3, Math.floor(height / 8));
  const lines = Array.from(
    { length: lineCount },
    (_, index) => y + ((index + 1) * height) / (lineCount + 1),
  );

  return (
    <G>
      <Rect
        x={x + 4}
        y={y + 4}
        width={Math.max(0, width - 8)}
        height={Math.max(0, height - 8)}
        fill="#C9D0CF"
        stroke="#6F7B78"
        strokeWidth={1.2}
      />
      {lines.map((lineY) => (
        <Line
          key={`preview-shutter-${lineY}`}
          x1={x + 10}
          y1={lineY}
          x2={x + width - 10}
          y2={lineY}
          stroke="#8A9693"
          strokeWidth={0.8}
        />
      ))}
    </G>
  );
}

function PreviewRollerShutterSample({
  x,
  y,
  width,
  height,
  profilePalette,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  profilePalette: ProfilePalette;
}) {
  const boxHeight = Math.max(12, Math.min(30, height * 0.16));
  const windowY = y + boxHeight;
  const windowHeight = Math.max(1, height - boxHeight);
  const frameInset = Math.max(6, Math.min(12, Math.min(width, windowHeight) * 0.07));
  const mullionWidth = Math.max(4, frameInset * 0.7);
  const glassInset = frameInset + 5;
  const shutterHeight = Math.max(18, windowHeight * 0.52);
  const glassWidth = Math.max(1, width / 2 - glassInset - mullionWidth / 2);
  const glassHeight = Math.max(1, windowHeight - glassInset * 2);

  return (
    <G>
      <Rect
        x={x}
        y={y}
        width={width}
        height={boxHeight}
        fill="#DDE2E0"
        stroke="#6F7B78"
        strokeWidth={1.2}
      />
      <Rect
        x={x}
        y={windowY}
        width={width}
        height={windowHeight}
        fill={profilePalette.outer}
        stroke={colors.textPrimary}
        strokeWidth={1.8}
      />
      <Rect
        x={x + frameInset}
        y={windowY + frameInset}
        width={Math.max(1, width - frameInset * 2)}
        height={Math.max(1, windowHeight - frameInset * 2)}
        fill={profilePalette.inner}
        stroke={profilePalette.stroke}
        strokeWidth={1}
      />
      {[0, 1].map((index) => {
        const glassX = index === 0 ? x + glassInset : x + width / 2 + mullionWidth / 2;
        return (
          <Rect
            key={`preview-sample-glass-${index}`}
            x={glassX}
            y={windowY + glassInset}
            width={glassWidth}
            height={glassHeight}
            fill="#D8E6F5"
            stroke="#AEBBB7"
            strokeWidth={1}
          />
        );
      })}
      <Rect
        x={x + width / 2 - mullionWidth / 2}
        y={windowY + frameInset}
        width={mullionWidth}
        height={Math.max(1, windowHeight - frameInset * 2)}
        fill={profilePalette.outer}
        stroke={profilePalette.stroke}
        strokeWidth={1}
      />
      <PreviewRollerShutter
        x={x + frameInset * 0.55}
        y={windowY + frameInset * 0.55}
        width={Math.max(1, width - frameInset * 1.1)}
        height={Math.min(shutterHeight, windowHeight - frameInset * 1.1)}
      />
    </G>
  );
}

function PreviewInsectScreen({ panel, inset }: { panel: PanelLayout; inset: number }) {
  const x = panel.x + inset + 1;
  const y = panel.y + inset + 1;
  const width = Math.max(0, panel.width - (inset + 1) * 2);
  const height = Math.max(0, panel.height - (inset + 1) * 2);

  return (
    <G>
      <Rect
        x={x}
        y={y}
        width={width}
        height={height}
        fill="none"
        stroke="#166E61"
        strokeDasharray="3 3"
        strokeWidth={1}
      />
      <Line
        x1={x + width / 3}
        y1={y + 2}
        x2={x + width / 3}
        y2={y + height - 2}
        stroke="#166E61"
        strokeOpacity={0.3}
        strokeWidth={0.8}
      />
      <Line
        x1={x + (width * 2) / 3}
        y1={y + 2}
        x2={x + (width * 2) / 3}
        y2={y + height - 2}
        stroke="#166E61"
        strokeOpacity={0.3}
        strokeWidth={0.8}
      />
    </G>
  );
}

type ProfilePalette = {
  outer: string;
  inner: string;
  stroke: string;
};

function getProfilePalette(hexValue: string): ProfilePalette {
  return {
    outer: hexValue,
    inner: mixHex(hexValue, '#FFFFFF', 0.22),
    stroke: mixHex(hexValue, '#17211E', 0.35),
  };
}

function mixHex(firstHex: string, secondHex: string, ratio: number): string {
  const first = parseHex(firstHex);
  const second = parseHex(secondHex);
  const clampRatio = Math.max(0, Math.min(1, ratio));

  return toHex({
    r: Math.round(first.r * (1 - clampRatio) + second.r * clampRatio),
    g: Math.round(first.g * (1 - clampRatio) + second.g * clampRatio),
    b: Math.round(first.b * (1 - clampRatio) + second.b * clampRatio),
  });
}

function parseHex(hexValue: string): { r: number; g: number; b: number } {
  const normalized = /^#[0-9a-fA-F]{6}$/.test(hexValue) ? hexValue.slice(1) : 'FFFFFF';

  return {
    r: Number.parseInt(normalized.slice(0, 2), 16),
    g: Number.parseInt(normalized.slice(2, 4), 16),
    b: Number.parseInt(normalized.slice(4, 6), 16),
  };
}

function toHex({ r, g, b }: { r: number; g: number; b: number }): string {
  return `#${[r, g, b].map((value) => value.toString(16).padStart(2, '0')).join('')}`;
}
