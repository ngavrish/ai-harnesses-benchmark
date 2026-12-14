import { test, type Locator, type Page } from '@playwright/test';
import { SHARED_BASIC_ACCESS_MAPS as data } from '../testdata/sharedBasicAccessMaps.js';
import { expect } from '../ui/failureEvidence.js';
import { MethodTimeoutError } from '../ui/WebSynchronization.js';
import { formatExactText } from './EcuProfileReplacePage.js';
import { selectTechnicianPortal } from './SharedFullAccessMapsRecipient.js';
import { WebPageObject } from './WebPageObject.js';

/** Ответ списка корневой папки Cal ID получателя. */
type RecipientList = { profiles?: { id: number; name: string }[] };

/**
 * Техник-получатель B ("AAT-ECU Tech B") кейса AA-900685-001 в отдельной сессии браузера:
 * корневая папка Cal ID R672350BCA, расшаренный профиль кейса и его ECU Editor.
 */
export class SharedBasicAccessMapsRecipient extends WebPageObject {
  /** Вкладка ECU Editor получателя; открывается пунктом "Open in Editor" меню 3dot профиля. */
  private editor: Page | undefined;

  /** Идентификатор профиля кейса в списке получателя (у получателя своя копия со своим id). */
  private profileId: number | undefined;

  /**
   * Связывает получателя с браузерной страницей его отдельной сессии.
   * @param page Браузерная страница отдельного контекста браузера.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Выполняет действие получателя; при таймауте добавляет в ошибку название действия.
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
   * Находит строку профиля кейса в таблице корневой папки Cal ID получателя.
   * @returns Локатор строки профиля.
   */
  get profileRow(): Locator {
    if (this.profileId === undefined)
      throw new Error('Профиль кейса не найден у получателя в Preconditions');
    return this.page
      .locator(`app-table-body-row[test-id="ecu_profile_id_${this.profileId}"]`)
      .first();
  }

  /**
   * Возвращает открытую вкладку ECU Editor получателя.
   * @returns Страница редактора.
   */
  get editorPage(): Page {
    if (!this.editor) throw new Error('ECU Editor получателя не открыт');
    return this.editor;
  }

  /**
   * Находит заголовки всех узлов дерева мап ECU Editor получателя.
   * @returns Локатор заголовков узлов.
   */
  get treeNodeTitles(): Locator {
    return this.editorPage.locator(data.treeNodeTitles);
  }

  /**
   * Находит плейсхолдер Basic access вместо списка мап ECU Editor получателя.
   * @returns Локатор текста плейсхолдера.
   */
  get editorPlaceholder(): Locator {
    // Плейсхолдеров панели несколько (избранное и т. п.): нужен видимый текст Basic access.
    return this.editorPage
      .locator('.menu-favorites-panel-placeholder span:visible')
      .filter({ hasText: data.placeholderMarker });
  }

  /**
   * Находит корень дерева мап по заголовку ("ECM MAPS").
   * @param name Заголовок корня.
   * @returns Локатор корня дерева.
   */
  getMapRoot(name: string): Locator {
    return this.editorPage.locator('.root-catalog').filter({
      has: this.editorPage.locator('.nav-menu-header', { hasText: formatExactText(name) }),
    });
  }

  /**
   * Открывает путь стенда с увеличенным тайм-аутом загрузки страницы.
   * @param path Путь внутри веб-приложения.
   */
  async openRoute(path: string): Promise<void> {
    await test.step(`Открыть страницу стенда [путь=${path}]`, async () => {
      await this.page.goto(new URL(path, data.recipientCredentials.baseUrl).href, {
        timeout: data.slowResponseTimeoutMs,
        waitUntil: 'domcontentloaded',
      });
    });
  }

  /**
   * Выполняет вход техником B и выбирает портал TECHNICIAN.
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.recipientCredentials;
    const emailInput = this.page.locator('input[name="email"]');
    await test.step(`Открыть форму входа [учётная_запись=${'TECH_B_EMAIL'}]`, async () => {
      // Полная загрузка стенда бывает дольше минуты: достаточно DOM и поля email.
      await this.page.goto(baseUrl, {
        timeout: data.slowResponseTimeoutMs,
        waitUntil: 'domcontentloaded',
      });
      await emailInput.waitFor({ timeout: data.slowResponseTimeoutMs });
    });
    await this.fill(emailInput, email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, {
        timeout: data.slowResponseTimeoutMs,
        waitUntil: 'commit',
      });
    });
    await selectTechnicianPortal(this.page);
  }

  /**
   * Читает id профиля кейса в корневой папке Cal ID получателя через API списка с параметрами UI.
   * @returns Идентификаторы профилей с именем профиля кейса.
   */
  async readCaseProfileIds(): Promise<number[]> {
    const path = `${data.api.list}?${data.api.listQuery}`;
    return test.step(`Прочитать список папки получателя [путь=${path}]`, async () => {
      const response = await this.page.request.get(
        new URL(path, data.recipientCredentials.baseUrl).href,
      );
      if (!response.ok()) throw new Error(`GET ${path}: HTTP ${response.status()}`);
      const { profiles = [] } = (await response.json()) as RecipientList;
      return profiles.filter((item) => item.name === data.profileName).map((item) => item.id);
    });
  }

  /**
   * Preconditions получателя: находит расшаренный профиль кейса по имени и открывает корневую папку
   * Cal ID ("ECU Profiles") как стартовую страницу.
   */
  async prepareSharedProfile(): Promise<void> {
    let ids: number[] = [];
    await test.step(`Дождаться профиля кейса у получателя [профиль=${data.profileName}]`, () =>
      expect
        .poll(
          async () => {
            ids = await this.readCaseProfileIds();
            return ids.length;
          },
          { timeout: data.slowResponseTimeoutMs },
        )
        .toBe(1));
    this.profileId = ids.at(0);
    await this.openRoute(data.routes.publicFolder);
    await test.step(`Дождаться строки профиля получателя [профиль=${data.profileName}]`, () =>
      this.profileRow.waitFor({ timeout: data.slowResponseTimeoutMs }));
  }

  /**
   * Открывает профиль кейса в ECU Editor: меню 3dot строки профиля → "Open in Editor" (новая вкладка).
   */
  async openProfileInEditor(): Promise<void> {
    await this.closeEditor();
    const row = this.profileRow;
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon').first());
    const opened = this.page.context().waitForEvent('page', { timeout: data.editorTimeoutMs });
    opened.catch(() => undefined);
    await this.click(
      this.page
        .locator('.dropdown-container app-context-menu-item')
        .filter({ hasText: formatExactText(data.menu.openInEditor) }),
    );
    this.editor =
      await test.step(`Дождаться вкладки ECU Editor [профиль=${data.profileName}]`, () => opened);
  }

  /**
   * Дожидается плейсхолдера Basic access в ECU Editor: редактор грузится дольше обычного ожидания.
   */
  async waitForPlaceholder(): Promise<void> {
    const placeholder = this.editorPlaceholder.first();
    await test.step(`Дождаться плейсхолдера ECU Editor [локатор=${placeholder}]`, () =>
      placeholder.waitFor({ timeout: data.editorTimeoutMs }));
  }

  /**
   * Закрывает вкладку ECU Editor получателя без сохранения, если она открыта.
   */
  async closeEditor(): Promise<void> {
    const editor = this.editor;
    if (!editor) return;
    this.editor = undefined;
    await test.step(`Закрыть вкладку ECU Editor [профиль=${data.profileName}]`, () =>
      editor.close());
  }
}
