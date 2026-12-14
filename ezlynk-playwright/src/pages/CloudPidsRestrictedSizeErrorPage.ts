import { open, rm } from 'node:fs/promises';
import { test, type Locator } from '@playwright/test';
import { CLOUD_PIDS_RESTRICTED_SIZE_ERROR as data } from '../testdata/cloudPidsRestrictedSizeError.js';
import { CloudPidsRestrictedExtensionErrorPage } from './CloudPidsRestrictedExtensionErrorPage.js';

type CloudPidsRestrictedSizeErrorFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsRestrictedSizeErrorFixtures.js').test>[2]
>[0];

/** Фильтр запроса предварительной загрузки архива из поля "CONFIGURATION FILE". */
const PRE_UPLOAD_REQUEST = { method: 'POST', pathname: data.preUploadApiPath };

/** Визард "1. ADD RESTRICTED CONFIGURATION" вкладки "RESTRICTED": ограничение размера архива. */
export class CloudPidsRestrictedSizeErrorPage extends CloudPidsRestrictedExtensionErrorPage {
  /** Путь к созданному тестовому архиву 301 MB. */
  private archivePath = '';

  /**
   * Находит выбранный тестовый архив в поле "CONFIGURATION FILE" (title — полное имя файла).
   * @returns Локатор имени выбранного файла.
   */
  override get selectedFileName(): Locator {
    return this.uploadField.locator(
      `app-single-file app-truncate-text-middle[title="${data.testFile.name}"]`,
    );
  }

  /**
   * Выполняет Preconditions: создаёт тестовый архив 301 MB, входит администратором,
   * открывает вкладку "RESTRICTED" и окно "1. ADD RESTRICTED CONFIGURATION".
   */
  override async prepareCase(): Promise<void> {
    await this.createTestArchive();
    await super.prepareCase();
  }

  /**
   * Создаёт тестовый архив "AA-901278-003.7z" размером 301 MB в папке результатов теста.
   * Файл разреженный: размер задаётся без записи данных на диск.
   */
  async createTestArchive(): Promise<void> {
    const { name, sizeBytes } = data.testFile;
    this.archivePath = test.info().outputPath(name);
    await test.step(`Выполнить создание тестового архива [файл=${name}, байт=${sizeBytes}]`, async () => {
      const file = await open(this.archivePath, 'w');
      try {
        await file.truncate(sizeBytes);
      } finally {
        await file.close();
      }
    });
  }

  /** Cleanup подготовки: удаляет локальный тестовый архив; данные стенда кейс не меняет. */
  async removeTestArchive(): Promise<void> {
    if (!this.archivePath) return;
    await test.step(`Очистить тестовый архив [файл=${data.testFile.name}]`, async () => {
      await rm(this.archivePath, { force: true });
    });
  }

  /**
   * Шаг 1: выбирает архив 301 MB через ссылку выбора файла поля "CONFIGURATION FILE"
   * и ждёт его появления в поле; с этого момента считает запросы предзагрузки архива.
   */
  async attachOversizedArchive(): Promise<void> {
    this.trackRequests(this.page, PRE_UPLOAD_REQUEST);
    const chooser = this.page.waitForEvent('filechooser', { timeout: data.pageTimeoutMs });
    // Если клик упадёт, ожидание диалога не должно стать необработанным отказом.
    chooser.catch(() => undefined);
    await this.click(this.selectFileLink);
    await test.step(`Выбрать файл в диалоге [файл=${data.testFile.name}]`, async () => {
      await (await chooser).setFiles(this.archivePath);
    });
    await this.waitFor(this.selectedFileName);
  }

  /**
   * Проверяет ошибку размера в поле загрузки: наводит указатель на иконку ошибки поля
   * и одной проверкой сверяет точный текст показанной подсказки.
   * @param expectedResult Текст пункта ожидаемого результата 1.1.
   */
  async checkSizeError(expectedResult: string): Promise<void> {
    const error = this.uploadError;
    await error.hover(error.errorTipIcon);
    await error.checkText(this.shownErrorTip, data.errorText, expectedResult);
  }

  /**
   * Сценарий AA-901278-003: архив "AA-901278-003.7z" размером 301 MB в поле "CONFIGURATION FILE" визарда.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 1.2.
   */
  static async checkOversizedArchiveRejected({
    cloudPidsRestrictedSizeErrorPage: page,
    expectedResult,
  }: CloudPidsRestrictedSizeErrorFixtures): Promise<void> {
    // Шаг 1: архив 301 MB в поле "CONFIGURATION FILE".
    await page.attachOversizedArchive();
    // 1.1: ошибка размера в поле загрузки.
    await page.checkSizeError(data.expectedError);
    // 1.2: архив не принят — не отправлен на предзагрузку, имя не предзаполнено,
    // после "Continue" форма первого окна недействительна и окно деталей не открыто.
    await page.checkValue(page.configurationNameInput, '', data.expected);
    await page.submitFileStep();
    await page.checkVisibility(
      [page.selectedFileName, page.uploadError.errorTipIcon],
      data.expected,
    );
    await page.checkClass(page.fileForm, data.invalidFormClass, data.expected);
    await page.checkClass(page.detailsStep, data.hiddenStepClass, data.expected);
    await page.checkRequestCount(page.page, PRE_UPLOAD_REQUEST, 0, expectedResult);
  }
}
