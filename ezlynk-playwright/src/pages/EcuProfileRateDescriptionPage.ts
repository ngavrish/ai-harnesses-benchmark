import { type Locator } from '@playwright/test';
import { ECU_PROFILE_RATE_DESCRIPTION as data } from '../testdata/ecuProfileRateDescription.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.js';

type RateDescriptionFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileRateDescriptionFixtures.js').test>[2]
>[0];

/** Профиль кейса: id и имя ECU-профиля. */
type CaseProfile = { id: number; name: string };

/** Поле "Rate" на вкладке INFO ECU-профиля: плашка рейт-тега и плашка его описания. */
export class EcuProfileRateDescriptionPage extends EcuProfileBinaryDownloadPage {
  /**
   * Находит поле "Rate" на вкладке INFO профиля.
   * @returns Локатор пары "Rate".
   */
  get rateField(): Locator {
    return this.page
      .locator('app-pair')
      .filter({ has: this.page.locator('app-pair-key', { hasText: data.rateKey }) });
  }

  /**
   * Находит плашку рейт-тега в поле "Rate".
   * @returns Локатор плашки рейт-тега.
   */
  get rateTag(): Locator {
    return this.rateField.locator('app-ecu-profile-rate-picker .rate-label app-rate-label-name');
  }

  /**
   * Находит плашку описания рейт-тега в поле "Rate".
   * @returns Локатор плашки описания.
   */
  get rateDescription(): Locator {
    return this.rateField.locator(
      'app-ecu-profile-rate-picker .rate-label app-rate-label-description',
    );
  }

  /**
   * Открывает вкладку INFO профиля на PUBLIC и дожидается заголовка страницы и плашки рейт-тега.
   * @param profile Профиль кейса.
   */
  async openProfileInfo(profile: CaseProfile): Promise<void> {
    await this.openRoute(`/wp/ecuProfile/list/public/${data.calId}/profile/${profile.id}/info`);
    await this.checkTitle(this.page, new RegExp(`^${profile.name} - `));
    await this.waitFor(this.rateTag);
  }

  /**
   * Выполняет Preconditions: вход техником A и открытие INFO собственного профиля.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openProfileInfo(data.ownProfile);
  }

  /**
   * Сценарий AA-900336-001: описание рейт-тега видно у собственного профиля и скрыто у расшаренного.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkRateDescriptionOwnerOnly({
    rateDescriptionPage: page,
    expectedResult,
  }: RateDescriptionFixtures): Promise<void> {
    // Шаг 1: поле "Rate" собственного профиля.
    await page.checkVisibility(
      [page.rateTag, page.rateDescription],
      data.expected.ownTagAndDescription,
    );

    // Шаг 2: расшаренный профиль, поле "Rate".
    await page.openProfileInfo(data.sharedProfile);
    await page.checkVisibility(page.rateTag, data.expected.sharedTag);
    await page.checkElementCount(page.rateDescription, 0, expectedResult);
  }
}
