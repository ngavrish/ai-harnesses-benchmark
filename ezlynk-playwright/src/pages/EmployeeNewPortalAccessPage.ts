import { test, type Browser, type BrowserContext, type Locator } from '@playwright/test';
import { EMPLOYEE_ACTIVATION as activation } from '../testdata/employeeActivation.js';
import { EMPLOYEE_NEW_PORTAL_ACCESS as data } from '../testdata/employeeNewPortalAccess.js';
import { EmployeeActivationPage } from './EmployeeActivationPage.js';
import { PortalSwitchPage } from './PortalSwitchPage.js';

type EmployeeNewPortalAccessFixtures = Parameters<
  Parameters<typeof import('../testdata/employeeNewPortalAccessFixtures.js').test>[2]
>[0];

/**
 * "Manage Employees" техника A во второй браузерной сессии: приглашение нового эмплои кейса и приём
 * приглашения по письму (статус "Active"); Cleanup удаляет строку эмплои кейса.
 */
class CaseOwnerEmployees extends EmployeeActivationPage {
  /** Вводит "First name", "Last name" и "Email" эмплои кейса в окне "INVITE EMPLOYEE". */
  override async fillInvitee(): Promise<void> {
    await this.fill(this.firstNameInput, data.invitee.firstName);
    await this.fill(this.lastNameInput, data.invitee.lastName);
    await this.fill(this.emailInput, this.employeeEmail, { sensitive: true });
    await this.checkValue(this.emailInput, this.employeeEmail);
  }

  /**
   * Preconditions: техник A приглашает эмплои кейса через "INVITE EMPLOYEE", эмплои принимает приглашение
   * по письму с паролем TEST_PASSWORD; строка эмплои кейса в "Manage Employees" — "Active".
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openEmployeeRow();
    await this.setShowNotActive(true);
    if (this.employeeStatus !== undefined) {
      // Строка прошлой попытки того же прогона: приглашение отправляется заново.
      await this.deleteInvite();
      await this.openEmployeeRow();
    }
    await this.registerEmployee();
    await this.openEmployeeRow();
    await this.setShowNotActive(true);
    if (this.employeeStatus !== activation.statuses.active)
      throw new Error(
        `Подготовка: эмплои кейса не в статусе "Active": ${this.employeeStatus ?? 'нет строки'}`,
      );
  }

  /** Cleanup: удаляет своего эмплои (меню 3dot → "Delete employee"/"Delete invite"), если строка есть. */
  override async cleanUpCase(): Promise<void> {
    await this.openEmployeeRow();
    await this.setShowNotActive(true);
    if (this.employeeStatus !== undefined) await this.deleteInvite();
  }
}

/**
 * Экран выбора портала и портал техника глазами нового эмплои техника A (AA-900825-001).
 * Preconditions во второй браузерной сессии техника A приглашают эмплои с меткой прогона и принимают
 * приглашение по письму; страница теста входит эмплои впервые и остаётся на экране выбора портала.
 * Сценарий нажимает TECHNICIAN "Access now". Cleanup выходит из аккаунта, затем техник A удаляет
 * своего эмплои и письма ему.
 */
export class EmployeeNewPortalAccessPage extends PortalSwitchPage {
  /** Браузер теста: в нём открывается сессия техника A. */
  browser: Browser | undefined;

  /** Номер повтора теста для адреса эмплои. */
  attempt = 0;

  /** Контекст второй браузерной сессии техника A. */
  private ownerContext: BrowserContext | undefined;

  /** "Manage Employees" техника A во второй сессии. */
  private ownerEmployees: CaseOwnerEmployees | undefined;

  /**
   * Находит видимый заголовок портала в шапке.
   * @returns Локатор заголовка.
   */
  get visiblePortalTitle(): Locator {
    return this.page.locator('app-portal-title:visible').first();
  }

  /**
   * Находит пункты бокового меню, доступные только технику (не эмплои).
   * @returns Локатор пунктов.
   */
  get technicianOnlyMenuItems(): Locator {
    return this.page.locator('.sidebar-menu a').filter({ hasText: data.texts.technicianOnlyMenu });
  }

  /**
   * Находит пункт "Settings" бокового меню.
   * @returns Локатор пункта.
   */
  get settingsMenu(): Locator {
    return this.page.getByRole('button', { name: data.texts.settingsMenu });
  }

