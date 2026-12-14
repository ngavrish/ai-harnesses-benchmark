import { test, type Locator, type Page, type Response } from '@playwright/test';
import { z } from 'zod';
import { OS_LIST_SCROLL as data } from '../testdata/osListScroll.js';
import { WebPageObject } from './WebPageObject.w6-1.js';

type OsListScrollFixtures = Parameters<
  Parameters<typeof import('../testdata/osListScrollFixtures.w6.js').test>[2]
>[0];

/** Ответ списка версий ОС: общее число и записи в порядке сортировки таблицы. */
const OS_LIST_SCHEMA = z.object({
  countTotal: z.number().int(),
  records: z.array(z.object({ fullUpdateVersion: z.string(), releaseDate: z.string() })),
});

type OsListBody = z.infer<typeof OS_LIST_SCHEMA>;

/** Порция списка, полученная таблицей: параметры запроса без skip/take, skip и записи. */
type ListPortion = { query: string; skip: number; records: OsListBody['records'] };

/** Строки таблицы и строки, целиком видимые в окне, с положением прокрутки. */
type ListState = {
  rows: string[];
  visibleRows: string[];
  firstVisible: number;
  lastVisible: number;
  scrollY: number;
};

/**
 * Проверяет, что ответ — первая порция списка версий ОС, которую запросила таблица.
 * @param response Ответ браузера.
 * @returns true для GET списка с skip=0.
 */
function isFirstListPage(response: Response): boolean {
  const url = new URL(response.url());
  return (
    response.request().method() === 'GET' &&
    url.pathname === data.api.list &&
    (url.searchParams.get('skip') ?? '0') === '0'
  );
}

/**
 * Находит повторяющиеся ключи записей.
 * @param keys Ключи записей по порядку.
 * @returns Ключи, встретившиеся повторно.
 */
function findDuplicates(keys: string[]): string[] {
  return keys.filter((key, index) => keys.indexOf(key) !== index);
}

/** Вкладка "OPERATING SYSTEM" раздела "EZ LYNK Display" > "Software Versions": прокрутка списка версий ОС. */
export class OsListScrollPage extends WebPageObject {
  /** Число версий ОС устройства из ответа списка (countTotal). */
  private total = 0;

  /** Параметры запроса первой порции таблицы (сортировка, take, deviceId). */
  private listParams = new URLSearchParams();

  /** Состояния списка: до прокрутки и после каждой прокрутки. */
  private readonly snapshots: ListState[] = [];

  /** Порции списка из ответов стенда на запросы таблицы: параметры без skip/take, skip, записи. */
  private readonly portions: ListPortion[] = [];

  /** Разбор тел ответов порций, ещё не завершённый. */
  private readonly pendingPortions: Promise<void>[] = [];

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
   * Открывает вкладку "OPERATING SYSTEM", ждёт первую порцию списка и её строки в таблице,
   * запоминает параметры запроса таблицы и общее число версий.
   */
  async openOsTab(): Promise<void> {
    const { baseUrl } = data.credentials;
    this.startListCollection();
    const list = this.page.waitForResponse(isFirstListPage, { timeout: data.loginTimeoutMs });
    list.catch(() => undefined);
    await test.step(`Открыть вкладку OPERATING SYSTEM [путь=${data.routes.os}]`, async () => {
      await this.page.goto(new URL(data.routes.os, baseUrl).href, {
        timeout: data.loginTimeoutMs,
      });
    });
    await test.step(`Дождаться списка версий ОС [api=${data.api.list}]`, async () => {
      const response = await list;
      if (!response.ok()) throw new Error(`Список версий ОС не загрузился: ${response.status()}`);
      const body = OS_LIST_SCHEMA.parse(await response.json());
      this.total = body.countTotal;
      this.listParams = new URL(response.url()).searchParams;
      const versions = body.records.map(({ fullUpdateVersion }) => fullUpdateVersion);
      await this.page.waitForFunction(
        ({ selector, expected }) =>
          [...document.querySelectorAll(selector)]
            .map((element) => element.textContent?.trim())
            .join(',') === expected.join(','),
        { selector: `${data.rowSelector} ${data.versionCellSelector}`, expected: versions },
        { timeout: data.loginTimeoutMs },
      );
    });
    // Заглавные буквы подписи вкладки задаёт CSS, в DOM — "Operating system".
    await this.checkText(this.activeTab, new RegExp(`^\\s*${data.osTabTitle}\\s*$`, 'iu'));
    await this.checkText(this.deviceDropdown, data.deviceName);
  }

