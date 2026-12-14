import { test, type Locator, type Page } from '@playwright/test';
import { SUPPORT_VIEW_BALANCE_HISTORY as data } from '../testdata/supportViewBalanceHistory.js';
import { AdminEmployeeMenuPage } from './AdminEmployeeMenuPage.js';

type SupportViewBalanceHistoryFixtures = Parameters<
  Parameters<typeof import('../testdata/supportViewBalanceHistoryFixtures.js').test>[2]
>[0];

/**
 * Результаты глобального поиска сотрудника поддержки кейса AA-901362-001.
 * Preconditions: вход сотрудником поддержки (SUPPORT_EMAIL) и глобальный поиск техника
 * "Test Only Tech 1"; сценарий раскрывает раздел "Technician" и проверяет его кнопки;
 * Cleanup выходит из аккаунта (данные кейс не меняет).
 */
export class SupportViewBalanceHistoryPage extends AdminEmployeeMenuPage {
  /**
   * Связывает страницу кейса с браузерной страницей и Email техника.
   * @param page Браузерная страница теста.
   * @param technicianEmail Email техника "Test Only Tech 1".
   */
  constructor(
    page: Page,
    readonly technicianEmail: string,
  ) {
    super(page);
  }

  /**
   * Находит поле глобального поиска в верхней панели.
   * @returns Локатор поля.
   */
  get searchInput(): Locator {
    return this.page.locator('#searchFormInput');
  }

  /**
   * Находит значок поиска, раскрывающий свёрнутое поле поиска на узком экране.
   * @returns Локатор значка.
   */
  get searchIcon(): Locator {
    return this.page.getByRole('img', { name: 'Search icon' });
  }

  /**
   * Находит раздел "Technician" результатов глобального поиска.
   * @returns Локатор аккордеона раздела.
   */
  get technicianSection(): Locator {
    return this.page.locator('app-accordion.global-search-list__accordion').filter({
      has: this.page.locator('app-accordion-header h2', { hasText: data.texts.technicianSection }),
    });
  }

  /**
   * Находит заголовок раздела "Technician", раскрывающий аккордеон.
   * @returns Локатор заголовка.
   */
  get technicianHeader(): Locator {
    return this.technicianSection.locator('app-accordion-header');
  }

  /**
   * Находит содержимое раздела "Technician" (скрыто, пока аккордеон свёрнут).
   * @returns Локатор содержимого.
   */
  get technicianBody(): Locator {
    return this.technicianSection.locator('app-accordion-body > .content');
  }

  /**
   * Находит значение "Name" техника в разделе "Technician".
   * @returns Локатор значения.
   */
  get technicianNameValue(): Locator {
    return this.technicianSection
      .locator('app-pair')
      .filter({ has: this.page.locator('app-pair-key', { hasText: data.texts.name }) })
      .locator('app-pair-content');
  }

  /**
   * Находит кнопку "View balance history" раздела "Technician".
   * @returns Локатор кнопки.
   */
  get viewBalanceHistoryButton(): Locator {
    return this.technicianSection
      .locator('app-button-icon')
      .filter({ hasText: data.texts.viewBalanceHistory });
  }

  /**
   * Находит кнопки "Add tokens" раздела "Technician" (по textContent — подпись может быть скрыта стилями).
   * @returns Локатор кнопок.
   */
  get addTokensButtons(): Locator {
    return this.technicianSection
      .locator('app-button-icon, app-button, button, a')
      .filter({ hasText: data.texts.addTokens });
  }

  /**
   * Находит заголовок меню пользователя в шапке портала.
   * @returns Локатор заголовка меню.
   */
  get userMenuHeader(): Locator {
    return this.page.locator('app-user-profile-dropdown .header');
  }

  /**
   * Находит пункт "Log out" меню пользователя.
   * @returns Локатор пункта.
   */
  get logOutMenuItem(): Locator {
    return this.page
      .locator('app-user-profile-dropdown-menu .menu-list-item a')
      .filter({ hasText: data.texts.logOut });
  }

  /**
   * Preconditions: сотрудник поддержки входит в AA web и открывает результаты глобального поиска
   * техника "Test Only Tech 1" (по его Email).
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.openTechnicianResults();
  }

  /** Ищет техника кейса глобальным поиском и дожидается раздела "Technician" с его именем. */
  async openTechnicianResults(): Promise<void> {
    if (!(await this.searchInput.isVisible())) await this.click(this.searchIcon);
    await this.fill(this.searchInput, this.technicianEmail, { sensitive: true });
    await this.press(this.searchInput, 'Enter');
    await test.step(`Дождаться результатов поиска [путь=${data.routes.search}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.search), {
        timeout: data.pageLoadTimeoutMs,
      });
    });
    await test.step(`Дождаться раздела результатов [локатор=${this.technicianHeader}]`, async () => {
      await this.technicianHeader.waitFor({ timeout: data.pageLoadTimeoutMs });
    });
    // Найден именно техник "Test Only Tech 1" (текст доступен и в свёрнутом аккордеоне).
    await this.checkText(this.technicianNameValue, data.texts.technicianName);
  }

  /** Шаг 1: раскрывает раздел "Technician", если он свёрнут, и дожидается его содержимого. */
  async openTechnicianSection(): Promise<void> {
    if (!(await this.technicianBody.isVisible())) await this.click(this.technicianHeader);
    await this.waitFor(this.technicianBody);
    await this.waitFor(this.technicianNameValue);
  }

  /**
   * Cleanup: выходит из аккаунта через меню пользователя (данные кейс не меняет).
   * Сбой выхода не скрывает ошибку теста и записывается в аннотации.
   */
  async cleanUpCase(): Promise<void> {
    try {
      if (!new URL(this.page.url()).pathname.startsWith('/wp/')) return;
      await this.click(this.userMenuHeader);
      await this.click(this.logOutMenuItem);
      await test.step(`Дождаться страницы входа [путь=${data.routes.login}]`, async () => {
        await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.login), {
          timeout: data.pageLoadTimeoutMs,
        });
      });
    } catch (error) {
      test.info().annotations.push({
        type: 'cleanup-warning',
        description: `Выход из аккаунта не выполнен: ${String(error)}`,
      });
    }
  }

  /**
   * Сценарий AA-901362-001: в разделе "Technician" результатов поиска сотруднику поддержки
   * доступна кнопка "View balance history" (1.1), кнопки "Add tokens" нет (1.2).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 1.2.
   */
  static async checkViewBalanceHistoryOnly({
    supportViewBalanceHistoryPage: search,
    expectedResult,
  }: SupportViewBalanceHistoryFixtures): Promise<void> {
    // Шаг 1: открыть раздел "Technician" в результате поиска.
    await search.openTechnicianSection();
    await search.checkVisibility(search.viewBalanceHistoryButton, data.expected.viewBalanceHistory);
    await search.checkElementCount(search.addTokensButtons, 0, expectedResult);
  }
}
