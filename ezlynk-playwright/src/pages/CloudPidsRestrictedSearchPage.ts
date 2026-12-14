import { test, type Locator, type Page, type Response } from '@playwright/test';
import { z } from 'zod';
import { CLOUD_PIDS_RESTRICTED_SEARCH as data } from '../testdata/cloudPidsRestrictedSearch.js';
import { expect } from '../ui/failureEvidence.js';
import { CloudPidsRestrictedSortPage } from './CloudPidsRestrictedSortPage.js';
import { WebPageObject } from './WebPageObject.js';

type CloudPidsRestrictedSearchFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsRestrictedSearchFixtures.js').test>[2]
>[0];

/** Ответ списка restricted-конфигураций. */
const LIST_SCHEMA = z.object({
  countTotal: z.number().int().optional(),
  records: z.array(
    z.object({
      id: z.number().int(),
      version: z.number().int(),
      name: z.string(),
      inProcessing: z.boolean().nullable().optional(),
    }),
  ),
});

/** Restricted-конфигурация из API. */
type RestrictedRecord = z.infer<typeof LIST_SCHEMA>['records'][number];

/** Строка таблицы или запись: версия и имя. */
type RowData = { version: number | string; name: string };

const ROW_SELECTOR = 'app-table-body-row';

/**
 * Формирует ключ строки "версия|имя".
 * @param row Строка таблицы или запись ответа.
 * @returns Ключ строки.
 */
