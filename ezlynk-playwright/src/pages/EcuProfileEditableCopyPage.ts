import { test, type Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_EDITABLE_COPY as data } from '../testdata/ecuProfileEditableCopy.js';
import { isRunName } from '../testdata/runData.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuProfileReadOnlyEditorPage } from './EcuProfileReadOnlyEditorPage.js';

type EditableCopyFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileEditableCopyFixtures.js').test>[2]
>[0];

/** Попытки открыть вкладку DRAFT, если ответ списка оборвался или не пришёл. */
const DRAFT_LIST_ATTEMPTS = 3;
/** Ожидание ответа списка DRAFT в одной попытке. */
const DRAFT_LIST_ATTEMPT_TIMEOUT_MS = 60000;
/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * ECU Editor публичного профиля: окно "CREATE EDITABLE COPY" режима Read-only, редактор копии
 * и список DRAFT папки Cal ID; подготовка и уборка кейса AA-900675-001.
 */
export class EcuProfileEditableCopyPage extends EcuProfileReadOnlyEditorPage {
  /** Идентификатор копии кейса (из адреса редактора после "Create"). */
  private copyId: number | undefined;

  /** Кнопка "Create" окна "CREATE EDITABLE COPY" нажата этим прогоном. */
  private copyRequested = false;

  /**
   * Находит окно "CREATE EDITABLE COPY" во вкладке редактора (хост окна нулевого размера).
   * @returns Локатор хоста окна.
   */
  get copyModal(): Locator {
    return this.editorPage.locator(data.copyModal.host);
  }

  /**
   * Находит заголовок окна "CREATE EDITABLE COPY".
   * @returns Локатор заголовка.
   */
  get copyModalTitle(): Locator {
    return this.copyModal.locator('app-modal-title .title');
  }

  /**
   * Находит подпись поля "PROFILE NAME" окна копии.
   * @returns Локатор подписи.
   */
  get copyNameLabel(): Locator {
    return this.copyModal
      .locator('app-pair-key')
      .filter({ hasText: data.copyModal.nameLabel })
      .locator('span')
      .first();
  }

  /**
   * Находит поле "PROFILE NAME" окна копии.
   * @returns Локатор поля имени.
   */
  get copyNameField(): Locator {
    return this.copyModal.locator('input[formcontrolname="name"]');
  }

  /**
   * Находит кнопку "Create" окна копии.
   * @returns Локатор кнопки.
   */
  get copyCreateButton(): Locator {
    return this.copyModal.locator('app-button').filter({
      hasText: formatExactText(data.copyModal.createButton),
    });
  }

  /**
   * Находит имя профиля в шапке ECU Editor.
   * @returns Локатор имени профиля.
   */
  get editorProfileName(): Locator {
    return this.editorPage.locator('.ecu-editor-navbar-menu span.ecu-profile-name');
  }

  /**
   * Находит строку копии кейса в списке профилей.
   * @returns Локатор строки таблицы.
   */
  get copyRow(): Locator {
    return this.getProfileRowById(this.caseCopyId);
  }

  /**
   * Возвращает имя копии кейса с меткой прогона; по нему уборка находит остатки копии.
   * @returns Имя копии.
   */
  protected get caseCopyName(): string {
    return data.copyName;
  }

  /**
   * Возвращает идентификатор копии кейса.
   * @returns Идентификатор профиля.
   */
  get caseCopyId(): number {
    if (this.copyId === undefined) throw new Error('Копия кейса не создана');
    return this.copyId;
  }

  /**
   * Находит кнопку "Exit" обычного профиля: если Angular вкладки не загрузился, в DOM остаются
   * обе кнопки шаблона (Exit и Exit demo), и общий класс даёт два элемента.
   * @returns Локатор кнопки выхода.
   */
  override get exitButton(): Locator {
    return this.editorPage.locator('.ecu-editor-exit-menu__button[ng-click="exitEcuEditor()"]');
  }

  /**
   * Открывает профиль в ECU Editor; если вкладка редактора открылась на нужном адресе, но стенд
   * не дорисовал её (пустая страница без дерева мап), перезагружает вкладку один раз.
   */
  override async openProfileInEditor(): Promise<void> {
    try {
      await super.openProfileInEditor();
    } catch (error) {
      const editor = this.editorPageIfOpen;
      const path = `${data.routes.editor}${this.caseProfile}`;
      if (!editor || new URL(editor.url()).pathname !== path) throw error;
      await test.step(`Открыть вкладку ECU Editor повторно [путь=${path}]`, () =>
        editor.reload({ waitUntil: 'commit', timeout: data.editorTimeoutMs }));
      await this.waitForEditorElement(this.mapRoot.locator('.nav-menu-header-container'));
    }
  }

