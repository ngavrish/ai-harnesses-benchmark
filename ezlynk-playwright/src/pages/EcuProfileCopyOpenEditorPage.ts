import { test, type Locator, type Page } from '@playwright/test';
import { ECU_PROFILE_COPY_OPEN_EDITOR as data } from '../testdata/ecuProfileCopyOpenEditor.js';
import { EcuProfileCreationPage } from './EcuProfileCreationPage.js';
import { findSeededProfile } from '../testdata/seededProfiles.js';

type CopyOpenEditorFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCopyOpenEditorFixtures.js').test>[2]
>[0];

/**
 * Корень Cal ID F_SUPERDUTY_1112_67LCA, меню 3dot строки профиля, окно "Create a copy" и вкладка
 * ECU Editor созданной копии; подготовка и уборка кейса AA-900478-001.
 */
export class EcuProfileCopyOpenEditorPage extends EcuProfileCreationPage {
  private sessionReady = false;

  /** Идентификатор исходного профиля "AAT-REAL pub 5". */
  private sourceId: number | undefined;

  /** Идентификатор копии, созданной этим прогоном. */
  private copyId: number | undefined;

  /** Вкладка ECU Editor, открытая созданием копии. */
  private editorPage: Page | undefined;

  /**
   * Находит окно "Create a copy" с его заголовком.
   * @returns Локатор окна копирования.
   */
  get copyModal(): Locator {
    return this.page.locator(data.copyModal).filter({
      has: this.page.locator('app-modal-title .title', { hasText: data.copyModalTitle }),
    });
  }

  /**
   * Находит заголовок "Create a copy": хост окна имеет нулевой размер.
   * @returns Локатор заголовка окна.
   */
  get copyModalTitle(): Locator {
    return this.page
      .locator(`${data.copyModal} app-modal-title .title`)
      .filter({ hasText: data.copyModalTitle });
  }

  /**
   * Находит поле имени копии окна "Create a copy".
   * @returns Локатор поля имени.
   */
  get copyModalNameInput(): Locator {
    return this.copyModal.locator('input[formcontrolname="name"]');
  }

  /**
   * Находит иконку включённого чекбокса "Open in editor" окна "Create a copy".
   * @returns Локатор отмеченной иконки.
   */
  get checkedOpenInEditorIcon(): Locator {
    return this.copyModal.locator('app-check-box.open-in-editor .icon.checked');
  }

  /**
   * Находит подпись чекбокса "Open in editor" окна "Create a copy".
   * @returns Локатор подписи.
   */
  get openInEditorLabel(): Locator {
    return this.copyModal.locator('app-check-box.open-in-editor .content');
  }

  /**
   * Находит пункт "Copy" открытого меню 3dot.
   * @returns Локатор пункта меню.
   */
  get copyMenuItem(): Locator {
    return this.getMenuItem(data.copyOption);
  }

  /**
   * Возвращает вкладку ECU Editor, открытую созданием копии.
   * @returns Вкладка редактора.
   */
  get editor(): Page {
    if (!this.editorPage) throw new Error('Вкладка ECU Editor не открылась');
    return this.editorPage;
  }

  /**
   * Находит заголовок страницы ECU Editor.
   * @returns Локатор заголовка.
   */
  get editorTitle(): Locator {
    return this.editor.locator('app-portal-title .single-title');
  }

  /**
   * Находит плейсхолдер области мап ECU Editor.
   * @returns Локатор плейсхолдера.
   */
  get editorPlaceholder(): Locator {
    return this.editor.locator('.map-invite-container p.invite');
  }

  /**
   * Находит имя профиля в верхней панели ECU Editor.
   * @returns Локатор имени профиля.
   */
  get editorProfileName(): Locator {
    return this.editor.locator('.ecu-editor-navbar-menu span.ecu-profile-name');
  }

  /**
   * Возвращает идентификатор исходного профиля.
   * @returns Идентификатор "AAT-REAL pub 5".
   */
  get knownSourceId(): number {
    if (this.sourceId === undefined)
      throw new Error(`Профиль "${data.sourceProfileName}" не найден на стенде`);
    return this.sourceId;
  }

  /**
   * Открывает корень Cal ID на вкладке PUBLIC и запоминает id исходного профиля.
   */
  async openSourceFolder(): Promise<void> {
    const matches = [findSeededProfile(data.sourceProfileName)].filter(
      (profile) => profile !== undefined,
    );
    // Одноимённые профили сделали бы выбор исходного профиля случайным.
    if (matches.length !== 1)
      throw new Error(`Профилей "${data.sourceProfileName}" в PUBLIC: ${matches.length}`);
    this.sourceId = matches[0]?.id;
    const row = this.getProfileRowById(this.knownSourceId);
    await this.openFolderAtRow('public', row);
    await this.waitFor(row);
  }

  /**
   * Удаляет копию, созданную этим прогоном, по id с её вкладки INFO.
   */
  async deleteCaseCopies(): Promise<void> {
    if (!this.sessionReady || this.copyId === undefined) return;
    await this.deleteOwnProfileById(this.page, this.copyId);
    this.copyId = undefined;
  }

