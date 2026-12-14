import { expect, test, type Locator, type Response } from '@playwright/test';
import { DELETE_LOGIN_ALL_ACCOUNTS as data } from '../testdata/deleteLoginAllAccounts.js';
import { CustomersEmptyListPage } from './CustomersEmptyListPage.js';
import { LoginPage } from './LoginPage.js';

type DeleteLoginAllAccountsFixtures = Parameters<
  Parameters<typeof import('../testdata/deleteLoginAllAccountsFixtures.js').test>[2]
>[0];

/** Строка [dbo].[DeleteUserAccount] удалённого пользователя. */
type DeleteUserAccountRow = { IsCompleted: unknown; IsProcessing: unknown; HasError: unknown };

/** Минимальный интерфейс драйвера SQL Server (пакет mssql). */
type SqlRequest = {
  input: (name: string, value: unknown) => unknown;
  query: (sql: string) => Promise<{ recordset: DeleteUserAccountRow[] }>;
};

/** Пул подключений SQL Server. */
type SqlPool = { request: () => SqlRequest; close: () => Promise<void> };

/** Модуль драйвера SQL Server. */
type SqlDriver = { connect: (connectionString: string) => Promise<SqlPool> };

/** Итог ожидания второго этапа удаления. */
type JobResult = { processed: boolean; rows: DeleteUserAccountRow[]; reason: string };

/**
 * Портал кейса AA-900042-001 в одном из браузеров.
 * Preconditions регистрируют и подтверждают логин кейса, создают аккаунт техника и гостевой аккаунт
 * флит-менеджера (9dot → "Fleet Manager"), возвращаются в портал техника на "Customers"; второй браузер
 * входит тем же логином в портал флит-менеджера. Сценарий удаляет логин через "Login Information" → 3dot →
 * "Delete login", проверяет выход, недействительность второй сессии, вход удалённым логином и записи
 * [dbo].[DeleteUserAccount] после планового запуска джобы DeleteUserAccounts.
 */
export class DeleteLoginAllAccountsPage extends CustomersEmptyListPage {
  /** Идентификатор пользователя кейса (для поиска записей второго этапа удаления). */
  userId = '';

  /**
   * Адрес стенда (WEB_BASE_URL); поле baseUrl базового класса приватное.
   * @returns Адрес стенда.
   */
  get webBaseUrl(): string {
    return data.readEnv('WEB_BASE_URL');
  }

  /**
   * Построитель адресов логина кейса по номеру попытки.
   * @returns Функция построения адреса.
   */
  override get technicianEmailBuilder(): (attempt: number) => string {
    return data.buildEmail;
  }

  /**
   * Данные страницы "Fill in to complete the registration" из Preconditions.
   * @returns "Name displayed" и "Contact phone".
   */
  override get technicianForm(): { name: string; phone: string } {
    return data.form;
  }

  /**
   * Находит видимую ссылку "Logs" боковой панели портала флит-менеджера.
   * @returns Локатор ссылки.
   */
  get logsLink(): Locator {
    return this.page.locator(`a[href="${data.routes.logs}"]:visible`).first();
  }

  /**
   * Находит кнопку 9dot верхнего меню.
   * @returns Локатор кнопки.
   */
  get switchPortalToggle(): Locator {
    return this.page.locator('.main-navbar app-switch-portal .switch-portal-toggle');
  }

  /**
   * Находит меню переключения порталов 9dot.
   * @returns Локатор меню.
   */
  get switchPortalMenu(): Locator {
    return this.page.locator('.switch-portal-container');
  }

  /**
   * Находит кнопку "Got it" подсказки о переключении приложений.
   * @returns Локатор кнопки.
   */
  get switchAppsHintButton(): Locator {
    return this.page.getByText(data.texts.gotIt, { exact: true }).first();
  }

  /**
   * Находит портал в меню 9dot по названию.
   * @param name Название портала.
   * @returns Локатор пункта меню.
   */
  getPortalItem(name: RegExp): Locator {
    return this.switchPortalMenu
      .locator('.switch-portal .portal')
      .filter({ has: this.page.locator('.portal-name', { hasText: name }) });
  }

