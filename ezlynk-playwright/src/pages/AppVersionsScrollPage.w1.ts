import { expect, test, type Locator, type Page, type Response } from '@playwright/test';
import { APP_VERSIONS_SCROLL as data } from '../testdata/appVersionsScroll.js';
import { WebPageObject } from './WebPageObject.w1.js';

type AppVersionsScrollFixtures = Parameters<
  Parameters<typeof import('../testdata/appVersionsScrollFixtures.w1.js').test>[2]
>[0];

/** Ответ списка версий вкладки "APPS". */
type AppVersionList = {
  countTotal: number;
  records: { versionNumber: { versionName: string; versionCode: number } }[];
};

/** Положение прокрутки окна и строки списка, видимые на экране. */
type ScrollState = { y: number; max: number; count: number; visible: string[] };

/**
 * Собирает имена версий из ответа списка в порядке сервера.
 * @param list Ответ списка версий.
 * @returns Имена версий в виде, как в колонке списка.
 */
function mapVersionNames(list: AppVersionList): string[] {
  return list.records.map(
    ({ versionNumber }) => `${versionNumber.versionName}.${versionNumber.versionCode}`,
  );
}

/**
 * Читает параметры запроса списка без порции (skip/take): приложение, сортировка, фильтры.
 * @param url Адрес запроса порции списка.
 * @returns Отсортированная строка параметров списка.
 */
function readListQuery(url: URL): string {
  const params = new URLSearchParams(url.searchParams);
  params.delete('skip');
  params.delete('take');
  params.sort();
  return params.toString();
}

/**
 * Находит повторяющиеся имена в списке.
 * @param names Имена строк списка.
 * @returns Имена, встретившиеся повторно.
 */
function findDuplicates(names: string[]): string[] {
  return names.filter((name, index) => names.indexOf(name) !== index);
}

/** Вкладка "APPS" раздела "EZ LYNK Display" > "Software Versions": прокрутка списка версий. */
export class AppVersionsScrollPage extends WebPageObject {
  /** Порции списка версий, полученные вкладкой от стенда, в порядке прихода ответов. */
  private readonly listPages: { url: URL; body: Promise<AppVersionList | null> }[] = [];

  /** Адрес первой порции списка выбранного приложения. */
  private firstPage: URL | undefined;

  /** Общее число версий приложения из первой порции, полученной вкладкой. */
  private countTotal = 0;

  /** Имена версий в порядке их первого появления на экране при прокрутке. */
  private visitedNames: string[] = [];

  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит выпадающий список приложений вкладки.
   * @returns Локатор текущего значения списка приложений.
   */
  get applicationDropdown(): Locator {
    return this.page.locator('app-table-filter-dropdown app-dropdown-match');
  }

  /**
   * Находит пункт приложения кейса в раскрытом списке приложений.
   * @returns Локатор пункта приложения.
   */
  get applicationOption(): Locator {
    return this.page
      .locator('app-table-filter-dropdown app-dropdown-item')
      .filter({ hasText: new RegExp(`^\\s*${data.applicationName}\\s*$`) });
  }

