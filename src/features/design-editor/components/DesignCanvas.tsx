import { memo, useMemo, useState } from 'react';
import { LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, {
  Circle,
  ClipPath,
  Defs,
  G,
  Line,
  LinearGradient,
  Path,
  Pattern,
  Polygon,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';

import { DesignProject } from '../../../domain/designs/entities/DesignProject';
import { DesignNode } from '../../../domain/designs/entities/DesignNode';
import { getDesignProfileColor } from '../../../domain/designs/colors/profileColorOptions';
import { OpeningType } from '../../../domain/designs/enums/OpeningType';
import {
  calculateDesignLayout,
  DesignLayoutError,
} from '../../../domain/designs/layout/calculateDesignLayout';
import {
  DESIGN_FRAME_INSET,
  DESIGN_SPLIT_STROKE_WIDTH,
} from '../../../domain/designs/layout/layoutConstants';
import {
  LayoutBounds,
  NodeBounds,
  PanelBounds,
  SplitBounds,
} from '../../../domain/designs/layout/layoutTypes';
import { calculateDesignMaterialSummary } from '../../../domain/designs/measurement/calculateDesignMaterialSummary';
import { calculateArcLength, calculateCircularArchYAtX } from '../../../domain/designs/utils/archGeometry';
import {
  isGlasslessProductionDesign,
  isRollerShutterOnlyDesign,
} from '../../../domain/designs/utils/designProductType';
import { collectPanels } from '../../../domain/designs/utils/findNodeById';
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
import { colors, radius, spacing, typography } from '../../../theme';
import { OpeningSymbol } from './OpeningSymbol';
import { WindowDrawing } from './window-drawing/WindowDrawing';

type DesignCanvasProps = {
  design: DesignProject;
  selectedNodeId: string | null;
  onPanelPress: (panelId: string) => void;
  onClearSelection: () => void;
};

const canvasPadding = 34;

function getFramePath(
  x: number,
  y: number,
  width: number,
  height: number,
  archHeight: number,
): string {
  const safeArchHeight = Math.min(height * 0.46, width / 2, Math.max(20, archHeight));
  const bodyTop = y + safeArchHeight;
  const { radiusMm } = calculateArcLength(width, safeArchHeight);

  return [
    `M ${x} ${y + height}`,
    `L ${x} ${bodyTop}`,
    `A ${radiusMm} ${radiusMm} 0 0 1 ${x + width} ${bodyTop}`,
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
    Math.max(20, archHeight - inset),
  );
}

export const DesignCanvas = memo(function DesignCanvas({
  design,
  selectedNodeId,
  onPanelPress,
  onClearSelection,
}: DesignCanvasProps) {
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });

  function handleLayout(event: LayoutChangeEvent) {
    const { width, height } = event.nativeEvent.layout;
    setCanvasSize({ width, height });
  }

  const layoutState = useMemo(() => {
    if (canvasSize.width <= 0 || canvasSize.height <= 0) {
      return { layout: null, error: null };
    }

    try {
      return {
        layout: calculateDesignLayout({
          rootNode: design.rootNode,
          designWidth: design.width,
          designHeight: design.height,
          canvasWidth: canvasSize.width,
          canvasHeight: canvasSize.height,
          padding: canvasPadding,
        }),
        error: null,
      };
    } catch (error) {
      return {
        layout: null,
        error:
          error instanceof DesignLayoutError ? error.message : 'Tasarim onizlemesi olusturulamadi.',
      };
    }
  }, [canvasSize.height, canvasSize.width, design.height, design.rootNode, design.width]);
  const frameNode = design.rootNode.type === 'frame' ? design.rootNode : null;
  const shutterOnly = isRollerShutterOnlyDesign(design);
  const glasslessProduction = isGlasslessProductionDesign(design);
  const panelNodeById = useMemo(
    () => new Map(collectPanels(design.rootNode).map((panel) => [panel.id, panel])),
    [design.rootNode],
  );
  const frameIsArch = frameNode ? isArchTopFrame(frameNode) : false;
  const frameIsTriangle = frameNode ? isTriangleTopFrame(frameNode) : false;
  const frameIsGable = frameNode ? isGableTopFrame(frameNode) : false;
  const frameIsSloped = frameNode ? isSlopedTopFrame(frameNode) : false;
  const profileColor = getDesignProfileColor(design.profileSystem);
  const materialSummary = useMemo(() => calculateDesignMaterialSummary(design), [design]);
  const profilePalette = getProfilePalette(profileColor.hexValue);
  const profileThickness = layoutState.layout
    ? Math.max(
        5,
        Math.min(
          22,
          materialSummary.frameWidth * layoutState.layout.scale * 0.82,
          layoutState.layout.frameBounds.width * 0.11,
          layoutState.layout.frameBounds.height * 0.11,
        ),
      )
    : DESIGN_FRAME_INSET;
  const splitThickness = layoutState.layout
    ? Math.max(
        4,
        Math.min(
          24,
          materialSummary.mullionWidth * layoutState.layout.scale * 0.86,
          layoutState.layout.frameBounds.width * 0.085,
          layoutState.layout.frameBounds.height * 0.085,
        ),
      )
    : DESIGN_SPLIT_STROKE_WIDTH;
  const archHeight = frameIsArch
    ? getArchHeight(frameNode!, design.height) * (layoutState.layout?.scale ?? 1)
    : 0;
  const trianglePeakRatio = frameNode ? getTrianglePeakRatio(frameNode) : 0.5;
  const gableShoulderRatio = frameNode ? getGableShoulderRatio(frameNode) : 0.34;
  const slopedHighSide = frameNode ? getSlopedHighSide(frameNode) : 'left';
  const slopedShoulderRatio = frameNode ? getSlopedShoulderRatio(frameNode) : 0.24;
  const slopedDropPx = layoutState.layout
    ? layoutState.layout.frameBounds.height * slopedShoulderRatio
    : 0;
  const slopedShortSideMm = Math.round(design.height * (1 - slopedShoulderRatio));
  const framePath = layoutState.layout
    ? frameIsTriangle
      ? getTriangleFramePath(
          layoutState.layout.frameBounds.x,
          layoutState.layout.frameBounds.y,
          layoutState.layout.frameBounds.width,
          layoutState.layout.frameBounds.height,
          trianglePeakRatio,
        )
      : frameIsGable
        ? getGableFramePath(
            layoutState.layout.frameBounds.x,
            layoutState.layout.frameBounds.y,
            layoutState.layout.frameBounds.width,
            layoutState.layout.frameBounds.height,
            trianglePeakRatio,
            gableShoulderRatio,
          )
        : frameIsSloped
          ? getSlopedTopFramePath(
              layoutState.layout.frameBounds.x,
              layoutState.layout.frameBounds.y,
              layoutState.layout.frameBounds.width,
              layoutState.layout.frameBounds.height,
              slopedHighSide,
              slopedShoulderRatio,
            )
        : getFramePath(
            layoutState.layout.frameBounds.x,
            layoutState.layout.frameBounds.y,
            layoutState.layout.frameBounds.width,
            layoutState.layout.frameBounds.height,
            archHeight,
          )
    : '';
  const innerFramePath = layoutState.layout
    ? frameIsTriangle
      ? getInsetTriangleFramePath(
          layoutState.layout.frameBounds.x,
          layoutState.layout.frameBounds.y,
          layoutState.layout.frameBounds.width,
          layoutState.layout.frameBounds.height,
          trianglePeakRatio,
          Math.max(DESIGN_FRAME_INSET, profileThickness),
        )
      : frameIsGable
        ? getGableFramePath(
            layoutState.layout.frameBounds.x + Math.max(DESIGN_FRAME_INSET, profileThickness),
            layoutState.layout.frameBounds.y + Math.max(DESIGN_FRAME_INSET, profileThickness),
            Math.max(
              1,
              layoutState.layout.frameBounds.width -
                Math.max(DESIGN_FRAME_INSET, profileThickness) * 2,
            ),
            Math.max(
              1,
              layoutState.layout.frameBounds.height -
                Math.max(DESIGN_FRAME_INSET, profileThickness) * 2,
            ),
            trianglePeakRatio,
            gableShoulderRatio,
          )
        : frameIsSloped
          ? getInsetSlopedTopFramePath(
              layoutState.layout.frameBounds.x,
              layoutState.layout.frameBounds.y,
              layoutState.layout.frameBounds.width,
              layoutState.layout.frameBounds.height,
              slopedHighSide,
              slopedShoulderRatio,
              Math.max(DESIGN_FRAME_INSET, profileThickness),
            )
        : getInsetFramePath(
            layoutState.layout.frameBounds.x,
            layoutState.layout.frameBounds.y,
            layoutState.layout.frameBounds.width,
            layoutState.layout.frameBounds.height,
            archHeight,
            Math.max(DESIGN_FRAME_INSET, profileThickness),
          )
    : '';
  const selectedPanel =
    layoutState.layout?.panelBounds.find((panel) => panel.nodeId === selectedNodeId) ?? null;
  const shutterHeight =
    layoutState.layout && frameNode?.rollerShutter?.enabled
      ? Math.min(
          layoutState.layout.frameBounds.height * 0.34,
          Math.max(16, frameNode.rollerShutter.height * layoutState.layout.scale),
        )
      : 0;
  const isSingleTrianglePanel =
    frameIsTriangle &&
    layoutState.layout?.panelBounds.length === 1 &&
    layoutState.layout.splitBounds.length === 0;
  const isSingleSlopedPanel =
    frameIsSloped &&
    layoutState.layout?.panelBounds.length === 1 &&
    layoutState.layout.splitBounds.length === 0;
  const referenceWindow = glasslessProduction ? null : getReferenceWindowPanels(design);
  const doorAssemblies =
    layoutState.layout && !frameIsTriangle
      ? getDoorOpeningAssemblies({
          rootNode: design.rootNode,
          panelBounds: layoutState.layout.panelBounds,
          frameBounds: layoutState.layout.frameBounds,
          profileThickness,
          splitThickness,
        })
      : [];
  const doorAssemblyPanelIds = new Set(doorAssemblies.flatMap((assembly) => assembly.panelIds));

  if (referenceWindow) {
    return (
      <WindowDrawing
        leftPanelId={referenceWindow.leftPanelId}
        rightPanelId={referenceWindow.rightPanelId}
        selectedNodeId={selectedNodeId}
        onPanelPress={onPanelPress}
        onClearSelection={onClearSelection}
        profileColor={profileColor.hexValue}
      />
    );
  }

  if (shutterOnly) {
    return (
      <View onLayout={handleLayout} style={styles.container}>
        {layoutState.error ? (
          <View style={styles.errorState}>
            <Text style={styles.errorText}>Tasarim onizlemesi olusturulamadi.</Text>
          </View>
        ) : layoutState.layout ? (
          <Svg pointerEvents="none" width={canvasSize.width} height={canvasSize.height}>
            <Defs>
              <LinearGradient id="glassGradient" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor="#9DD7EE" stopOpacity="0.84" />
                <Stop offset="0.5" stopColor="#F4FCFE" stopOpacity="0.98" />
                <Stop offset="1" stopColor="#CBEFF8" stopOpacity="0.9" />
              </LinearGradient>
              <Pattern id="canvasGrid" width="18" height="18" patternUnits="userSpaceOnUse">
                <Path
                  d="M 18 0 L 0 0 0 18"
                  fill="none"
                  stroke="#DCE7E2"
                  strokeOpacity="0.58"
                  strokeWidth="1"
                />
              </Pattern>
            </Defs>
            <Rect x={0} y={0} width={canvasSize.width} height={canvasSize.height} fill="#F6FAF8" />
            <Rect
              x={0}
              y={0}
              width={canvasSize.width}
              height={canvasSize.height}
              fill="url(#canvasGrid)"
            />
            <RollerShutterSampleWindow
              frame={layoutState.layout.frameBounds}
              profilePalette={profilePalette}
              shutterColorId={frameNode?.rollerShutter?.colorId ?? null}
            />
            <DimensionLine
              orientation="horizontal"
              x1={layoutState.layout.frameBounds.x}
              y1={Math.min(
                layoutState.layout.frameBounds.y + layoutState.layout.frameBounds.height + 12,
                canvasSize.height - 14,
              )}
              x2={layoutState.layout.frameBounds.x + layoutState.layout.frameBounds.width}
              y2={Math.min(
                layoutState.layout.frameBounds.y + layoutState.layout.frameBounds.height + 12,
                canvasSize.height - 14,
              )}
              label={`${design.width} mm`}
            />
            {frameIsSloped ? (
              <>
                <DimensionLine
                  orientation="vertical"
                  x1={
                    slopedHighSide === 'left'
                      ? layoutState.layout.frameBounds.x - 12
                      : layoutState.layout.frameBounds.x + layoutState.layout.frameBounds.width + 12
                  }
                  y1={layoutState.layout.frameBounds.y}
                  x2={
                    slopedHighSide === 'left'
                      ? layoutState.layout.frameBounds.x - 12
                      : layoutState.layout.frameBounds.x + layoutState.layout.frameBounds.width + 12
                  }
                  y2={layoutState.layout.frameBounds.y + layoutState.layout.frameBounds.height}
                  label={`${design.height} mm`}
                />
                <DimensionLine
                  orientation="vertical"
                  x1={
                    slopedHighSide === 'left'
                      ? layoutState.layout.frameBounds.x + layoutState.layout.frameBounds.width + 12
                      : layoutState.layout.frameBounds.x - 12
                  }
                  y1={layoutState.layout.frameBounds.y + slopedDropPx}
                  x2={
                    slopedHighSide === 'left'
                      ? layoutState.layout.frameBounds.x + layoutState.layout.frameBounds.width + 12
                      : layoutState.layout.frameBounds.x - 12
                  }
                  y2={layoutState.layout.frameBounds.y + layoutState.layout.frameBounds.height}
                  label={`${slopedShortSideMm} mm`}
                />
              </>
            ) : (
              <DimensionLine
                orientation="vertical"
                x1={layoutState.layout.frameBounds.x - 12}
                y1={layoutState.layout.frameBounds.y}
                x2={layoutState.layout.frameBounds.x - 12}
                y2={layoutState.layout.frameBounds.y + layoutState.layout.frameBounds.height}
                label={`${design.height} mm`}
              />
            )}
          </Svg>
        ) : null}
      </View>
    );
  }

  return (
    <View onLayout={handleLayout} style={styles.container}>
      {layoutState.error ? (
        <View style={styles.errorState}>
          <Text style={styles.errorText}>Tasarim onizlemesi olusturulamadi.</Text>
        </View>
      ) : layoutState.layout ? (
        <>
          <Pressable
            accessibilityLabel="Panel secimini kaldir"
            onPress={onClearSelection}
            style={StyleSheet.absoluteFill}
          />
          <Svg pointerEvents="none" width={canvasSize.width} height={canvasSize.height}>
            <Defs>
              <LinearGradient id="glassGradient" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor="#9DD7EE" stopOpacity="0.84" />
                <Stop offset="0.5" stopColor="#F4FCFE" stopOpacity="0.98" />
                <Stop offset="1" stopColor="#CBEFF8" stopOpacity="0.9" />
              </LinearGradient>
              <Pattern id="canvasGrid" width="18" height="18" patternUnits="userSpaceOnUse">
                <Path
                  d="M 18 0 L 0 0 0 18"
                  fill="none"
                  stroke="#DCE7E2"
                  strokeOpacity="0.58"
                  strokeWidth="1"
                />
              </Pattern>
              {frameIsArch || frameIsTriangle || frameIsGable || frameIsSloped ? (
                <ClipPath id="editorFrameClip">
                  <Path d={innerFramePath} />
                </ClipPath>
              ) : (
                <ClipPath id="editorFrameClip">
                  <Rect
                    x={layoutState.layout.frameBounds.x + profileThickness}
                    y={layoutState.layout.frameBounds.y + profileThickness}
                    width={Math.max(0, layoutState.layout.frameBounds.width - profileThickness * 2)}
                    height={Math.max(
                      0,
                      layoutState.layout.frameBounds.height - profileThickness * 2,
                    )}
                  />
                </ClipPath>
              )}
            </Defs>
            <Rect x={0} y={0} width={canvasSize.width} height={canvasSize.height} fill="#F6FAF8" />
            <Rect
              x={0}
              y={0}
              width={canvasSize.width}
              height={canvasSize.height}
              fill="url(#canvasGrid)"
            />
            {frameIsArch ? (
              <DimensionLine
                orientation="vertical"
                x1={layoutState.layout.frameBounds.x + layoutState.layout.frameBounds.width + 18}
                y1={layoutState.layout.frameBounds.y}
                x2={layoutState.layout.frameBounds.x + layoutState.layout.frameBounds.width + 18}
                y2={
                  layoutState.layout.frameBounds.y +
                  Math.min(archHeight, layoutState.layout.frameBounds.height * 0.46)
                }
                label={`${Math.round(archHeight / Math.max(layoutState.layout.scale, 0.001))} mm`}
              />
            ) : null}
            {shutterHeight > 0 && frameNode?.rollerShutter ? (
              <DimensionLine
                orientation="vertical"
                x1={layoutState.layout.frameBounds.x + layoutState.layout.frameBounds.width + 32}
                y1={layoutState.layout.frameBounds.y}
                x2={layoutState.layout.frameBounds.x + layoutState.layout.frameBounds.width + 32}
                y2={layoutState.layout.frameBounds.y + shutterHeight}
                label={`Panjur ${frameNode.rollerShutter.height} mm`}
              />
            ) : null}
            {!frameIsArch && !frameIsTriangle && !frameIsGable && !frameIsSloped ? (
              <MountingFrameBackdrop
                frame={layoutState.layout.frameBounds}
                thickness={profileThickness}
                profilePalette={profilePalette}
              />
            ) : null}
            {frameIsArch || frameIsTriangle || frameIsGable || frameIsSloped ? (
              <>
                <Path
                  d={`${framePath} ${innerFramePath}`}
                  fill={profilePalette.mid}
                  fillRule="evenodd"
                  stroke={colors.textPrimary}
                  strokeWidth={2.4}
                  strokeLinejoin="round"
                />
                <Path
                  d={innerFramePath}
                  fill="none"
                  stroke={profilePalette.stroke}
                  strokeWidth={2.4}
                  strokeLinejoin="round"
                />
                {frameIsArch ? (
                  <Circle
                    cx={layoutState.layout.frameBounds.x + layoutState.layout.frameBounds.width / 2}
                    cy={layoutState.layout.frameBounds.y}
                    r={5}
                    fill={colors.primary}
                  />
                ) : null}
              </>
            ) : (
              <>
                <Rect
                  x={layoutState.layout.frameBounds.x}
                  y={layoutState.layout.frameBounds.y}
                  width={layoutState.layout.frameBounds.width}
                  height={layoutState.layout.frameBounds.height}
                  fill={colors.surface}
                  stroke={colors.textPrimary}
                  strokeWidth={2.4}
                />
                <Rect
                  x={layoutState.layout.frameBounds.x + DESIGN_FRAME_INSET}
                  y={layoutState.layout.frameBounds.y + DESIGN_FRAME_INSET}
                  width={layoutState.layout.frameBounds.width - DESIGN_FRAME_INSET * 2}
                  height={layoutState.layout.frameBounds.height - DESIGN_FRAME_INSET * 2}
                  fill="none"
                  stroke={colors.border}
                  strokeWidth={2.4}
                />
              </>
            )}
            {shutterHeight > 0 ? (
              <RollerShutterBox
                x={layoutState.layout.frameBounds.x}
                y={layoutState.layout.frameBounds.y}
                width={layoutState.layout.frameBounds.width}
                height={shutterHeight}
              />
            ) : null}
            {isSingleSlopedPanel ? (
              <SlopedFixedPanel
                frame={layoutState.layout.frameBounds}
                highSide={slopedHighSide}
                shoulderRatio={slopedShoulderRatio}
                thickness={profileThickness}
                selected={layoutState.layout.panelBounds.some(
                  (panel) => panel.nodeId === selectedNodeId,
                )}
                hasInsectScreen={Boolean(
                  panelNodeById.get(layoutState.layout.panelBounds[0]?.nodeId ?? '')?.insectScreen,
                )}
                infillType={
                  glasslessProduction
                    ? 'empty'
                    : panelNodeById.get(layoutState.layout.panelBounds[0]?.nodeId ?? '')?.glass?.glassTypeId === 'pvc-panel'
                    ? 'pvc_panel'
                    : 'glass'
                }
                profilePalette={profilePalette}
              />
            ) : isSingleTrianglePanel ? (
              <TriangleFixedPanel
                frame={layoutState.layout.frameBounds}
                peakRatio={trianglePeakRatio}
                thickness={profileThickness}
                selected={layoutState.layout.panelBounds.some(
                  (panel) => panel.nodeId === selectedNodeId,
                )}
                hasInsectScreen={Boolean(
                  panelNodeById.get(layoutState.layout.panelBounds[0]?.nodeId ?? '')?.insectScreen,
                )}
                infillType={
                  glasslessProduction
                    ? 'empty'
                    : panelNodeById.get(layoutState.layout.panelBounds[0]?.nodeId ?? '')?.glass?.glassTypeId === 'pvc-panel'
                    ? 'pvc_panel'
                    : 'glass'
                }
                profilePalette={profilePalette}
              />
            ) : frameIsTriangle ? (
              <TrianglePanelSet
                frame={layoutState.layout.frameBounds}
                peakRatio={trianglePeakRatio}
                frameThickness={profileThickness}
                splitThickness={splitThickness}
                panelBounds={layoutState.layout.panelBounds}
                splitBounds={layoutState.layout.splitBounds}
                selectedNodeId={selectedNodeId}
                panelNodeById={panelNodeById}
                profilePalette={profilePalette}
              />
            ) : frameIsGable ? (
              <GablePanelSet
                frame={layoutState.layout.frameBounds}
                peakRatio={trianglePeakRatio}
                shoulderRatio={gableShoulderRatio}
                frameThickness={profileThickness}
                splitThickness={splitThickness}
                panelBounds={layoutState.layout.panelBounds}
                splitBounds={layoutState.layout.splitBounds}
                selectedNodeId={selectedNodeId}
                panelNodeById={panelNodeById}
                glasslessProduction={glasslessProduction}
                profilePalette={profilePalette}
              />
            ) : frameIsArch ? (
              <ArchPanelSet
                frame={layoutState.layout.frameBounds}
                archHeight={archHeight}
                frameThickness={profileThickness}
                splitThickness={splitThickness}
                panelBounds={layoutState.layout.panelBounds}
                splitBounds={layoutState.layout.splitBounds}
                selectedNodeId={selectedNodeId}
                panelNodeById={panelNodeById}
                doorAssemblyPanelIds={doorAssemblyPanelIds}
                doorAssemblies={doorAssemblies}
                glasslessProduction={glasslessProduction}
                profilePalette={profilePalette}
              />
            ) : (
              <>
                {layoutState.layout.panelBounds.map((panel, index) => (
                  <G key={panel.nodeId} clipPath="url(#editorFrameClip)">
                    <DesignPanel
                      panel={getDrawablePanelBounds(
                        panel,
                        layoutState.layout.frameBounds,
                        profileThickness,
                        splitThickness,
                      )}
                      index={index}
                      selected={panel.nodeId === selectedNodeId}
                      profilePalette={profilePalette}
                      infillType={
                        glasslessProduction
                          ? 'empty'
                          : panelNodeById.get(panel.nodeId)?.glass?.glassTypeId === 'pvc-panel'
                          ? 'pvc_panel'
                          : 'glass'
                      }
                    />
                  </G>
                ))}
                <G clipPath="url(#editorFrameClip)">
                  {layoutState.layout.splitBounds.map((split) => (
                    <SplitProfile
                      key={split.nodeId}
                      split={split}
                      thickness={splitThickness}
                      profilePalette={profilePalette}
                    />
                  ))}
                  {layoutState.layout.panelBounds.map((panel) =>
                    doorAssemblyPanelIds.has(panel.nodeId) ||
                    panelNodeById.get(panel.nodeId)?.glass?.glassTypeId === 'pvc-panel' ? null : (
                      <OpeningSymbol
                        key={`${panel.nodeId}-opening`}
                        bounds={getOpeningSymbolBounds(
                          getDrawablePanelBounds(
                            panel,
                            layoutState.layout.frameBounds,
                            profileThickness,
                            splitThickness,
                          ),
                        )}
                        openingType={panel.openingType}
                      />
                    ),
                  )}
                  {doorAssemblies.map((assembly) => (
                    <OpeningSymbol
                      key={`door-assembly-${assembly.panelIds.join('-')}`}
                      bounds={getOpeningSymbolBounds(assembly.bounds)}
                      openingType={assembly.openingType}
                    />
                  ))}
                </G>
              </>
            )}
            {frameIsSloped ? (
              <SlopedFrameProfileOverlay
                frame={layoutState.layout.frameBounds}
                highSide={slopedHighSide}
                shoulderRatio={slopedShoulderRatio}
                thickness={profileThickness}
                profilePalette={profilePalette}
              />
            ) : frameIsGable ? (
              <GableFrameProfileOverlay
                frame={layoutState.layout.frameBounds}
                peakRatio={trianglePeakRatio}
                shoulderRatio={gableShoulderRatio}
                thickness={profileThickness}
                profilePalette={profilePalette}
              />
            ) : frameIsArch ? (
              <ArchFrameProfileOverlay
                frame={layoutState.layout.frameBounds}
                archHeight={archHeight}
                thickness={profileThickness}
                profilePalette={profilePalette}
              />
            ) : (
              <FrameProfileOverlay
                frame={layoutState.layout.frameBounds}
                framePath={framePath}
                innerFramePath={innerFramePath}
                usesPath={frameIsArch || frameIsTriangle || frameIsGable}
                thickness={profileThickness}
                profilePalette={profilePalette}
              />
            )}
            {frameIsArch || frameIsTriangle || frameIsGable || frameIsSloped ? (
              <>
                <Path d={framePath} fill="none" stroke={colors.textPrimary} strokeWidth={2.4} />
                <Path
                  d={innerFramePath}
                  fill="none"
                  stroke={profilePalette.stroke}
                  strokeWidth={2.2}
                />
              </>
            ) : null}
            {frameIsSloped ? (
              <SlopedTopCutCallout
                frame={layoutState.layout.frameBounds}
                highSide={slopedHighSide}
                shoulderRatio={slopedShoulderRatio}
              />
            ) : null}
            <DimensionLine
              orientation="horizontal"
              x1={layoutState.layout.frameBounds.x}
              y1={Math.min(
                layoutState.layout.frameBounds.y + layoutState.layout.frameBounds.height + 12,
                canvasSize.height - 14,
              )}
              x2={layoutState.layout.frameBounds.x + layoutState.layout.frameBounds.width}
              y2={Math.min(
                layoutState.layout.frameBounds.y + layoutState.layout.frameBounds.height + 12,
                canvasSize.height - 14,
              )}
              label={`${design.width} mm`}
            />
            {frameIsSloped ? (
              <>
                <DimensionLine
                  orientation="vertical"
                  x1={
                    slopedHighSide === 'left'
                      ? layoutState.layout.frameBounds.x - 12
                      : layoutState.layout.frameBounds.x + layoutState.layout.frameBounds.width + 12
                  }
                  y1={layoutState.layout.frameBounds.y}
                  x2={
                    slopedHighSide === 'left'
                      ? layoutState.layout.frameBounds.x - 12
                      : layoutState.layout.frameBounds.x + layoutState.layout.frameBounds.width + 12
                  }
                  y2={layoutState.layout.frameBounds.y + layoutState.layout.frameBounds.height}
                  label={`Uzun ${design.height} mm`}
                />
                <DimensionLine
                  orientation="vertical"
                  x1={
                    slopedHighSide === 'left'
                      ? layoutState.layout.frameBounds.x + layoutState.layout.frameBounds.width + 12
                      : layoutState.layout.frameBounds.x - 12
                  }
                  y1={layoutState.layout.frameBounds.y + slopedDropPx}
                  x2={
                    slopedHighSide === 'left'
                      ? layoutState.layout.frameBounds.x + layoutState.layout.frameBounds.width + 12
                      : layoutState.layout.frameBounds.x - 12
                  }
                  y2={layoutState.layout.frameBounds.y + layoutState.layout.frameBounds.height}
                  label={`Kisa ${slopedShortSideMm} mm`}
                />
              </>
            ) : (
              <DimensionLine
                orientation="vertical"
                x1={layoutState.layout.frameBounds.x - 12}
                y1={layoutState.layout.frameBounds.y}
                x2={layoutState.layout.frameBounds.x - 12}
                y2={layoutState.layout.frameBounds.y + layoutState.layout.frameBounds.height}
                label={`${design.height} mm`}
              />
            )}
            {layoutState.layout.panelBounds.length > 1
              ? layoutState.layout.panelBounds
                  .filter((panel) => panel.nodeId !== selectedNodeId)
                  .map((panel, index) => (
                    <DimensionLine
                      key={`${panel.nodeId}-width-dimension`}
                      orientation="horizontal"
                      x1={panel.x}
                      y1={Math.min(panel.y + panel.height + 12 + index * 6, canvasSize.height - 14)}
                      x2={panel.x + panel.width}
                      y2={Math.min(panel.y + panel.height + 12 + index * 6, canvasSize.height - 14)}
                      label={`${Math.round(panel.realWidth)} mm`}
                    />
                  ))
              : null}
            {selectedPanel ? (
              <>
                <DimensionLine
                  orientation="horizontal"
                  x1={selectedPanel.x}
                  y1={Math.min(selectedPanel.y + selectedPanel.height + 12, canvasSize.height - 14)}
                  x2={selectedPanel.x + selectedPanel.width}
                  y2={Math.min(selectedPanel.y + selectedPanel.height + 12, canvasSize.height - 14)}
                  label={`${Math.round(selectedPanel.realWidth)} mm`}
                />
                <DimensionLine
                  orientation="vertical"
                  x1={selectedPanel.x - 12}
                  y1={selectedPanel.y}
                  x2={selectedPanel.x - 12}
                  y2={selectedPanel.y + selectedPanel.height}
                  label={`${Math.round(selectedPanel.realHeight)} mm`}
                />
              </>
            ) : null}
          </Svg>
          <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
            {layoutState.layout.panelBounds.map((panel, index) => (
              <PanelPressTarget
                key={`${panel.nodeId}-press`}
                panel={panel}
                index={index}
                selected={panel.nodeId === selectedNodeId}
                onPress={onPanelPress}
              />
            ))}
          </View>
        </>
      ) : null}
    </View>
  );
});