  /**
   * Закрывает вкладку ECU Editor, если она открыта.
   */
  async closeEditor(): Promise<void> {
    const editor = this.editorPage;
    if (!editor) return;
    await test.step(`Закрыть вкладку ECU Editor [адрес=${editor.url()}]`, () => editor.close());
    this.editorPage = undefined;
  }

  /**
   * Выполняет Preconditions: вход техником A, уборка остатков кейса, корень PUBLIC Cal ID.
   */
  async prepareCopyOpenEditorCase(): Promise<void> {
    await this.logIn();
    this.sessionReady = true;
    await this.deleteCaseCopies();
    await this.openSourceFolder();
  }

  /**
   * Выполняет Cleanup: закрывает ECU Editor и удаляет копию.
   */
  async cleanUpCopyOpenEditorCase(): Promise<void> {
    await this.closeEditor();
    await this.deleteCaseCopies();
  }

  /**
   * Открывает меню 3dot строки исходного профиля.
   */
  async openSourceRowMenu(): Promise<void> {
    const row = this.getProfileRowById(this.knownSourceId);
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon'));
  }

  /**
   * Выбирает "Copy" и дожидается предложенного стендом имени копии.
   */
  async selectCopyOption(): Promise<void> {
    const copyName = this.startSlowResponseWait(
      data.api.copyName,
      (response) =>
        response.request().method() === 'PUT' &&
        new URL(response.url()).pathname === data.api.copyName,
      data.apiTimeoutMs,
    );
    await this.click(this.copyMenuItem);
    await this.checkEqual((await copyName()).ok(), true, 'имя копии предложено стендом');
  }

  /**
   * Вводит имя копии с меткой варианта, нажимает "Create", не трогая чекбокс, и запоминает
   * id копии и открывшуюся вкладку.
   */
  async createCopy(): Promise<void> {
    await this.fill(this.copyModalNameInput, data.copyName);
    await this.checkValue(this.copyModalNameInput, data.copyName);
    const created = this.startSlowResponseWait(
      data.api.copyProfile,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.copyProfile,
      data.apiTimeoutMs,
    );
    const opened = this.page.context().waitForEvent('page', { timeout: data.apiTimeoutMs });
    opened.catch(() => undefined);
    await this.click(this.getModalButton(data.copyModal, data.createButton));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'копирование профиля принято стендом');
    const { id } = (await response.json()) as { id: number };
    this.copyId = id;
    const body = response.request().postDataJSON() as { parentECUProfileId?: number };
    await this.checkEqual(
      body.parentECUProfileId,
      this.knownSourceId,
      'копия из исходного профиля',
    );
    this.editorPage = await test.step(`Дождаться новой вкладки браузера [копия=${id}]`, () =>
      opened);
  }

  /**
   * Сценарий AA-900478-001: копия "AAT-REAL pub 5" с включённым по умолчанию "Open in editor"
   * открывается в ECU Editor в новой вкладке.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkCopyOpensInEditor({
    copyOpenEditorPage: page,
    expectedResult,
  }: CopyOpenEditorFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: 3dot в строке профиля; 1.1: дропдаун с "Copy".
    await page.openSourceRowMenu();
    await page.checkVisibility(page.copyMenuItem, expected.menu);

    // Шаг 2: "Copy"; 2.1: окно "Create a copy", "Open in editor" включён.
    await page.selectCopyOption();
    await page.checkVisibility(page.copyModalTitle, expected.copyModal);
    await page.checkText(page.openInEditorLabel, /^\s*Open in editor\s*$/, expected.copyModal);
    await page.checkVisibility(page.checkedOpenInEditorIcon, expected.copyModal);

    // Шаг 3: "Create" без изменения чекбокса.
    await page.createCopy();
    const copyId = page.copyId;
    if (copyId === undefined) throw new Error('Копия не создана');

    // 3.1: новая вкладка со страницей "ECU EDITOR"; исходная вкладка осталась на месте.
    await page.checkEqual(
      page.editor === page.page,
      false,
      'редактор в новой вкладке',
      expected.editorTab,
    );
    await page.checkUrl(page.editor, data.routes.buildEditorUrl(copyId), {}, expected.editorTab);
    await page.checkText(page.editorTitle, data.editorTitle, expected.editorTab);

    // 3.2: плейсхолдер области мап.
    await page.checkText(page.editorPlaceholder, data.editorPlaceholder, expected.placeholder);

    // 3.3: имя копии в правом верхнем углу.
    await page.checkText(
      page.editorProfileName,
      new RegExp(`^\\s*${data.copyName}\\s*$`),
      expectedResult,
    );
    const box = await page.editorProfileName.boundingBox();
    const viewport = page.editor.viewportSize();
    if (!box || !viewport) throw new Error('Нет размеров имени профиля или окна редактора');
    await page.checkMinimum(
      box.x,
      viewport.width / 2,
      'имя в правой половине окна',
      expectedResult,
    );
    await page.checkBelow(box.y, viewport.height / 4, 'имя в верхней части окна', expectedResult);
  }
}
