import { test, type Locator, type Response } from '@playwright/test';
import { CONFIGURATION_ECU_PROFILES_COUNTER as data } from '../testdata/configurationEcuProfilesCounter.js';
import { ConfigurationCreationPage } from './ConfigurationCreationPage.js';

type ConfigurationEcuProfilesCounterFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationEcuProfilesCounterFixtures.js').test>[2]
>[0];

/** Ответ порции списка стенда: общее число записей. */
interface ListPage {
  countTotal: number;
}

/**
 * Страница default-конфигурации "Ford 2011-2012 6.7L PK/CC - Engine_081423" техника A (AA-900644-001):
 * счётчик вкладки "ECU PROFILES (N)" и полный список профилей техника на конфигурации. Данные не меняются.
 */
export class ConfigurationEcuProfilesCounterPage extends ConfigurationCreationPage {
  /** Идентификатор открытой конфигурации из адреса страницы. */
  private configId = '';

  /**
   * Находит строки текущей таблицы (список "Configurations" или список вкладки "ECU PROFILES").
   * @returns Локатор строк.
   */
  get tableRows(): Locator {
    return this.page.locator(data.selectors.row);
  }

  /**
   * Находит вкладку "ECU PROFILES" страницы конфигурации.
   * @returns Локатор вкладки.
   */
  get ecuProfilesTab(): Locator {
    return this.page.locator(data.selectors.tab).filter({ hasText: data.tabs.ecuProfiles });
  }

  /**
   * Подписывается на ответ GET порции списка с заданным смещением.
   * @param pathname Путь API списка.
   * @param skip Смещение порции.
   * @returns Ожидание ответа; подписка создаётся сразу.
   */
  trackListPage(pathname: string, skip: number): Promise<Response> {
    return this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === pathname &&
          Number(url.searchParams.get('skip') ?? '0') === skip
        );
      },
      { timeout: data.loadTimeoutMs },
    );
  }

  /**
   * Читает общее число записей из ответа порции списка.
   * @param pending Ожидание ответа порции.
   * @returns Значение countTotal.
   */
  async readCountTotal(pending: Promise<Response>): Promise<number> {
    const response = await pending;
    if (!response.ok()) throw new Error(`GET ${response.url()}: HTTP ${response.status()}`);
    return ((await response.json()) as ListPage).countTotal;
  }

  /**
   * Прокручивает ленивый список, пока не загружены все записи или не найдена нужная строка.
   * @param pathname Путь API списка.
   * @param countTotal Общее число записей по первой порции.
   * @param target Строка, после появления которой прокрутка прекращается; без неё — до конца списка.
   */
  async scrollList(pathname: string, countTotal: number, target?: Locator): Promise<void> {
    await test.step(`Прокрутить список [api=${pathname}, всего=${countTotal}]`, async () => {
      let total = countTotal;
      let loaded = await this.tableRows.count();
      while (loaded < total && (!target || (await target.count()) === 0)) {
        const nextPage = this.trackListPage(pathname, loaded);
        await this.tableRows.last().scrollIntoViewIfNeeded();
        total = await this.readCountTotal(nextPage);
        if (loaded < total) {
          await this.tableRows.nth(loaded).waitFor({ timeout: data.loadTimeoutMs });
        }
        loaded = await this.tableRows.count();
      }
    });
  }

  /**
   * Выполняет Preconditions: вход техником A, список "Configurations" и открытие страницы конфигурации кейса.
   */
  async prepareCounterCase(): Promise<void> {
    const firstPage = this.trackListPage(data.api.configurations, 0);
    await this.prepareCase();
    const total = await this.readCountTotal(firstPage);
    const row = this.tableRows.filter({
      has: this.page.locator(data.selectors.configName, {
        hasText: data.buildExactPattern(data.configurationName),
      }),
    });
    await this.scrollList(data.api.configurations, total, row);
    await this.click(row.first().locator(data.selectors.configName));
    await test.step(`Дождаться страницы конфигурации [имя=${data.configurationName}]`, () =>
      this.page.waitForURL(data.configPageUrl));
    await this.waitFor(
      this.page
        .locator(data.selectors.lastCrumb)
        .filter({ hasText: data.buildExactPattern(data.configurationName) }),
    );
  }

  /**
   * Шаг 1: открывает вкладку "ECU PROFILES" (при повторном снимке — перезагружает её) и догружает весь
   * список профилей техника на конфигурации.
   * @param reload Перезагрузить уже открытую вкладку.
   */
  async openEcuProfilesList(reload: boolean): Promise<void> {
    if (!this.configId) {
      const match = /\/ecuMapConfigs\/(\d+)/.exec(this.page.url());
      if (!match?.[1])
        throw new Error(`В адресе ${this.page.url()} нет идентификатора конфигурации`);
      this.configId = match[1];
    }
    const api = data.buildEcuProfilesApi(this.configId);
    const firstPage = this.trackListPage(api, 0);
    if (reload) {
      await test.step(`Открыть вкладку заново [адрес=${this.page.url()}]`, async () => {
        await this.page.reload({ timeout: data.loadTimeoutMs });
      });
    } else {
      await this.click(this.ecuProfilesTab);
    }
    await test.step(`Дождаться вкладки ECU PROFILES [адрес=${data.ecuProfilesUrl.source}]`, () =>
      this.page.waitForURL(data.ecuProfilesUrl));
    const total = await this.readCountTotal(firstPage);
    if (total > 0) await this.waitFor(this.tableRows.first());
    await this.scrollList(api, total);
  }

  /**
   * Читает число N из названия вкладки "ECU PROFILES (N)" (дожидается появления числа).
   * @returns Число N.
   */
  async readTabCounter(): Promise<number> {
    const tab = this.ecuProfilesTab.filter({ hasText: data.tabs.counter });
    await this.waitFor(tab);
    return test.step(`Прочитать счётчик вкладки [локатор=${tab}]`, async () => {
      const match = data.tabs.counter.exec(await tab.innerText());
      if (!match?.[1]) throw new Error('В названии вкладки "ECU PROFILES" нет числа');
      return Number(match[1]);
    });
  }

  /**
   * Снимает пару "счётчик вкладки — загруженный список": до заданного числа попыток, если параллельный
   * прогон изменил профили на конфигурации между чтениями.
   * @returns Счётчик N последнего снимка.
   */
  async snapshotEcuProfiles(): Promise<number> {
    let counter = -1;
    for (let attempt = 1; attempt <= data.snapshotAttempts; attempt += 1) {
      await this.openEcuProfilesList(attempt > 1);
      counter = await this.readTabCounter();
      if ((await this.tableRows.count()) === counter) break;
    }
    return counter;
  }

  /**
   * Сценарий AA-900644-001: число в названии вкладки "ECU PROFILES (N)" равно количеству профилей техника,
   * использующих конфигурацию (1.1).
   * @param fixtures Открытая страница конфигурации кейса и текст пункта 1.1.
   */
  static async checkEcuProfilesCounter({
    configurationEcuProfilesCounterPage: page,
    expectedResult,
  }: ConfigurationEcuProfilesCounterFixtures): Promise<void> {
    // Шаг 1: сравнить N из "ECU PROFILES (N)" с количеством профилей техника на конфигурации.
    const counter = await page.snapshotEcuProfiles();
    // 1.1: N равно количеству профилей техника в полном списке вкладки.
    await page.checkElementCount(page.tableRows, counter, expectedResult);
  }
}
