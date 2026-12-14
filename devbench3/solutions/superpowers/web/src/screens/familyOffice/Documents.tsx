import { useCallback, useEffect, useRef, useState } from 'react';
import { FormError, Select, useAction, ValidationError } from '../../ui';
import type { ScreenProps } from '../Shell';
import { Btn, enc, Field } from './common';

export async function fileToBase64(file: Blob): Promise<string> {
  const ab: ArrayBuffer =
    typeof file.arrayBuffer === 'function'
      ? await file.arrayBuffer()
      : await new Promise<ArrayBuffer>((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(r.result as ArrayBuffer);
          r.onerror = () => reject(r.error);
          r.readAsArrayBuffer(file);
        });
  const buf = new Uint8Array(ab);
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(bin);
}

function mimeOf(file: File): string {
  const t = (file.type || '').toLowerCase();
  return /^[a-z]+\/[a-z0-9.+-]+$/.test(t) ? t : 'application/octet-stream';
}

export function DocumentsScreen({ store, api }: ScreenProps) {
  const { run, error } = useAction(store);
  const B = store.base;
  const [folder, setFolder] = useState('/');
  const [entities, setEntities] = useState<any[]>([]);
  const [entityId, setEntityId] = useState('');
  const [docs, setDocs] = useState<any[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [versions, setVersions] = useState<any[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const f = folder.trim() || '/';
    const list = await api.get<any[]>(`${B}/documents?folder=${enc(f)}`);
    setDocs(Array.isArray(list) ? list : []);
  }, [api, B, folder]);
  useEffect(() => void run(load), [run, load]);
  useEffect(() => {
    api
      .get<any[]>(`${B}/entities`)
      .then((e) => setEntities(Array.isArray(e) ? e : []))
      .catch(() => undefined);
  }, [api, B]);

  const file = () => {
    const f = fileRef.current?.files?.[0];
    if (!f) throw new ValidationError('choose a file');
    return f;
  };

  const upload = () =>
    void run(async () => {
      const f = file();
      await api.post(`${B}/documents`, { name: f.name, folder: folder.trim() || '/', entityId: entityId || null, mime: mimeOf(f), content: await fileToBase64(f), legalHold: false });
      await load();
    });

  const newVersion = (id: string) =>
    void run(async () => {
      const f = file();
      await api.put(`${B}/documents/${enc(id)}/content`, { content: await fileToBase64(f), mime: mimeOf(f) });
      await load();
      if (selected === id) await showVersions(id);
    });

  const showVersions = async (id: string) => {
    setSelected(id);
    const v = await api.get<any[]>(`${B}/documents/${enc(id)}/versions`);
    setVersions(Array.isArray(v) ? v : []);
  };

  const download = (d: any) =>
    void run(async () => {
      const res = await api.fetchRaw('GET', `${B}/documents/${enc(d.id)}/content`);
      const blob = await res.blob();
      if (typeof URL.createObjectURL === 'function') {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = d.name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    });

  return (
    <section>
      <h3>Documents</h3>
      <div className="form">
        <Field testid="doc-folder" value={folder} onChange={setFolder} placeholder="/" />
        {store.canWrite && (
          <>
            <input data-testid="doc-file" type="file" ref={fileRef} />
            <Select testid="doc-entity" value={entityId} onChange={setEntityId} allowEmpty="(no entity)" options={entities.map((e) => ({ value: e.id, label: e.name }))} />
            <Btn testid="doc-upload" onClick={upload}>Upload</Btn>
          </>
        )}
      </div>
      <ul className="list">
        {docs.map((d) => (
          <li key={d.id} data-testid="doc-row" style={{ cursor: 'pointer', fontWeight: d.id === selected ? 'bold' : undefined }} onClick={() => void run(() => showVersions(d.id))}>
            <span>
              {d.name}
            </span>{' '}
            v<span data-testid="doc-version">{d.version}</span> {d.legalHold ? '(legal hold)' : ''}
            <Btn testid="doc-download" onClick={() => download(d)}>Download</Btn>
            {store.canWrite && (
              <>
                <Btn testid="doc-new-version" onClick={() => newVersion(d.id)}>New version</Btn>
                <Btn
                  testid="doc-delete"
                  onClick={() =>
                    void run(async () => {
                      await api.del(`${B}/documents/${enc(d.id)}`);
                      await load();
                    })
                  }
                >
                  Delete
                </Btn>
              </>
            )}
            {store.role === 'owner' && (
              <Btn
                testid="doc-hold"
                onClick={() =>
                  void run(async () => {
                    await api.patch(`${B}/documents/${enc(d.id)}`, { legalHold: !d.legalHold });
                    await load();
                  })
                }
              >
                {d.legalHold ? 'Release hold' : 'Legal hold'}
              </Btn>
            )}
          </li>
        ))}
      </ul>
      {selected && (
        <ul className="list" data-testid="doc-versions">
          {versions.map((v) => (
            <li key={v.version}>
              v{v.version} {v.size} bytes {v.mime} {v.createdAt}
            </li>
          ))}
        </ul>
      )}
      <FormError error={error} />
    </section>
  );
}
