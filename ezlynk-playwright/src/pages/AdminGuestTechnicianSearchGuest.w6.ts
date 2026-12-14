import { test, type Locator, type Page, type Response } from '@playwright/test';
import { ImapInbox, type MailMessage } from '../api/ImapInbox.w6.js';
import { ADMIN_GUEST_TECHNICIAN_SEARCH as data } from '../testdata/adminGuestTechnicianSearch.w6.js';
import { expect } from '../ui/failureEvidence.js';
import { WebPageObject } from './WebPageObject.w6-1.js';

/** Путь и метод запроса, который отправляет само приложение. */
type RequestFilter = { path: string; method: string };

/** Ответ GET /api/web-application/operation/info, который приложение получает при загрузке портала. */
type OperationInfo = {
  realms?: { userAccounts?: { roleRealm?: { alias?: string } }[] }[];
};

/**
 * Гостевой техник кейса AA-901146-001 в отдельном браузерном контексте (Preconditions).
 * Только через UI: регистрирует логин на "Create a login", подтверждает его ссылкой из письма (IMAP),
 * входит, нажимает "Access now" в блоке TECHNICIAN (гостевой аккаунт техника), задаёт логину полное имя
 * в "Login Information" и выходит. Форма "Fill in to complete the registration" не отправляется,
 * портал флит-менеджера не открывается. Ответы стенда читаются только у запросов, отправленных приложением.
 */
export class AdminGuestTechnicianSearchGuest extends WebPageObject {
  /** Email гостевого техника, под которым выполнен вход. */
  email = '';

  private readonly mailRecipients = new Set<string>();
  private readonly startedAt = new Date();
  private readonly inbox = new ImapInbox({
    host: data.readEnv('MAIL_IMAP_HOST'),
    user: data.readEnv('MAIL_IMAP_USER'),
    password: data.readEnv('MAIL_IMAP_PASSWORD'),
  });

  /**
   * Связывает гостевого техника с браузерной страницей его контекста.
   * @param page Страница отдельного браузерного контекста.
   * @param standUrl Адрес стенда (WEB_BASE_URL).
   */
  constructor(
    readonly page: Page,
    private readonly standUrl: string,
  ) {
    super();
  }

  /**
   * Находит поле Email формы входа и формы "Create a login".
   * @returns Локатор поля.
   */
  get emailInput(): Locator {
    return this.page.locator('input[name="email"]');
  }

  /**
   * Находит поле Password формы входа и формы "Create a login".
   * @returns Локатор поля.
   */
  get passwordInput(): Locator {
    return this.page.locator('input[name="password"]');
  }

  /**
   * Находит поле подтверждения пароля формы "Create a login".
   * @returns Локатор поля.
   */
  get confirmPasswordInput(): Locator {
    return this.page.locator('input[name="confirmPassword"]');
  }

  /**
   * Находит кнопку "Log in" формы входа.
   * @returns Локатор кнопки.
   */
  get logInSubmitButton(): Locator {
    return this.page.locator('form app-button').filter({ hasText: data.texts.logIn });
  }

  /**
   * Находит кнопку "Proceed" формы "Create a login".
   * @returns Локатор кнопки.
   */
  get proceedButton(): Locator {
    return this.page.locator('app-button').filter({ hasText: /^\s*Proceed\s*$/ });
  }

  /**
   * Находит видимый открытый юридический документ (Terms of Use, Privacy Policy).
   * @returns Локатор содержимого документа.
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
   * Находит доступную кнопку "Accept" юридического документа.
   * @returns Локатор кнопки.
   */
  get acceptButton(): Locator {
    return this.page.locator('app-button.accept-button:visible:not(.disabled)');
  }

  /**
   * Находит заголовок окна Privacy Policy.
   * @returns Локатор заголовка.
   */
  get privacyTitle(): Locator {
    return this.page.getByText(data.texts.privacy, { exact: false }).first();
  }

  /**
   * Находит заголовок страницы "Please check your email" после регистрации.
   * @returns Локатор заголовка.
   */
  get checkEmailTitle(): Locator {
    return this.page.getByText(data.texts.checkEmail, { exact: false }).first();
  }

