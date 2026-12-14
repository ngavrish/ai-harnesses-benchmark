import { test, type Locator, type Page, type Request } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import {
  SHARED_WITH_ME_SORT as data,
  type CalibrationSource,
  type WithMeSortColumn,
  type WithMeSortDirection,
} from '../testdata/sharedWithMeSort.js';
import { EcuProfileCreationPage } from './EcuProfileCreationPage.js';
import { SharingToTechsPage } from './SharingToTechsPage.js';

type SharedWithMeSortFixtures = Parameters<
  Parameters<typeof import('../testdata/sharedWithMeSortFixtures.js').test>[2]
>[0];

/** Сортировка списка: ключ столбца и направление. */
type SortState = { sortBy: string; sortDir: string };

/** Запись техника в ответе списка "SHARED WITH ME". */
type WithMeRecord = { companyName: string; companyEmail: string; calIdsCount: number };

/** Ответ списка "SHARED WITH ME". */
type WithMeListBody = { countTotal: number; records?: WithMeRecord[] };

/** Строка списка в порядке отрисовки: имя техника, Email и число Cal ID. */
type WithMeRow = { technician: string; email: string; calIds: number };

/** Профиль из списка корневой папки Cal ID. */
type ListedProfile = { id: number; name: string };

/** Значение строки, по которому сравнивается порядок. */
type SortValue = number | string;

/** Селектор ячеек "Technician" строк списка — для ожидания отрисовки внутри браузера. */
const TECHNICIAN_CELL_SELECTOR =
  'app-sharing-list app-table-body-row app-table-body-cell:first-child .truncated-text-inner';

const collator = new Intl.Collator(data.collatorLocale, { sensitivity: 'base' });

/**
 * Сравнивает два значения сортировки по возрастанию: строки — коллатором, числа — численно.
 * @param left Первое значение.
 * @param right Второе значение.
 * @returns Отрицательное, ноль или положительное число.
 */
function compareSortValues(left: SortValue, right: SortValue): number {
  if (typeof left === 'string' && typeof right === 'string') return collator.compare(left, right);
  return Number(left) - Number(right);
}

/**
 * Упорядочивает копию значений в заданном направлении.
 * @param values Значения строк в порядке списка.
 * @param direction Направление сортировки.
 * @returns Новый упорядоченный массив.
 */
function sortValues(values: SortValue[], direction: WithMeSortDirection): SortValue[] {
  const sign = direction === 'asc' ? 1 : -1;
  return [...values].sort((left, right) => sign * compareSortValues(left, right));
}

/**
 * Техник A кейса AA-900840-001: файлы калибровки для отправителей, вкладка "SHARED WITH ME" страницы
 * "Sharing To Techs" и сортировка её списка по заголовкам "Email", "Technician" и "Shared Cal IDs".
 */
export class SharedWithMeSortPage extends SharingToTechsPage {
  /** Вход, скачивание файлов калибровки и удаление скачанных файлов (общие методы кейсов AA-900349/434). */
  readonly files: EcuProfileCreationPage;

  /** Сортировка списка до шагов — её возвращает Cleanup. */
  private initialSort: SortState | undefined;

  /** Email своих отправителей (нижний регистр) — по ним выбираются свои строки списка. */
  private senderEmails: string[] = [];

  /**
   * Связывает страницу техника A с браузерной страницей теста.
   * @param page Браузерная страница теста.
   */
  constructor(page: Page) {
    super(page);
    this.files = new EcuProfileCreationPage(page);
  }

  /**
   * Находит строки списка "SHARED WITH ME".
   * @returns Локатор строк.
   */
  get withMeRows(): Locator {
    return this.page.locator('app-sharing-list app-table-body-row');
  }

  /**
   * Находит заголовок столбца списка по видимому названию.
   * @param name Название столбца.
   * @returns Локатор нажимаемой части заголовка.
   */
  getHeaderCell(name: string): Locator {
    return this.page.locator('app-sharing-list app-table-header-cell .cell.cursor-pointer').filter({
      has: this.page.locator('.cell-name', { hasText: new RegExp(`^\\s*${name}\\s*$`, 'u') }),
    });
  }

