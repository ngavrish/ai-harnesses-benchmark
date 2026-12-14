import {
  test,
  type BrowserContext,
  type Locator,
  type Page,
  type Response,
} from '@playwright/test';
import { EMPLOYEE_DELETE_CONFIRMATION as data } from '../testdata/employeeDeleteConfirmation.js';
import { EmployeeInvitePage } from './EmployeeInvitePage.js';
import { CaseEmployeeAccount } from './EmployeeSupportedVehiclesPage.js';

type EmployeeDeleteConfirmationFixtures = Parameters<
  Parameters<typeof import('../testdata/employeeDeleteConfirmationFixtures.js').test>[2]
>[0];

/** Имя и фамилия эмплои в окне "INVITE EMPLOYEE". */
type Invitee = { firstName: string; lastName: string };

/**
 * Строка одного эмплои кейса на "Manage Employees" техника A: приглашение, поиск строки по Email,
 * меню 3dot и окно "DELETE THIS EMPLOYEE?".
 */
export class CaseEmployee extends EmployeeInvitePage {
  /** Строка удалена сценарием или Cleanup. */
  deleted = false;

  /**
   * Связывает строку эмплои с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param employeeEmail Email эмплои с меткой прогона.
   * @param invitee Имя и фамилия эмплои.
   */
  constructor(
    page: Page,
    override readonly employeeEmail: string,
    private readonly invitee: Invitee,
  ) {
    super(page);
  }

  /**
   * Находит поле "Search by name, email" списка эмплои.
   * @returns Локатор поля.
   */
  get searchInput(): Locator {
    return this.page.locator('input[formcontrolname="search"]');
  }

  /**
   * Находит пункт открытого дропдауна меню 3dot по тексту.
   * @param text Текст пункта.
   * @returns Локатор пункта.
   */
  getMenuItem(text: RegExp): Locator {
    return this.page
      .locator('app-context-menu.open app-context-menu-item')
      .filter({ hasText: text });
  }

  /**
   * Находит заголовок модального окна "DELETE THIS EMPLOYEE?".
   * @returns Локатор заголовка.
   */
  get deleteModalTitle(): Locator {
    return this.page
      .locator('app-modal-responsive app-modal-title .title')
      .filter({ hasText: data.texts.deleteModalTitle });
  }

  /**
   * Находит кнопку "Delete" окна "DELETE THIS EMPLOYEE?".
   * @returns Локатор кнопки.
   */
  get deleteModalConfirmButton(): Locator {
    return this.page
      .locator('app-modal-responsive')
      .filter({
        has: this.page
          .locator('app-modal-title .title')
          .filter({ hasText: data.texts.deleteModalTitle }),
      })
      .locator('app-modal-footer app-button')
      .filter({ hasText: data.texts.deleteConfirm });
  }

  /**
   * Находит строку эмплои со статусом "Active".
   * @returns Локатор строки.
   */
  get activeEmployeeRow(): Locator {
    return this.employeeRow.filter({ hasText: data.texts.activeStatus });
  }

  /**
   * Находит кнопку модального окна по тексту (для окна ошибки долгого приглашения).
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  getModalButton(text: RegExp): Locator {
    return this.page.locator('app-modal-responsive app-button:visible').filter({ hasText: text });
  }

  /** Вводит "First name", "Last name" и "Email" эмплои кейса в окне "INVITE EMPLOYEE". */
  override async fillInvitee(): Promise<void> {
    await this.fill(this.firstNameInput, this.invitee.firstName);
    await this.fill(this.lastNameInput, this.invitee.lastName);
    await this.fill(this.emailInput, this.employeeEmail, { sensitive: true });
    await this.checkValue(this.emailInput, this.employeeEmail);
  }

  /**
   * Сравнивает ответ с запросом списка эмплои, отфильтрованного по Email эмплои кейса.
   * @param response Ответ стенда.
   * @returns true, если это список с поиском по Email эмплои.
   */
  isOwnListResponse(response: Response): boolean {
    if (!this.isRequest(response, data.employeeListRequest)) return false;
    return new URL(response.url()).searchParams.get('query') === this.employeeEmail;
  }

