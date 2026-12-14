import { test, type Locator, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_MAP_NOTES_INPUT as data } from '../testdata/ecuMapNotesInput.js';
import { THREE_DIMENSIONAL_POINT_SELECTION as plotData } from '../testdata/threeDimensionalPointSelection.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuInfoCloseNotesPage } from './EcuInfoCloseNotesPage.js';

type NotesInputFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuMapNotesInputFixtures.js').test>[2]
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
 * ECU Editor чернового профиля: ввод текста в секцию "Notes" мапы "Vehicle Speed Limits"; подготовка и
 * уборка кейса AA-900741-001. Черновой профиль (копия "AAT-REAL pub 5"), выбор мапы и секции справа от
 * мапы — как в AA-900740-001.
 */
export class EcuMapNotesInputPage extends EcuInfoCloseNotesPage {
  /**
   * Возвращает имя чернового профиля кейса с меткой прогона.
   * @returns Имя профиля.
   */
  protected override get caseCopyName(): string {
    return data.copyName;
  }

  /**
   * Находит поле заметки секции "Notes".
   * @returns Локатор поля заметки.
   */
  get notesField(): Locator {
    return this.editorPage.locator(data.selectors.notesField);
  }

  /**
   * Находит элемент поля заметки секции "Notes".
   * @param name Имя селектора: значок редактирования, поле ввода, кнопка "готово" или текст заметки.
   * @returns Локатор элемента.
   */
  getNotesElement(name: 'editIcon' | 'input' | 'doneButton' | 'preview'): Locator {
    return this.notesField.locator(data.selectors[name]);
  }

  /**
   * Шаг 1: открывает секцию "Notes" для ввода значком редактирования и дожидается поля ввода. Только что
   * открытый редактор обрабатывает нажатия с задержкой, поэтому повторное нажатие — только если поле
   * ввода всё ещё скрыто.
   */
  async openNotesInput(): Promise<void> {
    const icon = this.getNotesElement('editIcon');
    const input = this.getNotesElement('input');
    await test.step(`Нажать значок редактирования секции Notes [локатор=${icon}]`, () =>
      expect(async () => {
        if (!(await input.isVisible())) await icon.click({ timeout: plotData.treeClickTimeoutMs });
        await input.waitFor({ state: 'visible', timeout: plotData.treeClickTimeoutMs });
      }).toPass({ timeout: plotData.editorTimeoutMs }));
  }

  /**
   * Вводит текст заметки, нажимает "готово" и дожидается ответа стенда на сохранение заметки.
   * @param text Текст заметки (пустая строка очищает заметку).
   * @returns Ответ стенда на сохранение заметки.
   */
  async saveNote(text: string): Promise<Response> {
    const prefix = `${data.api.notePrefix}${this.caseCopyId}/`;
    const saved = this.editorPage.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname.startsWith(prefix),
      { timeout: plotData.editorTimeoutMs },
    );
    saved.catch(() => undefined);
    await this.fill(this.getNotesElement('input'), text);
    await this.click(this.getNotesElement('doneButton'));
    return test.step(`Дождаться HTTP-ответа сохранения заметки [путь=${prefix}]`, () => saved);
  }

  /**
   * Проверяет исходный вид до шага 1: секция "Notes" видна и пуста (показывает подсказку), иначе
   * проверка 2.1 прошла бы без ввода.
   */
  async checkNotesEmpty(): Promise<void> {
    await this.waitForEditorElement(this.notesField);
    const preview = this.getNotesElement('preview');
    await this.checkVisibility(preview);
    await this.checkClass(preview, data.placeholderClass);
  }

  /**
   * Проверяет пункт 2.1 отдельными проверками: стенд принял сохранение, текст секции "Notes" равен
   * введённому, вместо подсказки показана заметка.
   * @param response Ответ стенда на сохранение заметки.
   * @param text Введённый текст.
   * @param expected Пункт Expected results.
   */
  async checkNoteShown(response: Response, text: string, expected: string): Promise<void> {
    const preview = this.getNotesElement('preview');
    await this.checkEqual(response.ok(), true, 'сохранение заметки принято стендом', expected);
    await this.checkVisibility(preview, expected);
    await this.checkText(preview, formatExactText(text), expected);
    await this.checkEqual(
      data.placeholderClass.test((await preview.getAttribute('class')) ?? ''),
      false,
      'подсказка пустой заметки скрыта',
      expected,
    );
  }

  /**
   * Удаляет введённый текст заметки, если редактор открыт и заметка не пуста.
   */
  async clearNote(): Promise<void> {
    const editor = this.editorPageIfOpen;
    if (!editor || editor.isClosed()) return;
    if (!(await this.notesField.isVisible())) return;
    const preview = this.getNotesElement('preview');
    const input = this.getNotesElement('input');
    const previewClass = (await preview.getAttribute('class')) ?? '';
    const isEmpty = (await preview.isVisible()) && data.placeholderClass.test(previewClass);
    if (isEmpty && !(await input.isVisible())) return;
    await this.openNotesInput();
    const response = await this.saveNote('');
    await this.checkEqual(response.ok(), true, 'очистка заметки принята стендом');
  }

  /**
   * Выполняет Cleanup: текст заметки удаляется, затем ECU Editor закрывается и черновой профиль этого
   * прогона удаляется; ошибка одного шага не пропускает следующие.
   */
  override async cleanUpCase(): Promise<void> {
    await cleanUpAll([() => this.clearNote(), () => super.cleanUpCase()]);
  }

  /**
   * Сценарий AA-900741-001: в ECU Editor чернового профиля на мапе "Vehicle Speed Limits" открывается
   * секция "Notes" и в неё вводится "AAT-REAL note 1" — текст отображается в секции.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkNotesInput({
    notesInputPage: page,
    expectedResult,
  }: NotesInputFixtures): Promise<void> {
    await page.checkNotesEmpty();

    // Шаг 1: открыть секцию "Notes" мапы.
    await page.openNotesInput();

    // Шаг 2: ввести "AAT-REAL note 1".
    const response = await page.saveNote(data.noteText);

    // 2.1 — введённый текст отображается в секции "Notes".
    // expectedResult — текст пункта 2.1 из uiExpectedResults.json.
    await page.checkNoteShown(response, data.noteText, expectedResult);
  }
}
