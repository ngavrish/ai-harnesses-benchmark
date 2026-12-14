import { test, type Locator, type Response } from '@playwright/test';
import { z } from 'zod';
import { CLOUD_PIDS_RESTRICTED_SEARCH as data } from '../testdata/cloudPidsRestrictedSearch.w2.js';
import { expect } from '../ui/failureEvidence.js';
import { CloudPidsRestrictedTabPage } from './CloudPidsRestrictedTabPage.js';

type CloudPidsRestrictedSearchFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsRestrictedSearchFixtures.w2.js').test>[2]
>[0];

/** Ответ списка restricted-конфигураций, который получает приложение. */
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

/** Restricted-конфигурация из ответа списка, который получило приложение. */
type RestrictedRecord = z.infer<typeof LIST_SCHEMA>['records'][number];

/** Строка таблицы или запись: версия и имя. */
type RowData = { version: number | string; name: string };

/** Ответ поиска, который получило приложение: первая порция и счётчик (если есть). */
type SearchResult = { records: RestrictedRecord[]; total: number | undefined };

/** Строки, подгруженные прокруткой, и признак конца списка. */
type LoadedRows = { keys: string[]; complete: boolean };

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

/**
 * Вкладка "RESTRICTED" раздела "Cloud-Based Data For Mobile Apps": поиск по "Name"/"Version".
 * Работает только через UI: данные — строки таблицы и ответы, которые получило приложение.
 */
export class CloudPidsRestrictedSearchPage extends CloudPidsRestrictedTabPage {
  /** Метка прогона для имён создаваемых конфигураций. */
  private readonly runTag = Date.now().toString(36);

  /** Имена конфигураций, которые этот прогон отправил на создание (для Cleanup). */
  private readonly ownNames: string[] = [];

  /** Первая конфигурация кейса (значения для поиска). */
  private firstRecord: RestrictedRecord = { id: 0, version: -1, name: '' };

  /** Вторая конфигурация кейса. */
  private secondRecord: RestrictedRecord = { id: 0, version: -1, name: '' };

  /**
   * Находит строку таблицы по точному имени конфигурации.
   * @param name Имя конфигурации.
   * @returns Локатор строки.
   */
  findRow(name: string): Locator {
    return this.configurationRows.filter({
      has: this.page.locator('.configuration-name').getByText(name, { exact: true }),
    });
  }

  /**
   * Находит пункт открытого контекстного меню строки.
   * @param name Текст пункта.
   * @returns Локатор пункта.
   */
  findMenuItem(name: RegExp): Locator {
    return this.page
      .locator('app-context-menu.open app-context-menu-item')
      .filter({ hasText: name });
  }

  /**
   * Находит кнопку "Delete" окна подтверждения удаления.
   * @returns Локатор кнопки.
   */
  get confirmDeleteButton(): Locator {
    return this.page.locator('app-confirm-modal app-button').filter({ hasText: data.texts.delete });
  }

  /**
   * Проверяет, что ответ — список restricted-конфигураций с заданным search, который запросило
   * приложение.
   * @param response Ответ браузера.
   * @param value Значение search.
   * @returns true, если ответ подходит.
   */
  isSearchResponse(response: Response, value: string): boolean {
    if (!this.isRequest(response, data.api.restricted, 'GET')) return false;
    const params = new URL(response.url()).searchParams;
    return params.has('search') && (params.get('search') ?? '') === value;
  }

