import { test, type Browser, type BrowserContext, type Locator } from '@playwright/test';
import { EMPLOYEE_INACTIVE_OTHER_ACCOUNT as data } from '../testdata/employeeInactiveOtherAccount.js';
import { EmployeeActivationPage } from './EmployeeActivationPage.js';
import { PortalSwitchPage } from './PortalSwitchPage.js';

type EmployeeInactiveOtherAccountFixtures = Parameters<
  Parameters<typeof import('../testdata/employeeInactiveOtherAccountFixtures.js').test>[2]
>[0];

/**
 * "Manage Employees" техника A во второй браузерной сессии: приглашение эмплои кейса, приём приглашения
 * по письму, статус "Not active"; Cleanup удаляет строку эмплои кейса и письма ему.
 */
class CaseOwnerEmployees extends EmployeeActivationPage {
  /** Вводит "First name", "Last name" и "Email" эмплои кейса в окне "INVITE EMPLOYEE". */
  override async fillInvitee(): Promise<void> {
    await this.fill(this.firstNameInput, data.invitee.firstName);
    await this.fill(this.lastNameInput, data.invitee.lastName);
    await this.fill(this.emailInput, this.employeeEmail, { sensitive: true });
    await this.checkValue(this.emailInput, this.employeeEmail);
  }
}

/**
 * Портал техника глазами эмплои кейса AA-900818-001, чей аккаунт эмплои техника A переведён в "Not active".
 * Preconditions во второй браузерной сессии техника A приглашают эмплои с меткой прогона, принимают
 * приглашение по письму и выбирают "Not active"; страница теста остаётся на форме входа без сессии.
 * Сценарий входит эмплои, открывает TECHNICIAN "Access now", "Roles Shared with Me" и собственный аккаунт техника.
 * Cleanup выходит из аккаунта, затем техник A удаляет своего эмплои и письма ему.
 */
export class EmployeeInactiveOtherAccountPage extends PortalSwitchPage {
  /** Браузер теста: в нём открывается сессия техника A. */
  browser: Browser | undefined;

  /** Номер повтора теста для адреса эмплои. */
  attempt = 0;

  /** Контекст второй браузерной сессии техника A. */
  private ownerContext: BrowserContext | undefined;

  /** "Manage Employees" техника A во второй сессии. */
  private ownerEmployees: CaseOwnerEmployees | undefined;

  /**
   * Находит видимый пункт роли эмплои "Employee at <компания>" раскрытого "Roles Shared with Me".
   * @returns Локатор пункта.
   */
  get employeeRoleItem(): Locator {
    return this.page.locator('li.account-item:visible').filter({ hasText: data.texts.employeeAt });
  }

  /**
   * Находит видимый текст "If you accept a role in the future, you will be able to switch to the role here.".
   * @returns Локатор текста.
   */
  get noRolesPlaceholder(): Locator {
    return this.page.locator('li.account-item:visible .account-item-empty');
  }

  /**
   * Находит выпадающий блок "Roles Shared with Me" (класс open — раскрыт).
   * @returns Локатор блока.
   */
  get rolesSharedWithMeDropdown(): Locator {
    return this.page.locator('div.dropdown').filter({ has: this.rolesSharedWithMeToggle });
  }

  /**
   * Находит название собственного аккаунта техника над "Roles Shared with Me".
   * @returns Локатор названия.
   */
  get ownAccountName(): Locator {
    return this.ownCompanyItem.locator('.sidebar-item-right');
  }

  /**
   * Находит видимый заголовок портала в шапке.
   * @returns Локатор заголовка.
   */
  get visiblePortalTitle(): Locator {
    return this.page.locator('app-portal-title:visible').first();
  }

