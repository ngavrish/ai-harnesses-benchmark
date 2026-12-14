import { extname } from 'node:path';
import { readFile } from 'node:fs/promises';
import {
  test,
  type Browser,
  type BrowserContext,
  type Download,
  type Locator,
  type Page,
} from '@playwright/test';
import { WIZARD_CORRECTIONS_REMOVED_CAL_ID as data } from '../testdata/wizardCorrectionsRemovedCalId.w5.js';
import { WebPageObject } from './WebPageObject.w5-1.js';

/** Файл конфигурации блока: имя, под которым он загружается, и содержимое. */
type ConfigurationFile = { name: string; content: Buffer };

/**
 * Отдельная сессия администратора AA в разделе "ECU Profile Parameters": блок
 * "PERFORM FILE CORRECTIONS PARAMETER" — скачивание исходного файла, загрузка копии без записей Cal ID
 * кнопкой "Submit" и возврат исходного файла.
 */
export class FileCorrectionsAdminSession extends WebPageObject {
  private context?: BrowserContext;

  private pageValue?: Page;

  private readonly downloads: Download[] = [];

  /** Путь сохранения исходного файла: рядом с ним сохраняется скачанный активный файл. */
  private originalPath?: string;

  /** Исходный файл конфигурации стенда. */
  originalFile?: ConfigurationFile;

  /** Копия исходного файла без записей Cal ID с меткой прогона. */
  newFile?: ConfigurationFile;

  /** Статус ответа стенда на "Submit" копии (0 — не отправлялась). */
  submitStatus = 0;

  /** Стенд принял копию: исходный файл нужно вернуть. */
  private replaced = false;

  /**
   * Связывает сессию с браузером теста; контекст администратора открывается при входе.
   * @param browser Браузер теста.
   */
  constructor(private readonly browser: Browser) {
    super();
  }

  /**
   * Возвращает страницу администратора.
   * @returns Браузерная страница отдельной сессии администратора.
   */
  get page(): Page {
    if (!this.pageValue) throw new Error('Сессия администратора не открыта');
    return this.pageValue;
  }

  /**
   * Находит панель блока "PERFORM FILE CORRECTIONS PARAMETER".
   * @returns Локатор панели блока.
   */
  get fileCorrectionsBlock(): Locator {
    return this.page.locator('app-file-corrections app-panel.page-form').filter({
      has: this.page.locator('app-panel-header', { hasText: data.admin.blockHeader }),
    });
  }

  /**
   * Находит контейнер блока вместе с его кнопкой "Submit".
   * @returns Локатор контейнера блока.
   */
  get fileCorrectionsContainer(): Locator {
    return this.page.locator('app-file-corrections app-container.page-container').filter({
      has: this.page.locator('app-panel-header', { hasText: data.admin.blockHeader }),
    });
  }

  /**
   * Находит имя текущего файла блока (ссылка скачивания).
   * @returns Локатор имени файла.
   */
  get fileNameLink(): Locator {
    return this.fileCorrectionsBlock.locator('.admin-config-subtitle__link');
  }

  /**
   * Находит поле выбора файла блока.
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
      .filter({ hasText: data.admin.submitButtonText });
  }

  /**
   * Открывает отдельный контекст браузера и выполняет вход администратором AA.
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.adminCredentials;
    this.context = await this.browser.newContext({ baseURL: baseUrl, acceptDownloads: true });
    this.pageValue = await this.context.newPage();
    await test.step(`Открыть форму входа [учётная_запись=${data.adminAccountName}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(
      this.page.locator('form app-button').filter({ hasText: data.loginButtonText }),
    );
    await test.step(`Дождаться входа в портал [путь=${data.routes.portal}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.loginTimeoutMs });
    });
  }

  /**
   * Открывает "ECU Profile Parameters" и дожидается имени текущего файла блока.
   */
  async openFileCorrections(): Promise<void> {
    const fileInfo = this.page.waitForResponse(
      (response) => new URL(response.url()).pathname === data.api.fileInfo && response.ok(),
      { timeout: data.loginTimeoutMs },
    );
    fileInfo.catch(() => undefined);
    await test.step(`Открыть раздел [путь=${data.routes.fileCorrections}]`, async () => {
      await this.page.goto(data.routes.fileCorrections, { timeout: data.loginTimeoutMs });
    });
    await test.step(`Дождаться данных текущего файла [api=${data.api.fileInfo}]`, () => fileInfo);
    await this.checkText(this.fileNameLink, /\S/);
  }

