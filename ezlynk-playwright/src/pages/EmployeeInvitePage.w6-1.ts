import { test, type Locator, type Page, type Response } from '@playwright/test';
import { setTimeout as delay } from 'node:timers/promises';
import { ImapInbox, type MailMessage } from '../api/ImapInbox.w6.js';
import { EMPLOYEE_INVITE as data } from '../testdata/employeeInvite.w5.js';
import { WebPageObject } from './WebPageObject.w6-1.js';

type EmployeeInviteFixtures = Parameters<
  Parameters<typeof import('../testdata/employeeInviteFixtures.w6-1.js').test>[2]
>[0];

/** Строка ответа GET /api/companyEmployee/list. */
type EmployeeRow = { id?: number | string; email?: string };

/** Фильтр запроса по пути и методу. */
type RequestFilter = { path: string; method: string };

/**
 * Страница "Manage Employees" техника A для кейса AA-900812-001.
 * Preconditions входят техником A и открывают "Manage Employees" без строки приглашаемого;
 * сценарий приглашает эмплои и проверяет письмо о регистрации по IMAP; Cleanup удаляет приглашение и письма.
 */
export class EmployeeInvitePage extends WebPageObject {
  readonly employeeEmail = data.buildEmployeeEmail();

  /** "First name" и "Last name" приглашаемого (подклассы кейсов задают свои). */
  protected readonly invitee: { firstName: string; lastName: string } = data.invitee;
  /** Текст письма для поиска на сервере IMAP (сужает выборку в загруженных ящиках); по умолчанию не задан. */
  protected readonly inviteMailSearchText: string | undefined = undefined;

  /** Итог ожидания письма (число опросов и ошибок IMAP), если письмо не пришло. */
  mailPollSummary = '';

  /** Время отправки приглашения: от него ищутся письма. */
  private inviteSentAt = new Date();
  /** Идентификаторы строк приглашаемого из последнего прочитанного списка эмплои. */
  private employeeIds: string[] = [];
  private readonly mailbox = new ImapInbox({
    host: data.readEnv('MAIL_IMAP_HOST'),
    user: data.readEnv('MAIL_IMAP_USER'),
    password: data.readEnv('MAIL_IMAP_PASSWORD'),
  });

  /**
   * Связывает страницу кейса с браузерной страницей техника.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит индикатор глобальной загрузки приложения.
   * @returns Локатор индикатора.
   */
  get globalLoading(): Locator {
    return this.page.locator('body.global-loading');
  }

  /**
   * Находит пункт "Settings" боковой панели.
   * @returns Локатор пункта.
   */
  get settingsMenu(): Locator {
    return this.page.getByRole('button', { name: data.texts.settingsMenu });
  }

  /**
   * Находит пункт "Manage Employees" раскрытого меню "Settings".
   * @returns Локатор пункта.
   */
  get manageEmployeesMenuItem(): Locator {
    return this.page.getByRole('link', { name: data.texts.manageEmployees, exact: true });
  }

  /**
   * Находит кнопку "Got it!" подсказки "You can switch between applications here.".
   * @returns Локатор кнопки.
   */
  get switchAppsHintButton(): Locator {
    return this.page.getByText(data.texts.gotIt, { exact: true });
  }

  /**
   * Находит кнопку "Invite employee".
   * @returns Локатор кнопки.
   */
  get inviteEmployeeButton(): Locator {
    return this.page.locator('app-button-icon.button-invite');
  }

  /**
   * Находит модальное окно "INVITE EMPLOYEE" (хост окна может быть нулевого размера).
   * @returns Локатор окна.
   */
  get inviteModal(): Locator {
    return this.page.locator('app-modal-responsive').filter({ has: this.inviteModalTitle });
  }

  /**
   * Находит заголовок модального окна "INVITE EMPLOYEE".
   * @returns Локатор заголовка.
   */
  get inviteModalTitle(): Locator {
    return this.page.locator('app-modal-title .title').filter({ hasText: data.texts.inviteTitle });
  }

  /**
   * Находит поле "First name" окна "INVITE EMPLOYEE".
   * @returns Локатор поля.
   */
  get firstNameInput(): Locator {
    return this.inviteModal.locator('input[name="firstName"]');
  }

  /**
   * Находит поле "Last name" окна "INVITE EMPLOYEE".
   * @returns Локатор поля.
   */
  get lastNameInput(): Locator {
    return this.inviteModal.locator('input[name="lastName"]');
  }

  /**
   * Находит поле "Email" окна "INVITE EMPLOYEE".
   * @returns Локатор поля.
   */
  get emailInput(): Locator {
    return this.inviteModal.locator('input[name="email"]');
  }

