import { test, type Locator, type Page, type Response } from '@playwright/test';
import { ImapInbox } from '../api/ImapInbox.w2.js';
import { ADMIN_SUPPORT_INVITE as data } from '../testdata/adminSupportInvite.w5.js';
import { expect } from '../ui/failureEvidence.js';
import { WebPageObject } from './WebPageObject.w5-1.js';

type AdminSupportInviteFixtures = Parameters<
  Parameters<typeof import('../testdata/adminSupportInviteFixtures.w5-1.js').test>[2]
>[0];

/** Путь и метод запроса, который отправляет приложение. */
type RequestFilter = { path: string; method: string };

/** Строка ответа списка сотрудников, полученного приложением. */
type EmployeeRow = { email?: string };

/**
 * Страница "Manage Support Personnel" администратора AA для кейса AA-901204-001.
 * Preconditions: вход администратора через форму и открытый список; сценарий приглашает сотрудника
 * поддержки на Email без аккаунтов; Cleanup удаляет через UI только своего сотрудника (поиск по Email)
 * и его письмо-приглашение.
 */
export class AdminSupportInvitePage extends WebPageObject {
  /** Email приглашаемого пользователя с меткой прогона. */
  readonly employeeEmail: string;

  /** Адрес AA web стенда. */
  readonly baseUrl = data.readEnv('WEB_BASE_URL');

  /** Нажата ли "Send invitation" (Cleanup удаляет строку и письмо только после этого). */
  private invitationRequested = false;

  /** Время начала прогона: от него ищутся письма-приглашения. */
  private readonly startedAt = new Date();

  private readonly mailbox = new ImapInbox({
    host: data.readEnv('MAIL_IMAP_HOST'),
    user: data.readEnv('MAIL_IMAP_USER'),
    password: data.readEnv('MAIL_IMAP_PASSWORD'),
  });

  /**
   * Связывает страницу кейса с браузерной страницей и номером повтора.
   * @param page Браузерная страница теста.
   * @param attempt Номер повтора теста в воркере.
   */
  constructor(
    readonly page: Page,
    attempt: number,
  ) {
    super();
    this.employeeEmail = data.buildInviteeEmail(attempt);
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
   * Находит признак глобальной загрузки приложения.
   * @returns Локатор body с классом загрузки.
   */
  get globalLoading(): Locator {
    return this.page.locator('body.global-loading');
  }

  /**
   * Находит шапку меню пользователя (появляется после загрузки портала).
   * @returns Локатор шапки меню.
   */
  get userMenuHeader(): Locator {
    return this.page.locator('app-user-profile-dropdown .header');
  }

  /**
   * Находит кнопку "Invite support personnel".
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
   * Находит заголовок окна приглашения.
   * @returns Локатор заголовка.
   */
  get inviteModalTitle(): Locator {
    return this.inviteModal.locator('.title');
  }

  /**
   * Находит подпись поля "Email" окна приглашения.
   * @returns Локатор подписи.
   */
  get inviteEmailLabel(): Locator {
    return this.inviteModal.getByText(data.texts.email);
  }

  /**
   * Находит поле Email окна приглашения.
   * @returns Локатор поля.
   */
  get inviteEmailInput(): Locator {
    return this.inviteModal.locator('input[name="email"]');
  }

  /**
   * Находит подпись выбора "Access" окна приглашения.
   * @returns Локатор подписи.
   */
  get accessLabel(): Locator {
    return this.inviteModal.getByText(data.texts.access);
  }

  /**
   * Находит переключатели "Access" окна приглашения.
   * @returns Локатор переключателей.
   */
  get accessRadios(): Locator {
    return this.inviteModal.locator('app-radio');
  }

  /**
   * Находит переключатель Access "Full" окна приглашения.
   * @returns Локатор переключателя.
   */
  get fullAccessRadio(): Locator {
    return this.accessRadios.filter({ hasText: data.texts.full });
  }

  /**
   * Находит переключатель Access "ELD-only" окна приглашения.
   * @returns Локатор переключателя.
   */
  get eldOnlyAccessRadio(): Locator {
    return this.accessRadios.filter({ hasText: data.texts.eldOnly });
  }

  /**
   * Находит кнопку "Cancel" окна приглашения.
   * @returns Локатор кнопки.
   */
  get cancelButton(): Locator {
    return this.inviteModal.locator('app-button').filter({ hasText: data.texts.cancel });
  }

  /**
   * Находит кнопку "Send invitation" окна приглашения.
   * @returns Локатор кнопки.
   */
  get sendInvitationButton(): Locator {
    return this.inviteModal.locator('app-button').filter({ hasText: data.texts.sendInvitation });
  }

  /**
   * Находит поле поиска "Search by name, email".
   * @returns Локатор поля.
   */
  get employeeSearchInput(): Locator {
    return this.page.getByRole('textbox', { name: data.texts.employeeSearch });
  }

  /**
   * Находит строки списка сотрудников поддержки.
   * @returns Локатор строк таблицы.
   */
  get employeeRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
  }

