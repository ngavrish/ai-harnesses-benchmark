import {
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
  type Response,
} from '@playwright/test';
import type { MailMessage } from '../api/ImapInbox.w6.js';
import { EMPLOYEE_ACTIVE_LOGIN as data } from '../testdata/employeeActiveLogin.w8.js';
import { EmployeeInvitePage } from './EmployeeInvitePage.w8-1.js';
import { WebPageObject } from './WebPageObject.w8-1.js';

type EmployeeActiveLoginFixtures = Parameters<
  Parameters<typeof import('../testdata/employeeActiveLoginFixtures.w8-1.js').test>[2]
>[0];

/** Путь и метод запроса стенда. */
type RequestFilter = { path: string; method: string };

/** Нужные кейсу поля строки ответа GET /api/companyEmployee/list. */
type EmployeeRecord = { email?: string };

/** Нужные кейсу поля ответа GET /api/web-application/operation/info, отправленного приложением. */
type SessionInfo = { user?: { email?: string; roleRealm?: { alias?: string } } };

/** Сессия браузера: код ответа operation/info, Email и роль текущего аккаунта пользователя сессии. */
type Session = { status: number; email: string; role: string };

/**
 * Сравнивает ответ с запросом по пути (без учёта регистра) и методу.
 * @param response Ответ стенда.
 * @param request Путь и метод запроса.
 * @returns true, если ответ относится к запросу.
 */
function isRequestOf(response: Response, request: RequestFilter): boolean {
  return (
    new URL(response.url()).pathname.toLowerCase() === request.path.toLowerCase() &&
    response.request().method() === request.method
  );
}

/** Страница завершения регистрации эмплои по ссылке "Complete registration" из письма-приглашения. */
class CaseInvitee extends WebPageObject {
  /**
   * Связывает страницу завершения регистрации с отдельным профилем браузера.
   * @param page Страница отдельного профиля браузера без сессии.
   */
  constructor(readonly page: Page) {
    super();
  }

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
   * Находит поле формы по имени ("password" или "confirmPassword").
   * @param name Имя поля.
   * @returns Локатор поля.
   */
  getField(name: 'password' | 'confirmPassword'): Locator {
    return this.page.locator(`input[name="${name}"]`);
  }

  /**
   * Находит кнопку "Proceed".
   * @returns Локатор кнопки.
   */
  get proceedButton(): Locator {
    return this.page.locator('app-button').filter({ hasText: /^\s*Proceed\s*$/ });
  }

  /**
   * Находит видимый контейнер юридического документа (Terms of Use, Privacy Policy).
   * @returns Локатор контейнера.
   */
  get legalDocumentContent(): Locator {
    return this.page.locator('app-legal-document-content:visible');
  }

  /**
   * Находит iframe документа, которому приложение уже назначило минимальную высоту.
   * @returns Локатор отрисованного iframe.
   */
  get renderedLegalDocumentFrame(): Locator {
    return this.legalDocumentContent.locator('iframe[style*="min-height"]');
  }

  /**
   * Находит доступную кнопку "Accept" юридического документа.
   * @returns Локатор кнопки.
   */
  get acceptButton(): Locator {
    return this.page.locator('app-button.accept-button:visible:not(.disabled)');
  }

  /**
   * Находит заголовок окна Privacy Policy.
   * @returns Локатор заголовка.
   */
  get privacyTitle(): Locator {
    return this.page.getByText(data.texts.privacy, { exact: false }).first();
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
    const base = data.readEnv('WEB_BASE_URL');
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
      if (data.inviteMail.button.test(text) && URL.canParse(href, base))
        return new URL(href, base).href;
    }
    throw new Error(
      `В письме-приглашении нет ссылки "Complete registration" (${texts.join(' | ')})`,
    );
  }

  /** Ждёт задержку app-button от начала документа: клик раньше 300 мс после загрузки теряется. */
  async waitForClickDelay(): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction((ms) => performance.now() >= ms, data.buttonClickDelayMs);
    });
  }

  /** Прокручивает открытый юридический документ до конца и нажимает ставшую доступной "Accept". */
  async confirmLegalDocument(): Promise<void> {
    await this.waitFor(this.renderedLegalDocumentFrame);
    await this.scrollToBottom(this.legalDocumentContent);
    await this.click(this.acceptButton);
  }

  /**
   * Открывает ссылку письма без сессии, задаёт пароль TEST_PASSWORD, нажимает "Proceed" и принимает
   * показанные стендом Terms of Use и Privacy Policy, пока не появится сообщение об успешной регистрации.
   * @param url Адрес ссылки "Complete registration".
   * @param employeeEmail Адрес эмплои кейса.
   */
  async confirmInvite(url: string, employeeEmail: string): Promise<void> {
    await test.step(`Открыть ссылку письма-приглашения [путь=${new URL(url).pathname}]`, async () => {
      await this.page.goto(url, { timeout: data.portalLoadTimeoutMs });
    });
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
        .waitFor({ timeout: data.portalLoadTimeoutMs });
      if (await this.inviteCompletedMessage.isVisible()) return;
      await this.confirmLegalDocument();
    }
    await this.waitFor(this.inviteCompletedMessage);
  }
}

