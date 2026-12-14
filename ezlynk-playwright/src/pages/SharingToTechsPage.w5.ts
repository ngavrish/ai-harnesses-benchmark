import { test, type Locator } from '@playwright/test';
import { SHARED_WITH_ME as withMe } from '../testdata/sharedWithMe.js';
import { SHARING_TO_TECHS as data } from '../testdata/sharingToTechs.js';
import { SupportedVehiclesPage } from './SupportedVehiclesPage.w5-1.js';

type SharingToTechsFixtures = Parameters<
  Parameters<typeof import('../testdata/sharingToTechsFixtures.w5.js').test>[2]
>[0];

/** Страница "Sharing To Techs" техника A: активная вкладка и кнопка "New share". */
export class SharingToTechsPage extends SupportedVehiclesPage {
  /**
   * Находит пункт "Sharing To Techs" бокового меню.
   * @returns Локатор ссылки на страницу.
   */
  get sharingToTechsMenuItem(): Locator {
    return this.page
      .locator(`.sidebar-menu a.sidebar-item[href="${data.routes.sharedByMe}"]`)
      .filter({ hasText: data.menuItem });
  }

  /**
   * Находит активную вкладку страницы шар.
   * @returns Локатор активной вкладки.
   */
  get activeSharingTab(): Locator {
    return this.page.locator('app-routed-tab .tab.active');
  }

  /**
   * Находит кнопку "New share" вкладки "SHARED BY ME".
   * @returns Локатор кнопки.
   */
  get newShareButton(): Locator {
    return this.page
      .locator('.new-share-button app-button-icon')
      .filter({ hasText: data.newShareButtonText });
  }

  /**
   * Открывает "Sharing To Techs" через боковое меню и ждёт активной вкладки.
   */
  async openSharingToTechs(): Promise<void> {
    // Ожидание ответа списка "SHARED BY ME" ставится до клика, чтобы не пропустить быстрый ответ.
    const listLoaded = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname === data.api.sharedByMe,
      { timeout: data.loadTimeoutMs },
    );
    await this.click(this.sharingToTechsMenuItem);
    await test.step(`Дождаться страницы Sharing To Techs [путь=${data.routes.sharedByMe}]`, async () => {
      await this.page.waitForURL(new RegExp(`${data.routes.sharedByMe}(\\?|$)`), {
        timeout: data.loadTimeoutMs,
      });
      await listLoaded;
      await this.activeSharingTab.waitFor({ timeout: data.loadTimeoutMs });
      await this.visibleSpinner.waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Сценарий AA-900833-001: "Sharing To Techs" в боковом меню → вкладка "SHARED BY ME" и кнопка "New share".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkSharedByMeTab({
    sharingToTechsPage: page,
    expectedResult,
  }: SharingToTechsFixtures): Promise<void> {
    // Шаг 1: Sharing To Techs в боковом меню.
    await page.openSharingToTechs();
    // Верхний регистр названия задаёт CSS, поэтому текст DOM сравнивается без учёта регистра.
    await page.checkText(
      page.activeSharingTab,
      new RegExp(`^\\s*${data.sharedByMeTab}\\s*$`, 'i'),
      expectedResult,
    );
    await page.checkVisibility(page.newShareButton, expectedResult);
  }

  /**
   * Находит вкладку "SHARED WITH ME".
   * @returns Локатор ссылки вкладки.
   */
  get sharedWithMeTab(): Locator {
    return this.page.locator(`app-routed-tab .tab[href="${withMe.routes.sharedWithMe}"]`);
  }

  /**
   * Находит любые кнопки "New share" на странице, без привязки к обёртке вкладки "SHARED BY ME".
   * @returns Локатор кнопок.
   */
  get anyNewShareButton(): Locator {
    return this.page
      .locator('app-button-icon, app-button, button')
      .filter({ hasText: new RegExp(`^\\s*${withMe.newShareButtonText}\\s*$`, 'i') });
  }

  /**
   * Открывает вкладку "SHARED WITH ME" и ждёт загрузки её списка.
   */
  async openSharedWithMeTab(): Promise<void> {
    // Ожидание ответа списка ставится до клика, чтобы не пропустить быстрый ответ.
    const listLoaded = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname === withMe.api.sharedWithMe,
      { timeout: withMe.loadTimeoutMs },
    );
    await this.click(this.sharedWithMeTab);
    await test.step(`Дождаться вкладки SHARED WITH ME [путь=${withMe.routes.sharedWithMe}]`, async () => {
      await this.page.waitForURL(new RegExp(`${withMe.routes.sharedWithMe}(\\?|$)`), {
        timeout: withMe.loadTimeoutMs,
      });
      await listLoaded;
      await this.visibleSpinner.waitFor({ state: 'detached', timeout: withMe.loadTimeoutMs });
    });
  }

  /**
   * Сценарий AA-900834-001: вкладка "SHARED WITH ME" открыта, кнопки "New share" нет.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkSharedWithMeTab({
    sharingToTechsPage: page,
    expectedResult,
  }: SharingToTechsFixtures): Promise<void> {
    // Preconditions: стартовая страница — "Sharing To Techs" из бокового меню.
    await page.openSharingToTechs();
    // Шаг 1: открыть вкладку "SHARED WITH ME".
    await page.openSharedWithMeTab();
    // 1.1: верхний регистр названия задаёт CSS, поэтому текст DOM сравнивается без учёта регистра.
    await page.checkText(
      page.activeSharingTab,
      new RegExp(`^\\s*${withMe.sharedWithMeTab}\\s*$`, 'i'),
      expectedResult,
    );
    await page.checkElementCount(page.anyNewShareButton, 0, expectedResult);
  }
}
