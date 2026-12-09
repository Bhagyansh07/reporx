'use client';

import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  Code2,
  Cpu,
  FileCode2,
  FolderGit2,
  Network,
} from 'lucide-react';
import type { AIReviewResponse, ViewKey } from '../../lib/types';
import { useWorkspace } from '../../lib/workspace';
import { Badge, Button, CopyButton, Empty } from '../ui';

const CONTEXT_PROMPTS = [
  { label: 'Explain this project', prompt: 'Explain the end-to-end architecture of this project, including entrypoints, API routes, services, and data models.' },
  { label: 'Trace API & request flow', prompt: 'Trace how an HTTP request moves through route handlers, authentication, domain services, and database persistence.' },
  { label: 'Explain dependencies', prompt: 'Summarize internal module imports and external dependencies, highlighting tightly coupled components.' },
  { label: 'Analyze architectural impact', prompt: 'Identify architectural bottlenecks, cross-layer coupling risks, and recommended structural improvements.' },
  { label: 'Explain security findings', prompt: 'Review the highest-risk security, validation, and secret/taint findings in this indexed codebase.' },
];

const TASK_PROMPT_TEMPLATES = [
  { id: 'security_fix', label: 'Security Fix', goal: 'Fix the security or validation issue cleanly without breaking existing contracts.', criteria: 'Add regression tests, preserve auth/tenant checks, and avoid unsafe shell or secret exposure.' },
  { id: 'bug_fix', label: 'Bug Fix', goal: 'Diagnose and fix the root cause defect in this module with minimal surface changes.', criteria: 'Reproduce failure first, verify edge cases, and confirm existing integration tests stay green.' },
  { id: 'feature', label: 'Feature Spec', goal: 'Design and implement a new capability fitting the existing architecture and API conventions.', criteria: 'Follow repository types/schemas, keep functions small, and include end-to-end tests.' },
  { id: 'refactor', label: 'Refactor', goal: 'Simplify shared logic and reduce coupling across layers while preserving behavior.', criteria: 'Remove duplicated paths, preserve API responses, and verify typecheck/lint.' },
  { id: 'tests', label: 'Test Plan', goal: 'Write focused automated unit and integration tests covering happy paths and failure states.', criteria: 'Assert real invariants without mocking away the core module under test.' },
];

