import {
  type DebouncedFunc,
  assign,
  debounce,
  difference,
  filter,
  findKey,
  first,
  forEach,
  forOwn,
  sortBy,
  throttle
} from 'lodash-es';
import {
  type LayoutAdapter,
  type KeyDownEventListener,
  type KeyUpEventListener,
  Key
} from './adapter/types';
import BaseWebAdapter from './adapter/web';
import GetBoundingClientRectAdapter from './adapter/getboundingclientrect';
import VisualDebugger from './VisualDebugger';
import WritingDirection from './WritingDirection';
import Scheduler from './Scheduler';

const DIRECTION_LEFT = 'left';
const DIRECTION_RIGHT = 'right';
const DIRECTION_UP = 'up';
const DIRECTION_DOWN = 'down';
const KEY_ENTER = 'enter';

// Use this interface to allow node type to be overridden by the adapter
export interface NodeTypeOverrides {}
export type NodeType = NodeTypeOverrides extends { node: infer N }
  ? N
  : HTMLElement;

export type Direction = 'up' | 'down' | 'left' | 'right';

export type NextFocusResolver = (
  direction: Direction,
  focusKey: string,
  siblings: FocusableComponent[]
) => FocusableComponent | null;

type DistanceCalculationMethod = 'center' | 'edges' | 'corners';

type DistanceCalculationFunction = (
  refCorners: Corners,
  siblingCorners: Corners,
  isVerticalDirection: boolean,
  distanceCalculationMethod: DistanceCalculationMethod
) => number;

const DEFAULT_KEY_MAP = {
  [DIRECTION_LEFT]: [37, 'ArrowLeft'],
  [DIRECTION_UP]: [38, 'ArrowUp'],
  [DIRECTION_RIGHT]: [39, 'ArrowRight'],
  [DIRECTION_DOWN]: [40, 'ArrowDown'],
  [KEY_ENTER]: [13, 'Enter']
};

export const ROOT_FOCUS_KEY = 'SN:ROOT';

const ADJACENT_SLICE_THRESHOLD = 0.2;

/**
 * Adjacent slice is 5 times more important than diagonal
 */
const ADJACENT_SLICE_WEIGHT = 5;
const DIAGONAL_SLICE_WEIGHT = 1;

/**
 * Main coordinate distance is 5 times more important
 */
const MAIN_COORDINATE_WEIGHT = 5;

const AUTO_RESTORE_FOCUS_DELAY = 300;

const LAYOUT_STALE_TIME = 16; // 60fps

const DEBUG_FN_COLORS = ['#0FF', '#FF0', '#F0F'];

const THROTTLE_OPTIONS = {
  leading: true,
  trailing: false
};

export interface FocusableComponentLayout {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
  x: number;
  y: number;
  node: NodeType;
}

export interface FocusableComponent {
  focusKey: string;
  node: NodeType;
  parentFocusKey: string;
  onEnterPress: (details?: KeyPressDetails) => void;
  onEnterRelease: () => void;
  onArrowPress: (direction: string, details: KeyPressDetails) => boolean;
  onArrowRelease: (direction: string) => void;
  onFocus: (layout: FocusableComponentLayout, details: FocusDetails) => void;
  onBlur: (layout: FocusableComponentLayout, details: FocusDetails) => void;
  onUpdateFocus: (focused: boolean) => void;
  onUpdateHasFocusedChild: (hasFocusedChild: boolean) => void;
  saveLastFocusedChild: boolean;
  trackChildren: boolean;
  preferredChildFocusKey?: string;
  focusable: boolean;
  isFocusBoundary: boolean;
  focusBoundaryDirections?: Direction[];
  autoRestoreFocus: boolean;
  forceFocus: boolean;
  nextFocusResolver?: NextFocusResolver;
  /**
   * When false, direct children of this component are not measured during
   * navigation (`smartNavigate`) or `updateAllLayouts`. Only meaningful
   * alongside `nextFocusResolver`, since default coordinate-based navigation
   * requires fresh child layouts. Defaults to true when undefined.
   */
  measureChildrenLayout?: boolean;
  lastFocusedChildKey?: string;
  layout?: FocusableComponentLayout;
  layoutUpdatedAt?: number;
  accessibilityLabel?: string;
}

interface FocusableComponentUpdatePayload {
  node: NodeType;
  preferredChildFocusKey?: string;
  focusable: boolean;
  isFocusBoundary: boolean;
  focusBoundaryDirections?: Direction[];
  onEnterPress: (details?: KeyPressDetails) => void;
  onEnterRelease: () => void;
  onArrowPress: (direction: string, details: KeyPressDetails) => boolean;
  onArrowRelease: (direction: string) => void;
  onFocus: (layout: FocusableComponentLayout, details: FocusDetails) => void;
  onBlur: (layout: FocusableComponentLayout, details: FocusDetails) => void;
  accessibilityLabel?: string;
  nextFocusResolver?: NextFocusResolver;
  measureChildrenLayout?: boolean;
}

interface FocusableComponentRemovePayload {
  focusKey: string;
}

interface CornerCoordinates {
  x: number;
  y: number;
}

interface Corners {
  a: CornerCoordinates;
  b: CornerCoordinates;
}

export type PressedKeys = { [index: string]: number };

/**
 * Extra details about pressed keys passed on the key events
 */
export interface KeyPressDetails {
  pressedKeys: PressedKeys;
}

/**
 * Extra details passed from outside to be bounced back on other callbacks
 */
export interface FocusDetails {
  event?: Event;
  nativeEvent?: Event;
  [key: string]: any;
}

export type BackwardsCompatibleKeyMap = {
  [index: string]: string | number | (number | string)[];
};

export type KeyMap = { [index: string]: (string | number)[] };

const getChildClosestToOrigin = (
  children: FocusableComponent[],
  writingDirection: WritingDirection
) => {
  const comparator =
    writingDirection === WritingDirection.LTR
      ? ({ layout }: FocusableComponent) =>
          Math.abs(layout.left) + Math.abs(layout.top)
      : ({ layout }: FocusableComponent) =>
          Math.abs(window.innerWidth - layout.right) + Math.abs(layout.top);

  const childrenClosestToOrigin = sortBy(children, comparator);

  return first(childrenClosestToOrigin);
};

/**
 * Takes either a BackwardsCompatibleKeyMap and transforms it into a the new KeyMap format
 * to ensure backwards compatibility.
 */
const normalizeKeyMap = (keyMap: BackwardsCompatibleKeyMap) => {
  const newKeyMap: KeyMap = {};

  Object.entries(keyMap).forEach(([key, value]) => {
    newKeyMap[key] = Array.isArray(value) ? value : [value];
  });

  return newKeyMap;
};

export type SpatialNavigationServiceOptions = {
  debug: boolean;
  visualDebug: boolean;
  throttle: number;
  throttleKeypresses: boolean;
  /**
   * @deprecated Use layoutAdapter API instead.
   */
  useGetBoundingClientRect: boolean;
  shouldFocusDOMNode: boolean;
  domNodeFocusOptions: FocusOptions;
  shouldUseNativeEvents: boolean;
  rtl: boolean;
  /**
   * Can be a class (constructor) that implements LayoutAdapter,
   * or an object that partially implements LayoutAdapter.
   */
  layoutAdapter?:
    | (new (...args: any[]) => LayoutAdapter)
    | Partial<LayoutAdapter>;
  distanceCalculationMethod: DistanceCalculationMethod;
  customDistanceCalculationFunction?: DistanceCalculationFunction;
  onUtterText?: (text: string) => void;
  focusOnPresetKey: boolean;
};

