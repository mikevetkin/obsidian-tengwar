import { PluginSettings } from 'feature/settings/domain/entity/plugin-settings';
import {
  getTehtarRanges,
  TENGWAR_TEHTAR_CSUR_REG_EXP,
} from '../entity/csur-tengwar';
import { getEncoding } from 'feature/tengwar/domain/lib/get-encoding';
import { getTengwarFontClass } from 'feature/tengwar/domain/lib/get-tengwar-font-class';
import { ProcessorLanguages } from 'feature/tengwar/domain/entity/processor-languages';
import {
  getTehtarHighlightMode,
  setTehtarHighlights,
  TEHTAR_COLOR_PROPERTY,
} from './tehtar-highlights';

export type TengProcessor = (
  source: string,
  el: HTMLElement,
  settings: PluginSettings,
  language?: ProcessorLanguages,
  useHighlightRanges?: boolean,
) => void;

export const tengProcessor: TengProcessor = (
  source,
  el,
  settings,
  language,
  useHighlightRanges = false,
) => {
  const encoding = getEncoding(source);
  const mode = getTehtarHighlightMode(
    el,
    settings.isHighlightedTehtar,
    useHighlightRanges,
  );

  let highlights: Range[] = [];
  if (mode === 'span') {
    addTehtarSpans(el, source, settings.tehtarColor);
  } else {
    highlights = appendTextLines(el, source, mode === 'range');
  }
  el.style.setProperty(
    TEHTAR_COLOR_PROPERTY,
    highlights.length > 0 ? settings.tehtarColor : '',
  );
  setTehtarHighlights(el, highlights);

  const lang = language || settings.tengwarKeywrod;

  el.id = lang;
  el.classList.add('tengwarBlock');
  el.classList.add(getTengwarFontClass(encoding, settings, lang));
};

function appendTextLines(
  element: HTMLElement,
  source: string,
  highlightTehtar: boolean,
): Range[] {
  const doc = element.ownerDocument;
  const highlights: Range[] = [];

  // WebKit needs the letter and its Tehtar in the same text node to shape them.
  source.split('\n').forEach((line, index) => {
    if (index > 0) element.appendChild(doc.createElement('br'));
    if (!line) return;

    const text = doc.createTextNode(line);
    element.appendChild(text);
    if (highlightTehtar) {
      for (const { from, to } of getTehtarRanges(line)) {
        const range = doc.createRange();
        range.setStart(text, from);
        range.setEnd(text, to);
        highlights.push(range);
      }
    }
  });
  return highlights;
}

function addTehtarSpans(
  element: HTMLElement,
  source: string,
  color: string,
): void {
  const doc = element.ownerDocument;
  for (const char of source) {
    if (TENGWAR_TEHTAR_CSUR_REG_EXP.test(char)) {
      const span = doc.createElement('span');
      span.classList.add('tehtar');
      span.style.color = color;
      span.textContent = char;
      element.appendChild(span);
    } else if (char === '\n') {
      const br = doc.createElement('br');
      element.appendChild(br);
    } else {
      const textNode = doc.createTextNode(char);
      element.appendChild(textNode);
    }
  }
}
