import { test, type Locator, type Page, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { isRunName } from '../testdata/runData.js';
import { THREE_DIMENSIONAL_BLENDING as data } from '../testdata/threeDimensionalBlending.js';
import { expect } from '../uiFixtures.js';
import { EcuEditorMapsPanel, formatExactText } from './EcuEditorMapsPanel.js';
import { EcuProfileShareDeletePage } from './EcuProfileShareDeletePage.js';

type BlendingFixtures = Parameters<
  Parameters<typeof import('../testdata/threeDimensionalBlendingFixtures.js').test>[2]
>[0];

/** Профиль из ответа списка корневой папки Cal ID. */
type ListedProfile = { id: number; name: string };

/**
 * ECU Editor чернового профиля "AA-900730 draft" техника A: мапа с 3D-графиком "Torque to Fuel Qty (EOM0)",
 * блок "Blending" панели таблицы (кнопки "None", "Linear", "Quadratic"), поле "Adjust" и отмена Ctrl+Z.
 * Preconditions — копия "AAT-REAL pub 5" с меткой прогона; Cleanup — закрытие редактора и удаление копии.
 */
export class ThreeDimensionalBlendingPage extends EcuProfileShareDeletePage {
  /** Идентификатор черновика прогона. */
  private draftId: number | undefined;

  /** Открытая вкладка ECU Editor. */
  private panel: EcuEditorMapsPanel | undefined;

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param repeatIndex Номер повтора теста.
   */
  constructor(page: Page, repeatIndex: number) {
    super(page, repeatIndex);
  }

  /**
   * Возвращает идентификатор черновика прогона.
   * @returns Идентификатор профиля.
   */
  get caseDraftId(): number {
    if (this.draftId === undefined) throw new Error('Черновик прогона не создан');
    return this.draftId;
  }

  /**
   * Возвращает открытую вкладку ECU Editor.
   * @returns Панель редактора.
   */
  get editorPanel(): EcuEditorMapsPanel {
    if (!this.panel) throw new Error('ECU Editor не открыт');
    return this.panel;
  }

  /**
   * Находит активную панель таблицы (видна, когда выбраны ячейки).
   * @returns Локатор панели.
   */
  get sheetPanel(): Locator {
    return this.editorPanel.editor.locator('.sheet-panel-header-active');
  }

  /**
   * Находит блок "Blending" активной панели.
   * @returns Локатор блока.
   */
  get blendingMenu(): Locator {
    return this.sheetPanel.locator('.sheet-panel-blending-menu');
  }

  /**
   * Находит блоки "Adjust" и "Smoothing" активной панели.
   * @returns Локаторы блоков.
   */
  get adjustAndSmoothingMenus(): Locator[] {
    return [
      this.sheetPanel.locator('.sheet-panel-adjust-menu'),
      this.sheetPanel.locator('.sheet-panel-smoothing-menu'),
    ];
  }

  /**
   * Находит выбранные ячейки таблицы мапы.
   * @returns Локатор выбранных ячеек.
   */
  get selectedCells(): Locator {
    return this.editorPanel.editor.locator('[id^="sheet-map-cell-"].sheet-map-cell-selected');
  }

  /**
   * Находит одиночную ячейку шагов 4–5 (строка 600 RPM, столбец 37).
   * @returns Локатор ячейки.
   */
  get singleCell(): Locator {
    return this.editorPanel.getCell(data.cells[data.singleIndex] ?? { y: 1, x: 2, label: '' });
  }

  /**
   * Находит кнопку типа в блоке "Blending".
   * @param type Название типа ("None", "Linear", "Quadratic").
   * @returns Локатор кнопки.
   */
  getBlendingButton(type: string): Locator {
    return this.blendingMenu
      .locator(':scope > .btn-group > button')
      .filter({ hasText: formatExactText(type) });
  }

  /**
   * Читает профили корневой папки Cal ID через API стенда в сессии техника A.
   * @param kind Вкладка PUBLIC или DRAFT.
   * @returns Профили папки.
   */
  async readRootProfiles(kind: 'public' | 'draft'): Promise<ListedProfile[]> {
    const url = data.api.buildList(kind);
    const body = await test.step(`Прочитать список профилей техника A [вкладка=${kind}]`, () =>
      this.page.evaluate(async (path) => {
        const response = await fetch(path);
        if (!response.ok) throw new Error(`Список профилей: HTTP ${response.status}`);
        return (await response.json()) as { profiles?: ListedProfile[] };
      }, url));
    return body.profiles ?? [];
  }

  /**
   * Preconditions: создаёт черновик прогона копией "AAT-REAL pub 5" (3dot → "Copy" → имя → "Create"
   * без открытия редактора); копия попадает в DRAFT.
   */
  async copyTemplateProfile(): Promise<void> {
    await this.openRoute(data.routes.buildRoot('public'));
    const templates = (await this.readRootProfiles('public')).filter(
      (profile) => profile.name === data.templateName,
    );
    await this.checkEqual(templates.length, 1, `профилей "${data.templateName}" в корне PUBLIC`);
    await this.openProfileInfo(templates[0]?.id ?? 0);
    await this.click(this.profileMenuButton);
    // Окно Copy само подставляет имя ответом CopyName; имя вводится только после него.
    const named = this.trackSlowResponse('PUT', (path) => path === data.api.copyName);
    await this.click(this.getMenuItem(data.menu.copy));
    await test.step(`Дождаться имени копии [путь=${data.api.copyName}]`, () => named);
    await this.fill(this.copyNameInput, data.profileName);
    await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(this.openInEditorCheckbox.locator('.icon.checked'), 0);
    const created = this.trackSlowResponse(
      'POST',
      (path) => path === data.api.copyProfile,
      data.copyTimeoutMs,
    );
    await this.click(this.getModalButton('app-modal-footer', 'Create'));
    const response = await test.step(`Дождаться копии профиля [путь=${data.api.copyProfile}]`, () =>
      created);
    await this.checkEqual(response.ok(), true, 'копирование шаблона принято стендом');
    this.draftId = ((await response.json()) as { id: number }).id;
    await this.waitFor(this.infoModalContent.first());
    await this.click(this.getModalButton('app-info-modal', 'OK').first());
    await this.waitFor(this.infoModalContent.first(), 'detached');
  }

  /**
   * Preconditions: вход техником A, черновик прогона, стартовая страница "ECU Profiles".
   */
  async prepareBlendingCase(): Promise<void> {
    await this.logIn();
    this.loggedIn = true;
    await this.copyTemplateProfile();
    await this.openRoute(data.routes.ecuProfiles);
    await this.checkUrl(this.page, new RegExp(data.routes.ecuProfiles));
  }

  /**
   * Шаг 1: открывает черновик прогона в ECU Editor (3dot вкладки INFO → "Open in Editor").
   */
  async openDraftInEditor(): Promise<void> {
    await this.openRoute(data.routes.buildInfo('draft', this.caseDraftId));
    await this.click(this.profileMenuButton);
    const opened = this.page.context().waitForEvent('page', { timeout: data.editorTimeoutMs });
    opened.catch(() => undefined);
    await this.click(this.getMenuItem(data.menu.openInEditor));
    const editor =
      await test.step(`Дождаться вкладки ECU Editor [профиль=${data.profileName}]`, () => opened);
    const panel = new EcuEditorMapsPanel(editor, this.caseDraftId);
    this.panel = panel;
    await panel.waitForEditorReady();
    await panel.checkProfileOpened(data.profileName);
  }

  /**
   * Шаг 3: выделяет ячейки строки 600 RPM в столбцах 11–74 протяжкой мыши. Только что открытый редактор
   * обрабатывает мышь с задержкой; повтор протяжки выбирает тот же диапазон.
   */
  async selectRowRange(): Promise<void> {
    const panel = this.editorPanel;
    const first = panel.getCell(data.cells.at(0) ?? { y: 1, x: 1, label: '' });
    const last = panel.getCell(data.cells.at(-1) ?? { y: 1, x: 3, label: '' });
    await test.step(`Выбрать ячейки протяжкой мыши [строка=${data.rowLabel}, ячеек=${data.cells.length}]`, () =>
      expect(async () => {
        await first.hover();
        await panel.editor.mouse.down();
        await last.hover();
        await panel.editor.mouse.up();
        await expect(this.selectedCells).toHaveCount(data.cells.length, {
          timeout: data.selectionTimeoutMs,
        });
      }).toPass({ timeout: data.editorTimeoutMs }));
  }

  /**
   * Читает тексты ячеек строки 600 RPM в столбцах 11, 37 и 74.
   * @returns Тексты ячеек по порядку столбцов.
   */
  async readRowValues(): Promise<string[]> {
    const values: string[] = [];
    for (const cell of data.cells) values.push(await this.editorPanel.readCellText(cell));
    return values;
  }

  /**
   * Нажимает кнопку типа "Blending"; для типов со смешиванием дожидается сохранения мапы.
   * @param type Название типа.
   * @returns Ответ стенда на сохранение мапы либо undefined для "None" (без смешивания и запроса).
   */
  async applyBlendingButton(type: string): Promise<Response | undefined> {
    const panel = this.editorPanel;
    if (type === data.noBlendingType) {
      await panel.click(this.getBlendingButton(type));
      return undefined;
    }
    const saved = panel.trackMapSave();
    await panel.click(this.getBlendingButton(type));
    return test.step(`Дождаться сохранения мапы после Blending [тип=${type}]`, () => saved);
  }

  /**
   * Вводит значение ячейки в поле "Adjust" и подтверждает его клавишей Enter.
   * @returns Ответ стенда на сохранение мапы.
   */
  async submitAdjustValue(): Promise<Response> {
    const panel = this.editorPanel;
    const saved = panel.trackMapSave();
    await panel.fill(panel.adjustInput, `${data.adjustPrefix}${data.enterValue}`);
    await panel.press(panel.adjustInput, 'Enter');
    return test.step(`Дождаться сохранения мапы после Enter [значение=${data.enterValue}]`, () =>
      saved);
  }

  /**
   * Отменяет последние действия клавишами Ctrl+Z и проверяет, что ячейки вернулись к записанным значениям.
   * @param count Количество отменяемых действий.
   * @param recorded Записанные значения ячеек 11, 37 и 74.
   */
  async restoreRowValues(count: number, recorded: string[]): Promise<void> {
    const panel = this.editorPanel;
    for (let index = 0; index < count; index++) {
      const saved = panel.trackMapSave();
      await panel.press(panel.adjustInput, data.undoKey);
      const response = await test.step(`Дождаться сохранения отмены [действие=${index + 1}]`, () =>
        saved);
      await panel.checkEqual(response.ok(), true, 'сохранение отмены принято стендом');
    }
    for (const [index, cell] of data.cells.entries())
      await panel.checkText(panel.getCell(cell), formatExactText(recorded[index] ?? ''));
  }

  /**
   * Проверяет ячейки столбцов 11 и 74 после применения: при типе со смешиванием хотя бы одна изменилась,
   * при "None" обе прежние.
   * @param type Применённый тип "Blending".
   * @param before Значения ячеек 11, 37 и 74 до применения.
   * @param expectedResult Пункт Expected results.
   */
  async checkNeighbourCells(type: string, before: string[], expectedResult: string): Promise<void> {
    const blended = type !== data.noBlendingType;
    const panel = this.editorPanel;
    const neighbours = data.cells.filter((_, index) => index !== data.singleIndex);
    const was = before.filter((_, index) => index !== data.singleIndex);
    await this.verify(
      `Проверить ячейки 11 и 74 после Blending [тип=${type}, было=${was.join('/')}, изменение=${blended}]`,
      () =>
        expect(async () => {
          const now: string[] = [];
          for (const cell of neighbours)
            now.push(((await panel.getCell(cell).textContent()) ?? '').trim());
          const changed = now.some((value, index) => value !== was[index]);
          expect(changed, `ячейки 11/74: ${now.join('/')}`).toBe(blended);
        }).toPass({ timeout: data.selectionTimeoutMs }),
      expectedResult,
    );
  }

  /**
   * Шаг 4 для одного типа: записывает ячейки, нажимает кнопку типа, проверяет 4.1 и откатывает изменения.
   * @param type Тип "Blending".
   */
  async applyTypeByButton(type: string): Promise<void> {
    const { expected } = data;
    const recorded = await this.readRowValues();
    const response = await this.applyBlendingButton(type);
    await this.checkClass(this.getBlendingButton(type), data.activeClass, expected.button);
    if (response)
      await this.checkEqual(response.ok(), true, `сохранение Blending ${type}`, expected.button);
    await this.checkText(
      this.singleCell,
      formatExactText(recorded[data.singleIndex] ?? ''),
      expected.button,
    );
    await this.checkNeighbourCells(type, recorded, expected.button);
    if (response) await this.restoreRowValues(1, recorded);
  }

  /**
   * Шаг 5 для одного типа: записывает ячейки, выбирает тип, вводит значение в "Adjust" и нажимает Enter,
   * проверяет 5.1 и откатывает изменения (Enter и смешивание кнопкой).
   * @param type Тип "Blending".
   */
  async applyTypeByEnter(type: string): Promise<void> {
    const { expected } = data;
    const recorded = await this.readRowValues();
    const selected = await this.applyBlendingButton(type);
    const before = await this.readRowValues();
    const response = await this.submitAdjustValue();
    await this.checkEqual(response.ok(), true, `сохранение Enter при ${type}`, expected.enter);
    await this.checkText(this.singleCell, formatExactText(data.enterText), expected.enter);
    await this.checkClass(this.getBlendingButton(type), data.activeClass, expected.enter);
    await this.checkNeighbourCells(type, before, expected.enter);
    await this.restoreRowValues(selected ? 2 : 1, recorded);
  }

  /**
   * Удаляет профиль: 3dot вкладки INFO → "Delete" → "Delete" окна "DELETE 1 ITEM".
   * @param id Идентификатор профиля.
   */
  async deleteDraftFromInfo(id: number): Promise<void> {
    await this.openRoute(data.routes.buildInfo('draft', id));
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(data.menu.delete));
    const modal = this.page.locator('app-delete-ecu-item-modal .modal-adaptive-content-holder');
    await this.checkText(modal.locator('app-modal-title'), data.deleteItemModalTitle);
    const deleted = this.trackSlowResponse('DELETE', (path) => path === data.api.deleteItems);
    await this.click(modal.locator('app-button').filter({ hasText: /^\s*Delete\s*$/ }));
    const response = await test.step(`Дождаться удаления профиля [id=${id}]`, () => deleted);
    await this.checkEqual(response.ok(), true, 'удаление черновика принято стендом');
  }

  /**
   * Cleanup: закрывает ECU Editor и удаляет черновик прогона (по id или по имени с меткой прогона).
   */
  async cleanUpCase(): Promise<void> {
    await cleanUpAll([
      async () => this.panel?.closeIfOpen(),
      async () => {
        if (!this.loggedIn) return;
        const ids = (await this.readRootProfiles('draft'))
          .filter(
            (profile) =>
              profile.id === this.draftId ||
              (profile.name === data.profileName && isRunName(profile.name)),
          )
          .map((profile) => profile.id);
        for (const id of new Set(ids)) await this.deleteDraftFromInfo(id);
      },
    ]);
  }

  /**
   * Сценарий AA-900730-001: на мапе с 3D-графиком при выделении ячеек строки 600 RPM (столбцы 11–74)
   * блок "Blending" скрыт; для одной ячейки диапазона все типы "Blending" применяются кнопкой (4.1)
   * и клавишей Enter (5.1), после каждого применения значения возвращаются отменой Ctrl+Z.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkBlendingApplied({
    threeDimensionalBlendingPage: page,
    expectedResult,
  }: BlendingFixtures): Promise<void> {
    // Шаг 1: открыть черновик прогона в ECU Editor.
    await page.openDraftInEditor();
    const panel = page.editorPanel;

    // Шаг 2: выбрать мапу с 3D-графиком в левой секции.
    await panel.selectMap(data.map);
    await panel.checkText(panel.getRowHeader(1), formatExactText(data.rowLabel));

    // Шаг 3: выделить ячейки строки 600 RPM в столбцах 11–74; "Blending" скрыт (решение заказчика 07.12).
    await page.selectRowRange();
    for (const cell of data.cells) await page.checkClass(panel.getCell(cell), data.selectedClass);
    await page.checkClass(page.blendingMenu, data.hiddenClass);
    await page.checkVisibility(page.adjustAndSmoothingMenus);

    // Шаги 4–5 — одна ячейка диапазона (600 RPM / 37): "Blending" доступен только для неё.
    await panel.click(page.singleCell);
    await page.checkElementCount(page.selectedCells, 1);
    await page.checkVisibility(page.blendingMenu);

    // Шаг 4: каждый тип "Blending" кнопкой — 4.1.
    for (const type of data.blendingTypes) await page.applyTypeByButton(type);

    // Шаг 5: каждый тип "Blending" клавишей Enter — 5.1.
    for (const type of data.blendingTypes) await page.applyTypeByEnter(type);
    await page.checkClass(
      page.getBlendingButton(data.blendingTypes.at(-1) ?? ''),
      data.activeClass,
      expectedResult,
    );
  }
}
