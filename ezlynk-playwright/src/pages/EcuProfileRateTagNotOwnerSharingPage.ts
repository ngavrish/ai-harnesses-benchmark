import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_RATE_TAG_NOT_OWNER_SHARING as data } from '../testdata/ecuProfileRateTagNotOwnerSharing.js';
import { EcuProfileSharedSharingBlockPage } from './EcuProfileSharedSharingBlockPage.js';

/** Попытки открыть страницу профиля до появления хлебных крошек. */
const PROFILE_OPEN_ATTEMPTS = 3;
/** Ожидание хлебных крошек страницы профиля в одной попытке. */
const PROFILE_OPEN_TIMEOUT_MS = 45000;

type RateTagNotOwnerSharingFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileRateTagNotOwnerSharingFixtures.js').test>[2]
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
 * Рейт-тег чужого расшаренного профиля на вкладке "TECH-TO-TECH SHARING" (кейс AA-900364-001).
 * Область поля рейт-тега — блок вкладки, поэтому локаторы плашки и сообщения о запрете
 * наследуются от страницы вкладки INFO без изменений.
 */
export class EcuProfileRateTagNotOwnerSharingPage extends EcuProfileSharedSharingBlockPage {
  /**
   * Находит блок вкладки "TECH-TO-TECH SHARING", внутри которого лежит выбор рейт-тега.
   * @returns Локатор блока вкладки.
   */
  override get rateField(): Locator {
    return this.sharingBlock;
  }

  /**
   * Выполняет Preconditions: вход техником A, поиск id профиля "AAT-REAL B rated" по имени в списке
   * PUBLIC; стартовая страница — вкладка "TECH-TO-TECH SHARING (0)" этого профиля с плашкой рейт-тега.
   */
  async prepareRateTagNotOwnerSharingCase(): Promise<void> {
    await this.logIn();
    const profile = { id: await this.findFolderProfileId('public', data.profileName) };
    const crumb = this.page
      .locator('app-breadcrumbs .breadcrumb-item-last')
      .filter({ hasText: formatExactText(data.profileName) });
    // Под нагрузкой обрывается запрос данных страницы и крошки не появляются: страница открывается заново.
    for (let attempt = 1; attempt <= PROFILE_OPEN_ATTEMPTS; attempt += 1) {
      await this.openRoute(`${data.routes.publicFolder}/profile/${profile.id}/sharing`);
      const shown =
        await test.step(`Дождаться хлебных крошек профиля [профиль=${data.profileName}, попытка=${attempt}]`, () =>
          crumb.waitFor({ timeout: PROFILE_OPEN_TIMEOUT_MS }).then(
            () => true,
            () => false,
          ));
      if (shown) break;
    }
    await this.waitForSlowElement(crumb);
    await this.waitForSlowElement(this.sharingTab.filter({ hasText: data.sharingTabLabel }));
    await this.waitForSlowElement(this.rateTagChip);
  }

  /**
   * Сценарий AA-900364-001: нажатие рейт-тега чужого профиля на вкладке "TECH-TO-TECH SHARING"
   * показывает тултип о запрете и не открывает дропдаун выбора рейт-тегов.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkRateTagNotOwnerOnSharing({
    rateTagNotOwnerSharingPage: page,
    expectedResult,
  }: RateTagNotOwnerSharingFixtures): Promise<void> {
    // Шаг 1: нажать плашку рейт-тега.
    await page.click(page.rateTagChip);

    // Проверка 1.1: рядом с рейт-тегом тултип о запрете изменения.
    await page.checkVisibility(page.rateRestrictMessage, data.expected.restrictTooltip);
    await page.checkText(
      page.rateRestrictMessage,
      formatExactText(data.restrictMessage),
      data.expected.restrictTooltip,
    );

    // Проверка 1.2: ни в одном раскрытом дропдауне рейт-тегов нет пунктов выбора. Сообщение и пункты
    // рендерятся одним шаблоном, поэтому после появления сообщения подсчёт не зависит от гонки.
    await page.checkElementCount(page.rateItems, 0, expectedResult);
  }
}