  /**
   * Находит аватар меню пользователя в правом верхнем углу.
   * @returns Локатор аватара.
   */
  get userMenuToggle(): Locator {
    return this.page.locator('app-user-profile-dropdown .header app-avatar');
  }

  /**
   * Находит пункт "Login info" меню пользователя.
   * @returns Локатор пункта.
   */
  get loginInfoItem(): Locator {
    return this.page
      .locator('app-user-profile-dropdown-menu .menu-list-item')
      .filter({ hasText: data.texts.loginInfo });
  }

  /**
   * Находит кнопку 3dot страницы "Login Information" (первая; вторая — меню подписки, если она есть).
   * @returns Локатор кнопки.
   */
  get contextMenuToggle(): Locator {
    return this.page.locator('app-user-profile app-context-menu .dropdown-icon').first();
  }

  /**
   * Находит опцию "Delete login" меню 3dot.
   * @returns Локатор опции.
   */
  get deleteLoginItem(): Locator {
    return this.page.locator('app-context-menu-item').filter({ hasText: data.texts.deleteLogin });
  }

  /**
   * Находит заголовок полноэкранного модального окна "Download your data and delete login".
   * @returns Локатор заголовка.
   */
  get deleteModalTitle(): Locator {
    return this.page.locator('app-modal-fullscreen app-modal-title-fullscreen .title');
  }

  /**
   * Находит кнопку "Delete login" полноэкранного модального окна.
   * @returns Локатор кнопки.
   */
  get deleteModalButton(): Locator {
    return this.page.locator('app-modal-fullscreen app-button.delete-button');
  }

  /**
   * Находит модальное окно "Confirmation" с паролем.
   * @returns Локатор окна.
   */
  get confirmationModal(): Locator {
    return this.page.locator('app-password-confirmation-modal');
  }

  /**
   * Находит заголовок окна "Confirmation".
   * @returns Локатор заголовка.
   */
  get confirmationTitle(): Locator {
    return this.confirmationModal.locator('.title-content .title');
  }

  /**
   * Находит поле "Password" окна "Confirmation".
   * @returns Локатор поля.
   */
  get confirmationPasswordInput(): Locator {
    return this.confirmationModal.locator('input[name="password"]');
  }

  /**
   * Находит кнопку "Confirm" окна "Confirmation".
   * @returns Локатор кнопки.
   */
  get confirmButton(): Locator {
    return this.confirmationModal.locator('app-button').filter({ hasText: data.texts.confirm });
  }

  /**
   * Находит заголовок публичной страницы "LOG IN TO EZ LYNK".
   * @returns Локатор заголовка.
   */
  get loginHeader(): Locator {
    return this.page.locator('.public-content__header-text');
  }

  /**
   * Находит компонент ошибки поля "Email" страницы входа (иконка (!) и тултип).
   * @returns Компонент ошибки поля.
   */
  get emailFieldError() {
    return new LoginPage(this.page, new URL('/account/login', this.webBaseUrl).href).emailError;
  }

  /**
   * Нажимает "Access now" в TECHNICIAN, если вход привёл на выбор портала, и ждёт портал техника
   * с увеличенным ожиданием: первая загрузка портала нового техника бывает долгой.
   */
  override async openTechnicianPortal(): Promise<void> {
    if (new URL(this.page.url()).pathname.startsWith('/wp/onboarding')) {
      // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
      await this.waitFor(this.storeLinks.first());
      await this.click(this.technicianAccessNowButton);
    }
    await test.step(`Дождаться портала техника [ожидание_мс=${data.pageLoadTimeoutMs}]`, async () => {
      await this.customersLink.waitFor({ timeout: data.pageLoadTimeoutMs });
    });
  }

  /** Закрывает подсказку о переключении приложений, если она показана. */
  async closeSwitchAppsHint(): Promise<void> {
    await this.globalLoading.waitFor({ state: 'detached', timeout: data.pageLoadTimeoutMs });
    if (!(await this.switchAppsHintButton.isVisible())) return;
    await this.click(this.switchAppsHintButton);
    await this.waitFor(this.switchAppsHintButton, 'hidden');
  }

