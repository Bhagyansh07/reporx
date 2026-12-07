'use client';

import { useState } from 'react';
import AdvancedView from '../../components/AdvancedView';
import BuildView from '../../components/BuildView';
import ProjectsView from '../../components/ProjectsView';
import Shell from '../../components/Shell';
import { WorkspaceProvider } from '../../lib/workspace';
import type { ViewKey } from '../../lib/types';

function Console() {
  const [view, setView] = useState<ViewKey>('build');

  return (
    <Shell view={view} onNavigate={setView}>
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
