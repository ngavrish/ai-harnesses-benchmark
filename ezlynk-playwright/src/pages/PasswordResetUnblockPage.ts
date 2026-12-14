import { expect, request, test, type Browser, type Locator, type Page } from '@playwright/test';
import type { MailMessage } from '../api/ImapInbox.w2.js';
import { LoginApiClient, LoginApiError } from '../api/LoginApiClient.js';
import { PASSWORD_RESET_UNBLOCK as data } from '../testdata/passwordResetUnblock.js';
import { LoginUnblockPage } from './LoginUnblockPage.w7.js';

type PasswordResetUnblockFixtures = Parameters<
  Parameters<typeof import('../testdata/passwordResetUnblockFixtures.js').test>[2]
>[0];

/**
 * Сброс пароля заблокированного логина (AA-900078-001).
 * Preconditions (база LoginUnblockPage): подтверждённый техник кейса выбрал портал техника, вышел и
 * заблокирован десятью неверными паролями, статус в админке — "Blocked"; открыта страница "LOG IN TO EZ LYNK".
 * Сценарий: "Forgot your password?" → "Send" → письмо "Reset Password" → "here" → новый пароль → "Reset",
 * статус "Active" в админке и вход с новым паролем на "Customers".
 * Cleanup: выход, возврат TEST_PASSWORD тем же путём сброса, удаление писем кейса.
 */
export class PasswordResetUnblockPage extends LoginUnblockPage {
  /** Последнее новое письмо "Reset Password" на Email кейса. */
  resetMail: MailMessage | undefined;

  /** Вкладка с отрисованным письмом. */
  mailPage: Page | undefined;

  /** Вкладка, открытая ссылкой "here". */
  resetPage: Page | undefined;

  /** Пароль логина мог смениться: Cleanup должен вернуть TEST_PASSWORD. */
  passwordChanged = false;

  /** Ключи "папка:uid" писем "Reset Password", известных до последнего нажатия "Send". */
  private readonly knownResetMailKeys = new Set<string>();

  /**
   * Метка адреса кейса.
   * @returns Метка без "+".
   */
  override get emailTag(): string {
    return 'aa900078';
  }

  /**
   * Данные формы "Fill in to complete the registration" из Preconditions кейса.
   * @returns "Name displayed" и "Contact phone".
   */
  override get technician(): { name: string; phone: string } {
    return data.technician;
  }

  /**
   * Неверный пароль Preconditions кейса.
   * @returns Неверный пароль.
   */
  override get wrongPassword(): string {
    return data.wrongPassword;
  }

  /**
   * Находит ссылку "Forgot your password?" страницы "LOG IN TO EZ LYNK".
   * @returns Локатор ссылки.
   */
  get forgotPasswordLink(): Locator {
    return this.page.locator('a').filter({ hasText: data.texts.forgotLink });
  }

  /**
   * Находит поле Email страницы "Forgot your password?" (вкладка Email, "Enter your email").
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
    return this.readResetForm().locator('.public-content__header-text');
  }

  /**
   * Находит поле "Enter password" формы нового пароля.
   * @returns Локатор поля.
   */
  get enterPasswordInput(): Locator {
    return this.readResetForm().getByRole('textbox', {
      name: data.texts.enterPassword,
      exact: true,
    });
  }

  /**
   * Находит поле "Confirm password" формы нового пароля.
   * @returns Локатор поля.
   */
  get confirmPasswordInput(): Locator {
    return this.readResetForm().getByRole('textbox', {
      name: data.texts.confirmPassword,
      exact: true,
    });
  }

  /**
   * Находит кнопку "Reset" формы нового пароля.
   * @returns Локатор кнопки.
   */
  get resetButton(): Locator {
    return this.readResetForm().locator('app-button').filter({ hasText: data.texts.reset });
  }

  /**
   * Строит Email кейса: метка aa900078, номер повтора теста и запасной суффикс, метка прогона.
   * @param suffix Номер адреса (1 — без номера).
   * @returns Email кейса.
   */
  override buildEmail(suffix: number): string {
    return data.buildEmail(test.info().repeatEachIndex, suffix);
  }

