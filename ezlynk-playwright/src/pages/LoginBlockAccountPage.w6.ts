import { expect, test, type Locator, type Page, type Response } from '@playwright/test';
import { ImapInbox, type MailFilter, type MailMessage } from '../api/ImapInbox.w2.js';
import { WEB_ROUTES } from '../config/ui.js';
import { LOGIN_BLOCK as data } from '../testdata/loginBlock.w6.js';
import { WebPageObject } from './WebPageObject.w6-1.js';

/**
 * Логин кейса в браузере теста только через UI: выбор адреса формой входа, регистрация на странице
 * "Create a login" и подтверждение по письму, аккаунт техника (форма "Fill in to complete the
 * registration"), письма о блокировке и разблокировка кнопкой "Unblock login".
 */
export class LoginBlockAccountPage extends WebPageObject {
  readonly inbox = new ImapInbox(data.mailbox);
  private readonly since = new Date(Date.now() - data.mailLookbackMs);
  private readonly confirmedEmails = new Set<string>();

  /**
   * Связывает страницу браузера с почтовым ящиком кейса.
   * @param page Страница браузера.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Адрес страницы "Create a login".
   * @returns Полный адрес страницы регистрации.
   */
  get url(): string {
    return new URL(WEB_ROUTES.registration, data.credentials.baseUrl).href;
  }

  /**
   * Находит поле Email формы входа.
   * @returns Локатор поля.
   */
  get loginEmailInput(): Locator {
    return this.findLoginEmailInput(this.page);
  }

  /**
   * Находит поле Password формы входа.
   * @returns Локатор поля.
   */
  get loginPasswordInput(): Locator {
    return this.findLoginPasswordInput(this.page);
  }

  /**
   * Находит кнопку "Log in" формы входа.
   * @returns Локатор кнопки.
   */
  get logInButton(): Locator {
    return this.findLogInButton(this.page);
  }

  /**
   * Находит поле Email формы входа на странице.
   * @param page Страница с формой входа.
   * @returns Локатор поля.
   */
  findLoginEmailInput(page: Page): Locator {
    return page.locator('input[name="email"]');
  }

  /**
   * Находит поле Password формы входа на странице.
   * @param page Страница с формой входа.
   * @returns Локатор поля.
   */
  findLoginPasswordInput(page: Page): Locator {
    return page.locator('input[name="password"]');
  }

  /**
   * Находит кнопку "Log in" формы входа на странице.
   * @param page Страница с формой входа.
   * @returns Локатор кнопки.
   */
  findLogInButton(page: Page): Locator {
    return page.locator('form app-button').filter({ hasText: 'Log in' });
  }

  /**
   * Находит поле формы "Create a login" по атрибуту name.
   * @param name Имя поля: email, password или confirmPassword.
   * @returns Локатор поля.
   */
  getField(name: 'email' | 'password' | 'confirmPassword'): Locator {
    return this.page.locator(`input[name="${name}"]`);
  }

  /**
   * Находит кнопку "Proceed" формы "Create a login".
   * @returns Локатор кнопки.
   */
  get proceedButton(): Locator {
    return this.page.locator('app-button').filter({ hasText: /^\s*Proceed\s*$/ });
  }

  /**
   * Находит видимую доступную кнопку "Accept" юридического документа.
   * @returns Локатор кнопки.
   */
  get acceptButton(): Locator {
    return this.page.locator('app-button.accept-button:visible:not(.disabled)');
  }

  /**
   * Находит видимый контейнер юридического документа.
   * @returns Локатор контейнера.
   */
  get legalDocumentContent(): Locator {
    return this.page.locator('app-legal-document-content:visible');
  }

  /**
   * Находит iframe документа, которому приложение уже назначило минимальную высоту.
   * @returns Локатор отрисованного iframe.
   */
  get renderedLegalDocumentFrame(): Locator {
    return this.legalDocumentContent.locator('iframe[style*="min-height"]');
  }

  /**
   * Находит заголовок портала в шапке: " technician | <Name displayed> " у техника, " TECHNICIAN " у гостя.
   * @returns Локатор заголовка.
   */
  get portalTitle(): Locator {
    return this.page.locator('app-portal-title');
  }

