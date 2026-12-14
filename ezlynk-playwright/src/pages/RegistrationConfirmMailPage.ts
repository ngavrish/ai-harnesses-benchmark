import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { ImapInbox, type MailMessage } from '../api/ImapInbox.js';
import { LoginApiClient, LoginApiError } from '../api/LoginApiClient.js';
import { REGISTRATION_CONFIRM_MAIL as data } from '../testdata/registrationConfirmMail.js';
import { createRunEmail } from '../testdata/runData.js';
import { SignUpPage } from './SignUpPage.js';

type RegistrationConfirmMailFixtures = Parameters<
  Parameters<typeof import('../testdata/registrationConfirmMailFixtures.js').test>[2]
>[0];

/**
 * Страница "Create a login" кейса AA-900002-001 и проверка письма "Confirm your EZ LYNK login".
 * Email кейса — первый свободный адрес с меткой +aa900002[-N]-<вариант> на домене ящика IMAP.
 */
export class RegistrationConfirmMailPage extends SignUpPage {
  protected readonly inbox = new ImapInbox(data.mailbox);
  protected readonly loginApi: LoginApiClient;
  protected caseEmail = '';
  protected registeredSince = new Date();

  /**
   * Связывает страницу с браузером, API входа и почтовым ящиком.
   * @param page Браузерная страница теста.
   * @param request HTTP-контекст Playwright для API входа.
   */
  constructor(page: Page, request: APIRequestContext) {
    super(page, data.credentials.baseUrl);
    this.loginApi = new LoginApiClient(request, data.credentials.baseUrl);
  }

  /**
   * Email кейса, выбранный в Preconditions.
   * @returns Адрес регистрации.
   */
  get email(): string {
    return this.caseEmail;
  }

  /**
   * Находит заголовок публичной страницы ("Create a login", "Please check your email").
   * @returns Локатор заголовка.
   */
  get pageHeader(): Locator {
    return this.page.locator('.public-content__header-text');
  }

  /**
   * Находит полноэкранное модальное окно юридического документа с заданным заголовком.
   * @param title Заголовок документа.
   * @returns Локатор окна.
   */
  getLegalModal(title: string): Locator {
    return this.page
      .locator('app-modal-fullscreen .dialog-fullscreen')
      .filter({ has: this.page.locator('app-legal-document-title', { hasText: title }) });
  }

  /**
   * Находит кнопку "Resend Link" на странице "Please check your email".
   * @returns Локатор кнопки.
   */
  get resendButton(): Locator {
    return this.page.locator('app-button').filter({ hasText: data.resendButton });
  }

  /**
   * Метка адреса кейса (+aa900002); наследники других кейсов подставляют свою.
   * @returns Метка без знака "+".
   */
  protected get emailTag(): string {
    return data.emailTag;
  }

  /**
   * Строит адрес кейса с меткой и номером повтора.
   * @param suffix Номер повтора (1 — без номера).
   * @returns Email кейса.
   */
  buildEmail(suffix: number): string {
    return createRunEmail(suffix > 1 ? `${this.emailTag}-${suffix}` : this.emailTag);
  }

  /**
   * Читает код ошибки ответа POST /api/account/login для адреса и пароля кейса.
   * @param email Проверяемый адрес.
   * @returns Код ошибки ("401.0.10" — не зарегистрирован, "401.0.6" — не подтверждён) или "ok".
   */
  async readLoginErrorCode(email: string): Promise<string> {
    const response = await this.loginApi.submit({ email, password: data.credentials.password });
    if (response.ok()) return 'ok';
    return LoginApiError.parse(await response.json()).error;
  }

  /**
   * Preconditions: выбирает первый незарегистрированный Email кейса и открывает
   * страницу "Create a login" без авторизации.
   */
  async prepareCase(): Promise<void> {
    this.caseEmail =
      await test.step(`Выбрать незарегистрированный Email кейса [метка=${this.emailTag}, вариант=${data.variant}]`, async () => {
        for (let suffix = 1; suffix <= data.maxEmailSuffix; suffix++) {
          const email = this.buildEmail(suffix);
          if ((await this.readLoginErrorCode(email)) === data.loginErrors.unknown) return email;
        }
        throw new Error(
          `Нет свободного Email с меткой ${this.emailTag} до -${data.maxEmailSuffix}`,
        );
      });
    await test.step(`Открыть страницу регистрации [адрес=${this.url}]`, async () => {
      await this.page.goto(this.url, { timeout: data.pageTimeoutMs });
      await this.getField('email').waitFor({ timeout: data.pageTimeoutMs });
    });
  }

  /**
   * Шаги 5–6: дожидается отрисовки документа, прокручивает его до конца и нажимает "Accept".
   */
  async submitLegalDocument(): Promise<void> {
    await this.waitFor(this.renderedLegalDocumentFrame);
    await this.scrollToBottom(this.legalDocumentContent);
    await this.click(this.acceptButton);
  }

