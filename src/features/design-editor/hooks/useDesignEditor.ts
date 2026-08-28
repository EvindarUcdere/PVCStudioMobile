import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';

import { createDesignRepository } from '../../../database/repositories/createRepositories';
import { DesignProject } from '../../../domain/designs/entities/DesignProject';
import { InsectScreenType } from '../../../domain/designs/entities/PanelNode';
import { JobStatus } from '../../../domain/designs/enums/JobStatus';
import { OpeningType } from '../../../domain/designs/enums/OpeningType';
import { SplitDirection } from '../../../domain/designs/enums/SplitDirection';
import { GlassPriceOption, ProfileSystemPriceOption } from '../../../domain/designs/pricing/calculateDesignPriceEstimate';
import { validateDesignTree } from '../../../domain/designs/rules/validateDesignTree';
import { designProjectSchema } from '../../../domain/designs/schemas/designProjectSchema';
import { withAutoDesignName } from '../../../domain/designs/utils/createDesignAutoName';
import { collectPanels } from '../../../domain/designs/utils/findNodeById';
import {
  AddPanelSide,
  MergePanelSide,
  addPanelToDesignEdge,
  AddPanelInfillType,
  adjustArchHeight,
  mergePanelWithAdjacent,
  removePanel,
  resizePanelInDesign,
  ResizePanelDimension,
  splitPanel,
  splitPanelByMeasurements,
  toggleRollerShutter,
  PanelInfillType,
  updatePanelInfill,
  updatePanelInsectScreen,
  updatePanelOpening,
  updateDefaultGlassSelection,
  updateProfileColor,
  updateProfileSystemSelection,
  updateRollerShutterColor,
  updateRollerShutterQuality,
} from '../../../domain/designs/utils/editDesignTree';
import { getPanelRealDimensions } from '../../../domain/designs/utils/getPanelDimensions';
import { logger } from '../../../services/logger';
import { backupDesignToCloud } from '../../../services/firebase/fullSyncService';
import { EditorSelection } from '../types/editorTypes';
import { clearSelection, selectPanel } from '../utils/editorSelection';

type DesignEditorState = {
  design: DesignProject | null;
  history: DesignProject[];
  future: DesignProject[];
  selection: EditorSelection;
  isLoading: boolean;
  isSaving: boolean;
  isDirty: boolean;
  error: string | null;
  saveMessage: string | null;
};

const invalidTreeMessage = 'Bu islem tasarim agacini bozabilecegi icin uygulanmadi.';
const autosavePrefix = 'design-editor-draft:';

type AutosavedDesignDraft = {
  design: DesignProject;
  savedAt: string;
};

function buildValidEditorState(
  current: DesignEditorState,
  nextDesign: DesignProject,
  selection: EditorSelection = current.selection,
): DesignEditorState {
  const validation = validateDesignTree(nextDesign.rootNode);

  if (!validation.isValid) {
    logger.info('Invalid design tree edit blocked', validation.errors);
    return {
      ...current,
      error: invalidTreeMessage,
      saveMessage: null,
    };
  }

  return {
    ...current,
    design: withAutoDesignName(nextDesign),
    history: [...current.history, current.design!],
    future: [],
    selection,
    isDirty: true,
    error: null,
    saveMessage: null,
  };
}

