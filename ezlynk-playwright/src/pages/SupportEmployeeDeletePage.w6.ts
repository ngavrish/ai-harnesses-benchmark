import { test, type Locator, type Page, type Response } from '@playwright/test';
import { ImapInbox, type MailMessage } from '../api/ImapInbox.w2.js';
import { SUPPORT_EMPLOYEE_DELETE as data } from '../testdata/supportEmployeeDelete.w6.js';
import { expect } from '../ui/failureEvidence.js';
import type { SupportEmployeeGuestTechnician } from './SupportEmployeeGuestTechnician.w6.js';
import { WebPageObject } from './WebPageObject.w6-1.js';

type SupportEmployeeDeleteFixtures = Parameters<
  Parameters<typeof import('../testdata/supportEmployeeDeleteFixtures.w6.js').test>[2]
>[0];

/** Путь и метод запроса стенда. */
type RequestFilter = { path: string; method: string };

/** Строка ответа GET /api/admin/adminEmployee/list, который отправляет приложение. */
type EmployeeRow = { email?: string };

/**
 * Страница "Manage Support Personnel" администратора кейса AA-901205-001.
 * Preconditions приглашают сотрудника кейса (логин с гостевым аккаунтом техника) с доступом "Full",
 * дожидаются приёма приглашения и статуса "Active"; сценарий удаляет сотрудника через меню 3dot
 * и проверяет, что у логина остались вход и гостевой аккаунт техника.
 * Строка сотрудника ищется поиском "Search by name, email" на экране, как это делает пользователь.
 */
export class SupportEmployeeDeletePage extends WebPageObject {
  /** Время отправки приглашения: от него ищутся письма. */
  private inviteSentAt = new Date();
  /** Найденные письма-приглашения (удаляются в Cleanup). */
  private readonly foundMails: MailMessage[] = [];
  private readonly mailbox = new ImapInbox({
    host: data.readEnv('MAIL_IMAP_HOST'),
    user: data.readEnv('MAIL_IMAP_USER'),
    password: data.readEnv('MAIL_IMAP_PASSWORD'),
  });

  /**
   * Связывает страницу администратора с адресом сотрудника этого выполнения теста.
   * @param page Страница теста.
   * @param baseUrl Адрес стенда (WEB_BASE_URL).
   * @param employeeEmail Адрес сотрудника кейса с меткой прогона и номером выполнения.
   */
  constructor(
    readonly page: Page,
    readonly baseUrl: string,
    readonly employeeEmail: string,
  ) {
    super();
  }

  /**
   * Находит поле Email формы входа.
   * @returns Локатор поля.
   */
  get emailInput(): Locator {
    return this.page.locator('input[name="email"]');
  }

  /**
   * Находит поле Password формы входа.
   * @returns Локатор поля.
   */
  get passwordInput(): Locator {
    return this.page.locator('input[name="password"]');
  }

  /**
   * Находит кнопку "Log in" формы входа.
   * @returns Локатор кнопки.
   */
  get logInButton(): Locator {
    return this.page.locator('form app-button').filter({ hasText: data.texts.logIn });
  }

  /**
   * Находит признак глобальной загрузки приложения (данные пользователя ещё не получены).
   * @returns Локатор body с классом загрузки.
   */
  get globalLoading(): Locator {
    return this.page.locator('body.global-loading');
  }

  /**
   * Находит шапку меню пользователя в верхней правой части страницы.
   * @returns Локатор шапки меню.
   */
  get userMenuHeader(): Locator {
    return this.page.locator('app-user-profile-dropdown .header');
  }

  /**
   * Находит пункт "Log out" меню пользователя.
   * @returns Локатор пункта.
   */
  get logOutMenuItem(): Locator {
    return this.page
      .locator('app-user-profile-dropdown-menu .menu-list-item a')
      .filter({ hasText: data.texts.logOut });
  }

  /**
   * Находит кнопку "Invite support personnel" страницы "Manage Support Personnel".
   * @returns Локатор кнопки.
   */
  get inviteButton(): Locator {
    return this.page.locator('app-button-icon.button-invite');
  }

  /**
   * Находит модальное окно приглашения сотрудника поддержки.
   * @returns Локатор окна.
   */
  get inviteModal(): Locator {
    return this.page.locator('app-admin-employee-invite-modal');
  }

