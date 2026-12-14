import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_RATE_TAG_INFO as data } from '../testdata/ecuProfileRateTagInfo.js';
import { EcuProfileManageTiersAccessPage } from './EcuProfileManageTiersAccessPage.js';

type RateTagInfoFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileRateTagInfoFixtures.js').test>[2]
>[0];

type ProfileListBody = { profiles?: Array<{ id: number; name: string }> };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactPattern(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Поле "PROFILE RATE" модалки "ECU PROFILE INFO" в ECU Editor (кнопка имени профиля →
 * "Profile info") для собственного профиля техника A и профиля, расшаренного техником B.
 */
export class EcuProfileRateTagInfoPage extends EcuProfileManageTiersAccessPage {
  /** Идентификаторы профилей кейса, найденные по имени в Preconditions. */
  private readonly caseProfileIds = new Map<string, number>();

  /**
   * Находит строки таблицы списка Cal ID (папки и профили).
   * @returns Локатор строк таблицы.
   */
  get calIdListRows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Находит последнюю крошку пути списка профилей.
   * @returns Локатор названия последней крошки.
   */
  get lastBreadcrumb(): Locator {
    return this.page.locator('app-breadcrumbs [test-id="breadcrumb_item_last"] .item-title');
  }

  /**
   * Находит модалку "ECU PROFILE INFO" в ECU Editor.
   * @returns Локатор модалки.
   */
  get profileInfoModal(): Locator {
    return this.editorPage.locator('app-modal').filter({
      has: this.editorPage.locator('app-modal-title .title', { hasText: data.modalTitle }),
    });
  }

  /**
   * Находит секцию "PROFILE RATE" модалки "ECU PROFILE INFO".
   * @returns Локатор секции.
   */
  get profileRateSection(): Locator {
    return this.profileInfoModal.locator('app-modal-body-section').filter({
      has: this.editorPage.locator('app-modal-body-title .title', {
        hasText: data.rateSectionTitle,
      }),
    });
  }

  /**
   * Находит рейт-тег в секции "PROFILE RATE".
   * @returns Локатор рейт-тега.
   */
  get profileRateTag(): Locator {
    return this.profileRateSection.locator('app-rate-label app-rate-label-name');
  }

  /**
   * Находит описание рейт-тега в секции "PROFILE RATE".
   * @returns Локатор описания.
   */
  get profileRateDescription(): Locator {
    return this.profileRateSection.locator('app-rate-label app-rate-label-description');
  }

  /**
   * Находит текст описания рейт-тега в секции "PROFILE RATE".
   * @returns Локатор текста описания.
   */
  get profileRateDescriptionText(): Locator {
    return this.profileRateDescription.locator('.truncated-text-inner');
  }

  /**
   * Возвращает идентификатор профиля кейса, найденный в Preconditions.
   * @param name Имя профиля.
   * @returns Идентификатор профиля.
   */
  override getProfileId(name: string): number {
    const id = this.caseProfileIds.get(name);
    if (id === undefined)
      throw new Error(`Идентификатор профиля ${name} не найден в Preconditions`);
    return id;
  }

  /**
   * Находит идентификаторы профилей кейса по точному имени в корне Cal ID вкладки PUBLIC;
   * список читается целиком (в корне больше 100 профилей).
   */
  override async resolveProfileIds(): Promise<void> {
    const path = data.api.publicList;
    const body = await test.step(`Прочитать список профилей [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Список профилей: HTTP ${response.status}`);
        return (await response.json()) as ProfileListBody;
      }, path));
    const profiles = body.profiles ?? [];
    for (const name of [data.ownProfile.name, data.sharedProfile.name]) {
      const matches = profiles.filter((profile) => profile.name === name);
      const [match] = matches;
      if (matches.length !== 1 || !match)
        throw new Error(
          `В PUBLIC ${data.calId} ожидается ровно один профиль "${name}", найдено ${matches.length}`,
        );
      this.caseProfileIds.set(name, match.id);
    }
  }

  /**
   * Открывает список профилей Cal ID на вкладке PUBLIC и дожидается строк профилей.
   */
  async openCalIdList(): Promise<void> {
    await this.openRoute(data.calIdListRoute);
    await this.waitFor(this.calIdListRows.first());
  }

  /**
   * Открывает профиль в ECU Editor, затем "Profile info" меню профиля и дожидается рейт-тега
   * в секции "PROFILE RATE".
   * @param name Имя профиля кейса.
   */
  async openProfileInfoModal(name: string): Promise<void> {
    await this.openProfileInEditor(name);
    await this.openEditorMenu();
    await this.click(this.getEditorMenuOption(data.menu.profileInfo));
    await this.waitFor(this.profileRateTag);
  }

  /**
   * Сценарий AA-900694-001: рейт-тег с описанием у своего профиля, только рейт-тег у профиля техника B.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkRateTagInProfileInfo({
    rateTagInfoPage: page,
    expectedResult,
  }: RateTagInfoFixtures): Promise<void> {
    const { expected, ownProfile, sharedProfile } = data;

    // Шаг 1: список профилей Cal ID.
    await page.openCalIdList();
    await page.checkUrl(page.page, new RegExp(`${data.calIdListRoute}(?:[/?#]|$)`));
    await page.checkTitle(page.page, new RegExp(`^${data.calId} - `));
    await page.checkVisibility(page.calIdListRows.first());
    await page.checkText(
      page.lastBreadcrumb,
      formatExactPattern(data.calId),
      expected.calIdListOpened,
    );

    // Шаг 2: "PROFILE RATE" собственного профиля в "ECU PROFILE INFO".
    await page.openProfileInfoModal(ownProfile.name);
    await page.checkText(
      page.profileRateTag,
      formatExactPattern(ownProfile.rateTag),
      expected.ownTagAndDescription,
    );
    await page.checkText(
      page.profileRateDescriptionText,
      formatExactPattern(ownProfile.rateDescription),
      expected.ownTagAndDescription,
    );

    // Шаг 3: "PROFILE RATE" профиля, расшаренного техником B.
    await page.openProfileInfoModal(sharedProfile.name);
    await page.checkText(
      page.profileRateTag,
      formatExactPattern(sharedProfile.rateTag),
      expected.sharedTag,
    );
    await page.checkElementCount(page.profileRateDescription, 0, expectedResult);
  }
}