export function useDesignEditor(designId: string | undefined) {
  const hasLoadedRef = useRef(false);
  const [state, setState] = useState<DesignEditorState>({
    design: null,
    history: [],
    future: [],
    selection: null,
    isLoading: true,
    isSaving: false,
    isDirty: false,
    error: null,
    saveMessage: null,
  });

  const loadDesign = useCallback(async () => {
    if (!designId?.trim()) {
      setState({
        design: null,
        history: [],
        future: [],
        selection: null,
        isLoading: false,
        isSaving: false,
        isDirty: false,
        error: 'Tasarim bulunamadi.',
        saveMessage: null,
      });
      return;
    }

    setState((current) => ({
      ...current,
      isLoading: true,
      error: null,
      selection: null,
      saveMessage: null,
    }));

    try {
      const repository = await createDesignRepository();
      const design = await repository.getById(designId);

      if (!design) {
        setState({
          design: null,
          history: [],
          future: [],
          selection: null,
          isLoading: false,
          isSaving: false,
          isDirty: false,
          error: 'Tasarim bulunamadi. Bu kayit silinmis veya artik mevcut olmayabilir.',
          saveMessage: null,
        });
        return;
      }

      const parsed = designProjectSchema.safeParse(design);
      if (!parsed.success) {
        setState({
          design: null,
          history: [],
          future: [],
          selection: null,
          isLoading: false,
          isSaving: false,
          isDirty: false,
          error: 'Bu tasarimin verileri okunamadi.',
          saveMessage: null,
        });
        return;
      }

      const autosavedDesign = await loadAutosavedDraft(designId, design);

      setState({
        design: autosavedDesign.design,
        history: [],
        future: [],
        selection: null,
        isLoading: false,
        isSaving: false,
        isDirty: autosavedDesign.isDraftNewer,
        error: null,
        saveMessage: autosavedDesign.isDraftNewer
          ? 'Kaydedilmemis taslak geri yuklendi.'
          : null,
      });
      hasLoadedRef.current = true;
    } catch (error) {
      logger.error('Design editor load failed', error);
      setState({
        design: null,
        history: [],
        future: [],
        selection: null,
        isLoading: false,
        isSaving: false,
        isDirty: false,
        error: 'Tasarim yuklenirken bir sorun olustu. Lutfen tekrar deneyin.',
        saveMessage: null,
      });
    }
  }, [designId]);

  useEffect(() => {
    hasLoadedRef.current = false;
    void loadDesign();

    return () => {
      setState({
        design: null,
        history: [],
        future: [],
        selection: null,
        isLoading: false,
        isSaving: false,
        isDirty: false,
        error: null,
        saveMessage: null,
      });
    };
  }, [loadDesign]);

  useEffect(() => {
    const draftDesign = state.design;
    if (!hasLoadedRef.current || !designId || !draftDesign || !state.isDirty || state.isSaving) {
      return;
    }

    const timeout = setTimeout(() => {
      void saveAutosavedDraft(designId, draftDesign);
    }, 800);

    return () => clearTimeout(timeout);
  }, [designId, state.design, state.isDirty, state.isSaving]);

  const selectPanelById = useCallback((panelId: string) => {
    setState((current) => ({
      ...current,
      selection: current.design ? selectPanel(current.design.rootNode, panelId) : null,
    }));
  }, []);

  const clearEditorSelection = useCallback(() => {
    setState((current) => ({ ...current, selection: clearSelection() }));
  }, []);

  const splitSelectedPanel = useCallback((direction: SplitDirection) => {
    setState((current) => {
      if (!current.design || !current.selection) {
        return current;
      }

      return buildValidEditorState(current, {
        ...current.design,
        rootNode: splitPanel(current.design.rootNode, current.selection.nodeId, direction),
      });
    });
  }, []);

  const splitSelectedPanelByMeasurements = useCallback((direction: SplitDirection, sizesMm: number[]) => {
    setState((current) => {
      if (!current.design || !current.selection) {
        return current;
      }

      const dimensions = getPanelRealDimensions({
        rootNode: current.design.rootNode,
        panelId: current.selection.nodeId,
        designWidth: current.design.width,
        designHeight: current.design.height,
      });
      const selectedSizeMm = direction === 'vertical' ? dimensions?.width : dimensions?.height;
      if (!selectedSizeMm) {
        return {
          ...current,
          error: 'Secili alan olcusu bulunamadi.',
          saveMessage: null,
        };
      }

      const normalizedSizes = sizesMm.map((size) => Math.round(size));
      if (
        normalizedSizes.length < 2
        || normalizedSizes.some((size) => !Number.isFinite(size) || size <= 0)
        || normalizedSizes.reduce((sum, size) => sum + size, 0) !== Math.round(selectedSizeMm)
      ) {
        return {
          ...current,
          error: `Parca olculeri toplami ${Math.round(selectedSizeMm)} mm olmali.`,
          saveMessage: null,
        };
      }

      return buildValidEditorState(current, {
        ...current.design,
        rootNode: splitPanelByMeasurements(
          current.design.rootNode,
          current.selection.nodeId,
          direction,
          normalizedSizes,
          selectedSizeMm,
        ),
      });
    });
  }, []);

  const removeSelectedPanel = useCallback(() => {
    setState((current) => {
      if (!current.design || !current.selection) {
        return current;
      }

      const nextRootNode = removePanel(current.design.rootNode, current.selection.nodeId);
      const nextPanel = collectPanels(nextRootNode)[0] ?? null;

      return buildValidEditorState(
        current,
        { ...current.design, rootNode: nextRootNode },
        nextPanel ? { nodeId: nextPanel.id, nodeType: 'panel' } : null,
      );
    });
  }, []);

  const updateSelectedOpening = useCallback((openingType: OpeningType) => {
    setState((current) => {
      if (!current.design || !current.selection) {
        return current;
      }

      return {
        ...current,
        design: withAutoDesignName({
          ...current.design,
          rootNode: updatePanelOpening(
            current.design.rootNode,
            current.selection.nodeId,
            openingType,
          ),
        }),
        history: [...current.history, current.design],
        future: [],
        isDirty: true,
        error: null,
        saveMessage: null,
      };
    });
  }, []);

  const updateSelectedInsectScreen = useCallback((insectScreen: InsectScreenType | null) => {
    setState((current) => {
      if (!current.design || !current.selection) {
        return current;
      }

      return {
        ...current,
        design: withAutoDesignName({
          ...current.design,
          rootNode: updatePanelInsectScreen(current.design.rootNode, current.selection.nodeId, insectScreen),
        }),
        history: [...current.history, current.design],
        future: [],
        isDirty: true,
        error: null,
        saveMessage: null,
      };
    });
  }, []);

  const updateSelectedPanelInfill = useCallback((infillType: PanelInfillType) => {
    setState((current) => {
      if (!current.design || !current.selection) {
        return current;
      }

      return {
        ...current,
        design: withAutoDesignName({
          ...current.design,
          rootNode: updatePanelInfill(current.design.rootNode, current.selection.nodeId, infillType),
        }),
        history: [...current.history, current.design],
        future: [],
        isDirty: true,
        error: null,
        saveMessage: null,
      };
    });
  }, []);

  const toggleDesignRollerShutter = useCallback(() => {
    setState((current) => {
      if (!current.design) {
        return current;
      }

      return {
        ...current,
        design: withAutoDesignName(toggleRollerShutter(current.design)),
        history: [...current.history, current.design],
        future: [],
        isDirty: true,
        error: null,
        saveMessage: null,
      };
    });
  }, []);

  const addPanelAtEdge = useCallback((side: AddPanelSide, sizeMm?: number, infillType: AddPanelInfillType = 'glass') => {
    setState((current) => {
      if (!current.design || !current.selection) {
        return current;
      }

      return buildValidEditorState(
        current,
        addPanelToDesignEdge(current.design, current.selection.nodeId, side, sizeMm, infillType),
      );
    });
  }, []);

  const resizeSelectedPanel = useCallback((dimension: ResizePanelDimension, sizeMm: number) => {
    setState((current) => {
      if (!current.design || !current.selection) {
        return current;
      }

      const nextDesign = resizePanelInDesign(current.design, current.selection.nodeId, dimension, sizeMm);

      if (nextDesign === current.design) {
        return {
          ...current,
          error: 'Bu panel bu yonde olculendirilemiyor. Once uygun yonde bolme veya alan ekleme yapin.',
          saveMessage: null,
        };
      }

      return buildValidEditorState(current, nextDesign);
    });
  }, []);

  const mergeSelectedPanel = useCallback((side: MergePanelSide) => {
    setState((current) => {
      if (!current.design || !current.selection) {
        return current;
      }

      const nextRootNode = mergePanelWithAdjacent(
        current.design.rootNode,
        current.selection.nodeId,
        side,
      );

      if (nextRootNode === current.design.rootNode) {
        return {
          ...current,
          error: 'Bu yonde birlestirilecek komsu panel bulunamadi.',
          saveMessage: null,
        };
      }

      return buildValidEditorState(current, {
        ...current.design,
        rootNode: nextRootNode,
      });
    });
  }, []);

  const adjustSelectedArchHeight = useCallback((delta: number) => {
    setState((current) => {
      if (!current.design) {
        return current;
      }

      return {
        ...current,
        design: withAutoDesignName(adjustArchHeight(current.design, delta)),
        history: [...current.history, current.design],
        future: [],
        isDirty: true,
        error: null,
        saveMessage: null,
      };
    });
  }, []);

  const updateSelectedProfileColor = useCallback((colorId: string) => {
    setState((current) => {
      if (!current.design) {
        return current;
      }

      return {
        ...current,
        design: updateProfileColor(current.design, colorId),
        history: [...current.history, current.design],
        future: [],
        isDirty: true,
        error: null,
        saveMessage: null,
      };
    });
  }, []);

  const updateProfileSystem = useCallback((option: ProfileSystemPriceOption) => {
    setState((current) => {
      if (!current.design) {
        return current;
      }

      return {
        ...current,
        design: updateProfileSystemSelection(current.design, option),
        history: [...current.history, current.design],
        future: [],
        isDirty: true,
        error: null,
        saveMessage: null,
      };
    });
  }, []);

  const updateDefaultGlass = useCallback((option: GlassPriceOption) => {
    setState((current) => {
      if (!current.design) {
        return current;
      }

      return {
        ...current,
        design: updateDefaultGlassSelection(current.design, option),
        history: [...current.history, current.design],
        future: [],
        isDirty: true,
        error: null,
        saveMessage: null,
      };
    });
  }, []);

  const updateDesignRollerShutterColor = useCallback((colorId: string) => {
    setState((current) => {
      if (!current.design) {
        return current;
      }

      return {
        ...current,
        design: updateRollerShutterColor(current.design, colorId),
        history: [...current.history, current.design],
        future: [],
        isDirty: true,
        error: null,
        saveMessage: null,
      };
    });
  }, []);

  const updateDesignRollerShutterQuality = useCallback((qualityId: string) => {
    setState((current) => {
      if (!current.design) {
        return current;
      }

      return {
        ...current,
        design: updateRollerShutterQuality(current.design, qualityId),
        history: [...current.history, current.design],
        future: [],
        isDirty: true,
        error: null,
        saveMessage: null,
      };
    });
  }, []);

  const updateCustomerId = useCallback((customerId: string | null) => {
    setState((current) => {
      if (!current.design || current.design.customerId === customerId) {
        return current;
      }

      return {
        ...current,
        design: {
          ...current.design,
          customerId,
        },
        history: [...current.history, current.design],
        future: [],
        isDirty: true,
        error: null,
        saveMessage: null,
      };
    });
  }, []);

  const updateJobStatus = useCallback((jobStatus: JobStatus) => {
    setState((current) => {
      if (!current.design || current.design.jobStatus === jobStatus) {
        return current;
      }

      return {
        ...current,
        design: {
          ...current.design,
          jobStatus,
        },
        history: [...current.history, current.design],
        future: [],
        isDirty: true,
        error: null,
        saveMessage: null,
      };
    });
  }, []);

  const updateJobName = useCallback((jobName: string | null) => {
    setState((current) => {
      if (!current.design || current.design.jobName === jobName) {
        return current;
      }

      return {
        ...current,
        design: {
          ...current.design,
          jobName,
        },
        history: [...current.history, current.design],
        future: [],
        isDirty: true,
        error: null,
        saveMessage: null,
      };
    });
  }, []);

  const updateQuantity = useCallback((quantity: number) => {
    setState((current) => {
      if (!current.design || current.design.quantity === quantity || !Number.isInteger(quantity) || quantity < 1) {
        return current;
      }

      return {
        ...current,
        design: {
          ...current.design,
          quantity,
        },
        history: [...current.history, current.design],
        future: [],
        isDirty: true,
        error: null,
        saveMessage: null,
      };
    });
  }, []);

  const updateJobId = useCallback((jobId: string | null) => {
    setState((current) => {
      if (!current.design || current.design.jobId === jobId) {
        return current;
      }

      return {
        ...current,
        design: {
          ...current.design,
          jobId,
        },
        history: [...current.history, current.design],
        future: [],
        isDirty: true,
        error: null,
        saveMessage: null,
      };
    });
  }, []);

  const saveDesign = useCallback(async (): Promise<boolean> => {
    if (!state.design || state.isSaving) {
      return false;
    }

    setState((current) => ({ ...current, isSaving: true, error: null, saveMessage: null }));
    try {
      const repository = await createDesignRepository();
      const savedDesign = await repository.update(state.design);
      if (designId) {
        await clearAutosavedDraft(designId);
      }
      void backupDesignToCloud(savedDesign);
      setState((current) => ({
        ...current,
        design: savedDesign,
        history: [],
        future: [],
        isSaving: false,
        isDirty: false,
        saveMessage: 'Degisiklikler kaydedildi.',
      }));
      return true;
    } catch (error) {
      logger.error('Design editor save failed', error);
      setState((current) => ({
        ...current,
        isSaving: false,
        error: 'Degisiklikler kaydedilemedi. Lutfen tekrar deneyin.',
      }));
      return false;
    }
  }, [designId, state.design, state.isSaving]);

  const undoLastChange = useCallback(() => {
    setState((current) => {
      const previous = current.history[current.history.length - 1];

      if (!previous) {
        return current;
      }

      return {
        ...current,
        design: previous,
        history: current.history.slice(0, -1),
        future: current.design ? [...current.future, current.design] : current.future,
        selection: null,
        isDirty: current.history.length > 1,
        error: null,
        saveMessage: null,
      };
    });
  }, []);

  const redoLastChange = useCallback(() => {
    setState((current) => {
      const next = current.future[current.future.length - 1];

      if (!next || !current.design) {
        return current;
      }

      return {
        ...current,
        design: next,
        history: [...current.history, current.design],
        future: current.future.slice(0, -1),
        selection: null,
        isDirty: true,
        error: null,
        saveMessage: null,
      };
    });
  }, []);

  return {
    ...state,
    selectedNodeId: state.selection?.nodeId ?? null,
    canUndo: state.history.length > 0,
    canRedo: state.future.length > 0,
    reload: loadDesign,
    selectPanelById,
    clearEditorSelection,
    splitSelectedPanel,
    splitSelectedPanelByMeasurements,
    removeSelectedPanel,
    updateSelectedOpening,
    updateSelectedInsectScreen,
    updateSelectedPanelInfill,
    toggleDesignRollerShutter,
    addPanelAtEdge,
    resizeSelectedPanel,
    mergeSelectedPanel,
    adjustSelectedArchHeight,
    updateSelectedProfileColor,
    updateProfileSystem,
    updateDefaultGlass,
    updateDesignRollerShutterColor,
    updateDesignRollerShutterQuality,
    updateCustomerId,
    updateJobStatus,
    updateJobName,
    updateQuantity,
    updateJobId,
    saveDesign,
    undoLastChange,
    redoLastChange,
  };
}

