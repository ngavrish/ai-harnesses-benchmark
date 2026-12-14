import { test, type Locator, type Page, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_COPY_MAP_EDITS as data } from '../testdata/ecuProfileCopyMapEdits.w7.js';
import { EcuProfileMapEditsPage } from './EcuProfileMapEditsPage.w7.js';

type CopyMapEditsFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCopyMapEditsFixtures.w7.js').test>[2]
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
 * Правки мап "Vehicle Speed Limits" и "Torque to Fuel Qty (EOM0)" в собственном draft-профиле,
 * копия профиля через 3dot → "Copy" и открытие копии в ECU Editor; подготовка и уборка кейса
 * AA-900760-001. Draft-профиль, правки мап и "Exit" — как в AA-900759-001. Только UI: строки DRAFT
 * ищутся прокруткой с догрузкой порций у своей строки, копия и draft этого прогона удаляются по id
 * через 3dot вкладки INFO; ответы стенда только ожидаются на запросы, которые отправило приложение.
 */
export class EcuProfileCopyMapEditsPage extends EcuProfileMapEditsPage {
  /** Идентификатор копии из шага 3 (из ответа стенда на "Create", отправленный приложением). */
  private profileCopyId: number | undefined;

  /** Кнопка "Create" окна копии нажата этим прогоном. */
  private profileCopyRequested = false;

  /**
   * Возвращает имя draft-профиля кейса (профиль 1) с меткой прогона.
   * @returns Имя профиля.
   */
  protected override get caseCopyName(): string {
    return data.draftName;
  }

  /**
   * Возвращает идентификатор копии из шага 3.
   * @returns Идентификатор профиля.
   */
  get knownProfileCopyId(): number {
    if (this.profileCopyId === undefined) throw new Error('Копия профиля не создана');
    return this.profileCopyId;
  }

  /**
   * Находит строку копии из шага 3 в списке профилей.
   * @returns Локатор строки таблицы.
   */
  get profileCopyRow(): Locator {
    return this.getProfileRowById(this.knownProfileCopyId);
  }

  /**
   * Находит поле имени окна "Create a copy".
   * @returns Локатор поля имени.
   */
  get profileCopyNameInput(): Locator {
    return this.page.locator(`${data.copyModal} input[formcontrolname="name"]`);
  }

  /**
   * Находит отмеченную иконку чекбокса "Open in editor" окна "Create a copy".
   * @returns Локатор отмеченной иконки.
   */
  get checkedOpenInEditorIcon(): Locator {
    return this.page.locator(`${data.copyModal} app-check-box.open-in-editor .icon.checked`);
  }

  /**
   * Находит кнопку окна "Create a copy" по тексту.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  getCopyModalButton(text: string): Locator {
    return this.page
      .locator(`${data.copyModal} app-button`)
      .filter({ hasText: formatExactText(text) });
  }

  /**
   * Открывает вкладку DRAFT папки Cal ID у строки профиля и открывает её меню 3dot.
   * @param row Строка профиля.
   */
  async openRowMenu(row: Locator): Promise<void> {
    await this.openFolderAtRow('draft', row);
    await this.hoverSlowly(row);
    await this.clickSlowly(row.locator('app-context-menu .dropdown-icon'));
  }

  /**
   * Шаг 3: копирует draft-профиль через 3dot → "Copy" → имя → "Create" и запоминает id копии.
   * Вкладка ECU Editor, которую открывает включённый по умолчанию "Open in editor", закрывается:
   * шаг 4 открывает копию через меню профиля.
   * @returns Ответ стенда на создание копии.
   */
  async copyDraftProfile(): Promise<Response> {
    await this.openRowMenu(this.getProfileRowById(this.caseDraftId));
    const suggested = this.startAppResponseWait(this.page, 'PUT', data.api.copyName);
    await this.clickSlowly(this.getMenuItem(data.copyOption));
    const nameResponse = await suggested();
    await this.checkEqual(nameResponse.ok(), true, 'имя копии предложено стендом');
    await this.fill(this.profileCopyNameInput, data.profileCopyName);
    await this.checkValue(this.profileCopyNameInput, data.profileCopyName);
    const opensEditor = (await this.checkedOpenInEditorIcon.count()) > 0;
    const created = this.startAppResponseWait(this.page, 'POST', data.api.copyProfile);
    const opened = this.page.context().waitForEvent('page', { timeout: data.editorTimeoutMs });
    opened.catch(() => undefined);
    this.profileCopyRequested = true;
    await this.clickSlowly(this.getCopyModalButton(data.createButton));
    const response = await created();
    if (response.ok()) {
      const { id } = (await response.json()) as { id: number };
      this.profileCopyId = id;
    }
    if (opensEditor) await this.closeOpenedTab(await opened);
    return response;
  }

  /**
   * Закрывает вкладку, открытую чекбоксом "Open in editor" окна копии.
   * @param tab Открытая вкладка браузера.
   */
  async closeOpenedTab(tab: Page): Promise<void> {
    await test.step(`Закрыть вкладку ECU Editor копии [адрес=${tab.url()}]`, () => tab.close());
  }

  /**
   * Открывает список "ECU Profiles" (вкладка DRAFT папки Cal ID) у строки копии.
   */
  async openProfileCopyInList(): Promise<void> {
    await this.openFolderAtRow('draft', this.profileCopyRow);
  }

