import tls from 'node:tls';

/** Настройки подключения к почтовому ящику по IMAP (TLS). */
export type ImapOptions = {
  host: string;
  user: string;
  password: string;
  port?: number;
  socketTimeoutMs?: number;
};

/** Письмо из ящика: папка и UID для удаления, тема, адресаты и декодированное содержимое. */
export type MailMessage = {
  folder: string;
  uid: number;
  subject: string;
  to: string;
  html: string;
  text: string;
};

/**
 * Условия поиска писем: адресат (подстрока заголовков To/Delivered-To), точная тема
 * (без темы подходят письма с любой темой), дата начала и необязательная фраза текста
 * (поиск IMAP TEXT на сервере — для ящиков с большим числом писем за день).
 */
export type MailFilter = {
  recipient: string;
  subject?: string;
  since: Date;
  text?: string;
};

type FetchRecord = { uid: number; literal: string };
type MimePart = { headers: Map<string, string>; body: string };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Экранирует строку для команды IMAP в двойных кавычках.
 * @param value Исходная строка.
 * @returns Строка в кавычках.
 */
function formatImapString(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/**
 * Форматирует дату для критерия SINCE (DD-Mon-YYYY).
 * @param date Дата.
 * @returns Дата в формате IMAP.
 */
function formatImapDate(date: Date): string {
  return `${date.getUTCDate()}-${MONTHS[date.getUTCMonth()] ?? 'Jan'}-${date.getUTCFullYear()}`;
}

/**
 * Декодирует байты (строка latin1) в текст заданной кодировки.
 * @param bytes Байты как строка latin1.
 * @param charset Кодировка из заголовка.
 * @returns Текст.
 */
function decodeBytes(bytes: Buffer, charset = 'utf-8'): string {
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

/**
 * Декодирует quoted-printable в байты.
 * @param value Закодированный текст.
 * @param underscoreIsSpace В encoded-word символ "_" означает пробел.
 * @returns Байты.
 */
function decodeQuotedPrintable(value: string, underscoreIsSpace = false): Buffer {
  const text = (underscoreIsSpace ? value.replace(/_/g, ' ') : value).replace(/=\r?\n/g, '');
  const bytes: number[] = [];
  for (let index = 0; index < text.length; index++) {
    const hex = text.slice(index + 1, index + 3);
    if (text[index] === '=' && /^[0-9A-Fa-f]{2}$/.test(hex)) {
      bytes.push(parseInt(hex, 16));
      index += 2;
    } else {
      bytes.push(text.charCodeAt(index) & 0xff);
    }
  }
  return Buffer.from(bytes);
}

/**
 * Декодирует encoded-word (RFC 2047) в значении заголовка.
 * @param value Значение заголовка.
 * @returns Читаемое значение.
 */
function decodeHeaderValue(value: string): string {
  return value
    .replace(/\?=\s+=\?/g, '?==?')
    .replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (_match, charset: string, kind: string, data: string) =>
      decodeBytes(
        kind.toUpperCase() === 'B'
          ? Buffer.from(data, 'base64')
          : decodeQuotedPrintable(data, true),
        charset,
      ),
    );
}

/**
 * Разбирает заголовки и тело MIME-сущности.
 * @param raw Сущность как строка latin1.
 * @returns Заголовки (имена в нижнем регистре) и тело.
 */
function parseMimePart(raw: string): MimePart {
  const split = raw.search(/\r?\n\r?\n/);
  const head = split < 0 ? raw : raw.slice(0, split);
  const body = split < 0 ? '' : raw.slice(split).replace(/^\r?\n\r?\n/, '');
  const headers = new Map<string, string>();
  for (const line of head.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) {
    const colon = line.indexOf(':');
    if (colon <= 0) continue;
    const name = line.slice(0, colon).trim().toLowerCase();
    const previous = headers.get(name);
    const value = line.slice(colon + 1).trim();
    headers.set(name, previous === undefined ? value : `${previous}, ${value}`);
  }
  return { headers, body };
}

/**
 * Читает параметр заголовка Content-Type.
 * @param contentType Значение заголовка.
 * @param name Имя параметра.
 * @returns Значение параметра или undefined.
 */
function readHeaderParameter(contentType: string, name: string): string | undefined {
  const match = new RegExp(`${name}\\s*=\\s*(?:"([^"]*)"|([^;\\s]+))`, 'i').exec(contentType);
  return match?.[1] ?? match?.[2];
}

/**
 * Собирает текстовые части письма (text/html и text/plain), декодируя их.
 * @param part MIME-сущность.
 * @param result Накопитель частей.
 * @returns Накопитель с html и text.
 */
function collectTextParts(
  part: MimePart,
  result: { html: string; text: string } = { html: '', text: '' },
): { html: string; text: string } {
  const contentType = part.headers.get('content-type') ?? 'text/plain';
  const boundary = readHeaderParameter(contentType, 'boundary');
  if (/^multipart\//i.test(contentType) && boundary) {
    const chunks = part.body.split(`--${boundary}`).slice(1);
    for (const chunk of chunks) {
      if (chunk.startsWith('--')) break;
      collectTextParts(parseMimePart(chunk.replace(/^\r?\n/, '')), result);
    }
    return result;
  }
  const encoding = (part.headers.get('content-transfer-encoding') ?? '').toLowerCase();
  const bytes =
    encoding === 'base64'
      ? Buffer.from(part.body.replace(/\s+/g, ''), 'base64')
      : encoding === 'quoted-printable'
        ? decodeQuotedPrintable(part.body)
        : Buffer.from(part.body, 'latin1');
  const decoded = decodeBytes(bytes, readHeaderParameter(contentType, 'charset'));
  if (/^text\/html/i.test(contentType)) result.html += decoded;
  else if (/^text\/plain/i.test(contentType)) result.text += decoded;
  return result;
}

/**
 * Разбирает ответ FETCH на записи с UID и литералом.
 * @param response Сырой ответ сервера (latin1).
 * @returns Записи FETCH.
 */
function parseFetchRecords(response: string): FetchRecord[] {
  const records: FetchRecord[] = [];
  const start = /\* \d+ FETCH \(([^\r\n]*?)\{(\d+)\}\r\n/g;
  let match: RegExpExecArray | null;
  while ((match = start.exec(response))) {
    const size = Number(match[2]);
    const literal = response.slice(start.lastIndex, start.lastIndex + size);
    const restEnd = response.indexOf('\r\n', start.lastIndex + size);
    const rest = response.slice(start.lastIndex + size, restEnd < 0 ? undefined : restEnd);
    const uid = /UID (\d+)/.exec(`${match[1] ?? ''} ${rest}`)?.[1];
    if (uid) records.push({ uid: Number(uid), literal });
    start.lastIndex = restEnd < 0 ? response.length : restEnd;
  }
  return records;
}

/** Одно подключение IMAP: отправляет тегированные команды и собирает ответы с литералами. */
class ImapConnection {
  private buffer = '';
  private tagCounter = 0;
  private waiter?: { tag: string; resolve: (text: string) => void; reject: (e: Error) => void };
  private failure?: Error;

  /**
   * Создаёт подключение поверх TLS-сокета.
   * @param socket Открытый TLS-сокет.
   */
  private constructor(private readonly socket: tls.TLSSocket) {
    socket.setEncoding('latin1');
    socket.on('data', (chunk: string) => {
      this.buffer += chunk;
      this.resolveWaiter();
    });
    socket.on('error', (error) => this.terminateWaiter(error));
    socket.on('close', () => this.terminateWaiter(new Error('IMAP: соединение закрыто сервером')));
  }

  /**
   * Открывает TLS-соединение и дожидается приветствия сервера.
   * @param options Настройки подключения.
   * @returns Готовое подключение.
   */
  static async open(options: ImapOptions): Promise<ImapConnection> {
    const socket = tls.connect({
      host: options.host,
      port: options.port ?? 993,
      servername: options.host,
    });
    socket.setTimeout(options.socketTimeoutMs ?? 30000, () =>
      socket.destroy(new Error('IMAP: истёк тайм-аут сокета')),
    );
    const connection = new ImapConnection(socket);
    await connection.waitResponse('*');
    return connection;
  }

  /**
   * Отправляет команду и ждёт её тегированного завершения OK.
   * @param command Команда без тега.
   * @param label Безопасное описание команды для ошибки.
   * @returns Полный текст ответа.
   */
  async run(command: string, label = command): Promise<string> {
    const tag = `A${++this.tagCounter}`;
    const response = this.waitResponse(tag);
    this.socket.write(`${tag} ${command}\r\n`);
    const text = await response;
    const status = new RegExp(`(?:^|\\r\\n)${tag} (OK|NO|BAD)([^\\r\\n]*)`).exec(text);
    if (status?.[1] !== 'OK')
      throw new Error(`IMAP: команда ${label} завершилась ${status?.[1]}${status?.[2] ?? ''}`);
    return text;
  }

  /** Закрывает подключение (LOGOUT без ожидания ответа). */
  close(): void {
    this.socket.end(`Z LOGOUT\r\n`);
    this.socket.destroy();
  }

  /**
   * Ожидает завершённый ответ: приветствие ("*") или строку с тегом.
   * @param tag Тег команды или "*".
   * @returns Текст ответа.
   */
  private waitResponse(tag: string): Promise<string> {
    return new Promise((resolve, reject) => {
      if (this.failure) return reject(this.failure);
      this.waiter = { tag, resolve, reject };
      this.resolveWaiter();
    });
  }

  /** Проверяет буфер и отдаёт ответ, когда пришла завершающая строка (с учётом литералов). */
  private resolveWaiter(): void {
    if (!this.waiter) return;
    let position = 0;
    while (position < this.buffer.length) {
      const end = this.buffer.indexOf('\r\n', position);
      if (end < 0) return;
      const line = this.buffer.slice(position, end);
      const literal = /\{(\d+)\}$/.exec(line);
      if (literal) {
        position = end + 2 + Number(literal[1]);
        if (position > this.buffer.length) return;
        continue;
      }
      position = end + 2;
      const done =
        this.waiter.tag === '*' ? line.startsWith('* ') : line.startsWith(`${this.waiter.tag} `);
      if (done) {
        const text = this.buffer.slice(0, position);
        this.buffer = this.buffer.slice(position);
        const { resolve } = this.waiter;
        this.waiter = undefined;
        resolve(text);
        return;
      }
    }
  }

  /**
   * Завершает ожидание ошибкой сокета.
   * @param error Ошибка соединения.
   */
  private terminateWaiter(error: Error): void {
    this.failure ??= error;
    const waiter = this.waiter;
    this.waiter = undefined;
    waiter?.reject(error);
  }
}

/** Почтовый ящик Gmail по IMAP: поиск писем по адресату и теме (Вся почта и Спам), удаление в Корзину. */
export class ImapInbox {
  /**
   * Сохраняет настройки подключения.
   * @param options Хост, логин и пароль IMAP.
   */
  constructor(private readonly options: ImapOptions) {}

  /**
   * Ищет письма с точной темой, адресованные получателю, начиная с даты.
   * @param filter Адресат, тема и дата начала.
   * @returns Найденные письма с декодированным содержимым.
   */
  async findMails(filter: MailFilter): Promise<MailMessage[]> {
    return this.useConnection(async (connection) => {
      const folders = await this.listSearchFolders(connection);
      const mails: MailMessage[] = [];
      for (const folder of folders) {
        await connection.run(`EXAMINE ${formatImapString(folder)}`);
        const textCriterion =
          filter.text === undefined ? '' : ` TEXT ${formatImapString(filter.text)}`;
        const search = await connection.run(
          `UID SEARCH SINCE ${formatImapDate(filter.since)}${textCriterion}`,
        );
        const uids = /\* SEARCH([\d ]*)/.exec(search)?.[1]?.trim().split(/\s+/).filter(Boolean);
        if (!uids?.length) continue;
        const headers = parseFetchRecords(
          await connection.run(
            `UID FETCH ${uids.join(',')} (UID BODY.PEEK[HEADER.FIELDS (SUBJECT TO DELIVERED-TO)])`,
          ),
        );
        const recipient = filter.recipient.toLowerCase();
        for (const record of headers) {
          const { headers: fields } = parseMimePart(record.literal);
          const subject = decodeHeaderValue(fields.get('subject') ?? '');
          const to = decodeHeaderValue(`${fields.get('to') ?? ''} ${fields.get('delivered-to') ?? ''}`);
          const subjectMatches = filter.subject === undefined || subject.trim() === filter.subject;
          if (!subjectMatches || !to.toLowerCase().includes(recipient)) continue;
          const [full] = parseFetchRecords(
            await connection.run(`UID FETCH ${record.uid} (UID BODY.PEEK[])`),
          );
          const content = collectTextParts(parseMimePart(full?.literal ?? ''));
          mails.push({ folder, uid: record.uid, subject, to, ...content });
        }
      }
      return mails;
    });
  }

  /**
   * Ищет письма поиском на сервере (без загрузки заголовков и содержимого): тема и фраза текста.
   * Подходит для больших рассылок, где findMails перебирал бы сотни писем.
   * @param filter Дата начала, точная тема и фраза, которую должен содержать текст письма.
   * @returns Папки и UID найденных писем (для deleteMails).
   */
  async findMailIds(filter: {
    since: Date;
    subject: string;
    text: string;
  }): Promise<Pick<MailMessage, 'folder' | 'uid'>[]> {
    return this.useConnection(async (connection) => {
      const found: Pick<MailMessage, 'folder' | 'uid'>[] = [];
      for (const folder of await this.listSearchFolders(connection)) {
        await connection.run(`EXAMINE ${formatImapString(folder)}`);
        const search = await connection.run(
          `UID SEARCH SINCE ${formatImapDate(filter.since)} SUBJECT ${formatImapString(filter.subject)} TEXT ${formatImapString(filter.text)}`,
        );
        const uids = /\* SEARCH([\d ]*)/.exec(search)?.[1]?.trim().split(/\s+/).filter(Boolean);
        for (const uid of uids ?? []) found.push({ folder, uid: Number(uid) });
      }
      return found;
    });
  }

  /**
   * Удаляет письма: переносит их в Корзину ящика.
   * @param mails Письма, найденные findMails.
   */
  async deleteMails(mails: Pick<MailMessage, 'folder' | 'uid'>[]): Promise<void> {
    if (!mails.length) return;
    await this.useConnection(async (connection) => {
      const trash = (await this.listFolders(connection)).find((folder) =>
        folder.flags.includes('\\trash'),
      )?.name;
      for (const folder of new Set(mails.map((mail) => mail.folder))) {
        const uids = mails.filter((mail) => mail.folder === folder).map((mail) => mail.uid);
        await connection.run(`SELECT ${formatImapString(folder)}`);
        if (trash && trash !== folder)
          await connection.run(`UID MOVE ${uids.join(',')} ${formatImapString(trash)}`);
        else {
          await connection.run(`UID STORE ${uids.join(',')} +FLAGS.SILENT (\\Deleted)`);
          await connection.run('EXPUNGE');
        }
      }
    });
  }

  /**
   * Открывает подключение, входит, выполняет действие и закрывает подключение.
   * @param action Действие с подключением.
   * @returns Результат действия.
   */
  private async useConnection<T>(action: (connection: ImapConnection) => Promise<T>): Promise<T> {
    const connection = await ImapConnection.open(this.options);
    try {
      await connection.run(
        `LOGIN ${formatImapString(this.options.user)} ${formatImapString(this.options.password)}`,
        'LOGIN',
      );
      return await action(connection);
    } finally {
      connection.close();
    }
  }

  /**
   * Читает список папок с их флагами.
   * @param connection Подключение после входа.
   * @returns Имена папок и флаги в нижнем регистре.
   */
  private async listFolders(
    connection: ImapConnection,
  ): Promise<Array<{ name: string; flags: string }>> {
    const response = await connection.run('LIST "" "*"');
    return [...response.matchAll(/^\* LIST \(([^)]*)\) (?:"[^"]*"|NIL) (.+)$/gm)].map((match) => ({
      flags: (match[1] ?? '').toLowerCase(),
      name: (match[2] ?? '').trim().replace(/^"(.*)"$/, '$1').replace(/\\(["\\])/g, '$1'),
    }));
  }

  /**
   * Выбирает папки поиска: "Вся почта" и "Спам" (или INBOX, если особых папок нет).
   * @param connection Подключение после входа.
   * @returns Имена папок.
   */
  private async listSearchFolders(connection: ImapConnection): Promise<string[]> {
    const folders = (await this.listFolders(connection))
      .filter((folder) => /\\all\b|\\junk\b/.test(folder.flags))
      .map((folder) => folder.name);
    return folders.length ? folders : ['INBOX'];
  }
}
