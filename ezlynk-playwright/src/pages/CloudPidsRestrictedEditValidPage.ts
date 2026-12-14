import { expect, test, type Locator, type Page, type Response } from '@playwright/test';
import { z } from 'zod';
import {
  CLOUD_PIDS_RESTRICTED_EDIT_VALID as data,
  type EditArchiveFile,
  type EditConfigurationValues,
} from '../testdata/cloudPidsRestrictedEditValid.js';
import { SignUpPage } from './SignUpPage.js';
import { CloudPidsRestrictedSortPage } from './CloudPidsRestrictedSortPage.js';
import { WebPageObject } from './WebPageObject.js';

type CloudPidsRestrictedEditValidFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsRestrictedEditValidFixtures.js').test>[2]
>[0];

/** Запись списка restricted-конфигураций с полями, которые меняет визард редактирования. */
const RECORD_SCHEMA = z.object({
  id: z.number().int(),
  name: z.string(),
  privateComments: z.string().nullable().optional(),
  modifiedAt: z.string(),
  inProcessing: z.boolean().nullable().optional(),
});

/** Ответ списка restricted-конфигураций. */
const LIST_SCHEMA = z.object({ records: z.array(RECORD_SCHEMA) });

/** Карточка restricted-конфигурации: имя загруженного архива. */
const DETAILS_SCHEMA = z.object({ archiveFileName: z.string().nullable().optional() });

/** Ответ проверки логинов "Available to". */
const VALIDATE_SCHEMA = z.object({ invalidItems: z.array(z.string()) });

/** Запись restricted-конфигурации. */
type RestrictedRecord = z.infer<typeof RECORD_SCHEMA>;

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
 * визард "Add configuration" (Preconditions) и визард "Edit" с действительным архивом.
 */
export class CloudPidsRestrictedEditValidPage extends WebPageObject {
  /** Идентификатор тестовой конфигурации (0 — ещё не создана). */
  private configurationId = 0;

  /** Запись тестовой конфигурации, зафиксированная до редактирования. */
  private recordBeforeEdit: RestrictedRecord | undefined;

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
   * Находит визард restricted-конфигурации (создание и редактирование).
   * @returns Локатор визарда.
   */
  get wizard(): Locator {
    return this.page.locator('app-add-restricted-configuration-wizard');
  }

  /**
   * Находит первое окно визарда ("CONFIGURATION FILE", "VERSION", "CONFIGURATION NAME").
   * @returns Локатор шага.
   */
  get fileStep(): Locator {
    return this.wizard.locator('app-modal-wizard-step').first();
  }

  /**
   * Находит второе окно визарда ("AVAILABLE TO", "PRIVATE COMMENTS").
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
   * Находит поле "VERSION" визарда.
   * @returns Локатор поля.
   */
  get versionInput(): Locator {
    return this.wizard.locator('input[formcontrolname="version"]');
  }

  /**
   * Находит поле "CONFIGURATION NAME" визарда.
   * @returns Локатор поля.
   */
  get configurationNameInput(): Locator {
    return this.wizard.locator('input[formcontrolname="configurationName"]');
  }

  /**
   * Находит поле ввода тегов "AVAILABLE TO".
   * @returns Локатор поля.
   */
  get availableToInput(): Locator {
    return this.detailsStep.locator('.tagify__input');
  }

  /**
   * Находит теги "AVAILABLE TO" окна деталей визарда.
   * @returns Локатор тегов.
   */
  get availableToTags(): Locator {
    return this.detailsStep.locator('tag.tagify__tag');
  }

  /**
   * Находит кнопки удаления тегов "AVAILABLE TO".
   * @returns Локатор кнопок.
   */
  get removeTagButtons(): Locator {
    return this.availableToTags.locator('.tagify__tag__removeBtn');
  }

  /**
   * Находит поле "PRIVATE COMMENTS".
   * @returns Локатор поля.
   */
  get privateCommentsInput(): Locator {
    return this.detailsStep.locator('textarea[formcontrolname="privateComments"]');
  }

  /**
   * Находит кнопку "Continue" первого окна визарда.
   * @returns Локатор кнопки.
   */
  get continueButton(): Locator {
    return this.wizard.locator('app-button.submit-button');
  }

