import { test, type Locator, type Page, type Response } from '@playwright/test';
import { EMPLOYEE_INVITE as base } from '../testdata/employeeInvite.js';
import { EMPLOYEE_REINVITE_VALIDATION as data } from '../testdata/employeeReinviteValidation.js';
import { EmployeeInvitePage } from './EmployeeInvitePage.wip.js';

type EmployeeReinviteValidationFixtures = Parameters<
  Parameters<typeof import('../testdata/employeeReinviteValidationFixtures.js').test>[2]
>[0];

/**
 * Страница "Manage Employees" техника A для кейса AA-900814-001.
 * Preconditions входят техником A и создают Pending приглашение на адрес прогона кнопкой "Invite employee";
 * сценарий повторно приглашает тот же Email и проверяет ошибку валидации в окне "INVITE EMPLOYEE";
 * Cleanup закрывает окно ("Cancel"), удаляет своё приглашение ("Delete invite" → "Delete") и письма.
 */
export class EmployeeReinviteValidationPage extends EmployeeInvitePage {
  /** Email приглашаемого с меткой прогона. */
  override readonly employeeEmail: string;

  /** Выполнен ли вход техником A (иначе Cleanup на стенде не нужен). */
  private loggedIn = false;

  /**
   * Связывает страницу кейса со страницей техника A и номером повтора.
   * @param page Браузерная страница техника A.
   * @param attempt Номер повтора теста.
   */
  constructor(page: Page, attempt: number) {
    super(page);
    this.employeeEmail = data.buildEmployeeEmail(attempt);
  }

  /**
   * Находит подсказку об ошибке валидации у полей окна "INVITE EMPLOYEE".
   * @returns Локатор подсказки.
   */
  get inviteFieldError(): Locator {
    return this.inviteModal.locator('.with-error').first();
  }

  /**
   * Находит поле поиска "Search by name, email" списка эмплои.
   * @returns Локатор поля.
   */
  get searchInput(): Locator {
    return this.page.locator('input[formcontrolname="search"]');
  }

  /**
   * Находит видимую кнопку модального окна по тексту.
   * @param text Текст кнопки.
   * @returns Локатор кнопок.
   */
  getModalButton(text: RegExp): Locator {
    return this.page.locator('app-modal-responsive app-button:visible').filter({ hasText: text });
  }

  /**
   * Preconditions: техник A авторизован, открыта "Manage Employees", у техника есть Pending приглашение
   * на адрес прогона (отправлено кнопкой "Invite employee" с "AA-900814" / "employee").
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    this.loggedIn = true;
    await this.openManageEmployees();
    await this.openInviteModal();
    await this.fillInvitee();
    await this.submitFirstInvitation();
    await this.openManageEmployees();
    await this.findOwnRows();
    if (this.employeeIds.length === 0)
      throw new Error('Подготовка: Pending приглашение не появилось в списке эмплои');
  }

  /**
   * Подготовка: нажимает "Send invitation" и ждёт ответа POST приглашения с запасом (он бывает дольше 30 с),
   * затем закрывает оставшиеся окна.
   */
  async submitFirstInvitation(): Promise<void> {
    await this.waitForRenderedClickDelay(this.sendInvitationButton);
    const invited = this.page.waitForResponse((r) => this.isRequest(r, base.inviteRequest), {
      timeout: data.inviteResponseTimeoutMs,
    });
    await this.click(this.sendInvitationButton);
    const response =
      await test.step(`Дождаться ответа первого приглашения [приглашаемый=${data.invitee.firstName}]`, () =>
        invited);
    if (!response.ok())
      throw new Error(`Подготовка: первое приглашение отклонено: HTTP ${response.status()}`);
    await this.closeInviteModals();
  }

  /** Закрывает окно ошибки долгого запроса ("OK") и окно приглашения ("Cancel"), если они открыты. */
  async closeInviteModals(): Promise<void> {
    for (const text of [data.texts.modalOk, data.texts.modalCancel]) {
      if (!(await this.firstNameInput.isVisible())) return;
      const button = this.getModalButton(text).first();
      if (await button.isVisible()) {
        await this.waitForRenderedClickDelay(button);
        await this.click(button);
      }
    }
    await this.waitFor(this.firstNameInput, 'hidden');
  }

