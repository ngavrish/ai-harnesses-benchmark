import { test, type Browser, type Locator, type Page, type Response } from '@playwright/test';
import { CONFIGURATION_RELINK_CAL_ID as data } from '../testdata/configurationRelinkCalId.w6.js';
import { BASELINE_PROFILE_CREATION as admin } from '../testdata/baselineProfileCreation.w6.js';
import { isRunName } from '../testdata/runData.w5.js';
import { ConfigurationLinkCalIdPage } from './ConfigurationLinkCalIdPage.w6.js';

type ConfigurationRelinkCalIdFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationRelinkCalIdFixtures.w6.js').test>[2]
>[0];

/**
 * Готовит регулярное выражение точного совпадения текста с учётом пробелов по краям.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение для текста.
 */
function createExactTextPattern(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Проверяет, что ответ стенда успешный и пришёл на указанный путь API.
 * @param response Ответ стенда.
 * @param path Путь API без параметров.
 * @returns true для успешного ответа на этот путь.
 */
function checkSuccessfulResponse(response: Response, path: string): boolean {
  return new URL(response.url()).pathname === path && response.ok();
}

/**
 * Страница конфигурации администратора: "Relink" в окне "Link Cal IDs" для Cal ID другой конфигурации.
 * Preconditions создают собственную TCM-конфигурацию кейса без Cal ID, Cleanup её удаляет.
 */
export class ConfigurationRelinkCalIdPage extends ConfigurationLinkCalIdPage {
  /** Имя конфигурации кейса "AA-901186 config" с меткой прогона. */
  override readonly configurationName = data.configurationName;

  /** TCM-файл общей конфигурации, скачанный кнопкой "Download". */
  private tcmFile?: Buffer;

  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница теста.
   * @param browser Браузер теста (нужен базовому классу входа администратора).
   */
  constructor(page: Page, browser: Browser) {
    super(page, browser);
  }

  /**
   * Находит строку Cal ID кейса в окне "1. LINK CAL IDS".
   * @returns Локатор строки списка.
   */
  get caseCalIdRow(): Locator {
    return this.getWizardCalId(data.calId);
  }

  /**
   * Находит ссылку "Relink" в строке Cal ID кейса (видна при наведении на строку).
   * @returns Локатор ссылки.
   */
  get relinkLink(): Locator {
    return this.caseCalIdRow.locator('.relink');
  }

  /**
   * Находит поле подтверждения релинка в строке Cal ID кейса.
   * @returns Локатор поля подтверждения.
   */
  get relinkConfirmation(): Locator {
    return this.caseCalIdRow.locator('.calid-relink-column');
  }

  /**
   * Находит вопрос поля подтверждения релинка.
   * @returns Локатор текста вопроса.
   */
  get relinkQuestion(): Locator {
    return this.relinkConfirmation.locator('.calid-relink-column__message');
  }

  /**
   * Находит ссылку на конфигурацию, от которой перепривязывается Cal ID, в вопросе подтверждения.
   * @returns Локатор ссылки.
   */
  get relinkSourceLink(): Locator {
    return this.relinkQuestion.locator('a');
  }

  /**
   * Находит варианты ответа поля подтверждения релинка.
   * @returns Локатор подписей радиокнопок.
   */
  get relinkAnswers(): Locator {
    return this.relinkConfirmation.locator('.calid-relink-column__controls app-radio .text');
  }

  /**
   * Находит 3dot заголовка конфигурации.
   * @returns Локатор кнопки меню.
   */
  get configurationMenuButton(): Locator {
    return this.page.locator('app-baseline-configuration-context-menu .dropdown-icon');
  }

  /**
   * Находит опцию "Delete configuration" меню заголовка конфигурации.
   * @returns Локатор опции.
   */
  get deleteConfigurationOption(): Locator {
    return this.page
      .locator('app-baseline-configuration-context-menu app-context-menu-item .title')
      .filter({ hasText: data.deleteOption });
  }

  /**
   * Находит кнопку "Delete" окна удаления конфигурации.
   * @returns Локатор кнопки.
   */
  get deleteConfirmButton(): Locator {
    return this.page.locator('app-delete-modal app-button').filter({ hasText: data.deleteButton });
  }

  /**
   * Находит кнопку видимого шага мастера по тексту.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  getFooterButton(text: 'Next' | 'Submit' | 'Cancel'): Locator {
    return this.wizardStep
      .locator('app-modal-footer app-button')
      .filter({ hasText: createExactTextPattern(text) });
  }

  /**
   * Дожидается задержки app-button после появления кнопки: более ранний клик стенд молча отбрасывает.
   * @param button Кнопка, которую нужно нажать.
   */
  async waitForButtonDelay(button: Locator): Promise<void> {
    await this.waitFor(button);
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      const shownAt = await this.page.evaluate(() => performance.now());
      await this.page.waitForFunction(
        ({ start, ms }) => performance.now() - start >= ms,
        { start: shownAt, ms: data.buttonClickDelayMs },
        { timeout: data.loadTimeoutMs },
      );
    });
  }

  /**
   * Нажимает "Next" текущего шага мастера и дожидается следующего шага.
   * @param nextTitle Заголовок следующего шага.
   */
  async clickNext(nextTitle: RegExp): Promise<void> {
    await this.click(this.getFooterButton('Next'));
    await this.waitForWizardStep(nextTitle);
  }

  /**
   * Скачивает TCM-файл общей конфигурации кнопкой "Download" (общая конфигурация не меняется).
   */
  async saveTcmFile(): Promise<void> {
    await test.step(`Открыть страницу общей конфигурации [путь=${data.sourceConfiguration.route}]`, async () => {
      await this.page.goto(
        new URL(data.sourceConfiguration.route, admin.credentials.baseUrl).href,
        { timeout: data.loadTimeoutMs, waitUntil: 'commit' },
      );
    });
    const button = this.page
      .locator('app-button-icon')
      .filter({ hasText: data.downloadButtonText });
    await this.waitForButtonDelay(button);
    const downloaded = this.page.waitForEvent('download', { timeout: data.loadTimeoutMs });
    downloaded.catch(() => undefined);
    await this.click(button);
    this.tcmFile =
      await test.step(`Прочитать скачанный файл [файл=${data.sourceConfiguration.fileName}]`, async () => {
        const download = await downloaded;
        const chunks: Buffer[] = [];
        for await (const chunk of await download.createReadStream()) {
          chunks.push(Buffer.from(chunk as Uint8Array));
        }
        return Buffer.concat(chunks);
      });
    await this.checkMinimum(this.tcmFile.length, 1, 'Размер файла конфигурации');
  }

  /**
   * Создаёт TCM-конфигурацию кейса мастером "Add new configuration" без привязки Cal ID.
   */
  async createTcmConfiguration(): Promise<void> {
    if (!this.tcmFile) throw new Error('Нет скачанного файла конфигурации');
    await this.openConfigurationsTab();
    await this.click(this.page.locator('app-button-icon').filter({ hasText: data.addButtonText }));
    await this.waitForWizardStep(data.creationSteps.name);
    await this.fill(this.nameInput, this.configurationName);
    await this.clickNext(data.creationSteps.upload);
    const ecmValidated = this.page.waitForResponse(
      (response) => checkSuccessfulResponse(response, data.api.validateEcm),
      { timeout: data.loadTimeoutMs },
    );
    const tcmValidated = this.page.waitForResponse(
      (response) => checkSuccessfulResponse(response, data.api.validateTcm),
      { timeout: data.loadTimeoutMs },
    );
    ecmValidated.catch(() => undefined);
    tcmValidated.catch(() => undefined);
    const file = { name: data.configurationFileName, mimeType: 'text/csv', buffer: this.tcmFile };
    await test.step(`Выбрать файл конфигурации [файл=${file.name}]`, () =>
      this.wizardStep.locator('app-file-uploader input[type="file"]').setInputFiles(file));
    await test.step(`Дождаться проверки файла [файл=${file.name}]`, () => ecmValidated);
    await this.click(
      this.wizardStep.locator('app-radio').filter({ hasText: data.tcmFileRadio }).locator('.dot'),
    );
    await test.step(`Дождаться проверки файла TCM [файл=${file.name}]`, () => tcmValidated);
    await this.clickNext(data.creationSteps.link);
    await this.clickNext(data.creationSteps.privateNotes);
    await this.clickNext(data.creationSteps.releaseNotes);
    const created = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.create,
      { timeout: data.loadTimeoutMs },
    );
    await this.click(this.getFooterButton('Submit'));
    await test.step(`Дождаться создания конфигурации [имя=${this.configurationName}]`, async () => {
      const response = await created;
      if (!response.ok()) throw new Error(`Создание конфигурации вернуло ${response.status()}`);
    });
    await this.checkElementCount(this.wizardStep, 0);
  }

  /**
   * Выполняет Preconditions: вход администратором, своя TCM-конфигурация "AA-901186 config" с меткой
   * прогона, открыта её страница (крошки "Configurations › AA-901186 config …").
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await this.saveTcmFile();
    await this.createTcmConfiguration();
    await this.openConfigurationsTab();
    await this.waitFor(this.ownConfigurationRow);
    await this.click(this.ownConfigurationRow);
    await this.checkUrl(this.page, data.routes.configuration);
    await this.checkText(this.lastCrumb, createExactTextPattern(this.configurationName));
    await this.waitFor(this.linkedCalIdsMenuButton);
  }

  /**
   * Закрывает открытое окно мастера кнопкой "Cancel" (Cleanup кейса; данные не меняются).
   */
  async closeWizard(): Promise<void> {
    const cancel = this.getFooterButton('Cancel');
    if ((await cancel.count()) === 0) return;
    await this.waitForButtonDelay(cancel);
    await this.click(cancel);
    await this.checkElementCount(this.wizardStep, 0);
  }

  /**
   * Удаляет конфигурацию кейса с меткой прогона, если она была создана (Cleanup).
   */
  async deleteOwnConfiguration(): Promise<void> {
    if (!isRunName(this.configurationName)) return;
    await this.openConfigurationsTab();
    if ((await this.ownConfigurationRow.count()) === 0) return;
    await this.click(this.ownConfigurationRow);
    await this.checkUrl(this.page, data.routes.configuration);
    await this.checkText(this.lastCrumb, createExactTextPattern(this.configurationName));
    await this.click(this.configurationMenuButton);
    await this.click(this.deleteConfigurationOption);
    await this.waitForButtonDelay(this.deleteConfirmButton);
    const deleted = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'DELETE' &&
        data.api.delete.test(new URL(response.url()).pathname),
      { timeout: data.loadTimeoutMs },
    );
    await this.click(this.deleteConfirmButton);
    await test.step(`Дождаться удаления конфигурации [имя=${this.configurationName}]`, async () => {
      const response = await deleted;
      if (!response.ok()) throw new Error(`Удаление конфигурации вернуло ${response.status()}`);
    });
  }

  /**
   * Выполняет Cleanup: "Cancel" открытого окна и удаление своей конфигурации.
   */
  async cleanUp(): Promise<void> {
    try {
      await this.closeWizard();
    } finally {
      await this.deleteOwnConfiguration();
    }
  }

  /**
   * Сценарий AA-901186-001: "Relink" у Cal ID другой конфигурации показывает поле подтверждения.
   * @param fixtures Подготовленная страница конфигурации и текст ожидаемого результата.
   */
  static async checkRelinkConfirmation({
    configurationRelinkCalIdPage: page,
    expectedResult,
  }: ConfigurationRelinkCalIdFixtures): Promise<void> {
    // Шаг 1: 3dot раздела "LINKED CAL IDS".
    await page.click(page.linkedCalIdsMenuButton);
    await page.checkVisibility(page.linkedCalIdsDropdown, data.expected.dropdown);
    await page.checkText(
      page.linkCalIdsOption,
      createExactTextPattern(data.linkOption),
      data.expected.dropdown,
    );
    // Шаг 2: опция "Link Cal IDs".
    await page.click(page.linkCalIdsOption);
    await page.waitForWizardStep(data.linkStep);
    // Шаг 3: "Relink" в строке F_F150_1820_30LA (ссылка видна при наведении на строку).
    await page.checkElementCount(page.relinkConfirmation, 0);
    await page.hover(page.caseCalIdRow);
    await page.click(page.relinkLink);
    await page.checkVisibility(page.relinkConfirmation, data.expected.confirmation);
    await page.checkTextContains(
      page.relinkQuestion,
      data.relinkQuestion,
      data.expected.confirmation,
    );
    await page.checkText(
      page.relinkSourceLink,
      createExactTextPattern(data.sourceConfiguration.name),
      data.expected.confirmation,
    );
    await page.checkTextContains(
      page.relinkQuestion,
      data.relinkTarget,
      data.expected.confirmation,
    );
    await page.checkDeepEqual(
      (await page.relinkAnswers.allInnerTexts()).map((answer) => answer.trim()),
      data.relinkAnswers,
      'Варианты ответа поля подтверждения релинка',
      expectedResult,
    );
  }
}
