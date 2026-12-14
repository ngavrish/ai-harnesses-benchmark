import { test, type Locator, type Page, type Response } from '@playwright/test';
import { ImapInbox } from '../api/ImapInbox.w2.js';
import {
  SUPPORT_PERSONNEL_SCROLL as data,
  type ScrollInvitee,
} from '../testdata/supportPersonnelScroll.w5.js';
import { expect } from '../ui/failureEvidence.js';
import { WebPageObject } from './WebPageObject.w5-1.js';

type SupportPersonnelScrollFixtures = Parameters<
  Parameters<typeof import('../testdata/supportPersonnelScrollFixtures.w5.js').test>[2]
>[0];

/** Путь и метод запроса, который отправляет приложение. */
type RequestFilter = { path: string; method: string };

/** Строка ответа списка сотрудников, полученного приложением. */
type EmployeeRow = { email?: string };

/** Положение окна, Email строк списка по порядку и Email строк, целиком видимых в окне. */
type ScrollState = { scrollY: number; atBottom: boolean; emails: string[]; inViewport: string[] };

/**
 * Страница "Manage Support Personnel" администратора AA для кейса AA-901196-001.
 * Preconditions: окно 1366×768, вход администратора, 18 Pending сотрудников поддержки кейса,
 * приглашённых через "Invite support personnel"; список отсортирован по Email и отфильтрован поиском
 * по своей метке, порядок строк зафиксирован. Сценарий прокручивает список вниз до конца колесом мыши.
 * Cleanup удаляет через UI только своих сотрудников (поиск по Email каждого) и их письма-приглашения.
 */
