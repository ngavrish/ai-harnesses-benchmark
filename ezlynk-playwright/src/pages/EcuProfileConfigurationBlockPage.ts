import { test, type Download, type Locator, type Response } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { cleanUpAll } from '../testdata/cleanup.js';
import {
  type ConfigModule,
  type FileKey,
  type ProfileKey,
  ECU_PROFILE_CONFIGURATION_BLOCK as data,
} from '../testdata/ecuProfileConfigurationBlock.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.js';

type ConfigurationBlockFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileConfigurationBlockFixtures.js').test>[2]
>[0];

type ProfileFolder = 'public' | 'draft';

type ConfigFile = { name: string; type: string } | null;

type ProfileBody = { ecmConfigFile?: ConfigFile; tcmConfigFile?: ConfigFile };

type FolderListBody = { profiles?: Array<{ id: number; name: string }> };

type CreatedProfile = { id: number; folder: ProfileFolder; calId: string };

type MapConfigsWindow = { aa900347MapConfigs?: Promise<boolean> };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Вкладка "BINARIES & CONFIGURATIONS" ECU-профилей техника A и блок "PROFILE CONFIGURATION" (кейс
 * AA-900347-001). Preconditions — BIN-файлы, скачанные с общих профилей стенда, и 5 профилей кейса,
 * созданных визардом "Create ECU Profile"; Cleanup — закрытие дропдауна и удаление профилей прогона.
 */
export class EcuProfileConfigurationBlockPage extends EcuProfileBinaryDownloadPage {
  /** Содержимое скачанных BIN-файлов по ключу файла кейса. */
  private readonly fileBuffers = new Map<FileKey, Buffer>();

  /** Созданные профили кейса. */
  private readonly created = new Map<ProfileKey, CreatedProfile>();

  /** Вход выполнен: без него уборка на стенде невозможна. */
  private signedIn = false;

  /**
   * Находит блок "PROFILE CONFIGURATION" на вкладке "BINARIES & CONFIGURATIONS".
   * @returns Локатор блока.
   */
  get configPanel(): Locator {
    return this.page.locator('app-panel').filter({
      has: this.page.locator('app-panel-header', { hasText: data.panelTitle }),
    });
  }

  /**
   * Находит кнопку 3dot блока "PROFILE CONFIGURATION".
   * @returns Локатор кнопки.
   */
  get configPanelMenuButton(): Locator {
    return this.configPanel.locator('app-panel-action-bar app-context-menu .dropdown-icon');
  }

  /**
   * Находит блок "ECM CALIBRATION FILE" (признак отрисованной вкладки "BINARIES & CONFIGURATIONS").
   * @returns Локатор блока.
   */
  get ecmFileBlock(): Locator {
    return this.getCalibrationBlock('ECM');
  }

  /**
   * Находит блок "ECM/TCM CALIBRATION FILE" вкладки "BINARIES & CONFIGURATIONS".
   * @param module ECM или TCM.
   * @returns Локатор блока.
   */
  getCalibrationBlock(module: ConfigModule): Locator {
    return this.page.locator('app-panel-body').filter({
      has: this.page.locator('app-panel-header', { hasText: data.calibrationBlocks[module] }),
    });
  }

  /**
   * Находит поле "ECM configuration" или "TCM configuration" блока "PROFILE CONFIGURATION".
   * @param module ECM или TCM.
   * @returns Локатор поля.
   */
  getConfigField(module: ConfigModule): Locator {
    return this.configPanel.locator('app-panel-body > app-pair-group > app-pair').filter({
      has: this.page.locator(':scope > app-pair-key > span', { hasText: data.fieldLabels[module] }),
    });
  }

  /**
   * Находит подпись поля конфигурации модуля.
   * @param module ECM или TCM.
   * @returns Локатор подписи.
   */
  getConfigFieldLabel(module: ConfigModule): Locator {
    return this.getConfigField(module).locator(':scope > app-pair-key > span');
  }

  /**
   * Находит плашку типа конфигурации в поле модуля.
   * @param module ECM или TCM.
   * @returns Локатор плашки.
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
   * Находит текст-заглушку поля модуля без конфигурации.
   * @param module ECM или TCM.
   * @returns Локатор заглушки.
   */
  getConfigFieldPlaceholder(module: ConfigModule): Locator {
    return this.getConfigField(module).locator('.placeholder-text');
  }

