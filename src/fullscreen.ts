interface WebKitFullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => void | Promise<void>;
}

interface WebKitFullscreenDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => void | Promise<void>;
}

/** Requests fullscreen for the game element when the document has no fullscreen owner. */
export async function enterFullscreen(element: HTMLElement): Promise<void> {
  const page = element.ownerDocument as WebKitFullscreenDocument;
  if (page.fullscreenElement || page.webkitFullscreenElement) return;

  try {
    if (typeof element.requestFullscreen === 'function') {
      await element.requestFullscreen({ navigationUI: 'hide' });
    } else {
      await (element as WebKitFullscreenElement).webkitRequestFullscreen?.();
    }
  } catch {
    // The game can still run in the browser viewport if fullscreen is denied.
  }
}

/** Leaves fullscreen only when the game element owns the current session. */
export async function exitFullscreen(element: HTMLElement): Promise<void> {
  const page = element.ownerDocument as WebKitFullscreenDocument;

  try {
    if (page.fullscreenElement === element) {
      await page.exitFullscreen();
    } else if (page.webkitFullscreenElement === element) {
      await page.webkitExitFullscreen?.();
    }
  } catch {
    // The browser may have already left fullscreen.
  }
}

/**
 * Manages fullscreen across the mobile page's lifetime, including menus and results.
 * The returned cleanup is shared by the Exit button and page navigation.
 */
export function setupMobileFullscreen(element: HTMLElement): () => Promise<void> {
  const page = element.ownerDocument as WebKitFullscreenDocument;
  const view = page.defaultView;
  const webKitElement = element as WebKitFullscreenElement;
  if (!view || (!element.requestFullscreen && !webKitElement.webkitRequestFullscreen)) {
    return () => Promise.resolve();
  }

  const gestureEvents = ['pointerup', 'touchend', 'keydown'] as const;
  let entering: Promise<void> | undefined;
  let leaving: Promise<void> | undefined;

  const disarm = () => {
    for (const event of gestureEvents) view.removeEventListener(event, onGesture, true);
  };

  const enter = () => {
    disarm();
    entering = enterFullscreen(element);
  };

  const onGesture = (event: Event) => {
    if (event.isTrusted && view.navigator.userActivation?.isActive !== false) enter();
  };

  // Request fullscreen in an active gesture or wait for the next trusted input in capture.
  const arm = () => {
    if (view.navigator.userActivation?.isActive) {
      enter();
    } else {
      for (const event of gestureEvents) view.addEventListener(event, onGesture, true);
    }
  };

  function leave() {
    disarm();
    if (leaving) return leaving;

    const ownsFullscreen = page.fullscreenElement === element || page.webkitFullscreenElement === element;
    // Start exiting before pagehide returns if fullscreen is active. Otherwise let an in-flight
    // entry request settle before checking ownership again.
    leaving = ownsFullscreen ? exitFullscreen(element) : Promise.resolve(entering).then(() => exitFullscreen(element));
    return leaving;
  }

  view.addEventListener('pagehide', () => { void leave(); });
  // Restoring this document from the back/forward cache reuses the same fullscreen state.
  view.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      void Promise.resolve(leaving).then(() => {
        entering = undefined;
        leaving = undefined;
        arm();
      });
    }
  });

  arm();
  return leave;
}