const DEFAULT_SPATIAL_NAVIGATION_SERVICE_OPTIONS: SpatialNavigationServiceOptions =
  {
    debug: false,
    visualDebug: false,
    throttle: 0,
    throttleKeypresses: false,
    useGetBoundingClientRect: false,
    shouldFocusDOMNode: false,
    domNodeFocusOptions: {},
    shouldUseNativeEvents: false,
    rtl: false,
    distanceCalculationMethod: 'corners',
    customDistanceCalculationFunction: undefined,
    focusOnPresetKey: true
  };

export class SpatialNavigationService {
  private focusableComponents: { [index: string]: FocusableComponent };

  private visualDebugger: VisualDebugger;

  /**
   * Focus key of the currently focused element
   */
  private focusKey: string;

  private shouldFocusDOMNode: boolean;

  private shouldUseNativeEvents: boolean;

  /**
   * This collection contains focus keys of the elements that are having a child focused
   * Might be handy for styling of certain parent components if their child is focused.
   */
  private parentsHavingFocusedChild: string[];

  /**
   * When shouldFocusDOMNode is true, this prop specifies the focus options that should be passed to the element being focused.
   */
  private domNodeFocusOptions: FocusOptions;

  private enabled: boolean;

  /**
   * Throttling delay for key presses in milliseconds
   */
  private throttle: number;

  /**
   * Enables/disables throttling feature
   */
  private throttleKeypresses: boolean;

  /**
   * Storing pressed keys counter by the eventType
   */
  private pressedKeys: PressedKeys;

  /**
   * Flag used to block key events from this service
   */
  private paused: boolean;

  private layoutAdapter: LayoutAdapter;

  private keyDownEventListener: KeyDownEventListener;

  private keyDownEventListenerThrottled: DebouncedFunc<KeyDownEventListener>;

  private keyUpEventListener: KeyUpEventListener;

  private keyMap: KeyMap;

  private debug: boolean;

  private logIndex: number;

  private setFocusDebounced: DebouncedFunc<any>;

  private writingDirection: WritingDirection;

  private distanceCalculationMethod: DistanceCalculationMethod;

  private customDistanceCalculationFunction?: DistanceCalculationFunction;

  private scheduler = new Scheduler();

  /**
   * Monotonically increasing counter bumped on `reset()` so any
   * in-flight async focus or navigation work started beforehand is discarded.
   */
  private resetGeneration = 0;

  get options() {
    return {
      shouldFocusDOMNode: this.shouldFocusDOMNode,
      domNodeFocusOptions: this.domNodeFocusOptions,
      shouldUseNativeEvents: this.shouldUseNativeEvents
    };
  }

  /**
   * Callback invoked with concatenated accessibility labels when a focusable component receives focus.
   * Parent region labels are included only when entering a new region for the first time.
   */
  private onUtterText: ((text: string) => void) | undefined;

  /**
   * When a focusable is added whose focus key was already set as the current focus key
   * (e.g. setFocus was called before the component mounted), automatically focus it.
   * Enabled by default for backward compatibility.
   */
  private focusOnPresetKey: boolean = true;

  /**
   * Used to determine the coordinate that will be used to filter items that are over the "edge"
   */
  static getCutoffCoordinate(
    isVertical: boolean,
    isIncremental: boolean,
    isSibling: boolean,
    layout: FocusableComponentLayout,
    writingDirection: WritingDirection
  ) {
    const itemStart = isVertical
      ? layout.top
      : writingDirection === WritingDirection.LTR
      ? layout.left
      : layout.right;

    const itemEnd = isVertical
      ? layout.bottom
      : writingDirection === WritingDirection.LTR
      ? layout.right
      : layout.left;

    return isIncremental
      ? isSibling
        ? itemStart
        : itemEnd
      : isSibling
      ? itemEnd
      : itemStart;
  }

  /**
   * Returns two corners (a and b) coordinates that are used as a reference points
   * Where "a" is always leftmost and topmost corner, and "b" is rightmost bottommost corner
   */
  static getRefCorners(
    direction: string,
    isSibling: boolean,
    layout: FocusableComponentLayout
  ) {
    const result = {
      a: {
        x: 0,
        y: 0
      },
      b: {
        x: 0,
        y: 0
      }
    };

    switch (direction) {
      case DIRECTION_UP: {
        const y = isSibling ? layout.bottom : layout.top;

        result.a = {
          x: layout.left,
          y
        };

        result.b = {
          x: layout.right,
          y
        };

        break;
      }

      case DIRECTION_DOWN: {
        const y = isSibling ? layout.top : layout.bottom;

        result.a = {
          x: layout.left,
          y
        };

        result.b = {
          x: layout.right,
          y
        };

        break;
      }

      case DIRECTION_LEFT: {
        const x = isSibling ? layout.right : layout.left;

        result.a = {
          x,
          y: layout.top
        };

        result.b = {
          x,
          y: layout.bottom
        };

        break;
      }

      case DIRECTION_RIGHT: {
        const x = isSibling ? layout.left : layout.right;

        result.a = {
          x,
          y: layout.top
        };

        result.b = {
          x,
          y: layout.bottom
        };

        break;
      }

      default:
        break;
    }

    return result;
  }

  /**
   * Calculates if the sibling node is intersecting enough with the ref node by the secondary coordinate
   */
  static isAdjacentSlice(
    refCorners: Corners,
    siblingCorners: Corners,
    isVerticalDirection: boolean
  ) {
    const { a: refA, b: refB } = refCorners;
    const { a: siblingA, b: siblingB } = siblingCorners;
    const coordinate = isVerticalDirection ? 'x' : 'y';

    const refCoordinateA = refA[coordinate];
    const refCoordinateB = refB[coordinate];
    const siblingCoordinateA = siblingA[coordinate];
    const siblingCoordinateB = siblingB[coordinate];

    const thresholdDistance =
      (refCoordinateB - refCoordinateA) * ADJACENT_SLICE_THRESHOLD;

    const intersectionLength = Math.max(
      0,
      Math.min(refCoordinateB, siblingCoordinateB) -
        Math.max(refCoordinateA, siblingCoordinateA)
    );

    return intersectionLength >= thresholdDistance;
  }

  static getPrimaryAxisDistance(
    refCorners: Corners,
    siblingCorners: Corners,
    isVerticalDirection: boolean
  ) {
    const { a: refA } = refCorners;
    const { a: siblingA } = siblingCorners;
    const coordinate = isVerticalDirection ? 'y' : 'x';

    return Math.abs(siblingA[coordinate] - refA[coordinate]);
  }