function getReferenceWindowPanels(
  design: DesignProject,
): { leftPanelId: string; rightPanelId: string } | null {
  const rootChild = design.rootNode.type === 'frame' ? design.rootNode.child : design.rootNode;

  if (design.width !== 1400 || design.height !== 1400 || rootChild.type !== 'split') {
    return null;
  }

  if (rootChild.direction !== 'vertical' || Math.abs(rootChild.ratio - 0.5) > 0.02) {
    return null;
  }

  if (rootChild.first.type !== 'panel' || rootChild.second.type !== 'panel') {
    return null;
  }

  if (rootChild.first.openingType !== 'fixed' || rootChild.second.openingType === 'fixed') {
    return null;
  }

  return {
    leftPanelId: rootChild.first.id,
    rightPanelId: rootChild.second.id,
  };
}

type DoorOpeningAssembly = {
  panelIds: string[];
  bounds: PanelBounds;
  openingType: OpeningType;
};

function getDoorOpeningAssemblies({
  rootNode,
  panelBounds,
  frameBounds,
  profileThickness,
  splitThickness,
}: {
  rootNode: DesignNode;
  panelBounds: PanelBounds[];
  frameBounds: NodeBounds;
  profileThickness: number;
  splitThickness: number;
}): DoorOpeningAssembly[] {
  const panelBoundsById = new Map(panelBounds.map((panel) => [panel.nodeId, panel]));

  return collectDoorAssemblyPanelIds(rootNode)
    .map((panelIds) => {
      const panels = panelIds
        .map((panelId) => panelBoundsById.get(panelId))
        .filter((panel): panel is PanelBounds => Boolean(panel));
      const openingType = panels.find((panel) =>
        isDoorAssemblyOpening(panel.openingType),
      )?.openingType;

      if (panels.length < 2 || !openingType) {
        return null;
      }

      const drawablePanels = panels.map((panel) =>
        getDrawablePanelBounds(panel, frameBounds, profileThickness, splitThickness),
      );

      return {
        panelIds,
        bounds: unionPanelBounds(drawablePanels, openingType),
        openingType,
      };
    })
    .filter((assembly): assembly is DoorOpeningAssembly => Boolean(assembly));
}

