import { test, type Locator, type Page } from '@playwright/test';
import { SUPPORT_CCPA_LINK_OPENS as data } from '../testdata/supportCcpaLinkOpens.js';
import { AdminEmployeeMenuPage } from './AdminEmployeeMenuPage.js';

type SupportCcpaLinkOpensFixtures = Parameters<
  Parameters<typeof import('../testdata/supportCcpaLinkOpensFixtures.js').test>[2]
>[0];

/** Меню пользователя сотрудника поддержки и ссылка CCPA (кейс AA-901122-001). */
export class SupportCcpaLinkOpensPage extends AdminEmployeeMenuPage {
  /** Вкладка, открытая ссылкой CCPA; закрывается в Cleanup. */
  ccpaPage: Page | undefined;

  /**
   * Находит заголовок меню пользователя в правом верхнем углу.
   * @returns Локатор заголовка меню.
   */
  get userMenuHeader(): Locator {
    return this.page.locator('app-user-profile-dropdown .header');
  }

  /**
   * Находит раскрытый список меню пользователя (хост меню считается скрытым).
   * @returns Локатор списка меню.
   */
  get userMenuList(): Locator {
    return this.page.locator('app-user-profile-dropdown-menu .menu');
  }

  /**
   * Находит пункт меню "Do not Sell or Share My Personal Information…".
   * @returns Локатор ссылки CCPA.
   */
  get ccpaLink(): Locator {
    return this.userMenuList.locator('a.sell-and-share-link').filter({ hasText: data.linkText });
  }

  /**
   * Шаг 1: открывает меню пользователя в правом верхнем углу.
   */
  async openUserMenu(): Promise<void> {
    await this.click(this.userMenuHeader);
    await this.waitFor(this.ccpaLink);
  }

  /**
   * Шаг 2: выбирает пункт CCPA и запоминает открытую им вкладку.
   * @returns Вкладка, открытая ссылкой.
   */
  async openCcpaLink(): Promise<Page> {
    const pagePromise = this.page.context().waitForEvent('page', { timeout: data.pageTimeoutMs });
    await this.click(this.ccpaLink);
    const ccpaPage =
      await test.step(`Дождаться вкладки по ссылке [пункт=${data.linkText}]`, async () => {
        const opened = await pagePromise;
        await opened.waitForLoadState('domcontentloaded', { timeout: data.pageTimeoutMs });
        return opened;
      });
    this.ccpaPage = ccpaPage;
    return ccpaPage;
  }

  /**
   * Cleanup: возвращает на стартовую страницу. Новая вкладка без истории, поэтому "Назад"
   * в ней невозможен — вкладка CCPA закрывается, стартовая вкладка остаётся открытой.
   */
  async cleanUp(): Promise<void> {
    const ccpaPage = this.ccpaPage;
    if (!ccpaPage || ccpaPage.isClosed()) return;
    await test.step(`Закрыть вкладку CCPA [адрес=${ccpaPage.url()}]`, async () => {
      await ccpaPage.close();
    });
    this.ccpaPage = undefined;
  }

  /**
   * Сценарий AA-901122-001: ссылка CCPA из меню пользователя открывает страницу (2.1).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 2.1.
   */
  static async checkCcpaLinkOpensPage({
    supportCcpaLinkOpensPage: page,
    expectedResult,
  }: SupportCcpaLinkOpensFixtures): Promise<void> {
    // Шаг 1: открыть меню пользователя.
    await page.openUserMenu();
    // Шаг 2: выбрать "Do not Sell or Share My Personal Information and Limit the Use of Sensitive Information".
    const ccpaPage = await page.openCcpaLink();
    // 2.1: открывается страница /ccpa/DoNotSellMyPersonalInformation (точный путь, без учёта регистра не сравнивается).
    await page.checkUrl(
      ccpaPage,
      new URL(data.ccpaPath, data.baseUrl).toString(),
      {},
      expectedResult,
    );
  }
}