  /**
   * Шаг 7: ждёт письма с темой кейса, адресованные Email кейса (ошибки IMAP повторяются).
   * @returns Найденные письма (пустой список, если за отведённое время писем нет).
   */
  waitForCaseMails(): Promise<MailMessage[]> {
    return test.step(`Дождаться письма в ящике [тема=${data.mailSubject}, ожидание-мс=${data.mailWaitMs}]`, async () => {
      let mails: MailMessage[] = [];
      let lastError = '';
      const filter = {
        recipient: this.caseEmail,
        subject: data.mailSubject,
        since: new Date(this.registeredSince.getTime() - data.mailLookbackMs),
      };
      try {
        await expect
          .poll(
            async () => {
              try {
                mails = await this.inbox.findMails(filter);
              } catch (error) {
                lastError = String(error);
              }
              return mails.length;
            },
            { timeout: data.mailWaitMs, intervals: [data.mailPollIntervalMs] },
          )
          .toBeGreaterThan(0);
      } catch {
        // Отсутствие письма фиксирует проверка 7.1; здесь сохраняем последнюю ошибку IMAP.
        if (lastError) await test.info().attach('IMAP error', { body: lastError });
      }
      return mails;
    });
  }

  /**
   * Читает тексты ссылок-кнопок из HTML письма.
   * @param mail Письмо.
   * @returns Тексты ссылок без тегов и лишних пробелов.
   */
  readMailButtons(mail: MailMessage | undefined): string[] {
    return [...(mail?.html ?? '').matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)].map((match) =>
      (match[1] ?? '')
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;|&#160;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim(),
    );
  }

  /**
   * Cleanup: удаляет из ящика письма "Confirm your EZ LYNK login", адресованные Email кейса.
   */
  async deleteCaseMails(): Promise<void> {
    if (!this.caseEmail) return;
    await test.step(`Очистить ящик от писем кейса [тема=${data.mailSubject}, адресат=${this.caseEmail}]`, async () => {
      await expect(async () => {
        const mails = await this.inbox.findMails({
          recipient: this.caseEmail,
          subject: data.mailSubject,
          since: new Date(this.registeredSince.getTime() - data.mailLookbackMs),
        });
        await this.inbox.deleteMails(mails);
      }).toPass({ timeout: data.cleanupTimeoutMs });
    });
  }

  /**
   * Сценарий AA-900002-001: регистрация нового Email, неподтверждённый аккаунт и письмо
   * "Confirm your EZ LYNK login" с кнопкой "Confirm login".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkRegistrationConfirmMail({
    registrationConfirmMailPage: signup,
    expectedResult,
  }: RegistrationConfirmMailFixtures): Promise<void> {
    // Шаги 1–3: Email, Password, Confirm password.
    await signup.fill(signup.getField('email'), signup.email);
    await signup.fill(signup.getField('password'), data.credentials.password, { sensitive: true });
    await signup.fill(signup.getField('confirmPassword'), data.credentials.password, {
      sensitive: true,
    });
    await signup.checkText(signup.pageHeader, data.pageHeader, data.expected.form);
    await signup.checkVisibility(
      [...signup.registrationFields, signup.proceedButton],
      data.expected.form,
    );
    await signup.checkValue(signup.getField('email'), signup.email, data.expected.form);

    // Шаг 4: Proceed.
    await signup.click(signup.proceedButton);
    await signup.checkVisibility(signup.getLegalModal(data.termsTitle), data.expected.terms);

    // Шаг 5: Accept в окне Terms of Use.
    await signup.submitLegalDocument();
    await signup.checkVisibility(signup.getLegalModal(data.privacyTitle), data.expected.privacy);

    // Шаг 6: Accept в окне Privacy Policy — отправляется регистрация.
    signup.registeredSince = new Date();
    const signUpResponse = signup.waitForResponse(signup.page, (response) =>
      response.url().includes(data.api.signUp),
    );
    await signup.submitLegalDocument();
    await signUpResponse;
    await signup.checkText(signup.pageHeader, data.checkEmailHeader, data.expected.checkEmail);
    await signup.checkVisibility(signup.resendButton, data.expected.resend);
    const loginError =
      await test.step(`Отправить вход неподтверждённым аккаунтом [адрес=${signup.loginApi.endpointUrl}]`, () =>
        signup.readLoginErrorCode(signup.email));
    await signup.checkEqual(
      loginError,
      data.loginErrors.unconfirmed,
      'Код ошибки POST /api/account/login для нового аккаунта',
      data.expected.unconfirmed,
    );

    // Шаг 7: письмо в ящике, адресованное Email кейса.
    const mails = await signup.waitForCaseMails();
    await signup.checkMinimum(
      mails.length,
      1,
      `Число писем "${data.mailSubject}" на Email кейса`,
      data.expected.mail,
    );
    await signup.checkContains(
      signup.readMailButtons(mails[0]),
      data.confirmButton,
      `Кнопки письма "${data.mailSubject}"`,
      expectedResult,
    );
  }
}
