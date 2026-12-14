import { test, type Locator, type Page } from '@playwright/test';
import { GLOBAL_SEARCH_EXPAND as data } from '../testdata/globalSearchExpand.js';
import { WebPageObject } from './WebPageObject.w5-1.js';

type GlobalSearchExpandFixtures = Parameters<
  Parameters<typeof import('../testdata/globalSearchExpandFixtures.w5-1.js').test>[2]
>[0];

/** Глобальный поиск в верхней панели портала техника: иконка, поле ввода и крестик закрытия. */
export class GlobalSearchExpandPage extends WebPageObject {
  /**
   * Связывает страницу кейса с браузерной страницей техника.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит контрол глобального поиска верхней панели (иконка, поле и крестик).
   * @returns Локатор контрола.
   */
  get searchGroup(): Locator {
    return this.page.locator('.main-navbar-right-item.global-search .search-group');
  }

  /**
   * Находит раскрытый контрол глобального поиска.
   * @returns Локатор контрола в открытом состоянии.
   */
  get focusedSearchGroup(): Locator {
    return this.page.locator('.main-navbar-right-item.global-search .search-group.focused');
  }

  /**
   * Находит иконку поиска; клик по центру контейнера поле не открывает.
   * @returns Локатор иконки.
   */
  get searchIcon(): Locator {
    return this.searchGroup.locator('.container-icon img');
  }

  /**
   * Находит крестик закрытия поля поиска.
   * @returns Локатор крестика.
   */
  get closeIcon(): Locator {
    return this.searchGroup.locator('img.close-search-icon');
  }

  /**
   * Находит заголовок страницы "Customers" ("N Customers").
   * @returns Локатор заголовка.
   */
  get customersTitle(): Locator {
    return this.page
      .locator('.top-bar-container__title')
      .filter({ hasText: data.texts.customersTitle });
  }

  /**
   * Находит глобальный спиннер загрузки, пока он виден.
   * @returns Локатор видимого спиннера.
   */
  get visibleSpinner(): Locator {
    return this.page.locator('.loading-spinner-container-new:visible').first();
  }

  /**
   * Выполняет вход техником A и выбирает портал техника ("Access now"), если открылся выбор портала.
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.credentials;
    await test.step(`Открыть форму входа [учётная_запись=${'TECH_A_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: data.texts.logIn }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.loginTimeoutMs });
    });
    if (!this.page.url().includes(data.routes.onboarding)) return;
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitFor(this.page.locator('a[href*="play.google.com"]').first());
    await this.click(this.page.getByText(data.texts.accessNow, { exact: true }).first());
  }

  /**
   * Выполняет Preconditions: вход техником A, стартовая страница "Customers" загружена.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await test.step(`Дождаться страницы "Customers" [путь=${data.routes.customers}]`, async () => {
      await this.page.waitForURL((url) => url.pathname === data.routes.customers, {
        timeout: data.loginTimeoutMs,
      });
      // До загрузки данных пользователя body держит класс global-loading, спиннер перехватывает клики.
      await this.page
        .locator('body.global-loading')
        .waitFor({ state: 'detached', timeout: data.loginTimeoutMs });
      await this.customersTitle.waitFor({ timeout: data.loginTimeoutMs });
      await this.visibleSpinner.waitFor({ state: 'detached', timeout: data.loginTimeoutMs });
      await this.searchIcon.waitFor({ timeout: data.loginTimeoutMs });
    });
  }

  /**
   * Дожидается окончания анимаций контрола поиска и читает его ширину.
   * @returns Ширина контрола поиска, px (округлена).
   */
  async readSearchWidth(): Promise<number> {
    return test.step(`Прочитать ширину контрола после анимации [локатор=${this.searchGroup}]`, () =>
      this.searchGroup.evaluate(async (element) => {
        await Promise.all(element.getAnimations({ subtree: true }).map((a) => a.finished));
        return Math.round(element.getBoundingClientRect().width);
      }));
  }

  /**
   * Сценарий AA-900997-001: иконка поиска раскрывает контрол, крестик его закрывает.
   * @param fixtures Подготовленная страница "Customers" и текст ожидаемого результата 2.1.
   */
  static async checkGlobalSearchExpandClose({
    globalSearchExpandPage: page,
    expectedResult,
  }: GlobalSearchExpandFixtures): Promise<void> {
    const collapsedWidth = await page.readSearchWidth();
    // Шаг 1: нажать иконку поиска в верхней панели.
    await page.click(page.searchIcon);
    await page.checkClass(page.searchGroup, data.focusedClass);
    // 1.1: контрол поиска визуально расширяется.
    await page.checkMinimum(
      await page.readSearchWidth(),
      collapsedWidth + data.minExpansionPx,
      'Ширина раскрытого контрола поиска, px',
      data.expected.expanded,
    );
    // Шаг 2: закрыть поле поиска крестиком.
    await page.click(page.closeIcon);
    await page.checkElementCount(page.focusedSearchGroup, 0);
    // 2.1: контрол поиска закрывается — ширина возвращается к свёрнутой.
    await page.checkEqual(
      await page.readSearchWidth(),
      collapsedWidth,
      'Ширина закрытого контрола поиска, px',
      expectedResult,
    );
  }
}
