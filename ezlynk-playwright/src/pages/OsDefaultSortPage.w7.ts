import { test, type Locator, type Page, type Response } from '@playwright/test';
import { OS_DEFAULT_SORT as data, type OsSortDirection } from '../testdata/osDefaultSort.w7.js';
import { WebPageObject } from './WebPageObject.w7.js';

type OsDefaultSortFixtures = Parameters<
  Parameters<typeof import('../testdata/osDefaultSortFixtures.w7.js').test>[2]
>[0];

/** Ответ списка версий вкладки "OPERATING SYSTEM". */
type OsListBody = {
  countTotal: number;
  records: Array<{ fullUpdateVersion: string; releaseDate: string }>;
};

/** Дата релиза строки: видимый текст и момент времени для сравнения. */
type ReleaseDate = { text: string; time: number };

const DATE_PATTERN =
  /^(?<month>\d{1,2})\/(?<day>\d{1,2})\/(?<year>\d{2}),?\s+(?<hour>\d{1,2}):(?<minute>\d{2})\s*(?<half>AM|PM)$/u;

/**
 * Переводит дату списка вида "6/16/26 8:48 AM" в число для сравнения.
 * @param text Текст ячейки "Release Date".
 * @returns Время в миллисекундах (UTC, точность до минуты).
 */
function parseReleaseDate(text: string): number {
  const groups = DATE_PATTERN.exec(text)?.groups;
  if (!groups) throw new Error(`Неожиданный формат даты релиза: "${text}"`);
  const hour = (Number(groups.hour) % 12) + (groups.half === 'PM' ? 12 : 0);
  return Date.UTC(
    2000 + Number(groups.year),
    Number(groups.month) - 1,
    Number(groups.day),
    hour,
    Number(groups.minute),
  );
}

/**
 * Упорядочивает копию дат в заданном направлении (равные даты сохраняют порядок).
 * @param dates Даты строк в порядке списка.
 * @param direction Направление сортировки.
 * @returns Тексты дат в упорядоченном порядке.
 */
function sortDates(dates: ReleaseDate[], direction: OsSortDirection): string[] {
  const sign = direction === 'asc' ? 1 : -1;
  return [...dates].sort((left, right) => sign * (left.time - right.time)).map(({ text }) => text);
}

/**
 * Проверяет, что ответ — страница списка версий ОС с заданным смещением.
 * @param response Ответ браузера.
 * @param skip Ожидаемое смещение порции (skip).
 * @returns true для успешного GET списка с этим смещением.
 */
function isListPage(response: Response, skip: number): boolean {
  const url = new URL(response.url());
  return (
    response.request().method() === 'GET' &&
    url.pathname === data.api.list &&
    (url.searchParams.get('skip') ?? '0') === String(skip)
  );
}

/** Вкладка "OPERATING SYSTEM" раздела "EZ LYNK Display" > "Software Versions": сортировка по умолчанию. */
export class OsDefaultSortPage extends WebPageObject {
  /** Число версий ОС из ответа списка (countTotal; countFiltered у этого API пустое). */
  protected total = 0;

  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит выбранное устройство в выпадающем списке вкладки.
   * @returns Локатор текущего значения списка устройств.
   */
  get deviceDropdown(): Locator {
    return this.page.locator('app-table-filter-dropdown app-dropdown-match .content');
  }

  /**
   * Находит активную вкладку раздела "Software Versions".
   * @returns Локатор активной вкладки.
   */
  get activeTab(): Locator {
    return this.page.locator('app-routed-tabs-group a.tab.active');
  }

