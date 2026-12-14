import { expect, test, type Browser, type Locator } from '@playwright/test';
import type { MailFilter, MailMessage } from '../api/ImapInbox.w2.js';
import { LOGIN_BLOCK as data, LOGIN_BLOCK_RUN as run } from '../testdata/loginBlock.w7.js';
import { LoginPage } from './LoginPage.js';
import { LoginUnblockPage } from './LoginUnblockPage.w7.js';

type LoginBlockFixtures = Parameters<
  Parameters<typeof import('../testdata/loginBlockFixtures.w7.js').test>[2]
>[0];

/**
 * Блокировка логина десятью неверными паролями (AA-900023-001).
 * Preconditions: подтверждённый логин кейса с аккаунтом техника и гостевым флит-менеджером, выход
 * (cookie очищены), открыта страница "LOG IN TO EZ LYNK"; профиль администратора — отдельный.
 * Сценарий: 10 неверных попыток, страница блокировки, статус "Blocked", письма пользователю и
 * администратору, повторные попытки с неверным и правильным паролем, вход другим логином (TECH_A).
 * Cleanup: выход TECH_A, "Unblock login" из последнего письма, удаление писем о блокировке.
 */
export class LoginBlockPage extends LoginUnblockPage {
  /** Ключи "папка:uid" писем пользователю, уже учтённых проверками. */
  private readonly knownUserMails = new Set<string>();

  /** Ключи "папка:uid" писем администратору, уже учтённых проверками. */
  private readonly knownAdminMails = new Set<string>();

  /** Логин кейса заблокирован тестом: Cleanup должен его разблокировать. */
  blocked = false;

  /**
   * Метка адреса кейса.
   * @returns Метка без "+".
   */
  override get emailTag(): string {
    return data.emailTag;
  }

  /**
   * Данные формы "Fill in to complete the registration" из Preconditions кейса.
   * @returns "Name displayed" и "Contact phone".
   */
  override get technician(): { name: string; phone: string } {
    return run.technician;
  }

  /**
   * Неверный пароль кейса.
   * @returns "Wrong900023!".
   */
  override get wrongPassword(): string {
    return data.wrongPassword;
  }

  /**
   * Находит компонент ошибки поля "Email" (иконка (!) и тултип).
   * @returns Компонент ошибки поля.
   */
  get emailFieldError() {
    return new LoginPage(this.page, new URL(data.routes.login, data.credentials.baseUrl).href)
      .emailError;
  }

  /**
   * Находит страницу выбора портала.
   * @returns Локатор компонента.
   */
  get modeSelector(): Locator {
    return this.page.locator(run.modeSelector);
  }

  /**
   * Находит кнопку "Log out" страницы выбора портала.
   * @returns Локатор кнопки.
   */
  get chooserLogOutButton(): Locator {
    return this.modeSelector.locator('app-button-icon').filter({ hasText: run.chooserLogOut });
  }

  /**
   * Строит Email кейса: метка aa900023, номер повтора теста, запасной суффикс и метка прогона.
   * @param suffix Номер адреса (1 — без номера).
   * @returns Email кейса.
   */
  override buildEmail(suffix: number): string {
    return run.buildEmail(test.info().repeatEachIndex, suffix);
  }

  /**
   * Дожидается отрисовки юридического документа регистрации (iframe на стенде грузится долго),
   * затем прокручивает его и нажимает "Accept".
   */
  override async submitLegalDocument(): Promise<void> {
    await test.step(`Дождаться юридического документа [ожидание_мс=${data.pageTimeoutMs}]`, async () => {
      await this.renderedLegalDocumentFrame.waitFor({ timeout: data.pageTimeoutMs });
    });
    await super.submitLegalDocument();
  }

  /**
   * Preconditions: логин кейса с аккаунтами техника и гостевого флит-менеджера, выход, профиль
   * администратора и страница "LOG IN TO EZ LYNK".
   * @param browser Браузер для отдельного профиля администратора.
   */
  async prepareBlockCase(browser: Browser): Promise<void> {
    this.caseEmail = await this.selectCaseEmail();
    await this.prepareAccounts(this.caseEmail);
    await this.deleteBlockMails(this.caseEmail);
    await this.openAdminProfile(browser);
    await this.rememberMails(this.getUserMailFilter(this.caseEmail), this.knownUserMails);
    await this.rememberMails(this.getAdminMailFilter(this.caseEmail), this.knownAdminMails);
    await this.openLoginPage();
  }

