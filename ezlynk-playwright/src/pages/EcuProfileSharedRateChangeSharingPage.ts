import { test, type Locator, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_SHARED_RATE_CHANGE_SHARING as data } from '../testdata/ecuProfileSharedRateChangeSharing.js';
import { isRunName } from '../testdata/runData.js';
import { formatExactText } from './EcuProfileReplacePage.js';
import { EcuProfileSharedRateChangeInfoPage } from './EcuProfileSharedRateChangeInfoPage.js';
import { findSeededProfile } from '../testdata/seededProfiles.js';

type SharedRateChangeSharingFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileSharedRateChangeSharingFixtures.js').test>[2]
>[0];

/** Профиль из ответа списка папки Cal ID. */
type ListedProfile = { id: number; name: string };

/** Иконка рейт-тега в окне подтверждения: буква и CSS-класс цвета. */
type RateIcon = { text: RegExp; colorClass: RegExp };

/**
 * Сортирует имена рейт-тегов для сравнения наборов без учёта порядка.
 * @param names Имена рейт-тегов.
 * @returns Отсортированная копия массива.
 */
function sortNames(names: string[]): string[] {
  return [...names].sort((left, right) => left.localeCompare(right));
}

/**
 * Строит ожидаемую иконку рейт-тега: "Rate A" → "A" и color-a, "Unrated" → "U" и color-u.
 * @param name Название рейт-тега.
 * @returns Регулярные выражения буквы и класса цвета.
 */
function buildRateIcon(name: string): RateIcon {
  const letter = /^Rate\s+(\S+)$/.exec(name)?.[1] ?? name.charAt(0);
  const escaped = letter.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return {
    text: new RegExp(`^\\s*${escaped}\\s*$`),
    colorClass: new RegExp(`(^|\\s)color-${escaped.toLowerCase()}(\\s|$)`),
  };
}

/**
 * Блок sharing вкладки "TECH-TO-TECH SHARING (X)": плашка рейт-тега, дропдаун и окно
 * "Confirm CHANGING RATE" кейса AA-900363-001; подготовка (собственная public-копия, шара технику B)
 * и уборка. Локаторы рейт-тега и окна наследуются от кейса AA-900342-001 через поле rateField.
 */
export class EcuProfileSharedRateChangeSharingPage extends EcuProfileSharedRateChangeInfoPage {
  /** Идентификатор собственной копии кейса. */
  private sharingProfileId: number | undefined;

  /** Исходный рейт-тег, записанный перед шагом 1. */
  private recordedRate: string | undefined;

  /** Шара технику B создана в Preconditions: Cleanup её снимает. */
  private shareCreated = false;

  /** Техник вошёл: Cleanup имеет смысл. */
  private sessionStarted = false;

  /**
   * Находит блок sharing вкладки "TECH-TO-TECH SHARING (X)" — контейнер плашки рейт-тега.
   * @returns Локатор блока.
   */
  override get rateField(): Locator {
    return this.page.locator('app-ecu-profile-sharing');
  }

  /**
   * Находит плашку техника B в блоке sharing.
   * @returns Локатор плашки.
   */
  get recipientPlate(): Locator {
    return this.rateField.locator('app-list-item.share-row').filter({
      has: this.page.locator('.company-name', { hasText: formatExactText(data.recipientName) }),
    });
  }

  /**
   * Находит содержимое окна "STOP SHARING ECU PROFILE".
   * @returns Локатор окна.
   */
  get stopSharingModal(): Locator {
    return this.page.locator('app-confirm-modal .modal-adaptive-content-holder');
  }

  /**
   * Находит строку копии кейса в секции окна "MY SHARED ECU PROFILES".
   * @param section Класс заголовка секции: "_shared" (ALREADY SHARED) или "_to-share" (AVAILABLE).
   * @returns Локатор строки профиля.
   */
  override getModalProfile(section: '_shared' | '_to-share'): Locator {
    return this.profilesModal
      .locator('app-shared-by-me-ecu-profiles-list')
      .filter({ has: this.page.locator(`.shared-by-me-ecu-profiles-list__title.${section}`) })
      .locator(`li._ecu-profile[title="${data.profileName}"]`);
  }

  /**
   * Возвращает идентификатор собственной копии кейса.
   * @returns Идентификатор профиля.
   */
  override get profileIdOfCase(): number {
    if (this.sharingProfileId === undefined) throw new Error('Копия кейса не создана');
    return this.sharingProfileId;
  }

