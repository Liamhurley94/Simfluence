import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminInvitationsComponent } from './admin-invitations.component';
import { EnterpriseService } from '../../core/enterprise/enterprise.service';
describe('Admin enterprise invitations', () => {
  let svc: {
    adminEmailHistory: ReturnType<typeof vi.fn>;
    adminInviteEnterprise: ReturnType<typeof vi.fn>;
  };
  beforeEach(() => {
    svc = {
      adminEmailHistory: vi.fn().mockResolvedValue([]),
      adminInviteEnterprise: vi.fn().mockResolvedValue({ success: true }),
    };
    TestBed.configureTestingModule({
      imports: [AdminInvitationsComponent],
      providers: [{ provide: EnterpriseService, useValue: svc }],
    });
  });
  it('validates before sending and resets only after successful submission', async () => {
    const f = TestBed.createComponent(AdminInvitationsComponent),
      c = f.componentInstance;
    await c.send();
    expect(svc.adminInviteEnterprise).not.toHaveBeenCalled();
    c.form.setValue({ name: ' Example ', email: 'owner@example.test' });
    await c.send();
    expect(svc.adminInviteEnterprise).toHaveBeenCalledWith({
      name: 'Example',
      email: 'owner@example.test',
    });
    expect(c.success()).toContain('owner@example.test');
    expect(c.form.controls.name.value).toBe('');
  });
  it('preserves the form and reloads history after email failure', async () => {
    svc.adminInviteEnterprise.mockRejectedValue(new Error('Provider unavailable'));
    const f = TestBed.createComponent(AdminInvitationsComponent),
      c = f.componentInstance;
    c.form.setValue({ name: 'Example', email: 'owner@example.test' });
    await c.send();
    expect(c.error()).toBe('Provider unavailable');
    expect(c.form.controls.name.value).toBe('Example');
    expect(svc.adminEmailHistory).toHaveBeenCalledTimes(2);
  });
  it('resends by invitation id and suppresses duplicate submissions', async () => {
    const f = TestBed.createComponent(AdminInvitationsComponent),
      c = f.componentInstance;
    const item = { id: 'attempt', invite_id: 'invite', email: 'owner@example.test' } as any;
    c.busy.set(true);
    await c.resend(item);
    expect(svc.adminInviteEnterprise).not.toHaveBeenCalled();
    c.busy.set(false);
    await c.resend(item);
    expect(svc.adminInviteEnterprise).toHaveBeenCalledWith({ invite_id: 'invite' });
  });
});
