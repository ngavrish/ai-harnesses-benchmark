import { test, type Locator, type Page, type Response } from '@playwright/test';
import type { MailMessage } from '../api/ImapInbox.w2.js';
import { SUPPORT_EMPLOYEE_DELETE as data } from '../testdata/supportEmployeeDelete.js';
import { expect } from '../ui/failureEvidence.js';
import { AdminEmployeeFirmwareStartPage } from './AdminEmployeeFirmwareStartPage.js';
import type { SupportEmployeeGuestTechnician } from './SupportEmployeeGuestTechnician.js';

type SupportEmployeeDeleteFixtures = Parameters<
  Parameters<typeof import('../testdata/supportEmployeeDeleteFixtures.js').test>[2]
>[0];

/**
 * Страница "Manage Support Personnel" администратора кейса AA-901205-001.
 * Preconditions приглашают сотрудника кейса (логин с гостевым аккаунтом техника) с доступом "Full",
 * дожидаются приёма приглашения и статуса "Active"; сценарий удаляет сотрудника через меню 3dot
 * и проверяет, что у логина остались вход и гостевой аккаунт техника.
 */
export class SupportEmployeeDeletePage extends AdminEmployeeFirmwareStartPage {
  /**
   * Связывает страницу администратора с адресом сотрудника этого выполнения теста.
   * @param page Страница теста.
   * @param baseUrl Адрес стенда (WEB_BASE_URL).
   * @param employeeEmail Адрес сотрудника кейса с меткой прогона и номером выполнения.
   */
  constructor(
    page: Page,
    baseUrl: string,
    override readonly employeeEmail: string,
  ) {
    super(page, baseUrl);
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
   * Открывает страницу стенда; страницу входа под нагрузкой стенд иногда отдаёт пустой
   * (пустой body), поэтому она открывается заново, пока не появится поле Email.
   * @param path Путь страницы стенда.
   */
  override async openRoute(path: string): Promise<void> {
    if (path !== data.routes.login) {
      await super.openRoute(path);
      return;
    }
    await test.step(`Дождаться формы входа [ожидание_мс=${data.loginForm.timeoutMs}]`, async () => {
      await expect(async () => {
        await super.openRoute(path);
        await this.emailInput.waitFor({ state: 'visible', timeout: data.loginForm.attemptMs });
      }).toPass({ timeout: data.loginForm.timeoutMs, intervals: data.loginForm.intervalsMs });
    });
  }

  /**
   * Находит статус "Active" в строке сотрудника кейса.
   * @returns Локатор ячейки статуса.
   */
  get employeeActiveStatus(): Locator {
    return this.employeeRow.getByText(data.texts.activeStatus).first();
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
    await this.fillEmployeeSearch();
    await this.waitFor(this.employeeActiveStatus);
  }

  /**
   * Проверяет запросом списка с фильтром по Email, есть ли сотрудник кейса в "Manage Support Personnel".
   * @returns true, если строка сотрудника кейса есть в списке.
   */
  async readEmployeeListed(): Promise<boolean> {
    return test.step(`Прочитать строку сотрудника кейса [запрос=${data.employeeListRequest.path}]`, async () => {
      const url = new URL(data.employeeListRequest.path, this.baseUrl);
      url.searchParams.set('skip', '0');
      url.searchParams.set('take', '15');
      url.searchParams.set('query', this.employeeEmail);
      const response = await this.page.request.get(url.href);
      if (!response.ok())
        throw new Error(`GET ${data.employeeListRequest.path}: HTTP ${response.status()}`);
      return this.collectEmployeeRows(await response.json()).some(
        (row) => row.email?.toLowerCase() === this.employeeEmail.toLowerCase(),
      );
    });
  }

  /**
   * Ищет письма-приглашения сотруднику кейса: письмо подтверждения логина того же адреса
   * ("Confirm your EZ LYNK login") к приглашению не относится и не учитывается.
   * @returns Найденные письма-приглашения.
   */
  override async findInviteMails(): Promise<MailMessage[]> {
    return (await super.findInviteMails()).filter(
      (mail) => !data.confirmMailSubject.test(mail.subject),
    );
  }

  /**
   * Ищет письма сотруднику кейса; сбой подключения IMAP (ETIMEDOUT/ENETUNREACH) повторяется с паузой.
   * @returns Найденные письма.
   */
  override async findInviteMailsWithRetry(): Promise<MailMessage[]> {
    return test.step(`Прочитать письма-приглашения по IMAP [ожидание_мс=${data.imapRetry.timeoutMs}]`, async () => {
      let mails: MailMessage[] = [];
      await expect(async () => {
        mails = await this.findInviteMails();
      }).toPass({ timeout: data.imapRetry.timeoutMs, intervals: data.imapRetry.intervalsMs });
      return mails;
    });
  }

  /**
   * Cleanup: удаляет строку сотрудника кейса, если сценарий не дошёл до удаления, затем выходит
   * из аккаунта администратора и удаляет письма-приглашения. Сбои записываются в аннотации.
   */
  override async cleanUpCase(): Promise<void> {
    try {
      if (await this.readEmployeeListed()) {
        await this.openEmployeeList();
        await this.deleteEmployee();
      }
    } catch (error) {
      test.info().annotations.push({
        type: 'cleanup-warning',
        description: `Строка сотрудника кейса не проверена или не удалена: ${String(error)}`,
      });
    }
    await super.cleanUpCase();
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
    const deleted = admin.waitForResponse(
      admin.page,
      (r: Response) =>
        new URL(r.url()).pathname
          .toLowerCase()
          .startsWith(data.deleteEmployeeRequest.pathPrefix.toLowerCase()) &&
        r.request().method() === data.deleteEmployeeRequest.method,
    );
    await admin.click(admin.deleteModalButton);
    await admin.checkEqual(
      (await deleted).ok(),
      true,
      `Успешность ${data.deleteEmployeeRequest.method} ${data.deleteEmployeeRequest.pathPrefix}{id}`,
      data.expected.employeeAbsent,
    );
    await admin.checkElementCount(admin.employeeRow, 0, data.expected.employeeAbsent);
    await admin.checkEqual(
      await admin.readEmployeeListed(),
      false,
      'Сотрудник кейса в списке "Manage Support Personnel"',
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
