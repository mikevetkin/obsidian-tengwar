import { syntaxTree } from '@codemirror/language';
import { EditorState, Extension, Range } from '@codemirror/state';
import {
  Decoration,
  DecorationSet,
  EditorView,
  ViewPlugin,
  ViewUpdate,
} from '@codemirror/view';
import { PluginSettings } from 'feature/settings/domain/entity/plugin-settings';
import { getEncoding } from '../domain/lib/get-encoding';
import { getTengwarFontClass } from '../domain/lib/get-tengwar-font-class';
import { makeProcessorLanguagesList } from '../domain/lib/make-processor-languages-list';

interface TengwarBlock {
  from: number;
  to: number;
  language: string;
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
): DecorationSet {
  const ranges: Range<Decoration>[] = [];
  const { doc } = view.state;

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

        if (settings.isHighlightedTehtar) {
          const tehtar = /[\uE040-\uE05D]+/g;
          let match: RegExpExecArray | null;
          while ((match = tehtar.exec(line.text))) {
            ranges.push(
              Decoration.mark({
                class: 'tengwar-editor-tehtar',
                attributes: { style: `color: ${settings.tehtarColor}` },
              }).range(
                line.from + match.index,
                line.from + match.index + match[0].length,
              ),
            );
          }
        }
      }
    }
  }

  return Decoration.set(ranges, true);
}

export function tengwarEditorExtension(settings: PluginSettings): Extension {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;

      constructor(view: EditorView) {
        this.decorations = buildDecorations(view, settings);
      }

      update(update: ViewUpdate) {
        if (
          update.docChanged ||
          update.viewportChanged ||
          update.selectionSet ||
          syntaxTree(update.startState) !== syntaxTree(update.state)
        ) {
          this.decorations = buildDecorations(update.view, settings);
        }
      }
    },
    { decorations: (plugin) => plugin.decorations },
  );
}
