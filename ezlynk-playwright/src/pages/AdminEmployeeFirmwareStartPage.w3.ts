import { test, type Locator, type Page, type Response } from '@playwright/test';
import { ImapInbox, type MailMessage } from '../api/ImapInbox.w2.js';
import { ADMIN_EMPLOYEE_FIRMWARE_START as data } from '../testdata/adminEmployeeFirmwareStart.w3.js';
import { expect } from '../ui/failureEvidence.js';
import { WebPageObject } from './WebPageObject.w3.js';

type AdminEmployeeFirmwareStartFixtures = Parameters<
  Parameters<typeof import('../testdata/adminEmployeeFirmwareStartFixtures.w3.js').test>[2]
>[0];

/** Путь и метод запроса стенда. */
type RequestFilter = { path: string; method: string };

/** Строка ответа GET /api/admin/adminEmployee/list. */
type EmployeeRow = { id?: number | string; email?: string };

/** Ответ GET /api/web-application/operation/info: роль текущего пользователя. */
type OperationInfo = { user?: { roleRealm?: { alias?: string } } };

/**
 * Страница входа и портал сотрудника поддержки кейса AA-901352-001.
 * Preconditions готовят сотрудника поддержки с доступом "Full" (приглашение администратора
 * и приём по письму IMAP либо уже зарегистрированный адрес) и открывают "LOG IN TO EZ LYNK";
 * сценарий входит сотрудником и проверяет "Firmware Versions" на вкладке "AUTO AGENT 3";
 * Cleanup выходит из аккаунта через меню пользователя и удаляет письма-приглашения.
 */
