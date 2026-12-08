/**
 * Returns 'dark' or 'light' for the background of the current document. See the Popup theme
 * section of specs/library-ui.md. `chrome.scripting.executeScript` serializes this function and
 * runs it in the page, so it must not use imports, module values or closures.
 */
export function detectPageTheme(): 'dark' | 'light' {
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext('2d', { willReadFrequently: true });

  /** Returns the luminance from 0 to 1 of an opaque enough CSS color, or null. */
  function luminance(color: string): number | null {
    if (!context) return null;

    // The canvas converts every CSS color syntax to sRGB values.
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = '#00000000';
    context.fillStyle = color;
    context.fillRect(0, 0, 1, 1);
    const [red = 0, green = 0, blue = 0, alpha = 0] = context.getImageData(0, 0, 1, 1).data;

    if (alpha < 128) return null;

    const linear = (value: number) => {
      const channel = value / 255;

      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    };

    return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
  }

  /** Returns the luminance of the first background from the element up to the root, or null. */
  function backgroundAt(x: number, y: number): number | null {
    for (let element = document.elementFromPoint(x, y); element; element = element.parentElement) {
      const value = luminance(getComputedStyle(element).backgroundColor);

      if (value !== null) return value;
    }

    return null;
  }

  let dark = 0;
  let light = 0;

  for (const x of [0.02, 0.98])
    for (const y of [0.25, 0.5, 0.75]) {
      const value = backgroundAt(window.innerWidth * x, window.innerHeight * y);

      if (value === null) continue;

      if (value < 0.5) dark++;
      else light++;
    }

  if (dark !== light) return dark > light ? 'dark' : 'light';

  const scheme = getComputedStyle(document.documentElement).colorScheme;

  return /\bdark\b/.test(scheme) && !/\blight\b/.test(scheme) ? 'dark' : 'light';
}
