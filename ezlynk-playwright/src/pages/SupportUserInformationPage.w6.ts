import { test, type Locator, type Page, type Response } from '@playwright/test';
import {
  SUPPORT_USER_INFORMATION as data,
  type SupportUserInformationValues,
} from '../testdata/supportUserInformation.js';
import { AdminEmployeeMenuPage } from './AdminEmployeeMenuPage.w6.js';

type SupportUserInformationFixtures = Parameters<
  Parameters<typeof import('../testdata/supportUserInformationFixtures.w6.js').test>[2]
>[0];

/**
 * Окно "USER INFORMATION" эмплои администратора (AA-901368-001).
 * Preconditions: вход SUPPORT_*, главное меню → "Settings" → "User Information", исходные значения запомнены.
 * Cleanup: исходные значения вводятся и сохраняются в том же окне.
 */
export class SupportUserInformationPage extends AdminEmployeeMenuPage {
  /** Исходные значения окна, прочитанные в Preconditions. */
  private originalValues?: SupportUserInformationValues;

  /** Были ли изменены поля окна (тогда Cleanup возвращает исходные значения). */
  private valuesChanged = false;

  /**
   * Связывает страницу кейса с браузерной страницей эмплои администратора.
   * @param page Браузерная страница теста.
   */
  constructor(page: Page) {
    super(page);
  }

  /**
   * Находит окно "USER INFORMATION" (хост компонента имеет нулевой размер, поэтому — его содержимое).
   * @returns Локатор окна.
   */
  get userInformationModal(): Locator {
    return this.page.locator('app-admin-employee-edit-modal .modal-adaptive-content-holder');
  }

  /**
   * Находит поле "Name" окна.
   * @returns Локатор поля.
   */
  get nameInput(): Locator {
    return this.userInformationModal.locator('input[name="name"]');
  }

  /**
   * Находит поле "Name" после загрузки данных окна (валидное значение).
   * @returns Локатор заполненного поля.
   */
  get loadedNameInput(): Locator {
    return this.userInformationModal.locator('input[name="name"].ng-valid');
  }

  /**
   * Находит поле "Phone" окна (intl-tel, код страны показан отдельно).
   * @returns Локатор поля.
   */
  get phoneInput(): Locator {
    return this.userInformationModal.locator('input[type="tel"]');
  }

  /**
   * Находит код страны поля "Phone".
   * @returns Локатор кода страны.
   */
  get dialCode(): Locator {
    return this.userInformationModal.locator('.iti__selected-dial-code');
  }

  /**
   * Находит кнопку "Save" окна.
   * @returns Локатор кнопки.
   */
  get saveButton(): Locator {
    return this.userInformationModal.locator('app-button').filter({ hasText: data.saveButton });
  }

  /**
   * Находит переключатель группы "Settings" главного меню.
   * @returns Локатор переключателя.
   */
  get settingsToggle(): Locator {
    return this.getMenuGroup(data.settingsGroup).locator('a.dropdown-toggle.sidebar-item');
  }

  /**
   * Preconditions: вход эмплои администратора, открыто окно "USER INFORMATION", исходные значения запомнены.
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.openUserInformation();
    this.originalValues = await this.readValues();
  }

  /** Открывает главное меню → "Settings" → "User Information" и дожидается данных окна. */
  async openUserInformation(): Promise<void> {
    await this.openMainMenu();
    if ((await this.getAttribute(this.settingsToggle, 'aria-expanded')) !== 'true')
      await this.click(this.settingsToggle);
    await this.click(this.getMenuGroupItem(data.settingsGroup, data.settingsItem));
    await this.waitFor(this.loadedNameInput);
  }

  /**
   * Читает значения окна: имя и телефон в международном формате.
   * @returns Имя и телефон "+<код><цифры>"; пустой номер — пустая строка.
   */
  async readValues(): Promise<SupportUserInformationValues> {
    const name = await this.getInputValue(this.nameInput);
    const digits = (await this.getInputValue(this.phoneInput)).replace(/\D/gu, '');
    const code = digits
      ? await test.step(`Прочитать код страны [локатор=${this.dialCode}]`, async () =>
          ((await this.dialCode.textContent()) ?? '').trim())
      : '';
    return { name, phone: digits ? `${code}${digits}` : '' };
  }

  /**
   * Шаг 1: вводит значения в поля "Name" и "Phone".
   * @param values Вводимые значения.
   */
  async fillValues(values: SupportUserInformationValues): Promise<void> {
    this.valuesChanged = true;
    await this.fill(this.nameInput, values.name);
    await this.fill(this.phoneInput, values.phone);
  }

  /**
   * Шаг 2: нажимает "Save" и дожидается ответа сохранения и закрытия окна.
   * @returns Ответ сохранения.
   */
  async saveValues(): Promise<Response> {
    const response = this.waitForResponse(
      this.page,
      (r: Response) =>
        new URL(r.url()).pathname.toLowerCase() === data.saveRequest.path.toLowerCase() &&
        r.request().method() === data.saveRequest.method,
    );
    await this.click(this.saveButton);
    const saved = await response;
    if (saved.ok()) await this.waitFor(this.userInformationModal, 'detached');
    return saved;
  }

  /**
   * Cleanup: открывает окно заново, вводит исходные значения, сохраняет и проверяет их повторным открытием.
   */
  async restoreOriginalValues(): Promise<void> {
    if (!this.originalValues || !this.valuesChanged) return;
    const original =
      this.originalValues.name === data.newValues.name ? data.standValues : this.originalValues;
    if (!(await this.userInformationModal.isVisible())) await this.openUserInformation();
    await this.fill(this.nameInput, original.name);
    await this.fill(this.phoneInput, original.phone);
    const response = await this.saveValues();
    if (!response.ok())
      throw new Error(
        `Cleanup: ${data.saveRequest.method} ${data.saveRequest.path} HTTP ${response.status()}`,
      );
    await this.openUserInformation();
    await this.checkDeepEqual(await this.readValues(), original, 'Cleanup: исходные значения окна');
  }

  /**
   * Сценарий AA-901368-001: эмплои администратора вводит новые имя и телефон (шаг 1), сохраняет (шаг 2),
   * и окно "USER INFORMATION" показывает новые значения (2.1).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 2.1.
   */
  static async checkUserInformationSave({
    supportUserInformationPage: page,
    expectedResult,
  }: SupportUserInformationFixtures): Promise<void> {
    // Шаг 1: изменить "Name" и "Phone".
    await page.fillValues(data.newValues);
    // Шаг 2: нажать "Save" (окно закрывается после успешного сохранения).
    const response = await page.saveValues();
    await page.checkEqual(
      response.ok(),
      true,
      `Успешность ${data.saveRequest.method} ${data.saveRequest.path}`,
    );
    // 2.1: окно "USER INFORMATION", открытое после сохранения, показывает новые имя и телефон.
    await page.openUserInformation();
    await page.checkDeepEqual(
      await page.readValues(),
      data.newValues,
      '2.1 Имя и телефон в окне "USER INFORMATION"',
      expectedResult,
    );
  }
}
