import { test, type Locator, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_SHARED_RATE_CHANGE as data } from '../testdata/ecuProfileSharedRateChange.js';
import { EcuProfileCreationPage } from './EcuProfileCreationPage.w2.js';
import { findSeededProfile } from '../testdata/seededProfiles.js';

type SharedRateChangeFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileSharedRateChangeFixtures.js').test>[2]
>[0];

/** Рейт-тег из ответа GET /api/ecuProfileRates. */
type RateTag = { id: number; name: string; description: string | null };

/** Запись техника из ответа списка "SHARED BY ME". */
type SharedByMeRecord = { companyId?: number; companyEmail?: string };

/** Ответ списка шар записи техника: Cal ID и число расшаренных профилей. */
type RecipientSharesBody = { records?: { name?: string }[] };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Разбирает ответ GET /api/ecuProfileRates: массив рейт-тегов либо объект с массивом.
 * @param body Тело ответа.
 * @returns Рейт-теги с id, именем и описанием.
 */
function parseRateList(body: unknown): RateTag[] {
  const container = (body ?? {}) as Record<string, unknown>;
  const list: unknown = Array.isArray(body) ? body : Object.values(container).find(Array.isArray);
  if (!Array.isArray(list))
    throw new Error(`Ответ ${data.api.rates} не содержит списка рейт-тегов`);
  return list.map((item: unknown) => {
    const rate = item as { id?: unknown; name?: unknown; description?: unknown };
    if (typeof rate.id !== 'number' || typeof rate.name !== 'string')
      throw new Error(`Рейт-тег без id или имени в ответе ${data.api.rates}`);
    return {
      id: rate.id,
      name: rate.name,
      description: typeof rate.description === 'string' ? rate.description : null,
    };
  });
}

/**
 * Сортирует имена рейт-тегов для сравнения наборов без учёта порядка.
 * @param names Имена рейт-тегов.
 * @returns Отсортированная копия массива.
 */
function sortNames(names: string[]): string[] {
  return [...names].sort((left, right) => left.localeCompare(right));
}

/**
 * Столбец "Rate" PUBLIC папки Cal ID F_SUPERDUTY_1112_67LCA, дропдаун рейт-тегов, окно
 * "Confirm CHANGING RATE" и шара профиля технику B через окно "My shared ECU profiles" (AA-900290-001).
 */
export class EcuProfileSharedRateChangePage extends EcuProfileCreationPage {
  private caseProfileId: number | undefined;

  private recipientCompanyId: number | undefined;

  /** Профиль расшарен технику B подготовкой кейса — Cleanup снимает шару. */
  private sharedByFixture = false;

  private rateTags: RateTag[] = [];

  /**
   * Возвращает id профиля кейса, найденный в Preconditions.
   * @returns Идентификатор профиля.
   */
  get profileIdOfCase(): number {
    if (this.caseProfileId === undefined) throw new Error('Профиль кейса не найден');
    return this.caseProfileId;
  }

  /**
   * Возвращает рейт-теги стенда, прочитанные в Preconditions.
   * @returns Рейт-теги из GET /api/ecuProfileRates.
   */
  get rateList(): RateTag[] {
    if (!this.rateTags.length) throw new Error('Рейт-теги стенда не прочитаны');
    return this.rateTags;
  }

  /**
   * Находит строку профиля кейса в PUBLIC папке Cal ID.
   * @returns Локатор строки таблицы.
   */
  get caseRow(): Locator {
    return this.getProfileRowById(this.profileIdOfCase);
  }

  /**
   * Находит плашку текущего рейт-тега в столбце "Rate" строки профиля (без пунктов дропдауна).
   * @returns Локатор названия рейт-тега.
   */
  get currentRate(): Locator {
    return this.caseRow.locator('app-ecu-profile-rate-picker > div.rate-label app-rate-label-name');
  }

  /**
   * Находит описание текущего рейт-тега в столбце "Rate" строки профиля.
   * @returns Локатор описания рейт-тега.
   */
  get currentRateDescription(): Locator {
    return this.caseRow.locator(
      'app-ecu-profile-rate-picker > div.rate-label app-rate-label-description',
    );
  }

  /**
   * Находит текст описания текущего рейт-тега; полное описание лежит в его атрибуте title.
   * @returns Локатор текста описания.
   */
  get currentRateDescriptionText(): Locator {
    return this.currentRateDescription.locator('.truncated-text');
  }

