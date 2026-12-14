import { expect, test, type Locator } from '@playwright/test';
import { SHARING_TAB_BREADCRUMBS as data } from '../testdata/sharingTabBreadcrumbs.js';
import { EcuProfileBreadcrumbsPage } from './EcuProfileBreadcrumbsPage.js';

type SharingTabBreadcrumbsFixtures = Parameters<
  Parameters<typeof import('../testdata/sharingTabBreadcrumbsFixtures.js').test>[2]
>[0];

/**
 * Вкладка "TECH-TO-TECH SHARING (X)" ECU-профиля "AAT-REAL ECMTCM public" и переходы по её хлебным
 * крошкам к профилю, к корневой папке Cal ID и к вкладке PUBLIC страницы "ECU Profiles".
 */
export class SharingTabBreadcrumbsPage extends EcuProfileBreadcrumbsPage {
  private openedProfileId: number | undefined;

  /**
   * Возвращает идентификатор профиля "AAT-REAL ECMTCM public", открытого при подготовке.
   * @returns Идентификатор профиля.
   */
  get profileId(): number {
    if (this.openedProfileId === undefined)
      throw new Error(`Профиль ${data.profileName} не открыт при подготовке`);
    return this.openedProfileId;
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
   * Находит видимое имя профиля кейса в его строке таблицы папки Cal ID; скрытые ссылки строки
   * относятся к столбцу Source.
   * @returns Локатор имени профиля.
   */
  get profileNameLink(): Locator {
    return this.page
      .locator(`app-table-body-row[test-id="ecu_profile_id_${this.profileId}"]`)
      .locator('.profile-name-link')
      .filter({ visible: true })
      .first();
  }

  /**
   * Находит заголовок столбца "Name" таблицы папки Cal ID (клик меняет направление сортировки).
   * @returns Локатор заголовка столбца.
   */
  get nameColumnHeader(): Locator {
    return this.page
      .locator('app-table-header-cell .cell.cursor-pointer')
      .filter({ hasText: data.nameColumnText });
  }

  /**
   * Сортирует корень папки Cal ID по имени по убыванию: при сортировке по возрастанию строка
   * профиля стоит за сотней строк других прогонов и подгружается дольше двух минут.
   * Сортировка хранится в localStorage контекста браузера и не меняет данные стенда; если она уже
   * выбрана (адрес папки с sortDir=desc), повторный клик не нужен — он вернул бы возрастание.
   */
  async sortFolderByNameDesc(): Promise<void> {
    await this.page.waitForURL(data.sortedUrl, { timeout: data.slowTimeoutMs });
    if (data.sortDescUrl.test(this.page.url())) return;
    await this.click(this.nameColumnHeader);
    await this.page.waitForURL(data.sortDescUrl, { timeout: data.slowTimeoutMs });
    // После пересортировки на месте бесконечная прокрутка стенда не подгружает следующие
    // страницы; после перезагрузки с сохранённой сортировкой подгрузка работает.
    await this.openFolderAgain();
  }

  /**
   * Прокручивает таблицу папки Cal ID, пока бесконечная прокрутка не подгрузит нужный элемент.
   * Если после сбоя подгрузки число строк перестаёт расти, папка открывается заново: сохранённая
   * сортировка остаётся, а прокрутка начинает подгружать страницы снова.
   * @param target Элемент строки таблицы.
   */
  async scrollFolderTo(target: Locator): Promise<void> {
    let loadedRows = 0;
    let stalledSteps = 0;
    await test.step(`Прокрутить таблицу папки до элемента [локатор=${target}]`, async () => {
      await expect(async () => {
        if (!(await target.count())) {
          const rows = await this.tableRows.count();
          stalledSteps = rows > loadedRows ? 0 : stalledSteps + 1;
          loadedRows = rows;
          if (stalledSteps >= data.stalledScrollSteps) {
            stalledSteps = 0;
            loadedRows = 0;
            await this.openFolderAgain();
          }
          const last = this.tableRows.last();
          await last.scrollIntoViewIfNeeded();
          const box = await last.boundingBox();
          if (box) await this.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          await this.page.mouse.wheel(0, data.scrollStepPx);
          await expect(target.first()).toBeAttached({ timeout: data.scrollWaitMs });
        }
        await target.first().scrollIntoViewIfNeeded();
      }).toPass({ timeout: data.scrollTimeoutMs });
    });
  }

  /**
   * Открывает текущую папку Cal ID заново и ждёт первую строку таблицы.
   */
  async openFolderAgain(): Promise<void> {
    await test.step(`Открыть папку Cal ID заново [адрес=${this.page.url()}]`, () =>
      this.page.reload({ waitUntil: 'commit' }));
    await this.tableRows.first().waitFor({ timeout: data.slowTimeoutMs });
  }

  /**
   * Открывает вкладку "TECH-TO-TECH SHARING (X)" профиля кейса и ждёт хлебные крошки.
   */
  async openSharingTab(): Promise<void> {
    await this.click(this.getProfileTab(data.sharingTab));
    await this.waitForPath(`/profile/${this.profileId}${data.sharingTab}`, (path) =>
      path.endsWith(`/profile/${this.profileId}${data.sharingTab}`),
    );
    await this.waitFor(this.lastCrumb);
  }

  /**
   * Открывает профиль кейса из корня папки Cal ID (сортировка по убыванию и прокрутка) и ждёт
   * его вкладку INFO.
   * @param name Видимое имя профиля в строке таблицы.
   */
  async openProfileFromFolder(name: Locator): Promise<void> {
    await this.sortFolderByNameDesc();
    await this.scrollFolderTo(name);
    await this.visibleSpinner.waitFor({ state: 'detached', timeout: data.slowTimeoutMs });
    await this.click(name);
    await this.waitForPath('/profile/<id>/info', (path) => data.infoPath.test(path));
  }

  /**
   * Выполняет Preconditions: вход техником A и вкладка "TECH-TO-TECH SHARING (X)" профиля
   * "AAT-REAL ECMTCM public" из его public-папки Cal ID.
   */
  async prepareSharingTabCase(): Promise<void> {
    await this.logIn();
    await this.openRoute(data.routes.publicFolder);
    await this.waitFor(this.tableRows.first());
    await this.openProfileFromFolder(this.getProfileName(data.profileName));
    this.openedProfileId = Number(data.infoPath.exec(new URL(this.page.url()).pathname)?.[1]);
    await this.openSharingTab();
  }

  /**
   * Сценарий AA-900354-001: крошки вкладки "TECH-TO-TECH SHARING (X)" — имя профиля, Cal ID и
   * "Public ECU Profiles".
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkSharingTabBreadcrumbs({
    sharingTabBreadcrumbsPage: page,
    expectedResult,
  }: SharingTabBreadcrumbsFixtures): Promise<void> {
    const { expected, crumbs, routes } = data;
    const { profileId } = page;
    const sharingPath = new RegExp(
      `${routes.publicFolder}/profile/${profileId}${data.sharingTab}(\\?|$)`,
    );

    // Шаг 1: имя ECU-профиля в хлебных крошках.
    await page.click(page.lastCrumb);
    // 1.1: по решению заказчика — остаётся вкладка "TECH-TO-TECH SHARING (X)" этого профиля.
    await page.checkText(page.lastCrumb, data.profileName, expected.profileCrumb);
    await page.checkAttribute(page.lastCrumb, 'href', /.*/, { not: true }, expected.profileCrumb);
    await page.checkUrl(page.page, sharingPath, {}, expected.profileCrumb);
    await page.checkText(page.activeTab, data.sharingTabText, expected.profileCrumb);

