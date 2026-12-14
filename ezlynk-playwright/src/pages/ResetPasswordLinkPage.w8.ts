import { test, type Locator, type Page, type Response } from '@playwright/test';
import { ImapInbox, type MailMessage } from '../api/ImapInbox.w2.js';
import { RESET_PASSWORD_LINK as data } from '../testdata/resetPasswordLink.w8.js';
import { expect } from '../ui/failureEvidence.js';
import { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.w2.w8-1.js';

type ResetPasswordLinkFixtures = Parameters<
  Parameters<typeof import('../testdata/resetPasswordLinkFixtures.w8.js').test>[2]
>[0];

/**
 * Письмо "Reset Password" и страница "Reset password for <Email>" (AA-900072-001).
 * Preconditions готовят подтверждённый логин кейса (регистрация и письмо "Confirm your EZ LYNK login" по IMAP),
 * отправляют "Send" на странице "Forgot your password?" и дожидаются нового письма "Reset Password".
 * Сценарий отрисовывает письмо во вкладке браузера, проверяет ссылку "here", нажимает её и проверяет заголовок.
 * Cleanup закрывает вкладки письма и формы без нажатия "Reset" и удаляет письма сброса пароля из ящика.
 */
export class ResetPasswordLinkPage extends GuestTechnicianRegistrationPage {
  /** Новое письмо "Reset Password", пришедшее после нажатия "Send". */
  resetMail: MailMessage | undefined;

  /** Вкладка с отрисованным письмом. */
  mailPage: Page | undefined;

  /** Вкладка, открытая ссылкой "here". */
  resetPage: Page | undefined;

  /** Строит адрес кейса по номеру попытки; наследники переопределяют метку адреса. */
  protected readonly buildCaseEmail: (attempt: number) => string = data.buildEmail;

  private readonly preparedAt = new Date();
  private readonly resetInbox = new ImapInbox({
    host: data.readEnv('MAIL_IMAP_HOST'),
    user: data.readEnv('MAIL_IMAP_USER'),
    password: data.readEnv('MAIL_IMAP_PASSWORD'),
  });

  /**
   * Связывает страницу кейса с браузером и адресом стенда.
   * @param page Страница теста.
   * @param siteUrl Адрес стенда (WEB_BASE_URL).
   */
  constructor(page: Page, siteUrl: string) {
    super(page, siteUrl);
  }

  /**
   * Находит поле Email страницы "Forgot your password?".
   * @returns Локатор поля.
   */
  get forgotEmailInput(): Locator {
    return this.page.locator('input[name="emailControl"]');
  }

  /**
   * Находит кнопку "Send" страницы "Forgot your password?".
   * @returns Локатор кнопки.
   */
  get sendButton(): Locator {
    return this.page.locator('app-button').filter({ hasText: data.texts.send });
  }

  /**
   * Находит ссылку "here" в отрисованном письме "Reset Password".
   * @returns Локатор ссылки.
   */
  get hereLink(): Locator {
    return this.readOpenedPage(this.mailPage, 'письмо').getByRole('link', {
      name: data.texts.here,
      exact: true,
    });
  }

  /**
   * Находит заголовок страницы, открытой ссылкой "here".
   * @returns Локатор заголовка.
   */
  get resetHeader(): Locator {
    return this.readOpenedPage(this.resetPage, 'форма нового пароля').locator(
      '.public-content__header-text',
    );
  }

  /**
   * Возвращает открытую вкладку либо сообщает, что она ещё не открыта.
   * @param page Вкладка.
   * @param name Название вкладки для сообщения.
   * @returns Открытая вкладка.
   */
  readOpenedPage(page: Page | undefined, name: string): Page {
    if (!page) throw new Error(`Вкладка "${name}" не открыта`);
    return page;
  }

  /**
   * Preconditions: подтверждённый логин кейса, "Send" на странице "Forgot your password?"
   * и новое, ещё не открытое письмо "Reset Password" в ящике.
   */
  async prepareCase(): Promise<void> {
    this.email = await this.selectResetEmail();
    await this.requestResetMail();
  }

  /**
   * Перебирает адреса кейса и возвращает первый подтверждённый логин с паролем TEST_PASSWORD:
   * свободный регистрирует на "Create a login", неподтверждённый подтверждает по письму "Confirm login".
   * @returns Email кейса.
   */
  async selectResetEmail(): Promise<string> {
    for (let attempt = 1; attempt <= data.maxEmailAttempts; attempt++) {
      const email = this.buildCaseEmail(attempt);
      let code = await this.submitLogin(email);
      if (code === data.loginCodes.unknownEmail) {
        await this.registerEmail(email);
        code = data.loginCodes.unconfirmed;
      }
      if (code === data.loginCodes.unconfirmed) {
        await this.confirmEmail(email);
        code = await this.submitLogin(email);
      }
      if (code === data.loginCodes.ok) return email;
      test.info().annotations.push({
        type: 'prep',
        description: `Адрес кейса №${attempt} пропущен: код входа ${code}`,
      });
    }
    throw new Error(`Нет пригодного адреса кейса среди ${data.maxEmailAttempts} вариантов`);
  }

  /**
   * Отправляет Email кейса на странице "Forgot your password?" и дожидается нового письма "Reset Password".
   */
  async requestResetMail(): Promise<void> {
    await this.page.context().clearCookies();
    await this.openRoute(data.routes.forgotPassword);
    await this.submitForgotEmail();
  }

  /**
   * На открытой странице "Forgot your password?" вводит Email кейса, нажимает "Send"
   * и дожидается нового письма "Reset Password" в ящике.
   */
  async submitForgotEmail(): Promise<void> {
    await this.fill(this.forgotEmailInput, this.email, { sensitive: true });
    await this.checkValue(this.forgotEmailInput, this.email);
    const knownUids = new Set((await this.pollResetMails((found) => found)).map((m) => m.uid));
    await this.waitForClickDelay();
    const sendResponse = this.waitForResponse(this.page, (r: Response) =>
      this.isRequest(r, data.forgotRequest),
    );
    await this.click(this.sendButton);
    const sent = (await (await sendResponse).json().catch(() => ({}))) as { value?: unknown };
    await this.checkEqual(sent.value, true, `Ответ ${data.forgotRequest.path}: письмо отправлено`);
    this.resetMail = await this.pollResetMails(
      (found) => found.filter((m) => !knownUids.has(m.uid)).sort((a, b) => b.uid - a.uid)[0],
    );
  }

  /**
   * Ищет письма "Reset Password", адресованные Email кейса, с запасом в сутки до начала прогона.
   * @returns Найденные письма.
   */
  findResetMails(): Promise<MailMessage[]> {
    return this.resetInbox.findMails({
      recipient: this.email,
      subject: data.resetMail.subject,
      since: new Date(this.preparedAt.getTime() - data.resetMail.lookbackMs),
    });
  }

  /**
   * Опрашивает ящик по IMAP, пока выборка из писем "Reset Password" не даст результат; сбои IMAP повторяются до срока.
   * @param select Выбирает результат из найденных писем либо undefined, чтобы опросить снова.
   * @returns Выбранный результат.
   */
  async pollResetMails<T>(select: (found: MailMessage[]) => T | undefined): Promise<T> {
    return test.step(`Прочитать письма по IMAP [тема=${data.resetMail.subject}, ожидание_мс=${data.resetMail.waitMs}]`, async () => {
      let selected: T | undefined;
      let lastError = '';
      await expect
        .poll(
          async () => {
            try {
              selected = select(await this.findResetMails());
            } catch (error) {
              lastError = String(error);
            }
            return selected !== undefined;
          },
          {
            message: `Письмо "${data.resetMail.subject}" на адрес кейса (последняя ошибка IMAP: ${lastError || 'нет'})`,
            timeout: data.resetMail.waitMs,
            intervals: [data.resetMail.pollIntervalMs],
          },
        )
        .toBe(true);
      return selected as T;
    });
  }

  /** Открывает письмо "Reset Password": отрисовывает его HTML в новой вкладке браузера. */
  async openResetMail(): Promise<void> {
    const html = this.resetMail?.html;
    if (!html) throw new Error(`Письмо "${data.resetMail.subject}" не получено или без HTML`);
    await test.step(`Открыть письмо во вкладке [тема=${data.resetMail.subject}]`, async () => {
      this.mailPage = await this.page.context().newPage();
      await this.mailPage.setContent(html, { waitUntil: 'domcontentloaded' });
    });
  }

  /** Нажимает ссылку "here" письма и запоминает вкладку, в которой открылась страница. */
  async openHereLink(): Promise<void> {
    const mailPage = this.readOpenedPage(this.mailPage, 'письмо');
    const opensNewTab = (await this.hereLink.getAttribute('target')) === '_blank';
    const popup = opensNewTab ? mailPage.context().waitForEvent('page') : undefined;
    await this.click(this.hereLink);
    this.resetPage = popup ? await popup : mailPage;
    // Ссылка может идти через переадресацию службы рассылки: дождаться формы стенда.
    await this.waitFor(this.resetHeader);
  }

  /**
   * Строит регулярное выражение заголовка "Reset password for <Email>" с экранированным Email.
   * @param email Email пользователя.
   * @returns Шаблон всего текста заголовка (toHaveText с RegExp не нормализует пробелы).
   */
  buildHeaderPattern(email: string): RegExp {
    return new RegExp(
      `^\\s*${this.buildLiteralPattern(data.texts.headerPrefix)}\\s+${this.buildLiteralPattern(email)}\\s*$`,
    );
  }

  /**
   * Экранирует служебные символы регулярного выражения в тексте.
   * @param text Исходный текст.
   * @returns Фрагмент шаблона, совпадающий с текстом буквально.
   */
  buildLiteralPattern(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /** Cleanup: закрывает вкладки письма и формы без "Reset", удаляет письма сброса пароля и подтверждения. */
  async cleanCase(): Promise<void> {
    for (const tab of new Set([this.resetPage, this.mailPage]))
      if (tab && !tab.isClosed()) await tab.close();
    if (this.email)
      await test.step(`Очистить ящик от писем сброса пароля [тема=${data.resetMail.subject}]`, async () => {
        // Уборка ящика не должна скрывать ошибку теста.
        try {
          await this.resetInbox.deleteMails(await this.findResetMails());
        } catch (error) {
          test.info().annotations.push({
            type: 'cleanup-warning',
            description: `Письма не удалены: ${String(error)}`,
          });
        }
      });
    await super.cleanCase();
  }

  /**
   * Сценарий AA-900072-001: в письме "Reset Password" есть ссылка "here",
   * она открывает страницу с заголовком "Reset password for <Email>".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkResetPasswordLink({
    resetPasswordLinkPage: reset,
    expectedResult,
  }: ResetPasswordLinkFixtures): Promise<void> {
    // Шаг 1: открыть письмо "Reset Password", адресованное Email кейса.
    await reset.openResetMail();
    await reset.checkVisibility(reset.hereLink, data.expected.hereLink);
    // Шаг 2: нажать ссылку "here".
    await reset.openHereLink();
    await reset.checkText(reset.resetHeader, reset.buildHeaderPattern(reset.email), expectedResult);
  }
}