  /**
   * Находит открытый дропдаун рейт-тегов.
   * @returns Локатор контейнера дропдауна.
   */
  get openedRatesDropdown(): Locator {
    return this.page.locator('.rates-container_opened');
  }

  /**
   * Находит тогглы рейт-тегов открытого дропдауна.
   * @returns Локатор тогглов.
   */
  get dropdownToggles(): Locator {
    return this.openedRatesDropdown.locator('.rate-item app-radio');
  }

  /**
   * Находит названия рейт-тегов открытого дропдауна.
   * @returns Локатор названий.
   */
  get dropdownRateNames(): Locator {
    return this.openedRatesDropdown.locator('.rate-item app-rate-label-name');
  }

  /**
   * Находит тоггл рейт-тега в открытом дропдауне.
   * @param tag Название рейт-тега.
   * @returns Локатор тоггла.
   */
  getRateToggle(tag: string): Locator {
    return this.openedRatesDropdown
      .locator('.rate-item')
      .filter({ has: this.page.locator('app-rate-label-name', { hasText: formatExactText(tag) }) })
      .locator('app-radio');
  }

  /**
   * Находит содержимое окна "Confirm CHANGING RATE".
   * @returns Локатор содержимого окна.
   */
  get confirmModal(): Locator {
    return this.page.locator('app-rate-change-confirm .modal-adaptive-content-holder');
  }

  /**
   * Находит заголовок окна "Confirm CHANGING RATE".
   * @returns Локатор заголовка.
   */
  get confirmModalTitle(): Locator {
    return this.confirmModal.locator('.title');
  }

  /**
   * Находит иконки рейт-тегов окна "Confirm CHANGING RATE" (старый и новый тег).
   * @returns Локатор иконок.
   */
  get confirmModalIcons(): Locator {
    return this.confirmModal.locator('.rate-with-arrow app-rate-label-name');
  }

  /**
   * Находит кнопку "Confirm" окна "Confirm CHANGING RATE".
   * @returns Локатор кнопки.
   */
  get confirmModalButton(): Locator {
    return this.confirmModal
      .locator('app-button')
      .filter({ hasText: formatExactText(data.confirmButton) });
  }

  /**
   * Находит счётчик "N profiles" записи Cal ID кейса в списке шар техника B.
   * @returns Локатор счётчика.
   */
  get calIdCountCell(): Locator {
    return this.page
      .locator('app-sharing-cal-id-list app-table-body-row')
      .filter({ has: this.page.locator('.calid', { hasText: formatExactText(data.calId) }) })
      .locator('.calid-count');
  }

  /**
   * Находит окно "My shared ECU profiles".
   * @returns Локатор содержимого окна.
   */
  get profilesModal(): Locator {
    return this.page.locator('app-ecu-profiles-shared-by-me .modal-adaptive-content-holder');
  }

  /**
   * Находит список "ALREADY SHARED" окна.
   * @returns Локатор списка.
   */
  get alreadySharedList(): Locator {
    return this.profilesModal.locator('app-shared-by-me-ecu-profiles-list').filter({
      has: this.page.locator('.shared-by-me-ecu-profiles-list__title._shared'),
    });
  }

  /**
   * Находит список "AVAILABLE FOR SHARING" окна.
   * @returns Локатор списка.
   */
  get availableList(): Locator {
    return this.profilesModal.locator('app-shared-by-me-ecu-profiles-list').filter({
      has: this.page.locator('.shared-by-me-ecu-profiles-list__title._to-share'),
    });
  }

  /**
   * Находит кнопку "Done" окна.
   * @returns Локатор кнопки.
   */
  get doneButton(): Locator {
    return this.profilesModal.locator('app-button.done-button');
  }

  /**
   * Находит строку профиля кейса в списке окна "My shared ECU profiles".
   * @param list Список "ALREADY SHARED" или "AVAILABLE FOR SHARING".
   * @returns Локатор строки профиля.
   */
  findModalProfile(list: Locator): Locator {
    return list.locator(`li._ecu-profile[title="${data.profileName}"]`);
  }

