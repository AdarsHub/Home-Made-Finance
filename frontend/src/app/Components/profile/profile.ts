import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../auth/auth.service';

@Component({
  imports: [CommonModule, RouterLink],
  selector: 'app-profile',
  styleUrl: './profile.scss',
  templateUrl: './profile.html',
})
export class Profile {
  readonly auth = inject(AuthService);

  get username(): string {
    return this.auth.adminUser()?.name || this.auth.adminUser()?.username || 'Administrator';
  }

  get email(): string | undefined {
    return this.auth.adminUser()?.email;
  }

  get phone(): string | undefined {
    return this.auth.adminUser()?.phone;
  }
}
