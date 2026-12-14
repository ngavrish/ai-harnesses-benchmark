import { test, type Locator } from '@playwright/test';
import { WHATS_NEW as data, getTabExpectation } from '../testdata/whatsNew.js';
import { SupportedVehiclesPage } from './SupportedVehiclesPage.js';

type WhatsNewFixtures = Parameters<
  Parameters<typeof import('../testdata/whatsNewFixtures.js').test>[2]
>[0];

/** Окно "WHAT'S NEW" из бокового меню техника; вход и стартовая страница — как у SupportedVehiclesPage. */
export class WhatsNewPage extends SupportedVehiclesPage {
  /**
   * Находит кнопку открытия бокового меню.
   * @returns Локатор значка меню.
   */
  get sidebarToggle(): Locator {
    return this.page.locator('.hamburger');
  }

  /**
   * Находит открытое боковое меню.
   * @returns Локатор раскрытого меню.
   */
  get openSidebar(): Locator {
    return this.page.locator('.sidebar-wrapper .sidebar.sidebar--open');
  }

  /**
   * Находит ссылку "What's new" внизу бокового меню.
   * @returns Локатор ссылки.
   */
  get whatsNewLink(): Locator {
    return this.page.locator('.sidebar-footer app-whats-new-button .link');
  }

  /**
   * Находит содержимое окна "WHAT'S NEW" (хост окна Playwright считает скрытым).
   * @returns Локатор содержимого окна.
   */
  get modal(): Locator {
    return this.page.locator('app-whats-new-modal .app-modal__content');
  }

  /**
   * Находит заголовок окна.
   * @returns Локатор заголовка.
   */
  get modalTitle(): Locator {
    return this.modal.locator('app-modal-title .title');
  }

  /**
   * Находит вкладки окна.
   * @returns Локатор вкладок.
   */
  get modalTabs(): Locator {
    return this.modal.locator('app-routed-tab .tab');
  }

  /**
   * Находит крестик закрытия окна.
   * @returns Локатор крестика.
   */
  get closeButton(): Locator {
    return this.modal.locator('app-modal-close-button');
  }

  /**
   * Шаг 1: открывает боковое меню значком слева вверху.
   */
  async openSideMenu(): Promise<void> {
    await this.click(this.sidebarToggle);
    await this.waitFor(this.openSidebar);
  }

  /**
   * Шаг 2: выбирает "What's new" внизу бокового меню и ждёт окна.
   */
  async openWhatsNew(): Promise<void> {
    await this.click(this.whatsNewLink);
    await test.step(`Дождаться окна [окно=${data.modalTitle}]`, async () => {
      await this.modal.waitFor({ timeout: data.modalTimeoutMs });
    });
  }

  /**
   * Читает видимые названия вкладок окна по порядку.
   * @returns Названия вкладок.
   */
  async readTabNames(): Promise<string[]> {
    await this.waitFor(this.modalTabs.first());
    return test.step(`Прочитать вкладки окна [окно=${data.modalTitle}]`, async () =>
      (await this.modalTabs.allInnerTexts()).map((tab) => tab.trim()));
  }

  /**
   * Cleanup: закрывает окно "WHAT'S NEW" крестиком, если оно открыто.
   */
  async closeWhatsNew(): Promise<void> {
    if (!(await this.modal.isVisible())) return;
    await this.click(this.closeButton);
    await this.waitFor(this.page.locator('app-whats-new-modal'), 'detached');
  }

  /**
   * Сценарий AA-901130-001: боковое меню → "What's new" → окно с тремя вкладками.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkWhatsNewTabs({
    whatsNewPage: page,
    expectedResult,
  }: WhatsNewFixtures): Promise<void> {
    // Шаг 1: боковое меню.
    await page.openSideMenu();
    // Шаг 2: "What's new" внизу меню.
    await page.openWhatsNew();
    await page.checkVisibility(page.modal, data.expected.modalOpened);
    const title = await page.readVisibleText(page.modalTitle, 'заголовок окна');
    await page.checkEqual(title, data.modalTitle, 'Заголовок окна', data.expected.modalTitle);
    const tabs = await page.readTabNames();
    await page.checkEqual(tabs.length, data.tabs.length, 'Число вкладок', data.expected.tabCount);
    for (const tab of data.tabs) {
      await page.checkContains(tabs, tab, `Вкладка ${tab}`, getTabExpectation(tab));
    }
    await page.checkDeepEqual(tabs, data.tabs, 'Вкладки окна', expectedResult);
  }
}