  static getSecondaryAxisDistance(
    refCorners: Corners,
    siblingCorners: Corners,
    isVerticalDirection: boolean,
    distanceCalculationMethod: DistanceCalculationMethod,
    customDistanceCalculationFunction?: DistanceCalculationFunction
  ) {
    if (customDistanceCalculationFunction) {
      return customDistanceCalculationFunction(
        refCorners,
        siblingCorners,
        isVerticalDirection,
        distanceCalculationMethod
      );
    }

    const { a: refA, b: refB } = refCorners;
    const { a: siblingA, b: siblingB } = siblingCorners;
    const coordinate = isVerticalDirection ? 'x' : 'y';

    const refCoordinateA = refA[coordinate];
    const refCoordinateB = refB[coordinate];
    const siblingCoordinateA = siblingA[coordinate];
    const siblingCoordinateB = siblingB[coordinate];

    if (distanceCalculationMethod === 'center') {
      const refCoordinateCenter = (refCoordinateA + refCoordinateB) / 2;
      const siblingCoordinateCenter =
        (siblingCoordinateA + siblingCoordinateB) / 2;
      return Math.abs(refCoordinateCenter - siblingCoordinateCenter);
    }
    if (distanceCalculationMethod === 'edges') {
      // 1. Find the minimum and maximum coordinates for both ref and sibling
      const refCoordinateEdgeMin = Math.min(refCoordinateA, refCoordinateB);
      const siblingCoordinateEdgeMin = Math.min(
        siblingCoordinateA,
        siblingCoordinateB
      );
      const refCoordinateEdgeMax = Math.max(refCoordinateA, refCoordinateB);
      const siblingCoordinateEdgeMax = Math.max(
        siblingCoordinateA,
        siblingCoordinateB
      );

      // 2. Calculate the distances between the closest edges
      const minEdgeDistance = Math.abs(
        refCoordinateEdgeMin - siblingCoordinateEdgeMin
      );
      const maxEdgeDistance = Math.abs(
        refCoordinateEdgeMax - siblingCoordinateEdgeMax
      );

      // 3. Return the smallest distance between the edges
      return Math.min(minEdgeDistance, maxEdgeDistance);
    }

    // Default to corners
    const distancesToCompare = [
      Math.abs(siblingCoordinateA - refCoordinateA),
      Math.abs(siblingCoordinateA - refCoordinateB),
      Math.abs(siblingCoordinateB - refCoordinateA),
      Math.abs(siblingCoordinateB - refCoordinateB)
    ];
    return Math.min(...distancesToCompare);
  }

  /**
   * Inspired by: https://developer.mozilla.org/en-US/docs/Mozilla/Firefox_OS_for_TV/TV_remote_control_navigation#Algorithm_design
   * Ref Corners are the 2 corners of the current component in the direction of navigation
   * They are used as a base to measure adjacent slices
   */
  sortSiblingsByPriority(
    siblings: FocusableComponent[],
    currentLayout: FocusableComponentLayout,
    direction: string,
    focusKey: string
  ) {
    const isVerticalDirection =
      direction === DIRECTION_DOWN || direction === DIRECTION_UP;

    const refCorners = SpatialNavigationService.getRefCorners(
      direction,
      false,
      currentLayout
    );

    return sortBy(siblings, (sibling) => {
      const siblingCorners = SpatialNavigationService.getRefCorners(
        direction,
        true,
        sibling.layout
      );

      const isAdjacentSlice = SpatialNavigationService.isAdjacentSlice(
        refCorners,
        siblingCorners,
        isVerticalDirection
      );

      const primaryAxisFunction = isAdjacentSlice
        ? SpatialNavigationService.getPrimaryAxisDistance
        : SpatialNavigationService.getSecondaryAxisDistance;

      const secondaryAxisFunction = isAdjacentSlice
        ? SpatialNavigationService.getSecondaryAxisDistance
        : SpatialNavigationService.getPrimaryAxisDistance;

      const primaryAxisDistance = primaryAxisFunction(
        refCorners,
        siblingCorners,
        isVerticalDirection,
        this.distanceCalculationMethod,
        this.customDistanceCalculationFunction
      );
      const secondaryAxisDistance = secondaryAxisFunction(
        refCorners,
        siblingCorners,
        isVerticalDirection,
        this.distanceCalculationMethod,
        this.customDistanceCalculationFunction
      );

      /**
       * The higher this value is, the less prioritised the candidate is
       */
      const totalDistancePoints =
        primaryAxisDistance * MAIN_COORDINATE_WEIGHT + secondaryAxisDistance;

      /**
       * + 1 here is in case of distance is zero, but we still want to apply Adjacent priority weight
       */
      const priority =
        (totalDistancePoints + 1) /
        (isAdjacentSlice ? ADJACENT_SLICE_WEIGHT : DIAGONAL_SLICE_WEIGHT);

      this.log(
        'smartNavigate',
        `distance (primary, secondary, total weighted) for ${sibling.focusKey} relative to ${focusKey} is`,
        primaryAxisDistance,
        secondaryAxisDistance,
        totalDistancePoints
      );

      this.log(
        'smartNavigate',
        `priority for ${sibling.focusKey} relative to ${focusKey} is`,
        priority
      );

      if (this.visualDebugger) {
        this.visualDebugger.drawPoint(
          siblingCorners.a.x,
          siblingCorners.a.y,
          'yellow',
          6
        );
        this.visualDebugger.drawPoint(
          siblingCorners.b.x,
          siblingCorners.b.y,
          'yellow',
          6
        );
      }

      return priority;
    });
  }

  constructor() {
    /**
     * Storage for all focusable components
     */
    this.focusableComponents = {};

    /**
     * Storing current focused key
     */
    this.focusKey = null;

    /**
     * This collection contains focus keys of the elements that are having a child focused
     * Might be handy for styling of certain parent components if their child is focused.
     */
    this.parentsHavingFocusedChild = [];

    this.domNodeFocusOptions = {};
    this.enabled = false;
    this.throttle = 0;
    this.throttleKeypresses = false;
    this.shouldFocusDOMNode = false;
    this.shouldUseNativeEvents = false;
    this.writingDirection = WritingDirection.LTR;

    this.pressedKeys = {};

    /**
     * Flag used to block key events from this service
     * @type {boolean}
     */
    this.paused = false;

    this.keyDownEventListener = null;
    this.keyUpEventListener = null;
    this.keyMap = DEFAULT_KEY_MAP;

    this.pause = this.pause.bind(this);
    this.resume = this.resume.bind(this);
    const originalSetFocus = this.setFocus.bind(this);
    this.setImmediateFocus = originalSetFocus;
    this.setFocus = async (
      focusKey: string,
      focusDetails: FocusDetails = {}
    ) => {
      const generation = this.resetGeneration;
      this.scheduler.schedulePriority(async () => {
        if (generation !== this.resetGeneration) {
          return;
        }
        await originalSetFocus(focusKey, focusDetails);
      });
    };
    this.updateAllLayouts = this.scheduler.bind(this.updateAllLayouts, this);
    const originalNavigateByDirection = this.navigateByDirection.bind(this);
    this.navigateByDirection = async (
      direction: string,
      focusDetails: FocusDetails = {}
    ) => {
      const generation = this.resetGeneration;
      this.scheduler.schedulePriority(async () => {
        if (generation !== this.resetGeneration) {
          return;
        }
        await originalNavigateByDirection(direction, focusDetails);
      });
    };
    this.addFocusable = this.scheduler.bind(this.addFocusable, this);
    this.removeFocusable = this.scheduler.bind(this.removeFocusable, this);
    this.init = this.init.bind(this);
    this.setThrottle = this.setThrottle.bind(this);
    this.destroy = this.destroy.bind(this);
    this.reset = this.reset.bind(this);
    this.setKeyMap = this.setKeyMap.bind(this);
    this.getCurrentFocusKey = this.getCurrentFocusKey.bind(this);
    this.doesFocusableExist = this.doesFocusableExist.bind(this);
    this.clearLastFocusedChild = this.clearLastFocusedChild.bind(this);
    this.updateRtl = this.updateRtl.bind(this);

    this.setFocusDebounced = debounce(this.setFocus, AUTO_RESTORE_FOCUS_DELAY, {
      leading: false,
      trailing: true
    });

    this.onUtterText = undefined;

    this.debug = false;
    this.visualDebugger = null;

    this.logIndex = 0;

    this.distanceCalculationMethod = 'corners';
  }