  /**
   * Шаг 4: открывает копию в ECU Editor через 3dot → "Open in Editor"; если стенд не дорисовал
   * вкладку редактора, перезагружает её один раз.
   */
  async openProfileCopyInEditor(): Promise<void> {
    const id = this.knownProfileCopyId;
    await this.openRowMenu(this.profileCopyRow);
    const opened = this.page.context().waitForEvent('page', { timeout: data.editorTimeoutMs });
    opened.catch(() => undefined);
    await this.clickSlowly(this.getMenuItem(data.openInEditorOption));
    const editor = await test.step(`Дождаться вкладки ECU Editor [id=${id}]`, () => opened);
    this.attachEditor(editor);
    const path = `${data.routes.editor}${id}`;
    const treeRoot = this.mapRoot.locator('.nav-menu-header-container');
    try {
      await test.step(`Дождаться адреса ECU Editor [путь=${path}]`, () =>
        editor.waitForURL((url) => url.pathname === path, { timeout: data.editorTimeoutMs }));
      await this.waitForEditorElement(treeRoot);
    } catch (error) {
      if (editor.isClosed() || new URL(editor.url()).pathname !== path) throw error;
      await test.step(`Открыть заново вкладку ECU Editor [путь=${path}]`, () =>
        editor.reload({ waitUntil: 'load', timeout: data.editorTimeoutMs }));
      await this.waitForEditorElement(treeRoot);
    }
  }

  /**
   * Находит id копии этого прогона: из ответа на "Create" или, если "Create" нажата, а ответ не
   * прочитан, — из строки DRAFT с именем копии этого прогона (метка прогона делает имя уникальным).
   * @returns Идентификатор копии либо undefined, если копии нет.
   */
  async findProfileCopyId(): Promise<number | undefined> {
    if (this.profileCopyId !== undefined) return this.profileCopyId;
    if (!this.profileCopyRequested) return undefined;
    const rows = this.getProfileRowsByName(data.profileCopyName);
    if (!(await this.openFolderAtRow('draft', rows))) return undefined;
    return this.readRowProfileId(rows.first());
  }

  /**
   * Удаляет копию из шага 3 этого прогона по id через 3dot вкладки INFO.
   */
  async deleteProfileCopy(): Promise<void> {
    if (this.page.isClosed()) return;
    const id = await this.findProfileCopyId();
    if (id === undefined) return;
    await this.deleteOwnProfileById(id);
    this.profileCopyId = undefined;
    this.profileCopyRequested = false;
  }

  /**
   * Выполняет Cleanup: закрывает ECU Editor, удаляет копию "AA-900760 profile1_copy" и draft-профиль
   * этого прогона; ошибка шага не пропускает следующие.
   */
  override async cleanUpCase(): Promise<void> {
    await cleanUpAll([
      () => this.closeEditorWithExit(),
      () => this.deleteProfileCopy(),
      () => super.cleanUpCase(),
    ]);
  }

  /**
   * Сценарий AA-900760-001: копия draft-профиля, созданная после правок мап 1 и 2, содержит эти правки.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkCopyKeepsMapEdits({
    copyMapEditsPage: page,
    expectedResult,
  }: CopyMapEditsFixtures): Promise<void> {
    const { speedLimits, fuelQuantity, expected } = data;

    // Шаг 1: открыть draft-профиль в ECU Editor и внести правки в мапу 1 и мапу 2
    // (исходные значения строки 600 RPM записываются перед правкой).
    await page.openCaseDraftInEditor();
    await page.checkText(page.editorProfileName, formatExactText(data.draftName));
    await page.applySpeedLimitEdits();
    await page.applyFuelQuantityEdits();

    // Шаг 2: нажать "Exit" — вкладка редактора закрывается.
    await page.closeEditorWithExit();

    // Шаг 3: 3dot → "Copy" → "Create" с именем "AA-900760 profile1_copy".
    const response = await page.copyDraftProfile();
    await page.checkEqual(response.ok(), true, 'создание копии принято стендом');

    // 3.1 — копия отображается в списке "ECU Profiles".
    await page.openProfileCopyInList();
    await page.checkText(
      page.profileCopyRow.locator('.profile-name-link'),
      formatExactText(data.profileCopyName),
      expected.copyListed,
    );

    // Шаг 4: открыть копию в ECU Editor ("Open in Editor" в меню профиля).
    await page.openProfileCopyInEditor();
    await page.checkText(page.editorProfileName, formatExactText(data.profileCopyName));

    // 4.1 — мапа 1: оба параметра 85 и 110.
    await page.selectMap(speedLimits.name);
    for (const parameter of speedLimits.parameters)
      await page.checkValue(
        page.getParameterInput(parameter.name),
        parameter.newValue,
        expected.editsCopied,
      );

    // 4.1 — мапа 2: ячейки строки 600 RPM в столбцах 11–74 = 15.0.
    await page.openFuelQuantityMap();
    const saved = formatExactText(fuelQuantity.newValue);
    const y = fuelQuantity.row.y;
    await page.checkText(page.getPointCell({ x: 1, y }), saved, expected.editsCopied);
    await page.checkText(page.getPointCell({ x: 2, y }), saved, expected.editsCopied);
    // expectedResult — текст пункта 4.1 из uiExpectedResults.json (столбец 74, x = 3).
    await page.checkText(page.getPointCell({ x: 3, y }), saved, expectedResult);
  }
}
