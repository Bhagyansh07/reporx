import { SiteShell } from '../components/site/SiteShell';
import { Hero, ProductExplorer, FeatureGrid, HowItWorks, TrustSection, CtaSection } from '../components/site/HomeSections';

export default function HomePage() {
  return (
    <SiteShell>
      <Hero />
      <ProductExplorer />
      <FeatureGrid />
      <HowItWorks />
      <TrustSection />
      <CtaSection />
    </SiteShell>
  );
}
