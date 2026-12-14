import { expect, test, type Locator, type Page, type Response } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { cleanUpAll } from '../testdata/cleanup.js';
import {
  type ConfigModule,
  SWITCH_EXTENDED_CONFIG as data,
} from '../testdata/switchExtendedConfig.js';
import { EcuProfileCreationPage } from './EcuProfileCreationPage.js';

type SwitchExtendedConfigFixtures = Parameters<
  Parameters<typeof import('../testdata/switchExtendedConfigFixtures.js').test>[2]
>[0];

/** Конфигурация модуля в ответе GET /api/ECUProfile/<id>. */
type ProfileConfig = { id: number; name: string; type: string } | null;

/** Конфигурации ECM и TCM профиля из ответа API. */
type ProfileConfigFields = { ecmConfigFile: ProfileConfig; tcmConfigFile: ProfileConfig };

/** Файл для поля загрузки конфигурации. */
type SampleFile = { name: string; mimeType: string; buffer: Buffer };

/** Конфигурация из списка GET /api/ecuMapConfigs. */
type ConfigRecord = { id: number; name: string };

/**
 * Вкладка "BINARIES & CONFIGURATIONS" черновой копии "AAT-REAL pub 5" техника A, меню 3dot блока
 * "PROFILE CONFIGURATION", окно "Switch configuration" и ECU Editor кейса AA-900499-001; Preconditions —
 * свои Extended-конфигурации ECM и TCM и черновая копия профиля; Cleanup — закрытие ECU Editor, возврат
 * исходных конфигураций и удаление данных кейса.
 */
export class SwitchExtendedConfigPage extends EcuProfileCreationPage {
  /** Идентификатор профиля кейса (черновой копии шаблона). */
  private caseProfileId: number | undefined;
  /** Идентификаторы созданных кейсом Extended-конфигураций по модулям. */
  private readonly configIds = new Map<ConfigModule, number>();
  /** Конфигурации профиля кейса до переключения (для Cleanup). */
  private originalConfigs: ProfileConfigFields | undefined;
  /** Вкладка ECU Editor, открытая на шаге 6. */
  private editorPage: Page | undefined;
  /** Файл sample_config.csv, скачанный из визарда "Add configuration". */
  private sampleFile: SampleFile | undefined;
  /** Время появления текущего шага визарда "Add configuration" по performance.now() браузера. */
  private configStepShownAt = 0;
  /** Признак входа техником A: без него Cleanup не выполняется. */
  private loggedIn = false;

  /**
   * Возвращает идентификатор профиля кейса.
   * @returns Идентификатор профиля.
   */
  get caseId(): number {
    if (this.caseProfileId === undefined)
      throw new Error(`Профиль "${data.profileName}" не создан`);
    return this.caseProfileId;
  }

  /**
   * Возвращает идентификатор созданной Extended-конфигурации модуля.
   * @param module ECM или TCM.
   * @returns Идентификатор конфигурации.
   */
  getConfigId(module: ConfigModule): number {
    const id = this.configIds.get(module);
    if (id === undefined) throw new Error(`Конфигурация кейса ${module} не создана`);
    return id;
  }

  /**
   * Возвращает вкладку ECU Editor, открытую на шаге 6.
   * @returns Страница ECU Editor.
   */
  get editor(): Page {
    if (!this.editorPage) throw new Error('ECU Editor не открыт');
    return this.editorPage;
  }

  /**
   * Находит кнопку 3dot на вкладке INFO профиля.
   * @returns Локатор иконки меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-icon');
  }

  /**
   * Находит содержимое вкладки "BINARIES & CONFIGURATIONS".
   * @returns Локатор контейнера вкладки.
   */
  get filesTab(): Locator {
    return this.page.locator('app-container.container-ecu-profile-files');
  }

  /**
   * Находит блок "PROFILE CONFIGURATION" вкладки "BINARIES & CONFIGURATIONS".
   * @returns Локатор блока.
   */
  get configPanel(): Locator {
    return this.filesTab.locator(':scope > app-panel').filter({
      has: this.page.locator('app-panel-header', { hasText: data.panelTitle }),
    });
  }

  /**
   * Находит кнопку 3dot блока "PROFILE CONFIGURATION".
   * @returns Локатор иконки меню блока.
   */
  get configPanelMenuButton(): Locator {
    return this.configPanel.locator('app-panel-action-bar app-context-menu .dropdown-icon');
  }