  /**
   * Находит активный индикатор сортировки в заголовке столбца.
   * @param name Название столбца.
   * @returns Локатор индикатора.
   */
  getActiveIndicator(name: string): Locator {
    return this.getHeaderCell(name).locator('.sort-triangle span.active-sorting');
  }

  /**
   * Читает сортировку из адреса страницы.
   * @returns Ключ столбца и направление.
   */
  readSortFromUrl(): SortState {
    const params = new URL(this.page.url()).searchParams;
    return { sortBy: params.get('sortBy') ?? '', sortDir: params.get('sortDir') ?? '' };
  }

  /**
   * Находит идентификатор профиля техника A в корневой папке Cal ID по имени.
   * @param source Файл калибровки и профиль-источник.
   * @returns Идентификатор профиля.
   */
  async readSourceProfileId(source: CalibrationSource): Promise<number> {
    return test.step(`Прочитать профиль-источник файла [профиль=${source.profileName}, CalId=${source.calId}]`, async () => {
      const response = await this.page.request.get(
        new URL(data.api.buildList(source.calId), data.readEnv('WEB_BASE_URL')).href,
      );
      if (!response.ok()) throw new Error(`Список ${source.calId}: HTTP ${response.status()}`);
      const profiles = ((await response.json()) as { profiles?: ListedProfile[] }).profiles ?? [];
      const profile = profiles.find((item) => item.name === source.profileName);
      if (!profile) throw new Error(`Нет профиля "${source.profileName}" в папке ${source.calId}`);
      return profile.id;
    });
  }

  /**
   * Preconditions: скачивает файл калибровки с вкладки "BINARIES & CONFIGURATIONS" профиля техника A
   * (кнопка "Download" файла, пароль {{TEST_PASSWORD}}, "Confirm").
   * @param source Файл калибровки.
   * @returns Содержимое скачанного файла.
   */
  async fetchCalibrationFile(source: CalibrationSource): Promise<Buffer> {
    const files = this.files;
    const id = await this.readSourceProfileId(source);
    await files.openRoute(data.routes.buildFiles(source.calId, id));
    const link = files.ecmCalibrationPanel
      .locator('.file-name')
      .filter({ hasText: source.fileName })
      .locator('.download-link')
      .first();
    await files.waitFor(link);
    await files.waitFor(
      this.page.locator('#scripts-loading-spinner-id .loading-spinner-container-new'),
      'hidden',
    );
    await files.click(link);
    await files.fill(files.modalPasswordInput, data.readEnv('TEST_PASSWORD'), { sensitive: true });
    const download = await files.confirmDownload(
      data.api.passwordSecret,
      data.fileTransferTimeoutMs,
    );
    await files.checkPattern(
      download.suggestedFilename(),
      new RegExp(`${source.fileName.replace(/\./g, '\\.')}$`),
      `имя скачанного файла ${source.fileName}`,
    );
    return test.step(`Прочитать скачанный файл [файл=${source.fileName}]`, async () =>
      readFile(await download.path()));
  }

  /**
   * Preconditions: метод скачивания "Using EZ LYNK account password" и файлы калибровки всех Cal ID кейса.
   * @returns Содержимое файлов по Cal ID.
   */
  async fetchCalibrationFiles(): Promise<Map<string, Buffer>> {
    await this.files.restoreAccountPasswordMethod();
    const result = new Map<string, Buffer>();
    for (const source of data.sources)
      result.set(source.calId, await this.fetchCalibrationFile(source));
    return result;
  }