  /**
   * Нажимает "READ-ONLY MODE" в шапке ECU Editor и дожидается поля имени окна копии.
   */
  async openEditableCopyModal(): Promise<void> {
    await this.click(this.readOnlyButton);
    await test.step(`Дождаться окна копии [окно=${data.copyModal.host}]`, () =>
      this.copyNameField.waitFor({ state: 'visible', timeout: data.apiTimeoutMs }));
  }

  /**
   * Заменяет значение поля "PROFILE NAME" окна копии.
   * @param name Новое имя профиля.
   */
  async fillCopyName(name: string): Promise<void> {
    await this.fill(this.copyNameField, name);
  }

  /**
   * Нажимает "Create" окна копии, дожидается ответа стенда и перехода редактора на копию. Если шлюз
   * стенда оборвал запрос без ответа, копия на стенде всё равно создаётся: исход решает переход
   * редактора на копию.
   * @returns true, если стенд принял создание копии.
   */
  async submitEditableCopy(): Promise<boolean> {
    const editor = this.editorPage;
    const created = this.startRequestOutcomeWait(
      editor,
      'POST',
      data.api.copyProfile,
      data.apiTimeoutMs,
    );
    this.copyRequested = true;
    await this.click(this.copyCreateButton);
    const response = await created();
    if (response !== undefined && !response.ok()) return false;
    const sourcePath = `${data.routes.editor}${this.caseProfile}`;
    // Тело ответа недоступно: редактор сразу переходит на копию. Id копии берётся из её адреса.
    await test.step(`Дождаться редактора копии [источник=${sourcePath}]`, () =>
      editor.waitForURL(
        (url) => url.pathname.startsWith(data.routes.editor) && url.pathname !== sourcePath,
        { timeout: data.editorTimeoutMs },
      ));
    const id = Number(new URL(editor.url()).pathname.slice(data.routes.editor.length));
    if (Number.isInteger(id) && id > 0) this.copyId = id;
    return true;
  }

  /**
   * Открывает список профилей вкладки DRAFT папки Cal ID и дожидается ответа API со списком.
   * Под нагрузкой шлюз стенда обрывает или не отдаёт ответ списка: тогда вкладка открывается заново.
   */
  async openDraftList(): Promise<void> {
    for (let attempt = 1; ; attempt += 1) {
      const outcome = this.startRequestOutcomeWait(
        this.page,
        'GET',
        data.api.draftList,
        DRAFT_LIST_ATTEMPT_TIMEOUT_MS,
      );
      await this.openRoute(data.routes.draftFolder);
      const response = await outcome().catch(() => undefined);
      if (response?.ok()) return;
      if (attempt >= DRAFT_LIST_ATTEMPTS)
        throw new Error(
          `Список DRAFT не загрузился за ${DRAFT_LIST_ATTEMPTS} попытки: ${data.api.draftList}`,
        );
    }
  }

  /**
   * Прокручивает таблицу профилей, пока строка не подгрузится.
   * @param row Строка профиля.
   */
  async scrollToRow(row: Locator): Promise<void> {
    await test.step(`Прокрутить таблицу до строки профиля [строка=${row}]`, () =>
      expect(async () => {
        if ((await row.count()) === 0) await this.scrollToListRow(row);
        await row.waitFor({ state: 'attached', timeout: data.rowsPageTimeoutMs });
      }).toPass({ timeout: data.apiTimeoutMs }));
  }

  /**
   * Читает список профилей DRAFT папки Cal ID, открыв её в UI.
   * @returns Профили DRAFT.
   */
  async readDraftProfiles(): Promise<Array<{ id: number; name: string }>> {
    return (await this.openFolder('draft')).profiles ?? [];
  }

