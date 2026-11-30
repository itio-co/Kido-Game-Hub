/** Read a CSS custom property from the themed phone (or :root fallback). */
export function cssToken(name: string, el?: Element | null): string {
  const node = el ?? document.querySelector(".phone") ?? document.documentElement;
  return getComputedStyle(node).getPropertyValue(name).trim();
}