async function loadAutosavedDraft(
  designId: string,
  savedDesign: DesignProject,
): Promise<{ design: DesignProject; isDraftNewer: boolean }> {
  try {
    const rawDraft = await AsyncStorage.getItem(getAutosaveKey(designId));
    if (!rawDraft) {
      return { design: savedDesign, isDraftNewer: false };
    }

    const parsed = JSON.parse(rawDraft) as AutosavedDesignDraft;
    const draft = designProjectSchema.safeParse(parsed.design);
    if (!draft.success || draft.data.id !== savedDesign.id) {
      await clearAutosavedDraft(designId);
      return { design: savedDesign, isDraftNewer: false };
    }

    const draftTime = new Date(parsed.savedAt).getTime();
    const savedTime = new Date(savedDesign.updatedAt).getTime();
    if (!Number.isFinite(draftTime) || draftTime <= savedTime) {
      await clearAutosavedDraft(designId);
      return { design: savedDesign, isDraftNewer: false };
    }

    return { design: draft.data, isDraftNewer: true };
  } catch (error) {
    logger.error('Design autosave restore failed', error);
    return { design: savedDesign, isDraftNewer: false };
  }
}

async function saveAutosavedDraft(designId: string, design: DesignProject): Promise<void> {
  try {
    const payload: AutosavedDesignDraft = {
      design,
      savedAt: new Date().toISOString(),
    };
    await AsyncStorage.setItem(getAutosaveKey(designId), JSON.stringify(payload));
  } catch (error) {
    logger.error('Design autosave failed', error);
  }
}

async function clearAutosavedDraft(designId: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(getAutosaveKey(designId));
  } catch (error) {
    logger.error('Design autosave cleanup failed', error);
  }
}

function getAutosaveKey(designId: string): string {
  return `${autosavePrefix}${designId}`;
}
