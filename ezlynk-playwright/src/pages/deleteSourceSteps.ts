import { test, type Locator, type Page, type Response } from '@playwright/test';
import { ECU_PROFILE_DELETE_SOURCE as data } from '../testdata/ecuProfileDeleteSource.w7.js';
import type { WebPageObject } from './WebPageObject.w7-1.js';

type FolderKind = 'public' | 'draft';

/** Сессия техника кейса AA-900543-001: страница браузера, переход по пути и догрузка строк таблицы. */
export type DeleteSourceSession = WebPageObject & {
  readonly page: Page;
  /** Открывает путь стенда в сессии техника. */
  openRoute(path: string): Promise<void>;
  /** Догружает порции таблицы прокруткой до строки; true, если строка появилась. */
  scrollToListRow(row: Locator): Promise<boolean>;
};

/** Сколько раз открывать корень Cal ID заново, если строка не нашлась (порция списка оборвалась). */
const ROOT_OPEN_ATTEMPTS = 2;

/**
 * Формирует регулярное выражение точного совпадения текста с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
export function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Находит строку профиля таблицы по id.
 * @param page Страница сессии.
 * @param id Идентификатор профиля.
 * @returns Локатор строки.
 */
export function getProfileRowById(page: Page, id: number): Locator {
  return page.locator(`app-table-body-row[test-id="ecu_profile_id_${id}"]`);
}

/**
 * Находит строку профиля таблицы по точному имени (полное имя — в атрибуте title ссылки).
 * @param page Страница сессии.
 * @param name Имя профиля.
 * @returns Локатор строки.
 */
export function getNamedProfileRow(page: Page, name: string): Locator {
  return page
    .locator('app-table-body-row[test-id^="ecu_profile_id_"]')
    .filter({ has: page.locator(`.profile-name-link[title="${name}"]`) });
}

/**
 * Находит пункт открытого меню 3dot по тексту.
 * @param page Страница сессии.
 * @param text Текст пункта меню.
 * @returns Локатор пункта меню.
 */
export function getMenuItem(page: Page, text: string): Locator {
  return page.locator('app-context-menu-item').filter({ hasText: formatExactText(text) });
}

/**
 * Находит кнопку модального окна по точному тексту.
 * @param page Страница сессии.
 * @param host Селектор компонента окна.
 * @param text Текст кнопки.
 * @returns Локатор кнопки.
 */
export function getModalButton(page: Page, host: string, text: string): Locator {
  return page.locator(`${host} app-button`).filter({ hasText: formatExactText(text) });
}

/**
 * Сразу подключает ожидание ответа стенда на запрос, который отправит само приложение.
 * @param page Страница сессии.
 * @param method HTTP-метод запроса.
 * @param path Путь запроса.
 * @param timeoutMs Предельное время ожидания.
 * @returns Функция ожидания ответа внутри шага отчёта.
 */
export function startResponseWait(
  page: Page,
  method: string,
  path: string,
  timeoutMs: number = data.apiTimeoutMs,
): () => Promise<Response> {
  const expected = path.toLowerCase();
  const pending = page.waitForResponse(
    (response) =>
      response.request().method() === method &&
      new URL(response.url()).pathname.toLowerCase() === expected,
    { timeout: timeoutMs },
  );
  pending.catch(() => undefined);
  return () => test.step(`Дождаться HTTP-ответа [метод=${method}, путь=${path}]`, () => pending);
}

/**
 * Читает id строки таблицы из атрибута test-id.
 * @param session Сессия техника.
 * @param row Строка профиля.
 * @returns Идентификатор профиля.
 */
export async function readRowId(session: DeleteSourceSession, row: Locator): Promise<number> {
  const testId = await session.getAttribute(row.first(), 'test-id', { required: true });
  const id = Number(/^ecu_profile_id_(\d+)$/.exec(testId)?.[1]);
  if (!Number.isInteger(id)) throw new Error(`Строка без id профиля: test-id=${testId}`);
  return id;
}

/**
 * Открывает корень Cal ID с сортировкой по имени по возрастанию и догружает порции до строки,
 * как пользователь; при неудаче открывает папку ещё раз.
 * @param session Сессия техника.
 * @param kind Вкладка раздела "ECU Profiles".
 * @param row Строка профиля.
 * @returns true, если строка найдена.
 */
export async function openSortedRootAtRow(
  session: DeleteSourceSession,
  kind: FolderKind,
  row: Locator,
): Promise<boolean> {
  const listPath = data.api.buildList(kind).toLowerCase();
  for (let attempt = 1; attempt <= ROOT_OPEN_ATTEMPTS; attempt += 1) {
    // Первая порция, которую запрашивает само приложение: пустой папке прокручивать нечего.
    const listed = session.page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname.toLowerCase() === listPath,
      { timeout: data.apiTimeoutMs },
    );
    listed.catch(() => undefined);
    await session.openRoute(data.routes.buildSortedRoot(kind));
    const response = await test.step(`Дождаться первой порции списка [путь=${listPath}]`, () =>
      listed.catch(() => undefined));
    if (response?.ok()) {
      const body = (await response.json().catch(() => ({}))) as { countTotal?: unknown };
      if (body.countTotal === 0) return false;
    }
    if (await session.scrollToListRow(row)) return true;
  }
  return false;
}

/**
 * Находит id своего профиля по имени в корне Cal ID прокруткой таблицы.
 * @param session Сессия техника.
 * @param kind Вкладка раздела "ECU Profiles".
 * @param name Имя профиля этого прогона.
 * @returns Идентификатор профиля или undefined, если строки нет.
 */