  init({
    debug,
    visualDebug,
    throttle: throttleParam,
    throttleKeypresses,
    useGetBoundingClientRect,
    layoutAdapter,
    shouldFocusDOMNode,
    domNodeFocusOptions,
    shouldUseNativeEvents,
    rtl,
    distanceCalculationMethod,
    customDistanceCalculationFunction = undefined,
    onUtterText,
    focusOnPresetKey = true
  }: Partial<SpatialNavigationServiceOptions> = {}) {
    if (!this.enabled) {
      this.domNodeFocusOptions =
        domNodeFocusOptions ??
        DEFAULT_SPATIAL_NAVIGATION_SERVICE_OPTIONS.domNodeFocusOptions;
      this.throttleKeypresses =
        throttleKeypresses ??
        DEFAULT_SPATIAL_NAVIGATION_SERVICE_OPTIONS.throttleKeypresses;

      /*
       * If layoutAdapter is a constructor, create a new instance of the class
       * If it's an object, merge it with the default adapter
       */
      if (typeof layoutAdapter === 'function') {
        const LayoutAdapterClass = layoutAdapter;
        this.layoutAdapter = new LayoutAdapterClass(this);
      } else {
        if (useGetBoundingClientRect) {
          console.warn(
            'useGetBoundingClientRect is deprecated. Please use layoutAdapter API instead.'
          );
          this.layoutAdapter = new GetBoundingClientRectAdapter(this);
        } else {
          this.layoutAdapter = new BaseWebAdapter(this);
        }

        // Override specific methods
        if (layoutAdapter) {
          assign(this.layoutAdapter, layoutAdapter);
        }
      }

      this.shouldFocusDOMNode = shouldFocusDOMNode;
      this.shouldUseNativeEvents =
        shouldUseNativeEvents ??
        DEFAULT_SPATIAL_NAVIGATION_SERVICE_OPTIONS.shouldUseNativeEvents;
      this.writingDirection = rtl ? WritingDirection.RTL : WritingDirection.LTR;
      this.distanceCalculationMethod =
        distanceCalculationMethod ??
        DEFAULT_SPATIAL_NAVIGATION_SERVICE_OPTIONS.distanceCalculationMethod;
      this.customDistanceCalculationFunction =
        customDistanceCalculationFunction;
      this.onUtterText = onUtterText ?? undefined;
      this.focusOnPresetKey = focusOnPresetKey;

      this.debug = debug ?? DEFAULT_SPATIAL_NAVIGATION_SERVICE_OPTIONS.debug;

      this.throttle =
        throttleParam ?? DEFAULT_SPATIAL_NAVIGATION_SERVICE_OPTIONS.throttle;

      this.bindEventHandlers();
      if (visualDebug) {
        this.visualDebugger = new VisualDebugger(this.writingDirection);
        const draw = () => {
          requestAnimationFrame(() => {
            this.visualDebugger.clearLayouts();
            forOwn(this.focusableComponents, (component, focusKey) => {
              this.visualDebugger.drawLayout(
                component.layout,
                focusKey,
                component.parentFocusKey
              );
            });
            draw();
          });
        };

        draw();
      }

      this.enabled = true;
    }
  }

  setThrottle({
    throttle:
      throttleParam = DEFAULT_SPATIAL_NAVIGATION_SERVICE_OPTIONS.throttle,
    throttleKeypresses = DEFAULT_SPATIAL_NAVIGATION_SERVICE_OPTIONS.throttleKeypresses
  } = {}) {
    this.throttleKeypresses = throttleKeypresses;

    this.unbindEventHandlers();
    if (Number.isInteger(throttleParam)) {
      this.throttle = throttleParam;
    }
    this.bindEventHandlers();
  }

  destroy() {
    if (this.enabled) {
      this.enabled = false;
      this.throttle = 0;
      this.throttleKeypresses = false;
      this.focusKey = null;
      this.parentsHavingFocusedChild = [];
      this.focusableComponents = {};
      this.paused = false;
      this.keyMap = DEFAULT_KEY_MAP;
      this.onUtterText = undefined;

      this.unbindEventHandlers();
    }
  }

  /**
   * Resets the current focus state and clears all saved last-focused child keys
   * across the focus tree so subsequent focus assignment uses the default initial
   * focus behavior instead of restoring previously focused components.
   *
   * Unlike `destroy()`, the service remains initialized with all event listeners,
   * configuration, and registered focusable components intact.
   */
  reset() {
    this.resetGeneration += 1;
    this.setFocusDebounced.cancel();
    this.keyDownEventListenerThrottled?.cancel();
    this.pressedKeys = {};

    this.log('reset', 'Resetting focus state and clearing saved focus history');

    if (this.visualDebugger) {
      this.visualDebugger.clear();
    }

    this.setCurrentFocusedKey(null, {});
    this.updateParentsHasFocusedChild(null, {});

    forOwn(this.focusableComponents, (component) => {
      // eslint-disable-next-line no-param-reassign
      component.lastFocusedChildKey = null;
    });
  }

  getEventType(keyCode: number | string) {
    return findKey(this.getKeyMap(), (codeList) => codeList.includes(keyCode));
  }

  bindEventHandlers() {
    this.keyDownEventListener = (key: Key, event: Event) => {
      const generation = this.resetGeneration;
      this.scheduler.schedule(async () => {
        if (this.paused === true || generation !== this.resetGeneration) {
          return;
        }

        if (this.debug) {
          this.logIndex += 1;
        }

        this.pressedKeys[key] = this.pressedKeys[key]
          ? this.pressedKeys[key] + 1
          : 1;

        if (key === KEY_ENTER && this.focusKey) {
          this.onEnterPress({ pressedKeys: this.pressedKeys });

          return;
        }

        const preventDefaultNavigation =
          this.onArrowPress(key, { pressedKeys: this.pressedKeys }) === false;

        if (this.visualDebugger) {
          this.visualDebugger.clear();
        }

        if (preventDefaultNavigation) {
          this.log('keyDownEventListener', 'default navigation prevented');
        } else {
          await this.smartNavigate(key, null, { event });
        }
      });
    };

    // Apply throttle only if the option we got is > 0 to avoid limiting the listener to every animation frame
    if (this.throttle) {
      this.keyDownEventListenerThrottled = throttle(
        this.keyDownEventListener.bind(this),
        this.throttle,
        THROTTLE_OPTIONS
      );
    }

    // When throttling then make sure to only throttle key down and cancel any queued functions in case of key up
    this.keyUpEventListener = (key: Key) => {
      this.scheduler.schedule(() => {
        delete this.pressedKeys[key];

        if (this.throttle && !this.throttleKeypresses) {
          this.keyDownEventListenerThrottled.cancel();
        }

        if (key === KEY_ENTER && this.focusKey) {
          this.onEnterRelease();
        }

        if (
          this.focusKey &&
          (key === DIRECTION_LEFT ||
            key === DIRECTION_RIGHT ||
            key === DIRECTION_UP ||
            key === DIRECTION_DOWN)
        ) {
          this.onArrowRelease(key);
        }
      });
    };

    this.layoutAdapter.addEventListeners({
      keyDown: this.throttle
        ? this.keyDownEventListenerThrottled
        : this.keyDownEventListener,
      keyUp: this.keyUpEventListener
    });
  }

  unbindEventHandlers() {
    this.layoutAdapter.removeEventListeners();
    this.keyUpEventListener = null;
    this.keyDownEventListener = null;
    this.keyDownEventListenerThrottled = null;
  }

  onEnterPress(keysDetails: KeyPressDetails) {
    const component = this.focusableComponents[this.focusKey];

    /* Guard against last-focused component being unmounted at time of onEnterPress (e.g due to UI fading out) */
    if (!component) {
      this.log('onEnterPress', 'noComponent');

      return;
    }

    /* Suppress onEnterPress if the last-focused item happens to lose its 'focused' status. */
    if (!component.focusable) {
      this.log('onEnterPress', 'componentNotFocusable');

      return;
    }

    if (component.onEnterPress) {
      component.onEnterPress(keysDetails);
    }
  }

