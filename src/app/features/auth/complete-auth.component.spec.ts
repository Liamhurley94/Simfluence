import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { signal } from '@angular/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CompleteAuthComponent } from './complete-auth.component';
import { AuthService } from '../../core/auth/auth.service';
import { EnterpriseService } from '../../core/enterprise/enterprise.service';

describe('invitation/password completion', () => {
  let auth: any, enterprise: any, router: any;
  beforeEach(() => {
    auth = {ready:vi.fn().mockResolvedValue(undefined),isAuthenticated:signal(true),user:signal({email:'invited@example.test'}),setPassword:vi.fn().mockResolvedValue(undefined),refresh:vi.fn().mockResolvedValue(undefined)};
    enterprise = {acceptInvite:vi.fn().mockResolvedValue({success:true})};
    router={navigateByUrl:vi.fn().mockResolvedValue(true)};
    TestBed.configureTestingModule({imports:[CompleteAuthComponent],providers:[{provide:AuthService,useValue:auth},{provide:EnterpriseService,useValue:enterprise},{provide:Router,useValue:router}]});
  });
  it('requires a valid invitation/recovery session', async () => {
    auth.isAuthenticated.set(false);
    const f=TestBed.createComponent(CompleteAuthComponent);await f.componentInstance.ngOnInit();
    expect(f.componentInstance.ready()).toBe(false);
    expect(f.componentInstance.error()).toContain('expired');
  });
  it('sets password, accepts the invitation, refreshes membership, then navigates', async () => {
    const f=TestBed.createComponent(CompleteAuthComponent);f.componentRef.setInput('invite_token','valid-token');
    await f.componentInstance.ngOnInit();f.componentInstance.form.setValue({password:'long-test-password',confirm:'long-test-password'});
    await f.componentInstance.onSubmit();
    expect(auth.setPassword).toHaveBeenCalledWith('long-test-password');expect(enterprise.acceptInvite).toHaveBeenCalledWith('valid-token');
    expect(auth.refresh).toHaveBeenCalled();expect(router.navigateByUrl).toHaveBeenCalledWith('/app/account');
  });
  it('does not claim success when acceptance fails; retries remain possible', async () => {
    enterprise.acceptInvite.mockRejectedValue(new Error('Invite expired'));
    const f=TestBed.createComponent(CompleteAuthComponent);f.componentRef.setInput('invite_token','expired-token');await f.componentInstance.ngOnInit();
    f.componentInstance.form.setValue({password:'long-test-password',confirm:'long-test-password'});await f.componentInstance.onSubmit();
    expect(router.navigateByUrl).not.toHaveBeenCalled();expect(f.componentInstance.error()).toContain('Invite expired');expect(f.componentInstance.busy()).toBe(false);
  });
  it('rejects mismatched passwords without changing credentials', async () => {
    const f=TestBed.createComponent(CompleteAuthComponent);await f.componentInstance.ngOnInit();f.componentInstance.form.setValue({password:'long-test-password',confirm:'different-password'});await f.componentInstance.onSubmit();
    expect(auth.setPassword).not.toHaveBeenCalled();
  });
});
