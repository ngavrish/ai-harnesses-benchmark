import { expect, test } from '@playwright/test';
import type { MailMessage } from '../api/ImapInbox.js';
import { CONFIRM_LOGIN_SAME_SERVER as data } from '../testdata/confirmLoginSameServer.js';
import { REGISTRATION_CONFIRM_MAIL as registration } from '../testdata/registrationConfirmMail.js';
import { createRunEmail } from '../testdata/runData.js';
import { ResendLinkMailPage } from './ResendLinkMailPage.js';

type ConfirmLoginSameServerFixtures = Parameters<
  Parameters<typeof import('../testdata/confirmLoginSameServerFixtures.js').test>[2]
>[0];

/**
 * Кейс AA-900010-001: сервер страницы "Create a login" записан до регистрации, кнопка
 * "Confirm login" исходного письма открывает "WELCOME TO EZ LYNK!" на том же сервере.
 */
export class ConfirmLoginSameServerPage extends ResendLinkMailPage {
  private registrationHost = '';

  /**
   * Метка адреса кейса AA-900010-001.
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
   * Шаг 1: находит исходное письмо кейса (единственное, наименьший UID в папке ящика).
   * @returns Письмо "Confirm your EZ LYNK login".
   */
  readOriginalMail(): Promise<MailMessage | undefined> {
    return test.step(`Открыть письмо в ящике [тема=${registration.mailSubject}, адресат=${this.email}]`, async () => {
      const mails = await this.waitForMailCount(data.originalMails);
      return [...mails].sort((a, b) => a.uid - b.uid)[0];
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
   * Сценарий AA-900010-001: "Confirm login" в исходном письме открывает
   * "WELCOME TO EZ LYNK!" на сервере, где выполнена регистрация.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkConfirmLoginSameServer({
    confirmLoginSameServerPage: page,
    expectedResult,
  }: ConfirmLoginSameServerFixtures): Promise<void> {
    // Шаг 1: письмо "Confirm your EZ LYNK login" на Email кейса.
    const mail = await page.readOriginalMail();
    await page.checkContains(
      page.readMailButtons(mail),
      registration.confirmButton,
      `Кнопки письма "${registration.mailSubject}"`,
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
