import { test, type Download, type Locator, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_PROPRIETARY as data } from '../testdata/ecuProfileProprietary.js';
import { ConfigurationCreationPage } from './ConfigurationCreationPage.w2.w7.js';
import { EcuProfileCreationPage } from './EcuProfileCreationPage.w2.w7.js';

type ProprietaryFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileProprietaryFixtures.w7.js').test>[2]
>[0];

type FileKind = keyof typeof data.files;

type ProfileFolder = 'public' | 'draft';

type ConfigurationListBody = { records?: Array<{ id: number; name: string }> };

/**
 * Экранирует спецсимволы регулярного выражения в тексте.
 * @param text Исходный текст.
 * @returns Текст для вставки в регулярное выражение.
 */
function formatRegExpText(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @param flags Флаги регулярного выражения.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string, flags = ''): RegExp {
  return new RegExp(`^\\s*${formatRegExpText(text)}\\s*$`, flags);
}

/**
 * Формирует регулярное выражение подписи поля INFO с необязательным двоеточием.
 * @param label Подпись поля.
 * @returns Регулярное выражение подписи.
 */
function formatPairKey(label: string): RegExp {
  return new RegExp(`^\\s*${formatRegExpText(label)}:?\\s*$`);
}

/**
 * Визард "Add ECU Profile" с двумя не-OEM BIN-файлами (ECM+TCM), вкладка INFO созданного профиля,
 * ECU Editor в новой вкладке и подготовка кейса AA-900442-001 (TCM Extended-конфигурация, файлы).
 */
export class EcuProfileProprietaryPage extends EcuProfileCreationPage {
  /** Раздел "Configurations": визард "Add configuration" и таблица конфигураций. */
  readonly configurations: ConfigurationCreationPage;

  /** Скачанные файлы профиля-источника по модулю; наследники берут из них байты для загрузки. */
  protected readonly sourceFiles = new Map<FileKind, Download>();

  /** Вкладка ECU Editor; открывается пунктом "Open in Editor" меню 3dot вкладки INFO. */
  private editorTab: Page | undefined;

  /** Вход выполнен: без него уборка на стенде невозможна. */
  private sessionReady = false;

  /**
   * Связывает страницу кейса с браузерной страницей техника и страницей конфигураций.
   * @param page Браузерная страница теста.
   */
  constructor(page: ConstructorParameters<typeof EcuProfileCreationPage>[0]) {
    super(page);
    this.configurations = new ConfigurationCreationPage(page);
  }

  /**
   * Возвращает вкладку ECU Editor.
   * @returns Браузерная страница редактора.
   */
  get editorPage(): Page {
    if (!this.editorTab) throw new Error('ECU Editor не открыт');
    return this.editorTab;
  }

  /**
   * Находит блок загрузки файла шага "3. Upload binary files".
   * @param kind Тип файла: ECM или TCM.
   * @returns Локатор блока загрузки.
   */
  getUploadBlock(kind: FileKind): Locator {
    return this.activeStep.locator('app-ecu-profile-binary-file-upload').filter({
      has: this.page.locator('app-modal-body-title .title', {
        hasText: data.files[kind].uploadBlock,
      }),
    });
  }

  /**
   * Находит вариант "No" поля "Is this file OEM?" блока загрузки.
   * @param kind Тип файла: ECM или TCM.
   * @returns Локатор переключателя.
   */
  getOemNoRadio(kind: FileKind): Locator {
    return this.getUploadBlock(kind).locator('.oem app-radio').filter({ hasText: data.oemNo });
  }

  /**
   * Находит поле переключателя "Perform file corrections" блока загрузки.
   * @param kind Тип файла: ECM или TCM.
   * @returns Локатор поля чекбокса переключателя.
   */
  getCorrectionsSwitch(kind: FileKind): Locator {
    return this.getUploadBlock(kind).locator(
      'app-round-switch[formcontrolname="performFileCorrections"] input[type="checkbox"]',
    );
  }

