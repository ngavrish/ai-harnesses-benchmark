import { EMPLOYEE_DEACTIVATION as data } from '../testdata/employeeDeactivation.js';
import { EmployeeActivationPage } from './EmployeeActivationPage.js';

type EmployeeDeactivationFixtures = Parameters<
  Parameters<typeof import('../testdata/employeeDeactivationFixtures.js').test>[2]
>[0];

/**
 * Страница "Manage Employees" техника A для кейса AA-900800-001.
 * Preconditions приглашают эмплои кейса с меткой прогона, принимают приглашение по письму в отдельном
 * профиле браузера, оставляют статус "Active" и снимают чекбокс "Show not active"; сценарий выбирает
 * статус "Not active" и обновляет страницу; Cleanup устанавливает "Show not active", возвращает статус
 * "Active", снимает чекбокс, затем удаляет своего эмплои и письма ему.
 */
export class EmployeeDeactivationPage extends EmployeeActivationPage {
  /** Вводит "First name", "Last name" и "Email" эмплои кейса в окне "INVITE EMPLOYEE". */
  override async fillInvitee(): Promise<void> {
    await this.fill(this.firstNameInput, data.invitee.firstName);
    await this.fill(this.lastNameInput, data.invitee.lastName);
    await this.fill(this.emailInput, this.employeeEmail, { sensitive: true });
    await this.checkValue(this.emailInput, this.employeeEmail);
  }

  /**
   * Preconditions: техник A авторизован, эмплои кейса приглашён и зарегистрирован по письму, имеет статус
   * "Active"; открыта "Manage Employees" со снятым чекбоксом "Show not active".
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openEmployeeRow();
    await this.setShowNotActive(true);
    if (this.employeeStatus !== undefined) {
      // Строка прошлой попытки того же прогона: приглашение отправляется заново.
      await this.deleteInvite();
      await this.openEmployeeRow();
    }
    await this.registerEmployee();
    await this.openEmployeeRow();
    await this.setShowNotActive(true);
    if (this.employeeStatus === data.statuses.notActive)
      await this.selectStatus(data.statuses.active);
    if (this.employeeStatus !== data.statuses.active)
      throw new Error(
        `Подготовка: эмплои кейса не в статусе "Active": ${this.employeeStatus ?? 'нет строки'}`,
      );
    await this.setShowNotActive(false);
    await this.waitFor(this.employeeRow);
    await this.checkText(this.statusValue, data.texts.activeStatus);
  }

  /**
   * Cleanup: устанавливает "Show not active", в строке эмплои кейса выбирает "Active" и снимает чекбокс,
   * затем удаляет своего эмплои (меню 3dot → "Delete employee").
   */
  override async cleanUpCase(): Promise<void> {
    await this.openEmployeeRow();
    await this.setShowNotActive(true);
    if (this.employeeStatus === data.statuses.notActive)
      await this.selectStatus(data.statuses.active);
    await this.setShowNotActive(false);
    if (this.employeeStatus !== undefined) await this.deleteInvite();
  }

  /**
   * Сценарий AA-900800-001: эмплои со статусом "Active" получает статус "Not active" и после обновления
   * страницы скрывается из списка, так как чекбокс "Show not active" снят.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkActiveEmployeeBecomesNotActive({
    employeeDeactivationPage: employees,
    expectedResult,
  }: EmployeeDeactivationFixtures): Promise<void> {
    // Шаг 1: в списке "Status" выбрать "Not active".
    await employees.selectStatus(data.statuses.notActive);
    await employees.checkText(
      employees.statusValue,
      data.texts.notActiveStatus,
      data.expected.statusNotActive,
    );
    // Шаг 2: обновить страницу.
    await employees.loadEmployeeListAfterReload();
    await employees.checkCheckbox(
      employees.showNotActiveCheckbox,
      { not: true },
      data.expected.rowHidden,
    );
    await employees.checkUndefined(
      employees.employeeStatus,
      'Строка эмплои кейса в ответе списка после обновления',
      data.expected.rowHidden,
    );
    await employees.checkElementCount(employees.employeeRow, 0, expectedResult);
  }
}
