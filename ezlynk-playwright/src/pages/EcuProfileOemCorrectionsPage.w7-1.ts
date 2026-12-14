import { test, type Download, type Locator, type Response } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { expect } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_OEM_CORRECTIONS as data } from '../testdata/ecuProfileOemCorrections.w7.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w7-1.js';

type OemCorrectionsFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileOemCorrectionsFixtures.w7-1.js').test>[2]
>[0];

type FileKind = keyof typeof data.files;

type OemAnswer = keyof typeof data.oemAnswers;

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Шаг "3. Upload binary files" визарда "Add ECU Profile" с ECM- и TCM-файлами "AAT-REAL ECMTCM 1"
 * и подготовка кейса AA-900412-001 (вопрос "Is this file OEM?" и "Perform file corrections").
 * Все данные берутся с экрана: профиль-источник ищется прокруткой своей папки, его id — из test-id строки.
 */
export class EcuProfileOemCorrectionsPage extends EcuProfileBinaryDownloadPage {
  /** Вход выполнен: без него уборка на стенде невозможна. */
  private loggedIn = false;

  /** Скачанные файлы профиля-источника по модулю. */
  private readonly sourceFiles = new Map<FileKind, Download>();

  /**
   * Находит строки таблицы папки или списка Cal ID.
   * @returns Локатор строк таблицы.
   */
  get tableRows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Находит строки профиля-источника "AAT-REAL ECMTCM 1" по имени в таблице папки.
   * @returns Локатор строк с точным именем профиля.
   */
  get sourceRowsByName(): Locator {
    return this.tableRows.filter({
      has: this.page.locator('.profile-name-link', {
        hasText: formatExactText(data.sourceProfileName),
      }),
    });
  }

