import { test, type Locator, type Page } from '@playwright/test';
import { SUPPORT_PENDING_EMPLOYEE_COLUMNS as data } from '../testdata/supportPendingEmployeeColumns.js';
import { AdminSupportInvitePage } from './AdminSupportInvitePage.w5.js';

type SupportPendingEmployeeColumnsFixtures = Parameters<
  Parameters<typeof import('../testdata/supportPendingEmployeeColumnsFixtures.js').test>[2]
>[0];

/**
 * Страница "Manage Support Personnel" администратора AA для кейса AA-901200-001.
 * Preconditions: вход администратора, приглашение сотрудника поддержки с Access "Full" на Email
 * с меткой прогона (регистрация не завершается) и открытый список; сценарий читает столбцы
 * строки "Pending"; Cleanup удаляет строку сотрудника и письмо-приглашение.
 */
export class SupportPendingEmployeeColumnsPage extends AdminSupportInvitePage {
  /** Email приглашённого сотрудника кейса с меткой прогона. */
  override readonly employeeEmail: string;

  /** Начата ли отправка приглашения (Cleanup удаляет строку и письмо только после этого). */
  private inviteStarted = false;

  /**
   * Связывает страницу кейса с браузерной страницей и адресом стенда.
   * @param page Браузерная страница теста.
   * @param baseUrl Адрес AA web стенда.
   * @param attempt Номер повтора теста в воркере.
   */
  constructor(page: Page, baseUrl: string, attempt: number) {
    super(page, baseUrl, attempt);
    this.employeeEmail = data.buildInviteeEmail(attempt);
  }

  /**
   * Находит строки списка сотрудников поддержки.
   * @returns Локатор строк таблицы.
   */
  get employeeRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
  }

  /**
   * Находит заголовки столбцов списка сотрудников поддержки.
   * @returns Локатор ячеек заголовка.
   */
  get headerCells(): Locator {
    return this.page.locator('app-table-header-cell');
  }

  /**
   * Находит ячейку единственной строки отфильтрованного списка по индексу столбца.
   * @param index Индекс столбца.
   * @returns Локатор ячейки.
   */
  getRowCell(index: number): Locator {
    return this.employeeRows.first().locator('app-table-body-cell').nth(index);
  }

  /**
   * Находит индексы столбцов по заголовкам списка.
   * @returns Индекс столбца для каждого ключа data.columns.
   */
  async findColumnIndexes(): Promise<Record<keyof typeof data.columns, number>> {
    return test.step(`Прочитать заголовки столбцов [локатор=${this.headerCells}]`, async () => {
      const headers = (await this.headerCells.allInnerTexts()).map((text) => text.trim());
      const indexes = {} as Record<keyof typeof data.columns, number>;
      for (const [key, title] of Object.entries(data.columns) as [
        keyof typeof data.columns,
        string,
      ][]) {
        const index = headers.findIndex((header) => header.toLowerCase() === title.toLowerCase());
        if (index < 0) throw new Error(`Нет столбца "${title}" в списке: ${headers.join(', ')}`);
        indexes[key] = index;
      }
      return indexes;
    });
  }

  /**
   * Preconditions: администратор вошёл, пригласил сотрудника поддержки кейса с Access "Full"
   * (оставшаяся строка с тем же Email удаляется) и открыл "Manage Support Personnel".
   */
  override async prepareCase(): Promise<void> {
    this.inviteStarted = true;
    await this.sendEmployeeInvite();
    if (!(await this.openEmployeeList()))
      throw new Error('Приглашённый сотрудник кейса не найден в списке после приглашения');
  }

  /**
   * Cleanup: удаляет сотрудника кейса (3dot → "Delete employee" → "Delete") и письмо-приглашение.
   */
  override async cleanUpCase(): Promise<void> {
    if (!this.inviteStarted) return;
    if (await this.openEmployeeList()) await this.deleteEmployee();
    if (!(await this.pollInviteMail()))
      test.info().annotations.push({
        type: 'cleanup-warning',
        description: 'Письмо-приглашение не пришло за время ожидания Cleanup',
      });
    await this.deleteInviteMails();
  }

  /**
   * Сценарий AA-901200-001: столбцы строки сотрудника поддержки со статусом "Pending".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkSupportPendingEmployeeColumns({
    supportPendingEmployeeColumnsPage: admin,
    expectedResult,
  }: SupportPendingEmployeeColumnsFixtures): Promise<void> {
    // Шаг 1: найти строку сотрудника кейса со статусом "Pending" и просмотреть её столбцы.
    await admin.fillEmployeeSearch();
    await admin.checkElementCount(admin.employeeRows, 1, data.expected.columns);
    const column = await admin.findColumnIndexes();

    await admin.checkText(admin.getRowCell(column.name), data.texts.empty, data.expected.columns);
    await admin.checkText(admin.getRowCell(column.phone), data.texts.empty, data.expected.columns);
    await admin.checkText(
      admin.getRowCell(column.registered),
      data.texts.empty,
      data.expected.columns,
    );
    // Email из .env не выводится в отчёт: сравнивается флаг совпадения.
    const shownEmail = (await admin.getRowCell(column.email).innerText()).trim();
    await admin.checkEqual(
      shownEmail.toLowerCase() === admin.employeeEmail.toLowerCase(),
      true,
      'Столбец "Email" содержит Email приглашения',
      data.expected.columns,
    );
    await admin.checkText(
      admin.getRowCell(column.status).locator('app-dropdown-match .content'),
      data.texts.pending,
      expectedResult,
    );
  }
}
