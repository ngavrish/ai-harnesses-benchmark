import { open, rm } from 'node:fs/promises';
import { test, type Locator } from '@playwright/test';
import { CLOUD_PIDS_SIZE_ERROR as data } from '../testdata/cloudPidsSizeError.js';
import { CloudPidsExtensionErrorPage } from './CloudPidsExtensionErrorPage.js';

type CloudPidsSizeErrorFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsSizeErrorFixtures.js').test>[2]
>[0];

/** Вкладка "PUBLIC" раздела "Cloud-Based Data For Mobile Apps": ограничение размера архива. */
export class CloudPidsSizeErrorPage extends CloudPidsExtensionErrorPage {
  /** Путь к созданному тестовому архиву 301 MB. */
  private archivePath = '';

  /**
   * Находит выбранный тестовый архив в поле загрузки (атрибут title — полное имя файла).
   * @returns Локатор имени выбранного файла.
   */
  override get selectedFileName(): Locator {
    return this.uploadField.locator(
      `app-single-file app-truncate-text-middle[title="${data.testFile.name}"]`,
    );
  }

  /**
   * Выполняет Preconditions: создаёт тестовый архив 301 MB, входит администратором
   * и открывает вкладку "PUBLIC".
   */
  override async prepareCase(): Promise<void> {
    await this.createTestArchive();
    await super.prepareCase();
  }

  /**
   * Создаёт тестовый архив "AA-901268.7z" размером 301 MB в папке результатов теста.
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

  /** Cleanup подготовки: удаляет тестовый архив; данные стенда кейс не меняет. */
  async removeTestArchive(): Promise<void> {
    if (!this.archivePath) return;
    await test.step(`Очистить тестовый архив [файл=${data.testFile.name}]`, async () => {
      await rm(this.archivePath, { force: true });
    });
  }

  /**
   * Шаг 1: выбирает архив 301 MB через ссылку выбора файла и ждёт его появления
   * в поле загрузки. "Submit" не нажимается.
   */
  async attachOversizedArchive(): Promise<void> {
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
   * Сценарий AA-901268-001: архив "AA-901268.7z" размером 301 MB в поле загрузки вкладки "PUBLIC".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 1.1.
   */
  static async checkOversizedUploadError({
    cloudPidsSizeErrorPage: page,
    expectedResult,
  }: CloudPidsSizeErrorFixtures): Promise<void> {
    await page.attachOversizedArchive();
    await page.checkSizeError(expectedResult);
  }
}
