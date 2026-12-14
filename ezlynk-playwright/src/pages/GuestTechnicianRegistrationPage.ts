import { test, type Locator, type Page, type Response } from '@playwright/test';
import { ImapInbox, type MailMessage } from '../api/ImapInbox.js';
import { GUEST_TECHNICIAN_REGISTRATION as data } from '../testdata/guestTechnicianRegistration.js';
import { expect } from '../ui/failureEvidence.js';
import { MethodTimeoutError } from '../ui/WebSynchronization.js';
import { SignUpPage } from './SignUpPage.js';

/** Сколько ждать, пока стенд применит подтверждение логина и вход вернёт OK. */
const CONFIRMED_LOGIN_TIMEOUT_MS = 120_000;
/** Паузы между повторными входами подтверждённым логином. */
const CONFIRMED_LOGIN_INTERVALS_MS = [5_000, 10_000];

/** Ожидание отрисовки юридического документа (iframe с назначенной высотой). */
const LEGAL_DOCUMENT_TIMEOUT_MS = 60000;

type GuestTechnicianRegistrationFixtures = Parameters<
  Parameters<typeof import('../testdata/guestTechnicianRegistrationFixtures.js').test>[2]
>[0];

/** Путь и метод запроса стенда. */
type RequestFilter = { path: string; method: string };

/** Ответ GET /api/web-application/operation/info: аккаунты пользователя по реалмам. */
/** Аккаунт пользователя из GET /api/web-application/operation/info. */
export type UserAccount = {
  id?: number;
  masterSignature?: string;
  isConfirmed?: boolean;
  roleRealm?: { alias?: string };
};

type OperationInfo = {
  realms?: { userAccounts?: UserAccount[] }[];
};

/**
 * Страница "Fill in to complete the registration" гостевого техника (AA-900062-001).
 * Preconditions готовят подтверждённый логин кейса (регистрация и письмо "Confirm your EZ LYNK login"
 * по IMAP), вход и "Access now" в блоке TECHNICIAN; сценарий заполняет и отправляет форму
 * и проверяет аккаунты пользователя через GET /api/web-application/operation/info.
 */
export class GuestTechnicianRegistrationPage extends SignUpPage {
  email = '';

  private readonly mailRecipients = new Set<string>();
  private startedAt = new Date();
  private readonly inbox = new ImapInbox({
    host: data.readEnv('MAIL_IMAP_HOST'),
    user: data.readEnv('MAIL_IMAP_USER'),
    password: data.readEnv('MAIL_IMAP_PASSWORD'),
  });

  /**
   * Связывает страницу кейса с браузером и адресом стенда.
   * @param page Страница теста.
   * @param baseUrl Адрес стенда (WEB_BASE_URL).
   */
  constructor(
    page: Page,
    protected readonly baseUrl: string,
  ) {
    super(page, baseUrl);
  }

  /**
   * Находит поле Email формы входа.
   * @returns Локатор поля.
   */
  get loginEmailInput(): Locator {
    return this.page.locator('input[name="email"]');
  }

  /**
   * Находит поле Password формы входа.
   * @returns Локатор поля.
   */
  get loginPasswordInput(): Locator {
    return this.page.locator('input[name="password"]');
  }

  /**
   * Находит кнопку "Log in" формы входа.
   * @returns Локатор кнопки.
   */
  get logInSubmitButton(): Locator {
    return this.page.locator('form app-button').filter({ hasText: 'Log in' });
  }

  /**
   * Находит заголовок страницы "Please check your email" после регистрации.
   * @returns Локатор заголовка.
   */
  get checkEmailTitle(): Locator {
    return this.page.getByText(data.texts.checkEmail, { exact: false }).first();
  }

  /**
   * Находит заголовок окна Privacy Policy.
   * @returns Локатор заголовка.
   */
  get privacyTitle(): Locator {
    return this.page.getByText(data.texts.privacy, { exact: false }).first();
  }

  /**
   * Находит ссылки магазинов приложений онбординг-страницы: они появляются после загрузки пользователя.
   * @returns Локатор ссылок.
   */
  get storeLinks(): Locator {
    return this.page.locator('app-mode-selector .mode-info a[href]');
  }

  /**
   * Находит видимую кнопку "Access now" в блоке TECHNICIAN (вторая копия скрыта на широком экране).
   * @returns Локатор кнопки.
   */
  get technicianAccessNowButton(): Locator {
    return this.page
      .locator('.mode-technician app-button-icon:visible')
      .filter({ hasText: data.texts.accessNow });
  }

