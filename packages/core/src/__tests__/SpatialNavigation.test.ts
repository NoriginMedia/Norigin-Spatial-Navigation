import {
  ROOT_FOCUS_KEY,
  SpatialNavigation,
  destroy,
  init,
  reset,
  type Direction,
  type NextFocusResolver
} from '../SpatialNavigation';
import { measureLayout } from '../measureLayout';
import {
  createHorizontalLayout,
  createHorizontalLayoutWithResolver,
  createRootNode,
  createVerticalLayout
} from './domNodes';

const settle = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });

const wait = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

const createMeasureLayoutSpy = () => {
  const measuredFocusKeys: string[] = [];

  const measureLayoutSpy = jest.fn(
    (component: { focusKey: string; node: HTMLElement }) => {
      measuredFocusKeys.push(component.focusKey);

      return Promise.resolve({
        ...measureLayout(component.node),
        node: component.node
      });
    }
  );

  return { measureLayoutSpy, measuredFocusKeys };
};

describe('SpatialNavigation', () => {
  beforeEach(() => {
    window.innerWidth = 1920;
    window.innerHeight = 1280;
    init();
  });

  afterEach(() => {
    destroy();
  });

  it('should allow horizontal navigation', async () => {
    createHorizontalLayout();

    expect(SpatialNavigation.getCurrentFocusKey()).not.toBe('child-1');

    SpatialNavigation.setFocus(ROOT_FOCUS_KEY);
    await settle();
    expect(SpatialNavigation.getCurrentFocusKey()).toBe('child-1');

    SpatialNavigation.navigateByDirection('right', {});
    await settle();
    expect(SpatialNavigation.getCurrentFocusKey()).toBe('child-2');

    SpatialNavigation.navigateByDirection('up', {});
    await settle();
    expect(SpatialNavigation.getCurrentFocusKey()).toBe('child-2');

    SpatialNavigation.navigateByDirection('left', {});
    await settle();
    expect(SpatialNavigation.getCurrentFocusKey()).toBe('child-1');

    SpatialNavigation.navigateByDirection('down', {});
    await settle();
    expect(SpatialNavigation.getCurrentFocusKey()).toBe('child-1');
  });

  it('should allow vertical navigation', async () => {
    createVerticalLayout();

    expect(SpatialNavigation.getCurrentFocusKey()).not.toBe('child-1');

    SpatialNavigation.setFocus(ROOT_FOCUS_KEY);
    await settle();
    expect(SpatialNavigation.getCurrentFocusKey()).toBe('child-1');

    SpatialNavigation.navigateByDirection('right', {});
    await settle();
    expect(SpatialNavigation.getCurrentFocusKey()).toBe('child-1');

    SpatialNavigation.navigateByDirection('up', {});
    await settle();
    expect(SpatialNavigation.getCurrentFocusKey()).toBe('child-1');

    SpatialNavigation.navigateByDirection('left', {});
    await settle();
    expect(SpatialNavigation.getCurrentFocusKey()).toBe('child-1');

    SpatialNavigation.navigateByDirection('down', {});
    await settle();
    expect(SpatialNavigation.getCurrentFocusKey()).toBe('child-2');

    SpatialNavigation.navigateByDirection('down', {});
    await settle();
    expect(SpatialNavigation.getCurrentFocusKey()).toBe('child-2');
  });

  it('should allow manual focus', async () => {
    createHorizontalLayout();

    expect(SpatialNavigation.getCurrentFocusKey()).not.toBe('child-1');

    SpatialNavigation.setFocus('child-2');
    await settle();
    expect(SpatialNavigation.getCurrentFocusKey()).toBe('child-2');
  });

  it('should ignore events if paused', async () => {
    createHorizontalLayout();
    SpatialNavigation.pause();

    SpatialNavigation.setFocus('child-1');
    await settle();
    expect(SpatialNavigation.getCurrentFocusKey()).toBe('child-1');

    SpatialNavigation.navigateByDirection('right', {});
    await settle();
    expect(SpatialNavigation.getCurrentFocusKey()).toBe('child-1');
  });

  it('should be able to update a focusable reference', async () => {
    createHorizontalLayout();

    expect(SpatialNavigation.getCurrentFocusKey()).not.toBe('child-1');

    SpatialNavigation.setFocus(ROOT_FOCUS_KEY);
    await settle();
    expect(SpatialNavigation.getCurrentFocusKey()).toBe('child-1');

    SpatialNavigation.updateFocusable('child-2', {
      node: {
        offsetLeft: 1600,
        offsetTop: 100,
        offsetWidth: 400,
        offsetHeight: 200,
        parentElement: {
          offsetLeft: 0,
          offsetTop: 0,
          offsetWidth: 1920,
          offsetHeight: 1280
        } as HTMLElement,
        offsetParent: {
          offsetLeft: 0,
          offsetTop: 0,
          scrollLeft: 0,
          scrollTop: 0,
          offsetWidth: 1920,
          offsetHeight: 1280,
          nodeType: Node.ELEMENT_NODE
        } as HTMLElement
      } as unknown as HTMLElement,
      isFocusBoundary: false,
      focusable: true,
      onEnterPress: () => {},
      onEnterRelease: () => {},
      onFocus: () => {},
      onBlur: () => {},
      onArrowPress: () => true,
      onArrowRelease: () => {}
    });

    SpatialNavigation.navigateByDirection('right', {});
    await settle();
    expect(SpatialNavigation.getCurrentFocusKey()).toBe('child-3');

    SpatialNavigation.navigateByDirection('right', {});
    await settle();
    expect(SpatialNavigation.getCurrentFocusKey()).toBe('child-2');
  });

  it('should be able to remove a focusable reference', async () => {
    createHorizontalLayout();

    expect(SpatialNavigation.getCurrentFocusKey()).not.toBe('child-1');

    SpatialNavigation.setFocus(ROOT_FOCUS_KEY);
    await settle();
    expect(SpatialNavigation.getCurrentFocusKey()).toBe('child-1');

    SpatialNavigation.removeFocusable({ focusKey: 'child-2' });

    SpatialNavigation.navigateByDirection('right', {});
    await settle();
    expect(SpatialNavigation.getCurrentFocusKey()).toBe('child-3');
  });

  describe('clearLastFocusedChild', () => {
    const addNode = (
      focusKey: string,
      parentFocusKey: string,
      offsetLeft: number,
      { preferredChildFocusKey }: { preferredChildFocusKey?: string } = {}
    ) => {
      SpatialNavigation.addFocusable({
        focusKey,
        node: {
          offsetLeft,
          offsetTop: 100,
          offsetWidth: 400,
          offsetHeight: 200,
          parentElement: {
            offsetLeft: 0,
            offsetTop: 0,
            offsetWidth: 1920,
            offsetHeight: 1280
          } as HTMLElement,
          offsetParent: {
            offsetLeft: 0,
            offsetTop: 0,
            scrollLeft: 0,
            scrollTop: 0,
            offsetWidth: 1920,
            offsetHeight: 1280,
            nodeType: Node.ELEMENT_NODE
          } as HTMLElement
        } as unknown as HTMLElement,
        isFocusBoundary: false,
        parentFocusKey,
        preferredChildFocusKey,
        focusable: true,
        trackChildren: false,
        forceFocus: false,
        autoRestoreFocus: true,
        saveLastFocusedChild: true,
        onEnterPress: () => {},
        onEnterRelease: () => {},
        onFocus: () => {},
        onBlur: () => {},
        onArrowPress: () => true,
        onArrowRelease: () => {},
        onUpdateFocus: () => {},
        onUpdateHasFocusedChild: () => {}
      });
    };

    const createContainer = (preferredChildFocusKey?: string) => {
      createRootNode();
      addNode('container', ROOT_FOCUS_KEY, 0, { preferredChildFocusKey });
      addNode('item-1', 'container', 100);
      addNode('item-2', 'container', 600);
      addNode('item-3', 'container', 1100);
    };

    it('restores the last focused child when not cleared', async () => {
      createContainer();

      SpatialNavigation.setFocus('item-3');
      await settle();

      SpatialNavigation.setFocus('container');
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('item-3');
    });

    it('makes the container fall back to its first child once cleared', async () => {
      createContainer();

      SpatialNavigation.setFocus('item-3');
      await settle();

      SpatialNavigation.clearLastFocusedChild('container');

      SpatialNavigation.setFocus('container');
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('item-1');
    });

    it('makes the container fall back to preferredChildFocusKey once cleared', async () => {
      createContainer('item-2');

      SpatialNavigation.setFocus('item-3');
      await settle();

      SpatialNavigation.clearLastFocusedChild('container');

      SpatialNavigation.setFocus('container');
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('item-2');
    });

    it('does not move focus', async () => {
      createContainer();

      SpatialNavigation.setFocus('item-3');
      await settle();

      SpatialNavigation.clearLastFocusedChild('container');
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('item-3');
    });

    it('ignores unknown focus keys', () => {
      expect(() =>
        SpatialNavigation.clearLastFocusedChild('missing')
      ).not.toThrow();
    });
  });

  describe('focusOnPresetKey', () => {
    const addPresetChild = (onUpdateFocus: (focused: boolean) => void) => {
      SpatialNavigation.addFocusable({
        focusKey: 'preset-child',
        node: {
          offsetLeft: 100,
          offsetTop: 100,
          offsetWidth: 400,
          offsetHeight: 200,
          parentElement: {
            offsetLeft: 0,
            offsetTop: 0,
            offsetWidth: 1920,
            offsetHeight: 1280
          } as HTMLElement,
          offsetParent: {
            offsetLeft: 0,
            offsetTop: 0,
            scrollLeft: 0,
            scrollTop: 0,
            offsetWidth: 1920,
            offsetHeight: 1280,
            nodeType: Node.ELEMENT_NODE
          } as HTMLElement
        } as unknown as HTMLElement,
        isFocusBoundary: false,
        parentFocusKey: ROOT_FOCUS_KEY,
        focusable: true,
        trackChildren: false,
        forceFocus: false,
        autoRestoreFocus: true,
        saveLastFocusedChild: false,
        onEnterPress: () => {},
        onEnterRelease: () => {},
        onFocus: () => {},
        onBlur: () => {},
        onArrowPress: () => true,
        onArrowRelease: () => {},
        onUpdateFocus,
        onUpdateHasFocusedChild: () => {}
      });
    };

    it('focuses a component on add when its key was pre-set as current focus (enabled by default)', async () => {
      createRootNode();

      // Pre-set focus to a component that has not mounted yet
      SpatialNavigation.setFocus('preset-child');
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('preset-child');

      const onUpdateFocus = jest.fn();
      addPresetChild(onUpdateFocus);
      await settle();

      // The component is auto-focused on add, so its focus callback fires
      expect(onUpdateFocus).toHaveBeenCalledWith(true);
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('preset-child');
    });

    it('does not focus a component on add when focusOnPresetKey is false', async () => {
      destroy();
      init({ focusOnPresetKey: false });
      createRootNode();

      // Pre-set focus to a component that has not mounted yet
      SpatialNavigation.setFocus('preset-child');
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('preset-child');

      const onUpdateFocus = jest.fn();
      addPresetChild(onUpdateFocus);

      // The implicit refocus is disabled, so the focus callback does not fire on add
      expect(onUpdateFocus).not.toHaveBeenCalled();
    });
  });

  describe('measureChildrenLayout', () => {
    it('measures sibling layouts by default when navigating', async () => {
      const { measureLayoutSpy, measuredFocusKeys } = createMeasureLayoutSpy();

      destroy();
      init({ layoutAdapter: { measureLayout: measureLayoutSpy } });
      createHorizontalLayout();

      SpatialNavigation.setFocus(ROOT_FOCUS_KEY);
      await settle();
      // Let the initial layouts go stale so the sibling loop is forced to re-measure them
      await wait(20);
      measuredFocusKeys.length = 0;

      SpatialNavigation.navigateByDirection('right', {});
      await settle();

      // The uninvolved sibling was still re-measured as part of the default coordinate-based navigation
      expect(measuredFocusKeys).toContain('child-3');
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('child-2');
    });

    it('does not measure sibling layouts when false and a nextFocusResolver is set', async () => {
      const { measureLayoutSpy, measuredFocusKeys } = createMeasureLayoutSpy();
      const nextFocusResolver: NextFocusResolver = (
        _direction,
        _focusKey,
        siblings
      ) => siblings.find((sibling) => sibling.focusKey === 'child-2') ?? null;

      destroy();
      init({ layoutAdapter: { measureLayout: measureLayoutSpy } });
      createHorizontalLayoutWithResolver({
        nextFocusResolver,
        measureChildrenLayout: false
      });

      SpatialNavigation.setFocus(ROOT_FOCUS_KEY);
      await settle();
      await wait(20);
      measuredFocusKeys.length = 0;

      SpatialNavigation.navigateByDirection('right', {});
      await settle();

      // The uninvolved sibling was left untouched: measurement was skipped entirely
      expect(measuredFocusKeys).not.toContain('child-3');
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('child-2');
    });
  });

  describe('reset', () => {
    const createMockNode = (offsetLeft: number, offsetTop: number) => {
      const attributes: Record<string, string> = {};

      return {
        offsetLeft,
        offsetTop,
        offsetWidth: 400,
        offsetHeight: 200,
        setAttribute: jest.fn((name: string, value: string) => {
          attributes[name] = value;
        }),
        removeAttribute: jest.fn((name: string) => {
          delete attributes[name];
        }),
        getAttribute: (name: string) => attributes[name] ?? null,
        parentElement: {
          offsetLeft: 0,
          offsetTop: 0,
          offsetWidth: 1920,
          offsetHeight: 1280
        } as HTMLElement,
        offsetParent: {
          offsetLeft: 0,
          offsetTop: 0,
          scrollLeft: 0,
          scrollTop: 0,
          offsetWidth: 1920,
          offsetHeight: 1280,
          nodeType: Node.ELEMENT_NODE
        } as HTMLElement
      } as unknown as HTMLElement & {
        setAttribute: jest.Mock;
        removeAttribute: jest.Mock;
        getAttribute: (name: string) => string | null;
      };
    };

    const addNode = (
      focusKey: string,
      parentFocusKey: string,
      offsetLeft: number,
      offsetTop = 100,
      options: {
        preferredChildFocusKey?: string;
        saveLastFocusedChild?: boolean;
        trackChildren?: boolean;
        forceFocus?: boolean;
        autoRestoreFocus?: boolean;
        isFocusBoundary?: boolean;
        focusBoundaryDirections?: Direction[];
        accessibilityLabel?: string;
        onFocus?: jest.Mock;
        onBlur?: jest.Mock;
        onUpdateFocus?: jest.Mock;
        onUpdateHasFocusedChild?: jest.Mock;
      } = {}
    ) => {
      const node = createMockNode(offsetLeft, offsetTop);

      SpatialNavigation.addFocusable({
        focusKey,
        node,
        isFocusBoundary: options.isFocusBoundary ?? false,
        focusBoundaryDirections: options.focusBoundaryDirections,
        parentFocusKey,
        preferredChildFocusKey: options.preferredChildFocusKey,
        focusable: true,
        trackChildren: options.trackChildren ?? false,
        forceFocus: options.forceFocus ?? false,
        autoRestoreFocus: options.autoRestoreFocus ?? true,
        saveLastFocusedChild: options.saveLastFocusedChild ?? true,
        accessibilityLabel: options.accessibilityLabel,
        onEnterPress: () => {},
        onEnterRelease: () => {},
        onFocus: options.onFocus ?? (() => {}),
        onBlur: options.onBlur ?? (() => {}),
        onArrowPress: () => true,
        onArrowRelease: () => {},
        onUpdateFocus: options.onUpdateFocus ?? (() => {}),
        onUpdateHasFocusedChild: options.onUpdateHasFocusedChild ?? (() => {})
      });

      return node;
    };

    const createNestedTvApp = ({
      rootSaveLastFocusedChild = true,
      sidebarPreferredChild = 'sidebar-home',
      row2PreferredChild = 'card-2-2'
    }: {
      rootSaveLastFocusedChild?: boolean;
      sidebarPreferredChild?: string;
      row2PreferredChild?: string;
    } = {}) => {
      const callbacks = {
        root: {
          onBlur: jest.fn(),
          onUpdateHasFocusedChild: jest.fn()
        },
        sidebar: {
          onBlur: jest.fn(),
          onUpdateHasFocusedChild: jest.fn()
        },
        main: {
          onBlur: jest.fn(),
          onUpdateHasFocusedChild: jest.fn()
        },
        row1: {
          onBlur: jest.fn(),
          onUpdateHasFocusedChild: jest.fn()
        },
        row2: {
          onBlur: jest.fn(),
          onUpdateHasFocusedChild: jest.fn()
        },
        card21: {
          onFocus: jest.fn(),
          onBlur: jest.fn(),
          onUpdateFocus: jest.fn()
        }
      };

      addNode(ROOT_FOCUS_KEY, undefined, 0, 0, {
        forceFocus: true,
        isFocusBoundary: true,
        saveLastFocusedChild: rootSaveLastFocusedChild,
        trackChildren: true,
        onBlur: callbacks.root.onBlur,
        onUpdateHasFocusedChild: callbacks.root.onUpdateHasFocusedChild
      });

      addNode('sidebar', ROOT_FOCUS_KEY, 0, 0, {
        preferredChildFocusKey: sidebarPreferredChild,
        saveLastFocusedChild: true,
        trackChildren: true,
        onBlur: callbacks.sidebar.onBlur,
        onUpdateHasFocusedChild: callbacks.sidebar.onUpdateHasFocusedChild
      });
      addNode('sidebar-home', 'sidebar', 20, 100);
      addNode('sidebar-movies', 'sidebar', 20, 400);
      addNode('sidebar-settings', 'sidebar', 20, 700);

      addNode('main', ROOT_FOCUS_KEY, 500, 0, {
        saveLastFocusedChild: true,
        trackChildren: true,
        onBlur: callbacks.main.onBlur,
        onUpdateHasFocusedChild: callbacks.main.onUpdateHasFocusedChild
      });

      addNode('row-1', 'main', 500, 100, {
        saveLastFocusedChild: true,
        trackChildren: true,
        onBlur: callbacks.row1.onBlur,
        onUpdateHasFocusedChild: callbacks.row1.onUpdateHasFocusedChild
      });
      addNode('card-1-1', 'row-1', 500, 100);
      addNode('card-1-2', 'row-1', 1000, 100);

      addNode('row-2', 'main', 500, 500, {
        preferredChildFocusKey: row2PreferredChild,
        saveLastFocusedChild: true,
        trackChildren: true,
        onBlur: callbacks.row2.onBlur,
        onUpdateHasFocusedChild: callbacks.row2.onUpdateHasFocusedChild
      });
      const card21Node = addNode('card-2-1', 'row-2', 500, 500, {
        onFocus: callbacks.card21.onFocus,
        onBlur: callbacks.card21.onBlur,
        onUpdateFocus: callbacks.card21.onUpdateFocus
      });
      addNode('card-2-2', 'row-2', 1000, 500);

      return { callbacks, card21Node };
    };

    it('preserves default focus restoration behavior when reset is not called', async () => {
      createNestedTvApp();

      // Initial focus starts at default child
      SpatialNavigation.setFocus(ROOT_FOCUS_KEY);
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('sidebar-home');

      // Navigate deeply across multiple containers
      SpatialNavigation.setFocus('sidebar-settings');
      await settle();
      SpatialNavigation.setFocus('card-1-2');
      await settle();
      SpatialNavigation.setFocus('card-2-1');
      await settle();

      // Without reset, focusing root/containers restores last focused children
      SpatialNavigation.setFocus(ROOT_FOCUS_KEY);
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('card-2-1');

      SpatialNavigation.setFocus('sidebar');
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('sidebar-settings');

      SpatialNavigation.setFocus('row-1');
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('card-1-2');
    });

    it('resets current focus state, blurs focused component and tracked parents, and keeps components registered', async () => {
      const { callbacks, card21Node } = createNestedTvApp();

      SpatialNavigation.setFocus('card-2-1');
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('card-2-1');
      expect(card21Node.getAttribute('data-focused')).toBe('true');

      // Use named export directly
      reset();
      await settle();

      expect(SpatialNavigation.getCurrentFocusKey()).toBeNull();
      expect(callbacks.card21.onUpdateFocus).toHaveBeenLastCalledWith(false);
      expect(callbacks.card21.onBlur).toHaveBeenCalledTimes(1);
      expect(card21Node.getAttribute('data-focused')).toBeNull();

      expect(callbacks.row2.onUpdateHasFocusedChild).toHaveBeenLastCalledWith(
        false
      );
      expect(callbacks.row2.onBlur).toHaveBeenCalledTimes(1);
      expect(callbacks.main.onUpdateHasFocusedChild).toHaveBeenLastCalledWith(
        false
      );
      expect(callbacks.main.onBlur).toHaveBeenCalledTimes(1);
      expect(callbacks.root.onUpdateHasFocusedChild).toHaveBeenLastCalledWith(
        false
      );
      expect(callbacks.root.onBlur).toHaveBeenCalledTimes(1);

      // Service remains active and components remain registered
      expect(SpatialNavigation.doesFocusableExist('card-2-1')).toBe(true);
      expect(SpatialNavigation.doesFocusableExist('sidebar-home')).toBe(true);
    });

    it('clears saved focus history across all nested branches and restores default focus on next focus assignment', async () => {
      createNestedTvApp();

      // Visit multiple branches so every container stores a lastFocusedChildKey
      SpatialNavigation.setFocus('sidebar-settings');
      await settle();
      SpatialNavigation.setFocus('card-1-2');
      await settle();
      SpatialNavigation.setFocus('card-2-1');
      await settle();

      reset();
      expect(SpatialNavigation.getCurrentFocusKey()).toBeNull();

      // Re-entering root goes to default initial branch (sidebar -> sidebar-home)
      SpatialNavigation.setFocus(ROOT_FOCUS_KEY);
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('sidebar-home');

      // Entering main goes to first row and first card (not row-2 / card-1-2)
      SpatialNavigation.setFocus('main');
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('card-1-1');

      // Entering row-2 respects preferredChildFocusKey (card-2-2, not card-2-1)
      SpatialNavigation.setFocus('row-2');
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('card-2-2');

      // saveLastFocusedChild still remembers new navigation after reset
      SpatialNavigation.setFocus('sidebar-movies');
      await settle();
      SpatialNavigation.setFocus('main');
      await settle();
      SpatialNavigation.setFocus('sidebar');
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('sidebar-movies');
    });

    it('resolves default forceFocus target on directional navigation after reset', async () => {
      createNestedTvApp();

      SpatialNavigation.setFocus('card-2-1');
      await settle();

      reset();
      expect(SpatialNavigation.getCurrentFocusKey()).toBeNull();

      // Next directional input falls back to forceFocus root -> default initial child
      SpatialNavigation.navigateByDirection('down', {});
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('sidebar-home');
    });

    it('works correctly with focus boundaries and preserves boundary rules afterwards', async () => {
      addNode(ROOT_FOCUS_KEY, undefined, 0, 0, {
        forceFocus: true,
        isFocusBoundary: true,
        saveLastFocusedChild: true
      });
      addNode('main', ROOT_FOCUS_KEY, 0, 100, {
        saveLastFocusedChild: true
      });
      addNode('main-item-1', 'main', 100, 100);
      addNode('main-item-2', 'main', 600, 100);

      const modalOnUpdateHasFocusedChild = jest.fn();
      addNode('modal', ROOT_FOCUS_KEY, 1100, 100, {
        isFocusBoundary: true,
        focusBoundaryDirections: ['left', 'right', 'up', 'down'],
        saveLastFocusedChild: true,
        trackChildren: true,
        preferredChildFocusKey: 'modal-confirm',
        onUpdateHasFocusedChild: modalOnUpdateHasFocusedChild
      });
      addNode('modal-confirm', 'modal', 1100, 100);
      addNode('modal-cancel', 'modal', 1550, 100);

      // Navigate in main, then enter focus-bounded modal
      SpatialNavigation.setFocus('main-item-2');
      await settle();
      SpatialNavigation.setFocus('modal-cancel');
      await settle();

      // Confirm focus is trapped inside modal
      SpatialNavigation.navigateByDirection('left', {});
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('modal-confirm');
      SpatialNavigation.navigateByDirection('left', {});
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('modal-confirm');

      // Move back to modal-cancel and reset
      SpatialNavigation.navigateByDirection('right', {});
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('modal-cancel');

      reset();
      expect(SpatialNavigation.getCurrentFocusKey()).toBeNull();
      expect(modalOnUpdateHasFocusedChild).toHaveBeenLastCalledWith(false);

      // Default focus starts outside modal in main's default item
      SpatialNavigation.setFocus(ROOT_FOCUS_KEY);
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('main-item-1');

      // Re-entering modal starts at its preferred default child, not modal-cancel
      SpatialNavigation.setFocus('modal');
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('modal-confirm');

      // Focus boundary still traps navigation
      SpatialNavigation.navigateByDirection('left', {});
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('modal-confirm');
    });

    it('prevents focusOnPresetKey from restoring focus when components unmount and remount (TV power off/on)', async () => {
      const mountScreen = () => {
        const item2OnUpdateFocus = jest.fn();
        createRootNode();
        addNode('screen', ROOT_FOCUS_KEY, 0, 0, {
          saveLastFocusedChild: true,
          preferredChildFocusKey: 'item-1'
        });
        addNode('item-1', 'screen', 100, 100);
        addNode('item-2', 'screen', 600, 100, {
          onUpdateFocus: item2OnUpdateFocus
        });
        return { item2OnUpdateFocus };
      };

      const unmountScreen = () => {
        SpatialNavigation.removeFocusable({ focusKey: 'item-1' });
        SpatialNavigation.removeFocusable({ focusKey: 'item-2' });
        SpatialNavigation.removeFocusable({ focusKey: 'screen' });
        SpatialNavigation.removeFocusable({ focusKey: ROOT_FOCUS_KEY });
      };

      // 1. Initial launch and navigate to item-2
      mountScreen();
      SpatialNavigation.setFocus(ROOT_FOCUS_KEY);
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('item-1');

      SpatialNavigation.navigateByDirection('right', {});
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('item-2');

      // 2. Power off: unmount then reset (simulates teardown leaving stale focusKey)
      unmountScreen();
      reset();
      expect(SpatialNavigation.getCurrentFocusKey()).toBeNull();

      // 3. Power on: remounting item-2 must NOT auto-focus item-2
      const { item2OnUpdateFocus } = mountScreen();
      await settle();
      expect(item2OnUpdateFocus).not.toHaveBeenCalledWith(true);
      expect(SpatialNavigation.getCurrentFocusKey()).toBeNull();

      // 4. Default startup focus lands on item-1
      SpatialNavigation.setFocus(ROOT_FOCUS_KEY);
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('item-1');

      // 5. Also verify calling reset BEFORE unmount prevents auto-restore and preset refocus
      SpatialNavigation.navigateByDirection('right', {});
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('item-2');

      reset();
      unmountScreen();
      await settle();

      const { item2OnUpdateFocus: secondMountUpdateFocus } = mountScreen();
      await settle();
      expect(secondMountUpdateFocus).not.toHaveBeenCalledWith(true);
      expect(SpatialNavigation.getCurrentFocusKey()).toBeNull();

      SpatialNavigation.setFocus(ROOT_FOCUS_KEY);
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('item-1');
    });

    it('cancels pending autoRestoreFocus debounce timer on reset', async () => {
      jest.useFakeTimers();
      try {
        createRootNode();
        addNode('container', ROOT_FOCUS_KEY, 0, 0, {
          autoRestoreFocus: true,
          saveLastFocusedChild: true
        });
        addNode('item-1', 'container', 100, 100);
        addNode('item-2', 'container', 600, 100);

        SpatialNavigation.setFocus('item-2');
        await Promise.resolve();
        await Promise.resolve();
        expect(SpatialNavigation.getCurrentFocusKey()).toBe('item-2');

        // Unmounting focused leaf schedules setFocusDebounced('container') (300ms)
        SpatialNavigation.removeFocusable({ focusKey: 'item-2' });

        // Reset before the debounce fires
        reset();
        expect(SpatialNavigation.getCurrentFocusKey()).toBeNull();

        // Advance well past AUTO_RESTORE_FOCUS_DELAY (300ms)
        jest.advanceTimersByTime(500);
        await Promise.resolve();
        await Promise.resolve();

        expect(SpatialNavigation.getCurrentFocusKey()).toBeNull();
      } finally {
        jest.useRealTimers();
      }
    });

    it('clears a pre-set unmounted focus key so mounting it later does not steal focus', async () => {
      createRootNode();

      SpatialNavigation.setFocus('lazy-item');
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('lazy-item');

      reset();
      expect(SpatialNavigation.getCurrentFocusKey()).toBeNull();

      const onUpdateFocus = jest.fn();
      addNode('lazy-item', ROOT_FOCUS_KEY, 100, 100, { onUpdateFocus });
      await settle();

      expect(onUpdateFocus).not.toHaveBeenCalled();
      expect(SpatialNavigation.getCurrentFocusKey()).toBeNull();
    });

    it('handles repeated TV power off/on cycles reliably', async () => {
      createNestedTvApp();

      // Cycle 1: Initial launch -> navigate to sidebar-settings -> power off
      SpatialNavigation.setFocus(ROOT_FOCUS_KEY);
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('sidebar-home');

      SpatialNavigation.navigateByDirection('down', {});
      await settle();
      SpatialNavigation.navigateByDirection('down', {});
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('sidebar-settings');

      reset();
      expect(SpatialNavigation.getCurrentFocusKey()).toBeNull();

      // Cycle 2: Power on -> starts at default -> navigate deep into row-2 -> power off
      SpatialNavigation.setFocus(ROOT_FOCUS_KEY);
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('sidebar-home');

      SpatialNavigation.setFocus('card-1-2');
      await settle();
      SpatialNavigation.setFocus('card-2-1');
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('card-2-1');

      reset();
      expect(SpatialNavigation.getCurrentFocusKey()).toBeNull();

      // Cycle 3: Power on -> starts at default, and every branch is reset
      SpatialNavigation.setFocus(ROOT_FOCUS_KEY);
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('sidebar-home');

      SpatialNavigation.setFocus('main');
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('card-1-1');

      SpatialNavigation.setFocus('row-2');
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('card-2-2');
    });

    it('works alongside clearLastFocusedChild, pause/resume, and onUtterText', async () => {
      const onUtterText = jest.fn();
      destroy();
      init({ onUtterText });

      addNode(ROOT_FOCUS_KEY, undefined, 0, 0, {
        forceFocus: true,
        isFocusBoundary: true,
        saveLastFocusedChild: true
      });
      addNode('section', ROOT_FOCUS_KEY, 0, 0, {
        saveLastFocusedChild: true,
        accessibilityLabel: 'Featured'
      });
      addNode('item-1', 'section', 100, 100, {
        accessibilityLabel: 'Movie 1'
      });
      addNode('item-2', 'section', 600, 100, {
        accessibilityLabel: 'Movie 2'
      });

      SpatialNavigation.setFocus('item-1');
      await settle();
      expect(onUtterText).toHaveBeenLastCalledWith('Featured, Movie 1');

      SpatialNavigation.setFocus('item-2');
      await settle();
      expect(onUtterText).toHaveBeenLastCalledWith('Movie 2');

      // clearLastFocusedChild still works independently without changing current focus
      SpatialNavigation.clearLastFocusedChild('section');
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('item-2');

      // Power off: pause + reset
      SpatialNavigation.pause();
      reset();
      expect(SpatialNavigation.getCurrentFocusKey()).toBeNull();

      // While paused, directional input is ignored
      SpatialNavigation.navigateByDirection('down', {});
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBeNull();

      // Power on: resume + default focus; parent region label is uttered again
      SpatialNavigation.resume();
      SpatialNavigation.setFocus(ROOT_FOCUS_KEY);
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('item-1');
      expect(onUtterText).toHaveBeenLastCalledWith('Featured, Movie 1');
    });

    it('discards in-flight async setFocus and navigateByDirection calls started before reset', async () => {
      let resolveMeasure: (() => void) | null = null;
      const delayedMeasureLayout = jest.fn(
        (component: { focusKey: string; node: HTMLElement }) =>
          new Promise<{
            x: number;
            y: number;
            width: number;
            height: number;
            left: number;
            top: number;
            right: number;
            bottom: number;
            node: HTMLElement;
          }>((resolve) => {
            const layout = {
              ...measureLayout(component.node),
              node: component.node
            };
            if (resolveMeasure) {
              const prev = resolveMeasure;
              resolveMeasure = () => {
                prev();
                resolve(layout);
              };
            } else {
              resolveMeasure = () => resolve(layout);
            }
          })
      );

      destroy();
      init({ layoutAdapter: { measureLayout: delayedMeasureLayout } });

      addNode(ROOT_FOCUS_KEY, undefined, 0, 0, {
        forceFocus: true,
        saveLastFocusedChild: true
      });
      addNode('item-1', ROOT_FOCUS_KEY, 100, 100);
      addNode('item-2', ROOT_FOCUS_KEY, 600, 100);

      // Flush initial addFocusable measurements
      resolveMeasure?.();
      resolveMeasure = null;
      await settle();

      // Start an async setFocus that suspends while measuring children
      SpatialNavigation.setFocus(ROOT_FOCUS_KEY);
      // Reset before measurement resolves
      reset();

      // Resolve the stale measurement
      resolveMeasure?.();
      resolveMeasure = null;
      await settle();

      expect(SpatialNavigation.getCurrentFocusKey()).toBeNull();

      // A subsequent setFocus after reset resolves normally
      SpatialNavigation.setFocus('item-1');
      resolveMeasure?.();
      resolveMeasure = null;
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('item-1');

      // Start an async navigateByDirection and reset while it is awaiting layout
      SpatialNavigation.navigateByDirection('right', {});
      reset();

      resolveMeasure?.();
      resolveMeasure = null;
      await settle();

      expect(SpatialNavigation.getCurrentFocusKey()).toBeNull();
    });

    it('keeps keyboard event listeners active after reset and discards in-flight keydown navigation', async () => {
      let resolveMeasure: (() => void) | null = null;
      const delayedMeasureLayout = jest.fn(
        (component: { focusKey: string; node: HTMLElement }) =>
          new Promise<{
            x: number;
            y: number;
            width: number;
            height: number;
            left: number;
            top: number;
            right: number;
            bottom: number;
            node: HTMLElement;
          }>((resolve) => {
            const layout = {
              ...measureLayout(component.node),
              node: component.node
            };
            if (resolveMeasure) {
              const prev = resolveMeasure;
              resolveMeasure = () => {
                prev();
                resolve(layout);
              };
            } else {
              resolveMeasure = () => resolve(layout);
            }
          })
      );

      destroy();
      init({ layoutAdapter: { measureLayout: delayedMeasureLayout } });

      addNode(ROOT_FOCUS_KEY, undefined, 0, 0, {
        forceFocus: true,
        saveLastFocusedChild: true
      });
      addNode('item-1', ROOT_FOCUS_KEY, 100, 100);
      addNode('item-2', ROOT_FOCUS_KEY, 600, 100);

      // Flush initial addFocusable measurements
      resolveMeasure?.();
      resolveMeasure = null;
      await settle();

      SpatialNavigation.setFocus('item-1');
      resolveMeasure?.();
      resolveMeasure = null;
      await settle();
      expect(SpatialNavigation.getCurrentFocusKey()).toBe('item-1');

      // Dispatch a right arrow keydown, then queue another right arrow keydown, then reset before layout resolves
      window.dispatchEvent(new KeyboardEvent('keydown', { keyCode: 39 }));
      window.dispatchEvent(new KeyboardEvent('keydown', { keyCode: 39 }));
      reset();

      resolveMeasure?.();
      resolveMeasure = null;
      await settle();

      // Both the in-flight keydown and the queued follow-up keydown were discarded
      expect(SpatialNavigation.getCurrentFocusKey()).toBeNull();

      // Pressing a key AFTER reset still works and resolves default forceFocus target
      window.dispatchEvent(new KeyboardEvent('keydown', { keyCode: 40 }));
      await settle();
      resolveMeasure?.();
      resolveMeasure = null;
      await settle();

      expect(SpatialNavigation.getCurrentFocusKey()).toBe('item-1');
    });

    it('is safe to call repeatedly, before init, or after destroy', async () => {
      const { callbacks } = createNestedTvApp();

      SpatialNavigation.setFocus('card-2-1');
      await settle();

      reset();
      reset();
      await settle();

      expect(SpatialNavigation.getCurrentFocusKey()).toBeNull();
      // Repeated reset does not trigger duplicate onBlur calls
      expect(callbacks.card21.onBlur).toHaveBeenCalledTimes(1);

      destroy();
      expect(() => reset()).not.toThrow();
      expect(SpatialNavigation.getCurrentFocusKey()).toBeNull();
    });
  });
});