  /**
   * Запоминает письма по фильтру, чтобы следующие проверки учитывали только новые.
   * @param filter Условия поиска.
   * @param known Набор ключей "папка:uid".
   */
  async rememberMails(filter: MailFilter, known: Set<string>): Promise<void> {
    await test.step(`Запомнить письма в ящике [тема=${this.formatSubject(filter)}]`, async () => {
      await expect(async () => {
        for (const mail of await this.inbox.findMails(filter)) known.add(this.formatMailKey(mail));
      }).toPass({ timeout: data.cleanupTimeoutMs });
    });
  }

  /**
   * Ключ письма в ящике.
   * @param mail Письмо.
   * @returns Строка "папка:uid".
   */
  formatMailKey(mail: MailMessage): string {
    return `${mail.folder}:${mail.uid}`;
  }

  /**
   * Тема фильтра для названий шагов (Email кейса заменён на <Email>).
   * @param filter Условия поиска.
   * @returns Тема без адреса.
   */
  formatSubject(filter: MailFilter): string {
    return (filter.subject ?? '').replace(this.caseEmail, '<Email>');
  }

  /**
   * Опрашивает ящик, пока новых писем по фильтру не станет не меньше заданного числа; найденные
   * письма помечаются учтёнными. Недостаток писем фиксирует проверка ожидаемого результата.
   * @param filter Условия поиска.
   * @param known Ключи уже учтённых писем.
   * @param minimum Нужное число новых писем.
   * @returns Новые письма, последние первыми.
   */
  waitForNewMails(filter: MailFilter, known: Set<string>, minimum: number): Promise<MailMessage[]> {
    return test.step(`Дождаться новых писем в ящике [тема=${this.formatSubject(filter)}, минимум=${minimum}]`, async () => {
      let mails: MailMessage[] = [];
      let lastError = '';
      await expect
        .poll(
          async () => {
            try {
              mails = (await this.inbox.findMails(filter)).filter(
                (mail) => !known.has(this.formatMailKey(mail)),
              );
            } catch (error) {
              lastError = String(error);
            }
            return mails.length;
          },
          { timeout: data.mailWaitMs, intervals: [data.mailPollIntervalMs] },
        )
        .toBeGreaterThanOrEqual(minimum)
        .catch(async () => {
          if (lastError) await test.info().attach('IMAP error', { body: lastError });
        });
      for (const mail of mails) known.add(this.formatMailKey(mail));
      return [...mails].sort((a, b) => b.uid - a.uid);
    });
  }

  /**
   * Ждёт новые письма "Your login is temporarily blocked" на Email кейса.
   * @param minimum Нужное число новых писем.
   * @returns Новые письма, последние первыми.
   */
  waitForUserMails(minimum: number): Promise<MailMessage[]> {
    return this.waitForNewMails(
      this.getUserMailFilter(this.caseEmail),
      this.knownUserMails,
      minimum,
    );
  }

  /**
   * Ждёт новые письма администратору с темой "<Email> login is temporarily blocked".
   * @param minimum Нужное число новых писем.
   * @returns Новые письма, последние первыми.
   */
  waitForAdminMails(minimum: number): Promise<MailMessage[]> {
    return this.waitForNewMails(
      this.getAdminMailFilter(this.caseEmail),
      this.knownAdminMails,
      minimum,
    );
  }

  /**
   * Шаги 1–3 (и их повторы): открывает страницу входа, вводит Email и пароль и нажимает "Log in".
   * @param email Email логина.
   * @param password Пароль.
   */
  async submitLoginAttempt(email: string, password: string): Promise<void> {
    await this.openLoginPage();
    await this.fill(this.loginEmailInput, email, { sensitive: true });
    await this.fill(this.loginPasswordInput, password, { sensitive: true });
    await this.waitForClickDelay();
    const response = this.waitForResponse(this.page, (r) => r.url().includes(data.api.login));
    await this.click(this.logInButton);
    await response;
  }