  /**
   * Приглашает эмплои кейса: "Invite employee" → имя, фамилия, Email → "Send invitation".
   * POST приглашения ждётся до 120 с; если клиент раньше показал ошибку, окна закрываются.
   */
  async sendCaseInvitation(): Promise<void> {
    await this.openInviteModal();
    await this.fillInvitee();
    await this.waitForRenderedClickDelay(this.sendInvitationButton);
    const invited = this.page.waitForResponse((r) => this.isRequest(r, data.inviteRequest), {
      timeout: data.inviteResponseTimeoutMs,
    });
    await this.click(this.sendInvitationButton);
    const response =
      await test.step(`Дождаться ответа приглашения [запрос=${data.inviteRequest.path}]`, () =>
        invited);
    if (!response.ok())
      throw new Error(`Подготовка: приглашение эмплои отклонено: HTTP ${response.status()}`);
    await this.closeInviteModals();
  }

  /** Закрывает окно ошибки долгого запроса ("OK") и окно приглашения ("Cancel"), если они остались открыты. */
  async closeInviteModals(): Promise<void> {
    for (const text of [/^\s*OK\s*$/, /^\s*Cancel\s*$/]) {
      if (!(await this.firstNameInput.isVisible())) return;
      const button = this.getModalButton(text).first();
      if (await button.isVisible()) {
        await this.waitForRenderedClickDelay(button);
        await this.click(button);
      }
    }
    await this.waitFor(this.firstNameInput, 'hidden');
  }

  /** Ищет строку эмплои кейса полем "Search by name, email" и дожидается отфильтрованного списка. */
  async findEmployeeBySearch(): Promise<void> {
    await this.closeSwitchAppsHint();
    await this.waitFor(this.searchInput);
    if ((await this.getInputValue(this.searchInput)) === this.employeeEmail)
      await this.fill(this.searchInput, '');
    const listed = this.page.waitForResponse((r) => this.isOwnListResponse(r), {
      timeout: data.pageLoadTimeoutMs,
    });
    await this.fill(this.searchInput, this.employeeEmail, { sensitive: true });
    await test.step(`Дождаться списка эмплои [запрос=${data.employeeListRequest.path}]`, () =>
      listed);
  }

  /** Нажимает кнопку 3dot в строке эмплои кейса. */
  async openRowMenu(): Promise<void> {
    await this.closeSwitchAppsHint();
    await this.waitForRenderedClickDelay(this.employeeRowMenu);
    await this.click(this.employeeRowMenu);
  }

  /**
   * Выбирает пункт открытого дропдауна меню 3dot.
   * @param text Текст пункта.
   */
  async selectMenuItem(text: RegExp): Promise<void> {
    const item = this.getMenuItem(text);
    await this.waitForRenderedClickDelay(item);
    await this.click(item);
  }

  /** Нажимает "Delete" в окне "DELETE THIS EMPLOYEE?" и дожидается DELETE и обновлённого списка. */
  async confirmDelete(): Promise<void> {
    await this.waitForRenderedClickDelay(this.deleteModalConfirmButton);
    const removed = this.page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname
          .toLowerCase()
          .startsWith(data.deleteEmployeeRequest.pathPrefix.toLowerCase()) &&
        r.request().method() === data.deleteEmployeeRequest.method,
      { timeout: data.pageLoadTimeoutMs },
    );
    const listed = this.page.waitForResponse((r) => this.isOwnListResponse(r), {
      timeout: data.pageLoadTimeoutMs,
    });
    await this.click(this.deleteModalConfirmButton);
    const response =
      await test.step(`Дождаться удаления эмплои [запрос=${data.deleteEmployeeRequest.pathPrefix}]`, () =>
        removed);
    if (response.ok()) this.deleted = true;
    await test.step(`Дождаться списка эмплои [запрос=${data.employeeListRequest.path}]`, () =>
      listed);
  }

  /** Cleanup: удаляет строку эмплои кейса через меню 3dot, если сценарий её не удалил. */
  async deleteRemainingRow(): Promise<void> {
    if (this.deleted) return;
    await this.findEmployeeBySearch();
    if ((await this.employeeRow.count()) === 0) return;
    await this.openRowMenu();
    await this.selectMenuItem(data.texts.deleteAny);
    await this.confirmDelete();
  }
}

/**
 * Кейс AA-900797-001: техник A на "Manage Employees" удаляет Pending эмплои ("Delete invite")
 * и Active эмплои ("Delete employee") через окно "DELETE THIS EMPLOYEE?".
 * Preconditions: техник A входит, приглашает эмплои +aa900797-emp2 (принимает приглашение по письму
 * в отдельном контексте браузера → "Active") и +aa900797-emp (остаётся "Pending"), открывает
 * "Manage Employees". Cleanup удаляет оставшиеся строки эмплои кейса и письма-приглашения.
 */