function collectDoorAssemblyPanelIds(node: DesignNode): string[][] {
  if (node.type === 'panel') {
    return [];
  }

  if (node.type === 'frame') {
    return collectDoorAssemblyPanelIds(node.child);
  }

  const childGroups = [
    ...collectDoorAssemblyPanelIds(node.first),
    ...collectDoorAssemblyPanelIds(node.second),
  ];
  if (node.direction !== 'horizontal') {
    return childGroups;
  }

  const panels = collectPanels(node);
  const isDoorAssembly =
    panels.length > 1 &&
    panels.some(
      (panel) =>
        isDoorAssemblyOpening(panel.openingType) || panel.glass?.glassTypeId === 'pvc-panel',
    );

  return isDoorAssembly ? [...childGroups, panels.map((panel) => panel.id)] : childGroups;
}

function unionPanelBounds(panels: PanelBounds[], openingType: OpeningType): PanelBounds {
  const first = panels[0]!;
  const left = Math.min(...panels.map((panel) => panel.x));
  const top = Math.min(...panels.map((panel) => panel.y));
  const right = Math.max(...panels.map((panel) => panel.x + panel.width));
  const bottom = Math.max(...panels.map((panel) => panel.y + panel.height));

  return {
    ...first,
    nodeId: panels.map((panel) => panel.nodeId).join('+'),
    x: left,
    y: top,
    width: Math.max(1, right - left),
    height: Math.max(1, bottom - top),
    openingType,
  };
}

function isDoorAssemblyOpening(openingType: OpeningType): boolean {
  return (
    openingType === 'door-left' ||
    openingType === 'door-right' ||
    openingType === 'sliding-left' ||
    openingType === 'sliding-right'
  );
}

function DesignPanel({
  panel,
  index,
  selected,
  profilePalette,
  infillType,
}: {
  panel: PanelBounds;
  index: number;
  selected: boolean;
  profilePalette: ProfilePalette;
  infillType: 'glass' | 'pvc_panel' | 'empty';
}) {
  const hasSash = panel.openingType !== 'fixed';
  const isPvcPanel = infillType === 'pvc_panel';
  const isEmpty = infillType === 'empty';
  const panelInsets = getPanelDrawingInsets(panel, hasSash);
  const sashInset = panelInsets.profileInset;
  const fixedProfileInset = panelInsets.profileInset;
  const glassInset = panelInsets.glassInset;
  const glassX = panel.x + glassInset;
  const glassY = panel.y + glassInset;
  const glassWidth = Math.max(0, panel.width - glassInset * 2);
  const glassHeight = Math.max(0, panel.height - glassInset * 2);

  return (
    <>
      {hasSash ? (
        <BeveledRect
          x={panel.x + 4}
          y={panel.y + 4}
          width={Math.max(0, panel.width - 8)}
          height={Math.max(0, panel.height - 8)}
          inset={sashInset}
          profilePalette={profilePalette}
          selected={selected}
        />
      ) : (
        <FixedGlassFrame
          x={panel.x + 3}
          y={panel.y + 3}
          width={Math.max(0, panel.width - 6)}
          height={Math.max(0, panel.height - 6)}
          inset={fixedProfileInset}
          profilePalette={profilePalette}
          selected={selected}
        />
      )}
      <Rect
        x={glassX - 3}
        y={glassY - 3}
        width={glassWidth + 6}
        height={glassHeight + 6}
        fill="none"
        stroke={profilePalette.gasket}
        strokeWidth={1.4}
      />
      <Rect
        x={glassX}
        y={glassY}
        width={glassWidth}
        height={glassHeight}
        fill={isEmpty ? '#FBFDFB' : isPvcPanel ? '#F3F5F1' : 'url(#glassGradient)'}
        stroke={isEmpty ? '#C9D4CF' : '#AEBBB7'}
        {...(isEmpty ? { strokeDasharray: [5, 4] } : {})}
        strokeWidth={isEmpty ? 1.4 : 1.2}
      />
      {isEmpty ? (
        <SvgText
          x={glassX + glassWidth / 2}
          y={glassY + glassHeight / 2}
          fill={colors.textSecondary}
          fontSize={11}
          fontWeight="700"
          textAnchor="middle"
        >
          CAMSIZ
        </SvgText>
      ) : isPvcPanel ? (
        <PvcPanelDetail x={glassX} y={glassY} width={glassWidth} height={glassHeight} />
      ) : (
        <GlassUnitDetail
          x={glassX}
          y={glassY}
          width={glassWidth}
          height={glassHeight}
          profilePalette={profilePalette}
        />
      )}
      {panel.insectScreen ? <InsectScreenOverlay panel={panel} inset={glassInset} /> : null}
      {selected ? (
        <>
          <Circle cx={panel.x + 6} cy={panel.y + 6} r={3} fill={colors.primary} />
          <Circle cx={panel.x + panel.width - 6} cy={panel.y + 6} r={3} fill={colors.primary} />
          <Circle cx={panel.x + 6} cy={panel.y + panel.height - 6} r={3} fill={colors.primary} />
          <Circle
            cx={panel.x + panel.width - 6}
            cy={panel.y + panel.height - 6}
            r={3}
            fill={colors.primary}
          />
        </>
      ) : null}
    </>
  );
}

function ArchPanelSet({
  frame,
  archHeight,
  frameThickness,
  splitThickness,
  panelBounds,
  splitBounds,
  selectedNodeId,
  panelNodeById,
  doorAssemblyPanelIds,
  doorAssemblies,
  glasslessProduction,
  profilePalette,
}: {
  frame: NodeBounds;
  archHeight: number;
  frameThickness: number;
  splitThickness: number;
  panelBounds: PanelBounds[];
  splitBounds: SplitBounds[];
  selectedNodeId: string | null;
  panelNodeById: Map<
    string,
    { glass: { glassTypeId: string } | null; insectScreen?: string | null }
  >;
  doorAssemblyPanelIds: Set<string>;
  doorAssemblies: DoorOpeningAssembly[];
  glasslessProduction: boolean;
  profilePalette: ProfilePalette;
}) {
  return (
    <G>
      {panelBounds.map((panel, index) => {
        const drawablePanel = getDrawablePanelBounds(panel, frame, frameThickness, splitThickness);
        const panelNode = panelNodeById.get(panel.nodeId);
        const infillType = glasslessProduction
          ? 'empty'
          : panelNode?.glass?.glassTypeId === 'pvc-panel'
          ? 'pvc_panel'
          : 'glass';

        if (!isPanelUnderArchCurve(drawablePanel, frame, archHeight)) {
          return (
            <G key={panel.nodeId} clipPath="url(#editorFrameClip)">
              <DesignPanel
                panel={drawablePanel}
                index={index}
                selected={panel.nodeId === selectedNodeId}
                profilePalette={profilePalette}
                infillType={infillType}
              />
            </G>
          );
        }

        return (
          <G key={panel.nodeId} clipPath="url(#editorFrameClip)">
            <ArchPanel
              panel={drawablePanel}
              selected={panel.nodeId === selectedNodeId}
              hasInsectScreen={Boolean(panelNode?.insectScreen)}
              infillType={infillType}
              frame={frame}
              archHeight={archHeight}
              profilePalette={profilePalette}
            />
          </G>
        );
      })}
      <G clipPath="url(#editorFrameClip)">
        {splitBounds.map((split) => (
          <ArchSplitProfile
            key={split.nodeId}
            split={split}
            frame={frame}
            archHeight={archHeight}
            thickness={splitThickness}
            profilePalette={profilePalette}
          />
        ))}
        {panelBounds.map((panel) => {
          const drawablePanel = getDrawablePanelBounds(panel, frame, frameThickness, splitThickness);
          const panelNode = panelNodeById.get(panel.nodeId);

          return doorAssemblyPanelIds.has(panel.nodeId) ||
            panelNode?.glass?.glassTypeId === 'pvc-panel' ? null : (
            <OpeningSymbol
              key={`${panel.nodeId}-opening`}
              bounds={getOpeningSymbolBounds(drawablePanel)}
              openingType={panel.openingType}
            />
          );
        })}
        {doorAssemblies.map((assembly) => (
          <OpeningSymbol
            key={`door-assembly-${assembly.panelIds.join('-')}`}
            bounds={getOpeningSymbolBounds(assembly.bounds)}
            openingType={assembly.openingType}
          />
        ))}
      </G>
    </G>
  );
}

function ArchPanel({
  panel,
  selected,
  hasInsectScreen,
  infillType,
  frame,
  archHeight,
  profilePalette,
}: {
  panel: PanelBounds;
  selected: boolean;
  hasInsectScreen: boolean;
  infillType: 'glass' | 'pvc_panel' | 'empty';
  frame: NodeBounds;
  archHeight: number;
  profilePalette: ProfilePalette;
}) {
  const isPvcPanel = infillType === 'pvc_panel';
  const isEmpty = infillType === 'empty';
  const hasSash = panel.openingType !== 'fixed';
  const panelInsets = getPanelDrawingInsets(panel, hasSash);
  const sashPath = buildArchPanelPath(panel, frame, archHeight, 4);
  const beadPath = buildArchPanelPath(panel, frame, archHeight, panelInsets.profileInset);
  const glassPath = buildArchPanelPath(panel, frame, archHeight, panelInsets.glassInset);
  const glassPoints = buildArchPanelPoints(panel, frame, archHeight, panelInsets.glassInset);
  const glassBounds = getPolygonBounds(glassPoints);
  const glassCenter = glassBounds
    ? { x: glassBounds.x + glassBounds.width / 2, y: glassBounds.y + glassBounds.height / 2 }
    : getPolygonCentroid(glassPoints);

  return (
    <G>
      <Path
        d={sashPath}
        fill={hasSash ? profilePalette.mid : profilePalette.highlight}
        stroke={selected ? colors.primary : profilePalette.stroke}
        strokeWidth={1.2}
        strokeLinejoin="round"
      />
      <Path
        d={beadPath}
        fill="none"
        stroke={profilePalette.profileLine}
        strokeOpacity={0.55}
        strokeWidth={2}
        strokeLinejoin="round"
      />
      <Path
        d={glassPath}
        fill={isEmpty ? '#FBFDFB' : isPvcPanel ? '#F3F5F1' : 'url(#glassGradient)'}
        stroke={isEmpty ? '#C9D4CF' : '#AEBBB7'}
        {...(isEmpty ? { strokeDasharray: [5, 4] } : {})}
        strokeWidth={isEmpty ? 1.4 : 1.2}
        strokeLinejoin="round"
      />
      {isEmpty ? (
        <SvgText
          x={glassCenter.x}
          y={glassCenter.y}
          fill={colors.textSecondary}
          fontSize={11}
          fontWeight="700"
          textAnchor="middle"
        >
          CAMSIZ
        </SvgText>
      ) : isPvcPanel ? (
        glassBounds ? <PvcPanelDetail {...glassBounds} /> : null
      ) : (
        <ArchGlassUnitDetail points={glassPoints} profilePalette={profilePalette} />
      )}
      {hasInsectScreen ? (
        <Path
          d={glassPath}
          fill="none"
          stroke="#166E61"
          strokeWidth={1.6}
          strokeDasharray={[5, 4]}
          strokeLinejoin="round"
        />
      ) : null}
      {selected
        ? glassPoints.map((point, index) => (
            <Circle key={`arch-selected-${index}`} cx={point.x} cy={point.y} r={3} fill={colors.primary} />
          ))
        : null}
    </G>
  );
}

