'use client';

import { useState } from 'react';
import AuditView from '../components/AuditView';
import BuildView from '../components/BuildView';
import IntegrationsView from '../components/IntegrationsView';
import ProjectsView from '../components/ProjectsView';
import SecurityView from '../components/SecurityView';
import Shell from '../components/Shell';
import { WorkspaceProvider } from '../lib/workspace';
import type { ViewKey } from '../lib/types';

function Console() {
  const [view, setView] = useState<ViewKey>('build');

  return (
    <Shell view={view} onNavigate={setView}>
      {view === 'build' && <BuildView onNavigate={setView} />}
      {view === 'projects' && <ProjectsView onNavigate={setView} />}
      {view === 'integrations' && <IntegrationsView />}
      {view === 'security' && <SecurityView />}
      {view === 'audit' && <AuditView />}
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