  /**
   * Вводит значение в поле поиска (пустое — очистка), ждёт ответа списка, который запросило
   * приложение, и перерисовки таблицы по первой порции ответа.
   * @param value Значение поиска.
   * @returns Первая порция найденного и счётчик из ответов приложения.
   */
  async applySearch(value: string): Promise<SearchResult> {
    let records: RestrictedRecord[] = [];
    let total: number | undefined;
    const listed = this.page.waitForResponse(
      async (response) => {
        if (!this.isSearchResponse(response, value)) return false;
        const params = new URL(response.url()).searchParams;
        if (params.get('take') === '0' || (params.get('skip') ?? '0') !== '0') return false;
        const parsed = LIST_SCHEMA.safeParse(await response.json().catch(() => null));
        if (!parsed.success) return false;
        records = parsed.data.records;
        if (parsed.data.countTotal !== undefined) total = parsed.data.countTotal;
        return true;
      },
      { timeout: data.listTimeoutMs },
    );
    listed.catch(() => undefined);
    await this.fill(this.searchInput, value);
    await test.step(`Дождаться списка конфигураций [search=${value}]`, async () => {
      const response = await listed;
      if (!response.ok()) throw new Error(`Список не загрузился: ${response.status()}`);
      const keys = records.map(formatRowKey);
      await expect
        .poll(() => this.page.evaluate(readRowKeysInBrowser, ROW_SELECTOR), {
          message: `Таблица показывает первую порцию ответа на поиск "${value}"`,
          timeout: data.listTimeoutMs,
        })
        .toEqual(keys);
    });
    return { records, total };
  }

  /**
   * Открывает вкладку "RESTRICTED" заново и ищет конфигурации этого прогона по метке прогона.
   * @returns Найденные конфигурации этого прогона из ответа, который получило приложение.
   */
  async findOwnRecords(): Promise<RestrictedRecord[]> {
    await this.openRestrictedRoute();
    const prefix = data.formatRunPrefix(this.runTag);
    const { records } = await this.applySearch(prefix);
    return records.filter((record) => this.ownNames.includes(record.name));
  }

  /**
   * Создаёт конфигурацию мастером "Add configuration". Пока на стенде идёт чужая обработка,
   * стенд отклоняет создание — тогда вкладка открывается заново и создание повторяется.
   * @param name Имя архива и конфигурации.
   */
  async createOwnConfiguration(name: string): Promise<void> {
    this.ownNames.push(name);
    await test.step(`Выполнить создание конфигурации мастером с повтором [имя=${name}]`, () =>
      expect(async () => {
        const existing = await this.findOwnRecords();
        if (existing.some((record) => record.name === name)) return;
        const created = await this.createConfiguration(name);
        if (!created) throw new Error(`Стенд не создал конфигурацию ${name}`);
      }).toPass({ timeout: data.processingWaitMs, intervals: [data.processingPollMs] }));
  }

  /**
   * Ждёт, пока конфигурации этого прогона не появятся в списке и не закончат обработку.
   * @returns Конфигурации этого прогона из ответа поиска, который получило приложение.
   */
  async waitForOwnProcessing(): Promise<RestrictedRecord[]> {
    let idle: RestrictedRecord[] = [];
    const names = this.ownNames.join(', ');
    await test.step(`Дождаться завершения обработки [конфигурации=${names}]`, () =>
      expect
        .poll(
          async () => {
            const own = await this.findOwnRecords();
            idle = own.filter((record) => record.inProcessing !== true);
            return this.ownNames.filter((name) => !idle.some((record) => record.name === name));
          },
          {
            message: 'Конфигурации этого прогона ещё в обработке или не показаны',
            timeout: data.processingWaitMs,
            intervals: [data.processingPollMs],
          },
        )
        .toEqual([]));
    return idle;
  }

  /**
   * Готовит Test Data: две конфигурации этого прогона, "Name" и "Version" первой не встречаются
   * у второй. Вторая создаётся раньше, поэтому версия первой больше; если цифры версии первой
   * всё же встречаются в имени второй, создаётся новая первая конфигурация.
   */
  async ensureCaseData(): Promise<void> {
    const secondName = data.formatConfigurationName(this.runTag, 'b');
    await this.createOwnConfiguration(secondName);
    for (let attempt = 1; attempt <= data.prepareAttempts; attempt++) {
      const firstName = data.formatConfigurationName(this.runTag, `a${attempt}`);
      await this.createOwnConfiguration(firstName);
      const own = await this.waitForOwnProcessing();
      const first = own.find((record) => record.name === firstName);
      const second = own.find((record) => record.name === secondName);
      if (!first || !second) continue;
      const overlaps = [first.name, String(first.version)].filter((value) =>
        isContainingValue(second, value),
      );
      if (overlaps.length === 0) {
        this.firstRecord = first;
        this.secondRecord = second;
        return;
      }
    }
    throw new Error('Preconditions не выполнены: нет двух подходящих конфигураций кейса');
  }

