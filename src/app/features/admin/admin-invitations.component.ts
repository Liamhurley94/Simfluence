import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { DatePipe, TitleCasePipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { EnterpriseService } from '../../core/enterprise/enterprise.service';
import { InvitationEmailHistory } from '../../core/enterprise/enterprise.types';

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-admin-invitations',
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe, TitleCasePipe],
  template: ` <section class="sf-card p-4 mb-5" data-testid="admin-invitations">
    <div class="flex justify-between gap-3 items-center">
      <h2 class="font-bold">Enterprise invitations</h2>
      <button
        class="sf-btn sf-btn-primary"
        type="button"
        (click)="showForm.set(!showForm())"
        data-testid="admin-invite-open"
      >
        Invite enterprise
      </button>
    </div>
    @if (showForm()) {
      <form
        [formGroup]="form"
        (ngSubmit)="send()"
        class="flex flex-col gap-3 mt-4"
        data-testid="admin-invite-form"
      >
        <p class="text-sm">
          The client will set their password and join as enterprise owner with full access. No
          separate application or approval is needed.
        </p>
        <label
          >Company name<input
            class="sf-input w-full"
            formControlName="name"
            maxlength="200"
            data-testid="admin-invite-name"
        /></label>
        <label
          >Owner email<input
            class="sf-input w-full"
            type="email"
            formControlName="email"
            maxlength="254"
            data-testid="admin-invite-email"
        /></label>
        <button
          type="submit"
          class="sf-btn sf-btn-primary"
          [disabled]="busy() || form.invalid"
          data-testid="admin-invite-send"
        >
          {{ busy() ? 'Sending…' : 'Send invitation' }}
        </button>
      </form>
    }
    @if (error()) {
      <p role="alert" class="mt-3 text-sm" style="color:var(--color-sf-red)">{{ error() }}</p>
    }
    @if (success()) {
      <p role="status" class="mt-3 text-sm">{{ success() }}</p>
    }
    <div class="flex justify-between items-center mt-5">
      <h3 class="font-semibold">Email history</h3>
      <button
        class="sf-btn"
        type="button"
        (click)="refresh()"
        [disabled]="loading()"
        data-testid="email-history-refresh"
      >
        Refresh status
      </button>
    </div>
    <p class="text-xs mt-2 mb-3" style="color:var(--color-text-muted)">
      Delivery is reported by Resend. Delivered means accepted by the recipient’s mail server;
      Accepted means the client completed setup. Shows the latest 100 send attempts.
    </p>
    @if (historyError()) {
      <p role="alert">{{ historyError() }}</p>
    }
    @if (loading()) {
      <p>Loading email history…</p>
    } @else if (!history().length) {
      <p class="text-sm">No tracked invitations yet.</p>
    } @else {
      <div class="overflow-x-auto">
        <table class="w-full text-sm" data-testid="email-history-table">
          <thead>
            <tr>
              <th class="text-left p-2">Recipient / company</th>
              <th class="text-left p-2">Sent at</th>
              <th class="text-left p-2">Email</th>
              <th class="text-left p-2">Invitation</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            @for (item of history(); track item.id) {
              <tr style="border-top:1px solid var(--color-border)">
                <td class="p-2">
                  {{ item.email }}
                  <div class="text-xs">{{ item.enterprise_name }} · {{ item.invitation_role }}</div>
                </td>
                <td class="p-2">
                  {{ item.created_at | date: 'medium' }}
                  <div class="text-xs">Attempt {{ attemptNumber(item) }}</div>
                </td>
                <td class="p-2">
                  {{ item.delivery_status | titlecase }}
                  @if (item.error_message) {
                    <div class="text-xs">{{ item.error_message }}</div>
                  }
                </td>
                <td class="p-2">
                  {{ item.invitation_status | titlecase }}
                  @if (item.accepted_at) {
                    <div class="text-xs">{{ item.accepted_at | date: 'medium' }}</div>
                  }
                </td>
                <td class="p-2">
                  @if (isLatest(item) && ['pending', 'expired'].includes(item.invitation_status)) {
                    <button
                      class="sf-btn"
                      type="button"
                      [disabled]="busy()"
                      (click)="resend(item)"
                      data-testid="admin-resend-invite"
                    >
                      Resend
                    </button>
                  }
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    }
  </section>`,
})
export class AdminInvitationsComponent {
  private svc = inject(EnterpriseService);
  private fb = inject(FormBuilder);
  readonly changed = output<void>();
  readonly showForm = signal(false);
  readonly busy = signal(false);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly success = signal<string | null>(null);
  readonly historyError = signal<string | null>(null);
  readonly history = signal<InvitationEmailHistory[]>([]);
  readonly form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(200)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(254)]],
  });
  constructor() {
    void this.refresh();
  }
  async refresh() {
    this.loading.set(true);
    this.historyError.set(null);
    try {
      this.history.set(await this.svc.adminEmailHistory());
    } catch (e) {
      this.historyError.set(e instanceof Error ? e.message : 'Could not load email history');
    } finally {
      this.loading.set(false);
      this.changed.emit();
    }
  }
  isLatest(item: InvitationEmailHistory) {
    return this.history().find((i) => i.invite_id === item.invite_id)?.id === item.id;
  }
  attemptNumber(item: InvitationEmailHistory) {
    return this.history().filter(
      (i) => i.invite_id === item.invite_id && i.created_at <= item.created_at,
    ).length;
  }
  async send() {
    if (this.busy() || this.form.invalid) return;
    const v = this.form.getRawValue();
    await this.submit({ name: v.name.trim(), email: v.email.trim() }, v.email);
  }
  async resend(item: InvitationEmailHistory) {
    if (this.busy()) return;
    await this.submit({ invite_id: item.invite_id }, item.email);
  }
  private errorMessage(error: unknown, fallback: string): string {
    const response = error as { error?: { error?: unknown }; message?: unknown };
    if (typeof response?.error?.error === 'string') return response.error.error;
    return typeof response?.message === 'string' ? response.message : fallback;
  }

  private async submit(
    body: { name: string; email: string } | { invite_id: string },
    email: string,
  ) {
    this.busy.set(true);
    this.error.set(null);
    this.success.set(null);
    try {
      await this.svc.adminInviteEnterprise(body);
      this.success.set(`Invitation submitted for ${email}. Delivery status will appear below.`);
      this.showForm.set(false);
      this.form.reset();
    } catch (e) {
      this.error.set(this.errorMessage(e, 'Invitation could not be sent'));
    } finally {
      this.busy.set(false);
      await this.refresh();
    }
  }
}
