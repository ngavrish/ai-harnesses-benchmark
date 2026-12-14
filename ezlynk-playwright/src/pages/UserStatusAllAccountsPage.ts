import {
  expect,
  test,
  type APIRequestContext,
  type Locator,
  type Page,
  type Response,
} from '@playwright/test';
import { USER_STATUS_ALL_ACCOUNTS as data } from '../testdata/userStatusAllAccounts.js';
import { LoginBlockAccountPage } from './LoginBlockAccountPage.js';

type UserStatusAllAccountsFixtures = Parameters<
  Parameters<typeof import('../testdata/userStatusAllAccountsFixtures.js').test>[2]
>[0];

/** Ответ GET /api/web-application/operation/info: аккаунты пользователя по реалмам. */
type OperationInfo = {
  realms?: { userAccounts?: { roleRealm?: { alias?: string } }[] }[];
};

/**
 * Портал администратора кейса AA-901142-001 в браузере теста. Preconditions: собственный пользователь прогона
 * зарегистрирован и подтверждён, у него аккаунт техника "AA-901142 tech <метка>" и аккаунт флит-менеджера
 * (9dot → "Fleet Manager"); администратор открыл результаты глобального поиска по Email пользователя.
 * Сценарий меняет "Status" на "Not active" и обратно на "Active"; Cleanup возвращает "Active".
 */
export class UserStatusAllAccountsPage extends LoginBlockAccountPage {
  caseEmail = '';
  /** Пользователь оставлен в статусе "Not active" (Cleanup возвращает "Active"). */
  statusChanged = false;

  /**
   * Связывает страницу теста с HTTP-контекстом входа пользователя кейса.
   * @param page Страница теста (портал администратора).
   * @param request HTTP-контекст для входа пользователя кейса.
   */
  constructor(
    page: Page,
    private readonly request: APIRequestContext,
  ) {
    super(page, request);
  }

  /**
   * Данные формы "Fill in to complete the registration" из Preconditions кейса.
   * @returns "Name displayed" и "Contact phone".
   */
  override get technician(): { name: string; phone: string } {
    return data.technician;
  }

  /**
   * Находит карточку пользователя в результатах глобального поиска.
   * @returns Локатор карточки.
   */
  get userCard(): Locator {
    return this.page.locator('app-admin-global-search-list');
  }

  /**
   * Находит список "Status" карточки пользователя.
   * @returns Локатор списка.
   */
  get statusDropdown(): Locator {
    return this.userCard
      .locator('.global-search-list__info-item')
      .filter({
        has: this.page.locator('.global-search-list__info-label', {
          hasText: data.texts.statusLabel,
        }),
      })
      .locator('app-admin-company-status-dropdown');
  }

  /**
   * Находит текущее значение списка "Status".
   * @returns Локатор значения.
   */
  get statusValue(): Locator {
    return this.statusDropdown.locator('app-dropdown-match .content');
  }

  /**
   * Находит блок аккаунта техника в карточке пользователя.
   * @returns Локатор блока.
   */
  get technicianAccount(): Locator {
    return this.userCard.locator('app-accordion.global-search-list__accordion').filter({
      has: this.page.locator('.title-text', { hasText: data.texts.technicianAccount }),
    });
  }

  /**
   * Находит пункт открытого списка "Status" по точному тексту.
   * @param option Текст пункта ("Active" или "Not active").
   * @returns Локатор пункта.
   */
  findStatusOption(option: string): Locator {
    return this.statusDropdown
      .locator('app-dropdown-item')
      .filter({ hasText: new RegExp(`^\\s*${option}\\s*$`) });
  }

  /**
   * Preconditions: регистрирует и подтверждает пользователя кейса, создаёт аккаунты техника и флит-менеджера,
   * выходит и открывает в портале администратора результаты глобального поиска по Email пользователя.
   * @param repeat Номер повтора теста (--repeat-each).
   * @param retry Номер попытки теста.
   */
  async prepareStatusCase(repeat: number, retry: number): Promise<void> {
    this.caseEmail = data.buildEmail(repeat, retry);
    await this.registerAndConfirm(this.caseEmail);
    await this.prepareAccounts(this.caseEmail);
    await this.openAdminUserSearch();
  }

  /**
   * Открывает результаты глобального поиска по Email пользователя; при необходимости входит администратором.
   */
  async openAdminUserSearch(): Promise<void> {
    const searchUrl = new URL(data.routes.search, data.credentials.baseUrl);
    searchUrl.searchParams.set('query', this.caseEmail);
    await test.step(`Открыть результаты поиска пользователя [путь=${data.routes.search}]`, async () => {
      // Под нагрузкой страница входа или поиска иногда отрисовывается пустой: повторяем открытие целиком.
      await expect(async () => {
        await this.page.goto(searchUrl.href, { timeout: data.pageTimeoutMs });
        await expect(this.loginEmailInput.or(this.statusValue)).toBeVisible({
          timeout: data.pageTimeoutMs,
        });
        if (await this.loginEmailInput.isVisible()) {
          await this.submitAdminLogin();
          await this.page.goto(searchUrl.href, { timeout: data.pageTimeoutMs });
        }
        await expect(this.statusValue).toBeVisible({ timeout: data.pageTimeoutMs });
      }).toPass({ timeout: data.pageRetryTimeoutMs });
    });
  }

