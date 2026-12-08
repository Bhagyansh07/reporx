import { SiteShell } from '../components/site/SiteShell';
import {
  CapabilityShowcases,
  DocsAndCtaSection,
  Hero,
  HowItWorks,
  ProblemAndSolutionSection,
  ProductExplorer,
} from '../components/site/HomeSections';

export default function HomePage() {
  return (
    <SiteShell>
      <Hero />
      <ProductExplorer />
      <ProblemAndSolutionSection />
      <CapabilityShowcases />
      <HowItWorks />
      <DocsAndCtaSection />
    </SiteShell>
  );
}
