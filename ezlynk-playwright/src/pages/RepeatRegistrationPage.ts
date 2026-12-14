import {
  expect,
  test,
  type APIRequestContext,
  type Browser,
  type Locator,
  type Page,
} from '@playwright/test';
import { ImapInbox, type MailMessage } from '../api/ImapInbox.js';
import { LoginApiClient, LoginApiError } from '../api/LoginApiClient.js';
import { REPEAT_REGISTRATION as data } from '../testdata/repeatRegistration.js';
import { createRunEmail } from '../testdata/runData.js';
import { SignUpPage } from './SignUpPage.js';

type RepeatRegistrationFixtures = Parameters<
  Parameters<typeof import('../testdata/repeatRegistrationFixtures.js').test>[2]
>[0];

/**
 * Страница "Create a login" кейса AA-900005-001: повторная регистрация с Email
 * неподтверждённого аккаунта и новое письмо "Confirm your EZ LYNK login".
 * Email кейса — plus-адрес ящика IMAP с меткой кейса и прогона (createRunEmail); если он ещё
 * не зарегистрирован, Preconditions создают неподтверждённый аккаунт.
 */
export class RepeatRegistrationPage extends SignUpPage {
  private readonly inbox = new ImapInbox(data.mailbox);
  private readonly loginApi: LoginApiClient;
  private caseEmail = '';
  private mailsSince = new Date();