  /**
   * Находит кнопку "Send invitation".
   * @returns Локатор кнопки.
   */
  get sendInvitationButton(): Locator {
    return this.inviteModal.locator('app-button').filter({ hasText: data.texts.sendInvitation });
  }

  /**
   * Находит строку приглашаемого эмплои в списке "Manage Employees".
   * @returns Локатор строки.
   */
  get employeeRow(): Locator {
    return this.page
      .locator('app-table-body-row')
      .filter({ has: this.page.locator('.email', { hasText: this.employeeEmail }) });
  }

  /**
   * Находит кнопку меню 3dot строки приглашаемого.
   * @returns Локатор кнопки меню.
   */
  get employeeRowMenu(): Locator {
    return this.employeeRow.locator('app-context-menu').first();
  }

  /**
   * Находит пункт "Delete invite" открытого меню 3dot.
   * @returns Локатор пункта меню.
   */
  get deleteInviteMenuItem(): Locator {
    return this.page.getByText(data.texts.deleteInvite, { exact: true });
  }

  /**
   * Находит кнопку "Delete" окна "DELETE THIS EMPLOYEE?".
   * @returns Локатор кнопки.
   */
  get deleteConfirmButton(): Locator {
    return this.page
      .locator('app-modal-responsive app-button')
      .filter({ hasText: data.texts.deleteConfirm })
      .first();
  }

