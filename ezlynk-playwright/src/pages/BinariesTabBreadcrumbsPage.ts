import { expect, test, type Locator } from '@playwright/test';
import { BINARIES_TAB_BREADCRUMBS as data } from '../testdata/binariesTabBreadcrumbs.js';
import { EcuProfileBreadcrumbsPage } from './EcuProfileBreadcrumbsPage.js';

type BinariesTabBreadcrumbsFixtures = Parameters<
  Parameters<typeof import('../testdata/binariesTabBreadcrumbsFixtures.js').test>[2]
>[0];

/**
 * Вкладка "BINARIES & CONFIGURATIONS" ECU-профиля "AAT-REAL ECMTCM public" и переходы по её хлебным
 * крошкам к профилю, к корневой папке Cal ID и к вкладке PUBLIC страницы "ECU Profiles".
 */
export class BinariesTabBreadcrumbsPage extends EcuProfileBreadcrumbsPage {
  private resolvedProfileId: number | undefined;

  /**
   * Возвращает идентификатор профиля "AAT-REAL ECMTCM public", найденный при подготовке.
   * @returns Идентификатор профиля.
   */
  get profileId(): number {
    if (this.resolvedProfileId === undefined)
      throw new Error(`Нет профиля ${data.profileName} в PUBLIC ${data.calId}`);
    return this.resolvedProfileId;
  }

  /**
   * Находит последний элемент хлебных крошек (имя профиля).
   * @returns Локатор последнего элемента крошек.
   */
  get lastCrumb(): Locator {
    return this.page.locator('app-breadcrumbs [test-id="breadcrumb_item_last"]');
  }

  /**
   * Находит строки таблицы папки Cal ID (папки и профили).
   * @returns Локатор строк таблицы.
   */
  get tableRows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Находит строку профиля кейса в таблице папки Cal ID.
   * @returns Локатор строки профиля.
   */
  get profileRow(): Locator {
    return this.page.locator(`app-table-body-row[test-id="ecu_profile_id_${this.profileId}"]`);
  }

  /**
   * Находит видимое имя профиля в его строке; скрытые ссылки строки относятся к столбцу Source.
   * @returns Локатор имени профиля.
   */
  get profileNameLink(): Locator {
    return this.profileRow.locator('.profile-name-link').filter({ visible: true }).first();
  }

  /**
   * Читает все профили корня public-папки Cal ID одним запросом.
   * @returns Профили корня папки.
   */
  async fetchFolderProfiles(): Promise<{ id: number; name: string }[]> {
    const path = `/api/ECUProfile/list/public/${data.calId}?${data.listQuery}`;
    return test.step(`Прочитать список профилей папки [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
        const body = (await response.json()) as { profiles?: { id: number; name: string }[] };
        return body.profiles ?? [];
      }, path));
  }

  /**
   * Открывает вкладку "BINARIES & CONFIGURATIONS" профиля кейса и ждёт хлебные крошки.
   */
  async waitForFilesTab(): Promise<void> {
    await this.waitForPath(`/profile/${this.profileId}/files`, (path) =>
      path.endsWith(`/profile/${this.profileId}/files`),
    );
    await this.waitFor(this.lastCrumb);
  }

  /**
   * Прокручивает таблицу папки Cal ID, пока бесконечная прокрутка не подгрузит строку профиля.
   */
  async scrollToProfileRow(): Promise<void> {
    const row = this.profileRow;
    await test.step(`Прокрутить таблицу папки до строки профиля [локатор=${row}]`, async () => {
      await expect(async () => {
        if (!(await row.count())) {
          const last = this.tableRows.last();
          await last.scrollIntoViewIfNeeded();
          const box = await last.boundingBox();
          if (box) await this.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          await this.page.mouse.wheel(0, data.scrollStepPx);
          await expect(row.first()).toBeAttached({ timeout: data.scrollWaitMs });
        }
        await this.profileNameLink.scrollIntoViewIfNeeded();
      }).toPass({ timeout: data.scrollTimeoutMs });
    });
  }

  /**
   * Выполняет Preconditions: вход техником A и вкладка "BINARIES & CONFIGURATIONS" профиля
   * "AAT-REAL ECMTCM public" из его public-папки Cal ID.
   */
  async prepareBinariesTabCase(): Promise<void> {
    await this.logIn();
    await this.openRoute(data.routes.publicFolder);
    const matches = (await this.fetchFolderProfiles()).filter(
      (profile) => profile.name === data.profileName,
    );
    if (matches.length !== 1)
      throw new Error(`Профилей "${data.profileName}" в PUBLIC ${data.calId}: ${matches.length}`);
    this.resolvedProfileId = matches[0]?.id;
    await this.openRoute(`${data.routes.publicFolder}/profile/${this.profileId}/files`);
    await this.waitForFilesTab();
  }

  /**
   * Сценарий AA-900344-001: крошки вкладки "BINARIES & CONFIGURATIONS" — имя профиля, Cal ID и
   * "Public ECU Profiles".
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkBinariesTabBreadcrumbs({
    binariesTabBreadcrumbsPage: page,
    expectedResult,
  }: BinariesTabBreadcrumbsFixtures): Promise<void> {
    const { expected, crumbs, routes } = data;
    const { profileId } = page;
    const filesPath = new RegExp(`${routes.publicFolder}/profile/${profileId}/files(\\?|$)`);

    // Шаг 1: имя ECU-профиля в хлебных крошках.
    await page.click(page.lastCrumb);
    // 1.1: по решению заказчика — остаётся вкладка "BINARIES & CONFIGURATIONS" этого профиля.
    await page.checkText(page.lastCrumb, data.profileName, expected.profileCrumb);
    await page.checkAttribute(page.lastCrumb, 'href', /.*/, { not: true }, expected.profileCrumb);
    await page.checkUrl(page.page, filesPath, {}, expected.profileCrumb);
    await page.checkText(page.activeTab, data.filesTabText, expected.profileCrumb);

    // Шаг 2: вкладка "BINARIES & CONFIGURATIONS" этого профиля.
    await page.click(page.getProfileTab('/files'));
    await page.waitForFilesTab();

    // Шаг 3: Cal ID в хлебных крошках; 3.1: корневая папка Cal ID.
    await page.click(page.getCrumbLink(2));
    await page.checkUrl(
      page.page,
      new RegExp(`${routes.publicFolder}(\\?|$)`),
      {},
      expected.calIdRoot,
    );
    await page.checkCrumbs([crumbs.publicRoot, data.calId], expected.calIdRoot);

    // Шаг 4: профиль в корневой папке Cal ID и его вкладка "BINARIES & CONFIGURATIONS".
    await page.scrollToProfileRow();
    await page.visibleSpinner.waitFor({ state: 'detached', timeout: data.slowTimeoutMs });
    await page.click(page.profileNameLink);
    await page.waitForPath(`/profile/${profileId}/info`, (path) =>
      path.endsWith(`/profile/${profileId}/info`),
    );
    await page.click(page.getProfileTab('/files'));
    await page.waitForFilesTab();

    // Шаг 5: "Public ECU Profiles" в хлебных крошках; 5.1: вкладка "PUBLIC (N)".
    const publicTotal = await page.openTab(page.getCrumbLink(1), 'public');
    await page.checkUrl(page.page, new RegExp(`${routes.public}(\\?|$)`), {}, expected.publicTab);
    await page.checkAttribute(page.activeTab, 'href', routes.public, {}, expected.publicTab);
    await page.checkText(
      page.activeTab,
      new RegExp(`^\\s*public \\(${publicTotal}\\)\\s*$`, 'i'),
      expectedResult,
    );
  }
}