  /**
   * Дожидается отрисовки юридического документа регистрации (iframe на стенде грузится дольше
   * стандартного ожидания), затем прокручивает его и нажимает "Accept".
   */
  override async submitLegalDocument(): Promise<void> {
    await test.step(`Дождаться юридического документа [ожидание_мс=${data.pageTimeoutMs}]`, async () => {
      await this.renderedLegalDocumentFrame.waitFor({ timeout: data.pageTimeoutMs });
    });
    await super.submitLegalDocument();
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
   * Возвращает вкладку формы нового пароля, открытую ссылкой "here".
   * @returns Вкладка формы.
   */
  readResetForm(): Page {
    return this.readOpenedPage(this.resetPage, 'форма нового пароля');
  }

  /**
   * Preconditions: заблокированный логин кейса (статус "Blocked") и стартовая страница "LOG IN TO EZ LYNK".
   * @param browser Браузер для отдельного профиля администратора.
   */
  async prepareResetCase(browser: Browser): Promise<void> {
    await this.prepareUnblockCase(browser);
    await this.openLoginPage();
  }

  /**
   * Шаги 1–3: "Forgot your password?", Email кейса, "Send"; дожидается страницы после отправки
   * и нового письма "Reset Password" (итог фиксирует проверка 3.1).
   */
  async requestResetMail(): Promise<void> {
    await this.click(this.forgotPasswordLink);
    await test.step(`Дождаться страницы восстановления [путь=${data.routes.forgotPassword}]`, async () => {
      await this.page.waitForURL((url) => url.pathname === data.routes.forgotPassword, {
        timeout: data.pageTimeoutMs,
      });
    });
    await this.fill(this.forgotEmailInput, this.caseEmail, { sensitive: true });
    await this.checkValue(this.forgotEmailInput, this.caseEmail);
    await this.rememberResetMails();
    await this.waitForClickDelay();
    const response = this.waitForResponse(this.page, (r) => r.url().includes(data.api.forgot));
    await this.click(this.sendButton);
    await response;
    await test.step(`Дождаться страницы подтверждения [путь=${data.routes.forgotConfirmation}]`, async () => {
      await this.page
        .waitForURL(data.routes.forgotConfirmation, { timeout: data.pageTimeoutMs })
        .catch(() => undefined);
    });
    this.resetMail = await this.waitForNewResetMail();
  }

  /**
   * Ищет письма "Reset Password", адресованные Email кейса.
   * @returns Найденные письма.
   */
  findResetMails(): Promise<MailMessage[]> {
    return this.inbox.findMails(this.getMailFilter(this.caseEmail, data.texts.resetMailSubject));
  }

  /** Запоминает письма "Reset Password", пришедшие до нажатия "Send". */
  async rememberResetMails(): Promise<void> {
    await test.step(`Запомнить старые письма в ящике [тема=${data.texts.resetMailSubject}]`, async () => {
      await expect(async () => {
        for (const mail of await this.findResetMails())
          this.knownResetMailKeys.add(`${mail.folder}:${mail.uid}`);
      }).toPass({ timeout: data.pageTimeoutMs });
    });
  }

  /**
   * Опрашивает ящик, пока не придёт новое письмо "Reset Password" (ошибки IMAP повторяются).
   * @returns Последнее новое письмо или undefined, если письмо не пришло.
   */
  waitForNewResetMail(): Promise<MailMessage | undefined> {
    return test.step(`Дождаться письма в ящике [тема=${data.texts.resetMailSubject}, ожидание_мс=${data.mailWaitMs}]`, async () => {
      let mails: MailMessage[] = [];
      let lastError = '';
      await expect
        .poll(
          async () => {
            try {
              mails = (await this.findResetMails()).filter(
                (mail) => !this.knownResetMailKeys.has(`${mail.folder}:${mail.uid}`),
              );
            } catch (error) {
              lastError = String(error);
            }
            return mails.length;
          },
          { timeout: data.mailWaitMs, intervals: [data.mailPollIntervalMs] },
        )
        .toBeGreaterThan(0)
        .catch(async () => {
          // Отсутствие письма фиксирует проверка 3.1; здесь сохраняем ошибку IMAP.
          if (lastError) await test.info().attach('IMAP error', { body: lastError });
        });
      return [...mails].sort((a, b) => b.uid - a.uid)[0];
    });
  }

  /** Шаги 4–5: отрисовывает письмо "Reset Password" во вкладке и нажимает ссылку "here". */
  async openResetForm(): Promise<void> {
    await this.closeMailTabs();
    const html = this.resetMail?.html;
    if (!html) throw new Error(`Письмо "${data.texts.resetMailSubject}" не получено или без HTML`);
    await test.step(`Открыть письмо во вкладке [тема=${data.texts.resetMailSubject}]`, async () => {
      this.mailPage = await this.page.context().newPage();
      await this.mailPage.setContent(html, { waitUntil: 'domcontentloaded' });
    });
    const mailPage = this.readOpenedPage(this.mailPage, 'письмо');
    const opensNewTab = (await this.hereLink.getAttribute('target')) === '_blank';
    const popup = opensNewTab ? mailPage.context().waitForEvent('page') : undefined;
    await this.click(this.hereLink);
    this.resetPage = popup ? await popup : mailPage;
    // Ссылка может идти через переадресацию службы рассылки: дождаться формы стенда.
    await this.resetHeader.waitFor({ timeout: data.pageTimeoutMs });
  }

  /** Закрывает вкладки письма и формы, открытые раньше. */
  async closeMailTabs(): Promise<void> {
    for (const tab of new Set([this.resetPage, this.mailPage]))
      if (tab && !tab.isClosed()) await tab.close();
    this.resetPage = undefined;
    this.mailPage = undefined;
  }

  /**
   * Строит шаблон заголовка "Reset password for <Email>" с экранированным Email.
   * @param email Email пользователя.
   * @returns Шаблон всего текста заголовка.
   */
  buildHeaderPattern(email: string): RegExp {
    const prefix = this.formatLiteralPattern(data.texts.headerPrefix);
    return new RegExp(`^\\s*${prefix}\\s+${this.formatLiteralPattern(email)}\\s*$`);
  }

  /**
   * Экранирует служебные символы регулярного выражения в тексте.
   * @param text Исходный текст.
   * @returns Фрагмент шаблона, совпадающий с текстом буквально.
   */
  formatLiteralPattern(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /**
   * Шаги 6–8: вводит пароль в "Enter password" и "Confirm password" и нажимает "Reset".
   * @param password Новый пароль.
   */
  async submitNewPassword(password: string): Promise<void> {
    const form = this.readResetForm();
    await this.fill(this.enterPasswordInput, password, { sensitive: true });
    await this.fill(this.confirmPasswordInput, password, { sensitive: true });
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      await form.waitForFunction((ms) => performance.now() >= ms, data.buttonClickDelayMs);
    });
    const response = this.waitForResponse(form, (r) => {
      const url = new URL(r.url());
      return url.pathname === data.api.reset && r.request().method() === 'POST';
    });
    // Пароль может смениться с момента отправки: Cleanup вернёт его даже при сбое ожидания ответа.
    this.passwordChanged = true;
    await this.click(this.resetButton);
    await response;
  }