  onEnterRelease() {
    const component = this.focusableComponents[this.focusKey];

    /* Guard against last-focused component being unmounted at time of onEnterRelease (e.g due to UI fading out) */
    if (!component) {
      this.log('onEnterRelease', 'noComponent');

      return;
    }

    /* Suppress onEnterRelease if the last-focused item happens to lose its 'focused' status. */
    if (!component.focusable) {
      this.log('onEnterRelease', 'componentNotFocusable');

      return;
    }

    if (component.onEnterRelease) {
      component.onEnterRelease();
    }
  }

  onArrowPress(direction: string, keysDetails: KeyPressDetails) {
    const component = this.focusableComponents[this.focusKey];

    /* Guard against last-focused component being unmounted at time of onArrowPress (e.g due to UI fading out) */
    if (!component) {
      this.log('onArrowPress', 'noComponent');

      return undefined;
    }

    /* It's okay to navigate AWAY from an item that has lost its 'focused' status, so we don't inspect
     * component.focusable. */

    return (
      component &&
      component.onArrowPress &&
      component.onArrowPress(direction, keysDetails)
    );
  }

  onArrowRelease(direction: string) {
    const component = this.focusableComponents[this.focusKey];

    /* Guard against last-focused component being unmounted at time of onArrowRelease (e.g due to UI fading out) */
    if (!component) {
      this.log('onArrowRelease', 'noComponent');

      return;
    }

    /* Suppress onArrowRelease if the last-focused item happens to lose its 'focused' status. */
    if (!component.focusable) {
      this.log('onArrowRelease', 'componentNotFocusable');

      return;
    }

    if (component.onArrowRelease) {
      component.onArrowRelease(direction);
    }
  }

  /**
   * Move focus by direction, if you can't use buttons or focusing by key.
   *
   * @example
   * navigateByDirection('right') // The focus is moved to right
   */
  async navigateByDirection(
    direction: string,
    focusDetails: FocusDetails = {}
  ) {
    if (this.paused === true || !this.enabled) {
      return;
    }

    const validDirections = [
      DIRECTION_DOWN,
      DIRECTION_UP,
      DIRECTION_LEFT,
      DIRECTION_RIGHT
    ];

    if (validDirections.includes(direction)) {
      this.log('navigateByDirection', 'direction', direction);
      await this.smartNavigate(direction, null, focusDetails);
    } else {
      this.log(
        'navigateByDirection',
        `Invalid direction. You passed: \`${direction}\`, but you can use only these: `,
        validDirections
      );
    }
  }

  /**
   * This function navigates between siblings OR goes up by the Tree
   * Based on the Direction
   */
  async smartNavigate(
    direction: string,
    fromParentFocusKey: string,
    focusDetails: FocusDetails
  ) {
    const generation = this.resetGeneration;
    const isVerticalDirection =
      direction === DIRECTION_DOWN || direction === DIRECTION_UP;
    const isIncrementalDirection =
      direction === DIRECTION_DOWN ||
      (this.writingDirection === WritingDirection.LTR
        ? direction === DIRECTION_RIGHT
        : direction === DIRECTION_LEFT);

    this.log('smartNavigate', 'direction', direction);
    this.log('smartNavigate', 'fromParentFocusKey', fromParentFocusKey);
    this.log('smartNavigate', 'this.focusKey', this.focusKey);

    const currentComponent =
      this.focusableComponents[fromParentFocusKey || this.focusKey];

    /**
     * When there's no currently focused component, an attempt is made, to force focus one of
     * the Focusable Containers, that have "forceFocus" flag enabled.
     */
    if (!fromParentFocusKey && !currentComponent) {
      const forcedKey = this.getForcedFocusKey();

      if (forcedKey) {
        this.setImmediateFocus(forcedKey);
      } else {
        this.log(
          'smartNavigate',
          'Aborted due to missing current component and force-focusable key'
        );
      }

      // Current component is null (e.g. nothing to navigate from)
      return;
    }

    this.log(
      'smartNavigate',
      'currentComponent',
      currentComponent ? currentComponent.focusKey : undefined,
      currentComponent ? currentComponent.node : undefined,
      currentComponent
    );

    if (currentComponent) {
      const { parentFocusKey, focusKey } = currentComponent;

      const currentParentComponent = this.focusableComponents[parentFocusKey];
      const { nextFocusResolver, measureChildrenLayout = true } =
        currentParentComponent ?? {};

      if (measureChildrenLayout) {
        await this.updateLayout(currentComponent.focusKey);
      }

      if (generation !== this.resetGeneration) {
        return;
      }

      const { layout } = currentComponent;

      const currentCutoffCoordinate =
        SpatialNavigationService.getCutoffCoordinate(
          isVerticalDirection,
          isIncrementalDirection,
          false,
          layout,
          this.writingDirection
        );

      if (measureChildrenLayout) {
        /**
         * Get only the siblings with the coords on the way of our moving direction
         */
        const threshold = Date.now() - LAYOUT_STALE_TIME;
        await Promise.all(
          Object.values(this.focusableComponents)
            .filter(
              (component) =>
                component.parentFocusKey === parentFocusKey &&
                component.focusable &&
                component.layoutUpdatedAt <= threshold
            )
            .map((component) => this.updateLayout(component.focusKey))
        );
      }

      if (generation !== this.resetGeneration) {
        return;
      }

      let nextComponent: FocusableComponent | null = null;

      if (nextFocusResolver) {
        const siblings = filter(
          this.focusableComponents,
          (component) =>
            component.parentFocusKey === parentFocusKey && component.focusable
        );
        nextComponent = nextFocusResolver(
          direction as Direction,
          focusKey,
          siblings
        );

        if (this.debug) {
          if (nextComponent != null && !siblings.includes(nextComponent)) {
            console.warn(
              `nextFocusResolver returned an invalid component. This will result in lost focus. Check the "nextFocusResolver" implementation in component with focusKey: ${parentFocusKey}`
            );
          }

          this.log(
            'smartNavigate',
            'navigation overridden by nextFocusResolver',
            nextComponent
          );
        }
      } else {
        if (this.debug && !measureChildrenLayout) {
          const focusableSiblingCount = filter(
            this.focusableComponents,
            (component) =>
              component.parentFocusKey === parentFocusKey && component.focusable
          ).length;

          if (focusableSiblingCount >= 2) {
            console.warn(
              `measureChildrenLayout is false but no nextFocusResolver is set for component with focusKey: ${parentFocusKey}. Default coordinate-based navigation requires fresh layout data and may behave incorrectly.`
            );
          }
        }

        const siblings = filter(this.focusableComponents, (component) => {
          if (
            component.parentFocusKey === parentFocusKey &&
            component.focusKey !== currentComponent.focusKey &&
            component.focusable &&
            component.layout
          ) {
            const siblingCutoffCoordinate =
              SpatialNavigationService.getCutoffCoordinate(
                isVerticalDirection,
                isIncrementalDirection,
                true,
                component.layout,
                this.writingDirection
              );

            return isVerticalDirection
              ? isIncrementalDirection
                ? siblingCutoffCoordinate >= currentCutoffCoordinate // vertical next
                : siblingCutoffCoordinate <= currentCutoffCoordinate // vertical previous
              : this.writingDirection === WritingDirection.LTR
              ? isIncrementalDirection
                ? siblingCutoffCoordinate >= currentCutoffCoordinate // horizontal LTR next
                : siblingCutoffCoordinate <= currentCutoffCoordinate // horizontal LTR previous
              : isIncrementalDirection
              ? siblingCutoffCoordinate <= currentCutoffCoordinate // horizontal RTL next
              : siblingCutoffCoordinate >= currentCutoffCoordinate; // horizontal RTL previous
          }

          return false;
        });

        if (this.debug) {
          this.log(
            'smartNavigate',
            'currentCutoffCoordinate',
            currentCutoffCoordinate
          );
          this.log(
            'smartNavigate',
            'siblings',
            `${siblings.length} elements:`,
            siblings.map((sibling) => sibling.focusKey).join(', '),
            siblings.map((sibling) => sibling.node),
            siblings.map((sibling) => sibling)
          );
        }

        if (this.visualDebugger) {
          const refCorners = SpatialNavigationService.getRefCorners(
            direction,
            false,
            layout
          );

          this.visualDebugger.drawPoint(refCorners.a.x, refCorners.a.y);
          this.visualDebugger.drawPoint(refCorners.b.x, refCorners.b.y);
        }

        const sortedSiblings = this.sortSiblingsByPriority(
          siblings,
          layout,
          direction,
          focusKey
        );

        nextComponent = first(sortedSiblings);
      }

      this.log(
        'smartNavigate',
        'nextComponent',
        nextComponent ? nextComponent.focusKey : undefined,
        nextComponent ? nextComponent.node : undefined,
        nextComponent
      );

      if (nextComponent) {
        this.setImmediateFocus(nextComponent.focusKey, focusDetails);
      } else {
        const parentComponent = this.focusableComponents[parentFocusKey];

        const focusBoundaryDirections = parentComponent?.isFocusBoundary
          ? parentComponent.focusBoundaryDirections || [direction]
          : [];

        if (!parentComponent || !focusBoundaryDirections.includes(direction)) {
          await this.smartNavigate(direction, parentFocusKey, focusDetails);
        }
      }
    }
  }

