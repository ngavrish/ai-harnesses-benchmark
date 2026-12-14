import { expect, test, type Locator, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import {
  ECU_PROFILE_RATE_DESCRIPTION_REMOVE_INFO as data,
  type RateDescriptionTechnician,
} from '../testdata/ecuProfileRateDescriptionRemoveInfo.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileReplacePage, formatExactText } from './EcuProfileReplacePage.js';
import { findSeededProfile } from '../testdata/seededProfiles.js';

type RateDescriptionRemoveInfoFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileRateDescriptionRemoveInfoFixtures.js').test>[2]
>[0];

/** Вкладка раздела ECU Profiles. */
type ProfileFolder = 'public' | 'draft';

/** Профиль из ответа списка папки Cal ID. */
type ListedProfile = { id: number; name: string };

/** Рейт-тег из ответа списка рейт-тегов техника. */
type RateTag = { id: number; name: string; description: string | null };

/** Запись техника из ответа списка "SHARED BY ME". */
type SharedByMeRecord = { companyId?: number; companyEmail?: string };

/** Профиль кейса на стенде: вкладка, id и имя. */
type CaseProfile = { folder: ProfileFolder; id: number; name: string };

/**
 * Проверяет, что адрес — страница портала после выбора режима.
 * @param url Текущий адрес страницы.
 * @returns true для /wp/ без onboarding.
 */
function isPortalUrl(url: URL): boolean {
  return url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding);
}

/**
 * Поле "Rate" вкладки INFO, дропдаун рейт-тегов и окно "RATE SETTINGS" кейса AA-900337-003;
 * подготовка (собственные копии профиля, шара технику B, рейт-тег и описание
 * "AA-900337-description-b") и уборка.
 */
export class EcuProfileRateDescriptionRemoveInfoPage extends EcuProfileReplacePage {
  /** Собственные копии техника A: расшаренная (public) и вторая (draft). */
  private readonly ownProfiles = new Map<'shared' | 'second', CaseProfile>();

  /** Техник текущей сессии. */
  private technician: RateDescriptionTechnician | undefined;

