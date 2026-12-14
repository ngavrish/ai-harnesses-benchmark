import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_DRAFT_ROOT_VIA_ADD as data } from '../testdata/ecuProfileDraftRootViaAdd.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfilePublicFromDraftRootPage } from './EcuProfilePublicFromDraftRootPage.js';

type DraftRootViaAddFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileDraftRootViaAddFixtures.js').test>[2]
>[0];

type VehicleField = Parameters<EcuProfilePublicFromDraftRootPage['getVehicleValue']>[0];

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/** "Add ECU Profile" из таблицы всех PUBLIC Cal ID как DRAFT-профиль (кейс AA-900440-001). */
export class EcuProfileDraftRootViaAddPage extends EcuProfilePublicFromDraftRootPage {
  /** Вход выполнен: без него уборка на стенде невозможна. */
  private draftCaseLoggedIn = false;

  /**
   * Удаляет профили кейса этого прогона из корня Cal ID на вкладках PUBLIC и DRAFT.
   */
  async deleteDraftCaseProfiles(): Promise<void> {
    if (!this.draftCaseLoggedIn) return;
    for (const folder of ['public', 'draft'] as const) {
      const { profiles = [] } = await this.readFullList(folder);
      const own = profiles.filter(
        (profile) => profile.name === data.profileName && isRunName(profile.name),
      );
      for (const profile of own) await this.deleteProfileFromInfo(folder, profile.id);
    }
  }

  /**
   * Выполняет Preconditions: вход, уборка остатков прогона, скачивание ECM-файла, таблица PUBLIC Cal ID.
   */
  async prepareDraftRootViaAddCase(): Promise<void> {
    await this.logIn();
    this.draftCaseLoggedIn = true;
    await this.deleteDraftCaseProfiles();
    await this.saveEcmFile();
    await this.openPublicCalIdTable();
  }

  /**
   * Выполняет Cleanup: удаляет созданный профиль и скачанный файл даже после ошибок.
   */
  async cleanUpDraftRootViaAddCase(): Promise<void> {
    await cleanUpAll([() => this.deleteDraftCaseProfiles(), () => this.deleteDownloadedFiles()]);
  }

  /**
   * Сценарий AA-900440-001: "Add ECU Profile" в строке Cal ID таблицы PUBLIC с выбором DRAFT PROFILE
   * создаёт профиль в корне DRAFT того же Cal ID.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkDraftProfileFromPublicTable({
    draftRootViaAddPage: page,
    expectedResult,
  }: DraftRootViaAddFixtures): Promise<void> {
    const { expected } = data;
    const root = page.rootRecord;
    if (!root) throw new Error('Не прочитана запись Cal ID таблицы PUBLIC');

    // Шаг 1: "Add ECU Profile" в строке Cal ID; 1.1 шаг "1. Review applicable vehicles".
    await page.trackMapConfigs();
    await page.click(page.addProfileButton);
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
    await page.checkEqual(root.calId, data.calId, 'запись Cal ID кейса', expected.rootValues);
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

    // Шаги 12–13: DRAFT PROFILE и снятый "Open in Editor" (при DRAFT стенд отмечает его по умолчанию).
    const draftRadio = page.activeStep.locator('app-radio[test-id$="_radio_force-publish_false"]');
    await page.click(draftRadio.locator('label'));
    await page.checkClass(draftRadio.locator('.dot'), /\bchecked\b/);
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

    // 14.2: профиль в таблице корня выбранного Cal ID на вкладке DRAFT.
    await page.openRootList('draft');
    await page.checkRootBreadcrumbs('draft', expected.inDraftRoot);
    const draftRoot = await page.readFullList('draft');
    await page.checkContains(
      (draftRoot.profiles ?? []).map((profile) => `${profile.id} ${profile.name}`),
      `${id} ${data.profileName}`,
      'профиль в списке корня DRAFT Cal ID',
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
