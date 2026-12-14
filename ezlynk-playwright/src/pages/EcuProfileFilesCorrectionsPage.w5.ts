import { expect, test, type Download, type Locator, type Response } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_FILES_CORRECTIONS as data } from '../testdata/ecuProfileFilesCorrections.w5.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w5-1.js';

type FilesCorrectionsFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileFilesCorrectionsFixtures.w5.js').test>[2]
>[0];

type MapConfigsWindow = { aa900346MapConfigs?: Promise<boolean> };

/**
 * Вкладка "BINARIES & CONFIGURATIONS" собственного draft-профиля и подготовка кейса AA-900346-001:
 * профиль из ECM-файла "AAT-REAL ECMTCM 1" с выключенным "Perform file corrections".
 * Данные читаются только с экрана и из ответов стенда на действия в UI.
 */
export class EcuProfileFilesCorrectionsPage extends EcuProfileBinaryDownloadPage {
  /** Вход выполнен: без него уборка на стенде невозможна. */
  private sessionStarted = false;

  /** Id профиля, созданного в Preconditions; Cleanup удаляет только его. */
  private createdProfileId: number | undefined;

  /** ECM-файл, скачанный с вкладки файлов профиля-источника. */
  private ecmDownload: Download | undefined;

  /**
   * Находит пункт "Perform file corrections" блока "ECM CALIBRATION FILE" вкладки файлов.
   * @returns Локатор пары подпись–переключатель.
   */
  get filesCorrectionsItem(): Locator {
    const block = this.page.locator('app-panel-body').filter({
      has: this.page.locator('app-panel-header', { hasText: data.ecmCalibrationBlock }),
    });
    return block.locator('app-pair.file-corrections__item').filter({
      has: this.page.locator('app-pair-key', { hasText: data.correctionsLabel }),
    });
  }

  /**
   * Находит ползунок "Perform file corrections" вкладки файлов, по которому кликает пользователь.
   * @returns Локатор ползунка.
   */
  get filesCorrectionsSlider(): Locator {
    return this.filesCorrectionsItem.locator('app-round-switch .slider');
  }

  /**
   * Находит поле чекбокса "Perform file corrections" вкладки файлов.
   * @returns Локатор поля чекбокса.
   */
  get filesCorrectionsCheckbox(): Locator {
    return this.filesCorrectionsItem.locator('app-round-switch input[type="checkbox"]');
  }