  /**
   * Выбирает портал в меню 9dot и ждёт его загрузки (при зависании загрузки — одна перезагрузка).
   * @param name Название портала в меню.
   * @param ready Элемент, появляющийся после загрузки портала.
   */
  async selectPortal(name: RegExp, ready: Locator): Promise<void> {
    await this.closeSwitchAppsHint();
    await this.click(this.switchPortalToggle);
    await this.waitFor(this.switchPortalMenu);
    await this.click(this.getPortalItem(name));
    await test.step(`Дождаться загрузки портала [элемент=${ready}]`, async () => {
      const loaded = await ready
        .waitFor({ timeout: data.pageLoadTimeoutMs })
        .then(() => true)
        .catch(() => false);
      if (!loaded) {
        await this.page.reload({ timeout: data.pageLoadTimeoutMs });
        await ready.waitFor({ timeout: data.pageLoadTimeoutMs });
      }
    });
    await this.closeSwitchAppsHint();
  }

  /**
   * Preconditions первого браузера: логин кейса с аккаунтом техника, гостевой флит-менеджер через 9dot,
   * возврат в портал техника через 9dot, страница "Customers" и id пользователя.
   */
  async prepareFirstBrowser(): Promise<void> {
    await this.prepareCase();
    await this.selectPortal(data.texts.fleetManager, this.logsLink);
    await this.selectPortal(data.texts.technician, this.customersLink);
    const roles = await this.readAccountRoles();
    await this.checkEqual(
      roles.includes(data.roles.technician) && roles.some((r) => data.roles.fleetManager.test(r)),
      true,
      `Аккаунты техника и флит-менеджера у логина кейса [роли=${roles.join(',')}]`,
    );
    await this.openCustomers();
    this.userId = await this.readUserId();
  }

  /**
   * Preconditions второго браузера: вход тем же логином и портал флит-менеджера через 9dot.
   * @param email Email логина кейса.
   */
  async prepareFleetBrowser(email: string): Promise<void> {
    this.email = email;
    await this.checkEqual(
      await this.submitLogin(email),
      data.loginCodes.ok,
      'Код входа логина кейса во втором браузере',
    );
    await this.openTechnicianPortal();
    await this.selectPortal(data.texts.fleetManager, this.logsLink);
    await this.checkEqual(
      await this.readSessionActive(),
      true,
      'Сессия второго браузера в портале флит-менеджера',
    );
  }

  /**
   * Читает идентификатор пользователя из GET /api/web-application/operation/info.
   * @returns Идентификатор пользователя.
   */
  readUserId(): Promise<string> {
    return test.step(`Прочитать пользователя кейса [запрос=${data.infoRequest.path}]`, async () => {
      const response = await this.page.request.get(
        new URL(data.infoRequest.path, this.webBaseUrl).href,
      );
      if (!response.ok())
        throw new Error(`GET ${data.infoRequest.path}: HTTP ${response.status()}`);
      const info = (await response.json()) as { user?: { id?: unknown; userId?: unknown } };
      return String(info.user?.id ?? info.user?.userId ?? '');
    });
  }

  /**
   * Проверяет, есть ли у браузера аутентифицированная сессия.
   * @returns true, если GET operation/info отвечает успешно.
   */
  readSessionActive(): Promise<boolean> {
    return test.step(`Прочитать сессию браузера [запрос=${data.infoRequest.path}]`, async () => {
      const response = await this.page.request.get(
        new URL(data.infoRequest.path, this.webBaseUrl).href,
      );
      return response.ok();
    });
  }

  /**
   * Открывает "Login Information" через меню пользователя → "Login info".
   */
  async openLoginInfo(): Promise<void> {
    await this.click(this.userMenuToggle);
    await this.click(this.loginInfoItem);
    await this.waitForRoute(data.routes.loginInfo);
    await test.step(`Дождаться страницы Login Information [ожидание_мс=${data.pageLoadTimeoutMs}]`, async () => {
      await this.contextMenuToggle.waitFor({ timeout: data.pageLoadTimeoutMs });
    });
  }

