---
sidebar_position: 1
---

# SpatialNavigation

The `SpatialNavigation` singleton is the core engine of the library. In most React applications you interact with it through `useFocusable` and named function exports. This reference documents all public methods.

## Importing

### Named exports

```typescript
import {
  init,
  destroy,
  reset,
  setFocus,
  navigateByDirection,
  pause,
  resume,
  getCurrentFocusKey,
  doesFocusableExist,
  clearLastFocusedChild,
  updateAllLayouts,
  setKeyMap,
  setThrottle,
  updateRtl,
  ROOT_FOCUS_KEY,
  BaseWebAdapter,
  GetBoundingClientRectAdapter
} from '@noriginmedia/norigin-spatial-navigation-core';

import type { SpatialNavigationServiceOptions } from '@noriginmedia/norigin-spatial-navigation-core';
```

`init` accepts `Partial<SpatialNavigationServiceOptions>`. The package also exports **`BaseWebAdapter`** (offset-based measurement) and **`GetBoundingClientRectAdapter`** (viewport-relative measurement); pass a class constructor to `init({ layoutAdapter: … })` or merge a partial object onto the adapter the service builds—see [Layout adapter](#layout-adapter).

---

## `init(config?)`

Initializes the spatial navigation service. Must be called once before any components mount, typically at the top of your application module.

```typescript
init(config?: Partial<SpatialNavigationServiceOptions>): void
```

### Config options

| Option                              | Type                               | Default                | Description                                                                                                                                                                                                                 |
| ----------------------------------- | ---------------------------------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `debug`                             | `boolean`                          | `false`                | Log navigation decisions to the browser console.                                                                                                                                                                            |
| `visualDebug`                       | `boolean`                          | `false`                | Draw a canvas overlay showing component bounding boxes and navigation paths.                                                                                                                                                |
| `nativeMode`                        | `boolean`                          | `false`                | **Deprecated.** Disable DOM key event listeners (for React Native). You must drive navigation manually.                                                                                                                     |
| `throttle`                          | `number`                           | `0`                    | Milliseconds to wait between processing repeated key presses. `0` means no throttle.                                                                                                                                        |
| `throttleKeypresses`                | `boolean`                          | `false`                | When `true` and `throttle > 0`, throttle key repeat events while a key is held down.                                                                                                                                        |
| `layoutAdapter`                     | `Partial<LayoutAdapterOptions>`    | `defaultLayoutAdapter` | Overrides for layout measurement and DOM focus. Merged with the default adapter. See [Layout adapter](#layout-adapter) below.                                                                                               |
| `useGetBoundingClientRect`          | `boolean`                          | `false`                | **Deprecated.** Use `layoutAdapter: getBoundingClientRectAdapter` instead. If `true`, the service logs a deprecation warning.                                                                                               |
| `shouldFocusDOMNode`                | `boolean`                          | `false`                | Call `HTMLElement.focus()` on the focused component's DOM node, enabling native browser focus behavior and accessibility.                                                                                                   |
| `domNodeFocusOptions`               | `FocusOptions`                     | `undefined`            | Options passed to `HTMLElement.focus()` when `shouldFocusDOMNode` is `true`.                                                                                                                                                |
| `shouldUseNativeEvents`             | `boolean`                          | `false`                | Do not call `preventDefault()` on key events, allowing the browser to handle them natively as well.                                                                                                                         |
| `rtl`                               | `boolean`                          | `false`                | Enable right-to-left layout mode. Left and right navigation directions are swapped.                                                                                                                                         |
| `distanceCalculationMethod`         | `'center' \| 'edges' \| 'corners'` | `'corners'`            | Algorithm used to calculate distance between components. See [Distance Calculation](../guides/distance-calculation.md).                                                                                                     |
| `customDistanceCalculationFunction` | `function`                         | `undefined`            | Override the secondary-axis distance calculation. See [Distance Calculation](../guides/distance-calculation.md).                                                                                                            |
| `onUtterText`                       | `(text: string) => void`           | `undefined`            | Global callback invoked with a concatenated accessibility label string whenever focus changes. Wire this to your platform's Text-To-Speech engine. See the [Accessibility Labels](../guides/accessibility-labels.md) guide. |
| `focusOnPresetKey`                  | `boolean`                          | `true`                 | When a component is added whose focus key was already set as the current focus key (via `setFocus` before it mounted), automatically focus it. Set to `false` to disable this implicit refocus on add.                      |

### Example

```typescript
import { init } from '@noriginmedia/norigin-spatial-navigation-core';

init({
  debug: false,
  visualDebug: false,
  distanceCalculationMethod: 'center',
  throttle: 150,
  throttleKeypresses: true,
  onUtterText: (text) => {
    // Hand the string off to the platform's Text-To-Speech engine
    platformTTS.speak(text);
  }
});
```

---

## Node type and NodeTypeOverrides {#node-type-and-node-type-overrides}

The core types **`FocusableComponent`** and **`FocusableComponentLayout`** expose a **`node`** field for the underlying platform instance the adapter measures and focuses.

- **`NodeType`** defaults to **`HTMLElement`** when you do not customize it.
- Declare an empty **`NodeTypeOverrides`** interface in core; packages (such as the React Native adapter) use **TypeScript module augmentation** to set `node` to their host type so `layout.node` and component **`node`** stay correctly typed.

For React Native TV, see [React Native TV](../guides/react-native-tv.md).

---

## Layout adapter

The engine uses an internal **layout adapter** to measure focusables, move DOM focus when enabled, and attach platform-specific key listeners. You configure it with `init({ layoutAdapter: … })`. There is **no separate “native mode” option**: passing a non-web adapter (for example the React Native TV adapter) is how you avoid registering `window` key listeners and use platform-appropriate measurement and input instead.

### What `layoutAdapter` can be

`init` supports three forms:

1. **A class (constructor)** — `new YourAdapter(spatialNavigationService)` is used when you pass a function whose `typeof` is `"function"` and the service treats it as a constructor. A custom class must implement the full adapter contract (see below).
2. **A full adapter instance** — Same contract, but passed as an object that already implements every method.
3. **A plain object (partial)** — Merged onto the adapter the service constructs by default: the **offset-based** web adapter, or—when `useGetBoundingClientRect: true` is set—the internal viewport-relative adapter. Use this to override only `measureLayout`, `focusNode`, etc.

If you do **not** pass `layoutAdapter`, the service builds a default web adapter: **offset** measurement (`offsetLeft` / `offsetTop` style layout).

### Bundled adapters (exported classes)

These ship from **`@noriginmedia/norigin-spatial-navigation-core`**:

| Export                         | Role                                                                                                                                   |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| `BaseWebAdapter`               | Web adapter using offset-based `measureLayout` (fast; ignores CSS transforms on ancestors). Equivalent to what `init` uses by default. |
| `GetBoundingClientRectAdapter` | Extends `BaseWebAdapter` with `measureLayout` based on `getBoundingClientRect()`. Use when transforms or scaling affect layout.        |

### React Native TV (`@noriginmedia/norigin-spatial-navigation-react-native`)

| Export                     | Role                                                                                                                                                                                                                                                                                                                                                                                                                         |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ReactNativeLayoutAdapter` | TV/native layout adapter: measures React Native host refs, wires TV remote / pan events, and coordinates TV focus. **Import from the React Native package**, not from core. On **`Platform.OS === 'web'`**, the same export resolves to **`BaseWebAdapter`** so shared or web bundles avoid loading TV-only native code; on iOS/Android/tvOS it is the real TV adapter. See [React Native TV](../guides/react-native-tv.md). |

Pass the **class** to `init` when you want the full adapter implementation (the service instantiates it with `new Adapter(this)`):

```typescript
import {
  init,
  GetBoundingClientRectAdapter
} from '@noriginmedia/norigin-spatial-navigation-core';

init({
  layoutAdapter: GetBoundingClientRectAdapter
});
```

React Native TV:

```typescript
import { init } from '@noriginmedia/norigin-spatial-navigation-core';
import { ReactNativeLayoutAdapter } from '@noriginmedia/norigin-spatial-navigation-react-native';

init({
  layoutAdapter: ReactNativeLayoutAdapter
});
```

### Adapter responsibilities (conceptual contract)

A full adapter provides:

- **`measureLayout(component)`** — Returns a **`Promise`** of layout (`left`, `top`, `right`, `bottom`, `width`, `height`, `x`, `y`, `node`). The default path uses fast offset-based layout; viewport-relative measurement uses `getBoundingClientRect()`.
- **`focusNode(component)`** — Applies native focus when `shouldFocusDOMNode` is enabled (e.g. `HTMLElement.focus()` and focus styling).
- **`blurNode(component)`** — Clears native focus styling when focus leaves (e.g. removing a `data-focused` attribute when DOM focus mode is on).
- **`addEventListeners({ keyDown, keyUp })`** — Wires directional keys to the service (on web, the default adapter listens on `window`).
- **`removeEventListeners()`** — Tears down those listeners.

Partial objects only need to supply the methods you want to override; the rest come from the merged default adapter.

### Migration from `useGetBoundingClientRect: true`

Recommended: pass the bundled viewport-relative adapter class:

```typescript
import {
  init,
  GetBoundingClientRectAdapter
} from '@noriginmedia/norigin-spatial-navigation-core';

init({
  layoutAdapter: GetBoundingClientRectAdapter
});
```

**Custom async measurement** — Implement `measureLayout` as an async function (or return `Promise.resolve(...)` for synchronous work). The library awaits layout before navigating or focusing.

### Async work ordering

Navigation, focus, and related updates are processed through an internal **scheduler** so overlapping async work is handled in a defined order. Prefer **`await setFocus`** / **`await navigateByDirection`** when subsequent logic must run after the engine has finished its pending work for that call.

---

## `destroy()`

Disables the service, removes all event listeners, and clears all registered components. Call this when tearing down the application.

```typescript
destroy(): void
```

```typescript
import { destroy } from '@noriginmedia/norigin-spatial-navigation-core';

// In a test afterEach or app cleanup:
destroy();
```

---

## `reset()`

Resets the current focus state and clears all saved `lastFocusedChildKey` entries across the entire focus tree, so the next focus assignment uses the default initial focus behavior (`preferredChildFocusKey`, first child closest to origin, or `forceFocus`) instead of restoring previously focused components.

Specifically, `reset()`:

- Blurs the currently focused component (calling `onUpdateFocus(false)`, `layoutAdapter.blurNode`, and `onBlur`) and clears `getCurrentFocusKey()` to `null`.
- Clears `hasFocusedChild` state on all tracked ancestor containers (calling `onUpdateHasFocusedChild(false)` and intermediate `onBlur` callbacks).
- Clears the saved `lastFocusedChildKey` on every registered container across nested subtrees and focus boundaries.
- Cancels any pending debounced `autoRestoreFocus` timers, resets pressed-key tracking, and discards in-flight asynchronous focus or navigation updates started prior to the reset.
- Prevents implicit refocusing on remount via `focusOnPresetKey` because the current focus key is cleared.

Unlike `destroy()`, `reset()` keeps the service initialized with all event listeners, configuration (`keyMap`, `throttle`, `rtl`, `onUtterText`, etc.), and registered focusable components intact. Unlike `clearLastFocusedChild(focusKey)`, which only clears saved history for a single container without changing active focus, `reset()` clears both the active focus state and saved focus history globally. Containers with `saveLastFocusedChild: true` continue remembering newly focused children normally after a reset.

```typescript
reset(): void
```

### Example: Resetting focus on TV power off / standby

```typescript
import {
  reset,
  setFocus,
  ROOT_FOCUS_KEY
} from '@noriginmedia/norigin-spatial-navigation-core';
// Or from the combined package:
// import { reset, setFocus, ROOT_FOCUS_KEY } from '@noriginmedia/norigin-spatial-navigation';

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    // TV powered off / app suspended: clear active focus and saved focus history
    reset();
  } else {
    // TV powered back on: start with default initial focus
    setFocus(ROOT_FOCUS_KEY);
  }
});
```

### Example: Explicit reset on user sign-out or session change

```typescript
import { reset, setFocus } from '@noriginmedia/norigin-spatial-navigation-core';

