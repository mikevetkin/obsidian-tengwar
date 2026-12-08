import * as language from '@codemirror/language';
import { Language, defineLanguageFacet } from '@codemirror/language';
import { EditorSelection, EditorState, StateEffect } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { NodeType, Tree } from '@lezer/common';
import { parser } from '@lezer/markdown';
import { DEFAULT_PLUGIN_SETTINGS } from 'feature/settings/domain/entity/default-plugin-settings';
import { PluginSettings } from 'feature/settings/domain/entity/plugin-settings';
import { makeProcessorLanguagesList } from '../domain/lib/make-processor-languages-list';
import {
  getTengwarBlocks,
  tengwarEditorExtension,
} from './tengwar-editor-extension';

const markdown = new Language(defineLanguageFacet(), parser);
const csur = '\uE000\uE040\uE010\uE046';
let views: EditorView[] = [];

function createView(
  doc: string,
  overrides: Partial<PluginSettings> = {},
  useHighlightRanges = false,
) {
  const settings = { ...DEFAULT_PLUGIN_SETTINGS, ...overrides };
  const parent = document.createElement('div');
  parent.className = 'markdown-source-view mod-cm6';
  document.body.appendChild(parent);
  const view = new EditorView({
    state: EditorState.create({
      doc,
      extensions: [
        markdown,
        tengwarEditorExtension(settings, useHighlightRanges),
      ],
    }),
    parent,
  });
  views.push(view);
  return view;
}

const styledLines = (view: EditorView) =>
  Array.from(view.dom.querySelectorAll('.cm-line.tengwar-editor'));

afterEach(() => {
  jest.restoreAllMocks();
  views.forEach((view) => view.destroy());
  views = [];
  document.body.textContent = '';
});