  /**
   * Находит пункт открытого контекстного меню по тексту.
   * @param text Текст пункта.
   * @returns Локатор пункта.
   */
  getMenuItem(text: string): Locator {
    return this.page.locator('app-context-menu-item').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит видимый шаг визарда создания профиля.
   * @returns Локатор активного шага.
   */
  get creationStep(): Locator {
    return this.page.locator(
      'app-create-ecu-profile-wizard-modal app-modal-wizard-step:not(.hidden-step)',
    );
  }

  /**
   * Находит кнопку видимого шага визарда создания по тексту.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  getCreationButton(text: string): Locator {
    return this.creationStep.locator('app-button').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит блок загрузки "ECM/TCM BINARY FILE" шага 3 визарда.
   * @param module ECM или TCM.
   * @returns Локатор блока.
   */
  getUploadBlock(module: ConfigModule): Locator {
    return this.creationStep.locator('app-ecu-profile-binary-file-upload').filter({
      has: this.page.locator('app-modal-body-title .title', { hasText: data.uploadBlocks[module] }),
    });
  }

  /**
   * Возвращает созданный профиль кейса.
   * @param key Ключ профиля кейса.
   * @returns Идентификатор, вкладка и Cal ID профиля.
   */
  getCreated(key: ProfileKey): CreatedProfile {
    const profile = this.created.get(key);
    if (!profile) throw new Error(`Профиль "${data.buildProfileName(key)}" не создан`);
    return profile;
  }

  /**
   * Ставит ожидание HTTP-ответа заданного метода и пути до действия, которое его вызывает.
   * @param method HTTP-метод.
   * @param path Точный путь API.
   * @param timeout Сколько ждать ответа.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startApiWait(
    method: string,
    path: string,
    timeout: number = data.apiTimeoutMs,
  ): () => Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) =>
        response.request().method() === method && new URL(response.url()).pathname === path,
      { timeout },
    );
    pending.catch(() => undefined);
    return () => test.step(`Дождаться HTTP-ответа [метод=${method}, путь=${path}]`, () => pending);
  }

  /**
   * Нажимает "Confirm" окна скачивания и дожидается проверки пароля и начала скачивания
   * (на стенде бывает дольше 15 с).
   * @param secretPath Путь API проверки пароля.
   * @param downloadTimeoutMs Сколько ждать проверки пароля и скачивания.
   * @returns Скачивание, начатое после подтверждения.
   */
  override async confirmDownload(
    secretPath: string,
    downloadTimeoutMs: number = data.fileTransferTimeoutMs,
  ): Promise<Download> {
    const pendingDownload = this.page.waitForEvent('download', { timeout: downloadTimeoutMs });
    pendingDownload.catch(() => undefined);
    const confirmed = this.startApiWait('POST', secretPath, downloadTimeoutMs);
    await this.click(this.modalConfirmButton);
    const response = await confirmed();
    await this.checkEqual(response.ok(), true, 'пароль скачивания принят стендом');
    const download = await test.step(`Дождаться скачивания BIN-файла [путь=${secretPath}]`, () =>
      pendingDownload);
    this.downloads.push(download);
    return download;
  }

  /**
   * Читает данные профиля через API стенда в сессии техника.
   * @param id Идентификатор профиля.
   * @returns Тело ответа профиля.
   */
  async readProfile(id: number): Promise<ProfileBody> {
    const path = data.api.buildProfile(id);
    return test.step(`Прочитать профиль [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Профиль: HTTP ${response.status}`);
        return (await response.json()) as ProfileBody;
      }, path));
  }

  /**
   * Читает полный список корня Cal ID через API стенда в сессии техника.
   * @param folder Вкладка раздела ECU Profiles.
   * @param calId Cal ID.
   * @returns Тело ответа списка.
   */
  async readList(folder: ProfileFolder, calId: string): Promise<FolderListBody> {
    const path = data.api.buildList(folder, calId);
    return test.step(`Прочитать список корня Cal ID [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Список папки: HTTP ${response.status}`);
        return (await response.json()) as FolderListBody;
      }, path));
  }

  /**
   * Открывает вкладку "BINARIES & CONFIGURATIONS" профиля и дожидается его данных и блока BIN-файла;
   * стенд иногда уводит первый переход после входа на другую страницу — тогда переход повторяется.
   * @param folder Вкладка раздела ECU Profiles.
   * @param calId Cal ID профиля.
   * @param id Идентификатор профиля.
   */
  async openFilesTab(folder: ProfileFolder, calId: string, id: number): Promise<void> {
    const route = data.routes.buildProfileTab(folder, calId, id, 'files');
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const loaded = this.startApiWait('GET', data.api.buildProfile(id));
      await this.openRoute(route);
      await loaded();
      if (new URL(this.page.url()).pathname === route) break;
    }
    await this.checkUrl(this.page, new RegExp(`${route}$`));
    await test.step(`Дождаться блока BIN-файла [профиль=${id}]`, () =>
      this.ecmFileBlock.waitFor({ timeout: data.apiTimeoutMs }));
  }

  /**
   * Открывает вкладку "BINARIES & CONFIGURATIONS" профиля кейса.
   * @param key Ключ профиля кейса.
   */
  async openCaseFilesTab(key: ProfileKey): Promise<void> {
    const { folder, calId, id } = this.getCreated(key);
    await this.openFilesTab(folder, calId, id);
  }

  /**
   * Скачивает BIN-файлы кейса с общих профилей стенда (только чтение) и запоминает их содержимое.
   */
  async saveSourceFiles(): Promise<void> {
    await this.restoreAccountPasswordMethod();
    for (const key of Object.keys(data.files) as FileKey[]) {
      const file = data.files[key];
      await this.openFilesTab('public', file.calId, file.profileId);
      await this.click(this.getCalibrationBlock(file.module).locator('.download-link'));
      await this.fill(this.modalPasswordInput, data.downloadPassword, { sensitive: true });
      const download = await this.confirmDownload(data.api.passwordSecret);
      this.fileBuffers.set(key, await readFile(await download.path()));
    }
  }

  /**
   * Подключает в странице ожидание загрузки конфигураций Cal ID: шаг 1 визарда игнорирует "Next",
   * пока тело ответа myEcuMapConfigs не прочитано.
   * @param calId Cal ID визарда.
   */
  async trackMapConfigs(calId: string): Promise<void> {
    const path = data.api.buildMapConfigs(calId);
    await test.step(`Выполнить отслеживание загрузки конфигураций [путь=${path}]`, () =>
      this.page.evaluate((resource) => {
        (window as MapConfigsWindow).aa900347MapConfigs = new Promise<boolean>((resolve) => {
          new PerformanceObserver((list, observer) => {
            if (list.getEntries().some((entry) => entry.name.includes(resource))) {
              observer.disconnect();
              resolve(true);
            }
          }).observe({ type: 'resource', buffered: true });
        });
      }, path));
  }

  /**
   * Нажимает кнопку видимого шага визарда и дожидается следующего шага; клик, отброшенный стендом
   * (до готовности шага или в задержке app-button), повторяется.
   * @param button Текст кнопки.
   * @param nextTitle Заголовок следующего шага.
   */
  async submitCreationStep(button: string, nextTitle: RegExp): Promise<void> {
    const title = this.page
      .locator('app-create-ecu-profile-wizard-modal app-modal-wizard-step:not(.hidden-step)')
      .locator('app-modal-title .title')
      .filter({ hasText: nextTitle });
    for (let attempt = 1; attempt <= data.stepClickAttempts; attempt += 1) {
      await this.click(this.getCreationButton(button));
      const isShown =
        await test.step(`Дождаться шага визарда [шаг=${nextTitle}, попытка=${attempt}]`, () =>
          title.waitFor({ timeout: data.stepWaitMs }).then(
            () => true,
            () => false,
          ));
      if (isShown) return;
    }
    await this.checkVisibility(title);
  }

  /**
   * Загружает BIN-файл в блок шага 3 и отвечает на "Is this file OEM?".
   * @param key Ключ файла кейса.
   * @param isOem Ответ "Yes" (true) или "No".
   */
  async selectBinaryFile(key: FileKey, isOem: boolean): Promise<void> {
    const file = data.files[key];
    const buffer = this.fileBuffers.get(key);
    if (!buffer) throw new Error(`Файл ${file.name} не скачан`);
    const block = this.getUploadBlock(file.module);
    const input = block.locator('input[type="file"]');
    await this.waitFor(input, 'attached');
    await test.step(`Выбрать файл в блоке загрузки [файл=${file.name}]`, () =>
      input.setInputFiles({ name: file.name, mimeType: 'application/octet-stream', buffer }));
    const answer = block
      .locator('.oem app-radio')
      .filter({ hasText: isOem ? data.oemAnswers.yes : data.oemAnswers.no });
    await test.step(`Дождаться проверки файла стендом [файл=${file.name}]`, () =>
      answer.waitFor({ timeout: data.fileTransferTimeoutMs }));
    await this.click(answer.locator('label'));
    await this.checkClass(answer.locator('.dot'), /\bchecked\b/);
  }

  /**
   * Выбирает конфигурации шага "4. Select configuration" по спискам модулей (по порядку списков).
   * @param suffixes Суффиксы test-id выбираемых строк по спискам модулей.
   */
  async selectConfigurations(suffixes: string[]): Promise<void> {
    const noConfigRows = this.creationStep.locator(`.list-item[test-id$="${data.noConfigSuffix}"]`);
    await this.checkElementCount(noConfigRows, suffixes.length);
    for (const [index, suffix] of suffixes.entries()) {
      const testId = await this.getAttribute(noConfigRows.nth(index), 'test-id', {
        required: true,
      });
      const row = this.creationStep.locator(
        `.list-item[test-id="${testId.replace(data.noConfigSuffix, suffix)}"]`,
      );
      await this.click(row);
      await this.checkClass(row, /\bcheck\b/);
    }
  }

  /**
   * Нажимает "Create" визарда и дожидается создания профиля; клик, после которого запрос не ушёл,
   * повторяется.
   * @returns Идентификатор созданного профиля.
   */
  async submitCreation(): Promise<number> {
    const created = this.startApiWait('POST', data.api.createProfile, data.fileTransferTimeoutMs);
    for (let attempt = 1; attempt <= data.stepClickAttempts; attempt += 1) {
      const sent = this.page
        .waitForRequest(
          (request) =>
            request.method() === 'POST' &&
            new URL(request.url()).pathname === data.api.createProfile,
          { timeout: data.stepWaitMs },
        )
        .then(
          () => true,
          () => false,
        );
      await this.click(this.getCreationButton(data.buttons.create));
      const isSent =
        await test.step(`Дождаться запроса создания профиля [попытка=${attempt}]`, () => sent);
      if (isSent) break;
    }
    const response = await created();
    await this.checkEqual(response.ok(), true, 'создание профиля принято стендом');
    const { id } = (await response.json()) as { id?: number };
    if (typeof id !== 'number') throw new Error(`Ответ ${data.api.createProfile} без id профиля`);
    return id;
  }

  /**
   * Создаёт профиль кейса визардом из корня Cal ID: "+ New" → "Create ECU Profile" → "Next" → имя →
   * BIN-файлы и ответ OEM → (для не-OEM: конфигурации → детали → "DRAFT PROFILE" без "Open in Editor") →
   * "Create".
   * @param key Ключ профиля кейса.
   */
  async createProfile(key: ProfileKey): Promise<void> {
    const profile = data.profiles[key];
    const name = data.buildProfileName(key);
    const listed = this.startApiWait('GET', `/api/ECUProfile/list/public/${profile.calId}`);
    await this.openRoute(data.routes.buildRoot('public', profile.calId));
    await listed();
    const newButton = this.page.locator('app-ecu-profiles-add-button');
    await this.waitFor(newButton);
    await this.trackMapConfigs(profile.calId);
    await this.click(newButton);
    await this.click(this.getMenuItem(data.menu.createProfile));
    await test.step(`Дождаться загрузки конфигураций [CalId=${profile.calId}]`, () =>
      this.page.evaluate(() => (window as MapConfigsWindow).aa900347MapConfigs));
    await this.submitCreationStep(data.buttons.next, data.creationTitles.name);
    const nameInput = this.creationStep.locator('input[formcontrolname="name"]');
    await this.fill(nameInput, name);
    await this.checkValue(nameInput, name);
    await this.submitCreationStep(data.buttons.next, data.creationTitles.upload);
    for (const file of profile.files) await this.selectBinaryFile(file, profile.isOem);
    if (profile.isOem) {
      await this.submitCreationStep(data.buttons.next, data.creationTitles.details);
    } else {
      await this.submitCreationStep(data.buttons.next, data.creationTitles.configuration);
      await this.selectConfigurations(profile.configs);
      await this.submitCreationStep(data.buttons.next, data.creationTitles.details);
      await this.submitCreationStep(data.buttons.next, data.creationTitles.createAs);
      const draftRadio = this.creationStep.locator(
        'app-radio[test-id$="_radio_force-publish_false"]',
      );
      await this.click(draftRadio.locator('label'));
      await this.checkClass(draftRadio.locator('.dot'), /\bchecked\b/);
      const openInEditor = this.creationStep.locator('app-check-box[test-id$="_open-in-editor"]');
      await this.waitFor(openInEditor.locator('.icon'));
      if ((await openInEditor.locator('.icon.checked').count()) > 0) await this.click(openInEditor);
      await this.checkElementCount(openInEditor.locator('.icon.checked'), 0);
    }
    const id = await this.submitCreation();
    const folder: ProfileFolder = profile.isOem ? 'public' : 'draft';
    this.created.set(key, { id, folder, calId: profile.calId });
    await this.checkUrl(this.page, new RegExp(`/list/${folder}/${profile.calId}/profile/${id}/`));
  }

  /**
   * Удаляет профиль через вкладку "INFO": 3dot → "Delete" → "Delete" в окне "DELETE 1 ITEM".
   * @param folder Вкладка, где лежит профиль.
   * @param calId Cal ID профиля.
   * @param id Идентификатор профиля.
   */
  async deleteProfileFromInfo(folder: ProfileFolder, calId: string, id: number): Promise<void> {
    await this.openRoute(data.routes.buildProfileTab(folder, calId, id, 'info'));
    await this.click(this.page.locator('app-ecu-profile-context-menu .dropdown-icon'));
    await this.click(
      this.page
        .locator('app-ecu-profile-context-menu app-context-menu-item')
        .filter({ hasText: formatExactText(data.menu.delete) }),
    );
    const deleted = this.startApiWait('DELETE', data.api.deleteItems, data.deleteTimeoutMs);
    await this.click(
      this.page
        .locator('app-delete-ecu-item-modal app-button')
        .filter({ hasText: formatExactText(data.buttons.delete) }),
    );
    const response = await deleted();
    await this.checkEqual(response.ok(), true, 'удаление профиля принято стендом');
  }

  /**
   * Удаляет профили кейса этого прогона и повтора из корней Cal ID кейса на вкладках PUBLIC и DRAFT.
   */
  async deleteRunProfiles(): Promise<void> {
    if (!this.signedIn) return;
    const names = new Set(data.creationOrder.map((key) => data.buildProfileName(key)));
    const calIds = new Set(Object.values(data.profiles).map((profile) => profile.calId));
    for (const calId of calIds)
      for (const folder of ['public', 'draft'] as const) {
        const { profiles = [] } = await this.readList(folder, calId);
        const own = profiles.filter((item) => names.has(item.name) && isRunName(item.name));
        for (const item of own) await this.deleteProfileFromInfo(folder, calId, item.id);
      }
    this.created.clear();
  }

  /**
   * Cleanup: закрывает дропдаун меню 3dot, если он открыт.
   */
  async closeDropdown(): Promise<void> {
    const item = this.getMenuItem(data.menu.switchConfiguration);
    if (!(await item.isVisible())) return;
    await this.press(this.page.locator('body'), 'Escape');
    if (await item.isVisible()) await this.click(this.configPanelMenuButton);
  }

  /**
   * Выполняет Preconditions: вход техником A, уборка остатков прогона, скачивание BIN-файлов, создание
   * профилей кейса и стартовая вкладка "BINARIES & CONFIGURATIONS" профиля "AA-900347 ECM".
   */
  async prepareConfigurationBlockCase(): Promise<void> {
    await this.logIn();
    this.signedIn = true;
    await this.deleteRunProfiles();
    await this.saveSourceFiles();
    for (const key of data.creationOrder) await this.createProfile(key);
    await this.openCaseFilesTab('ecm');
  }

  /**
   * Выполняет Cleanup: закрытие дропдауна, удаление профилей прогона и скачанных файлов.
   */
  async cleanUpConfigurationBlockCase(): Promise<void> {
    await cleanUpAll([
      () => this.closeDropdown(),
      () => this.deleteRunProfiles(),
      () => this.deleteDownloadedFiles(),
    ]);
  }

  /**
   * Проверяет имя и плашку типа конфигурации поля модуля по данным профиля в API.
   * @param module ECM или TCM.
   * @param config Конфигурация модуля в API.
   * @param expectedResult Текст пункта Expected results.
   */
  async checkConfigNameAndType(
    module: ConfigModule,
    config: ConfigFile | undefined,
    expectedResult: string,
  ): Promise<void> {
    if (!config) throw new Error(`У профиля нет конфигурации ${module} в API`);
    await this.checkPattern(config.type, data.configTypes, `тип конфигурации ${module} в API`);
    await this.checkText(
      this.getConfigFieldBadge(module),
      formatExactText(config.type),
      expectedResult,
    );
    await this.checkText(
      this.getConfigFieldName(module),
      formatExactText(config.name),
      expectedResult,
    );
  }

  /**
   * Проверяет, что блок "PROFILE CONFIGURATION" содержит поля "ECM configuration" и "TCM configuration".
   * @param expectedResult Текст пункта Expected results.
   */
  async checkBothConfigFields(expectedResult: string): Promise<void> {
    for (const module of ['ECM', 'TCM'] as const) {
      await this.checkElementCount(this.getConfigField(module), 1, expectedResult);
      await this.checkVisibility(this.getConfigFieldLabel(module), expectedResult);
    }
  }

  /**
   * Сценарий AA-900347-001: блок "PROFILE CONFIGURATION" профилей ECM, ECM+TCM, RAM ECM (FileUploadType=1)
   * и без конфигурации, 3dot блока; OEM-профиль и профиль техника B блока не имеют.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkProfileConfigurationBlock({
    configurationBlockPage: page,
    expectedResult,
  }: ConfigurationBlockFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: собственный editable-профиль "AA-900347 ECM" (один модуль, с конфигурацией) — стартовая вкладка.
    await page.checkVisibility(page.configPanel, expected.ecmField);
    await page.checkElementCount(page.getConfigField('ECM'), 1, expected.ecmField);
    await page.checkVisibility(page.getConfigFieldLabel('ECM'), expected.ecmField);
    await page.checkElementCount(page.getConfigField('TCM'), 0, expected.ecmField);
    const ecmProfile = await page.readProfile(page.getCreated('ecm').id);
    await page.checkConfigNameAndType('ECM', ecmProfile.ecmConfigFile, expected.nameAndType);

    // Шаг 2: собственный editable-профиль "AA-900347 ECMTCM" с ECM и TCM.
    await page.openCaseFilesTab('ecmTcm');
    await page.checkBothConfigFields(expected.bothFields);

    // Шаг 3: ECM-профиль "AA-900347 RAM ECM" на Cal ID с FileUploadType=1.
    await page.openCaseFilesTab('ramEcm');
    await page.checkElementCount(page.getCalibrationBlock('TCM'), 0, expected.ramBothFields);
    await page.checkBothConfigFields(expected.ramBothFields);

    // Шаг 4: профиль "AA-900347 noconfig" без конфигурации.
    await page.openCaseFilesTab('noConfig');
    await page.checkText(
      page.getConfigFieldPlaceholder('ECM'),
      data.noConfiguration,
      expected.noConfiguration,
    );
    await page.checkElementCount(page.getConfigFieldBadge('ECM'), 0, expected.noConfiguration);

    // Шаг 5: кнопка 3dot блока "PROFILE CONFIGURATION".
    await page.click(page.configPanelMenuButton);
    await page.checkVisibility(
      page.getMenuItem(data.menu.switchConfiguration),
      expected.switchOption,
    );

    // Шаг 6: OEM-профиль "AA-900347 OEM" и профиль другого владельца "AAT-REAL B rated".
    await page.closeDropdown();
    await page.openCaseFilesTab('oem');
    await page.checkElementCount(page.configPanel, 0, expected.hidden);
    const other = data.otherOwnerProfile;
    await page.openFilesTab('public', other.calId, other.id);
    await page.checkElementCount(page.configPanel, 0, expectedResult);
  }
}
