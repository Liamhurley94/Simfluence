import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { LoginComponent } from './login.component';
import { RecoverComponent } from './recover.component';

type TabKey = 'signin' | 'recover';

// Legacy query parameters remain accepted, but public signup is not exposed.
// Auth invitations and recovery links use /auth/complete instead.

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-auth-shell',
  standalone: true,
  imports: [LoginComponent, RecoverComponent],
  template: `
    <div class="min-h-screen flex items-center justify-center p-6">
      <div class="sf-card max-w-md w-full p-8">
        <div
          class="mb-6 text-lg font-bold tracking-tight"
          style="font-family: var(--font-display); background: var(--gradient-brand); -webkit-background-clip: text; -webkit-text-fill-color: transparent; background-clip: text;"
        >
          Simfluence
        </div>

        @if (tab() !== 'recover') {
          <div
            class="flex gap-4 mb-6 text-[10px] uppercase tracking-[0.12em]"
            role="tablist"
          >
            <p class="text-sm" data-testid="invite-only-notice">Access is by invitation only.</p>
            <button
              type="button"
              role="tab"
              [attr.aria-selected]="tab() === 'signin'"
              (click)="tab.set('signin')"
              [class.font-bold]="tab() === 'signin'"
              [class.opacity-40]="tab() !== 'signin'"
              style="color: var(--color-text);"
              data-testid="tab-signin"
            >
              Sign in
            </button>
          </div>
        }

        @switch (tab()) {
          @case ('signin') {
            <app-login (signedIn)="onAuthed()" (forgot)="tab.set('recover')" />
          }
          @case ('recover') {
            <app-recover (back)="tab.set('signin')" />
          }
        }
      </div>
    </div>
  `,
})
export class AuthShellComponent {
  private auth = inject(AuthService);
  private router = inject(Router);

  /** `returnTo` query param (from authGuard redirect). */
  readonly returnTo = input<string | undefined>(undefined);
  /** Compatibility inputs for old links; neither enables public signup. */
  readonly invite_token = input<string | undefined>(undefined);
  readonly email = input<string | undefined>(undefined);
  readonly start = input<'signup' | 'signin' | undefined>(undefined);

  readonly tab = signal<TabKey>('signin');

  constructor() {
    // If the user is already authenticated, bounce to the app.
    effect(() => {
      if (this.auth.isAuthenticated()) {
        this.navigateAway();
      }
    });
  }

  onAuthed(): void {
    this.navigateAway();
  }

  private navigateAway(): void {
    const target = this.returnTo() || '/app/dashboard';
    void this.router.navigateByUrl(target);
  }
}