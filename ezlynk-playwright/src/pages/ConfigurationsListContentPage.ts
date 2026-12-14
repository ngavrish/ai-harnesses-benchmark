import { test, type Locator, type Page, type Response } from '@playwright/test';
import {
  CONFIGURATIONS_LIST_CONTENT as data,
  type ExpectedConfiguration,
} from '../testdata/configurationsListContent.js';
import { isRunName } from '../testdata/runData.js';
import { ConfigurationCreationPage } from './ConfigurationCreationPage.js';
import { SwitchCustomConfigPage } from './SwitchCustomConfigPage.js';

type ConfigurationsListContentFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationsListContentFixtures.js').test>[2]
>[0];

/**
 * Страница "Configurations" техника A (AA-900622-001): переход из бокового меню и строки списка
 * конфигураций; Preconditions создают свою Custom ECM-конфигурацию, Cleanup удаляет её.
 */
export class ConfigurationsListContentPage extends ConfigurationCreationPage {
  /** Визард "Add configuration" и удаление конфигурации на той же странице техника A. */
  private readonly configCreator: SwitchCustomConfigPage;
  /** Имя своей Custom ECM-конфигурации кейса. */
  readonly customConfigName: string;
  /** Идентификатор созданной Custom ECM-конфигурации (для Cleanup). */
  private customConfigId: number | undefined;
  /** Общее число конфигураций техника по ответу списка (граница догрузки). */
  private totalCount = 0;

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param attempt Номер повтора и попытки теста; входит в имя своей конфигурации.
   */
  constructor(page: Page, attempt: number) {
    super(page);
    this.configCreator = new SwitchCustomConfigPage(page, attempt);
    this.customConfigName = data.buildCustomConfigName(attempt);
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
   * Находит имя конфигурации в строке.
   * @param row Строка таблицы.
   * @returns Локатор имени.
   */
  getRowName(row: Locator): Locator {
    return row.locator('.name-cell-title');
  }

  /**
   * Находит бейдж типа конфигурации в строке (столбец "Type").
   * @param row Строка таблицы.
   * @returns Локатор бейджа типа.
   */
  getRowType(row: Locator): Locator {
    return row.locator('.type-cell app-badge');
  }

  /**
   * Находит бейдж модуля конфигурации в строке (столбец "Module").
   * @param row Строка таблицы.
   * @returns Локатор бейджа модуля.
   */
  getRowModule(row: Locator): Locator {
    return row.locator('.module-cell app-badge');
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
   * Выполняет Preconditions: вход техником A ("Access now" → "Customers"), создание своей
   * Custom ECM-конфигурации и возврат на стартовую страницу "Customers".
   */
  override async prepareCase(): Promise<void> {
    const customers = this.trackLoginCustomers();
    await this.logIn();
    await this.waitForListLoaded(data.api.customers, customers);
    await this.configCreator.createCustomConfig('ECM', 'custom', this.customConfigName);
    this.customConfigId = this.configCreator.getConfigId('ECM');
    const startPage = this.trackLoginCustomers();
    await this.openRoute(data.routes.customers);
    await this.waitForListLoaded(data.api.customers, startPage);
    await this.waitFor(this.configurationsMenuLink);
  }

  /**
   * Шаг 1: открывает "Configurations" в боковом меню и запоминает общее число конфигураций.
   */
  async openConfigurationsFromMenu(): Promise<void> {
    const firstPage = this.trackConfigurationsPage(0);
    await this.click(this.configurationsMenuLink);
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
    });
    return row;
  }

  /**
   * Проверяет пункт 1.1 для одной конфигурации: строка в списке, её тип и модуль.
   * @param expectedRow Ожидаемая строка.
   * @param expectedResult Текст шага проверки с номером пункта.
   */
  async checkConfigurationRow(
    expectedRow: ExpectedConfiguration,
    expectedResult: string,
  ): Promise<void> {
    const row = await this.scrollToConfiguration(expectedRow.name);
    await this.checkElementCount(row, 1, expectedResult);
    await this.checkVisibility(this.getRowName(row), expectedResult);
    await this.checkText(
      this.getRowType(row),
      data.buildExactPattern(expectedRow.type),
      expectedResult,
    );
    await this.checkText(
      this.getRowModule(row),
      data.buildExactPattern(expectedRow.module),
      expectedResult,
    );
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

  /**
   * Сценарий AA-900622-001: "Configurations" в боковом меню показывает default-конфигурации и
   * custom/extended-конфигурации активного техника (1.1).
   * @param fixtures Стартовая страница "Customers" техника A и текст пункта 1.1.
   */
  static async checkConfigurationsListContent({
    configurationsListContentPage: page,
    expectedResult,
  }: ConfigurationsListContentFixtures): Promise<void> {
    // Шаг 1: открыть "Configurations" в боковом меню.
    await page.openConfigurationsFromMenu();
    const [defaultEcm, defaultTcm, custom, extended] = data.buildExpectedRows(
      page.customConfigName,
    );
    if (!defaultEcm || !defaultTcm || !custom || !extended)
      throw new Error('Не заданы ожидаемые конфигурации кейса');
    // 1.1: default-конфигурации ECM и TCM.
    await page.checkConfigurationRow(defaultEcm, data.buildRowStep(defaultEcm));
    await page.checkConfigurationRow(defaultTcm, data.buildRowStep(defaultTcm));
    // 1.1: custom-конфигурация активного техника.
    await page.checkConfigurationRow(custom, data.buildRowStep(custom));
    // 1.1: extended-конфигурация активного техника.
    await page.checkConfigurationRow(extended, data.buildRowStep(extended));
    await page.checkVisibility(page.findRow(extended.name), expectedResult);
  }
}
