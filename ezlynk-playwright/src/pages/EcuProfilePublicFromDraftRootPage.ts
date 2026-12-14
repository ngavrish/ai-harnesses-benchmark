import { test, type Locator, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_CREATION as creation } from '../testdata/ecuProfileCreation.js';
import { ECU_PROFILE_PUBLIC_FROM_DRAFT_ROOT as data } from '../testdata/ecuProfilePublicFromDraftRoot.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileCreationPage } from './EcuProfileCreationPage.js';

type PublicFromDraftRootFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfilePublicFromDraftRootFixtures.js').test>[2]
>[0];

type VehicleField = Parameters<EcuProfileCreationPage['getVehicleValue']>[0];

type ProfileFolder = keyof typeof data.api.lists;

type CalIdRecord = {
  calId: string;
  make: { name: string };
  yearRange: { value: string };
  modelRange: { name: string };
  engine: { name: string };
  transmission: { name: string };
};

type FolderListBody = {
  calId?: CalIdRecord;
  profiles?: Array<{ id: number; name: string }>;
};

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/** "+ New" → "Create ECU Profile" как PUBLIC из корневой DRAFT-папки Cal ID (кейс AA-900436-001). */
export class EcuProfilePublicFromDraftRootPage extends EcuProfileCreationPage {
  private draftRootRecord: CalIdRecord | undefined;

  /** Вход выполнен: без него уборка на стенде невозможна. */
  private caseLoggedIn = false;

  /**
   * Находит кнопку "+ New" в верхней правой части страницы папки.
   * @returns Локатор кнопки добавления.
   */
  get newButton(): Locator {
    return this.page.locator('app-ecu-profiles-add-button');
  }

  /**
   * Находит опцию открытого дропдауна "+ New" по тексту.
   * @param text Текст опции ("Create ECU Profile").
   * @returns Локатор опции дропдауна.
   */
  getNewOption(text: string): Locator {
    return this.page
      .locator('.dropdown-container app-context-menu-item')
      .filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит все отрисованные строки таблицы папки.
   * @returns Локатор строк таблицы.
   */
  get tableRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
  }

  /**
   * Находит переключатель "PUBLIC PROFILE" шага "6. Create as".
   * @returns Локатор переключателя.
   */
  get publicProfileRadio(): Locator {
    return this.activeStep.locator('app-radio[test-id$="_radio_force-publish_true"]');
  }

