import { test, type Locator } from '@playwright/test';
import { CONFIGURATION_DELETE_UNUSED as data } from '../testdata/configurationDeleteUnused.w7.js';
import { ConfigurationFiltersPage } from './ConfigurationFiltersPage.w7.js';

type ConfigurationDeleteUnusedFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationDeleteUnusedFixtures.w7.js').test>[2]
>[0];

/**
 * Страница своей custom ECM-конфигурации техника A, которую не используют ECU-профили, шары и копии:
 * меню 3dot, окно подтверждения удаления и список "Configurations" (кейс AA-900665-001).
 * Preconditions — вход техником A и своя конфигурация с меткой прогона, созданная визардом
 * "Add configuration"; Cleanup — удалить через UI по id только её, если сценарий её не удалил.
 */
export class ConfigurationDeleteUnusedPage extends ConfigurationFiltersPage {
  /** Идентификатор конфигурации этого прогона (из URL её страницы после "Create"), пока она не удалена. */
  private caseConfigId: number | undefined;

  /**
   * Возвращает идентификатор конфигурации кейса.
   * @returns Идентификатор конфигурации, созданной этим прогоном.
   */
  get configId(): number {
    if (this.caseConfigId === undefined) throw new Error('Конфигурация кейса не создана');
    return this.caseConfigId;
  }

  /**
   * Находит кнопку с иконкой 3dot на странице конфигурации.
   * @returns Локатор кнопки меню.
   */
  get configMenuButton(): Locator {
    return this.page.locator('app-context-menu .dropdown-icon').first();
  }

  /**
   * Находит опцию "Delete" открытого дропдауна.
   * @returns Локатор пункта меню.
   */
  get deleteMenuItem(): Locator {
    return this.page
      .locator('app-context-menu-item')
      .filter({ hasText: data.buildExactPattern(data.menu.delete) });
  }

  /**
   * Находит окно подтверждения удаления конфигурации.
   * @returns Локатор окна.
   */
  get deleteModal(): Locator {
    return this.page.locator('app-delete-modal');
  }

  /**
   * Находит заголовок окна подтверждения удаления.
   * @returns Локатор заголовка.
   */
  get deleteModalTitle(): Locator {
    return this.deleteModal.locator('app-modal-title .title');
  }

  /**
   * Находит кнопку "Delete" окна подтверждения удаления.
   * @returns Локатор кнопки.
   */
  get deleteConfirmButton(): Locator {
    return this.deleteModal
      .locator('app-button')
      .filter({ hasText: data.buildExactPattern(data.deleteModal.confirm) });
  }

  /**
   * Находит пункт "Configurations" бокового меню.
   * @returns Локатор ссылки бокового меню.
   */
  get configurationsSidebarLink(): Locator {
    return this.page.locator(`a.sidebar-item[href="${data.routes.configurations}"]`);
  }

  /**
   * Находит строку конфигурации кейса в списке "Configurations" по точному имени.
   * @returns Локатор строки.
   */
  get caseConfigRow(): Locator {
    return this.configRows.filter({
      has: this.page.locator('.name-cell-title', {
        hasText: data.buildExactPattern(data.configName),
      }),
    });
  }

  /**
   * Открывает страницу конфигурации кейса и дожидается кнопки 3dot.
   */
  async openCaseConfigPage(): Promise<void> {
    const loaded = this.startSlowApiWait('GET', data.api.buildConfig(this.configId));
    await this.openRoute(data.routes.buildConfigInfo(this.configId));
    await loaded();
    await this.waitFor(this.visibleSpinner, 'hidden');
    await this.waitFor(this.configMenuButton);
  }

  /**
   * Выполняет Preconditions: вход техником A, своя custom ECM-конфигурация из sample_config.csv,
   * стартовая страница — страница этой конфигурации. Id берётся из URL страницы, на которую
   * стенд переходит после "Create".
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await this.createOwnCustomEcmConfig(data.configName);
    const id = Number(/\/ecuMapConfigs\/(\d+)\//.exec(new URL(this.page.url()).pathname)?.[1]);
    await this.checkEqual(Number.isInteger(id) && id > 0, true, `id конфигурации в URL ${id}`);
    this.caseConfigId = id;
    await this.openCaseConfigPage();
  }

  /**
   * Подтверждает удаление кнопкой "Delete", дожидается ответа стенда на запрос приложения,
   * закрытия окна и перехода стенда на список "Configurations".
   * @returns Признак успешного ответа стенда на удаление.
   */
  async submitDelete(): Promise<boolean> {
    const id = this.configId;
    const deleted = this.startSlowApiWait('DELETE', data.api.buildConfig(id));
    await this.click(this.deleteConfirmButton);
    const response = await deleted();
    if (response.ok()) this.caseConfigId = undefined;
    await this.waitFor(this.deleteModal, 'detached');
    await test.step(`Дождаться перехода на список [путь=${data.routes.configurations}]`, () =>
      this.page.waitForURL((url) => url.pathname === data.routes.configurations, {
        timeout: data.slowResponseTimeoutMs,
      }));
    return response.ok();
  }

  /**
   * Открывает "Configurations" в боковом меню и дожидается загруженного списка. После удаления стенд
   * сам переходит на список, и на том же маршруте пункт меню список заново не запрашивает, поэтому
   * ожидается маршрут списка и его строки, а не ответ API.
   */
  async openConfigurationsFromSidebar(): Promise<void> {
    await this.click(this.configurationsSidebarLink);
    await test.step(`Дождаться страницы списка [путь=${data.routes.configurations}]`, () =>
      this.page.waitForURL((url) => url.pathname === data.routes.configurations, {
        timeout: data.slowResponseTimeoutMs,
      }));
    await this.waitFor(this.visibleSpinner, 'hidden');
    await this.waitFor(this.configRows.first());
  }

  /**
   * Cleanup кейса: удаляет через UI по id конфигурацию этого прогона, если сценарий её не удалил.
   */
  async cleanUpDeleteCase(): Promise<void> {
    if (this.caseConfigId === undefined) return;
    await this.deleteOwnConfigById(this.caseConfigId);
    this.caseConfigId = undefined;
  }

  /**
   * Сценарий AA-900665-001: 3dot → "Delete" → подтверждение; конфигурация удалена и отсутствует
   * в списке "Configurations".
   * @param fixtures Стартовая страница конфигурации кейса и текст пункта 4.1.
   */
  static async checkDeleteUnusedConfig({
    configurationDeleteUnusedPage: page,
    expectedResult,
  }: ConfigurationDeleteUnusedFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: кнопка с иконкой 3dot.
    await page.click(page.configMenuButton);
    await page.checkVisibility(page.deleteMenuItem, expected.menu);

    // Шаг 2: опция "Delete".
    await page.click(page.deleteMenuItem);
    await page.checkVisibility(page.deleteModalTitle, expected.confirmation);
    await page.checkText(page.deleteModalTitle, data.deleteModal.title, expected.confirmation);

    // Шаг 3: подтверждение удаления.
    const isDeleted = await page.submitDelete();
    await page.checkEqual(isDeleted, true, 'стенд удалил конфигурацию', expected.deleted);
    await page.checkElementCount(page.deleteModal, 0, expected.deleted);

    // Шаг 4: "Configurations" в боковом меню, поиск конфигурации кейса в списке.
    await page.openConfigurationsFromSidebar();
    await page.checkElementCount(page.caseConfigRow, 0, expectedResult);
  }
}
