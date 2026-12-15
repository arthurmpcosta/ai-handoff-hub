import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scaffoldProject } from '../src/core/scaffold.js';
import { createTask } from '../src/core/task.js';
import { refreshState } from '../src/core/state-writer.js';

export function tmpDir(prefix = 'aihub-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

/** Projeto temporário com uma tarefa em foco na etapa `startStage`. */
export function makeProject({ startStage, withTask = true, files = {} } = {}) {
  const root = tmpDir();
  for (const [rel, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), content);
  }
  scaffoldProject(root, { name: 'Demo', slug: 'demo' });
  if (withTask) {
    createTask(root, { title: 'Primeira tarefa', startStage });
    refreshState(root, { resetNext: true });
  }
  return root;
}

export const rm = (p) => fs.rmSync(p, { recursive: true, force: true });

export function handoff({ project = 'demo', task = 'T-001', stage = 'previa', from = 'gemini', next, sections, decisions = [] } = {}) {
  const secs = sections ?? { Objetivo: 'Objetivo x', Proposta: 'Proposta y', Dúvidas: 'Dúvida z' };
  const body = Object.entries(secs).map(([k, v]) => `## ${k}\n${v}`).join('\n\n');
  const dec = decisions.length ? `\n\n## Decisões Travadas\n${decisions.map((d) => `- ${d}`).join('\n')}` : '';
  return [
    '````markdown',
    '<!-- HANDOFF:START -->',
    '---',
    `project: ${project}`,
    `task: ${task}`,
    `stage: ${stage}`,
    `from: ${from}`,
    ...(next ? [`next: ${next}`] : []),
    'pipeline_version: 1',
    '---',
    '# HANDOFF: Teste',
    '',
    body + dec,
    '<!-- HANDOFF:END -->',
    '````',
  ].join('\n');
}
