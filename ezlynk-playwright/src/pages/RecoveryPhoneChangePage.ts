import type { Locator } from '@playwright/test';
import { RECOVERY_PHONE_CHANGE as data } from '../testdata/recoveryPhoneChange.js';
import { buildPhonePattern, RecoveryPhoneConfirmPage } from './RecoveryPhoneConfirmPage.js';

type RecoveryPhoneChangeFixtures = Parameters<
  Parameters<typeof import('../testdata/recoveryPhoneChangeFixtures.js').test>[2]
>[0];

/**
 * Экран "Login Information" техника кейса AA-900077-001: меню 3dot → "Change recovery phone" →
 * "Change Recovery Phone" → "Verify Recovery Phone" с кодом из SMS. Регистрация техника, мастер,
 * чтение SMS и закрытие окна в Cleanup — из RecoveryPhoneConfirmPage (AA-900075-001).
 */
export class RecoveryPhoneChangePage extends RecoveryPhoneConfirmPage {
  /**
   * Построитель адресов техника кейса по номеру попытки.
   * @returns Функция построения адреса.
   */
  override get technicianEmailBuilder(): (attempt: number) => string {
    return data.buildEmail;
  }

  /**
   * Данные страницы "Fill in to complete the registration" кейса.
   * @returns "Name displayed" и "Contact phone".
   */
  override get technicianForm(): { name: string; phone: string } {
    return data.form;
  }

  /**
   * Находит кнопку с иконкой 3dot панели "Login Information" (второе меню на странице — у подписки).
   * @returns Локатор кнопки меню.
   */
  get loginInfoMenuButton(): Locator {
    return this.page.locator(
      'app-user-profile app-panel-action-bar app-context-menu .dropdown-icon',
    );
  }

  /**
   * Находит пункт "Change recovery phone" открытого меню 3dot.
   * @returns Локатор пункта меню.
   */
  get changeRecoveryPhoneMenuItem(): Locator {
    return this.page
      .locator('app-context-menu-item')
      .filter({ hasText: data.texts.changeRecoveryPhone });
  }

  /**
   * Шаг 1: нажимает кнопку с иконкой 3dot и дожидается пункта "Change recovery phone".
   */
  async openLoginInfoMenu(): Promise<void> {
    await this.click(this.loginInfoMenuButton);
    await this.waitFor(this.changeRecoveryPhoneMenuItem);
  }

  /**
   * Шаг 2: выбирает "Change recovery phone" и дожидается поля номера окна "Change Recovery Phone".
   */
  async selectChangeRecoveryPhone(): Promise<void> {
    await this.click(this.changeRecoveryPhoneMenuItem);
    await this.waitFor(this.loginInfo.phoneInput);
  }

  /**
   * Сценарий AA-900077-001: 3dot → "Change recovery phone" → SMS_PHONE_5 → "Next" → код из SMS_INBOX_5 →
   * "Confirm", новый номер отображается в поле "Recovery phone".
   * @param fixtures Подготовленный экран "Login Information" и текст ожидаемого результата 6.1.
   */
  static async checkRecoveryPhoneChange({
    recoveryPhoneChangePage: page,
    expectedResult,
  }: RecoveryPhoneChangeFixtures): Promise<void> {
    const { loginInfo } = page;
    // Шаг 1: кнопка с иконкой 3dot.
    await page.openLoginInfoMenu();
    // Шаг 2: "Change recovery phone".
    await page.selectChangeRecoveryPhone();
    // 2.1: окно "Change Recovery Phone" с полем номера и кнопкой "Next".
    await page.checkText(loginInfo.wizardTitle, data.texts.changeTitle, data.expected.changeModal);
    await page.checkVisibility(
      [loginInfo.phoneInput, loginInfo.nextButton],
      data.expected.changeModal,
    );
    // Шаг 3: номер SMS_PHONE_5.
    await page.fillRecoveryPhone(data.smsPhone);
    // Шаг 4: "Next".
    await page.submitRecoveryPhone();
    // 4.2: шаг "Verify Recovery Phone" с полем "Enter verification code" и кнопкой "Confirm".
    await page.checkText(loginInfo.wizardTitle, data.texts.verifyTitle, data.expected.verifyStep);
    await page.checkAttribute(
      loginInfo.verificationCodeInput,
      'placeholder',
      data.texts.codePlaceholder,
      {},
      data.expected.verifyStep,
    );
    await page.checkVisibility(
      [loginInfo.verificationCodeInput, page.confirmButton],
      data.expected.verifyStep,
    );
    // 4.1: на SMS_PHONE_5 пришло SMS с 4-значным кодом (страница входящих SMS_INBOX_5).
    const sms = await page.readSmsCode(data.smsInbox);
    await page.checkEqual(sms.inboxStatus, 200, data.expected.smsCode);
    await page.checkPattern(
      sms.code,
      new RegExp(`^\\d{${data.codeLength}}$`, 'u'),
      data.expected.smsCode,
    );
    // Шаг 5: код из нового SMS в поле "Enter verification code".
    await page.fillVerificationCode(sms.code);
    // Шаг 6: "Confirm".
    await page.confirmRecoveryPhone();
    // 6.1: окно закрыто, в поле "Recovery phone" отображается новый номер SMS_PHONE_5.
    await page.checkElementCount(loginInfo.activeWizardStep, 0, data.expected.phoneShown);
    await page.checkText(
      loginInfo.recoveryPhoneValue,
      buildPhonePattern(data.smsPhone),
      expectedResult,
    );
  }
}