  saveLastFocusedChildKey(component: FocusableComponent, focusKey: string) {
    if (component) {
      this.log(
        'saveLastFocusedChildKey',
        `${component.focusKey} lastFocusedChildKey set`,
        focusKey
      );

      // eslint-disable-next-line no-param-reassign
      component.lastFocusedChildKey = focusKey;
    }
  }

  log(functionName: string, debugString: string, ...rest: any[]) {
    if (this.debug) {
      // eslint-disable-next-line no-console
      console.log(
        `%c${functionName}%c${debugString}`,
        `background: ${
          DEBUG_FN_COLORS[this.logIndex % DEBUG_FN_COLORS.length]
        }; color: black; padding: 1px 5px;`,
        'background: #333; color: #BADA55; padding: 1px 5px;',
        ...rest
      );
    }
  }

  /**
   * Returns the current focus key
   */
  getCurrentFocusKey(): string {
    return this.focusKey;
  }

  /**
   * Returns the focus key to which focus can be forced if there are force-focusable components.
   * A component closest to the top left viewport corner (0,0) is returned.
   */
  getForcedFocusKey(): string | undefined {
    const forceFocusableComponents = filter(
      this.focusableComponents,
      (component) => component.focusable && component.forceFocus
    );

    /**
     * Searching of the top level component that is closest to the top left viewport corner (0,0).
     * To achieve meaningful and coherent results, 'down' direction is forced.
     */
    const sortedForceFocusableComponents = this.sortSiblingsByPriority(
      forceFocusableComponents,
      {
        x: 0,
        y: 0,
        width: 0,
        height: 0,
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
        node: null
      },
      'down',
      ROOT_FOCUS_KEY
    );

    return first(sortedForceFocusableComponents)?.focusKey;
  }

  /**
   * This function tries to determine the next component to Focus
   * It's either the target node OR the one down by the Tree if node has children components
   * Based on "targetFocusKey" which means the "intended component to focus"
   */
  async getNextFocusKey(targetFocusKey: string): Promise<string> {
    const targetComponent = this.focusableComponents[targetFocusKey];

    /**
     * Security check, if component doesn't exist, stay on the same focusKey
     */
    if (!targetComponent) {
      return targetFocusKey;
    }

    const children = filter(
      this.focusableComponents,
      (component) =>
        component.parentFocusKey === targetFocusKey && component.focusable
    );

    if (children.length > 0) {
      const { lastFocusedChildKey, preferredChildFocusKey } = targetComponent;

      this.log(
        'getNextFocusKey',
        'lastFocusedChildKey is',
        lastFocusedChildKey
      );
      this.log(
        'getNextFocusKey',
        'preferredChildFocusKey is',
        preferredChildFocusKey
      );

      /**
       * First of all trying to focus last focused child
       */
      if (
        lastFocusedChildKey &&
        targetComponent.saveLastFocusedChild &&
        this.isParticipatingFocusableComponent(lastFocusedChildKey)
      ) {
        this.log(
          'getNextFocusKey',
          'lastFocusedChildKey will be focused',
          lastFocusedChildKey
        );

        return this.getNextFocusKey(lastFocusedChildKey);
      }

      /**
       * If there is no lastFocusedChild, trying to focus the preferred focused key
       */
      if (
        preferredChildFocusKey &&
        this.isParticipatingFocusableComponent(preferredChildFocusKey) &&
        this.isDescendantOf(preferredChildFocusKey, targetFocusKey)
      ) {
        this.log(
          'getNextFocusKey',
          'preferredChildFocusKey will be focused',
          preferredChildFocusKey
        );

        return this.getNextFocusKey(preferredChildFocusKey);
      }

      /**
       * Otherwise, trying to focus something by coordinates
       */
      await Promise.all(
        children.map((component) => this.updateLayout(component.focusKey))
      );
      const { focusKey: childKey } = getChildClosestToOrigin(
        children,
        this.writingDirection
      );

      this.log('getNextFocusKey', 'childKey will be focused', childKey);

      return this.getNextFocusKey(childKey);
    }

    /**
     * If no children, just return targetFocusKey back
     */
    this.log('getNextFocusKey', 'targetFocusKey', targetFocusKey);

    return targetFocusKey;
  }

  addFocusable({
    focusKey,
    node,
    parentFocusKey,
    onEnterPress,
    onEnterRelease,
    onArrowPress,
    onArrowRelease,
    onFocus,
    onBlur,
    saveLastFocusedChild,
    trackChildren,
    onUpdateFocus,
    onUpdateHasFocusedChild,
    preferredChildFocusKey,
    autoRestoreFocus,
    forceFocus,
    focusable,
    isFocusBoundary,
    focusBoundaryDirections,
    accessibilityLabel,
    nextFocusResolver,
    measureChildrenLayout
  }: FocusableComponent) {
    this.focusableComponents[focusKey] = {
      focusKey,
      node,
      parentFocusKey,
      onEnterPress,
      onEnterRelease,
      onArrowPress,
      onArrowRelease,
      onFocus,
      onBlur,
      onUpdateFocus,
      onUpdateHasFocusedChild,
      nextFocusResolver,
      measureChildrenLayout,
      saveLastFocusedChild,
      trackChildren,
      preferredChildFocusKey,
      focusable,
      isFocusBoundary,
      focusBoundaryDirections,
      autoRestoreFocus,
      forceFocus,
      accessibilityLabel,
      lastFocusedChildKey: null,
      layoutUpdatedAt: 0,
      layout: {
        x: 0,
        y: 0,
        width: 0,
        height: 0,
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,

        /**
         * Node ref is also duplicated in layout to be reported in onFocus callback
         */
        node
      }
    };

    if (!node) {
      // eslint-disable-next-line no-console
      console.warn(
        'Component added without a node reference. This will result in its coordinates being empty and may cause lost focus. Check the "ref" passed to "useFocusable": ',
        this.focusableComponents[focusKey]
      );
    }

    this.updateLayout(focusKey);

    this.log(
      'addFocusable',
      'Component added: ',
      this.focusableComponents[focusKey]
    );

    /**
     * If for some reason this component was already focused before it was added, call the update.
     * Gated behind the focusOnPresetKey option (enabled by default) so this implicit refocus can
     * be opted out of.
     */
    if (this.focusOnPresetKey && focusKey === this.focusKey) {
      this.setImmediateFocus(preferredChildFocusKey || focusKey);
    }

    /**
     * Parent nodes are created after children, and child may focus itself.
     * If so, it's required to check if parent lies on a path to focused child.
     */
    let currentComponent = this.focusableComponents[this.focusKey];
    while (currentComponent) {
      if (currentComponent.parentFocusKey === focusKey) {
        this.updateParentsHasFocusedChild(this.focusKey, {});
        this.updateParentsLastFocusedChild(this.focusKey);
        break;
      }
      currentComponent =
        this.focusableComponents[currentComponent.parentFocusKey];
    }
  }

