import { test, type Locator } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { cleanUpAll } from '../testdata/cleanup.js';
import {
  ECU_PROFILE_CONFIG_LISTS as data,
  type Module,
  type SourceFileKey,
  type WizardCase,
  type WizardUpload,
} from '../testdata/ecuProfileConfigLists.js';
import { EcuProfileMixedOemPage } from './EcuProfileMixedOemPage.js';

type ConfigListsFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileConfigListsFixtures.js').test>[2]
>[0];

type ProfileListBody = { profiles?: Array<{ id: number; name: string }> };

type MapConfigsWindow = { aa900425MapConfigs?: Promise<boolean> };

/**
 * Вкладка браузера с визардом создания ECU-профиля кейса AA-900425-001 (шаги 3–4) и подготовка кейса:
 * вход техником A, скачивание BIN-файлов, пять визардов A–E в отдельных вкладках.
 */
export class EcuProfileConfigListsPage extends EcuProfileMixedOemPage {
  /** Вкладки визардов кейса по букве визарда; вкладка A — эта страница. */
  readonly wizardTabs = new Map<string, EcuProfileConfigListsPage>();

  /** Скачанные файлы кейса в памяти: передаются во все вкладки. */
  private readonly caseFiles = new Map<SourceFileKey, Buffer>();

  /** Открытый визард этой вкладки: закрывается в Cleanup. */
  private wizardOpened = false;

  /**
   * Находит кнопку "Add ECU Profile" строки Cal ID в таблице PUBLIC.
   * @param calId Cal ID строки.
   * @returns Локатор кнопки.
   */
  getAddButton(calId: string): Locator {
    return this.page.locator(`app-button[test-id="add-button_${calId}"]`);
  }

  /**
   * Находит кнопку "New" папки Cal ID.
   * @returns Локатор кнопки.
   */
  get folderNewButton(): Locator {
    return this.page.locator('app-ecu-profiles-add-button').filter({ hasText: data.newButtonText });
  }

  /**
   * Находит пункт "Create ECU Profile" дропдауна кнопки "New".
   * @returns Локатор пункта.
   */
  get createProfileItem(): Locator {
    return this.page.getByText(data.createProfileOption, { exact: true });
  }

  /**
   * Находит кнопку закрытия активного шага визарда.
   * @returns Локатор кнопки закрытия.
   */
  get wizardCloseButton(): Locator {
    return this.activeStep.locator('app-modal-close-button');
  }

  /**
   * Находит списки конфигураций шага 4 с заголовком модуля ("ECM Configurations"/"TCM Configurations").
   * @param kind Модуль.
   * @returns Локатор заголовка списка.
   */
  getListTitle(kind: Module): Locator {
    return this.configurationLists
      .locator('.head .title')
      .filter({ hasText: data.listTitles[kind] });
  }

