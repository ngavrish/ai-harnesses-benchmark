import { test, type Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_NOTES_CLOSE_INFO as data } from '../testdata/ecuNotesCloseInfo.js';
import { THREE_DIMENSIONAL_POINT_SELECTION as plotData } from '../testdata/threeDimensionalPointSelection.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuInfoCloseNotesPage } from './EcuInfoCloseNotesPage.js';

type NotesCloseInfoFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuNotesCloseInfoFixtures.js').test>[2]
>[0];

/** Положение и высота секции на странице, px. */
type SectionBox = { top: number; height: number };

/**
 * ECU Editor чернового профиля: закрытие секции "Notes" на мапе "Vehicle Speed Limits" — "Notes" скрыта,
 * её место занимает расширенная "Info"; подготовка и уборка кейса AA-900742-001. Черновой профиль (копия
 * "AAT-REAL pub 5"), выбор мапы и открытие "Info" и "Notes" — как в AA-900740-001.
 */
export class EcuNotesCloseInfoPage extends EcuInfoCloseNotesPage {
  /**
   * Возвращает имя чернового профиля кейса с меткой прогона.
   * @returns Имя профиля.
   */
  protected override get caseCopyName(): string {
    return data.copyName;
  }

  /**
   * Находит элемент секции "Notes" или её флажка по селектору данных кейса.
   * @param name Имя селектора.
   * @returns Локатор элемента.
   */
  getNotesElement(name: keyof typeof data.selectors): Locator {
    return this.editorPage.locator(data.selectors[name]);
  }

  /**
   * Закрывает секцию "Notes" значком закрытия в её заголовке. Только что открытый редактор обрабатывает
   * нажатия с задержкой, поэтому повторное нажатие — только если секция всё ещё видна.
   */
  async closeNotesSection(): Promise<void> {
    const notes = this.getSideElement('notesSection');
    const icon = this.getNotesElement('notesCloseIcon');
    await test.step(`Нажать значок закрытия секции Notes [локатор=${icon}]`, () =>
      expect(async () => {
        if (await notes.isVisible()) await icon.click({ timeout: plotData.treeClickTimeoutMs });
        await notes.waitFor({ state: 'hidden', timeout: plotData.treeClickTimeoutMs });
      }).toPass({ timeout: plotData.editorTimeoutMs }));
  }

  /**
   * Проверяет пункт 1.1 отдельными проверками: "Notes" скрыта, "Info" видна, её верх не сместился, она стала
   * выше и заняла место обеих секций.
   * @param before Положение секций до закрытия "Notes".
   * @param expected Пункт Expected results.
   */
  async checkInfoTookNotesPlace(
    before: { info: SectionBox; notes: SectionBox },
    expected: string,
  ): Promise<void> {
    const tolerance = data.layoutTolerancePx;
    await this.checkElementCount(this.getVisibleSection('notesSection'), 0, expected);
    await this.checkVisibility(this.getSideElement('infoSection'), expected);
    const info = await this.readSectionBox('infoSection');
    await this.checkEqual(
      Math.abs(info.top - before.info.top) <= tolerance,
      true,
      `верх "Info" (${info.top}) на прежнем месте (${before.info.top})`,
      expected,
    );
    await this.checkMinimum(
      info.height - before.info.height,
      tolerance + 1,
      `рост высоты "Info" (было ${before.info.height}, стало ${info.height})`,
      expected,
    );
    const combined = before.notes.top + before.notes.height - before.info.top;
    await this.checkEqual(
      Math.abs(info.height - combined) <= tolerance,
      true,
      `высота "Info" (${info.height}) равна месту "Info" и "Notes" (${combined})`,
      expected,
    );
  }

  /**
   * Открывает секцию "Notes" обратно, если редактор открыт и секция скрыта: меню "View options" → флажок
   * "Notes" включается, меню закрывается.
   */
  async restoreNotesSection(): Promise<void> {
    const editor = this.editorPageIfOpen;
    if (!editor || editor.isClosed()) return;
    const notes = this.getSideElement('notesSection');
    if (await notes.isVisible()) return;
    const option = this.getNotesElement('notesOption');
    await this.toggleViewOptions(true);
    if (!(await option.isChecked())) await this.click(this.getNotesElement('notesOptionLabel'));
    await test.step(`Дождаться включения флажка [локатор=${option}]`, () =>
      expect(option).toBeChecked({ timeout: plotData.treeClickTimeoutMs }));
    await this.toggleViewOptions(false);
    await this.waitForEditorElement(notes);
  }

  /**
   * Выполняет Cleanup: "Notes" открывается обратно, затем уборка AA-900740-001 ("Info" обратно при
   * необходимости, ECU Editor закрывается, черновой профиль этого прогона удаляется); ошибка одного шага не
   * пропускает следующие.
   */
  override async cleanUpCase(): Promise<void> {
    await cleanUpAll([() => this.restoreNotesSection(), () => super.cleanUpCase()]);
  }

  /**
   * Сценарий AA-900742-001: в ECU Editor чернового профиля на мапе "Vehicle Speed Limits" с открытыми "Info"
   * и "Notes" закрывается "Notes" — секция скрыта, её место занимает расширенная "Info".
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkNotesCloseInfo({
    notesCloseInfoPage: page,
    expectedResult,
  }: NotesCloseInfoFixtures): Promise<void> {
    const before = await page.checkInitialSections();

    // Шаг 1: закрыть секцию "Notes".
    await page.closeNotesSection();

    // 1.1 — "Notes" скрыта, её место занимает расширенная "Info".
    // expectedResult — текст пункта 1.1 из uiExpectedResults.json.
    await page.checkInfoTookNotesPlace(before, expectedResult);
  }
}
