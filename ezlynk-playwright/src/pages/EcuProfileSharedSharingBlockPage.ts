import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_SHARED_SHARING_BLOCK as data } from '../testdata/ecuProfileSharedSharingBlock.js';
import { EcuProfileRateTagNotOwnerInfoPage } from './EcuProfileRateTagNotOwnerInfoPage.js';

type SharedSharingBlockFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileSharedSharingBlockFixtures.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Блок данных расшаренного профиля на вкладке "TECH-TO-TECH SHARING" (кейс AA-900356-001):
 * владелец, остаток uses, рейт-тег и ссылка "Request more".
 */
export class EcuProfileSharedSharingBlockPage extends EcuProfileRateTagNotOwnerInfoPage {
  /**
   * Находит содержимое вкладки "TECH-TO-TECH SHARING".
   * @returns Локатор компонента вкладки.
   */
  get sharingBlock(): Locator {
    return this.page.locator('app-ecu-profile-sharing');
  }

  /**
   * Находит ссылку вкладки "TECH-TO-TECH SHARING" в панели вкладок профиля.
   * @returns Локатор ссылки вкладки.
   */
  get sharingTab(): Locator {
    return this.page.locator('a.tab[href$="/sharing"]');
  }

  /**
   * Находит поле блока по подписи.
   * @param key Подпись поля.
   * @returns Локатор пары "подпись — содержимое".
   */
  getSharingField(key: string): Locator {
    return this.sharingBlock.locator('app-pair').filter({
      has: this.page.locator('app-pair-key', { hasText: formatExactText(key) }),
    });
  }

  /**
   * Находит подпись поля блока.
   * @param key Подпись поля.
   * @returns Локатор подписи.
   */
  getSharingFieldKey(key: string): Locator {
    return this.getSharingField(key).locator('app-pair-key');
  }

  /**
   * Находит название компании владельца в поле "Owner".
   * @returns Локатор значения поля.
   */
  get ownerValue(): Locator {
    return this.getSharingField(data.ownerKey).locator('.owner__company-name');
  }

  /**
   * Находит содержимое поля "Uses left": число и ссылку "Request more".
   * @returns Локатор контейнера значения.
   */
  get usesLeftValue(): Locator {
    return this.getSharingField(data.usesLeftKey).locator('.owner__uses-left');
  }

  /**
   * Находит ссылку "Request more" в поле "Uses left".
   * @returns Локатор ссылки.
   */
  get requestMoreLink(): Locator {
    return this.usesLeftValue.locator('.owner__uses-request-more');
  }

  /**
   * Находит плашку рейт-тега в панели действий блока.
   * @returns Локатор названия рейт-тега.
   */
  get sharingRateTag(): Locator {
    return this.sharingBlock.locator(
      'app-ecu-profile-rate-picker > div.rate-label app-rate-label-name',
    );
  }

  /**
   * Читает число в поле "Uses left" без текста ссылки "Request more".
   * @returns Отображаемое значение поля.
   */
  async readUsesLeft(): Promise<string> {
    return test.step(`Прочитать значение поля [локатор=${this.usesLeftValue}]`, () =>
      this.usesLeftValue.evaluate((element) =>
        [...element.childNodes]
          .filter((node) => node.nodeType === Node.TEXT_NODE)
          .map((node) => node.textContent ?? '')
          .join('')
          .trim(),
      ));
  }

  /**
   * Выполняет Preconditions: вход техником A, поиск id профиля "AAT-REAL B rated" по имени в списке
   * PUBLIC; стартовая страница — вкладка "TECH-TO-TECH SHARING (0)" этого профиля с блоком данных.
   */
  async prepareSharedSharingBlockCase(): Promise<void> {
    await this.logIn();
    const profile = { id: await this.findFolderProfileId('public', data.profileName) };
    await this.openRoute(`${data.routes.publicFolder}/profile/${profile.id}/sharing`);
    await this.waitForSlowElement(
      this.page
        .locator('app-breadcrumbs .breadcrumb-item-last')
        .filter({ hasText: formatExactText(data.profileName) }),
    );
    await this.waitForSlowElement(this.sharingTab.filter({ hasText: data.sharingTabLabel }));
    await this.waitForSlowElement(this.usesLeftValue);
  }

  /**
   * Сценарий AA-900356-001: блок данных расшаренного профиля показывает владельца, остаток uses,
   * рейт-тег и ссылку "Request more".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkSharedSharingBlock({
    sharedSharingBlockPage: page,
    expectedResult,
  }: SharedSharingBlockFixtures): Promise<void> {
    // Шаг 1: просмотреть блок данных расшаренного профиля.

    // Проверка 1.1: поля "Owner" и "Uses left", плашка "Rate C" и ссылка "Request more".
    await page.checkVisibility(
      [
        page.getSharingFieldKey(data.ownerKey),
        page.getSharingFieldKey(data.usesLeftKey),
        page.sharingRateTag,
        page.requestMoreLink,
      ],
      data.expected.blockFields,
    );
    await page.checkText(
      page.getSharingFieldKey(data.ownerKey),
      formatExactText(data.ownerKey),
      data.expected.blockFields,
    );
    await page.checkText(
      page.getSharingFieldKey(data.usesLeftKey),
      formatExactText(data.usesLeftKey),
      data.expected.blockFields,
    );
    await page.checkText(
      page.sharingRateTag,
      formatExactText(data.rateTag),
      data.expected.blockFields,
    );
    await page.checkText(
      page.requestMoreLink,
      formatExactText(data.requestMoreLink),
      data.expected.blockFields,
    );

    // Проверка 1.2: "Owner" — компания техника-владельца.
    await page.checkText(page.ownerValue, formatExactText(data.ownerCompany), data.expected.owner);

    // Проверка 1.3: "Uses left" — остаток использований профиля.
    await page.checkText(
      page.usesLeftValue,
      new RegExp(`^\\s*${data.usesLeft}\\s+${data.requestMoreLink}\\s*$`),
      expectedResult,
    );
    await page.checkEqual(
      await page.readUsesLeft(),
      String(data.usesLeft),
      'значение поля "Uses left"',
      expectedResult,
    );
  }
}
