import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { rawRequest } from '../../core/api';
import { useHH } from '../../context';
import { FormError, RowBtn, useApi, useHHRunner } from '../../ui';
import { q, useList, type EntityRec } from './common';

interface Doc {
  id: string;
  name: string;
  folder: string;
  entityId: string | null;
  mime: string;
  size: number;
  sha256: string;
  version: number;
  legalHold: boolean;
}

interface DocVersion {
  version: number;
  size: number;
  sha256: string;
  mime: string;
  createdAt: string;
}

/** Read a File/Blob as base64 (RFC 4648 with padding). */
export function fileToBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onerror = () => reject(new Error('VALIDATION: cannot read file'));
    r.onload = () => {
      const s = String(r.result ?? '');
      const i = s.indexOf(',');
      resolve(i >= 0 ? s.slice(i + 1) : s);
    };
    r.readAsDataURL(file);
  });
}

export function mimeOf(file: File): string {
  const t = (file.type || '').toLowerCase();
  return /^[a-z]+\/[a-z0-9.+-]+$/.test(t) ? t : 'application/octet-stream';
}

export function Documents(): ReactNode {
  const { store, snap } = useHH();
  const api = useApi();
  const { error, setError, run } = useHHRunner();
  const [folder, setFolder] = useState('/');
  const [entityId, setEntityId] = useState('');
  const [docs, setDocs] = useState<Doc[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [versions, setVersions] = useState<DocVersion[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const onErr = useMemo(() => (e: unknown) => void run(() => Promise.reject(e)), [run]);
  const [entities] = useList<EntityRec>('/entities', onErr);
  const canWrite = store.canWrite;
  const isOwner = snap.state.household.role === 'owner';

  const reload = useCallback(async () => {
    const f = folder.trim() || '/';
    setDocs((await api<Doc[]>('GET', `/documents?folder=${q(f)}`)) ?? []);
  }, [api, folder]);

  useEffect(() => {
    const t = setTimeout(() => void run(reload), 150);
    return () => clearTimeout(t);
  }, [run, reload]);

  const currentFile = (): File | null => fileRef.current?.files?.[0] ?? null;

  const upload = () => {
    const file = currentFile();
    if (!file) return setError('VALIDATION: choose a file');
    void run(async () => {
      const content = await fileToBase64(file);
      await api('POST', '/documents', {
        name: file.name,
        folder: folder.trim() || '/',
        entityId: entityId || null,
        mime: mimeOf(file),
        content,
        legalHold: false,
      });
      if (fileRef.current) fileRef.current.value = '';
      await reload();
    });
  };

  const newVersion = (d: Doc) => {
    const file = currentFile();
    if (!file) return setError('VALIDATION: choose a file');
    void run(async () => {
      const content = await fileToBase64(file);
      await api('PUT', `/documents/${q(d.id)}/content`, { content, mime: mimeOf(file) });
      if (fileRef.current) fileRef.current.value = '';
      await reload();
      if (selected === d.id) setVersions((await api<DocVersion[]>('GET', `/documents/${q(d.id)}/versions`)) ?? []);
    });
  };

  const download = (d: Doc) =>
    void run(async () => {
      const res = await rawRequest(store.conn, 'GET', `${store.H}/documents/${q(d.id)}/content`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = d.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    });

  const del = (d: Doc) =>
    void run(async () => {
      await api('DELETE', `/documents/${q(d.id)}`);
      if (selected === d.id) setSelected(null);
      await reload();
    });

  const hold = (d: Doc) =>
    void run(async () => {
      await api('PATCH', `/documents/${q(d.id)}`, { legalHold: !d.legalHold });
      await reload();
    });

  const select = (d: Doc) => {
    setSelected(d.id);
    void run(async () => {
      setVersions((await api<DocVersion[]>('GET', `/documents/${q(d.id)}/versions`)) ?? []);
    });
  };

  return (
    <section>
      <h3>Documents</h3>
      <div className="form">
        <input data-testid="doc-folder" value={folder} onChange={(e) => setFolder(e.target.value)} />
        {canWrite && (
          <>
            <input data-testid="doc-file" type="file" ref={fileRef} />
            <select data-testid="doc-entity" value={entityId} onChange={(e) => setEntityId(e.target.value)}>
              <option value="">(no entity)</option>
              {entities.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
            <button data-testid="doc-upload" onClick={upload}>
              Upload
            </button>
          </>
        )}
      </div>
      <FormError error={error} />
      {docs.map((d) => (
        <div
          key={d.id}
          className={`row ${selected === d.id ? 'selected' : ''}`}
          data-testid="doc-row"
          onClick={() => select(d)}
          style={{ cursor: 'pointer' }}
        >
          <span className="name">{d.name}</span>
          <span className="meta" data-meta={` ${d.folder} · v`} />
          <span data-testid="doc-version">{d.version}</span>
          <span className="meta" data-meta={` · ${d.size} B${d.legalHold ? ' · legal hold' : ''}`} />
          <RowBtn testid="doc-download" label="Download" onClick={() => download(d)} />
          {canWrite && <RowBtn testid="doc-new-version" label="New version" onClick={() => newVersion(d)} />}
          {canWrite && <RowBtn testid="doc-delete" label="Delete" onClick={() => del(d)} />}
          {isOwner && <RowBtn testid="doc-hold" label={d.legalHold ? 'Release hold' : 'Legal hold'} onClick={() => hold(d)} />}
        </div>
      ))}
      {selected && (
        <div data-testid="doc-versions">
          {versions.map((v) => (
            <div key={v.version} className="row" data-testid="doc-version-row">
              v{v.version} {v.size} B {v.mime} {v.createdAt}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