  /**
   * Находит ссылки магазинов приложений страницы выбора портала: они появляются после загрузки пользователя.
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
   * Находит шапку меню пользователя портала.
   * @returns Локатор шапки меню.
   */
  get userMenuHeader(): Locator {
    return this.page.locator('app-user-profile-dropdown .header');
  }

  /**
   * Находит пункт "Log out" открытого меню пользователя.
   * @returns Локатор пункта меню.
   */
  get logOutMenuItem(): Locator {
    return this.page
      .locator('app-user-profile-dropdown-menu a, app-user-profile-dropdown-menu li')
      .filter({ hasText: data.texts.logOut })
      .first();
  }

  /**
   * Находит тултип подсказки переключения порталов (9dot).
   * @returns Локатор тултипа.
   */
  get switchModeTip(): Locator {
    return this.page.locator('app-switch-portal app-switch-portal-tip app-hint-popover');
  }

  /**
   * Находит кнопку "Got it!" подсказки переключения порталов.
   * @returns Локатор кнопки.
   */
  get switchModeTipGotItButton(): Locator {
    return this.switchModeTip.locator('app-button').filter({ hasText: data.texts.gotIt });
  }

  /**
   * Находит тултип подсказки активации гостевого техника.
   * @returns Локатор тултипа.
   */
  get activationTip(): Locator {
    return this.page.locator('app-inactive-account-tip app-hint-popover');
  }

  /**
   * Находит пункт "Login info" меню пользователя.
   * @returns Локатор пункта меню.
   */
  get loginInfoMenuItem(): Locator {
    return this.page
      .locator('li.menu-list-item a')
      .filter({ hasText: data.texts.loginInfoMenuItem });
  }

  /**
   * Находит поле "Name" экрана "Login Information".
   * @returns Локатор поля.
   */
  get nameField(): Locator {
    return this.page.locator('app-textarea.name-field');
  }

  /**
   * Находит текст поля "Name" в режиме просмотра.
   * @returns Локатор текста.
   */
  get namePreview(): Locator {
    return this.nameField.locator('p.textarea__content__field__field-item_text_preview');
  }

  /**
   * Находит карандаш поля "Name".
   * @returns Локатор значка.
   */
  get namePencil(): Locator {
    return this.nameField.locator('img.textarea__content__controls-img');
  }

  /**
   * Находит поле ввода имени.
   * @returns Локатор поля ввода.
   */
  get nameInput(): Locator {
    return this.nameField.locator('input');
  }

  /**
   * Находит галочку подтверждения имени.
   * @returns Локатор кнопки.
   */
  get nameConfirmButton(): Locator {
    return this.nameField.locator('.textarea__content__field__actions__button-ok');
  }

  /**
   * Перебирает адреса кейса (повтор, -N) и оставляет авторизованным первый пригодный: подтверждённый
   * логин без аккаунтов техника и флит-менеджера (свободный регистрируется, неподтверждённый подтверждается).
   * @returns Email кейса, под которым выполнен вход.
   */
  async selectCaseEmail(): Promise<string> {
    const info = test.info();
    const repeat = info.repeatEachIndex + info.retry * 100;
    for (let attempt = 1; attempt <= data.maxEmailAttempts; attempt++) {
      const email = data.buildEmail(repeat, attempt);
      this.email = email;
      let code = await this.submitLogin(email);
      if (code === data.loginCodes.unknownEmail) {
        await this.registerEmail(email);
        code = await this.submitLogin(email);
      }
      if (code === data.loginCodes.unconfirmed) {
        await this.confirmEmail(email);
        code = await this.submitLogin(email);
      }
      const roles = code === data.loginCodes.ok ? await this.readAccountRoles() : [];
      const skipReason =
        code !== data.loginCodes.ok
          ? `код входа ${code}`
          : roles.some(
                (role) => role === data.roles.technician || role.startsWith(data.roles.fleetPrefix),
              )
            ? `уже есть аккаунты ${roles.join(', ')}`
            : '';
      if (!skipReason) return email;
      test.info().annotations.push({
        type: 'prep',
        description: `Адрес кейса №${attempt} пропущен: ${skipReason}`,
      });
    }
    throw new Error(`Нет пригодного адреса кейса среди ${data.maxEmailAttempts} вариантов`);
  }