  /**
   * Читает строки таблицы, строки, целиком видимые в окне и не закрытые липким заголовком,
   * и положение прокрутки окна.
   * @returns Состояние списка.
   */
  readListState(): Promise<ListState> {
    return test.step(`Прочитать строки списка версий ОС [селектор=${data.rowSelector}]`, () =>
      this.page.evaluate(
        ({ selector, cell }) => {
          const rows = [...document.querySelectorAll<HTMLElement>(selector)];
          const keys = rows.map((row) =>
            (row.querySelector<HTMLElement>(cell)?.textContent ?? '').trim(),
          );
          // Видимая строка целиком в окне, а точки у её верхнего и нижнего края принадлежат ей
          // самой (не липкому заголовку таблицы и не панели навигации).
          const visible = rows
            .map((row, index) => ({ row, index, box: row.getBoundingClientRect() }))
            .filter(({ row, box }) => {
              const x = box.left + box.width / 2;
              return (
                box.height > 0 &&
                box.top >= 0 &&
                box.bottom <= window.innerHeight &&
                row.contains(document.elementFromPoint(x, box.top + 1)) &&
                row.contains(document.elementFromPoint(x, box.bottom - 1))
              );
            })
            .map(({ index }) => index);
          return {
            rows: keys,
            visibleRows: visible.map((index) => keys[index] ?? ''),
            firstVisible: visible.length > 0 ? Math.min(...visible) : -1,
            lastVisible: visible.length > 0 ? Math.max(...visible) : -1,
            scrollY: window.scrollY,
          };
        },
        { selector: data.rowSelector, cell: data.versionCellSelector },
      ));
  }

  /**
   * Начинает собирать порции списка версий ОС, которые таблица сама запрашивает при открытии
   * вкладки и при прокрутке (ответы стенда на действия в UI, без собственных запросов).
   */
  startListCollection(): void {
    this.page.on('response', (response) => {
      const url = new URL(response.url());
      if (response.request().method() !== 'GET' || url.pathname !== data.api.list) return;
      if (!response.ok()) return;
      const skip = Number(url.searchParams.get('skip') ?? '0');
      url.searchParams.delete('skip');
      url.searchParams.delete('take');
      const query = url.searchParams.toString();
      this.pendingPortions.push(
        response.json().then(
          (body: unknown) => {
            const parsed = OS_LIST_SCHEMA.safeParse(body);
            if (parsed.success) this.portions.push({ query, skip, records: parsed.data.records });
          },
          () => undefined,
        ),
      );
    });
  }

  /**
   * Собирает записи из порций, полученных таблицей, в порядке skip (только порции с той же
   * сортировкой и устройством, что у первой порции).
   * @returns Записи списка в порядке таблицы.
   */
  async readLoadedList(): Promise<OsListBody['records']> {
    await Promise.all(this.pendingPortions);
    const params = new URLSearchParams(this.listParams);
    params.delete('skip');
    params.delete('take');
    const query = params.toString();
    const bySkip = new Map<number, OsListBody['records']>();
    for (const portion of this.portions)
      if (portion.query === query) bySkip.set(portion.skip, portion.records);
    const records: OsListBody['records'] = [];
    for (const skip of [...bySkip.keys()].sort((a, b) => a - b)) {
      if (skip !== records.length)
        throw new Error(
          `Порции списка версий ОС не стыкуются: skip=${skip}, собрано ${records.length}`,
        );
      records.push(...(bySkip.get(skip) ?? []));
    }
    return records;
  }

  /**
   * Проверяет Preconditions "порядок записей зафиксирован": версии и даты релиза не повторяются.
   * @param records Записи списка, полученные таблицей.
   */
  checkOrderFixed(records: OsListBody['records']): void {
    const versions = records.map(({ fullUpdateVersion }) => fullUpdateVersion);
    const dates = records.map(({ releaseDate }) => releaseDate);
    if (findDuplicates(versions).length > 0 || findDuplicates(dates).length > 0)
      throw new Error(
        `Preconditions: порядок версий ОС "${data.deviceName}" не зафиксирован (повторяются версии или даты релиза)`,
      );
  }

  /**
   * Выполняет Preconditions: вход администратором, вкладка "OPERATING SYSTEM" устройства
   * "bengal"; список не помещается на экране, первая запись вверху окна, порядок записей
   * зафиксирован (версии и даты релиза не повторяются).
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openOsTab();
    const state = await this.readListState();
    const records = await this.readLoadedList();
    await test.step(`Проверить данные кейса [устройство=${data.deviceName}, версий=${this.total}, строк=${state.rows.length}]`, () => {
      this.checkOrderFixed(records);
      if (state.lastVisible >= state.rows.length - 1 && state.rows.length >= this.total)
        throw new Error(
          `Preconditions: список версий ОС "${data.deviceName}" помещается на экране`,
        );
      if (state.firstVisible !== 0 || state.scrollY !== 0)
        throw new Error('Preconditions: первая запись списка не вверху окна');
    });
    this.snapshots.push(state);
  }

  /**
   * Шаг 1: прокручивает окно колесом мыши от первой до последней записи, запоминая после
   * каждой прокрутки строки, целиком видимые в окне.
   */
  async scrollToLastRecord(): Promise<void> {
    let stalled = 0;
    for (let scroll = 1; ; scroll++) {
      const state = this.snapshots.at(-1) ?? (await this.readListState());
      if (state.rows.length >= this.total && state.lastVisible === state.rows.length - 1) return;
      if (scroll > data.maxScrolls)
        throw new Error(`Не дошли до последней записи за ${data.maxScrolls} прокруток`);
      const changed = await this.scrollOnce(state, scroll);
      this.snapshots.push(await this.readListState());
      stalled = changed ? 0 : stalled + 1;
      if (stalled >= data.scrollAttempts)
        throw new Error(
          `Прокрутка не меняет список: ${state.rows.length} строк из ${this.total} после ${stalled} прокруток`,
        );
    }
  }