  /**
   * Находит строки таблицы текущей папки.
   * @returns Локатор строк таблицы.
   */
  get tableRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
  }

  /**
   * Находит активную вкладку раздела или профиля.
   * @returns Локатор активной вкладки.
   */
  get activeProfileTab(): Locator {
    return this.page.locator('a.tab.active');
  }

  /**
   * Находит кнопку "Add ECU Profile" в строке Cal ID кейса.
   * @returns Локатор кнопки.
   */
  get addProfileButton(): Locator {
    return this.page.locator(`app-button[test-id="add-button_${data.calId}"]`);
  }

  /**
   * Находит видимый шаг визарда создания профиля.
   * @returns Локатор активного шага.
   */
  get activeStep(): Locator {
    return this.page.locator(
      'app-create-ecu-profile-wizard-modal app-modal-wizard-step:not(.hidden-step)',
    );
  }

  /**
   * Находит заголовок видимого шага визарда.
   * @returns Локатор заголовка шага.
   */
  get activeTitle(): Locator {
    return this.activeStep.locator('app-modal-title .title');
  }

  /**
   * Находит блок загрузки "ECM BINARY FILE" шага 3.
   * @returns Локатор блока загрузки.
   */
  get ecmUploadBlock(): Locator {
    return this.activeStep.locator('app-ecu-profile-binary-file-upload').filter({
      has: this.page.locator('app-modal-body-title .title', { hasText: data.ecmFile.uploadBlock }),
    });
  }

  /**
   * Находит вариант "No" поля "Is this file OEM?" блока ECM.
   * @returns Локатор переключателя.
   */
  get oemNoRadio(): Locator {
    return this.ecmUploadBlock.locator('.oem app-radio').filter({ hasText: data.oemNo });
  }

  /**
   * Находит поле переключателя "Perform file corrections" блока загрузки ECM.
   * @returns Локатор поля чекбокса.
   */
  get wizardCorrectionsSwitch(): Locator {
    return this.ecmUploadBlock.locator(
      'app-round-switch[formcontrolname="performFileCorrections"] input[type="checkbox"]',
    );
  }

  /**
   * Находит ползунок переключателя "Perform file corrections" блока загрузки ECM.
   * @returns Локатор ползунка.
   */
  get wizardCorrectionsSlider(): Locator {
    return this.ecmUploadBlock.locator(
      'app-round-switch[formcontrolname="performFileCorrections"] .slider',
    );
  }

  /**
   * Находит пункт "No configuration" списка ECM CONFIGURATION.
   * @returns Локатор пункта списка.
   */
  get noConfigurationItem(): Locator {
    return this.activeStep.locator('[test-id$="_no-config"]');
  }

  /**
   * Находит чекбокс "Open in Editor" шага "6. Create as".
   * @returns Локатор чекбокса.
   */
  get openInEditorBox(): Locator {
    return this.activeStep.locator('app-check-box[test-id$="_open-in-editor"]');
  }

  /**
   * Находит кнопку 3dot на вкладке INFO профиля.
   * @returns Локатор иконки меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-icon').first();
  }

  /**
   * Находит заголовок окна удаления ECU-профиля.
   * @returns Локатор заголовка окна "DELETE 1 ITEM".
   */
  get deleteModalTitle(): Locator {
    return this.page.locator('app-delete-ecu-item-modal app-modal-title .title');
  }

  /**
   * Находит кнопку видимого шага визарда по тексту.
   * @param text Текст кнопки ("Next", "Create").
   * @returns Локатор кнопки шага.
   */
  getActiveButton(text: string): Locator {
    return this.activeStep.locator('app-button').filter({ hasText: data.buildExactText(text) });
  }

  /**
   * Находит пункт открытого контекстного меню по тексту.
   * @param text Текст пункта меню.
   * @returns Локатор пункта меню.
   */
  getMenuItem(text: string): Locator {
    return this.page
      .locator('app-context-menu-item')
      .filter({ hasText: data.buildExactText(text) });
  }

  /**
   * Находит строку профиля в таблице текущей папки по точному имени.
   * @param name Имя ECU-профиля.
   * @returns Локатор строки таблицы.
   */
  getProfileRow(name: string): Locator {
    const profileRows = this.page.locator(
      `app-table-body app-table-body-row[test-id^="${data.profileRowIdPrefix}"]`,
    );
    return profileRows.filter({
      has: this.page.locator('.profile-name-link', { hasText: data.buildExactText(name) }),
    });
  }

  /**
   * Сразу подключает ожидание ответа стенда на запрос, который отправит само приложение.
   * @param method HTTP-метод запроса или undefined для любого.
   * @param path Путь запроса.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startAppResponseWait(method: string | undefined, path: string): () => Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) =>
        (method === undefined || response.request().method() === method) &&
        new URL(response.url()).pathname === path,
      { timeout: data.fileTransferTimeoutMs },
    );
    pending.catch(() => undefined);
    return () =>
      test.step(`Дождаться ответа стенда [метод=${method ?? 'любой'}, путь=${path}]`, () =>
        pending);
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
   * Нажимает "Next" визарда и дожидается заголовка следующего шага.
   * @param title Заголовок следующего шага.
   */
  async openNextWizardStep(title: RegExp): Promise<void> {
    await this.clickSettledButton(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, title);
  }

  /**
   * Догружает порции таблицы прокруткой колёсиком над последней строкой, как пользователь, пока строка
   * не появится: записи других тестов в корне Cal ID могут вытеснить её из первой порции.
   * @param row Строка таблицы.
   */
  async scrollToListRow(row: Locator): Promise<void> {
    for (let portion = 0; portion < data.maxListPortions; portion += 1) {
      if ((await row.count()) > 0) return;
      const shown = await this.tableRows.count();
      if (shown === 0) return;
      let grown = false;
      for (let attempt = 1; attempt <= data.listScrollAttempts && !grown; attempt += 1) {
        await test.step(`Прокрутить таблицу [строк=${shown}, попытка=${attempt}]`, async () => {
          await this.tableRows.last().hover();
          await this.page.mouse.wheel(0, data.lazyWheelPx);
        });
        grown = await expect(this.tableRows)
          .not.toHaveCount(shown, { timeout: data.listPortionTimeoutMs })
          .then(
            () => true,
            () => false,
          );
      }
      if (!grown) return;
    }
  }

  /**
   * Открывает папку Cal ID на вкладке PUBLIC с сортировкой по имени по убыванию и догружает порции
   * до строки профиля. Если строки нет, папка открывается заново.
   * @param row Строка профиля.
   */
  async openPublicFolderAtRow(row: Locator): Promise<void> {
    for (let attempt = 1; attempt <= data.folderOpenAttempts; attempt += 1) {
      await this.openRoute(`${data.routes.publicFolder}?sortBy=name&sortDir=desc`);
      await test.step(`Дождаться строк таблицы [локатор=${this.tableRows}]`, () =>
        this.tableRows.first().waitFor({ timeout: data.listTimeoutMs }));
      await this.scrollToListRow(row);
      if ((await row.count()) > 0) return;
    }
    await this.waitFor(row.first());
  }

  /**
   * Находит профиль-источник в списке PUBLIC и читает его id из test-id строки.
   * @returns Идентификатор профиля "AAT-REAL ECMTCM 1".
   */
  async readSourceProfileId(): Promise<number> {
    const row = this.getProfileRow(data.sourceProfileName).first();
    await this.openPublicFolderAtRow(row);
    const testId = await this.getAttribute(row, 'test-id', { required: true });
    const id = Number(testId.replace(data.profileRowIdPrefix, ''));
    if (!testId.startsWith(data.profileRowIdPrefix) || !Number.isInteger(id))
      throw new Error(`Строка профиля "${data.sourceProfileName}" без id: test-id=${testId}`);
    return id;
  }

  /**
   * Находит информационное окно "REQUEST NOT COMPLETED": так стенд сообщает, что не успел ответить.
   * @returns Локатор окна.
   */
  get requestNotCompletedModal(): Locator {
    return this.page.locator('app-info-modal').filter({
      has: this.page.locator('app-modal-title', { hasText: data.requestNotCompleted }),
    });
  }

  /**
   * Скачивает ECM-файл со вкладки "BINARIES & CONFIGURATIONS" профиля "AAT-REAL ECMTCM 1".
   * Если стенд не успел отдать файл и показал "REQUEST NOT COMPLETED", окно закрывается "OK",
   * вкладка открывается заново и скачивание повторяется.
   */
  async saveCaseEcmFile(): Promise<void> {
    await this.restoreAccountPasswordMethod();
    const id = await this.readSourceProfileId();
    const block = this.page.locator('app-panel-body').filter({
      has: this.page.locator('app-panel-header', { hasText: data.ecmCalibrationBlock }),
    });
    let download: Download | undefined;
    for (let attempt = 1; !download; attempt += 1) {
      await this.openRoute(`${data.routes.publicFolder}/profile/${id}/files`);
      await this.click(block.locator('.download-link'));
      await this.fill(this.modalPasswordInput, data.testPassword, { sensitive: true });
      const started = this.confirmDownload(data.api.passwordSecret, data.fileTransferTimeoutMs);
      started.catch(() => undefined);
      const failed = this.requestNotCompletedModal
        .waitFor({ timeout: data.fileTransferTimeoutMs })
        .then(() => undefined);
      failed.catch(() => undefined);
      download =
        await test.step(`Дождаться скачивания или отказа стенда [попытка=${attempt}]`, () =>
          Promise.race([started, failed]));
      if (download) break;
      if (attempt >= data.downloadAttempts)
        throw new Error(`Стенд не отдал ${data.ecmFile.name} за ${attempt} попытки`);
      await this.click(
        this.requestNotCompletedModal
          .locator('app-button')
          .filter({ hasText: data.buildExactText('OK') }),
      );
      await this.waitFor(this.requestNotCompletedModal, 'detached');
    }
    this.ecmDownload = download;
    await this.waitFor(this.modalPasswordInput, 'hidden');
    await this.checkPattern(
      this.ecmDownload.suggestedFilename(),
      new RegExp(`${data.ecmFile.name.replace(/\./g, '\\.')}$`),
      'имя скачанного ECM-файла',
    );
  }

  /**
   * Подключает в странице ожидание загрузки конфигураций карт Cal ID.
   * Шаг 1 визарда игнорирует "Next", пока тело ответа myEcuMapConfigs не прочитано.
   */
  async trackMapConfigs(): Promise<void> {
    await test.step(`Выполнить отслеживание загрузки конфигураций [путь=${data.api.mapConfigs}]`, () =>
      this.page.evaluate((path) => {
        (window as MapConfigsWindow).aa900346MapConfigs = new Promise<boolean>((resolve) => {
          new PerformanceObserver((list, observer) => {
            if (list.getEntries().some((entry) => entry.name.includes(path))) {
              observer.disconnect();
              resolve(true);
            }
          }).observe({ type: 'resource', buffered: true });
        });
      }, data.api.mapConfigs));
  }

  /**
   * Дожидается, пока страница прочитает тело ответа myEcuMapConfigs.
   */
  async waitForMapConfigs(): Promise<void> {
    await test.step(`Дождаться загрузки конфигураций [путь=${data.api.mapConfigs}]`, () =>
      this.page.evaluate(() => (window as MapConfigsWindow).aa900346MapConfigs));
  }

  /**
   * Открывает таблицу всех Cal ID на вкладке PUBLIC и дожидается кнопки "Add ECU Profile" Cal ID кейса.
   */
  async openPublicCalIdTable(): Promise<void> {
    await this.openRoute(data.routes.publicRoot);
    await this.checkText(this.activeProfileTab, data.publicTab);
    await test.step(`Дождаться кнопки добавления профиля [локатор=${this.addProfileButton}]`, () =>
      this.addProfileButton.waitFor({ timeout: data.listTimeoutMs }));
  }

  /**
   * Выбирает скачанный ECM-файл в блоке загрузки и дожидается проверки файла стендом и вопроса "Is this file OEM?".
   */
  async selectEcmFile(): Promise<void> {
    const file = data.ecmFile;
    if (!this.ecmDownload) throw new Error(`Файл ${file.name} не скачан`);
    const buffer = await readFile(await this.ecmDownload.path());
    const chooser = this.page.waitForEvent('filechooser', { timeout: data.listTimeoutMs });
    chooser.catch(() => undefined);
    const validated = this.startAppResponseWait(undefined, file.validatePath);
    await this.click(this.ecmUploadBlock.locator('.file-uploader-container'));
    await test.step(`Выбрать файл в диалоге [файл=${file.name}]`, async () => {
      await (
        await chooser
      ).setFiles({ name: file.name, mimeType: 'application/octet-stream', buffer });
    });
    const response = await validated();
    await this.checkEqual(response.ok(), true, 'проверка ECM-файла принята стендом');
    await this.waitFor(this.oemNoRadio);
  }

  /**
   * Создаёт собственный draft-профиль из ECM-файла: "No" в "Is this file OEM?",
   * выключенный "Perform file corrections", "No configuration", без открытия редактора.
   * Id профиля берётся из ответа стенда на запрос создания, который отправил визард.
   */
  async createCaseProfile(): Promise<void> {
    const titles = data.stepTitles;
    await this.openPublicCalIdTable();
    await this.trackMapConfigs();
    await this.click(this.addProfileButton);
    await this.waitFor(this.activeTitle);
    await this.waitForMapConfigs();
    await this.openNextWizardStep(titles.name);
    const nameInput = this.activeStep.locator('input[formcontrolname="name"]');
    const profileName = data.profileName;
    await this.fill(nameInput, profileName);
    await this.checkValue(nameInput, profileName);
    await this.openNextWizardStep(titles.upload);
    await this.selectEcmFile();
    await this.click(this.oemNoRadio.locator('label'));
    await this.waitFor(this.oemNoRadio.locator('.dot.checked'));
    // "No" включает переключатель автоматически; по данным кейса он должен быть выключен.
    await this.checkCheckbox(this.wizardCorrectionsSwitch);
    await this.click(this.wizardCorrectionsSlider);
    await this.checkCheckbox(this.wizardCorrectionsSwitch, { not: true });
    await this.openNextWizardStep(titles.configuration);
    await this.click(this.noConfigurationItem);
    await this.checkClass(this.noConfigurationItem, /\bcheck\b/);
    await this.openNextWizardStep(titles.details);
    await this.openNextWizardStep(titles.createAs);
    await this.waitFor(this.openInEditorBox.locator('.icon'));
    if (await this.openInEditorBox.locator('.icon.checked').count())
      await this.click(this.openInEditorBox);
    await this.checkElementCount(this.openInEditorBox.locator('.icon.checked'), 0);
    const created = this.startAppResponseWait('POST', data.api.createProfile);
    await this.clickSettledButton(this.getActiveButton('Create'));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'создание профиля принято стендом');
    const { id } = (await response.json()) as { id: number };
    this.createdProfileId = id;
    await this.checkUrl(this.page, new RegExp(`${data.routes.draftFolder}/profile/${id}/info`));
  }

  /**
   * Открывает вкладку "BINARIES & CONFIGURATIONS" созданного профиля.
   */
  async openCaseFilesTab(): Promise<void> {
    const id = this.createdProfileId;
    if (id === undefined) throw new Error('Профиль кейса не создан');
    await this.openRoute(`${data.routes.draftFolder}/profile/${id}/files`);
    await this.checkText(this.activeProfileTab, data.filesTab);
    await this.waitFor(this.filesCorrectionsSlider);
  }

  /**
   * Удаляет свой профиль по id с его вкладки INFO: 3dot → "Delete" → "Delete". Профиль ищется на вкладках
   * PUBLIC и DRAFT; если его нет ни там, ни там, ничего не делает.
   * @param id Идентификатор профиля, созданного этим прогоном.
   */
  async deleteOwnProfileById(id: number): Promise<void> {
    for (const folder of [data.routes.publicFolder, data.routes.draftFolder]) {
      await this.openRoute(`${folder}/profile/${id}/info`);
      const isFound = await Promise.race([
        this.profileMenuButton.waitFor({ timeout: data.infoTimeoutMs }).then(() => true),
        this.page.waitForURL(/\/wp\/notFound/, { timeout: data.infoTimeoutMs }).then(() => false),
      ]).catch(() => false);
      if (!isFound) continue;
      await this.click(this.profileMenuButton);
      await this.click(this.getMenuItem(data.menu.delete));
      await this.checkText(this.deleteModalTitle, data.deleteModalTitle);
      const deleted = this.startAppResponseWait('DELETE', data.api.deleteItems);
      await this.click(
        this.page
          .locator('app-delete-ecu-item-modal app-button')
          .filter({ hasText: data.buildExactText(data.deleteButton) }),
      );
      const response = await deleted();
      await this.checkEqual(response.ok(), true, `удаление профиля ${id} принято стендом`);
      return;
    }
  }

  /**
   * Удаляет профиль, созданный в Preconditions этого прогона, если он был создан.
   */
  async deleteCaseProfile(): Promise<void> {
    const id = this.createdProfileId;
    if (!this.sessionStarted || id === undefined || this.page.isClosed()) return;
    await this.deleteOwnProfileById(id);
    this.createdProfileId = undefined;
  }

  /**
   * Выполняет Preconditions: вход техником A, скачивание ECM-файла, создание собственного профиля
   * с выключенным "Perform file corrections" и открытие его вкладки "BINARIES & CONFIGURATIONS".
   */
  async prepareFilesCorrectionsCase(): Promise<void> {
    await this.logIn();
    this.sessionStarted = true;
    await this.saveCaseEcmFile();
    await this.createCaseProfile();
    await this.openCaseFilesTab();
    await this.checkCheckbox(this.filesCorrectionsCheckbox, { not: true });
  }

  /**
   * Выполняет Cleanup: удаляет профиль, созданный в Preconditions, и скачанный файл.
   */
  async cleanUpFilesCorrectionsCase(): Promise<void> {
    await cleanUpAll([() => this.deleteCaseProfile(), () => this.deleteDownloadedFiles()]);
  }

  /**
   * Сценарий AA-900346-001: "Perform file corrections" показывает установленное и снятое состояние.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCorrectionsKeepState({
    filesCorrectionsPage: page,
    expectedResult,
  }: FilesCorrectionsFixtures): Promise<void> {
    // Шаг 1: установить "Perform file corrections".
    await page.click(page.filesCorrectionsSlider);
    await page.checkCheckbox(page.filesCorrectionsCheckbox, {}, data.expected.switchOn);

    // Шаг 2: снять "Perform file corrections".
    await page.click(page.filesCorrectionsSlider);
    await page.checkCheckbox(page.filesCorrectionsCheckbox, { not: true }, expectedResult);
  }
}
