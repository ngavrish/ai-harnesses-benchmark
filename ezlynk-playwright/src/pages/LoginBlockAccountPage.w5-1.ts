import {
  expect,
  test,
  type APIRequestContext,
  type Locator,
  type Page,
  type Response,
} from '@playwright/test';
import { ImapInbox, type MailFilter, type MailMessage } from '../api/ImapInbox.w2.js';
import { LoginApiError } from '../api/LoginApiClient.js';
import { LOGIN_BLOCK as data } from '../testdata/loginBlock.w5.js';
import { createRunEmail } from '../testdata/runData.w5.js';
import { SignUpPage } from './SignUpPage.w5-1.js';

/** Ответ GET /api/web-application/operation/info: аккаунты пользователя по реалмам. */
type OperationInfo = {
  realms?: { userAccounts?: { roleRealm?: { alias?: string } }[] }[];
};

/**
 * Логин кейса AA-900023-001 в отдельном профиле браузера: выбор адреса, регистрация и
 * подтверждение по письму, аккаунт техника, гостевой флит-менеджер, письма о блокировке
 * и разблокировка кнопкой "Unblock login".
 */
export class LoginBlockAccountPage extends SignUpPage {
  readonly inbox = new ImapInbox(data.mailbox);
  private readonly since = new Date(Date.now() - data.mailLookbackMs);
  private readonly confirmedEmails = new Set<string>();