function ArchGlassUnitDetail({
  points,
  profilePalette,
}: {
  points: Point[];
  profilePalette: ProfilePalette;
}) {
  const bounds = getPolygonBounds(points);
  if (!bounds) {
    return null;
  }

  return (
    <G>
      <Path
        d={polygonToPath(insetPolygonLikeBounds(points, bounds, 6))}
        fill="none"
        stroke={profilePalette.gasket}
        strokeOpacity={0.45}
        strokeWidth={0.8}
        strokeLinejoin="round"
      />
      <Line
        x1={bounds.x + bounds.width * 0.2}
        y1={bounds.y + bounds.height * 0.35}
        x2={bounds.x + bounds.width * 0.78}
        y2={bounds.y + bounds.height * 0.12}
        stroke="#FFFFFF"
        strokeOpacity={0.55}
        strokeWidth={1.2}
      />
      <Line
        x1={bounds.x + bounds.width * 0.34}
        y1={bounds.y + bounds.height * 0.72}
        x2={bounds.x + bounds.width * 0.9}
        y2={bounds.y + bounds.height * 0.28}
        stroke="#FFFFFF"
        strokeOpacity={0.36}
        strokeWidth={1}
      />
    </G>
  );
}

function ArchSplitProfile({
  split,
  frame,
  archHeight,
  thickness,
  profilePalette,
}: {
  split: SplitBounds;
  frame: NodeBounds;
  archHeight: number;
  thickness: number;
  profilePalette: ProfilePalette;
}) {
  if (split.direction !== 'vertical') {
    return <SplitProfile split={split} thickness={thickness} profilePalette={profilePalette} />;
  }

  const curveTop = getArchTopYAtX(
    split.dividerX1,
    frame.x,
    frame.y,
    frame.width,
    frame.height,
    archHeight,
  );
  const top = Math.max(split.dividerY1, curveTop);

  if (top >= split.dividerY2 - 1) {
    return null;
  }

  return (
    <SplitProfile
      split={{
        ...split,
        y: top,
        height: split.dividerY2 - top,
        dividerY1: top,
      }}
      thickness={thickness}
      profilePalette={profilePalette}
    />
  );
}

function SlopedFixedPanel({
  frame,
  highSide,
  shoulderRatio,
  thickness,
  selected,
  hasInsectScreen,
  infillType,
  profilePalette,
}: {
  frame: NodeBounds;
  highSide: 'left' | 'right';
  shoulderRatio: number;
  thickness: number;
  selected: boolean;
  hasInsectScreen: boolean;
  infillType: 'glass' | 'pvc_panel' | 'empty';
  profilePalette: ProfilePalette;
}) {
  const isPvcPanel = infillType === 'pvc_panel';
  const isEmpty = infillType === 'empty';
  const sashInset = Math.max(12, thickness + 10);
  const beadInset = sashInset + Math.max(8, thickness * 0.42);
  const gasketInset = beadInset + Math.max(5, thickness * 0.22);
  const glassInset = gasketInset + Math.max(8, thickness * 0.34);
  const sashPath = getInsetSlopedTopFramePath(
    frame.x,
    frame.y,
    frame.width,
    frame.height,
    highSide,
    shoulderRatio,
    sashInset,
  );
  const beadPath = getInsetSlopedTopFramePath(
    frame.x,
    frame.y,
    frame.width,
    frame.height,
    highSide,
    shoulderRatio,
    beadInset,
  );
  const gasketPath = getInsetSlopedTopFramePath(
    frame.x,
    frame.y,
    frame.width,
    frame.height,
    highSide,
    shoulderRatio,
    gasketInset,
  );
  const glassPoints = getInsetSlopedTopPoints(
    frame.x,
    frame.y,
    frame.width,
    frame.height,
    highSide,
    shoulderRatio,
    glassInset,
  );
  const glassCenter = getPolygonCentroid(glassPoints);

  return (
    <G>
      <Path
        d={`${sashPath} ${beadPath}`}
        fill={profilePalette.highlight}
        fillRule="evenodd"
        stroke={selected ? colors.primary : profilePalette.mid}
        strokeWidth={selected ? 2.2 : 1.1}
        strokeLinejoin="round"
      />
      <Path
        d={`${beadPath} ${gasketPath}`}
        fill={profilePalette.mid}
        fillRule="evenodd"
        stroke={profilePalette.stroke}
        strokeWidth={1}
        strokeLinejoin="round"
      />
      <Path
        d={gasketPath}
        fill="none"
        stroke={profilePalette.gasket}
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
      <Path
        d={polygonToPath(glassPoints)}
        fill={isEmpty ? '#FBFDFB' : isPvcPanel ? '#F3F5F1' : 'url(#glassGradient)'}
        stroke={isEmpty ? '#C9D4CF' : '#AEBBB7'}
        {...(isEmpty ? { strokeDasharray: [5, 4] } : {})}
        strokeWidth={isEmpty ? 1.4 : 1.2}
        strokeLinejoin="round"
      />
      {isEmpty ? (
        <SvgText
          x={glassCenter.x}
          y={glassCenter.y}
          fill={colors.textSecondary}
          fontSize={11}
          fontWeight="700"
          textAnchor="middle"
        >
          CAMSIZ
        </SvgText>
      ) : isPvcPanel ? (
        <SlopedPvcPanelDetail points={glassPoints} />
      ) : (
        <SlopedGlassUnitDetail points={glassPoints} profilePalette={profilePalette} />
      )}
      {hasInsectScreen ? (
        <Path
          d={polygonToPath(glassPoints)}
          fill="none"
          stroke="#166E61"
          strokeWidth={1.6}
          strokeDasharray={[5, 4]}
          strokeLinejoin="round"
        />
      ) : null}
      {selected ? glassPoints.map((point, index) => (
        <Circle key={`sloped-selected-${index}`} cx={point.x} cy={point.y} r={3} fill={colors.primary} />
      )) : null}
    </G>
  );
}

function SlopedPvcPanelDetail({ points }: { points: Point[] }) {
  const bounds = getPolygonBounds(points);
  if (!bounds) {
    return null;
  }

  return (
    <G>
      <Polygon
        points={toPointsAttribute(insetPolygonLikeBounds(points, bounds, 5))}
        fill="none"
        stroke="#D4DBD7"
        strokeWidth={0.9}
      />
      <Line
        x1={bounds.x + bounds.width * 0.16}
        y1={bounds.y + bounds.height * 0.38}
        x2={bounds.x + bounds.width * 0.84}
        y2={bounds.y + bounds.height * 0.38}
        stroke="#C8D0CC"
        strokeWidth={1.2}
      />
      <Line
        x1={bounds.x + bounds.width * 0.16}
        y1={bounds.y + bounds.height * 0.68}
        x2={bounds.x + bounds.width * 0.84}
        y2={bounds.y + bounds.height * 0.68}
        stroke="#C8D0CC"
        strokeWidth={1.2}
      />
    </G>
  );
}

function SlopedGlassUnitDetail({
  points,
  profilePalette,
}: {
  points: Point[];
  profilePalette: ProfilePalette;
}) {
  const bounds = getPolygonBounds(points);
  if (!bounds) {
    return null;
  }

  return (
    <G>
      <Polygon
        points={toPointsAttribute(insetPolygonLikeBounds(points, bounds, 6))}
        fill="none"
        stroke={profilePalette.gasket}
        strokeOpacity={0.45}
        strokeWidth={0.8}
      />
      <Line
        x1={bounds.x + bounds.width * 0.22}
        y1={bounds.y + bounds.height * 0.18}
        x2={bounds.x + bounds.width * 0.86}
        y2={bounds.y + bounds.height * 0.76}
        stroke="#FFFFFF"
        strokeOpacity={0.55}
        strokeWidth={1.2}
      />
    </G>
  );
}

function TriangleFixedPanel({
  frame,
  peakRatio,
  thickness,
  selected,
  hasInsectScreen,
  infillType,
  profilePalette,
}: {
  frame: NodeBounds;
  peakRatio: number;
  thickness: number;
  selected: boolean;
  hasInsectScreen: boolean;
  infillType: 'glass' | 'pvc_panel' | 'empty';
  profilePalette: ProfilePalette;
}) {
  const isPvcPanel = infillType === 'pvc_panel';
  const isEmpty = infillType === 'empty';
  const firstInset = Math.max(8, thickness + 4);
  const beadInset = firstInset + Math.max(8, thickness * 0.42);
  const gasketInset = beadInset + Math.max(4, thickness * 0.22);
  const glassInset = gasketInset + Math.max(7, thickness * 0.34);
  const sashPath = getInsetTriangleFramePath(
    frame.x,
    frame.y,
    frame.width,
    frame.height,
    peakRatio,
    firstInset,
  );
  const beadPath = getInsetTriangleFramePath(
    frame.x,
    frame.y,
    frame.width,
    frame.height,
    peakRatio,
    beadInset,
  );
  const gasketPath = getInsetTriangleFramePath(
    frame.x,
    frame.y,
    frame.width,
    frame.height,
    peakRatio,
    gasketInset,
  );
  const glassPath = getInsetTriangleFramePath(
    frame.x,
    frame.y,
    frame.width,
    frame.height,
    peakRatio,
    glassInset,
  );
  const glassBounds = {
    x: frame.x + glassInset,
    y: frame.y + glassInset,
    width: Math.max(1, frame.width - glassInset * 2),
    height: Math.max(1, frame.height - glassInset * 2),
  };

  return (
    <G>
      <Path
        d={`${sashPath} ${beadPath}`}
        fill={profilePalette.highlight}
        fillRule="evenodd"
        stroke={profilePalette.mid}
        strokeWidth={selected ? 2.2 : 1.1}
        strokeLinejoin="round"
      />
      <Path
        d={`${beadPath} ${gasketPath}`}
        fill={profilePalette.mid}
        fillRule="evenodd"
        stroke={profilePalette.stroke}
        strokeWidth={1}
        strokeLinejoin="round"
      />
      <Path
        d={gasketPath}
        fill="none"
        stroke={profilePalette.gasket}
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
      <Path
        d={glassPath}
        fill={isEmpty ? '#FBFDFB' : isPvcPanel ? '#F3F5F1' : 'url(#glassGradient)'}
        stroke={isEmpty ? '#C9D4CF' : '#AEBBB7'}
        {...(isEmpty ? { strokeDasharray: [5, 4] } : {})}
        strokeWidth={isEmpty ? 1.4 : 1.2}
        strokeLinejoin="round"
      />
      <Path
        d={getInsetTriangleFramePath(
          frame.x,
          frame.y,
          frame.width,
          frame.height,
          peakRatio,
          glassInset + 7,
        )}
        fill="none"
        stroke={profilePalette.profileLine}
        strokeOpacity={0.34}
        strokeWidth={0.9}
        strokeLinejoin="round"
      />
      {isEmpty ? (
        <SvgText
          x={glassBounds.x + glassBounds.width / 2}
          y={glassBounds.y + glassBounds.height * 0.58}
          fill={colors.textSecondary}
          fontSize={11}
          fontWeight="700"
          textAnchor="middle"
        >
          CAMSIZ
        </SvgText>
      ) : isPvcPanel ? (
        <TrianglePvcPanelLines bounds={glassBounds} />
      ) : (
        <>
          <Line
            x1={glassBounds.x + glassBounds.width * 0.18}
            y1={glassBounds.y + glassBounds.height * 0.52}
            x2={glassBounds.x + glassBounds.width * 0.68}
            y2={glassBounds.y + glassBounds.height * 0.12}
            stroke="#FFFFFF"
            strokeOpacity={0.55}
            strokeWidth={1.2}
          />
          <Line
            x1={glassBounds.x + glassBounds.width * 0.28}
            y1={glassBounds.y + glassBounds.height * 0.78}
            x2={glassBounds.x + glassBounds.width * 0.86}
            y2={glassBounds.y + glassBounds.height * 0.28}
            stroke="#FFFFFF"
            strokeOpacity={0.36}
            strokeWidth={1}
          />
        </>
      )}
      {hasInsectScreen ? (
        <TriangleInsectScreenOverlay frame={frame} peakRatio={peakRatio} inset={glassInset + 12} />
      ) : null}
      {selected ? (
        <>
          <Circle
            cx={frame.x + frame.width * peakRatio}
            cy={frame.y + firstInset}
            r={3}
            fill={colors.primary}
          />
          <Circle
            cx={frame.x + firstInset}
            cy={frame.y + frame.height - firstInset}
            r={3}
            fill={colors.primary}
          />
          <Circle
            cx={frame.x + frame.width - firstInset}
            cy={frame.y + frame.height - firstInset}
            r={3}
            fill={colors.primary}
          />
        </>
      ) : null}
    </G>
  );
}

function TriangleInsectScreenOverlay({
  frame,
  peakRatio,
  inset,
}: {
  frame: NodeBounds;
  peakRatio: number;
  inset: number;
}) {
  const left = frame.x + inset;
  const top = frame.y + inset;
  const width = Math.max(1, frame.width - inset * 2);
  const height = Math.max(1, frame.height - inset * 2);
  const peakX = left + width * Math.min(0.8, Math.max(0.2, peakRatio));
  const bottom = top + height;
  const meshA = left + width * 0.34;
  const meshB = left + width * 0.66;

  return (
    <G>
      <Path
        d={getTriangleFramePath(left, top, width, height, peakRatio)}
        fill="none"
        stroke={colors.primary}
        strokeDasharray="5 4"
        strokeWidth={1.5}
        strokeLinejoin="round"
      />
      <Line
        x1={meshA}
        y1={bottom - 4}
        x2={peakX}
        y2={top + 4}
        stroke={colors.primary}
        strokeOpacity={0.28}
        strokeWidth={1}
      />
      <Line
        x1={meshB}
        y1={bottom - 4}
        x2={peakX}
        y2={top + 4}
        stroke={colors.primary}
        strokeOpacity={0.28}
        strokeWidth={1}
      />
      <Line
        x1={left + 4}
        y1={bottom - height * 0.32}
        x2={left + width - 4}
        y2={bottom - height * 0.32}
        stroke={colors.primary}
        strokeOpacity={0.22}
        strokeWidth={1}
      />
      <Line
        x1={left + 4}
        y1={bottom - height * 0.58}
        x2={left + width - 4}
        y2={bottom - height * 0.58}
        stroke={colors.primary}
        strokeOpacity={0.18}
        strokeWidth={1}
      />
    </G>
  );
}

type Point = {
  x: number;
  y: number;
};