  /**
   * Находит ссылку Customers боковой панели портала техника: она появляется после входа в портал.
   * @returns Локатор ссылки.
   */
  get customersLink(): Locator {
    // У нового техника в DOM есть скрытая копия ссылки из AngularJS-панели: берётся видимая.
    return this.page.locator('a[href="/wp/customers"]:visible').first();
  }

  /**
   * Находит регистрационную форму техника.
   * @returns Локатор формы.
   */
  get registrationForm(): Locator {
    return this.page.locator('app-create-company-account');
  }

  /**
   * Находит поле "Email" регистрационной формы.
   * @returns Локатор поля.
   */
  get emailInput(): Locator {
    return this.registrationForm.locator('input[formcontrolname="email"]');
  }

  /**
   * Находит поле "Name displayed".
   * @returns Локатор поля.
   */
  get nameInput(): Locator {
    return this.registrationForm.locator('input[formcontrolname="name"]');
  }

  /**
   * Находит поле "Send replies to".
   * @returns Локатор поля.
   */
  get supportEmailInput(): Locator {
    return this.registrationForm.locator('input[formcontrolname="supportEmail"]');
  }

  /**
   * Находит поле "Contact phone".
   * @returns Локатор поля.
   */
  get phoneInput(): Locator {
    return this.registrationForm.locator(
      'app-phone-formats[formcontrolname="phone"] input[type="tel"]',
    );
  }

  /**
   * Находит поле "Recovery phone".
   * @returns Локатор поля.
   */
  get recoveryPhoneInput(): Locator {
    return this.registrationForm.locator(
      'app-phone-formats[formcontrolname="recoveryPhone"] input[type="tel"]',
    );
  }

  /**
   * Находит кнопку "Submit" регистрационной формы.
   * @returns Локатор кнопки.
   */
  get submitButton(): Locator {
    return this.registrationForm.locator('app-button').filter({ hasText: data.texts.submit });
  }

  /**
   * Preconditions: подтверждённый логин кейса без аккаунта техника, гостевой техник ("Access now")
   * и открытая страница "Fill in to complete the registration" с Email кейса.
   */
  async prepareCase(): Promise<void> {
    this.startedAt = new Date();
    this.email = await this.selectCaseEmail();
    // Вход ведёт на выбор портала; "Access now" в TECHNICIAN создаёт гостевого техника
    // (или входит в уже созданного) и открывает портал техника — на стенде это список Customers.
    await this.waitForRoute(data.routes.onboarding);
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitFor(this.storeLinks.first());
    await this.click(this.technicianAccessNowButton);
    await this.waitFor(this.customersLink);
    await this.checkAccountRole(data.roles.guest);
    // Стенд не открывает форму сам: страница "Fill in to complete the registration" открывается по её адресу.
    await this.openRoute(data.routes.technicianCreate);
    await this.checkValue(this.emailInput, this.email);
  }

  /**
   * Перебирает адреса кейса (-N по Cleanup) и оставляет авторизованным первый пригодный:
   * подтверждённый без аккаунта техника, неподтверждённый (подтверждает по письму) или свободный (регистрирует).
   * @returns Email кейса, под которым выполнен вход.
   */
  async selectCaseEmail(): Promise<string> {
    for (let attempt = 1; attempt <= data.maxEmailAttempts; attempt++) {
      const email = data.buildEmail(attempt);
      const code = await this.submitLogin(email);
      if (code === data.loginCodes.ok) {
        if (!(await this.readAccountRoles()).includes(data.roles.technician)) return email;
        continue;
      }
      if (code === data.loginCodes.unknownEmail) await this.registerEmail(email);
      else if (code !== data.loginCodes.unconfirmed)
        throw new Error(`Неожиданный код входа ${code} для адреса кейса №${attempt}`);
      await this.confirmEmail(email);
      await this.logInConfirmedEmail(email);
      return email;
    }
    throw new Error(`Нет пригодного адреса кейса среди ${data.maxEmailAttempts} вариантов`);
  }

