import { useState } from 'react';
import { api } from '../api/client';
import { Button } from '../components/ui/Button';
import { Dialog } from '../components/ui/Overlay';
import { Field, TextInput } from '../components/ui/misc';

export function NewTaskDialog({ slug, onClose, onCreated }: { slug: string; onClose: () => void; onCreated: () => void }) {
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || busy) return;
    setBusy(true);
    try { await api.createTask(slug, title.trim()); onCreated(); } catch (err) { setError((err as Error).message); setBusy(false); }
  };
  return (
    <Dialog title="Nova tarefa" onRequestClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label="Título" hint="A nova tarefa passa a ficar em foco." error={error}>{(p) => <TextInput id={p.id} invalid={p.invalid} data-autofocus value={title} onChange={(e) => setTitle(e.target.value)} />}</Field>
        <Button type="submit" variant="primary" size="lg" block loading={busy} disabled={!title.trim()}>Criar tarefa</Button>
      </form>
    </Dialog>
  );
}