function onUserSwitch() {
  reset();
  setFocus('HOME_SCREEN');
}
```

---

## `setFocus(focusKey, focusDetails?)`

Programmatically move focus to the component with the given focus key. This method is **asynchronous** because it may re-measure layout via the configured `layoutAdapter`.

```typescript
setFocus(focusKey: string, focusDetails?: FocusDetails): Promise<void>
```

| Parameter      | Description                                                                                                              |
| -------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `focusKey`     | The focus key of the target component. Use `ROOT_FOCUS_KEY` to focus the root, which routes to the first eligible child. |
| `focusDetails` | Optional object passed through to the target component's `onFocus` handler.                                              |

Use **`await`** when you need to run code after focus has settled. In `useEffect` or fire-and-forget call sites, `void setFocus('KEY')` is a common pattern to satisfy linters that flag floating promises.

```typescript
import {
  setFocus,
  ROOT_FOCUS_KEY
} from '@noriginmedia/norigin-spatial-navigation-core';

await setFocus('PLAY_BUTTON');
await setFocus(ROOT_FOCUS_KEY);
await setFocus('MENU_ITEM_3', { event: someEvent });
```

---

## `navigateByDirection(direction, focusDetails?)`

Simulate a directional key press, moving focus in the specified direction from the currently focused component. **Asynchronous** (layout may be updated first).

```typescript
navigateByDirection(
  direction: 'up' | 'down' | 'left' | 'right',
  focusDetails?: FocusDetails
): Promise<void>
```

```typescript
import { navigateByDirection } from '@noriginmedia/norigin-spatial-navigation-core';