function TrianglePanelSet({
  frame,
  peakRatio,
  frameThickness,
  splitThickness,
  panelBounds,
  splitBounds,
  selectedNodeId,
  panelNodeById,
  profilePalette,
}: {
  frame: NodeBounds;
  peakRatio: number;
  frameThickness: number;
  splitThickness: number;
  panelBounds: PanelBounds[];
  splitBounds: SplitBounds[];
  selectedNodeId: string | null;
  panelNodeById: Map<
    string,
    { glass: { glassTypeId: string } | null; insectScreen?: string | null }
  >;
  profilePalette: ProfilePalette;
}) {
  const innerTriangle = getTrianglePoints(
    frame.x + frameThickness,
    frame.y + frameThickness,
    Math.max(1, frame.width - frameThickness * 2),
    Math.max(1, frame.height - frameThickness * 2),
    peakRatio,
  );

  return (
    <G clipPath="url(#editorFrameClip)">
      {panelBounds.map((panel, index) => {
        const drawablePanel = getDrawablePanelBounds(panel, frame, frameThickness, splitThickness);
        const polygon = clipPolygonWithRect(innerTriangle, drawablePanel);
        const polygonBounds = getPolygonBounds(polygon);
        const panelNode = panelNodeById.get(panel.nodeId);
        const isPvcPanel = panelNode?.glass?.glassTypeId === 'pvc-panel';
        const selected = panel.nodeId === selectedNodeId;

        if (polygon.length < 3 || !polygonBounds) {
          return null;
        }

        return (
          <G key={panel.nodeId}>
            <Polygon
              points={toPointsAttribute(polygon)}
              fill={isPvcPanel ? '#F3F5F1' : 'url(#glassGradient)'}
              stroke={selected ? colors.primary : '#AEBBB7'}
              strokeWidth={selected ? 2.2 : 1.2}
            />
            <Polygon
              points={toPointsAttribute(insetPolygonLikeBounds(polygon, polygonBounds, 6))}
              fill="none"
              stroke={profilePalette.profileLine}
              strokeOpacity={0.34}
              strokeWidth={0.9}
            />
            {isPvcPanel ? (
              <TrianglePvcPanelLines bounds={polygonBounds} />
            ) : (
              <TriangleGlassShine bounds={polygonBounds} />
            )}
            {panelNode?.insectScreen ? (
              <Polygon
                points={toPointsAttribute(polygon)}
                fill="none"
                stroke={colors.primary}
                strokeDasharray="5 4"
                strokeWidth={1.5}
              />
            ) : null}
            {isPvcPanel ? null : (
              <TriangleOpeningSymbol
                panel={panel}
                bounds={polygonBounds}
                openingType={panel.openingType}
              />
            )}
            {selected ? <TriangleSelectionDots points={polygon} /> : null}
            <SvgText
              x={polygonBounds.x + 8}
              y={polygonBounds.y + 15}
              fontSize={9}
              fontWeight="700"
              fill={colors.textPrimary}
            >
              {index + 1}
            </SvgText>
          </G>
        );
      })}
      {splitBounds.map((split) => (
        <SplitProfile
          key={split.nodeId}
          split={split}
          thickness={splitThickness}
          profilePalette={profilePalette}
        />
      ))}
    </G>
  );
}

function GablePanelSet({
  frame,
  peakRatio,
  shoulderRatio,
  frameThickness,
  splitThickness,
  panelBounds,
  splitBounds,
  selectedNodeId,
  panelNodeById,
  glasslessProduction,
  profilePalette,
}: {
  frame: NodeBounds;
  peakRatio: number;
  shoulderRatio: number;
  frameThickness: number;
  splitThickness: number;
  panelBounds: PanelBounds[];
  splitBounds: SplitBounds[];
  selectedNodeId: string | null;
  panelNodeById: Map<
    string,
    { glass: { glassTypeId: string } | null; insectScreen?: string | null }
  >;
  glasslessProduction: boolean;
  profilePalette: ProfilePalette;
}) {
  const topPanel = panelBounds[0] ?? null;
  const bottomPanels = panelBounds.slice(1);
  const topNode = topPanel ? panelNodeById.get(topPanel.nodeId) : null;
  const topInfillType = glasslessProduction
    ? 'empty'
    : topNode?.glass?.glassTypeId === 'pvc-panel'
    ? 'pvc_panel'
    : 'glass';
  const roofBaseY = frame.y + frame.height * Math.min(0.62, Math.max(0.15, shoulderRatio));
  const roofTriangleFrame = {
    x: frame.x,
    y: frame.y,
    width: frame.width,
    height: Math.max(1, roofBaseY - frame.y),
  };

  return (
    <G>
      {topPanel ? (
        <G clipPath="url(#editorFrameClip)">
          <GableTopFixedPanel
            frame={roofTriangleFrame}
            peakRatio={peakRatio}
            thickness={frameThickness}
            selected={topPanel.nodeId === selectedNodeId}
            hasInsectScreen={Boolean(topNode?.insectScreen)}
            infillType={topInfillType}
            profilePalette={profilePalette}
          />
        </G>
      ) : null}
      {bottomPanels.map((panel, index) => (
        <G key={panel.nodeId} clipPath="url(#editorFrameClip)">
          <DesignPanel
            panel={getDrawablePanelBounds(panel, frame, frameThickness, splitThickness)}
            index={index + 1}
            selected={panel.nodeId === selectedNodeId}
            profilePalette={profilePalette}
            infillType={
              glasslessProduction
                ? 'empty'
                : panelNodeById.get(panel.nodeId)?.glass?.glassTypeId === 'pvc-panel'
                ? 'pvc_panel'
                : 'glass'
            }
          />
        </G>
      ))}
      <G clipPath="url(#editorFrameClip)">
        {splitBounds.map((split) => (
          <SplitProfile
            key={split.nodeId}
            split={split}
            thickness={splitThickness}
            profilePalette={profilePalette}
          />
        ))}
        {bottomPanels.map((panel) =>
          panelNodeById.get(panel.nodeId)?.glass?.glassTypeId === 'pvc-panel' ? null : (
            <OpeningSymbol
              key={`${panel.nodeId}-opening`}
              bounds={getOpeningSymbolBounds(
                getDrawablePanelBounds(panel, frame, frameThickness, splitThickness),
              )}
              openingType={panel.openingType}
            />
          ),
        )}
      </G>
    </G>
  );
}

function GableTopFixedPanel({
  frame,
  peakRatio,
  thickness,
  selected,
  hasInsectScreen,
  infillType,
  profilePalette,
}: {
  frame: LayoutBounds;
  peakRatio: number;
  thickness: number;
  selected: boolean;
  hasInsectScreen: boolean;
  infillType: 'glass' | 'pvc_panel' | 'empty';
  profilePalette: ProfilePalette;
}) {
  const firstInset = Math.max(8, thickness + 4);
  const beadInset = firstInset + Math.max(8, thickness * 0.42);
  const gasketInset = beadInset + Math.max(4, thickness * 0.22);
  const glassInset = gasketInset + Math.max(7, thickness * 0.34);
  const outer = getTrianglePoints(frame.x, frame.y, frame.width, frame.height, peakRatio);
  const sashPoints = getInsetPolygonPoints(outer, firstInset);
  const beadPoints = getInsetPolygonPoints(outer, beadInset);
  const gasketPoints = getInsetPolygonPoints(outer, gasketInset);
  const glassPoints = getInsetPolygonPoints(outer, glassInset);
  const glassBounds = getPolygonBounds(glassPoints);
  const isPvcPanel = infillType === 'pvc_panel';
  const isEmpty = infillType === 'empty';

  if (!glassBounds) {
    return null;
  }

  return (
    <G>
      <Path
        d={`${polygonToPath(sashPoints)} ${polygonToPath(beadPoints)}`}
        fill={profilePalette.highlight}
        fillRule="evenodd"
        stroke={selected ? colors.primary : profilePalette.mid}
        strokeWidth={selected ? 2.2 : 1.1}
        strokeLinejoin="round"
      />
      <Path
        d={`${polygonToPath(beadPoints)} ${polygonToPath(gasketPoints)}`}
        fill={profilePalette.mid}
        fillRule="evenodd"
        stroke={profilePalette.stroke}
        strokeWidth={1}
        strokeLinejoin="round"
      />
      <Path
        d={polygonToPath(gasketPoints)}
        fill="none"
        stroke={profilePalette.gasket}
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
      <Path
        d={polygonToPath(glassPoints)}
        fill={isEmpty ? '#FBFDFB' : isPvcPanel ? '#F3F5F1' : 'url(#glassGradient)'}
        stroke={isEmpty ? '#C9D4CF' : '#AEBBB7'}
        {...(isEmpty ? { strokeDasharray: [5, 4] } : {})}
        strokeWidth={isEmpty ? 1.4 : 1.2}
        strokeLinejoin="round"
      />
      {isEmpty ? (
        <SvgText
          x={glassBounds.x + glassBounds.width / 2}
          y={glassBounds.y + glassBounds.height * 0.58}
          fill={colors.textSecondary}
          fontSize={10}
          fontWeight="700"
          textAnchor="middle"
        >
          CAMSIZ
        </SvgText>
      ) : isPvcPanel ? (
        <TrianglePvcPanelLines bounds={glassBounds} />
      ) : (
        <TriangleGlassShine bounds={glassBounds} />
      )}
      {hasInsectScreen ? (
        <Path
          d={polygonToPath(glassPoints)}
          fill="none"
          stroke={colors.primary}
          strokeDasharray="5 4"
          strokeWidth={1.5}
          strokeLinejoin="round"
        />
      ) : null}
      {selected ? <TriangleSelectionDots points={glassPoints} /> : null}
    </G>
  );
}

function TriangleOpeningSymbol({
  panel,
  bounds,
  openingType,
}: {
  panel: PanelBounds;
  bounds: LayoutBounds;
  openingType: PanelBounds['openingType'];
}) {
  if (openingType === 'fixed') {
    return null;
  }

  const stroke = '#1747FF';
  const pad = Math.max(6, Math.min(14, Math.min(bounds.width, bounds.height) * 0.1));
  const x1 = bounds.x + pad;
  const x2 = bounds.x + bounds.width - pad;
  const y1 = bounds.y + pad;
  const y2 = bounds.y + bounds.height - pad;
  const midX = bounds.x + bounds.width / 2;
  const midY = bounds.y + bounds.height / 2;

  if (openingType === 'open-left' || openingType === 'door-left') {
    return (
      <>
        <Line x1={x2} y1={y1} x2={x1} y2={midY} stroke={stroke} strokeWidth={1.6} />
        <Line x1={x2} y1={y2} x2={x1} y2={midY} stroke={stroke} strokeWidth={1.6} />
        <TriangleHandle x={x2 - 8} y={midY} vertical />
      </>
    );
  }

  if (openingType === 'open-right' || openingType === 'door-right') {
    return (
      <>
        <Line x1={x1} y1={y1} x2={x2} y2={midY} stroke={stroke} strokeWidth={1.6} />
        <Line x1={x1} y1={y2} x2={x2} y2={midY} stroke={stroke} strokeWidth={1.6} />
        <TriangleHandle x={x1 + 8} y={midY} vertical />
      </>
    );
  }

  if (openingType === 'tilt' || openingType === 'tilt-top') {
    return (
      <>
        <Path
          d={`M ${x1} ${y2} L ${midX} ${y1} L ${x2} ${y2}`}
          stroke={stroke}
          strokeWidth={1.6}
          fill="none"
        />
        <TriangleHandle x={midX} y={y2 - 7} vertical={false} />
      </>
    );
  }

  if (openingType === 'tilt-bottom') {
    return (
      <>
        <Path
          d={`M ${x1} ${y1} L ${midX} ${y2} L ${x2} ${y1}`}
          stroke={stroke}
          strokeWidth={1.6}
          fill="none"
        />
        <TriangleHandle x={midX} y={y1 + 7} vertical={false} />
      </>
    );
  }

  if (openingType === 'tilt-turn-left' || openingType === 'tilt-turn-right') {
    const sideOpening = openingType.endsWith('left') ? 'open-left' : 'open-right';

    return (
      <>
        <TriangleOpeningSymbol panel={panel} bounds={bounds} openingType={sideOpening} />
        <Path
          d={`M ${x1} ${y2} L ${midX} ${y1} L ${x2} ${y2}`}
          stroke={stroke}
          strokeWidth={1.35}
          fill="none"
        />
      </>
    );
  }

  return null;
}

function TriangleHandle({ x, y, vertical }: { x: number; y: number; vertical: boolean }) {
  return vertical ? (
    <Rect
      x={x - 2.5}
      y={y - 12}
      width={5}
      height={24}
      rx={2.5}
      fill="#B6BBB8"
      stroke={colors.surface}
      strokeWidth={1}
    />
  ) : (
    <Rect
      x={x - 12}
      y={y - 2.5}
      width={24}
      height={5}
      rx={2.5}
      fill="#B6BBB8"
      stroke={colors.surface}
      strokeWidth={1}
    />
  );
}

function TriangleSelectionDots({ points }: { points: Point[] }) {
  return (
    <>
      {points.map((point, index) => (
        <Circle
          key={`triangle-selection-${index}-${point.x}-${point.y}`}
          cx={point.x}
          cy={point.y}
          r={3}
          fill={colors.primary}
        />
      ))}
    </>
  );
}

function TriangleGlassShine({ bounds }: { bounds: LayoutBounds }) {
  return (
    <>
      <Line
        x1={bounds.x + bounds.width * 0.18}
        y1={bounds.y + bounds.height * 0.68}
        x2={bounds.x + bounds.width * 0.72}
        y2={bounds.y + bounds.height * 0.18}
        stroke="#FFFFFF"
        strokeOpacity={0.46}
        strokeWidth={1.1}
      />
      <Line
        x1={bounds.x + bounds.width * 0.34}
        y1={bounds.y + bounds.height * 0.86}
        x2={bounds.x + bounds.width * 0.92}
        y2={bounds.y + bounds.height * 0.34}
        stroke="#FFFFFF"
        strokeOpacity={0.28}
        strokeWidth={0.9}
      />
    </>
  );
}

function TrianglePvcPanelLines({ bounds }: { bounds: LayoutBounds }) {
  return (
    <>
      <Line
        x1={bounds.x + 5}
        y1={bounds.y + bounds.height * 0.42}
        x2={bounds.x + bounds.width - 5}
        y2={bounds.y + bounds.height * 0.42}
        stroke="#C8D0CC"
        strokeWidth={1.1}
      />
      <Line
        x1={bounds.x + 5}
        y1={bounds.y + bounds.height * 0.68}
        x2={bounds.x + bounds.width - 5}
        y2={bounds.y + bounds.height * 0.68}
        stroke="#C8D0CC"
        strokeWidth={1.1}
      />
    </>
  );
}

function getTrianglePoints(
  x: number,
  y: number,
  width: number,
  height: number,
  peakRatio: number,
): Point[] {
  const safePeakRatio = Math.min(0.8, Math.max(0.2, peakRatio));

  return [
    { x, y: y + height },
    { x: x + width * safePeakRatio, y },
    { x: x + width, y: y + height },
  ];
}

function clipPolygonWithRect(polygon: Point[], rect: NodeBounds): Point[] {
  const right = rect.x + rect.width;
  const bottom = rect.y + rect.height;
  const edges = [
    {
      inside: (point: Point) => point.x >= rect.x,
      intersect: (a: Point, b: Point) => intersectVertical(a, b, rect.x),
    },
    {
      inside: (point: Point) => point.x <= right,
      intersect: (a: Point, b: Point) => intersectVertical(a, b, right),
    },
    {
      inside: (point: Point) => point.y >= rect.y,
      intersect: (a: Point, b: Point) => intersectHorizontal(a, b, rect.y),
    },
    {
      inside: (point: Point) => point.y <= bottom,
      intersect: (a: Point, b: Point) => intersectHorizontal(a, b, bottom),
    },
  ];

  return edges.reduce((points, edge) => clipWithEdge(points, edge.inside, edge.intersect), polygon);
}

