import { expect, test, type Locator, type Page, type Response } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_NEW_SHARE as shareData } from '../testdata/ecuProfileNewShare.w7.js';
import { type ConfigModule, SWITCH_CUSTOM_CONFIG as data } from '../testdata/switchCustomConfig.js';
import { EcuProfileNewSharePage } from './EcuProfileNewSharePage.w2.w7.js';
import { SwitchCustomConfigCreator } from './SwitchCustomConfigCreator.w7.js';
import type { FilesTabSnapshot, ProfileConfigFields } from './SwitchCustomConfigRecipient.w7.js';

type SwitchCustomConfigFixtures = Parameters<
  Parameters<typeof import('../testdata/switchCustomConfigFixtures.w7.js').test>[2]
>[0];

/** Файл для поля загрузки конфигурации. */
type SampleFile = { name: string; mimeType: string; buffer: Buffer };

/** Конфигурация из списка GET /api/ecuMapConfigs. */
type ConfigRecord = { id: number; name: string };

/** Модули профиля в порядке списков окна "Switch configuration". */
const MODULES: ConfigModule[] = ['ECM', 'TCM'];

/**
 * Вкладка "BINARIES & CONFIGURATIONS" исходного ECU-профиля техника A, меню 3dot блока
 * "PROFILE CONFIGURATION", окно "Switch configuration" и ECU Editor; Preconditions — свои Custom-конфигурации
 * ECM и TCM, исходный public-профиль, его копия и шара технику B; Cleanup — возврат исходных конфигураций
 * и удаление данных кейса.
 */
export class SwitchCustomConfigPage extends EcuProfileNewSharePage {
  /** Исходный профиль и его копия в той же сессии техника A. */
  readonly creator: SwitchCustomConfigCreator;
  /** Идентификаторы созданных кейсом Custom-конфигураций по модулям. */
  private readonly configIds = new Map<ConfigModule, number>();
  /** Конфигурации исходного профиля до переключения (для Cleanup). */
  private originalConfigs: ProfileConfigFields | undefined;
  /** Блок "PROFILE CONFIGURATION" копии и её конфигурации до переключения. */
  private copySnapshot: FilesTabSnapshot | undefined;
  /** Вкладка расшаренного профиля у техника B до переключения. */
  private shareSnapshot: FilesTabSnapshot | undefined;
  /** Вкладка ECU Editor, открытая на шаге 6. */
  private editorPage: Page | undefined;
  /** Файл sample_config.csv, скачанный из визарда "Add configuration". */
  private sampleFile: SampleFile | undefined;
  /** Время появления текущего шага визарда "Add configuration" по performance.now() браузера. */
  private configStepShownAt = 0;

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param repeatIndex Номер повтора теста.
   */
  constructor(page: Page, repeatIndex: number) {
    super(page, repeatIndex);
    this.creator = new SwitchCustomConfigCreator(page);
  }

  /**
   * Возвращает идентификатор созданной Custom-конфигурации модуля.
   * @param module ECM или TCM.
   * @returns Идентификатор конфигурации.
   */
  getConfigId(module: ConfigModule): number {
    const id = this.configIds.get(module);
    if (id === undefined) throw new Error(`Custom-конфигурация ${module} не создана`);
    return id;
  }

  /**
   * Возвращает запомненное состояние копии профиля до переключения.
   * @returns Текст блока "PROFILE CONFIGURATION" и конфигурации копии.
   */
  get copyBefore(): FilesTabSnapshot {
    if (!this.copySnapshot) throw new Error('Состояние копии не запомнено');
    return this.copySnapshot;
  }

  /**
   * Возвращает запомненное состояние расшаренного профиля у техника B до переключения.
   * @returns Текст вкладки и конфигурации расшаренного профиля.
   */
  get shareBefore(): FilesTabSnapshot {
    if (!this.shareSnapshot) throw new Error('Состояние расшаренного профиля не запомнено');
    return this.shareSnapshot;
  }

