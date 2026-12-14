import { expect, test, type Locator, type Page, type Response } from '@playwright/test';
import {
  CLOUD_PIDS_RESTRICTED_APPLY_ERROR as data,
  type ArchiveFile,
} from '../testdata/cloudPidsRestrictedApplyError.js';
import { CloudPidsRestrictedSortPage } from './CloudPidsRestrictedSortPage.js';
import { WebPageObject } from './WebPageObject.js';

type CloudPidsRestrictedApplyErrorFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsRestrictedApplyErrorFixtures.js').test>[2]
>[0];

/** Запись списка restricted-конфигураций. */
type RestrictedRecord = { id: number; name: string; modifiedAt: string; inProcessing?: boolean };

/** Сохранённое состояние конфигурации: имя архива и время изменения. */
type ConfigurationState = { archiveFileName: string | null; modifiedAt: string | null };

/** Ответ браузерного запроса к API стенда. */
type BrowserResponse = { status: number; body: string };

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
 * Вкладка "RESTRICTED" раздела "Cloud-Based Data For Mobile Apps" в сессии администратора:
 * мастер "Add configuration" (Preconditions), мастер "Edit" и уведомление об ошибке применения.
 */
export class CloudPidsRestrictedApplyErrorPage extends WebPageObject {
  /** Идентификатор тестовой конфигурации (0 — ещё не создана). */
  private configurationId = 0;

  /** Состояние тестовой конфигурации до редактирования. */
  private stateBefore: ConfigurationState | undefined;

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
   * Находит кнопку "Add configuration" вкладки "RESTRICTED".
   * @returns Локатор кнопки.
   */
  get addConfigurationButton(): Locator {
    return this.page.locator('app-button-icon.filters-bar__add-button');
  }

  /**
   * Находит мастер restricted-конфигурации (создание и редактирование).
   * @returns Локатор мастера.
   */
  get wizard(): Locator {
    return this.page.locator('app-add-restricted-configuration-wizard');
  }

  /**
   * Находит первое окно мастера ("CONFIGURATION FILE", "VERSION", "CONFIGURATION NAME").
   * @returns Локатор шага.
   */
  get fileStep(): Locator {
    return this.wizard.locator('app-modal-wizard-step').first();
  }

  /**
   * Находит второе окно мастера ("AVAILABLE TO", "PRIVATE COMMENTS").
   * @returns Локатор шага.
   */
  get detailsStep(): Locator {
    return this.wizard.locator('app-modal-wizard-step').nth(1);
  }

  /**
   * Находит скрытое поле выбора файла "CONFIGURATION FILE".
   * @returns Локатор input[type=file].
   */
  get fileInput(): Locator {
    return this.wizard.locator('app-cloud-based-pids-file-upload input[type=file]');
  }

  /**
   * Находит поле "VERSION" мастера.
   * @returns Локатор поля.
   */
  get versionInput(): Locator {
    return this.wizard.locator('input[formcontrolname="version"]');
  }

  /**
   * Находит кнопку "Continue" первого окна мастера.
   * @returns Локатор кнопки.
   */
  get continueButton(): Locator {
    return this.wizard.locator('app-button.submit-button');
  }

  /**
   * Находит кнопку "Submit" второго окна мастера создания.
   * @returns Локатор кнопки.
   */
  get submitButton(): Locator {
    return this.detailsStep.locator('app-button').filter({ hasText: data.texts.submit });
  }

  /**
   * Находит кнопку "Save" окна "2. EDIT CONFIGURATION DETAILS".
   * @returns Локатор кнопки.
   */
  get saveButton(): Locator {
    return this.detailsStep.locator('app-button').filter({ hasText: data.texts.save });
  }

  /**
   * Находит уведомление вверху страницы об ошибке применения конфигурации.
   * @returns Локатор уведомления.
   */
  get failedNotification(): Locator {
    return this.page.locator('app-page-notification').filter({
      has: this.page.locator('.page-notification__label', {
        hasText: data.texts.failedLabelPrefix,
      }),
    });
  }

