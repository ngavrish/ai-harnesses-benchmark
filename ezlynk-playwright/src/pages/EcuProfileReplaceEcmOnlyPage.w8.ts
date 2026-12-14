import { expect, test, type Locator, type Response } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { ECU_PROFILE_REPLACE_ECM_ONLY as data } from '../testdata/ecuProfileReplaceEcmOnly.w8.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w8-1.js';

type ReplaceEcmOnlyFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileReplaceEcmOnlyFixtures.w8.js').test>[2]
>[0];

type Module = 'ecm' | 'tcm';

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
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${formatRegExpText(text)}\\s*$`);
}

/**
 * Визард "Replace profile" → "Create a new profile" кейса AA-900529-001 на своём public-профиле Cal ID
 * с FileUploadType = 1 и поле "Profile type" вкладки INFO; подготовка (скачанный R672350BCA.bin, свой профиль) и уборка.
 */
export class EcuProfileReplaceEcmOnlyPage extends EcuProfileBinaryDownloadPage {
  private ecmFile: Buffer | undefined;

  private sourceId = 0;

  /** Id нового профиля замены, прочитанный из строки списка PUBLIC. */
  private replacementId = 0;

  /** Время performance.now() последнего действия в визарде: от него отсчитывается задержка кнопок. */
  private lastActionAt = 0;

  /** Нажат "Confirm" замены: Cleanup дожидается появления нового профиля. */
  private replacementConfirmed = false;

  /**
   * Находит кнопку 3dot на странице профиля.
   * @returns Локатор иконки меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-icon');
  }

  /**
   * Находит открытый дропдаун меню профиля с опцией "Replace profile".
   * @returns Локатор дропдауна.
   */
  get replaceMenuDropdown(): Locator {
    return this.page.locator('.dropdown-container').filter({
      has: this.page.locator('app-context-menu-item', {
        hasText: formatExactText(data.options.replace),
      }),
    });
  }

  /**
   * Находит пункт открытого дропдауна по тексту.
   * @param option Текст пункта.
   * @returns Локатор пункта меню.
   */
  getMenuOption(option: string): Locator {
    return this.page
      .locator('.dropdown-container app-context-menu-item')
      .filter({ hasText: formatExactText(option) });
  }

  /**
   * Находит видимый шаг открытого визарда.
   * @returns Локатор активного шага.
   */
  get wizardStep(): Locator {
    return this.page.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит все шаги открытого визарда.
   * @returns Локатор шагов визарда.
   */
  get wizardSteps(): Locator {
    return this.page.locator('app-modal-wizard-step');
  }

  /**
   * Находит заголовок видимого шага визарда.
   * @returns Локатор заголовка шага.
   */
  get wizardTitle(): Locator {
    return this.wizardStep.locator('app-modal-title .title');
  }

  /**
   * Находит кнопку видимого шага визарда по тексту.
   * @param text Текст кнопки ("Next", "Confirm", "Create").
   * @returns Локатор кнопки.
   */
  getWizardButton(text: string): Locator {
    return this.wizardStep.locator('app-button').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит отметку тоггла "Create a new profile" шага 1.
   * @returns Локатор точки переключателя.
   */
  get creatingToggleDot(): Locator {
    return this.wizardStep.locator('app-radio[test-id$="_radio_type-creating"] .dot');
  }

  /**
   * Находит все блоки загрузки BIN-файлов видимого шага.
   * @returns Локатор блоков загрузки.
   */
  get uploadBlocks(): Locator {
    return this.wizardStep.locator('app-ecu-profile-binary-file-upload');
  }

  /**
   * Находит блок загрузки файла модуля по заголовку.
   * @param kind Модуль: ECM или TCM.
   * @returns Локатор блока загрузки.
   */
  getUploadBlock(kind: Module): Locator {
    return this.uploadBlocks.filter({
      has: this.page.locator('app-modal-body-title .title', { hasText: data.uploadBlocks[kind] }),
    });
  }

  /**
   * Находит имя загруженного файла в ECM-блоке.
   * @returns Локатор имени файла.
   */
  get uploadedFileName(): Locator {
    return this.getUploadBlock('ecm').locator('app-single-file app-truncate-text-middle');
  }

  /**
   * Находит вариант "No" поля "Is this file OEM?" ECM-блока.
   * @returns Локатор переключателя.
   */
  get oemNoRadio(): Locator {
    return this.getUploadBlock('ecm').locator('.oem app-radio').filter({ hasText: data.oemNo });
  }

  /**
   * Находит переключатель "Perform file corrections" ECM-блока.
   * @returns Локатор флажка переключателя.
   */
  get correctionsSwitch(): Locator {
    return this.getUploadBlock('ecm').locator(
      'app-round-switch[formcontrolname="performFileCorrections"] input[type="checkbox"]',
    );
  }

  /**
   * Находит все списки конфигураций видимого шага.
   * @returns Локатор списков.
   */
  get configLists(): Locator {
    return this.wizardStep.locator('app-ecu-profile-map-configs .config');
  }

  /**
   * Находит список конфигураций модуля по заголовку.
   * @param kind Модуль: ECM или TCM.
   * @returns Локатор списка.
   */
  getConfigList(kind: Module): Locator {
    return this.configLists.filter({
      has: this.page.locator('.head .title', { hasText: data.configLists[kind] }),
    });
  }

  /**
   * Находит конфигурацию модуля, которую выбирает кейс: Default ECM и TCM "Ram 2013-2018 6.7L Pickup 68RFE -
   * Transmission_032224".
   * @param kind Модуль: ECM или TCM.
   * @returns Локатор строки конфигурации.
   */
  getCaseConfig(kind: Module): Locator {
    const list = this.getConfigList(kind);
    return kind === 'ecm'
      ? list.locator('.list-item[test-id$="_default-config"]')
      : list.locator('.list-item._config').filter({ hasText: data.tcmConfigName });
  }

  /**
   * Находит заголовок информационного окна.
   * @returns Локатор заголовка окна "Profile is replaced".
   */
  get infoModalTitle(): Locator {
    return this.page.locator('app-info-modal .app-modal__content app-modal-title .title');
  }

  /**
   * Находит кнопку "OK" информационного окна.
   * @returns Локатор кнопки.
   */
  get infoModalOkButton(): Locator {
    return this.page
      .locator('app-info-modal app-button')
      .filter({ hasText: formatExactText('OK') });
  }

  /**
   * Находит заголовок окна "DELETE 1 ITEM".
   * @returns Локатор заголовка окна.
   */
  get deleteModalTitle(): Locator {
    return this.page.locator('app-delete-ecu-item-modal app-modal-title .title');
  }

  /**
   * Находит содержимое поля "Profile type" вкладки INFO.
   * @returns Локатор содержимого поля.
   */
  get profileTypeContent(): Locator {
    return this.page
      .locator('app-pair')
      .filter({ has: this.page.locator('app-pair-key', { hasText: data.profileTypeKey }) })
      .locator('app-pair-content');
  }

  /**
   * Находит строки типа модуля поля "Profile type".
   * @returns Локатор строк "тип — плашка модуля".
   */
  get profileTypeRows(): Locator {
    return this.profileTypeContent.locator('.type-row');
  }

  /**
   * Находит плашку модуля поля "Profile type".
   * @param kind Модуль: ECM или TCM.
   * @returns Локатор плашки.
   */
  getProfileTypeBadge(kind: Module): Locator {
    return this.profileTypeContent
      .locator('app-badge')
      .filter({ hasText: kind === 'ecm' ? data.ecmBadge : data.tcmBadge });
  }

  /**
   * Ставит ожидание HTTP-ответа с увеличенным тайм-аутом до действия, которое отправляет запрос.
   * @param name Название ответа для отчёта.
   * @param predicate Условие выбора ответа.
   * @param timeout Тайм-аут ожидания в миллисекундах.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startSlowResponseWait(
    name: string,
    predicate: (response: Response) => boolean,
    timeout: number = data.fileTransferTimeoutMs,
  ): () => Promise<Response> {
    const pending = this.page.waitForResponse(predicate, { timeout });
    pending.catch(() => undefined);
    return () => test.step(`Дождаться HTTP-ответа [запрос=${name}, мс=${timeout}]`, () => pending);
  }

  /**
   * Ставит ожидание ответа API заданного метода и точного пути.
   * @param method HTTP-метод.
   * @param path Путь API.
   * @returns Функция ожидания ответа.
   */
  startApiWait(method: string, path: string): () => Promise<Response> {
    return this.startSlowResponseWait(
      `${method} ${path}`,
      (response) =>
        response.request().method() === method && new URL(response.url()).pathname === path,
    );
  }

  /**
   * Запоминает время последнего действия в визарде.
   */
  async rememberActionTime(): Promise<void> {
    this.lastActionAt = await test.step(`Запомнить время действия [адрес=${this.page.url()}]`, () =>
      this.page.evaluate(() => performance.now()));
  }

  /**
   * Нажимает элемент визарда и запоминает время нажатия.
   * @param locator Локатор элемента.
   */
  async clickWizardElement(locator: Locator): Promise<void> {
    await this.click(locator);
    await this.rememberActionTime();
  }

  /**
   * Нажимает кнопку после её появления и задержки app-button, отсчитанной от появления и прошлого действия.
   * @param locator Локатор кнопки.
   */
  async clickSettledButton(locator: Locator): Promise<void> {
    await this.waitFor(locator);
    await this.rememberActionTime();
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, () =>
      this.page.waitForFunction(({ start, ms }) => performance.now() - start >= ms, {
        start: this.lastActionAt,
        ms: data.buttonClickDelayMs,
      }));
    await this.clickWizardElement(locator);
  }

  /**
   * Находит строку профиля в списке папки по имени.
   * @param name Точное имя профиля или шаблон имени.
   * @returns Локатор строки списка.
   */
  getProfileRow(name: string | RegExp): Locator {
    const rows = this.page.locator(`app-table-body-row[test-id^="${data.profileRowTestIdPrefix}"]`);
    const hasText = typeof name === 'string' ? formatExactText(name) : name;
    return rows.filter({ has: this.page.locator('.profile-name-link', { hasText }) });
  }

  /**
   * Находит строку нового профиля замены: имя своего исходного профиля и суффикс "_YYYYMMDD_HHMM".
   * @returns Локатор строки списка.
   */
  get replacementRow(): Locator {
    const suffix = data.newNameSuffix.source.replace(/\$$/, '');
    const base = formatRegExpText(data.sourceName);
    return this.getProfileRow(new RegExp(`^\\s*${base}${suffix}\\s*$`));
  }

  /**
   * Догружает порции списка папки прокруткой колёсиком над последней строкой, как пользователь,
   * пока строка не появится: записи других прогонов могут вытеснить её из первой порции.
   * @param row Строка списка.
   */
  async scrollToListRow(row: Locator): Promise<void> {
    const rows = this.page.locator('app-table-body-row');
    const rendered = rows.first().waitFor({ timeout: data.pageTimeoutMs });
    const settled = rendered.catch(() => undefined);
    await test.step(`Дождаться строк списка [тайм-аут=${data.pageTimeoutMs}]`, () => settled);
    for (let portion = 0; portion < data.maxListPortions; portion += 1) {
      if ((await row.count()) > 0) return;
      const shown = await rows.count();
      if (shown === 0) return;
      let grown = false;
      for (let attempt = 1; attempt <= data.listScrollAttempts && !grown; attempt += 1) {
        await this.hover(rows.last());
        await test.step(`Прокрутить список [строк=${shown}, попытка=${attempt}]`, () =>
          this.page.mouse.wheel(0, data.lazyWheelPx));
        const grew = expect(rows).not.toHaveCount(shown, { timeout: data.listPortionTimeoutMs });
        grown = await grew.then(() => true).catch(() => false);
      }
      if (!grown) return;
    }
  }

  /**
   * Открывает папку Cal ID с сортировкой по имени по убыванию и догружает порции до строки профиля;
   * если строка не догрузилась (порция оборвалась), папка открывается заново.
   * @param route Путь папки PUBLIC Cal ID.
   * @param row Строка профиля.
   */
  async openFolderAtRow(route: string, row: Locator): Promise<void> {
    for (let attempt = 1; attempt <= data.folderOpenAttempts; attempt += 1) {
      await this.openRoute(`${route}${data.routes.folderQuery}`);
      await this.scrollToListRow(row);
      if ((await row.count()) > 0) return;
    }
  }

  /**
   * Читает id профиля из test-id строки списка.
   * @param row Строка профиля.
   * @returns Идентификатор профиля.
   */
  async readRowId(row: Locator): Promise<number> {
    const testId = await this.getAttribute(row.first(), 'test-id', { required: true });
    const id = Number(testId.replace(data.profileRowTestIdPrefix, ''));
    if (!Number.isInteger(id) || id <= 0) throw new Error(`Неожиданный test-id строки: ${testId}`);
    return id;
  }

  /**
   * Открывает вкладку INFO профиля Cal ID кейса и дожидается меню профиля.
   * @param id Идентификатор профиля.
   */
  async openProfileInfo(id: number): Promise<void> {
    await this.openRoute(data.routes.buildInfo(id));
    await test.step(`Дождаться меню профиля [локатор=${this.profileMenuButton}]`, () =>
      this.profileMenuButton.waitFor({ timeout: data.pageTimeoutMs }));
  }

  /**
   * Скачивает ECM-файл R672350BCA.bin с вкладки "BINARIES & CONFIGURATIONS" "AAT-REAL RAM 4MB" с паролем {{TEST_PASSWORD}}.
   */
  async saveEcmFile(): Promise<void> {
    await this.restoreAccountPasswordMethod();
    const row = this.getProfileRow(data.fileProfileName);
    await this.openFolderAtRow(data.routes.fileFolder, row);
    if ((await row.count()) === 0)
      throw new Error(`Нет профиля ${data.fileProfileName} в PUBLIC ${data.fileCalId}`);
    await this.openRoute(data.routes.buildFileFiles(await this.readRowId(row)));
    const block = this.page.locator('app-panel-body').filter({
      has: this.page.locator('app-panel-header', { hasText: data.calibrationBlock }),
    });
    const link = block.locator('.download-link');
    await test.step(`Дождаться ссылки скачивания [локатор=${link}]`, () =>
      link.waitFor({ timeout: data.pageTimeoutMs }));
    await this.click(link);
    await this.fill(this.modalPasswordInput, data.testPassword, { sensitive: true });
    const download = await this.confirmDownload(
      data.api.passwordSecret,
      data.fileTransferTimeoutMs,
    );
    await this.waitFor(this.modalPasswordInput, 'hidden');
    await this.checkPattern(
      download.suggestedFilename(),
      new RegExp(`${data.fileName.replace(/\./g, '\\.')}$`),
      'имя скачанного ECM-файла',
    );
    this.ecmFile = await test.step(`Прочитать скачанный файл [файл=${data.fileName}]`, async () =>
      readFile(await download.path()));
  }

  /**
   * Загружает скачанный ECM-файл в ECM-блок видимого шага и дожидается его проверки стендом.
   */
  async selectEcmFile(): Promise<void> {
    const buffer = this.ecmFile;
    if (!buffer) throw new Error(`Файл ${data.fileName} не скачан`);
    const validated = this.startSlowResponseWait('ValidateFile', (response) =>
      data.api.validateFile.test(new URL(response.url()).pathname),
    );
    const input = this.getUploadBlock('ecm').locator('input[type="file"]');
    await test.step(`Выбрать файл в блоке загрузки [файл=${data.fileName}]`, () =>
      input.setInputFiles({ name: data.fileName, mimeType: 'application/octet-stream', buffer }));
    await this.checkEqual((await validated()).ok(), true, 'проверка ECM-файла принята стендом');
    await this.rememberActionTime();
  }

  /**
   * Дожидается загрузки конфигураций Cal ID страницей: шаг 1 визарда создания игнорирует "Next" до неё.
   */
  async waitForCalIdConfigs(): Promise<void> {
    const path = data.api.buildMapConfigsPath(data.targetCalId);
    await test.step(`Дождаться загрузки конфигураций [путь=${path}]`, () =>
      this.page.waitForFunction(
        (resource) =>
          performance.getEntriesByType('resource').some((entry) => entry.name.includes(resource)),
        path,
        { timeout: data.pageTimeoutMs },
      ));
  }

  /**
   * Открывает визард создания ECU-профиля кнопкой "New" → "Create ECU Profile" папки Cal ID кейса.
   */
  async openCreationWizard(): Promise<void> {
    const listed = this.startSlowResponseWait(
      data.api.targetFolder,
      (response) => new URL(response.url()).pathname === data.api.targetFolder && response.ok(),
      data.pageTimeoutMs,
    );
    await this.openRoute(data.routes.targetFolder);
    await listed();
    const opener = this.page
      .locator('app-ecu-profiles-add-button')
      .filter({ hasText: data.newButtonText });
    // Клик по только что перерисованной кнопке стенд иногда теряет: визард не открывается — клик повторяется.
    for (let attempt = 1; attempt <= data.openWizardAttempts; attempt += 1) {
      await this.clickSettledButton(opener);
      await this.click(this.page.getByText(data.options.createProfile, { exact: true }));
      const shown = await test.step(`Дождаться открытия визарда [попытка=${attempt}]`, () =>
        this.wizardTitle
          .waitFor({ timeout: data.wizardOpenTimeoutMs })
          .then(() => true)
          .catch(() => false));
      if (shown) break;
    }
    await this.waitFor(this.wizardTitle);
  }

  /**
   * Создаёт свой public-профиль Cal ID кейса из ECM-файла: OEM "No", Default ECM и TCM, "Public profile",
   * без "Open in Editor"; приложение открывает вкладку INFO нового профиля.
   */
  async createSourceProfile(): Promise<void> {
    await this.openCreationWizard();
    await this.waitForCalIdConfigs();
    await this.clickSettledButton(this.getWizardButton('Next'));
    await this.checkText(this.wizardTitle, data.stepTitles.createName);
    const nameInput = this.wizardStep.locator('input[formcontrolname="name"]');
    await this.fill(nameInput, data.sourceName);
    await this.checkValue(nameInput, data.sourceName);
    await this.clickSettledButton(this.getWizardButton('Next'));
    await this.checkText(this.wizardTitle, data.stepTitles.createUpload);
    await this.selectEcmFile();
    await this.clickWizardElement(this.oemNoRadio.locator('label'));
    await this.checkClass(this.oemNoRadio.locator('.dot'), data.checkedClass);
    await this.clickSettledButton(this.getWizardButton('Next'));
    await this.checkText(this.wizardTitle, data.stepTitles.createConfiguration);
    for (const kind of ['ecm', 'tcm'] as const) {
      await this.clickWizardElement(this.getCaseConfig(kind));
      await this.checkClass(this.getCaseConfig(kind), data.selectedConfigClass);
    }
    await this.clickSettledButton(this.getWizardButton('Next'));
    await this.checkText(this.wizardTitle, data.stepTitles.createDetails);
    await this.clickSettledButton(this.getWizardButton('Next'));
    await this.checkText(this.wizardTitle, data.stepTitles.createAs);
    const publicRadio = this.wizardStep.locator('app-radio[test-id$="_radio_force-publish_true"]');
    await this.clickWizardElement(publicRadio.locator('label'));
    await this.checkClass(publicRadio.locator('.dot'), data.checkedClass);
    const editorBox = this.wizardStep.locator('app-check-box[test-id$="_open-in-editor"]');
    if (await editorBox.locator('.icon.checked').count()) await this.clickWizardElement(editorBox);
    await this.checkElementCount(editorBox.locator('.icon.checked'), 0);
    const created = this.startApiWait('POST', data.api.createProfile);
    await this.clickSettledButton(this.getWizardButton('Create'));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'создание исходного профиля принято стендом');
    this.sourceId = ((await response.json()) as { id: number }).id;
    // После "Create" приложение само переходит на INFO нового профиля: ждём этот переход.
    await test.step(`Дождаться вкладки INFO профиля [id=${this.sourceId}]`, () =>
      this.page.waitForURL(new RegExp(`${data.routes.buildInfo(this.sourceId)}$`), {
        timeout: data.pageTimeoutMs,
      }));
    await this.waitFor(this.profileMenuButton);
  }

  /**
   * Выполняет Preconditions: вход техником A, уборка остатков прогона, скачивание R672350BCA.bin, свой
   * public-профиль только с ECM на Cal ID с FileUploadType = 1 и его вкладка INFO.
   */
  async prepareEcmOnlyCase(): Promise<void> {
    await this.logIn();
    await this.saveEcmFile();
    await this.createSourceProfile();
    await this.openProfileInfo(this.sourceId);
    await this.checkText(this.profileTypeContent.locator('app-ecu-profile-type'), data.proprietary);
  }

  /**
   * Находит id нового профиля замены по строке PUBLIC Cal ID кейса: имя своего исходного профиля
   * и суффикс "_YYYYMMDD_HHMM".
   * @returns Идентификатор нового профиля.
   */
  async findReplacementId(): Promise<number> {
    if (this.replacementId) return this.replacementId;
    const row = this.replacementRow;
    // Новый профиль может попасть в список PUBLIC не сразу после ответа на замену: папка открывается заново.
    await expect(async () => {
      await this.openFolderAtRow(data.routes.targetFolder, row);
      await expect(row).toHaveCount(1, { timeout: data.listPortionTimeoutMs });
    }).toPass({ timeout: data.pageTimeoutMs * 2 });
    this.replacementId = await this.readRowId(row);
    return this.replacementId;
  }

  /**
   * Удаляет свой профиль по id с его вкладки INFO: 3dot → "Delete" → "Delete". Профиль ищется на вкладках
   * PUBLIC и DRAFT Cal ID кейса; если его нет ни там, ни там, ничего не делает.
   * @param id Идентификатор профиля, созданного этим прогоном.
   */
  async deleteOwnProfileById(id: number): Promise<void> {
    for (const route of [data.routes.targetFolder, data.routes.targetDraftFolder]) {
      const path = `${route}/profile/${id}/info`;
      await this.openRoute(path);
      const timeout = data.pageTimeoutMs;
      const shown = this.profileMenuButton.waitFor({ timeout }).then(() => true);
      const missing = this.page.waitForURL(data.routes.notFound, { timeout }).then(() => false);
      shown.catch(() => undefined);
      missing.catch(() => undefined);
      const found = Promise.race([shown, missing]).catch(() => false);
      const isFound = await test.step(`Дождаться INFO профиля [путь=${path}]`, () => found);
      if (!isFound) continue;
      await this.click(this.profileMenuButton);
      await this.click(this.getMenuOption(data.options.delete));
      await this.checkText(this.deleteModalTitle, data.deleteModalTitle);
      const deleted = this.startApiWait('DELETE', data.api.deleteItems);
      await this.clickSettledButton(
        this.page
          .locator('app-delete-ecu-item-modal app-button')
          .filter({ hasText: formatExactText(data.options.delete) }),
      );
      await this.checkEqual((await deleted()).ok(), true, `удаление профиля ${id} принято стендом`);
      await this.waitFor(this.deleteModalTitle, 'detached');
      return;
    }
  }

  /**
   * Удаляет профили, созданные этим прогоном: профиль замены и свой исходный профиль, по их id.
   */
  async deleteEcmOnlyProfiles(): Promise<void> {
    // Профиль замены может появиться в списке с задержкой: дожидаемся его, но исходный удаляем в любом случае.
    let waitError: unknown;
    if (this.replacementConfirmed && !this.replacementId)
      await this.findReplacementId().catch((error: unknown) => (waitError = error));
    this.replacementConfirmed = false;
    for (const id of [this.replacementId, this.sourceId]) {
      if (id) await this.deleteOwnProfileById(id);
    }
    this.replacementId = 0;
    this.sourceId = 0;
    if (waitError) throw waitError;
  }

  /**
   * Сценарий AA-900529-001: замена новым профилем только с ECM-файлом и поле "Profile type" нового профиля.
   * @param fixtures Вкладка INFO своего исходного профиля и текст ожидаемого результата.
   */
  static async checkEcmOnlyReplacement({
    replaceEcmOnlyPage: page,
    expectedResult,
  }: ReplaceEcmOnlyFixtures): Promise<void> {
    const e = data.expected;

    // Шаг 1: кнопка 3dot.
    await page.click(page.profileMenuButton);
    await page.checkElementCount(page.replaceMenuDropdown, 1, e.dropdown);
    await page.checkVisibility(page.getMenuOption(data.options.replace), e.dropdown);

    // Шаг 2: "Replace profile".
    await page.clickWizardElement(page.getMenuOption(data.options.replace));
    await page.checkText(page.wizardTitle, data.stepTitles.option, e.optionStep);

    // Шаг 3: "Next" при выбранном "Create a new profile".
    await page.checkClass(page.creatingToggleDot, data.checkedClass);
    await page.clickSettledButton(page.getWizardButton('Next'));
    await page.checkText(page.wizardTitle, data.stepTitles.upload, e.uploadStep);
    await page.checkElementCount(page.uploadBlocks, 1, e.uploadStep);
    await page.checkVisibility(page.getUploadBlock('ecm'), e.uploadStep);
    await page.checkElementCount(page.getUploadBlock('tcm'), 0, e.uploadStep);

    // Шаг 4: загрузка R672350BCA.bin.
    await page.selectEcmFile();
    await page.checkVisibility(page.uploadedFileName, e.fileName);
    await page.checkAttribute(page.uploadedFileName, 'title', data.fileName, {}, e.fileName);

    // Шаг 5: "No" в "Is this file OEM?".
    await page.clickWizardElement(page.oemNoRadio.locator('label'));
    await page.checkClass(page.oemNoRadio.locator('.dot'), data.checkedClass, e.oemNo);
    await page.checkCheckbox(page.correctionsSwitch, {}, e.oemNo);

    // Шаг 6: "Next".
    await page.clickSettledButton(page.getWizardButton('Next'));
    await page.checkText(page.wizardTitle, data.stepTitles.configuration, e.configurationStep);
    await page.checkElementCount(page.configLists, 2, e.configurationStep);
    await page.checkVisibility(page.getConfigList('ecm'), e.configurationStep);
    await page.checkVisibility(page.getConfigList('tcm'), e.configurationStep);

    // Шаги 7–8: ECM- и TCM-конфигурации.
    const selected = { ecm: e.ecmSelected, tcm: e.tcmSelected };
    for (const kind of ['ecm', 'tcm'] as const) {
      const config = page.getCaseConfig(kind);
      await page.clickWizardElement(config);
      await page.checkClass(config, data.selectedConfigClass, selected[kind]);
      await page.checkVisibility(config.locator('.check-icon'), selected[kind]);
      await page.checkEqual(
        await config.locator('.check-icon').evaluate((icon) => getComputedStyle(icon).opacity),
        '1',
        `видимость галочки ${kind}-конфигурации`,
        selected[kind],
      );
    }
    await page.checkClass(page.getCaseConfig('ecm'), data.selectedConfigClass, e.ecmSelected);

    // Шаги 9–11: "Next" на шагах 3, 4 и 5.
    await page.clickSettledButton(page.getWizardButton('Next'));
    await page.checkText(page.wizardTitle, data.stepTitles.adjust, e.adjustStep);
    await page.clickSettledButton(page.getWizardButton('Next'));
    await page.checkText(page.wizardTitle, data.stepTitles.releaseNotes, e.releaseNotesStep);
    await page.clickSettledButton(page.getWizardButton('Next'));
    await page.checkText(page.wizardTitle, data.stepTitles.confirm, e.confirmStep);

    // Шаг 12: "Confirm".
    const replaced = page.startApiWait('POST', data.api.buildReplaceNewPath(page.sourceId));
    await page.clickSettledButton(page.getWizardButton('Confirm'));
    page.replacementConfirmed = true;
    await page.checkEqual((await replaced()).ok(), true, 'замена принята стендом');
    await page.checkText(page.infoModalTitle, data.replacedTitle, e.replacedModal);
    await page.checkElementCount(page.wizardSteps, 0, e.replacedModal);

    // Шаг 13: "OK" в окне "Profile is replaced".
    await page.clickSettledButton(page.infoModalOkButton);
    await page.checkElementCount(page.infoModalTitle, 0, e.modalClosed);

    // Шаг 14: вкладка INFO созданного профиля.
    const newId = await page.findReplacementId();
    await page.openProfileInfo(newId);
    await page.checkUrl(page.page, new RegExp(`${data.routes.buildInfo(newId)}$`));
    await page.checkElementCount(page.profileTypeRows, 1, e.profileType);
    await page.checkText(
      page.profileTypeContent.locator('app-ecu-profile-type'),
      data.proprietary,
      e.profileType,
    );
    await page.checkElementCount(page.getProfileTypeBadge('tcm'), 0, e.profileType);
    await page.checkElementCount(page.getProfileTypeBadge('ecm'), 1, e.profileType);
    await page.checkText(page.profileTypeRows.locator('app-badge'), data.ecmBadge, expectedResult);
  }
}