  /**
   * Входит подтверждённым логином: сразу после "Confirm login" стенд ещё может отвечать кодом
   * неподтверждённого логина (401.0.6), поэтому вход повторяется, пока код не станет OK.
   * @param email Подтверждённый Email кейса.
   */
  async logInConfirmedEmail(email: string): Promise<void> {
    await test.step(`Дождаться входа подтверждённым логином [ожидание_мс=${CONFIRMED_LOGIN_TIMEOUT_MS}]`, () =>
      expect
        .poll(() => this.submitLogin(email), {
          message: 'Код входа подтверждённого логина кейса',
          timeout: CONFIRMED_LOGIN_TIMEOUT_MS,
          intervals: CONFIRMED_LOGIN_INTERVALS_MS,
        })
        .toBe(data.loginCodes.ok));
  }

  /**
   * Открывает форму входа без сессии, отправляет Email и пароль и читает код ответа.
   * При успешном входе дожидается перехода в /wp/.
   * @param email Проверяемый Email.
   * @param password Пароль входа, по умолчанию TEST_PASSWORD.
   * @returns Код ошибки из тела ответа POST /api/account/login либо OK.
   */
  async submitLogin(email: string, password = data.readEnv('TEST_PASSWORD')): Promise<string> {
    await this.page.context().clearCookies();
    await this.openRoute(data.routes.login);
    await this.fill(this.loginEmailInput, email, { sensitive: true });
    await this.fill(this.loginPasswordInput, password, { sensitive: true });
    await this.checkValue(this.loginEmailInput, email);
    await this.waitForClickDelay();
    const response = this.waitForResponse(this.page, (r: Response) =>
      this.isRequest(r, data.loginRequest),
    );
    await this.click(this.logInSubmitButton);
    const code = await this.readLoginCode(await response);
    if (code === data.loginCodes.ok) await this.waitForRoute('/wp/');
    return code;
  }