  /**
   * Находит строку сотрудника кейса по Email.
   * @returns Локатор строки.
   */
  get employeeRow(): Locator {
    return this.employeeRows.filter({ hasText: this.employeeEmail });
  }

  /**
   * Находит статус в строке сотрудника кейса (первый список строки; "Type" — с классом app-dropdown).
   * @returns Локатор текста статуса.
   */
  get employeeStatus(): Locator {
    return this.employeeRow.locator('app-dropdown:not(.app-dropdown) app-dropdown-match .content');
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
   * Находит заголовок окна "Delete this employee?".
   * @returns Локатор заголовка.
   */
  get deleteModalTitle(): Locator {
    return this.page.getByText(data.texts.deleteModalTitle).first();
  }

  /**
   * Находит кнопку "Delete" окна "Delete this employee?" (окно — не app-modal).
   * @returns Локатор кнопки.
   */
  get deleteConfirmButton(): Locator {
    return this.page.locator('app-button:visible').filter({ hasText: data.texts.deleteConfirm });
  }

  /**
   * Проверяет, что ответ относится к запросу приложения (путь без учёта регистра и метод).
   * @param response Ответ, полученный приложением.
   * @param filter Путь и метод запроса.
   * @returns true, если путь и метод совпадают.
   */
  isRequest(response: Response, filter: RequestFilter): boolean {
    return (
      new URL(response.url()).pathname.toLowerCase() === filter.path.toLowerCase() &&
      response.request().method() === filter.method
    );
  }

  /**
   * Собирает строки сотрудников из тела ответа списка, полученного приложением.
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
   * Открывает страницу стенда по пути.
   * @param path Путь страницы.
   */
  async openRoute(path: string): Promise<void> {
    await test.step(`Открыть страницу стенда [путь=${path}]`, async () => {
      await this.page.goto(new URL(path, this.baseUrl).href, { timeout: data.pageLoadTimeoutMs });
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

  /** Входит администратором через форму "LOG IN" и дожидается портала. */
  async logInAsAdmin(): Promise<void> {
    await this.page.context().clearCookies();
    await this.openRoute(data.routes.login);
    await this.fill(this.emailInput, data.readEnv('ADMIN_EMAIL'), { sensitive: true });
    await this.fill(this.passwordInput, data.readEnv('ADMIN_PASSWORD'), { sensitive: true });
    await this.waitForRenderedClickDelay(this.logInButton);
    const response = this.waitForResponse(this.page, (r: Response) =>
      this.isRequest(r, data.loginRequest),
    );
    await this.click(this.logInButton);
    const login = await response;
    if (!login.ok()) throw new Error(`Подготовка: вход администратора, HTTP ${login.status()}`);
    await test.step(`Дождаться портала после входа [путь=${data.routes.portal}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.portal), {
        timeout: data.pageLoadTimeoutMs,
      });
      await this.globalLoading.waitFor({ state: 'detached', timeout: data.pageLoadTimeoutMs });
      await this.userMenuHeader.waitFor({ timeout: data.pageLoadTimeoutMs });
    });
  }

  /** Открывает "Manage Support Personnel" и дожидается списка, который загрузило приложение. */
  async openSupportPersonnel(): Promise<void> {
    const listLoaded = this.page.waitForResponse(
      (r) => this.isRequest(r, data.employeeListRequest),
      { timeout: data.pageLoadTimeoutMs },
    );
    await test.step(`Дождаться списка сотрудников [путь=${data.employeeListRequest.path}]`, () =>
      Promise.all([listLoaded, this.openRoute(data.routes.employeeList)]));
    await this.waitFor(this.globalLoading, 'detached');
  }

  /**
   * Фильтрует список поиском по Email сотрудника кейса и читает с экрана, есть ли его строка.
   * @returns true, если строка сотрудника отрисована.
   */
  async findOwnRow(): Promise<boolean> {
    await this.waitFor(this.employeeSearchInput);
    const filtered = this.page.waitForResponse(
      (r) =>
        this.isRequest(r, data.employeeListRequest) &&
        new URL(r.url()).searchParams.get(data.params.query)?.toLowerCase() ===
          this.employeeEmail.toLowerCase(),
      { timeout: data.pageLoadTimeoutMs },
    );
    await this.fill(this.employeeSearchInput, this.employeeEmail, { sensitive: true });
    const response =
      await test.step(`Дождаться списка по Email сотрудника кейса [путь=${data.employeeListRequest.path}]`, () =>
        filtered);
    const rows = this.collectEmployeeRows(await response.json()).length;
    // Строки на экране сменяются после ответа: дожидаемся, пока их станет столько, сколько пришло.
    await expect(this.employeeRows).toHaveCount(rows, { timeout: data.pageLoadTimeoutMs });
    return (await this.employeeRow.count()) > 0;
  }

  /**
   * Удаляет строку сотрудника кейса (3dot → "Delete employee" → "Delete"), если она есть на экране.
   * Кнопка 3dot скрыта (visibility: hidden), пока курсор не над строкой.
   */
  async deleteOwnRow(): Promise<void> {
    if (!(await this.findOwnRow())) return;
    await this.hover(this.employeeRow);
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
    const deleted = await response;
    if (!deleted.ok())
      throw new Error(`Cleanup: удаление сотрудника кейса: HTTP ${deleted.status()}`);
    await this.waitFor(this.employeeRow, 'detached');
  }

  /**
   * Ищет письма-приглашения сотруднику кейса.
   * @returns Найденные письма.
   */
  findInviteMails() {
    return this.mailbox.findMails({
      recipient: this.employeeEmail,
      since: new Date(this.startedAt.getTime() - data.mailSinceOffsetMs),
    });
  }

  /**
   * Опрашивает ящик IMAP, пока не придёт письмо-приглашение сотруднику кейса.
   * @returns true, если письмо пришло за отведённое время.
   */
  async pollInviteMail(): Promise<boolean> {
    return test.step(`Дождаться письма-приглашения по IMAP [ожидание_мс=${data.cleanupMailWaitMs}]`, async () => {
      try {
        await expect
          .poll(
            async () => {
              try {
                return (await this.findInviteMails()).length;
              } catch {
                return 0;
              }
            },
            { timeout: data.cleanupMailWaitMs, intervals: [data.cleanupMailPollMs] },
          )
          .toBeGreaterThan(0);
        return true;
      } catch {
        return false;
      }
    });
  }

  /** Удаляет из ящика письма-приглашения сотруднику кейса; сбой IMAP повторяется, затем записывается. */
  async deleteInviteMails(): Promise<void> {
    await test.step(`Очистить ящик от писем-приглашений [попыток=${data.mailDeleteAttempts}]`, async () => {
      let lastError: unknown;
      for (let attempt = 1; attempt <= data.mailDeleteAttempts; attempt++) {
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
   * Preconditions: администратор вошёл в AA web, открыт "Manage Support Personnel";
   * строки с Email кейса (метка этого прогона) в списке нет.
   */
  async prepareCase(): Promise<void> {
    await this.logInAsAdmin();
    await this.openSupportPersonnel();
    if (await this.findOwnRow())
      throw new Error('Подготовка: строка с Email этого прогона уже есть в списке');
    await this.openSupportPersonnel();
  }

  /** Cleanup: удаляет через UI своего сотрудника (поиск по Email) и его письмо-приглашение. */
  async cleanUpCase(): Promise<void> {
    if (!this.invitationRequested) return;
    // Стенд временно перестаёт отвечать: удаление повторяется, уже удалённая строка пропускается.
    for (let attempt = 1; attempt <= data.cleanupOpenAttempts; attempt++) {
      try {
        await this.openSupportPersonnel();
        await this.deleteOwnRow();
        break;
      } catch (error) {
        if (attempt === data.cleanupOpenAttempts) throw error;
        test.info().annotations.push({
          type: 'cleanup-retry',
          description: `Удаление сотрудника кейса повторяется после сбоя: ${String(error)}`,
        });
      }
    }
    if (!(await this.pollInviteMail()))
      test.info().annotations.push({
        type: 'cleanup-warning',
        description: 'Письмо-приглашение не пришло за время ожидания Cleanup',
      });
    await this.deleteInviteMails();
  }

  /**
   * Сценарий AA-901204-001: приглашение сотрудника поддержки на Email без аккаунтов.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkAdminSupportInvite({
    adminSupportInvitePage: admin,
    expectedResult,
  }: AdminSupportInviteFixtures): Promise<void> {
    // Шаг 1: нажать "Invite support personnel".
    await admin.waitForRenderedClickDelay(admin.inviteButton);
    await admin.click(admin.inviteButton);
    await admin.waitFor(admin.inviteModalTitle);
    await admin.checkEqual(
      (await admin.inviteModalTitle.innerText()).trim(),
      data.texts.modalTitle,
      'Заголовок окна приглашения',
      data.expected.modal,
    );
    await admin.checkVisibility(
      [admin.inviteEmailLabel, admin.inviteEmailInput],
      data.expected.modal,
    );
    await admin.checkVisibility(admin.accessLabel, data.expected.modal);
    await admin.checkElementCount(admin.accessRadios, 2, data.expected.modal);
    await admin.checkVisibility(
      [admin.fullAccessRadio, admin.eldOnlyAccessRadio],
      data.expected.modal,
    );
    await admin.checkVisibility(
      [admin.cancelButton, admin.sendInvitationButton],
      data.expected.modal,
    );

    // Шаг 2: ввести Email.
    await admin.fill(admin.inviteEmailInput, admin.employeeEmail, { sensitive: true });
    await admin.checkValue(admin.inviteEmailInput, admin.employeeEmail);

    // Шаг 3: выбрать Access "Full".
    await admin.click(admin.fullAccessRadio);

    // Шаг 4: нажать "Send invitation".
    await admin.waitForRenderedClickDelay(admin.sendInvitationButton);
    // Ответ приглашения бывает дольше лимита метода waitForResponse (15 с): ожидание — с отдельным таймаутом.
    const response = admin.page.waitForResponse((r) => admin.isRequest(r, data.inviteRequest), {
      timeout: data.inviteResponseTimeoutMs,
    });
    admin.invitationRequested = true;
    await admin.click(admin.sendInvitationButton);
    const invited =
      await test.step(`Дождаться ответа приглашения [путь=${data.inviteRequest.path}]`, () =>
        response);
    await admin.checkEqual(
      invited.ok(),
      true,
      `Успешность ${data.inviteRequest.method} ${data.inviteRequest.path}`,
      data.expected.pending,
    );
    await admin.waitFor(admin.inviteEmailInput, 'hidden');
    await admin.checkEqual(
      await admin.findOwnRow(),
      true,
      'Строка приглашённого сотрудника найдена поиском по Email',
      data.expected.pending,
    );
    await admin.checkElementCount(admin.employeeRow, 1, data.expected.pending);
    await admin.checkText(admin.employeeStatus, data.texts.pending, expectedResult);
  }
}