describe('Editing Tengwar blocks', () => {
  it('updates iOS Tehtar ranges without splitting the text in the editor', async () => {
    const registry = new Map<string, Set<Range>>();
    const css = Object.getOwnPropertyDescriptor(window, 'CSS');
    const highlight = Object.getOwnPropertyDescriptor(window, 'Highlight');
    Object.defineProperties(window, {
      CSS: { configurable: true, value: { highlights: registry } },
      Highlight: { configurable: true, value: Set },
    });
    const selectedTehtar = () =>
      Array.from(registry.get('tengwar-tehtar') ?? [], (range) =>
        range.toString(),
      );

    try {
      const doc = `\`\`\`teng\n${csur}\n\`\`\``;
      const view = createView(doc, { tehtarColor: '#f4ba1a' }, true);
      await Promise.resolve();

      expect(styledLines(view)[0].childNodes).toHaveLength(1);
      expect(view.dom.querySelector('.tengwar-editor-tehtar')).toBeNull();
      expect(selectedTehtar()).toEqual(['\uE040', '\uE046']);

      const firstMark = doc.indexOf('\uE040');
      view.dispatch({
        changes: { from: firstMark, to: firstMark + 1, insert: '\uE044' },
      });
      expect(selectedTehtar()).toEqual(['\uE044', '\uE046']);

      view.dispatch({ effects: StateEffect.reconfigure.of([markdown]) });
      expect(registry.size).toBe(0);
    } finally {
      if (css) Object.defineProperty(window, 'CSS', css);
      else Reflect.deleteProperty(window, 'CSS');
      if (highlight) Object.defineProperty(window, 'Highlight', highlight);
      else Reflect.deleteProperty(window, 'Highlight');
    }
  });

  it('styles CSUR and its Latin transcription without changing the Markdown', () => {
    const doc = `Before\n\`\`\`teng\n${csur}\n\nEt Eärello\nEndorenna utúlien.\n\`\`\`\nAfter`;
    const view = createView(doc);

    expect(styledLines(view)).toHaveLength(4);
    expect(
      styledLines(view).every((line) => line.classList.contains('telcontar')),
    ).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(
      view.dom.querySelectorAll('.cm-line:not(.tengwar-editor)'),
    ).toHaveLength(4);
  });

  it.each(makeProcessorLanguagesList('teng').slice(1))(
    'uses the explicit font in %s',
    (label) => {
      const view = createView(`\`\`\`${label}\n${csur}\n\`\`\``);
      expect(styledLines(view)[0].classList.contains(label.slice(5))).toBe(
        true,
      );
    },
  );

  it('uses the selected ASCII font for a legacy block', () => {
    const view = createView('```teng\n123 abc\n```', {
      tengAsciiFont: 'eldamar',
    });
    expect(styledLines(view)[0].classList.contains('eldamar')).toBe(true);
  });

  it('uses the selected CSUR font throughout a mixed block', () => {
    const view = createView(`\`\`\`teng\nLatin\n${csur}\nLatin again\n\`\`\``, {
      tengCsurFont: 'alcarin',
    });
    expect(
      styledLines(view).every((line) => line.classList.contains('alcarin')),
    ).toBe(true);
  });

  it('keeps separate font choices for adjacent blocks', () => {
    const view = createView(
      `\`\`\`teng\nascii\n\`\`\`\n\`\`\`teng\n${csur}\n\`\`\``,
    );
    expect(styledLines(view)[0].classList.contains('annatar')).toBe(true);
    expect(styledLines(view)[1].classList.contains('telcontar')).toBe(true);
  });

  it.each(['elfish', 'elvish-text'])(
    'supports the custom keyword %s',
    (keyword) => {
      const view = createView(`\`\`\`${keyword}-artano\n${csur}\n\`\`\``, {
        tengwarKeywrod: keyword,
      });
      expect(styledLines(view)[0].classList.contains('artano')).toBe(true);
    },
  );

  it.each(['javascript', 'teng-unknown', 'tengwar'])(
    'leaves %s blocks alone',
    (label) => {
      const view = createView(`\`\`\`${label}\n${csur}\n\`\`\``);
      expect(styledLines(view)).toHaveLength(0);
      expect(view.dom.querySelector('.tengwar-editor-tehtar')).toBeNull();
    },
  );

  it('does not style plain text, inline code, or a teng fence inside another code block', () => {
    const view = createView(
      `${csur}\nInline \`teng ${csur}\`\n\`\`\`\`markdown\n\`\`\`teng\n${csur}\n\`\`\`\n\`\`\`\``,
    );
    expect(styledLines(view)).toHaveLength(0);
  });

  it.each(['```', '````', '~~~'])('supports %s fences', (fence) => {
    const view = createView(`${fence}teng\n${csur}\n${fence}`);
    expect(styledLines(view)).toHaveLength(1);
  });

  it('supports indented fences inside a list and a blockquote', () => {
    const view = createView(
      `- Example\n\n  \`\`\`teng\n  ${csur}\n  \`\`\`\n\n> \`\`\`teng\n> ${csur}\n> \`\`\``,
    );
    expect(styledLines(view)).toHaveLength(2);
  });

  it('styles an unfinished fence while it is being typed', () => {
    const view = createView(`\`\`\`teng\n${csur}\nLatin`);
    expect(styledLines(view)).toHaveLength(2);
    view.dispatch({
      changes: { from: view.state.doc.length, insert: '\n```\nAfter' },
    });
    expect(styledLines(view)).toHaveLength(2);
    expect(styledLines(view).some((line) => line.textContent === 'After')).toBe(
      false,
    );
  });

  it('handles an empty block and the first character inserted into it', () => {
    const view = createView('```teng\n```');
    expect(styledLines(view)).toHaveLength(0);
    view.dispatch({
      changes: { from: view.state.doc.line(2).from, insert: `${csur}\n` },
    });
    expect(styledLines(view)).toHaveLength(1);
    expect(styledLines(view)[0].classList.contains('telcontar')).toBe(true);
  });

  it('updates the detected encoding when the user inserts and deletes CSUR characters', () => {
    const view = createView('```teng\nLatin\n```');
    const from = view.state.doc.line(2).from;
    expect(styledLines(view)[0].classList.contains('annatar')).toBe(true);
    view.dispatch({ changes: { from, insert: csur } });
    expect(styledLines(view)[0].classList.contains('telcontar')).toBe(true);
    view.dispatch({ changes: { from, to: from + csur.length, insert: '' } });
    expect(styledLines(view)[0].classList.contains('annatar')).toBe(true);
    expect(view.state.doc.toString()).toBe('```teng\nLatin\n```');
  });

  it('keeps glyphs styled when the cursor or selection enters the block', () => {
    const doc = `\`\`\`teng\n${csur}\n\`\`\``;
    const view = createView(doc);
    const from = view.state.doc.line(2).from;
    view.dispatch({
      selection: EditorSelection.range(from, from + csur.length),
    });
    expect(styledLines(view)).toHaveLength(1);
    expect(view.state.doc.toString()).toBe(doc);
    expect(view.state.selection.main.from).toBe(from);
  });

  it('highlights only Tehtar and respects the highlighting switch', () => {
    const view = createView(`\`\`\`teng\n\uE000\uE040\uE05D\uE05E\n\`\`\``, {
      tehtarColor: '#ffaa00',
    });
    const marks = view.dom.querySelectorAll<HTMLElement>(
      '.tengwar-editor-tehtar',
    );
    expect(marks).toHaveLength(1);
    expect(marks[0].textContent).toBe('\uE040\uE05D');
    expect(marks[0].style.color).toBe('rgb(255, 170, 0)');

    const unhighlighted = createView(`\`\`\`teng\n${csur}\n\`\`\``, {
      isHighlightedTehtar: false,
    });
    expect(
      unhighlighted.dom.querySelector('.tengwar-editor-tehtar'),
    ).toBeNull();
  });

  it('applies changed settings when editor extensions are reconfigured', () => {
    const doc = `\`\`\`teng\n${csur}\n\`\`\``;
    const view = createView(doc);
    view.dispatch({
      effects: StateEffect.reconfigure.of([
        markdown,
        tengwarEditorExtension({
          ...DEFAULT_PLUGIN_SETTINGS,
          tengCsurFont: 'artano',
          isHighlightedTehtar: false,
        }),
      ]),
    });
    expect(styledLines(view)[0].classList.contains('artano')).toBe(true);
    expect(view.dom.querySelector('.tengwar-editor-tehtar')).toBeNull();
    expect(view.state.doc.toString()).toBe(doc);
  });
});

