import { test, type Browser, type Locator, type Page, type Response } from '@playwright/test';
import { BASELINE_PROFILE_CREATION as admin } from '../testdata/baselineProfileCreation.w6.js';
import { CONFIGURATION_RELINK_YES as data } from '../testdata/configurationRelinkYes.js';
import { ConfigurationMultiRelinkPage } from './ConfigurationMultiRelinkPage.w6.js';

type ConfigurationRelinkYesFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationRelinkYesFixtures.w6.js').test>[2]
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
 * @param path Путь API без параметров либо шаблон пути.
 * @returns true для ответа на этот запрос.
 */
function checkApiResponse(response: Response, method: string, path: string | RegExp): boolean {
  const pathname = new URL(response.url()).pathname;
  return (
    response.request().method() === method &&
    (typeof path === 'string' ? pathname === path : path.test(pathname))
  );
}

/**
 * Окно "1. LINK CAL IDS" общей конфигурации "AAT-ADM Config A": "Yes" в поле подтверждения релинка и "Next".
 * Тест ничего не создаёт: "Confirm" не нажимается, Cleanup закрывает мастер и проверяет привязку Cal ID.
 * Работает только через UI: данные читаются с экрана, ответы стенда ждутся на запросы самого приложения.
 */
export class ConfigurationRelinkYesPage extends ConfigurationMultiRelinkPage {
  /** Конфигурация, к которой Cal ID кейса привязан перед кейсом (записывается в Preconditions). */
  sourceConfiguration = { name: '', path: '' };

  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница теста.
   * @param browser Браузер теста (нужен базовому классу входа администратора).
   */
  constructor(page: Page, browser: Browser) {
    super(page, browser);
  }

  /**
   * Находит заголовок модального окна "Testing affected Baselines".
   * @returns Локатор заголовка.
   */
  get testingModalTitle(): Locator {
    return this.page.locator(
      'app-testing-affected-baselines-modal .testing-affected-baselines-modal app-modal-body-title .title',
    );
  }

  /**
   * Находит модальное окно "Testing affected Baselines".
   * @returns Локатор модального окна.
   */
  get testingModal(): Locator {
    return this.page.locator('app-testing-affected-baselines-modal app-modal');
  }

  /**
   * Находит сообщение о результате проверки затронутых бейслайнов на шаге "2. Baseline processing details".
   * @returns Локатор сообщения.
   */
  get affectedBaselinesMessage(): Locator {
    return this.wizardStep.locator(
      'app-baseline-affected-details .affected-baselines-results-message',
    );
  }

  /**
   * Находит список затронутых бейслайнов на шаге "2. Baseline processing details".
   * @returns Локатор списка.
   */
  get affectedBaselinesList(): Locator {
    return this.wizardStep.locator(
      'app-baseline-affected-details .affected-baselines-results-list',
    );
  }

  /**
   * Находит открытые шаги мастера "Link Cal IDs" (включая скрытые).
   * @returns Локатор шагов мастера.
   */
  get linkWizardSteps(): Locator {
    return this.page.locator('app-link-calid-wizard app-modal-wizard-step');
  }

  /**
   * Находит точку радиокнопки ответа в поле подтверждения релинка строки Cal ID.
   * @param calId Cal ID.
   * @param answer Подпись ответа ("Yes" или "No").
   * @returns Локатор точки радиокнопки (клик по хосту app-radio не срабатывает).
   */
  getRelinkAnswerDot(calId: string, answer: string): Locator {
    return this.getRelinkConfirmation(calId)
      .locator('.calid-relink-column__controls app-radio')
      .filter({ has: this.page.locator('.text', { hasText: createExactTextPattern(answer) }) })
      .locator('.dot');
  }

  /**
   * Выбирает ответ в поле подтверждения релинка строки Cal ID.
   * @param calId Cal ID.
   * @param answer Подпись ответа.
   */
  async selectRelinkAnswer(calId: string, answer: string): Promise<void> {
    await this.click(this.getRelinkAnswerDot(calId, answer));
  }

  /**
   * Открывает мастер "Link Cal IDs" на текущей странице конфигурации и нажимает "Relink" у Cal ID кейса.
   */
  async openRelinkConfirmation(): Promise<void> {
    await this.click(this.linkedCalIdsMenuButton);
    await this.click(this.linkCalIdsOption);
    await this.waitForWizardStep(data.steps.link);
    await this.clickRelink(data.calId);
    await this.waitFor(this.getRelinkAnswerDot(data.calId, data.answer));
  }