    // Шаг 2: вкладка "TECH-TO-TECH SHARING (X)" этого профиля.
    await page.openSharingTab();

    // Шаг 3: Cal ID в хлебных крошках; 3.1: корневая public-папка Cal ID.
    await page.click(page.getCrumbLink(2));
    await page.checkUrl(
      page.page,
      new RegExp(`${routes.publicFolder}(\\?|$)`),
      {},
      expected.calIdRoot,
    );
    await page.checkCrumbs([crumbs.publicRoot, data.calId], expected.calIdRoot);

    // Шаг 4: профиль в корневой папке Cal ID и его вкладка "TECH-TO-TECH SHARING (X)".
    await page.openProfileFromFolder(page.profileNameLink);
    await page.openSharingTab();

    // Шаг 5: "Public ECU Profiles" в хлебных крошках; 5.1: вкладка "PUBLIC (N)".
    await page.openTab(page.getCrumbLink(1), 'public');
    await page.checkUrl(page.page, new RegExp(`${routes.public}(\\?|$)`), {}, expected.publicTab);
    await page.checkAttribute(page.activeTab, 'href', routes.public, {}, expected.publicTab);
    // N на вкладке — счётчик стенда, он не совпадает с countTotal ответа списка и меняется прогонами.
    await page.checkText(page.activeTab, data.publicTabText, expectedResult);
  }
}