  /**
   * Прокручивает окно колесом мыши на один шаг и ждёт сдвига окна или подгрузки строк.
   * @param state Состояние списка перед прокруткой.
   * @param scroll Номер прокрутки.
   * @returns true, если окно сдвинулось или строк стало больше.
   */
  scrollOnce(state: ListState, scroll: number): Promise<boolean> {
    return test.step(`Прокрутить список версий ОС [строк=${state.rows.length}, всего=${this.total}, прокрутка=${scroll}]`, async () => {
      // Курсор в центре окна: колесо прокручивает окно, а не выпадающий список.
      const viewport = this.page.viewportSize();
      if (!viewport) throw new Error('Нет размеров окна браузера');
      await this.page.mouse.move(viewport.width / 2, viewport.height / 2);
      await this.page.mouse.wheel(0, data.scrollStepPx);
      return this.page
        .waitForFunction(
          ({ selector, count, scrollY }) =>
            document.querySelectorAll(selector).length > count || window.scrollY !== scrollY,
          { selector: data.rowSelector, count: state.rows.length, scrollY: state.scrollY },
          { timeout: data.scrollWaitMs },
        )
        .then(
          () => true,
          () => false,
        );
    });
  }

  /**
   * Сценарий AA-901323-001: прокрутка списка версий ОС от первой до последней записи.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 1.1.
   */
  static async checkListScroll({
    osListScrollPage: page,
    expectedResult,
  }: OsListScrollFixtures): Promise<void> {
    // Шаг 1: прокрутка списка от первой до последней записи.
    await page.scrollToLastRecord();
    const final = await page.readListState();
    // Эталон — записи из порций, которые таблица сама получила от стенда при прокрутке.
    const loaded = await page.readLoadedList();
    await test.step(`Проверить полноту полученных порций [записей=${loaded.length}, всего=${page.total}]`, () => {
      if (loaded.length !== page.total)
        throw new Error(`Таблица получила ${loaded.length} записей из ${page.total} (countTotal)`);
      page.checkOrderFixed(loaded);
    });
    const apiRows = loaded.map(({ fullUpdateVersion }) => fullUpdateVersion);
    // Записи в порядке, в котором они впервые целиком появлялись в окне при прокрутке.
    const seen = page.snapshots.flatMap((state) => state.visibleRows);
    const firstSeen = [...new Set(seen)];
    // Каждое окно — непрерывный отрезок итоговых строк, и окна идут сверху вниз.
    const windowStarts = page.snapshots.map((state) =>
      state.visibleRows.length > 0 &&
      final.rows.slice(state.firstVisible, state.lastVisible + 1).join('\n') ===
        state.visibleRows.join('\n')
        ? state.firstVisible
        : -1,
    );
    test.info().annotations.push({
      type: 'scroll-state',
      description: JSON.stringify({ total: page.total, snapshots: page.snapshots, apiRows }),
    });
    // 1.1: каждая запись доступна один раз, без дублей и смены порядка; дошли до последней.
    await page.checkDeepEqual(
      {
        lastRecordShown: final.lastVisible === final.rows.length - 1,
        rowCount: final.rows.length,
        duplicateRows: findDuplicates(final.rows),
        windowsInListOrder: windowStarts.every(
          (start, index) => start >= 0 && start >= (windowStarts[index - 1] ?? 0),
        ),
        snapshotsKeptOrder: page.snapshots.every(
          ({ rows }) =>
            findDuplicates(rows).length === 0 &&
            final.rows.slice(0, rows.length).join('\n') === rows.join('\n'),
        ),
        seenWhileScrolling: firstSeen,
        finalRows: final.rows,
      },
      {
        lastRecordShown: true,
        rowCount: page.total,
        duplicateRows: [],
        windowsInListOrder: true,
        snapshotsKeptOrder: true,
        seenWhileScrolling: apiRows,
        finalRows: apiRows,
      },
      '1.1 Записи списка версий OPERATING SYSTEM после прокрутки: каждая один раз, порядок прежний',
      expectedResult,
    );
  }
}
