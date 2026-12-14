import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_DRAFT_EDITOR as data } from '../testdata/ecuProfileDraftEditor.js';
import { EcuProfileEditableCopyPage } from './EcuProfileEditableCopyPage.js';

type DraftEditorFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileDraftEditorFixtures.js').test>[2]
>[0];

type MapValueBody = { parameters?: Array<{ name: string; n?: { data: number } | null }> };

/**
 * ECU Editor собственного draft-профиля: открытие из списка DRAFT папки Cal ID и изменение
 * значения параметра мапы "Vehicle Speed Limits"; подготовка и уборка кейса AA-900677-001.
 * Draft-профиль готовится как в кейсе: публичный профиль → "READ-ONLY MODE" → "PROFILE NAME" → "Create".
 */
export class EcuProfileDraftEditorPage extends EcuProfileEditableCopyPage {
  /**
   * Возвращает имя публичного источника draft-профиля.
   * @returns Имя профиля.
   */
  protected override get sourceProfileName(): string {
    return data.sourceProfileName;
  }

  /**
   * Возвращает имя draft-профиля кейса с меткой прогона.
   * @returns Имя профиля.
   */
  protected override get caseCopyName(): string {
    return data.copyName;
  }

  /**
   * Находит поле ввода значения параметра мапы "Vehicle Speed Limits" со значением 81.
   * @returns Локатор поля ввода.
   */
  get speedLimitInput(): Locator {
    return this.getParameterValue(data.map.parameter).locator('input');
  }

  /**
   * Читает значение параметра мапы draft-профиля через API стенда (запрос требует xsrf-заголовок).
   * @returns Значение параметра, округлённое до целого.
   */
  async readCopyParameterValue(): Promise<number | undefined> {
    const path = `${data.api.mapValue}${this.caseCopyId}/${data.map.catalogId}`;
    const body = await test.step(`Прочитать значения мапы [путь=${path}]`, () =>
      this.editorPage.evaluate(async (url) => {
        const token = /(?:^|;\s*)XSRF-TOKEN=([^;]+)/.exec(document.cookie)?.[1] ?? '';
        const response = await fetch(url, {
          headers: { 'x-xsrf-token': decodeURIComponent(token) },
        });
        if (!response.ok) throw new Error(`Значения мапы: HTTP ${response.status}`);
        return (await response.json()) as MapValueBody;
      }, path));
    const parameter = (body.parameters ?? []).find((item) => item.name === data.map.parameter);
    return parameter?.n ? Math.round(parameter.n.data) : undefined;
  }

  /**
   * Создаёт draft-профиль кейса: публичный профиль в ECU Editor → "READ-ONLY MODE" →
   * "PROFILE NAME" → "Create"; проверяет исходное значение 81 и закрывает редактор кнопкой "Exit".
   */
  async createCaseDraft(): Promise<void> {
    await this.openProfileInEditor();
    await this.openEditableCopyModal();
    await this.fillCopyName(this.caseCopyName);
    const isCreated = await this.submitEditableCopy();
    await this.checkEqual(isCreated, true, 'создание draft-профиля принято стендом');
    // Без значения 81 замена "81 → 85" в шаге 2 не имела бы смысла.
    await this.checkEqual(
      await this.readCopyParameterValue(),
      Number(data.map.initialValue),
      `значение "${data.map.parameter}" в draft-профиле`,
    );
    await this.closeEditorWithExit();
  }

  /**
   * Выполняет Preconditions: вход техником A, собственный draft-профиль "AA-900677 draft"
   * (с меткой прогона), стартовая страница "ECU Profiles".
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.createCaseDraft();
    await this.openRoute(data.routes.ecuProfiles);
  }

  /**
   * Открывает draft-профиль в ECU Editor: вкладка DRAFT папки Cal ID → 3dot строки →
   * "Open in Editor"; редактор открывается в новой вкладке браузера.
   */
  async openDraftInEditor(): Promise<void> {
    await this.openDraftList();
    const row = this.copyRow;
    await this.scrollToRow(row);
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon'));
    const opened = this.page.context().waitForEvent('page', { timeout: data.editorTimeoutMs });
    opened.catch(() => undefined);
    await this.click(this.getMenuItem('Open in Editor'));
    const editor = await test.step(`Дождаться вкладки ECU Editor [id=${this.caseCopyId}]`, () =>
      opened);
    this.attachEditor(editor);
    const path = `${data.routes.editor}${this.caseCopyId}`;
    await test.step(`Дождаться адреса ECU Editor [путь=${path}]`, () =>
      editor.waitForURL((url) => url.pathname === path, { timeout: data.editorTimeoutMs }));
    await this.waitForEditorElement(this.mapRoot.locator('.nav-menu-header-container'));
  }

  /**
   * Заменяет значение параметра мапы и дожидается ответа стенда на сохранение.
   * @param value Новое значение.
   * @returns Ответ стенда на сохранение значения.
   */
  async applyParameterValue(value: string): Promise<Response> {
    const prefix = `${data.api.mapValue}${this.caseCopyId}/`;
    const saved = this.editorPage.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname.startsWith(prefix),
      { timeout: data.apiTimeoutMs },
    );
    saved.catch(() => undefined);
    await this.fill(this.speedLimitInput, value);
    await this.press(this.speedLimitInput, 'Enter');
    return test.step(`Дождаться HTTP-ответа [путь=${prefix}]`, () => saved);
  }

  /**
   * Сценарий AA-900677-001: draft-профиль открывается в ECU Editor в режиме редактирования,
   * значение параметра мапы "Vehicle Speed Limits" меняется с 81 на 85.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkDraftEditorEditing({
    draftEditorPage: page,
    expectedResult,
  }: DraftEditorFixtures): Promise<void> {
    const { map, expected } = data;

    // Шаг 1: открыть draft-профиль в ECU Editor; 1.1 — режим редактирования.
    await page.openDraftInEditor();
    await page.checkText(
      page.editorProfileName,
      new RegExp(`^\\s*${page.caseCopyName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`),
      expected.editMode,
    );
    await page.checkElementCount(page.readOnlyButton, 0, expected.editMode);
    // Контейнер статуса сохранения выводится только вне режима Read-only.
    await page.checkElementCount(page.editStatus, 1, expected.editMode);

    // Шаг 2: в мапе "Vehicle Speed Limits" заменить 81 на 85; 2.1 — редактирование доступно.
    await page.selectMap(map.name);
    await page.checkValue(page.speedLimitInput, map.initialValue);
    await page.checkEditable(page.speedLimitInput, {}, expected.editing);
    const response = await page.applyParameterValue(map.newValue);
    await page.checkEqual(
      response.ok(),
      true,
      'сохранение значения принято стендом',
      expected.editing,
    );
    await page.checkValue(page.speedLimitInput, map.newValue, expected.editing);
    await page.checkEqual(
      await page.readCopyParameterValue(),
      Number(map.newValue),
      `сохранённое значение "${map.parameter}"`,
      expectedResult,
    );
  }
}
