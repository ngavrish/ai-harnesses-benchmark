import { type Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_SINGLE_OEM as data } from '../testdata/ecuProfileSingleOem.w8.js';
import { EcuProfileAddDetailsPage } from './EcuProfileAddDetailsPage.w8.js';

type SingleOemFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileSingleOemFixtures.w8.js').test>[2]
>[0];

type ProfileFolder = keyof typeof data.routes.folders;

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
  /** Id профиля, созданного этим прогоном (из ответа стенда на "Create" приложения). */
  protected createdProfileId: number | undefined;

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
   * Нажимает "Create" на видимом шаге визарда и запоминает id созданного профиля из ответа стенда
   * на запрос создания, который отправило само приложение. Тело ответа читается сразу: после перехода
   * на INFO оно уже недоступно.
   */
  async createProfileFromWizard(): Promise<void> {
    let body: Promise<{ id?: unknown }> | undefined;
    const created = this.startSlowResponseWait(
      data.api.createProfile,
      (response) => {
        const isCreate =
          response.request().method() === 'POST' &&
          new URL(response.url()).pathname === data.api.createProfile;
        if (isCreate && !body) {
          body = response.json() as Promise<{ id?: unknown }>;
          body.catch(() => undefined);
        }
        return isCreate;
      },
      data.fileTransferTimeoutMs,
    );
    await this.click(this.getActiveButton('Create'));
    const response = await created();
    const id = Number((await body?.catch(() => undefined))?.id);
    if (id > 0) this.createdProfileId = id;
    await this.checkEqual(response.ok(), true, 'создание профиля принято стендом');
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
   * Удаляет только профиль, созданный этим прогоном, по его id через 3dot → "Delete" на вкладке INFO.
   */
  async deleteCreatedProfile(): Promise<void> {
    if (!this.sessionReady || this.createdProfileId === undefined) return;
    await this.deleteOwnProfileById(this.createdProfileId);
    this.createdProfileId = undefined;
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
   * Выполняет Preconditions: вход техником A, скачивание ECM-файла,
   * визард на шаге "3. Upload binary files" с одним ECM-файлом.
   */
  async prepareSingleOemCase(): Promise<void> {
    await this.logIn();
    this.sessionReady = true;
    await this.saveEcmFile();
    await this.openUploadStep();
  }

  /**
   * Выполняет Cleanup: закрывает меню 3dot, удаляет созданный профиль и скачанный файл.
   */
  async cleanUpSingleOemCase(): Promise<void> {
    await cleanUpAll([
      () => this.closeProfileMenu(),
      () => this.deleteCreatedProfile(),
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
    await page.createProfileFromWizard();

    // 3.1: INFO созданного профиля в текущей вкладке, одна строка "Proprietary / OEM" с плашкой ECM.
    await page.checkUrl(page.page, data.routes.infoPage, {}, expected.infoOpened);
    const openedId = Number(data.routes.infoPage.exec(page.page.url())?.[2]);
    const createdId = page.createdProfileId;
    if (createdId === undefined && openedId > 0) page.createdProfileId = openedId;
    await page.checkEqual(
      openedId,
      createdId ?? openedId,
      'открыт профиль, созданный нажатием "Create"',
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
