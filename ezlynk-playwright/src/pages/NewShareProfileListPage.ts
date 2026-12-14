import { test, type Locator } from '@playwright/test';
import {
  NEW_SHARE_CAL_ID_CHOICE as calIdData,
  type ProfileListKind,
} from '../testdata/newShareCalIdChoice.js';
import { NEW_SHARE_PROFILE_LIST as data } from '../testdata/newShareProfileList.js';
import { expect } from '../uiFixtures.js';
import { NewShareCalIdChoicePage } from './NewShareCalIdChoicePage.js';

type NewShareProfileListFixtures = Parameters<
  Parameters<typeof import('../testdata/newShareProfileListFixtures.js').test>[2]
>[0];

/** Элемент списка с идентификатором и именем. */
type NamedItem = { id: number; name: string };

/** Ответ POST /api/ecuProfileSharing/available/ecuProfiles. */
type AvailableProfiles = {
  folderId?: number | null;
  fullScopeEcuProfileCount?: number;
  folders?: NamedItem[];
  ecuProfiles?: NamedItem[];
};

/** Ответ GET списка папки Cal ID: папки и профили. */
type FolderList = { folders?: NamedItem[]; profiles?: NamedItem[] };

/** Ответ GET шар Cal ID техника B. */
type CalIdShares = { records?: { ecuProfiles?: { name: string }[] }[] };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Сортирует копию списка строк.
 * @param values Строки.
 * @returns Отсортированная копия.
 */
function sortNames(values: string[]): string[] {
  return [...values].sort((a, b) => a.localeCompare(b));
}

/**
 * Визард "NEW SHARE" техника A, открытый с вкладки "SHARED BY ME" (кейс AA-900853-001): шаг
 * "3. SELECT PROFILES" с деревом доступных для шаринга профилей выбранного Cal ID.
 */
export class NewShareProfileListPage extends NewShareCalIdChoicePage {
  /**
   * Находит строки профилей дерева шага "3. SELECT PROFILES".
   * @returns Локатор строк профилей.
   */
  get treeProfileRows(): Locator {
    return this.currentStep.locator('li.ecu-profiles-and-folders-tree__row._ecu-profile');
  }

  /**
   * Находит строки папок дерева шага "3. SELECT PROFILES".
   * @returns Локатор строк папок.
   */
  get treeFolderRows(): Locator {
    return this.currentStep.locator('li.ecu-profiles-and-folders-tree__row._folder');
  }

  /**
   * Находит строки папок дерева, в которых есть доступные для шаринга профили.
   * @returns Локатор строк папок без класса _no-available_ecu-profiles.
   */
  get availableFolderRows(): Locator {
    return this.currentStep.locator(
      'li.ecu-profiles-and-folders-tree__row._folder:not(._no-available_ecu-profiles)',
    );
  }

  /**
   * Находит строку профиля дерева шага "3. SELECT PROFILES" по имени.
   * @param name Имя профиля.
   * @returns Локатор строки профиля.
   */
  getTreeProfileRow(name: string): Locator {
    // Профиль с тем же именем может быть и в корне, и в папке — достаточно первой строки.
    return this.treeProfileRows.and(this.page.locator(`[title=${JSON.stringify(name)}]`)).first();
  }

  /**
   * Открывает корневую папку Cal ID и прокручивает таблицу, пока бесконечная прокрутка не подгрузит
   * строку профиля: стенд сначала отдаёт только первые 15 строк.
   * @param kind Вкладка раздела "ECU Profiles".
   * @param calId Cal ID.
   * @param name Имя профиля, строка которого нужна на странице.
   */
  override async openRootWithProfile(
    kind: ProfileListKind,
    calId: string,
    name: string,
  ): Promise<void> {
    const rows = this.page.locator('app-table-body-row');
    const row = this.getProfileRow(name);
    await this.openRoute(calIdData.routes.buildRoot(kind, calId));
    await test.step(`Дождаться строки профиля [профиль=${name}, cal_id=${calId}]`, async () => {
      await rows.first().waitFor({ timeout: calIdData.loadTimeoutMs });
      await expect(async () => {
        if (!(await row.count())) await this.scrollToListRow(row.first());
        if (!(await row.count())) {
          const last = rows.last();
          await last.scrollIntoViewIfNeeded();
          const box = await last.boundingBox();
          if (box) await this.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          await this.page.mouse.wheel(0, data.scrollStepPx);
          await expect(row.first()).toBeAttached({ timeout: data.scrollWaitMs });
        }
        await row.first().scrollIntoViewIfNeeded();
      }).toPass({ timeout: calIdData.loadTimeoutMs });
      await this.visibleSpinner.waitFor({ state: 'detached', timeout: calIdData.loadTimeoutMs });
    });
  }

