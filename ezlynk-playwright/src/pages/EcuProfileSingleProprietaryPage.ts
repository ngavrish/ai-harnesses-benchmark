import { test, type Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_SINGLE_PROPRIETARY as data } from '../testdata/ecuProfileSingleProprietary.js';
import { EcuProfileOemCorrectionsPage } from './EcuProfileOemCorrectionsPage.js';

type SingleProprietaryFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileSingleProprietaryFixtures.js').test>[2]
>[0];

type ProfileFolder = keyof typeof data.api.folderLists;

type CaseProfile = { folder: ProfileFolder; id: number };

type ProfileListBody = { profiles?: Array<{ id: number; name: string }> };

/**
 * Визард "Add ECU Profile" с одним не-OEM ECM-файлом, вкладка INFO созданного профиля
 * и подготовка кейса AA-900429-001 (шаг "4. Select configuration").
 */
export class EcuProfileSingleProprietaryPage extends EcuProfileOemCorrectionsPage {
  /** Вход выполнен: без него уборка на стенде невозможна. */
  private caseSessionReady = false;

  /**
   * Находит иконку галочки Default-конфигурации списка "ECM CONFIGURATION".
   * @returns Локатор иконки выбранного пункта.
   */
  get ecmDefaultCheckIcon(): Locator {
    return this.ecmDefaultConfiguration.locator('img.check-icon');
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
   * Читает профили кейса этого прогона в PUBLIC и DRAFT корня Cal ID через API стенда.
   * @returns Папка и id каждого профиля с именем кейса.
   */
  async readCaseProfiles(): Promise<CaseProfile[]> {
    const found: CaseProfile[] = [];
    for (const folder of ['public', 'draft'] as const) {
      const path = data.api.folderLists[folder];
      const body = await test.step(`Прочитать профили корня Cal ID [путь=${path}]`, () =>
        this.page.evaluate(async (url) => {
          const response = await fetch(url);
          if (!response.ok) throw new Error(`Список профилей: HTTP ${response.status}`);
          return (await response.json()) as ProfileListBody;
        }, path));
      for (const profile of body.profiles ?? [])
        if (profile.name === data.profileName) found.push({ folder, id: profile.id });
    }
    return found;
  }

  /**
   * Удаляет профили кейса этого прогона через 3dot → "Delete" на вкладке INFO.
   */
  async deleteCaseProfiles(): Promise<void> {
    if (!this.caseSessionReady) return;
    for (const profile of await this.readCaseProfiles())
      await this.deleteProfileFromInfo(profile.folder, profile.id);
    const remaining = await this.readCaseProfiles();
    await this.checkEqual(remaining.length, 0, 'профилей кейса после удаления');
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
   * Нажимает кнопку видимого шага визарда и дожидается заголовка следующего шага.
   * @param text Текст кнопки.
   * @param title Заголовок следующего шага.
   */
  async openNextWizardStep(text: string, title: RegExp): Promise<void> {
    await this.clickSettledButton(this.getActiveButton(text));
    await this.checkText(this.activeTitle, title);
  }

  /**
   * Открывает визард, вводит имя профиля, загружает только ECM-файл с "No" в "Is this file OEM?"
   * и переходит на шаг "4. Select configuration".
   */
  async openConfigurationStep(): Promise<void> {
    await this.openPublicCalIdTable();
    await this.trackMapConfigs();
    await this.click(this.addProfileButton);
    await this.waitFor(this.activeTitle);
    await this.waitForMapConfigs();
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
   * Выполняет Preconditions: вход техником A, уборка остатков, скачивание ECM-файла,
   * визард на шаге "4. Select configuration" с одним не-OEM ECM-файлом.
   */
  async prepareSingleProprietaryCase(): Promise<void> {
    await this.logIn();
    this.caseSessionReady = true;
    await this.deleteCaseProfiles();
    await this.restoreAccountPasswordMethod();
    await this.openRoute(`/wp/ecuProfile/list/public/${data.calId}`);
    const sourceId = await this.findSourceProfileId();
    await this.openRoute(`/wp/ecuProfile/list/public/${data.calId}/profile/${sourceId}/files`);
    await this.saveSourceFile('ecm');
    await this.openConfigurationStep();
  }

  /**
   * Выполняет Cleanup: закрывает меню 3dot, удаляет созданный профиль и скачанный файл.
   */
  async cleanUpSingleProprietaryCase(): Promise<void> {
    await cleanUpAll([
      () => this.closeProfileMenu(),
      () => this.deleteCaseProfiles(),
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
    const created = page.startSlowResponseWait(
      data.api.createProfile,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.createProfile,
      data.fileTransferTimeoutMs,
    );
    await page.clickSettledButton(page.getActiveButton('Create'));
    const response = await created();
    await page.checkEqual(response.ok(), true, 'создание профиля принято стендом');
    const { id } = (await response.json()) as { id: number };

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
