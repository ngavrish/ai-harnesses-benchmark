import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_RATE_TAG_NOT_OWNER_INFO as data } from '../testdata/ecuProfileRateTagNotOwnerInfo.js';
import { EcuProfileRateTagNotOwnerPage } from './EcuProfileRateTagNotOwnerPage.js';

/** Попытки открыть страницу профиля до появления хлебных крошек. */
const PROFILE_OPEN_ATTEMPTS = 3;
/** Ожидание хлебных крошек страницы профиля в одной попытке. */
const PROFILE_OPEN_TIMEOUT_MS = 45000;

type RateTagNotOwnerInfoFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileRateTagNotOwnerInfoFixtures.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/** Поле "Rate" вкладки INFO чужого расшаренного профиля и подготовка кейса AA-900343-001. */
export class EcuProfileRateTagNotOwnerInfoPage extends EcuProfileRateTagNotOwnerPage {
  /**
   * Находит поле "Rate" вкладки INFO.
   * @returns Локатор пары "подпись — содержимое" поля.
   */
  get rateField(): Locator {
    return this.page
      .locator('app-pair')
      .filter({
        has: this.page.locator('app-pair-key', { hasText: formatExactText(data.rateKey) }),
      })
      .first();
  }

  /**
   * Находит плашку текущего рейт-тега поля "Rate" (без содержимого раскрытого блока).
   * @returns Локатор названия рейт-тега.
   */
  get rateTagChip(): Locator {
    return this.rateField.locator(
      'app-ecu-profile-rate-picker > div.rate-label app-rate-label-name',
    );
  }

  /**
   * Находит сообщение о запрете изменения рейт-тега в раскрытом блоке поля "Rate".
   * @returns Локатор сообщения.
   */
  get rateRestrictMessage(): Locator {
    return this.rateField.locator('.rates-container_opened .restrict-message');
  }

  /**
   * Ожидает видимость элемента с увеличенным тайм-аутом для медленных загрузок стенда.
   * @param locator Локатор ожидаемого элемента.
   */
  async waitForSlowElement(locator: Locator): Promise<void> {
    await this.scrollToListRow(locator);
    await test.step(`Дождаться состояния элемента [локатор=${locator}, тайм-аут=${data.slowResponseTimeoutMs}]`, () =>
      locator.waitFor({ state: 'visible', timeout: data.slowResponseTimeoutMs }));
  }

  /**
   * Открывает страницу профиля и дожидается его хлебных крошек; под нагрузкой обрывается запрос
   * данных страницы и крошки не появляются — тогда страница открывается заново.
   * @param path Путь страницы профиля.
   * @param name Имя профиля в крошках.
   */
  async openProfileRoute(path: string, name: string): Promise<void> {
    const crumb = this.page
      .locator('app-breadcrumbs .breadcrumb-item-last')
      .filter({ hasText: formatExactText(name) });
    for (let attempt = 1; attempt <= PROFILE_OPEN_ATTEMPTS; attempt += 1) {
      await this.openRoute(path);
      const shown =
        await test.step(`Дождаться хлебных крошек профиля [профиль=${name}, попытка=${attempt}]`, () =>
          crumb.waitFor({ timeout: PROFILE_OPEN_TIMEOUT_MS }).then(
            () => true,
            () => false,
          ));
      if (shown) return;
    }
    await this.waitForSlowElement(crumb);
  }

  /**
   * Выполняет Preconditions: вход техником A, поиск id профиля "AAT-REAL B rated" по имени в ответе
   * списка PUBLIC; стартовая страница — вкладка INFO этого профиля с плашкой рейт-тега.
   */
  async prepareRateTagNotOwnerInfoCase(): Promise<void> {
    await this.logIn();
    const profile = { id: await this.findFolderProfileId('public', data.profileName) };
    await this.openProfileRoute(
      `${data.routes.publicFolder}/profile/${profile.id}/info`,
      data.profileName,
    );
    await this.waitForSlowElement(this.rateTagChip);
  }

  /**
   * Сценарий AA-900343-001: нажатие рейт-тега чужого профиля на вкладке INFO показывает тултип
   * о запрете и не открывает дропдаун выбора рейт-тегов.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkRateTagNotOwnerOnInfo({
    rateTagNotOwnerInfoPage: page,
    expectedResult,
  }: RateTagNotOwnerInfoFixtures): Promise<void> {
    // Шаг 1: нажать плашку рейт-тега в поле "Rate".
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
