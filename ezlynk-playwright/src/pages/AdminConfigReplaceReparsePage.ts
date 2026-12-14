import { test, type Locator, type Page } from '@playwright/test';
import { ADMIN_CONFIG_REPLACE_REPARSE as data } from '../testdata/adminConfigReplaceReparse.js';
import { ECU_PROFILE_BINARY_DOWNLOAD as tech } from '../testdata/ecuProfileBinaryDownload.js';
import type { AdminConfigReplaceReparseAdmin } from './AdminConfigReplaceReparseAdmin.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w2.js';

type AdminConfigReplaceReparseFixtures = Parameters<
  Parameters<typeof import('../testdata/adminConfigReplaceReparseFixtures.js').test>[2]
>[0];

/** Ответ GET /api/ECUProfile/<id>: конфигурация ECM профиля. */
type ProfileInfo = { name?: string; ecmConfigFile?: { name?: string } | null };

/**
 * Техник A кейса AA-900680-001: DRAFT-копия "AAT-REAL RAM 4MB" (profile_1), открытие её в ECU Editor
 * после замены конфигурации администратором и окно повторного разбора профиля.
 */
export class AdminConfigReplaceReparsePage extends EcuProfileBinaryDownloadPage {
  /** Id копии profile_1, созданной этим прогоном. */
  private profileId: number | undefined;

  /** Вкладка или страница, на которой открыт ECU Editor. */
  private editorPage: Page | undefined;

  /** Выполнен ли вход техника (без него Cleanup копии не нужен). */
  private sessionReady = false;

  /**
   * Связывает страницу кейса с браузерной страницей техника A и объектом администратора.
   * @param page Браузерная страница теста.
   * @param admin Администратор кейса в отдельном контексте.
   */
  constructor(
    page: Page,
    readonly admin: AdminConfigReplaceReparseAdmin,
  ) {
    super(page);
  }

  /**
   * Находит строку копии profile_1 в списке DRAFT Cal ID.
   * @returns Локатор строки.
   */
  get profileRow(): Locator {
    return this.page.locator('app-table-body-row').filter({
      has: this.page.locator('.profile-name-link', { hasText: data.profileName }),
    });
  }

  /**
   * Находит окно "Create a copy".
   * @returns Локатор окна копирования.
   */
  get copyModal(): Locator {
    return this.page.locator(data.selectors.copyModal);
  }

  /**
   * Находит опцию открытого меню 3dot по названию.
   * @param title Название опции.
   * @returns Локатор опции.
   */
  getMenuOption(title: RegExp): Locator {
    return this.page.locator('app-context-menu-item').filter({ hasText: title });
  }

  /**
   * Находит видимый заголовок окна повторного разбора профиля в ECU Editor.
   * @param editor Страница ECU Editor.
   * @returns Локатор видимого заголовка.
   */
  getReparseHeader(editor: Page): Locator {
    return editor.locator(`${data.selectors.reparseHeader}:visible`);
  }

  /**
   * Находит видимый итог повторного разбора: успех или ошибку.
   * @param editor Страница ECU Editor.
   * @returns Локатор блока итога.
   */
  getReparseResult(editor: Page): Locator {
    return editor.locator(
      `${data.selectors.reparseSuccess}:visible, ${data.selectors.reparseFailed}:visible`,
    );
  }

  /**
   * Возвращает страницу открытого ECU Editor.
   * @returns Страница ECU Editor.
   */
  get knownEditorPage(): Page {
    if (!this.editorPage) throw new Error('ECU Editor не открыт');
    return this.editorPage;
  }

  /**
   * Открывает список DRAFT Cal ID R672350BCA.
   */
  async openDraftList(): Promise<void> {
    await this.openRoute(data.draftRoute);
    await this.waitFor(this.page.locator('app-table-body-row').first());
  }

  /**
   * Находит id копии profile_1 в списке DRAFT по атрибуту строки.
   * @returns Id копии либо undefined, если копии нет.
   */
  async findProfileId(): Promise<number | undefined> {
    await this.openDraftList();
    if ((await this.profileRow.count()) === 0) return undefined;
    const testId = await this.getAttribute(this.profileRow.first(), data.selectors.rowIdAttribute, {
      required: true,
    });
    const id = data.rowIdPattern.exec(testId)?.[1];
    if (!id)
      throw new Error(`Неожиданный ${data.selectors.rowIdAttribute} строки копии: ${testId}`);
    return Number(id);
  }

