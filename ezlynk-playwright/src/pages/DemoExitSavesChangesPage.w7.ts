import { test, type Locator, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { DEMO_EXIT_SAVES_CHANGES as data } from '../testdata/demoExitSavesChanges.js';
import { DEMO_LINK_DISCLAIMER as demo } from '../testdata/demoLinkDisclaimer.js';
import { expect } from '../ui/failureEvidence.js';
import { DemoAcceptLayoutPage } from './DemoAcceptLayoutPage.w7.js';
import { DemoLinkDisclaimerPage } from './DemoLinkDisclaimerPage.w7.js';

type DemoExitSavesChangesFixtures = Parameters<
  Parameters<typeof import('../testdata/demoExitSavesChangesFixtures.w7.js').test>[2]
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
 * Формирует значение исходное + delta с тем же числом знаков после точки, что у исходного текста.
 * @param text Исходный текст ячейки.
 * @param delta Прибавка.
 * @returns Текст нового значения.
 */
export function formatShiftedValue(text: string, delta: number): string {
  const decimals = text.includes('.') ? (text.split('.')[1] ?? '').length : 0;
  return (Number(text) + delta).toFixed(decimals);
}

/**
 * ECU Editor demo-профиля: мапа "Torque axis Tq to Fuel Qty (EOM0)", изменение ячейки первой строки
 * первого столбца, выход кнопкой "Exit" и повторное открытие прямой ссылки; подготовка и уборка
 * кейса AA-900757-001. Всё через UI: значения читаются из ячейки на экране, а ответ стенда на
 * сохранение мапы только ожидается после действия в редакторе.
 */
export class DemoExitSavesChangesPage extends DemoAcceptLayoutPage {
  /** Исходное значение ячейки, записанное перед шагом 1; задано, пока ячейка изменена. */
  private originalValue: string | undefined;

  /**
   * Находит корень "ECM MAPS" дерева мап.
   * @returns Локатор корня дерева.
   */
  get caseMapRoot(): Locator {
    return this.page.locator('.root-catalog').filter({
      has: this.page.locator('.nav-menu-header', { hasText: formatExactText(data.map.root) }),
    });
  }

  /**
   * Находит имя открытой мапы в её заголовке.
   * @returns Локатор имени мапы.
   */
  get openedMapName(): Locator {
    return this.page.locator('.map-header-container .map-name');
  }

  /**
   * Находит ячейку первой строки первого столбца таблицы открытой мапы.
   * @returns Локатор ячейки.
   */
  get caseCell(): Locator {
    return this.page.locator(data.cellSelector);
  }

  /**
   * Находит поле "Adjust" активной панели таблицы.
   * @returns Локатор поля ввода.
   */
  get adjustInput(): Locator {
    return this.page.locator(data.adjustInput);
  }

  /**
   * Находит контейнер ECU Editor.
   * @returns Локатор контейнера редактора.
   */
  get editorContainer(): Locator {
    return this.page.locator(data.editorContainer);
  }

  /**
   * Находит дочерний узел дерева мап по имени.
   * @param parent Родительский узел.
   * @param name Имя дочернего узла.
   * @returns Локатор узла.
   */
  findTreeChild(parent: Locator, name: string): Locator {
    return parent
      .locator('[id$="_groups"]')
      .first()
      .locator(':scope > .catalog')
      .filter({
        has: this.page.locator(':scope > .menu-item-name .name-fullname', {
          hasText: formatExactText(name),
        }),
      });
  }

  /**
   * Раскрывает узел дерева мап, если его группа скрыта: занятый загрузкой редактор обрабатывает клик
   * с задержкой, а повторный клик по раскрытому узлу свернул бы его.
   * @param title Заголовок узла.
   * @param groups Группа дочерних узлов.
   * @param name Имя узла.
   */
  async expandTreeNode(title: Locator, groups: Locator, name: string): Promise<void> {
    await test.step(`Открыть узел дерева мап [узел=${name}]`, () =>
      expect(async () => {
        if (!(await groups.isVisible())) await title.click({ timeout: data.treeClickTimeoutMs });
        await groups.waitFor({ state: 'visible', timeout: data.treeClickTimeoutMs });
      }).toPass({ timeout: data.editorTimeoutMs }));
  }

  /**
   * Открывает мапу кейса в дереве "ECM MAPS" и дожидается ячейки первой строки первого столбца.
   */
  async selectCaseMap(): Promise<void> {
    const { map } = data;
    let node = this.caseMapRoot;
    await this.expandTreeNode(
      node.locator('.nav-menu-header-container'),
      node.locator('[id$="_groups"]').first(),
      map.root,
    );
    for (const [index, name] of map.path.entries()) {
      node = this.findTreeChild(node, name);
      if (index < map.path.length - 1)
        await this.expandTreeNode(
          node.locator(':scope > .menu-item-name'),
          node.locator('[id$="_groups"]').first(),
          name,
        );
    }
    const header = this.openedMapName.filter({ hasText: formatExactText(map.name) });
    const title = node.locator(':scope > .menu-item-name');
    await test.step(`Выбрать мапу в дереве [мапа=${map.name}]`, () =>
      expect(async () => {
        if (!(await header.isVisible())) await title.click({ timeout: data.treeClickTimeoutMs });
        await header.waitFor({ state: 'visible', timeout: data.treeClickTimeoutMs });
      }).toPass({ timeout: data.editorTimeoutMs }));
    await this.waitForEditorElement(this.caseCell);
  }

  /**
   * Открывает записанную прямую ссылку, принимает дисклеймер и открывает мапу кейса.
   */
  async openDemoMap(): Promise<void> {
    await this.openRecordedLink();
    await this.waitFor(this.disclaimer);
    await this.confirmDisclaimer();
    await this.selectCaseMap();
  }

  /**
   * Читает текст ячейки первой строки первого столбца.
   * @returns Текст значения без пробелов вокруг.
   */
  async readCellValue(): Promise<string> {
    return test.step(`Прочитать значение ячейки [ячейка=${data.cellSelector}]`, async () =>
      ((await this.caseCell.textContent()) ?? '').trim());
  }

  /**
   * Выбирает ячейку, вводит её новое значение в поле "Adjust" и дожидается ответа стенда на
   * сохранение мапы.
   * @param value Новое значение.
   * @returns Ответ стенда на сохранение мапы.
   */
  async applyCellValue(value: string): Promise<Response> {
    await this.click(this.caseCell);
    await this.checkClass(this.caseCell, /\bsheet-map-cell-selected\b/);
    const saved = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname.startsWith(data.saveApiPrefix),
      { timeout: data.editorTimeoutMs },
    );
    saved.catch(() => undefined);
    await this.fill(this.adjustInput, `${data.adjustPrefix}${value}`);
    await this.press(this.adjustInput, 'Enter');
    return test.step(`Дождаться HTTP-ответа [путь=${data.saveApiPrefix}]`, () => saved);
  }

  /**
   * Нажимает "Exit" в шапке ECU Editor и дожидается ухода со страницы редактора.
   */
  async closeEditorWithExit(): Promise<void> {
    await this.click(this.page.locator(data.exitButton));
    await test.step(`Дождаться выхода из редактора [путь=${demo.editorPathPrefix}]`, () =>
      this.page.waitForURL((url) => !url.pathname.startsWith(demo.editorPathPrefix), {
        timeout: data.editorTimeoutMs,
      }));
  }

  /**
   * Выполняет Preconditions: вход техником A; demo-профиль создан визардом "View demo", адрес записан,
   * дисклеймер создания закрыт "Cancel". Эталонный редактор обычного профиля (AA-900754) не нужен.
   */
  override async prepareCase(): Promise<void> {
    await DemoLinkDisclaimerPage.prototype.prepareCase.call(this);
  }

  /**
   * Возвращает исходное значение ячейки и выходит кнопкой "Exit", если ячейка была изменена.
   */
  async restoreCellValue(): Promise<void> {
    const original = this.originalValue;
    if (original === undefined) return;
    const inEditor = new URL(this.page.url()).pathname.startsWith(demo.editorPathPrefix);
    if (inEditor && (await this.disclaimer.isVisible())) await this.confirmDisclaimer();
    else if (!inEditor) {
      await this.openRecordedLink();
      await this.waitFor(this.disclaimer);
      await this.confirmDisclaimer();
    }
    if (!(await this.openedMapName.filter({ hasText: formatExactText(data.map.name) }).isVisible()))
      await this.selectCaseMap();
    if ((await this.readCellValue()) !== original) await this.applyCellValue(original);
    this.originalValue = undefined;
    await this.closeEditorWithExit();
  }

  /**
   * Выполняет Cleanup: исходное значение ячейки и "Exit"; иначе — выход из открытого редактора.
   */
  override async cleanUpCase(): Promise<void> {
    await cleanUpAll([() => this.restoreCellValue(), () => super.cleanUpCase()]);
  }

  /**
   * Сценарий AA-900757-001: в demo-профиле значение ячейки 0-0 мапы "Torque axis Tq to Fuel Qty (EOM0)"
   * увеличивается на 1, "Exit" закрывает редактор; после повторного открытия ссылки значение сохранено.
   * @param fixtures Подготовленная страница техника A и текст ожидаемого результата.
   */
  static async checkExitSavesChanges({
    demoExitSavesChangesPage: demoPage,
    expectedResult,
  }: DemoExitSavesChangesFixtures): Promise<void> {
    const { expected } = data;

    // Перед шагом 1: прямая ссылка открыта, дисклеймер принят, исходное значение ячейки записано.
    const record = await demoPage.openRecordedLink();
    await demoPage.waitFor(demoPage.disclaimer);
    await demoPage.confirmDisclaimer();
    await demoPage.selectCaseMap();
    const original = await demoPage.readCellValue();
    await demoPage.checkPattern(original, /^-?\d+(\.\d+)?$/, 'исходное значение ячейки — число');
    const newValue = formatShiftedValue(original, data.delta);

    // Шаг 1: значение ячейки = исходное + 1.
    demoPage.originalValue = original;
    const response = await demoPage.applyCellValue(newValue);
    await demoPage.checkEqual(response.ok(), true, `сохранение мапы "${data.map.name}" принято`);
    await demoPage.checkText(demoPage.caseCell, formatExactText(newValue));

    // Шаг 2: "Exit"; 2.1 — ECU Editor закрывается.
    await demoPage.closeEditorWithExit();
    await demoPage.checkUrl(
      demoPage.page,
      /\/wp\/ecueditor\//,
      { not: true },
      expected.editorClosed,
    );
    await demoPage.checkElementCount(demoPage.editorContainer, 0, expected.editorClosed);

    // Шаг 3: прямая ссылка снова, дисклеймер принят; 3.1 — в ячейке исходное значение + 1.
    await demoPage.openRecordedLink();
    await demoPage.checkUrl(demoPage.page, record.url, {}, expected.valueSaved);
    await demoPage.waitFor(demoPage.disclaimer);
    await demoPage.confirmDisclaimer();
    await demoPage.selectCaseMap();
    await demoPage.checkText(
      demoPage.openedMapName,
      formatExactText(data.map.name),
      expected.valueSaved,
    );
    await demoPage.checkText(demoPage.caseCell, formatExactText(newValue), expectedResult);
  }
}