  /**
   * Находит кнопку шаринга профиля кейса в списке окна в заданном состоянии.
   * @param list Список окна.
   * @param state Класс состояния: "_to-share" ("Share") или "_to-unshare" ("Unshare").
   * @returns Локатор кнопки.
   */
  findModalShareButton(list: Locator, state: '_to-share' | '_to-unshare'): Locator {
    return this.findModalProfile(list).locator(
      `.share-ecu-profiles-and-folders-tree__share-button.${state}`,
    );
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
   * Ставит ожидание ответа API с методом и точным путём до действия, которое его вызывает.
   * @param method HTTP-метод запроса.
   * @param pathname Путь API.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startApiWait(method: string, pathname: string): () => Promise<Response> {
    return this.startSlowResponseWait(
      `${method} ${pathname}`,
      (response) =>
        response.request().method() === method && new URL(response.url()).pathname === pathname,
      data.slowResponseTimeoutMs,
    );
  }

  /**
   * Ставит ожидание PUT /api/ECUProfile/<id>/RateTag профиля кейса.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startRateTagWait(): () => Promise<Response> {
    const path = `${data.api.profile}${this.profileIdOfCase}${data.api.rateTag}`;
    return this.startApiWait('PUT', path);
  }

  /**
   * Читает рейт-теги стенда через GET /api/ecuProfileRates.
   * @returns Рейт-теги стенда.
   */
  async readRateTags(): Promise<RateTag[]> {
    const body = await test.step(`Прочитать рейт-теги стенда [путь=${data.api.rates}]`, () =>
      this.page.evaluate(async (url) => {
        // Метка времени и no-store исключают кэшированный список.
        const response = await fetch(`${url}?t=${Date.now()}`, { cache: 'no-store' });
        if (!response.ok) throw new Error(`Рейт-теги: HTTP ${response.status}`);
        return (await response.json()) as unknown;
      }, data.api.rates));
    return parseRateList(body);
  }

  /**
   * Читает названия рейт-тегов открытого дропдауна.
   * @returns Названия без пробелов по краям.
   */
  async readDropdownRateNames(): Promise<string[]> {
    const locator = this.dropdownRateNames;
    const names = await test.step(`Прочитать рейт-теги дропдауна [локатор=${locator}]`, () =>
      locator.allTextContents());
    return names.map((name) => name.trim());
  }

  /**
   * Открывает PUBLIC папку Cal ID, находит профиль кейса по имени и дожидается его плашки рейт-тега.
   */
  async openCaseFolder(): Promise<void> {
    await this.openFolder('public');
    const matches = [findSeededProfile(data.profileName)].filter(
      (profile) => profile !== undefined,
    );
    const [profile] = matches;
    if (matches.length !== 1 || !profile)
      throw new Error(
        `Профилей ${data.profileName} в PUBLIC ${data.calId}: ${matches.length}, ожидался 1`,
      );
    this.caseProfileId = profile.id;
    await this.waitForSlowElement(this.currentRate);
  }

  /**
   * Назначает профилю кейса рейт-тег через дропдаун столбца "Rate"; для расшаренного профиля
   * подтверждает смену в окне "Confirm CHANGING RATE".
   * @param tag Название рейт-тега.
   */
  async applyRateTag(tag: string): Promise<void> {
    const current = await test.step(`Прочитать рейт-тег [профиль=${data.profileName}]`, async () =>
      ((await this.currentRate.textContent()) ?? '').trim());
    if (current === tag) return;
    await this.click(this.currentRate);
    await this.waitFor(this.openedRatesDropdown);
    const path = `${data.api.profile}${this.profileIdOfCase}${data.api.rateTag}`;
    const savedResponse = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' && new URL(response.url()).pathname === path,
      { timeout: data.slowResponseTimeoutMs },
    );
    savedResponse.catch(() => undefined);
    await this.click(this.getRateToggle(tag));
    const confirmShown = this.confirmModalButton
      .waitFor({ timeout: data.slowResponseTimeoutMs })
      .then(
        () => true,
        () => false,
      );
    const needsConfirm =
      await test.step(`Дождаться смены рейт-тега или окна подтверждения [тег=${tag}]`, () =>
        Promise.race([savedResponse.then(() => false), confirmShown]));
    if (needsConfirm) await this.click(this.confirmModalButton);
    const response = await test.step(`Дождаться HTTP-ответа [путь=${path}]`, () => savedResponse);
    await this.checkEqual(response.ok(), true, `смена рейт-тега на ${tag} принята стендом`);
    await this.waitFor(this.currentRate.filter({ hasText: formatExactText(tag) }));
  }