  removeFocusable({ focusKey }: FocusableComponentRemovePayload) {
    const componentToRemove = this.focusableComponents[focusKey];

    if (componentToRemove) {
      const { parentFocusKey, onUpdateFocus } = componentToRemove;

      onUpdateFocus(false);

      this.log('removeFocusable', 'Component removed: ', componentToRemove);

      delete this.focusableComponents[focusKey];

      const hadFocusedChild = this.parentsHavingFocusedChild.includes(focusKey);
      this.parentsHavingFocusedChild = this.parentsHavingFocusedChild.filter(
        (parentWithFocusedChild) => parentWithFocusedChild !== focusKey
      );

      const parentComponent = this.focusableComponents[parentFocusKey];
      const isFocused = focusKey === this.focusKey;

      /**
       * If the component was stored as lastFocusedChild, clear lastFocusedChildKey from parent
       */
      if (parentComponent && parentComponent.lastFocusedChildKey === focusKey) {
        parentComponent.lastFocusedChildKey = null;
      }

      /**
       * If the component was also focused at this time, OR had focused child, focus its parent -> it will focus another child
       * Normally the order of components unmount is children -> parents, but sometimes parent can be removed before the child
       * So we need to check not only for the current Leaf component focus state, but also if it was a Parent that had focused child
       */
      if (
        (isFocused || hadFocusedChild) &&
        parentComponent &&
        parentComponent.autoRestoreFocus
      ) {
        this.log(
          'removeFocusable',
          'Component removed: ',
          isFocused ? 'Leaf component' : 'Container component',
          'Auto restoring focus to: ',
          parentFocusKey
        );

        /**
         * Focusing parent with a slight delay
         * This is to avoid multiple focus restorations if multiple children getting unmounted in one render cycle
         */
        this.setFocusDebounced(parentFocusKey);
      }
    }
  }

  async getNodeLayoutByFocusKey(focusKey: string) {
    const component = this.focusableComponents[focusKey];

    if (component) {
      await this.updateLayout(component.focusKey);

      return component.layout;
    }

    return null;
  }

  setCurrentFocusedKey(newFocusKey: string, focusDetails: FocusDetails) {
    if (
      this.isFocusableComponent(this.focusKey) &&
      newFocusKey !== this.focusKey
    ) {
      const oldComponent = this.focusableComponents[this.focusKey];
      oldComponent.onUpdateFocus(false);
      this.layoutAdapter.blurNode(oldComponent);

      this.getNodeLayoutByFocusKey(this.focusKey).then((layout) => {
        oldComponent.onBlur(layout, focusDetails);
        this.log('setCurrentFocusedKey', 'onBlur', oldComponent);
      });
    }

    this.focusKey = newFocusKey;

    if (this.isFocusableComponent(this.focusKey)) {
      const newComponent = this.focusableComponents[this.focusKey];

      this.layoutAdapter.focusNode(newComponent);

      newComponent.onUpdateFocus(true);
      this.getNodeLayoutByFocusKey(this.focusKey).then((layout) => {
        newComponent.onFocus(layout, focusDetails);
        this.log('setCurrentFocusedKey', 'onFocus', newComponent);
      });
    }
  }

  updateParentsHasFocusedChild(focusKey: string, focusDetails: FocusDetails) {
    const parents = [];

    let currentComponent = this.focusableComponents[focusKey];

    /**
     * Recursively iterate the tree up and find all the parents' focus keys
     */
    while (currentComponent) {
      const { parentFocusKey } = currentComponent;

      const parentComponent = this.focusableComponents[parentFocusKey];

      if (parentComponent) {
        const { focusKey: currentParentFocusKey } = parentComponent;

        parents.push(currentParentFocusKey);
      }

      currentComponent = parentComponent;
    }

    const parentsToRemoveFlag = difference(
      this.parentsHavingFocusedChild,
      parents
    );
    const parentsToAddFlag = difference(
      parents,
      this.parentsHavingFocusedChild
    );

    forEach(parentsToRemoveFlag, (parentFocusKey) => {
      const parentComponent = this.focusableComponents[parentFocusKey];

      if (parentComponent && parentComponent.trackChildren) {
        parentComponent.onUpdateHasFocusedChild(false);
      }
      this.onIntermediateNodeBecameBlurred(parentFocusKey, focusDetails);
    });

    forEach(parentsToAddFlag, (parentFocusKey) => {
      const parentComponent = this.focusableComponents[parentFocusKey];

      if (parentComponent && parentComponent.trackChildren) {
        parentComponent.onUpdateHasFocusedChild(true);
      }
      this.onIntermediateNodeBecameFocused(parentFocusKey, focusDetails);
    });

    this.parentsHavingFocusedChild = parents;
  }

  updateParentsLastFocusedChild(focusKey: string) {
    let currentComponent = this.focusableComponents[focusKey];

    /**
     * Recursively iterate the tree up and update all the parent's lastFocusedChild
     */
    while (currentComponent) {
      const { parentFocusKey } = currentComponent;

      const parentComponent = this.focusableComponents[parentFocusKey];

      if (parentComponent) {
        this.saveLastFocusedChildKey(
          parentComponent,
          currentComponent.focusKey
        );
      }

      currentComponent = parentComponent;
    }
  }

  getKeyMap() {
    return this.keyMap;
  }

  setKeyMap(keyMap: BackwardsCompatibleKeyMap) {
    this.keyMap = {
      ...this.getKeyMap(),
      ...normalizeKeyMap(keyMap)
    };
  }

  isFocusableComponent(focusKey: string) {
    return !!this.focusableComponents[focusKey];
  }

  /**
   * Checks whether the focusableComponent is actually participating in spatial navigation (in other words, is a
   * 'focusable' focusableComponent). Seems less confusing than calling it isFocusableFocusableComponent()
   */
  isParticipatingFocusableComponent(focusKey: string) {
    return (
      this.isFocusableComponent(focusKey) &&
      this.focusableComponents[focusKey].focusable
    );
  }

  /**
   * Checks whether the focusableComponent is a descendant of another component.
   * @param focusKey The focus key of the component to check
   * @param ancestorFocusKey The focus key of the ancestor component
   * @returns Whether the focusableComponent is a descendant of the ancestor component
   */
  isDescendantOf(focusKey: string, ancestorFocusKey: string): boolean {
    let currentComponent = this.focusableComponents[focusKey];
    while (currentComponent) {
      if (currentComponent.parentFocusKey === ancestorFocusKey) {
        return true;
      }
      currentComponent =
        this.focusableComponents[currentComponent.parentFocusKey];
    }
    return false;
  }