  /**
   * Находит заголовок уведомления об ошибке применения.
   * @returns Локатор заголовка.
   */
  get notificationLabel(): Locator {
    return this.failedNotification.locator('.page-notification__label');
  }

  /**
   * Находит текст уведомления об ошибке применения.
   * @returns Локатор текста.
   */
  get notificationDescription(): Locator {
    return this.failedNotification.locator('.page-notification__description');
  }

  /**
   * Находит выбранный архив в поле "CONFIGURATION FILE" (title — полное имя файла).
   * @param name Имя файла архива.
   * @returns Локатор имени выбранного файла.
   */
  findSelectedFile(name: string): Locator {
    return this.wizard.locator(
      `app-cloud-based-pids-file-upload app-single-file app-truncate-text-middle[title="${name}"]`,
    );
  }

  /**
   * Находит строку конфигурации в таблице по точному названию.
   * @param name Название конфигурации.
   * @returns Локатор строки.
   */
  findRow(name: string): Locator {
    return this.page.locator('app-table-body-row').filter({
      has: this.page.locator('.configuration-name').getByText(name, { exact: true }),
    });
  }

  /**
   * Находит пункт открытого контекстного меню строки.
   * @param name Название пункта.
   * @returns Локатор пункта меню.
   */
  findMenuItem(name: RegExp): Locator {
    return this.page
      .locator('app-context-menu.open app-context-menu-item')
      .filter({ hasText: name });
  }

