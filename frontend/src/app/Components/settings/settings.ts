import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../auth/auth.service';
import { ThemeService } from '../../services/theme.service';

@Component({
  imports: [CommonModule, FormsModule, RouterLink],
  selector: 'app-settings',
  styleUrl: './settings.scss',
  templateUrl: './settings.html',
})
export class Settings {
  readonly auth = inject(AuthService);
  readonly themeService = inject(ThemeService);

  defaultFrequency: 'daily' | 'weekly' | 'monthly' = 'monthly';
  defaultRate = 2;
  reminderDays = 3;
  repaymentReminders = true;
  overdueAlerts = true;
  saveMessage = '';

  savePreferences(form?: NgForm): void {
    form?.control.markAllAsTouched();
    if (form && form.invalid) {
      this.saveMessage = 'Please fix the invalid preference fields before saving.';
      return;
    }
    this.saveMessage = 'Preferences applied for this session. They are not saved to a backend.';
  }

  resetPreferences(): void {
    this.defaultFrequency = 'monthly';
    this.defaultRate = 2;
    this.reminderDays = 3;
    this.repaymentReminders = true;
    this.overdueAlerts = true;
    this.saveMessage = 'Preferences reset for this session.';
  }
}