function clipWithEdge(
  polygon: Point[],
  isInside: (point: Point) => boolean,
  intersect: (start: Point, end: Point) => Point,
): Point[] {
  if (polygon.length === 0) {
    return [];
  }

  const output: Point[] = [];

  for (let index = 0; index < polygon.length; index += 1) {
    const current = polygon[index]!;
    const previous = polygon[(index + polygon.length - 1) % polygon.length]!;
    const currentInside = isInside(current);
    const previousInside = isInside(previous);

    if (currentInside) {
      if (!previousInside) {
        output.push(intersect(previous, current));
      }
      output.push(current);
    } else if (previousInside) {
      output.push(intersect(previous, current));
    }
  }

  return output;
}

function intersectVertical(start: Point, end: Point, x: number): Point {
  const denominator = end.x - start.x;
  const ratio = Math.abs(denominator) < 0.001 ? 0 : (x - start.x) / denominator;

  return {
    x,
    y: start.y + (end.y - start.y) * ratio,
  };
}

function intersectHorizontal(start: Point, end: Point, y: number): Point {
  const denominator = end.y - start.y;
  const ratio = Math.abs(denominator) < 0.001 ? 0 : (y - start.y) / denominator;

  return {
    x: start.x + (end.x - start.x) * ratio,
    y,
  };
}

function getPolygonBounds(points: Point[]): LayoutBounds | null {
  if (points.length === 0) {
    return null;
  }

  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const right = Math.max(...xs);
  const bottom = Math.max(...ys);

  return {
    x: left,
    y: top,
    width: Math.max(1, right - left),
    height: Math.max(1, bottom - top),
  };
}

function insetPolygonLikeBounds(points: Point[], bounds: LayoutBounds, inset: number): Point[] {
  const centerX = bounds.x + bounds.width / 2;
  const centerY = bounds.y + bounds.height / 2;

  return points.map((point) => {
    const dx = point.x - centerX;
    const dy = point.y - centerY;
    const length = Math.max(1, Math.sqrt(dx * dx + dy * dy));

    return {
      x: point.x - (dx / length) * inset,
      y: point.y - (dy / length) * inset,
    };
  });
}

function toPointsAttribute(points: Point[]): string {
  return points.map((point) => `${point.x},${point.y}`).join(' ');
}

function isPanelUnderArchCurve(panel: PanelBounds, frame: NodeBounds, archHeight: number): boolean {
  return panel.y <= frame.y + getSafeArchHeight(frame.width, frame.height, archHeight) + 1;
}

function buildArchPanelPath(
  panel: PanelBounds,
  frame: NodeBounds,
  archHeight: number,
  inset: number,
): string {
  return polygonToPath(buildArchPanelPoints(panel, frame, archHeight, inset));
}

function buildArchPanelPoints(
  panel: PanelBounds,
  frame: NodeBounds,
  archHeight: number,
  inset: number,
): Point[] {
  const left = panel.x + inset;
  const right = panel.x + panel.width - inset;
  const bottom = panel.y + panel.height - inset;
  const top = panel.y + inset;
  const width = Math.max(1, right - left);
  const topPoints = Array.from({ length: 9 }, (_, index) => {
    const x = left + (width * index) / 8;
    return {
      x,
      y: Math.max(top, getArchTopYAtX(x, frame.x, frame.y, frame.width, frame.height, archHeight) + inset),
    };
  }).filter((point) => point.y < bottom - 1);

  if (topPoints.length < 2) {
    return [
      { x: left, y: bottom },
      { x: left, y: top },
      { x: right, y: top },
      { x: right, y: bottom },
    ];
  }

  return [
    { x: left, y: bottom },
    ...topPoints,
    { x: right, y: bottom },
  ];
}

function getArchTopYAtX(
  px: number,
  x: number,
  y: number,
  width: number,
  height: number,
  archHeight: number,
): number {
  const safeArchHeight = getSafeArchHeight(width, height, archHeight);
  return y + calculateCircularArchYAtX(px - x, width, safeArchHeight);
}

function getSafeArchHeight(width: number, height: number, archHeight: number): number {
  return Math.min(height * 0.46, width / 2, Math.max(20, archHeight));
}

function getDrawablePanelBounds(
  panel: PanelBounds,
  frame: NodeBounds,
  frameThickness: number,
  splitThickness: number,
): PanelBounds {
  const tolerance = 0.8;
  const frameRight = frame.x + frame.width;
  const frameBottom = frame.y + frame.height;
  const panelRight = panel.x + panel.width;
  const panelBottom = panel.y + panel.height;
  const halfSplit = Math.max(4, splitThickness / 2);
  const leftTrim = Math.abs(panel.x - frame.x) <= tolerance ? frameThickness : halfSplit;
  const rightTrim = Math.abs(panelRight - frameRight) <= tolerance ? frameThickness : halfSplit;
  const topTrim = Math.abs(panel.y - frame.y) <= tolerance ? frameThickness : halfSplit;
  const bottomTrim = Math.abs(panelBottom - frameBottom) <= tolerance ? frameThickness : halfSplit;

  return {
    ...panel,
    x: panel.x + leftTrim,
    y: panel.y + topTrim,
    width: Math.max(1, panel.width - leftTrim - rightTrim),
    height: Math.max(1, panel.height - topTrim - bottomTrim),
  };
}

function getOpeningSymbolBounds(panel: PanelBounds): PanelBounds {
  const inset = Math.max(8, Math.min(18, Math.min(panel.width, panel.height) * 0.08));

  return {
    ...panel,
    x: panel.x + inset,
    y: panel.y + inset,
    width: Math.max(1, panel.width - inset * 2),
    height: Math.max(1, panel.height - inset * 2),
  };
}

function RollerShutterBox({
  x,
  y,
  width,
  height,
  fill = '#C9D0CF',
  stroke = '#6F7B78',
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  fill?: string;
  stroke?: string;
}) {
  const lineCount = Math.max(3, Math.floor(height / 9));
  const lines = Array.from(
    { length: lineCount },
    (_, index) => y + ((index + 1) * height) / (lineCount + 1),
  );

  return (
    <G>
      <Rect
        x={x + 5}
        y={y + 5}
        width={Math.max(0, width - 10)}
        height={Math.max(0, height - 10)}
        fill={fill}
        stroke={stroke}
        strokeWidth={1.5}
      />
      {lines.map((lineY, index) => (
        <Line
          key={`shutter-${index}`}
          x1={x + 12}
          y1={lineY}
          x2={x + width - 12}
          y2={lineY}
          stroke={stroke}
          strokeOpacity={0.72}
          strokeWidth={1}
        />
      ))}
    </G>
  );
}

function RollerShutterSampleWindow({
  frame,
  profilePalette,
  shutterColorId,
}: {
  frame: NodeBounds;
  profilePalette: ProfilePalette;
  shutterColorId?: string | null;
}) {
  const boxHeight = Math.max(18, Math.min(42, frame.height * 0.16));
  const windowY = frame.y + boxHeight;
  const windowHeight = Math.max(1, frame.height - boxHeight);
  const frameThickness = Math.max(7, Math.min(16, Math.min(frame.width, windowHeight) * 0.07));
  const mullionWidth = Math.max(5, Math.min(12, frameThickness * 0.72));
  const glassInset = frameThickness + 5;
  const shutterDropHeight = Math.max(28, windowHeight * 0.52);
  const shutterPalette = getShutterPreviewPalette(shutterColorId);
  const leftGlass = {
    x: frame.x + glassInset,
    y: windowY + glassInset,
    width: Math.max(1, frame.width / 2 - glassInset - mullionWidth / 2),
    height: Math.max(1, windowHeight - glassInset * 2),
  };
  const rightGlass = {
    x: frame.x + frame.width / 2 + mullionWidth / 2,
    y: windowY + glassInset,
    width: Math.max(1, frame.width / 2 - glassInset - mullionWidth / 2),
    height: Math.max(1, windowHeight - glassInset * 2),
  };

  return (
    <G>
      <Rect
        x={frame.x}
        y={frame.y}
        width={frame.width}
        height={boxHeight}
        fill={shutterPalette.box}
        stroke={shutterPalette.stroke}
        strokeWidth={1.5}
      />
      <Line
        x1={frame.x + 8}
        y1={frame.y + boxHeight * 0.55}
        x2={frame.x + frame.width - 8}
        y2={frame.y + boxHeight * 0.55}
        stroke={shutterPalette.stroke}
        strokeOpacity={0.6}
        strokeWidth={1}
      />
      <Rect
        x={frame.x}
        y={windowY}
        width={frame.width}
        height={windowHeight}
        fill={profilePalette.mid}
        stroke={profilePalette.stroke}
        strokeWidth={2}
      />
      <Rect
        x={frame.x + frameThickness}
        y={windowY + frameThickness}
        width={Math.max(1, frame.width - frameThickness * 2)}
        height={Math.max(1, windowHeight - frameThickness * 2)}
        fill={profilePalette.highlight}
        stroke={profilePalette.innerLine}
        strokeWidth={1}
      />
      {[leftGlass, rightGlass].map((glass, index) => (
        <G key={`sample-glass-${index}`}>
          <Rect
            x={glass.x}
            y={glass.y}
            width={glass.width}
            height={glass.height}
            fill="url(#glassGradient)"
            stroke="#9FB0AD"
            strokeWidth={1.1}
          />
          <Line
            x1={glass.x + glass.width * 0.18}
            y1={glass.y + 5}
            x2={glass.x + glass.width - 5}
            y2={glass.y + glass.height * 0.45}
            stroke="#FFFFFF"
            strokeOpacity={0.58}
            strokeWidth={1.2}
          />
        </G>
      ))}
      <Rect
        x={frame.x + frame.width / 2 - mullionWidth / 2}
        y={windowY + frameThickness}
        width={mullionWidth}
        height={Math.max(1, windowHeight - frameThickness * 2)}
        fill={profilePalette.mid}
        stroke={profilePalette.stroke}
        strokeWidth={1}
      />
      <RollerShutterBox
        x={frame.x + frameThickness * 0.55}
        y={windowY + frameThickness * 0.55}
        width={Math.max(1, frame.width - frameThickness * 1.1)}
        height={Math.min(shutterDropHeight, windowHeight - frameThickness * 1.1)}
        fill={shutterPalette.lamel}
        stroke={shutterPalette.stroke}
      />
      <Rect
        x={frame.x + frameThickness * 0.55}
        y={windowY + frameThickness * 0.55 + Math.min(shutterDropHeight, windowHeight - frameThickness * 1.1) - 2}
        width={Math.max(1, frame.width - frameThickness * 1.1)}
        height={4}
        fill={shutterPalette.stroke}
        opacity={0.9}
      />
    </G>
  );
}

function getShutterPreviewPalette(colorId?: string | null): {
  box: string;
  lamel: string;
  stroke: string;
} {
  switch (colorId) {
    case 'anthracite':
      return { box: '#5D6665', lamel: '#737D7B', stroke: '#313A39' };
    case 'cream':
      return { box: '#EEE4CB', lamel: '#F5EBD4', stroke: '#B7A987' };
    case 'golden-oak':
      return { box: '#B88749', lamel: '#C99B5D', stroke: '#7A552E' };
    case 'walnut':
      return { box: '#7A563B', lamel: '#8A6548', stroke: '#4D3524' };
    default:
      return { box: '#DDE2E0', lamel: '#C9D0CF', stroke: '#6F7B78' };
  }
}

