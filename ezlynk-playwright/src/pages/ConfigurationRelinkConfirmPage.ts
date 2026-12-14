import { test, type Browser, type Page, type Response } from '@playwright/test';
import { CONFIGURATION_RELINK_CAL_ID as creationData } from '../testdata/configurationRelinkCalId.js';
import { CONFIGURATION_RELINK_CONFIRM as data } from '../testdata/configurationRelinkConfirm.js';
import { ConfigurationRelinkYesPage } from './ConfigurationRelinkYesPage.js';

type ConfigurationRelinkConfirmFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationRelinkConfirmFixtures.js').test>[2]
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
 * Проверяет, что ответ пришёл на запрос указанного метода к пути API.
 * @param response Ответ стенда.
 * @param method HTTP-метод запроса.
 * @param path Шаблон пути API.
 * @returns true для ответа на этот запрос.
 */
function checkApiResponse(response: Response, method: string, path: RegExp): boolean {
  return response.request().method() === method && path.test(new URL(response.url()).pathname);
}

/**
 * Своя TCM-конфигурация кейса "AA-901190" с меткой прогона: релинк F_F150_1820_30LA из
 * "Ford 2018-2019 3.0L Pickup - Transmission_032323" подтверждается кнопкой "Confirm".
 * Cleanup возвращает Cal ID исходной конфигурации (общая конфигурация меняется временно, тест @serial)
 * и удаляет свою конфигурацию.
 */
export class ConfigurationRelinkConfirmPage extends ConfigurationRelinkYesPage {
  /** Имя своей конфигурации кейса с меткой прогона. */
  override readonly configurationName = data.configurationName;

  /** true, когда нажат "Confirm" и Cal ID мог перейти к своей конфигурации (Cleanup его возвращает). */
  confirmClicked = false;

  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница теста.
   * @param browser Браузер теста (нужен базовому классу входа администратора).
   */
  constructor(page: Page, browser: Browser) {
    super(page, browser);
  }

  /**
   * Выполняет Preconditions: вход администратором, своя TCM-конфигурация "AA-901190" с меткой прогона,
   * её страница, 3dot "LINKED CAL IDS" → "Link Cal IDs" → "Relink" у F_F150_1820_30LA → "Yes" → "Next":
   * открыто окно "2. BASELINE PROCESSING DETAILS".
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await this.saveTcmFile();
    await this.createTcmConfiguration();
    await this.openConfigurationsTab();
    await this.waitFor(this.ownConfigurationRow);
    await this.click(this.ownConfigurationRow);
    await this.checkUrl(this.page, creationData.routes.configuration);
    await this.checkText(this.lastCrumb, createExactTextPattern(this.configurationName));
    await this.waitFor(this.linkedCalIdsMenuButton);
    await this.openRelinkConfirmation();
    // Cleanup по тексту кейса возвращает Cal ID именно к "…Transmission_032323".
    this.sourceConfiguration = { ...data.sourceConfiguration };
    await this.selectRelinkAnswer(data.calId, 'Yes');
    await this.clickStepButton('Next', data.steps.details);
  }

  /**
   * Выполняет Cleanup: закрывает мастер, если он открыт; если "Confirm" был нажат — возвращает
   * F_F150_1820_30LA к "…Transmission_032323"; затем удаляет свою конфигурацию.
   */
  override async cleanUp(): Promise<void> {
    try {
      await this.closeWizardByCross();
      if (this.confirmClicked) await this.restoreCalIdLink();
    } finally {
      await this.deleteOwnConfiguration();
    }
  }

  /**
   * Сценарий AA-901190-001: "Next" на шаге 2 и "Confirm" на шаге 3 добавляют Cal ID в "LINKED CAL IDS".
   * @param fixtures Подготовленное окно "2. BASELINE PROCESSING DETAILS" и текст ожидаемого результата.
   */
  static async checkConfirmAddsLinkedCalId({
    configurationRelinkConfirmPage: page,
    expectedResult,
  }: ConfigurationRelinkConfirmFixtures): Promise<void> {
    // Шаг 1: "Next" в окне "2. BASELINE PROCESSING DETAILS".
    await page.clickStepButton('Next', data.steps.confirm);
    // Шаг 2: "Confirm" в окне "3. CONFIRM UPDATE".
    const saved = page.page.waitForResponse(
      (response) => checkApiResponse(response, 'PUT', data.api.saveLinks),
      { timeout: data.loadTimeoutMs },
    );
    saved.catch(() => undefined);
    page.confirmClicked = true;
    await page.click(page.getStepButton('Confirm'));
    await test.step(`Дождаться сохранения привязки [CalId=${data.calId}]`, async () => {
      const response = await saved;
      if (!response.ok()) throw new Error(`Сохранение привязки вернуло ${response.status()}`);
    });
    await page.checkElementCount(page.linkWizardSteps, 0);
    await page.checkText(page.lastCrumb, createExactTextPattern(page.configurationName));
    await page.checkVisibility(page.getLinkedCalId(data.calId), data.expected.linked);
    await page.checkElementCount(page.getLinkedCalId(data.calId), 1, expectedResult);
  }
}
