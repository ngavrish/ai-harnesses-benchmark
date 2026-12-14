import { expect, test, type Locator, type Page } from '@playwright/test';
import { APP_VERSIONS_SCROLL as data } from '../testdata/appVersionsScroll.js';
import { WebPageObject } from './WebPageObject.js';

type AppVersionsScrollFixtures = Parameters<
  Parameters<typeof import('../testdata/appVersionsScrollFixtures.js').test>[2]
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
 * Находит повторяющиеся имена в списке.
 * @param names Имена строк списка.
 * @returns Имена, встретившиеся повторно.
 */
function findDuplicates(names: string[]): string[] {
  return names.filter((name, index) => names.indexOf(name) !== index);
}

/** Вкладка "APPS" раздела "EZ LYNK Display" > "Software Versions": прокрутка списка версий. */
export class AppVersionsScrollPage extends WebPageObject {
  /** Эталонный порядок версий приложения на сервере. */
  private referenceNames: string[] = [];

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
   * @returns Адрес запроса первой порции.
   */
  async waitForFirstPage(action: () => Promise<unknown>): Promise<URL> {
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
    return new URL((await list).url());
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
   * @returns Адрес запроса первой порции списка версий приложения.
   */
  async selectApplication(): Promise<URL> {
    await this.click(this.applicationDropdown);
    return this.waitForFirstPage(() => this.click(this.applicationOption));
  }

  /**
   * Читает весь список версий приложения одним запросом в той же сортировке, что и вкладка.
   * @param firstPage Адрес запроса первой порции списка.
   * @returns Имена версий в порядке сервера.
   */
  readReferenceNames(firstPage: URL): Promise<string[]> {
    return test.step(`Прочитать эталонный порядок версий [api=${data.api.list}]`, async () => {
      const firstTake = Number(firstPage.searchParams.get('take'));
      const { countTotal } = await this.requestVersionList(firstPage, firstTake);
      return mapVersionNames(await this.requestVersionList(firstPage, countTotal));
    });
  }

  /**
   * Запрашивает список версий в сессии администратора с заданным размером порции.
   * @param firstPage Адрес запроса первой порции списка.
   * @param take Сколько записей запросить.
   * @returns Ответ списка версий.
   */
  async requestVersionList(firstPage: URL, take: number): Promise<AppVersionList> {
    const url = new URL(firstPage);
    url.searchParams.set('take', String(take));
    const response = await this.page.request.get(url.href);
    if (!response.ok()) throw new Error(`Список версий не прочитан: ${response.status()}`);
    return (await response.json()) as AppVersionList;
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
    const total = this.referenceNames.length;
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
    await this.logIn();
    await this.openAppsTab();
    const firstPage = await this.selectApplication();
    this.referenceNames = await this.readReferenceNames(firstPage);
    const [firstName] = this.referenceNames;
    if (!firstName) throw new Error(`У приложения "${data.applicationName}" нет версий`);
    await this.waitFor(this.versionNames.first().filter({ hasText: firstName }));
    const state = await this.readScrollState();
    if (state.max <= 0 && state.count >= this.referenceNames.length)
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
    // 1.1: каждая запись появилась на экране один раз в эталонном порядке.
    await page.checkDeepEqual(
      page.visitedNames,
      page.referenceNames,
      'Порядок появления записей на экране',
      expectedResult,
    );
  }
}