  /**
   * Выполняет Preconditions: вход, страница конфигурации, запись конфигурации, к которой привязан
   * F_F150_1820_30LA, 3dot "LINKED CAL IDS" → "Link Cal IDs" → "Relink" — видно поле подтверждения релинка.
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.openRelinkConfirmation();
    const source = this.getRelinkQuestion(data.calId).locator('a');
    const name =
      await test.step(`Прочитать исходную конфигурацию [CalId=${data.calId}]`, async () =>
        (await source.innerText()).trim());
    this.sourceConfiguration = {
      name,
      path: await this.getAttribute(source, 'href', { required: true }),
    };
    if (this.sourceConfiguration.name === this.configurationName)
      throw new Error(`${data.calId} уже привязан к конфигурации кейса`);
  }

  /**
   * Закрывает открытый мастер "Link Cal IDs" крестиком (на шаге 2 кнопки "Cancel" нет), без "Confirm".
   */
  async closeWizardByCross(): Promise<void> {
    if ((await this.linkWizardSteps.count()) === 0) return;
    await this.click(this.wizardStep.locator('app-modal-close-button'));
    await this.checkElementCount(this.linkWizardSteps, 0);
  }

  /**
   * Возвращает Cal ID кейса к записанной исходной конфигурации: Relink → "Yes" → "Next" → "Next" → "Confirm".
   */
  async restoreCalIdLink(): Promise<void> {
    await test.step(`Открыть страницу исходной конфигурации [имя=${this.sourceConfiguration.name}]`, async () => {
      await this.page.goto(new URL(this.sourceConfiguration.path, admin.credentials.baseUrl).href, {
        timeout: data.loadTimeoutMs,
        waitUntil: 'commit',
      });
    });
    await this.checkText(this.lastCrumb, createExactTextPattern(this.sourceConfiguration.name));
    await this.waitFor(this.linkedCalIdsMenuButton);
    await this.openRelinkConfirmation();
    await this.selectRelinkAnswer(data.calId, data.answer);
    await this.clickStepButton('Next', data.steps.details);
    await this.clickStepButton('Next', data.steps.confirm);
    const saved = this.page.waitForResponse(
      (response) => checkApiResponse(response, 'PUT', data.api.saveLinks),
      { timeout: data.loadTimeoutMs },
    );
    saved.catch(() => undefined);
    await this.click(this.getStepButton('Confirm'));
    await test.step(`Дождаться сохранения привязки [CalId=${data.calId}]`, async () => {
      const response = await saved;
      if (!response.ok()) throw new Error(`Сохранение привязки вернуло ${response.status()}`);
    });
    await this.checkVisibility(this.getLinkedCalId(data.calId));
  }

  /**
   * Выполняет Cleanup: закрывает мастер без "Confirm"; если Cal ID всё же перепривязан к конфигурации кейса,
   * возвращает его к записанной исходной конфигурации.
   */
  override async cleanUp(): Promise<void> {
    await this.closeWizardByCross();
    if (!this.sourceConfiguration.path) return;
    if ((await this.getLinkedCalId(data.calId).count()) === 0) return;
    await this.restoreCalIdLink();
  }

  /**
   * Сценарий AA-901189-001: "Yes" и "Next" открывают "Testing affected Baselines",
   * затем окно "2. BASELINE PROCESSING DETAILS" со списком затронутых бейслайнов.
   * @param fixtures Подготовленное окно "Link Cal IDs" и текст ожидаемого результата.
   */
  static async checkRelinkYesOpensBaselineDetails({
    configurationRelinkYesPage: page,
    expectedResult,
  }: ConfigurationRelinkYesFixtures): Promise<void> {
    // Шаг 1: "Yes" в поле подтверждения релинка F_F150_1820_30LA.
    await page.selectRelinkAnswer(data.calId, data.answer);
    await page.checkClass(page.getRelinkAnswerDot(data.calId, data.answer), /\bchecked\b/);
    // Шаг 2: "Next" — модалка видна, пока стенд проверяет затронутые бейслайны.
    const tested = page.page.waitForResponse(
      (response) => checkApiResponse(response, 'POST', data.api.testBaselines),
      { timeout: data.loadTimeoutMs },
    );
    tested.catch(() => undefined);
    await page.click(page.getStepButton('Next'));
    await page.checkVisibility(page.testingModalTitle, data.expected.testingModal);
    await page.checkText(
      page.testingModalTitle,
      createExactTextPattern(data.testingModalTitle),
      data.expected.testingModal,
    );
    await test.step(`Дождаться проверки бейслайнов [CalId=${data.calId}]`, async () => {
      const response = await tested;
      if (!response.ok()) throw new Error(`Проверка бейслайнов вернула ${response.status()}`);
    });
    await page.checkText(page.wizardStepTitle, data.steps.details, expectedResult);
    await page.checkElementCount(page.testingModal, 0, expectedResult);
    await page.checkVisibility(
      [page.affectedBaselinesMessage, page.affectedBaselinesList],
      expectedResult,
    );
  }
}
