import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { test, type Locator } from '@playwright/test';
import { FILE_CORRECTIONS_DOWNLOAD } from '../testdata/fileCorrectionsDownload.js';
import { FILE_CORRECTIONS_UPLOAD as data } from '../testdata/fileCorrectionsUpload.js';
import { createRunName } from '../testdata/runData.w5.js';
import { FileCorrectionsDownloadPage } from './FileCorrectionsDownloadPage.w6.js';

type FileCorrectionsUploadFixtures = Parameters<
  Parameters<typeof import('../testdata/fileCorrectionsUploadFixtures.w6.js').test>[2]
>[0];

/** Файл конфигурации блока: имя, под которым он загружается, и содержимое. */
export type ConfigurationFile = { name: string; content: Buffer };

/** Ответ сервера на сохранение файла блока. */
export type SubmitResult = { status: number; body: string };

/**
 * Раздел "ECU Profile Parameters" для кейса загрузки файла в блоке "PERFORM FILE CORRECTIONS PARAMETER":
 * сохранение исходного файла, загрузка копии кнопкой "Submit" блока и возврат исходного файла.
 */
export class FileCorrectionsUploadPage extends FileCorrectionsDownloadPage {
  /** Исходный файл конфигурации стенда (имя на стенде и содержимое). */
  originalFile?: ConfigurationFile;

  /** Копия исходного файла "AA-901226 corrections" с меткой прогона. */
  newFile?: ConfigurationFile;

  /** Признак того, что стенд принял файл теста и исходный нужно вернуть. */
  private replaced = false;

  /**
   * Находит контейнер блока "PERFORM FILE CORRECTIONS PARAMETER" вместе с его кнопкой "Submit".
   * @returns Локатор контейнера блока.
   */
  get fileCorrectionsContainer(): Locator {
    return this.page.locator('app-file-corrections app-container.page-container').filter({
      has: this.page.locator('app-panel-header', {
        hasText: FILE_CORRECTIONS_DOWNLOAD.blockHeader,
      }),
    });
  }

  /**
   * Находит поле выбора файла в блоке.
   * @returns Локатор input[type=file] блока.
   */
  get fileInput(): Locator {
    return this.fileCorrectionsBlock.locator('app-file-uploader input[type=file]');
  }

  /**
   * Находит кнопку "Submit" блока.
   * @returns Локатор кнопки.
   */
  get submitButton(): Locator {
    return this.fileCorrectionsContainer
      .locator('app-panel-footer app-button')
      .filter({ hasText: data.submitButtonText });
  }

  /**
   * Выполняет Preconditions: вход администратора, открытие "ECU Profile Parameters", скачивание исходного файла
   * блока и подготовка его копии "AA-901226 corrections" с тем же расширением и содержимым.
   * @param originalPath Путь, куда сохраняется исходный файл.
   */
  async prepareUploadCase(originalPath: string): Promise<void> {
    await this.prepareCase();
    const download = await this.saveCurrentFile();
    if (!download) throw new Error('Исходный файл блока не скачан');
    const content =
      await test.step(`Запомнить исходный файл конфигурации [файл=${download.suggestedFilename()}]`, async () => {
        const failure = await download.failure();
        if (failure) throw new Error(`Исходный файл не скачан: ${failure}`);
        await download.saveAs(originalPath);
        return readFile(originalPath);
      });
    const name = download.suggestedFilename();
    this.originalFile = { name, content };
    this.newFile = {
      name: `${createRunName(data.newFileBaseName)}${extname(name)}`,
      content: Buffer.from(content),
    };
  }

  /**
   * Выбирает файл конфигурации в поле загрузки блока.
   * @param file Файл конфигурации.
   */
  async selectConfigurationFile(file: ConfigurationFile): Promise<void> {
    await test.step(`Выбрать файл конфигурации [блок=${FILE_CORRECTIONS_DOWNLOAD.blockName}, файл=${file.name}]`, () =>
      this.fileInput.setInputFiles({
        name: file.name,
        mimeType: data.fileMimeType,
        buffer: file.content,
      }));
  }

  /**
   * Нажимает "Submit" блока и дожидается ответа на сохранение файла.
   * @param file Загружаемый файл конфигурации.
   * @returns Ответ сервера: статус и текст (для ошибки — причина отказа).
   */
  async submitConfigurationFile(file: ConfigurationFile): Promise<SubmitResult> {
    const saved = this.page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === data.api.upload &&
        response.request().method() === 'POST',
      { timeout: data.uploadTimeoutMs },
    );
    await this.click(this.submitButton);
    const response =
      await test.step(`Дождаться сохранения файла [api=${data.api.upload}, файл=${file.name}]`, () =>
        saved);
    if (response.ok()) this.replaced = true;
    return { status: response.status(), body: await response.text() };
  }

  /**
   * Cleanup: открывает "ECU Profile Parameters", загружает исходный файл обратно и нажимает "Submit".
   */
  async restoreOriginalFile(): Promise<void> {
    const original = this.originalFile;
    if (!this.replaced || !original) return;
    await this.openFileCorrections();
    await this.selectConfigurationFile(original);
    const result = await this.submitConfigurationFile(original);
    if (result.status >= 400) {
      throw new Error(`Исходный файл не возвращён: ${result.status} ${result.body}`);
    }
    await this.checkText(this.fileNameLink, original.name);
    this.replaced = false;
  }

  /**
   * Сценарий AA-901226-001: после загрузки копии "AA-901226 corrections" и нажатия "Submit" текущим файлом
   * конфигурации в блоке "PERFORM FILE CORRECTIONS PARAMETER" показано имя нового файла.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkUploadedFileName({
    fileCorrectionsUploadPage: page,
    expectedResult,
  }: FileCorrectionsUploadFixtures): Promise<void> {
    const newFile = page.newFile;
    if (!newFile) throw new Error('Копия файла конфигурации не подготовлена');
    // Шаг 1: загрузка файла "AA-901226 corrections" в блоке.
    await page.selectConfigurationFile(newFile);
    // Шаг 2: "Submit".
    await page.submitConfigurationFile(newFile);
    // 2.1: файл загружен, текущим файлом конфигурации в блоке показано имя нового файла
    // (итоговый шаг называется текстом пункта 2.1 из expectedResult).
    await page.checkText(page.fileNameLink, newFile.name, expectedResult);
  }
}