  /**
   * Открывает форму входа без сессии, вводит Email и пароль, нажимает "Log in" и читает код ответа
   * на запрос входа, который отправило приложение. При успешном входе дожидается перехода в /wp/.
   * @param email Проверяемый Email.
   * @returns Код ошибки из тела ответа POST /api/account/login либо OK.
   */
  async submitLogin(email: string): Promise<string> {
    await this.page.context().clearCookies();
    await this.openRoute(data.routes.login);
    await this.fill(this.emailInput, email, { sensitive: true });
    await this.fill(this.passwordInput, data.readEnv('TEST_PASSWORD'), { sensitive: true });
    await this.checkValue(this.emailInput, email);
    await this.waitForClickDelay();
    const response = this.waitForResponse(this.page, (r: Response) =>
      this.isRequest(r, data.appRequests.login),
    );
    await this.click(this.logInSubmitButton);
    const code = await this.readLoginCode(await response);
    if (code === data.loginCodes.ok) await this.waitForRoute(data.routes.portal);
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
   * Ждёт задержку app-button после отрисовки: клик раньше 300 мс после появления кнопки теряется.
   */
  async waitForRenderDelay(): Promise<void> {
    await test.step(`Дождаться задержки кнопки после отрисовки [мс=${data.buttonClickDelayMs}]`, async () => {
      const shownAt = await this.page.evaluate(() => performance.now());
      await this.page.waitForFunction(
        (since) => performance.now() >= since,
        shownAt + data.buttonClickDelayMs,
      );
    });
  }

  /**
   * Читает код ошибки из ответа входа, отправленного приложением.
   * @param response Ответ POST /api/account/login.
   * @returns Поле error тела либо OK для успешного входа.
   */
  async readLoginCode(response: Response): Promise<string> {
    if (response.ok()) return data.loginCodes.ok;
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    return body.error ?? `HTTP ${response.status()}`;
  }

  /**
   * Проверяет, что ответ относится к заданному запросу приложения.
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
   * Открывает страницу стенда; если навигацию прервал переход самого приложения (net::ERR_ABORTED,
   * например редирект после подтверждения логина или выхода), открывает страницу повторно.
   * @param path Путь страницы или полный адрес.
   */
  async openRoute(path: string): Promise<void> {
    for (let attempt = 1; ; attempt++) {
      try {
        await test.step(`Открыть страницу стенда [путь=${new URL(path, this.standUrl).pathname}]`, async () => {
          await this.page.goto(new URL(path, this.standUrl).href, {
            timeout: data.pageLoadTimeoutMs,
          });
        });
        return;
      } catch (error) {
        if (attempt >= data.navigationAttempts || !String(error).includes('ERR_ABORTED'))
          throw error;
        test.info().annotations.push({
          type: 'prep',
          description: `Навигация прервана стендом (попытка ${attempt}), повтор`,
        });
      }
    }
  }

  /**
   * Дожидается адреса страницы, начинающегося с пути.
   * @param path Начало пути страницы.
   */
  async waitForRoute(path: string): Promise<void> {
    await test.step(`Дождаться страницы стенда [путь=${path}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(path), {
        timeout: data.pageLoadTimeoutMs,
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
    await this.fill(this.emailInput, email, { sensitive: true });
    await this.fill(this.passwordInput, data.readEnv('TEST_PASSWORD'), { sensitive: true });
    await this.fill(this.confirmPasswordInput, data.readEnv('TEST_PASSWORD'), { sensitive: true });
    await this.click(this.proceedButton);
    await this.confirmLegalDocument();
    await this.waitFor(this.privacyTitle);
    const signUpResponse = this.waitForResponse(this.page, (r: Response) =>
      this.isRequest(r, data.appRequests.signUp),
    );
    await this.confirmLegalDocument();
    await this.checkEqual((await signUpResponse).ok(), true, 'Успешность POST /api/account/signUp');
    await this.waitFor(this.checkEmailTitle);
  }

  /** Прокручивает открытый юридический документ до конца и нажимает ставшую доступной "Accept". */
  async confirmLegalDocument(): Promise<void> {
    await this.waitFor(this.renderedLegalDocumentFrame);
    await this.scrollToBottom(this.legalDocumentContent);
    await this.click(this.acceptButton);
  }

  /**
   * Ждёт письмо "Confirm your EZ LYNK login" на Email кейса и открывает ссылку "Confirm login".
   * @param email Зарегистрированный неподтверждённый Email.
   */
  async confirmEmail(email: string): Promise<void> {
    this.mailRecipients.add(email);
    const message = await this.waitForConfirmMail(email);
    const confirmResponse = this.waitForResponse(this.page, (r: Response) =>
      new URL(r.url()).pathname.toLowerCase().startsWith(data.appRequests.confirm.path),
    );
    await this.openRoute(this.readConfirmUrl(message));
    await this.checkEqual(
      (await confirmResponse).ok(),
      true,
      `Успешность запроса подтверждения ${data.appRequests.confirm.path}`,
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
      if (!URL.canParse(href, this.standUrl)) continue;
      links.push(new URL(href, this.standUrl).host);
      // Ссылка кнопки может идти через переадресацию службы рассылки, поэтому берётся по тексту кнопки.
      if (data.mail.button.test((match[3] ?? '').replace(/<[^>]*>/g, ' ')))
        return new URL(href, this.standUrl).href;
    }
    throw new Error(
      `В письме "${data.mail.subject}" нет ссылки "Confirm login" (ссылки: ${links.join(', ') || 'нет'})`,
    );
  }

  /**
   * Читает алиасы ролей всех аккаунтов пользователя через UI: заново открывает текущую страницу портала
   * (вне /wp/ — портал) и берёт роли из ответа GET operation/info, который отправило само приложение.
   * @returns Алиасы ролей аккаунтов.
   */
  async readAccountRoles(): Promise<string[]> {
    return test.step(`Прочитать аккаунты пользователя [ответ=${data.appRequests.info.path}]`, async () => {
      let lastError: unknown;
      for (let attempt = 1; attempt <= data.navigationAttempts; attempt++) {
        const current = new URL(this.page.url(), this.standUrl);
        const target = current.pathname.startsWith(data.routes.portal)
          ? current.href
          : new URL(data.routes.portal, this.standUrl).href;
        try {
          // Ждать ответ только после ухода со старой страницы: тело её запроса теряется при переходе.
          await this.page.goto(target, { waitUntil: 'commit', timeout: data.pageLoadTimeoutMs });
          const response = await this.page.waitForResponse(
            (r: Response) => this.isRequest(r, data.appRequests.info),
            { timeout: data.pageLoadTimeoutMs },
          );
          if (!response.ok())
            throw new Error(`GET ${data.appRequests.info.path}: HTTP ${response.status()}`);
          const info = (await response.json()) as OperationInfo;
          await this.page.waitForLoadState('load', { timeout: data.pageLoadTimeoutMs });
          return (info.realms ?? []).flatMap((realm) =>
            (realm.userAccounts ?? []).map((account) => account.roleRealm?.alias ?? ''),
          );
        } catch (error) {
          lastError = error;
        }
      }
      throw new Error(`Аккаунты пользователя не прочитаны: ${String(lastError)}`);
    });
  }

  /**
   * Проверяет наличие аккаунта с ролью у пользователя с настроенными повторами.
   * @param role Алиас роли аккаунта.
   */
  checkAccountRole(role: string): Promise<void> {
    return this.verify(
      `Проверить аккаунт пользователя [роль=${role}, ответ=${data.appRequests.info.path}]`,
      async () => {
        const roles = await this.readAccountRoles();
        expect(roles, `Роли аккаунтов пользователя: ${roles.join(', ')}`).toContain(role);
      },
    );
  }

  /**
   * Нажимает "Access now" в блоке TECHNICIAN после загрузки пользователя и дожидается портала.
   */
  async openTechnicianPortal(): Promise<void> {
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitFor(this.storeLinks.first());
    await this.click(this.technicianAccessNowButton);
    await test.step(`Дождаться портала [путь=${data.routes.portal}]`, async () => {
      // После "Access now" стенд перезагружает "/" и только потом открывает путь /wp/, отличный от выбора портала.
      await this.page.waitForURL(
        (url) =>
          url.pathname.startsWith(data.routes.portal) &&
          !url.pathname.startsWith(data.routes.onboarding),
        { timeout: data.pageLoadTimeoutMs, waitUntil: 'commit' },
      );
      await this.userMenuHeader.waitFor({ timeout: data.pageLoadTimeoutMs });
    });
  }

  /** Выходит из аккаунта через меню пользователя портала и дожидается страницы входа. */
  async logOut(): Promise<void> {
    await this.click(this.userMenuHeader);
    await this.click(this.logOutMenuItem);
    await this.waitForRoute(data.routes.login);
  }

  /**
   * Preconditions: новый подтверждённый логин → "Access now" в TECHNICIAN (гостевой техник) →
   * "Got it!" подсказки 9dot → имя логина в "Login Information" → выход из аккаунта.
   * @returns Email гостевого техника кейса.
   */
  async prepareNamedGuest(): Promise<string> {
    this.email = await this.selectCaseEmail();
    if (new URL(this.page.url()).pathname.startsWith(data.routes.onboarding))
      await this.openTechnicianPortal();
    await this.checkAccountRole(data.roles.guest);
    await this.switchModeTip.or(this.activationTip).first().waitFor({
      timeout: data.pageLoadTimeoutMs,
    });
    if (await this.switchModeTip.isVisible()) {
      // Подсказка 9dot у нового логина закрывает правый верхний угол с меню пользователя.
      await this.waitForRenderDelay();
      await this.click(this.switchModeTipGotItButton);
      await this.waitFor(this.switchModeTip, 'hidden');
    }
    await this.saveLoginName(data.guestName);
    const roles = await this.readAccountRoles();
    if (roles.some((role) => role.startsWith(data.roles.fleetPrefix)))
      throw new Error(`У гостевого техника кейса есть аккаунт флит-менеджера: ${roles.join(', ')}`);
    test
      .info()
      .annotations.push({ type: 'prep', description: `Аккаунты логина: ${roles.join(', ')}` });
    await this.logOut();
    return this.email;
  }

  /**
   * Открывает "Login Information" из меню пользователя и сохраняет полное имя логина карандашом,
   * вводом и галочкой; дожидается ответа на запрос сохранения, который отправило приложение.
   * @param name Полное имя логина.
   */
  async saveLoginName(name: string): Promise<void> {
    await this.click(this.userMenuHeader);
    await this.click(this.loginInfoMenuItem);
    await this.waitForRoute(data.routes.loginInfo);
    await this.waitFor(this.namePreview);
    await this.click(this.namePencil);
    await this.fill(this.nameInput, name);
    const saved = this.page.waitForResponse(
      (response: Response) =>
        new URL(response.url()).pathname === data.api.saveUser &&
        response.request().method() === 'POST',
      { timeout: data.pageLoadTimeoutMs },
    );
    await this.click(this.nameConfirmButton);
    await test.step(`Дождаться сохранения имени [запрос=${data.api.saveUser}]`, async () => {
      const response = await saved;
      if (!response.ok()) throw new Error(`Сохранение имени логина: HTTP ${response.status()}`);
      await this.nameInput.waitFor({ state: 'hidden', timeout: data.pageLoadTimeoutMs });
    });
    await this.checkText(this.namePreview, name);
  }

  /** Cleanup: удаляет из ящика письма подтверждения логина кейса; сбой IMAP пишется в аннотации. */
  async cleanCase(): Promise<void> {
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
}
