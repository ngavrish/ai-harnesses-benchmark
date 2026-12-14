import { test, type Locator, type Page, type Response } from '@playwright/test';
import {
  CONFIGURATION_ROW_CONTENT as data,
  type ExpectedConfigurationRow,
} from '../testdata/configurationRowContent.js';
import { isRunName } from '../testdata/runData.js';
import { ConfigurationCreationPage } from './ConfigurationCreationPage.js';
import { SwitchCustomConfigPage } from './SwitchCustomConfigPage.js';

type ConfigurationRowContentFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationRowContentFixtures.js').test>[2]
>[0];

/**
 * Страница "Configurations" техника A (AA-900624-001): строки конфигураций с именем, Cal ID, типом и
 * модулем; Preconditions создают свою Custom ECM-конфигурацию, Cleanup удаляет её.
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
   * @param customConfigName Имя своей конфигурации с меткой прогона; по умолчанию — имя кейса AA-900624.
   */
  constructor(
    page: Page,
    attempt: number,
    customConfigName: string = data.buildCustomConfigName(attempt),
  ) {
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
   * Находит ячейки заголовка таблицы конфигураций.
   * @returns Локатор ячеек заголовка.
   */
  get headerCells(): Locator {
    return this.page.locator('app-table-header-cell');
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
   * Находит ячейку строки в столбце с заданным заголовком.
   * @param row Строка таблицы.
   * @param column Текст заголовка столбца.
   * @returns Локатор ячейки.
   */
  async findColumnCell(row: Locator, column: string): Promise<Locator> {
    const headers = await this.headerCells.allInnerTexts();
    const index = headers.findIndex((header) => data.buildExactPattern(column).test(header));
    if (index < 0) throw new Error(`В таблице нет столбца "${column}"`);
    return row.locator('app-table-body-cell').nth(index);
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
   * стартовой страницы "Configurations" с запоминанием общего числа конфигураций.
   */
  override async prepareCase(): Promise<void> {
    const customers = this.trackLoginCustomers();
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
   * Шаг 1: догружает список прокруткой, пока строка с именем не появится или не загрузятся все записи.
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
   * Проверяет пункты 1.1–1.3 для строки конфигурации и возвращает ячейку модуля для пункта 1.4.
   * @param expectedRow Ожидаемая строка.
   * @returns Ячейка столбца "Module" строки.
   */
  async checkConfigurationRowHead(expectedRow: ExpectedConfigurationRow): Promise<Locator> {
    const row = await this.scrollToConfiguration(expectedRow.name);
    const nameCell = await this.findColumnCell(row, data.columns.name);
    const name = nameCell.locator('.name-cell-title');
    await this.checkText(
      name,
      data.buildExactPattern(expectedRow.name),
      data.buildRowStep('name', expectedRow),
    );
    await this.checkText(
      name.locator('xpath=following-sibling::*[1][contains(@class, "name-cell-cal-ids")]'),
      data.buildCalIdListPattern(expectedRow.calId),
      data.buildRowStep('calIds', expectedRow),
    );
    const typeCell = await this.findColumnCell(row, data.columns.type);
    await this.checkText(
      typeCell.locator('app-badge'),
      data.buildExactPattern(expectedRow.type),
      data.buildRowStep('type', expectedRow),
    );
    return (await this.findColumnCell(row, data.columns.module)).locator('app-badge');
  }

  /**
   * Проверяет пункты 1.1–1.4 для строки конфигурации.
   * @param expectedRow Ожидаемая строка.
   */
  async checkConfigurationRow(expectedRow: ExpectedConfigurationRow): Promise<void> {
    const moduleBadge = await this.checkConfigurationRowHead(expectedRow);
    await this.checkText(
      moduleBadge,
      data.buildExactPattern(expectedRow.module),
      data.buildRowStep('module', expectedRow),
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
   * Сценарий AA-900624-001: строки конфигураций кейса показывают имя (1.1), Cal ID под именем (1.2),
   * тип (1.3) и модуль (1.4).
   * @param fixtures Стартовая страница "Configurations" техника A и текст пункта 1.4.
   */
  static async checkConfigurationRowContent({
    configurationRowContentPage: page,
    expectedResult,
  }: ConfigurationRowContentFixtures): Promise<void> {
    const [custom, extended, defaultEcm, defaultTcm] = data.buildExpectedRows(
      page.customConfigName,
    );
    if (!custom || !extended || !defaultEcm || !defaultTcm)
      throw new Error('Не заданы ожидаемые конфигурации кейса');
    // Шаг 1: просмотреть строки конфигураций; 1.1–1.4 для каждой.
    await page.checkConfigurationRow(custom);
    await page.checkConfigurationRow(extended);
    await page.checkConfigurationRow(defaultEcm);
    const tcmModule = await page.checkConfigurationRowHead(defaultTcm);
    // 1.4: модуль "TCM" последней конфигурации кейса.
    await page.checkText(tcmModule, data.buildExactPattern(defaultTcm.module), expectedResult);
  }
}
