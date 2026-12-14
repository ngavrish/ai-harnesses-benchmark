import { test, type Locator, type Page } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_SINGLE_PROPRIETARY as data } from '../testdata/ecuProfileSingleProprietary.w7.js';
import { EcuProfileOemCorrectionsPage } from './EcuProfileOemCorrectionsPage.w7-1.js';

type SingleProprietaryFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileSingleProprietaryFixtures.w7.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение подписи поля INFO с необязательным двоеточием.
 * @param label Подпись поля.
 * @returns Регулярное выражение подписи.
 */
function formatPairKey(label: string): RegExp {
  return new RegExp(`^\\s*${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:?\\s*$`);
}

/**
 * Визард "Add ECU Profile" с одним не-OEM ECM-файлом, вкладка INFO созданного профиля
 * и подготовка кейса AA-900429-001 (шаг "4. Select configuration").
 * Все данные берутся с экрана: профиль-источник ищется прокруткой папки, id созданного профиля —
 * из ответа стенда на "Create", отправленного самим приложением.
 */
export class EcuProfileSingleProprietaryPage extends EcuProfileOemCorrectionsPage {
  /** Вход выполнен: без него уборка на стенде невозможна. */
  private caseSessionReady = false;

  /** Id профиля, созданного этим прогоном. */
  private createdProfileId: number | undefined;

  /**
   * Находит Default-конфигурацию списка "ECM CONFIGURATION" шага "4. Select configuration".
   * @returns Локатор пункта; выбранный пункт получает класс check.
   */
  get ecmDefaultConfiguration(): Locator {
    return this.activeStep
      .locator('app-ecu-profile-map-configs .config')
      .filter({ has: this.page.locator('.head app-badge', { hasText: data.ecmBadge }) })
      .locator('[test-id$="_default-config"]');
  }

  /**
   * Находит иконку галочки Default-конфигурации списка "ECM CONFIGURATION".
   * @returns Локатор иконки выбранного пункта.
   */
  get ecmDefaultCheckIcon(): Locator {
    return this.ecmDefaultConfiguration.locator('img.check-icon');
  }

  /**
   * Находит чекбокс "Open in Editor" шага "6. Create as".
   * @returns Локатор чекбокса.
   */
  get openInEditorBox(): Locator {
    return this.activeStep.locator('app-check-box[test-id$="_open-in-editor"]');
  }

  /**
   * Находит строки поля "Profile type" вкладки INFO.
   * @returns Локатор строк типа профиля.
   */
  get profileTypeRows(): Locator {
    return this.getInfoPair(data.info.profileType).locator('.type-row');
  }

  /**
   * Находит кнопку 3dot на вкладке INFO профиля.
   * @returns Локатор иконки меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-icon');
  }

  /**
   * Находит кнопку "Delete" окна "DELETE 1 ITEM".
   * @returns Локатор кнопки подтверждения удаления.
   */
  get deleteModalButton(): Locator {
    return this.page
      .locator('app-delete-ecu-item-modal app-button')
      .filter({ hasText: data.options.delete });
  }

  /**
   * Находит поле вкладки INFO профиля по подписи.
   * @param label Подпись поля.
   * @returns Локатор пары подпись–значение.
   */
  getInfoPair(label: string): Locator {
    return this.page.locator('app-pair').filter({
      has: this.page.locator('app-pair-key', { hasText: formatPairKey(label) }),
    });
  }

  /**
   * Находит значение поля типа конфигурации вкладки INFO.
   * @param label Подпись поля: "ECM configuration type".
   * @returns Локатор текста значения.
   */
  getConfigurationType(label: string): Locator {
    return this.getInfoPair(label).locator('app-pair-text-content');
  }

  /**
   * Находит опцию дропдауна меню 3dot вкладки INFO.
   * @param text Текст опции.
   * @returns Локатор пункта меню.
   */
  getProfileMenuOption(text: RegExp): Locator {
    return this.page
      .locator('app-ecu-profile-context-menu app-context-menu-item')
      .filter({ hasText: text });
  }

