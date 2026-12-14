import { test, type Locator, type Page, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_COPY_MAP_EDITS as data } from '../testdata/ecuProfileCopyMapEdits.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileMapEditsPage } from './EcuProfileMapEditsPage.js';

type CopyMapEditsFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCopyMapEditsFixtures.js').test>[2]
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
 * AA-900760-001. Draft-профиль, правки мап и "Exit" — как в AA-900759-001.
 */
export class EcuProfileCopyMapEditsPage extends EcuProfileMapEditsPage {
  /** Идентификатор копии из шага 3 (из ответа стенда на "Create"). */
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
   * Открывает меню 3dot строки профиля в списке DRAFT папки Cal ID.
   * @param row Строка профиля.
   */
  async openRowMenu(row: Locator): Promise<void> {
    await this.openDraftList();
    await this.scrollToRow(row);
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon'));
  }

  /**
   * Шаг 3: копирует draft-профиль через 3dot → "Copy" → имя → "Create" и запоминает id копии.
   * Вкладка ECU Editor, которую открывает включённый по умолчанию "Open in editor", закрывается:
   * шаг 4 открывает копию через меню профиля.
   * @returns Ответ стенда на создание копии.
   */
  async copyDraftProfile(): Promise<Response> {
    await this.openRowMenu(this.copyRow);
    const suggested = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' &&
        new URL(response.url()).pathname === data.api.copyName,
      { timeout: data.apiTimeoutMs },
    );
    suggested.catch(() => undefined);
    await this.click(this.getMenuItem(data.copyOption));
    const nameResponse = await test.step(`Дождаться HTTP-ответа [путь=${data.api.copyName}]`, () =>
      suggested);
    await this.checkEqual(nameResponse.ok(), true, 'имя копии предложено стендом');
    await this.fill(this.profileCopyNameInput, data.profileCopyName);
    await this.checkValue(this.profileCopyNameInput, data.profileCopyName);
    const opensEditor = (await this.checkedOpenInEditorIcon.count()) > 0;
    const created = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.copyProfile,
      { timeout: data.apiTimeoutMs },
    );
    created.catch(() => undefined);
    const opened = this.page.context().waitForEvent('page', { timeout: data.editorTimeoutMs });
    opened.catch(() => undefined);
    this.profileCopyRequested = true;
    await this.click(this.getModalButton(data.copyModal, data.createButton));
    const response = await test.step(`Дождаться HTTP-ответа [путь=${data.api.copyProfile}]`, () =>
      created);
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
   * Открывает список "ECU Profiles" (вкладка DRAFT папки Cal ID) и прокручивает его до строки копии.
   */
  async openProfileCopyInList(): Promise<void> {
    await this.openDraftList();
    await this.scrollToRow(this.profileCopyRow);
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
    await this.click(this.getMenuItem(data.openInEditorOption));
    const editor = await test.step(`Дождаться вкладки ECU Editor [id=${id}]`, () => opened);
    this.attachEditor(editor);
    const path = `${data.routes.editor}${id}`;
    try {
      await test.step(`Дождаться адреса ECU Editor [путь=${path}]`, () =>
        editor.waitForURL((url) => url.pathname === path, { timeout: data.editorTimeoutMs }));
      await this.waitForEditorElement(this.mapRoot.locator('.nav-menu-header-container'));
    } catch (error) {
      if (editor.isClosed() || new URL(editor.url()).pathname !== path) throw error;
      await test.step(`Открыть заново вкладку ECU Editor [путь=${path}]`, () =>
        editor.reload({ waitUntil: 'load', timeout: data.editorTimeoutMs }));
      await this.waitForEditorElement(this.mapRoot.locator('.nav-menu-header-container'));
    }
  }

  /**
   * Удаляет копии из шага 3 этого прогона, которые есть в текущем списке DRAFT (по id или по имени
   * с меткой прогона).
   */
  async deleteProfileCopies(): Promise<void> {
    const drafts = await this.readDraftProfiles();
    const ids = drafts
      .filter(
        (profile) =>
          profile.id === this.profileCopyId ||
          (profile.name === data.profileCopyName && isRunName(profile.name)),
      )
      .map((profile) => profile.id);
    for (const id of new Set(ids)) await this.deleteDraftProfile(id);
    this.profileCopyId = undefined;
    this.profileCopyRequested = false;
  }

  /**
   * Выполняет Preconditions: вход техником A, собственный draft-профиль кейса, стартовая страница
   * "ECU Profiles"; остатки копии этого прогона (упавший повтор) удаляются.
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.deleteProfileCopies();
    await this.openRoute(data.routes.ecuProfiles);
  }

  /**
   * Выполняет Cleanup: закрывает ECU Editor, удаляет копию "AA-900760 profile1_copy" и draft-профиль
   * этого прогона; ошибка шага не пропускает следующие.
   */
  override async cleanUpCase(): Promise<void> {
    await cleanUpAll([
      () => this.closeEditorWithExit(),
      async () => {
        if (this.profileCopyRequested || this.profileCopyId !== undefined)
          await this.deleteProfileCopies();
      },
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
    await page.openDraftInEditor();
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