export async function findProfileIdByName(
  session: DeleteSourceSession,
  kind: FolderKind,
  name: string,
): Promise<number | undefined> {
  const row = getNamedProfileRow(session.page, name);
  if (!(await openSortedRootAtRow(session, kind, row))) return undefined;
  return readRowId(session, row);
}

/**
 * Открывает вкладку INFO профиля по id и дожидается меню профиля или страницы "not found".
 * @param session Сессия техника.
 * @param kind Вкладка раздела "ECU Profiles".
 * @param id Идентификатор профиля.
 * @returns true, если профиль открылся.
 */
export async function openProfileInfo(
  session: DeleteSourceSession,
  kind: FolderKind,
  id: number,
): Promise<boolean> {
  await session.openRoute(data.routes.buildInfo(kind, id));
  const menuButton = session.page.locator('app-ecu-profile-context-menu .dropdown-icon').first();
  return Promise.race([
    menuButton.waitFor({ timeout: data.apiTimeoutMs }).then(() => true),
    session.page.waitForURL(/\/wp\/notFound/, { timeout: data.apiTimeoutMs }).then(() => false),
  ]).catch(() => false);
}

/**
 * Выбирает пункт меню 3dot открытой вкладки INFO профиля.
 * @param session Сессия техника.
 * @param option Текст пункта меню.
 */
export async function selectInfoOption(
  session: DeleteSourceSession,
  option: string,
): Promise<void> {
  const { page } = session;
  await session.waitFor(
    page.locator('#scripts-loading-spinner-id .loading-spinner-container-new'),
    'hidden',
  );
  await session.click(page.locator('app-ecu-profile-context-menu .dropdown-icon').first());
  await session.click(getMenuItem(page, option));
}

/**
 * Создаёт копию профиля с его вкладки INFO: 3dot → "Copy" → имя → снять "Open in editor" → "Create" →
 * "OK". Копия попадает в корень Cal ID на вкладке DRAFT; id берётся из ответа стенда на копирование,
 * а если стенд не ответил вовремя (копия всё равно создаётся) — из строки DRAFT по имени.
 * @param session Сессия техника.
 * @param kind Вкладка копируемого профиля.
 * @param sourceId Идентификатор копируемого профиля.
 * @param name Имя копии.
 * @returns Идентификатор копии.
 */
export async function createInfoCopy(
  session: DeleteSourceSession,
  kind: FolderKind,
  sourceId: number,
  name: string,
): Promise<number> {
  const { page } = session;
  if (!(await openProfileInfo(session, kind, sourceId)))
    throw new Error(`Профиль ${sourceId} не открылся на вкладке ${kind}`);
  const named = startResponseWait(page, 'PUT', data.api.copyName);
  await selectInfoOption(session, data.menu.copy);
  await named();
  const modal = page.locator('app-copy-ecu-profile-modal');
  const checkbox = modal.locator('app-check-box.open-in-editor');
  await session.waitFor(checkbox);
  if (await checkbox.locator('.icon.checked').count()) await session.click(checkbox);
  await session.checkElementCount(checkbox.locator('.icon.checked'), 0);
  const nameInput = modal.locator('input[formcontrolname="name"]');
  await session.fill(nameInput, name);
  await session.checkValue(nameInput, name);
  const created = startResponseWait(page, 'POST', data.api.copyProfile, data.copyTimeoutMs);
  await session.click(getModalButton(page, 'app-copy-ecu-profile-modal', data.buttons.create));
  // Стенд иногда отвечает на копирование дольше минуты или показывает "REQUEST NOT COMPLETED",
  // но копия всё равно создаётся: ждём ответа или информационного окна.
  const infoTitle = page.locator('app-info-modal .app-modal__content app-modal-title .title');
  const response = await test.step(`Дождаться результата копирования [профиль=${name}]`, () =>
    Promise.race([
      created().catch(() => undefined),
      infoTitle
        .first()
        .waitFor({ timeout: data.copyTimeoutMs })
        .then(
          () => undefined,
          () => undefined,
        ),
    ]));
  await session.waitFor(infoTitle.first());
  await session.click(getModalButton(page, 'app-info-modal', data.buttons.ok));
  await session.waitFor(infoTitle.first(), 'detached');
  if (response?.ok()) {
    const { id } = (await response.json()) as { id?: unknown };
    if (typeof id === 'number') return id;
  }
  const id = await findProfileIdByName(session, 'draft', name);
  if (id === undefined) throw new Error(`Копия "${name}" не найдена в корне Cal ID на DRAFT`);
  return id;
}

/**
 * Удаляет свой профиль по id с его вкладки INFO: 3dot → "Delete" → "Delete" в окне "DELETE 1 ITEM".
 * Профиль ищется на вкладках PUBLIC и DRAFT; если его нет ни там, ни там, ничего не делает.
 * @param session Сессия владельца профиля.
 * @param id Идентификатор профиля, созданного этим прогоном.
 */
export async function deleteOwnProfileById(
  session: DeleteSourceSession,
  id: number,
): Promise<void> {
  const { page } = session;
  for (const kind of ['public', 'draft'] as const) {
    if (!(await openProfileInfo(session, kind, id))) continue;
    await selectInfoOption(session, data.menu.delete);
    await session.checkText(
      page.locator('app-delete-ecu-item-modal app-modal-title'),
      data.deleteModalTitle,
    );
    const deleted = startResponseWait(page, 'DELETE', data.api.deleteItems);
    await session.click(getModalButton(page, 'app-delete-ecu-item-modal', data.menu.delete));
    const response = await deleted();
    if (!response.ok()) throw new Error(`Удаление профиля ${id}: HTTP ${response.status()}`);
    return;
  }
}
