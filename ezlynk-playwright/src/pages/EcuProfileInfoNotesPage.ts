import { test, type Locator } from '@playwright/test';
import {
  ECU_PROFILE_INFO_NOTES as data,
  type InfoNotesField,
} from '../testdata/ecuProfileInfoNotes.js';
import { EcuProfileCreationPage } from './EcuProfileCreationPage.js';
import { findSeededProfile } from '../testdata/seededProfiles.js';

type InfoNotesFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileInfoNotesFixtures.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/** Вкладка INFO public-профиля "AAT-REAL ECMTCM public" и её текстовые поля кейса AA-900334-001. */
export class EcuProfileInfoNotesPage extends EcuProfileCreationPage {
  private notesProfileId: number | undefined;

  /**
   * Находит кнопку 3dot на странице профиля.
   * @returns Локатор иконки контекстного меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-icon');
  }

  /**
   * Находит блок текстового поля вкладки INFO.
   * @param field Поле вкладки INFO.
   * @returns Локатор блока поля.
   */
  locateFieldBox(field: InfoNotesField): Locator {
    return this.page.locator(`.textarea__content[test-id$="_ecuProfile_${field.key}"]`);
  }

  /**
   * Находит отображаемое значение текстового поля вкладки INFO.
   * @param field Поле вкладки INFO.
   * @returns Локатор абзаца со значением либо подсказкой пустого поля.
   */
  locateFieldValue(field: InfoNotesField): Locator {
    return this.page.locator(`p[test-id$="_ecuProfile_${field.key}"]`);
  }

  /**
   * Читает адрес PUT сохранения поля профиля.
   * @param field Поле вкладки INFO.
   * @returns Путь API сохранения.
   */
  formatFieldApi(field: InfoNotesField): string {
    if (this.notesProfileId === undefined) throw new Error('Профиль кейса не найден');
    return `${data.api.profile}${this.notesProfileId}/${field.api}`;
  }

  /**
   * Ожидает видимость элемента с увеличенным тайм-аутом для медленных загрузок стенда.
   * @param locator Локатор ожидаемого элемента.
   */
  async waitForSlowElement(locator: Locator): Promise<void> {
    await this.scrollToListRow(locator);
    await test.step(`Дождаться состояния элемента [локатор=${locator}, тайм-аут=${data.slowResponseTimeoutMs}]`, () =>
      locator.waitFor({ state: 'visible', timeout: data.slowResponseTimeoutMs }));
  }

  /**
   * Находит идентификатор профиля кейса по точному имени через API списка PUBLIC папки Cal ID.
   * @returns Идентификатор профиля.
   */
  async findProfileId(): Promise<number> {
    const matches = [findSeededProfile(data.profileName)].filter(
      (profile) => profile !== undefined,
    );
    const [profile] = matches;
    // Профиль пересоздавался по имени: дубликат сделал бы выбор профиля случайным.
    if (!profile || matches.length > 1)
      throw new Error(
        `Профилей ${data.profileName} в PUBLIC ${data.calId}: ${matches.map((item) => item.id).join(', ') || 0}`,
      );
    return profile.id;
  }

  /**
   * Открывает вкладку INFO профиля кейса и дожидается его имени в хлебных крошках и полей кейса.
   */
  async openProfileInfo(): Promise<void> {
    if (this.notesProfileId === undefined) throw new Error('Профиль кейса не найден');
    await this.openRoute(`${data.routes.publicFolder}/profile/${this.notesProfileId}/info`);
    await this.waitForSlowElement(
      this.breadcrumbLast.filter({ hasText: formatExactText(data.profileName) }),
    );
    await this.waitForSlowElement(this.profileMenuButton);
    for (const field of Object.values(data.fields))
      await this.waitForSlowElement(this.locateFieldValue(field));
  }

  /**
   * Читает, пусто ли поле: пустое поле показывает подсказку с классом placeholder.
   * @param field Поле вкладки INFO.
   * @returns true, если поле пустое.
   */
  async readFieldEmpty(field: InfoNotesField): Promise<boolean> {
    const classes = (await this.getAttribute(this.locateFieldValue(field), 'class')) ?? '';
    return classes.split(/\s+/).includes(data.placeholderClass);
  }

