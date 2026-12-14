import { test, type Locator, type Page, type Response } from '@playwright/test';
import { ADMIN_SUPPORT_INVITE as data } from '../testdata/adminSupportInvite.js';
import { expect } from '../ui/failureEvidence.js';
import { AdminEmployeeFirmwareStartPage } from './AdminEmployeeFirmwareStartPage.w5.js';

type AdminSupportInviteFixtures = Parameters<
  Parameters<typeof import('../testdata/adminSupportInviteFixtures.w5.js').test>[2]
>[0];

/**
 * Страница "Manage Support Personnel" администратора AA для кейса AA-901204-001.
 * Preconditions: вход администратора и открытый список; сценарий приглашает сотрудника поддержки
 * на Email без аккаунтов; Cleanup удаляет строку сотрудника и письмо-приглашение.
 */
export class AdminSupportInvitePage extends AdminEmployeeFirmwareStartPage {
  /** Email приглашаемого пользователя с меткой прогона. */
  override readonly employeeEmail: string;

  /** Нажата ли "Send invitation" (Cleanup удаляет строку только после этого). */
  private invitationRequested = false;

  /**
   * Связывает страницу кейса с браузерной страницей и адресом стенда.
   * @param page Браузерная страница теста.
   * @param baseUrl Адрес AA web стенда.
   * @param attempt Номер повтора теста в воркере.
   */
  constructor(page: Page, baseUrl: string, attempt: number) {
    super(page, baseUrl);
    this.employeeEmail = data.buildInviteeEmail(attempt);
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
   * Находит статус в строке сотрудника кейса (первый список строки; "Type" — с классом app-dropdown).
   * @returns Локатор текста статуса.
   */
  get employeeStatus(): Locator {
    return this.employeeRow.locator('app-dropdown:not(.app-dropdown) app-dropdown-match .content');
  }

  /**
   * Находит кнопку "Delete" окна "Delete this employee?" (окно — не app-modal).
   * @returns Локатор кнопки.
   */
  override get deleteConfirmButton(): Locator {
    return this.page.locator('app-button:visible').filter({ hasText: data.texts.deleteConfirm });
  }

  /**
   * Preconditions: администратор вошёл в AA web, открыт "Manage Support Personnel";
   * строки с Email кейса в списке нет.
   */
  override async prepareCase(): Promise<void> {
    const code = await this.submitLogin(
      data.readEnv('ADMIN_EMAIL'),
      data.readEnv('ADMIN_PASSWORD'),
    );
    if (code !== 'OK') throw new Error(`Вход администратора: код ${code}`);
    if (await this.openEmployeeList()) {
      test.info().annotations.push({
        type: 'prep',
        description: 'Строка с Email кейса осталась в списке: удаляется перед кейсом',
      });
      await this.deleteEmployee();
      await this.openEmployeeList();
    }
  }

  /**
   * Опрашивает ящик IMAP, пока не придёт письмо-приглашение на Email кейса.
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

  /**
   * Cleanup: удаляет сотрудника кейса (3dot → "Delete employee" → "Delete") и письмо-приглашение.
   */
  override async cleanUpCase(): Promise<void> {
    if (!this.invitationRequested) return;
    if (await this.openEmployeeList()) await this.deleteEmployee();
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
    const response = admin.waitForResponse(admin.page, (r: Response) =>
      admin.isRequest(r, data.inviteRequest),
    );
    admin.invitationRequested = true;
    await admin.click(admin.sendInvitationButton);
    await admin.checkEqual(
      (await response).ok(),
      true,
      `Успешность ${data.inviteRequest.method} ${data.inviteRequest.path}`,
      data.expected.pending,
    );
    await admin.waitFor(admin.inviteEmailInput, 'hidden');
    await admin.fillEmployeeSearch();
    await admin.checkElementCount(admin.employeeRow, 1, data.expected.pending);
    await admin.checkText(admin.employeeStatus, data.texts.pending, expectedResult);
  }
}
