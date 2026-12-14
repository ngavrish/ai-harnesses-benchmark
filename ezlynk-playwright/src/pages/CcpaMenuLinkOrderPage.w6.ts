import { test, type Locator } from '@playwright/test';
import { CCPA_MENU_LINK_ORDER as data } from '../testdata/ccpaMenuLinkOrder.js';
import { AdminEmployeeMenuPage } from './AdminEmployeeMenuPage.w6-1.js';

type CcpaMenuLinkOrderFixtures = Parameters<
  Parameters<typeof import('../testdata/ccpaMenuLinkOrderFixtures.w6.js').test>[2]
>[0];

/**
 * Меню пользователя сотрудника поддержки кейса AA-901119-001.
 * Preconditions (вход SUPPORT_EMAIL, стартовая страница) наследуются от AdminEmployeeMenuPage;
 * Cleanup закрывает меню пользователя.
 */
export class CcpaMenuLinkOrderPage extends AdminEmployeeMenuPage {
  /**
   * Находит заголовок меню пользователя в правом верхнем углу.
   * @returns Локатор заголовка.
   */
  get userMenuHeader(): Locator {
    return this.page.locator('app-user-profile-dropdown .header');
  }

  /**
   * Находит раскрывающийся список меню пользователя.
   * @returns Локатор списка (хост-элемент меню Playwright считает скрытым).
   */
  get userMenu(): Locator {
    return this.page.locator('app-user-profile-dropdown-menu .menu');
  }

  /**
   * Находит пункт меню пользователя по точному тексту ссылки.
   * @param text Текст ссылки.
   * @returns Локатор пункта списка.
   */
  getMenuLinkItem(text: string): Locator {
    return this.userMenu.locator('li.menu-list-item').filter({
      has: this.page.locator(':scope > a', { hasText: this.buildExactText(text) }),
    });
  }

  /**
   * Находит ссылку пункта, следующего в меню сразу за "Privacy Policy".
   * @returns Локатор ссылки.
   */
  get linkAfterPrivacyPolicy(): Locator {
    return this.getMenuLinkItem(data.texts.privacyPolicy).locator(
      'xpath=following-sibling::li[contains(@class, "menu-list-item")][1]/a',
    );
  }

  /**
   * Собирает регулярное выражение для точного текста ссылки.
   * @param text Текст ссылки.
   * @returns Регулярное выражение полного текста без учёта пробелов по краям.
   */
  buildExactText(text: string): RegExp {
    return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}\\s*$`, 'u');
  }

  /**
   * Выполняет Preconditions: вход сотрудником поддержки и стартовая страница.
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.waitFor(this.userMenuHeader);
  }

  /** Шаг 1: открывает меню пользователя в правом верхнем углу. */
  async openUserMenu(): Promise<void> {
    await this.click(this.userMenuHeader);
    await this.waitFor(this.userMenu);
  }

  /**
   * Cleanup: закрывает меню пользователя, если оно открыто.
   * Сбой не скрывает ошибку теста и записывается в аннотации.
   */
  async closeUserMenu(): Promise<void> {
    try {
      if (!(await this.userMenu.isVisible())) return;
      await this.click(this.userMenuHeader);
      await this.waitFor(this.userMenu, 'hidden');
    } catch (error) {
      test.info().annotations.push({
        type: 'cleanup-warning',
        description: `Меню пользователя не закрыто: ${String(error)}`,
      });
    }
  }

  /**
   * Читает положение пункта меню на экране.
   * @param item Локатор пункта.
   * @returns Верхняя и нижняя границы пункта в CSS-пикселях.
   */
  async readItemBounds(item: Locator): Promise<{ top: number; bottom: number }> {
    return test.step(`Прочитать положение пункта меню [локатор=${item}]`, async () => {
      const box = await item.boundingBox();
      if (!box) throw new Error(`Пункт меню не отображается: ${item}`);
      return { top: Math.round(box.y), bottom: Math.round(box.y + box.height) };
    });
  }

  /**
   * Сценарий AA-901119-001: в меню пользователя ссылка CCPA находится под "Privacy Policy" (1.1).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 1.1.
   */
  static async checkCcpaLinkBelowPrivacyPolicy({
    ccpaMenuLinkOrderPage: menu,
    expectedResult,
  }: CcpaMenuLinkOrderFixtures): Promise<void> {
    // Шаг 1: открыть меню пользователя.
    await menu.openUserMenu();
    const privacyItem = menu.getMenuLinkItem(data.texts.privacyPolicy);
    const ccpaItem = menu.getMenuLinkItem(data.texts.ccpaLink);
    await menu.checkVisibility([privacyItem, ccpaItem]);
    const privacy = await menu.readItemBounds(privacyItem);
    const ccpa = await menu.readItemBounds(ccpaItem);
    // 1.1: ссылка CCPA на экране ниже "Privacy Policy" и идёт в меню сразу за ней.
    await menu.checkMinimum(ccpa.top, privacy.bottom, '1.1 верх ссылки CCPA под Privacy Policy');
    await menu.checkText(
      menu.linkAfterPrivacyPolicy,
      menu.buildExactText(data.texts.ccpaLink),
      expectedResult,
    );
  }
}