  /**
   * Находит список конфигураций модуля шага "4. Select configuration".
   * @param kind Модуль: ECM или TCM.
   * @returns Локатор списка конфигураций.
   */
  getConfigurationList(kind: FileKind): Locator {
    return this.activeStep.locator('app-ecu-profile-map-configs .config').filter({
      has: this.page.locator('.head app-badge', { hasText: data.files[kind].badge }),
    });
  }

  /**
   * Находит Default-конфигурацию списка "ECM CONFIGURATION".
   * @returns Локатор пункта; выбранный пункт получает класс check.
   */
  get ecmDefaultConfiguration(): Locator {
    return this.getConfigurationList('ecm').locator('[test-id$="_default-config"]');
  }

  /**
   * Находит TCM Extended-конфигурацию кейса в списке "TCM CONFIGURATION".
   * @returns Локатор пункта; выбранный пункт получает класс check.
   */
  get tcmCaseConfiguration(): Locator {
    const name = this.page.locator('.list-item__config-name', {
      hasText: formatExactText(data.configurationName),
    });
    return this.getConfigurationList('tcm').locator('.list-item._config').filter({ has: name });
  }

  /**
   * Находит поле вкладки INFO профиля по подписи.
   * @param label Подпись поля.
   * @returns Локатор пары подпись–значение.
   */
  getInfoPair(label: string): Locator {
    return this.page.locator('app-pair').filter({
      has: this.page.locator('app-pair-key', { hasText: formatPairKey(label) }),
    });
  }

  /**
   * Находит строки поля "Profile type" вкладки INFO.
   * @returns Локатор строк типа профиля.
   */
  get profileTypeRows(): Locator {
    return this.getInfoPair(data.info.profileType).locator('.type-row');
  }

  /**
   * Находит строку поля "Profile type" с плашкой модуля.
   * @param kind Модуль: ECM или TCM.
   * @returns Локатор строки типа профиля.
   */
  getProfileTypeRow(kind: FileKind): Locator {
    return this.profileTypeRows.filter({
      has: this.page.locator('app-badge', { hasText: data.files[kind].badge }),
    });
  }

  /**
   * Находит значение поля типа конфигурации вкладки INFO.
   * @param label Подпись поля: "ECM configuration type" или "TCM configuration type".
   * @returns Локатор текста значения.
   */
  getConfigurationType(label: string): Locator {
    return this.getInfoPair(label).locator('app-pair-text-content');
  }

  /**
   * Находит кнопку 3dot на вкладке INFO профиля.
   * @returns Локатор иконки меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-icon');
  }

  /**
   * Находит заголовок страницы ECU Editor ("ecu editor"; заглавные буквы рисует CSS).
   * @returns Локатор заголовка.
   */
  get editorTitle(): Locator {
    return this.editorPage.locator('app-portal-title .single-title');
  }

  /**
   * Находит имя профиля в главном меню ECU Editor.
   * @returns Локатор имени профиля.
   */
  get editorProfileName(): Locator {
    return this.editorPage.locator('.ecu-editor-main-menu .ecu-profile-name');
  }

  /**
   * Находит плейсхолдер ECU Editor, пока мапа не выбрана.
   * @returns Локатор текста плейсхолдера.
   */
  get editorPlaceholder(): Locator {
    return this.editorPage.locator('p.invite');
  }

  /**
   * Находит строки TCM Extended-конфигурации кейса в таблице "Configurations".
   * @returns Локатор строк таблицы.
   */
  get configurationRows(): Locator {
    // Имя без продолжения: "…bmad-w2" не совпадает с "…bmad-w20" другого варианта.
    const name = new RegExp(`${formatRegExpText(data.configurationName)}(?![\\w-])`);
    return this.page.locator('app-table-body-row').filter({ hasText: name });
  }

  /**
   * Находит Cal ID кейса в списке шага привязки визарда "Add configuration".
   * @returns Локатор элемента списка; выбранный элемент получает класс selected.
   */
  get configurationCalIdItem(): Locator {
    return this.configurations.wizardStep.locator('app-link-cal-ids li').filter({
      has: this.page.locator('.calid-name-column', { hasText: formatExactText(data.calId) }),
    });
  }

