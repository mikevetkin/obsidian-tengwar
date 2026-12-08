export const TEHTAR_COLOR_PROPERTY = '--tengwar-tehtar-color';
const highlightName = 'tengwar-tehtar';

export type TehtarHighlightMode = 'none' | 'span' | 'range';

const registrations = new WeakMap<
  HTMLElement,
  { registry: HighlightRegistry; highlight: Highlight; ranges: Range[] }
>();

export function getTehtarHighlightMode(
  owner: HTMLElement,
  enabled: boolean,
  useHighlightRanges: boolean,
): TehtarHighlightMode {
  if (!enabled) return 'none';
  if (!useHighlightRanges) return 'span';

  const browser = owner.ownerDocument.defaultView;
  return browser?.CSS?.highlights && typeof browser.Highlight === 'function'
    ? 'range'
    : 'none';
}

export function clearTehtarHighlights(owner: HTMLElement): void {
  const registration = registrations.get(owner);
  if (!registration) return;

  const { registry, highlight, ranges } = registration;
  for (const range of ranges) highlight.delete(range);
  if (highlight.size === 0 && registry.get(highlightName) === highlight) {
    registry.delete(highlightName);
  }
  registrations.delete(owner);
}

export function setTehtarHighlights(owner: HTMLElement, ranges: Range[]): void {
  clearTehtarHighlights(owner);
  if (ranges.length === 0) return;

  const browser = owner.ownerDocument.defaultView;
  const registry = browser?.CSS?.highlights;
  if (!registry || typeof browser.Highlight !== 'function') return;

  const registered = registry.get(highlightName);
  const highlight = registered ?? new browser.Highlight();
  for (const range of ranges) highlight.add(range);
  if (!registered) registry.set(highlightName, highlight);
  registrations.set(owner, { registry, highlight, ranges });
}
