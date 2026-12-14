import { test, type Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_INFO_CLOSE_NOTES as data } from '../testdata/ecuInfoCloseNotes.js';
import { THREE_DIMENSIONAL_POINT_SELECTION as plotData } from '../testdata/threeDimensionalPointSelection.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuMapInfoUnitsPage } from './EcuMapInfoUnitsPage.js';

type InfoCloseNotesFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuInfoCloseNotesFixtures.js').test>[2]
>[0];

/** Секция справа от мапы. */
type SideSection = 'infoSection' | 'notesSection';

/** Положение и высота секции на странице, px. */
type SectionBox = { top: number; height: number };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * ECU Editor чернового профиля: закрытие секции "Info" на мапе "Vehicle Speed Limits" — "Info" скрыта, её
 * место занимает расширенная "Notes"; подготовка и уборка кейса AA-900740-001. Черновой профиль (копия
 * "AAT-REAL pub 5"), выбор мапы и открытие "Info" — как в AA-900739-001.
 */
export class EcuInfoCloseNotesPage extends EcuMapInfoUnitsPage {
  /**
   * Возвращает имя чернового профиля кейса с меткой прогона.
   * @returns Имя профиля.
   */
  protected override get caseCopyName(): string {
    return data.copyName;
  }

  /**
   * Находит элемент секций справа от мапы по селектору данных кейса.
   * @param name Имя селектора.
   * @returns Локатор элемента.
   */
  getSideElement(name: keyof typeof data.selectors): Locator {
    return this.editorPage.locator(data.selectors[name]);
  }

  /**
   * Находит секцию справа от мапы, только если она видна.
   * @param name Секция.
   * @returns Локатор видимой секции.
   */
  getVisibleSection(name: SideSection): Locator {
    return this.getSideElement(name).filter({ visible: true });
  }

  /**
   * Читает положение верхнего края и высоту видимой секции.
   * @param name Секция.
   * @returns Верх и высота секции, px.
   */
  async readSectionBox(name: SideSection): Promise<SectionBox> {
    const section = this.getVisibleSection(name).first();
    return test.step(`Прочитать положение секции [секция=${name}]`, async () => {
      await section.waitFor({ state: 'visible', timeout: plotData.editorTimeoutMs });
      const box = await section.boundingBox();
      if (!box) throw new Error(`Секция ${name} не отрисована`);
      return { top: Math.round(box.y), height: Math.round(box.height) };
    });
  }

  /**
   * Закрывает секцию "Info" значком закрытия в её заголовке. Только что открытый редактор обрабатывает
   * нажатия с задержкой, поэтому повторное нажатие — только если секция всё ещё видна.
   */
  async closeInfoSection(): Promise<void> {
    const info = this.getSideElement('infoSection');
    const icon = this.getSideElement('infoCloseIcon');
    await test.step(`Нажать значок закрытия секции Info [локатор=${icon}]`, () =>
      expect(async () => {
        if (await info.isVisible()) await icon.click({ timeout: plotData.treeClickTimeoutMs });
        await info.waitFor({ state: 'hidden', timeout: plotData.treeClickTimeoutMs });
      }).toPass({ timeout: plotData.editorTimeoutMs }));
  }

  /**
   * Проверяет исходный вид до шага 1: "Info" и "Notes" видны, "Info" выше "Notes" — иначе проверка 1.1
   * прошла бы без действия.
   * @returns Положение "Info" и "Notes" до закрытия "Info".
   */
  async checkInitialSections(): Promise<{ info: SectionBox; notes: SectionBox }> {
    await this.checkVisibility([
      this.getSideElement('infoSection'),
      this.getSideElement('notesSection'),
    ]);
    const info = await this.readSectionBox('infoSection');
    const notes = await this.readSectionBox('notesSection');
    await this.checkMinimum(notes.top - info.top, 1, 'смещение "Notes" ниже "Info" до шага 1');
    return { info, notes };
  }

  /**
   * Проверяет пункт 1.1 отдельными проверками: "Info" скрыта, "Notes" видна, начинается на месте "Info",
   * стала выше и заняла место обеих секций.
   * @param before Положение секций до закрытия "Info".
   * @param expected Пункт Expected results.
   */
  async checkNotesTookInfoPlace(
    before: { info: SectionBox; notes: SectionBox },
    expected: string,
  ): Promise<void> {
    const tolerance = data.layoutTolerancePx;
    await this.checkElementCount(this.getVisibleSection('infoSection'), 0, expected);
    await this.checkVisibility(this.getSideElement('notesSection'), expected);
    const notes = await this.readSectionBox('notesSection');
    await this.checkEqual(
      Math.abs(notes.top - before.info.top) <= tolerance,
      true,
      `верх "Notes" (${notes.top}) на месте верха "Info" (${before.info.top})`,
      expected,
    );
    await this.checkMinimum(
      notes.height - before.notes.height,
      tolerance + 1,
      `рост высоты "Notes" (было ${before.notes.height}, стало ${notes.height})`,
      expected,
    );
    const combined = before.notes.top + before.notes.height - before.info.top;
    await this.checkEqual(
      Math.abs(notes.height - combined) <= tolerance,
      true,
      `высота "Notes" (${notes.height}) равна месту "Info" и "Notes" (${combined})`,
      expected,
    );
  }

  /**
   * Выполняет Preconditions: вход техником A, черновой профиль этого прогона открыт в ECU Editor, выбрана
   * мапа "Vehicle Speed Limits", секции "Info" и "Notes" открыты.
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.selectMap(data.mapName);
    await this.checkText(this.openedMapName, formatExactText(data.mapName));
    await this.openInfoSection();
    await this.waitForEditorElement(this.getSideElement('notesSection'));
  }

  /**
   * Открывает секцию "Info" обратно, если редактор открыт и секция скрыта.
   */
  async restoreInfoSection(): Promise<void> {
    const editor = this.editorPageIfOpen;
    if (!editor || editor.isClosed()) return;
    if (await this.getSideElement('infoSection').isVisible()) return;
    await this.openInfoSection();
  }

  /**
   * Выполняет Cleanup: "Info" открывается обратно, затем ECU Editor закрывается и черновой профиль этого
   * прогона удаляется; ошибка одного шага не пропускает следующие.
   */
  override async cleanUpCase(): Promise<void> {
    await cleanUpAll([() => this.restoreInfoSection(), () => super.cleanUpCase()]);
  }

  /**
   * Сценарий AA-900740-001: в ECU Editor чернового профиля на мапе "Vehicle Speed Limits" с открытыми "Info"
   * и "Notes" закрывается "Info" — секция скрыта, её место занимает расширенная "Notes".
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkInfoCloseNotes({
    infoCloseNotesPage: page,
    expectedResult,
  }: InfoCloseNotesFixtures): Promise<void> {
    const before = await page.checkInitialSections();

    // Шаг 1: закрыть секцию "Info".
    await page.closeInfoSection();

    // 1.1 — "Info" скрыта, её место занимает расширенная "Notes".
    // expectedResult — текст пункта 1.1 из uiExpectedResults.json.
    await page.checkNotesTookInfoPlace(before, expectedResult);
  }
}
