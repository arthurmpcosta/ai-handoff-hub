import fs from 'node:fs';
import path from 'node:path';
import { loadProject } from '../core/project.js';
import { loadPipeline } from '../core/pipeline.js';
import { listTasks, readTask, loadTaskPipeline, listHandoffs, taskDir } from '../core/task.js';
import { readDecisions } from '../core/state-writer.js';
import { contractOutdated } from '../core/contract.js';
import { gitSignals } from '../core/git.js';
import { readRun } from '../core/run.js';
import { executionPlan } from '../core/brief.js';
import { commandsStatus } from '../core/commands-status.js';
import { resolveToolUrl, settingsPath } from '../core/settings.js';

const HANDOFF_FILE = /^(\d{3})-(.+)-(gemini|claude-web|chatgpt|claude-code|outro)\.md$/;

export function parseHandoffName(file) {
  const m = HANDOFF_FILE.exec(file);
  return m ? { seq: Number(m[1]), stage: m[2], tool: m[3] } : { seq: Number(file.slice(0, 3)), stage: null, tool: null };
}

/** Histórico da tarefa, mais recente primeiro. */
export function historyOf(root, taskId) {
  const dir = path.join(taskDir(root, taskId), 'handoffs');
  const legacy = new Set(readTask(root, taskId).data.legacy_handoffs ?? []);
  return listHandoffs(root, taskId)
    .map((file) => {
      const st = fs.statSync(path.join(dir, file));
      return { file, ...parseHandoffName(file), mtime: st.mtime.toISOString(), bytes: st.size, legacy: legacy.has(file) };
    })
    .reverse();
}

/** Estado do Claude Code só a partir de dados reais (marcador de run.json, etapa e status da tarefa). */
function claudeCodeStatus(root, task, stage) {
  if (!task) return null;
  if (task.data.status === 'done') {
    const last = historyOf(root, task.data.id)[0];
    return last?.tool === 'claude-code' ? { command: '/hub-run', status: 'completed' } : null;
  }
  if (stage?.tool !== 'claude-code') return null;
  const run = readRun(root);
  const running = run && run.task === task.data.id && run.stage === stage.id;
  // D-129/D-136: plano e checkpoints vêm do parser único do core; a UI não reconstrói nada disso.
  let plan = null;
  try {
    plan = executionPlan(root, task.data.id);
  } catch {
    plan = null;
  }
  return {
    command: '/hub-run',
    status: running ? 'running' : 'waiting',
    started_at: running ? run.started_at : null,
    part: running ? run.part ?? null : null,
    next_part: plan?.next_part ?? null,
    plan,
  };
}

function safeToolUrl(slug, tool, env) {
  try {
    return tool === 'claude-code' ? null : resolveToolUrl(slug, tool, env);
  } catch {
    return null;
  }
}

/**
 * Retrato completo do Workspace de um projeto (uma chamada, tudo consistente). Todo campo vem do
 * disco/git; sem dado, o campo é null — nunca um valor fabricado. Inclui project/task/stage para a
 * UI descartar respostas obsoletas.
 */
export function buildWorkspace(root, { terminal = null, env = process.env } = {}) {
  const project = loadProject(root);
  const current = loadPipeline(root);
  const tasks = listTasks(root);
  let task = null;
  let pipeline = null;
  let stage = null;
  let nextStage = null;
  let history = [];
  if (project.active_task) {
    task = readTask(root, project.active_task);
    pipeline = loadTaskPipeline(root, task.data.id);
    history = historyOf(root, task.data.id);
    stage = task.data.current_stage ? pipeline.stages.find((s) => s.id === task.data.current_stage) ?? null : null;
    const i = stage ? pipeline.stages.indexOf(stage) : -1;
    nextStage = i >= 0 ? pipeline.stages[i + 1] ?? null : null;
  }
  const withHandoff = new Set(history.map((h) => h.stage));
  const finished = task?.data.status === 'done';

  const git = gitSignals(root);
  const termInfo = terminal ? { slug: terminal.slug, path: terminal.path, at: terminal.at, diverges: terminal.slug !== project.slug } : null;

  return {
    generated_at: new Date().toISOString(),
    project: { slug: project.slug, name: project.name, path: root },
    profiles: Object.keys(project.profiles),
    contract: { version: project.contract_version ?? null, pipeline_version: current.version, outdated: contractOutdated(project, current) },
    tasks: tasks.map(({ id, title, status, current_stage, active, pipeline_version }) => ({ id, title, status, current_stage, active, pipeline_version })),
    task: task && {
      id: task.data.id,
      title: task.data.title,
      status: task.data.status,
      current_stage: task.data.current_stage,
      pipeline_version: task.data.pipeline_version,
    },
    pipeline: pipeline && {
      version: pipeline.version,
      stages: pipeline.stages.map((s) => ({
        id: s.id,
        label: s.label,
        tool: s.tool,
        state: finished || (s !== stage && withHandoff.has(s.id)) ? 'done' : s === stage ? 'current' : 'pending',
      })),
    },
    stage: stage && {
      id: stage.id, label: stage.label, tool: stage.tool, role: stage.role,
      context_profile: stage.context_profile, token_limit: stage.token_limit, required_sections: stage.required_sections,
    },
    stage_tool_url: stage ? safeToolUrl(project.slug, stage.tool, env) : null, // D-158: já resolvida; sem URL = null
    settings_path: settingsPath(env),
    next_stage: nextStage && { id: nextStage.id, label: nextStage.label, tool: nextStage.tool },
    decisions_count: readDecisions(root).length,
    last_handoff: history[0] ?? null,
    claude_code: claudeCodeStatus(root, task, stage),
    commands: commandsStatus(env), // D-132/D-135
    git: { available: git.available, branch: git.branch, ahead: git.ahead, upstream: git.upstream, changed_files: git.available ? git.total : null },
    terminal: termInfo,
  };
}