  /**
   * Запоминает состояние расшаренного профиля у техника B до переключения и убеждается, что у шары
   * другие (не Custom) конфигурации: ECU Editor получателя показывает стандартные ECM/TCM MAPS.
   * @param snapshot Текст вкладки, конфигурации и заголовки ECU Editor расшаренного профиля.
   */
  async rememberShareBefore(snapshot: FilesTabSnapshot): Promise<void> {
    const headers = snapshot.editorHeaders ?? [];
    for (const pattern of [data.editorHeaders.ecm, data.editorHeaders.tcm])
      await this.checkEqual(
        headers.some((text) => pattern.test(text)),
        true,
        `заголовок ${pattern} в ECU Editor шары до переключения`,
      );
    for (const pattern of [data.editorHeaders.customEcm, data.editorHeaders.customTcm])
      await this.checkEqual(
        headers.some((text) => pattern.test(text)),
        false,
        `заголовок ${pattern} в ECU Editor шары до переключения`,
      );
    this.shareSnapshot = snapshot;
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
   * Находит иконку галочки строки списка конфигураций.
   * @param row Строка списка.
   * @returns Локатор иконки.
   */
  getRowTick(row: Locator): Locator {
    return row.locator('.check-icon');
  }

  /**
   * Находит заголовок дерева карт ECU Editor по тексту.
   * @param text Точный текст заголовка.
   * @returns Локатор заголовка на вкладке ECU Editor.
   */
  getEditorHeader(text: RegExp): Locator {
    return this.editor.locator('.nav-menu-header').filter({ hasText: text });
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
   * @param suffix Суффикс test-id ("type-custom", "module-ecm", "module-tcm").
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
   * Ставит ожидание успешного ответа стенда заданного метода и пути.
   * @param method HTTP-метод.
   * @param path Точный путь API.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startSlowApiWait(method: string, path: string): () => Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) =>
        response.request().method() === method &&
        new URL(response.url()).pathname.toLowerCase() === path.toLowerCase(),
      { timeout: data.slowResponseTimeoutMs },
    );
    pending.catch(() => undefined);
    return () => test.step(`Дождаться ответа стенда [путь=${path}]`, () => pending);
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
   * Читает профиль через API в сессии техника A.
   * @param id Идентификатор профиля.
   * @returns Конфигурации профиля.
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
    const listed = this.startSlowApiWait('GET', data.api.configs);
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
   * Создаёт конфигурацию модуля для Cal ID кейса через визард "Add configuration":
   * тип и модуль → sample_config.csv → имя → Cal ID → "Next" → "Create".
   * @param module ECM или TCM.
   * @param type Тип конфигурации: Custom (по умолчанию) или Extended.
   * @param name Имя конфигурации (по умолчанию — Custom-конфигурация кейса AA-900496).
   */
  async createCustomConfig(
    module: ConfigModule,
    type: 'custom' | 'extended' = 'custom',
    name: string = data.buildConfigName(module),
  ): Promise<void> {
    await this.openConfigurations();
    await this.click(this.page.locator('app-button-icon.filters-bar__button-add'));
    // Окно визарда на медленном стенде отрисовывается дольше стандартного ожидания элемента.
    await test.step(`Дождаться окна визарда конфигурации [тип=${type}]`, () =>
      expect(this.getConfigRadio(`type-${type}`)).toBeVisible({
        timeout: data.slowResponseTimeoutMs,
      }));
    await this.recordConfigStepShown();
    await this.click(this.getConfigRadio(`type-${type}`));
    await this.click(this.getConfigRadio(`module-${module.toLowerCase()}`));
    await this.submitConfigStep(this.configNextButton, data.configWizard.titles.upload);
    const file = await this.saveSampleFile();
    const validated = this.startSlowApiWait('POST', data.api.validateConfigFile);
    await test.step(`Выбрать файл конфигурации [файл=${data.configWizard.sampleFileName}]`, () =>
      this.configStep.locator('app-file-uploader input[type="file"]').setInputFiles(file));
    const validation = await validated();
    await this.checkEqual(validation.ok(), true, 'файл конфигурации принят стендом');
    await this.waitFor(this.configStep.locator('app-file-uploader app-single-file'));
    await this.submitConfigStep(this.configNextButton, data.configWizard.titles.name);
    await this.fill(this.configStep.locator('input[formcontrolname="name"]'), name);
    await this.submitConfigStep(this.configNextButton, data.configWizard.titles.calIds);
    await this.click(this.configCalIdItem);
    await this.waitFor(this.configCalIdItem.locator('.calid-icon-column img[src*="blue-tick"]'));
    await this.submitConfigStep(this.configNextButton, data.configWizard.titles.comments);
    await this.submitConfigStep(this.configNextButton, data.configWizard.titles.notes);
    const created = this.startSlowApiWait('POST', data.api.configs);
    await this.waitForClickDelay(this.configStepShownAt);
    await this.click(
      this.configStep
        .locator('app-modal-footer app-button')
        .filter({ hasText: data.buildExactPattern(data.buttons.create) }),
    );
    const response = await created();
    await this.checkEqual(response.ok(), true, `конфигурация ${module} (${type}) создана`);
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
    const loaded = this.startSlowApiWait('GET', data.api.buildConfig(id));
    await this.openRoute(data.routes.buildConfigInfo(id));
    await loaded();
    await this.waitFor(this.visibleSpinner, 'hidden');
    await this.click(this.page.locator('app-context-menu .dropdown-icon').first());
    await this.click(this.getMenuItem(data.menu.delete));
    const deleted = this.startSlowApiWait('DELETE', data.api.buildConfig(id));
    await this.click(this.getModalButton('app-delete-modal', data.buttons.delete));
    const response = await deleted();
    await this.checkEqual(response.ok(), true, `конфигурация ${id} удалена`);
  }

