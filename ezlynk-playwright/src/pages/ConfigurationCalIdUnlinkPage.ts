import { test, type Locator, type Page, type Response } from '@playwright/test';
import {
  CONFIGURATION_CAL_ID_UNLINK as data,
  type UnlinkConfigType,
} from '../testdata/configurationCalIdUnlink.js';
import { isRunName } from '../testdata/runData.js';
import { ConfigurationMainInfoPage } from './ConfigurationMainInfoPage.js';
import { SwitchCustomConfigPage } from './SwitchCustomConfigPage.js';

type ConfigurationCalIdUnlinkFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationCalIdUnlinkFixtures.js').test>[2]
>[0];

/**
 * Удаление связи Cal ID у custom- и extended-конфигурации техника A (AA-900641-001): визард
 * "Link Cal IDs" снимает выбор Cal ID, после подтверждения блок "LINKED CAL IDS" обновляется.
 * Preconditions создают свои Custom ECM и Extended ECM с Cal ID кейса, Cleanup удаляет их.
 */
export class ConfigurationCalIdUnlinkPage extends ConfigurationMainInfoPage {
  /** Визард "Add configuration" и удаление своей extended-конфигурации. */
  private readonly extendedCreator: SwitchCustomConfigPage;
  /** Имя своей Extended ECM-конфигурации кейса. */
  readonly extendedConfigName: string;
  /** Идентификатор созданной Extended ECM-конфигурации (для Cleanup). */
  private extendedConfigId: number | undefined;
  /** Момент появления текущего шага визарда по часам браузера. */
  private stepShownAt = 0;

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param attempt Номер повтора и попытки теста; входит в имена своих конфигураций.
   * @param buildConfigName Построитель имён своих конфигураций; по умолчанию — имена кейса AA-900641.
   */
  constructor(
    page: Page,
    attempt: number,
    buildConfigName: (type: UnlinkConfigType, attempt: number) => string = data.buildConfigName,
  ) {
    super(page, attempt, buildConfigName('custom', attempt));
    this.extendedCreator = new SwitchCustomConfigPage(page, attempt);
    this.extendedConfigName = buildConfigName('extended', attempt);
  }

  /**
   * Ставит ожидание ответа со списком клиентов (признак загруженного портала).
   * @param timeout Срок ожидания, мс.
   * @returns true, если список пришёл в срок.
   */
  trackCustomersLoaded(timeout: number): Promise<boolean> {
    return this.page
      .waitForResponse(
        (response) =>
          response.request().method() === 'GET' &&
          new URL(response.url()).pathname === data.api.customers,
        { timeout },
      )
      .then(
        () => true,
        () => false,
      );
  }

