import { expect, test, type Locator } from '@playwright/test';
import { EMPLOYEE_ACCOUNT_PROFILE as data } from '../testdata/employeeAccountProfile.js';
import { ProfileAvatarUploadPage } from './ProfileAvatarUploadPage.js';

type EmployeeAccountProfileFixtures = Parameters<
  Parameters<typeof import('../testdata/employeeAccountProfileFixtures.js').test>[2]
>[0];

/** Данные профиля экрана "Login Information": подпись строки → показанное значение. */
export type ProfileData = Record<string, string>;

/** Ответ GET operation/info: роль текущего аккаунта пользователя. */
type AccountInfo = { user?: { roleRealm?: { alias?: string } } };

/** Экран "Login Information" техника B в своём аккаунте и в аккаунте "Employee at autotester". */
export class EmployeeAccountProfilePage extends ProfileAvatarUploadPage {
  /** Данные профиля в аккаунте техника, записанные перед шагом 1; null — ещё не записаны. */
  private ownProfileData: ProfileData | null = null;

  /** true, если тест мог переключить техника B в другой аккаунт — Cleanup возвращает свой. */
  private accountSwitched = false;

  /**
   * Читает учётные данные техника B из окружения.
   * @returns Адрес стенда, email, пароль и имя переменной учётки для отчёта.
   */
  protected override readCredentials(): {
    baseUrl: string;
    email: string;
    password: string;
    account: string;
  } {
    return data.credentials;
  }

  /**
   * Находит строки данных профиля экрана "Login Information" (подпись и значение).
   * @returns Локатор строк.
   */
  get profileRows(): Locator {
    return this.page.locator('app-pair');
  }

  /**
   * Находит текст поля "Name" в режиме просмотра.
   * @returns Локатор текста.
   */
  get namePreview(): Locator {
    return this.page.locator(
      'app-textarea.name-field p.textarea__content__field__field-item_text_preview',
    );
  }

  /**
   * Находит раскрытое левое боковое меню.
   * @returns Локатор меню.
   */
  get openedSidebar(): Locator {
    return this.page.locator('.sidebar.sidebar--open:visible').first();
  }

  /**
   * Находит кнопку открытия левого бокового меню (гамбургер).
   * @returns Локатор кнопки.
   */
  get sidebarToggle(): Locator {
    return this.page.locator('.sidebar-header .sidebar-item-left').first();
  }

  /**
   * Находит пункт "Roles Shared with Me" левого бокового меню.
   * @returns Локатор пункта.
   */
  get rolesSharedWithMeToggle(): Locator {
    return this.page
      .locator('a.dropdown-toggle.sidebar-item')
      .filter({ hasText: data.texts.rolesSharedWithMe });
  }

  /**
   * Находит пункт "Employee at autotester" раскрытого "Roles Shared with Me".
   * @returns Локатор пункта.
   */
  get employeeRoleItem(): Locator {
    return this.page
      .locator('li.account-item:visible')
      .filter({ hasText: data.texts.employeeRole });
  }

  /**
   * Находит иконку с аватаркой своей компании в левом боковом меню.
   * @returns Локатор пункта своей компании.
   */
  get ownCompanyItem(): Locator {
    return this.page.locator('a.sidebar-item[ng-click*="loginAsMainAccount"]');
  }

  /**
   * Находит кнопку "Got it!" подсказки о переключении приложений.
   * @returns Локатор кнопки.
   */
  get switchAppsHintButton(): Locator {
    return this.page.getByText(data.texts.switchAppsHint, { exact: true });
  }

  /**
   * Читает роль текущего аккаунта пользователя из GET operation/info.
   * @returns Алиас роли user.roleRealm.
   */
  async readCurrentRole(): Promise<string> {
    const response = await this.readAppLoadResponse(
      this.page,
      data.infoRequestPath,
      data.credentials.baseUrl,
    );
    if (!response.isOk) throw new Error(`GET ${data.infoRequestPath}: HTTP ${response.status}`);
    const info = response.body as AccountInfo;
    return info.user?.roleRealm?.alias ?? '';
  }

  /**
   * Дожидается смены текущего аккаунта на аккаунт с заданной ролью и загрузки портала.
   * @param alias Алиас роли ожидаемого аккаунта.
   */
  async waitForCurrentRole(alias: string): Promise<void> {
    await test.step(`Дождаться текущего аккаунта [роль=${alias}]`, async () => {
      await expect
        .poll(() => this.readCurrentRole(), {
          message: 'Роль текущего аккаунта (operation/info)',
          timeout: data.switchTimeoutMs,
        })
        .toBe(alias);
      await this.page
        .locator('body.global-loading')
        .waitFor({ state: 'detached', timeout: data.switchTimeoutMs });
    });
  }

  /** Открывает левое боковое меню кнопкой-гамбургером, если оно ещё не раскрыто. */
  async openSidebar(): Promise<void> {
    if (await this.openedSidebar.isVisible()) return;
    await this.click(this.sidebarToggle);
    await this.waitFor(this.openedSidebar);
  }