describe('Obsidian Markdown syntax nodes', () => {
  function obsidianTree(state: EditorState, endLine?: number) {
    const begin = NodeType.define({
      id: 1,
      name: 'HyperMD-codeblock_HyperMD-codeblock-begin_HyperMD-codeblock-begin-bg_HyperMD-codeblock-bg',
    });
    const end = NodeType.define({
      id: 2,
      name: 'HyperMD-codeblock_HyperMD-codeblock-bg_HyperMD-codeblock-end_HyperMD-codeblock-end-bg',
    });
    const first = state.doc.line(1);
    const children = [new Tree(begin, [], [], first.length)];
    const positions = [first.from];
    if (endLine) {
      const last = state.doc.line(endLine);
      children.push(new Tree(end, [], [], last.length));
      positions.push(last.from);
    }
    return new Tree(
      NodeType.define({ id: 0, name: 'Document', top: true }),
      children,
      positions,
      state.doc.length,
    );
  }

  it('extracts body text without either fence or following prose', () => {
    const state = EditorState.create({
      doc: `\`\`\`teng\n${csur}\nLatin\n\`\`\`\nAfter`,
    });
    jest.spyOn(language, 'syntaxTree').mockReturnValue(obsidianTree(state, 4));
    const blocks = getTengwarBlocks(state, DEFAULT_PLUGIN_SETTINGS);
    expect(blocks).toHaveLength(1);
    expect(state.doc.sliceString(blocks[0].from, blocks[0].to)).toBe(
      `${csur}\nLatin`,
    );
  });

  it('keeps an unfinished Obsidian block editable', () => {
    const state = EditorState.create({ doc: `\`\`\`teng\n${csur}` });
    jest.spyOn(language, 'syntaxTree').mockReturnValue(obsidianTree(state));
    expect(getTengwarBlocks(state, DEFAULT_PLUGIN_SETTINGS)).toEqual([
      { from: state.doc.line(2).from, to: state.doc.length, language: 'teng' },
    ]);
  });

  it('ignores an Obsidian code block with another language', () => {
    const state = EditorState.create({
      doc: `\`\`\`javascript\n${csur}\n\`\`\``,
    });
    jest.spyOn(language, 'syntaxTree').mockReturnValue(obsidianTree(state, 3));
    expect(getTengwarBlocks(state, DEFAULT_PLUGIN_SETTINGS)).toEqual([]);
  });
});
