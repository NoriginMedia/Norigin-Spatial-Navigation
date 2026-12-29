---
sidebar_position: 7
---

# Programmatic Focus Control

In addition to automatic directional navigation, you can move focus manually from anywhere in your application.

## Methods Available

| Method                           | Source                   | Description                                                    |
| -------------------------------- | ------------------------ | -------------------------------------------------------------- |
| `setFocus(focusKey)`             | Named export / singleton | Move focus by key. Returns **`Promise<void>`** (async layout). |
| `focusSelf()`                    | `useFocusable` result    | Focus this component.                                          |
| `navigateByDirection(direction)` | Named export / singleton | Simulate an arrow key. Returns **`Promise<void>`**.            |
| `getCurrentFocusKey()`           | Named export / singleton | Get the currently focused component's key                      |
| `doesFocusableExist(focusKey)`   | Named export / singleton | Check if a component is mounted before focusing it             |
| `reset()`                        | Named export / singleton | Clear active focus state and all saved focus history globally  |

Core **`setFocus`** and **`navigateByDirection`** are asynchronous because the engine may await layout from your `layoutAdapter`. Use **`await`** when something must run after focus or navigation completes. In `useEffect` or other fire-and-forget call sites, **`void setFocus(...)`** is a common way to satisfy linters that flag floating promises.

**Try it live:** navigate the grid with the arrow keys, or use the buttons to call `setFocus` and `navigateByDirection` programmatically — the current focus key (`getCurrentFocusKey`) updates live.

<Sandpack>

```tsx
import React, { useEffect, useState } from 'react';
import {
  init,
  setFocus,
  navigateByDirection,
  getCurrentFocusKey
} from '@noriginmedia/norigin-spatial-navigation-core';
import {
  useFocusable,
  FocusContext
} from '@noriginmedia/norigin-spatial-navigation-react';

init({ debug: false, visualDebug: false });

function Tile({ focusKey, label }: { focusKey: string; label: string }) {
  const { ref, focused } = useFocusable({ focusKey });
  return (
    <div
      ref={ref}
      style={{
        width: 84,
        height: 60,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 6,
        color: 'white',
        backgroundColor: focused ? '#7150DA' : '#333',
        outline: focused ? '2px solid #42fdac' : 'none'
      }}
    >
      {label}
    </div>
  );
}

function Grid() {
  const { ref, focusKey } = useFocusable({ focusKey: 'GRID' });
  return (
    <FocusContext.Provider value={focusKey}>
      <div
        ref={ref}
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 84px)',
          gap: 12
        }}
      >
        {['A', 'B', 'C', 'D', 'E', 'F'].map((k) => (
          <Tile key={k} focusKey={`tile-${k}`} label={k} />
        ))}
      </div>
    </FocusContext.Provider>
  );
}

export default function App() {
  const [current, setCurrent] = useState('(none)');

  // Set initial focus, then poll the current focus key so arrow navigation shows too.
  useEffect(() => {
    setFocus('tile-A');
  }, []);
  useEffect(() => {
    const id = setInterval(
      () => setCurrent(getCurrentFocusKey() || '(none)'),
      150
    );
    return () => clearInterval(id);
  }, []);

  const btn = { padding: '6px 12px', cursor: 'pointer' } as const;

  return (
    <div
      style={{
        padding: 24,
        backgroundColor: '#221c35',
        minHeight: '100vh',
        color: 'white'
      }}
    >
      <Grid />
      <p style={{ color: '#8a7fb0' }}>
        Current focus: <b style={{ color: '#c9a6ff' }}>{current}</b>
      </p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button style={btn} onClick={() => setFocus('tile-F')}>
          setFocus('tile-F')
        </button>
        <button style={btn} onClick={() => navigateByDirection('left')}>
          ← navigateByDirection
        </button>
        <button style={btn} onClick={() => navigateByDirection('right')}>
          navigateByDirection →
        </button>
        <button style={btn} onClick={() => navigateByDirection('down')}>
          navigateByDirection ↓
        </button>
      </div>
    </div>
  );
}
```

</Sandpack>

---

## `setFocus(focusKey, focusDetails?)`

The most direct way to move focus. You must know the target's focus key.

```typescript
setFocus(focusKey: string, focusDetails?: FocusDetails): Promise<void>
```

```typescript
import {
  setFocus,
  ROOT_FOCUS_KEY
} from '@noriginmedia/norigin-spatial-navigation-core';

await setFocus('PLAY_BUTTON');
await setFocus(ROOT_FOCUS_KEY);
```

### Setting Initial Focus on Mount

```typescript
import { useEffect } from 'react';
import { setFocus } from '@noriginmedia/norigin-spatial-navigation-core';

function App() {
  useEffect(() => {
    setFocus('MAIN_MENU');
  }, []);

  return <MainMenu />;
}
```

### Providing a Stable `focusKey`

For `setFocus` to work, the target component must declare a matching `focusKey`:

```typescript
function PlayButton() {
  const { ref, focused } = useFocusable({ focusKey: 'PLAY_BUTTON' });

  return (
    <button
      ref={ref}
      style={{ outline: focused ? '2px solid #42fdac' : 'none' }}
    >
      Play
    </button>
  );
}

// Elsewhere:
setFocus('PLAY_BUTTON');
```

### Deep Linking

When your app loads with a URL that points to a specific item, focus that item once it mounts:

```typescript
import { useEffect } from 'react';
import {
  doesFocusableExist,
  setFocus
} from '@noriginmedia/norigin-spatial-navigation-core';

function App({ initialItemId }: { initialItemId?: string }) {
  useEffect(() => {
    if (initialItemId) {
      const focusKey = `item-${initialItemId}`;
      if (doesFocusableExist(focusKey)) {
        setFocus(focusKey);
        return;
      }
    }
    // Fallback to default focus
    setFocus('MAIN_MENU');
  }, [initialItemId]);

  return <Layout />;
}
```

---

## `focusSelf(focusDetails?)`

Returned by `useFocusable`, `focusSelf` focuses the component without requiring you to know or capture the focus key externally. It is equivalent to calling `setFocus(focusKey)` where `focusKey` is the component's own key.

```typescript
import { useEffect } from 'react';
import {
  useFocusable,
  FocusContext
} from '@noriginmedia/norigin-spatial-navigation-react';

function Menu() {
  const { ref, focusKey, focusSelf } = useFocusable({ focusKey: 'MENU' });

  // Focus this menu when it mounts
  useEffect(() => {
    focusSelf();
  }, [focusSelf]);

  return (
    <FocusContext.Provider value={focusKey}>
      <div ref={ref}>{/* menu items */}</div>
    </FocusContext.Provider>
  );
}
```

`focusSelf` is stable (referentially equal across renders) because it is memoized with `useCallback` inside the hook.

---

## `navigateByDirection(direction, focusDetails?)`

Simulate a directional arrow key press from the current focus position. Useful for gamepad buttons, virtual remote controls, or custom navigation triggers.

```typescript
navigateByDirection(
  direction: 'up' | 'down' | 'left' | 'right',
  focusDetails?: FocusDetails
): Promise<void>
```

```typescript
import { navigateByDirection } from '@noriginmedia/norigin-spatial-navigation-core';

await navigateByDirection('right');

// Can also be used in response to gamepad input
window.addEventListener('gamepadconnected', () => {
  setInterval(() => {
    const gamepad = navigator.getGamepads()[0];
    if (gamepad?.buttons[14]?.pressed) navigateByDirection('left');
    if (gamepad?.buttons[15]?.pressed) navigateByDirection('right');
    if (gamepad?.buttons[12]?.pressed) navigateByDirection('up');
    if (gamepad?.buttons[13]?.pressed) navigateByDirection('down');
  }, 50);
});
```

---

## `getCurrentFocusKey()`

Returns the focus key of the currently focused component. Use this to save focus state before performing an action that might disrupt focus.

```typescript
import {
  getCurrentFocusKey,
  setFocus
} from '@noriginmedia/norigin-spatial-navigation-core';

function openFullscreen() {
  const savedKey = getCurrentFocusKey();

  enterFullscreenMode();

  // When fullscreen exits, restore focus
  document.addEventListener(
    'fullscreenchange',
    () => {
      if (!document.fullscreenElement) {
        setFocus(savedKey);
      }
    },
    { once: true }
  );
}
```

---

## `doesFocusableExist(focusKey)`

Returns `true` if the component with the given focus key is currently mounted and registered. This is a safety check to avoid calling `setFocus` on an unmounted component.

```typescript
import {
  doesFocusableExist,
  setFocus
} from '@noriginmedia/norigin-spatial-navigation-core';

function restoreFocus(savedKey: string) {
  if (doesFocusableExist(savedKey)) {
    setFocus(savedKey);
  } else {
    setFocus('FALLBACK_COMPONENT');
  }
}
```

---

## `reset()`

Clears the current focus state (`getCurrentFocusKey()` becomes `null`) and discards all saved `lastFocusedChildKey` entries across the entire focus tree while keeping the service initialized and all components registered.

Use `reset()` when the application needs to return to its default initial focus behavior instead of restoring previously focused components — for example, when a TV powers off or enters standby, when switching user profiles, or when resetting navigation state for a fresh session.

```typescript
import {
  reset,
  setFocus,
  ROOT_FOCUS_KEY
} from '@noriginmedia/norigin-spatial-navigation-core';

// On TV power off / app suspend:
function onAppSuspend() {
  reset();
}

// On TV power on / app resume:
function onAppResume() {
  // Starts at the configured default initial focus instead of the last focused item
  setFocus(ROOT_FOCUS_KEY);
}
```

If you only need a single container to forget its remembered child without clearing active focus, use `clearLastFocusedChild(focusKey)` instead.

---

## Focus on Conditional Render

When a component is conditionally rendered, wait until it mounts before focusing it:

```typescript
import { useState, useEffect } from 'react';
import {
  setFocus,
  doesFocusableExist
} from '@noriginmedia/norigin-spatial-navigation-core';

function Parent() {
  const [showDetails, setShowDetails] = useState(false);

  const handleOpenDetails = () => {
    setShowDetails(true);
  };

  useEffect(() => {
    if (showDetails) {
      // Component just mounted, safe to focus now
      setFocus('DETAILS_PANEL');
    }
  }, [showDetails]);

  return (
    <>
      <Button onPress={handleOpenDetails} label="Open Details" />
      {showDetails && <DetailsPanel />}
    </>
  );
}
```

---

## Saving and Restoring Focus Across Navigation

A common TV app pattern is to save focus before navigating to a new screen and restore it when returning:

```typescript
import {
  getCurrentFocusKey,
  setFocus
} from '@noriginmedia/norigin-spatial-navigation-core';

const focusHistory: string[] = [];

function navigateTo(screen: string) {
  focusHistory.push(getCurrentFocusKey());
  showScreen(screen);
  setFocus(`${screen}-first-item`);
}

function goBack() {
  const previousKey = focusHistory.pop();
  showPreviousScreen();
  if (previousKey) {
    setFocus(previousKey);
  }
}
```