  /**
   * Находит строки версий.
   * @returns Локатор строк списка.
   */
  get versionRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
  }

  /**
   * Находит ячейки заголовка таблицы.
   * @returns Локатор ячеек заголовка.
   */
  get headerCells(): Locator {
    return this.page.locator('app-table-header-row app-table-header-cell');
  }

  /**
   * Находит активный индикатор сортировки в заголовке столбца.
   * @param name Название столбца.
   * @returns Локатор индикатора.
   */
  getActiveIndicator(name: string): Locator {
    return this.headerCells
      .filter({
        has: this.page.locator('.cell-name', { hasText: new RegExp(`^\\s*${name}\\s*$`, 'u') }),
      })
      .locator('.sort-triangle span.active-sorting');
  }

  /**
   * Выполняет вход администратором AA.
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.credentials;
    await test.step(`Открыть форму входа [учётная_запись=${'ADMIN_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${data.routes.portal}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.portal), {
        timeout: data.loginTimeoutMs,
      });
    });
  }

  /**
   * Открывает вкладку "OPERATING SYSTEM" без параметров сортировки и ждёт первую порцию списка.
   */
  async openOsTab(): Promise<void> {
    const { baseUrl } = data.credentials;
    const list = this.page.waitForResponse((response) => isListPage(response, 0), {
      timeout: data.loginTimeoutMs,
    });
    list.catch(() => undefined);
    await test.step(`Открыть вкладку OPERATING SYSTEM [путь=${data.routes.os}]`, async () => {
      await this.page.goto(new URL(data.routes.os, baseUrl).href, {
        timeout: data.loginTimeoutMs,
      });
    });
    await test.step(`Дождаться списка версий ОС [api=${data.api.list}]`, async () => {
      const response = await list;
      if (!response.ok()) throw new Error(`Список версий ОС не загрузился: ${response.status()}`);
      const body = (await response.json()) as OsListBody;
      this.total = body.countTotal;
      const versions = body.records.map(({ fullUpdateVersion }) => fullUpdateVersion);
      await this.page.waitForFunction(
        (expected) =>
          [...document.querySelectorAll('app-table-body app-table-body-row .name')]
            .map((element) => element.textContent?.trim())
            .join(',') === expected.join(','),
        versions,
        { timeout: data.loginTimeoutMs },
      );
    });
    // Заглавные буквы подписи вкладки задаёт CSS, в DOM — "Operating system".
    await this.checkText(this.activeTab, new RegExp(`^\\s*${data.osTabTitle}\\s*$`, 'iu'));
    await this.checkText(this.deviceDropdown, data.deviceName);
  }

  /**
   * Выполняет Preconditions: вход администратором в новом контексте браузера и вкладка
   * "OPERATING SYSTEM" устройства "bengal".
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openOsTab();
    if (this.total < data.minVersions) {
      throw new Error(
        `Preconditions: у устройства "${data.deviceName}" ${this.total} версий ОС, нужно не меньше ${data.minVersions}`,
      );
    }
  }

  /**
   * Прокручивает список, пока бесконечная прокрутка не подгрузит все версии ОС.
   */
  async loadAllRows(): Promise<void> {
    const total = this.total;
    for (
      let loaded = await this.versionRows.count();
      loaded < total;
      loaded = await this.versionRows.count()
    ) {
      const nextPage = this.page.waitForResponse((response) => isListPage(response, loaded), {
        timeout: data.loginTimeoutMs,
      });
      nextPage.catch(() => undefined);
      await test.step(`Прокрутить список версий ОС [загружено=${loaded}, всего=${total}]`, async () => {
        await this.versionRows.last().scrollIntoViewIfNeeded();
        await this.page.mouse.wheel(0, data.scrollStepPx);
        const response = await nextPage;
        if (!response.ok()) throw new Error(`Порция списка не загрузилась: ${response.status()}`);
        await this.versionRows.nth(loaded).waitFor();
      });
    }
  }

  /**
   * Читает сортировку из адреса страницы.
   * @returns Ключ столбца и направление.
   */
  readSortFromUrl(): { sortBy: string; sortDir: string } {
    const params = new URL(this.page.url()).searchParams;
    return { sortBy: params.get('sortBy') ?? '', sortDir: params.get('sortDir') ?? '' };
  }

  /**
   * Читает названия столбцов, в заголовке которых горит индикатор сортировки.
   * @returns Названия столбцов с активным индикатором.
   */
  readActiveSortColumns(): Promise<string[]> {
    return test.step(`Прочитать столбцы с активной сортировкой [устройство=${data.deviceName}]`, () =>
      this.headerCells.evaluateAll((cells) =>
        cells
          .filter((cell) => cell.querySelector('.sort-triangle span.active-sorting'))
          .map((cell) => cell.querySelector('.cell-name')?.textContent?.trim() ?? ''),
      ));
  }

  /**
   * Читает направление сортировки с индикатора заголовка "Release Date".
   * @returns asc, если стрелка направлена вверх, desc — вниз, пустая строка без индикатора.
   */
  async readDirection(): Promise<OsSortDirection | ''> {
    const indicator = this.getActiveIndicator(data.releaseDateColumn);
    if ((await indicator.count()) === 0) return '';
    const classes = await this.getAttribute(indicator.first(), 'class', { required: true });
    return classes.includes('icon-dropdown-icon-up-icon') ? 'asc' : 'desc';
  }

  /**
   * Читает даты релиза во всех строках списка по позиции столбца "Release Date".
   * @returns Даты строк в порядке списка.
   */
  async readReleaseDates(): Promise<ReleaseDate[]> {
    const texts = await test.step(`Прочитать даты релиза [столбец=${data.releaseDateColumn}]`, () =>
      this.page.evaluate((column) => {
        const headers = [
          ...document.querySelectorAll('app-table-header-row app-table-header-cell'),
        ].map((cell) => cell.querySelector('.cell-name')?.textContent?.trim() ?? '');
        const index = headers.indexOf(column);
        if (index < 0) throw new Error(`Нет столбца "${column}": ${headers.join(', ')}`);
        return [...document.querySelectorAll('app-table-body app-table-body-row')].map((row) => {
          const cells = [...row.querySelectorAll('app-table-body-cell')];
          if (cells.length !== headers.length) {
            throw new Error(`Ячеек в строке ${cells.length}, столбцов ${headers.length}`);
          }
          return (cells[index] as HTMLElement).innerText.trim();
        });
      }, data.releaseDateColumn));
    return texts.map((text) => ({ text, time: parseReleaseDate(text) }));
  }

  /**
   * Сценарий AA-901320-001: порядок версий вкладки "OPERATING SYSTEM" по умолчанию.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 1.2.
   */
  static async checkDefaultSort({
    osDefaultSortPage: page,
    expectedResult,
  }: OsDefaultSortFixtures): Promise<void> {
    // Шаг 1: просмотреть порядок записей — читаем весь список без кликов по заголовкам.
    await page.loadAllRows();
    const dates = await page.readReleaseDates();
    const activeColumns = await page.readActiveSortColumns();
    const direction = await page.readDirection();
    const urlSort = page.readSortFromUrl();
    const times = dates.map(({ time }) => time);
    const texts = dates.map(({ text }) => text);
    const first = times[0] ?? 0;
    const last = times.at(-1) ?? 0;
    // 1.1: единственный активный индикатор на "Release Date", адрес sortBy=releaseDate, весь список
    // (больше одной даты) упорядочен по дате релиза.
    await page.checkDeepEqual(
      {
        activeColumns,
        sortBy: urlSort.sortBy,
        rows: dates.length,
        hasDistinctDates: new Set(times).size > 1,
        dates: texts,
      },
      {
        activeColumns: [data.releaseDateColumn],
        sortBy: data.defaultSort.sortBy,
        rows: page.total,
        hasDistinctDates: true,
        dates: sortDates(dates, first >= last ? 'desc' : 'asc'),
      },
      'Сортировка вкладки OPERATING SYSTEM по "Release Date" по умолчанию',
      data.expected.sortedByReleaseDate,
    );
    // 1.2: направление по убыванию, сверху самая новая дата, даты не возрастают вниз по списку.
    await page.checkDeepEqual(
      {
        direction,
        sortDir: urlSort.sortDir,
        topIsNewest: first === Math.max(...times),
        dates: texts,
      },
      {
        direction: data.defaultSort.sortDir,
        sortDir: data.defaultSort.sortDir,
        topIsNewest: true,
        dates: sortDates(dates, data.defaultSort.sortDir),
      },
      'Новые версии вверху вкладки OPERATING SYSTEM',
      expectedResult,
    );
  }
}