  /**
   * Входит администратором через форму "LOG IN TO EZ LYNK" и ждёт перехода в портал.
   */
  async submitAdminLogin(): Promise<void> {
    await this.fill(this.loginEmailInput, data.credentials.adminEmail, { sensitive: true });
    await this.fill(this.loginPasswordInput, data.credentials.adminPassword, { sensitive: true });
    await this.page.waitForFunction((ms) => performance.now() >= ms, data.buttonClickDelayMs);
    await this.click(this.logInButton);
    await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.portal), {
      timeout: data.pageTimeoutMs,
      waitUntil: 'commit',
    });
  }

  /**
   * Проверяет, что ответ — сохранение статуса PUT /api/admin/user/<id>/disabled с нужным значением.
   * @param response Ответ браузера.
   * @param disabled true для "Not active", false для "Active".
   * @returns true для запроса сохранения статуса.
   */
  isStatusSave(response: Response, disabled: boolean): boolean {
    const request = response.request();
    if (request.method() !== 'PUT') return false;
    if (!data.api.statusSave.test(new URL(response.url()).pathname)) return false;
    return (request.postDataJSON() as { value?: boolean } | null)?.value === disabled;
  }

  /**
   * Шаги 1 и 3: открывает список "Status", выбирает пункт и ждёт сохранения статуса.
   * @param option Текст пункта ("Active" или "Not active").
   */
  async selectStatus(option: string): Promise<void> {
    const disabled = option === data.texts.notActive;
    await this.click(this.statusDropdown.locator('app-dropdown-match'));
    const saved = this.waitForResponse(this.page, (r) => this.isStatusSave(r, disabled));
    await this.click(this.findStatusOption(option));
    const response = await saved;
    if (!response.ok())
      throw new Error(`Сохранение статуса "${option}": HTTP ${response.status()}`);
  }

  /**
   * Выполняет вход логина пользователя кейса (общего для аккаунта техника и аккаунта флит-менеджера).
   * @returns Код ошибки ответа или "ok".
   */
  readUserLoginCode(): Promise<string> {
    return this.readLoginErrorCode(this.caseEmail);
  }

  /**
   * Читает роли аккаунтов, доступных пользователю кейса после входа (GET operation/info).
   * @returns Алиасы ролей аккаунтов.
   */
  readUserSessionRoles(): Promise<string[]> {
    return test.step(`Прочитать аккаунты сессии пользователя [запрос=${data.api.info}]`, async () => {
      const response = await this.request.get(
        new URL(data.api.info, data.credentials.baseUrl).href,
      );
      if (!response.ok()) return [];
      const info = (await response.json()) as OperationInfo;
      return (info.realms ?? []).flatMap((realm) =>
        (realm.userAccounts ?? []).map((account) => account.roleRealm?.alias ?? ''),
      );
    });
  }

  /**
   * Cleanup: если тест оставил пользователя в "Not active", возвращает "Active"; удаляет письма подтверждения.
   */
  async cleanUpStatusCase(): Promise<void> {
    try {
      if (this.statusChanged && this.caseEmail) {
        await this.openAdminUserSearch();
        if (data.texts.notActiveStatus.test(await this.statusValue.innerText())) {
          await this.selectStatus(data.texts.active);
        }
        this.statusChanged = false;
      }
    } catch (error) {
      test.info().annotations.push({
        type: 'cleanup-warning',
        description: `Статус "Active" не возвращён: ${String(error)}`,
      });
    } finally {
      await this.deleteConfirmMails().catch((error: unknown) => {
        test.info().annotations.push({
          type: 'cleanup-warning',
          description: `Письма подтверждения не удалены: ${String(error)}`,
        });
      });
    }
  }

  /**
   * Сценарий AA-901142-001: "Not active" и затем "Active" в карточке пользователя действуют на все его аккаунты.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkUserStatusAllAccounts({
    userStatusAllAccountsPage: admin,
    expectedResult,
  }: UserStatusAllAccountsFixtures): Promise<void> {
    // Шаг 1: в карточке пользователя в списке "Status" выбрать "Not active".
    admin.statusChanged = true;
    await admin.selectStatus(data.texts.notActive);

    // Шаг 2: статус в аккаунте техника (карточка) и в аккаунте флит-менеджера (вход того же логина).
    await admin.openAdminUserSearch();
    await admin.checkTextContains(
      admin.technicianAccount,
      data.technician.name,
      data.expected.notActive,
    );
    await admin.checkText(admin.statusValue, data.texts.notActiveStatus, data.expected.notActive);
    await admin.checkEqual(
      await admin.readUserLoginCode(),
      data.loginNotActiveCode,
      'Код входа логина аккаунтов техника и флит-менеджера',
      data.expected.notActive,
    );

    // Шаг 3: в списке "Status" выбрать "Active".
    await admin.selectStatus(data.texts.active);
    admin.statusChanged = false;

    // Шаг 4: статус в аккаунте техника (карточка) и в аккаунте флит-менеджера (вход того же логина).
    await admin.openAdminUserSearch();
    await admin.checkTextContains(admin.technicianAccount, data.technician.name, expectedResult);
    await admin.checkText(admin.statusValue, data.texts.activeStatus, expectedResult);
    await admin.checkEqual(
      await admin.readUserLoginCode(),
      data.loginOk,
      'Код входа логина аккаунтов техника и флит-менеджера',
      expectedResult,
    );
    const roles = await admin.readUserSessionRoles();
    await admin.checkEqual(
      roles.some((role) => data.roles.technician.test(role)),
      true,
      'Аккаунт техника доступен в сессии пользователя',
      expectedResult,
    );
    await admin.checkEqual(
      roles.some((role) => data.roles.fleetManager.test(role)),
      true,
      'Аккаунт флит-менеджера доступен в сессии пользователя',
      expectedResult,
    );
  }
}