  /** Описание рейт-тега кейса могло быть изменено: Cleanup очищает его. */
  private descriptionTouched = false;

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
   * Находит все описания рейт-тегов в поле "Rate", включая пункты дропдауна.
   * @returns Локатор описаний.
   */
  get rateDescriptions(): Locator {
    return this.rateField.locator('app-rate-label-description');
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
   * Находит пункт дропдауна рейт-тега.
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
   * Находит строку расшариваемой копии кейса в секции окна "MY SHARED ECU PROFILES".
   * @param section Класс заголовка секции: "_shared" (ALREADY SHARED) или "_to-share" (AVAILABLE).
   * @returns Локатор строки профиля.
   */
  getModalProfile(section: '_shared' | '_to-share'): Locator {
    return this.profilesModal
      .locator('app-shared-by-me-ecu-profiles-list')
      .filter({ has: this.page.locator(`.shared-by-me-ecu-profiles-list__title.${section}`) })
      .locator(`li._ecu-profile[title="${data.profiles.shared}"]`);
  }

  /**
   * Возвращает собственную копию кейса.
   * @param role Расшаренная или вторая копия.
   * @returns Профиль кейса.
   */
  getOwnProfile(role: 'shared' | 'second'): CaseProfile {
    const profile = this.ownProfiles.get(role);
    if (!profile) throw new Error(`Копия кейса (${role}) не создана`);
    return profile;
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
   * Открывает путь стенда: полная загрузка страниц под нагрузкой бывает дольше минуты,
   * поэтому ждём только DOM, а нужные элементы и ответы API ждут вызывающие методы.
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
   * Открывает вкладку INFO профиля и ждёт меню 3dot с увеличенным тайм-аутом: под нагрузкой
   * стенд дорисовывает страницу профиля дольше стандартного ожидания.
   * @param folder Вкладка раздела ECU Profiles.
   * @param id Идентификатор профиля.
   */
  override async openProfileInfo(folder: ProfileFolder, id: number): Promise<void> {
    const route = folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder;
    await this.openRoute(`${route}/profile/${id}/info`);
    await this.waitForSlowElement(this.profileMenuButton);
  }

  /**
   * Подписывается на успешный PUT-ответ API до действия, которое его вызывает.
   * @param pathname Шаблон пути запроса.
   * @returns Ожидание ответа.
   */
  startPutWait(pathname: RegExp): Promise<Response> {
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
   * Входит техником кейса и выбирает портал TECHNICIAN. Стенд теряет ранний клик "Access now" и
   * иногда зависает на транзитной странице "/": клик повторяется, с "/" открывается папка Cal ID.
   * @param technician Техник A или B.
   */
  async logInTechnician(technician: RateDescriptionTechnician): Promise<void> {
    const { baseUrl, email, password } = data.readCredentials(technician);
    const emailInput = this.page.locator('input[name="email"]');
    await test.step(`Открыть форму входа [учётная_запись=${technician}]`, async () => {
      await this.page.goto(baseUrl, {
        timeout: data.slowResponseTimeoutMs,
        waitUntil: 'domcontentloaded',
      });
      await emailInput.waitFor({ timeout: data.slowResponseTimeoutMs });
    });
    await this.fill(emailInput, email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: data.texts.logIn }));
    await test.step(`Дождаться входа в портал [учётная_запись=${technician}]`, async () => {
      await this.page.waitForURL(/\/wp\//, {
        timeout: data.slowResponseTimeoutMs,
        waitUntil: 'commit',
      });
    });
    this.technician = technician;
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

  /** Выходит из аккаунта через меню пользователя портала и дожидается страницы входа. */
  async logOutThroughUserMenu(): Promise<void> {
    await this.waitForSlowElement(this.userMenuHeader);
    await this.click(this.userMenuHeader);
    await this.click(this.logOutMenuItem);
    await test.step(`Дождаться страницы входа [путь=${data.routes.login}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.login), {
        timeout: data.slowResponseTimeoutMs,
      });
    });
    this.technician = undefined;
  }

  /**
   * Читает профили корня папки Cal ID в UI: папка открывается, и таблица догружает порции
   * прокруткой (нужный профиль может не попасть в первую порцию).
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @returns Профили корня папки Cal ID.
   */
  async readFolderProfiles(folder: ProfileFolder): Promise<ListedProfile[]> {
    return (await this.openFolder(folder)).profiles ?? [];
  }

  /**
   * Читает описание рейт-тега кейса текущего техника через API списка рейт-тегов.
   * @returns Описание или null.
   */
  async readRateDescription(): Promise<string | null> {
    return test.step(`Прочитать описание рейт-тега [тег=${data.rateTag}]`, async () => {
      const response = await this.page.request.get(
        new URL(data.api.rates, data.readBaseUrl()).href,
        { timeout: data.slowResponseTimeoutMs },
      );
      if (!response.ok()) throw new Error(`GET ${data.api.rates}: HTTP ${response.status()}`);
      const tag = ((await response.json()) as RateTag[]).find((item) => item.name === data.rateTag);
      if (!tag) throw new Error(`Нет рейт-тега ${data.rateTag}`);
      return tag.description;
    });
  }

  /**
   * Копирует профиль-источник в корень DRAFT под заданным именем без открытия редактора.
   * @param templateId Идентификатор профиля-источника.
   * @param name Имя копии.
   * @returns Идентификатор копии.
   */
  async createDraftProfile(templateId: number, name: string): Promise<number> {
    await this.openProfileInfo('public', templateId);
    const copyName = this.startApiWait('PUT', '/api/ECUProfile/CopyName');
    await this.selectProfileOption('Copy');
    await copyName();
    await this.fill(this.copyNameInput, name);
    if (await this.openInEditorCheckbox.locator('.icon.checked').count())
      await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(this.openInEditorCheckbox.locator('.icon.checked'), 0);
    const id = await this.submitProfileCopy(name);
    return id;
  }

  /**
   * Удаляет профиль через вкладку INFO: 3dot → "Delete" → "Delete" окна "DELETE 1 ITEM".
   * @param folder Вкладка раздела ECU Profiles, где лежит профиль.
   * @param id Идентификатор профиля.
   */
  async deleteProfileById(folder: ProfileFolder, id: number): Promise<void> {
    await this.openProfileInfo(folder, id);
    await this.selectProfileOption(data.texts.delete);
    const deleted = this.startApiWait('DELETE', data.api.deleteItems);
    await this.click(this.getModalButton('app-delete-ecu-item-modal', data.texts.delete));
    const response = await deleted();
    await this.checkEqual(response.ok(), true, 'удаление профиля принято стендом');
  }

  /**
   * Удаляет копии кейса этого прогона (имя с меткой прогона) из PUBLIC и DRAFT папки Cal ID.
   */
  async deleteRunProfiles(): Promise<void> {
    const names = new Set([data.profiles.shared, data.profiles.second]);
    for (const folder of ['public', 'draft'] as const) {
      const leftovers = (await this.readFolderProfiles(folder)).filter(
        (item) => names.has(item.name) && isRunName(item.name),
      );
      for (const leftover of leftovers) await this.deleteProfileById(folder, leftover.id);
    }
  }

  /**
   * Открывает окно "MY SHARED ECU PROFILES" записи Cal ID кейса у техника B.
   */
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

  /**
   * Шарит расшариваемую копию кейса технику B: "AVAILABLE FOR SHARING" → "Share" → "Done".
   */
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

  /**
   * Открывает вкладку INFO профиля и дожидается плашки рейт-тега.
   * @param profile Профиль кейса.
   */
  async openCaseProfile(profile: CaseProfile): Promise<void> {
    const route = profile.folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder;
    await this.openRoute(`${route}/profile/${profile.id}/info`);
    await this.waitForSlowElement(
      this.breadcrumbLast.filter({ hasText: formatExactText(profile.name) }),
    );
    await this.waitForSlowElement(this.currentRateTag);
  }

  /**
   * Назначает открытому профилю рейт-тег кейса через дропдаун поля "Rate"; для расшаренного
   * профиля подтверждает смену в окне "CONFIRM CHANGING RATE".
   */
  async applyRateTag(): Promise<void> {
    const current = (await this.currentRateTag.innerText()).trim();
    if (current === data.rateTag) return;
    await this.click(this.currentRateTag);
    await this.waitFor(this.openedRatesDropdown);
    const saved = this.startPutWait(data.api.rateTag);
    await this.click(this.getRateToggle(data.rateTag));
    const confirmShown = this.rateChangeConfirmButton
      .waitFor({ timeout: data.responseTimeoutMs })
      .then(
        () => true,
        () => false,
      );
    const needsConfirm =
      await test.step(`Дождаться смены рейт-тега или окна подтверждения [тег=${data.rateTag}]`, () =>
        Promise.race([saved.then(() => false), confirmShown]));
    if (needsConfirm) await this.click(this.rateChangeConfirmButton);
    await test.step(`Дождаться сохранения рейт-тега [тег=${data.rateTag}]`, () => saved);
    await this.waitFor(this.currentRateTag.filter({ hasText: formatExactText(data.rateTag) }));
  }

  /**
   * Сохраняет описание в открытом окне "RATE SETTINGS" и дожидается ответа стенда.
   * @param description Новое описание; пустая строка удаляет описание.
   */
  async saveRateDescription(description: string): Promise<void> {
    await this.fill(this.descriptionInput, description);
    const saved = this.startPutWait(data.api.rateDescription);
    this.descriptionTouched = true;
    await this.click(this.rateSettingsSaveButton);
    await test.step(`Дождаться сохранения описания [тег=${data.rateTag}, описание=${description}]`, () =>
      saved);
  }

  /**
   * На открытой вкладке INFO: плашка рейт-тега → тоггл → карандаш → "Description" → "Save".
   * @param description Новое описание; пустая строка удаляет описание.
   */
  async setRateDescription(description: string): Promise<void> {
    await this.click(this.currentRateTag);
    await this.waitFor(this.openedRatesDropdown);
    await this.hover(this.getRateToggle(data.rateTag));
    await this.click(this.getRatePencil(data.rateTag));
    await this.waitFor(this.descriptionInput);
    await this.saveRateDescription(description);
    await this.waitFor(this.rateSettingsModal, 'detached');
  }

  /**
   * Выполняет Preconditions: вход техником A, две собственные копии "AAT-REAL ECMTCM 1"
   * (public-копия расшарена технику B, вторая — draft), рейт-тег кейса у обеих, описание
   * "AA-900337-description-b" через "RATE SETTINGS"; стартовая страница — INFO расшаренной копии.
   */
  async prepareRateDescriptionRemoveCase(): Promise<void> {
    await this.logInTechnician('TECH_A');
    await this.deleteRunProfiles();
    const source = findSeededProfile(data.sourceProfileName);
    if (!source) throw new Error(`Нет профиля ${data.sourceProfileName} в PUBLIC ${data.calId}`);
    const secondId = await this.createDraftProfile(source.id, data.profiles.second);
    this.ownProfiles.set('second', { folder: 'draft', id: secondId, name: data.profiles.second });
    const sharedId = await this.createPublicProfile(source.id, data.profiles.shared);
    this.ownProfiles.set('shared', { folder: 'public', id: sharedId, name: data.profiles.shared });
    await this.submitRecipientShare();
    await this.openCaseProfile(this.getOwnProfile('second'));
    await this.applyRateTag();
    await this.openCaseProfile(this.getOwnProfile('shared'));
    await this.applyRateTag();
    await this.setRateDescription(data.originalDescription);
    await this.checkEqual(
      await this.readRateDescription(),
      data.originalDescription,
      'описание рейт-тега кейса до шагов',
    );
    await this.openCaseProfile(this.getOwnProfile('shared'));
    await this.checkText(this.currentRateDescription, formatExactText(data.originalDescription));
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
   * Очищает описание рейт-тега кейса через "RATE SETTINGS" на INFO собственной копии,
   * если описание менялось тестом и ещё не пустое.
   */
  async clearCaseRateDescription(): Promise<void> {
    if (!this.descriptionTouched || !(await this.readRateDescription())) return;
    const profile = this.ownProfiles.get('shared') ?? this.ownProfiles.get('second');
    if (!profile) throw new Error('Нет копии кейса для очистки описания рейт-тега');
    await this.openCaseProfile(profile);
    await this.setRateDescription('');
    await this.checkEqual(await this.readRateDescription(), null, 'описание рейт-тега очищено');
  }

  /**
   * Выполняет Cleanup: выход из аккаунта техника B, вход техником A, удаление описания
   * рейт-тега через "RATE SETTINGS" и удаление копий этого прогона (снимает шару с техника B).
   */
  async cleanUpRateDescriptionRemoveCase(): Promise<void> {
    if (this.page.isClosed() || this.technician === undefined) return;
    await this.restoreOwnerSession();
    await cleanUpAll([() => this.clearCaseRateDescription(), () => this.deleteRunProfiles()]);
    this.ownProfiles.clear();
  }

  /**
   * Сценарий AA-900337-003: владелец удаляет описание рейт-тега на вкладке INFO, описания нет
   * у всех его профилей с этим тегом, а техник-получатель описание не видит и не редактирует.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkOwnerRemovesRateDescription({
    rateDescriptionRemoveInfoPage: page,
    expectedResult,
  }: RateDescriptionRemoveInfoFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: плашка рейт-тега в поле "Rate".
    await page.click(page.currentRateTag);
    await page.checkVisibility(
      [page.openedRatesDropdown, page.getRateToggle(data.rateTag)],
      expected.dropdown,
    );
    await page.checkMinimum(
      await page.rateToggles.count(),
      2,
      'количество тогглов рейт-тегов в дропдауне',
      expected.dropdown,
    );

    // Шаг 2: курсор на тоггле рейт-тега.
    await page.hover(page.getRateToggle(data.rateTag));
    await page.checkVisibility(page.getRatePencil(data.rateTag), expected.pencil);

    // Шаг 3: кнопка с иконкой карандаша.
    await page.click(page.getRatePencil(data.rateTag));
    await page.checkVisibility([page.rateSettingsModal, page.descriptionInput], expected.modal);
    await page.checkText(page.rateSettingsTitle, data.modalTitle, expected.modal);

    // Шаги 4–5: значение поля "Description" удалено, "Save".
    await page.saveRateDescription('');
    await page.checkElementCount(page.rateSettingsModal, 0, expected.modalClosed);

    // 5.2: описания нет у обоих собственных профилей с этим тегом (текущий и второй);
    // до шагов описание "AA-900337-description-b" было видно (проверено в Preconditions).
    await page.checkElementCount(page.currentRateDescription, 0, expected.ownDescription);
    await page.checkEqual(
      (await page.readRateDescription()) ?? '',
      '',
      'описание рейт-тега кейса после удаления',
      expected.ownDescription,
    );
    await page.openCaseProfile(page.getOwnProfile('second'));
    await page.checkText(page.currentRateTag, formatExactText(data.rateTag));
    await page.checkElementCount(page.currentRateDescription, 0, expected.ownDescription);

    // Шаг 5: техник B открывает расшаренный ему профиль и нажимает плашку рейт-тега.
    await page.logOutThroughUserMenu();
    await page.logInTechnician('TECH_B');
    const copies = (await page.readFolderProfiles('public')).filter(
      (item) => item.name === data.profiles.shared,
    );
    await page.checkEqual(copies.length, 1, 'копий расшаренного профиля у техника B');
    const [copy] = copies;
    if (!copy) throw new Error('Нет расшаренного профиля у техника B');
    await page.openCaseProfile({ folder: 'public', id: copy.id, name: data.profiles.shared });
    // Копия у получателя показывает рейт-тег владельца — описание проверяется у него.
    await page.checkText(page.currentRateTag, formatExactText(data.rateTag));
    await page.click(page.currentRateTag);
    await page.checkText(
      page.restrictMessage,
      formatExactText(data.restrictMessage),
      expected.recipient,
    );
    await page.checkElementCount(page.ratePencils, 0, expected.recipient);
    await page.checkElementCount(page.rateDescriptions, 0, expectedResult);
  }
}