/**
 * "Manage Employees" техника A для эмплои кейса: поиск строки по Email, приглашение с завершением
 * регистрации по письму, ожидание статуса "Active" и удаление своего эмплои.
 */
class CaseEmployer extends EmployeeInvitePage {
  /** Есть ли строка эмплои кейса в последнем прочитанном списке. */
  hasEmployeeRow = false;

  /**
   * Связывает "Manage Employees" техника A с отдельной страницей и адресом эмплои кейса.
   * @param page Страница отдельного профиля браузера техника A.
   * @param browser Браузер для отдельного профиля, в котором эмплои завершает регистрацию.
   * @param employeeEmail Адрес эмплои кейса с меткой прогона.
   */
  constructor(
    page: Page,
    private readonly browser: Browser,
    override readonly employeeEmail: string,
  ) {
    super(page);
  }

  /**
   * Находит поле поиска "Search by name, email" списка эмплои.
   * @returns Локатор поля.
   */
  get searchInput(): Locator {
    return this.page.locator('input[formcontrolname="search"]');
  }

  /**
   * Находит пункт "Delete employee" (или "Delete invite") открытого меню 3dot.
   * @returns Локатор пункта меню.
   */
  override get deleteInviteMenuItem(): Locator {
    return this.page.getByText(data.texts.deleteEmployee).first();
  }

  /** Вводит "First name", "Last name" и "Email" эмплои кейса в окне "INVITE EMPLOYEE". */
  override async fillInvitee(): Promise<void> {
    await this.fill(this.firstNameInput, data.invitee.firstName);
    await this.fill(this.lastNameInput, data.invitee.lastName);
    await this.fill(this.emailInput, this.employeeEmail, { sensitive: true });
    await this.checkValue(this.emailInput, this.employeeEmail);
  }

  /**
   * Запоминает идентификаторы строк и наличие строки эмплои кейса в ответе списка, который запросило
   * приложение.
   * @param response Ответ GET /api/companyEmployee/list.
   */
  override async readEmployeeList(response: Response): Promise<void> {
    await super.readEmployeeList(response);
    const body = (await response.json().catch(() => ({}))) as unknown;
    this.hasEmployeeRow = this.collectEmployeeRows(body).some(
      (row: EmployeeRecord) => row.email?.toLowerCase() === this.employeeEmail.toLowerCase(),
    );
  }

  /**
   * Ожидает ответ списка эмплои, отфильтрованного поиском по адресу эмплои кейса.
   * @returns Ответ GET /api/companyEmployee/list.
   */
  waitForEmployeeList(): Promise<Response> {
    return this.waitForResponse(
      this.page,
      (r: Response) =>
        isRequestOf(r, data.employeeListRequest) &&
        new URL(r.url()).searchParams.get(data.searchParam) === this.employeeEmail,
    );
  }

  /**
   * Открывает "Manage Employees" и находит строку эмплои кейса поиском "Search by name, email" по его адресу
   * (список постраничный, поиск сохраняется в адресе страницы).
   */
  async openEmployeeRow(): Promise<void> {
    await this.openManageEmployees();
    await this.waitFor(this.searchInput);
    if ((await this.searchInput.inputValue()) === this.employeeEmail) return;
    const list = this.waitForEmployeeList();
    await this.fill(this.searchInput, this.employeeEmail, { sensitive: true });
    await this.readEmployeeList(await list);
  }

  /**
   * Приглашает эмплои кейса кнопкой "Invite employee" и завершает регистрацию по ссылке из письма
   * в отдельном профиле браузера (логин создаётся с паролем TEST_PASSWORD).
   */
  async registerEmployee(): Promise<void> {
    await this.openInviteModal();
    await this.fillInvitee();
    await this.deleteInviteMails();
    await this.sendInvitation();
    const message = await this.waitForInviteMail();
    if (!message)
      throw new Error(`Подготовка: письмо-приглашение не пришло: ${this.mailPollSummary}`);
    const context = await this.browser.newContext();
    try {
      const invitee = new CaseInvitee(await context.newPage());
      await invitee.confirmInvite(invitee.readInviteUrl(message), this.employeeEmail);
    } finally {
      await context.close();
    }
  }