  /**
   * Скачивает текущий файл блока нажатием на его имя, как пользователь, и сохраняет его.
   * @param path Путь, куда сохраняется файл.
   * @returns Имя и содержимое скачанного файла.
   */
  async saveCurrentFile(path: string): Promise<ConfigurationFile> {
    const pendingDownload = this.page.waitForEvent('download', { timeout: data.loginTimeoutMs });
    pendingDownload.catch(() => undefined);
    await this.click(this.fileNameLink);
    const download =
      await test.step(`Дождаться скачивания файла блока [блок=${data.admin.blockName}]`, () =>
        pendingDownload);
    this.downloads.push(download);
    const name = download.suggestedFilename();
    const content =
      await test.step(`Выполнить сохранение файла конфигурации [файл=${name}]`, async () => {
        const failure = await download.failure();
        if (failure) throw new Error(`Файл блока не скачан: ${failure}`);
        await download.saveAs(path);
        return readFile(path);
      });
    return { name, content };
  }

  /**
   * Скачивает исходный файл блока нажатием на его имя и готовит копию без записей Cal ID.
   * @param originalPath Путь, куда сохраняется исходный файл.
   */
  async saveOriginalFile(originalPath: string): Promise<void> {
    this.originalPath = originalPath;
    const { name, content } = await this.saveCurrentFile(originalPath);
    this.originalFile = { name, content };
    await test.step(`Выполнить подготовку копии файла без записей Cal ID [CalId=${data.calId}]`, () => {
      this.newFile = {
        name: `${data.newFileBaseName}${extname(name)}`,
        content: Buffer.from(content.toString('utf8').replace(data.calIdRecordPattern, ''), 'utf8'),
      };
    });
  }

  /**
   * Выбирает файл в поле загрузки блока и нажимает "Submit"; запоминает ответ стенда.
   * @param file Загружаемый файл конфигурации.
   * @returns Статус ответа стенда.
   */
  async submitConfigurationFile(file: ConfigurationFile): Promise<number> {
    await test.step(`Выбрать файл конфигурации [блок=${data.admin.blockName}, файл=${file.name}]`, () =>
      this.fileInput.setInputFiles({
        name: file.name,
        mimeType: data.fileMimeType,
        buffer: file.content,
      }));
    const saved = this.page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === data.api.configuration &&
        response.request().method() === 'POST',
      { timeout: data.uploadTimeoutMs },
    );
    saved.catch(() => undefined);
    await this.click(this.submitButton);
    const response =
      await test.step(`Дождаться сохранения файла [api=${data.api.configuration}, файл=${file.name}]`, () =>
        saved);
    return response.status();
  }

  /**
   * Preconditions администратора: вход, раздел, исходный файл, загрузка копии без Cal ID и "Submit".
   * Стенд может отклонить файл (400 "Incorrect Cal ID" по чужим записям) — это подготовка, а не проверка:
   * отсутствие Cal ID в активной конфигурации проверяется отдельно перед шагами.
   * @param originalPath Путь, куда сохраняется исходный файл.
   */
  async prepareRemovedCalId(originalPath: string): Promise<void> {
    await this.logIn();
    await this.openFileCorrections();
    await this.saveOriginalFile(originalPath);
    const newFile = this.newFile;
    if (!newFile) throw new Error('Копия файла конфигурации не подготовлена');
    this.submitStatus = await this.submitConfigurationFile(newFile);
    if (this.submitStatus < 400) this.replaced = true;
  }

  /**
   * Открывает раздел заново, скачивает активный файл блока по клику на его имя и проверяет, что в нём
   * нет записей Cal ID (условие шагов кейса).
   */
  async checkCalIdAbsent(): Promise<void> {
    await this.openFileCorrections();
    const activePath = (this.originalPath ?? 'file-corrections-original.xml').replace(
      /\.xml$/i,
      '-active.xml',
    );
    const active = await this.saveCurrentFile(activePath);
    await this.checkPatternAbsent(
      active.content.toString('utf8'),
      data.calIdPresencePattern,
      `активная конфигурация блока без Cal ID ${data.calId}`,
    );
  }

  /**
   * Cleanup: если стенд принял копию — загружает исходный файл и нажимает "Submit"; удаляет скачанные
   * файлы и закрывает сессию администратора.
   */
  async restoreAndClose(): Promise<void> {
    try {
      const original = this.originalFile;
      if (this.replaced && original) {
        await this.openFileCorrections();
        const status = await this.submitConfigurationFile(original);
        if (status >= 400) throw new Error(`Исходный файл не возвращён: HTTP ${status}`);
        const escapedName = original.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        await this.checkText(this.fileNameLink, new RegExp(`^\\s*${escapedName}\\s*$`, 'i'));
        this.replaced = false;
      }
    } finally {
      for (const download of this.downloads.splice(0)) await download.delete();
      await this.context?.close();
      this.context = undefined;
      this.pageValue = undefined;
    }
  }
}
