import { expect, test } from '@playwright/test';
import type { MailMessage } from '../api/ImapInbox.js';
import { CONFIRM_LOGIN_WELCOME as data } from '../testdata/confirmLoginWelcome.js';
import { REGISTRATION_CONFIRM_MAIL as registration } from '../testdata/registrationConfirmMail.js';
import { createRunEmail } from '../testdata/runData.js';
import { ResendLinkMailPage } from './ResendLinkMailPage.js';

type ConfirmLoginWelcomeFixtures = Parameters<
  Parameters<typeof import('../testdata/confirmLoginWelcomeFixtures.js').test>[2]
>[0];

/**
 * Кейс AA-900008-001: зарегистрированный неподтверждённый Email прогона, письмо
 * "Confirm your EZ LYNK login" и переход по кнопке "Confirm login" на "WELCOME TO EZ LYNK!".
 */
export class ConfirmLoginWelcomePage extends ResendLinkMailPage {
  /**
   * Метка адреса кейса AA-900008-001.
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
   * Достаёт из HTML письма адрес ссылки-кнопки "Confirm login".
   * @param mail Письмо подтверждения.
   * @returns Абсолютный адрес ссылки.
   */
  readConfirmUrl(mail: MailMessage | undefined): string {
    for (const match of (mail?.html ?? '').matchAll(
      /<a\b[^>]*href\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi,
    )) {
      const text = (match[3] ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
      if (text.includes(registration.confirmButton))
        return new URL((match[2] ?? '').replace(/&amp;/g, '&'), this.url).href;
    }
    throw new Error(`В письме "${registration.mailSubject}" нет ссылки "Confirm login"`);
  }

  /**
   * Опрашивает вход Email кейса, пока стенд не применит подтверждение.
   * @returns Последний код ответа входа ("ok" — аккаунт подтверждён).
   */
  waitForConfirmedLogin(): Promise<string> {
    return test.step(`Дождаться подтверждения аккаунта [адрес=${this.loginApi.endpointUrl}, ожидание-мс=${data.confirmWaitMs}]`, async () => {
      let code = '';
      try {
        await expect
          .poll(
            async () => {
              code = await this.readLoginErrorCode(this.email);
              return code;
            },
            { timeout: data.confirmWaitMs, intervals: [data.confirmPollIntervalMs] },
          )
          .toBe('ok');
      } catch {
        // Неподтверждённый аккаунт фиксирует проверка 2.1 по последнему коду.
      }
      return code;
    });
  }

  /**
   * Сценарий AA-900008-001: письмо содержит "Confirm login", до нажатия аккаунт не подтверждён,
   * после нажатия подтверждён и открыта страница "WELCOME TO EZ LYNK!".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkConfirmLoginWelcome({
    confirmLoginWelcomePage: page,
    expectedResult,
  }: ConfirmLoginWelcomeFixtures): Promise<void> {
    // Шаг 1: открыть письмо "Confirm your EZ LYNK login", адресованное Email кейса.
    const [mail] = await page.waitForMailCount(data.originalMails);
    await page.checkContains(
      page.readMailButtons(mail),
      registration.confirmButton,
      `Кнопки письма "${registration.mailSubject}"`,
      data.expected.confirmButton,
    );
    const codeBefore =
      await test.step(`Отправить вход неподтверждённым аккаунтом [адрес=${page.loginApi.endpointUrl}]`, () =>
        page.readLoginErrorCode(page.email));
    await page.checkEqual(
      codeBefore,
      registration.loginErrors.unconfirmed,
      'Код ответа POST /api/account/login до нажатия "Confirm login"',
      data.expected.unconfirmed,
    );

    // Шаг 2: нажать "Confirm login" — открыть ссылку кнопки в браузере.
    const confirmUrl = page.readConfirmUrl(mail);
    await test.step(`Нажать кнопку письма [кнопка=${registration.confirmButton}]`, () =>
      page.page.goto(confirmUrl, { timeout: registration.pageTimeoutMs }));
    await page.checkEqual(
      await page.waitForConfirmedLogin(),
      'ok',
      'Результат POST /api/account/login после нажатия "Confirm login"',
      data.expected.confirmed,
    );
    await page.checkVisibility(page.welcomeHeading, expectedResult);
  }
}
