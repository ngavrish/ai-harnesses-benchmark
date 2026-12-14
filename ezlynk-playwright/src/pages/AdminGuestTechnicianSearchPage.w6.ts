import { test, type Locator, type Page, type Response } from '@playwright/test';
import { ADMIN_GUEST_TECHNICIAN_SEARCH as data } from '../testdata/adminGuestTechnicianSearch.w6.js';
import { WebPageObject } from './WebPageObject.w6-1.js';

type AdminGuestTechnicianSearchFixtures = Parameters<
  Parameters<typeof import('../testdata/adminGuestTechnicianSearchFixtures.w6.js').test>[2]
>[0];

/**
 * Глобальный поиск администратора AA ("Search by name, email" в верхней панели) для кейса AA-901146-001.
 * Preconditions: вход администратором; гостевой техник кейса подготовлен в отдельном контексте.
 * Cleanup: поле поиска очищается.
 */
export class AdminGuestTechnicianSearchPage extends WebPageObject {
  /** Признак выполненного входа: только тогда Cleanup очищает поле поиска. */
  loggedIn = false;

  /**
   * Связывает страницу администратора с браузерной страницей и Email гостевого техника кейса.
   * @param page Браузерная страница администратора.
   * @param guestEmail Email гостевого техника кейса.
   */
  constructor(
    readonly page: Page,
    readonly guestEmail: string,
  ) {
    super();
  }

  /**
   * Находит поле глобального поиска "Search by name, email" в верхней панели.
   * @returns Локатор поля.
   */
  get searchInput(): Locator {
    return this.page.locator('#searchFormInput');
  }

  /**
   * Находит значок поиска, раскрывающий свёрнутое поле поиска на узком экране.
   * @returns Локатор значка.
   */
  get searchIcon(): Locator {
    return this.page.getByRole('img', { name: 'Search icon' });
  }

  /**
   * Находит список результатов глобального поиска.
   * @returns Локатор списка.
   */
  get resultList(): Locator {
    return this.page.locator('app-admin-global-search-list');
  }

  /**
   * Находит заголовок результатов "Search result for “<запрос>”".
   * @returns Локатор заголовка.
   */
  get resultHeader(): Locator {
    return this.resultList.locator('.global-search-list__header-text');
  }

  /**
   * Находит разделы аккаунтов (ролей) найденного пользователя: "Technician", "Fleet manager".
   * @returns Локатор разделов.
   */
  get roleSections(): Locator {
    return this.resultList.locator('li.global-search-list__user-role');
  }

  /**
   * Находит раздел "Technician" результатов поиска.
   * @returns Локатор раздела.
   */
  get technicianSection(): Locator {
    return this.roleSections.filter({
      has: this.page.locator('app-accordion-header h2', {
        hasText: new RegExp(`^\\s*${data.texts.technicianSection}\\s*$`),
      }),
    });
  }

  /**
   * Находит значения Email карточек найденных пользователей.
   * @returns Локатор значений Email.
   */
  get foundEmails(): Locator {
    return this.resultList.locator('.global-search-list__email');
  }

  /**
   * Preconditions: вход администратором AA, открыта стартовая страница с поиском в верхней панели.
   */
  async prepareCase(): Promise<void> {
    await test.step(`Открыть форму входа [учётная_запись=${'ADMIN_EMAIL'}]`, async () => {
      await this.page.goto(new URL(data.routes.login, data.readEnv('WEB_BASE_URL')).href, {
        timeout: data.pageLoadTimeoutMs,
      });
    });
    await this.fill(this.page.locator('input[name="email"]'), data.readEnv('ADMIN_EMAIL'), {
      sensitive: true,
    });
    await this.fill(this.page.locator('input[name="password"]'), data.readEnv('ADMIN_PASSWORD'), {
      sensitive: true,
    });
    await this.click(this.page.locator('form app-button').filter({ hasText: data.texts.logIn }));
    await test.step(`Дождаться верхней панели администратора [локатор=${this.searchInput}]`, async () => {
      await this.searchInput
        .or(this.searchIcon)
        .first()
        .waitFor({ state: 'visible', timeout: data.pageLoadTimeoutMs });
    });
    this.loggedIn = true;
  }