await navigateByDirection('right');
await navigateByDirection('down', { source: 'programmatic' });
```

---

## `pause()`

Suspend all key event handling. Navigation stops until `resume()` is called. Focus state is preserved.

```typescript
pause(): void
```

```typescript
import { pause } from '@noriginmedia/norigin-spatial-navigation-core';

// While a video is playing full-screen:
pause();
```

---

## `resume()`

Resume key event handling after a `pause()`.

```typescript
resume(): void
```

```typescript
import { resume } from '@noriginmedia/norigin-spatial-navigation-core';

resume();
```

---

## `getCurrentFocusKey()`

Return the focus key of the currently focused component.

```typescript
getCurrentFocusKey(): string
```

```typescript
import { getCurrentFocusKey } from '@noriginmedia/norigin-spatial-navigation-core';

const currentKey = getCurrentFocusKey();
console.log('Currently focused:', currentKey);
```

---

## `doesFocusableExist(focusKey)`

Return `true` if a component with the given focus key is currently registered. Use this before calling `setFocus` to avoid errors when a component may or may not be mounted.

```typescript
doesFocusableExist(focusKey: string): boolean
```

```typescript
import {
  doesFocusableExist,
  setFocus
} from '@noriginmedia/norigin-spatial-navigation-core';

if (doesFocusableExist('SIDEBAR_ITEM_2')) {
  await setFocus('SIDEBAR_ITEM_2');
}
```

---

## `clearLastFocusedChild(focusKey)`

Make a container forget its last focused child. The next time focus enters the container, it goes to `preferredChildFocusKey` (or the first child) instead of the child that was focused last. Focus is not moved, and the container keeps remembering children as usual afterwards.

Unlike `saveLastFocusedChild: false`, which disables the memory for good, this clears it once. Does nothing if no component is registered under `focusKey`.

```typescript
clearLastFocusedChild(focusKey: string): void
```

```typescript
import {
  clearLastFocusedChild,
  setFocus
} from '@noriginmedia/norigin-spatial-navigation-core';

