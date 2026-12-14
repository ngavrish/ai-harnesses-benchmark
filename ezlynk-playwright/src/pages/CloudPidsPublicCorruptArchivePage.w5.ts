import { test, type Locator, type Page, type Response } from '@playwright/test';
import { CLOUD_PIDS_PUBLIC_CORRUPT_ARCHIVE as data } from '../testdata/cloudPidsPublicCorruptArchive.js';
import { WebPageObject } from './WebPageObject.w5-1.js';

type CloudPidsPublicCorruptArchiveFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsPublicCorruptArchiveFixtures.w5.js').test>[2]
>[0];

/** Запись публичной конфигурации из ответа, полученного приложением. */
type PublicRecord = { archiveFileName: string | null; id: number | null; version: string | null };

/** Состояние публичной конфигурации: запись из ответа приложения, имя файла и дата загрузки в панели вкладки. */
type PublicConfigurationState = { record: PublicRecord; fileName: string; dateUploaded: string };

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
 * поле загрузки конфигурации, кнопка "Submit" и сведения о текущей публичной конфигурации.
 */
export class CloudPidsPublicCorruptArchivePage extends WebPageObject {
  /** Состояние публичной конфигурации, зафиксированное в Preconditions. */
  private stateBefore: PublicConfigurationState | undefined;

