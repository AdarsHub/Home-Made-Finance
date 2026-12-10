import { CommonModule } from '@angular/common';
import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import {
  CustomInterestRule,
  InterestMethod,
  addMonthsClamped,
  calculateLiveLoanPreview,
  formatInr,
  todayYmd,
} from '../../utils/loan-calculator.util';

@Component({
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    MatCardModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
  ],
  selector: 'app-interest-calculator',
  styleUrl: './interest-calculator.scss',
  templateUrl: './interest-calculator.html',
})
export class InterestCalculator {
  readonly principal = signal(20000);
  readonly method = signal<InterestMethod>('monthly');
  readonly ratePercent = signal(2);
  readonly periodDays = signal(6);
  readonly periodAmount = signal(1000);
  readonly customRule = signal<CustomInterestRule>('fixed_per_days');
  readonly customAmount = signal(500);
  readonly startDate = signal(todayYmd());
  readonly asOfDate = signal(addMonthsClamped(todayYmd(), 2));

  readonly preview = computed(() =>
    calculateLiveLoanPreview({
      principal: Number(this.principal()) || 0,
      startDate: this.startDate(),
      expectedRecoveryDate: this.asOfDate() || null,
      asOfDate: this.asOfDate(),
      method: this.method(),
      ratePercent: Number(this.ratePercent()) || 0,
      periodDays: Number(this.periodDays()) || 1,
      periodAmount: Number(this.periodAmount()) || 0,
      customRule: this.customRule(),
      customAmount: Number(this.customAmount()) || 0,
      principalBasis: 'original_principal',
      interestMandatory: true,
    })
  );

  formatCurrency(val: number): string {
    return formatInr(val);
  }
}
