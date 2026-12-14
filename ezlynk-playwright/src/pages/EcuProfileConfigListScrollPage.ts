import { test, type Locator, type Page } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_CONFIG_LIST_SCROLL as data } from '../testdata/ecuProfileConfigListScroll.js';
import { ECU_PROFILE_PROPRIETARY } from '../testdata/ecuProfileProprietary.js';
import { isRunName } from '../testdata/runData.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuProfileModuleBadgesPage } from './EcuProfileModuleBadgesPage.js';

type ConfigListScrollFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileConfigListScrollFixtures.js').test>[2]
>[0];

/** Конфигурация из ответа GET myEcuMapConfigs Cal ID (data-model.md MapConfig). */
type MapConfig = { id: number; name: string; module: string; type: string };

/** Профиль из списка папки Cal ID. */
type ProfileRecord = { id: number; name: string };

/** Метрики прокрутки контейнера списка (data-model.md ScrollMetrics). */
type ScrollMetrics = { scrollHeight: number; clientHeight: number; scrollTop: number };

const { stepTitles } = ECU_PROFILE_PROPRIETARY;

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Шаг "4. Select configuration" визарда "Create ECU Profile" папки Cal ID (AA-900411-001): список
 * "ECM CONFIGURATION" с типами конфигураций и вертикальным скроллом; Preconditions создают свои Custom
 * ECM-конфигурации (вместо отсутствующей "AAT-REAL Custom ECM" и для переполнения списка), Cleanup удаляет их.
 */
export class EcuProfileConfigListScrollPage extends EcuProfileModuleBadgesPage {
  /** Номер повтора и попытки теста; входит в имена своих конфигураций. */
  private readonly attempt: number;
  /** Свои конфигурации, созданные в Preconditions (data-model.md CaseConfiguration.id/name). */
  private readonly caseConfigs: MapConfig[] = [];
  /** Вход выполнен: без него уборка на стенде невозможна. */
  private sessionStarted = false;

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param attempt Номер повтора и попытки теста.
   */
  constructor(page: Page, attempt: number) {
    super(page);
    this.attempt = attempt;
  }

  /**
   * Возвращает имя первой своей Custom-конфигурации (замена "AAT-REAL Custom ECM").
   * @returns Имя конфигурации.
   */
  get customConfigName(): string {
    const first = this.caseConfigs[0];
    if (!first) throw new Error('Своя Custom-конфигурация не создана');
    return first.name;
  }

  /**
   * Находит список "ECM CONFIGURATION" шага 4.
   * @returns Локатор блока списка.
   */
  get ecmList(): Locator {
    return this.getConfigurationList('ecm');
  }

  /**
   * Находит прокручиваемый контейнер списка "ECM CONFIGURATION".
   * @returns Локатор контейнера прокрутки.
   */
  get ecmScrollContainer(): Locator {
    return this.ecmList.locator('.list .scrollbar');
  }

  /**
   * Находит все строки списка "ECM CONFIGURATION" ("No configuration" и конфигурации).
   * @returns Локатор строк.
   */
  get ecmListItems(): Locator {
    return this.ecmScrollContainer.locator('.list-item');
  }

  /**
   * Находит строки конфигураций списка "ECM CONFIGURATION" (без "No configuration").
   * @returns Локатор строк конфигураций.
   */
  get ecmConfigItems(): Locator {
    return this.ecmScrollContainer.locator('.list-item._config');
  }

  /**
   * Находит строку "No configuration" списка ECM.
   * @returns Локатор строки.
   */
  get ecmNoConfigItem(): Locator {
    return this.ecmList.locator('[test-id$="_no-config"]');
  }

  /**
   * Находит строку конфигурации списка ECM по точному имени.
   * @param name Имя конфигурации.
   * @returns Локатор строки.
   */
  getEcmConfigItem(name: string): Locator {
    return this.ecmConfigItems.filter({
      has: this.page.locator('.list-item__config-name', { hasText: formatExactText(name) }),
    });
  }

  /**
   * Находит плашку типа конфигурации в строке списка.
   * @param item Строка конфигурации.
   * @returns Локатор плашки типа.
   */
  getTypeBadge(item: Locator): Locator {
    return item.locator('app-badge-config-type app-badge');
  }

  /**
   * Находит кнопку закрытия визарда на видимом шаге.
   * @returns Локатор кнопки X.
   */
  get wizardCloseButton(): Locator {
    return this.activeStep.locator('app-modal-close-button');
  }

