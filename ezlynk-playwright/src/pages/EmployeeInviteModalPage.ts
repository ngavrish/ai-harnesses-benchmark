import type { Locator } from '@playwright/test';
import { EMPLOYEE_INVITE_MODAL as data } from '../testdata/employeeInviteModal.js';
import { EmployeeInvitePage } from './EmployeeInvitePage.js';

type EmployeeInviteModalFixtures = Parameters<
  Parameters<typeof import('../testdata/employeeInviteModalFixtures.js').test>[2]
>[0];

/**
 * Страница "Manage Employees" техника A для кейса AA-900803-001.
 * Preconditions входят техником A и открывают "Manage Employees"; сценарий нажимает "Invite employee"
 * и проверяет окно "INVITE EMPLOYEE"; Cleanup закрывает окно кнопкой "Cancel".
 * Вход, меню и локаторы окна наследуются от проверенной на стенде страницы EmployeeInvitePage.
 */
export class EmployeeInviteModalPage extends EmployeeInvitePage {
  /**
   * Находит подпись поля окна "INVITE EMPLOYEE" по тексту.
   * @param label Текст подписи.
   * @returns Локатор подписи.
   */
  findFieldLabel(label: string): Locator {
    return this.inviteModal.getByText(label, { exact: true }).first();
  }

  /**
   * Находит кнопку "Cancel" окна "INVITE EMPLOYEE".
   * @returns Локатор кнопки.
   */
  get cancelButton(): Locator {
    return this.inviteModal.locator('app-button').filter({ hasText: data.texts.cancel });
  }

  /** Preconditions: техник A авторизован, открыта "Manage Employees" (боковое меню → Settings). */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openManageEmployees();
  }

  /** Cleanup: закрывает окно "INVITE EMPLOYEE" кнопкой "Cancel", если оно открыто. */
  async closeInviteModal(): Promise<void> {
    if (!(await this.inviteModalTitle.isVisible())) return;
    await this.waitForRenderedClickDelay(this.cancelButton);
    await this.click(this.cancelButton);
    await this.waitFor(this.inviteModalTitle, 'hidden');
  }

  /**
   * Сценарий AA-900803-001: "Invite employee" открывает окно "INVITE EMPLOYEE"
   * с полями "First name", "Last name", "Email" и кнопками "Cancel" и "Send invitation".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkInviteModalOpens({
    employeeInviteModalPage: employees,
    expectedResult,
  }: EmployeeInviteModalFixtures): Promise<void> {
    // Шаг 1: "Invite employee".
    await employees.openInviteModal();
    // 1.1: окно, три поля с подписями и две кнопки.
    await employees.checkVisibility(
      [
        employees.inviteModalTitle,
        employees.findFieldLabel(data.texts.firstNameLabel),
        employees.firstNameInput,
        employees.findFieldLabel(data.texts.lastNameLabel),
        employees.lastNameInput,
        employees.findFieldLabel(data.texts.emailLabel),
        employees.emailInput,
        employees.cancelButton,
        employees.sendInvitationButton,
      ],
      expectedResult,
    );
  }
}
