import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../auth/auth.service';

@Component({
  imports: [CommonModule, FormsModule, RouterLink],
  selector: 'app-login',
  styleUrl: './login.scss',
  templateUrl: './login.html',
})
export class Login {
  private readonly authService = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  username = '';
  password = '';
  readonly isSubmitting = signal(false);
  readonly errorMessage = signal('');

  submit(): void {
    if (this.isSubmitting() || !this.username.trim() || !this.password) {
      return;
    }

    this.isSubmitting.set(true);
    this.errorMessage.set('');
    this.authService.login(this.username.trim(), this.password).subscribe({
      next: (result) => {
        this.isSubmitting.set(false);
        if (!result.authenticated) {
          this.errorMessage.set('The username or password is incorrect.');
          return;
        }
        void this.router.navigateByUrl(this.getReturnUrl());
      },
      error: () => {
        this.isSubmitting.set(false);
        this.errorMessage.set('Unable to load local demo sign-in settings.');
      },
    });
  }

  private getReturnUrl(): string {
    const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');
    if (returnUrl?.startsWith('/') && !returnUrl.startsWith('//') && !returnUrl.startsWith('/\\')) {
      return returnUrl;
    }
    return '/dashboard';
  }
}
