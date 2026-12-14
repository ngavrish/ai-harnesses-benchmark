import { test, type Locator, type Page } from '@playwright/test';
import { CONFIGURATION_MAIN_INFO as mainInfo } from '../testdata/configurationMainInfo.js';
import { CONFIGURATION_RELEASE_NOTES as data } from '../testdata/configurationReleaseNotes.js';
import { ConfigurationMainInfoPage } from './ConfigurationMainInfoPage.js';

type ConfigurationReleaseNotesFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationReleaseNotesFixtures.js').test>[2]
>[0];

/**
 * Блок "RELEASE NOTES" вкладки "MAIN INFO" своей custom-конфигурации техника A (AA-900640-001):
 * редактирование текста в окне "RELEASE NOTES". Preconditions создают свою Custom ECM-конфигурацию
 * и задают исходный текст, Cleanup возвращает его и удаляет конфигурацию.
 */
export class ConfigurationReleaseNotesPage extends ConfigurationMainInfoPage {
  /** Адрес вкладки "MAIN INFO" своей конфигурации (для Cleanup). */
  private mainInfoAddress: string | undefined;
  /** Исходный текст блока, записанный перед шагом 1. */
  private originalNotes: string | undefined;
  /** Текст в блоке менялся шагами кейса — Cleanup должен вернуть исходный. */
  private notesChanged = false;

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param attempt Номер повтора и попытки теста; входит в имена своих данных.
   */
  constructor(
    page: Page,
    private readonly attempt: number,
  ) {
    super(page, attempt, data.buildCustomConfigName(attempt));
  }

  /**
   * Находит блок "RELEASE NOTES".
   * @returns Локатор блока.
   */
  get notesPanel(): Locator {
    return this.findPanel(data.panelTitle);
  }

  /**
   * Находит текст строки блока "RELEASE NOTES".
   * @returns Локатор текста строки.
   */
  get rowText(): Locator {
    return this.notesPanel.locator(data.selectors.row).locator(data.selectors.rowText);
  }

  /**
   * Находит окно "RELEASE NOTES".
   * @returns Локатор окна.
   */
  get notesModal(): Locator {
    return this.page.locator(data.selectors.modal);
  }

  /**
   * Находит поле заметки в окне.
   * @returns Локатор поля.
   */
  get notesField(): Locator {
    return this.notesModal.locator(data.selectors.field);
  }

  /**
   * Preconditions: сначала открывает форму входа (первая загрузка стенда бывает дольше 30 с),
   * чтобы ожидание списка Customers в базовой подготовке покрывало только сам вход.
   */
  override async prepareCase(): Promise<void> {
    await this.openRoute('/');
    await super.prepareCase();
  }

  /**
   * Preconditions: открывает "MAIN INFO" своей конфигурации, задаёт исходный текст Release notes
   * и записывает текст блока перед шагом 1.
   */
  async openOwnMainInfo(): Promise<void> {
    await this.openMainInfo(this.customConfigName);
    await this.waitFor(this.notesPanel.locator(data.selectors.row));
    this.mainInfoAddress = this.page.url();
    await this.replaceNotes(data.buildOriginalNotes(this.attempt));
    this.originalNotes =
      await test.step(`Прочитать исходный текст Release notes [имя=${this.customConfigName}]`, () =>
        this.rowText.innerText());
  }

  /**
   * Нажимает строку в блоке "RELEASE NOTES" и дожидается окна.
   */
  async openNotesModal(): Promise<void> {
    await this.click(this.notesPanel.locator(data.selectors.row).first());
    await this.waitFor(this.notesModal.locator(data.selectors.modalTitle));
  }

  /**
   * Нажимает кнопку "Edit" в окне "RELEASE NOTES".
   */
  async clickEditNotes(): Promise<void> {
    await this.click(this.notesModal.locator(data.selectors.editButton));
    await this.waitFor(this.notesField);
  }