  /**
   * Вводит запрос в поле "Search by name, email" (заменяя прежний), нажимает Enter и дожидается
   * ответа поиска и заголовка результатов с этим запросом.
   * @param query Запрос поиска.
   * @param label Подпись запроса для отчёта (без значения Email).
   */
  async submitSearch(query: string, label: string): Promise<void> {
    if (!(await this.searchInput.isVisible())) await this.click(this.searchIcon);
    await this.fill(this.searchInput, query, { sensitive: true });
    await this.checkValue(this.searchInput, query);
    const searched = this.page.waitForResponse(
      (response: Response) =>
        new URL(response.url()).pathname === data.api.adminUser &&
        new URL(response.url()).searchParams.get('email') === query,
      { timeout: data.pageLoadTimeoutMs },
    );
    await this.press(this.searchInput, 'Enter');
    await test.step(`Дождаться результатов поиска [запрос=${label}]`, async () => {
      await searched;
      await this.resultHeader
        .filter({ hasText: `“${query}”` })
        .waitFor({ state: 'visible', timeout: data.pageLoadTimeoutMs });
      // Результат отрисован: карточка найденного пользователя либо "No users found".
      await this.foundEmails
        .or(this.noUsersFound)
        .first()
        .waitFor({ state: 'visible', timeout: data.pageLoadTimeoutMs });
    });
  }

  /**
   * Находит сообщение "No users found" пустого результата поиска.
   * @returns Локатор сообщения.
   */
  get noUsersFound(): Locator {
    return this.resultList.getByRole('heading', { name: data.texts.noUsersFound });
  }

  /**
   * Читает Email карточек найденных пользователей в нижнем регистре.
   * @returns Email найденных пользователей.
   */
  async readFoundEmails(): Promise<string[]> {
    return test.step(`Прочитать Email найденных пользователей [локатор=${this.foundEmails}]`, async () =>
      (await this.foundEmails.allInnerTexts()).map((text) => text.trim().toLowerCase()));
  }

  /** Cleanup: очищает поле поиска. */
  async cleanCase(): Promise<void> {
    if (!this.loggedIn) return;
    if (!(await this.searchInput.isVisible())) await this.click(this.searchIcon);
    await this.fill(this.searchInput, '');
    await this.checkValue(this.searchInput, '');
  }

  /**
   * Сценарий AA-901146-001: поиск по полному имени (2.1) и по Email (4.1) не показывает гостевого техника.
   * @param fixtures Подготовленная страница администратора и текст ожидаемого результата.
   */
  static async checkGuestTechnicianAbsent({
    adminGuestTechnicianSearchPage: admin,
    expectedResult,
  }: AdminGuestTechnicianSearchFixtures): Promise<void> {
    // Шаги 1–2: ввести полное имя гостевого техника и нажать Enter.
    await admin.submitSearch(data.guestName, 'полное имя гостевого техника');
    // 2.1: гостевой техник отсутствует — нет его карточки и нет раздела "Technician".
    await admin.checkEqual(
      (await admin.readFoundEmails()).includes(admin.guestEmail.toLowerCase()),
      false,
      'Карточка гостевого техника среди найденных',
      data.expected.absentByName,
    );
    await admin.checkElementCount(admin.technicianSection, 0, data.expected.absentByName);
    // Шаги 3–4: заменить запрос на Email гостевого техника и нажать Enter.
    await admin.submitSearch(admin.guestEmail, 'Email гостевого техника');
    // 4.1: гостевой техник отсутствует — у найденного логина нет раздела "Technician" и других разделов аккаунтов.
    await admin.checkElementCount(admin.roleSections, 0, data.expected.absentByEmail);
    await admin.checkElementCount(admin.technicianSection, 0, expectedResult);
  }
}
