import { test, type Locator, type Page, type Response } from '@playwright/test';
import { CONFIGURATION_ROW_CONTENT as data } from '../testdata/configurationRowContent.w8.js';
import { isRunName } from '../testdata/runData.js';
import { ConfigurationCreationPage } from './ConfigurationCreationPage.js';
import { SwitchCustomConfigPage } from './SwitchCustomConfigPage.js';

/**
 * Страница "Configurations" техника A: Preconditions создают свою Custom ECM-конфигурацию с меткой
 * прогона и открывают список, Cleanup удаляет её.
 */
export class ConfigurationRowContentPage extends ConfigurationCreationPage {
  /** Визард "Add configuration" и удаление конфигурации на той же странице техника A. */
  protected readonly configCreator: SwitchCustomConfigPage;
  /** Имя своей Custom ECM-конфигурации кейса. */
  readonly customConfigName: string;
  /** Идентификатор созданной Custom ECM-конфигурации (для Cleanup). */
  private customConfigId: number | undefined;
  /** Общее число конфигураций техника по ответу списка (граница догрузки). */
  protected totalCount = 0;

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param attempt Номер повтора и попытки теста; входит в имя своей конфигурации.
   * @param customConfigName Имя своей конфигурации с меткой прогона.
   */
  constructor(page: Page, attempt: number, customConfigName: string) {
    super(page);
    this.configCreator = new SwitchCustomConfigPage(page, attempt);
    this.customConfigName = customConfigName;
  }

  /**
   * Находит загруженные строки таблицы конфигураций.
   * @returns Локатор строк таблицы.
   */
  get rows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Находит строку таблицы конфигураций по точному имени.
   * @param name Имя конфигурации.
   * @returns Локатор строки.
   */
  findRow(name: string): Locator {
    return this.rows.filter({
      has: this.page.locator('.name-cell-title', { hasText: data.buildExactPattern(name) }),
    });
  }

  /**
   * Подписывается на ответ GET списка конфигураций с заданным смещением.
   * @param skip Смещение страницы списка.
   * @returns Ожидание ответа; подписка создаётся сразу.
   */
  trackConfigurationsPage(skip: number): Promise<Response> {
    return this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === data.api.configurations &&
          Number(url.searchParams.get('skip') ?? '0') === skip
        );
      },
      { timeout: data.loadTimeoutMs },
    );
  }

  /**
   * Выполняет Preconditions: вход техником A, создание своей Custom ECM-конфигурации и открытие
   * списка "Configurations" с запоминанием общего числа конфигураций.
   */
  override async prepareCase(): Promise<void> {
    const customers = this.trackListResponse(data.api.customers);
    await this.logIn();
    await this.waitForListLoaded(data.api.customers, customers);
    await this.configCreator.createCustomConfig('ECM', 'custom', this.customConfigName);
    this.customConfigId = this.configCreator.getConfigId('ECM');
    const firstPage = this.trackConfigurationsPage(0);
    await this.openRoute(data.routes.configurations);
    await this.waitForListLoaded(data.api.configurations, firstPage);
    const body = (await (await firstPage).json()) as { countTotal: number };
    this.totalCount = body.countTotal;
    await this.checkTitle(this.page, data.pageTitle);
  }

  /**
   * Догружает список прокруткой, пока строка с именем не появится или не загрузятся все записи.
   * @param name Имя конфигурации.
   * @returns Локатор строки.
   */
  async scrollToConfiguration(name: string): Promise<Locator> {
    const row = this.findRow(name);
    await test.step(`Прокрутить список до конфигурации [имя=${name}]`, async () => {
      let loaded = await this.rows.count();
      while ((await row.count()) === 0 && loaded < this.totalCount) {
        const nextPage = this.trackConfigurationsPage(loaded);
        await this.rows.last().scrollIntoViewIfNeeded();
        await nextPage;
        await this.rows.nth(loaded).waitFor({ timeout: data.loadTimeoutMs });
        loaded = await this.rows.count();
      }
      await row.first().scrollIntoViewIfNeeded();
    });
    return row;
  }

  /**
   * Cleanup: удаляет свою Custom ECM-конфигурацию кейса (только имя с меткой прогона).
   */
  async deleteCustomConfig(): Promise<void> {
    const id = this.customConfigId;
    if (id === undefined || !isRunName(this.customConfigName)) return;
    await this.configCreator.deleteConfig(id);
    this.customConfigId = undefined;
  }
}
