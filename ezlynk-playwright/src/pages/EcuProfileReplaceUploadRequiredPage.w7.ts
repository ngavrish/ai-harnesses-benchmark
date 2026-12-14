import {
  test,
  type Download,
  type FileChooser,
  type Locator,
  type Response,
} from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { expect } from '../uiFixtures.w7-1.js';
import { ECU_PROFILE_REPLACE_UPLOAD_REQUIRED as data } from '../testdata/ecuProfileReplaceUploadRequired.w7.js';
import { cleanUpAll } from '../testdata/cleanup.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w7-1.js';

type ReplaceUploadRequiredFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileReplaceUploadRequiredFixtures.w7.js').test>[2]
>[0];

type FileKind = keyof typeof data.files;

/**
 * Формирует регулярное выражение точного совпадения текста с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactPattern(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Шаг "2. Upload binary files" визарда замены профиля "AAT-REAL ECMTCM 1" до загрузки файлов
 * и подготовка кейса AA-900519-001 (обязательный BIN-файл, выбор файла в диалоге и перетаскиванием).
 * Все данные берутся с экрана: строка профиля ищется прокруткой таблицы папки, id — из test-id строки.
 */
export class EcuProfileReplaceUploadRequiredPage extends EcuProfileBinaryDownloadPage {
  /** Вход выполнен: без него уборка на стенде невозможна. */
  private sessionStarted = false;

  /** Скачанные файлы профиля "AAT-REAL ECMTCM 1" по модулю. */
  private readonly sourceFiles = new Map<FileKind, Download>();

  /**
   * Находит строки таблицы папки Cal ID.
   * @returns Локатор строк таблицы.
   */
  get tableRows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Находит строку профиля "AAT-REAL ECMTCM 1" в таблице папки по точному имени.
   * @returns Локатор строки профиля.
   */
  get sourceProfileRow(): Locator {
    return this.page.locator('app-table-body-row[test-id^="ecu_profile_id_"]').filter({
      has: this.page.locator('.profile-name-link', {
        hasText: formatExactPattern(data.sourceProfileName),
      }),
    });
  }

  /**
   * Находит кнопку 3dot на вкладке INFO профиля.
   * @returns Локатор иконки меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-icon');
  }

  /**
   * Находит пункт открытого контекстного меню по тексту.
   * @param text Текст пункта меню.
   * @returns Локатор пункта меню.
   */
  getMenuItem(text: string): Locator {
    return this.page.locator('app-context-menu-item').filter({ hasText: formatExactPattern(text) });
  }

