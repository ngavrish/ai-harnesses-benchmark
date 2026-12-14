import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_REPLACE_ADJUST_INFO as data } from '../testdata/ecuProfileReplaceAdjustInfo.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileReplacePage, formatExactText } from './EcuProfileReplacePage.js';

type AdjustInfoFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileReplaceAdjustInfoFixtures.js').test>[2]
>[0];

type InfoField = keyof typeof data.infoFields;

type ListedProfile = { id: number; name: string };

/**
 * Форматирует момент времени в UTC как YYYYMMDD_HHMM.
 * @param date Момент времени.
 * @returns Строка даты и времени без секунд.
 */
function formatUtcStamp(date: Date): string {
  const iso = date.toISOString();
  return `${iso.slice(0, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}_${iso.slice(11, 13)}${iso.slice(14, 16)}`;
}

/**
 * Экранирует спецсимволы регулярного выражения в тексте.
 * @param text Исходный текст.
 * @returns Текст для вставки в регулярное выражение.
 */
function formatRegExpLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Шаг "4. Adjust profile info" визарда "Replace profile" → "Create a new profile" и подготовка AA-900527-001. */
export class EcuProfileReplaceAdjustInfoPage extends EcuProfileReplacePage {
  private caseSourceId = 0;

  private stepOpenedFrom = new Date(0);

  private stepOpenedTo = new Date(0);

  /**
   * Находит переключатель "Create a new profile" шага 1.
   * @returns Локатор точки переключателя.
   */
  get creatingToggleDot(): Locator {
    return this.wizardStep.locator('app-radio[test-id$="_radio_type-creating"] .dot');
  }

  /**
   * Находит чекбоксы "Use existing file" шага "2. Upload binary files".
   * @returns Локатор чекбоксов ECM и TCM.
   */
  get useExistingBoxes(): Locator {
    return this.wizardStep.locator('app-check-box[formcontrolname="useExisting"]');
  }

  /**
   * Находит поле "Profile name" шага "4. Adjust profile info".
   * @returns Локатор поля ввода.
   */
  get profileNameInput(): Locator {
    return this.wizardStep.locator('input[formcontrolname="name"]');
  }

  /**
   * Находит поле "Public description" шага "4. Adjust profile info".
   * @returns Локатор текстового поля.
   */
  get descriptionInput(): Locator {
    return this.wizardStep.locator('textarea[formcontrolname="description"]');
  }

  /**
   * Находит поле "Private comments" шага "4. Adjust profile info".
   * @returns Локатор текстового поля.
   */
  get privateCommentsInput(): Locator {
    return this.wizardStep.locator('textarea[formcontrolname="privateComments"]');
  }

  /**
   * Находит блок ошибки поля "Profile name".
   * @returns Локатор обработчика ошибки поля.
   */
  get nameErrorHandler(): Locator {
    return this.wizardStep.locator(
      'app-form-control:has(input[formcontrolname="name"]) app-field-error-handler',
    );
  }

  /**
   * Находит круглую иконку (!) поля "Profile name".
   * @returns Локатор иконки ошибки.
   */
  get nameErrorIcon(): Locator {
    return this.nameErrorHandler.locator('app-tip-icon');
  }

  /**
   * Находит тултип ошибки поля "Profile name".
   * @returns Локатор содержимого тултипа.
   */
  get nameErrorTooltip(): Locator {
    return this.nameErrorHandler.locator('app-tip-content');
  }

  /**
   * Находит текст поля вкладки INFO по ключу.
   * @param field Ключ поля: description, addInfo или releaseNotes.
   * @returns Локатор текста поля.
   */
  getInfoText(field: InfoField): Locator {
    return this.page.locator(`p[test-id$="_ecuProfile_${field}"]`);
  }

  /**
   * Находит блок редактирования поля вкладки INFO по ключу.
   * @param field Ключ поля: description, addInfo или releaseNotes.
   * @returns Локатор блока поля.
   */
  getInfoBlock(field: InfoField): Locator {
    return this.page.locator(`.textarea__content[test-id$="_ecuProfile_${field}"]`);
  }

  /**
   * Читает профили корня папки Cal ID через API списка (take=500).
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @returns Профили корня папки.
   */
  async readFolderProfiles(folder: 'public' | 'draft'): Promise<ListedProfile[]> {
    const path = folder === 'public' ? data.api.publicList : data.api.draftList;
    return test.step(`Прочитать список папки [путь=${path}]`, async () => {
      const response = await this.page.request.get(new URL(path, data.readBaseUrl()).href, {
        timeout: data.apiTimeoutMs,
      });
      if (!response.ok()) throw new Error(`GET ${path}: HTTP ${response.status()}`);
      return ((await response.json()) as { profiles?: ListedProfile[] }).profiles ?? [];
    });
  }

