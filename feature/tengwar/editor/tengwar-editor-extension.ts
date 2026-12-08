import { syntaxTree } from '@codemirror/language';
import {
  EditorState,
  Extension,
  Range as DecorationRange,
} from '@codemirror/state';
import {
  Decoration,
  DecorationSet,
  EditorView,
  ViewPlugin,
  ViewUpdate,
} from '@codemirror/view';
import { PluginSettings } from 'feature/settings/domain/entity/plugin-settings';
import { getTehtarRanges } from '../domain/entity/csur-tengwar';
import { getEncoding } from '../domain/lib/get-encoding';
import { getTengwarFontClass } from '../domain/lib/get-tengwar-font-class';
import { makeProcessorLanguagesList } from '../domain/lib/make-processor-languages-list';
import {
  clearTehtarHighlights,
  getTehtarHighlightMode,
  setTehtarHighlights,
  TEHTAR_COLOR_PROPERTY,
  TehtarHighlightMode,
} from '../domain/lib/tehtar-highlights';

interface TengwarBlock {
  from: number;
  to: number;
  language: string;
}

interface EditorDecorations {
  decorations: DecorationSet;
  highlights: { from: number; to: number }[];
}

export function getTengwarBlocks(
  state: EditorState,
  settings: PluginSettings,
): TengwarBlock[] {
  const blocks: TengwarBlock[] = [];
  const languages = new Set(
    makeProcessorLanguagesList(settings.tengwarKeywrod),
  );
  const { doc } = state;
  const tree = syntaxTree(state);
  let openBlock: Omit<TengwarBlock, 'to'> | undefined;

  const opening = (from: number) => {
    const line = doc.lineAt(from);
    const language = line.text.match(/(?:`{3,}|~{3,})[\t ]*([^\s`~]+)/)?.[1];
    return language && languages.has(language)
      ? { from: line.to + 1, language }
      : undefined;
  };

  tree.iterate({
    enter(node) {
      // Obsidian's Markdown parser exposes line classes as syntax node names.
      const classes = node.name.split('_');
      if (classes.includes('HyperMD-codeblock-begin')) {
        openBlock = opening(node.from);
      } else if (classes.includes('HyperMD-codeblock-end')) {
        if (openBlock) {
          blocks.push({ ...openBlock, to: doc.lineAt(node.from).from - 1 });
          openBlock = undefined;
        }
      } else if (node.name === 'FencedCode') {
        // Also support the standard CodeMirror Markdown syntax tree.
        const block = opening(node.from);
        if (block) {
          const lastChild = node.node.lastChild;
          const to =
            lastChild?.name === 'CodeMark'
              ? doc.lineAt(lastChild.from).from - 1
              : node.to;
          blocks.push({ ...block, to });
        }
        return false;
      }
    },
  });

  // An unfinished fence must remain editable while the closing fence is typed.
  if (openBlock) blocks.push({ ...openBlock, to: tree.length });
  return blocks.filter((block) => block.from <= block.to);
}

function buildDecorations(
  view: EditorView,
  settings: PluginSettings,
  mode: TehtarHighlightMode,
): EditorDecorations {
  const ranges: DecorationRange<Decoration>[] = [];
  const highlights: EditorDecorations['highlights'] = [];
  const { doc } = view.state;
  const attributes =
    mode === 'range'
      ? { style: `${TEHTAR_COLOR_PROPERTY}: ${settings.tehtarColor}` }
      : undefined;

  for (const block of getTengwarBlocks(view.state, settings)) {
    // Detect the encoding from the entire block, including text off screen.
    const source = doc.sliceString(block.from, block.to);
    const font = getTengwarFontClass(
      getEncoding(source),
      settings,
      block.language,
    );
    const lineDecoration = Decoration.line({
      class: `tengwar-editor ${font}`,
      attributes,
    });
    const decoratedLines = new Set<number>();

    for (const visible of view.visibleRanges) {
      const from = Math.max(block.from, visible.from);
      const to = Math.min(block.to, visible.to);
      if (from > to) continue;

      const lastLine = doc.lineAt(to).number;
      for (let number = doc.lineAt(from).number; number <= lastLine; number++) {
        if (decoratedLines.has(number)) continue;
        decoratedLines.add(number);
        const line = doc.line(number);
        ranges.push(lineDecoration.range(line.from));

        if (mode === 'none') continue;
        for (const match of getTehtarRanges(line.text)) {
          const from = line.from + match.from;
          const to = line.from + match.to;
          if (mode === 'span') {
            ranges.push(
              Decoration.mark({
                class: 'tengwar-editor-tehtar',
                attributes: { style: `color: ${settings.tehtarColor}` },
              }).range(from, to),
            );
          } else if (
            view.visibleRanges.some(
              (visible) => from >= visible.from && to <= visible.to,
            )
          ) {
            highlights.push({ from, to });
          }
        }
      }
    }
  }

  return { decorations: Decoration.set(ranges, true), highlights };
}

export function tengwarEditorExtension(
  settings: PluginSettings,
  useHighlightRanges = false,
): Extension {
  return ViewPlugin.fromClass(
    class {
      private readonly mode: TehtarHighlightMode;
      private rendered: EditorDecorations;
      private destroyed = false;

      constructor(private readonly view: EditorView) {
        this.mode = getTehtarHighlightMode(
          view.dom,
          settings.isHighlightedTehtar,
          useHighlightRanges,
        );
        this.rendered = buildDecorations(view, settings, this.mode);
        if (this.mode === 'range') {
          // The view creates its initial document DOM after constructing plugins.
          queueMicrotask(() => {
            if (!this.destroyed) this.docViewUpdate(view);
          });
        }
      }

      get decorations(): DecorationSet {
        return this.rendered.decorations;
      }

      update(update: ViewUpdate) {
        if (
          update.docChanged ||
          update.viewportChanged ||
          update.selectionSet ||
          syntaxTree(update.startState) !== syntaxTree(update.state)
        ) {
          this.rendered = buildDecorations(update.view, settings, this.mode);
        }
      }

      docViewUpdate(view: EditorView): void {
        if (this.mode !== 'range') return;

        const ranges = this.rendered.highlights.map(({ from, to }) => {
          const start = view.domAtPos(from);
          const end = view.domAtPos(to);
          const range = view.dom.ownerDocument.createRange();
          range.setStart(start.node, start.offset);
          range.setEnd(end.node, end.offset);
          return range;
        });
        setTehtarHighlights(
          view.dom,
          ranges.filter((range) => !range.collapsed),
        );
      }

      destroy(): void {
        this.destroyed = true;
        if (this.mode === 'range') clearTehtarHighlights(this.view.dom);
      }
    },
    { decorations: (plugin) => plugin.decorations },
  );
}