  /**
   * Выполняет Preconditions: вход администратором, Test Data кейса и стартовая страница —
   * вкладка "RESTRICTED" раздела "Cloud-Based Data For Mobile Apps".
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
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
   * Подгружает строки прокруткой, пока не выполнится условие, не будут показаны все записи
   * по счётчику или новые строки перестанут догружаться (конец списка).
   * @param total Счётчик записей из ответа приложения (undefined — неизвестен).
   * @param isDone Условие остановки по текущим ключам строк.
   * @returns Ключи строк и признак, что список показан до конца.
   */
  async loadRows(
    total: number | undefined,
    isDone: (keys: string[]) => boolean,
  ): Promise<LoadedRows> {
    for (let scroll = 1; scroll <= data.maxScrolls; scroll++) {
      const keys = await this.readRowKeys();
      if (total !== undefined && keys.length >= total) return { keys, complete: true };
      if (isDone(keys)) return { keys, complete: false };
      const loaded =
        await test.step(`Прокрутить список конфигураций [строк=${keys.length}]`, async () => {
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
      if (!loaded) return { keys: await this.readRowKeys(), complete: true };
    }
    return { keys: await this.readRowKeys(), complete: false };
  }

  /**
   * Шаги 1–2: вводит значение первой конфигурации, подгружает все найденные строки и одной
   * проверкой сверяет: все строки содержат значение в "Name" или "Version", первая показана,
   * вторая — нет.
   * @param value Значение "Name" или "Version" первой конфигурации.
   * @param expectedResult Пункт ожидаемого результата 1.1 или 2.1.
   */
  async checkSearchResult(value: string, expectedResult: string): Promise<void> {
    const { total } = await this.applySearch(value);
    const { keys, complete } = await this.loadRows(total, () => false);
    await this.checkDeepEqual(
      {
        fieldValue: await this.getInputValue(this.searchInput),
        allFoundRowsShown: complete,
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
    const { total } = await this.applySearch('');
    const first = formatRowKey(this.firstRecord);
    const second = formatRowKey(this.secondRecord);
    const { keys } = await this.loadRows(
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
   * Удаляет конфигурацию этого прогона через UI: поиск по имени → 3dot → "Delete" → "Delete".
   * Пока на стенде идёт обработка, стенд отклоняет удаление — тогда попытка повторяется.
   * @param name Имя своей конфигурации.
   */
  async deleteOwnConfiguration(name: string): Promise<void> {
    await test.step(`Выполнить удаление своей конфигурации через меню строки [имя=${name}]`, () =>
      expect(async () => {
        await this.openRestrictedRoute();
        const { records } = await this.applySearch(name);
        if (!records.some((record) => record.name === name)) return;
        const row = this.findRow(name);
        await this.waitFor(row);
        await this.click(row.locator('app-context-menu'));
        await this.click(this.findMenuItem(data.texts.delete));
        const removal = this.page.waitForResponse(
          (response) => this.isRequest(response, data.api.restricted, 'DELETE'),
          { timeout: data.listTimeoutMs },
        );
        removal.catch(() => undefined);
        await this.click(this.confirmDeleteButton);
        const response = await test.step(`Дождаться удаления [путь=${data.api.restricted}]`, () =>
          removal);
        if (!response.ok()) throw new Error(`DELETE ${name}: статус ${response.status()}`);
        await this.waitFor(row, 'detached');
      }).toPass({ timeout: data.processingWaitMs, intervals: [data.processingPollMs] }));
  }

  /**
   * Cleanup: удаляет через UI только конфигурации, которые создал этот прогон. Чужие данные
   * и остатки других прогонов не трогаются.
   */
  async cleanCase(): Promise<void> {
    const names = this.ownNames.splice(0);
    const errors: unknown[] = [];
    for (const name of names) {
      await this.deleteOwnConfiguration(name).catch((error: unknown) => errors.push(error));
    }
    this.firstRecord = { id: 0, version: -1, name: '' };
    this.secondRecord = { id: 0, version: -1, name: '' };
    if (errors.length > 0) throw errors[0];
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