  /**
   * Находит id профиля корня PUBLIC по точному имени.
   * @param name Имя профиля.
   * @returns Идентификатор профиля.
   */
  async findPublicProfileId(name: string): Promise<number> {
    const matches = (await this.readFolderProfiles('public')).filter((item) => item.name === name);
    const [match] = matches;
    if (!match || matches.length !== 1)
      throw new Error(`Профилей "${name}" в PUBLIC: ${matches.length}`);
    return match.id;
  }

  /**
   * Удаляет профиль со страницы INFO через 3dot → "Delete" и кнопку "Delete" окна "DELETE 1 ITEM".
   * @param folder Вкладка, где лежит профиль.
   * @param id Идентификатор профиля.
   */
  async deleteProfileById(folder: 'public' | 'draft', id: number): Promise<void> {
    await this.openProfileInfo(folder, id);
    await this.selectProfileOption(data.options.delete);
    await this.checkText(this.deleteModalTitle, data.deleteModalTitle);
    const deleted = this.startSlowResponseWait(
      data.api.deleteItems,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems,
      data.deleteTimeoutMs,
    );
    await this.click(this.getModalButton('app-delete-ecu-item-modal', 'Delete'));
    await this.checkEqual((await deleted()).ok(), true, 'удаление профиля принято стендом');
    await this.waitFor(this.deleteModalTitle, 'detached');
  }

  /**
   * Удаляет профили кейса этого прогона (имена с меткой прогона) из PUBLIC и DRAFT папки Cal ID.
   */
  async deleteAdjustInfoProfiles(): Promise<void> {
    const names = [data.sourceName, data.newName];
    for (const folder of ['public', 'draft'] as const) {
      const leftovers = (await this.readFolderProfiles(folder)).filter(
        (item) => names.includes(item.name) && isRunName(item.name),
      );
      for (const leftover of leftovers) await this.deleteProfileById(folder, leftover.id);
    }
  }

  /**
   * Заполняет поле вкладки INFO открытого профиля и дожидается сохранения.
   * @param field Ключ поля: description, addInfo или releaseNotes.
   * @param value Новое значение поля.
   */
  async saveInfoField(field: InfoField, value: string): Promise<void> {
    const block = this.getInfoBlock(field);
    await this.click(block.locator('.textarea__content__controls img'));
    await this.fill(block.locator('textarea'), value);
    const saved = this.startApiWait(
      'PUT',
      data.api.buildFieldPath(this.caseSourceId, data.infoFields[field]),
    );
    await this.click(block.locator('.textarea__content__field__actions__button-ok'));
    await this.checkEqual((await saved()).ok(), true, `поле ${field} сохранено стендом`);
    await this.checkText(this.getInfoText(field), formatExactText(value));
  }

  /**
   * Открывает визард замены с "Create a new profile" и доходит до шага "4. Adjust profile info",
   * запоминая UTC-интервал открытия шага.
   */
  async openAdjustInfoStep(): Promise<void> {
    await this.selectProfileOption(data.options.replace);
    await this.checkText(this.wizardTitle, data.stepTitles.option);
    await this.click(this.creatingToggleDot);
    await this.checkClass(this.creatingToggleDot, /\bchecked\b/);
    await this.click(this.getWizardButton('Next'));
    await this.checkText(this.wizardTitle, data.stepTitles.upload);
    await this.checkElementCount(this.useExistingBoxes, 2);
    for (const box of await this.useExistingBoxes.all()) {
      await this.click(box);
      await this.checkElementCount(box.locator('.icon.checked'), 1);
    }
    await this.click(this.getWizardButton('Next'));
    await this.checkText(this.wizardTitle, data.stepTitles.configuration);
    this.stepOpenedFrom = new Date();
    await this.click(this.getWizardButton('Next'));
    await this.checkText(this.wizardTitle, data.stepTitles.adjust);
    this.stepOpenedTo = new Date();
  }

  /**
   * Выполняет Preconditions: вход, свой public-профиль с заполненными описаниями и Release notes,
   * визард замены на шаге "4. Adjust profile info".
   */
  async prepareAdjustInfoCase(): Promise<void> {
    await this.logIn();
    await this.deleteAdjustInfoProfiles();
    const template = (await this.readFolderProfiles('public')).find(
      (item) => item.name === data.templateProfileName,
    );
    if (!template) throw new Error(`Нет профиля ${data.templateProfileName} в PUBLIC`);
    this.caseSourceId = await this.createPublicProfile(template.id, data.sourceName);
    for (const field of Object.keys(data.infoFields) as InfoField[])
      await this.saveInfoField(field, data.source[field]);
    await this.openAdjustInfoStep();
  }