  /**
   * Находит пункты выпадающего меню "Settings".
   * @returns Локатор пунктов.
   */
  get settingsMenuItems(): Locator {
    return this.page
      .locator('.sidebar-menu div.dropdown')
      .filter({ has: this.settingsMenu })
      .locator('.dropdown-menu a');
  }

  /**
   * Preconditions: во второй сессии техник A приглашает нового эмплои кейса, эмплои принимает приглашение
   * по письму; страница теста входит эмплои впервые и дожидается экрана выбора портала.
   */
  override async prepareCase(): Promise<void> {
    if (!this.browser) throw new Error('Подготовка: не передан браузер для сессии техника A');
    this.employeeEmail = data.buildEmployeeEmail(this.attempt);
    this.ownerContext = await this.browser.newContext();
    this.ownerEmployees = new CaseOwnerEmployees(
      await this.ownerContext.newPage(),
      this.browser,
      this.employeeEmail,
    );
    await this.ownerEmployees.prepareCase();
    await this.page.context().clearCookies();
    await this.openRoute(data.routes.login);
    await this.waitFor(this.loginEmailInput);
    const code = await this.submitLogin(this.employeeEmail);
    if (code !== data.loginCodes.ok)
      throw new Error(`Подготовка: вход эмплои кейса не удался: код ${code}`);
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.storeLinks.first().waitFor({ timeout: data.portalLoadTimeoutMs });
  }

  /**
   * Открывает страницу стенда с ожиданием загрузки портала: под нагрузкой стенд отдаёт страницы дольше минуты.
   * @param path Путь страницы стенда.
   */
  override async openRoute(path: string): Promise<void> {
    await test.step(`Открыть страницу стенда [путь=${path}]`, async () => {
      await this.page.goto(new URL(path, data.readEnv('WEB_BASE_URL')).href, {
        timeout: data.portalLoadTimeoutMs,
      });
    });
  }

  /** Шаг 1: на экране выбора портала нажимает "Access now" в блоке TECHNICIAN и дожидается портала. */
  async openTechnicianAccessNow(): Promise<void> {
    await this.waitFor(this.storeLinks.first());
    await this.click(this.technicianAccessNowButton);
    await this.waitForPortalUrl(data.portalUrl);
    await this.waitForPortal(this.customersLink);
  }

  /**
   * Читает тексты пунктов меню "Settings" (подменю может быть свёрнуто).
   * @returns Тексты пунктов без лишних пробелов.
   */
  async readSettingsMenu(): Promise<string[]> {
    await this.waitFor(this.settingsMenu);
    return test.step(`Прочитать пункты меню [меню=${data.texts.settingsMenu}]`, async () =>
      this.settingsMenuItems.evaluateAll((links) =>
        links.map((link) => (link.textContent ?? '').replace(/\s+/g, ' ').trim()),
      ));
  }

  /**
   * Cleanup: выходит из аккаунта эмплои кейса; во второй сессии техник A удаляет своего эмплои
   * и письма ему, затем сессия закрывается.
   */
  override async cleanUpCase(): Promise<void> {
    try {
      // Возврат в собственный аккаунт техника из базового Cleanup не нужен: у нового эмплои его нет.
      await this.cleanUpSession();
    } finally {
      try {
        if (this.ownerEmployees) {
          await this.ownerEmployees.cleanUpCase();
          await this.ownerEmployees.deleteInviteMails();
        }
      } finally {
        await this.ownerContext?.close();
      }
    }
  }

  /**
   * Сценарий AA-900825-001: новый эмплои на экране выбора портала нажимает TECHNICIAN "Access now"
   * и попадает в портал AA в аккаунте эмплои ("(EMPLOYEE)" в заголовке) с ограниченным набором функций.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkNewEmployeePortalAccess({
    employeeNewPortalAccessPage: portal,
    expectedResult,
  }: EmployeeNewPortalAccessFixtures): Promise<void> {
    const expected = data.expected.employeePortal;
    // Шаг 1: нажать "Access now" в блоке TECHNICIAN.
    await portal.openTechnicianAccessNow();
    await portal.checkUrl(portal.page, data.portalUrl, {}, expected);
    await portal.checkText(portal.visiblePortalTitle, data.texts.employeePortalTitle, expected);
    await portal.checkCurrentRole(data.roles.technicianEmployee, expected);
    await portal.checkElementCount(portal.technicianOnlyMenuItems, 0, expected);
    await portal.checkDeepEqual(
      await portal.readSettingsMenu(),
      data.texts.employeeSettingsMenu,
      'Пункты меню "Settings" эмплои',
      expectedResult,
    );
  }
}
