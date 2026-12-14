import { test, type Locator, type Page, type Request, type Response } from '@playwright/test';
import { z } from 'zod';
import {
  CLOUD_PIDS_RESTRICTED_FILTERS as data,
  type FilterCaseRole,
} from '../testdata/cloudPidsRestrictedFilters.js';
import { isRunName } from '../testdata/runData.js';
import { expect } from '../ui/failureEvidence.js';
import { SignUpPage } from './SignUpPage.w7.js';
import { WebPageObject } from './WebPageObject.w7.js';

type CloudPidsRestrictedFiltersFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsRestrictedFiltersFixtures.js').test>[2]
>[0];

/** Ответ списка restricted-конфигураций. */
const LIST_SCHEMA = z.object({
  countFiltered: z.number().int().nullable().optional(),
  records: z.array(
    z.object({
      id: z.number().int(),
      version: z.number().int(),
      name: z.string(),
      inProcessing: z.boolean().nullable().optional(),
    }),
  ),
});

/** Карточка restricted-конфигурации: значения "AVAILABLE TO". */
const DETAILS_SCHEMA = z.object({ availableToItems: z.array(z.string()) });

/** Ответ проверки значений "AVAILABLE TO". */
const VALIDATE_SCHEMA = z.object({ invalidItems: z.array(z.string()) });

/** Список прошивок Auto Agent: доступы текущей и прежних версий. */
const FIRMWARE_SCHEMA = z.object({
  currentVersion: z.object({ availableTo: z.array(z.string()).nullable().optional() }).nullish(),
  records: z.array(z.object({ availableTo: z.array(z.string()).nullable().optional() })),
});

/** Restricted-конфигурация из API. */
type RestrictedRecord = z.infer<typeof LIST_SCHEMA>['records'][number];

/** Фильтр вкладки: "Email" или "Auto Agent SN". */
type FilterKind = keyof typeof data.filters;

const ROW_SELECTOR = 'app-table-body-row';

/**
 * Формирует ключ строки "версия|имя".
 * @param record Запись ответа API.
 * @returns Ключ строки.
 */
function formatRowKey(record: { version: number | string; name: string }): string {
  return `${String(record.version).trim()}|${record.name.trim()}`;
}

/**
 * Читает в браузере ключи строк таблицы "версия|имя".
 * @param selector Селектор строк таблицы.
 * @returns Ключи строк в порядке таблицы.
 */
function readRowKeysInBrowser(selector: string): string[] {
  return [...document.querySelectorAll<HTMLElement>(selector)].map((row) => {
    const version = row.querySelector<HTMLElement>('.configuration-version');
    const name = row.querySelector<HTMLElement>('.configuration-name');
    return `${(version?.innerText ?? '').trim()}|${(name?.innerText ?? '').trim()}`;
  });
}

/**
 * Проверяет, что путь адреса совпадает с путём API без учёта регистра.
 * @param url Адрес запроса.
 * @param path Путь API.
 * @returns true, если пути совпадают.
 */
function isApiPath(url: string, path: string): boolean {
  return new URL(url).pathname.toLowerCase() === path.toLowerCase();
}

/** Вкладка "RESTRICTED": фильтры "Email" и "Auto Agent SN". */
export class CloudPidsRestrictedFiltersPage extends WebPageObject {
  /** Конфигурации кейса по ролям. */
  private caseRecords = new Map<FilterCaseRole, RestrictedRecord>();

  /** SN тестового устройства, который стенд принимает в "AVAILABLE TO". */
  private serialNumber = '';

  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит кнопку "Add configuration".
   * @returns Локатор кнопки.
   */
  get addConfigurationButton(): Locator {
    return this.page.locator('app-button-icon.filters-bar__add-button');
  }

  /**
   * Находит строки таблицы конфигураций.
   * @returns Локатор строк.
   */
  get configurationRows(): Locator {
    return this.page.locator(ROW_SELECTOR);
  }

  /**
   * Находит мастер "Add restricted configuration".
   * @returns Локатор мастера.
   */
  get wizard(): Locator {
    return this.page.locator('app-add-restricted-configuration-wizard');
  }

