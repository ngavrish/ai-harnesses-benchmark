import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_BREADCRUMBS as data } from '../testdata/ecuProfileBreadcrumbs.js';
import { EcuProfileTabCountersPage } from './EcuProfileTabCountersPage.w2.js';

type BreadcrumbsFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileBreadcrumbsFixtures.js').test>[2]
>[0];

/** Страница ECU-профиля и списки папок Cal ID: хлебные крошки, вкладки профиля и возврат по крошкам. */
export class EcuProfileBreadcrumbsPage extends EcuProfileTabCountersPage {
  private publicTotal?: number;

  /**
   * Находит элементы хлебных крошек в порядке отображения.
   * @returns Локатор ссылок и последнего элемента крошек.
   */
  get breadcrumbItems(): Locator {
    return this.page.locator('app-breadcrumbs .breadcrumb-item');
  }

  /**
   * Находит ссылку хлебных крошек по номеру.
   * @param position Номер элемента крошек, начиная с 1.
   * @returns Локатор ссылки крошек.
   */
  getCrumbLink(position: number): Locator {
    return this.page.locator(`app-breadcrumbs a[test-id="breadcrumb_item_${position}"]`);
  }

  /**
   * Находит все вкладки страницы ECU-профиля.
   * @returns Локатор ссылок вкладок профиля.
   */
  get profileTabLinks(): Locator {
    return this.page.locator('a.tab[href*="/profile/"]');
  }

  /**
   * Находит вкладку страницы ECU-профиля по окончанию адреса.
   * @param suffix Окончание адреса вкладки, например "/files".
   * @returns Локатор ссылки вкладки.
   */
  getProfileTab(suffix: string): Locator {
    return this.page.locator(`a.tab[href*="/profile/"][href$="${suffix}"]`);
  }

  /**
   * Находит кнопку "Accept" окна Disclaimer.
   * @returns Локатор кнопки принятия.
   */
  get disclaimerAcceptButton(): Locator {
    return this.page.locator('app-disclaimer-modal app-button').filter({ hasText: 'Accept' });
  }

  /**
   * Находит строку папки Cal ID в таблице корня вкладки.
   * @param calId Название папки Cal ID.
   * @returns Локатор строки таблицы.
   */
  getCalIdRow(calId: string): Locator {
    return this.calIdRows.filter({
      has: this.page.locator('.calid-name', { hasText: new RegExp(`^\\s*${calId}\\s*$`) }),
    });
  }

  /**
   * Находит название ECU-профиля в таблице папки. Стенд рендерит один и тот же профиль несколькими
   * строками, часть из них скрыта (ссылки ведут на один профиль), поэтому берётся первая видимая.
   * @param name Название профиля.
   * @returns Локатор текста названия в первой видимой строке профиля.
   */
  getProfileName(name: string): Locator {
    return this.page
      .locator('app-table-body-row[test-id^="ecu_profile_id_"]')
      .getByText(name, { exact: true })
      .filter({ visible: true })
      .first();
  }

  /**
   * Возвращает число папок Cal ID вкладки PUBLIC, записанное при подготовке.
   * @returns countTotal списка PUBLIC.
   */
  get recordedPublicTotal(): number {
    if (this.publicTotal === undefined)
      throw new Error('Число папок PUBLIC не записано: подготовка не выполнена');
    return this.publicTotal;
  }

  /**
   * Дождаться адреса страницы, путь которого удовлетворяет условию.
   * @param description Описание ожидаемого пути для шага отчёта.
   * @param matches Условие на путь адреса (без параметров запроса).
   */
  async waitForPath(description: string, matches: (pathname: string) => boolean): Promise<void> {
    await test.step(`Дождаться адреса страницы [путь=${description}]`, async () => {
      await this.page.waitForURL((url) => matches(url.pathname), {
        timeout: data.slowTimeoutMs,
        waitUntil: 'commit',
      });
    });
  }

  /**
   * Открывает профиль кликом по его названию в таблице папки и ждёт вкладку INFO.
   * @param name Название профиля.
   */
  async openProfile(name: string): Promise<void> {
    const profileName = this.getProfileName(name);
    // Профиль может быть не в первой порции списка: дожидаемся списка и догружаем порции прокруткой.
    await this.page.locator('app-table-body-row').first().waitFor({ timeout: data.slowTimeoutMs });
    await this.scrollToListRow(profileName);
    await this.scrollToListRow(profileName);
    await profileName.waitFor({ timeout: data.slowTimeoutMs });
    await this.visibleSpinner.waitFor({ state: 'detached', timeout: data.slowTimeoutMs });
    await this.click(profileName);
    await this.waitForPath(`/profile/<id>${data.profileTabs[0]}`, (path) =>
      new RegExp(`/profile/\\d+${data.profileTabs[0]}$`).test(path),
    );
  }

