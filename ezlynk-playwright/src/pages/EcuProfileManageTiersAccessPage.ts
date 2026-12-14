import { test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_MANAGE_TIERS_ACCESS as data } from '../testdata/ecuProfileManageTiersAccess.js';
import { EcuProfileCreationPage } from './EcuProfileCreationPage.js';
import { findSeededProfile } from '../testdata/seededProfiles.js';

type ManageTiersAccessFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileManageTiersAccessFixtures.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Меню профиля в шапке ECU Editor (отдельная вкладка браузера) для собственного профиля техника A
 * и профиля, расшаренного техником B; техник B авторизован в отдельном контексте браузера.
 */
export class EcuProfileManageTiersAccessPage extends EcuProfileCreationPage {
  /** Вкладка ECU Editor; открывается пунктом "Open in Editor" меню 3dot профиля. */
  private editor: Page | undefined;

  /** Отдельный контекст браузера с сессией техника B. */
  private technicianBContext: BrowserContext | undefined;

  /** Идентификаторы профилей кейса, найденные по имени в Preconditions. */
  private readonly profileIds = new Map<string, number>();

  /**
   * Возвращает вкладку ECU Editor.
   * @returns Браузерная страница редактора.
   */
  get editorPage(): Page {
    if (!this.editor) throw new Error('ECU Editor не открыт');
    return this.editor;
  }

  /**
   * Находит кнопку 3dot на вкладке INFO профиля.
   * @returns Локатор иконки меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-icon');
  }

  /**
   * Находит корень дерева мап редактора: признак загруженного ECU Editor.
   * @returns Локатор заголовка корня дерева.
   */
  get editorTreeRoot(): Locator {
    return this.editorPage.locator('.root-catalog .nav-menu-header-container').first();
  }

  /**
   * Находит кнопку с именем профиля в шапке ECU Editor.
   * @returns Локатор кнопки меню профиля.
   */
  get editorMenuButton(): Locator {
    return this.editorPage.locator('.ecu-editor-main-menu .dropdown-toggle');
  }

