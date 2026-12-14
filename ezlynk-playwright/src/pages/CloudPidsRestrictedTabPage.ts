import { test, type Locator, type Page, type Response } from '@playwright/test';
import { CLOUD_PIDS_RESTRICTED_SEARCH as data } from '../testdata/cloudPidsRestrictedSearch.w2.js';
import { WebPageObject } from './WebPageObject.w2.js';

/**
 * Вкладка "RESTRICTED" раздела "Cloud-Based Data For Mobile Apps": вход администратором,
 * открытие вкладки и мастер "Add configuration". Работает только через UI.
 */
export class CloudPidsRestrictedTabPage extends WebPageObject {
  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит поле поиска "Search by configuration name or version".
   * @returns Локатор поля ввода.
   */
  get searchInput(): Locator {
    return this.page.locator(
      `app-table-filter-search input[placeholder="${data.searchPlaceholder}"]`,
    );
  }

  /**
   * Находит строки таблицы конфигураций.
   * @returns Локатор строк.
   */
  get configurationRows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Находит кнопку "Add configuration".
   * @returns Локатор кнопки.
   */
  get addConfigurationButton(): Locator {
    return this.page.locator('app-button-icon.filters-bar__add-button');
  }

  /**
   * Находит мастер "Add restricted configuration" (хост 0×0, ждать внутренние элементы).
   * @returns Локатор мастера.
   */
  get wizard(): Locator {
    return this.page.locator('app-add-restricted-configuration-wizard');
  }

  /**
   * Находит поле "VERSION" мастера.
   * @returns Локатор поля.
   */
  get wizardVersionInput(): Locator {
    return this.wizard.locator('input[formcontrolname="version"]');
  }

  /**
   * Находит поле выбора файла "CONFIGURATION FILE" мастера.
   * @returns Локатор input[type=file].
   */
  get wizardFileInput(): Locator {
    return this.wizard.locator('app-cloud-based-pids-file-upload input[type=file]');
  }

  /**
   * Находит кнопку "Continue" первого окна мастера.
   * @returns Локатор кнопки.
   */
  get continueButton(): Locator {
    return this.wizard.locator('app-button.submit-button');
  }

  /**
   * Находит окно деталей (второй шаг) мастера.
   * @returns Локатор шага.
   */
  get detailsStep(): Locator {
    return this.wizard.locator('app-modal-wizard-step').nth(1);
  }

  /**
   * Находит поле "AVAILABLE TO" окна деталей: признак открытого второго шага.
   * @returns Локатор поля тегов.
   */
  get availableToInput(): Locator {
    return this.detailsStep.locator('.tagify__input');
  }

  /**
   * Находит кнопку "Submit" окна деталей.
   * @returns Локатор кнопки.
   */
  get submitButton(): Locator {
    return this.detailsStep.locator('app-button').filter({ hasText: /^\s*Submit\s*$/u });
  }

  /**
   * Строит абсолютный адрес стенда по пути.
   * @param path Путь страницы.
   * @returns Абсолютный адрес.
   */
  buildUrl(path: string): string {
    return new URL(path, data.adminCredentials.baseUrl).href;
  }

  /**
   * Проверяет, что ответ, полученный приложением, относится к пути и методу.
   * @param response Ответ браузера.
   * @param path Путь запроса.
   * @param method HTTP-метод.
   * @returns true, если путь и метод совпадают.
   */
  isRequest(response: Response, path: string, method: string): boolean {
    return (
      new URL(response.url()).pathname.toLowerCase() === path.toLowerCase() &&
      response.request().method() === method
    );
  }