  /**
   * Выполняет вход Email кейса через API в отдельном HTTP-контексте, не затрагивая браузер теста.
   * @param password Пароль входа.
   * @returns Код ошибки ответа POST /api/account/login либо "ok".
   */
  readLoginCode(password: string): Promise<string> {
    return test.step(`Выполнить вход в отдельном контексте [запрос=${data.api.login}]`, async () => {
      const context = await request.newContext();
      try {
        const response = await new LoginApiClient(context, data.readEnv('WEB_BASE_URL')).submit({
          email: this.caseEmail,
          password,
        });
        if (response.ok()) return data.loginOk;
        return LoginApiError.parse(await response.json()).error;
      } finally {
        await context.dispose();
      }
    });
  }

  /**
   * Cleanup-часть: "Forgot your password?" → "Send" → письмо "Reset Password" → "here" → TEST_PASSWORD → "Reset";
   * затем проверяет вход с исходным паролем.
   */
  async restorePassword(): Promise<void> {
    await this.openLoginPage();
    await this.requestResetMail();
    await this.openResetForm();
    const password = data.readEnv('TEST_PASSWORD');
    await this.submitNewPassword(password);
    await expect
      .poll(() => this.readLoginCode(password), { timeout: data.pageTimeoutMs })
      .toBe(data.loginOk);
    this.passwordChanged = false;
  }

