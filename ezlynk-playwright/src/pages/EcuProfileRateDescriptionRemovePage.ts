import { ECU_PROFILE_RATE_DESCRIPTION_ADD as shared } from '../testdata/ecuProfileRateDescriptionAdd.js';
import { ECU_PROFILE_RATE_DESCRIPTION_REMOVE as data } from '../testdata/ecuProfileRateDescriptionRemove.js';
import {
  EcuProfileRateDescriptionAddPage,
  formatExactText,
} from './EcuProfileRateDescriptionAddPage.w2.js';

type RateDescriptionRemoveFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileRateDescriptionRemoveFixtures.js').test>[2]
>[0];

/**
 * Удаление описания рейт-тега "Rate B" владельцем в PUBLIC папке Cal ID F_SUPERDUTY_1112_67LCA
 * (AA-900292-003): локаторы, сессия техника B и Cleanup общие с AA-900292-001.
 */
export class EcuProfileRateDescriptionRemovePage extends EcuProfileRateDescriptionAddPage {
  /**
   * Записывает исходное описание "Rate B"; описания кейсов a и b от прерванного прогона считаются пустыми.
   */
  override async recordOriginalDescription(): Promise<void> {
    await super.recordOriginalDescription();
    if (data.leftoverDescriptions.includes(this.originalDescription ?? ''))
      this.originalDescription = '';
  }

  /**
   * Выполняет Preconditions: вход техником A, запись исходных рейт-тегов и описания "Rate B",
   * рейт-тег "Rate B" обоим профилям, описание "AA-900292-description-b" через окно "RATE SETTINGS"
   * с проверкой по API и списку Cal ID, сессия техника B и стартовая страница.
   */
  async prepareRateDescriptionRemoveCase(): Promise<void> {
    await this.logIn();
    await this.recordOwnProfiles();
    await this.recordOriginalDescription();
    await this.openCaseFolder();
    for (const profile of this.ownProfiles) await this.applyRateTag(profile, shared.caseRate);
    await this.applyCaseDescription(data.initialDescription);
    // Без описания b перед шагом 1 шаги 4–5 не доказывают удаление описания.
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
   * Сценарий AA-900292-003: владелец через дропдаун "Rate B" и окно "RATE SETTINGS" очищает описание;
   * описание пропадает у всех его профилей с "Rate B" в дропдауне, списке Cal ID и на "INFO",
   * а у техника B по-прежнему не отображается и не редактируется.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkOwnerRemovesRateDescription({
    rateDescriptionRemovePage: page,
    expectedResult,
  }: RateDescriptionRemoveFixtures): Promise<void> {
    const ownIds = page.ownProfiles.map((profile) => profile.id);

    // Шаги 1–3 с проверками 1.1, 2.1, 3.1.
    await page.checkRateSettingsOpening();

    // Поле содержит описание b из Preconditions: шаг 4 удаляет существующее описание.
    await page.checkValue(page.descriptionInput, data.initialDescription);

    // Шаги 4–5: очистка поля "Description" и "Save".
    await page.fill(page.descriptionInput, '');
    await page.saveRateSettings();

    // Проверка 5.1: модальное окно закрывается.
    await page.checkElementCount(page.settingsModal, 0, data.expected.modalClosed);

    // Проверка 5.2: описание "Rate B" удалено у стенда и у всех собственных профилей с "Rate B".
    await page.checkEqual(
      (await page.readCaseRate()).description,
      null,
      `описание ${shared.caseRate} в ответе ${shared.api.rates}`,
      data.expected.allOwnProfiles,
    );
    for (const id of ownIds) {
      await page.checkText(
        page.getCurrentRate(id),
        formatExactText(shared.caseRate),
        data.expected.allOwnProfiles,
      );
      await page.checkElementCount(page.getCurrentDescription(id), 0, data.expected.allOwnProfiles);
    }

    // Проверка 5.3: описания нет в дропдауне рейт-тегов, в списке профилей Cal ID и на вкладке "INFO".
    if (!(await page.openedRatesDropdown.isVisible()))
      await page.click(page.getCurrentRate(page.mainProfile.id));
    await page.waitFor(page.openedRatesDropdown);
    await page.checkVisibility(page.getRateItem(shared.caseRate), data.expected.everywhere);
    await page.checkElementCount(
      page.getRateItemDescription(shared.caseRate),
      0,
      data.expected.everywhere,
    );
    const listed = await page.openCaseFolder();
    for (const id of ownIds) {
      const profile = listed.find((item) => item.id === id);
      if (!profile?.rate) throw new Error(`Нет профиля ${id} с рейт-тегом в ответе списка Cal ID`);
      await page.checkEqual(
        profile.rate.description ?? null,
        null,
        `описание рейт-тега профиля ${id} в ответе списка Cal ID`,
        data.expected.everywhere,
      );
      await page.checkText(
        page.getCurrentRate(id),
        formatExactText(shared.caseRate),
        data.expected.everywhere,
      );
      await page.checkElementCount(page.getCurrentDescription(id), 0, data.expected.everywhere);
    }
    for (const id of ownIds) {
      await page.openProfileInfo(id);
      await page.checkText(
        page.infoRateName,
        formatExactText(shared.caseRate),
        data.expected.everywhere,
      );
      await page.checkElementCount(page.infoRateDescription, 0, data.expected.everywhere);
    }

    // Проверка 5.4: у техника B описание не отображается и недоступно для редактирования.
    await page.recipient.checkDescriptionHiddenForRecipient(ownIds, expectedResult);
  }
}
