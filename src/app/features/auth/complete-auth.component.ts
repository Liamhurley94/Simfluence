import { ChangeDetectionStrategy, Component, inject, input, OnInit, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { EnterpriseService } from '../../core/enterprise/enterprise.service';

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-complete-auth', standalone: true, imports: [ReactiveFormsModule, RouterLink],
  template: `
    <main class="min-h-screen flex items-center justify-center p-6">
      <section class="sf-card max-w-md w-full p-8">
        <h1 class="text-xl font-bold mb-4">Set your password</h1>
        @if (loading()) { <p>Checking your link…</p> }
        @if (error()) { <p role="alert" class="mb-4" style="color: var(--color-sf-red);">{{ error() }}</p> }
        @if (ready()) {
          <p class="text-sm mb-4">Continue as {{ auth.user()?.email }}. Use at least 12 characters.</p>
          <form [formGroup]="form" (ngSubmit)="onSubmit()" class="flex flex-col gap-3">
            <label for="new-password">New password</label>
            <input id="new-password" type="password" autocomplete="new-password" class="sf-input" formControlName="password" />
            <label for="confirm-password">Confirm password</label>
            <input id="confirm-password" type="password" autocomplete="new-password" class="sf-input" formControlName="confirm" />
            <button class="sf-btn sf-btn-primary" type="submit" [disabled]="busy()">{{ busy() ? 'Saving…' : 'Save and continue' }}</button>
          </form>
        } @else if (!loading()) {
          <p class="text-sm mb-4">Ask the person who invited you for a new invitation, or request a password reset from sign in.</p>
          <a routerLink="/login">Back to sign in</a>
        }
      </section>
    </main>
  `,
})
export class CompleteAuthComponent implements OnInit {
  readonly auth = inject(AuthService);
  private enterprise = inject(EnterpriseService);
  private router = inject(Router);
  private fb = inject(FormBuilder);
  readonly invite_token = input<string | undefined>();
  readonly loading = signal(true);
  readonly ready = signal(false);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly form = this.fb.nonNullable.group({password:['',[Validators.required,Validators.minLength(12)]],confirm:['',Validators.required]});
  async ngOnInit(): Promise<void> {
    try {
      await this.auth.ready();
      this.ready.set(this.auth.isAuthenticated());
      if (!this.ready()) this.error.set('This link is invalid or has expired.');
    } catch { this.error.set('We could not verify your link. Please try again.'); }
    finally { this.loading.set(false); }
  }
  async onSubmit(): Promise<void> {
    if (this.busy() || !this.ready()) return;
    const {password,confirm}=this.form.getRawValue();
    if (this.form.invalid || password!==confirm) {this.error.set('Use at least 12 characters and make sure both passwords match.');return;}
    this.busy.set(true);this.error.set(null);
    try {
      await this.auth.setPassword(password);
      const token=this.invite_token();
      if (token) await this.enterprise.acceptInvite(token);
      await this.auth.refresh();
      await this.router.navigateByUrl('/app/account');
    } catch (e) { this.error.set(e instanceof Error ? e.message : 'Could not complete setup. Please retry or contact your administrator.'); }
    finally {this.busy.set(false);}
  }
}
