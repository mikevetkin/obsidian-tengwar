import { Extension } from '@codemirror/state';
import { DEFAULT_PLUGIN_SETTINGS } from 'feature/settings/domain/entity/default-plugin-settings';
import { PluginSettings } from 'feature/settings/domain/entity/plugin-settings';
import { SettingsTab } from 'feature/settings/ui/settings-tab';
import { makeProcessorLanguagesList } from 'feature/tengwar/domain/lib/make-processor-languages-list';
import { refreshProcessors } from 'feature/tengwar/domain/lib/refresh-processors';
import { clearTehtarHighlights } from 'feature/tengwar/domain/lib/tehtar-highlights';
import { tengProcessor } from 'feature/tengwar/domain/lib/teng-processor';
import { tengwarEditorExtension } from 'feature/tengwar/editor/tengwar-editor-extension';
import { MarkdownRenderChild, Platform, Plugin } from 'obsidian';

export default class TengwarObsidianPlugin extends Plugin {
  settings: PluginSettings;
  private editorExtensions: Extension[] = [];

  refresh() {
    refreshProcessors(this.settings, Platform.isIosApp);
    this.editorExtensions[0] = tengwarEditorExtension(
      this.settings,
      Platform.isIosApp,
    );
    this.app.workspace.updateOptions();
  }

  async onload() {
    await this.loadSettings();
    /**
     * Add code block processor for 'teng'
     */
    this.registerTengwarProcessors();
    this.editorExtensions.push(
      tengwarEditorExtension(this.settings, Platform.isIosApp),
    );
    this.registerEditorExtension(this.editorExtensions);
    /**
     * This adds a settings tab so the user can configure various aspects of the plugin
     */
    this.addSettingTab(new SettingsTab(this.app, this));
  }

  registerTengwarProcessors() {
    makeProcessorLanguagesList(this.settings.tengwarKeywrod).forEach(
      (language) => {
        this.registerMarkdownCodeBlockProcessor(
          language,
          (source, el, context) => {
            tengProcessor(
              source,
              el,
              this.settings,
              language,
              Platform.isIosApp,
            );
            if (Platform.isIosApp) {
              const child = new MarkdownRenderChild(el);
              child.register(() => clearTehtarHighlights(el));
              context.addChild(child);
            }
          },
        );
      },
    );
  }

  async loadSettings() {
    this.settings = Object.assign(
      {},
      DEFAULT_PLUGIN_SETTINGS,
      await this.loadData(),
    );
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }
}