  /**
   * Строит ожидаемое значение предзаполненного имени: имя исходного профиля, "_" и UTC открытия шага.
   * @returns Регулярное выражение с допустимыми минутами открытия шага.
   */
  buildPrefilledNamePattern(): RegExp {
    const stamps = new Set([
      formatUtcStamp(this.stepOpenedFrom),
      formatUtcStamp(this.stepOpenedTo),
    ]);
    const options = [...stamps].join('|');
    return new RegExp(`^${formatRegExpLiteral(data.sourceName)}_(${options})$`);
  }

  /**
   * Сценарий AA-900527-001: валидация имени на шаге "Adjust profile info" и перенос описаний и Release notes.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkAdjustProfileInfo({
    adjustInfoPage: page,
    expectedResult,
  }: AdjustInfoFixtures): Promise<void> {
    // Шаг 1: поле "Profile name".
    await page.click(page.profileNameInput);
    await page.checkValue(
      page.profileNameInput,
      page.buildPrefilledNamePattern(),
      data.expected.prefilled,
    );
    await page.checkValue(
      page.descriptionInput,
      formatExactText(data.source.description),
      data.expected.prefilled,
    );
    await page.checkValue(
      page.privateCommentsInput,
      formatExactText(data.source.addInfo),
      data.expected.prefilled,
    );

    // Шаг 2: очистка поля.
    await page.fill(page.profileNameInput, '');
    await page.checkValue(page.profileNameInput, '', data.expected.nameEmpty);

    // Шаг 3: "Next" с пустым именем.
    await page.click(page.getWizardButton('Next'));
    const firstNextAt = await page.readPageTime();
    await page.checkVisibility(page.nameErrorIcon, data.expected.errorIcon);
    await page.checkText(page.wizardTitle, data.stepTitles.adjust, data.expected.errorIcon);
    await page.checkElementCount(page.wizardNotesInput, 0, data.expected.errorIcon);

    // Шаг 4: иконка (!).
    await page.click(page.nameErrorIcon);
    await page.checkVisibility(page.nameErrorTooltip, data.expected.tooltip);
    await page.checkText(page.nameErrorTooltip, data.requiredTooltip, data.expected.tooltip);

    // Шаги 5–7: имя и описания.
    await page.fill(page.profileNameInput, data.newName);
    await page.checkValue(page.profileNameInput, data.newName, data.expected.nameValue);
    await page.fill(page.descriptionInput, data.entered.description);
    await page.checkValue(
      page.descriptionInput,
      data.entered.description,
      data.expected.descriptionValue,
    );
    await page.fill(page.privateCommentsInput, data.entered.addInfo);
    await page.checkValue(
      page.privateCommentsInput,
      data.entered.addInfo,
      data.expected.commentsValue,
    );

    // Шаг 8: "Next" (та же кнопка — после задержки app-button).
    await page.waitForButtonDelay(firstNextAt);
    await page.click(page.getWizardButton('Next'));
    await page.checkText(page.wizardTitle, data.stepTitles.releaseNotes, data.expected.notesStep);
    await page.checkValue(
      page.wizardNotesInput,
      formatExactText(data.source.releaseNotes),
      data.expected.notesStep,
    );

    // Шаг 9: release notes.
    await page.fill(page.wizardNotesInput, data.entered.releaseNotes);
    await page.checkValue(
      page.wizardNotesInput,
      data.entered.releaseNotes,
      data.expected.notesValue,
    );

    // Шаг 10: "Next".
    await page.click(page.getWizardButton('Next'));
    await page.checkText(page.wizardTitle, data.stepTitles.confirm, data.expected.confirmStep);
    await page.checkText(
      page.getConfirmName(data.confirmWith),
      formatExactText(data.newName),
      data.expected.confirmStep,
    );

    // Шаг 11: "Confirm".
    const replaced = page.startApiWait('POST', data.api.buildReplaceNewPath(page.caseSourceId));
    await page.click(page.getWizardButton('Confirm'));
    await page.checkEqual((await replaced()).ok(), true, 'замена принята стендом');
    await page.checkText(page.infoModalTitle, data.replacedTitle, data.expected.replacedModal);
    await page.checkElementCount(page.wizardSteps, 0, data.expected.replacedModal);

    // Шаг 12: "OK".
    await page.click(page.getModalButton('app-info-modal', 'OK'));
    await page.checkElementCount(page.infoModalTitle, 0, data.expected.modalClosed);

    // Шаг 13: вкладка INFO созданного профиля.
    const newId = await page.findPublicProfileId(data.newName);
    await page.openProfileInfo('public', newId);
    await page.checkText(page.activeProfileTab, data.infoTab);
    await page.checkText(
      page.getInfoText('description'),
      formatExactText(data.entered.description),
      data.expected.infoValues,
    );
    await page.checkText(
      page.getInfoText('addInfo'),
      formatExactText(data.entered.addInfo),
      data.expected.infoValues,
    );
    await page.checkText(
      page.getInfoText('releaseNotes'),
      formatExactText(data.entered.releaseNotes),
      expectedResult,
    );
  }
}