  /**
   * Находит строки списка версий.
   * @returns Локатор строк списка.
   */
  get versionRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
  }

  /**
   * Находит имена версий в строках списка.
   * @returns Локатор колонки с именем версии.
   */
  get versionNames(): Locator {
    return this.versionRows.locator('.name');
  }

  /**
   * Выполняет вход администратором AA.
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.adminCredentials;
    await test.step(`Открыть форму входа [учётная_запись=${'ADMIN_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.loginTimeoutMs });
    });
  }

  /**
   * Ждёт ответ первой порции списка версий во время действия.
   * @param action Действие, после которого вкладка запрашивает список.
   * @returns Ответ первой порции.
   */
  async waitForFirstPage(action: () => Promise<unknown>): Promise<Response> {
    const list = this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === data.api.list &&
          url.searchParams.get('skip') === '0' &&
          response.ok()
        );
      },
      { timeout: data.loginTimeoutMs },
    );
    await action();
    return list;
  }

  /**
   * Открывает вкладку "APPS" раздела "Software Versions".
   */
  async openAppsTab(): Promise<void> {
    const { baseUrl } = data.adminCredentials;
    await this.waitForFirstPage(() =>
      test.step(`Открыть вкладку APPS [путь=${data.routes.apps}]`, () =>
        this.page.goto(new URL(data.routes.apps, baseUrl).href, { timeout: data.loginTimeoutMs })),
    );
    await this.waitFor(this.versionRows.first());
  }

  /**
   * Выбирает приложение кейса в выпадающем списке вкладки.
   * Запоминает адрес первой порции и общее число версий из ответа, полученного вкладкой.
   */
  async selectApplication(): Promise<void> {
    await this.click(this.applicationDropdown);
    const response = await this.waitForFirstPage(() => this.click(this.applicationOption));
    this.firstPage = new URL(response.url());
    this.countTotal = ((await response.json()) as AppVersionList).countTotal;
  }

  /**
   * Подписывается на порции списка версий, которые вкладка сама запрашивает при прокрутке.
   */
  collectListPages(): void {
    this.page.on('response', (response) => {
      const url = new URL(response.url());
      if (response.request().method() !== 'GET' || url.pathname !== data.api.list) return;
      if (!response.ok()) return;
      const body = response.json() as Promise<AppVersionList>;
      this.listPages.push({ url, body: body.catch(() => null) });
    });
  }

  /**
   * Проверяет, что порция относится к тому же списку (приложение, сортировка), что и первая.
   * @param url Адрес запроса порции.
   * @param firstPage Адрес запроса первой порции выбранного приложения.
   * @returns Признак того же списка.
   */
  isSameList(url: URL, firstPage: URL): boolean {
    return readListQuery(url) === readListQuery(firstPage);
  }

  /**
   * Собирает эталонный порядок версий из порций, которые приложение получило от стенда
   * при выборе приложения и прокрутке, — в порядке смещения порций.
   * @returns Имена версий в порядке сервера и общее число записей.
   */
  readReferenceNames(): Promise<{ names: string[]; countTotal: number }> {
    return test.step(`Прочитать эталонный порядок из ответов вкладки [api=${data.api.list}]`, async () => {
      const firstPage = this.firstPage;
      if (!firstPage) throw new Error('Первая порция списка версий не получена');
      const bySkip = new Map<number, AppVersionList>();
      for (const { url, body } of this.listPages) {
        if (!this.isSameList(url, firstPage)) continue;
        const list = await body;
        if (list) bySkip.set(Number(url.searchParams.get('skip')), list);
      }
      const pages = [...bySkip.entries()].sort(([a], [b]) => a - b).map(([, list]) => list);
      return {
        names: pages.flatMap(mapVersionNames),
        countTotal: pages[0]?.countTotal ?? 0,
      };
    });
  }

  /**
   * Читает положение прокрутки окна и имена строк, пересекающих видимую область.
   * @returns Состояние прокрутки и видимые строки в порядке списка.
   */
  readScrollState(): Promise<ScrollState> {
    return this.versionRows.evaluateAll((rows) => {
      const root = document.scrollingElement ?? document.documentElement;
      return {
        y: window.scrollY,
        max: root.scrollHeight - window.innerHeight,
        count: rows.length,
        visible: rows
          .filter((row) => {
            const rect = row.getBoundingClientRect();
            return rect.bottom > 0 && rect.top < window.innerHeight;
          })
          .map((row) => row.querySelector('.name')?.textContent?.trim() ?? ''),
      };
    });
  }

  /**
   * Запоминает строки, впервые появившиеся на экране.
   * @param visible Имена строк, видимых сейчас.
   */
  recordVisibleNames(visible: string[]): void {
    for (const name of visible) if (!this.visitedNames.includes(name)) this.visitedNames.push(name);
  }

  /**
   * Прокручивает окно колесом мыши на долю высоты экрана.
   */
  async scrollByWheel(): Promise<void> {
    const viewport = this.page.viewportSize() ?? { width: 1280, height: 720 };
    await this.page.mouse.move(viewport.width / 2, viewport.height / 2);
    await this.page.mouse.wheel(0, viewport.height * data.scrollStepRatio);
  }

  /**
   * Шаг 1: прокручивает список версий от первой до последней записи и запоминает,
   * в каком порядке записи появлялись на экране.
   */
  async scrollThroughList(): Promise<void> {
    const total = this.countTotal;
    await test.step(`Прокрутить список версий до последней записи [записей=${total}]`, async () => {
      for (let step = 0; step < data.maxScrollSteps; step++) {
        const state = await this.readScrollState();
        this.recordVisibleNames(state.visible);
        const atBottom = state.y >= state.max - 1;
        if (atBottom && state.count >= total) return;
        if (atBottom) {
          // Внизу списка следующая порция догружается после прокрутки — ждём рост числа строк.
          await expect(async () => {
            await this.scrollByWheel();
            await expect(this.versionRows).not.toHaveCount(state.count, {
              timeout: data.pageLoadTimeoutMs,
            });
          }).toPass({ timeout: data.loginTimeoutMs });
        } else {
          await this.scrollByWheel();
          await expect
            .poll(() => this.page.evaluate(() => window.scrollY), {
              timeout: data.pageLoadTimeoutMs,
            })
            .toBeGreaterThan(state.y);
        }
      }
      throw new Error(`Список не прокручен до конца за ${data.maxScrollSteps} шагов`);
    });
  }

  /**
   * Выполняет Preconditions: вход администратором, вкладка "APPS", выбрано приложение,
   * список версий которого не помещается на экране; эталонный порядок зафиксирован.
   */
  async prepareCase(): Promise<void> {
    this.collectListPages();
    await this.logIn();
    await this.openAppsTab();
    await this.selectApplication();
    const { names } = await this.readReferenceNames();
    const [firstName] = names;
    if (!firstName) throw new Error(`У приложения "${data.applicationName}" нет версий`);
    await this.waitFor(this.versionNames.first().filter({ hasText: firstName }));
    const state = await this.readScrollState();
    if (state.max <= 0 && state.count >= this.countTotal)
      throw new Error(`Список версий "${data.applicationName}" помещается на экране`);
  }

  /**
   * Сценарий AA-901312-001: прокрутка списка версий сохраняет порядок и уникальность записей.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkScrollKeepsOrder({
    appVersionsScrollPage: page,
    expectedResult,
  }: AppVersionsScrollFixtures): Promise<void> {
    // Шаг 1: прокрутить список от первой до последней записи.
    await page.scrollThroughList();
    // 1.1: в списке нет повторяющихся записей.
    const listedNames = (await page.versionNames.allInnerTexts()).map((name) => name.trim());
    await page.checkDeepEqual(
      findDuplicates(listedNames),
      [],
      'Повторяющиеся записи списка версий',
      data.expected.noDuplicates,
    );
    // 1.1: каждая запись появилась на экране один раз в порядке, отданном стендом вкладке.
    const reference = await page.readReferenceNames();
    await page.checkDeepEqual(
      reference.names.length,
      reference.countTotal,
      'Число записей во всех порциях, полученных вкладкой',
      data.expected.orderKept,
    );
    await page.checkDeepEqual(
      page.visitedNames,
      reference.names,
      'Порядок появления записей на экране',
      expectedResult,
    );
  }
}