  /** Выполняет вход администратором AA. */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.adminCredentials;
    await test.step(`Открыть форму входа [учётная_запись=${'ADMIN_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.pageTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//u, { timeout: data.pageTimeoutMs });
    });
  }

  /** Открывает вкладку "RESTRICTED" и ждёт загрузки таблицы и поля поиска. */
  async openRestrictedRoute(): Promise<void> {
    const listLoaded = this.page.waitForResponse(
      (response) => this.isRequest(response, data.api.restricted, 'GET'),
      { timeout: data.pageTimeoutMs },
    );
    // Если переход упадёт, ожидание ответа не должно стать необработанным отказом.
    listLoaded.catch(() => undefined);
    await test.step(`Открыть вкладку RESTRICTED [путь=${data.routes.restrictedTab}]`, async () => {
      await this.page.goto(this.buildUrl(data.routes.restrictedTab), {
        timeout: data.pageTimeoutMs,
      });
    });
    await test.step(`Дождаться таблицы RESTRICTED [путь=${data.api.restricted}]`, async () => {
      const response = await listLoaded;
      if (!response.ok())
        throw new Error(`GET ${data.api.restricted}: статус ${response.status()}`);
    });
    await this.waitFor(this.searchInput);
    await this.waitFor(this.addConfigurationButton);
  }

  /**
   * Выбирает тестовый архив в поле "CONFIGURATION FILE" мастера и ждёт предзагрузки.
   * @param name Имя архива (оно же имя конфигурации).
   */
  async attachArchive(name: string): Promise<void> {
    const preUpload = this.page.waitForResponse(
      (response) => this.isRequest(response, data.api.preUpload, 'POST'),
      { timeout: data.pageTimeoutMs },
    );
    preUpload.catch(() => undefined);
    await this.performAction(`Выбрать файл конфигурации [файл=${name}]`, () =>
      this.wizardFileInput.setInputFiles({
        name,
        mimeType: data.archiveEntry.mimeType,
        buffer: data.buildSevenZipArchive(data.archiveEntry.name, data.archiveEntry.content),
      }),
    );
    await test.step(`Дождаться предзагрузки архива [путь=${data.api.preUpload}]`, async () => {
      const response = await preUpload;
      if (!response.ok())
        throw new Error(`POST ${data.api.preUpload}: статус ${response.status()}`);
    });
  }

  /** Ждёт окончания задержки кнопок приложения перед нажатием. */
  async waitForButtonDelay(): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      const start = await this.page.evaluate(() => performance.now());
      await this.page.waitForFunction(
        (until) => performance.now() >= until,
        start + data.buttonClickDelayMs,
      );
    });
  }

  /** Нажимает "Continue", пока не откроется окно деталей: ранний клик мастер теряет. */
  async submitArchiveStep(): Promise<void> {
    for (let attempt = 1; attempt <= data.continueAttempts; attempt++) {
      await this.waitForButtonDelay();
      await this.click(this.continueButton);
      const shown = await this.availableToInput.waitFor({ timeout: data.continueWaitMs }).then(
        () => true,
        () => false,
      );
      if (shown) return;
    }
    throw new Error(`Окно деталей мастера не открылось после ${data.continueAttempts} нажатий`);
  }

  /**
   * Нажимает "Submit" окна деталей и возвращает статус создания конфигурации.
   * @returns HTTP-статус POST создания.
   */
  async submitDetailsStep(): Promise<number> {
    const created = this.page.waitForResponse(
      (response) => this.isRequest(response, data.api.restricted, 'POST'),
      { timeout: data.pageTimeoutMs },
    );
    created.catch(() => undefined);
    await this.waitForButtonDelay();
    await this.click(this.submitButton);
    return test.step(`Дождаться создания конфигурации [путь=${data.api.restricted}]`, async () =>
      (await created).status());
  }

  /**
   * Создаёт тестовую конфигурацию мастером "Add configuration" (Preconditions).
   * @param name Имя архива и конфигурации.
   * @returns true, если стенд создал конфигурацию.
   */
  async createConfiguration(name: string): Promise<boolean> {
    await this.click(this.addConfigurationButton);
    await this.waitFor(this.wizardVersionInput);
    await this.attachArchive(name);
    await this.submitArchiveStep();
    const status = await this.submitDetailsStep();
    if (status !== 200) {
      // Например, 405 — обработку держит другой вариант; мастер закрывается переоткрытием вкладки.
      test.info().annotations.push({
        type: 'prep-warning',
        description: `POST ${data.api.restricted} (${name}): статус ${status}`,
      });
      await this.openRestrictedRoute();
      return false;
    }
    await this.waitFor(this.wizardVersionInput, 'detached');
    return true;
  }
}
