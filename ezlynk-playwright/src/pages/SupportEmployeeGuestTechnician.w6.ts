import { test, type Locator, type Page } from '@playwright/test';
import { SUPPORT_EMPLOYEE_DELETE as data } from '../testdata/supportEmployeeDelete.w6.js';
import { expect } from '../ui/failureEvidence.js';
import { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.w6-1.js';

/** Ответ GET /api/web-application/operation/info: текущая роль и аккаунты пользователя по реалмам. */
type OperationInfo = {
  user?: { roleRealm?: { alias?: string } };
  realms?: { userAccounts?: { roleRealm?: { alias?: string } }[] }[];
};

/**
 * Сотрудник кейса AA-901205-001 в отдельном браузерном контексте ("другой браузер").
 * Preconditions: регистрирует и подтверждает логин по письму, создаёт гостевого техника кнопкой
 * "Access now" в блоке TECHNICIAN и принимает приглашение сотрудника поддержки по ссылке из письма.
 * Сценарий входит этим логином после удаления сотрудника и читает аккаунты пользователя.
 */
export class SupportEmployeeGuestTechnician extends GuestTechnicianRegistrationPage {
  /** Алиасы аккаунтов пользователя сразу после приёма приглашения (Preconditions). */
  rolesAfterAccept: string[] = [];

  /**
   * Связывает сотрудника кейса с браузерной страницей его контекста.
   * @param page Страница отдельного браузерного контекста.
   * @param standUrl Адрес стенда (WEB_BASE_URL).
   * @param employeeEmail Email сотрудника кейса с меткой прогона и номером выполнения.
   */
  constructor(
    page: Page,
    private readonly standUrl: string,
    employeeEmail: string,
  ) {
    super(page, standUrl);
    this.email = employeeEmail;
  }

  /**
   * Находит видимую ссылку Customers портала техника: у нового техника в DOM есть скрытая копия.
   * @returns Локатор ссылки.
   */
  override get customersLink(): Locator {
    return this.page.locator('a[href="/wp/customers"]:visible').first();
  }

  /**
   * Открывает страницу стенда; страницу входа под нагрузкой стенд иногда отдаёт пустой
   * (пустой body), поэтому она открывается заново, пока не появится поле Email.
   * @param path Путь страницы стенда.
   */
  override async openRoute(path: string): Promise<void> {
    if (path !== data.routes.login) {
      await super.openRoute(path);
      return;
    }
    await test.step(`Дождаться формы входа [ожидание_мс=${data.loginForm.timeoutMs}]`, async () => {
      await expect(async () => {
        await super.openRoute(path);
        await this.loginEmailInput.waitFor({
          state: 'visible',
          timeout: data.loginForm.attemptMs,
        });
      }).toPass({ timeout: data.loginForm.timeoutMs, intervals: data.loginForm.intervalsMs });
    });
  }

  /**
   * Находит поле Name формы приёма приглашения.
   * @returns Локатор поля.
   */
  get acceptNameInput(): Locator {
    return this.page
      .locator('input[name="name"], input[formcontrolname="name"], [formcontrolname="name"] input')
      .or(this.page.getByPlaceholder(data.texts.namePlaceholder))
      .first();
  }

  /**
   * Находит поле Contact phone формы "Fill in to complete the registration" приглашения.
   * @returns Локатор поля.
   */
  get invitePhoneInput(): Locator {
    return this.page.locator('input[type="tel"]:visible').first();
  }

  /**
   * Находит кнопку "Submit" формы "Fill in to complete the registration" приглашения.
   * @returns Локатор кнопки.
   */
  get inviteSubmitButton(): Locator {
    return this.page.locator('app-button:visible').filter({ hasText: data.texts.submit });
  }

  /**
   * Находит сообщение об успешной регистрации сотрудника поддержки.
   * @returns Локатор сообщения.
   */
  get completedMessage(): Locator {
    return this.page.getByText(data.texts.completed).first();
  }

  /**
   * Находит признак открытого портала (выбор портала или меню пользователя).
   * @returns Локатор элемента портала.
   */
  get portalMarker(): Locator {
    return this.page.locator('app-mode-selector, app-user-profile-dropdown').first();
  }

  /**
   * Preconditions: логин кейса зарегистрирован и подтверждён по письму "Confirm your EZ LYNK login",
   * после входа нажата "Access now" в блоке TECHNICIAN — у пользователя есть гостевой аккаунт техника.
   */
  async prepareGuestTechnician(): Promise<void> {
    let code = await this.submitLogin(this.email);
    if (code !== data.loginCodes.ok) {
      if (code === data.loginCodes.unknownEmail) await this.registerEmail(this.email);
      else if (code !== data.loginCodes.unconfirmed)
        throw new Error(`Неожиданный код входа сотрудника кейса: ${code}`);
      await this.confirmEmail(this.email);
      code = await this.submitLogin(this.email);
      if (code !== data.loginCodes.ok)
        throw new Error(`Вход подтверждённого логина сотрудника кейса: код ${code}`);
    }
    await this.openGuestTechnicianPortal();
    const roles = await this.readAllRoles();
    if (!roles.includes(data.roles.guest))
      throw new Error(`Гостевой аккаунт техника не создан, аккаунты: ${roles.join(', ')}`);
    await this.page.context().clearCookies();
  }

  /** Нажимает "Access now" в блоке TECHNICIAN экрана выбора портала и дожидается портала техника. */
  async openGuestTechnicianPortal(): Promise<void> {
    if (new URL(this.page.url()).pathname.startsWith(data.routes.onboarding)) {
      // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
      await this.waitFor(this.storeLinks.first());
      await this.click(this.technicianAccessNowButton);
    }
    await test.step(`Дождаться портала техника [локатор=${this.customersLink}]`, async () => {
      await this.customersLink.waitFor({ state: 'visible', timeout: data.pageLoadTimeoutMs });
    });
  }

  /**
   * Открывает ссылку письма-приглашения без сессии и проходит приём приглашения так, как его
   * показывает стенд: форма имени и пароля, юридические документы, либо вход существующим логином.
   * @param url Адрес ссылки письма-приглашения.
   */
  async confirmInviteLink(url: string): Promise<void> {
    await this.page.context().clearCookies();
    const link = new URL(url);
    await this.openRoute(url);
    const passwordInput = this.getField('password');
    const screen = this.completedMessage
      .or(passwordInput)
      .or(this.renderedLegalDocumentFrame)
      .or(this.inviteSubmitButton)
      .or(this.logInSubmitButton)
      .or(this.portalMarker)
      .first();
    for (let step = 1; step <= data.maxAcceptScreens; step++) {
      await test.step(`Дождаться экрана приёма приглашения [номер=${step}]`, async () => {
        try {
          await screen.waitFor({ state: 'visible', timeout: data.pageLoadTimeoutMs });
        } catch (error) {
          throw new Error(
            `Неизвестный экран приёма приглашения: ${await this.readScreenSummary()}`,
            {
              cause: error,
            },
          );
        }
      });
      const screenInfo = await this.readScreenSummary();
      test.info().annotations.push({
        type: 'prep',
        description: `Приглашение (ссылка ${link.host}${link.pathname}?${[...link.searchParams.keys()].join('&')}), экран ${step}: ${screenInfo}`,
      });
      if (await this.completedMessage.isVisible()) return;
      if (await this.renderedLegalDocumentFrame.isVisible()) {
        await this.confirmLegalDocument();
        await this.waitFor(this.acceptButton, 'hidden');
        continue;
      }
      const path = new URL(this.page.url()).pathname;
      if (path.startsWith(data.routes.portal)) return;
      if (path.startsWith(data.routes.login)) {
        const code = await this.submitLogin(this.email);
        if (code !== data.loginCodes.ok)
          throw new Error(`Вход по ссылке приглашения: код ${code}; экран: ${screenInfo}`);
        return;
      }
      if (await passwordInput.isVisible()) await this.fillAcceptForm(screenInfo);
      else await this.fillInviteProfileForm();
    }
    throw new Error(`Приём приглашения не завершён за ${data.maxAcceptScreens} экранов`);
  }

  /**
   * Описывает текущий экран для диагностики подготовки: путь, видимые поля, кнопки и ошибки.
   * @returns Строка описания без значений полей.
   */
  async readScreenSummary(): Promise<string> {
    const inputs = await this.page
      .locator('input:visible')
      .evaluateAll((items) =>
        items.map(
          (item) => item.getAttribute('name') ?? item.getAttribute('formcontrolname') ?? '?',
        ),
      );
    const buttons = await this.page.locator('app-button:visible').allInnerTexts();
    const errors = await this.page
      .locator('app-field-error-handler:visible, .error-message:visible')
      .allInnerTexts();
    return `путь ${new URL(this.page.url()).pathname}; поля ${inputs.join(',')}; кнопки ${buttons
      .map((text) => text.trim())
      .join(',')}; ошибки ${errors.join(' | ') || 'нет'}`;
  }

  /**
   * Заполняет форму "Fill in to complete the registration" приглашения существующего логина
   * (Name, Contact phone), нажимает "Submit" и дожидается следующего экрана.
   */
  async fillInviteProfileForm(): Promise<void> {
    await this.fill(this.acceptNameInput, data.employeeName);
    if (await this.invitePhoneInput.isVisible())
      await this.fill(this.invitePhoneInput, data.employeePhone);
    await this.waitForClickDelay();
    await this.click(this.inviteSubmitButton);
    try {
      await this.inviteSubmitButton.waitFor({ state: 'hidden', timeout: data.pageLoadTimeoutMs });
    } catch (error) {
      throw new Error(
        `Форма "Fill in to complete the registration" не принята: ${await this.readScreenSummary()}`,
        { cause: error },
      );
    }
  }

  /**
   * Заполняет видимые поля формы приёма приглашения (имя, пароль TEST_PASSWORD, подтверждение),
   * нажимает "Proceed" и дожидается следующего экрана.
   * @param screenInfo Описание экрана для сообщения об ошибке.
   */
  async fillAcceptForm(screenInfo: string): Promise<void> {
    const passwordInput = this.getField('password');
    if (await this.acceptNameInput.isVisible())
      await this.fill(this.acceptNameInput, data.employeeName);
    await this.fill(passwordInput, data.readEnv('TEST_PASSWORD'), { sensitive: true });
    if (await this.getField('confirmPassword').isVisible())
      await this.fill(this.getField('confirmPassword'), data.readEnv('TEST_PASSWORD'), {
        sensitive: true,
      });
    if ((await this.proceedButton.count()) === 0)
      throw new Error(`На форме приёма приглашения нет кнопки "Proceed": ${screenInfo}`);
    await this.waitForClickDelay();
    await this.click(this.proceedButton);
    try {
      await passwordInput.waitFor({ state: 'hidden', timeout: data.pageLoadTimeoutMs });
    } catch (error) {
      throw new Error(`Форма приёма приглашения не принята: ${await this.readScreenSummary()}`, {
        cause: error,
      });
    }
  }

  /**
   * Начинает ждать GET operation/info, который приложение отправляет при загрузке портала, и сразу
   * читает из ответа алиасы текущей роли и ролей всех аккаунтов (тело теряется при переходе).
   * @returns Алиасы ролей аккаунтов из ответа приложения.
   */
  waitForAllRoles(): Promise<string[]> {
    return this.page
      .waitForResponse(
        (r) =>
          new URL(r.url()).pathname.toLowerCase() === data.infoRequest.path.toLowerCase() &&
          r.request().method() === data.infoRequest.method,
        { timeout: data.pageLoadTimeoutMs },
      )
      .then(async (response) => {
        if (!response.ok())
          throw new Error(`GET ${data.infoRequest.path}: HTTP ${response.status()}`);
        const info = (await response.json()) as OperationInfo;
        const roles = (info.realms ?? []).flatMap((realm) =>
          (realm.userAccounts ?? []).map((account) => account.roleRealm?.alias ?? ''),
        );
        const current = info.user?.roleRealm?.alias;
        if (current) roles.push(current);
        return roles;
      });
  }

  /**
   * Читает алиасы текущей роли и ролей всех аккаунтов пользователя через UI: заново открывает текущую
   * страницу портала (вне /wp/ — портал) и берёт роли из ответа GET operation/info, который
   * отправило приложение при загрузке.
   * @returns Алиасы ролей аккаунтов.
   */
  async readAllRoles(): Promise<string[]> {
    return test.step(`Прочитать аккаунты пользователя [ответ=${data.infoRequest.path}]`, async () => {
      let lastError: unknown;
      for (let attempt = 1; attempt <= data.rolesReadAttempts; attempt++) {
        const current = new URL(this.page.url(), this.standUrl);
        const target = current.pathname.startsWith(data.routes.portal)
          ? current.href
          : new URL(data.routes.portal, this.standUrl).href;
        try {
          // Ответ ждётся только после ухода со старой страницы: тело её запроса теряется при переходе.
          await this.page.goto(target, { waitUntil: 'commit', timeout: data.pageLoadTimeoutMs });
          const roles = await this.waitForAllRoles();
          await this.page.waitForLoadState('load', { timeout: data.pageLoadTimeoutMs });
          test.info().annotations.push({ type: 'accounts', description: roles.join(', ') });
          return roles;
        } catch (error) {
          lastError = error;
        }
      }
      throw new Error(`Аккаунты пользователя не прочитаны: ${String(lastError)}`);
    });
  }
}
