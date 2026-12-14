import { open, rm } from 'node:fs/promises';
import { test, type Locator } from '@playwright/test';
import { type ArchiveFile } from '../testdata/cloudPidsRestrictedApplyError.w6.js';
import { CLOUD_PIDS_RESTRICTED_EDIT_SIZE_ERROR as data } from '../testdata/cloudPidsRestrictedEditSizeError.w6.js';
import { CloudPidsRestrictedEditExtensionErrorPage } from './CloudPidsRestrictedEditExtensionErrorPage.w6.js';

type CloudPidsRestrictedEditSizeErrorFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsRestrictedEditSizeErrorFixtures.w6.js').test>[2]
>[0];

/** Фильтр запроса предварительной загрузки архива из поля "CONFIGURATION FILE". */
const PRE_UPLOAD_REQUEST = { method: 'POST', pathname: data.preUploadApiPath };

/**
 * Вкладка "RESTRICTED" в сессии администратора: окно "1. EDIT RESTRICTED CONFIGURATION"
 * собственной тестовой конфигурации и ограничение размера архива. Состояние стенда читается
 * только с экрана и из ответов, которые приложение получает само.
 */
export class CloudPidsRestrictedEditSizeErrorPage extends CloudPidsRestrictedEditExtensionErrorPage {
  /** Архив собственной тестовой конфигурации этого прогона (метка попытки — время создания). */
  override readonly ownArchive: ArchiveFile = data.buildTestArchive(Date.now().toString(36));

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
   * Preconditions: тестовый архив 301 MB, вход администратором, собственная тестовая
   * Restricted-конфигурация через "Add configuration", вкладка "RESTRICTED", поиск по названию →
   * 3dot → "Edit" (окно "1. EDIT RESTRICTED CONFIGURATION").
   */
  override async prepareCase(): Promise<void> {
    await this.createTestArchive();
    await super.prepareCase();
  }

  /**
   * Создаёт тестовый архив "AA-901288-003.7z" размером 301 MB в папке результатов теста.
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

  /** Cleanup подготовки: удаляет локальный тестовый архив. */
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
    const chooser = this.page.waitForEvent('filechooser', { timeout: data.pageLoadTimeoutMs });
    // Если клик упадёт, ожидание диалога не должно стать необработанным отказом.
    chooser.catch(() => undefined);
    await this.click(this.selectFileLink);
    await test.step(`Выбрать файл в диалоге [файл=${data.testFile.name}]`, async () => {
      await (await chooser).setFiles(this.archivePath);
    });
    await this.waitFor(this.selectedFileName);
  }

  /**
   * Проверяет ошибку размера: наводит указатель на иконку ошибки поля
   * и сверяет точный текст показанной подсказки.
   * @param expectedResult Текст пункта ожидаемого результата 1.1.
   */
  async checkSizeError(expectedResult: string): Promise<void> {
    const error = this.uploadError;
    await error.hover(error.errorTipIcon);
    await error.checkText(this.shownErrorTip, data.errorText, expectedResult);
  }

  /**
   * Сценарий AA-901288-003: архив "AA-901288-003.7z" размером 301 MB в окне
   * "1. EDIT RESTRICTED CONFIGURATION".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 1.2.
   */
  static async checkOversizedArchiveRejected({
    cloudPidsRestrictedEditSizeErrorPage: page,
    expectedResult,
  }: CloudPidsRestrictedEditSizeErrorFixtures): Promise<void> {
    // Шаг 1: архив 301 MB в поле "CONFIGURATION FILE".
    await page.attachOversizedArchive();
    // 1.1: ошибка размера в поле загрузки.
    await page.checkSizeError(data.expectedError);
    // 1.2: архив не принят — после "Continue" файл остаётся с ошибкой, окно деталей не открыто,
    // архив не отправлен на предзагрузку.
    await page.clickContinueWithFile();
    await page.checkVisibility(
      [page.selectedFileName, page.uploadError.errorTipIcon],
      data.expected,
    );
    await page.checkClass(page.detailsStep, data.hiddenStepClass, data.expected);
    await page.checkRequestCount(page.page, PRE_UPLOAD_REQUEST, 0, expectedResult);
  }
}