  /**
   * Находит поле Email окна приглашения.
   * @returns Локатор поля.
   */
  get inviteEmailInput(): Locator {
    return this.inviteModal.locator('input[name="email"]');
  }

  /**
   * Находит переключатель Access "Full" окна приглашения.
   * @returns Локатор переключателя.
   */
  get fullAccessRadio(): Locator {
    return this.inviteModal.locator('app-radio').filter({ hasText: data.texts.full });
  }

  /**
   * Находит кнопку "Send invitation" окна приглашения.
   * @returns Локатор кнопки.
   */
  get sendInvitationButton(): Locator {
    return this.inviteModal.locator('app-button').filter({ hasText: data.texts.sendInvitation });
  }

  /**
   * Находит поле поиска "Search by name, email" страницы "Manage Support Personnel".
   * @returns Локатор поля.
   */
  get employeeSearchInput(): Locator {
    return this.page.getByRole('textbox', { name: data.texts.employeeSearch });
  }

  /**
   * Находит строку сотрудника кейса в списке "Manage Support Personnel".
   * @returns Локатор строки.
   */
  get employeeRow(): Locator {
    return this.page.locator('app-table-body-row').filter({ hasText: this.employeeEmail });
  }

  /**
   * Находит кнопку меню 3dot строки сотрудника кейса.
   * @returns Локатор кнопки меню.
   */
  get employeeRowMenu(): Locator {
    return this.employeeRow.locator('app-context-menu .dropdown-icon').first();
  }

  /**
   * Находит пункт "Delete employee" открытого меню 3dot.
   * @returns Локатор пункта меню.
   */
  get deleteEmployeeMenuItem(): Locator {
    return this.page
      .locator('app-context-menu-item')
      .filter({ hasText: data.texts.deleteEmployee });
  }

  /**
   * Находит окно "Delete this employee?".
   * @returns Локатор окна.
   */
  get deleteModal(): Locator {
    return this.page.locator('app-delete-modal');
  }

  /**
   * Находит заголовок окна "Delete this employee?".
   * @returns Локатор заголовка.
   */
  get deleteModalHeader(): Locator {
    return this.deleteModal.locator('app-modal-title .title');
  }

  /**
   * Находит кнопку "Delete" окна "Delete this employee?".
   * @returns Локатор кнопки.
   */
  get deleteModalButton(): Locator {
    return this.deleteModal.locator('app-button').filter({ hasText: data.texts.deleteConfirm });
  }

  /**
   * Находит статус "Active" в строке сотрудника кейса.
   * @returns Локатор ячейки статуса.
   */
  get employeeActiveStatus(): Locator {
    return this.employeeRow.getByText(data.texts.activeStatus).first();
  }

  /**
   * Открывает страницу стенда по пути или полному адресу. Страницу входа под нагрузкой стенд
   * иногда отдаёт пустой (пустой body), поэтому она открывается заново, пока не появится поле Email.
   * @param path Путь или адрес страницы.
   */
  async openRoute(path: string): Promise<void> {
    if (path !== data.routes.login) {
      await this.gotoRoute(path);
      return;
    }
    await test.step(`Дождаться формы входа [ожидание_мс=${data.loginForm.timeoutMs}]`, async () => {
      await expect(async () => {
        await this.gotoRoute(path);
        await this.emailInput.waitFor({ state: 'visible', timeout: data.loginForm.attemptMs });
      }).toPass({ timeout: data.loginForm.timeoutMs, intervals: data.loginForm.intervalsMs });
    });
  }

  /**
   * Переходит на страницу стенда по пути или полному адресу.
   * @param path Путь или адрес страницы.
   */
  async gotoRoute(path: string): Promise<void> {
    await test.step(`Открыть страницу стенда [путь=${path}]`, async () => {
      await this.page.goto(new URL(path, this.baseUrl).href, { timeout: data.pageLoadTimeoutMs });
    });
  }

