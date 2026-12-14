import { expect, test } from '@playwright/test';
import type { MailMessage } from '../api/ImapInbox.js';
import { CONFIRM_RESENT_SAME_SERVER as data } from '../testdata/confirmResentSameServer.js';
import { REGISTRATION_CONFIRM_MAIL as registration } from '../testdata/registrationConfirmMail.js';
import { RESEND_LINK_MAIL as resend } from '../testdata/resendLinkMail.js';
import { createRunEmail } from '../testdata/runData.js';
import { ResendLinkMailPage } from './ResendLinkMailPage.js';

type ConfirmResentSameServerFixtures = Parameters<
  Parameters<typeof import('../testdata/confirmResentSameServerFixtures.js').test>[2]
>[0];

/**
 * Кейс AA-900010-002: сервер страницы "Create a login" записан до регистрации, "Resend Link",
 * кнопка "Confirm login" последнего письма открывает "WELCOME TO EZ LYNK!" на том же сервере.
 */
export class ConfirmResentSameServerPage extends ResendLinkMailPage {
  private registrationHost = '';

  /**
   * Метка адреса кейса AA-900010-002.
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
   * Сервер (хост) из адресной строки текущей страницы.
   * @returns Хост с портом.
   */
  get currentHost(): string {
    return new URL(this.page.url()).host;
  }

  /**
   * Preconditions: открывает "Create a login" и до регистрации записывает сервер из адресной строки.
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    this.registrationHost =
      await test.step(`Запомнить сервер из адресной строки [страница=${registration.pageHeader}, адрес=${this.url}]`, () =>
        Promise.resolve(this.currentHost));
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
   * Дожидается, пока стенд применит подтверждение (вход Email кейса возвращает "ok").
   * Ошибка ожидания не прерывает сценарий: результат фиксируют проверки 2.1 и 2.2.
   */
  waitForConfirmedLogin(): Promise<void> {
    return test.step(`Дождаться входа подтверждённым аккаунтом [адрес=${this.loginApi.endpointUrl}, ожидание-мс=${data.confirmWaitMs}]`, async () => {
      try {
        await expect
          .poll(() => this.readLoginErrorCode(this.email), {
            timeout: data.confirmWaitMs,
            intervals: data.confirmPollIntervalsMs,
          })
          .toBe(data.confirmedLoginCode);
      } catch {
        // Неподтверждённый аккаунт проявится в проверках страницы WELCOME.
      }
    });
  }

  /**
   * Сценарий AA-900010-002: "Confirm login" в повторно отправленном письме открывает
   * "WELCOME TO EZ LYNK!" на сервере, где выполнена регистрация.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkConfirmResentSameServer({
    confirmResentSameServerPage: page,
    expectedResult,
  }: ConfirmResentSameServerFixtures): Promise<void> {
    // Шаг 1: последнее письмо "Confirm your EZ LYNK login" на Email кейса.
    const mail = await page.readLatestMail();
    await page.checkContains(
      page.readMailButtons(mail),
      registration.confirmButton,
      `Кнопки последнего письма "${registration.mailSubject}"`,
      data.expected.confirmButton,
    );

    // Шаг 2: "Confirm login".
    const confirmLink = page.readConfirmLink(mail);
    await test.step(`Нажать кнопку письма [кнопка=${registration.confirmButton}]`, async () => {
      await page.page.goto(confirmLink, { timeout: data.pageTimeoutMs });
    });
    await page.waitForConfirmedLogin();
    await page.checkVisibility(page.welcomeHeading, data.expected.welcome);
    await page.checkEqual(
      page.currentHost,
      page.registrationHost,
      'Сервер в URL страницы "WELCOME TO EZ LYNK!"',
      expectedResult,
    );
  }
}