export class EmployeeDeleteConfirmationPage {
  /** Pending эмплои {{MAIL_LOCAL}}+aa900797-emp. */
  readonly pending: CaseEmployee;
  /** Active эмплои {{MAIL_LOCAL}}+aa900797-emp2. */
  readonly active: CaseEmployee;
  /** Контекст браузера эмплои, принимающего приглашение. */
  private employeeContext?: BrowserContext;

  /**
   * Связывает кейс с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    this.pending = new CaseEmployee(page, data.buildPendingEmail(), data.pendingInvitee);
    this.active = new CaseEmployee(page, data.buildActiveEmail(), data.activeInvitee);
  }

  /** Preconditions: Pending и Active эмплои кейса у техника A, открыта "Manage Employees". */
  async prepareCase(): Promise<void> {
    await this.pending.logIn();
    await this.active.openManageEmployees();
    await this.active.sendCaseInvitation();
    await this.pending.sendCaseInvitation();
    await this.confirmActiveInvitation();
    await this.active.openManageEmployees();
    await this.active.findEmployeeBySearch();
    await this.active.waitFor(this.active.activeEmployeeRow);
    await this.pending.findEmployeeBySearch();
    await this.pending.waitFor(
      this.pending.employeeRow.filter({ hasText: data.texts.pendingStatus }),
    );
  }

  /** Эмплои +aa900797-emp2 открывает ссылку из письма-приглашения и регистрируется с паролем TEST_PASSWORD. */
  async confirmActiveInvitation(): Promise<void> {
    const message = await this.active.waitForInviteMail();
    if (!message) throw new Error(`Письмо-приглашение не пришло: ${this.active.mailPollSummary}`);
    const browser = this.page.context().browser();
    if (!browser) throw new Error('Подготовка: нет браузера для контекста эмплои');
    this.employeeContext = await browser.newContext();
    const account = new CaseEmployeeAccount(
      await this.employeeContext.newPage(),
      data.readEnv('WEB_BASE_URL'),
    );
    await account.confirmInvite(account.readInviteUrl(message), this.active.employeeEmail);
    await this.employeeContext.close();
    this.employeeContext = undefined;
  }

  /** Cleanup: удаляет оставшиеся строки эмплои кейса и письма-приглашения, закрывает контекст эмплои. */
  async cleanUpCase(): Promise<void> {
    await this.employeeContext?.close();
    if (!this.pending.deleted || !this.active.deleted) {
      await this.pending.openManageEmployees();
      await this.pending.deleteRemainingRow();
      await this.active.deleteRemainingRow();
    }
    await this.pending.deleteInviteMails();
    await this.active.deleteInviteMails();
  }

  /**
   * Сценарий AA-900797-001: удаление Pending (1.1–3.1) и Active (4.1–6.1) эмплои после подтверждения
   * в окне "DELETE THIS EMPLOYEE?".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkEmployeesDeleted({
    employeeDeleteConfirmationPage: { pending, active },
    expectedResult,
  }: EmployeeDeleteConfirmationFixtures): Promise<void> {
    // Шаг 1: кнопка 3dot в строке Pending эмплои.
    await pending.findEmployeeBySearch();
    await pending.openRowMenu();
    await pending.checkVisibility(
      pending.getMenuItem(data.texts.deleteInvite),
      data.expected.pendingMenu,
    );
    // Шаг 2: "Delete invite".
    await pending.selectMenuItem(data.texts.deleteInvite);
    await pending.checkVisibility(pending.deleteModalTitle, data.expected.pendingModal);
    // Шаг 3: "Delete" в окне "DELETE THIS EMPLOYEE?".
    await pending.confirmDelete();
    await pending.checkElementCount(pending.employeeRow, 0, data.expected.pendingDeleted);
    // Шаг 4: кнопка 3dot в строке Active эмплои.
    await active.findEmployeeBySearch();
    await active.openRowMenu();
    await active.checkVisibility(
      active.getMenuItem(data.texts.deleteEmployee),
      data.expected.activeMenu,
    );
    // Шаг 5: "Delete employee".
    await active.selectMenuItem(data.texts.deleteEmployee);
    await active.checkVisibility(active.deleteModalTitle, data.expected.activeModal);
    // Шаг 6: "Delete" в окне "DELETE THIS EMPLOYEE?".
    await active.confirmDelete();
    await active.checkElementCount(active.employeeRow, 0, expectedResult);
  }
}