  /**
   * Preconditions кейса: вход техником A, собственная public-копия кейса с меткой прогона в корне
   * Cal ID, стартовая вкладка "SHARED BY ME" с доступной кнопкой "New share".
   */
  async prepareProfileList(): Promise<void> {
    // Email техника B читается до входа: без переменной окружения кейс падает на подготовке.
    this.technicianBEmail = calIdData.readTechnicianBEmail();
    await this.prepareCase();
    const name = data.buildCopyName();
    if ((await this.findRootProfileId('public', data.calId, name)) === undefined) {
      const draftId =
        (await this.findRootProfileId('draft', data.calId, name)) ??
        (await this.copyBaseProfile({ calId: data.calId, baseProfile: data.baseProfile }, name));
      await this.publishDraftProfile(data.calId, draftId);
    }
    await test.step(`Дождаться Cal ID в списке доступных для шаринга [cal_id=${data.calId}]`, () =>
      expect
        .poll(async () => (await this.readAvailableCalIds()).includes(data.calId), {
          timeout: calIdData.operationTimeoutMs,
          intervals: calIdData.copyPollIntervalsMs,
        })
        .toBe(true));
    await this.openSharedByMe();
  }

  /**
   * Читает имена всех public-профилей Cal ID обходом папок в ширину.
   * @returns Имена профилей корня и всех вложенных папок.
   */
  async readAllPublicProfileNames(): Promise<string[]> {
    const path = calIdData.api.buildList('public', data.calId);
    const names: string[] = [];
    const queue: (number | undefined)[] = [undefined];
    const visited = new Set<number>();
    while (queue.length) {
      const folderId = queue.shift();
      const params: Record<string, string> = { ...calIdData.api.listQuery };
      if (folderId !== undefined) params.folderId = String(folderId);
      const body = await this.readApi<FolderList>(path, params);
      names.push(...(body?.profiles ?? []).map((profile) => profile.name));
      for (const folder of body?.folders ?? []) {
        if (visited.has(folder.id)) continue;
        visited.add(folder.id);
        queue.push(folder.id);
      }
    }
    return names;
  }

  /**
   * Читает имена профилей Cal ID кейса, уже расшаренных технику B.
   * @returns Имена расшаренных профилей (пустой список, если шары Cal ID нет).
   */
  async readSharedProfileNames(): Promise<string[]> {
    const email = calIdData.readTechnicianBEmail();
    const company = await this.readApi<{ value?: number }>(calIdData.api.companyId, { email });
    if (company?.value === undefined) throw new Error('Не найден Id компании техника B');
    const calIds = await this.readApi<{ items?: NamedItem[] }>(calIdData.api.availableCalIds, {
      receiverCompanyId: String(company.value),
      ecuProfileIdToInclude: '',
    });
    const calId = (calIds?.items ?? []).find((item) => item.name === data.calId);
    if (!calId) throw new Error(`Cal ID ${data.calId} нет в списке доступных для шаринга`);
    const shares = await this.readApi<CalIdShares>(data.api.buildShares(company.value), {
      id: String(calId.id),
      type: data.api.shareType,
    });
    return (shares?.records ?? []).flatMap((record) =>
      (record.ecuProfiles ?? []).map((profile) => profile.name),
    );
  }

