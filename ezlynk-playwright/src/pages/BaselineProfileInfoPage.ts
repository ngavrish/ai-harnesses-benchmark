import { test, type Locator } from '@playwright/test';
import { BASELINE_PROFILE_INFO as data } from '../testdata/baselineProfileInfo.js';
import { BaselineProfileCreationPage } from './BaselineProfileCreationPage.js';

type BaselineProfileInfoFixtures = Parameters<
  Parameters<typeof import('../testdata/baselineProfileInfoFixtures.js').test>[2]
>[0];

/** Страница Baseline ECU-профиля администратора: заголовок и раздел "BASELINE PROFILE INFO". */
export class BaselineProfileInfoPage extends BaselineProfileCreationPage {
  /** Имя первого профиля "BASELINE PROFILES", записанное со страницы Cal ID. */
  recordedProfileName = '';
  /** Описание машин Cal ID, записанное со страницы Cal ID. */
  recordedVehicleDescription = '';

  /**
   * Находит подзаголовок шапки страницы Cal ID — описание машин, определяющее Cal ID.
   * @returns Локатор подзаголовка.
   */
  get calIdVehicleDescription(): Locator {
    return this.page
      .locator('app-panel-header')
      .filter({ has: this.page.locator('.title', { hasText: data.calId }) })
      .locator('.subtitle');
  }

  /**
   * Находит заголовок страницы Baseline-профиля (панель с 3dot-меню профиля).
   * @returns Локатор заголовка с именем профиля.
   */
  get profileHeaderTitle(): Locator {
    return this.page
      .locator('app-panel')
      .filter({ has: this.page.locator('app-baseline-profile-context-menu') })
      .locator('app-panel-header .title');
  }

  /**
   * Находит раздел "BASELINE PROFILE INFO".
   * @returns Локатор панели раздела.
   */
  get infoSection(): Locator {
    return this.page.locator('app-panel').filter({
      has: this.page.locator('app-panel-header .title', { hasText: data.infoSectionTitle }),
    });
  }

  /**
   * Находит заголовок раздела "BASELINE PROFILE INFO".
   * @returns Локатор заголовка раздела.
   */
  get infoSectionTitle(): Locator {
    return this.infoSection.locator('app-panel-header .title');
  }

  /**
   * Находит значения строки "Cal ID" раздела "BASELINE PROFILE INFO": Cal ID и описание машин.
   * @returns Локатор значений строки.
   */
  get calIdPairValues(): Locator {
    return this.infoSection
      .locator('app-pair')
      .filter({ has: this.page.locator('app-pair-key', { hasText: data.calIdKey }) })
      .locator('app-pair-content span');
  }

  /**
   * Читает текст элемента без преобразований CSS.
   * @param locator Элемент страницы.
   * @param name Что читается — для названия шага.
   * @returns Текст элемента без крайних пробелов.
   */
  async readText(locator: Locator, name: string): Promise<string> {
    await this.waitFor(locator);
    return test.step(`Прочитать текст элемента [объект=${name}]`, async () =>
      ((await locator.textContent()) ?? '').trim());
  }

  /**
   * Выполняет Preconditions: вход администратором, на странице Cal ID записаны описание машин и имя
   * первого профиля "BASELINE PROFILES", этот профиль открыт.
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openCalIdPage();
    this.recordedVehicleDescription = await this.readText(
      this.calIdVehicleDescription,
      'описание машин Cal ID',
    );
    await this.checkPattern(this.recordedVehicleDescription, /\S/, 'Описание машин Cal ID');
    const firstProfile = this.profileTitles.first();
    this.recordedProfileName = await this.readText(firstProfile, 'первый профиль');
    await this.checkPattern(this.recordedProfileName, /\S/, 'Имя первого профиля');
    await this.click(firstProfile);
    await this.checkUrl(this.page, data.routes.profile);
    await this.waitFor(this.infoSection);
  }

  /**
   * Сценарий AA-901178-001: имя профиля, метка Baseline, Cal ID и описание машин на странице профиля.
   * @param fixtures Подготовленная страница профиля и текст ожидаемого результата.
   */
  static async checkBaselineProfileInfo({
    baselineProfileInfoPage: page,
    expectedResult,
  }: BaselineProfileInfoFixtures): Promise<void> {
    // Шаг 1: заголовок страницы и раздел "BASELINE PROFILE INFO".
    await page.checkVisibility(page.profileHeaderTitle);
    await page.checkText(
      page.profileHeaderTitle,
      page.recordedProfileName,
      data.expected.profileName,
    );
    await page.checkVisibility([page.calIdPairValues.first(), page.calIdPairValues.last()]);
    await page.checkDeepEqual(
      (await page.calIdPairValues.allTextContents()).map((text) => text.trim()),
      [data.calId, page.recordedVehicleDescription],
      'Cal ID и описание машин раздела "BASELINE PROFILE INFO"',
      data.expected.calIdInfo,
    );
    await page.checkVisibility(page.infoSectionTitle);
    await page.checkText(page.infoSectionTitle, data.baselineLabel, expectedResult);
  }
}
