'use client';

import { useState } from 'react';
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
import { WorkspaceProvider } from '../../lib/workspace';

function Console() {
  const [view, setView] = useState<ViewKey>('projects');

  return (
    <Shell view={view} onNavigate={setView}>
      {view === 'projects' && <ProjectsView onNavigate={setView} />}
      {view === 'architecture' && <SystemMapView onNavigate={setView} />}
      {view === 'code_explorer' && <CodeExplorerView onNavigate={setView} />}
      {view === 'ai_review' && <AiInsightsView onNavigate={setView} />}
      {view === 'security' && <SecurityView onNavigate={setView} /> }
      {view === 'merge_guard' && <MergeGuardView onNavigate={setView} />}
      {view === 'repair_pack' && <RepairPackView onNavigate={setView} />}
      {view === 'history' && <ReportsView onNavigate={setView} />}
      {view === 'overview' && <OverviewView />}
      {view === 'runtime' && <RuntimeView />}
      {view === 'integrations' && <IntegrationsView />}
      {view === 'build' && <BuildView onNavigate={setView} />}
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
