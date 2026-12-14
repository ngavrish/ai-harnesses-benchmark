import { test, type Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import {
  type ConfigModule,
  SWITCH_CUSTOM_CONFIG as switchData,
} from '../testdata/switchCustomConfig.js';
import { SWITCH_MIXED_CONFIG as data } from '../testdata/switchMixedConfig.js';
import { SwitchNoConfigPage } from './SwitchNoConfigPage.js';

type SwitchMixedConfigFixtures = Parameters<
  Parameters<typeof import('../testdata/switchMixedConfigFixtures.js').test>[2]
>[0];

/**
 * Вкладка "BINARIES & CONFIGURATIONS" черновой копии "AAT-REAL pub 5" техника A, окно "Switch configuration"
 * и ECU Editor кейса AA-900505-001. Локаторы блока и окна — общие с кейсом AA-900496-001, копия шаблона,
 * ECU Editor и возврат конфигураций — с кейсом AA-900503-001.
 * Preconditions — свои Custom ECM и Extended TCM и копия шаблона; Cleanup — закрытие ECU Editor,
 * возврат исходных конфигураций, удаление копии и конфигураций кейса.
 */
export class SwitchMixedConfigPage extends SwitchNoConfigPage {
  /**
   * Возвращает имя профиля кейса AA-900505-001.
   * @returns "AA-900505 profile <вариант>-r<N>".
   */
  protected override get caseProfileName(): string {
    return data.profileName;
  }

  /**
   * Находит заголовок дерева карт ECU Editor профиля кейса по точному тексту.
   * @param text Точный текст заголовка.
   * @returns Локатор заголовка.
   */
  getMixedEditorHeader(text: RegExp): Locator {
    return this.placeholderEditorHeaders.filter({ hasText: text });
  }

  /**
   * Удаляет конфигурации кейса этого варианта и повтора (найденные по точному имени).
   */
  async deleteMixedConfigs(): Promise<void> {
    if (!this.page.url().startsWith('http')) return;
    const names = data.modules.map((module) => data.buildConfigName(module));
    const leftovers = (await this.readConfigs()).filter((item) => names.includes(item.name));
    for (const config of leftovers) await this.deleteConfig(config.id);
  }

  /**
   * Выполняет Preconditions техника A: вход, черновая копия "AAT-REAL pub 5" с Default-конфигурациями,
   * свои Custom ECM и Extended TCM для Cal ID профиля и стартовая вкладка "BINARIES & CONFIGURATIONS".
   */
  async prepareMixedCase(): Promise<void> {
    await this.prepareNoConfigCase();
    await this.deleteMixedConfigs();
    for (const module of data.modules)
      await this.createCustomConfig(
        module,
        data.configTypes[module].radio,
        data.buildConfigName(module),
      );
    const original = await this.readProfileConfigs(this.noConfigId);
    for (const module of data.modules)
      await this.checkEqual(
        this.readConfigId(original, module) === this.getConfigId(module),
        false,
        `профиль кейса до шагов не на конфигурации ${module} кейса`,
      );
    await this.openNoConfigStartPage();
  }

  /**
   * Cleanup кейса: закрыть ECU Editor, вернуть исходные конфигурации, удалить профиль и конфигурации кейса.
   */
  async cleanUpMixedCase(): Promise<void> {
    await cleanUpAll([() => this.cleanUpNoConfigCase(), () => this.deleteMixedConfigs()]);
  }

  /**
   * Открывает профиль кейса в ECU Editor и дожидается деревьев карт.
   */
  async openMixedEditor(): Promise<void> {
    await this.openCaseInEditor();
    const header = this.placeholderEditorHeaders.first();
    await test.step(`Дождаться дерева карт ECU Editor [тайм-аут=${switchData.editorLoadTimeoutMs}]`, () =>
      header.waitFor({ timeout: switchData.editorLoadTimeoutMs }));
    const editor = this.placeholderEditor;
    await test.step(`Дождаться загрузки ECU Editor [состояние=${'networkidle'}]`, () =>
      editor.waitForLoadState('networkidle', { timeout: switchData.editorLoadTimeoutMs }));
  }

  /**
   * Проверяет шаги 3 и 4: строка конфигурации кейса до нажатия не выбрана, после — отмечена галочкой
   * и единственная выбрана в списке модуля.
   * @param module ECM или TCM.
   * @param expectedResult Текст пункта Expected results.
   */
  async checkMixedSelection(module: ConfigModule, expectedResult: string): Promise<void> {
    const row = this.getConfigRow(module, data.buildConfigName(module));
    await this.waitFor(row);
    await this.checkClass(row, switchData.uncheckedClass);
    await this.click(row);
    await this.checkClass(row, switchData.checkedClass, expectedResult);
    await this.checkCss(
      this.getRowTick(row),
      'opacity',
      switchData.tickOpacity.shown,
      expectedResult,
    );
    await this.checkElementCount(this.getCheckedRows(module), 1, expectedResult);
  }

  /**
   * Сценарий AA-900505-001: 3dot блока "PROFILE CONFIGURATION" → "Switch configuration" → Custom ECM и
   * Extended TCM → "Confirm"; блок показывает выбранные конфигурации, ECU Editor — CUSTOM ECM MAPS,
   * CUSTOM TCM MAPS и TCM MAPS без ECM MAPS.
   * @param fixtures Стартовая вкладка профиля кейса и текст пункта 6.1.
   */
  static async checkMixedConfigShown({
    switchMixedConfigPage: page,
    expectedResult,
  }: SwitchMixedConfigFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: кнопка 3dot блока "PROFILE CONFIGURATION".
    await page.click(page.configPanelMenuButton);
    await page.checkVisibility(
      page.getMenuItem(switchData.menu.switchConfiguration),
      expected.menu,
    );

    // Шаг 2: опция "Switch configuration".
    await page.click(page.getMenuItem(switchData.menu.switchConfiguration));
    await page.checkVisibility(page.switchModal, expected.modal);
    await page.checkText(page.switchModalTitle, switchData.switchModalTitle, expected.modal);

    // Шаги 3 и 4: Custom-конфигурация ECM и Extended-конфигурация TCM.
    await page.checkMixedSelection('ECM', expected.ecmChecked);
    await page.checkMixedSelection('TCM', expected.tcmChecked);

    // Шаг 5: кнопка "Confirm".
    const response = await page.submitSwitch(page.noConfigId);
    await page.checkEqual(response.ok(), true, 'переключение принято стендом', expected.saved);
    await page.checkElementCount(page.switchModalSteps, 0, expected.saved);
    for (const module of data.modules) {
      await page.checkText(
        page.getConfigFieldBadge(module),
        data.buildBadge(module),
        expected.saved,
      );
      await page.checkText(
        page.getConfigFieldName(module),
        switchData.buildExactPattern(data.buildConfigName(module)),
        expected.saved,
      );
    }
    const saved = await page.readProfileConfigs(page.noConfigId);
    for (const module of data.modules)
      await page.checkEqual(
        page.readConfigId(saved, module),
        page.getConfigId(module),
        `сохранённая конфигурация ${module} профиля кейса в API`,
        expected.saved,
      );

    // Шаг 6: профиль кейса в ECU Editor.
    await page.openMixedEditor();
    const headers = data.editorHeaders;
    await page.checkVisibility(page.getMixedEditorHeader(headers.customEcm), expected.editor);
    await page.checkVisibility(page.getMixedEditorHeader(headers.customTcm), expected.editor);
    await page.checkVisibility(page.getMixedEditorHeader(headers.tcm), expected.editor);
    await page.checkElementCount(page.getMixedEditorHeader(headers.ecm), 0, expectedResult);
  }
}
