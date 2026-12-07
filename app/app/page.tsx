'use client';

import { useState } from 'react';
import AdvancedView from '../../components/AdvancedView';
import BuildView from '../../components/BuildView';
import ProjectsView from '../../components/ProjectsView';
import Shell from '../../components/Shell';
import { ArchitectureView, HistoryView, IntegrationsView, OverviewView, RuntimeView } from '../../components/WorkspaceViews';
import { WorkspaceProvider } from '../../lib/workspace';
import type { ViewKey } from '../../lib/types';
import SecurityView from '../../components/SecurityView';
import AuditView from '../../components/AuditView';

function AiReviewView() {
  // AI review is surfaced in Projects/Overview via real endpoint; keep dedicated view simple and honest.
  return <ProjectsView onNavigate={() => {}} />;
}

function Console() {
  const [view, setView] = useState<ViewKey>('overview');

  return (
    <Shell view={view} onNavigate={setView}>
      {view === 'overview' && <OverviewView />}
      {view === 'architecture' && <ArchitectureView />}
      {view === 'security' && <SecurityView />}
      {view === 'ai_review' && <AiReviewView />}
      {view === 'runtime' && <RuntimeView />}
      {view === 'history' && <HistoryView />}
      {view === 'integrations' && <IntegrationsView />}
      {view === 'build' && <BuildView onNavigate={setView} />}
      {view === 'projects' && <ProjectsView onNavigate={setView} />}
      {view === 'advanced' && <AdvancedView />}
    </Shell>
  );
}

export default function Home() {
  return (
    <WorkspaceProvider>
      <Console />
    </WorkspaceProvider>
  );
}