  /**
   * Открывает вкладку "SHARED BY ME" и запоминает id компании техника B из ответа списка.
   */
  async openSharedByMe(): Promise<void> {
    // Уход со страницы: иначе ожидание списка шар поймает ответ старой страницы без тела.
    await this.openRoute(data.routes.customers);
    const listed = this.startApiWait('GET', data.api.sharedByMe);
    await this.openRoute(data.routes.sharedByMe);
    const body = (await (await listed()).json()) as { records?: SharedByMeRecord[] };
    await test.step(`Запомнить запись техника B [учётная_запись=${'TECH_B_EMAIL'}]`, () => {
      const email = data.readRecipientEmail().toLowerCase();
      const record = (body.records ?? []).find(
        (item) => item.companyEmail?.toLowerCase() === email,
      );
      if (record?.companyId === undefined)
        throw new Error('Предусловие не выполнено: техника B нет в списке SHARED BY ME');
      this.recipientCompanyId = record.companyId;
    });
  }

  /**
   * Открывает список шар техника B и проверяет, что у него есть запись Cal ID кейса.
   */
  async openRecipientShares(): Promise<void> {
    if (this.recipientCompanyId === undefined) throw new Error('Запись техника B не прочитана');
    const path = `${data.api.sharedByMe}/${this.recipientCompanyId}`;
    const loaded = this.startApiWait('GET', path);
    await this.openRoute(`${data.routes.sharedByMe}/${this.recipientCompanyId}`);
    const body = (await (await loaded()).json()) as RecipientSharesBody;
    if (!(body.records ?? []).some((record) => record.name === data.calId))
      throw new Error(`Предусловие не выполнено: у техника B нет записи Cal ID ${data.calId}`);
    await this.waitForSlowElement(this.calIdCountCell);
  }

  /**
   * Нажимает "N profiles" записи Cal ID и дожидается окна "My shared ECU profiles" со строкой профиля кейса.
   */
  async openProfilesModal(): Promise<void> {
    const lists = this.startApiWait('POST', data.api.sharedByMeProfiles);
    await this.click(this.calIdCountCell);
    await lists();
    await this.waitForSlowElement(this.profilesModal);
    await this.loadLazyListRow(
      this.availableList,
      this.findModalProfile(this.alreadySharedList).or(this.findModalProfile(this.availableList)),
    );
    await this.waitForSlowElement(
      this.findModalProfile(this.alreadySharedList).or(this.findModalProfile(this.availableList)),
    );
  }

  /**
   * Нажимает "Done" окна и дожидается сохранения шары и закрытия окна.
   */
  async submitDone(): Promise<void> {
    await this.submitUntilAccepted(
      this.doneButton,
      () => this.startApiWait('PUT', data.api.share),
      'изменение шары принято стендом',
    );
    await this.waitFor(this.profilesModal, 'detached');
  }

  /**
   * Открывает окно "My shared ECU profiles" записи Cal ID кейса у техника B.
   */
  async openRecipientProfilesModal(): Promise<void> {
    await this.openSharedByMe();
    await this.openRecipientShares();
    await this.openProfilesModal();
  }

  /**
   * Расшаривает профиль кейса технику B через окно "My shared ECU profiles", если шары ещё нет.
   */
  async ensureProfileShared(): Promise<void> {
    await this.openRecipientProfilesModal();
    if (await this.findModalProfile(this.alreadySharedList).count()) return;
    // Шара может сохраниться, даже если ответ не дождались: Cleanup должен её снять.
    this.sharedByFixture = true;
    await this.click(this.findModalShareButton(this.availableList, '_to-share'));
    await this.waitFor(this.findModalShareButton(this.availableList, '_to-unshare'));
    await this.submitDone();
  }

  /**
   * Снимает шару профиля кейса технику B, если её создала подготовка кейса.
   */
  async removeFixtureShare(): Promise<void> {
    if (!this.sharedByFixture) return;
    await this.openRecipientProfilesModal();
    if (!(await this.findModalProfile(this.alreadySharedList).count())) return;
    await this.click(this.findModalShareButton(this.alreadySharedList, '_to-unshare'));
    await this.waitFor(this.findModalShareButton(this.alreadySharedList, '_to-share'));
    await this.submitDone();
    this.sharedByFixture = false;
  }

  /**
   * Выполняет Preconditions: вход техником A, шара "AAT-REAL ECMTCM public" технику B,
   * рейт-тег "Unrated" и стартовая страница — PUBLIC папка Cal ID F_SUPERDUTY_1112_67LCA.
   */
  async prepareSharedRateChangeCase(): Promise<void> {
    await this.logIn();
    await this.ensureProfileShared();
    await this.openCaseFolder();
    await this.applyRateTag(data.initialRate);
    this.rateTags = await this.readRateTags();
    if (!this.rateTags.some((rate) => rate.name === data.newRate))
      throw new Error(`Нет рейт-тега ${data.newRate} в ${data.api.rates}`);
    await this.openCaseFolder();
    await this.waitFor(this.currentRate.filter({ hasText: formatExactText(data.initialRate) }));
  }

