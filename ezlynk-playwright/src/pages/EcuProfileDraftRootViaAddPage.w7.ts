import { test, type Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_DRAFT_ROOT_VIA_ADD as data } from '../testdata/ecuProfileDraftRootViaAdd.w7.js';
import { EcuProfilePublicFromDraftRootPage } from './EcuProfilePublicFromDraftRootPage.w7.js';

type DraftRootViaAddFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileDraftRootViaAddFixtures.w7.js').test>[2]
>[0];

type VehicleField = Parameters<EcuProfilePublicFromDraftRootPage['getVehicleValue']>[0];

/** Запись Cal ID из ответа списка таблицы PUBLIC, который запросило само приложение. */
type CalIdRecord = {
  calId: string;
  make: { name: string };
  yearRange: { value: string };
  modelRange: { name: string };
  engine: { name: string };
  transmission: { name: string };
};

/** Ответ списка таблицы всех Cal ID. */
type CalIdTableBody = { records?: Array<{ value: CalIdRecord }> };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * "Add ECU Profile" из таблицы всех PUBLIC Cal ID как DRAFT-профиль (кейс AA-900440-001).
 * Тест работает только через UI: исходный профиль ищется прокруткой своей папки, запись Cal ID и id
 * созданного профиля — из ответов стенда на запросы самого приложения; уборка удаляет только свой профиль.
 */
export class EcuProfileDraftRootViaAddPage extends EcuProfilePublicFromDraftRootPage {
  /** Запись Cal ID кейса в таблице PUBLIC (эталон 1.2). */
  private publicRecord: CalIdRecord | undefined;

  /**
   * Находит кнопку "Add ECU Profile" в строке Cal ID кейса.
   * @returns Локатор кнопки.
   */
  get addProfileButton(): Locator {
    return this.page.locator(`app-button[test-id="add-button_${data.calId}"]`);
  }

  /**
   * Открывает таблицу всех Cal ID на вкладке PUBLIC и запоминает запись Cal ID кейса из ответа списка,
   * который приложение запросило при открытии таблицы.
   */
  async openPublicCalIdTable(): Promise<void> {
    // Конфигурации карт приложение может запросить уже при открытии таблицы: ожидание подключается заранее.
    this.mapConfigsLoaded = this.startAppResponseWait(
      data.api.mapConfigs,
      undefined,
      data.fileTransferTimeoutMs,
    );
    const listed = this.startAppResponseWait(data.api.publicCalIdTable, 'GET', data.listTimeoutMs);
    await this.openRoute(data.routes.publicCalIdTable);
    const response = await listed();
    await this.checkEqual(response.ok(), true, 'таблица Cal ID PUBLIC получена приложением');
    const { records = [] } = (await response.json()) as CalIdTableBody;
    this.publicRecord = records.find((record) => record.value.calId === data.calId)?.value;
    if (!this.publicRecord) throw new Error(`Нет Cal ID ${data.calId} в таблице PUBLIC`);
    await this.checkText(this.activeProfileTab, data.publicTab);
    await this.waitFor(this.addProfileButton);
  }

  /**
   * Выполняет Preconditions: вход, скачивание ECM-файла, таблица PUBLIC Cal ID.
   */
  async prepareDraftRootViaAddCase(): Promise<void> {
    await this.logIn();
    this.caseLoggedIn = true;
    await this.saveEcmFile();
    await this.openPublicCalIdTable();
  }

  /**
   * Выполняет Cleanup: удаляет созданный этим прогоном профиль и скачанный файл даже после ошибок.
   */
  async cleanUpDraftRootViaAddCase(): Promise<void> {
    await cleanUpAll([() => this.deleteCreatedProfile(), () => this.deleteDownloadedFiles()]);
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
    const root = page.publicRecord;
    const mapConfigsLoaded = page.mapConfigsLoaded;
    if (!root || !mapConfigsLoaded) throw new Error('Не открыта таблица Cal ID PUBLIC');

    // Шаг 1: "Add ECU Profile" в строке Cal ID; 1.1 шаг "1. Review applicable vehicles".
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

    // Шаг 2: Next (после того как приложение дочитало конфигурации карт); 2.1 шаг "2. Enter ecu profile name".
    const configs = await mapConfigsLoaded();
    await test.step(`Дождаться загрузки конфигураций [путь=${data.api.mapConfigs}]`, () =>
      configs.finished());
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

    // Шаг 14: Create; id профиля — из ответа стенда на запрос приложения.
    const created = page.startAppResponseWait(
      data.api.createProfile,
      'POST',
      data.fileTransferTimeoutMs,
    );
    await page.click(page.getActiveButton('Create'));
    const response = await created();
    await page.checkEqual(response.ok(), true, 'создание профиля принято стендом');
    const { id } = (await response.json()) as { id?: number };
    if (typeof id !== 'number') throw new Error(`Ответ ${data.api.createProfile} без id профиля`);
    page.createdProfileId = id;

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

    // 14.2: профиль в таблице корня выбранного Cal ID на вкладке DRAFT (строка ищется прокруткой).
    const row = page.getProfileRowById(id);
    await page.openFolderAtRow('draft', row);
    await page.checkRootBreadcrumbs('draft', expected.inDraftRoot);
    await page.checkVisibility(row, expected.inDraftRoot);
    await page.checkText(
      row.locator('.profile-name-link'),
      formatExactText(data.profileName),
      expectedResult,
    );
  }
}