export class AdminEmployeeFirmwareStartPage extends WebPageObject {
  /** Адрес сотрудника поддержки кейса. */
  readonly employeeEmail = data.buildEmployeeEmail();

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
   * Связывает страницу кейса с браузерной страницей и адресом стенда.
   * @param page Браузерная страница теста.
   * @param baseUrl Адрес AA web стенда.
   */
  constructor(
    readonly page: Page,
    readonly baseUrl: string,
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
   * Находит заголовок текущей страницы портала в верхней панели.
   * @returns Локатор заголовка.
   */
  get topBarTitle(): Locator {
    return this.page.locator('.top-bar-container__title');
  }

  /**
   * Находит вкладку "AUTO AGENT 3" страницы "Firmware Versions".
   * @returns Локатор ссылки вкладки.
   */
  get autoAgent3Tab(): Locator {
    return this.page
      .locator('app-routed-tabs-group app-routed-tab a.tab')
      .filter({ hasText: data.texts.autoAgent3Tab });
  }

  /**
   * Находит пункт "Firmware Versions" боковой панели портала.
   * @returns Локатор ссылки пункта.
   */
  get firmwareSidebarItem(): Locator {
    return this.page.locator('a.sidebar-item').filter({
      has: this.page.locator('.sidebar-item-right', { hasText: data.texts.firmwareVersions }),
    });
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
   * Находит строку сотрудника поддержки кейса в списке "Manage Support Personnel".
   * @returns Локатор строки.
   */
  get employeeRow(): Locator {
    return this.page.locator('app-table-body-row').filter({ hasText: this.employeeEmail });
  }

  /**
   * Находит кнопку меню 3dot строки сотрудника поддержки кейса.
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
   * Находит заголовок окна "Delete this employee?".
   * @returns Локатор заголовка.
   */
  get deleteModalTitle(): Locator {
    return this.page.getByText(data.texts.deleteModalTitle).first();
  }

  /**
   * Находит кнопку "Delete" окна "Delete this employee?".
   * @returns Локатор кнопки.
   */
  get deleteConfirmButton(): Locator {
    return this.page
      .locator('app-modal')
      .filter({ hasText: data.texts.deleteModalTitle })
      .locator('app-button')
      .filter({ hasText: data.texts.deleteConfirm });
  }

  /**
   * Находит поле Name формы приёма приглашения.
   * @returns Локатор поля.
   */
  get acceptNameInput(): Locator {
    return this.page.locator('input[name="name"], [formcontrolname="name"] input').first();
  }

  /**
   * Находит поле Password формы приёма приглашения.
   * @returns Локатор поля.
   */
  get acceptPasswordInput(): Locator {
    return this.page.locator('input[name="password"]');
  }

  /**
   * Находит поле Confirm password формы приёма приглашения.
   * @returns Локатор поля.
   */
  get acceptConfirmPasswordInput(): Locator {
    return this.page.locator('input[name="confirmPassword"]');
  }

  /**
   * Находит кнопку "Proceed" формы приёма приглашения.
   * @returns Локатор кнопки.
   */
  get proceedButton(): Locator {
    return this.page.locator('app-button').filter({ hasText: data.texts.proceed });
  }

  /**
   * Находит видимый контейнер юридического документа.
   * @returns Локатор содержимого текущего юридического документа.
   */
  get legalDocumentContent(): Locator {
    return this.page.locator('app-legal-document-content:visible');
  }

  /**
   * Находит iframe документа, которому приложение уже назначило минимальную высоту.
   * @returns Локатор отрисованного iframe внутри видимого документа.
   */
  get renderedLegalDocumentFrame(): Locator {
    return this.legalDocumentContent.locator('iframe[style*="min-height"]');
  }

  /**
   * Находит видимую и доступную кнопку "Accept" юридического документа.
   * @returns Локатор доступной кнопки.
   */
  get acceptButton(): Locator {
    return this.page.locator('app-button.accept-button:visible:not(.disabled)');
  }

  /**
   * Находит сообщение об успешной регистрации ("You've successfully completed the registration").
   * @returns Локатор сообщения.
   */
  get completedMessage(): Locator {
    return this.page.getByText(data.texts.completed).first();
  }

  /**
   * Preconditions: сотрудник поддержки кейса с доступом "Full" зарегистрирован (уже был либо
   * приглашён администратором и принял приглашение по письму), не авторизован; открыта страница входа.
   */
  async prepareCase(): Promise<void> {
    let code = await this.submitLogin(this.employeeEmail, data.readEnv('TEST_PASSWORD'));
    if (code !== data.loginCodes.ok) {
      if (code !== data.loginCodes.unknownEmail && code !== data.loginCodes.unconfirmed)
        throw new Error(`Неожиданный код входа сотрудника поддержки кейса: ${code}`);
      test.info().annotations.push({
        type: 'prep',
        description: `Сотрудник поддержки кейса не зарегистрирован (код ${code}): приглашение администратором`,
      });
      await this.sendEmployeeInvite();
      await this.confirmInvite(this.readInviteUrl(await this.waitForInviteMail()));
      code = await this.submitLogin(this.employeeEmail, data.readEnv('TEST_PASSWORD'));
      if (code !== data.loginCodes.ok)
        throw new Error(`Вход сотрудника поддержки после приёма приглашения: код ${code}`);
    } else {
      test.info().annotations.push({
        type: 'prep',
        description: 'Сотрудник поддержки кейса уже зарегистрирован: адрес используется повторно',
      });
    }
    const role = await this.readAccountRole();
    if (role !== data.employeeRole)
      throw new Error(
        `Роль аккаунта сотрудника поддержки кейса ${role}, ожидалась ${data.employeeRole}`,
      );
    await this.logOutThroughUserMenu();
    await this.page.context().clearCookies();
    await this.openRoute(data.routes.login);
    await this.waitFor(this.emailInput);
  }

  /**
   * Открывает страницу стенда по пути или полному адресу.
   * @param path Путь или адрес страницы.
   */
  async openRoute(path: string): Promise<void> {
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
   * Открывает форму входа без сессии, отправляет Email и пароль и читает код ответа.
   * При успешном входе дожидается портала и загрузки данных пользователя.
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
    const code = await this.readLoginCode(await response);
    if (code === data.loginCodes.ok) await this.waitForPortal();
    return code;
  }

  /**
   * Читает код ошибки из ответа входа.
   * @param response Ответ POST /api/account/login.
   * @returns Поле error тела либо OK для успешного входа.
   */
  async readLoginCode(response: Response): Promise<string> {
    if (response.ok()) return data.loginCodes.ok;
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    return body.error ?? `HTTP ${response.status()}`;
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
   * Читает роль текущего пользователя: перезагружает текущую страницу портала и берёт роль
   * из ответа GET /api/web-application/operation/info, который приложение само запрашивает
   * при загрузке. Адрес страницы не меняется.
   * @returns Алиас роли либо пустая строка.
   */
  async readAccountRole(): Promise<string> {
    return test.step(`Прочитать роль пользователя после открытия текущей страницы портала [запрос=${data.infoRequestPath}]`, async () => {
      let role: string | undefined;
      await this.page.goto(this.page.url(), {
        waitUntil: 'commit',
        timeout: data.pageLoadTimeoutMs,
      });
      await this.page.waitForResponse(
        async (r) => {
          if (!this.isRequest(r, { path: data.infoRequestPath, method: 'GET' }) || !r.ok())
            return false;
          // Тело читается сразу: после следующей навигации оно уже недоступно.
          const info = (await r.json().catch(() => ({}))) as OperationInfo;
          role = info.user?.roleRealm?.alias ?? '';
          return true;
        },
        { timeout: data.pageLoadTimeoutMs },
      );
      await this.waitForPortal();
      return role ?? '';
    });
  }

  /**
   * Администратор приглашает сотрудника поддержки кейса с доступом "Full";
   * оставшееся от прошлых прогонов приглашение (Pending) удаляется.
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
        description:
          'Строка сотрудника поддержки кейса осталась в списке: удаляется перед приглашением',
      });
      await this.deleteEmployee();
      await this.openEmployeeList();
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
   * Открывает "Manage Support Personnel" и читает список сотрудников поддержки.
   * @returns true, если в списке есть строка сотрудника поддержки кейса.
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
    // Список постраничный (15 строк): строка кейса ищется полем "Search by name, email".
    return this.fillEmployeeSearch();
  }

  /**
   * Находит поле поиска "Search by name, email" страницы "Manage Support Personnel".
   * @returns Локатор поля.
   */
  get employeeSearchInput(): Locator {
    return this.page.getByRole('textbox', { name: data.texts.employeeSearch });
  }

  /**
   * Фильтрует список "Manage Support Personnel" по Email сотрудника поддержки кейса и сверяет
   * строку на экране с ответом списка, который отправило приложение.
   * @returns true, если строка сотрудника поддержки кейса есть в списке.
   */
  async fillEmployeeSearch(): Promise<boolean> {
    let found = false;
    const filtered = this.waitForResponse(this.page, async (r: Response) => {
      if (
        !this.isRequest(r, data.employeeListRequest) ||
        new URL(r.url()).searchParams.get('query')?.toLowerCase() !==
          this.employeeEmail.toLowerCase()
      )
        return false;
      found = this.collectEmployeeRows(await r.json().catch(() => ({}))).some(
        (row) => row.email?.toLowerCase() === this.employeeEmail.toLowerCase(),
      );
      return true;
    });
    await this.fill(this.employeeSearchInput, this.employeeEmail, { sensitive: true });
    await filtered;
    await test.step(`Проверить строку сотрудника поддержки кейса на экране [строк=${found ? 1 : 0}]`, async () => {
      await expect(this.employeeRow).toHaveCount(found ? 1 : 0, {
        timeout: data.pageLoadTimeoutMs,
      });
    });
    return found;
  }

  /**
   * Собирает строки сотрудников из тела ответа списка (массив либо объект с массивом).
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

  /**
   * Удаляет строку сотрудника поддержки кейса: меню 3dot → "Delete employee" → "Delete"
   * в окне "Delete this employee?".
   */
  async deleteEmployee(): Promise<void> {
    await this.waitFor(this.employeeRow);
    await this.waitForRenderedClickDelay(this.employeeRowMenu);
    await this.click(this.employeeRowMenu);
    await this.waitForRenderedClickDelay(this.deleteEmployeeMenuItem);
    await this.click(this.deleteEmployeeMenuItem);
    await this.waitFor(this.deleteModalTitle);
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

  /**
   * Ищет письма, адресованные сотруднику поддержки кейса, с запасом до отправки приглашения.
   * @returns Найденные письма.
   */
  findInviteMails(): Promise<MailMessage[]> {
    return this.mailbox.findMails({
      recipient: this.employeeEmail,
      since: new Date(this.inviteSentAt.getTime() - data.inviteMail.sinceOffsetMs),
    });
  }

  /**
   * Ищет письма сотруднику поддержки кейса; сбой подключения IMAP повторяется.
   * @returns Найденные письма.
   */
  async findInviteMailsWithRetry(): Promise<MailMessage[]> {
    return test.step(`Прочитать письма-приглашения по IMAP [попыток=${data.inviteMail.imapAttempts}]`, async () => {
      let lastError: unknown;
      for (let attempt = 1; attempt <= data.inviteMail.imapAttempts; attempt++) {
        try {
          return await this.findInviteMails();
        } catch (error) {
          lastError = error;
        }
      }
      throw new Error(`IMAP недоступен: ${String(lastError)}`, { cause: lastError });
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
              message: 'Письмо-приглашение сотруднику поддержки кейса',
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

  /**
   * Открывает ссылку письма-приглашения без сессии, заполняет имя и пароль TEST_PASSWORD,
   * нажимает "Proceed" и принимает юридические документы до сообщения об успешной регистрации.
   * @param url Адрес ссылки письма-приглашения.
   */
  async confirmInvite(url: string): Promise<void> {
    await this.page.context().clearCookies();
    await this.openRoute(url);
    await this.waitFor(this.acceptPasswordInput);
    await this.fill(this.acceptNameInput, data.employeeName);
    await this.fill(this.acceptPasswordInput, data.readEnv('TEST_PASSWORD'), { sensitive: true });
    await this.fill(this.acceptConfirmPasswordInput, data.readEnv('TEST_PASSWORD'), {
      sensitive: true,
    });
    await this.waitForClickDelay();
    await this.click(this.proceedButton);
    for (let document = 1; document <= data.maxLegalDocuments; document++) {
      await this.waitFor(this.completedMessage.or(this.renderedLegalDocumentFrame).first());
      if (await this.completedMessage.isVisible()) break;
      await this.confirmLegalDocument();
    }
    await this.waitFor(this.completedMessage);
  }

  /**
   * Прокручивает открытый юридический документ до конца, нажимает ставшую доступной "Accept"
   * и дожидается, пока доступная кнопка "Accept" исчезнет (следующий документ ещё не прокручен).
   */
  async confirmLegalDocument(): Promise<void> {
    await this.scrollToBottom(this.legalDocumentContent);
    await this.click(this.acceptButton);
    await this.waitFor(this.acceptButton, 'hidden');
  }

  /** Открывает меню пользователя (пункты меню появляются в DOM только после первого открытия). */
  async openUserMenu(): Promise<void> {
    if (await this.logOutMenuItem.isVisible()) return;
    await this.click(this.userMenuHeader);
    await this.waitFor(this.logOutMenuItem);
  }

  /** Выходит из аккаунта через меню пользователя и дожидается страницы входа. */
  async logOutThroughUserMenu(): Promise<void> {
    await this.openUserMenu();
    await this.click(this.logOutMenuItem);
    await test.step(`Дождаться страницы входа [путь=${data.routes.login}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.login), {
        timeout: data.pageLoadTimeoutMs,
      });
    });
  }

  /** Удаляет из ящика письма сотруднику поддержки кейса; сбой IMAP повторяется, затем записывается. */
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

  /**
   * Cleanup: выходит из аккаунта сотрудника поддержки, если вход выполнен, и удаляет найденные
   * письма-приглашения. Сбои не скрывают ошибку теста и записываются в аннотации.
   */
  async cleanUpCase(): Promise<void> {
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
   * Сценарий AA-901352-001: вход сотрудника поддержки с доступом "Full" открывает
   * страницу "Firmware Versions" на вкладке "AUTO AGENT 3".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkAdminEmployeeFirmwareStart({
    adminEmployeeFirmwareStartPage: employee,
    expectedResult,
  }: AdminEmployeeFirmwareStartFixtures): Promise<void> {
    // Шаг 1: ввести Email и Password сотрудника поддержки и нажать "Log in".
    await employee.fill(employee.emailInput, employee.employeeEmail, { sensitive: true });
    await employee.fill(employee.passwordInput, data.readEnv('TEST_PASSWORD'), { sensitive: true });
    await employee.waitForClickDelay();
    const loginResponse = employee.waitForResponse(employee.page, (r: Response) =>
      employee.isRequest(r, data.loginRequest),
    );
    await employee.click(employee.logInButton);
    await employee.checkEqual(
      await employee.readLoginCode(await loginResponse),
      data.loginCodes.ok,
      `Код ответа ${data.loginRequest.method} ${data.loginRequest.path}`,
      data.expected.firmware,
    );
    await employee.waitForPortal();
    await employee.checkUrl(employee.page, data.firmwareUrl, {}, data.expected.firmware);
    await employee.checkText(
      employee.topBarTitle,
      data.texts.firmwareVersions,
      data.expected.firmware,
    );
    await employee.checkEqual(
      await employee.readAccountRole(),
      data.employeeRole,
      'Роль аккаунта сотрудника поддержки',
      data.expected.firmware,
    );
    await employee.checkAttribute(
      employee.autoAgent3Tab,
      'href',
      data.autoAgent3Href,
      {},
      data.expected.firmware,
    );
    await employee.checkClass(
      employee.firmwareSidebarItem,
      data.activeLinkClass,
      data.expected.firmware,
    );
    await employee.checkClass(employee.autoAgent3Tab, data.activeLinkClass, expectedResult);
  }
}