  /**
   * Вычисляет независимо от визарда профили, которые обязаны быть в списке: профили кейса и копия
   * прогона, существующие среди public-профилей Cal ID и ещё не расшаренные технику B.
   * @returns Имена ожидаемых профилей.
   */
  async readExpectedListedProfiles(): Promise<string[]> {
    const existing = new Set(await this.readAllPublicProfileNames());
    const shared = new Set(await this.readSharedProfileNames());
    return [...new Set([...data.caseProfiles, data.buildCopyName()])].filter(
      (name) => existing.has(name) && !shared.has(name),
    );
  }

  /**
   * Шаг 4: выбирает Cal ID кейса и дожидается выделения строки.
   */
  async selectCaseCalId(): Promise<void> {
    const row = this.getCalIdItem(data.calId);
    await this.click(row);
    await this.waitFor(row.and(this.page.locator(data.selectedRowSelector)));
  }

  /**
   * Раскрывает свёрнутые папки дерева с доступными профилями (включая появившиеся вложенные) и
   * собирает ответы стенда с их содержимым.
   * @returns Ответы available/ecuProfiles раскрытых папок.
   */
  async expandAvailableFolders(): Promise<AvailableProfiles[]> {
    const responses: AvailableProfiles[] = [];
    for (let index = 0; index < (await this.availableFolderRows.count()); index++) {
      const icon = this.availableFolderRows
        .nth(index)
        .locator('.ecu-profiles-and-folders-tree__collapser-icon')
        .first();
      if (!data.collapsedClass.test((await this.getAttribute(icon, 'class')) ?? '')) continue;
      const loaded = this.trackSlowResponse('POST', (path) => path === data.api.availableProfiles);
      await this.click(icon);
      const response =
        await test.step(`Дождаться содержимого папки [путь=${data.api.availableProfiles}, строка=${index}]`, () =>
          loaded);
      if (!response.ok())
        throw new Error(`POST ${data.api.availableProfiles}: HTTP ${response.status()}`);
      responses.push((await response.json()) as AvailableProfiles);
      await this.waitFor(this.globalSpinner, 'hidden');
    }
    return responses;
  }

  /**
   * Шаг 5: нажимает "Next", дожидается шага "3. SELECT PROFILES" и раскрывает папки с доступными
   * профилями.
   * @returns Ответ корня Cal ID и ответы раскрытых папок.
   */
  async openProfileSelection(): Promise<{
    root: AvailableProfiles;
    folders: AvailableProfiles[];
  }> {
    const listed = this.trackSlowResponse('POST', (path) => path === data.api.availableProfiles);
    await this.click(this.nextButton);
    const response =
      await test.step(`Дождаться списка профилей [путь=${data.api.availableProfiles}]`, () =>
        listed);
    if (!response.ok())
      throw new Error(`POST ${data.api.availableProfiles}: HTTP ${response.status()}`);
    const root = (await response.json()) as AvailableProfiles;
    if (typeof root.fullScopeEcuProfileCount !== 'number')
      throw new Error(`В ответе ${data.api.availableProfiles} нет fullScopeEcuProfileCount`);
    await test.step(`Дождаться шага визарда [шаг=${data.selectProfilesStep}]`, async () => {
      await this.activeBreadcrumb
        .filter({ hasText: formatExactText(data.selectProfilesStep) })
        .waitFor({ timeout: calIdData.loadTimeoutMs });
      await this.globalSpinner.waitFor({ state: 'hidden', timeout: calIdData.loadTimeoutMs });
    });
    return { root, folders: await this.expandAvailableFolders() };
  }

  /**
   * Читает имена профилей из атрибута title строк дерева.
   * @returns Имена профилей дерева.
   */
  async readTreeProfileNames(): Promise<string[]> {
    return test.step(`Прочитать профили дерева [локатор=${this.treeProfileRows}]`, () =>
      this.treeProfileRows.evaluateAll((rows) =>
        rows.map((row) => row.getAttribute('title') ?? ''),
      ));
  }

