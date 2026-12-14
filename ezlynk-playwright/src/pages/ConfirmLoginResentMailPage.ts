import { expect, test, type Locator } from '@playwright/test';
import type { MailMessage } from '../api/ImapInbox.js';
import { CONFIRM_LOGIN_RESENT_MAIL as data } from '../testdata/confirmLoginResentMail.js';
import { REGISTRATION_CONFIRM_MAIL as registration } from '../testdata/registrationConfirmMail.js';
import { RESEND_LINK_MAIL as resend } from '../testdata/resendLinkMail.js';
import { createRunEmail } from '../testdata/runData.js';
import { ResendLinkMailPage } from './ResendLinkMailPage.js';

type ConfirmLoginResentMailFixtures = Parameters<
  Parameters<typeof import('../testdata/confirmLoginResentMailFixtures.js').test>[2]
>[0];

/**
 * Кейс AA-900008-002: зарегистрированный неподтверждённый Email, "Resend Link" на странице
 * "Please check your email", кнопка "Confirm login" последнего письма и страница "WELCOME TO EZ LYNK!".
 */
export class ConfirmLoginResentMailPage extends ResendLinkMailPage {
  /**
   * Метка адреса кейса AA-900008-002.
   * @returns Метка без знака "+".
   */
  protected override get emailTag(): string {
    return data.emailTag;
  }

  /**
   * Строит адрес кейса с меткой прогона и номером повтора.
   * @param suffix Номер повтора (1 — без номера).
   * @returns Email кейса на домене ящика IMAP.
   */
  override buildEmail(suffix: number): string {
    return createRunEmail(suffix > 1 ? `${this.emailTag}-${suffix}` : this.emailTag);
  }

  /**
   * Находит заголовок страницы "WELCOME TO EZ LYNK!".
   * @returns Локатор заголовка.
   */
  get welcomeHeader(): Locator {
    return this.page.getByText(data.welcomeHeader, { exact: false }).first();
  }

  /**
   * Preconditions: регистрирует Email кейса, нажимает "Resend Link" на странице
   * "Please check your email" и дожидается повторного письма в ящике.
   */
  async prepareResentCase(): Promise<void> {
    await this.prepareResendCase();
    await test.step(`Нажать кнопку повторной отправки [кнопка=${registration.resendButton}]`, async () => {
      const resendResponse = this.waitForResponse(this.page, (response) =>
        response.url().includes(resend.api.resendLink),
      );
      await this.click(this.resendButton);
      await resendResponse;
    });
    const mails = await this.waitForMailCount(data.mailsAfterResend);
    if (mails.length < data.mailsAfterResend)
      throw new Error(
        `Preconditions: после "Resend Link" в ящике ${mails.length} писем "${registration.mailSubject}" вместо ${data.mailsAfterResend}`,
      );
  }

  /**
   * Шаг 1: находит последнее полученное письмо кейса (наибольший UID в папке ящика).
   * @returns Последнее письмо "Confirm your EZ LYNK login".
   */
  readLatestMail(): Promise<MailMessage | undefined> {
    return test.step(`Открыть последнее письмо в ящике [тема=${registration.mailSubject}, адресат=${this.email}]`, async () => {
      const mails = await this.waitForMailCount(data.mailsAfterResend);
      return [...mails].sort((a, b) => b.uid - a.uid)[0];
    });
  }

  /**
   * Достаёт из HTML письма адрес ссылки с текстом кнопки "Confirm login".
   * @param mail Письмо подтверждения.
   * @returns Абсолютный адрес ссылки.
   */
  readConfirmLink(mail: MailMessage | undefined): string {
    for (const match of (mail?.html ?? '').matchAll(
      /<a\b[^>]*href\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi,
    )) {
      const text = (match[3] ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
      if (text.includes(registration.confirmButton))
        return new URL((match[2] ?? '').replace(/&amp;/g, '&'), this.url).href;
    }
    throw new Error(
      `В письме "${registration.mailSubject}" нет ссылки "${registration.confirmButton}"`,
    );
  }

  /**
   * Опрашивает вход Email кейса, пока стенд не применит подтверждение.
   * @returns Последний код входа ("ok" — аккаунт подтверждён).
   */
  pollConfirmedLogin(): Promise<string> {
    return test.step(`Дождаться входа подтверждённым аккаунтом [адрес=${this.loginApi.endpointUrl}, ожидание-мс=${data.confirmWaitMs}]`, async () => {
      let code = '';
      try {
        await expect
          .poll(
            async () => {
              code = await this.readLoginErrorCode(this.email);
              return code;
            },
            { timeout: data.confirmWaitMs, intervals: data.confirmPollIntervalsMs },
          )
          .toBe(data.confirmedLoginCode);
      } catch {
        // Неподтверждённый аккаунт фиксирует проверка 2.1 по последнему коду.
      }
      return code;
    });
  }

  /**
   * Сценарий AA-900008-002: "Confirm login" в повторно отправленном письме подтверждает аккаунт
   * и открывает страницу "WELCOME TO EZ LYNK!".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkConfirmLoginResentMail({
    confirmLoginResentMailPage: page,
    expectedResult,
  }: ConfirmLoginResentMailFixtures): Promise<void> {
    // Шаг 1: последнее письмо "Confirm your EZ LYNK login" на Email кейса.
    const mail = await page.readLatestMail();
    await page.checkContains(
      page.readMailButtons(mail),
      registration.confirmButton,
      `Кнопки последнего письма "${registration.mailSubject}"`,
      data.expected.confirmButton,
    );
    const unconfirmedCode =
      await test.step(`Отправить вход неподтверждённым аккаунтом [адрес=${page.loginApi.endpointUrl}]`, () =>
        page.readLoginErrorCode(page.email));
    await page.checkEqual(
      unconfirmedCode,
      registration.loginErrors.unconfirmed,
      'Код ошибки POST /api/account/login до нажатия "Confirm login"',
      data.expected.unconfirmed,
    );

    // Шаг 2: "Confirm login".
    const confirmLink = page.readConfirmLink(mail);
    await test.step(`Нажать кнопку письма [кнопка=${registration.confirmButton}]`, async () => {
      await page.page.goto(confirmLink, { timeout: data.pageTimeoutMs });
    });
    const confirmedCode = await page.pollConfirmedLogin();
    await page.checkEqual(
      confirmedCode,
      data.confirmedLoginCode,
      'Результат POST /api/account/login после нажатия "Confirm login"',
      data.expected.confirmed,
    );
    await page.checkVisibility(page.welcomeHeader, expectedResult);
  }
}
