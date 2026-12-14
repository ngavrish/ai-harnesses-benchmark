import { test, type Locator } from '@playwright/test';
import { SUPPORT_USER_INFORMATION_WINDOW as data } from '../testdata/supportUserInformationWindow.js';
import { AdminEmployeeMenuPage } from './AdminEmployeeMenuPage.js';

type SupportUserInformationWindowFixtures = Parameters<
  Parameters<typeof import('../testdata/supportUserInformationWindowFixtures.js').test>[2]
>[0];

/**
 * Собирает регулярное выражение для точной подписи поля.
 * @param text Подпись поля.
 * @returns Регулярное выражение полного текста без учёта пробелов по краям.
 */
function buildExactLabel(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}\\s*$`, 'u');
}

/**
 * Окно "USER INFORMATION" сотрудника поддержки (эмплои администратора) кейса AA-901367-001.
 * Preconditions: вход SUPPORT_EMAIL; если телефон общей учётной записи пуст — сохраняется временный телефон.
 * Cleanup: закрыть окно и вернуть исходный телефон.
 */
export class SupportUserInformationWindowPage extends AdminEmployeeMenuPage {
  /** Исходный телефон учётной записи (значение поля до подготовки). */
  private originalPhone = '';

  /** Признак, что подготовка сохранила временный телефон и его нужно вернуть. */
  private isPhoneChanged = false;

  /**
   * Находит окно "USER INFORMATION" (хост-компонент окна имеет нулевой размер — берём его содержимое).
   * @returns Локатор содержимого окна.
   */
  get window(): Locator {
    return this.page.locator('.modal-adaptive-content-holder').filter({
      has: this.page.locator('app-modal-title .title', {
        hasText: buildExactLabel(data.windowTitle),
      }),
    });
  }

  /**
   * Находит заголовок окна.
   * @returns Локатор заголовка.
   */
  get windowTitle(): Locator {
    return this.page.locator('.modal-adaptive-content-holder app-modal-title .title');
  }

  /**
   * Находит поле "Name" с загруженными данными (форма валидна после загрузки).
   * @returns Локатор поля имени в состоянии ng-valid.
   */
  get loadedNameInput(): Locator {
    return this.window.locator('input[name="name"].ng-valid');
  }

  /**
   * Находит строку окна по подписи поля.
   * @param label Подпись поля.
   * @returns Локатор строки "подпись — значение".
   */
  getFieldRow(label: string | RegExp): Locator {
    const text = typeof label === 'string' ? buildExactLabel(label) : label;
    return this.window
      .locator('app-pair')
      .filter({ has: this.page.locator('app-pair-key', { hasText: text }) });
  }

  /**
   * Находит поле ввода строки окна.
   * @param label Подпись поля.
   * @returns Локатор поля ввода (без поля поиска страны в телефоне).
   */
  getFieldInput(label: string | RegExp): Locator {
    return this.getFieldRow(label).locator('input:not(.iti__search-input)');
  }

  /**
   * Находит кнопку "Save" окна.
   * @returns Локатор кнопки.
   */
  get saveButton(): Locator {
    return this.window.locator('app-button').filter({ hasText: buildExactLabel('Save') });
  }

  /**
   * Находит кнопку закрытия окна.
   * @returns Локатор крестика.
   */
  get closeButton(): Locator {
    return this.window.locator('app-modal-close-button');
  }

  /**
   * Шаг 1: открывает группу "Settings" главного меню (меню закрывается после выбора пункта).
   */
  async openSettingsGroup(): Promise<void> {
    await this.openMainMenu();
    await this.openMenuGroup(data.settingsGroup);
  }

  /**
   * Шаг 2: выбирает пункт "User Information" и ждёт загрузки данных окна.
   */
  async selectUserInformation(): Promise<void> {
    await this.click(this.getMenuGroupItem(data.settingsGroup, data.settingsItem));
    await this.waitFor(this.loadedNameInput);
  }

  /**
   * Сохраняет телефон в окне "USER INFORMATION"; окно закрывается после ответа сервера.
   * @param digits Номер без кода страны; пустая строка очищает телефон.
   */
  async savePhone(digits: string): Promise<void> {
    await this.fill(this.getFieldInput(data.labels.phone), digits);
    const saved = this.waitForResponse(
      this.page,
      (response) =>
        response.url().includes('/adminEmployee/me') && response.request().method() === 'PUT',
    );
    await this.click(this.saveButton);
    await saved;
    await this.waitFor(this.window, 'hidden');
  }

  /**
   * Выполняет Preconditions: вход сотрудника поддержки и заполненный телефон учётной записи.
   */
  async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.openSettingsGroup();
    await this.selectUserInformation();
    this.originalPhone = await this.getInputValue(this.getFieldInput(data.labels.phone));
    if (this.originalPhone.trim() === '') {
      await test.step(`Заполнить телефон учётной записи [телефон=${data.preparedPhone.display}]`, () =>
        this.savePhone(data.preparedPhone.digits));
      this.isPhoneChanged = true;
    } else {
      await this.click(this.closeButton);
      await this.waitFor(this.window, 'hidden');
    }
  }

  /**
   * Возвращает ожидаемое значение поля телефона в окне.
   * @returns Подготовленный или исходный телефон.
   */
  buildExpectedPhone(): string {
    return this.isPhoneChanged ? data.preparedPhone.display : this.originalPhone;
  }

  /**
   * Выполняет Cleanup: закрывает окно и возвращает исходный телефон общей учётной записи.
   */
  async cleanUp(): Promise<void> {
    if (await this.window.isVisible()) {
      await this.click(this.closeButton);
      await this.waitFor(this.window, 'hidden');
    }
    if (!this.isPhoneChanged) return;
    await test.step(`Установить исходный телефон учётной записи [телефон=${this.originalPhone}]`, async () => {
      await this.openSettingsGroup();
      await this.selectUserInformation();
      await this.savePhone(this.originalPhone);
      await this.openSettingsGroup();
      await this.selectUserInformation();
      await this.checkValue(this.getFieldInput(data.labels.phone), this.originalPhone);
      await this.click(this.closeButton);
      await this.waitFor(this.window, 'hidden');
    });
    this.isPhoneChanged = false;
  }

  /**
   * Сценарий AA-901367-001: окно "USER INFORMATION" и его поля (2.1–2.5).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 2.5.
   */
  static async checkUserInformationWindow({
    supportUserInformationWindowPage: page,
    expectedResult,
  }: SupportUserInformationWindowFixtures): Promise<void> {
    // Шаг 1: открыть группу "Settings" главного меню.
    await page.openSettingsGroup();
    // Шаг 2: выбрать "User Information".
    await page.selectUserInformation();
    // 2.1: открывается окно "USER INFORMATION".
    await page.checkText(page.windowTitle, buildExactLabel(data.windowTitle), data.expected.window);
    // 2.2: в окне отображается имя ("Name").
    await page.checkValue(page.getFieldInput(data.labels.name), /\S/u, data.expected.name);
    // 2.3: в окне отображается телефон ("Phone").
    await page.checkValue(
      page.getFieldInput(data.labels.phone),
      page.buildExpectedPhone(),
      data.expected.phone,
    );
    // 2.4: в окне отображается Email — {{SUPPORT_EMAIL}}.
    await page.checkValue(
      page.getFieldInput(data.labels.email),
      data.readSupportEmail(),
      data.expected.email,
    );
    // 2.5: в окне отображается название компании ("Company name").
    await page.checkValue(page.getFieldInput(data.labels.companyName), /\S/u, expectedResult);
  }
}