  /**
   * Возвращает исходный рейт-тег, записанный перед шагом 1.
   * @returns Название рейт-тега.
   */
  get initialRate(): string {
    if (this.recordedRate === undefined) throw new Error('Исходный рейт-тег не записан');
    return this.recordedRate;
  }

  /**
   * Возвращает новый рейт-тег по данным кейса: "Rate A", если исходный не "Rate A", иначе "Rate B".
   * @returns Название рейт-тега.
   */
  get newRate(): string {
    return this.initialRate === data.rateA ? data.rateB : data.rateA;
  }

  /**
   * Ставит ожидание ответа стенда для шагов базовых классов (копирование, публикация): стенд
   * публикует копию дольше минуты, поэтому ожидание не короче data.slowResponseTimeoutMs.
   * @param description Путь API для названия шага.
   * @param predicate Условие выбора ответа.
   * @param timeout Сколько ждать ответа по мнению базового класса.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  override startSlowResponseWait(
    description: string,
    predicate: (response: Response) => boolean,
    timeout: number,
  ): () => Promise<Response> {
    return super.startSlowResponseWait(
      description,
      predicate,
      Math.max(timeout, data.slowResponseTimeoutMs),
    );
  }

  /**
   * Читает профили корня PUBLIC папки Cal ID через API списка (take=500).
   * @returns Профили корня папки.
   */
  override async readPublicProfiles(): Promise<ListedProfile[]> {
    const path = data.api.publicList;
    return test.step(`Прочитать список папки [путь=${path}]`, async () => {
      const response = await this.page.request.get(new URL(path, data.readBaseUrl()).href, {
        timeout: data.slowResponseTimeoutMs,
      });
      if (!response.ok()) throw new Error(`GET ${path}: HTTP ${response.status()}`);
      return ((await response.json()) as { profiles?: ListedProfile[] }).profiles ?? [];
    });
  }

  /** Удаляет копии кейса этого прогона (имя с меткой прогона) из PUBLIC папки Cal ID. */
  override async deleteRunProfiles(): Promise<void> {
    const leftovers = (await this.readPublicProfiles()).filter(
      (item) => item.name === data.profileName && isRunName(item.name),
    );
    for (const leftover of leftovers) await this.deleteProfileById(leftover.id);
  }

  /** Открывает вкладку "TECH-TO-TECH SHARING (X)" копии кейса и дожидается плашки рейт-тега. */
  override async openCaseProfile(): Promise<void> {
    await this.openRoute(data.routes.buildSharing(this.profileIdOfCase));
    await this.waitForSlowElement(
      this.breadcrumbLast.filter({ hasText: formatExactText(data.profileName) }),
    );
    await this.waitForSlowElement(this.currentRateTag);
  }

  /** Cleanup: "Unshare" на плашке техника B → "Stop sharing" окна "STOP SHARING ECU PROFILE". */
  async removeRecipientShare(): Promise<void> {
    await this.openCaseProfile();
    if (!(await this.recipientPlate.count())) return;
    await this.hover(this.recipientPlate);
    await this.click(this.recipientPlate.locator('.unshare-button .g-button-link'));
    await this.waitFor(this.stopSharingModal);
    const sharesPath = data.api.buildProfileShares(this.profileIdOfCase);
    const deleted = this.startSlowResponseWait(
      sharesPath,
      (response) =>
        response.request().method() === 'DELETE' && new URL(response.url()).pathname === sharesPath,
      data.slowResponseTimeoutMs,
    );
    await this.click(
      this.stopSharingModal
        .locator('app-button')
        .filter({ hasText: formatExactText(data.texts.stopSharing) }),
    );
    const response = await deleted();
    await this.checkEqual(response.ok(), true, 'отмена шары принята стендом');
    await this.waitFor(this.recipientPlate, 'detached');
  }

  /**
   * Выполняет Preconditions: вход техником A, собственная public-копия "AAT-REAL ECMTCM public"
   * с меткой прогона, шара копии технику B; стартовая страница — вкладка sharing копии,
   * исходный рейт-тег записан с плашки.
   */
  async prepareSharedRateChangeSharingCase(): Promise<void> {
    this.sessionStarted = true;
    await this.logInTechnician('TECH_A');
    await this.deleteRunProfiles();
    const source = findSeededProfile(data.sourceProfileName);
    if (!source) throw new Error(`Нет профиля ${data.sourceProfileName} в PUBLIC ${data.calId}`);
    this.sharingProfileId = await this.createPublicProfile(source.id, data.profileName);
    this.shareCreated = true;
    await this.submitRecipientShare();
    await this.openCaseProfile();
    await this.waitForSlowElement(this.recipientPlate);
    const badge = this.currentRateTag;
    const current = await test.step(`Запомнить исходный рейт-тег [локатор=${badge}]`, () =>
      badge.innerText());
    this.recordedRate = current.trim();
  }

