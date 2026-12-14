import { test, type Download, type Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_DRAFT_CAL_ID_TABLE as data } from '../testdata/ecuProfileDraftCalIdTable.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfilePublicInSubfolderPage } from './EcuProfilePublicInSubfolderPage.js';

type DraftCalIdTableFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileDraftCalIdTableFixtures.js').test>[2]
>[0];

type VehicleField = Parameters<EcuProfilePublicInSubfolderPage['getVehicleValue']>[0];

type CalIdRecord = {
  calId: string;
  make: { name: string };
  yearRange: { value: string };
  modelRange: { name: string };
  engine: { name: string };
  transmission: { name: string };
};

type CalIdTableBody = { records?: Array<{ value: CalIdRecord }> };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/** "Add ECU Profile" из таблицы всех DRAFT Cal ID создаёт DRAFT-профиль в корне Cal ID (кейс AA-900438-001). */
export class EcuProfileDraftCalIdTablePage extends EcuProfilePublicInSubfolderPage {
  private draftCalIdRecord: CalIdRecord | undefined;

  /** Вход выполнен: без него уборка на стенде невозможна. */
  private signedIn = false;

  /**
   * Находит кнопку "Add ECU Profile" в строке Cal ID кейса.
   * @returns Локатор кнопки.
   */
  get calIdAddButton(): Locator {
    return this.page.locator(`app-button[test-id="add-button_${data.calId}"]`);
  }

  /**
   * Находит переключатель "DRAFT PROFILE" шага "6. Create as".
   * @returns Локатор переключателя.
   */
  get draftProfileRadio(): Locator {
    return this.activeStep.locator('app-radio[test-id$="_radio_force-publish_false"]');
  }

  /**
   * Нажимает "Confirm" окна скачивания и дожидается проверки пароля и начала скачивания:
   * проверка пароля на стенде бывает дольше 15 с, поэтому ответ ждётся с увеличенным тайм-аутом.
   * @param secretPath Путь API проверки пароля.
   * @param downloadTimeoutMs Сколько ждать проверки пароля и начала скачивания.
   * @returns Скачивание, начатое после подтверждения.
   */
  override async confirmDownload(
    secretPath: string,
    downloadTimeoutMs: number = data.fileTransferTimeoutMs,
  ): Promise<Download> {
    const pendingDownload = this.page.waitForEvent('download', { timeout: downloadTimeoutMs });
    pendingDownload.catch(() => undefined);
    const confirmed = this.startSlowResponseWait(
      secretPath,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === secretPath &&
        response.ok(),
      downloadTimeoutMs,
    );
    await this.click(this.modalConfirmButton);
    await confirmed();
    const download = await test.step(`Дождаться скачивания ECM-файла [путь=${secretPath}]`, () =>
      pendingDownload);
    this.downloads.push(download);
    return download;
  }

  /**
   * Открывает таблицу всех Cal ID на вкладке DRAFT и запоминает запись Cal ID кейса (эталон 1.2).
   */
  async openDraftCalIdTable(): Promise<void> {
    const listed = this.startSlowResponseWait(
      data.api.draftTable,
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname === data.api.draftTable &&
        response.ok(),
      data.listTimeoutMs,
    );
    await this.openRoute(data.routes.draftTable);
    const body = (await (await listed()).json()) as CalIdTableBody;
    const record = body.records?.find((item) => item.value.calId === data.calId)?.value;
    if (
      !record?.make ||
      !record.yearRange ||
      !record.modelRange ||
      !record.engine ||
      !record.transmission
    )
      throw new Error(`Нет полной записи Cal ID ${data.calId} в таблице DRAFT`);
    this.draftCalIdRecord = record;
    await this.checkText(this.activeProfileTab, data.draftTab);
    await this.waitFor(this.calIdAddButton);
  }

  /**
   * Удаляет профили кейса этого прогона из корня Cal ID на вкладках PUBLIC и DRAFT.
   */
  async deleteRunProfiles(): Promise<void> {
    if (!this.signedIn) return;
    for (const folder of ['public', 'draft'] as const) {
      const { profiles = [] } = await this.readFullList(folder);
      const own = profiles.filter(
        (profile) => profile.name === data.profileName && isRunName(profile.name),
      );
      for (const profile of own) await this.deleteProfileFromInfo(folder, profile.id);
    }
  }

  /**
   * Выполняет Preconditions: вход, уборка остатков прогона, скачивание ECM-файла, таблица DRAFT Cal ID.
   */
  async prepareDraftCalIdTableCase(): Promise<void> {
    await this.logIn();
    this.signedIn = true;
    await this.deleteRunProfiles();
    await this.saveEcmFile();
    await this.openDraftCalIdTable();
  }

