import { useEffect, useRef, useState } from 'react';
import { request } from '../api';
import { UserError } from '../controller';
import { useController } from '../context';
import { downloadResponse } from '../download';
import { useCanEdit, useIsOwner } from '../ui';
import { Btn, Input, Select, enc } from './common';
import type { LegalEntity } from './Entities';

interface Doc {
  id: string;
  name: string;
  folder: string;
  entityId: string | null;
  mime: string;
  size: number;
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

export function fileToBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      const s = String(r.result ?? '');
      const i = s.indexOf(',');
      resolve(i >= 0 ? s.slice(i + 1) : s);
    };
    r.onerror = () => reject(r.error ?? new Error('read failed'));
    r.readAsDataURL(file);
  });
}

export function normalizeMime(t: string): string {
  const m = t.toLowerCase().split(';')[0].trim();
  return /^[a-z]+\/[a-z0-9.+-]+$/.test(m) ? m : 'application/octet-stream';
}

export function DocumentsScreen() {
  const c = useController();
  const canEdit = useCanEdit();
  const owner = useIsOwner();
  const [folder, setFolder] = useState('/');
  const [entityId, setEntityId] = useState('');
  const [entities, setEntities] = useState<LegalEntity[]>([]);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [versions, setVersions] = useState<DocVersion[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = async (f = folder) => {
    const r = await c.online((cfg) => request<Doc[]>(cfg, 'GET', c.H(`/documents?folder=${enc(f.trim() || '/')}`)));
    if (r) setDocs(r);
  };

  useEffect(() => {
    void load();
    request<LegalEntity[]>(c.api(), 'GET', c.H('/entities'))
      .then((r) => setEntities(r))
      .catch(() => undefined);
  }, []);

  const pickFile = (): File => {
    const f = fileRef.current?.files?.[0];
    if (!f) throw new UserError('VALIDATION: choose a file');
    return f;
  };

  const upload = async () => {
    const r = await c.online(async (cfg) => {
      const f = pickFile();
      const content = await fileToBase64(f);
      return request<Doc>(cfg, 'POST', c.H('/documents'), {
        name: f.name,
        folder: folder.trim() || '/',
        entityId: entityId || null,
        mime: normalizeMime(f.type),
        content,
        legalHold: false,
      });
    });
    if (r) {
      if (fileRef.current) fileRef.current.value = '';
      await load();
    }
  };

  const loadVersions = async (id: string) => {
    const r = await c.online((cfg) => request<DocVersion[]>(cfg, 'GET', c.H(`/documents/${id}/versions`)));
    if (r) setVersions(r);
  };

  const select = (d: Doc) => {
    setSelected(d.id);
    void loadVersions(d.id);
  };

  const newVersion = async (d: Doc) => {
    const r = await c.online(async (cfg) => {
      const f = pickFile();
      const content = await fileToBase64(f);
      return request<Doc>(cfg, 'PUT', c.H(`/documents/${d.id}/content`), { content, mime: normalizeMime(f.type || d.mime) });
    });
    if (r) {
      await load();
      if (selected === d.id) await loadVersions(d.id);
    }
  };

  const download = async (d: Doc) => {
    const r = await c.online((cfg) => request<Response>(cfg, 'GET', c.H(`/documents/${d.id}/content`), undefined, { raw: true }));
    if (r) await downloadResponse(r, d.name);
  };

  const remove = async (d: Doc) => {
    const r = await c.online((cfg) => request(cfg, 'DELETE', c.H(`/documents/${d.id}`)).then(() => true));
    if (r) {
      if (selected === d.id) setSelected(null);
      await load();
    }
  };

  const hold = async (d: Doc) => {
    const r = await c.online((cfg) => request<Doc>(cfg, 'PATCH', c.H(`/documents/${d.id}`), { legalHold: !d.legalHold }));
    if (r) await load();
  };

  return (
    <div>
      <h2>Documents</h2>
      <div className="form">
        <Input
          testId="doc-folder"
          value={folder}
          onChange={(v) => {
            setFolder(v);
            if (v.startsWith('/')) void load(v);
          }}
          placeholder="/folder"
        />
        <input data-testid="doc-file" type="file" ref={fileRef} />
        <Select
          testId="doc-entity"
          value={entityId}
          onChange={setEntityId}
          empty="(no entity)"
          options={entities.map((e) => ({ value: e.id, label: e.name }))}
        />
        {canEdit && (
          <Btn testId="doc-upload" onClick={() => void upload()}>
            Upload
          </Btn>
        )}
      </div>
      <ul className="list">
        {docs.map((d) => (
          <li
            key={d.id}
            data-testid="doc-row"
            className={selected === d.id ? 'selected' : ''}
            onClick={(e) => {
              if (!(e.target as HTMLElement).closest('button')) select(d);
            }}
          >
            <span className="name" style={{ cursor: 'pointer' }}>
              {d.name}
            </span>{' '}
            v<span data-testid="doc-version">{d.version}</span> <span className="size">{d.size} B</span>
            {d.legalHold && <span className="hold"> [legal hold]</span>}{' '}
            <Btn testId="doc-download" onClick={() => void download(d)}>
              Download
            </Btn>
            {canEdit && (
              <>
                <Btn testId="doc-new-version" onClick={() => void newVersion(d)}>
                  New version
                </Btn>
                <Btn testId="doc-delete" onClick={() => void remove(d)}>
                  Delete
                </Btn>
              </>
            )}
            {owner && (
              <Btn testId="doc-hold" onClick={() => void hold(d)}>
                {d.legalHold ? 'Release hold' : 'Legal hold'}
              </Btn>
            )}
            <Btn testId="doc-select" onClick={() => select(d)}>
              Versions
            </Btn>
          </li>
        ))}
      </ul>
      {selected && (
        <div data-testid="doc-versions">
          {versions.map((v) => (
            <div key={v.version} data-testid="doc-version-row">
              v{v.version} {v.size} B {v.mime} {v.createdAt}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