  /**
   * Связывает страницу отдельного профиля с почтовым ящиком; состояние логина читается только через UI.
   * @param page Страница отдельного профиля браузера.
   * @param _request Не используется: оставлен для совместимости с фикстурами.
   */
  constructor(page: Page, _request?: APIRequestContext) {
    super(page, data.credentials.baseUrl);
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
  get logInButton(): Locator {
    return this.page.locator('form app-button').filter({ hasText: 'Log in' });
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
   * Находит кнопку меню 9dot в шапке портала.
   * @returns Локатор кнопки.
   */
  get switchPortalToggle(): Locator {
    return this.page.locator('app-switch-portal .switch-portal-toggle');
  }

  /**
   * Находит опцию "Fleet Manager" меню 9dot.
   * @returns Локатор опции.
   */
  get fleetManagerPortal(): Locator {
    return this.page
      .locator('app-switch-portal .switch-portal .portal')
      .filter({ hasText: data.fleetManager });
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
    const number = suffix > 1 ? `-${suffix}` : '';
    return createRunEmail(`${this.emailTag}${number}`);
  }

  /**
   * Пробует войти через форму "LOG IN TO EZ LYNK" с паролем кейса и читает код ответа на запрос входа,
   * который отправило приложение. Если страница входа уводит в портал (сессия уже есть), cookie
   * очищаются и форма открывается заново.
   * @param email Проверяемый адрес.
   * @returns Код ошибки или "ok".
   */
  readLoginErrorCode(email: string): Promise<string> {
    return test.step(`Выполнить пробный вход через форму [адрес=${data.routes.login}]`, async () => {
      const loginUrl = new URL(data.routes.login, data.credentials.baseUrl).href;
      await this.page.goto(loginUrl, { timeout: data.pageTimeoutMs });
      const isFormShown = await Promise.race([
        this.loginEmailInput.waitFor({ timeout: data.pageTimeoutMs }).then(() => true),
        this.page
          .waitForURL((url) => url.pathname.startsWith(data.routes.portal), {
            timeout: data.pageTimeoutMs,
          })
          .then(() => false),
      ]);
      if (!isFormShown) {
        await this.page.context().clearCookies();
        await this.page.goto(loginUrl, { timeout: data.pageTimeoutMs });
        await this.loginEmailInput.waitFor({ timeout: data.pageTimeoutMs });
      }
      await this.fill(this.loginEmailInput, email, { sensitive: true });
      await this.fill(this.loginPasswordInput, data.credentials.password, { sensitive: true });
      await this.page.waitForFunction((ms) => performance.now() >= ms, data.buttonClickDelayMs);
      // Код читается сразу при получении ответа: после перехода приложения тело недоступно.
      const answered = this.page
        .waitForResponse(
          (response) =>
            response.request().method() === 'POST' &&
            new URL(response.url()).pathname === data.api.login,
          { timeout: data.pageTimeoutMs },
        )
        .then(async (response: Response) =>
          response.ok() ? 'ok' : LoginApiError.parse(await response.json()).error,
        );
      answered.catch(() => undefined);
      await this.click(this.logInButton);
      const code = await answered;
      // После успешного входа приложение само уходит в портал: следующая навигация — после неё.
      if (code === 'ok')
        await this.page
          .waitForURL((url) => url.pathname.startsWith(data.routes.portal), {
            timeout: data.pageTimeoutMs,
          })
          .catch(() => undefined);
      return code;
    });
  }

  /**
   * Preconditions: подбирает Email кейса, готовит аккаунт техника и гостевого флит-менеджера
   * и удаляет из ящиков старые письма о блокировке этого Email.
   * @returns Email кейса.
   */
  async prepareCase(): Promise<string> {
    const email = await this.selectCaseEmail();
    await this.prepareAccounts(email);
    await this.deleteBlockMails(email);
    return email;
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
      // Страница ссылки сама отправляет POST подтверждения: уходить с неё раньше ответа нельзя.
      const confirmed = this.page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          new URL(response.url()).pathname === data.api.confirm,
        { timeout: data.pageTimeoutMs },
      );
      confirmed.catch(() => undefined);
      await this.page.goto(confirmUrl, { timeout: data.pageTimeoutMs });
      await confirmed.catch(() => undefined);
      await expect
        .poll(() => this.readLoginErrorCode(email), { timeout: data.unblockWaitMs })
        .toBe('ok');
    });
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
   * Входит в логин кейса, при отсутствии создаёт аккаунт техника (форма "Fill in to complete
   * the registration") и гостевой аккаунт флит-менеджера (9dot → "Fleet Manager").
   * @param email Email кейса.
   */
  async prepareAccounts(email: string): Promise<void> {
    await this.submitLogin(email);
    let roles = await this.readAccountRoles();
    if (!roles.includes(data.roles.technician)) {
      await this.openTechnicianPortal();
      await this.createTechnicianAccount(email);
      roles = await this.readAccountRoles();
    }
    if (!roles.some((role) => data.roles.fleetManager.test(role))) {
      await this.openTechnicianPortal();
      await this.click(this.switchPortalToggle);
      await this.click(this.fleetManagerPortal);
      await this.waitForAccountRole(data.roles.fleetManager);
    }
    await this.page.context().clearCookies();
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
    await this.waitForAccountRole(new RegExp(`^${data.roles.technician}$`));
  }

  /**
   * Читает алиасы ролей всех аккаунтов пользователя из ответа GET /api/web-application/operation/info,
   * который приложение запрашивает при загрузке портала: страница портала открывается заново
   * (вне портала открывается /wp/). Если загрузку оборвала навигация самого приложения, страница
   * открывается ещё раз.
   * @returns Алиасы ролей.
   */
  readAccountRoles(): Promise<string[]> {
    return test.step(`Прочитать аккаунты пользователя из ответа приложения [запрос=${data.api.info}]`, async () => {
      const target = new URL(this.page.url()).pathname.startsWith(data.routes.portal)
        ? this.page.url()
        : new URL(data.routes.portal, data.credentials.baseUrl).href;
      let info: OperationInfo | undefined;
      let lastError: unknown;
      for (let attempt = 1; attempt <= data.infoLoadAttempts && !info; attempt++) {
        // Тело читается сразу при получении ответа: после ухода приложения со страницы оно недоступно.
        const answered = this.page
          .waitForResponse(
            (candidate) =>
              candidate.request().method() === 'GET' &&
              new URL(candidate.url()).pathname === data.api.info,
            { timeout: data.pageTimeoutMs },
          )
          .then(async (response: Response) => {
            if (!response.ok()) throw new Error(`GET ${data.api.info}: HTTP ${response.status()}`);
            return (await response.json()) as OperationInfo;
          });
        answered.catch(() => undefined);
        try {
          await this.page.goto(target, { timeout: data.pageTimeoutMs });
          info = await answered;
        } catch (error) {
          lastError = error;
        }
      }
      if (!info) throw new Error(`Портал не загрузил ${data.api.info}: ${String(lastError)}`);
      return (info.realms ?? []).flatMap((realm) =>
        (realm.userAccounts ?? []).map((account) => account.roleRealm?.alias ?? ''),
      );
    });
  }

  /**
   * Ждёт появления аккаунта с ролью у пользователя.
   * @param role Шаблон алиаса роли.
   */
  async waitForAccountRole(role: RegExp): Promise<void> {
    await test.step(`Дождаться аккаунта пользователя [роль=${role}]`, async () => {
      await expect
        .poll(async () => (await this.readAccountRoles()).some((alias) => role.test(alias)), {
          timeout: data.roleWaitMs,
        })
        .toBe(true);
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
        // Страница ссылки сама отправляет запрос разблокировки: пробный вход — после его завершения.
        await this.page
          .waitForLoadState('networkidle', { timeout: data.pageTimeoutMs })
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