  /**
   * Находит кнопку 3dot на вкладке INFO профиля.
   * @returns Локатор иконки меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-icon');
  }

  /**
   * Открывает корневую папку Cal ID на вкладке PUBLIC/DRAFT и читает ответ списка.
   * @param folder Вкладка раздела ECU Profiles.
   * @returns Тело ответа списка корня.
   */
  async openRootList(folder: ProfileFolder): Promise<FolderListBody> {
    const apiPath = data.api.lists[folder];
    // Слушатель ставится до перехода: перезагрузка приложения на стенде бывает дольше 15 с.
    const listed = this.startSlowResponseWait(
      apiPath,
      (response: Response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === apiPath &&
          url.searchParams.get('folderId') === null &&
          response.ok()
        );
      },
      data.listTimeoutMs,
    );
    await this.openRoute(folder === 'public' ? data.routes.publicRoot : data.routes.draftRoot);
    const body = (await (await listed()).json()) as FolderListBody;
    await this.waitFor(this.newButton);
    return body;
  }

  /**
   * Читает полный список корня Cal ID через API стенда в сессии техника (таблица грузит по 15 строк).
   * @param folder Вкладка раздела ECU Profiles.
   * @returns Тело ответа списка корня.
   */
  async readFullList(folder: ProfileFolder): Promise<FolderListBody> {
    const path = `${data.api.lists[folder]}?${data.api.fullListQuery}`;
    return test.step(`Прочитать полный список корня [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Список корня: HTTP ${response.status}`);
        return (await response.json()) as FolderListBody;
      }, path));
  }

  /**
   * Скачивает ECM-файл F1112C67E.bin со вкладки "BINARIES & CONFIGURATIONS" профиля "AAT-REAL ECMTCM 1";
   * профиль ищется в полном списке корня PUBLIC (в первой порции таблицы его может не быть).
   */
  override async saveEcmFile(): Promise<void> {
    await this.restoreAccountPasswordMethod();
    const { profiles = [] } = await this.readFullList('public');
    const source = profiles.find((profile) => profile.name === creation.sourceProfileName);
    if (!source)
      throw new Error(`Нет профиля ${creation.sourceProfileName} в PUBLIC ${data.calId}`);
    await this.openRoute(`${data.routes.publicRoot}/profile/${source.id}/files`);
    const block = this.page.locator('app-panel-body').filter({
      has: this.page.locator('app-panel-header', { hasText: creation.ecmCalibrationBlock }),
    });
    await this.click(block.locator('.download-link'));
    await this.fill(this.modalPasswordInput, creation.testPassword, { sensitive: true });
    this.ecmDownload = await this.confirmDownload(
      creation.api.passwordSecret,
      data.fileTransferTimeoutMs,
    );
    await this.checkPattern(
      this.ecmDownload.suggestedFilename(),
      new RegExp(`${creation.ecmFileName.replace(/\./g, '\\.')}$`),
      'имя скачанного ECM-файла',
    );
  }

  /**
   * Догружает таблицу текущей папки прокруткой до конца документа, пока не появится строка.
   * @param row Строка, которую нужно найти.
   */
  async scrollToRow(row: Locator): Promise<void> {
    for (let load = 0; load < data.maxScrollLoads; load += 1) {
      if ((await row.count()) > 0) return;
      const rendered = await this.tableRows.count();
      await this.scrollToBottom(this.page.locator('html'));
      try {
        await this.waitFor(this.tableRows.nth(rendered), 'attached');
      } catch {
        return;
      }
    }
  }

  /**
   * Удаляет профиль через 3dot → "Delete" на вкладке INFO и кнопку "Delete" окна "DELETE 1 ITEM".
   * @param folder Вкладка, где лежит профиль.
   * @param id Идентификатор профиля.
   */
  async deleteProfileFromInfo(folder: ProfileFolder, id: number): Promise<void> {
    const root = folder === 'public' ? data.routes.publicRoot : data.routes.draftRoot;
    await this.openRoute(`${root}/profile/${id}/info`);
    await this.click(this.profileMenuButton);
    await this.click(
      this.page
        .locator('app-ecu-profile-context-menu app-context-menu-item')
        .filter({ hasText: formatExactText(data.deleteOption) }),
    );
    await this.checkText(this.deleteModalTitle, data.deleteModalTitle);
    const deleted = this.startSlowResponseWait(
      data.api.deleteItems,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems,
      data.deleteTimeoutMs,
    );
    await this.click(this.getModalButton('app-delete-ecu-item-modal', data.deleteOption));
    const response = await deleted();
    await this.checkEqual(response.ok(), true, 'удаление профиля принято стендом');
  }

  /**
   * Удаляет профили кейса этого прогона из корня Cal ID на вкладках PUBLIC и DRAFT.
   */
  async deleteCaseProfiles(): Promise<void> {
    if (!this.caseLoggedIn) return;
    for (const folder of ['public', 'draft'] as const) {
      const { profiles = [] } = await this.readFullList(folder);
      const own = profiles.filter(
        (profile) => profile.name === data.profileName && isRunName(profile.name),
      );
      for (const profile of own) await this.deleteProfileFromInfo(folder, profile.id);
    }
  }

  /**
   * Открывает корень Cal ID на вкладке DRAFT и запоминает запись Cal ID (эталон 2.2).
   */
  async openDraftRoot(): Promise<void> {
    const { calId: record } = await this.openRootList('draft');
    if (
      !record?.make ||
      !record.yearRange ||
      !record.modelRange ||
      !record.engine ||
      !record.transmission
    )
      throw new Error(`Ответ ${data.api.lists.draft} без полной записи calId`);
    await this.checkEqual(record.calId, data.calId, 'запись Cal ID корневой папки кейса');
    await this.checkRootBreadcrumbs('draft');
    this.draftRootRecord = record;
  }

  /**
   * Проверяет хлебные крошки корня Cal ID: раздел вкладки и Cal ID, без подпапок.
   * @param folder Вкладка раздела ECU Profiles.
   * @param expectedResult Пункт Expected results, если проверка относится к нему.
   */
  async checkRootBreadcrumbs(folder: ProfileFolder, expectedResult?: string): Promise<void> {
    const [section = '', calId = ''] = data.breadcrumbs[folder];
    await this.checkText(this.breadcrumbItems.first(), formatExactText(section), expectedResult);
    await this.checkText(this.breadcrumbLast, formatExactText(calId), expectedResult);
    await this.checkElementCount(this.breadcrumbItems, 2, expectedResult);
  }

  /**
   * Выполняет Preconditions: вход, уборка остатков прогона, скачивание ECM-файла, корень DRAFT Cal ID.
   */
  async preparePublicFromDraftRootCase(): Promise<void> {
    await this.logIn();
    this.caseLoggedIn = true;
    await this.deleteCaseProfiles();
    await this.saveEcmFile();
    await this.openDraftRoot();
  }

  /**
   * Выполняет Cleanup: удаляет созданный профиль и скачанный файл даже после ошибок.
   */
  async cleanUpPublicFromDraftRootCase(): Promise<void> {
    await cleanUpAll([() => this.deleteCaseProfiles(), () => this.deleteDownloadedFiles()]);
  }

  /**
   * Сценарий AA-900436-001: "+ New" → "Create ECU Profile" в корне DRAFT как PUBLIC создаёт профиль
   * в корне PUBLIC того же Cal ID.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkPublicProfileFromDraftRoot({
    publicFromDraftRootPage: page,
    expectedResult,
  }: PublicFromDraftRootFixtures): Promise<void> {
    const { expected } = data;
    const root = page.draftRootRecord;
    if (!root) throw new Error('Не открыт корень DRAFT Cal ID');

    // Шаги 1–2: "+ New" и "Create ECU Profile"; 2.1 шаг "1. Review applicable vehicles".
    await page.click(page.newButton);
    await page.trackMapConfigs();
    await page.click(page.getNewOption(data.createProfileOption));
    await page.checkText(
      page.activeTitle,
      formatExactText(data.stepTitles.review),
      expected.reviewStep,
    );
    const expectedValues: Record<VehicleField, string> = {
      make: root.make.name,
      year: root.yearRange.value,
      model: root.modelRange.name,
      engine: root.engine.name,
      transmission: root.transmission.name,
      calId: root.calId,
    };
    const fields = Object.keys(expectedValues) as VehicleField[];
    for (const field of fields)
      await page.checkVisibility(page.getVehicleValue(field), expected.reviewStep);
    await page.checkElementCount(page.activeStepControls, 0, expected.reviewStep);

    // 2.2: значения полей = Cal ID корневой папки.
    for (const field of fields)
      await page.checkText(
        page.getVehicleValue(field),
        formatExactText(expectedValues[field]),
        expected.rootValues,
      );

    // Шаг 3: Next; 3.1 шаг "2. Enter ecu profile name".
    await page.waitForMapConfigs();
    await page.click(page.getActiveButton('Next'));
    await page.checkText(
      page.activeTitle,
      formatExactText(data.stepTitles.name),
      expected.nameStep,
    );

    // Шаги 4–5: имя профиля и Next.
    const nameInput = page.activeStep.locator('input[formcontrolname="name"]');
    await page.fill(nameInput, data.profileName);
    await page.checkValue(nameInput, data.profileName);
    await page.click(page.getActiveButton('Next'));
    await page.checkText(page.activeTitle, formatExactText(data.stepTitles.upload));

    // Шаги 6–8: ECM-файл в диалоге выбора файла и "No" в "Is this file OEM?".
    await page.selectEcmFile();
    await page.click(page.oemNoRadio.locator('label'));
    await page.checkClass(page.oemNoRadio.locator('.dot'), /\bchecked\b/);

    // Шаги 9–10: Next и "No configuration".
    await page.click(page.getActiveButton('Next'));
    await page.checkText(page.activeTitle, formatExactText(data.stepTitles.configuration));
    await page.click(page.noConfigurationItem);
    await page.checkClass(page.noConfigurationItem, /\bcheck\b/);

    // Шаги 11–12: Next до "5. Add details" и Next.
    await page.click(page.getActiveButton('Next'));
    await page.checkText(page.activeTitle, formatExactText(data.stepTitles.details));
    await page.click(page.getActiveButton('Next'));
    await page.checkText(page.activeTitle, formatExactText(data.stepTitles.createAs));

    // Шаги 13–14: PUBLIC PROFILE и снятый "Open in Editor" (выбор PUBLIC на стенде уже снимает его).
    await page.click(page.publicProfileRadio.locator('label'));
    await page.checkClass(page.publicProfileRadio.locator('.dot'), /\bchecked\b/);
    await page.waitFor(page.openInEditorBox.locator('.icon'));
    if ((await page.openInEditorBox.locator('.icon.checked').count()) > 0)
      await page.click(page.openInEditorBox);
    await page.checkElementCount(page.openInEditorBox.locator('.icon.checked'), 0);

    // Шаг 15: Create.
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
    const { id } = (await response.json()) as { id?: number };
    if (typeof id !== 'number') throw new Error(`Ответ ${data.api.createProfile} без id профиля`);

    // 15.1: INFO созданного профиля в текущей вкладке.
    await page.checkUrl(
      page.page,
      new RegExp(`/list/public/${data.calId}/profile/${id}/info`),
      {},
      expected.infoOpened,
    );
    await page.checkText(page.activeProfileTab, data.infoTab, expected.infoOpened);
    await page.checkText(
      page.breadcrumbLast,
      formatExactText(data.profileName),
      expected.infoOpened,
    );
    await page.checkEqual(
      page.page.context().pages().length,
      1,
      'профиль открыт в текущей вкладке',
      expected.infoOpened,
    );

    // 15.2: профиль в таблице корня того же Cal ID на вкладке PUBLIC.
    await page.openRootList('public');
    await page.checkRootBreadcrumbs('public', expected.inPublicRoot);
    const publicRoot = await page.readFullList('public');
    await page.checkContains(
      (publicRoot.profiles ?? []).map((profile) => `${profile.id} ${profile.name}`),
      `${id} ${data.profileName}`,
      'профиль в списке корня PUBLIC Cal ID',
      expected.inPublicRoot,
    );
    const row = page.getProfileRowById(id);
    await page.scrollToRow(row);
    await page.checkVisibility(row, expected.inPublicRoot);
    await page.checkText(
      row.locator('.profile-name-link'),
      formatExactText(data.profileName),
      expectedResult,
    );
  }
}