function renderInlineCode(text: string) {
  const parts = text.split(/(`[^`]+`)/g);
  return parts.map((part, i) =>
    part.startsWith('`') && part.endsWith('`') && part.length > 2 ? (
      <code
        key={i}
        className="rounded bg-[var(--surface-elevated)] px-1.5 py-0.5 font-mono text-[12px] text-[var(--text-primary)]"
      >
        {part.slice(1, -1)}
      </code>
    ) : (
      <span key={i}>{part}</span>
    ),
  );
}

function StructuredAnswer({ answer }: { answer: string }) {
  const lines = useMemo(
    () =>
      answer
        .replace(/\r\n/g, '\n')
        .split('\n')
        .map((l) => l.trimEnd())
        .filter((l) => l.trim().length > 0),
    [answer],
  );

  return (
    <div className="space-y-2 text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
      {lines.map((raw, idx) => {
        const trimmed = raw.trim();
        if (trimmed.startsWith('## ')) {
          return (
            <h3 key={idx} className="pt-2 text-base font-semibold text-[var(--text-primary)]">
              {renderInlineCode(trimmed.replace(/^##\s+/, ''))}
            </h3>
          );
        }
        if (trimmed.startsWith('### ')) {
          return (
            <h4 key={idx} className="pt-1 text-sm font-semibold text-[var(--accent)]">
              {renderInlineCode(trimmed.replace(/^###\s+/, ''))}
            </h4>
          );
        }
        if (trimmed === 'Direct answer') {
          return (
            <h3 key={idx} className="pt-1 text-base font-semibold text-[var(--text-primary)]">
              Direct answer
            </h3>
          );
        }
        if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[var(--accent)]" />
              <span>{renderInlineCode(trimmed.slice(2))}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInlineCode(trimmed)}</p>;
      })}
    </div>
  );
}

export function AiInsightsView({ onNavigate }: { onNavigate: (view: ViewKey) => void }) {
  const {
    activeProject,
    activeProjectId,
    intelligence,
    selectedNodeId,
    selectedFilePath,
    meta,
    aiInsightsResult,
    askAiInsights,
    openCodeFile,
  } = useWorkspace();

  const selectedNode = useMemo(
    () => (intelligence?.graph?.nodes ?? []).find((n) => n.id === selectedNodeId) ?? null,
    [intelligence?.graph?.nodes, selectedNodeId],
  );

  const [question, setQuestion] = useState(() =>
    selectedNode
      ? `Explain what ${selectedNode.label} (${selectedNode.file || selectedNode.kind}) does, its incoming/outgoing dependencies, risks, and recommended improvements.`
      : 'Explain the end-to-end architecture of this project, key API routes, services, and data relationships.',
  );
  const providerConfigured = Boolean(meta?.llm?.live && meta.llm.mode !== 'template');
  const [providerMode, setProviderMode] = useState<'auto' | 'local' | 'cloud' | 'template'>(
    meta?.llm?.mode === 'template' ? 'template' : 'auto',
  );
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [taskKind, setTaskKind] = useState<string>('security_fix');
  const [localResult, setLocalResult] = useState<{ response: AIReviewResponse; question: string } | null>(null);
  const persistedResult =
    aiInsightsResult && aiInsightsResult.projectId === activeProjectId
      ? { response: aiInsightsResult.response, question: aiInsightsResult.question }
      : null;
  const result = localResult ?? persistedResult;
  const analysis = result?.response;

  const generatedCodingPrompt = useMemo(() => {
    const tpl = TASK_PROMPT_TEMPLATES.find((item) => item.id === taskKind) ?? TASK_PROMPT_TEMPLATES[0];
    const targetFiles = Array.from(
      new Set(
        [
          selectedFilePath,
          selectedNode?.file,
          ...(analysis?.citations ?? []).map((c) => `${c.file}:${c.line ?? 1}`),
          ...(analysis?.context_files ?? []),
        ].filter((v): v is string => Boolean(v)),
      ),
    ).slice(0, 6);
    return [
      `# ${tpl.label} Prompt — ${activeProject?.name ?? 'Repository'}`,
      `Goal: ${tpl.goal}`,
      `Query Context: ${question.trim() || tpl.goal}`,
      targetFiles.length ? `Target Files:\n${targetFiles.map((f) => `- ${f}`).join('\n')}` : 'Target Files:\n- Determine from indexed snapshot',
      `Acceptance Criteria:\n- ${tpl.criteria}`,
      'Constraints:\n- Cite verified file paths and line numbers.\n- Preserve existing public API schemas and security controls.',
    ].join('\n\n');
  }, [activeProject?.name, analysis?.citations, analysis?.context_files, question, selectedFilePath, selectedNode?.file, taskKind]);

  const runAnalysis = async (customPrompt?: string) => {
    const q = (customPrompt ?? question).trim();
    if (!q || !activeProjectId) return;
    setBusy(true);
    setErr(null);
    if (customPrompt) setQuestion(customPrompt);
    try {
      const res = await askAiInsights(q, providerMode);
      setLocalResult({ response: res, question: q });
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Failed to run AI insights.');
    } finally {
      setBusy(false);
    }
  };

  if (!activeProjectId) {
    return (
      <div className="mx-auto max-w-3xl py-10">
        <Empty
          title="No active project selected"
          action={
            <Button variant="primary" onClick={() => onNavigate('projects')}>
              <FolderGit2 className="h-4 w-4" />
              <span>Import or select project</span>
            </Button>
          }
        >
          AI Insights inspects indexed source files, routes, and models from your active repository.
        </Empty>
      </div>
    );
  }

  return (
    <div className="atelier-insights mx-auto max-w-[1320px] space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Bot className="h-4 w-4 text-[var(--accent)]" />
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-[var(--accent)]">
              AI Insights
            </p>
          </div>
          <h1 className="atlas-panel-title mt-1.5 text-[clamp(25px,3.2vw,43px)] font-semibold leading-tight text-[var(--text-primary)]">
            Ask about this codebase.
          </h1>
          <p className="mt-1 text-[13.5px] text-[var(--text-secondary)]">
            Structured analysis grounded in indexed source context for{' '}
            <strong className="text-[var(--text-primary)]">{activeProject?.name}</strong>.
          </p>
        </div>

        <Badge tone={providerConfigured ? "info" : "warn"}>
          <Cpu className="h-3 w-3" />
          {providerConfigured
            ? `Server model mode: ${meta?.llm?.mode}`
            : 'No live LLM provider configured'}
        </Badge>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(190px,.34fr)_minmax(0,1fr)]">
        {/* Left: Contextual Prompts */}
        <div className="space-y-4">
          {(selectedNode || selectedFilePath) && (
            <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-main)] p-4">
              <div className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Active Selection Context
              </div>
              <div className="mt-2.5 space-y-2">
                {selectedNode && (
                  <button
                    type="button"
                    onClick={() =>
                      void runAnalysis(
                        `Explain module "${selectedNode.label}" (${selectedNode.kind}) in ${selectedNode.file || 'this project'}, its relationships, and potential risks.`,
                      )
                    }
                    className="flex w-full items-center justify-between gap-2 rounded-[6px] border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-2 text-left text-xs text-[var(--text-primary)]"
                  >
                    <span className="mono truncate">Explain node: {selectedNode.label}</span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                  </button>
                )}
                {selectedFilePath && (
                  <button
                    type="button"
                    onClick={() =>
                      void runAnalysis(
                        `Explain file ${selectedFilePath}, its exported functions/classes, dependencies, and any security concerns.`,
                      )
                    }
                    className="flex w-full items-center justify-between gap-2 rounded-[6px] border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2 text-left text-xs text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                  >
                    <span className="mono truncate">
                      Explain file: {selectedFilePath.split('/').pop()}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-main)] p-4">
            <div className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Intelligence Actions
            </div>
            <div className="mt-2.5 space-y-1.5">
              {CONTEXT_PROMPTS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => void runAnalysis(item.prompt)}
                  className="flex w-full items-center justify-between gap-2 rounded-[6px] border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2.5 text-left text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--border-strong)] hover:bg-[var(--surface-elevated)]"
                >
                  <span>{item.label}</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Structured Query + Report */}
        <div className="space-y-5">
          <div className="atlas-insights-query border border-[var(--border)] bg-[var(--surface-main)] p-4 sm:p-5">
            <label className="field-label" htmlFor="ai-insight-query">
              Engineering query
            </label>
            <textarea
              id="ai-insight-query"
              className="textarea mt-2 min-h-[92px]"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask about architecture, request traces, dependencies, or security findings..."
            />

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Analysis mode">
                <span className="text-xs text-[var(--text-muted)]">Analysis mode</span>
                {(['auto', 'local', 'cloud', 'template'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setProviderMode(m)}
                    aria-pressed={providerMode === m}
                    className={`rounded-[5px] border px-2.5 py-1 font-mono text-[11px] capitalize ${
                      providerMode === m
                        ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {m === "template" ? "Evidence only" : m}
                  </button>
                ))}
              </div>

              <Button
                variant="primary"
                onClick={() => void runAnalysis()}
                loading={busy}
                disabled={question.trim().length < 3}
              >
                <span>Generate Intelligence Report</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>

            {err && <p className="inline-error mt-3">{err}</p>}
            {busy && (
              <div className="mt-3 rounded-[8px] border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
                Running source-grounded retrieval and model analysis. Local LLM inference may take a few seconds...
              </div>
            )}
          </div>

          {result && analysis ? (
            <div className="atlas-insights-result min-w-0 space-y-5 border border-[var(--border-strong)] bg-[var(--surface-main)] p-4 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-4">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold text-[var(--text-primary)]">
                    Structured analysis
                  </h2>
                  <Badge tone={analysis.simulated ? 'warn' : 'good'}>
                    {analysis.simulated
                      ? analysis.provenance === 'DETERMINISTIC_EVIDENCE_FALLBACK'
                        ? 'Fallback result (evidence-only)'
                        : 'Fallback result (no live model call)'
                      : `Live response · ${analysis.provenance ?? analysis.provider ?? analysis.mode ?? 'LLM'}`}
                  </Badge>
                </div>
                <span className="font-mono text-xs text-[var(--text-muted)]">
                  Model: {analysis.model ?? 'n/a'}
                  {typeof analysis.model_latency_ms === 'number' ? ` · ${Math.round(analysis.model_latency_ms)} ms` : ''}
                </span>
              </div>

              <p className="border-l-2 border-[var(--border-strong)] pl-3 text-[var(--text-secondary)]">{result.question}</p>

              {analysis.warning && (
                <div className="flex items-start gap-2.5 rounded-[8px] border border-[rgba(215,169,95,0.35)] bg-[var(--warn-soft)] p-3.5 text-xs text-[var(--text-primary)]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warn)]" />
                  <span>{analysis.warning}</span>
                </div>
              )}

              <StructuredAnswer answer={analysis.answer} />

              {/* Source-Backed Evidence & Context Files */}
              {((analysis.context_files?.length ?? 0) > 0 || (analysis.citations?.length ?? 0) > 0) && (
                <div className="border-t border-[var(--border)] pt-4">
                  <div className="mb-2.5 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Evidence &amp; Related Source Files
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(analysis.citations ?? []).map((cit, idx) => (
                      <button
                        key={`${cit.file}-${idx}`}
                        type="button"
                        onClick={() => {
                          openCodeFile(cit.file, cit.line ?? null, analysis.import_id ?? null);
                          onNavigate('code_explorer');
                        }}
                        className="inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--accent)] hover:border-[var(--accent-border)]"
                      >
                        <FileCode2 className="h-3.5 w-3.5" />
                        <span>
                          {cit.file}
                          {cit.line ? `:${cit.line}` : ''}
                        </span>
                      </button>
                    ))}
                    {(analysis.context_files ?? [])
                      .filter((f) => !(analysis.citations ?? []).some((c) => c.file === f))
                      .map((file) => (
                        <button
                          key={file}
                          type="button"
                          onClick={() => {
                            openCodeFile(file, null, analysis.import_id ?? null);
                            onNavigate('code_explorer');
                          }}
                          className="inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                        >
                          <Code2 className="h-3.5 w-3.5" />
                          <span>{file}</span>
                        </button>
                      ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-4">
                <Button size="sm" variant="subtle" onClick={() => onNavigate('architecture')}>
                  <Network className="h-3.5 w-3.5 text-[var(--accent)]" />
                  <span>Inspect System Map</span>
                </Button>
                <Button size="sm" variant="subtle" onClick={() => onNavigate('code_explorer')}>
                  <Code2 className="h-3.5 w-3.5" />
                  <span>Open Code Explorer</span>
                </Button>
              </div>
            </div>
          ) : (
            <Empty title={`Ready to analyze ${activeProject?.name ?? 'project'}`}>
              Select an intelligence action on the left or submit a query above. Source-backed citations are returned alongside model/fallback status.
            </Empty>
          )}

          {/* Grounded AI Coding Prompt Builder */}
          <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-main)] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Prompt Workspace
                </div>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Copy a repository-grounded prompt with target files and acceptance criteria for external coding tools.
                </p>
              </div>
              <CopyButton value={generatedCodingPrompt} label="Copy prompt" />
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Prompt template mode">
              {TASK_PROMPT_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => setTaskKind(tpl.id)}
                  aria-pressed={taskKind === tpl.id}
                  className={`rounded-[5px] border px-2.5 py-1 font-mono text-[11px] ${
                    taskKind === tpl.id
                      ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-secondary)]'
                  }`}
                >
                  {tpl.label}
                </button>
              ))}
            </div>
            <pre className="mt-3 max-h-48 overflow-auto rounded-[8px] border border-[var(--border)] bg-[var(--bg-page)] p-3 font-mono text-[11.5px] leading-relaxed text-[var(--text-secondary)] whitespace-pre-wrap">
              {generatedCodingPrompt}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
