import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_SHARING_COUNTER as data } from '../testdata/ecuProfileSharingCounter.js';
import { EcuProfileTabBarPage } from './EcuProfileTabBarPage.js';

type SharingCounterFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileSharingCounterFixtures.js').test>[2]
>[0];

type CaseFolder = 'public' | 'draft';

/** Получатель шары в ответе GET /api/ECUProfile/<id>. */
type ShareRecipient = { company?: { name?: string } };

/**
 * Формирует регулярное выражение подписи вкладки с заданным счётчиком без учёта регистра:
 * в DOM подпись строчная, заглавной её делает CSS.
 * @param count Ожидаемое значение X.
 * @returns Регулярное выражение фрагмента подписи.
 */
function formatCounterLabel(count: number): RegExp {
  return new RegExp(`${data.sharingTabLabel} \\(${count}\\)`, 'i');
}

/**
 * Счётчик вкладки "TECH-TO-TECH SHARING (X)" страницы ECU-профиля (кейс AA-900355-001) и подготовка:
 * копия "AAT-REAL ECMTCM 1" с меткой прогона, её публикация в корень Cal ID и шара технику B;
 * уборка копии из PUBLIC и DRAFT.
 */
export class EcuProfileSharingCounterPage extends EcuProfileTabBarPage {
  private foreignProfileId: number | undefined;

  private draftProfileId: number | undefined;

  private sharedCopyId: number | undefined;

  /**
   * Возвращает имя копии кейса с меткой прогона для визардов Copy и NEW SHARE.
   * @returns Имя копии.
   */
  override get caseProfileName(): string {
    return data.sharedProfileName;
  }

  /**
   * Находит вкладку "TECH-TO-TECH SHARING (X)" открытой страницы профиля.
   * @returns Локатор ссылки вкладки.
   */
  get sharingTab(): Locator {
    return this.getProfileTab('sharing');
  }