  /**
   * Попытка входа логином кейса; после десятой неверной попытки логин считается заблокированным.
   * @param password Пароль.
   */
  async submitCaseAttempt(password: string): Promise<void> {
    this.blocked = true;
    await this.submitLoginAttempt(this.caseEmail, password);
  }

  /**
   * Ждёт страницу "Your login is temporarily blocked" (итог фиксирует проверка пункта).
   */
  async waitForLockedPage(): Promise<void> {
    await test.step(`Дождаться страницы блокировки [путь=${data.routes.locked}]`, async () => {
      await this.page
        .waitForURL(data.routes.locked, { timeout: data.pageTimeoutMs })
        .catch(() => undefined);
    });
  }

  /**
   * Ждёт статус пользователя в админке по шаблону; итог фиксирует проверка пункта.
   * @param expected Ожидаемый статус.
   * @returns Последний прочитанный статус.
   */
  waitForAdminStatus(expected: RegExp): Promise<string> {
    return test.step(`Дождаться статуса пользователя в админке [ожидается=${expected}]`, async () => {
      let status = '';
      await expect
        .poll(
          async () => {
            status = await this.readAdminStatus();
            return expected.test(status);
          },
          { timeout: data.pageTimeoutMs, intervals: [data.mailPollIntervalMs] },
        )
        .toBe(true)
        .catch(() => undefined);
      return status;
    });
  }

  /**
   * Проверяет состояние заблокированного логина после попытки: страница блокировки, статус и сессия.
   * @param expectedResult Текст пункта Expected results.
   */
  async checkBlockedAttempt(expectedResult: string): Promise<void> {
    await this.waitForLockedPage();
    await this.checkText(this.pageHeader, data.lockedHeader, expectedResult);
    await this.checkPattern(
      await this.waitForAdminStatus(data.blockedStatus),
      data.blockedStatus,
      'Статус пользователя в админке',
      expectedResult,
    );
    await this.checkEqual(
      await this.readSessionActive(),
      false,
      'Аутентифицированная сессия логина кейса',
      expectedResult,
    );
  }

  /**
   * Проверяет, что в каждом письме пользователю есть кнопка "Unblock login".
   * @param mails Письма пользователю.
   * @param expectedResult Текст пункта Expected results.
   */
  async checkUnblockButtons(mails: MailMessage[], expectedResult: string): Promise<void> {
    for (const [index, mail] of mails.entries())
      await this.checkContains(
        this.readMailButtons(mail),
        data.mail.unblockButton,
        `Кнопки письма №${index + 1} "${data.mail.userSubject}"`,
        expectedResult,
      );
  }

