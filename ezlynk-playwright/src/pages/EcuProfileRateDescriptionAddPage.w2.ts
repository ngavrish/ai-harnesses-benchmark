import { test, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { expect } from '../ui/failureEvidence.js';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_RATE_DESCRIPTION_ADD as data } from '../testdata/ecuProfileRateDescriptionAdd.js';
import { EcuProfileCreationPage } from './EcuProfileCreationPage.w2.js';

type RateDescriptionAddFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileRateDescriptionAddFixtures.w2.js').test>[2]
>[0];

/** Сколько ждать копий профилей у техника B, пока общую шару пересоздаёт другой кейс. */
const RECIPIENT_COPY_WAIT_MS = 300_000;
/** Интервал повторного чтения списка техника B. */
const RECIPIENT_COPY_POLL_MS = 15_000;
/** Рейт-тег из ответа GET /api/ecuProfileRates. */
type RateTag = { id: number; name: string; description: string | null };

/** Профиль из ответа списка папки Cal ID с рейт-тегом и id исходного профиля для копий шары. */
type ListedProfile = {
  id: number;
  name: string;
  originalECUProfileId?: number | null;
  rate?: { id?: number; name?: string; description?: string | null } | null;
};

/** Собственный профиль кейса: id и рейт-тег, записанный до шага 1. */
type OwnProfile = { id: number; name: string; originalRate: string };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
export function formatExactText(text: string): RegExp {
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
 * Дропдаун рейт-тегов PUBLIC папки Cal ID F_SUPERDUTY_1112_67LCA, окно "RATE SETTINGS", вкладка
 * "INFO" профиля и вид копий шары у техника B во второй браузерной сессии (AA-900292-001).
 */
export class EcuProfileRateDescriptionAddPage extends EcuProfileCreationPage {
  protected ownProfiles: OwnProfile[] = [];

  /** Исходное описание "Rate B"; пустая строка — описания не было. */
  protected originalDescription: string | undefined;

  private caseRateId: number | undefined;

  private recipientContext: BrowserContext | undefined;

  private recipientView: EcuProfileRateDescriptionAddPage | undefined;

  /** Id копий собственных профилей кейса у техника B. */
  private recipientCopyIds: number[] = [];

  /**
   * Создаёт страницу кейса.
   * @param page Браузерная страница техника.
   * @param browser Браузер теста для сессии техника B; у страницы самого техника B не задаётся.
   */
  constructor(
    page: Page,
    private readonly browser?: Browser,
  ) {
    super(page);
  }

  /**
   * Возвращает собственный профиль кейса, в дропдауне которого меняется описание.
   * @returns Профиль "AAT-REAL ECM only".
   */
  get mainProfile(): OwnProfile {
    const [profile] = this.ownProfiles;
    if (!profile) throw new Error('Профили кейса не найдены');
    return profile;
  }

  /**
   * Возвращает страницу техника B, открытую в Preconditions.
   * @returns Страница кейса в сессии техника B.
   */
  get recipient(): EcuProfileRateDescriptionAddPage {
    if (!this.recipientView) throw new Error('Сессия техника B не открыта');
    return this.recipientView;
  }

  /**
   * Возвращает id рейт-тега "Rate B", прочитанный в Preconditions.
   * @returns Идентификатор рейт-тега.
   */
  get caseRateIdOfCase(): number {
    if (this.caseRateId === undefined) throw new Error(`Рейт-тег ${data.caseRate} не прочитан`);
    return this.caseRateId;
  }

  /**
   * Находит компонент рейт-тега строки профиля в папке Cal ID.
   * @param id Идентификатор профиля.
   * @returns Локатор компонента выбора рейт-тега.
   */
  getRatePicker(id: number): Locator {
    return this.getProfileRowById(id).locator('app-ecu-profile-rate-picker');
  }

  /**
   * Находит плашку текущего рейт-тега строки профиля (без пунктов дропдауна).
   * @param id Идентификатор профиля.
   * @returns Локатор названия рейт-тега.
   */
  getCurrentRate(id: number): Locator {
    return this.getRatePicker(id).locator(':scope > div.rate-label app-rate-label-name');
  }

  /**
   * Находит описание текущего рейт-тега строки профиля.
   * @param id Идентификатор профиля.
   * @returns Локатор описания рейт-тега.
   */
  getCurrentDescription(id: number): Locator {
    return this.getRatePicker(id).locator(':scope > div.rate-label app-rate-label-description');
  }

  /**
   * Находит открытый дропдаун рейт-тегов; пункты фильтра "Rate" лежат в другом контейнере.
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
   * Находит пункты рейт-тегов открытого дропдауна.
   * @returns Локатор пунктов.
   */
  get dropdownItems(): Locator {
    return this.openedRatesDropdown.locator('.rate-item');
  }

  /**
   * Находит кнопки с иконкой карандаша в открытом дропдауне.
   * @returns Локатор кнопок.
   */
  get dropdownPencils(): Locator {
    return this.openedRatesDropdown.locator('app-button-icon.rate-item__button');
  }

  /**
   * Находит сообщение о запрете изменения рейт-тега в открытом дропдауне.
   * @returns Локатор сообщения.
   */
  get restrictMessage(): Locator {
    return this.openedRatesDropdown.locator('.restrict-message');
  }

  /**
   * Находит пункт рейт-тега в открытом дропдауне.
   * @param tag Название рейт-тега.
   * @returns Локатор пункта.
   */
  getRateItem(tag: string): Locator {
    return this.dropdownItems.filter({
      has: this.page.locator('app-rate-label-name', { hasText: formatExactText(tag) }),
    });
  }

  /**
   * Находит тоггл рейт-тега в открытом дропдауне.
   * @param tag Название рейт-тега.
   * @returns Локатор тоггла.
   */
  getRateToggle(tag: string): Locator {
    return this.getRateItem(tag).locator('app-radio');
  }

  /**
   * Находит кнопку с иконкой карандаша рядом с тогглом рейт-тега.
   * @param tag Название рейт-тега.
   * @returns Локатор кнопки.
   */
  getRatePencil(tag: string): Locator {
    return this.getRateItem(tag).locator('app-button-icon.rate-item__button');
  }

  /**
   * Находит текст описания рейт-тега в пункте дропдауна; полное описание лежит в атрибуте title.
   * @param tag Название рейт-тега.
   * @returns Локатор текста описания.
   */
  getRateItemDescription(tag: string): Locator {
    return this.getRateItem(tag).locator('app-rate-label-description .truncated-text');
  }

  /**
   * Находит содержимое окна "RATE SETTINGS".
   * @returns Локатор содержимого окна.
   */
  get settingsModal(): Locator {
    return this.page.locator('app-rate-settings-modal .modal-adaptive-content-holder');
  }

  /**
   * Находит заголовок окна "RATE SETTINGS".
   * @returns Локатор заголовка.
   */
  get settingsModalTitle(): Locator {
    return this.settingsModal.locator('app-modal-title .title');
  }

  /**
   * Находит пару "подпись — значение" окна или вкладки по точной подписи.
   * @param scope Контейнер поиска.
   * @param label Подпись поля.
   * @returns Локатор пары.
   */
  findPair(scope: Locator, label: string): Locator {
    return scope.locator('app-pair').filter({
      has: this.page.locator('app-pair-key', { hasText: formatExactText(label) }),
    });
  }

  /**
   * Находит поле "Description" окна "RATE SETTINGS".
   * @returns Локатор поля ввода.
   */
  get descriptionInput(): Locator {
    return this.settingsModal.locator('input[name="description"]');
  }

  /**
   * Находит кнопку "Save" окна "RATE SETTINGS".
   * @returns Локатор кнопки.
   */
  get settingsSaveButton(): Locator {
    return this.settingsModal.locator('app-button.save-button');
  }

  /**
   * Находит содержимое окна "Confirm CHANGING RATE".
   * @returns Локатор содержимого окна.
   */
  get confirmModal(): Locator {
    return this.page.locator('app-rate-change-confirm .modal-adaptive-content-holder');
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
   * Находит поле "Rate" вкладки "INFO" профиля.
   * @returns Локатор пары "Rate".
   */
  get infoRatePair(): Locator {
    return this.findPair(this.page.locator('body'), data.rateLabel);
  }

  /**
   * Находит название рейт-тега на вкладке "INFO".
   * @returns Локатор названия рейт-тега.
   */
  get infoRateName(): Locator {
    return this.infoRatePair.locator(
      'app-ecu-profile-rate-picker > div.rate-label app-rate-label-name',
    );
  }

  /**
   * Находит описание рейт-тега на вкладке "INFO".
   * @returns Локатор описания рейт-тега.
   */
  get infoRateDescription(): Locator {
    return this.infoRatePair.locator(
      'app-ecu-profile-rate-picker > div.rate-label app-rate-label-description',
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
   * Читает рейт-тег "Rate B" стенда.
   * @returns Рейт-тег кейса.
   */
  async readCaseRate(): Promise<RateTag> {
    const rate = (await this.readRateTags()).find((item) => item.name === data.caseRate);
    if (!rate) throw new Error(`Нет рейт-тега ${data.caseRate} в ${data.api.rates}`);
    return rate;
  }

  /**
   * Открывает PUBLIC папку Cal ID и возвращает профили из ответа API списка.
   * @returns Профили папки с рейт-тегами.
   */
  async openPublicFolder(): Promise<ListedProfile[]> {
    const { profiles = [] } = await this.openFolder('public');
    return profiles as ListedProfile[];
  }

  /**
   * Открывает PUBLIC папку Cal ID и дожидается плашки рейт-тега у всех профилей кейса.
   * @returns Профили папки с рейт-тегами.
   */
  async openCaseFolder(): Promise<ListedProfile[]> {
    const profiles = await this.openPublicFolder();
    for (const profile of this.ownProfiles)
      await this.waitForSlowElement(this.getCurrentRate(profile.id));
    return profiles;
  }

  /**
   * Находит собственные профили кейса по имени и записывает их исходные рейт-теги.
   */
  async recordOwnProfiles(): Promise<void> {
    const profiles = await this.openPublicFolder();
    this.ownProfiles = data.profileNames.map((name) => {
      const matches = profiles.filter((profile) => profile.name === name);
      const [profile] = matches;
      if (matches.length !== 1 || !profile)
        throw new Error(`Профилей ${name} в PUBLIC ${data.calId}: ${matches.length}, ожидался 1`);
      const current = profile.rate?.name;
      if (!current) throw new Error(`У профиля ${name} нет рейт-тега в ответе списка`);
      // Профиль на "Rate B" остался от прерванного прогона: исходным считается "Unrated".
      return {
        id: profile.id,
        name,
        originalRate: current === data.caseRate ? data.fallbackRate : current,
      };
    });
  }

  /**
   * Записывает исходное описание "Rate B"; описание кейса от прерванного прогона считается пустым.
   * Подклассы соседних кейсов переопределяют метод, дополняя описания от прерванного прогона.
   */
  async recordOriginalDescription(): Promise<void> {
    const rate = await this.readCaseRate();
    this.caseRateId = rate.id;
    const description = rate.description ?? '';
    this.originalDescription = description === data.description ? '' : description;
  }

  /**
   * Назначает профилю рейт-тег через дропдаун столбца "Rate"; для расшаренного профиля
   * подтверждает смену в окне "Confirm CHANGING RATE".
   * @param profile Собственный профиль кейса.
   * @param tag Название рейт-тега.
   */
  async applyRateTag(profile: OwnProfile, tag: string): Promise<void> {
    const currentRate = this.getCurrentRate(profile.id);
    const current = await test.step(`Прочитать рейт-тег [профиль=${profile.name}]`, async () =>
      ((await currentRate.textContent()) ?? '').trim());
    if (current === tag) return;
    await this.click(currentRate);
    await this.waitFor(this.openedRatesDropdown);
    const path = `${data.api.profile}${profile.id}${data.api.rateTag}`;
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
    await this.waitFor(currentRate.filter({ hasText: formatExactText(tag) }));
  }

  /**
   * Открывает дропдаун рейт-тегов основного профиля, наводит курсор на тоггл "Rate B" и нажимает
   * кнопку с иконкой карандаша.
   */
  async openRateSettings(): Promise<void> {
    if (!(await this.openedRatesDropdown.count()))
      await this.click(this.getCurrentRate(this.mainProfile.id));
    await this.hover(this.getRateToggle(data.caseRate));
    await this.click(this.getRatePencil(data.caseRate));
    await this.waitFor(this.descriptionInput);
  }

  /**
   * Нажимает "Save" окна "RATE SETTINGS" и дожидается сохранения описания стендом.
   */
  async saveRateSettings(): Promise<void> {
    const path = `${data.api.rates}/${this.caseRateIdOfCase}`;
    const saved = this.startSlowResponseWait(
      `PUT ${path}`,
      (response) =>
        response.request().method() === 'PUT' && new URL(response.url()).pathname === path,
      data.slowResponseTimeoutMs,
    );
    // После сохранения приложение перезагружает список папки с первой порции: строки дальше 15-й
    // исчезают, поэтому проверки списка начинаются после этой перезагрузки.
    const listReloaded = this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return (
          url.pathname === `/api/ECUProfile/list/public/${data.calId}` &&
          Number(url.searchParams.get('skip') ?? 0) === 0
        );
      },
      { timeout: data.slowResponseTimeoutMs },
    );
    listReloaded.catch(() => undefined);
    await this.click(this.settingsSaveButton);
    const response = await saved();
    await this.checkEqual(response.ok(), true, 'описание рейт-тега принято стендом');
    const listPath = `/api/ECUProfile/list/public/${data.calId}`;
    await test.step(`Дождаться перезагрузки списка папки [путь=${listPath}]`, () =>
      listReloaded.then(
        () => undefined,
        () => undefined,
      ));
  }

  /**
   * Задаёт описание "Rate B" через окно "RATE SETTINGS", если текущее описание другое.
   * @param description Нужное описание; пустая строка очищает поле.
   */
  async applyCaseDescription(description: string): Promise<void> {
    const current = (await this.readCaseRate()).description ?? '';
    if (current === description) return;
    await this.openCaseFolder();
    await this.openRateSettings();
    await this.fill(this.descriptionInput, description);
    await this.saveRateSettings();
    await this.waitFor(this.settingsModal, 'detached');
  }

  /**
   * Выполняет вход техником B на странице этого объекта и выбирает портал TECHNICIAN.
   */
  async logInRecipient(): Promise<void> {
    const { baseUrl, email, password } = data.recipientCredentials;
    await test.step(`Открыть форму входа [учётная_запись=${'TECH_B_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.loginTimeoutMs });
    });
    if (!this.page.url().includes(data.routes.onboarding)) return;
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitForPortalChooser(this.page);
    await this.click(this.page.getByText('Access now', { exact: true }).first());
    await test.step(`Дождаться выхода из выбора портала [путь=${data.routes.onboarding}]`, async () => {
      await this.page.waitForURL(
        (url) =>
          url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding),
        { timeout: data.loginTimeoutMs, waitUntil: 'commit' },
      );
    });
  }

  /**
   * Открывает вторую браузерную сессию техника B.
   */
  async openRecipientSession(): Promise<void> {
    if (!this.browser) throw new Error('Браузер для сессии техника B не передан');
    this.recipientContext = await this.browser.newContext({ viewport: data.viewport });
    const view = new EcuProfileRateDescriptionAddPage(await this.recipientContext.newPage());
    this.recipientView = view;
    await view.logInRecipient();
  }

  /**
   * Закрывает сессию техника B.
   */
  async closeRecipientSession(): Promise<void> {
    const context = this.recipientContext;
    this.recipientContext = undefined;
    this.recipientView = undefined;
    await context?.close();
  }

  /**
   * Открывает у техника B PUBLIC папку Cal ID и находит копии собственных профилей кейса.
   * @param ownIds Id собственных профилей техника A.
   * @returns Копии профилей кейса из ответа списка техника B.
   */
  async openRecipientCopies(ownIds: number[]): Promise<ListedProfile[]> {
    let copies: ListedProfile[] = [];
    // Общую шару техника B пересоздают другие кейсы: пока она пересоздаётся, копии временно нет.
    await test.step(`Дождаться копий профилей у техника B [профили=${ownIds.join(', ')}]`, () =>
      expect
        .poll(
          async () => {
            const profiles = await this.openPublicFolder();
            copies = profiles.filter((profile) =>
              ownIds.includes(profile.originalECUProfileId ?? -1),
            );
            return ownIds.filter(
              (ownId) => !copies.some((copy) => copy.originalECUProfileId === ownId),
            );
          },
          {
            message: 'Предусловие не выполнено: у техника B нет копий профилей',
            timeout: RECIPIENT_COPY_WAIT_MS,
            intervals: [RECIPIENT_COPY_POLL_MS],
          },
        )
        .toEqual([]));
    this.recipientCopyIds = copies.map((copy) => copy.id);
    for (const id of this.recipientCopyIds) await this.waitForSlowElement(this.getCurrentRate(id));
    return copies;
  }

  /**
   * Открывает вкладку "INFO" профиля и дожидается поля "Rate".
   * @param id Идентификатор профиля.
   */
  async openProfileInfo(id: number): Promise<void> {
    await this.openRoute(`${data.routes.publicFolder}/profile/${id}/info`);
    await this.waitForSlowElement(this.infoRateName);
  }

  /**
   * Выполняет Preconditions: вход техником A, запись исходных рейт-тегов и описания "Rate B",
   * рейт-тег "Rate B" обоим профилям, пустое описание, сессия техника B и стартовая страница.
   */
  async prepareRateDescriptionAddCase(): Promise<void> {
    await this.logIn();
    await this.recordOwnProfiles();
    await this.recordOriginalDescription();
    await this.openCaseFolder();
    for (const profile of this.ownProfiles) await this.applyRateTag(profile, data.caseRate);
    await this.applyCaseDescription('');
    // Без пустого исходного описания шаги 4–5 не доказывают добавление описания.
    await this.checkEqual(
      (await this.readCaseRate()).description ?? '',
      '',
      `описание ${data.caseRate} перед шагом 1`,
    );
    await this.openRecipientSession();
    await this.recipient.openRecipientCopies(this.ownProfiles.map((profile) => profile.id));
    await this.openCaseFolder();
    for (const profile of this.ownProfiles) {
      await this.waitFor(
        this.getCurrentRate(profile.id).filter({ hasText: formatExactText(data.caseRate) }),
      );
      await this.checkElementCount(this.getCurrentDescription(profile.id), 0);
    }
  }

  /**
   * Выполняет Cleanup: закрывает окно, возвращает описание "Rate B" и исходные рейт-теги профилей
   * через UI, закрывает сессию техника B.
   */
  async restoreRateDescriptionAddCase(): Promise<void> {
    await cleanUpAll([
      () => this.closeRecipientSession(),
      async () => {
        if (this.page.isClosed() || this.originalDescription === undefined) return;
        await this.applyCaseDescription(this.originalDescription);
      },
      async () => {
        if (this.page.isClosed() || !this.ownProfiles.length) return;
        await this.openCaseFolder();
        for (const profile of this.ownProfiles)
          await this.applyRateTag(profile, profile.originalRate);
      },
    ]);
  }

  /**
   * Выполняет шаги 1–3 у основного профиля с проверками 1.1, 2.1 и 3.1: плашка "Rate B" открывает
   * дропдаун с тогглами, при наведении на тоггл виден карандаш, карандаш открывает окно
   * "RATE SETTINGS" с полем "Description".
   */
  async checkRateSettingsOpening(): Promise<void> {
    // Шаг 1: плашка рейт-тега "Rate B" у профиля "AAT-REAL ECM only".
    await this.click(this.getCurrentRate(this.mainProfile.id));

    // Проверка 1.1: открывается дропдаун с тогглами рейт-тегов.
    await this.checkVisibility(this.openedRatesDropdown, data.expected.dropdown);
    await this.checkElementCount(
      this.dropdownToggles,
      (await this.readRateTags()).length,
      data.expected.dropdown,
    );
    await this.checkVisibility(this.getRateToggle(data.caseRate), data.expected.dropdown);

    // Шаг 2: курсор на тоггл "Rate B".
    await this.hover(this.getRateToggle(data.caseRate));

    // Проверка 2.1: рядом с тогглом видна кнопка с иконкой карандаша.
    await this.checkVisibility(this.getRatePencil(data.caseRate), data.expected.pencil);

    // Шаг 3: кнопка с иконкой карандаша.
    await this.click(this.getRatePencil(data.caseRate));

    // Проверка 3.1: окно "RATE SETTINGS" с полем "Description".
    await this.checkVisibility(this.settingsModal, data.expected.modal);
    await this.checkEqual(
      (await this.settingsModalTitle.innerText()).trim(),
      data.modalTitle,
      'заголовок окна в отображаемом регистре',
      data.expected.modal,
    );
    await this.checkVisibility(
      this.findPair(this.settingsModal, data.descriptionLabel),
      data.expected.modal,
    );
    await this.checkEditable(this.descriptionInput, {}, data.expected.modal);
  }

  /**
   * Выполняет проверку 5.4 в сессии техника B: копии профилей кейса показывают "Rate B" без описания,
   * плашка рейт-тега в списке Cal ID и на "INFO" не даёт выбрать тег и открыть окно "RATE SETTINGS".
   * @param ownIds Id собственных профилей техника A.
   * @param expectedResult Текст ожидаемого результата 5.4.
   */
  async checkDescriptionHiddenForRecipient(
    ownIds: number[],
    expectedResult: string,
  ): Promise<void> {
    const copies = await this.openRecipientCopies(ownIds);
    for (const copy of copies) {
      await this.checkEqual(
        copy.rate?.description ?? null,
        null,
        `описание рейт-тега копии ${copy.id} в ответе списка техника B`,
        expectedResult,
      );
      // Копия повторяет рейт-тег владельца: без описания отображается сам "Rate B".
      await this.checkText(
        this.getCurrentRate(copy.id),
        formatExactText(data.caseRate),
        expectedResult,
      );
      await this.checkElementCount(this.getCurrentDescription(copy.id), 0, expectedResult);
    }
    for (const copy of copies) {
      await this.openProfileInfo(copy.id);
      await this.checkElementCount(this.infoRateDescription, 0, expectedResult);
      // На "INFO" плашка рейт-тега копии тоже не открывает выбор и окно "RATE SETTINGS".
      await this.click(this.infoRateName);
      await this.checkVisibility(this.restrictMessage, expectedResult);
      await this.checkElementCount(this.dropdownItems, 0, expectedResult);
      await this.checkElementCount(this.dropdownPencils, 0, expectedResult);
    }
    for (const copy of copies) {
      // Свежая загрузка папки: открытый дропдаун одной строки не перекрывает плашку другой.
      await this.openRecipientCopies(ownIds);
      await this.click(this.getCurrentRate(copy.id));
      await this.checkVisibility(this.restrictMessage, expectedResult);
      await this.checkElementCount(this.dropdownItems, 0, expectedResult);
      await this.checkElementCount(this.dropdownPencils, 0, expectedResult);
    }
    const lastCopy = copies.at(-1);
    if (!lastCopy) throw new Error('Копии профилей кейса у техника B не найдены');
    await this.checkElementCount(this.getCurrentDescription(lastCopy.id), 0, expectedResult);
  }

  /**
   * Сценарий AA-900292-001: владелец через дропдаун "Rate B" и окно "RATE SETTINGS" задаёт описание;
   * оно видно у всех его профилей с "Rate B" в дропдауне, списке Cal ID и на "INFO", но не у техника B.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkOwnerAddsRateDescription({
    rateDescriptionAddPage: page,
    expectedResult,
  }: RateDescriptionAddFixtures): Promise<void> {
    const ownIds = page.ownProfiles.map((profile) => profile.id);

    // Шаги 1–3 с проверками 1.1, 2.1, 3.1.
    await page.checkRateSettingsOpening();

    // Шаги 4–5: описание и "Save".
    await page.fill(page.descriptionInput, data.description);
    await page.saveRateSettings();

    // Проверка 5.1: модальное окно закрывается.
    await page.checkElementCount(page.settingsModal, 0, data.expected.modalClosed);

    // Проверка 5.2: описание у всех собственных профилей с "Rate B" в списке Cal ID.
    for (const id of ownIds) {
      await page.checkText(
        page.getCurrentRate(id),
        formatExactText(data.caseRate),
        data.expected.allOwnProfiles,
      );
      await page.checkAttribute(
        page.getCurrentDescription(id).locator('.truncated-text'),
        'title',
        data.description,
        {},
        data.expected.allOwnProfiles,
      );
    }

    // Проверка 5.3: описание в дропдауне рейт-тегов, в списке профилей Cal ID и на вкладке "INFO".
    if (!(await page.openedRatesDropdown.count()))
      await page.click(page.getCurrentRate(page.mainProfile.id));
    await page.checkAttribute(
      page.getRateItemDescription(data.caseRate),
      'title',
      data.description,
      {},
      data.expected.everywhere,
    );
    await page.openCaseFolder();
    for (const id of ownIds)
      await page.checkAttribute(
        page.getCurrentDescription(id).locator('.truncated-text'),
        'title',
        data.description,
        {},
        data.expected.everywhere,
      );
    for (const id of ownIds) {
      await page.openProfileInfo(id);
      await page.checkText(
        page.infoRateName,
        formatExactText(data.caseRate),
        data.expected.everywhere,
      );
      await page.checkText(
        page.infoRateDescription,
        formatExactText(data.description),
        data.expected.everywhere,
      );
    }

    // Проверка 5.4: у техника B описание не отображается и недоступно для редактирования.
    await page.recipient.checkDescriptionHiddenForRecipient(ownIds, expectedResult);
  }
}
