import { test } from '@playwright/test';
import { CLOUD_PIDS_PUBLIC_FILE_COUNT_ERROR as data } from '../testdata/cloudPidsPublicFileCountError.js';
import { CloudPidsPublicCorruptArchivePage } from './CloudPidsPublicCorruptArchivePage.js';

type CloudPidsPublicFileCountErrorFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsPublicFileCountErrorFixtures.js').test>[2]
>[0];

/**
 * Вкладка "PUBLIC" раздела "Cloud-Based Data For Mobile Apps" в сессии администратора:
 * выбор архива с более чем 1 300 000 файлов в поле загрузки и ошибка количества файлов.
 * Вход, открытие вкладки и локаторы поля загрузки — из CloudPidsPublicCorruptArchivePage.
 */
export class CloudPidsPublicFileCountErrorPage extends CloudPidsPublicCorruptArchivePage {
  /** Preconditions: вход администратором, стартовая страница — вкладка "PUBLIC". */
  async openStartPage(): Promise<void> {
    await this.logIn();
    await this.openPublicTab();
  }

  /**
   * Шаг 1: выбирает в поле загрузки архив "AA-901269.7z" с 1 300 001 файлом и ждёт ответа
   * предзагрузки (стенд проверяет число файлов сразу при выборе).
   */
  async attachManyFilesArchive(): Promise<void> {
    const file = data.testFile;
    const preUpload = this.waitForApi(data.api.preUpload, 'POST');
    await test.step(`Выбрать файл конфигурации [файл=${file.name}]`, () =>
      this.fileInput.setInputFiles(file));
    await this.waitForApiResponse(preUpload, data.api.preUpload);
    await this.waitFor(this.findSelectedFile(file.name));
  }

  /**
   * Сценарий AA-901269-001: загрузка архива с 1 300 001 файлом на вкладке "PUBLIC".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 1.1.
   */
  static async checkFileCountErrorShown({
    cloudPidsPublicFileCountErrorPage: page,
    expectedResult,
  }: CloudPidsPublicFileCountErrorFixtures): Promise<void> {
    // Шаг 1: загрузить в поле загрузки архив "AA-901269.7z" с 1 300 001 файлом.
    await page.attachManyFilesArchive();
    // 1.1: в поле загрузки — ошибка количества файлов (подсказка значка ошибки у выбранного файла).
    await page.checkVisibility(page.errorIconImage, data.expected11);
    await page.hover(page.errorIconImage);
    await page.checkVisibility(page.uploadErrorText, data.expected11);
    await page.checkText(page.uploadErrorText, data.fileCountError, expectedResult);
  }
}
