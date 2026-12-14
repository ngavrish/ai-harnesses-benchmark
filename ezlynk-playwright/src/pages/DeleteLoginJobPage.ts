import { expect, test, type Response } from '@playwright/test';
import { DELETE_LOGIN_JOB as data } from '../testdata/deleteLoginJob.js';
import { DeleteLoginOtherBrowserPage } from './DeleteLoginOtherBrowserPage.js';
import { LoginPage } from './LoginPage.js';

type DeleteLoginJobFixtures = Parameters<
  Parameters<typeof import('../testdata/deleteLoginJobFixtures.js').test>[2]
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
 * Портал техника кейса AA-900040-001.
 * Preconditions регистрируют и подтверждают логин кейса с единственным аккаунтом техника и открывают
 * "Customers"; сценарий удаляет логин через "Login Information" → 3dot → "Delete login", проверяет вход
 * удалённым логином и записи [dbo].[DeleteUserAccount] после планового запуска джобы DeleteUserAccounts.
 */
export class DeleteLoginJobPage extends DeleteLoginOtherBrowserPage {
  /** Идентификатор пользователя кейса (для поиска записей второго этапа удаления). */
  userId = '';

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
   * Находит компонент ошибки поля "Email" страницы входа (иконка (!) и тултип).
   * @returns Компонент ошибки поля.
   */
  get emailFieldError() {
    return new LoginPage(this.page, new URL('/account/login', this.baseUrl).href).emailError;
  }

  /**
   * Preconditions: подтверждённый логин кейса с аккаунтом техника, страница "Customers" и id пользователя.
   */
  async prepareDeleteCase(): Promise<void> {
    await this.prepareCase();
    await this.openCustomers();
    this.userId = await this.readUserId();
  }

  /**
   * Читает идентификатор пользователя из GET /api/web-application/operation/info.
   * @returns Идентификатор пользователя.
   */
  readUserId(): Promise<string> {
    return test.step(`Прочитать пользователя кейса [запрос=${data.infoRequest.path}]`, async () => {
      const response = await this.page.request.get(
        new URL(data.infoRequest.path, this.baseUrl).href,
      );
      if (!response.ok())
        throw new Error(`GET ${data.infoRequest.path}: HTTP ${response.status()}`);
      const info = (await response.json()) as { user?: { id?: unknown; userId?: unknown } };
      return String(info.user?.id ?? info.user?.userId ?? '');
    });
  }

  /**
   * Проверяет, есть ли у браузера кейса аутентифицированная сессия.
   * @returns true, если GET operation/info отвечает успешно.
   */
  readSessionActive(): Promise<boolean> {
    return test.step(`Прочитать сессию браузера [запрос=${data.infoRequest.path}]`, async () => {
      const response = await this.page.request.get(
        new URL(data.infoRequest.path, this.baseUrl).href,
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
    await this.waitForRoute('/wp/loginInfo');
    await test.step(`Дождаться страницы Login Information [ожидание_мс=${data.pageLoadTimeoutMs}]`, async () => {
      await this.contextMenuToggle.waitFor({ timeout: data.pageLoadTimeoutMs });
    });
  }

  /**
   * Шаги 7–9: Email и пароль на странице "LOG IN TO EZ LYNK" и "Log in".
   * @returns Код ответа POST /api/account/login либо OK.
   */
  async submitDeletedLogin(): Promise<string> {
    await this.fill(this.loginEmailInput, this.email, { sensitive: true });
    await this.fill(this.loginPasswordInput, data.readEnv('TEST_PASSWORD'), { sensitive: true });
    await this.waitForClickDelay();
    const response = this.waitForResponse(this.page, (r: Response) =>
      new URL(r.url()).pathname.toLowerCase().endsWith('/api/account/login'),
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
   * Сценарий AA-900040-001: удаление логина без дополнительных аккаунтов и второй этап удаления.
   * @param fixtures Страница кейса, браузер проверки входа и текст ожидаемого результата (12.3).
   */
  static async checkDeleteLoginJob({
    deleteLoginJobPage: tech,
    loginProbe,
    expectedResult,
  }: DeleteLoginJobFixtures): Promise<void> {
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