  /** Перезагружает "Manage Employees" и дожидается строки эмплои кейса со статусом "Active". */
  async waitForActiveEmployee(): Promise<void> {
    await this.page.reload({ timeout: data.portalLoadTimeoutMs });
    await this.openEmployeeRow();
    await test.step(`Дождаться строки эмплои кейса в "Manage Employees" [статус=${data.employeeStatus}]`, async () => {
      await this.employeeRow
        .filter({ hasText: data.employeeStatus })
        .waitFor({ timeout: data.portalLoadTimeoutMs });
    });
  }
}

/**
 * Кейс AA-900820-001 глазами зарегистрированного Active эмплои техника A. Preconditions (в отдельных
 * профилях браузера): техник A приглашает эмплои с меткой прогона, эмплои завершает регистрацию по письму,
 * строка эмплои у техника A получает статус "Active"; в профиле теста открыта страница входа без сессии.
 * Сценарий входит эмплои и через "Access now" в блоке "TECHNICIAN" открывает аккаунт эмплои; сведения
 * о сессии читаются из ответа operation/info, который приложение само запрашивает при загрузке страницы.
 * Cleanup выходит из аккаунта, затем удаляет своего эмплои у техника A и письма ему.
 */
export class EmployeeActiveLoginPage extends WebPageObject {
  /** Браузер теста: в нём открываются отдельные профили техника A и регистрации эмплои. */
  browser: Browser | undefined;

  /** Номер повтора теста для адреса эмплои. */
  attempt = 0;

  /** Email эмплои кейса. */
  employeeEmail = '';

  /** "Manage Employees" техника A для эмплои кейса. */
  private employer: CaseEmployer | undefined;

  /** Отдельный профиль браузера техника A. */
  private employerContext: BrowserContext | undefined;

  /**
   * Связывает страницу кейса с браузерной страницей эмплои.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит поле Email формы входа.
   * @returns Локатор поля.
   */
  get loginEmailInput(): Locator {
    return this.page.locator('input[name="email"]');
  }

  /**
   * Находит поле Password формы входа.
   * @returns Локатор поля.
   */
  get loginPasswordInput(): Locator {
    return this.page.locator('input[name="password"]');
  }

  /**
   * Находит кнопку "Log in" формы входа.
   * @returns Локатор кнопки.
   */
  get logInSubmitButton(): Locator {
    return this.page.locator('form app-button').filter({ hasText: data.texts.logIn });
  }

  /**
   * Находит индикатор глобальной загрузки приложения.
   * @returns Локатор индикатора.
   */
  get globalLoading(): Locator {
    return this.page.locator('body.global-loading');
  }

  /**
   * Находит ссылки магазинов приложений экрана выбора портала: они появляются после загрузки пользователя.
   * @returns Локатор ссылок.
   */
  get storeLinks(): Locator {
    return this.page.locator('app-mode-selector .mode-info a[href]');
  }

  /**
   * Находит видимую кнопку "Access now" в блоке TECHNICIAN (вторая копия скрыта на широком экране).
   * @returns Локатор кнопки.
   */
  get technicianAccessNowButton(): Locator {
    return this.page
      .locator('.mode-technician app-button-icon:visible')
      .filter({ hasText: data.texts.accessNow });
  }

  /**
   * Находит видимую ссылку Customers боковой панели портала техника.
   * @returns Локатор ссылки.
   */
  get customersLink(): Locator {
    return this.page.locator('a[href="/wp/customers"]:visible').first();
  }

  /**
   * Находит заголовок портала в шапке ("technician | <компания> (employee)").
   * @returns Локатор заголовка.
   */
  get portalTitle(): Locator {
    return this.page.locator('app-portal-title');
  }

  /**
   * Находит кнопку "Log out" экрана выбора портала.
   * @returns Локатор кнопки.
   */
  get portalSelectorLogOutButton(): Locator {
    return this.page
      .locator('app-mode-selector app-button-icon')
      .filter({ hasText: data.texts.logOut });
  }

  /**
   * Находит шапку меню пользователя портала.
   * @returns Локатор шапки меню.
   */
  get userMenuHeader(): Locator {
    return this.page.locator('app-user-profile-dropdown .header');
  }

  /**
   * Находит пункт "Log out" открытого меню пользователя.
   * @returns Локатор пункта меню.
   */
  get logOutMenuItem(): Locator {
    return this.page
      .locator('app-user-profile-dropdown-menu a, app-user-profile-dropdown-menu li')
      .filter({ hasText: data.texts.logOut })
      .first();
  }