  /**
   * Удаляет профиль из списка DRAFT: 3dot строки → "Delete" → "Delete" в окне "DELETE 1 ITEM".
   * @param id Идентификатор профиля.
   */
  async deleteDraftProfile(id: number): Promise<void> {
    const row = this.getProfileRowById(id);
    // Под нагрузкой список DRAFT иногда отрисовывается без недавно созданной копии: список открывается заново.
    for (let attempt = 1; ; attempt += 1) {
      await this.openDraftList();
      const found = await this.scrollToRow(row).then(
        () => true,
        (error: unknown) => {
          if (attempt >= DRAFT_LIST_ATTEMPTS) throw error;
          return false;
        },
      );
      if (found) break;
    }
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon'));
    await this.click(this.getMenuItem(data.deleteOption));
    const deleted = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems,
      { timeout: data.apiTimeoutMs },
    );
    deleted.catch(() => undefined);
    await this.click(this.getModalButton('app-delete-ecu-item-modal', 'Delete'));
    const response = await test.step(`Дождаться HTTP-ответа [путь=${data.api.deleteItems}]`, () =>
      deleted);
    await this.checkEqual(response.ok(), true, 'удаление копии принято стендом');
    await this.waitFor(row, 'detached');
  }

  /**
   * Удаляет копии кейса этого прогона: созданную по id и найденные в DRAFT по имени с меткой прогона.
   */
  async deleteCaseCopies(): Promise<void> {
    const ids = new Set<number>();
    if (this.copyId !== undefined) ids.add(this.copyId);
    if (this.copyRequested || this.copyId === undefined) {
      const drafts = await this.readDraftProfiles();
      for (const profile of drafts)
        if (profile.name === this.caseCopyName && isRunName(profile.name)) ids.add(profile.id);
    }
    for (const id of ids) await this.deleteDraftProfile(id);
    this.copyId = undefined;
    this.copyRequested = false;
  }

  /**
   * Выполняет Preconditions: вход техником A, профиль кейса, стартовая страница "ECU Profiles";
   * остатки копии этого прогона (упавший повтор) удаляются, чтобы имя копии было свободно.
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.deleteCaseCopies();
    await this.openRoute(data.routes.ecuProfiles);
  }

  /**
   * Выполняет Cleanup: закрывает ECU Editor и удаляет копию кейса; ошибка шага не пропускает следующие.
   */
  override async cleanUpCase(): Promise<void> {
    await cleanUpAll([
      () => super.cleanUpCase(),
      async () => {
        // Копия может появиться только после нажатия "Create": иначе удалять нечего.
        if (this.copyRequested || this.copyId !== undefined) await this.deleteCaseCopies();
      },
    ]);
  }

  /**
   * Выполняет вход техником A; если стенд не отдал стартовую страницу за тайм-аут загрузки
   * (page.goto: Timeout), входит повторно один раз.
   */
  override async logIn(): Promise<void> {
    try {
      await super.logIn();
    } catch (error) {
      if (!(error instanceof Error && error.message.includes('page.goto: Timeout'))) throw error;
      await super.logIn();
    }
  }

  /**
   * Сценарий AA-900675-001: из режима Read-only ECU Editor создаётся редактируемая копия
   * с выбранным именем, и она отображается в списке профилей DRAFT.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkEditableCopyName({
    editableCopyPage: page,
    expectedResult,
  }: EditableCopyFixtures): Promise<void> {
    const { copyName, expected } = data;

    // Шаг 1: открыть public-профиль в ECU Editor; 1.1 — режим Read-only.
    await page.openProfileInEditor();
    // В контейнере есть скрытая до наведения надпись "MAKE EDITABLE": проверяется видимая надпись режима.
    await page.checkVisibility(
      page.readOnlyButton.getByText('READ-ONLY MODE', { exact: true }),
      expected.readOnly,
    );
    await page.checkElementCount(page.editStatus, 0, expected.readOnly);

    // Шаг 2: нажать "READ-ONLY MODE"; 2.1 — окно "CREATE EDITABLE COPY" с полем "PROFILE NAME".
    await page.openEditableCopyModal();
    await page.checkText(page.copyModalTitle, data.copyModal.title, expected.copyModal);
    await page.checkVisibility(page.copyNameLabel, expected.copyModal);
    await page.checkVisibility(page.copyNameField, expected.copyModal);

    // Шаг 3: заменить имя; 3.1 — поле содержит новое имя.
    await page.fillCopyName(copyName);
    await page.checkValue(page.copyNameField, formatExactText(copyName), expected.nameFilled);

    // Шаг 4: нажать "Create"; 4.1 — копия создана с этим именем (редактор открыл копию).
    const isCreated = await page.submitEditableCopy();
    await page.checkEqual(isCreated, true, 'создание копии принято стендом', expected.copyCreated);
    await page.checkEqual(
      page.caseCopyId > 0,
      true,
      'id копии в адресе редактора',
      expected.copyCreated,
    );
    await page.checkText(page.editorProfileName, formatExactText(copyName), expected.copyCreated);

    // Шаг 5: открыть список профилей вкладки DRAFT; 5.1 — копия отображается с этим именем.
    await page.openDraftList();
    await page.scrollToRow(page.copyRow);
    await page.checkText(
      page.copyRow.locator('.profile-name-link'),
      formatExactText(copyName),
      expectedResult,
    );
  }
}
