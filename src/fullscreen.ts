interface WebKitFullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => void | Promise<void>;
}

interface WebKitFullscreenDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => void | Promise<void>;
}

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

export async function exitFullscreen(element: HTMLElement): Promise<void> {
  const page = element.ownerDocument as WebKitFullscreenDocument;

  try {
    if (page.fullscreenElement === element) {
      await page.exitFullscreen();
    } else if (page.webkitFullscreenElement === element) {
      await page.webkitExitFullscreen?.();
    }
  } catch {
    // The browser may have already left fullscreen when the round ended.
  }
}
