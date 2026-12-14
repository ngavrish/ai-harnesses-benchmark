import { test, type Locator, type Page } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import {
  type ConfigModule,
  SWITCH_CUSTOM_CONFIG as switchData,
} from '../testdata/switchCustomConfig.js';
import { SWITCH_NO_CONFIG as data } from '../testdata/switchNoConfig.js';
import type { ProfileConfigFields } from './SwitchCustomConfigRecipient.js';
import { SwitchCustomConfigPage } from './SwitchCustomConfigPage.js';

type SwitchNoConfigFixtures = Parameters<
  Parameters<typeof import('../testdata/switchNoConfigFixtures.js').test>[2]
>[0];

/**
 * Вкладка "BINARIES & CONFIGURATIONS" черновой копии "AAT-REAL pub 5" техника A, окно "Switch configuration"
 * и ECU Editor кейса AA-900503-001. Локаторы блока и окна — общие с кейсом AA-900496-001.
 * Preconditions — копия шаблона с выбранными конфигурациями ECM и TCM; Cleanup — закрытие ECU Editor,
 * возврат исходных конфигураций и удаление копии.
 */
export class SwitchNoConfigPage extends SwitchCustomConfigPage {
  /** Идентификатор профиля кейса (черновой копии шаблона). */
  private noConfigProfileId: number | undefined;
  /** Вкладка ECU Editor с плейсхолдером, открытая на шаге 6. */
  private placeholderEditorPage: Page | undefined;
  /** Конфигурации профиля кейса перед шагами (для Cleanup). */
  private noConfigOriginals: ProfileConfigFields | undefined;
  /** Признак входа техником A: без него Cleanup не выполняется. */
  private noConfigSessionReady = false;

  /**
   * Возвращает имя профиля кейса (черновой копии шаблона); подклассы других кейсов задают своё имя.
   * @returns Имя профиля кейса с меткой варианта и повтора.
   */
  protected get caseProfileName(): string {
    return data.profileName;
  }

  /**
   * Возвращает идентификатор профиля кейса.
   * @returns Идентификатор черновой копии шаблона.
   */
  get noConfigId(): number {
    if (this.noConfigProfileId === undefined)
      throw new Error(`Профиль "${this.caseProfileName}" не создан`);
    return this.noConfigProfileId;
  }

  /**
   * Возвращает вкладку ECU Editor с плейсхолдером, открытую на шаге 6.
   * @returns Страница ECU Editor.
   */
  get placeholderEditor(): Page {
    if (!this.placeholderEditorPage) throw new Error('ECU Editor не открыт');
    return this.placeholderEditorPage;
  }

  /**
   * Находит плейсхолдер ECU Editor профиля без конфигураций.
   * @returns Локатор текста плейсхолдера.
   */
  get editorPlaceholder(): Locator {
    return this.placeholderEditor.locator('app-ecu-editor-switch-text p');
  }

  /**
   * Находит заголовки деревьев карт ECU Editor профиля кейса.
   * @returns Локатор заголовков.
   */
  get placeholderEditorHeaders(): Locator {
    return this.placeholderEditor.locator('.nav-menu-header');
  }

  /**
   * Находит строку "No configuration" в списке модуля окна "Switch configuration".
   * @param module ECM или TCM.
   * @returns Локатор строки.
   */
  getNoConfigRow(module: ConfigModule): Locator {
    return this.getConfigList(module).locator(
      `.list-item[test-id$="${data.noConfigTestIdSuffix}"]`,
    );
  }

  /**
   * Находит текст-заглушку поля конфигурации модуля в блоке "PROFILE CONFIGURATION".
   * @param module ECM или TCM.
   * @returns Локатор текста "No configuration".
   */
  getConfigFieldPlaceholder(module: ConfigModule): Locator {
    return this.getConfigField(module).locator('.placeholder-text');
  }

  /**
   * Удаляет из корня DRAFT профили кейса этого варианта и повтора (остатки прерванных прогонов).
   */
  async deleteNoConfigProfiles(): Promise<void> {
    const { profiles = [] } = await this.creator.openFolder('draft');
    const leftovers = profiles.filter(
      (item) => item.id !== data.templateProfileId && item.name === this.caseProfileName,
    );
    for (const profile of leftovers)
      await this.creator.deleteProfileRow(this.creator.getProfileRowById(profile.id));
    this.noConfigProfileId = undefined;
  }