  /**
   * Читает id профиля в корне PUBLIC Cal ID через API стенда в сессии техника.
   * @param calId Cal ID профиля.
   * @param name Имя профиля.
   * @returns Идентификатор профиля.
   */
  async readSourceProfileId(calId: string, name: string): Promise<number> {
    const path = `${data.api.publicFolder}${calId}?owner=3&source=3&take=100&skip=0`;
    const body = await test.step(`Прочитать список профилей [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Список профилей: HTTP ${response.status}`);
        return (await response.json()) as ProfileListBody;
      }, path));
    const profile = body.profiles?.find((item) => item.name === name);
    if (!profile) throw new Error(`Нет профиля ${name} в PUBLIC ${calId}`);
    return profile.id;
  }

  /**
   * Скачивает файл кейса ссылкой "Download" вкладки "BINARIES & CONFIGURATIONS" с паролем {{TEST_PASSWORD}}.
   * @param key Файл кейса.
   */
  async saveCaseFile(key: SourceFileKey): Promise<void> {
    const source = data.sources[key];
    const id = await this.readSourceProfileId(source.calId, source.profileName);
    await this.openRoute(`${data.routes.publicFolder}${source.calId}/profile/${id}/files`);
    const block = this.page.locator('app-panel-body').filter({
      has: this.page.locator('app-panel-header', { hasText: source.block }),
    });
    await this.waitForSlowElement(block.locator('.download-link'), 'ссылка Download');
    await this.click(block.locator('.download-link'));
    await this.fill(this.modalPasswordInput, data.testPassword, { sensitive: true });
    const download = await this.confirmDownload(
      data.api.passwordSecret,
      data.fileTransferTimeoutMs,
    );
    await this.waitFor(this.modalPasswordInput, 'hidden');
    await this.checkPattern(
      download.suggestedFilename(),
      new RegExp(`${source.name.replace('.', '\\.')}$`),
      `имя скачанного файла ${source.name}`,
    );
    const buffer = await test.step(`Прочитать скачанный файл [файл=${source.name}]`, async () =>
      readFile(await download.path()));
    this.caseFiles.set(key, buffer);
  }

  /**
   * Скачивает ECM- и TCM-файлы "AAT-REAL ECMTCM 1" и ECM-файл "AAT-REAL RAM 4MB".
   */
  async saveCaseFiles(): Promise<void> {
    await this.restoreAccountPasswordMethod();
    for (const key of Object.keys(data.sources) as SourceFileKey[]) await this.saveCaseFile(key);
  }

  /**
   * Подключает в странице ожидание полной загрузки конфигураций Cal ID: шаг 1 игнорирует "Next" до неё.
   * @param calId Cal ID визарда.
   */
  async trackCalIdConfigs(calId: string): Promise<void> {
    const path = `/api/calIds/${calId}/myEcuMapConfigs`;
    await test.step(`Выполнить отслеживание загрузки конфигураций [путь=${path}]`, () =>
      this.page.evaluate((resource) => {
        (window as MapConfigsWindow).aa900425MapConfigs = new Promise<boolean>((resolve) => {
          new PerformanceObserver((list, observer) => {
            if (list.getEntries().some((entry) => entry.name.includes(resource))) {
              observer.disconnect();
              resolve(true);
            }
          }).observe({ type: 'resource', buffered: true });
        });
      }, path));
  }

  /**
   * Дожидается, пока страница прочитает конфигурации Cal ID.
   * @param calId Cal ID визарда.
   */
  async waitForCalIdConfigs(calId: string): Promise<void> {
    await test.step(`Дождаться загрузки конфигураций [CalId=${calId}]`, () =>
      this.page.evaluate(() => (window as MapConfigsWindow).aa900425MapConfigs));
  }

  /**
   * Открывает визард создания ECU-профиля Cal ID: "Add ECU Profile" строки таблицы PUBLIC или
   * "New" → "Create ECU Profile" папки Cal ID.
   * @param wizard Визард кейса.
   */
  async openCreationWizardFor(wizard: WizardCase): Promise<void> {
    const apiPath = wizard.fromFolder
      ? `${data.api.publicFolder}${wizard.calId}`
      : data.api.publicRoot;
    const listed = this.startSlowResponseWait(
      apiPath,
      (response) => new URL(response.url()).pathname === apiPath && response.ok(),
      data.fileTransferTimeoutMs,
    );
    await this.openRoute(
      wizard.fromFolder ? `${data.routes.publicFolder}${wizard.calId}` : data.routes.publicRoot,
    );
    await listed();
    const opener = wizard.fromFolder ? this.folderNewButton : this.getAddButton(wizard.calId);
    await this.waitForSlowElement(opener, 'кнопка открытия визарда');
    await this.trackCalIdConfigs(wizard.calId);
    // Клик по только что перерисованной кнопке стенд иногда теряет: визард не открывается — клик повторяется.
    for (let attempt = 1; attempt <= data.openWizardAttempts; attempt += 1) {
      await this.clickSettledButton(opener);
      if (wizard.fromFolder) await this.click(this.createProfileItem);
      if (await this.waitForWizardShown(attempt)) break;
    }
    await this.waitFor(this.activeTitle);
    this.wizardOpened = true;
  }

  /**
   * Дожидается элемента после перехода: приложение стенда иногда загружается дольше тайм-аута метода.
   * @param locator Элемент страницы.
   * @param name Название элемента для отчёта.
   */
  async waitForSlowElement(locator: Locator, name: string): Promise<void> {
    await test.step(`Дождаться загрузки страницы [элемент=${name}]`, () =>
      locator.waitFor({ state: 'visible', timeout: data.listTimeoutMs }));
  }

  /**
   * Дожидается появления визарда создания профиля после клика.
   * @param attempt Номер попытки открытия.
   * @returns true, если визард открылся.
   */
  async waitForWizardShown(attempt: number): Promise<boolean> {
    return test.step(`Дождаться открытия визарда [попытка=${attempt}]`, async () => {
      try {
        await this.activeTitle.waitFor({ state: 'visible', timeout: data.wizardOpenTimeoutMs });
        return true;
      } catch {
        return false;
      }
    });
  }

  /**
   * Выбирает скачанный файл в блоке модуля и отвечает на "Is this file OEM?".
   * @param upload Модуль, файл и ответ OEM.
   */
  async selectCaseFile(upload: WizardUpload): Promise<void> {
    const buffer = this.caseFiles.get(upload.file);
    const name = data.sources[upload.file].name;
    if (!buffer) throw new Error(`Файл ${name} не скачан`);
    const validated = this.startSlowResponseWait(
      `${data.validatePath}`,
      (response) =>
        response.request().method() === 'POST' &&
        data.validatePath.test(new URL(response.url()).pathname),
      data.fileTransferTimeoutMs,
    );
    const input = this.getUploadBlock(upload.module).locator('input[type="file"]');
    await test.step(`Выбрать файл [модуль=${upload.module}, файл=${name}]`, async () => {
      await input.setInputFiles({ name, mimeType: 'application/octet-stream', buffer });
    });
    const response = await validated();
    await this.checkEqual(response.ok(), true, `проверка файла ${name} принята стендом`);
    const radio = this.getOemRadio(upload.module, upload.oem);
    await this.waitFor(radio);
    await this.click(radio.locator('label'));
    await this.checkClass(radio.locator('.dot'), /\bchecked\b/);
  }

  /**
   * Открывает визард, вводит имя на шаге 2 и загружает файлы визарда на шаге "3. Upload binary files".
   * @param wizard Визард кейса.
   */
  async prepareWizard(wizard: WizardCase): Promise<void> {
    await this.openCreationWizardFor(wizard);
    await this.waitForCalIdConfigs(wizard.calId);
    await this.clickSettledButton(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.stepTitles.name);
    const nameInput = this.activeStep.locator('input[formcontrolname="name"]');
    const name = data.createProfileName(wizard.key);
    await this.fill(nameInput, name);
    await this.checkValue(nameInput, name);
    await this.clickSettledButton(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.stepTitles.upload);
    for (const upload of wizard.uploads) await this.selectCaseFile(upload);
  }

  /**
   * Закрывает визард вкладки крестиком без создания профиля.
   */
  async closeCaseWizard(): Promise<void> {
    if (!this.wizardOpened || this.page.isClosed()) return;
    await this.click(this.wizardCloseButton);
    await this.waitFor(this.activeTitle, 'hidden');
    this.wizardOpened = false;
  }

  /**
   * Выполняет Preconditions: вход, скачанные файлы, пять визардов A–E в отдельных вкладках на шаге 3.
   */
  async prepareConfigListsCase(): Promise<void> {
    await this.logIn();
    await this.saveCaseFiles();
    for (const wizard of data.wizards) {
      const tab =
        wizard.key === 'A'
          ? this
          : new EcuProfileConfigListsPage(await this.page.context().newPage());
      this.wizardTabs.set(wizard.key, tab);
      for (const [key, buffer] of this.caseFiles) tab.caseFiles.set(key, buffer);
      await tab.page.bringToFront();
      await tab.prepareWizard(wizard);
    }
    await this.page.bringToFront();
  }

  /**
   * Выполняет Cleanup: закрывает пять визардов без создания профилей и вкладки, удаляет скачанные файлы.
   */
  async cleanUpConfigListsCase(): Promise<void> {
    const tabs = [...this.wizardTabs.values()];
    await cleanUpAll([
      ...tabs.map((tab) => () => tab.closeCaseWizard()),
      ...tabs.filter((tab) => tab !== this).map((tab) => () => tab.page.close()),
      () => this.deleteDownloadedFiles(),
    ]);
  }

  /**
   * Находит визард кейса по букве в данных кейса.
   * @param key Буква визарда.
   * @returns Визард кейса.
   */
  findWizard(key: string): WizardCase {
    const wizard = data.wizards.find((item) => item.key === key);
    if (!wizard) throw new Error(`Нет визарда ${key} в данных кейса`);
    return wizard;
  }

  /**
   * Возвращает вкладку визарда по букве.
   * @param key Буква визарда.
   * @returns Страница вкладки.
   */
  getWizardTab(key: string): EcuProfileConfigListsPage {
    const tab = this.wizardTabs.get(key);
    if (!tab) throw new Error(`Нет вкладки визарда ${key}`);
    return tab;
  }

  /**
   * Переходит на вкладку визарда и нажимает "Next" на шаге "3. Upload binary files".
   * @param wizard Визард кейса.
   */
  async openConfigurationStep(wizard: WizardCase): Promise<void> {
    await test.step(`Открыть вкладку визарда [визард=${wizard.key}]`, () =>
      this.page.bringToFront());
    await this.checkText(this.activeTitle, data.stepTitles.upload);
    await this.clickSettledButton(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.stepTitles.configuration);
  }

  /**
   * Проверяет набор списков шага 4: ожидаемые списки видны с заголовком, остальных нет.
   * @param wizard Визард кейса.
   */
  async checkWizardLists(wizard: WizardCase): Promise<void> {
    for (const kind of data.modules) {
      if (wizard.lists.includes(kind)) {
        await this.checkVisibility(this.getConfigurationList(kind), wizard.expected);
        await this.checkText(this.getListTitle(kind), data.listTitles[kind], wizard.expected);
      } else {
        await this.checkElementCount(this.getConfigurationList(kind), 0, wizard.expected);
        await this.checkElementCount(this.getListTitle(kind), 0, wizard.expected);
      }
    }
  }

  /**
   * Сценарий AA-900425-001: в визардах A–E "Next" открывает шаг "4. Select configuration" с набором списков
   * конфигураций по FileUploadType, загруженным файлам и ответу OEM.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkConfigurationLists({
    configListsPage: page,
    expectedResult,
  }: ConfigListsFixtures): Promise<void> {
    const wizardA = page.findWizard('A');
    const wizardB = page.findWizard('B');
    const wizardC = page.findWizard('C');
    const wizardD = page.findWizard('D');
    const wizardE = page.findWizard('E');

    // Шаг 1: Next в визарде A; 1.1: ECM и TCM.
    const tabA = page.getWizardTab(wizardA.key);
    await tabA.openConfigurationStep(wizardA);
    await tabA.checkWizardLists(wizardA);
    await tabA.checkElementCount(tabA.configurationLists, 2, wizardA.expected);

    // Шаги 2–3: вкладка B, Next; 3.1: только ECM.
    const tabB = page.getWizardTab(wizardB.key);
    await tabB.openConfigurationStep(wizardB);
    await tabB.checkWizardLists(wizardB);
    await tabB.checkElementCount(tabB.configurationLists, 1, wizardB.expected);

    // Шаги 4–5: вкладка C, Next; 5.1: только TCM.
    const tabC = page.getWizardTab(wizardC.key);
    await tabC.openConfigurationStep(wizardC);
    await tabC.checkWizardLists(wizardC);
    await tabC.checkElementCount(tabC.configurationLists, 1, wizardC.expected);

    // Шаги 6–7: вкладка D, Next; 7.1: ECM есть, TCM (OEM "Yes") нет.
    const tabD = page.getWizardTab(wizardD.key);
    await tabD.openConfigurationStep(wizardD);
    await tabD.checkWizardLists(wizardD);
    await tabD.checkElementCount(tabD.configurationLists, 1, wizardD.expected);

    // Шаги 8–9: вкладка E (FileUploadType = 1), Next; 9.1: ECM и TCM.
    const tabE = page.getWizardTab(wizardE.key);
    await tabE.openConfigurationStep(wizardE);
    await tabE.checkWizardLists(wizardE);
    await tabE.checkElementCount(tabE.configurationLists, 2, expectedResult);
  }
}
