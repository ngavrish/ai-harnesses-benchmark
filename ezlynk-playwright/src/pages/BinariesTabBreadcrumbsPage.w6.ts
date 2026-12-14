import { expect, test, type Locator } from '@playwright/test';
import { BINARIES_TAB_BREADCRUMBS as data } from '../testdata/binariesTabBreadcrumbs.w6.js';
import { EcuProfileBreadcrumbsPage } from './EcuProfileBreadcrumbsPage.js';

type BinariesBreadcrumbsFixtures = Parameters<
  Parameters<typeof import('../testdata/binariesTabBreadcrumbsFixtures.w6.js').test>[2]
>[0];

/** Вкладка "BINARIES & CONFIGURATIONS" ECU-профиля: возврат по хлебным крошкам к профилю, Cal ID и списку. */
export class BinariesTabBreadcrumbsPage extends EcuProfileBreadcrumbsPage {
  /**
   * Находит последний элемент хлебных крошек (имя текущей страницы).
   * @returns Локатор последней крошки.
   */
  get lastCrumb(): Locator {
    return this.page.locator('app-breadcrumbs [test-id="breadcrumb_item_last"]');
  }

  /**
   * Находит последнюю крошку, если она является ссылкой (с адресом перехода).
   * @returns Локатор последней крошки с атрибутом href.
   */
  get lastCrumbLink(): Locator {
    return this.page.locator('app-breadcrumbs [test-id="breadcrumb_item_last"][href]');
  }

  /**
   * Находит все строки таблицы текущей папки.
   * @returns Локатор строк таблицы.
   */
  get tableRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
  }

  /**
   * Находит видимое название ECU-профиля в строке таблицы папки.
   * @param name Название профиля.
   * @returns Локатор ссылки-названия профиля.
   */
  getProfileNameLink(name: string): Locator {
    return this.page
      .locator('app-table-body-row[test-id^="ecu_profile_id_"] .profile-name-link')
      .filter({ hasText: new RegExp(`^\\s*${name}\\s*$`), visible: true });
  }

  /**
   * Прокручивает таблицу корня Cal ID, пока бесконечная прокрутка не отрисует строку профиля.
   * @param name Название профиля.
   */
  async scrollToProfileName(name: string): Promise<void> {
    const profileName = this.getProfileNameLink(name);
    await this.tableRows.first().waitFor({ timeout: data.revealTimeoutMs });
    await test.step(`Прокрутить корень Cal ID до строки профиля [профиль=${name}]`, () =>
      expect(async () => {
        if ((await profileName.count()) === 0) {
          await this.tableRows.last().scrollIntoViewIfNeeded();
          await this.page.mouse.wheel(0, data.wheelStepPx);
        }
        await expect(profileName.first()).toBeVisible({ timeout: data.rowWaitMs });
      }).toPass({ timeout: data.revealTimeoutMs }));
    await profileName.first().scrollIntoViewIfNeeded();
  }

  /**
   * Выполняет Preconditions: вход техником A, открытие public-папки Cal ID, профиля "AAT-REAL ECMTCM public"
   * и его вкладки "BINARIES & CONFIGURATIONS".
   */
  async prepareBinariesTabCase(): Promise<void> {
    await this.logIn();
    await this.openRoute(data.routes.publicFolder);
    await this.waitForPath(data.routes.publicFolder, (path) => path === data.routes.publicFolder);
    await this.scrollToProfileName(data.profileName);
    await this.openProfile(data.profileName);
    await this.openProfileTab(data.filesTab);
  }

  /**
   * Сценарий AA-900344-001: крошки вкладки "BINARIES & CONFIGURATIONS" — имя профиля, Cal ID и
   * "Public ECU Profiles".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkBinariesTabBreadcrumbs({
    binariesBreadcrumbsPage: page,
    expectedResult,
  }: BinariesBreadcrumbsFixtures): Promise<void> {
    const filesUrl = new RegExp(`/profile/\\d+${data.filesTab}(\\?|$)`);

    // Шаг 1: имя ECU-профиля в хлебных крошках.
    await page.checkText(page.lastCrumb, data.profileName, data.expected.infoTab);
    await page.click(page.lastCrumb);
    await page.checkElementCount(page.lastCrumbLink, 0, data.expected.infoTab);
    await page.checkUrl(page.page, filesUrl, {}, data.expected.infoTab);
    await page.checkText(page.activeTab, data.filesTabText, data.expected.infoTab);
    await page.checkText(page.lastCrumb, data.profileName, data.expected.infoTab);

    // Шаг 2: вкладка "BINARIES & CONFIGURATIONS" этого профиля.
    await page.openProfileTab(data.filesTab);

    // Шаг 3: Cal ID в хлебных крошках.
    await page.click(page.getCrumbLink(2));
    await page.waitForPath(data.routes.publicFolder, (path) => path === data.routes.publicFolder);
    await page.checkUrl(
      page.page,
      new RegExp(`${data.routes.publicFolder}(\\?|$)`),
      {},
      data.expected.calIdRoot,
    );
    await page.checkCrumbs([data.publicRootCrumb, data.calId], data.expected.calIdRoot);

    // Шаг 4: профиль в корневой папке Cal ID и его вкладка "BINARIES & CONFIGURATIONS".
    await page.scrollToProfileName(data.profileName);
    await page.openProfile(data.profileName);
    await page.openProfileTab(data.filesTab);
    await page.checkUrl(page.page, filesUrl);

    // Шаг 5: "Public ECU Profiles" в хлебных крошках.
    await page.openTab(page.getCrumbLink(1), 'public');
    await page.checkUrl(
      page.page,
      new RegExp(`${data.routes.public}(\\?|$)`),
      {},
      data.expected.publicTab,
    );
    await page.checkAttribute(
      page.activeTab,
      'href',
      data.routes.public,
      {},
      data.expected.publicTab,
    );
    await page.checkText(page.activeTab, data.publicTabText, expectedResult);
  }
}
