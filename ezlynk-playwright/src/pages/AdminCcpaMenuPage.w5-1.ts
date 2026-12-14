import { test, type Locator, type Page } from '@playwright/test';
import { ADMIN_CCPA_MENU as data } from '../testdata/adminCcpaMenu.w5-1.js';
import { WebPageObject } from './WebPageObject.w5-1.js';

type AdminCcpaMenuFixtures = Parameters<
  Parameters<typeof import('../testdata/adminCcpaMenuFixtures.w5-1.js').test>[2]
>[0];

/** Состояние страницы после перехода: заголовок без числа заявок и активность пункта меню. */
type CcpaPageState = { title: string; menuItemActive: boolean };

/** Заголовок с уже загруженным числом заявок: число, пробел и первое слово. */
const COUNT_LOADED_TITLE = /^\s*\d+\s+\S/u;

/** Разделение заголовка на число заявок и текст. */
const COUNT_AND_TITLE = /^(\d+)\s+(.*)$/su;

/** Боковое меню администратора: группа "Users Settings" и страница заявок CCPA. */
export class AdminCcpaMenuPage extends WebPageObject {
  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит группу "Users Settings" бокового меню.
   * @returns Локатор группы меню.
   */
  get menuGroup(): Locator {
    return this.page.locator('.sidebar-menu .dropdown-admin-users-settings');
  }

  /**
   * Находит раскрытую группу "Users Settings".
   * @returns Локатор группы с классом open.
   */
  get openMenuGroup(): Locator {
    return this.page.locator('.sidebar-menu .dropdown-admin-users-settings.open');
  }

  /**
   * Находит заголовок группы "Users Settings", раскрывающий её пункты.
   * @returns Локатор переключателя группы.
   */
  get menuGroupToggle(): Locator {
    return this.menuGroup.locator('a.dropdown-toggle', { hasText: data.menuGroup });
  }

  /**
   * Находит активный заголовок группы "Users Settings" (Angular привязал меню к текущему разделу).
   * @returns Локатор активного переключателя группы.
   */
  get activeMenuGroupToggle(): Locator {
    return this.menuGroup.locator('a.dropdown-toggle.sidebar-item.active');
  }

  /**
   * Находит активный пункт "Manage Support Personnel" группы.
   * @returns Локатор активного пункта меню.
   */
  get activeSupportPersonnelItem(): Locator {
    return this.menuGroup
      .locator('.dropdown-menu a.active')
      .filter({ hasText: data.supportPersonnelItem });
  }

  /**
   * Находит пункт "Do Not Sell My Personal Info" группы по точному тексту.
   * @returns Локатор пункта меню.
   */
  get ccpaMenuItem(): Locator {
    return this.menuGroup
      .locator('.dropdown-menu a')
      .filter({ hasText: new RegExp(`^\\s*${data.menuItem}\\s*$`, 'u') });
  }

  /**
   * Находит заголовок раздела "Manage Support Personnel" с загруженным числом сотрудников.
   * @returns Локатор заголовка.
   */
  get supportPersonnelTitle(): Locator {
    return this.page.locator('.top-bar-container__title', { hasText: /\d+ Employees?/u });
  }

  /**
   * Находит индикатор глобальной загрузки приложения.
   * @returns Локатор body с классом global-loading.
   */
  get globalLoading(): Locator {
    return this.page.locator('body.global-loading');
  }

  /**
   * Находит заголовок страницы заявок CCPA с уже загруженным числом заявок.
   * @returns Локатор заголовка.
   */
  get ccpaTitle(): Locator {
    return this.page
      .locator('app-ccpa-request .top-bar-container__title')
      .filter({ hasText: COUNT_LOADED_TITLE });
  }

  /**
   * Выполняет вход администратором AA (стартовая страница администратора — Firmware Versions).
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.credentials;
    await test.step(`Открыть форму входа [учётная_запись=${'ADMIN_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться стартовой страницы администратора [путь=${data.routes.firmware}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.firmware), {
        timeout: data.loginTimeoutMs,
      });
    });
  }

  /**
   * Выполняет Preconditions: вход администратором и раздел "Manage Support Personnel"
   * с обработанным боковым меню (группа "Users Settings" и её пункт активны).
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await test.step(`Открыть раздел ${data.supportPersonnelItem} [путь=${data.routes.supportPersonnel}]`, async () => {
      await this.page.goto(new URL(data.routes.supportPersonnel, data.credentials.baseUrl).href, {
        timeout: data.loginTimeoutMs,
      });
    });
    await this.waitFor(this.supportPersonnelTitle);
    await this.waitFor(this.globalLoading, 'detached');
    // Меню на AngularJS: клик до привязки теряется, готовность — активные группа и пункт раздела.
    await this.waitFor(this.activeMenuGroupToggle);
    await this.waitFor(this.activeSupportPersonnelItem, 'attached');
  }

  /**
   * Шаг 1: раскрывает группу "Users Settings", нажимает "Do Not Sell My Personal Info"
   * и ждёт адреса страницы заявок CCPA.
   */
  async openCcpaRequests(): Promise<void> {
    await this.click(this.menuGroupToggle);
    await this.waitFor(this.openMenuGroup);
    await this.waitFor(this.ccpaMenuItem);
    await this.click(this.ccpaMenuItem);
    await test.step(`Дождаться страницы заявок CCPA [путь=${data.routes.ccpaRequests}]`, async () => {
      await this.page.waitForURL((url) => url.pathname === data.routes.ccpaRequests, {
        timeout: data.loginTimeoutMs,
      });
    });
  }

  /**
   * Читает заголовок страницы заявок без числа заявок и признак активности пункта меню.
   * @returns Состояние страницы после перехода.
   */
  async readPageState(): Promise<CcpaPageState> {
    await this.waitFor(this.ccpaTitle);
    const rawTitle = await this.performAction(
      `Прочитать заголовок страницы заявок [локатор=${this.ccpaTitle}]`,
      async () => (await this.ccpaTitle.innerText()).trim(),
    );
    const titleText = COUNT_AND_TITLE.exec(rawTitle)?.[2];
    if (titleText === undefined)
      throw new Error(`Неожиданный заголовок страницы заявок: "${rawTitle}"`);
    const classes = await this.getAttribute(this.ccpaMenuItem, 'class', { required: true });
    return {
      title: titleText.trim(),
      menuItemActive: classes.split(/\s+/u).includes('active'),
    };
  }

  /**
   * Проверяет заголовок страницы заявок CCPA и активность пункта меню одной проверкой.
   * @param expectedResult Текст пункта ожидаемого результата 1.1.
   */
  async checkPageOpened(expectedResult: string): Promise<void> {
    const { title, menuItemActive } = await this.readPageState();
    await this.checkDeepEqual(
      { title, menuItemActive },
      { title: data.pageTitle, menuItemActive: true },
      'Страница заявок CCPA и пункт меню',
      expectedResult,
    );
  }

  /**
   * Сценарий AA-901261-001: "Users Settings" → "Do Not Sell My Personal Info".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 1.1.
   */
  static async checkCcpaMenuNavigation({
    adminCcpaMenuPage: page,
    expectedResult,
  }: AdminCcpaMenuFixtures): Promise<void> {
    await page.openCcpaRequests();
    await page.checkPageOpened(expectedResult);
  }
}
