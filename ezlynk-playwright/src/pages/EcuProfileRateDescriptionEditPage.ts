import { test, type Locator, type Response } from '@playwright/test';
import {
  ECU_PROFILE_RATE_DESCRIPTION_EDIT as data,
  type RateDescriptionTechnician,
} from '../testdata/ecuProfileRateDescriptionEdit.js';
import { EcuProfileCreationPage } from './EcuProfileCreationPage.js';
import { findSeededProfile } from '../testdata/seededProfiles.js';

/** Сколько раз открывается вкладка INFO профиля, если стенд увёл её на /wp/notFound. */
const INFO_OPEN_ATTEMPTS = 3;

type RateDescriptionEditFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileRateDescriptionEditFixtures.js').test>[2]
>[0];

type ListedProfile = { id: number; name: string };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Находит id единственного профиля с заданным именем.
 * @param items Профили PUBLIC папки Cal ID.
 * @param name Имя профиля кейса.
 * @returns Идентификатор профиля.
 */
function findProfileId(items: ListedProfile[], name: string): number {
  const matches = items.filter((item) => item.name === name);
  const [profile] = matches;
  if (!profile || matches.length !== 1)
    throw new Error(
      `Ожидался один профиль ${name} в PUBLIC ${data.calId}, найдено ${matches.length}`,
    );
  return profile.id;
}

/**
 * Поле "Rate" вкладки INFO, дропдаун рейт-тегов и модальное окно "RATE SETTINGS"
 * кейса AA-900337-001.
 */
export class EcuProfileRateDescriptionEditPage extends EcuProfileCreationPage {
  private readonly profileIds = new Map<string, number>();

  private technician: RateDescriptionTechnician | undefined;

  /** Исходные рейт-теги профилей кейса для Cleanup. */
  private readonly originalTags = new Map<string, string>();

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
   * Находит плашку описания текущего рейт-тега поля "Rate" (без пунктов дропдауна).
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
   * Находит пункт дропдауна с тогглом рейт-тега.
   * @param tag Название рейт-тега.
   * @returns Локатор пункта дропдауна.
   */
  getRateItem(tag: string): Locator {
    return this.rateField.locator('.rate-item').filter({
      has: this.page.locator('app-rate-label-name', { hasText: formatExactText(tag) }),
    });
  }

  /**
   * Находит тоггл рейт-тега в пункте дропдауна.
   * @param tag Название рейт-тега.
   * @returns Локатор тоггла.
   */
  getRateToggle(tag: string): Locator {
    return this.getRateItem(tag).locator('app-radio');
  }

  /**
   * Находит кнопку с иконкой карандаша в пункте дропдауна.
   * @param tag Название рейт-тега.
   * @returns Локатор кнопки.
   */
  getRatePencil(tag: string): Locator {
    return this.getRateItem(tag).locator('app-button-icon.rate-item__button');
  }

  /**
   * Считает тогглы рейт-тегов в открытом дропдауне поля "Rate".
   * @returns Количество тогглов.
   */
  async countRateToggles(): Promise<number> {
    const toggles = this.openedRatesDropdown.locator('.rate-item app-radio');
    return test.step(`Прочитать количество тогглов [локатор=${toggles}]`, () => toggles.count());
  }

  /**
   * Находит все кнопки с иконкой карандаша в поле "Rate".
   * @returns Локатор кнопок.
   */
  get ratePencils(): Locator {
    return this.rateField.locator('.rate-item__button');
  }

  /**
   * Находит сообщение о запрете смены рейт-тега для не владельца профиля.
   * @returns Локатор сообщения.
   */
  get restrictMessage(): Locator {
    return this.openedRatesDropdown.locator('.restrict-message');
  }

  /**
   * Находит модальное окно "RATE SETTINGS".
   * @returns Локатор содержимого модального окна.
   */
  get rateSettingsModal(): Locator {
    return this.page.locator('app-rate-settings-modal .modal-adaptive-content-holder');
  }

  /**
   * Находит заголовок модального окна "RATE SETTINGS".
   * @returns Локатор заголовка.
   */
  get rateSettingsTitle(): Locator {
    return this.rateSettingsModal.locator('app-modal-title .title');
  }

  /**
   * Находит поле "Description" модального окна "RATE SETTINGS".
   * @returns Локатор поля ввода.
   */
  get descriptionInput(): Locator {
    return this.rateSettingsModal.locator('input[name="description"]');
  }

