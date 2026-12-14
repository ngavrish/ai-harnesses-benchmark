import { test, type Locator, type Page } from '@playwright/test';
import { ADMIN_CONFIGURATION_CREATION as data } from '../testdata/adminConfigurationCreation.w5.js';
import { WebPageObject } from './WebPageObject.w5-1.js';

type AdminConfigurationCreationFixtures = Parameters<
  Parameters<typeof import('../testdata/adminConfigurationCreationFixtures.w5.js').test>[2]
>[0];

/** Запись списка конфигураций администратора из API. */
type ConfigurationRecord = { id: number; name: string; type: string };

/**
 * Экранирует строку для точного совпадения в регулярном выражении.
 * @param value Исходная строка.
 * @returns Строка, безопасная для RegExp.
 */
function formatRegExpLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Вкладка "CONFIGURATIONS" раздела "Baselines & Configurations" и мастер добавления конфигурации. */
export class AdminConfigurationCreationPage extends WebPageObject {
  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит кнопку добавления конфигурации (на стенде — "Add new configuration").
   * @returns Локатор кнопки.
   */
  get addConfigurationButton(): Locator {
    return this.page.locator('app-button-icon').filter({ hasText: data.addButtonText });
  }

  /**
   * Находит видимый шаг мастера.
   * @returns Локатор текущего шага.
   */
  get wizardStep(): Locator {
    return this.page.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит заголовок видимого шага мастера.
   * @returns Локатор заголовка шага.
   */
  get wizardStepTitle(): Locator {
    return this.wizardStep.locator('app-modal-title .title');
  }

  /**
   * Находит видимый шаг мастера с заданным заголовком.
   * @param title Заголовок шага.
   * @returns Локатор шага.
   */
  getWizardStep(title: RegExp): Locator {
    return this.wizardStep.filter({
      has: this.page.locator('app-modal-title .title', { hasText: title }),
    });
  }

  /**
   * Находит кнопку шага мастера по тексту.
   * @param stepTitle Заголовок шага, которому принадлежит кнопка.
   * @param text Текст кнопки: Next или Submit.
   * @returns Локатор кнопки.
   */
  getWizardButton(stepTitle: RegExp, text: 'Next' | 'Submit'): Locator {
    return this.getWizardStep(stepTitle)
      .locator('app-modal-footer app-button')
      .filter({ hasText: new RegExp(`^\\s*${text}\\s*$`) });
  }

  /**
   * Находит строку конфигурации кейса в списке вкладки "CONFIGURATIONS".
   * @returns Локатор названия конфигурации.
   */
  get caseConfigurationName(): Locator {
    return this.page.locator('app-table-body-row .configuration-list__name').filter({
      hasText: new RegExp(`^\\s*${formatRegExpLiteral(data.configurationName)}\\s*$`),
    });
  }

  /**
   * Находит окно "REQUEST NOT COMPLETED".
   * @returns Локатор заголовка окна.
   */
  get requestNotCompleted(): Locator {
    return this.page.locator('app-modal-title').filter({ hasText: data.requestNotCompleted });
  }

  /**
   * Выполняет вход администратором.
   */
  async logIn(): Promise<void> {
    const { baseUrl, adminEmail, adminPassword } = data.credentials;
    await test.step(`Открыть форму входа [учётная_запись=${'ADMIN_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), adminEmail, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), adminPassword, {
      sensitive: true,
    });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.loginTimeoutMs });
    });
  }

  /**
   * Открывает вкладку "CONFIGURATIONS" и читает список конфигураций из ответа API.
   * @returns Записи списка конфигураций.
   */
  async openConfigurations(): Promise<ConfigurationRecord[]> {
    return test.step(`Открыть вкладку CONFIGURATIONS [путь=${data.routes.configurations}]`, async () => {
      // Слушатель — после commit: иначе ловится запрос старого документа.
      await this.page.goto(new URL(data.routes.configurations, data.credentials.baseUrl).href, {
        timeout: data.loginTimeoutMs,
        waitUntil: 'commit',
      });
      const response = await this.page.waitForResponse(
        (item) =>
          item.request().method() === 'GET' &&
          new URL(item.url()).pathname === data.api.list &&
          item.ok(),
        { timeout: data.loginTimeoutMs },
      );
      const body = (await response.json()) as { records: ConfigurationRecord[] };
      await this.waitFor(this.addConfigurationButton);
      return body.records;
    });
  }

  /**
   * Нажимает кнопку шага и дожидается следующего шага; повторяет нажатие, если стенд его проглотил.
   * @param stepTitle Заголовок текущего шага.
   * @param text Текст кнопки.
   * @param nextTitle Заголовок следующего шага.
   */
  async clickWizardButton(stepTitle: RegExp, text: 'Next', nextTitle: RegExp): Promise<void> {
    for (let attempt = 1; attempt <= data.attempts; attempt++) {
      await this.click(this.getWizardButton(stepTitle, text));
      const opened =
        await test.step(`Дождаться шага мастера [шаг=${nextTitle}, попытка=${attempt}]`, () =>
          this.getWizardStep(nextTitle)
            .waitFor({ timeout: data.requestTimeoutMs / data.attempts })
            .then(() => true)
            .catch(() => false));
      if (opened) break;
    }
    await this.checkText(this.wizardStepTitle, nextTitle);
  }

  /**
   * Загружает CSV-файл, выбирает тип "ECM FILE" и дожидается проверки файла стендом.
   */
  async selectEcmConfigurationFile(): Promise<void> {
    const file = data.configurationFile;
    const step = this.getWizardStep(data.stepTitles.upload);
    const validated = this.page.waitForResponse(
      (response) => new URL(response.url()).pathname === data.api.validateEcm,
      { timeout: data.requestTimeoutMs },
    );
    await test.step(`Выбрать файл конфигурации [файл=${file.name}]`, () =>
      step.locator('app-file-uploader input[type="file"]').setInputFiles(file));
    // Клик по самому app-radio радиокнопку не выбирает — нажимается подпись.
    const ecmOption = step.locator('app-radio label').filter({ hasText: data.ecmFileOption });
    await this.click(ecmOption);
    await this.checkCheckbox(ecmOption.locator('input[type="radio"]'));
    const response = await test.step(`Дождаться проверки файла [api=${data.api.validateEcm}]`, () =>
      validated);
    const body = (await response.json()) as { isSuccess: boolean; errors: unknown[] };
    await this.checkEqual(body.isSuccess, true, `Проверка ECM-файла ${file.name} стендом`);
    await this.checkTextContains(step.locator('app-file-uploader'), /\.csv/);
  }

  /**
   * Нажимает "Submit" на шаге "5. RELEASE NOTES" и дожидается создания конфигурации.
   */
  async submitConfiguration(): Promise<void> {
    const created = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.create,
      { timeout: data.requestTimeoutMs },
    );
    await this.click(this.getWizardButton(data.stepTitles.releaseNotes, 'Submit'));
    const response =
      await test.step(`Дождаться создания конфигурации [api=${data.api.create}]`, () => created);
    await this.checkEqual(response.status(), 200, 'Статус создания конфигурации');
    await test.step(`Дождаться закрытия мастера [локатор=${this.wizardStep}]`, () =>
      this.wizardStep.first().waitFor({ state: 'detached', timeout: data.requestTimeoutMs }));
  }

  /**
   * Удаляет конфигурацию на её странице: 3dot → "Delete configuration" → "Delete".
   * @param record Запись конфигурации из списка.
   */
  async deleteConfiguration(record: ConfigurationRecord): Promise<void> {
    await test.step(`Открыть страницу конфигурации [id=${record.id}]`, async () => {
      await this.page.goto(
        new URL(`${data.routes.item}${record.id}`, data.credentials.baseUrl).href,
        { timeout: data.loginTimeoutMs },
      );
    });
    await this.click(this.page.locator('app-baseline-configuration-context-menu .dropdown-icon'));
    await this.click(
      this.page.locator('app-context-menu-item').filter({ hasText: data.deleteOption }),
    );
    await this.waitFor(
      this.page.locator('app-modal-title').filter({ hasText: data.deleteModalTitle }),
    );
    const deleted = this.page
      .waitForResponse(
        (response) =>
          response.request().method() === 'DELETE' &&
          new URL(response.url()).pathname === `${data.api.delete}${record.id}`,
        { timeout: data.requestTimeoutMs },
      )
      .then((response) => {
        if (!response.ok()) throw new Error(`DELETE конфигурации вернул ${response.status()}`);
      });
    const failed = this.requestNotCompleted.waitFor({ timeout: data.requestTimeoutMs }).then(() => {
      throw new Error('Стенд показал "REQUEST NOT COMPLETED"');
    });
    // Проигравшая гонку ветка не должна стать необработанным отказом.
    deleted.catch(() => undefined);
    failed.catch(() => undefined);
    await this.click(
      this.page.locator('app-modal-footer app-button').filter({ hasText: /^\s*Delete\s*$/ }),
    );
    await test.step(`Дождаться удаления конфигурации [id=${record.id}]`, () =>
      Promise.race([deleted, failed]));
  }

  /**
   * Удаляет все конфигурации с именем кейса текущего прогона; повторяет при сбое и проверяет, что их нет.
   */
  async deleteCaseConfigurations(): Promise<void> {
    for (let attempt = 1; attempt <= data.attempts; attempt++) {
      const leftovers = (await this.openConfigurations()).filter(
        (record) => record.name === data.configurationName,
      );
      if (!leftovers.length) return;
      try {
        for (const record of leftovers) await this.deleteConfiguration(record);
      } catch (error) {
        if (attempt === data.attempts) throw error;
      }
    }
    const records = await this.openConfigurations();
    await this.checkUndefined(
      records.find((record) => record.name === data.configurationName),
      `Конфигурация "${data.configurationName}" удалена`,
    );
  }

  /**
   * Выполняет Preconditions: вход администратором, нет конфигурации с именем кейса,
   * открыта вкладка "CONFIGURATIONS".
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.deleteCaseConfigurations();
    await this.openConfigurations();
    await this.checkElementCount(this.caseConfigurationName, 0);
  }

  /**
   * Сценарий AA-901175-001: мастер добавления конфигурации и новая конфигурация в списке.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkConfigurationAdded({
    adminConfigurationCreationPage: page,
    expectedResult,
  }: AdminConfigurationCreationFixtures): Promise<void> {
    // Шаг 1: "Add configuration" → 1.1 окно "1. ENTER CONFIGURATION NAME".
    await page.click(page.addConfigurationButton);
    await page.checkText(page.wizardStepTitle, data.stepTitles.name, data.expected.wizardOpened);
    // Шаг 2: имя конфигурации и Next (проверка имени стендом).
    await page.fill(
      page.getWizardStep(data.stepTitles.name).locator('input[name="name"]'),
      data.configurationName,
    );
    const nameValidated = page.page.waitForResponse(
      (response) => new URL(response.url()).pathname === data.api.validateName,
      { timeout: data.requestTimeoutMs },
    );
    await page.clickWizardButton(data.stepTitles.name, 'Next', data.stepTitles.upload);
    await test.step(`Дождаться проверки имени [api=${data.api.validateName}]`, () => nameValidated);
    // Шаг 3: файл, "ECM FILE", Next; Cal ID не выбираются, Next; Next; Submit.
    await page.selectEcmConfigurationFile();
    await page.clickWizardButton(data.stepTitles.upload, 'Next', data.stepTitles.calIds);
    await page.clickWizardButton(data.stepTitles.calIds, 'Next', data.stepTitles.notes);
    await page.clickWizardButton(data.stepTitles.notes, 'Next', data.stepTitles.releaseNotes);
    await page.submitConfiguration();
    // 3.1: новая конфигурация сразу в списке вкладки "CONFIGURATIONS" (без перезагрузки).
    await page.checkUrl(page.page, new RegExp(`${data.routes.configurations}(\\?|$)`));
    await page.checkElementCount(page.caseConfigurationName, 1, expectedResult);
  }
}
