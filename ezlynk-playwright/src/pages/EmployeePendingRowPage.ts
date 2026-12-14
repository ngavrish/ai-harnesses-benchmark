import { test, type Locator, type Page, type Response } from '@playwright/test';
import { setTimeout as delay } from 'node:timers/promises';
import { ImapInbox, type MailMessage } from '../api/ImapInbox.js';
import { EMPLOYEE_INVITE as inviteData } from '../testdata/employeeInvite.js';
import { EMPLOYEE_PENDING_ROW as data } from '../testdata/employeePendingRow.js';
import { EmployeeInvitePage } from './EmployeeInvitePage.js';

type EmployeePendingRowFixtures = Parameters<
  Parameters<typeof import('../testdata/employeePendingRowFixtures.js').test>[2]
>[0];

/**
 * Страница "Manage Employees" техника A для кейса AA-900795-001.
 * Preconditions приглашают эмплои ("AA-900795"/"pending") на адрес с меткой прогона; сценарий находит строку
 * Pending эмплои поиском по Email и проверяет поля строки; Cleanup удаляет приглашение и письмо-приглашение.
 */
export class EmployeePendingRowPage extends EmployeeInvitePage {
  override readonly employeeEmail: string;

  /** Начало окна поиска писем-приглашений: создание страницы минус сутки. */
  private readonly mailSince = new Date(Date.now() - 24 * 60 * 60 * 1000);
  private readonly inbox = new ImapInbox({
    host: inviteData.readEnv('MAIL_IMAP_HOST'),
    user: inviteData.readEnv('MAIL_IMAP_USER'),
    password: inviteData.readEnv('MAIL_IMAP_PASSWORD'),
  });

  /**
   * Связывает страницу кейса с браузерной страницей техника и строит Email приглашаемого.
   * @param page Браузерная страница теста.
   * @param attempt Номер попытки (repeatEachIndex + retry * 100) для нового адреса в каждом прогоне.
   */
  constructor(page: Page, attempt: number) {
    super(page);
    this.employeeEmail = data.buildEmployeeEmail(attempt);
  }

  /**
   * Находит поле "Search by name, email" списка эмплои.
   * @returns Локатор поля поиска.
   */
  get searchInput(): Locator {
    return this.page.locator('input[formcontrolname="search"]');
  }

  /**
   * Находит заголовки колонок таблицы "Manage Employees".
   * @returns Локатор ячеек заголовка.
   */
  get headerCells(): Locator {
    return this.page.locator('app-table-header-row app-table-header-cell');
  }

  /**
   * Находит ячейки строки Pending эмплои (по индексам совпадают с заголовками колонок).
   * @returns Локатор ячеек строки.
   */
  get employeeRowCells(): Locator {
    return this.employeeRow.locator('app-table-body-cell');
  }

  /**
   * Находит заголовок окна ошибки "REQUEST NOT COMPLETED".
   * @returns Локатор заголовка.
   */
  get requestFailedTitle(): Locator {
    return this.page.getByText(data.texts.requestFailedTitle, { exact: true });
  }

  /**
   * Находит кнопку "OK" окна "REQUEST NOT COMPLETED".
   * @returns Локатор кнопки.
   */
  get requestFailedOkButton(): Locator {
    return this.page
      .locator('app-modal-responsive, app-info-modal')
      .filter({ has: this.requestFailedTitle })
      .locator('app-button')
      .filter({ hasText: data.texts.ok })
      .last();
  }

  /**
   * Находит кнопку "Cancel" окна "INVITE EMPLOYEE".
   * @returns Локатор кнопки.
   */
  get inviteCancelButton(): Locator {
    return this.inviteModal.locator('app-button').filter({ hasText: data.texts.cancel });
  }

