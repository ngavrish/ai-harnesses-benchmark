import { test, type Locator, type Page, type Request, type Response } from '@playwright/test';
import { z } from 'zod';
import {
  CLOUD_PIDS_RESTRICTED_FILTERS as data,
  type FilterCaseRole,
} from '../testdata/cloudPidsRestrictedFilters.w7.js';
import { readRunTag } from '../testdata/runData.w5.js';
import { expect } from '../ui/failureEvidence.js';
import { SignUpPage } from './SignUpPage.w7-1.js';
import { WebPageObject } from './WebPageObject.w7-1.js';

type CloudPidsRestrictedFiltersFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsRestrictedFiltersFixtures.w7.js').test>[2]
>[0];

/** Ответ списка restricted-конфигураций, который загружает приложение. */
const LIST_SCHEMA = z.object({
  countFiltered: z.number().int().nullable().optional(),
  records: z.array(
    z.object({
      id: z.number().int(),
      version: z.number().int(),
      name: z.string(),
    }),
  ),
});

/** Ответ проверки "AVAILABLE TO", которую приложение запускает кнопкой "Submit". */
const VALIDATE_SCHEMA = z.object({ invalidItems: z.array(z.string()) });

/** Порция списка прошивок вкладки "AUTO AGENT N". */
const FIRMWARE_SCHEMA = z.object({ records: z.array(z.object({ versionNumber: z.number() })) });

/** Фильтр вкладки: "Email" или "Auto Agent SN". */
type FilterKind = keyof typeof data.filters;

/** Исход отправки мастера: отклонённые значения "AVAILABLE TO" или ответ создания и списка. */
type SubmitOutcome = { invalid: string[]; created?: Response; listed?: Promise<Response> };

const ROW_SELECTOR = 'app-table-body-row';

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
 * Формирует ключ строки "версия|имя".
 * @param record Запись ответа списка.
 * @returns Ключ строки.
 */
function formatRowKey(record: { version: number | string; name: string }): string {
  return `${String(record.version).trim()}|${record.name.trim()}`;
}

/**
 * Извлекает имя конфигурации из ключа строки "версия|имя".
 * @param key Ключ строки.
 * @returns Имя конфигурации.
 */
