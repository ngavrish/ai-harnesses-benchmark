import { test, type Locator } from '@playwright/test';
import {
  type ConfigModule,
  SWITCH_CUSTOM_CONFIG as switchData,
} from '../testdata/switchCustomConfig.js';
import { SWITCH_DEFAULT_CONFIG as data } from '../testdata/switchDefaultConfig.js';
import type { ProfileConfigFields } from './SwitchCustomConfigRecipient.js';
import { SwitchNoConfigPage } from './SwitchNoConfigPage.js';

type SwitchDefaultConfigFixtures = Parameters<
  Parameters<typeof import('../testdata/switchDefaultConfigFixtures.js').test>[2]
>[0];

/**
 * Вкладка "BINARIES & CONFIGURATIONS" черновой копии "AAT-REAL pub 5" техника A, окно "Switch configuration"
 * и ECU Editor кейса AA-900501-001. Копия шаблона, ECU Editor и Cleanup — общие с кейсом AA-900503-001.
 * Preconditions — копия шаблона, переведённая с Default-конфигураций на "No configuration".
 */
export class SwitchDefaultConfigPage extends SwitchNoConfigPage {
  /** Default-конфигурации копии шаблона сразу после копирования (имена и id для пункта 5.1). */
  private defaultConfigs: ProfileConfigFields | undefined;

  /**
   * Возвращает имя профиля кейса AA-900501-001.
   * @returns "AA-900501 profile <вариант>-r<N>".
   */
  protected override get caseProfileName(): string {
    return data.profileName;
  }

  /**
   * Находит строку Default-конфигурации в списке модуля окна "Switch configuration".
   * @param module ECM или TCM.
   * @returns Локатор строки.
   */
  getDefaultRow(module: ConfigModule): Locator {
    return this.getConfigList(module).locator(`.list-item[test-id$="${data.defaultTestIdSuffix}"]`);
  }

  /**
   * Находит заголовок дерева карт ECU Editor профиля кейса по точному тексту.
   * @param text Точный текст заголовка.
   * @returns Локатор заголовка.
   */
  getDefaultEditorHeader(text: RegExp): Locator {
    return this.placeholderEditorHeaders.filter({ hasText: text });
  }

  /**
   * Возвращает Default-конфигурацию модуля копии шаблона, запомненную при подготовке.
   * @param module ECM или TCM.
   * @returns Имя и id конфигурации.
   */
  readDefaultConfig(module: ConfigModule): { id: number; name: string } {
    const configs = this.defaultConfigs;
    const config = configs && (module === 'ECM' ? configs.ecmConfigFile : configs.tcmConfigFile);
    if (config?.id === undefined || !config.name)
      throw new Error(`Нет Default-конфигурации ${module} профиля кейса`);
    return { id: config.id, name: config.name };
  }

  /**
   * Дожидается начального выбора в списках окна "Switch configuration": по одной выбранной строке в модуле.
   */
  async waitForSwitchSelection(): Promise<void> {
    for (const module of data.modules) await this.waitFor(this.getCheckedRows(module));
  }

  /**
   * Подготовка: переводит профиль кейса через 3dot → "Switch configuration" на "No configuration" для ECM и
   * TCM ("Confirm"), чтобы выбор Default на шагах 3–4 менял состояние, и проверяет это в API.
   */
  async prepareNoConfigSelection(): Promise<void> {
    await this.openSwitchModal();
    await this.waitForSwitchSelection();
    for (const module of data.modules) {
      const row = this.getNoConfigRow(module);
      await this.click(row);
      await this.checkClass(row, switchData.checkedClass);
    }
    const response = await this.submitSwitch(this.noConfigId);
    await this.checkEqual(response.ok(), true, 'профиль кейса переведён на "No configuration"');
    await this.waitFor(this.switchModalSteps.first(), 'detached');
    const switched = await this.readProfileConfigs(this.noConfigId);
    for (const module of data.modules)
      await this.checkEqual(
        this.readConfigId(switched, module),
        null,
        `профиль кейса до шагов без конфигурации ${module}`,
      );
  }

