import { test, type Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_SINGLE_OEM as data } from '../testdata/ecuProfileSingleOem.js';
import { EcuProfileAddDetailsPage } from './EcuProfileAddDetailsPage.js';

type SingleOemFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileSingleOemFixtures.js').test>[2]
>[0];

type ProfileFolder = keyof typeof data.api.folderLists;

type CaseProfile = { folder: ProfileFolder; id: number };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:?\\s*$`, 'i');
}

/**
 * Визард "Add ECU Profile" с одним OEM ECM-файлом, вкладка INFO созданного профиля и подготовка кейса AA-900433-001.
 */
export class EcuProfileSingleOemPage extends EcuProfileAddDetailsPage {
  /** Вход выполнен: без него уборка на стенде невозможна. */
  private loggedIn = false;

  /**
   * Находит вариант "Yes" поля "Is this file OEM?" блока "ECM BINARY FILE".
   * @returns Локатор переключателя.
   */
  get ecmOemYesRadio(): Locator {
    return this.ecmUploadBlock.locator('.oem app-radio').filter({ hasText: data.oemYes });
  }

  /**
   * Находит строки поля "Profile type" вкладки INFO.
   * @returns Локатор строк типа профиля.
   */
  get profileTypeRows(): Locator {
    return this.page
      .locator('app-pair')
      .filter({
        has: this.page.locator('app-pair-key', { hasText: formatExactText(data.info.profileType) }),
      })
      .locator('.type-row');
  }

  /**
   * Находит кнопку 3dot на вкладке INFO профиля.
   * @returns Локатор иконки меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-icon');
  }

  /**
   * Находит опцию дропдауна меню 3dot вкладки INFO.
   * @param text Текст опции.
   * @returns Локатор пункта меню.
   */
  getProfileMenuOption(text: string): Locator {
    return this.page
      .locator('app-ecu-profile-context-menu app-context-menu-item')
      .filter({ hasText: formatExactText(text) });
  }

  /**
   * Читает профили кейса этого прогона в PUBLIC и DRAFT корня Cal ID через API стенда.
   * @returns Папка и id каждого профиля с именем кейса.
   */
  async readCaseProfiles(): Promise<CaseProfile[]> {
    const found: CaseProfile[] = [];
    for (const folder of ['public', 'draft'] as const) {
      const path = data.api.folderLists[folder];
      const profiles = await test.step(`Прочитать профили корня Cal ID [путь=${path}]`, () =>
        this.page.evaluate(async (url) => {
          const response = await fetch(url);
          if (!response.ok) throw new Error(`Список профилей: HTTP ${response.status}`);
          const body = (await response.json()) as {
            profiles?: Array<{ id: number; name: string }>;
          };
          return body.profiles ?? [];
        }, path));
      for (const profile of profiles)
        if (profile.name === data.profileName) found.push({ folder, id: profile.id });
    }
    return found;
  }

  /**
   * Удаляет профиль через 3dot → "Delete" на вкладке INFO и кнопку "Delete" окна "DELETE 1 ITEM".
   * @param profile Папка и id профиля.
   */
  async deleteProfileFromInfo(profile: CaseProfile): Promise<void> {
    await this.openRoute(`${data.routes.folders[profile.folder]}/profile/${profile.id}/info`);
    await this.click(this.profileMenuButton);
    await this.click(this.getProfileMenuOption(data.options.delete));
    await this.checkText(this.deleteModalTitle, data.deleteModalTitle);
    const deleted = this.startSlowResponseWait(
      data.api.deleteItems,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems,
      data.deleteTimeoutMs,
    );
    await this.click(this.getModalButton('app-delete-ecu-item-modal', data.options.delete));
    const response = await deleted();
    await this.checkEqual(response.ok(), true, 'удаление профиля принято стендом');
  }

  /**
   * Удаляет профили кейса этого прогона из PUBLIC и DRAFT корня Cal ID.
   */
  async deleteCaseProfiles(): Promise<void> {
    if (!this.loggedIn) return;
    for (const profile of await this.readCaseProfiles()) await this.deleteProfileFromInfo(profile);
    const remaining = await this.readCaseProfiles();
    await this.checkEqual(remaining.length, 0, 'профилей кейса после удаления');
  }

  /**
   * Закрывает дропдаун меню 3dot вкладки INFO повторным нажатием на 3dot, если меню открыто.
   */
  async closeProfileMenu(): Promise<void> {
    const option = this.getProfileMenuOption(data.options.delete);
    if (!(await option.isVisible())) return;
    await this.click(this.profileMenuButton);
    await this.waitFor(option, 'hidden');
  }

  /**
   * Открывает визард "Add ECU Profile", вводит имя профиля и загружает только ECM-файл на шаге 3.
   */
  async openUploadStep(): Promise<void> {
    await this.openPublicCalIdTable();
    await this.trackMapConfigs();
    await this.click(this.addProfileButton);
    await this.waitFor(this.activeTitle);
    await this.waitForMapConfigs();
    await this.openWizardStep('Next', data.stepTitles.name);

    const nameInput = this.activeStep.locator('input[formcontrolname="name"]');
    await this.fill(nameInput, data.profileName);
    await this.checkValue(nameInput, data.profileName);
    await this.openWizardStep('Next', data.stepTitles.upload);

    await this.selectEcmFile();
    await this.waitFor(this.ecmOemYesRadio);
  }

  /**
   * Выполняет Preconditions: вход техником A, уборка остатков, скачивание ECM-файла,
   * визард на шаге "3. Upload binary files" с одним ECM-файлом.
   */
  async prepareSingleOemCase(): Promise<void> {
    await this.logIn();
    this.loggedIn = true;
    await this.deleteCaseProfiles();
    await this.saveEcmFile();
    await this.openUploadStep();
  }

  /**
   * Выполняет Cleanup: закрывает меню 3dot, удаляет созданный профиль и скачанный файл.
   */
  async cleanUpSingleOemCase(): Promise<void> {
    await cleanUpAll([
      () => this.closeProfileMenu(),
      () => this.deleteCaseProfiles(),
      () => this.deleteDownloadedFiles(),
    ]);
  }

  /**
   * Сценарий AA-900433-001: OEM-профиль из одного ECM-модуля создаётся с шага "4. Add details",
   * открывается на INFO с одной строкой "Proprietary / OEM" + ECM, меню 3dot без "Open in Editor".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkSingleOemProfile({
    singleOemPage: page,
    expectedResult,
  }: SingleOemFixtures): Promise<void> {
    const { expected, info } = data;

    // Шаг 1: "Yes" для ECM в "Is this file OEM?".
    await page.click(page.ecmOemYesRadio.locator('label'));
    await page.checkClass(page.ecmOemYesRadio.locator('.dot'), /\bchecked\b/);

    // Шаг 2: Next → "4. Add details".
    await page.click(page.getActiveButton('Next'));
    await page.checkText(page.activeTitle, formatExactText(data.stepTitles.details));

    // Шаг 3: Create.
    const created = page.startSlowResponseWait(
      data.api.createProfile,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.createProfile,
      data.fileTransferTimeoutMs,
    );
    await page.click(page.getActiveButton('Create'));
    const response = await created();
    await page.checkEqual(response.ok(), true, 'создание профиля принято стендом');

    // 3.1: INFO созданного профиля в текущей вкладке, одна строка "Proprietary / OEM" с плашкой ECM.
    await page.checkUrl(page.page, data.routes.infoPage, {}, expected.infoOpened);
    const openedId = Number(data.routes.infoPage.exec(page.page.url())?.[2]);
    const caseIds = (await page.readCaseProfiles()).map((profile) => profile.id);
    await page.checkEqual(
      caseIds.join(','),
      String(openedId),
      'открыт единственный профиль кейса',
      expected.infoOpened,
    );
    await page.checkEqual(
      page.page.context().pages().length,
      1,
      'профиль открыт в текущей вкладке',
      expected.infoOpened,
    );
    await page.checkText(page.activeProfileTab, info.tab, expected.infoOpened);
    await page.checkText(
      page.breadcrumbLast,
      formatExactText(data.profileName),
      expected.infoOpened,
    );
    await page.checkElementCount(page.profileTypeRows, 1, expected.infoOpened);
    await page.checkText(
      page.profileTypeRows.locator('app-ecu-profile-type'),
      info.proprietaryOem,
      expected.infoOpened,
    );
    await page.checkElementCount(page.profileTypeRows.locator('app-badge'), 1, expected.infoOpened);
    await page.checkText(
      page.profileTypeRows.locator('app-badge'),
      info.ecmBadge,
      expected.infoOpened,
    );

    // Шаг 4: 3dot на вкладке INFO; меню открыто — видна опция "Delete".
    await page.click(page.profileMenuButton);
    await page.checkVisibility(page.getProfileMenuOption(data.options.delete));

    // 4.1: опции "Open in Editor" нет.
    await page.checkElementCount(
      page.getProfileMenuOption(data.options.openInEditor),
      0,
      expectedResult,
    );
  }
}
