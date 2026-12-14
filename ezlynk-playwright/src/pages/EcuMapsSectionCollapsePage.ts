import { test, type Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_MAPS_SECTION_COLLAPSE as data } from '../testdata/ecuMapsSectionCollapse.js';
import { THREE_DIMENSIONAL_POINT_SELECTION as plotData } from '../testdata/threeDimensionalPointSelection.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuInfoCloseNotesPage } from './EcuInfoCloseNotesPage.js';

type MapsSectionCollapseFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuMapsSectionCollapseFixtures.js').test>[2]
>[0];

/** Элемент раскладки редактора, положение которого сравнивается. */
type LayoutElement = 'mapsSection' | 'mapArea' | 'infoSection' | 'notesSection';

/** Левый край и ширина элемента на странице, px. */
type HorizontalBox = { left: number; width: number };

/** Раскладка редактора: положение секции с мапами, области мапы, "Info" и "Notes". */
type EditorLayout = Record<LayoutElement, HorizontalBox>;

/**
 * ECU Editor чернового профиля: секция с мапами сворачивается — область мапы, "Info" и "Notes" занимают
 * освободившееся место, затем секция разворачивается; подготовка и уборка кейса AA-900743-001. Черновой
 * профиль (копия "AAT-REAL pub 5"), выбор мапы "Vehicle Speed Limits" и открытие "Info" и "Notes" — как в
 * AA-900740-001.
 */
export class EcuMapsSectionCollapsePage extends EcuInfoCloseNotesPage {
  /**
   * Возвращает имя чернового профиля кейса с меткой прогона.
   * @returns Имя профиля.
   */
  protected override get caseCopyName(): string {
    return data.copyName;
  }

  /**
   * Находит элемент раскладки редактора по селектору данных кейса.
   * @param name Имя селектора.
   * @returns Локатор элемента.
   */
  getLayoutElement(name: keyof typeof data.selectors): Locator {
    return this.editorPage.locator(data.selectors[name]);
  }

  /**
   * Находит видимые заголовки дерева мап.
   * @returns Локатор видимых заголовков.
   */
  get visibleTreeHeaders(): Locator {
    return this.getLayoutElement('mapsTreeHeaders').filter({ visible: true });
  }

  /**
   * Проверяет, свёрнута ли секция с мапами (класс "closed").
   * @returns true, если секция свёрнута.
   */
  async isMapsSectionCollapsed(): Promise<boolean> {
    const classes = (await this.getLayoutElement('mapsSection').getAttribute('class')) ?? '';
    return data.collapsedClass.test(classes);
  }

  /**
   * Читает левый край и ширину видимого элемента без шага отчёта.
   * @param name Элемент раскладки.
   * @returns Левый край и ширина, px.
   */
  async readElementBox(name: LayoutElement): Promise<HorizontalBox> {
    const box = await this.getLayoutElement(name).filter({ visible: true }).first().boundingBox();
    if (!box) throw new Error(`Элемент ${name} не отрисован`);
    return { left: Math.round(box.x), width: Math.round(box.width) };
  }

  /**
   * Читает раскладку редактора без шага отчёта.
   * @returns Положение секции с мапами, области мапы, "Info" и "Notes".
   */
  async readLayout(): Promise<EditorLayout> {
    return {
      mapsSection: await this.readElementBox('mapsSection'),
      mapArea: await this.readElementBox('mapArea'),
      infoSection: await this.readElementBox('infoSection'),
      notesSection: await this.readElementBox('notesSection'),
    };
  }

  /**
   * Читает раскладку редактора, когда она перестала меняться: два чтения подряд с интервалом опроса
   * совпадают (перестройка после сворачивания может идти не мгновенно).
   * @returns Положение секции с мапами, области мапы, "Info" и "Notes".
   */
  async readStableLayout(): Promise<EditorLayout> {
    const section = data.selectors.mapsSection;
    return test.step(`Прочитать раскладку редактора [секция=${section}]`, async () => {
      let previous = '';
      let layout: EditorLayout | undefined;
      await expect
        .poll(
          async () => {
            layout = await this.readLayout();
            const current = JSON.stringify(layout);
            const stable = current === previous;
            previous = current;
            return stable;
          },
          { timeout: plotData.editorTimeoutMs, intervals: [data.layoutPollIntervalMs] },
        )
        .toBe(true);
      if (!layout) throw new Error('Раскладка редактора не прочитана');
      return layout;
    });
  }

  /**
   * Нажимает кнопку сворачивания или разворачивания секции с мапами и дожидается нужного состояния.
   * Только что открытый редактор обрабатывает нажатия с задержкой, поэтому повторное нажатие — только
   * если состояние не сменилось за время ожидания.
   * @param collapsed true — свернуть секцию, false — развернуть.
   */
  async toggleMapsSection(collapsed: boolean): Promise<void> {
    const isCollapsed = this.isMapsSectionCollapsed.bind(this);
    const button = this.getLayoutElement(collapsed ? 'collapseButton' : 'expandButton');
    await test.step(`Нажать кнопку секции с мапами [свернуть=${collapsed}]`, () =>
      expect(async () => {
        if ((await isCollapsed()) !== collapsed)
          await button.click({ timeout: plotData.treeClickTimeoutMs });
        await expect.poll(isCollapsed, { timeout: plotData.treeClickTimeoutMs }).toBe(collapsed);
      }).toPass({ timeout: plotData.editorTimeoutMs }));
  }