  /**
   * Preconditions: вход техником A, "Manage Employees", приглашение эмплои кнопкой "Invite employee".
   * Стартовая страница после подготовки — "Manage Employees".
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openManageEmployees();
    await this.openInviteModal();
    await this.fillInvitee();
    await this.sendInvitation();
  }

  /** Вводит "First name" "AA-900795", "Last name" "pending" и Email приглашаемого. */
  override async fillInvitee(): Promise<void> {
    await this.fill(this.firstNameInput, data.invitee.firstName);
    await this.fill(this.lastNameInput, data.invitee.lastName);
    await this.fill(this.emailInput, this.employeeEmail, { sensitive: true });
    await this.checkValue(this.emailInput, this.employeeEmail);
  }

  /**
   * Нажимает "Send invitation" и дожидается закрытия окна. Стенд иногда отвечает дольше 30 с и показывает
   * "REQUEST NOT COMPLETED", хотя приглашение создано: тогда окна закрываются, а строку найдёт поиск.
   */
  override async sendInvitation(): Promise<void> {
    await this.waitForRenderedClickDelay(this.sendInvitationButton);
    await this.click(this.sendInvitationButton);
    const failed =
      await test.step(`Дождаться результата приглашения [ожидание_мс=${data.inviteResponseTimeoutMs}]`, () =>
        Promise.race([
          this.firstNameInput
            .waitFor({ state: 'hidden', timeout: data.inviteResponseTimeoutMs })
            .then(() => false),
          this.requestFailedTitle
            .waitFor({ state: 'visible', timeout: data.inviteResponseTimeoutMs })
            .then(() => true),
        ]));
    if (!failed) return;
    test.info().annotations.push({
      type: 'prep-note',
      description: `Приглашение: стенд показал "${data.texts.requestFailedTitle}", строка ищется поиском`,
    });
    await this.click(this.requestFailedOkButton);
    await this.waitFor(this.requestFailedTitle, 'hidden');
    if (await this.firstNameInput.isVisible()) {
      await this.waitForRenderedClickDelay(this.inviteCancelButton);
      await this.click(this.inviteCancelButton);
      await this.waitFor(this.firstNameInput, 'hidden');
    }
  }

  /**
   * Вводит Email приглашаемого в "Search by name, email" и дожидается отфильтрованного списка.
   * @returns true, если в ответе списка есть строка приглашаемого.
   */
  async findEmployeeBySearch(): Promise<boolean> {
    await this.waitFor(this.searchInput);
    const list = this.waitForResponse(this.page, (r: Response) => this.isEmployeeSearch(r));
    await this.fill(this.searchInput, this.employeeEmail, { sensitive: true });
    return this.hasEmployee(await list);
  }

  /**
   * Сравнивает ответ с запросом списка эмплои, отфильтрованным по Email приглашаемого
   * ("+" в адресе запроса может прийти как пробел).
   * @param response Ответ стенда.
   * @returns true, если это список с поиском по Email приглашаемого.
   */
  isEmployeeSearch(response: Response): boolean {
    const query = new URL(response.url()).searchParams.get('query') ?? '';
    return (
      this.isRequest(response, inviteData.employeeListRequest) &&
      query.replace(/ /g, '+').toLowerCase() === this.employeeEmail.toLowerCase()
    );
  }

  /**
   * Шаг 1: находит строку Pending эмплои поиском по Email; если стенд дописал приглашение после
   * "REQUEST NOT COMPLETED", поиск повторяется перезагрузкой списка до появления строки.
   */
  async findEmployeeRow(): Promise<void> {
    const deadline = Date.now() + data.rowSearchTimeoutMs;
    let found = await this.findEmployeeBySearch();
    while (!found && Date.now() < deadline) found = await this.loadEmployeeListAfterReload();
    await this.waitFor(this.employeeRow);
  }

  /**
   * Перезагружает страницу: поисковый запрос остаётся в адресе, список запрашивается заново.
   * @returns true, если в ответе списка есть строка приглашаемого.
   */
  async loadEmployeeListAfterReload(): Promise<boolean> {
    const list = this.waitForResponse(this.page, (r: Response) => this.isEmployeeSearch(r));
    await test.step(`Открыть список эмплои заново [путь=${inviteData.routes.manageEmployees}]`, async () => {
      await this.page.reload({ timeout: inviteData.pageLoadTimeoutMs });
    });
    return this.hasEmployee(await list);
  }