  /**
   * Находит поле "VERSION" мастера: признак открытого первого окна.
   * @returns Локатор поля.
   */
  get wizardVersionInput(): Locator {
    return this.wizard.locator('input[formcontrolname="version"]');
  }

  /**
   * Находит поле "CONFIGURATION NAME" мастера.
   * @returns Локатор поля.
   */
  get wizardNameInput(): Locator {
    return this.wizard.locator('input[formcontrolname="configurationName"]');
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
   * Находит поле ввода "AVAILABLE TO" окна деталей.
   * @returns Локатор поля тегов.
   */
  get availableToInput(): Locator {
    return this.detailsStep.locator('.tagify__input');
  }

  /**
   * Находит теги "AVAILABLE TO" окна деталей.
   * @returns Локатор тегов.
   */
  get availableToTags(): Locator {
    return this.detailsStep.locator('tag.tagify__tag');
  }

  /**
   * Находит кнопку "Submit" окна деталей.
   * @returns Локатор кнопки.
   */
  get submitButton(): Locator {
    return this.detailsStep.locator('app-button').filter({ hasText: /^\s*Submit\s*$/u });
  }

  /**
   * Находит фильтр панели по подписи.
   * @param kind Фильтр: email или sn.
   * @returns Локатор app-dropdown-autocomplete-multiple.
   */
  locateFilter(kind: FilterKind): Locator {
    // После выбора заголовок меняется на "1 email" / "1 Auto Agent SN".
    const header = kind === 'email' ? /\bemail\b/iu : /Auto Agent SN/u;
    return this.page.locator('app-dropdown-autocomplete-multiple').filter({
      has: this.page.locator('app-dropdown-match-filter', { hasText: header }),
    });
  }

  /**
   * Находит заголовок фильтра (кнопку раскрытия).
   * @param kind Фильтр: email или sn.
   * @returns Локатор app-dropdown-match-filter.
   */
  locateFilterHeader(kind: FilterKind): Locator {
    return this.locateFilter(kind).locator('app-dropdown-match-filter');
  }

  /**
   * Находит поле ввода значения фильтра.
   * @param kind Фильтр: email или sn.
   * @returns Локатор поля.
   */
  locateFilterInput(kind: FilterKind): Locator {
    return this.locateFilter(kind).locator('input.simple-input');
  }

  /**
   * Находит подсказку фильтра с введённым значением (стенд показывает её в верхнем регистре).
   * @param kind Фильтр: email или sn.
   * @param value Введённое значение.
   * @returns Локатор пункта списка.
   */
  locateFilterSuggestion(kind: FilterKind, value: string): Locator {
    const escaped = value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
    return this.locateFilter(kind)
      .locator('app-dropdown-item')
      .filter({ hasText: new RegExp(`^\\s*${escaped}\\s*$`, 'iu') });
  }

  /**
   * Находит крестик очистки фильтра.
   * @param kind Фильтр: email или sn.
   * @returns Локатор значка.
   */
  locateFilterClearIcon(kind: FilterKind): Locator {
    return this.locateFilterHeader(kind).locator('img.clear-icon');
  }

  /**
   * Строит абсолютный адрес стенда по пути.
   * @param path Путь страницы или API.
   * @returns Абсолютный адрес.
   */
  buildUrl(path: string): string {
    return new URL(path, data.adminCredentials.baseUrl).href;
  }

  /**
   * Проверяет, что ответ относится к пути и методу.
   * @param response Ответ браузера.
   * @param path Путь запроса.
   * @param method HTTP-метод.
   * @returns true, если путь и метод совпадают.
   */
  isRequest(response: Response, path: string, method: string): boolean {
    return isApiPath(response.url(), path) && response.request().method() === method;
  }

  /** Выполняет вход администратором AA. */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.adminCredentials;
    await test.step(`Открыть форму входа [учётная_запись=${'ADMIN_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.pageTimeoutMs, waitUntil: 'commit' });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//u, { timeout: data.pageTimeoutMs });
    });
  }

  /** Открывает вкладку "RESTRICTED" и ждёт загрузки таблицы и панели фильтров. */
  async openRestrictedRoute(): Promise<void> {
    const listLoaded = this.page.waitForResponse(
      (response) => this.isRequest(response, data.api.restricted, 'GET'),
      { timeout: data.pageTimeoutMs },
    );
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
    await this.waitFor(this.addConfigurationButton);
    await this.waitFor(this.locateFilterHeader('sn'));
  }

  /**
   * Выполняет GET к API стенда в сессии администратора.
   * @param path Путь API с параметрами.
   * @returns Тело ответа JSON.
   */
  async readApi(path: string): Promise<unknown> {
    return this.performAction(`Прочитать ответ API [путь=${path}]`, async () => {
      const response = await this.page.request.get(this.buildUrl(path));
      if (!response.ok()) throw new Error(`GET ${path}: статус ${response.status()}`);
      return response.json();
    });
  }

  /**
   * Отправляет запрос с телом JSON из страницы приложения (как кнопки приложения).
   * @param method HTTP-метод.
   * @param path Путь API.
   * @param body Тело запроса.
   * @returns Статус и текст ответа.
   */
  async sendBrowserRequest(
    method: string,
    path: string,
    body: unknown,
  ): Promise<{ status: number; text: string }> {
    return this.performAction(`Отправить запрос API [метод=${method}, путь=${path}]`, () =>
      this.page.evaluate(
        async ({ requestMethod, requestPath, requestBody }) => {
          const response = await fetch(requestPath, {
            method: requestMethod,
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(requestBody),
          });
          return { status: response.status, text: await response.text() };
        },
        { requestMethod: method, requestPath: path, requestBody: body },
      ),
    );
  }

  /**
   * Читает restricted-конфигурации через API.
   * @param filter Параметр фильтра списка и идентификатор значения (без него — весь список).
   * @returns Записи списка.
   */
  async readRecords(filter?: { param: string; id: string }): Promise<RestrictedRecord[]> {
    const params = new URLSearchParams({ skip: '0', take: String(data.apiTake) });
    if (filter) params.set(filter.param, filter.id);
    const body = await this.readApi(`${data.api.restricted}?${params.toString()}`);
    return LIST_SCHEMA.parse(body).records;
  }

  /**
   * Читает значения "AVAILABLE TO" конфигурации.
   * @param id Идентификатор конфигурации.
   * @returns Значения поля.
   */
  async readAvailableTo(id: number): Promise<string[]> {
    const body = await this.readApi(data.api.details.replace(':id', String(id)));
    return DETAILS_SCHEMA.parse(body).availableToItems;
  }

  /**
   * Проверяет значения "AVAILABLE TO" на стенде.
   * @param items Email-логины или SN.
   * @returns Значения, которые стенд не принял.
   */
  async readInvalidRecipients(items: string[]): Promise<string[]> {
    const response = await this.sendBrowserRequest('POST', data.api.availableToValidate, {
      items,
    });
    if (response.status !== 200)
      throw new Error(`POST ${data.api.availableToValidate}: статус ${response.status}`);
    return VALIDATE_SCHEMA.parse(JSON.parse(response.text)).invalidItems;
  }

  /**
   * Находит SN тестового устройства: значения без "@" из доступов прошивок Auto Agent,
   * которые стенд принимает в "AVAILABLE TO" (в .env SN нет).
   */
  async findSerialNumber(): Promise<void> {
    const candidates = new Set<string>();
    for (const hardware of data.firmwareHardwareVersions) {
      const params = new URLSearchParams({
        sortBy: 'versionNumber',
        sortDir: 'desc',
        skip: '0',
        take: String(data.apiTake),
      });
      const path = `${data.api.firmwareList.replace(':hardware', String(hardware))}?${params}`;
      const list = FIRMWARE_SCHEMA.parse(await this.readApi(path));
      for (const record of [...list.records, list.currentVersion ?? {}])
        for (const item of record.availableTo ?? [])
          if (!item.includes('@')) candidates.add(item.trim().toUpperCase());
    }
    const sorted = [...candidates].sort();
    if (sorted.length === 0)
      throw new Error('Preconditions не выполнены: на стенде нет SN тестового устройства');
    const invalid = new Set(await this.readInvalidRecipients(sorted));
    const valid = sorted.find((item) => !invalid.has(item));
    if (!valid)
      throw new Error('Preconditions не выполнены: стенд не принимает ни одного SN устройства');
    this.serialNumber = valid;
  }

  /**
   * Регистрирует логин "AVAILABLE TO" на странице "Create a login" в отдельном браузерном
   * контексте (сессия администратора не меняется); подтверждение не требуется.
   * @param email Email логина.
   */
  async registerRecipient(email: string): Promise<void> {
    const browser = this.page.context().browser();
    if (!browser) throw new Error('Нет браузера для отдельного контекста регистрации');
    const context = await browser.newContext();
    try {
      const { baseUrl } = data.adminCredentials;
      const signUp = new SignUpPage(await context.newPage(), baseUrl);
      await signUp.goto(signUp.page, new URL(data.routes.signUp, baseUrl).href);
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
        { timeout: data.pageTimeoutMs },
      );
      registered.catch(() => undefined);
      await signUp.waitFor(signUp.renderedLegalDocumentFrame);
      await signUp.scrollToBottom(signUp.legalDocumentContent);
      await signUp.click(signUp.acceptButton);
      await test.step(`Дождаться регистрации логина [путь=${data.api.signUp}]`, async () => {
        const response = await registered;
        if (!response.ok()) throw new Error(`POST ${data.api.signUp}: ${response.status()}`);
      });
      await signUp.waitFor(signUp.page.getByText(data.texts.checkEmail, { exact: false }).first());
    } finally {
      await context.close();
    }
  }

  /** Проверяет, что стенд принимает email кейса в "AVAILABLE TO"; иначе регистрирует логин. */
  async ensureEmailRecipient(): Promise<void> {
    const email = data.filterEmail;
    if ((await this.readInvalidRecipients([email])).length === 0) return;
    try {
      await this.registerRecipient(email);
    } catch (error) {
      // Параллельный вариант мог зарегистрировать тот же адрес: решает повторная проверка.
      test.info().annotations.push({ type: 'prep-warning', description: String(error) });
    }
    if ((await this.readInvalidRecipients([email])).length > 0)
      throw new Error('Preconditions не выполнены: стенд не принял email кейса в "AVAILABLE TO"');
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

  /**
   * Выбирает тестовый архив в поле "CONFIGURATION FILE" и ждёт предзагрузки.
   * @param name Имя конфигурации (архив называется так же).
   */
  async attachArchive(name: string): Promise<void> {
    const preUpload = this.page.waitForResponse(
      (response) => this.isRequest(response, data.api.preUpload, 'POST'),
      { timeout: data.pageTimeoutMs },
    );
    preUpload.catch(() => undefined);
    const fileName = `${name}.7z`;
    await this.performAction(`Выбрать файл конфигурации [файл=${fileName}]`, () =>
      this.wizardFileInput.setInputFiles({
        name: fileName,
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
   * Добавляет значение в "AVAILABLE TO" окна деталей.
   * @param value Email-логин или SN.
   */
  async addAvailableTo(value: string): Promise<void> {
    await this.click(this.availableToInput);
    await this.fill(this.availableToInput, value);
    await this.press(this.availableToInput, 'Enter');
    await this.waitFor(this.availableToTags.first());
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
   * Создаёт конфигурацию кейса мастером "Add configuration" (Preconditions).
   * @param role Роль конфигурации.
   * @param availableTo Значение "AVAILABLE TO" (undefined — поле пустое).
   * @returns true, если стенд создал конфигурацию.
   */
  async createConfiguration(role: FilterCaseRole, availableTo?: string): Promise<boolean> {
    const name = data.formatConfigurationName(role);
    await this.click(this.addConfigurationButton);
    await this.waitFor(this.wizardVersionInput);
    await this.attachArchive(name);
    await this.fill(this.wizardNameInput, name);
    await this.submitArchiveStep();
    if (availableTo) await this.addAvailableTo(availableTo);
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

  /**
   * Находит конфигурации текущего прогона (по метке прогона в имени).
   * @returns Записи с именами прогона.
   */
  async readRunRecords(): Promise<RestrictedRecord[]> {
    return (await this.readRecords()).filter((record) => isRunName(record.name));
  }

  /** Создаёт недостающие конфигурации кейса и ждёт окончания их обработки. */
  async ensureCaseConfigurations(): Promise<void> {
    const availableTo: Record<FilterCaseRole, string | undefined> = {
      email: data.filterEmail,
      sn: this.serialNumber,
      other: undefined,
    };
    for (let attempt = 1; attempt <= data.createAttempts; attempt++) {
      const existing = new Set((await this.readRunRecords()).map((record) => record.name));
      const missing = data.roles.filter(
        (role) => !existing.has(data.formatConfigurationName(role)),
      );
      if (missing.length === 0) break;
      for (const role of missing) await this.createConfiguration(role, availableTo[role]);
    }
    const names = data.roles.map((role) => data.formatConfigurationName(role));
    await test.step(`Дождаться обработки конфигураций [имена=${names.join(', ')}]`, async () => {
      await expect
        .poll(
          async () =>
            (await this.readRunRecords())
              .filter((record) => names.includes(record.name) && record.inProcessing !== true)
              .map((record) => record.name)
              .sort(),
          {
            message: 'Конфигурации кейса созданы и обработаны',
            timeout: data.processingWaitMs,
            intervals: [data.processingPollMs],
          },
        )
        .toEqual([...names].sort());
    });
    const records = await this.readRunRecords();
    for (const role of data.roles) {
      const record = records.find((item) => item.name === data.formatConfigurationName(role));
      if (record) this.caseRecords.set(role, record);
    }
  }

  /**
   * Возвращает запись конфигурации кейса.
   * @param role Роль конфигурации.
   * @returns Запись.
   */
  getCaseRecord(role: FilterCaseRole): RestrictedRecord {
    const record = this.caseRecords.get(role);
    if (!record) throw new Error(`Нет конфигурации кейса ${role}`);
    return record;
  }

  /**
   * Выполняет Preconditions: вход администратором, Test Data (email-логин, SN устройства,
   * три конфигурации прогона) и стартовая страница — вкладка "RESTRICTED".
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openRestrictedRoute();
    await this.findSerialNumber();
    await this.ensureEmailRecipient();
    await this.ensureCaseConfigurations();
    await this.openRestrictedRoute();
  }

  /**
   * Ждёт GET списка, отправленный после изменения фильтров, и перерисовки таблицы по нему.
   * @param isExpected Условие на запрос списка (параметры фильтров).
   * @param action Действие, меняющее фильтр.
   * @param title Описание ожидания для отчёта.
   * @returns Запрос списка и число отфильтрованных записей.
   */
  async applyFilterChange(
    isExpected: (url: URL) => boolean,
    action: () => Promise<void>,
    title: string,
  ): Promise<{ request: Request; countFiltered: number }> {
    const listRequest = this.page.waitForRequest(
      (request) => {
        const url = new URL(request.url());
        return (
          request.method() === 'GET' &&
          isApiPath(request.url(), data.api.restricted) &&
          url.searchParams.get('skip') === '0' &&
          isExpected(url)
        );
      },
      { timeout: data.listTimeoutMs },
    );
    listRequest.catch(() => undefined);
    await action();
    return test.step(`Дождаться списка конфигураций [фильтр=${title}]`, async () => {
      const request = await listRequest;
      const response = await request.response();
      if (!response?.ok()) throw new Error(`Список не загрузился: ${response?.status()}`);
      const list = LIST_SCHEMA.parse(await response.json());
      const keys = list.records.map(formatRowKey);
      await expect
        .poll(() => this.page.evaluate(readRowKeysInBrowser, ROW_SELECTOR), {
          message: `Таблица показывает первую порцию списка (${title})`,
          timeout: data.listTimeoutMs,
        })
        .toEqual(keys);
      return { request, countFiltered: list.countFiltered ?? list.records.length };
    });
  }

  /**
   * Вводит значение в фильтр, выбирает подсказку и ждёт отфильтрованного списка.
   * @param kind Фильтр: email или sn.
   * @param value Значение фильтра.
   * @returns Идентификатор значения фильтра и число отфильтрованных записей.
   */
  async applyFilter(kind: FilterKind, value: string): Promise<{ id: string; total: number }> {
    const { listParam } = data.filters[kind];
    await this.click(this.locateFilterHeader(kind));
    await this.fill(this.locateFilterInput(kind), value);
    const suggestion = this.locateFilterSuggestion(kind, value);
    await this.waitFor(suggestion);
    const { request, countFiltered } = await this.applyFilterChange(
      (url) => url.searchParams.has(listParam),
      () => this.click(suggestion),
      `${data.filters[kind].label}=${value}`,
    );
    const id = new URL(request.url()).searchParams.get(listParam) ?? '';
    return { id, total: countFiltered };
  }

  /**
   * Очищает фильтр крестиком и ждёт полного списка.
   * @param kind Фильтр: email или sn.
   * @returns Число записей списка.
   */
  async clearFilter(kind: FilterKind): Promise<number> {
    const { countFiltered } = await this.applyFilterChange(
      (url) =>
        !url.searchParams.has(data.filters.email.listParam) &&
        !url.searchParams.has(data.filters.sn.listParam),
      () => this.click(this.locateFilterClearIcon(kind)),
      `очистка ${data.filters[kind].label}`,
    );
    return countFiltered;
  }

  /**
   * Подгружает строки прокруткой, пока не выполнится условие или не загрузится весь список.
   * @param total Сколько строк в списке.
   * @param isDone Условие остановки по текущим ключам строк.
   * @returns Ключи строк таблицы.
   */
  async loadRows(total: number, isDone: (keys: string[]) => boolean): Promise<string[]> {
    for (let scroll = 1; scroll <= data.maxScrolls; scroll++) {
      const keys = await this.readRowKeys();
      if (keys.length >= total || isDone(keys)) return keys;
      const loaded =
        await test.step(`Прокрутить список конфигураций [строк=${keys.length}, всего=${total}]`, async () => {
          await this.configurationRows.last().scrollIntoViewIfNeeded();
          const viewport = this.page.viewportSize();
          if (viewport) await this.page.mouse.move(viewport.width / 2, viewport.height / 2);
          await this.page.mouse.wheel(0, data.scrollStepPx);
          return this.page
            .waitForFunction(
              ({ selector, rows }) => document.querySelectorAll(selector).length > rows,
              { selector: ROW_SELECTOR, rows: keys.length },
              { timeout: data.scrollWaitMs },
            )
            .then(
              () => true,
              () => false,
            );
        });
      if (!loaded) return this.readRowKeys();
    }
    return this.readRowKeys();
  }

  /**
   * Читает строки таблицы "версия|имя".
   * @returns Ключи строк в порядке таблицы.
   */
  async readRowKeys(): Promise<string[]> {
    return this.performAction(`Прочитать строки таблицы [селектор=${ROW_SELECTOR}]`, () =>
      this.page.evaluate(readRowKeysInBrowser, ROW_SELECTOR),
    );
  }

  /**
   * Шаги 1–2: применяет фильтр, подгружает все отфильтрованные строки и одной проверкой
   * сверяет: у каждой строки значение есть в "AVAILABLE TO", своя конфигурация показана,
   * две другие — нет.
   * @param kind Фильтр: email или sn.
   * @param value Значение фильтра.
   * @param own Конфигурация, у которой значение есть в "AVAILABLE TO".
   * @param expectedResult Пункт ожидаемого результата 1.1 или 2.1.
   */
  async checkFilterResult(
    kind: FilterKind,
    value: string,
    own: FilterCaseRole,
    expectedResult: string,
  ): Promise<void> {
    const { id, total } = await this.applyFilter(kind, value);
    const keys = await this.loadRows(total, () => false);
    const filtered = await this.readRecords({ param: data.filters[kind].listParam, id });
    const rowsWithoutValue: string[] = [];
    for (const key of keys) {
      const record = filtered.find((item) => formatRowKey(item) === key);
      const items = record ? await this.readAvailableTo(record.id) : [];
      if (!items.some((item) => item.toLowerCase() === value.toLowerCase()))
        rowsWithoutValue.push(key);
    }
    const others = data.roles.filter((role) => role !== own);
    await this.checkDeepEqual(
      {
        allFilteredRowsShown: keys.length >= total,
        rowsWithoutValue,
        ownShown: keys.includes(formatRowKey(this.getCaseRecord(own))),
        othersShown: others.filter((role) => keys.includes(formatRowKey(this.getCaseRecord(role)))),
      },
      { allFilteredRowsShown: true, rowsWithoutValue: [], ownShown: true, othersShown: [] },
      `Список RESTRICTED с фильтром "${data.filters[kind].label}"`,
      expectedResult,
    );
  }

  /**
   * Шаг 3: очищает фильтр "Auto Agent SN", подгружает строки до трёх конфигураций кейса и
   * проверяет, что все они снова показаны.
   * @param expectedResult Пункт ожидаемого результата 3.1.
   */
  async checkClearedFilters(expectedResult: string): Promise<void> {
    const total = await this.clearFilter('sn');
    const own = data.roles.map((role) => formatRowKey(this.getCaseRecord(role)));
    const keys = await this.loadRows(total, (rows) => own.every((key) => rows.includes(key)));
    await this.checkDeepEqual(
      data.roles.filter((role) => keys.includes(formatRowKey(this.getCaseRecord(role)))),
      data.roles,
      'Конфигурации кейса в списке RESTRICTED после очистки фильтров',
      expectedResult,
    );
  }

  /**
   * Удаляет конфигурации прогона через API (тело как у кнопки Delete приложения); пока стенд
   * обрабатывает чью-то конфигурацию, DELETE отвечает 405 — запрос повторяется.
   * @param ids Идентификаторы конфигураций.
   */
  async deleteConfigurations(ids: number[]): Promise<void> {
    if (ids.length === 0) return;
    const idList = ids.join(', ');
    await test.step(`Отправить запрос удаления конфигураций [путь=${data.api.restricted}, id=${idList}]`, async () => {
      await expect
        .poll(
          async () =>
            (
              await this.sendBrowserRequest('DELETE', data.api.restricted, {
                emailIds: [],
                serialNumberIds: [],
                search: null,
                selectAllState: 0,
                explicitEntities: ids,
              })
            ).status,
          {
            message: `DELETE ${data.api.restricted}`,
            timeout: data.processingWaitMs,
            intervals: [data.processingPollMs],
          },
        )
        .toBe(200);
    });
  }

  /**
   * Cleanup: очищает фильтры "Email" и "Auto Agent SN", если они заданы, и удаляет только
   * конфигурации текущего прогона (по метке прогона в имени).
   */
  async cleanCase(): Promise<void> {
    for (const kind of ['email', 'sn'] as FilterKind[]) {
      const icon = this.locateFilterClearIcon(kind);
      if (await icon.isVisible()) await this.click(icon);
    }
    const ids = (await this.readRunRecords()).map((record) => record.id);
    await this.deleteConfigurations(ids);
    this.caseRecords.clear();
  }

  /**
   * Сценарий AA-901301-001: фильтр "Email", затем "Auto Agent SN", затем очистка.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 3.1.
   */
  static async checkEmailAndSnFilters({
    cloudPidsRestrictedFiltersPage: page,
    expectedResult,
  }: CloudPidsRestrictedFiltersFixtures): Promise<void> {
    // Шаг 1 (1.1): фильтр "Email".
    await page.checkFilterResult('email', data.filterEmail, 'email', data.expectedEmail);
    // Шаг 2 (2.1): очистка "Email" и фильтр "Auto Agent SN".
    await page.clearFilter('email');
    await page.checkFilterResult('sn', page.serialNumber, 'sn', data.expectedSn);
    // Шаг 3 (3.1): очистка "Auto Agent SN".
    await page.checkClearedFilters(expectedResult);
  }
}