  /** Cleanup: выход, возврат исходного пароля, закрытие вкладок, удаление писем кейса и профиля админа. */
  async cleanUpResetCase(): Promise<void> {
    try {
      if (await this.userMenuHeader.isVisible()) await this.logOutThroughUserMenu();
      if (this.passwordChanged && this.caseEmail)
        await test.step(`Выполнить возврат исходного пароля [запрос=${data.api.reset}]`, () =>
          this.restorePassword());
    } finally {
      await this.closeMailTabs();
      if (this.caseEmail)
        await test.step(`Очистить ящик от писем сброса пароля [тема=${data.texts.resetMailSubject}]`, async () => {
          // Сбой IMAP при уборке не должен скрывать результат теста: адрес кейса уникален для прогона.
          await expect(async () => {
            await this.inbox.deleteMails(await this.findResetMails());
          })
            .toPass({ timeout: data.cleanupTimeoutMs })
            .catch((error: unknown) => {
              test.info().annotations.push({
                type: 'cleanup-warning',
                description: `Письма "${data.texts.resetMailSubject}" не удалены: ${String(error)}`,
              });
            });
        });
      // Профиль администратора закрывается в finally базового Cleanup; сбой IMAP фиксируется аннотацией.
      await this.cleanUpUnblockCase().catch((error: unknown) => {
        test.info().annotations.push({
          type: 'cleanup-warning',
          description: `Письма о блокировке и подтверждения не удалены: ${String(error)}`,
        });
      });
    }
  }

  /**
   * Сценарий AA-900078-001: заблокированный техник сбрасывает пароль по письму "Reset Password",
   * статус логина меняется с "Blocked" на "Active", вход с новым паролем открывает "Customers".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkPasswordResetUnblock({
    passwordResetUnblockPage: reset,
    expectedResult,
  }: PasswordResetUnblockFixtures): Promise<void> {
    const newPassword = data.readEnv('TEST_PASSWORD_NEW');
    await reset.checkPattern(
      await reset.readAdminStatus(),
      data.texts.blocked,
      'Статус логина в админке до сброса пароля',
      data.expected.passwordActive,
    );

    // Шаги 1–3: "Forgot your password?", Email кейса, "Send".
    await reset.requestResetMail();
    await reset.checkTitle(
      reset.page,
      data.texts.forgotConfirmationTitle,
      'Страница после нажатия "Send"',
      data.expected.forgotConfirmation,
    );
    await reset.checkEqual(
      reset.resetMail?.subject,
      data.texts.resetMailSubject,
      'Тема нового письма на Email кейса',
      data.expected.forgotConfirmation,
    );

    // Шаги 4–5: письмо "Reset Password" и ссылка "here".
    await reset.openResetForm();
    await reset.checkText(
      reset.resetHeader,
      reset.buildHeaderPattern(reset.caseEmail),
      data.expected.resetHeader,
    );

    // Шаги 6–8: новый пароль в "Enter password" и "Confirm password", "Reset".
    await reset.submitNewPassword(newPassword);
    await reset.checkTitle(
      reset.readResetForm(),
      data.texts.resetPageTitle,
      'Страница после нажатия "Reset"',
      data.expected.resetPage,
    );
    await reset.checkPattern(
      await reset.waitForActiveStatus(),
      data.texts.active,
      'Статус логина в админке после сброса пароля',
      data.expected.passwordActive,
    );
    await reset.checkEqual(
      await reset.readLoginCode(newPassword),
      data.loginOk,
      'Код входа с новым паролем',
      data.expected.passwordActive,
    );

    // Шаги 9–12: страница "LOG IN TO EZ LYNK", Email, новый пароль, "Log in".
    await reset.openLoginPage();
    await reset.fill(reset.loginEmailInput, reset.caseEmail, { sensitive: true });
    await reset.fill(reset.loginPasswordInput, newPassword, { sensitive: true });
    await reset.submitRelogin();
    await reset.checkEqual(
      await reset.readSessionActive(),
      true,
      'Аутентифицированная сессия логина кейса',
      data.expected.session,
    );
    await reset.checkUrl(reset.page, data.routes.customers, {}, data.expected.session);
    await reset.checkVisibility(reset.customersList, data.expected.session);
    await reset.checkText(reset.portalTitle, data.texts.technicianPortalTitle, expectedResult);
  }
}