  /**
   * Выполняет Cleanup: возвращает профилю рейт-тег "Unrated" и снимает шару, созданную подготовкой.
   */
  async restoreSharedRateChangeCase(): Promise<void> {
    if (this.page.isClosed()) return;
    await cleanUpAll([
      async () => {
        // Без найденного id подготовка не дошла до профиля.
        if (this.caseProfileId === undefined) return;
        await this.openCaseFolder();
        await this.applyRateTag(data.initialRate);
      },
      () => this.removeFixtureShare(),
    ]);
  }

  /**
   * Проверяет описание нового рейт-тега в столбце "Rate": заданное описание видно в title,
   * без описания блока описания нет.
   * @param expectedResult Пункт Expected results кейса.
   */
  async checkRateDescription(expectedResult: string): Promise<void> {
    const rate = this.rateList.find((item) => item.name === data.newRate);
    if (rate?.description) {
      await this.checkVisibility(this.currentRateDescriptionText, expectedResult);
      await this.checkAttribute(
        this.currentRateDescriptionText,
        'title',
        rate.description,
        {},
        expectedResult,
      );
    } else await this.checkElementCount(this.currentRateDescription, 0, expectedResult);
  }

  /**
   * Сценарий AA-900290-001: плашка "Unrated" открывает дропдаун всех рейт-тегов, тоггл "Rate A" —
   * окно "Confirm CHANGING RATE", "Confirm" закрывает окно и меняет рейт-тег в столбце "Rate".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkSharedRateChangeConfirm({
    sharedRateChangePage: page,
    expectedResult,
  }: SharedRateChangeFixtures): Promise<void> {
    const apiNames = page.rateList.map((rate) => rate.name);

    // Шаг 1: плашка рейт-тега "Unrated" в столбце "Rate".
    await page.click(page.currentRate);

    // Проверка 1.1: открывается дропдаун со всеми рейт-тегами.
    await page.checkVisibility(page.openedRatesDropdown, data.expected.dropdown);
    await page.checkElementCount(page.dropdownToggles, apiNames.length, data.expected.dropdown);
    await page.checkDeepEqual(
      sortNames(await page.readDropdownRateNames()),
      sortNames(apiNames),
      `рейт-теги дропдауна и ${data.api.rates}`,
      data.expected.dropdown,
    );

    // Шаг 2: тоггл рейт-тега "Rate A".
    const saved = page.startRateTagWait();
    await page.click(page.getRateToggle(data.newRate));

    // Проверка 2.1: окно "Confirm CHANGING RATE" с иконками "Unrated" и "Rate A".
    await page.checkVisibility(page.confirmModal, data.expected.confirmModal);
    await page.checkText(page.confirmModalTitle, data.confirmTitle, data.expected.confirmModal);
    await page.checkElementCount(page.confirmModalIcons, 2, data.expected.confirmModal);
    await page.checkText(
      page.confirmModalIcons.nth(0),
      data.icons.initial.text,
      data.expected.confirmModal,
    );
    await page.checkClass(
      page.confirmModalIcons.nth(0),
      data.icons.initial.colorClass,
      data.expected.confirmModal,
    );
    await page.checkText(
      page.confirmModalIcons.nth(1),
      data.icons.next.text,
      data.expected.confirmModal,
    );
    await page.checkClass(
      page.confirmModalIcons.nth(1),
      data.icons.next.colorClass,
      data.expected.confirmModal,
    );
    // Смена требует подтверждения: пока окно открыто, в столбце "Rate" остаётся исходный рейт-тег.
    await page.checkText(page.currentRate, formatExactText(data.initialRate));

    // Шаг 3: кнопка "Confirm".
    await page.click(page.confirmModalButton);
    const response = await saved();
    await page.checkEqual(response.ok(), true, 'смена рейт-тега принята стендом');

    // Проверка 3.1: модальное окно закрывается.
    await page.checkElementCount(page.confirmModal, 0, data.expected.modalClosed);

    // Проверка 3.2: в столбце "Rate" рейт-тег "Rate A" и его описание, если оно задано.
    await page.checkText(page.currentRate, formatExactText(data.newRate), expectedResult);
    await page.checkRateDescription(expectedResult);
  }
}
