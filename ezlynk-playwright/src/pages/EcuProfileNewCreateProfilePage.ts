import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_ADD_WIZARD_PREFILL as wizardData } from '../testdata/ecuProfileAddWizardPrefill.js';
import { ECU_PROFILE_NEW_CREATE_PROFILE as data } from '../testdata/ecuProfileNewCreateProfile.js';
import { ECU_PROFILE_TAB_COUNTERS as tabData } from '../testdata/ecuProfileTabCounters.js';
import { EcuProfileAddWizardPrefillPage } from './EcuProfileAddWizardPrefillPage.js';

type NewCreateProfileFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileNewCreateProfileFixtures.js').test>[2]
>[0];

/**
 * Строит регулярное выражение точного текста элемента с пробелами по краям.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/** Раздел "ECU Profiles": "+ New" → "Create ECU Profile" на странице первой папки Cal ID вкладки PUBLIC. */
export class EcuProfileNewCreateProfilePage extends EcuProfileAddWizardPrefillPage {
  /**
   * Находит кнопку "+ New" страницы папки Cal ID.
   * @returns Локатор кнопки добавления.
   */
  get newButton(): Locator {
    return this.page.locator('app-ecu-profiles-add-button');
  }

  /**
   * Находит дропдаун кнопки "+ New".
   * @returns Локатор контейнера дропдауна.
   */
  get newDropdown(): Locator {
    return this.newButton.locator('.dropdown-container');
  }

  /**
   * Находит опцию "Create ECU Profile" дропдауна "+ New".
   * @returns Локатор опции дропдауна.
   */
  get createProfileOption(): Locator {
    return this.newDropdown
      .locator('app-context-menu-item')
      .filter({ hasText: formatExactText(data.createProfileOption) });
  }

  /**
   * Выполняет Preconditions: вход техником A, вкладка "PUBLIC (N)", запись данных первой папки Cal ID
   * и открытие этой папки кликом по её Cal ID; дропдаун "+ New" закрыт.
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.openCalIdFolder();
    // 1.1 проверяет открытие дропдауна: до шага 1 он должен быть закрыт.
    await test.step(`Дождаться закрытого дропдауна [локатор=${this.newDropdown}]`, () =>
      this.newDropdown.waitFor({ state: 'hidden', timeout: data.loadTimeoutMs }));
  }

  /**
   * Открывает первую папку Cal ID кликом по названию и ждёт её список, адрес, спиннер и "+ New".
   */
  async openCalIdFolder(): Promise<void> {
    const { calId } = this.folder;
    const folderApi = `${tabData.api.public}/${calId}`.toLowerCase();
    const listed = this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          decodeURIComponent(url.pathname).toLowerCase() === folderApi &&
          url.searchParams.get('folderId') === null
        );
      },
      { timeout: data.loadTimeoutMs },
    );
    listed.catch(() => undefined);
    await this.click(this.folderRow.locator('.calid-name'));
    await test.step(`Дождаться содержимого папки Cal ID [папка=${calId}]`, async () => {
      const response = await listed;
      if (!response.ok()) throw new Error(`Папка ${calId} не загрузилась: ${response.status()}`);
      await this.page.waitForURL(
        (url) =>
          decodeURIComponent(url.pathname) === `${tabData.routes.public}/${calId}` ||
          url.pathname === `${tabData.routes.public}/${encodeURIComponent(calId)}`,
        { timeout: data.loadTimeoutMs },
      );
      await this.visibleSpinner.waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
      await this.newButton.waitFor({ timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Сценарий AA-900273-001: "+ New" открывает дропдаун с "Create ECU Profile" (1.1); опция открывает
   * визард на шаге "1. Review applicable vehicles" (2.1) с полями Make, Years, Model, Engine,
   * Transmission и Cal ID открытого Cal ID (2.2).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkNewCreateProfile({
    newCreateProfilePage: page,
    expectedResult,
  }: NewCreateProfileFixtures): Promise<void> {
    // Шаг 1: нажать "+ New".
    await page.click(page.newButton);
    await page.checkVisibility(
      [page.newDropdown, page.createProfileOption],
      data.expected.dropdown,
    );

    // Шаг 2: выбрать "Create ECU Profile".
    await page.click(page.createProfileOption);
    // Число активных шагов первым: при двух шагах проверка видимости упала бы на неоднозначности.
    await page.checkElementCount(
      page.activeWizardStep,
      wizardData.activeStepCount,
      data.expected.wizardStep,
    );
    await page.checkVisibility(
      [page.activeWizardStep, page.activeStepTitle],
      data.expected.wizardStep,
    );
    await page.checkText(
      page.activeStepTitle,
      formatExactText(wizardData.stepTitle),
      data.expected.wizardStep,
    );

    const { fields, applicableVehicles } = page.calIdValues;
    for (const label of wizardData.fieldLabels)
      await page.checkText(
        page.getFieldValue(label),
        formatExactText(fields[label]),
        expectedResult,
      );
    // Сверка со столбцами таблицы: "Cal ID" и "Applicable Vehicles" ("Years Model Engine").
    await page.checkText(
      page.getFieldValue('Cal ID'),
      formatExactText(page.folder.calId),
      expectedResult,
    );
    await page.checkEqual(
      await page.readVehicleSummary(),
      applicableVehicles,
      'поля Years Model Engine визарда и столбец Applicable Vehicles',
      expectedResult,
    );
  }
}