  /**
   * Читает конфигурации ECM, доступные технику для Cal ID кейса.
   * @returns Конфигурации модуля ECM.
   */
  async readEcmMapConfigs(): Promise<MapConfig[]> {
    const path = data.api.mapConfigs;
    const configs = await test.step(`Прочитать конфигурации Cal ID [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Конфигурации Cal ID: HTTP ${response.status}`);
        return (await response.json()) as MapConfig[];
      }, path));
    return configs.filter((config) => config.module === 'ECM');
  }

  /**
   * Создаёт свою Custom ECM-конфигурацию для Cal ID кейса визардом "Add configuration".
   * @param name Имя конфигурации с меткой прогона.
   * @returns Идентификатор созданной конфигурации.
   */
  async createCustomEcmConfig(name: string): Promise<number> {
    const wizard = this.configurations;
    await this.openConfigurationList();
    await this.click(wizard.addConfigurationButton);
    await this.waitFor(wizard.wizardTitle);
    for (const suffix of ['type-custom', 'module-ecm']) {
      const radio = wizard.wizardStep.locator(`app-radio[test-id$="_radio_${suffix}"]`);
      await this.click(radio.locator('label'));
      await this.checkClass(radio.locator('.dot'), /\bchecked\b/);
    }
    await this.openNextConfigurationStep();

    const validated = this.startSlowResponseWait(
      data.api.validateCsv,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.validateCsv,
      data.fileTransferTimeoutMs,
    );
    await test.step(`Выбрать файл конфигурации [файл=${data.csv.name}]`, () =>
      wizard.wizardStep.locator('app-file-uploader input[type="file"]').setInputFiles({
        name: data.csv.name,
        mimeType: 'text/csv',
        buffer: Buffer.from(data.csv.text),
      }));
    const validation = await validated();
    await this.checkEqual(validation.ok(), true, 'проверка CSV конфигурации принята стендом');
    await this.openNextConfigurationStep();

    const nameInput = wizard.wizardStep.locator('input[formcontrolname="name"]');
    await this.fill(nameInput, name);
    await this.checkValue(nameInput, name);
    await this.openNextConfigurationStep();

    await this.click(this.configurationCalIdItem.locator('.data-list-item'));
    await this.checkClass(this.configurationCalIdItem, /\bselected\b/);
    await this.openNextConfigurationStep();
    await this.openNextConfigurationStep();

    const created = this.startSlowResponseWait(
      data.api.configurations,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.configurations,
      data.fileTransferTimeoutMs,
    );
    await this.clickSettledButton(this.configurationCreateButton);
    const response = await created();
    await this.checkEqual(response.ok(), true, 'создание конфигурации принято стендом');
    const { id } = (await response.json()) as { id: number };
    await test.step(`Дождаться страницы конфигурации [путь=${data.routes.buildConfigInfo(id)}]`, () =>
      this.page.waitForURL((url) => url.pathname === data.routes.buildConfigInfo(id), {
        timeout: data.listTimeoutMs,
      }));
    return id;
  }

  /**
   * Удаляет конфигурацию на её странице: 3dot → "Delete" → "Delete" в окне подтверждения.
   * @param id Идентификатор конфигурации.
   */
  async deleteConfigById(id: number): Promise<void> {
    const path = `${data.api.configurations}/${id}`;
    const loaded = this.startSlowResponseWait(
      path,
      (response) =>
        response.request().method() === 'GET' && new URL(response.url()).pathname === path,
      data.listTimeoutMs,
    );
    await this.openRoute(data.routes.buildConfigInfo(id));
    await loaded();
    await this.waitFor(this.configurations.visibleSpinner, 'hidden');
    await this.click(this.page.locator('app-context-menu .dropdown-icon').first());
    await this.click(this.getMenuItem(data.options.delete));
    const deleted = this.startSlowResponseWait(
      path,
      (response) =>
        response.request().method() === 'DELETE' && new URL(response.url()).pathname === path,
      ECU_PROFILE_PROPRIETARY.deleteTimeoutMs,
    );
    await this.click(this.getModalButton('app-delete-modal', data.options.delete));
    const response = await deleted();
    await this.checkEqual(response.ok(), true, `конфигурация ${id} удалена`);
  }

  /**
   * Удаляет свои конфигурации кейса этого прогона (имя кейса и метка прогона).
   */
  async deleteOwnConfigs(): Promise<void> {
    if (!this.sessionStarted) return;
    const own = (await this.readEcmMapConfigs()).filter(
      (config) => config.name.startsWith(data.configPrefix) && isRunName(config.name),
    );
    for (const config of own) await this.deleteConfigById(config.id);
    this.caseConfigs.length = 0;
  }

  /**
   * Создаёт свои Custom ECM-конфигурации: минимум одну и столько, чтобы в списке было не меньше
   * data.minListRows строк (список фиксированной высоты переполняется).
   */
  async createCaseConfigs(): Promise<void> {
    const existing = await this.readEcmMapConfigs();
    const rows = data.fixedListRows + existing.length;
    const needed = Math.max(1, data.minListRows - rows);
    for (let index = 1; index <= needed; index += 1) {
      const name = data.buildConfigName(this.attempt, index);
      const id = await this.createCustomEcmConfig(name);
      this.caseConfigs.push({ id, name, module: 'ECM', type: data.customType });
    }
  }

  /**
   * Скачивает ECM-файл F1112C67E.bin профиля "AAT-REAL ECMTCM 1" (поиск по всей папке, не только 15 строк).
   */
  async saveCaseEcmFile(): Promise<void> {
    await this.restoreAccountPasswordMethod();
    const path = data.api.sourceLookup;
    const profiles = await test.step(`Прочитать профили папки Cal ID [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Профили Cal ID: HTTP ${response.status}`);
        return ((await response.json()) as { profiles?: ProfileRecord[] }).profiles ?? [];
      }, path));
    const sourceName = ECU_PROFILE_PROPRIETARY.sourceProfileName;
    const source = profiles.find((profile) => profile.name === sourceName);
    if (!source) throw new Error(`Нет профиля ${sourceName} в PUBLIC ${data.calId}`);
    await this.openRoute(`${data.routes.publicFolder}/profile/${source.id}/files`);
    await this.saveSourceFile('ecm');
  }

  /**
   * Нажимает "Next" видимого шага и дожидается следующего шага; стенд изредка теряет нажатие,
   * поэтому нажатие повторяется до data.nextAttempts раз.
   * @param title Заголовок следующего шага.
   */
  async openNextStepPersistently(title: RegExp): Promise<void> {
    for (let attempt = 1; attempt <= data.nextAttempts; attempt += 1) {
      await this.clickSettledButton(this.getActiveButton('Next'));
      if (await this.waitForStepTitle(title, attempt)) return;
    }
    await this.checkText(this.activeTitle, title);
  }

  /**
   * Дожидается заголовка шага визарда, не прерывая сценарий при тайм-ауте.
   * @param title Заголовок ожидаемого шага.
   * @param attempt Номер нажатия "Next".
   * @returns true, если шаг открылся.
   */
  async waitForStepTitle(title: RegExp, attempt: number): Promise<boolean> {
    const target = this.activeTitle.filter({ hasText: title });
    return test.step(`Дождаться шага [шаг=${title}, попытка=${attempt}]`, async () => {
      try {
        await target.waitFor({ state: 'visible', timeout: data.nextWaitMs });
        return true;
      } catch {
        return false;
      }
    });
  }

  /**
   * Открывает визард "+ New" → "Create ECU Profile" в папке Cal ID и проходит шаги 1–3 до
   * "4. Select configuration" (имя профиля, ECM-файл, "Is this file OEM?" = "No").
   * @param profileName Имя профиля шага 2 с меткой прогона.
   */
  async openConfigurationStep(profileName: string = data.profileName): Promise<void> {
    await this.openFolder('public');
    await this.trackMapConfigs();
    await this.click(this.newButton);
    await this.click(this.createProfileOption);
    await this.waitFor(this.activeTitle);
    await this.waitForMapConfigs();
    await this.openNextStepPersistently(stepTitles.name);
    const nameInput = this.activeStep.locator('input[formcontrolname="name"]');
    await this.fill(nameInput, profileName);
    await this.checkValue(nameInput, profileName);
    await this.openNextStepPersistently(stepTitles.upload);
    await this.selectBinaryFile('ecm');
    await this.click(this.getOemNoRadio('ecm').locator('label'));
    await this.checkClass(this.getOemNoRadio('ecm').locator('.dot'), /\bchecked\b/);
    await this.openNextStepPersistently(stepTitles.configuration);
    await this.waitFor(this.ecmNoConfigItem);
  }

  /**
   * Выполняет Preconditions: вход техником A, уборка своих остатков, свои Custom ECM-конфигурации,
   * ECM-файл и визард на шаге "4. Select configuration".
   */
  async prepareConfigListCase(): Promise<void> {
    await this.logIn();
    this.sessionStarted = true;
    await this.deleteOwnConfigs();
    await this.createCaseConfigs();
    await this.saveCaseEcmFile();
    await this.openConfigurationStep();
  }

  /**
   * Закрывает визард создания профиля кнопкой X без создания профиля, если он открыт.
   */
  async closeCreationWizard(): Promise<void> {
    if (!(await this.wizardCloseButton.count())) return;
    await this.click(this.wizardCloseButton);
    await this.checkElementCount(this.creationWizard.locator('app-modal-wizard-step'), 0);
  }

  /**
   * Выполняет Cleanup: закрывает визард без создания профиля, удаляет свои конфигурации и скачанный файл.
   */
  async cleanUpConfigListCase(): Promise<void> {
    await cleanUpAll([
      () => this.closeCreationWizard(),
      () => this.deleteOwnConfigs(),
      () => this.deleteDownloadedFiles(),
    ]);
  }

  /**
   * Читает высоту содержимого, видимую высоту и позицию прокрутки списка ECM.
   * @returns Метрики прокрутки.
   */
  async readScrollMetrics(): Promise<ScrollMetrics> {
    const container = this.ecmScrollContainer;
    return test.step(`Прочитать метрики прокрутки [локатор=${container}]`, () =>
      container.evaluate((element) => ({
        scrollHeight: element.scrollHeight,
        clientHeight: element.clientHeight,
        scrollTop: element.scrollTop,
      })));
  }

  /**
   * Прокручивает список ECM колесом мыши над ним до нижнего края.
   * @param distance Расстояние прокрутки в пикселях.
   */
  async scrollEcmListDown(distance: number): Promise<void> {
    const container = this.ecmScrollContainer;
    await this.hover(container);
    await test.step(`Прокрутить список колесом мыши [локатор=${container}, пикселей=${distance}]`, async () => {
      await this.page.mouse.wheel(0, distance);
      const handle = await container.elementHandle();
      await this.page.waitForFunction(
        (element) =>
          !!element && element.scrollTop + element.clientHeight >= element.scrollHeight - 1,
        handle,
        { timeout: data.nextWaitMs },
      );
    });
  }

  /**
   * Проверяет, попадает ли элемент в видимую область (с учётом обрезки контейнером прокрутки).
   * @param locator Проверяемый элемент.
   * @param visible true — элемент должен быть виден, false — скрыт за границей.
   * @param expectedResult Текст пункта ожидаемого результата.
   */
  async checkInViewport(
    locator: Locator,
    visible: boolean,
    expectedResult?: string,
  ): Promise<void> {
    await this.verify(
      `Проверить видимость элемента в области списка [локатор=${locator}, виден=${visible}]`,
      () => (visible ? expect(locator).toBeInViewport() : expect(locator).not.toBeInViewport()),
      expectedResult,
    );
  }

  /**
   * Сценарий AA-900411-001: список "ECM CONFIGURATION" содержит "No configuration", Default-, Extended- и
   * Custom-конфигурации с именами (1.1, 1.2) и прокручивается по вертикали к скрытым конфигурациям (2.1).
   * @param fixtures Визард на шаге "4. Select configuration" и текст последнего пункта.
   */
  static async checkConfigListScroll({
    configListScrollPage: page,
    expectedResult,
  }: ConfigListScrollFixtures): Promise<void> {
    // Шаг 1: просмотреть список "ECM CONFIGURATION".
    await page.checkText(
      page.ecmNoConfigItem,
      formatExactText(data.noConfiguration),
      data.expected.noConfiguration,
    );
    const expectedConfigs = [
      { ...data.defaultConfig, expected: data.expected.defaultConfig },
      { ...data.extendedConfig, expected: data.expected.extendedConfig },
      { name: page.customConfigName, type: data.customType, expected: data.expected.customConfig },
    ];
    for (const config of expectedConfigs) {
      const item = page.getEcmConfigItem(config.name);
      await page.checkElementCount(item, 1, config.expected);
      await page.checkText(page.getTypeBadge(item), formatExactText(config.type), config.expected);
    }

    // 1.2: у каждой конфигурации списка отображается непустое имя.
    const count = await page.ecmConfigItems.count();
    await page.checkMinimum(
      count,
      expectedConfigs.length,
      'конфигураций в списке',
      data.expected.names,
    );
    for (let index = 0; index < count; index += 1)
      await page.checkText(
        page.ecmConfigItems.nth(index).locator('.list-item__config-name'),
        /\S/,
        data.expected.names,
      );
    for (const config of page.caseConfigs)
      await page.checkText(
        page.getEcmConfigItem(config.name).locator('.list-item__config-name'),
        formatExactText(config.name),
        data.expected.names,
      );

    // Шаг 2: прокрутить переполненный список по вертикали.
    const before = await page.readScrollMetrics();
    await page.checkBelow(
      before.clientHeight,
      before.scrollHeight,
      'видимая высота списка меньше высоты содержимого',
      data.expected.scrollbar,
    );
    const lastItem = page.ecmListItems.last();
    await page.checkInViewport(lastItem, false, data.expected.hiddenBefore);
    await page.scrollEcmListDown(before.scrollHeight);
    const after = await page.readScrollMetrics();
    await page.checkMinimum(after.scrollTop, 1, 'позиция прокрутки списка', data.expected.scrolled);
    await page.checkInViewport(lastItem, true, expectedResult);
  }
}