  /**
   * Переходит в свой аккаунт иконкой своей компании в левом боковом меню, если текущий аккаунт другой.
   */
  async selectOwnAccount(): Promise<void> {
    if ((await this.readCurrentRole()) === data.roles.own) return;
    await this.openSidebar();
    await this.click(this.ownCompanyItem);
    await this.waitForCurrentRole(data.roles.own);
  }

  /**
   * Шаг 1: открывает "Roles Shared with Me" в левом боковом меню и выбирает "Employee at autotester".
   */
  async selectEmployeeRole(): Promise<void> {
    await this.openSidebar();
    this.accountSwitched = true;
    await this.click(this.rolesSharedWithMeToggle);
    await this.click(this.employeeRoleItem);
    await this.waitForCurrentRole(data.roles.employee);
  }

  /**
   * Читает данные профиля экрана "Login Information": строки (подпись → значение), "Name" и фото профиля.
   * @returns Данные профиля.
   */
  async readProfileData(): Promise<ProfileData> {
    await this.waitFor(this.namePreview);
    return test.step(`Прочитать данные профиля [экран=${data.texts.loginInformation}]`, async () => {
      const rows = await this.profileRows.evaluateAll((pairs) =>
        pairs.map((pair) => {
          /**
           * Читает текст части строки профиля без лишних пробелов.
           * @param selector Селектор подписи или значения строки.
           * @returns Текст части строки.
           */
          const read = (selector: string) =>
            ((pair.querySelector(selector) as HTMLElement | null)?.innerText ?? '')
              .replace(/\s+/gu, ' ')
              .trim();
          return [read('app-pair-key'), read('app-pair-content')] as const;
        }),
      );
      const profile: ProfileData = Object.fromEntries(rows.filter(([key]) => key !== ''));
      profile['Name'] = (await this.namePreview.innerText()).trim();
      profile['Profile image'] = String(await this.profileImage.isVisible());
      return profile;
    });
  }

  /**
   * Проверяет с повторами, что экран показывает те же данные профиля; в отчёт попадают только
   * подписи несовпавших строк, значения (email) — нет.
   * @param expected Данные профиля, записанные в аккаунте техника.
   * @param expectedResult Текст ожидаемого результата.
   */
  checkProfileDataEqual(expected: ProfileData, expectedResult?: string): Promise<void> {
    return this.verify(
      `Проверить данные профиля [строк=${Object.keys(expected).length}]`,
      async () => {
        const actual = await this.readProfileData();
        const labels = [...new Set([...Object.keys(expected), ...Object.keys(actual)])];
        const mismatched = labels.filter((label) => actual[label] !== expected[label]);
        expect(
          mismatched,
          'Строки профиля, значения которых отличаются от аккаунта техника',
        ).toEqual([]);
      },
      expectedResult,
    );
  }

  /**
   * Возвращает данные профиля, записанные в аккаунте техника перед шагом 1.
   * @returns Записанные данные профиля.
   */
  readOwnProfileData(): ProfileData {
    if (!this.ownProfileData) throw new Error('Данные профиля техника B не записаны');
    return this.ownProfileData;
  }

  /**
   * Выполняет Preconditions: вход техником B в свой аккаунт, "Login info" из меню пользователя,
   * данные профиля записаны.
   */
  override async prepareCase(): Promise<void> {
    // Подсказка о переключении приложений может появиться поверх меню в любой момент.
    await this.page.addLocatorHandler(this.switchAppsHintButton, async () => {
      await this.click(this.switchAppsHintButton);
    });
    await this.logIn();
    this.accountSwitched = true;
    await this.selectOwnAccount();
    this.accountSwitched = false;
    await this.openLoginInfo();
    const profile = await this.readProfileData();
    if (Object.keys(profile).length <= 2)
      throw new Error('Подготовка: на "Login Information" не найдены строки профиля');
    this.ownProfileData = profile;
  }

  /**
   * Cleanup: иконкой с аватаркой своей компании возвращает техника B в его аккаунт.
   */
  async restoreOwnAccount(): Promise<void> {
    if (!this.accountSwitched) return;
    await this.selectOwnAccount();
    this.accountSwitched = false;
  }

  /**
   * Сценарий AA-901024-001: "Roles Shared with Me" → "Employee at autotester" → "Login info"
   * показывает те же данные профиля, что и в аккаунте техника.
   * @param fixtures Подготовленный экран "Login Information" и текст ожидаемого результата 2.1.
   */
  static async checkSameProfileData({
    employeeAccountProfilePage: page,
    expectedResult,
  }: EmployeeAccountProfileFixtures): Promise<void> {
    const ownProfile = page.readOwnProfileData();
    // Шаг 1: "Roles Shared with Me" → "Employee at autotester".
    await page.selectEmployeeRole();
    // Шаг 2: меню пользователя → "Login info".
    await page.openLoginInfo();
    // 2.1: те же данные профиля, что и в аккаунте техника.
    await page.checkProfileDataEqual(ownProfile, expectedResult);
  }
}