  /**
   * Находит ссылки магазинов приложений онбординг-страницы: они появляются после загрузки пользователя.
   * @returns Локатор ссылок.
   */
  get storeLinks(): Locator {
    return this.page.locator('app-mode-selector .mode-info a[href]');
  }

  /**
   * Находит видимую кнопку "Access now" в блоке TECHNICIAN.
   * @returns Локатор кнопки.
   */
  get technicianAccessNowButton(): Locator {
    return this.page
      .locator('.mode-technician app-button-icon:visible')
      .filter({ hasText: data.accessNow });
  }

  /**
   * Находит ссылку Customers боковой панели портала техника.
   * @returns Локатор ссылки.
   */
  get customersLink(): Locator {
    return this.page.locator('a[href="/wp/customers"]').first();
  }

  /**
   * Находит форму "Fill in to complete the registration".
   * @returns Локатор формы.
   */
  get registrationForm(): Locator {
    return this.page.locator('app-create-company-account');
  }

  /**
   * Находит поле формы техника по formcontrolname.
   * @param name Имя поля: name ("Name displayed") или supportEmail ("Send replies to").
   * @returns Локатор поля.
   */
  getTechnicianField(name: 'name' | 'supportEmail'): Locator {
    return this.registrationForm.locator(`input[formcontrolname="${name}"]`);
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
   * Находит кнопку "Submit" формы техника.
   * @returns Локатор кнопки.
   */
  get submitButton(): Locator {
    return this.registrationForm.locator('app-button').filter({ hasText: data.submit });
  }

  /**
   * Метка адреса кейса; наследники подставляют свою.
   * @returns Метка без "+".
   */
  get emailTag(): string {
    return data.emailTag;
  }

  /**
   * Данные формы "Fill in to complete the registration"; наследники подставляют свои.
   * @returns "Name displayed" и "Contact phone".
   */
  get technician(): { name: string; phone: string } {
    return data.technician;
  }

  /**
   * Строит адрес кейса с меткой и номером повтора.
   * @param suffix Номер повтора (1 — без номера).
   * @returns Email кейса.
   */
  buildEmail(suffix: number): string {
    const { local, domain } = data.mailbox;
    const number = suffix > 1 ? `-${suffix}` : '';
    return `${local}+${this.emailTag}${number}-${data.variant}@${domain}`;
  }

  /**
   * Подключает ожидание ответа на вход, который отправит форма "LOG IN TO EZ LYNK".
   * @returns Ответ POST /api/account/login.
   */
  waitForLoginResponse(): Promise<Response> {
    return this.waitForResponse(this.page, (r) => this.isLoginResponse(r));
  }

  /**
   * Проверяет, что ответ — ответ на вход формой (POST /api/account/login).
   * @param response Ответ браузера.
   * @returns true для ответа на вход.
   */
  isLoginResponse(response: Response): boolean {
    return response.request().method() === 'POST' && response.url().includes(data.api.login);
  }

  /**
   * Вводит адрес и пароль кейса в форму "LOG IN TO EZ LYNK" без сессии, нажимает "Log in" и читает
   * ответ, который приложение получило на этот вход.
   * @param email Проверяемый адрес.
   * @returns "ok" при успешном входе, иначе код ошибки из ответа приложению.
   */
  readLoginErrorCode(email: string): Promise<string> {
    return test.step(`Проверить вход через форму [путь=${data.routes.login}]`, async () => {
      await this.page.context().clearCookies();
      await this.page.goto(new URL(data.routes.login, data.credentials.baseUrl).href, {
        timeout: data.pageTimeoutMs,
      });
      await this.fill(this.loginEmailInput, email, { sensitive: true });
      await this.fill(this.loginPasswordInput, data.credentials.password, { sensitive: true });
      await this.page.waitForFunction((ms) => performance.now() >= ms, data.buttonClickDelayMs);
      const answer = this.waitForLoginResponse();
      await this.click(this.logInButton);
      const response = await answer;
      if (response.ok()) {
        // Принятый вход уводит приложение в портал: следующая навигация не должна обрывать переход.
        await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.portal), {
          timeout: data.pageTimeoutMs,
          waitUntil: 'commit',
        });
        return 'ok';
      }
      const body = (await response.json().catch(() => ({}))) as { error?: unknown };
      return typeof body.error === 'string' ? body.error : `HTTP ${response.status()}`;
    });
  }

  /**
   * Перебирает адреса кейса: подтверждённый берётся сразу, свободный регистрируется и
   * подтверждается, заблокированный разблокируется по письму.
   * @returns Email кейса с успешным входом.
   */
  selectCaseEmail(): Promise<string> {
    return test.step(`Выбрать подтверждённый Email кейса [метка=${this.emailTag}, вариант=${data.variant}]`, async () => {
      for (let suffix = 1; suffix <= data.maxEmailSuffix; suffix++) {
        const email = this.buildEmail(suffix);
        const code = await this.readLoginErrorCode(email);
        if (code === 'ok') return email;
        if (code === data.loginErrors.unknown) {
          await this.registerAndConfirm(email);
          return email;
        }
        if (code === data.loginErrors.locked && (await this.openUnblockLink(email))) return email;
      }
      throw new Error(`Нет доступного Email с меткой ${this.emailTag} до -${data.maxEmailSuffix}`);
    });
  }

  /**
   * Регистрирует Email на странице "Create a login" и подтверждает его кнопкой "Confirm login".
   * @param email Свободный Email кейса.
   */
  async registerAndConfirm(email: string): Promise<void> {
    this.confirmedEmails.add(email);
    await test.step(`Отправить регистрацию Email кейса [адрес=${this.url}]`, async () => {
      await this.page.context().clearCookies();
      await this.page.goto(this.url, { timeout: data.pageTimeoutMs });
      await this.fill(this.getField('email'), email, { sensitive: true });
      await this.fill(this.getField('password'), data.credentials.password, { sensitive: true });
      await this.fill(this.getField('confirmPassword'), data.credentials.password, {
        sensitive: true,
      });
      await this.click(this.proceedButton);
      await this.submitLegalDocument();
      const signUpResponse = this.waitForResponse(this.page, (response) =>
        response.url().includes(data.api.signUp),
      );
      await this.submitLegalDocument();
      await signUpResponse;
    });
    const [mail] = await this.waitForMails(this.getMailFilter(email, data.mail.confirmSubject), 1);
    if (!mail) throw new Error(`Письмо "${data.mail.confirmSubject}" на Email кейса не пришло`);
    const confirmUrl = this.readMailLink(mail, data.mail.confirmButton);
    await test.step(`Открыть ссылку письма [кнопка=${data.mail.confirmButton}]`, async () => {
      await this.page.goto(confirmUrl, { timeout: data.pageTimeoutMs });
      // Страница ссылки сама отправляет подтверждение: уходить с неё можно после приветствия.
      await this.welcomeHeading.waitFor({ timeout: data.pageTimeoutMs });
      await expect
        .poll(() => this.readLoginErrorCode(email), { timeout: data.unblockWaitMs })
        .toBe('ok');
    });
  }

  /**
   * Находит приветствие страницы подтверждения логина "WELCOME TO EZ LYNK!".
   * @returns Локатор приветствия.
   */
  get welcomeHeading(): Locator {
    return this.page.getByText(data.mail.welcomeHeading, { exact: false });
  }

  /**
   * Дожидается отрисовки юридического документа, прокручивает его до конца и нажимает "Accept".
   */
  async submitLegalDocument(): Promise<void> {
    await this.waitFor(this.renderedLegalDocumentFrame);
    await this.scrollToBottom(this.legalDocumentContent);
    await this.click(this.acceptButton);
  }

  /**
   * Входит через форму "LOG IN TO EZ LYNK" с паролем кейса и ждёт перехода в /wp/.
   * @param email Email кейса.
   */
  async submitLogin(email: string): Promise<void> {
    await test.step(`Выполнить вход в логин кейса [адрес=${data.routes.login}]`, async () => {
      await this.page.context().clearCookies();
      await this.page.goto(new URL(data.routes.login, data.credentials.baseUrl).href, {
        timeout: data.pageTimeoutMs,
      });
      await this.fill(this.loginEmailInput, email, { sensitive: true });
      await this.fill(this.loginPasswordInput, data.credentials.password, { sensitive: true });
      await this.page.waitForFunction((ms) => performance.now() >= ms, data.buttonClickDelayMs);
      await this.click(this.logInButton);
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.portal), {
        timeout: data.pageTimeoutMs,
        waitUntil: 'commit',
      });
    });
  }

  /**
   * Открывает портал техника: со страницы выбора портала — кнопкой "Access now" в блоке TECHNICIAN.
   */
  async openTechnicianPortal(): Promise<void> {
    await test.step(`Открыть портал техника [адрес=${data.routes.customers}]`, async () => {
      await this.page.goto(new URL(data.routes.customers, data.credentials.baseUrl).href, {
        timeout: data.pageTimeoutMs,
      });
      await expect(this.customersLink.or(this.storeLinks.first())).toBeVisible({
        timeout: data.pageTimeoutMs,
      });
      if (!(await this.customersLink.isVisible())) {
        await this.click(this.technicianAccessNowButton);
        await this.customersLink.waitFor({ timeout: data.pageTimeoutMs });
      }
    });
  }

  /**
   * Заполняет форму "Fill in to complete the registration" данными Preconditions и нажимает "Submit".
   * @param email Email кейса для поля "Send replies to".
   */
  async createTechnicianAccount(email: string): Promise<void> {
    await test.step(`Открыть форму техника [адрес=${data.routes.technicianCreate}]`, async () => {
      await this.page.goto(new URL(data.routes.technicianCreate, data.credentials.baseUrl).href, {
        timeout: data.pageTimeoutMs,
      });
      await this.getTechnicianField('name').waitFor({ timeout: data.pageTimeoutMs });
    });
    await this.fill(this.getTechnicianField('name'), this.technician.name);
    await this.fill(this.getTechnicianField('supportEmail'), email, { sensitive: true });
    await this.fill(this.phoneInput, this.technician.phone);
    const response = this.waitForResponse(this.page, (r) =>
      r.url().includes(data.api.confirmTechnician),
    );
    await this.click(this.submitButton);
    await response;
    await test.step(`Дождаться заголовка портала техника [ожидается=${data.technicianTitle}]`, async () => {
      await expect(async () => {
        await this.openTechnicianPortal();
        await expect(this.portalTitle).toHaveText(data.technicianTitle, {
          timeout: data.titleWaitMs,
        });
      }).toPass({ timeout: data.roleWaitMs });
    });
  }

  /**
   * На открытом портале техника читает заголовок в шапке: у зарегистрированного техника в нём
   * "technician | <Name displayed>", у гостя после "Access now" — только "TECHNICIAN".
   * @returns true, если форма "Fill in to complete the registration" уже отправлена.
   */
  hasTechnicianAccount(): Promise<boolean> {
    return test.step(`Прочитать заголовок портала техника [локатор=${this.portalTitle}]`, async () => {
      await this.portalTitle.waitFor({ timeout: data.pageTimeoutMs });
      try {
        await expect(this.portalTitle).toHaveText(data.technicianTitle, {
          timeout: data.titleWaitMs,
        });
        return true;
      } catch {
        return false;
      }
    });
  }

  /**
   * Условия поиска писем кейса.
   * @param recipient Адресат (пустая строка — любой адресат).
   * @param subject Точная тема письма.
   * @returns Фильтр IMAP.
   */
  getMailFilter(recipient: string, subject: string): MailFilter {
    return { recipient, subject, since: this.since };
  }

  /**
   * Условия поиска писем "Your login is temporarily blocked" пользователю.
   * @param email Email кейса.
   * @returns Фильтр IMAP.
   */
  getUserMailFilter(email: string): MailFilter {
    return this.getMailFilter(email, data.mail.userSubject);
  }

  /**
   * Условия поиска писем администратору: тема — Email пользователя и " login is temporarily blocked".
   * Почтовый ящик администратора — единственный доступный ящик стенда, адресат любой.
   * @param email Email кейса.
   * @returns Фильтр IMAP.
   */
  getAdminMailFilter(email: string): MailFilter {
    return this.getMailFilter('', `${email}${data.mail.adminSubjectSuffix}`);
  }

  /**
   * Опрашивает ящик, пока писем по фильтру не станет не меньше заданного числа (ошибки IMAP повторяются).
   * @param filter Условия поиска.
   * @param minimum Нужное число писем.
   * @returns Найденные письма, новые первыми (меньше minimum, если время ожидания вышло).
   */
  waitForMails(filter: MailFilter, minimum: number): Promise<MailMessage[]> {
    const subject = (filter.subject ?? '').replace(filter.recipient || /^\S+@\S+(?= )/, '<Email>');
    return test.step(`Дождаться писем в ящике [тема=${subject}, минимум=${minimum}]`, async () => {
      let mails: MailMessage[] = [];
      let lastError = '';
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
          .toBeGreaterThanOrEqual(minimum);
      } catch {
        // Недостаток писем фиксирует проверка ожидаемого результата; здесь сохраняем ошибку IMAP.
        if (lastError) await test.info().attach('IMAP error', { body: lastError });
      }
      return [...mails].sort((a, b) => b.uid - a.uid);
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
   * Извлекает адрес ссылки-кнопки с заданным текстом из HTML письма.
   * @param mail Письмо.
   * @param text Текст кнопки.
   * @returns Адрес ссылки.
   */
  readMailLink(mail: MailMessage, text: string): string {
    for (const match of mail.html.matchAll(
      /<a\b[^>]*href\s*=\s*"([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi,
    )) {
      const label = (match[2] ?? '')
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;|&#160;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (label === text) return (match[1] ?? '').replace(/&amp;/g, '&');
    }
    throw new Error(`В письме "${mail.subject}" нет кнопки "${text}"`);
  }

  /**
   * Нажимает "Unblock login" в письмах о блокировке (начиная с последнего), пока вход не станет доступен.
   * @param email Email кейса.
   * @returns true, если логин разблокирован.
   */
  openUnblockLink(email: string): Promise<boolean> {
    return test.step(`Открыть ссылку разблокировки [кнопка=${data.mail.unblockButton}]`, async () => {
      const mails = await this.inbox
        .findMails(this.getUserMailFilter(email))
        .then((found) => found.sort((a, b) => b.uid - a.uid))
        .catch(() => []);
      for (const mail of mails) {
        const link = this.readMailButtons(mail).includes(data.mail.unblockButton)
          ? this.readMailLink(mail, data.mail.unblockButton)
          : '';
        if (!link) continue;
        await this.page.goto(link, { timeout: data.pageTimeoutMs }).catch(() => null);
        // Страница ссылки сама отправляет разблокировку: проверка входа уводит с неё после затишья сети.
        await this.page
          .waitForLoadState('networkidle', { timeout: data.unblockWaitMs })
          .catch(() => undefined);
        const unblocked = await expect
          .poll(() => this.readLoginErrorCode(email), { timeout: data.unblockWaitMs })
          .toBe('ok')
          .then(
            () => true,
            () => false,
          );
        if (unblocked) return true;
      }
      return false;
    });
  }

  /**
   * Удаляет письма о блокировке Email кейса из ящика пользователя и ящика администратора.
   * @param email Email кейса.
   */
  async deleteBlockMails(email: string): Promise<void> {
    await test.step(`Очистить ящик от писем о блокировке [тема=${data.mail.userSubject}]`, async () => {
      await expect(async () => {
        await this.inbox.deleteMails(await this.inbox.findMails(this.getUserMailFilter(email)));
        await this.inbox.deleteMails(await this.inbox.findMails(this.getAdminMailFilter(email)));
      }).toPass({ timeout: data.cleanupTimeoutMs });
    });
  }

  /**
   * Удаляет письма подтверждения логинов, зарегистрированных в Preconditions.
   */
  async deleteConfirmMails(): Promise<void> {
    for (const email of this.confirmedEmails)
      await test.step(`Очистить ящик от писем подтверждения [тема=${data.mail.confirmSubject}]`, async () => {
        await expect(async () => {
          await this.inbox.deleteMails(
            await this.inbox.findMails(this.getMailFilter(email, data.mail.confirmSubject)),
          );
        }).toPass({ timeout: data.cleanupTimeoutMs });
      });
  }
}
