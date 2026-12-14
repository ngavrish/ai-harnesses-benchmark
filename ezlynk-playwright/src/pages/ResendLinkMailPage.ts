import { expect, test } from '@playwright/test';
import type { MailMessage } from '../api/ImapInbox.js';
import { REGISTRATION_CONFIRM_MAIL as registration } from '../testdata/registrationConfirmMail.js';
import { RESEND_LINK_MAIL as data } from '../testdata/resendLinkMail.js';
import { RegistrationConfirmMailPage } from './RegistrationConfirmMailPage.js';

type ResendLinkMailFixtures = Parameters<
  Parameters<typeof import('../testdata/resendLinkMailFixtures.js').test>[2]
>[0];

/**
 * Страница "Please check your email" кейса AA-900004-001: регистрация Email кейса в Preconditions,
 * "Resend Link" и проверка повторного письма "Confirm your EZ LYNK login".
 */
export class ResendLinkMailPage extends RegistrationConfirmMailPage {
  private originalMails: MailMessage[] = [];

  /**
   * Метка адреса кейса AA-900004-001.
   * @returns Метка без знака "+".
   */
  protected override get emailTag(): string {
    return data.emailTag;
  }

  /**
   * Preconditions: регистрирует свободный Email кейса на "Create a login", оставляет открытой
   * страницу "Please check your email" и дожидается одного исходного письма в ящике.
   */
  async prepareResendCase(): Promise<void> {
    await this.prepareCase();
    await this.fill(this.getField('email'), this.email);
    await this.fill(this.getField('password'), registration.credentials.password, {
      sensitive: true,
    });
    await this.fill(this.getField('confirmPassword'), registration.credentials.password, {
      sensitive: true,
    });
    await this.click(this.proceedButton);
    await this.waitFor(this.getLegalModal(registration.termsTitle));
    await this.submitLegalDocument();
    await this.waitFor(this.getLegalModal(registration.privacyTitle));
    this.registeredSince = new Date();
    const signUpResponse = this.waitForResponse(this.page, (response) =>
      response.url().includes(registration.api.signUp),
    );
    await this.submitLegalDocument();
    await signUpResponse;
    await this.waitFor(this.pageHeader.filter({ hasText: registration.checkEmailHeader }));
    await this.waitFor(this.resendButton);
    this.originalMails = await this.waitForMailCount(data.originalMails);
  }

  /**
   * Опрашивает ящик, пока писем кейса не станет не меньше заданного числа (ошибки IMAP повторяются).
   * @param count Ожидаемое минимальное число писем.
   * @returns Письма кейса на момент последнего опроса.
   */
  waitForMailCount(count: number): Promise<MailMessage[]> {
    return test.step(`Дождаться писем в ящике [тема=${registration.mailSubject}, число=${count}, ожидание-мс=${registration.mailWaitMs}]`, async () => {
      let mails: MailMessage[] = [];
      let lastError = '';
      try {
        await expect
          .poll(
            async () => {
              try {
                mails = await this.inbox.findMails({
                  recipient: this.caseEmail,
                  subject: registration.mailSubject,
                  since: new Date(this.registeredSince.getTime() - registration.mailLookbackMs),
                });
              } catch (error) {
                lastError = String(error);
              }
              return mails.length;
            },
            {
              timeout: registration.mailWaitMs,
              intervals: [registration.mailPollIntervalMs],
            },
          )
          .toBeGreaterThanOrEqual(count);
      } catch {
        // Недостающее письмо фиксирует проверка количества; здесь сохраняем последнюю ошибку IMAP.
        if (lastError) await test.info().attach('IMAP error', { body: lastError });
      }
      return mails;
    });
  }

  /**
   * Находит письма, которых не было в исходном наборе Preconditions.
   * @param mails Письма кейса после "Resend Link".
   * @returns Новые письма.
   */
  findNewMails(mails: MailMessage[]): MailMessage[] {
    const original = new Set(this.originalMails.map((mail) => `${mail.folder}/${mail.uid}`));
    return mails.filter((mail) => !original.has(`${mail.folder}/${mail.uid}`));
  }

  /**
   * Сценарий AA-900004-001: "Resend Link" отправляет ещё одно письмо "Confirm your EZ LYNK login"
   * с кнопкой "Confirm login", аккаунт остаётся неподтверждённым.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkResendLinkMail({
    resendLinkMailPage: page,
    expectedResult,
  }: ResendLinkMailFixtures): Promise<void> {
    // Шаг 1: Resend Link.
    const resendResponse = page.waitForResponse(page.page, (response) =>
      response.url().includes(data.api.resendLink),
    );
    await page.click(page.resendButton);
    await resendResponse;

    // Шаг 2: письма кейса в ящике.
    const mails = await page.waitForMailCount(page.originalMails.length + data.resentMails);
    await page.checkEqual(
      mails.length,
      page.originalMails.length + data.resentMails,
      `Число писем "${registration.mailSubject}" на Email кейса`,
      data.expected.mailCount,
    );
    const [newMail] = page.findNewMails(mails);
    await page.checkContains(
      page.readMailButtons(newMail),
      registration.confirmButton,
      `Кнопки нового письма "${registration.mailSubject}"`,
      data.expected.confirmButton,
    );
    const loginError =
      await test.step(`Отправить вход неподтверждённым аккаунтом [адрес=${page.loginApi.endpointUrl}]`, () =>
        page.readLoginErrorCode(page.email));
    await page.checkEqual(
      loginError,
      registration.loginErrors.unconfirmed,
      'Код ошибки POST /api/account/login после "Resend Link"',
      expectedResult,
    );
  }
}