  /**
   * Возвращает путь API конфигурации кейса.
   * @param template Шаблон пути с ":id".
   * @returns Путь с идентификатором тестовой конфигурации.
   */
  getCasePath(template: string): string {
    return template.replace(':id', String(this.configurationId));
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
   * Дожидается ответа API и проверяет его успешность.
   * @param pending Ожидание ответа.
   * @param name Описание запроса для отчёта.
   */
  async waitForOkResponse(pending: Promise<Response>, name: string): Promise<void> {
    const response = await test.step(`Дождаться ответа API [запрос=${name}]`, () => pending);
    if (!response.ok()) throw new Error(`${name}: HTTP ${response.status()}`);
  }

  /** Дожидается задержки app-button (отсчёт performance.now() от загрузки документа, с запасом). */
  async waitForClickDelay(): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction((ms) => performance.now() >= ms, data.buttonClickDelayMs);
    });
  }

  /**
   * Читает JSON ответа GET API стенда в сессии администратора.
   * @param path Путь API.
   * @returns Тело ответа.
   */
  readApi<T>(path: string): Promise<T> {
    return test.step(`Прочитать ответ API [путь=${path}]`, async () => {
      const response = await this.page.request.get(new URL(path, this.baseUrl).href);
      if (!response.ok()) throw new Error(`GET ${path}: HTTP ${response.status()}`);
      return (await response.json()) as T;
    });
  }

  /**
   * Отправляет запрос к API стенда из браузера (с сессией и заголовками приложения).
   * @param method HTTP-метод.
   * @param path Путь API.
   * @param body Тело запроса JSON.
   * @returns Статус и текст ответа.
   */
  sendBrowserRequest(method: string, path: string, body?: unknown): Promise<BrowserResponse> {
    return test.step(`Отправить запрос API [метод=${method}, путь=${path}]`, () =>
      this.page.evaluate(
        async (request) => {
          const response = await fetch(request.path, {
            method: request.method,
            headers: { 'content-type': 'application/json' },
            body: request.body === undefined ? undefined : JSON.stringify(request.body),
          });
          return { status: response.status, body: await response.text() };
        },
        { method, path, body },
      ));
  }

  /**
   * Читает записи списка restricted-конфигураций.
   * @returns Записи.
   */
  async readRecords(): Promise<RestrictedRecord[]> {
    return (await this.readApi<{ records: RestrictedRecord[] }>(data.api.restrictedList)).records;
  }

  /**
   * Читает сохранённое состояние тестовой конфигурации (архив и время изменения).
   * @returns Состояние конфигурации.
   */
  async readCaseState(): Promise<ConfigurationState> {
    const details = await this.readApi<Partial<ConfigurationState>>(
      this.getCasePath(data.api.details),
    );
    return {
      archiveFileName: details.archiveFileName ?? null,
      modifiedAt: details.modifiedAt ?? null,
    };
  }

  /**
   * Читает статус последней попытки обработки тестовой конфигурации.
   * @returns Статус или пустая строка.
   */
  async readCaseStatus(): Promise<string> {
    const { status } = await this.readApi<{ status?: string | null }>(
      this.getCasePath(data.api.processingStatus),
    );
    return status ?? '';
  }

  /**
   * Ждёт, пока среди выбранных restricted-конфигураций не останется конфигураций в обработке
   * (блокировка обработки общая для стенда).
   * @param scope Описание выбранных конфигураций для отчёта.
   * @param select Отбирает конфигурации, обработку которых нужно дождаться.
   */
  async waitForProcessingFinished(
    scope: string,
    select: (record: RestrictedRecord) => boolean,
  ): Promise<void> {
    await test.step(`Дождаться завершения обработки [конфигурации=${scope}]`, () =>
      expect
        .poll(
          async () =>
            (await this.readRecords())
              .filter((record) => select(record) && record.inProcessing === true)
              .map((record) => record.name),
          {
            message: `Restricted-конфигурации в обработке (${scope})`,
            timeout: data.processingWaitMs,
            intervals: [data.processingPollMs],
          },
        )
        .toEqual([]));
  }

  /**
   * Входит администратором через форму и дожидается портала.
   */
  async logIn(): Promise<void> {
    const { email, password } = data.admin;
    await this.page.context().clearCookies();
    await this.goto(this.page, new URL(data.routes.login, this.baseUrl).href);
    await this.fill(this.emailInput, email, { sensitive: true });
    await this.fill(this.passwordInput, password, { sensitive: true });
    await this.waitForClickDelay();
    const login = this.waitForApi(data.api.login, 'POST');
    await this.click(this.logInButton);
    await this.waitForOkResponse(login, 'POST вход администратора');
    await test.step(`Дождаться портала [адрес=${data.portalUrl.source}]`, () =>
      this.page.waitForURL(data.portalUrl, { timeout: data.pageLoadTimeoutMs }));
  }

  /** Открывает вкладку "RESTRICTED" и ждёт таблицы и кнопки "Add configuration". */
  async openRestrictedTab(): Promise<void> {
    const list = this.waitForApi(data.api.restricted);
    await this.goto(this.page, new URL(data.routes.restrictedTab, this.baseUrl).href);
    await this.waitForOkResponse(list, 'GET список restricted-конфигураций');
    await this.waitFor(this.addConfigurationButton);
    await this.waitForClickDelay();
  }

  /**
   * Выбирает архив в поле "CONFIGURATION FILE" и ждёт успешной предзагрузки.
   * @param file Архив.
   */
  async attachArchive(file: ArchiveFile): Promise<void> {
    const preUpload = this.waitForApi(data.api.preUpload, 'POST');
    await test.step(`Выбрать файл конфигурации [файл=${file.name}]`, () =>
      this.fileInput.setInputFiles(file));
    await this.waitForOkResponse(preUpload, `POST предзагрузка ${file.name}`);
    await this.waitFor(this.findSelectedFile(file.name));
  }

  /** Нажимает "Continue" первого окна мастера и ждёт второго окна. */
  async submitFileStep(): Promise<void> {
    await this.click(this.continueButton);
    await this.waitFor(this.detailsStep);
  }

  /**
   * Скрывает уведомление об ошибке применения (DELETE restricted/failed), только если стенд
   * относит его к тестовой конфигурации кейса.
   */
  async closeCaseFailedNotification(): Promise<void> {
    const response = await this.sendBrowserRequest('GET', data.api.failed);
    if (response.status === 204 || response.body.trim() === '') return;
    if (response.status !== 200) throw new Error(`GET ${data.api.failed}: HTTP ${response.status}`);
    const { name } = JSON.parse(response.body) as { name?: string };
    if (name !== data.originalFile.name) return;
    const dismissed = await this.sendBrowserRequest('DELETE', data.api.failed);
    if (dismissed.status !== 200)
      throw new Error(`DELETE ${data.api.failed}: HTTP ${dismissed.status}`);
  }

  /**
   * Удаляет restricted-конфигурации через UI (3dot строки → "Delete" → подтверждение).
   * @param ids Идентификаторы конфигураций.
   */
  async deleteConfigurations(ids: number[]): Promise<void> {
    await new CloudPidsRestrictedSortPage(this.page).deleteConfigurations(ids);
  }

  /**
   * Находит конфигурации кейса этого варианта по названию исходного архива.
   * @returns Идентификаторы конфигураций.
   */
  async findCaseIds(): Promise<number[]> {
    const name = data.originalFile.name;
    return (await this.readRecords())
      .filter((record) => record.name === name)
      .map((record) => record.id);
  }

  /**
   * Создаёт тестовую Restricted-конфигурацию мастером "Add configuration" (имя — имя архива)
   * и запоминает её идентификатор.
   */
  async createCaseConfiguration(): Promise<void> {
    const file = data.originalFile;
    await this.click(this.addConfigurationButton);
    await this.waitFor(this.fileStep);
    await this.attachArchive(file);
    await this.submitFileStep();
    const created = this.waitForApi(data.api.restricted, 'POST');
    await this.click(this.submitButton);
    await this.waitForOkResponse(created, 'POST создание restricted-конфигурации');
    await this.waitFor(this.wizard, 'detached');
    const [id] = await this.findCaseIds();
    if (!id) throw new Error(`Нет конфигурации ${file.name} в списке`);
    this.configurationId = id;
  }

  /**
   * Preconditions: вход администратором, удаление остатков прошлых прогонов, тестовая
   * Restricted-конфигурация с применённым исходным архивом, стартовая страница — вкладка "RESTRICTED".
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openRestrictedTab();
    await this.waitForProcessingFinished('все', () => true);
    await this.closeCaseFailedNotification();
    await this.deleteConfigurations(await this.findCaseIds());
    await this.createCaseConfiguration();
    await this.waitForProcessingFinished(
      data.originalFile.name,
      ({ id }) => id === this.configurationId,
    );
    const status = await this.readCaseStatus();
    const state = await this.readCaseState();
    if (status !== data.status.completed || state.archiveFileName !== data.originalFile.name)
      throw new Error(
        `Preconditions не выполнены: тестовая конфигурация не применена [статус=${status}]`,
      );
    this.stateBefore = state;
    await this.waitForProcessingFinished('все', () => true);
    await this.openRestrictedTab();
    await this.waitFor(this.findRow(data.originalFile.name));
  }

  /**
   * Возвращает состояние тестовой конфигурации до редактирования.
   * @returns Архив и время изменения.
   */
  get originalState(): ConfigurationState {
    if (!this.stateBefore) throw new Error('Нет состояния конфигурации до редактирования');
    return this.stateBefore;
  }

  /**
   * Шаг 1: 3dot в строке тестовой конфигурации → "Edit", ждёт окна "1. EDIT RESTRICTED CONFIGURATION".
   */
  async openEditWizard(): Promise<void> {
    await this.click(this.findRow(data.originalFile.name).locator('app-context-menu'));
    const details = this.waitForApi(this.getCasePath(data.api.details));
    await this.click(this.findMenuItem(data.texts.edit));
    await this.waitForOkResponse(details, 'GET карточка restricted-конфигурации');
    await this.checkTextContains(this.fileStep, data.texts.editStep1);
    await this.waitFor(this.versionInput);
  }

  /**
   * Шаг 2: загружает "AA-901296.7z", нажимает "Continue", затем "Save" и ждёт сохранения.
   */
  async saveInvalidArchive(): Promise<void> {
    await this.attachArchive(data.testFile);
    await this.submitFileStep();
    await this.checkTextContains(this.detailsStep, data.texts.editStep2);
    const saved = this.waitForApi(this.getCasePath(data.api.details), 'PUT');
    await this.click(this.saveButton);
    await this.waitForOkResponse(saved, 'PUT сохранение restricted-конфигурации');
    await this.waitFor(this.wizard, 'detached');
  }

  /**
   * Ждёт завершения попытки обработки, начатой "Save": статус "Failed" либо "Completed"
   * с применённым новым архивом (прежний "Completed" с исходным архивом не считается).
   * @returns Статус завершённой попытки.
   */
  async waitForEditStatus(): Promise<string> {
    let status = '';
    await test.step(`Дождаться результата обработки [конфигурация=${this.configurationId}]`, () =>
      expect
        .poll(
          async () => {
            status = await this.readCaseStatus();
            if (status === data.status.failed) return true;
            if (status !== data.status.completed) return false;
            return (await this.readCaseState()).archiveFileName === data.testFile.name;
          },
          {
            message: `Обработка конфигурации ${this.configurationId} после "Save" не завершилась`,
            timeout: data.processingWaitMs,
            intervals: [data.processingPollMs],
          },
        )
        .toBe(true));
    return status;
  }

  /**
   * Cleanup: ждёт завершения обработки тестовой конфигурации, скрывает её уведомление
   * об ошибке применения и удаляет конфигурации кейса.
   */
  async cleanCase(): Promise<void> {
    try {
      await this.waitForProcessingFinished(
        data.originalFile.name,
        ({ name }) => name === data.originalFile.name,
      );
    } finally {
      try {
        await this.closeCaseFailedNotification();
      } finally {
        await this.deleteConfigurations(await this.findCaseIds());
      }
    }
  }

  /**
   * Сценарий AA-901296-001: редактирование Restricted-конфигурации архивом "AA-901296.7z",
   * применение которого завершается ошибкой.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 2.2.
   */
  static async checkEditFailedToApply({
    cloudPidsRestrictedApplyErrorPage: page,
    expectedResult,
  }: CloudPidsRestrictedApplyErrorFixtures): Promise<void> {
    const before = page.originalState;
    const name = data.originalFile.name;
    // Шаг 1: 3dot в строке тестовой конфигурации → "Edit".
    await page.openEditWizard();
    // Шаг 2: "AA-901296.7z", "Continue", "Save".
    await page.saveInvalidArchive();
    const status = await page.waitForEditStatus();
    // 2.1: изменения не применены — обработка завершилась ошибкой, архив и время изменения прежние.
    await page.checkEqual(
      status,
      data.status.failed,
      '2.1 Статус обработки после "Save"',
      data.expectedNotApplied,
    );
    await page.checkDeepEqual(
      await page.readCaseState(),
      before,
      '2.1 Архив и время изменения конфигурации после ошибки применения',
      data.expectedNotApplied,
    );
    // 2.2: уведомление "Configuration failed to apply: {name}" с текстом "Please try again.".
    // Вкладка запрашивает уведомление при загрузке и при опросе строк "в обработке"; если обработка
    // упала до перезагрузки списка после "Save", опроса нет — поэтому вкладка открывается заново.
    await page.openRestrictedTab();
    await page.waitFor(page.notificationLabel);
    await page.checkText(page.notificationLabel, data.getFailedLabel(name), expectedResult);
    await page.checkText(
      page.notificationDescription,
      data.texts.failedDescription,
      expectedResult,
    );
  }
}
