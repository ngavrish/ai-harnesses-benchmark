import { ECU_PROFILE_RATE_DESCRIPTION_ADD as shared } from '../testdata/ecuProfileRateDescriptionAdd.js';
import { ECU_PROFILE_RATE_DESCRIPTION_CHANGE as data } from '../testdata/ecuProfileRateDescriptionChange.js';
import {
  EcuProfileRateDescriptionAddPage,
  formatExactText,
} from './EcuProfileRateDescriptionAddPage.js';

type RateDescriptionChangeFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileRateDescriptionChangeFixtures.js').test>[2]
>[0];

/**
 * Замена описания рейт-тега "Rate B" владельцем в PUBLIC папке Cal ID F_SUPERDUTY_1112_67LCA
 * (AA-900292-002): локаторы, сессия техника B и Cleanup общие с AA-900292-001.
 */
export class EcuProfileRateDescriptionChangePage extends EcuProfileRateDescriptionAddPage {
  /**
   * Записывает исходное описание "Rate B"; описания кейса a и b от прерванного прогона считаются пустыми.
   */
  override async recordOriginalDescription(): Promise<void> {
    await super.recordOriginalDescription();
    const leftovers = [data.initialDescription, data.changedDescription];
    if (leftovers.includes(this.originalDescription ?? '')) this.originalDescription = '';
  }

  /**
   * Выполняет Preconditions: вход техником A, запись исходных рейт-тегов и описания "Rate B",
   * рейт-тег "Rate B" обоим профилям, описание "AA-900292-description-a" через окно "RATE SETTINGS"
   * с проверкой по API и списку Cal ID, сессия техника B и стартовая страница.
   */
  async prepareRateDescriptionChangeCase(): Promise<void> {
    await this.logIn();
    await this.recordOwnProfiles();
    await this.recordOriginalDescription();
    await this.openCaseFolder();
    for (const profile of this.ownProfiles) await this.applyRateTag(profile, shared.caseRate);
    await this.applyCaseDescription(data.initialDescription);
    // Без описания a перед шагом 1 шаги 4–5 не доказывают замену описания.
    await this.checkEqual(
      (await this.readCaseRate()).description ?? '',
      data.initialDescription,
      `описание ${shared.caseRate} перед шагом 1`,
    );
    await this.openRecipientSession();
    await this.recipient.openRecipientCopies(this.ownProfiles.map((profile) => profile.id));
    await this.openCaseFolder();
    for (const profile of this.ownProfiles) {
      await this.waitFor(
        this.getCurrentRate(profile.id).filter({ hasText: formatExactText(shared.caseRate) }),
      );
      await this.checkAttribute(
        this.getCurrentDescription(profile.id).locator('.truncated-text'),
        'title',
        data.initialDescription,
      );
    }
  }

  /**
   * Сценарий AA-900292-002: владелец через дропдаун "Rate B" и окно "RATE SETTINGS" заменяет описание
   * a на b; новое описание видно у всех его профилей с "Rate B" в дропдауне, списке Cal ID и на "INFO",
   * но не у техника B.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkOwnerChangesRateDescription({
    rateDescriptionChangePage: page,
    expectedResult,
  }: RateDescriptionChangeFixtures): Promise<void> {
    const ownIds = page.ownProfiles.map((profile) => profile.id);

    // Шаги 1–3 с проверками 1.1, 2.1, 3.1.
    await page.checkRateSettingsOpening();

    // Поле содержит описание a из Preconditions: шаг 4 заменяет его, а не добавляет новое.
    await page.checkValue(page.descriptionInput, data.initialDescription);

    // Шаги 4–5: замена описания и "Save".
    await page.fill(page.descriptionInput, data.changedDescription);
    await page.saveRateSettings();

    // Проверка 5.1: модальное окно закрывается.
    await page.checkElementCount(page.settingsModal, 0, data.expected.modalClosed);

    // Проверка 5.2: описание "Rate B" изменилось на b у стенда и у всех собственных профилей с "Rate B".
    await page.checkEqual(
      (await page.readCaseRate()).description,
      data.changedDescription,
      `описание ${shared.caseRate} в ответе ${shared.api.rates}`,
      data.expected.allOwnProfiles,
    );
    for (const id of ownIds) {
      await page.checkText(
        page.getCurrentRate(id),
        formatExactText(shared.caseRate),
        data.expected.allOwnProfiles,
      );
      await page.checkAttribute(
        page.getCurrentDescription(id).locator('.truncated-text'),
        'title',
        data.changedDescription,
        {},
        data.expected.allOwnProfiles,
      );
    }

    // Проверка 5.3: новое описание в дропдауне рейт-тегов, в списке профилей Cal ID и на вкладке "INFO".
    if (!(await page.openedRatesDropdown.isVisible()))
      await page.click(page.getCurrentRate(page.mainProfile.id));
    await page.waitFor(page.openedRatesDropdown);
    await page.checkAttribute(
      page.getRateItemDescription(shared.caseRate),
      'title',
      data.changedDescription,
      {},
      data.expected.everywhere,
    );
    await page.openCaseFolder();
    for (const id of ownIds)
      await page.checkAttribute(
        page.getCurrentDescription(id).locator('.truncated-text'),
        'title',
        data.changedDescription,
        {},
        data.expected.everywhere,
      );
    for (const id of ownIds) {
      await page.openProfileInfo(id);
      await page.checkText(
        page.infoRateName,
        formatExactText(shared.caseRate),
        data.expected.everywhere,
      );
      await page.checkText(
        page.infoRateDescription,
        formatExactText(data.changedDescription),
        data.expected.everywhere,
      );
    }

    // Проверка 5.4: у техника B описание не отображается и недоступно для редактирования.
    await page.recipient.checkDescriptionHiddenForRecipient(ownIds, expectedResult);
  }
}
