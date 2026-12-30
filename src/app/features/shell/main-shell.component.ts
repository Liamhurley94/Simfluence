import { ChangeDetectionStrategy, Component, effect, inject } from '@angular/core';
import { ActivatedRoute, RouterOutlet } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';

import { SideNavComponent } from './side-nav.component';
import { TopNavComponent } from './top-nav.component';
import { UpgradePromptComponent } from '../../shared/ui/upgrade-prompt/upgrade-prompt.component';
import { CreatorProfileModalComponent } from '../../shared/creator-profile-modal/creator-profile-modal.component';
import { ComplianceFooterComponent } from '../../shared/compliance/compliance-footer.component';
import { UpgradePromptService } from '../../core/upgrade/upgrade-prompt.service';
import { Tier, TIER_LEVELS } from '../../core/types';

const VALID_TIERS = new Set<string>(Object.keys(TIER_LEVELS));

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-main-shell',
  standalone: true,
  imports: [
    RouterOutlet,
    SideNavComponent,
    TopNavComponent,
    UpgradePromptComponent,
    CreatorProfileModalComponent,
    ComplianceFooterComponent,
  ],
  template: `
    <div class="h-screen flex flex-col">
      <app-top-nav />
      <div class="flex-1 min-h-0 grid" style="grid-template-columns: 220px 1fr;">
        <aside class="p-4 border-r overflow-y-auto" style="background: var(--color-bg-2); border-color: var(--color-border);">
          <app-side-nav />
        </aside>
        <main class="pt-6 px-6 pb-8 overflow-y-auto flex flex-col">
          <router-outlet />
        </main>
      </div>
      <app-upgrade-prompt />
      <app-creator-profile-modal />
      <app-compliance-footer />
    </div>
  `,
})
export class MainShellComponent {
  private upgrade = inject(UpgradePromptService);
  private queryParams = toSignal(inject(ActivatedRoute).queryParamMap);

  constructor() {
    // When tierGuard redirects with ?upgrade=<tier>, auto-open the upgrade overlay.
    effect(() => {
      const tier = this.queryParams()?.get('upgrade');
      if (tier && VALID_TIERS.has(tier)) {
        this.upgrade.open('This feature', tier as Tier);
      }
    });
  }
}