  /** Дожидается задержки app-button (отсчёт performance.now() от загрузки документа, с запасом). */
  async waitForClickDelay(): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction((ms) => performance.now() >= ms, data.buttonClickDelayMs);
    });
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

  /**
   * Проверяет, что ответ относится к заданному запросу (путь без учёта регистра и метод).
   * @param response Ответ браузера.
   * @param request Путь и метод запроса.
   * @returns true, если путь и метод совпадают.
   */
  isRequest(response: Response, request: RequestFilter): boolean {
    return (
      new URL(response.url()).pathname.toLowerCase() === request.path.toLowerCase() &&
      response.request().method() === request.method
    );
  }

  /**
   * Проверяет, что ответ — удаление сотрудника поддержки (DELETE /api/admin/adminEmployee/{id}).
   * @param response Ответ браузера.
   * @returns true для ответа на удаление сотрудника.
   */
  isDeleteEmployeeResponse(response: Response): boolean {
    return (
      new URL(response.url()).pathname
        .toLowerCase()
        .startsWith(data.deleteEmployeeRequest.pathPrefix.toLowerCase()) &&
      response.request().method() === data.deleteEmployeeRequest.method
    );
  }

  /**
   * Открывает форму входа без сессии, вводит Email и пароль, нажимает "Log in" и читает код ответа,
   * который получило приложение. При успешном входе дожидается портала.
   * @param email Email входа.
   * @param password Пароль входа.
   * @returns Код ошибки из тела ответа POST /api/account/login либо OK.
   */
  async submitLogin(email: string, password: string): Promise<string> {
    await this.page.context().clearCookies();
    await this.openRoute(data.routes.login);
    await this.fill(this.emailInput, email, { sensitive: true });
    await this.fill(this.passwordInput, password, { sensitive: true });
    await this.waitForClickDelay();
    const response = this.waitForResponse(this.page, (r: Response) =>
      this.isRequest(r, data.loginRequest),
    );
    await this.click(this.logInButton);
    const answer = await response;
    let code: string = data.loginCodes.ok;
    if (!answer.ok()) {
      const body = (await answer.json().catch(() => ({}))) as { error?: string };
      code = body.error ?? `HTTP ${answer.status()}`;
    }
    if (code === data.loginCodes.ok) await this.waitForPortal();
    return code;
  }

  /** Дожидается портала после входа, окончания глобальной загрузки и меню пользователя. */
  async waitForPortal(): Promise<void> {
    await test.step(`Дождаться портала после входа [путь=${data.routes.portal}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.portal), {
        timeout: data.pageLoadTimeoutMs,
      });
      await this.globalLoading.waitFor({ state: 'detached', timeout: data.pageLoadTimeoutMs });
      await this.userMenuHeader.waitFor({ timeout: data.pageLoadTimeoutMs });
    });
  }

  /**
   * Открывает "Manage Support Personnel", вводит Email сотрудника кейса в "Search by name, email"
   * и дожидается отфильтрованного списка на экране.
   * @returns true, если строка сотрудника кейса показана в списке.
   */
  async openEmployeeList(): Promise<boolean> {
    await test.step(`Открыть страницу стенда [путь=${data.routes.employeeList}]`, async () => {
      const listLoaded = this.page.waitForResponse(
        (r) => this.isRequest(r, data.employeeListRequest),
        { timeout: data.pageLoadTimeoutMs },
      );
      await this.page.goto(new URL(data.routes.employeeList, this.baseUrl).href, {
        timeout: data.pageLoadTimeoutMs,
      });
      await listLoaded;
      await this.globalLoading.waitFor({ state: 'detached', timeout: data.pageLoadTimeoutMs });
    });
    return this.fillEmployeeSearch();
  }

  /**
   * Фильтрует список "Manage Support Personnel" по Email сотрудника кейса и дожидается, пока на экране
   * останется столько строк сотрудника кейса, сколько пришло в ответе на этот поиск приложения.
   * @returns true, если строка сотрудника кейса показана в списке.
   */
  async fillEmployeeSearch(): Promise<boolean> {
    const filtered = this.waitForResponse(
      this.page,
      (r: Response) =>
        this.isRequest(r, data.employeeListRequest) &&
        new URL(r.url()).searchParams.get('query')?.toLowerCase() ===
          this.employeeEmail.toLowerCase(),
    );
    await this.fill(this.employeeSearchInput, this.employeeEmail, { sensitive: true });
    const response = await filtered;
    if (!response.ok())
      throw new Error(`Поиск сотрудника в списке: HTTP ${response.status()} от приложения`);
    const expected = this.collectEmployeeRows(await response.json()).filter(
      (row) => row.email?.toLowerCase() === this.employeeEmail.toLowerCase(),
    ).length;
    await test.step(`Дождаться строк сотрудника кейса на экране [строк=${expected}]`, async () => {
      await expect(this.employeeRow).toHaveCount(expected, { timeout: data.pageLoadTimeoutMs });
    });
    return (await this.employeeRow.count()) > 0;
  }

  /**
   * Собирает строки сотрудников из тела ответа списка (массив либо объект с массивом).
   * @param body Тело ответа, полученного приложением.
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

  /**
   * Удаляет показанную на экране строку сотрудника кейса: меню 3dot → "Delete employee" → "Delete"
   * в окне "Delete this employee?". Список уже отфильтрован по Email сотрудника кейса.
   */
  async deleteEmployee(): Promise<void> {
    await this.waitForRenderedClickDelay(this.employeeRowMenu);
    await this.click(this.employeeRowMenu);
    await this.waitForRenderedClickDelay(this.deleteEmployeeMenuItem);
    await this.click(this.deleteEmployeeMenuItem);
    await this.waitForRenderedClickDelay(this.deleteModalButton);
    const response = this.waitForResponse(this.page, (r: Response) =>
      this.isDeleteEmployeeResponse(r),
    );
    await this.click(this.deleteModalButton);
    await this.checkEqual(
      (await response).ok(),
      true,
      `Успешность ${data.deleteEmployeeRequest.method} ${data.deleteEmployeeRequest.pathPrefix}{id}`,
    );
    await this.waitFor(this.employeeRow, 'hidden');
  }

  /**
   * Администратор входит, удаляет оставшуюся строку сотрудника кейса (если есть) и приглашает
   * сотрудника кейса с доступом "Full" в окне "INVITE SUPPORT PERSONNEL".
   */
  async sendEmployeeInvite(): Promise<void> {
    const adminCode = await this.submitLogin(
      data.readEnv('ADMIN_EMAIL'),
      data.readEnv('ADMIN_PASSWORD'),
    );
    if (adminCode !== data.loginCodes.ok) throw new Error(`Вход администратора: код ${adminCode}`);
    if (await this.openEmployeeList()) {
      test.info().annotations.push({
        type: 'prep',
        description: 'Строка сотрудника кейса осталась в списке: удаляется перед приглашением',
      });
      await this.deleteEmployee();
    }
    await this.waitForRenderedClickDelay(this.inviteButton);
    await this.click(this.inviteButton);
    await this.fill(this.inviteEmailInput, this.employeeEmail, { sensitive: true });
    await this.checkValue(this.inviteEmailInput, this.employeeEmail);
    await this.click(this.fullAccessRadio);
    // Старое письмо ведёт на удалённое приглашение: ящик очищается до отправки нового.
    await this.deleteInviteMails();
    const staleMails = await this.findInviteMailsWithRetry();
    if (staleMails.length > 0)
      throw new Error(`В ящике остались старые письма-приглашения: ${staleMails.length}`);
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
    await this.waitFor(this.inviteEmailInput, 'hidden');
  }

  /**
   * Ищет письма-приглашения сотруднику кейса с запасом до отправки приглашения: письмо подтверждения
   * логина того же адреса ("Confirm your EZ LYNK login") к приглашению не относится и не учитывается.
   * @returns Найденные письма-приглашения.
   */
  async findInviteMails(): Promise<MailMessage[]> {
    const mails = await this.mailbox.findMails({
      recipient: this.employeeEmail,
      since: new Date(this.inviteSentAt.getTime() - data.inviteMail.sinceOffsetMs),
    });
    return mails.filter((mail) => !data.confirmMailSubject.test(mail.subject));
  }

  /**
   * Ищет письма сотруднику кейса; сбой подключения IMAP (ETIMEDOUT/ENETUNREACH) повторяется с паузой.
   * @returns Найденные письма.
   */
  async findInviteMailsWithRetry(): Promise<MailMessage[]> {
    return test.step(`Прочитать письма-приглашения по IMAP [ожидание_мс=${data.imapRetry.timeoutMs}]`, async () => {
      let mails: MailMessage[] = [];
      await expect(async () => {
        mails = await this.findInviteMails();
      }).toPass({ timeout: data.imapRetry.timeoutMs, intervals: data.imapRetry.intervalsMs });
      return mails;
    });
  }

  /**
   * Опрашивает ящик по IMAP, пока не придёт письмо-приглашение; ошибки IMAP повторяются.
   * @returns Самое новое письмо-приглашение.
   */
  async waitForInviteMail(): Promise<MailMessage> {
    return test.step(`Дождаться письма-приглашения по IMAP [ожидание_мс=${data.inviteMail.waitMs}]`, async () => {
      let mails: MailMessage[] = [];
      let lastError = '';
      try {
        await expect
          .poll(
            async () => {
              try {
                mails = await this.findInviteMails();
              } catch (error) {
                lastError = String(error);
              }
              return mails.length;
            },
            {
              message: 'Письмо-приглашение сотруднику кейса',
              timeout: data.inviteMail.waitMs,
              intervals: [data.inviteMail.pollIntervalMs],
            },
          )
          .toBeGreaterThan(0);
      } catch (error) {
        throw new Error(
          `Письмо-приглашение не пришло (последняя ошибка IMAP: ${lastError || 'нет'}): ${String(error)}`,
          { cause: error },
        );
      }
      this.foundMails.push(...mails);
      return [...mails].sort((a, b) => b.uid - a.uid)[0] as MailMessage;
    });
  }

  /**
   * Достаёт из HTML письма-приглашения адрес ссылки завершения регистрации.
   * @param message Письмо-приглашение.
   * @returns Адрес ссылки.
   */
  readInviteUrl(message: MailMessage): string {
    const links: { href: string; text: string }[] = [];
    const source = message.html || message.text.replace(/(https?:\/\/\S+)/g, '<a href="$1">$1</a>');
    for (const match of source.matchAll(
      /<a\b[^>]*href\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi,
    )) {
      const href = (match[2] ?? '').replace(/&amp;/g, '&');
      const text = (match[3] ?? '')
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .trim();
      if (URL.canParse(href, this.baseUrl))
        links.push({ href: new URL(href, this.baseUrl).href, text });
    }
    const link =
      links.find((candidate) => data.inviteMail.button.test(candidate.text)) ??
      links.find((candidate) => data.inviteMail.href.test(candidate.href));
    if (!link)
      throw new Error(
        `В письме-приглашении нет ссылки завершения регистрации (${links.map((candidate) => candidate.text).join(' | ')})`,
      );
    return link.href;
  }

  /** Удаляет из ящика письма сотруднику кейса; сбой IMAP повторяется, затем записывается. */
  async deleteInviteMails(): Promise<void> {
    await test.step(`Очистить ящик от писем-приглашений [кейс=${data.caseId}]`, async () => {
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
        description: `Письма-приглашения не удалены: ${lastError instanceof Error ? lastError.message : String(lastError)}`,
      });
    });
  }

  /** Выходит из аккаунта через меню пользователя и дожидается страницы входа. */
  async logOutThroughUserMenu(): Promise<void> {
    if (!(await this.logOutMenuItem.isVisible())) {
      await this.click(this.userMenuHeader);
      await this.waitFor(this.logOutMenuItem);
    }
    await this.click(this.logOutMenuItem);
    await test.step(`Дождаться страницы входа [путь=${data.routes.login}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.login), {
        timeout: data.pageLoadTimeoutMs,
      });
    });
  }

  /**
   * Preconditions: логин кейса с гостевым аккаунтом техника, приглашение администратора с доступом
   * "Full" принято по письму, сотрудник "Active" в "Manage Support Personnel"; у пользователя есть
   * аккаунт поддержки и гостевой аккаунт техника. Администратор остаётся на "Manage Support Personnel",
   * список отфильтрован по Email сотрудника кейса.
   * @param employee Сотрудник кейса в отдельном браузерном контексте.
   */
  async prepareDeleteCase(employee: SupportEmployeeGuestTechnician): Promise<void> {
    await employee.prepareGuestTechnician();
    await this.sendEmployeeInvite();
    await employee.confirmInviteLink(this.readInviteUrl(await this.waitForInviteMail()));
    const code = await employee.submitLogin(this.employeeEmail);
    if (code !== data.loginCodes.ok)
      throw new Error(`Вход сотрудника после приёма приглашения: код ${code}`);
    const roles = await employee.readAllRoles();
    if (!roles.includes(data.roles.employeeFull))
      throw new Error(
        `После приёма приглашения у пользователя нет аккаунта поддержки ${data.roles.employeeFull}: ${roles.join(', ')}`,
      );
    // Решение заказчика 07.12.2026: верно поведение стенда. Набор аккаунтов после приёма приглашения
    // запоминается: пункт 3.1 проверяет, что удаление сотрудника не меняет гостевой аккаунт техника.
    employee.rolesAfterAccept = roles;
    test.info().annotations.push({
      type: 'prep',
      description: `Аккаунты сотрудника после приёма приглашения: ${roles.join(', ')}`,
    });
    await employee.page.context().clearCookies();
    if (!(await this.openEmployeeList()))
      throw new Error('Сотрудника кейса нет в списке "Manage Support Personnel"');
    await this.waitFor(this.employeeActiveStatus);
  }

  /**
   * Cleanup: удаляет свою строку сотрудника кейса через меню 3dot, если сценарий не дошёл до удаления,
   * затем выходит из аккаунта администратора и удаляет письма-приглашения. Сбои записываются в аннотации.
   */
  async cleanUpCase(): Promise<void> {
    try {
      if (await this.openEmployeeList()) await this.deleteEmployee();
    } catch (error) {
      test.info().annotations.push({
        type: 'cleanup-warning',
        description: `Строка сотрудника кейса не проверена или не удалена: ${String(error)}`,
      });
    }
    try {
      if (new URL(this.page.url()).pathname.startsWith(data.routes.portal)) {
        await this.userMenuHeader.waitFor({ timeout: data.pageLoadTimeoutMs });
        await this.logOutThroughUserMenu();
      }
    } catch (error) {
      test.info().annotations.push({
        type: 'cleanup-warning',
        description: `Выход из аккаунта не выполнен: ${String(error)}`,
      });
    }
    if (this.foundMails.length > 0) await this.deleteInviteMails();
  }

  /**
   * Сценарий AA-901205-001: удаление сотрудника через меню 3dot удаляет только аккаунт поддержки;
   * гостевой аккаунт техника и логин остаются.
   * @param fixtures Подготовленные страницы администратора и сотрудника и текст ожидаемого результата.
   */
  static async checkSupportEmployeeDelete({
    supportEmployeeDeletePage: admin,
    supportEmployee: employee,
    expectedResult,
  }: SupportEmployeeDeleteFixtures): Promise<void> {
    // Шаг 1: нажать 3dot в строке сотрудника кейса.
    await admin.waitForRenderedClickDelay(admin.employeeRowMenu);
    await admin.click(admin.employeeRowMenu);
    await admin.checkVisibility(admin.deleteEmployeeMenuItem, data.expected.dropdown);

    // Шаг 2: выбрать "Delete employee".
    await admin.waitForRenderedClickDelay(admin.deleteEmployeeMenuItem);
    await admin.click(admin.deleteEmployeeMenuItem);
    await admin.checkText(
      admin.deleteModalHeader,
      data.texts.deleteModalTitle,
      data.expected.deleteModal,
    );

    // Шаг 3: нажать "Delete", затем в другом браузере войти логином сотрудника.
    await admin.waitForRenderedClickDelay(admin.deleteModalButton);
    const deleted = admin.waitForResponse(admin.page, (r: Response) =>
      admin.isDeleteEmployeeResponse(r),
    );
    await admin.click(admin.deleteModalButton);
    await admin.checkEqual(
      (await deleted).ok(),
      true,
      `Успешность ${data.deleteEmployeeRequest.method} ${data.deleteEmployeeRequest.pathPrefix}{id}`,
      data.expected.employeeAbsent,
    );
    await admin.checkElementCount(admin.employeeRow, 0, data.expected.employeeAbsent);
    // Список открывается заново и фильтруется по Email: строки сотрудника кейса на экране нет.
    await admin.checkEqual(
      await admin.openEmployeeList(),
      false,
      'Сотрудник кейса в списке "Manage Support Personnel" после повторного открытия и поиска по Email',
      data.expected.employeeAbsent,
    );

    const loginCode = await employee.submitLogin(employee.email);
    await employee.checkEqual(
      loginCode,
      data.loginCodes.ok,
      'Код ответа POST /api/account/login логина сотрудника',
      data.expected.loginKept,
    );
    const roles = await employee.readAllRoles();
    await employee.checkEqual(
      roles.includes(data.roles.guest),
      employee.rolesAfterAccept.includes(data.roles.guest),
      'Гостевой аккаунт техника пользователя не изменился удалением сотрудника (решение заказчика 07.12.2026: поведение стенда)',
      data.expected.employeeAbsent,
    );
    await employee.checkDeepEqual(
      roles.filter((role) => data.roles.employeeAny.test(role)),
      [],
      'Аккаунты поддержки пользователя',
      data.expected.employeeAbsent,
    );
    await employee.checkUrl(employee.page, /\/wp\//, {}, expectedResult);
  }
}
