import { test, type Locator, type Page, type Response } from '@playwright/test';
import {
  ECU_PROFILE_COPY_CHAIN_MAP_EDITS as data,
  type CaseCell,
  type CaseMap,
} from '../testdata/ecuProfileCopyChainMapEdits.js';
import { expect } from '../uiFixtures.js';
import { WebPageObject } from './WebPageObject.js';

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
export function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Вычисляет текст ячейки после прибавления числа с той же точностью, что у исходного текста.
 * @param text Исходный текст ячейки, например "0.0".
 * @param increment Прибавляемое число.
 * @returns Ожидаемый текст ячейки, например "1.0".
 */
export function formatIncrementedText(text: string, increment: number): string {
  const decimals = (text.trim().split('.')[1] ?? '').length;
  return (Number(text) + increment).toFixed(decimals);
}

/**
 * Открытая вкладка ECU Editor профиля: дерево мап "ECM MAPS", параметры и таблица открытой мапы,
 * поле "Adjust" и кнопка "Exit". Используется в сессиях техника A и техника B кейса AA-900763-001.
 */
export class EcuEditorMapsPanel extends WebPageObject {
  /**
   * Связывает панель с вкладкой редактора профиля.
   * @param editor Вкладка ECU Editor.
   * @param profileId Идентификатор открытого профиля.
   */
  constructor(
    readonly editor: Page,
    readonly profileId: number,
  ) {
    super();
  }

  /**
   * Находит корень "ECM MAPS" дерева мап.
   * @returns Локатор корня дерева.
   */
  get mapRoot(): Locator {
    return this.editor.locator('.root-catalog').filter({
      has: this.editor.locator('.nav-menu-header', { hasText: formatExactText(data.mapRoot) }),
    });
  }

  /**
   * Находит имя открытой мапы в её заголовке.
   * @returns Локатор имени мапы.
   */
  get openedMapName(): Locator {
    return this.editor.locator('.map-header-container .map-name');
  }

  /**
   * Находит поле "Adjust" активной панели таблицы.
   * @returns Локатор поля ввода.
   */
  get adjustInput(): Locator {
    return this.editor.locator('.sheet-panel-header-active #adjustInput');
  }

  /**
   * Находит кнопку "Exit" редактора.
   * @returns Локатор кнопки.
   */
  get exitButton(): Locator {
    return this.editor.locator('.ecu-editor-exit-menu__button');
  }

  /**
   * Находит ячейку значения параметра открытой мапы.
   * @param name Имя параметра.
   * @returns Локатор ячейки значения.
   */
  getParameterValue(name: string): Locator {
    return this.editor
      .locator('.parameter-table-row')
      .filter({
        has: this.editor.locator('.parameter-name', { hasText: formatExactText(name) }),
      })
      .locator('.parameter-value');
  }

  /**
   * Находит поле ввода параметра (профиль открыт для редактирования).
   * @param name Имя параметра.
   * @returns Локатор поля ввода.
   */
  getParameterInput(name: string): Locator {
    return this.getParameterValue(name).locator('input');
  }

  /**
   * Находит текст значения параметра (профиль открыт только для чтения).
   * @param name Имя параметра.
   * @returns Локатор текста значения.
   */
  getParameterText(name: string): Locator {
    return this.getParameterValue(name).locator('[parameter-input] span');
  }

  /**
   * Находит ячейку таблицы открытой мапы.
   * @param cell Ячейка: строка и столбец.
   * @returns Локатор ячейки.
   */
  getCell(cell: CaseCell): Locator {
    return this.editor.locator(`#sheet-map-cell-${cell.y}-${cell.x}`);
  }

  /**
   * Находит заголовок строки таблицы открытой мапы (значение оси Y).
   * @param y Индекс строки.
   * @returns Локатор заголовка строки.
   */
  getRowHeader(y: number): Locator {
    return this.editor.locator(`#sheet-map-cell-y-${y}`);
  }

  /**
   * Дожидается дочернего узла дерева мап по имени и читает его id одним проходом по DOM: фильтр
   * локатора по тексту среди сотен детей группы "Axis" (515) выполняется дольше тайм-аута метода.
   * @param parentId Id родительского узла; без него — корень "ECM MAPS".
   * @param name Имя дочернего узла.
   * @returns Id узла (`main_menu_<id>_catalog`).
   */
  async readTreeChildId(parentId: string | undefined, name: string): Promise<string> {
    const handle = await test.step(`Дождаться узла дерева мап [узел=${name}]`, () =>
      this.editor.waitForFunction(
        ({ parent, root, child }) => {
          const parentNode = parent
            ? document.getElementById(parent)
            : [...document.querySelectorAll('.root-catalog')].find(
                (node) => node.querySelector('.nav-menu-header')?.textContent?.trim() === root,
              );
          const groups = parentNode?.querySelector('[id$="_groups"]');
          const found = [...(groups?.querySelectorAll(':scope > .catalog') ?? [])].find(
            (node) =>
              node.querySelector(':scope > .menu-item-name .name-fullname')?.textContent?.trim() ===
              child,
          );
          return found?.id || undefined;
        },
        { parent: parentId, root: data.mapRoot, child: name },
        { timeout: data.editorTimeoutMs },
      ));
    return (await handle.jsonValue()) ?? '';
  }