  /**
   * Читает названия компаний — получателей шары профиля через API профиля.
   * @param id Идентификатор профиля.
   * @returns Имена компаний получателей.
   */
  async readShareRecipients(id: number): Promise<string[]> {
    const path = `${data.api.profile}${id}`;
    const body = await test.step(`Прочитать получателей шары профиля [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        const response = await fetch(url, { cache: 'no-store' });
        if (!response.ok) throw new Error(`Профиль: HTTP ${response.status}`);
        return (await response.json()) as { sharedWith?: ShareRecipient[] };
      }, path));
    return (body.sharedWith ?? []).map((item) => item.company?.name ?? '');
  }

  /**
   * Дожидается подписи вкладки "TECH-TO-TECH SHARING" с числом в скобках: счётчики появляются
   * после самих вкладок.
   */
  async waitForSharingCounter(): Promise<void> {
    await this.waitForSlowElement(this.sharingTab.filter({ hasText: /\(\d+\)/ }));
  }

  /**
   * Читает отображаемую подпись вкладки "TECH-TO-TECH SHARING (X)" (innerText учитывает CSS).
   * @returns Подпись вкладки с нормализованными пробелами.
   */
  async readSharingTabTitle(): Promise<string> {
    return test.step(`Прочитать подпись вкладки [локатор=${this.sharingTab}]`, async () =>
      (await this.sharingTab.innerText()).replace(/\s+/g, ' ').trim());
  }

  /**
   * Открывает профиль из корневой папки Cal ID нажатием на его имя в строке таблицы и дожидается
   * вкладки INFO со счётчиком вкладки "TECH-TO-TECH SHARING".
   * @param folder Вкладка раздела ECU Profiles.
   * @param id Идентификатор профиля.
   * @param name Имя профиля.
   */
  async openProfileFromFolder(folder: CaseFolder, id: number, name: string): Promise<void> {
    const row = this.getProfileRowById(id);
    await this.openFolderAtRow(folder, row);
    await this.scrollToFolderRow(row);
    await this.click(row.locator('.profile-name-link'));
    const root = folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder;
    const route = `${root}/profile/${id}/info`;
    await test.step(`Дождаться адреса страницы [путь=${route}]`, () =>
      this.page.waitForURL((url) => url.pathname === route, {
        timeout: data.slowResponseTimeoutMs,
      }));
    await this.waitForSlowElement(
      this.breadcrumbLast.filter({ hasText: new RegExp(`^\\s*${name}\\s*$`) }),
    );
    await this.waitForSharingCounter();
  }

  /**
   * Выполняет Cleanup: удаляет созданную тестом копию кейса (вместе с её шарой технику B) по id
   * из PUBLIC, а если её там нет (публикация не прошла) — из DRAFT.
   */
  async deleteSharingCounterCopies(): Promise<void> {
    const id = this.sharedCopyId;
    if (id === undefined) return;
    for (const folder of ['public', 'draft'] as const) {
      await this.openCaseFolder(folder);
      const link = this.getProfileRowById(id).locator('.profile-name-link');
      await this.scrollToListRow(link);
      if ((await link.count()) === 0) continue;
      await this.deleteProfileWithCheckbox(id);
      this.sharedCopyId = undefined;
      return;
    }
  }

  /**
   * Выполняет Preconditions: вход техником A; копия "AAT-REAL ECMTCM 1" с меткой прогона,
   * публикация в корень Cal ID и шара только технику B; стартовая страница — вкладка INFO
   * чужого профиля "AAT-REAL B rated".
   */
  async prepareSharingCounterCase(): Promise<void> {
    await this.logIn();
    const sourceId = await this.findFolderProfileId('public', data.sharedSourceName);
    this.sharedCopyId = await this.copyTemplateFromRow(sourceId);
    await this.publishDraftProfile(this.sharedCopyId, data.sharedProfileName);
    await this.submitRecipientShare();
    this.draftProfileId = await this.findFolderProfileId('draft', data.draftProfileName);
    this.foreignProfileId = await this.findFolderProfileId('public', data.foreignProfileName);
    await this.openCaseInfo('public', this.foreignProfileId, data.foreignProfileName);
    await this.waitForSharingCounter();
  }

  /**
   * Сценарий AA-900355-001: счётчик вкладки "TECH-TO-TECH SHARING (X)" чужого, собственного
   * нерасшаренного и собственного расшаренного технику B профилей.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkSharingTabCounter({
    sharingCounterPage: page,
    expectedResult,
  }: SharingCounterFixtures): Promise<void> {
    const { draftProfileId, sharedCopyId } = page;
    if (draftProfileId === undefined || sharedCopyId === undefined) {
      throw new Error('Профили кейса не подготовлены');
    }

    // Шаг 1, пункт 1.1: вкладка чужого профиля "AAT-REAL B rated".
    await page.checkTextContains(
      page.sharingTab,
      formatCounterLabel(data.counters.foreign),
      data.expected.foreign,
    );
    await page.checkEqual(
      (await page.readSharingTabTitle()).includes(
        `${data.sharingTabLabel} (${data.counters.foreign})`,
      ),
      true,
      'подпись вкладки чужого профиля содержит счётчик (0)',
      data.expected.foreign,
    );

    // Шаг 2, пункт 2.1: собственный нерасшаренный draft-профиль.
    await page.openProfileFromFolder('draft', draftProfileId, data.draftProfileName);
    await page.checkTextContains(
      page.sharingTab,
      formatCounterLabel(data.counters.unshared),
      data.expected.unshared,
    );
    await page.checkEqual(
      (await page.readSharingTabTitle()).includes(
        `${data.sharingTabLabel} (${data.counters.unshared})`,
      ),
      true,
      'подпись вкладки draft-профиля содержит счётчик (0)',
      data.expected.unshared,
    );

    // Шаг 3, пункт 3.1: собственный public-профиль, расшаренный только технику B.
    await page.openProfileFromFolder('public', sharedCopyId, data.sharedProfileName);
    await page.checkTextContains(
      page.sharingTab,
      formatCounterLabel(data.counters.shared),
      data.expected.shared,
    );
    await page.checkEqual(
      (await page.readSharingTabTitle()).includes(
        `${data.sharingTabLabel} (${data.counters.shared})`,
      ),
      true,
      'подпись вкладки расшаренного профиля содержит счётчик (1)',
      data.expected.shared,
    );
    await page.checkDeepEqual(
      await page.readShareRecipients(sharedCopyId),
      [data.recipientCompany],
      'получатели шары профиля — только техник B',
      expectedResult,
    );
  }
}
