'use client';

import { useCallback, useState } from 'react';
import AdvancedView from '../../components/AdvancedView';
import AuditView from '../../components/AuditView';
import BuildView from '../../components/BuildView';
import ProjectsView from '../../components/ProjectsView';
import SecurityView from '../../components/SecurityView';
import Shell from '../../components/Shell';
import {
  IntegrationsView,
  OverviewView,
  RuntimeView,
} from '../../components/WorkspaceViews';
import { AiInsightsView } from '../../components/workspace/AiInsightsView';
import { CodeExplorerView } from '../../components/workspace/CodeExplorerView';
import { MergeGuardView } from '../../components/workspace/MergeGuardView';
import { RepairPackView } from '../../components/workspace/RepairPackView';
import { ReportsView } from '../../components/workspace/ReportsView';
import { SystemMapView } from '../../components/workspace/SystemMapView';
import type { ViewKey } from '../../lib/types';
import { WorkspaceProvider, useWorkspace } from '../../lib/workspace';

function Console() {
  const [view, setView] = useState<ViewKey>('projects');
  const { analysisState, dismissAnalysis } = useWorkspace();

  const handleNavigate = useCallback(
    (next: ViewKey) => {
      if (analysisState?.active && (analysisState.completed || analysisState.error)) {
        dismissAnalysis();
      }
      setView(next);
    },
    [analysisState?.active, analysisState?.completed, analysisState?.error, dismissAnalysis],
  );

  return (
    <Shell view={view} onNavigate={handleNavigate}>
      {view === 'projects' && <ProjectsView onNavigate={handleNavigate} />}
      {view === 'architecture' && <SystemMapView onNavigate={handleNavigate} />}
      {view === 'code_explorer' && <CodeExplorerView onNavigate={handleNavigate} />}
      {view === 'ai_review' && <AiInsightsView onNavigate={handleNavigate} />}
      {view === 'security' && <SecurityView onNavigate={handleNavigate} />}
      {view === 'merge_guard' && <MergeGuardView onNavigate={handleNavigate} />}
      {view === 'repair_pack' && <RepairPackView onNavigate={handleNavigate} />}
      {view === 'history' && <ReportsView onNavigate={handleNavigate} />}
      {view === 'overview' && <OverviewView />}
      {view === 'runtime' && <RuntimeView />}
      {view === 'integrations' && <IntegrationsView />}
      {view === 'build' && <BuildView onNavigate={handleNavigate} />}
      {view === 'audit' && <AuditView />}
      {view === 'advanced' && <AdvancedView />}
    </Shell>
  );
}

export default function AppPage() {
  return (
    <WorkspaceProvider>
      <Console />
    </WorkspaceProvider>
  );
}