  /**
   * Шаги 7–9: Email и пароль на открытой странице "LOG IN TO EZ LYNK" и "Log in".
   * @returns Код ответа POST /api/account/login либо OK.
   */
  async submitDeletedLogin(): Promise<string> {
    await this.fill(this.loginEmailInput, this.email, { sensitive: true });
    await this.fill(this.loginPasswordInput, data.readEnv('TEST_PASSWORD'), { sensitive: true });
    await this.waitForClickDelay();
    const response = this.waitForResponse(this.page, (r: Response) =>
      this.isRequest(r, data.loginRequest),
    );
    await this.click(this.logInSubmitButton);
    return this.readLoginCode(await response);
  }

  /**
   * Читает записи пользователя в [dbo].[DeleteUserAccount] (только чтение).
   * @returns Записи пользователя.
   */
  async readDeleteUserRows(): Promise<DeleteUserAccountRow[]> {
    const connectionString = process.env[data.job.connectionEnv];
    if (!connectionString)
      throw new Error(
        `Нет доступа к ${data.job.table}: в окружении стенда не задана ${data.job.connectionEnv}`,
      );
    const loaded: unknown = await import(data.job.driverModule).catch(() => undefined);
    if (!loaded)
      throw new Error(
        `Нет драйвера SQL Server "${data.job.driverModule}" для чтения ${data.job.table}`,
      );
    const pool = await (loaded as SqlDriver).connect(connectionString);
    try {
      const request = pool.request();
      request.input('userId', this.userId);
      const result = await request.query(
        `SELECT IsCompleted, IsProcessing, HasError FROM ${data.job.table} WHERE UserId = @userId`,
      );
      return result.recordset;
    } finally {
      await pool.close();
    }
  }

  /**
   * Шаг 11: ждёт планового запуска джобы DeleteUserAccounts (08:00 UTC) и завершения второго этапа.
   * Таймаут теста продлевается до ближайших 08:00 UTC с запасом; таблица опрашивается раз в минуту.
   * @param deletedAt Момент удаления логина.
   * @returns Записи пользователя и признак завершённой обработки (с причиной, если её не дождаться).
   */
  waitForDeleteJob(deletedAt: Date): Promise<JobResult> {
    const nextRun = data.getNextJobRun(deletedAt);
    const deadline = nextRun.getTime() + data.job.graceMs;
    return test.step(`Дождаться джобы ${data.job.name} [запуск=${nextRun.toISOString()}]`, async () => {
      let rows: DeleteUserAccountRow[] = [];
      try {
        rows = await this.readDeleteUserRows();
        test.info().setTimeout(test.info().timeout + Math.max(0, deadline - Date.now()));
        await expect
          .poll(
            async () => {
              rows = await this.readDeleteUserRows();
              return (
                Date.now() >= nextRun.getTime() &&
                rows.length > 0 &&
                rows.every((r) => !r.IsProcessing)
              );
            },
            { timeout: Math.max(0, deadline - Date.now()), intervals: [data.job.pollIntervalMs] },
          )
          .toBe(true);
        return { processed: true, rows, reason: 'обработано' };
      } catch (error) {
        return { processed: false, rows, reason: String(error) };
      }
    });
  }

