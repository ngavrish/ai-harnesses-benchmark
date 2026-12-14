import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { test, type Locator } from '@playwright/test';
import { createRunName } from '../testdata/runData.js';
import { SECURITY_KEY_UPLOAD as data } from '../testdata/securityKeyUpload.js';
import { SecurityKeyDownloadPage } from './SecurityKeyDownloadPage.js';

type SecurityKeyUploadFixtures = Parameters<
  Parameters<typeof import('../testdata/securityKeyUploadFixtures.js').test>[2]
>[0];

/** Файл конфигурации "Security Key": имя, под которым он загружается, и содержимое. */
export type ConfigurationFile = { name: string; content: Buffer };

/**
 * Страница "Security Key" для кейса загрузки файла конфигурации: сохранение исходного файла,
 * загрузка копии кнопкой "Submit" и возврат исходного файла.
 */
export class SecurityKeyUploadPage extends SecurityKeyDownloadPage {
  /** Исходный файл конфигурации стенда (имя на стенде и содержимое). */
  originalFile?: ConfigurationFile;

  /** Копия исходного файла "AA-901221-new" с меткой прогона. */
  newFile?: ConfigurationFile;

  /** Признак того, что на стенде загружен файл теста и исходный нужно вернуть. */
  private replaced = false;

  /**
   * Находит поле "Drag and drop configuration file here or select a file".
   * @returns Локатор блока загрузки файла.
   */
  get fileUploader(): Locator {
    return this.page.locator('app-security-key app-file-uploader');
  }

  /**
   * Находит поле выбора файла конфигурации.
   * @returns Локатор input[type=file] страницы.
   */
  get fileInput(): Locator {
    return this.page.locator('app-security-key input[type=file]');
  }

  /**
   * Находит кнопку "Submit".
   * @returns Локатор кнопки.
   */
  get submitButton(): Locator {
    return this.page
      .locator('app-security-key app-button')
      .filter({ hasText: data.submitButtonText });
  }

  /**
   * Выполняет Preconditions: вход администратора, открытие "Security Key", проверка файла текущей
   * конфигурации, поля загрузки и кнопки "Submit", скачивание исходного файла и подготовка его копии
   * "AA-901221-new" с тем же расширением и содержимым.
   * @param originalPath Путь, куда сохраняется исходный файл.
   */
  async prepareUploadCase(originalPath: string): Promise<void> {
    await this.prepareCase();
    await this.checkTextContains(this.fileUploader, data.uploadPlaceholder);
    await this.checkVisibility(this.submitButton);
    const download = await this.saveCurrentFile();
    if (!download) throw new Error('Исходный файл "Security Key" не скачан');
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
   * Выбирает файл конфигурации в поле загрузки страницы.
   * @param file Файл конфигурации.
   */
  async selectConfigurationFile(file: ConfigurationFile): Promise<void> {
    await test.step(`Выбрать файл конфигурации [файл=${file.name}]`, () =>
      this.fileInput.setInputFiles({
        name: file.name,
        mimeType: data.fileMimeType,
        buffer: file.content,
      }));
  }

  /**
   * Нажимает "Submit" и дожидается ответа на сохранение файла.
   * @param file Загружаемый файл конфигурации.
   */
  async submitConfigurationFile(file: ConfigurationFile): Promise<void> {
    const saved = this.page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === data.api.upload &&
        response.request().method() === 'POST',
      { timeout: data.uploadTimeoutMs },
    );
    this.replaced = true;
    await this.click(this.submitButton);
    const response =
      await test.step(`Дождаться сохранения файла [api=${data.api.upload}, файл=${file.name}]`, () =>
        saved);
    if (!response.ok()) {
      throw new Error(
        `Файл конфигурации не сохранён: ${response.status()} ${await response.text()}`,
      );
    }
  }

  /**
   * Cleanup: открывает "Security Key", загружает исходный файл обратно и нажимает "Submit".
   */
  async restoreOriginalFile(): Promise<void> {
    const original = this.originalFile;
    if (!this.replaced || !original) return;
    await this.openSecurityKey();
    await this.selectConfigurationFile(original);
    await this.submitConfigurationFile(original);
    await this.checkText(this.fileNameLink, original.name);
    this.replaced = false;
  }

  /**
   * Сценарий AA-901221-001: после загрузки копии "AA-901221-new" и нажатия "Submit" текущим файлом
   * конфигурации на странице показано имя нового файла.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkUploadedFileName({
    securityKeyUploadPage: page,
    expectedResult,
  }: SecurityKeyUploadFixtures): Promise<void> {
    const newFile = page.newFile;
    if (!newFile) throw new Error('Копия файла конфигурации не подготовлена');
    // Шаг 1: загрузка файла "AA-901221-new" через поле загрузки.
    await page.selectConfigurationFile(newFile);
    // Шаг 2: "Submit".
    await page.submitConfigurationFile(newFile);
    // 2.1: файл загружен, текущим файлом конфигурации на странице показано имя нового файла
    // (итоговый шаг называется текстом пункта 2.1 из expectedResult).
    await page.checkText(page.fileNameLink, newFile.name, expectedResult);
  }
}
