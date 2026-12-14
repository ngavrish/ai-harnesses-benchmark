import { type Locator } from '@playwright/test';
import { ECU_PROFILE_SHARING_RATE_DESCRIPTION as data } from '../testdata/ecuProfileSharingRateDescription.js';
import { EcuProfileRateDescriptionPage } from './EcuProfileRateDescriptionPage.js';

type SharingRateDescriptionFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileSharingRateDescriptionFixtures.js').test>[2]
>[0];

/** Профиль кейса: id и имя ECU-профиля. */
type CaseProfile = { id: number; name: string };

/**
 * Вкладка "TECH-TO-TECH SHARING (X)" ECU-профиля: плашка рейт-тега и плашка его описания
 * (AA-900361-001). Вход техником A и переход по адресу стенда — из EcuProfileRateDescriptionPage.
 */
export class EcuProfileSharingRateDescriptionPage extends EcuProfileRateDescriptionPage {
  /**
   * Находит блок вкладки sharing профиля.
   * @returns Локатор компонента вкладки sharing.
   */
  get sharingBlock(): Locator {
    return this.page.locator('app-ecu-profile-sharing');
  }

  /**
   * Находит ссылку вкладки "TECH-TO-TECH SHARING (X)" в панели вкладок профиля.
   * @returns Локатор ссылки вкладки sharing.
   */
  get sharingTab(): Locator {
    return this.page.locator('a.tab[href$="/sharing"]');
  }

  /**
   * Находит плашку рейт-тега на вкладке sharing.
   * @returns Локатор плашки рейт-тега.
   */
  get sharingRateTag(): Locator {
    return this.sharingBlock.locator('app-ecu-profile-rate-picker .rate-label app-rate-label-name');
  }

  /**
   * Находит плашку описания рейт-тега на вкладке sharing.
   * @returns Локатор плашки описания.
   */
  get sharingRateDescription(): Locator {
    return this.sharingBlock.locator(
      'app-ecu-profile-rate-picker .rate-label app-rate-label-description',
    );
  }

  /**
   * Открывает вкладку sharing профиля на PUBLIC и дожидается заголовка страницы, вкладки и плашки рейт-тега.
   * @param profile Профиль кейса.
   */
  async openProfileSharing(profile: CaseProfile): Promise<void> {
    await this.openRoute(`/wp/ecuProfile/list/public/${data.calId}/profile/${profile.id}/sharing`);
    await this.checkTitle(this.page, new RegExp(`^${profile.name} - `));
    await this.checkText(this.sharingTab, data.sharingTabText);
    await this.waitFor(this.sharingRateTag);
  }

  /**
   * Выполняет Preconditions: вход техником A и открытие вкладки "TECH-TO-TECH SHARING (X)"
   * собственного профиля.
   */
  async prepareSharingCase(): Promise<void> {
    await this.logIn();
    await this.openProfileSharing(data.ownProfile);
  }

  /**
   * Сценарий AA-900361-001: на вкладке sharing описание рейт-тега видно у собственного профиля
   * и не отображается у профиля другого владельца.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkSharingRateDescriptionOwnerOnly({
    sharingRateDescriptionPage: page,
    expectedResult,
  }: SharingRateDescriptionFixtures): Promise<void> {
    // Шаг 1: рейт-тег собственного профиля на вкладке sharing.
    await page.checkVisibility(
      [page.sharingRateTag, page.sharingRateDescription],
      data.expected.ownTagAndDescription,
    );
    await page.checkText(page.sharingRateDescription, /\S/, data.expected.ownTagAndDescription);

    // Шаг 2: вкладка sharing профиля другого владельца.
    await page.openProfileSharing(data.sharedProfile);
    await page.checkVisibility(page.sharingRateTag, data.expected.sharedTagOnly);
    await page.checkElementCount(page.sharingRateDescription, 0, expectedResult);
  }
}