  /**
   * Выполняет Cleanup: удаляет созданный профиль и скачанный файл даже после ошибок.
   */
  async cleanUpDraftCalIdTableCase(): Promise<void> {
    await cleanUpAll([() => this.deleteRunProfiles(), () => this.deleteDownloadedFiles()]);
  }

  /**
   * Сценарий AA-900438-001: "Add ECU Profile" из таблицы DRAFT Cal ID как DRAFT создаёт профиль в корне DRAFT.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkDraftProfileFromDraftTable({
    draftCalIdTablePage: page,
    expectedResult,
  }: DraftCalIdTableFixtures): Promise<void> {
    const { expected } = data;
    const root = page.draftCalIdRecord;
    if (!root) throw new Error('Не прочитана запись Cal ID корневой папки');

    // Шаг 1: "Add ECU Profile" в строке Cal ID; 1.1 шаг "1. Review applicable vehicles".
    await page.trackMapConfigs();
    await page.click(page.calIdAddButton);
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

    // 1.2: значения полей = Cal ID корневой папки.
    for (const field of fields)
      await page.checkText(
        page.getVehicleValue(field),
        formatExactText(expectedValues[field]),
        expected.rootValues,
      );

    // Шаг 2: Next; 2.1 шаг "2. Enter ecu profile name".
    await page.waitForMapConfigs();
    await page.click(page.getActiveButton('Next'));
    await page.checkText(
      page.activeTitle,
      formatExactText(data.stepTitles.name),
      expected.nameStep,
    );

    // Шаги 3–4: имя профиля и Next.
    const nameInput = page.activeStep.locator('input[formcontrolname="name"]');
    await page.fill(nameInput, data.profileName);
    await page.checkValue(nameInput, data.profileName);
    await page.click(page.getActiveButton('Next'));
    await page.checkText(page.activeTitle, formatExactText(data.stepTitles.upload));

    // Шаги 5–7: ECM-файл в диалоге выбора файла и "No" в "Is this file OEM?".
    await page.selectEcmFile();
    await page.click(page.oemNoRadio.locator('label'));
    await page.checkClass(page.oemNoRadio.locator('.dot'), /\bchecked\b/);

    // Шаги 8–9: Next и "No configuration".
    await page.click(page.getActiveButton('Next'));
    await page.checkText(page.activeTitle, formatExactText(data.stepTitles.configuration));
    await page.click(page.noConfigurationItem);
    await page.checkClass(page.noConfigurationItem, /\bcheck\b/);

    // Шаги 10–11: Next до "5. Add details" и Next.
    await page.click(page.getActiveButton('Next'));
    await page.checkText(page.activeTitle, formatExactText(data.stepTitles.details));
    await page.click(page.getActiveButton('Next'));
    await page.checkText(page.activeTitle, formatExactText(data.stepTitles.createAs));

    // Шаги 12–13: DRAFT PROFILE и снятый "Open in Editor".
    await page.click(page.draftProfileRadio.locator('label'));
    await page.checkClass(page.draftProfileRadio.locator('.dot'), /\bchecked\b/);
    await page.waitFor(page.openInEditorBox.locator('.icon'));
    if ((await page.openInEditorBox.locator('.icon.checked').count()) > 0)
      await page.click(page.openInEditorBox);
    await page.checkElementCount(page.openInEditorBox.locator('.icon.checked'), 0);

    // Шаг 14: Create.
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

    // 14.1: INFO созданного профиля в текущей вкладке.
    await page.checkUrl(
      page.page,
      new RegExp(`/list/draft/${data.calId}/profile/${id}/info`),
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

    // 14.2: профиль в корне Cal ID на вкладке DRAFT.
    await page.openList('draft');
    await page.checkElementCount(page.breadcrumbItems, 2, expected.inDraftRoot);
    await page.checkText(
      page.breadcrumbItems.first(),
      data.draftRootBreadcrumb,
      expected.inDraftRoot,
    );
    await page.checkText(page.breadcrumbLast, formatExactText(data.calId), expected.inDraftRoot);
    const draftRoot = await page.readFullList('draft');
    await page.checkContains(
      (draftRoot.profiles ?? []).map((profile) => `${profile.id} ${profile.name}`),
      `${id} ${data.profileName}`,
      'профиль в списке корня DRAFT',
      expected.inDraftRoot,
    );
    const row = page.getProfileRowById(id);
    await page.scrollToRow(row);
    await page.checkVisibility(row, expected.inDraftRoot);
    await page.checkText(
      row.locator('.profile-name-link'),
      formatExactText(data.profileName),
      expectedResult,
    );
  }
}