  /**
   * Связывает страницу с браузером, API входа и почтовым ящиком.
   * @param page Браузерная страница теста.
   * @param request HTTP-контекст Playwright для API входа.
   */
  constructor(
    page: Page,
    private readonly request: APIRequestContext,
  ) {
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
   * Читает код ошибки ответа POST /api/account/login для адреса и пароля кейса.
   * @param email Проверяемый адрес.
   * @returns Код ошибки ("401.0.10" — не зарегистрирован, "401.0.6" — не подтверждён) или "ok".
   */
  async readLoginErrorCode(email: string): Promise<string> {
    const response = await this.loginApi.submit({ email, password: data.credentials.password });
    if (response.ok()) return data.loginOk;
    return LoginApiError.parse(await response.json()).error;
  }

  /**
   * Открывает страницу "Create a login" и дожидается поля "Email".
   */
  async openSignUp(): Promise<void> {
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
   * Заполняет форму "Create a login" Email и паролем кейса.
   */
  async fillRegistrationForm(): Promise<void> {
    await this.fill(this.getField('email'), this.caseEmail);
    await this.fill(this.getField('password'), data.credentials.password, { sensitive: true });
    await this.fill(this.getField('confirmPassword'), data.credentials.password, {
      sensitive: true,
    });
  }

  /**
   * Нажимает "Accept" в окне Privacy Policy и дожидается ответа POST /api/account/signUp.
   */
  async submitPrivacyPolicy(): Promise<void> {
    const signUpResponse = this.waitForResponse(this.page, (response) =>
      response.url().includes(data.api.signUp),
    );
    await this.submitLegalDocument();
    await signUpResponse;
  }

  /**
   * Preconditions: регистрирует свободный Email кейса через "Create a login" (Proceed, Accept, Accept)
   * в отдельном браузерном контексте: после регистрации приложение запоминает экран
   * "Please check your email" и не показывает форму на странице теста.
   * @param browser Браузер теста для отдельного контекста.
   */
  async registerCaseEmail(browser: Browser): Promise<void> {
    await test.step(`Выполнить регистрацию неподтверждённого аккаунта [адрес=${this.caseEmail}]`, async () => {
      const context = await browser.newContext();
      try {
        const prep = new RepeatRegistrationPage(await context.newPage(), this.request);
        prep.caseEmail = this.caseEmail;
        await prep.openSignUp();
        await prep.fillRegistrationForm();
        await prep.click(prep.proceedButton);
        await prep.waitFor(prep.getLegalModal(data.termsTitle));
        await prep.submitLegalDocument();
        await prep.waitFor(prep.getLegalModal(data.privacyTitle));
        await prep.submitPrivacyPolicy();
        await prep.waitFor(prep.resendButton);
      } finally {
        await context.close();
      }
    });
  }

  /**
   * Preconditions: неподтверждённый аккаунт для Email кейса (существующий или созданный),
   * ящик без писем кейса и открытая страница "Create a login" без авторизации.
   * @param browser Браузер теста (регистрация свободного Email идёт в отдельном контексте).
   */
  async prepareCase(browser: Browser): Promise<void> {
    this.caseEmail = createRunEmail(data.emailTag);
    const loginCode =
      await test.step(`Отправить вход для проверки Email кейса [адрес=${this.caseEmail}]`, () =>
        this.readLoginErrorCode(this.caseEmail));
    if (loginCode !== data.loginErrors.unconfirmed && loginCode !== data.loginErrors.unknown) {
      throw new Error(`Email ${this.caseEmail} нельзя использовать: код входа ${loginCode}`);
    }
    this.mailsSince = new Date(Date.now() - data.mailLookbackMs);
    if (loginCode === data.loginErrors.unknown) {
      await this.registerCaseEmail(browser);
      // Письмо подготовительной регистрации должно прийти до очистки ящика, иначе его примут за новое.
      const prepMails = await this.waitForCaseMails();
      if (prepMails.length === 0) {
        throw new Error(
          `Письмо "${data.mailSubject}" подготовительной регистрации ${this.caseEmail} не пришло за ${data.mailWaitMs} мс`,
        );
      }
    }
    const unconfirmedCode =
      await test.step(`Отправить вход для проверки неподтверждённого аккаунта [адрес=${this.caseEmail}]`, () =>
        this.readLoginErrorCode(this.caseEmail));
    if (unconfirmedCode !== data.loginErrors.unconfirmed) {
      throw new Error(
        `Аккаунт ${this.caseEmail} не в состоянии "не подтверждён": код входа ${unconfirmedCode}`,
      );
    }
    await this.deleteCaseMails();
    await this.openSignUp();
  }

  /**
   * Ждёт письма с темой кейса, адресованные Email кейса (ошибки IMAP повторяются).
   * @returns Найденные письма (пустой список, если за отведённое время писем нет).
   */
  waitForCaseMails(): Promise<MailMessage[]> {
    return test.step(`Дождаться письма в ящике [тема=${data.mailSubject}, ожидание-мс=${data.mailWaitMs}]`, async () => {
      let mails: MailMessage[] = [];
      let lastError = '';
      const filter = {
        recipient: this.caseEmail,
        subject: data.mailSubject,
        since: this.mailsSince,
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
   * Preconditions и Cleanup: удаляет из ящика письма "Confirm your EZ LYNK login",
   * адресованные Email кейса.
   */
  async deleteCaseMails(): Promise<void> {
    if (!this.caseEmail) return;
    await test.step(`Очистить ящик от писем кейса [тема=${data.mailSubject}, адресат=${this.caseEmail}]`, async () => {
      await expect(async () => {
        const mails = await this.inbox.findMails({
          recipient: this.caseEmail,
          subject: data.mailSubject,
          since: this.mailsSince,
        });
        await this.inbox.deleteMails(mails);
      }).toPass({ timeout: data.cleanupTimeoutMs });
    });
  }

  /**
   * Сценарий AA-900005-001: повторная регистрация с Email неподтверждённого аккаунта проходит
   * обычный флоу и отправляет новое письмо "Confirm your EZ LYNK login".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkRepeatRegistration({
    repeatRegistrationPage: signup,
    expectedResult,
  }: RepeatRegistrationFixtures): Promise<void> {
    // Шаги 1–3: Email, Password, Confirm password.
    await signup.fillRegistrationForm();
    await signup.checkText(signup.pageHeader, data.pageHeader, data.expected.form);
    await signup.checkVisibility(signup.registrationFields, data.expected.form);
    await signup.checkValue(signup.getField('email'), signup.email, data.expected.form);

    // Шаг 4: Proceed.
    await signup.click(signup.proceedButton);
    await signup.checkVisibility(signup.getLegalModal(data.termsTitle), data.expected.terms);

    // Шаг 5: Accept в окне Terms of Use.
    await signup.submitLegalDocument();
    await signup.checkVisibility(signup.getLegalModal(data.privacyTitle), data.expected.privacy);

    // Шаг 6: Accept в окне Privacy Policy — повторно отправляется регистрация.
    await signup.submitPrivacyPolicy();
    await signup.checkText(signup.pageHeader, data.checkEmailHeader, data.expected.checkEmail);
    await signup.checkVisibility(signup.resendButton, data.expected.resend);
    const loginError =
      await test.step(`Отправить вход неподтверждённым аккаунтом [адрес=${signup.loginApi.endpointUrl}]`, () =>
        signup.readLoginErrorCode(signup.email));
    await signup.checkEqual(
      loginError,
      data.loginErrors.unconfirmed,
      'Код ошибки POST /api/account/login для аккаунта кейса',
      data.expected.unconfirmed,
    );

    // Шаг 7: новое письмо в ящике (письма кейса удалены перед шагом 1).
    const mails = await signup.waitForCaseMails();
    await signup.checkMinimum(
      mails.length,
      1,
      `Число новых писем "${data.mailSubject}" на Email кейса`,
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