  /**
   * Дожидается дерева мап и окончания загрузки данных редактора: в занятом загрузкой редакторе
   * клики по дереву и ячейкам обрабатываются с опозданием.
   */
  async waitForEditorReady(): Promise<void> {
    const path = new URL(this.editor.url()).pathname;
    await test.step(`Дождаться дерева мап ECU Editor [путь=${path}]`, () =>
      this.mapRoot
        .locator('.nav-menu-header-container')
        .first()
        .waitFor({ state: 'visible', timeout: data.editorTimeoutMs }));
    await test.step(`Дождаться окончания загрузки ECU Editor [путь=${path}]`, () =>
      this.editor.waitForLoadState('networkidle', { timeout: data.editorTimeoutMs }));
  }

  /**
   * Раскрывает узел дерева, если его группа скрыта: повторный клик по раскрытому узлу свернул бы его.
   * @param node Узел дерева.
   * @param title Заголовок узла, по которому кликают.
   * @param name Имя узла для отчёта.
   */
  async expandTreeNode(node: Locator, title: Locator, name: string): Promise<void> {
    const groups = node.locator('[id$="_groups"]').first();
    await test.step(`Открыть узел дерева мап [узел=${name}]`, () =>
      expect(async () => {
        if (!(await groups.isVisible())) await title.click({ timeout: data.treeClickTimeoutMs });
        await groups.waitFor({ state: 'visible', timeout: data.treeClickTimeoutMs });
      }).toPass({ timeout: data.editorTimeoutMs }));
  }

  /**
   * Выбирает мапу по пути в дереве "ECM MAPS" и дожидается её заголовка. Если стенд не отдал мапу
   * (узел выделен, а заголовок не появился), повторный клик по выделенному узлу её не загружает —
   * вкладка редактора перезагружается и путь проходится заново.
   * @param map Мапа кейса.
   */
  async selectMap(map: CaseMap): Promise<void> {
    let attempt = 0;
    await test.step(`Открыть мапу ECU Editor [мапа=${map.path.at(-1)}]`, () =>
      expect(async () => {
        if (attempt++ > 0) {
          await this.editor.reload({ timeout: data.editorTimeoutMs });
          await this.waitForEditorReady();
        }
        await this.openMapPath(map);
      }).toPass({ timeout: data.mapSelectTimeoutMs, intervals: [0] }));
  }

  /**
   * Проходит путь мапы в дереве "ECM MAPS" и дожидается её заголовка.
   * @param map Мапа кейса.
   */
  async openMapPath(map: CaseMap): Promise<void> {
    const root = this.mapRoot;
    await this.expandTreeNode(
      root,
      root.locator('.nav-menu-header-container').first(),
      data.mapRoot,
    );
    let parentId: string | undefined;
    let title = root.locator('.nav-menu-header-container').first();
    for (const [index, name] of map.path.entries()) {
      // Узел ищется по имени, а дальше адресуется по своему id: клик по заголовку через цепочку
      // фильтров в длинной группе (например "Axis") не выполняется, по id — выполняется.
      const catalogId = await this.readTreeChildId(parentId, name);
      await this.checkEqual(
        /^main_menu_\d+_catalog$/.test(catalogId),
        true,
        `id узла дерева "${name}" (${catalogId})`,
      );
      parentId = catalogId;
      title = this.editor.locator(`#${catalogId.replace(/_catalog$/, '_title')}`);
      if (index < map.path.length - 1)
        await this.expandTreeNode(this.editor.locator(`#${catalogId}`), title, name);
    }
    const name = map.path.at(-1) ?? '';
    const header = this.openedMapName.filter({ hasText: formatExactText(name) });
    await test.step(`Выбрать мапу в левой секции [мапа=${name}]`, () =>
      expect(async () => {
        if (!(await header.isVisible())) await title.click({ timeout: data.treeClickTimeoutMs });
        await header.waitFor({ state: 'visible', timeout: data.treeClickTimeoutMs });
      }).toPass({ timeout: data.mapLoadTimeoutMs }));
  }