  /**
   * Находит видимый шаг визарда замены профиля.
   * @returns Локатор активного шага.
   */
  get activeStep(): Locator {
    return this.page.locator(
      'app-replace-ecu-profile-wizard app-modal-wizard-step:not(.hidden-step)',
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
   * @param text Текст кнопки.
   * @returns Локатор кнопки шага.
   */
  getActiveButton(text: string): Locator {
    return this.activeStep.locator('app-button').filter({ hasText: formatExactPattern(text) });
  }

  /**
   * Находит отметку тоггла "Create a new profile" шага "1. Choose replacement option".
   * @returns Локатор точки переключателя.
   */
  get creatingToggleDot(): Locator {
    return this.activeStep.locator('app-radio[test-id$="_radio_type-creating"] .dot');
  }

  /**
   * Находит крестик закрытия визарда на видимом шаге.
   * @returns Локатор кнопки закрытия.
   */
  get wizardCloseButton(): Locator {
    return this.activeStep.locator('app-modal-close-button');
  }

  /**
   * Находит блок загрузки файла шага "2. Upload binary files".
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
   * Находит чекбокс "Use existing file" блока загрузки.
   * @param kind Тип файла: ECM или TCM.
   * @returns Локатор компонента чекбокса.
   */
  getUseExistingBox(kind: FileKind): Locator {
    return this.getUploadBlock(kind).locator('app-check-box[formcontrolname="useExisting"]');
  }

  /**
   * Находит область загрузки файла блока.
   * @param kind Тип файла: ECM или TCM.
   * @returns Локатор области загрузки.
   */
  getUploadArea(kind: FileKind): Locator {
    return this.getUploadBlock(kind).locator('app-file-uploader .file-uploader-container');
  }

  /**
   * Находит имя загруженного файла блока (полное имя — в атрибуте title).
   * @param kind Тип файла: ECM или TCM.
   * @returns Локатор имени файла.
   */
  getUploadedFileName(kind: FileKind): Locator {
    return this.getUploadBlock(kind).locator('app-single-file app-truncate-text-middle');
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
   * Находит подпись "Perform file corrections" блока загрузки.
   * @param kind Тип файла: ECM или TCM.
   * @returns Локатор подписи переключателя.
   */
  getCorrectionsLabel(kind: FileKind): Locator {
    return this.getUploadBlock(kind).locator('.correction__text');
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
   * Находит ошибку футера видимого шага рядом с кнопкой "Next".
   * @returns Локатор текста ошибки.
   */
  get footerError(): Locator {
    return this.activeStep.locator('app-modal-footer app-modal-footer-error');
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
   * Открывает папку Cal ID на PUBLIC с сортировкой по имени по убыванию и догружает порции до строки;
   * если строки нет (порция оборвалась), папка открывается заново.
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
   * Находит id профиля "AAT-REAL ECMTCM 1" по атрибуту test-id его строки в таблице PUBLIC.
   * @returns Идентификатор профиля.
   */
  async readSourceProfileId(): Promise<number> {
    const row = this.sourceProfileRow.first();
    await this.openFolderAtRow(row);
    const testId = await this.getAttribute(row, 'test-id', { required: true });
    const id = Number(/^ecu_profile_id_(\d+)$/.exec(testId)?.[1]);
    if (!Number.isInteger(id)) throw new Error(`Строка без id профиля: test-id=${testId}`);
    return id;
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
      new RegExp(`${file.name.replace(/\./g, '\\.')}$`),
      `имя скачанного ${kind}-файла`,
    );
  }

  /**
   * Читает байты скачанного файла модуля.
   * @param kind Тип файла: ECM или TCM.
   * @returns Содержимое файла.
   */
  async readSourceFile(kind: FileKind): Promise<Buffer> {
    const download = this.sourceFiles.get(kind);
    if (!download) throw new Error(`Файл ${data.files[kind].name} не скачан`);
    return readFile(await download.path());
  }

  /**
   * Начинает ожидание проверки файла стендом после его загрузки в блок: запрос отправляет само приложение.
   * @param kind Тип файла: ECM или TCM.
   * @returns Функция ожидания ответа проверки.
   */
  waitForFileValidation(kind: FileKind): () => Promise<Response> {
    const path = data.files[kind].validatePath;
    const pending = this.page.waitForResponse(
      (response) => new URL(response.url()).pathname === path,
      {
        timeout: data.fileTransferTimeoutMs,
      },
    );
    pending.catch(() => undefined);
    return () => test.step(`Дождаться HTTP-ответа [путь=${path}]`, () => pending);
  }

  /**
   * Нажимает область загрузки блока и дожидается диалога выбора файла.
   * @param kind Тип файла: ECM или TCM.
   * @returns Открытый диалог выбора файла.
   */
  async openFileChooser(kind: FileKind): Promise<FileChooser> {
    const chooser = this.page.waitForEvent('filechooser', { timeout: data.listTimeoutMs });
    chooser.catch(() => undefined);
    await this.click(this.getUploadArea(kind));
    return test.step(`Дождаться диалога выбора файла [модуль=${kind}]`, () => chooser);
  }

  /**
   * Читает заголовок блока загрузки, которому принадлежит поле файла диалога.
   * @param chooser Открытый диалог выбора файла.
   * @returns Текст заголовка блока или пустая строка.
   */
  async readChooserBlockTitle(chooser: FileChooser): Promise<string> {
    const multiple = chooser.isMultiple();
    return test.step(`Прочитать блок поля диалога выбора файла [несколько=${multiple}]`, () =>
      chooser
        .element()
        .evaluate(
          (input) =>
            (input as Element)
              .closest('app-ecu-profile-binary-file-upload')
              ?.querySelector('app-modal-body-title .title')
              ?.textContent?.trim() ?? '',
        ));
  }

  /**
   * Выбирает скачанный файл в открытом диалоге и дожидается проверки файла стендом.
   * @param chooser Открытый диалог выбора файла.
   * @param kind Тип файла: ECM или TCM.
   */
  async selectChooserFile(chooser: FileChooser, kind: FileKind): Promise<void> {
    const file = data.files[kind];
    const buffer = await this.readSourceFile(kind);
    const validated = this.waitForFileValidation(kind);
    await test.step(`Выбрать файл в диалоге [файл=${file.name}]`, async () => {
      await chooser.setFiles({ name: file.name, mimeType: 'application/octet-stream', buffer });
    });
    const response = await validated();
    await this.checkEqual(response.ok(), true, `проверка ${kind}-файла принята стендом`);
  }

  /**
   * Перетаскивает скачанный файл в область загрузки блока: события dragenter, dragover и drop
   * с файлом в DataTransfer, как при перетаскивании из файлового менеджера.
   * @param kind Тип файла: ECM или TCM.
   */
  async performFileDrop(kind: FileKind): Promise<void> {
    const file = data.files[kind];
    const content = (await this.readSourceFile(kind)).toString('base64');
    const validated = this.waitForFileValidation(kind);
    const area = this.getUploadArea(kind);
    await this.performAction(`Выполнить перетаскивание файла [файл=${file.name}]`, async () => {
      const transfer = await this.page.evaluateHandle(
        ({ name, base64 }) => {
          const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
          const dataTransfer = new DataTransfer();
          dataTransfer.items.add(new File([bytes], name, { type: 'application/octet-stream' }));
          return dataTransfer;
        },
        { name: file.name, base64: content },
      );
      for (const type of ['dragenter', 'dragover', 'drop']) {
        await area.dispatchEvent(type, { dataTransfer: transfer });
      }
      await transfer.dispose();
    });
    const response = await validated();
    await this.checkEqual(response.ok(), true, `проверка ${kind}-файла принята стендом`);
  }

  /**
   * Проверяет блок с загруженным файлом: имя файла, вопрос OEM без выбора и выключенные коррекции.
   * @param kind Тип файла: ECM или TCM.
   * @param expectedResult Пункт Expected results кейса.
   */
  async checkUploadedFileBlock(kind: FileKind, expectedResult: string): Promise<void> {
    const block = this.getUploadBlock(kind);
    await this.checkVisibility(this.getUploadedFileName(kind), expectedResult);
    await this.checkAttribute(
      this.getUploadedFileName(kind),
      'title',
      formatExactPattern(data.files[kind].name),
      {},
      expectedResult,
    );
    await this.checkText(block.locator('.oem .oem-text'), data.oemQuestion, expectedResult);
    await this.checkElementCount(block.locator('.oem app-radio .dot'), 2, expectedResult);
    await this.checkElementCount(this.getSelectedOemDots(kind), 0, expectedResult);
    await this.checkText(this.getCorrectionsLabel(kind), data.correctionsLabel, expectedResult);
    await this.checkCheckbox(this.getCorrectionsSwitch(kind), { not: true }, expectedResult);
  }

  /**
   * Закрывает визард замены крестиком без подтверждения замены, если он открыт.
   */
  async closeReplaceWizard(): Promise<void> {
    if (!this.sessionStarted || this.page.isClosed()) return;
    if (!(await this.wizardCloseButton.count())) return;
    await this.click(this.wizardCloseButton);
    await this.waitFor(this.activeStep, 'detached');
  }

  /**
   * Выполняет Preconditions: вход, скачивание ECM- и TCM-файлов, вкладка INFO "AAT-REAL ECMTCM 1".
   */
  async prepareUploadRequiredCase(): Promise<void> {
    await this.logIn();
    this.sessionStarted = true;
    await this.restoreAccountPasswordMethod();
    const id = await this.readSourceProfileId();
    await this.openRoute(`${data.routes.publicFolder}/profile/${id}/files`);
    await this.saveSourceFile('ecm');
    await this.saveSourceFile('tcm');
    await this.openRoute(`${data.routes.publicFolder}/profile/${id}/info`);
    await this.waitFor(this.profileMenuButton);
  }

  /**
   * Выполняет Cleanup: закрывает визард без замены и удаляет скачанные файлы.
   */
  async cleanUpUploadRequiredCase(): Promise<void> {
    await cleanUpAll([() => this.closeReplaceWizard(), () => this.deleteDownloadedFiles()]);
  }

  /**
   * Сценарий AA-900519-001: шаг "2. Upload binary files" визарда замены требует BIN-файл и после
   * выбора ECM-файла в диалоге и перетаскивания TCM-файла показывает вопрос OEM и коррекции.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkReplaceUploadRequired({
    replaceUploadRequiredPage: page,
    expectedResult,
  }: ReplaceUploadRequiredFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: 3dot.
    await page.click(page.profileMenuButton);
    await page.checkVisibility(page.getMenuItem(data.replaceOption), expected.dropdown);

    // Шаг 2: "Replace profile".
    await page.click(page.getMenuItem(data.replaceOption));
    await page.checkText(page.activeTitle, data.stepTitles.option, expected.optionStep);
    await page.checkClass(page.creatingToggleDot, /\bchecked\b/, expected.optionStep);

    // Шаг 3: Next при "Create a new profile".
    await page.click(page.getActiveButton(data.nextButton));
    await page.checkText(page.activeTitle, data.stepTitles.upload, expected.uploadStep);
    for (const kind of ['ecm', 'tcm'] as const) {
      await page.checkVisibility(page.getUploadBlock(kind), expected.uploadStep);
      await page.checkVisibility(page.getUploadArea(kind), expected.uploadStep);
      await page.checkText(
        page.getUseExistingBox(kind).locator('.content'),
        data.useExistingLabel,
        expected.uploadStep,
      );
      await page.checkCheckbox(
        page.getUseExistingBox(kind).locator('input[type="checkbox"]'),
        { not: true },
        expected.uploadStep,
      );
    }

    // Шаг 4: Next без файлов.
    await page.click(page.getActiveButton(data.nextButton));
    await page.checkText(page.footerError, data.noFileError, expected.noFileError);
    await page.checkText(page.activeTitle, data.stepTitles.upload, expected.noFileError);
    await page.checkElementCount(page.getUploadedFileName('ecm'), 0, expected.noFileError);

    // Шаг 5: область загрузки ECM.
    const chooser = await page.openFileChooser('ecm');
    const chooserBlock = await page.readChooserBlockTitle(chooser);
    await page.checkPattern(
      chooserBlock,
      data.files.ecm.uploadBlock,
      'блок поля диалога выбора файла',
      expected.fileDialog,
    );

    // Шаг 6: выбрать F1112C67E.bin.
    await page.selectChooserFile(chooser, 'ecm');
    await page.checkUploadedFileBlock('ecm', expected.ecmFile);

    // Шаг 7: перетащить TCM-файл.
    await page.performFileDrop('tcm');
    await page.checkUploadedFileBlock('tcm', expectedResult);
  }
}