  /**
   * Находит кнопку "Got it!" подсказки о переключении приложений: она перекрывает кнопки справа вверху.
   * @returns Локатор кнопки.
   */
  get switchAppsHintButton(): Locator {
    return this.page.getByText(data.texts.gotIt, { exact: true });
  }

  /**
   * Preconditions: техник A (отдельный профиль браузера) приглашает эмплои кейса, эмплои завершает
   * регистрацию по письму и получает статус "Active"; в профиле теста открыта страница входа без сессии.
   */
  async prepareCase(): Promise<void> {
    const browser = this.browser;
    if (!browser) throw new Error('Подготовка: не передан браузер для отдельных профилей');
    this.employeeEmail = data.buildEmployeeEmail(this.attempt);
    this.employerContext = await browser.newContext();
    const employer = new CaseEmployer(
      await this.employerContext.newPage(),
      browser,
      this.employeeEmail,
    );
    this.employer = employer;
    await employer.logIn();
    await employer.openEmployeeRow();
    if (employer.hasEmployeeRow)
      throw new Error('Подготовка: эмплои с адресом кейса уже существует');
    await employer.registerEmployee();
    await employer.waitForActiveEmployee();
    await test.step(`Открыть страницу стенда [путь=${data.routes.login}]`, async () => {
      await this.page.goto(new URL(data.routes.login, data.readEnv('WEB_BASE_URL')).href, {
        timeout: data.portalLoadTimeoutMs,
      });
    });
    await this.waitFor(this.loginEmailInput);
    // Авторизованного пользователя приложение уводит со страницы входа в портал.
    if (!new URL(this.page.url()).pathname.startsWith(data.routes.login))
      throw new Error('Подготовка: эмплои уже авторизован, ожидалась страница входа без сессии');
  }

  /**
   * Перезагружает текущую страницу и читает сведения о сессии из ответа GET operation/info, который
   * приложение запрашивает при каждой загрузке; тело читается в момент ответа, при сбое — повтор.
   * @returns Код ответа operation/info, Email и роль текущего аккаунта пользователя сессии.
   */
  async readSession(): Promise<Session> {
    return test.step(`Прочитать сведения о сессии после перезагрузки страницы [запрос=${data.infoRequest.path}]`, async () => {
      let lastError: unknown;
      for (let attempt = 1; attempt <= data.infoReadAttempts; attempt++) {
        let session: Session | undefined;
        const info = this.page.waitForResponse(
          async (r: Response) => {
            if (!isRequestOf(r, data.infoRequest)) return false;
            const body = (await r.json().catch(() => undefined)) as SessionInfo | undefined;
            if (r.ok() && !body) return false;
            session = {
              status: r.status(),
              email: (body?.user?.email ?? '').toLowerCase(),
              role: body?.user?.roleRealm?.alias ?? '',
            };
            return true;
          },
          { timeout: data.portalLoadTimeoutMs },
        );
        info.catch(() => undefined);
        try {
          await this.page
            .reload({ waitUntil: 'commit', timeout: data.portalLoadTimeoutMs })
            .catch((error: unknown) => {
              if (!String(error).includes('ERR_ABORTED')) throw error;
            });
          await info;
          if (session) return session;
        } catch (error) {
          lastError = error;
        }
      }
      throw new Error(`Сведения о сессии не прочитаны: ${String(lastError)}`);
    });
  }

