import { test, type Locator, type Page } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { GLOBAL_SEARCH_CONFIGURATION_RESULT as data } from '../testdata/globalSearchConfigurationResult.js';
import { GLOBAL_SEARCH_EXPAND as expandData } from '../testdata/globalSearchExpand.js';
import { isRunName } from '../testdata/runData.js';
import { GlobalSearchEcuProfileResultPage } from './GlobalSearchEcuProfileResultPage.w5.js';
import { SwitchCustomConfigPage } from './SwitchCustomConfigPage.w5.js';

type GlobalSearchConfigurationResultFixtures = Parameters<
  Parameters<typeof import('../testdata/globalSearchConfigurationResultFixtures.w5.js').test>[2]
>[0];

/**
 * Результаты глобального поиска техника A: запись конфигурации и переход на страницу конфигурации.
 * Preconditions — своя Custom ECM конфигурация кейса (визард "Add configuration") и страница "Customers";
 * Cleanup — очистка и закрытие поиска, удаление своей конфигурации.
 */
export class GlobalSearchConfigurationResultPage extends GlobalSearchEcuProfileResultPage {
  /** Визард "Add configuration" и удаление конфигурации в той же сессии техника A. */
  protected readonly configs: SwitchCustomConfigPage;
  /** Имя своей конфигурации кейса с номером повтора и меткой прогона. */
  readonly configName: string;
  /** Идентификатор созданной конфигурации. */
  protected createdId: number | undefined;

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param repeatIndex Номер повтора теста.
   * @param configName Имя своей конфигурации кейса (по умолчанию — имя кейса AA-901010).
   */
  constructor(page: Page, repeatIndex: number, configName = data.buildConfigName(repeatIndex)) {
    super(page);
    this.configs = new SwitchCustomConfigPage(page, repeatIndex);
    this.configName = configName;
  }

  /**
   * Возвращает идентификатор созданной конфигурации кейса.
   * @returns Идентификатор конфигурации.
   */
  get configId(): number {
    if (this.createdId === undefined) throw new Error('Конфигурация кейса не создана');
    return this.createdId;
  }

  /**
   * Находит запись результатов, имя в которой точно совпадает с конфигурацией кейса.
   * @returns Локатор строки результата.
   */
  get configRow(): Locator {
    const name = this.configName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return this.page.locator('app-global-search-list app-table-body-row').filter({
      has: this.page.locator('a.main-link').filter({ hasText: new RegExp(`^\\s*${name}\\s*$`) }),
    });
  }

  /**
   * Находит ссылку с именем конфигурации в столбце "Details" найденной записи.
   * @returns Локатор ссылки.
   */
  get configLink(): Locator {
    return this.configRow.locator('a.main-link');
  }

  /**
   * Находит значение столбца "Result" в записи конфигурации.
   * @returns Локатор метки типа результата.
   */
  get configRowType(): Locator {
    return this.configRow.locator('app-table-body-cell').first().locator('.main-info');
  }

  /**
   * Открывает стартовую страницу "Customers" и дожидается её загрузки.
   */
  async openCustomersPage(): Promise<void> {
    await this.configs.openRoute(expandData.routes.customers);
    await test.step(`Дождаться страницы "Customers" [путь=${expandData.routes.customers}]`, async () => {
      await this.page
        .locator('body.global-loading')
        .waitFor({ state: 'detached', timeout: expandData.loginTimeoutMs });
      await this.customersTitle.waitFor({ timeout: expandData.loginTimeoutMs });
      await this.visibleSpinner.waitFor({ state: 'detached', timeout: expandData.loginTimeoutMs });
      await this.searchIcon.waitFor({ timeout: expandData.loginTimeoutMs });
    });
  }

  /**
   * Удаляет конфигурации кейса этого прогона и повтора (по точному имени с меткой прогона).
   */
  async deleteCaseConfigs(): Promise<void> {
    if (!this.page.url().startsWith('http')) return;
    const leftovers = (await this.configs.readConfigs()).filter(
      (item) => item.name === this.configName && isRunName(item.name),
    );
    for (const config of leftovers) await this.configs.deleteConfig(config.id);
  }

  /**
   * Выполняет Preconditions: вход техником A, своя Custom ECM конфигурация кейса, страница "Customers".
   */
  async prepareConfigurationCase(): Promise<void> {
    await this.prepareCase();
    await this.deleteCaseConfigs();
    await this.configs.createCustomConfig('ECM', 'custom', this.configName);
    this.createdId = this.configs.getConfigId('ECM');
    await this.openCustomersPage();
  }

  /**
   * Выполняет Cleanup: очищает и закрывает поиск крестиком, удаляет свою конфигурацию.
   */
  async cleanUpConfigurationCase(): Promise<void> {
    await cleanUpAll([() => this.clearSearch(), () => this.deleteCaseConfigs()]);
  }

  /**
   * Сценарий AA-901010-001: запись конфигурации в результатах поиска и переход по имени на её страницу.
   * @param fixtures Подготовленная страница "Customers" и текст ожидаемого результата 2.1.
   */
  static async checkConfigurationSearchResult({
    globalSearchConfigurationResultPage: page,
    expectedResult,
  }: GlobalSearchConfigurationResultFixtures): Promise<void> {
    // Шаг 1: нажать иконку поиска и ввести "AAT-REAL Custom ECM".
    await page.click(page.searchIcon);
    await page.fill(page.searchInput, data.query);
    // 1.1: столбцы "Result"/"Details"; в записи конфигурации "Configuration" и имя "AAT-REAL Custom ECM …".
    await page.checkVisibility(
      [
        page.getColumnHeader(data.texts.resultColumn),
        page.getColumnHeader(data.texts.detailsColumn),
      ],
      data.expected.searchRow,
    );
    await page.checkText(page.configRowType, data.texts.resultType, data.expected.searchRow);
    await page.checkTextContains(page.configLink, data.query, data.expected.searchRow);
    await page.checkText(page.configLink, page.configName, data.expected.searchRow);
    // Шаг 2: нажать имя конфигурации в найденной записи.
    await page.click(page.configLink);
    // 2.1: открывается страница этой конфигурации.
    await page.checkUrl(
      page.page,
      data.buildConfigPageUrl(page.configId),
      {},
      data.expected.configPage,
    );
    await page.checkTitle(
      page.page,
      data.configPageTitle,
      'заголовок вкладки',
      data.expected.configPage,
    );
    await page.checkText(page.breadcrumbLast, page.configName, expectedResult);
  }
}