  /**
   * Удаляет Custom-конфигурации кейса этого варианта и повтора (найденные по точному имени).
   */
  async deleteCaseConfigs(): Promise<void> {
    if (!this.page.url().startsWith('http')) return;
    const names = MODULES.map((module) => data.buildConfigName(module));
    const leftovers = (await this.readConfigs()).filter((item) => names.includes(item.name));
    for (const config of leftovers) await this.deleteConfig(config.id);
    this.configIds.clear();
  }

  /**
   * Шарит исходный профиль технику B: вкладка "INFO" → 3dot → "Share with technician" → Email → "Next" →
   * Cal ID → "Next" → профиль выбран → "Next" → "Share" ("Add uses:" по умолчанию).
   */
  async submitSourceShare(): Promise<void> {
    await this.openProfileInfo(this.creator.caseId);
    await this.openShareWizard();
    await this.fillTechnicianEmail(this.recipientEmail);
    await this.waitFor(this.nextButton.and(this.page.locator(':not(.disabled)')));
    await this.submitNextStep('GET', shareData.api.availableCalIds);
    await this.click(this.getCalIdItem(data.calId));
    await this.submitNextStep('POST', shareData.api.availableProfiles);
    const row = this.getTreeProfile(data.sourceName);
    await this.scrollToRow(row);
    await this.checkClass(row, /(^|\s)_checked(\s|$)/);
    await this.submitNextStep('POST', shareData.api.uses);
    await this.submitShareCreation();
    await this.waitFor(this.wizard, 'detached');
  }

  /**
   * Открывает вкладку "BINARIES & CONFIGURATIONS" профиля техника A и дожидается блока "PROFILE CONFIGURATION".
   * @param folder PUBLIC или DRAFT.
   * @param id Идентификатор профиля.
   */
  async openFilesTab(folder: 'public' | 'draft', id: number): Promise<void> {
    const loaded = this.startSlowApiWait('GET', data.api.buildProfile(id));
    await this.openRoute(data.routes.buildProfileTab(folder, id, 'files'));
    await loaded();
    await this.waitFor(this.configPanel);
  }

