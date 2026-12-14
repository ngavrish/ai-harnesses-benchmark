import { test, type FileChooser, type Locator, type Response } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { ECU_PROFILE_PROPRIETARY as files } from '../testdata/ecuProfileProprietary.js';
import { ECU_PROFILE_REPLACE_UPLOAD_REQUIRED as data } from '../testdata/ecuProfileReplaceUploadRequired.js';
import { cleanUpAll } from '../testdata/cleanup.js';
import { EcuProfileReplaceOemCorrectionsPage } from './EcuProfileReplaceOemCorrectionsPage.w7.js';

type ReplaceUploadRequiredFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileReplaceUploadRequiredFixtures.js').test>[2]
>[0];

type FileKind = keyof typeof files.files;

type ProfileListBody = { profiles?: Array<{ id: number; name: string }> };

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
 */
export class EcuProfileReplaceUploadRequiredPage extends EcuProfileReplaceOemCorrectionsPage {
  /** Вход выполнен: без него уборка на стенде невозможна. */
  private sessionStarted = false;

  /** Идентификатор профиля "AAT-REAL ECMTCM 1" после чтения списка PUBLIC. */
  private sourceProfileId: number | undefined;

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
   * Находит подпись "Perform file corrections" блока загрузки.
   * @param kind Тип файла: ECM или TCM.
   * @returns Локатор подписи переключателя.
   */
  getCorrectionsLabel(kind: FileKind): Locator {
    return this.getUploadBlock(kind).locator('.correction__text');
  }

  /**
   * Находит ошибку футера видимого шага рядом с кнопкой "Next".
   * @returns Локатор текста ошибки.
   */
  get footerError(): Locator {
    return this.activeStep.locator('app-modal-footer app-modal-footer-error');
  }

  /**
   * Находит id профиля "AAT-REAL ECMTCM 1" в полном списке корня PUBLIC через API стенда.
   * @returns Идентификатор профиля.
   */
  override async findSourceProfileId(): Promise<number> {
    if (this.sourceProfileId !== undefined) return this.sourceProfileId;
    const path = data.api.publicProfiles;
    const body = await test.step(`Прочитать профили корня Cal ID [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Список профилей: HTTP ${response.status}`);
        return (await response.json()) as ProfileListBody;
      }, path));
    const source = (body.profiles ?? []).find((item) => item.name === files.sourceProfileName);
    if (!source) throw new Error(`Нет профиля ${files.sourceProfileName} в PUBLIC ${data.calId}`);
    this.sourceProfileId = source.id;
    return source.id;
  }

  /**
   * Начинает ожидание проверки файла стендом после его загрузки в блок.
   * @param kind Тип файла: ECM или TCM.
   * @returns Функция ожидания ответа проверки.
   */
  waitForFileValidation(kind: FileKind): () => Promise<Response> {
    const path = files.files[kind].validatePath;
    return this.startSlowResponseWait(
      path,
      (response) => new URL(response.url()).pathname === path,
      data.fileTransferTimeoutMs,
    );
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
    const file = files.files[kind];
    const download = this.sourceFiles.get(kind);
    if (!download) throw new Error(`Файл ${file.name} не скачан`);
    const buffer = await readFile(await download.path());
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
    const file = files.files[kind];
    const download = this.sourceFiles.get(kind);
    if (!download) throw new Error(`Файл ${file.name} не скачан`);
    const content = (await readFile(await download.path())).toString('base64');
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
      formatExactPattern(files.files[kind].name),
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
    await this.saveCaseFiles();
    const id = await this.findSourceProfileId();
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
      files.files.ecm.uploadBlock,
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