  /**
   * Ждёт задержку app-button от начала документа: клик раньше 300 мс после загрузки теряется.
   */
  async waitForClickDelay(): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction((ms) => performance.now() >= ms, data.buttonClickDelayMs);
    });
  }

  /**
   * Читает код ошибки из ответа входа.
   * @param response Ответ POST /api/account/login.
   * @returns Поле error тела либо OK для успешного входа.
   */
  async readLoginCode(response: Response): Promise<string> {
    if (response.ok()) return data.loginCodes.ok;
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    return body.error ?? `HTTP ${response.status()}`;
  }

  /**
   * Проверяет, что ответ относится к заданному запросу.
   * @param response Ответ браузера.
   * @param request Путь и метод запроса.
   * @returns true, если путь и метод совпадают.
   */
  isRequest(response: Response, request: RequestFilter): boolean {
    return (
      new URL(response.url()).pathname.toLowerCase() === request.path.toLowerCase() &&
      response.request().method() === request.method
    );
  }

  /**
   * Открывает страницу стенда по пути.
   * @param path Путь страницы.
   */
  async openRoute(path: string): Promise<void> {
    await test.step(`Открыть страницу стенда [путь=${path}]`, async () => {
      await this.page.goto(new URL(path, this.baseUrl).href, {
        timeout: data.navigationTimeoutMs,
      });
    });
  }

  /**
   * Дожидается адреса страницы, начинающегося с пути.
   * @param path Начало пути страницы.
   */
  async waitForRoute(path: string): Promise<void> {
    await test.step(`Дождаться страницы стенда [путь=${path}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(path), {
        timeout: data.navigationTimeoutMs,
        waitUntil: 'commit',
      });
    });
  }

  /**
   * Регистрирует Email на странице "Create a login": Proceed, Accept в Terms of Use и Privacy Policy.
   * @param email Свободный Email кейса.
   */
  async registerEmail(email: string): Promise<void> {
    await this.page.context().clearCookies();
    await this.openRoute(data.routes.signUp);
    await this.fill(this.getField('email'), email, { sensitive: true });
    await this.fill(this.getField('password'), data.readEnv('TEST_PASSWORD'), { sensitive: true });
    await this.fill(this.getField('confirmPassword'), data.readEnv('TEST_PASSWORD'), {
      sensitive: true,
    });
    await this.click(this.proceedButton);
    await this.confirmLegalDocument();
    await this.waitFor(this.privacyTitle);
    const signUpResponse = this.waitForResponse(this.page, (r: Response) =>
      this.isRequest(r, data.signUpRequest),
    );
    await this.confirmLegalDocument();
    await this.checkEqual((await signUpResponse).ok(), true, 'Успешность POST /api/account/signUp');
    await this.waitFor(this.checkEmailTitle);
  }

  /** Прокручивает открытый юридический документ до конца и нажимает ставшую доступной "Accept". */
  async confirmLegalDocument(): Promise<void> {
    // Под нагрузкой стенд отрисовывает документ дольше обычного ожидания элемента.
    await test.step(`Дождаться отрисовки юридического документа [мс=${LEGAL_DOCUMENT_TIMEOUT_MS}]`, () =>
      this.renderedLegalDocumentFrame.waitFor({ timeout: LEGAL_DOCUMENT_TIMEOUT_MS }));
    await this.scrollToBottom(this.legalDocumentContent);
    await this.click(this.acceptButton);
  }

  /**
   * Ждёт письмо "Confirm your EZ LYNK login" на Email кейса и открывает ссылку "Confirm login".
   * @param email Зарегистрированный неподтверждённый Email.
   */
  async confirmEmail(email: string): Promise<void> {
    this.mailRecipients.add(email);
    // Письмо иногда не приходит (оборван запрос отправки): повторный вход неподтверждённым логином
    // отправляет письмо подтверждения ещё раз.
    const message = await this.waitForConfirmMail(email).catch(async (error: unknown) => {
      const code = await this.submitLogin(email);
      if (code !== data.loginCodes.unconfirmed) throw error;
      return this.waitForConfirmMail(email);
    });
    const confirmResponse = this.waitForResponse(this.page, (r: Response) =>
      new URL(r.url()).pathname.toLowerCase().startsWith(data.confirmRequest.path),
    );
    await this.openRoute(this.readConfirmUrl(message));
    await this.checkEqual(
      (await confirmResponse).ok(),
      true,
      `Успешность запроса подтверждения ${data.confirmRequest.path}`,
    );
  }

  /**
   * Опрашивает ящик по IMAP, пока не придёт письмо подтверждения; ошибки IMAP повторяются.
   * @param email Адресат письма.
   * @returns Самое новое письмо подтверждения.
   */
  async waitForConfirmMail(email: string): Promise<MailMessage> {
    return test.step(`Дождаться письма по IMAP [тема=${data.mail.subject}, ожидание_мс=${data.mail.waitMs}]`, async () => {
      let mails: MailMessage[] = [];
      let lastError = '';
      await expect
        .poll(
          async () => {
            try {
              mails = await this.findConfirmMails(email);
            } catch (error) {
              lastError = String(error);
            }
            return mails.length;
          },
          {
            message: `Письмо "${data.mail.subject}" на адрес кейса (последняя ошибка IMAP: ${lastError || 'нет'})`,
            timeout: data.mail.waitMs,
            intervals: [data.mail.pollIntervalMs],
          },
        )
        .toBeGreaterThan(0);
      return [...mails].sort((a, b) => b.uid - a.uid)[0] as MailMessage;
    });
  }

  /**
   * Ищет письма подтверждения, адресованные Email, за последние сутки.
   * @param email Адресат письма.
   * @returns Найденные письма.
   */
  findConfirmMails(email: string): Promise<MailMessage[]> {
    return this.inbox.findMails({
      recipient: email,
      subject: data.mail.subject,
      since: new Date(this.startedAt.getTime() - data.mail.lookbackMs),
    });
  }

  /**
   * Достаёт из HTML письма адрес ссылки "Confirm login".
   * @param message Письмо подтверждения.
   * @returns Адрес ссылки.
   */
  readConfirmUrl(message: MailMessage): string {
    const links: string[] = [];
    for (const match of message.html.matchAll(
      /<a\b[^>]*href\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi,
    )) {
      const href = (match[2] ?? '').replace(/&amp;/g, '&');
      if (!URL.canParse(href, this.baseUrl)) continue;
      links.push(new URL(href, this.baseUrl).host);
      // Ссылка кнопки может идти через переадресацию службы рассылки, поэтому берётся по тексту кнопки.
      if (data.mail.button.test((match[3] ?? '').replace(/<[^>]*>/g, ' ')))
        return new URL(href, this.baseUrl).href;
    }
    throw new Error(
      `В письме "${data.mail.subject}" нет ссылки "Confirm login" (ссылки: ${links.join(', ') || 'нет'})`,
    );
  }

  /**
   * Читает алиасы ролей всех аккаунтов пользователя из GET /api/web-application/operation/info.
   * @returns Алиасы ролей аккаунтов.
   */
  async readAccountRoles(): Promise<string[]> {
    return (await this.readUserAccounts()).map((account) => account.roleRealm?.alias ?? '');
  }

  /**
   * Читает все аккаунты пользователя из GET /api/web-application/operation/info.
   * @returns Аккаунты пользователя по всем реалмам.
   */
  async readUserAccounts(): Promise<UserAccount[]> {
    return test.step(`Прочитать аккаунты пользователя [запрос=${data.infoRequest.path}]`, async () => {
      const response = await this.readAppLoadResponse(
        this.page,
        data.infoRequest.path,
        this.baseUrl,
      );
      if (!response.isOk) throw new Error(`GET ${data.infoRequest.path}: HTTP ${response.status}`);
      const info = response.body as OperationInfo;
      return (info.realms ?? []).flatMap((realm) => realm.userAccounts ?? []);
    });
  }

  /**
   * Проверяет наличие или отсутствие аккаунта с ролью у пользователя с настроенными повторами.
   * @param role Алиас роли аккаунта.
   * @param options Настройка not требует отсутствия аккаунта.
   * @param expectedResult Текст ожидаемого результата для шага проверки.
   */
  checkAccountRole(role: string, options: { not?: boolean } = {}, expectedResult?: string) {
    return this.verify(
      `Проверить аккаунт пользователя [роль=${role}, условие=${options.not ? 'отсутствует' : 'есть'}]`,
      async () => {
        const roles = await this.readAccountRoles();
        const assertion = expect(roles, `Роли аккаунтов пользователя: ${roles.join(', ')}`);
        (options.not ? assertion.not : assertion).toContain(role);
      },
      expectedResult,
    );
  }

  /**
   * Нажимает "Submit" и дожидается ответа POST confirm-technician, если форма его отправила.
   * Отсутствие запроса не прерывает сценарий: результат отправки проверяют пункты 6.1 и 6.2.
   */
  async submitRegistration(): Promise<void> {
    const submitResponse = this.waitForResponse(this.page, (r: Response) =>
      this.isRequest(r, data.submitRequest),
    ).then(
      (response) => `HTTP ${response.status()}`,
      (error: unknown) => {
        if (error instanceof MethodTimeoutError) return 'запрос не отправлен';
        throw error;
      },
    );
    await this.click(this.submitButton);
    test.info().annotations.push({
      type: 'submit',
      description: `${data.submitRequest.method} ${data.submitRequest.path}: ${await submitResponse}`,
    });
  }

  /** Cleanup: удаляет письма подтверждения кейса из ящика; отправка формы по кейсу не откатывается. */
  async cleanCase(): Promise<void> {
    // Удаление писем — уборка ящика, а не проверка: сбой IMAP не должен скрывать ошибку теста.
    for (const email of this.mailRecipients)
      await test.step(`Очистить ящик от писем подтверждения [тема=${data.mail.subject}]`, async () => {
        try {
          await this.inbox.deleteMails(await this.findConfirmMails(email));
        } catch (error) {
          test.info().annotations.push({
            type: 'cleanup-warning',
            description: `Письма не удалены: ${String(error)}`,
          });
        }
      });
  }

  /**
   * Сценарий AA-900062-001: Email формы недоступен, остальные поля принимают ввод,
   * Submit создаёт подтверждённый аккаунт техника и удаляет гостевого.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkGuestRegistrationSubmit({
    guestTechnicianRegistrationPage: form,
    expectedResult,
  }: GuestTechnicianRegistrationFixtures): Promise<void> {
    // Шаг 1: попытка изменить значение в поле "Email".
    await form.press(form.emailInput, data.form.emailEditKey);
    await form.checkEditable(form.emailInput, { not: true }, data.expected.emailReadonly);
    await form.checkValue(form.emailInput, form.email, data.expected.emailValue);
    for (const field of [
      form.nameInput,
      form.supportEmailInput,
      form.phoneInput,
      form.recoveryPhoneInput,
    ])
      await form.checkEditable(field, {}, data.expected.fieldsEditable);
    // Шаги 2–5: "Name displayed", "Send replies to", "Contact phone", "Recovery phone".
    await form.fill(form.nameInput, data.form.name);
    await form.fill(form.supportEmailInput, form.email, { sensitive: true });
    await form.fill(form.phoneInput, data.form.phone);
    await form.fill(form.recoveryPhoneInput, data.form.recoveryPhone);
    // Шаг 6: Submit.
    await form.submitRegistration();
    await form.checkAccountRole(data.roles.technician, {}, data.expected.technicianCreated);
    await form.checkAccountRole(data.roles.guest, { not: true }, expectedResult);
  }
}
