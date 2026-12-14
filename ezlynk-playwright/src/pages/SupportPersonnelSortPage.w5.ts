import { test, type Browser, type Locator, type Page, type Response } from '@playwright/test';
import { ImapInbox, type MailMessage } from '../api/ImapInbox.w2.js';
import {
  SUPPORT_PERSONNEL_SORT as data,
  type SortColumnKey,
  type SupportInvitee,
  type SupportKey,
} from '../testdata/supportPersonnelSort.w5.js';
import { expect } from '../ui/failureEvidence.js';
import { WebPageObject } from './WebPageObject.w5-1.js';

type SupportPersonnelSortFixtures = Parameters<
  Parameters<typeof import('../testdata/supportPersonnelSortFixtures.w5.js').test>[2]
>[0];

/** Путь и метод запроса, который отправляет приложение. */
type RequestFilter = { path: string; method: string };

/** Строка ответа списка сотрудников, полученного приложением. */
type EmployeeRow = { email?: string };

/** Столбец списка: ключ, подпись заголовка и значение sortBy. */
type SortColumn = { key: SortColumnKey; title: string; sortBy: string };

/** Строка списка в DOM: Email и видимый статус. */
type RowText = { email: string; status: string };

/** Результат шага сортировки: направление из запроса и порядок строк кейса. */
type SortResult = { direction: string; order: string[] };

/**
 * Форма приёма приглашения сотрудника поддержки кейса (в отдельном профиле браузера):
 * имя, пароль, "Proceed" и юридические документы до сообщения об успешной регистрации.
 */
class SupportInviteAcceptPage extends WebPageObject {
  /**
   * Связывает форму с браузерной страницей отдельного профиля.
   * @param page Браузерная страница отдельного профиля.
   * @param baseUrl Адрес AA web стенда.
   */
  constructor(
    readonly page: Page,
    readonly baseUrl: string,
  ) {
    super();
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
   * Находит сообщение об успешной регистрации.
   * @returns Локатор сообщения.
   */
  get completedMessage(): Locator {
    return this.page.getByText(data.texts.completed).first();
  }

  /** Дожидается задержки app-button (отсчёт performance.now() от загрузки документа). */
  async waitForClickDelay(): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction((ms) => performance.now() >= ms, data.buttonClickDelayMs);
    });
  }

  /**
   * Открывает ссылку письма-приглашения, вводит имя сотрудника кейса и пароль TEST_PASSWORD,
   * нажимает "Proceed" и принимает юридические документы до сообщения об успешной регистрации.
   * @param url Адрес ссылки письма-приглашения.
   * @param invitee Сотрудник кейса.
   */
  async confirmInvite(url: string, invitee: SupportInvitee): Promise<void> {
    await test.step(`Открыть ссылку письма-приглашения [сотрудник=${invitee.key}]`, async () => {
      await this.page.goto(new URL(url, this.baseUrl).href, { timeout: data.pageLoadTimeoutMs });
    });
    await this.waitFor(this.acceptPasswordInput);
    await this.fill(this.acceptNameInput, invitee.name);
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

  /** Прокручивает открытый юридический документ до конца и нажимает ставшую доступной "Accept". */
  async confirmLegalDocument(): Promise<void> {
    await this.scrollToBottom(this.legalDocumentContent);
    await this.click(this.acceptButton);
    await this.waitFor(this.acceptButton, 'hidden');
  }
}

/**
 * Страница "Manage Support Personnel" администратора AA для кейса AA-901197-001.
 * Preconditions приглашают трёх сотрудников поддержки кейса, принимают приглашения по письмам
 * (e2, e3, e1), переводят e2 в "Not active", устанавливают "Show not active" и фильтруют список поиском
 * по своей метке. Сценарий нажимает заголовки "Employee's Name", "Email", "Status", "Registered".
 * Cleanup возвращает сортировку "Employee's Name" по возрастанию, удаляет через UI только своих
 * сотрудников (поиск по Email каждого) и их письма, очищает поиск и снимает "Show not active".
 */
