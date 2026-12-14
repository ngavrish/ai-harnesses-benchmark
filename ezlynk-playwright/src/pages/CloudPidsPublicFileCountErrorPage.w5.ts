import { test, type Locator, type Page, type Response } from '@playwright/test';
import { CLOUD_PIDS_PUBLIC_CORRUPT_ARCHIVE as stand } from '../testdata/cloudPidsPublicCorruptArchive.js';
import { CLOUD_PIDS_PUBLIC_FILE_COUNT_ERROR as data } from '../testdata/cloudPidsPublicFileCountError.w5.js';
import { WebPageObject } from './WebPageObject.w5-1.js';

type CloudPidsPublicFileCountErrorFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsPublicFileCountErrorFixtures.w5.js').test>[2]
>[0];

/**
 * Проверяет, что путь адреса совпадает с путём API (без учёта регистра).
 * @param url Адрес запроса.
 * @param path Путь API в нижнем регистре.
 * @returns true при совпадении.
 */
function isApiPath(url: string, path: string): boolean {
  return new URL(url).pathname.toLowerCase() === path;
}

/**
 * Вкладка "PUBLIC" раздела "Cloud-Based Data For Mobile Apps" в сессии администратора:
 * выбор архива с более чем 1 300 000 файлов в поле загрузки и ошибка количества файлов.
 * Работает только через UI: вход через форму, выбор файла в поле загрузки, ошибка читается с экрана.
 */
export class CloudPidsPublicFileCountErrorPage extends WebPageObject {
  /**
   * Связывает страницу с браузерной страницей и адресом стенда.
   * @param page Браузерная страница теста.
   * @param baseUrl Адрес AA web стенда.
   */
  constructor(
    readonly page: Page,
    readonly baseUrl: string,
  ) {
    super();
  }

  /**
   * Находит поле Email формы входа.
   * @returns Локатор поля.
   */
  get emailInput(): Locator {
    return this.page.locator('input[name="email"]');
  }

  /**
   * Находит поле Password формы входа.
   * @returns Локатор поля.
   */
  get passwordInput(): Locator {
    return this.page.locator('input[name="password"]');
  }

  /**
   * Находит кнопку "Log in" формы входа.
   * @returns Локатор кнопки.
   */
  get logInButton(): Locator {
    return this.page.locator('form app-button').filter({ hasText: stand.texts.logIn });
  }

  /**
   * Находит поле загрузки конфигурации вкладки "PUBLIC".
   * @returns Локатор компонента загрузки.
   */
  get uploadField(): Locator {
    return this.page.locator('app-cloud-based-pids-file-upload');
  }

  /**
   * Находит скрытое поле выбора файла в поле загрузки.
   * @returns Локатор input[type=file].
   */
  get fileInput(): Locator {
    return this.uploadField.locator('input[type=file]');
  }

  /**
   * Находит значок ошибки у выбранного файла под полем загрузки.
   * @returns Локатор значка.
   */
  get errorIconImage(): Locator {
    return this.uploadField.locator('app-single-file app-tip-icon');
  }

  /**
   * Находит текст ошибки загрузки выбранного файла (подсказка значка ошибки).
   * @returns Локатор текста ошибки.
   */
  get uploadErrorText(): Locator {
    return this.uploadField.locator('app-single-file app-tip-content [error-uploading]');
  }

  /**
   * Находит кнопку "Submit" вкладки "PUBLIC".
   * @returns Локатор кнопки.
   */
  get submitButton(): Locator {
    return this.page
      .locator('.pids-config-footer app-button')
      .filter({ hasText: stand.texts.submit });
  }

  /**
   * Находит имя файла текущей публичной конфигурации в панели вкладки.
   * @returns Локатор имени файла.
   */
  get configurationFileName(): Locator {
    return this.page.locator('.pids-config-subtitle__link');
  }

  /**
   * Находит выбранный файл в поле загрузки (title — полное имя файла).
   * @param name Имя файла.
   * @returns Локатор имени выбранного файла.
   */
  findSelectedFile(name: string): Locator {
    return this.uploadField.locator(`app-single-file app-truncate-text-middle[title="${name}"]`);
  }

  /**
   * Ожидает ответ на запрос, который отправит само приложение; слушатель подключается до действия.
   * @param path Путь API в нижнем регистре.
   * @param method HTTP-метод запроса.
   * @returns Ожидание ответа.
   */
  waitForApi(path: string, method = 'GET'): Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) => response.request().method() === method && isApiPath(response.url(), path),
      { timeout: stand.pageLoadTimeoutMs },
    );
    pending.catch(() => undefined);
    return pending;
  }

  /**
   * Дожидается ответа приложения, слушатель которого подключён до действия.
   * @param pending Ожидание ответа.
   * @param path Путь API для отчёта.
   * @returns Ответ.
   */
  waitForApiResponse(pending: Promise<Response>, path: string): Promise<Response> {
    return test.step(`Дождаться ответа приложения [путь=${path}]`, () => pending);
  }

  /** Дожидается задержки app-button (отсчёт performance.now() от загрузки документа, с запасом). */
  async waitForClickDelay(): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${stand.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction((ms) => performance.now() >= ms, stand.buttonClickDelayMs);
    });
  }

  /** Входит администратором через форму и дожидается портала. */
  async logIn(): Promise<void> {
    const { email, password } = stand.admin;
    await this.page.context().clearCookies();
    await this.goto(this.page, new URL(stand.routes.login, this.baseUrl).href);
    await this.fill(this.emailInput, email, { sensitive: true });
    await this.fill(this.passwordInput, password, { sensitive: true });
    await this.waitForClickDelay();
    const login = this.waitForApi(stand.api.login, 'POST');
    await this.click(this.logInButton);
    const response = await this.waitForApiResponse(login, stand.api.login);
    if (!response.ok()) throw new Error(`POST ${stand.api.login}: HTTP ${response.status()}`);
    await test.step(`Дождаться портала [адрес=${stand.portalUrl.source}]`, () =>
      this.page.waitForURL(stand.portalUrl, { timeout: stand.pageLoadTimeoutMs }));
  }

  /** Открывает вкладку "PUBLIC" и ждёт поля загрузки и сведений о конфигурации. */
  async openPublicTab(): Promise<void> {
    await this.goto(this.page, new URL(stand.routes.publicTab, this.baseUrl).href);
    await this.waitFor(this.fileInput, 'attached');
    await this.waitFor(this.configurationFileName);
    await this.waitFor(this.submitButton);
  }

  /** Preconditions: вход администратором, стартовая страница — вкладка "PUBLIC". */
  async openStartPage(): Promise<void> {
    await this.logIn();
    await this.openPublicTab();
  }

  /**
   * Шаг 1: выбирает в поле загрузки архив "AA-901269.7z" с 1 300 001 файлом и ждёт ответа
   * предзагрузки, которую отправляет само приложение (стенд проверяет число файлов сразу при выборе).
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