  /** Читает строки приглашаемого через запрос списка с поиском по Email (список постраничный). */
  async findOwnRows(): Promise<void> {
    await test.step(`Прочитать строки приглашаемого в списке [запрос=${base.employeeListRequest.path}]`, async () => {
      const url = new URL(base.employeeListRequest.path, this.page.url());
      url.searchParams.set(data.params.skip, '0');
      url.searchParams.set(data.params.take, '15');
      url.searchParams.set(data.params.query, this.employeeEmail);
      const response = await this.page.request.get(url.href);
      if (!response.ok())
        throw new Error(`GET ${base.employeeListRequest.path}: HTTP ${response.status()}`);
      this.employeeIds = this.collectEmployeeRows(await response.json())
        .filter((row) => row.email?.toLowerCase() === this.employeeEmail.toLowerCase())
        .map((row) => String(row.id));
    });
  }

  /** Шаг 2: вводит "First name" "AA-900814", "Last name" "employee" и Email приглашаемого. */
  override async fillInvitee(): Promise<void> {
    await this.fill(this.firstNameInput, data.invitee.firstName);
    await this.fill(this.lastNameInput, data.invitee.lastName);
    await this.fill(this.emailInput, this.employeeEmail, { sensitive: true });
    await this.checkValue(this.emailInput, this.employeeEmail);
  }

  /**
   * Шаг 3: нажимает "Send invitation" и дожидается ответа на приглашение; результат проверяет пункт 3.1.
   * Код ответа записывается в аннотацию.
   */
  override async sendInvitation(): Promise<void> {
    await this.waitForRenderedClickDelay(this.sendInvitationButton);
    const invited = this.page.waitForResponse((r) => this.isRequest(r, base.inviteRequest), {
      timeout: data.inviteResponseTimeoutMs,
    });
    await this.click(this.sendInvitationButton);
    const response =
      await test.step(`Дождаться ответа повторного приглашения [приглашаемый=${data.invitee.firstName}]`, () =>
        invited);
    test.info().annotations.push({
      type: 'reinvite-response',
      description: `${base.inviteRequest.method} ${base.inviteRequest.path}: HTTP ${response.status()}`,
    });
  }

  /**
   * Cleanup: закрывает окно "INVITE EMPLOYEE" кнопкой "Cancel", находит своё приглашение поиском
   * "Search by name, email" и удаляет его ("Delete invite" → "Delete").
   */
  async cleanUpCase(): Promise<void> {
    if (!this.loggedIn) return;
    if (await this.firstNameInput.isVisible()) await this.closeInviteModals();
    await this.openManageEmployees();
    await this.waitFor(this.searchInput);
    const list = this.waitForResponse(
      this.page,
      (r: Response) =>
        this.isRequest(r, base.employeeListRequest) &&
        new URL(r.url()).searchParams.get(data.params.query) === this.employeeEmail,
    );
    await this.fill(this.searchInput, this.employeeEmail, { sensitive: true });
    await this.readEmployeeList(await list);
    if (this.employeeIds.length === 0) return;
    await this.deleteInvite();
    await this.waitFor(this.employeeRow, 'detached');
  }

  /**
   * Сценарий AA-900814-001: повторное приглашение на Email с Pending приглашением — окно "INVITE EMPLOYEE"
   * и ошибка валидации после "Send invitation".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkReinviteValidation({
    employeeReinviteValidationPage: employees,
    expectedResult,
  }: EmployeeReinviteValidationFixtures): Promise<void> {
    // Шаг 1: "Invite employee".
    await employees.openInviteModal();
    await employees.checkVisibility(employees.inviteModalTitle, data.expected.inviteModalOpened);
    // Шаг 2: "First name", "Last name", "Email".
    await employees.fillInvitee();
    // Шаг 3: "Send invitation".
    await employees.sendInvitation();
    await employees.checkVisibility(employees.inviteFieldError, expectedResult);
  }
}