  /**
   * Находит поле конфигурации модуля в блоке "PROFILE CONFIGURATION".
   * @param module ECM или TCM.
   * @returns Локатор поля.
   */
  getConfigField(module: ConfigModule): Locator {
    return this.configPanel
      .locator('app-pair-group > app-pair')
      .filter({ hasText: data.fieldLabels[module] });
  }

  /**
   * Находит бейдж типа конфигурации в поле модуля.
   * @param module ECM или TCM.
   * @returns Локатор бейджа.
   */
  getConfigFieldBadge(module: ConfigModule): Locator {
    return this.getConfigField(module).locator('app-badge-config-type app-badge');
  }

  /**
   * Находит имя конфигурации в поле модуля.
   * @param module ECM или TCM.
   * @returns Локатор имени.
   */
  getConfigFieldName(module: ConfigModule): Locator {
    return this.getConfigField(module).locator('.truncated-text-inner');
  }

  /**
   * Находит отображаемый шаг окна "Switch configuration".
   * @returns Локатор шага окна.
   */
  get switchModal(): Locator {
    return this.page.locator(
      'app-switch-ecu-map-config-modal app-modal-wizard-step:not(.hidden-step)',
    );
  }

  /**
   * Находит все шаги окна "Switch configuration" (для ожидания его закрытия).
   * @returns Локатор шагов окна.
   */
  get switchModalSteps(): Locator {
    return this.page.locator('app-switch-ecu-map-config-modal app-modal-wizard-step');
  }

  /**
   * Находит заголовок окна "Switch configuration".
   * @returns Локатор заголовка.
   */
  get switchModalTitle(): Locator {
    return this.switchModal.locator('app-modal-title .title');
  }

  /**
   * Находит кнопку "Confirm" окна "Switch configuration".
   * @returns Локатор кнопки.
   */
  get confirmButton(): Locator {
    return this.switchModal
      .locator('app-modal-footer app-button')
      .filter({ hasText: data.buildExactPattern(data.buttons.confirm) });
  }

  /**
   * Находит список конфигураций модуля в окне "Switch configuration".
   * @param module ECM или TCM.
   * @returns Локатор списка.
   */
  getConfigList(module: ConfigModule): Locator {
    return this.switchModal.locator('app-ecu-profile-map-configs > .config').filter({
      has: this.page.locator('.head app-badge', { hasText: data.buildExactPattern(module) }),
    });
  }

  /**
   * Находит строку конфигурации в списке модуля по имени.
   * @param module ECM или TCM.
   * @param name Имя конфигурации.
   * @returns Локатор строки.
   */
  getConfigRow(module: ConfigModule, name: string): Locator {
    return this.getConfigList(module)
      .locator('.list-item._config')
      .filter({
        has: this.page.locator('.list-item__config-name', {
          hasText: data.buildExactPattern(name),
        }),
      });
  }

  /**
   * Находит выбранные строки списка конфигураций модуля.
   * @param module ECM или TCM.
   * @returns Локатор выбранных строк.
   */
  getCheckedRows(module: ConfigModule): Locator {
    return this.getConfigList(module).locator('.list-item.check');
  }

  /**
   * Находит заголовки деревьев карт ECU Editor из Expected result 6.1.
   * @returns Локаторы заголовков на вкладке ECU Editor.
   */
  get editorHeaders(): Locator[] {
    return data.editorHeaders.map((text) =>
      this.editor.locator('.nav-menu-header').filter({ hasText: text }),
    );
  }

  /**
   * Находит вкладку "INFO" открытого профиля.
   * @returns Локатор ссылки вкладки.
   */
  get infoTabLink(): Locator {
    return this.page.locator('a.tab[href$="/info"]');
  }