  /**
   * Проверяет исходный вид до шага 1: секция с мапами развёрнута, дерево мап, "Info" и "Notes" видны, а
   * область мапы начинается справа от секции — иначе проверки 1.1 и 2.1 прошли бы без действия.
   * @returns Раскладка редактора до сворачивания.
   */
  async checkInitialLayout(): Promise<EditorLayout> {
    await this.checkEqual(
      await this.isMapsSectionCollapsed(),
      false,
      'секция с мапами свёрнута до шага 1',
    );
    await this.checkVisibility([
      this.visibleTreeHeaders.first(),
      this.getLayoutElement('collapseButton'),
      this.getLayoutElement('infoSection'),
      this.getLayoutElement('notesSection'),
    ]);
    const layout = await this.readStableLayout();
    const { mapsSection, mapArea } = layout;
    await this.checkMinimum(
      mapArea.left - mapsSection.left,
      data.layoutTolerancePx + 1,
      'смещение области мапы правее секции с мапами до шага 1',
    );
    return layout;
  }

  /**
   * Проверяет пункт 1.1 отдельными проверками: секция свёрнута (класс, дерево мап скрыто, секция стала
   * уже), область мапы начинается сразу за свёрнутой секцией и стала шире ровно на освободившееся место,
   * "Info" и "Notes" стали шире.
   * @param before Раскладка до сворачивания.
   * @param expected Пункт Expected results.
   */
  async checkSectionCollapsed(before: EditorLayout, expected: string): Promise<void> {
    const tolerance = data.layoutTolerancePx;
    await this.checkClass(this.getLayoutElement('mapsSection'), data.collapsedClass, expected);
    await this.checkElementCount(this.visibleTreeHeaders, 0, expected);
    const after = await this.readStableLayout();
    const freed = before.mapsSection.width - after.mapsSection.width;
    await this.checkMinimum(
      freed,
      tolerance + 1,
      `сужение секции с мапами (было ${before.mapsSection.width}, стало ${after.mapsSection.width})`,
      expected,
    );
    const sectionRight = after.mapsSection.left + after.mapsSection.width;
    await this.checkEqual(
      Math.abs(after.mapArea.left - sectionRight) <= tolerance,
      true,
      `левый край области мапы (${after.mapArea.left}) у правого края свёрнутой секции (${sectionRight})`,
      expected,
    );
    const grown = after.mapArea.width - before.mapArea.width;
    await this.checkEqual(
      Math.abs(grown - freed) <= tolerance,
      true,
      `рост ширины области мапы (${grown}) равен освободившемуся месту (${freed})`,
      expected,
    );
    await this.checkMinimum(
      after.infoSection.width - before.infoSection.width,
      tolerance + 1,
      `рост ширины "Info" (было ${before.infoSection.width}, стало ${after.infoSection.width})`,
      expected,
    );
    await this.checkMinimum(
      after.notesSection.width - before.notesSection.width,
      tolerance + 1,
      `рост ширины "Notes" (было ${before.notesSection.width}, стало ${after.notesSection.width})`,
      expected,
    );
  }

  /**
   * Проверяет пункт 2.1 отдельными проверками: секция развёрнута (нет класса "closed", дерево мап видно),
   * ширина секции и левый край области мапы — как до сворачивания.
   * @param before Раскладка до сворачивания.
   * @param expected Пункт Expected results.
   */
  async checkSectionExpanded(before: EditorLayout, expected: string): Promise<void> {
    const tolerance = data.layoutTolerancePx;
    const classes = (await this.getLayoutElement('mapsSection').getAttribute('class')) ?? '';
    await this.checkPatternAbsent(classes, data.collapsedClass, 'класс секции с мапами', expected);
    await this.checkVisibility(this.visibleTreeHeaders.first(), expected);
    const after = await this.readStableLayout();
    await this.checkEqual(
      Math.abs(after.mapsSection.width - before.mapsSection.width) <= tolerance,
      true,
      `ширина секции с мапами (${after.mapsSection.width}) как до сворачивания (${before.mapsSection.width})`,
      expected,
    );
    await this.checkEqual(
      Math.abs(after.mapArea.left - before.mapArea.left) <= tolerance,
      true,
      `левый край области мапы (${after.mapArea.left}) как до сворачивания (${before.mapArea.left})`,
      expected,
    );
  }

  /**
   * Разворачивает секцию с мапами обратно, если редактор открыт и секция свёрнута.
   */
  async restoreMapsSection(): Promise<void> {
    const editor = this.editorPageIfOpen;
    if (!editor || editor.isClosed() || !(await this.isMapsSectionCollapsed())) return;
    await this.toggleMapsSection(false);
  }

  /**
   * Выполняет уборку подготовки (Cleanup кейса не требуется): секция с мапами разворачивается при
   * необходимости, затем уборка AA-900740-001 (ECU Editor закрывается, черновой профиль этого прогона
   * удаляется); ошибка одного шага не пропускает следующие.
   */
  override async cleanUpCase(): Promise<void> {
    await cleanUpAll([() => this.restoreMapsSection(), () => super.cleanUpCase()]);
  }

  /**
   * Сценарий AA-900743-001: в ECU Editor чернового профиля на мапе "Vehicle Speed Limits" секция с мапами
   * сворачивается — остальные секции занимают освободившееся место, затем секция разворачивается.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkMapsSectionCollapse({
    mapsSectionCollapsePage: page,
    expectedResult,
  }: MapsSectionCollapseFixtures): Promise<void> {
    const before = await page.checkInitialLayout();

    // Шаг 1: свернуть секцию с мапами.
    await page.toggleMapsSection(true);

    // 1.1 — секция свёрнута, остальные секции заняли освободившееся пространство.
    await page.checkSectionCollapsed(before, data.expected.collapsed);

    // Шаг 2: развернуть секцию с мапами.
    await page.toggleMapsSection(false);

    // 2.1 — секция развёрнута.
    // expectedResult — текст пункта 2.1 из uiExpectedResults.json.
    await page.checkSectionExpanded(before, expectedResult);
  }
}