  /**
   * Выполняет Preconditions техника A: вход, черновая копия "AAT-REAL pub 5" на Default-конфигурациях,
   * перевод копии на "No configuration" и стартовая вкладка "BINARIES & CONFIGURATIONS".
   */
  async prepareDefaultCase(): Promise<void> {
    await this.prepareNoConfigCase();
    this.defaultConfigs = await this.readProfileConfigs(this.noConfigId);
    for (const module of data.modules) this.readDefaultConfig(module);
    await this.prepareNoConfigSelection();
    await this.openNoConfigStartPage();
  }

  /**
   * Проверяет шаги 3 и 4: строка Default-конфигурации модуля до нажатия не выбрана, после — отмечена
   * галочкой и единственная выбрана в списке.
   * @param module ECM или TCM.
   * @param expectedResult Текст пункта Expected results.
   */
  async checkDefaultSelection(module: ConfigModule, expectedResult: string): Promise<void> {
    const row = this.getDefaultRow(module);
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
   * Открывает профиль кейса в ECU Editor и дожидается деревьев карт.
   */
  async openDefaultEditor(): Promise<void> {
    await this.openCaseInEditor();
    const header = this.placeholderEditorHeaders.first();
    await test.step(`Дождаться дерева карт ECU Editor [тайм-аут=${switchData.editorLoadTimeoutMs}]`, () =>
      header.waitFor({ timeout: switchData.editorLoadTimeoutMs }));
    const editor = this.placeholderEditor;
    await test.step(`Дождаться загрузки ECU Editor [состояние=${'networkidle'}]`, () =>
      editor.waitForLoadState('networkidle', { timeout: switchData.editorLoadTimeoutMs }));
  }

  /**
   * Сценарий AA-900501-001: 3dot блока "PROFILE CONFIGURATION" → "Switch configuration" → Default ECM и
   * Default TCM → "Confirm"; блок показывает Default-конфигурации, ECU Editor — ECM MAPS и TCM MAPS без
   * CUSTOM ECM/TCM MAPS.
   * @param fixtures Стартовая вкладка профиля кейса и текст пункта 6.1.
   */
  static async checkDefaultConfigShown({
    switchDefaultConfigPage: page,
    expectedResult,
  }: SwitchDefaultConfigFixtures): Promise<void> {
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
    await page.waitForSwitchSelection();

    // Шаги 3 и 4: Default-конфигурации ECM и TCM.
    await page.checkDefaultSelection('ECM', expected.ecmChecked);
    await page.checkDefaultSelection('TCM', expected.tcmChecked);

    // Шаг 5: кнопка "Confirm".
    const response = await page.submitSwitch(page.noConfigId);
    await page.checkEqual(response.ok(), true, 'переключение принято стендом', expected.saved);
    await page.checkElementCount(page.switchModalSteps, 0, expected.saved);
    for (const module of data.modules) {
      await page.checkText(page.getConfigFieldBadge(module), data.defaultBadge, expected.saved);
      await page.checkText(
        page.getConfigFieldName(module),
        switchData.buildExactPattern(page.readDefaultConfig(module).name),
        expected.saved,
      );
    }
    const saved = await page.readProfileConfigs(page.noConfigId);
    for (const module of data.modules)
      await page.checkEqual(
        page.readConfigId(saved, module),
        page.readDefaultConfig(module).id,
        `сохранённая Default-конфигурация ${module} профиля кейса в API`,
        expected.saved,
      );

    // Шаг 6: профиль кейса в ECU Editor.
    await page.openDefaultEditor();
    const headers = data.editorHeaders;
    await page.checkVisibility(page.getDefaultEditorHeader(headers.ecm), expected.editor);
    await page.checkVisibility(page.getDefaultEditorHeader(headers.tcm), expected.editor);
    await page.checkElementCount(
      page.getDefaultEditorHeader(headers.customEcm),
      0,
      expected.editor,
    );
    await page.checkElementCount(page.getDefaultEditorHeader(headers.customTcm), 0, expectedResult);
  }
}