export class SupportPersonnelScrollPage extends WebPageObject {
  /** Сотрудники поддержки кейса 1–18. */
  readonly invitees: ScrollInvitee[];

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
   * Связывает страницу кейса с браузерной страницей и номером повтора.
   * @param page Браузерная страница администратора.
   * @param attempt Номер повтора теста.
   */
  constructor(
    readonly page: Page,
    attempt: number,
  ) {
    super();
    this.invitees = data.buildInvitees(attempt);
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
   * Находит строки списка сотрудников.
   * @returns Локатор строк.
   */
  get employeeRows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Находит строку сотрудника кейса по Email.
   * @param invitee Сотрудник кейса.
   * @returns Локатор строки.
   */
  findEmployeeRow(invitee: ScrollInvitee): Locator {
    return this.employeeRows.filter({ hasText: invitee.email });
  }

  /**
   * Находит кнопку меню 3dot строки сотрудника кейса.
   * @param invitee Сотрудник кейса.
   * @returns Локатор кнопки меню.
   */
  findEmployeeRowMenu(invitee: ScrollInvitee): Locator {
    return this.findEmployeeRow(invitee).locator('app-context-menu .dropdown-icon').first();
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
   * Проверяет, что ответ — список сотрудников кейса (поиск по метке, сортировка по Email).
   * @param response Ответ, полученный приложением.
   * @returns true для списка с поиском и сортировкой кейса.
   */
  isCaseList(response: Response): boolean {
    if (!this.isRequest(response, data.employeeListRequest)) return false;
    const params = new URL(response.url()).searchParams;
    return (
      params.get(data.params.query) === this.searchQuery &&
      params.get(data.params.sortBy) === data.listSort.sortBy &&
      params.get(data.params.sortDir) === data.listSort.sortDir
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
   * Preconditions: окно 1366×768, администратор на "Manage Support Personnel"; 18 сотрудников кейса
   * приглашены; список отсортирован по Email, отфильтрован по метке кейса и прокручен к началу.
   */
  async prepareCase(): Promise<void> {
    await this.page.setViewportSize(data.viewport);
    await this.logInAsAdmin();
    this.loggedIn = true;
    await this.openSupportPersonnel();
    for (const invitee of this.invitees) await this.sendSupportInvite(invitee);
    await this.openCaseList();
  }

  /** Открывает "Manage Support Personnel" с сортировкой по Email и дожидается списка от приложения. */
  async openSupportPersonnel(): Promise<void> {
    const route = `${data.routes.employeeList}?${data.params.sortBy}=${data.listSort.sortBy}&${data.params.sortDir}=${data.listSort.sortDir}`;
    const listLoaded = this.page.waitForResponse(
      (r) => this.isRequest(r, data.employeeListRequest),
      { timeout: data.pageLoadTimeoutMs },
    );
    await test.step(`Дождаться списка сотрудников [путь=${data.employeeListRequest.path}]`, () =>
      Promise.all([listLoaded, this.openRoute(route)]));
    await this.waitFor(this.globalLoading, 'detached');
  }

  /**
   * Администратор приглашает сотрудника кейса кнопкой "Invite support personnel" с доступом "Full".
   * @param invitee Сотрудник кейса.
   */
  async sendSupportInvite(invitee: ScrollInvitee): Promise<void> {
    await this.waitForRenderedClickDelay(this.inviteButton);
    await this.click(this.inviteButton);
    await this.fill(this.inviteEmailInput, invitee.email, { sensitive: true });
    await this.checkValue(this.inviteEmailInput, invitee.email);
    await this.click(this.fullAccessRadio);
    await this.waitForRenderedClickDelay(this.sendInvitationButton);
    // Ответ приглашения бывает дольше лимита метода waitForResponse (15 с): ожидание — с отдельным таймаутом.
    const response = this.page.waitForResponse((r) => this.isRequest(r, data.inviteRequest), {
      timeout: data.inviteResponseTimeoutMs,
    });
    await this.click(this.sendInvitationButton);
    const invited =
      await test.step(`Дождаться ответа приглашения [сотрудник=${invitee.number}]`, () => response);
    if (!invited.ok())
      throw new Error(
        `Подготовка: приглашение сотрудника ${invitee.number} отклонено: HTTP ${invited.status()}`,
      );
    await this.waitFor(this.inviteEmailInput, 'hidden');
  }

  /**
   * Открывает список заново, фильтрует его поиском по метке кейса и дожидается отрисовки
   * строк, которые приложение получило в ответ на поиск.
   */
  async openCaseList(): Promise<void> {
    await this.openSupportPersonnel();
    await this.waitFor(this.employeeSearchInput);
    const list = this.page.waitForResponse((r) => this.isCaseList(r), {
      timeout: data.pageLoadTimeoutMs,
    });
    await this.fill(this.employeeSearchInput, this.searchQuery);
    const response = await test.step(`Дождаться списка кейса [поиск=${this.searchQuery}]`, () =>
      list);
    const expectedEmails = this.collectEmployeeRows(await response.json()).map((row) =>
      (row.email ?? '').toLowerCase(),
    );
    await test.step(`Дождаться отрисовки строк кейса [строк=${expectedEmails.length}]`, async () => {
      await this.page.waitForFunction(
        (emails) =>
          [...document.querySelectorAll('app-table-body-row')]
            .map((row) => (row.querySelector('.email')?.textContent ?? '').trim().toLowerCase())
            .join('|') === emails,
        expectedEmails.join('|'),
        { timeout: data.pageLoadTimeoutMs },
      );
    });
    await this.checkMinimum(
      await this.employeeRows.count(),
      1,
      'Строки сотрудников кейса на экране после поиска по метке',
    );
  }

  /**
   * Фильтрует список поиском по Email сотрудника кейса и читает с экрана, есть ли его строка.
   * @param invitee Сотрудник кейса.
   * @returns true, если строка сотрудника отрисована.
   */
  async findOwnRow(invitee: ScrollInvitee): Promise<boolean> {
    await this.waitFor(this.employeeSearchInput);
    const filtered = this.page.waitForResponse(
      (r) =>
        this.isRequest(r, data.employeeListRequest) &&
        new URL(r.url()).searchParams.get(data.params.query)?.toLowerCase() ===
          invitee.email.toLowerCase(),
      { timeout: data.pageLoadTimeoutMs },
    );
    await this.fill(this.employeeSearchInput, invitee.email, { sensitive: true });
    const response =
      await test.step(`Дождаться списка по Email [сотрудник=${invitee.number}]`, () => filtered);
    const rows = this.collectEmployeeRows(await response.json()).length;
    // Строки на экране сменяются после ответа: дожидаемся, пока их станет столько, сколько пришло.
    await expect(this.employeeRows).toHaveCount(rows, { timeout: data.pageLoadTimeoutMs });
    return (await this.findEmployeeRow(invitee).count()) > 0;
  }

  /**
   * Удаляет строку сотрудника кейса (3dot → "Delete employee" → "Delete"), если она есть на экране.
   * Кнопка 3dot скрыта (visibility: hidden), пока курсор не над строкой.
   * @param invitee Сотрудник кейса.
   */
  async deleteOwnRow(invitee: ScrollInvitee): Promise<void> {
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
      throw new Error(`Cleanup: удаление сотрудника ${invitee.number}: HTTP ${deleted.status()}`);
    await this.waitFor(this.findEmployeeRow(invitee), 'detached');
  }

  /**
   * Ищет письма-приглашения сотруднику кейса.
   * @param invitee Сотрудник кейса.
   * @returns Найденные письма.
   */
  findInviteMails(invitee: ScrollInvitee) {
    return this.mailbox.findMails({
      recipient: invitee.email,
      since: new Date(this.startedAt.getTime() - data.mailSinceOffsetMs),
    });
  }

  /**
   * Опрашивает ящик IMAP, пока не придёт письмо-приглашение сотруднику кейса.
   * @param invitee Сотрудник кейса.
   * @returns true, если письмо пришло за отведённое время.
   */
  async pollInviteMail(invitee: ScrollInvitee): Promise<boolean> {
    return test.step(`Дождаться письма-приглашения по IMAP [ожидание_мс=${data.cleanupMailWaitMs}]`, async () => {
      try {
        await expect
          .poll(
            async () => {
              try {
                return (await this.findInviteMails(invitee)).length;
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

  /**
   * Удаляет из ящика письма-приглашения сотруднику кейса; сбой IMAP повторяется, затем записывается.
   * @param invitee Сотрудник кейса.
   */
  async deleteInviteMails(invitee: ScrollInvitee): Promise<void> {
    await test.step(`Очистить ящик от писем-приглашений [сотрудник=${invitee.number}]`, async () => {
      let lastError: unknown;
      for (let attempt = 1; attempt <= data.mailDeleteAttempts; attempt++) {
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
   * Читает с экрана положение окна, Email строк списка по порядку и Email строк, целиком видимых в окне.
   * @returns Состояние прокрутки.
   */
  readScrollState(): Promise<ScrollState> {
    return this.page.evaluate(() => {
      const rows = [...document.querySelectorAll('app-table-body-row')];
      /**
       * Читает Email строки списка.
       * @param row Строка списка.
       * @returns Email в нижнем регистре.
       */
      const readEmail = (row: Element): string =>
        (row.querySelector('.email')?.textContent ?? '').trim().toLowerCase();
      const scroller = document.scrollingElement ?? document.documentElement;
      return {
        scrollY: window.scrollY,
        atBottom: window.scrollY + window.innerHeight >= scroller.scrollHeight - 1,
        emails: rows.map(readEmail),
        inViewport: rows
          .filter((row) => {
            const rect = row.getBoundingClientRect();
            return rect.height > 0 && rect.top >= 0 && rect.bottom <= window.innerHeight;
          })
          .map(readEmail),
      };
    });
  }

  /**
   * Шаг 1: прокручивает список вниз колесом мыши, пока не подгрузятся все строки кейса
   * и окно не дойдёт до низа.
   * @returns Состояние после прокрутки.
   */
  async scrollListDown(): Promise<ScrollState> {
    const box = await this.employeeRows.first().boundingBox();
    await this.page.mouse.move(
      data.viewport.width / 2,
      box ? box.y + box.height / 2 : data.viewport.height / 2,
    );
    let state = await this.readScrollState();
    for (let step = 0; step < data.maxWheelSteps; step++) {
      if (state.atBottom && state.emails.length >= data.employeeCount) break;
      const before = state;
      await test.step(`Прокрутить список колесом мыши [пиксели=${data.wheelStepPx}, шаг=${step + 1}]`, async () => {
        await this.page.mouse.wheel(0, data.wheelStepPx);
        // Прокрутка либо сдвигает окно, либо (внизу) подгружает следующую порцию строк.
        await this.page.waitForFunction(
          ({ y, rows }) =>
            window.scrollY !== y || document.querySelectorAll('app-table-body-row').length > rows,
          { y: before.scrollY, rows: before.emails.length },
          { timeout: data.pageLoadTimeoutMs },
        );
      });
      state = await this.readScrollState();
    }
    return state;
  }

  /** Cleanup: удаляет через UI своих сотрудников (поиск по Email каждого) и их письма-приглашения. */
  async cleanUpCase(): Promise<void> {
    if (!this.loggedIn) return;
    // Стенд временно перестаёт отвечать: удаление повторяется, уже удалённые строки пропускаются.
    for (let attempt = 1; attempt <= data.cleanupOpenAttempts; attempt++) {
      try {
        await this.openSupportPersonnel();
        for (const invitee of this.invitees) await this.deleteOwnRow(invitee);
        break;
      } catch (error) {
        if (attempt === data.cleanupOpenAttempts) throw error;
        test.info().annotations.push({
          type: 'cleanup-retry',
          description: `Удаление сотрудников кейса повторяется после сбоя: ${String(error)}`,
        });
      }
    }
    const last = this.invitees.at(-1);
    if (last && !(await this.pollInviteMail(last)))
      test.info().annotations.push({
        type: 'cleanup-warning',
        description: 'Письма-приглашения не пришли за время ожидания Cleanup',
      });
    for (const invitee of this.invitees) await this.deleteInviteMails(invitee);
  }

  /**
   * Сценарий AA-901196-001: прокрутка списка "Manage Support Personnel" вниз до конца.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 1.1.
   */
  static async checkSupportPersonnelScroll({
    supportPersonnelScrollPage: personnel,
    expectedResult,
  }: SupportPersonnelScrollFixtures): Promise<void> {
    // Порядок записей до прокрутки фиксируется.
    const before = await personnel.readScrollState();
    test.info().annotations.push({
      type: 'scroll-before',
      description: `scrollY=${before.scrollY}, строк=${before.emails.length}, в окне=${before.inViewport.length}`,
    });
    // Шаг 1: прокрутка списка вниз до конца.
    const after = await personnel.scrollListDown();
    test.info().annotations.push({
      type: 'scroll-after',
      description: `scrollY=${after.scrollY}, строк=${after.emails.length}, в окне=${after.inViewport.length}`,
    });
    const shownAfter = after.inViewport.filter((email) => !before.inViewport.includes(email));
    await personnel.checkMinimum(
      shownAfter.length,
      1,
      'Записи в окне после прокрутки, которых не было видно до неё',
      expectedResult,
    );
    await personnel.checkDeepEqual(
      after.emails.slice(0, before.emails.length),
      before.emails,
      'Записи, бывшие в списке до прокрутки, на прежних местах',
      expectedResult,
    );
    await personnel.checkDeepEqual(
      after.emails.filter((email, index) => after.emails.indexOf(email) !== index),
      [],
      'Повторяющиеся записи после прокрутки',
      expectedResult,
    );
    const expectedEmails = personnel.invitees.map((invitee) => invitee.email.toLowerCase()).sort();
    await personnel.checkDeepEqual(
      after.emails,
      expectedEmails,
      'Все записи кейса после прокрутки по возрастанию Email',
      expectedResult,
    );
  }
}