  /**
   * Preconditions: стартовая страница "Sharing To Techs" → вкладка "SHARED WITH ME" со строками своих отправителей;
   * запоминает исходную сортировку для Cleanup.
   * @param senderEmails Email своих отправителей.
   */
  async openSharedWithMeList(senderEmails: string[]): Promise<void> {
    this.senderEmails = senderEmails.map((email) => email.toLowerCase());
    await this.openSharingToTechs();
    const listed = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname === data.api.sharedWithMe,
      { timeout: data.pageLoadTimeoutMs },
    );
    await this.click(this.sharedWithMeTab);
    const response =
      await test.step(`Дождаться вкладки SHARED WITH ME [путь=${data.routes.sharedWithMe}]`, async () => {
        await this.page.waitForURL(new RegExp(`${data.routes.sharedWithMe}(\\?|$)`), {
          timeout: data.pageLoadTimeoutMs,
        });
        return listed;
      });
    const rows = await this.waitForListRows(response.request());
    await test.step(`Запомнить исходную сортировку списка [отправителей=${this.senderEmails.length}]`, async () => {
      const own = rows.filter((row) => this.senderEmails.includes(row.email.toLowerCase()));
      if (own.length !== this.senderEmails.length)
        throw new Error(
          `Предусловие не выполнено: своих отправителей в списке ${own.length} из ${this.senderEmails.length}`,
        );
      // После перехода по вкладке адрес страницы может быть без параметров: сортировку несёт запрос списка.
      const params = new URL(response.request().url()).searchParams;
      this.initialSort = {
        sortBy: params.get('sortBy') ?? '',
        sortDir: params.get('sortDir') ?? '',
      };
    });
  }

  /**
   * Дожидается ответа списка, догружает все страницы прокруткой и ждёт, пока строки DOM совпадут с ответами.
   * @param request Запрос первой страницы списка.
   * @returns Строки списка в порядке отрисовки.
   */
  async waitForListRows(request: Request): Promise<WithMeRow[]> {
    const sortBy = new URL(request.url()).searchParams.get('sortBy') ?? '';
    const records =
      await test.step(`Дождаться списка SHARED WITH ME [api=${data.api.sharedWithMe}, sortBy=${sortBy}]`, async () => {
        const response = await request.response();
        if (!response?.ok()) throw new Error(`Список не загрузился: HTTP ${response?.status()}`);
        const body = (await response.json()) as WithMeListBody;
        const loaded = [...(body.records ?? [])];
        while (loaded.length < body.countTotal) {
          const skip = loaded.length;
          const next = this.page.waitForResponse(
            (item) =>
              new URL(item.url()).pathname === data.api.sharedWithMe &&
              new URL(item.url()).searchParams.get('skip') === String(skip),
            { timeout: data.pageLoadTimeoutMs },
          );
          await this.withMeRows.last().scrollIntoViewIfNeeded();
          await this.page.mouse.wheel(0, 2000);
          const page = (await (await next).json()) as WithMeListBody;
          if (!page.records?.length) break;
          loaded.push(...page.records);
        }
        return loaded;
      });
    const names = records.map((record) => record.companyName.trim());
    await test.step(`Дождаться строк списка из ответа [строк=${names.length}]`, async () => {
      await this.page.waitForFunction(
        ({ selector, expected }) =>
          [...document.querySelectorAll(selector)]
            .map((element) => element.textContent?.trim() ?? '')
            .join('\n') === expected.join('\n'),
        { selector: TECHNICIAN_CELL_SELECTOR, expected: names },
        { timeout: data.pageLoadTimeoutMs },
      );
    });
    const counts =
      await test.step(`Прочитать ячейки Shared Cal IDs [локатор=${this.withMeRows}]`, async () =>
        this.withMeRows.evaluateAll((elements) =>
          elements.map(
            (row) => row.querySelectorAll('app-table-body-cell')[2]?.textContent?.trim() ?? '',
          ),
        ));
    return records.map((record, index) => {
      const match = data.calIdCountPattern.exec(counts[index] ?? '');
      if (!match?.[1])
        throw new Error(
          `Неожиданная ячейка Shared Cal IDs у ${record.companyName}: "${counts[index]}"`,
        );
      return {
        technician: record.companyName.trim(),
        email: record.companyEmail.trim(),
        calIds: Number(match[1]),
      };
    });
  }

  /**
   * Нажимает заголовок столбца и ждёт, пока адрес и строки списка покажут ответ на этот клик.
   * @param column Столбец списка.
   * @returns Строки списка в порядке отрисовки.
   */
  async clickHeader(column: WithMeSortColumn): Promise<WithMeRow[]> {
    // Слушатель запроса подключается до нажатия, чтобы не пропустить запрос списка.
    const listRequest = this.page.waitForRequest(
      (request) => {
        const url = new URL(request.url());
        return (
          request.method() === 'GET' &&
          url.pathname === data.api.sharedWithMe &&
          url.searchParams.get('sortBy') === column.sortBy &&
          url.searchParams.get('skip') === '0'
        );
      },
      { timeout: data.pageLoadTimeoutMs },
    );
    const [request] = await Promise.all([listRequest, this.click(this.getHeaderCell(column.name))]);
    const requestSortDir = new URL(request.url()).searchParams.get('sortDir') ?? '';
    await test.step(`Дождаться сортировки в адресе [sortBy=${column.sortBy}, sortDir=${requestSortDir}]`, () =>
      this.page.waitForURL(
        (url) =>
          url.searchParams.get('sortBy') === column.sortBy &&
          url.searchParams.get('sortDir') === requestSortDir,
        { timeout: data.pageLoadTimeoutMs },
      ));
    return this.waitForListRows(request);
  }

  /**
   * Читает направление сортировки с индикатора заголовка.
   * @param column Столбец списка.
   * @returns asc, если стрелка направлена вверх, иначе desc.
   */
  async readDirection(column: WithMeSortColumn): Promise<WithMeSortDirection> {
    const indicator = this.getActiveIndicator(column.name);
    await this.waitFor(indicator);
    const classes = await this.getAttribute(indicator, 'class', { required: true });
    return classes.includes('icon-dropdown-icon-up-icon') ? 'asc' : 'desc';
  }

  /**
   * Нажимает заголовок столбца и проверяет порядок строк своих отправителей в направлении индикатора.
   * @param column Столбец списка (шаг кейса).
   * @param expectedResult Текст пункта ожидаемого результата.
   */
  async checkColumnSorting(column: WithMeSortColumn, expectedResult: string): Promise<void> {
    const rows = await this.clickHeader(column);
    const direction = await this.readDirection(column);
    const own = rows.filter((row) => this.senderEmails.includes(row.email.toLowerCase()));
    const values: SortValue[] = own.map((row) => {
      if (column.sortBy === 'email') return row.email.toLowerCase();
      if (column.sortBy === 'technician') return row.technician;
      return row.calIds;
    });
    const urlSort = this.readSortFromUrl();
    await this.checkDeepEqual(
      {
        sortBy: urlSort.sortBy,
        sortDir: urlSort.sortDir,
        ownRows: own.length,
        distinctValues: new Set(values).size,
        values,
      },
      {
        sortBy: column.sortBy,
        sortDir: direction,
        ownRows: this.senderEmails.length,
        distinctValues: this.senderEmails.length,
        values: sortValues(values, direction),
      },
      `Порядок строк своих отправителей по столбцу ${column.name} (${direction})`,
      expectedResult,
    );
  }

  /**
   * Cleanup: нажимает исходный столбец, пока адрес не вернётся к исходной сортировке.
   */
  async restoreSort(): Promise<void> {
    const initial = this.initialSort;
    if (!initial) return;
    const column = [data.emailColumn, data.technicianColumn, data.calIdColumn].find(
      (item) => item.sortBy === initial.sortBy,
    );
    if (!column) throw new Error(`Неизвестный исходный столбец сортировки: ${initial.sortBy}`);
    for (let attempt = 0; attempt < data.restoreClicksLimit; attempt += 1) {
      const current = this.readSortFromUrl();
      if (current.sortBy === initial.sortBy && current.sortDir === initial.sortDir) break;
      await this.clickHeader(column);
    }
    await this.checkDeepEqual(this.readSortFromUrl(), initial, 'Исходная сортировка списка');
  }

  /**
   * Сценарий AA-900840-001: заголовки "Email", "Technician" и "Cal ID" ("Shared Cal IDs") вкладки "SHARED WITH ME".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 3.1.
   */
  static async checkSharedWithMeSorting({
    sharedWithMeSortPage: page,
    expectedResult,
  }: SharedWithMeSortFixtures): Promise<void> {
    // Шаг 1: Email (1.1).
    await page.checkColumnSorting(data.emailColumn, data.emailColumn.expected);
    // Шаг 2: Technician (2.1).
    await page.checkColumnSorting(data.technicianColumn, data.technicianColumn.expected);
    // Шаг 3: Cal ID — "Shared Cal IDs" на стенде (3.1).
    await page.checkColumnSorting(data.calIdColumn, expectedResult);
  }
}