function extractRowName(key: string): string {
  return key.slice(key.indexOf('|') + 1);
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

/**
 * Экранирует текст для регулярного выражения.
 * @param value Текст.
 * @returns Текст, безопасный внутри RegExp.
 */
function formatRegExpLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

/** Вкладка "RESTRICTED": фильтры "Email" и "Auto Agent SN". */
export class CloudPidsRestrictedFiltersPage extends WebPageObject {
  /** Идентификаторы конфигураций, созданных этим прогоном (только их удаляет Cleanup). */
  private createdIds = new Map<FilterCaseRole, number>();

  /** SN тестового устройства, который стенд принял в "AVAILABLE TO". */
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
   * Находит поле поиска над таблицей.
   * @returns Локатор поля ввода.
   */
  get searchInput(): Locator {
    return this.page.locator('app-table-filter-search input');
  }

  /**
   * Находит строки таблицы (конфигураций или прошивок).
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
   * Находит теги "AVAILABLE TO", которые стенд отклонил ("Invalid item").
   * @returns Локатор тегов.
   */
  get rejectedTags(): Locator {
    return this.detailsStep.locator('tag.tagify__tag.tagify--notAllowed');
  }

  /**
   * Находит кнопку "Submit" окна деталей.
   * @returns Локатор кнопки.
   */
  get submitButton(): Locator {
    return this.detailsStep.locator('app-button').filter({ hasText: /^\s*Submit\s*$/u });
  }

  /**
   * Находит боковую панель выбранной строки (хост панели нулевой высоты, поэтому ожидание
   * идёт по вложенным элементам).
   * @param title Заголовок панели: конфигурация или прошивка.
   * @returns Локатор панели.
   */
  locateSidePanel(title: RegExp): Locator {
    return this.page.locator('app-table-view-details').filter({ hasText: title });
  }

  /**
   * Находит значение "Version" боковой панели.
   * @param title Заголовок панели.
   * @returns Локатор значения.
   */
  locatePanelVersion(title: RegExp): Locator {
    return this.locateSidePanel(title)
      .locator('app-pair')
      .filter({ has: this.page.locator('app-pair-key').getByText('Version', { exact: true }) })
      .locator('app-pair-content');
  }

  /**
   * Находит строку конфигурации по точному имени.
   * @param name Имя конфигурации.
   * @returns Локатор строки.
   */
  locateRowByName(name: string): Locator {
    return this.configurationRows.filter({
      has: this.page.locator('.configuration-name', {
        hasText: new RegExp(`^\\s*${formatRegExpLiteral(name)}\\s*$`, 'u'),
      }),
    });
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
    return this.locateFilter(kind)
      .locator('app-dropdown-item')
      .filter({ hasText: new RegExp(`^\\s*${formatRegExpLiteral(value)}\\s*$`, 'iu') });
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
   * @param path Путь страницы.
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
   * Открывает вкладку "AUTO AGENT N" раздела прошивок и сортирует её по версии по возрастанию:
   * старые Restricted-прошивки с доступами устройств стоят в первой порции.
   * @param hardware Номер вкладки.
   */
  async openFirmwareTabAscending(hardware: number): Promise<void> {
    const route = data.routes.firmwareTab.replace(':hardware', String(hardware));
    const listPath = data.api.firmwareList.replace(':hardware', String(hardware));
    const timeout = data.pageTimeoutMs;
    const openedListResponse = this.page.waitForResponse(
      (response) => this.isRequest(response, listPath, 'GET'),
      { timeout },
    );
    openedListResponse.catch(() => undefined);
    await test.step(`Открыть вкладку прошивок [путь=${route}]`, async () => {
      await this.page.goto(this.buildUrl(route), { timeout });
    });
    let response = await test.step(`Дождаться списка прошивок [путь=${listPath}]`, async () => {
      return openedListResponse;
    });
    const header = this.page.locator('app-table-header-cell .cell-name');
    for (let attempt = 1; attempt <= 2; attempt++) {
      if (new URL(response.url()).searchParams.get('sortDir') === 'asc') break;
      const sortedListResponse = this.page.waitForResponse(
        (sortedResponse) => this.isRequest(sortedResponse, listPath, 'GET'),
        { timeout },
      );
      sortedListResponse.catch(() => undefined);
      await this.click(header.filter({ hasText: data.texts.version }));
      response = await test.step(`Дождаться сортировки [путь=${listPath}]`, async () => {
        return sortedListResponse;
      });
    }
    if (!response.ok()) throw new Error(`GET ${listPath}: статус ${response.status()}`);
    const { records } = FIRMWARE_SCHEMA.parse(await response.json());
    const versions = records.map((record) => String(record.versionNumber));
    const rows = this.configurationRows;
    await test.step(`Дождаться строк прошивок [вкладка=${hardware}]`, async () => {
      await expect(rows).toHaveCount(versions.length, { timeout });
      if (versions[0]) await expect(rows.first()).toContainText(versions[0], { timeout });
    });
  }

  /**
   * Читает значения тегов "AVAILABLE TO" боковой панели.
   * @param panel Боковая панель строки.
   * @returns Значения тегов.
   */
  async readPanelTags(panel: Locator): Promise<string[]> {
    const tags = panel.locator('tag.tagify__tag');
    return this.performAction(`Прочитать теги AVAILABLE TO [локатор=${tags}]`, () =>
      tags.evaluateAll((items) => items.map((item) => item.getAttribute('value') ?? '')),
    );
  }

  /**
   * Ждёт, пока значение "Version" боковой панели совпадёт с версией выбранной строки.
   * @param title Заголовок панели.
   * @param version Версия выбранной строки.
   */
  async waitForPanelVersion(title: RegExp, version: string): Promise<void> {
    const panelVersion = this.locatePanelVersion(title);
    const expected = new RegExp(`^\\s*${formatRegExpLiteral(version)}\\s*$`, 'u');
    const timeout = data.listTimeoutMs;
    await test.step(`Дождаться боковой панели строки [версия=${version}]`, async () => {
      await expect(panelVersion).toHaveText(expected, { timeout });
    });
  }

  /**
   * Выбирает строку прошивки и читает теги "AVAILABLE TO" её боковой панели.
   * @param row Строка прошивки.
   * @returns Значения тегов.
   */
  async readFirmwareAvailableTo(row: Locator): Promise<string[]> {
    const cells = row.locator('app-table-body-cell');
    const firstCell = await cells.first().innerText();
    const version = firstCell.trim().split(/\s+/u)[0] ?? '';
    await this.click(cells.nth(1));
    await this.waitForPanelVersion(data.texts.firmwarePanel, version);
    return this.readPanelTags(this.locateSidePanel(data.texts.firmwarePanel));
  }

  /**
   * Собирает SN устройств с экрана прошивок: теги без "@" в "AVAILABLE TO" Restricted-прошивок
   * первой порции каждой вкладки "AUTO AGENT N" (в .env SN нет).
   * @returns SN-кандидаты в алфавитном порядке.
   */
  async collectSerialNumberCandidates(): Promise<string[]> {
    const candidates = new Set<string>();
    for (const hardware of data.firmwareHardwareVersions) {
      await this.openFirmwareTabAscending(hardware);
      const rows = this.configurationRows.filter({ hasText: data.texts.restrictedFirmware });
      const count = await rows.count();
      for (let index = 0; index < count; index++)
        for (const item of await this.readFirmwareAvailableTo(rows.nth(index)))
          if (item && !item.includes('@')) candidates.add(item.trim().toUpperCase());
    }
    const sorted = [...candidates].sort();
    if (sorted.length === 0)
      throw new Error('Preconditions не выполнены: на экране прошивок нет SN устройства');
    return sorted;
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
    const count = await this.availableToTags.count();
    await this.click(this.availableToInput);
    await this.fill(this.availableToInput, value);
    await this.press(this.availableToInput, 'Enter');
    await this.waitFor(this.availableToTags.nth(count));
  }

  /**
   * Нажимает "Submit" окна деталей: приложение проверяет "AVAILABLE TO" и при успехе создаёт
   * конфигурацию. Отклонённые значения читаются с экрана (теги "Invalid item").
   * @param name Имя конфигурации: по нему приложение после создания показывает её в списке.
   * @returns Отклонённые значения или ответ создания и список, загруженный после него.
   */
  async submitDetailsStep(name: string): Promise<SubmitOutcome> {
    const timeout = data.pageTimeoutMs;
    const validated = this.page.waitForResponse(
      (response) => this.isRequest(response, data.api.availableToValidate, 'POST'),
      { timeout },
    );
    const created = this.page.waitForResponse(
      (response) => this.isRequest(response, data.api.restricted, 'POST'),
      { timeout },
    );
    const listedAfterCreate = this.page.waitForResponse(
      (response) => this.isListWithName(response, name),
      { timeout },
    );
    validated.catch(() => undefined);
    created.catch(() => undefined);
    listedAfterCreate.catch(() => undefined);
    await this.waitForButtonDelay();
    await this.click(this.submitButton);
    const validation = validated.then((response) => ({ response, isCreate: false }));
    const creation = created.then((response) => ({ response, isCreate: true }));
    const first = await test.step(`Дождаться ответа на Submit [имя=${name}]`, async () => {
      return Promise.race([validation, creation]);
    });
    if (!first.isCreate) {
      const { invalidItems } = VALIDATE_SCHEMA.parse(await first.response.json());
      if (invalidItems.length > 0) return { invalid: await this.readRejectedTags() };
    }
    const response = await test.step(`Дождаться создания [имя=${name}]`, async () => {
      return created;
    });
    return { invalid: [], created: response, listed: listedAfterCreate };
  }

  /**
   * Проверяет, что ответ — список конфигураций, в котором уже есть конфигурация с этим именем.
   * @param response Ответ браузера.
   * @param name Имя конфигурации.
   * @returns true для такого списка.
   */
  async isListWithName(response: Response, name: string): Promise<boolean> {
    if (!this.isRequest(response, data.api.restricted, 'GET') || !response.ok()) return false;
    const list = LIST_SCHEMA.safeParse(await response.json().catch(() => null));
    return list.data?.records.some((record) => record.name === name) === true;
  }

  /**
   * Читает с экрана значения тегов "AVAILABLE TO", которые стенд отклонил ("Invalid item").
   * @returns Отклонённые значения.
   */
  async readRejectedTags(): Promise<string[]> {
    await this.waitFor(this.rejectedTags.first());
    const tags = this.rejectedTags;
    return this.performAction(`Прочитать отклонённые теги [локатор=${tags}]`, () =>
      tags.evaluateAll((items) => items.map((item) => item.getAttribute('value') ?? '')),
    );
  }

  /**
   * Создаёт конфигурацию кейса мастером "Add configuration" (Preconditions) и запоминает её id
   * из списка, который приложение загружает после создания.
   * @param role Роль конфигурации.
   * @param availableTo Значение "AVAILABLE TO" (undefined — поле пустое).
   * @returns "created" — конфигурация создана; "invalid" — стенд отклонил значение.
   */
  async createConfiguration(
    role: FilterCaseRole,
    availableTo?: string,
  ): Promise<'created' | 'invalid'> {
    const name = data.formatConfigurationName(role);
    for (let attempt = 1; attempt <= data.createAttempts; attempt++) {
      await this.click(this.addConfigurationButton);
      await this.waitFor(this.wizardVersionInput);
      await this.attachArchive(name);
      await this.fill(this.wizardNameInput, name);
      await this.submitArchiveStep();
      if (availableTo) await this.addAvailableTo(availableTo);
      let outcome = await this.submitDetailsStep(name);
      if (outcome.invalid.length > 0 && role === 'email' && availableTo) {
        // Логин ещё не зарегистрирован: регистрация через "Create a login", затем повторный Submit.
        try {
          await this.registerRecipient(availableTo);
        } catch (error) {
          // Параллельный вариант мог зарегистрировать тот же адрес: решает повторная проверка.
          test.info().annotations.push({ type: 'prep-warning', description: String(error) });
        }
        outcome = await this.submitDetailsStep(name);
      }
      if (outcome.invalid.length > 0) {
        await this.openRestrictedRoute();
        return 'invalid';
      }
      const status = outcome.created?.status();
      const listed = outcome.listed;
      if (status === 200 && listed) {
        const list = await test.step(`Дождаться строки в списке [имя=${name}]`, async () => {
          return listed;
        });
        const { records } = LIST_SCHEMA.parse(await list.json());
        const record = records.find((item) => item.name === name);
        if (!record) throw new Error(`Нет конфигурации ${name} в списке после создания`);
        this.createdIds.set(role, record.id);
        await this.waitFor(this.wizardVersionInput, 'detached');
        return 'created';
      }
      // Например, 405 — обработку держит другой вариант; мастер закрывается переоткрытием вкладки.
      test.info().annotations.push({
        type: 'prep-warning',
        description: `POST ${data.api.restricted} (${name}): статус ${status}`,
      });
      await this.openRestrictedRoute();
    }
    throw new Error(`Конфигурация ${name} не создана за ${data.createAttempts} попыток`);
  }

  /**
   * Создаёт конфигурацию "sn" с первым SN-кандидатом, который стенд принял в "AVAILABLE TO".
   * @param candidates SN-кандидаты с экрана прошивок.
   */
  async createSerialNumberConfiguration(candidates: string[]): Promise<void> {
    for (const candidate of candidates) {
      if ((await this.createConfiguration('sn', candidate)) === 'created') {
        this.serialNumber = candidate;
        return;
      }
    }
    throw new Error('Preconditions не выполнены: стенд не принимает ни одного SN устройства');
  }

  /**
   * Вводит текст в поиск вкладки и ждёт GET списка, отправленного приложением, и перерисовки
   * таблицы по его первой порции.
   * @param value Значение поиска.
   */
  async applySearch(value: string): Promise<void> {
    const listRequest = this.page.waitForRequest(
      (request) => {
        const url = new URL(request.url());
        return (
          request.method() === 'GET' &&
          isApiPath(request.url(), data.api.restricted) &&
          url.searchParams.get('search') === value &&
          url.searchParams.get('skip') === '0'
        );
      },
      { timeout: data.listTimeoutMs },
    );
    listRequest.catch(() => undefined);
    await this.fill(this.searchInput, value);
    await test.step(`Дождаться списка конфигураций [поиск=${value}]`, async () => {
      const response = await (await listRequest).response();
      if (!response?.ok()) throw new Error(`Список не загрузился: ${response?.status()}`);
      const keys = LIST_SCHEMA.parse(await response.json()).records.map(formatRowKey);
      await expect
        .poll(() => this.page.evaluate(readRowKeysInBrowser, ROW_SELECTOR), {
          message: `Таблица показывает первую порцию ответа на поиск "${value}"`,
          timeout: data.listTimeoutMs,
        })
        .toEqual(keys);
    });
  }

  /**
   * Ждёт, пока все три конфигурации прогона появятся в списке и пропадёт подпись обработки:
   * вкладка открывается заново, конфигурации прогона ищутся по метке прогона.
   */
  async waitForCaseProcessing(): Promise<void> {
    const names = data.roles.map((role) => data.formatConfigurationName(role));
    await test.step(`Дождаться обработки конфигураций [имена=${names.join(', ')}]`, async () => {
      await expect
        .poll(() => this.readProcessedCaseNames(names), {
          message: 'Конфигурации кейса созданы и обработаны',
          timeout: data.processingWaitMs,
          intervals: [data.processingPollMs],
        })
        .toEqual(names);
    });
  }

  /**
   * Открывает вкладку заново, ищет конфигурации прогона по метке прогона и читает с экрана,
   * какие из них показаны без подписи обработки.
   * @param names Имена конфигураций прогона.
   * @returns Имена показанных и обработанных конфигураций.
   */
  async readProcessedCaseNames(names: string[]): Promise<string[]> {
    await this.openRestrictedRoute();
    await this.applySearch(readRunTag());
    const ready: string[] = [];
    for (const name of names) {
      const row = this.locateRowByName(name);
      if ((await row.count()) === 0) continue;
      const text = await row.first().innerText();
      if (!data.texts.processing.test(text)) ready.push(name);
    }
    return ready;
  }

  /**
   * Выполняет Preconditions: вход администратором, Test Data (SN устройства с экрана прошивок,
   * три конфигурации прогона, созданные мастером) и стартовая страница — вкладка "RESTRICTED".
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    const candidates = await this.collectSerialNumberCandidates();
    await this.openRestrictedRoute();
    if ((await this.createConfiguration('email', data.filterEmail)) !== 'created')
      throw new Error('Preconditions не выполнены: стенд не принял email кейса в "AVAILABLE TO"');
    await this.createSerialNumberConfiguration(candidates);
    await this.createConfiguration('other');
    await this.waitForCaseProcessing();
    await this.openRestrictedRoute();
  }

  /**
   * Ждёт GET списка, отправленный после изменения фильтров, и перерисовки таблицы по нему.
   * @param isExpected Условие на запрос списка (параметры фильтров).
   * @param action Действие, меняющее фильтр.
   * @param title Описание ожидания для отчёта.
   * @returns Число отфильтрованных записей.
   */
  async applyFilterChange(
    isExpected: (url: URL) => boolean,
    action: () => Promise<void>,
    title: string,
  ): Promise<number> {
    const listRequest = this.page.waitForRequest(
      (request: Request) => {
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
      return list.countFiltered ?? list.records.length;
    });
  }

  /**
   * Вводит значение в фильтр, выбирает подсказку и ждёт отфильтрованного списка.
   * @param kind Фильтр: email или sn.
   * @param value Значение фильтра.
   * @returns Число отфильтрованных записей.
   */
  async applyFilter(kind: FilterKind, value: string): Promise<number> {
    const { listParam } = data.filters[kind];
    await this.click(this.locateFilterHeader(kind));
    await this.fill(this.locateFilterInput(kind), value);
    const suggestion = this.locateFilterSuggestion(kind, value);
    await this.waitFor(suggestion);
    const total = await this.applyFilterChange(
      (url) => url.searchParams.has(listParam),
      () => this.click(suggestion),
      `${data.filters[kind].label}=${value}`,
    );
    await this.closeFilterDropdown(kind);
    return total;
  }

  /**
   * Закрывает раскрытый список фильтра нажатием на свободную полосу над разделом (Escape список
   * не закрывает): список перекрывает ячейки версий в первых строках таблицы.
   * @param kind Фильтр: email или sn.
   */
  async closeFilterDropdown(kind: FilterKind): Promise<void> {
    const items = this.locateFilter(kind).locator('app-dropdown-item').first();
    await this.click(this.page.locator('div.additional-navbar'));
    await this.waitFor(items, 'hidden');
  }

  /**
   * Очищает фильтр крестиком и ждёт полного списка.
   * @param kind Фильтр: email или sn.
   * @returns Число записей списка.
   */
  async clearFilter(kind: FilterKind): Promise<number> {
    return this.applyFilterChange(
      (url) =>
        !url.searchParams.has(data.filters.email.listParam) &&
        !url.searchParams.has(data.filters.sn.listParam),
      () => this.click(this.locateFilterClearIcon(kind)),
      `очистка ${data.filters[kind].label}`,
    );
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
   * Выбирает строку конфигурации (нажатием версии: нажатие имени скачивает архив) и ждёт
   * карточку, которую загружает приложение, и её боковую панель.
   * @param row Строка конфигурации.
   * @returns Идентификатор конфигурации из запроса карточки.
   */
  async selectConfigurationRow(row: Locator): Promise<number> {
    const versionCell = row.locator('.configuration-version');
    const version = (await versionCell.innerText()).trim();
    const detailsResponse = this.page.waitForResponse(
      (response) => this.isDetailsResponse(response),
      { timeout: data.listTimeoutMs },
    );
    detailsResponse.catch(() => undefined);
    await this.click(versionCell);
    const response = await test.step(`Дождаться карточки [версия=${version}]`, async () => {
      return detailsResponse;
    });
    if (!response.ok()) throw new Error(`Карточка ${version}: HTTP ${response.status()}`);
    await this.waitForPanelVersion(data.texts.configurationPanel, version);
    const match = data.api.detailsPattern.exec(new URL(response.url()).pathname);
    return Number(match?.[1]);
  }

  /**
   * Проверяет, что ответ — карточка конфигурации, которую приложение загружает при выборе строки.
   * @param response Ответ браузера.
   * @returns true для карточки.
   */
  isDetailsResponse(response: Response): boolean {
    const { pathname } = new URL(response.url());
    return response.request().method() === 'GET' && data.api.detailsPattern.test(pathname);
  }

  /**
   * Выбирает строку конфигурации и читает теги "AVAILABLE TO" её боковой панели.
   * @param row Строка конфигурации.
   * @returns Значения тегов.
   */
  async readRowAvailableTo(row: Locator): Promise<string[]> {
    await this.selectConfigurationRow(row);
    return this.readPanelTags(this.locateSidePanel(data.texts.configurationPanel));
  }

  /**
   * Шаги 1–2: применяет фильтр, подгружает все отфильтрованные строки и одной проверкой
   * сверяет: у каждой строки значение есть в "AVAILABLE TO" её боковой панели, своя
   * конфигурация показана, две другие — нет.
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
    const total = await this.applyFilter(kind, value);
    const keys = await this.loadRows(total, () => false);
    const rowsWithoutValue: string[] = [];
    for (const [index, key] of keys.entries()) {
      const items = await this.readRowAvailableTo(this.configurationRows.nth(index));
      if (!items.some((item) => item.toLowerCase() === value.toLowerCase()))
        rowsWithoutValue.push(key);
    }
    const names = keys.map(extractRowName);
    const others = data.roles.filter((role) => role !== own);
    await this.checkDeepEqual(
      {
        allFilteredRowsShown: keys.length >= total,
        rowsWithoutValue,
        ownShown: names.includes(data.formatConfigurationName(own)),
        othersShown: others.filter((role) => names.includes(data.formatConfigurationName(role))),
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
    const own = data.roles.map((role) => data.formatConfigurationName(role));
    const keys = await this.loadRows(total, (rows) =>
      own.every((name) => rows.map(extractRowName).includes(name)),
    );
    const names = keys.map(extractRowName);
    await this.checkDeepEqual(
      data.roles.filter((role) => names.includes(data.formatConfigurationName(role))),
      data.roles,
      'Конфигурации кейса в списке RESTRICTED после очистки фильтров',
      expectedResult,
    );
  }

  /**
   * Одна попытка удалить свою конфигурацию через UI: поиск по имени, выбор строки с этим id,
   * 3dot → "Delete" → "Delete". Пока стенд обрабатывает чью-то конфигурацию, DELETE отвечает 405.
   * @param id Идентификатор конфигурации, созданной прогоном.
   * @param name Имя конфигурации.
   * @returns true, если конфигурация удалена или её уже нет.
   */
  async deleteOwnConfigurationOnce(id: number, name: string): Promise<boolean> {
    await this.openRestrictedRoute();
    await this.applySearch(name);
    const rows = this.locateRowByName(name);
    const count = await rows.count();
    for (let index = 0; index < count; index++) {
      const row = rows.nth(index);
      if ((await this.selectConfigurationRow(row)) !== id) continue;
      await this.click(row.locator('app-context-menu .dropdown-icon'));
      const menuItems = this.page.locator('app-context-menu.open app-context-menu-item');
      await this.click(menuItems.filter({ hasText: data.texts.delete }));
      const removedResponse = this.page.waitForResponse(
        (response) => this.isRequest(response, data.api.restricted, 'DELETE'),
        { timeout: data.pageTimeoutMs },
      );
      removedResponse.catch(() => undefined);
      const confirmButtons = this.page.locator('app-confirm-modal app-button');
      await this.click(confirmButtons.filter({ hasText: data.texts.delete }));
      const response = await test.step(`Дождаться удаления [id=${id}]`, async () => {
        return removedResponse;
      });
      return response.ok();
    }
    return true;
  }

  /**
   * Удаляет свою конфигурацию по id через UI, повторяя попытку, пока стенд занят обработкой.
   * @param id Идентификатор конфигурации, созданной прогоном.
   * @param name Имя конфигурации.
   */
  async deleteOwnConfigurationById(id: number, name: string): Promise<void> {
    await test.step(`Выполнить удаление своей конфигурации [id=${id}, имя=${name}]`, async () => {
      await expect
        .poll(() => this.deleteOwnConfigurationOnce(id, name), {
          message: `Конфигурация ${name} (${id}) удалена`,
          timeout: data.processingWaitMs,
          intervals: [data.processingPollMs],
        })
        .toBe(true);
    });
  }

  /**
   * Cleanup: очищает фильтры "Email" и "Auto Agent SN", если они заданы, и удаляет по id только
   * конфигурации, созданные этим прогоном.
   */
  async cleanCase(): Promise<void> {
    for (const kind of ['email', 'sn'] as FilterKind[]) {
      const icon = this.locateFilterClearIcon(kind);
      if (await icon.isVisible()) await this.click(icon);
    }
    for (const [role, id] of this.createdIds) {
      await this.deleteOwnConfigurationById(id, data.formatConfigurationName(role));
      this.createdIds.delete(role);
    }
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