  /**
   * Cleanup: выход TECH_A со страницы выбора портала, "Unblock login" из последнего письма о
   * блокировке, удаление писем о блокировке и подтверждения, закрытие профиля администратора.
   */
  async cleanUpBlockCase(): Promise<void> {
    try {
      if (await this.chooserLogOutButton.isVisible()) {
        await this.click(this.chooserLogOutButton);
        await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.login), {
          timeout: data.pageTimeoutMs,
        });
      }
      await this.page.context().clearCookies();
      if (this.blocked && this.caseEmail && !(await this.openUnblockLink(this.caseEmail)))
        throw new Error('Логин кейса не разблокирован кнопкой "Unblock login"');
    } catch (error) {
      test.info().annotations.push({ type: 'cleanup-warning', description: String(error) });
    }
    await this.cleanUpUnblockCase().catch((error: unknown) => {
      test.info().annotations.push({
        type: 'cleanup-warning',
        description: `Письма о блокировке и подтверждения не удалены: ${String(error)}`,
      });
    });
  }

  /**
   * Сценарий AA-900023-001: десять неверных паролей блокируют логин на 24 часа, запускают
   * повторяемые письма пользователю и администратору и не влияют на другие логины.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkLoginBlock({
    loginBlockPage: login,
    expectedResult,
  }: LoginBlockFixtures): Promise<void> {
    const { expected } = data;
    const error = login.emailFieldError;

    // Шаги 1–3: Email кейса, "Wrong900023!", "Log in".
    await login.submitCaseAttempt(data.wrongPassword);
    await login.checkVisibility(error.errorIconImage, expected.errorIcon);

    // Шаг 4: нажать иконку (!).
    await login.click(error.errorIconImage);
    await login.checkText(error.errorTipContent, data.errorTip, expected.errorTip);

    // Шаг 5: попытки 2–10.
    for (let attempt = 2; attempt <= data.failedAttempts; attempt++)
      await login.submitCaseAttempt(data.wrongPassword);
    await login.waitForLockedPage();
    await login.checkText(login.pageHeader, data.lockedHeader, expected.lockedPage);
    await login.checkPattern(
      await login.waitForAdminStatus(data.blockedStatus),
      data.blockedStatus,
      'Статус пользователя в админке после десятой попытки',
      expected.blockedStatus,
    );
    await login.checkEqual(
      await login.readSessionActive(),
      false,
      'Аутентифицированная сессия логина кейса (аккаунты техника и флит-менеджера)',
      expected.noSession,
    );

    // Шаг 6: письма пользователю.
    const userMails = await login.waitForUserMails(1);
    await login.checkMinimum(
      userMails.length,
      1,
      `Число писем "${data.mail.userSubject}" на Email кейса`,
      expected.userMail,
    );
    await login.checkContains(
      login.readMailButtons(userMails[0]),
      data.mail.unblockButton,
      `Кнопки письма "${data.mail.userSubject}"`,
      expected.unblockButton,
    );

    // Шаг 7: письма администратору.
    const adminMails = await login.waitForAdminMails(1);
    await login.checkMinimum(
      adminMails.length,
      1,
      `Число писем "<Email>${data.mail.adminSubjectSuffix}"`,
      expected.adminMail,
    );

    // Шаги 8–11: неверный пароль заблокированного логина.
    await login.submitCaseAttempt(data.wrongPassword);
    await login.checkBlockedAttempt(expected.wrongPasswordBlocked);

    // Шаги 12–15: правильный пароль заблокированного логина.
    await login.submitCaseAttempt(data.credentials.password);
    await login.checkBlockedAttempt(expected.rightPasswordBlocked);

    // Шаг 16: новые письма пользователю после попыток шагов 11 и 15.
    const repeatedUserMails = await login.waitForUserMails(run.blockedAttemptsBeforeRecheck);
    await login.checkMinimum(
      repeatedUserMails.length,
      run.blockedAttemptsBeforeRecheck,
      `Число новых писем "${data.mail.userSubject}" после шагов 11 и 15`,
      expected.repeatedUserMails,
    );
    await login.checkUnblockButtons(repeatedUserMails, expected.repeatedUserMails);

    // Шаг 17: новые письма администратору после попыток шагов 11 и 15.
    const repeatedAdminMails = await login.waitForAdminMails(run.blockedAttemptsBeforeRecheck);
    await login.checkMinimum(
      repeatedAdminMails.length,
      run.blockedAttemptsBeforeRecheck,
      `Число новых писем "<Email>${data.mail.adminSubjectSuffix}" после шагов 11 и 15`,
      expected.repeatedAdminMails,
    );

    // Шаги 18–21: логин с аккаунтом техника и гостевым флит-менеджером, правильный пароль.
    await login.submitCaseAttempt(data.credentials.password);
    await login.waitForLockedPage();
    await login.checkText(login.pageHeader, data.lockedHeader, expected.linkedAccountBlocked);
    await login.checkEqual(
      await login.readSessionActive(),
      false,
      'Аутентифицированная сессия другого привязанного аккаунта',
      expected.linkedAccountBlocked,
    );

    // Шаги 22–25: другой логин TECH_A.
    await login.submitLoginAttempt(data.credentials.otherEmail, data.credentials.otherPassword);
    await test.step(`Дождаться портала после входа [путь=${data.routes.portal}]`, async () => {
      await login.page
        .waitForURL((url) => url.pathname.startsWith(data.routes.portal), {
          timeout: data.pageTimeoutMs,
        })
        .catch(() => undefined);
    });
    await login.checkUrl(login.page, data.routes.locked, { not: true }, expected.otherLoginAllowed);
    await login.checkVisibility(login.modeSelector, expected.otherLoginAllowed);
    await login.checkEqual(
      await login.readSessionActive(),
      true,
      'Аутентифицированная сессия другого логина',
      expectedResult,
    );
  }
}