  /**
   * Подключает ожидание ответа стенда на сохранение значения мапы этого профиля.
   * @returns Ожидание ответа.
   */
  trackMapSave(): Promise<Response> {
    const prefix = `${data.api.mapValue}${this.profileId}/`;
    const saved = this.editor.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname.startsWith(prefix),
      { timeout: data.apiTimeoutMs },
    );
    saved.catch(() => undefined);
    return saved;
  }

  /**
   * Заменяет значение параметра открытой мапы и дожидается ответа стенда на сохранение.
   * @param name Имя параметра.
   * @param value Новое значение.
   * @returns Ответ стенда.
   */
  async submitParameterValue(name: string, value: string): Promise<Response> {
    const saved = this.trackMapSave();
    const input = this.getParameterInput(name);
    await this.fill(input, value);
    await this.press(input, 'Enter');
    return test.step(`Дождаться сохранения параметра [параметр=${name}]`, () => saved);
  }

  /**
   * Читает текст ячейки таблицы открытой мапы.
   * @param cell Ячейка.
   * @returns Текст ячейки без пробелов вокруг.
   */
  async readCellText(cell: CaseCell): Promise<string> {
    const locator = this.getCell(cell);
    await this.checkText(locator, /\d/);
    return test.step(`Прочитать значение ячейки [строка=${cell.y}, столбец=${cell.x}]`, async () =>
      ((await locator.textContent()) ?? '').trim());
  }

  /**
   * Выбирает ячейку и прибавляет к ней число через поле "Adjust" (выражение "+N", Enter).
   * @param cell Ячейка.
   * @returns Ответ стенда на сохранение мапы.
   */
  async submitCellIncrement(cell: CaseCell): Promise<Response> {
    const locator = this.getCell(cell);
    await this.click(locator);
    await this.checkClass(locator, /\bsheet-map-cell-selected\b/);
    const saved = this.trackMapSave();
    await this.fill(this.adjustInput, `${data.adjustPrefix}${data.increment}`);
    await this.press(this.adjustInput, 'Enter');
    return test.step(`Дождаться сохранения мапы [строка=${cell.y}, столбец=${cell.x}]`, () =>
      saved);
  }

  /**
   * Прибавляет 1 к ячейке мапы: записывает исходное значение, проверяет ответ стенда и новое значение.
   * @param map Мапа.
   * @param cell Ячейка.
   * @returns Исходный текст ячейки.
   */
  async applyCellIncrement(map: CaseMap, cell: CaseCell): Promise<string> {
    await this.selectMap(map);
    const initial = await this.readCellText(cell);
    const response = await this.submitCellIncrement(cell);
    await this.checkEqual(
      response.ok(),
      true,
      `сохранение мапы "${map.path.at(-1)}" принято стендом`,
    );
    await this.checkText(
      this.getCell(cell),
      formatExactText(formatIncrementedText(initial, data.increment)),
    );
    return initial;
  }

  /**
   * Проверяет, что редактор открыт для профиля с указанным именем (заголовок вкладки).
   * @param name Имя профиля.
   */
  async checkProfileOpened(name: string): Promise<void> {
    await this.checkTitle(this.editor, formatExactText(`${name} - ECU Editor`));
  }

  /**
   * Проверяет значение параметра открытой мапы: поле ввода у редактируемого профиля или текст
   * у профиля, открытого только для чтения.
   * @param name Имя параметра.
   * @param value Ожидаемое значение.
   * @param expected Пункт Expected results.
   */
  async checkParameterShown(name: string, value: string, expected: string): Promise<void> {
    const input = this.getParameterInput(name);
    const editable = await test.step(`Прочитать режим параметра [параметр=${name}]`, async () => {
      // Поле ввода или текст значения отрисовываются после строки параметра: режим читается,
      // когда отрисован один из них.
      await this.getParameterValue(name)
        .locator('input, [parameter-input] span')
        .first()
        .waitFor({ state: 'attached', timeout: data.editorTimeoutMs });
      return (await input.count()) > 0;
    });
    if (editable) await this.checkValue(input, value, expected);
    else await this.checkText(this.getParameterText(name), formatExactText(value), expected);
  }

  /**
   * Проверяет сохранённые правки мап 1 и 2: "Vehicle Speed Limit 1" и ячейку строки 600 RPM.
   * @param fuelText Ожидаемый текст ячейки мапы 2.
   * @param expected Пункт Expected results.
   */
  async checkProfileOneEdits(fuelText: string, expected: string): Promise<void> {
    const { speedLimits, fuelQuantity } = data;
    await this.selectMap(speedLimits.map);
    await this.checkParameterShown(speedLimits.parameter, speedLimits.newValue, expected);
    await this.selectMap(fuelQuantity.map);
    await this.checkText(
      this.getRowHeader(fuelQuantity.cell.y),
      formatExactText(fuelQuantity.cell.label),
    );
    await this.checkText(this.getCell(fuelQuantity.cell), formatExactText(fuelText), expected);
  }

  /**
   * Нажимает "Exit" и дожидается закрытия вкладки редактора.
   */
  async closeWithExit(): Promise<void> {
    if (this.editor.isClosed()) return;
    const closed = this.editor.waitForEvent('close', { timeout: data.apiTimeoutMs });
    closed.catch(() => undefined);
    await this.click(this.exitButton);
    await test.step(`Дождаться закрытия вкладки ECU Editor [id=${this.profileId}]`, () => closed);
  }

  /**
   * Cleanup: закрывает вкладку редактора, если она ещё открыта.
   */
  async closeIfOpen(): Promise<void> {
    if (this.editor.isClosed()) return;
    await test.step(`Закрыть вкладку ECU Editor [id=${this.profileId}]`, () => this.editor.close());
  }
}