export class SupportPersonnelSortPage extends WebPageObject {
  /** Сотрудники поддержки кейса по ключам. */
  readonly invitees: Record<SupportKey, SupportInvitee>;

  /** Текст поиска, находящий только сотрудников кейса. */
  readonly searchQuery: string;

  /** Адрес AA web стенда. */
  readonly baseUrl = data.readEnv('WEB_BASE_URL');

  /** Выполнен ли вход администратором (иначе Cleanup на стенде не нужен). */
  private loggedIn = false;

  /** Время начала прогона: от него ищутся письма-приглашения. */
  private readonly startedAt = new Date();

  private readonly mailbox = new ImapInbox({
    host: data.readEnv('MAIL_IMAP_HOST'),
    user: data.readEnv('MAIL_IMAP_USER'),
    password: data.readEnv('MAIL_IMAP_PASSWORD'),
  });

  /**
   * Связывает страницу кейса со страницей администратора, браузером и номером повтора.
   * @param page Браузерная страница администратора.
   * @param browser Браузер для отдельного профиля, в котором сотрудники принимают приглашения.
   * @param attempt Номер повтора теста.
   */
  constructor(
    readonly page: Page,
    private readonly browser: Browser,
    attempt: number,
  ) {
    super();
    this.invitees = Object.fromEntries(
      data.buildInvitees(attempt).map((invitee) => [invitee.key, invitee]),
    ) as Record<SupportKey, SupportInvitee>;
    this.searchQuery = data.buildSearchQuery(attempt);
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
   * Находит поле поиска "Search by name, email".
   * @returns Локатор поля.
   */
  get employeeSearchInput(): Locator {
    return this.page.getByRole('textbox', { name: data.texts.employeeSearch });
  }

  /**
   * Находит поле чекбокса "Show not active".
   * @returns Локатор поля.
   */
  get showNotActiveCheckbox(): Locator {
    return this.page.locator('app-table-filter-checkbox.not-active-filter input[type="checkbox"]');
  }

  /**
   * Находит подпись чекбокса "Show not active" (по ней выполняется клик).
   * @returns Локатор подписи.
   */
  get showNotActiveLabel(): Locator {
    return this.page.locator('app-table-filter-checkbox.not-active-filter label');
  }

  /**
   * Находит строки списка сотрудников.
   * @returns Локатор строк.
   */
  get employeeRows(): Locator {
    return this.page.locator('app-table-body-row');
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
   * Находит кнопку "Delete" открытого окна "Delete this employee?" (окно — не app-modal).
   * @returns Локатор кнопки.
   */
  get deleteConfirmButton(): Locator {
    return this.page.locator('app-button:visible').filter({ hasText: data.texts.deleteConfirm });
  }

  /**
   * Находит строку сотрудника кейса по Email.
   * @param invitee Сотрудник кейса.
   * @returns Локатор строки.
   */
  findEmployeeRow(invitee: SupportInvitee): Locator {
    return this.employeeRows.filter({ hasText: invitee.email });
  }

  /**
   * Находит кнопку меню 3dot строки сотрудника кейса.
   * @param invitee Сотрудник кейса.
   * @returns Локатор кнопки меню.
   */
  findEmployeeRowMenu(invitee: SupportInvitee): Locator {
    return this.findEmployeeRow(invitee).locator('app-context-menu .dropdown-icon').first();
  }

  /**
   * Находит список "Status" в строке сотрудника кейса.
   * @param invitee Сотрудник кейса.
   * @returns Локатор списка.
   */
  findStatusDropdown(invitee: SupportInvitee): Locator {
    // В строке два списка: "Status" (первый) и "Type" (с классом app-dropdown).
    return this.findEmployeeRow(invitee).locator('app-dropdown:not(.app-dropdown)');
  }

  /**
   * Находит пункт списка "Status" в строке сотрудника кейса.
   * @param invitee Сотрудник кейса.
   * @param status Текст пункта.
   * @returns Локатор пункта.
   */
  findStatusOption(invitee: SupportInvitee, status: string): Locator {
    return this.findStatusDropdown(invitee)
      .locator('app-dropdown-item')
      .filter({ hasText: new RegExp(`^\\s*${status}\\s*$`) });
  }

  /**
   * Находит заголовок столбца списка сотрудников.
   * @param column Столбец.
   * @returns Локатор подписи заголовка.
   */
  getColumnHeader(column: SortColumn): Locator {
    return this.page
      .locator('app-table-header-cell .cell-name')
      .filter({ hasText: new RegExp(`^\\s*${column.title}\\s*$`) });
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
   * Проверяет, что ответ — список сотрудников с поиском кейса.
   * @param response Ответ, полученный приложением.
   * @returns true для списка с query кейса.
   */
  isCaseList(response: Response): boolean {
    return (
      this.isRequest(response, data.employeeListRequest) &&
      new URL(response.url()).searchParams.get(data.params.query) === this.searchQuery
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

  /**
   * Preconditions: администратор на "Manage Support Personnel"; сотрудники кейса приглашены и приняли
   * приглашения в порядке e2, e3, e1; e2 — "Not active"; "Show not active" установлен; список отфильтрован
   * по метке кейса; сортировка — "Employee's Name" по возрастанию.
   */
  async prepareCase(): Promise<void> {
    await this.logInAsAdmin();
    this.loggedIn = true;
    await this.openSupportPersonnel();
    for (const invitee of Object.values(this.invitees)) await this.sendSupportInvite(invitee);
    for (const key of data.registrationOrder) await this.registerEmployee(this.invitees[key]);
    await this.openCaseList();
    for (const invitee of Object.values(this.invitees))
      if (invitee.status !== data.statuses.active) await this.selectStatus(invitee, invitee.status);
    await this.checkElementCount(this.employeeRows, Object.keys(this.invitees).length);
    await this.restoreInitialSort();
  }

  /** Открывает "Manage Support Personnel" и дожидается списка от приложения. */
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
   * Администратор приглашает сотрудника кейса кнопкой "Invite support personnel" с доступом "Full".
   * @param invitee Сотрудник кейса.
   */
  async sendSupportInvite(invitee: SupportInvitee): Promise<void> {
    await this.waitForRenderedClickDelay(this.inviteButton);
    await this.click(this.inviteButton);
    await this.fill(this.inviteEmailInput, invitee.email, { sensitive: true });
    await this.checkValue(this.inviteEmailInput, invitee.email);
    await this.click(this.fullAccessRadio);
    await this.waitForRenderedClickDelay(this.sendInvitationButton);
    const response = this.page.waitForResponse((r) => this.isRequest(r, data.inviteRequest), {
      timeout: data.inviteResponseTimeoutMs,
    });
    await this.click(this.sendInvitationButton);
    const invited = await test.step(`Дождаться ответа приглашения [сотрудник=${invitee.key}]`, () =>
      response);
    if (!invited.ok())
      throw new Error(
        `Подготовка: приглашение сотрудника ${invitee.key} отклонено: HTTP ${invited.status()}`,
      );
    await this.waitFor(this.inviteEmailInput, 'hidden');
  }

  /**
   * Ищет письма-приглашения сотруднику кейса.
   * @param invitee Сотрудник кейса.
   * @returns Найденные письма.
   */
  findInviteMails(invitee: SupportInvitee): Promise<MailMessage[]> {
    return this.mailbox.findMails({
      recipient: invitee.email,
      since: new Date(this.startedAt.getTime() - data.inviteMail.sinceOffsetMs),
    });
  }

  /**
   * Опрашивает ящик по IMAP, пока не придёт письмо-приглашение сотруднику кейса; ошибки IMAP повторяются.
   * @param invitee Сотрудник кейса.
   * @returns Самое новое письмо-приглашение.
   */
  async waitForInviteMail(invitee: SupportInvitee): Promise<MailMessage> {
    return test.step(`Дождаться письма-приглашения по IMAP [сотрудник=${invitee.key}, ожидание_мс=${data.inviteMail.waitMs}]`, async () => {
      let mails: MailMessage[] = [];
      let lastError = '';
      try {
        await expect
          .poll(
            async () => {
              try {
                mails = await this.findInviteMails(invitee);
              } catch (error) {
                lastError = String(error);
              }
              return mails.length;
            },
            {
              message: `Письмо-приглашение сотруднику ${invitee.key}`,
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
   * Сотрудник кейса принимает приглашение по ссылке из письма в отдельном профиле браузера
   * (сессия администратора сохраняется).
   * @param invitee Сотрудник кейса.
   */
  async registerEmployee(invitee: SupportInvitee): Promise<void> {
    const url = this.readInviteUrl(await this.waitForInviteMail(invitee));
    const context = await this.browser.newContext();
    try {
      const form = new SupportInviteAcceptPage(await context.newPage(), this.baseUrl);
      await form.confirmInvite(url, invitee);
    } finally {
      await context.close();
    }
  }

  /** Устанавливает "Show not active" и фильтрует список поиском по метке кейса. */
  async openCaseList(): Promise<void> {
    await this.setShowNotActive(true);
    await this.waitFor(this.employeeSearchInput);
    if ((await this.employeeSearchInput.inputValue()) === this.searchQuery) return;
    const list = this.waitForResponse(this.page, (r: Response) => this.isCaseList(r));
    await this.fill(this.employeeSearchInput, this.searchQuery);
    await list;
  }

  /**
   * Устанавливает или снимает чекбокс "Show not active" и дожидается обновлённого списка.
   * @param checked Нужное состояние чекбокса.
   */
  async setShowNotActive(checked: boolean): Promise<void> {
    await this.waitFor(this.showNotActiveLabel);
    if ((await this.showNotActiveCheckbox.isChecked()) === checked) return;
    const list = this.waitForResponse(this.page, (r: Response) =>
      this.isRequest(r, data.employeeListRequest),
    );
    await this.click(this.showNotActiveLabel);
    await list;
    await this.checkCheckbox(this.showNotActiveCheckbox, { not: !checked });
  }

  /**
   * Выбирает значение в списке "Status" строки сотрудника кейса и дожидается сохранения статуса.
   * @param invitee Сотрудник кейса.
   * @param status Текст пункта списка.
   */
  async selectStatus(invitee: SupportInvitee, status: string): Promise<void> {
    await this.waitForRenderedClickDelay(this.findStatusDropdown(invitee));
    await this.click(this.findStatusDropdown(invitee));
    await this.waitFor(this.findStatusOption(invitee, status));
    const saved = this.waitForResponse(
      this.page,
      (r: Response) =>
        data.statusRequest.pathPattern.test(new URL(r.url()).pathname) &&
        r.request().method() === data.statusRequest.method,
    );
    await this.click(this.findStatusOption(invitee, status));
    await this.checkEqual(
      (await saved).ok(),
      true,
      `Успешность ${data.statusRequest.method} статуса сотрудника ${invitee.key}`,
    );
  }

  /**
   * Читает Email и видимый статус строк списка в порядке отображения.
   * @returns Строки списка.
   */
  readRows(): Promise<RowText[]> {
    return this.employeeRows.evaluateAll((rows) =>
      rows.map((row) => ({
        email: (row.querySelector('.email')?.textContent ?? '').trim().toLowerCase(),
        status: (row.querySelector('app-dropdown-match .content')?.textContent ?? '')
          .replace(/\s+/g, ' ')
          .trim(),
      })),
    );
  }

  /**
   * Дожидается, пока Email строк на экране совпадут по порядку с ответом списка, и читает строки.
   * @param expectedEmails Email строк из ответа, полученного приложением.
   * @returns Строки на экране.
   */
  async waitForRows(expectedEmails: string[]): Promise<RowText[]> {
    await this.page.waitForFunction(
      (emails) =>
        [...document.querySelectorAll('app-table-body-row')]
          .map((row) => (row.querySelector('.email')?.textContent ?? '').trim().toLowerCase())
          .join('|') === emails,
      expectedEmails.join('|'),
      { timeout: data.pageLoadTimeoutMs },
    );
    return this.readRows();
  }

  /**
   * Нажимает заголовок столбца, дожидается списка от приложения и отрисовки строк в порядке ответа.
   * @param column Столбец.
   * @returns Направление сортировки и порядок строк кейса: статусы для "Status", иначе ключи сотрудников.
   */
  async clickColumnHeader(column: SortColumn): Promise<SortResult> {
    await this.waitForRenderedClickDelay(this.getColumnHeader(column));
    const list = this.waitForResponse(
      this.page,
      (r: Response) =>
        this.isCaseList(r) &&
        new URL(r.url()).searchParams.get(data.params.sortBy) === column.sortBy,
    );
    await this.click(this.getColumnHeader(column));
    const response = await list;
    const direction = new URL(response.url()).searchParams.get(data.params.sortDir) ?? '';
    const expectedEmails = this.collectEmployeeRows(await response.json()).map((row) =>
      (row.email ?? '').toLowerCase(),
    );
    const rows =
      await test.step(`Дождаться отрисовки строк [столбец=${column.title}, направление=${direction}]`, () =>
        this.waitForRows(expectedEmails));
    const keyByEmail = new Map(
      Object.values(this.invitees).map((invitee) => [invitee.email.toLowerCase(), invitee.key]),
    );
    return {
      direction,
      order: rows.map((row) =>
        column.key === 'status' ? row.status : (keyByEmail.get(row.email) ?? row.email),
      ),
    };
  }

  /**
   * Строит ожидаемый порядок строк кейса для столбца и направления.
   * @param column Столбец.
   * @param direction Направление сортировки (asc / desc).
   * @returns Порядок строк кейса.
   */
  buildExpectedOrder(column: SortColumn, direction: string): SortResult {
    const asc = data.expectedAsc[column.key];
    return { direction, order: direction === data.directions.desc ? [...asc].reverse() : asc };
  }

  /**
   * Шаг кейса: нажимает заголовок столбца и проверяет порядок строк в выбранном направлении.
   * @param column Столбец.
   * @param expectedResult Текст пункта Expected results.
   */
  async checkColumnSort(column: SortColumn, expectedResult: string): Promise<void> {
    const actual = await this.clickColumnHeader(column);
    await this.checkDeepEqual(
      actual,
      this.buildExpectedOrder(column, actual.direction),
      `Порядок строк по "${column.title}"`,
      expectedResult,
    );
  }

  /** Возвращает исходную сортировку "Employee's Name" по возрастанию (по адресу страницы). */
  async restoreInitialSort(): Promise<void> {
    for (let click = 0; click < 2; click++) {
      const params = new URL(this.page.url()).searchParams;
      if (
        params.get(data.params.sortBy) === data.initialSort.sortBy &&
        params.get(data.params.sortDir) === data.initialSort.sortDir
      )
        return;
      await this.clickColumnHeader(data.columns.name);
    }
  }

  /**
   * Фильтрует список поиском по Email сотрудника кейса и читает с экрана, есть ли его строка.
   * @param invitee Сотрудник кейса.
   * @returns true, если строка сотрудника отрисована.
   */
  async findOwnRow(invitee: SupportInvitee): Promise<boolean> {
    await this.waitFor(this.employeeSearchInput);
    const filtered = this.page.waitForResponse(
      (r) =>
        this.isRequest(r, data.employeeListRequest) &&
        new URL(r.url()).searchParams.get(data.params.query)?.toLowerCase() ===
          invitee.email.toLowerCase(),
      { timeout: data.pageLoadTimeoutMs },
    );
    await this.fill(this.employeeSearchInput, invitee.email, { sensitive: true });
    const response = await test.step(`Дождаться списка по Email [сотрудник=${invitee.key}]`, () =>
      filtered);
    const rows = this.collectEmployeeRows(await response.json()).length;
    // Строки на экране сменяются после ответа: дожидаемся, пока их станет столько, сколько пришло.
    await expect(this.employeeRows).toHaveCount(rows, { timeout: data.pageLoadTimeoutMs });
    return (await this.findEmployeeRow(invitee).count()) > 0;
  }

  /**
   * Удаляет строку сотрудника кейса (3dot → "Delete employee" → "Delete"), если она есть на экране.
   * Кнопка 3dot скрыта, пока курсор не над строкой.
   * @param invitee Сотрудник кейса.
   */
  async deleteOwnRow(invitee: SupportInvitee): Promise<void> {
    if (!(await this.findOwnRow(invitee))) return;
    await this.hover(this.findEmployeeRow(invitee));
    await this.waitForRenderedClickDelay(this.findEmployeeRowMenu(invitee));
    await this.click(this.findEmployeeRowMenu(invitee));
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
      throw new Error(`Cleanup: удаление сотрудника ${invitee.key}: HTTP ${deleted.status()}`);
    await this.waitFor(this.findEmployeeRow(invitee), 'detached');
  }

  /**
   * Удаляет из ящика письма-приглашения сотруднику кейса; сбой IMAP повторяется, затем записывается.
   * @param invitee Сотрудник кейса.
   */
  async deleteInviteMails(invitee: SupportInvitee): Promise<void> {
    await test.step(`Очистить ящик от писем-приглашений [сотрудник=${invitee.key}]`, async () => {
      let lastError: unknown;
      for (let attempt = 1; attempt <= data.inviteMail.deleteAttempts; attempt++) {
        try {
          await this.mailbox.deleteMails(await this.findInviteMails(invitee));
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
   * Cleanup: возвращает сортировку "Employee's Name" по возрастанию, удаляет через UI своих сотрудников
   * (поиск по Email каждого, с "Show not active"), очищает поиск, снимает "Show not active"
   * и удаляет письма сотрудников кейса.
   */
  async cleanUpCase(): Promise<void> {
    if (this.loggedIn) {
      // Стенд временно перестаёт отвечать: удаление повторяется, уже удалённые строки пропускаются.
      for (let attempt = 1; attempt <= data.cleanupOpenAttempts; attempt++) {
        try {
          if (attempt > 1) await this.openSupportPersonnel();
          await this.openCaseList();
          // Заголовки столбцов есть только у непустого списка: сортировка возвращается до удаления строк.
          if (await this.employeeRows.first().isVisible()) await this.restoreInitialSort();
          for (const invitee of Object.values(this.invitees)) await this.deleteOwnRow(invitee);
          break;
        } catch (error) {
          if (attempt === data.cleanupOpenAttempts) throw error;
          test.info().annotations.push({
            type: 'cleanup-retry',
            description: `Удаление сотрудников кейса повторяется после сбоя: ${String(error)}`,
          });
        }
      }
      const list = this.waitForResponse(this.page, (r: Response) =>
        this.isRequest(r, data.employeeListRequest),
      );
      await this.fill(this.employeeSearchInput, '');
      await list;
      await this.setShowNotActive(false);
    }
    for (const invitee of Object.values(this.invitees)) await this.deleteInviteMails(invitee);
  }

  /**
   * Сценарий AA-901197-001: сортировка списка "Manage Support Personnel" по "Employee's Name", "Email",
   * "Status" и "Registered" (по одному нажатию заголовка на шаг).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 4.1.
   */
  static async checkSupportPersonnelSort({
    supportPersonnelSortPage: personnel,
    expectedResult,
  }: SupportPersonnelSortFixtures): Promise<void> {
    // Шаг 1: заголовок "Employee's Name".
    await personnel.checkColumnSort(data.columns.name, data.expected.nameSort);
    // Шаг 2: заголовок "Email".
    await personnel.checkColumnSort(data.columns.email, data.expected.emailSort);
    // Шаг 3: заголовок "Status".
    await personnel.checkColumnSort(data.columns.status, data.expected.statusSort);
    // Шаг 4: заголовок "Registered".
    await personnel.checkColumnSort(data.columns.registered, expectedResult);
  }
}