  onIntermediateNodeBecameFocused(
    focusKey: string,
    focusDetails: FocusDetails
  ) {
    if (this.isParticipatingFocusableComponent(focusKey)) {
      this.getNodeLayoutByFocusKey(focusKey).then((layout) => {
        this.focusableComponents[focusKey]?.onFocus(layout, focusDetails);
      });
    }
  }

  onIntermediateNodeBecameBlurred(
    focusKey: string,
    focusDetails: FocusDetails
  ) {
    if (this.isParticipatingFocusableComponent(focusKey)) {
      this.getNodeLayoutByFocusKey(focusKey).then((layout) => {
        this.focusableComponents[focusKey]?.onBlur(layout, focusDetails);
      });
    }
  }

  pause() {
    this.paused = true;
  }

  resume() {
    this.paused = false;
  }

  /**
   * Builds and utters accessibility labels when focus changes.
   * Parent region labels are spoken only when entering a new region (similar to aria-label on role=region).
   * When navigating within the same parent, only the leaf node's label is spoken.
   *
   * Must be called BEFORE updateParentsHasFocusedChild so we can compare
   * the new parent chain against the current one to detect newly entered regions.
   */
  private utterAccessibilityLabels(newFocusKey: string) {
    if (!this.onUtterText) {
      return;
    }

    // Don't utter if focus hasn't actually changed
    if (newFocusKey === this.focusKey) {
      return;
    }

    const newComponent = this.focusableComponents[newFocusKey];
    if (!newComponent) {
      return;
    }

    // Walk up the tree to collect all parents of the new focus key (bottom-up)
    const parentChain: string[] = [];
    let current = this.focusableComponents[newFocusKey];

    while (current) {
      const { parentFocusKey } = current;
      const parentComponent = this.focusableComponents[parentFocusKey];

      if (parentComponent) {
        parentChain.push(parentFocusKey);
      }

      current = parentComponent;
    }

    // Find newly entered parent regions (parents not in the current focused parent chain).
    // These are regions whose labels should be spoken because focus is entering them for the first time.
    const newlyEnteredParents = parentChain.filter(
      (key) => !this.parentsHavingFocusedChild.includes(key)
    );

    // Reverse to get top-down order (root → leaf) for natural reading order
    newlyEnteredParents.reverse();

    // Collect labels from newly entered parent regions and the leaf node
    const labels: string[] = [];

    newlyEnteredParents.forEach((parentKey) => {
      const parent = this.focusableComponents[parentKey];

      if (parent?.accessibilityLabel) {
        labels.push(parent.accessibilityLabel);
      }
    });

    if (newComponent.accessibilityLabel) {
      labels.push(newComponent.accessibilityLabel);
    }

    if (labels.length > 0) {
      this.onUtterText(labels.join(', '));
    }
  }

  // setImmediateFocus has the same signature as setFocus
  private setImmediateFocus: (
    focusKey: string,
    focusDetails?: FocusDetails
  ) => void;

  async setFocus(focusKey: string, focusDetails: FocusDetails = {}) {
    // Cancel any pending auto-restore focus calls if we are setting focus manually
    this.setFocusDebounced.cancel();

    if (!this.enabled) {
      return;
    }

    const generation = this.resetGeneration;

    this.log('setFocus', 'focusKey', focusKey);

    /**
     * When focusKey is not provided or is equal to `ROOT_FOCUS_KEY`, an attempt is made,
     * to force focus one of the Focusable Containers, that have "forceFocus" flag enabled.
     * A component closest to the top left viewport corner (0,0) is force-focused.
     */
    if (!focusKey || focusKey === ROOT_FOCUS_KEY) {
      // eslint-disable-next-line no-param-reassign
      focusKey = this.getForcedFocusKey();

      // If there is no force-focusable key either then we abort
      if (!focusKey) {
        this.log('setFocus', 'Aborted due to missing force-focusable key');
        return;
      }
    }

    const newFocusKey = await this.getNextFocusKey(focusKey);

    if (generation !== this.resetGeneration) {
      return;
    }

    if (!newFocusKey) {
      this.log('setFocus', 'Aborted due to missing next focus key');
      return;
    }
    this.log('setFocus', 'newFocusKey', newFocusKey);

    // Utter accessibility labels BEFORE updating parents so we can detect newly entered regions
    this.utterAccessibilityLabels(newFocusKey);

    this.setCurrentFocusedKey(newFocusKey, focusDetails);
    this.updateParentsHasFocusedChild(newFocusKey, focusDetails);
    this.updateParentsLastFocusedChild(newFocusKey);
  }

  async updateAllLayouts() {
    if (!this.enabled) {
      return;
    }

    await Promise.all(
      Object.values(this.focusableComponents)
        .filter(
          (component) =>
            this.focusableComponents[component.parentFocusKey]
              ?.measureChildrenLayout !== false
        )
        .map((component) => this.updateLayout(component.focusKey))
    );
  }

  async updateLayout(focusKey: string) {
    const component = this.focusableComponents[focusKey];

    if (!component) {
      return;
    }

    component.layout = await this.layoutAdapter.measureLayout(component);
    component.layoutUpdatedAt = Date.now();
  }

  updateFocusable(
    focusKey: string,
    {
      node,
      preferredChildFocusKey,
      focusable,
      isFocusBoundary,
      focusBoundaryDirections,
      onEnterPress,
      onEnterRelease,
      onArrowPress,
      onFocus,
      onBlur,
      accessibilityLabel,
      nextFocusResolver,
      measureChildrenLayout
    }: FocusableComponentUpdatePayload
  ) {
    const component = this.focusableComponents[focusKey];

    if (component) {
      component.preferredChildFocusKey = preferredChildFocusKey;
      component.focusable = focusable;
      component.isFocusBoundary = isFocusBoundary;
      component.focusBoundaryDirections = focusBoundaryDirections;
      component.onEnterPress = onEnterPress;
      component.onEnterRelease = onEnterRelease;
      component.onArrowPress = onArrowPress;
      component.onFocus = onFocus;
      component.onBlur = onBlur;
      component.accessibilityLabel = accessibilityLabel;
      component.nextFocusResolver = nextFocusResolver;
      component.measureChildrenLayout = measureChildrenLayout;
      // Reset layout updated at to force a layout update
      component.layoutUpdatedAt = 0;

      if (node) {
        component.node = node;
      }
    }
  }

  doesFocusableExist(focusKey: string) {
    return !!this.focusableComponents[focusKey];
  }

  /**
   * Makes a container forget its last focused child, so the next time focus enters it,
   * it goes to `preferredChildFocusKey` (or the first child) instead. Does not move focus.
   */
  clearLastFocusedChild(focusKey: string) {
    const component = this.focusableComponents[focusKey];

    if (component) {
      component.lastFocusedChildKey = null;
    }
  }

  /**
   * This function updates the writing direction
   * @param rtl whether the writing direction is right-to-left
   */
  updateRtl(rtl: boolean) {
    this.writingDirection = rtl ? WritingDirection.RTL : WritingDirection.LTR;
  }
}

/**
 * Export singleton
 */
export const SpatialNavigation = new SpatialNavigationService();

export const {
  init,
  setThrottle,
  destroy,
  reset,
  setKeyMap,
  setFocus,
  navigateByDirection,
  pause,
  resume,
  updateAllLayouts,
  getCurrentFocusKey,
  doesFocusableExist,
  clearLastFocusedChild,
  updateRtl
} = SpatialNavigation;