  /**
   * Находит пункт меню профиля ECU Editor по точному тексту.
   * @param text Текст пункта меню.
   * @returns Локатор пункта меню.
   */
  getEditorMenuOption(text: string): Locator {
    return this.editorPage
      .locator('.ecu-editor-main-menu .dropdown-menu li')
      .filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит пункт "Profile info" меню профиля ECU Editor: признак открытого меню.
   * @returns Локатор пункта меню.
   */
  get profileInfoOption(): Locator {
    return this.getEditorMenuOption(data.menu.profileInfo);
  }

  /**
   * Находит пункт "Manage tiers" меню профиля ECU Editor.
   * @returns Локатор пункта меню.
   */
  get manageTiersOption(): Locator {
    return this.getEditorMenuOption(data.menu.manageTiers);
  }

  /**
   * Возвращает идентификатор профиля кейса, найденный в Preconditions.
   * @param name Имя профиля.
   * @returns Идентификатор профиля.
   */
  getProfileId(name: string): number {
    const id = this.profileIds.get(name);
    if (id === undefined)
      throw new Error(`Идентификатор профиля ${name} не найден в Preconditions`);
    return id;
  }

  /**
   * Выполняет вход техником B в отдельном контексте браузера и выбирает портал TECHNICIAN.
   */
  async logInTechnicianB(): Promise<void> {
    const browser = this.page.context().browser();
    if (!browser) throw new Error('Браузер теста недоступен для отдельной сессии техника B');
    const context = await browser.newContext({ baseURL: data.baseUrl });
    this.technicianBContext = context;
    const page = await context.newPage();
    const { email, password } = data.technicianB;
    await test.step(`Открыть форму входа [учётная_запись=${'TECH_B_EMAIL'}]`, async () => {
      await page.goto(data.baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа техника B в портал [путь=${'/wp/'}]`, async () => {
      await page.waitForURL(/\/wp\//, { timeout: data.loginTimeoutMs });
    });
    if (page.url().includes(data.routes.onboarding)) {
      // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
      await this.waitForPortalChooser(page);
      await this.click(page.getByText('Access now', { exact: true }).first());
      await test.step(`Дождаться выхода из выбора портала [путь=${data.routes.onboarding}]`, () =>
        page.waitForURL(
          (url) =>
            url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding),
          { timeout: data.loginTimeoutMs, waitUntil: 'commit' },
        ));
    }
    await this.checkUrl(page, /\/wp\/(?!onboarding)/);
  }

  /**
   * Находит идентификаторы профилей кейса по точному имени в корне Cal ID вкладки PUBLIC.
   */
  async resolveProfileIds(): Promise<void> {
    for (const name of [data.ownProfileName, data.sharedProfileName]) {
      const profile = findSeededProfile(name);
      if (!profile) throw new Error(`Профиль "${name}" не засеянный: нет постоянного id`);
      this.profileIds.set(name, profile.id);
    }
  }

  /**
   * Открывает профиль в ECU Editor пунктом "Open in Editor" меню 3dot вкладки INFO на PUBLIC;
   * редактор открывается в новой вкладке браузера, предыдущая вкладка редактора закрывается.
   * @param name Имя профиля кейса.
   */
  async openProfileInEditor(name: string): Promise<void> {
    await this.closeEditorTabs();
    const id = this.getProfileId(name);
    await this.openRoute(`${data.routes.publicFolder}/profile/${id}/info`);
    await this.waitFor(this.profileMenuButton);
    const opened = this.page.context().waitForEvent('page', { timeout: data.editorTimeoutMs });
    opened.catch(() => undefined);
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(data.options.openInEditor));
    const editor = await test.step(`Дождаться вкладки ECU Editor [id=${id}]`, () => opened);
    this.editor = editor;
    await test.step(`Дождаться адреса ECU Editor [путь=${data.routes.editor + id}]`, () =>
      editor.waitForURL((url) => url.pathname === `${data.routes.editor}${id}`, {
        timeout: data.editorTimeoutMs,
      }));
    await test.step(`Дождаться элемента редактора [локатор=${this.editorTreeRoot}]`, () =>
      this.editorTreeRoot.waitFor({ state: 'visible', timeout: data.editorTimeoutMs }));
    await this.checkUrl(editor, new RegExp(`${data.routes.editor}${id}(?:[/?#]|$)`));
  }

  /**
   * Нажимает кнопку с именем профиля в шапке ECU Editor и дожидается открытого меню.
   */
  async openEditorMenu(): Promise<void> {
    await this.click(this.editorMenuButton);
    await this.waitFor(this.profileInfoOption);
  }

  /**
   * Закрывает все вкладки ECU Editor без сохранения.
   */
  async closeEditorTabs(): Promise<void> {
    const editor = this.editor;
    this.editor = undefined;
    if (editor && !editor.isClosed())
      await test.step(`Закрыть вкладку ECU Editor [путь=${new URL(editor.url()).pathname}]`, () =>
        editor.close());
    for (const tab of this.page.context().pages()) {
      if (tab === this.page || !tab.url().includes(data.routes.editor)) continue;
      await test.step(`Закрыть вкладку ECU Editor [путь=${new URL(tab.url()).pathname}]`, () =>
        tab.close());
    }
  }

  /**
   * Закрывает отдельный контекст браузера техника B.
   */
  async closeTechnicianBContext(): Promise<void> {
    const context = this.technicianBContext;
    this.technicianBContext = undefined;
    if (context)
      await test.step(`Закрыть сессию техника B [учётная_запись=${'TECH_B_EMAIL'}]`, () =>
        context.close());
  }

  /**
   * Выполняет Preconditions: вход техником A, вход техником B в отдельной сессии, поиск профилей
   * кейса по имени, стартовая страница "ECU Profiles".
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await this.logInTechnicianB();
    await this.resolveProfileIds();
    await this.openRoute(data.routes.ecuProfiles);
    await this.checkUrl(this.page, new RegExp(data.routes.ecuProfiles));
  }

  /**
   * Выполняет Cleanup: закрывает ECU Editor без сохранения и сессию техника B.
   */
  override async cleanUpCase(): Promise<void> {
    // Отдельные шаги: ошибка одного не должна пропустить остальные.
    await cleanUpAll([() => this.closeEditorTabs(), () => this.closeTechnicianBContext()]);
  }

  /**
   * Сценарий AA-900695-001: "Manage tiers" есть в меню профиля ECU Editor только для своего профиля.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkManageTiersAccess({
    manageTiersAccessPage: page,
    expectedResult,
  }: ManageTiersAccessFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: открыть собственный профиль в ECU Editor.
    await page.openProfileInEditor(data.ownProfileName);
    await page.checkText(
      page.editorMenuButton,
      formatExactText(data.ownProfileName),
      expected.ownOpened,
    );

    // Шаг 2: меню профиля в шапке редактора.
    await page.openEditorMenu();
    await page.checkVisibility(page.manageTiersOption, expected.ownHasManageTiers);

    // Шаг 3: открыть профиль, расшаренный техником B.
    await page.openProfileInEditor(data.sharedProfileName);
    await page.checkText(
      page.editorMenuButton,
      formatExactText(data.sharedProfileName),
      expected.sharedOpened,
    );

    // Шаг 4: меню профиля; "Profile info" видим — меню открыто и профиль загружен.
    await page.openEditorMenu();
    await page.checkVisibility(page.profileInfoOption);
    // Пункты меню зависят от прав на профиль (ng-if): "Create editable copy" появляется только после
    // их расчёта — отсутствие "Manage tiers" проверяется на полностью отрисованном меню.
    await page.checkVisibility(page.getEditorMenuOption(data.menu.createEditableCopy));
    await page.checkElementCount(page.manageTiersOption, 0, expectedResult);
  }
}