  /**
   * Нажимает app-button после задержки, в течение которой клик по только что показанной кнопке теряется.
   * @param locator Кнопка.
   */
  async clickSettledButton(locator: Locator): Promise<void> {
    await this.waitFor(locator);
    const shownAt = await this.page.evaluate(() => performance.now());
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction(({ start, ms }) => performance.now() - start >= ms, {
        start: shownAt,
        ms: data.buttonClickDelayMs,
      });
    });
    await this.click(locator);
  }

  /**
   * Нажимает кнопку видимого шага визарда и дожидается заголовка следующего шага.
   * @param text Текст кнопки.
   * @param title Заголовок следующего шага.
   */
  async openNextWizardStep(text: string, title: RegExp): Promise<void> {
    await this.clickSettledButton(this.getActiveButton(text));
    await this.checkText(this.activeTitle, title);
  }

  /**
   * Находит "AAT-REAL ECMTCM 1" прокруткой папки Cal ID на вкладке PUBLIC и скачивает его ECM-файл
   * со вкладки "BINARIES & CONFIGURATIONS".
   */
  async saveEcmFile(): Promise<void> {
    await this.restoreAccountPasswordMethod();
    await this.openFolderAtRow(this.sourceRowsByName);
    const id = await this.readRowProfileId(this.sourceRowsByName.first());
    await this.openRoute(`${data.routes.publicFolder}/profile/${id}/files`);
    await this.saveSourceFile('ecm');
  }

  /**
   * Открывает визард, вводит имя профиля, загружает только ECM-файл с "No" в "Is this file OEM?"
   * и переходит на шаг "4. Select configuration".
   */
  async openConfigurationStep(): Promise<void> {
    // Шаг 1 визарда игнорирует "Next", пока приложение не дочитало конфигурации карт Cal ID.
    const mapConfigs = this.startAppResponseWait(
      data.api.mapConfigs,
      undefined,
      data.fileTransferTimeoutMs,
    );
    await this.openRoute(data.routes.publicRoot);
    await this.checkText(this.activeProfileTab, data.publicTab);
    await this.hover(this.calIdRow);
    await this.click(this.addProfileButton);
    await this.checkText(this.activeTitle, data.reviewTitle);
    const configs = await mapConfigs();
    await test.step(`Дождаться загрузки конфигураций [путь=${data.api.mapConfigs}]`, () =>
      configs.finished());
    await this.openNextWizardStep('Next', data.stepTitles.name);

    const nameInput = this.activeStep.locator('input[formcontrolname="name"]');
    await this.fill(nameInput, data.profileName);
    await this.checkValue(nameInput, data.profileName);
    await this.openNextWizardStep('Next', data.stepTitles.upload);

    await this.selectBinaryFile('ecm');
    await this.click(this.getOemRadio('ecm', 'no').locator('label'));
    await this.checkClass(this.getOemRadio('ecm', 'no').locator('.dot'), /\bchecked\b/);
    await this.openNextWizardStep('Next', data.stepTitles.configuration);
    await this.waitFor(this.ecmDefaultConfiguration);
  }

  /**
   * Нажимает "Create" и запоминает id созданного профиля из ответа стенда на запрос приложения.
   * @returns Идентификатор созданного профиля.
   */
  async createProfile(): Promise<number> {
    const created = this.startAppResponseWait(
      data.api.createProfile,
      'POST',
      data.fileTransferTimeoutMs,
    );
    await this.clickSettledButton(this.getActiveButton('Create'));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'создание профиля принято стендом');
    const { id } = (await response.json()) as { id: number };
    this.createdProfileId = id;
    return id;
  }

  /**
   * Удаляет свой профиль по id с его вкладки INFO: 3dot → "Delete" → "Delete". Профиль ищется на вкладках
   * PUBLIC и DRAFT; если его нет ни там, ни там, ничего не делает.
   * @param page Страница сессии владельца.
   * @param id Идентификатор профиля, созданного тестом.
   */
  async deleteOwnProfileById(page: Page, id: number): Promise<void> {
    const menuButton = page.locator('app-ecu-profile-context-menu .dropdown-icon').first();
    for (const folder of ['public', 'draft'] as const) {
      const route = folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder;
      const path = `${route}/profile/${id}/info`;
      await test.step(`Открыть вкладку INFO своего профиля [путь=${path}]`, () =>
        page.goto(new URL(path, page.url()).href, { timeout: data.appLoadTimeoutMs }));
      const isFound = await Promise.race([
        menuButton.waitFor({ timeout: data.appLoadTimeoutMs }).then(() => true),
        page.waitForURL(/\/wp\/notFound/, { timeout: data.appLoadTimeoutMs }).then(() => false),
      ]).catch(() => false);
      if (!isFound) continue;
      await this.click(menuButton);
      await this.click(this.getProfileMenuOption(data.options.delete));
      const deleted = this.startAppResponseWait(
        data.api.deleteItems,
        'DELETE',
        data.appLoadTimeoutMs,
      );
      await this.click(this.deleteModalButton);
      const response = await deleted();
      if (!response.ok()) throw new Error(`Удаление профиля ${id}: HTTP ${response.status()}`);
      return;
    }
  }

  /**
   * Удаляет профиль, созданный этим прогоном, по его id; если профиль не создан, ничего не делает.
   */
  async deleteCreatedProfile(): Promise<void> {
    if (!this.caseSessionReady || this.page.isClosed()) return;
    const id = this.createdProfileId;
    if (id === undefined) return;
    await this.deleteOwnProfileById(this.page, id);
    this.createdProfileId = undefined;
  }

  /**
   * Закрывает дропдаун меню 3dot вкладки INFO повторным нажатием на 3dot, если меню открыто.
   */
  async closeProfileMenu(): Promise<void> {
    if (!this.caseSessionReady || this.page.isClosed()) return;
    const option = this.getProfileMenuOption(data.options.delete);
    if (!(await option.isVisible())) return;
    await this.click(this.profileMenuButton);
    await this.waitFor(option, 'hidden');
  }

  /**
   * Выполняет Preconditions: вход техником A, скачивание ECM-файла,
   * визард на шаге "4. Select configuration" с одним не-OEM ECM-файлом.
   */
  async prepareSingleProprietaryCase(): Promise<void> {
    await this.logIn();
    this.caseSessionReady = true;
    await this.saveEcmFile();
    await this.openConfigurationStep();
  }

  /**
   * Выполняет Cleanup: закрывает меню 3dot, удаляет созданный профиль и скачанный файл.
   */
  async cleanUpSingleProprietaryCase(): Promise<void> {
    await cleanUpAll([
      () => this.closeProfileMenu(),
      () => this.deleteCreatedProfile(),
      () => this.deleteDownloadedFiles(),
    ]);
  }

  /**
   * Сценарий AA-900429-001: профиль из одного не-OEM ECM-модуля с Default-конфигурацией открывается
   * на INFO с одной строкой "Proprietary" + ECM, типом "Default" и опцией "Open in Editor" в 3dot.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkSingleProprietaryProfile({
    singleProprietaryPage: page,
    expectedResult,
  }: SingleProprietaryFixtures): Promise<void> {
    const { expected, info } = data;

    // Шаг 1: Default-конфигурация в "ECM CONFIGURATION".
    await page.click(page.ecmDefaultConfiguration);
    await page.checkClass(page.ecmDefaultConfiguration, /\bcheck\b/, expected.defaultChecked);
    await page.checkVisibility(page.ecmDefaultCheckIcon, expected.defaultChecked);

    // Шаги 2–3: Next до "5. Add details" и Next.
    await page.openNextWizardStep('Next', data.stepTitles.details);
    await page.openNextWizardStep('Next', data.stepTitles.createAs);

    // Шаг 4: выключить "Open in Editor"; иконка рисуется позже заголовка шага.
    await page.waitFor(page.openInEditorBox.locator('.icon'));
    if (await page.openInEditorBox.locator('.icon.checked').count())
      await page.click(page.openInEditorBox);
    await page.checkElementCount(page.openInEditorBox.locator('.icon.checked'), 0);

    // Шаг 5: Create.
    const id = await page.createProfile();

    // 5.1: INFO созданного профиля в текущей вкладке.
    await page.checkUrl(page.page, data.routes.infoPage, {}, expected.infoOpened);
    const openedId = Number(data.routes.infoPage.exec(page.page.url())?.[2]);
    await page.checkEqual(openedId, id, 'открыт созданный профиль', expected.infoOpened);
    await page.checkEqual(
      page.page.context().pages().length,
      1,
      'профиль открыт в текущей вкладке',
      expected.infoOpened,
    );
    await page.checkText(page.activeProfileTab, info.tab, expected.infoOpened);

    // 5.2: одна строка "Proprietary" с плашкой ECM.
    await page.checkElementCount(page.profileTypeRows, 1, expected.profileType);
    await page.checkText(
      page.profileTypeRows.locator('app-ecu-profile-type'),
      info.proprietary,
      expected.profileType,
    );
    await page.checkElementCount(
      page.profileTypeRows.locator('app-badge'),
      1,
      expected.profileType,
    );
    await page.checkText(
      page.profileTypeRows.locator('app-badge'),
      info.ecmBadge,
      expected.profileType,
    );

    // 5.3: тип ECM-конфигурации.
    await page.checkText(
      page.getConfigurationType(info.ecmConfigurationType),
      info.ecmConfiguration,
      expected.configurationType,
    );

    // Шаг 6: 3dot на вкладке INFO.
    await page.click(page.profileMenuButton);
    await page.checkVisibility(
      page.getProfileMenuOption(data.options.openInEditor),
      expectedResult,
    );
  }
}
