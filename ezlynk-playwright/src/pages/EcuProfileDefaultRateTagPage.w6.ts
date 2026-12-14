import type { Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_DEFAULT_RATE_TAG as data } from '../testdata/ecuProfileDefaultRateTag.w6.js';
import { ECU_PROFILE_PROPRIETARY } from '../testdata/ecuProfileProprietary.w6.js';
import { EcuProfileConfigListScrollPage } from './EcuProfileConfigListScrollPage.w6.js';

type DefaultRateTagFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileDefaultRateTagFixtures.w6.js').test>[2]
>[0];

const { stepTitles } = ECU_PROFILE_PROPRIETARY;

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Шаг "5. Add details" визарда "Create ECU Profile" папки Cal ID (AA-900416-001): рейт-тег по умолчанию.
 * Кейс работает только через UI: ECM-файл скачивается ссылкой "Download", визард проходится кнопками,
 * рейт-тег читается с экрана; профиль не создаётся, поэтому уборка только закрывает визард и удаляет файл.
 */
export class EcuProfileDefaultRateTagPage extends EcuProfileConfigListScrollPage {
  /**
   * Находит заголовок поля "Choose rate tag" видимого шага.
   * @returns Локатор заголовка поля.
   */
  get rateFieldTitle(): Locator {
    return this.activeStep
      .locator('app-modal-body-title .title')
      .filter({ hasText: formatExactText(data.rateFieldTitle) });
  }

  /**
   * Находит выбранный рейт-тег в поле "Choose rate tag" видимого шага.
   * @returns Локатор названия выбранного рейт-тега.
   */
  get selectedRateLabel(): Locator {
    return this.activeStep.locator(
      'app-ecu-profile-rate-dropdown app-dropdown-match-filter app-rate-label-name',
    );
  }

  /**
   * Выполняет Preconditions: вход техником A, ECM-файл, визард на шаге "4. Select configuration"
   * с выбранной "No configuration".
   */
  async prepareDefaultRateTagCase(): Promise<void> {
    await this.logIn();
    await this.saveCaseEcmFile();
    await this.openConfigurationStep(data.profileName);
    await this.click(this.ecmNoConfigItem);
    await this.checkClass(this.ecmNoConfigItem, /\bcheck\b/);
  }

  /**
   * Выполняет Cleanup: закрывает визард без создания профиля и удаляет скачанный файл.
   */
  async cleanUpDefaultRateTagCase(): Promise<void> {
    await cleanUpAll([() => this.closeCreationWizard(), () => this.deleteDownloadedFiles()]);
  }

  /**
   * Сценарий AA-900416-001: "Next" на шаге 4 открывает "5. Add details" (1.1), в поле
   * "Choose rate tag" выбрано "Unrated" (1.2).
   * @param fixtures Визард на шаге "4. Select configuration" и текст последнего пункта.
   */
  static async checkDefaultRateTag({
    defaultRateTagPage: page,
    expectedResult,
  }: DefaultRateTagFixtures): Promise<void> {
    // Шаг 1: нажать "Next".
    await page.clickSettledButton(page.getActiveButton('Next'));
    await page.checkText(page.activeTitle, stepTitles.details, data.expected.detailsStep);

    // 1.2: в поле "Choose rate tag" выбрано "Unrated".
    await page.checkVisibility(page.rateFieldTitle, data.expected.defaultRate);
    await page.checkElementCount(page.selectedRateLabel, 1, data.expected.defaultRate);
    await page.checkText(page.selectedRateLabel, formatExactText(data.defaultRate), expectedResult);
  }
}