  /**
   * Создаёт профиль кейса — черновую копию "AAT-REAL pub 5" (id 38298), найденного по id через API:
   * другие варианты временно переносят шаблон из корня Cal ID.
   */
  async copyNoConfigTemplate(): Promise<void> {
    const path = switchData.api.buildProfile(data.templateProfileId);
    const isFound = await test.step(`Прочитать шаблон профиля [путь=${path}]`, async () =>
      (await this.page.request.get(new URL(path, data.readEnv('WEB_BASE_URL')).href)).ok());
    if (!isFound) throw new Error(`Нет профиля ${data.templateProfileName} (${path})`);
    this.noConfigProfileId = await this.creator.copyProfileToDraft(
      data.templateProfileId,
      this.caseProfileName,
    );
  }

  /**
   * Открывает стартовую страницу кейса: вкладку "BINARIES & CONFIGURATIONS" профиля кейса.
   */
  async openNoConfigStartPage(): Promise<void> {
    await this.openFilesTab('draft', this.noConfigId);
    await this.waitFor(this.globalSpinner, 'hidden');
  }

  /**
   * Выполняет Preconditions техника A: вход, уборка остатков кейса, черновая копия "AAT-REAL pub 5"
   * с выбранными конфигурациями ECM и TCM и стартовая вкладка профиля.
   */
  async prepareNoConfigCase(): Promise<void> {
    await this.logIn();
    this.noConfigSessionReady = true;
    await this.deleteNoConfigProfiles();
    await this.copyNoConfigTemplate();
    const original = await this.readProfileConfigs(this.noConfigId);
    for (const module of data.modules)
      await this.checkEqual(
        this.readConfigId(original, module) !== null,
        true,
        `у профиля кейса выбрана конфигурация ${module}`,
      );
    this.noConfigOriginals = original;
    await this.openNoConfigStartPage();
  }

  /**
   * Открывает профиль кейса в ECU Editor: вкладка "INFO" → 3dot → "Open in Editor" (новая вкладка) и
   * дожидается плейсхолдера: деревьев карт у профиля без конфигураций нет.
   */
  async openPlaceholderEditor(): Promise<void> {
    await this.openCaseInEditor();
    const placeholder = this.editorPlaceholder;
    await test.step(`Дождаться плейсхолдера ECU Editor [тайм-аут=${switchData.editorLoadTimeoutMs}]`, () =>
      placeholder.waitFor({ timeout: switchData.editorLoadTimeoutMs }));
    const editor = this.placeholderEditor;
    await test.step(`Дождаться загрузки ECU Editor [состояние=${'networkidle'}]`, () =>
      editor.waitForLoadState('networkidle', { timeout: switchData.editorLoadTimeoutMs }));
  }

  /**
   * Открывает профиль кейса в ECU Editor: вкладка "INFO" → 3dot → "Open in Editor" (новая вкладка);
   * вкладка редактора доступна через placeholderEditor и закрывается в Cleanup.
   */
  async openCaseInEditor(): Promise<void> {
    await this.click(this.infoTabLink);
    await this.waitFor(this.profileMenuButton);
    await this.waitFor(this.globalSpinner, 'hidden');
    await this.click(this.profileMenuButton);
    const opened = this.page
      .context()
      .waitForEvent('page', { timeout: switchData.slowResponseTimeoutMs });
    opened.catch(() => undefined);
    await this.click(this.getMenuItem(switchData.menu.openInEditor));
    this.placeholderEditorPage =
      await test.step(`Дождаться вкладки ECU Editor [профиль=${this.noConfigId}]`, () => opened);
    await this.checkUrl(
      this.placeholderEditor,
      new RegExp(`${switchData.routes.buildEditor(this.noConfigId)}$`),
    );
  }

  /**
   * Cleanup: закрывает вкладку ECU Editor кнопкой "Exit" (или закрывает вкладку, если кнопки нет).
   */
  async closePlaceholderEditor(): Promise<void> {
    const editor = this.placeholderEditorPage;
    this.placeholderEditorPage = undefined;
    if (!editor || editor.isClosed()) return;
    const exit = editor.locator('.ecu-editor-exit-menu__button');
    if (await exit.isVisible()) {
      const closed = editor.waitForEvent('close', { timeout: switchData.slowResponseTimeoutMs });
      closed.catch(() => undefined);
      await this.click(exit);
      const isClosed = await test.step(`Дождаться закрытия ECU Editor [кнопка=${'Exit'}]`, () =>
        closed.then(
          () => true,
          () => false,
        ));
      if (isClosed) return;
    }
    if (!editor.isClosed()) await editor.close();
  }