  /**
   * Открывает вкладку профиля; если вместо перехода появилось окно Disclaimer, принимает его.
   * @param suffix Окончание адреса вкладки.
   */
  async openProfileTab(suffix: string): Promise<void> {
    await this.click(this.getProfileTab(suffix));
    if (suffix === data.disclaimerTab) {
      const opened =
        await test.step(`Дождаться вкладки или окна Disclaimer [вкладка=${suffix}]`, () =>
          Promise.race([
            this.page
              .waitForURL((url) => url.pathname.endsWith(suffix), { timeout: data.slowTimeoutMs })
              .then(() => true),
            this.disclaimerAcceptButton
              .first()
              .waitFor({ timeout: data.slowTimeoutMs })
              .then(() => false),
          ]));
      if (!opened) await this.click(this.disclaimerAcceptButton.first());
    }
    await this.waitForPath(`/profile/<id>${suffix}`, (path) => path.endsWith(suffix));
  }

  /**
   * Проверяет состав и порядок хлебных крошек.
   * @param expected Тексты элементов крошек в порядке отображения.
   * @param expectedResult Пункт Expected results, к которому относится проверка.
   */
  async checkCrumbs(expected: string[], expectedResult: string): Promise<void> {
    await this.checkElementCount(this.breadcrumbItems, expected.length, expectedResult);
    for (const [index, text] of expected.entries())
      await this.checkText(this.breadcrumbItems.nth(index), text, expectedResult);
  }

  /**
   * Проходит все вкладки профиля и на каждой проверяет хлебные крошки.
   * @param crumbs Ожидаемые тексты крошек.
   * @param expectedResult Пункт Expected results.
   */
  async checkCrumbsOnEveryTab(crumbs: string[], expectedResult: string): Promise<void> {
    const tabs = data.profileTabs;
    await this.checkElementCount(this.profileTabLinks, tabs.length, expectedResult);
    for (const [index, suffix] of tabs.entries()) {
      if (index > 0) await this.openProfileTab(suffix);
      await this.checkUrl(
        this.page,
        new RegExp(`/profile/\\d+${suffix}(\\?|$)`),
        {},
        expectedResult,
      );
      await this.checkCrumbs(crumbs, expectedResult);
    }
  }

  /**
   * Выполняет Preconditions: вход техником A, запись числа папок Cal ID вкладки PUBLIC и открытие
   * вкладки INFO профиля "AAT-REAL ECMTCM public" из его public-папки Cal ID.
   */
  async prepareBreadcrumbsCase(): Promise<void> {
    const customersLoaded = this.waitForCustomerList();
    await this.logIn();
    await this.waitForCustomers(customersLoaded);
    this.publicTotal = await this.openTab(this.getSidebarLink(data.routes.public), 'public');
    await this.openRoute(data.routes.publicFolder);
    await this.openProfile(data.publicProfileName);
  }

  /**
   * Сценарий AA-900328-001: крошки на всех вкладках public- и draft-профиля, возврат к папке Cal ID
   * и к вкладке "DRAFT (M)" по крошкам.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkProfileBreadcrumbs({
    profileBreadcrumbsPage: page,
    expectedResult,
  }: BreadcrumbsFixtures): Promise<void> {
    const publicTotal = page.recordedPublicTotal;

    // Шаг 1: каждая вкладка public-профиля.
    await page.checkCrumbsOnEveryTab(
      [data.crumbs.publicRoot, data.calId, data.publicProfileName],
      data.expected.publicCrumbs,
    );

    // Шаг 2: Cal ID в хлебных крошках.
    await page.click(page.getCrumbLink(2));
    await page.checkUrl(
      page.page,
      new RegExp(`${data.routes.publicFolder}(\\?|$)`),
      {},
      data.expected.calIdRoot,
    );
    await page.checkCrumbs([data.crumbs.publicRoot, data.calId], data.expected.calIdRoot);

    // Шаг 3: вкладка DRAFT, папка Cal ID, draft-профиль и каждая его вкладка.
    await page.openTab(page.getSidebarLink(data.routes.public), 'public');
    const draftRootTotal = await page.openTab(page.getTab('draft'), 'draft');
    const calIdRow = page.getCalIdRow(data.calId);
    if ((await calIdRow.count()) === 0) await page.scrollToLoadAllRows(draftRootTotal);
    await page.click(calIdRow.locator('.calid-name'));
    await page.waitForPath(data.routes.draftFolder, (path) => path === data.routes.draftFolder);
    await page.openProfile(data.draftProfileName);
    await page.checkCrumbsOnEveryTab(
      [data.crumbs.draftRoot, data.calId, data.draftProfileName],
      data.expected.draftCrumbs,
    );

    // Шаг 4: "Draft ECU Profiles" в хлебных крошках.
    const draftTotal = await page.openTab(page.getCrumbLink(1), 'draft');
    await page.checkUrl(
      page.page,
      new RegExp(`${data.routes.draft}(\\?|$)`),
      {},
      data.expected.draftTabOpened,
    );
    await page.checkAttribute(
      page.activeTab,
      'href',
      data.routes.draft,
      {},
      data.expected.draftTabOpened,
    );
    await page.checkText(page.activeTab, data.draftTabText, data.expected.draftTabOpened);
    await page.checkEqual(
      draftTotal,
      publicTotal,
      'число папок Cal ID вкладки DRAFT и PUBLIC',
      data.expected.draftTabOpened,
    );
    await page.scrollToLoadAllRows(draftTotal);
    await page.checkElementCount(page.calIdRows, publicTotal, expectedResult);
  }
}
