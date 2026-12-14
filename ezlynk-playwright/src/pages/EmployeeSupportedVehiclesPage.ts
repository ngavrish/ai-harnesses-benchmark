import { test, type Locator, type Page } from '@playwright/test';
import type { MailMessage } from '../api/ImapInbox.js';
import { EMPLOYEE_SUPPORTED_VEHICLES as data } from '../testdata/employeeSupportedVehicles.js';
import { EmployeeInvitePage } from './EmployeeInvitePage.js';
import { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.js';
import { expect } from '../ui/failureEvidence.js';
import { SupportedVehiclesPage } from './SupportedVehiclesPage.js';

/** Ожидание заголовка портала эмплои после входа. */
const PORTAL_TITLE_TIMEOUT_MS = 30000;

type EmployeeSupportedVehiclesFixtures = Parameters<
  Parameters<typeof import('../testdata/employeeSupportedVehiclesFixtures.js').test>[2]
>[0];

/** Состояние вкладки типа машин после её открытия. */
type VehicleTabState = { tab: string; activeTab: string; hasVehicles: boolean };

/** "Manage Employees" техника A: приглашение эмплои кейса и письма ему. */
class CaseEmployeeInvite extends EmployeeInvitePage {
  /** Email эмплои кейса. */
  override readonly employeeEmail = data.buildEmployeeEmail();

  /** Вводит "First name", "Last name" и "Email" эмплои кейса в окне "INVITE EMPLOYEE". */
  override async fillInvitee(): Promise<void> {
    await this.fill(this.firstNameInput, data.invitee.firstName);
    await this.fill(this.lastNameInput, data.invitee.lastName);
    await this.fill(this.emailInput, this.employeeEmail, { sensitive: true });
    await this.checkValue(this.emailInput, this.employeeEmail);
  }
}

/** Вход по коду ответа, роли аккаунтов и приём приглашения эмплои по ссылке из письма. */
export class CaseEmployeeAccount extends GuestTechnicianRegistrationPage {
  /**
   * Находит поле Email страницы завершения регистрации эмплои.
   * @returns Локатор поля.
   */
  get inviteEmailInput(): Locator {
    return this.page.locator('input[formcontrolname="email"]');
  }

  /**
   * Находит первое поле пароля страницы завершения регистрации эмплои.
   * @returns Локатор поля.
   */
  get invitePasswordInput(): Locator {
    return this.page.locator('input[type="password"]').first();
  }

  /**
   * Находит сообщение об успешной регистрации эмплои ("You've successfully completed the registration").
   * @returns Локатор сообщения.
   */
  get inviteCompletedMessage(): Locator {
    return this.page.getByText(data.inviteMail.completed).first();
  }

  /**
   * Достаёт из HTML письма-приглашения адрес ссылки "Complete registration".
   * @param message Письмо-приглашение.
   * @returns Адрес ссылки.
   */
  readInviteUrl(message: MailMessage): string {
    const texts: string[] = [];
    for (const match of message.html.matchAll(
      /<a\b[^>]*href\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi,
    )) {
      const href = (match[2] ?? '').replace(/&amp;/g, '&');
      const text = (match[3] ?? '')
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .trim();
      texts.push(text);
      if (data.inviteMail.button.test(text) && URL.canParse(href, this.page.url()))
        return new URL(href, this.page.url()).href;
    }
    throw new Error(
      `В письме-приглашении нет ссылки "Complete registration" (${texts.join(' | ')})`,
    );
  }

  /**
   * Открывает ссылку письма без сессии, задаёт пароль TEST_PASSWORD, нажимает "Proceed" и принимает
   * показанные стендом Terms of Use и Privacy Policy, пока не появится сообщение об успешной регистрации.
   * @param url Адрес ссылки "Complete registration".
   * @param employeeEmail Адрес эмплои кейса.
   */
  async confirmInvite(url: string, employeeEmail: string): Promise<void> {
    await this.page.context().clearCookies();
    await this.openRoute(url);
    await this.waitFor(this.invitePasswordInput);
    await this.checkValue(this.inviteEmailInput, employeeEmail);
    await this.fill(this.getField('password'), data.readEnv('TEST_PASSWORD'), { sensitive: true });
    await this.fill(this.getField('confirmPassword'), data.readEnv('TEST_PASSWORD'), {
      sensitive: true,
    });
    await this.waitForClickDelay();
    await this.click(this.proceedButton);
    for (const next of [this.renderedLegalDocumentFrame, this.privacyTitle]) {
      await this.inviteCompletedMessage
        .or(next)
        .first()
        .waitFor({ timeout: data.pageLoadTimeoutMs });
      if (await this.inviteCompletedMessage.isVisible()) return;
      await this.confirmLegalDocument();
    }
    await this.waitFor(this.inviteCompletedMessage);
  }
}

/**
 * Страница "Supported Vehicles" глазами эмплои техника A (AA-901115-001).
 * Preconditions готовят эмплои кейса (при отсутствии техник A приглашает его через "INVITE EMPLOYEE",
 * эмплои принимает приглашение по письму с паролем TEST_PASSWORD) и входят им на "Customers".
 * Cleanup кейсом не требуется; удаляются только письма-приглашения, если приглашение отправлялось.
 * Эмплои не удаляется: он переиспользуется прогонами.
 */
export class EmployeeSupportedVehiclesPage extends SupportedVehiclesPage {
  /** Email эмплои кейса. */
  readonly employeeEmail = data.buildEmployeeEmail();

  /** Вход эмплои по коду ответа, роли аккаунтов и приём приглашения. */
  private readonly account: CaseEmployeeAccount;

  /** Приглашение техника A, письма которого удаляются в Cleanup. */
  private invite?: CaseEmployeeInvite;

  /**
   * Связывает страницу кейса с браузерной страницей эмплои.
   * @param page Браузерная страница теста.
   */
  constructor(page: Page) {
    super(page);
    this.account = new CaseEmployeeAccount(page, data.readEnv('WEB_BASE_URL'));
  }

  /**
   * Находит заголовок портала ("TECHNICIAN | AUTOTESTER (EMPLOYEE)" у эмплои техника A).
   * @returns Локатор заголовка.
   */
  get portalTitle(): Locator {
    return this.page.locator('app-portal-title').first();
  }

  /**
   * Preconditions: эмплои кейса существует (иначе приглашается), вход им на стартовую страницу "Customers".
   */
  override async prepareCase(): Promise<void> {
    await this.ensureEmployee();
    await super.prepareCase();
    // Заголовок портала дорисовывается после загрузки пользователя: сразу после входа он пустой.
    const shown = await expect(this.portalTitle)
      .toHaveText(data.employeePortalTitle, { timeout: PORTAL_TITLE_TIMEOUT_MS })
      .then(
        () => true,
        () => false,
      );
    const title = await this.readVisibleText(this.portalTitle, 'заголовок портала');
    if (!shown) throw new Error(`Сессия кейса не эмплои техника A: заголовок портала "${title}"`);
  }

  /**
   * Входит эмплои кейса и на выборе портала нажимает "Access now" в блоке TECHNICIAN.
   */
  override async logIn(): Promise<void> {
    const code = await this.account.submitLogin(this.employeeEmail);
    if (code !== data.loginCodes.ok) throw new Error(`Эмплои кейса не вошёл: код входа ${code}`);
    if (!this.page.url().includes(data.routes.onboarding)) return;
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitFor(this.account.storeLinks.first());
    await this.click(this.account.technicianAccessNowButton);
    await test.step(`Дождаться выхода из выбора портала [путь=${data.routes.onboarding}]`, async () => {
      await this.page.waitForURL(
        (url) =>
          url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding),
        { timeout: data.pageLoadTimeoutMs, waitUntil: 'commit' },
      );
    });
  }

  /**
   * Проверяет вход эмплои кейса; если логина нет, техник A приглашает эмплои, а эмплои принимает
   * приглашение по письму. Другой код входа или отсутствие аккаунта эмплои — ошибка подготовки.
   */
  async ensureEmployee(): Promise<void> {
    let code = await this.account.submitLogin(this.employeeEmail);
    const invited = code === data.loginCodes.unknownEmail;
    if (invited) {
      await this.registerEmployee();
      code = await this.account.submitLogin(this.employeeEmail);
    }
    test.info().annotations.push({
      type: 'prep',
      description: `${invited ? 'Эмплои кейса приглашён техником A' : 'Эмплои кейса уже существует'}; код входа ${code}`,
    });
    if (code !== data.loginCodes.ok)
      throw new Error(`Адрес эмплои кейса непригоден: код входа ${code}`);
    const roles = await this.account.readAccountRoles();
    if (!roles.includes(data.employeeRole))
      throw new Error(
        `У адреса эмплои кейса нет аккаунта ${data.employeeRole}: ${roles.join(', ')}`,
      );
  }

  /**
   * Техник A приглашает эмплои кейса через "INVITE EMPLOYEE"; эмплои открывает ссылку письма
   * и задаёт пароль TEST_PASSWORD.
   */
  async registerEmployee(): Promise<void> {
    await this.page.context().clearCookies();
    const invite = new CaseEmployeeInvite(this.page);
    this.invite = invite;
    await invite.prepareCase();
    await invite.openInviteModal();
    await invite.fillInvitee();
    await invite.sendInvitation();
    const message = await invite.waitForInviteMail();
    if (!message) throw new Error(`Письмо-приглашение не пришло: ${invite.mailPollSummary}`);
    await this.account.confirmInvite(this.account.readInviteUrl(message), this.employeeEmail);
  }

  /** Cleanup: удаляет письма-приглашения эмплои кейса, если приглашение отправлялось. */
  async cleanUpCase(): Promise<void> {
    if (this.invite) await this.invite.deleteInviteMails();
  }

  /**
   * Сценарий AA-901115-001: эмплои открывает "Supported Vehicles" в боковом меню (1.1–1.4)
   * и просматривает вкладки "DIESEL VEHICLES", "GASOLINE VEHICLES", "OTHER VEHICLES" (2.1).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkEmployeeSupportedVehicles({
    employeeSupportedVehiclesPage: page,
    expectedResult,
  }: EmployeeSupportedVehiclesFixtures): Promise<void> {
    // Шаг 1: Supported Vehicles в боковом меню.
    await page.openSupportedVehicles();
    const rows = await page.readVehicleCount();
    await page.checkMinimum(rows, 1, 'Строки машин', data.expected.vehicleList);
    const model = await page.readVisibleText(page.modelHeader, data.columns.model);
    await page.checkEqual(model, data.columns.model, 'Столбец Model', data.expected.modelColumn);
    const calId = await page.readVisibleText(page.calIdHeader, data.columns.calId);
    await page.checkEqual(calId, data.columns.calId, 'Столбец Cal ID', data.expected.calIdColumn);
    const tokens = await page.readVisibleText(page.tokensHeader, data.columns.tokens);
    await page.checkEqual(
      tokens,
      data.columns.tokens,
      'Группа Tokens For 1 Lynk',
      data.expected.tokenColumns,
    );
    const plans = await page.readTokenPlanHeaders();
    await page.checkDeepEqual(
      plans,
      data.columns.tokenPlans,
      'Столбцы Tokens For 1 Lynk',
      data.expected.tokenColumns,
    );
    // Шаг 2: просмотр вкладок по типам машин.
    const states: VehicleTabState[] = [];
    for (const tab of data.tabs) states.push(await page.openVehicleTab(tab));
    await page.checkDeepEqual(
      states,
      data.tabs.map((tab) => ({ tab, activeTab: tab, hasVehicles: true })),
      'Вкладки типов машин',
      expectedResult,
    );
  }
}
