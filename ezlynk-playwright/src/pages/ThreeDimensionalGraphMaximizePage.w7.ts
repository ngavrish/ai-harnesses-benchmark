import { test, type Locator } from '@playwright/test';
import { THREE_DIMENSIONAL_GRAPH_MAXIMIZE as data } from '../testdata/threeDimensionalGraphMaximize.w7.js';
import { expect } from '../ui/failureEvidence.js';
import { ThreeDimensionalBlendingPage } from './ThreeDimensionalBlendingPage.w7.js';

type GraphMaximizeFixtures = Parameters<
  Parameters<typeof import('../testdata/threeDimensionalGraphMaximizeFixtures.w7.js').test>[2]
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
 * ECU Editor чернового профиля: максимизация 3D-графика мапы "Torque to Fuel Qty (EOM0)" скрывает
 * секции "Info" и "Notes", сворачивает секцию с мапами и оставляет вместо таблицы строку "Adjust";
 * подготовка и уборка кейса AA-900738-001. Только UI (база — страница AA-900730-001): строки списков
 * ищутся прокруткой с догрузкой порций, черновик этого прогона создаётся через "READ-ONLY MODE" →
 * "Create" и удаляется по id через 3dot вкладки INFO.
 */
export class ThreeDimensionalGraphMaximizePage extends ThreeDimensionalBlendingPage {
  /**
   * Возвращает имя чернового профиля кейса с меткой прогона.
   * @returns Имя профиля.
   */
  protected override get caseCopyName(): string {
    return data.copyName;
  }

  /**
   * Находит элемент ECU Editor по селектору данных кейса.
   * @param name Имя селектора.
   * @returns Локатор элемента.
   */
  getEditorElement(name: keyof typeof data.selectors): Locator {
    return this.editorPage.locator(data.selectors[name]);
  }

  /**
   * Находит видимые элементы ECU Editor по селектору данных кейса.
   * @param name Имя селектора.
   * @returns Локатор видимых элементов.
   */
  getVisibleElements(name: keyof typeof data.selectors): Locator {
    return this.getEditorElement(name).filter({ visible: true });
  }

  /**
   * Находит поле правки значений в строке "Adjust".
   * @returns Локатор видимого поля строки "Adjust".
   */
  get adjustField(): Locator {
    return this.getEditorElement('adjustRow')
      .locator(data.selectors.adjustField)
      .filter({ visible: true });
  }

  /**
   * Проверяет, развёрнут ли 3D-график на всю рабочую область редактора.
   * @returns true, если редактор в режиме максимизации графика.
   */
  async isGraphMaximized(): Promise<boolean> {
    const classes = (await this.getEditorElement('editorContainer').getAttribute('class')) ?? '';
    return data.fullScreenClass.test(classes);
  }

  /**
   * Нажимает кнопку размера 3D-графика и дожидается нужного режима. Только что открытый редактор
   * обрабатывает нажатия с задержкой, поэтому повторное нажатие — только если режим не сменился за
   * время ожидания.
   * @param maximized true — развернуть график, false — вернуть исходный размер.
   */
  async toggleGraphSize(maximized: boolean): Promise<void> {
    const isMaximized = this.isGraphMaximized.bind(this);
    const button = this.getEditorElement('resizeButton');
    await test.step(`Нажать кнопку размера 3D-графика [развернуть=${maximized}]`, () =>
      expect(async () => {
        if ((await isMaximized()) !== maximized)
          await button.click({ timeout: data.resizeAttemptTimeoutMs });
        await expect.poll(isMaximized, { timeout: data.resizeAttemptTimeoutMs }).toBe(maximized);
      }).toPass({ timeout: data.editorTimeoutMs }));
  }

  /**
   * Проверяет исходный вид мапы до максимизации: видны "Info", "Notes", дерево мап, таблица и строка
   * "Adjust" — иначе проверка 2.1 прошла бы без действия.
   */
  async checkInitialLayout(): Promise<void> {
    await this.checkEqual(await this.isGraphMaximized(), false, 'график развёрнут до шага 2');
    await this.checkVisibility([
      this.getEditorElement('infoSection'),
      this.getEditorElement('notesSection'),
      this.getEditorElement('mapsTree'),
      this.getEditorElement('tableBody'),
      this.getEditorElement('adjustRow'),
    ]);
    await this.checkMinimum(
      await this.getVisibleElements('tableCells').count(),
      1,
      'видимых ячеек таблицы до максимизации',
    );
  }

  /**
   * Проверяет вид мапы после максимизации графика (пункт 2.1) отдельными проверками.
   * @param expected Пункт Expected results.
   */
  async checkMaximizedLayout(expected: string): Promise<void> {
    await this.checkClass(this.getEditorElement('editorContainer'), data.fullScreenClass, expected);
    await this.checkElementCount(this.getVisibleElements('infoSection'), 0, expected);
    await this.checkElementCount(this.getVisibleElements('notesSection'), 0, expected);
    await this.checkClass(this.getEditorElement('mapsSection'), data.collapsedClass, expected);
    await this.checkElementCount(this.getVisibleElements('mapsTree'), 0, expected);
    await this.checkElementCount(this.getVisibleElements('tableBody'), 0, expected);
    await this.checkElementCount(this.getVisibleElements('tableCells'), 0, expected);
    await this.checkVisibility(this.getEditorElement('adjustRow'), expected);
    await this.checkElementCount(this.adjustField, 1, expected);
    await this.checkAttribute(
      this.adjustField,
      'placeholder',
      data.adjustPlaceholder,
      {},
      expected,
    );
  }

  /**
   * Выполняет Preconditions: вход техником A, черновой профиль этого прогона открыт в ECU Editor.
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.openCaseDraftInEditor();
    await this.checkText(this.editorProfileName, formatExactText(data.copyName));
  }

  /**
   * Возвращает 3D-график к исходному размеру, если редактор открыт и график развёрнут.
   */
  async restoreGraphSize(): Promise<void> {
    const editor = this.editorPageIfOpen;
    if (!editor || editor.isClosed() || !(await this.isGraphMaximized())) return;
    await this.toggleGraphSize(false);
  }

  /**
   * Выполняет Cleanup: график возвращается к исходному размеру, затем ECU Editor закрывается и черновой
   * профиль этого прогона удаляется; ошибка одного шага не пропускает следующие.
   */
  override async cleanUpCase(): Promise<void> {
    let restoreError: unknown;
    try {
      await this.restoreGraphSize();
    } catch (error) {
      restoreError = error;
    }
    await super.cleanUpCase();
    if (restoreError) throw restoreError;
  }

  /**
   * Сценарий AA-900738-001: в ECU Editor чернового профиля выбирается мапа с 3D-графиком "Torque to Fuel
   * Qty (EOM0)", график максимизируется; "Info" и "Notes" исчезают, секция с мапами сворачивается, вместо
   * таблицы остаётся строка "Adjust".
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkGraphMaximize({
    graphMaximizePage: page,
    expectedResult,
  }: GraphMaximizeFixtures): Promise<void> {
    const { map } = data;

    // Шаг 1: выбрать мапу "Torque to Fuel Qty (EOM0)" в левой секции.
    await page.selectThreeDimensionalMap();
    await page.checkText(page.openedMapName, formatExactText(map.name));
    await page.checkInitialLayout();

    // Шаг 2: максимизировать график; 2.1 — "Info" и "Notes" скрыты, секция мап свёрнута, только "Adjust".
    await page.toggleGraphSize(true);
    // expectedResult — текст пункта 2.1 из uiExpectedResults.json.
    await page.checkMaximizedLayout(expectedResult);
  }
}
