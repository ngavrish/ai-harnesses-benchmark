import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_CAN_COMMAND_FIELDS_EDIT as data } from '../testdata/ecuProfileCanCommandFieldsEdit.js';
import { ECU_PROFILE_CAN_COMMANDS_TABLE as table } from '../testdata/ecuProfileCanCommandsTable.js';
import { EcuProfileCanCommandPageOpenPage } from './EcuProfileCanCommandPageOpenPage.js';

type CanCommandFieldsEditFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanCommandFieldsEditFixtures.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactPattern(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Страница CAN-команды (AA-900399-001): изменение имени, repeat rate и описания команды "AA-900399 cmd"
 * собственной копии "AA-900399 CAN"; подготовка копии с командой и уборка команды и копии.
 */
export class EcuProfileCanCommandFieldsEditPage extends EcuProfileCanCommandPageOpenPage {
  /** Id копии "AA-900399 CAN" этого прогона. */
  fieldsProfileId: number | undefined;

  /** Id команды "AA-900399 cmd" из ответа стенда на сохранение. */
  fieldsCommandId: number | undefined;

  /**
   * Находит компонент поля страницы команды по суффиксу test-id ("command_name" / "command_description").
   * @param field Суффикс test-id поля.
   * @returns Локатор компонента app-textarea.
   */
  findCommandField(field: string): Locator {
    return this.commandPage
      .locator('app-textarea')
      .filter({ has: this.page.locator(`.textarea__content[test-id$="_${field}"]`) });
  }

  /**
   * Находит поле "COMMAND NAME".
   * @returns Локатор app-textarea имени.
   */
  get nameField(): Locator {
    return this.findCommandField('command_name');
  }

  /**
   * Находит поле "DESCRIPTION".
   * @returns Локатор app-textarea описания.
   */
  get descriptionField(): Locator {
    return this.findCommandField('command_description');
  }

  /**
   * Находит отображаемый текст поля.
   * @param field Локатор поля.
   * @returns Локатор абзаца предпросмотра.
   */
  findFieldPreview(field: Locator): Locator {
    return field.locator('p.textarea__content__field__field-item_text_preview');
  }

  /**
   * Находит редактор поля (input имени или textarea описания).
   * @param field Локатор поля.
   * @returns Локатор редактора.
   */
  findFieldEditor(field: Locator): Locator {
    return field.locator('.textarea__content__field__field-item_text_editable');
  }

  /**
   * Находит кнопку с иконкой карандаша рядом с полем.
   * @param field Локатор поля.
   * @returns Локатор карандаша.
   */
  findFieldPencil(field: Locator): Locator {
    return field.locator('.textarea__content__controls-img');
  }

  /**
   * Находит кнопку с иконкой галочки рядом с полем.
   * @param field Локатор поля.
   * @returns Локатор галочки.
   */
  findFieldCheckmark(field: Locator): Locator {
    return field.locator('.textarea__content__field__actions__button-ok');
  }

  /**
   * Находит модальное окно "CHANGE REPEAT RATE".
   * @returns Локатор модального окна.
   */
  get repeatRateModal(): Locator {
    return this.page.locator('app-change-repeat-rate-modal');
  }

  /**
   * Находит заголовок модального окна "CHANGE REPEAT RATE".
   * @returns Локатор заголовка.
   */
  get repeatRateModalTitle(): Locator {
    return this.repeatRateModal.locator('app-modal-title .title');
  }

  /**
   * Находит плашки значений repeat rate в модальном окне.
   * @returns Локатор плашек.
   */
  get repeatRateTiles(): Locator {
    return this.repeatRateModal.locator('app-repeat-rate .repeat-rate-block');
  }

  /**
   * Находит иконку галочки в плашке.
   * @param tile Локатор плашки.
   * @returns Локатор иконки галочки.
   */
  findTileCheckmark(tile: Locator): Locator {
    return tile.locator('img.checkmark-on-list');
  }

  /**
   * Находит строку команды кейса под исходным или новым именем.
   * @returns Локатор строки команды.
   */
  get caseCommandRows(): Locator {
    return this.getCommandRow(data.commandName).or(this.getCommandRow(data.renamedName));
  }

  /**
   * Запускает ожидание ответа на сохранение поля команды.
   * @param field Имя поля в пути API (name, repeatRate, description).
   * @returns Функция ожидания ответа.
   */
  startFieldSaveWait(field: string): () => Promise<Response> {
    return this.startStandResponseWait(
      'PUT',
      data.api.buildCommandFieldPath(this.fieldsProfileId ?? 0, this.fieldsCommandId ?? 0, field),
    );
  }

  /**
   * Нажимает галочку поля и дожидается, пока стенд сохранит значение.
   * @param field Локатор поля.
   * @param apiField Имя поля в пути API.
   */
  async saveFieldWithCheckmark(field: Locator, apiField: string): Promise<void> {
    const saved = this.startFieldSaveWait(apiField);
    await this.click(this.findFieldCheckmark(field));
    const response = await saved();
    await this.checkEqual(response.ok(), true, `сохранение поля ${apiField} принято стендом`);
    await this.waitFor(this.findFieldEditor(field), 'hidden');
  }

  /**
   * Читает подписи плашек repeat rate.
   * @returns Подписи плашек сверху вниз.
   */
  async readRepeatRateValues(): Promise<string[]> {
    const labels = this.repeatRateTiles.locator('.repeat-rate-value');
    return test.step(`Прочитать значения плашек [локатор=${labels}]`, async () =>
      (await labels.allTextContents()).map((text) => text.trim()));
  }

  /**
   * Выполняет Preconditions: вход, копия "AA-900399 CAN" без CAN-команд, команда "AA-900399 cmd"
   * (DESCRIPTION, Line 1: Arb id "7E0", byte 1 "01", интервал "None", "Save"), открыта страница команды.
   */
  async prepareCanCommandFieldsEditCase(): Promise<void> {
    await this.logIn();
    this.preparationStage = 'поиск исходного профиля';
    const sourceId = await this.findSourceProfileId();
    this.preparationStage = 'копирование';
    this.fieldsProfileId = await this.copySourceAs(sourceId, data.profileName);
    this.preparationStage = 'открытие вкладки CAN на DRAFT';
    await this.openDraftProfileInfo(this.fieldsProfileId);
    await this.openCanCommandsTab();
    this.preparationStage = 'удаление перенесённых команд';
    await this.removeTransferredCommands();
    await this.checkElementCount(this.canCommandRows, 0);
    this.preparationStage = 'шаг "1. Add command"';
    await this.click(this.addCommandButton);
    await this.checkText(this.activeStepTitle, data.step1Title);
    await this.fill(this.nameInput, data.commandName);
    await this.fill(this.descriptionInput, data.originalDescription);
    await this.checkValue(this.nameInput, data.commandName);
    await this.checkValue(this.descriptionInput, data.originalDescription);
    const firstNextAt = await this.clickNext();
    this.preparationStage = 'шаг "2. Add command" со строкой "Line 1"';
    await this.checkText(this.activeStepTitle, data.step2Title);
    const arbIdInput = await this.findValueInput(data.line.arbIdColumn);
    await this.fill(arbIdInput, data.line.arbId);
    await this.checkValue(arbIdInput, data.line.arbId);
    const byte1Input = await this.findValueInput(data.line.byte1Column);
    await this.fill(byte1Input, data.line.byte1);
    await this.checkValue(byte1Input, data.line.byte1);
    await this.waitForButtonClickDelay(firstNextAt);
    const secondNextAt = await this.clickNext();
    this.preparationStage = 'шаг "3. Select repeat rate" и Save';
    await this.checkText(this.activeStepTitle, data.step3Title);
    await this.waitForButtonClickDelay(secondNextAt);
    const saved = this.startPrefixResponseWait(
      'POST',
      `${table.api.canCommands}${this.fieldsProfileId}`,
    );
    await this.click(this.getStepButton(data.saveButton));
    const response = await saved();
    await this.checkEqual(response.ok(), true, 'создание CAN-команды принято стендом');
    this.fieldsCommandId = ((await response.json()) as { id: number }).id;
    await this.checkElementCount(this.commandWizard, 0);
    await this.checkText(this.activeProfileTab, data.canTabText);
    this.preparationStage = 'страница команды "AA-900399 cmd"';
    await this.click(
      this.getCommandRow(data.commandName).locator('.main-column .text-cell').first(),
    );
    await this.checkUrl(
      this.page,
      new RegExp(`/profile/${this.fieldsProfileId}/can-commands/${this.fieldsCommandId}(\\?.*)?$`),
    );
    await this.checkText(
      this.findFieldPreview(this.nameField),
      formatExactPattern(data.commandName),
    );
    await this.checkText(this.repeatRateValue, formatExactPattern(data.initialRepeatRate));
    await this.checkText(
      this.findFieldPreview(this.descriptionField),
      formatExactPattern(data.originalDescription),
    );
  }

  /**
   * Cleanup: удаляет команду кейса (новое или исходное имя) через 3dot → "Remove CAN command" → "Delete".
   */
  async removeFieldsEditCommand(): Promise<void> {
    if (this.fieldsProfileId === undefined || this.fieldsCommandId === undefined) return;
    await this.openDraftProfileInfo(this.fieldsProfileId);
    await this.openCanCommandsTab();
    await this.checkElementCount(this.canCommandRows, await this.readCanTabCount());
    const row = this.caseCommandRows;
    if (!(await row.count())) return;
    await this.removeCommandRow(row.first());
    await this.waitFor(row, 'detached');
  }

  /**
   * Сценарий AA-900399-001: переименование команды, смена repeat rate, изменение, удаление и добавление описания.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCanCommandFieldsEdit({
    canCommandFieldsEditPage: page,
    expectedResult,
  }: CanCommandFieldsEditFixtures): Promise<void> {
    const name = page.nameField;
    const description = page.descriptionField;

    // Шаг 1: карандаш у "COMMAND NAME".
    await page.click(page.findFieldPencil(name));

    // Проверка 1.1: поле "COMMAND NAME" редактируемое.
    await page.checkVisibility(page.findFieldEditor(name), data.expected.nameEditable);
    await page.checkEditable(page.findFieldEditor(name), {}, data.expected.nameEditable);

    // Шаги 2–3: ввести новое имя и нажать галочку.
    await page.fill(page.findFieldEditor(name), data.renamedName);
    await page.saveFieldWithCheckmark(name, 'name');

    // Проверка 3.1: в поле отображается новое имя.
    await page.checkText(
      page.findFieldPreview(name),
      formatExactPattern(data.renamedName),
      data.expected.nameSaved,
    );

    // Шаг 4: контрол в поле "REPEAT RATE".
    await page.click(page.repeatRateValue);

    // Проверка 4.1: окно "CHANGE REPEAT RATE" с плашками значений времени.
    await page.checkText(
      page.repeatRateModalTitle,
      data.repeatRateModalTitle,
      data.expected.rateModal,
    );
    const values = await page.readRepeatRateValues();
    await page.checkPattern(
      values.join(', '),
      /^None(, \d+ m?s)+$/,
      'подписи плашек repeat rate',
      data.expected.rateModal,
    );

    // Проверка 4.2: галочка в плашке текущего значения "None".
    const currentIndex = values.indexOf(data.initialRepeatRate);
    const currentTile = page.repeatRateTiles.nth(currentIndex);
    await page.checkElementCount(
      page.findTileCheckmark(currentTile),
      1,
      data.expected.rateCurrentTick,
    );
    await page.checkElementCount(
      page.findTileCheckmark(page.repeatRateTiles),
      1,
      data.expected.rateCurrentTick,
    );

    // Шаг 5: плашка сразу за "None".
    const nextValue = values[currentIndex + 1] ?? '';
    const nextTile = page.repeatRateTiles.nth(currentIndex + 1);
    await page.click(nextTile);

    // Проверка 5.1: галочка в выбранной плашке (и только в ней).
    await page.checkElementCount(
      page.findTileCheckmark(nextTile),
      1,
      data.expected.rateSelectedTick,
    );
    await page.checkClass(nextTile, data.activeTileClass, data.expected.rateSelectedTick);
    await page.checkElementCount(
      page.findTileCheckmark(page.repeatRateTiles),
      1,
      data.expected.rateSelectedTick,
    );

    // Шаг 6: "Save" в окне "CHANGE REPEAT RATE".
    const rateSaved = page.startFieldSaveWait('repeatRate');
    await page.click(page.getModalButton('app-change-repeat-rate-modal', data.saveButton));
    const rateResponse = await rateSaved();
    await page.checkEqual(rateResponse.ok(), true, 'сохранение repeat rate принято стендом');

    // Проверка 6.1: окно закрыто, "REPEAT RATE" показывает выбранное значение
    // (стенд перерисовывает поле чуть позже закрытия окна — checkText ждёт значение сам).
    await page.checkElementCount(page.repeatRateModal, 0, data.expected.rateSaved);
    await page.checkText(
      page.repeatRateValue,
      formatExactPattern(nextValue),
      data.expected.rateSaved,
    );

    // Шаг 7: карандаш у "DESCRIPTION".
    await page.click(page.findFieldPencil(description));

    // Проверка 7.1: поле "DESCRIPTION" редактируемое.
    await page.checkVisibility(
      page.findFieldEditor(description),
      data.expected.descriptionEditable,
    );
    await page.checkEditable(
      page.findFieldEditor(description),
      {},
      data.expected.descriptionEditable,
    );

    // Шаги 8–9: заменить текст и нажать галочку.
    await page.fill(page.findFieldEditor(description), data.changedDescription);
    await page.saveFieldWithCheckmark(description, 'description');

    // Проверка 9.1: новое описание, исходное не отображается.
    await page.checkText(
      page.findFieldPreview(description),
      formatExactPattern(data.changedDescription),
      data.expected.descriptionChanged,
    );
    await page.checkElementCount(
      page.commandPage.getByText(data.originalDescription),
      0,
      data.expected.descriptionChanged,
    );

    // Шаги 10–12: карандаш, удалить текст, галочка.
    await page.click(page.findFieldPencil(description));
    await page.fill(page.findFieldEditor(description), '');
    await page.saveFieldWithCheckmark(description, 'description');

    // Проверка 12.1: поле без текста описания (показана только подсказка-плейсхолдер).
    await page.checkClass(
      page.findFieldPreview(description),
      data.placeholderClass,
      data.expected.descriptionRemoved,
    );
    await page.checkElementCount(
      page.commandPage.getByText(data.anyCaseDescription),
      0,
      data.expected.descriptionRemoved,
    );

    // Шаг 13: карандаш у "DESCRIPTION".
    await page.click(page.findFieldPencil(description));

    // Проверка 13.1: поле "DESCRIPTION" снова редактируемое.
    await page.checkVisibility(
      page.findFieldEditor(description),
      data.expected.descriptionEditableAgain,
    );
    await page.checkEditable(
      page.findFieldEditor(description),
      {},
      data.expected.descriptionEditableAgain,
    );

    // Шаги 14–15: ввести описание и нажать галочку.
    await page.fill(page.findFieldEditor(description), data.addedDescription);
    await page.saveFieldWithCheckmark(description, 'description');

    // Проверка 15.1: отображается добавленное описание.
    await page.checkText(
      page.findFieldPreview(description),
      formatExactPattern(data.addedDescription),
      expectedResult,
    );
  }
}