  /**
   * Выполняет вход техником A; если портал после выбора TECHNICIAN завис на загрузке (адрес "/" или
   * список клиентов не запрошен), один раз открывает портал заново, не дожидаясь срока базового входа.
   */
  override async logIn(): Promise<void> {
    const customersSeen = this.trackCustomersLoaded(data.relinkTimeoutMs);
    const login = super.logIn();
    login.catch(() => undefined);
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, () =>
      Promise.race([this.page.waitForURL(/\/wp\//, { timeout: data.relinkTimeoutMs }), login]));
    await test.step(`Дождаться загрузки портала [путь=${data.routes.home}]`, () =>
      this.page.waitForURL(
        (url) =>
          url.pathname === data.routes.home ||
          (url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding)),
        { timeout: data.relinkTimeoutMs, waitUntil: 'commit' },
      ));
    const booted = await Promise.race([
      customersSeen,
      this.trackCustomersLoaded(data.portalBootTimeoutMs),
    ]);
    if (!booted) await this.openRoute(data.routes.customers);
    await login;
  }

  /**
   * Выполняет Preconditions: прогрев стенда, вход техником A, свои Custom ECM и Extended ECM
   * конфигурации с Cal ID кейса.
   */
  override async prepareCase(): Promise<void> {
    await this.openRoute(data.routes.home);
    await super.prepareCase();
    await this.extendedCreator.createCustomConfig('ECM', 'extended', this.extendedConfigName);
    this.extendedConfigId = this.extendedCreator.getConfigId('ECM');
  }

  /**
   * Находит видимый шаг визарда "Link Cal IDs".
   * @returns Локатор шага.
   */
  get linkStep(): Locator {
    return this.page.locator(data.selectors.visibleStep);
  }

  /**
   * Находит пункт "Link Cal IDs" меню 3dot блока "LINKED CAL IDS".
   * @returns Локатор пункта меню.
   */
  get linkCalIdsOption(): Locator {
    return this.linkedCalIdsPanel
      .locator(data.selectors.menuItem)
      .filter({ hasText: data.linkOption });
  }

  /**
   * Находит строку Cal ID кейса на шаге "1. Link Cal IDs".
   * @returns Локатор строки.
   */
  get caseCalIdRow(): Locator {
    return this.linkStep.locator(data.selectors.calIdRow).filter({
      has: this.page.locator(data.selectors.calIdName, {
        hasText: data.calIdPattern,
      }),
    });
  }

  /**
   * Находит Cal ID кейса в блоке "LINKED CAL IDS" открытой конфигурации.
   * @returns Локатор элемента списка Cal ID.
   */
  get linkedCaseCalId(): Locator {
    return this.linkedCalIdsPanel
      .locator('.linked-cal-id-list__item')
      .filter({ hasText: data.calIdPattern });
  }

  /**
   * Находит Cal ID кейса в списке "Cal IDs that will be unlinked" шага подтверждения.
   * @returns Локатор элемента списка.
   */
  get queuedCaseCalId(): Locator {
    return this.linkStep
      .locator(data.selectors.toUnlinkBlock)
      .locator('.linked-cal-id-list__item')
      .filter({ hasText: data.calIdPattern });
  }

  /**
   * Открывает вкладку "MAIN INFO" своей конфигурации кейса и дожидается Cal ID кейса в её списке.
   * @param type Тип конфигурации: custom или extended.
   */
  async openOwnConfigMainInfo(type: UnlinkConfigType): Promise<void> {
    await this.openConfigurationsList();
    await this.openMainInfo(type === 'custom' ? this.customConfigName : this.extendedConfigName);
    await this.waitFor(this.linkedCaseCalId);
    await this.checkElementCount(this.page.locator(data.selectors.wizard), 0);
  }

  /**
   * Запоминает момент появления шага визарда по часам браузера.
   */
  async recordStepShown(): Promise<void> {
    this.stepShownAt = await this.page.evaluate(() => performance.now());
  }

  /**
   * Нажимает кнопку шага визарда после задержки app-button (более раннее нажатие стенд отбрасывает).
   * @param button Кнопка шага.
   */
  async clickStepButton(button: Locator): Promise<void> {
    const since = this.stepShownAt;
    await test.step(`Дождаться готовности кнопки шага [мс=${data.buttonClickDelayMs}]`, () =>
      this.page.waitForFunction(({ start, ms }) => performance.now() - start >= ms, {
        start: since,
        ms: data.buttonClickDelayMs,
      }));
    await this.click(button);
  }

  /**
   * Читает номер открытой конфигурации из адреса страницы.
   * @returns Номер конфигурации.
   */
  readOpenConfigId(): string {
    const id = data.configIdPattern.exec(new URL(this.page.url()).pathname)?.[1];
    if (!id) throw new Error(`В адресе ${this.page.url()} нет номера конфигурации`);
    return id;
  }

  /**
   * Ставит ожидание ответа стенда заданного метода и пути.
   * @param method HTTP-метод.
   * @param path Точный путь API.
   * @returns Ожидание ответа; подписка создаётся сразу.
   */
  trackApiResponse(method: string, path: string): Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) =>
        response.request().method() === method && new URL(response.url()).pathname === path,
      { timeout: data.relinkTimeoutMs },
    );
    pending.catch(() => undefined);
    return pending;
  }

  /**
   * Открывает визард "Link Cal IDs" пунктом меню 3dot блока "LINKED CAL IDS". Если стенд отбросил клик
   * (визард не появился, меню закрылось), открывает меню и нажимает пункт ещё раз.
   */
  async openLinkCalIdsWizard(): Promise<void> {
    for (let attempt = 1; attempt <= data.wizardOpenAttempts; attempt += 1) {
      if (!(await this.linkCalIdsOption.isVisible()))
        await this.click(this.linkedCalIdsPanel.locator(data.selectors.menuButton));
      await this.waitFor(this.linkCalIdsOption);
      await this.click(this.linkCalIdsOption);
      const opened = await test.step(`Дождаться визарда Link Cal IDs [попытка=${attempt}]`, () =>
        this.linkStep.waitFor({ timeout: data.wizardOpenTimeoutMs }).then(
          () => true,
          () => false,
        ));
      if (opened) return;
    }
    throw new Error(`Визард "Link Cal IDs" не открылся за ${data.wizardOpenAttempts} попытки`);
  }

  /**
   * Шаги 1 и 3: удаляет связь Cal ID кейса с открытой конфигурацией визардом "Link Cal IDs":
   * снять выбор Cal ID → "Next" → "Confirm update" → "Confirm", и дожидается обновления страницы.
   * @param type Тип конфигурации (для названий шагов отчёта).
   */
  async unlinkCaseCalId(type: UnlinkConfigType): Promise<void> {
    const id = this.readOpenConfigId();
    await this.openLinkCalIdsWizard();
    await this.checkText(this.linkStep.locator(data.selectors.stepTitle), data.selectStepTitle);
    await this.checkClass(this.caseCalIdRow, data.preselectedClass);
    await this.recordStepShown();
    await this.clickStepButton(this.caseCalIdRow.locator(data.selectors.calIdRowItem));
    await this.checkElementCount(this.caseCalIdRow.and(this.page.locator('li.preselected')), 0);
    await this.clickStepButton(this.linkStep.locator(data.selectors.nextButton));
    await this.checkText(this.linkStep.locator(data.selectors.stepTitle), data.confirmStepTitle);
    await this.recordStepShown();
    await this.checkText(
      this.linkStep.locator(data.selectors.toUnlinkCaption),
      data.toUnlinkCaption,
    );
    await this.checkVisibility(this.queuedCaseCalId, data.steps.buildUnlinkQueued(type));
    const relinked = this.trackApiResponse('POST', data.api.buildRelink(id));
    const reloaded = this.trackApiResponse('GET', `/api/ecuMapConfigs/${id}`);
    await this.clickStepButton(this.linkStep.locator(data.selectors.nextButton));
    const response =
      await test.step(`Дождаться ответа стенда [путь=${data.api.buildRelink(id)}]`, () => relinked);
    await this.checkEqual(response.ok(), true, `связь Cal ID ${data.calId} удалена (${type})`);
    await test.step(`Дождаться обновления конфигурации [номер=${id}]`, () => reloaded);
    await this.waitFor(this.page.locator(data.selectors.wizard), 'detached');
    await this.waitFor(this.linkedCalIdsPanel);
  }

  /**
   * Cleanup: закрывает визард "Link Cal IDs" крестиком, если он остался открытым.
   */
  async closeLinkWizard(): Promise<void> {
    if (this.page.isClosed() || (await this.linkStep.count()) === 0) return;
    await this.click(this.linkStep.locator(data.selectors.closeButton));
    await this.waitFor(this.page.locator(data.selectors.wizard), 'detached');
  }

  /**
   * Cleanup: удаляет свою Extended ECM-конфигурацию кейса (только имя с меткой прогона).
   */
  async deleteExtendedConfig(): Promise<void> {
    const id = this.extendedConfigId;
    if (id === undefined || this.page.isClosed() || !isRunName(this.extendedConfigName)) return;
    await this.extendedCreator.deleteConfig(id);
    this.extendedConfigId = undefined;
  }

  /**
   * Сценарий AA-900641-001: отвязка Cal ID у custom-конфигурации (1.1), затем у extended (3.1).
   * @param fixtures Открытая "MAIN INFO" своей custom-конфигурации и текст пункта 3.1.
   */
  static async checkCalIdUnlinkRefreshesLists({
    configurationCalIdUnlinkPage: page,
    expectedResult,
  }: ConfigurationCalIdUnlinkFixtures): Promise<void> {
    // Шаг 1: удалить связь Cal ID с custom-конфигурацией — 1.1.
    await page.unlinkCaseCalId('custom');
    await page.checkElementCount(page.linkedCaseCalId, 0, data.expected.custom);
    // Шаг 2: открыть страницу extended-конфигурации.
    await page.openOwnConfigMainInfo('extended');
    // Шаг 3: удалить связь Cal ID — 3.1.
    await page.unlinkCaseCalId('extended');
    await page.checkElementCount(page.linkedCaseCalId, 0, expectedResult);
  }
}
