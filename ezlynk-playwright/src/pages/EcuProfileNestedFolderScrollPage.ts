import { expect, test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_NESTED_FOLDER_SCROLL as data } from '../testdata/ecuProfileNestedFolderScroll.js';
import { ProfileFolderCreationPage } from './ProfileFolderCreationPage.js';

type NestedFolderScrollFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileNestedFolderScrollFixtures.js').test>[2]
>[0];

type FolderItem = { id: number; name: string };

type FolderListBody = {
  countTotal?: number;
  folders?: FolderItem[];
  profiles?: FolderItem[];
};

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Формирует test-id строк таблицы из ответа API списка папки: сначала подпапки, затем профили.
 * @param body Ответ API списка папки.
 * @returns Значения test-id строк в порядке ответа.
 */
function formatRowIds(body: FolderListBody): string[] {
  return [
    ...(body.folders ?? []).map((folder) => `ecu_folder_id_${folder.id}`),
    ...(body.profiles ?? []).map((profile) => `ecu_profile_id_${profile.id}`),
  ];
}

/** Прокрутка содержимого вложенной папки "AAT-REAL pub 5" и подготовка её содержимого. */
export class EcuProfileNestedFolderScrollPage extends ProfileFolderCreationPage {
  /** Порции списка папки, отданные стендом во время проверки, по значению skip. */
  private readonly servedPortions = new Map<number, string[]>();

  private trackingPortions = false;

  /** Число записей папки из первого ответа API после подготовки. */
  private countTotal = 0;

