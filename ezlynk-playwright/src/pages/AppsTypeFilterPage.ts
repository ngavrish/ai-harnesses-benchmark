import { test, type Locator, type Page } from '@playwright/test';
import { APPS_TYPE_FILTER as data } from '../testdata/appsTypeFilter.js';
import { WebPageObject } from './WebPageObject.js';

type AppsTypeFilterFixtures = Parameters<
  Parameters<typeof import('../testdata/appsTypeFilterFixtures.js').test>[2]
>[0];

/** Ответ списка версий вкладки "APPS". */
type AppVersionList = {
  countTotal: number;
  records: { versionNumber: { versionName: string; versionCode: number } }[];
};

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
 * Строит регулярное выражение полного текста пункта без учёта пробелов по краям.
 * @param text Текст пункта.
 * @returns Выражение, совпадающее только с этим текстом.
 */
function buildExactTextPattern(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/** Вкладка "APPS" раздела "EZ LYNK Display" > "Software Versions": фильтр по типу приложения. */
export class AppsTypeFilterPage extends WebPageObject {
  /** Версии другого приложения, показанные до шага 1. */
  private otherNames: string[] = [];

  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит текущее значение выпадающего списка приложений ("Software type").
   * @returns Локатор текущего значения списка.
   */
  get applicationDropdown(): Locator {
    return this.page.locator('app-table-filter-dropdown app-dropdown-match');
  }

  /**
   * Находит пункты выпадающего списка приложений.
   * @returns Локатор пунктов списка.
   */
  get applicationOptions(): Locator {
    return this.page.locator('app-table-filter-dropdown app-dropdown-item');
  }

  /**
   * Находит имена версий в строках списка.
   * @returns Локатор колонки с именем версии.
   */
  get versionNames(): Locator {
    return this.page.locator('app-table-body app-table-body-row .name');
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
   * Открывает вкладку "APPS" без параметров адреса: вкладка сама подставляет приложение фильтра.
   * @returns Адрес запроса первой порции списка версий.
   */
  async openAppsTab(): Promise<URL> {
    const { baseUrl } = data.adminCredentials;
    const firstPage = await this.waitForFirstPage(() =>
      test.step(`Открыть вкладку APPS [путь=${data.routes.apps}]`, () =>
        this.page.goto(new URL(data.routes.apps, baseUrl).href, { timeout: data.loginTimeoutMs })),
    );
    await this.waitFor(this.applicationDropdown);
    return firstPage;
  }

  /**
   * Выбирает приложение в выпадающем списке вкладки.
   * @param name Название приложения.
   * @returns Адрес запроса первой порции списка версий приложения.
   */
  async selectApplication(name: string): Promise<URL> {
    await this.click(this.applicationDropdown);
    const option = this.applicationOptions.filter({ hasText: buildExactTextPattern(name) });
    return this.waitForFirstPage(() => this.click(option));
  }

  /**
   * Читает все версии приложения одним запросом в той же сортировке, что и вкладка.
   * @param firstPage Адрес запроса первой порции списка.
   * @returns Имена версий в порядке сервера.
   */
  readReferenceNames(firstPage: URL): Promise<string[]> {
    const applicationId = firstPage.searchParams.get('applicationId');
    return test.step(`Прочитать версии приложения [applicationId=${applicationId}]`, async () => {
      const { countTotal } = await this.requestVersionList(firstPage, 1);
      return mapVersionNames(await this.requestVersionList(firstPage, Math.max(countTotal, 1)));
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
   * Ждёт, пока список покажет первую порцию версий приложения, и читает имена строк.
   * @param shownNames Версии, которые должна показать первая порция.
   * @returns Имена версий в строках списка.
   */
  async readShownNames(shownNames: string[]): Promise<string[]> {
    const [firstName] = shownNames;
    if (!firstName) throw new Error('У приложения нет версий');
    await this.waitFor(
      this.versionNames.first().filter({ hasText: buildExactTextPattern(firstName) }),
    );
    await this.checkElementCount(this.versionNames, shownNames.length);
    return (await this.versionNames.allInnerTexts()).map((name) => name.trim());
  }

  /**
   * Вычисляет версии первой порции списка по эталону и размеру порции вкладки.
   * @param firstPage Адрес запроса первой порции списка.
   * @param names Все версии приложения в порядке сервера.
   * @returns Версии, которые вкладка показывает до прокрутки.
   */
  selectFirstPageNames(firstPage: URL, names: string[]): string[] {
    return names.slice(0, Number(firstPage.searchParams.get('take')));
  }

  /**
   * Выполняет Preconditions: вход администратором, вкладка "APPS" показывает версии другого
   * приложения; у него есть версии (Test Data кейса).
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openAppsTab();
    const otherPage = await this.selectApplication(data.otherApplicationName);
    this.otherNames = await this.readReferenceNames(otherPage);
    if (this.otherNames.length === 0)
      throw new Error(`У приложения "${data.otherApplicationName}" нет версий`);
    await this.readShownNames(this.selectFirstPageNames(otherPage, this.otherNames));
  }

  /**
   * Cleanup: сбрасывает фильтр — открывает вкладку без параметров и возвращает выбор
   * приложения по умолчанию "EZ LYNK ELD", если выбрано другое.
   */
  async resetApplicationFilter(): Promise<void> {
    await this.openAppsTab();
    const selected = (await this.applicationDropdown.innerText()).trim();
    if (selected !== data.applicationName) await this.selectApplication(data.applicationName);
  }

  /**
   * Сценарий AA-901314-001: выбор "EZ LYNK ELD" оставляет только его версии; сброс фильтра.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFilterByApplication({
    appsTypeFilterPage: page,
    expectedResult,
  }: AppsTypeFilterFixtures): Promise<void> {
    // Шаг 1: выбрать "EZ LYNK ELD" в выпадающем списке "Software type".
    const selectedPage = await page.selectApplication(data.applicationName);
    const selectedNames = await page.readReferenceNames(selectedPage);
    const shownNames = page.selectFirstPageNames(selectedPage, selectedNames);
    const listed = await page.readShownNames(shownNames);
    await page.checkText(
      page.applicationDropdown,
      buildExactTextPattern(data.applicationName),
      data.expected.selectedApplication,
    );
    await page.checkDeepEqual(
      listed.filter((name) => page.otherNames.includes(name) && !selectedNames.includes(name)),
      [],
      `Версии "${data.otherApplicationName}" в списке`,
      data.expected.otherVersionsHidden,
    );
    await page.checkDeepEqual(
      listed,
      shownNames,
      `Версии в списке`,
      data.expected.onlySelectedVersions,
    );

    // Шаг 2: сбросить фильтр — кнопки сброса нет, открыть вкладку без параметра приложения.
    const resetPage = await test.step(`Очистить фильтр приложения [путь=${data.routes.apps}]`, () =>
      page.openAppsTab());
    const options = (await page.applicationOptions.allTextContents()).map((name) => name.trim());
    await page.checkDeepEqual(
      options.filter((name) => data.allApplicationsOption.test(name)),
      [],
      'Пункты «все приложения» в списке выбора',
      data.expected.noAllOption,
    );
    await page.checkDeepEqual(
      [data.applicationName, data.otherApplicationName].filter((name) => !options.includes(name)),
      [],
      'Приложения, которых нет в списке выбора',
      data.expected.bothApplicationsOffered,
    );
    await page.checkEqual(
      resetPage.searchParams.get('applicationId'),
      selectedPage.searchParams.get('applicationId'),
      'Приложение фильтра после сброса',
      data.expected.filterAfterReset,
    );
    const listedAfterReset = await page.readShownNames(shownNames);
    await page.checkDeepEqual(
      listedAfterReset,
      shownNames,
      'Версии в списке после сброса',
      expectedResult,
    );
  }
}