  /**
   * Preconditions: техник A авторизован, открыта "Manage Employees" без приглашения
   * и без писем приглашаемому (остатки прошлых прогонов удаляются).
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openManageEmployees();
    if (this.employeeIds.length > 0) {
      await this.deleteInvite();
      await this.openManageEmployees();
    }
    await this.deleteInviteMails();
  }

  /** Выполняет вход техником A и выбирает портал TECHNICIAN. */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.credentials;
    await test.step(`Открыть форму входа [учётная_запись=${'TECH_A_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.pageLoadTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.pageLoadTimeoutMs });
    });
    if (!this.page.url().includes(data.routes.onboarding)) return;
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitFor(this.page.locator('a[href*="play.google.com"]').first());
    await this.click(this.page.getByText('Access now', { exact: true }).first());
    await test.step(`Дождаться выхода из выбора портала [путь=${data.routes.onboarding}]`, async () => {
      await this.page.waitForURL(
        (url) =>
          url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding),
        { timeout: data.pageLoadTimeoutMs, waitUntil: 'commit' },
      );
    });
  }

  /**
   * Открывает "Customers" и дожидается списка клиентов, данных пользователя и спиннера:
   * до этого клики по боковой панели теряются.
   */
  async openCustomers(): Promise<void> {
    await test.step(`Открыть страницу стенда [путь=${data.routes.customers}]`, async () => {
      const customersLoaded = this.page.waitForResponse(
        (response) => this.isRequest(response, data.customerListRequest),
        { timeout: data.pageLoadTimeoutMs },
      );
      await this.page.goto(new URL(data.routes.customers, this.page.url()).href, {
        timeout: data.pageLoadTimeoutMs,
      });
      await customersLoaded;
      await this.globalLoading.waitFor({ state: 'detached', timeout: data.pageLoadTimeoutMs });
      await this.page
        .locator('.loading-spinner-container-new')
        .first()
        .waitFor({ state: 'hidden', timeout: data.pageLoadTimeoutMs });
      await this.settingsMenu.waitFor({ timeout: data.pageLoadTimeoutMs });
    });
  }

  /** Открывает "Manage Employees" через боковое меню "Settings" и читает список эмплои. */
  async openManageEmployees(): Promise<void> {
    await this.openCustomers();
    await this.closeSwitchAppsHint();
    await this.click(this.settingsMenu);
    await this.waitForRenderedClickDelay(this.manageEmployeesMenuItem);
    const list = this.waitForResponse(this.page, (r: Response) =>
      this.isRequest(r, data.employeeListRequest),
    );
    await this.click(this.manageEmployeesMenuItem);
    await test.step(`Дождаться страницы [путь=${data.routes.manageEmployees}]`, async () => {
      await this.page.waitForURL((url) => url.pathname === data.routes.manageEmployees, {
        timeout: data.pageLoadTimeoutMs,
      });
    });
    await this.readEmployeeList(await list);
  }

  /**
   * Сравнивает ответ с запросом по пути (без учёта регистра) и методу.
   * @param response Ответ стенда.
   * @param request Путь и метод запроса.
   * @returns true, если ответ относится к запросу.
   */
  isRequest(response: Response, request: RequestFilter): boolean {
    return (
      new URL(response.url()).pathname.toLowerCase() === request.path.toLowerCase() &&
      response.request().method() === request.method
    );
  }

  /**
   * Запоминает идентификаторы строк приглашаемого из ответа GET /api/companyEmployee/list.
   * @param response Ответ списка.
   */
  async readEmployeeList(response: Response): Promise<void> {
    const body = (await response.json().catch(() => ({}))) as unknown;
    this.employeeIds = this.collectEmployeeRows(body)
      .filter((row) => row.email?.toLowerCase() === this.employeeEmail.toLowerCase())
      .map((row) => String(row.id));
  }

  /**
   * Собирает строки эмплои из тела ответа списка (массив либо объект с массивом).
   * @param body Тело ответа.
   * @returns Строки с Email.
   */
  collectEmployeeRows(body: unknown): EmployeeRow[] {
    if (Array.isArray(body))
      return body.filter(
        (row): row is EmployeeRow => typeof row === 'object' && row !== null && 'email' in row,
      );
    if (typeof body === 'object' && body !== null)
      return Object.values(body).flatMap((value) => this.collectEmployeeRows(value));
    return [];
  }

  /** Закрывает подсказку "You can switch between applications here." кнопкой "Got it!", если она показана. */
  async closeSwitchAppsHint(): Promise<void> {
    if (!(await this.switchAppsHintButton.isVisible())) return;
    await this.click(this.switchAppsHintButton);
    await this.waitFor(this.switchAppsHintButton, 'hidden');
  }

  /**
   * Дожидается появления кнопки и задержки app-button после её отрисовки (в браузерном времени).
   * @param button Кнопка, которую предстоит нажать.
   */
  async waitForRenderedClickDelay(button: Locator): Promise<void> {
    await this.waitFor(button);
    await test.step(`Дождаться задержки кнопки после отрисовки [мс=${data.buttonClickDelayMs}]`, async () => {
      const renderedAt = await this.page.evaluate(() => performance.now());
      await this.page.waitForFunction(
        (since) => performance.now() >= since,
        renderedAt + data.buttonClickDelayMs,
      );
    });
  }

  /** Шаг 1: нажимает "Invite employee". */
  async openInviteModal(): Promise<void> {
    await this.closeSwitchAppsHint();
    await this.waitForRenderedClickDelay(this.inviteEmployeeButton);
    await this.click(this.inviteEmployeeButton);
  }

  /** Шаг 2: вводит "First name", "Last name" и "Email" приглашаемого. */
  async fillInvitee(): Promise<void> {
    await this.fill(this.firstNameInput, this.invitee.firstName);
    await this.fill(this.lastNameInput, this.invitee.lastName);
    await this.fill(this.emailInput, this.employeeEmail, { sensitive: true });
    await this.checkValue(this.emailInput, this.employeeEmail);
  }

  /** Шаг 3: нажимает "Send invitation" и дожидается успешного POST приглашения и списка. */
  async sendInvitation(): Promise<void> {
    await this.waitForRenderedClickDelay(this.sendInvitationButton);
    this.inviteSentAt = new Date();
    const response = this.waitForResponse(this.page, (r: Response) =>
      this.isRequest(r, data.inviteRequest),
    );
    await this.click(this.sendInvitationButton);
    await this.checkEqual(
      (await response).ok(),
      true,
      `Успешность ${data.inviteRequest.method} ${data.inviteRequest.path}`,
    );
    await this.waitFor(this.firstNameInput, 'hidden');
  }

  /**
   * Удаляет приглашение: меню 3dot строки приглашаемого → "Delete invite" → "Delete"
   * в окне "DELETE THIS EMPLOYEE?".
   */
  async deleteInvite(): Promise<void> {
    await this.closeSwitchAppsHint();
    await this.waitForRenderedClickDelay(this.employeeRowMenu);
    await this.click(this.employeeRowMenu);
    await this.waitForRenderedClickDelay(this.deleteInviteMenuItem);
    await this.click(this.deleteInviteMenuItem);
    await this.waitForRenderedClickDelay(this.deleteConfirmButton);
    const response = this.waitForResponse(
      this.page,
      (r: Response) =>
        new URL(r.url()).pathname
          .toLowerCase()
          .startsWith(data.deleteEmployeeRequest.pathPrefix.toLowerCase()) &&
        r.request().method() === data.deleteEmployeeRequest.method,
    );
    await this.click(this.deleteConfirmButton);
    await this.checkEqual(
      (await response).ok(),
      true,
      `Успешность ${data.deleteEmployeeRequest.method} ${data.deleteEmployeeRequest.pathPrefix}{id}`,
    );
  }

  /** Cleanup: удаляет приглашение приглашаемому, если оно есть в списке "Manage Employees". */
  async deleteInvitation(): Promise<void> {
    await this.openManageEmployees();
    if (this.employeeIds.length > 0) await this.deleteInvite();
  }

  /**
   * Ищет письма, адресованные приглашаемому, с запасом в сутки до отправки приглашения.
   * @returns Найденные письма.
   */
  findInviteMails(): Promise<MailMessage[]> {
    return this.mailbox.findMails({
      recipient: this.employeeEmail,
      since: new Date(this.inviteSentAt.getTime() - 24 * 60 * 60 * 1000),
      ...(this.inviteMailSearchText ? { text: this.inviteMailSearchText } : {}),
    });
  }

  /**
   * Шаг 4: опрашивает ящик по IMAP, пока не придёт письмо приглашаемому; сбои IMAP учитываются.
   * @returns Самое новое письмо приглашаемому либо undefined, если за время ожидания писем нет.
   */
  async waitForInviteMail(): Promise<MailMessage | undefined> {
    return test.step(`Дождаться письма по IMAP [приглашаемый=${this.invitee.firstName}, ожидание_мс=${data.inviteMail.waitMs}]`, async () => {
      const deadline = Date.now() + data.inviteMail.waitMs;
      const errors: string[] = [];
      let polls = 0;
      for (;;) {
        polls++;
        try {
          const latest = (await this.findInviteMails()).sort((a, b) => b.uid - a.uid)[0];
          if (latest) return latest;
        } catch (error) {
          errors.push(error instanceof Error ? error.message : String(error));
        }
        if (Date.now() >= deadline) {
          this.mailPollSummary = `опросов ${polls}, ошибок IMAP ${errors.length}${errors.length ? `, последняя: ${errors.at(-1)}` : ''}`;
          test.info().annotations.push({
            type: 'imap',
            description: `Писем приглашаемому нет: ${this.mailPollSummary}`,
          });
          return undefined;
        }
        await delay(data.inviteMail.pollIntervalMs);
      }
    });
  }

  /**
   * Переводит тело письма в текст: без стилей, тегов и HTML-сущностей, с одиночными пробелами.
   * @param message Письмо.
   * @returns Тема и текст письма.
   */
  readMailText(message: MailMessage): string {
    const text = `${message.html} ${message.text}`
      .replace(/<(style|script|head)\b[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/\s+/g, ' ')
      .trim();
    return `${message.subject} ${text}`;
  }

  /** Удаляет из ящика письма приглашаемому; сбой IMAP повторяется, затем записывается предупреждением. */
  async deleteInviteMails(): Promise<void> {
    await test.step(`Очистить ящик от писем приглашаемому [приглашаемый=${this.invitee.firstName}]`, async () => {
      let lastError: unknown;
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          await this.mailbox.deleteMails(await this.findInviteMails());
          return;
        } catch (error) {
          lastError = error;
        }
      }
      test.info().annotations.push({
        type: 'cleanup-warning',
        description: `Письма приглашаемому не удалены: ${lastError instanceof Error ? lastError.message : String(lastError)}`,
      });
    });
  }

  /**
   * Сценарий AA-900812-001: приглашение эмплои на незанятый Email — окно "INVITE EMPLOYEE",
   * приглашение в списке "Manage Employees" и письмо о регистрации эмплои в ящике.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkInviteSendsRegistrationMail({
    employeeInvitePage: employees,
    expectedResult,
  }: EmployeeInviteFixtures): Promise<void> {
    // Шаг 1: "Invite employee".
    await employees.openInviteModal();
    await employees.checkVisibility(employees.inviteModalTitle, data.expected.inviteModalOpened);
    // Шаг 2: "First name", "Last name", "Email".
    await employees.fillInvitee();
    // Шаг 3: "Send invitation".
    await employees.sendInvitation();
    await employees.checkVisibility(employees.employeeRow, data.expected.invitationListed);
    // Шаг 4: письма приглашаемому в ящике.
    const message = await employees.waitForInviteMail();
    const text = message ? employees.readMailText(message) : '';
    if (message) {
      test
        .info()
        .annotations.push({ type: 'invite-mail', description: `Тема: ${message.subject}` });
      await test
        .info()
        .attach('Текст письма приглашаемому', { body: text, contentType: 'text/plain' });
    }
    await employees.checkPattern(
      text,
      data.inviteMail.registrationText,
      `Письмо о регистрации эмплои приглашаемому${employees.mailPollSummary ? ` (не пришло: ${employees.mailPollSummary})` : ''}`,
      expectedResult,
    );
  }
}