function BeveledRect({
  x,
  y,
  width,
  height,
  inset,
  profilePalette,
  selected,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  inset: number;
  profilePalette: ProfilePalette;
  selected: boolean;
}) {
  const left = x;
  const top = y;
  const right = x + width;
  const bottom = y + height;
  const innerLeft = x + inset;
  const innerTop = y + inset;
  const innerRight = x + width - inset;
  const innerBottom = y + height - inset;

  return (
    <G>
      <Polygon
        points={`${left},${top} ${right},${top} ${innerRight},${innerTop} ${innerLeft},${innerTop}`}
        fill={profilePalette.highlight}
        stroke={selected ? colors.primary : profilePalette.stroke}
        strokeWidth={selected ? 2.2 : 1}
      />
      <Polygon
        points={`${right},${top} ${right},${bottom} ${innerRight},${innerBottom} ${innerRight},${innerTop}`}
        fill={profilePalette.mid}
        stroke={profilePalette.stroke}
        strokeWidth={1}
      />
      <Polygon
        points={`${left},${bottom} ${right},${bottom} ${innerRight},${innerBottom} ${innerLeft},${innerBottom}`}
        fill={profilePalette.shadow}
        stroke={profilePalette.stroke}
        strokeWidth={1}
      />
      <Polygon
        points={`${left},${top} ${innerLeft},${innerTop} ${innerLeft},${innerBottom} ${left},${bottom}`}
        fill={profilePalette.mid}
        stroke={profilePalette.stroke}
        strokeWidth={1}
      />
      <Rect
        x={innerLeft}
        y={innerTop}
        width={Math.max(0, innerRight - innerLeft)}
        height={Math.max(0, innerBottom - innerTop)}
        fill="none"
        stroke={profilePalette.innerLine}
        strokeWidth={1}
      />
      <ProfileGrooveRect
        x={innerLeft + inset * 0.18}
        y={innerTop + inset * 0.18}
        width={Math.max(0, innerRight - innerLeft - inset * 0.36)}
        height={Math.max(0, innerBottom - innerTop - inset * 0.36)}
        profilePalette={profilePalette}
      />
    </G>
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
  return polygonToPath(getGablePoints(x, y, width, height, peakRatio, shoulderRatio));
}

function getGablePoints(
  x: number,
  y: number,
  width: number,
  height: number,
  peakRatio = 0.5,
  shoulderRatio = 0.34,
): Point[] {
  const peakX = x + width * Math.min(0.8, Math.max(0.2, peakRatio));
  const shoulderY = y + height * Math.min(0.6, Math.max(0.15, shoulderRatio));

  return [
    { x, y: y + height },
    { x, y: shoulderY },
    { x: peakX, y },
    { x: x + width, y: shoulderY },
    { x: x + width, y: y + height },
  ];
}

function getSlopedTopFramePath(
  x: number,
  y: number,
  width: number,
  height: number,
  highSide: 'left' | 'right' = 'left',
  shoulderRatio = 0.24,
): string {
  return polygonToPath(getSlopedTopPoints(x, y, width, height, highSide, shoulderRatio));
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
  return polygonToPath(getInsetSlopedTopPoints(x, y, width, height, highSide, shoulderRatio, inset));
}

function getInsetSlopedTopPoints(
  x: number,
  y: number,
  width: number,
  height: number,
  highSide: 'left' | 'right',
  shoulderRatio: number,
  inset: number,
): Point[] {
  return getInsetPolygonPoints(getSlopedTopPoints(x, y, width, height, highSide, shoulderRatio), inset);
}

function getSlopedTopPoints(
  x: number,
  y: number,
  width: number,
  height: number,
  highSide: 'left' | 'right',
  shoulderRatio: number,
): Point[] {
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
  return polygonToPath(getInsetTrianglePoints(x, y, width, height, peakRatio, inset));
}

function getInsetTrianglePoints(
  x: number,
  y: number,
  width: number,
  height: number,
  peakRatio: number,
  inset: number,
): Point[] {
  return getInsetPolygonPoints(getTrianglePoints(x, y, width, height, peakRatio), inset);
}

function getInsetPolygonPoints(outer: Point[], inset: number): Point[] {
  const centroid = getPolygonCentroid(outer);
  const lines = outer.map((point, index) =>
    offsetLineTowardPoint(point, outer[(index + 1) % outer.length]!, centroid, inset),
  );

  return lines.map((line, index) =>
    intersectLines(line, lines[(index + lines.length - 1) % lines.length]!),
  );
}

type OffsetLine = {
  a: number;
  b: number;
  c: number;
};

function offsetLineTowardPoint(
  start: Point,
  end: Point,
  target: Point,
  distance: number,
): OffsetLine {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.max(1, Math.sqrt(dx * dx + dy * dy));
  const a = dy / length;
  const b = -dx / length;
  const c = -(a * start.x + b * start.y);
  const targetSide = a * target.x + b * target.y + c;

  return {
    a,
    b,
    c: c + Math.sign(targetSide || 1) * distance,
  };
}

function intersectLines(first: OffsetLine, second: OffsetLine): Point {
  const determinant = first.a * second.b - second.a * first.b;

  if (Math.abs(determinant) < 0.001) {
    return { x: 0, y: 0 };
  }

  return {
    x: (first.b * second.c - second.b * first.c) / determinant,
    y: (first.c * second.a - second.c * first.a) / determinant,
  };
}

function polygonToPath(points: Point[]): string {
  return points
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`)
    .concat('Z')
    .join(' ');
}

function getPolygonCentroid(points: Point[]): Point {
  const totals = points.reduce(
    (current, point) => ({ x: current.x + point.x, y: current.y + point.y }),
    { x: 0, y: 0 },
  );

  return {
    x: totals.x / Math.max(1, points.length),
    y: totals.y / Math.max(1, points.length),
  };
}

function movePointToward(point: Point, target: Point, distance: number): Point {
  const dx = target.x - point.x;
  const dy = target.y - point.y;
  const length = Math.max(1, Math.sqrt(dx * dx + dy * dy));

  return {
    x: point.x + (dx / length) * distance,
    y: point.y + (dy / length) * distance,
  };
}

function getPanelDrawingInsets(
  panel: PanelBounds,
  hasSash: boolean,
): { profileInset: number; glassInset: number } {
  const shortestSide = Math.max(1, Math.min(panel.width, panel.height));
  const maxGlassInset = Math.max(4, Math.min(18, panel.width * 0.27, panel.height * 0.27));
  const wantedProfileInset = hasSash
    ? Math.max(5, Math.min(17, shortestSide * 0.09))
    : Math.max(4, Math.min(13, shortestSide * 0.07));
  const profileInset = Math.max(3, Math.min(wantedProfileInset, maxGlassInset * 0.62));
  const wantedBeadInset = Math.max(2, Math.min(8, shortestSide * 0.04));
  const beadInset = Math.max(1.5, Math.min(wantedBeadInset, maxGlassInset - profileInset));

  return {
    profileInset,
    glassInset: Math.min(maxGlassInset, profileInset + beadInset),
  };
}

function FixedGlassFrame({
  x,
  y,
  width,
  height,
  inset,
  profilePalette,
  selected,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  inset: number;
  profilePalette: ProfilePalette;
  selected: boolean;
}) {
  if (width <= 0 || height <= 0) {
    return null;
  }

  return (
    <G>
      <Rect
        x={x}
        y={y}
        width={width}
        height={height}
        fill={profilePalette.mid}
        stroke={selected ? colors.primary : profilePalette.stroke}
        strokeWidth={selected ? 2 : 1.1}
      />
      <Rect
        x={x + inset}
        y={y + inset}
        width={Math.max(0, width - inset * 2)}
        height={Math.max(0, height - inset * 2)}
        fill={profilePalette.highlight}
        stroke={profilePalette.innerLine}
        strokeWidth={1}
      />
      <ProfileGrooveRect
        x={x + inset * 0.45}
        y={y + inset * 0.45}
        width={Math.max(0, width - inset * 0.9)}
        height={Math.max(0, height - inset * 0.9)}
        profilePalette={profilePalette}
      />
    </G>
  );
}

function PvcPanelDetail({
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
  return (
    <G>
      <Line
        x1={x + width * 0.12}
        y1={y + height * 0.33}
        x2={x + width * 0.88}
        y2={y + height * 0.33}
        stroke="#C8D0CC"
        strokeWidth={1.2}
      />
      <Line
        x1={x + width * 0.12}
        y1={y + height * 0.66}
        x2={x + width * 0.88}
        y2={y + height * 0.66}
        stroke="#C8D0CC"
        strokeWidth={1.2}
      />
      <Rect
        x={x + 4}
        y={y + 4}
        width={Math.max(0, width - 8)}
        height={Math.max(0, height - 8)}
        fill="none"
        stroke="#D4DBD7"
        strokeWidth={0.9}
      />
    </G>
  );
}

function GlassUnitDetail({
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
  const edgeOffset = Math.max(3, Math.min(7, Math.min(width, height) * 0.045));
  const shineOffset = Math.max(8, Math.min(18, Math.min(width, height) * 0.16));

  return (
    <G>
      <Rect
        x={x + edgeOffset}
        y={y + edgeOffset}
        width={Math.max(0, width - edgeOffset * 2)}
        height={Math.max(0, height - edgeOffset * 2)}
        fill="none"
        stroke={profilePalette.gasket}
        strokeOpacity={0.45}
        strokeWidth={0.8}
      />
      <Line
        x1={x + shineOffset}
        y1={y + 4}
        x2={x + width - 4}
        y2={y + height - shineOffset}
        stroke="#FFFFFF"
        strokeOpacity={0.55}
        strokeWidth={1.2}
      />
    </G>
  );
}

function ProfileGrooveRect({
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
  if (width <= 0 || height <= 0) {
    return null;
  }

  return (
    <Rect
      x={x}
      y={y}
      width={width}
      height={height}
      fill="none"
      stroke={profilePalette.profileLine}
      strokeOpacity={0.7}
      strokeWidth={0.8}
    />
  );
}

function InsectScreenOverlay({ panel, inset }: { panel: PanelBounds; inset: number }) {
  const x = panel.x + inset + 2;
  const y = panel.y + inset + 2;
  const width = Math.max(0, panel.width - (inset + 2) * 2);
  const height = Math.max(0, panel.height - (inset + 2) * 2);
  const meshCount = Math.max(2, Math.min(7, Math.floor(width / 14)));
  const meshLines = Array.from(
    { length: meshCount },
    (_, index) => x + ((index + 1) * width) / (meshCount + 1),
  );
  const arrowY = y + height / 2;
  const arrowX = x + width / 2;

  return (
    <G>
      <Rect
        x={x}
        y={y}
        width={width}
        height={height}
        fill="none"
        stroke="#166E61"
        strokeDasharray="4 3"
        strokeWidth={1.4}
      />
      {meshLines.map((lineX, index) => (
        <Line
          key={`screen-${panel.nodeId}-${index}`}
          x1={lineX}
          y1={y + 3}
          x2={lineX}
          y2={y + height - 3}
          stroke="#166E61"
          strokeOpacity={0.28}
          strokeWidth={0.8}
        />
      ))}
      {panel.insectScreen === 'sliding-horizontal' ? (
        <Path
          d={`M ${x + width * 0.25} ${arrowY} L ${x + width * 0.75} ${arrowY} M ${x + width * 0.25 + 6} ${arrowY - 5} L ${x + width * 0.25} ${arrowY} L ${x + width * 0.25 + 6} ${arrowY + 5} M ${x + width * 0.75 - 6} ${arrowY - 5} L ${x + width * 0.75} ${arrowY} L ${x + width * 0.75 - 6} ${arrowY + 5}`}
          stroke="#166E61"
          strokeWidth={1.5}
          fill="none"
        />
      ) : null}
      {panel.insectScreen === 'sliding-vertical' ? (
        <Path
          d={`M ${arrowX} ${y + height * 0.25} L ${arrowX} ${y + height * 0.75} M ${arrowX - 5} ${y + height * 0.25 + 6} L ${arrowX} ${y + height * 0.25} L ${arrowX + 5} ${y + height * 0.25 + 6} M ${arrowX - 5} ${y + height * 0.75 - 6} L ${arrowX} ${y + height * 0.75} L ${arrowX + 5} ${y + height * 0.75 - 6}`}
          stroke="#166E61"
          strokeWidth={1.5}
          fill="none"
        />
      ) : null}
    </G>
  );
}

function MountingFrameBackdrop({
  frame,
  thickness,
  profilePalette,
}: {
  frame: NodeBounds;
  thickness: number;
  profilePalette: ProfilePalette;
}) {
  const reveal = Math.max(8, Math.min(18, thickness * 0.75));
  const tapeInset = Math.max(3, Math.min(8, thickness * 0.32));

  return (
    <G>
      <Rect
        x={frame.x - reveal}
        y={frame.y - reveal}
        width={frame.width + reveal * 2}
        height={frame.height + reveal * 2}
        fill={profilePalette.gasket}
        opacity={0.28}
      />
      <Rect
        x={frame.x - tapeInset}
        y={frame.y - tapeInset}
        width={frame.width + tapeInset * 2}
        height={frame.height + tapeInset * 2}
        fill={profilePalette.stroke}
        opacity={0.42}
      />
    </G>
  );
}

type ProfilePalette = {
  outer: string;
  inner: string;
  highlight: string;
  innerLine: string;
  gasket: string;
  mid: string;
  profileLine: string;
  shadow: string;
  stroke: string;
};

function getProfilePalette(hexValue: string): ProfilePalette {
  const inner = mixHex(hexValue, '#FFFFFF', 0.22);

  return {
    outer: hexValue,
    inner,
    highlight: mixHex(inner, '#FFFFFF', 0.72),
    innerLine: mixHex(inner, '#8E9995', 0.2),
    gasket: mixHex('#17211E', hexValue, 0.18),
    mid: mixHex(inner, '#D9DEDC', 0.38),
    profileLine: mixHex(hexValue, '#24302C', 0.22),
    shadow: mixHex(inner, '#7F8985', 0.28),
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

function DimensionLine({
  orientation,
  x1,
  y1,
  x2,
  y2,
  label,
}: {
  orientation: 'horizontal' | 'vertical';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  label: string;
}) {
  const midX = (x1 + x2) / 2;
  const midY = (y1 + y2) / 2;
  const tick = 4;
  const labelWidth = Math.max(50, label.length * 6.3);
  const labelHeight = 18;
  const verticalLabelX = Math.max(x1, labelWidth / 2 + 4);

  if (orientation === 'horizontal') {
    return (
      <>
        <Line x1={x1} y1={y1} x2={x2} y2={y2} stroke={colors.textSecondary} strokeWidth={1} />
        <Line
          x1={x1}
          y1={y1 - tick}
          x2={x1}
          y2={y1 + tick}
          stroke={colors.textSecondary}
          strokeWidth={1}
        />
        <Line
          x1={x2}
          y1={y2 - tick}
          x2={x2}
          y2={y2 + tick}
          stroke={colors.textSecondary}
          strokeWidth={1}
        />
        <Rect
          x={midX - labelWidth / 2}
          y={y1 - labelHeight / 2}
          width={labelWidth}
          height={labelHeight}
          rx={4}
          fill="#FFFFFF"
          stroke="#D5E1DC"
          strokeWidth={0.8}
        />
        <SvgText
          x={midX}
          y={y1 + 4}
          fontSize={10.5}
          fontWeight="700"
          textAnchor="middle"
          fill="#24352F"
        >
          {label}
        </SvgText>
      </>
    );
  }

  return (
    <>
      <Line x1={x1} y1={y1} x2={x2} y2={y2} stroke={colors.textSecondary} strokeWidth={1} />
      <Line
        x1={x1 - tick}
        y1={y1}
        x2={x1 + tick}
        y2={y1}
        stroke={colors.textSecondary}
        strokeWidth={1}
      />
      <Line
        x1={x2 - tick}
        y1={y2}
        x2={x2 + tick}
        y2={y2}
        stroke={colors.textSecondary}
        strokeWidth={1}
      />
      <Rect
        x={verticalLabelX - labelWidth / 2}
        y={midY - labelHeight / 2}
        width={labelWidth}
        height={labelHeight}
        rx={4}
        fill="#FFFFFF"
        stroke="#D5E1DC"
        strokeWidth={0.8}
      />
      <SvgText
        x={verticalLabelX}
        y={midY + 4}
        fontSize={10.5}
        fontWeight="700"
        textAnchor="middle"
        fill="#24352F"
      >
        {label}
      </SvgText>
    </>
  );
}

function FrameProfileOverlay({
  frame,
  framePath,
  innerFramePath,
  usesPath,
  thickness,
  profilePalette,
}: {
  frame: NodeBounds;
  framePath: string;
  innerFramePath: string;
  usesPath: boolean;
  thickness: number;
  profilePalette: ProfilePalette;
}) {
  if (usesPath) {
    return (
      <>
        <Path
          d={framePath}
          fill="none"
          stroke={profilePalette.outer}
          strokeWidth={thickness}
          strokeLinejoin="round"
        />
        <Path
          d={framePath}
          fill="none"
          stroke={profilePalette.mid}
          strokeWidth={Math.max(1, thickness * 0.62)}
          strokeLinejoin="round"
        />
        <Path
          d={framePath}
          fill="none"
          stroke={profilePalette.stroke}
          strokeWidth={2.6}
          strokeLinejoin="round"
        />
        <Path
          d={innerFramePath}
          fill="none"
          stroke={profilePalette.highlight}
          strokeWidth={2}
          strokeLinejoin="round"
        />
      </>
    );
  }

  const inset = Math.min(thickness, Math.min(frame.width, frame.height) * 0.18);
  const left = frame.x;
  const top = frame.y;
  const right = frame.x + frame.width;
  const bottom = frame.y + frame.height;
  const innerLeft = frame.x + inset;
  const innerTop = frame.y + inset;
  const innerRight = frame.x + frame.width - inset;
  const innerBottom = frame.y + frame.height - inset;

  return (
    <>
      <Polygon
        points={`${left},${top} ${right},${top} ${innerRight},${innerTop} ${innerLeft},${innerTop}`}
        fill={profilePalette.highlight}
        stroke={profilePalette.stroke}
        strokeWidth={1.2}
      />
      <Polygon
        points={`${right},${top} ${right},${bottom} ${innerRight},${innerBottom} ${innerRight},${innerTop}`}
        fill={profilePalette.mid}
        stroke={profilePalette.stroke}
        strokeWidth={1.2}
      />
      <Polygon
        points={`${left},${bottom} ${right},${bottom} ${innerRight},${innerBottom} ${innerLeft},${innerBottom}`}
        fill={profilePalette.shadow}
        stroke={profilePalette.stroke}
        strokeWidth={1.2}
      />
      <Polygon
        points={`${left},${top} ${innerLeft},${innerTop} ${innerLeft},${innerBottom} ${left},${bottom}`}
        fill={profilePalette.mid}
        stroke={profilePalette.stroke}
        strokeWidth={1.2}
      />
      <Rect
        x={innerLeft}
        y={innerTop}
        width={Math.max(0, innerRight - innerLeft)}
        height={Math.max(0, innerBottom - innerTop)}
        fill="none"
        stroke={profilePalette.highlight}
        strokeWidth={1.2}
      />
      <ProfileGrooveRect
        x={innerLeft + inset * 0.22}
        y={innerTop + inset * 0.22}
        width={Math.max(0, innerRight - innerLeft - inset * 0.44)}
        height={Math.max(0, innerBottom - innerTop - inset * 0.44)}
        profilePalette={profilePalette}
      />
    </>
  );
}

function ArchFrameProfileOverlay({
  frame,
  archHeight,
  thickness,
  profilePalette,
}: {
  frame: NodeBounds;
  archHeight: number;
  thickness: number;
  profilePalette: ProfilePalette;
}) {
  const inset = Math.min(thickness, Math.min(frame.width, frame.height) * 0.18);
  const outerPath = getFramePath(frame.x, frame.y, frame.width, frame.height, archHeight);
  const innerPath = getInsetFramePath(frame.x, frame.y, frame.width, frame.height, archHeight, inset);
  const highlightPath = getInsetFramePath(
    frame.x,
    frame.y,
    frame.width,
    frame.height,
    archHeight,
    inset * 0.34,
  );
  const groovePath = getInsetFramePath(
    frame.x,
    frame.y,
    frame.width,
    frame.height,
    archHeight,
    inset * 0.68,
  );
  const shoulderY = frame.y + getSafeArchHeight(frame.width, frame.height, archHeight);
  const lowerGrooveY = frame.y + frame.height - inset * 0.52;

  return (
    <G>
      <Path
        d={outerPath}
        fill="none"
        stroke={profilePalette.outer}
        strokeWidth={Math.max(1, inset * 1.32)}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <Path
        d={`${outerPath} ${innerPath}`}
        fill={profilePalette.mid}
        fillRule="evenodd"
        stroke={profilePalette.stroke}
        strokeWidth={1.2}
        strokeLinejoin="round"
      />
      <Path
        d={highlightPath}
        fill="none"
        stroke={profilePalette.highlight}
        strokeOpacity={0.92}
        strokeWidth={1.35}
        strokeLinejoin="round"
      />
      <Path
        d={groovePath}
        fill="none"
        stroke={profilePalette.profileLine}
        strokeOpacity={0.58}
        strokeWidth={0.9}
        strokeLinejoin="round"
      />
      <Line
        x1={frame.x + inset * 0.48}
        y1={shoulderY + inset * 0.28}
        x2={frame.x + inset * 0.48}
        y2={lowerGrooveY}
        stroke={profilePalette.highlight}
        strokeOpacity={0.78}
        strokeWidth={1.1}
      />
      <Line
        x1={frame.x + frame.width - inset * 0.48}
        y1={shoulderY + inset * 0.28}
        x2={frame.x + frame.width - inset * 0.48}
        y2={lowerGrooveY}
        stroke={profilePalette.shadow}
        strokeOpacity={0.7}
        strokeWidth={1.1}
      />
      <Line
        x1={frame.x + inset * 0.72}
        y1={lowerGrooveY}
        x2={frame.x + frame.width - inset * 0.72}
        y2={lowerGrooveY}
        stroke={profilePalette.shadow}
        strokeOpacity={0.72}
        strokeWidth={1.1}
      />
      <Path
        d={outerPath}
        fill="none"
        stroke={colors.textPrimary}
        strokeWidth={2.2}
        strokeLinejoin="round"
      />
      <Path
        d={innerPath}
        fill="none"
        stroke={profilePalette.highlight}
        strokeWidth={1.7}
        strokeLinejoin="round"
      />
    </G>
  );
}

function SlopedFrameProfileOverlay({
  frame,
  highSide,
  shoulderRatio,
  thickness,
  profilePalette,
}: {
  frame: NodeBounds;
  highSide: 'left' | 'right';
  shoulderRatio: number;
  thickness: number;
  profilePalette: ProfilePalette;
}) {
  const inset = Math.min(thickness, Math.min(frame.width, frame.height) * 0.18);
  const outer = getSlopedTopPoints(frame.x, frame.y, frame.width, frame.height, highSide, shoulderRatio);
  const inner = getInsetSlopedTopPoints(
    frame.x,
    frame.y,
    frame.width,
    frame.height,
    highSide,
    shoulderRatio,
    inset,
  );
  const [outerTopLeft, outerTopRight, outerBottomRight, outerBottomLeft] = outer;
  const [innerTopLeft, innerTopRight, innerBottomRight, innerBottomLeft] = inner;

  if (!outerTopLeft || !outerTopRight || !outerBottomRight || !outerBottomLeft || !innerTopLeft || !innerTopRight || !innerBottomRight || !innerBottomLeft) {
    return null;
  }

  return (
    <G>
      <Path
        d={polygonToPath(outer)}
        fill="none"
        stroke={profilePalette.mid}
        strokeWidth={Math.max(1, inset * 1.22)}
        strokeLinejoin="miter"
        strokeLinecap="square"
      />
      <Polygon
        points={toPointsAttribute([outerTopLeft, outerTopRight, innerTopRight, innerTopLeft])}
        fill={profilePalette.highlight}
        stroke={profilePalette.stroke}
        strokeWidth={1.2}
      />
      <Polygon
        points={toPointsAttribute([outerTopRight, outerBottomRight, innerBottomRight, innerTopRight])}
        fill={profilePalette.mid}
        stroke={profilePalette.stroke}
        strokeWidth={1.2}
      />
      <Polygon
        points={toPointsAttribute([outerBottomLeft, outerBottomRight, innerBottomRight, innerBottomLeft])}
        fill={profilePalette.shadow}
        stroke={profilePalette.stroke}
        strokeWidth={1.2}
      />
      <Polygon
        points={toPointsAttribute([outerTopLeft, innerTopLeft, innerBottomLeft, outerBottomLeft])}
        fill={profilePalette.mid}
        stroke={profilePalette.stroke}
        strokeWidth={1.2}
      />
      <Path
        d={polygonToPath(inner)}
        fill="none"
        stroke={profilePalette.highlight}
        strokeWidth={1.4}
      />
      <Path
        d={polygonToPath(outer)}
        fill="none"
        stroke={colors.textPrimary}
        strokeWidth={2.2}
      />
    </G>
  );
}

function GableFrameProfileOverlay({
  frame,
  peakRatio,
  shoulderRatio,
  thickness,
  profilePalette,
}: {
  frame: NodeBounds;
  peakRatio: number;
  shoulderRatio: number;
  thickness: number;
  profilePalette: ProfilePalette;
}) {
  const inset = Math.min(thickness, Math.min(frame.width, frame.height) * 0.16);
  const outer = getGablePoints(frame.x, frame.y, frame.width, frame.height, peakRatio, shoulderRatio);
  const inner = getInsetPolygonPoints(outer, inset);
  const [outerBottomLeft, outerLeftShoulder, outerPeak, outerRightShoulder, outerBottomRight] = outer;
  const [innerBottomLeft, innerLeftShoulder, innerPeak, innerRightShoulder, innerBottomRight] = inner;

  if (!outerBottomLeft || !outerLeftShoulder || !outerPeak || !outerRightShoulder || !outerBottomRight || !innerBottomLeft || !innerLeftShoulder || !innerPeak || !innerRightShoulder || !innerBottomRight) {
    return null;
  }

  return (
    <G>
      <Path
        d={polygonToPath(outer)}
        fill="none"
        stroke={profilePalette.mid}
        strokeWidth={Math.max(1, inset * 1.22)}
        strokeLinejoin="miter"
        strokeLinecap="square"
      />
      <Polygon
        points={toPointsAttribute([outerLeftShoulder, outerPeak, innerPeak, innerLeftShoulder])}
        fill={profilePalette.highlight}
        stroke={profilePalette.stroke}
        strokeWidth={1.2}
      />
      <Polygon
        points={toPointsAttribute([outerPeak, outerRightShoulder, innerRightShoulder, innerPeak])}
        fill={profilePalette.highlight}
        stroke={profilePalette.stroke}
        strokeWidth={1.2}
      />
      <Polygon
        points={toPointsAttribute([outerLeftShoulder, outerRightShoulder, innerRightShoulder, innerLeftShoulder])}
        fill={profilePalette.mid}
        stroke={profilePalette.stroke}
        strokeWidth={1.2}
      />
      <Polygon
        points={toPointsAttribute([outerRightShoulder, outerBottomRight, innerBottomRight, innerRightShoulder])}
        fill={profilePalette.mid}
        stroke={profilePalette.stroke}
        strokeWidth={1.2}
      />
      <Polygon
        points={toPointsAttribute([outerBottomLeft, outerBottomRight, innerBottomRight, innerBottomLeft])}
        fill={profilePalette.shadow}
        stroke={profilePalette.stroke}
        strokeWidth={1.2}
      />
      <Polygon
        points={toPointsAttribute([outerBottomLeft, innerBottomLeft, innerLeftShoulder, outerLeftShoulder])}
        fill={profilePalette.mid}
        stroke={profilePalette.stroke}
        strokeWidth={1.2}
      />
      <Path d={polygonToPath(inner)} fill="none" stroke={profilePalette.highlight} strokeWidth={1.5} />
      <Path d={polygonToPath(outer)} fill="none" stroke={colors.textPrimary} strokeWidth={2.2} />
    </G>
  );
}

function SlopedTopCutCallout({
  frame,
  highSide,
  shoulderRatio,
}: {
  frame: NodeBounds;
  highSide: 'left' | 'right';
  shoulderRatio: number;
}) {
  const points = getSlopedTopPoints(frame.x, frame.y, frame.width, frame.height, highSide, shoulderRatio);
  const topStart = points[0]!;
  const topEnd = points[1]!;
  const midX = (topStart.x + topEnd.x) / 2;
  const midY = (topStart.y + topEnd.y) / 2;
  const label = 'ust egimli profil';
  const labelWidth = 104;
  const labelX = Math.max(frame.x + 4, Math.min(midX - labelWidth / 2, frame.x + frame.width - labelWidth - 4));
  const labelY = Math.max(4, midY - 26);

  return (
    <G>
      <Line
        x1={topStart.x + 10}
        y1={topStart.y + 8}
        x2={topEnd.x - 10}
        y2={topEnd.y + 8}
        stroke={colors.primary}
        strokeWidth={2.2}
      />
      <Rect
        x={labelX}
        y={labelY}
        width={labelWidth}
        height={18}
        rx={4}
        fill="#FFFFFF"
        stroke={colors.primary}
        strokeWidth={0.9}
      />
      <SvgText
        x={labelX + labelWidth / 2}
        y={labelY + 12.5}
        fontSize={10}
        fontWeight="800"
        textAnchor="middle"
        fill={colors.primary}
      >
        {label}
      </SvgText>
    </G>
  );
}

function SplitProfile({
  split,
  thickness,
  profilePalette,
}: {
  split: SplitBounds;
  thickness: number;
  profilePalette: ProfilePalette;
}) {
  const half = thickness / 2;

  if (split.direction === 'vertical') {
    const x = split.dividerX1 - half;
    const y = split.dividerY1;

    return (
      <G>
        <Rect
          x={x}
          y={y}
          width={thickness}
          height={split.dividerY2 - split.dividerY1}
          fill={profilePalette.mid}
          stroke={profilePalette.stroke}
          strokeWidth={1.2}
        />
        <Line
          x1={x + 3}
          y1={y + 4}
          x2={x + 3}
          y2={split.dividerY2 - 4}
          stroke={profilePalette.highlight}
          strokeWidth={1.1}
        />
        <Line
          x1={x + thickness - 3}
          y1={y + 4}
          x2={x + thickness - 3}
          y2={split.dividerY2 - 4}
          stroke={profilePalette.shadow}
          strokeWidth={1.1}
        />
        <Line
          x1={split.dividerX1}
          y1={y + 5}
          x2={split.dividerX1}
          y2={split.dividerY2 - 5}
          stroke={profilePalette.profileLine}
          strokeWidth={0.8}
        />
      </G>
    );
  }

  const x = split.dividerX1;
  const y = split.dividerY1 - half;

  return (
    <G>
      <Rect
        x={x}
        y={y}
        width={split.dividerX2 - split.dividerX1}
        height={thickness}
        fill={profilePalette.mid}
        stroke={profilePalette.stroke}
        strokeWidth={1.2}
      />
      <Line
        x1={x + 4}
        y1={y + 3}
        x2={split.dividerX2 - 4}
        y2={y + 3}
        stroke={profilePalette.highlight}
        strokeWidth={1.1}
      />
      <Line
        x1={x + 4}
        y1={y + thickness - 3}
        x2={split.dividerX2 - 4}
        y2={y + thickness - 3}
        stroke={profilePalette.shadow}
        strokeWidth={1.1}
      />
      <Line
        x1={x + 5}
        y1={split.dividerY1}
        x2={split.dividerX2 - 5}
        y2={split.dividerY1}
        stroke={profilePalette.profileLine}
        strokeWidth={0.8}
      />
    </G>
  );
}

function PanelPressTarget({
  panel,
  index,
  selected,
  onPress,
}: {
  panel: PanelBounds;
  index: number;
  selected: boolean;
  onPress: (panelId: string) => void;
}) {
  const label = `Panel ${index + 1}, ${Math.round(panel.realWidth)} milimetre genislik, ${Math.round(
    panel.realHeight,
  )} milimetre yukseklik${selected ? ', secildi' : ''}`;

  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      onPress={() => onPress(panel.nodeId)}
      style={[
        styles.panelPressTarget,
        {
          height: panel.height,
          left: panel.x,
          top: panel.y,
          width: panel.width,
        },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#F6FAF8',
    borderColor: '#CBDDD5',
    borderRadius: radius.sm,
    borderWidth: 1,
    flex: 1,
    minHeight: 0,
    overflow: 'hidden',
  },
  errorState: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    padding: spacing.md,
  },
  errorText: {
    ...typography.body,
    color: colors.error,
    textAlign: 'center',
  },
  panelPressTarget: {
    position: 'absolute',
  },
});
