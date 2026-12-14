import { expect, test, type Locator, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import {
  ECU_PROFILE_SHARED_RATE_CHANGE_INFO as data,
  type SharedRateChangeInfoTechnician,
} from '../testdata/ecuProfileSharedRateChangeInfo.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileReplacePage, formatExactText } from './EcuProfileReplacePage.js';
import { findSeededProfile } from '../testdata/seededProfiles.js';

/** Путь запроса входа по Email и паролю. */
const LOGIN_REQUEST_PATH = '/api/account/login';
/** Сколько раз отправлять форму входа, если шлюз стенда оборвал запрос без ответа. */
const LOGIN_ATTEMPTS = 3;

type SharedRateChangeInfoFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileSharedRateChangeInfoFixtures.js').test>[2]
>[0];

/** Профиль из ответа списка папки Cal ID. */
type ListedProfile = { id: number; name: string };

/** Рейт-тег из ответа списка рейт-тегов техника. */
type RateTag = { id: number; name: string; description: string | null };

/** Запись техника из ответа списка "SHARED BY ME". */
type SharedByMeRecord = { companyId?: number; companyEmail?: string };

/**
 * Проверяет, что адрес — страница портала после выбора режима.
 * @param url Текущий адрес страницы.
 * @returns true для /wp/ без onboarding.
 */
function isPortalUrl(url: URL): boolean {
  return url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding);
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
 * Поле "Rate" вкладки INFO, дропдаун рейт-тегов и окно "Confirm CHANGING RATE" кейса AA-900342-001;
 * подготовка (собственная public-копия, шара технику B, тег "Unrated") и уборка.
 */
export class EcuProfileSharedRateChangeInfoPage extends EcuProfileReplacePage {
  /** Идентификатор собственной копии кейса. */
  private caseProfileId: number | undefined;

  /** Техник вошёл: Cleanup имеет смысл. */
  private loggedIn = false;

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
   * Находит плашку текущего рейт-тега поля "Rate" (без пунктов дропдауна).
   * @returns Локатор названия рейт-тега.
   */
  get currentRateTag(): Locator {
    return this.rateField.locator(
      'app-ecu-profile-rate-picker > div.rate-label app-rate-label-name',
    );
  }

  /**
   * Находит описание текущего рейт-тега поля "Rate" (без пунктов дропдауна).
   * @returns Локатор описания рейт-тега.
   */
  get currentRateDescription(): Locator {
    return this.rateField.locator(
      'app-ecu-profile-rate-picker > div.rate-label app-rate-label-description',
    );
  }

  /**
   * Находит открытый дропдаун рейт-тегов поля "Rate".
   * @returns Локатор контейнера дропдауна.
   */
  get openedRatesDropdown(): Locator {
    return this.rateField.locator('.rates-container_opened');
  }

  /**
   * Находит тогглы рейт-тегов открытого дропдауна.
   * @returns Локатор тогглов.
   */
  get rateToggles(): Locator {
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
   * @returns Локатор окна.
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
      .filter({ hasText: formatExactText(data.texts.confirm) });
  }

  /**
   * Находит счётчик профилей записи Cal ID кейса в списке шар техника B.
   * @returns Локатор счётчика.
   */
  get calIdCountCell(): Locator {
    return this.page
      .locator('app-sharing-cal-id-list app-table-body-row')
      .filter({ has: this.page.locator('.calid', { hasText: formatExactText(data.calId) }) })
      .locator('.calid-count');
  }

  /**
   * Находит окно "MY SHARED ECU PROFILES".
   * @returns Локатор содержимого окна.
   */
  get profilesModal(): Locator {
    return this.page.locator('app-ecu-profiles-shared-by-me .modal-adaptive-content-holder');
  }

  /**
   * Находит строку копии кейса в секции окна "MY SHARED ECU PROFILES".
   * @param section Класс заголовка секции: "_shared" (ALREADY SHARED) или "_to-share" (AVAILABLE).
   * @returns Локатор строки профиля.
   */
  getModalProfile(section: '_shared' | '_to-share'): Locator {
    return this.profilesModal
      .locator('app-shared-by-me-ecu-profiles-list')
      .filter({ has: this.page.locator(`.shared-by-me-ecu-profiles-list__title.${section}`) })
      .locator(`li._ecu-profile[title="${data.profileName}"]`);
  }

  /**
   * Возвращает идентификатор собственной копии кейса.
   * @returns Идентификатор профиля.
   */
  get profileIdOfCase(): number {
    if (this.caseProfileId === undefined) throw new Error('Копия кейса не создана');
    return this.caseProfileId;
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
   * Открывает путь стенда: ждём только DOM, нужные элементы и ответы API ждут вызывающие методы.
   * @param path Путь внутри веб-приложения.
   */
  override async openRoute(path: string): Promise<void> {
    await test.step(`Открыть страницу стенда [путь=${path}]`, async () => {
      await this.page.goto(new URL(path, data.readBaseUrl()).href, {
        timeout: data.slowResponseTimeoutMs,
        waitUntil: 'domcontentloaded',
      });
    });
  }

  /**
   * Подписывается на успешный PUT-ответ смены рейт-тега до действия, которое его вызывает.
   * @returns Ожидание ответа.
   */
  startRateTagWait(): Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' &&
        data.api.rateTag.test(new URL(response.url()).pathname),
      { timeout: data.responseTimeoutMs },
    );
    pending.catch(() => undefined);
    return pending;
  }

  /**
   * Входит техником кейса и выбирает портал TECHNICIAN. Стенд теряет ранний клик "Access now" и
   * иногда зависает на транзитной странице "/": клик повторяется, с "/" открывается папка Cal ID.
   * @param technician Техник кейса.
   */
  async logInTechnician(technician: SharedRateChangeInfoTechnician): Promise<void> {
    const { baseUrl, email, password } = data.readCredentials(technician);
    const emailInput = this.page.locator('input[name="email"]');
    // Шлюз стенда под нагрузкой рвёт POST входа примерно через 30 с без ответа: тогда форма
    // остаётся на месте, и вход повторяется с новой формы.
    for (let attempt = 1; ; attempt += 1) {
      await test.step(`Открыть форму входа [учётная_запись=${technician}, попытка=${attempt}]`, async () => {
        await this.page.goto(baseUrl, {
          timeout: data.slowResponseTimeoutMs,
          waitUntil: 'domcontentloaded',
        });
        await emailInput.waitFor({ timeout: data.slowResponseTimeoutMs });
      });
      await this.fill(emailInput, email, { sensitive: true });
      await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
      const submitted = this.startRequestOutcomeWait(
        this.page,
        'POST',
        LOGIN_REQUEST_PATH,
        data.slowResponseTimeoutMs,
      );
      await this.click(this.page.locator('form app-button').filter({ hasText: data.texts.logIn }));
      const response = await submitted();
      if (response === undefined && attempt < LOGIN_ATTEMPTS) continue;
      await test.step(`Дождаться входа в портал [учётная_запись=${technician}]`, async () => {
        await this.page.waitForURL(/\/wp\//, {
          timeout: data.slowResponseTimeoutMs,
          waitUntil: 'commit',
        });
      });
      break;
    }
    this.loggedIn = true;
    if (isPortalUrl(new URL(this.page.url()))) return;
    // Ссылки магазинов приложений появляются после загрузки пользователя: раньше клик теряется.
    await this.waitForPortalChooser(this.page);
    const accessNow = this.page.getByText(data.texts.accessNow, { exact: true }).first();
    const target = new URL(data.routes.publicFolder, baseUrl).href;
    await test.step(`Выбрать портал TECHNICIAN [кнопка=${data.texts.accessNow}]`, () =>
      expect(async () => {
        const { pathname } = new URL(this.page.url());
        if (pathname.startsWith(data.routes.onboarding))
          await accessNow.click({ timeout: data.portalAttemptMs });
        else if (!isPortalUrl(new URL(this.page.url())))
          await this.page.goto(target, { timeout: data.portalAttemptMs, waitUntil: 'commit' });
        await this.page.waitForURL(isPortalUrl, {
          timeout: data.portalAttemptMs,
          waitUntil: 'commit',
        });
      }).toPass({ timeout: data.portalTimeoutMs }));
  }

  /**
   * Читает профили корня PUBLIC папки Cal ID через API списка с параметрами UI.
   * @returns Профили корня папки.
   */
  async readPublicProfiles(): Promise<ListedProfile[]> {
    const path = data.api.publicList;
    return test.step(`Прочитать список папки [путь=${path}]`, async () => {
      const response = await this.page.request.get(new URL(path, data.readBaseUrl()).href, {
        timeout: data.slowResponseTimeoutMs,
      });
      if (!response.ok()) throw new Error(`GET ${path}: HTTP ${response.status()}`);
      return ((await response.json()) as { profiles?: ListedProfile[] }).profiles ?? [];
    });
  }

  /**
   * Читает рейт-теги техника через API списка рейт-тегов.
   * @returns Рейт-теги стенда.
   */
  async readRateTags(): Promise<RateTag[]> {
    return test.step(`Прочитать рейт-теги стенда [путь=${data.api.rates}]`, async () => {
      const response = await this.page.request.get(
        new URL(data.api.rates, data.readBaseUrl()).href,
        { timeout: data.slowResponseTimeoutMs },
      );
      if (!response.ok()) throw new Error(`GET ${data.api.rates}: HTTP ${response.status()}`);
      return (await response.json()) as RateTag[];
    });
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
   * Удаляет профиль через вкладку INFO: 3dot → "Delete" → "Delete" окна "DELETE 1 ITEM".
   * @param id Идентификатор профиля PUBLIC.
   */
  async deleteProfileById(id: number): Promise<void> {
    await this.openProfileInfo('public', id);
    await this.selectProfileOption(data.texts.delete);
    const deleted = this.startApiWait('DELETE', data.api.deleteItems);
    await this.click(this.getModalButton('app-delete-ecu-item-modal', data.texts.delete));
    const response = await deleted();
    await this.checkEqual(response.ok(), true, 'удаление профиля принято стендом');
  }

  /** Удаляет копии кейса этого прогона (имя с меткой прогона) из PUBLIC папки Cal ID. */
  async deleteRunProfiles(): Promise<void> {
    const leftovers = (await this.readPublicProfiles()).filter(
      (item) => item.name === data.profileName && isRunName(item.name),
    );
    for (const leftover of leftovers) await this.deleteProfileById(leftover.id);
  }

  /** Открывает окно "MY SHARED ECU PROFILES" записи Cal ID кейса у техника B. */
  async openProfilesModal(): Promise<void> {
    // Уход со страницы: иначе ожидание списка шар поймает ответ старой страницы.
    await this.openRoute(data.routes.customers);
    const listed = this.startApiWait('GET', data.api.sharedByMe);
    await this.openRoute(data.routes.sharedByMe);
    const body = (await (await listed()).json()) as { records?: SharedByMeRecord[] };
    const recipient = data.readCredentials('TECH_B').email.toLowerCase();
    const record = (body.records ?? []).find(
      (item) => item.companyEmail?.toLowerCase() === recipient,
    );
    if (record?.companyId === undefined)
      throw new Error('Предусловие не выполнено: техника B нет в списке SHARED BY ME');
    await this.openUntilVisible(
      () => this.openRoute(`${data.routes.sharedByMe}/${record.companyId}`),
      this.calIdCountCell,
    );
    const lists = this.startApiWait('POST', data.api.sharedByMeProfiles);
    await this.click(this.calIdCountCell);
    await lists();
    await this.waitForSlowElement(
      this.getModalProfile('_shared').or(this.getModalProfile('_to-share')),
    );
  }

  /** Шарит копию кейса технику B: "AVAILABLE FOR SHARING" → "Share" → "Done". */
  async submitRecipientShare(): Promise<void> {
    await this.openProfilesModal();
    if (await this.getModalProfile('_shared').count()) return;
    const row = this.getModalProfile('_to-share');
    await this.click(row.locator('.share-ecu-profiles-and-folders-tree__share-button._to-share'));
    await this.waitFor(
      row.locator('.share-ecu-profiles-and-folders-tree__share-button._to-unshare'),
    );
    const saved = this.startApiWait('PUT', data.api.share);
    await this.click(this.profilesModal.locator('app-button.done-button'));
    const response = await saved();
    await this.checkEqual(response.ok(), true, 'шара принята стендом');
    await this.waitFor(this.profilesModal, 'detached');
  }

  /** Открывает вкладку INFO копии кейса и дожидается плашки рейт-тега. */
  async openCaseProfile(): Promise<void> {
    await this.openRoute(`${data.routes.publicFolder}/profile/${this.profileIdOfCase}/info`);
    await this.waitForSlowElement(
      this.breadcrumbLast.filter({ hasText: formatExactText(data.profileName) }),
    );
    await this.waitForSlowElement(this.currentRateTag);
  }

  /**
   * Назначает открытому профилю рейт-тег через плашку поля "Rate" и тоггл; окно
   * "Confirm CHANGING RATE" расшаренного профиля подтверждается кнопкой "Confirm".
   * @param tag Название рейт-тега.
   */
  async applyRateTag(tag: string): Promise<void> {
    const current = (await this.currentRateTag.innerText()).trim();
    if (current === tag) return;
    await this.click(this.currentRateTag);
    await this.waitFor(this.openedRatesDropdown);
    const saved = this.startRateTagWait();
    await this.click(this.getRateToggle(tag));
    const confirmShown = this.confirmModalButton.waitFor({ timeout: data.responseTimeoutMs }).then(
      () => true,
      () => false,
    );
    const needsConfirm =
      await test.step(`Дождаться смены рейт-тега или окна подтверждения [тег=${tag}]`, () =>
        Promise.race([saved.then(() => false), confirmShown]));
    if (needsConfirm) await this.click(this.confirmModalButton);
    const response = await test.step(`Дождаться сохранения рейт-тега [тег=${tag}]`, () =>
      saved.catch(() => undefined));
    if (response) {
      await this.checkEqual(response.ok(), true, `смена рейт-тега на ${tag} принята стендом`);
      await this.waitFor(this.currentRateTag.filter({ hasText: formatExactText(tag) }));
      return;
    }
    // Шлюз стенда оборвал ответ: смена обычно выполнена — проверяется по полю "Rate" после перезагрузки.
    await test.step(`Открыть страницу профиля заново [тег=${tag}]`, () =>
      this.page.reload({ timeout: data.slowResponseTimeoutMs, waitUntil: 'domcontentloaded' }));
    await this.waitForSlowElement(this.currentRateTag);
    if ((await this.currentRateTag.innerText()).trim() !== tag) await this.applyRateTag(tag);
  }

  /**
   * Выполняет Preconditions: вход техником A, собственная public-копия "AAT-REAL ECMTCM public"
   * с меткой прогона, шара копии технику B, рейт-тег "Unrated"; стартовая страница — INFO копии.
   */
  async prepareSharedRateChangeInfoCase(): Promise<void> {
    await this.logInTechnician('TECH_A');
    await this.deleteRunProfiles();
    const source = findSeededProfile(data.sourceProfileName);
    if (!source) throw new Error(`Нет профиля ${data.sourceProfileName} в PUBLIC ${data.calId}`);
    this.caseProfileId = await this.createPublicProfile(source.id, data.profileName);
    await this.submitRecipientShare();
    await this.openCaseProfile();
    await this.applyRateTag(data.initialRate);
    await this.openCaseProfile();
    await this.checkText(this.currentRateTag, formatExactText(data.initialRate));
  }

  /**
   * Выполняет Cleanup: возвращает копии рейт-тег "Unrated" (плашка → тоггл → "Confirm")
   * и удаляет копию этого прогона (это снимает шару с техника B).
   */
  async cleanUpSharedRateChangeInfoCase(): Promise<void> {
    if (this.page.isClosed() || !this.loggedIn) return;
    await cleanUpAll([
      async () => {
        if (this.caseProfileId === undefined) return;
        await this.openCaseProfile();
        await this.applyRateTag(data.initialRate);
      },
      () => this.deleteRunProfiles(),
    ]);
    this.caseProfileId = undefined;
  }

  /**
   * Проверяет описание рейт-тега в поле "Rate": заданное описание отображается, без описания
   * блока описания нет.
   * @param tag Рейт-тег стенда с описанием.
   * @param expectedResult Пункт Expected results кейса.
   */
  async checkRateDescription(tag: RateTag, expectedResult: string): Promise<void> {
    if (tag.description) {
      await this.checkVisibility(this.currentRateDescription, expectedResult);
      await this.checkText(
        this.currentRateDescription,
        formatExactText(tag.description),
        expectedResult,
      );
    } else await this.checkElementCount(this.currentRateDescription, 0, expectedResult);
  }

  /**
   * Сценарий AA-900342-001: плашка "Unrated" на INFO открывает дропдаун всех рейт-тегов, тоггл
   * "Rate B" — окно "Confirm CHANGING RATE", "Confirm" закрывает окно и меняет рейт-тег в поле "Rate".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkSharedRateChangeOnInfo({
    sharedRateChangeInfoPage: page,
    expectedResult,
  }: SharedRateChangeInfoFixtures): Promise<void> {
    const rates = await page.readRateTags();
    const apiNames = rates.map((rate) => rate.name);

    // Шаг 1: плашка рейт-тега "Unrated" в поле "Rate".
    await page.click(page.currentRateTag);

    // Проверка 1.1: открывается дропдаун со всеми рейт-тегами.
    await page.checkVisibility(page.openedRatesDropdown, data.expected.dropdown);
    await page.checkElementCount(page.rateToggles, apiNames.length, data.expected.dropdown);
    await page.checkDeepEqual(
      sortNames(await page.readDropdownRateNames()),
      sortNames(apiNames),
      `рейт-теги дропдауна и ${data.api.rates}`,
      data.expected.dropdown,
    );

    // Шаг 2: тоггл рейт-тега "Rate B".
    const saved = page.startRateTagWait();
    await page.click(page.getRateToggle(data.newRate));

    // Проверка 2.1: окно "Confirm CHANGING RATE" с иконками "Unrated" и "Rate B".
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
    // Смена требует подтверждения: пока окно открыто, в поле "Rate" остаётся исходный рейт-тег.
    await page.checkText(page.currentRateTag, formatExactText(data.initialRate));

    // Шаг 3: кнопка "Confirm".
    await page.click(page.confirmModalButton);
    const response = await saved;
    await page.checkEqual(response.ok(), true, 'смена рейт-тега принята стендом');

    // Проверка 3.1: модальное окно закрывается.
    await page.checkElementCount(page.confirmModal, 0, data.expected.modalClosed);

    // Проверка 3.2: в поле "Rate" рейт-тег "Rate B" и его описание, если оно задано.
    const newRate = rates.find((rate) => rate.name === data.newRate);
    if (!newRate) throw new Error(`Нет рейт-тега ${data.newRate} в ${data.api.rates}`);
    await page.checkText(page.currentRateTag, formatExactText(data.newRate), expectedResult);
    await page.checkRateDescription(newRate, expectedResult);
  }
}