  /**
   * Заменяет текст в поле заметки.
   * @param text Новый текст.
   */
  async fillNotes(text: string): Promise<void> {
    await this.fill(this.notesField, text);
  }

  /**
   * Нажимает "Save" и дожидается ответа сохранения и закрытия окна.
   */
  async saveNotes(): Promise<void> {
    const saved = this.page.waitForResponse(
      (response) =>
        response.request().method() === data.api.saveMethod &&
        data.api.notesPath.test(new URL(response.url()).pathname),
      { timeout: data.saveTimeoutMs },
    );
    saved.catch(() => undefined);
    await this.click(this.notesModal.locator(data.selectors.saveButton));
    await test.step(`Дождаться сохранения Release notes [имя=${this.customConfigName}]`, async () => {
      const response = await saved;
      await this.checkEqual(response.ok(), true, 'Release notes сохранены');
    });
    // После "Save" окно возвращается в режим просмотра — закрываем его крестиком;
    // хост окна остаётся в DOM скрытым, поэтому ждём скрытия заголовка.
    await this.waitFor(this.notesModal.locator(data.selectors.editButton));
    await this.click(this.notesModal.locator(data.selectors.closeButton));
    await this.waitFor(this.notesModal.locator(data.selectors.modalTitle), 'hidden');
  }

  /**
   * Строка → "Edit" → новый текст → "Save" (подготовка и Cleanup).
   * @param text Новый текст.
   */
  async replaceNotes(text: string): Promise<void> {
    await this.openNotesModal();
    await this.clickEditNotes();
    await this.fillNotes(text);
    await this.saveNotes();
  }

  /**
   * Cleanup: возвращает исходный текст Release notes (только если шаги кейса его меняли).
   */
  async restoreNotes(): Promise<void> {
    const address = this.mainInfoAddress;
    const original = this.originalNotes;
    if (!this.notesChanged || address === undefined || original === undefined) return;
    await this.openRoute(new URL(address).pathname);
    await test.step(`Дождаться вкладки MAIN INFO [имя=${this.customConfigName}]`, () =>
      this.page.waitForURL(mainInfo.mainInfoUrl));
    await this.waitFor(this.rowText);
    await this.replaceNotes(original);
    this.notesChanged = false;
  }

  /**
   * Сценарий AA-900640-001: окно "RELEASE NOTES" (1.1), "Edit" (2.1), новый текст (3.1) и
   * сохранение (4.1).
   * @param fixtures Открытая "MAIN INFO" своей custom-конфигурации и текст пункта 4.1.
   */
  static async checkReleaseNotesEdited({
    configurationReleaseNotesPage: page,
    expectedResult,
  }: ConfigurationReleaseNotesFixtures): Promise<void> {
    const original = page.originalNotes ?? '';
    // Шаг 1: строка блока — 1.1 окно с текущим текстом и кнопкой "Edit".
    await page.openNotesModal();
    await page.checkText(
      page.notesModal.locator(data.selectors.modalTitle),
      data.modalTitle,
      data.steps.modalTitle,
    );
    await page.checkText(
      page.notesModal.locator(data.selectors.modalText),
      original,
      data.steps.modalText,
    );
    await page.checkText(
      page.notesModal.locator(data.selectors.editButton),
      /^\s*Edit\s*$/,
      data.steps.editButton,
    );
    // Шаг 2: "Edit" — 2.1 текст доступен для редактирования.
    await page.clickEditNotes();
    await page.checkEditable(page.notesField, {}, data.steps.editable);
    // Шаг 3: заменить текст — 3.1 поле содержит новый текст.
    await page.fillNotes(data.editedText);
    page.notesChanged = true;
    await page.checkValue(page.notesField, data.editedText, data.steps.editedValue);
    // Шаг 4: сохранить — 4.1 блок показывает новый текст.
    await page.saveNotes();
    await page.checkText(page.rowText, data.editedText, expectedResult);
  }
}
