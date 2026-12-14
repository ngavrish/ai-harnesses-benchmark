import { expect, test, type Locator, type Page } from '@playwright/test';
import { SWITCH_CUSTOM_CONFIG as data } from '../testdata/switchCustomConfig.js';
import { MethodTimeoutError } from '../ui/WebSynchronization.w6.js';
import { WebPageObject } from './WebPageObject.w6.js';

/** Конфигурации ECU-профиля из ответа GET /api/ECUProfile/<id>. */
export type ProfileConfigFields = {
  ecmConfigFile: { id?: number; name?: string; type?: string } | null;
  tcmConfigFile: { id?: number; name?: string; type?: string } | null;
};

/**
 * Состояние вкладки "BINARIES & CONFIGURATIONS" профиля: текст вкладки, конфигурации из API и (для шары)
 * заголовки деревьев карт ECU Editor, которые зависят от типа текущих конфигураций.
 */
export type FilesTabSnapshot = {
  text: string;
  configs: ProfileConfigFields;
  editorHeaders?: string[];
};

/**
 * Техник-получатель B кейса AA-900496-001 в отдельной сессии браузера: расшаренный профиль
 * в корневой Public-папке Cal ID F_SUPERDUTY_1112_67LCA и его вкладка "BINARIES & CONFIGURATIONS".
 */
export class SwitchCustomConfigRecipient extends WebPageObject {
  /** Идентификатор расшаренного профиля в аккаунте получателя (у получателя своя запись профиля). */
  private sharedProfileId: number | undefined;

  /**
   * Связывает получателя с браузерной страницей его отдельной сессии.
   * @param page Браузерная страница отдельного контекста браузера.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Выполняет действие получателя; при таймауте добавляет в ошибку название действия и локатор.
   * @param name Описание действия в отчёте.
   * @param operation Асинхронная операция.
   * @param delayBefore Нужно ли выдержать задержку перед действием.
   * @returns Результат операции.
   */
  protected override async performAction<T>(
    name: string,
    operation: () => Promise<T>,
    delayBefore = false,
  ): Promise<T> {
    try {
      return await super.performAction(name, operation, delayBefore);
    } catch (error) {
      if (error instanceof MethodTimeoutError)
        throw new MethodTimeoutError(`${error.message}: ${name}`, { cause: error });
      throw error;
    }
  }

  /**
   * Возвращает идентификатор расшаренного профиля у получателя.
   * @returns Идентификатор профиля.
   */
  get sharedId(): number {
    if (this.sharedProfileId === undefined)
      throw new Error(`Расшаренный профиль "${data.sourceName}" не найден у получателя`);
    return this.sharedProfileId;
  }

  /**
   * Находит содержимое вкладки "BINARIES & CONFIGURATIONS" профиля.
   * @returns Локатор контейнера вкладки.
   */
  get filesTab(): Locator {
    return this.page.locator('app-container.container-ecu-profile-files');
  }

  /**
   * Находит блок файла калибровки на вкладке "BINARIES & CONFIGURATIONS" (рисуется после загрузки профиля).
   * @returns Локатор первого блока вкладки.
   */
  get filesTabFirstPanel(): Locator {
    return this.filesTab.locator(':scope > app-panel').first();
  }

  /**
   * Открывает путь стенда с увеличенным тайм-аутом загрузки страницы.
   * @param path Путь внутри веб-приложения.
   */
  async openRoute(path: string): Promise<void> {
    await test.step(`Открыть страницу стенда [путь=${path}]`, async () => {
      await this.page.goto(new URL(path, data.recipientCredentials.baseUrl).href, {
        timeout: data.loginTimeoutMs,
      });
    });
  }

  /**
   * Выполняет вход техником B и выбирает портал TECHNICIAN, если вход привёл на выбор портала.
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.recipientCredentials;
    await test.step(`Открыть форму входа [учётная_запись=${'TECH_B_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.loginTimeoutMs });
    });
    if (!this.page.url().includes(data.routes.onboarding)) return;
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitFor(this.page.locator('a[href*="play.google.com"]').first());
    await this.click(this.page.getByText('Access now', { exact: true }).first());
    await test.step(`Дождаться выхода из выбора портала [путь=${data.routes.onboarding}]`, async () => {
      await this.page.waitForURL(
        (url) =>
          url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding),
        { timeout: data.loginTimeoutMs, waitUntil: 'commit' },
      );
    });
  }

  /**
   * Читает профили корневой Public-папки Cal ID получателя через API списка с параметрами UI.
   * @returns Профили корневой папки Cal ID.
   */
  async readRootProfiles(): Promise<{ id: number; name: string }[]> {
    const path = `${data.api.publicList}?${data.api.listQuery}`;
    return test.step(`Прочитать список папки получателя [путь=${path}]`, async () => {
      const response = await this.page.request.get(
        new URL(path, data.recipientCredentials.baseUrl).href,
      );
      if (!response.ok()) throw new Error(`GET ${path}: HTTP ${response.status()}`);
      return (
        ((await response.json()) as { profiles?: { id: number; name: string }[] }).profiles ?? []
      );
    });
  }

