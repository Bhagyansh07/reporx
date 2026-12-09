import { AtlasLanding } from '../components/site/AtlasLanding';
import { SiteShell } from '../components/site/SiteShell';

export default function HomePage() {
  return (
    <SiteShell>
      <AtlasLanding />
    </SiteShell>
  );
}