  /**
   * Читает имена папок дерева: title (или текст) собственной строки каждой папки.
   * @returns Имена папок дерева.
   */
  async readTreeFolderNames(): Promise<string[]> {
    return test.step(`Прочитать папки дерева [локатор=${this.treeFolderRows}]`, () =>
      this.treeFolderRows.evaluateAll((rows) =>
        rows.map((row) => {
          const line = row.querySelector('.ecu-profiles-and-folders-tree__line');
          return (line?.getAttribute('title') ?? line?.textContent ?? '').trim();
        }),
      ));
  }

  /**
   * Cleanup: удаляет копию кейса этого прогона (имя с меткой прогона) на вкладках DRAFT и PUBLIC
   * Cal ID кейса.
   */
  async deleteCaseCopy(): Promise<void> {
    const name = data.buildCopyName();
    for (const kind of ['draft', 'public'] as const) {
      while ((await this.findRootProfileId(kind, data.calId, name)) !== undefined)
        await this.deleteProfileWithMenu(kind, data.calId, name);
    }
  }

  /**
   * Сценарий AA-900853-001: "New share" открывает визард "NEW SHARE" на шаге "1. CHOOSE TECHNICIAN";
   * после Email техника B, "Next", выбора Cal ID F_SUPERDUTY_1112_67LCA и "Next" шаг
   * "3. SELECT PROFILES" показывает все доступные для шаринга профили Cal ID.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkAllAvailableProfilesListed({
    newShareProfileListPage: page,
    expectedResult,
  }: NewShareProfileListFixtures): Promise<void> {
    const expected11 = data.expected.wizardOpened;
    const expected51 = data.expected.profilesListed;

    // Шаг 1: кнопка "New share".
    await page.click(page.newShareButton);

    // 1.1: визард "NEW SHARE" открыт на шаге "1. CHOOSE TECHNICIAN".
    await page.checkVisibility(page.wizard, expected11);
    await page.checkText(page.wizardTitle, formatExactText(calIdData.wizardTitle), expected11);
    await page.checkText(
      page.activeBreadcrumb,
      formatExactText(calIdData.chooseTechnicianStep),
      expected11,
    );

    // Шаги 2–3: Email техника B и "Next".
    await page.openCalIdChoice();
    // Шаг 4: Cal ID кейса.
    await page.selectCaseCalId();
    // Независимое ожидание: профили кейса и копия прогона, ещё не расшаренные технику B.
    const listed = await page.readExpectedListedProfiles();

    // Шаг 5: переход к выбору профилей.
    const { root, folders } = await page.openProfileSelection();
    const responses = [root, ...folders];

    // 5.1: дерево совпадает с ответом стенда, число профилей равно fullScopeEcuProfileCount,
    // копия прогона и нерасшаренные профили кейса в списке.
    await page.checkText(
      page.activeBreadcrumb,
      formatExactText(data.selectProfilesStep),
      expected51,
    );
    await page.checkDeepEqual(
      sortNames(await page.readTreeProfileNames()),
      sortNames(responses.flatMap((body) => (body.ecuProfiles ?? []).map((item) => item.name))),
      'профили дерева и ответ available/ecuProfiles',
      expected51,
    );
    await page.checkDeepEqual(
      sortNames(await page.readTreeFolderNames()),
      sortNames(responses.flatMap((body) => (body.folders ?? []).map((item) => item.name))),
      'папки дерева и ответ available/ecuProfiles',
      expected51,
    );
    await page.checkElementCount(
      page.treeProfileRows,
      Number(root.fullScopeEcuProfileCount),
      expected51,
    );
    // Копия прогона создана подготовкой и не расшарена — она обязана быть в списке; ею проверка завершается.
    const copyName = data.buildCopyName();
    await page.checkContains(listed, copyName, 'копия кейса среди ожидаемых профилей', expected51);
    for (const name of listed.filter((item) => item !== copyName))
      await page.checkVisibility(page.getTreeProfileRow(name), expected51);
    await page.checkVisibility(page.getTreeProfileRow(copyName), expectedResult);
  }
}