  /**
   * Cleanup: возвращает исходные конфигурации ECM и TCM через 3dot → "Switch configuration" → "Confirm",
   * если профиль кейса переключён, и проверяет их в API.
   */
  async restoreNoConfigOriginals(): Promise<void> {
    const original = this.noConfigOriginals;
    if (!original || this.noConfigProfileId === undefined) return;
    const id = this.noConfigId;
    const current = await this.readProfileConfigs(id);
    const isChanged = data.modules.some(
      (module) => this.readConfigId(current, module) !== this.readConfigId(original, module),
    );
    if (!isChanged) return;
    await this.openNoConfigStartPage();
    await this.openSwitchModal();
    for (const module of data.modules) {
      const name = (module === 'ECM' ? original.ecmConfigFile : original.tcmConfigFile)?.name;
      if (!name) throw new Error(`Нет исходной конфигурации ${module} профиля ${id}`);
      const row = this.getConfigRow(module, name);
      await this.click(row);
      await this.checkClass(row, switchData.checkedClass);
    }
    const response = await this.submitSwitch(id);
    await this.checkEqual(response.ok(), true, 'исходные конфигурации возвращены');
    await this.waitFor(this.switchModalSteps.first(), 'detached');
    const restored = await this.readProfileConfigs(id);
    for (const module of data.modules)
      await this.checkEqual(
        this.readConfigId(restored, module),
        this.readConfigId(original, module),
        `возвращённая конфигурация ${module} профиля кейса в API`,
      );
  }

  /**
   * Cleanup кейса: закрыть ECU Editor, вернуть исходные конфигурации, удалить профиль кейса.
   */
  async cleanUpNoConfigCase(): Promise<void> {
    if (!this.noConfigSessionReady) return;
    await cleanUpAll([
      () => this.closePlaceholderEditor(),
      () => this.restoreNoConfigOriginals(),
      () => this.deleteNoConfigProfiles(),
    ]);
    this.noConfigOriginals = undefined;
  }

  /**
   * Проверяет шаги 3 и 4: строка "No configuration" модуля до нажатия не выбрана, после — отмечена
   * галочкой и единственная выбрана в списке.
   * @param module ECM или TCM.
   * @param expectedResult Текст пункта Expected results.
   */
  async checkNoConfigSelection(module: ConfigModule, expectedResult: string): Promise<void> {
    const row = this.getNoConfigRow(module);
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
   * Сценарий AA-900503-001: 3dot блока "PROFILE CONFIGURATION" → "Switch configuration" → "No configuration"
   * для ECM и TCM → "Confirm"; поля блока показывают "No configuration", ECU Editor — плейсхолдер без карт.
   * @param fixtures Стартовая вкладка профиля кейса и текст пункта 6.1.
   */
  static async checkNoConfigShown({
    switchNoConfigPage: page,
    expectedResult,
  }: SwitchNoConfigFixtures): Promise<void> {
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

    // Шаги 3 и 4: "No configuration" в списках ECM и TCM.
    await page.checkNoConfigSelection('ECM', expected.ecmChecked);
    await page.checkNoConfigSelection('TCM', expected.tcmChecked);

    // Шаг 5: кнопка "Confirm".
    const response = await page.submitSwitch(page.noConfigId);
    await page.checkEqual(response.ok(), true, 'переключение принято стендом', expected.saved);
    await page.checkElementCount(page.switchModalSteps, 0, expected.saved);
    for (const module of data.modules) {
      await page.checkText(
        page.getConfigFieldPlaceholder(module),
        data.panelPlaceholder,
        expected.saved,
      );
      await page.checkElementCount(page.getConfigFieldBadge(module), 0, expected.saved);
      await page.checkElementCount(page.getConfigFieldName(module), 0, expected.saved);
    }
    const saved = await page.readProfileConfigs(page.noConfigId);
    for (const module of data.modules)
      await page.checkEqual(
        page.readConfigId(saved, module),
        null,
        `сохранённая конфигурация ${module} профиля кейса в API отсутствует`,
        expected.saved,
      );

    // Шаг 6: профиль кейса в ECU Editor.
    await page.openPlaceholderEditor();
    await page.checkElementCount(page.placeholderEditorHeaders, 0, expected.editor);
    await page.checkText(page.editorPlaceholder, data.editorPlaceholder, expectedResult);
  }
}