  /**
   * Читает отображаемый текст блока "PROFILE CONFIGURATION".
   * @returns Текст блока.
   */
  async readConfigPanelText(): Promise<string> {
    const panel = this.configPanel;
    return test.step(`Прочитать блок конфигураций профиля [локатор=${panel}]`, async () =>
      (await panel.innerText()).trim());
  }

  /**
   * Запоминает конфигурации копии до переключения и убеждается, что это не Custom-конфигурации кейса.
   */
  async snapshotCopy(): Promise<void> {
    await this.openFilesTab('draft', this.creator.copyId);
    const text = await this.readConfigPanelText();
    const configs = await this.readProfileConfigs(this.creator.copyId);
    for (const module of MODULES)
      await this.checkPatternAbsent(
        text,
        new RegExp(data.buildConfigName(module).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
        `копия до переключения без Custom ${module} кейса`,
      );
    this.copySnapshot = { text, configs };
  }

  /**
   * Выполняет Preconditions техника A: вход, уборка остатков, Custom-конфигурации ECM и TCM,
   * исходный public-профиль, его черновая копия и шара технику B.
   */
  async prepareSourceWithCopyAndShare(): Promise<void> {
    this.recipientEmail = data.recipientEmail;
    await this.logIn();
    this.loggedIn = true;
    await this.creator.deleteCaseData();
    await this.deleteCaseConfigs();
    for (const module of MODULES) await this.createCustomConfig(module);
    await this.creator.copyTemplateProfile();
    await this.creator.publishToPublicRoot();
    this.originalConfigs = await this.readProfileConfigs(this.creator.caseId);
    for (const module of MODULES) {
      await this.checkEqual(
        this.readConfigId(this.originalConfigs, module) !== null,
        true,
        `у исходного профиля есть конфигурация ${module}`,
      );
      await this.checkEqual(
        this.readConfigId(this.originalConfigs, module) === this.getConfigId(module),
        false,
        `исходный профиль до переключения не на Custom ${module} кейса`,
      );
    }
    await this.creator.copySourceProfile();
    await this.submitSourceShare();
    await this.snapshotCopy();
  }

  /**
   * Возвращает идентификатор конфигурации модуля из полей профиля.
   * @param configs Конфигурации профиля.
   * @param module ECM или TCM.
   * @returns Идентификатор конфигурации или null.
   */
  readConfigId(configs: ProfileConfigFields, module: ConfigModule): number | null {
    return (module === 'ECM' ? configs.ecmConfigFile : configs.tcmConfigFile)?.id ?? null;
  }

  /**
   * Открывает стартовую страницу: вкладку "BINARIES & CONFIGURATIONS" исходного профиля.
   */
  async openStartPage(): Promise<void> {
    await this.openFilesTab('public', this.creator.caseId);
    await this.waitFor(this.globalSpinner, 'hidden');
  }

  /**
   * Открывает окно "Switch configuration" из меню 3dot блока "PROFILE CONFIGURATION".
   */
  async openSwitchModal(): Promise<void> {
    await this.click(this.configPanelMenuButton);
    await this.click(this.getMenuItem(data.menu.switchConfiguration));
    await this.waitFor(this.getConfigList('TCM').locator('.list-item').first());
  }

  /**
   * Запоминает выбранную строку списка модуля по её test-id.
   * @param module ECM или TCM.
   * @returns Локатор ранее выбранной строки.
   */
  async readCheckedRow(module: ConfigModule): Promise<Locator> {
    await this.checkElementCount(this.getCheckedRows(module), 1);
    const testId = await this.getAttribute(this.getCheckedRows(module), 'test-id', {
      required: true,
    });
    return this.getConfigList(module).locator(`[test-id="${testId}"]`);
  }

  /**
   * Нажимает "Confirm" окна "Switch configuration" и дожидается ответа переключения.
   * @param id Идентификатор профиля.
   * @returns Ответ API "switchConfig".
   */
  async submitSwitch(id: number): Promise<Response> {
    const switched = this.startSlowApiWait('POST', data.api.buildSwitchConfig(id));
    await this.click(this.confirmButton);
    return switched();
  }

  /**
   * Открывает исходный профиль в ECU Editor: вкладка "INFO" → 3dot → "Open in Editor" (новая вкладка).
   */
  async openSourceInEditor(): Promise<void> {
    await this.click(this.infoTabLink);
    await this.waitFor(this.profileMenuButton);
    await this.waitFor(this.globalSpinner, 'hidden');
    await this.click(this.profileMenuButton);
    const opened = this.page
      .context()
      .waitForEvent('page', { timeout: data.slowResponseTimeoutMs });
    opened.catch(() => undefined);
    await this.click(this.getMenuItem(data.menu.openInEditor));
    this.editorPage =
      await test.step(`Дождаться вкладки ECU Editor [профиль=${this.creator.caseId}]`, () =>
        opened);
    await this.checkUrl(
      this.editor,
      new RegExp(`${data.routes.buildEditor(this.creator.caseId)}$`),
    );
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
   * если исходный профиль переключён.
   */
  async restoreOriginalConfigs(): Promise<void> {
    const original = this.originalConfigs;
    if (!original) return;
    const id = this.creator.caseId;
    const current = await this.readProfileConfigs(id);
    const changed = MODULES.some(
      (module) => this.readConfigId(current, module) !== this.readConfigId(original, module),
    );
    if (!changed) return;
    await this.openStartPage();
    await this.openSwitchModal();
    for (const module of MODULES) {
      const name = (module === 'ECM' ? original.ecmConfigFile : original.tcmConfigFile)?.name;
      if (!name) throw new Error(`Нет исходной конфигурации ${module} профиля ${id}`);
      const row = this.getConfigRow(module, name);
      await this.click(row);
      await this.checkClass(row, data.checkedClass);
    }
    const response = await this.submitSwitch(id);
    await this.checkEqual(response.ok(), true, 'исходные конфигурации возвращены');
    await this.waitFor(this.switchModalSteps.first(), 'detached');
  }

  /**
   * Cleanup кейса: закрыть ECU Editor, вернуть исходные конфигурации, удалить профили и конфигурации кейса.
   */
  async cleanUpSwitchCase(): Promise<void> {
    if (!this.loggedIn) return;
    await cleanUpAll([
      () => this.closeEditor(),
      () => this.restoreOriginalConfigs(),
      () => this.creator.deleteCaseData(),
      () => this.deleteCaseConfigs(),
    ]);
  }

  /**
   * Проверяет шаги 3 и 4: выбор Custom-конфигурации модуля ставит галочку на ней и снимает с предыдущей.
   * @param module ECM или TCM.
   * @param expectedResult Текст пункта Expected results.
   */
  async checkCustomConfigSelection(module: ConfigModule, expectedResult: string): Promise<void> {
    const previous = await this.readCheckedRow(module);
    const custom = this.getConfigRow(module, data.buildConfigName(module));
    await this.click(custom);
    await this.checkClass(custom, data.checkedClass, expectedResult);
    await this.checkCss(this.getRowTick(custom), 'opacity', data.tickOpacity.shown, expectedResult);
    await this.checkClass(previous, data.uncheckedClass, expectedResult);
    await this.checkCss(
      this.getRowTick(previous),
      'opacity',
      data.tickOpacity.hidden,
      expectedResult,
    );
    await this.checkElementCount(this.getCheckedRows(module), 1, expectedResult);
  }

  /**
   * Сценарий AA-900496-001: 3dot блока "PROFILE CONFIGURATION" → "Switch configuration" → Custom ECM и TCM →
   * "Confirm"; ECU Editor исходного профиля показывает только CUSTOM MAPS; копия и шара не изменились.
   * @param fixtures Стартовая вкладка исходного профиля, сессия техника B и текст пункта 8.1.
   */
  static async checkCustomConfigSaved({
    switchConfigPage: page,
    switchConfigRecipient: recipient,
    expectedResult,
  }: SwitchCustomConfigFixtures): Promise<void> {
    const { expected } = data;
    const sourceId = page.creator.caseId;

    // Шаг 1: кнопка 3dot блока "PROFILE CONFIGURATION".
    await page.click(page.configPanelMenuButton);
    await page.checkVisibility(page.getMenuItem(data.menu.switchConfiguration), expected.menu);

    // Шаг 2: опция "Switch configuration".
    await page.click(page.getMenuItem(data.menu.switchConfiguration));
    await page.checkVisibility(page.switchModal, expected.modal);
    await page.checkText(page.switchModalTitle, data.switchModalTitle, expected.modal);
    await page.waitFor(page.getConfigList('TCM').locator('.list-item').first());

    // Шаги 3 и 4: Custom-конфигурации в списках "ECM CONFIGURATION" и "TCM CONFIGURATION".
    await page.checkCustomConfigSelection('ECM', expected.ecmChecked);
    await page.checkCustomConfigSelection('TCM', expected.tcmChecked);

    // Шаг 5: кнопка "Confirm".
    const response = await page.submitSwitch(sourceId);
    await page.checkEqual(response.ok(), true, 'переключение принято стендом', expected.saved);
    await page.checkElementCount(page.switchModalSteps, 0, expected.saved);
    for (const module of MODULES) {
      await page.checkText(page.getConfigFieldBadge(module), data.badges.custom, expected.saved);
      await page.checkText(
        page.getConfigFieldName(module),
        data.buildExactPattern(data.buildConfigName(module)),
        expected.saved,
      );
    }
    const saved = await page.readProfileConfigs(sourceId);
    for (const module of MODULES)
      await page.checkEqual(
        page.readConfigId(saved, module),
        page.getConfigId(module),
        `сохранённая конфигурация ${module} исходного профиля в API`,
        expected.saved,
      );

    // Шаг 6: исходный профиль в ECU Editor.
    await page.openSourceInEditor();
    await page.checkVisibility(page.getEditorHeader(data.editorHeaders.customEcm), expected.editor);
    await page.checkVisibility(page.getEditorHeader(data.editorHeaders.customTcm), expected.editor);
    await page.checkElementCount(page.getEditorHeader(data.editorHeaders.ecm), 0, expected.editor);
    await page.checkElementCount(page.getEditorHeader(data.editorHeaders.tcm), 0, expected.editor);

    // Шаг 7: вкладка "BINARIES & CONFIGURATIONS" копии профиля.
    await page.openFilesTab('draft', page.creator.copyId);
    await page.checkEqual(
      await page.readConfigPanelText(),
      page.copyBefore.text,
      'блок "PROFILE CONFIGURATION" копии до и после переключения',
      expected.copyUnchanged,
    );
    await page.checkDeepEqual(
      await page.readProfileConfigs(page.creator.copyId),
      page.copyBefore.configs,
      'конфигурации копии в API до и после переключения',
      expected.copyUnchanged,
    );

    // Шаг 8: вкладка "BINARIES & CONFIGURATIONS" расшаренного профиля (у техника B).
    await recipient.openSharedFilesTab();
    await recipient.checkEqual(
      await recipient.readFilesTabText(),
      page.shareBefore.text,
      'вкладка расшаренного профиля до и после переключения',
      expected.shareUnchanged,
    );
    // Блока конфигураций на вкладке получателя нет: тип текущих конфигураций шары виден по заголовкам
    // деревьев карт её ECU Editor (стандартные "ECM MAPS"/"TCM MAPS" до переключения, проверено в фикстуре).
    await recipient.checkDeepEqual(
      await recipient.readEditorHeaders(),
      page.shareBefore.editorHeaders,
      'заголовки карт ECU Editor расшаренного профиля до и после переключения',
      expected.shareUnchanged,
    );
    await recipient.checkDeepEqual(
      await recipient.readConfigFields(),
      page.shareBefore.configs,
      'конфигурации расшаренного профиля в API до и после переключения',
      expectedResult,
    );
  }
}