  /**
   * Preconditions получателя: дожидается расшаренного профиля в корне Cal ID (шара появляется
   * с задержкой) и запоминает его id.
   */
  async resolveSharedProfile(): Promise<void> {
    const name = data.sourceName;
    await test.step(`Дождаться профиля в корне получателя [профиль=${name}, ожидание_мс=${data.recipientWaitMs}]`, () =>
      expect
        .poll(async () => (await this.readRootProfiles()).some((item) => item.name === name), {
          message: `расшаренный профиль "${name}" появился в корне Cal ID получателя`,
          intervals: [data.recipientPollMs],
          timeout: data.recipientWaitMs,
        })
        .toBe(true));
    const profile = (await this.readRootProfiles()).find((item) => item.name === name);
    if (!profile) throw new Error(`Нет профиля "${name}" в корне Cal ID получателя`);
    this.sharedProfileId = profile.id;
  }

  /**
   * Читает конфигурации расшаренного профиля через API в сессии получателя.
   * @returns Поля ecmConfigFile и tcmConfigFile профиля.
   */
  async readConfigFields(): Promise<ProfileConfigFields> {
    const path = data.api.buildProfile(this.sharedId);
    return test.step(`Прочитать конфигурации профиля получателя [путь=${path}]`, async () => {
      const response = await this.page.request.get(
        new URL(path, data.recipientCredentials.baseUrl).href,
      );
      if (!response.ok()) throw new Error(`GET ${path}: HTTP ${response.status()}`);
      const body = (await response.json()) as Partial<ProfileConfigFields>;
      return {
        ecmConfigFile: body.ecmConfigFile ?? null,
        tcmConfigFile: body.tcmConfigFile ?? null,
      };
    });
  }

  /**
   * Открывает вкладку "BINARIES & CONFIGURATIONS" расшаренного профиля и дожидается её блоков.
   */
  async openSharedFilesTab(): Promise<void> {
    const path = data.api.buildProfile(this.sharedId);
    const loaded = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname.toLowerCase() === path.toLowerCase() &&
        response.ok(),
      { timeout: data.slowResponseTimeoutMs },
    );
    loaded.catch(() => undefined);
    await this.openRoute(data.routes.buildProfileTab('public', this.sharedId, 'files'));
    await test.step(`Дождаться загрузки профиля получателя [путь=${path}]`, () => loaded);
    await this.waitFor(this.filesTabFirstPanel);
  }

  /**
   * Читает отображаемый текст вкладки "BINARIES & CONFIGURATIONS" расшаренного профиля.
   * @returns Текст вкладки.
   */
  async readFilesTabText(): Promise<string> {
    const tab = this.filesTab;
    return test.step(`Прочитать текст вкладки профиля получателя [локатор=${tab}]`, async () =>
      (await tab.innerText()).trim());
  }

  /**
   * Запоминает вкладку "BINARIES & CONFIGURATIONS" расшаренного профиля до переключения конфигураций.
   * @returns Текст вкладки, конфигурации профиля из API и заголовки карт ECU Editor.
   */
  async snapshotSharedFilesTab(): Promise<FilesTabSnapshot> {
    await this.openSharedFilesTab();
    return {
      text: await this.readFilesTabText(),
      configs: await this.readConfigFields(),
      editorHeaders: await this.readEditorHeaders(),
    };
  }

  /**
   * Открывает расшаренный профиль в ECU Editor в отдельной вкладке получателя, читает заголовки деревьев
   * карт ("ECM MAPS"/"CUSTOM ECM MAPS" и т. п. — по типу текущих конфигураций) и закрывает вкладку.
   * На вкладке "BINARIES & CONFIGURATIONS" получателя блока конфигураций нет, поэтому это видимый
   * признак конфигураций шары.
   * @returns Заголовки деревьев карт в порядке отображения.
   */
  async readEditorHeaders(): Promise<string[]> {
    const path = data.routes.buildEditor(this.sharedId);
    return test.step(`Прочитать заголовки карт ECU Editor получателя [путь=${path}]`, async () => {
      const editor = await this.page.context().newPage();
      try {
        await editor.goto(new URL(path, data.recipientCredentials.baseUrl).href, {
          timeout: data.editorLoadTimeoutMs,
        });
        const headers = editor.locator('.nav-menu-header');
        // У профиля ECM и TCM: дерево готово, когда отрисованы оба заголовка.
        await headers.nth(1).waitFor({ timeout: data.editorLoadTimeoutMs });
        return (await headers.allInnerTexts()).map((text) => text.trim());
      } finally {
        await editor.close();
      }
    });
  }
}