  /** Запись публичной конфигурации из ответа приложения при последнем открытии вкладки "PUBLIC". */
  private shownRecord: PublicRecord | undefined;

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
    return this.page.locator('form app-button').filter({ hasText: data.texts.logIn });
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
      .filter({ hasText: data.texts.submit });
  }

  /**
   * Находит имя файла текущей публичной конфигурации в панели вкладки.
   * @returns Локатор имени файла.
   */
  get configurationFileName(): Locator {
    return this.page.locator('.pids-config-subtitle__link');
  }

  /**
   * Находит строку "Date uploaded" текущей публичной конфигурации.
   * @returns Локатор строки с датой.
   */
  get configurationDateUploaded(): Locator {
    return this.page.locator('.pids-config-subtitle__info');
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
   * Ожидает ответ API с путём (без учёта регистра); слушатель подключается до действия.
   * @param path Путь API в нижнем регистре.
   * @param method HTTP-метод запроса.
   * @returns Ожидание ответа.
   */
  waitForApi(path: string, method = 'GET'): Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) => response.request().method() === method && isApiPath(response.url(), path),
      { timeout: data.pageLoadTimeoutMs },
    );
    pending.catch(() => undefined);
    return pending;
  }

  /**
   * Дожидается ответа API, слушатель которого подключён до действия.
   * @param pending Ожидание ответа.
   * @param path Путь API для отчёта.
   * @returns Ответ API.
   */
  waitForApiResponse(pending: Promise<Response>, path: string): Promise<Response> {
    return test.step(`Дождаться ответа API [путь=${path}]`, () => pending);
  }

  /** Дожидается задержки app-button (отсчёт performance.now() от загрузки документа, с запасом). */
  async waitForClickDelay(): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction((ms) => performance.now() >= ms, data.buttonClickDelayMs);
    });
  }

  /**
   * Читает запись публичной конфигурации из ответа, который приложение получило при открытии вкладки.
   * @param pending Ожидание ответа GET публичной конфигурации, подключённое до открытия вкладки.
   * @returns Имя архива, идентификатор и версия.
   */
  readPublicRecord(pending: Promise<Response>): Promise<PublicRecord> {
    const path = data.api.publicConfiguration;
    return test.step(`Прочитать ответ приложения [путь=${path}]`, async () => {
      const response = await pending;
      if (!response.ok()) throw new Error(`GET ${path}: HTTP ${response.status()}`);
      const body = (await response.json()) as Partial<PublicRecord>;
      return {
        archiveFileName: body.archiveFileName ?? null,
        id: body.id ?? null,
        version: body.version ?? null,
      };
    });
  }

  /**
   * Читает текст элемента без лишних пробелов.
   * @param locator Локатор элемента.
   * @returns Текст элемента.
   */
  readText(locator: Locator): Promise<string> {
    return test.step(`Прочитать текст элемента [локатор=${locator}]`, async () =>
      ((await locator.textContent()) ?? '').trim());
  }

  /**
   * Читает состояние публичной конфигурации: запись из ответа приложения при открытии вкладки
   * и сведения в панели вкладки.
   * @returns Состояние конфигурации.
   */
  async readConfigurationState(): Promise<PublicConfigurationState> {
    await this.waitFor(this.configurationFileName);
    await this.checkTextContains(this.configurationDateUploaded, data.texts.dateUploadedPrefix);
    return {
      record: this.recordOnTab,
      fileName: await this.readText(this.configurationFileName),
      dateUploaded: await this.readText(this.configurationDateUploaded),
    };
  }

  /**
   * Возвращает состояние публичной конфигурации, зафиксированное в Preconditions.
   * @returns Состояние конфигурации.
   */
  get originalState(): PublicConfigurationState {
    if (!this.stateBefore) throw new Error('Нет зафиксированного состояния публичной конфигурации');
    return this.stateBefore;
  }

  /**
   * Возвращает запись публичной конфигурации, полученную приложением при открытии вкладки "PUBLIC".
   * @returns Запись конфигурации.
   */
  get recordOnTab(): PublicRecord {
    if (!this.shownRecord) throw new Error('Нет ответа приложения при открытии вкладки "PUBLIC"');
    return this.shownRecord;
  }

  /** Входит администратором через форму и дожидается портала. */
  async logIn(): Promise<void> {
    const { email, password } = data.admin;
    await this.page.context().clearCookies();
    await this.goto(this.page, new URL(data.routes.login, this.baseUrl).href);
    await this.fill(this.emailInput, email, { sensitive: true });
    await this.fill(this.passwordInput, password, { sensitive: true });
    await this.waitForClickDelay();
    const login = this.waitForApi(data.api.login, 'POST');
    await this.click(this.logInButton);
    const response = await this.waitForApiResponse(login, data.api.login);
    if (!response.ok()) throw new Error(`POST ${data.api.login}: HTTP ${response.status()}`);
    await test.step(`Дождаться портала [адрес=${data.portalUrl.source}]`, () =>
      this.page.waitForURL(data.portalUrl, { timeout: data.pageLoadTimeoutMs }));
  }

  /** Открывает вкладку "PUBLIC" и ждёт поля загрузки и сведений о конфигурации. */
  async openPublicTab(): Promise<void> {
    const shown = this.waitForApi(data.api.publicConfiguration);
    await this.goto(this.page, new URL(data.routes.publicTab, this.baseUrl).href);
    this.shownRecord = await this.readPublicRecord(shown);
    await this.waitFor(this.fileInput, 'attached');
    await this.waitFor(this.configurationFileName);
    await this.waitFor(this.submitButton);
  }

  /**
   * Preconditions: вход администратором, стартовая страница — вкладка "PUBLIC",
   * исходная публичная конфигурация зафиксирована.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openPublicTab();
    this.stateBefore = await this.readConfigurationState();
  }

  /**
   * Шаг 1: выбирает файл "AA-901274.7z" в поле загрузки и ждёт ответа предзагрузки.
   */
  async attachTestFile(): Promise<void> {
    const file = data.testFile;
    const preUpload = this.waitForApi(data.api.preUpload, 'POST');
    await test.step(`Выбрать файл конфигурации [файл=${file.name}]`, () =>
      this.fileInput.setInputFiles(file));
    await this.waitForApiResponse(preUpload, data.api.preUpload);
    await this.waitFor(this.findSelectedFile(file.name));
  }

  /**
   * Сценарий AA-901274-001: загрузка битого архива на вкладке "PUBLIC".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 1.3.
   */
  static async checkCorruptArchiveRejected({
    cloudPidsPublicCorruptArchivePage: page,
    expectedResult,
  }: CloudPidsPublicCorruptArchiveFixtures): Promise<void> {
    const before = page.originalState;
    // Шаг 1: загрузить в поле загрузки файл "AA-901274.7z".
    await page.attachTestFile();
    // 1.1: под полем загрузки — ошибка (текст подсказки значка ошибки у выбранного файла).
    await page.checkVisibility(page.errorIconImage, data.expected11);
    await page.hover(page.errorIconImage);
    await page.checkVisibility(page.uploadErrorText, data.expected11);
    await page.checkText(page.uploadErrorText, data.texts.corruptedError, data.expected11);
    // 1.2: кнопка "Submit" неактивна.
    await page.checkAttribute(page.submitButton, 'class', data.disabledClass, {}, data.expected12);
    // 1.3: публичная конфигурация (имя файла и дата) прежняя — на странице и после её повторного открытия.
    await page.checkDeepEqual(
      await page.readConfigurationState(),
      before,
      '1.3 Публичная конфигурация после выбора битого архива',
      data.expected13,
    );
    await page.openPublicTab();
    await page.checkDeepEqual(
      await page.readConfigurationState(),
      before,
      '1.3 Публичная конфигурация после повторного открытия вкладки "PUBLIC"',
      expectedResult,
    );
  }
}