  /**
   * Выполняет Cleanup: возвращает записанный рейт-тег (плашка → тоггл → "Confirm"), снимает шару
   * с техника B ("Unshare" → "Stop sharing") и удаляет копию этого прогона.
   */
  async cleanUpSharedRateChangeSharingCase(): Promise<void> {
    if (this.page.isClosed() || !this.sessionStarted) return;
    await cleanUpAll([
      async () => {
        if (this.sharingProfileId === undefined || this.recordedRate === undefined) return;
        await this.openCaseProfile();
        await this.applyRateTag(this.recordedRate);
      },
      async () => {
        if (this.sharingProfileId === undefined || !this.shareCreated) return;
        await this.removeRecipientShare();
      },
      () => this.deleteRunProfiles(),
    ]);
    this.sharingProfileId = undefined;
  }

  /**
   * Проверяет иконку рейт-тега окна "Confirm CHANGING RATE".
   * @param icon Локатор иконки.
   * @param name Название рейт-тега.
   */
  async checkConfirmIcon(icon: Locator, name: string): Promise<void> {
    const expected = buildRateIcon(name);
    await this.checkText(icon, expected.text, data.expected.confirmModal);
    await this.checkClass(icon, expected.colorClass, data.expected.confirmModal);
  }

  /**
   * Сценарий AA-900363-001: плашка рейт-тега блока sharing открывает дропдаун всех рейт-тегов,
   * тоггл нового тега — окно "Confirm CHANGING RATE", "Confirm" закрывает окно и меняет рейт-тег.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkSharedRateChangeOnSharing({
    sharedRateChangeSharingPage: page,
    expectedResult,
  }: SharedRateChangeSharingFixtures): Promise<void> {
    const rates = await page.readRateTags();
    const apiNames = rates.map((rate) => rate.name);
    const { initialRate, newRate } = page;

    // Шаг 1: плашка текущего рейт-тега блока sharing.
    await page.click(page.currentRateTag);

    // Проверка 1.1: открывается дропдаун со всеми рейт-тегами.
    await page.checkVisibility(page.openedRatesDropdown, data.expected.dropdown);
    await page.checkElementCount(page.rateToggles, apiNames.length, data.expected.dropdown);
    await page.checkDeepEqual(
      sortNames(await page.readDropdownRateNames()),
      sortNames(apiNames),
      'рейт-теги дропдауна и списка рейт-тегов стенда',
      data.expected.dropdown,
    );

    // Шаг 2: тоггл нового рейт-тега.
    const saved = page.startRateTagWait();
    await page.click(page.getRateToggle(newRate));

    // Проверка 2.1: окно "Confirm CHANGING RATE" с иконками исходного и нового рейт-тегов.
    await page.checkVisibility(page.confirmModal, data.expected.confirmModal);
    await page.checkText(page.confirmModalTitle, data.confirmTitle, data.expected.confirmModal);
    await page.checkElementCount(page.confirmModalIcons, 2, data.expected.confirmModal);
    await page.checkConfirmIcon(page.confirmModalIcons.nth(0), initialRate);
    await page.checkConfirmIcon(page.confirmModalIcons.nth(1), newRate);
    // Смена требует подтверждения: пока окно открыто, в блоке остаётся исходный рейт-тег.
    await page.checkText(page.currentRateTag, formatExactText(initialRate));

    // Шаг 3: кнопка "Confirm".
    await page.click(page.confirmModalButton);
    const response = await saved;
    await page.checkEqual(response.ok(), true, 'смена рейт-тега принята стендом');

    // Проверка 3.1: модальное окно закрывается.
    await page.checkElementCount(page.confirmModal, 0, data.expected.modalClosed);

    // Проверка 3.2: в блоке sharing новый рейт-тег и его описание, если оно задано.
    const rate = rates.find((item) => item.name === newRate);
    if (!rate) throw new Error(`Нет рейт-тега ${newRate} в списке рейт-тегов стенда`);
    await page.checkText(page.currentRateTag, formatExactText(newRate), expectedResult);
    await page.checkRateDescription(rate, expectedResult);
  }
}
