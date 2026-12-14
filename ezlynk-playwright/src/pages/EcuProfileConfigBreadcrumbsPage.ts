import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_CONFIG_BREADCRUMBS as data } from '../testdata/ecuProfileConfigBreadcrumbs.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileCopySourcePage } from './EcuProfileCopySourcePage.js';
import { findSeededProfile } from '../testdata/seededProfiles.js';

type ConfigBreadcrumbsFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileConfigBreadcrumbsFixtures.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactPattern(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Вкладка "BINARIES & CONFIGURATIONS" ECU-профиля, поле "ECM configuration" и страница конфигурации
 * с хлебными крошками; draft-копия "AA-900348 draft" из ECU Editor для кейса AA-900348-001.
 */
export class EcuProfileConfigBreadcrumbsPage extends EcuProfileCopySourcePage {
  private loggedIn = false;

  private publicProfileId: number | undefined;

  /** Идентификатор draft-копии, созданной этим прогоном. */
  private draftProfileId: number | undefined;

  /**
   * Находит имя конфигурации в поле "ECM configuration" вкладки "BINARIES & CONFIGURATIONS".
   * @returns Локатор текста имени конфигурации.
   */
  get ecmConfigurationName(): Locator {
    return this.page
      .locator('app-pair')
      .filter({
        has: this.page.locator(':scope > app-pair-key', { hasText: data.ecmConfigurationLabel }),
      })
      .locator('app-truncate-text .truncated-text-inner');
  }

  /**
   * Находит ссылку хлебных крошек по номеру.
   * @param position Номер элемента крошек, начиная с 1.
   * @returns Локатор ссылки крошек.
   */
  getCrumbLink(position: number): Locator {
    return this.page.locator(`app-breadcrumbs a[test-id="breadcrumb_item_${position}"]`);
  }

  /**
   * Находит вкладку "BINARIES & CONFIGURATIONS" страницы профиля.
   * @returns Локатор ссылки вкладки.
   */
  get filesTab(): Locator {
    return this.page.locator('a.tab[href*="/profile/"][href$="/files"]');
  }

  /**
   * Возвращает идентификатор public-профиля "AAT-REAL ECMTCM public".
   * @returns Идентификатор профиля.
   */
  get publicId(): number {
    if (this.publicProfileId === undefined)
      throw new Error(`Нет профиля ${data.publicProfileName} в PUBLIC ${data.calId}`);
    return this.publicProfileId;
  }

  /**
   * Возвращает идентификатор draft-копии кейса.
   * @returns Идентификатор копии.
   */
  get draftId(): number {
    if (this.draftProfileId === undefined) throw new Error('Draft-копия кейса не создана');
    return this.draftProfileId;
  }

  /**
   * Дождаться адреса страницы, путь которого совпадает с выражением.
   * @param pattern Ожидаемый путь страницы.
   */
  async waitForPathname(pattern: RegExp): Promise<void> {
    await test.step(`Дождаться адреса страницы [путь=${pattern}]`, () =>
      this.page.waitForURL((url) => pattern.test(url.pathname), {
        timeout: data.slowTimeoutMs,
        waitUntil: 'commit',
      }));
  }

  /**
   * Открывает вкладку "BINARIES & CONFIGURATIONS" public-профиля и ждёт имя конфигурации ECM.
   */
  async openPublicFilesTab(): Promise<void> {
    await this.openRoute(`${data.routes.publicFolder}/profile/${this.publicId}/files`);
    await this.waitFor(this.ecmConfigurationName);
  }

  /**
   * Открывает draft-профиль кейса из папки Cal ID на вкладке DRAFT и его вкладку
   * "BINARIES & CONFIGURATIONS".
   */
  async openDraftFilesTab(): Promise<void> {
    const row = this.getProfileRowById(this.draftId);
    await this.openDraftFolder(row);
    await this.click(row.locator('.profile-name-link'));
    await this.waitForPathname(new RegExp(`/profile/${this.draftId}/info$`));
    await this.click(this.filesTab);
    await this.waitForPathname(new RegExp(`/profile/${this.draftId}/files$`));
    await this.waitFor(this.ecmConfigurationName);
  }

  /**
   * Нажимает имя конфигурации ECM и ждёт перехода на вкладку "MAIN INFO" её страницы.
   * @param profileId Идентификатор профиля, с вкладки которого открывается конфигурация.
   */
  async openEcmConfiguration(profileId: number): Promise<void> {
    await this.click(this.ecmConfigurationName);
    await this.waitForPathname(new RegExp(`/profile/${profileId}/config/\\d+/`));
  }

  /**
   * Проверяет состав и порядок хлебных крошек.
   * @param expected Тексты элементов крошек в порядке отображения.
   * @param expectedResult Пункт Expected results, к которому относится проверка.
   */
  async checkCrumbs(expected: string[], expectedResult: string): Promise<void> {
    await this.checkElementCount(this.breadcrumbItems, expected.length, expectedResult);
    for (const [index, text] of expected.entries())
      await this.checkText(
        this.breadcrumbItems.nth(index),
        formatExactPattern(text),
        expectedResult,
      );
  }

  /**
   * Удаляет draft-копии кейса этого прогона из папки Cal ID на вкладке DRAFT через 3dot → "Delete".
   */
  async deleteRunDrafts(): Promise<void> {
    if (!this.loggedIn) return;
    let leftover = this.findRunDraft((await this.openFolder('draft')).profiles ?? []);
    let lastDeletedId: number | undefined;
    while (leftover) {
      if (leftover.id === lastDeletedId)
        throw new Error(`Профиль ${leftover.id} остался в DRAFT после удаления`);
      const row = this.getProfileRowById(leftover.id);
      await this.waitFor(row);
      await this.deleteProfileRow(row);
      lastDeletedId = leftover.id;
      leftover = this.findRunDraft((await this.openFolder('draft')).profiles ?? []);
    }
    this.draftProfileId = undefined;
  }

  /**
   * Находит draft-копию кейса этого прогона: по id созданной копии или по имени с меткой прогона.
   * @param profiles Профили папки Cal ID на вкладке DRAFT.
   * @returns Найденная копия либо undefined.
   */
  findRunDraft(profiles: { id: number; name: string }[]): { id: number; name: string } | undefined {
    return profiles.find(
      (profile) =>
        profile.id !== this.publicProfileId &&
        (profile.id === this.draftProfileId ||
          (profile.name === data.draftProfileName && isRunName(profile.name))),
    );
  }

  /**
   * Выполняет Preconditions: вход техником A, draft-копия "AA-900348 draft" через "Create editable
   * copy" в ECU Editor public-профиля и возврат на его вкладку "BINARIES & CONFIGURATIONS".
   */
  async prepareConfigBreadcrumbsCase(): Promise<void> {
    await this.logIn();
    this.loggedIn = true;
    this.publicProfileId = findSeededProfile(data.publicProfileName)?.id;
    this.draftProfileId = await this.createEditorCopy(
      this.publicId,
      data.publicProfileName,
      data.editableCopyOption,
      data.draftProfileName,
    );
    await this.openPublicFilesTab();
  }

  /**
   * Сценарий AA-900348-001: имя конфигурации ECM открывает вкладку "MAIN INFO" её страницы,
   * хлебные крошки ведут к профилю; для draft-профиля крошки начинаются с "Draft ECU Profiles".
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkConfigNameBreadcrumbs({
    configBreadcrumbsPage: page,
    expectedResult,
  }: ConfigBreadcrumbsFixtures): Promise<void> {
    const { expected, crumbs } = data;
    const { publicId } = page;

    // Шаг 1: имя конфигурации в поле "ECM configuration" public-профиля.
    await page.openEcmConfiguration(publicId);
    // 1.1: вкладка "MAIN INFO" страницы конфигурации.
    await page.checkUrl(
      page.page,
      new RegExp(`/profile/${publicId}/config/\\d+/info(\\?|$)`),
      {},
      expected.mainInfoTab,
    );
    await page.checkText(page.activeProfileTab, data.mainInfoTab, expected.mainInfoTab);
    // 1.2: крошки public-профиля.
    await page.checkCrumbs(
      [crumbs.publicRoot, data.calId, data.publicProfileName, data.configurationName],
      expected.publicCrumbs,
    );

    // Шаг 2: имя ECU-профиля в хлебных крошках; 2.1: вкладка "INFO" исходного профиля.
    await page.click(page.getCrumbLink(3));
    await page.checkUrl(
      page.page,
      new RegExp(`${data.routes.publicFolder}/profile/${publicId}/info(\\?|$)`),
      {},
      expected.profileInfoTab,
    );
    await page.checkText(page.activeProfileTab, data.infoTab, expected.profileInfoTab);
    await page.checkText(
      page.breadcrumbLast,
      formatExactPattern(data.publicProfileName),
      expected.profileInfoTab,
    );

    // Шаг 3: вкладка "BINARIES & CONFIGURATIONS" draft-профиля и имя конфигурации ECM.
    await page.openDraftFilesTab();
    await page.openEcmConfiguration(page.draftId);
    // 3.1: крошки draft-профиля.
    await page.checkCrumbs(
      [crumbs.draftRoot, data.calId, data.draftProfileName, data.configurationName],
      expectedResult,
    );
  }
}