  /**
   * Находит кнопку "Create" последнего шага визарда "Add configuration".
   * @returns Локатор кнопки.
   */
  get configurationCreateButton(): Locator {
    const footer = this.configurations.wizardStep.locator('app-modal-footer app-button');
    return footer.filter({ hasText: formatExactText('Create') });
  }

  /**
   * Находит переключатель шага "1. Select type and module" визарда "Add configuration".
   * @param suffix Суффикс test-id переключателя.
   * @returns Локатор переключателя.
   */
  getConfigurationRadio(suffix: 'type-extended' | 'module-tcm'): Locator {
    return this.configurations.wizardStep.locator(`app-radio[test-id$="_radio_${suffix}"]`);
  }

  /**
   * Нажимает app-button после задержки, в течение которой клик по только что показанной кнопке теряется.
   * @param locator Кнопка.
   */
  async clickSettledButton(locator: Locator): Promise<void> {
    await this.waitFor(locator);
    const shownAt = await this.page.evaluate(() => performance.now());
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction(({ start, ms }) => performance.now() - start >= ms, {
        start: shownAt,
        ms: data.buttonClickDelayMs,
      });
    });
    await this.click(locator);
  }

  /**
   * Нажимает "Next" визарда "Add configuration" и дожидается смены заголовка шага.
   */
  async openNextConfigurationStep(): Promise<void> {
    const title = this.configurations.wizardTitle;
    await this.waitFor(title);
    const current = ((await title.textContent()) ?? '').trim();
    await this.clickSettledButton(this.configurations.getFooterButton('_next'));
    await this.waitFor(title.filter({ hasNotText: formatExactText(current, 'i') }));
  }

  /**
   * Открывает таблицу "Configurations" и дожидается её списка и скрытия спиннера.
   */
  async openConfigurationList(): Promise<void> {
    const listed = this.configurations.trackListResponse(data.api.configurations);
    listed.catch(() => undefined);
    await this.openRoute(data.routes.configurations);
    await this.configurations.waitForListLoaded(data.api.configurations, listed);
  }

  /**
   * Читает идентификаторы конфигураций кейса этого варианта через API стенда в сессии техника.
   * @returns Идентификаторы конфигураций с именем кейса.
   */
  async readCaseConfigurationIds(): Promise<number[]> {
    const path = data.api.configurationLookup;
    const body = await test.step(`Прочитать список конфигураций [путь=${path}]`, async () => {
      return this.page.evaluate(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Список конфигураций: HTTP ${response.status}`);
        return (await response.json()) as ConfigurationListBody;
      }, path);
    });
    const records = body.records ?? [];
    const matching = records.filter((record) => record.name === data.configurationName);
    return matching.map((record) => record.id);
  }

  /**
   * Удаляет конфигурации кейса этого варианта: 3dot строки → "Delete" → "Delete" окна удаления.
   */
  async deleteCaseConfigurations(): Promise<void> {
    if (!this.sessionReady) return;
    const leftovers = await this.readCaseConfigurationIds();
    for (let index = 0; index < leftovers.length; index += 1) {
      await this.openConfigurationList();
      const row = this.configurationRows.first();
      await this.hover(row);
      await this.click(row.locator('app-context-menu .dropdown-icon'));
      await this.click(this.getMenuItem(data.options.delete));
      const deleted = this.startSlowResponseWait(
        data.api.configurations,
        (response) =>
          response.request().method() === 'DELETE' &&
          new URL(response.url()).pathname.startsWith(`${data.api.configurations}/`),
        data.deleteTimeoutMs,
      );
      await this.click(this.getModalButton('app-delete-modal', data.options.delete));
      const response = await deleted();
      await this.checkEqual(response.ok(), true, 'удаление конфигурации принято стендом');
    }
    const remaining = await this.readCaseConfigurationIds();
    await this.checkEqual(remaining.length, 0, 'конфигураций кейса после удаления');
  }

  /**
   * Создаёт TCM Extended-конфигурацию кейса из минимального CSV с привязкой к Cal ID кейса.
   */
  async createCaseConfiguration(): Promise<void> {
    const wizard = this.configurations;
    await this.openConfigurationList();
    await this.click(wizard.addConfigurationButton);
    await this.waitFor(wizard.wizardTitle);
    for (const suffix of ['type-extended', 'module-tcm'] as const) {
      await this.click(this.getConfigurationRadio(suffix).locator('label'));
      await this.checkClass(this.getConfigurationRadio(suffix).locator('.dot'), /\bchecked\b/);
    }
    await this.openNextConfigurationStep();

    const chooser = this.page.waitForEvent('filechooser', { timeout: data.listTimeoutMs });
    chooser.catch(() => undefined);
    const validated = this.startSlowResponseWait(
      data.api.validateCsv,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.validateCsv,
      data.fileTransferTimeoutMs,
    );
    await this.click(wizard.wizardStep.locator('app-file-uploader .file-uploader-container'));
    await test.step(`Выбрать файл в диалоге [файл=${data.csv.name}]`, async () => {
      const buffer = Buffer.from(data.csv.text);
      await (await chooser).setFiles({ name: data.csv.name, mimeType: 'text/csv', buffer });
    });
    const validation = await validated();
    await this.checkEqual(validation.ok(), true, 'проверка CSV конфигурации принята стендом');
    await this.openNextConfigurationStep();

    const nameInput = wizard.wizardStep.locator('input[formcontrolname="name"]');
    await this.fill(nameInput, data.configurationName);
    await this.checkValue(nameInput, data.configurationName);
    await this.openNextConfigurationStep();

    await this.click(this.configurationCalIdItem.locator('.data-list-item'));
    await this.checkClass(this.configurationCalIdItem, /\bselected\b/);
    await this.openNextConfigurationStep();
    await this.openNextConfigurationStep();

    const created = this.startSlowResponseWait(
      data.api.configurations,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.configurations,
      data.fileTransferTimeoutMs,
    );
    await this.clickSettledButton(this.configurationCreateButton);
    const response = await created();
    await this.checkEqual(response.ok(), true, 'создание конфигурации принято стендом');
    const infoRoute = new RegExp(`${data.routes.configurations}/\\d+/info`);
    await test.step(`Дождаться страницы конфигурации [путь=${infoRoute}]`, async () => {
      await this.page.waitForURL(infoRoute, { timeout: data.listTimeoutMs });
    });
  }

  /**
   * Скачивает файл блока "<KIND> CALIBRATION FILE" открытой вкладки файлов с паролем {{TEST_PASSWORD}}.
   * @param kind Тип файла: ECM или TCM.
   */
  async saveSourceFile(kind: FileKind): Promise<void> {
    const file = data.files[kind];
    const block = this.page.locator('app-panel-body').filter({
      has: this.page.locator('app-panel-header', { hasText: file.calibrationBlock }),
    });
    await this.click(block.locator('.download-link'));
    await this.fill(this.modalPasswordInput, data.testPassword, { sensitive: true });
    const download = await this.confirmDownload(
      data.api.passwordSecret,
      data.fileTransferTimeoutMs,
    );
    this.sourceFiles.set(kind, download);
    await this.waitFor(this.modalPasswordInput, 'hidden');
    await this.checkPattern(
      download.suggestedFilename(),
      new RegExp(`${formatRegExpText(file.name)}$`),
      `имя скачанного ${kind}-файла`,
    );
  }

  /**
   * Скачивает ECM- и TCM-файлы со вкладки "BINARIES & CONFIGURATIONS" профиля "AAT-REAL ECMTCM 1".
   */
  async saveSourceFiles(): Promise<void> {
    await this.restoreAccountPasswordMethod();
    const { profiles = [] } = await this.openFolder('public');
    const source = profiles.find((profile) => profile.name === data.sourceProfileName);
    if (!source) throw new Error(`Нет профиля ${data.sourceProfileName} в PUBLIC ${data.calId}`);
    await this.openRoute(`${data.routes.publicFolder}/profile/${source.id}/files`);
    await this.saveSourceFile('ecm');
    await this.saveSourceFile('tcm');
  }

  /**
   * Выбирает скачанный файл в блоке загрузки и дожидается проверки файла стендом и вопроса "Is this file OEM?".
   * @param kind Тип файла: ECM или TCM.
   */
  async selectBinaryFile(kind: FileKind): Promise<void> {
    const file = data.files[kind];
    const download = this.sourceFiles.get(kind);
    if (!download) throw new Error(`Файл ${file.name} не скачан`);
    const buffer = await readFile(await download.path());
    const chooser = this.page.waitForEvent('filechooser', { timeout: data.listTimeoutMs });
    chooser.catch(() => undefined);
    const validated = this.startSlowResponseWait(
      file.validatePath,
      (response) => new URL(response.url()).pathname === file.validatePath,
      data.fileTransferTimeoutMs,
    );
    await this.click(this.getUploadBlock(kind).locator('.file-uploader-container'));
    await test.step(`Выбрать файл в диалоге [файл=${file.name}]`, async () => {
      await (
        await chooser
      ).setFiles({ name: file.name, mimeType: 'application/octet-stream', buffer });
    });
    const response = await validated();
    await this.checkEqual(response.ok(), true, `проверка ${kind}-файла принята стендом`);
    await this.waitFor(this.getOemNoRadio(kind));
  }

  /**
   * Открывает визард "Add ECU Profile" Cal ID кейса, вводит имя профиля и загружает ECM- и TCM-файлы.
   */
  async openWizardOnUploadStep(): Promise<void> {
    await this.openPublicCalIdTable();
    await this.trackMapConfigs();
    await this.click(this.addProfileButton);
    await this.waitFor(this.activeTitle);
    await this.waitForMapConfigs();
    await this.click(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.stepTitles.name);
    const nameInput = this.activeStep.locator('input[formcontrolname="name"]');
    await this.fill(nameInput, data.profileName);
    await this.checkValue(nameInput, data.profileName);
    await this.click(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.stepTitles.upload);
    await this.selectBinaryFile('ecm');
    await this.selectBinaryFile('tcm');
  }

  /**
   * Удаляет профиль через 3dot → "Delete" на вкладке INFO и кнопку "Delete" окна "DELETE 1 ITEM".
   * @param folder Вкладка раздела ECU Profiles, в которой лежит профиль.
   * @param id Идентификатор профиля.
   */
  async deleteProfileFromInfo(folder: ProfileFolder, id: number): Promise<void> {
    const route = folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder;
    await this.openRoute(`${route}/profile/${id}/info`);
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(data.options.delete));
    await this.checkText(this.deleteModalTitle, data.deleteModalTitle);
    const deleted = this.startSlowResponseWait(
      data.api.deleteItems,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems,
      data.deleteTimeoutMs,
    );
    await this.click(this.getModalButton('app-delete-ecu-item-modal', data.options.delete));
    const response = await deleted();
    await this.checkEqual(response.ok(), true, 'удаление профиля принято стендом');
  }

  /**
   * Удаляет профили кейса этого варианта из PUBLIC и DRAFT корня Cal ID.
   */
  async deleteProprietaryProfiles(): Promise<void> {
    if (!this.sessionReady) return;
    for (const folder of ['public', 'draft'] as const) {
      const { profiles = [] } = await this.openFolder(folder);
      const leftovers = profiles.filter((profile) => profile.name === data.profileName);
      for (const profile of leftovers) await this.deleteProfileFromInfo(folder, profile.id);
    }
  }

  /**
   * Закрывает все вкладки ECU Editor, оставшиеся открытыми.
   */
  async closeEditorTabs(): Promise<void> {
    const editor = this.editorTab;
    this.editorTab = undefined;
    if (editor && !editor.isClosed()) {
      // Cleanup кейса: закрыть ECU Editor его кнопкой "Exit"; вкладка закрывается сама.
      const exitButton = editor.locator('.ecu-editor-exit-menu__button');
      const closed = editor.waitForEvent('close', { timeout: data.listTimeoutMs });
      closed.catch(() => undefined);
      await this.click(exitButton);
      await test.step(`Дождаться закрытия вкладки ECU Editor [путь=${data.routes.editor}]`, () =>
        closed);
    }
    for (const tab of this.page.context().pages()) {
      if (tab === this.page || tab.isClosed() || !tab.url().includes(data.routes.editor)) continue;
      await test.step(`Закрыть вкладку ECU Editor [путь=${new URL(tab.url()).pathname}]`, () =>
        tab.close());
    }
  }

  /**
   * Выбирает "Open in Editor" в открытом меню 3dot и дожидается загрузки ECU Editor в новой вкладке.
   * @param id Идентификатор профиля.
   */
  async openEditorFromMenu(id: number): Promise<void> {
    const opened = this.page.context().waitForEvent('page', { timeout: data.editorTimeoutMs });
    opened.catch(() => undefined);
    await this.click(this.getMenuItem(data.options.openInEditor));
    const editor = await test.step(`Дождаться вкладки ECU Editor [id=${id}]`, () => opened);
    this.editorTab = editor;
    const path = `${data.routes.editor}${id}`;
    await test.step(`Дождаться адреса ECU Editor [путь=${path}]`, async () => {
      await editor.waitForURL((url) => url.pathname === path, { timeout: data.editorTimeoutMs });
    });
    await test.step(`Дождаться имени профиля в редакторе [id=${id}]`, async () => {
      await this.editorProfileName.waitFor({ state: 'visible', timeout: data.editorTimeoutMs });
    });
  }

  /**
   * Читает положение имени профиля в окне ECU Editor и ширину окна.
   * @returns Левая и верхняя границы имени профиля и ширина окна в пикселях.
   */
  async readProfileNamePosition(): Promise<{ x: number; y: number; width: number }> {
    const name = this.editorProfileName;
    return test.step(`Прочитать положение имени профиля [локатор=${name}]`, async () => {
      const box = await name.boundingBox();
      if (!box) throw new Error('Имя профиля в ECU Editor не отображается');
      const width = await this.editorPage.evaluate(() => window.innerWidth);
      return { x: box.x, y: box.y, width };
    });
  }

  /**
   * Выполняет Preconditions: вход, уборка остатков, TCM Extended-конфигурация, скачанные файлы,
   * визард создания профиля на шаге "3. Upload binary files" с обоими файлами.
   */
  async prepareProprietaryCase(): Promise<void> {
    await this.logIn();
    this.sessionReady = true;
    await this.deleteProprietaryProfiles();
    await this.deleteCaseConfigurations();
    await this.createCaseConfiguration();
    await this.saveSourceFiles();
    await this.openWizardOnUploadStep();
  }

  /**
   * Выполняет Cleanup: закрывает редактор, удаляет профиль, конфигурацию и скачанные файлы.
   */
  async cleanUpProprietaryCase(): Promise<void> {
    // Профиль удаляется раньше конфигурации, которую он использует.
    await cleanUpAll([
      () => this.closeEditorTabs(),
      () => this.deleteProprietaryProfiles(),
      () => this.deleteCaseConfigurations(),
      () => this.deleteDownloadedFiles(),
    ]);
  }

  /**
   * Сценарий AA-900442-001: профиль из двух не-OEM файлов показывает две строки "Proprietary",
   * типы конфигураций Default/Extended и открывается в ECU Editor из меню INFO.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkProprietaryProfiles({
    proprietaryPage: page,
    expectedResult,
  }: ProprietaryFixtures): Promise<void> {
    const { expected, info } = data;

    // До выбора OEM переключатели выключены: включение после "No" — автоматическое.
    await page.checkCheckbox(page.getCorrectionsSwitch('ecm'), { not: true });
    await page.checkCheckbox(page.getCorrectionsSwitch('tcm'), { not: true });

    // Шаг 1: "No" для ECM.
    await page.click(page.getOemNoRadio('ecm').locator('label'));
    await page.checkClass(page.getOemNoRadio('ecm').locator('.dot'), /\bchecked\b/);
    await page.checkCheckbox(page.getCorrectionsSwitch('ecm'), {}, expected.ecmCorrections);

    // Шаг 2: "No" для TCM.
    await page.click(page.getOemNoRadio('tcm').locator('label'));
    await page.checkClass(page.getOemNoRadio('tcm').locator('.dot'), /\bchecked\b/);
    await page.checkCheckbox(page.getCorrectionsSwitch('tcm'), {}, expected.tcmCorrections);

    // Шаг 3: Next.
    await page.click(page.getActiveButton('Next'));
    await page.checkText(page.activeTitle, data.stepTitles.configuration);

    // Шаги 4–5: ECM Default и TCM Extended.
    await page.click(page.ecmDefaultConfiguration);
    await page.checkClass(page.ecmDefaultConfiguration, /\bcheck\b/);
    await page.click(page.tcmCaseConfiguration);
    await page.checkClass(page.tcmCaseConfiguration, /\bcheck\b/);

    // Шаги 6–7: Next до "5. Add details" и Next.
    await page.click(page.getActiveButton('Next'));
    await page.checkText(page.activeTitle, data.stepTitles.details);
    await page.click(page.getActiveButton('Next'));
    await page.checkText(page.activeTitle, data.stepTitles.createAs);

    // Шаг 8: выключить "Open in Editor"; иконка рисуется позже заголовка шага.
    await page.waitFor(page.openInEditorBox.locator('.icon'));
    if (await page.openInEditorBox.locator('.icon.checked').count())
      await page.click(page.openInEditorBox);
    await page.checkElementCount(page.openInEditorBox.locator('.icon.checked'), 0);

    // Шаг 9: Create.
    const created = page.startSlowResponseWait(
      data.api.createProfile,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.createProfile,
      data.fileTransferTimeoutMs,
    );
    await page.click(page.getActiveButton('Create'));
    const response = await created();
    await page.checkEqual(response.ok(), true, 'создание профиля принято стендом');
    const { id } = (await response.json()) as { id: number };
    await page.checkUrl(page.page, new RegExp(`${data.routes.draftFolder}/profile/${id}/info`));

    // 9.1: две строки "Proprietary" с плашками ECM и TCM.
    await page.checkElementCount(page.profileTypeRows, 2, expected.profileType);
    for (const kind of ['ecm', 'tcm'] as const) {
      const row = page.getProfileTypeRow(kind);
      await page.checkElementCount(row, 1, expected.profileType);
      await page.checkText(
        row.locator('app-ecu-profile-type'),
        info.proprietary,
        expected.profileType,
      );
    }

    // 9.2: типы конфигураций.
    await page.checkText(
      page.getConfigurationType(info.ecmConfigurationType),
      info.ecmConfiguration,
      expected.configurationTypes,
    );
    await page.checkText(
      page.getConfigurationType(info.tcmConfigurationType),
      info.tcmConfiguration,
      expected.configurationTypes,
    );

    // Шаг 10: 3dot на вкладке INFO.
    await page.click(page.profileMenuButton);
    await page.checkVisibility(page.getMenuItem(data.options.openInEditor), expected.menuOption);

    // Шаг 11: "Open in Editor".
    await page.openEditorFromMenu(id);
    await page.checkUrl(
      page.editorPage,
      new RegExp(`${data.routes.editor}${id}(\\?|$)`),
      {},
      expected.editorOpened,
    );
    await page.checkElementCount(page.editorTitle, 1, expected.editorOpened);
    await page.checkText(page.editorTitle, data.editor.titleSource, expected.editorOpened);
    const shownTitle = await test.step(`Прочитать заголовок редактора [id=${id}]`, async () => {
      return (await page.editorTitle.innerText()).trim();
    });
    await page.checkEqual(
      shownTitle,
      data.editor.title,
      'отображаемый заголовок редактора',
      expected.editorOpened,
    );
    await page.checkText(
      page.editorProfileName,
      formatExactText(data.profileName),
      expected.editorOpened,
    );
    const position = await page.readProfileNamePosition();
    await page.checkEqual(
      position.x > position.width / 2,
      true,
      `левая граница имени профиля ${position.x} правее середины окна ${position.width / 2}`,
      expected.editorOpened,
    );
    await page.checkBelow(
      position.y,
      data.editor.topAreaPx,
      'верхняя граница имени профиля',
      expected.editorOpened,
    );
    await page.checkText(
      page.editorPlaceholder,
      formatExactText(data.editor.placeholder),
      expectedResult,
    );
  }
}