  /**
   * Preconditions: во второй сессии техник A приглашает эмплои кейса, эмплои принимает приглашение
   * по письму, техник A выбирает "Not active"; страница теста открывает форму входа без сессии.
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

  /** Шаг 1: входит эмплои кейса с паролем TEST_PASSWORD и дожидается выбора портала. */
  async logInAsEmployee(): Promise<void> {
    const code = await this.submitLogin(this.employeeEmail);
    if (code !== data.loginCodes.ok) throw new Error(`Вход эмплои кейса не удался: код ${code}`);
    await this.storeLinks.first().waitFor({ timeout: data.portalLoadTimeoutMs });
  }

  /** Шаг 2: на выборе портала нажимает "Access now" в блоке TECHNICIAN и дожидается портала. */
  async openTechnicianAccessNow(): Promise<void> {
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitFor(this.storeLinks.first());
    await this.click(this.technicianAccessNowButton);
    await this.waitForPortalUrl(data.portalUrl);
    await this.waitForPortal(this.customersLink);
  }

  /** Шаг 3: открывает боковое меню и раскрывает "Roles Shared with Me". */
  async expandRolesSharedWithMe(): Promise<void> {
    await this.openSidebar();
    await this.click(this.rolesSharedWithMeToggle);
    await this.checkClass(this.rolesSharedWithMeDropdown, /\bopen\b/);
  }

  /** Шаг 4: нажимает собственный аккаунт техника над "Roles Shared with Me" и дожидается портала. */
  async openOwnTechnicianAccount(): Promise<void> {
    await this.openSidebar();
    await this.click(this.ownCompanyItem);
    await this.waitForPortalUrl(data.portalUrl);
    await this.waitForPortal(this.customersLink);
  }

  /**
   * Cleanup: выходит из аккаунта эмплои кейса; во второй сессии техник A удаляет своего эмплои
   * и письма ему, затем сессия закрывается.
   */
  override async cleanUpCase(): Promise<void> {
    try {
      // Возврат в аккаунт роли technician из базового Cleanup не нужен: эмплои кейса уже в своём аккаунте technicianGuest.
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
   * Сценарий AA-900818-001: эмплои со статусом "Not active" входит, TECHNICIAN "Access now" открывает
   * его собственный аккаунт техника (без "(EMPLOYEE)"), в "Roles Shared with Me" нет роли эмплои,
   * собственный аккаунт техника открывается и доступен.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkInactiveEmployeeOtherAccount({
    employeeInactiveOtherAccountPage: portal,
    expectedResult,
  }: EmployeeInactiveOtherAccountFixtures): Promise<void> {
    // Шаг 1: войти пользователем с неактивным аккаунтом эмплои.
    await portal.logInAsEmployee();
    // Шаг 2: на экране выбора портала нажать "Access now" в блоке TECHNICIAN.
    await portal.openTechnicianAccessNow();
    await portal.checkCurrentRole(data.roles.ownTechnician, data.expected.otherAccountOpened);
    await portal.checkVisibility(portal.visiblePortalTitle, data.expected.otherAccountOpened);
    await portal.checkNotEmployeeTitle(data.expected.otherAccountOpened);
    // Шаг 3: раскрыть "Roles Shared with Me".
    await portal.expandRolesSharedWithMe();
    await portal.checkElementCount(portal.employeeRoleItem, 0, data.expected.employeeRoleAbsent);
    await portal.checkText(
      portal.noRolesPlaceholder,
      data.texts.noRolesPlaceholder,
      data.expected.employeeRoleAbsent,
    );
    // Шаг 4: открыть собственный аккаунт техника (пункт над "Roles Shared with Me").
    await portal.checkText(portal.ownAccountName, data.texts.ownAccount);
    await portal.openOwnTechnicianAccount();
    await portal.checkCurrentRole(data.roles.ownTechnician, data.expected.otherAccountAvailable);
    await portal.checkNotEmployeeTitle(data.expected.otherAccountAvailable);
    await portal.checkUrl(portal.page, data.portalUrl, {}, data.expected.otherAccountAvailable);
    await portal.checkVisibility(portal.customersLink, expectedResult);
  }
}
