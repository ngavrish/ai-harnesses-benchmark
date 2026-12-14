import { test, type Locator } from '@playwright/test';
import { GUEST_TECHNICIAN_ACCESS as data } from '../testdata/guestTechnicianAccess.js';
import { NewUserPortalChooserPage } from './NewUserPortalChooserPage.js';
import { TechnicianPortalChooserPage } from './TechnicianPortalChooserPage.js';

type GuestTechnicianAccessFixtures = Parameters<
  Parameters<typeof import('../testdata/guestTechnicianAccessFixtures.js').test>[2]
>[0];

/**
 * Страница "LOG IN TO EZ LYNK", страница выбора портала и портал техника кейса AA-900057-001.
 * Preconditions регистрируют и подтверждают новый логин кейса в отдельном контексте браузера;
 * шаги входа и "Access now" в блоке TECHNICIAN выполняются в новом контексте теста.
 */
export class GuestTechnicianAccessPage extends NewUserPortalChooserPage {
  /** Строит адрес кейса (+aa900057-r<повтор>[-N]-<метка прогона>). */
  protected override readonly buildCaseEmail = data.buildEmail;

  /**
   * Находит заголовок портала в шапке (" TECHNICIAN " у гостевого техника).
   * @returns Локатор заголовка.
   */
  get portalTitle(): Locator {
    return this.page.locator('app-portal-title');
  }

  /**
   * Шаги 1–3: Email, Password, "Log in" и проверка 3.1 (страница выбора портала).
   * Затем проверяет условие кейса: у пользователя нет аккаунтов техника, гостевого техника и эмплои техника.
   */
  async submitCaseLogin(): Promise<void> {
    // Шаг 1: Email.
    await this.fill(this.loginEmailInput, this.email, { sensitive: true });
    // Шаг 2: Password.
    await this.fill(this.loginPasswordInput, data.readEnv('TEST_PASSWORD'), { sensitive: true });
    await this.checkValue(this.loginEmailInput, this.email);
    // Шаг 3: "Log in".
    await this.waitForClickDelay();
    await this.click(this.logInSubmitButton);
    await this.waitForRoute('/wp/');
    await this.checkUrl(this.page, data.portalChooserUrl, {}, data.expected.portalChooser);
    await this.checkVisibility(this.modeSelector, data.expected.portalChooser);
    // Precondition кейса: аккаунта техника любого вида ещё нет, значит 4.1 проверяет именно создание.
    for (const role of data.roles.technicianRoles) await this.checkAccountRole(role, { not: true });
  }

  /**
   * Шаг 4: "Access now" в блоке TECHNICIAN, проверки 4.1 (гостевой аккаунт техника)
   * и адреса портала техника (4.2); заголовок портала проверяет сценарий кейса последним ассертом.
   */
  async openTechnicianAccess(): Promise<void> {
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitFor(this.storeLinks.first());
    await this.click(this.getAccessNowButton('technician'));
    // После клика страница перезагружается через "/" и только потом открывает портал техника.
    await this.waitForRoute(data.routes.customers);
    await this.checkAccountRole(data.roles.guest, {}, data.expected.guestCreated);
    await this.checkUrl(this.page, data.technicianPortalUrl, {}, data.expected.technicianPortal);
    await this.checkVisibility(this.customersLink, data.expected.technicianPortal);
  }

  /**
   * Cleanup: из портала техника выходит через меню пользователя, иначе — как в AA-900050-001;
   * закрывает контекст регистрации и удаляет письма подтверждения. Гостевой аккаунт не удаляется.
   */
  override async cleanCase(): Promise<void> {
    if (!this.page.isClosed() && (await this.customersLink.isVisible())) {
      const portal = new TechnicianPortalChooserPage(this.page, data.readEnv('WEB_BASE_URL'));
      await test.step(`Открыть меню пользователя портала техника [адрес=${this.page.url()}]`, () =>
        portal.logOutThroughUserMenu());
    }
    await super.cleanCase();
  }

  /**
   * Сценарий AA-900057-001: подтверждённый пользователь без аккаунтов техника входит,
   * на странице выбора портала нажимает "Access now" в TECHNICIAN — создаётся гостевой аккаунт техника
   * и открывается портал техника.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkGuestTechnicianAccess({
    guestTechnicianAccessPage: login,
    expectedResult,
  }: GuestTechnicianAccessFixtures): Promise<void> {
    await login.submitCaseLogin();
    await login.openTechnicianAccess();
    await login.checkText(login.portalTitle, data.technicianPortalTitle, expectedResult);
  }
}