  /**
   * Находит строки таблицы текущей папки.
   * @returns Локатор строк таблицы.
   */
  get tableRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
  }

  /**
   * Находит строку таблицы по test-id.
   * @param testId Значение test-id строки (ecu_folder_id_N или ecu_profile_id_N).
   * @returns Локатор строки таблицы.
   */
  getRowByTestId(testId: string): Locator {
    return this.page.locator(`app-table-body-row[test-id="${testId}"]`);
  }

  /**
   * Находит видимый шаг визарда "Publish".
   * @returns Локатор активного шага.
   */
  get publishStep(): Locator {
    return this.page.locator('app-move-to-public-modal app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит папку "AAT-REAL pub 5" в дереве визарда "Publish".
   * @returns Локатор элемента дерева.
   */
  get publishTreeFolder(): Locator {
    return this.publishStep
      .locator('app-tree .item')
      .filter({ has: this.page.locator(`.item-name[title="${data.folder.name}"]`) });
  }

  /**
   * Находит кнопку видимого шага визарда "Publish" по тексту.
   * @param text Текст кнопки ("Next", "Publish").
   * @returns Локатор кнопки.
   */
  getPublishButton(text: string): Locator {
    return this.publishStep.locator('app-button').filter({ hasText: formatExactText(text) });
  }

  /**
   * Открывает 3dot-меню строки и выбирает пункт.
   * @param row Строка таблицы.
   * @param option Текст пункта меню.
   */
  async selectRowMenuOption(row: Locator, option: string): Promise<void> {
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon').first());
    await this.click(this.getMenuItem(option));
  }

  /**
   * Запускает ожидание HTTP-ответа с увеличенным тайм-аутом, подключая слушатель сразу.
   * @param description Путь API для названия шага.
   * @param predicate Условие выбора ответа.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startSlowResponseWait(
    description: string,
    predicate: (response: Response) => boolean,
  ): () => Promise<Response> {
    const pending = this.page.waitForResponse(predicate, { timeout: data.slowRequestTimeoutMs });
    pending.catch(() => undefined);
    return () => test.step(`Дождаться HTTP-ответа [путь=${description}]`, () => pending);
  }

  /**
   * Открывает страницу и дожидается первой порции списка по пути API.
   * @param route Маршрут страницы.
   * @param apiPath Путь API списка.
   * @param folderId Id папки списка; без него — корень Cal ID.
   * @returns Первая порция списка из ответа API.
   */
  async openList(route: string, apiPath: string, folderId?: number): Promise<FolderListBody> {
    const listed = this.startSlowResponseWait(apiPath, (response) => {
      const url = new URL(response.url());
      return (
        response.request().method() === 'GET' &&
        url.pathname === apiPath &&
        url.searchParams.get('folderId') === (folderId === undefined ? null : String(folderId)) &&
        response.ok()
      );
    });
    await this.openRoute(route);
    return (await (await listed()).json()) as FolderListBody;
  }

  /**
   * Открывает папку "AAT-REAL pub 5" на вкладке PUBLIC и дожидается её списка.
   * @returns Первая порция содержимого папки.
   */
  async openCaseFolder(): Promise<FolderListBody> {
    const body = await this.openList(data.routes.folder, data.api.publicList, data.folder.id);
    await this.waitFor(this.newButton);
    return body;
  }

  /**
   * Создаёт подпапки кейса в папке "AAT-REAL pub 5" через "+ New" → "Create folder" → "Create".
   */
  async createCaseFolders(): Promise<void> {
    await this.openCaseFolder();
    for (let index = 1; index <= data.folderCount; index += 1) {
      await this.openCreateFolderModal();
      await this.fill(this.folderNameInput, data.getFolderName(index));
      const created = this.startSlowResponseWait(
        data.api.createFolder,
        (response) =>
          response.request().method() === 'POST' &&
          new URL(response.url()).pathname === data.api.createFolder,
      );
      await this.click(this.getFooterButton('Create'));
      const response = await created();
      await this.checkEqual(response.ok(), true, 'создание подпапки принято стендом');
      await this.waitForSlowState(this.modal, 'detached');
    }
  }

  /**
   * Ожидает состояния элемента дольше тайм-аута метода: стенд бывает медленным после запросов.
   * @param locator Локатор элемента.
   * @param state Ожидаемое состояние элемента.
   */
  async waitForSlowState(locator: Locator, state: 'visible' | 'detached'): Promise<void> {
    await test.step(`Дождаться состояния элемента [локатор=${locator}, состояние=${state}]`, () =>
      locator.waitFor({ state, timeout: data.listTimeoutMs }));
  }

  /**
   * Копирует профиль "AAT-REAL pub 5" без открытия редактора; копия попадает в DRAFT.
   * @param name Имя копии.
   * @returns Id созданной копии.
   */
  async createProfileCopy(name: string): Promise<number> {
    await this.openList(data.routes.publicRoot, data.api.publicList);
    const copyNamed = this.startSlowResponseWait(
      data.api.copyName,
      (response) => new URL(response.url()).pathname === data.api.copyName,
    );
    const sourceRow = this.getRowByTestId(`ecu_profile_id_${data.sourceProfile.id}`);
    await this.selectRowMenuOption(sourceRow, data.copyOption);
    // Стенд подставляет имя копии по ответу CopyName; ввод до ответа перезаписывается.
    await copyNamed();
    await this.fill(this.copyNameInput, name);
    if (await this.openInEditorCheckbox.locator('.icon.checked').count())
      await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(this.openInEditorCheckbox.locator('.icon.checked'), 0);
    const created = this.startSlowResponseWait(
      data.api.copyProfile,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.copyProfile,
    );
    await this.click(this.getModalButton('app-modal-footer', 'Create'));
    const response = await created();
    const copied = response.ok() ? ((await response.json()) as { id?: number }) : {};
    await this.click(this.getModalButton('app-info-modal', 'OK'));
    await this.waitForSlowState(this.infoModalContent, 'detached');
    // Стенд иногда отвечает ошибкой ("REQUEST NOT COMPLETED"), но копия всё равно создаётся в DRAFT.
    return copied.id ?? this.findDraftCopy(name);
  }

  /**
   * Находит копию профиля в корне DRAFT по имени, дожидаясь её появления в списке.
   * @param name Имя копии.
   * @returns Id копии.
   */
  async findDraftCopy(name: string): Promise<number> {
    let found: FolderItem | undefined;
    await test.step(`Дождаться копии в DRAFT [имя=${name}]`, () =>
      expect
        .poll(
          async () => {
            const drafts = await this.openList(data.routes.draftRoot, data.api.draftList);
            found = (drafts.profiles ?? []).find((profile) => profile.name === name);
            return found?.id;
          },
          { timeout: data.slowRequestTimeoutMs },
        )
        .toBeDefined());
    if (!found) throw new Error(`Копия "${name}" не появилась в DRAFT`);
    return found.id;
  }

  /**
   * Публикует draft-копию в папку "AAT-REAL pub 5" через 3dot → "Publish" → папка → "Next" → "Publish".
   * @param id Id draft-копии.
   */
  async publishToCaseFolder(id: number): Promise<void> {
    await this.openList(data.routes.draftRoot, data.api.draftList);
    await this.selectRowMenuOption(this.getRowByTestId(`ecu_profile_id_${id}`), data.publishOption);
    await this.click(this.publishTreeFolder);
    await this.waitFor(this.publishTreeFolder.locator('.item-state img[src*="blue-tick"]'));
    await this.click(this.getPublishButton('Next'));
    await this.checkText(
      this.publishStep.locator('app-modal-title .title'),
      data.confirmPublishingTitle,
    );
    const publishPath = `/api/ECUProfile/${id}/Publish`;
    const published = this.startSlowResponseWait(
      publishPath,
      (response) =>
        response.request().method() === 'POST' && new URL(response.url()).pathname === publishPath,
    );
    await this.click(this.getPublishButton('Publish'));
    const response = await published();
    await this.checkEqual(response.ok(), true, 'публикация копии принята стендом');
    await this.checkEqual(
      new URL(response.url()).searchParams.get('folderId'),
      String(data.folder.id),
      'папка публикации',
    );
    await this.waitForSlowState(this.publishStep, 'detached');
  }

  /**
   * Удаляет запись строки через 3dot → "Delete" и кнопку "Delete" окна "DELETE 1 ITEM".
   * @param row Строка подпапки или профиля.
   * @param kind Вид записи: у подпапки и профиля разные меню и окна удаления.
   */
  async deleteRow(row: Locator, kind: 'folder' | 'profile'): Promise<void> {
    const isFolder = kind === 'folder';
    await this.hover(row);
    await this.click(
      row
        .locator(
          isFolder
            ? 'app-ecu-profile-folder-context-menu .dropdown-icon'
            : 'app-context-menu .dropdown-icon',
        )
        .first(),
    );
    await this.click(this.getMenuItem(data.deleteOption));
    await this.checkText(
      isFolder
        ? this.modal.locator('app-modal-title')
        : this.page.locator('app-delete-ecu-item-modal app-modal-title .title'),
      data.deleteModalTitle,
    );
    const deleted = this.startSlowResponseWait(
      data.api.deleteItems,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems,
    );
    await this.click(
      isFolder
        ? this.getFooterButton(data.deleteOption)
        : this.getModalButton('app-delete-ecu-item-modal', data.deleteOption),
    );
    const response = await deleted();
    await this.checkEqual(response.ok(), true, `удаление записи принято стендом [${kind}]`);
    await this.waitForSlowState(row, 'detached');
  }

  /**
   * Удаляет по одной записи папки "AAT-REAL pub 5" и копии в DRAFT, имена которых подходят под шаблон.
   * Удаление выбором всех строк не используется: оно удаляет всё содержимое папки.
   * @param pattern Шаблон имён записей кейса.
   */
  async deleteCaseItems(pattern: RegExp): Promise<void> {
    let body = await this.openCaseFolder();
    let own = (body.folders ?? []).filter((item) => pattern.test(item.name));
    let profiles = (body.profiles ?? []).filter((item) => pattern.test(item.name));
    while (own.length || profiles.length) {
      for (const folder of own)
        await this.deleteRow(this.getRowByTestId(`ecu_folder_id_${folder.id}`), 'folder');
      for (const profile of profiles)
        await this.deleteRow(this.getRowByTestId(`ecu_profile_id_${profile.id}`), 'profile');
      body = await this.openCaseFolder();
      own = (body.folders ?? []).filter((item) => pattern.test(item.name));
      profiles = (body.profiles ?? []).filter((item) => pattern.test(item.name));
    }
    const drafts = await this.openList(data.routes.draftRoot, data.api.draftList);
    for (const profile of (drafts.profiles ?? []).filter((item) => pattern.test(item.name)))
      await this.deleteRow(this.getRowByTestId(`ecu_profile_id_${profile.id}`), 'profile');
  }

  /**
   * Запоминает порции списка папки, которые стенд отдаёт таблице, начиная с первой порции.
   */
  trackServedPortions(): void {
    if (this.trackingPortions) return;
    this.trackingPortions = true;
    this.page.on('response', async (response) => {
      const url = new URL(response.url());
      if (
        url.pathname !== data.api.publicList ||
        url.searchParams.get('folderId') !== String(data.folder.id) ||
        !response.ok()
      )
        return;
      const skip = Number(url.searchParams.get('skip') ?? 0);
      if (skip === 0) this.servedPortions.clear();
      const body = (await response.json().catch(() => ({}))) as FolderListBody;
      this.servedPortions.set(skip, formatRowIds(body));
    });
  }

  /**
   * Выполняет Preconditions: вход техником A, наполнение папки "AAT-REAL pub 5" подпапками и профилями,
   * уменьшенное окно и открытая папка.
   */
  async prepareScrollCase(): Promise<void> {
    await this.logIn();
    await this.deleteCaseItems(data.variantPattern);
    await this.createCaseFolders();
    for (let index = 1; index <= data.profileCount; index += 1) {
      const id = await this.createProfileCopy(data.getProfileName(index));
      await this.publishToCaseFolder(id);
    }
    await test.step(`Установить уменьшенный размер окна [ширина=${data.viewport.width}, высота=${data.viewport.height}]`, () =>
      this.page.setViewportSize(data.viewport));
    this.trackServedPortions();
    const body = await this.openCaseFolder();
    this.countTotal = body.countTotal ?? 0;
    await this.waitFor(this.tableRows.first());
  }

  /**
   * Читает test-id строк, попадающих в видимую область таблицы под закреплённым заголовком.
   * @returns Значения test-id видимых строк сверху вниз.
   */
  readVisibleRowIds(): Promise<string[]> {
    return test.step(`Прочитать видимые строки таблицы [локатор=${this.tableRows}]`, () =>
      this.page.evaluate(() => {
        const header = document.querySelector('app-table-header-row');
        const top = header ? header.getBoundingClientRect().bottom : 0;
        return [...document.querySelectorAll('app-table-body app-table-body-row')]
          .filter((row) => {
            const box = row.getBoundingClientRect();
            return box.bottom > top && box.top < window.innerHeight;
          })
          .map((row) => row.getAttribute('test-id') ?? '');
      }));
  }

  /**
   * Читает test-id всех отрисованных строк таблицы в порядке DOM.
   * @returns Значения test-id строк.
   */
  readRenderedRowIds(): Promise<string[]> {
    return test.step(`Прочитать все строки таблицы [локатор=${this.tableRows}]`, async () =>
      (
        await this.tableRows.evaluateAll((rows) => rows.map((row) => row.getAttribute('test-id')))
      ).map((id) => id ?? ''));
  }

  /**
   * Ожидает, пока прокрутка документа не изменится два кадра подряд.
   */
  async waitForScrollSettled(): Promise<void> {
    await test.step(`Дождаться остановки прокрутки [кадров=${2}]`, () =>
      this.page.waitForFunction(
        () =>
          new Promise<boolean>((resolve) => {
            const before = window.scrollY;
            requestAnimationFrame(() =>
              requestAnimationFrame(() => resolve(window.scrollY === before)),
            );
          }),
        undefined,
        { timeout: data.listTimeoutMs },
      ));
  }

  /**
   * Прокручивает таблицу колесом мыши вниз до конца списка, догружая порции, и записывает видимые строки.
   * Конец — низ документа, отрисованы все записи папки и последняя из них есть в снимке того же поворота.
   * @returns Видимые строки до прокрутки и после каждого поворота колеса.
   */
  async scrollTableToEnd(): Promise<string[][]> {
    const header = await this.page.locator('app-table-header-row').boundingBox();
    const body = await this.page.locator('app-table-body').boundingBox();
    if (!header || !body) throw new Error('Таблица папки не отображается');
    const pointerY = Math.round((header.y + header.height + data.viewport.height) / 2);
    await this.performAction(`Навести курсор на таблицу [y=${pointerY}]`, () =>
      this.page.mouse.move(body.x + body.width / 2, pointerY),
    );
    const snapshots = [await this.readVisibleRowIds()];
    for (let turn = 0; turn < data.maxWheelTurns; turn += 1) {
      await this.performAction(`Прокрутить таблицу колесом мыши [сдвиг=${data.wheelStepPx}]`, () =>
        this.page.mouse.wheel(0, data.wheelStepPx),
      );
      await this.waitForScrollSettled();
      const snapshot = await this.readVisibleRowIds();
      snapshots.push(snapshot);
      const atBottom = await this.page.evaluate(
        () =>
          Math.ceil(window.scrollY + window.innerHeight) >=
          document.documentElement.scrollHeight - 1,
      );
      if (!atBottom) continue;
      const renderedIds = await this.readRenderedRowIds();
      const rendered = renderedIds.length;
      // Последняя порция может отрисоваться после снимка: тогда колесо крутится дальше до её показа.
      if (rendered >= this.countTotal) {
        if (snapshot.includes(renderedIds.at(-1) ?? '')) return snapshots;
        continue;
      }
      // Следующая порция подгружается при достижении конца документа.
      await test.step(`Дождаться следующей порции строк [после=${rendered}]`, () =>
        this.tableRows.nth(rendered).waitFor({ state: 'attached', timeout: data.listTimeoutMs }));
    }
    throw new Error(`Конец таблицы не достигнут за ${data.maxWheelTurns} поворотов колеса`);
  }

  /**
   * Сценарий AA-900327-001: прокрутка содержимого папки "AAT-REAL pub 5" в уменьшенном окне.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkNestedFolderScroll({
    scrollPage: page,
    expectedResult,
  }: NestedFolderScrollFixtures): Promise<void> {
    // Данные кейса: записи папки не помещаются в видимую область.
    const initial = await page.readVisibleRowIds();
    await page.checkBelow(initial.length, page.countTotal, 'видимые строки до прокрутки');

    // Шаг 1: прокрутить таблицу вниз по вертикали.
    const snapshots = await page.scrollTableToEnd();
    const rendered = await page.readRenderedRowIds();
    const served = [...page.servedPortions.entries()]
      .sort(([left], [right]) => left - right)
      .flatMap(([, ids]) => ids);
    const appeared = [...new Set(snapshots.flat())];
    const brokenSnapshots = snapshots.filter((snapshot) => {
      const start = rendered.indexOf(snapshot[0] ?? '');
      return start < 0 || snapshot.some((id, offset) => rendered[start + offset] !== id);
    });
    const step = data.expected.nextRowsShown;
    await page.checkMinimum(
      new Set(snapshots.map((snapshot) => snapshot.join())).size,
      2,
      'разных состояний видимой области',
      step,
    );
    await page.checkEqual(rendered.length, page.countTotal, 'строк таблицы после прокрутки', step);
    await page.checkEqual(
      new Set(rendered).size,
      rendered.length,
      'уникальных строк таблицы',
      step,
    );
    await page.checkDeepEqual(rendered, served, 'порядок строк = порядок записей API', step);
    await page.checkDeepEqual(brokenSnapshots, [], 'видимые области вне порядка записей', step);
    await page.checkDeepEqual(
      appeared,
      rendered,
      'порядок появления строк в видимой области',
      step,
    );
    await page.checkContains(
      snapshots.at(-1),
      rendered.at(-1),
      'последняя запись видна',
      expectedResult,
    );
  }
}