  /**
   * Сценарий AA-900042-001: удаление логина с двумя аккаунтами, выход из всех сессий и второй этап удаления.
   * @param fixtures Страница кейса, второй браузер (портал флит-менеджера), браузер проверки входа
   * и текст ожидаемого результата (12.3).
   */
  static async checkDeleteLoginAllAccounts({
    deleteLoginAllAccountsPage: tech,
    fleetBrowser: fleet,
    loginProbe,
    expectedResult,
  }: DeleteLoginAllAccountsFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: "Login Information" через меню пользователя.
    await tech.openLoginInfo();

    // Шаг 2: кнопка 3dot.
    await tech.click(tech.contextMenuToggle);

    // Шаг 3: опция "Delete login".
    await tech.click(tech.deleteLoginItem);
    await tech.checkText(tech.deleteModalTitle, data.texts.deleteModalTitle, expected.deleteModal);

    // Шаг 4: "Delete login" в полноэкранном окне.
    await tech.click(tech.deleteModalButton);
    await tech.checkText(
      tech.confirmationTitle,
      data.texts.confirmationTitle,
      expected.confirmationModal,
    );
    await tech.checkVisibility(
      [tech.confirmationPasswordInput, tech.confirmButton],
      expected.confirmationModal,
    );

    // Шаг 5: пароль в поле "Password".
    await tech.fill(tech.confirmationPasswordInput, data.readEnv('TEST_PASSWORD'), {
      sensitive: true,
    });

    // Шаг 6: "Confirm".
    const deleteResponse = tech.waitForResponse(tech.page, (r: Response) =>
      tech.isRequest(r, data.deleteUserRequest),
    );
    await tech.click(tech.confirmButton);
    const deletedAt = new Date();
    await tech.checkEqual(
      (await deleteResponse).ok(),
      true,
      `Успешность ${data.deleteUserRequest.method} ${data.deleteUserRequest.path}`,
      expected.loginDeleted,
    );
    await tech.checkEqual(
      await loginProbe.submitLogin(tech.email),
      data.unknownLoginCode,
      'Код входа удалённым логином в отдельном браузере',
      expected.loginDeleted,
    );
    await tech.checkUrl(tech.page, data.routes.login, {}, expected.signedOut);
    await tech.checkEqual(
      await tech.readSessionActive(),
      false,
      'Сессия браузера кейса после удаления логина',
      expected.signedOut,
    );
    await tech.checkText(tech.loginHeader, data.texts.loginHeader, expected.loginPage);
    await tech.checkEqual(
      await fleet.readSessionActive(),
      false,
      'Сессия второго браузера в портале флит-менеджера',
      expected.otherSessions,
    );

    // Шаги 7–9: Email, пароль, "Log in".
    const loginCode = await tech.submitDeletedLogin();
    await tech.checkEqual(
      loginCode,
      data.unknownLoginCode,
      'Код ответа входа удалённым логином',
      expected.noSession,
    );
    await tech.checkEqual(
      await tech.readSessionActive(),
      false,
      'Аутентифицированная сессия после входа удалённым логином',
      expected.noSession,
    );
    await tech.checkVisibility(tech.emailFieldError.errorIconImage, expected.errorIcon);

    // Шаг 10: иконка (!) в поле "Email".
    await tech.click(tech.emailFieldError.errorIconImage);
    await tech.checkText(
      tech.emailFieldError.errorTipContent,
      data.texts.errorTip,
      expected.errorTip,
    );

    // Шаг 11: плановый запуск джобы DeleteUserAccounts в 08:00 UTC.
    const job = await tech.waitForDeleteJob(deletedAt);
    await tech.checkEqual(
      job.processed,
      true,
      `Второй этап удаления в ${data.job.table} (${job.reason})`,
      expected.jobRun,
    );

    // Шаг 12: записи пользователя в [dbo].[DeleteUserAccount].
    await tech.checkMinimum(
      job.rows.length,
      1,
      `Число записей ${data.job.table}`,
      expected.completed,
    );
    await tech.checkDeepEqual(
      job.rows.map((row) => Number(row.IsCompleted)),
      job.rows.map(() => 1),
      'IsCompleted записей пользователя',
      expected.completed,
    );
    await tech.checkDeepEqual(
      job.rows.map((row) => Number(row.IsProcessing)),
      job.rows.map(() => 0),
      'IsProcessing записей пользователя',
      expected.notProcessing,
    );
    await tech.checkDeepEqual(
      job.rows.map((row) => Number(row.HasError)),
      job.rows.map(() => 0),
      'HasError записей пользователя',
      expectedResult,
    );
  }
}