  /** Ждёт задержку app-button от начала документа: клик раньше 300 мс после загрузки теряется. */
  async waitForClickDelay(): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction((ms) => performance.now() >= ms, data.buttonClickDelayMs);
    });
  }

  /**
   * Шаг 1: в профиле теста вводит Email и пароль эмплои кейса, нажимает "Log in" и дожидается портала.
   * @returns Ответ POST /api/account/login, отправленный приложением.
   */
  async logInAsActiveEmployee(): Promise<Response> {
    await this.fill(this.loginEmailInput, this.employeeEmail, { sensitive: true });
    await this.fill(this.loginPasswordInput, data.readEnv('TEST_PASSWORD'), { sensitive: true });
    await this.checkValue(this.loginEmailInput, this.employeeEmail);
    await this.waitForClickDelay();
    // Ответ входа приходит раньше, чем загружается портал: ожидание подключается до нажатия "Log in"
    // и ограничено временем загрузки портала, а не таймаутом одного действия.
    const response = this.page.waitForResponse((r: Response) => isRequestOf(r, data.loginRequest), {
      timeout: data.portalLoadTimeoutMs,
    });
    await this.click(this.logInSubmitButton);
    await test.step(`Дождаться портала после входа [путь=${data.routes.portal}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.portal), {
        timeout: data.portalLoadTimeoutMs,
      });
      await this.globalLoading.waitFor({ state: 'detached', timeout: data.portalLoadTimeoutMs });
    });
    return response;
  }

  /**
   * Шаг 2: дожидается экрана выбора портала (или портала техника) и нажимает "Access now" в блоке
   * TECHNICIAN, затем дожидается загрузки портала техника.
   */
  async openTechnicianPortal(): Promise<void> {
    await this.storeLinks
      .first()
      .or(this.customersLink)
      .first()
      .waitFor({ timeout: data.portalLoadTimeoutMs });
    if (await this.storeLinks.first().isVisible()) {
      // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
      await this.click(this.technicianAccessNowButton);
    }
    await test.step(`Дождаться загрузки портала техника [элемент=${this.customersLink}]`, async () => {
      await this.customersLink.waitFor({ timeout: data.portalLoadTimeoutMs });
      await this.globalLoading.waitFor({ state: 'detached', timeout: data.portalLoadTimeoutMs });
    });
  }

  /** Закрывает подсказку "You can switch between applications here." кнопкой "Got it!", если она показана. */
  async closeSwitchAppsHint(): Promise<void> {
    if (!(await this.switchAppsHintButton.isVisible())) return;
    await this.click(this.switchAppsHintButton);
    await this.waitFor(this.switchAppsHintButton, 'hidden');
  }

  /** Дожидается страницы входа после выхода из аккаунта. */
  async waitForLoginPage(): Promise<void> {
    await test.step(`Дождаться страницы входа [путь=${data.routes.login}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.login), {
        timeout: data.portalLoadTimeoutMs,
      });
    });
  }

  /**
   * Cleanup: выходит из аккаунта эмплои ("Log out" экрана выбора портала или меню пользователя), затем
   * техник A удаляет своего эмплои и письма ему; профиль техника A закрывается.
   */
  async cleanUpCase(): Promise<void> {
    const employer = this.employer;
    try {
      if (await this.portalSelectorLogOutButton.isVisible()) {
        await this.waitFor(this.storeLinks.first());
        await this.click(this.portalSelectorLogOutButton);
        await this.waitForLoginPage();
      } else if (await this.userMenuHeader.isVisible()) {
        await this.closeSwitchAppsHint();
        await this.click(this.userMenuHeader);
        await this.click(this.logOutMenuItem);
        await this.waitForLoginPage();
      }
    } catch (error) {
      test.info().annotations.push({
        type: 'cleanup-warning',
        description: `Выход из аккаунта не выполнен: ${String(error)}`,
      });
    }
    try {
      if (!employer) return;
      try {
        await employer.openEmployeeRow();
        if (employer.hasEmployeeRow) await employer.deleteInvite();
      } finally {
        await employer.deleteInviteMails();
      }
    } finally {
      await this.employerContext?.close();
    }
  }

  /**
   * Сценарий AA-900820-001: зарегистрированный Active эмплои входит и через "Access now" в блоке
   * "TECHNICIAN" попадает на страницу аккаунта эмплои.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkActiveEmployeeLogin({
    employeeActiveLoginPage: employee,
    expectedResult,
  }: EmployeeActiveLoginFixtures): Promise<void> {
    // Шаг 1: войти пользователем эмплои кейса.
    const loginResponse = await employee.logInAsActiveEmployee();
    await employee.checkEqual(
      loginResponse.ok(),
      true,
      `Успешность ${data.loginRequest.method} ${data.loginRequest.path}`,
      data.expected.loggedIn,
    );
    await employee.checkUrl(employee.page, data.portalUrl, {}, data.expected.loggedIn);
    const session = await employee.readSession();
    await employee.checkEqual(
      session.status,
      200,
      'Код ответа сведений о сессии (operation/info)',
      data.expected.loggedIn,
    );
    await employee.checkEqual(
      session.email,
      employee.employeeEmail.toLowerCase(),
      'Email пользователя сессии',
      data.expected.loggedIn,
    );

    // Шаг 2: "Access now" в блоке "TECHNICIAN".
    await employee.openTechnicianPortal();
    await employee.checkUrl(employee.page, data.customersUrl, {}, data.expected.employeeAccount);
    await employee.checkTextContains(
      employee.portalTitle,
      data.texts.employeePortalTitle,
      data.expected.employeeAccount,
    );
    const account = await employee.readSession();
    await employee.checkEqual(
      account.role,
      data.employeeRole,
      'Роль текущего аккаунта пользователя (operation/info)',
      expectedResult,
    );
  }
}
