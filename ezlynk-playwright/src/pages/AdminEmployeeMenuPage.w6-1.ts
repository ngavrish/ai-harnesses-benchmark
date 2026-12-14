import { test, type Locator, type Page } from '@playwright/test';
import { ADMIN_EMPLOYEE_MENU as data } from '../testdata/adminEmployeeMenu.js';
import { WebPageObject } from './WebPageObject.w6-1.js';

type AdminEmployeeMenuFixtures = Parameters<
  Parameters<typeof import('../testdata/adminEmployeeMenuFixtures.w6-1.js').test>[2]
>[0];

/**
 * Собирает регулярное выражение для точного текста пункта меню.
 * @param text Подпись пункта.
 * @returns Регулярное выражение полного текста без учёта пробелов по краям.
 */
function buildExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}\\s*$`, 'u');
}

/** Главное (боковое) меню эмплои администратора. */
export class AdminEmployeeMenuPage extends WebPageObject {
  /**
   * Связывает страницу кейса с браузерной страницей эмплои администратора.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит кнопку-гамбургер, раскрывающую свёрнутое боковое меню.
   * @returns Локатор кнопки.
   */
  get hamburgerButton(): Locator {
    return this.page.locator('div.hamburger');
  }

  /**
   * Находит раскрытую кнопку-гамбургер.
   * @returns Локатор кнопки в состоянии "open".
   */
  get openHamburgerButton(): Locator {
    return this.page.locator('div.hamburger.open');
  }

  /**
   * Находит пункт главного меню по подписи.
   * @param name Подпись пункта.
   * @returns Локатор пункта меню.
   */
  getMenuItem(name: string): Locator {
    return this.page
      .locator('.sidebar-menu a.sidebar-item')
      .filter({ hasText: buildExactText(name) });
  }

  /**
   * Находит раскрывающуюся группу меню по подписи.
   * @param name Подпись группы.
   * @returns Локатор контейнера группы.
   */
  getMenuGroup(name: string): Locator {
    return this.page.locator('.sidebar-menu div.dropdown').filter({
      has: this.page.locator('a.dropdown-toggle.sidebar-item', { hasText: buildExactText(name) }),
    });
  }

  /**
   * Находит пункт внутри раскрытой группы меню.
   * @param group Подпись группы.
   * @param name Подпись пункта.
   * @returns Локатор пункта группы.
   */
  getMenuGroupItem(group: string, name: string): Locator {
    return this.getMenuGroup(group)
      .locator('.dropdown-menu a')
      .filter({ hasText: buildExactText(name) });
  }

  /**
   * Выполняет Preconditions: вход эмплои администратора и стартовая страница "Firmware Versions".
   */
  async prepareCase(): Promise<void> {
    const { baseUrl, email, password } = data.credentials;
    await test.step(`Открыть форму входа [учётная_запись=${data.accountEnvName}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться стартовой страницы [путь=${data.startPath}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.startPath), {
        timeout: data.loginTimeoutMs,
      });
    });
    await this.waitFor(this.hamburgerButton);
  }

  /**
   * Шаг 1: раскрывает свёрнутое боковое меню, чтобы просмотреть его разделы.
   */
  async openMainMenu(): Promise<void> {
    const isOpen =
      await test.step(`Прочитать состояние меню [локатор=${this.hamburgerButton}]`, () =>
        this.openHamburgerButton.count());
    if (isOpen === 0) await this.click(this.hamburgerButton);
    await this.waitFor(this.openHamburgerButton);
  }

  /**
   * Шаг 2: открывает группу меню.
   * @param name Подпись группы.
   */
  async openMenuGroup(name: string): Promise<void> {
    await this.click(this.getMenuGroup(name).locator('a.dropdown-toggle.sidebar-item'));
    await this.waitFor(this.getMenuGroup(name).and(this.page.locator('.open')));
  }

  /**
   * Сценарий AA-901353-001: разделы главного меню (1.1, 1.2, 1.3) и пункт группы "Settings" (2.1).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 2.1.
   */
  static async checkMenuSections({
    adminEmployeeMenuPage: page,
    expectedResult,
  }: AdminEmployeeMenuFixtures): Promise<void> {
    // Шаг 1: просмотреть разделы главного меню.
    await page.openMainMenu();
    // 1.1, 1.2, 1.3: в меню есть разделы "Firmware Versions", "Recovery Requests", "Support Logs".
    for (const section of data.menuSections)
      await page.checkVisibility(page.getMenuItem(section.name), section.expected);
    // Шаг 2: открыть группу "Settings".
    await page.openMenuGroup(data.settingsGroup);
    // 2.1: в группе "Settings" есть пункт "User Information".
    await page.checkVisibility(
      page.getMenuGroupItem(data.settingsGroup, data.settingsItem),
      expectedResult,
    );
  }
}