  /**
   * Находит кнопку "Save" модального окна "RATE SETTINGS".
   * @returns Локатор кнопки.
   */
  get rateSettingsSaveButton(): Locator {
    return this.rateSettingsModal
      .locator('app-button.save-button')
      .filter({ hasText: data.texts.save });
  }

  /**
   * Находит кнопку "Confirm" окна "CONFIRM CHANGING RATE" расшаренного профиля.
   * @returns Локатор кнопки.
   */
  get rateChangeConfirmButton(): Locator {
    return this.page
      .locator('app-rate-change-confirm .modal-adaptive-content-holder app-button')
      .filter({ hasText: formatExactText(data.texts.confirm) });
  }

  /**
   * Находит заголовок меню пользователя в шапке портала.
   * @returns Локатор заголовка меню.
   */
  get userMenuHeader(): Locator {
    return this.page.locator('app-user-profile-dropdown .header');
  }

  /**
   * Находит пункт "Log out" меню пользователя.
   * @returns Локатор пункта.
   */
  get logOutMenuItem(): Locator {
    return this.page
      .locator('app-user-profile-dropdown-menu .menu-list-item a')
      .filter({ hasText: data.texts.logOut });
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
   * Подписывается на успешный PUT-ответ API до действия, которое его вызывает.
   * @param pathname Шаблон пути запроса.
   * @returns Ожидание ответа.
   */
  waitForPut(pathname: RegExp): Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' &&
        pathname.test(new URL(response.url()).pathname) &&
        response.ok(),
      { timeout: data.responseTimeoutMs },
    );
    pending.catch(() => undefined);
    return pending;
  }

  /**
   * Входит техником кейса и выбирает портал TECHNICIAN.
   * @param technician Техник A или B.
   */
  async logInTechnician(technician: RateDescriptionTechnician): Promise<void> {
    const { baseUrl, email, password } = data.readCredentials(technician);
    await test.step(`Открыть форму входа [учётная_запись=${technician}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: data.texts.logIn }));
    await test.step(`Дождаться входа в портал [учётная_запись=${technician}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.loginTimeoutMs });
    });
    this.technician = technician;
    if (!this.page.url().includes(data.routes.onboarding)) return;
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitForPortalChooser(this.page);
    await this.click(this.page.getByText(data.texts.accessNow, { exact: true }).first());
    await test.step(`Дождаться выхода из выбора портала [путь=${data.routes.onboarding}]`, async () => {
      await this.page.waitForURL(
        (url) =>
          url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding),
        { timeout: data.loginTimeoutMs, waitUntil: 'commit' },
      );
    });
  }

  /** Выходит из аккаунта через меню пользователя портала и дожидается страницы входа. */
  async logOutThroughUserMenu(): Promise<void> {
    await this.click(this.userMenuHeader);
    await this.click(this.logOutMenuItem);
    await test.step(`Дождаться страницы входа [путь=${data.routes.login}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.login), {
        timeout: data.loginTimeoutMs,
      });
    });
    this.technician = undefined;
  }

  /**
   * Читает все профили PUBLIC папки Cal ID через API списка в контексте страницы.
   * @returns Профили корневой папки Cal ID.
   */
  async readPublicProfiles(): Promise<ListedProfile[]> {
    const path = `${data.api.publicList}${data.api.listQuery}`;
    const body = await test.step(`Прочитать список профилей [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        // Метка времени и no-store исключают кэшированный список.
        const response = await fetch(`${url}&t=${Date.now()}`, { cache: 'no-store' });
        if (!response.ok) throw new Error(`Список профилей: HTTP ${response.status}`);
        return (await response.json()) as { profiles?: ListedProfile[] };
      }, path));
    return body.profiles ?? [];
  }

  /**
   * Находит id профилей кейса по имени в списке PUBLIC текущего техника.
   * @param names Имена профилей.
   */
  async resolveCaseProfiles(names: string[]): Promise<void> {
    // Засеянные профили берутся по постоянному id: список читается, только если в кейсе есть другие.
    const profiles = names.every((name) => findSeededProfile(name))
      ? []
      : await this.readPublicProfiles();
    for (const name of names)
      this.profileIds.set(name, findSeededProfile(name)?.id ?? findProfileId(profiles, name));
  }

  /**
   * Открывает вкладку INFO профиля кейса и дожидается плашки рейт-тега.
   * @param name Имя профиля.
   */
  async openCaseProfile(name: string): Promise<void> {
    const id = this.profileIds.get(name);
    if (id === undefined) throw new Error(`Не найден id профиля ${name}`);
    const title = this.breadcrumbLast.filter({ hasText: formatExactText(name) });
    // Оборванная загрузка профиля уводит приложение на /wp/notFound: вкладка открывается заново.
    for (let attempt = 1; attempt <= INFO_OPEN_ATTEMPTS; attempt += 1) {
      await this.openRoute(`${data.routes.publicFolder}/profile/${id}/info`);
      const isNotFound =
        await test.step(`Дождаться вкладки INFO профиля [id=${id}, попытка=${attempt}]`, () =>
          Promise.race([
            title.waitFor({ timeout: data.slowResponseTimeoutMs }).then(() => false),
            this.page
              .waitForURL(/\/wp\/notFound/, { timeout: data.slowResponseTimeoutMs })
              .then(() => true),
          ]).catch(() => false));
      if (!isNotFound) break;
    }
    await this.waitForSlowElement(title);
    await this.waitForSlowElement(this.currentRateTag);
  }

  /**
   * Открывает профиль из PUBLIC-папки Cal ID кликом по строке списка: у получателя шары своя копия
   * профиля с другим id, поэтому засеянный id владельца ему не подходит.
   * @param name Имя профиля.
   */
  async openListedProfile(name: string): Promise<void> {
    const link = this.page
      .locator('app-table-body-row')
      .filter({ has: this.page.locator('.profile-name-link', { hasText: formatExactText(name) }) })
      .first()
      .locator('.profile-name-link');
    await this.openRoute(data.routes.publicFolder);
    await this.click(link);
    await this.waitForSlowElement(this.breadcrumbLast.filter({ hasText: formatExactText(name) }));
    await this.waitForSlowElement(this.currentRateTag);
  }

  /**
   * Назначает открытому профилю рейт-тег через дропдаун поля "Rate"; для расшаренного
   * профиля подтверждает смену в окне "CONFIRM CHANGING RATE".
   * @param tag Название рейт-тега.
   */
  async applyRateTag(tag: string): Promise<void> {
    const current = (await this.currentRateTag.innerText()).trim();
    if (current === tag) return;
    await this.click(this.currentRateTag);
    await this.waitFor(this.openedRatesDropdown);
    const saved = this.waitForPut(data.api.rateTag);
    await this.click(this.getRateToggle(tag));
    const confirmShown = this.rateChangeConfirmButton
      .waitFor({ timeout: data.responseTimeoutMs })
      .then(
        () => true,
        () => false,
      );
    const needsConfirm =
      await test.step(`Дождаться смены рейт-тега или окна подтверждения [тег=${tag}]`, () =>
        Promise.race([saved.then(() => false), confirmShown]));
    if (needsConfirm) await this.click(this.rateChangeConfirmButton);
    await test.step(`Дождаться сохранения рейт-тега [тег=${tag}]`, () => saved);
    await this.waitFor(this.currentRateTag.filter({ hasText: formatExactText(tag) }));
  }

  /**
   * Сохраняет описание рейт-тега в окне "RATE SETTINGS" открытого дропдауна.
   * @param description Новое описание; пустая строка удаляет описание.
   */
  async saveRateDescription(description: string): Promise<void> {
    await this.fill(this.descriptionInput, description);
    const saved = this.waitForPut(data.api.rateDescription);
    await this.click(this.rateSettingsSaveButton);
    await test.step(`Дождаться сохранения описания [тег=${data.rateTag}, описание=${description}]`, () =>
      saved);
  }

  /**
   * Открывает окно "RATE SETTINGS" рейт-тега кейса на открытой вкладке INFO и очищает описание.
   */
  async clearRateDescription(): Promise<void> {
    await this.click(this.currentRateTag);
    await this.waitFor(this.openedRatesDropdown);
    await this.hover(this.getRateToggle(data.rateTag));
    await this.click(this.getRatePencil(data.rateTag));
    await this.waitFor(this.descriptionInput);
    await this.saveRateDescription('');
    await this.waitFor(this.rateSettingsModal, 'detached');
  }

  /**
   * Выполняет Preconditions: вход техником A, рейт-тег кейса с пустым описанием у обоих
   * собственных профилей и стартовая страница — вкладка INFO расшаренного профиля.
   */
  async prepareRateDescriptionEditCase(): Promise<void> {
    await this.logInTechnician('TECH_A');
    await this.resolveCaseProfiles([data.profiles.shared, data.profiles.second]);
    for (const name of [data.profiles.second, data.profiles.shared]) {
      await this.openCaseProfile(name);
      const original = (await this.currentRateTag.innerText()).trim();
      // Тег кейса у профиля — след прерванного прогона: исходным считается тег по умолчанию.
      this.originalTags.set(name, original === data.rateTag ? data.fallbackRateTag : original);
      await this.applyRateTag(data.rateTag);
    }
    // Описание могло остаться после прерванного прогона — по Preconditions оно пустое.
    await this.clearRateDescription();
    await this.openCaseProfile(data.profiles.shared);
  }

  /**
   * Возвращает сессию техника A: выход из аккаунта техника B через меню пользователя
   * (при недоступном меню — сброс cookies) и вход техником A.
   */
  async restoreOwnerSession(): Promise<void> {
    if (this.technician === 'TECH_A') return;
    if (this.technician === 'TECH_B')
      await this.logOutThroughUserMenu().catch(() => this.page.context().clearCookies());
    else await this.page.context().clearCookies();
    await this.logInTechnician('TECH_A');
  }

  /**
   * Выполняет Cleanup: выход из аккаунта техника B, вход техником A, удаление описания
   * рейт-тега через "RATE SETTINGS" и возврат исходного рейт-тега обоим профилям.
   * Части выполняются независимо, ошибки собираются и выбрасываются в конце.
   */
  async cleanUpRateDescriptionEditCase(): Promise<void> {
    await this.restoreOwnerSession();
    const errors: unknown[] = [];
    // Id профилей техника A берутся заново, как в Preconditions.
    this.profileIds.clear();
    await this.resolveCaseProfiles([data.profiles.shared])
      .then(() => this.openCaseProfile(data.profiles.shared))
      .then(() => this.clearRateDescription())
      .catch((error: unknown) => errors.push(error));
    for (const [name, tag] of this.originalTags) {
      await this.resolveCaseProfiles([name])
        .then(() => this.openCaseProfile(name))
        .then(() => this.applyRateTag(tag))
        .catch((error: unknown) => errors.push(error));
    }
    if (errors.length > 0) throw new AggregateError(errors, 'Cleanup AA-900337-001 не завершён');
  }

  /**
   * Сценарий AA-900337-001: владелец добавляет описание рейт-тега, оно видно у всех его
   * профилей с этим тегом и скрыто от техника-получателя.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkOwnerAddsRateDescription({
    rateDescriptionEditPage: page,
    expectedResult,
  }: RateDescriptionEditFixtures): Promise<void> {
    // Шаг 1: плашка рейт-тега в поле "Rate".
    await page.click(page.currentRateTag);
    await page.checkVisibility(
      [page.openedRatesDropdown, page.getRateToggle(data.rateTag)],
      data.expected.dropdown,
    );
    await page.checkMinimum(
      await page.countRateToggles(),
      2,
      'количество тогглов рейт-тегов в дропдауне',
      data.expected.dropdown,
    );

    // Шаг 2: курсор на тоггле рейт-тега.
    await page.hover(page.getRateToggle(data.rateTag));
    await page.checkVisibility(page.getRatePencil(data.rateTag), data.expected.pencil);

    // Шаг 3: кнопка с иконкой карандаша.
    await page.click(page.getRatePencil(data.rateTag));
    await page.checkVisibility(
      [page.rateSettingsModal, page.descriptionInput],
      data.expected.modal,
    );
    await page.checkText(page.rateSettingsTitle, data.modalTitle, data.expected.modal);

    // Шаги 4–5: описание и "Save".
    await page.saveRateDescription(data.description);
    await page.checkElementCount(page.rateSettingsModal, 0, data.expected.modalClosed);
    await page.checkText(
      page.currentRateDescription,
      formatExactText(data.description),
      data.expected.ownDescription,
    );
    await page.openCaseProfile(data.profiles.second);
    await page.checkText(
      page.currentRateDescription,
      formatExactText(data.description),
      data.expected.ownDescription,
    );

    // Шаг 5: техник B открывает расшаренный ему профиль и нажимает плашку рейт-тега.
    await page.logOutThroughUserMenu();
    await page.logInTechnician('TECH_B');
    await page.openListedProfile(data.profiles.shared);
    // Копия профиля у получателя показывает рейт-тег владельца — описание проверяется у него.
    await page.checkText(page.currentRateTag, formatExactText(data.rateTag));
    await page.click(page.currentRateTag);
    await page.checkText(
      page.restrictMessage,
      formatExactText(data.restrictMessage),
      data.expected.recipient,
    );
    await page.checkElementCount(page.ratePencils, 0, data.expected.recipient);
    await page.checkElementCount(
      page.rateField.locator('app-rate-label-description'),
      0,
      expectedResult,
    );
  }
}