  /**
   * Находит активную вкладку раздела ECU Profiles.
   * @returns Локатор ссылки активной вкладки.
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
   * Находит строку Cal ID кейса в таблице всех Cal ID вкладки PUBLIC.
   * @returns Локатор строки таблицы.
   */
  get calIdRow(): Locator {
    return this.tableRows.filter({ has: this.addProfileButton });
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
   * Находит кнопку видимого шага по тексту.
   * @param text Текст кнопки ("Next").
   * @returns Локатор кнопки шага.
   */
  getActiveButton(text: string): Locator {
    return this.activeStep.locator('app-button').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит крестик закрытия визарда на видимом шаге.
   * @returns Локатор кнопки закрытия.
   */
  get wizardCloseButton(): Locator {
    return this.activeStep.locator('app-modal-close-button');
  }

  /**
   * Находит окно ошибки стенда ("REQUEST NOT COMPLETED").
   * @returns Локатор окна.
   */
  get infoModal(): Locator {
    return this.page.locator('app-info-modal');
  }

  /**
   * Находит кнопку "OK" окна ошибки стенда.
   * @returns Локатор кнопки.
   */
  get infoOkButton(): Locator {
    const buttons = this.infoModal.locator('app-button');
    return buttons.filter({ hasText: formatExactText('OK') }).first();
  }

  /**
   * Дожидается окна ошибки стенда ("REQUEST NOT COMPLETED").
   * @returns undefined после появления окна.
   */
  async waitForInfoModal(): Promise<undefined> {
    await this.infoModal.waitFor({ state: 'visible', timeout: data.fileTransferTimeoutMs });
    return undefined;
  }

  /**
   * Дожидается первого исхода подтверждения скачивания: файла или окна ошибки стенда.
   * @param downloaded Ожидание скачивания.
   * @param failed Ожидание окна ошибки.
   * @param name Имя файла для названия шага.
   * @returns Скачивание или undefined, если стенд показал окно ошибки.
   */
  async waitForFirst(
    downloaded: Promise<Download>,
    failed: Promise<undefined>,
    name: string,
  ): Promise<Download | undefined> {
    return test.step(`Дождаться скачивания или окна ошибки [файл=${name}]`, () =>
      Promise.race([downloaded, failed]));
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
   * Находит вариант ответа поля "Is this file OEM?" блока загрузки.
   * @param kind Тип файла: ECM или TCM.
   * @param answer Ответ: Yes или No.
   * @returns Локатор переключателя.
   */
  getOemRadio(kind: FileKind, answer: OemAnswer): Locator {
    return this.getUploadBlock(kind)
      .locator('.oem app-radio')
      .filter({ hasText: data.oemAnswers[answer] });
  }

  /**
   * Находит выбранные варианты поля "Is this file OEM?" блока загрузки.
   * @param kind Тип файла: ECM или TCM.
   * @returns Локатор отмеченных точек переключателей.
   */
  getSelectedOemDots(kind: FileKind): Locator {
    return this.getUploadBlock(kind).locator('.oem app-radio .dot.checked');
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
   * Ожидает HTTP-ответ на запрос, который отправит само приложение, подключая слушатель сразу.
   * @param path Путь запроса.
   * @param method HTTP-метод запроса или undefined для любого.
   * @param timeout Сколько ждать ответа.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startAppResponseWait(
    path: string,
    method: string | undefined,
    timeout: number,
  ): () => Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) =>
        (method === undefined || response.request().method() === method) &&
        new URL(response.url()).pathname === path,
      { timeout },
    );
    pending.catch(() => undefined);
    return () => test.step(`Дождаться HTTP-ответа [путь=${path}]`, () => pending);
  }

  /**
   * Догружает порции таблицы папки прокруткой, как пользователь, пока в DOM не появится строка:
   * папки и профили других прогонов могут вытеснить её из первой порции.
   * @param row Строка профиля.
   * @returns true, если строка появилась.
   */
  async scrollToListRow(row: Locator): Promise<boolean> {
    const rows = this.tableRows;
    await this.waitFor(rows.first());
    for (let portion = 0; portion < data.maxListPortions; portion += 1) {
      if ((await row.count()) > 0) return true;
      const shown = await rows.count();
      let grown = false;
      for (let attempt = 1; attempt <= data.rowScrollAttempts && !grown; attempt += 1) {
        await test.step(`Прокрутить таблицу до следующей порции [строк=${shown}, попытка=${attempt}]`, async () => {
          const last = rows.last();
          await last.scrollIntoViewIfNeeded();
          await last.hover();
          await this.page.mouse.wheel(0, data.wheelPx);
        });
        grown = await expect(rows)
          .not.toHaveCount(shown, { timeout: data.rowPortionTimeoutMs })
          .then(
            () => true,
            () => false,
          );
      }
      if (!grown) break;
    }
    return (await row.count()) > 0;
  }

  /**
   * Открывает папку Cal ID на вкладке PUBLIC с сортировкой по имени по убыванию и догружает порции
   * до строки профиля; если порция оборвалась и строки нет, папка открывается заново.
   * @param row Строка профиля.
   */
  async openFolderAtRow(row: Locator): Promise<void> {
    for (let attempt = 1; attempt <= data.folderOpenAttempts; attempt += 1) {
      await this.openRoute(`${data.routes.publicFolder}${data.routes.folderSort}`);
      if (await this.scrollToListRow(row)) {
        await this.waitFor(row.first());
        return;
      }
    }
    throw new Error(`Строка не найдена в папке ${data.calId} (public): ${row}`);
  }

  /**
   * Читает id профиля из атрибута test-id его строки в таблице.
   * @param row Строка профиля.
   * @returns Идентификатор профиля.
   */
  async readRowProfileId(row: Locator): Promise<number> {
    const testId = await this.getAttribute(row, 'test-id', { required: true });
    const id = Number(/^ecu_profile_id_(\d+)$/.exec(testId)?.[1]);
    if (!Number.isInteger(id)) throw new Error(`Строка без id профиля: test-id=${testId}`);
    return id;
  }

  /**
   * Скачивает файл блока "<KIND> CALIBRATION FILE" открытой вкладки файлов с паролем {{TEST_PASSWORD}};
   * если стенд ответил окном "REQUEST NOT COMPLETED", закрывает его и повторяет скачивание.
   * @param kind Тип файла: ECM или TCM.
   */
  async saveSourceFile(kind: FileKind): Promise<void> {
    const file = data.files[kind];
    const block = this.page.locator('app-panel-body').filter({
      has: this.page.locator('app-panel-header', { hasText: file.calibrationBlock }),
    });
    for (let attempt = 1; attempt <= data.downloadAttempts; attempt += 1) {
      await this.click(block.locator('.download-link'));
      await this.fill(this.modalPasswordInput, data.testPassword, { sensitive: true });
      const failed = this.waitForInfoModal();
      failed.catch(() => undefined);
      const downloaded = this.confirmDownload(data.api.passwordSecret, data.fileTransferTimeoutMs);
      downloaded.catch(() => undefined);
      const download = await this.waitForFirst(downloaded, failed, file.name);
      if (download) {
        this.sourceFiles.set(kind, download);
        await this.waitFor(this.modalPasswordInput, 'hidden');
        await this.checkPattern(
          download.suggestedFilename(),
          new RegExp(`${file.name.replace(/\./g, '\\.')}$`),
          `имя скачанного ${kind}-файла`,
        );
        return;
      }
      await this.click(this.infoOkButton);
      await this.waitFor(this.infoModal, 'detached');
      if (await this.confirmationModal.count()) {
        await this.click(this.confirmationModal.locator('app-modal-close-button'));
        await this.waitFor(this.confirmationModal, 'detached');
      }
    }
    throw new Error(`Файл ${file.name} не скачан за ${data.downloadAttempts} попытки`);
  }

  /**
   * Находит "AAT-REAL ECMTCM 1" прокруткой папки Cal ID на вкладке PUBLIC и скачивает его ECM- и TCM-файлы
   * со вкладки "BINARIES & CONFIGURATIONS".
   */
  async saveCaseFiles(): Promise<void> {
    await this.restoreAccountPasswordMethod();
    await this.openFolderAtRow(this.sourceRowsByName);
    const id = await this.readRowProfileId(this.sourceRowsByName.first());
    await this.openRoute(`${data.routes.publicFolder}/profile/${id}/files`);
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
    const validated = this.startAppResponseWait(
      file.validatePath,
      undefined,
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
    await this.waitFor(this.getOemRadio(kind, 'no'));
  }

  /**
   * Открывает визард для Cal ID кейса, вводит имя профиля и загружает ECM- и TCM-файлы на шаге 3.
   */
  async openCaseUploadStep(): Promise<void> {
    // Шаг 1 визарда игнорирует "Next", пока приложение не дочитало конфигурации карт Cal ID.
    const mapConfigs = this.startAppResponseWait(
      data.api.mapConfigs,
      undefined,
      data.fileTransferTimeoutMs,
    );
    await this.openRoute(data.routes.publicRoot);
    await this.checkText(this.activeProfileTab, data.publicTab);
    await this.hover(this.calIdRow);
    await this.click(this.addProfileButton);
    await this.checkText(this.activeTitle, data.stepTitles.review);
    const configs = await mapConfigs();
    await test.step(`Дождаться загрузки конфигураций [путь=${data.api.mapConfigs}]`, () =>
      configs.finished());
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
   * Закрывает визард крестиком без создания профиля, если он открыт.
   */
  async closeWizardIfOpen(): Promise<void> {
    if (!this.loggedIn || this.page.isClosed()) return;
    if (!(await this.wizardCloseButton.count())) return;
    await this.click(this.wizardCloseButton);
    await this.waitFor(this.activeStep, 'detached');
  }

  /**
   * Выполняет Preconditions: вход, скачивание файлов, визард на шаге "3. Upload binary files" с обоими файлами.
   */
  async prepareOemCorrectionsCase(): Promise<void> {
    await this.logIn();
    this.loggedIn = true;
    await this.saveCaseFiles();
    await this.openCaseUploadStep();
  }

  /**
   * Выполняет Cleanup: закрывает визард без создания профиля и удаляет скачанные файлы.
   */
  async cleanUpOemCorrectionsCase(): Promise<void> {
    await cleanUpAll([() => this.closeWizardIfOpen(), () => this.deleteDownloadedFiles()]);
  }

  /**
   * Сценарий AA-900412-001: "Yes" оставляет "Perform file corrections" выключенным, "No" включает его.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkOemCorrections({
    oemCorrectionsPage: page,
    expectedResult,
  }: OemCorrectionsFixtures): Promise<void> {
    const { expected } = data;

    // 1.1, до выбора: ни одного ответа OEM, оба переключателя выключены.
    for (const kind of ['ecm', 'tcm'] as const) {
      await page.checkVisibility(page.getOemRadio(kind, 'yes'), expected.ecmYes);
      await page.checkVisibility(page.getOemRadio(kind, 'no'), expected.ecmYes);
      await page.checkElementCount(page.getSelectedOemDots(kind), 0, expected.ecmYes);
      await page.checkCheckbox(page.getCorrectionsSwitch(kind), { not: true }, expected.ecmYes);
    }

    // Шаг 1: "Yes" для ECM.
    await page.click(page.getOemRadio('ecm', 'yes').locator('label'));
    await page.checkClass(
      page.getOemRadio('ecm', 'yes').locator('.dot'),
      /\bchecked\b/,
      expected.ecmYes,
    );
    await page.checkElementCount(page.getSelectedOemDots('ecm'), 1, expected.ecmYes);
    await page.checkCheckbox(page.getCorrectionsSwitch('ecm'), { not: true }, expected.ecmYes);

    // Шаг 2: "No" для TCM.
    await page.click(page.getOemRadio('tcm', 'no').locator('label'));
    await page.checkClass(
      page.getOemRadio('tcm', 'no').locator('.dot'),
      /\bchecked\b/,
      expected.tcmNo,
    );
    await page.checkElementCount(page.getSelectedOemDots('tcm'), 1, expected.tcmNo);
    await page.checkCheckbox(page.getCorrectionsSwitch('tcm'), {}, expectedResult);
  }
}