  /**
   * Preconditions: техник A делает DRAFT-копию "AAT-REAL RAM 4MB" с именем profile_1 (без "Open in editor")
   * и проверяет, что копия ссылается на конфигурацию администратора кейса.
   */
  async createProfileCopy(): Promise<void> {
    await this.logIn();
    this.sessionReady = true;
    await this.openRoute(data.sourceProfile.route);
    await this.checkTitle(this.page, new RegExp(`^${data.sourceProfile.name} - `));
    await this.click(this.page.locator('app-context-menu .dropdown-icon').first());
    await this.click(this.getMenuOption(data.copyOption));
    await this.fill(this.copyModal.locator('input[formcontrolname="name"]'), data.profileName);
    if ((await this.copyModal.locator(data.selectors.openInEditorChecked).count()) > 0)
      await this.click(this.copyModal.locator(data.selectors.openInEditorIcon));
    await this.checkElementCount(this.copyModal.locator(data.selectors.openInEditorChecked), 0);
    const created = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.copyProfile,
      { timeout: data.slowApiTimeoutMs },
    );
    created.catch(() => undefined);
    await this.click(this.copyModal.locator('app-button').filter({ hasText: data.createButton }));
    // Стенд может ответить "REQUEST NOT COMPLETED", хотя копия создаётся: ищем её по имени в DRAFT.
    await test.step(`Дождаться копирования профиля [имя=${data.profileName}]`, async () => {
      await created.catch(() => undefined);
    });
    this.profileId = await this.findProfileId();
    if (this.profileId === undefined) throw new Error(`Копия "${data.profileName}" не создана`);
    const info = await test.step(`Прочитать профиль [id=${this.profileId}]`, async () => {
      const response = await this.page.request.get(
        new URL(`${data.api.profile}${this.profileId}`, tech.credentials.baseUrl).href,
        { timeout: data.loadTimeoutMs },
      );
      if (!response.ok()) throw new Error(`GET профиля: HTTP ${response.status()}`);
      return (await response.json()) as ProfileInfo;
    });
    await this.checkEqual(
      info.ecmConfigFile?.name,
      this.admin.configurationName,
      'ECM-конфигурация profile_1',
    );
  }

  /**
   * Шаг 1: открывает profile_1 в ECU Editor (3dot строки → "Open in Editor") и дожидается окончания
   * повторного разбора.
   */
  async openProfileInEditor(): Promise<void> {
    await this.openDraftList();
    await this.hover(this.profileRow);
    await this.click(this.profileRow.locator('app-context-menu .dropdown-icon'));
    const popup = this.page.context().waitForEvent('page', { timeout: data.loadTimeoutMs });
    popup.catch(() => undefined);
    await this.click(this.getMenuOption(data.openInEditorOption));
    this.editorPage =
      await test.step(`Дождаться открытия ECU Editor [профиль=${data.profileName}]`, () =>
        Promise.race([
          popup,
          this.page
            .waitForURL(data.routes.editor, { timeout: data.loadTimeoutMs })
            .then(() => this.page),
        ]));
    await this.checkUrl(this.knownEditorPage, new RegExp(`/wp/ecueditor/${this.profileId}`));
    await test.step(`Дождаться завершения повторного разбора [профиль=${data.profileName}]`, async () => {
      await this.getReparseResult(this.knownEditorPage).waitFor({ timeout: data.reparseTimeoutMs });
    });
  }

  /**
   * Cleanup: закрывает ECU Editor и удаляет копию profile_1.
   */
  async cleanUp(): Promise<void> {
    if (!this.sessionReady) return;
    const editor = this.editorPage;
    if (editor && editor !== this.page) {
      await test.step(`Закрыть вкладку ECU Editor [адрес=${editor.url()}]`, () => editor.close());
    }
    this.editorPage = undefined;
    const id = await this.findProfileId();
    if (id === undefined) return;
    await this.hover(this.profileRow);
    await this.click(this.profileRow.locator('app-context-menu .dropdown-icon'));
    await this.click(this.getMenuOption(data.deleteOption));
    const dialog = this.page
      .locator('app-modal-responsive')
      .filter({ hasText: /delete/i })
      .last();
    const deleted = this.page.waitForResponse(
      (response) => response.request().method() === 'DELETE',
      { timeout: data.loadTimeoutMs },
    );
    await this.click(dialog.locator('app-button').filter({ hasText: data.deleteButton }));
    await test.step(`Дождаться удаления копии [id=${id}]`, async () => {
      const response = await deleted;
      if (!response.ok()) throw new Error(`Удаление копии вернуло ${response.status()}`);
    });
    this.profileId = undefined;
  }

  /**
   * Сценарий AA-900680-001: после замены конфигурации администратором profile_1 при открытии в ECU Editor
   * разбирается заново и показывает окно "ECU Profile was updated successfully".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkProfileUpdated({
    adminConfigReplaceReparsePage: page,
    expectedResult,
  }: AdminConfigReplaceReparseFixtures): Promise<void> {
    // Шаг 1: открыть profile_1 в ECU Editor и дождаться завершения повторного разбора.
    await page.openProfileInEditor();
    const header = page.getReparseHeader(page.knownEditorPage);
    // 1.1: всплывающее окно "ECU Profile was updated successfully".
    await page.checkVisibility(
      page.knownEditorPage.locator(`${data.selectors.reparseSuccess}:visible`),
      data.expected.updated,
    );
    await page.checkText(header, data.updatedText, expectedResult);
  }
}