  /**
   * Ищет строку приглашаемого в ответе GET /api/companyEmployee/list.
   * @param response Ответ списка.
   * @returns true, если строка приглашаемого есть в ответе.
   */
  async hasEmployee(response: Response): Promise<boolean> {
    const body = (await response.json().catch(() => ({}))) as unknown;
    return this.collectEmployeeRows(body).some(
      (row) => row.email?.toLowerCase() === this.employeeEmail.toLowerCase(),
    );
  }

  /**
   * Читает поля строки эмплои по колонкам таблицы.
   * @returns Текст ячейки строки для каждого непустого заголовка колонки.
   */
  async readRowFields(): Promise<Record<string, string>> {
    return this.performAction(
      `Прочитать поля строки эмплои [колонки=${data.columns.join('|')}]`,
      async () => {
        const headers = await this.headerCells.allInnerTexts();
        const cells = await this.employeeRowCells.allInnerTexts();
        return Object.fromEntries(
          headers
            .map((header, index) => [header.trim(), (cells[index] ?? '').trim()] as const)
            .filter(([header]) => header !== ''),
        );
      },
    );
  }

  /** Cleanup: ищет строку приглашаемого и удаляет приглашение ("Delete invite" → "Delete"), если оно есть. */
  override async deleteInvitation(): Promise<void> {
    await this.openManageEmployees();
    if (await this.findEmployeeBySearch()) await this.deleteInvite();
  }

  /**
   * Ищет письма, адресованные приглашаемому, начиная с суток до создания страницы.
   * @returns Найденные письма.
   */
  override findInviteMails(): Promise<MailMessage[]> {
    return this.inbox.findMails({ recipient: this.employeeEmail, since: this.mailSince });
  }

  /**
   * Cleanup: дожидается письма-приглашения (до 90 с) и удаляет из ящика письма приглашаемому;
   * сбой IMAP или опоздавшее письмо записываются предупреждением.
   */
  override async deleteInviteMails(): Promise<void> {
    await test.step(`Очистить ящик от письма-приглашения [приглашаемый=${data.invitee.firstName}, ожидание_мс=${data.inviteMail.waitMs}]`, async () => {
      const deadline = Date.now() + data.inviteMail.waitMs;
      let lastError: unknown;
      for (;;) {
        try {
          const mails = await this.findInviteMails();
          if (mails.length) {
            await this.inbox.deleteMails(mails);
            return;
          }
          lastError = undefined;
        } catch (error) {
          lastError = error;
        }
        if (Date.now() >= deadline) break;
        await delay(data.inviteMail.pollIntervalMs);
      }
      test.info().annotations.push({
        type: 'cleanup-warning',
        description: lastError
          ? `Письмо-приглашение не удалено: ${lastError instanceof Error ? lastError.message : String(lastError)}`
          : `Письмо-приглашение не пришло за ${data.inviteMail.waitMs} мс`,
      });
    });
  }

  /**
   * Сценарий AA-900795-001: строка Pending эмплои показывает все поля; имя — из приглашения
   * (ответ F.32/F.45), телефон пуст.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkPendingEmployeeRow({
    employeePendingRowPage: employees,
    expectedResult,
  }: EmployeePendingRowFixtures): Promise<void> {
    // Шаг 1: строка Pending эмплои.
    await employees.findEmployeeRow();
    const fields = await employees.readRowFields();
    await employees.checkEqual(fields.Email, employees.employeeEmail, 'Email в строке эмплои');
    await employees.checkEqual(fields.Status, data.pendingStatus, 'Status в строке эмплои');
    await employees.checkDeepEqual(
      data.columns.filter((column) => (fields[column] ?? '') !== ''),
      data.columns,
      'Колонки строки эмплои с отображаемым значением',
      data.expected.allFieldsShown,
    );
    await employees.checkDeepEqual(
      {
        name: fields[data.columnNames.name],
        phone: fields[data.columnNames.phone],
      },
      { name: data.invitee.fullName, phone: data.emptyValue },
      'Имя и телефон Pending эмплои',
      expectedResult,
    );
  }
}