  /**
   * Вводит значение в поле INFO: открывает редактор иконкой карандаша и заполняет textarea.
   * @param field Поле вкладки INFO.
   * @param value Новое значение поля.
   */
  async fillFieldValue(field: InfoNotesField, value: string): Promise<void> {
    const box = this.locateFieldBox(field);
    await this.hover(box);
    await this.click(box.locator('.textarea__content__controls img'));
    await this.fill(box.locator('textarea'), value);
  }

  /**
   * Сохраняет изменение поля INFO кнопкой подтверждения и дожидается успешного PUT.
   * @param field Поле вкладки INFO.
   */
  async saveFieldValue(field: InfoNotesField): Promise<void> {
    const path = this.formatFieldApi(field);
    const saved = this.startSlowResponseWait(
      path,
      (response) =>
        response.request().method() === 'PUT' && new URL(response.url()).pathname === path,
      data.slowResponseTimeoutMs,
    );
    await this.click(
      this.locateFieldBox(field).locator('.textarea__content__field__actions__button-ok'),
    );
    const response = await saved();
    await this.checkEqual(response.ok(), true, `сохранение поля ${field.name} принято стендом`);
  }

  /**
   * Очищает поле INFO, если оно не пустое, сохраняет изменение и проверяет подсказку пустого поля.
   * @param field Поле вкладки INFO.
   */
  async clearField(field: InfoNotesField): Promise<void> {
    if (!(await this.readFieldEmpty(field))) {
      await this.fillFieldValue(field, '');
      await this.saveFieldValue(field);
    }
    await this.checkClass(
      this.locateFieldValue(field),
      new RegExp(`\\b${data.placeholderClass}\\b`),
    );
  }

  /**
   * Выполняет Preconditions: вход техником A, поиск профиля по имени, очистка оставшихся значений
   * трёх полей; стартовая страница — вкладка INFO профиля.
   */
  async prepareInfoNotesCase(): Promise<void> {
    await this.logIn();
    await this.openFolder('public');
    this.notesProfileId = await this.findProfileId();
    await this.openProfileInfo();
    for (const field of Object.values(data.fields)) await this.clearField(field);
  }

  /**
   * Выполняет Cleanup: очищает и сохраняет три поля INFO профиля кейса.
   */
  async clearAllFields(): Promise<void> {
    // Без найденного id подготовка не дошла до профиля и полей.
    if (this.notesProfileId === undefined) return;
    await this.openProfileInfo();
    await this.cleanUpFields();
  }

  /**
   * Очищает каждое из трёх полей INFO, продолжая после ошибки отдельного поля.
   */
  async cleanUpFields(): Promise<void> {
    const errors: unknown[] = [];
    for (const field of Object.values(data.fields)) {
      try {
        await this.clearField(field);
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length) throw new AggregateError(errors, 'Поля INFO не очищены');
  }

  /**
   * Сценарий AA-900334-001: значения трёх полей INFO вводятся, сохраняются и отображаются.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkInfoNotesSave({
    infoNotesPage: page,
    expectedResult,
  }: InfoNotesFixtures): Promise<void> {
    const { fields, values, expected } = data;

    // Шаги 1–2: PUBLIC DESCRIPTION.
    await page.fillFieldValue(fields.publicDescription, values.publicDescription);
    await page.saveFieldValue(fields.publicDescription);
    await page.checkText(
      page.locateFieldValue(fields.publicDescription),
      formatExactText(values.publicDescription),
      expected.publicDescription,
    );

    // Шаги 3–4: PRIVATE COMMENTS.
    await page.fillFieldValue(fields.privateComments, values.privateComments);
    await page.saveFieldValue(fields.privateComments);
    await page.checkText(
      page.locateFieldValue(fields.privateComments),
      formatExactText(values.privateComments),
      expected.privateComments,
    );

    // Шаги 5–6: RELEASE NOTES.
    await page.fillFieldValue(fields.releaseNotes, values.releaseNotes);
    await page.saveFieldValue(fields.releaseNotes);
    await page.checkText(
      page.locateFieldValue(fields.releaseNotes),
      formatExactText(values.releaseNotes),
      expectedResult,
    );
  }
}
