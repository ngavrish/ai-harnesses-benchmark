import { test, type Locator } from '@playwright/test';
import { SHARING_TO_TECHS as data } from '../testdata/sharingToTechs.w7.js';
import { SupportedVehiclesPage } from './SupportedVehiclesPage.w7.js';

type SharingToTechsFixtures = Parameters<
  Parameters<typeof import('../testdata/sharingToTechsFixtures.w7.js').test>[2]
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
    await this.click(this.sharingToTechsMenuItem);
    await test.step(`Дождаться страницы Sharing To Techs [путь=${data.routes.sharedByMe}]`, async () => {
      await this.page.waitForURL(new RegExp(`${data.routes.sharedByMe}(\\?|$)`), {
        timeout: data.loadTimeoutMs,
      });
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
}