  /**
   * Находит кнопку "Submit" второго окна визарда создания.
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
   * Находит пункт "Edit" открытого контекстного меню строки.
   * @returns Локатор пункта меню.
   */
  get editMenuItem(): Locator {
    return this.page
      .locator('app-context-menu.open app-context-menu-item')
      .filter({ hasText: data.texts.edit });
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
   * Возвращает путь API карточки тестовой конфигурации.
   * @param id Идентификатор конфигурации.
   * @returns Путь в нижнем регистре.
   */
  getDetailsPath(id: number = this.configurationId): string {
    return data.api.details.replace(':id', String(id));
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
   * @returns Ответ API.
   */
  async waitForOkResponse(pending: Promise<Response>, name: string): Promise<Response> {
    const response = await test.step(`Дождаться ответа API [запрос=${name}]`, () => pending);
    if (!response.ok()) throw new Error(`${name}: HTTP ${response.status()}`);
    return response;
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
  readApi(path: string): Promise<unknown> {
    return test.step(`Прочитать ответ API [путь=${path}]`, async () => {
      const response = await this.page.request.get(new URL(path, this.baseUrl).href);
      if (!response.ok()) throw new Error(`GET ${path}: HTTP ${response.status()}`);
      return (await response.json()) as unknown;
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
    return LIST_SCHEMA.parse(await this.readApi(data.api.restrictedList)).records;
  }

  /**
   * Читает запись тестовой конфигурации.
   * @returns Запись или undefined, если её нет.
   */
  async readCaseRecord(): Promise<RestrictedRecord | undefined> {
    return (await this.readRecords()).find((record) => record.id === this.configurationId);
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
   * Проверяет, принимает ли стенд логин в поле "Available to".
   * @param email Email логина.
   * @returns true, если логин принят.
   */
  async isRecipientValid(email: string): Promise<boolean> {
    const response = await this.sendBrowserRequest('POST', data.api.availableToValidate, {
      items: [email],
    });
    if (response.status !== 200)
      throw new Error(`POST ${data.api.availableToValidate}: HTTP ${response.status}`);
    return VALIDATE_SCHEMA.parse(JSON.parse(response.body)).invalidItems.length === 0;
  }

  /**
   * Регистрирует логин "Available to" на странице "Create a login" в отдельном браузерном
   * контексте (сессия администратора не меняется). Подтверждение не нужно: поле принимает
   * зарегистрированный логин.
   * @param email Email логина.
   */
  async registerRecipient(email: string): Promise<void> {
    const browser = this.page.context().browser();
    if (!browser) throw new Error('Нет браузера для отдельного контекста регистрации');
    const context = await browser.newContext();
    try {
      const signUp = new SignUpPage(await context.newPage(), this.baseUrl);
      await signUp.goto(signUp.page, new URL(data.routes.signUp, this.baseUrl).href);
      const password = data.recipientPassword;
      await signUp.fill(signUp.getField('email'), email, { sensitive: true });
      await signUp.fill(signUp.getField('password'), password, { sensitive: true });
      await signUp.fill(signUp.getField('confirmPassword'), password, { sensitive: true });
      await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
        await signUp.page.waitForFunction((ms) => performance.now() >= ms, data.buttonClickDelayMs);
      });
      await signUp.click(signUp.proceedButton);
      await signUp.waitFor(signUp.renderedLegalDocumentFrame);
      await signUp.scrollToBottom(signUp.legalDocumentContent);
      await signUp.click(signUp.acceptButton);
      await signUp.waitFor(signUp.page.getByText(data.texts.privacy, { exact: false }).first());
      const registered = signUp.page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' && isApiPath(response.url(), data.api.signUp),
        { timeout: data.pageLoadTimeoutMs },
      );
      registered.catch(() => undefined);
      await signUp.waitFor(signUp.renderedLegalDocumentFrame);
      await signUp.scrollToBottom(signUp.legalDocumentContent);
      await signUp.click(signUp.acceptButton);
      await this.waitForOkResponse(registered, 'POST регистрация логина Available to');
      await signUp.waitFor(signUp.page.getByText(data.texts.checkEmail, { exact: false }).first());
    } finally {
      await context.close();
    }
  }

  /**
   * Проверяет, что стенд принимает логин в "Available to"; иначе регистрирует его.
   * @param email Email логина.
   */
  async ensureRecipient(email: string): Promise<void> {
    if (await this.isRecipientValid(email)) return;
    try {
      await this.registerRecipient(email);
    } catch (error) {
      // Параллельный вариант мог зарегистрировать тот же адрес: решает повторная проверка ниже.
      test.info().annotations.push({ type: 'prep-warning', description: String(error) });
    }
    if (!(await this.isRecipientValid(email)))
      throw new Error(
        'Preconditions не выполнены: стенд не принял Email пользователя "Available to"',
      );
  }

  /**
   * Находит остатки прошлых прогонов кейса этого варианта: исходное имя или
   * "AA-901288 renamed" с архивом кейса (имя архива содержит метку варианта).
   * @returns Идентификаторы конфигураций.
   */
  async findLeftoverIds(): Promise<number[]> {
    const ids: number[] = [];
    for (const record of await this.readRecords()) {
      if (record.name === data.original.name) ids.push(record.id);
      else if (record.name === data.updated.name) {
        const details = DETAILS_SCHEMA.parse(await this.readApi(this.getDetailsPath(record.id)));
        if (details.archiveFileName?.startsWith(data.getNamePrefix())) ids.push(record.id);
      }
    }
    return ids;
  }

  /**
   * Удаляет restricted-конфигурации через UI (3dot строки → "Delete" → подтверждение).
   * @param ids Идентификаторы конфигураций.
   */
  async deleteConfigurations(ids: number[]): Promise<void> {
    await new CloudPidsRestrictedSortPage(this.page).deleteConfigurations(ids);
  }

  /**
   * Выбирает архив в поле "CONFIGURATION FILE" и ждёт успешной предзагрузки.
   * @param file Архив.
   */
  async attachArchive(file: EditArchiveFile): Promise<void> {
    const preUpload = this.waitForApi(data.api.preUpload, 'POST');
    await test.step(`Выбрать файл конфигурации [файл=${file.name}]`, () =>
      this.fileInput.setInputFiles(file));
    await this.waitForOkResponse(preUpload, `POST предзагрузка ${file.name}`);
    await this.waitFor(this.findSelectedFile(file.name));
  }

  /**
   * Нажимает "Continue" первого окна визарда и ждёт второго окна. Ранний клик app-button
   * (пока форма окна 1 не готова) стенд молча игнорирует, поэтому клик повторяется, пока
   * открыто окно 1.
   */
  async submitFileStep(): Promise<void> {
    await this.waitForClickDelay();
    await test.step(`Нажать кнопку до перехода к окну 2 [локатор=${this.continueButton}]`, () =>
      expect(async () => {
        if (!(await this.availableToInput.isVisible())) await this.click(this.continueButton);
        await expect(this.availableToInput).toBeVisible({ timeout: data.continueWaitMs });
      }).toPass({ timeout: data.pageLoadTimeoutMs }));
  }

  /**
   * Заменяет теги "AVAILABLE TO" одним новым тегом.
   * @param email Email пользователя.
   */
  async replaceAvailableTo(email: string): Promise<void> {
    while ((await this.removeTagButtons.count()) > 0) {
      const before = await this.removeTagButtons.count();
      await this.click(this.removeTagButtons.first());
      await this.waitFor(this.availableToTags.nth(before - 1), 'detached');
    }
    await this.click(this.availableToInput);
    await this.fill(this.availableToInput, email, { sensitive: true });
    await this.press(this.availableToInput, 'Enter');
    await this.waitFor(this.availableToTags.first());
  }

  /**
   * Заполняет окно деталей визарда: "AVAILABLE TO" и "PRIVATE COMMENTS".
   * @param values Значения полей.
   */
  async fillDetails(values: EditConfigurationValues): Promise<void> {
    await this.replaceAvailableTo(values.availableTo);
    await this.fill(this.privateCommentsInput, values.privateComments);
  }

  /**
   * Создаёт тестовую конфигурацию визардом "Add configuration" с исходным архивом и значениями
   * и запоминает её идентификатор.
   */
  async createCaseConfiguration(): Promise<void> {
    const { originalFile, original } = data;
    await this.click(this.addConfigurationButton);
    await this.waitFor(this.fileStep);
    await this.attachArchive(originalFile);
    await this.fill(this.configurationNameInput, original.name);
    await this.submitFileStep();
    await this.fillDetails(original);
    const created = this.waitForApi(data.api.restricted, 'POST');
    await this.click(this.submitButton);
    await this.waitForOkResponse(created, 'POST создание restricted-конфигурации');
    await this.waitFor(this.wizard, 'detached');
    const record = (await this.readRecords()).find((item) => item.name === original.name);
    if (!record) throw new Error(`Нет конфигурации ${original.name} в списке`);
    this.configurationId = record.id;
  }

  /**
   * Preconditions: вход администратором, зарегистрированные логины "Available to", удаление
   * остатков прошлых прогонов, тестовая конфигурация с зафиксированными значениями и
   * "Modified at", стартовая страница — вкладка "RESTRICTED".
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openRestrictedTab();
    await this.ensureRecipient(data.original.availableTo);
    await this.ensureRecipient(data.updated.availableTo);
    await this.waitForProcessingFinished('все', () => true);
    await this.deleteConfigurations(await this.findLeftoverIds());
    await this.openRestrictedTab();
    await this.createCaseConfiguration();
    await this.waitForProcessingFinished(
      data.original.name,
      ({ id }) => id === this.configurationId,
    );
    const record = await this.readCaseRecord();
    if (record?.privateComments !== data.original.privateComments)
      throw new Error('Preconditions не выполнены: тестовая конфигурация не сохранила значения');
    this.recordBeforeEdit = record;
    await this.waitForProcessingFinished('все', () => true);
    await this.openRestrictedTab();
    await this.waitFor(this.findRow(data.original.name));
  }

  /**
   * Возвращает запись тестовой конфигурации, зафиксированную до редактирования.
   * @returns Запись конфигурации.
   */
  get originalRecord(): RestrictedRecord {
    if (!this.recordBeforeEdit) throw new Error('Нет записи конфигурации до редактирования');
    return this.recordBeforeEdit;
  }

  /**
   * Нажимает 3dot в строке конфигурации.
   * @param name Текущее название конфигурации.
   */
  async openRowMenu(name: string): Promise<void> {
    await this.click(this.findRow(name).locator('app-context-menu'));
  }

  /** Выбирает "Edit" в открытом дропдауне и ждёт загрузки визарда редактирования. */
  async selectEditOption(): Promise<void> {
    const details = this.waitForApi(this.getDetailsPath());
    await this.click(this.editMenuItem);
    await this.waitForOkResponse(details, 'GET карточка restricted-конфигурации');
    await this.checkTextContains(this.fileStep, data.texts.editStep1);
    await this.waitFor(this.versionInput);
    await this.waitFor(this.availableToTags.first(), 'attached');
  }

  /**
   * Открывает визард редактирования: 3dot → "Edit".
   * @param name Текущее название конфигурации.
   */
  async openEditWizard(name: string): Promise<void> {
    await this.openRowMenu(name);
    await this.selectEditOption();
  }

  /**
   * Заполняет визард редактирования: архив, "CONFIGURATION NAME" (на стенде поле в окне 1),
   * "Continue", "AVAILABLE TO" и "PRIVATE COMMENTS".
   * @param file Архив.
   * @param values Значения полей.
   */
  async fillEditWizard(file: EditArchiveFile, values: EditConfigurationValues): Promise<void> {
    await this.attachArchive(file);
    await this.fill(this.configurationNameInput, values.name);
    await this.submitFileStep();
    await this.checkTextContains(this.detailsStep, data.texts.editStep2);
    await this.fillDetails(values);
  }

  /**
   * Нажимает "Save" и ждёт PUT конфигурации и обновлённого списка с новым названием.
   * @param name Название конфигурации после сохранения.
   * @returns Запись конфигурации из списка, загруженного приложением после сохранения.
   */
  async saveConfiguration(name: string): Promise<RestrictedRecord> {
    const saved = this.waitForApi(this.getDetailsPath(), 'PUT');
    const listed = this.page.waitForResponse(
      async (response) =>
        response.request().method() === 'GET' &&
        isApiPath(response.url(), data.api.restricted) &&
        response.ok() &&
        LIST_SCHEMA.safeParse(await response.json().catch(() => null)).data?.records.some(
          (record) => record.id === this.configurationId && record.name === name,
        ) === true,
      { timeout: data.pageLoadTimeoutMs },
    );
    listed.catch(() => undefined);
    await this.click(this.saveButton);
    await this.waitForOkResponse(saved, 'PUT сохранение restricted-конфигурации');
    const list = await this.waitForOkResponse(listed, 'GET список после сохранения');
    const record = LIST_SCHEMA.parse(await list.json()).records.find(
      (item) => item.id === this.configurationId,
    );
    if (!record) throw new Error(`Нет конфигурации ${this.configurationId} в списке`);
    await this.waitFor(this.wizard, 'detached');
    return record;
  }

  /**
   * Проверяет теги "Available to" визарда: один тег, равный ожидаемому Email без учёта регистра.
   * @param email Ожидаемый Email.
   * @param expectedResult Текст пункта ожидаемого результата.
   */
  async checkAvailableToTag(email: string, expectedResult: string): Promise<void> {
    await this.checkElementCount(this.availableToTags, 1, expectedResult);
    const tag = await this.getAttribute(this.availableToTags, 'value', { required: true });
    await this.checkEqual(
      tag.toLowerCase(),
      email.toLowerCase(),
      'Тег "Available to" (без учёта регистра)',
      expectedResult,
    );
  }

  /**
   * Cleanup: ждёт завершения обработки, возвращает исходный архив и значения через 3dot → "Edit",
   * затем удаляет тестовую конфигурацию через API.
   */
  async cleanCase(): Promise<void> {
    try {
      const record = this.configurationId ? await this.readCaseRecord() : undefined;
      if (record && record.name !== data.original.name) {
        // Блокировка обработки общая для стенда: сохранение недоступно, пока что-то в обработке.
        await this.waitForProcessingFinished('все', () => true);
        // Переход на вкладку закрывает визард, если тест упал посреди него.
        await this.openRestrictedTab();
        await this.openEditWizard(record.name);
        await this.fillEditWizard(data.originalFile, data.original);
        await this.saveConfiguration(data.original.name);
      }
    } finally {
      const ids = [
        ...new Set([
          ...(await this.findLeftoverIds()),
          ...(this.configurationId ? [this.configurationId] : []),
        ]),
      ];
      try {
        await this.waitForProcessingFinished(data.getNamePrefix(), ({ id }) => ids.includes(id));
      } finally {
        await this.deleteConfigurations(ids);
      }
    }
  }

  /**
   * Сценарий AA-901288-001: редактирование Restricted-конфигурации с действительным архивом.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 5.3.
   */
  static async checkRestrictedConfigurationEdit({
    cloudPidsRestrictedEditValidPage: page,
    expectedResult,
  }: CloudPidsRestrictedEditValidFixtures): Promise<void> {
    const before = page.originalRecord;
    const { original, updated } = data;
    // Шаг 1: 3dot в строке тестовой конфигурации.
    await page.openRowMenu(original.name);
    await page.checkVisibility(page.editMenuItem, data.expectedMenu);
    // Шаг 2: "Edit".
    await page.selectEditOption();
    await page.checkEditable(page.versionInput, { not: true }, data.expectedVersion);
    await page.checkValue(page.configurationNameInput, original.name, data.expectedPrefilled);
    await page.checkAvailableToTag(original.availableTo, data.expectedPrefilled);
    await page.checkValue(
      page.privateCommentsInput,
      original.privateComments,
      data.expectedPrefilled,
    );
    // Шаги 3–4: другой архив, "Continue", новые значения.
    await page.fillEditWizard(data.newFile, updated);
    // Шаг 5: "Save".
    const saved = await page.saveConfiguration(updated.name);
    // 5.2: файл изменился — конфигурация в обработке.
    await page.checkEqual(
      saved.inProcessing,
      true,
      'Конфигурация в обработке после сохранения',
      data.expectedProcessing,
    );
    await page.checkTextContains(
      page.findRow(updated.name),
      data.texts.processing,
      data.expectedProcessing,
    );
    // 5.1: сохранённые значения равны значениям визарда.
    await page.checkEqual(saved.name, updated.name, 'Название конфигурации', data.expectedSaved);
    await page.checkEqual(
      saved.privateComments,
      updated.privateComments,
      'Private comments конфигурации',
      data.expectedSaved,
    );
    await page.waitForProcessingFinished(updated.name, ({ id }) => id === saved.id);
    await page.openRestrictedTab();
    await page.openEditWizard(updated.name);
    // Повторно открытый визард не сохраняется: Cleanup открывает вкладку заново.
    await page.checkValue(page.configurationNameInput, updated.name, data.expectedSaved);
    await page.checkAvailableToTag(updated.availableTo, data.expectedSaved);
    await page.checkValue(page.privateCommentsInput, updated.privateComments, data.expectedSaved);
    // 5.3: "Modified at" изменился.
    await page.checkEqual(
      saved.modifiedAt !== before.modifiedAt,
      true,
      `"Modified at" изменился [было=${before.modifiedAt}, стало=${saved.modifiedAt}]`,
      expectedResult,
    );
  }
}