function formatRowKey(row: RowData): string {
  return `${String(row.version).trim()}|${row.name.trim()}`;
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
 * Разбирает ключ строки "версия|имя".
 * @param key Ключ строки.
 * @returns Версия и имя.
 */
function parseRowKey(key: string): { version: string; name: string } {
  const separator = key.indexOf('|');
  return { version: key.slice(0, separator), name: key.slice(separator + 1) };
}

/**
 * Проверяет без учёта регистра, что значение входит в "Name" или "Version" строки.
 * @param row Строка таблицы или запись.
 * @param value Искомое значение.
 * @returns true, если значение содержится в имени или версии.
 */
function isContainingValue(row: RowData, value: string): boolean {
  const needle = value.toLowerCase();
  return (
    row.name.toLowerCase().includes(needle) || String(row.version).toLowerCase().includes(needle)
  );
}

/** Вкладка "RESTRICTED" раздела "Cloud-Based Data For Mobile Apps": поиск по "Name"/"Version". */
export class CloudPidsRestrictedSearchPage extends WebPageObject {
  /** Первая конфигурация кейса (значения для поиска). */
  private firstRecord: RestrictedRecord = { id: 0, version: -1, name: '' };

  /** Вторая конфигурация кейса. */
  private secondRecord: RestrictedRecord = { id: 0, version: -1, name: '' };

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
    return this.page.locator(ROW_SELECTOR);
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
   * Читает restricted-конфигурации через API (при search — найденные).
   * @param search Значение поиска (undefined — весь список).
   * @returns Записи списка.
   */
  async readRecords(search?: string): Promise<RestrictedRecord[]> {
    const params = new URLSearchParams({ skip: '0', take: String(data.apiTake) });
    if (search !== undefined) params.set('search', search);
    const path = `${data.api.restricted}?${params.toString()}`;
    return this.performAction(`Прочитать ответ API [путь=${path}]`, async () => {
      const response = await this.page.request.get(this.buildUrl(path));
      if (!response.ok()) throw new Error(`GET ${path}: статус ${response.status()}`);
      return LIST_SCHEMA.parse(await response.json()).records;
    });
  }

  /**
   * Находит конфигурации кейса по точным именам с меткой варианта.
   * @returns Первая и вторая конфигурации (undefined — нет на стенде).
   */
  async readCaseRecords(): Promise<{ first?: RestrictedRecord; second?: RestrictedRecord }> {
    const records = await this.readRecords();
    return {
      first: records.find((record) => record.name === data.formatConfigurationName(1)),
      second: records.find((record) => record.name === data.formatConfigurationName(2)),
    };
  }

  /** Ждёт, пока у конфигураций кейса не закончится обработка. */
  async waitForCaseProcessing(): Promise<void> {
    const names = [data.formatConfigurationName(1), data.formatConfigurationName(2)];
    await test.step(`Дождаться завершения обработки [конфигурации=${names.join(', ')}]`, async () => {
      await expect
        .poll(
          async () =>
            (await this.readRecords())
              .filter((record) => names.includes(record.name) && record.inProcessing === true)
              .map((record) => record.name),
          {
            message: 'Конфигурации кейса в обработке',
            timeout: data.processingWaitMs,
            intervals: [data.processingPollMs],
          },
        )
        .toEqual([]);
    });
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

  /**
   * Удаляет restricted-конфигурацию через UI (Preconditions: пересоздание первой).
   * @param id Идентификатор конфигурации.
   */
  async deleteConfiguration(id: number): Promise<void> {
    await new CloudPidsRestrictedSortPage(this.page).deleteConfigurations([id]);
  }

  /**
   * Готовит Test Data: две конфигурации кейса (недостающие создаются, готовые переиспользуются),
   * "Name" и "Version" первой не встречаются у второй.
   */
  async ensureCaseData(): Promise<void> {
    for (let attempt = 1; attempt <= data.prepareAttempts; attempt++) {
      const existing = await this.readCaseRecords();
      if (!existing.first) await this.createConfiguration(data.formatConfigurationName(1));
      if (!existing.second) await this.createConfiguration(data.formatConfigurationName(2));
      await this.waitForCaseProcessing();
      const { first, second } = await this.readCaseRecords();
      if (!first || !second) continue;
      const overlaps = [first.name, String(first.version)].filter((value) =>
        isContainingValue(second, value),
      );
      if (overlaps.length === 0) {
        this.firstRecord = first;
        this.secondRecord = second;
        return;
      }
      // Версия первой встречается у второй: первая пересоздаётся и получает большую версию.
      await this.deleteConfiguration(first.id);
      await this.openRestrictedRoute();
    }
    throw new Error('Preconditions не выполнены: нет двух подходящих конфигураций кейса');
  }

  /**
   * Выполняет Preconditions: вход администратором, Test Data кейса и стартовая страница —
   * вкладка "RESTRICTED" раздела "Cloud-Based Data For Mobile Apps".
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openRestrictedRoute();
    await this.ensureCaseData();
    await this.openRestrictedRoute();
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
   * Вводит значение в поле поиска (пустое — очистка) и ждёт ответа списка с этим search
   * и перерисовки таблицы по первой порции ответа.
   * @param value Значение поиска.
   */
  async applySearch(value: string): Promise<void> {
    const listRequest = this.page.waitForRequest(
      (request) => {
        const url = new URL(request.url());
        return (
          request.method() === 'GET' &&
          url.pathname.toLowerCase() === data.api.restricted.toLowerCase() &&
          url.searchParams.has('search') &&
          (url.searchParams.get('search') ?? '') === value &&
          url.searchParams.get('skip') === '0'
        );
      },
      { timeout: data.listTimeoutMs },
    );
    listRequest.catch(() => undefined);
    await this.fill(this.searchInput, value);
    await test.step(`Дождаться списка конфигураций [search=${value}]`, async () => {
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
   * Подгружает строки прокруткой, пока не выполнится условие или не загрузится весь список.
   * @param total Сколько строк в списке по API.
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
   * Шаги 1–2: вводит значение первой конфигурации, подгружает все найденные строки и одной
   * проверкой сверяет: все строки содержат значение в "Name" или "Version", первая показана,
   * вторая — нет.
   * @param value Значение "Name" или "Version" первой конфигурации.
   * @param expectedResult Пункт ожидаемого результата 1.1 или 2.1.
   */
  async checkSearchResult(value: string, expectedResult: string): Promise<void> {
    await this.applySearch(value);
    const total = (await this.readRecords(value)).length;
    const keys = await this.loadRows(total, () => false);
    await this.checkDeepEqual(
      {
        fieldValue: await this.getInputValue(this.searchInput),
        allFoundRowsShown: keys.length >= total,
        rowsWithoutValue: keys.filter((key) => !isContainingValue(parseRowKey(key), value)),
        firstShown: keys.includes(formatRowKey(this.firstRecord)),
        secondShown: keys.includes(formatRowKey(this.secondRecord)),
      },
      {
        fieldValue: value,
        allFoundRowsShown: true,
        rowsWithoutValue: [],
        firstShown: true,
        secondShown: false,
      },
      `Список RESTRICTED после поиска "${value}"`,
      expectedResult,
    );
  }

  /**
   * Шаг 3: очищает поле поиска, подгружает строки до обеих конфигураций кейса и проверяет,
   * что обе снова показаны.
   * @param expectedResult Пункт ожидаемого результата 3.1.
   */
  async checkClearedSearch(expectedResult: string): Promise<void> {
    await this.applySearch('');
    const first = formatRowKey(this.firstRecord);
    const second = formatRowKey(this.secondRecord);
    const total = (await this.readRecords()).length;
    const keys = await this.loadRows(
      total,
      (rows) => rows.includes(first) && rows.includes(second),
    );
    await this.checkDeepEqual(
      {
        fieldValue: await this.getInputValue(this.searchInput),
        firstShown: keys.includes(first),
        secondShown: keys.includes(second),
      },
      { fieldValue: '', firstShown: true, secondShown: true },
      'Список RESTRICTED после очистки поиска',
      expectedResult,
    );
  }

  /**
   * Cleanup: кейс данные не изменяет; конфигурации кейса — Test Data, они остаются
   * и переиспользуются. Сбрасывается только состояние объекта страницы.
   */
  async cleanCase(): Promise<void> {
    await test.step(`Очистить состояние страницы [конфигурации=${data.formatConfigurationName(1)}]`, () => {
      this.firstRecord = { id: 0, version: -1, name: '' };
      this.secondRecord = { id: 0, version: -1, name: '' };
    });
  }

  /**
   * Сценарий AA-901302-001: поиск по "Name" и "Version" первой конфигурации и очистка поиска.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 3.1.
   */
  static async checkSearchByNameOrVersion({
    cloudPidsRestrictedSearchPage: page,
    expectedResult,
  }: CloudPidsRestrictedSearchFixtures): Promise<void> {
    // Шаг 1 (1.1): "Name" первой конфигурации.
    await page.checkSearchResult(page.firstRecord.name, data.expectedName);
    // Шаг 2 (2.1): очистка поля и "Version" первой конфигурации.
    await page.applySearch('');
    await page.checkSearchResult(String(page.firstRecord.version), data.expectedVersion);
    // Шаг 3 (3.1): очистка поля.
    await page.checkClearedSearch(expectedResult);
  }
}