function onBackPressed() {
  setFocus('HEADER_BACK_BUTTON');
  // Pressing down from the header now enters CONTENT_LIST at its
  // preferredChildFocusKey (or first child), not where focus was before.
  clearLastFocusedChild('CONTENT_LIST');
}
```

---

## `updateAllLayouts()`

Force the library to re-measure the screen positions of all registered components. Call this after layout changes that are invisible to React (e.g., after a CSS animation completes or after a window resize that changes element positions). **Asynchronous.**

```typescript
updateAllLayouts(): Promise<void>
```

```typescript
import { updateAllLayouts } from '@noriginmedia/norigin-spatial-navigation-core';

// After a scale animation finishes:
setTimeout(() => {
  updateAllLayouts();
}, 300);
```

---

## `setKeyMap(keyMap)`

Override the default keyboard mapping. Accepts key codes (numbers) or key event names (strings).

```typescript
setKeyMap(keyMap: {
  left?: number | string | (number | string)[];
  right?: number | string | (number | string)[];
  up?: number | string | (number | string)[];
  down?: number | string | (number | string)[];
  enter?: number | string | (number | string)[];
}): void
```

See [Key Mapping](../guides/key-mapping.md) for full documentation and examples.

---

## `setThrottle(options?)`

Update throttle settings at runtime without reinitializing.

```typescript
setThrottle(options?: {
  throttle?: number;
  throttleKeypresses?: boolean;
}): void
```

```typescript
import { setThrottle } from '@noriginmedia/norigin-spatial-navigation-core';

// Slow down navigation for a video scrubber
setThrottle({ throttle: 200, throttleKeypresses: true });

// Remove throttling
setThrottle({ throttle: 0 });
```

---

## `updateRtl(rtl)`

Toggle right-to-left mode at runtime. Useful when the user switches the application language.

```typescript
updateRtl(rtl: boolean): void
```

```typescript
import { updateRtl } from '@noriginmedia/norigin-spatial-navigation-core';

updateRtl(true); // enable RTL
updateRtl(false); // revert to LTR
```

See [RTL Support](../guides/rtl-support.md) for more.

---

## `ROOT_FOCUS_KEY`

A constant string (`'SN:ROOT'`) representing the root of the focus tree. Pass it to `setFocus` to boot navigation.

```typescript
import {
  ROOT_FOCUS_KEY,
  setFocus
} from '@noriginmedia/norigin-spatial-navigation-core';

await setFocus(ROOT_FOCUS_KEY);
```
