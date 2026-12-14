import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { test, type Locator } from '@playwright/test';
import { ADMIN_CONFIG_FUNCTIONALITY_DOWNLOAD as pageData } from '../testdata/adminConfigFunctionalityDownload.js';
import { ADMIN_CONFIG_FUNCTIONALITY_UPLOAD as data } from '../testdata/adminConfigFunctionalityUpload.js';
import { createRunName } from '../testdata/runData.js';
import { AdminConfigFunctionalityDownloadPage } from './AdminConfigFunctionalityDownloadPage.js';

type AdminConfigFunctionalityUploadFixtures = Parameters<
  Parameters<typeof import('../testdata/adminConfigFunctionalityUploadFixtures.js').test>[2]
>[0];

/** Файл конфигурации: имя, под которым он загружается, и содержимое. */
export type ConfigurationFile = { name: string; content: Buffer };

/** Ответ стенда на сохранение файла (кнопка "Submit"). */
type SubmitResult = { status: number; body: string };

/**
 * Страница "Admin-Configurable Functionality" для кейса загрузки файла конфигурации: сохранение исходного
 * файла, загрузка копии с подтверждением "Confirm" и кнопкой "Submit", возврат исходного файла.
 */
export class AdminConfigFunctionalityUploadPage extends AdminConfigFunctionalityDownloadPage {
  /** Исходный файл конфигурации стенда (имя на стенде и содержимое). */
  originalFile?: ConfigurationFile;

  /** Копия исходного файла "AA-901233 config" с меткой прогона. */
  newFile?: ConfigurationFile;

  /** Признак того, что стенд принял файл теста и исходный нужно вернуть. */
  private replaced = false;

  /**
   * Находит область "Drag and drop configuration file here".
   * @returns Локатор блока загрузки файла.
   */
  get fileUploader(): Locator {
    return this.page.locator('app-config-functionality app-file-uploader');
  }

  /**
   * Находит поле выбора файла конфигурации.
   * @returns Локатор input[type=file] страницы.
   */
  get fileInput(): Locator {
    return this.page.locator('app-config-functionality input[type=file]');
  }

  /**
   * Находит кнопку "Confirm" окна "CONFIRMATION".
   * @returns Локатор кнопки.
   */
  get confirmButton(): Locator {
    return this.page
      .locator('app-confirm-modal app-button')
      .filter({ hasText: data.confirmButtonText });
  }

  /**
   * Находит кнопку "Submit".
   * @returns Локатор кнопки.
   */
  get submitButton(): Locator {
    return this.page
      .locator('app-config-functionality app-button')
      .filter({ hasText: data.submitButtonText });
  }

  /**
   * Выполняет Preconditions: вход администратора, открытие раздела, скачивание исходного файла нажатием на
   * имя и подготовка копии "AA-901233 config" с тем же содержимым.
   * @param originalPath Путь, куда сохраняется исходный файл.
   */
  async prepareUploadCase(originalPath: string): Promise<void> {
    await this.prepareCase();
    await this.checkTextContains(this.fileUploader, data.uploadPlaceholder);
    const download = await this.saveCurrentFile();
    if (!download) throw new Error('Исходный файл конфигурации не скачан');
    const name = download.suggestedFilename();
    const content =
      await test.step(`Запомнить исходный файл конфигурации [файл=${name}]`, async () => {
        const failure = await download.failure();
        if (failure) throw new Error(`Исходный файл не скачан: ${failure}`);
        await download.saveAs(originalPath);
        return readFile(originalPath);
      });
    this.originalFile = { name, content };
    this.newFile = {
      name: `${createRunName(data.newFileBaseName)}${extname(name)}`,
      content: Buffer.from(content),
    };
  }

  /**
   * Загружает файл в область "Drag and drop configuration file here" и нажимает "Confirm" в окне
   * "CONFIRMATION".
   * @param file Файл конфигурации.
   */
  async selectConfigurationFile(file: ConfigurationFile): Promise<void> {
    await test.step(`Выбрать файл конфигурации [файл=${file.name}]`, () =>
      this.fileInput.setInputFiles({
        name: file.name,
        mimeType: data.fileMimeType,
        buffer: file.content,
      }));
    await this.click(this.confirmButton);
    await this.checkTextContains(this.fileUploader, file.name);
  }

  /**
   * Нажимает "Submit" и дожидается ответа на сохранение файла.
   * @param file Загружаемый файл конфигурации.
   * @returns Код и тело ответа стенда.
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
   * Обновляет страницу и дожидается данных текущего файла.
   */
  async loadPageAgain(): Promise<void> {
    const fileInfo = this.page.waitForResponse(
      (response) => new URL(response.url()).pathname === pageData.api.fileInfo && response.ok(),
      { timeout: pageData.loginTimeoutMs },
    );
    await test.step(`Открыть страницу повторно [путь=${pageData.routes.adminConfigFunctionality}]`, () =>
      this.page.reload({ timeout: pageData.loginTimeoutMs }));
    await test.step(`Дождаться данных текущего файла [api=${pageData.api.fileInfo}]`, () =>
      fileInfo);
  }

  /**
   * Cleanup: открывает раздел, загружает исходный файл обратно, подтверждает и нажимает "Submit".
   */
  async restoreOriginalFile(): Promise<void> {
    const original = this.originalFile;
    if (!this.replaced || !original) return;
    await this.openAdminConfigFunctionality();
    await this.selectConfigurationFile(original);
    const result = await this.submitConfigurationFile(original);
    if (result.status >= 400) {
      throw new Error(`Исходный файл не возвращён: ${result.status} ${result.body}`);
    }
    await this.checkText(this.fileNameLink, original.name);
    this.replaced = false;
  }

  /**
   * Сценарий AA-901233-001: после загрузки копии "AA-901233 config", "Confirm" и "Submit" файл принят без
   * ошибки и его имя показано текущим файлом, в том числе после обновления страницы.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkUploadedFileName({
    adminConfigFunctionalityUploadPage: page,
    expectedResult,
  }: AdminConfigFunctionalityUploadFixtures): Promise<void> {
    const newFile = page.newFile;
    if (!newFile) throw new Error('Копия файла конфигурации не подготовлена');
    // Шаг 1: загрузка файла "AA-901233 config" и "Confirm" в окне "CONFIRMATION".
    await page.selectConfigurationFile(newFile);
    // Шаг 2: "Submit".
    const result = await page.submitConfigurationFile(newFile);
    // 2.1: файл принят без сообщения об ошибке (ответ стенда успешный).
    await page.checkDeepEqual(
      { accepted: result.status < 400, error: result.status < 400 ? '' : result.body },
      { accepted: true, error: '' },
      'Ответ стенда на сохранение файла',
      data.expected.accepted,
    );
    // 2.1: текущим файлом на странице показано имя нового файла.
    await page.checkText(page.fileNameLink, newFile.name, data.expected.newFileName);
    // Шаг 3: обновление страницы.
    await page.loadPageAgain();
    // 3.1: после обновления текущим файлом по-прежнему показано имя нового файла
    // (итоговый шаг называется текстом пункта 3.1 из expectedResult).
    await page.checkText(page.fileNameLink, newFile.name, expectedResult);
  }
}