  /**
   * Находит отображаемый шаг визарда "Add configuration".
   * @returns Локатор шага.
   */
  get configStep(): Locator {
    return this.page.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит заголовок отображаемого шага визарда "Add configuration".
   * @returns Локатор заголовка шага.
   */
  get configStepTitle(): Locator {
    return this.configStep.locator('app-modal-title .title');
  }

  /**
   * Находит кнопку "Next" отображаемого шага визарда "Add configuration".
   * @returns Локатор кнопки.
   */
  get configNextButton(): Locator {
    return this.configStep.locator('app-modal-footer app-button[test-id$="_next"]');
  }

  /**
   * Находит переключатель шага "1. Select type and module" по суффиксу test-id.
   * @param suffix Суффикс test-id ("type-extended", "module-ecm", "module-tcm").
   * @returns Локатор метки переключателя.
   */
  getConfigRadio(suffix: string): Locator {
    return this.configStep.locator(`app-radio[test-id$="_radio_${suffix}"] label`);
  }

  /**
   * Находит строку Cal ID кейса на шаге "4. Link Cal IDs".
   * @returns Локатор строки Cal ID.
   */
  get configCalIdItem(): Locator {
    return this.configStep.locator('.data-list-item').filter({
      has: this.page.locator('.calid-name-column', {
        hasText: data.buildExactPattern(data.calId),
      }),
    });
  }

  /**
   * Находит видимый спиннер загрузки страницы.
   * @returns Локатор первого видимого спиннера.
   */
  get visibleSpinner(): Locator {
    return this.page.locator('.loading-spinner-container-new:visible').first();
  }

  /**
   * Находит глобальный спиннер загрузки приложения.
   * @returns Локатор спиннера.
   */
  get globalSpinner(): Locator {
    return this.page.locator('#scripts-loading-spinner-id .loading-spinner-container-new');
  }

  /**
   * Проверяет значение CSS-свойства элемента с настроенными повторами.
   * @param locator Локатор проверяемого элемента.
   * @param property Имя CSS-свойства.
   * @param expected Ожидаемое вычисленное значение.
   * @param expectedResult Текст поля expected для итогового шага.
   */
  checkCss(locator: Locator, property: string, expected: string, expectedResult?: string) {
    return this.verify(
      `Проверить CSS-свойство элемента [локатор=${locator}, свойство=${property}, ожидается=${expected}]`,
      () => expect(locator).toHaveCSS(property, expected),
      expectedResult,
    );
  }

  /**
   * Ставит ожидание ответа стенда заданного метода и пути.
   * @param method HTTP-метод.
   * @param path Точный путь API.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startApiWait(method: string, path: string): () => Promise<Response> {
    return this.startSlowResponseWait(
      path,
      (response) =>
        response.request().method() === method &&
        new URL(response.url()).pathname.toLowerCase() === path.toLowerCase(),
      data.slowResponseTimeoutMs,
    );
  }

  /**
   * Дожидается появления строки окна "Switch configuration": не-Default конфигурации подгружаются
   * через несколько секунд после открытия окна.
   * @param row Строка списка конфигураций.
   */
  async waitForConfigRow(row: Locator): Promise<void> {
    await test.step(`Дождаться строки конфигурации [локатор=${row}]`, () =>
      row.waitFor({ timeout: data.modalRowsTimeoutMs }));
  }

  /**
   * Дожидается задержки app-button после появления шага: более раннее нажатие стенд отбрасывает.
   * @param since Время performance.now() браузера, от которого отсчитывается задержка.
   */
  async waitForClickDelay(since: number): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction(
        ({ start, ms }) => performance.now() - start >= ms,
        { start: since, ms: data.buttonClickDelayMs },
        { timeout: data.slowResponseTimeoutMs },
      );
    });
  }

  /**
   * Запоминает момент появления шага визарда по часам браузера.
   */
  async recordConfigStepShown(): Promise<void> {
    this.configStepShownAt = await this.page.evaluate(() => performance.now());
  }

  /**
   * Нажимает кнопку шага визарда "Add configuration" после задержки и дожидается следующего шага.
   * @param button Кнопка шага.
   * @param nextTitle Заголовок следующего шага.
   */
  async submitConfigStep(button: Locator, nextTitle: RegExp): Promise<void> {
    await this.waitForClickDelay(this.configStepShownAt);
    await this.click(button);
    await this.checkText(this.configStepTitle, nextTitle);
    await this.recordConfigStepShown();
  }

  /**
   * Читает конфигурации профиля через API в сессии техника A.
   * @param id Идентификатор профиля.
   * @returns Конфигурации ECM и TCM профиля.
   */
  async readProfileConfigs(id: number): Promise<ProfileConfigFields> {
    const path = data.api.buildProfile(id);
    return test.step(`Прочитать конфигурации профиля [путь=${path}]`, async () => {
      const response = await this.page.request.get(
        new URL(path, data.readEnv('WEB_BASE_URL')).href,
      );
      if (!response.ok()) throw new Error(`GET ${path}: HTTP ${response.status()}`);
      const body = (await response.json()) as Partial<ProfileConfigFields>;
      return {
        ecmConfigFile: body.ecmConfigFile ?? null,
        tcmConfigFile: body.tcmConfigFile ?? null,
      };
    });
  }

  /**
   * Возвращает поле конфигурации модуля из конфигураций профиля.
   * @param configs Конфигурации профиля.
   * @param module ECM или TCM.
   * @returns Конфигурация модуля или null.
   */
  readModuleConfig(configs: ProfileConfigFields, module: ConfigModule): ProfileConfig {
    return module === 'ECM' ? configs.ecmConfigFile : configs.tcmConfigFile;
  }

  /**
   * Читает конфигурации техника A через API списка "Configurations".
   * @returns Конфигурации техника.
   */
  async readConfigs(): Promise<ConfigRecord[]> {
    const path = `${data.api.configs}?${data.api.configsQuery}`;
    return test.step(`Прочитать список конфигураций [путь=${path}]`, async () => {
      const response = await this.page.request.get(
        new URL(path, data.readEnv('WEB_BASE_URL')).href,
      );
      if (!response.ok()) throw new Error(`GET ${path}: HTTP ${response.status()}`);
      return ((await response.json()) as { records?: ConfigRecord[] }).records ?? [];
    });
  }

  /**
   * Открывает раздел "Configurations" и дожидается его списка и ухода спиннера.
   */
  async openConfigurations(): Promise<void> {
    const listed = this.startApiWait('GET', data.api.configs);
    await this.openRoute(data.routes.configurations);
    await listed();
    await this.waitFor(this.visibleSpinner, 'hidden');
  }

  /**
   * Скачивает sample_config.csv ссылкой "Sample file" шага загрузки (один раз за прогон).
   * Временный файл загрузки — без расширения, а поле принимает только .csv, поэтому файл
   * передаётся буфером с исходным именем.
   * @returns Файл для поля загрузки: имя, тип и содержимое.
   */
  async saveSampleFile(): Promise<SampleFile> {
    if (this.sampleFile) return this.sampleFile;
    const link = this.configStep.locator('.sample-config-link');
    const pending = this.page.waitForEvent('download', { timeout: data.slowResponseTimeoutMs });
    pending.catch(() => undefined);
    await this.click(link);
    const download =
      await test.step(`Дождаться скачивания файла [файл=${data.configWizard.sampleFileName}]`, () =>
        pending);
    await this.checkEqual(
      download.suggestedFilename(),
      data.configWizard.sampleFileName,
      'имя файла примера конфигурации',
    );
    const buffer = await readFile(await download.path());
    this.sampleFile = { name: data.configWizard.sampleFileName, mimeType: 'text/csv', buffer };
    return this.sampleFile;
  }

  /**
   * Создаёт Extended-конфигурацию модуля для Cal ID кейса через визард "Add configuration":
   * тип Extended и модуль → sample_config.csv → имя → Cal ID → "Next" → "Create".
   * @param module ECM или TCM.
   */
  async createExtendedConfig(module: ConfigModule): Promise<void> {
    const typeRadio = this.getConfigRadio(data.extendedTypeRadio);
    await this.openConfigurations();
    await this.click(this.page.locator('app-button-icon.filters-bar__button-add'));
    await this.waitFor(typeRadio);
    await this.recordConfigStepShown();
    await this.click(typeRadio);
    await this.click(this.getConfigRadio(`module-${module.toLowerCase()}`));
    await this.submitConfigStep(this.configNextButton, data.configWizard.titles.upload);
    const file = await this.saveSampleFile();
    const validated = this.startApiWait('POST', data.api.validateConfigFile);
    await test.step(`Выбрать файл конфигурации [файл=${data.configWizard.sampleFileName}]`, () =>
      this.configStep.locator('app-file-uploader input[type="file"]').setInputFiles(file));
    const validation = await validated();
    await this.checkEqual(validation.ok(), true, 'файл конфигурации принят стендом');
    await this.waitFor(this.configStep.locator('app-file-uploader app-single-file'));
    await this.submitConfigStep(this.configNextButton, data.configWizard.titles.name);
    await this.fill(
      this.configStep.locator('input[formcontrolname="name"]'),
      data.buildConfigName(module),
    );
    await this.submitConfigStep(this.configNextButton, data.configWizard.titles.calIds);
    await this.click(this.configCalIdItem);
    await this.waitFor(this.configCalIdItem.locator('.calid-icon-column img[src*="blue-tick"]'));
    await this.submitConfigStep(this.configNextButton, data.configWizard.titles.comments);
    await this.submitConfigStep(this.configNextButton, data.configWizard.titles.notes);
    const created = this.startApiWait('POST', data.api.configs);
    await this.waitForClickDelay(this.configStepShownAt);
    await this.click(
      this.configStep
        .locator('app-modal-footer app-button')
        .filter({ hasText: data.buildExactPattern(data.buttons.create) }),
    );
    const response = await created();
    await this.checkEqual(response.ok(), true, `конфигурация кейса ${module} создана`);
    const id = ((await response.json()) as { id: number }).id;
    this.configIds.set(module, id);
    await test.step(`Дождаться страницы конфигурации [путь=${data.routes.buildConfigInfo(id)}]`, () =>
      this.page.waitForURL((url) => url.pathname === data.routes.buildConfigInfo(id), {
        timeout: data.slowResponseTimeoutMs,
      }));
  }

  /**
   * Удаляет конфигурацию на её странице: 3dot → "Delete" → "Delete" в окне подтверждения.
   * @param id Идентификатор конфигурации.
   */
  async deleteConfig(id: number): Promise<void> {
    const loaded = this.startApiWait('GET', data.api.buildConfig(id));
    await this.openRoute(data.routes.buildConfigInfo(id));
    await loaded();
    await this.waitFor(this.visibleSpinner, 'hidden');
    await this.click(this.page.locator('app-context-menu .dropdown-icon').first());
    await this.click(this.getMenuItem(data.menu.delete));
    const deleted = this.startApiWait('DELETE', data.api.buildConfig(id));
    await this.click(this.getModalButton('app-delete-modal', data.buttons.delete));
    const response = await deleted();
    await this.checkEqual(response.ok(), true, `конфигурация ${id} удалена`);
  }

  /**
   * Удаляет Extended-конфигурации кейса этого варианта и повтора (найденные по точному имени).
   */
  async deleteCaseConfigs(): Promise<void> {
    if (!this.page.url().startsWith('http')) return;
    const names = data.modules.map(data.buildConfigName);
    const leftovers = (await this.readConfigs()).filter((item) => names.includes(item.name));
    for (const config of leftovers) await this.deleteConfig(config.id);
    this.configIds.clear();
  }

  /**
   * Удаляет профили кейса этого варианта и повтора из корня DRAFT Cal ID (копии ложатся туда).
   * Шаблон исключается по id.
   */
  async deleteExtendedCaseProfiles(): Promise<void> {
    if (!this.page.url().startsWith('http')) return;
    const { profiles = [] } = await this.openFolder('draft');
    const leftovers = profiles.filter(
      (item) => item.id !== data.templateProfileId && item.name === data.profileName,
    );
    for (const profile of leftovers)
      await this.deleteProfileRow(this.getProfileRowById(profile.id));
    this.caseProfileId = undefined;
  }

  /**
   * Создаёт профиль кейса — черновую копию "AAT-REAL pub 5" (id 38298): вкладка "INFO" шаблона → 3dot →
   * "Copy" без открытия редактора → "Create" → "OK". Шаблон открывается по id: другие варианты временно
   * переносят его в свои папки.
   */
  async copyTemplateProfile(): Promise<void> {
    const path = data.api.buildProfile(data.templateProfileId);
    const template = await test.step(`Прочитать шаблон профиля [путь=${path}]`, async () =>
      (await this.page.request.get(new URL(path, data.readEnv('WEB_BASE_URL')).href)).ok());
    if (!template) throw new Error(`Нет профиля ${data.templateProfileName} (${path})`);
    await this.openRoute(data.routes.buildProfileTab('public', data.templateProfileId, 'info'));
    const copyName = this.startApiWait('PUT', data.api.copyName);
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(data.menu.copy));
    await copyName();
    await this.fill(this.copyNameInput, data.profileName);
    await this.checkValue(this.copyNameInput, data.profileName);
    const checkedIcon = this.openInEditorCheckbox.locator('.icon.checked');
    await this.waitFor(this.openInEditorCheckbox.locator('.icon'));
    if (await checkedIcon.count()) await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(checkedIcon, 0);
    this.caseProfileId = await this.submitProfileCopy(data.profileName);
  }

  /**
   * Открывает вкладку "BINARIES & CONFIGURATIONS" профиля кейса в корне DRAFT и дожидается блока
   * "PROFILE CONFIGURATION".
   */
  async openStartPage(): Promise<void> {
    const loaded = this.startApiWait('GET', data.api.buildProfile(this.caseId));
    await this.openRoute(data.routes.buildProfileTab('draft', this.caseId, 'files'));
    await loaded();
    await this.waitFor(this.configPanel);
    await this.waitFor(this.globalSpinner, 'hidden');
  }

  /**
   * Выполняет Preconditions техника A: вход, уборка остатков кейса, Extended-конфигурации ECM и TCM,
   * черновая копия "AAT-REAL pub 5" на Default-конфигурациях и её стартовая вкладка.
   */
  async prepareExtendedCase(): Promise<void> {
    await this.logIn();
    this.loggedIn = true;
    // Профиль удаляется раньше конфигураций: используемую профилем конфигурацию удалить нельзя.
    await this.deleteExtendedCaseProfiles();
    await this.deleteCaseConfigs();
    for (const module of data.modules) await this.createExtendedConfig(module);
    await this.copyTemplateProfile();
    const original = await this.readProfileConfigs(this.caseId);
    this.originalConfigs = original;
    for (const module of data.modules)
      await this.checkEqual(
        this.readModuleConfig(original, module)?.type,
        data.originalConfigType,
        `профиль кейса до переключения на ${data.originalConfigType}-конфигурации ${module}`,
      );
    await this.openStartPage();
  }

  /**
   * Нажимает "Confirm" окна "Switch configuration" и дожидается ответа переключения.
   * @returns Ответ API "switchConfig".
   */
  async submitSwitch(): Promise<Response> {
    const switched = this.startApiWait('POST', data.api.buildSwitchConfig(this.caseId));
    await this.click(this.confirmButton);
    return switched();
  }

  /**
   * Открывает профиль кейса в ECU Editor: вкладка "INFO" → 3dot → "Open in Editor" (новая вкладка).
   */
  async openProfileInEditor(): Promise<void> {
    await this.click(this.infoTabLink);
    await this.waitFor(this.profileMenuButton);
    await this.waitFor(this.globalSpinner, 'hidden');
    await this.click(this.profileMenuButton);
    const opened = this.page
      .context()
      .waitForEvent('page', { timeout: data.slowResponseTimeoutMs });
    opened.catch(() => undefined);
    await this.click(this.getMenuItem(data.menu.openInEditor));
    this.editorPage = await test.step(`Дождаться вкладки ECU Editor [профиль=${this.caseId}]`, () =>
      opened);
    await this.checkUrl(this.editor, new RegExp(`${data.routes.buildEditor(this.caseId)}$`));
    const header = this.editor.locator('.nav-menu-header').first();
    await test.step(`Дождаться дерева карт ECU Editor [тайм-аут=${data.editorLoadTimeoutMs}]`, () =>
      header.waitFor({ timeout: data.editorLoadTimeoutMs }));
  }

  /**
   * Cleanup: закрывает ECU Editor кнопкой "Exit" (или закрывает вкладку, если кнопки нет).
   */
  async closeEditor(): Promise<void> {
    const editor = this.editorPage;
    this.editorPage = undefined;
    if (!editor || editor.isClosed()) return;
    const exit = editor.locator('.ecu-editor-exit-menu__button');
    if (await exit.isVisible()) {
      const closed = editor.waitForEvent('close', { timeout: data.slowResponseTimeoutMs });
      closed.catch(() => undefined);
      await this.click(exit);
      const isClosed =
        await test.step(`Дождаться закрытия ECU Editor [вкладка=${editor.url()}]`, () =>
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
   * если профиль кейса переключён.
   */
  async restoreOriginalConfigs(): Promise<void> {
    const original = this.originalConfigs;
    if (!original || this.caseProfileId === undefined) return;
    const current = await this.readProfileConfigs(this.caseId);
    const isChanged = data.modules.some(
      (module) =>
        this.readModuleConfig(current, module)?.id !== this.readModuleConfig(original, module)?.id,
    );
    if (!isChanged) return;
    await this.openStartPage();
    await this.click(this.configPanelMenuButton);
    await this.click(this.getMenuItem(data.menu.switchConfiguration));
    for (const module of data.modules) {
      const name = this.readModuleConfig(original, module)?.name;
      if (!name) throw new Error(`Нет исходной конфигурации ${module} профиля ${this.caseId}`);
      const row = this.getConfigRow(module, name);
      await this.waitForConfigRow(row);
      const rowClass = (await this.getAttribute(row, 'class')) ?? '';
      if (!data.checkedClass.test(rowClass)) await this.click(row);
      await this.checkClass(row, data.checkedClass);
    }
    const response = await this.submitSwitch();
    await this.checkEqual(response.ok(), true, 'исходные конфигурации возвращены');
    await this.waitFor(this.switchModalSteps.first(), 'detached');
  }

  /**
   * Cleanup кейса: закрыть ECU Editor, вернуть исходные конфигурации, удалить профиль и конфигурации кейса.
   */
  async cleanUpExtendedCase(): Promise<void> {
    if (!this.loggedIn) return;
    await cleanUpAll([
      () => this.closeEditor(),
      () => this.restoreOriginalConfigs(),
      () => this.deleteExtendedCaseProfiles(),
      () => this.deleteCaseConfigs(),
    ]);
    this.originalConfigs = undefined;
  }

  /**
   * Проверяет шаги 3 и 4: выбранная Extended-конфигурация модуля отмечена галочкой и единственная выбрана.
   * @param module ECM или TCM.
   * @param expectedResult Текст пункта Expected results.
   */
  async checkExtendedConfigSelection(module: ConfigModule, expectedResult: string): Promise<void> {
    const row = this.getConfigRow(module, data.buildConfigName(module));
    await this.waitForConfigRow(row);
    await this.click(row);
    await this.checkClass(row, data.checkedClass, expectedResult);
    await this.checkCss(row.locator('.check-icon'), 'opacity', data.tickOpacity, expectedResult);
    await this.checkElementCount(this.getCheckedRows(module), 1, expectedResult);
  }

  /**
   * Сценарий AA-900499-001: 3dot блока "PROFILE CONFIGURATION" → "Switch configuration" → Extended ECM и
   * TCM → "Confirm"; поля блока показывают Extended-конфигурации, ECU Editor — CUSTOM и стандартные карты.
   * @param fixtures Стартовая вкладка профиля кейса и текст пункта 6.1.
   */
  static async checkExtendedConfigShown({
    switchExtendedPage: page,
    expectedResult,
  }: SwitchExtendedConfigFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: кнопка 3dot блока "PROFILE CONFIGURATION".
    await page.click(page.configPanelMenuButton);
    await page.checkVisibility(page.getMenuItem(data.menu.switchConfiguration), expected.menu);

    // Шаг 2: опция "Switch configuration".
    await page.click(page.getMenuItem(data.menu.switchConfiguration));
    await page.checkVisibility(page.switchModal, expected.modal);
    await page.checkText(page.switchModalTitle, data.switchModalTitle, expected.modal);

    // Шаги 3 и 4: Extended-конфигурации в списках ECM и TCM.
    await page.checkExtendedConfigSelection('ECM', expected.ecmChecked);
    await page.checkExtendedConfigSelection('TCM', expected.tcmChecked);

    // Шаг 5: кнопка "Confirm".
    const response = await page.submitSwitch();
    await page.checkEqual(response.ok(), true, 'переключение принято стендом', expected.saved);
    await page.checkElementCount(page.switchModalSteps, 0, expected.saved);
    for (const module of data.modules) {
      await page.checkText(page.getConfigFieldBadge(module), data.badges.extended, expected.saved);
      await page.checkText(
        page.getConfigFieldName(module),
        data.buildExactPattern(data.buildConfigName(module)),
        expected.saved,
      );
    }
    const saved = await page.readProfileConfigs(page.caseId);
    for (const module of data.modules)
      await page.checkEqual(
        page.readModuleConfig(saved, module)?.id,
        page.getConfigId(module),
        `сохранённая конфигурация ${module} профиля кейса в API`,
        expected.saved,
      );

    // Шаг 6: профиль кейса в ECU Editor.
    await page.openProfileInEditor();
    await page.checkVisibility(page.editorHeaders, expectedResult);
  }
}
