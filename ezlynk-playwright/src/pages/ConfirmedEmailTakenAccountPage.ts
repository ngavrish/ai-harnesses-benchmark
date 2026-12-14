import { test } from '@playwright/test';
import { CONFIRMED_EMAIL_TAKEN as data } from '../testdata/confirmedEmailTaken.js';
import { REGISTRATION_CONFIRM_MAIL as registration } from '../testdata/registrationConfirmMail.js';
import { createRunEmail } from '../testdata/runData.js';
import { ConfirmLoginWelcomePage } from './ConfirmLoginWelcomePage.js';

/**
 * Подготовка кейса AA-900006-001 (выполняется в отдельном браузерном контексте): регистрация
 * Email прогона на "Create a login" и подтверждение кнопкой "Confirm login" из письма
 * "Confirm your EZ LYNK login". Адрес — +aa900006[-N]-<метка прогона> на домене ящика IMAP.
 */
export class ConfirmedEmailTakenAccountPage extends ConfirmLoginWelcomePage {
  /**
   * Метка адреса кейса AA-900006-001.
   * @returns Метка без знака "+".
   */
  protected override get emailTag(): string {
    return data.emailTag;
  }

  /**
   * Строит адрес кейса на домене ящика IMAP с меткой прогона.
   * @param suffix Номер повтора (1 — без номера).
   * @returns Email кейса.
   */
  override buildEmail(suffix: number): string {
    return createRunEmail(suffix > 1 ? `${data.emailTag}-${suffix}` : data.emailTag);
  }

  /**
   * Preconditions: регистрирует свободный Email прогона, открывает ссылку "Confirm login"
   * из письма и дожидается, пока вход с паролем кейса станет успешным.
   * @returns Подтверждённый Email.
   */
  async registerConfirmedAccount(): Promise<string> {
    await this.prepareResendCase();
    const [mail] = await this.waitForMailCount(1);
    const confirmUrl = this.readConfirmUrl(mail);
    await test.step(`Нажать кнопку письма [кнопка=${registration.confirmButton}]`, () =>
      this.page.goto(confirmUrl, { timeout: registration.pageTimeoutMs }));
    const code = await this.waitForConfirmedLogin();
    if (code !== 'ok')
      throw new Error(`Аккаунт кейса не подтверждён: код входа ${code || 'нет ответа'}`);
    return this.email;
  }
}
